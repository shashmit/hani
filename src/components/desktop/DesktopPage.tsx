import { Feather } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useDialog } from '@/lib/ask';
import { overlayOpen } from '@/lib/deskMenu';
import { useIsDesktop } from '@/lib/useDesktop';
import { colors, themed } from '@/theme';

import { CONTROL_H, desk, deskType, DRAG_REGION, PAGE_MAX, R, TOOLBAR_H } from './frame';
import { Sidebar } from './Sidebar';

type Hover = { hovered?: boolean };

/**
 * Frame for a full-screen route (settings) on desktop. The window keeps its shape: the
 * same sidebar and the same workspace as home, with the page inside the workspace. Its
 * title strip drags the window, says where you are and leads back; picking anything in the
 * sidebar goes home to it. Escape goes back.
 * On phones it renders the page as it is.
 */
export function DesktopPage({
  title = '',
  note,
  back = 'Back',
  block,
  settings,
  ground = colors.bg,
  maxWidth = PAGE_MAX,
  children,
}: {
  /** Where you are, in the title strip. */
  title?: string;
  /** A quieter line after the title. */
  note?: string;
  /** Where Back leads, e.g. "Notes". */
  back?: string;
  /** The block this page belongs to: it stays lit in the sidebar. */
  block?: string;
  /** This is the settings page: Settings is the lit row instead. */
  settings?: boolean;
  ground?: string;
  /** How wide the page runs before it stops and centres. */
  maxWidth?: number;
  children: React.ReactNode;
}) {
  const desktop = useIsDesktop();
  const pathname = usePathname();

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // Bubble phase: drawers, dialogs, menus and forms catch Escape first (capture) and stop it.
  useEffect(() => {
    if (!desktop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || overlayOpen() || useDialog.getState().dialog) return;
      e.preventDefault();
      if (router.canGoBack()) router.back();
      else router.replace('/');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [desktop, pathname]);

  if (!desktop) return <>{children}</>;

  return (
    <View style={styles.root}>
      <Sidebar settings={settings} block={block} />

      <View style={[styles.work, { backgroundColor: ground }]}>
        <View style={styles.strip} {...DRAG_REGION}>
          <Pressable
            onPress={goBack}
            style={({ hovered }: Hover) => [styles.back, hovered && { backgroundColor: desk.hover }]}
            accessibilityRole="button"
            accessibilityLabel={`${back} (Esc)`}
          >
            <Feather name="chevron-left" size={16} color={colors.inkSoft} />
            <Text style={styles.backText}>{back}</Text>
          </Pressable>
          {title ? (
            <Text style={styles.crumb} numberOfLines={1} pointerEvents="none">
              {title}
              {note ? <Text style={styles.crumbSoft}>{`\u2002\u00a0${note}`}</Text> : null}
            </Text>
          ) : null}
        </View>
        <View style={styles.area}>
          <View style={[styles.column, { maxWidth }]}>{children}</View>
        </View>
      </View>
    </View>
  );
}

const styles = themed((colors) => StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', backgroundColor: colors.ground },
  work: { flex: 1, minWidth: 0 },
  strip: {
    height: TOOLBAR_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 12,
    paddingRight: 20,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  back: { height: CONTROL_H, borderRadius: R.control, flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 4, paddingRight: 9 },
  backText: { ...deskType.rowStrong, fontSize: 13, color: colors.inkSoft },
  crumb: { ...deskType.title, flex: 1, color: colors.ink },
  crumbSoft: { ...deskType.meta, letterSpacing: 0, color: colors.inkSoft },
  area: { flex: 1, alignItems: 'center', paddingHorizontal: 24 },
  column: { flex: 1, width: '100%' },
}));
