// Tests for what is made of the on-device model's answers: a wrong amount or day is worse than none.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { expenseFields } from '../src/lib/assist/fill.ts';
import { amountIn, dayIn, fieldsOf, readBill, readSpeech } from '../src/lib/assist/read.ts';

/** A Monday. */
const TODAY = '2026-12-28';
const past = (t, us) => dayIn(t, TODAY, 'past', us);
const ahead = (t) => dayIn(t, TODAY, 'ahead');

test('the answer is found in a code block, in words, or broken off', () => {
  assert.deepEqual(fieldsOf('```json\n{"total": "450", "shop": "Cafe"}\n```'), { total: '450', shop: 'Cafe' });
  assert.deepEqual(fieldsOf('Sure! {"total": 450.5, "tags": ["x"], "date": null}'), { total: '450.5' });
  assert.deepEqual(fieldsOf('{"total": "1,240.00", "shop": "Joe\\"s", "da'), { total: '1,240.00', shop: 'Joe"s' });
  assert.deepEqual(fieldsOf('I cannot read this.'), {});
});

test('amounts as printed', () => {
  for (const [text, value] of [
    ['₹1,240.00', 1240], ['Rs. 450/-', 450], ['1.240,50 €', 1240.5], ['1,00,000.50', 100000.5], ['1,240', 1240], ['12,5', 12.5],
    ['INR 99', 99], ['1 240.00', 1240], ['450 rupees', 450], ['450.', 450], ['', null], ['0.00', null], ['N/A', null], ['-50', null], ['200 + 250', null],
  ]) assert.equal(amountIn(text), value, text);
});

describe('days', () => {
  test('said', () => {
    for (const [t, day] of [['yesterday', '2026-12-27'], ['last night', '2026-12-27'], ['the day before yesterday', '2026-12-26'], ['today', TODAY], ['two days ago', '2026-12-26'], ['a week ago', '2026-12-21'], ['on Friday', '2026-12-25'], ['Monday', '2026-12-21'], ['on the 3rd of December', '2026-12-03'], ['', null], ['lunch', null]])
      assert.equal(past(t), day, t);
    for (const [t, day] of [['tomorrow', '2026-12-29'], ['day after tomorrow', '2026-12-30'], ['next Friday', '2027-01-01'], ['Monday', '2027-01-04'], ['in 3 days', '2026-12-31'], ['January 5', '2027-01-05'], ['5th January', '2027-01-05'], ['next week', '2027-01-04']])
      assert.equal(ahead(t), day, t);
  });
  test('printed', () => {
    for (const t of ['27/12/2026', '27-12-26', '27.12.2026 19:42', '2026-12-27', '27 Dec 2026', '27-Dec-26', 'Dec 27, 2026', '27 Dec', 'Sun, 27 December', '27 Dec 19:42', 'Dec 27 19:42']) assert.equal(past(t), '2026-12-27', t);
    assert.equal(past('03/04/2026'), '2026-04-03');
    assert.equal(past('03/04/2026', true), '2026-03-04');
    assert.equal(past('12/27/2026'), '2026-12-27');
    assert.equal(past('31/02/2026'), null);
  });
});

test('a bill', () => {
  assert.deepEqual(readBill('{"total":"₹1,240.00","shop":"BIG BAZAAR","date":"26/12/2026","category":"Food"}', TODAY, 'INR'), {
    kind: 'expense', amount: 1240, title: 'Big Bazaar', category: 'food', day: '2026-12-26',
  });
  // A day to come was misread, and a category we don't have is none.
  const odd = readBill('{"total":"80","shop":"","date":"26/12/2028","category":"groceries"}', TODAY, 'INR');
  assert.deepEqual([odd.day, odd.category, odd.title], [null, null, '']);
  assert.equal(readBill('{"total":"","shop":"","date":"","category":""}', TODAY, 'INR'), null);
});

describe('speech', () => {
  const say = (said, answer) => readSpeech(JSON.stringify(answer), said, TODAY, 'INR');
  test('money spent', () => {
    assert.deepEqual(say('450 for lunch yesterday', { kind: 'expense', amount: '450', title: 'lunch', day: 'yesterday', category: 'food' }), {
      kind: 'expense', amount: 450, title: 'Lunch', category: 'food', day: '2026-12-27',
    });
  });
  test('something to do, even when the model takes it for money', () => {
    const task = { kind: 'task', title: 'Call the bank', priority: null, day: '2026-12-29' };
    assert.deepEqual(say('remind me to call the bank tomorrow', { kind: 'task', title: 'call the bank', day: 'tomorrow' }), task);
    assert.equal(say('Remind me to pay 500 to Ravi', { kind: 'expense', amount: '500', title: 'Pay Ravi' }).kind, 'task');
  });
  test('an answer that makes no sense keeps what was said', () => {
    assert.deepEqual(readSpeech('Sorry.', 'buy milk', TODAY, 'INR'), { kind: 'task', title: 'Buy milk', priority: null, day: null });
  });
});

test('a title used before keeps its category', () => {
  const read = { kind: 'expense', amount: 80, title: 'Chai', category: 'shopping', day: null };
  assert.deepEqual(expenseFields(read, [{ title: 'chai', category: 'food' }]), { amount: '80', title: 'Chai' });
  assert.deepEqual(expenseFields(read, []), { amount: '80', title: 'Chai', category: 'shopping' });
});
