import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeskIconButton, fieldBox } from '@/components/desktop/controls';
import { desk, deskType, IS_MAC, R } from '@/components/desktop/frame';
import { cycleTab } from '@/components/desktop/MenuHost';
import { PillButton } from '@/components/ui/PillButton';
import { useDialog } from '@/lib/ask';
import { useIsDesktop } from '@/lib/useDesktop';
import { colors, fonts, themed, touch } from '@/theme';

/**
 * Shared chrome for the form routes (add expense / add task / budget): a form sheet on
 * phones, a small centred card on desktop (Escape or a click outside closes it, and ⌘Return
 * saves when the form passes `onSave`).
 */
export function Sheet({
  title,
  kicker,
  children,
  footer,
  onSave,
  draft,
}: {
  title: string;
  /** Beside the title on the desktop. The phone leaves it out. */
  kicker: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  /** What the main button does, for ⌘Return on the desktop. */
  onSave?: () => void;
  /** The form's fields, from `useDraft`. When they were filled in from last time, "Clear" shows on the phone. */
  draft?: { restored: boolean; clear: () => void };
}) {
  const desktop = useIsDesktop();
  const insets = useSafeAreaInsets();

  const card = useRef<ComponentRef<typeof View>>(null);
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });
  // What had the keyboard gets it back when the form closes. Looked up before a field in here takes it.
  const [from] = useState(() => (desktop ? (document.activeElement as HTMLElement | null) : null));
  useEffect(() => {
    if (!desktop) return;
    const el = card.current as unknown as HTMLElement | null;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      // Unless the form has already sent it somewhere (back to the add line, say).
      const now = document.activeElement;
      if (from?.isConnected && (!now || now === document.body || el?.contains(now))) from.focus({ preventScroll: true });
    };
  }, [desktop, from]);

  // Only the form on top (the focused screen) answers Escape; an open dialog answers first.
  useFocusEffect(
    useCallback(() => {
      if (!desktop) return;
      const onKey = (e: KeyboardEvent) => {
        if (useDialog.getState().dialog) return;
        if (e.key === 'Tab') return cycleTab(e, card.current as unknown as HTMLElement);
        if (e.key === 'Enter' && (IS_MAC ? e.metaKey : e.ctrlKey)) {
          e.preventDefault();
          e.stopPropagation();
          return save.current?.();
        }
        if (e.key !== 'Escape') return;
        // A field being typed in puts its old value back first.
        if ((e.target as HTMLElement | null)?.dataset?.deskDraft !== undefined) return;
        e.stopPropagation();
        router.back();
      };
      window.addEventListener('keydown', onKey, true);
      return () => window.removeEventListener('keydown', onKey, true);
    }, [desktop]),
  );

  // Phones: the field you're typing in scrolls clear of the keyboard, and the footer
  // (the Save button) rides on top of the keyboard instead of hiding under it.
  // Android nudges the sheet up by some amount when the keyboard opens, so the footer
  // can't just be lifted by the keyboard's height. Instead: once the keyboard is up,
  // measure where the sheet's bottom edge really is and pad by exactly the part the
  // keyboard covers. Measured again a beat later, after the sheet has settled.
  //
  // That padding is the only room made for the keyboard. (KeyboardAwareScrollView adds a blank
  // stretch as tall as the keyboard on top of it, and the whole form could be scrolled away.)
  const box = useRef<ComponentRef<typeof View>>(null);
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrolled = useRef(0);
  const [typing, setTyping] = useState(false);
  const pad = useSharedValue(0);
  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = [];
    const clear = () => {
      timers.forEach(clearTimeout);
      timers = [];
    };
    // Brings the field with the cursor into what is left of the form, if it is out of it.
    const reveal = () => {
      const field = TextInput.State.currentlyFocusedInput();
      const view = page.current?.getNativeScrollRef();
      if (!field || !view) return;
      view.measureInWindow((_x, top, _w, height) =>
        field.measureInWindow((_fx, y, _fw, h) => {
          const under = y + h + 12 - (top + height);
          const above = top + 8 - y;
          if (under > 0) page.current?.scrollTo({ y: scrolled.current + Math.min(under, y - top), animated: true });
          else if (above > 0) page.current?.scrollTo({ y: Math.max(0, scrolled.current - above), animated: true });
        }),
      );
    };
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      setTyping(true);
      const keyboardTop = e.endCoordinates.screenY;
      const measure = () =>
        box.current?.measureInWindow((_x, y, _w, h) => {
          pad.set(withTiming(Math.max(0, y + h - keyboardTop), { duration: 140 }));
        });
      clear();
      measure();
      timers = [setTimeout(measure, 120), setTimeout(measure, 350), setTimeout(reveal, 520)];
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      clear();
      setTyping(false);
      pad.set(withTiming(0, { duration: 140 }));
    });
    return () => {
      clear();
      show.remove();
      hide.remove();
    };
  }, [pad]);
  const padStyle = useAnimatedStyle(() => ({ paddingBottom: pad.get() }));

  const header = (
    <View style={styles.header}>
      <Text style={styles.title} accessibilityRole="header" numberOfLines={2}>
        {title}
      </Text>
      {draft?.restored && (
        <Pressable
          onPress={draft.clear}
          style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Clear what was kept from last time"
        >
          <Text style={styles.clearText}>Clear</Text>
        </Pressable>
      )}
      <Pressable
        onPress={() => router.back()}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Close"
      >
        <Feather name="x" size={20} color={colors.ink} />
      </Pressable>
    </View>
  );

  if (!desktop) {
    return (
      <Animated.View ref={box} style={[{ flex: 1 }, padStyle]}>
        {header}
        <ScrollView
          ref={page}
          style={styles.body}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          onScroll={(e) => {
            scrolled.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={false}
        >
          {children}
        </ScrollView>
        <View
          // The sheet runs behind Android's navigation bar, so the button is lifted clear of it.
          style={[styles.footer, { paddingBottom: Math.max(28, insets.bottom + 14) }, typing && styles.footerTyping]}>
          {footer}
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View entering={FadeIn.duration(90)} style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => router.back()} tabIndex={-1} accessibilityLabel="Close" />
      <View ref={card} style={styles.card} role="dialog" aria-modal aria-label={title} tabIndex={-1} {...({ dataSet: { deskSheet: '' } } as object)}>
        <View style={styles.deskHead}>
          <Text style={styles.deskTitle} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.deskKicker} numberOfLines={1}>
            {kicker}
          </Text>
          <DeskIconButton icon="x" label="Close" keys="Esc" onPress={() => router.back()} />
        </View>
        <ScrollView style={styles.deskBody} contentContainerStyle={styles.deskContent} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
        <View style={styles.deskFooter}>{footer}</View>
      </View>
    </Animated.View>
  );
}

