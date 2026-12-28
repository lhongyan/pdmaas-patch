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


  // Regression: writePlan must keep engine-chosen sourcePort/targetPort so curve vertices match bound ports
  {
    let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    let caseIn = null;
    for (let trial = 0; trial < 60 && !caseIn; trial++) {
      const nodes = [], edges = [];
      for (let i = 0; i < 8; i++) {
        nodes.push({ id: 't' + i, x: rnd() * 1200, y: rnd() * 900, width: 400, height: 200,
          ports: { f0_in: { x: 0, y: 50 }, f0_out: { x: 400, y: 50 }, f1_in: { x: 0, y: 80 }, f1_out: { x: 400, y: 80 } } });
      }
      for (let e = 0; e < 10; e++) {
        const si = Math.floor(rnd() * 8); let ti = Math.floor(rnd() * 8); if (si === ti) ti = (ti + 1) % 8;
        edges.push({ id: 'e' + e, source: { cell: nodes[si].id, port: rnd() < 0.3 ? 'f0_in' : 'f0_out' }, target: { cell: nodes[ti].id, port: rnd() < 0.3 ? 'f0_out' : 'f1_in' } });
      }
      try {
        const p = engine.arrange({ nodes, edges }, { timeBudgetMs: 1500 });
        if (p.routes.some(r => r.sourcePort && /_in$/.test(r.sourcePort)) || p.routes.some(r => r.targetPort && /_out$/.test(r.targetPort))) caseIn = { nodes, edges };
      } catch (e) {}
    }
    assert.ok(caseIn, 'found non-canonical port case');

    const reg = {};
    class FakeG { static registerConnector(name, fn) { reg[name] = fn; } }
    const pos = new Map(caseIn.nodes.map(n => [n.id, { x: n.x, y: n.y }]));
    const fNodes = caseIn.nodes.map(cn => ({
      id: cn.id, prop: k => (k === 'cellType' ? 'physical-entity-node' : 0), getParent: () => null, getAngle: () => 0, isVisible: () => true,
      position(x, y) { if (x === undefined) return { ...pos.get(cn.id) }; pos.set(cn.id, { x, y }); },
      size: () => ({ width: cn.width, height: cn.height }), hasPort: p => p in cn.ports, getPort: p => ({ group: 'g', id: p }),
      getPortsPosition: () => { const o = {}; for (const k in cn.ports) o[k] = { position: { ...cn.ports[k] } }; return o; }
    }));
    const fEdges = caseIn.edges.map(ce => {
      let src = { ...ce.source }, tgt = { ...ce.target }, verts = [], conn = { name: 'normal' };
      return {
        id: ce.id, isVisible: () => true, getParent: () => null, getTerminal: k => ({ ...(k === 'source' ? src : tgt) }), getSource: () => ({ ...src }), getTarget: () => ({ ...tgt }),
        getSourceCell: () => fNodes.find(n => n.id === src.cell), getTargetCell: () => fNodes.find(n => n.id === tgt.cell), getGraph: () => g,
        setRouter() {}, setConnector: n => { conn = { name: n }; }, getConnector: () => ({ ...conn }),
        setSource: s2 => { src = { ...src, ...s2 }; }, setTarget: t2 => { tgt = { ...tgt, ...t2 }; }, setVertices: v => { verts = v.slice(); }, getVertices: () => verts.slice()
      };
    });
    const byId = new Map([...fNodes, ...fEdges].map(x => [x.id, x]));
    const g = new FakeG();
    Object.assign(g, { getNodes: () => fNodes, getEdges: () => fEdges, getCellById: id => byId.get(id), isEdit: true, getPlugin: () => ({ isEnabled: () => true }), batchUpdate: (l, fn) => fn(), zoomToFit() {}, on() {}, off() {} });
    layoutButton.apply(g, engine);

    for (const e of fEdges) {
      const src = e.getSource(), tgt = e.getTarget();
      const sn = g.getCellById(src.cell), tn = g.getCellById(tgt.cell);
      const sp = sn.getPortsPosition('g')[src.port].position, tp = tn.getPortsPosition('g')[tgt.port].position;
      const sourcePoint = { x: sn.position().x + sp.x, y: sn.position().y + sp.y };
      const targetPoint = { x: tn.position().x + tp.x, y: tn.position().y + tp.y };
      const d = reg.normal(sourcePoint, targetPoint, e.getVertices(), {}, { cell: e, graph: g });
      const nums = d.match(/-?\d+(?:\.\d+)?/g).map(Number);
      const sx = nums[0], sy = nums[1], tx = nums[nums.length - 2], ty = nums[nums.length - 1];
      assert.ok(Math.hypot(sx - sourcePoint.x, sy - sourcePoint.y) < 0.5, 'rendered start must match bound source port');
      assert.ok(Math.hypot(tx - targetPoint.x, ty - targetPoint.y) < 0.5, 'rendered end must match bound target port');
    }
  }

  // Regression: nodes taller than ALL_CURVE_BASE_H (e.g. expanded 52-field tables in 07-归档监控及其他)
  // must not overlap each other after arrange, and metrics.minGap must reflect real node separation.
  function assertNoNodeOverlap(plan, label, minExpectedGap = 16) {
    const ns = plan.nodes;
    let minGap = Infinity;
    for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
      const a = ns[i], b = ns[j];
      const dx = Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width));
      const dy = Math.max(a.y - (b.y + b.height), b.y - (a.y + a.height));
      if (dx < 1 && dy < 1) assert.fail(label + ': overlapping node rects ' + a.id + ' <-> ' + b.id);
      minGap = Math.min(minGap, Math.max(dx, dy));
    }
    assert.ok(minGap >= minExpectedGap, label + ': expected min node gap >= ' + minExpectedGap + ', got ' + minGap);
    if (plan.metrics && typeof plan.metrics.minGap === 'number') {
      assert.ok(plan.metrics.minGap <= minGap + 1.5, label + ': reported minGap ' + plan.metrics.minGap + ' exceeds actual ' + minGap);
    }
  }

  const tallFixture = require(path.join(__dirname, 'fixtures', 'tall-nodes-overlap-input.json'));
  const tallPlan = engine.arrange(tallFixture, { timeBudgetMs: 2000 });
  assertNoNodeOverlap(tallPlan, 'real 07 tall-node fixture');

  for (const heights of [
    [1394, 1316, 744, 510, 484, 458, 432, 432, 328, 302, 224, 198, 172, 150, 600, 900, 432, 260],
    [1500, 1500, 1500, 400, 400, 400, 432, 432, 432, 432, 432, 432, 1400, 1300, 1200, 1100],
  ]) {
    const n = heights.length;
    const mk = makeCase(n, 28);
    mk.nodes.forEach((nd, i) => {
      const oldH = nd.height;
      nd.height = heights[i];
      nd.width = (i % 5 === 0) ? 620 : 480;
      for (const k of Object.keys(nd.ports)) {
        const p = nd.ports[k];
        p.x = p.x === 0 ? 0 : nd.width;
        p.y = Math.min(nd.height - 20, Math.max(20, Math.round(p.y * nd.height / oldH)));
      }
    });
    const plan = engine.arrange(mk, { timeBudgetMs: 2000 });
    assertNoNodeOverlap(plan, 'varied heights case ' + heights.length);
  }
  console.log('tall-node non-overlap layout tests passed');

  // Regression: X6 virtualRender leaves WAITING views with flag=0 after bulk position moves;
  // those never mount (invisible nodes with edges pointing into empty space). repairRendererViews must heal them.
  assert.strictEqual(typeof layoutButton.repairRendererViews, 'function', 'missing repairRendererViews export');
  (function () {
    const calls = [];
    const fakeViews = {
      stuck1: { state: 2, flag: 0, view: { cell: { id: 'stuck1' }, container: { childElementCount: 0 }, getBootstrapFlag: () => 16 } },
      stuck2Offscreen: { state: 2, flag: 0, view: { cell: { id: 'stuck2Offscreen' }, container: { childElementCount: 0 }, getBootstrapFlag: () => 16 } },
      healthyMounted: { state: 1, flag: 0, view: { cell: { id: 'healthyMounted' }, container: { childElementCount: 30 }, getBootstrapFlag: () => 16 } },
      healthyWaiting: { state: 2, flag: (1 << 30) | 16, view: { cell: { id: 'healthyWaiting' }, container: { childElementCount: 0 }, getBootstrapFlag: () => 16 } },
    };
    const schedule = {
      views: fakeViews,
      renderArea: { isIntersectWithRect: () => false }, // no-op on its own; repair passes updated renderArea
      requestViewUpdate(view, flags, opts, pri, flushFlag) {
        calls.push({ id: view.cell.id, flags, opts });
        // mimic X6: non-async runs immediately; keep state 2 unless FLAG_INSERT passed and renderArea allows
      },
    };
    let renderAreaSet = 0;
    const fakeGraph = {
      getGraphArea: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
      renderer: {
        schedule,
        setRenderArea(area) { renderAreaSet++; schedule.renderArea = { area, isIntersectWithRect: () => true }; },
      },
    };
    const healed = layoutButton.repairRendererViews(fakeGraph);
    assert.ok(renderAreaSet >= 1, 'renderArea should be synced from graph.getGraphArea()');
    assert.ok(healed >= 2, 'should attempt to heal the two flag=0 stuck views');
    for (const id of ['stuck1', 'stuck2Offscreen']) {
      assert.ok(fakeViews[id].flag & (1 << 30), id + ': rec.flag must retain FLAG_INSERT for future flushes');
      const c = calls.filter(x => x.id === id);
      assert.ok(c.length >= 1, id + ': requestViewUpdate called');
      assert.ok(c.some(x => (x.flags & (1 << 30)) && (x.flags & 16)), id + ': called with FLAG_INSERT | bootstrap');
      assert.ok(c.some(x => x.opts && x.opts.async === false), id + ': called synchronously ({async:false})');
    }
    assert.ok(!calls.some(x => x.id === 'healthyMounted'), 'mounted views must not be touched');
    assert.strictEqual(fakeViews.healthyWaiting.flag, (1 << 30) | 16, 'healthy waiting flags preserved');
  })();
  console.log('repairRendererViews unit test passed');

})().catch(err => { console.error(err); process.exit(1); });

