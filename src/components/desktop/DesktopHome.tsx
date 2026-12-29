import { Feather } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BLOCKS, type BlockDef } from '@/blocks';
import { scopeLook } from '@/components/bookmarks/meta';
import { DockedPanel } from '@/components/SidePanel';
import { ask } from '@/lib/ask';
import { currentSummary, isEmpty, whenLoaded } from '@/lib/backup';
import { importBackup } from '@/lib/backupActions';
import { BlockActive, BlockSpace } from '@/lib/blockSpace';
import { useBookmarks } from '@/store/bookmarks';
import { useDesk, type BlockKey } from '@/store/desk';
import { useExpenses } from '@/store/expenses';
import { orderBlocks, useLayout } from '@/store/layout';
import { useNotes } from '@/store/notes';
import { usePrefs } from '@/store/prefs';
import { colors, themed } from '@/theme';

import { compose, keysOf } from './commands';
import { DeskButton, DeskIconButton, fieldBox } from './controls';
import { DeskBlock, toggleSide, useWorkspaceWidth } from './DeskSplit';
import { CONTROL_H, deskType, DRAG_REGION, PAGE_PAD, R, SIDE_MIN, TOOLBAR_H } from './frame';
import { Sidebar } from './Sidebar';

/** Nothing floats over a desktop page, so lists only need a little room at the bottom. */
const SPACE = { bottom: 24 };

/**
 * Desktop home, laid out like a desktop app: a quiet sidebar (blocks, and the open block's
 * own places) and a flat workspace with one toolbar. The phone's colour bands stay on the
 * phone; here colour is kept for data, the current place and the one add button.
 * Shortcuts, menus and the command box live in <DeskHost />, which is there on every page.
 */
