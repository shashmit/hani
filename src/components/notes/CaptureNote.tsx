import { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { StageWords } from '@/components/assist/CaptureStage';
import { useAbilities, type By } from '@/lib/assist/useAssist';
import { haptics } from '@/lib/haptics';
import { openPage } from '@/lib/openPage';
import { useBigText } from '@/lib/useBigText';
import { fonts, themed } from '@/theme';

import { night } from './night';

export const NOTE_STAGE: StageWords = {
  examples: ['Say it the way it comes.', 'Name a few things and they become a checklist.'],
  about: 'Say something about this photo, or tap Done.',
  photo: 'Writing down what you said',
  voice: 'Writing it down',
  alt: 'Your photo',
};

const start = (by: By) => openPage({ pathname: '/add-note', params: { by } });

/** Phone: a new note from a photo, from what you say, or from both at once. */
export function CaptureNote() {
  const can = useAbilities();
  const big = useBigText();
  const g = night();
  const button = (icon: 'camera' | 'mic' | 'plus-circle', label: string, spoken: string, hint: string, by: By, main?: boolean, hold?: By) => (
    <Pressable
      onPress={() => {
        haptics.tap();
        start(by);
      }}
      onLongPress={
        hold &&
        (() => {
          haptics.hold();
          start(hold);
        })
      }
      style={({ pressed }) => [styles.button, main && styles.main, big && styles.buttonBig, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={hint}
    >
      <Feather name={icon} size={18} color={main ? g.hill : g.ink} />
      <Text style={[styles.label, main && styles.labelMain]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View style={styles.row}>
      {button('camera', 'Photo', 'Add a photo', 'Keeps it in a new note, with the text you choose from it. Hold for a picture you already have', 'photo', true, 'library')}
      {can.voice && button('mic', 'Say it', 'Say a note', 'Writes down what you say', 'voice')}
      {can.voice && button('plus-circle', 'Both', 'Photo and voice', 'Takes a photo, then listens to what you say about it', 'both')}
    </View>
  );
}

const styles = themed(() => {
  const g = night();
  return StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 20, paddingTop: 12 },
    button: {
      flexGrow: 1,
      flexBasis: '26%',
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 27,
      backgroundColor: g.wash,
    },
    buttonBig: { flexBasis: '100%' },
    main: { backgroundColor: g.ink },
    pressed: { opacity: 0.75 },
    label: { fontFamily: fonts.displaySoft, fontSize: 17, lineHeight: 22, color: g.ink },
    labelMain: { color: g.hill },
  });
});
