import { useCallback, useRef, type RefObject } from 'react';
import { useWindowDimensions } from 'react-native';
import { useAnimatedScrollHandler, useSharedValue, type SharedValue } from 'react-native-reanimated';

export type BandScroll = {
  y: SharedValue<number>;
  /** How far the page has scrolled when the band's headline has gone under the bar. */
  gone: number;
  toTop: () => void;
};

type Scrolls = {
  scrollTo?: (to: { y: number; animated: boolean }) => void;
  scrollToOffset?: (to: { offset: number; animated: boolean }) => void;
  getScrollResponder?: () => { scrollTo?: (to: { y: number; animated: boolean }) => void } | null | undefined;
};

/**
 * Ties a block's page to its <BlockHeader>, which swaps its title for a summary once the
 * band's headline has scrolled away.
 *
 *   const { page, onScroll, scroll } = useBandScroll<Animated.ScrollView>();
 *   <BlockHeader scroll={scroll} summary={...} />
 *   <Animated.ScrollView ref={page} onScroll={onScroll} scrollEventThrottle={16}>
 *
 * `headline`: from the top of the band to the bottom of its big figure, at normal text size.
 * The page must be one of Reanimated's (Animated.ScrollView, Animated.FlatList).
 */
export function useBandScroll<T>(headline = 76): {
  page: RefObject<T | null>;
  scroll: BandScroll;
  onScroll: ReturnType<typeof useAnimatedScrollHandler>;
} {
  const { fontScale } = useWindowDimensions();
  const page = useRef<T>(null);
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    y.set(e.contentOffset.y);
  });
  const toTop = useCallback(() => {
    const at = page.current as Scrolls | null;
    if (at?.scrollToOffset) at.scrollToOffset({ offset: 0, animated: true });
    else (at?.scrollTo ? at : at?.getScrollResponder?.())?.scrollTo?.({ y: 0, animated: true });
  }, []);
  return { page, onScroll, scroll: { y, gone: headline * Math.max(1, fontScale), toTop } };
}