export function DesktopHome() {
  // Same block order the user set on this device.
  const order = useLayout((st) => st.order);
  const blocks = useMemo(() => orderBlocks(BLOCKS, order), [order]);
  const current = useDesk((st) => st.block);
  const index = Math.max(0, blocks.findIndex((b) => b.key === current));
  useStaleScopes();

  // First launch with nothing saved: offer to bring a stash over from a backup. This is
  // the desktop's whole welcome (the phone has its tour), so it is only asked once.
  useEffect(() => {
    let live = true;
    whenLoaded().then(() => {
      const { onboarded, setOnboarded } = usePrefs.getState();
      if (!live || onboarded) return;
      setOnboarded(true);
      if (!isEmpty(currentSummary())) return;
      ask('Welcome to hani', 'Everything you add stays on this computer. Moving in from another device? Bring your stash over from a backup file. You can also do this later in Settings.', [
        { text: 'Restore a backup', onPress: () => void importBackup() },
        { text: 'Start fresh', style: 'cancel' },
      ]);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <View style={styles.root}>
      <Sidebar />
      <View style={styles.work}>
        <Toolbar block={blocks[index]} />
        <View style={styles.stage}>
          {blocks.map((b, i) => (
            <Pane key={b.key} block={b} active={i === index} />
          ))}
        </View>
      </View>
    </View>
  );
}

/** A place or folder that is gone (deleted here, or by sync) stops filtering its list. */
function useStaleScopes() {
  const { placeId, setPlaceId, notesScope, setNotesScope } = useDesk();
  const folderId = typeof notesScope === 'object' ? notesScope.folderId : null;
  const noPlace = useExpenses((s) => placeId !== null && !s.places.some((p) => p.id === placeId));
  const noFolder = useNotes((s) => folderId !== null && !s.folders.some((f) => f.id === folderId));
  useEffect(() => {
    if (noPlace) setPlaceId(null);
  }, [noPlace, setPlaceId]);
  useEffect(() => {
    if (noFolder) setNotesScope('all');
  }, [noFolder, setNotesScope]);
}

/** Drags the window, names the block, and holds its search and its one add button. */
function Toolbar({ block }: { block: BlockDef }) {
  const key = block.key as BlockKey;
  const wide = useWorkspaceWidth() >= SIDE_MIN;
  const { sideOpen, sideOver, noteListOpen } = useDesk();
  const showing = key === 'notes' ? noteListOpen : wide ? sideOpen : sideOver;
  return (
    <View style={styles.toolbar} {...DRAG_REGION}>
      <Text accessibilityRole="header" style={styles.title} numberOfLines={1} pointerEvents="none">
        {block.title}
      </Text>
      <Search key={key} block={key} width={wide ? 220 : 180} />
      <DeskIconButton
        icon={key === 'notes' ? 'list' : 'columns'}
        label={key === 'notes' ? (showing ? 'Hide the note list' : 'Show the note list') : showing ? 'Hide the side column' : 'Show the side column'}
        keys={keysOf('side')}
        on={showing}
        onPress={() => toggleSide(key)}
      />
      <DeskButton label={block.addLabel} icon="plus" keys={keysOf('new')} kind="honey" onPress={() => compose(key)} />
    </View>
  );
}

/** What the search field looks through, by name. */
function useSearchName(block: BlockKey) {
  const scope = useBookmarks((s) => s.scope);
  const collections = useBookmarks((s) => s.collections);
  const notesScope = useDesk((s) => s.notesScope);
  const folders = useNotes((s) => s.folders);
  if (block === 'bookmarks') return scope === 'home' || scope === 'all' ? 'bookmarks' : scopeLook(scope, collections).name;
  if (block === 'notes' && typeof notesScope === 'object') return folders.find((f) => f.id === notesScope.folderId)?.name ?? 'notes';
  return notesScope === 'pinned' && block === 'notes' ? 'pinned notes' : block;
}

function Search({ block, width }: { block: BlockKey; width: number }) {
  const query = useDesk((s) => s.query[block] ?? '');
  const { setQuery, signal } = useDesk.getState();
  const [focused, setFocused] = useState(false);
  const label = `Search ${useSearchName(block)}`;

  const onKey = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      if (query) setQuery(block, '');
      else {
        (e.target as HTMLElement).blur();
        signal('list', block);
      }
    } else if (e.key === 'ArrowDown' || e.key === 'Enter') signal('list', block, 'first');
    else return;
    e.preventDefault();
  };

  return (
    <View style={[styles.search, { width }, fieldBox(focused)]}>
      <Feather name="search" size={13} color={colors.inkSoft} />
      <TextInput
        id="desk-search"
        value={query}
        onChangeText={(t) => setQuery(block, t)}
        onKeyPress={(e) => onKey(e as unknown as React.KeyboardEvent)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={label}
        placeholderTextColor={colors.muted}
        style={styles.searchInput}
        role="searchbox"
        accessibilityLabel={label}
        autoCorrect={false}
        spellCheck={false}
      />
      {query ? (
        <Pressable onPress={() => setQuery(block, '')} style={styles.searchClear} accessibilityRole="button" accessibilityLabel="Clear search">
          <Feather name="x" size={13} color={colors.inkSoft} />
        </Pressable>
      ) : focused ? null : (
        <Text style={styles.searchKey} pointerEvents="none">
          {keysOf('search')}
        </Text>
      )}
    </View>
  );
}

/** One block's page. All of them stay mounted (scroll, filters and what you were typing survive a switch). */
function Pane({ block, active }: { block: BlockDef; active: boolean }) {
  const width = useWorkspaceWidth();
  const { Component } = block;
  return (
    <View style={[styles.pane, !active && styles.hidden]} aria-hidden={!active}>
      <DeskBlock.Provider value={block.key as BlockKey}>
        <BlockActive.Provider value={active}>
          <BlockSpace.Provider value={SPACE}>
            {block.key === 'money' ? (
              // Money's page may be the phone's, which expects its side panel to be there.
              <DockedPanel at={0} width={width}>
                <Component />
              </DockedPanel>
            ) : (
              <Component />
            )}
          </BlockSpace.Provider>
        </BlockActive.Provider>
      </DeskBlock.Provider>
    </View>
  );
}

const styles = themed((colors) => StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', backgroundColor: colors.ground },
  work: { flex: 1, minWidth: 0 },
  toolbar: {
    height: TOOLBAR_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: PAGE_PAD,
    paddingRight: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  title: { ...deskType.title, flex: 1, color: colors.ink },
  search: { height: CONTROL_H, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 8, paddingRight: 4, borderRadius: R.control },
  searchInput: { ...deskType.row, flex: 1, minWidth: 0, fontSize: 13, color: colors.ink, padding: 0, height: CONTROL_H - 2 },
  searchClear: { width: 20, height: 20, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  searchKey: { ...deskType.key, color: colors.muted, paddingRight: 4 },
  stage: { flex: 1 },
  pane: StyleSheet.absoluteFill as object,
  hidden: { display: 'none' },
}));
