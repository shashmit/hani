// Tests for what the phone does to its data: editing, undo, the day it shows, and kept forms.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { beforeEach, describe, test } from 'node:test';

import { makeBackup, readBackup, restoreBackup } from '../src/lib/backup.ts';
import { dayForNew, followDay } from '../src/lib/dayFollow.ts';
import { changedFrom, draftOf, keepDraft } from '../src/lib/drafts.ts';
import { dateKey, addDays, formatFigure, formatMoney } from '../src/lib/format.ts';
import { carryStep, clearUndo, undo, undoable, useToast } from '../src/lib/undo.ts';
import { useBookmarks } from '../src/store/bookmarks.ts';
import { newestFirst, useExpenses } from '../src/store/expenses.ts';
import { useNotes } from '../src/store/notes.ts';
import { useTasks } from '../src/store/tasks.ts';
import { deriveKeys } from '../src/sync/core/crypto.ts';
import { freshState, syncOnce } from '../src/sync/core/engine.ts';
import { stash } from '../src/sync/stash.ts';

const DAY = 864e5;
const spent = (id, title, ago, extra = {}) => ({ id, title, amount: 100, category: 'food', createdAt: Date.now() - ago * DAY, ...extra });
const todo = (id, extra = {}) => ({ id, title: id, priority: 'med', done: false, date: '2026-12-27', createdAt: 1, ...extra });

const expenses = () => useExpenses.getState().expenses;
const tasks = () => Object.fromEntries(useTasks.getState().tasks.map((t) => [t.id, t]));
const notes = () => useNotes.getState().notes;
const titles = (list) => list.map((x) => x.title);
/** What the Undo button on the message does. */
const pressUndo = () => carryStep(useToast.getState().toast.step, true);

beforeEach(() => {
  useExpenses.setState({ expenses: [], places: [] });
  useTasks.setState({ tasks: [] });
  useNotes.setState({ notes: [], folders: [] });
  useBookmarks.setState({ bookmarks: [], collections: [] });
  clearUndo();
});

describe('expenses', () => {
  test('one from a past day goes in its place and says when it was written', () => {
    useExpenses.setState({ expenses: [spent('a', 'now', 0), spent('b', 'last week', 7)] });
    useExpenses.getState().addExpense({ title: 'two days ago', amount: 5, category: 'fun', createdAt: Date.now() - 2 * DAY });
    assert.deepEqual(titles(expenses()), ['now', 'two days ago', 'last week']);
    assert.ok(expenses()[1].updatedAt > expenses()[1].createdAt);
    useExpenses.getState().addExpense({ title: 'just now', amount: 5, category: 'fun' });
    assert.equal(expenses()[0].title, 'just now');
    assert.equal(expenses()[0].updatedAt, undefined);
  });
  test('another day moves it; the other fields stay', () => {
    useExpenses.setState({ expenses: [spent('a', 'A', 0, { placeId: 'p' }), spent('b', 'B', 1), spent('c', 'C', 2)] });
    useExpenses.getState().updateExpense('a', { createdAt: Date.now() - 1.5 * DAY });
    assert.deepEqual(titles(expenses()), ['B', 'A', 'C']);
    assert.equal(expenses()[1].placeId, 'p');
    assert.ok(expenses()[1].updatedAt);
  });
  test('an unknown id changes nothing', () => {
    useExpenses.setState({ expenses: [spent('a', 'A', 0)] });
    const before = expenses();
    useExpenses.getState().updateExpense('gone', { title: 'x' });
    assert.equal(expenses(), before);
  });
  test('newestFirst puts right what sync left in the wrong spot, and leaves the list alone', () => {
    const list = [spent('a', 'moved to last month', 30), spent('b', 'B', 1)];
    assert.deepEqual(titles(newestFirst(list)), ['B', 'moved to last month']);
    assert.equal(list[0].id, 'a');
  });
});

