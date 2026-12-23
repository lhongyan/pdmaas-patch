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

console.log('sql-generator tests passed');
