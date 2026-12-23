(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PDMAASLayoutButton = factory();
})(globalThis, function () {
  'use strict';
  const toolbarClass = 'pdmaas-desgin-container-model-relation-relationtool';
  const selector = '.' + toolbarClass;
  const customToolbarClass = 'pdmaas-custom-toolbar';
  const BEAUTIFY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/><path d="M5 15l.6 1.6L7 17l-1.4.6L5 19l-.6-1.4L3 17l1.4-.4L5 15z"/></svg>';
  const ELK_BEAUTIFY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="6" height="4.5" rx="1"/><rect x="15" y="15.5" width="6" height="4.5" rx="1"/><path d="M9 6.25h3.5A2.5 2.5 0 0 1 15 8.75v3A3.5 3.5 0 0 0 18.5 15H20M9 6.25c4.5 0 5 11.5 10 11.5"/></svg>';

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

  const ELK_CONNECTOR_NAME = 'pdmaasElkCurve';
  const ELK_PATCH_FLAG = '__pdmaasElkCurvePatched';

  function elkCurveConnector(sourcePoint, targetPoint, routePoints, options, edgeView) {
    let d = options && typeof options.d === 'string' ? options.d : '';
    if (!d && edgeView && edgeView.cell && typeof edgeView.cell.getConnector === 'function') {
      try {
        const conn = edgeView.cell.getConnector();
        if (conn && conn.args && typeof conn.args.d === 'string') d = conn.args.d;
      } catch (e) {}
    }
    if (d) return d;
    const pts = [];
    if (sourcePoint) pts.push(sourcePoint);
    if (Array.isArray(routePoints)) for (const p of routePoints) if (p) pts.push(p);
    if (targetPoint) pts.push(targetPoint);
    return pointPath(pts);
  }

  function ensureElkCurveConnector(graph) {
    if (!graph) return;
    const Ctor = graph.constructor;
    if (!Ctor || typeof Ctor.registerConnector !== 'function') return;
    if (!Ctor[ELK_PATCH_FLAG]) {
      Ctor.registerConnector(ELK_CONNECTOR_NAME, elkCurveConnector, true);
      Ctor[ELK_PATCH_FLAG] = true;
    }
  }

  function canonicalPort(node, portId, suffix) {
    const m = /^(.*)_(in|out)$/.exec(portId || '');
    if (!m) return null;
    const want = m[1] + '_' + suffix;
    return node && node.hasPort && node.hasPort(want) ? want : null;
  }

  function writePlan(graph, plan) {
    const isElk = plan && plan.engine === 'elk';
    if (isElk) ensureElkCurveConnector(graph);
    graph.batchUpdate('pdmaas-beautify', () => {
      for (const n of plan.nodes) graph.getCellById(n.id).position(n.x,n.y);
      for (const r of plan.routes || []) {
        const edge=graph.getCellById(r.id);
        if (!edge) continue;
        edge.setRouter('normal');
        if (isElk) {
          edge.setConnector(ELK_CONNECTOR_NAME, { d: r.path || '' });
          const srcEl = edge.getSource && edge.getSource(), tgtEl = edge.getTarget && edge.getTarget();
          if (srcEl && r.sourcePort && srcEl.port !== r.sourcePort) {
            const n = graph.getCellById(srcEl.cell);
            if (n && n.hasPort && n.hasPort(r.sourcePort)) edge.setSource({ ...srcEl, port: r.sourcePort });
          }
          if (tgtEl && r.targetPort && tgtEl.port !== r.targetPort) {
            const n = graph.getCellById(tgtEl.cell);
            if (n && n.hasPort && n.hasPort(r.targetPort)) edge.setTarget({ ...tgtEl, port: r.targetPort });
          }
          edge.setVertices((r.points || []).slice());
          continue;
        }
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
        edge.setVertices((r.polyline || r.points || []).slice());
      }
    });
    invalidateLegacyCache(graph);
    try { legacyBeautifiedGraph(graph); } catch (error) {}
  }

  function apply(graph,engine) {
    if (!graph) throw Error('画布尚未就绪，请稍后重试');
    const history = graph.getPlugin('history');
    if (!history?.isEnabled()) throw Error('当前画布无法记录撤销，请在编辑模式下重试');
    if (graph.isEdit === false) throw Error('请切换到画布编辑模式');
    ensureNormalConnector(graph);
    const plan=engine.arrange(snapshot(graph));
    writePlan(graph, plan);
    if (graph.zoomToFit) graph.zoomToFit({padding:24,maxScale:1});
    return plan.metrics;
  }

  function canvasToken(graph) {
    const parts = [];
    const nodes = graph.getNodes ? graph.getNodes() : [];
    for (const n of nodes) {
      const p = n.position ? n.position() : {x:0,y:0}, s = n.size ? n.size() : {width:0,height:0};
      parts.push('n:' + n.id + ':' + p.x + ',' + p.y + ',' + s.width + ',' + s.height);
    }
    const edges = graph.getEdges ? graph.getEdges() : [];
    for (const e of edges) {
      const s = e.getSource ? e.getSource() : {}, t = e.getTarget ? e.getTarget() : {};
      const v = e.getVertices ? e.getVertices() : [];
      parts.push('e:' + e.id + ':' + (s.cell||'') + '@' + (s.port||'') + '>' + (t.cell||'') + '@' + (t.port||'') + ':' + JSON.stringify(v || []));
    }
    return parts.join(';');
  }

  function loadEngineSource(fileName) {
    if (typeof require === 'function' && typeof __dirname !== 'undefined') {
      const fs = require('fs'), path = require('path');
      return fs.readFileSync(path.join(__dirname, fileName || 'layout-engine.js'), 'utf8');
    }
    throw Error('无法读取布局引擎源码');
  }

  function buildWorkerSource(engineSource, globalName, preludeSource) {
    const gname = JSON.stringify(globalName || 'PDMAASLayout');
    return (preludeSource ? String(preludeSource) + '\n' : '') + String(engineSource) + '\n;self.onmessage = function (ev) {\n'
      + '  var data = ev.data || {};\n'
      + '  if (data.type !== "arrange") return;\n'
      + '  var t0 = Date.now();\n'
      + '  try {\n'
      + '    var result = globalThis[' + gname + '].arrange(data.input, {\n'
      + '      timeBudgetMs: data.timeBudgetMs || 0,\n'
      + '      onProgress: function (p) { self.postMessage({ type: "progress", progress: p }); }\n'
      + '    });\n'
      + '    Promise.resolve(result).then(function (plan) {\n'
      + '      self.postMessage({ type: "result", plan: plan, elapsedMs: Date.now() - t0 });\n'
      + '    }, function (err) {\n'
      + '      self.postMessage({ type: "error", code: (err && err.code) || "LAYOUT_ERROR", message: (err && err.message) || String(err), elapsedMs: Date.now() - t0 });\n'
      + '    });\n'
      + '  } catch (err) {\n'
      + '    self.postMessage({ type: "error", code: (err && err.code) || "LAYOUT_ERROR", message: (err && err.message) || String(err), elapsedMs: Date.now() - t0 });\n'
      + '  }\n'
      + '};\n';
  }

  function makeTaskRunner(opts, engine, timeBudgetMs) {
    const engineSourceOpt = opts.engineSource;
    if (typeof opts.runTask === 'function') {
      return { run: (input, onProgress) => Promise.resolve(opts.runTask(input, onProgress)), cleanup() {} };
    }
    let worker = null, blobUrl = null, usedFallback = false;
    function run(input, onProgress) {
      return new Promise((resolve, reject) => {
        function fallback() {
          if (usedFallback) return;
          usedFallback = true;
          cleanupWorker();
          onProgress({ stage: 'candidates', ratio: 0, fallback: true });
          setTimeout(() => {
            try { Promise.resolve(engine.arrange(input, { timeBudgetMs, onProgress })).then(plan => resolve({ plan, usedFallback: true }), reject); }
            catch (err) { reject(err); }
          }, 0);
        }
        function cleanupWorker() {
          if (worker) { try { worker.terminate(); } catch (e) {} worker = null; }
          if (blobUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
            try { URL.revokeObjectURL(blobUrl); } catch (e) {}
            blobUrl = null;
          }
        }
        try {
          if (typeof opts.workerFactory === 'function') {
            worker = opts.workerFactory();
          } else {
            const engineSrc = opts.engineSource || loadEngineSource(opts.engineFile);
            const preludeSrc = typeof opts.preludeLoader === 'function' ? opts.preludeLoader() : (opts.preludeSource || '');
            const src = buildWorkerSource(engineSrc, opts.globalName || 'PDMAASLayout', preludeSrc);
            const blob = new Blob([src], { type: 'application/javascript' });
            blobUrl = URL.createObjectURL(blob);
            worker = new Worker(blobUrl);
          }
        } catch (error) {
          fallback();
          return;
        }
        worker.onmessage = ev => {
          const d = (ev && ev.data) || {};
          if (d.type === 'progress') { if (d.progress) onProgress(d.progress); return; }
          if (d.type === 'result') { const plan = d.plan; cleanupWorker(); resolve({ plan, elapsedMs: d.elapsedMs, usedFallback: false }); return; }
          if (d.type === 'error') {
            const err = new Error(d.message || '美化失败'); err.code = d.code || 'LAYOUT_ERROR'; err.elapsedMs = d.elapsedMs;
            cleanupWorker(); reject(err);
          }
        };
        worker.onerror = ev => {
          if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
          if (!usedFallback) fallback();
          else { const err = new Error((ev && ev.message) || '美化计算异常'); err.code = 'WORKER_ERROR'; reject(err); }
        };
        try { worker.postMessage({ type: 'arrange', input, timeBudgetMs }); }
        catch (e) { fallback(); }
      });
    }
    function cancelWorker() {
      if (worker) { try { worker.terminate(); } catch (e) {} worker = null; }
    }
    return { run, cleanup: cancelWorker };
  }

  function startAsyncBeautify(graph, engine, opts) {
    opts = opts || {};
    if (!graph) throw Error('画布尚未就绪，请稍后重试');
    const history = graph.getPlugin('history');
    if (!history || !history.isEnabled()) throw Error('当前画布无法记录撤销，请在编辑模式下重试');
    if (graph.isEdit === false) throw Error('请切换到画布编辑模式');
    const timeBudgetMs = Number(opts.timeBudgetMs) > 0 ? Number(opts.timeBudgetMs) : 2000;
    const hardTimeoutMs = Number(opts.hardTimeoutMs) > 0 ? Number(opts.hardTimeoutMs) : 5000;
    const input = snapshot(graph);
    const startToken = canvasToken(graph);
    const runner = makeTaskRunner(opts, engine, timeBudgetMs);
    let cancelFn = null;
    const promise = new Promise((resolve, reject) => {
      let settled = false, hardTimer = null;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(hardTimer);
        runner.cleanup();
        fn(value);
      };
      cancelFn = () => {
        const err = new Error('已取消美化'); err.code = 'CANCELLED';
        finish(reject, err);
      };
      hardTimer = setTimeout(() => {
        const err = new Error('美化超时（已达到硬性时间上限），已取消计算'); err.code = 'HARD_TIMEOUT';
        finish(reject, err);
      }, hardTimeoutMs);
      const onProgress = p => { if (!settled && typeof opts.onProgress === 'function') opts.onProgress(p); };
      runner.run(input, onProgress).then(outcome => {
        if (settled) return;
        const plan = outcome && outcome.plan ? outcome.plan : outcome;
        if (canvasToken(graph) !== startToken) {
          finish(resolve, { applied: false, discarded: true, reason: '计算期间画布已修改，结果未应用', elapsedMs: outcome && outcome.elapsedMs });
          return;
        }
        try {
          ensureNormalConnector(graph);
          applyPlanSafe(graph, plan);
        } catch (err) { finish(reject, err); return; }
        finish(resolve, { applied: true, discarded: false, metrics: plan.metrics || {}, elapsedMs: (outcome && outcome.elapsedMs) || 0, usedFallback: !!(outcome && outcome.usedFallback) });
      }, err => finish(reject, err));
    });
    return { promise, cancel: () => { if (cancelFn) cancelFn(); } };
  }

  function applyPlanSafe(graph, plan) {
    if (!plan || !Array.isArray(plan.nodes)) throw Error('布局结果无效，已保留原布局');
    writePlan(graph, plan);
    const zoom = () => { try { if (graph.zoomToFit) graph.zoomToFit({padding:24,maxScale:1}); } catch (e) {} };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(zoom);
    else setTimeout(zoom, 0);
  }

  const STAGE_PROGRESS = {
    start: ['准备布局数据', 0, 2],
    placement: ['排布优化搜索', 2, 28],
    'direct-routes': ['排布连线初算', 28, 35],
    detours: ['绕行路线计算', 35, 42],
    candidates: ['候选布局筛选', 20, 56],
    'local-search': ['局部交换优化', 56, 68],
    tracks: ['走线轨道调整', 68, 80],
    curves: ['曲线与走线验证', 80, 99],
    'route-gen': ['生成候选走线', 80, 90],
    measure: ['交叉与重合校验', 80, 96],
    'elk-layout': ['ELK 分层与交叉最小化', 2, 45],
    'elk-curves': ['圆角平滑曲线拟合', 45, 60],
    deoverlap: ['分车道去重合调整', 60, 86],
    verify: ['几何指标复核', 86, 99],
    done: ['完成', 100, 100]
  };

  function createProgressPanel(relation, onCancel) {
    const el=document.createElement('div');
    el.className='pdmaas-beautify-progress';
    el.setAttribute('role','status');
    el.setAttribute('aria-live','polite');
    el.hidden=true;
    el.addEventListener('mousedown', e => e.stopPropagation());
    el.addEventListener('click', e => e.stopPropagation());
    const top=document.createElement('div');
    top.className='pdmaas-beautify-progress-top';
    const stageEl=document.createElement('span');
    stageEl.className='pdmaas-beautify-progress-stage';
    stageEl.textContent='美化计算中';
    const timeEl=document.createElement('span');
    timeEl.className='pdmaas-beautify-progress-time';
    timeEl.textContent='0.0s';
    const cancelBtn=document.createElement('button');
    cancelBtn.type='button';
    cancelBtn.className='pdmaas-beautify-progress-cancel';
    cancelBtn.textContent='取消';
    cancelBtn.title='取消本次美化计算';
    cancelBtn.addEventListener('click', e => { e.stopPropagation(); onCancel(); });
    top.append(stageEl, timeEl, cancelBtn);
    const track=document.createElement('div');
    track.className='pdmaas-beautify-progress-track';
    const fill=document.createElement('div');
    fill.className='pdmaas-beautify-progress-bar';
    track.appendChild(fill);
    el.append(top, track);
    relation.appendChild(el);
    return { el, stageEl, timeEl, fill, shown: 0 };
  }

  function install(engine, installOpts) {
    installOpts = installOpts || {};
    const elkEngine = installOpts.elkEngine || null;
    const defaultElkTip = '大图/复杂关系美化（ELK 分层）：交叉更少、不穿节点，支持更大画布（后台计算，可取消）';
    const v1Tip = '一键美化：紧凑排布并生成圆滑曲线连线（后台计算，可取消）';
    let warnedMissingAnchor = false;
    let cachedElkSrc = null;
    const loadElkBundled = () => {
      if (installOpts.elkBundledSource) return installOpts.elkBundledSource;
      if (!cachedElkSrc) cachedElkSrc = loadEngineSource('elk.bundled.js');
      return cachedElkSrc;
    };

    function createJobControl(toolbar, bar, cfg) {
      const control=document.createElement('span');
      control.className=cfg.wrapperCls;
      const button=document.createElement('button');
      button.type='button';
      button.className=cfg.btnCls;
      button.innerHTML=cfg.icon;
      button.dataset.tip=cfg.tip;
      button.setAttribute('aria-label',cfg.aria);
      const status=document.createElement('span');
      status.className='pdmaas-beautify-status'+(cfg.isElk ? ' pdmaas-elk-status' : '');
      status.setAttribute('role','status');
      status.hidden=true;
      control.append(button,status);

      const shared = toolbar.__pdmaasBeautifyShared || (toolbar.__pdmaasBeautifyShared = { buttons: [], jobs: [], panel: null });
      if (!shared.buttons.includes(button)) shared.buttons.push(button);
      const syncButtons = () => { for (const b of shared.buttons) if (b.isConnected || shared.buttons.length === 1) b.disabled = shared.jobs.length > 0; };

      let runningJob=null, showTimer=null, clockTimer=null, statusTimeout=null, startAt=0;
      const now=()=> (typeof performance!=='undefined' && performance.now ? performance.now() : Date.now());
      const showStatus=text => {
        status.textContent=text;
        status.hidden=false;
        clearTimeout(statusTimeout);
        statusTimeout=setTimeout(()=>{status.hidden=true;},6000);
      };
      const updateTime=() => {
        if (!shared.panel || shared.panel.el.hidden) return;
        shared.panel.timeEl.textContent=((now()-startAt)/1000).toFixed(1)+'s';
      };
      const updateProgress=p => {
        if (!p || !shared.panel) return;
        const info=STAGE_PROGRESS[p.stage] || ['布局计算中', 20, 95];
        const target=info[1]+(info[2]-info[1])*(Number(p.ratio)||0);
        if (target>shared.panel.shown) shared.panel.shown=target;
        const pct=Math.min(100, Math.round(shared.panel.shown));
        shared.panel.fill.style.width=pct+'%';
        shared.panel.stageEl.textContent=info[0]+' · '+pct+'%';
        updateTime();
      };
      const cleanupJob=() => {
        clearTimeout(showTimer); showTimer=null;
        clearInterval(clockTimer); clockTimer=null;
        runningJob=null;
        if (!shared.jobs.length) {
          shared.jobs = [];
          if (shared.panel) shared.panel.el.hidden=true;
          const rel=toolbar.closest('.pdmaas-desgin-container-model-relation');
          if (rel) rel.__pdmaasCancelActive = null;
        }
        syncButtons();
        button.removeAttribute('aria-busy');
        button.classList.remove('pdmaas-beautify-busy');
        button.dataset.tip=cfg.tip;
      };

      bar.appendChild(control);
      button.addEventListener('mousedown', e => e.stopPropagation());
      button.addEventListener('click', e => {
        e.stopPropagation();
        if (runningJob || shared.jobs.length) return;
        try {
          const live=canvasProps(toolbar);
          if (!live || live.readonly || !toolbar.isConnected) throw Error('当前画布不可编辑');
          const graph=live.getGraph();
          const relation=toolbar.closest('.pdmaas-desgin-container-model-relation') || document.body;
          status.hidden=true;
          startAt=now();
          if (!shared.panel || !shared.panel.el.isConnected) {
            shared.panel=createProgressPanel(relation, () => {
              const c = relation.__pdmaasCancelActive;
              if (typeof c === 'function') c();
            });
          } else if (shared.panel.el.parentNode !== relation) {
            relation.appendChild(shared.panel.el);
          }
          shared.panel.shown=0;
          shared.panel.fill.style.width='0%';
          shared.panel.stageEl.textContent='准备布局数据';
          shared.panel.timeEl.textContent='0.0s';
          shared.panel.el.hidden=true; // 延迟 150ms 显示，避免快任务闪烁

          const jobOpts = cfg.isElk ? {
            timeBudgetMs: 4000,
            hardTimeoutMs: 12000,
            engineFile: 'layout-elk.js',
            globalName: 'PDMAASLayoutElk',
            engineSource: installOpts.elkEngineSource,
            preludeLoader: loadElkBundled,
            onProgress: updateProgress
          } : {
            timeBudgetMs: 2000,
            hardTimeoutMs: 5000,
            engineSource: installOpts.engineSource,
            onProgress: updateProgress
          };
          const job=startAsyncBeautify(graph, cfg.engine, jobOpts);
          runningJob=job;
          shared.jobs.push(job);
          relation.__pdmaasCancelActive = () => { try { job.cancel(); } catch (e) {} };
          syncButtons();
          button.setAttribute('aria-busy','true');
          button.classList.add('pdmaas-beautify-busy');
          button.dataset.tip='美化计算中…可点击上方进度条的“取消”终止';
          showTimer=setTimeout(()=>{ if (runningJob===job && shared.panel) shared.panel.el.hidden=false; },150);
          clockTimer=setInterval(updateTime,100);
          const finishJob=(fn) => {
            const idx = shared.jobs.indexOf(job);
            if (idx !== -1) shared.jobs.splice(idx, 1);
            cleanupJob(); fn();
          };
          job.promise.then(result => {
            finishJob(() => {
              if (result.discarded) { showStatus(result.reason || '画布已修改，本次结果未应用'); return; }
              const m=result.metrics || {};
              const sec=((result.elapsedMs || (now()-startAt))/1000).toFixed(2);
              const ov=m.overlaps == null ? 0 : m.overlaps, cr=m.crossings == null ? 0 : m.crossings;
              showStatus(`已美化 · ${ov} 处重合 · ${cr} 处交叉 · 计算 ${sec}s · 可撤销`);
            });
          }, error => {
            finishJob(() => {
              const code=error && error.code;
              if (code==='CANCELLED') showStatus('已取消美化，画布保持原样');
              else if (code==='BUDGET_EXCEEDED' || code==='HARD_TIMEOUT') showStatus('美化超时：限定时间内未找到满足条件的布局，已保留原布局');
              else showStatus((error && error.message) || '美化失败');
            });
          });
        } catch (error) {
          cleanupJob();
          showStatus((error && error.message) || '美化失败');
        }
      });
      return control;
    }

    function mount() {
      document.querySelectorAll(selector).forEach(toolbar => {
        const props=canvasProps(toolbar);
        if (props && typeof props.getGraph === 'function') {
          try { ensureNormalConnector(props.getGraph()); } catch (error) {}
        }
        let bar=customToolbarFor(toolbar, false);
        const v1Existing=(bar && bar.querySelector('.pdmaas-beautify-control')) || toolbar.querySelector('.pdmaas-beautify-control');
        const elkExisting=bar && bar.querySelector('.pdmaas-elk-control');
        const icon=toolbar.querySelector('.icon-magic-stick');
        if (!icon && props && !warnedMissingAnchor) {
          warnedMissingAnchor = true;
          console.warn('pdmaas-patch: 未找到画布工具条锚点，当前 PDMaas 版本可能不兼容');
        }
        if (!props || props.readonly || !icon) {
          v1Existing?.remove();
          elkExisting?.remove();
          if (bar && !bar.children.length) bar.remove();
          return;
        }
        if (!bar) bar=customToolbarFor(toolbar, true);
        if (!bar) return;
        const slot=icon.closest('.'+toolbarClass+'-item');
        if (!slot) return;

        let v1El = v1Existing;
        if (!v1El) {
          v1El = createJobControl(toolbar, bar, {
            isElk: false, wrapperCls: 'pdmaas-beautify-control', btnCls: 'pdmaas-beautify',
            icon: BEAUTIFY_ICON, tip: v1Tip, aria: '一键美化', engine
          });
          const sql=bar.querySelector('.pdmaas-sql-control');
          if (sql) sql.before(v1El);
        }
        if (elkEngine && !elkExisting) {
          const elkEl = createJobControl(toolbar, bar, {
            isElk: true, wrapperCls: 'pdmaas-elk-control', btnCls: 'pdmaas-beautify pdmaas-elk-btn',
            icon: ELK_BEAUTIFY_ICON, tip: defaultElkTip, aria: '大图美化(ELK)', engine: elkEngine
          });
          v1El.after(elkEl);
        }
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
            if (n.matches && (n.matches('.' + customToolbarClass) || n.matches('.pdmaas-beautify-control') || n.matches('.pdmaas-elk-control'))) { hit = true; break; }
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

  return { install, apply, snapshot, buildWorkerSource, startAsyncBeautify, canvasToken, elkCurveConnector };
});
