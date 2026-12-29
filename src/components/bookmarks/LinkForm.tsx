import { Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Cover, PhoneStar } from '@/components/bookmarks/BookmarkItem';
import { PillButton } from '@/components/ui/PillButton';
import { Chip, Field, GoneSheet, Sheet, usePlaceholder, useSheetInput } from '@/components/ui/Sheet';
import { useDraft } from '@/lib/drafts';
import { haptics } from '@/lib/haptics';
import { domainOf, fetchPreview, guessType, normalizeUrl, type LinkPreview } from '@/lib/linkPreview';
import { openLink } from '@/lib/openLink';
import { useSettledFocus } from '@/lib/useSettledFocus';
import { collectionPath, flattenCollections, isLive, useBookmarks, type Bookmark } from '@/store/bookmarks';
import { cleanTag, tagCounts } from '@/store/notes';
import { colors, fonts, themed, touch } from '@/theme';

import { linkPatch } from './linkPatch';

/** One address, however it was typed: "http://www.a.com/" and "https://a.com" are the same page. */
const bare = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
const savedAs = (url: string | null, except?: string) =>
  url ? useBookmarks.getState().bookmarks.find((b) => isLive(b) && b.id !== except && bare(b.url) === bare(url)) : undefined;

/** Reads the page after the form has closed, and fills in what still has no words of its own. */
function readLater(id: string, url: string) {
  fetchPreview(url)
    .then((page) => {
      const { bookmarks, updateBookmark } = useBookmarks.getState();
      const now = bookmarks.find((b) => b.id === id);
      if (!now || now.url !== url) return;
      updateBookmark(id, {
        ...(now.title === now.domain ? { title: page.title } : null),
        excerpt: now.excerpt || page.excerpt,
        cover: now.cover ?? page.cover,
        icon: now.icon ?? page.icon,
        type: page.type,
      });
    })
    // Offline, or a page that won't be read: the link keeps its site as a name.
    .catch(() => {});
}

/**
 * The phone's form to save a link, or edit one (`id`). A link on the clipboard is filled in,
 * unless it is saved already: then it says where. The page's own title, words and picture
 * are read in, and saving doesn't wait for them.
 */
export function LinkForm({ id }: { id?: string }) {
  const editing = useBookmarks((s) => (id ? s.bookmarks.find((b) => b.id === id) : undefined));
  if (id && (!editing || !isLive(editing))) return <GoneSheet what="link" />;
  return <Form editing={editing} />;
}

