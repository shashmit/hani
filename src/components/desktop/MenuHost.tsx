import { Feather } from '@expo/vector-icons';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useDialog } from '@/lib/ask';
import { useDeskMenu, type Anchor, type MenuEntry, type MenuItem } from '@/lib/deskMenu';
import { colors, themed } from '@/theme';

import { Fade } from './Fade';
import { desk, deskType, R } from './frame';

const ITEM_H = 26;
const PAD = 5;
/** Room kept between a menu and the window's edge. */
const EDGE = 8;
/** Resting this long on a row opens (or shuts) its submenu, so the pointer can cut a corner. */
const REST_MS = 160;

const isItem = (e: MenuEntry | undefined): e is MenuItem => !!e && typeof e === 'object' && 'label' in e;
const canPick = (e: MenuEntry | undefined): e is MenuItem => isItem(e) && !e.disabled;

/** Where a box of this size goes: below a control or at the pointer, turned round at the edges. */
function place(at: Anchor, w: number, h: number, beside = false) {
  const { innerWidth: W, innerHeight: H } = window;
  const aw = at.w ?? 0;
  const ah = at.h ?? 0;
  let x = beside ? at.x + aw - 3 : at.x;
  let y = beside ? at.y - PAD : at.y + ah + (ah ? 4 : 0);
  if (x + w > W - EDGE) x = beside ? at.x - w + 3 : aw ? at.x + aw - w : at.x - w;
  if (y + h > H - EDGE) y = beside ? H - EDGE - h : at.y - h - (ah ? 4 : 0);
  return { left: Math.max(EDGE, Math.min(x, W - EDGE - w)), top: Math.max(EDGE, Math.min(y, H - EDGE - h)) };
}

/** Gives the keyboard back to whatever had it. */
function useReturnFocus() {
  const [from] = useState(() => document.activeElement as HTMLElement | null);
  return () => from?.isConnected && from.focus({ preventScroll: true });
}

/** Draws the open menu and popover. Mounted once, in <DeskHost />. */
export function MenuHost() {
  const { menu, popover } = useDeskMenu();
  return (
    <>
      {popover && <PopoverBox key={popover.n} {...popover} />}
      {menu && <MenuBox key={menu.n} {...menu} />}
    </>
  );
}

