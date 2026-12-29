// Tests for the rows of the phone's task list (src/components/tasks/taskLines.ts).
import { hanging, MOST_HANGING } from '../src/components/tasks/branch.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dayLines, dayName, dayTasks, dayWord, kidsOf, searchLines } from '../src/components/tasks/taskLines.ts';

const todo = (id, extra = {}) => ({ id, title: id, priority: 'med', done: false, date: '2026-12-27', createdAt: Number(id.slice(1)), ...extra });
const list = [
  todo('t1', { done: true }),
  todo('t2', { title: 'Trip' }),
  todo('t4', { title: 'Homestay', parentId: 't2' }),
  todo('t3', { title: 'Tickets', parentId: 't2', done: true }),
  todo('t5', { title: 'Phone number', parentId: 't4' }),
  todo('t6', { title: 'Old TRIP', date: '2025-01-02' }),
];
const kids = kidsOf(list);
const show = (lines) => lines.map((l) => (l.kind === 'task' ? `${l.depth}${l.task.id}` : l.key));

test('a day: open tasks first, sub-tasks under them, one way to add another', () => {
  const tops = dayTasks(list, '2026-12-27');
  const lines = dayLines(tops, kids, new Set());
  assert.deepEqual(show(lines), ['0t2', '1t3', '1t4', '2t5', 'sub-t2', '0t1']);
  assert.deepEqual([lines[0].kids, lines[0].doneKids], [2, 1]);
  assert.deepEqual(lines.map((l) => !!l.rule), [false, false, false, false, false, true]);
  assert.deepEqual(show(dayLines(tops, kids, new Set(['t2']))), ['0t2', '0t1']);
});

test('a task just ticked keeps its place while the order is held', () => {
  const now = list.map((t) => (t.id === 't2' ? { ...t, done: true } : t)).concat(todo('t7'));
  assert.deepEqual(dayTasks(now, '2026-12-27', ['t2', 't1']).map((t) => t.id), ['t2', 't1', 't7']);
  assert.deepEqual(dayTasks(now, '2026-12-27').map((t) => t.id), ['t7', 't1', 't2']);
});

test('search: every day, latest first, a sub-task with the tasks it is under', () => {
  assert.deepEqual(show(searchLines(list, kids, 'trip')), ['day-2026-12-27', '0t2', '1t3', '1t4', '2t5', 'day-2025-01-02', '0t6']);
  assert.deepEqual(show(searchLines(list, kids, 'phone')), ['day-2026-12-27', '0t2', '1t4', '2t5']);
  assert.deepEqual(searchLines(list, kids, 'zebra'), []);
});

test('names of days', () => {
  const today = '2026-12-27';
  assert.equal(dayName('2026-12-29', today), 'Tue, Dec 29');
  assert.equal(dayName('2027-01-12', today), 'Tue, Jan 12, 2027');
  assert.deepEqual(['2026-12-28', '2026-12-30', '2027-01-03'].map((d) => dayWord(d, today)), ['tomorrow', 'Wednesday', 'Sun, Jan 3, 2027']);
});

test('an acorn hangs for every open task, on the branch and clear of the next one', () => {
  for (const width of [320, 412]) {
    for (let n = 0; n <= MOST_HANGING; n++) {
      const at = hanging(n, width);
      assert.equal(at.length, n);
      assert.ok(at.every((a) => a.x > 23 && a.x < width - 12), `${n} at ${width}`);
      assert.ok(at.every((a, i) => i === 0 || a.x - at[i - 1].x > 18), `${n} at ${width}`);
    }
    assert.equal(hanging(40, width).length, MOST_HANGING);
  }
});