describe('undo', () => {
  test('a deleted expense comes back where it was', () => {
    useExpenses.setState({ expenses: [spent('a', 'A', 0), spent('b', 'B', 1), spent('c', 'C', 2)] });
    const before = expenses();
    undoable('Deleted B', () => useExpenses.getState().removeExpense('b'), { toast: true });
    assert.deepEqual(titles(expenses()), ['A', 'C']);
    pressUndo();
    assert.deepEqual(expenses(), before);
    assert.equal(useToast.getState().toast, null);
  });
  test('two deleted quickly: the message takes back the last one only', () => {
    useExpenses.setState({ expenses: [spent('a', 'A', 0), spent('b', 'B', 1)] });
    for (const id of ['a', 'b']) undoable(id, () => useExpenses.getState().removeExpense(id), { toast: true });
    pressUndo();
    assert.deepEqual(titles(expenses()), ['B']);
  });
  test('an edit goes back, its date and its place in the list too', () => {
    useExpenses.setState({ expenses: [spent('a', 'A', 0), spent('b', 'B', 1)] });
    const before = expenses();
    undoable('Edited A', () => useExpenses.getState().updateExpense('a', { title: 'Z', createdAt: Date.now() - 9 * DAY }));
    undo();
    assert.deepEqual(newestFirst(expenses()), before);
  });
  test('an added expense that was edited is not thrown away by undoing the add', () => {
    undoable('Added', () => useExpenses.getState().addExpense({ title: 'A', amount: 1, category: 'food' }), { toast: true });
    const { step } = useToast.getState().toast;
    useExpenses.getState().updateExpense(expenses()[0].id, { title: 'B' });
    carryStep(step, true);
    assert.deepEqual(titles(expenses()), ['B']);
  });
  test('a task comes back with its sub-tasks', () => {
    useTasks.setState({ tasks: [todo('t'), todo('s', { parentId: 't' }), todo('ss', { parentId: 's' }), todo('other')] });
    const before = useTasks.getState().tasks;
    undoable('Deleted', () => useTasks.getState().removeTask('t'), { toast: true });
    assert.deepEqual(Object.keys(tasks()), ['other']);
    pressUndo();
    assert.deepEqual(useTasks.getState().tasks, before);
  });
  test('a move goes back, a newer title stays', () => {
    useTasks.setState({ tasks: [todo('t'), todo('s', { parentId: 't' })] });
    undoable('Moved', () => useTasks.getState().moveTask('t', '2026-12-28'), { toast: true });
    useTasks.getState().updateTask('t', { title: 'renamed' });
    pressUndo();
    assert.equal(tasks().t.date, '2026-12-27');
    assert.equal(tasks().s.date, '2026-12-27');
    assert.equal(tasks().t.title, 'renamed');
  });
  test('a ticked task gets back which of its sub-tasks were done', () => {
    useTasks.setState({ tasks: [todo('t'), todo('a', { parentId: 't', done: true }), todo('b', { parentId: 't' })] });
    undoable('Finished', () => useTasks.getState().toggleTask('t'), { toast: true });
    assert.ok(tasks().b.done);
    pressUndo();
    assert.deepEqual([tasks().t.done, tasks().a.done, tasks().b.done], [false, true, false]);
  });
  test('a note whose folder has gone meanwhile comes back outside any folder', () => {
    useNotes.setState({ folders: [{ id: 'f', name: 'F', createdAt: 1 }], notes: [{ id: 'n', title: 'N', body: '', folderId: 'f', tags: [], pinned: false, createdAt: 1, updatedAt: 1 }] });
    undoable('Deleted N', () => useNotes.getState().removeNote('n'), { toast: true });
    useNotes.setState({ folders: [] });
    pressUndo();
    assert.equal(notes()[0].title, 'N');
    assert.equal('folderId' in notes()[0], false);
  });
  test('a folder and the notes in it come back together', () => {
    useNotes.setState({ folders: [{ id: 'f', name: 'F', createdAt: 1 }], notes: [{ id: 'n', title: 'N', body: '', folderId: 'f', tags: [], pinned: false, createdAt: 1, updatedAt: 1 }] });
    undoable('Deleted F', () => useNotes.getState().removeFolder('f'), { toast: true });
    pressUndo();
    assert.equal(notes()[0].folderId, 'f');
  });
  test('a sub-task whose parent has gone becomes a task; one whose parent moved goes to its day', () => {
    useTasks.setState({ tasks: [todo('t'), todo('s', { parentId: 't' })] });
    undoable('Deleted s', () => useTasks.getState().removeTask('s'), { toast: true });
    useTasks.getState().moveTask('t', '2026-12-30');
    pressUndo();
    assert.deepEqual([tasks().s.parentId, tasks().s.date], ['t', '2026-12-30']);

    undoable('Deleted s', () => useTasks.getState().removeTask('s'), { toast: true });
    useTasks.setState({ tasks: [] });
    pressUndo();
    assert.equal('parentId' in tasks().s, false);
  });
});

