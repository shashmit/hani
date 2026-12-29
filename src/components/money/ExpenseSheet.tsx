import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';

import { FilledFrom } from '@/components/assist/AssistParts';
import { CaptureButtons } from '@/components/assist/CaptureButtons';
import { CaptureFooter, CaptureStage, onStage } from '@/components/assist/CaptureStage';
import { toneOf } from '@/components/ui/Canopy';
import { PillButton } from '@/components/ui/PillButton';
import { GoneSheet, Sheet, usePlaceholder, useSheetInput } from '@/components/ui/Sheet';
import { expenseFields, taskFields } from '@/lib/assist/fill';
import { entryJob } from '@/lib/assist/jobs';
import { useAssist, type By } from '@/lib/assist/useAssist';
import { usePhoneToday } from '@/lib/dayFollow';
import { fillDraft, useDraft } from '@/lib/drafts';
import { addDays, dateKey, dayTitle, formatMoney, isSameMonth, keyToDate, monthName } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { undoable } from '@/lib/undo';
import { useSettledFocus } from '@/lib/useSettledFocus';
import { CATEGORIES, placeFill, spentByPlace, useExpenses, type CategoryId, type Expense } from '@/store/expenses';
import { colors, fonts, themed } from '@/theme';

import { ChipRow, type ChipItem } from './ChipRow';
import { homeDays } from './days';
import { CATEGORY_IDS, cleanAmount, editExpense, newPlace, onDay, parseAmount, removeExpense, symbolOf } from './expenseActions';
import { expensePatch, nameFor } from './expensePatch';
import { SpentDayPicker } from './SpentDayPicker';
import { earlierTitles, guessCategory } from './suggest';

/** Phone: a new expense, or (with `id`) everything about one that is there. */
export function ExpenseSheet({ id, heard, by }: { id?: string; /** It comes filled in from this, said in the task form. */ heard?: string; /** Opens with the camera or the microphone. */ by?: By }) {
  const e = useExpenses((s) => (id ? s.expenses.find((x) => x.id === id) : undefined));
  // Deleted from in here: the form stays as it was while the sheet slides away.
  const [opened] = useState(e);
  const [leaving, setLeaving] = useState(false);
  if (id && !e && !(leaving && opened)) return <GoneSheet what="expense" />;
  return <Form e={e ?? opened} heard={heard} by={by} onLeave={() => setLeaving(true)} />;
}

type Fields = {
  amount: string;
  title: string;
  /** null: nobody has chosen, so it goes along with the title and the place. */
  category: CategoryId | null;
  placeId: string | undefined;
  day: string;
};

/**
 * Amount, category and day come first and show above the number keys; what it was and where
 * are optional. Adding takes the amount and one tap.
 */