function Form({ editing }: { editing?: Bookmark }) {
  const placeholder = usePlaceholder();
  const input = useSheetInput();
  const { bookmarks, collections, scope, setScope, addBookmark, updateBookmark } = useBookmarks();

  const draft = useDraft(editing ? `link:${editing.id}` : 'link:new', {
    // null: not touched. The link is then the one on the clipboard, and the title the page's own.
    url: (editing?.url ?? null) as string | null,
    title: (editing?.title ?? null) as string | null,
    collectionId: editing ? editing.collectionId : typeof scope === 'string' ? undefined : scope.collectionId,
    tags: editing?.tags ?? [],
    tagDraft: '',
    note: editing?.note ?? '',
    favorite: editing?.favorite ?? scope === 'favorites',
  });
  const { collectionId, tags, tagDraft, note, favorite } = draft.values;

  /** Off the clipboard. Kept out of the draft, or it would still be there after copying another. */
  const [copied, setCopied] = useState('');
  const [copiedSaved, setCopiedSaved] = useState<Bookmark>();
  const url = draft.values.url ?? copied;
  const full = normalizeUrl(url);
  /** Anything else that is filled in belongs to the link showing now. */
  const edit = (patch: Partial<typeof draft.values>) => draft.set(url && draft.values.url === null ? { url, ...patch } : patch);

  const [page, setPage] = useState<{ of: string; preview: LinkPreview } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const own: LinkPreview | undefined =
    editing && full === editing.url
      ? { title: editing.title, excerpt: editing.excerpt, cover: editing.cover, icon: editing.icon, type: editing.type }
      : undefined;
  const preview = own ?? (page && page.of === full ? page.preview : undefined);
  const loading = !!full && !preview && failed !== full;
  // A page without a title of its own goes by its site, which is said right under the field.
  const found = preview?.title;
  const title = draft.values.title ?? (found && full && found !== domainOf(full) ? found : '');

  // Straight into the link field, unless one came off the clipboard first.
  const urlRef = useSettledFocus(!editing && !url);
  const saved = full ? (full === editing?.url ? undefined : savedAs(full, editing?.id)) : !url.trim() ? copiedSaved : undefined;

  useEffect(() => {
    if (editing) return;
    let live = true;
    Clipboard.getStringAsync()
      .then((text) => {
        const link = normalizeUrl(text ?? '');
        if (!link || !live) return;
        const twin = savedAs(link);
        if (twin) setCopiedSaved(twin);
        else setCopied(link);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Read the page once the link stops changing.
  useEffect(() => {
    if (!full || full === editing?.url) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetchPreview(full, ctrl.signal)
        .then((preview) => !ctrl.signal.aborted && setPage({ of: full, preview }))
        .catch(() => !ctrl.signal.aborted && setFailed(full));
    }, 450);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  // The one it starts in comes first, so it can't be out of sight at the end of the row.
  const [firstPick] = useState(collectionId);
  const choices = useMemo(() => {
    const all = flattenCollections(collections).map(({ collection: c }) => ({
      id: c.id,
      color: c.color,
      name: collectionPath(collections, c.id).map((x) => x.title).join(' / '),
    }));
    return [...all.filter((c) => c.id === firstPick), ...all.filter((c) => c.id !== firstPick)];
  }, [collections, firstPick]);

  // A collection made from here is the one it was made for. Making one also opens it in the
  // Bookmarks behind this form; that goes back to where it was.
  const before = useRef<{ ids: Set<string>; scope: typeof scope } | null>(null);
  const newCollection = () => {
    before.current = { ids: new Set(collections.map((c) => c.id)), scope };
    router.push('/collection');
  };
  const setDraft = draft.set;
  useFocusEffect(
    useCallback(() => {
      const was = before.current;
      if (!was) return;
      before.current = null;
      const made = useBookmarks.getState().collections.find((c) => !was.ids.has(c.id));
      if (!made) return;
      setDraft({ collectionId: made.id });
      setScope(was.scope);
      // `setDraft` is new on every draw; what it does is not.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [setScope]),
  );

  const typed = cleanTag(tagDraft);
  const suggestions = useMemo(() => tagCounts(bookmarks).map(([t]) => t), [bookmarks])
    .filter((t) => !tags.includes(t) && (!typed || t.includes(typed)))
    .slice(0, 8);
  const addTag = (raw: string) => {
    const t = cleanTag(raw);
    edit({ tagDraft: '', ...(t && !tags.includes(t) ? { tags: [...tags, t] } : null) });
  };

  const paste = async () => {
    const link = normalizeUrl((await Clipboard.getStringAsync().catch(() => '')) ?? '');
    if (!link) return haptics.reject();
    haptics.tick();
    draft.set({ url: link });
  };

  const save = () => {
    if (!full) return;
    const fields = {
      url: full,
      title: title.trim() || preview?.title || domainOf(full),
      excerpt: preview?.excerpt ?? '',
      cover: preview?.cover,
      icon: preview?.icon,
      domain: domainOf(full),
      type: preview?.type ?? guessType(full),
      collectionId: collections.some((c) => c.id === collectionId) ? collectionId : undefined,
      tags: typed && !tags.includes(typed) ? [...tags, typed] : tags,
      note: note.trim(),
      favorite,
    };
    let at = editing?.id;
    if (editing) updateBookmark(editing.id, linkPatch(editing, draft.first, draft.touched, fields));
    else at = addBookmark(fields);
    if (at && loading) readLater(at, full);
    haptics.confirm();
    draft.done();
    router.back();
  };

  return (
    <Sheet
      kicker="Bookmarks"
      title={editing ? 'Edit link' : 'Save a link'}
      draft={draft}
      footer={<PillButton label={editing ? 'Save' : 'Save link'} icon="check" disabled={!full} onPress={save} />}
    >
      <Field label="Link" quiet>
        <View style={styles.urlRow}>
          <TextInput
            ref={urlRef}
            value={url}
            onChangeText={(url) => draft.set({ url })}
            placeholder="https://"
            placeholderTextColor={placeholder}
            accessibilityLabel="Link"
            style={[input, styles.url]}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="done"
          />
          {!url && (
            <Pressable onPress={paste} style={({ pressed }) => [styles.paste, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Paste link">
              <Feather name="clipboard" size={16} color={colors.ink} />
              <Text style={styles.pasteText}>Paste</Text>
            </Pressable>
          )}
        </View>
        {saved ? (
          <View style={styles.saved} accessibilityLiveRegion="polite">
            <Text style={styles.savedText}>
              {full ? 'Already saved in ' : 'The link you copied is already saved in '}
              <Text style={styles.savedName}>{collections.find((c) => c.id === saved.collectionId)?.title ?? 'Unsorted'}</Text>
            </Text>
            <Pressable
              onPress={() => {
                useBookmarks.getState().markOpened(saved.id);
                openLink(saved.url);
              }}
              style={({ pressed }) => [styles.open, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Open ${saved.title}`}
            >
              <Text style={styles.openText}>Open</Text>
            </Pressable>
          </View>
        ) : (
          url.trim().length > 0 && !full && <Text style={styles.warn}>That doesn’t look like a link yet.</Text>
        )}
      </Field>

      {full && (
        <Animated.View entering={FadeIn.duration(200)} style={styles.preview}>
          <Cover
            b={{ cover: preview?.cover, icon: preview?.icon, domain: domainOf(full), type: preview?.type ?? guessType(full) }}
            style={styles.previewCover}
            iconSize={30}
          />
          <View style={styles.previewBody}>
            <TextInput
              value={title}
              onChangeText={(title) => edit({ title })}
              placeholder={loading ? 'Reading the page…' : 'Title'}
              placeholderTextColor={placeholder}
              accessibilityLabel="Title"
              style={styles.previewTitle}
              multiline
              // One line on the web until it needs more; phones grow it by themselves.
              rows={title.length > 28 ? 2 : 1}
            />
            <View style={styles.previewFoot}>
              <Text style={styles.previewDomain} numberOfLines={1}>
                {domainOf(full)}
              </Text>
              {loading && <ActivityIndicator size="small" color={colors.forestInk} />}
            </View>
          </View>
        </Animated.View>
      )}

      <Field label="Collection">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.strip}
          contentContainerStyle={styles.stripIn}
          keyboardShouldPersistTaps="handled"
        >
          <Chip label="Unsorted" selected={!collectionId} onPress={() => edit({ collectionId: undefined })} />
          {choices.map((c) => (
            <Chip key={c.id} label={c.name} color={c.color} selected={collectionId === c.id} onPress={() => edit({ collectionId: c.id })} />
          ))}
          <Chip action label="+ New" selected={false} onPress={newCollection} />
        </ScrollView>
      </Field>

      <Field label="Tags" quiet>
        <View style={styles.tags}>
          {tags.map((t) => (
            <Pressable
              key={t}
              onPress={() => edit({ tags: tags.filter((x) => x !== t) })}
              hitSlop={TAG_SLOP}
              style={({ pressed }) => [styles.tag, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Remove tag ${t}`}
            >
              <Text style={styles.tagText}>#{t}</Text>
              <Feather name="x" size={13} color={colors.forestInk} />
            </Pressable>
          ))}
          <TextInput
            value={tagDraft}
            onChangeText={(t) => (/[,\s]$/.test(t) ? addTag(t.replace(/[,\s]+$/, '')) : edit({ tagDraft: t }))}
            onSubmitEditing={() => addTag(tagDraft)}
            placeholder={tags.length ? 'Another tag' : 'Add a tag'}
            placeholderTextColor={placeholder}
            accessibilityLabel="Add a tag"
            autoCapitalize="none"
            autoCorrect={false}
            submitBehavior="submit"
            style={styles.tagInput}
          />
        </View>
        {suggestions.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.strip}
            contentContainerStyle={styles.stripIn}
            keyboardShouldPersistTaps="handled"
          >
            {suggestions.map((t) => (
              <Chip key={t} action label={`#${t}`} selected={false} onPress={() => addTag(t)} />
            ))}
          </ScrollView>
        )}
      </Field>

      <Field label="Note" quiet>
        <TextInput
          value={note}
          onChangeText={(note) => edit({ note })}
          placeholder="Why you saved it (optional)"
          placeholderTextColor={placeholder}
          accessibilityLabel="Note"
          style={[input, styles.note]}
          multiline
          textAlignVertical="top"
        />
      </Field>

      <Pressable
        onPress={() => {
          haptics.toggle(!favorite);
          edit({ favorite: !favorite });
        }}
        style={({ pressed }) => [styles.fav, pressed && styles.pressed]}
        accessibilityRole="switch"
        accessibilityLabel="Favorite"
        accessibilityState={{ checked: favorite }}
      >
        <PhoneStar on={favorite} size={20} />
        <Text style={styles.favText}>{favorite ? 'In favorites' : 'Add to favorites'}</Text>
      </Pressable>
    </Sheet>
  );
}

const TAG_SLOP = { top: 6, bottom: 6 };

const styles = themed((colors) =>
  StyleSheet.create({
    pressed: { opacity: 0.6 },
    urlRow: { flexDirection: 'row', gap: 8 },
    url: { flex: 1, minWidth: 0 },
    paste: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: touch.field,
      paddingHorizontal: 16,
      borderRadius: 18,
      backgroundColor: colors.chip,
    },
    pasteText: { fontFamily: fonts.displaySoft, fontSize: 14.5, color: colors.ink },
    warn: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.danger },
    saved: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: touch.min,
      paddingLeft: 16,
      borderRadius: 18,
      backgroundColor: colors.honeySoft,
    },
    savedText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 19, color: colors.ink, paddingVertical: 8 },
    savedName: { fontFamily: fonts.bold },
    open: { minHeight: touch.min, paddingHorizontal: 18, justifyContent: 'center' },
    openText: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.honeyInk },

    preview: { flexDirection: 'row', gap: 12, padding: 10, borderRadius: 24, borderCurve: 'continuous', backgroundColor: colors.surface },
    previewCover: { width: 68, height: 68, borderRadius: 16 },
    previewBody: { flex: 1, minWidth: 0, justifyContent: 'center' },
    previewTitle: { fontFamily: fonts.semibold, fontSize: 15.5, lineHeight: 20, color: colors.ink, padding: 0 },
    previewFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 20, marginTop: 4 },
    previewDomain: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 12.5, color: colors.forestInk },

    // Rows of chips run to the sheet's edges.
    strip: { flexGrow: 0, marginHorizontal: -20, marginVertical: -4 },
    stripIn: { gap: 8, paddingHorizontal: 20, paddingVertical: 4 },

    tags: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
      minHeight: touch.field,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 18,
      backgroundColor: colors.surface,
    },
    tag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 12,
      borderRadius: 18,
      backgroundColor: colors.sageSoft,
    },
    tagText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.forestInk },
    tagInput: { flex: 1, minWidth: 100, minHeight: 36, paddingVertical: 0, paddingHorizontal: 6, fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
    note: { minHeight: 88, paddingTop: 14, fontSize: 15.5, lineHeight: 21 },
    fav: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: touch.min, alignSelf: 'flex-start', paddingRight: 16 },
    favText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  }),
);
