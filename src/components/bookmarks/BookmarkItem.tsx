import { Feather, Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { relativeDay } from '@/lib/format';
import { contextMenuProps } from '@/lib/useDesktop';
import type { Bookmark, BookmarkType, BookmarkView, Collection } from '@/store/bookmarks';
import { colors, fonts, isDark, themed, touch } from '@/theme';

import { shortDay } from './meta';
import { StarMark } from './Star';

export const TYPE_ICON: Record<BookmarkType, React.ComponentProps<typeof Feather>['name']> = {
  link: 'link-2',
  article: 'file-text',
  video: 'play-circle',
  image: 'image',
  document: 'file',
};

/** Soft colour per site, so covers without an image still look distinct. */
const TINTS = ['#F3DDBE', '#DDE8CF', '#E5DAF0', '#D6E6EE', '#F2D9DC', '#E8E2D3'];
const TINTS_DARK = ['#3A2C1E', '#26321F', '#2E2638', '#1F2E35', '#362326', '#302A20'];
function tintFor(domain: string) {
  let h = 0;
  for (let i = 0; i < domain.length; i++) h = (h * 31 + domain.charCodeAt(i)) >>> 0;
  const set = isDark() ? TINTS_DARK : TINTS;
  return set[h % set.length];
}

/** Site icon, or the site's first letter when it has none (or it fails to load). */
export function Favicon({ b, size = 18 }: { b: Pick<Bookmark, 'icon' | 'domain'>; size?: number }) {
  const [failed, setFailed] = useState(false);
  // No saved icon? Ask the site itself for its favicon (nobody else is told).
  const uri = b.icon ?? (b.domain.includes('.') ? `https://${b.domain}/favicon.ico` : undefined);
  if (uri && !failed) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: size / 4 }}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 4,
        backgroundColor: colors.ink,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontFamily: fonts.bold, fontSize: size * 0.55, color: colors.onInk }}>
        {b.domain.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/** Preview image; falls back to a tinted tile with the site icon. */
export function Cover({
  b,
  style,
  iconSize = 28,
}: {
  b: Pick<Bookmark, 'cover' | 'icon' | 'domain' | 'type'>;
  style?: StyleProp<ViewStyle>;
  iconSize?: number;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={[styles.cover, { backgroundColor: tintFor(b.domain) }, style]}>
      {b.cover && !failed ? (
        <Image source={{ uri: b.cover }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(true)} />
      ) : (
        <Favicon b={b} size={iconSize} />
      )}
      {b.type === 'video' && (
        <View style={styles.play}>
          <Feather name="play" size={iconSize * 0.5} color={colors.cream} />
        </View>
      )}
    </View>
  );
}

type Props = {
  b: Bookmark;
  /** The list view has rows of its own: LinkRow on the phone, the desk's list on the desktop. */
  view: Exclude<BookmarkView, 'list'>;
  collection?: Collection;
  onOpen: () => void;
  onMenu: () => void;
  onToggleFavorite: () => void;
  /**
   * Desktop cards and grid: the <DeskRow> around it takes the presses, so here it is only
   * drawn, ringed while it is the selected one. Leave it out on phones.
   */
  selected?: boolean;
};

/** A favourite is a filled star, so it doesn't take a sharp eye for colour to tell. */
export function PhoneStar({ on, size }: { on: boolean; size: number }) {
  return <Ionicons name={on ? 'star' : 'star-outline'} size={size} color={on ? colors.acornCap : colors.muted} />;
}

/** Phone: the star as a button. */
export function StarTarget({ b, onPress }: { b: Bookmark; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.target, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={b.favorite ? `Remove ${b.title} from favorites` : `Add ${b.title} to favorites`}
    >
      <PhoneStar on={b.favorite} size={20} />
    </Pressable>
  );
}

/** Phone: opens the menu that holding the link does. */
export function MoreTarget({ b, onPress }: { b: Bookmark; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.target, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`More for ${b.title}`}
    >
      <Feather name="more-horizontal" size={19} color={colors.muted} />
    </Pressable>
  );
}

/** A link as a card with its picture, one across or (`grid`) several. */
export function BookmarkItem({ selected, ...props }: Props) {
  return selected === undefined ? <PhoneCard {...props} /> : <DeskCard {...props} selected={selected} />;
}

function DeskCard({ b, view, collection, selected }: Pick<Props, 'b' | 'view' | 'collection'> & { selected: boolean }) {
  const meta = (
    <View style={styles.meta}>
      {/* Without a preview image the cover already shows the site icon. */}
      {(b.cover || view === 'grid') && <Favicon b={b} size={14} />}
      <Text style={styles.metaText} numberOfLines={1}>
        {b.domain}
        {view !== 'grid' && ` · ${relativeDay(b.createdAt)}`}
      </Text>
      {collection && view !== 'grid' && (
        <View style={styles.collection}>
          <View style={[styles.dot, { backgroundColor: collection.color }]} />
          <Text style={styles.collectionText} numberOfLines={1}>
            {collection.title}
          </Text>
        </View>
      )}
    </View>
  );

  if (view === 'grid') {
    return (
      <View style={[styles.gridCard, styles.desk, selected && styles.deskOn]}>
        <Cover b={b} style={styles.gridCover} />
        <View style={styles.gridBody}>
          <Text style={styles.gridTitle} numberOfLines={2}>
            {b.title}
          </Text>
          <View style={styles.gridFoot}>
            {meta}
            {b.favorite && (
              <View style={styles.deskStar}>
                <StarMark on size={12} />
              </View>
            )}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.card, styles.desk, selected && styles.deskOn]}>
      <Cover b={b} style={styles.cardCover} iconSize={40} />
      <View style={styles.cardBody}>
        <View style={styles.titleRow}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {b.title}
          </Text>
          {b.favorite && <StarMark on size={15} />}
        </View>
        <Words b={b} />
        {b.tags.length > 0 && (
          <View style={styles.tags}>
            {b.tags.slice(0, 4).map((t) => (
              <Text key={t} style={styles.tag}>
                #{t}
              </Text>
            ))}
          </View>
        )}
        {meta}
      </View>
    </View>
  );
}

