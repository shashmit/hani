import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DeskAddInput, DeskAddLine, DeskButton, DeskInput, DeskSegments, SideField, SideHead } from '@/components/desktop/controls';
import { BLEED, desk, deskType, R } from '@/components/desktop/frame';
import { useDesk, useDeskSignal } from '@/store/desk';
import { MAX_DEPTH, PRIORITIES, useTasks, type Priority, type Task } from '@/store/tasks';
import { themed } from '@/theme';

import { DaySelect } from './DaySelect';
import { addSubTask, depthOf, editTask, moveTask, PRIORITY_IDS, removeTask } from './taskActions';
import { Tick } from './TaskRowDesk';

type Hover = { hovered?: boolean };
const OPTIONS = PRIORITY_IDS.map((key) => ({ key, label: PRIORITIES[key].label }));

/** The selected task, every part of it editable. Each field saves by itself. */
export function TaskInspector({ task, kids }: { task: Task; kids: Task[] }) {
  const tasks = useTasks((s) => s.tasks);
  const parent = tasks.find((t) => t.id === task.parentId);
  const box = useRef<ComponentRef<typeof View>>(null);
  const [sub, setSub] = useState('');
  const { select, setSide, signal } = useDesk.getState();

  useDeskSignal('edit', 'tasks', () => (box.current as unknown as HTMLElement | null)?.querySelector('textarea')?.focus());

  const done = () => {
    setSide({ sideOver: false });
    select('tasks', null);
  };

  return (
    <View ref={box}>
      <SideHead title={parent ? 'Sub-task' : 'Task'} action={{ label: 'Done', onPress: done }} />
      <SideField label="Title">
        <DeskInput block="tasks" label="Title" lines={3} value={task.title} onCommit={(t) => t.trim() && editTask(task, { title: t.trim() })} />
      </SideField>
      {parent ? (
        <SideField label="Under">
          <Pressable
            onPress={() => select('tasks', parent.id)}
            style={({ hovered }: Hover) => [styles.link, hovered && styles.hover]}
            accessibilityRole="button"
            accessibilityLabel={`Under ${parent.title}. Selects it`}
          >
            <Text style={styles.text} numberOfLines={1}>
              {parent.title}
            </Text>
          </Pressable>
        </SideField>
      ) : (
        <SideField label="Day">
          <DaySelect width={259} day={task.date} marks onPick={(day) => moveTask(task, day)} />
        </SideField>
      )}
      <SideField label="Priority">
        <DeskSegments label="Priority" options={OPTIONS} value={task.priority} onChange={(p) => editTask(task, { priority: p as Priority })} />
      </SideField>
      {depthOf(tasks, task) < MAX_DEPTH && (
        <SideField label={kids.length ? `Sub-tasks, ${kids.filter((k) => k.done).length} of ${kids.length} done` : 'Sub-tasks'}>
          <View>
            {kids.map((k) => (
              <View key={k.id} style={styles.kid}>
                <Tick task={k} size={16} />
                <Pressable onPress={() => select('tasks', k.id)} style={({ hovered }: Hover) => [styles.link, styles.kidLink, hovered && styles.hover]} accessibilityRole="button" accessibilityLabel={`Open ${k.title}`}>
                  <Text style={[styles.text, k.done && styles.done]} numberOfLines={1}>
                    {k.title}
                  </Text>
                </Pressable>
              </View>
            ))}
            <View style={kids.length > 0 && styles.add}>
              <DeskAddLine>
                <DeskAddInput
                  value={sub}
                  onChangeText={setSub}
                  onSubmit={() => {
                    if (!sub.trim()) return;
                    addSubTask(task, sub.trim());
                    setSub('');
                  }}
                  onEscape={() => signal('list', 'tasks')}
                  placeholder="Add a sub-task"
                />
              </DeskAddLine>
            </View>
          </View>
        </SideField>
      )}
      <View style={styles.foot}>
        <DeskButton label="Delete" icon="trash-2" kind="danger" onPress={() => removeTask(task)} />
      </View>
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    link: { height: 28, justifyContent: 'center', marginHorizontal: -BLEED, paddingHorizontal: BLEED, borderRadius: R.row },
    hover: { backgroundColor: desk.hover },
    text: { ...deskType.row, color: colors.ink },
    done: { color: colors.muted, textDecorationLine: 'line-through' },
    kid: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    kidLink: { flex: 1, minWidth: 0, marginHorizontal: 0, marginRight: -BLEED, paddingHorizontal: 4 },
    add: { marginTop: 6 },
    foot: { flexDirection: 'row', justifyContent: 'flex-end', marginRight: -10 },
  }),
);
