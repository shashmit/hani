import { Platform, useWindowDimensions } from 'react-native';

import type { Anchor } from './deskMenu';

/** Narrower than this, even the desktop app falls back to the phone layout. */
export const DESKTOP_MIN_WIDTH = 900;

/** True on the desktop app (and in a wide browser window): side-by-side blocks, modal forms. */
export function useIsDesktop() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= DESKTOP_MIN_WIDTH;
}

/**
 * Right-click handler for web/desktop. Spread onto a Pressable or View; does nothing on phones,
 * where the same action is reached with a long press. `at` is where the pointer is, for `openMenu`.
 */
export function contextMenuProps(onMenu: (at: Anchor) => void): object {
  if (Platform.OS !== 'web') return {};
  return {
    onContextMenu: (e: { preventDefault: () => void; clientX: number; clientY: number }) => {
      e.preventDefault();
      onMenu({ x: e.clientX, y: e.clientY });
    },
  };
}
