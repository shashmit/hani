import { Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FilledFrom } from '@/components/assist/AssistParts';
import { CaptureFooter, CaptureStage, onStage } from '@/components/assist/CaptureStage';
import { DeskIconButton, DeskSelect, tip } from '@/components/desktop/controls';
import { useWorkspaceWidth } from '@/components/desktop/DeskSplit';
import { desk, deskType, IS_MAC, SIDE_MIN } from '@/components/desktop/frame';
import { EmptyState } from '@/components/ui/EmptyState';
import { ask } from '@/lib/ask';
import { noteJob } from '@/lib/assist/jobs';
import { addTo } from '@/lib/assist/note';
import { useAssist, type By } from '@/lib/assist/useAssist';
import { useBlockActive } from '@/lib/blockSpace';
import { relativeDay } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { keepPhoto } from '@/lib/photos';
import { applyTool, continueList, kindAt, noteStats, type Edit, type Sel, type Tool } from '@/lib/noteText';
import { undoable } from '@/lib/undo';
import { useSettledFocus } from '@/lib/useSettledFocus';
import { useDesk, useDeskSignal } from '@/store/desk';
import { cleanTag, flattenFolders, folderLook, folderPath, tagCounts, useNotes, type Note } from '@/store/notes';
import { colors, fonts, themed, touch } from '@/theme';

import { NOTE_STAGE } from './CaptureNote';
import { night } from './night';
import { NotePhotos } from './NotePhotos';
import { PickText } from './PickText';
import { TagField } from './TagField';
import { useNoteActions } from './useNoteActions';

type Input = ComponentRef<typeof TextInput>;
const onWeb = Platform.OS === 'web';
const tick = haptics.tick;

/**
 * On the web a text area does not grow with its text, so size it to its content by hand.
 * (Phones do this on their own.)
 */
function useGrowToFit(ref: RefObject<Input | null>, value: string) {
  useLayoutEffect(() => {
    if (onWeb) fit(ref.current);
  }, [ref, value]);
}

function fit(field: unknown) {
  const el = field as HTMLTextAreaElement | null;
  if (!el?.style) return;
  // Measuring makes the page short for a moment; keep it where it was scrolled to.
  const page = scrollerOf(el);
  const top = page?.scrollTop;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
  if (page && top !== undefined && page.scrollTop !== top) page.scrollTop = top;
}

/** The scrolling box a field sits in. */
function scrollerOf(el: HTMLElement) {
  let up = el.parentElement;
  while (up && !/auto|scroll/.test(getComputedStyle(up).overflowY)) up = up.parentElement;
  return up;
}

/** The desktop app's web view draws a coloured ring round the field being typed in; these fields go without. */
const noRing = (onWeb ? { outlineStyle: 'none' } : null) as object;

/** Steps back before this are forgotten. */
const HISTORY = 200;
/** Typing with pauses shorter than this undoes as one step. */
const BURST_MS = 900;

/** Saves what was typed. A note with nothing in it is thrown away instead. */
function putAway(id: string, { title, body }: { title: string; body: string }) {
  const { notes, updateNote, removeNote } = useNotes.getState();
  const n = notes.find((x) => x.id === id);
  if (!n) return;
  if (!title.trim() && !body.trim() && n.tags.length === 0 && !n.photos?.length) removeNote(n.id);
  else if (title !== n.title || body !== n.body) updateNote(n.id, { title, body });
}

/**
 * One note's working copy: what is typed, its own undo steps, and saving. Everything saves
 * a moment after you stop typing and once more on the way out; leaving a note with nothing
 * in it throws it away. Shared by the phone's page and the desktop's pane.
 */
