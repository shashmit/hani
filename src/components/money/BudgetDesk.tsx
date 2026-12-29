import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View, type TextInput } from 'react-native';

import { DeskAddInput, DeskAddLine, DeskButton, DeskIconButton, DeskInput, SideField } from '@/components/desktop/controls';
import { deskType, keyLabel } from '@/components/desktop/frame';
import { Sheet } from '@/components/ui/Sheet';
import { formatMoney } from '@/lib/format';
import { undoable } from '@/lib/undo';
import { placeFill, spentByPlace, useExpenses, type Place } from '@/store/expenses';
import { themed } from '@/theme';

import { addPlace, cleanAmount, newPlaceClosed, parseAmount, symbolOf } from './expenseActions';

const ABOVE_ZERO = 'Type an amount above zero';
/** Done with a field: the form keeps the keyboard, not the list behind it. */
const letGo = () => (document.activeElement as HTMLElement | null)?.blur();

/** The month's budget and the places on the desktop. `/budget?place=new` is only the form for one more place. */
export function BudgetDesk() {
  const { place } = useLocalSearchParams<{ place?: string }>();
  return place === 'new' ? <NewPlace /> : <Overview />;
}

/** Everything is edited where it stands and saved as you leave a field, so there is only Done. */
function Overview() {
  const { monthlyBudget, setBudget, currency, places, expenses } = useExpenses();
  const spent = useMemo(() => spentByPlace(expenses), [expenses]);
  const money = (n: number) => formatMoney(n, currency);
  const aside = places.reduce((sum, p) => sum + p.amount, 0);
  const free = monthlyBudget - aside;
  const box = useRef<ComponentRef<typeof View>>(null);

  const close = () => {
    letGo();
    // A value that can't be used stays in its field with the reason, and so does the form.
    setTimeout(() => {
      const wrong = (box.current as unknown as HTMLElement | null)?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (wrong) wrong.focus();
      else router.back();
    }, 0);
  };

  return (
    <Sheet kicker="" title="Budget and places" onSave={close} footer={<DeskButton label="Done" kind="honey" keys={keyLabel('mod+⏎')} onPress={close} />}>
      <View ref={box}>
        <SideField label={`Budget for a month, in ${symbolOf(currency)}`}>
          <DeskInput
            block="money"
            label="Monthly budget"
            numeric
            value={monthlyBudget ? String(monthlyBudget) : ''}
            placeholder="No budget"
            onDone={letGo}
            // Empty or 0 means going without one.
            check={(t) => (t && !/^0+$/.test(t) && parseAmount(t, currency) === null ? 'Type an amount, or nothing for no budget' : undefined)}
            onCommit={(t) => {
              const amount = parseAmount(t, currency) ?? 0;
              if (amount !== monthlyBudget) undoable('Changed the budget', () => setBudget(amount));
            }}
          />
        </SideField>
        {monthlyBudget > 0 && (
          <>
            <View style={styles.split}>
              {places.map((p) => (
                <View key={p.id} style={{ flex: Math.max(p.amount, 0.0001), backgroundColor: placeFill(p) }} />
              ))}
              {free > 0 && <View style={{ flex: free }} />}
            </View>
            <View style={styles.splitRow}>
              <Text style={styles.meta}>{money(aside)} set aside for places</Text>
              <Text style={[styles.meta, free < 0 && styles.danger]}>{free < 0 ? `${money(-free)} over the budget` : `${money(free)} free`}</Text>
            </View>
          </>
        )}

        <View style={styles.head}>
          <Text style={[styles.label, styles.name]}>Places</Text>
          {places.length > 0 && (
            <>
              <Text style={[styles.label, styles.amount]}>A month</Text>
              <Text style={[styles.label, styles.left]}>This month</Text>
              <View style={styles.bin} />
            </>
          )}
        </View>
        {places.map((p) => (
          <PlaceRow key={p.id} p={p} left={p.amount - (spent[p.id] ?? 0)} />
        ))}
        <PlaceAddLine first={places.length === 0} />
      </View>
    </Sheet>
  );
}

