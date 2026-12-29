import { StyleSheet, Text, View } from 'react-native';

import { fonts, themed, type } from '@/theme';

import type { Day } from './days';
import { wood } from './wood';

/** Phone: a day over its expenses, with what it cost. */
export function DayHead({ day, money, first }: { day: Day; money: (n: number) => string; first?: boolean }) {
  return (
    <View style={[styles.root, first && styles.first]}>
      <Text style={styles.title} accessibilityRole="header">
        {day.title}
      </Text>
      {/* Of a single entry the row says it already. */}
      {day.data.length > 1 && <Text style={styles.total}>{money(day.total)}</Text>}
    </View>
  );
}

const styles = themed(() => {
  const w = wood();
  return StyleSheet.create({
    root: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, paddingTop: 22, paddingBottom: 2 },
    first: { paddingTop: 0 },
    title: { fontFamily: fonts.displaySoft, fontSize: 21, lineHeight: 27, color: w.ink },
    total: { ...type.numeric, fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21, letterSpacing: 0, color: w.soft },
  });
});
