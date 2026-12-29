import { Feather } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Animated, {
  cancelAnimation, FadeIn, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';

import { HazelFace } from '@/components/mascot/HazelFace';
import { toneOf, type Tone, type ToneName } from '@/components/ui/Canopy';
import { useBlockActive } from '@/lib/blockSpace';
import { haptics } from '@/lib/haptics';
import { openPage } from '@/lib/openPage';
import type { BandScroll } from '@/lib/useBandScroll';
import type { BlockSearch } from '@/lib/useBlockSearch';
import { colors, fonts, themed, touch, type } from '@/theme';

export type HeaderAction = {
  icon: React.ComponentProps<typeof Feather>['name'];
  label: string;
  onPress: () => void;
  /** Lit while the thing it opens is showing (search). */
  on?: boolean;
};

/** What the bar says once the page has scrolled: "Money  15,772 left", "Today  2 left". */
export type HeaderSummary = { name: string; figure: string };

/**
 * The pinned top of every block on the phone, in the block's own colour and running behind
 * the status bar: a bar of one height with the block's name and its few tools gathered
 * into a single pill. Settings is always the last tool, so it can be reached from whichever
 * block you are on. Adding lives in the dock, not here. The rest of the block's band
 * (`Canopy`) scrolls away underneath; the name then gives way to `summary`, and tapping it
 * goes back to the top. With no band under it, `rounded` curves the bar off.
 */
export function BlockHeader({
  tone: toneName,
  title,
  actions = [],
  search,
  scroll,
  summary,
  rounded = false,
  children,
}: {
  tone: ToneName;
  title: string;
  actions?: HeaderAction[];
  /** From `useBlockSearch`: a magnifier in front of the other tools, and the field it opens. */
  search?: BlockSearch & { label: string; placeholder: string };
  /** From `useBandScroll`. */
  scroll?: BandScroll;
  summary?: HeaderSummary;
  rounded?: boolean;
  /** Stays pinned with the title (the search field of Notes). */
  children?: React.ReactNode;
}) {
  const tone = toneOf(toneName);
  const insets = useSafeAreaInsets();
  const looking = search?.open ?? false;
  const tools: HeaderAction[] = search
    ? [{ icon: 'search', label: search.label, on: looking, onPress: looking ? search.close : search.show }, ...actions]
    : actions;
  return (
    <View style={[styles.bar, (rounded || looking) && styles.rounded, { backgroundColor: tone.bg, paddingTop: insets.top }]}>
      <View style={styles.root}>
        <Words tone={tone} title={title} scroll={scroll} summary={summary} />
        <View style={[styles.tools, { backgroundColor: tone.wash }]}>
          {tools.map((a) => (
            <Pressable
              key={a.label}
              onPress={a.onPress}
              hitSlop={TOOL_SLOP}
              style={({ pressed }) => [styles.tool, a.on && { backgroundColor: tone.wash }, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              accessibilityState={a.on === undefined ? undefined : { selected: a.on }}
            >
              <Feather name={a.icon} size={19} color={tone.ink} />
            </Pressable>
          ))}
          <HaniSettingsButton tone={tone} />
        </View>
      </View>
      {looking && (
        <Animated.View entering={FadeIn.duration(160)} style={styles.search}>
          <Feather name="search" size={16} color={colors.muted} />
          <TextInput
            autoFocus
            value={search!.query}
            onChangeText={search!.setQuery}
            placeholder={search!.placeholder}
            placeholderTextColor={colors.muted}
            accessibilityLabel={search!.placeholder}
            style={styles.searchInput}
            returnKeyType="search"
            autoCapitalize="none"
          />
          <Pressable onPress={search!.close} style={styles.searchClose} accessibilityRole="button" accessibilityLabel="Close search">
            <Feather name="x" size={17} color={colors.ink} />
          </Pressable>
        </Animated.View>
      )}
      {children}
    </View>
  );
}

/** The name, and the summary that takes its place. One heading for a screen reader, whichever shows. */
function Words({ tone, title, scroll, summary }: { tone: Tone; title: string; scroll?: BandScroll; summary?: HeaderSummary }) {
  const still = useSharedValue(0);
  const y = scroll?.y ?? still;
  const gone = scroll?.gone ?? 0;
  const swaps = !!scroll && !!summary;
  const titleStyle = useAnimatedStyle(() => ({ opacity: swaps ? interpolate(y.get(), [gone - FADE, gone], [1, 0], 'clamp') : 1 }));
  const summaryStyle = useAnimatedStyle(() => ({ opacity: swaps ? interpolate(y.get(), [gone, gone + FADE], [0, 1], 'clamp') : 0 }));
  return (
    <Pressable
      style={styles.words}
      disabled={!scroll}
      onPress={scroll?.toTop}
      accessible
      accessibilityRole="header"
      accessibilityLabel={title}
      accessibilityHint={scroll ? 'Goes back to the top' : undefined}
    >
      <Animated.View style={titleStyle}>
        <Text style={[styles.title, { color: tone.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.3}>
          {title}
        </Text>
      </Animated.View>
      {summary && (
        <Animated.View style={[styles.summary, summaryStyle]} pointerEvents="none">
          <Text style={[styles.summaryName, { color: tone.ink }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {summary.name}
          </Text>
          <Text style={[styles.summaryFigure, { color: tone.soft }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {summary.figure}
          </Text>
        </Animated.View>
      )}
    </Pressable>
  );
}

function HaniSettingsButton({ tone }: { tone: Tone }) {
  const active = useBlockActive();
  const reducedMotion = useReducedMotion();
  const gear = useSharedValue(0);

  useFocusEffect(useCallback(() => {
    if (!active || reducedMotion) return;
    gear.set(withRepeat(withSequence(
      withDelay(2800, withTiming(1, { duration: 230 })),
      withDelay(1700, withTiming(0, { duration: 230 })),
      withDelay(8000, withTiming(0, { duration: 0 })),
    ), -1));
    return () => {
      cancelAnimation(gear);
      gear.set(0);
    };
  }, [active, reducedMotion, gear]));

  const faceStyle = useAnimatedStyle(() => ({ opacity: 1 - gear.get() }));
  const gearStyle = useAnimatedStyle(() => ({
    opacity: gear.get(),
    transform: [{ rotate: `${(gear.get() - 1) * 40}deg` }],
  }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Hani settings"
      accessibilityHint="Opens Settings. Hold to replay the welcome tour."
      onPress={() => openPage('/settings')}
      onLongPress={() => {
        haptics.hold();
        openPage('/onboarding');
      }}
      hitSlop={TOOL_SLOP}
      style={({ pressed }) => [styles.brandButton, pressed && styles.pressed]}
    >
      <View style={styles.icon} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Animated.View style={faceStyle}><HazelFace size={28} /></Animated.View>
        <Animated.View style={reducedMotion ? [styles.smallGear, { backgroundColor: tone.bg }] : [styles.gear, gearStyle]}>
          <Feather name="settings" size={reducedMotion ? 12 : 20} color={tone.ink} />
        </Animated.View>
      </View>
      <Text style={[styles.wordmark, { color: tone.ink }]}>hani</Text>
    </Pressable>
  );
}

/** The scroll over which the name fades out, and then the summary in. */
const FADE = 18;
/** The pill's own edge belongs to its buttons too: 48 or more to press. */
const TOOL_SLOP = { top: 3, bottom: 3 };

const styles = themed((colors) => StyleSheet.create({
    bar: { paddingHorizontal: 20 },
    rounded: { borderBottomLeftRadius: 34, borderBottomRightRadius: 34, borderCurve: 'continuous', paddingBottom: 12 },
    // One height, whatever is on it. The words in it stop growing in time (maxFontSizeMultiplier).
    root: { flexDirection: 'row', alignItems: 'center', gap: 12, height: touch.bar },
    words: { flex: 1, minWidth: 0, height: touch.bar, justifyContent: 'center' },
    title: type.screen,
    summary: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
    summaryName: type.section,
    summaryFigure: { ...type.chip, ...type.numeric },
    tools: { flexDirection: 'row', alignItems: 'center', padding: 3, borderRadius: 25 },
    tool: { width: 48, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    search: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      height: 48,
      marginTop: 4,
      paddingLeft: 18,
      borderRadius: 24,
      backgroundColor: colors.surface,
    },
    searchInput: { flex: 1, height: '100%', fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
    searchClose: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    brandButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 3, paddingLeft: 4, paddingRight: 10, borderRadius: 22 },
    icon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
    gear: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
    smallGear: { position: 'absolute', bottom: -1, right: -2, padding: 1, borderRadius: 7 },
    wordmark: { fontFamily: fonts.display, fontSize: 17 },
    pressed: { opacity: 0.55 },
}));
