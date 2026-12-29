import * as Clipboard from 'expo-clipboard';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DeskButton, DeskInput, DeskSelect, SideField } from '@/components/desktop/controls';
import { deskType } from '@/components/desktop/frame';
import { TagField } from '@/components/notes/TagField';
import { ask } from '@/lib/ask';
import { relativeDay } from '@/lib/format';
import { toast, undoable } from '@/lib/undo';
import { isLive, useBookmarks, type Bookmark } from '@/store/bookmarks';
import { tagCounts } from '@/store/notes';
import { themed } from '@/theme';

import { Cover } from './BookmarkItem';
import { StarButton } from './Star';
import { useBookmarkActions } from './useBookmarkActions';

export const askPurge = (b: Bookmark) =>
  ask('Delete forever?', `${b.title} can't be brought back.`, [
    { text: 'Delete', style: 'destructive', onPress: () => useBookmarks.getState().purgeBookmark(b.id) },
    { text: 'Cancel', style: 'cancel' },
  ]);

/** The side column for one link: everything about it, editable in place. One in Trash can only come back or go. */
export function BookmarkInspector({ b }: { b: Bookmark }) {
  const { bookmarks, collections, updateBookmark, restoreBookmark } = useBookmarks();
  const { open, trash, moveEntries } = useBookmarkActions();
  const known = useMemo(() => tagCounts(bookmarks.filter(isLive)).map(([t]) => t), [bookmarks]);
  const collection = collections.find((c) => c.id === b.collectionId);
  const edit = (patch: Partial<Omit<Bookmark, 'id' | 'createdAt'>>, label = `Edited ${b.title}`) =>
    undoable(label, () => updateBookmark(b.id, patch));

  const address = (
    <Text style={styles.url} numberOfLines={1} selectable>
      {b.url.replace(/^https?:\/\/(www\.)?/, '')}
    </Text>
  );
  const links = (
    <>
      <DeskButton label="Open" icon="external-link" onPress={() => open(b)} />
      <DeskButton
        label="Copy link"
        icon="copy"
        onPress={() => void Clipboard.setStringAsync(b.url).then(() => toast('Link copied'), () => {})}
      />
    </>
  );

  if (!isLive(b)) {
    return (
      <>
        <Cover b={b} style={styles.cover} iconSize={36} />
        <Text style={styles.title}>{b.title}</Text>
        {address}
        <View style={styles.actions}>{links}</View>
        <Text style={styles.when}>Deleted {relativeDay(b.deletedAt!).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase())}</Text>
        <View style={styles.foot}>
          <DeskButton
            label="Restore"
            icon="corner-up-left"
            onPress={() => undoable(`Restored ${b.title}`, () => restoreBookmark(b.id), { toast: true })}
          />
          <DeskButton label="Delete forever" kind="danger" onPress={() => askPurge(b)} />
        </View>
      </>
    );
  }

  return (
    <>
      <Cover b={b} style={styles.cover} iconSize={36} />
      <SideField label="Title">
        <DeskInput
          block="bookmarks"
          label="Title"
          value={b.title}
          lines={3}
          onCommit={(v) => edit({ title: v.trim() || b.domain })}
        />
      </SideField>
      {address}
      <View style={styles.actions}>
        {links}
        <View style={styles.gap} />
        <StarButton b={b} size={28} />
      </View>
      <SideField label="Collection">
        <DeskSelect
          label="Collection"
          value={collection?.title ?? 'Unsorted'}
          dot={collection?.color}
          icon={collection ? undefined : 'inbox'}
          items={() => moveEntries(b)}
          width={259}
        />
      </SideField>
      <View style={styles.tags}>
        <Text style={styles.label}>Tags</Text>
        <TagField block="bookmarks" tags={b.tags} known={known} onChange={(tags, label) => edit({ tags }, label)} />
      </View>
      <SideField label="Note">
        <DeskInput
          block="bookmarks"
          label="Note"
          placeholder="Why you saved it"
          value={b.note}
          multiline
          lines={3}
          onCommit={(v) => edit({ note: v.trim() })}
        />
      </SideField>
      <View style={styles.last}>
        <Text style={styles.when}>Saved {relativeDay(b.createdAt).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase())}</Text>
        <DeskButton label="Move to Trash" kind="danger" onPress={() => trash(b)} />
      </View>
    </>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    // Out to the edges of the column, past its padding.
    cover: { height: 140, marginTop: -16, marginHorizontal: -20, marginBottom: 14 },
    title: { ...deskType.page, color: colors.ink, marginBottom: 6 },
    url: { ...deskType.meta, color: colors.inkSoft, marginTop: -4 },
    actions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, marginBottom: 16 },
    gap: { flex: 1 },
    label: { ...deskType.head, color: colors.inkSoft },
    // Not a <SideField>: the offers under the field lie over what follows.
    tags: { gap: 5, marginBottom: 12, zIndex: 5 },
    last: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginRight: -10 },
    when: { ...deskType.meta, color: colors.inkSoft },
    foot: { flexDirection: 'row', gap: 6, marginTop: 16 },
  }),
);
