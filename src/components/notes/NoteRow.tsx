import { Feather } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { shortDay } from '@/components/bookmarks/meta';
import { ask } from '@/lib/ask';
import { haptics } from '@/lib/haptics';
import { notePreview, noteStats, plainText } from '@/lib/noteText';
import { openPage } from '@/lib/openPage';
import { photoUri } from '@/lib/photos';
import { rowActions } from '@/lib/rowActions';
import { useBigText } from '@/lib/useBigText';
import { contextMenuProps } from '@/lib/useDesktop';
import { flattenFolders, folderLook, folderPath, useNotes, type Folder, type Note } from '@/store/notes';
import { colors, fonts, themed, type } from '@/theme';

import { night } from './night';
import { useNoteActions } from './useNoteActions';

/** On the paper of a pinned note, which is cream by day and by night. */
const INK = '#2A1D14';

export const openNote = (id: string) => openPage({ pathname: '/note/[id]', params: { id } });
/** Makes a blank note, and opens it. Left with nothing in it, it is thrown away again. */
export const newNote = (folderId?: string) => openPage({ pathname: '/add-note', params: folderId ? { folderId } : {} });

const nameOf = (note: Note) => note.title || (note.photos?.length && !note.body.trim() ? 'Photo' : 'Untitled');
/** The first of its photos that is on this phone. */
const coverOf = (note: Note) => note.photos?.map(photoUri).find(Boolean) ?? null;

/** How a note starts, in words: its own marks for to-dos and lists say nothing in a line of text. */
const startOf = (note: Note, joiner?: string) => notePreview(plainText(note.body), 2, joiner);

