import { Pressable, StyleSheet, Text, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { CATEGORIES, type CategoryId } from '@/store/expenses';
import { fonts, themed, touch, type } from '@/theme';

import { mix, wood } from './wood';

/** Phone: where the month went, the dearest first, each as long as it was dear. Opens those expenses. */
export function CategoryBars({ parts, money, onPick }: { parts: [CategoryId, number][]; money: (n: number) => string; onPick: (id: CategoryId) => void }) {
  const most = parts[0]?.[1] ?? 1;
  return (
    <View>
      {parts.map(([id, sum]) => (
        <Pressable
          key={id}
          onPress={() => {
            haptics.tick();
            onPick(id);
          }}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`${CATEGORIES[id].label}, ${money(sum)}`}
          accessibilityHint="Shows these expenses"
        >
          <View style={styles.words}>
            <Text style={styles.name}>{CATEGORIES[id].label}</Text>
            <Text style={styles.sum}>{money(sum)}</Text>
          </View>
          <View style={[styles.bar, { width: `${Math.max(3, (sum / most) * 100)}%`, backgroundColor: mix(CATEGORIES[id].color, '#FFF4DF', 0.22) }]} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = themed(() => {
  const w = wood();
  return StyleSheet.create({
    row: { minHeight: touch.min, justifyContent: 'center', gap: 6, paddingVertical: 8 },
    pressed: { opacity: 0.6 },
    words: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    name: { ...type.item, color: w.ink },
    sum: { ...type.numeric, fontFamily: fonts.bold, fontSize: 16, lineHeight: 21, color: w.ink },
    bar: { height: 12, borderRadius: 6 },
  });
});
