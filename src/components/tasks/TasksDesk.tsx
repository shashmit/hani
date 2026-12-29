import { Feather } from '@expo/vector-icons';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { DeskButton, DeskEmpty, DeskIconButton } from '@/components/desktop/controls';
import { useDeskList } from '@/components/desktop/DeskList';
import { DeskSplit, useWorkspaceWidth } from '@/components/desktop/DeskSplit';
import { desk, deskType, HEAD_H, PAGE_PAD, R, ROW_H, SIDE_MIN } from '@/components/desktop/frame';
import { addDays, dayTitle } from '@/lib/format';
import { useGrowing } from '@/lib/useGrowing';
import { useToday } from '@/lib/useToday';
import { useDesk, useDeskSignal } from '@/store/desk';
import { MAX_DEPTH, useTasks, type Task } from '@/store/tasks';
import { colors, themed } from '@/theme';

import { MonthGrid } from './MonthGrid';
import { bringOverdue, dayInText, removeTask, taskMenu, toggleTask } from './taskActions';
import { inNextWeek, TaskAddLine } from './TaskAddLine';
import { TaskInspector } from './TaskInspector';
import { SubTaskLine, TaskRowDesk } from './TaskRowDesk';

type Line = { task: Task; depth: number };
/** Tasks under one heading. The open day has none: the page's own title names it. */
type Group = { day: string; head: boolean; lines: Line[] };

const MOVE = LinearTransition.duration(160);
const EMPTY: Task[] = [];
const count = (n: number) => `${n} ${n === 1 ? 'task' : 'tasks'}`;

