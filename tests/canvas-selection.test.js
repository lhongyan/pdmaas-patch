const assert = require('assert');
const path = require('path');
const mod = require(path.join(__dirname, '..', 'assets', 'sql-button.js'));

function makeNode(id, defKey) {
  const fields = [
    { id: defKey + '_id', defKey: 'id' },
    { id: defKey + '_fk', defKey: 'parent_id' }
  ];
  const od = { defKey, schemaName: 'shop', fields };
  return {
    id,
    isNode: () => true,
    prop: key => (key === 'cellType' ? 'physical-entity-node' : key === 'originData' ? od : undefined)
  };
}

const a = makeNode('node-a', 'parent_table');
const b = makeNode('node-b', 'child_table');
const c = makeNode('node-c', 'grandchild_table');
const nonPhysical = { id: 'other', isNode: () => true, prop: key => (key === 'cellType' ? 'note' : undefined) };

function edge(id, sourceId, targetId) {
  return {
    id,
    getSource: () => ({ cell: sourceId, port: sourceId + '_fk_out' }),
    getTarget: () => ({ cell: targetId, port: targetId + '_id_in' })
  };
}

const graph = {
  getSelectedCells: () => [a, nonPhysical],
  getNodes: () => [a, b, c, nonPhysical],
  getEdges: () => [edge('e1', 'node-a', 'node-b'), edge('e2', 'node-b', 'node-c')]
};

const selection = mod.collectSelection(graph);
assert.strictEqual(selection.selectedTables.length, 1);
assert.strictEqual(selection.selectedTables[0].defKey, 'parent_table');
assert.strictEqual(selection.allTables.length, 3);
assert.strictEqual(selection.relations.length, 2);

const withRelated = mod.buildScope(selection, selection.selectedTables[0].id, true);
assert.deepStrictEqual(withRelated.tables.map(t => t.defKey), ['parent_table', 'child_table']);
assert.strictEqual(withRelated.relations.length, 1);

const selectedOnly = mod.buildScope(selection, selection.selectedTables[0].id, false);
assert.deepStrictEqual(selectedOnly.tables.map(t => t.defKey), ['parent_table']);
assert.strictEqual(selectedOnly.relations.length, 0);

// Change driving table to child_table via multi-selection
const multiSelection = {
  ...selection,
  selectedTables: [selection.allTables[1]],
  allTables: selection.allTables,
  relations: selection.relations
};
const scoped = mod.buildScope(multiSelection, multiSelection.selectedTables[0].id, true);
assert.deepStrictEqual(scoped.tables.map(t => t.defKey), ['parent_table', 'child_table', 'grandchild_table']);

console.log('canvas-selection tests passed');
