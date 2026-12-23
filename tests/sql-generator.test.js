const assert = require('assert');
const path = require('path');
const gen = require(path.join(__dirname, '..', 'assets', 'sql-generator.js'));
const button = require(path.join(__dirname, '..', 'assets', 'sql-button.js'));

// Generator works standalone without DOM/localStorage
assert.strictEqual(typeof gen.generateSelectSql, 'function');
assert.strictEqual(typeof gen.generateStatements, 'function');

const t1 = {
  id: 't1', defKey: 'orders', schemaName: 'shop',
  fields: [
    { id: 'o1', defKey: 'id', primaryKey: 1, autoIncrement: 1 },
    { id: 'o2', defKey: 'user_id', primaryKey: 0, notNull: 1 }
  ],
  indexes: []
};
const t2 = {
  id: 't2', defKey: 'users', schemaName: 'shop',
  fields: [{ id: 'u1', defKey: 'id', primaryKey: 1 }],
  indexes: []
};
const relations = [{ source: { tableId: 't1', fieldId: 'o2' }, target: { tableId: 't2', fieldId: 'u1' } }];
const options = { tables: [t1, t2], relations, drivingTableId: 't1', schema: true, quote: 'backtick' };

const direct = gen.generateSelectSql(options);
const viaButton = button.generateSelectSql(options);
assert.deepStrictEqual(viaButton, direct);
assert.ok(direct.sql.includes('LEFT JOIN `shop`.`users` AS t2'));
assert.ok(direct.sql.includes('ON t1.`user_id` = t2.`id`'));

const del = gen.generateStatements('delete', [t1]);
assert.strictEqual(del.sql, 'DELETE FROM orders\nWHERE id = ?;');

// explicit row key selection among primary key and unique indexes
const keyed = {
  id: 'k1', defKey: 't_keyed',
  fields: [
    { id: 'kf1', defKey: 'id', primaryKey: 1, autoIncrement: 1 },
    { id: 'kf2', defKey: 'code', primaryKey: 0, notNull: 1 },
    { id: 'kf3', defKey: 'name', primaryKey: 0, notNull: 1 }
  ],
  indexes: [
    { id: 'idx-c', defKey: 'uk_code', type: 'UNIQUE', fields: [{ fieldId: 'kf2' }] },
    { id: 'idx-n', defKey: 'uk_name', type: 'UNIQUE', fields: [{ fieldId: 'kf3' }] }
  ]
};
const allKeys = gen.listRowKeys(keyed);
assert.strictEqual(allKeys.length, 3);
assert.strictEqual(allKeys[0].id, 'pk');
const ukCode = allKeys.find(k => k.name === 'uk_code');
assert.strictEqual(gen.resolveRowKey(keyed).fields[0].defKey, 'id');
assert.strictEqual(gen.resolveRowKey(keyed, { keyId: ukCode.id }).fields[0].defKey, 'code');
assert.strictEqual(
  gen.generateStatements('delete', [keyed], { keyId: ukCode.id }).sql,
  'DELETE FROM t_keyed\nWHERE code = ?;'
);
assert.strictEqual(
  gen.generateStatements('update', [keyed], { keyId: 'pk' }).sql.includes('WHERE id = ?'),
  true
);
// Unknown keyId falls back to default key
assert.strictEqual(gen.resolveRowKey(keyed, { keyId: 'missing' }).kind, 'PRIMARY KEY');
assert.strictEqual(typeof button.listRowKeys, 'function');

// field selection for insert/update
assert.strictEqual(
  gen.generateStatements('insert', [t1], { fields: ['user_id'] }).sql,
  'INSERT INTO orders\n  (user_id)\nVALUES\n  (?);'
);
assert.strictEqual(
  gen.generateStatements('update', [t1], { fields: ['user_id'] }).sql,
  'UPDATE orders\nSET\n  user_id = ?\nWHERE id = ?;'
);
const emptySelection = gen.generateStatements('insert', [t1], { fields: [] });
assert.strictEqual(emptySelection.sql, '');
assert.ok(emptySelection.warnings[0].includes('未选择'));

// batch INSERT rows
const batch2 = gen.generateStatements('insert', [t1], { batchRows: 3, fields: ['user_id'] }).sql;
assert.strictEqual(batch2, 'INSERT INTO orders\n  (user_id)\nVALUES\n  (?),\n  (?),\n  (?);');
assert.strictEqual(gen.generateStatements('insert', [t1], { batchRows: 0, fields: ['user_id'] }).sql.includes('(?),\n'), false);

// bracket identifier quote and escaping
assert.strictEqual(
  gen.generateStatements('query', [{ ...t1, defKey: 'a]b' }], { quote: 'bracket' }).sql,
  'SELECT * FROM [a]]b];'
);

