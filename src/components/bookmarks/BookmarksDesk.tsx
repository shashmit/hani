import { Feather } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { FlatList, StyleSheet, Text, View, type TextInput } from 'react-native';

import { DeskButton, DeskEmpty, DeskIconButton, DeskSelect } from '@/components/desktop/controls';
import { DeskRow, useDeskList } from '@/components/desktop/DeskList';
import { DeskSplit, showSide, useWorkspaceWidth } from '@/components/desktop/DeskSplit';
import { BLEED, deskType, PAGE_PAD, R, ROW2_H, SIDE_MIN, SIDE_W } from '@/components/desktop/frame';
import { ask, useDialog } from '@/lib/ask';
import { useBlockActive } from '@/lib/blockSpace';
import { overlayOpen, type MenuEntry } from '@/lib/deskMenu';
import {
  collectionPath,
  scopeKey,
  useBookmarks,
  type Bookmark,
  type BookmarkType,
  type Collection,
} from '@/store/bookmarks';
import { useDesk, useDeskSignal } from '@/store/desk';
import { tagCounts } from '@/store/notes';
import { colors, themed } from '@/theme';

import { askPurge, BookmarkInspector } from './BookmarkInspector';
import { BookmarkItem, Cover } from './BookmarkItem';
import { CollectionOverview } from './CollectionOverview';
import { LinkAddLine } from './LinkAddLine';
import { LINK_ORDER, linkMatches, linksIn, plural, scopeLook, shortDay, SORTS, TYPES, typeInfo, VIEWS } from './meta';
import { StarButton } from './Star';
import { useBookmarkActions } from './useBookmarkActions';

/** Narrower than this, the list drops its tags and dates. */
const ROOMY = 620;
/** Least width of a card, per view, and the space between two. */
const CARD_MIN = { cards: 300, grid: 168 };
const GAP = 12;

type Filter = { type: BookmarkType | null; tags: string[] };
const NONE: Filter = { type: null, tags: [] };

/**
 * Bookmarks on the desktop: one place's links in a list you can walk through, with the
 * selected link (or the place itself) in the side column. The sidebar is the way around.
 */
