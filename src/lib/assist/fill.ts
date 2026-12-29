import { boughtBefore } from '@/components/money/suggest';
import type { Expense } from '@/store/expenses';

import type { ReadExpense, ReadTask } from './read';

/** What was read, as the fields of each form. What could not be read is left out and stays as it is. */

export const expenseFields = (read: ReadExpense, expenses: Expense[]) => ({
  ...(read.amount !== null && { amount: String(read.amount) }),
  ...(read.title && { title: read.title }),
  ...(read.day && { day: read.day }),
  // Left to the form when this was bought before: it goes by what was chosen then.
  ...(read.category && !boughtBefore(expenses, read.title) && { category: read.category }),
});

export const taskFields = (read: ReadTask) => ({
  title: read.title,
  ...(read.day && { date: read.day }),
  ...(read.priority && { priority: read.priority }),
});
