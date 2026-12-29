import { Feather } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { BookmarkItem } from '@/components/bookmarks/BookmarkItem';
import { LinkRow, LinkRule, PAGE } from '@/components/bookmarks/LinkRow';
import { Squirrel } from '@/components/mascot/Squirrel';
import { Canopy } from '@/components/ui/Canopy';
import {
  BottomDrawer,
  DrawerSection,
  FilterButton,
  IconBadge,
  OptionRow,
  PickedLead,
  PickerDrawer,
} from '@/components/ui/BottomDrawer';
import { EmptyState } from '@/components/ui/EmptyState';
import { ask } from '@/lib/ask';
import { useBlockBottom } from '@/lib/blockSpace';
import { haptics } from '@/lib/haptics';
import { openPage } from '@/lib/openPage';
import { rowActions } from '@/lib/rowActions';
import { useBigText } from '@/lib/useBigText';
import {
  collectionPath,
  flattenCollections,
  isLive,
  scopeParent,
  useBookmarks,
  type BookmarkScope,
  type BookmarkType,
} from '@/store/bookmarks';
import { tagCounts } from '@/store/notes';
import { colors, fonts, themed, touch } from '@/theme';
import { LINK_ORDER, linkMatches, linksIn, plural, scopeLook, SORTS, SYSTEM, TAG_COLOR, TYPES, typeInfo, VIEWS } from './meta';
import { useBookmarkActions } from './useBookmarkActions';

/** With the chip's 44 this makes 48 to press; the chips are 8 apart. */
const CHIP_SLOP = { top: 2, bottom: 2 };

type Drawer = 'jump' | 'type' | 'tags' | 'display' | null;

/**
 * Phone: one place's links. All items, Unsorted, Favorites, Trash, or a collection (with the
 * collections inside it on top). Back steps up to the parent collection, then home.
 * Search, then Type and Tags (tags combine: a link must carry every one picked) narrow
 * the list; Display sets view and sort. Every count says what picking it would show.
 */
