import { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, fonts, themed, type } from '@/theme';

/**
 * Heading of a list that sits on the ground. On the right, one quiet thing: a count
 * ("4 left") or, with `onPress`, a small action in plain words ("All 10", "New").
 */
export function SectionHead({
  title,
  aside,
  icon,
  onPress,
  accessibilityLabel,
  style,
}: {
  title: string;
  aside?: string;
  /** Shown beside the action: an arrow after it, anything else before it. */
  icon?: React.ComponentProps<typeof Feather>['name'];
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const arrow = icon === 'arrow-right' || icon === 'chevron-right';
  const mark = icon ? <Feather name={icon} size={15} color={onPress ? colors.ink : colors.muted} /> : null;
  return (
    <View style={[styles.root, style]}>
      <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      {aside ? (
        onPress ? (
          <Pressable
            onPress={onPress}
            hitSlop={{ top: 15, bottom: 15, left: 12, right: 12 }}
            style={({ pressed }) => [styles.aside, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? aside}
          >
            {!arrow && mark}
            <Text style={[styles.asideText, styles.action]}>{aside}</Text>
            {arrow && mark}
          </Pressable>
        ) : (
          <View style={styles.aside}>
            {mark}
            <Text style={styles.asideText}>{aside}</Text>
          </View>
        )
      ) : null}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    root: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, minHeight: 30 },
    title: { flexShrink: 1, ...type.section, color: colors.ink },
    aside: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    asideText: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.muted },
    action: { fontFamily: fonts.semibold, color: colors.ink },
    pressed: { opacity: 0.55 },
  }),
);
