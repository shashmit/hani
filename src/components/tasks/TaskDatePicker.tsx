import { Feather } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomDrawer } from '@/components/ui/BottomDrawer';
import { dateKey, keyToDate } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useIsDesktop } from '@/lib/useDesktop';
import type { Task } from '@/store/tasks';
import { colors, fonts, themed, touch } from '@/theme';

type Props = {
  title: string;
  selected: string;
  /** Dots under the days that hold some. Left out where the day is not for a task. */
  tasks?: Task[];
  /** Last day that can be picked, say today for money already spent. */
  max?: string;
  onPick: (key: string) => void;
  onClose: () => void;
};

const NONE: Task[] = [];

/** A month to pick a day from: a drawer on the phone, a card on the desktop. */
export function TaskDatePicker({ title, selected, tasks, max, onPick, onClose }: Props) {
  const desktop = useIsDesktop();
  const [month, setMonth] = useState(() => keyToDate(selected.slice(0, 7) + '-01'));
  const today = dateKey();
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const t of tasks ?? NONE) {
      if (!t.parentId) result.set(t.date, (result.get(t.date) ?? 0) + 1);
    }
    return result;
  }, [tasks]);

  const year = month.getFullYear();
  const m = month.getMonth();
  const offset = (month.getDay() + 6) % 7;
  const length = new Date(year, m + 1, 0).getDate();
  const weeks = Math.ceil((offset + length) / 7);
  const isLast = !!max && dateKey(new Date(year, m + 1, 1)) > max;
  const step = (by: number) => setMonth((d) => new Date(d.getFullYear(), d.getMonth() + by, 1));

  return (
    <BottomDrawer title={title} onClosed={onClose}>
      {(close) => (
        <View>
          <View style={styles.monthRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous month" style={[styles.arrow, !desktop && styles.arrowPhone]} onPress={() => step(-1)}>
              <Feather name="chevron-left" size={20} color={colors.ink} />
            </Pressable>
            <Text accessibilityRole="header" style={styles.month} numberOfLines={1} maxFontSizeMultiplier={1.3}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Next month" aria-disabled={isLast} disabled={isLast}
              style={[styles.arrow, !desktop && styles.arrowPhone, isLast && styles.off]} onPress={() => step(1)}>
              <Feather name="chevron-right" size={20} color={colors.ink} />
            </Pressable>
          </View>
          <View style={styles.row}>
            {Array.from({ length: 7 }, (_, i) => (
              <Text key={i} style={styles.weekday} numberOfLines={1} maxFontSizeMultiplier={1.3}>{new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' })}</Text>
            ))}
          </View>
          {Array.from({ length: weeks }, (_, week) => (
            <View key={week} style={styles.row}>
              {Array.from({ length: 7 }, (_, col) => {
                const day = week * 7 + col - offset + 1;
                if (day < 1 || day > length) return <View key={col} style={[styles.cell, !desktop && styles.cellPhone]} />;
                const d = new Date(year, m, day);
                const key = dateKey(d);
                const count = counts.get(key) ?? 0;
                const picked = key === selected;
                const off = !!max && key > max;
                const label = d.toLocaleDateString(undefined, { dateStyle: 'full' });
                return (
                  <Pressable key={col} accessibilityRole="button" disabled={off} accessibilityState={{ selected: picked, disabled: off }}
                    accessibilityLabel={count ? `${label}, ${count} ${count === 1 ? 'task' : 'tasks'}` : label}
                    style={[styles.cell, !desktop && styles.cellPhone, key === today && styles.today, picked && styles.picked, off && styles.off]}
                    onPress={() => {
                      haptics.tick();
                      close(() => onPick(key));
                    }}>
                    <Text maxFontSizeMultiplier={1.5} style={[styles.number, picked && styles.onPicked]}>{day}</Text>
                    {count > 0 && <View style={[styles.dot, picked && styles.dotPicked]} />}
                  </Pressable>
                );
              })}
            </View>
          ))}
          <View style={styles.foot}>
            {tasks ? <View style={styles.legend}><View style={styles.legendDot} /><Text style={styles.caption}>Has tasks</Text></View> : <View />}
            <Pressable accessibilityRole="button" style={[styles.shortcut, !desktop && styles.shortcutPhone]} onPress={() => close(() => onPick(today))}>
              <Text style={styles.number}>Today</Text>
            </Pressable>
          </View>
        </View>
      )}
    </BottomDrawer>
  );
}

const styles = themed((c) => StyleSheet.create({
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  arrow: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.chip, alignItems: 'center', justifyContent: 'center' },
  arrowPhone: { width: touch.min, height: touch.min, borderRadius: touch.min / 2 },
  off: { opacity: 0.35 },
  month: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 19, color: c.ink },
  row: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontFamily: fonts.medium, fontSize: 12, color: c.muted, paddingVertical: 6 },
  cell: { flex: 1, minHeight: 44, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  cellPhone: { minHeight: touch.min },
  today: { backgroundColor: c.chip },
  picked: { backgroundColor: c.forest },
  number: { fontFamily: fonts.semibold, fontSize: 15, color: c.ink },
  onPicked: { color: c.cream },
  dot: { position: 'absolute', bottom: 4, width: 5, height: 5, borderRadius: 3, backgroundColor: c.forestInk },
  dotPicked: { backgroundColor: c.honey },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.forestInk },
  caption: { fontFamily: fonts.medium, fontSize: 12, color: c.muted },
  shortcut: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center', backgroundColor: c.chip },
  shortcutPhone: { minHeight: touch.min, borderRadius: touch.min / 2 },
}));
