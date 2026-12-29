import { create } from 'zustand';

import type { SpendingPeriod } from '@/lib/spendingSeries';
import type { CategoryId } from '@/store/expenses';

/** How All entries should open. Without `search` the search field is just there, as always. */
export type EntriesAsk = { period: SpendingPeriod; search?: boolean; category?: CategoryId };

type HomeState = {
  /** A menu of the dock covers the screen: nothing else floats over it. */
  covered: boolean;
  /** The latest request for All entries (`n` tells two alike apart), or null to open it as it was left. */
  entries: (EntriesAsk & { n: number }) | null;
  /** The folder of notes that is open over the Notes page; 'loose': the notes in none. */
  folder: string | null;
};

/** Phone only, and never saved: what the parts of the home screen need to know of each other. */
export const useHome = create<HomeState>()(() => ({ covered: false, entries: null, folder: null }));

/** Opens a folder of notes, 'loose' for those in none, or null for the Notes page itself. */
export const openFolder = (folder: string | null) => useHome.setState({ folder });

let count = 0;
export const askEntries = (ask?: EntriesAsk) => useHome.setState({ entries: ask ? { ...ask, n: ++count } : null });
