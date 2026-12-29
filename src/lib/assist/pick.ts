/** Text found in a photo, to choose from by hand. */

/** `at`: its four corners in the photo, x and y in turn, from the top left round. */
export type Found = { width: number; height: number; lines: { text: string; at?: number[] }[][] };
/** One word (or, without a place in the photo, one whole line). */
export type Word = { text: string; line: number; at?: number[] };

export const wordsOf = (found: Found): Word[] => found.lines.flatMap((line, i) => line.map((w) => ({ text: w.text, line: i, at: w.at?.length === 8 ? w.at : undefined })));

const bounds = (at: number[]) => {
  const xs = at.filter((_, i) => i % 2 === 0);
  const ys = at.filter((_, i) => i % 2 === 1);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};

/** The word at a point, or the nearest one no further off than `slack`: a fingertip is wider than small print. */
export function wordAt(words: Word[], x: number, y: number, slack: number): number {
  let best = -1;
  let least = slack;
  words.forEach((w, i) => {
    if (!w.at) return;
    const b = bounds(w.at);
    const off = Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
    if (off < least || (off === 0 && best < 0)) {
      best = i;
      least = off;
    }
  });
  return best;
}

/** Every word a finger went over on its way from one point to the next. */
export function wordsAlong(words: Word[], from: { x: number; y: number }, to: { x: number; y: number }, slack: number): number[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / Math.max(1, slack)));
  const hit = new Set<number>();
  for (let i = 0; i <= steps; i++) {
    const at = wordAt(words, from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps, slack);
    if (at >= 0) hit.add(at);
  }
  return [...hit];
}

export const lineOf = (words: Word[], at: number) => words.flatMap((w, i) => (w.line === words[at].line ? [i] : []));

/** `these` go in, unless all of them are in already: then they come out. */
export function toggled(chosen: ReadonlySet<number>, these: number[]): Set<number> {
  const next = new Set(chosen);
  const out = these.every((i) => chosen.has(i));
  for (const i of these) if (out) next.delete(i);
  else next.add(i);
  return next;
}

/** What was chosen, in the order it stands in the photo and line by line. */
export function chosenText(words: Word[], chosen: ReadonlySet<number>): string {
  const lines = new Map<number, string[]>();
  words.forEach((w, i) => chosen.has(i) && lines.set(w.line, [...(lines.get(w.line) ?? []), w.text]));
  return [...lines.values()].map((l) => l.join(' ')).join('\n');
}
