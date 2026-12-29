import { Feather } from '@expo/vector-icons';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AssistCard } from '@/components/assist/AssistParts';
import { PillButton } from '@/components/ui/PillButton';
import { expenseFields, taskFields } from '@/lib/assist/fill';
import { entryJob } from '@/lib/assist/jobs';
import { useAssist } from '@/lib/assist/useAssist';
import { useBlockActive } from '@/lib/blockSpace';
import { dayForNew } from '@/lib/dayFollow';
import { fillDraft } from '@/lib/drafts';
import { haptics } from '@/lib/haptics';
import { openPage } from '@/lib/openPage';
import { useExpenses } from '@/store/expenses';
import { useTasks } from '@/store/tasks';
import { fonts, themed } from '@/theme';

import { grove } from './grove';
import { addTask, dayInText } from './taskActions';

const typeIt = () => openPage('/add-task');

/**
 * Phone: say a task and it is on the list, with an Undo. No form in between. Without a day it
 * goes on the one on screen. On an empty day (`plan` says for when) there is typing beside it.
 */
export function SayTask({ plan }: { plan?: string }) {
  const assist = useAssist({
    job: entryJob,
    onRead: (read, note) => {
      assist.reset();
      if (read.kind === 'expense') {
        // Money spent, not something to do. An amount is worth a look, so that one has its form.
        fillDraft('expense:new', expenseFields(read, useExpenses.getState().expenses));
        return openPage({ pathname: '/add-expense', params: { heard: note } });
      }
      const task = { priority: 'med' as const, date: dayForNew(useTasks.getState().selectedDate), ...taskFields(read) };
      addTask(task, `Added ${task.title} to ${dayInText(task.date)}`);
    },
  });

  // Nobody is listened to on a page that is not on screen.
  const block = useBlockActive();
  const page = useIsFocused();
  const active = block && page;
  const leave = useEffectEvent(() => {
    if (assist.step.is === 'listen' || assist.step.is === 'read') assist.reset();
  });
  useEffect(() => {
    if (!active) leave();
  }, [active]);

  if (assist.step.is !== 'idle') {
    return (
      <View style={styles.root}>
        <AssistCard assist={assist} example="Call the bank tomorrow" on={grove()} />
      </View>
    );
  }
  if (!assist.can.voice) {
    return plan ? <PillButton label={`Plan something for ${plan}`} icon="plus" variant="dark" onPress={typeIt} style={styles.alone} /> : null;
  }
  const g = grove();
  const button = (icon: 'mic' | 'edit-2', label: string, hint: string, onPress: () => void, quiet?: boolean) => (
    <Pressable
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.button, quiet && styles.quiet, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
    >
      <Feather name={icon} size={19} color={quiet ? g.ink : g.hill} />
      <Text style={[styles.label, quiet && styles.labelQuiet]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[styles.root, styles.row]}>
      {button('mic', 'Say a task', 'Adds what you say to the list', () => void assist.voice())}
      {plan && button('edit-2', 'Type it', `Opens a new task for ${plan}`, typeIt, true)}
    </View>
  );
}

const styles = themed(() => {
  const g = grove();
  return StyleSheet.create({
    root: { marginTop: 12, marginHorizontal: 20 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    alone: { alignSelf: 'center', marginTop: 20 },
    button: {
      flexGrow: 1,
      flexBasis: '40%',
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 27,
      backgroundColor: g.ink,
    },
    quiet: { flexBasis: '28%', backgroundColor: g.wash },
    pressed: { opacity: 0.75 },
    label: { fontFamily: fonts.displaySoft, fontSize: 18, lineHeight: 23, color: g.hill },
    labelQuiet: { color: g.ink },
  });
});
