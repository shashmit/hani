import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AssistCard, MicButton } from '@/components/assist/AssistParts';
import { PillButton } from '@/components/ui/PillButton';
import { Chip, Field, GoneSheet, Sheet, sheetStyles, usePlaceholder, useSheetInput } from '@/components/ui/Sheet';
import { expenseFields, taskFields } from '@/lib/assist/fill';
import { entryJob } from '@/lib/assist/jobs';
import { useAssist } from '@/lib/assist/useAssist';
import { dayForNew } from '@/lib/dayFollow';
import { dropDraft, fillDraft, useDraft } from '@/lib/drafts';
import { addDays, dateKey, dayTitle } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { undoable } from '@/lib/undo';
import { useBigText } from '@/lib/useBigText';
import { useSettledFocus } from '@/lib/useSettledFocus';
import { useExpenses } from '@/store/expenses';
import { MAX_DEPTH, PRIORITIES, childrenOf, useTasks, type Priority, type Task } from '@/store/tasks';
import { colors, fonts, themed, touch, type } from '@/theme';

import { TaskDatePicker } from './TaskDatePicker';
import { TaskCheck } from './TaskNode';
import { addSubTask, addTask, depthOf, PRIORITY_IDS, removeTask, saveTask, toggleTask } from './taskActions';
import { dayName, dayWord } from './taskLines';

/**
 * Phone: a new task, or a sub-task when there is a `parentId`. Return and "Add another" both
 * add and leave the keyboard up for the next one.
 */
export function NewTaskSheet({ parentId, heard }: { parentId?: string; /** It comes filled in from this, said in the expense form. */ heard?: string }) {
  const parent = useTasks((s) => s.tasks.find((t) => t.id === parentId));
  if (parentId && !parent) return <GoneSheet what="task" />;
  return <NewTask parent={parent} heard={heard} />;
}

function NewTask({ parent, heard }: { parent?: Task; heard?: string }) {
  const selectedDate = useTasks((s) => s.selectedDate);
  const setSelectedDate = useTasks((s) => s.setSelectedDate);
  const key = parent ? `task:under:${parent.id}` : 'task:new';
  const start = {
    title: '',
    priority: 'med' as Priority,
    // A day that has passed is one you were looking back at, not one to plan.
    date: dayForNew(selectedDate),
  };
  const draft = useDraft(key, start);
  const { title, priority, date } = draft.values;
  const [added, setAdded] = useState<{ count: number; last: string } | null>(null);
  const input = useSettledFocus();
  const text = title.trim();
  const [before, setBefore] = useState<typeof start | null>(null);
  const assist = useAssist({
    job: entryJob,
    filled: heard,
    onRead: (read, note) => {
      if (read.kind === 'expense') {
        // Money spent, not something to do: that is the other form.
        fillDraft('expense:new', expenseFields(read, useExpenses.getState().expenses));
        return router.replace({ pathname: '/add-expense', params: { heard: note } });
      }
      setBefore(draft.values);
      draft.set(taskFields(read));
    },
  });

  // Without a title there is nothing worth keeping, whatever day was tapped.
  const blank = useRef(true);
  useEffect(() => {
    blank.current = !text;
  }, [text]);
  useEffect(
    () => () => {
      if (blank.current) dropDraft(key);
    },
    [key],
  );

  const add = (stay: boolean) => {
    if (!text) return;
    addTask({ title: text, priority, date, parentId: parent?.id });
    // So home shows it.
    if (!parent) setSelectedDate(date);
    haptics.confirm();
    if (!stay) {
      draft.done();
      return router.back();
    }
    draft.set({ title: '' });
    assist.reset();
    setAdded((was) => ({ count: (was?.count ?? 0) + 1, last: text }));
    input.current?.focus();
  };
  const finished = !!added && !text;

  return (
    <Sheet
      kicker="Tasks"
      title={parent ? 'New sub-task' : 'New task'}
      draft={{ restored: draft.restored, clear: () => (draft.clear(), assist.reset()) }}
      footer={
        <Footer>
          <PillButton label="Add another" variant="ghost" icon="plus" disabled={!text} onPress={() => add(true)} style={styles.half} />
          <PillButton
            label={finished ? 'Done' : 'Add'}
            icon="check"
            disabled={!text && !finished}
            onPress={() => (finished ? router.back() : add(false))}
            style={styles.half}
          />
        </Footer>
      }
    >
      {parent && <Under title={parent.title} />}
      {!parent && <AssistCard assist={assist} example="Call the bank tomorrow" onUndo={before ? () => draft.set(before) : undefined} />}
      <View style={styles.titleBox}>
        <Field label="Title" quiet>
          <View style={styles.titleRow}>
            <View style={styles.titleInput}>
              <LineInput
                inputRef={input}
                value={title}
                onChange={(next) => draft.set({ title: next })}
                onReturn={() => add(true)}
                placeholder="What needs doing?"
                label={parent ? 'Sub-task' : 'Task'}
              />
            </View>
            {!parent && !title && <MicButton assist={assist} />}
          </View>
        </Field>
        {added && (
          <Text style={styles.added} accessibilityLiveRegion="polite" numberOfLines={1}>
            {added.count > 1 ? `${added.count} added, last ` : 'Added '}
            {added.last}
          </Text>
        )}
      </View>
      {!parent && (
        <>
          <DayField date={date} onPick={(day) => draft.set({ date: day })} />
          <PriorityField value={priority} onPick={(p) => draft.set({ priority: p })} />
        </>
      )}
    </Sheet>
  );
}

