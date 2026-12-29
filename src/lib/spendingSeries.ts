import type { Expense } from '@/store/expenses';

export type ScrubPoint = { key: string; label: string; value: number; count: number };
export type SpendingPeriod = 'week' | 'month' | 'all';

export function spendingSeries(
  expenses: Expense[],
  period: SpendingPeriod,
  ym: { y: number; m: number },
  now = new Date(),
) {
  const dayLabel2 = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const points: ScrubPoint[] = [];
  const slot = new Map<string, number>();
  let start = 0;
  let axis: [string, string, string];
  if (period === 'all') {
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      slot.set(`${d.getFullYear()}-${d.getMonth()}`, points.length);
      points.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), value: 0, count: 0 });
    }
    start = 11;
    const f = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    axis = [f.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }), 'by month', 'now'];
    for (const e of expenses) {
      const d = new Date(e.createdAt);
      const i = slot.get(`${d.getFullYear()}-${d.getMonth()}`);
      if (i !== undefined) {
        points[i].value += e.amount;
        points[i].count++;
      }
    }
  } else {
    const days: Date[] = [];
    if (period === 'week') {
      for (let i = 6; i >= 0; i--) days.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
      start = 6;
      axis = [days[0].toLocaleDateString('en-US', { weekday: 'short' }), 'last 7 days', 'today'];
    } else {
      const n = new Date(ym.y, ym.m + 1, 0).getDate();
      for (let d = 1; d <= n; d++) days.push(new Date(ym.y, ym.m, d));
      const isNow = ym.y === now.getFullYear() && ym.m === now.getMonth();
      start = isNow ? now.getDate() - 1 : 0;
      axis = ['1', String(Math.round(n / 2)), String(n)];
    }
    days.forEach((d) => {
      const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      slot.set(k, points.length);
      points.push({ key: k, label: dayLabel2(d), value: 0, count: 0 });
    });
    for (const e of expenses) {
      const d = new Date(e.createdAt);
      const i = slot.get(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
      if (i !== undefined) {
        points[i].value += e.amount;
        points[i].count++;
      }
    }
  }
  return { points, start, axis };
}
