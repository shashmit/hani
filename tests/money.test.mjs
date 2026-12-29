// Tests for what the phone's expense form fills in by itself, and the day it writes down.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { earlierTitles, guessCategory } from '../src/components/money/suggest.ts';

const DAY = 864e5;
const NOW = new Date(2026, 11, 27, 15, 30).getTime();
const spent = (title, category, ago, placeId) => ({ id: title + ago, title, amount: 1, category, placeId, createdAt: NOW - ago * DAY });
const places = [{ id: 'p', name: 'Canteen', amount: 1, color: '', createdAt: 1 }];

describe('category', () => {
  const list = [spent('Bus', 'transport', 1), spent('Film', 'fun', 0), spent('lunch', 'food', 3, 'p'), spent('Bus', 'other', 9)];
  test('follows the title, then the place, then the latest expense', () => {
    assert.equal(guessCategory(list, ' bus '), 'transport');
    assert.equal(guessCategory(list, 'Bus', 'p'), 'transport');
    assert.equal(guessCategory(list, 'never seen', 'p'), 'food');
    assert.equal(guessCategory(list, ''), 'fun');
    assert.equal(guessCategory(list, '', 'unknown'), 'fun');
  });
  test('is Food when there is nothing to go by', () => assert.equal(guessCategory([], 'x'), 'food'));
});

describe('earlier titles', () => {
  const list = [
    spent('Tea', 'food', 5), spent('Bus', 'transport', 1), spent('bus', 'transport', 0), spent('Food', 'food', 0),
    spent('Canteen', 'food', 0, 'p'), spent('Rent', 'bills', 2), spent('Shoes', 'shopping', 3),
  ];
  test('the latest three, one per title, without those named by the app', () => {
    assert.deepEqual(earlierTitles(list, places, '').map((e) => e.title), ['bus', 'Rent', 'Shoes']);
  });
  test('narrow as you type, and go once it is typed in full', () => {
    assert.deepEqual(earlierTitles(list, places, 'te').map((e) => e.title), ['Tea']);
    assert.deepEqual(earlierTitles(list, places, 'tea'), []);
  });
});
