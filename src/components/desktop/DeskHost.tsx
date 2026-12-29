import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { usePathname } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { flushNote } from '@/components/notes/NoteEditor';
import { useDialog } from '@/lib/ask';
import { overlayOpen, useDeskMenu } from '@/lib/deskMenu';
import { hideToast, useToast } from '@/lib/undo';
import { useIsDesktop } from '@/lib/useDesktop';
import { settleField, useDesk } from '@/store/desk';
import { useLayout } from '@/store/layout';
import { colors, isDark, themed } from '@/theme';

import { carryFromToast, commands, FORM, openBlock, setDeskPath, type Command } from './commands';
import { DeskButton } from './controls';
import { desk, deskType, IS_MAC, R, RAIL_W, SIDEBAR_W } from './frame';
import { Fade } from './Fade';
import { MenuHost } from './MenuHost';
import { Palette } from './Palette';

/**
 * What plain styles can't say. All of it hangs off the `desk` class on <html>, so a phone
 * or a narrow browser window never sees it.
 */
const CSS = `
html.desk body { -webkit-user-select: none; user-select: none; }
html.desk input, html.desk textarea { -webkit-user-select: text; user-select: text; cursor: text; }
html.desk :where(#root) * { cursor: default; }
html.desk #root input, html.desk #root textarea { cursor: text; }
html.desk #root a[href], html.desk #root a[href] * { cursor: pointer; }
html.desk [tabindex]:focus { outline: none; }
html.desk [role="button"]:focus-visible, html.desk [role="tab"]:focus-visible, html.desk [role="radio"]:focus-visible,
html.desk [role="checkbox"]:focus-visible, html.desk [role="switch"]:focus-visible, html.desk button:focus-visible, html.desk a:focus-visible {
  outline: 2px solid var(--hani-ring); outline-offset: 1px;
}
html.desk [data-desk-sheet] input:not([data-bare]):focus, html.desk [data-desk-sheet] textarea:not([data-bare]):focus {
  border-color: var(--hani-ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--hani-ring) 25%, transparent);
}
html.desk ::selection { background: var(--hani-mark); color: var(--hani-mark-ink); }
html.desk [role="option"] { scroll-margin: 32px 0 56px; }
@keyframes hani-slide { from { opacity: 0; transform: translateX(12px); } }
@keyframes hani-rise { from { opacity: 0; transform: translateY(8px); } }
@keyframes hani-fade { from { opacity: 0; } }
html.desk [data-desk-fade="slide"] { animation: hani-slide 140ms ease-out; }
html.desk [data-desk-fade="rise"] { animation: hani-rise 160ms ease-out; }
html.desk [data-desk-fade="fade"] { animation: hani-fade 90ms ease-out; }
@media (prefers-reduced-motion: reduce) { html.desk [data-desk-fade] { animation: none; } }
`;

/** The key a combo names: what is printed on it, or where it sits if that isn't a Latin key (or ⌥ changed it). */
function keyOf(e: KeyboardEvent) {
  const k = e.key.toLowerCase();
  if (!e.altKey && /^[a-z0-9,\\]$/.test(k)) return k;
  const m = /^(?:Key|Digit)(\w)$/.exec(e.code);
  return m ? m[1].toLowerCase() : e.code === 'Backslash' ? '\\' : e.code === 'Comma' ? ',' : k;
}

function matches(combo: string, e: KeyboardEvent, key: string) {
  const parts = combo.split('+');
  const has = (m: string) => parts.includes(m);
  const mod = IS_MAC ? e.metaKey === has('mod') && e.ctrlKey === has('ctrl') : e.ctrlKey === (has('mod') || has('ctrl')) && !e.metaKey;
  return mod && e.altKey === has('alt') && e.shiftKey === has('shift') && parts[parts.length - 1] === key;
}

/**
 * The part of the desktop app that is there on every page: shortcuts, menus, the command
 * box and the undo message. Mounted once beside <DialogHost />; nothing on phones.
 */
export function DeskHost() {
  return useIsDesktop() ? <Host /> : null;
}

