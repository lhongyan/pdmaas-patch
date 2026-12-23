#!/usr/bin/env python3
"""Real Chrome Blob Worker + toolbar UI tests for the ELK-based beautify button."""
import json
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
        print('google-chrome/chromium not found, skipping ELK worker browser test')
        return 0

    port = free_port()
    with tempfile.TemporaryDirectory(prefix='pdmaas-elk-test-') as tmp:
        html = (
            '<!doctype html><html><head><meta charset="utf-8"></head><body>'
            f'<script>{(ROOT / "assets" / "elk.bundled.js").read_text(encoding="utf-8").replace("</script>", "<\\/script>")}</script>'
            f'<script>{(ROOT / "assets" / "layout-engine.js").read_text(encoding="utf-8").replace("</script>", "<\\/script>")}</script>'
            f'<script>{(ROOT / "assets" / "layout-elk.js").read_text(encoding="utf-8").replace("</script>", "<\\/script>")}</script>'
            f'<script>{(ROOT / "assets" / "layout-button.js").read_text(encoding="utf-8").replace("</script>", "<\\/script>")}</script>'
            '</body></html>'
        )
        page = Path(tmp) / 'index.html'
        page.write_text(html, encoding='utf-8')
        elk_bundled = (ROOT / 'assets' / 'elk.bundled.js').read_text(encoding='utf-8')
        elk_engine_src = (ROOT / 'assets' / 'layout-elk.js').read_text(encoding='utf-8')
        v1_engine_src = (ROOT / 'assets' / 'layout-engine.js').read_text(encoding='utf-8')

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
            cdp = CdpClient(target['webSocketDebuggerUrl'], timeout=45)
            try:
                cdp.call('Runtime.enable')
                result = cdp.eval_async(build_test_script(elk_bundled, elk_engine_src, v1_engine_src), timeout=60)
            finally:
                cdp.close()
            assert 'error' not in result, result
            w = result['worker']
            assert w['ok'] and w['through'] == 0 and w['nodeOverlaps'] == 0 and w['mainTicks'] >= 1, w
            assert w['hasCurve'] and w['progressCount'] >= 1, w

            sa = result['startAsync']
            assert sa['applied'] and sa['batchCalls'] == 1 and sa['connectorName'] == 'pdmaasElkCurve', sa
            assert sa['connectorReturnsD'] and sa['portSwitched'] and sa['positionsChanged'], sa

            cancel = result['cancel']
            assert cancel['code'] == 'CANCELLED' and cancel['batchCalls'] == 0, cancel

            ui = result['ui']
            assert ui['bothMounted'] and ui['v1BeforeElk'], ui
            assert ui['elkDone'] and '已美化' in ui['elkStatus'] and ui['batchCalls'] == 1, ui
            assert ui['elkConnectorName'] == 'pdmaasElkCurve' and ui['panelHiddenAfter'], ui
            assert ui['v1AfterElkDone'] and '已美化' in ui['v1Status'], ui
            assert ui['v1ConnectorNormal'] is True, ui
            print('layout-elk-worker tests passed')
        finally:
            proc.send_signal(signal.SIGTERM)
            time.sleep(0.5)
            try:
                proc.kill()
            except Exception:
                pass
    return 0