export function BookmarksDesk() {
  const { bookmarks, collections, view, sort, scope: raw, setScope, setView, setSort, emptyTrash } = useBookmarks();
  const { open, bookmarkMenu, trashMenu, trash: toTrash } = useBookmarkActions();
  const active = useBlockActive();
  const pathname = usePathname();
  const selected = useDesk((s) => s.selected.bookmarks ?? null);
  const query = useDesk((s) => s.query.bookmarks ?? '');
  const sideOpen = useDesk((s) => s.sideOpen);
  const { select, setQuery } = useDesk.getState();
  const workspace = useWorkspaceWidth();

  // The sidebar has the collections, so there is no home page: it opens on everything.
  useEffect(() => {
    if (raw === 'home') setScope('all');
  }, [raw, setScope]);
  const scope = raw === 'home' ? 'all' : raw;
  const place = scopeKey(scope);
  const inTrash = scope === 'trash';
  const here = typeof scope === 'string' ? undefined : collections.find((c) => c.id === scope.collectionId);

  // Each place starts clean: no search, no filters, nothing selected.
  const [filter, setFilter] = useState({ at: place, ...NONE });
  const { type, tags } = filter.at === place ? filter : NONE;
  const narrow = (p: Partial<Filter>) => setFilter({ type, tags, ...p, at: place });
  const cleared = useRef(place);
  useLayoutEffect(() => {
    if (cleared.current !== place) setQuery('bookmarks', '');
    cleared.current = place;
  }, [place, setQuery]);

  // ---- What shows ----

  const inPlace = useMemo(() => linksIn(scope, bookmarks, collections), [bookmarks, collections, scope]);
  const q = query.trim().toLowerCase();
  const searched = useMemo(() => (q ? inPlace.filter((b) => linkMatches(b, q)) : inPlace), [inPlace, q]);
  const hasTags = (b: Bookmark) => tags.every((t) => b.tags.includes(t));
  const shown = searched
    .filter((b) => (!type || b.type === type) && hasTags(b))
    .sort(LINK_ORDER[inTrash ? 'trash' : sort]);
  const ids = shown.map((b) => b.id);
  const byId = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);
  const filtering = !!type || tags.length > 0 || q.length > 0;
  const clear = () => {
    setFilter({ at: place, ...NONE });
    setQuery('bookmarks', '');
  };
  const toggleTag = (t: string) => narrow({ tags: tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t] });

  // ---- The list ----

  const width = workspace - (workspace >= SIDE_MIN && sideOpen ? SIDE_W : 0) - 2 * PAGE_PAD;
  const layout = inTrash ? 'list' : view;
  const columns = layout === 'list' ? 1 : Math.max(1, Math.floor((width + GAP) / (CARD_MIN[layout] + GAP)));
  const cardW = (width - GAP * (columns - 1)) / columns;
  const flat = useRef<FlatList<Bookmark>>(null);
  const byRow = (id: string) => {
    const i = ids.indexOf(id);
    if (i >= 0) flat.current?.scrollToIndex({ index: Math.floor(i / columns), viewPosition: 0.5, animated: false });
  };
  const find = (id: string) => shown.find((b) => b.id === id)!;
  const list = useDeskList({
    block: 'bookmarks',
    ids,
    label: `Links in ${scopeLook(scope, collections).name}`,
    columns,
    onOpen: (id) => (inTrash ? showSide() : open(find(id))),
    onSpace: showSide,
    onDelete: (id) => (inTrash ? askPurge(find(id)) : toTrash(find(id))),
    onMenu: (id, at) => (inTrash ? trashMenu(find(id), at) : bookmarkMenu(find(id), at)),
    onReveal: byRow,
  });

  /** A link the window was sent to, in a place it had to change to: it stays selected. */
  const keep = useRef<string | null>(null);
  // After the list's own look at what went away, so it does not pick a neighbour here.
  const left = useRef(place);
  useEffect(() => {
    if (left.current === place) return;
    left.current = place;
    if (!keep.current || useDesk.getState().selected.bookmarks !== keep.current) select('bookmarks', null);
    keep.current = null;
  }, [place, select]);

  // Coming to Bookmarks with the keyboard, the arrows work at once.
  const takeKeys = useRef(list.focus);
  useEffect(() => {
    takeKeys.current = list.focus;
  });
  useEffect(() => {
    if (active && document.activeElement === document.body) takeKeys.current();
  }, [active]);

  // ---- Told by the shell ----

  const add = useRef<ComponentRef<typeof TextInput>>(null);
  const addNext = useRef(false);
  useDeskSignal('compose', 'bookmarks', () => {
    if (!inTrash) return add.current?.focus();
    // Nothing can be added to the Trash: go to All items, where there is an add line.
    addNext.current = true;
    setScope('all');
  });
  useEffect(() => {
    if (inTrash || !addNext.current) return;
    addNext.current = false;
    add.current?.focus();
  }, [inTrash]);

  useDeskSignal('reveal', 'bookmarks', (id) => {
    const b = bookmarks.find((x) => x.id === id);
    if (!b) return;
    setFilter({ at: place, ...NONE });
    if (inPlace.includes(b)) return;
    keep.current = b.id;
    setScope(b.deletedAt ? 'trash' : 'all');
  });

  // A link just added is selected, and scrolled to if the sort order put it out of sight.
  const fresh = useRef<string | null>(null);
  const added = (id: string) => {
    clear();
    select('bookmarks', id);
    fresh.current = id;
  };
  useEffect(() => {
    const id = fresh.current;
    if (!id || !ids.includes(id)) return;
    fresh.current = null;
    const el = document.getElementById(`desk-bookmarks-${id}`);
    if (el) el.scrollIntoView({ block: 'nearest' });
    else byRow(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.length]);

  // Escape lets go of the selection wherever the keyboard is, and no more than that: the
  // sidebar is the way out of a collection. The list, fields, menus and dialogs have it first.
  useEffect(() => {
    if (!active || pathname !== '/') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || overlayOpen() || useDialog.getState().dialog) return;
      select('bookmarks', null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, select, pathname]);

  // ---- The head ----

  const look = scopeLook(scope, collections);
  const parents = here ? collectionPath(collections, here.parentId) : [];

  // Each filter counts with the other one applied, so it says what picking it would show.
  const typeItems = (): MenuEntry[] => {
    const pool = searched.filter(hasTags);
    const count = (t: BookmarkType) => pool.filter((b) => b.type === t).length;
    return [
      { label: 'All types', checked: !type, meta: `${pool.length}`, onPress: () => narrow({ type: null }) },
      'separator',
      ...TYPES.filter((t) => t.type === type || count(t.type) > 0).map(
        (t): MenuEntry => ({
          label: t.label,
          icon: t.icon,
          checked: t.type === type,
          meta: `${count(t.type)}`,
          onPress: () => narrow({ type: t.type }),
        }),
      ),
    ];
  };
  const tagItems = (): MenuEntry[] => {
    const facet = tagCounts(shown);
    const rest = facet.filter(([t]) => !tags.includes(t));
    const all = [...tags.map((t) => [t, facet.find(([x]) => x === t)?.[1] ?? 0] as [string, number]), ...rest];
    if (!all.length) return [{ label: 'No tags here yet', disabled: true }];
    return all.map(([t, n]): MenuEntry => ({ label: `#${t}`, checked: tags.includes(t), meta: `${n}`, onPress: () => toggleTag(t) }));
  };
  const askEmpty = () =>
    ask('Empty Trash?', `${plural(inPlace.length, 'link')} will be deleted for good.`, [
      { text: 'Empty Trash', style: 'destructive', onPress: emptyTrash },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const head = (
    <View style={styles.head}>
      <View style={[styles.tile, { backgroundColor: look.color }]}>
        <Feather name={look.icon} size={12} color={colors.cream} />
      </View>
      <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
        {parents.length > 0 && <Text style={styles.parents}>{parents.map((c) => c.title).join(' / ')} / </Text>}
        {look.name}
      </Text>
      {inPlace.length > 0 && (
        <Text style={styles.count} numberOfLines={1}>
          {filtering ? `${shown.length} of ${plural(inPlace.length, 'link')}` : plural(inPlace.length, 'link')}
        </Text>
      )}
      <View style={styles.gap} />
      {inTrash ? (
        inPlace.length > 0 && <DeskButton label="Empty Trash" kind="danger" onPress={askEmpty} />
      ) : (
        <>
          <DeskSelect
            plain
            label="Type"
            value={type ? typeInfo(type).label : undefined}
            items={typeItems}
            onClear={() => narrow({ type: null })}
          />
          <DeskSelect
            plain
            label="Tags"
            value={tags.length ? `#${tags[0]}${tags.length > 1 ? ` +${tags.length - 1}` : ''}` : undefined}
            items={tagItems}
            onClear={() => narrow({ tags: [] })}
          />
          <DeskSelect
            plain
            label="Sort"
            value={SORTS.find((s) => s.sort === sort)!.label}
            items={() => SORTS.map((s) => ({ label: s.label, icon: s.icon, checked: s.sort === sort, onPress: () => setSort(s.sort) }))}
          />
          <View style={styles.views} role="group" aria-label="View">
            {VIEWS.map((v) => (
              <DeskIconButton key={v.view} icon={v.icon} label={v.label} on={v.view === view} onPress={() => setView(v.view)} />
            ))}
          </View>
        </>
      )}
    </View>
  );

  const empty = filtering ? (
    <DeskEmpty text={q ? `Nothing matches “${query.trim()}”.` : 'Nothing matches these filters.'} action={{ label: 'Clear', onPress: clear }} />
  ) : inTrash ? (
    <DeskEmpty text="Trash is empty." />
  ) : bookmarks.length === 0 ? (
    <DeskEmpty hazel={72} text="No links yet. Paste one above." />
  ) : scope === 'favorites' ? (
    <DeskEmpty text="No favorites yet. Star a link to keep it here." />
  ) : (
    <DeskEmpty text={scope === 'all' ? 'No links yet. Paste one above.' : `Nothing in ${look.name} yet.`} />
  );

  // Where a link lives, unless every row would say the same.
  const nests = here ? collections.some((c) => c.parentId === here.id) : scope !== 'unsorted';
  const picked = shown.find((b) => b.id === selected);

  return (
    <DeskSplit
      side={
        picked ? (
          <BookmarkInspector key={picked.id} b={picked} />
        ) : (
          <CollectionOverview scope={scope} links={inPlace} tags={tags} onTag={toggleTag} />
        )
      }
    >
      <View style={styles.top}>
        {head}
        {!inTrash && <LinkAddLine scope={scope} inputRef={add} onAdded={added} />}
      </View>
      <View {...list.listProps} style={styles.list}>
        <FlatList
          ref={flat}
          key={`${place}-${layout}-${columns}`}
          data={shown}
          keyExtractor={(b) => b.id}
          numColumns={columns}
          columnWrapperStyle={columns > 1 ? { gap: GAP } : undefined}
          getItemLayout={layout === 'list' ? (_, i) => ({ length: ROW2_H, offset: ROW2_H * i, index: i }) : undefined}
          // Cards differ in height: get near first, then land on the row once it is drawn.
          onScrollToIndexFailed={({ index, averageItemLength }) => {
            flat.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
            setTimeout(() => flat.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false }), 50);
          }}
          initialNumToRender={layout === 'list' ? 24 : Math.ceil(24 / columns)}
          // The list around it is the one Tab stop.
          tabIndex={-1}
          contentContainerStyle={[styles.content, layout !== 'list' && styles.cards]}
          renderItem={({ item }) => (
            <DeskRow
              {...list.row(item.id)}
              label={`${item.title}, ${item.domain}`}
              height={layout === 'list' ? ROW2_H : 0}
              style={layout === 'list' ? styles.row : { ...CARD, width: cardW }}
            >
              {({ hovered, selected: on }) =>
                layout === 'list' ? (
                  <LinkRow
                    b={item}
                    lit={hovered || on}
                    roomy={width >= ROOMY}
                    collection={nests ? (byId.get(item.collectionId ?? '') ?? null) : undefined}
                    onOpen={() => open(item)}
                  />
                ) : (
                  <BookmarkItem
                    b={item}
                    view={layout}
                    selected={on}
                    collection={nests && item.collectionId !== here?.id ? byId.get(item.collectionId ?? '') : undefined}
                    onOpen={() => {}}
                    onMenu={() => {}}
                    onToggleFavorite={() => {}}
                  />
                )
              }
            </DeskRow>
          )}
          ListEmptyComponent={empty}
        />
      </View>
    </DeskSplit>
  );
}

