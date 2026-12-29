import { Feather } from '@expo/vector-icons';
import { memo, useMemo, type Ref } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { shortDay } from '@/components/bookmarks/meta';
import { DeskEmpty, DeskSelect } from '@/components/desktop/controls';
import { DeskRow, type useDeskList } from '@/components/desktop/DeskList';
import { deskType, NOTE_ROW_H } from '@/components/desktop/frame';
import type { MenuEntry } from '@/lib/deskMenu';
import { notePreview, noteStats } from '@/lib/noteText';
import { folderLook, type Folder, type Note } from '@/store/notes';
import { colors, themed } from '@/theme';

/** The list pane of Notes: where you are, a tag to narrow it by, and one row per note. */
export function NoteList({
  name,
  notes,
  list,
  scroller,
  width,
  query,
  tag,
  tagItems,
  onClearTag,
  folderOf,
  empty,
}: {
  /** The place shown: "All notes", or a folder. */
  name: string;
  notes: Note[];
  list: ReturnType<typeof useDeskList>;
  scroller: Ref<FlatList<Note>>;
  width: number;
  /** Trimmed, in lower case: the preview shows the line it was found in. */
  query: string;
  tag: string | null;
  tagItems: () => MenuEntry[];
  onClearTag: () => void;
  /** The folder to name on a note's row, where rows can come from several. */
  folderOf: (n: Note) => Folder | undefined;
  empty: { text: string; action?: { label: string; keys?: string; onPress: () => void } } | null;
}) {
  return (
    <View style={[styles.root, { width }]}>
      <View style={styles.head}>
        <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
          {name}
        </Text>
        <Text style={styles.count}>{notes.length || ''}</Text>
        <View style={styles.gap} />
        <DeskSelect plain label="Tag" value={tag ? `#${tag}` : undefined} items={tagItems} onClear={onClearTag} />
      </View>
      <View {...list.listProps} style={styles.list}>
        <FlatList
          ref={scroller}
          data={notes}
          keyExtractor={(n) => n.id}
          getItemLayout={(_, i) => ({ length: NOTE_ROW_H + 1, offset: (NOTE_ROW_H + 1) * i, index: i })}
          initialNumToRender={16}
          // The list around it is the one Tab stop.
          tabIndex={-1}
          contentContainerStyle={styles.content}
          renderItem={({ item, index }) => {
            const row = list.row(item.id);
            // No line above or below the selected row: its colour already sets it apart.
            const ruled = index > 0 && !row.selected && !list.row(notes[index - 1].id).selected;
            return (
              <View>
                <View style={[styles.rule, !ruled && styles.noRule]} />
                <DeskRow {...row} height={NOTE_ROW_H} label={item.title || 'Untitled'}>
                  {({ selected }) => <NoteRow note={item} query={query} folder={folderOf(item)} lit={selected} />}
                </DeskRow>
              </View>
            );
          }}
          ListEmptyComponent={empty ? <DeskEmpty {...empty} /> : undefined}
        />
      </View>
    </View>
  );
}

const NoteRow = memo(function NoteRow({ note, query, folder, lit }: { note: Note; query: string; folder?: Folder; lit: boolean }) {
  const stats = useMemo(() => noteStats(note.body), [note.body]);
  const preview = useMemo(() => {
    const hit = query && note.body.split('\n').find((l) => l.toLowerCase().includes(query));
    if (!hit) return notePreview(note.body);
    // Start a little before the word, so it is not cut off at the end of the line.
    const at = hit.toLowerCase().indexOf(query);
    return at > 24 ? `…${hit.slice(hit.lastIndexOf(' ', at - 12) + 1).trim()}` : hit.trim();
  }, [note.body, query]);
  const quiet = lit ? colors.inkSoft : colors.muted;
  return (
    <View style={styles.row}>
      <View style={styles.line}>
        <Text style={[styles.title, !note.title && { color: quiet }]} numberOfLines={1}>
          {note.title || 'Untitled'}
        </Text>
        {note.pinned && <Feather name="bookmark" size={11} color={colors.inkSoft} accessibilityLabel="Pinned" />}
      </View>
      <Text style={styles.preview} numberOfLines={1}>
        {preview || 'Nothing written yet'}
      </Text>
      <View style={styles.line}>
        <Text style={[styles.small, { color: quiet }]}>{shortDay(note.updatedAt)}</Text>
        {stats.todos > 0 && (
          <Text style={[styles.small, { color: stats.done === stats.todos ? colors.forestInk : quiet }]}>
            {stats.done}/{stats.todos}
          </Text>
        )}
        {folder && (
          <View style={styles.folder}>
            <View style={[styles.dot, { backgroundColor: folderLook(folder).color }]} />
            <Text style={[styles.small, { color: quiet }]} numberOfLines={1}>
              {folder.name}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
});

const PAD = 16;

const styles = themed((colors) =>
  StyleSheet.create({
    root: { borderRightWidth: 1, borderRightColor: colors.line },
    head: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: PAD, paddingRight: 8 },
    name: { ...deskType.rowStrong, flexShrink: 1, color: colors.ink },
    count: { ...deskType.meta, color: colors.inkSoft },
    gap: { flex: 1 },
    list: { flex: 1 },
    content: { paddingHorizontal: PAD, paddingBottom: 16 },
    rule: { height: 1, backgroundColor: colors.line },
    noRule: { backgroundColor: 'transparent' },
    row: { flex: 1, minWidth: 0, gap: 1 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    title: { ...deskType.rowStrong, flexShrink: 1, color: colors.ink },
    preview: { ...deskType.meta, color: colors.inkSoft },
    small: { ...deskType.key, flexShrink: 1 },
    folder: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 5 },
    dot: { width: 6, height: 6, borderRadius: 3 },
  }),
);
