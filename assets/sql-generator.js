(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PDMAASQueryGenerator = factory();
})(globalThis, function () {
  'use strict';

  function fieldKey(field) {
    return field ? String(field.defKey || field.id || '') : '';
  }

  function uniqueFieldsByName(fields) {
    const seen = new Set();
    const out = [];
    for (const f of fields || []) {
      const key = f && f.defKey ? String(f.defKey) : '';
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(f);
    }
    return out;
  }

  function safeAliasPart(value) {
    const text = String(value || '').replace(/[^A-Za-z0-9_$]/g, '_');
    return text || 'col';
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

  function listRowKeys(table) {
    const fields = (table && table.fields) || [];
    const result = [];
    const primary = uniqueFieldsByName(fields).filter(f => Number(f.primaryKey) === 1 || f.primaryKey === true);
    if (primary.length) {
      result.push({
        id: 'pk',
        kind: 'PRIMARY KEY',
        name: 'PRIMARY',
        label: '主键（' + primary.map(f => f.defKey).join(', ') + '）',
        fields: primary
      });
    }
    const uniqueCandidates = [];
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
      if (ok && columns.length) {
        const idxId = idx.id || idx.defKey || columns.map(f => f.defKey).join(',');
        uniqueCandidates.push({
          id: 'uk:' + idxId,
          kind: 'UNIQUE INDEX',
          name: idx.defKey || '',
          label: '唯一索引' + (idx.defKey ? ' ' + idx.defKey : '') + '（' + columns.map(f => f.defKey).join(', ') + '）',
          fields: columns
        });
      }
    }
    uniqueCandidates.sort((a, b) => {
      const aNotNull = a.fields.every(f => Number(f.notNull) === 1);
      const bNotNull = b.fields.every(f => Number(f.notNull) === 1);
      if (aNotNull !== bNotNull) return aNotNull ? -1 : 1;
      return a.fields.length - b.fields.length;
    });
    return result.concat(uniqueCandidates);
  }

  function resolveRowKey(table, options) {
    const keys = listRowKeys(table);
    if (!keys.length) return null;
    if (options && options.keyId) {
      const chosen = keys.find(k => k.id === options.keyId);
      if (chosen) return { kind: chosen.kind, name: chosen.name, fields: chosen.fields };
    }
    const chosen = keys[0];
    return { kind: chosen.kind, name: chosen.name, fields: chosen.fields };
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
    if (quote === 'bracket') return '[' + value.split(']').join(']]') + ']';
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


  function sqlPlaceholder(field, options) {
    const style = (options && options.placeholder) || '?';
    const name = field && field.defKey || '';
    if (style === ':name') return ':' + name;
    if (style === '#{name}') return '#{' + name + '}';
    return '?';
  }

  function generateQuerySql(table, options) {
    let sql = 'SELECT * FROM ' + sqlTableRef(table, options);
    if (options && options.whereKey) {
      const key = resolveRowKey(table, options);
      if (key) {
        const where = key.fields.map(f => sqlColumn(f, options) + ' = ' + sqlPlaceholder(f, options)).join(' AND ');
        sql += '\nWHERE ' + where;
        return { sql: sql + ';', warnings: [], note: keyNote(key) };
      }
      return { sql: sql + ';', warnings: ['表 ' + table.defKey + ' 无主键或唯一索引，已生成无条件查询'], note: '' };
    }
    return { sql: sql + ';', warnings: [], note: '' };
  }

  function generateDeleteSql(table, options) {
    const key = resolveRowKey(table, options);
    if (!key) return { sql: '', warnings: ['表 ' + table.defKey + ' 无主键或唯一索引，无法生成删除语句'], note: '' };
    const where = key.fields.map(f => sqlColumn(f, options) + ' = ' + sqlPlaceholder(f, options)).join(' AND ');
    return { sql: 'DELETE FROM ' + sqlTableRef(table, options) + '\nWHERE ' + where + ';', warnings: [], note: keyNote(key) };
  }

  function filterSelectedFields(fields, options) {
    if (!options || !Array.isArray(options.fields)) return fields;
    const selected = new Set(options.fields.map(String));
    return fields.filter(f => selected.has(f.defKey));
  }

  function generateUpdateSql(table, options) {
    const key = resolveRowKey(table, options);
    if (!key) return { sql: '', warnings: ['表 ' + table.defKey + ' 无主键或唯一索引，无法生成更新语句'], note: '' };
    const keyFields = new Set(key.fields.map(f => f.defKey));
    const baseFields = uniqueFieldsByName((table.fields || []).filter(f => f && f.defKey && !keyFields.has(f.defKey) && !isAutoIncrement(f)));
    if (!baseFields.length) {
      return { sql: '', warnings: ['表 ' + table.defKey + ' 除主键或唯一索引外没有可更新字段，无法生成更新语句'], note: keyNote(key) };
    }
    const fields = filterSelectedFields(baseFields, options);
    if (!fields.length) {
      return { sql: '', warnings: ['表 ' + table.defKey + ' 未选择可更新字段，请至少选择一个字段'], note: keyNote(key) };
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
    let baseFields = uniqueFieldsByName((table.fields || []).filter(f => f && f.defKey && !isAutoIncrement(f)));
    if (!baseFields.length) return { sql: '', warnings: ['表 ' + table.defKey + ' 没有可插入字段，无法生成插入语句'], note: '' };
    if (options && options.insertMode === 'required') {
      baseFields = baseFields.filter(f => Number(f.notNull) === 1 || formatDefaultValue(f) !== null);
      if (!baseFields.length) {
        return { sql: '', warnings: ['表 ' + table.defKey + ' 没有非空或带默认值的可插入字段'], note: '' };
      }
    }
    const fields = filterSelectedFields(baseFields, options);
    if (!fields.length) return { sql: '', warnings: ['表 ' + table.defKey + ' 未选择要插入的字段，请至少选择一个字段'], note: '' };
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
    let batchRows = parseInt(options && options.batchRows, 10);
    if (!Number.isInteger(batchRows) || batchRows < 1 || batchRows > 1000) batchRows = 1;
    const rowText = '(' + values.join(', ') + ')';
    const valuesSql = Array.from({ length: batchRows }, () => rowText).join(',\n  ');
    return {
      sql: 'INSERT INTO ' + sqlTableRef(table, options) + '\n  (' + columns.join(', ') + ')\nVALUES\n  ' + valuesSql + ';',
      warnings: [],
      note: defaults.length ? '已自动填入默认值：' + defaults.join('，') : ''
    };
  }

  function ddlDataType(field) {
    let type = String(field.dbDataType || field.baseDataType || 'VARCHAR').toUpperCase().trim();
    if (type.includes('(')) return type;
    const len = Number(field.dataLen);
    const scale = Number(field.numScale);
    if (/^(DECIMAL|NUMERIC)$/.test(type) && Number.isFinite(len) && len > 0) {
      return Number.isInteger(scale) && scale >= 0 ? type + '(' + len + ', ' + scale + ')' : type + '(' + len + ')';
    }
    if (/^(VARCHAR|CHAR|NVARCHAR|NCHAR|VARBINARY|BINARY)$/.test(type) && Number.isFinite(len) && len > 0) {
      return type + '(' + len + ')';
    }
    return type;
  }

  function ddlQuoteLiteral(text) {
    return "'" + String(text).replace(/'/g, "''") + "'";
  }

  function generateDdlSql(table, options) {
    const fields = uniqueFieldsByName(((table && table.fields) || []).filter(f => f && f.defKey));
    if (!fields.length) return { sql: '', warnings: ['表 ' + (table && table.defKey || '') + ' 没有字段，无法生成建表语句'], note: '' };
    const includeComments = !options || options.comments !== false;
    const lines = fields.map(f => {
      const parts = [sqlColumn(f, options), ddlDataType(f)];
      if (Number(f.notNull) === 1) parts.push('NOT NULL');
      if (isAutoIncrement(f)) parts.push('AUTO_INCREMENT');
      const literal = formatDefaultValue(f);
      if (literal !== null && !isAutoIncrement(f)) parts.push('DEFAULT ' + literal);
      const commentRaw = f.intro || f.defName || '';
      const comment = String(commentRaw).trim();
      if (includeComments && comment && comment !== f.defKey) parts.push('COMMENT ' + ddlQuoteLiteral(comment));
      return '  ' + parts.join(' ');
    });
    const pkFields = fields.filter(f => Number(f.primaryKey) === 1 || f.primaryKey === true);
    if (pkFields.length) {
      lines.push('  PRIMARY KEY (' + pkFields.map(f => sqlColumn(f, options)).join(', ') + ')');
    }

    const warnings = [];
    let indexCount = 0;
    for (const idx of (table && table.indexes) || []) {
      const type = String(idx && idx.type || '').toUpperCase();
      if (type === 'PRIMARY' || String(idx && idx.defKey || '').toUpperCase() === 'PRIMARY') continue;
      const rawColumns = (idx && idx.fields) || [];
      if (!rawColumns.length) continue;
      const columns = [];
      let valid = true;
      for (const item of rawColumns) {
        const fieldId = item && item.fieldId;
        const fieldDefKey = item && (item.fieldDefKey || item.defKey);
        const f = fields.find(x => (fieldId && String(x.id) === String(fieldId)) || (fieldDefKey && x.defKey === fieldDefKey));
        if (!f) {
          valid = false;
          break;
        }
        columns.push(sqlColumn(f, options) + (String(item && item.sortType || '').toUpperCase() === 'DESC' ? ' DESC' : ''));
      }
      if (!valid) {
        warnings.push('表 ' + table.defKey + ' 的索引 ' + (idx.defKey || '') + ' 存在无法定位的字段，已跳过');
        continue;
      }
      const indexName = idx.defKey || ('idx_' + table.defKey + '_' + (indexCount + 1));
      const keyType = type === 'UNIQUE' ? 'UNIQUE KEY' : type === 'FULLTEXT' ? 'FULLTEXT KEY' : 'KEY';
      lines.push('  ' + keyType + ' ' + sqlIdent(indexName, options) + ' (' + columns.join(', ') + ')');
      indexCount++;
    }

    const tableCommentRaw = table.intro || (table.defName && table.defName !== table.defKey ? table.defName : '');
    const tableComment = String(tableCommentRaw || '').trim();
    let tableOptions = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    if (includeComments && tableComment) tableOptions += ' COMMENT=' + ddlQuoteLiteral(tableComment);
    const sql = 'CREATE TABLE ' + sqlTableRef(table, options) + ' (\n' + lines.join(',\n') + '\n)' + tableOptions + ';';
    return { sql, warnings, note: '包含 ' + fields.length + ' 个字段、' + indexCount + ' 个索引' };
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
      else if (kind === 'ddl') r = generateDdlSql(t, options);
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
    const relationFields = new Map();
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
      if (!relationFields.has(st.id)) relationFields.set(st.id, new Set());
      if (!relationFields.has(tt.id)) relationFields.set(tt.id, new Set());
      for (const key of [String(r.source.fieldId), sk]) relationFields.get(st.id).add(key);
      for (const key of [String(r.target.fieldId), tk]) relationFields.get(tt.id).add(key);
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
      if (input.skipUnrelated) {
        warnings.push('跳过与驱动表无关联关系的表 ' + next.defKey);
        continue;
      }
      queue.push(next.id);
      joins.push({ tableId: next.id, condition: '', cross: true });
      warnings.push('表 ' + next.defKey + ' 与驱动表无关联关系，使用 CROSS JOIN');
    }
    const includedIds = new Set([driving.id]);
    for (const j of joins) {
      if (!j.cross || !input.skipUnrelated) includedIds.add(j.tableId);
    }
    const columnEntries = [];
    for (const t of ordered) {
      if (!includedIds.has(t.id)) continue;
      const alias = aliases.get(t.id);
      let fieldObjects = t.fields || [];
      if (input.selectMode === 'related' && fieldObjects.length) {
        const relatedSet = relationFields.get(t.id) || new Set();
        const matched = fieldObjects.filter(f => f && (Number(f.primaryKey) === 1 || relatedSet.has(String(f.id)) || relatedSet.has(String(f.defKey))));
        if (matched.length) fieldObjects = matched;
        else warnings.push('表 ' + t.defKey + ' 未匹配到主键或关联字段，已保留原字段列表');
      }
      const fields = fieldObjects.map(fieldKey).filter(Boolean);
      if (!fields.length) {
        columnEntries.push({ alias, base: null, text: alias + '.*' });
        continue;
      }
      for (const f of fields) columnEntries.push({ alias, base: f, text: alias + '.' + sqlIdent(f, input) });
    }
    const labelCounts = new Map();
    const reservedLabels = new Set();
    for (const entry of columnEntries) {
      if (!entry.base) continue;
      const key = entry.base.toLowerCase();
      labelCounts.set(key, (labelCounts.get(key) || 0) + 1);
      reservedLabels.add(key);
    }
    const usedLabels = new Set();
    const columns = [];
    for (const entry of columnEntries) {
      if (!entry.base || input.dedupeColumns === false) {
        columns.push('  ' + entry.text);
        continue;
      }
      const key = entry.base.toLowerCase();
      if ((labelCounts.get(key) || 0) <= 1) {
        usedLabels.add(key);
        columns.push('  ' + entry.text);
        continue;
      }
      const baseAlias = safeAliasPart(entry.alias || 't') + '_' + safeAliasPart(entry.base);
      let candidate = baseAlias;
      let n = 2;
      while (reservedLabels.has(candidate.toLowerCase()) || usedLabels.has(candidate.toLowerCase())) {
        candidate = baseAlias + '_' + n;
        n++;
      }
      usedLabels.add(candidate.toLowerCase());
      columns.push('  ' + entry.text + ' AS ' + candidate);
    }
    const tableRef = t => sqlTableRef(t, input) + ' AS ' + aliases.get(t.id);
    const joinClause = input.joinType === 'INNER' ? 'INNER JOIN' : 'LEFT JOIN';
    let sql = 'SELECT\n' + columns.join(',\n') + '\nFROM ' + tableRef(driving);
    for (const j of joins) {
      const t = tableById.get(j.tableId);
      if (!t) continue;
      if (j.cross) sql += '\nCROSS JOIN ' + tableRef(t);
      else sql += '\n' + joinClause + ' ' + tableRef(t) + '\n  ON ' + j.condition;
    }
    const extraWhere = String(input.extraWhere || '').trim().replace(/;+\s*$/, '');
    if (extraWhere) sql += '\nWHERE (' + extraWhere + ')';
    const limit = Number(input.limit);
    if (Number.isInteger(limit) && limit > 0 && limit <= 100000) sql += '\nLIMIT ' + limit;
    sql += ';';
    return {
      sql,
      warnings,
      drivingTableId: driving.id,
      tables: ordered
        .filter(t => includedIds.has(t.id))
        .map(t => ({ id: t.id, defKey: t.defKey, alias: aliases.get(t.id) }))
    };
  }


  return {
    fieldKey,
    formatDefaultValue,
    listRowKeys,
    resolveRowKey,
    generateSelectSql,
    generateQuerySql,
    generateDeleteSql,
    generateUpdateSql,
    generateInsertSql,
    generateDdlSql,
    generateStatements
  };
});
