import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { useDialog } from '@/lib/ask';
import { useBlockActive } from '@/lib/blockSpace';
import { overlayOpen, useDeskMenu, type Anchor } from '@/lib/deskMenu';
import { justTouched } from '@/lib/undo';
import { setListed, useDesk, useDeskSignal, type BlockKey } from '@/store/desk';

import { BLEED, desk, R, ROW_H } from './frame';

/** What `row(id)` hands to <DeskRow>. */
export type DeskRowBase = {
  domId: string;
  selected: boolean;
  /** The list has the keyboard. */
  focused: boolean;
  onSelect: () => void;
  onOpen?: () => void;
  onMenu?: (at: Anchor) => void;
};

const domIdOf = (block: BlockKey, id: string) => `desk-${block}-${id}`;
const inAction = (target: EventTarget | null) => !!(target as HTMLElement | null)?.closest?.('[data-row-action]');

/**
 * Selection and keys for one list. The list is a single Tab stop: ↑ ↓ Home End move, Return
 * opens, Space does the row's main thing, ← → fold, ⌫ deletes, Escape lets go.
 *
 * Spread `listProps` on a plain View around the rows (inside the scroll view) and give each
 * <DeskRow> its `row(id)`. `ids` are the rows in the order they are shown.
 */
export function useDeskList(o: {
  block: BlockKey;
  ids: string[];
  label: string;
  /** More than one for a grid: then ← → step sideways. */
  columns?: number;
  onOpen?: (id: string) => void;
  onSpace?: (id: string) => void;
  /** The row after it is selected once it is gone. */
  onDelete?: (id: string) => void;
  onFold?: (id: string, open: boolean) => void;
  onMenu?: (id: string, at: Anchor) => void;
  /** Scroll to a row that is not mounted. */
  onReveal?: (id: string) => void;
}): { listProps: object; row: (id: string) => DeskRowBase; focused: boolean; focus: () => void } {
  const { block, ids, columns = 1 } = o;
  const selected = useDesk((s) => s.selected[block] ?? null);
  const select = useDesk((s) => s.select);
  const [focused, setFocused] = useState(false);
  const box = useRef<HTMLElement | null>(null);
  const at = selected ? ids.indexOf(selected) : -1;

  const focus = () => box.current?.focus({ preventScroll: true });
  const show = (id: string) => {
    const el = document.getElementById(domIdOf(block, id));
    if (el) el.scrollIntoView({ block: 'nearest' });
    else o.onReveal?.(id);
  };
  const move = (to: number) => {
    const id = ids[Math.max(0, Math.min(ids.length - 1, to))];
    if (id === undefined) return;
    select(block, id);
    show(id);
  };

  useDeskSignal('list', block, (id) => {
    focus();
    if (id === 'first' && ids.length) move(0);
    else if (selected && at >= 0) show(selected);
  });
  // After the block has had its turn to change filters, bring the row into view.
  const [goal, setGoal] = useState<{ id: string } | null>(null);
  useDeskSignal('reveal', block, (id) => id && setGoal({ id }), true);
  const arrive = useEffectEvent((id: string) => {
    show(id);
    focus();
  });
  useEffect(() => {
    if (!goal) return;
    const frame = requestAnimationFrame(() => arrive(goal.id));
    return () => cancelAnimationFrame(frame);
  }, [goal]);

  // The selected row went away because of something you did to it (not a filter): its
  // neighbour is selected, so ⌫ ⌫ ⌫ works its way down a list.
  const key = ids.join('\n');
  const was = useRef(ids);
  const asked = useRef<string | null>(null);
  const settle = useEffectEvent(() => {
    const before = was.current;
    was.current = ids;
    if (!selected || ids.includes(selected) || !before.includes(selected)) return;
    if (asked.current !== selected && !justTouched(selected)) return;
    asked.current = null;
    const left = new Set(ids);
    const i = before.indexOf(selected);
    const next = before.slice(i + 1).find((id) => left.has(id)) ?? before.slice(0, i).reverse().find((id) => left.has(id));
    select(block, next ?? null);
    if (next) show(next);
  });
  useEffect(() => {
    setListed(block, key ? key.split('\n') : []);
    settle();
  }, [block, key]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.defaultPrevented || e.nativeEvent.isComposing || inAction(e.target)) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key;
    let done = true;
    if (mod && !e.altKey && !e.shiftKey && k === 'ArrowUp') move(0);
    else if (mod && !e.altKey && !e.shiftKey && k === 'ArrowDown') move(ids.length - 1);
    else if ((k === 'F10' && e.shiftKey) || k === 'ContextMenu') {
      const r = selected && document.getElementById(domIdOf(block, selected))?.getBoundingClientRect();
      if (r && at >= 0) o.onMenu?.(selected, { x: r.left + 24, y: r.bottom });
    } else if (e.altKey || e.shiftKey || (mod && k !== 'Backspace')) done = false;
    // Nothing selected yet: the first arrow lands on an end of the list.
    else if (k === 'ArrowDown') move(at < 0 ? 0 : at + columns < ids.length ? at + columns : columns > 1 ? at : ids.length - 1);
    else if (k === 'ArrowUp') move(at < 0 ? ids.length - 1 : at - columns >= 0 ? at - columns : columns > 1 ? at : 0);
    else if (k === 'Home') move(0);
    else if (k === 'End') move(ids.length - 1);
    else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      if (columns > 1) move(at < 0 ? 0 : at + (k === 'ArrowRight' ? 1 : -1));
      else if (at >= 0 && o.onFold) o.onFold(ids[at], k === 'ArrowRight');
      else done = false;
    } else if (at < 0) done = false;
    else if (k === 'Enter') o.onOpen?.(ids[at]);
    else if (k === ' ') o.onSpace?.(ids[at]);
    else if ((k === 'Backspace' || k === 'Delete') && o.onDelete) {
      // Holding the key down must not empty the list.
      if (!e.repeat) {
        asked.current = ids[at];
        o.onDelete(ids[at]);
      }
    } else if (k === 'Escape' && block !== 'notes') select(block, null);
    else done = false;
    // Space must not scroll the page even with nothing selected.
    if (done || k === ' ') {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  // Escape lets go wherever the keyboard is, not only in the list: after a switch of block
  // nothing has the focus yet. Fields, menus and dialogs keep their own Escape.
  const lets = useBlockActive() && block !== 'notes';
  useEffect(() => {
    if (!lets) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || overlayOpen() || useDialog.getState().dialog) return;
      if ((e.target as HTMLElement).closest?.('input, textarea')) return;
      if (useDesk.getState().selected[block]) select(block, null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lets, block, select]);

  const listProps = {
    ref: box,
    role: 'listbox',
    tabIndex: 0,
    'aria-label': o.label,
    'aria-activedescendant': at >= 0 && selected ? domIdOf(block, selected) : undefined,
    onKeyDown,
    onFocus: () => setFocused(true),
    onBlur: (e: React.FocusEvent) => {
      // A menu opened from a row borrows the keyboard and gives it back.
      if (box.current?.contains(e.relatedTarget as Node | null) || useDeskMenu.getState().menu) return;
      setFocused(false);
    },
    // A click on the space around the rows lets go of the selection.
    onMouseDown: (e: React.MouseEvent) => {
      if (block !== 'notes' && !(e.target as HTMLElement).closest('[role="option"], [role="button"], input, textarea')) select(block, null);
    },
  };

  const row = (id: string): DeskRowBase => ({
    domId: domIdOf(block, id),
    selected: id === selected,
    focused,
    onSelect: () => select(block, id),
    onOpen: o.onOpen && (() => o.onOpen!(id)),
    onMenu: o.onMenu && ((p) => o.onMenu!(id, p)),
  });

  return { listProps, row, focused, focus };
}

