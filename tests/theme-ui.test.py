#!/usr/bin/env python3
"""Headless Chrome regression tests for non-canvas UI chrome styled by theme.css."""
import html as html_lib
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

NATIVE_CSS = r'''
.pdmaas-desgin-components-tab-header{display:flex;flex-direction:row;align-items:center;background:#f6f7f8;height:32px}
.pdmaas-desgin-components-tab-header-list{overflow:hidden;display:flex;flex-direction:row;align-items:center;flex-grow:1;height:32px;margin-left:5px}
.pdmaas-desgin-components-tab-header-more{display:flex;flex-direction:row;align-items:center;justify-content:center;width:20px;height:20px;border:1px solid #dfe3eb;border-radius:2px;margin:3px;background:#fff;flex-shrink:0}
.pdmaas-desgin-components-tab-header-item{flex-shrink:0;max-width:250px;transition:width .3s;cursor:pointer;position:relative;display:inline-flex;align-items:center;justify-content:center;padding:3px 5px;height:calc(100% - 7px);margin-top:7px}
.pdmaas-desgin-components-tab-header-item>span{overflow:hidden;margin-right:16px}
.pdmaas-desgin-components-tab-header-item>span:after{content:"";position:absolute;top:0;right:0;width:60px;height:100%;background:linear-gradient(90deg,rgba(246,247,248,.3) 0,#f6f7f8)}
.pdmaas-desgin-components-tab-header-item+.pdmaas-desgin-components-tab-header-item{border-left:1px solid #dfe3eb}
.pdmaas-desgin-components-tab-header-item-close{position:absolute;right:0;top:-5px;font-size:16px;opacity:0}
.pdmaas-desgin-components-tab-header-item:hover .pdmaas-desgin-components-tab-header-item-close{opacity:1}
.pdmaas-desgin-components-tab-header-item-active{background:#fff;color:#0f40f5;border-radius:5px 5px 0 0}
.pdmaas-desgin-components-tab-header-item-active>span:after{background:linear-gradient(90deg,hsla(0,0%,100%,.3) 0,#fff)}
.pdmaas-desgin-components-simpletab-header{padding-bottom:5px;margin-bottom:5px;border-bottom:1px solid #dfe3eb}
.pdmaas-desgin-components-simpletab-header-item{display:inline-block;cursor:pointer;padding:5px 10px;margin-left:10px}
.pdmaas-desgin-components-simpletab-header-item-active{color:#0f40f5;border-bottom:2px solid #0f40f5}
.pdmaas-desgin-components-simpletab-header-item-normal{color:#9499a0;border-bottom:2px solid transparent}
.pdmaas-desgin-container-type-header{border-bottom:1px solid #dfe3eb;display:flex;flex-direction:row;justify-content:flex-end;position:relative}
.pdmaas-desgin-container-type-header-disable{color:#9499a0}
.pdmaas-desgin-container-type-header-active{color:#0f40f5;border-bottom:2px solid #0f40f5}
.pdmaas-desgin-components-table-body-header-filter-value{color:#0f40f5}
.pdmaas-desgin-components-message-container{position:fixed;background:transparent;pointer-events:none;top:60px;display:flex;flex-direction:column-reverse;justify-content:center;align-items:center;z-index:1000;width:100%}
.pdmaas-desgin-components-message-context{margin-top:5px}
.pdmaas-desgin-components-message{background:#fff;box-shadow:0 0 6px 2px #dfe3eb;border-radius:5px;border:1px solid #dfe3eb;pointer-events:auto;padding:5px 10px;display:flex;flex-direction:row;justify-content:center;align-items:center}
.pdmaas-desgin-components-message span+span{margin-left:6px;max-width:80vw;word-break:break-all}
.pdmaas-desgin-components-message-success{background:green}
.pdmaas-desgin-components-message-error,.pdmaas-desgin-components-message-success{display:flex;flex-direction:row;justify-content:center;align-items:center;padding:2px;width:18px;height:18px;border-radius:15px;color:#fff}
.pdmaas-desgin-components-message-close{cursor:pointer}
body{margin:0;background:#282828;color:#ebdbb2;font:12px sans-serif}
'''

