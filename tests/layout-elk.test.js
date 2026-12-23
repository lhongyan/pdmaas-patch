'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const ELK = require(path.join(root, 'assets', 'elk.bundled.js'));
const layoutElk = require(path.join(root, 'assets', 'layout-elk.js'));
const layoutButton = require(path.join(root, 'assets', 'layout-button.js'));

function makeErCase(n, m, seed) {
  let s = (seed || 42) >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const nodes = [];
  for (let i = 0; i < n; i++) {
    const rows = 8 + Math.floor(rnd() * 14);
    const width = 340 + Math.floor(rnd() * 3) * 30;
    const height = 42 + 26 * rows;
    const ports = {};
    for (let r = 0; r < rows; r++) {
      const y = 53 + 26 * r;
      ports['f' + r + '_in'] = { x: 0, y };
      ports['f' + r + '_out'] = { x: width, y };
    }
    const cols = Math.ceil(Math.sqrt(n));
    nodes.push({ id: 't' + i, x: (i % cols) * 560, y: Math.floor(i / cols) * 420, width, height, rows, ports });
  }
  const edges = [], usedOut = new Array(n).fill(0), usedIn = new Array(n).fill(0);
  function add(si, ti) {
    const sn = nodes[si], tn = nodes[ti];
    const sr = Math.min(usedOut[si] % sn.rows, sn.rows - 1); usedOut[si]++;
    const tr = Math.min(usedIn[ti] % tn.rows, tn.rows - 1); usedIn[ti]++;
    edges.push({ id: 'e' + edges.length, source: { cell: sn.id, port: 'f' + sr + '_out' }, target: { cell: tn.id, port: 'f' + tr + '_in' } });
  }
  for (let i = 1; i < n; i++) add(Math.floor(rnd() * i), i);
  while (edges.length < m) {
    const hub = rnd() < 0.4 ? Math.floor(rnd() * 4) : Math.floor(rnd() * n);
    let tgt = Math.floor(rnd() * n);
    if (tgt === hub) tgt = (hub + 1) % n;
    add(hub, tgt);
  }
  return { nodes: nodes.map(({ rows, ...rest }) => rest), edges };
}

(async () => {
  const small = makeErCase(24, 42, 11);
  const stages = [];
  const t0 = Date.now();
  const plan = await layoutElk.arrange(small, { ELK, timeBudgetMs: 5000, onProgress: p => stages.push(p.stage) });
  const wall = Date.now() - t0;

  assert.strictEqual(plan.engine, 'elk');
  assert.strictEqual(plan.nodes.length, 24);
  assert.strictEqual(plan.routes.length, 42);
  assert.strictEqual(plan.metrics.nodeOverlaps, 0, 'nodes must not overlap');
  assert.strictEqual(plan.metrics.through, 0, 'edges must not pass through node interiors');
  assert.ok(plan.metrics.overlaps <= 6, 'de-overlap should keep overlaps low, got ' + plan.metrics.overlaps);
  assert.ok(wall < 5000, 'layout should finish quickly');
  assert.ok(stages.includes('elk-layout') && stages.includes('done'), 'progress stages reported');
  assert.ok(plan.routes.filter(r => r.path.includes('C ')).length >= Math.floor(plan.routes.length * 0.6), 'majority of routes contain cubic Bezier curves');

  const nodeById = new Map(plan.nodes.map(n => [n.id, n]));
  for (const r of plan.routes) {
    assert.ok(typeof r.path === 'string' && r.path.startsWith('M ') && (r.path.includes('C ') || r.path.includes(' L ')), 'route is valid SVG path');
    assert.ok(!/NaN|Infinity/.test(r.path), 'path has finite coordinates');
    assert.ok(r.sourcePort.endsWith('_out') && r.targetPort.endsWith('_in'), 'canonical _out/_in ports selected');
    const sn = nodeById.get(r.sourcePort && small.edges.find(e => e.id === r.id).source.cell);
    assert.ok(nodeById.get(sn.id), 'source node placed');
    assert.ok(r.points.length >= 2 && Array.isArray(r.polyline) && r.polyline.length > 0);
  }

  const medium = makeErCase(60, 130, 77);
  const mp = await layoutElk.arrange(medium, { ELK, timeBudgetMs: 5000 });
  assert.strictEqual(mp.nodes.length, 60);
  assert.strictEqual(mp.routes.length, 130);
  assert.strictEqual(mp.metrics.nodeOverlaps, 0);
  assert.strictEqual(mp.metrics.through, 0);

  const locked = makeErCase(5, 8, 3);
  locked.nodes[2].locked = true;
  let lockErr = null;
  try { await layoutElk.arrange(locked, { ELK }); } catch (e) { lockErr = e; }
  assert.ok(lockErr && /锁定节点/.test(lockErr.message), 'locked nodes rejected clearly');

  const src = fs.readFileSync(path.join(root, 'assets', 'layout-elk.js'), 'utf8');
  const elkBundled = fs.readFileSync(path.join(root, 'assets', 'elk.bundled.js'), 'utf8');
  const ws = layoutButton.buildWorkerSource(src, 'PDMAASLayoutElk', elkBundled);
  assert.ok(ws.includes('PDMAASLayoutElk') && ws.includes('Promise.resolve(result)'), 'async worker bootstrap generated');
  assert.ok(ws.startsWith(elkBundled.slice(0, 60)), 'prelude ELK source placed before engine source');

  // Connector returns stored SVG path via X6 options
  const svgD = 'M 0 0 C 10 0 20 10 30 10';
  assert.strictEqual(layoutButton.elkCurveConnector({ x: 0, y: 0 }, { x: 30, y: 10 }, [], { d: svgD }, null), svgD);

  console.log('layout-elk tests passed');
})().catch(err => {
  console.error(err && err.stack || err);
  process.exit(1);
});