// join type and skipUnrelated for SELECT generator
const t3 = { id: 't3', defKey: 'unrelated', fields: [{ id: 'x1', defKey: 'id' }], indexes: [] };
const rel2 = [
  { source: { tableId: 't1', fieldId: 'o2' }, target: { tableId: 't2', fieldId: 'u1' } }
];
const inner = gen.generateSelectSql({
  tables: [t1, t2, t3], relations: rel2, drivingTableId: 't1', joinType: 'INNER'
});
assert.ok(inner.sql.includes('INNER JOIN users AS t2'));
assert.ok(!inner.sql.includes('LEFT JOIN'));
assert.ok(inner.sql.includes('CROSS JOIN unrelated'));

const skipped = gen.generateSelectSql({
  tables: [t1, t2, t3], relations: rel2, drivingTableId: 't1', skipUnrelated: true
});
assert.ok(skipped.sql.includes('LEFT JOIN users AS t2'));
assert.ok(!skipped.sql.includes('unrelated AS'));
assert.ok(!skipped.sql.includes('t3.'));
assert.strictEqual(skipped.tables.length, 2);
assert.ok(skipped.warnings.some(w => w.includes('跳过') && w.includes('unrelated')));

// SELECT with WHERE by key
const q = gen.generateStatements('query', [keyed], { whereKey: true, keyId: ukCode.id }).sql;
assert.strictEqual(q, 'SELECT * FROM t_keyed\nWHERE code = ?;');
assert.ok(gen.generateStatements('query', [keyed]).sql.indexOf('WHERE') === -1);

// INSERT required-only mode
const mixed = {
  id: 'mix', defKey: 't_mix',
  fields: [
    { id: 'mf1', defKey: 'id', primaryKey: 1, autoIncrement: 1, notNull: 1 },
    { id: 'mf2', defKey: 'required_col', primaryKey: 0, notNull: 1 },
    { id: 'mf3', defKey: 'optional_col', primaryKey: 0, notNull: 0 },
    { id: 'mf4', defKey: 'with_default', primaryKey: 0, notNull: 0, defaultValue: '7', baseDataType: 'INT' }
  ],
  indexes: []
};
assert.strictEqual(
  gen.generateStatements('insert', [mixed], { insertMode: 'required' }).sql,
  'INSERT INTO t_mix\n  (required_col, with_default)\nVALUES\n  (?, 7);'
);
assert.ok(gen.generateStatements('insert', [mixed]).sql.includes('optional_col'));

// LIMIT for select
const limited = gen.generateSelectSql({ tables: [t1], relations: [], drivingTableId: 't1', limit: 50 });
assert.ok(limited.sql.endsWith('LIMIT 50;'));
const noLimit = gen.generateSelectSql({ tables: [t1], relations: [], drivingTableId: 't1', limit: 0 });
assert.ok(!noLimit.sql.includes('LIMIT'));

// CREATE TABLE DDL generation
const ddlTable = {
  id: 'ddl1', defKey: 't_order_ddl', defName: '订单表', schemaName: 'shop',
  fields: [
    { id: 'df1', defKey: 'id', dbDataType: 'INT', primaryKey: 1, autoIncrement: 1, notNull: 1, defName: '主键' },
    { id: 'df2', defKey: 'code', dbDataType: 'VARCHAR', dataLen: 50, primaryKey: 0, notNull: 1, defaultValue: 'X', defName: "编码's" },
    { id: 'df3', defKey: 'amount', dbDataType: 'DECIMAL', dataLen: 10, numScale: 2, primaryKey: 0, notNull: 0 },
    { id: 'df4', defKey: 'created_at', dbDataType: 'DATETIME', defaultValue: 'CURRENT_TIMESTAMP', defName: 'created_at' }
  ],
  indexes: [
    { id: 'di1', defKey: 'uk_code_ddl', type: 'UNIQUE', fields: [{ fieldId: 'df2' }] },
    { id: 'di2', defKey: 'idx_code_ddl', type: 'NORMAL', fields: [{ fieldId: 'df2', sortType: 'DESC' }] },
    { id: 'di3', defKey: 'PRIMARY', type: 'PRIMARY', fields: [{ fieldId: 'df1' }] }
  ]
};
const ddl = gen.generateStatements('ddl', [ddlTable]).sql;
assert.ok(ddl.startsWith('CREATE TABLE t_order_ddl (\n  id INT NOT NULL AUTO_INCREMENT'));
assert.ok(ddl.includes('code VARCHAR(50) NOT NULL DEFAULT \'X\' COMMENT \'编码\'\'s\''));
assert.ok(ddl.includes('amount DECIMAL(10, 2)'));
assert.ok(ddl.includes('created_at DATETIME DEFAULT CURRENT_TIMESTAMP'));
assert.ok(ddl.includes('PRIMARY KEY (id)'));
assert.ok(ddl.includes('UNIQUE KEY uk_code_ddl (code)'));
assert.ok(ddl.includes('KEY idx_code_ddl (code DESC)'));
assert.ok(!ddl.includes('UNIQUE KEY PRIMARY'));
assert.ok(ddl.endsWith(') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=\'订单表\';'));
assert.ok(!ddl.includes('created_at` COMMENT'));
const ddlNoComment = gen.generateStatements('ddl', [ddlTable], { comments: false }).sql;
assert.ok(!ddlNoComment.includes('COMMENT'));
const ddlFormatted = gen.generateStatements('ddl', [ddlTable], { schema: true, quote: 'backtick', comments: false }).sql;
assert.ok(ddlFormatted.startsWith('CREATE TABLE `shop`.`t_order_ddl` ('));
assert.ok(ddlFormatted.includes('`id` INT NOT NULL AUTO_INCREMENT'));
assert.strictEqual(typeof button.generateDdlSql, 'function');

