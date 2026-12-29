import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { PillButton } from '@/components/ui/PillButton';
import type { Assist } from '@/lib/assist/useAssist';
import { haptics } from '@/lib/haptics';
import { colors, fonts, themed, touch } from '@/theme';

/** Phone: the round microphone beside a task's title. Not there at all on a phone that can't. */
export function MicButton({ assist }: { assist: Assist }) {
  if (!assist.can.voice) return null;
  return (
    <Pressable
      onPress={() => {
        haptics.tap();
        void assist.voice();
      }}
      disabled={!assist.free}
      style={({ pressed }) => [styles.button, (pressed || !assist.free) && styles.dim]}
      accessibilityRole="button"
      accessibilityLabel="Say it"
      accessibilityHint="Fills in the form from what you say"
    >
      <Feather name="mic" size={21} color={colors.forestInk} />
    </Pressable>
  );
}

/** Over the form it filled in: what was heard, or the photo to compare with (tap to see it whole). */
export function FilledFrom({ assist, onUndo }: { assist: Assist; /** Empties what was filled in. */ onUndo?: () => void }) {
  const { step } = assist;
  const [open, setOpen] = useState(false);
  if (step.is !== 'filled') return null;
  return (
    <View style={[styles.box, !!step.photo && styles.boxPhoto]}>
      <View style={styles.line}>
        {step.photo && (
          <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="See the photo">
            <Image source={{ uri: step.photo }} style={styles.thumb} />
          </Pressable>
        )}
        <Text style={[styles.text, styles.words]} accessibilityLiveRegion="polite">
          {step.note}
        </Text>
        {onUndo && (
          <PillButton
            size="sm"
            variant="ghost"
            label="Undo"
            onPress={() => {
              assist.reset();
              onUndo();
            }}
          />
        )}
      </View>
      {open && step.photo && (
        <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
          <Pressable style={styles.viewer} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close the photo">
            <Image source={{ uri: step.photo }} style={styles.whole} resizeMode="contain" />
          </Pressable>
        </Modal>
      )}
    </View>
  );
}

/** Tasks: what is going on, over the form: listening, working it out, or what it was filled in from. */
export function AssistCard({ assist, example, onUndo, on }: { assist: Assist; /** Something to say. */ example: string; /** Empties what was filled in. */ onUndo?: () => void; /** The colours of the page it is on, when that is not a form. */ on?: Ground }) {
  const { step } = assist;
  const main = on ? 'dark' : 'honey';
  switch (step.is) {
    case 'idle':
      return null;
    case 'offer':
      return (
        <Box
          on={on}
          text="This needs a one-time download from Google, which can be large, so Wi-Fi is best. After that it works offline."
          actions={
            <>
              <PillButton size="sm" variant={main} label="Download" onPress={() => assist.download(step.way)} />
              <PillButton size="sm" variant="ghost" label="Not now" onPress={assist.reset} />
            </>
          }
        />
      );
    case 'download':
      return <Box on={on} busy text={step.share === null ? 'Downloading Google’s model' : `Downloading Google’s model, ${Math.round(step.share * 100)}%`} />;
    case 'listen':
      return (
        <Box
          on={on}
          icon="mic"
          text={step.heard || 'Listening'}
          sub={step.heard ? undefined : `Say “${example}”`}
          actions={
            <>
              <PillButton size="sm" variant={main} label="Done" onPress={assist.enough} disabled={!step.heard} />
              <PillButton size="sm" variant="ghost" label="Cancel" onPress={assist.reset} />
            </>
          }
        />
      );
    case 'read':
      return (
        <Box
          on={on}
          busy
          text="Working it out"
          actions={<PillButton size="sm" variant="ghost" label="Cancel" onPress={assist.reset} />}
        />
      );
    case 'filled':
      return <FilledFrom assist={assist} onUndo={onUndo} />;
    case 'failed':
      return <Box on={on} text={step.why} beside={<PillButton size="sm" variant="ghost" label="OK" onPress={assist.reset} />} />;
  }
}

type Ground = { wash: string; ink: string };

function Box({ on, text, sub, icon, busy, beside, actions }: { on?: Ground; text: string; sub?: string; icon?: 'mic'; busy?: boolean; /** One button, on the same line. */ beside?: React.ReactNode; actions?: React.ReactNode }) {
  const ink = on?.ink ?? colors.forestInk;
  const words = on && { color: on.ink };
  return (
    <View style={[styles.box, on && { backgroundColor: on.wash }]}>
      <View style={styles.line}>
        {busy && <ActivityIndicator size="small" color={ink} />}
        {icon && <Feather name={icon} size={18} color={ink} />}
        <View style={styles.words} accessibilityLiveRegion="polite">
          <Text style={[styles.text, words]}>{text}</Text>
          {!!sub && <Text style={[styles.sub, words]}>{sub}</Text>}
        </View>
        {beside}
      </View>
      {actions && <View style={styles.actions}>{actions}</View>}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    button: { width: touch.min, height: touch.min, borderRadius: touch.min / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sageSoft },
    dim: { opacity: 0.5 },
    box: { gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18, borderCurve: 'continuous', backgroundColor: colors.sageSoft },
    line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    boxPhoto: { paddingLeft: 8, paddingVertical: 8, borderRadius: 22 },
    thumb: { width: 60, height: 60, borderRadius: 16, backgroundColor: colors.chip },
    viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' },
    whole: { flex: 1 },
    words: { flex: 1, minWidth: 0, gap: 2 },
    text: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.ink },
    sub: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.inkSoft },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  }),
);
