import { useState } from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle } from 'react-native';

import { useCountUp } from '@/lib/useCountUp';

let pen: CanvasRenderingContext2D | null | undefined;

/** Width of one line of text on the web, in px. */
function widthOf(text: string, family: string | undefined, size: number, spacing: number) {
  if (typeof document === 'undefined') return 0;
  if (pen === undefined) pen = document.createElement('canvas').getContext('2d');
  if (!pen) return 0;
  pen.font = `${size}px "${family ?? 'sans-serif'}"`;
  return pen.measureText(text).width + spacing * text.length;
}

/**
 * A big figure that counts up to `value` and always fits on one line: if the room runs
 * out (a long amount, a narrow phone, the jar in the way) the type shrinks instead of
 * ending in "…". Give it the full-size style; it takes the width of its parent.
 *
 * Phones shrink the text natively. The web build has no such thing, so there the text is
 * measured and sized by hand.
 */
export function FitNumber({
  value,
  format,
  style,
  duration,
  minScale = 0.45,
  ...props
}: Omit<TextProps, 'style' | 'children'> & {
  value: number;
  format: (n: number) => string;
  style?: StyleProp<TextStyle>;
  duration?: number;
  /** Smallest the type may get, as a share of its full size. */
  minScale?: number;
}) {
  const shown = useCountUp(value, duration);
  const text = format(shown);
  const [room, setRoom] = useState(0);

  if (Platform.OS !== 'web') {
    return (
      <Text {...props} style={style} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={minScale}>
        {text}
      </Text>
    );
  }

  const flat = StyleSheet.flatten(style) ?? {};
  const full = flat.fontSize ?? 16;
  const spacing = flat.letterSpacing ?? 0;
  // Sized for the wider of where it is and where it is heading, so it doesn't twitch while counting.
  const wide = Math.max(
    widthOf(text, flat.fontFamily, full, spacing),
    widthOf(format(value), flat.fontFamily, full, spacing),
  );
  const scale = room > 0 && wide > room ? Math.max(minScale, room / wide) : 1;

  return (
    <View style={styles.room} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
      <Text {...props} numberOfLines={1} style={[style, scale < 1 && { fontSize: Math.floor(full * scale * 10) / 10 }]}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  room: { alignSelf: 'stretch' },
});
