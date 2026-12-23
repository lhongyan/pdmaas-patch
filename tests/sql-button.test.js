const assert = require('assert');
const path = require('path');
const mod = require(path.join(__dirname, '..', 'assets', 'sql-button.js'));

const project = {
  id: 'p1',
  defKey: 't_ds_project',
  fields: [
    { id: 'f1', defKey: 'id', baseDataType: 'INT', primaryKey: 1, autoIncrement: 1 },
    { id: 'f2', defKey: 'code', baseDataType: 'BIGINT', primaryKey: 0, defaultValue: null },
    { id: 'f3', defKey: 'name', baseDataType: 'VARCHAR', primaryKey: 0, defaultValue: 'x' },
    { id: 'f4', defKey: 'flag', baseDataType: 'TINYINT', primaryKey: 0, defaultValue: '1' },
    { id: 'f5', defKey: 'note', baseDataType: 'VARCHAR', primaryKey: 0, defaultValue: "a'b" },
    { id: 'f6', defKey: 'created_at', baseDataType: 'DATETIME', primaryKey: 0, defaultValue: 'CURRENT_TIMESTAMP' }
  ],
  indexes: []
};

const uniqueOnly = {
  id: 'u1',
  defKey: 't_unique_only',
  fields: [
    { id: 'u_f1', defKey: 'code', baseDataType: 'VARCHAR', primaryKey: 0 },
    { id: 'u_f2', defKey: 'name', baseDataType: 'VARCHAR', primaryKey: 0 }
  ],
  indexes: [
    { defKey: 'idx_name', type: 'NORMAL', fields: [{ fieldId: 'u_f2' }] },
    { defKey: 'uk_code', type: 'UNIQUE', fields: [{ fieldId: 'u_f1', fieldDefKey: 'code' }] }
  ]
};

const noKey = {
  id: 'n1',
  defKey: 't_no_key',
  fields: [{ id: 'n_f1', defKey: 'name', baseDataType: 'VARCHAR', defaultValue: 'abc' }],
  indexes: []
};

// row key resolution
assert.deepStrictEqual(
  mod.resolveRowKey(project) && mod.resolveRowKey(project).fields.map(f => f.defKey),
  ['id']
);
assert.strictEqual(mod.resolveRowKey(uniqueOnly).kind, 'UNIQUE INDEX');
assert.strictEqual(mod.resolveRowKey(uniqueOnly).name, 'uk_code');
assert.deepStrictEqual(mod.resolveRowKey(uniqueOnly).fields.map(f => f.defKey), ['code']);
assert.strictEqual(mod.resolveRowKey(noKey), null);

// default value formatting
assert.strictEqual(mod.formatDefaultValue({ baseDataType: 'INT', defaultValue: '0' }), '0');
assert.strictEqual(mod.formatDefaultValue({ baseDataType: 'INT', defaultValue: '-1' }), '-1');
assert.strictEqual(mod.formatDefaultValue({ baseDataType: 'VARCHAR', defaultValue: '0' }), "'0'");
assert.strictEqual(mod.formatDefaultValue({ baseDataType: 'VARCHAR', defaultValue: "a'b" }), "'a''b'");
assert.strictEqual(mod.formatDefaultValue({ baseDataType: 'DATETIME', defaultValue: 'CURRENT_TIMESTAMP' }), 'CURRENT_TIMESTAMP');
assert.strictEqual(mod.formatDefaultValue({ baseDataType: 'VARCHAR', defaultValue: null }), null);

// query
assert.strictEqual(mod.generateStatements('query', [project]).sql, 'SELECT * FROM t_ds_project;');
assert.strictEqual(
  mod.generateStatements('query', [project, uniqueOnly]).sql,
  'SELECT * FROM t_ds_project;\n\nSELECT * FROM t_unique_only;'
);

// unique index preference: non-null and fewer columns
const multiUnique = {
  id: 'm1',
  defKey: 't_multi_unique',
  fields: [
    { id: 'm_f1', defKey: 'a', baseDataType: 'INT', primaryKey: 0, notNull: 0 },
    { id: 'm_f2', defKey: 'b', baseDataType: 'INT', primaryKey: 0, notNull: 1 },
    { id: 'm_f3', defKey: 'c', baseDataType: 'INT', primaryKey: 0, notNull: 1 }
  ],
  indexes: [
    { defKey: 'uk_ab', type: 'UNIQUE', fields: [{ fieldId: 'm_f1' }, { fieldId: 'm_f2' }] },
    { defKey: 'uk_c', type: 'UNIQUE', fields: [{ fieldId: 'm_f3' }] }
  ]
};
assert.strictEqual(mod.resolveRowKey(multiUnique).name, 'uk_c');
assert.deepStrictEqual(mod.resolveRowKey(multiUnique).fields.map(f => f.defKey), ['c']);

// delete / update by primary key
const del = mod.generateStatements('delete', [project]);
assert.strictEqual(del.sql, 'DELETE FROM t_ds_project\nWHERE id = ?;');
assert.strictEqual(del.note, '按主键（id）生成');

const upd = mod.generateStatements('update', [project]);
assert.ok(upd.sql.startsWith('UPDATE t_ds_project\nSET\n  code = ?,'));
assert.ok(upd.sql.endsWith('WHERE id = ?;'));
assert.ok(!upd.sql.includes('\n  id = ?'));

// unique index fallback
const delUnique = mod.generateStatements('delete', [uniqueOnly]);
assert.strictEqual(delUnique.sql, 'DELETE FROM t_unique_only\nWHERE code = ?;');
assert.strictEqual(delUnique.note, '按唯一索引 uk_code（code）生成');

