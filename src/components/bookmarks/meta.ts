import type { IconName } from '@/components/ui/BottomDrawer';
import {
  collectionSubtree,
  isLive,
  type Bookmark,
  type BookmarkScope,
  type BookmarkSort,
  type BookmarkType,
  type BookmarkView,
  type Collection,
} from '@/store/bookmarks';
import { colors } from '@/theme';

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const VIEWS: { view: BookmarkView; icon: IconName; label: string }[] = [
  { view: 'list', icon: 'list', label: 'List' },
  { view: 'cards', icon: 'square', label: 'Cards' },
  { view: 'grid', icon: 'grid', label: 'Grid' },
];

export const SORTS: { sort: BookmarkSort; label: string; icon: IconName }[] = [
  { sort: 'new', label: 'Newest first', icon: 'arrow-down' },
  { sort: 'old', label: 'Oldest first', icon: 'arrow-up' },
  { sort: 'title', label: 'Title A–Z', icon: 'type' },
  { sort: 'site', label: 'By site', icon: 'globe' },
];

/** Kinds of link, Raindrop-style, each with its own icon and colour. */
export const TYPES: { type: BookmarkType; label: string; icon: IconName; color: string }[] = [
  { type: 'article', label: 'Articles', icon: 'file-text', color: '#3F7C9E' },
  { type: 'video', label: 'Videos', icon: 'play-circle', color: '#C7475B' },
  { type: 'image', label: 'Images', icon: 'image', color: '#7A5EA8' },
  { type: 'document', label: 'Documents', icon: 'file', color: '#B8542E' },
  { type: 'link', label: 'Links', icon: 'link-2', color: '#1F4A36' },
];
export const typeInfo = (t: BookmarkType) => TYPES.find((x) => x.type === t)!;

export const TAG_COLOR = '#B07A1E';

/** The four places every bookmark can be seen from, besides your collections. Theme colours are read live. */
export const SYSTEM: Record<
  'all' | 'unsorted' | 'favorites' | 'trash',
  { name: string; blurb: string; icon: IconName; color: string }
> = {
  all: { name: 'All items', blurb: 'Every link you saved', icon: 'layers', get color() { return colors.forest; } },
  unsorted: { name: 'Unsorted', blurb: 'Not in a collection', icon: 'inbox', color: '#7B6A5C' },
  favorites: { name: 'Favorites', blurb: 'Starred links', icon: 'star', get color() { return colors.honeyDeep; } },
  trash: { name: 'Trash', blurb: 'Deleted links', icon: 'trash-2', color: '#B5483A' },
};

/** Name, icon and colour for whatever a scope points at. */
export function scopeLook(scope: BookmarkScope, collections: Collection[]) {
  if (scope === 'home') return { name: 'Bookmarks', icon: 'bookmark' as IconName, color: colors.forest };
  if (typeof scope === 'string') return SYSTEM[scope];
  const c = collections.find((x) => x.id === scope.collectionId);
  return c
    ? { name: c.title, icon: c.icon as IconName, color: c.color }
    : { name: SYSTEM.all.name, icon: SYSTEM.all.icon, color: SYSTEM.all.color };
}

/** The links a place shows, before search and filters. A collection counts those nested inside it. */
export function linksIn(scope: BookmarkScope, bookmarks: Bookmark[], collections: Collection[]) {
  if (scope === 'trash') return bookmarks.filter((b) => !isLive(b));
  const live = bookmarks.filter(isLive);
  if (scope === 'all' || scope === 'home') return live;
  if (scope === 'unsorted') return live.filter((b) => !b.collectionId);
  if (scope === 'favorites') return live.filter((b) => b.favorite);
  const ids = collectionSubtree(collections, scope.collectionId);
  return live.filter((b) => b.collectionId && ids.has(b.collectionId));
}

/** `q` is trimmed and in lower case. */
export const linkMatches = (b: Bookmark, q: string) =>
  [b.title, b.excerpt, b.url, b.note, ...b.tags].some((s) => s.toLowerCase().includes(q));

/** Order of links per sort. Trash has its own: last deleted first. */
export const LINK_ORDER: Record<BookmarkSort | 'trash', (a: Bookmark, b: Bookmark) => number> = {
  new: (a, b) => b.createdAt - a.createdAt,
  old: (a, b) => a.createdAt - b.createdAt,
  title: (a, b) => a.title.localeCompare(b.title),
  site: (a, b) => a.domain.localeCompare(b.domain) || b.createdAt - a.createdAt,
  trash: (a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0),
};

/** A day for a narrow column: "Today", "Yesterday", "Nov 17", or "Nov 17, 2025". */
export function shortDay(ts: number, now = Date.now()) {
  const d = new Date(ts);
  const n = new Date(now);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(n) - startOf(d)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== n.getFullYear() ? { year: 'numeric' } : {}),
  });
}
