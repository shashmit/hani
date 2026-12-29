// Tests for saving a form on the phone: only what was changed in it is written, because a
// sync may have changed the rest while it was open.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { linkPatch } from '../src/components/bookmarks/linkPatch.ts';
import { expensePatch } from '../src/components/money/expensePatch.ts';
import { notePreview, plainText } from '../src/lib/noteText.ts';
import { mayOpen } from '../src/lib/openPage.ts';

const AT = new Date(2026, 11, 20, 18, 5).getTime();
const mart = { id: 'p', name: 'FreshMart', amount: 1, color: '', createdAt: 1 };
const places = [mart];
const spent = (extra) => ({ id: 'e', title: 'Power', amount: 999, category: 'bills', createdAt: AT, ...extra });
/** How the form stands: as it was opened, before a sync made the amount 999. */
const form = (extra) => ({ amount: 2260, title: 'Power', category: 'bills', place: undefined, day: '2026-12-20', ...extra });
const patch = (e, touched, now) => expensePatch(e, new Set(touched), form(now), places);

describe('an expense', () => {
  test('keeps what a sync changed in fields that were left alone', () => {
    assert.deepEqual(patch(spent(), ['title'], { title: 'Electricity' }), { title: 'Electricity' });
    assert.deepEqual(patch(spent({ category: 'food', placeId: 'p', createdAt: AT - 864e5 }), ['amount'], { amount: 50 }), { amount: 50 });
  });
  test('writes every field that was changed, and keeps the time of day', () => {
    const p = patch(spent(), ['amount', 'category', 'placeId', 'day'], { amount: 5, category: 'food', place: mart, day: '2026-11-30' });
    assert.deepEqual(p, { amount: 5, category: 'food', placeId: 'p', createdAt: new Date(2026, 10, 30, 18, 5).getTime() });
  });
  test('named after its category or place, is named again when that changes', () => {
    assert.equal(patch(spent({ title: 'Bills' }), ['category'], { title: 'Bills', category: 'food' }).title, 'Food');
    assert.equal(patch(spent({ title: 'Bills' }), ['placeId'], { title: 'Bills', place: mart }).title, 'FreshMart');
    const at = spent({ title: 'FreshMart', placeId: 'p' });
    assert.deepEqual(patch(at, ['placeId'], { title: 'FreshMart' }), { placeId: undefined, title: 'Bills' });
    // The place is still what it is called after.
    assert.deepEqual(patch(at, ['category'], { title: 'FreshMart', category: 'food', place: mart }), { category: 'food' });
  });
  test('a title of your own stays, and an emptied one is made up', () => {
    assert.equal('title' in patch(spent(), ['category'], { category: 'food' }), false);
    assert.equal(patch(spent(), ['title'], { title: '  ' }).title, 'Bills');
  });
  test('nothing changed, nothing written', () => assert.deepEqual(patch(spent(), [], {}), {}));
});

describe('a link', () => {
  const opened = { url: 'https://a.com', domain: 'a.com', title: 'Old', excerpt: 'x', type: 'article', tags: ['ui'], note: '', favorite: false };
  const now = { ...opened, id: 'b', createdAt: 1, title: 'New title', tags: ['ui', 'mac'], collectionId: 'c' };
  test('keeps the title, tags and collection that came in meanwhile', () => {
    assert.deepEqual(linkPatch(now, opened, new Set(['note']), { ...opened, note: 'why' }), { note: 'why' });
  });
  test('adds and takes off only the tags that were changed here', () => {
    const next = { ...opened, tags: ['own'] };
    assert.deepEqual(linkPatch(now, opened, new Set(['tags']), next), { tags: ['mac', 'own'] });
  });
  test('another address brings what was read off its page, and only then', () => {
    const next = { ...opened, url: 'https://b.com', domain: 'b.com', excerpt: 'y', cover: 'c.png', icon: undefined };
    const { url, domain, excerpt, cover, icon, type } = next;
    assert.deepEqual(linkPatch(now, opened, new Set(['url']), next), { url, domain, excerpt, cover, icon, type });
  });
});

test('a quick second tap opens nothing', () => {
  assert.deepEqual([mayOpen(1e13), mayOpen(1e13 + 200), mayOpen(1e13 + 700), mayOpen(1e13 - 5000)], [true, false, true, true]);
});

test('the start of a note goes without the marks of its lists', () => {
  assert.equal(notePreview(plainText('- [ ] one\n☑ two\nthree'), 3, '|'), 'one|two|three');
  assert.equal(notePreview(plainText('1. first\n• dot\n- [x] '), 3, '|'), '1. first|dot');
});
