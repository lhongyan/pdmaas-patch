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

console.log('sql-generator tests passed');
