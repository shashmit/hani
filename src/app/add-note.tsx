import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import type { By } from '@/lib/assist/useAssist';
import { useNotes } from '@/store/notes';

/**
 * The dock's + on Notes: makes a blank note (in `folderId`, if one is open) and swaps straight to its editor.
 * (Leaving the editor with nothing written throws the note away again.)
 */
export default function AddNote() {
  const { folderId, by } = useLocalSearchParams<{ folderId?: string; /** Starts with the camera or the microphone. */ by?: By }>();
  const made = useRef(false);
  useEffect(() => {
    if (made.current) return;
    made.current = true;
    const id = useNotes.getState().addNote({ folderId });
    router.replace({ pathname: '/note/[id]', params: by ? { id, by } : { id } });
  }, [folderId, by]);
  return <View />;
}