def build_test_script(elk_bundled, elk_engine_src, v1_engine_src):
    return r'''
(async function () {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const layoutBtn = window.PDMAASLayoutButton;
  const elkEngine = window.PDMAASLayoutElk;
  elkEngine.ELK = window.ELK;
  const elkBundled = ''' + json.dumps(elk_bundled) + r''';
  const elkEngineSrc = ''' + json.dumps(elk_engine_src) + r''';
  const v1EngineSrc = ''' + json.dumps(v1_engine_src) + r''';

  function makeCase(n, m) {
    const cols = Math.max(3, Math.round(Math.sqrt(n)));
    const nodes = [];
    for (let i = 0; i < n; i++) {
      const rows = 8 + (i % 10);
      const width = 360, height = 42 + 26 * rows;
      const ports = {};
      for (let r = 0; r < rows; r++) {
        ports['f' + r + '_in'] = { x: 0, y: 53 + 26 * r };
        ports['f' + r + '_out'] = { x: width, y: 53 + 26 * r };
      }
      nodes.push({ id: 'n' + i, x: (i % cols) * 600, y: Math.floor(i / cols) * 480, width, height, ports });
    }
    const edges = [], used = new Array(n).fill(0);
    function add(si, ti) {
      const sr = (used[si]++) % nodes[si].height && Math.min(used[si] - 1, 6);
      const tr = edges.length % 6;
      edges.push({ id: 'e' + edges.length, source: { cell: nodes[si].id, port: 'f' + sr + '_out' }, target: { cell: nodes[ti].id, port: 'f' + tr + '_in' } });
    }
    for (let i = 1; i < n; i++) add(Math.floor((i - 1) / 2), i);
    while (edges.length < m) {
      const si = (edges.length * 37 + 11) % n, ti = (edges.length * 53 + 7) % n;
      add(si, si === ti ? (ti + 1) % n : ti);
    }
    return { nodes, edges };
  }

  class FakeGraph {
    static registerConnector(name, fn) { FakeGraph.registry[name] = fn; }
    constructor(caseInput) {
      FakeGraph.registry = FakeGraph.registry || {};
      this.registry = FakeGraph.registry;
      const pos = new Map(caseInput.nodes.map(n => [n.id, { x: n.x, y: n.y }]));
      this.batchCalls = 0;
      const self = this;
      this.nodes = caseInput.nodes.map(cn => ({
        id: cn.id, prop: k => (k === 'cellType' ? 'physical-entity-node' : 0), getParent: () => null, getAngle: () => 0, isVisible: () => true,
        position(x, y) { if (x === undefined) return { ...pos.get(cn.id) }; pos.set(cn.id, { x, y }); },
        size: () => ({ width: cn.width, height: cn.height }),
        hasPort: p => Object.prototype.hasOwnProperty.call(cn.ports, p),
        getPort: p => ({ group: 'g', id: p }),
        getPortsPosition: () => { const out = {}; for (const k of Object.keys(cn.ports)) out[k] = { position: { x: cn.ports[k].x, y: cn.ports[k].y } }; return out; }
      }));
      this.edges = caseInput.edges.map(ce => {
        let src = { cell: ce.source.cell, port: ce.source.port }, tgt = { cell: ce.target.cell, port: ce.target.port };
        let verts = [], conn = { name: 'normal' }, router = 'normal';
        return {
          id: ce.id, isVisible: () => true, getParent: () => null,
          getTerminal: k => ({ ...(k === 'source' ? src : tgt) }), getSource: () => ({ ...src }), getTarget: () => ({ ...tgt }),
          setRouter(r) { router = r; }, setConnector(name, args) { conn = { name, args }; }, getConnector: () => ({ ...conn }),
          setSource: s => { src = { ...src, ...s }; }, setTarget: t => { tgt = { ...tgt, ...t }; },
          setVertices: v => { verts = v.slice(); }, getVertices: () => verts.slice()
        };
      });
      const byId = new Map([...this.nodes, ...this.edges].map(c => [c.id, c]));
      this.getNodes = () => this.nodes; this.getEdges = () => this.edges; this.getCellById = id => byId.get(id);
      this.isEdit = true; this.getPlugin = k => (k === 'history' ? { isEnabled: () => true } : null);
      this.batchUpdate = (label, fn) => { self.batchCalls++; fn(); };
      this.zoomToFit = () => {}; this.on = () => {}; this.off = () => {};
    }
  }

  // A. Blob Worker with ELK prelude on file:// origin + main thread responsiveness
  const wsrc = layoutBtn.buildWorkerSource(elkEngineSrc, 'PDMAASLayoutElk', elkBundled);
  const blobUrl = URL.createObjectURL(new Blob([wsrc], { type: 'application/javascript' }));
  let workerRes;
  try {
    const w = new Worker(blobUrl);
    let mainTicks = 0, progressCount = 0;
    const timer = setInterval(() => { mainTicks++; }, 20);
    const res = await new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(new Error('worker timeout')), 15000);
      w.onmessage = e => {
        const d = e.data || {};
        if (d.type === 'progress') { progressCount++; return; }
        clearTimeout(to); resolve(d);
      };
      w.onerror = e => { clearTimeout(to); reject(new Error(e.message || 'worker error')); };
      w.postMessage({ type: 'arrange', input: makeCase(36, 70), timeBudgetMs: 3000 });
    });
    clearInterval(timer); w.terminate();
    workerRes = {
      ok: !!(res.plan && res.plan.engine === 'elk' && res.plan.nodes.length === 36 && res.plan.routes.length === 70),
      through: res.plan ? res.plan.metrics.through : -1,
      nodeOverlaps: res.plan ? res.plan.metrics.nodeOverlaps : -1,
      hasCurve: !!(res.plan && res.plan.routes.every(r => typeof r.path === 'string' && r.path.startsWith('M')) && res.plan.routes.some(r => r.path.includes('C'))),
      mainTicks, progressCount
    };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }

  // B. startAsyncBeautify with real Blob Worker (default creation via engineFile? Node fs unavailable on file:// page -> supply engineSource + preludeSource)
  const fg = new FakeGraph(makeCase(28, 52));
  const origToken = layoutBtn.canvasToken(fg);
  const j1 = layoutBtn.startAsyncBeautify(fg, elkEngine, {
    engineSource: elkEngineSrc, preludeSource: elkBundled, globalName: 'PDMAASLayoutElk', timeBudgetMs: 4000, hardTimeoutMs: 12000
  });
  const r1 = await j1.promise;
  const e0 = fg.edges[0];
  const conn0 = e0.getConnector();
  const connFn = FakeGraph.registry['pdmaasElkCurve'];
  const renderedD = connFn ? connFn({x:0,y:0}, {x:10,y:10}, [], conn0.args, { cell: e0 }) : '';
  const startAsync = {
    applied: r1.applied && r1.discarded === false,
    batchCalls: fg.batchCalls,
    connectorName: conn0.name,
    connectorReturnsD: renderedD === e0Path(fg, 0) && renderedD.startsWith('M'),
    portSwitched: fg.edges.every(e => e.getSource().port.endsWith('_out') && e.getTarget().port.endsWith('_in')),
    positionsChanged: layoutBtn.canvasToken(fg) !== origToken
  };
  function e0Path(g, idx) { return g.edges[idx].getConnector().args.d; }

  // Cancel via startAsyncBeautify job.cancel()
  const fgCancel = new FakeGraph(makeCase(50, 100));
  const jc = layoutBtn.startAsyncBeautify(fgCancel, elkEngine, {
    engineSource: elkEngineSrc, preludeSource: elkBundled, globalName: 'PDMAASLayoutElk', timeBudgetMs: 4000, hardTimeoutMs: 12000
  });
  await sleep(5);
  jc.cancel();
  let cancelCode = null;
  try { await jc.promise; } catch (e) { cancelCode = e && e.code; }
  const cancel = { code: cancelCode, batchCalls: fgCancel.batchCalls };

  // C. Toolbar UI: V1 + ELK buttons coexist, ELK click writes curve connectors, V1 still works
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
  let uiGraph = new FakeGraph(makeCase(26, 48));
  nativeTb.__reactFiber$ui = { memoizedProps: { getGraph: () => uiGraph, autoLayout() {}, readonly: false }, return: null };
  layoutBtn.install(window.PDMAASLayout, { engineSource: v1EngineSrc, elkEngine, elkEngineSource: elkEngineSrc, elkBundledSource: elkBundled });
  await sleep(120);

  const bar = rel.querySelector('.pdmaas-custom-toolbar');
  const v1Btn = bar && bar.querySelector('.pdmaas-beautify:not(.pdmaas-elk-btn)');
  const elkBtn = bar && bar.querySelector('.pdmaas-elk-btn');
  const bothMounted = !!(v1Btn && elkBtn);
  const v1BeforeElk = !!(bothMounted && (v1Btn.compareDocumentPosition(elkBtn) & Node.DOCUMENT_POSITION_FOLLOWING));

  elkBtn.click();
  const immediatelyDisabled = elkBtn.disabled;
  const tElk = performance.now();
  while (elkBtn.disabled && performance.now() - tElk < 15000) await sleep(60);
  await sleep(120);
  const prog = rel.querySelector('.pdmaas-beautify-progress');
  const statusEl = elkBtn.parentNode.querySelector('.pdmaas-elk-status');
  const ui = {
    bothMounted, v1BeforeElk,
    immediatelyDisabled,
    elkDone: !elkBtn.disabled,
    elkStatus: statusEl ? statusEl.textContent : '',
    batchCalls: uiGraph.batchCalls,
    elkConnectorName: uiGraph.edges[0].getConnector().name,
    panelHiddenAfter: !!(prog && prog.hidden)
  };

  const v1Graph = new FakeGraph(makeCase(8, 10));
  uiGraph = v1Graph;
  v1Btn.click();
  const tV1 = performance.now();
  while (v1Btn.disabled && performance.now() - tV1 < 8000) await sleep(50);
  await sleep(100);
  const v1StatusEl = v1Btn.parentNode.querySelector('.pdmaas-beautify-status');
  ui.v1AfterElkDone = !v1Btn.disabled;
  ui.v1Status = v1StatusEl ? v1StatusEl.textContent : '';
  ui.v1ConnectorNormal = v1Graph.edges.every(e => e.getConnector().name === 'normal');
  void immediatelyDisabled;
  return { worker: workerRes, startAsync, cancel, ui };
})().catch(err => ({ error: String(err && err.stack || err) }))
'''


if __name__ == '__main__':
    raise SystemExit(main())
