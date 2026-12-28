'use strict';

const assert = require('assert');
const path = require('path');
const guard = require(path.join(__dirname, '..', 'assets', 'canvas-guard.js'));

// 1. toLabelArray converts {"0":..., "2":..., "10":...} into ordered array
const l0 = { attrs: { label: { text: 'A' } } };
const l2 = { attrs: { label: { text: 'B' } } };
const l10 = { attrs: { label: { text: 'C' } } };
assert.deepStrictEqual(guard.toLabelArray({ 10: l10, 0: l0, 2: l2 }), [l0, l2, l10]);
assert.deepStrictEqual(guard.toLabelArray([l0]), [l0]);
assert.deepStrictEqual(guard.toLabelArray(null), []);
assert.deepStrictEqual(guard.toLabelArray(undefined), []);
assert.deepStrictEqual(guard.toLabelArray('bad'), []);

// 2. normalizeEdgeLabels heals non-array labels with ignore option (no undo pollution)
function makeEdge(id, rawLabels) {
  return {
    id,
    labels: rawLabels,
    setLabelsCalls: [],
    prop(k, v) {
      if (arguments.length === 2) { this.labels = v; return this; }
      return k === 'labels' ? this.labels : undefined;
    },
    setLabels(arr, opts) {
      this.labels = arr;
      this.setLabelsCalls.push({ arr, opts });
      return this;
    }
  };
}
const e1 = makeEdge('e1', { 0: l0 });
const e2 = makeEdge('e2', [l0]);
const e3 = makeEdge('e3', undefined);
const graph = {
  getEdges: () => [e1, e2, e3]
};
const count = guard.normalizeEdgeLabels(graph);
assert.strictEqual(count, 1);
assert.strictEqual(e1.labels.length, 1);
assert.strictEqual(e1.labels[0], l0);
assert.deepStrictEqual(e1.setLabelsCalls[0].opts, { ignore: true });
assert.strictEqual(e2.setLabelsCalls.length, 0);
assert.strictEqual(e3.setLabelsCalls.length, 0);

// 3. ensureSafeQueue wraps flushJobs so a throwing job does not wedge isFlushing
function makeQueue() {
  const scheduled = [];
  const q = {
    isFlushing: false,
    isFlushPending: false,
    queue: [],
    frameInterval: 33,
    queueFlushCalls: 0,
    getCurrentTime: () => Date.now(),
    queueFlush() {
      if (this.isFlushing || this.isFlushPending) return;
      this.isFlushPending = true;
      this.queueFlushCalls++;
      scheduled.push(() => { this.isFlushPending = false; this.flushJobs(); });
    },
    scheduleJob() {}
  };
  q._runNext = () => { const fn = scheduled.shift(); if (fn) fn(); };
  return q;
}

const q = makeQueue();
let ran = [];
q.queue.push({ id: 'a', cb() { ran.push('a'); } });
q.queue.push({ id: 'b', cb() { throw new Error('boom: non-iterable labels'); } });
q.queue.push({ id: 'c', cb() { ran.push('c'); } });
guard.ensureSafeQueue({ renderer: { schedule: { queue: q } } });
q.isFlushing = true; // simulate wedged state from an earlier uncaught exception
q.isFlushPending = false;
guard.ensureSafeQueue({ renderer: { schedule: { queue: q } } });
assert.strictEqual(q.isFlushing, false, 'wedged isFlushing should be healed');

q.queueFlush();
assert.strictEqual(q.isFlushPending, true);
q._runNext(); // run scheduled callback -> flushJobs
assert.deepStrictEqual(ran, ['a', 'c'], 'job after throwing job must still run');
assert.strictEqual(q.isFlushing, false, 'isFlushing reset after throw');
assert.strictEqual(q.isFlushPending, false);

// 4. Original flushJobs simulating X6 behavior to verify our override works end-to-end
const q2 = makeQueue();
q2.queue.push({ id: 'x', cb() { throw new Error('x'); } });
q2.queue.push({ id: 'y', cb() { ran.push('y'); } });
guard.ensureSafeQueue({ renderer: { schedule: { queue: q2 } } });
// call safe flushJobs directly
q2.flushJobs();
assert(ran.includes('y'));
assert.strictEqual(q2.isFlushing, false);

console.log('canvas-guard tests passed');
