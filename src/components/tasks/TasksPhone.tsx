import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type FlatList } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { BlockHeader } from '@/components/ui/BlockHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { SectionHead } from '@/components/ui/SectionHead';
import { ask } from '@/lib/ask';
import { useBlockBottom } from '@/lib/blockSpace';
import { usePhoneToday } from '@/lib/dayFollow';
import { addDays } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { openPage } from '@/lib/openPage';
import { useBandScroll } from '@/lib/useBandScroll';
import { useBigText } from '@/lib/useBigText';
import { useBlockSearch } from '@/lib/useBlockSearch';
import { MAX_DEPTH, subtreeIds, useTasks, type Task } from '@/store/tasks';
import { fonts, themed, touch } from '@/theme';

import { DayStrip } from './DayStrip';
import { grove } from './grove';
import { OakScene } from './OakScene';
import { SayTask } from './SayTask';
import { TaskDatePicker } from './TaskDatePicker';
import { SubTaskLink, TaskNode, type TaskRowActions } from './TaskNode';
import { bringOverdue, moveTask, removeTask, toggleTask } from './taskActions';
import { dayLines, dayName, dayTasks, dayWord, kidsOf, searchLines, type TaskLine } from './taskLines';

/** From the top of the band to the bottom of the big figure: the strip, the branch, the figure. */
const HEADLINE = 190;
/** A ticked task stays put this long before it goes to the bottom, and for as long as you go on ticking. */
const SETTLE_MS = 400;
const MOVE = LinearTransition.duration(200);
const LINE_KEY = (line: TaskLine) => line.key;

/**
 * Phone: tasks as a day planner. The oak shows how the chosen day stands; under
 * it is that day's list, where any task can hold its own sub-tasks. Search looks at every day.
 */
