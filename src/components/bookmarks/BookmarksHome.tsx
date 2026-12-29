import { Feather } from '@expo/vector-icons';
import { useEffect, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type FlatList } from 'react-native';
import Animated, { FadeIn, LinearTransition, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { LinkRow, LinkRule, PAGE } from '@/components/bookmarks/LinkRow';
import { Squirrel } from '@/components/mascot/Squirrel';
import { BlockHeader } from '@/components/ui/BlockHeader';
import { IconBadge } from '@/components/ui/BottomDrawer';
import { Canopy } from '@/components/ui/Canopy';
import { EmptyState } from '@/components/ui/EmptyState';
import { SectionHead } from '@/components/ui/SectionHead';
import { useBlockBottom } from '@/lib/blockSpace';
import { haptics } from '@/lib/haptics';
import { openPage } from '@/lib/openPage';
import { rowActions } from '@/lib/rowActions';
import { useBandScroll } from '@/lib/useBandScroll';
import { useBigText } from '@/lib/useBigText';
import { useBlockSearch } from '@/lib/useBlockSearch';
import { isLive, useBookmarks, type Bookmark, type BookmarkScope, type Collection } from '@/store/bookmarks';
import { colors, fonts, themed, touch, type, wash } from '@/theme';
import { LINK_ORDER, linkMatches, plural, SYSTEM } from './meta';
import { useBookmarkActions } from './useBookmarkActions';

const RECENT = 5;
/** From the top of the band to the bottom of its figure. */
const HEADLINE = 58;

const saveLink = () => openPage('/add-bookmark');
const newCollection = () => openPage('/collection');

/**
 * The phone's Bookmarks home: how much is saved and the built-in places, your collections as
 * a tree you can fold open, then what you saved last. Searching here looks through every
 * link and every collection name.
 */
export function BookmarksHome() {
  const { bookmarks, collections, setScope, openCollections, toggleCollection, toggleFavorite } = useBookmarks();
  const { counts, pathOf, open, bookmarkMenu, collectionMenu, trash } = useBookmarkActions();
  const bottom = useBlockBottom();
  const big = useBigText();
  const search = useBlockSearch();
  const { q } = search;
  const { page, onScroll, scroll } = useBandScroll<FlatList<Bookmark>>(HEADLINE);

  const live = useMemo(() => bookmarks.filter(isLive).sort(LINK_ORDER.new), [bookmarks]);
  const byId = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections]);
  const childrenOf = (id?: string) =>
    collections.filter((c) => c.parentId === id).sort((a, b) => a.createdAt - b.createdAt);

  const results = useMemo(() => (q ? live.filter((b) => linkMatches(b, q)) : []), [live, q]);
  const matchingCollections = q ? collections.filter((c) => c.title.toLowerCase().includes(q)) : [];
  // eslint-disable-next-line react-hooks/purity
  const weekAgo = Date.now() - 7 * 86_400_000;
  const thisWeek = live.filter((b) => b.createdAt >= weekAgo).length;

  const go = (s: BookmarkScope) => {
    haptics.tick();
    setScope(s);
  };

  // A door only where there is something behind it, and not two onto the same links: while
  // nothing is in a collection, Unsorted is all of them.
  const unsorted = live.filter((b) => !b.collectionId).length;
  const places = [
    { scope: 'all' as const, name: 'All', count: live.length },
    { scope: 'unsorted' as const, name: SYSTEM.unsorted.name, count: unsorted === live.length ? 0 : unsorted },
    { scope: 'favorites' as const, name: SYSTEM.favorites.name, count: live.filter((b) => b.favorite).length },
    { scope: 'trash' as const, name: SYSTEM.trash.name, count: bookmarks.length - live.length },
  ].filter((d) => d.count > 0);
  // Nor All on its own, when the few there are show below anyway.
  const doors = places.length === 1 && live.length > 0 && live.length <= RECENT ? [] : places;
  const band = !search.open && (live.length > 0 || doors.length > 0);

  const header = q ? (
    <View style={[styles.stack, styles.results]}>
      {matchingCollections.length > 0 && (
        <View>
          <SectionHead title="Collections" />
          {matchingCollections.map((c, i) => (
            <View key={c.id}>
              {i > 0 && <View style={styles.divider} />}
              <Pressable
                onPress={() => go({ collectionId: c.id })}
                onLongPress={() => collectionMenu(c)}
                style={({ pressed }) => [styles.nodeMain, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`${pathOf(c)}, ${plural(counts.get(c.id) ?? 0, 'link')}`}
                {...rowActions([{ label: 'Options', run: () => collectionMenu(c) }])}
              >
                <IconBadge icon={c.icon} color={c.color} solid size={36} />
                <View style={styles.words}>
                  <Text style={styles.nodeTitle} numberOfLines={1}>
                    {c.title}
                  </Text>
                  {c.parentId && byId.has(c.parentId) && (
                    <Text style={styles.nodeMeta} numberOfLines={1}>
                      In {pathOf(byId.get(c.parentId)!)}
                    </Text>
                  )}
                </View>
                <Text style={styles.count}>{counts.get(c.id) ?? 0}</Text>
                <Arrow />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {results.length > 0 && <SectionHead title={plural(results.length, 'link')} />}
    </View>
  ) : (
    <View>
      {band && (
        <Canopy tone="bookmarks" style={styles.band}>
          {live.length > 0 && (
            <View style={styles.glance}>
              <View style={styles.words}>
                <View style={styles.figureRow}>
                  <Text style={styles.figure} maxFontSizeMultiplier={1.3}>
                    {live.length}
                  </Text>
                  <Text style={styles.figureUnit} maxFontSizeMultiplier={1.3}>
                    {live.length === 1 ? 'link saved' : 'links saved'}
                  </Text>
                </View>
                {thisWeek > 0 && <Text style={styles.week}>{thisWeek} added this week</Text>}
              </View>
              {!big && <Squirrel size={60} hopSignal={live.length} acorn={thisWeek > 0} />}
            </View>
          )}
          {doors.length > 0 && <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.doorsScroll}
            contentContainerStyle={styles.doors}
          >
            {doors.map(({ scope, name, count }) => (
              <Pressable
                key={scope}
                onPress={() => go(scope)}
                hitSlop={DOOR_SLOP}
                style={({ pressed }) => [styles.door, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`${SYSTEM[scope].name}, ${plural(count, 'link')}`}
              >
                <Text style={styles.doorName}>{name}</Text>
                {/* All of them is the figure above. */}
                {scope !== 'all' && <Text style={styles.doorCount}>{count}</Text>}
              </Pressable>
            ))}
          </ScrollView>}
        </Canopy>
      )}

      {live.length === 0 && (
        <View style={styles.first}>
          <EmptyState
            hazel
            title="No links yet"
            action="Save a link"
            onPress={saveLink}
            second={collections.length === 0 ? { label: 'Start a collection', onPress: newCollection } : undefined}
          />
        </View>
      )}

      {(live.length > 0 || collections.length > 0) && (
        <View style={styles.section}>
          <SectionHead
            title="My collections"
            // Without any, the row below is the way to the first one.
            {...(collections.length > 0 && { aside: 'New', icon: 'plus' as const, onPress: newCollection, accessibilityLabel: 'New collection' })}
          />
          {collections.length === 0 ? (
            <Pressable
              onPress={newCollection}
              style={({ pressed }) => [styles.nodeMain, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <IconBadge icon="folder-plus" color={colors.forestInk} size={36} />
              <Text style={[styles.nodeTitle, styles.words]}>Start a collection</Text>
              <Arrow />
            </Pressable>
          ) : (
            childrenOf(undefined).map((c, i) => (
              <CollectionNode
                key={c.id}
                first={i === 0}
                c={c}
                depth={0}
                childrenOf={childrenOf}
                counts={counts}
                openIds={openCollections}
                onToggle={toggleCollection}
                onOpen={(id) => go({ collectionId: id })}
                onMenu={collectionMenu}
              />
            ))
          )}
        </View>
      )}

      {live.length > 0 && <SectionHead title="Recently saved" style={styles.section} />}
    </View>
  );

  return (
    <View style={styles.root}>
      <BlockHeader
        tone="bookmarks"
        title="Bookmarks"
        rounded={!band}
        search={live.length > 0 || collections.length > 0 ? { ...search, label: 'Search', placeholder: 'Search links and collections' } : undefined}
        scroll={scroll}
        summary={live.length > 0 ? { name: 'Bookmarks', figure: plural(live.length, 'link') } : undefined}
      />

      <Animated.FlatList
        ref={page}
        onScroll={onScroll}
        scrollEventThrottle={16}
        data={q ? results : live.slice(0, RECENT)}
        keyExtractor={(b) => b.id}
        style={styles.root}
        bounces={false}
        overScrollMode="never"
        contentContainerStyle={{ paddingBottom: bottom }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        itemLayoutAnimation={LinearTransition}
        ListHeaderComponent={header}
        ItemSeparatorComponent={LinkRule}
        renderItem={({ item }) => (
          <LinkRow
            b={item}
            collection={item.collectionId ? byId.get(item.collectionId) : undefined}
            onOpen={() => open(item)}
            onMenu={() => bookmarkMenu(item)}
            onEdit={() => openPage({ pathname: '/add-bookmark', params: { id: item.id } })}
            onTrash={() => trash(item)}
            onToggleFavorite={() => {
              haptics.tap();
              toggleFavorite(item.id);
            }}
          />
        )}
        ListEmptyComponent={
          q && matchingCollections.length === 0 ? (
            <EmptyState hazel title="Nothing found" action="Clear search" icon="x" onPress={() => search.setQuery('')} />
          ) : undefined
        }
      />
    </View>
  );
}

const DOOR_SLOP = { top: 2, bottom: 2 };

/** Leads somewhere. As wide as the fold button, so the two line up down the list. */
function Arrow() {
  return <Feather name="chevron-right" size={18} color={colors.muted} style={styles.arrow} />;
}

/** One collection in the tree, with its own collections folded underneath. */
function CollectionNode({
  c,
  depth,
  first,
  childrenOf,
  counts,
  openIds,
  onToggle,
  onOpen,
  onMenu,
}: {
  c: Collection;
  depth: number;
  /** First row of the list: no divider above it. */
  first?: boolean;
  childrenOf: (id?: string) => Collection[];
  counts: Map<string, number>;
  openIds: string[];
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  onMenu: (c: Collection) => void;
}) {
  const kids = childrenOf(c.id);
  const isOpen = kids.length > 0 && openIds.includes(c.id);
  const count = counts.get(c.id) ?? 0;

  return (
    <View>
      {depth === 0 && !first && <View style={styles.divider} />}
      <View style={styles.node}>
        <Pressable
          onPress={() => onOpen(c.id)}
          onLongPress={() => onMenu(c)}
          style={({ pressed }) => [styles.nodeMain, styles.words, depth > 0 && styles.nodeNested, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`${c.title}, ${plural(count, 'link')}${kids.length ? `, ${plural(kids.length, 'collection')} inside` : ''}`}
          {...rowActions([{ label: 'Options', run: () => onMenu(c) }])}
        >
          <IconBadge icon={c.icon} color={c.color} solid size={depth ? 30 : 36} />
          <Text style={[styles.nodeTitle, styles.words]} numberOfLines={1}>
            {c.title}
          </Text>
          <Text style={styles.count}>{count}</Text>
          {kids.length === 0 && <Arrow />}
        </Pressable>
        {kids.length > 0 && (
          // Folds the collections inside open or shut; the rest of the row opens it.
          <Caret
            open={isOpen}
            onPress={() => {
              haptics.tick();
              onToggle(c.id);
            }}
          />
        )}
      </View>
      {isOpen && (
        <Animated.View entering={FadeIn.duration(160)} style={styles.branch}>
          {kids.map((k) => (
            <CollectionNode
              key={k.id}
              c={k}
              depth={depth + 1}
              childrenOf={childrenOf}
              counts={counts}
              openIds={openIds}
              onToggle={onToggle}
              onOpen={onOpen}
              onMenu={onMenu}
            />
          ))}
        </Animated.View>
      )}
    </View>
  );
}

/** Fold arrow that turns as its branch opens. */
function Caret({ open, onPress }: { open: boolean; onPress: () => void }) {
  const turn = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    turn.set(withSpring(open ? 1 : 0, { damping: 18, stiffness: 260 }));
  }, [open, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 180}deg` }] }));
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.caret, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={open ? 'Fold' : 'Unfold'}
      accessibilityState={{ expanded: open }}
    >
      <Animated.View style={[styles.caretDisc, style]}>
        <Feather name="chevron-down" size={18} color={colors.ink} />
      </Animated.View>
    </Pressable>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    root: { flex: 1 },
    stack: { gap: 14 },
    results: { paddingTop: 16, paddingHorizontal: PAGE },
    section: { marginTop: 20, paddingHorizontal: PAGE },
    first: { paddingTop: 16 },
    pressed: { opacity: 0.6 },
    words: { flex: 1, minWidth: 0 },

    // On the sage band
    band: { gap: 14, paddingBottom: 18 },
    glance: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    figureRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    figure: { ...type.hero, color: colors.ink },
    figureUnit: { fontFamily: fonts.semibold, fontSize: 17, color: colors.ink },
    week: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.inkSoft },

    // All, Unsorted, Favorites, Trash
    doorsScroll: { flexGrow: 0, marginHorizontal: -PAGE },
    doors: { gap: 8, paddingHorizontal: PAGE },
    door: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: 22,
      backgroundColor: colors.surface,
    },
    doorName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
    doorCount: { ...type.numeric, fontSize: 13, color: colors.muted },

    // Collections sit on the ground, a hairline between one and the next.
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
    node: { flexDirection: 'row', alignItems: 'center' },
    nodeMain: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
    nodeNested: { minHeight: 50 },
    nodeTitle: { ...type.item, fontSize: 15.5, color: colors.ink },
    nodeMeta: { ...type.meta, color: colors.muted },
    count: { ...type.numeric, fontSize: 14, color: colors.muted },
    branch: { marginLeft: 17, paddingLeft: 14, marginBottom: 6, borderLeftWidth: 2, borderLeftColor: colors.line },
    // 48 to press; the disc in it is 34 and ends on the page margin.
    caret: { width: touch.min, height: touch.min, marginLeft: 5, marginRight: -7, alignItems: 'center', justifyContent: 'center' },
    caretDisc: { width: 34, height: 34, borderRadius: 17, backgroundColor: wash(), alignItems: 'center', justifyContent: 'center' },
    arrow: { width: 34, textAlign: 'center' },
  }),
);