function useNoteDraft(id: string, settle: boolean) {
  const { notes, updateNote } = useNotes();
  const note = notes.find((n) => n.id === id);

  const [title, setTitle] = useState(note?.title ?? '');
  const [body, setBody] = useState(note?.body ?? '');
  // A brand-new note opens with the cursor in its title.
  const [fresh] = useState(!note?.title && !note?.body && !note?.photos?.length);
  const titleRef = useSettledFocus(fresh && settle);
  const bodyRef = useRef<Input>(null);
  useGrowToFit(titleRef, title);
  useGrowToFit(bodyRef, body);

  // Where the cursor is in the body, and (briefly, after a tool moves it) where to put it.
  const [sel, setSel] = useState<Sel>({ start: body.length, end: body.length });
  const [placed, setPlaced] = useState<Sel | undefined>(undefined);
  const history = useRef({ past: [] as Edit[], future: [] as Edit[], at: 0 });
  const [steps, setSteps] = useState({ undo: false, redo: false });

  /** Every change to the body goes through here, so it can be undone. */
  const change = (next: Edit, typing = false) => {
    const h = history.current;
    const now = Date.now();
    if (!typing || h.past.length === 0 || now - h.at > BURST_MS) {
      h.past.push({ body, sel });
      if (h.past.length > HISTORY) h.past.shift();
    }
    h.at = now;
    h.future = [];
    setSteps({ undo: true, redo: false });
    setBody(next.body);
    setSel(next.sel);
    if (!typing) setPlaced(next.sel);
  };
  const onType = (text: string) => {
    const carried = continueList(body, text);
    if (carried) return change(carried);
    // The cursor follows on its own; `sel` catches up in onSelectionChange.
    change({ body: text, sel }, true);
  };
  const step = (back: boolean) => {
    const h = history.current;
    const to = (back ? h.past : h.future).pop();
    if (!to) return;
    (back ? h.future : h.past).push({ body, sel });
    h.at = 0;
    setSteps({ undo: h.past.length > 0, redo: h.future.length > 0 });
    setBody(to.body);
    setSel(to.sel);
    setPlaced(to.sel);
  };
  /** The text was changed from outside (sync, undo): the old steps no longer lead anywhere. */
  const forget = () => {
    history.current = { past: [], future: [], at: 0 };
    setSteps({ undo: false, redo: false });
  };
  const run = (tool: Tool) => {
    tick();
    change(applyTool(body, sel, tool));
    bodyRef.current?.focus();
  };

  // Save typing a moment after it stops (and once more on the way out).
  const latest = useRef({ title, body });
  useEffect(() => {
    latest.current = { title, body };
  }, [title, body]);
  useEffect(() => {
    if (!note) return;
    if (title === note.title && body === note.body) return;
    const t = setTimeout(() => updateNote(note.id, { title, body }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, body]);
  useEffect(
    () => () => putAway(id, latest.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return { note, title, setTitle, body, setBody, sel, setSel, placed, setPlaced, steps, forget, latest, titleRef, bodyRef, change, onType, step, run };
}

/**
 * A note can stay open for hours: text that changes elsewhere (sync, undo) is taken over,
 * unless there is typing here that has not been saved yet.
 */
function useFollow(
  note: Note | undefined,
  { title, body, setTitle, setBody, forget, latest }: Pick<ReturnType<typeof useNoteDraft>, 'title' | 'body' | 'setTitle' | 'setBody' | 'forget' | 'latest'>,
) {
  const seen = useRef({ title, body });
  const adopt = useEffectEvent((next: { title: string; body: string }) => {
    const before = seen.current;
    seen.current = next;
    const now = latest.current;
    if (now.title === next.title && now.body === next.body) return;
    if (now.title !== before.title || now.body !== before.body) return;
    setTitle(next.title);
    setBody(next.body);
    forget();
  });
  const saved = note ?? null;
  useEffect(() => {
    if (saved) adopt({ title: saved.title, body: saved.body });
  }, [saved]);
}

/**
 * The note editor. `page`: the phone's full screen. `pane`: beside the note list on the
 * desktop. Give it `key={id}`: a note is saved when its editor goes away.
 */
export function NoteEditor({ id, layout, by }: { id: string; layout: 'page' | 'pane'; /** Phone: starts with the camera or the microphone. */ by?: By }) {
  return layout === 'pane' ? <NotePane id={id} /> : <NotePage id={id} by={by} />;
}

// ---- Desktop ----

/** The note open in the pane, so what acts on it from outside can save it first. */
let openDraft: { id: string; flush: () => void } | null = null;

/** Saves typing that is still waiting to be saved. Call it before deleting or copying a note. */
export const flushNote = () => openDraft?.flush();

type Key = { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; preventDefault: () => void; nativeEvent: { isComposing?: boolean } };

const toList = () => useDesk.getState().signal('list', 'notes');

function NotePane({ id }: { id: string }) {
  const notes = useNotes((s) => s.notes);
  const folders = useNotes((s) => s.folders);
  const updateNote = useNotes((s) => s.updateNote);
  const { noteMenu, moveEntries } = useNoteActions();
  const active = useBlockActive();
  const { note, title, setTitle, body, setBody, sel, setSel, placed, setPlaced, steps, forget, latest, titleRef, bodyRef, change, onType, step, run } =
    useNoteDraft(id, false);
  const known = useMemo(() => tagCounts(notes).map(([t]) => t), [notes]);
  const stats = useMemo(() => noteStats(body), [body]);

  useEffect(() => {
    const mine = {
      id,
      flush: () => {
        const n = useNotes.getState().notes.find((x) => x.id === id);
        if (n && (n.title !== latest.current.title || n.body !== latest.current.body)) updateNote(id, latest.current);
      },
    };
    openDraft = mine;
    return () => {
      if (openDraft === mine) openDraft = null;
    };
  }, [id, latest, updateNote]);

  // The pane stays mounted when you go to another block, so that counts as leaving too.
  const was = useRef(active);
  useEffect(() => {
    if (was.current && !active) putAway(id, latest.current);
    was.current = active;
  }, [active, id, latest]);

  useFollow(note, { title, body, setTitle, setBody, forget, latest });

  // The fields are measured again when the pane changes width or comes back on screen.
  const column = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    const el = column.current as unknown as HTMLElement | null;
    if (!el) return;
    let width = el.clientWidth;
    const watch = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      if (!width) return;
      fit(titleRef.current);
      fit(bodyRef.current);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [titleRef, bodyRef]);

  // Writing at the very end: the line just started must not hide below the edge.
  useLayoutEffect(() => {
    const el = bodyRef.current as unknown as HTMLTextAreaElement | null;
    if (!el || document.activeElement !== el || (el.selectionEnd < el.value.length && placed?.end !== body.length)) return;
    const page = scrollerOf(el);
    const hidden = page ? el.getBoundingClientRect().bottom + 16 - page.getBoundingClientRect().bottom : 0;
    if (page && hidden > 0) page.scrollTop += hidden;
  }, [body, placed, bodyRef]);

  const focusBody = () => {
    const el = bodyRef.current as unknown as HTMLTextAreaElement | null;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  };
  useDeskSignal('edit', 'notes', (to) => {
    if (to && to !== id) return;
    if (!title && !body) titleRef.current?.focus();
    else focusBody();
  });

  const side = { paddingHorizontal: useWorkspaceWidth() >= SIDE_MIN ? 32 : 24 };

  if (!note) return null;
  const path = folderPath(folders, note.folderId);
  const folder = path[path.length - 1];
  const kind = kindAt(body, sel.start);

  const onBodyKey = (e: Key) => {
    if (e.nativeEvent.isComposing) return;
    const k = e.key.toLowerCase();
    if (k === 'tab') change(applyTool(body, sel, e.shiftKey ? 'outdent' : 'indent'));
    // The note's own steps, which also know about the list tools.
    else if (k === 'z' && (IS_MAC ? e.metaKey : e.ctrlKey)) step(!e.shiftKey);
    else if (k === 'escape') toList();
    else return;
    e.preventDefault();
  };

  return (
    <View style={pane.root}>
      <View style={[pane.strip, side]}>
        <View style={[pane.head, pane.measure]}>
          <View style={pane.folder}>
            <DeskSelect
              plain
              label="Folder"
              value={path.length ? path.map((f) => f.name).join(' / ') : 'No folder'}
              dot={folder && folderLook(folder).color}
              icon={folder ? undefined : 'folder'}
              items={() => moveEntries(note)}
            />
          </View>
          <View style={pane.gap} />
          <DeskIconButton
            icon="bookmark"
            label={note.pinned ? 'Unpin' : 'Pin to top'}
            on={note.pinned}
            onPress={() => undoable(note.pinned ? 'Unpinned' : 'Pinned', () => updateNote(note.id, { pinned: !note.pinned }))}
          />
          <DeskIconButton icon="more-horizontal" label="More" onPress={(at) => noteMenu(note, at, { beforeDelete: flushNote })} />
        </View>
      </View>

      <ScrollView style={pane.scroll} contentContainerStyle={[pane.page, side]}>
        <View ref={column} style={[pane.column, pane.measure]}>
          <TextInput
            ref={titleRef}
            value={title}
            onChangeText={(t) => {
              if (!t.includes('\n')) return setTitle(t);
              setTitle(t.replace(/\s*\n\s*/g, ' ').trim());
            }}
            onKeyPress={(e) => {
              const k = e as unknown as Key;
              if (k.nativeEvent.isComposing) return;
              if (k.key === 'Enter') bodyRef.current?.focus();
              else if (k.key === 'Escape') toList();
              else return;
              k.preventDefault();
            }}
            placeholder="Title"
            placeholderTextColor={colors.muted}
            style={pane.title}
            multiline
            rows={1}
            accessibilityLabel="Title"
          />
          <Text style={pane.facts}>
            {[
              `Edited ${relativeDay(note.updatedAt).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase())}`,
              `${stats.words} ${stats.words === 1 ? 'word' : 'words'}`,
              stats.words >= 200 && `${stats.minutes} min read`,
              stats.todos > 0 && `${stats.done} of ${stats.todos} done`,
              !!note.photos?.length && `${note.photos.length} ${note.photos.length === 1 ? 'photo' : 'photos'} on your phone`,
            ]
              .filter(Boolean)
              .join('  ·  ')}
          </Text>
          <View style={pane.tags}>
            <TagField
              block="notes"
              tags={note.tags}
              known={known}
              onChange={(tags, label) => undoable(label, () => updateNote(note.id, { tags }))}
            />
          </View>
          <TextInput
            ref={bodyRef}
            value={body}
            onChangeText={onType}
            selection={placed}
            onSelectionChange={(e) => {
              setSel(e.nativeEvent.selection);
              if (placed) setPlaced(undefined);
            }}
            onKeyPress={(e) => onBodyKey(e as unknown as Key)}
            placeholder="Start writing…"
            placeholderTextColor={colors.muted}
            style={pane.body}
            multiline
            rows={1}
            scrollEnabled={false}
            accessibilityLabel="Note"
          />
          {/* The rest of the sheet: a click below the last line carries on from its end. */}
          <View
            style={pane.rest}
            {...({
              onMouseDown: (e: React.MouseEvent) => {
                e.preventDefault();
                focusBody();
              },
            } as object)}
          />
        </View>
      </ScrollView>

      {/* Keeps the cursor in the note when a tool is clicked. */}
      <View style={[pane.strip, pane.foot, side]} role="toolbar" aria-label="Note tools" {...({ onMouseDown: (e: React.MouseEvent) => e.preventDefault() } as object)}>
        <View style={[pane.tools, pane.measure]}>
          <PaneTool icon="check-square" label="To-do" on={kind === 'todo' || kind === 'done'} onPress={() => run('todo')} />
          <PaneTool icon="list" label="Bullets" on={kind === 'bullet'} onPress={() => run('bullet')} />
          <PaneTool text="1." label="Numbered list" on={kind === 'number'} onPress={() => run('number')} />
          <View style={pane.toolGap} />
          <PaneTool icon="chevrons-left" label="Move line out" keys="⇧Tab" onPress={() => run('outdent')} />
          <PaneTool icon="chevrons-right" label="Move line in" keys="Tab" onPress={() => run('indent')} />
          <PaneTool icon="calendar" label="Today's date" onPress={() => run('date')} />
          <View style={pane.gap} />
          <PaneTool icon="rotate-ccw" label="Undo typing" off={!steps.undo} onPress={() => step(true)} />
          <PaneTool icon="rotate-cw" label="Redo typing" off={!steps.redo} onPress={() => step(false)} />
        </View>
      </View>
    </View>
  );
}

function PaneTool({
  icon,
  text,
  label,
  keys,
  on,
  off,
  onPress,
}: {
  icon?: React.ComponentProps<typeof Feather>['name'];
  text?: string;
  label: string;
  keys?: string;
  on?: boolean;
  off?: boolean;
  onPress: () => void;
}) {
  const node = useRef<ComponentRef<typeof View>>(null);
  const words = keys ? `${label} (${keys})` : label;
  useEffect(() => tip(words)(node.current), [words]);
  return (
    <Pressable
      ref={node}
      onPress={onPress}
      disabled={off}
      style={({ hovered }: { hovered?: boolean }) => [pane.tool, hovered && !on && { backgroundColor: desk.hover }, on && { backgroundColor: desk.selQuiet }, off && pane.toolOff]}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-pressed={on}
    >
      {icon ? <Feather name={icon} size={14} color={on ? colors.ink : colors.inkSoft} /> : <Text style={[pane.toolText, on && { color: colors.ink }]}>{text}</Text>}
    </Pressable>
  );
}

const pane = themed((colors) =>
  StyleSheet.create({
    root: { flex: 1, minWidth: 0 },
    // Folder, text and tools share one column, so their left edges line up at any width.
    measure: { width: '100%', maxWidth: 680 },
    strip: { alignItems: 'center' },
    head: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 2 },
    folder: { flexShrink: 1, minWidth: 0, marginLeft: -8 },
    gap: { flex: 1 },
    scroll: { flex: 1 },
    page: { flexGrow: 1, alignItems: 'center' },
    column: { flexGrow: 1, paddingTop: 12 },
    title: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.6, color: colors.ink, padding: 0, ...noRing },
    facts: { ...deskType.meta, color: colors.inkSoft, marginTop: 6 },
    // The offers under the tag field lie over the text.
    tags: { marginTop: 10, marginBottom: 14, zIndex: 5 },
    body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 26, color: colors.ink, padding: 0, ...noRing },
    rest: { flex: 1, minHeight: 72 },
    foot: { borderTopWidth: 1, borderTopColor: colors.line },
    tools: { height: 32, flexDirection: 'row', alignItems: 'center', gap: 2 },
    tool: { width: 28, height: 24, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
    toolOff: { opacity: 0.35 },
    toolText: { ...deskType.rowStrong, fontSize: 13, color: colors.inkSoft },
    toolGap: { width: 1, height: 14, marginHorizontal: 6, backgroundColor: colors.line },
  }),
);

// ---- Phone ----

/** The phone's page: a top row with the folder, the note, and a strip of tools above the keyboard. */
function NotePage({ id, by }: { id: string; by?: By }) {
  const { notes, folders, updateNote, addNote } = useNotes();
  const { remove } = useNoteActions();
  // The keyboard would come up over the camera.
  const draftOf = useNoteDraft(id, !by);
  const { title, setTitle, body, sel, setSel, placed, setPlaced, steps, titleRef, bodyRef, change, onType, step, run } = draftOf;
  // Without this, a note only looked at would put its old text back over a newer one on the way out.
  useFollow(draftOf.note, draftOf);
  // Deleted from in here: it stays as it was while the page slides away.
  const [leaving, setLeaving] = useState<Note>();
  const note = draftOf.note ?? leaving;
  const [tagDraft, setTagDraft] = useState('');
  const [tagFocus, setTagFocus] = useState(false);
  const [picking, setPicking] = useState(false);

  const [filled, setFilled] = useState<{ before: { title: string; body: string }; after: { title: string; body: string } } | null>(null);
  const put = (next: { title: string; body: string }) => {
    setTitle(next.title);
    change({ body: next.body, sel: { start: next.body.length, end: next.body.length } });
  };
  const assist = useAssist({
    job: noteJob,
    by,
    // Nothing was taken: a new note goes away again with its page.
    onLeave: () => router.canGoBack() && router.back(),
    onRead: (got) => {
      // This was asked for a while ago: it is added to the note as it is by now.
      const before = draftOf.latest.current;
      const after = addTo(before, got);
      put(after);
      setFilled({ before, after });
    },
  });

  const allTags = useMemo(() => tagCounts(notes).map(([t]) => t), [notes]);
  const stats = useMemo(() => noteStats(body), [body]);
  if (!note) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.gone}>
          <EmptyState
            hazel
            title="This note is gone"
            action="Back to notes"
            icon="arrow-left"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
        </View>
      </SafeAreaView>
    );
  }

  /** A new note with nothing in it has no reason to stay open. */
  const leaveCapture = () => (by && !title && !body && !note.photos?.length ? router.back() : assist.reset());
  const photosNow = () => useNotes.getState().notes.find((n) => n.id === note.id)?.photos ?? [];
  const addPhoto = async (text: string, keep: boolean) => {
    if (keep && assist.step.is === 'pick') {
      try {
        const name = await keepPhoto(assist.step.photo);
        updateNote(note.id, { photos: [...photosNow(), name] });
      } catch {
        haptics.reject();
        return ask('The photo could not be saved', 'There may not be enough free space on the phone.', [{ text: 'OK', style: 'cancel' }]);
      }
    }
    assist.chosen(text, keep);
  };

  const path = folderPath(folders, note.folderId);
  const draft = cleanTag(tagDraft);
  const suggestions = allTags.filter((t) => !note.tags.includes(t) && (!draft || t.includes(draft))).slice(0, 8);
  const kind = kindAt(body, sel.start);

  const addTag = (raw: string) => {
    const t = cleanTag(raw);
    setTagDraft('');
    if (!t || note.tags.includes(t)) return;
    tick();
    updateNote(note.id, { tags: [...note.tags, t] });
  };
  const removeTag = (t: string) => updateNote(note.id, { tags: note.tags.filter((x) => x !== t) });

  const menu = () =>
    ask(title || 'Untitled', undefined, [
      { text: note.pinned ? 'Unpin' : 'Pin to top', onPress: () => updateNote(note.id, { pinned: !note.pinned }) },
      { text: 'Copy the text', onPress: () => void Clipboard.setStringAsync([title, body].filter(Boolean).join('\n\n')).catch(() => {}) },
      {
        text: 'Make a copy',
        onPress: () => {
          const copy = addNote({ folderId: note.folderId, title: `${title || 'Untitled'} (copy)` });
          updateNote(copy, { body, tags: note.tags, photos: note.photos });
          router.replace({ pathname: '/note/[id]', params: { id: copy } });
        },
      },
      {
        text: 'Delete note',
        style: 'destructive',
        onPress: () => {
          // Saved first, so that Undo brings back the last words too.
          putAway(note.id, { title, body });
          setLeaving(note);
          remove(note);
          router.back();
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <SafeAreaView style={styles.night} edges={['top']}>
      <StatusBar style="light" />
      <View style={{ flex: 1 }}>
        <View style={styles.bar}>
          <Pressable onPress={() => router.back()} style={styles.round} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back to notes">
            <Feather name="chevron-left" size={20} color={colors.cream} />
          </Pressable>
          <Pressable
            onPress={() => setPicking((p) => !p)}
            style={[styles.path, picking && styles.pathOn]}
            accessibilityRole="button"
            accessibilityLabel={`Folder: ${path.map((f) => f.name).join(', ') || 'top level'}. Tap to move.`}
          >
            <Feather name="folder" size={14} color={colors.cream} />
            <Text style={styles.pathText} numberOfLines={1}>
              {path.length ? path.map((f) => f.name).join(' / ') : 'No folder'}
            </Text>
            <Feather name={picking ? 'chevron-up' : 'chevron-down'} size={14} color={colors.cream} />
          </Pressable>
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={() => {
              tick();
              updateNote(note.id, { pinned: !note.pinned });
            }}
            style={[styles.round, note.pinned && styles.roundOn]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={note.pinned ? 'Unpin' : 'Pin to top'}
          >
            <Feather name="bookmark" size={17} color={note.pinned ? colors.onHoney : colors.cream} />
          </Pressable>
          <Pressable onPress={menu} style={styles.round} hitSlop={8} accessibilityRole="button" accessibilityLabel="More">
            <Feather name="more-horizontal" size={18} color={colors.cream} />
          </Pressable>
        </View>

        {picking && (
          <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} style={styles.picker}>
            <ScrollView style={{ maxHeight: 260 }} keyboardShouldPersistTaps="handled">
              {[{ id: undefined, name: 'No folder', depth: 0 }, ...flattenFolders(folders).map(({ folder, depth }) => ({ id: folder.id as string | undefined, name: folder.name, depth: depth + 1 }))].map(
                (f) => {
                  const here = f.id === note.folderId;
                  return (
                    <Pressable
                      key={f.id ?? 'top'}
                      onPress={() => {
                        tick();
                        updateNote(note.id, { folderId: f.id });
                        setPicking(false);
                      }}
                      style={[styles.pickRow, { paddingLeft: 14 + f.depth * 18 }, here && styles.pickRowOn]}
                    >
                      <Feather name={f.id ? 'folder' : 'home'} size={15} color={here ? colors.cream : colors.acornCap} />
                      <Text style={[styles.pickText, here && { color: colors.cream }]}>{f.name}</Text>
                    </Pressable>
                  );
                },
              )}
            </ScrollView>
          </Animated.View>
        )}

        <SafeAreaView style={styles.paper} edges={['bottom']}>
        {assist.step.is === 'pick' ? (
          <PickText
            {...assist.step}
            onRead={assist.can.ready ? () => void assist.readPhoto() : undefined}
            onAdd={addPhoto}
            onCancel={leaveCapture}
          />
        ) : onStage(assist) ? (
          <>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.page}>
              <CaptureStage assist={assist} words={NOTE_STAGE} />
            </ScrollView>
            <View style={styles.stageFoot}>
              <CaptureFooter assist={assist} onCancel={leaveCapture} />
            </View>
          </>
        ) : (
        <>
        {/* Keeps the line you're typing above the keyboard (and above the tools riding
            on top of it), however long the note gets. */}
        <KeyboardAwareScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          bottomOffset={76}
        >
          <View style={assist.step.is === 'filled' && styles.filled}>
            <FilledFrom assist={assist} onUndo={filled && filled.after.title === title && filled.after.body === body ? () => put(filled.before) : undefined} />
          </View>
          <TextInput
            value={title}
            onChangeText={(t) => {
              // Enter in the title moves on to the note (the web build gets a line break
              // here rather than a submit).
              if (!t.includes('\n')) return setTitle(t);
              bodyRef.current?.focus();
              setTitle(t.replace(/\s*\n\s*/g, ' ').trim());
            }}
            placeholder="Title"
            placeholderTextColor={colors.muted}
            style={styles.title}
            multiline
            rows={1}
            ref={titleRef}
            submitBehavior="submit"
            returnKeyType="next"
            onSubmitEditing={() => bodyRef.current?.focus()}
          />

          <Text style={styles.fact}>
            {[
              `Edited ${relativeDay(note.updatedAt).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase())}`,
              `${stats.words} ${stats.words === 1 ? 'word' : 'words'}`,
              stats.todos > 0 && `${stats.done} of ${stats.todos} done`,
            ]
              .filter(Boolean)
              .join(', ')}
          </Text>

          <Animated.View layout={LinearTransition} style={styles.tags}>
            {note.tags.map((t) => (
              <Pressable
                key={t}
                onPress={() => removeTag(t)}
                hitSlop={TAG_SLOP}
                style={styles.tag}
                accessibilityRole="button"
                accessibilityLabel={`Tag ${t}, tap to remove`}
              >
                <Text style={styles.tagText}>#{t}</Text>
                <Feather name="x" size={12} color={colors.forestInk} />
              </Pressable>
            ))}
            <View style={styles.tagAdd}>
              <Feather name="hash" size={13} color={colors.muted} />
              <TextInput
                value={tagDraft}
                onChangeText={(t) => (/[,\s]$/.test(t) ? addTag(t.replace(/[,\s]+$/, '')) : setTagDraft(t))}
                onSubmitEditing={() => addTag(tagDraft)}
                onFocus={() => setTagFocus(true)}
                onBlur={() => {
                  setTagFocus(false);
                  if (tagDraft.trim()) addTag(tagDraft);
                }}
                placeholder="Add a tag"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                autoCorrect={false}
                submitBehavior="submit"
                returnKeyType="done"
                style={styles.tagInput}
              />
            </View>
          </Animated.View>
          {tagFocus && suggestions.length > 0 && (
            <Animated.View entering={FadeIn.duration(140)} style={styles.suggest}>
              {suggestions.map((t) => (
                <Pressable key={t} onPress={() => addTag(t)} hitSlop={TAG_SLOP} style={styles.suggestTag} accessibilityRole="button">
                  <Text style={styles.suggestText}>#{t}</Text>
                </Pressable>
              ))}
            </Animated.View>
          )}

          <View style={styles.rule} />
          <NotePhotos
            names={note.photos ?? []}
            onRemove={(name) => undoable('Removed the photo', () => updateNote(note.id, { photos: photosNow().filter((x) => x !== name) }), { toast: true })}
          />

          <TextInput
            ref={bodyRef}
            value={body}
            onChangeText={onType}
            selection={placed}
            onSelectionChange={(e) => {
              setSel(e.nativeEvent.selection);
              // Let go of the cursor once it has landed, so typing moves it freely again.
              if (placed) setPlaced(undefined);
            }}
            onKeyPress={(e) => {
              // Desktop: Tab moves a line in, Shift+Tab back out.
              if (!onWeb || e.nativeEvent.key !== 'Tab') return;
              e.preventDefault();
              change(applyTool(body, sel, (e.nativeEvent as { shiftKey?: boolean }).shiftKey ? 'outdent' : 'indent'));
            }}
            placeholder="Start writing…"
            placeholderTextColor={colors.muted}
            style={styles.body}
            multiline
            textAlignVertical="top"
            scrollEnabled={false}
          />
        </KeyboardAwareScrollView>

        <KeyboardStickyView>
          {/* Web: keep the cursor in the note when a tool is clicked. */}
          <View style={styles.dock} {...(onWeb ? ({ onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } as object) : null)}>
            <View style={styles.tools}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="always"
              style={styles.toolsScroll}
              contentContainerStyle={styles.toolsRow}
            >
              <ToolButton icon="camera" label="Add a photo" off={!assist.free} onPress={() => void assist.photo()} />
              {assist.can.voice && <ToolButton icon="mic" label="Say a note" off={!assist.free} onPress={() => void assist.voice()} />}
              <View style={styles.toolGap} />
              <ToolButton icon="check-square" label="To-do" on={kind === 'todo' || kind === 'done'} onPress={() => run('todo')} />
              <ToolButton icon="list" label="Bullets" on={kind === 'bullet'} onPress={() => run('bullet')} />
              <ToolButton text="1." label="Numbered list" on={kind === 'number'} onPress={() => run('number')} />
              <View style={styles.toolGap} />
              <ToolButton icon="chevrons-left" label="Move line out" onPress={() => run('outdent')} />
              <ToolButton icon="chevrons-right" label="Move line in" onPress={() => run('indent')} />
              <ToolButton icon="calendar" label="Today's date" onPress={() => run('date')} />
              <View style={styles.toolGap} />
              <ToolButton icon="rotate-ccw" label="Undo" off={!steps.undo} onPress={() => step(true)} />
              <ToolButton icon="rotate-cw" label="Redo" off={!steps.redo} onPress={() => step(false)} />
            </ScrollView>
            {/* Always in reach, however far the tools are scrolled. */}
            {!onWeb && (
              <View style={styles.hideKeys}>
                <ToolButton icon="chevron-down" label="Hide keyboard" onPress={() => Keyboard.dismiss()} />
              </View>
            )}
            </View>
          </View>
        </KeyboardStickyView>
        </>
        )}
        </SafeAreaView>
      </View>
    </SafeAreaView>
  );
}

/** With a chip's 40 this makes 48 to press. */
const TAG_SLOP = { top: 4, bottom: 4 };

function ToolButton({
  icon,
  text,
  label,
  on,
  off,
  onPress,
}: {
  icon?: React.ComponentProps<typeof Feather>['name'];
  text?: string;
  label: string;
  on?: boolean;
  off?: boolean;
  onPress: () => void;
}) {
  const tone = on ? colors.onHoney : colors.inkSoft;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.tool,
        hovered && !on && styles.toolHover,
        on && styles.toolOn,
        pressed && styles.toolPressed,
        off && styles.toolOff,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled: off }}
      {...(onWeb ? ({ title: label } as object) : null)}
    >
      {icon ? <Feather name={icon} size={18} color={tone} /> : <Text style={[styles.toolText, { color: tone }]}>{text}</Text>}
    </Pressable>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ground },
  night: { flex: 1, backgroundColor: night().sky },
  paper: { flex: 1, backgroundColor: colors.ground, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderCurve: 'continuous', overflow: 'hidden' },
  stageFoot: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14 },
  filled: { marginBottom: 16 },
  gone: { flex: 1, justifyContent: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  round: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: night().wash,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundOn: { backgroundColor: colors.honey },
  path: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: night().wash,
  },
  pathOn: { backgroundColor: `${colors.cream}38` },
  pathText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 13.5, color: colors.cream },
  picker: {
    marginHorizontal: 16,
    marginBottom: 10,
    backgroundColor: colors.surface,
    borderRadius: 22,
    paddingVertical: 6,
  },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: touch.min, paddingRight: 14, marginHorizontal: 6, borderRadius: 16 },
  pickRowOn: { backgroundColor: colors.forest },
  pickText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },

  page: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 48 },
  title: {
    fontFamily: fonts.bold,
    fontSize: 30,
    lineHeight: 36,
    color: colors.ink,
    ...noRing,
    padding: 0,
  },

  fact: { marginTop: 8, fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.muted },

  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 14 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: touch.chip,
    paddingHorizontal: 14,
    borderRadius: touch.chip / 2,
    backgroundColor: colors.sageSoft,
  },
  tagText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.forestInk },
  tagAdd: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: touch.chip, paddingLeft: 12, paddingRight: 4, borderRadius: touch.chip / 2, backgroundColor: colors.chip },
  tagInput: {
    width: 96,
    minHeight: touch.chip,
    paddingVertical: 0,
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.ink,
    ...noRing,
  },
  suggest: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  suggestTag: { minHeight: touch.chip, paddingHorizontal: 14, borderRadius: touch.chip / 2, backgroundColor: colors.chip, justifyContent: 'center' },
  suggestText: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.inkSoft },

  rule: { height: 1, backgroundColor: colors.line, marginTop: 18 },
  body: {
    marginTop: 18,
    minHeight: 320,
    fontFamily: fonts.regular,
    fontSize: 17,
    lineHeight: 27,
    color: colors.ink,
    ...noRing,
    padding: 0,
  },

  // The tools: one rounded strip floating over the foot of the page.
  dock: { alignItems: 'center', paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8, backgroundColor: colors.ground },
  tools: {
    flexDirection: 'row',
    overflow: 'hidden',
    maxWidth: '100%',
    borderRadius: 24,
    backgroundColor: colors.surface,
    boxShadow: '0px 8px 22px -12px rgba(42,29,20,0.35)',
  },
  toolsRow: { alignItems: 'center', gap: 2, paddingHorizontal: 6, height: 48 },
  toolsScroll: { flexGrow: 0, flexShrink: 1 },
  hideKeys: { borderLeftWidth: 1, borderLeftColor: colors.line },
  // 48 to press; on a narrow phone the last ones are a flick away.
  tool: { width: touch.min, height: touch.min, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  toolHover: { backgroundColor: colors.chip },
  toolOn: { backgroundColor: colors.honey },
  toolPressed: { transform: [{ scale: 0.92 }] },
  toolOff: { opacity: 0.3 },
  toolText: { fontFamily: fonts.bold, fontSize: 15.5 },
  toolGap: { width: 1, height: 20, marginHorizontal: 5, backgroundColor: colors.line },
  }),
);
