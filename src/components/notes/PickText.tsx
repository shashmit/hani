import { Feather } from '@expo/vector-icons';
import { memo, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Polygon } from 'react-native-svg';

import { PillButton } from '@/components/ui/PillButton';
import { chosenText, lineOf, toggled, wordAt, wordsAlong, wordsOf, type Found, type Word } from '@/lib/assist/pick';
import { haptics } from '@/lib/haptics';
import { colors, fonts, themed, touch, type } from '@/theme';

type Point = { x: number; y: number };
const NOTHING: ReadonlySet<number> = new Set();
const FINGER = 14;
const CLOSEST = 6;

/**
 * Phone: a photo on its way into a note. It is kept as it is, and any text in it can be taken
 * along: tap a line, or swipe over the words. Two fingers zoom and move the photo.
 */
export function PickText({
  photo,
  found,
  said,
  reading,
  problem,
  onRead,
  onAdd,
  onCancel,
}: {
  photo: string;
  /** Not there yet: still looking. Null: there is no text, or it cannot be found on this phone. */
  found?: Found | null;
  /** What was said about it, which goes in too. */
  said?: string;
  reading?: boolean;
  problem?: string;
  /** Has the model read it, for handwriting. Not on every phone. */
  onRead?: () => void;
  onAdd: (text: string, keep: boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const words = useMemo(() => (found ? wordsOf(found) : []), [found]);
  // Another reading of the photo starts with nothing chosen.
  const [picked, setPicked] = useState<{ of: Word[]; set: ReadonlySet<number> }>({ of: words, set: NOTHING });
  const chosen = picked.of === words ? picked.set : NOTHING;
  const choose = (next: (was: ReadonlySet<number>) => ReadonlySet<number>) => setPicked((was) => ({ of: words, set: next(was.of === words ? was.set : NOTHING) }));
  const [keep, setKeep] = useState(true);
  const [listed, setListed] = useState(false);
  const [busy, setBusy] = useState(false);

  const placed = words.some((w) => w.at);
  const list = words.length > 0 && (listed || !placed);
  const text = chosenText(words, chosen);
  const all = words.length > 0 && chosen.size === words.length;

  const hint = reading
    ? 'Reading the handwriting'
    : (problem ?? (found === undefined ? 'Looking for text' : words.length === 0 ? 'No text found. You can still keep the photo.' : list ? 'Tap the lines you want' : 'Tap a line, or swipe over the words you want'));
  const main = keep ? (text ? 'Add photo and text' : 'Add photo') : text ? 'Add text' : 'Add my words';

  return (
    <View style={styles.root}>
      {list ? (
        <ScrollView style={styles.stage} contentContainerStyle={styles.list}>
          {found!.lines.map((line, i) => {
            const these = words.flatMap((w, at) => (w.line === i ? [at] : []));
            const on = these.length > 0 && these.every((at) => chosen.has(at));
            return (
              <Pressable
                key={i}
                onPress={() => {
                  haptics.tick();
                  choose((was) => toggled(was, these));
                }}
                style={[styles.row, on && styles.rowOn]}
                accessibilityRole="checkbox"
                aria-checked={on}
                accessibilityLabel={line.map((w) => w.text).join(' ')}
              >
                <Text style={[styles.rowText, on && styles.rowTextOn]}>{line.map((w) => w.text).join(' ')}</Text>
                {on && <Feather name="check" size={18} color={colors.onHoney} />}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <PhotoWords photo={photo} found={found} words={words} chosen={chosen} choose={choose} />
      )}

      <View style={styles.foot}>
        <View style={styles.says} accessibilityLiveRegion="polite">
          {(found === undefined || reading) && <ActivityIndicator size="small" color={colors.forestInk} />}
          <Text style={[styles.hint, !!text && styles.chosen]} numberOfLines={2}>
            {text || hint}
          </Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow} contentContainerStyle={styles.chips}>
          <Chip
            icon={keep ? 'check' : 'image'}
            label="Keep the photo"
            on={keep}
            toggle
            onPress={() => setKeep(!keep)}
          />
          {words.length > 0 && <Chip label={all ? 'No text' : 'All text'} onPress={() => choose(() => (all ? NOTHING : new Set(words.keys())))} />}
          {placed && <Chip icon={listed ? 'image' : 'list'} label={listed ? 'On the photo' : 'As a list'} onPress={() => setListed(!listed)} />}
          {/* Until it has: what it reads has no place in the photo. */}
          {onRead && found !== undefined && !reading && (placed || words.length === 0) && <Chip icon="edit-3" label="Read handwriting" onPress={onRead} />}
        </ScrollView>
        <View style={styles.buttons}>
          <PillButton label="Cancel" variant="ghost" onPress={onCancel} style={styles.half} />
          <PillButton
            label={main}
            icon="check"
            disabled={busy || (!keep && !text && !said)}
            onPress={() => {
              setBusy(true);
              void onAdd(text, keep).finally(() => setBusy(false));
            }}
            style={styles.main}
          />
        </View>
      </View>
    </View>
  );
}

function Chip({ icon, label, on, toggle, onPress }: { icon?: React.ComponentProps<typeof Feather>['name']; label: string; on?: boolean; toggle?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        haptics.tick();
        onPress();
      }}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}
      accessibilityRole={toggle ? 'switch' : 'button'}
      aria-checked={toggle ? !!on : undefined}
      accessibilityLabel={label}
    >
      {icon && <Feather name={icon} size={15} color={on ? colors.cream : colors.ink} />}
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

function PhotoWords({
  photo,
  found,
  words,
  chosen,
  choose,
}: {
  photo: string;
  found?: Found | null;
  words: Word[];
  chosen: ReadonlySet<number>;
  choose: (next: (was: ReadonlySet<number>) => ReadonlySet<number>) => void;
}) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const from = useSharedValue<Point>({ x: 0, y: 0 });

  // The whole photo in the middle of the box, as `contain` draws it.
  const fit = found && found.width > 0 && box.width > 0 ? Math.min(box.width / found.width, box.height / found.height) : 0;
  const left = found ? (box.width - found.width * fit) / 2 : 0;
  const top = found ? (box.height - found.height * fit) / 2 : 0;

  /** From the glass to the photo's own pixels, whatever the zoom. */
  const inPhoto = (p: Point): Point => ({ x: ((p.x - x.get()) / scale.get() - left) / fit, y: ((p.y - y.get()) / scale.get() - top) / fit });
  const slack = () => FINGER / (scale.get() * fit);

  const tapped = (at: Point) => {
    if (!fit) return;
    const p = inPhoto(at);
    const hit = wordAt(words, p.x, p.y, slack());
    if (hit < 0) return;
    haptics.tick();
    choose((was) => toggled(was, lineOf(words, hit)));
  };

  /** One swipe either adds or takes away, by what it touches first. */
  const stroke = useRef<{ last: Point; add: boolean | null }>({ last: { x: 0, y: 0 }, add: null });
  const swiped = (at: Point, first: boolean) => {
    if (!fit) return;
    const p = inPhoto(at);
    if (first) stroke.current = { last: p, add: null };
    const hit = wordsAlong(words, stroke.current.last, p, slack() / 2);
    stroke.current.last = p;
    if (!hit.length) return;
    const add = (stroke.current.add ??= !chosen.has(hit[0]));
    if (hit.every((i) => chosen.has(i) === add)) return;
    haptics.tick();
    choose((was) => {
      const next = new Set(was);
      for (const i of hit) if (add) next.add(i);
      else next.delete(i);
      return next;
    });
  };

  const moveTo = (nx: number, ny: number) => {
    'worklet';
    const s = scale.get();
    x.set(Math.min(0, Math.max(box.width * (1 - s), nx)));
    y.set(Math.min(0, Math.max(box.height * (1 - s), ny)));
  };
  const pinch = usePinchGesture({
    onUpdate: (e) => {
      'worklet';
      const was = scale.get();
      const now = Math.min(CLOSEST, Math.max(1, was * e.scaleChange));
      scale.set(now);
      moveTo(e.focalX - ((e.focalX - x.get()) * now) / was, e.focalY - ((e.focalY - y.get()) * now) / was);
    },
  });
  const move = usePanGesture({
    minPointers: 2,
    onUpdate: (e) => {
      'worklet';
      moveTo(x.get() + e.changeX, y.get() + e.changeY);
    },
  });
  const swipe = usePanGesture({
    maxPointers: 1,
    minDistance: 8,
    onBegin: (e) => {
      'worklet';
      from.set({ x: e.x, y: e.y });
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(swiped, from.get(), true);
    },
    onUpdate: (e) => {
      'worklet';
      scheduleOnRN(swiped, { x: e.x, y: e.y }, false);
    },
  });
  const tap = useTapGesture({
    maxDistance: 8,
    onActivate: (e) => {
      'worklet';
      scheduleOnRN(tapped, { x: e.x, y: e.y });
    },
  });
  const gesture = useSimultaneousGestures(pinch, move, swipe, tap);
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }] }));

  return (
    <GestureDetector gesture={gesture}>
      <View style={[styles.stage, styles.dark]} onLayout={(e) => setBox(e.nativeEvent.layout)} accessibilityLabel="Your photo">
        <Animated.View style={[StyleSheet.absoluteFill, styles.corner, moved]}>
          {/* Sharp when zoomed in: not shrunk to the size it is first shown at. */}
          <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} resizeMode="contain" resizeMethod="scale" />
          {fit > 0 && found && (
            <View pointerEvents="none" style={{ position: 'absolute', left, top, width: found.width * fit, height: found.height * fit }}>
              <Svg width="100%" height="100%" viewBox={`0 0 ${found.width} ${found.height}`}>
                <Marks words={words} />
                {words.map((w, i) => w.at && chosen.has(i) && <Polygon key={i} points={corners(w.at)} fill={colors.honey} fillOpacity={0.5} stroke={colors.honey} strokeWidth={2 / fit} strokeLinejoin="round" />)}
              </Svg>
            </View>
          )}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

