import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as q from '../src/player/queue';

const ids = (queue: q.Queue) => queue.items.map((i) => i.trackId);
const now = (queue: q.Queue) => queue.items[queue.index]?.trackId;

test('następny i poprzedni zgodnie z trybem powtarzania', () => {
  const a = q.createQueue([1, 2, 3], 2, false);
  assert.equal(now(a), 3);
  assert.equal(q.nextIndex(a, 'off'), null);
  assert.equal(q.nextIndex(a, 'all'), 0);
  assert.equal(q.previousIndex(a, 'off'), 1);
  assert.equal(q.previousIndex({ ...a, index: 0 }, 'off'), null);
  assert.equal(q.nextIndex(q.emptyQueue, 'all'), null);
});

test('losowanie zaczyna od wybranego utworu, a wyłączenie przywraca kolejność', () => {
  const list = Array.from({ length: 50 }, (_, i) => i);
  const a = q.createQueue(list, 20, true);
  assert.equal(now(a), 20);
  assert.deepEqual(ids(a).sort((x, y) => x - y), list);
  assert.notDeepEqual(ids(a), list);
  const back = q.setShuffle({ ...a, index: 5 }, false);
  assert.deepEqual(ids(back), list);
  assert.equal(now(back), a.items[5].trackId);
  const again = q.setShuffle(back, true);
  assert.equal(now(again), now(back));
  assert.equal(again.index, 0);
});

test('dodawanie, usuwanie i przesuwanie nie gubi bieżącego utworu', () => {
  let a = q.createQueue([1, 2, 3], 1, false);
  a = q.enqueue(a, [9], 'next');
  assert.deepEqual(ids(a), [1, 2, 9, 3]);
  a = q.enqueue(a, [2], 'end');
  assert.deepEqual(ids(a), [1, 2, 9, 3, 2]);
  a = q.removeAt(a, 0);
  assert.equal(now(a), 2);
  a = q.move(a, 0, 3);
  assert.deepEqual(ids(a), [9, 3, 2, 2]);
  assert.equal(a.index, 2 + 1);
  a = q.withoutTracks(a, new Set([2]));
  assert.deepEqual(ids(a), [9, 3]);
  assert.ok(a.index >= 0 && a.index < 2);
  assert.equal(q.withoutTracks(a, new Set([9, 3])), q.emptyQueue);
  const s = q.enqueue(q.createQueue([1, 2, 3], 0, true), [7], 'next');
  assert.equal(s.items[1].trackId, 7);
  assert.deepEqual(ids(q.setShuffle(s, false)), [1, 7, 2, 3]);
});
