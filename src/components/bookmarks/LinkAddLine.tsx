import { Feather } from '@expo/vector-icons';
import { useState, type ComponentRef, type Ref } from 'react';
import { StyleSheet, Text, type TextInput } from 'react-native';

import { DeskAddInput, DeskAddLine } from '@/components/desktop/controls';
import { deskType } from '@/components/desktop/frame';
import { domainOf, fetchPreview, guessType, normalizeUrl } from '@/lib/linkPreview';
import { toast, undoable } from '@/lib/undo';
import { isLive, useBookmarks, type BookmarkScope } from '@/store/bookmarks';
import { useDesk } from '@/store/desk';
import { colors, themed } from '@/theme';
import { scopeLook } from './meta';

/** Give up on a page that takes longer than this to answer. */
const READ_MS = 12_000;

/** One address, however it was typed: "https://a.com/" and "https://a.com" are the same link. */
const bare = (url: string) => url.replace(/\/$/, '');

/** Reads the page and fills in what the user has not written themselves by then. False if it can't be read. */
async function readPage(id: string, url: string) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), READ_MS);
  try {
    const page = await fetchPreview(url, ctrl.signal);
    const { bookmarks, updateBookmark } = useBookmarks.getState();
    const now = bookmarks.find((b) => b.id === id);
    if (!now) return true;
    updateBookmark(id, {
      ...(now.title === now.domain ? { title: page.title } : null),
      excerpt: now.excerpt || page.excerpt,
      cover: now.cover ?? page.cover,
      icon: now.icon ?? page.icon,
      type: page.type,
    });
    return true;
  } catch {
    // Offline, or a page that won't be read: the link keeps its site as a name.
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Paste a link, press Return. It is saved at once under its site's name, and the page's own
 * title, words and picture arrive when they have been read.
 */
export function LinkAddLine({
  scope,
  inputRef,
  onAdded,
}: {
  scope: BookmarkScope;
  inputRef: Ref<ComponentRef<typeof TextInput>>;
  /** So the page can show the new row. */
  onAdded: (id: string) => void;
}) {
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [reading, setReading] = useState<string[]>([]);
  /** The last site that would not be read, until something else is typed. */
  const [unread, setUnread] = useState<string | null>(null);

  const save = () => {
    if (!text.trim()) return;
    const url = normalizeUrl(text);
    if (!url) return setInvalid(true);
    setText('');
    const { bookmarks, collections, addBookmark } = useBookmarks.getState();
    const saved = bookmarks.find((b) => isLive(b) && bare(b.url) === bare(url));
    if (saved) {
      useDesk.getState().signal('reveal', 'bookmarks', saved.id);
      const where = scopeLook(saved.collectionId ? { collectionId: saved.collectionId } : 'unsorted', collections).name;
      return toast(`Already saved in ${where}`);
    }

    const domain = domainOf(url);
    let id = '';
    undoable(`Added ${domain}`, () => {
      id = addBookmark({
        url,
        title: domain,
        excerpt: '',
        domain,
        type: guessType(url),
        collectionId: typeof scope === 'string' ? undefined : scope.collectionId,
        tags: [],
        note: '',
        favorite: scope === 'favorites',
      });
    });
    onAdded(id);
    setUnread(null);
    setReading((r) => [...r, domain]);
    void readPage(id, url).then((read) => {
      setReading((r) => r.filter((_, i) => i !== r.indexOf(domain)));
      if (!read) setUnread(domain);
    });
  };

  return (
    <DeskAddLine invalid={invalid}>
      <Feather name="link" size={15} color={colors.inkSoft} />
      <DeskAddInput
        inputRef={inputRef}
        value={text}
        onChangeText={(t) => {
          setText(t);
          setInvalid(false);
          setUnread(null);
        }}
        onSubmit={save}
        onEscape={() => {
          setInvalid(false);
          if (text) setText('');
          else useDesk.getState().signal('list', 'bookmarks');
        }}
        placeholder="Paste a link and press Return"
      />
      {invalid ? (
        <Text style={[styles.note, { color: colors.danger }]} role="alert">
          That isn’t a link
        </Text>
      ) : reading.length > 0 ? (
        <Text style={styles.note} numberOfLines={1}>
          Reading {reading[reading.length - 1]}…
        </Text>
      ) : unread ? (
        <Text style={styles.note} numberOfLines={1} role="status">
          No title found for {unread}
        </Text>
      ) : null}
    </DeskAddLine>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    note: { ...deskType.meta, flexShrink: 0, maxWidth: 220, paddingRight: 8, color: colors.inkSoft },
  }),
);
