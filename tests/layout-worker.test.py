#!/usr/bin/env python3
"""Real browser Blob Worker test for async layout with progress, budget and cancel."""
import json
import os
import shutil
import signal
import socket
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from cdp_client import CdpClient

ROOT = Path(__file__).resolve().parents[1]


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def main():
    chrome = shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')
    if not chrome:
        print('google-chrome/chromium not found, skipping layout-worker browser test')
        return 0

    port = free_port()
    with tempfile.TemporaryDirectory(prefix='pdmaas-worker-test-') as tmp:
        html = (
            '<!doctype html><html><head><meta charset="utf-8"></head><body>'
            f'<script>{(ROOT / "assets" / "layout-engine.js").read_text(encoding="utf-8").replace("</script>", "<\\/script>")}</script>'
            f'<script>{(ROOT / "assets" / "layout-button.js").read_text(encoding="utf-8").replace("</script>", "<\\/script>")}</script>'
            '</body></html>'
        )
        page = Path(tmp) / 'index.html'
        page.write_text(html, encoding='utf-8')
        engine_source = (ROOT / 'assets' / 'layout-engine.js').read_text(encoding='utf-8')
        proc = subprocess.Popen(
            [chrome, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
             f'--remote-debugging-port={port}', '--remote-allow-origins=*',
             f'--user-data-dir={Path(tmp) / "profile"}', page.as_uri()],
            stdout=open(Path(tmp) / 'chrome.log', 'w'), stderr=subprocess.STDOUT,
        )
        try:
            target = None
            for _ in range(80):
                try:
                    items = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json', timeout=2))
                    pages = [x for x in items if x.get('type') == 'page']
                    if pages:
                        target = pages[0]
                        break
                except Exception:
                    pass
                time.sleep(0.2)
            if not target:
                raise AssertionError('未找到 Chrome 调试页面')
            cdp = CdpClient(target['webSocketDebuggerUrl'], timeout=30)
            try:
                cdp.call('Runtime.enable')
                result = cdp.eval_async(build_test_script(engine_source), timeout=30)
            finally:
                cdp.close()
            assert 'error' not in result, result
            assert result['smallWorker']['ok'] and result['smallWorker']['nodes'] == 8, result
            assert result['smallWorker']['progressCount'] >= 1, result
            assert result['smallWorker']['mainTicks'] >= 2, result
            assert result['budgetWorker']['withinBudget'], result
            assert result['budgetWorker']['progressCount'] <= 15, result
            assert result['startAsync']['applied'] and result['startAsync']['batchCalls'] == 1, result
            assert result['cancel']['code'] == 'CANCELLED' and result['cancel']['batchCalls'] == 0, result
            assert result['progressUi']['exists'] and result['progressUi']['shownAfterDelay'] and result['progressUi']['hasCancel'] and result['progressUi']['buttonDisabled'], result['progressUi']
            assert result['cancelUi']['panelHidden'] and result['cancelUi']['buttonEnabled'] and '已取消' in result['cancelUi']['statusText'] and result['cancelUi']['statusVisible'], result['cancelUi']
            assert '已美化' in result['successUi']['statusText'] and result['successUi']['panelHiddenAfter'] and result['successUi']['batchCalls'] == 1, result['successUi']
            print('layout-worker tests passed')
        finally:
            proc.send_signal(signal.SIGTERM)
            time.sleep(0.5)
            try:
                proc.kill()
            except Exception:
                pass
    return 0


