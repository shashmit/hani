import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, Keyboard } from 'react-native';

import { useBlockActive } from './blockSpace';

export type BlockSearch = {
  /** As typed. */
  query: string;
  setQuery: (text: string) => void;
  /** Trimmed and in lower case, to compare with. Empty: nothing to look for yet. */
  q: string;
  /** The field is showing. The block's band makes way for it. */
  open: boolean;
  show: () => void;
  /** Empties the field and puts it away. Android's back button does this too. */
  close: () => void;
};

/** A block's search: give it to <BlockHeader search={...}>, which draws the magnifier and the field. */
export function useBlockSearch(): BlockSearch {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const active = useBlockActive();
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => {
    Keyboard.dismiss();
    setQuery('');
    setOpen(false);
  }, []);

  // Only while this block is the screen you look at: a sheet over it has the button first.
  useFocusEffect(
    useCallback(() => {
      if (!open || !active) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        close();
        return true;
      });
      return () => sub.remove();
    }, [open, active, close]),
  );

  return { query, setQuery, q: query.trim().toLowerCase(), open, show, close };
}
