import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View, type FlatList } from 'react-native';
import Animated from 'react-native-reanimated';

import { BlockHeader } from '@/components/ui/BlockHeader';
import { toneOf } from '@/components/ui/Canopy';
import { EmptyState } from '@/components/ui/EmptyState';
import { useBlockActive, useBlockBottom } from '@/lib/blockSpace';
import { haptics } from '@/lib/haptics';
import { openPage } from '@/lib/openPage';
import { useBandScroll } from '@/lib/useBandScroll';
import { useBlockSearch } from '@/lib/useBlockSearch';
import { folderPath, tagCounts, useNotes, type Note } from '@/store/notes';
import { colors, fonts, themed, touch, type } from '@/theme';

import { CaptureNote } from './CaptureNote';
import { FolderRow, foldersIn, LooseRow } from './FolderRow';
import { night } from './night';
import { NightScene } from './NightScene';
import { newNote, NoteRow, PinCard } from './NoteRow';

const RECENT = 6;
/** From the top of the sky to the bottom of the big figure. */
const HEADLINE = 130;

const newFolder = () => {
  haptics.tap();
  openPage('/folder');
};

/**
 * Notes on the phone: the sky with a star for each, the quick ways to a new one, then what you
 * pinned, what you wrote last (from any folder), and the folders, each a page of its own, with
 * the notes in none of them as the last entry. A tag or a search turns the page into matches.
 */