// duplicate SELECT result column names get unique aliases
const dupA = { id: 'da', defKey: 'a_dup', fields: [{ id: 'da1', defKey: 'id' }, { id: 'da2', defKey: 't1_id' }], indexes: [] };
const dupB = { id: 'db', defKey: 'b_dup', fields: [{ id: 'db1', defKey: 'id' }, { id: 'db2', defKey: 'id' }], indexes: [] };
const dupSql = gen.generateSelectSql({
  tables: [dupA, dupB], relations: [], drivingTableId: 'da'
}).sql;
const selectLines = dupSql.split('\n').filter(l => l.trim().startsWith('t')).map(l => l.trim());
assert.strictEqual(selectLines.length, 4);
// Extract output column names after AS when present, else after dot
const names = selectLines.map(l => {
  const asMatch = l.match(/\sAS\s([^\s,;]+)$/);
  if (asMatch) return asMatch[1].toLowerCase();
  const dotMatch = l.match(/\.([^\s,;]+),?$/);
  return (dotMatch ? dotMatch[1].replace(',', '') : l).toLowerCase();
});
assert.strictEqual(new Set(names).size, names.length, 'output column names must be unique: ' + names.join(','));
assert.ok(dupSql.includes('t1.id AS t1_id_2')); // avoids collision with original t1_id field
assert.ok(dupSql.includes('t2.id AS t2_id'));
assert.ok(dupSql.includes('t2.id AS t2_id_2') || dupSql.includes('t2.id AS t2_id_3') || dupSql.includes('t2.id AS t2_id'));

// duplicate metadata fields do not produce duplicate INSERT or DDL columns
const dupMeta = {
  id: 'dm', defKey: 'dm_table',
  fields: [
    { id: 'x1', defKey: 'id', primaryKey: 1 },
    { id: 'x2', defKey: 'name' },
    { id: 'x3', defKey: 'name' }
  ],
  indexes: []
};
const dmInsert = gen.generateStatements('insert', [dupMeta]).sql;
assert.ok(!dmInsert.includes('name, name'));
assert.ok(dmInsert.includes('(id, name)'));
const dmDdl = gen.generateStatements('ddl', [dupMeta]).sql;
assert.strictEqual((dmDdl.match(/\bname\b/g) || []).length, 1);

// related-only field mode and extra WHERE
const selA = {
  id: 'sa', defKey: 'a_rel', fields: [
    { id: 'fa_id', defKey: 'id', primaryKey: 1 },
    { id: 'fa_fk', defKey: 'b_id' },
    { id: 'fa_x', defKey: 'unused_a' }
  ]
};
const selB = {
  id: 'sb', defKey: 'b_rel', fields: [
    { id: 'fb_id', defKey: 'id', primaryKey: 1 },
    { id: 'fb_n', defKey: 'name_b' }
  ]
};
const selRel = [{ source: { tableId: 'sa', fieldId: 'fa_fk' }, target: { tableId: 'sb', fieldId: 'fb_id' } }];
const relatedSelect = gen.generateSelectSql({
  tables: [selA, selB], relations: selRel, drivingTableId: 'sa', selectMode: 'related',
  extraWhere: 't1.b_id > 10;', limit: 5
});
assert.ok(!relatedSelect.sql.includes('unused_a'));
assert.ok(!relatedSelect.sql.includes('name_b'));
assert.ok(relatedSelect.sql.includes('t1.b_id'));
assert.ok(relatedSelect.sql.includes('WHERE (t1.b_id > 10)\nLIMIT 5;'));
assert.ok(relatedSelect.sql.includes('ON t1.b_id = t2.id'));
const allFieldsSelect = gen.generateSelectSql({
  tables: [selA, selB], relations: selRel, drivingTableId: 'sa'
});
assert.ok(allFieldsSelect.sql.includes('unused_a'));
assert.ok(allFieldsSelect.sql.includes('name_b'));

console.log('sql-generator tests passed');
