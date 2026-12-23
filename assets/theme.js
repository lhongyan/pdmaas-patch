/* PDMaas-Pro Gruvbox 调色板重写
 * 遍历页面样式表，按属性类型把官方配色映射为 Gruvbox 配色。
 * 改颜色只需改下面的映射表，重启 app 生效。 */
(function () {
  'use strict';

  /* 任意属性都替换：品牌色 -> Gruvbox 对应色 */
  var MAP_ANY = {
    '#0f40f5': '#458588', /* 主按钮蓝 -> gruvbox 蓝 */
    '#386aff': '#83a598', /* 链接蓝 -> gruvbox aqua */
    '#ff7c1e': '#fe8019', /* 橙 -> gruvbox 橙 */
    '#ff4454': '#fb4934', /* 红 -> gruvbox 红 */
    '#fef3a4': '#504945', /* 浅黄高亮 -> bg2 */
    '#40a9ff': '#83a598',
    '#096dd9': '#458588',
    '#1890ff': '#458588',
    '#9fc1ff': '#458588'  /* 关系图实体表头浅蓝 -> gruvbox 蓝 */
  };
  /* 选中节点时关联节点的光晕（box-shadow #FEF3A4）保持亮黄，不要压成深灰 */
  var MAP_SHADOW = { '#fef3a4': '#fabd2f' };
  /* 仅 background 类属性：浅色底 -> 深色底 */
  var MAP_BG = {
    '#ffffff': '#282828', '#fff': '#282828',
    '#f1f2f3': '#3c3836', '#f6f7f8': '#3c3836',
    '#f5f5f5': '#3c3836', '#fafafa': '#32302f',
    '#ecf0ff': '#32302f', '#dde5ff': '#32302f',
    '#e6f7ff': '#32302f', '#f0f5ff': '#32302f'
  };
  /* 仅 color 属性：深色字 -> 浅色字 */
  var MAP_COLOR = {
    '#18191c': '#ebdbb2', '#000000': '#ebdbb2', '#000': '#ebdbb2',
    '#333333': '#ebdbb2', '#333': '#ebdbb2',
    '#61666d': '#d5c4a1', '#666666': '#d5c4a1', '#666': '#d5c4a1',
    '#9499a0': '#a89984', '#999999': '#a89984', '#999': '#a89984',
    '#bfbfbf': '#bdae93'
  };
  /* 仅 border 类属性：浅边框 -> bg2 */
  var MAP_BORDER = {
    '#dfe3eb': '#504945', '#c9ccd0': '#504945',
    '#e8e8e8': '#504945', '#d9d9d9': '#504945',
    '#f0f0f0': '#504945', '#e5e5e5': '#504945',
    '#b3b3b3': '#928374'  /* 分组虚线边框：深底上要看得见，用亮灰 */
  };

  /* hex -> [r,g,b] */
  function hex2rgb(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
  }

  /* 把四张映射表索引成 "r,g,b" -> [r,g,b]，因为 cssText/getPropertyValue
   * 序列化后 hex 统一变成 rgb()，必须按 rgb 匹配 */
  function buildRgbIndex(map) {
    var idx = {};
    Object.keys(map).forEach(function (k) { idx[hex2rgb(k).join(',')] = hex2rgb(map[k]); });
    Object.keys(MAP_ANY).forEach(function (k) {
      if (!idx[hex2rgb(k).join(',')]) idx[hex2rgb(k).join(',')] = hex2rgb(MAP_ANY[k]);
    });
    return idx;
  }

  /* 未命中映射表时的亮度兜底：
   * 近灰色的亮色背景 -> gruvbox 深色面板；近灰色的暗色文字 -> gruvbox 亮文字 */
  function fallbackColor(r, g, b, prop) {
    var spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (spread > 40) return null; /* 彩色不动，保持语义 */
    var lum = 0.299 * r + 0.587 * g + 0.114 * b;
    var isBg = /background|fill/.test(prop);
    var isText = /^color$|caret-color/.test(prop);
    var isShadow = /^(box-shadow|text-shadow|(?:-webkit-)?filter)$/.test(prop);
    if (isShadow) return lum > 200 ? [80, 73, 69] : null;
    var isBorder = /border|outline/.test(prop);
    if (isBorder && lum > 200) return [80, 73, 69];
    if (isBg || (!isText && lum > 225)) {
      if (lum > 245) return [40, 40, 40];
      if (lum > 235) return [50, 48, 47];
      if (lum > 225) return [60, 56, 54];
    }
    if ((isText || !isBg) && lum < 80) return [235, 219, 178];
    return null;
  }

  function replaceColor(value, map, prop) {
    if (!value || (value.indexOf('#') === -1 && value.indexOf('rgb') === -1)) return value;
    prop = prop || 'background';
    var isShadow = /shadow$/.test(prop);
    var rgbIdx = buildRgbIndex(map);
    /* 先匹配序列化后的 rgb()/rgba() */
    var out = value.replace(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)/g,
      function (whole, r, g, b, alpha) {
        var rep = null;
        if (isShadow) {
          var key = '#' + [r, g, b].map(function (n) { return (+n).toString(16).padStart(2, '0'); }).join('');
          if (MAP_SHADOW[key]) rep = hex2rgb(MAP_SHADOW[key]);
        }
        rep = rep || rgbIdx[r + ',' + g + ',' + b] || fallbackColor(+r, +g, +b, prop);
        if (!rep) return whole;
        return alpha === undefined
          ? 'rgb(' + rep.join(', ') + ')'
          : 'rgba(' + rep.join(', ') + ', ' + alpha + ')';
      });
    /* 再匹配 hex（内联样式等少数场景） */
    out = out.replace(/#[0-9a-fA-F]{3,6}\b/g, function (hex) {
      var lower = hex.toLowerCase();
      if (isShadow && MAP_SHADOW[lower]) return MAP_SHADOW[lower];
      if (map[lower] || MAP_ANY[lower]) return map[lower] || MAP_ANY[lower];
      var rgb = hex2rgb(lower);
      var rep = fallbackColor(rgb[0], rgb[1], rgb[2], prop);
      if (!rep) return hex;
      return '#' + rep.map(function (n) { return n.toString(16).padStart(2, '0'); }).join('');
    });
    return out;
  }

  function mapFor(prop) {
    if (/background|fill/.test(prop)) return MAP_BG;
    if (/border|outline|box-shadow/.test(prop)) return MAP_BORDER;
    if (/^color$|caret-color/.test(prop)) return MAP_COLOR;
    return MAP_ANY;
  }

  function rewriteStyle(style) {
    for (var i = 0; i < style.length; i++) {
      var prop = style[i];
      var val = style.getPropertyValue(prop);
      var mapped = replaceColor(val, mapFor(prop), prop);
      if (mapped !== val) {
        style.setProperty(prop, mapped, style.getPropertyPriority(prop));
      }
    }
  }

  function rewriteRules(rules) {
    if (!rules) return;
    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i];
      try {
        if (rule.style) rewriteStyle(rule.style);
        if (rule.cssRules) rewriteRules(rule.cssRules); /* media/supports 嵌套 */
      } catch (e) {}
    }
  }

  var processedSheets = new WeakSet();
  function rewriteSheet(sheet) {
    if (!sheet || processedSheets.has(sheet)) return;
    try {
      var rules = sheet.cssRules;
      if (!rules) return;
      rewriteRules(rules);
      processedSheets.add(sheet);
    } catch (e) {}
  }

  function rewriteAll() {
    for (var i = 0; i < document.styleSheets.length; i++) {
      rewriteSheet(document.styleSheets[i]);
    }
  }

  var entityTitleSelector = 'div.physical-entity-node-text[style*="background"]';
  var entityTitleObserver = new MutationObserver(function (mutations) {
    new Set(mutations.map(function (mutation) { return mutation.target; })).forEach(function (title) {
      var background = title.style.backgroundColor;
      var mapped = replaceColor(background, MAP_BG, 'background-color');
      if (mapped !== background) {
        title.style.setProperty('background-color', mapped, title.style.getPropertyPriority('background-color'));
      }
      updateEntityTitleColor(title);
    });
  });

  function updateEntityTitleColor(title) {
    if (!title.style.backgroundColor) return;
    var rgb = [0, 0, 0];
    var remaining = 1;
    for (var el = title; el && remaining > 0; el = el.parentElement) {
      var color = getComputedStyle(el).backgroundColor.match(/^rgba?\(([^)]+)\)$/);
      if (!color) continue;
      var channels = color[1].split(',').map(Number);
      var alpha = channels.length === 4 ? channels[3] : 1;
      for (var i = 0; i < 3; i++) rgb[i] += channels[i] * alpha * remaining;
      remaining *= 1 - alpha;
    }
    var luminance = rgb.reduce(function (sum, channel, i) {
      var s = (channel + 255 * remaining) / 255;
      var linear = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      return sum + linear * [0.2126, 0.7152, 0.0722][i];
    }, 0);
    var textColor = (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? 'black' : 'white';
    if (title.style.getPropertyValue('--g-entity-title-color') !== textColor) {
      title.style.setProperty('--g-entity-title-color', textColor);
    }
  }

  /* 内联样式补一刀（hex 和 rgb() 写法都要覆盖） */
  function collectInlineTargets(root, selector, includeSelf) {
    var list = [];
    if (!root) return list;
    if (includeSelf && root.nodeType === 1 && root.matches && root.matches(selector)) list.push(root);
    if (root.querySelectorAll) {
      var found = root.querySelectorAll(selector);
      for (var i = 0; i < found.length; i++) list.push(found[i]);
    }
    return list;
  }

  function rewriteInline(root, includeSelf) {
    var target = root || document;
    var els = collectInlineTargets(target, '[style*="#"], [style*="rgb"]', includeSelf);
    for (var i = 0; i < els.length; i++) {
      try { rewriteStyle(els[i].style); } catch (e) {}
    }
    collectInlineTargets(target, entityTitleSelector, includeSelf).forEach(function (title) {
      updateEntityTitleColor(title);
      entityTitleObserver.observe(title, { attributes: true, attributeFilter: ['style'] });
    });
    /* SVG 节点（关系图画布的实体框）：fill/stroke 属性 */
    var svgs = collectInlineTargets(target, '[fill*="#"], [stroke*="#"]', includeSelf);
    for (var j = 0; j < svgs.length; j++) {
      var el = svgs[j];
      ['fill', 'stroke'].forEach(function (attr) {
        var v = el.getAttribute(attr);
        if (v && v.indexOf('#') === 0) {
          var mapped = replaceColor(v, MAP_BG, attr === 'fill' ? 'fill' : 'stroke');
          if (mapped !== v) el.setAttribute(attr, mapped);
        }
      });
    }
    /* 分组容器标题：app 给的内联 color 是空的，继承到深色后标题在深背景上隐形，强制亮色 */
    var spans = collectInlineTargets(target, 'span[style*="background"]', includeSelf);
    for (var k = 0; k < spans.length; k++) {
      var sp = spans[k];
      if (sp.closest && sp.closest('.x6-graph') && !sp.style.color) {
        sp.style.color = '#ebdbb2';
      }
    }
  }


  /* 隐藏内置「夜间/白天」反相滤镜按钮（与本主题冲突） */
  function hideNightToggle() {
    var items = document.querySelectorAll('[class*="groupicon-item"]');
    for (var i = 0; i < items.length; i++) {
      var t = items[i].textContent.trim();
      if (t === '夜间' || t === '白天') items[i].style.display = 'none';
    }
  }

  /* 最近项目卡片操作按钮的提示文字 */
  function decorateRecentActions() {
    var items = document.querySelectorAll('.pdmaas-desgin-container-homeModel-right-recent-body-item:not(:first-child) > div:nth-child(7) .pdmaas-desgin-components-groupicon-item');
    for (var i = 0; i < items.length; i++) {
      var el = items[i];
      var icon = el.querySelector('i');
      if (!icon) continue;
      var title = '';
      if (icon.classList.contains('icon-oper-edit')) title = '编辑项目';
      else if (icon.classList.contains('icon-take-aim')) title = '打开文件位置';
      else if (icon.classList.contains('icon-close')) title = '从最近使用移除';
      if (title && el.getAttribute('title') !== title) el.setAttribute('title', title);
    }
  }

  /* 窗口标题与应用内标题栏：PDMaas-Pro -> PDMaas */
  var brandTitleEl = null;
  function renameBrand() {
    if (document.title !== 'PDMaas') document.title = 'PDMaas';
    if (!brandTitleEl || !brandTitleEl.isConnected) {
      var toolbarTitle = document.querySelector('.pdmaas-desgin-toolbar-title');
      brandTitleEl = toolbarTitle ? toolbarTitle.querySelector('span:nth-child(2)') : null;
    }
    if (brandTitleEl && brandTitleEl.textContent === 'PDMaas-Pro') brandTitleEl.textContent = 'PDMaas';
  }

  function run() {
    rewriteAll();
    rewriteInline(document);
    hideNightToggle();
    renameBrand();
  }

  /* 拦截运行时 insertRule 动态插入的规则（标签页渐隐遮罩等），插入前改写色值 */
  function mapRuleText(text) {
    return text.replace(/([a-z-]+)\s*:\s*([^;}{]+)/g, function (m, prop, val) {
      if (val.indexOf('#') === -1 && val.indexOf('rgb') === -1) return m;
      return prop + ': ' + replaceColor(val, mapFor(prop), prop);
    });
  }
  var origInsertRule = CSSStyleSheet.prototype.insertRule;
  CSSStyleSheet.prototype.insertRule = function (rule, index) {
    try { rule = mapRuleText(rule); } catch (e) {}
    return origInsertRule.call(this, rule, index);
  };
  if (CSSStyleSheet.prototype.addRule) {
    var origAddRule = CSSStyleSheet.prototype.addRule;
    CSSStyleSheet.prototype.addRule = function (selector, style, index) {
      try { style = mapRuleText(style); } catch (e) {}
      return origAddRule.call(this, selector, style, index);
    };
  }

  function installErFieldTooltip() {
    var row = null, tooltip = null, timer = null, leaveTimer = null;

    function fieldRow(target) {
      var cell = target && target.closest && target.closest('span.physical-entity-node-text');
      if (!cell) return null;
      var parent = cell.parentElement;
      if (!parent || (cell !== parent.children[1] && cell !== parent.children[2])) return null;
      return getComputedStyle(parent).getPropertyValue('--g-er-field-tooltip').trim() === 'enabled' ? parent : null;
    }

    function inTooltip(target) {
      return tooltip && !tooltip.hidden && target instanceof Node && tooltip.contains(target);
    }

    var rowObserver = new MutationObserver(function () {
      if (row && (!row.isConnected || !row.getClientRects().length || !fieldRow(row.children[1]))) hide();
    });

    function hide() {
      clearTimeout(timer);
      clearTimeout(leaveTimer);
      rowObserver.disconnect();
      row = null;
      if (tooltip) tooltip.hidden = true;
    }

    function leave() {
      if (tooltip && !tooltip.hidden && tooltip.hasAttribute('data-scrollable')) {
        clearTimeout(leaveTimer);
        leaveTimer = setTimeout(hide, 250);
      } else {
        hide();
      }
    }

    function show() {
      if (!row || !row.isConnected || !row.matches(':hover') || !fieldRow(row.children[1])) return hide();
      var bounds = row.getBoundingClientRect();
      var field = row.children[1].textContent.trim();
      var comment = row.children[2].textContent.trim();
      if (!field && !comment) return hide();
      if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.id = 'pdmaas-er-field-tooltip';
        tooltip.setAttribute('role', 'tooltip');
        document.body.appendChild(tooltip);
      }
      var above = Math.max(0, bounds.top - 14);
      var below = Math.max(0, window.innerHeight - bounds.bottom - 14);
      tooltip.textContent = '字段名：' + field + '\n注释：' + (comment || '（无）');
      tooltip.style.setProperty('--g-er-tooltip-space', Math.max(above, below) + 'px');
      tooltip.style.left = '0px';
      tooltip.style.top = '0px';
      tooltip.hidden = false;
      tooltip.scrollTop = 0;
      var tipBounds = tooltip.getBoundingClientRect();
      tooltip.toggleAttribute('data-scrollable', tooltip.scrollHeight > tooltip.clientHeight);
      var left = Math.min(bounds.left, window.innerWidth - tipBounds.width - 8);
      var top = tipBounds.height <= above || above >= below ? bounds.top - tipBounds.height - 6 : bounds.bottom + 6;
      tooltip.style.left = Math.max(8, left) + 'px';
      tooltip.style.top = Math.max(8, Math.min(top, window.innerHeight - tipBounds.height - 8)) + 'px';
    }

    document.addEventListener('pointerover', function (event) {
      if (event.pointerType !== 'mouse' || event.buttons) return;
      var next = fieldRow(event.target);
      if (inTooltip(event.target) || (next && next === row)) {
        clearTimeout(leaveTimer);
        return;
      }
      if (!next) return;
      hide();
      row = next;
      rowObserver.observe(document.body, { childList: true, subtree: true });
      timer = setTimeout(show, 300);
    }, true);
    document.addEventListener('pointerout', function (event) {
      if (row && fieldRow(event.relatedTarget) !== row && !inTooltip(event.relatedTarget)) leave();
    }, true);
    ['pointerdown', 'wheel', 'scroll'].forEach(function (type) {
      document.addEventListener(type, function (event) {
        if (!inTooltip(event.target)) hide();
      }, { capture: true, passive: true });
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') hide();
    }, true);
    window.addEventListener('resize', hide);
    window.addEventListener('blur', hide);
  }

  /* 选中节点时，高亮所有关联连线，并高亮连线两端对应的字段行 */
  var linkedFieldRows = [], linkedEdgeEls = [], linkedFieldTimer = null;
  var flowOverlays = new Map(), dragActive = false;
  var pendingRoots = new Set(), pendingInlineTimer = null;

  function flushIncrementalInline() {
    if (pendingInlineTimer) {
      clearTimeout(pendingInlineTimer);
      pendingInlineTimer = null;
    }
    if (dragActive || !pendingRoots.size) return;
    var roots = Array.from(pendingRoots);
    pendingRoots.clear();
    var ran = false;
    roots.forEach(function (root) {
      if (!root || !root.isConnected) return;
      rewriteInline(root, true);
      ran = true;
    });
    if (ran) scheduleLinkedFields();
  }

  function scheduleIncrementalInline() {
    if (pendingInlineTimer || dragActive) return;
    pendingInlineTimer = setTimeout(flushIncrementalInline, 150);
  }

  function createFlowOverlay() {
    var overlay = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    overlay.setAttribute('class', 'g-er-flow-overlay');
    overlay.setAttribute('stroke', 'none');
    overlay.setAttribute('fill', 'none');
    overlay.setAttribute('pointer-events', 'none');
    return overlay;
  }

  function refreshLinkedFields() {
    linkedFieldRows.forEach(function (row) { row.classList.remove('g-er-linked-field'); });
    linkedFieldRows = [];
    linkedEdgeEls.forEach(function (el) { el.classList.remove('g-er-linked-edge'); });
    linkedEdgeEls = [];
    var keepFlow = new Set();

    function pruneFlowOverlays() {
      flowOverlays.forEach(function (entry, edgeEl) {
        if (!keepFlow.has(edgeEl)) {
          if (entry.overlay && entry.overlay.parentNode) entry.overlay.parentNode.removeChild(entry.overlay);
          flowOverlays.delete(edgeEl);
        }
      });
    }

    var selectedNodes = Array.prototype.slice.call(document.querySelectorAll('g.x6-cell.x6-node.x6-node-selected'));
    if (!selectedNodes.length) {
      pruneFlowOverlays();
      return;
    }

    var ports = [];
    var portEls = document.querySelectorAll('g.x6-port .x6-port-body');
    for (var i = 0; i < portEls.length; i++) {
      var pid = portEls[i].getAttribute('port') || '';
      if (!/^[0-9A-Fa-f-]+_(in|out)$/.test(pid)) continue;
      var pr = portEls[i].getBoundingClientRect();
      ports.push({
        el: portEls[i],
        node: portEls[i].closest('g.x6-cell.x6-node'),
        x: pr.left + pr.width / 2,
        y: pr.top + pr.height / 2
      });
    }

    function nearestPort(pt) {
      var best = null, bd = 1e9;
      for (var i = 0; i < ports.length; i++) {
        var d = Math.hypot(ports[i].x - pt.x, ports[i].y - pt.y);
        if (d < bd) { bd = d; best = ports[i]; }
      }
      return bd < 18 ? best : null;
    }

    function rowForPort(portEl) {
      var node = portEl.closest('g.x6-cell.x6-node');
      if (!node) return null;
      var pr = portEl.getBoundingClientRect();
      var py = pr.top + pr.height / 2;
      var rows = node.querySelectorAll('foreignObject div:has(> span.physical-entity-node-text:nth-child(6):last-child)');
      var best = null, bd = 1e9;
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i].getBoundingClientRect();
        if (!r.height) continue;
        var d = Math.abs(r.top + r.height / 2 - py);
        if (d < bd) { bd = d; best = rows[i]; }
      }
      return bd < 16 ? best : null;
    }

    var edges = document.querySelectorAll('g.x6-cell.x6-edge');
    for (var e = 0; e < edges.length; e++) {
      var paths = edges[e].querySelectorAll('path');
      var geom = null;
      for (var p = 0; p < paths.length; p++) {
        if (paths[p].classList && paths[p].classList.contains('g-er-flow-overlay')) continue;
        var d = paths[p].getAttribute('d') || '';
        if (!d) continue;
        if (!geom) geom = paths[p];
        if ((paths[p].getAttribute('stroke') || '') !== 'transparent') { geom = paths[p]; break; }
      }
      if (!geom) continue;
      var total;
      try { total = geom.getTotalLength(); } catch (err) { continue; }
      if (!total) continue;
      var m = geom.getScreenCTM();
      if (!m) continue;

      var endpointPorts = [];
      var connected = false;
      [0, total].forEach(function (len) {
        var pt = geom.getPointAtLength(len);
        var port = nearestPort({ x: m.a * pt.x + m.c * pt.y + m.e, y: m.b * pt.x + m.d * pt.y + m.f });
        if (!port) return;
        endpointPorts.push(port.el);
        if (selectedNodes.indexOf(port.node) >= 0) connected = true;
      });

      if (!connected) continue;
      if (!edges[e].classList.contains('g-er-linked-edge')) {
        edges[e].classList.add('g-er-linked-edge');
      }
      linkedEdgeEls.push(edges[e]);
      keepFlow.add(edges[e]);
      var overlayEntry = flowOverlays.get(edges[e]);
      if (!overlayEntry || !overlayEntry.overlay) {
        overlayEntry = { overlay: createFlowOverlay(), d: '' };
        flowOverlays.set(edges[e], overlayEntry);
      }
      var flowPath = overlayEntry.overlay;
      if (flowPath.parentNode !== edges[e] || flowPath.previousElementSibling !== geom) {
        geom.insertAdjacentElement('afterend', flowPath);
      }
      if (overlayEntry.d !== d || flowPath.getAttribute('d') !== d) {
        flowPath.setAttribute('d', d);
        overlayEntry.d = d;
      }
      endpointPorts.forEach(function (portEl) {
        var row = rowForPort(portEl);
        if (row && !row.classList.contains('g-er-linked-field')) {
          row.classList.add('g-er-linked-field');
          linkedFieldRows.push(row);
        }
      });
    }
    pruneFlowOverlays();
  }

  function scheduleLinkedFields() {
    clearTimeout(linkedFieldTimer);
    linkedFieldTimer = setTimeout(refreshLinkedFields, 80);
  }

  document.addEventListener('pointerup', scheduleLinkedFields, true);
  document.addEventListener('click', scheduleLinkedFields, true);
  document.addEventListener('keyup', scheduleLinkedFields, true);
  document.addEventListener('mousedown', function (e) {
    if (e.button !== 0 || dragActive) return;
    if (!e.target || !e.target.closest || !e.target.closest('.x6-graph')) return;
    dragActive = true;
    document.documentElement.classList.add('g-er-dragging');
  }, true);
  function endFlowDrag() {
    if (!dragActive) return;
    dragActive = false;
    document.documentElement.classList.remove('g-er-dragging');
    flushIncrementalInline();
    scheduleLinkedFields();
  }
  window.addEventListener('mouseup', endFlowDrag, true);
  window.addEventListener('pointerup', endFlowDrag, true);
  window.addEventListener('blur', endFlowDrag);

  run();
  renameBrand();
  decorateRecentActions();
  installErFieldTooltip();

  try {
    if (typeof require === 'function') {
      var themeDir = require('path').join(require('os').homedir(), '.config', 'pdmaas-patch', 'assets');
      var layoutEngine = require(require('path').join(themeDir, 'layout-engine.js'));
      require(require('path').join(themeDir, 'layout-button.js')).install(layoutEngine);
    }
  } catch (error) {
    console.warn('PDMaas 一键美化加载失败', error);
  }
  try {
    if (typeof require === 'function') {
      var queryDir = require('path').join(require('os').homedir(), '.config', 'pdmaas-patch', 'assets');
      require(require('path').join(queryDir, 'sql-button.js')).install();
    }
  } catch (error) {
    console.warn('PDMaas 生成SQL加载失败', error);
  }

  /* 懒加载样式表重写 + 动态插入节点（x6 画布渲染的实体框）的内联样式重写 */
  var sheetTimer = null;
  var homeDecorTimer = null;
  function scheduleHomeDecorations() {
    if (homeDecorTimer) return;
    homeDecorTimer = setTimeout(function () {
      homeDecorTimer = null;
      decorateRecentActions();
    }, 200);
  }
  new MutationObserver(function (mutations) {
    renameBrand();
    var sheetHit = false;
    var homeHit = false;
    for (var i = 0; i < mutations.length; i++) {
      var mutation = mutations[i];
      if (mutation.type !== 'childList') continue;
      var added = mutation.addedNodes;
      for (var j = 0; j < added.length; j++) {
        var n = added[j];
        if (n.nodeType !== 1) continue;
        if (n.classList && n.classList.contains('g-er-flow-overlay')) continue;
        if (n.nodeName === 'STYLE' || n.nodeName === 'LINK') sheetHit = true;
        else pendingRoots.add(n);
        if (n.matches && n.matches('[class*="homeModel-right-recent"]')) homeHit = true;
        else if (n.querySelector && n.querySelector('[class*="homeModel-right-recent"]')) homeHit = true;
      }
    }
    if (sheetHit) {
      clearTimeout(sheetTimer);
      sheetTimer = setTimeout(function () {
        rewriteAll();
        hideNightToggle();
      }, 100);
    }
    if (homeHit) scheduleHomeDecorations();
    if (pendingRoots.size) scheduleIncrementalInline();
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
