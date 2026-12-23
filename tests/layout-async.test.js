const assert = require('assert');
const path = require('path');
const { performance } = require('perf_hooks');
const engine = require(path.join(__dirname, '..', 'assets', 'layout-engine.js'));
const layoutButton = require(path.join(__dirname, '..', 'assets', 'layout-button.js'));

function makeCase(n, m) {
  const cols = Math.max(4, Math.round(Math.sqrt(n) * 1.2));
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: `n${i}`, x: (i % cols) * 360, y: Math.floor(i / cols) * 300, width: 300, height: 260, ports: {}
  }));
  const edges = [], req = new Map(nodes.map(nd => [nd.id, { L: 0, R: 0 }]));
  function addEdge(si, ti) {
    const src = nodes[si], tgt = nodes[ti], goR = src.x <= tgt.x, ss = goR ? 'R' : 'L', ts = goR ? 'L' : 'R';
    const sp = `s${si}_${req.get(src.id)[ss]}_${ss}`, tp = `t${ti}_${req.get(tgt.id)[ts]}_${ts}`;
    req.get(src.id)[ss]++; req.get(tgt.id)[ts]++;
    src.ports[sp] = { x: ss === 'L' ? 0 : src.width, y: 1 };
    tgt.ports[tp] = { x: ts === 'L' ? 0 : tgt.width, y: 1 };
    edges.push({ id: `e${edges.length}`, source: { cell: src.id, port: sp }, target: { cell: tgt.id, port: tp } });
  }
  for (let i = 1; i < n && edges.length < Math.floor(m / 2); i++) addEdge(Math.floor((i - 1) / 2), i);
  while (edges.length < m) {
    const si = (edges.length * 37 + 11) % n, ti = (edges.length * 97 + 53) % n;
    addEdge(si, si === ti ? (ti + 1) % n : ti);
  }
  for (const nd of nodes) {
    const L = [], R = [];
    for (const k of Object.keys(nd.ports)) (k.endsWith('_L') ? L : R).push(k);
    for (const list of [L, R]) {
      list.forEach((k, idx) => {
        nd.ports[k].y = list.length <= 1 ? nd.height / 2 : Math.round((16 + (nd.height - 32) * idx / (list.length - 1)) * 100) / 100;
      });
    }
  }
  return { nodes, edges };
}

