import { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { SwipeRow } from '@/components/ui/SwipeRow';
import { rowActions } from '@/lib/rowActions';
import { useBigText } from '@/lib/useBigText';
import { contextMenuProps } from '@/lib/useDesktop';
import type { Bookmark, Collection } from '@/store/bookmarks';
import { colors, fonts, themed, touch } from '@/theme';

import { Cover, MoreTarget, StarTarget } from './BookmarkItem';
import { shortDay } from './meta';

/** Room at the sides of a page of rows. The rows run edge to edge, so a swipe does too. */
export const PAGE = 20;

/** "Deleted today", in the middle of a line. */
const inLine = (day: string) => day.replace(/^(Today|Yesterday)/, (w) => w.toLowerCase());

export type LinkActions = {
  onOpen: () => void;
  onMenu: () => void;
  onToggleFavorite: () => void;
  onEdit?: () => void;
  /** Swiping left. Must be undoable. */
  onTrash?: () => void;
};

/**
 * Phone: a saved link as a row. Tapping opens the page, so everything else has its own way
 * in: the star, and "more" (which holding the row opens as well). `full` adds what the page
 * is about and its tags. A link in Trash has one thing to tap: its Restore or Delete menu.
 */
export function LinkRow({
  b,
  collection,
  full = false,
  onOpen,
  onMenu,
  onToggleFavorite,
  onEdit,
  onTrash,
}: LinkActions & {
  b: Bookmark;
  /** Said in the row, where it isn't obvious from the page. */
  collection?: Collection;
  full?: boolean;
}) {
  const big = useBigText();
  const { width } = useWindowDimensions();
  const trashed = !!b.deletedAt;
  const facts = [b.domain, trashed ? `Deleted ${inLine(shortDay(b.deletedAt!))}` : shortDay(b.createdAt), collection?.title].filter(Boolean);
  const tall = full || big || width < 380;

  return (
    // A beat later: the row goes away with it, and the swipe has to have ended by then.
    <SwipeRow left={trashed || !onTrash ? undefined : { label: 'Trash', icon: 'trash-2', look: 'danger', onCommit: () => setTimeout(onTrash, 0) }}>
      <View style={[styles.row, full && styles.rowFull]}>
        <Pressable
          onPress={onOpen}
          onLongPress={onMenu}
          {...contextMenuProps(onMenu)}
          style={({ pressed }) => [styles.main, full && styles.mainFull, pressed && styles.pressed]}
          accessibilityRole={trashed ? 'button' : 'link'}
          accessibilityLabel={[b.title, ...facts, b.favorite && !trashed && 'favorite'].filter(Boolean).join(', ')}
          accessibilityHint={trashed ? 'Restore it or delete it for good' : undefined}
          {...rowActions([
            ...(onEdit ? [{ label: 'Edit', run: onEdit }] : []),
            ...(onTrash ? [{ label: 'Move to Trash', run: onTrash }] : []),
            { label: 'More', run: onMenu },
          ])}
        >
          {!big && <Cover b={b} style={full ? styles.coverFull : styles.cover} iconSize={full ? 22 : 18} />}
          <View style={styles.words}>
            <Text style={styles.title} numberOfLines={tall ? 2 : 1}>
              {b.title}
            </Text>
            {full && !!b.excerpt && (
              <Text style={styles.excerpt} numberOfLines={1}>
                {b.excerpt}
              </Text>
            )}
            {full && b.tags.length > 0 && (
              <Text style={styles.tags} numberOfLines={1}>
                {b.tags.map((t) => `#${t}`).join('  ')}
              </Text>
            )}
            {big ? (
              <Text style={styles.meta} numberOfLines={2}>
                {facts.join(' · ')}
              </Text>
            ) : (
              // A long address gives way, not the day.
              <View style={styles.metaLine}>
                <Text style={[styles.meta, styles.site]} numberOfLines={1}>
                  {facts[0]}
                </Text>
                <Text style={[styles.meta, styles.rest]} numberOfLines={1}>
                  {`\u00a0· ${facts.slice(1).join(' · ')}`}
                </Text>
              </View>
            )}
          </View>
          {trashed && <Feather name="more-horizontal" size={19} color={colors.muted} style={styles.dots} />}
        </Pressable>
        {!trashed && (
          <View style={[styles.tools, full && styles.toolsFull]}>
            <StarTarget b={b} onPress={onToggleFavorite} />
            <MoreTarget b={b} onPress={onMenu} />
          </View>
        )}
      </View>
    </SwipeRow>
  );
}

/** Hairline between two rows. It stays put while a row is swiped. */
export function LinkRule() {
  return <View style={styles.rule} />;
}

const styles = themed((colors) =>
  StyleSheet.create({
    // The two buttons end past the margin, so that the dots themselves sit on it.
    row: { flexDirection: 'row', alignItems: 'center', minHeight: touch.rowTall, paddingRight: PAGE - 14 },
    rowFull: { alignItems: 'flex-start' },
    main: { flex: 1, minWidth: 0, minHeight: touch.rowTall, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: PAGE, paddingVertical: 9 },
    mainFull: { alignItems: 'flex-start', paddingVertical: 13 },
    pressed: { opacity: 0.6 },
    cover: { width: 44, height: 44, borderRadius: 14 },
    coverFull: { width: 58, height: 58, borderRadius: 18 },
    words: { flex: 1, minWidth: 0 },
    title: { fontFamily: fonts.semibold, fontSize: 15.5, lineHeight: 20, color: colors.ink },
    excerpt: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 2 },
    tags: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 17, color: colors.forestInk, marginTop: 3 },
    meta: { fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 17, color: colors.muted, marginTop: 2 },
    metaLine: { flexDirection: 'row' },
    site: { flexShrink: 1, minWidth: 48 },
    rest: { flexShrink: 0, maxWidth: '75%' },
    dots: { marginRight: 14, alignSelf: 'center' },
    tools: { flexDirection: 'row' },
    // Level with the first line of the title.
    toolsFull: { marginTop: -1 },
    rule: { height: StyleSheet.hairlineWidth, marginHorizontal: PAGE, backgroundColor: colors.line },
  }),
);
