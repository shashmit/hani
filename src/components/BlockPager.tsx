import { Feather } from '@expo/vector-icons';
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  FadeIn,
  FadeInDown,
  FadeOut,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import type { BlockDef } from '@/blocks';
import { Guide } from '@/components/Guide';
import { useSidePanelOptional } from '@/components/SidePanel';
import { toneOf } from '@/components/ui/Canopy';
import { BlockActive, BlockSpace } from '@/lib/blockSpace';
import { haptics } from '@/lib/haptics';
import { MotionClock } from '@/lib/motion';
import { openPage } from '@/lib/openPage';
import { rowActions } from '@/lib/rowActions';
import { useHome } from '@/store/home';
import { colors, fonts, themed } from '@/theme';

/** Height of the dock: the undo bar floats over it. */
export const DOCK_H = 64;
const MAX_DOCK_WIDTH = 496;
const DOCK_PADDING = 8;
const ADD_SIZE = 48;
const DOCK_GAP = 4;
/** Room a list leaves so its last rows can scroll clear of the dock. */
const SPACE_ABOVE_DOCK = 108;

type Props = {
  blocks: BlockDef[];
  onReorder?: (keys: string[]) => void;
};

export function BlockPager({ blocks, onReorder }: Props) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [selectedKey, setSelectedKey] = useState<string>();
  /** Held the tabs (every block), or the + (everything that can be added). */
  const [menu, setMenu] = useState<'blocks' | 'add' | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  useEffect(() => {
    useHome.setState({ covered: !!menu });
    return () => useHome.setState({ covered: false });
  }, [menu]);
  const index = Math.max(0, blocks.findIndex((b) => b.key === selectedKey));
  const current = blocks[index];
  const width = Math.min(size.width - 16, MAX_DOCK_WIDTH);
  const railWidth = width - DOCK_PADDING * 2 - ADD_SIZE - DOCK_GAP;
  const bottom = insets.bottom + 16;
  const open = (key: string) => {
    if (key !== current.key) tick();
    setSelectedKey(key);
  };
  const hold = (which: 'blocks' | 'add') => {
    haptics.hold();
    setMenu(which);
  };
  const add = (block: BlockDef) => {
    haptics.tick();
    setMenu(null);
    // From a folder of notes, the new one goes in it.
    const { folder } = useHome.getState();
    if (block.key === 'notes' && current.key === 'notes' && folder && folder !== 'loose') {
      openPage({ pathname: '/add-note', params: { folderId: folder } });
    } else openPage(block.addRoute);
  };

  return (
    <View style={styles.root} onLayout={({ nativeEvent: { layout } }) => setSize(layout)}>
      {current && railWidth > 0 && (
        <>
          {/* The block's colour runs behind the status bar, so its icons follow the block. */}
          {focused && <StatusBar style={toneOf(current.key).lightStatus ? 'light' : 'dark'} />}
          {blocks.map((block) => (
            <Section key={block.key} block={block} visible={block.key === current.key}
              bottom={insets.bottom + SPACE_ABOVE_DOCK} />
          ))}
          <View style={[styles.dock, { width, bottom }]}>
            <SectionSlider blocks={blocks} index={index} width={railWidth}
              onSelect={open} onHold={() => hold('blocks')} />
            <Pressable accessibilityRole="button" accessibilityLabel={current.addLabel}
              style={({ pressed }) => [styles.dockPlus, pressed && styles.dockPlusPressed]}
              accessibilityHint="Hold to add something else"
              {...rowActions(blocks.filter((b) => b !== current).map((b) => ({ label: b.addLabel, run: () => add(b) })))}
              onPress={() => add(current)} onLongPress={() => hold('add')}>
              <Feather name="plus" size={20} color={colors.onHoney} />
            </Pressable>
          </View>
          {!menu && (
            <Guide width={size.width} height={size.height} dockY={size.height - bottom - DOCK_H / 2} pillWidth={width} />
          )}
          {menu === 'add' && <AddMenu blocks={blocks} insets={insets} onPick={add} onClose={closeMenu} />}
          {menu === 'blocks' && (
            <BlockMenu blocks={blocks} current={current.key} insets={insets}
              onPick={(key) => { open(key); closeMenu(); }}
              onReorder={onReorder && ((keys) => { setSelectedKey(current.key); onReorder(keys); })}
              onClose={closeMenu} />
          )}
        </>
      )}
    </View>
  );
}

