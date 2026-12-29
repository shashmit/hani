import { Feather } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { closePalette } from '@/lib/deskMenu';
import { dayLabel, dayTitle, formatMoney, relativeDay } from '@/lib/format';
import { openLink } from '@/lib/openLink';
import { collectionPath, isLive, useBookmarks } from '@/store/bookmarks';
import type { BlockKey } from '@/store/desk';
import { CATEGORIES, useExpenses } from '@/store/expenses';
import { folderPath, useNotes } from '@/store/notes';
import { useTasks } from '@/store/tasks';
import { colors, themed } from '@/theme';

import { commands, openBlock, reveal, type Command } from './commands';
import { Fade } from './Fade';
import { desk, deskType, IS_MAC, keyLabel, R } from './frame';

type Row = {
  id: string;
  icon: ComponentProps<typeof Feather>['name'];
  tint?: string;
  title: string;
  meta?: string;
  keys?: string;
  run: () => void;
  /** Links: straight to the browser. */
  open?: () => void;
};
type Group = { title: string; rows: Row[] };

const MOST = 5;
const ROW = 34;

/** 0 starts with it, 1 a word starts with it, 2 has it somewhere, 3 only in the small print. */
function rank(q: string, title: string, rest = '') {
  const t = title.toLowerCase();
  if (t.startsWith(q)) return 0;
  const i = t.indexOf(q);
  if (i > 0) {
    for (let at = i; at !== -1; at = t.indexOf(q, at + 1)) if (/[^\p{L}\p{N}]/u.test(t[at - 1])) return 1;
    return 2;
  }
  return rest.toLowerCase().includes(q) ? 3 : -1;
}

