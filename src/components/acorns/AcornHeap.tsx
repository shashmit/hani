import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';

import { Acorn } from './Acorn';
import { heapRows } from './heap';

const SIZE = 29;
const ACROSS = 25;
const UP = 19;

/** Acorns in a heap on the ground. They drop in once, when it first shows, and hop out as they are spent. */
export function AcornHeap({ count }: { count: number }) {
  const rows = heapRows(count);
  const width = (rows[0] ?? 0) * ACROSS + (SIZE - ACROSS);
  let n = 0;
  return (
    <View style={{ width, height: rows.length ? (rows.length - 1) * UP + SIZE * 1.14 : 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {rows.map((across, up) =>
        Array.from({ length: across }, (_, i) => {
          const at = n++;
          // Never quite in line, but always the same way.
          const lean = ((at * 47) % 44) - 22;
          return (
            <Animated.View
              key={`${up}-${i}`}
              entering={FadeInUp.delay(80 + at * 22)
                .springify()
                .damping(13)}
              exiting={FadeOutUp.duration(220)}
              style={[styles.acorn, { left: (width - (across - 1) * ACROSS - SIZE) / 2 + i * ACROSS, bottom: up * UP + ((at * 31) % 5) - 2 }]}
            >
              <Acorn day size={SIZE} style={{ transform: [{ rotate: `${lean}deg` }] }} />
            </Animated.View>
          );
        }),
      )}
    </View>
  );
}

const styles = StyleSheet.create({ acorn: { position: 'absolute' } });
