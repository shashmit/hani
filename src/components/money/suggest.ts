import { CATEGORIES, newestFirst, type CategoryId, type Expense, type Place } from '@/store/expenses';

/** What the phone's expense form can fill in by itself, from what was spent before. */

const plain = (s: string) => s.trim().toLowerCase();

/**
 * The category to start from: the one last used with this title, else with this place, else
 * the one of the latest expense, else Food.
 */
export function guessCategory(expenses: Expense[], title: string, placeId?: string): CategoryId {
  const list = newestFirst(expenses);
  const name = plain(title);
  const like =
    (name && list.find((e) => plain(e.title) === name)) || (placeId && list.find((e) => e.placeId === placeId)) || list[0];
  return like ? like.category : 'food';
}

/** Whether something was bought under this title before. Its category then beats anyone's guess. */
export const boughtBefore = (expenses: Expense[], title: string) => !!plain(title) && expenses.some((e) => plain(e.title) === plain(title));

/**
 * Up to three earlier expenses to repeat, newest first and one per title: those with `typed`
 * in their title, or simply the latest. One that was never given a title (it is called after
 * its place or category) is left out, and so is the title that is already typed in full.
 */
export function earlierTitles(expenses: Expense[], places: Place[], typed: string): Expense[] {
  const q = plain(typed);
  const seen = new Set<string>([q, '', ...places.map((p) => plain(p.name)), ...Object.values(CATEGORIES).map((c) => plain(c.label))]);
  const found: Expense[] = [];
  for (const e of newestFirst(expenses)) {
    const name = plain(e.title);
    if (seen.has(name) || !name.includes(q)) continue;
    seen.add(name);
    found.push(e);
    if (found.length === 3) break;
  }
  return found;
}
