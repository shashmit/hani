import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useIsDesktop } from '@/lib/useDesktop';
import { wood } from '@/components/money/wood';
import { night } from '@/components/notes/night';
import { grove } from '@/components/tasks/grove';
import { colors, isDark } from '@/theme';

export type ToneName = 'money' | 'tasks' | 'bookmarks' | 'notes';

export type Tone = {
  bg: string;
  /** Text and icons on the band. */
  ink: string;
  /** Quieter text on the band. */
  soft: string;
  /** Fill of a control sitting on the band. */
  wash: string;
  /** Whether the phone's status bar icons should be light over it. */
  lightStatus: boolean;
};

/**
 * Each block's own colour, taken from the live palette so every colour theme and the dark
 * mode carry over. Read it at render time, like `colors`.
 */
export function toneOf(name: string): Tone {
  const on = (bg: string, ink: string, lightStatus: boolean): Tone => ({
    bg,
    ink,
    soft: `${ink}C7`,
    wash: `${ink}1F`,
    lightStatus,
  });
  // Golden by day, dusk after dark: see `grove`.
  if (name === 'tasks') return on(grove().sky, grove().ink, isDark());
  if (name === 'bookmarks') return on(colors.sageSoft, colors.ink, isDark());
  if (name === 'notes') return on(night().sky, colors.cream, true);
  // On the phone Money is all forest: see `wood`.
  // Cream needs more of itself here than on the other bands to stay readable in every theme.
  // And at night a fainter wash, for the small words that sit on it.
  return { ...on(wood().sky, colors.cream, true), soft: `${colors.cream}E6`, ...(isDark() && { wash: `${colors.cream}12` }) };
}

/**
 * Phone: the band of colour a block opens with, how things stand at a glance. It runs edge
 * to edge and curves off at the bottom; everything under it sits straight on the ground.
 * Desktop has no bands: there this is just the head of the page.
 */
export function Canopy({
  tone,
  top = false,
  children,
  style,
}: {
  tone: ToneName;
  /** This band starts at the top of the screen, so it clears the status bar. */
  top?: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const desktop = useIsDesktop();
  const insets = useSafeAreaInsets();
  if (desktop) return <View style={[styles.deskHead, style]}>{children}</View>;
  return (
    <View style={[styles.band, { paddingTop: top ? insets.top + 10 : 6, backgroundColor: toneOf(tone).bg }, style]}>{children}</View>
  );
}

const styles = StyleSheet.create({
  band: { paddingHorizontal: 20, paddingBottom: 22, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, borderCurve: 'continuous' },
  deskHead: { paddingHorizontal: 32, paddingTop: 20 },
});