/**
 * One row. Pressing it selects, a double click opens, a right click selects and opens its
 * menu. Buttons inside carry `dataSet={{ rowAction: '' }}` (and `tabIndex={-1}`): they do
 * their own thing and leave the selection and the keyboard where they are.
 */
export function DeskRow({
  domId,
  selected,
  focused,
  onSelect,
  onOpen,
  onMenu,
  height = ROW_H,
  indent = 0,
  label,
  style,
  children,
}: DeskRowBase & {
  /** 0 lets the content decide (cards). */
  height?: number;
  indent?: number;
  label: string;
  style?: ViewStyle;
  children: (s: { hovered: boolean; selected: boolean }) => ReactNode;
}) {
  const [hovered, setHovered] = useState(false);
  const mouse = {
    onMouseEnter: () => setHovered(true),
    onMouseLeave: () => setHovered(false),
    onMouseDown: (e: React.MouseEvent) => {
      if (inAction(e.target)) return e.preventDefault();
      if (e.button === 0) onSelect();
    },
    onClick: (e: React.MouseEvent) => {
      if (e.detail === 2 && !inAction(e.target)) onOpen?.();
    },
    onContextMenu: (e: React.MouseEvent) => {
      if (!onMenu) return;
      e.preventDefault();
      onSelect();
      onMenu({ x: e.clientX, y: e.clientY });
    },
  } as object;
  return (
    <View
      id={domId}
      role="option"
      aria-selected={selected}
      aria-label={label}
      {...mouse}
      style={[
        styles.row,
        height > 0 && { height },
        indent > 0 && { paddingLeft: BLEED + indent },
        hovered && !selected && { backgroundColor: desk.hover },
        selected && { backgroundColor: focused ? desk.sel : desk.selQuiet },
        style,
      ]}
    >
      {children({ hovered, selected })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: -BLEED,
    paddingHorizontal: BLEED,
    borderRadius: R.row,
  },
});
