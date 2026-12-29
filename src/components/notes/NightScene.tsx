import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { Squirrel } from '@/components/mascot/Squirrel';
import { relativeDay } from '@/lib/format';
import { useBigText } from '@/lib/useBigText';
import type { Note } from '@/store/notes';
import { colors, fonts, themed } from '@/theme';

import { night } from './night';
import { MOST_STARS, starsAt } from './stars';

/** "today", "yesterday", "Dec 20": without the time. */
const day = (at: number) => relativeDay(at).replace(/^(Today|Yesterday).*/, (_, w: string) => w.toLowerCase());

/** Phone: every note is a star over Hazel's hill, and the pinned ones are the golden ones. */
export function NightScene({ newest }: { newest: Note[] }) {
  const big = useBigText();
  const { width } = useWindowDimensions();
  const count = newest.length;
  const pinned = Math.min(newest.filter((n) => n.pinned).length, MOST_STARS);
  return (
    <View style={styles.root}>
      {!big && (
        <>
          <View style={styles.stars} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {starsAt(count).map((s, i) => {
              const gold = i < pinned;
              const size = gold ? 24 : [9, 12, 16][s.size];
              return (
                <Animated.View
                  key={i}
                  entering={ZoomIn.delay(Math.min(i, 20) * 25).duration(260)}
                  style={[styles.star, { left: 14 + s.x * (width - MOON - 48), top: s.y * (SKY - 20) }]}
                >
                  <Svg width={size} height={size} viewBox="0 0 20 20">
                    <Path d="M10 0 C 10.8 6.4 13.6 9.2 20 10 C 13.6 10.8 10.8 13.6 10 20 C 9.2 13.6 6.4 10.8 0 10 C 6.4 9.2 9.2 6.4 10 0 Z" fill={gold ? colors.honey : colors.cream} opacity={gold ? 1 : 0.8} />
                  </Svg>
                </Animated.View>
              );
            })}
            <Svg style={styles.moon} width={MOON} height={MOON} viewBox="0 0 40 40">
              <Path d="M24 3 A 17.5 17.5 0 1 0 37 25 A 14.5 14.5 0 0 1 24 3 Z" fill={colors.cream} />
            </Svg>
          </View>
          <Svg style={styles.hill} width="100%" height={HILL} viewBox="0 0 100 10" preserveAspectRatio="none">
            <Path d="M0 3 C 16 1 34 3.5 52 5 C 70 6 84 1.5 100 1 L 100 10 L 0 10 Z" fill={night().hill} />
          </Svg>
        </>
      )}
      <View style={[styles.standing, big && styles.standingBig]}>
        <View style={styles.words}>
          <Text style={[styles.say, count === 0 && styles.sayLong]} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
            {count === 0 ? 'A quiet night' : `${count} ${count === 1 ? 'note' : 'notes'}`}
          </Text>
          <Text style={styles.line}>{count === 0 ? 'Every note you keep lights a star' : `Last written ${day(newest[0].updatedAt)}`}</Text>
        </View>
        {!big && <Squirrel size={92} hopSignal={count} acorn={false} />}
      </View>
    </View>
  );
}

const SKY = 86;
const MOON = 40;
const HILL = 56;

const styles = themed(() => {
  const n = night();
  return StyleSheet.create({
    root: { backgroundColor: n.sky },
    stars: { height: SKY },
    star: { position: 'absolute' },
    moon: { position: 'absolute', right: 24, top: 8 },
    hill: { position: 'absolute', left: 0, right: 0, bottom: -1 },
    standing: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingLeft: 20, paddingRight: 14, paddingBottom: 14 },
    standingBig: { paddingTop: 12 },
    words: { flex: 1, minWidth: 0 },
    say: { fontFamily: fonts.display, fontSize: 42, lineHeight: 48, letterSpacing: -0.5, color: n.ink },
    sayLong: { fontSize: 32, lineHeight: 38 },
    line: { fontFamily: fonts.semibold, fontSize: 15.5, lineHeight: 21, color: n.ink },
  });
});
