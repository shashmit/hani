import { useEffect, useEffectEvent, useRef } from 'react';
import { create } from 'zustand';

import { useBlockActive } from '@/lib/blockSpace';

export type BlockKey = 'money' | 'tasks' | 'bookmarks' | 'notes';
/** Which notes the list shows. */
export type NotesScope = 'all' | 'pinned' | { folderId: string };
/**
 * Short messages from the shell to a block's page:
 *  - compose: put the cursor on the add line (notes: not used, a note is made at once)
 *  - edit:    put the cursor in the details of `id` (notes: in the note's text)
 *  - list:    hand the keyboard back to the list ('first' as the id: and pick its first row)
 *  - reveal:  `id` was picked in the command box and is now selected; adjust filters to show it
 */
export type DeskSignal = 'compose' | 'edit' | 'list' | 'reveal';

type Sent = { n: number; at: number; id?: string };

type DeskState = {
  /** The block the window is on (null until one is picked: the first in the user's order). */
  block: string | null;
  setBlock: (key: string) => void;
  /** The selected row in each block. For notes, the note that is open. */
  selected: Record<string, string | null>;
  select: (block: BlockKey, id: string | null) => void;
  /** What is typed in the toolbar's search field, per block. */
  query: Record<string, string>;
  setQuery: (block: BlockKey, q: string) => void;
  /** The side column where it fits beside the list. */
  sideOpen: boolean;
  /** The side column laid over the list, in a narrow window. */
  sideOver: boolean;
  /** The list pane in Notes. */
  noteListOpen: boolean;
  setSide: (p: Partial<{ sideOpen: boolean; sideOver: boolean; noteListOpen: boolean }>) => void;
  /** Money shows this place only. */
  placeId: string | null;
  setPlaceId: (id: string | null) => void;
  tasksView: 'day' | 'overdue';
  setTasksView: (v: 'day' | 'overdue') => void;
  notesScope: NotesScope;
  setNotesScope: (s: NotesScope) => void;
  signal: (kind: DeskSignal, block: BlockKey, id?: string) => void;
  /** The latest signal of each kind. Read it through `useDeskSignal`. */
  sent: Record<string, Sent>;
};

let count = 0;
const slot = (kind: DeskSignal, block: BlockKey) => `${kind}:${block}`;

/** A side column field being typed in saves (it does so on blur) before the item under it changes. */
export function settleField() {
  if (typeof document === 'undefined') return;
  const el = document.activeElement as HTMLElement | null;
  if (el?.dataset?.deskInput !== undefined) el.blur();
}

/**
 * Desktop only, and never saved: where the window is and what is picked in it. Kept
 * outside the pages so the sidebar, toolbar, shortcuts and command box all work on the
 * same state, from any page.
 */
export const useDesk = create<DeskState>()((set, get) => ({
  block: null,
  setBlock: (block) => {
    if (block !== get().block) settleField();
    set({ block, sideOver: false });
  },
  selected: {},
  select: (block, id) => {
    if ((get().selected[block] ?? null) === id) return;
    settleField();
    set((s) => ({ selected: { ...s.selected, [block]: id } }));
  },
  query: {},
  setQuery: (block, q) => set((s) => ({ query: { ...s.query, [block]: q } })),
  sideOpen: true,
  sideOver: false,
  noteListOpen: true,
  setSide: (p) => set(p),
  placeId: null,
  setPlaceId: (placeId) => set({ placeId }),
  tasksView: 'day',
  setTasksView: (tasksView) => set({ tasksView }),
  notesScope: 'all',
  setNotesScope: (notesScope) => set({ notesScope }),
  signal: (kind, block, id) => {
    if (kind === 'reveal') {
      settleField();
      set((s) => ({
        block,
        sideOver: s.block === block && s.sideOver,
        query: { ...s.query, [block]: '' },
        selected: { ...s.selected, [block]: id ?? null },
      }));
    }
    set((s) => ({ sent: { ...s.sent, [slot(kind, block)]: { n: ++count, at: Date.now(), id } } }));
  },
  sent: {},
}));

/** The rows each block's list holds right now, on screen or further down. Kept by `useDeskList`. */
const listed: Partial<Record<BlockKey, readonly string[]>> = {};
export const setListed = (block: BlockKey, ids: readonly string[]) => void (listed[block] = ids);
export const listedIn = (block: BlockKey): readonly string[] => listed[block] ?? [];

/** A pane that mounts because of a signal still gets it, if it comes up within this time. */
const FRESH_MS = 1000;
const taken: Record<string, number> = {};
const listeners: Record<string, number> = {};

/** Whether any mounted page answers this signal. */
export const deskListens = (kind: DeskSignal, block: BlockKey) => (listeners[slot(kind, block)] ?? 0) > 0;

/**
 * Runs fn for each signal sent after mount, once the pane is on screen. It also catches a
 * signal sent just before mount if nobody has answered it yet: selecting a note and
 * sending `edit` in one go reaches the editor that opens for that note.
 * `peek`: listen without counting as the answer.
 */
export function useDeskSignal(kind: DeskSignal, block: BlockKey, fn: (id?: string) => void, peek = false): void {
  const key = slot(kind, block);
  const active = useBlockActive();
  const sent = useDesk((s) => s.sent[key]);
  const seen = useRef<number | null>(null);
  const run = useEffectEvent(fn);

  useEffect(() => {
    if (peek) return;
    listeners[key] = (listeners[key] ?? 0) + 1;
    return () => {
      listeners[key]--;
    };
  }, [key, peek]);

  useEffect(() => {
    if (seen.current === null) {
      const missed = sent && (taken[key] ?? 0) < sent.n && Date.now() - sent.at < FRESH_MS;
      seen.current = missed ? sent.n - 1 : (sent?.n ?? 0);
    }
    if (!sent || !active || sent.n <= seen.current) return;
    seen.current = sent.n;
    if (!peek) taken[key] = sent.n;
    run(sent.id);
  }, [key, sent, active, peek]);
}
