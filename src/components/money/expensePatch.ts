import { dateKey } from '@/lib/format';
import { CATEGORIES, type CategoryId, type Expense, type Place } from '@/store/expenses';

import { onDay, type Patch } from './expenseActions';

/** What the form says now, worked out: the amount as a number, the place as one that still exists. */
type Filled = { amount: number; title: string; category: CategoryId; place?: Place; day: string };

/** An expense without a title is called after its place, or else its category. */
export const nameFor = (title: string, category: CategoryId, place?: Place) => title.trim() || place?.name || CATEGORIES[category].label;

/**
 * What saving the form of `e` changes. Only what was touched in it (`touched`): the rest may
 * have been changed by a sync while the form was open, and stays as it is by now.
 */
export function expensePatch(e: Expense, touched: ReadonlySet<string>, now: Filled, places: Place[]): Patch {
  const patch: Patch = {};
  if (touched.has('amount') && now.amount !== e.amount) patch.amount = now.amount;
  if (touched.has('category') && now.category !== e.category) patch.category = now.category;
  if (touched.has('placeId') && now.place?.id !== e.placeId) patch.placeId = now.place?.id;
  if (touched.has('day') && now.day !== dateKey(new Date(e.createdAt))) patch.createdAt = onDay(now.day, e.createdAt);

  const category = patch.category ?? e.category;
  const place = 'placeId' in patch ? now.place : places.find((p) => p.id === e.placeId);
  // A name nobody typed goes along with what it was taken from.
  const wasNamed = [CATEGORIES[e.category].label, places.find((p) => p.id === e.placeId)?.name].includes(e.title);
  const title = touched.has('title')
    ? nameFor(now.title, category, place)
    : wasNamed && ('category' in patch || 'placeId' in patch)
      ? nameFor('', category, place)
      : e.title;
  if (title !== e.title) patch.title = title;
  return patch;
}
