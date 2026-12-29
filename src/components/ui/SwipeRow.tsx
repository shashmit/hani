import { Feather } from '@expo/vector-icons';
import { useRef } from 'react';
import { StyleSheet, Text } from 'react-native';
import Swipeable, { SwipeDirection, type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { useAnimatedReaction, useAnimatedStyle, useDerivedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptics } from '@/lib/haptics';
import { useIsDesktop } from '@/lib/useDesktop';
import { colors, fonts } from '@/theme';

export type SwipeAction = {
  /** One word: "Delete", "Tomorrow". */
  label: string;
  icon: React.ComponentProps<typeof Feather>['name'];
  /** danger: takes the row away for good (or to Trash). */
  look?: 'honey' | 'danger';
  /** Runs at once, so it must be something Undo can take back. */
  onCommit: () => void;
};

/** Let go past this and it is done. */
const COMMIT = 96;
/** Sideways before the row takes hold, so that scrolling never does. */
const START = 20;
/** No action on that side: the swipe is left to whatever is behind the row (going back from All entries). */
const NEVER = 100_000;

/**
 * Phone: a row that can be swiped to act on it. `right` is what a swipe to the right does,
 * `left` one to the left; the row then slides back, unless the action took it away. A swipe
 * is only a shortcut, so the same action must be in the row's menu or its sheet as well.
 *
 * The row slides over its action, so it is drawn on the ground colour here. Hairlines
 * between rows go outside.
 */
export function SwipeRow({ right, left, ground, children }: { right?: SwipeAction; left?: SwipeAction; /** What the row lies on, when that isn't the usual ground. */ ground?: string; children: React.ReactNode }) {
  const desktop = useIsDesktop();
  const row = useRef<SwipeableMethods>(null);
  if (desktop || (!right && !left)) return <>{children}</>;
  return (
    <Swipeable
      ref={row}
      friction={1}
      leftThreshold={COMMIT}
      rightThreshold={COMMIT}
      dragOffsetFromLeft={right ? START : NEVER}
      dragOffsetFromRight={left ? -START : -NEVER}
      overshootLeft={false}
      overshootRight={false}
      childrenContainerStyle={{ backgroundColor: ground ?? colors.ground }}
      renderLeftActions={right && ((_, x) => <Reveal action={right} way={1} x={x} />)}
      renderRightActions={left && ((_, x) => <Reveal action={left} way={-1} x={x} />)}
      onSwipeableWillOpen={(way) => {
        (way === SwipeDirection.RIGHT ? right : left)?.onCommit();
        row.current?.close();
      }}
    >
      {children}
    </Swipeable>
  );
}

/** What shows from under the row as it slides: the icon grows once letting go would do it. */
function Reveal({ action, way, x }: { action: SwipeAction; way: 1 | -1; x: SharedValue<number> }) {
  const danger = action.look === 'danger';
  const ink = danger ? colors.danger : colors.onHoney;
  const past = useDerivedValue(() => x.get() * way >= COMMIT);
  useAnimatedReaction(
    () => past.get(),
    (now, before) => {
      if (now && before === false) scheduleOnRN(haptics.commit);
    },
  );
  const shown = useAnimatedStyle(() => ({ opacity: x.get() * way > 0 ? 1 : 0 }));
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: withTiming(past.get() ? 1.15 : 1, { duration: 120 }) }] }));
  return (
    <Animated.View
      pointerEvents="none"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.reveal, way < 0 && styles.fromRight, { backgroundColor: danger ? colors.dangerSoft : colors.honey }, shown]}
    >
      <Animated.View style={grow}>
        <Feather name={action.icon} size={20} color={ink} />
      </Animated.View>
      <Text style={[styles.label, { color: ink }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {action.label}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  reveal: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18 },
  fromRight: { flexDirection: 'row-reverse' },
  label: { fontFamily: fonts.semibold, fontSize: 14.5 },
});
