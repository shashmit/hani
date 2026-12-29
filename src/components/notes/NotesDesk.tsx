import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type FlatList } from 'react-native';

import { DeskEmpty } from '@/components/desktop/controls';
import { useDeskList } from '@/components/desktop/DeskList';
import { useWorkspaceWidth } from '@/components/desktop/DeskSplit';
import { keyLabel, NOTE_ROW_H, SIDE_MIN } from '@/components/desktop/frame';
import { useBlockActive } from '@/lib/blockSpace';
import type { MenuEntry } from '@/lib/deskMenu';
import { undoable } from '@/lib/undo';
import { useDesk, useDeskSignal } from '@/store/desk';
import { folderSubtree, tagCounts, useNotes, type Note } from '@/store/notes';

import { flushNote, NoteEditor } from './NoteEditor';
import { NoteList } from './NoteList';
import { useNoteActions } from './useNoteActions';

/** Pinned ones first, then the one written in last. */
const order = (a: Note, b: Note) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt;

/**
 * Notes on the desktop: the folders are in the sidebar, the open folder's notes in a list,
 * and the selected note beside it, ready to write in.
 */
export function NotesDesk() {
  const { notes, folders, addNote } = useNotes();
  const { noteMenu, remove } = useNoteActions();
  const active = useBlockActive();
  const roomy = useWorkspaceWidth() >= SIDE_MIN;
  const scope = useDesk((s) => s.notesScope);
  const query = useDesk((s) => s.query.notes ?? '');
  const selected = useDesk((s) => s.selected.notes ?? null);
  const listOpen = useDesk((s) => s.noteListOpen);
  const { select, setQuery, setNotesScope, signal } = useDesk.getState();

  // ---- What shows ----

  const folderId = typeof scope === 'object' ? scope.folderId : undefined;
  const inPlace = useMemo(() => {
    if (scope === 'pinned') return notes.filter((n) => n.pinned);
    if (!folderId) return notes;
    const ids = folderSubtree(folders, folderId);
    return notes.filter((n) => n.folderId && ids.has(n.folderId));
  }, [notes, folders, scope, folderId]);

  const [pickedTag, setTag] = useState<string | null>(null);
  const tags = useMemo(() => tagCounts(inPlace), [inPlace]);
  // The filter lapses once no note here carries that tag any more.
  const tag = pickedTag && tags.some(([t]) => t === pickedTag) ? pickedTag : null;

  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      inPlace
        .filter((n) => (!tag || n.tags.includes(tag)) && (!q || [n.title, n.body, ...n.tags].some((s) => s.toLowerCase().includes(q))))
        .sort(order),
    [inPlace, tag, q],
  );
  const ids = shown.map((n) => n.id);
  const open = notes.find((n) => n.id === selected);

  // ---- The list ----

  const scroller = useRef<FlatList<Note>>(null);
  const find = (id: string) => notes.find((n) => n.id === id)!;
  const list = useDeskList({
    block: 'notes',
    ids,
    label: 'Notes',
    onOpen: (id) => signal('edit', 'notes', id),
    onDelete: (id) => {
      // So that undo brings back every word.
      flushNote();
      remove(find(id));
    },
    onMenu: (id, at) => noteMenu(find(id), at, { beforeDelete: flushNote }),
    onReveal: (id) => {
      const i = ids.indexOf(id);
      if (i >= 0) scroller.current?.scrollToOffset({ offset: (i - 2) * (NOTE_ROW_H + 1), animated: false });
    },
  });

  // Somewhere else (a folder, a tag): if the open note isn't there, the first one is opened.
  const place = `${folderId ?? String(scope)} ${tag ?? ''}`;
  const last = useRef(place);
  const first = ids[0] ?? null;
  useEffect(() => {
    const moved = last.current !== place;
    last.current = place;
    const now = useDesk.getState().selected.notes ?? null;
    const there = useNotes.getState().notes.some((n) => n.id === now);
    if (moved ? !now || !ids.includes(now) : active && !there) select('notes', first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, active, first, open?.id]);

  // Coming to Notes with the keyboard, the arrows work at once.
  const takeKeys = useRef(list.focus);
  useEffect(() => {
    takeKeys.current = list.focus;
  });
  useEffect(() => {
    if (active && document.activeElement === document.body) takeKeys.current();
  }, [active]);

  // ---- Told by the shell ----

  useDeskSignal('reveal', 'notes', (id) => {
    setTag(null);
    if (id && !inPlace.some((n) => n.id === id)) setNotesScope('all');
  });
  // A new note has no tags, so a tag filter would hide it from its own list.
  useDeskSignal('edit', 'notes', (id) => id && tag && !notes.find((n) => n.id === id)?.tags.includes(tag) && setTag(null), true);

  const newNote = () => {
    if (scope === 'pinned') setNotesScope('all');
    setQuery('notes', '');
    let id = '';
    undoable('New note', () => {
      id = addNote({ folderId });
    });
    select('notes', id);
    signal('edit', 'notes', id);
  };
  const start = { label: 'New note', keys: keyLabel('mod+n'), onPress: newNote };

  // ---- Words ----

  const name = folderId ? (folders.find((f) => f.id === folderId)?.name ?? 'All notes') : scope === 'pinned' ? 'Pinned' : 'All notes';
  const tagItems = (): MenuEntry[] =>
    tags.length
      ? tags.map(([t, n]): MenuEntry => ({ label: `#${t}`, meta: `${n}`, checked: t === tag, onPress: () => setTag(t === tag ? null : t) }))
      : [{ label: 'No tags here yet', disabled: true }];
  const clear = {
    label: 'Clear',
    onPress: () => {
      setQuery('notes', '');
      setTag(null);
    },
  };
  // With no notes at all, the editor side says so.
  const empty = q
    ? { text: `Nothing matches “${query.trim()}”.`, action: clear }
    : notes.length === 0
      ? null
      : scope === 'pinned'
        ? { text: 'Nothing pinned yet.' }
        : { text: `Nothing in ${name} yet.` };

  return (
    <View style={styles.root}>
      {listOpen && (
        <NoteList
          name={name}
          notes={shown}
          list={list}
          scroller={scroller}
          width={roomy ? 280 : 240}
          query={q}
          tag={tag}
          tagItems={tagItems}
          onClearTag={() => setTag(null)}
          folderOf={(n) => (n.folderId === folderId ? undefined : folders.find((f) => f.id === n.folderId))}
          empty={empty}
        />
      )}
      <View style={styles.editor}>
        {open ? (
          <NoteEditor key={open.id} id={open.id} layout="pane" />
        ) : (
          <View style={styles.none}>
            {notes.length === 0 ? (
              <DeskEmpty hazel={72} text="No notes yet." action={start} />
            ) : (
              <DeskEmpty text="Pick a note, or start one." action={start} />
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row' },
  editor: { flex: 1, minWidth: 0 },
  none: { paddingHorizontal: 24, paddingTop: 36 },
});
