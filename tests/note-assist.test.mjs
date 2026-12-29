import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addTo, readDictation, readPage, together } from '../src/lib/assist/note.ts';

test('a page: title and text, with the marks a note uses', () => {
  assert.deepEqual(readPage('TITLE: "Trip list"\nTEXT:\n- [ ] Passport\n[x] Tickets\n- Sunscreen\n\n\n\n**Call** the hotel'), { title: 'Trip list', text: '☐ Passport\n☑ Tickets\n• Sunscreen\n\nCall the hotel' });
  assert.deepEqual(readPage('```\n**Title:** Notes\n**Text:** one line\n```'), { title: 'Notes', text: 'one line' });
  assert.equal(readPage('Just the words').text, 'Just the words');
  assert.equal(readPage('TITLE: \nTEXT:\n'), null);
  assert.equal(readPage('TITLE: हिन्दी\nTEXT:\nनमस्ते दुनिया').text, 'नमस्ते दुनिया');
});
test('dictation keeps your words: a summary, an invention or no answer gives them as heard', () => {
  const said = 'the plumber comes on friday at ten and um we need to clear the space under the sink before that';
  const good = 'TITLE: Plumber\nTEXT:\nThe plumber comes on Friday at ten, and we need to clear the space under the sink before that.';
  assert.match(readDictation(good, said).text, /Friday at ten, and/);
  assert.equal(readDictation('TITLE: Plumber\nTEXT:\nPlumber on Friday.', said).text, 'T' + said.slice(1));
  assert.equal(readDictation(good + ' ' + 'He will also look at the boiler and the tap in the garden, which has been leaking for weeks.', said).text, 'T' + said.slice(1));
  assert.deepEqual(readDictation(null, 'milk'), { title: '', text: 'Milk' });
  assert.equal(readDictation('x', '  '), null);
  assert.equal(readDictation('TITLE: Shopping\nTEXT:\n[ ] Milk\n[ ] Eggs\n[ ] Bread', 'buy milk eggs and bread').text, '☐ Milk\n☐ Eggs\n☐ Bread');
});
test('together, and added to what is there', () => {
  const page = { title: 'Board', text: 'A' }, words = { title: '', text: 'B' };
  assert.deepEqual(together(page, words), { title: 'Board', text: 'B\n\nA' });
  assert.equal(together(null, words), words);
  assert.equal(together(null, null), null);
  assert.deepEqual(addTo({ title: 'Mine', body: 'x\n' }, page), { title: 'Mine', body: 'x\n\nA' });
  assert.deepEqual(addTo({ title: ' ', body: '' }, page), { title: 'Board', body: 'A' });
});
test('stars keep their place as more come, and keep apart', async () => {
  const { MOST_STARS, starsAt } = await import('../src/components/notes/stars.ts');
  const all = starsAt(500);
  assert.equal(all.length, MOST_STARS);
  assert.deepEqual(starsAt(7), all.slice(0, 7));
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) assert.ok(Math.hypot((a.x - b.x) * 320, (a.y - b.y) * 66) > 9);
});