(function testSnapshotLaysOutUnmountedPorts() {
  const nodes = [];
  const mounted = new Set();
  const makeNode = (id, x, y) => ({
    id,
    prop: k => (k === 'cellType' ? 'physical-entity-node' : undefined),
    getParent: () => null,
    getAngle: () => 0,
    isVisible: () => true,
    position: () => ({ x, y }),
    size: () => ({ width: 480, height: 432 }),
    hasPort: p => p === 'f1_out' || p === 'f1_in',
    getPort: p => ({ id: p, group: p.endsWith('_in') ? 'in' : 'out' }),
    getPortsPosition: group => mounted.has(id)
      ? { f1_in: { position: { x: 0, y: 79 } }, f1_out: { position: { x: 480, y: 79 } } }
      : { f1_in: { position: { x: 0, y: 911 } }, f1_out: { position: { x: 480, y: 911 } } }
  });
  const n0 = makeNode('n0', 0, 0), n1 = makeNode('n1', 800, 0);
  n0.getPortsPosition = group => ({ f1_in: { position: { x: 0, y: 79 } }, f1_out: { position: { x: 480, y: 79 } } });
  mounted.add('n0');
  nodes.push(n0, n1);
  const edge = {
    id: 'e0', isVisible: () => true, getParent: () => null,
    getTerminal: k => (k === 'source' ? { cell: 'n0', port: 'f1_out' } : { cell: 'n1', port: 'f1_in' })
  };
  const origArea = { x: 100, y: 100, width: 500, height: 500 };
  const schedule = {
    renderArea: origArea,
    views: {
      n0: { state: 1, flag: 1, view: { cell: n0, container: { childNodes: [1] }, getBootstrapFlag: () => 0 } },
      n1: { state: 2, flag: 0, view: { cell: n1, container: { childNodes: [] }, getBootstrapFlag: () => 2 } }
    },
    requestViewUpdate(view, flags, opts) {
      if (opts && opts.async === false && view.cell && view.cell.id === 'n1') {
        mounted.add('n1');
        this.views.n1.state = 1;
        view.container.childNodes.push(1);
      }
    },
    queue: { queue: [], flushJobsSync() {}, queueFlush() {} }
  };
  const graph = {
    getNodes: () => nodes,
    getEdges: () => [edge],
    getCellById: id => (id === 'n0' ? n0 : id === 'n1' ? n1 : edge),
    renderer: { schedule }
  };
  const snap = layoutButton.snapshot(graph);
  assert.strictEqual(schedule.renderArea, origArea, 'renderArea must be restored after snapshot');
  assert.strictEqual(snap.nodes[1].ports.f1_in.y, 79, 'unmounted node port y must come from rendered layout, not stale 911');
  assert.strictEqual(snap.edges[0].source.port, 'f1_out');
  assert.strictEqual(snap.edges[0].target.port, 'f1_in');
  console.log('snapshot unmounted port layout test passed');
})();
