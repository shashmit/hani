import { Feather } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { PillButton } from '@/components/ui/PillButton';
import { ProgressBar } from '@/components/ui/ProgressBar';
import type { Assist } from '@/lib/assist/useAssist';
import { colors, fonts, themed, type } from '@/theme';

/** Whether the capture has the sheet to itself, in place of the form. */
export const onStage = ({ step }: Assist) => step.is !== 'idle' && step.is !== 'filled';

export type StageWords = { /** Things to say. */ examples: string[]; about?: string; photo: string; voice: string; alt: string };
const MONEY: StageWords = {
  examples: ['“450 for lunch yesterday”', '“Remind me to call the bank tomorrow”'],
  photo: 'Reading your bill',
  voice: 'Filling it in',
  alt: 'Your photo of the bill',
};

/** Phone: what is being heard or read, large, where the form will be. */
export function CaptureStage({ assist, words = MONEY }: { assist: Assist; words?: StageWords }) {
  const { step } = assist;
  switch (step.is) {
    case 'listen':
      return (
        <View style={styles.stage}>
          {step.photo && <Image source={{ uri: step.photo }} style={styles.about} resizeMode="cover" accessibilityLabel={words.alt} />}
          <Listening />
          {step.heard ? (
            <Text style={styles.heard} accessibilityLiveRegion="polite">
              {step.heard}
            </Text>
          ) : (
            <View style={styles.examples}>
              <Text style={styles.title}>Listening</Text>
              {(step.photo && words.about ? [words.about] : words.examples).map((e) => (
                <Text key={e} style={styles.example}>
                  {e}
                </Text>
              ))}
            </View>
          )}
        </View>
      );
    case 'read':
      return (
        <View style={styles.stage}>
          {step.photo && <Scanning uri={step.photo} alt={words.alt} />}
          {!!step.heard && <Text style={styles.heard}>{step.heard}</Text>}
          <Text style={styles.example} accessibilityLiveRegion="polite">
            {step.photo ? words.photo : words.voice}
          </Text>
        </View>
      );
    case 'offer':
      return <Words title="One download first" text="Google’s model does this on your phone. It can be large, so Wi-Fi is best. After that it works offline." />;
    case 'download':
      return (
        <View style={styles.stage}>
          <Text style={styles.title} accessibilityLiveRegion="polite">
            Downloading{step.share === null ? '' : ` ${Math.round(step.share * 100)}%`}
          </Text>
          <ProgressBar value={step.share ?? 0} color={colors.honey} track={colors.chip} />
        </View>
      );
    case 'failed':
      return <Words title={step.way === 'voice' ? 'Not understood' : 'Not read'} text={step.why} />;
    default:
      return null;
  }
}

/** The buttons under the stage. `onCancel`: back to where it was started from. */
export function CaptureFooter({ assist, onCancel }: { assist: Assist; onCancel: () => void }) {
  const { step } = assist;
  const cancel = <PillButton label="Cancel" variant="ghost" onPress={onCancel} style={styles.half} />;
  switch (step.is) {
    case 'listen':
      return (
        <View style={styles.footer}>
          {cancel}
          <PillButton label="Done" icon="check" disabled={!step.heard && !step.photo} onPress={assist.enough} style={styles.half} />
        </View>
      );
    case 'offer':
      return (
        <View style={styles.footer}>
          <PillButton label="Not now" variant="ghost" onPress={onCancel} style={styles.half} />
          <PillButton label="Download" icon="download" onPress={() => assist.download(step.way)} style={styles.half} />
        </View>
      );
    case 'failed':
      return (
        <View style={styles.footer}>
          <PillButton label="Type it in" variant="ghost" onPress={assist.reset} style={styles.half} />
          <PillButton label="Try again" icon="rotate-ccw" onPress={() => assist.start(step.way)} style={styles.half} />
        </View>
      );
    default:
      return cancel;
  }
}

function Words({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.stage} accessibilityLiveRegion="polite">
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

function Listening() {
  const wave = useSharedValue(0);
  useEffect(() => {
    wave.set(withRepeat(withTiming(1, { duration: 1500, easing: Easing.out(Easing.quad) }), -1));
    return () => cancelAnimation(wave);
  }, [wave]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.45 * (1 - wave.get()), transform: [{ scale: 1 + wave.get() * 0.7 }] }));
  return (
    <View style={styles.mic}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.ring, ring]} />
      <Feather name="mic" size={34} color={colors.cream} />
    </View>
  );
}

const PHOTO_H = 380;

/** The bill, with a line of light going over it. */
function Scanning({ uri, alt }: { uri: string; alt: string }) {
  const at = useSharedValue(0);
  useEffect(() => {
    at.set(withRepeat(withTiming(1, { duration: 1700, easing: Easing.inOut(Easing.quad) }), -1, true));
    return () => cancelAnimation(at);
  }, [at]);
  const line = useAnimatedStyle(() => ({ transform: [{ translateY: at.get() * (PHOTO_H - 4) }] }));
  return (
    <Animated.View entering={FadeIn.duration(180)} style={styles.photo}>
      <Image source={{ uri }} style={styles.picture} resizeMode="cover" accessibilityLabel={alt} />
      <Animated.View style={[styles.line, line]} />
    </Animated.View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    stage: { gap: 18, paddingTop: 28, paddingBottom: 20 },
    mic: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forest, margin: 12 },
    ring: { borderRadius: 42, backgroundColor: colors.forest },
    title: { ...type.title, color: colors.ink },
    heard: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 38, letterSpacing: -0.9, color: colors.ink },
    examples: { gap: 8 },
    example: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 24, color: colors.muted },
    text: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 25, color: colors.inkSoft },
    photo: { height: PHOTO_H, borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.chip },
    about: { width: '100%', height: 220, borderRadius: 26, borderCurve: 'continuous', backgroundColor: colors.chip },
    picture: { width: '100%', height: '100%' },
    line: { position: 'absolute', left: 0, right: 0, top: 0, height: 4, backgroundColor: colors.honey },
    footer: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    half: { flexGrow: 1, flexBasis: '40%' },
  }),
);
