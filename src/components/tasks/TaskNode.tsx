import { Feather } from '@expo/vector-icons';
import { memo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { SwipeRow } from '@/components/ui/SwipeRow';
import { addDays } from '@/lib/format';
import { rowActions } from '@/lib/rowActions';
import { justTouched } from '@/lib/undo';
import { useBigText } from '@/lib/useBigText';
import { contextMenuProps } from '@/lib/useDesktop';
import { MAX_DEPTH, PRIORITIES, type Task } from '@/store/tasks';
import { colors, fonts, themed, touch, type } from '@/theme';

import { grove } from './grove';

/** What can be done from a row. Keep it the same object between renders: the rows are memoised. */
export type TaskRowActions = {
  open: (t: Task) => void;
  toggle: (t: Task) => void;
  fold: (id: string) => void;
  addSub: (t: Task) => void;
  move: (t: Task, day: string) => void;
  pickDay: (t: Task) => void;
  remove: (t: Task) => void;
  menu: (t: Task, depth: number) => void;
};

type Props = {
  task: Task;
  depth: number;
  kids: number;
  doneKids: number;
  folded: boolean;
  /** Some air above it: another task begins. */
  rule: boolean;
  today: string;
  /** In search results everything is unfolded and nothing folds. */
  folds: boolean;
  actions: TaskRowActions;
};

/**
 * A press that didn't travel. In a browser, letting go of a swipe that went too short counts
 * as a click on what is under it; a phone calls the press off by itself.
 */
function useStillPress(run: () => void) {
  const from = useRef(0);
  return {
    onPressIn: (e: GestureResponderEvent) => {
      from.current = e.nativeEvent.pageX;
    },
    onPress: (e: GestureResponderEvent) => {
      // A screen reader or the keyboard presses at no place in particular.
      const x = e.nativeEvent.pageX;
      if (!x || !from.current || Math.abs(x - from.current) < 16) run();
    },
  };
}

/** The row goes away with what the swipe does, so the gesture is let finish first. */
const afterSwipe = (run: () => void) => void setTimeout(run, 0);

/** Where the middle of the circle is, per level. The line to the sub-tasks drops from there. */
const CENTRE = [34, 65, 95];
const centre = (depth: number) => CENTRE[Math.min(depth, CENTRE.length - 1)];

/**
 * Phone: one task. The circle ticks, the words open it, the arrow folds its sub-tasks: three
 * buttons side by side, never one inside another. Holding or swiping are shortcuts to what
 * the edit sheet has too.
 */
export const TaskNode = memo(function TaskNode({ task, depth, kids, doneKids, folded, rule, today, folds, actions }: Props) {
  const big = useBigText();
  // Only what the last action brought in fades in, not every row that scrolls or folds into view.
  const [fresh] = useState(() => justTouched(task.id));
  const press = useStillPress(() => actions.open(task));
  const top = depth === 0;
  const loud = !task.done && task.priority !== 'med';
  const target = task.date === today ? addDays(today, 1) : today;
  const other = target === today ? 'Today' : 'Tomorrow';
  const label = [
    task.title,
    task.done && 'done',
    loud && `${PRIORITIES[task.priority].label.toLowerCase()} priority`,
    kids > 0 && `${doneKids} of ${kids} sub-tasks done`,
  ];
  const priority = loud ? (
    task.priority === 'high' ? (
      <View style={styles.high}>
        <Text style={styles.highText}>High</Text>
      </View>
    ) : (
      <Text style={styles.low}>Low</Text>
    )
  ) : null;

  return (
    <Animated.View entering={fresh ? FadeIn.duration(200) : undefined}>
      {rule && <View style={styles.gap} />}
      <SwipeRow
        ground={grove().hill}
        // A sub-task stays on its parent's day, and what is done needs no other one.
        right={
          top && !task.done
            ? { label: other, icon: target === today ? 'sun' : 'arrow-right', onCommit: () => afterSwipe(() => actions.move(task, target)) }
            : undefined
        }
        left={{ label: 'Delete', icon: 'trash-2', look: 'danger', onCommit: () => afterSwipe(() => actions.remove(task)) }}
      >
        <View style={[styles.row, { paddingLeft: centre(depth) - touch.min / 2 }, kids > 0 && folds && styles.rowFolds]}>
          <Guides depth={depth} />
          <TaskCheck grove task={task} small={!top} onToggle={actions.toggle} />
          <Pressable
            {...press}
            onLongPress={() => actions.menu(task, depth)}
            {...contextMenuProps(() => actions.menu(task, depth))}
            style={({ pressed }) => [styles.body, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={label.filter(Boolean).join(', ')}
            accessibilityHint="Opens it to edit"
            {...rowActions([
              ...(top
                ? [
                    { label: `Move to ${other.toLowerCase()}`, run: () => actions.move(task, target) },
                    { label: 'Choose another date', run: () => actions.pickDay(task) },
                  ]
                : []),
              ...(depth < MAX_DEPTH ? [{ label: 'Add sub-task', run: () => actions.addSub(task) }] : []),
              { label: 'Delete', run: () => actions.remove(task) },
            ])}
          >
            <View style={styles.words}>
              <Text style={[styles.title, !top && styles.titleSub, task.done && styles.titleDone]} numberOfLines={big ? 4 : 2}>
                {task.title}
              </Text>
              {(kids > 0 || (big && priority)) && (
                <View style={styles.meta}>
                  {big && priority}
                  {kids > 0 && (
                    <Text style={styles.count}>
                      {doneKids}/{kids} done
                    </Text>
                  )}
                </View>
              )}
            </View>
            {!big && priority}
          </Pressable>
          {kids > 0 && folds && (
            <Pressable
              onPress={() => actions.fold(task.id)}
              style={({ pressed }) => [styles.fold, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Sub-tasks of ${task.title}`}
              aria-expanded={!folded}
            >
              <Feather name={folded ? 'chevron-right' : 'chevron-down'} size={18} color={grove().ink} />
            </Pressable>
          )}
        </View>
      </SwipeRow>
    </Animated.View>
  );
});

/** The circle that ticks a task, drawn small in a 48 by 48 target. */
export function TaskCheck({ task, small, grove: outside, onToggle }: { task: Task; small?: boolean; /** On the Tasks page itself, not in a form. */ grove?: boolean; onToggle: (t: Task) => void }) {
  const press = useStillPress(() => onToggle(task));
  return (
    <Pressable
      {...press}
      style={styles.target}
      accessibilityRole="checkbox"
      aria-checked={task.done}
      accessibilityLabel={task.title}
    >
      <View style={[styles.check, small && styles.checkSmall, task.done && styles.checkDone, outside && styles.checkOut, outside && task.done && styles.checkOutDone]}>
        {task.done && (
          <Animated.View entering={ZoomIn.duration(180)}>
            <Feather name="check" size={small ? 13 : 15} color={outside ? grove().hill : colors.cream} />
          </Animated.View>
        )}
      </View>
    </Pressable>
  );
}

/** "+ Sub-task", the last line under an open task. */
export function SubTaskLink({ parent, onPress }: { parent: Task; onPress: (t: Task) => void }) {
  return (
    <Pressable
      onPress={() => onPress(parent)}
      style={({ pressed }) => [styles.sub, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Add sub-task to ${parent.title}`}
    >
      <Guides depth={1} />
      <View style={styles.target}>
        <Feather name="plus" size={16} color={grove().ink} />
      </View>
      <Text style={styles.subText}>Sub-task</Text>
    </Pressable>
  );
}

/** The lines dropping from the circles of the tasks this one is under. */
function Guides({ depth }: { depth: number }) {
  return CENTRE.slice(0, depth).map((x) => <View key={x} pointerEvents="none" style={[styles.guide, { left: x - 1 }]} />);
}

const styles = themed((colors) => {
  const g = grove();
  return StyleSheet.create({
    // The row runs from edge to edge, so that a swipe does too.
    row: { flexDirection: 'row', alignItems: 'center', minHeight: touch.row, paddingRight: 20 },
    rowFolds: { paddingRight: 5 },
    gap: { height: 6 },
    guide: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: g.line },
    target: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
    check: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
    checkSmall: { width: 24, height: 24, borderRadius: 12 },
    checkDone: { backgroundColor: colors.forest, borderColor: colors.forest },
    checkOut: { borderColor: g.soft },
    checkOutDone: { backgroundColor: g.ink, borderColor: g.ink },
    body: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: touch.row, paddingLeft: 2, paddingVertical: 8 },
    words: { flex: 1, minWidth: 0 },
    // Your words, so Inter Tight (the rounded display face is hani's own voice).
    title: { ...type.item, fontSize: 17, lineHeight: 23, color: g.ink },
    titleSub: { ...type.itemSmall, color: g.ink },
    titleDone: { color: g.soft, textDecorationLine: 'line-through' },
    meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 1 },
    count: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: g.soft },
    high: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: '#A93327' },
    highText: { ...type.chipSmall, color: colors.cream },
    low: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: g.soft },
    fold: { width: touch.min, minHeight: touch.min, alignItems: 'center', justifyContent: 'center' },
    sub: { flexDirection: 'row', alignItems: 'center', minHeight: touch.min, paddingLeft: centre(1) - touch.min / 2, paddingRight: 20 },
    subText: { flex: 1, paddingLeft: 2, fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 20, color: g.ink },
    pressed: { opacity: 0.55 },
  });
});