/** Keep each section mounted so returning to it restores its list and filter state. */
function Section({ block, visible, bottom }: {
  block: BlockDef;
  visible: boolean;
  bottom: number;
}) {
  const panel = useSidePanelOptional()?.progress;
  const space = useMemo(() => ({ bottom }), [bottom]);
  const active = useDerivedValue(() => visible && (!panel || panel.get() === 0));
  return (
    <View style={[styles.section, { display: visible ? 'flex' : 'none' }]}>
      <MotionClock active={active}>
        <BlockSpace.Provider value={space}>
          <BlockActive.Provider value={visible}>
            <block.Component />
          </BlockActive.Provider>
        </BlockSpace.Provider>
      </MotionClock>
    </View>
  );
}

function SectionSlider({ blocks, index, width, onSelect, onHold }: {
  blocks: BlockDef[];
  index: number;
  width: number;
  onSelect: (key: string) => void;
  onHold: () => void;
}) {
  const count = blocks.length;
  const step = width / count;
  const lastSlot = useSharedValue(index);
  const selectSlot = (slot: number) => onSelect(blocks[slot].key);
  const pan = usePanGesture({
    activeOffsetX: [-7, 7],
    failOffsetY: [-10, 10],
    onBegin: () => { 'worklet'; lastSlot.set(index); },
    onUpdate: (e) => {
      'worklet';
      const slot = Math.max(0, Math.min(count - 1, Math.floor(e.x / step)));
      if (slot === lastSlot.get()) return;
      lastSlot.set(slot);
      scheduleOnRN(selectSlot, slot);
    },
  });
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: withSpring(index * step, { duration: 180, dampingRatio: 1 }) }],
  }));
  return (
    <GestureDetector gesture={pan}>
      <View style={[styles.rail, { width }]}>
        <Animated.View pointerEvents="none" style={[styles.thumb, { width: step }, thumb]} />
        {blocks.map((block, i) => (
          <Pressable key={block.key} style={styles.stop} accessibilityRole="tab"
            accessibilityLabel={block.title} accessibilityState={{ selected: i === index }}
            onPress={() => onSelect(block.key)} onLongPress={onHold}>
            <Feather name={block.icon} size={15} color={i === index ? colors.onHoney : colors.cream} />
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.stopText, i === index && { color: colors.onHoney }]}>
              {block.title}
            </Text>
          </Pressable>
        ))}
      </View>
    </GestureDetector>
  );
}

/** Height of one row in the hold menu, and the step between rows. */
const ROW_H = 64;
const ROW_STEP = ROW_H + 4;
const ROW_SPRING = { damping: 22, stiffness: 300, mass: 0.7 };

const tick = haptics.tick;

/** What can be added, from whichever block you are on. Opened by holding the +. */
function AddMenu({ blocks, insets, onPick, onClose }: {
  blocks: BlockDef[];
  insets: { bottom: number };
  onPick: (block: BlockDef) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);
  return (
    <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(140)} style={styles.menuBackdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close menu" />
      <Animated.View
        entering={FadeInDown.springify().damping(18).stiffness(220)}
        style={[styles.menu, { bottom: insets.bottom + 16 + DOCK_H + 10 }]}
        accessibilityRole="menu"
      >
        <View style={styles.menuHead}>
          <Text style={styles.menuTitle}>Add</Text>
        </View>
        {blocks.map((b) => (
          <Pressable key={b.key} onPress={() => onPick(b)} accessibilityRole="menuitem" accessibilityLabel={b.addName}
            style={({ pressed }) => [styles.addItem, pressed && styles.addItemPressed]}>
            <View style={[styles.menuIcon, { backgroundColor: b.menuTint }]}>
              <Feather name={b.icon} size={18} color={colors.ink} />
            </View>
            <Text style={styles.menuItemTitle}>{b.addName}</Text>
          </Pressable>
        ))}
      </Animated.View>
    </Animated.View>
  );
}

/**
 * Menu of every block, opened by holding a dock. Tap a row to jump there; hold a row
 * and drag it to change the order of the blocks (the other rows make way as it passes).
 */
