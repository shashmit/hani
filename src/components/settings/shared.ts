import { Platform } from 'react-native';

import type { IconName } from '@/components/ui/BottomDrawer';
import { ask } from '@/lib/ask';
import { haptics } from '@/lib/haptics';
import { stopSync } from '@/sync';
import { colors } from '@/theme';

/** What the phone's settings screen and the desktop's have in common. */

const success = haptics.confirm;

export const DEVICE = Platform.OS === 'web' ? 'computer' : 'phone';

export type SectionKey = 'general' | 'sync' | 'money' | 'tasks' | 'bookmarks' | 'notes';

export const SECTIONS: { key: SectionKey; title: string; icon: IconName; color: string }[] = [
  { key: 'general', title: 'General', icon: 'sliders', get color() { return colors.forest; } },
  { key: 'sync', title: 'Sync', icon: 'refresh-cw', color: '#3F9A8C' },
  { key: 'money', title: 'Money', icon: 'credit-card', color: '#E08A32' },
  { key: 'tasks', title: 'Tasks', icon: 'check-circle', color: '#5E9A4E' },
  { key: 'bookmarks', title: 'Bookmarks', icon: 'bookmark', color: '#3F7C9E' },
  { key: 'notes', title: 'Notes', icon: 'edit-3', color: '#E9A52C' },
];

/** "just now", "5 min ago", "3 h ago", or the date. */
export function ago(ts: number | null) {
  if (!ts) return 'never';
  const min = Math.floor((Date.now() - ts) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 60 * 24) return `${Math.floor(min / 60)} h ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const SYNC_WORD = { off: 'Off', idle: 'Up to date', syncing: 'Syncing', waiting: 'Offline', problem: 'Stopped' } as const;

const turnOffSync = (erase: boolean) => {
  stopSync(erase)
    .then(success)
    .catch((e) => ask("Couldn't erase the synced copy", e instanceof Error ? e.message : 'Try again in a moment.', [{ text: 'OK', style: 'cancel' }]));
};
/** Asks how much to turn off, then does it. */
export const askTurnOffSync = () =>
  ask('Turn off sync?', `Everything stays on this ${DEVICE}. Your other devices keep syncing with each other.`, [
    { text: `Turn off on this ${DEVICE}`, style: 'destructive', onPress: () => turnOffSync(false) },
    {
      text: 'Turn off and erase the synced copy',
      style: 'destructive',
      onPress: () =>
        ask('Erase the synced copy?', `The sealed copy on the server is deleted and sync stops on every device. What is on each device stays there.`, [
          { text: 'Erase and turn off', style: 'destructive', onPress: () => turnOffSync(true) },
          { text: 'Cancel', style: 'cancel' },
        ]),
    },
    { text: 'Cancel', style: 'cancel' },
  ]);
