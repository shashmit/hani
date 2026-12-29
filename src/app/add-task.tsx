import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';

import { TaskDatePicker } from '@/components/tasks/TaskDatePicker';
import { EditTaskSheet, NewTaskSheet } from '@/components/tasks/TaskForm';
import { PillButton } from '@/components/ui/PillButton';
import { Chip, Field, Sheet, sheetStyles, usePlaceholder } from '@/components/ui/Sheet';
import { useDraft } from '@/lib/drafts';
import { addDays, dateKey, dayTitle, keyToDate } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useIsDesktop } from '@/lib/useDesktop';
import { useSettledFocus } from '@/lib/useSettledFocus';
import { PRIORITIES, useTasks, type Priority } from '@/store/tasks';
import { colors, fonts, themed } from '@/theme';

/**
 * Phone: a new task, a sub-task of `parentId`, or the task `id` to edit. The desktop edits in
 * its own side panel and only ever adds here.
 */
export default function AddTask() {
  const { id, parentId, heard } = useLocalSearchParams<{ id?: string; parentId?: string; heard?: string }>();
  if (useIsDesktop()) return <AddTaskDesk parentId={parentId} />;
  // Going from a task to one of its sub-tasks starts the form afresh.
  return id ? <EditTaskSheet key={id} id={id} /> : <NewTaskSheet parentId={parentId} heard={heard} />;
}

/**
 * Desktop: new task, or (when opened with ?parentId=) a new sub-task under an existing task.
 * "Add another" keeps the sheet open so a list of sub-tasks can be typed in one go.
 */
function AddTaskDesk({ parentId }: { parentId?: string }) {
  const placeholder = usePlaceholder();
  const { tasks, addTask, selectedDate, setSelectedDate } = useTasks();
  const parent = parentId ? tasks.find((t) => t.id === parentId) : undefined;

  const today = dateKey();
  const draft = useDraft(parentId ? `task:under:${parentId}` : 'task:new', {
    title: '',
    priority: parent?.priority ?? ('med' as Priority),
    date: selectedDate,
  });
  const { title, priority, date } = draft.values;
  const setTitle = (title: string) => draft.set({ title });
  const setPriority = (priority: Priority) => draft.set({ priority });
  const setDate = (date: string) => draft.set({ date });
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [added, setAdded] = useState(0);
  const input = useSettledFocus();

  const dayChoices = [today, addDays(today, 1)];

  const valid = title.trim().length > 0;

  const save = (keepOpen: boolean) => {
    if (!valid) return;
    addTask({ title: title.trim(), priority, date, parentId: parent?.id });
    if (!parent) setSelectedDate(date);
    haptics.confirm();
    if (!keepOpen) {
      draft.done();
      return router.back();
    }
    setTitle('');
    setAdded((n) => n + 1);
    input.current?.focus();
  };

  return (
    <Sheet
      kicker="Tasks"
      title={parent ? 'New sub-task' : 'New task'}
      draft={draft}
      footer={
        <View style={styles.footer}>
          <PillButton
            label="Add another"
            variant="ghost"
            icon="plus"
            disabled={!valid}
            onPress={() => save(true)}
            style={{ flex: 1 }}
          />
          <PillButton
            label={added > 0 && !valid ? 'Done' : 'Add'}
            icon="check"
            disabled={!valid && added === 0}
            onPress={() => (valid ? save(false) : router.back())}
            style={{ flex: 1 }}
          />
        </View>
      }
    >
      {parent && (
        <View style={styles.parent}>
          <Feather name="corner-down-right" size={16} color={colors.forestInk} />
          <View style={{ flex: 1 }}>
            <Text style={styles.parentLabel}>Under</Text>
            <Text style={styles.parentTitle} numberOfLines={2}>
              {parent.title}
            </Text>
          </View>
          {added > 0 && <Text style={styles.added}>{added} added</Text>}
        </View>
      )}

      <Field label={parent ? 'Sub-task' : 'What needs doing?'}>
        <TextInput
          ref={input}
          value={title}
          onChangeText={setTitle}
          placeholder={parent ? 'e.g. Book tickets' : 'e.g. Pay electricity bill'}
          placeholderTextColor={placeholder}
          style={sheetStyles.input}
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={() => save(Boolean(parent))}
        />
      </Field>

      {!parent && (
        <>
          <Field label="Day">
            <View style={sheetStyles.chips}>
              {dayChoices.map((d) => (
                <Chip key={d} label={dayTitle(d)} selected={date === d} onPress={() => setDate(d)} />
              ))}
              <Chip label={dayChoices.includes(date) ? 'Choose date' : keyToDate(date).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                selected={!dayChoices.includes(date)} onPress={() => { Keyboard.dismiss(); setCalendarOpen(true); }} />
            </View>
          </Field>

          <Field label="Priority">
            <View style={sheetStyles.chips}>
              {(Object.keys(PRIORITIES) as Priority[]).map((p) => (
                <Chip
                  key={p}
                  label={PRIORITIES[p].label}
                  color={PRIORITIES[p].fg}
                  selected={priority === p}
                  onPress={() => setPriority(p)}
                />
              ))}
            </View>
          </Field>
        </>
      )}
      {calendarOpen && <TaskDatePicker title="Schedule task" selected={date} tasks={tasks} onPick={setDate} onClose={() => setCalendarOpen(false)} />}
    </Sheet>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
  footer: { flexDirection: 'row', gap: 10 },
  parent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.sageSoft,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  parentLabel: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.forest },
  parentTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink, marginTop: 2 },
  added: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.forest },
  }),
);
