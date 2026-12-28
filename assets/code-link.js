(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PDMAASCodeLink = factory();
})(globalThis, function () {
  'use strict';

  const toolbarClass = 'pdmaas-desgin-container-model-relation-relationtool';
  const selector = '.' + toolbarClass;
  const customToolbarClass = 'pdmaas-custom-toolbar';
  const META_KEY = 'pdmaasCodeLink';
  const META_PATH = 'attrs/' + META_KEY;
  const LINK_COLOR = '#d3869b';
  const LINK_DASH = '0,5';
  const LINK_WIDTH = 2;
  const DEFAULT_LABEL = '代码关联';
  const HOVER_CLASS = 'g-code-link-pick-hover';

  const CODE_LINK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="3.5" width="7" height="5" rx="1"/><rect x="14.5" y="15.5" width="7" height="5" rx="1"/><path d="M9.5 6h5a4 4 0 0 1 4 4v4.5" stroke-dasharray="1.5 2.5"/><path d="M16.4 12.2l2.1 2.6 2.1-2.6"/></svg>';

  function cloneJson(v) {
    if (v === undefined || v === null) return v;
    try { return JSON.parse(JSON.stringify(v)); } catch (error) { return undefined; }
  }

  function readProp(edge, path, fallback) {
    if (!edge || typeof edge.prop !== 'function') return fallback;
    const v = edge.prop(path);
    return v === undefined ? fallback : v;
  }

  function writeProp(edge, path, value) {
    edge.prop(path, value);
  }

  function toLabelArray(raw) {
    if (Array.isArray(raw)) return raw.slice();
    if (raw && typeof raw === 'object') {
      return Object.keys(raw)
        .sort(function (a, b) {
          const na = Number(a), nb = Number(b);
          if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
          return String(a).localeCompare(String(b));
        })
        .map(function (k) { return raw[k]; })
        .filter(function (v) { return v && typeof v === 'object'; });
    }
    return [];
  }

  function getLabels(edge) {
    const raw = readProp(edge, 'labels', undefined);
    if (raw !== undefined && !Array.isArray(raw)) {
      const arr = toLabelArray(raw);
      try { setLabels(edge, arr, { ignore: true }); } catch (error) {}
      return arr;
    }
    if (edge && typeof edge.getLabels === 'function') {
      try { return toLabelArray(edge.getLabels() || []); } catch (error) {}
    }
    return toLabelArray(readProp(edge, 'labels', []));
  }

  function setLabels(edge, labels, opts) {
    const arr = toLabelArray(labels);
    const options = opts || { ignore: false };
    if (typeof edge.setLabels === 'function') edge.setLabels(arr, options);
    else writeProp(edge, 'labels', arr);
  }

  function labelText(label) {
    if (!label || !label.attrs) return '';
    const labelObj = label.attrs.label, textObj = label.attrs.text;
    const v = labelObj && labelObj.text !== undefined && labelObj.text !== null ? labelObj.text
      : (textObj && textObj.text !== undefined && textObj.text !== null ? textObj.text : '');
    return String(v).trim();
  }

  function buildLabel(text) {
    return {
      position: { distance: 0.5 },
      attrs: {
        label: { text: text || DEFAULT_LABEL, fill: LINK_COLOR, fontSize: 11 },
        rect: {
          ref: 'label', fill: '#282828', 'fill-opacity': 0.92,
          rx: 3, ry: 3, refWidth: 1, refHeight: 1, refX: 0, refY: 0,
          stroke: LINK_COLOR, 'stroke-width': 0.6
        }
      }
    };
  }

  function isCodeLink(edge) {
    if (!edge) return false;
    if (typeof edge.isEdge === 'function' && !edge.isEdge()) return false;
    const meta = readProp(edge, META_PATH, null);
    return !!(meta && typeof meta === 'object' && meta.v === 1) || !!meta;
  }

  function cleanLineForCodeLink(prevLine) {
    const next = Object.assign({}, prevLine || {});
    delete next.strokeDasharray;
    delete next.strokeWidth;
    delete next.strokeLinecap;
    next.stroke = LINK_COLOR;
    next['stroke-width'] = LINK_WIDTH;
    next['stroke-dasharray'] = LINK_DASH;
    next['stroke-linecap'] = 'round';
    next['stroke-opacity'] = 0.95;
    next.sourceMarker = { name: null };
    next.targetMarker = { name: 'open-block' };
    return next;
  }

  function buildCodeLinkMeta(prevLine, labelTextValue, autoLabel) {
    return {
      v: 1,
      autoLabel: !!autoLabel,
      labelText: labelTextValue || DEFAULT_LABEL,
      prev: { line: cloneJson(prevLine) || {} }
    };
  }

  function readAllAttrs(edge) {
    if (edge && typeof edge.getAttrs === 'function') return cloneJson(edge.getAttrs()) || {};
    return cloneJson(readProp(edge, 'attrs', {})) || {};
  }

  function applyCodeLinkStyle(edge, options) {
    if (!edge) return false;
    if (isCodeLink(edge)) return false;
    const opts = options || {};
    const attrs = readAllAttrs(edge);
    const line = attrs.line || {};
    const labels = getLabels(edge);
    const hasTextLabel = labels.some(l => !!labelText(l));
    const labelTextValue = opts.label || DEFAULT_LABEL;
    const meta = buildCodeLinkMeta(line, labelTextValue, !hasTextLabel);
    attrs.line = cleanLineForCodeLink(line);
    attrs[META_KEY] = meta;
    writeProp(edge, 'attrs', attrs);
    if (!hasTextLabel) setLabels(edge, [buildLabel(labelTextValue)]);
    return true;
  }

  function clearCodeLinkStyle(edge) {
    if (!isCodeLink(edge)) return false;
    const meta = readProp(edge, META_PATH, {}) || {};
    const prevLine = (meta.prev && meta.prev.line) || {};
    const attrs = readAllAttrs(edge);
    const curLine = attrs.line || {};
    const nextLine = cloneJson(prevLine) || {};
    if (curLine.stroke && curLine.stroke !== LINK_COLOR && nextLine.stroke !== curLine.stroke) {
      nextLine.stroke = curLine.stroke;
    }
    if (nextLine['stroke-dasharray'] === undefined && nextLine.strokeDasharray === undefined) {
      nextLine['stroke-dasharray'] = '0';
    }
    if (!nextLine.sourceMarker || typeof nextLine.sourceMarker !== 'object') nextLine.sourceMarker = { name: null };
    if (!nextLine.targetMarker || typeof nextLine.targetMarker !== 'object') nextLine.targetMarker = { name: null };
    attrs.line = nextLine;
    delete attrs[META_KEY];
    writeProp(edge, 'attrs', attrs);
    if (meta.autoLabel) {
      const keep = getLabels(edge).filter(l => labelText(l) !== (meta.labelText || DEFAULT_LABEL));
      setLabels(edge, keep);
    }
    return true;
  }

  function toggleCodeLink(edge) {
    if (isCodeLink(edge)) {
      clearCodeLinkStyle(edge);
      return false;
    }
    applyCodeLinkStyle(edge);
    return true;
  }

  function baseOfPort(portId) {
    return String(portId || '').replace(/_(in|out)$/, '');
  }

  function fieldLabelForPort(node, portId, rowEl) {
    const base = baseOfPort(portId);
    try {
      const od = (typeof node.prop === 'function' && node.prop('originData')) || {};
      const fields = od.fields || [];
      const hit = fields.find(f => String(f.id) === base);
      if (hit) return { table: od.defKey || '', field: hit.defKey || base };
    } catch (error) {}
    const rowText = rowEl && rowEl.children && rowEl.children[1] ? String(rowEl.children[1].textContent || '').trim() : '';
    return { table: '', field: rowText || base };
  }

  function findExistingConnection(graph, src, tgt) {
    if (!graph || typeof graph.getEdges !== 'function') return null;
    const edges = graph.getEdges() || [];
    for (const e of edges) {
      const es = e.getSource ? e.getSource() : readProp(e, 'source', null);
      const et = e.getTarget ? e.getTarget() : readProp(e, 'target', null);
      if (!es || !et) continue;
      if (String(es.cell || '') === String(src.cell) && String(es.port || '') === String(src.port) &&
          String(et.cell || '') === String(tgt.cell) && String(et.port || '') === String(tgt.port)) {
        return e;
      }
    }
    return null;
  }

  function createCodeLinkEdge(graph, src, tgt, options) {
    if (!graph || typeof graph.addEdge !== 'function') throw new Error('画布尚未就绪');
    if (!src || !tgt || !src.cell || !tgt.cell || !src.port || !tgt.port) throw new Error('请选择源表与目标表的字段');
    const srcCell = graph.getCellById(src.cell), tgtCell = graph.getCellById(tgt.cell);
    if (!srcCell || !tgtCell) throw new Error('所选字段所在节点不存在');
    if (src.port.startsWith('more_') || tgt.port.startsWith('more_')) throw new Error('节点字段已折叠，请展开后再创建代码关联');
    if (String(src.cell) === String(tgt.cell) && baseOfPort(src.port) === baseOfPort(tgt.port)) {
      throw new Error('起点与终点是同一字段；表内自关联请选择不同字段');
    }
    const duplicate = findExistingConnection(graph, src, tgt);
    if (duplicate) return { created: false, edge: duplicate };
    const opts = options || {};
    const labelTextValue = opts.label || DEFAULT_LABEL;
    const initialLine = cleanLineForCodeLink({ 'stroke-width': 1, 'stroke-dasharray': '0' });
    const spec = {
      shape: 'edge',
      cellType: 'edge',
      source: { cell: String(src.cell), port: String(src.port) },
      target: { cell: String(tgt.cell), port: String(tgt.port) },
      router: { name: 'normal' },
      connector: { name: 'normal' },
      attrs: {
        line: initialLine,
        pdmaasCodeLink: buildCodeLinkMeta({ stroke: 'rgb(122, 167, 250)', 'stroke-width': 1, 'stroke-dasharray': '0', sourceMarker: { name: 'er-1' }, targetMarker: { name: 'er-n' } }, labelTextValue, true)
      },
      labels: [buildLabel(labelTextValue)]
    };
    const beforeIds = new Set((typeof graph.getEdges === 'function' ? graph.getEdges() : []).map(e => String(e.id)));
    let edge = null;
    const create = () => { edge = graph.addEdge(spec); };
    try {
      if (typeof graph.batchUpdate === 'function') graph.batchUpdate('pdmaas-code-link-create', create);
      else create();
    } catch (error) {
      const leftovers = (typeof graph.getEdges === 'function' ? graph.getEdges() : []).filter(e => !beforeIds.has(String(e.id)));
      for (const le of leftovers) {
        try { if (typeof graph.removeCell === 'function') graph.removeCell(le); else le.remove(); } catch (cleanupErr) {
          try { le.remove && le.remove(); } catch (ignore) {}
        }
      }
      throw error;
    }
    return { created: true, edge };
  }

  function isFieldRowDiv(el) {
    if (!el || el.nodeType !== 1 || !el.children || el.children.length !== 6) return false;
    for (let i = 0; i < 6; i++) {
      const c = el.children[i];
      if (!c.classList || !c.classList.contains('physical-entity-node-text')) return false;
    }
    return true;
  }

  function findFieldRowFromTarget(target) {
    if (!target || typeof target.closest !== 'function') return null;
    if (!target.closest('foreignObject')) return null;
    let cur = target;
    for (let depth = 0; cur && depth < 8; depth++, cur = cur.parentElement) {
      if (isFieldRowDiv(cur)) return cur;
      if (cur.matches && cur.matches('g.x6-node')) break;
    }
    return null;
  }

  function pickPortForRowY(candidates, rowY, opts) {
    const maxDist = (opts && opts.maxDist) || 18;
    let best = null, bestDist = Infinity;
    for (const c of candidates || []) {
      const portId = c.portId || c.port || '';
      if (!portId || /^more_(in|out)$/.test(portId)) continue;
      const m = /^(.*)_(in|out)$/.exec(portId);
      if (!m) continue;
      const y = Number(c.y);
      if (!Number.isFinite(y) || !Number.isFinite(rowY)) continue;
      const dist = Math.abs(y - rowY);
      if (dist <= maxDist && dist < bestDist) {
        best = { base: m[1], portId, dist };
        bestDist = dist;
      }
    }
    return best;
  }

  function portForFieldRow(graph, node, rowEl, suffix) {
    if (!node || !rowEl || typeof rowEl.getBoundingClientRect !== 'function') return null;
    const rowRect = rowEl.getBoundingClientRect();
    if (!rowRect || !rowRect.height) return null;
    const rowY = rowRect.top + rowRect.height / 2;
    let nodeEl = null;
    try {
      if (graph) {
        const view = (typeof graph.getCellView === 'function' && graph.getCellView(node)) ||
          (typeof graph.findViewByCell === 'function' && graph.findViewByCell(node));
        if (view) nodeEl = view.container || view.el;
      }
    } catch (error) {}
    if (!nodeEl && typeof document !== 'undefined') {
      nodeEl = document.querySelector('g.x6-node[data-cell-id="' + String(node.id).replace(/"/g, '\\"') + '"]');
    }
    if (!nodeEl) return null;
    const portEls = nodeEl.querySelectorAll('.x6-port-body');
    const candidates = [];
    for (let i = 0; i < portEls.length; i++) {
      const pid = portEls[i].getAttribute('port');
      if (!pid) continue;
      const r = portEls[i].getBoundingClientRect();
      if (!r || (!r.height && !r.width)) continue;
      candidates.push({ portId: pid, y: r.top + r.height / 2 });
    }
    const hit = pickPortForRowY(candidates, rowY, { maxDist: Math.max(12, rowRect.height * 0.6) });
    if (!hit) return null;
    const want = hit.base + '_' + (suffix === 'in' ? 'in' : 'out');
    if (typeof node.hasPort !== 'function' || node.hasPort(want)) return want;
    if (node.hasPort(hit.portId)) return hit.portId;
    return null;
  }

  function isTargetInside(el, root) {
    return !!(el && root && root.contains && root.contains(el));
  }

  function canvasProps(toolbar) {
    const key = Object.keys(toolbar).find(k => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
    for (let fiber = key && toolbar[key]; fiber; fiber = fiber.return) {
      const props = fiber.memoizedProps;
      if (typeof props?.getGraph === 'function' && typeof props.autoLayout === 'function') return props;
    }
    return null;
  }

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

  function savedButtonVisible() {
    try {
      if (typeof localStorage === 'undefined') return true;
      const raw = localStorage.getItem('pdmaas-toolbar-buttons');
      if (!raw) return true;
      const parsed = JSON.parse(raw);
      return !(parsed && parsed.codeLink === false);
    } catch (error) { return true; }
  }

  const controllers = new Set();
  let globalBound = false;

  function bindGlobalListeners() {
    if (globalBound || typeof document === 'undefined') return;
    globalBound = true;

    document.addEventListener('mousedown', e => {
      for (const c of controllers) {
        if (!c.active || e.button !== 0 || !isTargetInside(e.target, c.relation)) continue;
        if (!c.interceptTarget(e.target)) continue;
        e.stopPropagation();
      }
    }, true);

    document.addEventListener('mouseup', e => {
      for (const c of controllers) {
        if (!c.active || e.button !== 0 || !isTargetInside(e.target, c.relation)) continue;
        if (!c.interceptTarget(e.target)) continue;
        e.stopPropagation();
      }
    }, true);

    document.addEventListener('click', e => {
      for (const c of controllers) {
        if (!c.active) continue;
        if (!isTargetInside(e.target, c.relation)) {
          if (e.target && e.target.closest && e.target.closest('.pdmaas-code-link-hint')) continue;
          c.setMode(false);
          continue;
        }
        const target = c.resolveTarget(e.target);
        if (!target) continue;
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        c.handlePick(target);
        break;
      }
    }, true);

    document.addEventListener('pointermove', e => {
      for (const c of controllers) {
        if (!c.active) continue;
        if (!isTargetInside(e.target, c.relation)) {
          if (c.hoverRow) c.clearHover();
          continue;
        }
        const row = findFieldRowFromTarget(e.target);
        if (row !== c.hoverRow) c.setHover(row);
      }
    }, true);

    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (typeof document !== 'undefined' && document.querySelector('#pdmaas-sql-modal')) return;
      for (const c of controllers) {
        if (c.active) {
          e.preventDefault();
          e.stopPropagation();
          c.setMode(false);
          break;
        }
      }
    }, true);
  }

  function createController(opts) {
    const relation = opts.relation;
    const bar = opts.bar;
    const button = opts.button;
    let hintEl = null;
    let modeActive = false;
    const state = {
      relation,
      pending: null,
      hoverRow: null,
      get active() { return modeActive; },
      interceptTarget(target) {
        return !!this.resolveTarget(target);
      },
      resolveTarget(target) {
        if (!target || typeof target.closest !== 'function') return null;
        const edgeEl = target.closest('g.x6-edge');
        if (edgeEl) {
          const graph = this.getGraph();
          const id = edgeEl.getAttribute('data-cell-id');
          const edge = graph && id ? graph.getCellById(id) : null;
          if (edge) return { kind: 'edge', edge };
        }
        const nodeEl = target.closest('g.x6-node');
        if (nodeEl && target.closest('foreignObject')) {
          const row = findFieldRowFromTarget(target);
          if (row) return { kind: 'row', row, nodeEl, rowEl: row };
        }
        return null;
      },
      getGraph() {
        try {
          const live = canvasProps(opts.toolbar);
          if (live && live.readonly) return null;
          const graph = live && typeof live.getGraph === 'function' ? live.getGraph() : null;
          if (graph && graph.isEdit === false) return null;
          return graph;
        } catch (error) { return null; }
      },
      isReadonlyCanvas() {
        try {
          const live = canvasProps(opts.toolbar);
          const graph = live && typeof live.getGraph === 'function' ? live.getGraph() : null;
          return !!(live && live.readonly) || (graph && graph.isEdit === false);
        } catch (error) { return false; }
      },
      clearHover() {
        if (state.hoverRow) {
          try { state.hoverRow.classList.remove(HOVER_CLASS); } catch (error) {}
          state.hoverRow = null;
        }
      },
      setHover(row) {
        this.clearHover();
        if (row) {
          state.hoverRow = row;
          row.classList.add(HOVER_CLASS);
        }
      },
      showHint(text, isWarn) {
        if (!hintEl) {
          hintEl = document.createElement('div');
          hintEl.className = 'pdmaas-code-link-hint';
          hintEl.setAttribute('role', 'status');
          relation.appendChild(hintEl);
        }
        hintEl.textContent = text;
        hintEl.classList.toggle('pdmaas-code-link-hint-warn', !!isWarn);
        hintEl.hidden = false;
        bar.classList.add('pdmaas-code-link-busy-hint');
      },
      renderHint(flash, isWarn) {
        let main;
        if (this.isReadonlyCanvas()) {
          main = '代码关联：当前画布为只读模式，请切换到编辑模式';
          isWarn = true;
        } else if (!this.pending) {
          main = '代码关联：依次点击源字段行与目标字段行；点已有连线可切换；Esc 退出';
        } else {
          main = '起点：' + this.pending.label + ' → 请点目标字段行（Esc 退出）';
        }
        this.showHint(flash ? flash + '｜' + main : main, isWarn);
      },
      handlePick(target) {
        if (this.isReadonlyCanvas()) {
          this.renderHint('当前为只读模式，无法修改连线', true);
          return;
        }
        const graph = this.getGraph();
        if (!graph) {
          this.renderHint('画布尚未就绪，请稍后重试', true);
          return;
        }
        if (target.kind === 'edge') {
          try {
            const nowCode = toggleCodeLink(target.edge);
            this.pending = null;
            this.renderHint(nowCode ? '已设为代码关联' : '已恢复普通连线');
          } catch (error) {
            try { console.error('[pdmaas-patch] code-link toggle failed:', error && (error.stack || error)); } catch (e) {}
            this.renderHint((error && error.message) || '切换失败', true);
          }
          return;
        }
        const graphNode = graph.getCellById(target.nodeEl.getAttribute('data-cell-id')) || null;
        if (!graphNode) {
          this.renderHint('未找到该字段所属节点，请重试', true);
          return;
        }
        const suffix = this.pending ? 'in' : 'out';
        const portId = portForFieldRow(graph, graphNode, target.rowEl, suffix);
        if (!portId) {
          this.renderHint('未识别到该行对应的字段端口，请点击具体字段所在行', true);
          return;
        }
        const info = fieldLabelForPort(graphNode, portId, target.rowEl);
        const fullLabel = (info.table ? info.table + '.' : '') + info.field;
        if (!this.pending) {
          this.pending = { cell: String(graphNode.id), port: portId, label: fullLabel };
          this.renderHint();
          return;
        }
        try {
          const res = createCodeLinkEdge(graph, { cell: this.pending.cell, port: this.pending.port }, { cell: String(graphNode.id), port: portId });
          const fromLabel = this.pending.label;
          this.pending = null;
          if (!res.created) {
            try { if (graph.select) graph.select(res.edge); } catch (error) {}
            this.renderHint('已存在相同连线，已选中');
          } else {
            this.renderHint('已建代码关联：' + fromLabel + ' → ' + fullLabel);
          }
        } catch (error) {
          try { console.error('[pdmaas-patch] code-link create failed:', error && (error.stack || error.message || error)); } catch (e) {}
          this.renderHint((error && error.message) || '创建失败', true);
        }
      },
      setMode(on) {
        modeActive = !!on;
        button.classList.toggle('pdmaas-code-link-active', state.active);
        button.setAttribute('aria-pressed', state.active ? 'true' : 'false');
        relation.classList.toggle('pdmaas-code-link-mode', state.active);
        if (state.active) {
          this.pending = null;
          this.renderHint();
        } else {
          this.pending = null;
          this.clearHover();
          if (hintEl) hintEl.hidden = true;
          bar.classList.remove('pdmaas-code-link-busy-hint');
        }
      }
    };
    return state;
  }

  function mountForToolbar(toolbar) {
    if (toolbar.querySelector(':scope > .pdmaas-code-link-placeholder')) return;
    const icon = toolbar.querySelector('.icon-magic-stick');
    if (!icon) return;
    const relation = toolbar.closest('.pdmaas-desgin-container-model-relation');
    if (!relation || relation.querySelector('.pdmaas-code-link-control')) return;
    const bar = customToolbarFor(toolbar, true);
    if (!bar) return;

    const control = document.createElement('span');
    control.className = 'pdmaas-code-link-control';
    control.style.display = savedButtonVisible() ? '' : 'none';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pdmaas-code-link-btn';
    button.innerHTML = CODE_LINK_ICON;
    button.dataset.tip = '代码关联：点击两个表的字段创建无数据库外键的代码级连线（点线+箭头）；也可切换已有连线';
    button.setAttribute('aria-label', '代码关联');
    button.setAttribute('aria-pressed', 'false');
    control.appendChild(button);

    const sql = bar.querySelector('.pdmaas-sql-control');
    if (sql) sql.before(control);
    else bar.appendChild(control);

    const controller = createController({ toolbar, bar, button, relation });
    controllers.add(controller);

    button.addEventListener('mousedown', e => e.stopPropagation());
    button.addEventListener('click', e => {
      e.stopPropagation();
      controller.setMode(!controller.active);
    });
  }

  function install() {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    bindGlobalListeners();
    function mount() {
      document.querySelectorAll(selector).forEach(mountForToolbar);
    }
    let frame = 0;
    new MutationObserver(mutations => {
      let hit = false;
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.matches && (n.matches(selector) || n.matches('.icon-magic-stick'))) { hit = true; break; }
          if (n.querySelector && n.querySelector(selector + ', .icon-magic-stick')) { hit = true; break; }
        }
        if (hit) break;
      }
      if (!hit || frame) return;
      frame = requestAnimationFrame(() => { frame = 0; mount(); });
    }).observe(document.body, { childList: true, subtree: true });
    mount();
  }

  return {
    install,
    META_KEY,
    LINK_COLOR,
    LINK_DASH,
    isCodeLink,
    applyCodeLinkStyle,
    clearCodeLinkStyle,
    toggleCodeLink,
    createCodeLinkEdge,
    isFieldRowDiv,
    findFieldRowFromTarget,
    pickPortForRowY,
    portForFieldRow
  };
});
