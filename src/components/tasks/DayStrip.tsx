import { Feather } from '@expo/vector-icons';
import { memo, useCallback, useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { toneOf } from '@/components/ui/Canopy';
import { useBlockActive } from '@/lib/blockSpace';
import { usePhoneToday } from '@/lib/dayFollow';
import { addDays, keyToDate } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import type { Task } from '@/store/tasks';
import { fonts, themed, type } from '@/theme';

import { grove } from './grove';

const CELL_W = 50;
const GAP = 4;
/** How many days are shown before and after today. */
const DAYS_BACK = 14;
const DAYS_AHEAD = 45;

type Props = {
  selected: string;
  onSelect: (key: string) => void;
  tasks: Task[];
  onOpenCalendar: () => void;
};

/** Phone: a row of days on the Tasks band, today near the left. A dot marks a day that has tasks. */
export function DayStrip({ selected, onSelect, tasks, onOpenCalendar }: Props) {
  const today = usePhoneToday();
  const { fontScale } = useWindowDimensions();
  // Wider with larger text, so that "Wed" still fits.
  const cell = Math.round(CELL_W * Math.min(1.5, Math.max(1, fontScale * 0.8)));
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const lastPosition = useRef('');
  const onScreen = useBlockActive();

  const anchor = selected < addDays(today, -DAYS_BACK) || selected > addDays(today, DAYS_AHEAD)
    ? selected.slice(0, 7) + '-01' : today;
  const days = useMemo(
    () => Array.from({ length: DAYS_BACK + DAYS_AHEAD + 1 }, (_, i) => addDays(anchor, i - DAYS_BACK)),
    [anchor],
  );

  // Per day: how many top-level tasks, and how many of them are done.
  const marks = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const t of tasks) {
      if (t.parentId) continue;
      const m = map.get(t.date) ?? { total: 0, done: 0 };
      m.total += 1;
      if (t.done) m.done += 1;
      map.set(t.date, m);
    }
    return map;
  }, [tasks]);

  const startX = Math.max(0, days.indexOf(selected) - 1) * (cell + GAP);
  const positionKey = anchor + '/' + selected;
  useEffect(() => {
    if (!onScreen || lastPosition.current === positionKey) return;
    const id = requestAnimationFrame(() => {
      scroll.current?.scrollTo({ x: startX, animated: false });
      lastPosition.current = positionKey;
    });
    return () => cancelAnimationFrame(id);
  }, [onScreen, startX, positionKey]);

  // A day that was tapped stays where the finger is.
  const pick = useCallback(
    (key: string) => {
      haptics.tick();
      lastPosition.current = anchor + '/' + key;
      onSelect(key);
    },
    [anchor, onSelect],
  );

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Choose date to view tasks"
        onPress={onOpenCalendar}
        style={({ pressed }) => [styles.calendar, pressed && styles.pressed]}
      >
        <Feather name="calendar" size={18} color={toneOf('tasks').ink} />
        <Text style={styles.calendarLabel} maxFontSizeMultiplier={1.5}>
          Date
        </Text>
      </Pressable>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        onContentSizeChange={() => {
          if (onScreen) scroll.current?.scrollTo({ x: startX, animated: false });
        }}
        contentContainerStyle={styles.content}
      >
        {days.map((key) => {
          const mark = marks.get(key);
          return (
            <Day
              key={key}
              day={key}
              width={cell}
              total={mark?.total ?? 0}
              done={mark?.done ?? 0}
              selected={key === selected}
              today={key === today}
              onPick={pick}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}

const Day = memo(function Day({ day, width, total, done, selected, today, onPick }: {
  day: string;
  width: number;
  total: number;
  done: number;
  selected: boolean;
  today: boolean;
  onPick: (day: string) => void;
}) {
  const d = keyToDate(day);
  const allDone = done === total;
  const left = total - done;
  const holds = total === 0 ? '' : allDone ? ', all done' : `, ${left} ${left === 1 ? 'task' : 'tasks'} left`;
  return (
    <Pressable
      onPress={() => onPick(day)}
      style={({ pressed }) => [styles.cell, { width }, selected && styles.cellSelected, pressed && !selected && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${today ? 'Today, ' : ''}${d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}${holds}`}
      aria-selected={selected}
    >
      <Text style={[styles.weekday, today && styles.today, selected && styles.onSelected]} numberOfLines={1} maxFontSizeMultiplier={1.5}>
        {d.toLocaleDateString('en-US', d.getDate() === 1 ? { month: 'short' } : { weekday: 'short' })}
      </Text>
      <Text style={[styles.number, today && styles.today, selected && styles.onSelected]} maxFontSizeMultiplier={1.5}>
        {d.getDate()}
      </Text>
      <View style={[styles.dot, total > 0 && (allDone ? styles.dotDone : styles.dotOpen), total > 0 && selected && styles.dotSelected]} />
    </Pressable>
  );
});

const styles = themed(() =>
  StyleSheet.create({
  // Sits on the band and runs off its right edge; only the chosen day is filled.
  wrap: { flexDirection: 'row', alignItems: 'center', marginRight: -20 },
  calendar: { alignItems: 'center', justifyContent: 'center', minWidth: 48, minHeight: 60, paddingHorizontal: 6, gap: 4, borderRadius: 18, backgroundColor: toneOf('tasks').wash },
  calendarLabel: { fontSize: 12, fontFamily: fonts.semibold, color: toneOf('tasks').ink },
  content: { paddingLeft: 8, paddingRight: 20, gap: GAP },
  cell: { minHeight: 66, paddingVertical: 6, borderRadius: 25, alignItems: 'center', justifyContent: 'center', gap: 1 },
  cellSelected: { backgroundColor: grove().ink },
  weekday: { fontFamily: fonts.medium, fontSize: 12, color: toneOf('tasks').soft },
  number: { ...type.numeric, fontSize: 20, color: toneOf('tasks').ink },
  today: { fontFamily: fonts.bold, color: toneOf('tasks').ink, textDecorationLine: 'underline' },
  onSelected: { color: grove().sky, textDecorationLine: 'none' },
  dot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 2, backgroundColor: 'transparent' },
  // Open tasks: a full dot. All done: a ring.
  dotOpen: { backgroundColor: toneOf('tasks').ink },
  dotDone: { borderWidth: 1, borderColor: toneOf('tasks').ink },
  dotSelected: { backgroundColor: grove().sky, borderWidth: 0 },
  pressed: { opacity: 0.55 },
  }),
);
