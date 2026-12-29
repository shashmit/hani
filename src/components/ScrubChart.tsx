import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptics } from '@/lib/haptics';
import { toneOf } from '@/components/ui/Canopy';
import { fonts, themed } from '@/theme';

import type { ScrubPoint } from '@/lib/spendingSeries';

const H = 64;
const tick = haptics.scrub;

/**
 * Spending as a row of bars with a marker you can drag. Put a finger anywhere on it and
 * glide: the marker follows, and the line above reads out that day (or month) and what
 * was spent. Lives on the forest card, so it draws in cream and honey.
 */
export function ScrubChart({ compact, onHover, onPick, ...props }: ScrubProps & CompactProps & { /** Desktop: low bars that answer the pointer. */ compact?: boolean }) {
  return compact ? <CompactBars {...props} onHover={onHover} onPick={onPick} /> : <Scrubber {...props} />;
}

type ScrubProps = {
  points: ScrubPoint[];
  /** Index the marker starts on (today, usually). */
  start: number;
  money: (n: number) => string;
  /** Labels under the left edge, middle and right edge. */
  axis: [string, string, string];
};
type CompactProps = {
  /** The bar under the pointer, or null when it leaves. */
  onHover?: (p: ScrubPoint | null) => void;
  onPick?: (p: ScrubPoint) => void;
};

const BARS_H = 40;

