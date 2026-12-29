import { Feather } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { removeExpense } from '@/components/money/expenseActions';
import { holdExpense, openExpense } from '@/components/money/phone';
import { wood } from '@/components/money/wood';
import { dayLabel } from '@/lib/format';
import { rowActions } from '@/lib/rowActions';
import { useBigText } from '@/lib/useBigText';
import { contextMenuProps } from '@/lib/useDesktop';
import { CATEGORIES, type Expense, type Place } from '@/store/expenses';
import { fonts, themed, type } from '@/theme';

type Props = {
  e: Expense;
  place?: Place;
  money: (n: number) => string;
};

/**
 * Phone: one expense in a list. Tap opens it, hold asks what to do with it. It doesn't move
 * by itself; a list that wants its rows to come and go softly wraps them.
 */
export const ExpenseRow = memo(function ExpenseRow({ e, place, money }: Props) {
  const cat = CATEGORIES[e.category];
  // With large text the amount goes on a line of its own, so the title keeps the width.
  const stack = useBigText();
  // An expense without a name of its own is called after its place or category: not said twice.
  const where = [place?.name, cat.label].find((w) => w && w !== e.title);
  const amount = <Text style={styles.amount}>{money(e.amount)}</Text>;
  return (
    <Pressable
      onPress={() => openExpense(e)}
      onLongPress={() => holdExpense(e)}
      {...contextMenuProps(() => holdExpense(e))}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={[...new Set([e.title, place?.name, cat.label]), dayLabel(e.createdAt), money(e.amount)].filter(Boolean).join(', ')}
      accessibilityHint="Opens it to change"
      {...rowActions([
        { label: 'Edit', run: () => openExpense(e) },
        { label: 'Delete', run: () => removeExpense(e) },
      ])}
    >
      <View style={styles.icon}>
        <Feather name={cat.icon} size={19} color={cat.color} />
      </View>
      <View style={styles.words}>
        <Text style={styles.title} numberOfLines={stack ? 2 : 1}>
          {e.title}
        </Text>
        {where ? (
          <Text style={styles.meta} numberOfLines={stack ? 2 : 1}>
            {where}
          </Text>
        ) : null}
        {stack && amount}
      </View>
      {!stack && amount}
    </Pressable>
  );
});

const styles = themed((colors) => {
  const w = wood();
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 8 },
    pressed: { opacity: 0.55 },
    icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cream },
    words: { flex: 1, minWidth: 0 },
    title: { ...type.item, color: w.ink },
    meta: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 18, color: w.soft, marginTop: 1 },
    amount: { ...type.numeric, fontFamily: fonts.bold, fontSize: 17, lineHeight: 22, letterSpacing: 0, color: w.ink },
  });
});