def build_test_script(engine_source):
    engine_json = json.dumps(engine_source)
    return r'''
(async function () {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const engineSource = ''' + engine_json + r''';
  const layoutBtn = window.PDMAASLayoutButton;

  function makeCase(n, m) {
    const cols = Math.max(4, Math.round(Math.sqrt(n) * 1.2));
    const nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, x: (i % cols) * 360, y: Math.floor(i / cols) * 300, width: 300, height: 260, ports: {} }));
    const edges = [], req = new Map(nodes.map(nd => [nd.id, { L: 0, R: 0 }]));
    function addEdge(si, ti) {
      const src = nodes[si], tgt = nodes[ti], goR = src.x <= tgt.x, ss = goR ? 'R' : 'L', ts = goR ? 'L' : 'R';
      const sp = `s${si}_${req.get(src.id)[ss]}_${ss}`, tp = `t${ti}_${req.get(tgt.id)[ts]}_${ts}`;
      req.get(src.id)[ss]++; req.get(tgt.id)[ts]++;
      src.ports[sp] = { x: ss === 'L' ? 0 : src.width, y: 1 }; tgt.ports[tp] = { x: ts === 'L' ? 0 : tgt.width, y: 1 };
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
      for (const list of [L, R]) list.forEach((k, idx) => { nd.ports[k].y = list.length <= 1 ? nd.height / 2 : Math.round((16 + (nd.height - 32) * idx / (list.length - 1)) * 100) / 100; });
    }
    return { nodes, edges };
  }

  function askWorker(worker, input, timeBudgetMs) {
    return new Promise((resolve, reject) => {
      let progressCount = 0;
      const timer = setTimeout(() => reject(new Error('worker reply timeout')), 15000);
      worker.onmessage = e => {
        const d = e.data || {};
        if (d.type === 'progress') { progressCount++; return; }
        clearTimeout(timer);
        resolve({ type: d.type, code: d.code, message: d.message, plan: d.plan, progressCount, elapsedMs: d.elapsedMs });
      };
      worker.onerror = e => { clearTimeout(timer); reject(new Error(e.message || 'worker error')); };
      worker.postMessage({ type: 'arrange', input, timeBudgetMs });
    });
  }

  const workerSource = layoutBtn.buildWorkerSource(engineSource);
  const blobUrl = URL.createObjectURL(new Blob([workerSource], { type: 'application/javascript' }));
  try {
    // A. Real Blob Worker async compute with main-thread responsiveness and progress
    const w1 = new Worker(blobUrl);
    let mainTicks = 0;
    const tickTimer = setInterval(() => { mainTicks++; }, 20);
    const r1 = await askWorker(w1, makeCase(8, 14), 3000);
    clearInterval(tickTimer);
    w1.terminate();
    const smallWorker = { ok: r1.type === 'result' && r1.plan && r1.plan.nodes.length === 8, nodes: r1.plan ? r1.plan.nodes.length : 0, progressCount: r1.progressCount, mainTicks };

    // B. Heavy case inside worker respects soft time budget and does not freeze UI
    const w2 = new Worker(blobUrl);
    let ticksDuring = 0;
    const t2 = setInterval(() => { ticksDuring++; }, 25);
    const t0 = performance.now();
    const r2 = await askWorker(w2, makeCase(40, 80), 180);
    const wallMs = performance.now() - t0;
    clearInterval(t2);
    w2.terminate();
    const budgetWorker = {
      wallMs: Math.round(wallMs), ticksDuring, progressCount: r2.progressCount, code: r2.code || null,
      withinBudget: wallMs < 1200 && (r2.type === 'result' || r2.code === 'BUDGET_EXCEEDED') && ticksDuring >= 2
    };

    // C. startAsyncBeautify end-to-end with workerFactory and cancel
    function makeFakeGraph(n, m) {
      m = m || (n - 1);
      const pos = new Map();
      for (let i = 0; i < n; i++) pos.set('n' + i, { x: (i % 3) * 300, y: Math.floor(i / 3) * 250 });
      let batchCalls = 0;
      const nodes = Array.from({ length: n }, (_, i) => {
        const id = 'n' + i;
        return {
          id, prop: k => k === 'cellType' ? 'physical-entity-node' : 0, getParent: () => null, getAngle: () => 0, isVisible: () => true,
          position(x, y) { if (x === undefined) return { ...pos.get(id) }; pos.set(id, { x, y }); },
          size: () => ({ width: 220, height: 180 }),
          hasPort: p => p === 'out1' || p === 'in1' || p === 'out2' || p === 'in2',
          getPort: p => ({ group: 'g', id: p }),
          getPortsPosition: () => ({ out1: { position: { x: 220, y: 40 } }, in1: { position: { x: 0, y: 40 } }, out2: { position: { x: 220, y: 80 } }, in2: { position: { x: 0, y: 80 } } })
        };
      });
      const edges = Array.from({ length: m }, (_, i) => {
        const si = i % Math.max(1, n - 1), ti = (si + 1 + (i % 3)) % n === si ? (si + 1) % n : (si + 1 + (i % 3)) % n;
        let src = { cell: 'n' + si, port: 'out1' }, tgt = { cell: 'n' + ti, port: 'in1' }, verts = [];
        return {
          id: 'e' + i, isVisible: () => true, getParent: () => null,
          getTerminal: k => ({ ...(k === 'source' ? src : tgt) }), getSource: () => ({ ...src }), getTarget: () => ({ ...tgt }),
          setRouter() {}, setConnector() {}, setSource: s => { src = { ...src, ...s }; }, setTarget: t => { tgt = { ...tgt, ...t }; },
          setVertices: v => { verts = v.slice(); }, getVertices: () => verts.slice()
        };
      });
      const byId = new Map([...nodes, ...edges].map(c => [c.id, c]));
      const graph = {
        getNodes: () => nodes, getEdges: () => edges, getCellById: id => byId.get(id), isEdit: true,
        getPlugin: k => k === 'history' ? { isEnabled: () => true } : null,
        batchUpdate: (label, fn) => { batchCalls++; fn(); }, zoomToFit() {}, on() {}, off() {}
      };
      return { graph, getBatchCalls: () => batchCalls };
    }

    const fg = makeFakeGraph(6);
    const j1 = layoutBtn.startAsyncBeautify(fg.graph, window.PDMAASLayout, {
      engineSource, timeBudgetMs: 2500, hardTimeoutMs: 5000,
      workerFactory: () => new Worker(blobUrl)
    });
    const j1Res = await j1.promise;
    const startAsync = { applied: j1Res.applied, discarded: j1Res.discarded, batchCalls: fg.getBatchCalls() };

    const fg2 = makeFakeGraph(8);
    const j2 = layoutBtn.startAsyncBeautify(fg2.graph, window.PDMAASLayout, {
      engineSource, timeBudgetMs: 4000, hardTimeoutMs: 8000,
      workerFactory: () => new Worker(blobUrl)
    });
    setTimeout(() => j2.cancel(), 30);
    let cancelErr = null;
    try { await j2.promise; } catch (e) { cancelErr = e; }
    const cancel = { code: cancelErr && cancelErr.code, batchCalls: fg2.getBatchCalls() };

    // D. Real toolbar button + bottom progress bar + cancel button UI
    function makeGraphFromCase(caseInput) {
      const pos = new Map(caseInput.nodes.map(n => [n.id, { x: n.x, y: n.y }]));
      let batchCalls = 0;
      const nodes = caseInput.nodes.map(cn => ({
        id: cn.id, prop: k => (k === 'cellType' ? 'physical-entity-node' : 0), getParent: () => null, getAngle: () => 0, isVisible: () => true,
        position(x, y) { if (x === undefined) return { ...pos.get(cn.id) }; pos.set(cn.id, { x, y }); },
        size: () => ({ width: cn.width, height: cn.height }),
        hasPort: p => Object.prototype.hasOwnProperty.call(cn.ports, p),
        getPort: p => ({ group: 'g', id: p }),
        getPortsPosition: () => { const out = {}; for (const k of Object.keys(cn.ports)) out[k] = { position: { x: cn.ports[k].x, y: cn.ports[k].y } }; return out; }
      }));
      const edges = caseInput.edges.map(ce => {
        let src = { cell: ce.source.cell, port: ce.source.port }, tgt = { cell: ce.target.cell, port: ce.target.port }, verts = [];
        return {
          id: ce.id, isVisible: () => true, getParent: () => null,
          getTerminal: k => ({ ...(k === 'source' ? src : tgt) }), getSource: () => ({ ...src }), getTarget: () => ({ ...tgt }),
          setRouter() {}, setConnector() {}, setSource: s => { src = { ...src, ...s }; }, setTarget: t => { tgt = { ...tgt, ...t }; },
          setVertices: v => { verts = v.slice(); }, getVertices: () => verts.slice()
        };
      });
      const byId = new Map([...nodes, ...edges].map(c => [c.id, c]));
      const graph = {
        getNodes: () => nodes, getEdges: () => edges, getCellById: id => byId.get(id), isEdit: true,
        getPlugin: k => (k === 'history' ? { isEnabled: () => true } : null),
        batchUpdate: (label, fn) => { batchCalls++; fn(); }, zoomToFit() {}, on() {}, off() {}
      };
      return { graph, getBatchCalls: () => batchCalls };
    }

    const rel = document.createElement('div');
    rel.className = 'pdmaas-desgin-container-model-relation';
    rel.style.cssText = 'position:relative;width:900px;height:500px;';
    const nativeTb = document.createElement('div');
    nativeTb.className = 'pdmaas-desgin-container-model-relation-relationtool';
    const slot = document.createElement('span');
    slot.className = 'pdmaas-desgin-container-model-relation-relationtool-item';
    slot.innerHTML = '<i class="icon-magic-stick"></i>';
    nativeTb.appendChild(slot);
    rel.appendChild(nativeTb);
    document.body.appendChild(rel);
    let uiGraph = makeGraphFromCase(makeCase(40, 80)).graph;
    nativeTb.__reactFiber$ui = { memoizedProps: { getGraph: () => uiGraph, autoLayout() {}, readonly: false }, return: null };
    layoutBtn.install(window.PDMAASLayout, { engineSource });
    await sleep(100);
    const beautyBtn = rel.querySelector('.pdmaas-beautify');
    if (!beautyBtn) throw new Error('beautify button not mounted');
    beautyBtn.click();
    await sleep(350);
    const progEl = rel.querySelector('.pdmaas-beautify-progress');
    const progressUi = {
      exists: !!progEl,
      shownAfterDelay: !!(progEl && !progEl.hidden),
      stageText: progEl && progEl.querySelector('.pdmaas-beautify-progress-stage') ? progEl.querySelector('.pdmaas-beautify-progress-stage').textContent : '',
      hasCancel: !!(progEl && progEl.querySelector('.pdmaas-beautify-progress-cancel')),
      buttonDisabled: beautyBtn.disabled
    };
    const cancelUiBtn = progEl && progEl.querySelector('.pdmaas-beautify-progress-cancel');
    if (cancelUiBtn) cancelUiBtn.click();
    await sleep(150);
    const statusEl = rel.querySelector('.pdmaas-beautify-status');
    const cancelUi = {
      panelHidden: !!(progEl && progEl.hidden),
      buttonEnabled: !beautyBtn.disabled,
      statusText: statusEl ? statusEl.textContent : '',
      statusVisible: statusEl ? !statusEl.hidden : false
    };

    // Small job success path via UI button -> single batchUpdate, status summary
    const smallGraph = makeGraphFromCase(makeCase(8, 10));
    uiGraph = smallGraph.graph;
    beautyBtn.click();
    const tWait = performance.now();
    while (beautyBtn.disabled && performance.now() - tWait < 5000) await sleep(50);
    const successUi = {
      statusText: statusEl ? statusEl.textContent : '',
      panelHiddenAfter: !!(progEl && progEl.hidden),
      batchCalls: smallGraph.getBatchCalls()
    };
    return { smallWorker, budgetWorker, startAsync, cancel, progressUi, cancelUi, successUi };
  } catch (err) {
    return { error: String(err && err.stack || err) };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
})()
'''


if __name__ == '__main__':
    raise SystemExit(main())
