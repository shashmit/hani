import { dateKey, dayTitle, keyToDate } from '@/lib/format';
import type { Task } from '@/store/tasks';

/** What the phone's list of tasks is made of: the tree of a day, or of a search, as flat rows. */

export type TaskLine =
  | { kind: 'day'; key: string; day: string }
  | {
      kind: 'task';
      key: string;
      task: Task;
      depth: number;
      /** How many tasks sit right under it, and how many of those are done. */
      kids: number;
      doneKids: number;
      folded: boolean;
      /** A hairline above: between one top-level task and the next. */
      rule: boolean;
    }
  /** "+ Sub-task", closing the sub-tasks of an open task. */
  | { kind: 'sub'; key: string; parent: Task };

export type Kids = ReadonlyMap<string, Task[]>;
const NONE: Task[] = [];

/** Sub-tasks by the id of the task they are under, oldest first, so new ones appear at the bottom. */
export function kidsOf(tasks: Task[]): Kids {
  const map = new Map<string, Task[]>();
  for (const t of [...tasks].sort((a, b) => a.createdAt - b.createdAt)) {
    if (!t.parentId) continue;
    const list = map.get(t.parentId);
    if (list) list.push(t);
    else map.set(t.parentId, [t]);
  }
  return map;
}

/** Unfinished first, then by when they were added. */
const inOrder = (a: Task, b: Task) => Number(a.done) - Number(b.done) || a.createdAt - b.createdAt;

/**
 * The top-level tasks of a day. `held`: ids in the order to keep for now, so a task that was
 * just ticked doesn't jump away from under the finger.
 */
export function dayTasks(tasks: Task[], day: string, held?: string[] | null): Task[] {
  const list = tasks.filter((t) => !t.parentId && t.date === day).sort(inOrder);
  if (!held) return list;
  const at = new Map(held.map((id, i) => [id, i]));
  return list.sort((a, b) => (at.get(a.id) ?? held.length) - (at.get(b.id) ?? held.length));
}

const row = (task: Task, depth: number, kids: Task[], folded: boolean, rule: boolean, prefix = ''): TaskLine => ({
  kind: 'task',
  key: prefix + task.id,
  task,
  depth,
  kids: kids.length,
  doneKids: kids.filter((k) => k.done).length,
  folded,
  rule,
});

/** Rows of one day. Every open task that has sub-tasks ends with a way to add one more. */
export function dayLines(tops: Task[], kids: Kids, folded: ReadonlySet<string>): TaskLine[] {
  const out: TaskLine[] = [];
  const walk = (list: Task[], depth: number) =>
    list.forEach((task, i) => {
      const under = kids.get(task.id) ?? NONE;
      const shut = folded.has(task.id);
      out.push(row(task, depth, under, shut, depth === 0 && i > 0));
      if (!under.length || shut) return;
      walk(under, depth + 1);
      if (depth === 0 && !task.done) out.push({ kind: 'sub', key: `sub-${task.id}`, parent: task });
    });
  walk(tops, 0);
  return out;
}

/**
 * Tasks of any day whose title has `q` (in lower case) in it, under their dates, the latest
 * first. As on the desktop, a match shows with all that is under it, and a task that is only
 * there because of a sub-task shows just that one.
 */
export function searchLines(tasks: Task[], kids: Kids, q: string): TaskLine[] {
  const has = (t: Task) => t.title.toLowerCase().includes(q);
  const hit = (t: Task): boolean => has(t) || (kids.get(t.id) ?? NONE).some(hit);
  const days = new Map<string, Task[]>();
  for (const t of tasks) {
    if (t.parentId || !hit(t)) continue;
    const list = days.get(t.date);
    if (list) list.push(t);
    else days.set(t.date, [t]);
  }
  const out: TaskLine[] = [];
  const walk = (list: Task[], depth: number, all: boolean) =>
    list.forEach((task, i) => {
      const under = kids.get(task.id) ?? NONE;
      out.push(row(task, depth, under, false, depth === 0 && i > 0, 'found-'));
      const whole = all || has(task);
      walk(whole ? under : under.filter(hit), depth + 1, whole);
    });
  for (const [day, list] of [...days].sort(([a], [b]) => b.localeCompare(a))) {
    out.push({ kind: 'day', key: `day-${day}`, day });
    walk(list.sort(inOrder), 0, false);
  }
  return out;
}

/** "Today", "Tue, Dec 29", and with its year when that is another one: "Tue, Dec 30, 2025". */
export function dayName(day: string, today = dateKey()) {
  const title = dayTitle(day, today);
  return title.includes(',') && day.slice(0, 4) !== today.slice(0, 4) ? `${title}, ${day.slice(0, 4)}` : title;
}

/** "Sun, Dec 27": what "Today" leaves out. */
export const shortDate = (day: string) => keyToDate(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/** A day inside a sentence, by its weekday while that can only mean one: "today", "Monday", "Tue, Jan 12". */
export function dayWord(day: string, today = dateKey()) {
  const title = dayName(day, today);
  if (!title.includes(',')) return title.toLowerCase();
  const ahead = Math.round((keyToDate(day).getTime() - keyToDate(today).getTime()) / 864e5);
  return ahead > 0 && ahead < 7 ? keyToDate(day).toLocaleDateString('en-US', { weekday: 'long' }) : title;
}