/** Phone: a task as it is, to change. Ticking and adding sub-tasks happens at once, the rest with Save. */
export function EditTaskSheet({ id }: { id: string }) {
  const now = useTasks((s) => s.tasks.find((t) => t.id === id));
  // Deleted from here, it keeps its form while the sheet slides away.
  const [opened] = useState(now);
  const [leaving, setLeaving] = useState(false);
  if (!opened || (!now && !leaving)) return <GoneSheet what="task" />;
  return <EditTask task={now ?? opened} onLeave={() => setLeaving(true)} />;
}

function EditTask({ task, onLeave }: { task: Task; onLeave: () => void }) {
  const tasks = useTasks((s) => s.tasks);
  const parent = tasks.find((t) => t.id === task.parentId);
  const kids = childrenOf(tasks, task.id).sort((a, b) => a.createdAt - b.createdAt);
  const [start] = useState({ title: task.title, priority: task.priority, date: task.date, sub: '' });
  const draft = useDraft(`task:${task.id}`, start);
  const { values } = draft;
  const title = values.title.trim();

  const leave = () => {
    draft.done();
    router.back();
  };
  const addSub = () => {
    const text = values.sub.trim();
    if (!text) return;
    addSubTask(task, text);
    haptics.confirm();
    draft.set({ sub: '' });
  };
  const save = () => {
    if (!title) return;
    // What was not touched here stays as it is by now: a sync may have brought in a change.
    const next = {
      title: title !== start.title ? title : task.title,
      priority: values.priority !== start.priority ? values.priority : task.priority,
      date: values.date !== start.date ? values.date : task.date,
    };
    const sub = values.sub.trim();
    const moved = !parent && next.date !== task.date;
    // A task that leaves the day on screen says where it went.
    undoable(
      moved ? `Moved ${next.title} to ${dayWord(next.date)}` : `Edited ${next.title}`,
      () => {
        if (moved || next.title !== task.title || next.priority !== task.priority) saveTask(task, next);
        if (sub) addSubTask(task, sub);
      },
      { toast: moved },
    );
    haptics.confirm();
    leave();
  };
  const remove = () => {
    onLeave();
    removeTask(task);
    leave();
  };
  const go = (to: string) => router.setParams({ id: to });

  return (
    <Sheet
      kicker="Tasks"
      title={parent ? 'Edit sub-task' : 'Edit task'}
      draft={draft}
      footer={
        <Footer>
          <PillButton label="Delete" variant="danger" icon="trash-2" onPress={remove} style={styles.half} />
          <PillButton label="Save" icon="check" disabled={!title} onPress={save} style={styles.half} />
        </Footer>
      }
    >
      {parent && <Under title={parent.title} onPress={() => go(parent.id)} />}
      <Field label="Title" quiet>
        <LineInput
          value={values.title}
          onChange={(next) => draft.set({ title: next })}
          onReturn={save}
          placeholder="What needs doing?"
          label={parent ? 'Sub-task' : 'Task'}
        />
      </Field>
      {!parent && <DayField date={values.date} onPick={(date) => draft.set({ date })} />}
      <PriorityField value={values.priority} onPick={(priority) => draft.set({ priority })} />
      {depthOf(tasks, task) < MAX_DEPTH && (
        <Field label={kids.length ? `Sub-tasks, ${kids.filter((k) => k.done).length} of ${kids.length} done` : 'Sub-tasks'}>
          <View>
            {kids.map((k) => (
              <View key={k.id} style={styles.kid}>
                <TaskCheck
                  task={k}
                  small
                  onToggle={(t) => {
                    haptics.toggle(!t.done);
                    toggleTask(t);
                  }}
                />
                <Pressable
                  onPress={() => go(k.id)}
                  style={({ pressed }) => [styles.kidBody, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={k.title}
                  accessibilityHint="Opens it to edit"
                >
                  <Text style={[styles.kidTitle, k.done && styles.kidDone]} numberOfLines={2}>
                    {k.title}
                  </Text>
                </Pressable>
              </View>
            ))}
            <View style={[styles.subRow, kids.length > 0 && styles.subRowUnder]}>
              <View style={styles.subField}>
                <LineInput
                  value={values.sub}
                  onChange={(sub) => draft.set({ sub })}
                  onReturn={addSub}
                  placeholder="Add a sub-task"
                  label="Add a sub-task"
                />
              </View>
              {!!values.sub.trim() && (
                <Pressable
                  onPress={addSub}
                  style={({ pressed }) => [styles.subAdd, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Add this sub-task"
                >
                  <Feather name="plus" size={20} color={colors.onHoney} />
                </Pressable>
              )}
            </View>
          </View>
        </Field>
      )}
    </Sheet>
  );
}

// ---- Parts ----

/** Side by side, or one above the other once large text needs the width. */
function Footer({ children }: { children: React.ReactNode }) {
  const big = useBigText();
  return <View style={[styles.footer, big && styles.footerBig]}>{children}</View>;
}

/** The task this one belongs to. */
function Under({ title, onPress }: { title: string; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.under, pressed && styles.pressed]}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`Under ${title}`}
    >
      <Feather name="corner-down-right" size={16} color={colors.forestInk} />
      <Text style={styles.underText} numberOfLines={2}>
        {title}
      </Text>
      {onPress && <Feather name="chevron-right" size={18} color={colors.muted} />}
    </Pressable>
  );
}

/** One line of words that wraps when it is long. Return does something instead of starting a new line. */
function LineInput({
  inputRef,
  value,
  onChange,
  onReturn,
  placeholder,
  label,
}: {
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  value: string;
  onChange: (text: string) => void;
  onReturn: () => void;
  placeholder: string;
  label: string;
}) {
  const box = useSheetInput();
  const placeholderColor = usePlaceholder();
  return (
    <TextInput
      ref={inputRef}
      value={value}
      onChangeText={(text) => {
        // A browser puts the line break in; a phone sends onSubmitEditing instead.
        if (text === `${value}\n`) return onReturn();
        onChange(text.replace(/\s*\n\s*/g, ' '));
      }}
      placeholder={placeholder}
      placeholderTextColor={placeholderColor}
      accessibilityLabel={label}
      style={[box, styles.line]}
      multiline
      numberOfLines={1}
      scrollEnabled={false}
      returnKeyType="done"
      submitBehavior="submit"
      onSubmitEditing={onReturn}
    />
  );
}

function DayField({ date, onPick }: { date: string; onPick: (day: string) => void }) {
  const tasks = useTasks((s) => s.tasks);
  const [open, setOpen] = useState(false);
  const today = dateKey();
  const near = [today, addDays(today, 1)];
  const other = !near.includes(date);
  const pick = (day: string) => {
    haptics.tick();
    onPick(day);
  };
  return (
    <Field label="Day">
      <View style={sheetStyles.chips} accessibilityRole="radiogroup" accessibilityLabel="Day">
        {near.map((d) => (
          <Chip key={d} label={dayTitle(d, today)} selected={date === d} onPress={() => pick(d)} />
        ))}
        <Chip
          label={other ? dayName(date, today) : 'Choose date'}
          selected={other}
          action={!other}
          onPress={() => {
            Keyboard.dismiss();
            setOpen(true);
          }}
        />
      </View>
      {open && <TaskDatePicker title="Choose date" selected={date} tasks={tasks} onPick={onPick} onClose={() => setOpen(false)} />}
    </Field>
  );
}

function PriorityField({ value, onPick }: { value: Priority; onPick: (p: Priority) => void }) {
  return (
    <Field label="Priority">
      <View style={sheetStyles.chips} accessibilityRole="radiogroup" accessibilityLabel="Priority">
        {PRIORITY_IDS.map((p) => (
          <Chip
            key={p}
            label={PRIORITIES[p].label}
            // On the filled chip the dot would only be a smudge.
            color={value === p ? undefined : PRIORITIES[p].fg}
            selected={value === p}
            onPress={() => {
              haptics.tick();
              onPick(p);
            }}
          />
        ))}
      </View>
    </Field>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    footer: { flexDirection: 'row', gap: 10 },
    footerBig: { flexWrap: 'wrap' },
    half: { flexGrow: 1, flexBasis: '40%' },
    pressed: { opacity: 0.55 },

    titleBox: { gap: 8 },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    titleInput: { flex: 1, minWidth: 0 },
    line: { paddingTop: 14, paddingBottom: 14, lineHeight: 23 },
    added: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 18, color: colors.forestInk, paddingHorizontal: 18 },

    under: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: touch.min,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 18,
      backgroundColor: colors.sageSoft,
    },
    underText: { flex: 1, ...type.itemSmall, color: colors.ink },

    // The circle's 48 reaches out to the left, so that it lines up with the fields.
    kid: { flexDirection: 'row', alignItems: 'center', marginLeft: -12 },
    kidBody: { flex: 1, minWidth: 0, minHeight: touch.min, justifyContent: 'center', paddingVertical: 6 },
    kidTitle: { ...type.item, color: colors.ink },
    kidDone: { color: colors.muted, textDecorationLine: 'line-through' },
    subRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    subRowUnder: { marginTop: 6 },
    subField: { flex: 1, minWidth: 0 },
    subAdd: { width: touch.field, height: touch.field, borderRadius: 18, backgroundColor: colors.honey, alignItems: 'center', justifyContent: 'center' },
  }),
);
