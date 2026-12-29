import { StyleSheet, View } from 'react-native';

import { DeskButton, DeskSelect } from '@/components/desktop/controls';
import { openPopover, type Anchor } from '@/lib/deskMenu';
import { addDays, dateKey, dayTitle } from '@/lib/format';
import { useTasks } from '@/store/tasks';

import { MonthGrid } from './MonthGrid';

const WIDTH = 252;

type Choice = {
  day: string;
  onPick: (day: string) => void;
  /** Last day that can be picked. Money stops at today. */
  max?: string;
  /** Dots under the days that have tasks. */
  marks?: boolean;
};

/** A month in a popover, with the two likeliest days above it. */
export function openDays(at: Anchor, choice: Choice) {
  openPopover(at, (close) => <Days {...choice} close={close} />, WIDTH);
}

function Days({ day, onPick, max, marks, close }: Choice & { close: () => void }) {
  const tasks = useTasks((s) => s.tasks);
  const today = dateKey();
  const pick = (key: string) => {
    close();
    onPick(key);
  };
  // Forward for tasks, back for money already spent.
  const near = max ? addDays(today, -1) : addDays(today, 1);
  return (
    <View>
      <View style={styles.near}>
        {[today, near].map((key) => (
          <View key={key} style={styles.half}>
            <DeskButton label={dayTitle(key)} onPress={() => pick(key)} />
          </View>
        ))}
      </View>
      <MonthGrid tasks={marks ? tasks : []} selected={day} onSelect={pick} cell={marks ? 32 : 28} max={max} footer={false} />
    </View>
  );
}

/** A day, picked from a month in a popover. */
export function DaySelect({ label = 'Day', width, plain, ...choice }: Choice & { label?: string; width?: number; plain?: boolean }) {
  return <DeskSelect label={label} value={dayTitle(choice.day)} width={width} plain={plain} onOpen={(at) => openDays(at, choice)} />;
}

const styles = StyleSheet.create({
  near: { flexDirection: 'row', gap: 6, marginBottom: 8 },
  half: { flex: 1 },
});
