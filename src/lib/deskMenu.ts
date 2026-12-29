import type { Feather } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { create } from 'zustand';

/**
 * Desktop menus and popovers, opened at the pointer or under a control and drawn by
 * <MenuHost />. Nothing here touches the screen, so shared code may import it anywhere.
 */

type FeatherName = ComponentProps<typeof Feather>['name'];

/** A point (the pointer) or, with a size, a control. Window px. */
export type Anchor = { x: number; y: number; w?: number; h?: number };

export type MenuItem = {
  label: string;
  onPress?: () => void;
  icon?: FeatherName;
  /** A colour dot (a place, a collection). */
  dot?: string;
  /** Quiet text at the right end. */
  meta?: string;
  /** Shortcut as shown, e.g. "⌫". */
  keys?: string;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** One level only. */
  submenu?: MenuEntry[];
  /** Steps in from the left, for a tree of folders. */
  indent?: number;
};
export type MenuEntry = MenuItem | 'separator' | { heading: string };

type Open = { n: number; at: Anchor };
type MenuState = {
  menu: (Open & { items: MenuEntry[]; minWidth?: number }) | null;
  popover: (Open & { render: (close: () => void) => ReactNode; width: number }) | null;
  palette: boolean;
};

export const useDeskMenu = create<MenuState>()(() => ({ menu: null, popover: null, palette: false }));

let count = 0;

export function openMenu(at: Anchor, items: MenuEntry[], opts?: { minWidth?: number }): void {
  if (items.length === 0) return;
  useDeskMenu.setState({ menu: { n: ++count, at, items, minWidth: opts?.minWidth } });
}

export function openPopover(at: Anchor, render: (close: () => void) => ReactNode, width: number): void {
  useDeskMenu.setState({ popover: { n: ++count, at, render, width } });
}

export const openPalette = () => useDeskMenu.setState({ palette: true, menu: null, popover: null });
export const closePalette = () => useDeskMenu.setState({ palette: false });

/** A menu, popover or the command box is up: shortcuts and Escape belong to it. */
export function overlayOpen() {
  const s = useDeskMenu.getState();
  return !!s.menu || !!s.popover || s.palette;
}

/** Where a control is on screen, so a menu can open below it. */
export function anchorOf(node: unknown): Anchor {
  const el = node as { getBoundingClientRect?: () => DOMRect } | null;
  const r = el?.getBoundingClientRect?.();
  return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : { x: 0, y: 0 };
}
