import { StyleSheet, View } from 'react-native';

import { themed } from '@/theme';

export type MonthDot = {
  /** Fill colour; leave out for a day with nothing on it. */
  color?: string;
  /** A day that hasn't come yet: drawn as an empty ring. */
  ahead?: boolean;
};

/**
 * A month as two rows of dots, one per day, read left to right then down. Each dot's
 * colour says what happened that day; one day can wear a ring (today, or the day picked).
 */
export function MonthDots({ days, ring }: { days: MonthDot[]; ring?: number }) {
  const columns = Math.ceil(days.length / 2);
  return (
    <View style={styles.grid}>
      {Array.from({ length: columns }, (_, col) => (
        <View key={col} style={styles.column}>
          {[col, col + columns].map((i) => {
            const day = days[i];
            if (!day) return <View key={i} style={styles.slot} />;
            return (
              <View key={i} style={[styles.slot, i === ring && styles.ring]}>
                <View
                  style={[
                    styles.dot,
                    day.color ? { backgroundColor: day.color } : day.ahead ? styles.ahead : styles.none,
                  ]}
                />
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    grid: { flexDirection: 'row', justifyContent: 'space-between' },
    column: { flex: 1, alignItems: 'center', gap: 4 },
    slot: { width: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    ring: { borderWidth: 1.5, borderColor: colors.forestInk },
    dot: { width: 11, height: 11, borderRadius: 6 },
    none: { backgroundColor: `${colors.ink}1C` },
    ahead: { borderWidth: 1.5, borderColor: `${colors.ink}22` },
  }),
);
