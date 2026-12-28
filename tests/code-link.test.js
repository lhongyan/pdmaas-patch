'use strict';

const assert = require('assert');
const path = require('path');
const mod = require(path.join(__dirname, '..', 'assets', 'code-link.js'));
const sqlMod = require(path.join(__dirname, '..', 'assets', 'sql-button.js'));

function getByPath(obj, path) {
  if (Array.isArray(path)) {
    return path.reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
  }
  const parts = String(path).split('/');
  return parts.reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
}

function setByPath(obj, path, value) {
  const parts = (Array.isArray(path) ? path : String(path).split('/')).slice();
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k];
  }
  cur[parts[parts.length - 1]] = value;
}

function delByPath(obj, path) {
  const parts = (Array.isArray(path) ? path : String(path).split('/')).slice();
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur == null) return;
    cur = cur[parts[i]];
  }
  if (cur && typeof cur === 'object') delete cur[parts[parts.length - 1]];
}

class MockCell {
  constructor(spec) {
    this.data = JSON.parse(JSON.stringify(spec));
    this.id = this.data.id;
    this._labels = this.data.labels || [];
  }

  isEdge() { return (this.data.shape || this.data.cellType) === 'edge' || this.data.cellType === 'edge'; }
  isNode() { return !this.isEdge(); }

  prop(key, value) {
    if (value === undefined && arguments.length === 1) return getByPath(this.data, key);
    setByPath(this.data, key, value);
  }

  removeProp(key) { delByPath(this.data, key); }

  getSource() { return this.data.source; }
  setSource(s) { this.data.source = s; }
  getTarget() { return this.data.target; }
  setTarget(t) { this.data.target = t; }
  getLabels() { return JSON.parse(JSON.stringify([...this._labels])); }
  setLabels(ls, opts) { this._labels = JSON.parse(JSON.stringify(Array.isArray(ls) ? ls : [])); this.data.labels = JSON.parse(JSON.stringify(this._labels)); }
  hasPort(portId) { return (this.data.ports || []).includes(portId); }
  getGraph() { return this._graph; }
}

function makeNode(id, defKey, fields) {
  const fieldDefs = fields.map(f => ({ id: f, defKey: f }));
  const ports = [];
  for (const f of fields) ports.push(f + '_in', f + '_out');
  const n = new MockCell({
    id,
    shape: 'physical-entity-node',
    cellType: 'physical-entity-node',
    originData: { id: 'entity-' + id, defKey, fields: fieldDefs },
    ports: { items: ports.map(p => ({ id: p })) }
  });
  n._ports = ports;
  n.hasPort = p => n._ports.includes(p);
  return n;
}

function makeGraph() {
  const nodes = [
    makeNode('nA', 't_order', ['id', 'user_id', 'tenant_code']),
    makeNode('nB', 't_user', ['id', 'org_id']),
    makeNode('nC', 't_org', ['id', 'name'])
  ];
  const cells = new Map(nodes.map(n => [n.id, n]));
  const edges = [];
  const added = new MockCell({
    id: 'e-fk', shape: 'edge', cellType: 'edge',
    source: { cell: 'nA', port: 'user_id_out' },
    target: { cell: 'nB', port: 'id_in' },
    attrs: { line: { stroke: 'rgb(122, 167, 250)', 'stroke-width': 1, 'stroke-dasharray': '0', sourceMarker: { name: 'er-1' }, targetMarker: { name: 'er-n' } } },
    labels: []
  });
  edges.push(added);
  cells.set(added.id, added);

  let counter = 1;
  const batches = [];
  const graph = {
    nodes,
    edges,
    batches,
    addedCount: 0,
    getCellById(id) { return cells.get(id) || null; },
    getEdges() { return edges.slice(); },
    getNodes() { return nodes.slice(); },
    select(edge) { this.selectedEdge = edge; },
    batchUpdate(name, fn) {
      if (typeof name === 'function') { fn(); return; }
      const before = {
        edges: edges.slice(),
        props: edges.map(e => [e.data, e._labels])
      };
      batches.push(before);
      try { fn(); } finally { this.addedCount++; }
    },
    undoLastBatch() {
      const before = batches.pop();
      edges.length = 0;
      for (const id of Array.from(cells.keys())) {
        const c = cells.get(id);
        if (c.isEdge()) cells.delete(id);
      }
      before.edges.forEach((e, i) => {
        e.data = JSON.parse(JSON.stringify(before.props[i][0]));
        e._labels = JSON.parse(JSON.stringify(before.props[i][1]));
        edges.push(e);
        cells.set(e.id, e);
      });
    },
    addEdge(spec) {
      const id = 'gen-edge-' + counter++;
      const e = new MockCell(Object.assign({ id }, spec));
      e._graph = graph;
      edges.push(e);
      cells.set(id, e);
      return e;
    }
  };
  return graph;
}

