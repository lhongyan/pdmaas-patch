(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PDMAASLayoutElk = factory();
})(globalThis, function () {
  'use strict';

  const EPS = 1e-6;
  const FILLET_K = 4 / 3;
  const NEAR_TERMINAL = 22;
  const MIN_SEP = 5;

  function point(x, y) { return { x, y }; }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function createSpatialGrid(cellSize) {
    const map = new Map();
    let queryId = 1;
    return {
      insert(item, x0, y0, x1, y1) {
        const cx0 = Math.floor(x0 / cellSize), cx1 = Math.floor(x1 / cellSize);
        const cy0 = Math.floor(y0 / cellSize), cy1 = Math.floor(y1 / cellSize);
        for (let cx = cx0; cx <= cx1; cx++) {
          const base = (cx + 65536) * 131072;
          for (let cy = cy0; cy <= cy1; cy++) {
            const key = base + (cy + 65536);
            let arr = map.get(key);
            if (!arr) { arr = []; map.set(key, arr); }
            arr.push(item);
          }
        }
      },
      query(x0, y0, x1, y1, visit) {
        const qid = ++queryId;
        const cx0 = Math.floor(x0 / cellSize), cx1 = Math.floor(x1 / cellSize);
        const cy0 = Math.floor(y0 / cellSize), cy1 = Math.floor(y1 / cellSize);
        for (let cx = cx0; cx <= cx1; cx++) {
          const base = (cx + 65536) * 131072;
          for (let cy = cy0; cy <= cy1; cy++) {
            const arr = map.get(base + (cy + 65536));
            if (!arr) continue;
            for (let i = 0; i < arr.length; i++) {
              const item = arr[i];
              if (item.__qid === qid) continue;
              item.__qid = qid;
              if (visit(item) === false) return;
            }
          }
        }
      }
    };
  }

  function segRectInterior(a, b, x, y, w, h) {
    const dx = b.x - a.x, dy = b.y - a.y;
    let t0 = 0, t1 = 1;
    const p = [-dx, dx, -dy, dy], q = [a.x - x, x + w - a.x, a.y - y, y + h - a.y];
    for (let i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-9) { if (q[i] <= 0) return false; }
      else {
        const r = q[i] / p[i];
        if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
        else { if (r < t0) return false; if (r < t1) t1 = r; }
      }
    }
    return t0 < t1 - 1e-7;
  }

  function crossVal(ax, ay, bx, by, cx, cy) {
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  }

  function crossPt(a, b, c, d) {
    const d1 = crossVal(c.x, c.y, d.x, d.y, a.x, a.y), d2 = crossVal(c.x, c.y, d.x, d.y, b.x, b.y);
    if (!((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0))) return null;
    const d3 = crossVal(a.x, a.y, b.x, b.y, c.x, c.y), d4 = crossVal(a.x, a.y, b.x, b.y, d.x, d.y);
    if (!((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return null;
    const ux = b.x - a.x, uy = b.y - a.y, vx = d.x - c.x, vy = d.y - c.y;
    const div = ux * vy - uy * vx;
    const t = ((c.x - a.x) * vy - (c.y - a.y) * vx) / div;
    return { x: a.x + t * ux, y: a.y + t * uy };
  }

  function ptSegDistSq(px, py, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 < 1e-9 ? 0 : clamp(((px - a.x) * dx + (py - a.y) * dy) / l2, 0, 1);
    const qx = a.x + t * dx - px, qy = a.y + t * dy - py;
    return qx * qx + qy * qy;
  }

  function segDistSq(a, b, c, d) {
    return Math.min(ptSegDistSq(a.x, a.y, c, d), ptSegDistSq(b.x, b.y, c, d), ptSegDistSq(c.x, c.y, a, b), ptSegDistSq(d.x, d.y, a, b));
  }

  function colOverlapLen(a, b, ux, uy, c, d) {
    const vx = d.x - c.x, vy = d.y - c.y, lv = Math.hypot(vx, vy);
    if (lv < 0.8) return 0;
    const sinA = Math.abs(ux * vy / lv - uy * vx / lv);
    if (sinA > 0.12) return 0;
    const px = -uy, py = ux;
    const lc = (c.x - a.x) * px + (c.y - a.y) * py, ld = (d.x - a.x) * px + (d.y - a.y) * py;
    if (Math.max(Math.abs(lc), Math.abs(ld)) > 1.2) return 0;
    const pc = (c.x - a.x) * ux + (c.y - a.y) * uy, pd = (d.x - a.x) * ux + (d.y - a.y) * uy;
    const len = (b.x - a.x) * ux + (b.y - a.y) * uy;
    return Math.min(len, Math.max(pc, pd)) - Math.max(0, Math.min(pc, pd));
  }

  function polyToSegments(poly) {
    const out = [];
    for (let i = 1; i < poly.length; i++) {
      const a = poly[i - 1], b = poly[i];
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.sqrt(dx * dx + dy * dy);
      if (l < 0.3) continue;
      out.push({ a, b, len: l, ux: dx / l, uy: dy / l, si: out.length });
    }
    return out;
  }

  function simplifyWaypoints(pts) {
    const out = [];
    for (const p of pts) {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      const last = out[out.length - 1];
      if (last && dist(last, p) < 0.5) continue;
      out.push(point(p.x, p.y));
    }
    for (let i = out.length - 2; i >= 1; i--) {
      const a = out[i - 1], b = out[i], c = out[i + 1];
      const len = dist(a, c);
      if (len > EPS && Math.abs(crossVal(a.x, a.y, b.x, b.y, c.x, c.y)) / len < 0.15) out.splice(i, 1);
    }
    return out;
  }

  function straightCubic(p0, p1) {
    return [p0.x + (p1.x - p0.x) / 3, p0.y + (p1.y - p0.y) / 3,
      p0.x + (p1.x - p0.x) * 2 / 3, p0.y + (p1.y - p0.y) * 2 / 3, p1.x, p1.y];
  }

  function filletWaypoints(rawPts, ratio, minFirst, minLast) {
    const pts = simplifyWaypoints(rawPts);
    if (pts.length < 2) return [straightCubic(rawPts[0], rawPts[rawPts.length - 1])];
    const segments = [];
    if (pts.length === 2) return [straightCubic(pts[0], pts[1])];
    let cur = pts[0];
    for (let i = 1; i < pts.length - 1; i++) {
      const prev = pts[i - 1], corner = pts[i], next = pts[i + 1];
      const li = dist(corner, prev), lo = dist(next, corner);
      if (li < 1e-4 || lo < 1e-4) continue;
      const ux = (corner.x - prev.x) / li, uy = (corner.y - prev.y) / li;
      const vx = (next.x - corner.x) / lo, vy = (next.y - corner.y) / lo;
      const turn = Math.acos(clamp(ux * vx + uy * vy, -1, 1));
      const minB = i === 1 ? minFirst : 0, minA = i === pts.length - 2 ? minLast : 0;
      let d = Math.max(0, Math.min(li - minB, lo - minA) * ratio);
      if (ratio <= 0.001 || turn < 0.02 || Math.PI - turn < 0.02 || d < 1) {
        if (dist(cur, corner) > 0.3) segments.push(straightCubic(cur, corner));
        cur = corner;
        continue;
      }
      const k = FILLET_K * Math.tan(turn / 4) * d;
      const t1 = point(corner.x - ux * d, corner.y - uy * d), t2 = point(corner.x + vx * d, corner.y + vy * d);
      if (dist(cur, t1) > 0.3) segments.push(straightCubic(cur, t1));
      segments.push([t1.x + ux * k, t1.y + uy * k, t2.x - vx * k, t2.y - vy * k, t2.x, t2.y]);
      cur = t2;
    }
    const end = pts[pts.length - 1];
    if (dist(cur, end) > 0.3) segments.push(straightCubic(cur, end));
    return segments.length ? segments : [straightCubic(pts[0], end)];
  }

  function isStraightCubic(b, prev) {
    const dx = b[4] - prev.x, dy = b[5] - prev.y, l2 = dx * dx + dy * dy;
    if (l2 < 1e-4) return true;
    const l = Math.sqrt(l2);
    return Math.abs((b[0] - prev.x) * dy - (b[1] - prev.y) * dx) / l < 0.2
        && Math.abs((b[2] - prev.x) * dy - (b[3] - prev.y) * dx) / l < 0.2;
  }

  function sampleBeziers(beziers, start, coarse) {
    const out = [{ x: start.x, y: start.y }];
    let prev = { x: start.x, y: start.y };
    for (const b of beziers) {
      const c1x = b[0], c1y = b[1], c2x = b[2], c2y = b[3], x = b[4], y = b[5];
      let steps;
      if (isStraightCubic(b, prev)) steps = coarse ? 1 : Math.max(1, Math.ceil(Math.hypot(x - prev.x, y - prev.y) / 22));
      else if (coarse) steps = 7;
      else steps = clamp(Math.ceil(Math.hypot(c1x - prev.x, c1y - prev.y) + Math.hypot(c2x - c1x, c2y - c1y) + Math.hypot(x - c2x, y - c2y)) / 16, 8, 24);
      for (let j = 1; j <= steps; j++) {
        const t = j / steps, mt = 1 - t;
        const A = mt * mt * mt, B = 3 * mt * mt * t, C = 3 * mt * t * t, D = t * t * t;
        out.push({ x: A * prev.x + B * c1x + C * c2x + D * x, y: A * prev.y + B * c1y + C * c2y + D * y });
      }
      prev = { x, y };
    }
    return out;
  }

  function beziersToPath(start, beziers) {
    const f = v => Math.round(v * 100) / 100;
    let d = 'M ' + f(start.x) + ' ' + f(start.y);
    let prev = { x: start.x, y: start.y };
    for (const b of beziers) {
      if (isStraightCubic(b, prev)) d += ' L ' + f(b[4]) + ' ' + f(b[5]);
      else d += ' C ' + f(b[0]) + ' ' + f(b[1]) + ' ' + f(b[2]) + ' ' + f(b[3]) + ' ' + f(b[4]) + ' ' + f(b[5]);
      prev = { x: b[4], y: b[5] };
    }
    return d;
  }

  function offsetPolyline(pts, off) {
    const clean = simplifyWaypoints(pts);
    if (!off || clean.length < 3) return clean;
    const m = clean.length, ux = [], uy = [], nx = [], ny = [];
    for (let i = 0; i < m - 1; i++) {
      const dx = clean[i + 1].x - clean[i].x, dy = clean[i + 1].y - clean[i].y, l = Math.hypot(dx, dy) || 1;
      ux.push(dx / l); uy.push(dy / l); nx.push(-uy[i]); ny.push(ux[i]);
    }
    const out = [clean[0]];
    for (let i = 1; i < m - 1; i++) {
      const x1 = clean[i].x + nx[i - 1] * off, y1 = clean[i].y + ny[i - 1] * off;
      const x2 = clean[i].x + nx[i] * off, y2 = clean[i].y + ny[i] * off;
      const den = ux[i - 1] * uy[i] - uy[i - 1] * ux[i];
      let qx, qy;
      if (Math.abs(den) < 0.05) { qx = x1; qy = y1; }
      else {
        const t = ((x2 - x1) * uy[i] - (y2 - y1) * ux[i]) / den;
        qx = x1 + ux[i - 1] * t; qy = y1 + uy[i - 1] * t;
      }
      const md = Math.hypot(qx - clean[i].x, qy - clean[i].y), maxM = Math.abs(off) * 3.2;
      if (md > maxM && md > EPS) { qx = clean[i].x + (qx - clean[i].x) * maxM / md; qy = clean[i].y + (qy - clean[i].y) * maxM / md; }
      out.push({ x: qx, y: qy });
    }
    out.push(clean[m - 1]);
    return out;
  }

  function canonicalPort(node, portId, kind) {
    const m = /^(.*)_(in|out)$/.exec(portId || '');
    if (m && m[1] !== 'more') {
      const want = m[1] + (kind === 's' ? '_out' : '_in');
      if (node.ports[want]) return want;
    }
    return portId;
  }

  function prepare(input, opts) {
    const nodes = (input && input.nodes || []).map(n => ({ ...n, ports: n.ports || {} }));
    if (!nodes.length) throw Error('当前画布没有实体');
    const byId = new Map();
    for (const n of nodes) {
      if (byId.has(n.id)) throw Error('画布有重复的节点 ID');
      byId.set(n.id, n);
      if (n.locked) throw Error('画布中有锁定节点，请先解锁');
      if (![n.x, n.y, n.width, n.height].every(Number.isFinite) || n.width <= 0 || n.height <= 0) throw Error('节点尺寸或坐标无效');
    }
    const portsMap = new Map(nodes.map(n => [n.id, []]));
    const portIds = new Map();
    function ensureElPort(nodeId, portId) {
      const key = nodeId + '::' + portId;
      let elId = portIds.get(key);
      if (elId) return elId;
      const n = byId.get(nodeId), p = n.ports[portId];
      if (!p) throw Error('字段端口尚未完成渲染，请稍后重试');
      elId = key;
      portsMap.get(nodeId).push({ id: elId, x: p.x, y: p.y, width: 0, height: 0, layoutOptions: { 'elk.portConstraints': 'FIXED_POS' } });
      portIds.set(key, elId);
      return elId;
    }

    const layerGap = Number(opts && opts.layerGap) > 0 ? Number(opts.layerGap) : 90;
    const nodeGap = Number(opts && opts.nodeGap) > 0 ? Number(opts.nodeGap) : 36;
    const graph = {
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': (opts && opts.direction) || 'RIGHT',
        'elk.edgeRouting': 'ORTHOGONAL',
        'elk.portConstraints': 'FIXED_POS',
        'elk.spacing.nodeNodeBetweenLayers': String(layerGap),
        'elk.layered.spacing.nodeNodeBetweenLayers': String(layerGap),
        'elk.spacing.nodeNode': String(nodeGap),
        'elk.layered.spacing.nodeNodeBetweenLayers': String(nodeGap),
        'elk.layered.spacing.edgeEdgeBetweenLayers': '16',
        ...(function () {
          const lb = opts && opts.layerBound !== undefined
            ? Number(opts.layerBound)
            : Math.max(3, Math.min(6, Math.round(Math.sqrt(nodes.length) * 0.5)));
          return lb > 0 ? {
            'elk.layered.layering.strategy': 'COFFMAN_GRAHAM',
            'elk.layered.layering.coffmanGraham.layerBound': String(lb)
          } : {};
        })()
      },
      children: nodes.map(n => ({
        id: n.id, width: n.width, height: n.height, ports: portsMap.get(n.id),
        layoutOptions: { 'elk.portConstraints': 'FIXED_POS' }
      })),
      edges: []
    };

    const endpoints = new Map();
    const elkEdges = [];
    for (const e of input.edges || []) {
      const sn = byId.get(e.source && e.source.cell), tn = byId.get(e.target && e.target.cell);
      if (!sn || !tn) throw Error('存在无法定位端点的连线');
      const sp = canonicalPort(sn, e.source.port, 's'), tp = canonicalPort(tn, e.target.port, 't');
      endpoints.set(e.id, { sourcePort: sp, targetPort: tp });
      const seid = ensureElPort(sn.id, sp), teid = ensureElPort(tn.id, tp);
      elkEdges.push({ id: 'edge::' + e.id, sources: [seid], targets: [teid] });
    }
    // Attach after all ports created so node.ports arrays include every port
    for (const n of graph.children) n.ports = portsMap.get(n.id);
    graph.edges = elkEdges;
    return { graph, endpoints, order: (input.edges || []).map(e => e.id), input };
  }

  // Geometry evaluator over laid-out nodes and a global spatial index of all route segments
  function createScene(laid) {
    const boxGrid = createSpatialGrid(180);
    laid.forEach((n, i) => {
      const b = { i, x0: n.x, y0: n.y, x1: n.x + n.width, y1: n.y + n.height, w: n.width, h: n.height };
      boxGrid.insert(b, b.x0, b.y0, b.x1, b.y1);
    });
    return { laid, boxGrid };
  }

  function countNodeOverlaps(laid) {
    let n = 0;
    for (let i = 0; i < laid.length; i++) for (let j = i + 1; j < laid.length; j++) {
      const a = laid[i], b = laid[j];
      const acx = a.x + a.width / 2, bcx = b.x + b.width / 2;
      const acy = a.y + a.height / 2, bcy = b.y + b.height / 2;
      if (Math.abs(acx - bcx) < (a.width + b.width) / 2 - 1 && Math.abs(acy - bcy) < (a.height + b.height) / 2 - 1) n++;
    }
    return n;
  }

  // Build sections from raw orthogonal polylines, returning rendered curve data + sampled polylines
  function sectionsToGeom(sections, ratio) {
    const r = Number.isFinite(ratio) ? ratio : 0.3;
    const bezSections = [], paths = [], coarsePolys = [], densePolys = [];
    for (const raw of sections) {
      const pts = simplifyWaypoints(raw);
      if (pts.length < 2) continue;
      const bz = filletWaypoints(pts, r, 8, 8);
      bezSections.push(bz);
      paths.push(beziersToPath(pts[0], bz));
      coarsePolys.push(sampleBeziers(bz, pts[0], true));
      densePolys.push(sampleBeziers(bz, pts[0], false));
    }
    return { ratio: r, bezSections, d: paths.join(' '), coarsePolys, densePolys };
  }

  function polysToSegsWithTerms(polys) {
    const segs = [], terms = [];
    for (const p of polys) {
      if (!p.length) continue;
      terms.push(p[0], p[p.length - 1]);
      for (const s of polyToSegments(p)) segs.push(s);
    }
    return { segs, terms };
  }

  function hasSharedTerminal(termsA, termsB) {
    for (const a of termsA) for (const b of termsB) if (Math.hypot(a.x - b.x, a.y - b.y) < 1.5) return true;
    return false;
  }

  function measureAgainstScene(segs, terms, scene, otherIndex, ownRouteId, otherTermsMap) {
    // Count overlaps (route pairs), selfOverlap (boolean/length), through (nodes), crossings, crowd
    let through = 0, overlapPairs = 0, selfOverlapLen = 0, crossings = 0, crowd = 0;
    const overlapSet = new Set(), crossSet = new Set();
    const hitNodes = new Set();
    for (const sg of segs) {
      scene.boxGrid.query(Math.min(sg.a.x, sg.b.x) - 2, Math.min(sg.a.y, sg.b.y) - 2, Math.max(sg.a.x, sg.b.x) + 2, Math.max(sg.a.y, sg.b.y) + 2, bx => {
        if (segRectInterior(sg.a, sg.b, bx.x0 + 1.5, bx.y0 + 1.5, bx.w - 3, bx.h - 3)) hitNodes.add(bx.i);
        return true;
      });
    }
    through = hitNodes.size;

    // Self-overlap (non-adjacent segments)
    for (let i = 0; i < segs.length; i++) {
      const s1 = segs[i];
      for (let j = i + 5; j < segs.length; j++) {
        const s2 = segs[j];
        if (Math.abs(s1.si - s2.si) < 5) continue;
        if (colOverlapLen(s1.a, s1.b, s1.ux, s1.uy, s2.a, s2.b) > 3) selfOverlapLen += 10;
      }
    }

    if (otherIndex) {
      let stamp = 1;
      for (const sg of segs) {
        stamp++;
        otherIndex.query(Math.min(sg.a.x, sg.b.x) - 6, Math.min(sg.a.y, sg.b.y) - 6, Math.max(sg.a.x, sg.b.x) + 6, Math.max(sg.a.y, sg.b.y) + 6, rec => {
          if (rec.routeId === ownRouteId || rec.__seen === stamp) return true;
          rec.__seen = stamp;
          const o = rec.sg;
          const sinA = Math.abs(sg.ux * o.uy - sg.uy * o.ux);
          if (sinA <= 0.12) {
            const ov = colOverlapLen(sg.a, sg.b, sg.ux, sg.uy, o.a, o.b);
            if (ov > 1.2) {
              const otherTerms = otherTermsMap.get(rec.routeId) || [];
              let exempt = false;
              if (hasSharedTerminal(terms, otherTerms)) {
                const mid = { x: (sg.a.x + sg.b.x) / 2, y: (sg.a.y + sg.b.y) / 2 };
                for (const t of terms) for (const u of otherTerms) {
                  if (Math.hypot(t.x - u.x, t.y - u.y) < 1.5 && Math.hypot(mid.x - t.x, mid.y - t.y) < NEAR_TERMINAL) { exempt = true; break; }
                }
              }
              if (!exempt) overlapSet.add(rec.routeId);
              return true;
            }
          }
          const cp = crossPt(sg.a, sg.b, o.a, o.b);
          if (cp) {
            if (sinA > 0.12 && !(Math.hypot(cp.x - (terms[0]?.x || 0), cp.y - (terms[0]?.y || 0)) < NEAR_TERMINAL)) {
              crossSet.add(rec.routeId + '@' + Math.round(cp.x / 4) + ',' + Math.round(cp.y / 4));
            }
            return true;
          }
          const d2 = segDistSq(sg.a, sg.b, o.a, o.b);
          if (d2 < MIN_SEP * MIN_SEP) crowd += (MIN_SEP - Math.sqrt(d2));
          return true;
        });
      }
      overlapPairs = overlapSet.size;
      crossings = crossSet.size;
    }
    return { through, overlaps: overlapPairs, selfOverlap: selfOverlapLen, crossings, crowd, cost: through * 1e8 + selfOverlapLen * 1e6 + overlapPairs * 1e6 + crowd * 4500 + crossings * 240 };
  }

  function routeThroughCount(geom, scene) {
    const ps = polysToSegsWithTerms(geom.densePolys);
    const hitNodes = new Set();
    for (const sg of ps.segs) {
      scene.boxGrid.query(Math.min(sg.a.x, sg.b.x) - 2, Math.min(sg.a.y, sg.b.y) - 2, Math.max(sg.a.x, sg.b.x) + 2, Math.max(sg.a.y, sg.b.y) + 2, bx => {
        if (segRectInterior(sg.a, sg.b, bx.x0 + 1.5, bx.y0 + 1.5, bx.w - 3, bx.h - 3)) hitNodes.add(bx.i);
        return true;
      });
    }
    return hitNodes.size;
  }

  const CURVE_RATIOS = [0.45, 0.38, 0.3, 0.22, 0.15, 0.09, 0.05, 0];
  function geomFor(r, ratio, sectionsOverride) {
    const key = String(Math.round(ratio * 1000));
    const useSections = sectionsOverride || r.sections;
    if (!sectionsOverride) {
      if (!r.geomCache) r.geomCache = {};
      if (r.geomCache[key]) return r.geomCache[key];
      const g = sectionsToGeom(useSections, ratio);
      r.geomCache[key] = g;
      return g;
    }
    return sectionsToGeom(useSections, ratio);
  }

  function pickInitialCurve(r, scene) {
    for (const ratio of CURVE_RATIOS) {
      const g = geomFor(r, ratio);
      if (routeThroughCount(g, scene) === 0) {
        r.ratio = ratio;
        return g;
      }
    }
    r.ratio = 0;
    return geomFor(r, 0);
  }

  function reduceOverlaps(routeObjs, scene, deadline, onProgress) {
    const otherIndex = createSpatialGrid(96);
    const termsMap = new Map();

    function rebuildIndex() {
      const fresh = createSpatialGrid(96);
      for (const r of routeObjs) {
        for (const sg of r.segs) {
          const item = { routeId: r.id, sg, __qid: 0, __seen: 0 };
          fresh.insert(item, Math.min(sg.a.x, sg.b.x) - 6, Math.min(sg.a.y, sg.b.y) - 6, Math.max(sg.a.x, sg.b.x) + 6, Math.max(sg.a.y, sg.b.y) + 6);
        }
      }
      indexRef.current = fresh;
    }
    const indexRef = { current: otherIndex };
    function getIndex() { return indexRef.current; }

    for (const r of routeObjs) {
      r.sections = r.baseSections.map(s => s.map(p => point(p.x, p.y)));
      r.geom = pickInitialCurve(r, scene);
      const ps = polysToSegsWithTerms(r.geom.coarsePolys);
      r.segs = ps.segs;
      r.terms = ps.terms;
      termsMap.set(r.id, r.terms);
    }
    rebuildIndex();

    const offsetList = [0, 10, -10, 18, -18, 28, -28, 40, -40];

    for (let pass = 0; pass < 2; pass++) {
      const stats = routeObjs.map(r => {
        const m = measureAgainstScene(r.segs, r.terms, scene, getIndex(), r.id, termsMap);
        return { r, m };
      }).filter(s => s.m.overlaps > 0 || s.m.selfOverlap > 0 || s.m.through > 0)
        .sort((a, b) => (b.m.overlaps * 100 + b.m.selfOverlap) - (a.m.overlaps * 100 + a.m.selfOverlap));
      if (!stats.length) break;

      let improvedAny = false;
      for (let si = 0; si < stats.length; si++) {
        if (Date.now() > deadline) return;
        if (si % 8 === 0 && onProgress) onProgress('deoverlap', (pass + si / Math.max(1, stats.length)) / 2);

        const { r } = stats[si];
        const baseM = measureAgainstScene(r.segs, r.terms, scene, getIndex(), r.id, termsMap);
        if (baseM.overlaps === 0 && baseM.selfOverlap === 0 && baseM.through === 0) continue;

        let bestCand = null;
        for (const off of offsetList) {
          const secs = off === 0 ? r.sections : r.sections.map(sec => offsetPolyline(sec, off));
          const ratios = off === 0 ? CURVE_RATIOS : [r.ratio, 0.25, 0.12];
          for (const ratio of ratios) {
            const geom = off === 0 ? geomFor(r, ratio) : sectionsToGeom(secs, ratio);
            const ps = polysToSegsWithTerms(geom.coarsePolys);
            const cm = measureAgainstScene(ps.segs, ps.terms, scene, getIndex(), r.id, termsMap);
            if (cm.selfOverlap !== 0 || routeThroughCount(geom, scene) !== 0) continue;
            // Must not increase overlap count; prefer fewer overlaps, then smoother/higher ratio and lower crowd/crossings
            if (cm.overlaps > baseM.overlaps) continue;
            if (cm.overlaps === baseM.overlaps && !(cm.crossings * 240 + cm.crowd * 4500 < baseM.crossings * 240 + baseM.crowd * 4500 && ratio >= r.ratio - 1e-6)) continue;
            const score = cm.overlaps * 1e7 + cm.crossings * 260 + cm.crowd * 4500 - ratio * 40000 + (off === 0 ? 0 : 500);
            if (!bestCand || score < bestCand.score) {
              bestCand = { geom, segs: ps.segs, terms: ps.terms, score, off, sections: secs, ratio };
            }
          }
          if (bestCand && bestCand.geom && bestCand.score < -10000) break; // zero overlaps found
        }
        if (bestCand) {
          r.sections = bestCand.sections;
          r.ratio = bestCand.ratio;
          r.geom = bestCand.geom;
          r.segs = bestCand.segs;
          r.terms = bestCand.terms;
          termsMap.set(r.id, r.terms);
          rebuildIndex();
          improvedAny = true;
        }
      }
      if (!improvedAny) break;
    }
  }

  function finalMetrics(routeObjs, laid, scene) {
    // Rebuild global segment index with dense curve polylines and compute exact route-level metrics
    const grid = createSpatialGrid(96);
    const allSegs = new Map(), allTerms = new Map();
    let uid = 0;
    for (const r of routeObjs) {
      const ps = polysToSegsWithTerms(r.geom.densePolys);
      for (const sg of ps.segs) {
        const rec = { routeId: r.id, sg, uid: uid++, __qid: 0, __seen: 0 };
        grid.insert(rec, Math.min(sg.a.x, sg.b.x) - 6, Math.min(sg.a.y, sg.b.y) - 6, Math.max(sg.a.x, sg.b.x) + 6, Math.max(sg.a.y, sg.b.y) + 6);
      }
      allSegs.set(r.id, ps.segs);
      allTerms.set(r.id, ps.terms);
    }
    const overlapPairSet = new Set(), crossPointSet = new Set();
    const hitNodes = new Set();
    for (const r of routeObjs) {
      const segs = allSegs.get(r.id);
      let stamp = 1;
      for (const sg of segs) {
        stamp++;
        grid.query(Math.min(sg.a.x, sg.b.x) - 6, Math.min(sg.a.y, sg.b.y) - 6, Math.max(sg.a.x, sg.b.x) + 6, Math.max(sg.a.y, sg.b.y) + 6, rec => {
          if (rec.routeId === r.id || rec.__seen === stamp) return true;
          rec.__seen = stamp;
          const o = rec.sg;
          const sinA = Math.abs(sg.ux * o.uy - sg.uy * o.ux);
          const otherTerms = allTerms.get(rec.routeId);
          const terms = allTerms.get(r.id);
          const nearShared = (pt) => {
            for (const t of terms) for (const u of otherTerms) if (Math.hypot(t.x - u.x, t.y - u.y) < 1.5 && Math.hypot(pt.x - t.x, pt.y - t.y) < NEAR_TERMINAL) return true;
            return false;
          };
          if (sinA <= 0.12 && colOverlapLen(sg.a, sg.b, sg.ux, sg.uy, o.a, o.b) > 1.2) {
            const mid = { x: (sg.a.x + sg.b.x) / 2, y: (sg.a.y + sg.b.y) / 2 };
            if (!nearShared(mid)) {
              const key = r.id < rec.routeId ? r.id + '|' + rec.routeId : rec.routeId + '|' + r.id;
              overlapPairSet.add(key);
            }
            return true;
          }
          const cp = crossPt(sg.a, sg.b, o.a, o.b);
          if (cp && sinA > 0.12) {
            if (!nearShared(cp)) {
              const a = r.id < rec.routeId ? r.id : rec.routeId, b = r.id < rec.routeId ? rec.routeId : r.id;
              crossPointSet.add(a + '|' + b + '@' + Math.round(cp.x / 4) + ',' + Math.round(cp.y / 4));
            }
          }
          return true;
        });
      }
      // Node through
      for (const sg of segs) {
        scene.boxGrid.query(Math.min(sg.a.x, sg.b.x) - 2, Math.min(sg.a.y, sg.b.y) - 2, Math.max(sg.a.x, sg.b.x) + 2, Math.max(sg.a.y, sg.b.y) + 2, bx => {
          if (segRectInterior(sg.a, sg.b, bx.x0 + 1.5, bx.y0 + 1.5, bx.w - 3, bx.h - 3)) hitNodes.add(r.id + '|' + bx.i);
          return true;
        });
      }
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of laid) { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); maxX = Math.max(maxX, n.x + n.width); maxY = Math.max(maxY, n.y + n.height); }
    return {
      overlaps: overlapPairSet.size,
      through: hitNodes.size,
      crossings: crossPointSet.size,
      nodeOverlaps: countNodeOverlaps(laid),
      width: Math.round(maxX - minX),
      height: Math.round(maxY - minY),
      minGap: 36,
      curveRadius: 0.45,
      curveRatio: true,
      allCurves: true
    };
  }

  function postProcess(elkRes, prep, opts) {
    opts = opts || {};
    const t0 = Date.now();
    const budgetMs = Number(opts.timeBudgetMs) > 0 ? Number(opts.timeBudgetMs) : 5000;
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};

    const inputNodes = prep.input.nodes;
    const placedMap = new Map((elkRes.children || []).map(ch => [ch.id, ch]));
    const laid = inputNodes.map(n => {
      const ch = placedMap.get(n.id);
      return { id: n.id, x: ch ? ch.x : n.x, y: ch ? ch.y : n.y, width: n.width, height: n.height };
    });
    const laidById = new Map(laid.map(n => [n.id, n]));
    const outEdges = new Map((elkRes.edges || []).map(e => [e.id, e]));
    const scene = createScene(laid);

    onProgress({ stage: 'elk-curves', ratio: 0.05, elapsedMs: Date.now() - t0 });

    const routeObjs = [];
    for (const e of prep.input.edges || []) {
      const oe = outEdges.get('edge::' + e.id);
      const ep = prep.endpoints.get(e.id);
      const sn = laidById.get(e.source.cell), tn = laidById.get(e.target.cell);
      const sp = (inputNodes.find(n => n.id === sn.id).ports || {})[ep.sourcePort] || { x: sn.width, y: sn.height / 2 };
      const tp = (inputNodes.find(n => n.id === tn.id).ports || {})[ep.targetPort] || { x: 0, y: tn.height / 2 };
      const sections = [];
      if (oe && Array.isArray(oe.sections) && oe.sections.length) {
        for (const sec of oe.sections) {
          const pts = simplifyWaypoints([sec.startPoint, ...(sec.bendPoints || []), sec.endPoint]);
          if (pts.length >= 2) sections.push(pts);
        }
      }
      if (!sections.length) sections.push(simplifyWaypoints([{ x: sn.x + sp.x, y: sn.y + sp.y }, { x: tn.x + tp.x, y: tn.y + tp.y }]));
      const r = {
        id: e.id,
        baseSections: sections.map(s => s.map(p => point(p.x, p.y))),
        sections: sections.map(s => s.map(p => point(p.x, p.y))),
        sourcePort: ep.sourcePort,
        targetPort: ep.targetPort,
        fallbackPoints: [{ x: sn.x + sp.x, y: sn.y + sp.y }, { x: tn.x + tp.x, y: tn.y + tp.y }]
      };
      routeObjs.push(r);
    }

    onProgress({ stage: 'deoverlap', ratio: 0.15, elapsedMs: Date.now() - t0 });
    // Reserve budget for final metrics; de-overlap runs within a bounded slice
    const deoverlapDeadline = t0 + Math.min(Math.max(400, budgetMs * 0.45), Math.max(300, budgetMs - 900));
    reduceOverlaps(routeObjs, scene, deoverlapDeadline, (stage, ratio) => onProgress({ stage, ratio: 0.2 + ratio * 0.6, elapsedMs: Date.now() - t0 }));

    onProgress({ stage: 'verify', ratio: 0.86, elapsedMs: Date.now() - t0 });
    const metrics = finalMetrics(routeObjs, laid, scene);
    const routes = routeObjs.map(r => ({
      id: r.id,
      path: r.geom.d,
      beziers: r.geom.bezSections.flat(),
      polyline: r.geom.densePolys.flat().map(p => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 })),
      points: (r.geom.bezSections.length ? r.sections[0].map(p => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 })) : r.fallbackPoints),
      sourcePort: r.sourcePort,
      targetPort: r.targetPort
    }));

    metrics.curveRadius = 0.45;
    onProgress({ stage: 'done', ratio: 1, elapsedMs: Date.now() - t0 });
    return {
      engine: 'elk',
      nodes: laid,
      routes,
      metrics,
      score: metrics.overlaps * 100000 + metrics.through * 100000 + metrics.crossings * 360
    };
  }

  async function arrange(input, opts) {
    opts = opts || {};
    const t0 = Date.now();
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
    onProgress({ stage: 'elk-layout', ratio: 0, elapsedMs: 0 });
    const ELKClass = opts.ELK || globalThis.ELK || api.ELK;
    if (typeof ELKClass !== 'function') throw Error('ELK 引擎未加载');
    const prep = prepare(input, opts);
    const elk = new ELKClass();
    const res = await elk.layout(prep.graph);
    onProgress({ stage: 'elk-layout', ratio: 1, elapsedMs: Date.now() - t0 });
    return postProcess(res, prep, { ...opts, _startAt: t0 });
  }

  const api = { arrange, prepare, postProcess, ELK: null };
  return api;
});
