import { useEffect, useState } from 'react';

import { dateKey } from './format';

/** Today's day key, kept right in a window that stays open past midnight. */
export function useToday() {
  const [today, setToday] = useState(() => dateKey());
  useEffect(() => {
    const check = () => setToday(dateKey());
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    const timer = setTimeout(check, midnight - now.getTime() + 500);
    // A sleeping computer can miss the timer.
    window.addEventListener('focus', check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', check);
    };
  }, [today]);
  return today;
}
