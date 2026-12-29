import { create } from 'zustand';

import { useBookmarks } from '@/store/bookmarks';
import { useDesk, type BlockKey } from '@/store/desk';
import { useExpenses } from '@/store/expenses';
import { useNotes } from '@/store/notes';
import { useTasks } from '@/store/tasks';

/**
 * Undo by comparison. `undoable` looks at every list before and after an action and keeps
 * what differs, record by record and field by field, so no action needs its own inverse.
 *
 * Going back touches only those records and fields, and leaves a field alone if it has
 * changed again since. So undo never writes over a newer edit or a change that came in
 * through sync. Kept in memory only.
 */

type Rec = { id: string } & Record<string, unknown>;
type List = { block: BlockKey; read: () => Rec[]; write: (next: Rec[]) => void };

const LISTS: Record<string, List> = {
  expenses: { block: 'money', read: () => recs(useExpenses.getState().expenses), write: (v) => useExpenses.setState({ expenses: v as never }) },
  // Not a list, but it goes back and forth the same way as a record with one field.
  budget: {
    block: 'money',
    read: () => [{ id: 'budget', amount: useExpenses.getState().monthlyBudget }],
    write: ([v]) => useExpenses.setState({ monthlyBudget: v.amount as number }),
  },
  places: { block: 'money', read: () => recs(useExpenses.getState().places), write: (v) => useExpenses.setState({ places: v as never }) },
  tasks: { block: 'tasks', read: () => recs(useTasks.getState().tasks), write: (v) => useTasks.setState({ tasks: v as never }) },
  collections: { block: 'bookmarks', read: () => recs(useBookmarks.getState().collections), write: (v) => useBookmarks.setState({ collections: v as never }) },
  bookmarks: { block: 'bookmarks', read: () => recs(useBookmarks.getState().bookmarks), write: (v) => useBookmarks.setState({ bookmarks: v as never }) },
  folders: { block: 'notes', read: () => recs(useNotes.getState().folders), write: (v) => useNotes.setState({ folders: v as never }) },
  notes: { block: 'notes', read: () => recs(useNotes.getState().notes), write: (v) => useNotes.setState({ notes: v as never }) },
};
const recs = (list: unknown) => list as Rec[];

/** Fields the app fills in by itself: they don't count as an edit to a record that was just added. */
const FILLED_IN: Record<string, string[]> = {
  expenses: ['updatedAt'],
  tasks: ['updatedAt'],
  bookmarks: ['title', 'excerpt', 'cover', 'icon', 'domain', 'type', 'openedAt'],
  notes: ['updatedAt'],
};

type Placed = { rec: Rec; index: number };
type Edit = { id: string; fields: { key: string; before: unknown; after: unknown }[] };
type Diff = { added: Placed[]; removed: Placed[]; changed: Edit[] };
type Step = { n: number; label: string; lists: Record<string, Diff> };

const LIMIT = 50;
let count = 0;
let depth = 0;

export const useUndo = create<{ past: Step[]; future: Step[] }>()(() => ({ past: [], future: [] }));

const same = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));

function compare(before: Rec[], after: Rec[]): Diff | null {
  if (before === after) return null;
  const old = new Map(before.map((r) => [r.id, r]));
  const now = new Set(after.map((r) => r.id));
  const diff: Diff = { added: [], removed: [], changed: [] };
  before.forEach((rec, index) => {
    if (!now.has(rec.id)) diff.removed.push({ rec, index });
  });
  after.forEach((rec, index) => {
    const was = old.get(rec.id);
    if (!was) return void diff.added.push({ rec, index });
    if (was === rec) return;
    const fields = [...new Set([...Object.keys(was), ...Object.keys(rec)])]
      .filter((key) => !same(was[key], rec[key]))
      .map((key) => ({ key, before: was[key], after: rec[key] }));
    if (fields.length) diff.changed.push({ id: rec.id, fields });
  });
  return diff.added.length || diff.removed.length || diff.changed.length ? diff : null;
}

const invert = (d: Diff): Diff => ({
  added: d.removed,
  removed: d.added,
  changed: d.changed.map((c) => ({ id: c.id, fields: c.fields.map((f) => ({ key: f.key, before: f.after, after: f.before })) })),
});

/**
 * Carries a difference out on what is there now. `kept`: something it would have changed
 * was left alone, because it has been written in or changed again since.
 */
