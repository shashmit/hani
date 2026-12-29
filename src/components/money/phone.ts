import { useCallback } from 'react';

import { ask } from '@/lib/ask';
import { formatFigure, formatMoney, type Currency } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { openPage } from '@/lib/openPage';
import { useExpenses, type Expense } from '@/store/expenses';

import { removeExpense } from './expenseActions';

/** What a row of money does on the phone, on Money's home and in All entries alike. */

/** Tap: the form with everything about it. */
export const openExpense = (e: Expense) => openPage({ pathname: '/add-expense', params: { id: e.id } });

/** Hold. */
export function holdExpense(e: Expense) {
  haptics.hold();
  ask(e.title, formatMoney(e.amount, useExpenses.getState().currency), [
    { text: 'Edit', onPress: () => openExpense(e) },
    { text: 'Delete', style: 'destructive', onPress: () => removeExpense(e) },
    { text: 'Cancel', style: 'cancel' },
  ]);
}

/** Amounts anywhere on the phone's Money: decimals only where there are any. */
export function useMoney() {
  const currency = useExpenses((s) => s.currency);
  return useCallback((n: number) => formatFigure(n, currency), [currency]);
}

/** For a <FitNumber> that ends on `value`: without ".00" if that is whole, on the way there too. */
export const figureFor = (value: number, currency: Currency) => {
  const whole = Math.round(value * 100) % 100 === 0;
  return (n: number) => (whole ? formatFigure(Math.round(n), currency) : formatMoney(n, currency));
};
