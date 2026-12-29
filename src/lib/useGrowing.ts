import { useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

const STEP = 150;
const NEAR = 600;

/**
 * Shows a long desktop list a stretch at a time: more rows are drawn as the end comes near.
 * `reset` names what is listed; a new one starts from the top again.
 */
export function useGrowing(total: number, reset: string) {
  const [state, setState] = useState({ reset, limit: STEP });
  const limit = state.reset === reset ? state.limit : STEP;
  const grow = (to: number) => to > limit && setState({ reset, limit: to });
  return {
    limit,
    /** Draw at least up to this row. */
    reach: (index: number) => grow(index + STEP),
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      if (limit < total && contentSize.height - contentOffset.y - layoutMeasurement.height < NEAR) grow(limit + STEP);
    },
  };
}