// 1. Style apply/clear roundtrip on normal FK edge
const g1 = makeGraph();
const fkEdge = g1.getCellById('e-fk');
const origAttrsLine = JSON.parse(JSON.stringify(fkEdge.prop('attrs/line')));
assert.strictEqual(mod.isCodeLink(fkEdge), false);
assert.strictEqual(mod.applyCodeLinkStyle(fkEdge), true);
assert.strictEqual(mod.isCodeLink(fkEdge), true);
assert.strictEqual(mod.applyCodeLinkStyle(fkEdge), false, 'apply twice is a no-op');
const lineWhileCode = fkEdge.prop('attrs/line');
assert.strictEqual(lineWhileCode['stroke-dasharray'], '0,5');
assert.strictEqual(lineWhileCode['stroke-linecap'], 'round');
assert.strictEqual(lineWhileCode.targetMarker.name, 'open-block');
assert.strictEqual(lineWhileCode.sourceMarker.name, null);
assert.strictEqual(fkEdge.getLabels().length, 1);
assert.strictEqual(fkEdge.getLabels()[0].attrs.label.text, '代码关联');
assert.ok(fkEdge.prop('attrs/pdmaasCodeLink'));

assert.strictEqual(mod.clearCodeLinkStyle(fkEdge), true);
assert.strictEqual(mod.isCodeLink(fkEdge), false);
assert.strictEqual(fkEdge.prop('attrs/pdmaasCodeLink'), undefined);
assert.deepStrictEqual(fkEdge.prop('attrs/line'), origAttrsLine);
assert.strictEqual(fkEdge.getLabels().length, 0);
assert.strictEqual(fkEdge.getLabels().length, 0);
assert.ok(!JSON.stringify(fkEdge.data).includes('pdmaasCodeLink'), 'no leftover meta key in serialized cell');

// Pre-existing custom label is preserved
fkEdge.setLabels([{ attrs: { label: { text: '自定义标签' } } }]);
fkEdge.prop('attrs/line/sourceMarker', { name: 'er-1' });
assert.strictEqual(mod.toggleCodeLink(fkEdge), true);
assert.strictEqual(fkEdge.getLabels().length, 1);
assert.strictEqual(fkEdge.getLabels()[0].attrs.label.text, '自定义标签');
fkEdge.prop('attrs/line/stroke', '#fe8019'); // user changes color while code-link
assert.strictEqual(mod.toggleCodeLink(fkEdge), false);
assert.strictEqual(fkEdge.prop('attrs/line/stroke'), '#fe8019');
assert.strictEqual(fkEdge.getLabels().length, 1);
assert.strictEqual(fkEdge.getLabels()[0].attrs.label.text, '自定义标签');

