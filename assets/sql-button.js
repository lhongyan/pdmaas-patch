(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PDMAASQueryButton = factory();
})(globalThis, function () {
  'use strict';
  const toolbarClass = 'pdmaas-desgin-container-model-relation-relationtool';
  const selector = '.' + toolbarClass;
  const customToolbarClass = 'pdmaas-custom-toolbar';
  const ICONS = {
    sql: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="9" cy="5" rx="6" ry="2.8"/><path d="M3 5v5.5c0 1.5 2.7 2.8 6 2.8s6-1.3 6-2.8V5"/><path d="M3 10.5V16c0 1.5 2.7 2.8 6 2.8"/><path d="M15.5 16H21"/><path d="M18.5 13.5 21 16l-2.5 2.5"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
    query: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-3.6-3.6"/><path d="M8 11h6"/><path d="M11 8v6"/></svg>',
    delete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>',
    update: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4.2-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20z"/><path d="M13.5 7.5l3 3"/><path d="M4 20h5"/></svg>',
    insert: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M12 8v8"/><path d="M8 12h8"/></svg>',
    settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></svg>'
  };

  function customToolbarFor(toolbar, create) {
    const relation = toolbar && toolbar.closest('.pdmaas-desgin-container-model-relation');
    if (!relation) return null;
    let bar = relation.querySelector(':scope > .' + customToolbarClass);
    if (!bar && create) {
      bar = document.createElement('div');
      bar.className = customToolbarClass;
      relation.appendChild(bar);
    }
    return bar;
  }

  function fieldKey(field) {
    return field ? String(field.defKey || field.id || '') : '';
  }

  function isAutoIncrement(field) {
    return !!field && (Number(field.autoIncrement) === 1 || field.autoIncrement === true);
  }

  function formatDefaultValue(field) {
    if (!field) return null;
    const raw = field.defaultValue;
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    if (!text) return null;
    if (/^(current_timestamp(\(\d*\))?|now\(\)|current_date|current_time|sysdate|localtimestamp|null|true|false)$/i.test(text)) {
      return text.toUpperCase().replace(/^CURRENT_TIMESTAMP\(\)$/, 'CURRENT_TIMESTAMP');
    }
    const type = String(field.baseDataType || field.dbDataType || '').toUpperCase();
    if (/^(TINYINT|SMALLINT|MEDIUMINT|INT|INTEGER|BIGINT|DECIMAL|NUMERIC|FLOAT|DOUBLE|REAL|BIT|BOOL|BOOLEAN)$/.test(type) && /^-?\d+(\.\d+)?$/.test(text)) {
      return text;
    }
    if (/^(b'[01]+'|0x[0-9a-f]+)$/i.test(text)) return text;
    let inner = text;
    if ((inner.startsWith("'") && inner.endsWith("'")) || (inner.startsWith('"') && inner.endsWith('"'))) {
      inner = inner.slice(1, -1);
    }
    return "'" + inner.replace(/'/g, "''") + "'";
  }

  function resolveRowKey(table) {
    const fields = (table && table.fields) || [];
    const primary = fields.filter(f => f && (Number(f.primaryKey) === 1 || f.primaryKey === true));
    if (primary.length) return { kind: 'PRIMARY KEY', name: 'PRIMARY', fields: primary };
    const candidates = [];
    for (const idx of (table && table.indexes) || []) {
      if (String(idx && idx.type || '').toUpperCase() !== 'UNIQUE') continue;
      const columns = [];
      let ok = true;
      for (const item of (idx.fields || [])) {
        const fieldId = item && item.fieldId;
        const fieldDefKey = item && (item.fieldDefKey || item.defKey);
        const f = fields.find(x => x && ((fieldId && String(x.id) === String(fieldId)) || (fieldDefKey && x.defKey === fieldDefKey)));
        if (!f || !f.defKey) {
          ok = false;
          break;
        }
        columns.push(f);
      }
      if (ok && columns.length) candidates.push({ kind: 'UNIQUE INDEX', name: idx.defKey || '', fields: columns });
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => {
      const aNotNull = a.fields.every(f => Number(f.notNull) === 1);
      const bNotNull = b.fields.every(f => Number(f.notNull) === 1);
      if (aNotNull !== bNotNull) return aNotNull ? -1 : 1;
      return a.fields.length - b.fields.length;
    });
    return candidates[0];
  }

  function keyNote(key) {
    if (!key) return '';
    const label = key.kind === 'PRIMARY KEY' ? '主键' : '唯一索引' + (key.name ? ' ' + key.name : '');
    return '按' + label + '（' + key.fields.map(f => f.defKey).join(', ') + '）生成';
  }

  function sqlIdent(name, options) {
    const value = String(name || '');
    const quote = options && options.quote;
    if (!quote) return value;
    const ch = quote === 'backtick' ? '`' : '"';
    return ch + value.split(ch).join(ch + ch) + ch;
  }

  function sqlTableRef(table, options) {
    const schema = options && options.schema ? String(table.schemaName || '').trim() : '';
    if (schema) return sqlIdent(schema, options) + '.' + sqlIdent(table.defKey, options);
    return sqlIdent(table.defKey, options);
  }

  function sqlColumn(field, options) {
    return sqlIdent(field && field.defKey, options);
  }

  function loadSqlOptions() {
    const defaults = { schema: false, placeholder: '?', quote: '' };
    try {
      if (typeof localStorage === 'undefined') return defaults;
      const raw = localStorage.getItem('pdmaas-sql-options');
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaults;
      return {
        schema: !!parsed.schema,
        placeholder: ['?', ':name', '#{name}'].includes(parsed.placeholder) ? parsed.placeholder : '?',
        quote: ['', 'backtick', 'double'].includes(parsed.quote) ? parsed.quote : ''
      };
    } catch (error) {
      return defaults;
    }
  }

  function saveSqlOptions(options) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem('pdmaas-sql-options', JSON.stringify({
        schema: !!options.schema,
        placeholder: options.placeholder || '?',
        quote: options.quote || ''
      }));
    } catch (error) {}
  }

  const TOOLBAR_BUTTONS = [
    ['beautify', '一键美化', '.pdmaas-beautify-control'],
    ['sql', '生成SQL', '.pdmaas-sql-control'],
    ['copy', '复制表名', '.pdmaas-extra-btn[data-kind="copy"]'],
    ['query', '查询语句', '.pdmaas-extra-btn[data-kind="query"]'],
    ['delete', '删除语句', '.pdmaas-extra-btn[data-kind="delete"]'],
    ['update', '更新语句', '.pdmaas-extra-btn[data-kind="update"]'],
    ['insert', '插入语句', '.pdmaas-extra-btn[data-kind="insert"]']
  ];

  function defaultButtonVisibility() {
    const out = {};
    for (const item of TOOLBAR_BUTTONS) out[item[0]] = true;
    return out;
  }

  function loadButtonVisibility() {
    const defaults = defaultButtonVisibility();
    try {
      if (typeof localStorage === 'undefined') return defaults;
      const raw = localStorage.getItem('pdmaas-toolbar-buttons');
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaults;
      for (const key of Object.keys(defaults)) {
        if (typeof parsed[key] === 'boolean') defaults[key] = parsed[key];
      }
    } catch (error) {}
    return defaults;
  }

  function saveButtonVisibility(visibility) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('pdmaas-toolbar-buttons', JSON.stringify(visibility));
      }
    } catch (error) {}
  }

  function applyToolbarVisibility() {
    if (typeof document === 'undefined') return;
    const visibility = loadButtonVisibility();
    for (const bar of document.querySelectorAll('.' + customToolbarClass)) {
      for (const item of TOOLBAR_BUTTONS) {
        const el = bar.querySelector(item[2]);
        if (el) el.style.display = visibility[item[0]] === false ? 'none' : '';
      }
    }
  }

  function sqlPlaceholder(field, options) {
    const style = (options && options.placeholder) || '?';
    const name = field && field.defKey || '';
    if (style === ':name') return ':' + name;
    if (style === '#{name}') return '#{' + name + '}';
    return '?';
  }

  function generateQuerySql(table, options) {
    return { sql: 'SELECT * FROM ' + sqlTableRef(table, options) + ';', warnings: [], note: '' };
  }

  function generateDeleteSql(table, options) {
    const key = resolveRowKey(table);
    if (!key) return { sql: '', warnings: ['表 ' + table.defKey + ' 无主键或唯一索引，无法生成删除语句'], note: '' };
    const where = key.fields.map(f => sqlColumn(f, options) + ' = ' + sqlPlaceholder(f, options)).join(' AND ');
    return { sql: 'DELETE FROM ' + sqlTableRef(table, options) + '\nWHERE ' + where + ';', warnings: [], note: keyNote(key) };
  }

  function generateUpdateSql(table, options) {
    const key = resolveRowKey(table);
    if (!key) return { sql: '', warnings: ['表 ' + table.defKey + ' 无主键或唯一索引，无法生成更新语句'], note: '' };
    const keyFields = new Set(key.fields.map(f => f.defKey));
    const fields = (table.fields || []).filter(f => f && f.defKey && !keyFields.has(f.defKey) && !isAutoIncrement(f));
    if (!fields.length) {
      return { sql: '', warnings: ['表 ' + table.defKey + ' 除主键或唯一索引外没有可更新字段，无法生成更新语句'], note: keyNote(key) };
    }
    const setLines = fields.map((f, i) => '  ' + sqlColumn(f, options) + ' = ' + sqlPlaceholder(f, options) + (i < fields.length - 1 ? ',' : '')).join('\n');
    const where = key.fields.map(f => sqlColumn(f, options) + ' = ' + sqlPlaceholder(f, options)).join(' AND ');
    return {
      sql: 'UPDATE ' + sqlTableRef(table, options) + '\nSET\n' + setLines + '\nWHERE ' + where + ';',
      warnings: [],
      note: keyNote(key)
    };
  }

  function generateInsertSql(table, options) {
    const fields = (table.fields || []).filter(f => f && f.defKey && !isAutoIncrement(f));
    if (!fields.length) return { sql: '', warnings: ['表 ' + table.defKey + ' 没有可插入字段，无法生成插入语句'], note: '' };
    const columns = [];
    const values = [];
    const defaults = [];
    for (const f of fields) {
      columns.push(sqlColumn(f, options));
      const literal = formatDefaultValue(f);
      if (literal !== null) {
        values.push(literal);
        defaults.push(f.defKey + '=' + literal);
      } else {
        values.push(sqlPlaceholder(f, options));
      }
    }
    return {
      sql: 'INSERT INTO ' + sqlTableRef(table, options) + '\n  (' + columns.join(', ') + ')\nVALUES\n  (' + values.join(', ') + ');',
      warnings: [],
      note: defaults.length ? '已自动填入默认值：' + defaults.join('，') : ''
    };
  }

  function generateStatements(kind, tables, options) {
    const sqls = [];
    const warnings = [];
    const notes = [];
    const multi = (tables || []).length > 1;
    for (const t of tables || []) {
      let r;
      if (kind === 'query') r = generateQuerySql(t, options);
      else if (kind === 'delete') r = generateDeleteSql(t, options);
      else if (kind === 'update') r = generateUpdateSql(t, options);
      else if (kind === 'insert') r = generateInsertSql(t, options);
      else return { sql: '', warnings: ['不支持的生成类型：' + kind], note: '' };
      if (r.sql) sqls.push(r.sql);
      for (const w of r.warnings || []) warnings.push(w);
      if (r.note) notes.push((multi ? t.defKey + '：' : '') + r.note);
    }
    return { sql: sqls.join('\n\n'), warnings, note: notes.join('；') };
  }

  function generateSelectSql(input) {
    input = input || {};
    const seen = new Set();
    const unique = [];
    for (const t of input.tables || []) {
      if (!t || !t.id || seen.has(t.id)) continue;
      seen.add(t.id);
      unique.push(t);
    }
    if (!unique.length) throw Error('请先选中至少一张表');
    const driving = unique.find(t => t.id === input.drivingTableId) || unique[0];
    const ordered = [driving].concat(unique.filter(t => t.id !== driving.id));
    const aliases = new Map(ordered.map((t, i) => [t.id, 't' + (i + 1)]));
    const orderIndex = new Map(ordered.map((t, i) => [t.id, i]));
    const tableById = new Map(ordered.map(t => [t.id, t]));
    const fieldById = new Map();
    for (const t of ordered) {
      const map = new Map();
      for (const f of t.fields || []) if (f && f.id) map.set(f.id, f);
      fieldById.set(t.id, map);
    }
    const warnings = [];
    const relations = [];
    for (const r of input.relations || []) {
      if (!r || !r.source || !r.target) continue;
      const st = tableById.get(r.source.tableId);
      const tt = tableById.get(r.target.tableId);
      if (!st || !tt || st.id === tt.id) continue;
      const sf = fieldById.get(st.id).get(r.source.fieldId);
      const tf = fieldById.get(tt.id).get(r.target.fieldId);
      const sk = fieldKey(sf), tk = fieldKey(tf);
      if (!sk || !tk) {
        warnings.push('跳过一条无法定位字段的关系：' + st.defKey + ' → ' + tt.defKey);
        continue;
      }
      relations.push({
        sourceTableId: st.id,
        targetTableId: tt.id,
        expr: aliases.get(st.id) + '.' + sqlIdent(sk, input) + ' = ' + aliases.get(tt.id) + '.' + sqlIdent(tk, input)
      });
    }
    const adjacency = new Map();
    for (const r of relations) {
      if (!adjacency.has(r.sourceTableId)) adjacency.set(r.sourceTableId, []);
      if (!adjacency.has(r.targetTableId)) adjacency.set(r.targetTableId, []);
      adjacency.get(r.sourceTableId).push({ other: r.targetTableId, expr: r.expr });
      adjacency.get(r.targetTableId).push({ other: r.sourceTableId, expr: r.expr });
    }
    const visited = new Set([driving.id]);
    const queue = [driving.id];
    const joins = [];
    while (true) {
      while (queue.length) {
        const current = queue.shift();
        const neighbors = (adjacency.get(current) || []).slice().sort((a, b) => (orderIndex.get(a.other) ?? 0) - (orderIndex.get(b.other) ?? 0));
        for (const item of neighbors) {
          if (visited.has(item.other)) continue;
          visited.add(item.other);
          queue.push(item.other);
          joins.push({ tableId: item.other, condition: item.expr, cross: false });
        }
      }
      const next = ordered.find(t => !visited.has(t.id));
      if (!next) break;
      visited.add(next.id);
      queue.push(next.id);
      joins.push({ tableId: next.id, condition: '', cross: true });
      warnings.push('表 ' + next.defKey + ' 与驱动表无关联关系，使用 CROSS JOIN');
    }
    const columns = [];
    for (const t of ordered) {
      const alias = aliases.get(t.id);
      const fields = (t.fields || []).map(fieldKey).filter(Boolean);
      if (!fields.length) {
        columns.push('  ' + alias + '.*');
        continue;
      }
      for (const f of fields) columns.push('  ' + alias + '.' + sqlIdent(f, input));
    }
    const tableRef = t => sqlTableRef(t, input) + ' AS ' + aliases.get(t.id);
    let sql = 'SELECT\n' + columns.join(',\n') + '\nFROM ' + tableRef(driving);
    for (const j of joins) {
      const t = tableById.get(j.tableId);
      if (!t) continue;
      if (j.cross) sql += '\nCROSS JOIN ' + tableRef(t);
      else sql += '\nLEFT JOIN ' + tableRef(t) + '\n  ON ' + j.condition;
    }
    sql += ';';
    return {
      sql,
      warnings,
      drivingTableId: driving.id,
      tables: ordered.map(t => ({ id: t.id, defKey: t.defKey, alias: aliases.get(t.id) }))
    };
  }

  function fieldIdFromEnd(end) {
    if (!end) return null;
    const raw = end.originPort || end.port;
    if (!raw) return null;
    const m = /^(.*)_(in|out)$/.exec(String(raw));
    return m ? m[1] : String(raw);
  }

  function isPhysicalNode(cell) {
    return cell && typeof cell.isNode === 'function' && cell.isNode() && typeof cell.prop === 'function' && cell.prop('cellType') === 'physical-entity-node';
  }

  function tableFromNode(node) {
    const id = String(node.id);
    const od = (node.prop && node.prop('originData')) || {};
    const fields = (od.fields || []).map(f => ({
      id: String(f.id),
      defKey: f.defKey || '',
      defName: f.defName || '',
      primaryKey: f.primaryKey || 0,
      autoIncrement: f.autoIncrement || 0,
      notNull: f.notNull || 0,
      defaultValue: f.defaultValue,
      baseDataType: f.baseDataType || '',
      dbDataType: f.dbDataType || ''
    }));
    const indexes = (od.indexes || []).map(idx => ({
      id: idx.id ? String(idx.id) : '',
      defKey: idx.defKey || '',
      type: idx.type || '',
      fields: (idx.fields || []).map(item => ({
        fieldId: item && item.fieldId ? String(item.fieldId) : '',
        fieldDefKey: item && (item.fieldDefKey || item.defKey) ? String(item.fieldDefKey || item.defKey) : '',
        sortType: item && item.sortType ? item.sortType : 'ASC'
      }))
    }));
    return {
      id,
      defKey: od.defKey || id,
      defName: od.defName || od.defKey || id,
      schemaName: od.schemaName || '',
      fields,
      indexes
    };
  }

  function collectSelection(graph) {
    const selectedCells = graph.getSelectedCells ? graph.getSelectedCells() : [];
    const selectedIds = new Set(selectedCells.filter(isPhysicalNode).map(c => String(c.id)));
    const nodes = graph.getNodes ? graph.getNodes() : (graph.getCells ? graph.getCells() : []);
    const allTables = [];
    const allById = new Map();
    for (const node of nodes) {
      if (!isPhysicalNode(node)) continue;
      const table = tableFromNode(node);
      if (allById.has(table.id)) continue;
      allById.set(table.id, table);
      allTables.push(table);
    }
    const selectedTables = allTables.filter(t => selectedIds.has(t.id));
    const relations = [];
    for (const edge of (graph.getEdges ? graph.getEdges() : [])) {
      const src = edge.getSource ? edge.getSource() : null;
      const tgt = edge.getTarget ? edge.getTarget() : null;
      if (!src || !tgt) continue;
      const sourceId = String(src.cell), targetId = String(tgt.cell);
      if (!allById.has(sourceId) || !allById.has(targetId)) continue;
      const sf = fieldIdFromEnd(src), tf = fieldIdFromEnd(tgt);
      if (!sf || !tf) continue;
      relations.push({
        id: edge.id,
        source: { tableId: sourceId, fieldId: sf },
        target: { tableId: targetId, fieldId: tf }
      });
    }
    return { selectedTables, allTables, relations };
  }

  function buildScope(selection, drivingTableId, includeRelated) {
    const selected = (selection && (selection.selectedTables || selection.tables)) || [];
    const allTables = (selection && selection.allTables) || selected;
    const relations = (selection && selection.relations) || [];
    const driving = selected.find(t => t.id === drivingTableId) || selected[0];
    const included = new Set(selected.map(t => t.id));
    if (includeRelated && driving) {
      for (const r of relations) {
        if (r.source.tableId === driving.id) included.add(r.target.tableId);
        else if (r.target.tableId === driving.id) included.add(r.source.tableId);
      }
    }
    const tables = allTables.filter(t => included.has(t.id));
    const tableIds = new Set(tables.map(t => t.id));
    for (const t of selected) {
      if (!tableIds.has(t.id)) {
        tables.push(t);
        tableIds.add(t.id);
      }
    }
    const scopedRelations = relations.filter(r => tableIds.has(r.source.tableId) && tableIds.has(r.target.tableId));
    return { tables, relations: scopedRelations };
  }

  function canvasProps(toolbar) {
    const key = Object.keys(toolbar).find(k => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
    for (let fiber = key && toolbar[key]; fiber; fiber = fiber.return) {
      const props = fiber.memoizedProps;
      if (typeof props?.getGraph === 'function' && typeof props.autoLayout === 'function') return props;
    }
    return null;
  }

  function copyText(text) {
    try {
      if (typeof require === 'function') {
        const electron = require('electron');
        if (electron && electron.clipboard) {
          electron.clipboard.writeText(text);
          return Promise.resolve();
        }
      }
    } catch (error) {}
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (error) {}
    ta.remove();
    if (!ok) throw Error('复制失败，请手动复制');
  }

  let currentModal = null;

  function closeModal() {
    if (!currentModal) return;
    currentModal.remove();
    currentModal = null;
  }

  function bindModalKeyboard(overlay, dialog) {
    overlay.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        closeModal();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = [...dialog.querySelectorAll('button:not([disabled]), select, textarea, input, [tabindex]:not([tabindex="-1"])')]
        .filter(el => !el.hidden && el.offsetParent !== null);
      if (!focusable.length) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  function openSqlModal(selection) {
    closeModal();
    const overlay = document.createElement('div');
    overlay.id = 'pdmaas-sql-modal';
    overlay.addEventListener('mousedown', e => e.stopPropagation());
    overlay.addEventListener('click', e => {
      e.stopPropagation();
      if (e.target === overlay) closeModal();
    });
    const dialog = document.createElement('div');
    dialog.className = 'pdmaas-sql-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', '生成 SELECT SQL');
    dialog.addEventListener('mousedown', e => e.stopPropagation());

    const header = document.createElement('div');
    header.className = 'pdmaas-sql-header';
    const title = document.createElement('div');
    title.className = 'pdmaas-sql-title';
    title.textContent = '生成 SELECT SQL';
    const closeIcon = document.createElement('button');
    closeIcon.type = 'button';
    closeIcon.className = 'pdmaas-sql-close';
    closeIcon.textContent = '×';
    closeIcon.title = '关闭';
    closeIcon.addEventListener('click', closeModal);
    header.append(title, closeIcon);

    const body = document.createElement('div');
    body.className = 'pdmaas-sql-body';
    const controls = document.createElement('div');
    controls.className = 'pdmaas-sql-controls';
    const driverLabel = document.createElement('label');
    driverLabel.textContent = '驱动表';
    const driverSelect = document.createElement('select');
    driverSelect.className = 'pdmaas-sql-driver';
    for (const t of selection.selectedTables) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.defName && t.defName !== t.defKey ? `${t.defKey}（${t.defName}）` : t.defKey;
      driverSelect.appendChild(opt);
    }
    const relatedLabel = document.createElement('label');
    relatedLabel.className = 'pdmaas-sql-related';
    const relatedCheck = document.createElement('input');
    relatedCheck.type = 'checkbox';
    relatedCheck.className = 'pdmaas-sql-related-check';
    relatedCheck.checked = true;
    relatedLabel.append(relatedCheck, document.createTextNode('包含直接关联表'));
    const sqlState = loadSqlOptions();
    const schemaLabel = document.createElement('label');
    schemaLabel.className = 'pdmaas-sql-related';
    const schemaCheck = document.createElement('input');
    schemaCheck.type = 'checkbox';
    schemaCheck.className = 'pdmaas-sql-related-check';
    schemaCheck.checked = sqlState.schema;
    schemaLabel.append(schemaCheck, document.createTextNode('带 schema 前缀'));
    const quoteLabel = document.createElement('label');
    quoteLabel.className = 'pdmaas-sql-related';
    quoteLabel.append(document.createTextNode('标识符引用'));
    const quoteSelect = document.createElement('select');
    quoteSelect.className = 'pdmaas-sql-option-select';
    for (const item of [['', '无'], ['backtick', '`name`（MySQL）'], ['double', '"name"（PostgreSQL/Oracle）']]) {
      const opt = document.createElement('option');
      opt.value = item[0];
      opt.textContent = item[1];
      quoteSelect.appendChild(opt);
    }
    quoteSelect.value = sqlState.quote;
    quoteLabel.appendChild(quoteSelect);
    schemaCheck.addEventListener('change', () => {
      sqlState.schema = schemaCheck.checked;
      saveSqlOptions(sqlState);
      render();
    });
    quoteSelect.addEventListener('change', () => {
      sqlState.quote = quoteSelect.value;
      saveSqlOptions(sqlState);
      render();
    });
    const count = document.createElement('span');
    count.className = 'pdmaas-sql-count';
    count.textContent = `已选 ${selection.selectedTables.length} 张表`;
    controls.append(driverLabel, driverSelect, relatedLabel, schemaLabel, quoteLabel, count);

    const warning = document.createElement('div');
    warning.className = 'pdmaas-sql-warning';
    warning.hidden = true;

    const sqlBox = document.createElement('textarea');
    sqlBox.className = 'pdmaas-sql-output';
    sqlBox.readOnly = true;
    sqlBox.spellcheck = false;
    sqlBox.wrap = 'off';

    const foot = document.createElement('div');
    foot.className = 'pdmaas-sql-footer';
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'pdmaas-sql-copy';
    copyBtn.textContent = '复制 SQL';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pdmaas-sql-done';
    closeBtn.textContent = '关闭';
    closeBtn.addEventListener('click', closeModal);
    foot.append(copyBtn, closeBtn);

    body.append(controls, warning, sqlBox);
    dialog.append(header, body, foot);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    currentModal = overlay;

    function render() {
      const scope = buildScope(selection, driverSelect.value, relatedCheck.checked);
      const result = generateSelectSql({
        tables: scope.tables,
        relations: scope.relations,
        drivingTableId: driverSelect.value,
        schema: sqlState.schema,
        quote: sqlState.quote
      });
      sqlBox.value = result.sql;
      if (result.warnings.length) {
        warning.hidden = false;
        warning.textContent = result.warnings.join('；');
      } else {
        warning.hidden = true;
      }
      const selectedCount = selection.selectedTables.length;
      const relatedCount = result.tables.length - selectedCount;
      count.textContent = relatedCount > 0
        ? `已选 ${selectedCount} 张表 · 含关联 ${relatedCount} 张`
        : `已选 ${selectedCount} 张表`;
      count.title = result.tables.map(t => t.defKey).join('、');
      copyBtn.textContent = '复制 SQL';
    }

    driverSelect.addEventListener('change', render);
    relatedCheck.addEventListener('change', render);
    copyBtn.addEventListener('click', () => {
      copyText(sqlBox.value).then(() => {
        copyBtn.textContent = '已复制';
      }).catch(error => {
        copyBtn.textContent = '复制失败';
        console.warn('SQL 复制失败', error);
      });
    });
    bindModalKeyboard(overlay, dialog);
    render();
    overlay.tabIndex = -1;
    overlay.focus();
    driverSelect.focus();
  }

  function openPreviewModal(config) {
    const state = loadSqlOptions();
    closeModal();
    const overlay = document.createElement('div');
    overlay.id = 'pdmaas-sql-modal';
    overlay.addEventListener('mousedown', e => e.stopPropagation());
    overlay.addEventListener('click', e => {
      e.stopPropagation();
      if (e.target === overlay) closeModal();
    });
    const dialog = document.createElement('div');
    dialog.className = 'pdmaas-sql-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', config.title || 'SQL 预览');
    dialog.addEventListener('mousedown', e => e.stopPropagation());

    const header = document.createElement('div');
    header.className = 'pdmaas-sql-header';
    const title = document.createElement('div');
    title.className = 'pdmaas-sql-title';
    title.textContent = config.title || 'SQL 预览';
    const closeIcon = document.createElement('button');
    closeIcon.type = 'button';
    closeIcon.className = 'pdmaas-sql-close';
    closeIcon.textContent = '×';
    closeIcon.title = '关闭';
    closeIcon.addEventListener('click', closeModal);
    header.append(title, closeIcon);

    const body = document.createElement('div');
    body.className = 'pdmaas-sql-body';
    const controls = document.createElement('div');
    controls.className = 'pdmaas-sql-controls';
    let hasControls = false;
    if (config.showSchema) {
      const schemaLabel = document.createElement('label');
      schemaLabel.className = 'pdmaas-sql-related';
      const schemaCheck = document.createElement('input');
      schemaCheck.type = 'checkbox';
      schemaCheck.className = 'pdmaas-sql-related-check';
      schemaCheck.checked = state.schema;
      schemaCheck.addEventListener('change', () => {
        state.schema = schemaCheck.checked;
        saveSqlOptions(state);
        render();
      });
      schemaLabel.append(schemaCheck, document.createTextNode('带 schema 前缀'));
      controls.appendChild(schemaLabel);
      hasControls = true;
    }
    if (config.showPlaceholder) {
      const placeholderLabel = document.createElement('label');
      placeholderLabel.className = 'pdmaas-sql-related';
      placeholderLabel.append(document.createTextNode('占位符'));
      const placeholderSelect = document.createElement('select');
      placeholderSelect.className = 'pdmaas-sql-option-select';
      for (const item of [['?', '?（JDBC/MySQL）'], [':name', ':name（MyBatis）'], ['#{name}', '#{name}（MyBatis XML）']]) {
        const opt = document.createElement('option');
        opt.value = item[0];
        opt.textContent = item[1];
        placeholderSelect.appendChild(opt);
      }
      placeholderSelect.value = state.placeholder;
      placeholderSelect.addEventListener('change', () => {
        state.placeholder = placeholderSelect.value;
        saveSqlOptions(state);
        render();
      });
      placeholderLabel.appendChild(placeholderSelect);
      controls.appendChild(placeholderLabel);
      hasControls = true;
    }
    if (config.showQuote) {
      const quoteLabel = document.createElement('label');
      quoteLabel.className = 'pdmaas-sql-related';
      quoteLabel.append(document.createTextNode('标识符引用'));
      const quoteSelect = document.createElement('select');
      quoteSelect.className = 'pdmaas-sql-option-select';
      for (const item of [['', '无'], ['backtick', '`name`（MySQL）'], ['double', '"name"（PostgreSQL/Oracle）']]) {
        const opt = document.createElement('option');
        opt.value = item[0];
        opt.textContent = item[1];
        quoteSelect.appendChild(opt);
      }
      quoteSelect.value = state.quote;
      quoteSelect.addEventListener('change', () => {
        state.quote = quoteSelect.value;
        saveSqlOptions(state);
        render();
      });
      quoteLabel.appendChild(quoteSelect);
      controls.appendChild(quoteLabel);
      hasControls = true;
    }
    const note = document.createElement('div');
    note.className = 'pdmaas-sql-note';
    note.hidden = true;
    const warning = document.createElement('div');
    warning.className = 'pdmaas-sql-warning';
    warning.hidden = true;
    const sqlBox = document.createElement('textarea');
    sqlBox.className = 'pdmaas-sql-output';
    sqlBox.readOnly = true;
    sqlBox.spellcheck = false;
    sqlBox.wrap = 'off';

    const foot = document.createElement('div');
    foot.className = 'pdmaas-sql-footer';
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'pdmaas-sql-copy';
    copyBtn.textContent = '复制 SQL';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pdmaas-sql-done';
    closeBtn.textContent = '关闭';
    closeBtn.addEventListener('click', closeModal);
    foot.append(copyBtn, closeBtn);

    if (hasControls) body.appendChild(controls);
    body.append(note, warning, sqlBox);
    dialog.append(header, body, foot);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    currentModal = overlay;

    function render() {
      const result = config.render ? config.render(state) : config;
      sqlBox.value = result.sql || '';
      note.hidden = !result.note;
      note.textContent = result.note || '';
      warning.hidden = !(result.warnings && result.warnings.length);
      warning.textContent = (result.warnings || []).join('；');
      copyBtn.disabled = !result.sql;
      copyBtn.textContent = '复制 SQL';
    }

    copyBtn.addEventListener('click', () => {
      if (!sqlBox.value) return;
      Promise.resolve().then(() => copyText(sqlBox.value)).then(() => {
        copyBtn.textContent = '已复制';
      }).catch(error => {
        copyBtn.textContent = '复制失败';
        console.warn('SQL 复制失败', error);
      });
    });
    bindModalKeyboard(overlay, dialog);
    render();
    overlay.tabIndex = -1;
    overlay.focus();
  }

  function openSettingsModal() {
    closeModal();
    const visibility = loadButtonVisibility();
    const sqlOptions = loadSqlOptions();
    const overlay = document.createElement('div');
    overlay.id = 'pdmaas-sql-modal';
    overlay.addEventListener('mousedown', e => e.stopPropagation());
    overlay.addEventListener('click', e => {
      e.stopPropagation();
      if (e.target === overlay) closeModal();
    });
    const dialog = document.createElement('div');
    dialog.className = 'pdmaas-sql-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', '工具条与 SQL 设置');
    dialog.addEventListener('mousedown', e => e.stopPropagation());

    const header = document.createElement('div');
    header.className = 'pdmaas-sql-header';
    const title = document.createElement('div');
    title.className = 'pdmaas-sql-title';
    title.textContent = '工具条与 SQL 设置';
    const closeIcon = document.createElement('button');
    closeIcon.type = 'button';
    closeIcon.className = 'pdmaas-sql-close';
    closeIcon.textContent = '×';
    closeIcon.title = '关闭';
    closeIcon.addEventListener('click', closeModal);
    header.append(title, closeIcon);

    const body = document.createElement('div');
    body.className = 'pdmaas-sql-body';
    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'pdmaas-settings-section';
    sectionTitle.textContent = '显示工具条按钮';
    const grid = document.createElement('div');
    grid.className = 'pdmaas-settings-grid';
    for (const item of TOOLBAR_BUTTONS) {
      const label = document.createElement('label');
      label.className = 'pdmaas-sql-related';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'pdmaas-sql-related-check';
      checkbox.checked = visibility[item[0]] !== false;
      checkbox.addEventListener('change', () => {
        visibility[item[0]] = checkbox.checked;
        saveButtonVisibility(visibility);
        applyToolbarVisibility();
      });
      label.append(checkbox, document.createTextNode(item[1]));
      grid.appendChild(label);
    }

    const sqlSectionTitle = document.createElement('div');
    sqlSectionTitle.className = 'pdmaas-settings-section';
    sqlSectionTitle.textContent = 'SQL 默认选项';
    const sqlRow = document.createElement('div');
    sqlRow.className = 'pdmaas-sql-controls';
    const schemaLabel = document.createElement('label');
    schemaLabel.className = 'pdmaas-sql-related';
    const schemaCheck = document.createElement('input');
    schemaCheck.type = 'checkbox';
    schemaCheck.className = 'pdmaas-sql-related-check';
    schemaCheck.checked = sqlOptions.schema;
    schemaCheck.addEventListener('change', () => {
      sqlOptions.schema = schemaCheck.checked;
      saveSqlOptions(sqlOptions);
    });
    schemaLabel.append(schemaCheck, document.createTextNode('带 schema 前缀'));
    sqlRow.appendChild(schemaLabel);

    const placeholderLabel = document.createElement('label');
    placeholderLabel.className = 'pdmaas-sql-related';
    placeholderLabel.append(document.createTextNode('占位符'));
    const placeholderSelect = document.createElement('select');
    placeholderSelect.className = 'pdmaas-sql-option-select';
    for (const pair of [['?', '?'], [':name', ':name'], ['#{name}', '#{name}']]) {
      const opt = document.createElement('option');
      opt.value = pair[0];
      opt.textContent = pair[1];
      placeholderSelect.appendChild(opt);
    }
    placeholderSelect.value = sqlOptions.placeholder;
    placeholderSelect.addEventListener('change', () => {
      sqlOptions.placeholder = placeholderSelect.value;
      saveSqlOptions(sqlOptions);
    });
    placeholderLabel.appendChild(placeholderSelect);
    sqlRow.appendChild(placeholderLabel);

    const quoteLabel = document.createElement('label');
    quoteLabel.className = 'pdmaas-sql-related';
    quoteLabel.append(document.createTextNode('引用'));
    const quoteSelect = document.createElement('select');
    quoteSelect.className = 'pdmaas-sql-option-select';
    for (const pair of [['', '无'], ['backtick', '反引号 `'], ['double', '双引号 "']]) {
      const opt = document.createElement('option');
      opt.value = pair[0];
      opt.textContent = pair[1];
      quoteSelect.appendChild(opt);
    }
    quoteSelect.value = sqlOptions.quote;
    quoteSelect.addEventListener('change', () => {
      sqlOptions.quote = quoteSelect.value;
      saveSqlOptions(sqlOptions);
    });
    quoteLabel.appendChild(quoteSelect);
    sqlRow.appendChild(quoteLabel);

    const tip = document.createElement('div');
    tip.className = 'pdmaas-settings-tip';
    tip.textContent = '按钮显示立即生效；SQL 默认选项会在下次打开 SQL 弹窗时使用。';

    body.append(sectionTitle, grid, sqlSectionTitle, sqlRow, tip);

    const foot = document.createElement('div');
    foot.className = 'pdmaas-sql-footer';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'pdmaas-sql-done';
    resetBtn.textContent = '恢复默认';
    resetBtn.addEventListener('click', () => {
      saveButtonVisibility(defaultButtonVisibility());
      saveSqlOptions({ schema: false, placeholder: '?', quote: '' });
      applyToolbarVisibility();
      openSettingsModal();
    });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pdmaas-sql-copy';
    closeBtn.textContent = '完成';
    closeBtn.addEventListener('click', closeModal);
    foot.append(resetBtn, closeBtn);

    dialog.append(header, body, foot);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    currentModal = overlay;
    bindModalKeyboard(overlay, dialog);
    overlay.tabIndex = -1;
    overlay.focus();
  }

  function install() {
    let warnedMissingAnchor = false;
    function mount() {
      document.querySelectorAll(selector).forEach(toolbar => {
        const icon = toolbar.querySelector('.icon-magic-stick');
        if (!icon) {
          if (!warnedMissingAnchor) {
            warnedMissingAnchor = true;
            console.warn('pdmaas-patch: 未找到画布工具条锚点，当前 PDMaas 版本可能不兼容');
          }
          return;
        }
        const bar = customToolbarFor(toolbar, true);
        if (!bar) return;
        if (!bar.querySelector('.pdmaas-sql-control')) {
          const control = document.createElement('span');
          control.className = 'pdmaas-sql-control';
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'pdmaas-sql-btn';
          button.innerHTML = ICONS.sql;
          button.dataset.tip = '生成SQL：以选中表为驱动表生成关联查询';
          button.setAttribute('aria-label', '生成SQL');
          const status = document.createElement('span');
          status.className = 'pdmaas-sql-status';
          status.hidden = true;
          control.append(button, status);
          const beauty = bar.querySelector('.pdmaas-beautify-control');
          if (beauty) beauty.after(control);
          else bar.appendChild(control);
          const hideStatus = () => { status.hidden = true; };
          button.addEventListener('mousedown', e => e.stopPropagation());
          button.addEventListener('click', e => {
            e.stopPropagation();
            const live = canvasProps(toolbar);
            const graph = live && typeof live.getGraph === 'function' ? live.getGraph() : null;
            if (!graph) {
              status.textContent = '画布尚未就绪';
              status.hidden = false;
              setTimeout(hideStatus, 3000);
              return;
            }
            const selection = collectSelection(graph);
            if (!selection.selectedTables.length) {
              status.textContent = '请先在画布中选中表';
              status.hidden = false;
              setTimeout(hideStatus, 3000);
              return;
            }
            status.hidden = true;
            openSqlModal(selection);
          });
        }
        if (!bar.querySelector('.pdmaas-extra-control')) {
          const extra = document.createElement('span');
          extra.className = 'pdmaas-extra-control';
          const status = document.createElement('span');
          status.className = 'pdmaas-extra-status';
          status.hidden = true;
          let statusTimer;
          const showStatus = text => {
            status.textContent = text;
            status.hidden = false;
            clearTimeout(statusTimer);
            statusTimer = setTimeout(() => { status.hidden = true; }, 4000);
          };
          const defs = [
            { kind: 'copy', label: '复制表名', tip: '复制表名：复制选中表的表名', modalTitle: '' },
            { kind: 'query', label: '查询语句', tip: '查询语句：生成 SELECT * FROM 表名', modalTitle: '查询语句' },
            { kind: 'delete', label: '删除语句', tip: '删除语句：按主键或唯一索引生成 DELETE', modalTitle: '删除语句' },
            { kind: 'update', label: '更新语句', tip: '更新语句：按主键或唯一索引生成 UPDATE', modalTitle: '更新语句' },
            { kind: 'insert', label: '插入语句', tip: '插入语句：生成 INSERT，自动填入默认值', modalTitle: '插入语句' }
          ];
          for (const def of defs) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'pdmaas-extra-btn';
            b.innerHTML = ICONS[def.kind];
            b.dataset.kind = def.kind;
            b.dataset.tip = def.tip;
            b.setAttribute('aria-label', def.label);
            b.addEventListener('mousedown', e => e.stopPropagation());
            b.addEventListener('click', e => {
              e.stopPropagation();
              const live = canvasProps(toolbar);
              const graph = live && typeof live.getGraph === 'function' ? live.getGraph() : null;
              if (!graph) {
                showStatus('画布尚未就绪');
                return;
              }
              const selection = collectSelection(graph);
              const tables = selection.selectedTables;
              if (!tables.length) {
                showStatus('请先在画布中选中表');
                return;
              }
              if (def.kind === 'copy') {
                const names = tables.map(t => t.defKey);
                Promise.resolve().then(() => copyText(names.join('\n'))).then(() => {
                  showStatus(names.length === 1 ? '已复制：' + names[0] : '已复制 ' + names.length + ' 个表名');
                }).catch(() => showStatus('复制失败'));
                return;
              }
              status.hidden = true;
              const suffix = tables.length === 1 ? tables[0].defKey : tables[0].defKey + ' 等 ' + tables.length + ' 张表';
              openPreviewModal({
                title: def.modalTitle + ' · ' + suffix,
                showSchema: true,
                showPlaceholder: def.kind !== 'query',
                showQuote: true,
                render: options => generateStatements(def.kind, tables, options)
              });
            });
            extra.appendChild(b);
          }
          extra.appendChild(status);
          bar.appendChild(extra);
        }
        if (!bar.querySelector('.pdmaas-settings-control')) {
          const settingsControl = document.createElement('span');
          settingsControl.className = 'pdmaas-settings-control';
          const settingsButton = document.createElement('button');
          settingsButton.type = 'button';
          settingsButton.className = 'pdmaas-extra-btn pdmaas-settings-btn';
          settingsButton.innerHTML = ICONS.settings;
          settingsButton.dataset.kind = 'settings';
          settingsButton.dataset.tip = '设置：自定义工具条按钮和 SQL 默认选项';
          settingsButton.setAttribute('aria-label', '工具条与 SQL 设置');
          settingsButton.addEventListener('mousedown', e => e.stopPropagation());
          settingsButton.addEventListener('click', e => {
            e.stopPropagation();
            openSettingsModal();
          });
          settingsControl.appendChild(settingsButton);
          bar.appendChild(settingsControl);
        }
        applyToolbarVisibility();
      });
    }
    let frame;
    new MutationObserver(mutations => {
      let hit = false;
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.matches && (n.matches(selector) || n.matches('.icon-magic-stick') || n.matches('.' + toolbarClass + '-item'))) { hit = true; break; }
          if (n.querySelector && n.querySelector(selector + ', .icon-magic-stick')) { hit = true; break; }
        }
        if (!hit) {
          for (const n of m.removedNodes) {
            if (n.nodeType !== 1) continue;
            if (n.matches && (n.matches('.' + customToolbarClass) || n.matches('.pdmaas-sql-control'))) { hit = true; break; }
            if (n.querySelector && n.querySelector('.' + customToolbarClass + ', .pdmaas-sql-control')) { hit = true; break; }
          }
        }
        if (hit) break;
      }
      if (!hit || frame) return;
      frame = requestAnimationFrame(() => { frame = 0; mount(); });
    }).observe(document.body, { childList: true, subtree: true });
    mount();
  }

  return {
    install, generateSelectSql, collectSelection, buildScope,
    resolveRowKey, formatDefaultValue, generateQuerySql, generateDeleteSql,
    generateUpdateSql, generateInsertSql, generateStatements,
    loadButtonVisibility, saveButtonVisibility, defaultButtonVisibility
  };
});
