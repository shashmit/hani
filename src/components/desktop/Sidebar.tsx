import { Feather } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { useMemo, type ComponentProps, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BLOCKS } from '@/blocks';
import { HazelFace } from '@/components/mascot/HazelFace';
import { useNoteActions } from '@/components/notes/useNoteActions';
import type { Anchor } from '@/lib/deskMenu';
import { addDays, dateKey, isSameMonth } from '@/lib/format';
import { contextMenuProps } from '@/lib/useDesktop';
import { flattenCollections, isLive, scopeKey, useBookmarks, type BookmarkScope } from '@/store/bookmarks';
import { useDesk, type BlockKey } from '@/store/desk';
import { useExpenses } from '@/store/expenses';
import { orderBlocks, useLayout } from '@/store/layout';
import { folderLook, folderSubtree, useNotes, type Folder } from '@/store/notes';
import { useTasks } from '@/store/tasks';
import { colors, fonts, themed } from '@/theme';

import { useBookmarkActions } from '../bookmarks/useBookmarkActions';
import { atHome, goTo, keysOf } from './commands';
import { DeskIconButton } from './controls';
import { desk, deskType, DRAG_REGION, LIGHTS_W, R, RAIL_W, SIDEBAR_W, TOP_CLEAR } from './frame';

type Icon = ComponentProps<typeof Feather>['name'];
type Hover = { hovered?: boolean };

/**
 * The window's left edge: the blocks, and under the open block the narrower places inside it.
 * A block's own row is its whole view (every entry, today, all links, all notes), so nothing
 * under it repeats that. Exactly one row is filled: where you are. Right-click a
 * collection or folder for more. Folds down to a strip of icons.
 */
