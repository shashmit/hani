import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { useTasks } from '@/store/tasks';
import { dateKey } from './format';

/**
 * The phone keeps the app in memory for days, so "today" has to move on by itself.
 */

/**
 * The day to show once today is `today`, when it was `was` the last time the app looked:
 * whoever was on today goes along to the new one, a day picked on purpose stays.
 */
export const followDay = (selected: string, was: string, today: string) => (selected === was ? today : selected);

/** The day a new task goes on: the one on screen, or today if that has passed. */
export const dayForNew = (selected: string, today = dateKey()) => (selected < today ? today : selected);

/**
 * Outside the components, because the whole tree is made anew when the phone goes light or
 * dark, which may well happen over the same night as the date.
 */
const useDay = create<{ today: string }>()(() => ({ today: dateKey() }));

function look() {
  const { today: was } = useDay.getState();
  const today = dateKey();
  if (today === was) return;
  const { selectedDate, setSelectedDate } = useTasks.getState();
  const next = followDay(selectedDate, was, today);
  useDay.setState({ today });
  if (next !== selectedDate) setSelectedDate(next);
}

/** Today's day key, redrawn when the date changes. Phone only; the desktop has `useToday`. */
export const usePhoneToday = () => useDay((s) => s.today);

/** Mount once, on the phone's home: looks at the date at midnight and whenever the app comes to the front. */
export function useDayFollow() {
  const today = usePhoneToday();
  useEffect(() => {
    look();
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    const timer = setTimeout(look, midnight - now.getTime() + 500);
    // A sleeping phone misses the timer.
    const sub = AppState.addEventListener('change', (state) => state === 'active' && look());
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [today]);
}
