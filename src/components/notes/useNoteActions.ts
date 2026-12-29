import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';

import { ask } from '@/lib/ask';
import { openMenu, type Anchor, type MenuEntry } from '@/lib/deskMenu';
import { toast, undoable } from '@/lib/undo';
import { deskListens, useDesk } from '@/store/desk';
import { flattenFolders, folderLook, folderSubtree, useNotes, type Folder, type Note } from '@/store/notes';

const nameOf = (n: Pick<Note, 'title'>) => n.title.trim() || 'Untitled';
/** The note as it is now, not as it was when a menu opened over it. */
const fresh = (n: Note) => useNotes.getState().notes.find((x) => x.id === n.id) ?? n;

/** Opens a note; `edit` puts the cursor in it. */
const show = (id: string, edit = false) => {
  const d = useDesk.getState();
  d.select('notes', id);
  if (edit) d.signal('edit', 'notes', id);
  // The notes page does not show notes itself: use the note's own page.
  if (!deskListens('edit', 'notes') && !deskListens('reveal', 'notes')) router.push({ pathname: '/note/[id]', params: { id } });
};

/** What you can do to a note or a folder, shared by the desktop's sidebar, note list and editor and by the phone. The menus are the desktop's. */
export function useNoteActions() {
  const { notes, folders, addNote, updateNote, removeNote, removeFolder } = useNotes();

  const remove = (n: Note) => undoable(`Deleted ${nameOf(fresh(n))}`, () => removeNote(n.id), { toast: true });

  const duplicate = (n: Note) => {
    const from = fresh(n);
    let id = '';
    undoable('Made a copy', () => {
      id = addNote({ folderId: from.folderId, title: `${nameOf(from)} (copy)` });
      updateNote(id, { body: from.body, tags: from.tags, photos: from.photos });
    });
    show(id);
  };

  const moveTo = (n: Note, folderId: string | undefined, name: string) =>
    undoable(`Moved ${nameOf(fresh(n))} to ${name}`, () => updateNote(n.id, { folderId }), { toast: true });

  /** Every folder, with the note's own one ticked: for a menu, or the folder button in the editor. */
  const moveEntries = (n: Note): MenuEntry[] => {
    const here = fresh(n).folderId;
    return [
      { label: 'No folder', checked: !here, onPress: () => here && moveTo(n, undefined, 'No folder') },
      ...(folders.length ? (['separator'] as const) : []),
      ...flattenFolders(folders).map(
        ({ folder, depth }): MenuEntry => ({
          label: folder.name,
          dot: folderLook(folder).color,
          indent: depth,
          checked: folder.id === here,
          onPress: () => folder.id !== here && moveTo(n, folder.id, folder.name),
        }),
      ),
    ];
  };

  /** `beforeDelete` runs before anything here that reads, copies or deletes the note: save unsaved typing in it. */
  const noteMenu = (n: Note, at: Anchor, opts?: { beforeDelete?: () => void }) => {
    const settled = (run: () => void) => () => {
      opts?.beforeDelete?.();
      run();
    };
    openMenu(at, [
      {
        label: n.pinned ? 'Unpin' : 'Pin to top',
        icon: 'bookmark',
        onPress: () => undoable(n.pinned ? 'Unpinned' : 'Pinned', () => updateNote(n.id, { pinned: !n.pinned })),
      },
      { label: 'Move to', icon: 'folder', submenu: moveEntries(n) },
      { label: 'Make a copy', icon: 'copy', onPress: settled(() => duplicate(n)) },
      {
        label: 'Copy the text',
        icon: 'clipboard',
        onPress: settled(() => {
          const { title, body } = fresh(n);
          Clipboard.setStringAsync([title, body].filter(Boolean).join('\n\n')).then(() => toast('Copied'), () => {});
        }),
      },
      'separator',
      { label: 'Delete note', icon: 'trash-2', danger: true, keys: '⌫', onPress: settled(() => remove(n)) },
    ]);
  };

  const folderMenu = (f: Folder, at: Anchor) => {
    const ids = folderSubtree(folders, f.id);
    const inside = notes.filter((n) => n.folderId && ids.has(n.folderId)).length;
    const subs = ids.size - 1;
    const removeIt = () => undoable(`Deleted ${f.name}`, () => removeFolder(f.id), { toast: true });
    const holds = [
      inside ? `${inside} ${inside === 1 ? 'note' : 'notes'}` : '',
      subs ? `${subs} ${subs === 1 ? 'folder' : 'folders'}` : '',
    ].filter(Boolean);
    openMenu(at, [
      {
        label: 'New note here',
        icon: 'edit-3',
        onPress: () => {
          let id = '';
          undoable('New note', () => {
            id = addNote({ folderId: f.id });
          });
          useDesk.getState().setNotesScope({ folderId: f.id });
          show(id, true);
        },
      },
      { label: 'New folder inside', icon: 'folder-plus', onPress: () => router.push({ pathname: '/folder', params: { parentId: f.id } }) },
      { label: 'Edit folder', icon: 'edit-2', onPress: () => router.push({ pathname: '/folder', params: { id: f.id } }) },
      'separator',
      {
        label: 'Delete folder',
        icon: 'trash-2',
        danger: true,
        onPress: () =>
          holds.length
            ? ask(`Delete “${f.name}”?`, `The ${holds.join(' and ')} inside will be deleted too.`, [
                { text: 'Delete', style: 'destructive', onPress: removeIt },
                { text: 'Cancel', style: 'cancel' },
              ])
            : removeIt(),
      },
    ]);
  };

  return { noteMenu, folderMenu, remove, duplicate, moveTo, moveEntries };
}
