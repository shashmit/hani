import type { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Squirrel } from '@/components/mascot/Squirrel';
import { fonts, themed, touch, type } from '@/theme';

import { PillButton } from './PillButton';

/** Nothing here yet: says so in a few words, and the button is the way to the first one. */
export function EmptyState({
  title,
  action,
  icon = 'plus',
  onPress,
  second,
  hazel = false,
  ink,
}: {
  title: string;
  /** What the button says: "Add your first expense". */
  action: string;
  icon?: React.ComponentProps<typeof Feather>['name'];
  onPress: () => void;
  /** Another way to begin, in quiet words under the button. */
  second?: { label: string; onPress: () => void };
  /** Only where she is not on the screen already. */
  hazel?: boolean;
  /** Colour of the words, on a ground of its own. */
  ink?: string;
}) {
  return (
    <View style={styles.root}>
      {hazel && <Squirrel size={80} />}
      <Text style={[styles.title, ink ? { color: ink } : null]} accessibilityRole="header">
        {title}
      </Text>
      <PillButton label={action} icon={icon} onPress={onPress} style={styles.button} />
      {second && (
        <Pressable onPress={second.onPress} accessibilityRole="button" style={({ pressed }) => [styles.second, pressed && styles.pressed]}>
          <Text style={styles.secondText}>{second.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    root: { alignItems: 'center', paddingVertical: 24, gap: 12 },
    title: { ...type.heading, color: colors.ink, textAlign: 'center' },
    button: { alignSelf: 'center' },
    second: { minHeight: touch.min, paddingHorizontal: 16, justifyContent: 'center' },
    secondText: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.inkSoft },
    pressed: { opacity: 0.55 },
  }),
);