/** Desktop: 40px bars and three labels. Pointing at a bar reports it; what it says is shown by the page. */
function CompactBars({ points, start, money, axis, onHover, onPick }: ScrubProps & CompactProps) {
  const [over, setOver] = useState<number | null>(null);
  const max = Math.max(...points.map((p) => p.value), 1);
  const total = points.reduce((sum, p) => sum + p.value, 0);
  const point = (i: number | null) => {
    setOver(i);
    onHover?.(i === null ? null : points[i]);
  };
  const label = `Spending over time, ${money(total)} in all`;
  return (
    <View role="img" aria-label={label} {...({ onMouseLeave: () => point(null) } as object)}>
      <View style={styles.compactBars}>
        {points.map((p, i) => (
          <View
            key={p.key}
            style={styles.compactSlot}
            {...({ onMouseEnter: () => point(i), onClick: () => p.value > 0 && onPick?.(p) } as object)}
          >
            <View
              style={[
                styles.compactBar,
                p.value > 0
                  ? [{ height: Math.max(4, (p.value / max) * BARS_H) }, styles.barFullQuiet, i === start && styles.compactNow, i === over && styles.compactOver]
                  : [styles.compactEmpty, i === over && styles.compactOver],
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.compactAxis}>
        {axis.map((text, i) => (
          <Text key={i} style={styles.compactText}>
            {text}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Scrubber({
  points,
  start,
  money,
  axis,
}: ScrubProps) {
  const n = points.length;
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(Math.min(Math.max(start, 0), n - 1));
  const slot = width > 0 ? width / n : 0;
  const max = Math.max(...points.map((p) => p.value), 1);

  // Marker centre in px. Follows the finger exactly, then settles on its bar.
  const x = useSharedValue(-1);
  const current = useSharedValue(index);
  const held = useSharedValue(0);

  const pick = (i: number) => {
    tick();
    setIndex(i);
  };

  const move = (px: number) => {
    'worklet';
    if (slot <= 0) return;
    const clamped = Math.min(Math.max(px, slot / 2), width - slot / 2);
    x.set(clamped);
    const i = Math.min(n - 1, Math.max(0, Math.floor(px / slot)));
    if (i !== current.get()) {
      current.set(i);
      scheduleOnRN(pick, i);
    }
  };

  const pan = usePanGesture({
    // Sideways wins quickly (before the panel's swipe-to-close); up and down still scrolls.
    activeOffsetX: [-4, 4],
    failOffsetY: [-14, 14],
    onBegin: (e) => {
      'worklet';
      held.set(withSpring(1, { damping: 16, stiffness: 300 }));
      move(e.x);
    },
    onUpdate: (e) => {
      'worklet';
      move(e.x);
    },
    onFinalize: () => {
      'worklet';
      held.set(withSpring(0, { damping: 16, stiffness: 300 }));
      if (slot > 0) x.set(withSpring((current.get() + 0.5) * slot, { damping: 18, stiffness: 260 }));
    },
  });

  const markerW = Math.max(slot, 14);
  const marker = useAnimatedStyle(() => {
    const centre = x.get() < 0 ? (current.get() + 0.5) * slot : x.get();
    return {
      opacity: slot > 0 ? 1 : 0,
      transform: [{ translateX: centre - markerW / 2 }, { scaleY: 1 + held.get() * 0.06 }],
    };
  });

  const p = points[index] ?? points[0];
  const step = (by: number) => {
    const i = Math.min(n - 1, Math.max(0, index + by));
    if (i === index) return;
    current.set(i);
    x.set(withSpring((i + 0.5) * slot, { damping: 18, stiffness: 260 }));
    pick(i);
  };

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Spending over time"
      accessibilityValue={{ text: `${p.label}: ${p.value > 0 ? money(p.value) : 'nothing spent'}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
    >
      <View style={styles.readout}>
        <Text style={styles.readLabel} numberOfLines={1}>
          {p.label}
        </Text>
        <Text style={styles.readValue} numberOfLines={1}>
          {p.value > 0 ? `${money(p.value)} · ${p.count} ${p.count === 1 ? 'entry' : 'entries'}` : 'Nothing spent'}
        </Text>
      </View>

      <GestureDetector gesture={pan}>
        <View style={styles.touch} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          <Animated.View style={[styles.marker, { width: markerW }, marker]} />
          <View style={styles.bars} pointerEvents="none">
            {points.map((pt, i) => {
              const on = i === index;
              const h = pt.value > 0 ? Math.max(6, (pt.value / max) * (H - 10)) : 3;
              return (
                <View key={pt.key} style={styles.slot}>
                  <View
                    style={[
                      styles.bar,
                      { height: h, width: Math.min(Math.max(slot * 0.5, 3), 14) },
                      pt.value > 0 ? styles.barFull : styles.barEmpty,
                      on && styles.barOn,
                    ]}
                  />
                </View>
              );
            })}
          </View>
        </View>
      </GestureDetector>

      <View style={styles.axis}>
        {axis.map((label, i) => (
          <Text key={i} style={styles.axisText}>
            {label}
          </Text>
        ))}
      </View>
    </View>
  );
}

const CREAM = '#FFF4DF';

const styles = themed((colors) => StyleSheet.create({
  readout: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 6 },
  readLabel: { fontFamily: fonts.semibold, fontSize: 13.5, color: CREAM },
  readValue: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 13, color: toneOf('money').soft },
  // Taller than the bars so it's an easy target for a thumb.
  touch: { height: H + 16, justifyContent: 'flex-end', paddingBottom: 6 },
  marker: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 10,
    backgroundColor: `${colors.honey}47`,
  },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: H },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  bar: { borderRadius: 4 },
  barFull: { backgroundColor: CREAM, opacity: 0.75 },
  barEmpty: { backgroundColor: CREAM, opacity: 0.28 },
  barOn: { backgroundColor: colors.honey, opacity: 1 },
  // Desktop, on a plain surface
  barFullQuiet: { backgroundColor: colors.forestInk, opacity: 0.55 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  // Desktop
  compactBars: { flexDirection: 'row', height: BARS_H },
  compactSlot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  compactBar: { width: '62%', maxWidth: 28, borderRadius: 3 },
  compactEmpty: { height: 2, borderRadius: 1, backgroundColor: colors.line },
  compactNow: { backgroundColor: colors.acorn, opacity: 1 },
  compactOver: { backgroundColor: colors.forestInk, opacity: 1 },
  compactAxis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  compactText: { fontFamily: fonts.medium, fontSize: 11.5, lineHeight: 14, color: colors.inkSoft },
  axisText: { fontFamily: fonts.medium, fontSize: 12, color: toneOf('money').soft },
}));
