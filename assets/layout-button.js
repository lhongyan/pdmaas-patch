(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PDMAASLayoutButton = factory();
})(globalThis, function () {
  'use strict';
  const toolbarClass = 'pdmaas-desgin-container-model-relation-relationtool';
  const selector = '.' + toolbarClass;
  const customToolbarClass = 'pdmaas-custom-toolbar';
  const BEAUTIFY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/><path d="M5 15l.6 1.6L7 17l-1.4.6L5 19l-.6-1.4L3 17l1.4-.4L5 15z"/></svg>';

  function customToolbarFor(toolbar, create) {
    const relation = toolbar && toolbar.closest('.pdmaas-desgin-container-model-relation');
    if (!relation) return null;
    let bar = relation.querySelector(':scope > .' + customToolbarClass);
    if (!bar && create) {
      bar = document.createElement('div');
      bar.className = customToolbarClass;
      relation.appendChild(bar);
    }
    return bar;
  }

  function canvasProps(toolbar) {
    const key = Object.keys(toolbar).find(k => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
    for (let fiber = key && toolbar[key]; fiber; fiber = fiber.return) {
      const props = fiber.memoizedProps;
      if (typeof props?.getGraph === 'function' && typeof props.autoLayout === 'function') return props;
    }
    return null;
  }

  function snapshot(graph) {
    const liveNodes = graph.getNodes(), liveEdges = graph.getEdges();
    if (liveNodes.some(n => n.prop('cellType') !== 'physical-entity-node' || n.getParent() || n.getAngle() || !n.isVisible())) {
      throw Error('目前仅支持无分组、无旋转、全部可见的物理实体图');
    }
    if (liveEdges.some(e => !e.isVisible() || e.getParent())) throw Error('请先显示所有连线并移除连线分组');
    const nodes = liveNodes.map(n => ({id:n.id, ...n.position(), ...n.size(), locked:n.prop('lock'), ports:Object.create(null)}));
    const byId = new Map(nodes.map(n => [n.id,n]));
    function recordPort(node, portId, geometry) {
      if (!node.hasPort(portId)) return false;
      const port = node.getPort(portId);
      if (!port) return false;
      const pos = node.getPortsPosition(port.group)[portId]?.position;
      if (!pos) return false;
      geometry.ports[portId] = {x:pos.x,y:pos.y};
      return true;
    }
    const edges = liveEdges.map(edge => {
      const link = {id:edge.id};
      for (const key of ['source','target']) {
        const end = edge.getTerminal(key);
        const geometry = byId.get(end.cell), node = graph.getCellById(end.cell);
        if (!geometry || !end.port || !node.hasPort(end.port) || end.anchor || end.connectionPoint || end.magnet) {
          throw Error('存在未绑定字段或使用自定义锚点的连线');
        }
        if (!recordPort(node, end.port, geometry)) throw Error('字段端口尚未完成渲染，请稍后重试');
        const m = /^(.*)_(in|out)$/.exec(end.port);
        if (m) {
          const alt = m[1] + (m[2] === 'in' ? '_out' : '_in');
          recordPort(node, alt, geometry);
        }
        link[key] = end;
      }
      return link;
    });
    return {nodes,edges};
  }

  const NORMAL_PATCH_FLAG = '__pdmaasBeautifyNormalPatched';

  function formatNum(v) { return Math.round(v * 100) / 100; }

  function facingEndpoint(node, portId, side) {
    try {
      const port = node.getPort(portId);
      if (!port) return null;
      const positions = node.getPortsPosition(port.group);
      const pos = positions && positions[portId] && positions[portId].position;
      if (!pos) return null;
      const p = node.position(), s = node.size();
      return { x: p.x + (side > 0 ? s.width : 0), y: p.y + pos.y };
    } catch (error) { return null; }
  }

  function pointPath(points) {
    const pts = [];
    for (const p of points) {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      const last = pts[pts.length - 1];
      if (last && Math.abs(last.x - p.x) < 1e-6 && Math.abs(last.y - p.y) < 1e-6) continue;
      pts.push(p);
    }
    if (!pts.length) return '';
    let d = 'M ' + formatNum(pts[0].x) + ' ' + formatNum(pts[0].y);
    for (let i = 1; i < pts.length; i++) d += ' L ' + formatNum(pts[i].x) + ' ' + formatNum(pts[i].y);
    return d;
  }

  function borderHit(node, p) {
    if (!node || !p) return false;
    const pos = node.position(), size = node.size(), tol = 0.6;
    if (p.y < pos.y - tol || p.y > pos.y + size.height + tol) return false;
    if (p.x < pos.x - tol || p.x > pos.x + size.width + tol) return false;
    return Math.abs(p.x - pos.x) <= tol || Math.abs(p.x - (pos.x + size.width)) <= tol;
  }

  const LEGACY_CACHE_KEY = '__pdmaasLegacyCache';

  function invalidateLegacyCache(graph) {
    if (graph) graph[LEGACY_CACHE_KEY] = undefined;
  }

  function ensureLegacyWatch(graph) {
    if (!graph || graph.__pdmaasLegacyWatch || typeof graph.on !== 'function') return;
    graph.__pdmaasLegacyWatch = true;
    const invalidate = () => invalidateLegacyCache(graph);
    ['edge:added', 'edge:removed', 'edge:change:source', 'edge:change:target', 'edge:change:vertices'].forEach(name => {
      graph.on(name, invalidate);
    });
  }

  function legacyBeautifiedGraph(graph) {
    if (!graph || typeof graph.getEdges !== 'function') return false;
    ensureLegacyWatch(graph);
    if (graph[LEGACY_CACHE_KEY] !== undefined) return graph[LEGACY_CACHE_KEY];
    const edges = graph.getEdges();
    let legacy = false;
    for (const e of edges) {
      const s = typeof e.getSource === 'function' ? e.getSource() : null;
      const t = typeof e.getTarget === 'function' ? e.getTarget() : null;
      if ((s && /_in$/.test(s.port || '')) || (t && /_out$/.test(t.port || ''))) { legacy = true; break; }
      const verts = typeof e.getVertices === 'function' ? e.getVertices() : [];
      if (!Array.isArray(verts) || verts.length <= 3) continue;
      const sNode = typeof e.getSourceCell === 'function' ? e.getSourceCell() : null;
      const tNode = typeof e.getTargetCell === 'function' ? e.getTargetCell() : null;
      if (!sNode || !tNode || !borderHit(sNode, verts[0]) || !borderHit(tNode, verts[verts.length - 1])) { legacy = true; break; }
    }
    graph[LEGACY_CACHE_KEY] = legacy;
    return legacy;
  }

  function endpointCells(edge, edgeView, graph) {
    const src = typeof edge.getSource === 'function' ? edge.getSource() : null;
    const tgt = typeof edge.getTarget === 'function' ? edge.getTarget() : null;
    const cell = id => {
      if (!id) return null;
      if (graph && typeof graph.getCellById === 'function') return graph.getCellById(id);
      return null;
    };
    const sNode = (typeof edge.getSourceCell === 'function' && edge.getSourceCell()) || cell(src && src.cell);
    const tNode = (typeof edge.getTargetCell === 'function' && edge.getTargetCell()) || cell(tgt && tgt.cell);
    return { src, tgt, sNode, tNode };
  }

  function normalConnector(sourcePoint, targetPoint, routePoints, options, edgeView) {
    const raw = [];
    if (Array.isArray(routePoints)) {
      for (const p of routePoints) {
        if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) raw.push(p);
      }
    }
    const edge = edgeView && edgeView.cell;
    if (edge) {
      const graph = (edgeView && edgeView.graph) || (typeof edge.getGraph === 'function' ? edge.getGraph() : null);
      const { src, tgt, sNode, tNode } = endpointCells(edge, edgeView, graph);
      if (sNode && tNode && src && tgt && src.port && tgt.port) {
        if (raw.length >= 2 && borderHit(sNode, raw[0]) && borderHit(tNode, raw[raw.length - 1])) {
          return pointPath(raw);
        }
        const sp = sNode.position(), ss = sNode.size();
        const tp = tNode.position(), ts = tNode.size();
        const rightward = (sp.x + ss.width / 2) <= (tp.x + ts.width / 2);
        const fpS = facingEndpoint(sNode, src.port, rightward ? 1 : -1);
        const fpT = facingEndpoint(tNode, tgt.port, rightward ? -1 : 1);
        const switched = /_in$/.test(src.port) || /_out$/.test(tgt.port);
        if (switched || legacyBeautifiedGraph(graph)) {
          const pts = [];
          if (fpS) pts.push(fpS);
          for (const p of raw) pts.push(p);
          if (fpT) pts.push(fpT);
          return pointPath(pts);
        }
      }
    }
    const pts = [];
    if (sourcePoint) pts.push(sourcePoint);
    for (const p of raw) pts.push(p);
    if (targetPoint) pts.push(targetPoint);
    return pointPath(pts);
  }

  function ensureNormalConnector(graph) {
    if (!graph) return;
    const Ctor = graph.constructor;
    if (!Ctor || typeof Ctor.registerConnector !== 'function') return;
    if (!Ctor[NORMAL_PATCH_FLAG]) {
      Ctor.registerConnector('normal', normalConnector, true);
      Ctor[NORMAL_PATCH_FLAG] = true;
      try {
        const edges = graph.getEdges();
        const pendingViews = [];
        for (const edge of edges) {
          const connector = edge.getConnector && edge.getConnector();
          if (!connector || connector.name !== 'normal') continue;
          const view = graph.findViewByCell && graph.findViewByCell(edge);
          if (view && typeof view.update === 'function') pendingViews.push(view);
        }
        if (pendingViews.length) {
          const flush = () => {
            for (const view of pendingViews) {
              try { view.update(); } catch (error) {}
            }
          };
          if (typeof requestAnimationFrame === 'function') requestAnimationFrame(flush);
          else flush();
        }
      } catch (error) {}
    }
    try { legacyBeautifiedGraph(graph); } catch (error) {}
  }

  function canonicalPort(node, portId, suffix) {
    const m = /^(.*)_(in|out)$/.exec(portId || '');
    if (!m) return null;
    const want = m[1] + '_' + suffix;
    return node && node.hasPort && node.hasPort(want) ? want : null;
  }

  function apply(graph,engine) {
    if (!graph) throw Error('画布尚未就绪，请稍后重试');
    const history = graph.getPlugin('history');
    if (!history?.isEnabled()) throw Error('当前画布无法记录撤销，请在编辑模式下重试');
    if (graph.isEdit === false) throw Error('请切换到画布编辑模式');
    ensureNormalConnector(graph);
    const plan=engine.arrange(snapshot(graph));
    graph.batchUpdate('pdmaas-beautify', () => {
      for (const n of plan.nodes) graph.getCellById(n.id).position(n.x,n.y);
      for (const r of plan.routes) {
        const edge=graph.getCellById(r.id);
        edge.setRouter('normal');
        edge.setConnector('normal');
        const src=edge.getSource(), tgt=edge.getTarget();
        const collapsed = port => /^more_(in|out)$/.test(port || '');
        if (src && src.port && !collapsed(src.port)) {
          const node=graph.getCellById(src.cell);
          const want=canonicalPort(node, src.port, 'out');
          if (want && want !== src.port) edge.setSource({...src, port:want});
        }
        if (tgt && tgt.port && !collapsed(tgt.port)) {
          const node=graph.getCellById(tgt.cell);
          const want=canonicalPort(node, tgt.port, 'in');
          if (want && want !== tgt.port) edge.setTarget({...tgt, port:want});
        }
        edge.setVertices((r.polyline || r.points).slice());
      }
    });
    invalidateLegacyCache(graph);
    try { legacyBeautifiedGraph(graph); } catch (error) {}
    if (graph.zoomToFit) graph.zoomToFit({padding:24,maxScale:1});
    return plan.metrics;
  }

  function install(engine) {
    let warnedMissingAnchor = false;
    function mount() {
      document.querySelectorAll(selector).forEach(toolbar => {
        const props=canvasProps(toolbar);
        if (props && typeof props.getGraph === 'function') {
          try { ensureNormalConnector(props.getGraph()); } catch (error) {}
        }
        let bar=customToolbarFor(toolbar, false);
        const existing=(bar && bar.querySelector('.pdmaas-beautify-control')) || toolbar.querySelector('.pdmaas-beautify-control');
        const icon=toolbar.querySelector('.icon-magic-stick');
        if (!icon && props && !warnedMissingAnchor) {
          warnedMissingAnchor = true;
          console.warn('pdmaas-patch: 未找到画布工具条锚点，当前 PDMaas 版本可能不兼容');
        }
        if (!props || props.readonly || !icon) {
          existing?.remove();
          if (bar && !bar.children.length) bar.remove();
          return;
        }
        if (existing) return;
        const slot=icon.closest('.'+toolbarClass+'-item');
        if (!slot) return;
        const control=document.createElement('span');
        control.className='pdmaas-beautify-control';
        const button=document.createElement('button');
        button.type='button';
        button.className='pdmaas-beautify';
        button.innerHTML=BEAUTIFY_ICON;
        button.dataset.tip='一键美化：紧凑排布并生成圆滑曲线连线';
        button.setAttribute('aria-label','一键美化');
        const status=document.createElement('span');
        status.className='pdmaas-beautify-status';
        status.setAttribute('role','status');
        status.hidden=true;
        let timeout;
        control.append(button,status);
        bar=customToolbarFor(toolbar, true);
        if (!bar) return;
        const sql=bar.querySelector('.pdmaas-sql-control');
        if (sql) sql.before(control);
        else bar.appendChild(control);
        button.addEventListener('click', () => {
          try {
            const live=canvasProps(toolbar);
            if (!live || live.readonly || !toolbar.isConnected) throw Error('当前画布不可编辑');
            const graph=live.getGraph();
            const m=apply(graph,engine);
            status.textContent=`已美化 · ${m.overlaps} 处重合 · ${m.crossings} 处交叉 · 可撤销`;
          } catch (error) {
            status.textContent=error.message || '美化失败';
          }
          status.hidden=false;
          clearTimeout(timeout);
          timeout=setTimeout(()=>{status.hidden=true;},6000);
        });
      });
    }
    let frame;
    new MutationObserver(mutations => {
      let hit = false;
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.matches && (n.matches(selector) || n.matches('.icon-magic-stick') || n.matches('.' + toolbarClass + '-item'))) { hit = true; break; }
          if (n.querySelector && n.querySelector(selector + ', .icon-magic-stick')) { hit = true; break; }
        }
        if (!hit) {
          for (const n of m.removedNodes) {
            if (n.nodeType !== 1) continue;
            if (n.matches && (n.matches('.' + customToolbarClass) || n.matches('.pdmaas-beautify-control'))) { hit = true; break; }
            if (n.querySelector && n.querySelector('.' + customToolbarClass + ', .pdmaas-beautify-control')) { hit = true; break; }
          }
        }
        if (hit) break;
      }
      if (!hit || frame) return;
      frame=requestAnimationFrame(()=>{frame=0;mount();});
    }).observe(document.body,{childList:true,subtree:true});
    mount();
  }

  return {install};
});