function Form({ e, heard, by, onLeave }: { e?: Expense; heard?: string; by?: By; onLeave: () => void }) {
  const { addExpense, currency, places, expenses } = useExpenses();
  const placeholder = usePlaceholder();
  const input = useSheetInput();
  const today = usePhoneToday();
  const amountRef = useSettledFocus(!e && !by && !heard);
  const [calendar, setCalendar] = useState(false);

  const start: Fields = e
    ? { amount: String(e.amount), title: e.title, category: e.category, placeId: e.placeId, day: dateKey(new Date(e.createdAt)) }
    : { amount: '', title: '', category: null, placeId: undefined, day: today };
  const draft = useDraft<Fields>(e ? `expense:${e.id}` : 'expense:new', start);
  const { amount, title, day } = draft.values;

  const [before, setBefore] = useState<Fields | null>(null);
  const assist = useAssist({
    job: entryJob,
    filled: heard,
    by,
    onLeave: () => router.back(),
    onRead: (read, note) => {
      if (read.kind === 'task') {
        // Something to do, not money spent: that is the other form.
        fillDraft('task:new', taskFields(read));
        return router.replace({ pathname: '/add-task', params: { heard: note } });
      }
      setBefore(draft.values);
      draft.set(expenseFields(read, expenses));
    },
  });

  // A place may have gone since it was picked.
  const place = places.find((p) => p.id === draft.values.placeId);
  const category = draft.values.category ?? guessCategory(expenses, title, place?.id);
  const value = parseAmount(amount, currency);
  const money = (n: number) => formatMoney(n, currency);
  const earlier = useMemo(() => (e ? [] : earlierTitles(expenses, places, title)), [e, expenses, places, title]);

  // What the place has left in the month of that day, without this expense.
  const left = useMemo(() => {
    if (!place) return 0;
    const others = e ? expenses.filter((x) => x.id !== e.id) : expenses;
    return place.amount - (spentByPlace(others, keyToDate(day))[place.id] ?? 0);
  }, [place, e, expenses, day]);
  const after = left - (value ?? 0);
  const at = keyToDate(day).getTime();
  const month = isSameMonth(at) ? '' : ` in ${monthName(at)}`;

  const save = () => {
    if (value === null) {
      haptics.reject();
      amountRef.current?.focus();
      return;
    }
    if (e) {
      const patch = expensePatch(e, draft.touched, { amount: value, title, category, place, day }, places);
      if (Object.keys(patch).length) editExpense(e, patch);
    } else {
      const name = nameFor(title, category, place);
      const add = () =>
        addExpense({
          amount: value,
          title: name,
          category,
          placeId: place?.id,
          createdAt: day === dateKey() ? undefined : onDay(day, Date.now()),
        });
      // Home lists only the latest. One for a day further back would seem lost, so it is said where it went.
      const shown = homeDays([{ id: '', title: name, amount: value, category, createdAt: onDay(day, Date.now()) }, ...expenses]);
      const older = !shown.some((d) => d.key === day);
      undoable(`Added ${name} to ${dayTitle(day)}`, add, { toast: older });
    }
    haptics.confirm();
    draft.done();
    router.back();
  };

  const remove = () => {
    if (!e) return;
    onLeave();
    removeExpense(e);
    draft.done();
    router.back();
  };

  const pick = (patch: Partial<Fields>) => {
    haptics.tick();
    draft.set(patch);
  };

  const yesterday = addDays(today, -1);
  const otherDay = day !== today && day !== yesterday;
  const days: ChipItem[] = [
    ...[today, yesterday].map((d) => ({ key: d, label: dayTitle(d), onPress: () => pick({ day: d }) })),
    {
      key: 'other',
      label: otherDay ? longDay(day) : 'Choose date',
      onPress: () => {
        haptics.tick();
        Keyboard.dismiss();
        setCalendar(true);
      },
    },
  ];

  if (!e && onStage(assist)) {
    return (
      <Sheet
        kicker="Money"
        title="New expense"
        // Started from Money's home, it goes back there; from the form, to the form.
        footer={<CaptureFooter assist={assist} onCancel={by ? () => router.back() : assist.reset} />}
      >
        <CaptureStage assist={assist} />
      </Sheet>
    );
  }

  return (
    <Sheet
      kicker="Money"
      title={e ? 'Expense' : 'New expense'}
      draft={{ restored: draft.restored, clear: () => (draft.clear(), assist.reset()) }}
      footer={
        e ? (
          <View style={styles.footer}>
            <PillButton label="Delete" variant="danger" icon="trash-2" onPress={remove} style={styles.half} />
            <PillButton label="Save" icon="check" disabled={value === null} onPress={save} style={styles.half} />
          </View>
        ) : (
          <PillButton label="Add expense" icon="check" disabled={value === null} onPress={save} />
        )
      }
    >
      {!e && <FilledFrom assist={assist} onUndo={before ? () => draft.set(before) : undefined} />}

      <View style={styles.amountCard}>
      <View style={styles.amountRow}>
        <Text style={styles.currency} maxFontSizeMultiplier={1.3} accessibilityElementsHidden importantForAccessibility="no">
          {symbolOf(currency)}
        </Text>
        <TextInput
          ref={amountRef}
          value={amount}
          onChangeText={(t) => draft.set({ amount: cleanAmount(t) })}
          placeholder="0.00"
          placeholderTextColor="rgba(255,244,223,0.6)"
          selectionColor={colors.honey}
          keyboardType="decimal-pad"
          maxLength={14}
          maxFontSizeMultiplier={1.3}
          accessibilityLabel="Amount"
          // A long amount gets smaller rather than running out of its field.
          style={[styles.amount, amount.length > 9 && styles.amountLong]}
        />
      </View>
        {!e && !amount && <CaptureButtons can={assist.can} onPhoto={() => assist.photo()} onLibrary={() => assist.photo(true)} onVoice={assist.voice} />}
      </View>

      <ChipRow
        label="Category"
        selected={category}
        items={CATEGORY_IDS.map((c) => ({ key: c, label: CATEGORIES[c].label, color: CATEGORIES[c].color, onPress: () => pick({ category: c }) }))}
      />

      <ChipRow label="Day" selected={otherDay ? 'other' : day} items={days} />

      <View style={styles.what}>
        <TextInput
          value={title}
          onChangeText={(t) => draft.set({ title: t })}
          placeholder="What was it?"
          placeholderTextColor={placeholder}
          style={input}
          returnKeyType="done"
          onSubmitEditing={save}
          accessibilityLabel="What was it? Optional"
        />
        {earlier.length > 0 && (
          <ChipRow
            label="Same as before"
            items={earlier.map((x) => ({
              key: x.id,
              label: x.title,
              again: true,
              onPress: () => pick({ title: x.title, category: x.category, placeId: places.some((p) => p.id === x.placeId) ? x.placeId : undefined }),
            }))}
          />
        )}
      </View>

      <View style={styles.what}>
        <ChipRow
          label="Place"
          selected={place?.id ?? 'none'}
          items={[
            ...(places.length ? [{ key: 'none', label: 'No place', onPress: () => pick({ placeId: undefined }) }] : []),
            ...places.map((p) => ({ key: p.id, label: p.name, color: placeFill(p), onPress: () => pick({ placeId: p.id }) })),
            { key: 'new', label: '+ New place', action: true, onPress: () => newPlace((made) => draft.set({ placeId: made })) },
          ]}
        />
        {place && (
          <Text style={styles.left} accessibilityLiveRegion="polite">
            {left < 0 ? `${money(-left)} over` : `${money(left)} left`} at {place.name}
            {month}
            {value !== null && (
              <Text style={[styles.after, after < 0 && styles.over]}>
                {', '}
                {after < 0 ? `${money(-after)} over` : money(after)} after this
              </Text>
            )}
          </Text>
        )}
      </View>

      {calendar && <SpentDayPicker day={day} onPick={(d) => draft.set({ day: d })} onClose={() => setCalendar(false)} />}
    </Sheet>
  );
}

/** "Thu, Dec 3", and the year if it is another one. */
const longDay = (day: string) =>
  keyToDate(day).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(day.slice(0, 4) === dateKey().slice(0, 4) ? {} : { year: 'numeric' }),
  });

const styles = themed((colors) =>
  StyleSheet.create({
    amountRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
    amountCard: {
      gap: 6,
      padding: 12,
      paddingTop: 6,
      borderRadius: 32,
      borderCurve: 'continuous',
      backgroundColor: colors.forest,
    },
    currency: { fontFamily: fonts.bold, fontSize: 30, letterSpacing: -0.6, color: toneOf('money').soft },
    amount: {
      // A browser won't let a field shrink below its default width otherwise.
      minWidth: 0,
      flex: 1,
      minHeight: 62,
      paddingVertical: 4,
      fontFamily: fonts.display,
      fontSize: 52,
      color: colors.cream,
    },
    amountLong: { fontSize: 32 },
    what: { gap: 12 },
    left: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.inkSoft, paddingHorizontal: 4 },
    after: { fontFamily: fonts.semibold, color: colors.ink },
    over: { color: colors.danger },
    footer: { flexDirection: 'row', gap: 10 },
    half: { flex: 1 },
  }),
);
