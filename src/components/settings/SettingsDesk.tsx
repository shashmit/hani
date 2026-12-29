import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BLOCKS } from '@/blocks';
import { importFromFile } from '@/components/bookmarks/importFromFile';
import { plural, SORTS, VIEWS } from '@/components/bookmarks/meta';
import { DeskButton, DeskIconButton, DeskSegments, DeskSelect } from '@/components/desktop/controls';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { BLEED, desk, deskType, keyLabel, R, ROW_H } from '@/components/desktop/frame';
import { bringOverdue } from '@/components/tasks/taskActions';
import { ask } from '@/lib/ask';
import { exportBackup, importBackup } from '@/lib/backupActions';
import { CURRENCIES, currencyInfo, dateKey, formatMoney } from '@/lib/format';
import { undoable } from '@/lib/undo';
import { isLive, useBookmarks, type BookmarkView } from '@/store/bookmarks';
import { useExpenses } from '@/store/expenses';
import { orderBlocks, useLayout } from '@/store/layout';
import { useNotes } from '@/store/notes';
import { usePrefs, type ThemePref } from '@/store/prefs';
import { useTasks } from '@/store/tasks';
import { restoreStash, syncNow, useSync } from '@/sync';
import { colors, isDark, themed, THEMES, themeNamed, type Palette } from '@/theme';

import { ago, askTurnOffSync, SECTIONS, SYNC_WORD, type SectionKey } from './shared';

type Hover = { hovered?: boolean };