// no key warning and empty SQL
const delNoKey = mod.generateStatements('delete', [noKey]);
assert.strictEqual(delNoKey.sql, '');
assert.ok(delNoKey.warnings[0].includes('无主键或唯一索引'));
const updNoKey = mod.generateStatements('update', [noKey]);
assert.strictEqual(updNoKey.sql, '');
assert.ok(updNoKey.warnings[0].includes('无主键或唯一索引'));

// insert skips auto increment and fills defaults
const ins = mod.generateStatements('insert', [project]);
assert.strictEqual(
  ins.sql,
  "INSERT INTO t_ds_project\n  (code, name, flag, note, created_at)\nVALUES\n  (?, 'x', 1, 'a''b', CURRENT_TIMESTAMP);"
);
assert.strictEqual(ins.note, "已自动填入默认值：name='x'，flag=1，note='a''b'，created_at=CURRENT_TIMESTAMP");

// insert with no default fields
const insNoDefault = mod.generateStatements('insert', [uniqueOnly]);
assert.ok(insNoDefault.sql.includes("(code, name)"));
assert.ok(insNoDefault.sql.includes("(?, ?)"));

// composite primary key
const composite = {
  id: 'c1', defKey: 't_composite',
  fields: [
    { id: 'c_f1', defKey: 'id', baseDataType: 'INT', primaryKey: 1 },
    { id: 'c_f2', defKey: 'code', baseDataType: 'INT', primaryKey: 1 },
    { id: 'c_f3', defKey: 'name', baseDataType: 'VARCHAR', primaryKey: 0 }
  ],
  indexes: []
};
assert.strictEqual(
  mod.generateStatements('delete', [composite]).sql,
  'DELETE FROM t_composite\nWHERE id = ? AND code = ?;'
);

// schema prefix and placeholder styles
const withSchema = { ...project, schemaName: 'hdsp_dispatch' };
assert.strictEqual(
  mod.generateStatements('query', [withSchema], { schema: true }).sql,
  'SELECT * FROM hdsp_dispatch.t_ds_project;'
);
assert.strictEqual(
  mod.generateStatements('delete', [withSchema], { schema: true, placeholder: ':name' }).sql,
  'DELETE FROM hdsp_dispatch.t_ds_project\nWHERE id = :id;'
);
assert.strictEqual(
  mod.generateStatements('update', [project], { placeholder: '#{name}' }).sql,
  'UPDATE t_ds_project\nSET\n  code = #{code},\n  name = #{name},\n  flag = #{flag},\n  note = #{note},\n  created_at = #{created_at}\nWHERE id = #{id};'
);
assert.strictEqual(
  mod.generateStatements('insert', [project], { placeholder: ':name' }).sql,
  "INSERT INTO t_ds_project\n  (code, name, flag, note, created_at)\nVALUES\n  (:code, 'x', 1, 'a''b', CURRENT_TIMESTAMP);"
);

// identifier quoting
assert.strictEqual(
  mod.generateStatements('query', [withSchema], { schema: true, quote: 'backtick' }).sql,
  'SELECT * FROM `hdsp_dispatch`.`t_ds_project`;'
);
assert.strictEqual(
  mod.generateStatements('delete', [withSchema], { schema: true, quote: 'double', placeholder: ':name' }).sql,
  'DELETE FROM "hdsp_dispatch"."t_ds_project"\nWHERE "id" = :id;'
);
assert.strictEqual(
  mod.generateStatements('insert', [project], { quote: 'backtick' }).sql,
  "INSERT INTO `t_ds_project`\n  (`code`, `name`, `flag`, `note`, `created_at`)\nVALUES\n  (?, 'x', 1, 'a''b', CURRENT_TIMESTAMP);"
);
const weirdField = {
  id: 'w1', defKey: 't_weird', fields: [{ id: 'w_f1', defKey: 'weird"col', primaryKey: 1 }], indexes: []
};
assert.strictEqual(
  mod.generateStatements('delete', [weirdField], { quote: 'double' }).sql,
  'DELETE FROM "t_weird"\nWHERE "weird""col" = ?;'
);

// select generator still works
const select = mod.generateSelectSql({
  tables: [project],
  relations: [],
  drivingTableId: project.id
});
assert.ok(select.sql.startsWith('SELECT\n  t1.id,'));
assert.ok(select.sql.endsWith('FROM t_ds_project AS t1;'));

const selectFormatted = mod.generateSelectSql({
  tables: [withSchema],
  relations: [],
  drivingTableId: withSchema.id,
  schema: true,
  quote: 'backtick'
});
assert.ok(selectFormatted.sql.startsWith('SELECT\n  t1.`id`,'));
assert.ok(selectFormatted.sql.endsWith('FROM `hdsp_dispatch`.`t_ds_project` AS t1;'));

// toolbar button visibility config
{
  const store = new Map();
  global.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v))
  };
  assert.strictEqual(mod.loadButtonVisibility().insert, true);
  const defaults = mod.defaultButtonVisibility();
  defaults.insert = false;
  defaults.delete = false;
  mod.saveButtonVisibility(defaults);
  const loaded = mod.loadButtonVisibility();
  assert.strictEqual(loaded.insert, false);
  assert.strictEqual(loaded.delete, false);
  assert.strictEqual(loaded.query, true);
  delete global.localStorage;
}

console.log('sql-button tests passed');
