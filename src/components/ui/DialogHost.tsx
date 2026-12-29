import { useEffect, useEffectEvent, useRef, useState, type ComponentRef } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';

import { Squirrel } from '@/components/mascot/Squirrel';
import { cycleTab } from '@/components/desktop/MenuHost';
import { Fade } from '@/components/desktop/Fade';
import { desk, deskType, R } from '@/components/desktop/frame';
import { useDialog, type AskButton, type AskDialog } from '@/lib/ask';
import { useIsDesktop } from '@/lib/useDesktop';
import { colors, fonts, themed } from '@/theme';

/** Renders dialogs opened with `ask()`. Mount once, above everything. */
export function DialogHost() {
  const desktop = useIsDesktop();
  const dialog = useDialog((s) => s.dialog);
  if (!desktop) return <PhoneDialog />;
  // Keyed by the dialog, so one asked from another starts afresh.
  return dialog ? <DeskDialog key={`${dialog.title}\n${dialog.message ?? ''}`} dialog={dialog} /> : null;
}

/**
 * Desktop: a small plain alert. Buttons sit at the bottom right (stacked when there are
 * more than two). Return presses the default one: the first ordinary button, or Cancel if
 * the only other one destroys something. Escape cancels; Tab stays inside.
 */
function DeskDialog({ dialog }: { dialog: AskDialog }) {
  const close = useDialog((s) => s.close);
  const card = useRef<ComponentRef<typeof View>>(null);
  const [from] = useState(() => document.activeElement as HTMLElement | null);
  const stacked = dialog.buttons.length > 2;
  // Side by side the answer is on the right, as on the Mac; stacked, Cancel is last.
  const buttons = [...dialog.buttons].sort((a, b) => (Number(a.style === 'cancel') - Number(b.style === 'cancel')) * (stacked ? 1 : -1));
  const main = buttons.find((b) => !b.style || b.style === 'default') ?? buttons.find((b) => b.style === 'cancel') ?? buttons[0];

  const choose = (b?: AskButton) => {
    close();
    if (from?.isConnected) from.focus({ preventScroll: true });
    b?.onPress?.();
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const box = card.current as unknown as HTMLElement | null;
    if (e.key === 'Tab') cycleTab(e, box);
    else if (e.key === 'Escape') choose();
    // Return on a button Tab has moved to presses that one.
    else if (e.key === 'Enter' && !(document.activeElement as HTMLElement | null)?.matches('[role="button"]')) choose(main);
    else return;
    e.stopPropagation();
    if (e.key !== 'Tab') e.preventDefault();
  });
  useEffect(() => {
    (card.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
    const listen = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listen, true);
    return () => window.removeEventListener('keydown', listen, true);
  }, []);

  return (
    <Fade style={[styles.backdrop, { backgroundColor: desk.dim }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => choose()} tabIndex={-1} accessibilityLabel="Close" />
      <View ref={card} style={styles.deskCard} role="alertdialog" aria-modal aria-label={dialog.title} tabIndex={-1}>
        <Text style={styles.deskTitle} numberOfLines={2}>
          {dialog.title}
        </Text>
        {dialog.message ? <Text style={styles.deskMessage}>{dialog.message}</Text> : null}
        <ScrollView style={styles.scroll} contentContainerStyle={[styles.deskButtons, stacked && styles.deskStack]}>
          {buttons.map((b, i) => {
            const isMain = b === main;
            const red = b.style === 'destructive';
            return (
              <Pressable
                key={`${b.text}-${i}`}
                onPress={() => choose(b)}
                accessibilityRole="button"
                style={({ hovered }: { hovered?: boolean }) => [
                  styles.deskButton,
                  hovered && { backgroundColor: colors.line },
                  red && { backgroundColor: colors.dangerSoft },
                  isMain && { backgroundColor: colors.ink },
                  hovered && (red || isMain) && styles.hovered,
                ]}
              >
                <Text style={[styles.deskButtonText, red && { color: colors.danger }, isMain && { color: colors.onInk }]} numberOfLines={1}>
                  {b.text}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Fade>
  );
}

function PhoneDialog() {
  const { dialog, close } = useDialog();

  const choose = (b: AskButton) => {
    close();
    b.onPress?.();
  };

  // Escape cancels. Listens in the capture phase so an open form behind it doesn't also close.
  useEffect(() => {
    if (!dialog || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dialog, close]);

  // Android back button cancels.
  useEffect(() => {
    if (!dialog || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [dialog, close]);

  if (!dialog) return null;

  // Cancel goes last, as a quiet button.
  const buttons = [...dialog.buttons].sort(
    (a, b) => Number(a.style === 'cancel') - Number(b.style === 'cancel'),
  );

  return (
    <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)} style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
      <Animated.View entering={ZoomIn.duration(180)} style={styles.card} role="alertdialog" aria-modal>
        <View style={styles.head}>
          <Squirrel size={40} acorn={false} still />
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={2}>
              {dialog.title}
            </Text>
            {dialog.message ? <Text style={styles.message}>{dialog.message}</Text> : null}
          </View>
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.buttons} bounces={false}>
          {buttons.map((b, i) => (
            <Pressable
              key={`${b.text}-${i}`}
              onPress={() => choose(b)}
              style={({ hovered }: { hovered?: boolean }) => [
                styles.button,
                b.style === 'destructive' && styles.destructive,
                b.style === 'cancel' && styles.cancel,
                hovered && styles.hovered,
              ]}
            >
              <Text
                style={[
                  styles.buttonText,
                  b.style === 'destructive' && { color: colors.danger },
                  b.style === 'cancel' && { color: colors.muted },
                ]}
              >
                {b.text}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </Animated.View>
    </Animated.View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(42, 29, 20, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  card: {
    width: 360,
    maxWidth: '90%',
    backgroundColor: colors.bg,
    borderRadius: 28,
    padding: 18,
    gap: 16,
    boxShadow: '0px 30px 60px -20px rgba(42, 29, 20, 0.6)',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontFamily: fonts.bold, letterSpacing: -0.6, fontSize: 18, color: colors.ink, lineHeight: 22 },
  message: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted, marginTop: 3 },
  scroll: { flexGrow: 0, maxHeight: 420 },
  buttons: { gap: 8 },
  button: {
    height: 46,
    borderRadius: 999,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  destructive: { backgroundColor: colors.dangerSoft },
  cancel: { backgroundColor: 'transparent' },
  hovered: { opacity: 0.8 },
  buttonText: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.ink },

  deskCard: {
    width: 340,
    maxHeight: '80%',
    padding: 18,
    borderRadius: R.dialog,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: desk.pop,
    boxShadow: '0 24px 60px -12px rgba(0,0,0,.36)',
  },
  deskTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, letterSpacing: -0.2, color: colors.ink },
  deskMessage: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 5 },
  deskButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingTop: 18 },
  deskStack: { flexDirection: 'column', gap: 6 },
  deskButton: { height: 30, minWidth: 72, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, borderRadius: 8, backgroundColor: colors.chip },
  deskButtonText: { ...deskType.rowStrong, fontSize: 13, color: colors.ink },
  }),
);