function best<T>(list: T[], score: (item: T) => number, newest: (item: T) => number) {
  return list
    .map((item) => ({ item, s: score(item) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || newest(b.item) - newest(a.item))
    .slice(0, MOST)
    .map((x) => x.item);
}

const asRow = (c: Command): Row => ({ id: c.id, icon: c.icon, title: c.title, keys: c.keys && keyLabel(c.keys[0]), run: c.run });

/** ⌘K: everything in hani and everything it can do, by name. */
export function Palette() {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState(0);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [from] = useState(() => document.activeElement as HTMLElement | null);
  const expenses = useExpenses((s) => s.expenses);
  const places = useExpenses((s) => s.places);
  const currency = useExpenses((s) => s.currency);
  const tasks = useTasks((s) => s.tasks);
  const { bookmarks, collections, markOpened } = useBookmarks();
  const { notes, folders } = useNotes();
  const q = text.trim().toLowerCase();

  const groups = useMemo((): Group[] => {
    const list = commands().filter((c) => !c.hidden && (!c.when || c.when()));
    if (!q) {
      const block = openBlock();
      const own = list.filter((c) => c.group === block);
      return [
        { title: list.find((c) => c.id === `go-${block}`)?.title ?? 'Here', rows: own.map(asRow) },
        { title: 'Go to', rows: list.filter((c) => c.group === 'go' && c.id !== `go-${block}`).map(asRow) },
      ];
    }
    const show = (block: BlockKey, id: string) => () => reveal(block, id);
    const placeName = new Map(places.map((p) => [p.id, p.name]));
    return [
      { title: 'Commands', rows: best(list, (c) => rank(q, c.title, c.also), () => 0).map(asRow) },
      {
        title: 'Tasks',
        rows: best(tasks, (t) => rank(q, t.title), (t) => (t.done ? 0 : 1e14) + t.createdAt).map((t) => ({
          id: t.id,
          icon: t.done ? 'check-circle' : 'circle',
          title: t.title,
          meta: dayTitle(t.date),
          run: show('tasks', t.id),
        })),
      },
      {
        title: 'Expenses',
        rows: best(expenses, (e) => rank(q, e.title, `${placeName.get(e.placeId ?? '') ?? ''} ${CATEGORIES[e.category].label}`), (e) => e.createdAt).map((e) => ({
          id: e.id,
          icon: CATEGORIES[e.category].icon,
          tint: CATEGORIES[e.category].color,
          title: e.title,
          meta: `${dayLabel(e.createdAt)}  ·  ${formatMoney(e.amount, currency)}`,
          run: show('money', e.id),
        })),
      },
      {
        title: 'Links',
        rows: best(bookmarks.filter(isLive), (b) => rank(q, b.title, `${b.url} ${b.tags.join(' ')}`), (b) => b.createdAt).map((b) => ({
          id: b.id,
          icon: 'bookmark',
          title: b.title,
          meta: collectionPath(collections, b.collectionId).at(-1)?.title ?? b.domain,
          run: show('bookmarks', b.id),
          open: () => {
            markOpened(b.id);
            void openLink(b.url);
          },
        })),
      },
      {
        title: 'Notes',
        rows: best(notes, (n) => rank(q, n.title || 'Untitled', `${n.body} ${n.tags.join(' ')}`), (n) => n.updatedAt).map((n) => ({
          id: n.id,
          icon: 'file-text',
          title: n.title || 'Untitled',
          meta: folderPath(folders, n.folderId).at(-1)?.name ?? relativeDay(n.updatedAt),
          run: show('notes', n.id),
        })),
      },
    ];
  }, [q, expenses, places, currency, tasks, bookmarks, collections, notes, folders, markOpened]);

  const shown = groups.filter((g) => g.rows.length > 0);
  const rows = shown.flatMap((g) => g.rows);
  const at = Math.min(picked, rows.length - 1);

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    // The first row brings its heading along.
    if (at === 0) document.getElementById('palette-head-0')?.scrollIntoView({ block: 'nearest' });
    document.getElementById(`palette-${at}`)?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const close = () => {
    closePalette();
    if (from?.isConnected) from.focus({ preventScroll: true });
  };
  const run = (row: Row | undefined, open: boolean) => {
    if (!row) return;
    close();
    (open && row.open ? row.open : row.run)();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const mod = IS_MAC ? e.metaKey : e.ctrlKey;
    const k = e.key;
    if (k === 'Escape' || (mod && k.toLowerCase() === 'k')) close();
    else if (k === 'ArrowDown') setPicked(rows.length ? (at + 1) % rows.length : 0);
    else if (k === 'ArrowUp') setPicked(rows.length ? (at - 1 + rows.length) % rows.length : 0);
    else if (k === 'Enter') run(rows[at], mod);
    else if (k !== 'Tab') return;
    e.preventDefault();
  };

  let n = -1;
  return (
    <Fade style={styles.host}>
      <View
        style={StyleSheet.absoluteFill}
        {...({
          onMouseDown: (e: React.MouseEvent) => {
            e.preventDefault();
            close();
          },
        } as object)}
      />
      <View style={styles.box} role="dialog" aria-modal aria-label="Search everything">
        <View style={[styles.field, rows.length > 0 && styles.fieldLine]}>
          <Feather name="search" size={16} color={colors.inkSoft} />
          <TextInput
            ref={input}
            value={text}
            onChangeText={(t) => {
              setText(t);
              setPicked(0);
            }}
            onKeyPress={(e) => onKey(e as unknown as React.KeyboardEvent)}
            placeholder="Search everything, or type a command"
            placeholderTextColor={colors.muted}
            style={styles.input}
            autoCorrect={false}
            spellCheck={false}
            role="combobox"
            aria-expanded
            {...({ 'aria-controls': 'palette-list', 'aria-activedescendant': at >= 0 ? `palette-${at}` : undefined } as object)}
          />
        </View>
        {rows.length > 0 && (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
            <View id="palette-list" role={'listbox' as 'list'} aria-label="Results">
              {shown.map((g, gi) => (
                <View key={g.title}>
                  <Text id={`palette-head-${gi}`} style={[styles.head, gi > 0 && styles.headNext]}>
                    {g.title}
                  </Text>
                  {g.rows.map((r) => {
                    const i = ++n;
                    const on = i === at;
                    const mouse = {
                      onMouseMove: () => !on && setPicked(i),
                      onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
                      onClick: () => run(r, false),
                    } as object;
                    return (
                      <View key={r.id} id={`palette-${i}`} role="option" aria-selected={on} aria-label={r.title} {...mouse} style={[styles.row, on && { backgroundColor: desk.sel }]}>
                        <Feather name={r.icon} size={15} color={r.tint ?? colors.inkSoft} />
                        <Text style={styles.title} numberOfLines={1}>
                          {r.title}
                        </Text>
                        {r.meta ? (
                          <Text style={styles.meta} numberOfLines={1}>
                            {r.meta}
                          </Text>
                        ) : null}
                        {on && r.open ? (
                          <View
                            style={styles.open}
                            role="button"
                            aria-label="Open in the browser"
                            {...({
                              onClick: (e: React.MouseEvent) => {
                                e.stopPropagation();
                                run(r, true);
                              },
                            } as object)}
                          >
                            <Text style={styles.openText}>Open</Text>
                            <Text style={styles.keys}>{keyLabel('mod+⏎')}</Text>
                          </View>
                        ) : null}
                        {r.keys ? <Text style={styles.keys}>{r.keys}</Text> : null}
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        )}
        {rows.length === 0 && <Text style={styles.none}>{`Nothing matches “${text.trim()}”.`}</Text>}
      </View>
    </Fade>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    host: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 850, alignItems: 'center' },
    box: {
      position: 'absolute',
      top: '14%',
      width: 560,
      maxHeight: '70%',
      borderRadius: R.dialog,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: desk.pop,
      boxShadow: '0 24px 60px -12px rgba(0,0,0,.36)',
      overflow: 'hidden',
    },
    field: { height: 44, flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 15 },
    fieldLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
    input: { ...deskType.row, flex: 1, fontSize: 15, lineHeight: 20, color: colors.ink, padding: 0, height: 42 },
    scroll: { flexShrink: 1, flexGrow: 0 },
    list: { padding: 6 },
    head: { ...deskType.head, color: colors.inkSoft, paddingHorizontal: 9, paddingTop: 6, paddingBottom: 4 },
    headNext: { paddingTop: 10 },
    row: { height: ROW, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 9, borderRadius: R.row },
    title: { ...deskType.row, flex: 1, color: colors.ink },
    meta: { ...deskType.meta, color: colors.inkSoft, maxWidth: 200 },
    keys: { ...deskType.key, color: colors.inkSoft },
    open: { height: 22, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, borderRadius: 5, backgroundColor: colors.chip },
    openText: { ...deskType.head, color: colors.ink },
    none: { ...deskType.row, color: colors.inkSoft, paddingHorizontal: 15, paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.line },
  }),
);
