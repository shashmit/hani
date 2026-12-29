import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, withTiming } from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';

import { Acorn } from '@/components/acorns/Acorn';
import { AcornHeap } from '@/components/acorns/AcornHeap';
import { Squirrel } from '@/components/mascot/Squirrel';
import { useBigText } from '@/lib/useBigText';
import { fonts, themed } from '@/theme';

import { branchPath, hanging, leaves } from './branch';
import { grove } from './grove';
import { dayName } from './taskLines';

/**
 * Phone: how the day stands. Every open task hangs from the oak as an acorn; tick it and it
 * drops, and lies with the others beside Hazel.
 */
export function OakScene({ day, today, total, left }: { day: string; today: string; total: number; left: number }) {
  const big = useBigText();
  const { width } = useWindowDimensions();
  const g = grove();
  const done = total - left;
  const name = dayName(day, today);
  const say = total === 0 ? (day < today ? 'Nothing was planned' : 'A clear day') : left === 0 ? 'All done!' : `${left} to go`;

  return (
    <View style={styles.root}>
      {!big && (
        <View style={styles.branch} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
          <Svg width={width} height={BRANCH}>
            {leaves(width).map((l) => (
              <G key={l.turn} transform={`translate(${l.x} ${l.y}) rotate(${l.turn})`}>
                <Path d="M0 0 C 5 -9 15 -9 21 0 C 15 7 5 7 0 0 Z" fill={g.leaf} />
              </G>
            ))}
            <Path d={branchPath(width)} fill={g.bark} />
          </Svg>
          {hanging(left, width).map((a, i) => (
            <Animated.View key={i} entering={FadeIn.duration(200)} exiting={drop} style={[styles.hang, { left: a.x - ACORN / 2, top: a.y }]}>
              <View style={[styles.stem, { height: a.stem }]} />
              <Acorn day size={ACORN} />
            </Animated.View>
          ))}
        </View>
      )}
      {!big && (
        <Svg style={styles.hill} width="100%" height={HILL} viewBox="0 0 100 10" preserveAspectRatio="none">
          <Path d="M0 7.5 C 20 6.5 38 1.5 66 0.6 C 82 0.2 93 2 100 4 L 100 10 L 0 10 Z" fill={g.hill} />
        </Svg>
      )}
      <View style={[styles.standing, big && styles.standingBig]}>
        <View style={styles.words}>
          <Text style={[styles.say, (total === 0 || left === 0) && styles.sayLong]} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
            {say}
          </Text>
          <Text style={styles.line}>{total === 0 ? name : `${name}, ${done} of ${total} done`}</Text>
        </View>
        {!big && (
          <View style={styles.stash}>
            <AcornHeap count={Math.min(done, HEAP)} />
            <Squirrel size={HAZEL} hopSignal={done} acorn={done > 0} />
          </View>
        )}
      </View>
    </View>
  );
}

/** Off its stem and down to the ground. */
const drop = () => {
  'worklet';
  return {
    initialValues: { opacity: 1, transform: [{ translateY: 0 }] },
    animations: {
      opacity: withTiming(0, { duration: 380, easing: Easing.in(Easing.exp) }),
      transform: [{ translateY: withTiming(110, { duration: 380, easing: Easing.in(Easing.quad) }) }],
    },
  };
};

const ACORN = 23;
const BRANCH = 58;
const HILL = 52;
const HAZEL = 92;
/** As many as fit between the words and Hazel. */
const HEAP = 4;

const styles = themed(() => {
  const g = grove();
  return StyleSheet.create({
    root: { backgroundColor: g.sky },
    branch: { height: BRANCH, zIndex: 1 },
    hang: { position: 'absolute', width: ACORN, alignItems: 'center' },
    stem: { width: 2, backgroundColor: g.bark },
    hill: { position: 'absolute', left: 0, right: 0, bottom: -1 },
    standing: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingLeft: 20, paddingRight: 14, paddingTop: 20, paddingBottom: 14 },
    standingBig: { paddingTop: 12 },
    words: { flex: 1, minWidth: 0 },
    say: { fontFamily: fonts.display, fontSize: 42, lineHeight: 48, letterSpacing: -0.5, color: g.ink },
    sayLong: { fontSize: 32, lineHeight: 38 },
    line: { fontFamily: fonts.semibold, fontSize: 15.5, lineHeight: 21, color: g.ink },
    stash: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  });
});
