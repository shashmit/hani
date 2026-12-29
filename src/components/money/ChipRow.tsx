import { Feather } from '@expo/vector-icons';
import { useEffect, useEffectEvent, useRef, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Chip } from '@/components/ui/Sheet';
import { useBigText } from '@/lib/useBigText';
import { colors, fonts, themed, touch, wash } from '@/theme';

export type ChipItem = {
  key: string;
  label: string;
  color?: string;
  /** Does something, instead of being one of the choices. */
  action?: boolean;
  /** Fills in something from before: quieter than a choice, so it isn't taken for one. */
  again?: boolean;
  onPress: () => void;
};

/**
 * Phone: choices on one line that slides sideways, out to the edges of the sheet. The chosen
 * one is always brought into view. With large text they wrap instead.
 */
export function ChipRow({ label, items, selected }: { /** For screen readers; the chips speak for themselves. */ label: string; items: ChipItem[]; selected?: string }) {
  const wrap = useBigText();
  const role = selected === undefined ? 'group' : 'radiogroup';
  const row = useRef<ComponentRef<typeof ScrollView>>(null);
  const spots = useRef(new Map<string, { x: number; width: number }>());
  const view = useRef({ x: 0, width: 0 });

  const reveal = (animated: boolean) => {
    const at = selected === undefined ? undefined : spots.current.get(selected);
    const { x, width } = view.current;
    if (!at || !width) return;
    if (at.x >= x + EDGE && at.x + at.width <= x + width - EDGE) return;
    row.current?.scrollTo({ x: Math.max(0, at.x - (width - at.width) / 2), animated });
  };
  const follow = useEffectEvent(() => reveal(true));
  useEffect(() => follow(), [selected]);

  const chips = items.map((c) => (
    <View
      key={c.key}
      onLayout={(e) => {
        const { x, width } = e.nativeEvent.layout;
        spots.current.set(c.key, { x, width });
        if (c.key === selected) reveal(false);
      }}
    >
      {c.again ? (
        <Pressable
          onPress={c.onPress}
          hitSlop={AGAIN_SLOP}
          style={({ pressed }) => [styles.again, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Same as ${c.label}`}
        >
          <Feather name="rotate-ccw" size={12} color={colors.muted} />
          <Text style={styles.againText} numberOfLines={1}>
            {c.label}
          </Text>
        </Pressable>
      ) : (
        <Chip label={c.label} color={c.color} action={c.action} selected={!c.action && c.key === selected} onPress={c.onPress} />
      )}
    </View>
  ));

  if (wrap) {
    return (
      <View style={styles.wrap} role={role} aria-label={label}>
        {chips}
      </View>
    );
  }
  return (
    <ScrollView
      ref={row}
      horizontal
      showsHorizontalScrollIndicator={false}
      // A chip answers at once, with the keyboard up too.
      keyboardShouldPersistTaps="handled"
      style={styles.row}
      contentContainerStyle={styles.content}
      scrollEventThrottle={32}
      onScroll={(e) => {
        view.current.x = e.nativeEvent.contentOffset.x;
      }}
      onLayout={(e) => {
        view.current.width = e.nativeEvent.layout.width;
        reveal(false);
      }}
      role={role}
      aria-label={label}
    >
      {chips}
    </ScrollView>
  );
}

/** The sheet's own margin, which the row runs through. */
const EDGE = 20;

const AGAIN_SLOP = { top: 4, bottom: 4 };

const styles = themed((colors) => StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // 4 above and below, so the chips' 48 to press isn't cut off by the row.
  row: { flexGrow: 0, marginHorizontal: -EDGE, marginVertical: -4 },
  content: { gap: 8, paddingHorizontal: EDGE, paddingVertical: 4 },
  again: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: touch.chip, maxWidth: 220, paddingHorizontal: 13, paddingVertical: 4, borderRadius: 20, backgroundColor: wash() },
  againText: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 13.5, color: colors.inkSoft },
  pressed: { opacity: 0.55 },
}));
