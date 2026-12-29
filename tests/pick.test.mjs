import assert from 'node:assert/strict';
import { test } from 'node:test';

import { marked } from '../src/lib/assist/note.ts';
import { chosenText, lineOf, toggled, wordAt, wordsAlong, wordsOf } from '../src/lib/assist/pick.ts';

const at = (x, y, w = 40, h = 20) => [x, y, x + w, y, x + w, y + h, x, y + h];
const words = wordsOf({ width: 200, height: 100, lines: [[{ text: 'Ship', at: at(0, 0) }, { text: 'on', at: at(50, 0) }, { text: 'Friday', at: at(100, 0) }], [{ text: 'Call', at: at(0, 40) }, { text: 'Mum', at: at(50, 40) }]] });

test('a finger finds the word under it, or the nearest close by', () => {
  assert.equal(wordAt(words, 60, 10, 5), 1);
  assert.equal(wordAt(words, 43, 10, 5), 0);
  assert.equal(wordAt(words, 60, 30, 5), -1);
  assert.equal(wordAt(wordsOf({ width: 0, height: 0, lines: [[{ text: 'x' }]] }), 0, 0, 99), -1);
});
test('a fast swipe skips nothing', () => {
  assert.deepEqual(wordsAlong(words, { x: 5, y: 10 }, { x: 130, y: 10 }, 4), [0, 1, 2]);
});
test('a tap takes the line, a second tap leaves it, half a line is filled up', () => {
  const line = lineOf(words, 1);
  assert.deepEqual(line, [0, 1, 2]);
  assert.deepEqual([...toggled(new Set([1]), line)].sort(), [0, 1, 2]);
  assert.equal(toggled(new Set(line), line).size, 0);
});
test('the text comes in the order of the photo, whatever the order it was tapped in', () => {
  assert.equal(chosenText(words, new Set([4, 2, 0])), 'Ship Friday\nMum');
  assert.equal(chosenText(words, new Set()), '');
  assert.equal(marked('- Milk\n[x] Eggs'), '• Milk\n☑ Eggs');
});