/**
 * A label over a control. `quiet`: on the phone the label is left out, because what is in the
 * control already says it; give the control an accessibilityLabel then.
 */
export function Field({ label, quiet, children }: { label: string; quiet?: boolean; children: React.ReactNode }) {
  const desktop = useIsDesktop();
  return (
    <View style={[styles.field, desktop && styles.fieldDesk]}>
      {(desktop || !quiet) && <Text style={[styles.fieldLabel, desktop && styles.fieldLabelDesk]}>{label}</Text>}
      {children}
    </View>
  );
}

export function Chip({
  label,
  selected,
  color,
  action,
  onPress,
}: {
  label: string;
  selected: boolean;
  color?: string;
  /** Does something ("+ New place") rather than being one of the choices. */
  action?: boolean;
  onPress: () => void;
}) {
  const desktop = useIsDesktop();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, desktop && styles.chipDesk, selected && { backgroundColor: colors.forest }]}
      {...(!desktop && {
        hitSlop: CHIP_SLOP,
        accessibilityRole: action ? ('button' as const) : ('radio' as const),
        accessibilityState: action ? undefined : { checked: selected },
      })}
    >
      {color && <View style={[styles.chipDot, { backgroundColor: color }]} />}
      <Text style={[styles.chipText, desktop && styles.chipTextDesk, selected && { color: colors.cream }]}>{label}</Text>
    </Pressable>
  );
}

