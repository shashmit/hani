import type { TextStyle } from 'react-native';

import { colors, fonts, isDark } from '@/theme';

/**
 * Sizes, type and colours of the desktop window: a quiet tinted sidebar, a hairline, and a
 * flat workspace. Every desktop file takes them from here.
 */

/** Marks an element as a handle for moving the Tauri window (web-only `dataSet` → `data-*`). */
export const DRAG_REGION = { dataSet: { tauriDragRegion: '' } } as object;

// ---- Sizes ----

/** Height of the toolbar. Its centre is level with the macOS window buttons. */
export const TOOLBAR_H = 52;
/** Strip at the top of the sidebar that clears the macOS window buttons. */
export const TOP_CLEAR = TOOLBAR_H;
/** Room for the macOS window buttons when something sits beside them. */
export const LIGHTS_W = 92;
export const SIDEBAR_W = 220;
/** The sidebar folded down to icons. Wide enough to hold the macOS window buttons with room either side. */
export const RAIL_W = 88;
/** Side column, beside the list or over it. */
export const SIDE_W = 300;
/** Workspace width from which the side column fits beside the list. */
export const SIDE_MIN = 900;
/** Margin either side of a page. */
export const PAGE_PAD = 24;
/** Widest the content of a full-page route (settings) runs inside the workspace. */
export const PAGE_MAX = 760;

/** Task, expense and menu-like rows. */
export const ROW_H = 32;
/** Bookmark rows. */
export const ROW2_H = 48;
export const NOTE_ROW_H = 60;
/** Fields, selects, quiet buttons. */
export const CONTROL_H = 28;
/** The add line. */
export const ADD_H = 36;
/** Group heading in a list. */
export const HEAD_H = 28;

/** Corners. */
export const R = { row: 7, control: 7, add: 9, pop: 10, dialog: 14 } as const;
/** Rows run this far past the text on both sides, so a selected row's text stays in line with the page. */
export const BLEED = 8;

// ---- Type: all Inter Tight. Fredoka is only for the "hani" wordmark. ----

export const deskType = {
  /** Toolbar title. */
  title: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22, letterSpacing: -0.4 },
  /** "Today", and the title of what is selected. */
  page: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, letterSpacing: -0.5 },
  /** The one headline figure. */
  figure: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  /** Row titles and fields. */
  row: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 18 },
  /** Amounts, note and bookmark titles. */
  rowStrong: { fontFamily: fonts.semibold, fontSize: 13.5, lineHeight: 18 },
  /** Second lines and columns. */
  meta: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
  /** Group headings and field labels, in sentence case. */
  head: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16 },
  /** Shortcut hints. */
  key: { fontFamily: fonts.medium, fontSize: 11.5, lineHeight: 14 },
} satisfies Record<string, TextStyle>;

// ---- Colour. Read live (at render or inside `themed`), so it follows the theme and light/dark. ----

export const desk = {
  get hover() {
    return `${colors.ink}0D`;
  },
  /** The selected row while its list has the keyboard. Second lines on it use `inkSoft`, never `muted`. */
  get sel() {
    return `${colors.forestInk}${isDark() ? '3D' : '29'}`;
  },
  /** The selected row while the keyboard is elsewhere. */
  get selQuiet() {
    return `${colors.ink}17`;
  },
  get field() {
    return colors.surface;
  },
  get fieldLine() {
    return colors.line;
  },
  get ring() {
    return colors.forestInk;
  },
  /** Soft halo round the field being typed in. */
  get halo() {
    return `0 0 0 3px ${colors.forestInk}40`;
  },
  get pop() {
    return colors.surface;
  },
  popShadow: '0 12px 32px -8px rgba(0,0,0,.28)',
  /** Behind dialogs and forms. */
  dim: 'rgba(0,0,0,.2)',
};

// ---- Keys ----

export const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

const SIGNS: Record<string, string> = IS_MAC
  ? { ctrl: '⌃', alt: '⌥', shift: '⇧', mod: '⌘' }
  : { ctrl: 'Ctrl ', alt: 'Alt ', shift: 'Shift ', mod: 'Ctrl ' };

/** "shift+mod+b" as it is written on this computer: ⇧⌘B. */
export function keyLabel(combo: string) {
  const parts = combo.split('+');
  const key = parts[parts.length - 1];
  const held = parts.slice(0, -1);
  return ['ctrl', 'alt', 'shift', 'mod'].filter((m) => held.includes(m)).map((m) => SIGNS[m]).join('') + key.toUpperCase();
}
