import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { haptics } from '@/lib/haptics';
import { CATEGORIES, type CategoryId } from '@/store/expenses';
import { fonts, themed, touch, type } from '@/theme';

import { mix, wood } from './wood';

/** All entries: where money went, as one bar and a chip for each category. The chips are the filter. */
export function CategorySplit({
  parts,
  money,
  selected,
  onPick,
}: {
  parts: [CategoryId, number][];
  money: (n: number) => string;
  selected: CategoryId | null;
  onPick: (id: CategoryId) => void;
}) {
  const chips = parts.map(([id, sum]) => {
          const on = selected === id;
          return (
            <Pressable
              key={id}
              onPress={() => {
                haptics.tick();
                onPick(id);
              }}
              hitSlop={SLOP}
              style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${CATEGORIES[id].label}, ${money(sum)}`}
              accessibilityHint={on ? 'Shows every category again' : undefined}
            >
              <View style={[styles.dot, { backgroundColor: mix(CATEGORIES[id].color, '#FFF4DF', 0.22) }]} />
              <Text style={[styles.name, on && styles.textOn]}>{CATEGORIES[id].label}</Text>
              <Text style={[styles.sum, on && styles.textOn]}>{money(sum)}</Text>
            </Pressable>
          );
        });
  return (
    <View style={styles.root}>
      <View style={styles.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {parts.map(([id, sum]) => (
          <Animated.View
            key={id}
            layout={LinearTransition.duration(220)}
            style={[styles.part, { flexGrow: sum, backgroundColor: mix(CATEGORIES[id].color, '#FFF4DF', 0.22) }, !!selected && selected !== id && styles.other]}
          />
        ))}
      </View>
      {/* One line that slides, out to the edges: the list under it matters more. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.strip}
        contentContainerStyle={styles.stripContent}
        role="radiogroup"
        aria-label="Categories"
      >
        {chips}
      </ScrollView>
    </View>
  );
}

const SLOP = { top: 4, bottom: 4 };

const styles = themed((colors) => {
  const w = wood();
  return StyleSheet.create({
    root: { gap: 12 },
    bar: { flexDirection: 'row', height: 14, gap: 3, borderRadius: 7, overflow: 'hidden' },
    // A sliver still shows as one.
    part: { flexBasis: 0, minWidth: 5, borderRadius: 3 },
    other: { opacity: 0.28 },
    strip: { flexGrow: 0, marginHorizontal: -20, marginVertical: -4 },
    stripContent: { gap: 8, paddingHorizontal: 20, paddingVertical: 4 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: touch.chip, paddingHorizontal: 13, paddingVertical: 6, borderRadius: 20, backgroundColor: w.wash },
    chipOn: { backgroundColor: colors.cream },
    pressed: { opacity: 0.6 },
    dot: { width: 9, height: 9, borderRadius: 5 },
    name: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 18, color: w.ink },
    sum: { ...type.numeric, fontFamily: fonts.bold, fontSize: 13.5, lineHeight: 18, letterSpacing: 0, color: w.ink },
    textOn: { color: colors.forest },
  });
});
