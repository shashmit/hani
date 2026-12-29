import { router } from 'expo-router';

import { openMenu, type Anchor, type MenuEntry } from '@/lib/deskMenu';
import { currencyInfo, dateKey, keyToDate, type Currency } from '@/lib/format';
import { undoable } from '@/lib/undo';
import { useDesk } from '@/store/desk';
import { CATEGORIES, placeFill, useExpenses, type CategoryId, type Expense } from '@/store/expenses';

/** What can be done to an expense, on the desktop and the phone. All of it can be undone. */

export const CATEGORY_IDS = Object.keys(CATEGORIES) as CategoryId[];

const NBSP = '\u00a0';
/** The currency's own sign, for in front of a field. */
export const symbolOf = (currency: Currency) => {
  const parts = new Intl.NumberFormat(currencyInfo(currency).locale, { style: 'currency', currency }).formatToParts(0);
  return parts.find((p) => p.type === 'currency')?.value.replace(NBSP, '') ?? currency;
};

/**
 * An amount as typed: "280", "12.5", "12,5", "1,840" or "1,00,000.50". Null if it isn't one
 * above zero. A comma before three digits groups thousands (in euros, a dot does).
 */
export function parseAmount(text: string, currency: Currency): number | null {
  const t = text.replace(/\s/g, '');
  if (!/^[\d.,]*\d[.,]?$|^[.,]\d+$/.test(t)) return null;
  const group = currency === 'EUR' ? '.' : ',';
  const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  let whole = t;
  let part = '';
  if (last >= 0) {
    const sign = t[last];
    const tail = t.slice(last + 1);
    const mixed = t.includes('.') && t.includes(',');
    const repeats = t.indexOf(sign) !== last;
    const groups = !mixed && (repeats || (sign === group && tail.length === 3 && t[0] !== '0'));
    if (!groups) {
      whole = t.slice(0, last);
      part = tail;
    }
  }
  const value = Math.round(parseFloat(`${whole.replace(/[.,]/g, '') || '0'}.${part || '0'}`) * 100) / 100;
  return Number.isFinite(value) && value > 0 ? value : null;
}

export const cleanAmount = (t: string) => t.replace(/[^0-9.,]/g, '');

/** When money spent on a past day was spent: noon, unless a time of day is given to keep. */
export function onDay(day: string, time?: number) {
  const d = keyToDate(day);
  if (time === undefined) d.setHours(12, 0, 0, 0);
  else {
    const t = new Date(time);
    d.setHours(t.getHours(), t.getMinutes(), t.getSeconds(), t.getMilliseconds());
  }
  return Math.min(d.getTime(), Date.now());
}

export function categoryItems(now: CategoryId | null, pick: (id: CategoryId) => void): MenuEntry[] {
  return CATEGORY_IDS.map((id) => ({
    label: CATEGORIES[id].label,
    dot: CATEGORIES[id].color,
    checked: id === now,
    onPress: () => pick(id),
  }));
}

/** Who asked for a new place. They get it once it is made. */
let asking: ((id: string) => void) | null = null;
let after: (() => void) | undefined;

/** Opens a small form for a place, and gives it to what it is for (an expense, or the add line). `then`: once it is closed. */
export function newPlace(pick: (id: string) => void, then?: () => void) {
  asking = pick;
  after = then;
  router.push({ pathname: '/budget', params: { place: 'new' } });
}

/** The form is gone, and the page can have the keyboard again. */
export function newPlaceClosed() {
  asking = null;
  const run = after;
  after = undefined;
  // After the form has given the keyboard back to where it was.
  if (run) setTimeout(run, 0);
}

/** Makes a place. With `forAsker`, it goes to whoever opened the form. */
export function addPlace(name: string, amount: number, forAsker = false) {
  undoable(`Added ${name}`, () => {
    useExpenses.getState().addPlace({ name, amount });
    const made = useExpenses.getState().places.at(-1);
    if (forAsker && made) asking?.(made.id);
  });
}

/** "No place", the places, and a way to make one. */
export function placeItems(now: string | undefined, pick: (id: string | undefined) => void, then?: () => void): MenuEntry[] {
  const { places } = useExpenses.getState();
  return [
    { label: 'No place', checked: !now, onPress: () => pick(undefined) },
    ...places.map((p) => ({ label: p.name, dot: placeFill(p), checked: p.id === now, onPress: () => pick(p.id) })),
    'separator',
    { label: 'New place…', icon: 'plus' as const, onPress: () => newPlace(pick, then) },
  ];
}

export type Patch = Partial<Pick<Expense, 'title' | 'amount' | 'category' | 'placeId' | 'createdAt'>>;

export function editExpense(e: Expense, patch: Patch) {
  undoable(`Edited ${e.title}`, () => useExpenses.getState().updateExpense(e.id, patch));
}

export function removeExpense(e: Expense) {
  undoable(`Deleted ${e.title}`, () => useExpenses.getState().removeExpense(e.id), { toast: true });
}

export function duplicateExpense({ title, amount, category, placeId }: Expense) {
  undoable(`Added ${title} to Today`, () => useExpenses.getState().addExpense({ title, amount, category, placeId }), { toast: true });
}

export function expenseMenu(e: Expense, at: Anchor) {
  openMenu(at, [
    { label: 'Edit', icon: 'edit-2', keys: '⏎', onPress: () => useDesk.getState().signal('edit', 'money', e.id) },
    { label: 'Duplicate to today', icon: 'copy', onPress: () => duplicateExpense(e) },
    { label: 'Category', icon: 'tag', submenu: categoryItems(e.category, (category) => editExpense(e, { category })) },
    { label: 'Place', icon: 'map-pin', submenu: placeItems(e.placeId, (placeId) => editExpense(e, { placeId })) },
    'separator',
    { label: 'Delete', icon: 'trash-2', keys: '⌫', danger: true, onPress: () => removeExpense(e) },
  ]);
}

export const isToday = (day: string) => day === dateKey();
