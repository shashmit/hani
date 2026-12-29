import { Feather } from '@expo/vector-icons';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Canopy, toneOf } from '@/components/ui/Canopy';
import { EmptyState } from '@/components/ui/EmptyState';
import { useBlockBottom } from '@/lib/blockSpace';
import { haptics } from '@/lib/haptics';
import { openFolder } from '@/store/home';
import { folderPath, useNotes } from '@/store/notes';
import { fonts, themed, touch, type } from '@/theme';

import { folderMenu, FolderRow, foldersIn, plural } from './FolderRow';
import { night } from './night';
import { newNote, NoteRow } from './NoteRow';

/** Where Back leads from a folder: the one it is in, then the Notes page. */
export const folderParent = (id: string) => useNotes.getState().folders.find((f) => f.id === id)?.parentId ?? null;

/**
 * Phone: one folder, the folders inside it and its notes, newest first; or ('loose') the
 * notes in no folder. The dock's + writes a new note right here.
 */
export function FolderPage({ id }: { id: string }) {
  const { folders, notes } = useNotes();
  const bottom = useBlockBottom();
  const tone = toneOf('notes');
  const folder = folders.find((f) => f.id === id);
  const above = folderPath(folders, folder?.parentId);
  const inside = folder ? foldersIn(folders, folder.id) : [];
  const files = notes.filter((n) => n.folderId === folder?.id).sort((a, b) => b.updatedAt - a.updatedAt);
  const back = () => {
    haptics.tick();
    openFolder(folderParent(id));
  };

  return (
    <View style={styles.root}>
      <Canopy tone="notes" top>
        <View style={styles.header}>
          <Pressable onPress={back} style={[styles.round, { backgroundColor: tone.wash }]} accessibilityRole="button" accessibilityLabel="Back">
            <Feather name="chevron-left" size={20} color={tone.ink} />
          </Pressable>
          <View style={styles.words}>
            <Text style={[styles.kicker, { color: tone.soft }]} numberOfLines={1}>
              {['Notes', ...above.map((f) => f.name)].join(' / ')}
            </Text>
            <Text style={[styles.title, { color: tone.ink }]} numberOfLines={1} accessibilityRole="header">
              {folder?.name ?? 'Not in a folder'}
            </Text>
          </View>
          {folder && (
            <Pressable
              onPress={() => folderMenu(folder).show()}
              style={[styles.round, { backgroundColor: tone.wash }]}
              accessibilityRole="button"
              accessibilityLabel="Folder options"
            >
              <Feather name="more-horizontal" size={18} color={tone.ink} />
            </Pressable>
          )}
        </View>
      </Canopy>
      <FlatList
        data={files}
        keyExtractor={(n) => n.id}
        renderItem={({ item }) => <NoteRow note={item} />}
        ListHeaderComponent={
          <View>
            {inside.map((f) => (
              <FolderRow key={f.id} folder={f} />
            ))}
            {files.length > 0 && <Text style={[styles.count, inside.length > 0 && styles.countBelow]}>{plural(files.length, 'note')}</Text>}
          </View>
        }
        ListEmptyComponent={
          inside.length === 0 ? (
            <EmptyState hazel ink={tone.ink} title="Nothing in here yet" action="Write a note" icon="edit-3" onPress={() => newNote(folder?.id)} />
          ) : undefined
        }
        style={styles.root}
        contentContainerStyle={[styles.list, { paddingBottom: bottom }]}
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: night().hill },
    header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    round: { width: touch.min, height: touch.min, borderRadius: touch.min / 2, alignItems: 'center', justifyContent: 'center' },
    words: { flex: 1, minWidth: 0 },
    kicker: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 17 },
    title: { fontFamily: fonts.displaySoft, fontSize: 25, lineHeight: 31 },
    list: { paddingHorizontal: 20, paddingTop: 14 },
    count: { ...type.numeric, fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: night().soft },
    countBelow: { marginTop: 18 },
  }),
);
