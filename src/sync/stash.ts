import { CURRENCIES } from '@/lib/format';
import { useBookmarks } from '@/store/bookmarks';
import { useExpenses } from '@/store/expenses';
import { useLayout } from '@/store/layout';
import { useNotes } from '@/store/notes';
import { usePrefs } from '@/store/prefs';
import { useTasks } from '@/store/tasks';

import { stableJson } from './core/bytes';
import type { Change, Local, Source } from './core/engine';

/**
 * What hani syncs, as records the engine can carry (see core/engine.ts).
 *
 * Every expense, place, task, link, collection, folder and note is its own record
 * ("note:<id>"), so two devices can change different things at the same time. A few
 * settings travel as well. What stays on each device: light or dark, the folded sidebar,
 * which folders are open, how links are shown, and whether the tour was seen.
 */

type Plain = Record<string, unknown>;
type AnyStore = {
  getState: () => object;
  getInitialState: () => object;
  setState: (patch: Plain) => void;
  subscribe: (fn: () => void) => () => void;
};

type List = {
  kind: string;
  store: AnyStore;
  field: string;
  /** How the store keeps this list: newest first, or oldest first. */
  newestFirst: boolean;
  /** Records for which this is false are not synced. */
  keep?: (item: Plain) => boolean;
};

const LISTS: List[] = [
  { kind: 'expense', store: useExpenses, field: 'expenses', newestFirst: true },
  { kind: 'place', store: useExpenses, field: 'places', newestFirst: false },
  { kind: 'task', store: useTasks, field: 'tasks', newestFirst: false },
  { kind: 'bookmark', store: useBookmarks, field: 'bookmarks', newestFirst: true },
  { kind: 'collection', store: useBookmarks, field: 'collections', newestFirst: false },
  { kind: 'folder', store: useNotes, field: 'folders', newestFirst: false },
  {
    kind: 'note',
    store: useNotes,
    field: 'notes',
    newestFirst: true,
    // A note with nothing in it yet (just opened) is not worth sending; the app drops those itself.
    keep: (n) => !!(String(n.title ?? '').trim() || String(n.body ?? '').trim() || (Array.isArray(n.tags) && n.tags.length) || (Array.isArray(n.photos) && n.photos.length)),
  },
];

/** Settings that travel: a named record holding a few fields of one store. */
type Single = { key: string; store: AnyStore; fields: string[]; ok: (value: Plain) => boolean };

const SINGLES: Single[] = [
  {
    key: 'money:settings',
    store: useExpenses,
    fields: ['currency', 'monthlyBudget'],
    ok: (v) => CURRENCIES.some((c) => c.code === v.currency) && typeof v.monthlyBudget === 'number' && Number.isFinite(v.monthlyBudget) && v.monthlyBudget >= 0,
  },
  { key: 'home:order', store: useLayout, fields: ['order'], ok: (v) => Array.isArray(v.order) && v.order.every((k) => typeof k === 'string') },
  { key: 'look:palette', store: usePrefs, fields: ['palette'], ok: (v) => typeof v.palette === 'string' },
];

/** Every store that holds synced data. */
export const SYNCED_STORES: AnyStore[] = [...new Set([...LISTS.map((l) => l.store), ...SINGLES.map((s) => s.store)])];

const isPlain = (v: unknown): v is Plain => typeof v === 'object' && v !== null && !Array.isArray(v);
const pick = (from: object, fields: string[]) => Object.fromEntries(fields.map((f) => [f, (from as Plain)[f]]));
const listOf = (l: List) => ((l.store.getState() as Plain)[l.field] as Plain[]) ?? [];

function read(): Map<string, Local> {
  const out = new Map<string, Local>();
  for (const l of LISTS) {
    for (const item of listOf(l)) {
      if (typeof item.id !== 'string' || (l.keep && !l.keep(item))) continue;
      const stamp = typeof item.updatedAt === 'number' ? item.updatedAt : typeof item.createdAt === 'number' ? item.createdAt : undefined;
      out.set(`${l.kind}:${item.id}`, { value: item, stamp });
    }
  }
  for (const s of SINGLES) {
    const value = pick(s.store.getState(), s.fields);
    // Untouched settings are dated at the dawn of time, so a new device's defaults never
    // replace the real settings already in the stash.
    const untouched = stableJson(value) === stableJson(pick(s.store.getInitialState(), s.fields));
    out.set(s.key, { value, stamp: untouched ? 1 : undefined });
  }
  return out;
}

function apply(changes: Change[]) {
  const patches = new Map<AnyStore, Plain>();
  const patch = (store: AnyStore) => patches.get(store) ?? patches.set(store, {}).get(store)!;

  for (const l of LISTS) {
    const mine = changes.filter((c) => c.key.startsWith(`${l.kind}:`));
    if (mine.length === 0) continue;
    const prefix = l.kind.length + 1;
    const gone = new Set(mine.filter((c) => c.value === null).map((c) => c.key.slice(prefix)));
    const put = new Map<string, Plain>();
    for (const c of mine) {
      const id = c.key.slice(prefix);
      // Only take a record that is what its key says it is.
      if (isPlain(c.value) && c.value.id === id) put.set(id, c.value);
    }

    let added = false;
    const next = listOf(l)
      .filter((item) => !gone.has(item.id as string))
      .map((item) => {
        const fresh = put.get(item.id as string);
        if (fresh) put.delete(item.id as string);
        return fresh ?? item;
      });
    for (const fresh of put.values()) {
      next.push(fresh);
      added = true;
    }
    // New arrivals slot in by when they were made, the way the store orders its own.
    if (added) {
      const made = (x: Plain) => (typeof x.createdAt === 'number' ? x.createdAt : 0);
      next.sort((a, b) => (l.newestFirst ? made(b) - made(a) : made(a) - made(b)));
    }
    patch(l.store)[l.field] = next;
  }

  for (const s of SINGLES) {
    const change = changes.find((c) => c.key === s.key);
    if (!change || !isPlain(change.value)) continue;
    const value = pick(change.value, s.fields);
    if (s.ok(value)) Object.assign(patch(s.store), value);
  }

  // A collection that was open on screen may be gone now: fall back to the home page.
  const bookmarks = patches.get(useBookmarks);
  if (bookmarks?.collections) {
    const { scope, openCollections } = useBookmarks.getState();
    const ids = new Set((bookmarks.collections as Plain[]).map((c) => c.id));
    if (typeof scope !== 'string' && !ids.has(scope.collectionId)) bookmarks.scope = 'home';
    bookmarks.openCollections = openCollections.filter((id) => ids.has(id));
  }
  const notes = patches.get(useNotes);
  if (notes?.folders) {
    const ids = new Set((notes.folders as Plain[]).map((f) => f.id));
    notes.openFolders = useNotes.getState().openFolders.filter((id) => ids.has(id));
  }

  for (const [store, p] of patches) store.setState(p);
}

/** hani's data, as the sync engine sees it. */
export const stash: Source = { read, apply };
