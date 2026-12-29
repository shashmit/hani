import type { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';

import { BLOCKS } from '@/blocks';
import { openPalette } from '@/lib/deskMenu';
import { addDays, dateKey } from '@/lib/format';
import { carryStep, redo, toast, undo, undoable, useUndo, type Carried } from '@/lib/undo';
import { useBookmarks, isLive } from '@/store/bookmarks';
import { deskListens, listedIn, useDesk, type BlockKey } from '@/store/desk';
import { orderBlocks, useLayout } from '@/store/layout';
import { useNotes } from '@/store/notes';
import { useTasks } from '@/store/tasks';

import { toggleSide } from './DeskSplit';
import { keyLabel } from './frame';

/**
 * Everything the window can be told to do, in one list. The shortcuts, the command box and
 * the tooltips all read it, so they cannot disagree. (Block pages should not import this
 * file: it imports them.)
 */
export type Command = {
  id: string;
  title: string;
  /** Whose it is: a block's own, a place to go, or the window's. */
  group: BlockKey | 'go' | 'window';
  icon: ComponentProps<typeof Feather>['name'];
  /** Shortcuts, first one shown: "shift+mod+b". */
  keys?: string[];
  /** Other words people may type for it. */
  also?: string;
  /** Works while a text field has the keyboard too. True unless said otherwise. */
  inFields?: boolean;
  /** Left out of the command box (it is about the box itself, or depends on where you are). */
  hidden?: boolean;
  when?: () => boolean;
  run: () => void;
};

// ---- Getting home first ----

let path = '/';
let waiting: (() => void) | null = null;

/** Told by <DeskHost /> on every page change. */
export function setDeskPath(next: string) {
  path = next;
  if (path !== '/' || !waiting) return;
  const go = waiting;
  waiting = null;
  // A beat later, so the home page is up and listening.
  setTimeout(go, 0);
}

/** Runs something that needs the blocks on screen, leaving Settings first if that is open. */
export function atHome(run: () => void) {
  if (path === '/') return run();
  waiting = run;
  router.dismissTo('/');
}

// ---- Blocks ----

export const homeBlocks = () => orderBlocks(BLOCKS, useLayout.getState().order);
export const openBlock = () => (useDesk.getState().block ?? homeBlocks()[0].key) as BlockKey;

export const goTo = (block: BlockKey) => {
  useDesk.getState().setBlock(block);
  atHome(() => {});
};

/** A new item in a block: the cursor goes to its add line, or a blank note opens. */
export function compose(block: BlockKey) {
  atHome(() => {
    const d = useDesk.getState();
    d.setBlock(block);
    if (block === 'notes') {
      const scope = d.notesScope;
      const folderId = typeof scope === 'object' ? scope.folderId : undefined;
      // Pinned and search results would hide the new note from its own list.
      if (scope === 'pinned') d.setNotesScope('all');
      d.setQuery('notes', '');
      let id = '';
      undoable('New note', () => {
        id = useNotes.getState().addNote({ folderId });
      });
      openNote(id);
    } else if (deskListens('compose', block)) d.signal('compose', block);
    else router.push(BLOCKS.find((b) => b.key === block)!.addRoute);
  });
}

/** Opens a note with the cursor in it. */
export function openNote(id: string) {
  const d = useDesk.getState();
  d.select('notes', id);
  if (deskListens('edit', 'notes') || deskListens('reveal', 'notes')) d.signal('edit', 'notes', id);
  else router.push({ pathname: '/note/[id]', params: { id } });
}

/** Shows an item in its block, selected. */
export function reveal(block: BlockKey, id: string) {
  atHome(() => {
    useDesk.getState().signal('reveal', block, id);
    if (block === 'notes' && !deskListens('reveal', 'notes')) router.push({ pathname: '/note/[id]', params: { id } });
  });
}

export function focusSearch() {
  const el = document.getElementById('desk-search') as HTMLInputElement | null;
  el?.focus();
  el?.select();
}

// ---- Undo, where you can see it ----

/** Pages with a form on them. */
export const FORM = /^\/(add-|budget|collection|folder|sync|onboarding)/;

/** Once what has just changed is drawn. */
const drawn = (run: () => void) => requestAnimationFrame(() => requestAnimationFrame(run));

/**
 * After an undo or redo: what changed must be on screen, or a message says what happened.
 * `go`: from another block or page, go to where it was. (Not for a message's own button,
 * which has just named it.)
 */
function showCarried(run: () => Carried | null, go: boolean) {
  const from = path;
  const here = from === '/' ? openBlock() : null;
  // Rows that are about to go can only be looked for before.
  const before = here ? listedIn(here) : [];
  const did = run();
  if (!did) return;
  if (did.ids.length === 0) return toast(`${did.label}: can’t be ${did.back ? 'undone' : 'redone'}, it has changed since`);

  const say = () => toast(`${did.back ? 'Undid' : 'Redid'}: ${did.label}`, { step: did.step, button: did.back ? 'redo' : 'undo' });
  // On a form or in Settings a message's button stays put.
  if (from !== '/' && (!go || FORM.test(from))) return say();
  if (here !== did.block && !go) return say();

  const away = here !== did.block;
  atHome(() => {
    if (away) useDesk.getState().setBlock(did.block);
    drawn(() => {
      const { signal, selected } = useDesk.getState();
      const now = listedIn(did.block);
      const hidden = !!did.id && !now.includes(did.id);
      if (hidden) signal('reveal', did.block, did.id);
      else if (away) signal('list', did.block);
      const seen =
        !hidden && did.ids.some((id) => before.includes(id) || now.includes(id)) && (did.block !== 'notes' || !did.id || selected.notes === did.id);
      if (away || !seen) say();
    });
  });
}

export const takeBack = () => showCarried(undo, true);
export const putBack = () => showCarried(redo, true);
/** The button on a message. */
export const carryFromToast = (n: number, back: boolean) => showCarried(() => carryStep(n, back), false);

const toDay = (day: string) => {
  useDesk.getState().setQuery('tasks', '');
  useDesk.getState().setTasksView('day');
  useTasks.getState().setSelectedDate(day);
};
const isOverdue = () => useTasks.getState().tasks.some((t) => !t.parentId && !t.done && t.date < dateKey());

// ---- The list ----

const FIXED: Command[] = [
  // Money
  { id: 'new-expense', title: 'New expense', group: 'money', icon: 'plus', keys: ['mod+e'], also: 'add spending', run: () => compose('money') },
  { id: 'all-entries', title: 'All entries', group: 'money', icon: 'list', run: () => (useDesk.getState().setPlaceId(null), goTo('money')) },
  { id: 'budget', title: 'Budget and places', group: 'money', icon: 'sliders', keys: ['shift+mod+b'], run: () => atHome(() => router.push('/budget')) },
  // Tasks
  { id: 'new-task', title: 'New task', group: 'tasks', icon: 'plus', keys: ['mod+t'], also: 'add to-do', run: () => compose('tasks') },
  { id: 'today', title: 'Today', group: 'tasks', icon: 'sun', run: () => (toDay(dateKey()), goTo('tasks')) },
  { id: 'tomorrow', title: 'Tomorrow', group: 'tasks', icon: 'sunrise', run: () => (toDay(addDays(dateKey(), 1)), goTo('tasks')) },
  { id: 'overdue', title: 'Overdue tasks', group: 'tasks', icon: 'alert-circle', when: isOverdue, run: () => (useDesk.getState().setQuery('tasks', ''), useDesk.getState().setTasksView('overdue'), goTo('tasks')) },
  {
    id: 'bring-overdue',
    title: 'Bring overdue tasks to today',
    group: 'tasks',
    icon: 'corner-down-right',
    when: isOverdue,
    run: () => undoable('Moved overdue tasks to Today', () => useTasks.getState().bringOverdueTo(dateKey()), { toast: true }),
  },
  // Bookmarks
  { id: 'new-link', title: 'New bookmark', group: 'bookmarks', icon: 'plus', keys: ['mod+l'], also: 'add link url', run: () => compose('bookmarks') },
  { id: 'new-collection', title: 'New collection', group: 'bookmarks', icon: 'folder-plus', run: () => atHome(() => router.push('/collection')) },
  { id: 'favorites', title: 'Favorites', group: 'bookmarks', icon: 'star', run: () => (useBookmarks.getState().setScope('favorites'), goTo('bookmarks')) },
  {
    id: 'trash',
    title: 'Trash',
    group: 'bookmarks',
    icon: 'trash-2',
    when: () => useBookmarks.getState().bookmarks.some((b) => !isLive(b)),
    run: () => (useBookmarks.getState().setScope('trash'), goTo('bookmarks')),
  },
  // Notes
  { id: 'new-note', title: 'New note', group: 'notes', icon: 'plus', keys: ['shift+mod+n'], also: 'write', run: () => compose('notes') },
  { id: 'new-folder', title: 'New folder', group: 'notes', icon: 'folder-plus', run: () => atHome(() => router.push('/folder')) },
  // The window
  { id: 'new', title: 'New item', group: 'window', icon: 'plus', keys: ['mod+n'], hidden: true, run: () => compose(openBlock()) },
  { id: 'search', title: 'Search', group: 'window', icon: 'search', keys: ['mod+f'], also: 'find', run: () => atHome(focusSearch) },
  { id: 'palette', title: 'Commands', group: 'window', icon: 'command', keys: ['mod+k'], hidden: true, run: openPalette },
  { id: 'undo', title: 'Undo', group: 'window', icon: 'corner-up-left', keys: ['mod+z'], inFields: false, when: () => useUndo.getState().past.length > 0, run: takeBack },
  { id: 'redo', title: 'Redo', group: 'window', icon: 'corner-up-right', keys: ['shift+mod+z'], inFields: false, when: () => useUndo.getState().future.length > 0, run: putBack },
  {
    id: 'sidebar',
    title: 'Show or hide the sidebar',
    group: 'window',
    icon: 'sidebar',
    keys: ['mod+\\', 'ctrl+mod+s'],
    run: () => useLayout.getState().setRailOnly(!useLayout.getState().railOnly),
  },
  { id: 'side', title: 'Show or hide the side column', group: 'window', icon: 'columns', keys: ['alt+mod+i'], also: 'details inspector note list', run: () => atHome(() => toggleSide(openBlock())) },
  {
    id: 'settings',
    title: 'Settings',
    group: 'go',
    icon: 'settings',
    keys: ['mod+,'],
    also: 'preferences theme backup sync',
    run: () => path !== '/settings' && router.push('/settings'),
  },
];

/** The list as it stands: the blocks come in the user's own order, ⌘1 first. */
export function commands(): Command[] {
  const blocks = homeBlocks().map((b, i): Command => {
    const key = b.key as BlockKey;
    return { id: `go-${key}`, title: b.title, group: 'go', icon: b.icon, keys: [`mod+${i + 1}`], run: () => goTo(key) };
  });
  return [...blocks, ...FIXED];
}

/** A command's shortcut as it is written on this computer, for tooltips and buttons. */
export function keysOf(id: string) {
  const first = commands().find((c) => c.id === id)?.keys?.[0];
  return first ? keyLabel(first) : undefined;
}
