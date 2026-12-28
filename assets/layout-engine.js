(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PDMAASLayout = factory();
})(globalThis, function () {
  'use strict';
  const EPS = 1e-7, DX = 12, X_GAP = 140, Y_GAP = 96, PAD = 32;
  const CURVE_RADIUS = 32, CURVE_STEP_DEG = 6;
  const point = (x, y) => ({x, y});
  const cross = (a, b) => a.x * b.y - a.y * b.x;
  const dot = (a, b) => a.x * b.x + a.y * b.y;
  const delta = (b, a) => point(b.x-a.x,b.y-a.y);
  const between = (t, lo, hi) => t >= lo-EPS && t <= hi+EPS;
  const equal = (a,b) => Math.abs(a.x-b.x)<EPS && Math.abs(a.y-b.y)<EPS;
  const size = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
  const fmt = v => Math.round(v*100)/100;
  const normalize = v => { const l=Math.hypot(v.x,v.y); return l<EPS?point(0,0):point(v.x/l,v.y/l); };

  function intersectsInterior(a,b,n) {
    let low=0, high=1;
    for (const [axis,span] of [['x','width'],['y','height']]) {
      const min=n[axis]+EPS, max=n[axis]+n[span]-EPS, d=b[axis]-a[axis];
      if (Math.abs(d)<EPS) { if (a[axis]<=min||a[axis]>=max) return false; continue; }
      const t1=(min-a[axis])/d,t2=(max-a[axis])/d;
      low=Math.max(low,Math.min(t1,t2)); high=Math.min(high,Math.max(t1,t2));
      if (high<=low+EPS) return false;
    }
    return true;
  }

  function cubicAt(s,t) {
    const mt=1-t, a=mt*mt*mt, b=3*mt*mt*t, c=3*mt*t*t, d=t*t*t;
    return point(a*s.p0.x+b*s.c1.x+c*s.c2.x+d*s.p1.x, a*s.p0.y+b*s.c1.y+c*s.c2.y+d*s.p1.y);
  }

  function flattenCubic(p0,c1,c2,p3,tol,maxDepth) {
    const tol_ = Number.isFinite(tol) ? tol : 0.06, depthMax = Number.isFinite(maxDepth) ? maxDepth : 12;
    const out=[p0];
    const rec=(a,b,c,d,depth)=>{
      const dx=d.x-a.x, dy=d.y-a.y, len=Math.hypot(dx,dy);
      const flat = len>1e-9 &&
        Math.abs((b.x-a.x)*dy-(b.y-a.y)*dx)/len<=tol_ &&
        Math.abs((c.x-a.x)*dy-(c.y-a.y)*dx)/len<=tol_;
      if (flat || depth>=depthMax) {
        if (!equal(out[out.length-1],d)) out.push(d);
        return;
      }
      const ab=point((a.x+b.x)/2,(a.y+b.y)/2), bc=point((b.x+c.x)/2,(b.y+c.y)/2), cd=point((c.x+d.x)/2,(c.y+d.y)/2);
      const abc=point((ab.x+bc.x)/2,(ab.y+bc.y)/2), bcd=point((bc.x+cd.x)/2,(bc.y+cd.y)/2);
      const m=point((abc.x+bcd.x)/2,(abc.y+bcd.y)/2);
      rec(a,ab,abc,m,depth+1);
      rec(m,bcd,cd,d,depth+1);
    };
    rec(p0,c1,c2,p3,0);
    return out;
  }

  function buildGeometry(points, radius) {
    const R = Number.isFinite(radius) ? Math.max(0, radius) : CURVE_RADIUS;
    const pts = [points[0]];
    for (let i=1;i<points.length;i++) if (!equal(points[i], pts[pts.length-1])) pts.push(points[i]);
    if (pts.length < 2) return {segments:[], curves:[], path:'', polyline:pts.slice()};
    const cornerAt = new Map();
    for (let i=1;i<pts.length-1;i++) {
      const prev=pts[i-1], cur=pts[i], next=pts[i+1];
      const lin=size(prev,cur), lout=size(next,cur);
      if (lin<EPS || lout<EPS) continue;
      const uin=normalize(delta(cur,prev)), uout=normalize(delta(next,cur));
      const cr=cross(uin,uout), dt=dot(uin,uout);
      if (Math.abs(cr)<1e-6 && dt>0) continue;
      const d=Math.min(R, 0.45*lin, 0.45*lout);
      if (d<0.05) continue;
      const A=point(cur.x-uin.x*d, cur.y-uin.y*d);
      const B=point(cur.x+uout.x*d, cur.y+uout.y*d);
      const k=0.5522847498*d;
      const C1=point(A.x+uin.x*k, A.y+uin.y*k);
      const C2=point(B.x-uout.x*k, B.y-uout.y*k);
      cornerAt.set(i, {A,B,C1,C2,turn:Math.acos(clamp(dt,-1,1))});
    }
    const segments=[], curves=[], polyline=[pts[0]];
    const path=[`M ${fmt(pts[0].x)} ${fmt(pts[0].y)}`];
    let current=pts[0];
    const lineTo = to => {
      if (equal(current,to)) return;
      segments.push({type:'L',p0:current,p1:to});
      path.push(`L ${fmt(to.x)} ${fmt(to.y)}`);
      polyline.push(to);
      current=to;
    };
    for (let i=1;i<pts.length;i++) {
      const c=cornerAt.get(i);
      if (!c) { lineTo(pts[i]); continue; }
      lineTo(c.A);
      const seg={type:'C',p0:c.A,c1:c.C1,c2:c.C2,p1:c.B};
      segments.push(seg); curves.push({p0:c.A,c1:c.C1,c2:c.C2,p1:c.B});
      path.push(`C ${fmt(c.C1.x)} ${fmt(c.C1.y)} ${fmt(c.C2.x)} ${fmt(c.C2.y)} ${fmt(c.B.x)} ${fmt(c.B.y)}`);
      const n=Math.max(4, Math.ceil(c.turn/(CURVE_STEP_DEG*Math.PI/180)));
      for (let k=1;k<=n;k++) {
        const p=cubicAt(seg,k/n);
        if (!equal(p, polyline[polyline.length-1])) polyline.push(p);
      }
      current=c.B;
    }
    return {segments, curves, path:path.join(' '), polyline};
  }

  // Legacy straight-line metric used while searching candidates (fast).
  function measureSkeleton(routes,nodes,control) {
    const segments=[], crossings=new Set(); let overlaps=0, through=0, length=0;
    for (let ri=0; ri<routes.length; ri++) {
      const r = routes[ri];
      if (control && (ri % 4 === 0)) control.checkpoint('measure', ri / Math.max(1, routes.length));
      for (let i=1;i<r.points.length;i++) {
      const a=r.points[i-1],b=r.points[i]; if(equal(a,b)) continue;
      const u=delta(b,a); length+=size(a,b);
      for (const n of nodes) if(intersectsInterior(a,b,n)) through++;
      for (const s of segments) {
        const c=s.a,d=s.b, v=delta(d,c), w=delta(c,a), div=cross(u,v);
        if (Math.abs(div)<EPS) {
          if(Math.abs(cross(w,u))>=EPS) continue;
          const axis=Math.abs(u.x)>=Math.abs(u.y)?'x':'y';
          if (Math.min(Math.max(a[axis],b[axis]),Math.max(c[axis],d[axis]))-
              Math.max(Math.min(a[axis],b[axis]),Math.min(c[axis],d[axis]))>EPS) overlaps++;
        } else {
          if (s.id===r.id) continue;
          const t=cross(w,v)/div, q=cross(w,u)/div;
          if (!between(t,0,1)||!between(q,0,1)) continue;
          const hit=point(a.x+t*u.x,a.y+t*u.y);
          if ([r.points[0],r.points.at(-1)].some(p=>equal(p,hit))&&s.terminals.some(p=>equal(p,hit))) continue;
          crossings.add(`${[r.id,s.id].sort().join('|')}@${hit.x.toFixed(4)},${hit.y.toFixed(4)}`);
        }
      }
        segments.push({a,b,id:r.id,terminals:[r.points[0],r.points.at(-1)]});
      }
    }
    return {overlaps, through, crossings:crossings.size, length:Math.round(length)};
  }

  // Curve-aware metric on the geometry that is actually rendered.
  function measure(routes, nodes, control) {
    const infos = routes.map((r,idx) => {
      if (control && (idx % 2 === 0)) control.checkpoint('measure', idx / Math.max(1, routes.length));
      const geom = Array.isArray(r.polyline) && r.polyline.length>=2 ? {polyline:r.polyline} : buildGeometry(r.points, CURVE_RADIUS);
      const pts = geom.polyline;
      const terminals = pts.length ? [pts[0], pts[pts.length-1]] : [];
      let length=0, maxTurnAngle=0, through=0;
      const segs=[];
      for (let i=1;i<pts.length;i++) {
        const a=pts[i-1], b=pts[i]; if (equal(a,b)) continue;
        const u=delta(b,a), len=size(a,b); length+=len;
        if (i>1 && !equal(pts[i-2],a)) {
          const p=delta(a,pts[i-2]);
          const angle=Math.abs(Math.atan2(cross(p,u), dot(p,u)))*180/Math.PI;
          if (angle>maxTurnAngle) maxTurnAngle=angle;
        }
        for (const n of nodes) if (intersectsInterior(a,b,n)) through++;
        segs.push({a,b,rid:r.id,ridx:idx,si:segs.length,terminals});
      }
      return {id:r.id, idx, terminals, segs, length, maxTurnAngle, through};
    });
    const all=[]; let through=0, length=0, maxTurnAngle=0;
    for (const info of infos) {
      through+=info.through; length+=info.length;
      if (info.maxTurnAngle>maxTurnAngle) maxTurnAngle=info.maxTurnAngle;
      all.push(...info.segs);
    }
    const cell=32, grid=new Map();
    const cellsOf=s => {
      const minx=Math.min(s.a.x,s.b.x)-1, maxx=Math.max(s.a.x,s.b.x)+1;
      const miny=Math.min(s.a.y,s.b.y)-1, maxy=Math.max(s.a.y,s.b.y)+1;
      const x0=Math.floor(minx/cell), x1=Math.floor(maxx/cell), y0=Math.floor(miny/cell), y1=Math.floor(maxy/cell);
      const out=[];
      for(let x=x0;x<=x1;x++) for(let y=y0;y<=y1;y++) out.push(x+','+y);
      return out;
    };
    for (let i=0;i<all.length;i++) for (const key of cellsOf(all[i])) {
      let arr=grid.get(key); if(!arr){arr=[];grid.set(key,arr);} arr.push(i);
    }
    const seen=new Set(), crossingSet=new Set(); let overlaps=0;
    const sharedTerminal=(a,b) => {
      for (const t of a.terminals) for (const u of b.terminals) if (equal(t,u)) return t;
      return null;
    };
    const nearShared=(a,b,t) => {
      if (!t) return false;
      const near=p => Math.hypot(p.x-t.x,p.y-t.y)<=18;
      return (near(a.a)||near(a.b))&&(near(b.a)||near(b.b));
    };
    const overlapsPair=(s1,s2) => {
      const u=delta(s1.b,s1.a), v=delta(s2.b,s2.a);
      const lu=Math.hypot(u.x,u.y), lv=Math.hypot(v.x,v.y);
      if (lu<EPS||lv<EPS) return false;
      const cr=cross(u,v);
      const angle=Math.abs(Math.asin(clamp(cr/(lu*lv),-1,1)));
      if (angle>0.06) return false;
      const ux=u.x/lu, uy=u.y/lu;
      const lineDist=p=>Math.abs((p.x-s1.a.x)*uy-(p.y-s1.a.y)*ux);
      if (Math.max(lineDist(s2.a),lineDist(s2.b))>0.8) return false;
      const proj=p=>(p.x-s1.a.x)*ux+(p.y-s1.a.y)*uy;
      const a2=proj(s2.a), b2=proj(s2.b);
      const overlap=Math.min(lu,Math.max(a2,b2))-Math.max(0,Math.min(a2,b2));
      return overlap>0.8;
    };
    for (let i=0;i<all.length;i++) {
      if (control && i % 32 === 0) control.checkpoint('measure', 0.5 + 0.5 * (i / Math.max(1, all.length)));
      const s1=all[i];
      for (const key of cellsOf(s1)) {
        const bucket=grid.get(key); if(!bucket) continue;
        for (const j of bucket) {
          if (j<=i) continue;
          const pk=i*all.length+j;
          if (seen.has(pk)) continue;
          seen.add(pk);
          const s2=all[j];
          const same=s1.rid===s2.rid;
          if (same && Math.abs(s1.si-s2.si)<=1) continue;
          const st=sharedTerminal(s1,s2);
          if (!same && nearShared(s1,s2,st)) continue;
          if (overlapsPair(s1,s2)) { overlaps++; continue; }
          if (same) continue;
          const u=delta(s1.b,s1.a), v=delta(s2.b,s2.a), w=delta(s2.a,s1.a), div=cross(u,v);
          if (Math.abs(div)<EPS) continue;
          const t=cross(w,v)/div, q=cross(w,u)/div;
          if (!between(t,0,1)||!between(q,0,1)) continue;
          const hit=point(s1.a.x+t*u.x,s1.a.y+t*u.y);
          if (st && size(hit,st)<1e-3) continue;
          crossingSet.add(`${[s1.rid,s2.rid].sort().join('|')}@${hit.x.toFixed(4)},${hit.y.toFixed(4)}`);
        }
      }
    }
    return {overlaps, through, crossings:crossingSet.size, length:Math.round(length), maxTurnAngle:Math.round(maxTurnAngle*10)/10};
  }

  function resample(poly, step) {
    const maxLen = Number.isFinite(step) && step>0 ? step : 2;
    if (poly.length<2) return poly.slice();
    const out=[poly[0]];
    for (let i=1;i<poly.length;i++) {
      const a=poly[i-1], b=poly[i], len=size(a,b), n=Math.max(1,Math.ceil(len/maxLen));
      for (let k=1;k<=n;k++) {
        const p=point(a.x+(b.x-a.x)*k/n, a.y+(b.y-a.y)*k/n);
        if (!equal(p, out[out.length-1])) out.push(p);
      }
    }
    return out;
  }

  function sampleCurve(input, step) {
    if (input && Array.isArray(input.polyline)) return resample(input.polyline, step);
    const pts = Array.isArray(input) ? input : input && input.points || [];
    return resample(buildGeometry(pts, CURVE_RADIUS).polyline, step);
  }

  function curvePath(input, radius) {
    const pts = Array.isArray(input) ? input : input && input.points || [];
    return buildGeometry(pts, radius).path;
  }

  function hybridRoutes(layoutNodes, edges, allowDirect, disabled, control) {
    if (control) control.checkpoint('route-gen', 0.1);
    const at = new Map(layoutNodes.map(n=>[n.id,n]));
    const c = 1 + Math.max(...layoutNodes.map(n=>n.col));
    const r = 1 + Math.max(...layoutNodes.map(n=>n.row));
    const colX=Array(c).fill(Infinity), colW=Array(c).fill(0), rowY=Array(r).fill(Infinity), rowH=Array(r).fill(0);
    for (const n of layoutNodes) {
      colX[n.col]=Math.min(colX[n.col],n.x); colW[n.col]=Math.max(colW[n.col],n.width);
      rowY[n.row]=Math.min(rowY[n.row],n.y); rowH[n.row]=Math.max(rowH[n.row],n.height);
    }
    const gx=Array(c+1).fill(X_GAP), startsX=Array(c+1), startsY=Array(r+1);
    gx[0]=Math.max(X_GAP, colX[0]-PAD); startsX[0]=colX[0]-gx[0];
    for (let i=1;i<c;i++) {
      gx[i]=Math.max(X_GAP, colX[i]-(colX[i-1]+colW[i-1]));
      startsX[i]=colX[i]-gx[i];
    }
    gx[c]=X_GAP; startsX[c]=colX[c-1]+colW[c-1];
    for (let j=0;j<r;j++) startsY[j]=rowY[j]-Y_GAP;
    startsY[r]=rowY[r-1]+rowH[r-1];

    const infos=edges.map(edge=>{
      const mk=key=>{
        const n=at.get(edge[key].cell), p=n.ports[edge[key].port];
        const side=p.x===0?-1:1;
        return {key,n,port:edge[key].port,side,x:n.x+p.x,y:n.y+p.y,gutter:n.col+(side>0?1:0),portKey:n.id+'|'+edge[key].port};
      };
      const s=mk('source'), t=mk('target');
      const gap=Math.abs(t.x-s.x);
      let direct=false;
      if (allowDirect && !(disabled && disabled.has(edge.id))) {
        const facing=(t.n.col===s.n.col+1&&s.side===1&&t.side===-1)||(t.n.col===s.n.col-1&&s.side===-1&&t.side===1);
        const h=Math.max(1,gap/2);
        const rmin=1.5*h*h/Math.max(Math.abs(t.y-s.y),1);
        direct = facing && gap>=40 && Math.abs(t.y-s.y)<=4*gap && rmin>=10;
      }
      return {id:edge.id,s,t,direct};
    });

    const groups=new Map();
    for (const info of infos) for (const [ep,other] of [[info.s,info.t],[info.t,info.s]]) {
      const arr=groups.get(ep.portKey)||[]; arr.push({info,ep,other}); groups.set(ep.portKey,arr);
    }
    for (const arr of groups.values()) {
      arr.sort((a,b)=>a.other.y-b.other.y||a.other.x-b.other.x||a.info.id.localeCompare(b.info.id));
      const m=arr.length;
      for (let i=0;i<m;i++) {
        const ep=arr[i].ep;
        const raw=m===1?0:(i-(m-1)/2)*4;
        ep.fanY=clamp(ep.y+raw, ep.n.y+1, ep.n.y+ep.n.height-1);
      }
    }

    const lanes=Array.from({length:c+1},()=>[]);
    for (const info of infos) {
      if (info.direct) continue;
      lanes[info.s.gutter].push(info.s);
      lanes[info.t.gutter].push(info.t);
    }
    for (let i=0;i<lanes.length;i++) {
      const group=lanes[i].sort((a,b)=>a.fanY-b.fanY||a.side-b.side||a.portKey.localeCompare(b.portKey));
      const usable=Math.max(0,gx[i]-2*(DX+4));
      for (let j=0;j<group.length;j++) group[j].lane=startsX[i]+DX+4+usable*(j+1)/(group.length+1);
    }

    const yCounts=Array(r+1).fill(0);
    for (const info of infos) {
      if (info.direct||info.s.gutter===info.t.gutter) continue;
      let bestTrack=0, bestCost=Infinity;
      for (let j=0;j<=r;j++) {
        const mid=startsY[j]+Y_GAP/2;
        const cost=Math.abs(info.s.fanY-mid)+Math.abs(info.t.fanY-mid)+yCounts[j]*12;
        if (cost<bestCost) { bestTrack=j; bestCost=cost; }
      }
      info.track=bestTrack; yCounts[bestTrack]++;
    }
    const queue=Array(r+1).fill(0);
    if (control) control.checkpoint('route-gen', 0.5);
    return infos.map(info=>{
      if (control) control.checkpoint('route-gen', 0.5);
      const {s,t}=info;
      if (info.direct) {
        const gap=Math.max(1,Math.abs(t.x-s.x));
        const h=Math.max(8,gap*0.5);
        const p0=point(s.x,s.y), p3=point(t.x,t.y);
        const c1=point(s.x+s.side*h, s.fanY);
        const c2=point(t.x+t.side*h, t.fanY);
        return {id:info.id, points:[p0,p3], polyline:flattenCubic(p0,c1,c2,p3,0.06), direct:true};
      }
      const mid=info.track===undefined?(s.fanY+t.fanY)/2:startsY[info.track]+Y_GAP*(++queue[info.track])/(yCounts[info.track]+1);
      const pts=[point(s.x,s.y),point(s.x+s.side*DX,s.fanY),point(s.lane,s.fanY),point(s.lane,mid),point(t.lane,mid),point(t.lane,t.fanY),point(t.x+t.side*DX,t.fanY),point(t.x,t.y)];
      for (let j=pts.length-2;j>0;j--) {
        const u=delta(pts[j],pts[j-1]), v=delta(pts[j+1],pts[j]);
        if (equal(pts[j],pts[j-1])||equal(pts[j],pts[j+1])||Math.abs(cross(u,v))<EPS&&u.x*v.x+u.y*v.y>=0) pts.splice(j,1);
      }
      return {id:info.id, points:pts};
    });
  }

  const ALL_CURVE_GAP_X = 360, ALL_CURVE_GAP_Y = 180;

  function createRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function sidePorts(node, portId) {
    const m = /^(.*)_(in|out)$/.exec(portId || '');
    const orig = node.ports[portId] || null;
    if (!m) return {left: orig && orig.x === 0 ? orig : null, right: orig && orig.x !== 0 ? orig : null, base: portId};
    const left = node.ports[m[1] + '_in'] || (orig && orig.x === 0 ? orig : null);
    const right = node.ports[m[1] + '_out'] || (orig && orig.x !== 0 ? orig : null);
    return {left, right, base: m[1]};
  }

  function optimizeAllCurvePlacement(nodes, edges, control) {
    const n = nodes.length;
    const targetCells = Math.max(n + 4, Math.round(n * 1.35));
    const cols = Math.max(2, Math.round(Math.sqrt(targetCells)));
    const rows = Math.max(2, Math.ceil(targetCells / cols));
    const total = cols * rows;
    const gapX = ALL_CURVE_GAP_X, gapY = ALL_CURVE_GAP_Y;
    const index = new Map(nodes.map((nd,i)=>[nd.id,i]));
    const edgeInfo = edges.map(e => {
      const si = index.get(e.source.cell), ti = index.get(e.target.cell);
      const sn = nodes[si], tn = nodes[ti];
      const sp = sn.ports[e.source.port], tp = tn.ports[e.target.port];
      const ssS = sidePorts(sn, e.source.port), tsS = sidePorts(tn, e.target.port);
      return {
        si, ti,
        sL: ssS.left ? ssS.left.y : null, sR: ssS.right ? ssS.right.y : null,
        tL: tsS.left ? tsS.left.y : null, tR: tsS.right ? tsS.right.y : null,
        sy: sp ? sp.y : 0, ty: tp ? tp.y : 0
      };
    });
    const orderGroups = new Map();
    for (const e of edgeInfo) {
      const sk = e.si + '|1';
      const sa = orderGroups.get(sk) || []; sa.push({node:e.si, other:e.ti, rel:e.sy / nodes[e.si].height - 0.5}); orderGroups.set(sk, sa);
      const tk = e.ti + '|-1';
      const ta = orderGroups.get(tk) || []; ta.push({node:e.ti, other:e.si, rel:e.ty / nodes[e.ti].height - 0.5}); orderGroups.set(tk, ta);
    }
    const xOf = new Float64Array(n), yOf = new Float64Array(n);
    const occ = new Int32Array(total);
    const colOf = new Int32Array(n);
    const colW = new Float64Array(cols), rowH = new Float64Array(rows);
    const colX = new Float64Array(cols), rowY = new Float64Array(rows);
    function computePositions(perm) {
      colW.fill(0); rowH.fill(0); occ.fill(-1);
      for (let ci=0; ci<total; ci++) {
        const ni = perm[ci]; if (ni < 0) continue;
        const c = ci % cols, r = Math.floor(ci / cols);
        occ[ci] = ni; colOf[ni] = c;
        if (nodes[ni].width > colW[c]) colW[c] = nodes[ni].width;
        if (nodes[ni].height > rowH[r]) rowH[r] = nodes[ni].height;
      }
      for (let c=1; c<cols; c++) colX[c] = colX[c-1] + colW[c-1] + gapX;
      for (let r=1; r<rows; r++) rowY[r] = rowY[r-1] + rowH[r-1] + gapY;
      for (let ci=0; ci<total; ci++) {
        const ni = perm[ci]; if (ni < 0) continue;
        const c = ci % cols, r = Math.floor(ci / cols);
        xOf[ni] = colX[c] + (colW[c] - nodes[ni].width) / 2;
        yOf[ni] = rowY[r] + (rowH[r] - nodes[ni].height) / 2;
      }
    }
    function bandIndex(pos, starts, spans, count) {
      for (let i=0; i<count; i++) if (pos >= starts[i] && pos <= starts[i] + spans[i]) return i;
      return -1;
    }
    function evalPerm(perm) {
      computePositions(perm);
      let hits = 0, xbad = 0;
      for (const e of edgeInfo) {
        const rightward = (xOf[e.si] + nodes[e.si].width / 2) <= (xOf[e.ti] + nodes[e.ti].width / 2);
        const ss = rightward ? 1 : -1, ts = rightward ? -1 : 1;
        const srY = ss > 0 ? e.sR : e.sL, trY = ts < 0 ? e.tL : e.tR;
        if (srY === null || trY === null) { xbad += 12; continue; }
        const sX = xOf[e.si] + (ss > 0 ? nodes[e.si].width : 0);
        const tX = xOf[e.ti] + (ts > 0 ? nodes[e.ti].width : 0);
        const gap = ss > 0 ? tX - sX : sX - tX;
        if (colOf[e.si] === colOf[e.ti] || gap <= 40) { xbad += 12; continue; }
        const s = {x: sX, y: yOf[e.si] + srY};
        const t = {x: tX, y: yOf[e.ti] + trY};
        const h = Math.max(30, gap * 0.5);
        const c1x = sX + ss*h, c1y = s.y, c2x = tX + ts*h, c2y = t.y;
        let hit = false;
        for (let k=1; k<=20 && !hit; k++) {
          const tt = k / 21, mt = 1 - tt;
          const A = mt*mt*mt, B = 3*mt*mt*tt, C = 3*mt*tt*tt, D = tt*tt*tt;
          const px = A*s.x + B*c1x + C*c2x + D*t.x;
          const py = A*s.y + B*c1y + C*c2y + D*t.y;
          const row = bandIndex(py, rowY, rowH, rows), col = bandIndex(px, colX, colW, cols);
          if (row < 0 || col < 0) continue;
          const ni = occ[row * cols + col];
          if (ni < 0 || ni === e.si || ni === e.ti) continue;
          if (px > xOf[ni] + 4 && px < xOf[ni] + nodes[ni].width - 4 &&
              py > yOf[ni] + 4 && py < yOf[ni] + nodes[ni].height - 4) { hit = true; break; }
        }
        if (hit) hits++;
      }
      let orderCost = 0;
      const cy = new Float64Array(n);
      for (let i=0; i<n; i++) cy[i] = yOf[i] + nodes[i].height / 2;
      for (const [okey, arr] of orderGroups.entries()) {
        const ofac = okey.endsWith('|-1') ? 2.5 : 1;
        for (let i=0; i<arr.length; i++) {
          const a = arr[i];
          const nodeCY = cy[a.node], otherCY = cy[a.other];
          if (a.rel < -0.12 && otherCY > nodeCY) orderCost += (otherCY - nodeCY) * 0.090 * ofac;
          else if (a.rel > 0.12 && otherCY < nodeCY) orderCost += (nodeCY - otherCY) * 0.090 * ofac;
          for (let j=i+1; j<arr.length; j++) {
            const b = arr[j];
            const dr = a.rel - b.rel;
            if (Math.abs(dr) < 0.06) continue;
            const dy = otherCY - cy[b.other];
            if (dr * dy < 0) orderCost += (110 + Math.min(130, Math.abs(dy) / 16.0)) * ofac;
          }
        }
      }
      return {hits, xbad, orderCost};
    }
    const rng = createRng(20261221);
    let bestScore = Infinity, bestPerm = null;
    const restarts = 2, iters = 22000;
    for (let rr=0; rr<restarts; rr++) {
      const perm = Array.from({length: total}, (_,i) => i < n ? i : -1);
      for (let i=perm.length-1; i>0; i--) { const j=Math.floor(rng()*(i+1)); [perm[i],perm[j]]=[perm[j],perm[i]]; }
      let cur = evalPerm(perm), curScore = cur.hits*1000 + cur.xbad*1000 + cur.orderCost;
      for (let it=0; it<iters; it++) {
        if (control && it % 128 === 0) control.checkpoint('placement', (rr + it / iters) / restarts);
        const a=Math.floor(rng()*total), b=Math.floor(rng()*total);
        if (a===b) continue;
        [perm[a],perm[b]]=[perm[b],perm[a]];
        const ev=evalPerm(perm), sc=ev.hits*1000 + ev.xbad*1000 + ev.orderCost;
        const T=Math.max(1, 800*(1-it/iters));
        if (sc<=curScore || rng()<Math.exp((curScore-sc)/T)) {
          cur=ev; curScore=sc;
          if (sc<bestScore) { bestScore=sc; bestPerm=perm.slice(); }
        } else [perm[a],perm[b]]=[perm[b],perm[a]];
      }
    }
    if (!bestPerm) return null;
    computePositions(bestPerm);
    const laid = new Array(n);
    let minX=Infinity, minY=Infinity;
    for (let ci=0; ci<total; ci++) {
      const ni=bestPerm[ci]; if (ni<0) continue;
      const nd = {...nodes[ni], x: xOf[ni], y: yOf[ni], col: ci % cols, row: Math.floor(ci / cols)};
      laid[ni] = nd;
      minX=Math.min(minX,nd.x); minY=Math.min(minY,nd.y);
    }
    const sx=PAD-minX, sy=PAD-minY;
    for (const nd of laid) { nd.x+=sx; nd.y+=sy; }
    return {nodes: laid, cols, rows, gapX, gapY};
  }

  function allCurvePortFan(nodes, edges) {
    const at = new Map(nodes.map(nd => [nd.id, nd]));
    const groups = new Map();
    for (const e of edges) {
      const sn = at.get(e.source.cell), tn = at.get(e.target.cell);
      const sp = sn.ports[e.source.port], tp = tn.ports[e.target.port];
      const items = [
        {e, role:'s', node:sn, other:tn, x:sp.x, y:sp.y},
        {e, role:'t', node:tn, other:sn, x:tp.x, y:tp.y}
      ];
      for (const rec of items) {
        const portId = rec.role === 's' ? e.source.port : e.target.port;
        const key = rec.node.id + '|' + portId;
        const arr = groups.get(key) || []; arr.push(rec); groups.set(key, arr);
      }
    }
    const fan = new Map();
    for (const arr of groups.values()) {
      arr.sort((a,b) => b.other.y - a.other.y || a.other.x - b.other.x || a.e.id.localeCompare(b.e.id));
      const m = arr.length;
      arr.forEach((rec, i) => fan.set(rec.e.id + '|' + rec.role, m === 1 ? 0 : (i - (m - 1) / 2) * 5));
    }
    return fan;
  }

  function visibilityCurvePath(rec, layout, layoutNodes, M, stubExtra, radius) {
    const at = new Map(layout.map(nd => [nd.id, nd]));
    const sNode = at.get(rec.sn.id), tNode = at.get(rec.tn.id);
    const stub = M + stubExtra;
    const S2 = point(rec.s.x + rec.ss * stub, rec.s.y);
    const T2 = point(rec.t.x + rec.ts * stub, rec.t.y);
    const obstacles = layoutNodes.map(nd => ({x: nd.x - M, y: nd.y - M, w: nd.width + 2*M, h: nd.height + 2*M, id: nd.id}));
    const rectInterior = (a, b, r) => {
      let low = 0, high = 1;
      for (const [axis, min, max] of [['x', r.x, r.x + r.w], ['y', r.y, r.y + r.h]]) {
        const d = b[axis] - a[axis];
        if (Math.abs(d) < 1e-9) { if (a[axis] <= min || a[axis] >= max) return false; continue; }
        const t1 = (min - a[axis]) / d, t2 = (max - a[axis]) / d;
        low = Math.max(low, Math.min(t1, t2)); high = Math.min(high, Math.max(t1, t2));
        if (high <= low + 1e-9) return false;
      }
      return true;
    };
    const clear = (a, b) => !obstacles.some(r => rectInterior(a, b, r));
    const verts = [S2, T2];
    for (const r of obstacles) verts.push(point(r.x, r.y), point(r.x + r.w, r.y), point(r.x, r.y + r.h), point(r.x + r.w, r.y + r.h));
    const valid = verts.map((v, i) => i < 2 || !obstacles.some(r => v.x > r.x + 1 && v.x < r.x + r.w - 1 && v.y > r.y + 1 && v.y < r.y + r.h - 1));
    const n = verts.length, dist = Array(n).fill(Infinity), prev = Array(n).fill(-1), done = Array(n).fill(false);
    dist[0] = 0;
    for (let it=0; it<n; it++) {
      let u = -1;
      for (let i=0; i<n; i++) if (!done[i] && valid[i] && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || dist[u] === Infinity) break;
      done[u] = true; if (u === 1) break;
      for (let v=0; v<n; v++) {
        if (v === u || done[v] || !valid[v]) continue;
        const d = Math.hypot(verts[v].x - verts[u].x, verts[v].y - verts[u].y);
        if (dist[u] + d >= dist[v]) continue;
        if (!clear(verts[u], verts[v])) continue;
        dist[v] = dist[u] + d; prev[v] = u;
      }
    }
    if (!isFinite(dist[1])) return null;
    const path = [];
    for (let v=1; v!==-1; v=prev[v]) path.push(verts[v]);
    path.reverse();
    const raw = [rec.s, ...path, rec.t];
    const pts = [raw[0]];
    for (let i=1; i<raw.length; i++) if (!equal(raw[i], pts[pts.length-1])) pts.push(raw[i]);
    return roundCurvePath(pts, radius);
  }

  function roundCurvePath(pts, radius) {
    const out = [pts[0]];
    for (let i=1; i<pts.length; i++) {
      const cur = pts[i], prevP = pts[i-1], nextP = pts[i+1];
      if (i === pts.length - 1) { out.push(cur); break; }
      const li = size(prevP, cur), lo = size(cur, nextP);
      if (li < EPS || lo < EPS) { out.push(cur); continue; }
      const ux = (cur.x - prevP.x) / li, uy = (cur.y - prevP.y) / li;
      const vx = (nextP.x - cur.x) / lo, vy = (nextP.y - cur.y) / lo;
      const cr = ux * vy - uy * vx, dt = ux * vx + uy * vy;
      if (Math.abs(cr) < 1e-6 && dt > 0) { out.push(cur); continue; }
      const d = Math.min(radius, 0.45 * li, 0.45 * lo);
      const A = point(cur.x - ux * d, cur.y - uy * d);
      const B = point(cur.x + vx * d, cur.y + vy * d);
      const k = 0.5522847498 * d;
      const C1 = point(A.x + ux * k, A.y + uy * k);
      const C2 = point(B.x - vx * k, B.y - vy * k);
      if (!equal(out[out.length-1], A)) out.push(A);
      const turn = Math.acos(clamp(dt, -1, 1));
      const segN = Math.max(4, Math.ceil(turn / (6 * Math.PI / 180)));
      for (let j=1; j<=segN; j++) out.push(cubicAt({p0:A,c1:C1,c2:C2,p1:B}, j / segN));
    }
    return out;
  }

  function arrangeAllCurves(nodes, edges, control) {
    if (!nodes.length || nodes.length > 40 || edges.length > 80) return null;
    if (nodes.some(n => n.locked)) return null;
    const placement = optimizeAllCurvePlacement(nodes, edges, control);
    if (!placement) return null;
    const layout = placement.nodes;
    const layoutNodes = layout.map(nd => ({id:nd.id, x:nd.x, y:nd.y, width:nd.width, height:nd.height}));
    const at = new Map(layout.map(nd => [nd.id, nd]));
    const recs = edges.map(e => {
      const sn = at.get(e.source.cell), tn = at.get(e.target.cell);
      const sS = sidePorts(sn, e.source.port), tS = sidePorts(tn, e.target.port);
      const rightward = (sn.x + sn.width / 2) <= (tn.x + tn.width / 2);
      let ss = rightward ? 1 : -1, ts = rightward ? -1 : 1;
      let sp = ss > 0 ? sS.right : sS.left;
      let tp = ts < 0 ? tS.left : tS.right;
      if (!sp && sS.left) { sp = sS.left; ss = -1; }
      if (!sp && sS.right) { sp = sS.right; ss = 1; }
      if (!tp && tS.right) { tp = tS.right; ts = 1; }
      if (!tp && tS.left) { tp = tS.left; ts = -1; }
      if (!sp) { sp = sn.ports[e.source.port]; ss = sp.x === 0 ? -1 : 1; }
      if (!tp) { tp = tn.ports[e.target.port]; ts = tp.x === 0 ? -1 : 1; }
      const sourcePort = (ss > 0 ? sS.right && sS.base + '_out' : sS.left && sS.base + '_in') || e.source.port;
      const targetPort = (ts > 0 ? tS.right && tS.base + '_out' : tS.left && tS.base + '_in') || e.target.port;
      const spFinal = sn.ports[sourcePort] || sp;
      const tpFinal = tn.ports[targetPort] || tp;
      const s = point(sn.x + spFinal.x, sn.y + spFinal.y);
      const t = point(tn.x + tpFinal.x, tn.y + tpFinal.y);
      return {id:e.id, s, t, sn, tn, ss: spFinal.x === 0 ? -1 : 1, ts: tpFinal.x === 0 ? -1 : 1, sourcePort, targetPort};
    });
    const fanGroups = new Map();
    for (const rec of recs) {
      for (const item of [
        {role:'s', node:rec.sn, portId:rec.sourcePort, other:rec.tn},
        {role:'t', node:rec.tn, portId:rec.targetPort, other:rec.sn}
      ]) {
        const key = item.node.id + '|' + item.portId;
        const arr = fanGroups.get(key) || []; arr.push({rec, role:item.role, otherCY:item.other.y + item.other.height / 2}); fanGroups.set(key, arr);
      }
    }
    const fan = new Map();
    for (const arr of fanGroups.values()) {
      arr.sort((a,b) => b.otherCY - a.otherCY || a.rec.id.localeCompare(b.rec.id));
      const m = arr.length;
      arr.forEach((item, i) => fan.set(item.rec.id + '|' + item.role, m === 1 ? 0 : (i - (m - 1) / 2) * 5));
    }
    function hitsNodes(poly, exclude) {
      for (const p of poly) for (const nd of layout) {
        if (exclude.has(nd.id)) continue;
        if (p.x > nd.x + 3 && p.x < nd.x + nd.width - 3 && p.y > nd.y + 3 && p.y < nd.y + nd.height - 3) return true;
      }
      return false;
    }
    const accepted = [];
    const detours = [];
    for (const rec of recs) {
      if (control) control.checkpoint('direct-routes', recs.indexOf(rec) / Math.max(1, recs.length));
      let ok = false;
      const gap = rec.ss > 0 ? rec.t.x - rec.s.x : rec.s.x - rec.t.x;
      if (rec.ss === -rec.ts && gap > 40) {
        const h = Math.max(30, gap * 0.5);
        const dy0 = fan.get(rec.id + '|s') || 0, ty0 = fan.get(rec.id + '|t') || 0;
        const tries = [[0,0],[0,16],[0,-16],[16,0],[-16,0],[0,32],[0,-32],[32,0],[-32,0],[0,48],[0,-48]];
        for (const [exs, ext] of tries) {
          if (control) control.checkpoint('direct-routes', (recs.indexOf(rec) + 0.2) / Math.max(1, recs.length));
          const p0 = rec.s, p3 = rec.t;
          const c1 = point(p0.x + rec.ss * h, p0.y + dy0 + exs);
          const c2 = point(p3.x + rec.ts * h, p3.y + ty0 + ext);
          const poly = flattenCubic(p0, c1, c2, p3, 0.07, 12);
          if (hitsNodes(poly, new Set([rec.sn.id, rec.tn.id]))) continue;
          const test = accepted.map(r => ({id:r.id, polyline:r.polyline}));
          test.push({id:rec.id, polyline:poly});
          const m = measure(test, layoutNodes, control);
          if (m.overlaps === 0 && m.through === 0) {
            accepted.push({id:rec.id, points:poly, polyline:poly, direct:true, sourcePort:rec.sourcePort, targetPort:rec.targetPort});
            ok = true; break;
          }
        }
      }
      if (!ok) detours.push(rec);
    }
    const options = [
      [40,20,64],[55,20,64],[70,20,64],[40,40,56],[55,40,56],[70,40,56],
      [85,25,64],[100,25,64],[60,80,48],[90,80,48],[130,30,64],[160,30,64]
    ];
    for (let di=0; di<detours.length; di++) {
      const rec = detours[di];
      let best = null;
      for (const [M, extra, radius] of options) {
        if (control) control.checkpoint('detours', di / Math.max(1, detours.length));
        const poly = visibilityCurvePath(rec, layout, layoutNodes, M, extra, radius);
        if (!poly) continue;
        if (hitsNodes(poly, new Set([rec.sn.id, rec.tn.id]))) continue;
        const test = accepted.map(r => ({id:r.id, polyline:r.polyline}));
        test.push({id:rec.id, polyline:poly});
        const m = measure(test, layoutNodes, control);
        if (m.overlaps === 0 && m.through === 0) { best = {id:rec.id, points:poly, polyline:poly, direct:false, sourcePort:rec.sourcePort, targetPort:rec.targetPort}; break; }
      }
      if (!best) return null;
      accepted.push(best);
    }
    if (accepted.length !== edges.length) return null;
    const metrics = measure(accepted, layoutNodes, control);
    if (metrics.overlaps || metrics.through) return null;
    let minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity;
    for (const nd of layout) {
      minX=Math.min(minX, nd.x); minY=Math.min(minY, nd.y);
      maxX=Math.max(maxX, nd.x+nd.width); maxY=Math.max(maxY, nd.y+nd.height);
    }
    let minGap = Infinity, nodeOverlaps = 0;
    for (let i=0; i<layout.length; i++) for (let j=i+1; j<layout.length; j++) {
      const a=layout[i], b=layout[j];
      const dx=Math.max(0, Math.max(a.x-(b.x+b.width), b.x-(a.x+a.width)));
      const dy=Math.max(0, Math.max(a.y-(b.y+b.height), b.y-(a.y+a.height)));
      if (dx < 1 && dy < 1) nodeOverlaps++;
      const gap=Math.max(dx, dy);
      if (gap>0 && gap<minGap) minGap=gap;
    }
    if (nodeOverlaps > 0) return null;
    if (!isFinite(minGap)) minGap=0;
    Object.assign(metrics, {
      width: maxX-minX, height: maxY-minY,
      minGap: Math.round(minGap), maxLaneGap: Math.round(Math.max(placement.gapX, placement.gapY)),
      curveRadius: 0, hybridDirect: true, allCurves: true,
      directCount: accepted.filter(r => r.direct).length
    });
    return {
      nodes: layout,
      routes: accepted,
      metrics,
      score: metrics.crossings*360 + metrics.length +
        Math.abs(Math.log(metrics.width/metrics.height/1.23))*3500 +
        Math.sqrt(metrics.width*metrics.height)*2
    };
  }

  function arrange({nodes,edges}, opts) {
    opts = opts || {};
    const budgetMs = Number(opts.timeBudgetMs) > 0 ? Number(opts.timeBudgetMs) : 0;
    const startAt = Date.now();
    const now = () => Date.now();
    let lastReportAt = -Infinity, lastReportStage = '';
    function report(stage, ratio, extra) {
      if (typeof opts.onProgress !== 'function') return;
      const t = now();
      if (t - lastReportAt < 80) return;
      lastReportAt = t; lastReportStage = stage;
      opts.onProgress(Object.assign({ stage, ratio: Math.max(0, Math.min(1, Number(ratio) || 0)), elapsedMs: t - startAt }, extra || {}));
    }
    const control = {
      checkpoint(stage, ratio) {
        if (budgetMs > 0 && now() - startAt >= budgetMs) {
          const err = new Error('美化超过时间预算（' + budgetMs + 'ms），已保留原布局');
          err.code = 'BUDGET_EXCEEDED';
          err.elapsedMs = now() - startAt;
          throw err;
        }
        report(stage, ratio);
      }
    };
    if (!nodes.length) throw Error('当前画布没有实体');
    control.checkpoint('start', 0);
    try {
      const all = arrangeAllCurves(nodes, edges, control);
      if (all) { control.checkpoint('done', 1); return all; }
    } catch (error) {
      if (error && error.code === 'BUDGET_EXCEEDED') throw error;
      // fall back to hybrid layout
    }
    control.checkpoint('candidates', 0);
    if (nodes.some(n=>n.locked)) throw Error('画布中有锁定节点，请先解锁');
    if (nodes.length>150||edges.length>350) throw Error('当前图较大，请分图后再美化');
    const original=new Map(nodes.map(n=>[n.id,n]));
    if(original.size!==nodes.length||new Set(edges.map(e=>e.id)).size!==edges.length) throw Error('画布有重复的节点或连线 ID');
    const near=new Map(nodes.map(n=>[n.id,new Set()]));
    const incidence=new Map(nodes.map(n=>[n.id,{left:0,right:0}]));
    for(const n of nodes) if(![n.x,n.y,n.width,n.height].every(Number.isFinite)||n.width<=0||n.height<=0) throw Error('节点尺寸或坐标无效');
    for(const e of edges){
      for(const end of [e.source,e.target]) {
        const n=original.get(end?.cell),p=n?.ports[end?.port];
        if(!p||![p.x,p.y].every(Number.isFinite)||!(Math.abs(p.x)<EPS||Math.abs(p.x-n.width)<EPS)||p.y<0||p.y>n.height) throw Error('画布包含无法定位的字段端口');
        incidence.get(n.id)[p.x===0?'left':'right']++;
      }
      near.get(e.source.cell).add(e.target.cell); near.get(e.target.cell).add(e.source.cell);
    }
    const byCurrent=[...nodes].sort((a,b)=>a.y-b.y||a.x-b.x||a.id.localeCompare(b.id));
    const byColumn=[...nodes].sort((a,b)=>a.x-b.x||a.y-b.y||a.id.localeCompare(b.id));
    const byDegree=[...nodes].sort((a,b)=>near.get(b.id).size-near.get(a.id).size||a.id.localeCompare(b.id));
    const visit=(order,reverse)=>{const result=[],seen=new Set(); for(const n of order){const todo=[n.id];for(let i=0;i<todo.length;i++){const id=todo[i];if(seen.has(id))continue;seen.add(id);result.push(original.get(id));const next=[...near.get(id)].filter(x=>!seen.has(x));next.sort((a,b)=>(near.get(b).size-near.get(a).size)*(reverse?-1:1)||a.localeCompare(b));todo.push(...next);}}return result;};

    function candidate(order,c,vertical) {
      const r=Math.ceil(order.length/c), col=Array(c).fill(0), height=Array(r).fill(0);
      const slots=order.map((n,i)=>({n,col:vertical?Math.floor(i/r):i%c,row:vertical?i%r:Math.floor(i/c)}));
      const xCounts=Array(c+1).fill(0), yCounts=Array(r+1).fill(0);
      for(const slot of slots){const i=incidence.get(slot.n.id); col[slot.col]=Math.max(col[slot.col],slot.n.width);height[slot.row]=Math.max(height[slot.row],slot.n.height);xCounts[slot.col]+=i.left;xCounts[slot.col+1]+=i.right;}
      const gx=xCounts.map(k=>Math.max(X_GAP,2*(DX+4)+4*(k+1)));
      if(gx.some(n=>n>200))return null;
      const xs=[gx[0]+PAD], ys=[Y_GAP+PAD];
      for(let i=1;i<c;i++)xs.push(xs[i-1]+col[i-1]+gx[i]);
      for(let i=1;i<r;i++)ys.push(ys[i-1]+height[i-1]+Y_GAP);
      const laid=slots.map(({n,col:i,row:j})=>({...n,col:i,row:j,x:xs[i]+Math.floor((col[i]-n.width)/2),y:ys[j]+Math.floor((height[j]-n.height)/2)}));
      const cells=new Map(laid.map(n=>[n.id,n]));
      const startsX=xs.map((x,i)=>x-gx[i]);startsX.push(xs[c-1]+col[c-1]);
      const startsY=ys.map(y=>y-Y_GAP);startsY.push(ys[r-1]+height[r-1]);
      const end=(e,k)=>{const n=cells.get(e[k].cell),p=n.ports[e[k].port],side=p.x===0?-1:1;return {id:e.id,n,side,gutter:n.col+(side>0?1:0),x:n.x+p.x,y:n.y+p.y};};
      const paths=edges.map(e=>({id:e.id,s:end(e,'source'),t:end(e,'target')}));
      const endGroups=Array.from({length:c+1},()=>[]);
      for(const p of paths){endGroups[p.s.gutter].push(p.s);endGroups[p.t.gutter].push(p.t);}
      for(let i=0;i<endGroups.length;i++){
        const group=endGroups[i].sort((a,b)=>a.y-b.y||a.side-b.side||a.id.localeCompare(b.id));
        const used=[];
        for(let j=0;j<group.length;j++){
          const e=group[j];e.lane=startsX[i]+DX+4+(gx[i]-2*(DX+4))*(j+1)/(group.length+1);
          const min=e.n.y+1,max=e.n.y+e.n.height-1;
          const y0=Math.min(max,Math.max(min,e.y));
          const offsets=[0];for(let k=1;k<=24;k++){offsets.push(k*2,-k*2);}
          const y=offsets.map(v=>y0+v).find(v=>v>=min&&v<=max&&used.every(u=>Math.abs(u-v)>=1.99));
          if(y===undefined)return null; e.fanY=y;used.push(y);
        }
      }
      for(const p of paths){
        control.checkpoint('candidates', candidateProgress);
        let best=null,bestCost=Infinity;
        for(let j=0;j<=r;j++){
          const mid=startsY[j]+Y_GAP/2;
          const cost=Math.abs(p.s.fanY-mid)+Math.abs(p.t.fanY-mid)+yCounts[j]*12;
          if(cost<bestCost){best=j;bestCost=cost;}
        }
        if(p.s.gutter!==p.t.gutter) {p.track=best;yCounts[best]++;}
      }
      const queue=Array(r+1).fill(0);
      function route(p,mid){
        const {s,t}=p;
        const pts=[point(s.x,s.y),point(s.x+s.side*DX,s.fanY),point(s.lane,s.fanY),point(s.lane,mid),point(t.lane,mid),point(t.lane,t.fanY),point(t.x+t.side*DX,t.fanY),point(t.x,t.y)];
        for(let j=pts.length-2;j>0;j--){
          const u=delta(pts[j],pts[j-1]),v=delta(pts[j+1],pts[j]);
          if(equal(pts[j],pts[j-1])||equal(pts[j],pts[j+1])||Math.abs(cross(u,v))<EPS&&u.x*v.x+u.y*v.y>=0)pts.splice(j,1);
        }
        return {id:p.id,points:pts};
      }
      const routes=paths.map(p=>route(p,p.track===undefined?(p.s.fanY+p.t.fanY)/2:startsY[p.track]+Y_GAP*(++queue[p.track])/(yCounts[p.track]+1)));
      control.checkpoint('candidates', candidateProgress);
      const metrics=measureSkeleton(routes,laid,control);
      if(metrics.overlaps||metrics.through)return null;
      metrics.width=Math.max(...laid.map(n=>n.x+n.width))-Math.min(...laid.map(n=>n.x));
      metrics.height=Math.max(...laid.map(n=>n.y+n.height))-Math.min(...laid.map(n=>n.y));
      metrics.minGap=r>1?Math.min(Y_GAP,...gx.slice(1,c)):c>1?Math.min(...gx.slice(1,c)):0;
      metrics.maxLaneGap=Math.max(...gx,Y_GAP);
      const blanks=r*c-order.length;
      const score=metrics.crossings*360+metrics.length+blanks*450+Math.abs(Math.log(metrics.width/metrics.height/1.23))*3500+Math.sqrt(metrics.width*metrics.height)*2;
      return {nodes:laid,routes,metrics,score};
    }

    const preferred=Math.max(1,Math.round(Math.sqrt(nodes.length*1.08)));
    const options=new Set([Math.max(1,preferred-1),preferred,Math.min(nodes.length,preferred+1)]);
    const orders=[byCurrent,byColumn,visit(byDegree,false),visit(byDegree,true),visit(byCurrent,false),visit(byColumn,true)];
    let best=null;
    let candidateIdx = 0, candidateProgress = 0;
    const totalCandidates = options.size * orders.length * 2;
    for(const c of options) for(const order of orders) for(const mode of [false,true]){
      candidateProgress = candidateIdx++ / Math.max(1, totalCandidates);
      control.checkpoint('candidates', candidateProgress);
      if(c<1||c>nodes.length || (mode&&Math.ceil(nodes.length/Math.ceil(nodes.length/c))!==c))continue;
      const plan=candidate(order,c,mode);if(plan&&(!best||plan.score<best.score))best=plan;
    }
    if(!best)throw Error('未找到紧凑且不重合的走线，已保留原布局');
    if(nodes.length<=60 && edges.length<=100){
      const columns=1+Math.max(...best.nodes.map(n=>n.col));
      let order=[...best.nodes].sort((a,b)=>a.row-b.row||a.col-b.col).map(n=>original.get(n.id));
      const base=candidate(order,columns,false);
      if(base&&base.score<best.score)best=base;
      for(let pass=0;pass<2;pass++){
        let improved=false;
        for(let i=0;i<order.length;i++) {
        control.checkpoint('local-search', (pass + i / Math.max(1, order.length)) / 2);
        for(const j of [i+1,i+columns]){
          if(j>=order.length)continue;
          const trial=[...order]; [trial[i],trial[j]]=[trial[j],trial[i]];
          const next=candidate(trial,columns,false);
          if(next&&next.score<best.score){best=next;order=trial;improved=true;}
        }
      }
        if(!improved)break;
      }
    }
    const rows=[...new Set(best.nodes.map(n=>n.row))].map(i=>best.nodes.filter(n=>n.row===i));
    const usedY=new Set();
    for(const r of best.routes)for(let i=1;i<r.points.length;i++){
      if(Math.abs(r.points[i].y-r.points[i-1].y)<EPS)usedY.add(r.points[i].y.toFixed(6));
    }
    const tracks=[];
    for(let i=0;i<=rows.length;i++){
      const top=i?Math.max(...rows[i-1].map(n=>n.y+n.height)):Math.min(...rows[0].map(n=>n.y))-Y_GAP;
      for(let j=1;j<=9;j++)tracks.push(top+Y_GAP*j/10);
    }
    let trackIdx = 0;
    for(const r of best.routes){
      if(best.routes.length>100)break;
      control.checkpoint('tracks', Math.min(1, trackIdx++ / 100));
      if(r.points.length<5)continue;
      const track=r.points.findIndex((p,i,a)=>i>=2&&i<=a.length-4&&Math.abs(p.y-a[i+1].y)<EPS&&
        Math.abs(a[i-1].x-p.x)<EPS&&Math.abs(a[i+2].x-a[i+1].x)<EPS&&
        tracks.some(v=>Math.abs(v-p.y)<Y_GAP));
      if(track<0)continue;
      const a=r.points[track];
      const others=best.routes.filter(x=>x!==r);
      let metric=measureSkeleton([r,...others],best.nodes,control);
      for(const y of tracks){
        control.checkpoint('tracks', Math.min(1, trackIdx / 100));
        if(usedY.has(y.toFixed(6)) || r.points.some(p=>Math.abs(p.y-y)<EPS))continue;
        const trial={id:r.id,points:r.points.map((p,i)=>i===track||i===track+1?point(p.x,y):p)};
        if(trial.points.some((p,i)=>i&&equal(p,trial.points[i-1])))continue;
        const m=measureSkeleton([trial,...others],best.nodes,control);
        if(m.overlaps||m.through||m.crossings*240+m.length>=metric.crossings*240+metric.length)continue;
        r.points=trial.points;metric=m;usedY.add(y.toFixed(6));
      }
      usedY.delete(a.y.toFixed(6));
      usedY.add(r.points[track].y.toFixed(6));
    }

    // Build smooth curves and validate the exact polyline that will be rendered.
    const legacy=best.routes;
    const buildWith=(base,R)=>base.map(r=>{
      if (r.direct) return {...r, curves:[], path:'', polyline:r.polyline};
      const g=buildGeometry(r.points,R);
      return {...r, curves:g.curves, path:g.path, polyline:g.polyline};
    });
    const radii=[CURVE_RADIUS,24,16,8,0];
    let applied=null;
    if (best.nodes.length<=60 && edges.length<=100) {
      try {
        const disabled=new Set();
        for (let round=0; round<10 && !applied; round++) {
          control.checkpoint('curves', (round / 10) * 0.5);
          const base=hybridRoutes(best.nodes, edges, true, disabled, control);
          for (const R of radii) {
            control.checkpoint('curves', (round / 10 + R / 50) * 0.5);
            const built=buildWith(base,R);
            const m=measure(built,best.nodes,control);
            if (!m.overlaps && !m.through) { applied={routes:built,metrics:m,radius:R,hybrid:true}; break; }
          }
          if (applied) break;
          const directs=base.filter(r=>r.direct).map(r=>r.id).filter(id=>!disabled.has(id));
          if (!directs.length) break;
          let bestId=null, bestCost=Infinity;
          for (const id of directs) {
            control.checkpoint('curves', 0.5 + 0.4 * (round / 10));
            const trialDisabled=new Set(disabled); trialDisabled.add(id);
            const trial=hybridRoutes(best.nodes, edges, true, trialDisabled, control);
            const tm=measure(buildWith(trial,CURVE_RADIUS),best.nodes,control);
            const cost=tm.overlaps*10+tm.through;
            if (cost<bestCost) { bestCost=cost; bestId=id; }
          }
          if (bestId===null) break;
          disabled.add(bestId);
        }
      } catch (error) { applied=null; }
    }
    if (!applied) {
      for (const R of radii) {
        const built=buildWith(legacy,R);
        control.checkpoint('curves', 0.85);
        const m=measure(built,best.nodes,control);
        if (!m.overlaps && !m.through) { applied={routes:built,metrics:m,radius:R,hybrid:false}; break; }
      }
    }
    if (!applied) throw Error('未能生成不重合的曲线连线，已保留原布局');
    control.checkpoint('done', 1);
    best.routes=applied.routes;
    const base=best.metrics;
    Object.assign(base, applied.metrics);
    base.curveRadius=applied.radius;
    base.hybridDirect=applied.hybrid;
    base.score=base.crossings*360+base.length+Math.abs(Math.log(base.width/base.height/1.23))*3500+Math.sqrt(base.width*base.height)*2;
    best.score=base.score;
    return best;
  }

  return {arrange,measure,curvePath,sampleCurve,CURVE_RADIUS};
});