function Words({ b }: { b: Bookmark }) {
  return (
    <>
      {b.excerpt ? (
        <Text style={styles.excerpt} numberOfLines={2}>
          {b.excerpt}
        </Text>
      ) : null}
      {b.note ? (
        <Text style={styles.note} numberOfLines={2}>
          {b.note}
        </Text>
      ) : null}
    </>
  );
}

/** Phone: the picture and words open the page; the star and "more" are buttons beside them, not inside. */
function PhoneCard({ b, view, collection, onOpen, onMenu, onToggleFavorite }: Omit<Props, 'selected'>) {
  const grid = view === 'grid';
  const day = shortDay(b.createdAt);
  return (
    <View style={grid ? [styles.gridCard, styles.gridCell] : styles.card}>
      <Pressable
        onPress={onOpen}
        onLongPress={onMenu}
        {...contextMenuProps(onMenu)}
        style={({ pressed }) => pressed && styles.pressed}
        accessibilityRole="link"
        accessibilityLabel={[b.title, b.domain, day, collection?.title, b.favorite && 'favorite'].filter(Boolean).join(', ')}
      >
        <Cover b={b} style={grid ? styles.gridCover : styles.cardCover} iconSize={grid ? 28 : 40} />
        <View style={[styles.phoneBody, grid && styles.phoneBodyGrid]}>
          <Text style={grid ? styles.gridTitle : styles.cardTitlePhone} numberOfLines={2}>
            {b.title}
          </Text>
          {!grid && <Words b={b} />}
          {!grid && b.tags.length > 0 && (
            <Text style={styles.tagLine} numberOfLines={1}>
              {b.tags.map((t) => `#${t}`).join('  ')}
            </Text>
          )}
        </View>
      </Pressable>
      <View style={[styles.phoneFoot, grid && styles.phoneFootGrid]}>
        {grid && b.favorite && <PhoneStar on size={14} />}
        <Text style={[styles.metaText, styles.phoneMeta]} numberOfLines={1}>
          {grid ? b.domain : [b.domain, day, collection?.title].filter(Boolean).join(' · ')}
        </Text>
        {!grid && <StarTarget b={b} onPress={onToggleFavorite} />}
        <MoreTarget b={b} onPress={onMenu} />
      </View>
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
  pressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
  cover: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  play: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(42,29,20,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  excerpt: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 3 },
  note: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft,
    marginTop: 6,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: colors.honey,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 7 },
  tag: {
    fontFamily: fonts.semibold,
    fontSize: 11.5,
    lineHeight: 22,
    height: 22,
    paddingHorizontal: 8,
    borderRadius: 11,
    overflow: 'hidden',
    color: colors.inkSoft,
    backgroundColor: colors.chip,
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, flexShrink: 1 },
  metaText: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 12, color: colors.muted },
  collection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginLeft: 'auto',
    paddingLeft: 8,
    maxWidth: 120,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  collectionText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkSoft },

  target: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },

  // Phone cards: words, then a foot with the buttons.
  phoneBody: { paddingHorizontal: 14, paddingTop: 12 },
  phoneBodyGrid: { paddingHorizontal: 12, paddingTop: 10 },
  cardTitlePhone: { fontFamily: fonts.semibold, fontSize: 16.5, lineHeight: 22, color: colors.ink },
  tagLine: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 17, color: colors.forestInk, marginTop: 6 },
  phoneFoot: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14 },
  phoneFootGrid: { gap: 5, paddingLeft: 12 },
  phoneMeta: { flex: 1, fontSize: 12.5 },

  // Desktop cards: the same card with the window's smaller corners.
  desk: { flex: 1, borderRadius: 12, boxShadow: `0 0 0 1px ${colors.line}` },
  deskStar: { marginTop: 6, marginLeft: 'auto' },
  deskOn: { boxShadow: `0 0 0 2px ${colors.forestInk}` },

  // Cards
  card: { borderRadius: 28, borderCurve: 'continuous', backgroundColor: colors.surface, overflow: 'hidden' },
  cardCover: { height: 150 },
  cardBody: { padding: 14, paddingTop: 12 },
  cardTitle: { flex: 1, fontFamily: fonts.semibold, fontSize: 16.5, lineHeight: 22, color: colors.ink },

  // Grid
  gridCell: { width: '48.5%' },
  gridCard: { borderRadius: 22, borderCurve: 'continuous', backgroundColor: colors.surface, overflow: 'hidden' },
  gridCover: { height: 96 },
  gridBody: { padding: 10, paddingTop: 8 },
  gridTitle: { fontFamily: fonts.semibold, fontSize: 13.5, lineHeight: 18, color: colors.ink, minHeight: 36 },
  gridFoot: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  }),
);
