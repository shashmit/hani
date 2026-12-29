import { useEffect, useRef, type ComponentRef } from 'react';
import { Pressable, StyleSheet, type View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { tip } from '@/components/desktop/controls';
import { desk, R } from '@/components/desktop/frame';
import { undoable } from '@/lib/undo';
import { useBookmarks, type Bookmark } from '@/store/bookmarks';
import { colors } from '@/theme';

const SHAPE = 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z';

export function StarMark({ on, size }: { on: boolean; size: number }) {
  const tone = on ? colors.honeyDeep : colors.inkSoft;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={SHAPE} fill={on ? tone : 'none'} stroke={tone} strokeWidth={2} strokeLinejoin="round" />
    </Svg>
  );
}

/** Favorite, on the desktop: filled when it is one, an outline when it isn't. */
export function StarButton({ b, size = 24, rowAction }: { b: Bookmark; size?: 24 | 28; rowAction?: boolean }) {
  const toggleFavorite = useBookmarks((s) => s.toggleFavorite);
  const node = useRef<ComponentRef<typeof View>>(null);
  const label = b.favorite ? 'Remove from Favorites' : 'Add to Favorites';
  useEffect(() => tip(label)(node.current), [label]);
  return (
    <Pressable
      ref={node}
      onPress={() => undoable(b.favorite ? 'Removed from Favorites' : 'Added to Favorites', () => toggleFavorite(b.id))}
      style={({ hovered }: { hovered?: boolean }) => [styles.box, { width: size, height: size }, hovered && { backgroundColor: desk.hover }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-pressed={b.favorite}
      {...(rowAction ? ({ tabIndex: -1, dataSet: { rowAction: '' } } as object) : null)}
    >
      <StarMark on={b.favorite} size={size === 24 ? 14 : 16} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', borderRadius: R.control },
});