function apply(name: string, d: Diff): { touched: string[]; kept: boolean } {
  const list = LISTS[name];
  const current = list.read();
  const touched: string[] = [];
  let kept = false;
  const skip = FILLED_IN[name] ?? [];

  const gone = new Map(d.removed.map((p) => [p.rec.id, p.rec]));
  const edits = new Map(d.changed.map((c) => [c.id, c.fields]));
  let next = current
    .filter((r) => {
      const was = gone.get(r.id);
      // Written in since (say, a new note): keep it.
      if (!was) return true;
      if (Object.keys(was).some((k) => !skip.includes(k) && !same(was[k], r[k]))) {
        kept = true;
        return true;
      }
      touched.push(r.id);
      return false;
    })
    .map((r) => {
      const all = edits.get(r.id);
      const fields = all?.filter((f) => same(r[f.key], f.before));
      if (all && fields!.length < all.length) kept = true;
      if (!fields?.length) return r;
      touched.push(r.id);
      const out = { ...r };
      for (const f of fields) {
        if (f.after === undefined) delete out[f.key];
        else out[f.key] = f.after;
      }
      return out;
    });

  const have = new Set(next.map((r) => r.id));
  for (const { rec, index } of [...d.added].sort((a, b) => a.index - b.index)) {
    if (have.has(rec.id)) continue;
    next = [...next.slice(0, index), rec, ...next.slice(index)];
    touched.push(rec.id);
  }
  if (touched.length) list.write(next);
  return { touched, kept };
}

/** Where a record says it belongs: in another record of `list`. */
const BELONGS: Record<string, { field: string; list: string }> = {
  expenses: { field: 'placeId', list: 'places' },
  tasks: { field: 'parentId', list: 'tasks' },
  collections: { field: 'parentId', list: 'collections' },
  bookmarks: { field: 'collectionId', list: 'collections' },
  folders: { field: 'parentId', list: 'folders' },
  notes: { field: 'folderId', list: 'folders' },
};

/** The outermost task above this one. */
function topOf(task: Rec, tasks: Map<string, Rec>): Rec {
  let top = task;
  for (let up = tasks.get(top.parentId as string); up && up !== task; up = tasks.get(top.parentId as string)) top = up;
  return top;
}

/**
 * What comes back may have belonged to something that has gone meanwhile (its folder deleted
 * on another device, say). It would then be shown nowhere, so it goes to the top level. A
 * sub-task also follows its parent, which may have moved to another day.
 */
function rehome(name: string, touched: string[]) {
  const home = BELONGS[name];
  if (!home || !touched.length) return;
  const ids = new Set(touched);
  const homes = new Map(LISTS[home.list].read().map((r) => [r.id, r]));
  let moved = false;
  const next = LISTS[name].read().map((r) => {
    const to = r[home.field];
    if (!ids.has(r.id) || to === undefined) return r;
    const at = homes.get(to as string);
    if (at) {
      const date = name === 'tasks' ? topOf(at, homes).date : r.date;
      if (date === r.date) return r;
      moved = true;
      return { ...r, date };
    }
    moved = true;
    const { [home.field]: _gone, ...rest } = r;
    return rest as Rec;
  });
  if (moved) LISTS[name].write(next);
}

// ---- Which records the last action touched ----

let last = { ids: new Set<string>(), at: 0 };
/** An action of the user's has just changed or removed this record (as opposed to a filter hiding it). */
export const justTouched = (id: string) => last.ids.has(id) && Date.now() - last.at < 400;

const idsOf = (step: Step) =>
  Object.values(step.lists).flatMap((d) => [...d.added, ...d.removed].map((p) => p.rec.id).concat(d.changed.map((c) => c.id)));

// ---- The message at the bottom of the window ----

type Toast = { n: number; text: string; step?: number; /** What its button does with that step. */ button?: 'undo' | 'redo' };
export const useToast = create<{ toast: Toast | null }>()(() => ({ toast: null }));
/** Plain message; with `after`, a button that takes that step back or puts it back again. */
export function toast(text: string, after?: { step: number; button: 'undo' | 'redo' }): void {
  useToast.setState({ toast: { n: ++count, text, ...after } });
}
export const hideToast = () => useToast.setState({ toast: null });

// ---- Doing, undoing ----

/**
 * Runs an action and remembers how to take it back. `label` says what was done ("Deleted
 * Groceries"); with `toast` it is shown with an Undo button. One inside another counts as one.
 */
