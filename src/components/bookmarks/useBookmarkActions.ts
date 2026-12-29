import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Share } from 'react-native';

import { ask } from '@/lib/ask';
import { openMenu, type Anchor, type MenuEntry } from '@/lib/deskMenu';
import { relativeDay } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { openLink } from '@/lib/openLink';
import { toast, undoable } from '@/lib/undo';
import {
  collectionPath,
  collectionSubtree,
  flattenCollections,
  isLive,
  useBookmarks,
  type Bookmark,
  type Collection,
} from '@/store/bookmarks';
import { showSide } from '@/components/desktop/DeskSplit';
import { useDesk } from '@/store/desk';
import { plural } from './meta';

/**
 * What you can do to a bookmark or a collection (open, hold menus, trash), shared by the
 * Bookmarks home page and the collection pages so both behave the same.
 *
 * The menus take a place on screen (`at`) on the desktop and open there; without one they
 * are the phone's dialogs.
 */
export function useBookmarkActions() {
  const {
    bookmarks,
    collections,
    setScope,
    toggleFavorite,
    updateBookmark,
    removeBookmark,
    restoreBookmark,
    purgeBookmark,
    markOpened,
    removeCollection,
  } = useBookmarks();

  /** Live links per collection, counting everything nested inside it. */
  const counts = useMemo(() => {
    const live = bookmarks.filter(isLive);
    const map = new Map<string, number>();
    for (const c of collections) {
      const ids = collectionSubtree(collections, c.id);
      map.set(c.id, live.filter((b) => b.collectionId && ids.has(b.collectionId)).length);
    }
    return map;
  }, [bookmarks, collections]);

  const pathOf = (c: Collection) =>
    collectionPath(collections, c.id)
      .map((x) => x.title)
      .join(' / ');

  const open = (b: Bookmark) => {
    markOpened(b.id);
    openLink(b.url);
  };

  const heavy = haptics.hold;

  const move = (b: Bookmark, collectionId: string | undefined, name: string) => {
    if (collectionId !== b.collectionId) undoable(`Moved ${b.title} to ${name}`, () => updateBookmark(b.id, { collectionId }), { toast: true });
  };

  const moveTo = (b: Bookmark) =>
    ask('Move to', b.title, [
      ...(b.collectionId ? [{ text: 'Unsorted', onPress: () => move(b, undefined, 'Unsorted') }] : []),
      ...flattenCollections(collections)
        .filter(({ collection }) => collection.id !== b.collectionId)
        .map(({ collection }) => ({
          text: pathOf(collection),
          onPress: () => move(b, collection.id, collection.title),
        })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);

  // ---- Desktop: menus at the pointer ----

  const trash = (b: Bookmark) => undoable(`Moved ${b.title} to Trash`, () => removeBookmark(b.id), { toast: true });

  /** Every collection, with the link's own one ticked. */
  const moveEntries = (b: Bookmark): MenuEntry[] => {
    const to = (collectionId: string | undefined, name: string) => () => move(b, collectionId, name);
    return [
      { label: 'Unsorted', checked: !b.collectionId, onPress: to(undefined, 'Unsorted') },
      ...(collections.length ? (['separator'] as const) : []),
      ...flattenCollections(collections).map(
        ({ collection: c, depth }): MenuEntry => ({
          label: c.title,
          dot: c.color,
          indent: depth,
          checked: c.id === b.collectionId,
          onPress: to(c.id, c.title),
        }),
      ),
    ];
  };

  const copyLink = (b: Bookmark) => {
    Clipboard.setStringAsync(b.url).then(() => toast('Link copied'), () => {});
  };

  const deskMenu = (b: Bookmark, at: Anchor) =>
    openMenu(at, [
      { label: 'Open', icon: 'external-link', keys: '⏎', onPress: () => open(b) },
      {
        label: 'Show details',
        icon: 'info',
        keys: 'Space',
        onPress: () => {
          useDesk.getState().select('bookmarks', b.id);
          showSide();
        },
      },
      { label: 'Copy link', icon: 'copy', onPress: () => copyLink(b) },
      {
        label: b.favorite ? 'Remove from Favorites' : 'Add to Favorites',
        icon: 'star',
        onPress: () => undoable(b.favorite ? 'Removed from Favorites' : 'Added to Favorites', () => toggleFavorite(b.id)),
      },
      { label: 'Move to', icon: 'folder', submenu: moveEntries(b) },
      'separator',
      { label: 'Move to Trash', icon: 'trash-2', danger: true, keys: '⌫', onPress: () => trash(b) },
    ]);

  const askPurge = (b: Bookmark) =>
    ask('Delete forever?', `${b.title} can't be brought back.`, [
      { text: 'Delete', style: 'destructive', onPress: () => purgeBookmark(b.id) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const askRemoveCollection = (c: Collection, run: () => void) => {
    const inside = collections.filter((x) => x.parentId === c.id).length;
    ask(
      `Delete “${c.title}”?`,
      `Its links move to Unsorted${inside ? ' and the collections inside move up a level' : ''}. Nothing else is deleted.`,
      [
        { text: 'Delete', style: 'destructive', onPress: run },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  const bookmarkMenu = (b: Bookmark, at?: Anchor) => {
    if (at) return deskMenu(b, at);
    heavy();
    ask(b.title, b.domain, [
      { text: 'Open', onPress: () => open(b) },
      { text: b.favorite ? 'Remove from favorites' : 'Add to favorites', onPress: () => toggleFavorite(b.id) },
      { text: 'Edit', onPress: () => router.push({ pathname: '/add-bookmark', params: { id: b.id } }) },
      { text: 'Move to…', onPress: () => moveTo(b) },
      {
        text: 'Copy link',
        onPress: () => {
          Clipboard.setStringAsync(b.url).catch(() => {});
          haptics.confirm();
        },
      },
      { text: 'Share…', onPress: () => Share.share({ message: b.url, url: b.url }).catch(() => {}) },
      { text: 'Move to Trash', style: 'destructive', onPress: () => trash(b) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  /** A link in Trash: bring it back, or delete it for good. */
  const trashMenu = (b: Bookmark, at?: Anchor) => {
    if (at) {
      return openMenu(at, [
        {
          label: 'Restore',
          icon: 'corner-up-left',
          onPress: () => undoable(`Restored ${b.title}`, () => restoreBookmark(b.id), { toast: true }),
        },
        { label: 'Copy link', icon: 'copy', onPress: () => copyLink(b) },
        'separator',
        { label: 'Delete forever', icon: 'trash-2', danger: true, keys: '⌫', onPress: () => askPurge(b) },
      ]);
    }
    heavy();
    ask(b.title, b.deletedAt ? `Deleted ${relativeDay(b.deletedAt).toLowerCase()}` : b.domain, [
      {
        text: 'Restore',
        onPress: () => {
          undoable(`Restored ${b.title}`, () => restoreBookmark(b.id), { toast: true });
          haptics.confirm();
        },
      },
      {
        text: 'Delete forever',
        style: 'destructive',
        onPress: () => askPurge(b),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const collectionMenu = (c: Collection, at?: Anchor) => {
    const inner = () => router.push({ pathname: '/collection', params: { parentId: c.id } });
    const edit = () => router.push({ pathname: '/collection', params: { id: c.id } });
    if (at) {
      return openMenu(at, [
        { label: 'New collection inside', icon: 'folder-plus', onPress: inner },
        { label: 'Edit collection', icon: 'edit-2', onPress: edit },
        'separator',
        {
          label: 'Delete collection',
          icon: 'trash-2',
          danger: true,
          onPress: () => askRemoveCollection(c, () => undoable(`Deleted ${c.title}`, () => removeCollection(c.id), { toast: true })),
        },
      ]);
    }
    heavy();
    const inside = collections.filter((x) => x.parentId === c.id).length;
    ask(c.title, [plural(counts.get(c.id) ?? 0, 'link'), inside ? plural(inside, 'folder') : ''].filter(Boolean).join(' · '), [
      { text: 'Open', onPress: () => setScope({ collectionId: c.id }) },
      { text: 'New collection inside', onPress: inner },
      { text: 'Edit collection', onPress: edit },
      {
        text: 'Delete collection',
        style: 'destructive',
        onPress: () => askRemoveCollection(c, () => removeCollection(c.id)),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return { counts, pathOf, open, bookmarkMenu, trashMenu, collectionMenu, trash, moveEntries };
}