export function NotesHome() {
  const bottom = useBlockBottom();
  const active = useBlockActive();
  const { folders, notes } = useNotes();
  const search = useBlockSearch();
  const { q, query } = search;
  const [picked, setTag] = useState<string | null>(null);
  const { page, onScroll, scroll } = useBandScroll<FlatList<Note>>(HEADLINE);

  const tags = useMemo(() => tagCounts(notes), [notes]);
  // A tag filter lapses once no note carries that tag any more.
  const tag = picked && tags.some(([t]) => t === picked) ? picked : null;
  const filtering = q.length > 0 || tag !== null;

  const newest = useMemo(() => [...notes].sort((a, b) => b.updatedAt - a.updatedAt), [notes]);
  const results = useMemo(() => {
    if (!filtering) return [];
    // The name of a folder finds what is in it.
    const inside = new Map(folders.map((f) => [f.id, folderPath(folders, f.id).map((x) => x.name.toLowerCase()).join(' / ')]));
    return newest.filter(
      (n) =>
        (!tag || n.tags.includes(tag)) &&
        (!q || [n.title, n.body, inside.get(n.folderId ?? '') ?? '', ...n.tags].some((s) => s.toLowerCase().includes(q))),
    );
  }, [newest, folders, tag, q, filtering]);

  const pinned = newest.filter((n) => n.pinned);
  const others = newest.filter((n) => !n.pinned);
  const topFolders = foldersIn(folders);
  /** What is in no folder has a door of its own, unless all of it is pinned and so shows above. */
  const loose = others.some((n) => !n.folderId) ? notes.filter((n) => !n.folderId).length : 0;

  // Android back lets go of the tag; the search field sees to itself.
  useFocusEffect(
    useCallback(() => {
      if (!active || !tag) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        setTag(null);
        return true;
      });
      return () => sub.remove();
    }, [active, tag]),
  );

  const clear = () => {
    search.close();
    setTag(null);
  };

  const tone = toneOf('notes');
  const tagRow = tags.length > 0 && (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.tagsScroll}
      contentContainerStyle={styles.tags}
      keyboardShouldPersistTaps="handled"
    >
      {tags.map(([t, n]) => {
        const on = tag === t;
        return (
          <Pressable
            key={t}
            onPress={() => {
              haptics.tick();
              setTag(on ? null : t);
            }}
            hitSlop={TAG_SLOP}
            style={[styles.tag, { backgroundColor: on ? colors.honey : tone.wash }]}
            accessibilityRole="button"
            accessibilityLabel={`Tag ${t}, ${n} ${n === 1 ? 'note' : 'notes'}`}
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.tagText, { color: on ? colors.onHoney : tone.ink }]}>#{t}</Text>
            <Text style={[styles.tagCount, { color: on ? colors.onHoney : tone.soft }]}>{n}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  const found = filtering && results.length > 0 && (
    <Text style={styles.found}>
      {results.length} {results.length === 1 ? 'note' : 'notes'}
      {tag ? ` tagged #${tag}` : ''}
      {q ? ` matching “${query.trim()}”` : ''}
    </Text>
  );
  const sections = !filtering && (
    <View style={styles.sections}>
      {pinned.length > 0 && (
        <View>
          <Text style={[styles.title, styles.head]} accessibilityRole="header">
            Pinned
          </Text>
          {pinned.length === 1 ? (
            <PinCard note={pinned[0]} wide />
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pinScroll} contentContainerStyle={styles.pins}>
              {pinned.map((n) => (
                <PinCard key={n.id} note={n} />
              ))}
            </ScrollView>
          )}
        </View>
      )}
      {others.length > 0 && folders.length > 0 && (
        <View>
          <Text style={styles.title} accessibilityRole="header">
            Recent
          </Text>
          {others.slice(0, RECENT).map((n) => (
            <NoteRow key={n.id} note={n} where />
          ))}
        </View>
      )}
      {folders.length > 0 && (
        <View>
          <Text style={styles.title} accessibilityRole="header">
            Folders
          </Text>
          {topFolders.map((f) => (
            <FolderRow key={f.id} folder={f} />
          ))}
          {loose > 0 && <LooseRow count={loose} />}
        </View>
      )}
      {/* No folders: there is one list, and it is the page itself. */}
      {others.length > 0 && folders.length === 0 && (
        <Text style={styles.title} accessibilityRole="header">
          {pinned.length > 0 ? 'Other notes' : 'All notes'}
        </Text>
      )}
    </View>
  );
  // A tag narrows the list where you are; only searching takes the page over.
  const header = (
    <View>
      {!search.open && (
        <View style={styles.wide}>
          <NightScene newest={newest} />
          <CaptureNote />
          {notes.length === 0 && (
            <Pressable onPress={() => newNote()} style={({ pressed }) => [styles.write, pressed && styles.pressed]} accessibilityRole="button">
              <Text style={styles.writeText}>Write a note</Text>
            </Pressable>
          )}
        </View>
      )}
      {tagRow}
      {found}
      {sections}
    </View>
  );

  return (
    <View style={styles.root}>
      <BlockHeader
        tone="notes"
        title="Notes"
        search={notes.length > 0 || search.open ? { ...search, label: 'Search notes', placeholder: 'Search notes' } : undefined}
        actions={search.open ? [] : [{ icon: 'folder-plus', label: 'New folder', onPress: newFolder }]}
        scroll={search.open ? undefined : scroll}
        summary={notes.length > 0 ? { name: 'Notes', figure: `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}` } : undefined}
      />

      <Animated.FlatList
        ref={page}
        onScroll={onScroll}
        scrollEventThrottle={16}
        data={filtering ? results : folders.length === 0 ? others : []}
        keyExtractor={(n) => n.id}
        renderItem={({ item }) => <NoteRow note={item} where={filtering} tags={filtering} />}
        ListHeaderComponent={header}
        ListEmptyComponent={filtering ? <EmptyState ink={tone.ink} title="Nothing found" action="Clear search" icon="x" onPress={clear} /> : undefined}
        style={styles.root}
        contentContainerStyle={[styles.list, { paddingBottom: bottom }]}
        bounces={false}
        overScrollMode="never"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const TAG_SLOP = { top: 4, bottom: 4 };

const styles = themed((colors) => {
  const g = night();
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: g.hill },
    // Out to the edges of the screen, and a hair over: rounding left a gap there.
    wide: { marginHorizontal: -21 },
    pressed: { opacity: 0.6 },
    write: { alignSelf: 'center', minHeight: touch.min, marginTop: 10, paddingHorizontal: 18, justifyContent: 'center' },
    writeText: { fontFamily: fonts.displaySoft, fontSize: 17, color: colors.honey },
    title: { fontFamily: fonts.displaySoft, fontSize: 21, lineHeight: 27, color: g.ink },

    tagsScroll: { flexGrow: 0, marginTop: 14, marginHorizontal: -20 },
    tags: { gap: 8, paddingHorizontal: 20 },
    tag: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: touch.chip, paddingHorizontal: 15, borderRadius: touch.chip / 2 },
    tagText: { fontFamily: fonts.semibold, fontSize: 13.5 },
    tagCount: { ...type.numeric, fontSize: 12.5 },

    list: { paddingHorizontal: 20 },
    sections: { gap: 24, paddingTop: 24 },
    head: { marginBottom: 10 },
    found: { fontFamily: fonts.semibold, fontSize: 13.5, lineHeight: 18, color: g.soft, marginTop: 18, marginBottom: 4 },
    // Pinned notes: a row of cards you can flick through.
    pinScroll: { flexGrow: 0, marginHorizontal: -20 },
    pins: { gap: 12, paddingVertical: 4, paddingHorizontal: 20 },
  });
});
