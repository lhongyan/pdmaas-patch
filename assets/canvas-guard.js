(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PDMAASCanvasGuard = factory();
})(globalThis, function () {
  'use strict';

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

  function normalizeEdgeLabels(graph) {
    if (!graph || typeof graph.getEdges !== 'function') return 0;
    let edges = [];
    try { edges = graph.getEdges() || []; } catch (e) { return 0; }
    let changed = 0;
    for (const edge of edges) {
      if (!edge || (typeof edge.isEdge === 'function' && !edge.isEdge())) continue;
      let raw;
      try { raw = typeof edge.prop === 'function' ? edge.prop('labels') : edge.labels; } catch (e) { continue; }
      if (raw === undefined || raw === null || Array.isArray(raw)) continue;
      const arr = toLabelArray(raw);
      try {
        if (typeof edge.setLabels === 'function') edge.setLabels(arr, { ignore: true });
        else if (typeof edge.prop === 'function') edge.prop('labels', arr, { ignore: true });
        changed++;
      } catch (err) {
        try { if (typeof edge.prop === 'function') edge.prop('labels', arr, { ignore: true }); } catch (e2) {}
      }
    }
    return changed;
  }

  function nowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  }

  function warnJobError(err) {
    try { if (typeof console !== 'undefined' && console.warn) console.warn('[pdmaas-patch] skipped failed view render job:', err && (err.stack || err.message) || err); } catch (e) {}
  }

  function ensureSafeQueue(graph) {
    const sched = graph && graph.renderer && graph.renderer.schedule;
    const q = sched && sched.queue;
    if (!q || typeof q.queueFlush !== 'function') return false;
    let healed = false;

    if (!q.__pdmaasQueueGuardInstalled) {
      q.__pdmaasQueueGuardInstalled = true;
      const origFlushJobsSync = typeof q.flushJobsSync === 'function' ? q.flushJobsSync : null;

      q.flushJobs = function safeFlushJobs() {
        q.__pdmaasInFlush = true;
        q.isFlushPending = false;
        q.isFlushing = true;
        const start = typeof q.getCurrentTime === 'function' ? q.getCurrentTime() : nowMs();
        const budget = Number(q.frameInterval) > 0 ? Number(q.frameInterval) : 33;
        try {
          let job;
          while ((job = q.queue.shift())) {
            try { job.cb(); } catch (err) { warnJobError(err); }
            const t = typeof q.getCurrentTime === 'function' ? q.getCurrentTime() : nowMs();
            if (t - start >= budget) break;
          }
        } finally {
          q.isFlushing = false;
          q.__pdmaasInFlush = false;
          if (q.queue.length) {
            try { q.queueFlush(); } catch (e) { q.isFlushPending = false; }
          }
        }
      };

      if (origFlushJobsSync) {
        q.flushJobsSync = function safeFlushJobsSync() {
          q.__pdmaasInFlush = true;
          try { origFlushJobsSync.call(q); }
          finally { q.isFlushing = false; q.isFlushPending = false; q.__pdmaasInFlush = false; }
        };
      }
    }

    if (q.isFlushing && !q.__pdmaasInFlush) {
      q.isFlushing = false;
      q.isFlushPending = false;
      healed = true;
    }
    if (q.queue && q.queue.length && !q.isFlushing && !q.isFlushPending) {
      try { q.queueFlush(); } catch (e) {}
    }
    return healed;
  }

  function guardGraph(graph) {
    if (!graph) return false;
    const healed = ensureSafeQueue(graph);
    const fixed = normalizeEdgeLabels(graph);
    if (healed) {
      try {
        const sched = graph.renderer && graph.renderer.schedule;
        if (sched && typeof sched.flushWaitingViews === 'function') sched.flushWaitingViews();
        const q = sched && sched.queue;
        if (q && q.queue && q.queue.length && !q.isFlushPending) q.queueFlush();
      } catch (e) {}
    }
    return healed || fixed > 0;
  }

  function graphFromToolbar(tb) {
    if (!tb) return null;
    const key = Object.keys(tb).find(function (k) { return k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'); });
    for (let f = key && tb[key]; f; f = f.return) {
      const props = f.memoizedProps;
      if (!props || typeof props.getGraph !== 'function') continue;
      try {
        const g = props.getGraph();
        if (g && typeof g.getEdges === 'function') return g;
      } catch (e) {}
    }
    return null;
  }

  function findAllGraphs(doc) {
    const list = [], seen = new Set();
    const toolbars = (doc || document).querySelectorAll('.pdmaas-desgin-container-model-relation-relationtool');
    for (const tb of toolbars) {
      const g = graphFromToolbar(tb);
      if (g && !seen.has(g)) { seen.add(g); list.push(g); }
    }
    return list;
  }

  let installed = false, timer = null;
  function scanAndGuard() {
    if (typeof document === 'undefined') return;
    for (const g of findAllGraphs(document)) {
      try { guardGraph(g); } catch (e) {}
    }
  }

  function install() {
    if (installed || typeof document === 'undefined') return;
    installed = true;
    scanAndGuard();
    if (typeof MutationObserver === 'function' && document.body) {
      let pending = false;
      new MutationObserver(function () {
        if (pending) return;
        pending = true;
        setTimeout(function () { pending = false; scanAndGuard(); }, 250);
      }).observe(document.body, { childList: true, subtree: true });
    }
    timer = setInterval(scanAndGuard, 1500);
    if (timer && typeof timer.unref === 'function') timer.unref();
  }

  return {
    toLabelArray,
    normalizeEdgeLabels,
    ensureSafeQueue,
    guardGraph,
    findAllGraphs,
    scanAndGuard,
    install
  };
});