// 2. Create code-link edge
const g2 = makeGraph();
const r1 = mod.createCodeLinkEdge(
  g2,
  { cell: 'nA', port: 'tenant_code_out' },
  { cell: 'nC', port: 'name_in' }
);
assert.strictEqual(r1.created, true);
assert.strictEqual(r1.edge.getSource().port, 'tenant_code_out');
assert.strictEqual(r1.edge.getTarget().port, 'name_in');
assert.strictEqual(r1.edge.prop('connector').name, 'normal');
assert.strictEqual(r1.edge.prop('router').name, 'normal');
assert.strictEqual(mod.isCodeLink(r1.edge), true);
assert.strictEqual(g2.edges.length, 2);
assert.strictEqual(g2.batches.length, 1, 'creation wrapped in a single batch for undo');

// Duplicate connection not re-added
const dup = mod.createCodeLinkEdge(g2, { cell: 'nA', port: 'tenant_code_out' }, { cell: 'nC', port: 'name_in' });
assert.strictEqual(dup.created, false);
assert.strictEqual(dup.edge.id, r1.edge.id);
assert.strictEqual(g2.edges.length, 2);

// Same field self-port rejected; different field self-join allowed
assert.throws(() => mod.createCodeLinkEdge(g2, { cell: 'nA', port: 'id_out' }, { cell: 'nA', port: 'id_in' }), /同一字段/);
const selfJoin = mod.createCodeLinkEdge(g2, { cell: 'nA', port: 'id_out' }, { cell: 'nA', port: 'user_id_in' });
assert.strictEqual(selfJoin.created, true);
assert.throws(() => mod.createCodeLinkEdge(g2, { cell: 'nA', port: 'more_out' }, { cell: 'nB', port: 'id_in' }), /折叠/);

// Undo last batch removes created code-link edge cleanly
const edgeCountBeforeUndo = g2.edges.length;
g2.undoLastBatch();
assert.strictEqual(g2.edges.length, edgeCountBeforeUndo - 1);

// Failure during styling rolls back the newly added edge (no orphan bare edge left)
g2.removeCell = cell => {
  const idx = g2.edges.indexOf(cell);
  if (idx >= 0) g2.edges.splice(idx, 1);
};
const brokenGraph = Object.create(g2);
brokenGraph.addEdge = spec => {
  g2.addEdge(spec); // simulate X6 adding to model and then native listener throwing
  throw new Error("Cannot read properties of undefined (reading 'name')");
};
const beforeFailCount = g2.edges.length;
assert.throws(() => mod.createCodeLinkEdge(brokenGraph, { cell: 'nB', port: 'org_id_out' }, { cell: 'nC', port: 'name_in' }), /reading 'name'/);
assert.strictEqual(g2.edges.length, beforeFailCount, 'failed addEdge cleaned up newly added orphan edges');

// Marker objects always present even when converting/clearing plain edge without markers
const noMarkerEdge = new MockCell({ id: 'nm', shape: 'edge', source: { cell: 'nA', port: 'id_out' }, target: { cell: 'nB', port: 'id_in' }, attrs: { line: { stroke: '#fff' } } });
mod.applyCodeLinkStyle(noMarkerEdge);
assert.ok(noMarkerEdge.prop('attrs/line/targetMarker') && noMarkerEdge.prop('attrs/line/sourceMarker'));
mod.clearCodeLinkStyle(noMarkerEdge);
assert.ok(typeof noMarkerEdge.prop('attrs/line/sourceMarker') === 'object');
assert.ok(typeof noMarkerEdge.prop('attrs/line/targetMarker') === 'object');

// 3. pickPortForRowY
const candidates = [
  { portId: 'f1_out', y: 100 },
  { portId: 'f1_in', y: 100 },
  { portId: 'f2_out', y: 126 },
  { portId: 'more_out', y: 150 },
  { portId: 'weird-port', y: 152 }
];
const pick1 = mod.pickPortForRowY(candidates, 112, { maxDist: 18 });
assert.strictEqual(pick1.base, 'f1');
const pick2 = mod.pickPortForRowY(candidates, 121, { maxDist: 18 });
assert.strictEqual(pick2.base, 'f2');
assert.strictEqual(mod.pickPortForRowY(candidates, 170, { maxDist: 18 }), null);
assert.strictEqual(mod.pickPortForRowY([{ portId: 'more_out', y: 100 }], 100, { maxDist: 20 }), null);