/** One link in the list: 48 high, with its columns in line from row to row. */
function LinkRow({
  b,
  lit,
  roomy,
  collection,
  onOpen,
}: {
  b: Bookmark;
  /** Under the pointer or selected: the quiet parts come up. */
  lit: boolean;
  roomy: boolean;
  /** Undefined: there is no such column here. Null: this one is in none. */
  collection?: Collection | null;
  onOpen: () => void;
}) {
  return (
    <>
      {/* As a plain link: the play mark is too big for so small a picture. */}
      <Cover b={{ ...b, type: 'link' }} style={styles.thumb} iconSize={16} />
      <View style={styles.main}>
        <Text style={styles.title} numberOfLines={1}>
          {b.title}
        </Text>
        <Text style={[styles.meta, lit && styles.metaLit]} numberOfLines={1}>
          {b.domain === b.title ? b.excerpt || b.url : b.excerpt ? `${b.domain} · ${b.excerpt}` : b.domain}
        </Text>
      </View>
      {roomy && b.tags.length > 0 && (
        <View style={styles.tags}>
          {b.tags.slice(0, 2).map((t) => (
            <Text key={t} style={styles.tag} numberOfLines={1}>
              #{t}
            </Text>
          ))}
        </View>
      )}
      {collection !== undefined && (
        <View style={styles.where}>
          {collection && <View style={[styles.dot, { backgroundColor: collection.color }]} />}
          <Text style={[styles.meta, styles.main, styles.metaLit]} numberOfLines={1}>
            {collection?.title ?? ''}
          </Text>
        </View>
      )}
      {roomy && (
        <Text style={[styles.meta, styles.date, lit && styles.metaLit]} numberOfLines={1}>
          {shortDay(b.deletedAt ?? b.createdAt)}
        </Text>
      )}
      <View style={styles.actions}>
        <View style={styles.slot}>
          {lit && <DeskIconButton rowAction size={24} icon="external-link" label="Open in browser" keys="⏎" onPress={onOpen} />}
        </View>
        <View style={styles.slot}>{(b.favorite || lit) && !b.deletedAt && <StarButton b={b} rowAction />}</View>
      </View>
    </>
  );
}

