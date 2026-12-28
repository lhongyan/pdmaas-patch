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

  /* hex -> [r,g,b]（带缓存） */
  var hexRgbCache = {};
  function hex2rgb(hex) {
    var key = String(hex).toLowerCase();
    var cached = hexRgbCache[key];
    if (cached) return cached;
    var h = key.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    cached = [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
    hexRgbCache[key] = cached;
    return cached;
  }

  /* 把映射表索引成 "r,g,b" -> [r,g,b]，每个 map 只构建一次 */
  var rgbIndexCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function buildRgbIndex(map) {
    if (rgbIndexCache && rgbIndexCache.has(map)) return rgbIndexCache.get(map);
    var idx = {};
    Object.keys(map).forEach(function (k) { idx[hex2rgb(k).join(',')] = hex2rgb(map[k]); });
    if (map !== MAP_ANY) {
      Object.keys(MAP_ANY).forEach(function (k) {
        if (!idx[hex2rgb(k).join(',')]) idx[hex2rgb(k).join(',')] = hex2rgb(MAP_ANY[k]);
      });
    }
    if (rgbIndexCache) rgbIndexCache.set(map, idx);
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
  var observedTitles = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
  var entityTitleObserver = new MutationObserver(function (mutations) {
    var seen = [];
    for (var i = 0; i < mutations.length; i++) {
      var target = mutations[i].target;
      if (seen.indexOf(target) !== -1) continue;
      seen.push(target);
      var background = target.style.backgroundColor;
      var mapped = replaceColor(background, MAP_BG, 'background-color');
      if (mapped !== background) {
        target.style.setProperty('background-color', mapped, target.style.getPropertyPriority('background-color'));
      }
      updateEntityTitleColor(target);
    }
  });

  function parseCssColor(str) {
    if (!str) return null;
    var m = String(str).trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (m) {
      var rgb = hex2rgb(m[0]);
      return { r: rgb[0], g: rgb[1], b: rgb[2], a: 1 };
    }
    m = String(str).trim().match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
    if (m) {
      return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
    }
    return null;
  }

  function updateEntityTitleColor(title) {
    var own = parseCssColor(title.style.backgroundColor);
    if (!own) return;
    var rgb = [own.r * own.a, own.g * own.a, own.b * own.a];
    var remaining = 1 - own.a;
    if (remaining > 0.001) {
      for (var el = title.parentElement; el && remaining > 0.001; el = el.parentElement) {
        var c = parseCssColor(getComputedStyle(el).backgroundColor);
        if (!c) continue;
        var a = c.a * remaining;
        rgb[0] += c.r * a; rgb[1] += c.g * a; rgb[2] += c.b * a;
        remaining *= 1 - c.a;
      }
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

  function observeTitle(title) {
    if (observedTitles && observedTitles.has(title)) return;
    if (observedTitles) observedTitles.add(title);
    entityTitleObserver.observe(title, { attributes: true, attributeFilter: ['style'] });
  }

  /* 内联样式补一刀：合并为一次 querySelectorAll，避免每个新增节点多次全子树扫描 */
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
    var combined = '[style*="#"], [style*="rgb"], [fill*="#"], [stroke*="#"], ' + entityTitleSelector + ', span[style*="background"]';
    var els = collectInlineTargets(target, combined, includeSelf);
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var styleText = el.getAttribute && el.getAttribute('style') || '';
      if (el.style && (styleText.indexOf('#') !== -1 || styleText.indexOf('rgb') !== -1)) {
        try { rewriteStyle(el.style); } catch (e) {}
      }
      if (el.matches && el.matches(entityTitleSelector)) {
        updateEntityTitleColor(el);
        observeTitle(el);
      }
      if (el.getAttribute) {
        for (var a = 0; a < 2; a++) {
          var attr = a === 0 ? 'fill' : 'stroke';
          var v = el.getAttribute(attr);
          if (v && v.indexOf('#') === 0) {
            var mapped = replaceColor(v, MAP_BG, attr === 'fill' ? 'fill' : 'stroke');
            if (mapped !== v) el.setAttribute(attr, mapped);
          }
        }
      }
      if (el.tagName === 'SPAN' && styleText.indexOf('background') !== -1 && el.closest && el.closest('.x6-graph') && !el.style.color) {
        el.style.color = '#ebdbb2';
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
  var pendingRoots = [], pendingRootSet = new Set(), pendingInlineTimer = null, inlineChunkFrame = null;

  function addPendingInlineRoot(node) {
    if (!node || node.nodeType !== 1 || pendingRootSet.has(node)) return;
    pendingRootSet.add(node);
    pendingRoots.push(node);
  }

  function pruneCoveredPendingRoots() {
    if (pendingRoots.length < 2) return;
    var keep = [];
    for (var i = 0; i < pendingRoots.length; i++) {
      var root = pendingRoots[i], covered = false;
      for (var parent = root && root.parentNode; parent && parent !== document; parent = parent.parentNode) {
        if (pendingRootSet.has(parent)) { covered = true; break; }
      }
      if (covered) pendingRootSet.delete(root);
      else keep.push(root);
    }
    pendingRoots = keep;
  }

  function scheduleInlineFrame() {
    if (inlineChunkFrame || dragActive || !pendingRoots.length) return;
    if (typeof requestAnimationFrame === 'function') {
      inlineChunkFrame = requestAnimationFrame(runInlineChunk);
    } else {
      inlineChunkFrame = setTimeout(runInlineChunk, 0);
    }
  }

  function runInlineChunk() {
    inlineChunkFrame = null;
    if (dragActive) return;
    pruneCoveredPendingRoots();
    var start = performance.now();
    var count = 0, ran = false;
    while (pendingRoots.length && count < 4) {
      var root = pendingRoots.shift();
      pendingRootSet.delete(root);
      if (!root || !root.isConnected) continue;
      rewriteInline(root, true);
      count++;
      ran = true;
      if (performance.now() - start >= 8) break;
    }
    if (pendingRoots.length) scheduleInlineFrame();
    else if (ran) scheduleLinkedFields(false);
  }

  function flushIncrementalInline() {
    if (pendingInlineTimer) {
      clearTimeout(pendingInlineTimer);
      pendingInlineTimer = null;
    }
    if (dragActive) return;
    pruneCoveredPendingRoots();
    scheduleInlineFrame();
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

  function findActiveGraph() {
    var toolbars = document.querySelectorAll('.pdmaas-desgin-container-model-relation-relationtool');
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < toolbars.length; i++) {
        var tb = toolbars[i];
        if (!tb || (pass === 0 && tb.getBoundingClientRect().width <= 0)) continue;
        var key = Object.keys(tb).find(function (k) { return k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'); });
        for (var f = key && tb[key]; f; f = f.return) {
          var props = f.memoizedProps;
          if (!props || typeof props.getGraph !== 'function') continue;
          var g = null;
          try { g = props.getGraph(); } catch (e) {}
          if (g && typeof g.getEdges === 'function') return g;
        }
      }
    }
    return null;
  }

  function viewContainer(g, cell) {
    try {
      var view = (g.getCellView && g.getCellView(cell)) || (g.findViewByCell && g.findViewByCell(cell));
      return view && (view.container || view.el);
    } catch (e) { return null; }
  }

  function loadFlowEnabled() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem('pdmaas-flow-enabled') === '0') return false;
    } catch (e) {}
    return true;
  }
  var flowEnabled = loadFlowEnabled();
  function applyFlowEnabledClass() {
    document.documentElement.classList.toggle('g-er-flow-off', !flowEnabled);
  }
  applyFlowEnabledClass();
  window.addEventListener('pdmaas-flow-change', function () {
    flowEnabled = loadFlowEnabled();
    applyFlowEnabledClass();
    scheduleLinkedFields(true);
  });
  window.addEventListener('storage', function (e) {
    if (e && e.key === 'pdmaas-flow-enabled') {
      flowEnabled = loadFlowEnabled();
      applyFlowEnabledClass();
      scheduleLinkedFields(true);
    }
  });

  function isFieldRowDiv(el) {
    if (!el || !el.children || el.children.length !== 6) return false;
    for (var i = 0; i < 6; i++) {
      var c = el.children[i];
      if (!c.classList || !c.classList.contains('physical-entity-node-text')) return false;
    }
    return true;
  }

  var lastLinkSig = '', pendingLinkForce = false;

  function endpointInfo(end) {
    if (!end) return { cell: '', port: '' };
    return {
      cell: end.cell != null ? String(end.cell) : '',
      port: end.port != null ? String(end.port) : (end.originPort != null ? String(end.originPort) : '')
    };
  }

  function refreshLinkedFields() {
    var force = pendingLinkForce;
    pendingLinkForce = false;
    var g = findActiveGraph();
    var graphRoot = (g && (g.svg || g.container)) || document;
    var selDom = graphRoot.querySelectorAll ? graphRoot.querySelectorAll('g.x6-cell.x6-node.x6-node-selected, g.x6-node.x6-node-selected') : [];
    var selectedIds = [];
    if (g && g.getSelectedCells) {
      try {
        var sel = g.getSelectedCells() || [];
        for (var s = 0; s < sel.length; s++) if (sel[s] && sel[s].isNode && sel[s].isNode()) selectedIds.push(String(sel[s].id));
      } catch (err) {}
    }
    if (!selectedIds.length) {
      for (var sd = 0; sd < selDom.length; sd++) {
        var attrId = selDom[sd].getAttribute('data-cell-id');
        if (attrId) selectedIds.push(String(attrId));
      }
    }

    var nodes = g && g.getNodes ? g.getNodes() : [];
    var edges = g && g.getEdges ? g.getEdges() : [];
    var nodeById = new Map();
    for (var i = 0; i < nodes.length; i++) nodeById.set(String(nodes[i].id), nodes[i]);
    if (!selectedIds.length && selDom.length) {
      // 仅在拿不到模型选区时回退到 DOM 匹配，且只针对选中的 DOM 节点
      for (var ni = 0; ni < nodes.length; ni++) {
        var nd = viewContainer(g, nodes[ni]);
        if (nd && Array.prototype.indexOf.call(selDom, nd) !== -1) selectedIds.push(String(nodes[ni].id));
      }
    }

    var selectedSet = new Set(selectedIds);
    var neededNodeModels = new Map();
    selectedIds.forEach(function (id) { if (nodeById.has(id)) neededNodeModels.set(id, nodeById.get(id)); });
    var modelItems = [];
    for (var e = 0; e < edges.length; e++) {
      var em = edges[e];
      var src = em.getSource ? em.getSource() : null;
      var tgt = em.getTarget ? em.getTarget() : null;
      if (!src || !tgt) continue;
      var sc = src.cell != null ? String(src.cell) : '', tc = tgt.cell != null ? String(tgt.cell) : '';
      if (!selectedSet.has(sc) && !selectedSet.has(tc)) continue;
      var si = endpointInfo(src), ti = endpointInfo(tgt);
      modelItems.push({ m: em, s: si, t: ti });
      if (si.cell && nodeById.has(si.cell)) neededNodeModels.set(si.cell, nodeById.get(si.cell));
      if (ti.cell && nodeById.has(ti.cell)) neededNodeModels.set(ti.cell, nodeById.get(ti.cell));
    }

    var sigParts = [];
    for (var mi = 0; mi < modelItems.length; mi++) {
      var mit = modelItems[mi];
      var verts = mit.m.getVertices ? mit.m.getVertices() : null;
      sigParts.push(mit.m.id + '@' + mit.s.port + '>' + mit.t.port + ':' + JSON.stringify(verts || []));
    }
    var sig = selectedIds.slice().sort().join(',') + '|' + selDom.length + '|' + (flowEnabled ? '1' : '0') + '|' + sigParts.sort().join(';');
    try {
      var tr = g && g.translate && g.translate();
      var sc = g && g.scale && g.scale();
      if (tr) sig += '|' + tr.tx + ',' + tr.ty;
      if (sc) sig += '|' + sc.sx + ',' + sc.sy;
    } catch (ignore) {}
    if (!force && sig === lastLinkSig) return;
    lastLinkSig = sig;

    var keepFlow = new Set();
    var nextRowSet = new Set(), nextEdgeList = [], overlayPlan = [];

    if (selectedIds.length) {
      // 只查询关联节点与关联边的视图，不扫描整张图
      var portByKey = new Map();
      neededNodeModels.forEach(function (nodeModel, nodeId) {
        var nodeEl = viewContainer(g, nodeModel);
        if (!nodeEl) return;
        var localPorts = nodeEl.querySelectorAll('.x6-port-body');
        for (var p = 0; p < localPorts.length; p++) {
          var pid = localPorts[p].getAttribute('port');
          if (pid) portByKey.set(nodeId + '|' + pid, localPorts[p]);
        }
      });

      var connectedItems = [];
      for (var ci = 0; ci < modelItems.length; ci++) {
        var mit2 = modelItems[ci];
        var sp = mit2.s.port ? portByKey.get(mit2.s.cell + '|' + mit2.s.port) : null;
        var tp = mit2.t.port ? portByKey.get(mit2.t.cell + '|' + mit2.t.port) : null;
        var edgeDom = viewContainer(g, mit2.m);
        connectedItems.push({ edgeDom: edgeDom, id: mit2.m.id, ports: [sp, tp] });
      }

      // 第一阶段：只读 DOM，收集端口位置与候选字段行矩形，期间不改任何 class 或节点
      var portY = new Map(), neededPortEls = new Set();
      connectedItems.forEach(function (item) {
        item.ports.forEach(function (pe) { if (pe) neededPortEls.add(pe); });
      });
      neededPortEls.forEach(function (pe) {
        var r = pe.getBoundingClientRect();
        portY.set(pe, { y: r.top + r.height / 2, nodeEl: pe.closest ? pe.closest('g.x6-node') : null });
      });

      var rowsCache = new Map();
      function rowRectsFor(nodeEl) {
        if (!nodeEl) return [];
        if (rowsCache.has(nodeEl)) return rowsCache.get(nodeEl);
        var all = nodeEl.querySelectorAll('foreignObject div');
        var list = [];
        for (var r = 0; r < all.length; r++) {
          if (!isFieldRowDiv(all[r])) continue;
          var rr = all[r].getBoundingClientRect();
          if (rr.height) list.push({ el: all[r], y: rr.top + rr.height / 2 });
        }
        rowsCache.set(nodeEl, list);
        return list;
      }

      for (var ii = 0; ii < connectedItems.length; ii++) {
        var item = connectedItems[ii];
        var edgeDom = item.edgeDom;
        if (edgeDom) {
          nextEdgeList.push(edgeDom);
          if (flowEnabled) {
            keepFlow.add(edgeDom);
            var paths = edgeDom.querySelectorAll('path');
            var geom = null;
            for (var k = 0; k < paths.length; k++) {
              var pk = paths[k];
              if (pk.classList && pk.classList.contains('g-er-flow-overlay')) continue;
              var d = pk.getAttribute('d') || '';
              if (!d) continue;
              if (!geom) geom = pk;
              if ((pk.getAttribute('stroke') || '') !== 'transparent') { geom = pk; break; }
            }
            if (geom) overlayPlan.push({ edgeEl: edgeDom, geom: geom, d: geom.getAttribute('d') || '' });
          }
        }
        item.ports.forEach(function (pe) {
          if (!pe) return;
          var info = portY.get(pe);
          if (!info) return;
          var rows = rowRectsFor(info.nodeEl);
          var best = null, bd = 1e9;
          for (var j = 0; j < rows.length; j++) {
            var dist = Math.abs(rows[j].y - info.y);
            if (dist < bd) { bd = dist; best = rows[j].el; }
          }
          if (best && bd < 16) nextRowSet.add(best);
        });
      }
    }

    // 第二阶段：统一做差量 class 更新与 overlay 更新
    for (var r = 0; r < linkedFieldRows.length; r++) {
      if (!nextRowSet.has(linkedFieldRows[r])) linkedFieldRows[r].classList.remove('g-er-linked-field');
    }
    nextRowSet.forEach(function (row) {
      if (linkedFieldRows.indexOf(row) === -1) row.classList.add('g-er-linked-field');
    });
    linkedFieldRows = Array.from(nextRowSet);

    var prevEdgeSet = new Set(linkedEdgeEls), nextEdgeSet = new Set(nextEdgeList);
    linkedEdgeEls.forEach(function (el) {
      if (!nextEdgeSet.has(el)) el.classList.remove('g-er-linked-edge');
    });
    nextEdgeList.forEach(function (el) {
      if (!prevEdgeSet.has(el)) el.classList.add('g-er-linked-edge');
    });
    linkedEdgeEls = nextEdgeList;

    if (flowEnabled) {
      for (var op = 0; op < overlayPlan.length; op++) {
        var plan = overlayPlan[op];
        var overlayEntry = flowOverlays.get(plan.edgeEl);
        if (!overlayEntry || !overlayEntry.overlay) {
          overlayEntry = { overlay: createFlowOverlay(), d: '' };
          flowOverlays.set(plan.edgeEl, overlayEntry);
        }
        var flowPath = overlayEntry.overlay;
        if (flowPath.parentNode !== plan.edgeEl || flowPath.previousElementSibling !== plan.geom) {
          plan.geom.insertAdjacentElement('afterend', flowPath);
        }
        if (overlayEntry.d !== plan.d || flowPath.getAttribute('d') !== plan.d) {
          flowPath.setAttribute('d', plan.d);
          overlayEntry.d = plan.d;
        }
      }
    }

    flowOverlays.forEach(function (entry, edgeEl) {
      if (!keepFlow.has(edgeEl)) {
        if (entry.overlay && entry.overlay.parentNode) entry.overlay.parentNode.removeChild(entry.overlay);
        flowOverlays.delete(edgeEl);
      }
    });
  }

  function scheduleLinkedFields(force) {
    if (force) pendingLinkForce = true;
    clearTimeout(linkedFieldTimer);
    linkedFieldTimer = setTimeout(refreshLinkedFields, 60);
  }

  document.addEventListener('pointerup', function () { scheduleLinkedFields(false); }, true);
  document.addEventListener('click', function () { scheduleLinkedFields(false); }, true);
  document.addEventListener('keyup', function (e) {
    if (e.target && e.target.closest && e.target.closest('#pdmaas-sql-modal, .pdmaas-sql-output, input, textarea')) return;
    scheduleLinkedFields(false);
  }, true);
  window.addEventListener('resize', function () { scheduleLinkedFields(true); });

  var wheelTimer = null;
  function startFlowDrag() {
    if (dragActive) return;
    dragActive = true;
    document.documentElement.classList.add('g-er-dragging');
  }
  document.addEventListener('mousedown', function (e) {
    if (!e.target || !e.target.closest || !e.target.closest('.x6-graph')) return;
    startFlowDrag();
  }, true);
  document.addEventListener('wheel', function (e) {
    if (!e.target || !e.target.closest || !e.target.closest('.x6-graph')) return;
    startFlowDrag();
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(endFlowDrag, 180);
  }, { passive: true, capture: true });

  function endFlowDrag() {
    clearTimeout(wheelTimer);
    wheelTimer = null;
    if (!dragActive) return;
    dragActive = false;
    document.documentElement.classList.remove('g-er-dragging');
    flushIncrementalInline();
    scheduleLinkedFields(true);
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
      var guardDir = require('path').join(require('os').homedir(), '.config', 'pdmaas-patch', 'assets');
      require(require('path').join(guardDir, 'canvas-guard.js')).install();
    }
  } catch (error) {
    console.warn('PDMaas 画布渲染守卫加载失败', error);
  }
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
  try {
    if (typeof require === 'function') {
      var codeLinkDir = require('path').join(require('os').homedir(), '.config', 'pdmaas-patch', 'assets');
      require(require('path').join(codeLinkDir, 'code-link.js')).install();
    }
  } catch (error) {
    console.warn('PDMaas 代码关联加载失败', error);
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
        else addPendingInlineRoot(n);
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
    if (pendingRoots.length) scheduleIncrementalInline();
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