describe('with sync', () => {
  /** A stash server, and another device that only holds records. */
  function net() {
    const keys = deriveKeys(new Uint8Array(randomBytes(32)));
    const records = new Map();
    let seq = 0;
    const transport = async (req) => {
      const before = seq;
      req.push.forEach((w) => {
        const old = records.get(w.id);
        if (!old || w.ts > old.ts) records.set(w.id, { ...w, seq: ++seq });
      });
      return { cursor: seq, more: false, changes: [...records.values()].filter((r) => r.seq > req.since && r.seq <= before) };
    };
    const random = (n) => new Uint8Array(randomBytes(n));
    const device = (source) => {
      const state = freshState();
      return () => syncOnce({ state, source, keys, transport, random, create: true });
    };
    const data = new Map();
    const other = {
      data,
      sync: device({
        read: () => new Map([...data].map(([k, value]) => [k, { value }])),
        apply: (changes) => changes.forEach((c) => (c.value === null ? data.delete(c.key) : data.set(c.key, c.value))),
      }),
    };
    return { phone: device(stash), other };
  }

  test('delete, sync, undo, sync: the record is back on the other device', async () => {
    useExpenses.setState({ expenses: [spent('a', 'A', 1)] });
    const { phone, other } = net();
    await phone();
    await other.sync();
    assert.equal(other.data.get('expense:a').title, 'A');
    undoable('Deleted A', () => useExpenses.getState().removeExpense('a'), { toast: true });
    await phone();
    await other.sync();
    assert.equal(other.data.has('expense:a'), false);
    // Changes are ordered by the millisecond; nobody undoes within the same one, but a test can.
    await new Promise((done) => setTimeout(done, 5));
    pressUndo();
    await phone();
    await other.sync();
    assert.equal(other.data.get('expense:a').title, 'A');
  });
  test('one moved to another day on another device shows in the right place here', async () => {
    useExpenses.setState({ expenses: [spent('a', 'A', 0), spent('b', 'B', 1)] });
    const { phone, other } = net();
    await phone();
    await other.sync();
    other.data.set('expense:a', { ...other.data.get('expense:a'), createdAt: Date.now() - 5 * DAY });
    await other.sync();
    await phone();
    assert.deepEqual(titles(newestFirst(expenses())), ['B', 'A']);
  });
});

test('a backup keeps edits', async () => {
  useExpenses.setState({ expenses: [spent('a', 'A', 1)] });
  useExpenses.getState().updateExpense('a', { title: 'B', amount: 7 });
  const before = expenses();
  const { text } = makeBackup();
  useExpenses.setState({ expenses: [] });
  restoreBackup(await readBackup(text));
  assert.deepEqual(expenses(), before);
});

test('the day on screen follows today, unless another was picked', () => {
  assert.equal(followDay('2026-12-27', '2026-12-27', '2026-12-28'), '2026-12-28');
  assert.equal(followDay('2026-12-31', '2026-12-27', '2026-12-28'), '2026-12-31');
  assert.equal(followDay('2026-12-28', '2026-12-27', '2026-12-28'), '2026-12-28');
  assert.equal(followDay('2026-12-20', '2026-12-27', '2026-12-30'), '2026-12-20');
  assert.equal(dayForNew('2026-12-20', '2026-12-27'), '2026-12-27');
  assert.equal(dayForNew('2026-12-30', '2026-12-27'), '2026-12-30');
  assert.equal(dayForNew(addDays(dateKey(), 1)), addDays(dateKey(), 1));
});

test('a form keeps only what was changed, and forgets it once put back', () => {
  const start = { title: 'Milk', amount: '10', tags: ['a'] };
  assert.deepEqual(changedFrom(start, { ...start, tags: ['a'] }), {});
  keepDraft('expense:1', start, { ...start, title: 'Oat milk' });
  assert.deepEqual(draftOf('expense:1'), { title: 'Oat milk' });
  assert.equal(draftOf('expense:2'), undefined);
  keepDraft('expense:1', start, start);
  assert.equal(draftOf('expense:1'), undefined);
});

test('a whole figure goes without its decimals', () => {
  assert.equal(formatFigure(15772, 'INR'), '₹15,772');
  assert.equal(formatFigure(1000000, 'INR'), '₹10,00,000');
  assert.equal(formatFigure(12.5, 'USD'), '$12.50');
  assert.match(formatFigure(1000, 'EUR'), /^1\.000\s€$/);
  assert.equal(formatMoney(15772, 'INR'), '₹15,772.00');
});

test('a backup carries the photos in notes, and one without any still reads', async () => {
  const { text } = makeBackup(new Date(), { 'a1.jpg': 'QUJD' });
  assert.deepEqual((await readBackup(text)).photos, { 'a1.jpg': 'QUJD' });
  assert.deepEqual((await readBackup(makeBackup().text)).photos, {});
});