export function CollectionPage() {
  const { bookmarks, collections, view, sort, scope, setScope, setView, setSort, toggleFavorite, emptyTrash } =
    useBookmarks();
  const { counts, open, bookmarkMenu, trashMenu, collectionMenu, trash: toTrash } = useBookmarkActions();
  const bottom = useBlockBottom();
  const [query, setQuery] = useState('');
  const [type, setType] = useState<BookmarkType | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [drawer, setDrawer] = useState<Drawer>(null);

  const byId = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);
  const active = typeof scope === 'string' ? undefined : byId.get(scope.collectionId);
  const trash = scope === 'trash';
  const look = scopeLook(scope, collections);
  const crumbs = active ? collectionPath(collections, active.parentId) : [];
  const live = useMemo(() => bookmarks.filter(isLive), [bookmarks]);
  const trashedCount = bookmarks.length - live.length;

  const inScope = useMemo(() => linksIn(scope, bookmarks, collections), [bookmarks, collections, scope]);

  const q = query.trim().toLowerCase();
  const searched = useMemo(() => (q ? inScope.filter((b) => linkMatches(b, q)) : inScope), [inScope, q]);

  // Each filter counts with the *other* one applied, so it says what you'd get.
  const typeCounts = useMemo(() => {
    const m = new Map<BookmarkType, number>();
    for (const b of searched) if (tags.every((t) => b.tags.includes(t))) m.set(b.type, (m.get(b.type) ?? 0) + 1);
    return m;
  }, [searched, tags]);
  const tagFacet = useMemo(
    () => tagCounts(searched.filter((b) => (!type || b.type === type) && tags.every((t) => b.tags.includes(t)))),
    [searched, type, tags],
  );

  const shown = useMemo(() => {
    const list = searched.filter((b) => (!type || b.type === type) && tags.every((t) => b.tags.includes(t)));
    return list.sort(LINK_ORDER[trash ? 'trash' : sort]);
  }, [searched, type, tags, sort, trash]);

  const shownTypes = TYPES.filter((t) => typeCounts.has(t.type) || t.type === type);
  const shownTags = [
    ...tags.map((t) => [t, tagFacet.find(([x]) => x === t)?.[1] ?? 0] as const),
    ...tagFacet.filter(([t]) => !tags.includes(t)),
  ];
  const filtering = !!type || tags.length > 0 || q.length > 0;
  const children = active
    ? collections.filter((c) => c.parentId === active.id).sort((a, b) => a.createdAt - b.createdAt)
    : [];
  const sortLabel = trash ? 'Last deleted first' : SORTS.find((s) => s.sort === sort)!.label;

  const back = () => {
    haptics.tick();
    setScope(scopeParent(scope, collections));
  };
  const go = (s: BookmarkScope) => {
    haptics.tick();
    setScope(s);
  };
  const clearFilters = () => {
    haptics.tick();
    setType(null);
    setTags([]);
    setQuery('');
  };
  const confirmEmpty = () =>
    ask('Empty Trash?', `${plural(trashedCount, 'link')} will be deleted for good.`, [
      { text: 'Empty Trash', style: 'destructive', onPress: emptyTrash },
      { text: 'Cancel', style: 'cancel' },
    ]);

  // On a narrow phone, or with large text, the name needs the room.
  const { width } = useWindowDimensions();
  const big = useBigText();
  const roomy = width >= 380 && !big;
  const layout = trash ? 'list' : view;
  const grid = layout === 'grid';
  const saveHere = () => openPage('/add-bookmark');

  return (
    <View style={styles.root}>
      <Canopy tone="bookmarks" top style={styles.stack}>
      <View style={styles.header}>
        <Pressable onPress={back} style={styles.round} accessibilityRole="button" accessibilityLabel="Back">
          <Feather name="chevron-left" size={20} color={colors.ink} />
        </Pressable>
        <Pressable
          onPress={() => setDrawer('jump')}
          style={({ pressed }) => [styles.switcher, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={`${look.name}. Go somewhere else`}
        >
          {roomy && <IconBadge icon={look.icon} color={look.color} solid size={36} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.kicker} numberOfLines={1}>
              {crumbs.length ? crumbs.map((c) => c.title).join(' / ') : 'Bookmarks'}
            </Text>
            <View style={styles.titleRow}>
              <Text style={styles.title} numberOfLines={1}>
                {look.name}
              </Text>
              <Feather name="chevron-down" size={18} color={colors.ink} />
            </View>
          </View>
        </Pressable>
        {active && (
          <Pressable onPress={() => collectionMenu(active)} style={styles.round} accessibilityRole="button" accessibilityLabel="Collection options">
            <Feather name="more-horizontal" size={18} color={colors.ink} />
          </Pressable>
        )}
        {trash ? (
          trashedCount > 0 && (
            <Pressable onPress={confirmEmpty} style={styles.emptyBtn} accessibilityRole="button" accessibilityLabel="Empty Trash">
              <Text style={styles.emptyBtnText}>Empty</Text>
            </Pressable>
          )
        ) : inScope.length > 0 && (
          <Pressable
            onPress={() => setDrawer('display')}
            style={styles.round}
            accessibilityRole="button"
            accessibilityLabel={`Display: ${view}, ${sortLabel}`}
          >
            <Feather name="sliders" size={17} color={colors.ink} />
          </Pressable>
        )}
      </View>

      {/* Nothing here, nothing to look through. */}
      {inScope.length > 0 && <View style={styles.stack}>
      <View style={styles.search}>
        <Feather name="search" size={16} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={`Search ${look.name.toLowerCase()}`}
          placeholderTextColor={colors.muted}
          accessibilityLabel={`Search ${look.name}`}
          style={styles.searchInput}
          returnKeyType="search"
          autoCapitalize="none"
        />
        {query.length > 0 && (
          <Pressable onPress={() => setQuery('')} style={styles.searchClear} accessibilityRole="button" accessibilityLabel="Clear search">
            <Feather name="x" size={16} color={colors.muted} />
          </Pressable>
        )}
      </View>

      {!trash && (
        <View style={styles.filterRow}>
          <FilterButton
            title="Type"
            icon="filter"
            count={shownTypes.length}
            onOpen={() => setDrawer('type')}
            picked={
              type
                ? {
                    label: typeInfo(type).label,
                    lead: <PickedLead color={typeInfo(type).color} icon={typeInfo(type).icon} />,
                    onClear: () => setType(null),
                  }
                : undefined
            }
          />
          <FilterButton
            title="Tags"
            icon="hash"
            count={shownTags.length}
            onOpen={() => setDrawer('tags')}
            picked={
              tags.length > 0
                ? {
                    label: `#${tags[0]}${tags.length > 1 ? ` +${tags.length - 1}` : ''}`,
                    lead: <PickedLead color={TAG_COLOR} icon="hash" />,
                    onClear: () => setTags([]),
                  }
                : undefined
            }
          />
        </View>
      )}
      </View>}
      </Canopy>

      <Animated.FlatList
        key={layout}
        data={shown}
        keyExtractor={(b) => b.id}
        numColumns={grid ? 2 : 1}
        columnWrapperStyle={grid ? styles.gridRow : undefined}
        style={styles.root}
        contentContainerStyle={[styles.listContent, layout !== 'list' && styles.cards, { paddingBottom: bottom }]}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        itemLayoutAnimation={grid ? undefined : LinearTransition}
        ItemSeparatorComponent={layout === 'list' ? LinkRule : undefined}
        renderItem={({ item }) => {
          const row = {
            b: item,
            // Say where a link lives when that isn't obvious from where you are.
            collection:
              item.collectionId && !(active && item.collectionId === active.id) && scope !== 'unsorted'
                ? byId.get(item.collectionId)
                : undefined,
            onOpen: () => (trash ? trashMenu(item) : open(item)),
            onMenu: () => (trash ? trashMenu(item) : bookmarkMenu(item)),
            onToggleFavorite: () => {
              haptics.tap();
              toggleFavorite(item.id);
            },
          };
          if (layout !== 'list') return <BookmarkItem {...row} view={layout} />;
          return (
            <LinkRow
              {...row}
              full={!trash}
              onEdit={trash ? undefined : () => openPage({ pathname: '/add-bookmark', params: { id: item.id } })}
              onTrash={trash ? undefined : () => toTrash(item)}
            />
          );
        }}
        ListHeaderComponent={
          <View style={[styles.listHead, layout === 'list' && styles.listHeadRows]}>
            {active && (
              <View style={styles.inside}>
                {children.map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => go({ collectionId: c.id })}
                    onLongPress={() => collectionMenu(c)}
                    {...rowActions([{ label: 'Options', run: () => collectionMenu(c) }])}
                    hitSlop={CHIP_SLOP}
                    style={({ pressed }) => [styles.folder, pressed && { opacity: 0.7 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.title}, ${plural(counts.get(c.id) ?? 0, 'link')}`}
                  >
                    <IconBadge icon={c.icon} color={c.color} solid size={30} />
                    <Text style={styles.folderText} numberOfLines={1}>
                      {c.title}
                    </Text>
                    <Text style={styles.folderCount}>{counts.get(c.id) ?? 0}</Text>
                  </Pressable>
                ))}
                <Pressable
                  onPress={() => openPage({ pathname: '/collection', params: { parentId: active.id } })}
                  hitSlop={CHIP_SLOP}
                  style={({ pressed }) => [styles.folder, styles.folderNew, pressed && { opacity: 0.7 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`New collection inside ${active.title}`}
                >
                  <Feather name="folder-plus" size={16} color={colors.forestInk} />
                  <Text style={[styles.folderText, { color: colors.forestInk }]}>
                    {children.length ? 'New' : 'New collection inside'}
                  </Text>
                </Pressable>
              </View>
            )}
            {shown.length > 0 && (
              <View style={styles.resultRow}>
                <Text style={styles.count}>
                  {plural(shown.length, 'link')} · {sortLabel}
                </Text>
                {filtering && (
                  <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)}>
                    <Pressable onPress={clearFilters} hitSlop={9} style={styles.clear} accessibilityRole="button">
                      <Feather name="x" size={14} color={colors.forestInk} />
                      <Text style={styles.clearText}>Clear filters</Text>
                    </Pressable>
                  </Animated.View>
                )}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          filtering && inScope.length > 0 ? (
            <EmptyState hazel title="Nothing matches" action="Clear filters" icon="x" onPress={clearFilters} />
          ) : trash ? (
            <View style={styles.empty}>
              <Squirrel size={80} />
              <Text style={styles.emptyTitle} accessibilityRole="header">
                Trash is empty
              </Text>
            </View>
          ) : (
            <EmptyState
              hazel
              title={scope === 'favorites' ? 'No favorites yet' : scope === 'unsorted' ? 'Everything has a collection' : 'No links here yet'}
              action="Save a link"
              onPress={saveHere}
            />
          )
        }
      />

      {drawer === 'jump' && (
        <BottomDrawer
          title="Go to"
          subtitle={`${plural(live.length, 'link')} in ${plural(collections.length, 'collection')}`}
          onClosed={() => setDrawer(null)}
          headerRight={(close) => (
            <Pressable
              onPress={() => close(() => openPage('/collection'))}
              style={styles.newBtn}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="New collection"
            >
              <Feather name="plus" size={15} color={colors.onHoney} />
              <Text style={styles.newText}>New</Text>
            </Pressable>
          )}
        >
          {(close) => {
            // Move once the drawer has slid away, so the new page arrives on a clear screen.
            const to = (s: BookmarkScope) => close(() => setScope(s));
            const isScope = (s: BookmarkScope) =>
              typeof s === 'string' ? scope === s : typeof scope !== 'string' && scope.collectionId === s.collectionId;
            const sys = (['all', 'unsorted', 'favorites', 'trash'] as const).map((k) => ({
              k,
              n:
                k === 'all'
                  ? live.length
                  : k === 'unsorted'
                    ? live.filter((b) => !b.collectionId).length
                    : k === 'favorites'
                      ? live.filter((b) => b.favorite).length
                      : trashedCount,
            }));
            return (
              <>
                <OptionRow
                  lead={<IconBadge icon="home" color={colors.forest} />}
                  label="Bookmarks home"
                  selected={false}
                  onPress={() => to('home')}
                />
                {sys.map(({ k, n }) => (
                  <OptionRow
                    key={k}
                    lead={<IconBadge icon={SYSTEM[k].icon} color={SYSTEM[k].color} />}
                    label={SYSTEM[k].name}
                    meta={plural(n, 'link')}
                    selected={isScope(k)}
                    onPress={() => to(k)}
                  />
                ))}
                <DrawerSection title="My collections" />
                {flattenCollections(collections).map(({ collection: c, depth }) => (
                  <OptionRow
                    key={c.id}
                    indent={depth}
                    lead={<IconBadge icon={c.icon} color={c.color} solid size={depth ? 34 : 40} />}
                    label={c.title}
                    meta={plural(counts.get(c.id) ?? 0, 'link')}
                    selected={isScope({ collectionId: c.id })}
                    onPress={() => to({ collectionId: c.id })}
                    onLongPress={() => close(() => collectionMenu(c))}
                  />
                ))}
                {collections.length === 0 && (
                  <Text style={styles.drawerNote}>No collections yet. Tap New to start one.</Text>
                )}
              </>
            );
          }}
        </BottomDrawer>
      )}

      {drawer === 'type' && (
        <PickerDrawer
          title="Type"
          allLabel="All types"
          allMeta={plural([...typeCounts.values()].reduce((a, b) => a + b, 0), 'link')}
          allIcon="box"
          options={shownTypes.map((t) => ({
            key: t.type,
            label: t.label,
            meta: plural(typeCounts.get(t.type) ?? 0, 'link'),
            lead: <IconBadge icon={t.icon} color={t.color} />,
          }))}
          selected={type}
          onSelect={(k) => setType(k as BookmarkType | null)}
          onClosed={() => setDrawer(null)}
        />
      )}

      {drawer === 'tags' && (
        <BottomDrawer
          title="Tags"
          subtitle="Shows links that have every tag you pick"
          onClosed={() => setDrawer(null)}
          headerRight={() =>
            tags.length > 0 ? (
              <Pressable onPress={() => setTags([])} style={styles.newBtn} hitSlop={6} accessibilityRole="button">
                <Text style={styles.newText}>Clear</Text>
              </Pressable>
            ) : null
          }
          footer={(close) => (
            <Pressable
              onPress={() => close()}
              style={({ pressed }) => [styles.showBtn, pressed && { transform: [{ scale: 0.98 }] }]}
              accessibilityRole="button"
            >
              <Text style={styles.showText}>Show {plural(shown.length, 'link')}</Text>
            </Pressable>
          )}
        >
          {() => (
            <>
              {shownTags.map(([t, n]) => {
                const on = tags.includes(t);
                return (
                  <OptionRow
                    key={t}
                    multi
                    lead={<IconBadge icon="hash" color={TAG_COLOR} />}
                    label={t}
                    meta={plural(n, 'link')}
                    selected={on}
                    onPress={() => setTags(on ? tags.filter((x) => x !== t) : [...tags, t])}
                  />
                );
              })}
              {shownTags.length === 0 && (
                <Text style={styles.drawerNote}>No tags here yet. Add some when you save a link.</Text>
              )}
            </>
          )}
        </BottomDrawer>
      )}

      {drawer === 'display' && (
        <BottomDrawer
          title="Display"
          onClosed={() => setDrawer(null)}
          footer={(close) => (
            <Pressable onPress={() => close()} style={styles.showBtn} accessibilityRole="button">
              <Text style={styles.showText}>Done</Text>
            </Pressable>
          )}
        >
          {() => (
            <>
              <DrawerSection title="View" />
              <View style={styles.views}>
                {VIEWS.map((v) => {
                  const on = v.view === view;
                  return (
                    <Pressable
                      key={v.view}
                      onPress={() => {
                        haptics.tick();
                        setView(v.view);
                      }}
                      style={[styles.viewCard, on && styles.viewCardOn]}
                      accessibilityRole="radio"
                      accessibilityLabel={v.label}
                      accessibilityState={{ checked: on }}
                    >
                      <Feather name={v.icon} size={22} color={on ? colors.cream : colors.ink} />
                      <Text style={[styles.viewText, on && { color: colors.cream }]}>{v.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <DrawerSection title="Sort by" />
              {SORTS.map((s) => (
                <OptionRow
                  key={s.sort}
                  lead={<IconBadge icon={s.icon} color={colors.forest} />}
                  label={s.label}
                  selected={s.sort === sort}
                  onPress={() => setSort(s.sort)}
                />
              ))}
            </>
          )}
        </BottomDrawer>
      )}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  switcher: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  kicker: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.inkSoft },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  // A place's name: your words (or a plain label), so Inter Tight like the block titles.
  title: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.8, color: colors.ink },
  round: {
    width: touch.min,
    height: touch.min,
    borderRadius: touch.min / 2,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBtn: {
    minHeight: touch.min,
    paddingHorizontal: 18,
    borderRadius: touch.min / 2,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBtnText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.danger },

  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 25,
    paddingLeft: 18,
    minHeight: 50,
  },
  searchClear: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  searchInput: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.ink, height: '100%', paddingRight: 12 },
  filterRow: { flexDirection: 'row', gap: 10 },
  stack: { gap: 10 },

  listContent: { paddingTop: 14 },
  cards: { paddingHorizontal: PAGE, gap: 12 },
  gridRow: { justifyContent: 'space-between' },
  listHead: { gap: 12 },
  // Rows run edge to edge and keep the margin themselves; cards sit inside it.
  listHeadRows: { paddingHorizontal: PAGE },
  inside: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  folder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    maxWidth: '100%',
    paddingLeft: 6,
    paddingRight: 14,
    borderRadius: 22,
    backgroundColor: colors.surface,
  },
  folderNew: { paddingLeft: 14, backgroundColor: colors.sageSoft },
  folderText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  folderCount: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.muted },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 30,
  },
  count: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted },
  clear: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 30,
    paddingLeft: 14,
  },
  clearText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.forestInk },
  empty: { alignItems: 'center', paddingVertical: 24, gap: 12 },
  emptyTitle: { fontFamily: fonts.bold, letterSpacing: -0.6, fontSize: 20, color: colors.ink },

  // Drawers
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: colors.honey,
  },
  newText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.onHoney },
  drawerNote: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.muted,
    textAlign: 'center',
    paddingVertical: 14,
  },
  showBtn: {
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.cream },
  views: { flexDirection: 'row', gap: 8, paddingHorizontal: 4 },
  viewCard: {
    flex: 1,
    height: 76,
    borderRadius: 22,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  viewCardOn: { backgroundColor: colors.forest },
  viewText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.ink },
  }),
);
