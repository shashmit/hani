import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View, type TextInput } from 'react-native';

import { DeskAddInput, DeskAddLine, DeskSelect } from '@/components/desktop/controls';
import { dateKey } from '@/lib/format';
import { useDesk, useDeskSignal } from '@/store/desk';
import { PRIORITIES, type Priority } from '@/store/tasks';
import { themed } from '@/theme';

import { DaySelect } from './DaySelect';
import { addTask, dayInText, priorityItems } from './taskActions';

/** Type, Return, type the next one. The day starts as the open day and goes back to it after each task. */
export function TaskAddLine({
  day,
  shows,
  onAdded,
}: {
  /** The open day. */
  day: string;
  /** Whether a task just added on this day is in the list. If not, a message says where it went. */
  shows: (date: string) => boolean;
  onAdded: () => void;
}) {
  const [title, setTitle] = useState('');
  const [other, setOther] = useState<string | null>(null);
  const [priority, setPriority] = useState<Priority>('med');
  const [seen, setSeen] = useState(day);
  if (seen !== day) {
    setSeen(day);
    setOther(null);
  }
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const date = other ?? day;

  useDeskSignal('compose', 'tasks', () => {
    useDesk.getState().setSide({ sideOver: false });
    input.current?.focus();
  });

  const save = () => {
    const text = title.trim();
    if (!text) return;
    addTask({ title: text, priority, date }, !shows(date) || date !== day ? `Added to ${dayInText(date)}` : undefined);
    setTitle('');
    setOther(null);
    setPriority('med');
    if (shows(date)) onAdded();
  };

  return (
    <DeskAddLine>
      <View style={styles.circle} />
      <DeskAddInput
        inputRef={input}
        value={title}
        onChangeText={setTitle}
        onSubmit={save}
        onEscape={() => useDesk.getState().signal('list', 'tasks')}
        placeholder="Add a task"
      />
      <DaySelect
        plain
        marks
        width={118}
        day={date}
        onPick={(key) => {
          setOther(key === day ? null : key);
          input.current?.focus();
        }}
      />
      <DeskSelect
        plain
        label="Priority"
        width={90}
        value={PRIORITIES[priority].label}
        items={() =>
          priorityItems(priority, (p) => {
            setPriority(p);
            input.current?.focus();
          })
        }
      />
    </DeskAddLine>
  );
}

/** Whether a day is one of the seven after today. */
export const inNextWeek = (date: string, today = dateKey()) => date > today && date <= weekEnd(today);
const weekEnd = (today: string) => {
  const [y, m, d] = today.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + 7));
};

const styles = themed((colors) =>
  StyleSheet.create({
    circle: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.muted, marginLeft: -3 },
  }),
);
