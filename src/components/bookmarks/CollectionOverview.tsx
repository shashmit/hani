import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SideHead } from '@/components/desktop/controls';
import { BLEED, CONTROL_H, desk, deskType, R, ROW_H } from '@/components/desktop/frame';
import { contextMenuProps } from '@/lib/useDesktop';
import { useBookmarks, type Bookmark, type BookmarkScope } from '@/store/bookmarks';
import { tagCounts } from '@/store/notes';
import { colors, themed } from '@/theme';

import { plural, scopeLook, shortDay } from './meta';
import { useBookmarkActions } from './useBookmarkActions';

type Hover = { hovered?: boolean };

/** The side column with nothing selected: the open place, the collections inside it, and its tags to filter by. */
export function CollectionOverview({
  scope,
  links,
  tags,
  onTag,
}: {
  scope: BookmarkScope;
  /** Every link in the place, before search and filters. */
  links: Bookmark[];
  /** Tags filtered by. */
  tags: string[];
  onTag: (tag: string) => void;
}) {
  const collections = useBookmarks((s) => s.collections);
  const setScope = useBookmarks((s) => s.setScope);
  const { counts, collectionMenu } = useBookmarkActions();
  const look = scopeLook(scope, collections);
  const parentId = typeof scope === 'string' ? undefined : scope.collectionId;
  // The sidebar lists the outermost collections, so only an open collection shows what is inside it.
  const holds = !!parentId;
  const inside = collections.filter((c) => c.parentId === parentId).sort((a, b) => a.createdAt - b.createdAt);
  const used = useMemo(() => tagCounts(links), [links]);
  const last = links.reduce((at, b) => Math.max(at, b.createdAt), 0);

  if (scope === 'trash') {
    return (
      <>
        <Text style={styles.name}>{look.name}</Text>
        <Text style={styles.meta}>Deleted links wait here until you empty the Trash.</Text>
      </>
    );
  }
  return (
    <>
      {/* The page beside it already has the name and the count. */}
      <SideHead
        title={parentId ? 'Collection' : 'Overview'}
        action={parentId ? { label: 'Edit', onPress: () => router.push({ pathname: '/collection', params: { id: parentId } }) } : undefined}
      />
      <Text style={styles.meta}>
        {last ? `Last saved ${shortDay(last).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase())}` : 'Nothing saved here yet'}
      </Text>

      {holds && (
        <View style={styles.part}>
          <SideHead title="Collections" />
          {inside.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => setScope({ collectionId: c.id })}
              {...contextMenuProps((at) => collectionMenu(c, at))}
              style={({ hovered }: Hover) => [styles.row, hovered && { backgroundColor: desk.hover }]}
              accessibilityRole="button"
              accessibilityLabel={`${c.title}, ${plural(counts.get(c.id) ?? 0, 'link')}`}
            >
              <View style={[styles.dot, { backgroundColor: c.color }]} />
              <Text style={styles.rowText} numberOfLines={1}>
                {c.title}
              </Text>
              <Text style={styles.count}>{counts.get(c.id) ?? 0}</Text>
            </Pressable>
          ))}
          <Pressable
            onPress={() => router.push({ pathname: '/collection', params: parentId ? { parentId } : {} })}
            style={({ hovered }: Hover) => [styles.row, hovered && { backgroundColor: desk.hover }]}
            accessibilityRole="button"
            accessibilityLabel={parentId ? `New collection in ${look.name}` : 'Add a collection'}
          >
            <Feather name="plus" size={13} color={colors.forestInk} style={styles.plus} />
            <Text style={[styles.rowText, { color: colors.forestInk }]}>New collection</Text>
          </Pressable>
        </View>
      )}

      {used.length > 0 && (
        <View style={styles.part}>
          <SideHead title="Tags" />
          <View style={styles.chips}>
            {used.map(([t, n]) => {
              const on = tags.includes(t);
              return (
                <Pressable
                  key={t}
                  onPress={() => onTag(t)}
                  style={({ hovered }: Hover) => [styles.chip, hovered && !on && { backgroundColor: colors.line }, on && styles.chipOn]}
                  accessibilityRole="button"
                  accessibilityLabel={`Tag ${t}, ${plural(n, 'link')}`}
                  aria-pressed={on}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                    #{t}
                  </Text>
                  <Text style={[styles.chipCount, on && styles.chipTextOn]}>{n}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    name: { ...deskType.page, color: colors.ink },
    meta: { ...deskType.meta, color: colors.inkSoft, marginTop: 2 },
    part: { marginTop: 22 },
    row: {
      height: ROW_H,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      marginHorizontal: -BLEED,
      paddingHorizontal: BLEED,
      borderRadius: R.row,
    },
    dot: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 2 },
    plus: { width: 12, textAlign: 'center' },
    rowText: { ...deskType.row, flex: 1, color: colors.ink },
    count: { ...deskType.meta, color: colors.inkSoft, fontVariant: ['tabular-nums'] },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: {
      height: CONTROL_H - 4,
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 8,
      borderRadius: R.control,
      backgroundColor: colors.chip,
    },
    chipOn: { backgroundColor: colors.sageSoft, boxShadow: `inset 0 0 0 1px ${colors.forestInk}` },
    chipText: { ...deskType.meta, flexShrink: 1, color: colors.ink },
    chipCount: { ...deskType.key, color: colors.inkSoft, fontVariant: ['tabular-nums'] },
    chipTextOn: { color: colors.forestInk },
  }),
);