export function Sidebar({
  settings = false,
  block,
}: {
  /** Settings is open: its row is the lit one, and no block is. */
  settings?: boolean;
  /** The block a full page belongs to, if it isn't the one the window is on. */
  block?: string;
}) {
  const order = useLayout((s) => s.order);
  const rail = useLayout((s) => s.railOnly);
  const setRail = useLayout((s) => s.setRailOnly);
  const blocks = useMemo(() => orderBlocks(BLOCKS, order), [order]);
  const picked = useDesk((s) => s.block);
  const current = settings ? null : (block ?? picked ?? blocks[0].key);
  const counts = useCounts();
  const childIsCurrent = useChildIsCurrent();
  const atRoot = usePathname() === '/';

  const openSettings = () => {
    if (!settings) router.push('/settings');
  };
  // Pressing the open block's own row goes back to its first view.
  const press = (key: BlockKey) => {
    if (key === current && atRoot) toRoot(key);
    goTo(key);
  };

  if (rail) {
    return (
      <View style={[styles.root, { width: RAIL_W }]}>
        <View style={styles.clear} {...DRAG_REGION} />
        <View style={styles.railBody}>
          {blocks.map((b) => {
            const on = b.key === current;
            return (
              <Pressable
                key={b.key}
                onPress={() => press(b.key as BlockKey)}
                style={({ hovered }: Hover) => [styles.railItem, hovered && !on && styles.hover, on && styles.on]}
                accessibilityRole="tab"
                aria-selected={on}
                accessibilityLabel={b.title}
              >
                <Feather name={b.icon} size={18} color={on ? colors.cream : colors.inkSoft} />
              </Pressable>
            );
          })}
        </View>
        <View style={styles.railFoot}>
          <Pressable
            onPress={openSettings}
            style={({ hovered }: Hover) => [styles.railItem, hovered && !settings && styles.hover, settings && styles.on]}
            accessibilityRole="button"
            accessibilityLabel="Settings"
          >
            <Feather name="settings" size={18} color={settings ? colors.cream : colors.inkSoft} />
          </Pressable>
          <DeskIconButton icon="sidebar" label="Show the sidebar" keys={keysOf('sidebar')} onPress={() => setRail(false)} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { width: SIDEBAR_W }]}>
      <View style={[styles.clear, styles.clearRow]} {...DRAG_REGION}>
        <View style={styles.brand} pointerEvents="none">
          <HazelFace size={22} />
          <Text style={styles.logo}>hani</Text>
        </View>
        <DeskIconButton icon="sidebar" label="Hide the sidebar" keys={keysOf('sidebar')} onPress={() => setRail(true)} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.nav} showsVerticalScrollIndicator={false}>
        {blocks.map((b, i) => {
          const key = b.key as BlockKey;
          const open = key === current;
          const on = open && !childIsCurrent[key];
          return (
            <View key={key}>
              <Pressable
                onPress={() => press(key)}
                style={({ hovered }: Hover) => [styles.row, hovered && !on && styles.hover, on && styles.on]}
                accessibilityRole="tab"
                aria-selected={open}
                accessibilityLabel={`${b.title}, ${keysOf(`go-${key}`)}`}
              >
                {({ hovered }: Hover) => (
                  <>
                    <Feather name={b.icon} size={16} color={on ? colors.cream : open ? colors.ink : colors.inkSoft} />
                    <Text style={[styles.rowText, on && styles.textOn]}>{b.title}</Text>
                    <Text style={[styles.count, on && styles.textOn]}>
                      {hovered && !open ? keysOf(`go-${key}`) : counts[key] || ''}
                    </Text>
                  </>
                )}
              </Pressable>
              {/* Money's places are in its side column, with what each has left. */}
              {open && key !== 'money' && (
                <View style={[styles.subs, i === blocks.length - 1 && styles.subsLast]}>
                  {key === 'tasks' && <TaskSubs />}
                  {key === 'bookmarks' && <BookmarkSubs />}
                  {key === 'notes' && <NoteSubs />}
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.foot}>
        <Pressable
          onPress={openSettings}
          style={({ hovered }: Hover) => [styles.row, hovered && !settings && styles.hover, settings && styles.on]}
          accessibilityRole="button"
          aria-current={settings || undefined}
          accessibilityLabel="Settings"
        >
          <Feather name="settings" size={16} color={settings ? colors.cream : colors.inkSoft} />
          <Text style={[styles.rowText, settings && styles.textOn]}>Settings</Text>
          <Text style={[styles.count, settings && styles.textOn]}>{keysOf('settings')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Takes a block to its first view. */
function toRoot(block: BlockKey) {
  const d = useDesk.getState();
  d.setQuery(block, '');
  // In Notes the selected note is the open one: it stays open.
  if (block !== 'notes') d.select(block, null);
  if (block === 'money') d.setPlaceId(null);
  else if (block === 'notes') d.setNotesScope('all');
  else if (block === 'bookmarks') useBookmarks.getState().setScope('all');
  else {
    d.setTasksView('day');
    useTasks.getState().setSelectedDate(dateKey());
  }
}

/** Whether one of the places inside a block is where you are. If not, the block's own row is. */
function useChildIsCurrent(): Record<BlockKey, boolean> {
  const day = useTasks((s) => s.selectedDate);
  const view = useDesk((s) => s.tasksView);
  const late = useOverdue();
  const notesScope = useDesk((s) => s.notesScope);
  const scope = useBookmarks((s) => s.scope);
  return {
    money: false,
    tasks: view === 'overdue' ? late > 0 : day === addDays(dateKey(), 1),
    bookmarks: scope !== 'all' && scope !== 'home',
    notes: notesScope !== 'all',
  };
}

const useOverdue = () => {
  const tasks = useTasks((s) => s.tasks);
  const today = dateKey();
  return useMemo(() => tasks.filter((t) => !t.parentId && !t.done && t.date < today).length, [tasks, today]);
};

/** The number beside each closed block: what is waiting there. */
function useCounts(): Record<BlockKey, number> {
  const expenses = useExpenses((s) => s.expenses);
  const tasks = useTasks((s) => s.tasks);
  const bookmarks = useBookmarks((s) => s.bookmarks);
  const notes = useNotes((s) => s.notes);
  return useMemo(() => {
    const today = dateKey();
    return {
      money: expenses.filter((e) => isSameMonth(e.createdAt)).length,
      tasks: tasks.filter((t) => !t.parentId && !t.done && t.date <= today).length,
      bookmarks: bookmarks.filter(isLive).length,
      notes: notes.length,
    };
  }, [expenses, tasks, bookmarks, notes]);
}

function TaskSubs() {
  const tasks = useTasks((s) => s.tasks);
  const selected = useTasks((s) => s.selectedDate);
  const setSelected = useTasks((s) => s.setSelectedDate);
  const view = useDesk((s) => s.tasksView);
  const setView = useDesk((s) => s.setTasksView);
  const { setQuery, select } = useDesk.getState();
  const late = useOverdue();
  const tomorrow = addDays(dateKey(), 1);
  const open = (day: string) => tasks.filter((t) => !t.parentId && !t.done && t.date === day).length;
  // As with the page's own day buttons: a search would still be covering the day.
  const leaveSearch = () => {
    setQuery('tasks', '');
    select('tasks', null);
  };
  const show = (day: string) => {
    leaveSearch();
    setView('day');
    setSelected(day);
  };
  const onDay = view === 'day';
  return (
    <>
      <Sub icon="sunrise" label="Tomorrow" count={open(tomorrow)} on={onDay && selected === tomorrow} onPress={() => show(tomorrow)} />
      {late > 0 && <Sub icon="alert-circle" label="Overdue" count={late} on={!onDay} onPress={() => (leaveSearch(), setView('overdue'))} />}
    </>
  );
}

function BookmarkSubs() {
  const { bookmarks, collections, scope, setScope, openCollections, toggleCollection } = useBookmarks();
  const { counts, collectionMenu } = useBookmarkActions();
  const live = useMemo(() => bookmarks.filter(isLive), [bookmarks]);
  const key = scopeKey(scope === 'home' ? 'all' : scope);
  const tree = useMemo(() => flattenCollections(collections), [collections]);
  const hasKids = useMemo(() => new Set(collections.map((c) => c.parentId).filter(Boolean)), [collections]);
  const byId = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);
  // A collection shows when every folder above it is unfolded.
  const visible = tree.filter(({ collection }) => {
    for (let p = collection.parentId; p; p = byId.get(p)?.parentId) if (!openCollections.includes(p)) return false;
    return true;
  });

  const system: { scope: BookmarkScope; icon: Icon; label: string; count: number }[] = [
    { scope: 'unsorted', icon: 'inbox', label: 'Unsorted', count: live.filter((b) => !b.collectionId).length },
    { scope: 'favorites', icon: 'star', label: 'Favorites', count: live.filter((b) => b.favorite).length },
    { scope: 'trash', icon: 'trash-2', label: 'Trash', count: bookmarks.length - live.length },
  ];

  return (
    <>
      {system.map((s) => (
        <Sub
          key={scopeKey(s.scope)}
          icon={s.icon}
          label={s.label}
          count={s.count}
          on={key === s.scope}
          onPress={() => setScope(s.scope)}
        />
      ))}
      <SubHead label="Collections" add="New collection" onAdd={() => router.push('/collection')} />
      {visible.length === 0 && <Text style={styles.none}>None yet</Text>}
      {visible.map(({ collection: c, depth }) => (
        <Sub
          key={c.id}
          icon={c.icon}
          tint={c.color}
          label={c.title}
          count={counts.get(c.id) ?? 0}
          on={key === c.id}
          indent={depth}
          open={hasKids.has(c.id) ? openCollections.includes(c.id) : undefined}
          onFold={() => toggleCollection(c.id)}
          onPress={() => setScope({ collectionId: c.id })}
          onMenu={(at) => collectionMenu(c, at)}
        />
      ))}
    </>
  );
}

/** The folder tree. A folder's row shows its notes in the list; its arrow folds it. */
function NoteSubs() {
  const { notes, folders, openFolders, toggleFolder } = useNotes();
  const scope = useDesk((s) => s.notesScope);
  const setScope = useDesk((s) => s.setNotesScope);
  const { folderMenu } = useNoteActions();
  const here = typeof scope === 'object' ? scope.folderId : scope;
  const pinned = notes.filter((n) => n.pinned).length;

  const inside = (parentId?: string) => folders.filter((f) => f.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name));
  const branch = (f: Folder, depth: number): ReactNode => {
    const kids = inside(f.id);
    const isOpen = openFolders.includes(f.id);
    const ids = folderSubtree(folders, f.id);
    return (
      <View key={f.id} style={styles.branch}>
        <Sub
          icon={folderLook(f).icon}
          tint={folderLook(f).color}
          label={f.name}
          count={notes.filter((n) => n.folderId && ids.has(n.folderId)).length}
          indent={depth}
          on={here === f.id}
          open={kids.length ? isOpen : undefined}
          onFold={() => toggleFolder(f.id)}
          onPress={() => setScope({ folderId: f.id })}
          onMenu={(at) => folderMenu(f, at)}
        />
        {isOpen && kids.map((k) => branch(k, depth + 1))}
      </View>
    );
  };

  return (
    <>
      {(pinned > 0 || here === 'pinned') && (
        <Sub icon="bookmark" label="Pinned" count={pinned} on={here === 'pinned'} onPress={() => setScope('pinned')} />
      )}
      <SubHead label="Folders" add="New folder" onAdd={() => router.push('/folder')} />
      {folders.length === 0 && <Text style={styles.none}>None yet</Text>}
      {inside().map((f) => branch(f, 0))}
    </>
  );
}

function SubHead({ label, add, onAdd }: { label: string; add?: string; onAdd?: () => void }) {
  return (
    <View style={styles.subHead}>
      <Text style={styles.subLabel}>{label}</Text>
      {add && onAdd && <DeskIconButton icon="plus" label={add} size={24} onPress={onAdd} />}
    </View>
  );
}

function Sub({
  icon,
  tint,
  label,
  count,
  on = false,
  indent = 0,
  open,
  onFold,
  onPress,
  onMenu,
}: {
  icon?: Icon;
  /** The icon sits on a tile of this colour. */
  tint?: string;
  label: string;
  count?: number;
  on?: boolean;
  indent?: number;
  /** Set on rows that hold others: whether they show. */
  open?: boolean;
  onFold?: () => void;
  onPress: () => void;
  onMenu?: (at: Anchor) => void;
}) {
  // From a full page (settings, a note) a place leads home to it.
  const go = () => atHome(onPress);
  return (
    <View>
      <Pressable
        onPress={go}
        style={({ hovered }: Hover) => [styles.sub, { paddingLeft: 24 + indent * 14 }, hovered && !on && styles.hover, on && styles.on]}
        accessibilityRole="button"
        aria-current={on || undefined}
        aria-expanded={open}
        accessibilityLabel={label}
        {...(onMenu ? contextMenuProps(onMenu) : null)}
      >
        <View style={styles.mark}>
          {icon && tint ? (
            <View style={[styles.swatch, { backgroundColor: tint }, on && styles.swatchOn]}>
              <Feather name={icon} size={11} color="#FFF4DF" />
            </View>
          ) : icon ? (
            <Feather name={icon} size={14} color={on ? colors.cream : colors.inkSoft} />
          ) : null}
        </View>
        <Text style={[styles.subText, on && styles.subTextOn]} numberOfLines={1}>
          {label}
        </Text>
        {count ? <Text style={[styles.subCount, on && styles.textOn]}>{count}</Text> : null}
      </Pressable>
      {open !== undefined && (
        <Pressable
          onPress={onFold}
          style={({ hovered }: Hover) => [styles.fold, { left: 5 + indent * 14 }, hovered && !on && styles.hover]}
          accessibilityRole="button"
          accessibilityLabel={`${open ? 'Fold' : 'Unfold'} ${label}`}
        >
          <Feather name={open ? 'chevron-down' : 'chevron-right'} size={13} color={on ? colors.cream : colors.inkSoft} />
        </Pressable>
      )}
    </View>
  );
}

const styles = themed((colors) => StyleSheet.create({
  root: { paddingBottom: 10, backgroundColor: colors.chip, borderRightWidth: 1, borderRightColor: colors.line },
  scroll: { flex: 1 },
  clear: { height: TOP_CLEAR },
  clearRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: LIGHTS_W - 4, paddingRight: 8 },
  hover: { backgroundColor: desk.hover },
  /** Where you are. One row in the sidebar has it. */
  on: { backgroundColor: colors.forest },
  textOn: { color: colors.cream },

  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  logo: { fontFamily: fonts.display, fontSize: 17, lineHeight: 22, color: colors.ink },
  nav: { paddingHorizontal: 10, paddingTop: 6, paddingBottom: 12, gap: 2 },
  row: { height: 30, borderRadius: R.row, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 9 },
  rowText: { ...deskType.rowStrong, flex: 1, color: colors.ink },
  count: { ...deskType.head, fontVariant: ['tabular-nums'], color: colors.inkSoft },

  // Places inside the open block, under its row.
  subs: { marginTop: 2, marginBottom: 10, gap: 1 },
  subsLast: { marginBottom: 0 },
  branch: { gap: 1 },
  sub: { height: 28, borderRadius: R.row, flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 9 },
  mark: { width: 18, alignItems: 'center' },
  swatch: { width: 18, height: 18, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { boxShadow: `0 0 0 1px ${colors.cream}66` },
  subText: { ...deskType.row, flex: 1, fontSize: 13, color: colors.ink },
  subTextOn: { fontFamily: fonts.semibold, color: colors.cream },
  subCount: { ...deskType.key, fontVariant: ['tabular-nums'], color: colors.inkSoft },
  fold: { position: 'absolute', top: 5, width: 18, height: 18, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  subHead: { flexDirection: 'row', alignItems: 'center', height: 30, marginTop: 4, paddingLeft: 9, paddingRight: 4 },
  subLabel: { ...deskType.head, flex: 1, color: colors.inkSoft },
  none: { ...deskType.meta, color: colors.inkSoft, paddingLeft: 24, paddingVertical: 4 },

  foot: { paddingHorizontal: 10 },

  railBody: { flex: 1, alignItems: 'center', gap: 4, paddingTop: 6 },
  railItem: { width: 42, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  railFoot: { alignItems: 'center', gap: 6 },
}));