/** With the chip's 40 this makes 48 to press; rows of chips are 8 apart, so two never overlap. */
const CHIP_SLOP = { top: 4, bottom: 4 };

/** What an edit form shows when its item has gone while it was open (deleted by sync, say). `what`: "expense". */
export function GoneSheet({ what }: { what: string }) {
  return (
    <Sheet kicker="" title={`This ${what} is gone`} footer={<PillButton label="Close" onPress={() => router.back()} />}>
      <Text style={styles.gone}>It was deleted, here or on another device.</Text>
    </Sheet>
  );
}

/** Colour of a placeholder in a form: readable on the phone, as it was on the desktop. */
export const usePlaceholder = () => (useIsDesktop() ? colors.faint : colors.muted);

export const sheetStyles = themed((colors) =>
  StyleSheet.create({
  input: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    paddingHorizontal: 18,
    height: 56,
    fontFamily: fonts.semibold,
    fontSize: 17,
    color: colors.ink,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  }),
);

/** The look of a text field in a form: 52 high and round on the phone, a 32 high box on the desktop. */
export function useSheetInput() {
  return useIsDesktop() ? styles.inputDesk : styles.inputPhone;
}

const styles = themed((colors) =>
  StyleSheet.create({
  body: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20, gap: 18 },
  // Pinned above the form, so the way out is always in the same spot.
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 20, paddingRight: 12, paddingTop: 16, paddingBottom: 4 },
  title: { flex: 1, fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.8, color: colors.ink },
  close: { width: touch.min, height: touch.min, borderRadius: touch.min / 2, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  clear: { minHeight: touch.min, paddingHorizontal: 14, justifyContent: 'center' },
  clearText: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.inkSoft },
  pressed: { opacity: 0.55 },
  gone: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.inkSoft },
  inputPhone: {
    minHeight: touch.field,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: colors.surface,
    fontFamily: fonts.semibold,
    fontSize: 17,
    color: colors.ink,
  },
  field: { gap: 10 },
  fieldLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 4,
    minHeight: touch.chip,
  },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.ink },
  footer: { paddingHorizontal: 20, paddingBottom: 28, paddingTop: 8 },
  footerTyping: { paddingBottom: 10 },

  // Desktop: a small card in the middle of the window.
  backdrop: {
    flex: 1,
    backgroundColor: desk.dim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: 440,
    maxWidth: '100%',
    maxHeight: '100%',
    backgroundColor: colors.bg,
    borderRadius: R.dialog,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    boxShadow: '0 24px 60px -12px rgba(0,0,0,.36)',
  },
  deskHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 20, paddingRight: 12, paddingTop: 14 },
  deskTitle: { ...deskType.title, color: colors.ink },
  deskKicker: { ...deskType.meta, flex: 1, color: colors.inkSoft, paddingTop: 2 },
  deskBody: { flexShrink: 1, flexGrow: 0 },
  deskContent: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 20, gap: 16 },
  deskFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  fieldDesk: { gap: 6 },
  fieldLabelDesk: { ...deskType.head, color: colors.inkSoft },
  chipDesk: { height: 28, minHeight: 0, paddingVertical: 0, borderRadius: R.control, paddingHorizontal: 10 },
  chipTextDesk: { fontSize: 13 },
  inputDesk: { ...fieldBox(false), ...deskType.row, height: 32, borderRadius: R.control, paddingHorizontal: 9, color: colors.ink },
  }),
);
