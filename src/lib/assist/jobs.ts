import { dateKey } from '@/lib/format';
import { useExpenses } from '@/store/expenses';

import { dictationPrompt, marked, pagePrompt, readDictation, readPage, together, type ReadNote } from './note';
import { billPrompt, readBill, readSpeech, speechPrompt, type ReadExpense, type ReadTask } from './read';

/** What is made of a photo and of words: the same looking and listening, for different things. */
export type Job<T> = {
  /** The longest answer, in tokens (about three to every two words). */
  most: number;
  /** Quiet for this long after some words means that was all. */
  pause: number;
  longest: number;
  photoPrompt: () => string;
  /** With a line to go with it. `null`: nothing could be made of it. */
  readPhoto: (answer: string) => { read: T; note: string } | null;
  noPhoto: string;
  wordsPrompt: (said: string) => string;
  /** `answer` is null when the model failed; only what can do without it makes something of that. */
  readWords: (answer: string | null, said: string) => T | null;
  /** The photo is looked at first, and what goes in from it is chosen by hand. */
  choose?: { fromText: (text: string) => T; linesOf: (answer: string) => string[] };
  /** One thing from a photo and words together. */
  together?: (page: T | null, words: T | null) => T | null;
};

export const entryJob: Job<ReadExpense | ReadTask> = {
  most: 256,
  pause: 1800,
  longest: 30_000,
  photoPrompt: billPrompt,
  readPhoto: (answer) => {
    const read = readBill(answer, dateKey(), useExpenses.getState().currency);
    if (!read) return null;
    return { read, note: read.amount === null ? 'The total could not be read. Type it in.' : read.day ? 'Check it against your bill.' : 'No date could be read, so check the day.' };
  },
  noPhoto: 'No bill could be read in that photo. Try again, closer and in good light.',
  wordsPrompt: speechPrompt,
  readWords: (answer, said) => (answer === null ? null : readSpeech(answer, said, dateKey(), useExpenses.getState().currency)),
};

export const noteJob: Job<ReadNote> = {
  most: 1200,
  // Room to think between two sentences.
  pause: 4000,
  longest: 180_000,
  photoPrompt: pagePrompt,
  readPhoto: (answer) => {
    const read = readPage(answer);
    return read && { read, note: 'Check it against your photo.' };
  },
  choose: { fromText: (text) => ({ title: '', text: marked(text) }), linesOf: (answer) => readPage(answer)?.text.split('\n').filter((l) => l.trim()) ?? [] },
  noPhoto: 'Nothing could be read in that photo. Try again, closer and in good light.',
  wordsPrompt: dictationPrompt,
  readWords: readDictation,
  together,
};