/** <DeskRow> stripped down to a holder: the card inside shows that it is selected. */
const CARD = {
  flexDirection: 'column',
  alignItems: 'stretch',
  marginHorizontal: 0,
  paddingHorizontal: 0,
  backgroundColor: 'transparent',
} as const;

const styles = themed((colors) =>
  StyleSheet.create({
    top: { paddingHorizontal: PAGE_PAD, paddingTop: 12, gap: 10 },
    head: { height: 32, flexDirection: 'row', alignItems: 'center', gap: 4 },
    tile: { width: 22, height: 22, borderRadius: 6, alignItems: 'center', justifyContent: 'center', marginRight: 5 },
    name: { ...deskType.page, flexShrink: 1, color: colors.ink },
    parents: { color: colors.muted },
    count: { ...deskType.meta, flexShrink: 0, color: colors.inkSoft, marginLeft: 5, marginTop: 3 },
    gap: { flexGrow: 1, minWidth: 8 },
    views: { flexDirection: 'row', gap: 2, marginLeft: 4 },

    list: { flex: 1, marginTop: 8 },
    content: { paddingHorizontal: PAGE_PAD, paddingBottom: 24 },
    cards: { gap: GAP, paddingTop: 4 },
    row: { gap: 12 },
    thumb: { width: 32, height: 32, borderRadius: R.row },
    main: { flex: 1, minWidth: 0 },
    title: { ...deskType.rowStrong, color: colors.ink },
    meta: { ...deskType.meta, color: colors.muted },
    metaLit: { color: colors.inkSoft },
    tags: { flexDirection: 'row', gap: 4, flexShrink: 0 },
    tag: {
      ...deskType.key,
      lineHeight: 20,
      maxWidth: 96,
      paddingHorizontal: 6,
      borderRadius: 5,
      overflow: 'hidden',
      color: colors.inkSoft,
      backgroundColor: colors.chip,
    },
    where: { width: 112, flexDirection: 'row', alignItems: 'center', gap: 6 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    date: { width: 76, textAlign: 'right' },
    actions: { flexDirection: 'row', marginRight: -(BLEED - 4) },
    slot: { width: 24, height: 24 },
  }),
);
