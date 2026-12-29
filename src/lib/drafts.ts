import { useEffect, useRef, useState } from 'react';

import { useIsDesktop } from './useDesktop';

/**
 * What was typed into a form that was put away without saving. A sheet can be swiped away
 * at any moment, so instead of asking first the form remembers and fills in again when it
 * is next opened. In memory only.
 */
type Fields = Record<string, unknown>;
const kept = new Map<string, Fields>();

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Only the fields that differ from how the form starts, so the others keep following the item. */
export function changedFrom<T extends Fields>(start: T, now: T): Partial<T> {
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => !same(v, start[k]))) as Partial<T>;
}

/** Remembers a form, or forgets it once nothing in it differs any more. */
export function keepDraft<T extends Fields>(key: string, start: T, now: T) {
  const changed = changedFrom(start, now);
  if (Object.keys(changed).length) kept.set(key, changed);
  else kept.delete(key);
}
/** Fills in a form that is about to open, over whatever was kept of it. */
export const fillDraft = (key: string, fields: Fields) => void kept.set(key, { ...kept.get(key), ...fields });
export const draftOf = (key: string): Fields | undefined => kept.get(key);
export const dropDraft = (key: string) => void kept.delete(key);
/** Say, after a backup is restored. */
export const dropDrafts = () => kept.clear();

export type Draft<T extends Fields> = {
  values: T;
  /** How the form opened. */
  first: T;
  /** The fields that differ from that. An edit saves only these: a sync may have changed the others meanwhile. */
  touched: ReadonlySet<string>;
  set: (patch: Partial<T>) => void;
  /** Filled in from last time: the sheet shows "Clear". */
  restored: boolean;
  /** Empties the form and forgets it ("Clear", "Add another"). */
  clear: () => void;
  /** Saved: forget it. Call this before closing the sheet. */
  done: () => void;
};

/**
 * The fields of a form, kept if it is closed unsaved. `key` is one per form for new things
 * ("expense:new") and one per item for edits (`expense:${id}`). `start` is how the form
 * opens when nothing was kept. The desktop asks for nothing and keeps nothing, as before.
 */
export function useDraft<T extends Fields>(key: string, start: T): Draft<T> {
  const desktop = useIsDesktop();
  // How the form opened. What it starts from may change while it is open (the date, a sync).
  const [first, setFirst] = useState(start);
  const [values, setValues] = useState<T>(() => ({ ...start, ...(desktop ? undefined : draftOf(key)) }));
  const [restored, setRestored] = useState(() => !desktop && !!draftOf(key));
  const saved = useRef(false);
  useEffect(() => {
    if (!desktop && !saved.current) keepDraft(key, first, values);
  }, [desktop, key, first, values]);

  return {
    values,
    first,
    touched: new Set(Object.keys(changedFrom(first, values))),
    set: (patch) => setValues((was) => ({ ...was, ...patch })),
    restored,
    clear: () => {
      saved.current = false;
      dropDraft(key);
      setFirst(start);
      setValues(start);
      setRestored(false);
    },
    done: () => {
      saved.current = true;
      dropDraft(key);
    },
  };
}