function PlaceRow({ p, left }: { p: Place; /** What it has left this month. */ left: number }) {
  const { currency, updatePlace, removePlace } = useExpenses();
  const save = (patch: { name?: string; amount?: number }) =>
    undoable(`Edited ${p.name}`, () => updatePlace(p.id, { name: p.name, amount: p.amount, ...patch }));
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: placeFill(p) }]} />
      <View style={styles.name}>
        <DeskInput block="money" label={`Name of ${p.name}`} value={p.name} onDone={letGo} onCommit={(t) => t.trim() && save({ name: t.trim() })} />
      </View>
      <View style={styles.amount}>
        <DeskInput
          block="money"
          label={`Amount for ${p.name}`}
          numeric
          value={String(p.amount)}
          onDone={letGo}
          check={(t) => (parseAmount(t, currency) === null ? 'Above zero' : undefined)}
          onCommit={(t) => {
            const amount = parseAmount(t, currency);
            if (amount !== null && amount !== p.amount) save({ amount });
          }}
        />
      </View>
      <Text style={[styles.meta, styles.left, styles.leftText, left < 0 && styles.danger]} numberOfLines={1}>
        {formatMoney(Math.abs(left), currency)} {left < 0 ? 'over' : 'left'}
      </Text>
      <View style={styles.remove}>
        <DeskIconButton
          icon="trash-2"
          size={24}
          label={`Remove ${p.name}. Its expenses stay`}
          onPress={() => undoable(`Removed ${p.name}`, () => removePlace(p.id), { toast: true })}
        />
      </View>
    </View>
  );
}

/** Name, amount, Return, like the add lines on the pages. */
function PlaceAddLine({ first }: { first: boolean }) {
  const currency = useExpenses((s) => s.currency);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [bad, setBad] = useState(false);
  const nameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const amountRef = useRef<ComponentRef<typeof TextInput>>(null);

  const save = () => {
    const value = parseAmount(amount, currency);
    if (!name.trim()) return nameRef.current?.focus();
    if (value === null) {
      // Return after the name goes on to the amount; only a wrong one is marked.
      setBad(amount !== '');
      return amountRef.current?.focus();
    }
    addPlace(name.trim(), value);
    setName('');
    setAmount('');
    setBad(false);
    nameRef.current?.focus();
  };

  return (
    <View style={styles.add}>
      <DeskAddLine invalid={bad}>
        <DeskAddInput inputRef={nameRef} value={name} onChangeText={setName} onSubmit={save} placeholder={first ? 'A shop or habit to set money aside for' : 'Add a place'} />
        <Text style={styles.meta} aria-hidden>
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
          placeholder="A month"
          width={84}
        />
      </DeskAddLine>
    </View>
  );
}

/** From "New place…" while adding or editing an expense: it gets the place, and the form closes. */
function NewPlace() {
  const currency = useExpenses((s) => s.currency);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [bad, setBad] = useState(false);
  const amountRef = useRef<ComponentRef<typeof TextInput>>(null);
  const value = parseAmount(amount, currency);
  useEffect(() => newPlaceClosed, []);
  const ready = !!name.trim() && value !== null;

  const save = () => {
    if (!name.trim()) return;
    if (value === null) {
      setBad(amount !== '');
      return amountRef.current?.focus();
    }
    router.back();
    addPlace(name.trim(), value, true);
  };

  return (
    <Sheet
      kicker=""
      title="New place"
      onSave={save}
      footer={
        <>
          <DeskButton label="Cancel" onPress={() => router.back()} />
          <DeskButton label="Add place" kind="honey" disabled={!ready} onPress={save} />
        </>
      }
    >
      <View>
        <SideField label="Name">
          <DeskAddLine>
            <DeskAddInput autoFocus value={name} onChangeText={setName} onSubmit={save} placeholder="Shop or habit" />
          </DeskAddLine>
        </SideField>
        <SideField label={`Set aside for a month, in ${symbolOf(currency)}`}>
          <DeskAddLine invalid={bad}>
            <DeskAddInput
              inputRef={amountRef}
              value={amount}
              onChangeText={(t) => {
                setAmount(cleanAmount(t));
                setBad(false);
              }}
              onSubmit={save}
              placeholder="Amount"
            />
          </DeskAddLine>
          {bad && (
            <Text style={[styles.meta, styles.danger]} role="alert">
              {ABOVE_ZERO}
            </Text>
          )}
        </SideField>
      </View>
    </Sheet>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    split: { flexDirection: 'row', height: 4, borderRadius: 2, gap: 1, overflow: 'hidden', backgroundColor: `${colors.ink}1A` },
    splitRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
    meta: { ...deskType.meta, fontVariant: ['tabular-nums'], color: colors.inkSoft },
    danger: { color: colors.danger },
    label: { ...deskType.head, color: colors.inkSoft },

    head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 20, marginBottom: 6 },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 6 },
    dot: { width: 8, height: 8, borderRadius: 4, marginTop: 11 },
    name: { flex: 1, minWidth: 0 },
    amount: { width: 88 },
    left: { width: 104, textAlign: 'right' },
    leftText: { lineHeight: 30 },
    bin: { width: 24 },
    remove: { marginTop: 3 },
    add: { marginTop: 4 },
  }),
);