/** The menu you get by holding a note, on its row and on its pinned card. The editor has all of it too. */
function useNoteMenu(note: Note) {
  const { folders, updateNote } = useNotes();
  const { remove, moveTo } = useNoteActions();

  const pin = () => updateNote(note.id, { pinned: !note.pinned });
  const move = () =>
    ask('Move to', nameOf(note), [
      ...(note.folderId ? [{ text: 'No folder', onPress: () => moveTo(note, undefined, 'No folder') }] : []),
      ...flattenFolders(folders)
        .filter(({ folder }) => folder.id !== note.folderId)
        .map(({ folder }) => ({ text: pathName(folders, folder.id), onPress: () => moveTo(note, folder.id, folder.name) })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  const pinLabel = note.pinned ? 'Unpin' : 'Pin to top';

  return {
    menu: () => {
      haptics.hold();
      ask(nameOf(note), undefined, [
        { text: pinLabel, onPress: pin },
        ...(folders.length > 0 ? [{ text: 'Move to…', onPress: move }] : []),
        { text: 'Delete note', style: 'destructive', onPress: () => remove(note) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    },
    actions: rowActions([
      { label: pinLabel, run: pin },
      ...(folders.length > 0 ? [{ label: 'Move', run: move }] : []),
      { label: 'Delete', run: () => remove(note) },
    ]),
  };
}

const pathName = (folders: Folder[], id: string) =>
  folderPath(folders, id)
    .map((f) => f.name)
    .join(' / ');

/** "2/5" with a tick: how far through its to-dos a note is. */
function TodoCount({ done, todos, paper }: { done: number; todos: number; paper?: boolean }) {
  const all = done === todos;
  return (
    <View style={styles.todo}>
      <Feather name={all ? 'check-circle' : 'check-square'} size={12} color={paper ? INK : night().soft} />
      <Text style={[styles.todoText, paper && styles.todoPaper]}>
        {done}/{todos}
      </Text>
    </View>
  );
}

const spoken = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(', ');
const todoWords = ({ done, todos }: { done: number; todos: number }) => todos > 0 && `${done} of ${todos} done`;

/** A pinned note as a sheet of paper: its title and how it starts. `wide`: the only one, so it has the whole row. */
export function PinCard({ note, wide }: { note: Note; wide?: boolean }) {
  const { menu, actions } = useNoteMenu(note);
  const big = useBigText();
  const stats = noteStats(note.body);
  const preview = startOf(note, '\n');
  const cover = coverOf(note);
  return (
    <Pressable
      onPress={() => openNote(note.id)}
      onLongPress={menu}
      {...contextMenuProps(menu)}
      style={({ pressed }) => [styles.pin, wide ? styles.pinWide : big && styles.pinBig, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={spoken(`Pinned note ${nameOf(note)}`, todoWords(stats))}
      {...actions}
    >
      {cover && <Image source={{ uri: cover }} style={styles.pinCover} />}
      <Text style={[styles.pinTitle, !note.title && styles.untitled]} numberOfLines={wide ? 1 : 2}>
        {nameOf(note)}
      </Text>
      {!!preview && (
        <Text style={styles.pinText} numberOfLines={2}>
          {preview}
        </Text>
      )}
      {stats.todos > 0 && (
        <View style={styles.pinFoot}>
          <TodoCount paper done={stats.done} todos={stats.todos} />
        </View>
      )}
    </Pressable>
  );
}

/**
 * A note as a row: title and day, then how it starts. `where` puts its folder in front of
 * that, for lists that mix folders; `tags` adds a line of them, for search results.
 */
export function NoteRow({ note, where, tags }: { note: Note; where?: boolean; tags?: boolean }) {
  const folders = useNotes((s) => s.folders);
  const big = useBigText();
  const { menu, actions } = useNoteMenu(note);
  const folder = where ? folders.find((f) => f.id === note.folderId) : undefined;
  const preview = startOf(note);
  const stats = noteStats(note.body);
  const day = shortDay(note.updatedAt);
  const cover = coverOf(note);

  return (
    <View>
      <Pressable
        onPress={() => openNote(note.id)}
        onLongPress={menu}
        {...contextMenuProps(menu)}
        style={({ pressed }) => [styles.row, cover && styles.rowCover, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={spoken(`Note ${nameOf(note)}`, folder && `in ${folder.name}`, day, todoWords(stats), note.pinned && 'pinned')}
        {...actions}
      >
        {cover && <Image source={{ uri: cover }} style={styles.cover} />}
        <View style={[styles.line, big && styles.lineBig]}>
          <Text style={[styles.title, !big && styles.titleLine, !note.title && styles.untitled]} numberOfLines={big ? 2 : 1}>
            {nameOf(note)}
          </Text>
          {/* Among the pinned ones this goes without saying; elsewhere it doesn't. */}
          {note.pinned && <Feather name="bookmark" size={13} color={colors.honey} />}
          <Text style={styles.day}>{day}</Text>
        </View>
        {(!!folder || !!preview || stats.todos > 0) && (
          <View style={styles.under}>
            {folder && (
              <View style={[styles.folder, !preview && styles.folderAlone]}>
                <View style={[styles.dot, { backgroundColor: folderLook(folder).color }]} />
                <Text style={styles.folderName} numberOfLines={1}>
                  {folder.name}
                </Text>
              </View>
            )}
            <Text style={styles.preview} numberOfLines={1}>
              {preview}
            </Text>
            {stats.todos > 0 && <TodoCount done={stats.done} todos={stats.todos} />}
          </View>
        )}
        {tags && note.tags.length > 0 && (
          <Text style={styles.tags} numberOfLines={1}>
            {note.tags.map((t) => `#${t}`).join('  ')}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = themed((colors) => {
  const g = night();
  return StyleSheet.create({
    pressed: { opacity: 0.6 },
    untitled: { opacity: 0.7 },

    row: { minHeight: 56, justifyContent: 'center', paddingVertical: 10 },
    // The photo stands at the left, and the words keep clear of it.
    rowCover: { paddingLeft: 58 },
    cover: { position: 'absolute', left: 0, width: 46, height: 46, borderRadius: 12, backgroundColor: g.wash },
    pinCover: { height: 96, marginHorizontal: -6, marginTop: -6, marginBottom: 10, borderRadius: 6 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    lineBig: { flexWrap: 'wrap' },
    title: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 16.5, lineHeight: 22, color: g.ink },
    titleLine: { minWidth: 0 },
    // The day at the far end, whatever else is on the line.
    day: { ...type.meta, color: g.soft, flexShrink: 0, marginLeft: 'auto', paddingLeft: 6 },
    under: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 1 },
    folder: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '42%' },
    folderAlone: { maxWidth: '75%' },
    folderName: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 13, lineHeight: 19, color: g.ink },
    dot: { width: 7, height: 7, borderRadius: 4 },
    preview: { flex: 1, minWidth: 0, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: g.soft },
    tags: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 17, color: colors.honey, marginTop: 3 },
    todo: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    todoText: { ...type.numeric, fontSize: 12.5, color: g.soft },
    todoPaper: { color: INK },

    pin: { width: 190, minHeight: 116, padding: 16, borderRadius: 10, backgroundColor: colors.cream },
    pinWide: { width: '100%', minHeight: 0 },
    pinBig: { width: 260 },
    pinTitle: { fontFamily: fonts.bold, fontSize: 16.5, lineHeight: 21, color: INK },
    pinText: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: INK, marginTop: 5 },
    pinFoot: { flexDirection: 'row', marginTop: 'auto', paddingTop: 8 },
  });
});
