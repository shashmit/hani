import { BULLET, DONE, TODO } from '../noteText';

/** A photo of a page, or something said, as a note. What to ask, and what to make of the answer. */
export type ReadNote = { title: string; text: string };

const SHAPE = `Reply in exactly this form:
TITLE: what it is about, at most 6 words
TEXT:
the text`;

export const pagePrompt = () => `This is a photo someone took to keep as a note. Copy all the writing in it, printed or by hand, word for word and line by line. Do not guess, explain or translate.
Start every item of a list with "- ". Start a checkbox with "[ ] ", or "[x] " if it is ticked.
If there is no writing at all, say in one or two sentences what the photo shows.
${SHAPE}`;

export const dictationPrompt = (said: string) => `Someone dictated this note: ${JSON.stringify(said)}
Write it down in their own words and language. Add punctuation and new lines, and leave out "um" and "uh". Do not shorten it, answer it or add anything.
Only if they name several things to buy, bring or do, put each on its own line starting with "[ ] ".
${SHAPE}`;

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The model's own marks as the ones a note uses. */
const line = (raw: string) => {
  const text = raw.replace(/\*\*|__/g, '').replace(/^#{1,6}\s+/, '').trimEnd();
  const m = /^(\s*)(?:[-*•]\s*)?(\[[ xX]?\]|☐|☑)\s*(.*)$/.exec(text);
  if (m) return m[1] + (/[xX☑]/.test(m[2]) ? DONE : TODO) + m[3];
  return text.replace(/^(\s*)[-*•]\s+/, `$1${BULLET}`);
};

/** Text as it stands, with those marks. */
export const marked = (text: string) => text.split('\n').map(line).join('\n').trim();

function parts(answer: string): ReadNote {
  const plain = answer.replace(/^\s*```\w*\s*$/gm, '').trim();
  const title = /^\W*title\W*?:[ \t]*(.*)$/im.exec(plain);
  const text = /^\W*text\W*?:[ \t]*/im.exec(plain);
  const body = text ? plain.slice(text.index + text[0].length) : title ? plain.slice(title.index + title[0].length) : plain;
  return {
    title: capital((title?.[1] ?? '').replace(/^["'“*\s]+|["'”*.\s]+$/g, '')).slice(0, 80),
    text: body.split('\n').map(line).join('\n').replace(/\n{3,}/g, '\n\n').trim(),
  };
}

export function readPage(answer: string): ReadNote | null {
  const read = parts(answer);
  return wordsOf(read.text).length ? read : null;
}

/**
 * What was said is never lost: when there is no answer (null), or it leaves out or makes up
 * too much, the note is the words exactly as they were heard.
 */
export function readDictation(answer: string | null, said: string): ReadNote | null {
  const spoken = wordsOf(said);
  if (!spoken.length) return null;
  const asHeard = capital(said.trim());
  if (answer === null) return { title: '', text: asHeard };
  const { title, text } = parts(answer);
  const written = wordsOf(text);
  const has = new Set(written);
  const kept = spoken.filter((w) => has.has(w)).length / spoken.length;
  const heard = new Set(spoken);
  const own = written.filter((w) => heard.has(w)).length / written.length;
  // A list does without its "buy" and its "and", but then has nothing in it that was not said.
  const list = !!text && text.split('\n').every((l) => !l.trim() || l.trimStart().startsWith(TODO));
  const faithful = list ? kept >= 0.5 && own >= 0.9 : kept >= 0.75 && written.length <= spoken.length * 1.25 + 4;
  return { title, text: faithful ? text : asHeard };
}

/** A photo and what was said about it, as one: your own words first. */
export const together = (page: ReadNote | null, words: ReadNote | null): ReadNote | null =>
  page && words ? { title: words.title || page.title, text: `${words.text}\n\n${page.text}` } : (words ?? page);

/** Goes at the end of what is there already, and names a note that has no name. */
export const addTo = (note: { title: string; body: string }, read: ReadNote) => ({
  title: note.title.trim() ? note.title : read.title,
  body: note.body.trim() ? `${note.body.trimEnd()}\n\n${read.text}` : read.text,
});
