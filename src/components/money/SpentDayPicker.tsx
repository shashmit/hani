import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomDrawer } from '@/components/ui/BottomDrawer';
import { usePhoneToday } from '@/lib/dayFollow';
import { dateKey, keyToDate } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { colors, fonts, themed, touch } from '@/theme';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Phone: the day something was paid for, today at the latest. */
export function SpentDayPicker({ day: selected, onPick, onClose }: { day: string; onPick: (day: string) => void; onClose: () => void }) {
  const today = usePhoneToday();
  const [month, setMonth] = useState(() => keyToDate(`${selected.slice(0, 7)}-01`));
  const y = month.getFullYear();
  const m = month.getMonth();
  const lead = (month.getDay() + 6) % 7;
  const length = new Date(y, m + 1, 0).getDate();
  const weeks = Math.ceil((lead + length) / 7);
  const last = dateKey(month).slice(0, 7) >= today.slice(0, 7);
  const step = (by: number) => {
    haptics.tick();
    setMonth(new Date(y, m + by, 1));
  };

  return (
    <BottomDrawer title="Day spent" onClosed={onClose}>
      {(close) => (
        <View>
          <View style={styles.head}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous month" style={styles.arrow} onPress={() => step(-1)}>
              <Feather name="chevron-left" size={20} color={colors.ink} />
            </Pressable>
            <Text accessibilityRole="header" style={styles.month}>
              {month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next month"
              accessibilityState={{ disabled: last }}
              disabled={last}
              style={[styles.arrow, last && styles.off]}
              onPress={() => step(1)}
            >
              <Feather name="chevron-right" size={20} color={colors.ink} />
            </Pressable>
          </View>
          <View style={styles.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {WEEKDAYS.map((name) => (
              <Text key={name} style={styles.weekday} maxFontSizeMultiplier={1.3}>
                {name}
              </Text>
            ))}
          </View>
          {Array.from({ length: weeks }, (_, week) => (
            <View key={week} style={styles.week}>
              {Array.from({ length: 7 }, (_, col) => {
                const n = week * 7 + col - lead + 1;
                if (n < 1 || n > length) return <View key={col} style={styles.day} />;
                const date = new Date(y, m, n);
                const key = dateKey(date);
                const later = key > today;
                const on = key === selected;
                return (
                  <Pressable
                    key={col}
                    disabled={later}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on, disabled: later }}
                    accessibilityLabel={date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                    style={({ pressed }) => [styles.day, key === today && styles.today, on && styles.on, later && styles.off, pressed && styles.pressed]}
                    onPress={() => {
                      haptics.tick();
                      close(() => onPick(key));
                    }}
                  >
                    <Text style={[styles.number, on && styles.onText]} maxFontSizeMultiplier={1.6}>
                      {n}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </BottomDrawer>
  );
}

const styles = themed((c) =>
  StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
    arrow: { width: touch.min, height: touch.min, borderRadius: touch.min / 2, backgroundColor: c.chip, alignItems: 'center', justifyContent: 'center' },
    month: { flexShrink: 1, textAlign: 'center', fontFamily: fonts.semibold, fontSize: 19, color: c.ink },
    week: { flexDirection: 'row' },
    weekday: { flex: 1, textAlign: 'center', fontFamily: fonts.medium, fontSize: 12, color: c.muted, paddingVertical: 6 },
    day: { flex: 1, minHeight: touch.min, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
    today: { backgroundColor: c.chip },
    on: { backgroundColor: c.forest },
    number: { fontFamily: fonts.semibold, fontSize: 15, color: c.ink },
    onText: { color: c.cream },
    off: { opacity: 0.35 },
    pressed: { opacity: 0.55 },
  }),
);