/** Where there is text to take. */
const Marks = memo(function Marks({ words }: { words: Word[] }) {
  return words.map((w, i) => w.at && <Polygon key={i} points={corners(w.at)} fill="#4C7DF0" fillOpacity={0.16} />);
});

const corners = (at: number[]) => at.map((n, i) => (i % 2 ? `${n} ` : `${n},`)).join('').trim();

const styles = themed((colors) =>
  StyleSheet.create({
    root: { flex: 1 },
    stage: { flex: 1, margin: 12, marginBottom: 0, borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden' },
    dark: { backgroundColor: '#14100C' },
    corner: { transformOrigin: [0, 0, 0] },
    list: { gap: 6, paddingBottom: 12 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: touch.min, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, backgroundColor: colors.surface },
    rowOn: { backgroundColor: colors.honey },
    rowText: { flex: 1, ...type.itemSmall, color: colors.ink },
    rowTextOn: { color: colors.onHoney },
    foot: { paddingTop: 12, paddingBottom: 14, gap: 12 },
    // Two lines always, so that the photo doesn't jump when something is chosen.
    says: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 42, paddingHorizontal: 22 },
    hint: { flex: 1, fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.inkSoft },
    chosen: { fontFamily: fonts.semibold, color: colors.ink },
    chipsRow: { flexGrow: 0 },
    chips: { gap: 8, paddingHorizontal: 20 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: touch.chip, paddingHorizontal: 15, borderRadius: touch.chip / 2, backgroundColor: colors.chip },
    chipOn: { backgroundColor: colors.forest },
    chipText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
    chipTextOn: { color: colors.cream },
    pressed: { opacity: 0.6 },
    buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 20 },
    half: { flexGrow: 1, flexBasis: '28%' },
    main: { flexGrow: 2, flexBasis: '50%' },
  }),
);