function Host() {
  const pathname = usePathname();
  const palette = useDeskMenu((s) => s.palette);

  useEffect(() => {
    // A message is about the page it came up on.
    if (pathname === '/settings' || FORM.test(pathname)) hideToast();
    setDeskPath(pathname);
  }, [pathname]);
  useEffect(() => useDesk.subscribe((s, was) => s.block !== was.block && was.block !== null && hideToast()), []);
  useSaveOnLeave();

  useEffect(() => {
    const root = document.documentElement;
    const css = document.createElement('style');
    css.textContent = CSS;
    document.head.appendChild(css);
    root.classList.add('desk');
    // The tree is rebuilt when the theme changes, so these are set again with it.
    root.style.setProperty('--hani-ring', desk.ring);
    root.style.setProperty('--hani-mark', colors.forest);
    root.style.setProperty('--hani-mark-ink', colors.cream);
    root.style.colorScheme = isDark() ? 'dark' : 'light';
    return () => {
      css.remove();
      root.classList.remove('desk');
      for (const name of ['--hani-ring', '--hani-mark', '--hani-mark-ink']) root.style.removeProperty(name);
      root.style.removeProperty('color-scheme');
      useDeskMenu.setState({ menu: null, popover: null, palette: false });
    };
  }, []);

  const onKey = useEffectEvent((e: KeyboardEvent, field: boolean) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (!(IS_MAC ? e.metaKey : e.ctrlKey)) return;
    if (overlayOpen() || useDialog.getState().dialog || FORM.test(pathname)) return;
    const key = keyOf(e);
    const hit: Command | undefined = commands().find((c) => c.keys?.some((k) => matches(k, e, key)));
    // ⌘Z in a text field is the field's own.
    if (!hit || (field && hit.inFields === false)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat || hit.id === 'undo' || hit.id === 'redo') {
      if (!hit.when || hit.when()) hit.run();
    }
  });
  useEffect(() => {
    // React Native Web's text fields keep their key presses to themselves, so those are
    // heard on the way down. Everything else is heard last, after the page had its turn.
    const inField = (e: KeyboardEvent) => !!(e.target as HTMLElement | null)?.closest?.('input, textarea');
    const down = (e: KeyboardEvent) => inField(e) && onKey(e, true);
    const up = (e: KeyboardEvent) => !inField(e) && onKey(e, false);
    window.addEventListener('keydown', down, true);
    window.addEventListener('keydown', up);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keydown', up);
    };
  }, []);

  // In the Mac app, right-click opens hani's own menus only (no "Reload / Inspect").
  useEffect(() => {
    if (!isTauri()) return;
    const onMenu = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el?.closest('input, textarea')) e.preventDefault();
    };
    document.addEventListener('contextmenu', onMenu);
    return () => document.removeEventListener('contextmenu', onMenu);
  }, []);

  return (
    <>
      <ToastHost />
      {palette && <Palette />}
      <MenuHost />
    </>
  );
}

/** Saves what is still being typed: the open note, and the side column's field. */
function saveTyping() {
  settleField();
  flushNote();
}

/**
 * Typing is saved a moment after it stops, or when you leave the field. Closing the window
 * must not get in before that. ⌘Q and ⌘W are heard as keys too, because quitting may not
 * leave the page time for anything else.
 */
function useSaveOnLeave() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((IS_MAC ? e.metaKey : e.ctrlKey) && /^[qw]$/i.test(e.key)) saveTyping();
    };
    const onHide = () => document.visibilityState === 'hidden' && flushNote();
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pagehide', saveTyping);
    window.addEventListener('beforeunload', saveTyping);
    document.addEventListener('visibilitychange', onHide);
    let live = true;
    let off: (() => void) | undefined;
    if (isTauri()) {
      void getCurrentWindow()
        .onCloseRequested(async () => {
          try {
            saveTyping();
          } catch {
            // Closing goes on whatever happens here.
          }
          // Room for the save to reach the disk.
          await new Promise((done) => setTimeout(done, 200));
        })
        .then((stop) => (live ? (off = stop) : stop()), () => {});
    }
    return () => {
      live = false;
      off?.();
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pagehide', saveTyping);
      window.removeEventListener('beforeunload', saveTyping);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);
}

const STAY_MS = 6000;

/** "Deleted Groceries  Undo", at the bottom of the workspace. Waits while the pointer is on it. */
function ToastHost() {
  const toast = useToast((s) => s.toast);
  const rail = useLayout((s) => s.railOnly);
  // Notes has its tools along the bottom.
  const path = usePathname();
  const block = useDesk((s) => s.block);
  const tools = path === '/' && (block ?? openBlock()) === 'notes';
  const [held, setHeld] = useState(false);
  const n = toast?.n;
  useEffect(() => {
    if (n === undefined || held) return;
    const t = setTimeout(hideToast, STAY_MS);
    return () => clearTimeout(t);
  }, [n, held]);

  const hold = { onMouseEnter: () => setHeld(true), onMouseLeave: () => setHeld(false) } as object;
  return (
    <View style={[styles.toastHost, { left: rail ? RAIL_W : SIDEBAR_W }, tools && styles.toastHigh]} pointerEvents="box-none" role="status" aria-live="polite">
      {toast && (
        <Fade key={toast.n} kind="rise" out={160}>
          <View style={[styles.toast, toast.step !== undefined && styles.toastUndo]} {...hold}>
            <Text style={styles.toastText} numberOfLines={1}>
              {toast.text}
            </Text>
            {toast.step !== undefined && (
              <DeskButton
                label={toast.button === 'redo' ? 'Redo' : 'Undo'}
                onPress={() => {
                  setHeld(false);
                  carryFromToast(toast.step!, toast.button !== 'redo');
                }}
              />
            )}
          </View>
        </Fade>
      )}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    toastHost: { position: 'absolute', right: 0, bottom: 20, alignItems: 'center', zIndex: 800 },
    toastHigh: { bottom: 48 },
    toast: {
      minHeight: 40,
      maxWidth: 460,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      borderRadius: R.pop,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: desk.pop,
      boxShadow: desk.popShadow,
    },
    toastUndo: { paddingRight: 6 },
    toastText: { ...deskType.row, color: colors.ink, flexShrink: 1 },
  }),
);