/** Catches the press that puts a menu away, so it does nothing else. */
function Backdrop({ onClose }: { onClose: () => void }) {
  const press = {
    onMouseDown: (e: React.MouseEvent) => {
      e.preventDefault();
      onClose();
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  } as object;
  return <View style={StyleSheet.absoluteFill} {...press} />;
}

function MenuBox({ at, items, minWidth }: { at: Anchor; items: MenuEntry[]; minWidth?: number }) {
  const [active, setActive] = useState(-1);
  /** The row whose submenu is out, where that row is, and the row picked in it. */
  const [sub, setSub] = useState<{ row: number; at: Anchor; active: number } | null>(null);
  const root = useRef<ComponentRef<typeof View>>(null);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  const giveBack = useReturnFocus();

  useEffect(() => {
    (root.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
    const shut = () => useDeskMenu.setState({ menu: null });
    window.addEventListener('blur', shut);
    window.addEventListener('resize', shut);
    return () => {
      clearTimeout(rest.current);
      window.removeEventListener('blur', shut);
      window.removeEventListener('resize', shut);
    };
  }, []);

  const close = () => {
    useDeskMenu.setState({ menu: null });
    giveBack();
  };
  const subItems = sub ? (items[sub.row] as MenuItem).submenu! : [];

  const openSub = (row: number, first: boolean) => {
    const item = items[row];
    if (!canPick(item) || !item.submenu) return setSub(null);
    const el = document.getElementById(`menu-0-${row}`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    setSub({ row, at: { x: r.left, y: r.top, w: r.width, h: r.height }, active: first ? item.submenu.findIndex(canPick) : -1 });
  };
  const pick = (item: MenuEntry | undefined, row: number, level: 0 | 1) => {
    if (!canPick(item)) return;
    if (item.submenu && level === 0) return openSub(row, true);
    close();
    item.onPress?.();
  };

  const step = (list: MenuEntry[], from: number, by: 1 | -1) => {
    for (let n = 1; n <= list.length; n++) {
      const start = from < 0 && by < 0 ? 0 : from;
      const i = (start + by * n + list.length * 2) % list.length;
      if (canPick(list[i])) return i;
    }
    return from;
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    // The menu has the keyboard; nothing behind it may answer.
    e.stopImmediatePropagation();
    if (e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    clearTimeout(rest.current);
    const inSub = sub !== null && sub.active >= 0;
    const list = inSub ? subItems : items;
    const now = inSub ? sub.active : active;
    const go = (i: number) => {
      if (inSub) return setSub({ ...sub, active: i });
      setActive(i);
      setSub(null);
    };
    const k = e.key;
    if (k === 'Escape' || k === 'Tab') close();
    else if (k === 'ArrowDown') go(step(list, now, 1));
    else if (k === 'ArrowUp') go(step(list, now, -1));
    else if (k === 'Home') go(step(list, -1, 1));
    else if (k === 'End') go(step(list, 0, -1));
    else if (k === 'ArrowRight' && !inSub) openSub(active, true);
    else if (k === 'ArrowLeft' && inSub) setSub(null);
    else if (k === 'Enter' || k === ' ') pick(list[now], now, inSub ? 1 : 0);
    else if (k.length === 1) {
      // A letter goes to the next row that starts with it.
      const at = [...list.keys()].map((i) => (now + 1 + i) % list.length);
      const hit = at.find((i) => {
        const item = list[i];
        return canPick(item) && item.label.toLowerCase().startsWith(k.toLowerCase());
      });
      if (hit !== undefined) go(hit);
    }
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listen, true);
    return () => window.removeEventListener('keydown', listen, true);
  }, []);

  const hover = (i: number) => {
    if (i === active && (sub === null || sub.row === i)) {
      // Settled on it already; still open its submenu if it has one and it is shut.
      if (sub || !(items[i] as MenuItem).submenu) return;
    }
    setActive(i);
    clearTimeout(rest.current);
    rest.current = setTimeout(() => openSub(i, false), REST_MS);
  };
  const id = sub && sub.active >= 0 ? `menu-1-${sub.active}` : active >= 0 ? `menu-0-${active}` : undefined;

  return (
    <View style={[StyleSheet.absoluteFill, styles.host]}>
      <Backdrop onClose={close} />
      <View ref={root} role="menu" tabIndex={-1} {...({ 'aria-activedescendant': id } as object)}>
        <Panel
          at={at}
          items={items}
          level={0}
          minWidth={minWidth}
          active={active}
          held={sub?.row}
          onHover={hover}
          onPick={(i) => pick(items[i], i, 0)}
        />
        {sub && (
          <Panel
            key={sub.row}
            at={sub.at}
            items={subItems}
            level={1}
            active={sub.active}
            onHover={(i) => {
              clearTimeout(rest.current);
              setActive(sub.row);
              setSub({ ...sub, active: i });
            }}
            onPick={(i) => pick(subItems[i], i, 1)}
          />
        )}
      </View>
    </View>
  );
}

function Panel({
  at,
  items,
  level,
  minWidth = 0,
  active,
  held,
  onHover,
  onPick,
}: {
  at: Anchor;
  items: MenuEntry[];
  level: 0 | 1;
  minWidth?: number;
  active: number;
  /** Its submenu is out: it stays lit while the pointer is over there. */
  held?: number;
  onHover: (i: number) => void;
  onPick: (i: number) => void;
}) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current as unknown as HTMLElement;
    setPos(place(at, el.offsetWidth, el.offsetHeight, level === 1));
  }, [at, level]);
  useEffect(() => {
    if (active >= 0) document.getElementById(`menu-${level}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, level]);

  const ticks = items.some((e) => isItem(e) && e.checked !== undefined);

  return (
    <Fade style={[styles.box, pos ?? styles.unplaced]}>
      <View ref={box} style={[styles.panel, { minWidth: Math.max(180, minWidth), maxHeight: Math.round(window.innerHeight * 0.6) }]}>
        <ScrollView contentContainerStyle={styles.rows} showsVerticalScrollIndicator={false}>
          {items.map((e, i) => {
            if (e === 'separator') return <View key={i} style={styles.line} role="separator" />;
            if (!isItem(e)) {
              return (
                <Text key={i} style={styles.heading} numberOfLines={1}>
                  {e.heading}
                </Text>
              );
            }
            const on = (i === active || i === held) && !e.disabled;
            const ink = e.danger ? colors.danger : colors.ink;
            const mouse = {
              onMouseMove: () => !e.disabled && onHover(i),
              onMouseDown: (ev: React.MouseEvent) => ev.preventDefault(),
              onClick: () => onPick(i),
              onContextMenu: (ev: React.MouseEvent) => ev.preventDefault(),
            } as object;
            return (
              <View
                key={i}
                id={`menu-${level}-${i}`}
                role={(e.checked === undefined ? 'menuitem' : 'menuitemcheckbox') as 'menuitem'}
                aria-label={e.label}
                aria-checked={e.checked}
                aria-disabled={e.disabled}
                {...(e.submenu ? { 'aria-haspopup': 'menu' } : null)}
                {...mouse}
                style={[styles.item, on && { backgroundColor: e.danger ? colors.dangerSoft : desk.sel }, e.disabled && styles.off]}
              >
                {ticks && (
                  <View style={styles.tick}>{e.checked ? <Feather name="check" size={13} color={colors.forestInk} /> : null}</View>
                )}
                {e.indent ? <View style={{ width: e.indent * 14 }} /> : null}
                {e.dot ? <View style={[styles.dot, { backgroundColor: e.dot }]} /> : null}
                {e.icon ? <Feather name={e.icon} size={14} color={e.danger ? colors.danger : colors.inkSoft} /> : null}
                <Text style={[styles.label, { color: ink }]} numberOfLines={1}>
                  {e.label}
                </Text>
                {e.meta ? <Text style={styles.meta}>{e.meta}</Text> : null}
                {e.keys ? <Text style={styles.keys}>{e.keys}</Text> : null}
                {e.submenu ? <Feather name="chevron-right" size={13} color={colors.inkSoft} /> : null}
              </View>
            );
          })}
        </ScrollView>
      </View>
    </Fade>
  );
}

const FOCUSABLE = 'input, textarea, [tabindex="0"]';

/** Keeps Tab going round inside a box. */
export function cycleTab(e: KeyboardEvent, box: HTMLElement | null) {
  const stops = [...(box?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
  if (!box || stops.length === 0) return e.preventDefault();
  const first = stops[0];
  const last = stops[stops.length - 1];
  const now = document.activeElement;
  if (e.shiftKey ? now === first || !box.contains(now) || now === box : now === last || !box.contains(now)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
}

function PopoverBox({ at, render, width }: { at: Anchor; render: (close: () => void) => React.ReactNode; width: number }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const giveBack = useReturnFocus();
  const fit = () => {
    const el = box.current as unknown as HTMLElement | null;
    if (el) setPos(place(at, el.offsetWidth, el.offsetHeight));
  };
  const close = () => {
    useDeskMenu.setState({ popover: null });
    giveBack();
  };
  const first = useEffectEvent(fit);
  useLayoutEffect(() => {
    first();
    const el = box.current as unknown as HTMLElement | null;
    // Unless something inside took the keyboard already (an autofocused field).
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
  }, []);

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (useDeskMenu.getState().menu || useDialog.getState().dialog) return;
    if (e.key === 'Tab') cycleTab(e, box.current as unknown as HTMLElement);
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close();
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listen, true);
    return () => window.removeEventListener('keydown', listen, true);
  }, []);

  return (
    <View style={[StyleSheet.absoluteFill, styles.host]}>
      <Backdrop onClose={close} />
      <Fade style={[styles.box, pos ?? styles.unplaced]}>
        <View ref={box} role="dialog" tabIndex={-1} onLayout={fit} style={[styles.panel, styles.popover, { width }]}>
          {render(close)}
        </View>
      </Fade>
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    host: { zIndex: 900 },
    box: { position: 'absolute' },
    unplaced: { left: 0, top: 0, visibility: 'hidden' } as object,
    panel: {
      maxWidth: 320,
      borderRadius: R.pop,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: desk.pop,
      boxShadow: desk.popShadow,
      overflow: 'hidden',
    },
    popover: { maxWidth: undefined, padding: 12 },
    rows: { padding: PAD },
    item: { height: ITEM_H, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 7, borderRadius: 6 },
    off: { opacity: 0.4 },
    tick: { width: 14, alignItems: 'center' },
    dot: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 1 },
    label: { ...deskType.row, fontSize: 13, flex: 1 },
    meta: { ...deskType.meta, color: colors.inkSoft, marginLeft: 12 },
    keys: { ...deskType.key, color: colors.inkSoft, marginLeft: 12 },
    line: { height: 1, backgroundColor: colors.line, marginVertical: 4, marginHorizontal: 7 },
    heading: { ...deskType.head, color: colors.inkSoft, paddingHorizontal: 7, paddingTop: 6, paddingBottom: 3 },
  }),
);