function BlockMenu({
  blocks,
  current,
  insets,
  onPick,
  onReorder,
  onClose,
}: {
  blocks: BlockDef[];
  /** Key of the block on screen. */
  current: string | undefined;
  insets: { top: number; bottom: number };
  onPick: (key: string) => void;
  /** Omit to make the list fixed. */
  onReorder?: (keys: string[]) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  // Slot of each row, by block key. Owned by the UI thread while a row is dragged.
  const slots = useSharedValue<Record<string, number>>({});
  useEffect(() => {
    slots.set(Object.fromEntries(blocks.map((b, i) => [b.key, i])));
  }, [blocks, slots]);

  const drop = (map: Record<string, number>) => {
    const keys = [...blocks].sort((a, b) => (map[a.key] ?? 0) - (map[b.key] ?? 0)).map((b) => b.key);
    if (keys.some((k, i) => k !== blocks[i].key)) onReorder?.(keys);
  };
  const move = (key: string, by: number) => {
    const keys = blocks.map((b) => b.key);
    const from = keys.indexOf(key);
    const to = from + by;
    if (to < 0 || to >= keys.length) return;
    keys.splice(to, 0, ...keys.splice(from, 1));
    tick();
    onReorder?.(keys);
  };

  const edge = 10 + DOCK_H + 12;
  return (
    <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(140)} style={styles.menuBackdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close menu" />
      <Animated.View
        entering={FadeInDown.springify().damping(18).stiffness(220)}
        style={[
          styles.menu,
          { bottom: insets.bottom + 16 + edge - 12 },
        ]}
        accessibilityRole="menu"
      >
        <View style={styles.menuHead}>
          <Text style={styles.menuTitle}>Jump to</Text>
          {onReorder && <Text style={styles.menuTip}>Hold and drag to reorder</Text>}
        </View>
        <View style={{ height: blocks.length * ROW_STEP - (ROW_STEP - ROW_H) }}>
          {blocks.map((b, i) => (
            <MenuRow
              key={b.key}
              b={b}
              start={i}
              count={blocks.length}
              here={b.key === current}
              slots={slots}
              sortable={!!onReorder}
              onPick={() => onPick(b.key)}
              onDrop={drop}
              onMove={(by) => move(b.key, by)}
            />
          ))}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

function MenuRow({
  b,
  start,
  count,
  here,
  slots,
  sortable,
  onPick,
  onDrop,
  onMove,
}: {
  b: BlockDef;
  /** Slot when the menu opened (before the shared slots are filled in). */
  start: number;
  count: number;
  here: boolean;
  slots: SharedValue<Record<string, number>>;
  sortable: boolean;
  onPick: () => void;
  onDrop: (slots: Record<string, number>) => void;
  onMove: (by: number) => void;
}) {
  const key = b.key;
  const top = useSharedValue(start * ROW_STEP);
  const startTop = useSharedValue(0);
  const dragging = useSharedValue(false);
  const pressed = useSharedValue(false);

  // Slide to the row's slot whenever it changes (another row was dragged past it).
  useAnimatedReaction(
    () => slots.get()[key],
    (slot, prev) => {
      if (slot === undefined || slot === prev || dragging.get()) return;
      top.set(withSpring(slot * ROW_STEP, ROW_SPRING));
    },
  );

  const tap = useTapGesture({
    onBegin: () => {
      'worklet';
      pressed.set(true);
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(tick);
      scheduleOnRN(onPick);
    },
    onFinalize: () => {
      'worklet';
      pressed.set(false);
    },
  });

  // Hold, then drag: the row lifts, follows the finger, and swaps with any row it covers.
  const drag = usePanGesture({
    enabled: sortable,
    activateAfterLongPress: 260,
    onActivate: () => {
      'worklet';
      cancelAnimation(top);
      startTop.set(top.get());
      dragging.set(true);
      pressed.set(false);
      scheduleOnRN(haptics.lift);
    },
    onUpdate: (e) => {
      'worklet';
      if (!dragging.get()) return;
      const y = Math.min((count - 1) * ROW_STEP, Math.max(0, startTop.get() + e.translationY));
      top.set(y);
      const map = slots.get();
      const from = map[key];
      const to = Math.round(y / ROW_STEP);
      if (from === undefined || to === from) return;
      const next: Record<string, number> = {};
      for (const k in map) next[k] = map[k] === to ? from : map[k];
      next[key] = to;
      slots.set(next);
      scheduleOnRN(tick);
    },
    onDeactivate: () => {
      'worklet';
      dragging.set(false);
      const map = slots.get();
      top.set(withSpring((map[key] ?? 0) * ROW_STEP, ROW_SPRING));
      scheduleOnRN(onDrop, map);
    },
  });
  const gesture = useCompetingGestures(drag, tap);

  const liftColor = colors.backdropLift;
  const style = useAnimatedStyle(() => {
    const up = dragging.get();
    return {
      top: top.get(),
      zIndex: up ? 2 : 0,
      backgroundColor: up ? liftColor : here ? 'rgba(255,244,223,0.09)' : 'rgba(255,244,223,0)',
      boxShadow: up ? '0px 14px 28px -8px rgba(0,0,0,0.55)' : '0px 0px 0px 0px rgba(0,0,0,0)',
      transform: [{ scale: withSpring(up ? 1.035 : pressed.get() ? 0.98 : 1, ROW_SPRING) }],
    };
  });

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[styles.menuItem, style]}
        accessible
        accessibilityRole="menuitem"
        accessibilityLabel={`${b.title}. ${here ? 'You are here' : b.blurb}`}
        accessibilityState={{ selected: here }}
        accessibilityActions={[
          { name: 'activate' },
          ...(sortable
            ? [
                { name: 'moveUp', label: 'Move up' },
                { name: 'moveDown', label: 'Move down' },
              ]
            : []),
        ]}
        onAccessibilityAction={(e) => {
          const a = e.nativeEvent.actionName;
          if (a === 'moveUp') onMove(-1);
          else if (a === 'moveDown') onMove(1);
          else onPick();
        }}
      >
        <View style={[styles.menuIcon, { backgroundColor: b.menuTint }]}>
          <Feather name={b.icon} size={18} color={colors.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.menuItemTitle}>{b.title}</Text>
          <Text style={styles.menuItemSub} numberOfLines={1}>
            {here ? 'You are here' : b.blurb}
          </Text>
        </View>
        {here && <View style={styles.menuHere} />}
        {sortable ? (
          <Feather name="menu" size={17} color="rgba(255,244,223,0.4)" />
        ) : (
          <Feather name="arrow-right" size={17} color="rgba(255,244,223,0.55)" />
        )}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.backdrop },
  section: { flex: 1, backgroundColor: colors.ground },
  dock: {
    position: 'absolute', alignSelf: 'center', height: DOCK_H, paddingHorizontal: DOCK_PADDING, gap: DOCK_GAP,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderRadius: DOCK_H / 2, backgroundColor: colors.backdrop,
    boxShadow: '0px 12px 24px -8px rgba(42, 29, 20, 0.45)',
  },
  rail: { flexDirection: 'row', height: 52 },
  stop: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 15 },
  thumb: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 15, backgroundColor: colors.honey },
  stopText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.cream },
  dockPlus: {
    width: ADD_SIZE,
    height: ADD_SIZE,
    borderRadius: ADD_SIZE / 2,
    backgroundColor: colors.honey,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockPlusPressed: { transform: [{ scale: 0.92 }] },

  menuBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(42, 29, 20, 0.35)',
  },
  menu: {
    position: 'absolute',
    left: 20,
    right: 20,
    backgroundColor: colors.backdrop,
    borderRadius: 30,
    borderCurve: 'continuous',
    padding: 10,
    gap: 4,
    boxShadow: '0px 18px 40px -12px rgba(42, 29, 20, 0.6)',
  },
  menuHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 6,
  },
  menuTitle: { fontFamily: fonts.semibold, fontSize: 12.5, color: 'rgba(255,244,223,0.55)' },
  menuTip: { fontFamily: fonts.medium, fontSize: 12, color: 'rgba(255,244,223,0.7)' },
  menuItem: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingRight: 14,
    borderRadius: 22,
    borderCurve: 'continuous',
  },
  addItem: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, borderRadius: 22, borderCurve: 'continuous' },
  addItemPressed: { backgroundColor: 'rgba(255,244,223,0.09)' },
  menuIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  menuItemTitle: { fontFamily: fonts.displaySoft, fontSize: 17, color: colors.cream },
  menuItemSub: { fontFamily: fonts.medium, fontSize: 12.5, color: 'rgba(255,244,223,0.6)', marginTop: 1 },
  menuHere: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.honey, marginRight: 5 },
  }),
);
