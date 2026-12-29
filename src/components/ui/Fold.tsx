import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** How a fold moves; share it with anything that should turn in step (a chevron, say). */
export const FOLD = { duration: 240, easing: Easing.out(Easing.cubic) };

/**
 * Opens and shuts its contents by sliding their height, so everything below moves in one
 * smooth piece. Fully open it takes its natural height, so a folder inside can grow it.
 */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  // The contents stay on the page until they have finished sliding shut.
  const [shut, setShut] = useState(!open);
  if (open && shut) setShut(false);
  const height = useSharedValue(0);
  const amount = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    amount.set(
      withTiming(open ? 1 : 0, FOLD, (finished) => {
        'worklet';
        if (finished && !open) scheduleOnRN(setShut, true);
      }),
    );
  }, [open, amount]);
  const style = useAnimatedStyle(() => {
    const a = amount.get();
    return { height: a >= 1 ? 'auto' : height.get() * a, opacity: a };
  });
  if (shut && !open) return null;
  return (
    <Animated.View style={[{ overflow: 'hidden' }, style]}>
      <View onLayout={(e) => height.set(e.nativeEvent.layout.height)}>{children}</View>
    </Animated.View>
  );
}