BODY = r'''
<div id="toolbar" style="position:fixed;top:0;left:0;right:0;height:40px;background:#3c3836">toolbar</div>
<div class="pdmaas-desgin-components-tab-header">
  <div class="pdmaas-desgin-components-tab-header-list" id="tab-list">
    <span id="t-short" style="width:180px" class="pdmaas-desgin-components-tab-header-item"><span>SQL</span><i class="pdmaas-desgin-components-tab-header-item-close">x</i></span>
    <span id="t-active" style="width:180px" class="pdmaas-desgin-components-tab-header-item pdmaas-desgin-components-tab-header-item-active"><span>WWWWWWWWWW</span><i class="pdmaas-desgin-components-tab-header-item-close">x</i></span>
    <span id="t-long" style="width:180px" class="pdmaas-desgin-components-tab-header-item"><span>WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW</span><i class="pdmaas-desgin-components-tab-header-item-close">x</i></span>
  </div>
  <div id="tab-more" class="pdmaas-desgin-components-tab-header-more">v</div>
</div>

<div class="pdmaas-desgin-components-simpletab-header">
  <span id="st-normal" class="pdmaas-desgin-components-simpletab-header-item pdmaas-desgin-components-simpletab-header-item-normal">普通</span>
  <span id="st-active" class="pdmaas-desgin-components-simpletab-header-item pdmaas-desgin-components-simpletab-header-item-active">激活</span>
</div>
<div id="type-active" class="pdmaas-desgin-container-type-header-active">类型激活</div>
<div id="filter-value" class="pdmaas-desgin-components-table-body-header-filter-value">筛选</div>

<div id="msg-box" class="pdmaas-desgin-components-message-container">
  <div class="pdmaas-desgin-components-message-context">
    <div id="msg" class="pdmaas-desgin-components-message">
      <span class="pdmaas-desgin-components-message-success"></span>
      <span id="msg-text">成功删除了1个对象，这是一条用于验证底部状态栏消息省略号截断的超长提示文本内容，不应该顶破状态栏或者换行遮挡上方区域</span>
      <span class="pdmaas-desgin-components-message-close">x</span>
    </div>
  </div>
</div>
'''


def run_browser(css_text):
    chrome = shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')
    if not chrome:
        return None
    harness = r'''
<script>
(function () {
  const out = {};
  const cs = (id, pseudo) => getComputedStyle(document.getElementById(id), pseudo || null);
  const rect = id => document.getElementById(id).getBoundingClientRect();

  out.shortW = rect('t-short').width;
  out.activeW = rect('t-active').width;
  out.longW = rect('t-long').width;
  out.normalBg = cs('t-short').backgroundColor;
  out.activeBg = cs('t-active').backgroundColor;
  out.activeColor = cs('t-active').color;
  out.activeRadius = cs('t-active').borderRadius;
  out.activeShadow = cs('t-active').boxShadow;
  const spanStyle = getComputedStyle(document.querySelector('#t-long > span'));
  out.spanEllipsis = spanStyle.textOverflow;
  out.spanOverflow = spanStyle.overflow;
  out.spanMarginRight = spanStyle.marginRight;
  const afterStyle = getComputedStyle(document.querySelector('#t-long > span'), '::after');
  out.afterDisplay = afterStyle.display;
  out.afterContent = afterStyle.content;
  out.closeBg = getComputedStyle(document.querySelector('#t-active .pdmaas-desgin-components-tab-header-item-close')).backgroundColor;
  out.closeOpacity = getComputedStyle(document.querySelector('#t-active .pdmaas-desgin-components-tab-header-item-close')).opacity;
  out.closeZ = parseInt(getComputedStyle(document.querySelector('#t-active .pdmaas-desgin-components-tab-header-item-close')).zIndex, 10);
  let hoverRule = false;
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (rule.selectorText && rule.selectorText.includes('.pdmaas-desgin-components-tab-header-item:hover .pdmaas-desgin-components-tab-header-item-close') && rule.style.getPropertyValue('opacity') === '1') hoverRule = true;
    }
  }
  out.hoverRule = hoverRule;
  out.moreBg = cs('tab-more').backgroundColor;
  out.moreBorderW = cs('tab-more').borderTopWidth;

  out.stActiveColor = cs('st-active').color;
  out.stActiveBorderColor = cs('st-active').borderBottomColor;
  out.stActiveBorderW = cs('st-active').borderBottomWidth;
  out.stNormalBorderColor = cs('st-normal').borderBottomColor;
  out.typeActiveColor = cs('type-active').color;
  out.typeActiveBorderColor = cs('type-active').borderBottomColor;
  out.filterColor = cs('filter-value').color;

  const mr = rect('msg-box'), mrc = rect('msg');
  out.msgTop = mr.top;
  out.msgBottom = mr.bottom;
  out.msgH = mr.height;
  out.msgPosition = cs('msg-box').position;
  out.msgPointer = cs('msg-box').pointerEvents;
  out.msgBg = cs('msg').backgroundColor;
  out.msgColor = cs('msg').color;
  const mt = cs('msg-text');
  out.msgTextEllipsis = mt.textOverflow;
  out.msgTextWhiteSpace = mt.whiteSpace;
  out.innerH = window.innerHeight;
  out.msgFitsBar = mrc.top >= window.innerHeight - 30.5 && mrc.bottom <= window.innerHeight + 0.5 && mrc.height <= 26;
  out.msgTruncated = document.getElementById('msg-text').scrollWidth > document.getElementById('msg-text').clientWidth + 10;

  const pre = document.createElement('pre');
  pre.id = 'ui-test-out';
  pre.textContent = JSON.stringify(out);
  document.body.appendChild(pre);
})();
</script>
'''
    doc = f'<!doctype html><html><head><meta charset="utf-8"><style>{NATIVE_CSS}\n{css_text}</style></head><body>{BODY}{harness}</body></html>'
    with tempfile.TemporaryDirectory(prefix='pdmaas-theme-ui-') as tmp:
        page = Path(tmp) / 'ui.html'
        page.write_text(doc, encoding='utf-8')
        profile = str(Path(tmp) / 'profile')
        proc = subprocess.run(
            [chrome, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
             f'--user-data-dir={profile}', '--window-size=1100,800', '--virtual-time-budget=2000', '--dump-dom', page.as_uri()],
            capture_output=True, text=True, timeout=30,
        )
    m = re.search(r'<pre id="ui-test-out">(.*?)</pre>', proc.stdout, re.S)
    if not m:
        raise AssertionError('未找到浏览器测试输出: ' + proc.stderr[-800:])
    return json.loads(html_lib.unescape(m.group(1)))


