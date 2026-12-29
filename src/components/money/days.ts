import { dateKey, dayLabel } from '@/lib/format';
import { newestFirst, type CategoryId, type Expense } from '@/store/expenses';

export type Day = { key: string; title: string; total: number; data: Expense[] };

/** Expenses that are in order, day by day, each with what it cost. */
export function groupByDay(list: Expense[]): Day[] {
  const days: Day[] = [];
  for (const e of list) {
    const key = dateKey(new Date(e.createdAt));
    const last = days[days.length - 1];
    if (last?.key === key) {
      last.data.push(e);
      last.total += e.amount;
    } else days.push({ key, title: dayLabel(e.createdAt), total: e.amount, data: [e] });
  }
  return days;
}

/** Home shows whole days, so that a day's total is that of its rows, until it has this many. */
const ENOUGH = 5;
/** One very busy day: its total still counts everything, and the rest is a tap away. */
const MOST = 8;

/** The latest days for Money's home. */
export function homeDays(expenses: Expense[]): Day[] {
  const shown: Day[] = [];
  let rows = 0;
  for (const day of groupByDay(newestFirst(expenses))) {
    if (rows >= ENOUGH) break;
    shown.push({ ...day, data: day.data.slice(0, Math.max(1, MOST - rows)) });
    rows += day.data.length;
  }
  return shown;
}

/** What each category cost, the dearest first. */
export function byCategory(list: Expense[]): [CategoryId, number][] {
  const sums = new Map<CategoryId, number>();
  for (const e of list) sums.set(e.category, (sums.get(e.category) ?? 0) + e.amount);
  return [...sums].sort((a, b) => b[1] - a[1]);
}

/** What can be spent each day, today too, for the budget to last the month. Rounded down: never a promise of more. */
export function perDay(left: number, today: Date) {
  const days = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate() - today.getDate() + 1;
  return { days, amount: Math.floor(Math.max(0, left) / days) };
}
