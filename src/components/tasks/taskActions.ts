import { openMenu, type Anchor, type MenuEntry } from '@/lib/deskMenu';
import { addDays, dateKey, dayTitle, keyToDate } from '@/lib/format';
import { undoable } from '@/lib/undo';
import { useDesk } from '@/store/desk';
import { MAX_DEPTH, PRIORITIES, subtreeIds, useTasks, type Priority, type Task } from '@/store/tasks';

import { openDays } from './DaySelect';

/** What can be done to a task, on the desktop and the phone. All of it can be undone. */

export const PRIORITY_IDS = Object.keys(PRIORITIES) as Priority[];

/** "today", "tomorrow", "Tue, Dec 29": a day inside a sentence. */
export const dayInText = (key: string) => {
  const title = dayTitle(key);
  return title.includes(',') ? title : title.toLowerCase();
};

export function depthOf(tasks: Task[], task: Task) {
  let depth = 0;
  let up = task.parentId;
  while (up && depth <= MAX_DEPTH) {
    depth++;
    up = tasks.find((t) => t.id === up)?.parentId;
  }
  return depth;
}

/**
 * With `toast` the message shows with its Undo. The phone does so for a task with sub-tasks:
 * ticking it again would not bring back which of them were done.
 */
export function toggleTask(t: Task, opts?: { toast?: boolean }) {
  undoable(`${t.done ? 'Reopened' : 'Finished'} ${t.title}`, () => useTasks.getState().toggleTask(t.id), opts);
}

export function editTask(t: Task, patch: Partial<Pick<Task, 'title' | 'priority'>>) {
  undoable(`Edited ${t.title}`, () => useTasks.getState().updateTask(t.id, patch));
}

/** Everything an edit sheet holds, in one step. Moving a task takes its sub-tasks along. */
export function saveTask(t: Task, next: Pick<Task, 'title' | 'priority' | 'date'>) {
  const { updateTask, moveTask: move } = useTasks.getState();
  undoable(`Edited ${t.title}`, () => {
    if (next.title !== t.title || next.priority !== t.priority) updateTask(t.id, { title: next.title, priority: next.priority });
    if (next.date !== t.date && !t.parentId) move(t.id, next.date);
  });
}

export function removeTask(t: Task) {
  undoable(`Deleted ${t.title}`, () => useTasks.getState().removeTask(t.id), { toast: true });
}

export function moveTask(t: Task, day: string) {
  if (day !== t.date) undoable(`Moved ${t.title} to ${dayInText(day)}`, () => useTasks.getState().moveTask(t.id, day), { toast: true });
}

export function bringOverdue(count: number) {
  undoable(`Moved ${count} ${count === 1 ? 'task' : 'tasks'} to today`, () => useTasks.getState().bringOverdueTo(dateKey()), { toast: true });
}

export function addTask(t: { title: string; priority: Priority; date: string; parentId?: string }, message?: string) {
  undoable(message ?? `Added ${t.title}`, () => useTasks.getState().addTask(t), { toast: !!message });
}

export function addSubTask(parent: Task, title: string) {
  addTask({ title, priority: 'med', date: parent.date, parentId: parent.id });
}

export function priorityItems(now: Priority | null, pick: (p: Priority) => void): MenuEntry[] {
  return PRIORITY_IDS.map((id) => ({ label: PRIORITIES[id].label, checked: id === now, onPress: () => pick(id) }));
}

function moveItems(t: Task, at: Anchor): MenuEntry[] {
  const today = dateKey();
  const tomorrow = addDays(today, 1);
  // The first Monday that isn't already offered as "Tomorrow".
  let monday = addDays(today, 2);
  while (keyToDate(monday).getDay() !== 1) monday = addDays(monday, 1);
  const short = (key: string) => keyToDate(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return [
    ...[
      ['Today', today],
      ['Tomorrow', tomorrow],
      ['Next Monday', monday],
    ].map(([label, day]) => ({ label, meta: short(day), checked: t.date === day, onPress: () => moveTask(t, day) })),
    'separator',
    { label: 'Choose a day…', checked: false, onPress: () => openDays(at, { day: t.date, marks: true, onPick: (day) => moveTask(t, day) }) },
  ];
}

export function taskMenu(t: Task, at: Anchor, { addSub, toggle }: { addSub: (t: Task) => void; toggle: (t: Task) => void }) {
  const { tasks } = useTasks.getState();
  const subs = subtreeIds(tasks, t.id).size - 1;
  openMenu(at, [
    { label: 'Edit', icon: 'edit-2', keys: '⏎', onPress: () => useDesk.getState().signal('edit', 'tasks', t.id) },
    { label: t.done ? 'Mark not done' : 'Mark done', icon: 'check-circle', keys: 'Space', onPress: () => toggle(t) },
    ...(depthOf(tasks, t) < MAX_DEPTH ? [{ label: 'Add sub-task', icon: 'plus' as const, onPress: () => addSub(t) }] : []),
    // A sub-task lives on its parent's day.
    ...(t.parentId ? [] : [{ label: 'Move to', icon: 'calendar' as const, submenu: moveItems(t, at) }]),
    { label: 'Priority', icon: 'flag', submenu: priorityItems(t.priority, (priority) => editTask(t, { priority })) },
    'separator',
    {
      label: subs ? `Delete with ${subs} ${subs === 1 ? 'sub-task' : 'sub-tasks'}` : 'Delete',
      icon: 'trash-2',
      keys: '⌫',
      danger: true,
      onPress: () => removeTask(t),
    },
  ]);
}