export function TasksPhone() {
  const { tasks, selectedDate, setSelectedDate } = useTasks();
  const today = usePhoneToday();
  const bottom = useBlockBottom();
  const search = useBlockSearch();
  const big = useBigText();
  const { page, onScroll, scroll } = useBandScroll<FlatList<TaskLine>>(HEADLINE);
  const [calendar, setCalendar] = useState<{ date: string; task?: Task } | null>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const [held, setHeld] = useState<string[] | null>(null);

  const kids = useMemo(() => kidsOf(tasks), [tasks]);
  const tops = useMemo(() => dayTasks(tasks, selectedDate, held), [tasks, selectedDate, held]);
  const found = useMemo(() => (search.q ? searchLines(tasks, kids, search.q) : null), [tasks, kids, search.q]);
  const lines = useMemo((): TaskLine[] => {
    if (found) return found;
    const day = dayLines(tops, kids, folded);
    // Nothing to look for yet: the day stays, under its name now that the band is away.
    return search.open && day.length ? [{ kind: 'day', key: `day-${selectedDate}`, day: selectedDate }, ...day] : day;
  }, [found, tops, kids, folded, search.open, selectedDate]);

  const total = tops.length;
  const left = tops.filter((t) => !t.done).length;
  const overdue = useMemo(() => tasks.filter((t) => !t.parentId && !t.done && t.date < today).length, [tasks, today]);

  // Another list starts at its top. Opening something found also picks its day, but the list
  // stays the one of the search, and where it was.
  const listed = search.open && search.q ? `found:${search.q}` : `${search.open}:${selectedDate}`;
  useEffect(() => {
    page.current?.scrollToOffset({ offset: 0, animated: false });
  }, [page, listed]);

  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settle.current), []);

  const actions = useMemo((): TaskRowActions => {
    const addSub = (t: Task) => {
      // So the new one is in view when the sheet closes.
      setFolded((was) => without(was, t.id));
      openPage({ pathname: '/add-task', params: { parentId: t.id } });
    };
    const pickDay = (t: Task) => setCalendar({ date: t.date, task: t });
    const open = (t: Task) => {
      // From a search: the day is there once the search is closed.
      useTasks.getState().setSelectedDate(t.date);
      openPage({ pathname: '/add-task', params: { id: t.id } });
    };
    return {
      open,
      addSub,
      pickDay,
      move: moveTask,
      remove: removeTask,
      fold: (id) => {
        haptics.tick();
        setFolded((was) => (was.has(id) ? without(was, id) : new Set(was).add(id)));
      },
      toggle: (t) => {
        const before = useTasks.getState().tasks;
        setHeld((was) => was ?? dayTasks(before, t.date).map((x) => x.id));
        clearTimeout(settle.current);
        settle.current = setTimeout(() => setHeld(null), SETTLE_MS);
        toggleTask(t, { toast: subtreeIds(before, t.id).size > 1 });
        const day = dayTasks(useTasks.getState().tasks, t.date);
        if (!t.done && day.every((x) => x.done)) haptics.confirm();
        else haptics.toggle(!t.done);
      },
      menu: (t, depth) => {
        haptics.hold();
        const now = useTasks.getState().tasks;
        const target = t.date === today ? addDays(today, 1) : today;
        ask(t.title, undefined, [
          { text: 'Edit', onPress: () => open(t) },
          // A sub-task lives on its parent's day.
          ...(depth === 0
            ? [
                { text: `Move to ${dayWord(target, today)}`, onPress: () => moveTask(t, target) },
                { text: 'Choose another date', onPress: () => pickDay(t) },
              ]
            : []),
          ...(depth < MAX_DEPTH ? [{ text: 'Add sub-task', onPress: () => addSub(t) }] : []),
          {
            text: subtreeIds(now, t.id).size > 1 ? 'Delete with sub-tasks' : 'Delete',
            style: 'destructive',
            onPress: () => removeTask(t),
          },
          { text: 'Cancel', style: 'cancel' },
        ]);
      },
    };
  }, [today]);

  const renderLine = ({ item }: { item: TaskLine }) => {
    if (item.kind === 'day') return <SectionHead title={dayName(item.day, today)} style={styles.dayHead} />;
    if (item.kind === 'sub') return <SubTaskLink parent={item.parent} onPress={actions.addSub} />;
    const { task, depth, kids: under, doneKids, folded: shut, rule } = item;
    return (
      <TaskNode task={task} depth={depth} kids={under} doneKids={doneKids} folded={shut} rule={rule} today={today} folds={!found} actions={actions} />
    );
  };

  const past = selectedDate < today;
  const empty = found ? (
    <View style={styles.empty}>
      <EmptyState ink={grove().ink} title="Nothing found" action="Clear search" icon="x" onPress={() => search.setQuery('')} />
    </View>
  ) : undefined;

  return (
    <View style={styles.root}>
      <BlockHeader
        tone="tasks"
        title="Tasks"
        // Nothing to look through yet.
        search={tasks.length > 0 || search.open ? { ...search, label: 'Search tasks', placeholder: 'Search tasks' } : undefined}
        actions={selectedDate === today || search.open ? [] : [{ icon: 'sun', label: 'Back to today', onPress: () => setSelectedDate(today) }]}
        scroll={search.open ? undefined : scroll}
        summary={{
          name: dayName(selectedDate, today),
          figure: total === 0 ? 'Nothing planned' : left === 0 ? 'All done' : `${left} left`,
        }}
      />
      <Animated.FlatList
        ref={page}
        data={lines}
        keyExtractor={LINE_KEY}
        renderItem={renderLine}
        extraData={today}
        onScroll={onScroll}
        scrollEventThrottle={16}
        itemLayoutAnimation={MOVE}
        removeClippedSubviews={false}
        initialNumToRender={14}
        style={styles.root}
        contentContainerStyle={{ paddingBottom: bottom }}
        nestedScrollEnabled
        bounces={false}
        overScrollMode="never"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          search.open ? undefined : (
            <View style={styles.head}>
              <View style={styles.strip}>
                <DayStrip selected={selectedDate} onSelect={setSelectedDate} tasks={tasks} onOpenCalendar={() => setCalendar({ date: selectedDate })} />
              </View>
              <OakScene key={selectedDate} day={selectedDate} today={today} total={total} left={left} />
              <SayTask plan={total === 0 && !past ? dayWord(selectedDate, today) : undefined} />
              {selectedDate === today && overdue > 0 && (
                <Pressable
                  style={({ pressed }) => [styles.overdue, big && styles.overdueBig, pressed && styles.pressed]}
                  onPress={() => {
                    haptics.tap();
                    bringOverdue(overdue);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${overdue} unfinished from earlier. Bring here`}
                >
                  <Text style={[styles.overdueText, big && styles.overdueTextBig]}>{overdue} unfinished from earlier</Text>
                  <Text style={styles.overdueAction}>Bring here</Text>
                </Pressable>
              )}
            </View>
          )
        }
        ListEmptyComponent={empty}
      />
      {calendar && (
        <TaskDatePicker
          title={calendar.task ? 'Move task' : 'View a day'}
          selected={calendar.date}
          tasks={tasks}
          onClose={() => setCalendar(null)}
          onPick={(day) => (calendar.task ? moveTask(calendar.task, day) : setSelectedDate(day))}
        />
      )}
    </View>
  );
}

const without = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => {
  if (!set.has(id)) return set;
  const next = new Set(set);
  next.delete(id);
  return next;
};

const styles = themed(() => {
  const g = grove();
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: g.hill },
    strip: { backgroundColor: g.sky, paddingHorizontal: 20, paddingTop: 6 },
    head: { paddingBottom: 6 },
    pressed: { opacity: 0.55 },

    overdue: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: touch.min,
      marginTop: 12,
      marginHorizontal: 20,
      paddingHorizontal: 16,
      paddingVertical: 6,
      borderRadius: 24,
      backgroundColor: g.wash,
    },
    overdueText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 19, color: g.ink },
    // Large text: the action goes under the words.
    overdueBig: { flexWrap: 'wrap', paddingVertical: 12 },
    overdueTextBig: { minWidth: '80%' },
    overdueAction: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: g.ink },

    dayHead: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 4 },
    empty: { paddingHorizontal: 20 },
  });
});