const MODES: { key: ThemePref; label: string }[] = [
  { key: 'system', label: 'Auto' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

/** Settings on the desktop: the sections down the left, and plain rows with their control at the end. */
export function SettingsDesk() {
  const [active, setActive] = useState<SectionKey>('general');
  const syncOn = useSync((s) => s.on);
  const nav = useRef<ComponentRef<typeof View>>(null);

  // One Tab stop: ↑ ↓ move between the sections.
  const keys = {
    onKeyDown: (e: React.KeyboardEvent) => {
      const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      const i = SECTIONS.findIndex((s) => s.key === active) + by;
      if (!SECTIONS[i]) return;
      setActive(SECTIONS[i].key);
      (nav.current as unknown as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]')[i]?.focus();
    },
  } as object;

  return (
    <DesktopPage settings title="Settings" maxWidth={1040}>
      <View style={styles.page}>
        <View style={styles.nav}>
          <View ref={nav} style={styles.navList} role="tablist" aria-orientation="vertical" aria-label="Sections" {...keys}>
            {SECTIONS.map((s) => {
              const on = active === s.key;
              return (
                <Pressable
                  key={s.key}
                  onPress={() => setActive(s.key)}
                  tabIndex={on ? 0 : -1}
                  style={({ hovered }: Hover) => [styles.navRow, hovered && !on && styles.hover, on && styles.navOn]}
                  role="tab"
                  aria-selected={on}
                  aria-label={s.title}
                >
                  <Feather name={s.icon} size={15} color={on ? colors.ink : colors.inkSoft} />
                  <Text style={[styles.label, on && styles.strong]}>{s.title}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.meta}>{syncOn ? 'No account. Only you hold the key.' : 'No account, no cloud. Everything stays on this computer.'}</Text>
        </View>
        <ScrollView key={active} style={styles.scroll} contentContainerStyle={styles.content}>
          {active === 'general' && <General />}
          {active === 'sync' && <Sync />}
          {active === 'money' && <Money />}
          {active === 'tasks' && <Tasks />}
          {active === 'bookmarks' && <Bookmarks />}
          {active === 'notes' && <Notes />}
        </ScrollView>
      </View>
    </DesktopPage>
  );
}

// ---- Sections ----

function General() {
  const { theme, setTheme, palette, setPalette } = usePrefs();
  const { order, setOrder } = useLayout();
  const blocks = orderBlocks(BLOCKS, order);
  const now = themeNamed(palette);
  const move = (i: number, by: number) => {
    const keys = blocks.map((b) => b.key);
    [keys[i], keys[i + by]] = [keys[i + by], keys[i]];
    setOrder(keys);
  };
  return (
    <>
      <Row label="Light or dark" meta="Auto follows this computer">
        <View style={styles.modes}>
          <DeskSegments label="Light or dark" options={MODES} value={theme} onChange={(t) => setTheme(t as ThemePref)} />
        </View>
      </Row>
      <Block label="Colors">
        <View style={styles.swatches} role="radiogroup" aria-label="Colors">
          {THEMES.map((t) => (
            <Swatch key={t.key} look={isDark() ? t.dark : t.light} label={t.name} on={now.key === t.key} onPress={() => setPalette(t.key)} />
          ))}
        </View>
      </Block>
      <Block label="Order in the sidebar">
        {blocks.map((b, i) => (
          <View key={b.key} style={styles.order}>
            <Feather name={b.icon} size={15} color={colors.inkSoft} />
            <Text style={styles.label}>{b.title}</Text>
            <Text style={styles.key}>{keyLabel(`mod+${i + 1}`)}</Text>
            <View style={styles.arrows}>
              <DeskIconButton icon="arrow-up" size={24} label={`Move ${b.title} up`} disabled={i === 0} onPress={() => move(i, -1)} />
              <DeskIconButton icon="arrow-down" size={24} label={`Move ${b.title} down`} disabled={i === blocks.length - 1} onPress={() => move(i, 1)} />
            </View>
          </View>
        ))}
      </Block>
      <Row label="Back up" meta="Everything in one file, to keep safe or move to another device">
        <DeskButton label="Export…" onPress={exportBackup} />
      </Row>
      <Row label="Restore a backup" meta="Replaces what is on this computer with a backup file">
        <DeskButton label="Choose file…" onPress={() => void importBackup()} />
      </Row>
    </>
  );
}

function Sync() {
  const sync = useSync();
  if (!sync.on) {
    return (
      <>
        <Row label="Sync between devices" meta="Sealed on this computer with a key only you hold. No account.">
          <DeskButton label="Turn on…" onPress={() => router.push('/sync')} />
        </Row>
        <Row label="Join your stash" meta="Already syncing on another device? Enter its stash key.">
          <DeskButton label="Enter key…" onPress={() => router.push({ pathname: '/sync', params: { mode: 'join' } })} />
        </Row>
      </>
    );
  }
  const sendAgain = () => {
    restoreStash().catch((e) => ask("Couldn't send the stash", e instanceof Error ? e.message : 'Try again in a moment.', [{ text: 'OK', style: 'cancel' }]));
  };
  const lostKey = sync.problemKind === 'key';
  return (
    <>
      {sync.problem ? (
        <View style={styles.notice} role="alert">
          <Feather name={sync.status === 'waiting' ? 'wifi-off' : 'alert-triangle'} size={14} color={colors.danger} />
          <Text style={styles.label}>{sync.problem}</Text>
        </View>
      ) : null}
      <Row
        label={SYNC_WORD[sync.status]}
        meta={`Last synced ${ago(sync.lastSyncAt)}, ${sync.waiting} waiting to send. Sealed here, then sent to ${sync.server.replace(/^https?:\/\//, '')}`}
      >
        <DeskButton label={sync.status === 'syncing' ? 'Syncing…' : 'Sync now'} disabled={sync.status === 'syncing' || lostKey} onPress={() => void syncNow()} />
      </Row>
      {sync.problemKind === 'missing' && (
        <Row label="Put the stash back" meta="The server has no copy any more. Send what is on this computer up again.">
          <DeskButton label="Send" onPress={sendAgain} />
        </Row>
      )}
      <Row label="Stash key" meta="Add another device with it. Keep it in your password manager.">
        <DeskButton label="Show…" disabled={lostKey} onPress={() => router.push({ pathname: '/sync', params: { mode: 'key' } })} />
      </Row>
      <Row label="Turn off sync" meta="Everything stays on this computer">
        <DeskButton label="Turn off…" kind="danger" onPress={askTurnOffSync} />
      </Row>
    </>
  );
}

function Money() {
  const { currency, setCurrency, monthlyBudget, places, expenses } = useExpenses();
  const info = currencyInfo(currency);
  return (
    <>
      <Row label="Currency" meta="How amounts are written. Nothing is converted.">
        <DeskSelect
          label="Currency"
          value={`${info.code}, ${info.name}`}
          items={() => CURRENCIES.map((c) => ({ label: c.name, meta: c.code, checked: c.code === currency, onPress: () => setCurrency(c.code) }))}
        />
      </Row>
      <Row
        label="Budget and places"
        meta={`${monthlyBudget > 0 ? `${formatMoney(monthlyBudget, currency)} a month` : 'No budget'}, ${plural(places.length, 'place')}, ${plural(expenses.length, 'entry', 'entries')}`}
      >
        <DeskButton label="Edit…" onPress={() => router.push('/budget')} />
      </Row>
    </>
  );
}

function Tasks() {
  const tasks = useTasks((s) => s.tasks);
  const today = dateKey();
  const top = tasks.filter((t) => !t.parentId);
  const late = top.filter((t) => !t.done && t.date < today).length;
  const finished = top.filter((t) => t.done);
  const clear = () =>
    undoable(
      `Deleted ${plural(finished.length, 'finished task')}`,
      () => finished.forEach((t) => useTasks.getState().removeTask(t.id)),
      { toast: true },
    );
  return (
    <>
      <Row label="Unfinished tasks" meta={late ? `${plural(late, 'task')} from earlier days` : 'Nothing left behind'}>
        <DeskButton label="Bring to today" disabled={late === 0} onPress={() => bringOverdue(late)} />
      </Row>
      <Row label="Finished tasks" meta={finished.length ? `${plural(finished.length, 'task')}, with their sub-tasks` : 'None yet'}>
        <DeskButton label="Delete" kind="danger" disabled={finished.length === 0} onPress={clear} />
      </Row>
    </>
  );
}

function Bookmarks() {
  const { bookmarks, collections, view, sort, setView, setSort, emptyTrash } = useBookmarks();
  const live = bookmarks.filter(isLive).length;
  const trashed = bookmarks.length - live;
  const askEmpty = () =>
    ask('Empty Trash?', `${plural(trashed, 'link')} will be deleted for good.`, [
      { text: 'Empty Trash', style: 'destructive', onPress: emptyTrash },
      { text: 'Cancel', style: 'cancel' },
    ]);
  return (
    <>
      <Row label="Import links" meta="A CSV or JSON file. Raindrop exports work.">
        <DeskButton label="Choose file…" onPress={() => void importFromFile()} />
      </Row>
      <Row label="Show links as" meta={`${plural(live, 'link')} in ${plural(collections.length, 'collection')}`}>
        <View style={styles.modes}>
          <DeskSegments label="Show links as" options={VIEWS.map((v) => ({ key: v.view, label: v.label }))} value={view} onChange={(v) => setView(v as BookmarkView)} />
        </View>
      </Row>
      <Row label="Sort links">
        <DeskSelect
          label="Sort links"
          value={SORTS.find((s) => s.sort === sort)!.label}
          items={() => SORTS.map((s) => ({ label: s.label, icon: s.icon, checked: s.sort === sort, onPress: () => setSort(s.sort) }))}
        />
      </Row>
      <Row label="Trash" meta={trashed ? plural(trashed, 'deleted link') : 'Empty'}>
        <DeskButton label="Empty…" kind="danger" disabled={trashed === 0} onPress={askEmpty} />
      </Row>
    </>
  );
}

function Notes() {
  const { notes, folders, openFolders, toggleFolder } = useNotes();
  return (
    <Row label="Folders in the sidebar" meta={`${plural(notes.length, 'note')} in ${plural(folders.length, 'folder')}, ${openFolders.length ? `${openFolders.length} unfolded` : 'all folded'}`}>
      <DeskButton label="Fold all" disabled={openFolders.length === 0} onPress={() => openFolders.forEach((id) => toggleFolder(id, false))} />
    </Row>
  );
}

// ---- Parts ----

function Row({ label, meta, children }: { label: string; meta?: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.words}>
        <Text style={styles.label}>{label}</Text>
        {meta ? <Text style={styles.meta}>{meta}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** A setting too big to sit at the end of a row. */
function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.block}>
      <Text style={[styles.label, styles.blockLabel]}>{label}</Text>
      {children}
    </View>
  );
}

/** A colour theme: its ground, main colour and honey in one dot, and its name. */
function Swatch({ look, label, on, onPress }: { look: Palette; label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ hovered }: Hover) => [styles.swatch, hovered && !on && styles.hover, on && styles.swatchOn]} role="radio" aria-checked={on} aria-label={label}>
      <View style={[styles.swatchDot, { backgroundColor: look.ground }]}>
        <View style={[styles.half, { backgroundColor: look.forest }]} />
        <View style={[styles.half, { backgroundColor: look.honey }]} />
      </View>
      <Text style={[styles.label, on && styles.strong]}>{label}</Text>
    </Pressable>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    page: { flex: 1, flexDirection: 'row', gap: 40 },
    nav: { width: 176, paddingTop: 14, paddingBottom: 16, justifyContent: 'space-between', marginLeft: -BLEED },
    navList: { gap: 1 },
    navRow: { height: 30, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: BLEED, borderRadius: R.row },
    navOn: { backgroundColor: desk.selQuiet },
    hover: { backgroundColor: desk.hover },
    scroll: { flex: 1 },
    content: { maxWidth: 620, paddingTop: 8, paddingBottom: 32 },

    label: { ...deskType.row, color: colors.ink, flexShrink: 1 },
    strong: { fontFamily: deskType.rowStrong.fontFamily },
    meta: { ...deskType.meta, color: colors.inkSoft },
    key: { ...deskType.key, flex: 1, color: colors.inkSoft },

    row: { minHeight: 52, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 20, borderBottomWidth: 1, borderBottomColor: colors.line },
    words: { flex: 1, minWidth: 0, gap: 2 },
    block: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
    blockLabel: { marginBottom: 8 },
    modes: { width: 216 },

    swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    swatch: { height: 30, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: BLEED, paddingRight: 11, borderRadius: R.control, borderWidth: 1, borderColor: 'transparent' },
    swatchOn: { borderColor: desk.ring, backgroundColor: desk.sel },
    swatchDot: { width: 18, height: 18, borderRadius: 9, flexDirection: 'row', overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
    half: { flex: 1 },

    order: { height: ROW_H, flexDirection: 'row', alignItems: 'center', gap: 10 },
    arrows: { flexDirection: 'row', gap: 2 },
    notice: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, marginBottom: 4, borderRadius: R.control, backgroundColor: colors.dangerSoft },
  }),
);
