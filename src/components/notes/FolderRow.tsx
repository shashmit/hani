import { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ask } from '@/lib/ask';
import { haptics } from '@/lib/haptics';
import { openPage } from '@/lib/openPage';
import { rowActions } from '@/lib/rowActions';
import { undoable } from '@/lib/undo';
import { contextMenuProps } from '@/lib/useDesktop';
import { openFolder, useHome } from '@/store/home';
import { folderLook, folderSubtree, useNotes, type Folder } from '@/store/notes';
import { colors, themed, type } from '@/theme';

import { night } from './night';
import { newNote } from './NoteRow';

export const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** The folders right inside `parentId`, or the top ones. */
export const foldersIn = (folders: Folder[], parentId?: string) =>
  folders.filter((f) => f.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name));

/** What can be done with a folder: by holding its row, and from the button on its page. */
export function folderMenu(folder: Folder) {
  const { folders, notes, removeFolder } = useNotes.getState();
  const ids = folderSubtree(folders, folder.id);
  const count = notes.filter((n) => n.folderId && ids.has(n.folderId)).length;

  const remove = () => {
    const run = () => {
      // Its page makes way for the one it was opened from.
      const { folder: at } = useHome.getState();
      if (at && ids.has(at)) openFolder(folder.parentId ?? null);
      undoable(`Deleted ${folder.name}`, () => removeFolder(folder.id), { toast: true });
    };
    const holds = [count > 0 && plural(count, 'note'), ids.size > 1 && plural(ids.size - 1, 'folder')].filter(Boolean);
    if (holds.length === 0) return run();
    ask(`Delete “${folder.name}”?`, `The ${holds.join(' and ')} inside will be deleted too.`, [
      { text: 'Delete', style: 'destructive', onPress: run },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };
  const newInside = () => {
    // So the new one is in view when its form closes.
    openFolder(folder.id);
    openPage({ pathname: '/folder', params: { parentId: folder.id } });
  };
  const edit = () => openPage({ pathname: '/folder', params: { id: folder.id } });
  const write = () => newNote(folder.id);
  return {
    actions: [
      { label: 'New note here', run: write },
      { label: 'New folder inside', run: newInside },
      { label: 'Edit folder', run: edit },
      { label: 'Delete folder', run: remove },
    ],
    show: () =>
      ask(folder.name, undefined, [
        { text: 'New note here', onPress: write },
        { text: 'New folder inside', onPress: newInside },
        { text: 'Edit folder', onPress: edit },
        { text: 'Delete folder', style: 'destructive', onPress: remove },
        { text: 'Cancel', style: 'cancel' },
      ]),
  };
}

/** Phone: a folder in a list. Tapping opens its page, as a collection of links does. */
export function FolderRow({ folder }: { folder: Folder }) {
  const { folders, notes } = useNotes();
  const ids = folderSubtree(folders, folder.id);
  const look = folderLook(folder);
  const menu = () => {
    haptics.hold();
    folderMenu(folder).show();
  };
  return (
    <Row
      icon={look.icon}
      color={look.color}
      name={folder.name}
      // Counted all the way down.
      count={notes.filter((n) => n.folderId && ids.has(n.folderId)).length}
      label={`Folder ${folder.name}`}
      onPress={() => openFolder(folder.id)}
      onMenu={menu}
      actions={rowActions(
        ['New note here', 'New folder inside', 'Edit folder', 'Delete folder'].map((label) => ({
          label,
          run: () => folderMenu(folder).actions.find((a) => a.label === label)?.run(),
        })),
      )}
    />
  );
}

/** The notes in no folder, as the last entry of the list. */
export function LooseRow({ count }: { count: number }) {
  return <Row icon="file-text" name="Not in a folder" count={count} label="Not in a folder" onPress={() => openFolder('loose')} />;
}

function Row({
  icon,
  color,
  name,
  count,
  label,
  onPress,
  onMenu,
  actions,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  /** Without one it isn't a folder of yours, and its icon stays plain. */
  color?: string;
  name: string;
  count: number;
  label: string;
  onPress: () => void;
  onMenu?: () => void;
  actions?: object;
}) {
  return (
    <View>
      <Pressable
        onPress={() => {
          haptics.tick();
          onPress();
        }}
        onLongPress={onMenu}
        {...(onMenu && contextMenuProps(onMenu))}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${plural(count, 'note')}`}
        {...actions}
      >
        <View style={[styles.icon, { backgroundColor: color ?? night().wash }]}>
          <Feather name={icon} size={18} color={colors.cream} />
        </View>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.count}>{count === 0 ? 'Empty' : plural(count, 'note')}</Text>
        <Feather name="chevron-right" size={18} color={night().soft} />
      </Pressable>
    </View>
  );
}

const styles = themed(() => {
  const g = night();
  return StyleSheet.create({
    pressed: { opacity: 0.6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60 },
    icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    // Folder names are your words: Inter Tight, not the display face.
    name: { flex: 1, minWidth: 0, ...type.item, fontSize: 16.5, color: g.ink },
    count: { ...type.numeric, fontSize: 13.5, color: g.soft },
  });
});
