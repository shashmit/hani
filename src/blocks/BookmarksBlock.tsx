import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import Animated, { FadeInRight, FadeOut } from 'react-native-reanimated';

import { BookmarksDesk } from '@/components/bookmarks/BookmarksDesk';
import { BookmarksHome } from '@/components/bookmarks/BookmarksHome';
import { CollectionPage } from '@/components/bookmarks/CollectionPage';
import { BlockActive, useBlockActive } from '@/lib/blockSpace';
import { useIsDesktop } from '@/lib/useDesktop';
import { scopeKey, scopeParent, useBookmarks } from '@/store/bookmarks';
import { themed } from '@/theme';

/** Bookmarks: a list with a side column on the desktop, its own pages on the phone. */
export function BookmarksBlock() {
  return useIsDesktop() ? <BookmarksDesk /> : <BookmarksPhone />;
}

/**
 * Bookmarks, Raindrop-style. Opens on a home page of collections; tap one, or one of the
 * built-in places (All, Unsorted, Favorites, Trash), to see its links over the home page.
 * Back (button or Android back) steps up a collection at a time, then home, which is still
 * where you left it: scrolled as it was, with what you were searching for.
 */
function BookmarksPhone() {
  const scope = useBookmarks((s) => s.scope);
  const collections = useBookmarks((s) => s.collections);
  const setScope = useBookmarks((s) => s.setScope);
  const onScreen = useBlockActive();

  // Its collection may go while it is open (deleted on another device).
  const gone = typeof scope !== 'string' && !collections.some((c) => c.id === scope.collectionId);
  useEffect(() => {
    if (gone) setScope('home');
  }, [gone, setScope]);
  const home = scope === 'home' || gone;

  // Android back climbs out of a collection, but only while you're looking at Bookmarks.
  // A sheet over them has the button first.
  useFocusEffect(useCallback(() => {
    if (!onScreen || home) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setScope(scopeParent(scope, collections));
      return true;
    });
    return () => sub.remove();
  }, [onScreen, home, scope, collections, setScope]));

  return (
    <View style={styles.page}>
      <View style={[styles.page, !home && styles.hidden]}>
        <BlockActive.Provider value={onScreen && home}>
          <BookmarksHome />
        </BlockActive.Provider>
      </View>
      {!home && (
        <Animated.View
          // A fresh page per place: search and filters start clean in each one.
          key={scopeKey(scope)}
          entering={FadeInRight.duration(220)}
          exiting={FadeOut.duration(120)}
          style={styles.over}
        >
          <CollectionPage />
        </Animated.View>
      )}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    page: { flex: 1 },
    hidden: { display: 'none' },
    over: { ...StyleSheet.absoluteFill, backgroundColor: colors.ground },
  }),
);
