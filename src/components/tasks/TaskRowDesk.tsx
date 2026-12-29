import { Feather } from '@expo/vector-icons';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, View, type TextInput } from 'react-native';

import { DeskAddInput, DeskIconButton } from '@/components/desktop/controls';
import { DeskRow, type DeskRowBase } from '@/components/desktop/DeskList';
import { BLEED, desk, deskType, R, ROW_H } from '@/components/desktop/frame';
import type { Anchor } from '@/lib/deskMenu';
import { useDesk } from '@/store/desk';
import { MAX_DEPTH, PRIORITIES, type Task } from '@/store/tasks';
import { colors, themed } from '@/theme';

import { addSubTask, taskMenu, toggleTask } from './taskActions';

type Hover = { hovered?: boolean };

/** How far a sub-task steps in. */
export const INDENT = 26;
const CIRCLE = 18;

/** The circle, and the only thing that ticks a task. */
export function Tick({ task, size = CIRCLE, inRow, onToggle = toggleTask }: { task: Task; size?: number; inRow?: boolean; onToggle?: (t: Task) => void }) {
  return (
    <Pressable
      onPress={() => onToggle(task)}
      hitSlop={6}
      style={({ hovered }: Hover) => [
        styles.tick,
        { width: size, height: size, borderRadius: size / 2 },
        hovered && styles.tickHover,
        task.done && styles.tickDone,
      ]}
      accessibilityRole="checkbox"
      aria-checked={task.done}
      accessibilityLabel={task.title}
      {...(inRow ? ({ tabIndex: -1, dataSet: { rowAction: '' } } as object) : null)}
    >
      {({ hovered }: Hover) => (task.done || hovered ? <Feather name="check" size={size - 7} color={task.done ? colors.cream : colors.muted} /> : null)}
    </Pressable>
  );
}

/** Lines dropping from the circles of the tasks this one is under. */
function Guides({ depth }: { depth: number }) {
  return Array.from({ length: depth }, (_, i) => <View key={i} style={[styles.guide, { left: BLEED + CIRCLE / 2 - 0.5 + i * INDENT }]} pointerEvents="none" />);
}

/** One task on one line. Pressing it selects; the circle ticks. */
export function TaskRowDesk({
  row,
  task,
  depth,
  kids,
  folded,
  onFold,
  onAddSub,
  onToggle,
}: {
  row: DeskRowBase;
  task: Task;
  depth: number;
  kids: Task[];
  folded: boolean;
  /** Not given where everything is shown unfolded (search). */
  onFold?: (id: string, open: boolean) => void;
  onAddSub: (t: Task) => void;
  onToggle: (t: Task) => void;
}) {
  const doneKids = kids.filter((k) => k.done).length;
  const loud = !task.done && task.priority !== 'med';
  return (
    <DeskRow
      {...row}
      style={ROW}
      indent={depth * INDENT}
      label={`${task.title}${task.done ? ', done' : ''}${loud ? `, ${PRIORITIES[task.priority].label.toLowerCase()} priority` : ''}${kids.length ? `, ${doneKids} of ${kids.length} sub-tasks done` : ''}`}
    >
      {({ hovered, selected }) => (
        <>
          {depth > 0 && <Guides depth={depth} />}
          <Tick task={task} inRow onToggle={onToggle} />
          <Text style={[styles.title, task.done && styles.done, task.done && selected && styles.doneOnSel]} numberOfLines={1}>
            {task.title}
          </Text>
          {hovered && (
            <View style={styles.actions}>
              {depth < MAX_DEPTH && <DeskIconButton icon="plus" label="Add a sub-task" size={24} rowAction onPress={() => onAddSub(task)} />}
              <DeskIconButton icon="more-horizontal" label="More" size={24} rowAction onPress={(at: Anchor) => taskMenu(task, at, { addSub: onAddSub, toggle: onToggle })} />
            </View>
          )}
          {kids.length > 0 && (
            <Text style={[styles.count, selected && styles.onSel]}>
              {doneKids}/{kids.length}
            </Text>
          )}
          {loud && <Text style={[styles.priority, { color: PRIORITIES[task.priority].fg }]}>{PRIORITIES[task.priority].label}</Text>}
          <View style={styles.fold}>
            {kids.length > 0 && onFold && (
              <DeskIconButton
                icon={folded ? 'chevron-right' : 'chevron-down'}
                label={folded ? 'Show sub-tasks' : 'Hide sub-tasks'}
                size={24}
                rowAction
                onPress={() => onFold(task.id, folded)}
              />
            )}
          </View>
        </>
      )}
    </DeskRow>
  );
}

/** The add line that opens under a task for its sub-tasks. Return adds and stays; Escape puts it away. */
export function SubTaskLine({ parent, depth, onClose }: { parent: Task; depth: number; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const watch = {
    // Left empty, it goes away by itself.
    onBlur: () => !title.trim() && onClose(),
  } as object;
  return (
    <View style={[styles.sub, { paddingLeft: BLEED + depth * INDENT }]} {...watch}>
      <Guides depth={depth} />
      <View style={styles.hollow} />
      <DeskAddInput
        inputRef={(node) => {
          if (node && !input.current) node.focus();
          input.current = node;
        }}
        value={title}
        onChangeText={setTitle}
        onSubmit={() => {
          if (!title.trim()) return onClose();
          addSubTask(parent, title.trim());
          setTitle('');
        }}
        onEscape={() => {
          onClose();
          useDesk.getState().signal('list', 'tasks');
        }}
        placeholder={`Sub-task of ${parent.title}`}
      />
    </View>
  );
}

const ROW = { gap: 10, paddingRight: 4 };

const styles = themed((colors) =>
  StyleSheet.create({
    tick: { borderWidth: 1.5, borderColor: `${colors.muted}D0`, alignItems: 'center', justifyContent: 'center' },
    tickHover: { borderColor: colors.forestInk },
    tickDone: { backgroundColor: colors.forest, borderColor: colors.forest },
    title: { ...deskType.row, flex: 1, minWidth: 0, color: colors.ink },
    done: { color: colors.muted, textDecorationLine: 'line-through' },
    doneOnSel: { color: colors.inkSoft },
    actions: { flexDirection: 'row' },
    count: { ...deskType.meta, fontVariant: ['tabular-nums'], color: colors.muted },
    onSel: { color: colors.inkSoft },
    priority: { ...deskType.head, width: 30, textAlign: 'right' },
    fold: { width: 24, height: 24 },
    guide: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: colors.line },
    sub: {
      height: ROW_H,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginHorizontal: -BLEED,
      paddingRight: BLEED,
      borderRadius: R.row,
      backgroundColor: desk.hover,
    },
    hollow: { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.muted },
  }),
);