/** Desktop Tasks: a day (and the week after today), or everything overdue, or what a search finds. */
export function TasksDesk() {
  const { tasks, selectedDate, setSelectedDate } = useTasks();
  const view = useDesk((s) => s.tasksView);
  const query = useDesk((s) => s.query.tasks ?? '').trim();
  const selected = useDesk((s) => s.selected.tasks ?? null);
  const { select, setQuery, setTasksView } = useDesk.getState();
  const today = useToday();
  const wide = useWorkspaceWidth() >= SIDE_MIN;

  // Left open past midnight: a page that was on today moves along with it.
  const was = useRef(today);
  useEffect(() => {
    if (was.current === today) return;
    if (useTasks.getState().selectedDate === was.current) setSelectedDate(today);
    was.current = today;
  }, [today, setSelectedDate]);

  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const [adding, setAdding] = useState<string | null>(null);
  /** Ticked while in a list of open tasks: they stay, struck through, until you go elsewhere. */
  const place = query ? `?${query}` : view === 'overdue' ? view : selectedDate;
  const [kept, setKept] = useState<{ place: string; ids: ReadonlySet<string> }>({ place, ids: new Set() });
  const keptIds = kept.place === place ? kept.ids : null;

  const kids = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of [...tasks].sort((a, b) => a.createdAt - b.createdAt)) {
      if (t.parentId) map.set(t.parentId, [...(map.get(t.parentId) ?? []), t]);
    }
    return map;
  }, [tasks]);

  const late = useMemo(() => tasks.filter((t) => !t.parentId && !t.done && t.date < today), [tasks, today]);
  const mode = query ? 'search' : view;

  const groups = useMemo((): Group[] => {
    const tops = tasks.filter((t) => !t.parentId).sort((a, b) => Number(a.done) - Number(b.done) || a.createdAt - b.createdAt);
    const q = query.toLowerCase();
    const hit = (t: Task): boolean => t.title.toLowerCase().includes(q) || (kids.get(t.id) ?? EMPTY).some(hit);

    const walk = (list: Task[], depth: number, out: Line[]): Line[] => {
      for (const task of list) {
        out.push({ task, depth });
        const under = kids.get(task.id) ?? EMPTY;
        // A match shows with all that is under it; a parent shown for its match shows only that.
        if (mode === 'search') walk(task.title.toLowerCase().includes(q) ? under : under.filter(hit), depth + 1, out);
        else if (!folded.has(task.id)) walk(under, depth + 1, out);
      }
      return out;
    };
    const byDay = (list: Task[], newest: boolean): Group[] => {
      const map = new Map<string, Task[]>();
      for (const t of list) map.set(t.date, [...(map.get(t.date) ?? []), t]);
      return [...map.entries()]
        .sort(([a], [b]) => (newest ? b.localeCompare(a) : a.localeCompare(b)))
        .map(([day, of]) => ({ day, head: true, lines: walk(of, 0, []) }));
    };

    if (mode === 'search') return byDay(tops.filter(hit), true);
    const open = (t: Task) => !t.done || !!keptIds?.has(t.id);
    if (mode === 'overdue') return byDay(tops.filter((t) => t.date < today && open(t)), false);
    const day: Group = { day: selectedDate, head: false, lines: walk(tops.filter((t) => t.date === selectedDate), 0, []) };
    if (selectedDate !== today) return [day];
    return [day, ...byDay(tops.filter((t) => inNextWeek(t.date, today) && open(t)), false)];
  }, [tasks, kids, folded, mode, query, selectedDate, today, keptIds]);

  const lines = useMemo(() => groups.flatMap((g) => g.lines), [groups]);
  const ids = useMemo(() => lines.map((l) => l.task.id), [lines]);
  const { limit, reach, onScroll } = useGrowing(ids.length, place);

  const dayTops = useMemo(() => tasks.filter((t) => !t.parentId && t.date === selectedDate), [tasks, selectedDate]);
  const dayDone = dayTops.filter((t) => t.done).length;

  // ---- Doing things ----

  const find = (id: string) => tasks.find((t) => t.id === id);
  const soon = (id: string) =>
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`desk-tasks-${id}`)?.scrollIntoView({ block: 'nearest' })));
  const setFold = (id: string, open: boolean) =>
    setFolded((prev) => {
      const next = new Set(prev);
      if (open) next.delete(id);
      else next.add(id);
      return next;
    });
  const fold = (id: string, open: boolean) => {
    setFold(id, open);
    // The selection can't stay on a row that is folded away.
    if (open || !selected) return;
    for (let t = find(selected); t?.parentId; t = find(t.parentId)) if (t.parentId === id) return select('tasks', id);
  };
  const addSub = (t: Task) => {
    setFold(t.id, true);
    setAdding(t.id);
  };
  const toggle = (t: Task) => {
    toggleTask(t);
    const top = topOf(tasks, t);
    if (mode !== 'day' || top.date !== selectedDate) setKept({ place, ids: new Set([...(keptIds ?? []), top.id]) });
  };
  const goDay = (day: string) => {
    setQuery('tasks', '');
    setTasksView('day');
    setSelectedDate(day);
    select('tasks', null);
  };

  const list = useDeskList({
    block: 'tasks',
    ids,
    label: 'Tasks',
    onOpen: (id) => useDesk.getState().signal('edit', 'tasks', id),
    onSpace: (id) => {
      const t = find(id);
      if (t) toggle(t);
    },
    onDelete: (id) => {
      const t = find(id);
      if (t) removeTask(t);
    },
    onFold: (id, open) => {
      if (mode === 'search') return;
      const under = kids.get(id) ?? EMPTY;
      // → goes into an open task, ← back out to its parent, as in Finder's list.
      if (open && under.length && !folded.has(id)) select('tasks', under[0].id);
      else if (!open && (!under.length || folded.has(id))) {
        const up = find(id)?.parentId;
        if (up) select('tasks', up);
      } else if (under.length) fold(id, open);
    },
    onMenu: (id, at) => {
      const t = find(id);
      if (t) taskMenu(t, at, { addSub, toggle });
    },
    onReveal: (id) => {
      reach(ids.indexOf(id));
      soon(id);
    },
  });

  useDeskSignal('reveal', 'tasks', (id) => {
    const t = id ? find(id) : undefined;
    if (!t) return;
    setTasksView('day');
    setSelectedDate(t.date);
    for (let up = t.parentId; up; up = find(up)?.parentId) setFold(up, true);
  });

  /** Whether a day's tasks are in the list as it is. */
  const shows = (date: string) => mode === 'day' && (date === selectedDate || (selectedDate === today && inNextWeek(date, today)));

  // ---- The page ----

  const current = selected && ids.includes(selected) ? find(selected) : undefined;
  const inspector = current && <TaskInspector key={current.id} task={current} kids={kids.get(current.id) ?? EMPTY} />;
  const allDone = mode === 'day' && selectedDate === today && dayTops.length > 0 && dayDone === dayTops.length;

  const title = mode === 'search' ? 'Search' : mode === 'overdue' ? 'Overdue' : dayTitle(selectedDate, today);
  const sub =
    mode === 'search'
      ? count(groups.reduce((n, g) => n + g.lines.filter((l) => l.depth === 0).length, 0))
      : mode === 'overdue'
        ? late.length > 0
          ? count(late.length)
          : ''
        : dayTops.length > 0
          ? `${dayDone} of ${dayTops.length} done`
          : '';

  /** After the last row under a task, the line for one more. */
  const addingAfter = useMemo(() => {
    if (!adding) return null;
    const at = lines.findIndex((l) => l.task.id === adding);
    if (at < 0) return null;
    let last = at;
    while (last + 1 < lines.length && lines[last + 1].depth > lines[at].depth) last++;
    return { id: lines[last].task.id, parent: lines[at].task, depth: lines[at].depth + 1 };
  }, [adding, lines]);

  const starts = useMemo(() => {
    const out: number[] = [];
    for (const [i] of groups.entries()) out.push(i === 0 ? 0 : out[i - 1] + groups[i - 1].lines.length);
    return out;
  }, [groups]);
  const rows = groups.map((g, i) => {
    const part = g.lines.slice(0, Math.max(0, limit - starts[i]));
    const body = part.map(({ task, depth }) => (
      <Fragment key={task.id}>
        <Animated.View layout={MOVE}>
          <TaskRowDesk
            row={list.row(task.id)}
            task={task}
            depth={depth}
            kids={kids.get(task.id) ?? EMPTY}
            folded={folded.has(task.id)}
            onFold={mode === 'search' ? undefined : fold}
            onAddSub={addSub}
            onToggle={toggle}
          />
        </Animated.View>
        {addingAfter?.id === task.id && depth <= MAX_DEPTH && (
          <SubTaskLine key={addingAfter.parent.id} parent={addingAfter.parent} depth={addingAfter.depth} onClose={() => setAdding(null)} />
        )}
      </Fragment>
    ));
    return (
      <Fragment key={g.day}>
        {g.head && part.length > 0 && (
          <Animated.View layout={MOVE} style={[styles.group, i === 0 && styles.groupFirst]}>
            <Text style={styles.groupText}>{dayTitle(g.day, today)}</Text>
          </Animated.View>
        )}
        {!g.head && g.lines.length === 0 && (
          <DeskEmpty text={`Nothing planned for ${dayInText(selectedDate)}.`} />
        )}
        {body}
        {!g.head && allDone && (
          <Animated.View layout={MOVE}>
            <DeskEmpty text="All stashed." hazel={56} />
          </Animated.View>
        )}
      </Fragment>
    );
  });

  return (
    <DeskSplit
      side={
        <>
          {/* Laid over a small window, the column has no room for both: the task comes first. */}
          {current && !wide && inspector}
          <View style={current && !wide ? styles.details : null}>
            <MonthGrid tasks={tasks} selected={selectedDate} quiet={mode !== 'day'} onSelect={goDay} footer={!current} />
          </View>
          {current && wide && <View style={styles.details}>{inspector}</View>}
        </>
      }
    >
      <View style={styles.top}>
        <View style={styles.head}>
          <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {sub}
          </Text>
          {mode === 'overdue' && late.length > 0 && <DeskButton label="Bring all to today" icon="corner-down-right" onPress={() => bringOverdue(late.length)} />}
          {mode === 'day' && (
            <>
              {selectedDate !== today && <DeskButton label="Today" onPress={() => goDay(today)} />}
              <DeskIconButton icon="chevron-left" label="Previous day" onPress={() => goDay(addDays(selectedDate, -1))} />
              <DeskIconButton icon="chevron-right" label="Next day" onPress={() => goDay(addDays(selectedDate, 1))} />
            </>
          )}
        </View>
        <TaskAddLine
          day={mode === 'day' ? selectedDate : today}
          shows={shows}
          onAdded={() => {
            const made = useTasks.getState().tasks.at(-1);
            if (made) soon(made.id);
          }}
        />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.page} onScroll={onScroll} scrollEventThrottle={50}>
        {mode === 'day' && selectedDate === today && late.length > 0 && (
          <View style={styles.late}>
            <Feather name="corner-down-right" size={14} color={colors.honeyInk} />
            <Text style={styles.lateText} numberOfLines={1}>
              {late.length} unfinished from earlier
            </Text>
            <LateAction label="Show" onPress={() => setTasksView('overdue')} />
            <LateAction label="Bring here" onPress={() => bringOverdue(late.length)} />
          </View>
        )}
        {mode === 'search' && ids.length === 0 && (
          <DeskEmpty text={`Nothing matches “${query}”.`} action={{ label: 'Clear', onPress: () => setQuery('tasks', '') }} />
        )}
        {mode === 'overdue' && ids.length === 0 && <DeskEmpty text="Nothing overdue." action={{ label: 'Go to Today', onPress: () => goDay(today) }} />}
        <View {...list.listProps} style={styles.list}>
          {rows}
        </View>
      </ScrollView>
    </DeskSplit>
  );
}

function LateAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ hovered }: { hovered?: boolean }) => [styles.lateAction, hovered && styles.lateHover]}
      accessibilityRole="button"
      accessibilityLabel={label === 'Show' ? 'Show overdue tasks' : 'Bring overdue tasks here'}
    >
      <Text style={styles.lateActionText}>{label}</Text>
    </Pressable>
  );
}

function topOf(tasks: Task[], t: Task): Task {
  const up = t.parentId && tasks.find((x) => x.id === t.parentId);
  return up ? topOf(tasks, up) : t;
}

const styles = themed((colors) =>
  StyleSheet.create({
    top: { paddingHorizontal: PAGE_PAD, paddingTop: 12, paddingBottom: 8, gap: 8 },
    head: { height: 32, flexDirection: 'row', alignItems: 'center', gap: 6 },
    title: { ...deskType.page, color: colors.ink },
    sub: { ...deskType.meta, flex: 1, marginLeft: 4, paddingTop: 4, color: colors.inkSoft },
    scroll: { flex: 1 },
    // Room for the last row to clear the undo message.
    page: { flexGrow: 1, paddingHorizontal: PAGE_PAD, paddingBottom: 64 },
    list: { flexGrow: 1 },
    group: { height: HEAD_H, justifyContent: 'flex-end', paddingBottom: 4, marginTop: 14 },
    groupFirst: { marginTop: 0 },
    groupText: { ...deskType.head, color: colors.inkSoft },
    details: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
    late: {
      height: ROW_H,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 6,
      paddingLeft: 11,
      paddingRight: 4,
      borderRadius: R.row,
      backgroundColor: colors.honeySoft,
    },
    lateText: { ...deskType.row, flex: 1, minWidth: 0, color: colors.ink },
    lateAction: { height: 24, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 6 },
    lateHover: { backgroundColor: desk.selQuiet },
    lateActionText: { ...deskType.head, color: colors.ink },
  }),
);