def assert_ui(result):
    assert 85 <= result['shortW'] <= 91, result['shortW']
    assert 100 <= result['activeW'] <= 210 and result['activeW'] > result['shortW'] + 10, result['activeW']
    assert 238 <= result['longW'] <= 242, result['longW']
    assert result['normalBg'] == 'rgba(0, 0, 0, 0)', result
    assert result['activeBg'] == 'rgb(40, 40, 40)', result
    assert result['activeColor'] == 'rgb(235, 219, 178)', result
    assert result['activeRadius'] == '0px', result
    assert result['activeShadow'] == 'none', result
    assert result['spanEllipsis'] == 'ellipsis' and result['spanOverflow'] == 'hidden', result
    assert result['spanMarginRight'] == '0px', result
    assert result['afterDisplay'] == 'none' and result['afterContent'] in ('none', 'normal'), result
    assert result['closeBg'] == 'rgba(0, 0, 0, 0)' and result['closeOpacity'] == '0', result
    assert result['closeZ'] >= 3 and result['hoverRule'] is True, result
    assert result['moreBg'] == 'rgba(0, 0, 0, 0)' and result['moreBorderW'] == '0px', result

    assert result['stActiveColor'] == 'rgb(184, 187, 38)', result
    assert result['stActiveBorderColor'] == 'rgb(184, 187, 38)' and result['stActiveBorderW'] == '2px', result
    assert result['stNormalBorderColor'] == 'rgba(0, 0, 0, 0)', result
    assert result['typeActiveColor'] == 'rgb(184, 187, 38)' and result['typeActiveBorderColor'] == 'rgb(184, 187, 38)', result
    assert result['filterColor'] == 'rgb(184, 187, 38)', result

    assert result['msgPosition'] == 'fixed', result
    assert abs(result['msgTop'] - (result['msgBottom'] - 30)) < 1 and abs(result['msgBottom'] - result['innerH']) < 1.5, result
    assert result['msgPointer'] == 'none' and result['msgFitsBar'] is True, result
    assert result['msgBg'] == 'rgba(60, 56, 54, 0.95)' and result['msgColor'] == 'rgb(235, 219, 178)', result
    assert result['msgTextEllipsis'] == 'ellipsis' and result['msgTextWhiteSpace'] == 'nowrap', result
    assert result['msgTruncated'] is True, result


def main():
    result = run_browser((ROOT / 'assets' / 'theme.css').read_text(encoding='utf-8'))
    if result is None:
        print('google-chrome/chromium not found, skipping theme-ui browser test')
        return 0
    assert_ui(result)
    print('theme-ui tests passed')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
