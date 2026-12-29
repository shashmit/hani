import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { PillButton } from '@/components/ui/PillButton';
import { Field, Sheet, useSheetInput, usePlaceholder } from '@/components/ui/Sheet';
import { haptics } from '@/lib/haptics';
import { undoable } from '@/lib/undo';
import { useIsDesktop } from '@/lib/useDesktop';
import { useSettledFocus } from '@/lib/useSettledFocus';
import { useDesk } from '@/store/desk';
import { FOLDER_COLORS, FOLDER_ICONS, folderLook, folderPath, useNotes, type FolderIcon } from '@/store/notes';
import { colors, themed } from '@/theme';

/** New notes folder (inside another with ?parentId=), or edit one with ?id=: its name, colour and icon. */
export default function FolderScreen() {
  const placeholder = usePlaceholder();
  const { id, parentId } = useLocalSearchParams<{ id?: string; parentId?: string }>();
  const { folders, addFolder, updateFolder } = useNotes();
  const editing = id ? folders.find((f) => f.id === id) : undefined;
  const nameRef = useSettledFocus(!editing);
  const desktop = useIsDesktop();
  const input = useSheetInput();
  const start = folderLook(editing ?? {});

  const [name, setName] = useState(editing?.name ?? '');
  const [color, setColor] = useState(start.color);
  const [icon, setIcon] = useState<FolderIcon>(start.icon);
  const inside = folderPath(folders, editing ? editing.parentId : parentId);

  const valid = name.trim().length > 0;
  const save = () => {
    if (!valid) return;
    const write = () => {
      if (editing) return updateFolder(editing.id, { name: name.trim(), icon, color });
      const made = addFolder(name.trim(), parentId, { icon, color });
      // The desktop shows the new folder, as it does a new collection.
      if (desktop) useDesk.getState().setNotesScope({ folderId: made });
    };
    if (desktop) undoable(editing ? `Edited ${name.trim()}` : `Added ${name.trim()}`, write);
    else write();
    haptics.confirm();
    router.back();
  };

  return (
    <Sheet
      kicker={inside.length ? `Notes / ${inside.map((f) => f.name).join(' / ')}` : 'Notes'}
      title={editing ? 'Edit folder' : 'New folder'}
      onSave={save}
      footer={<PillButton label={editing ? 'Save' : 'Create folder'} icon="check" disabled={!valid} onPress={save} />}
    >
      <View style={styles.nameRow}>
        <View style={[styles.badge, desktop && styles.badgeDesk, { backgroundColor: color }]}>
          <Feather name={icon} size={desktop ? 15 : 22} color={colors.cream} />
        </View>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Name, e.g. Ideas"
          placeholderTextColor={placeholder}
          style={[input, { flex: 1 }]}
          ref={nameRef}
          returnKeyType="done"
          onSubmitEditing={save}
        />
      </View>

      <Field label="Colour">
        <View style={styles.swatches}>
          {FOLDER_COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              style={[styles.swatch, desktop && styles.swatchDesk, { backgroundColor: c }, color === c && (desktop ? styles.swatchOnDesk : styles.swatchOn)]}
              accessibilityLabel={`Colour ${c}`}
              accessibilityState={{ selected: color === c }}
            />
          ))}
        </View>
      </Field>

      <Field label="Icon">
        <View style={styles.icons}>
          {FOLDER_ICONS.map((n) => (
            <Pressable
              key={n}
              onPress={() => setIcon(n)}
              style={[styles.icon, desktop && styles.iconDesk, icon === n && { backgroundColor: color }]}
              accessibilityLabel={`Icon ${n}`}
              accessibilityState={{ selected: icon === n }}
            >
              <Feather name={n} size={desktop ? 15 : 18} color={icon === n ? colors.cream : colors.ink} />
            </Pressable>
          ))}
        </View>
      </Field>
    </Sheet>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    badge: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
    swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    swatch: { width: 38, height: 38, borderRadius: 19 },
    swatchOn: { borderWidth: 3, borderColor: colors.surface, outlineWidth: 2, outlineColor: colors.ink },
    icons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    icon: {
      width: 46,
      height: 46,
      borderRadius: 16,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Desktop: the same parts at a desktop's size.
    badgeDesk: { width: 32, height: 32, borderRadius: 8 },
    swatchDesk: { width: 24, height: 24, borderRadius: 12 },
    swatchOnDesk: { borderWidth: 2, borderColor: colors.bg, boxShadow: `0 0 0 2px ${colors.ink}` },
    iconDesk: { width: 32, height: 32, borderRadius: 8 },
  }),
);
