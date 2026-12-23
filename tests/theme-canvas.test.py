#!/usr/bin/env python3
"""Deterministic canvas highlight/theme regression test using headless Chrome."""
import html as html_lib
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    chrome = shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')
    if not chrome:
        print('google-chrome/chromium not found, skipping theme-canvas browser test')
        return 0

    css = (ROOT / 'assets' / 'theme.css').read_text(encoding='utf-8')
    js = (ROOT / 'assets' / 'theme.js').read_text(encoding='utf-8').replace('</script>', '<\\/script>')
    harness = r'''
<script>
(async function runTests() {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const groot = document.getElementById('groot'), tb = document.getElementById('tb');
  const models = {}, doms = new Map();
  function mkRow(parent, y, label) {
    const row = document.createElement('div');
    for (let i = 0; i < 6; i++) {
      const s = document.createElement('span'); s.className = 'physical-entity-node-text'; s.textContent = i === 1 ? label : 'x';
      row.appendChild(s);
    }
    row.getBoundingClientRect = () => ({ left: 0, top: y, width: 100, height: 20 });
    parent.appendChild(row); return row;
  }
  function mkPort(parent, key, y) {
    const pg = document.createElementNS('http://www.w3.org/2000/svg', 'g'); pg.setAttribute('class', 'x6-port');
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('class', 'x6-port-body'); rect.setAttribute('port', key);
    rect.getBoundingClientRect = () => ({ left: 0, top: y - 3, width: 6, height: 6 });
    pg.appendChild(rect); parent.appendChild(pg);
  }
  function mkNode(id, rowsSpec, portsSpec) {
    const m = { id, isNode: () => true };
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'g'); el.setAttribute('class', 'x6-cell x6-node');
    const fo = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); el.appendChild(fo);
    const wrap = document.createElement('div'); fo.appendChild(wrap);
    rowsSpec.forEach(([y, l]) => mkRow(wrap, y, l));
    portsSpec.forEach(([k, y]) => mkPort(el, k, y));
    groot.appendChild(el); models[id] = m; doms.set(id, el);
  }
  mkNode('n1', [[50, 'a1'], [80, 'a2'], [110, 'a3']], [['f1_out', 50], ['f2_out', 80]]);
  mkNode('n2', [[200, 'b1'], [230, 'b2']], [['f3_in', 200], ['more_in', 235]]);
  mkNode('n3', [[300, 'c1']], [['f4_in', 300]]);
  function mkEdge(id, sc, sp, tc, tp) {
    const m = { id, getSource: () => ({ cell: sc, port: sp }), getTarget: () => ({ cell: tc, port: tp }) };
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'g'); el.setAttribute('class', 'x6-cell x6-edge');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M0 0 C20 20, 40 20, 60 0'); path.setAttribute('stroke', '#458588');
    el.appendChild(path); groot.appendChild(el); doms.set(id, el); return m;
  }
  const e1 = mkEdge('e1', 'n1', 'f1_out', 'n2', 'f3_in'), e2 = mkEdge('e2', 'n1', 'f2_out', 'n3', 'f4_in'), e3 = mkEdge('e3', 'n2', 'more_in', 'n3', 'f4_in');
  const title = document.createElement('div'); title.className = 'physical-entity-node-text';
  title.setAttribute('style', 'background-color: rgb(159, 193, 255);'); document.body.appendChild(title);
  let sel = [models.n1];
  const allNodes = [models.n1, models.n2, models.n3], allEdges = [e1, e2, e3];
  const g = { container: groot, getNodes: () => allNodes, getEdges: () => allEdges, getSelectedCells: () => sel,
    getCellView: x => ({ container: doms.get(x.id) }), translate: () => ({ tx: 0, ty: 0 }), scale: () => ({ sx: 1, sy: 1 }) };
  tb.__reactFiber$perf = { memoizedProps: { getGraph: () => g, autoLayout() {} }, return: null };
  // theme.js already ran at page load before our harness; trigger initial forced refresh via flow event below.
  const pre = document.createElement('pre'); pre.id = 'test-out'; document.body.appendChild(pre);
  let lenCalls = 0, ptCalls = 0;
  const origL = SVGGeometryElement.prototype.getTotalLength, origP = SVGGeometryElement.prototype.getPointAtLength;
  SVGGeometryElement.prototype.getTotalLength = function () { lenCalls++; return origL.call(this); };
  SVGGeometryElement.prototype.getPointAtLength = function (x) { ptCalls++; return origP.call(this, x); };

  localStorage.removeItem('pdmaas-flow-enabled'); document.documentElement.classList.remove('g-er-flow-off');
  window.dispatchEvent(new CustomEvent('pdmaas-flow-change'));
  await sleep(180);
  const afterSelect = {
    linkedEdges: document.querySelectorAll('g.x6-edge.g-er-linked-edge').length,
    rows: [...document.querySelectorAll('.g-er-linked-field')].map(r => r.children[1].textContent).sort(),
    overlays: document.querySelectorAll('path.g-er-flow-overlay').length, lenCalls, ptCalls
  };
  let rectCalls = 0; const origR = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () { rectCalls++; return origR.call(this); };
  document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true }));
  await sleep(160);
  const redundant = { rectCalls, lenCalls, ptCalls };
  Element.prototype.getBoundingClientRect = origR;

  localStorage.setItem('pdmaas-flow-enabled', '0'); window.dispatchEvent(new CustomEvent('pdmaas-flow-change'));
  await sleep(150);
  const flowOff = { overlays: document.querySelectorAll('path.g-er-flow-overlay').length, linkedEdges: document.querySelectorAll('g.x6-edge.g-er-linked-edge').length };
  localStorage.setItem('pdmaas-flow-enabled', '1'); window.dispatchEvent(new CustomEvent('pdmaas-flow-change'));
  await sleep(150);
  groot.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
  const dragNow = document.documentElement.classList.contains('g-er-dragging');
  await sleep(250);
  const wheelDone = { dragNow, dragAfter: document.documentElement.classList.contains('g-er-dragging') };

  sel = [models.n2]; window.dispatchEvent(new CustomEvent('pdmaas-flow-change')); await sleep(150);
  const n2Sel = { linkedEdges: document.querySelectorAll('g.x6-edge.g-er-linked-edge').length,
    rows: [...document.querySelectorAll('.g-er-linked-field')].map(r => r.children[1].textContent).sort() };
  sel = []; window.dispatchEvent(new CustomEvent('pdmaas-flow-change')); await sleep(150);
  const cleared = { linkedEdges: document.querySelectorAll('g.x6-edge.g-er-linked-edge').length,
    rows: document.querySelectorAll('.g-er-linked-field').length, overlays: document.querySelectorAll('path.g-er-flow-overlay').length };

  localStorage.removeItem('pdmaas-flow-enabled');
  pre.textContent = JSON.stringify({ afterSelect, redundant, flowOff, wheelDone, n2Sel, cleared,
    titleVar: title.style.getPropertyValue('--g-entity-title-color'), titleBg: title.style.backgroundColor });
})();
</script>
'''
    doc = f'<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body><div class="x6-graph" id="groot" style="width:800px;height:600px"></div><div class="pdmaas-desgin-container-model-relation-relationtool" id="tb" style="width:300px;height:40px"></div><script>{js}</script>{harness}</body></html>'

    with tempfile.TemporaryDirectory(prefix='pdmaas-theme-test-') as tmp:
        page = Path(tmp) / 'test.html'
        page.write_text(doc, encoding='utf-8')
        profile = str(Path(tmp) / 'profile')
        proc = subprocess.run(
            [chrome, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
             f'--user-data-dir={profile}', '--virtual-time-budget=4000', '--dump-dom', page.as_uri()],
            capture_output=True, text=True, timeout=30,
        )
    m = re.search(r'<pre id="test-out">(.*?)</pre>', proc.stdout, re.S)
    if not m:
        raise AssertionError('未找到浏览器测试输出: ' + proc.stderr[-800:])
    result = json.loads(html_lib.unescape(m.group(1)))

    assert result['afterSelect']['linkedEdges'] == 2, result
    assert result['afterSelect']['rows'] == ['a1', 'a2', 'b1', 'c1'], result
    assert result['afterSelect']['overlays'] == 2, result
    assert result['afterSelect']['lenCalls'] == 0 and result['afterSelect']['ptCalls'] == 0, result
    assert result['redundant']['rectCalls'] <= 2, result['redundant']
    assert result['flowOff']['overlays'] == 0 and result['flowOff']['linkedEdges'] == 2, result
    assert result['wheelDone'] == {'dragNow': True, 'dragAfter': False}, result
    assert result['n2Sel']['linkedEdges'] == 2 and result['n2Sel']['rows'] == ['a1', 'b1', 'b2', 'c1'], result
    assert result['cleared'] == {'linkedEdges': 0, 'rows': 0, 'overlays': 0}, result
    assert result['titleVar'] in ('black', 'white'), result
    print('theme-canvas tests passed')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
