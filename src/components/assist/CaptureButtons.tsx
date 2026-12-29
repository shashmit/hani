import { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { haptics } from '@/lib/haptics';
import { useBigText } from '@/lib/useBigText';
import { colors, fonts, themed } from '@/theme';

/**
 * Phone: the two quick ways to add an expense, on Money's band and on the empty form. Only
 * what this phone can do is there; with neither, nothing is.
 */
export function CaptureButtons({ can, onPhoto, onLibrary, onVoice }: { can: { photo: boolean; voice: boolean }; onPhoto: () => void; onLibrary: () => void; onVoice: () => void }) {
  const big = useBigText();
  if (!can.photo && !can.voice) return null;
  const button = (icon: 'camera' | 'mic', label: string, hint: string, onPress: () => void, onLongPress?: () => void, quiet?: boolean) => (
    <Pressable
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      onLongPress={
        onLongPress &&
        (() => {
          haptics.hold();
          onLongPress();
        })
      }
      style={({ pressed }) => [styles.button, quiet && styles.quiet, big && styles.buttonBig, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
    >
      <Feather name={icon} size={19} color={quiet ? colors.cream : colors.forest} />
      <Text style={[styles.label, quiet && styles.labelQuiet]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={styles.row}>
      {can.photo && button('camera', 'Scan a bill', 'Fills in the expense from a photo. Hold to choose a picture you already have', onPhoto, onLibrary)}
      {can.voice && button('mic', 'Say it', 'Fills in an expense or a task from what you say', onVoice, undefined, can.photo)}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    button: {
      flexGrow: 1,
      flexBasis: '40%',
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 29,
      backgroundColor: colors.cream,
    },
    quiet: { flexBasis: '28%', backgroundColor: `${colors.cream}24` },
    buttonBig: { flexBasis: '100%' },
    pressed: { opacity: 0.75 },
    label: { fontFamily: fonts.displaySoft, fontSize: 18, lineHeight: 23, color: colors.forest },
    labelQuiet: { color: colors.cream },
  }),
);
