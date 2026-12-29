import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DeskIconButton } from '@/components/desktop/controls';
import { desk, deskType, R } from '@/components/desktop/frame';
import { addDays, dateKey, keyToDate } from '@/lib/format';
import type { Task } from '@/store/tasks';
import { colors, themed } from '@/theme';

type Hover = { hovered?: boolean };

/** How far each key moves the keyboard's day. */
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/**
 * Desktop: a month to pick a day from. A dot under a day says it holds tasks (honey while
 * some are open, green once all are done). One Tab stop: the arrow keys move between days.
 */
export function MonthGrid({
  tasks,
  selected,
  onSelect,
  cell = 36,
  max,
  footer = true,
  quiet = false,
}: {
  tasks: Task[];
  selected: string;
  onSelect: (key: string) => void;
  /** Height of a day. */
  cell?: number;
  /** Last day that can be picked. */
  max?: string;
  /** "3 of 7 done this month" underneath. */
  footer?: boolean;
  /** The list is not showing the selected day (a search, the overdue tasks): nothing is lit. */
  quiet?: boolean;
}) {
  const [month, setMonth] = useState(selected.slice(0, 7));
  // Going to a day elsewhere (the sidebar, the arrows) brings its month along.
  const [seen, setSeen] = useState(selected);
  if (seen !== selected) {
    setSeen(selected);
    setMonth(selected.slice(0, 7));
  }

  const marks = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const t of tasks) {
      if (t.parentId || t.date.slice(0, 7) !== month) continue;
      const m = map.get(t.date) ?? { total: 0, done: 0 };
      m.total += 1;
      if (t.done) m.done += 1;
      map.set(t.date, m);
    }
    return map;
  }, [tasks, month]);

  const first = keyToDate(`${month}-01`);
  const offset = (first.getDay() + 6) % 7;
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((offset + length) / 7);
  const today = dateKey();
  const step = (by: number) => setMonth(dateKey(new Date(first.getFullYear(), first.getMonth() + by, 1)).slice(0, 7));
  const totals = [...marks.values()].reduce((sum, m) => ({ total: sum.total + m.total, done: sum.done + m.done }), { total: 0, done: 0 });

  // The arrow keys may walk into another month, so the day is focused once it is drawn.
  const box = useRef<ComponentRef<typeof View>>(null);
  const [goal, setGoal] = useState<{ key: string } | null>(null);
  useEffect(() => {
    if (goal) (box.current as unknown as HTMLElement | null)?.querySelector<HTMLElement>(`[data-day="${goal.key}"]`)?.focus();
  }, [goal]);
  const stop = selected.startsWith(month) ? selected : today.startsWith(month) ? today : `${month}-01`;
  const onKeyDown = (e: React.KeyboardEvent) => {
    const from = (e.target as HTMLElement).dataset.day;
    const by = STEPS[e.key];
    if (!from || !by || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    const key = addDays(from, by);
    if (max && key > max) return;
    setMonth(key.slice(0, 7));
    setGoal({ key });
  };

  return (
    <View>
      <View style={styles.head}>
        <Text style={styles.title}>{first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>
        <DeskIconButton icon="chevron-left" label="Previous month" size={24} onPress={() => step(-1)} />
        <View style={max && month >= max.slice(0, 7) ? styles.off : null}>
          <DeskIconButton icon="chevron-right" label="Next month" size={24} onPress={() => (!max || month < max.slice(0, 7)) && step(1)} />
        </View>
      </View>
      <View style={styles.row}>
        {Array.from({ length: 7 }, (_, i) => (
          <Text key={i} style={styles.weekday}>
            {new Date(2024, 0, 1 + i).toLocaleDateString('en-US', { weekday: 'narrow' })}
          </Text>
        ))}
      </View>
      <View ref={box} {...({ onKeyDown } as object)}>
        {Array.from({ length: weeks }, (_, week) => (
          <View key={week} style={styles.row}>
            {Array.from({ length: 7 }, (_, col) => {
              const day = week * 7 + col - offset + 1;
              if (day < 1 || day > length) return <View key={col} style={[styles.cell, { height: cell }]} />;
              const key = `${month}-${String(day).padStart(2, '0')}`;
              const mark = marks.get(key);
              const on = key === selected && !quiet;
              const off = !!max && key > max;
              return (
                <Pressable
                  key={col}
                  onPress={() => onSelect(key)}
                  disabled={off}
                  style={({ hovered }: Hover) => [styles.cell, { height: cell }, hovered && !off && styles.hover, on && styles.on, off && styles.off]}
                  accessibilityRole="button"
                  aria-pressed={on}
                  aria-current={key === today ? 'date' : undefined}
                  accessibilityLabel={`${keyToDate(key).toLocaleDateString(undefined, { dateStyle: 'full' })}${mark ? `, ${mark.done} of ${mark.total} done` : ''}`}
                  {...({ tabIndex: key === stop ? 0 : -1, dataSet: { day: key } } as object)}
                >
                  <Text style={[styles.number, key === today && styles.numberToday, on && styles.numberOn]}>{day}</Text>
                  {tasks.length > 0 && (
                    <View style={[styles.dot, mark && { backgroundColor: mark.done === mark.total ? colors.moss : colors.acorn }, mark && on && styles.dotOn]} />
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      {footer && <Text style={styles.foot}>{totals.total === 0 ? 'Nothing planned this month' : `${totals.done} of ${totals.total} done this month`}</Text>}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 28, marginBottom: 4 },
    title: { ...deskType.rowStrong, flex: 1, color: colors.ink },
    hover: { backgroundColor: desk.hover },
    row: { flexDirection: 'row' },
    weekday: { ...deskType.key, flex: 1, textAlign: 'center', color: colors.inkSoft, paddingVertical: 5 },
    cell: { flex: 1, borderRadius: R.row, alignItems: 'center', justifyContent: 'center', gap: 2 },
    on: { backgroundColor: colors.forest },
    off: { opacity: 0.35 },
    number: { ...deskType.row, fontSize: 13, lineHeight: 16, fontVariant: ['tabular-nums'], color: colors.ink },
    // Today, when it isn't the day that is open.
    numberToday: { fontFamily: deskType.title.fontFamily, color: colors.forestInk, textDecorationLine: 'underline' },
    numberOn: { color: colors.cream, textDecorationLine: 'none' },
    dot: { width: 4, height: 4, borderRadius: 2 },
    dotOn: { backgroundColor: colors.honey },
    foot: { ...deskType.meta, color: colors.inkSoft, marginTop: 10 },
  }),
);
