// Tests for how the phone's Money home sums things up.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { acornsLeft, acornWorth, heapRows } from '../src/components/acorns/heap.ts';
import { byCategory, homeDays, perDay } from '../src/components/money/days.ts';

const at = (day, h = 12) => new Date(2026, 11, day, h).getTime();
const e = (day, amount, category = 'food', h) => ({ id: `${day}-${amount}-${h}`, title: 'x', amount, category, createdAt: at(day, h) });

test('home shows whole days until there are enough rows', () => {
  const list = [e(20, 1), e(21, 2), e(22, 3), e(22, 4, 'food', 9), e(23, 5), e(24, 6), e(24, 7, 'fun', 8)];
  const days = homeDays(list);
  assert.deepEqual(days.map((d) => [d.key, d.total, d.data.length]), [['2026-12-24', 13, 2], ['2026-12-23', 5, 1], ['2026-12-22', 7, 2]]);
});
test('a very busy day is cut short, but its total is not', () => {
  const [day, ...rest] = homeDays(Array.from({ length: 12 }, (_, i) => e(24, 10, 'food', i)));
  assert.deepEqual([day.data.length, day.total, rest.length], [8, 120, 0]);
});
test('categories, the dearest first', () => {
  assert.deepEqual(byCategory([e(1, 5), e(2, 20, 'bills'), e(3, 7)]), [['bills', 20], ['food', 12]]);
});
test('what a day can cost counts today, and is never rounded up', () => {
  assert.deepEqual(perDay(1000, new Date(2026, 11, 29)), { days: 3, amount: 333 });
  assert.deepEqual(perDay(50, new Date(2026, 11, 31)), { days: 1, amount: 50 });
  assert.equal(perDay(-20, new Date(2026, 11, 29)).amount, 0);
});

test('an acorn is a round amount, and a full stash is at most 40', () => {
  for (const [budget, worth] of [[30000, 1000], [40000, 1000], [45000, 2000], [500, 20], [12, 1], [0, 0]]) {
    assert.equal(acornWorth(budget), worth, String(budget));
    assert.ok(acornsLeft(budget, worth) <= 40);
  }
  assert.deepEqual([acornsLeft(10, 1000), acornsLeft(0, 1000), acornsLeft(-5, 1000)], [1, 0, 0]);
});
test('the heap holds every acorn, and no row is wider than the one under it', () => {
  for (let n = 0; n <= 40; n++) {
    const rows = heapRows(n);
    assert.equal(rows.reduce((a, b) => a + b, 0), n);
    assert.ok(rows.every((r, i) => r > 0 && (i === 0 || r <= rows[i - 1])), String(n));
  }
});
