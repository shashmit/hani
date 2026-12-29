import { useRef, type ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DeskButton, DeskInput, DeskSelect, SideField, SideHead } from '@/components/desktop/controls';
import { deskType } from '@/components/desktop/frame';
import { DaySelect } from '@/components/tasks/DaySelect';
import { dateKey } from '@/lib/format';
import { useDesk, useDeskSignal } from '@/store/desk';
import { CATEGORIES, placeFill, useExpenses, type Expense } from '@/store/expenses';
import { themed } from '@/theme';

import { categoryItems, editExpense, onDay, parseAmount, placeItems, removeExpense, type Patch } from './expenseActions';

/** The selected expense, every part of it editable. Each field saves by itself. */
export function ExpenseInspector({ e }: { e: Expense }) {
  const { currency, places } = useExpenses();
  const place = places.find((p) => p.id === e.placeId);
  const box = useRef<ComponentRef<typeof View>>(null);
  const save = (patch: Patch) => editExpense(e, patch);

  useDeskSignal('edit', 'money', () => (box.current as unknown as HTMLElement | null)?.querySelector('input')?.focus());

  const done = () => {
    useDesk.getState().setSide({ sideOver: false });
    useDesk.getState().select('money', null);
  };

  return (
    <View ref={box}>
      <SideHead title="Expense" action={{ label: 'Done', onPress: done }} />
      <SideField label="Amount">
        <DeskInput
          block="money"
          label="Amount"
          big
          numeric
          value={String(e.amount)}
          check={(text) => (parseAmount(text, currency) === null ? 'Type an amount above zero' : undefined)}
          onCommit={(text) => {
            const amount = parseAmount(text, currency);
            if (amount !== null && amount !== e.amount) save({ amount });
          }}
        />
      </SideField>
      <SideField label="What for">
        <DeskInput
          block="money"
          label="What for"
          lines={3}
          value={e.title}
          placeholder={place?.name ?? CATEGORIES[e.category].label}
          onCommit={(text) => save({ title: text.trim() || place?.name || CATEGORIES[e.category].label })}
        />
      </SideField>
      <SideField label="Category">
        <DeskSelect
          label="Category"
          width={WIDE}
          dot={CATEGORIES[e.category].color}
          value={CATEGORIES[e.category].label}
          items={() => categoryItems(e.category, (category) => save({ category }))}
        />
      </SideField>
      <SideField label="Place">
        <DeskSelect
          label="No place"
          width={WIDE}
          dot={place && placeFill(place)}
          value={place?.name}
          items={() => placeItems(place?.id, (placeId) => save({ placeId }))}
        />
      </SideField>
      <SideField label="Day">
        <DaySelect width={WIDE} day={dateKey(new Date(e.createdAt))} max={dateKey()} onPick={(day) => save({ createdAt: onDay(day, e.createdAt) })} />
      </SideField>
      <View style={styles.foot}>
        <Text style={styles.when}>Added {new Date(e.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</Text>
        <DeskButton label="Delete" icon="trash-2" kind="danger" onPress={() => removeExpense(e)} />
      </View>
    </View>
  );
}

/** The inside of the side column. */
const WIDE = 259;

const styles = themed((colors) =>
  StyleSheet.create({
    foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginRight: -10 },
    when: { ...deskType.meta, color: colors.inkSoft },
  }),
);
