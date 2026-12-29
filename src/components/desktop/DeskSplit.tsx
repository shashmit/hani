import { createContext, useContext, useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useDialog } from '@/lib/ask';
import { useBlockActive } from '@/lib/blockSpace';
import { overlayOpen } from '@/lib/deskMenu';
import { useDesk, useDeskSignal, type BlockKey } from '@/store/desk';
import { useLayout } from '@/store/layout';
import { colors, themed } from '@/theme';

import { Fade } from './Fade';
import { desk, RAIL_W, SIDE_MIN, SIDE_W, SIDEBAR_W } from './frame';

/** The block a pane belongs to. Set by the home page around each block. */
export const DeskBlock = createContext<BlockKey>('money');

const workspace = (window: number, rail: boolean) => window - (rail ? RAIL_W : SIDEBAR_W);

/** Width of the window right of the sidebar. */
export function useWorkspaceWidth() {
  const { width } = useWindowDimensions();
  return workspace(width, useLayout((s) => s.railOnly));
}

/** The side column has room beside the list right now. */
export const sideFits = () => workspace(window.innerWidth, useLayout.getState().railOnly) >= SIDE_MIN;

/** Show the side column, whichever way it fits (Space, "Show details"). */
export const showSide = () => useDesk.getState().setSide(sideFits() ? { sideOpen: true } : { sideOver: true });

/** ⌥⌘I and the toolbar button: the side column, or the note list in Notes. */
export function toggleSide(block: string) {
  const s = useDesk.getState();
  if (block === 'notes') s.setSide({ noteListOpen: !s.noteListOpen });
  else if (sideFits()) s.setSide({ sideOpen: !s.sideOpen });
  else s.setSide({ sideOver: !s.sideOver });
}

/**
 * A list with a side column. In a wide window the column sits beside the list; in a narrow
 * one it slides over it, and Escape or a press on the list's background puts it away. The
 * `edit` signal opens it. The column scrolls and pads its content (259 wide inside); the
 * list side is bare, so its own scroll bar can sit on the edge.
 */
export function DeskSplit({ children, side }: { children: ReactNode; side: ReactNode }) {
  const block = useContext(DeskBlock);
  const active = useBlockActive();
  const wide = useWorkspaceWidth() >= SIDE_MIN;
  const { sideOpen, sideOver, setSide } = useDesk();
  const over = !wide && sideOver && active;
  const panel = useRef<ComponentRef<typeof View>>(null);

  useDeskSignal('edit', block, showSide, true);

  // Widening the window puts the column back beside the list.
  useEffect(() => {
    if (wide) setSide({ sideOver: false });
  }, [wide, setSide]);

  // Before the list's own Escape (which lets go of the selection), but after a field's.
  useEffect(() => {
    if (!over) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || overlayOpen() || useDialog.getState().dialog) return;
      if ((e.target as HTMLElement).closest?.('input, textarea')) return;
      e.preventDefault();
      e.stopPropagation();
      const inside = (panel.current as unknown as HTMLElement | null)?.contains(document.activeElement);
      setSide({ sideOver: false });
      if (inside) useDesk.getState().signal('list', block);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [over, setSide, block]);

  const background = {
    onMouseDown: (e: React.MouseEvent) => {
      if (over && !(e.target as HTMLElement).closest('[role="option"], [role="button"], input, textarea')) setSide({ sideOver: false });
    },
  } as object;

  const column = (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {side}
    </ScrollView>
  );
  return (
    <View style={styles.root}>
      <View style={styles.main} {...background}>
        {children}
      </View>
      {wide && sideOpen && <View style={styles.side}>{column}</View>}
      {over && (
        <Fade kind="slide" out={140} style={[styles.side, styles.over]}>
          <View ref={panel} style={styles.scroll}>
            {column}
          </View>
        </Fade>
      )}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    root: { flex: 1, flexDirection: 'row', overflow: 'hidden' },
    main: { flex: 1, minWidth: 0 },
    side: { width: SIDE_W, borderLeftWidth: 1, borderLeftColor: colors.line, backgroundColor: colors.ground },
    over: { position: 'absolute', top: 0, right: 0, bottom: 0, zIndex: 10, boxShadow: desk.popShadow },
    scroll: { flex: 1 },
    content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 },
  }),
);
