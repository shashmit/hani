import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { NoteEditor } from '@/components/notes/NoteEditor';
import type { By } from '@/lib/assist/useAssist';
import { useIsDesktop } from '@/lib/useDesktop';
import { useDesk } from '@/store/desk';
import { useNotes } from '@/store/notes';
import { colors } from '@/theme';

/** One note, full screen on the phone. The desktop has no such page: the note opens beside its list. */
export default function NoteScreen() {
  const { id, by } = useLocalSearchParams<{ id: string; by?: By }>();
  return useIsDesktop() ? <ToPane id={id} /> : <NoteEditor key={id} id={id} by={by} layout="page" />;
}

function ToPane({ id }: { id: string }) {
  useEffect(() => {
    const d = useDesk.getState();
    const note = useNotes.getState().notes.find((n) => n.id === id);
    d.setBlock('notes');
    if (note && !note.title && !note.body) {
      // Just made: straight into its title.
      d.setNotesScope('all');
      d.select('notes', id);
      d.signal('edit', 'notes', id);
    } else d.signal('reveal', 'notes', id);
    router.dismissTo('/');
  }, [id]);
  return <View style={{ flex: 1, backgroundColor: colors.ground }} />;
}