// 4. DOM helpers with minimal element stubs
function stubEl(tag, classes, children) {
  const el = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    classList: { contains: c => (classes || []).includes(c) },
    children: children || [],
    parentElement: null,
    closest(sel) {
      let cur = this;
      while (cur) {
        if (cur.matches && cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    matches(sel) {
      if (sel === 'foreignObject') return this.tagName === 'FOREIGNOBJECT';
      if (sel === 'g.x6-node') return this.tagName === 'G' && (this.classListSet || []).includes('x6-node');
      return false;
    }
  };
  for (const c of el.children) c.parentElement = el;
  return el;
}
function fieldRow(text) {
  const kids = [0, 1, 2, 3, 4, 5].map(i => stubEl('span', ['physical-entity-node-text']));
  kids[1].textContent = text;
  return stubEl('div', [], kids);
}
const fo = stubEl('foreignObject', []);
const titleDiv = stubEl('div', ['physical-entity-node-text']);
titleDiv.parentElement = fo; fo.children.push(titleDiv);
const r1Div = fieldRow('code_col'); fo.children.push(r1Div); r1Div.parentElement = fo;
const innerSpan = r1Div.children[1].children[0] || stubEl('span', [], []);
innerSpan.parentElement = r1Div.children[1];
const textNodeTarget = r1Div.children[1];
assert.strictEqual(mod.isFieldRowDiv(r1Div), true);
assert.strictEqual(mod.findFieldRowFromTarget(innerSpan), r1Div);
assert.strictEqual(mod.findFieldRowFromTarget(textNodeTarget), r1Div);
assert.strictEqual(mod.findFieldRowFromTarget(titleDiv), null);

// 5. collectSelection exposes codeLink flag
const nodeX = makeNode('nx', 'tab_x', ['id']);
const nodeY = makeNode('ny', 'tab_y', ['id']);
nodeX.prop('cellType', 'physical-entity-node');
nodeY.prop('cellType', 'physical-entity-node');
const plainE = new MockCell({ id: 'pe', shape: 'edge', source: { cell: 'nx', port: 'id_out' }, target: { cell: 'ny', port: 'id_in' }, attrs: { line: {} } });
const codeE = new MockCell({ id: 'ce', shape: 'edge', source: { cell: 'ny', port: 'id_out' }, target: { cell: 'nx', port: 'id_in' }, attrs: { line: {} } });
mod.applyCodeLinkStyle(codeE);
const sel = sqlMod.collectSelection({
  getSelectedCells: () => [nodeX],
  getNodes: () => [nodeX, nodeY],
  getEdges: () => [plainE, codeE]
});
assert.deepStrictEqual(sel.relations.map(r => r.codeLink), [false, true]);

console.log('code-link tests passed');

// Dirty non-array labels (legacy {"0": {...}} from JSON script) must not throw and self-heal
{
  const e = new MockCell({ id: 'dirty', cellType: 'edge', shape: 'edge', source: {cell:'a', port:'f1_out'}, target: {cell:'b', port:'f2_in'}, attrs: { line: { stroke: '#fff' } } });
  const lbl = { attrs: { label: { text: '关联' } }, position: { distance: 0.5 } };
  e._labels = { '0': lbl };
  e.data.labels = e._labels;
  assert.strictEqual(mod.isCodeLink(e), false);
  assert.strictEqual(mod.applyCodeLinkStyle(e), true);
  assert(Array.isArray(e.data.labels));
  assert.strictEqual(mod.clearCodeLinkStyle(e), true);
  assert(Array.isArray(e.data.labels));
}

console.log('code-link dirty labels ok');