export function undoable(label: string, run: () => void, opts?: { toast?: boolean }): void {
  if (depth > 0) return run();
  const before = Object.entries(LISTS).map(([name, l]) => [name, l.read()] as const);
  depth++;
  try {
    run();
  } finally {
    depth--;
  }
  const lists: Step['lists'] = {};
  for (const [name, was] of before) {
    const d = compare(was, LISTS[name].read());
    if (d) lists[name] = d;
  }
  if (Object.keys(lists).length === 0) return;
  const step = { n: ++count, label, lists };
  last = { ids: new Set(idsOf(step)), at: Date.now() };
  useUndo.setState((s) => ({ past: [...s.past, step].slice(-LIMIT), future: [] }));
  if (opts?.toast) useToast.setState({ toast: { n: count, text: label, step: step.n, button: 'undo' } });
}

/** What an undo or redo did, so the window can show it (see `takeBack` in the desktop's commands). */
export type Carried = {
  step: number;
  label: string;
  back: boolean;
  block: BlockKey;
  /** Everything that changed. Empty if it was all left alone. */
  ids: string[];
  /** The one thing to look at: what came back, or what was changed back. */
  id?: string;
};

type Outcome = Carried & { kept: boolean };

const SELECTABLE = ['expenses', 'tasks', 'bookmarks', 'notes'];

function carry(step: Step, back: boolean): Outcome {
  last = { ids: new Set(idsOf(step)), at: Date.now() };
  const out: Outcome = { step: step.n, label: step.label, back, block: 'money', ids: [], kept: false };
  let main = false;
  const settled: [string, string[]][] = [];
  for (const [name, d] of Object.entries(step.lists)) {
    const diff = back ? invert(d) : d;
    const { touched, kept } = apply(name, diff);
    const { block } = LISTS[name];
    settled.push([name, touched]);
    if (kept) out.kept = true;
    if (!main) out.block = block;
    out.ids.push(...touched);
    if (!SELECTABLE.includes(name)) continue;
    main = true;
    // What comes back is selected again (the outermost one, not its sub-tasks), and so is
    // the one thing an edit is taken back from.
    const ids = new Set(diff.added.map((p) => p.rec.id));
    const top = diff.added.find((p) => touched.includes(p.rec.id) && !ids.has(p.rec.parentId as string));
    const only = diff.changed.length === 1 && touched.includes(diff.changed[0].id) ? diff.changed[0].id : undefined;
    const pick = top?.rec.id ?? only;
    if (!pick) continue;
    out.id = pick;
    // Another note is not opened over the one being read.
    if (top || block !== 'notes') useDesk.getState().select(block, pick);
  }
  // Once every list is back: a note may come back together with its folder.
  for (const [name, touched] of settled) rehome(name, touched);
  if (useToast.getState().toast?.step === step.n) hideToast();
  return out;
}

/**
 * Takes the last step back. A step with nothing left of it (a blank note already thrown
 * away) is passed over. One that can't be taken back, because what it made or changed has
 * been changed again since, ends it there: the step before it may be in another block, and
 * nobody asked for that one. It is let go, so the next undo gets past it.
 */
export function undo(): Carried | null {
  for (;;) {
    const { past, future } = useUndo.getState();
    const step = past[past.length - 1];
    if (!step) return null;
    const out = carry(step, true);
    const did = out.ids.length > 0;
    useUndo.setState({ past: past.slice(0, -1), future: did ? [...future, step] : future });
    if (did || out.kept) return out;
  }
}

export function redo(): Carried | null {
  for (;;) {
    const { past, future } = useUndo.getState();
    const step = future[future.length - 1];
    if (!step) return null;
    const out = carry(step, false);
    const did = out.ids.length > 0;
    useUndo.setState({ past: did ? [...past, step] : past, future: future.slice(0, -1) });
    if (did || out.kept) return out;
  }
}

/** A message's own button: that step, even if others came after it. */
export function carryStep(n: number, back: boolean): Carried | null {
  const { past, future } = useUndo.getState();
  const step = (back ? past : future).find((s) => s.n === n);
  if (!step) {
    hideToast();
    return null;
  }
  const out = carry(step, back);
  const did = out.ids.length > 0;
  if (back) useUndo.setState({ past: past.filter((s) => s !== step), future: did ? [...future, step] : future });
  else useUndo.setState({ past: did ? [...past, step] : past, future: future.filter((s) => s !== step) });
  return out;
}

/** After a restore: the steps no longer fit what is there. */
export function clearUndo(): void {
  useUndo.setState({ past: [], future: [] });
  hideToast();
}
