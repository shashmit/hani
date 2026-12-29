import { Redirect } from 'expo-router';
import { useMemo } from 'react';

import { BLOCKS } from '@/blocks';
import { BlockPager, DOCK_H } from '@/components/BlockPager';
import { DesktopHome } from '@/components/desktop/DesktopHome';
import { EntriesPanel } from '@/components/EntriesPanel';
import { SidePanelHost } from '@/components/SidePanel';
import { UndoBar } from '@/components/ui/UndoBar';
import { useDayFollow } from '@/lib/dayFollow';
import { useIsDesktop } from '@/lib/useDesktop';
import { orderBlocks, useLayout } from '@/store/layout';
import { usePrefs, usePrefsReady } from '@/store/prefs';

export default function Home() {
  const desktop = useIsDesktop();
  const order = useLayout((s) => s.order);
  const setOrder = useLayout((s) => s.setOrder);
  const blocks = useMemo(() => orderBlocks(BLOCKS, order), [order]);
  const prefsReady = usePrefsReady();
  const onboarded = usePrefs((s) => s.onboarded);

  if (desktop) return <DesktopHome />;
  // First launch on a phone: the tour first (it plays behind the intro animation).
  if (prefsReady && !onboarded) return <Redirect href="/onboarding" />;

  return (
    <>
      <DayFollow />
      <SidePanelHost panels={{ entries: <EntriesPanel /> }} overlay={<UndoBar dock={DOCK_H} />}>
        <BlockPager blocks={blocks} onReorder={setOrder} />
      </SidePanelHost>
    </>
  );
}

/** Keeps "today" right in an app that stays open for days. On its own, so home isn't redrawn with it. */
function DayFollow() {
  useDayFollow();
  return null;
}
