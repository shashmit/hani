/**
 * Text tools for the note editor. A note's body is plain text, so lists are kept as plain
 * characters at the start of a line: "☐ " and "☑ " for a to-do, "• " for a bullet, "1. "
 * for a numbered step, with two spaces of indent per level. Everything here takes text in
 * and gives text back, so it is the same on the phone and the desktop app.
 */

export const TODO = '☐ ';
export const DONE = '☑ ';
export const BULLET = '• ';
const INDENT = '  ';

export type LineKind = 'todo' | 'done' | 'bullet' | 'number';
export type Tool = 'todo' | 'bullet' | 'number' | 'indent' | 'outdent' | 'date';
export type Sel = { start: number; end: number };
export type Edit = { body: string; sel: Sel };

type Line = { indent: string; kind: LineKind | null; marker: string; num: number; text: string };

/** Splits a line into its indent, its list marker (if any) and the rest. */
export function parseLine(line: string): Line {
  const indent = /^[ \t]*/.exec(line)![0];
  const rest = line.slice(indent.length);
  // Also reads the marks people type by hand: "- [ ]", "- [x]", "-" and "*".
  const m =
    /^(☐ ?|- \[ \] ?)/.exec(rest) ?? /^(☑ ?|- \[[xX]\] ?)/.exec(rest) ?? /^([•\-*] )/.exec(rest) ?? /^(\d{1,3})[.)] /.exec(rest);
  if (!m) return { indent, kind: null, marker: '', num: 0, text: rest };
  const marker = m[0];
  const kind: LineKind = /^(☐|- \[ \])/.test(marker) ? 'todo' : /^(☑|- \[)/.test(marker) ? 'done' : /^\d/.test(marker) ? 'number' : 'bullet';
  return { indent, kind, marker, num: kind === 'number' ? Number(m[1]) : 0, text: rest.slice(marker.length) };
}

/** Where the line holding `at` starts and ends (end is before its line break). */
function lineBounds(body: string, at: number) {
  const start = body.lastIndexOf('\n', at - 1) + 1;
  const stop = body.indexOf('\n', at);
  return { start, end: stop === -1 ? body.length : stop };
}

/** What kind of list line the cursor is on, to light up the matching tool. */
export function kindAt(body: string, at: number): LineKind | null {
  const { start, end } = lineBounds(body, Math.min(at, body.length));
  return parseLine(body.slice(start, end)).kind;
}

const stamp = (now: Date) =>
  now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Runs a toolbar tool on the lines the selection touches.
 *  - todo: plain line → open to-do → done → plain again.
 *  - bullet / number: turns the lines into that list, or back to plain if they already are.
 *  - indent / outdent: one level in or out.
 *  - date: types today's date at the cursor.
 */
export function applyTool(body: string, sel: Sel, tool: Tool, now = new Date()): Edit {
  const a = Math.min(sel.start, sel.end, body.length);
  const b = Math.min(Math.max(sel.start, sel.end), body.length);

  if (tool === 'date') {
    const text = stamp(now);
    return { body: body.slice(0, a) + text + body.slice(b), sel: { start: a + text.length, end: a + text.length } };
  }

  const first = lineBounds(body, a).start;
  // A selection that ends right at the start of a line does not include that line.
  const last = lineBounds(body, b > a && body[b - 1] === '\n' ? b - 1 : b).end;
  const lines = body.slice(first, last).split('\n').map(parseLine);

  // With several lines picked, they all follow the first one that has text.
  const lead = lines.find((l) => l.text.trim() || l.kind) ?? lines[0];
  let n = 0;
  const out = lines.map((l) => {
    if (tool === 'indent') return INDENT + l.indent + l.marker + l.text;
    if (tool === 'outdent') return l.indent.replace(/^( {1,2}|\t)/, '') + l.marker + l.text;
    // Blank lines inside a selection of several lines are left alone.
    if (lines.length > 1 && !l.text.trim() && !l.kind) return l.indent + l.text;
    if (tool === 'todo') {
      const next = lead.kind === 'todo' ? DONE : lead.kind === 'done' ? '' : TODO;
      return l.indent + next + l.text;
    }
    if (tool === 'bullet') return l.indent + (lead.kind === 'bullet' ? '' : BULLET) + l.text;
    return l.indent + (lead.kind === 'number' ? '' : `${++n}. `) + l.text;
  });
  const text = out.join('\n');
  const next = body.slice(0, first) + text + body.slice(last);

  if (a === b && lines.length === 1) {
    // A bare cursor keeps its place in the words, however the front of the line changed.
    const before = lines[0];
    const after = parseLine(out[0]);
    const oldLead = before.indent.length + before.marker.length;
    const newLead = after.indent.length + after.marker.length;
    const at = first + newLead + Math.max(0, a - first - oldLead);
    return { body: next, sel: { start: at, end: at } };
  }
  return { body: next, sel: { start: first, end: first + text.length } };
}

/**
 * Call with the text before and after a keystroke. If that keystroke was Enter at the end
 * of a list line, the list carries on: the new line gets the next marker. Enter on an
 * empty list item ends the list instead. Returns null when there is nothing to do.
 */
export function continueList(prev: string, next: string): Edit | null {
  if (next.length !== prev.length + 1) return null;
  let at = 0;
  while (at < prev.length && prev[at] === next[at]) at++;
  if (next[at] !== '\n' || next.slice(at + 1) !== prev.slice(at)) return null;

  const { start } = lineBounds(prev, at);
  const line = parseLine(prev.slice(start, at));
  if (!line.kind) return null;
  // Only when the cursor was past the marker.
  if (at - start < line.indent.length + line.marker.length) return null;

  if (!line.text.trim() && !prev.slice(at, lineBounds(prev, at).end).trim()) {
    // Empty item: step out one level, or drop the marker and stay on this line.
    const kept = line.indent.length >= INDENT.length ? line.indent.slice(INDENT.length) + line.marker : '';
    const body = prev.slice(0, start) + kept + prev.slice(at);
    return { body, sel: { start: start + kept.length, end: start + kept.length } };
  }
  const marker = line.kind === 'number' ? `${line.num + 1}. ` : line.kind === 'bullet' ? BULLET : TODO;
  const lead = line.indent + marker;
  const body = next.slice(0, at + 1) + lead + next.slice(at + 1);
  return { body, sel: { start: at + 1 + lead.length, end: at + 1 + lead.length } };
}

export type NoteStats = { words: number; todos: number; done: number; minutes: number };

/** Word count, reading time and how many to-dos are ticked. */
export function noteStats(body: string): NoteStats {
  let todos = 0;
  let done = 0;
  let words = 0;
  for (const raw of body.split('\n')) {
    const l = parseLine(raw);
    if (l.kind === 'todo' || l.kind === 'done') todos++;
    if (l.kind === 'done') done++;
    const t = l.text.trim();
    if (t) words += t.split(/\s+/).length;
  }
  return { words, todos, done, minutes: Math.max(1, Math.round(words / 200)) };
}

/** The words of a note without the marks of its lists. */
export const plainText = (body: string) =>
  body
    .split('\n')
    .map((l) => {
      const { kind, text } = parseLine(l);
      // A numbered step keeps its number: that is part of what it says.
      return kind && kind !== 'number' ? text : l;
    })
    .join('\n');

/** The first lines with something on them, for a note's row in the list. */
export function notePreview(body: string, lines = 2, joiner = '  ·  ') {
  return body
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, lines)
    .join(joiner);
}
