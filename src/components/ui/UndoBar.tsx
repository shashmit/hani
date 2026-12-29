import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSidePanelOptional } from '@/components/SidePanel';
import { haptics } from '@/lib/haptics';
import { carryStep, hideToast, toast, useToast } from '@/lib/undo';
import { useHome } from '@/store/home';
import { usePrefs } from '@/store/prefs';
import { fonts, themed, touch } from '@/theme';

const STAY_MS = 6000;
/** Room above the dock, and how far the dock sits from the bottom. */
const GAP = 8;
const EDGE = 16;

const RISE = FadeInDown.duration(180).withInitialValues({ opacity: 0, transform: [{ translateY: 12 }] });
const LEAVE = FadeOut.duration(140);

/**
 * Phone: "Deleted Groceries  Undo", above the dock. It shows what `undoable(…, { toast: true })`
 * and `toast()` say (lib/undo, shared with the desktop). Mounted once on home. Something done
 * in a sheet or a note shows here once that has closed, and its time only runs while it is seen.
 */
export function UndoBar({ dock }: { /** Height of the dock it floats over. */ dock: number }) {
  const insets = useSafeAreaInsets();
  const shown = useToast((s) => s.toast);
  const covered = useHome((s) => s.covered);
  const guided = usePrefs((s) => s.guided);
  const focused = useIsFocused();
  const inPanel = useSidePanelOptional()?.isOpen ?? false;
  const seen = focused && !covered && guided ? shown : null;
  const n = seen?.n;

  useEffect(() => {
    if (n === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let live = true;
    const wait = (ms: number) => {
      if (live) timer = setTimeout(hideToast, ms);
    };
    // Android lets people ask for more time to read messages like this one.
    if (Platform.OS === 'android') AccessibilityInfo.getRecommendedTimeoutMillis(STAY_MS).then(wait, () => wait(STAY_MS));
    else wait(STAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [n]);

  const press = (step: number, back: boolean) => {
    haptics.tap();
    const did = carryStep(step, back);
    if (did && did.ids.length === 0) toast(`${did.label}: can’t be ${back ? 'undone' : 'redone'}, it has changed since`);
  };

  return (
    <View
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
      style={[styles.host, { bottom: insets.bottom + EDGE + (inPanel ? 0 : dock + GAP) }]}
    >
      {seen && (
        <Animated.View key={seen.n} entering={RISE} exiting={LEAVE} style={[styles.bar, seen.step !== undefined && styles.withButton]}>
          <Text style={styles.text} numberOfLines={2}>
            {seen.text}
          </Text>
          {seen.step !== undefined && (
            <Pressable
              onPress={() => press(seen.step!, seen.button !== 'redo')}
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>{seen.button === 'redo' ? 'Redo' : 'Undo'}</Text>
            </Pressable>
          )}
        </Animated.View>
      )}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    host: { position: 'absolute', left: EDGE, right: EDGE, alignItems: 'center' },
    bar: {
      width: '100%',
      maxWidth: 480,
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingLeft: 18,
      paddingRight: 18,
      paddingVertical: 2,
      borderRadius: 18,
      borderCurve: 'continuous',
      backgroundColor: colors.backdrop,
      boxShadow: '0px 10px 24px -8px rgba(0,0,0,0.45)',
    },
    withButton: { paddingRight: 6 },
    text: { flex: 1, fontFamily: fonts.medium, fontSize: 14.5, lineHeight: 19, color: colors.cream },
    button: { minWidth: 64, minHeight: touch.min, paddingHorizontal: 12, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    buttonText: { fontFamily: fonts.bold, fontSize: 15, color: colors.honey },
    pressed: { opacity: 0.6 },
  }),
);
