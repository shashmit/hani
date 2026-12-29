import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import Animated, { FadeInRight, FadeOut } from 'react-native-reanimated';

import { FolderPage, folderParent } from '@/components/notes/FolderPage';
import { night } from '@/components/notes/night';
import { NotesDesk } from '@/components/notes/NotesDesk';
import { NotesHome } from '@/components/notes/NotesHome';
import { BlockActive, useBlockActive } from '@/lib/blockSpace';
import { useIsDesktop } from '@/lib/useDesktop';
import { openFolder, useHome } from '@/store/home';
import { useNotes } from '@/store/notes';
import { themed } from '@/theme';

/** Notes: a list and the open note side by side on the desktop; pins, recents and folders on the phone. */
export function NotesBlock() {
  return useIsDesktop() ? <NotesDesk /> : <NotesPhone />;
}

/**
 * The Notes page, with an open folder over it as a page of its own (Bookmarks does the same).
 * So a note in Recent is never listed again further down by the folder it is in. Back steps
 * up a folder at a time, then to the Notes page, which is still where you left it.
 */
function NotesPhone() {
  const wanted = useHome((s) => s.folder);
  const folders = useNotes((s) => s.folders);
  const onScreen = useBlockActive();

  // It may go while it is open (deleted on another device).
  const gone = !!wanted && wanted !== 'loose' && !folders.some((f) => f.id === wanted);
  useEffect(() => {
    if (gone) openFolder(null);
  }, [gone]);
  const folder = gone ? null : wanted;

  // A sheet or a note over it has the button first.
  useFocusEffect(
    useCallback(() => {
      if (!onScreen || !folder) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        openFolder(folderParent(folder));
        return true;
      });
      return () => sub.remove();
    }, [onScreen, folder]),
  );

  return (
    <View style={styles.page}>
      <View style={[styles.page, folder && styles.hidden]}>
        <BlockActive.Provider value={onScreen && !folder}>
          <NotesHome />
        </BlockActive.Provider>
      </View>
      {folder && (
        <Animated.View key={folder} entering={FadeInRight.duration(220)} exiting={FadeOut.duration(120)} style={styles.over}>
          <FolderPage id={folder} />
        </Animated.View>
      )}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    page: { flex: 1, backgroundColor: night().hill },
    hidden: { display: 'none' },
    over: { ...StyleSheet.absoluteFill, backgroundColor: night().hill },
  }),
);
