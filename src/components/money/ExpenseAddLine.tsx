import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, type TextInput } from 'react-native';

import { DeskAddInput, DeskAddLine, DeskSelect } from '@/components/desktop/controls';
import { deskType } from '@/components/desktop/frame';
import { DaySelect } from '@/components/tasks/DaySelect';
import { dateKey, dayTitle } from '@/lib/format';
import { undoable } from '@/lib/undo';
import { useDesk, useDeskSignal } from '@/store/desk';
import { CATEGORIES, placeFill, useExpenses, type CategoryId, type Expense } from '@/store/expenses';
import { themed } from '@/theme';

import { categoryItems, cleanAmount, isToday, onDay, parseAmount, placeItems, symbolOf } from './expenseActions';

type Field = ComponentRef<typeof TextInput>;

/**
 * Amount, what for, Return. The category, place and day stay as they are for the next one,
 * so a pile of receipts goes in without touching the mouse.
 */
export function ExpenseAddLine({
  filter,
  shows,
  onAdded,
}: {
  /** The place the list shows only; new entries go there. */
  filter: string | null;
  /** Whether such an entry is in the list as it is. If not, a message says where it went. */
  shows: (e: Pick<Expense, 'createdAt' | 'placeId' | 'category'>) => boolean;
  onAdded: (id: string) => void;
}) {
  const { currency, places, addExpense } = useExpenses();
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [bad, setBad] = useState(false);
  const [category, setCategory] = useState<CategoryId>('food');
  const [placeId, setPlaceId] = useState<string | undefined>(filter ?? undefined);
  const [picked, setPicked] = useState(() => dateKey());
  const [today, setToday] = useState(() => dateKey());
  const [seen, setSeen] = useState(filter);
  if (seen !== filter) {
    setSeen(filter);
    setPlaceId(filter ?? undefined);
  }

  const amountRef = useRef<Field>(null);
  const titleRef = useRef<Field>(null);
  // "Today" left standing overnight means the new today.
  const day = picked === today ? dateKey() : picked;
  const place = places.find((p) => p.id === placeId);

  useDeskSignal('compose', 'money', () => {
    useDesk.getState().setSide({ sideOver: false });
    amountRef.current?.focus();
  });

  const save = () => {
    const value = parseAmount(amount, currency);
    if (value === null) {
      setBad(true);
      amountRef.current?.focus();
      return;
    }
    const name = title.trim() || place?.name || CATEGORIES[category].label;
    const had = new Set(useExpenses.getState().expenses.map((e) => e.id));
    const createdAt = isToday(day) ? undefined : onDay(day);
    const seenNow = shows({ createdAt: createdAt ?? Date.now(), placeId: place?.id, category });
    undoable(`Added ${name} to ${dayTitle(day)}`, () => addExpense({ title: name, amount: value, category, placeId: place?.id, createdAt }), {
      toast: !seenNow,
    });
    setAmount('');
    setTitle('');
    setBad(false);
    amountRef.current?.focus();
    const made = useExpenses.getState().expenses.find((e) => !had.has(e.id));
    if (made && seenNow) onAdded(made.id);
  };
  const escape = () => {
    setBad(false);
    useDesk.getState().signal('list', 'money');
  };
  /** After a choice the cursor goes to what is still missing, so Return can finish. */
  const next = () => (amount ? titleRef : amountRef).current?.focus();

  return (
    <DeskAddLine invalid={bad}>
      <Text style={styles.symbol} aria-hidden>
        {symbolOf(currency)}
      </Text>
      <DeskAddInput
        inputRef={amountRef}
        value={amount}
        onChangeText={(t) => {
          setAmount(cleanAmount(t));
          setBad(false);
        }}
        onSubmit={save}
        onEscape={escape}
        placeholder="Amount"
        width={76}
      />
      <DeskAddInput inputRef={titleRef} value={title} onChangeText={setTitle} onSubmit={save} onEscape={escape} placeholder="What for" />
      <DeskSelect
        plain
        label="Category"
        width={114}
        dot={CATEGORIES[category].color}
        value={CATEGORIES[category].label}
        items={() =>
          categoryItems(category, (id) => {
            setCategory(id);
            next();
          })
        }
      />
      <DeskSelect
        plain
        label="Place"
        width={114}
        dot={place && placeFill(place)}
        value={place?.name}
        items={() =>
          placeItems(
            place?.id,
            (id) => {
              setPlaceId(id);
              next();
            },
            next,
          )
        }
      />
      <DaySelect
        plain
        width={114}
        day={day}
        max={dateKey()}
        onPick={(key) => {
          setPicked(key);
          setToday(dateKey());
          next();
        }}
      />
    </DeskAddLine>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    symbol: { ...deskType.row, color: colors.inkSoft, marginRight: -4 },
  }),
);