(async function run() {
  // 1. Engine cooperative soft budget and progress callback
  const heavy = makeCase(40, 80);
  const progress = [];
  let budgetResult = null, budgetError = null;
  const t0 = performance.now();
  try {
    budgetResult = engine.arrange(heavy, {
      timeBudgetMs: 1500,
      onProgress: p => progress.push(p)
    });
  } catch (e) {
    budgetError = e;
  }
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 2600, `budgeted arrange took too long: ${Math.round(elapsed)}ms`);
  assert.ok(progress.length >= 1, 'arrange should report progress through onProgress');
  assert.ok(progress.length <= 35, `progress callbacks should be rate-limited, got ${progress.length}`);
  assert.ok(budgetResult || (budgetError && budgetError.code === 'BUDGET_EXCEEDED'), budgetError || 'no result');

  // 2. Async beautify orchestration exports
  assert.strictEqual(typeof layoutButton.startAsyncBeautify, 'function', 'missing startAsyncBeautify');
  assert.strictEqual(typeof layoutButton.buildWorkerSource, 'function', 'missing buildWorkerSource');

  function makeFakeGraph(nodeCount, edgeCount) {
    const positions = new Map();
    for (let i = 0; i < nodeCount; i++) positions.set(`n${i}`, { x: i * 10, y: i * 20 });
    let batchCalls = 0, zoomCalls = 0;
    const nodes = [];
    for (let i = 0; i < nodeCount; i++) {
      const id = `n${i}`;
      nodes.push({
        id,
        prop: key => (key === 'cellType' ? 'physical-entity-node' : key === 'lock' ? 0 : undefined),
        getParent: () => null,
        getAngle: () => 0,
        isVisible: () => true,
        position: (x, y) => {
          if (x === undefined) return { x: positions.get(id).x, y: positions.get(id).y };
          positions.set(id, { x, y });
        },
        size: () => ({ width: 120, height: 80 }),
        hasPort: p => p === 'p_out' || p === 'p_in',
        getPort: () => ({ group: 'g' }),
        getPortsPosition: () => ({ p_out: { position: { x: 120, y: 40 } }, p_in: { position: { x: 0, y: 40 } } })
      });
    }
    const edges = [];
    for (let i = 0; i < edgeCount; i++) {
      const id = `e${i}`;
      let src = { cell: `n${i}`, port: 'p_out' }, tgt = { cell: `n${i + 1}`, port: 'p_in' };
      const verts = [];
      edges.push({
        id,
        isVisible: () => true,
        getParent: () => null,
        getTerminal: key => (key === 'source' ? { ...src } : { ...tgt }),
        getSource: () => ({ ...src }),
        getTarget: () => ({ ...tgt }),
        setRouter() {}, setConnector() {},
        setSource: s => { src = { ...src, ...s }; },
        setTarget: t => { tgt = { ...tgt, ...t }; },
        setVertices: v => { verts.length = 0; verts.push(...v); },
        getVertices: () => verts.slice()
      });
    }
    const byId = new Map([...nodes, ...edges].map(c => [c.id, c]));
    const history = { isEnabled: () => true };
    const graph = {
      getNodes: () => nodes,
      getEdges: () => edges,
      getCellById: id => byId.get(id),
      getPlugin: name => (name === 'history' ? history : null),
      isEdit: true,
      batchUpdate: (label, fn) => { batchCalls++; fn(); },
      zoomToFit: () => { zoomCalls++; },
      on() {}, off() {}
    };
    return {
      graph,
      positions,
      getBatchCalls: () => batchCalls,
      getZoomCalls: () => zoomCalls,
      moveNode: (id, x, y) => positions.set(id, { x, y })
    };
  }

  // 3. Normal async apply writes once via batchUpdate
  {
    const fg = makeFakeGraph(4, 3);
    const fakePlan = {
      nodes: Array.from({ length: 4 }, (_, i) => ({ id: `n${i}`, x: 100 + i * 50, y: 200 + i * 30 })),
      routes: [{ id: 'e0', polyline: [{ x: 0, y: 0 }, { x: 20, y: 20 }], points: [{ x: 0, y: 0 }] }],
      metrics: { overlaps: 0, crossings: 0 }
    };
    let workerProgress = [];
    const job = layoutButton.startAsyncBeautify(fg.graph, engine, {
      runTask: async (input, onProgress) => {
        onProgress({ stage: 'candidates', ratio: 0.5 });
        return fakePlan;
      }
    });
    const result = await job.promise;
    assert.strictEqual(result.applied, true);
    assert.strictEqual(result.discarded, false);
    assert.strictEqual(fg.getBatchCalls(), 1, 'must apply via a single batchUpdate');
    assert.strictEqual(fg.positions.get('n0').x, 100);
  }

  // 4. Canvas modified while computing -> discard result, do not write back
  {
    const fg = makeFakeGraph(4, 2);
    const job = layoutButton.startAsyncBeautify(fg.graph, engine, {
      runTask: async input => {
        fg.moveNode('n0', 999, 999); // simulate user dragging during worker computation
        return { nodes: input.nodes.map(n => ({ ...n, x: 500, y: 500 })), routes: [], metrics: { overlaps: 0, crossings: 0 } };
      }
    });
    const result = await job.promise;
    assert.strictEqual(result.applied, false);
    assert.strictEqual(result.discarded, true);
    assert.strictEqual(fg.getBatchCalls(), 0, 'must not overwrite user edits made during computation');
  }

  // 5. Cancel rejects with CANCELLED without applying
  {
    const fg = makeFakeGraph(4, 2);
    const job = layoutButton.startAsyncBeautify(fg.graph, engine, {
      hardTimeoutMs: 2000,
      runTask: () => new Promise(() => {}) // never resolves; cancel must terminate/reject
    });
    setTimeout(() => job.cancel(), 20);
    let err = null;
    try { await job.promise; } catch (e) { err = e; }
    assert.ok(err && err.code === 'CANCELLED', err || 'expected CANCELLED error');
    assert.strictEqual(fg.getBatchCalls(), 0);
  }

  // 6. Hard timeout terminates non-responsive task
  {
    const fg = makeFakeGraph(4, 2);
    const t0 = performance.now();
    const job = layoutButton.startAsyncBeautify(fg.graph, engine, {
      hardTimeoutMs: 80,
      runTask: () => new Promise(() => {})
    });
    let err = null;
    try { await job.promise; } catch (e) { err = e; }
    assert.ok(err && err.code === 'HARD_TIMEOUT', err || 'expected HARD_TIMEOUT');
    assert.ok(performance.now() - t0 < 600, 'hard timeout should fire promptly');
    assert.strictEqual(fg.getBatchCalls(), 0);
  }

  // 7. Worker creation blocked -> fallback to budgeted main-thread arrange
  {
    const fg = makeFakeGraph(5, 4);
    const job = layoutButton.startAsyncBeautify(fg.graph, engine, {
      timeBudgetMs: 2000,
      workerFactory: () => { throw new Error('Worker blocked'); }
    });
    const result = await job.promise;
    assert.strictEqual(result.applied, true);
    assert.strictEqual(result.usedFallback, true);
    assert.strictEqual(fg.getBatchCalls(), 1);
  }

  console.log('layout-async tests passed');

  // Legacy ELK connector cleanup compatibility
  {
    const Ctor = function FakeGraphForLegacy() {};
    Ctor.registry = {};
    Ctor.registerConnector = (name, fn) => { Ctor.registry[name] = fn; };
    let edgeConn = { name: 'pdmaasElkCurve', args: { d: 'M 0 0 C 1 1 2 2 3 3' } };
    const edge = {
      getConnector: () => edgeConn,
      setConnector: (name, args) => { edgeConn = args === undefined ? { name } : { name, args }; },
      getSource: () => ({ cell: 'n1', port: 'a_out' }), getTarget: () => ({ cell: 'n2', port: 'b_in' }),
      getVertices: () => [{ x: 10, y: 0 }, { x: 20, y: 0 }]
    };
    const n1 = { id: 'n1', position: () => ({ x: 0, y: 0 }), size: () => ({ width: 50, height: 40 }) };
    const n2 = { id: 'n2', position: () => ({ x: 100, y: 0 }), size: () => ({ width: 50, height: 40 }) };
    const fgLegacy = new Ctor();
    fgLegacy.getEdges = () => [edge];
    fgLegacy.getCellById = id => (id === 'n1' ? n1 : n2);
    fgLegacy.findViewByCell = () => null;
    fgLegacy.batchUpdate = (label, fn) => { fgLegacy.batches = (fgLegacy.batches || 0) + 1; fn(); };
    layoutButton.ensureNormalConnector(fgLegacy);
    assert.ok(typeof Ctor.registry.pdmaasElkCurve === 'function', 'legacy connector alias registered');
    assert.strictEqual(edgeConn.name, 'normal', 'legacy edge converted to normal');
    assert.strictEqual(edgeConn.args, undefined, 'legacy connector args cleared');
    assert.strictEqual(fgLegacy.batches, 1, 'cleanup in single batch');
    layoutButton.ensureNormalConnector(fgLegacy);
    assert.strictEqual(fgLegacy.batches, 1, 'idempotent second call does not batch again');
  }

})().catch(err => { console.error(err); process.exit(1); });
