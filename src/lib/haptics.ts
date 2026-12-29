import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * Every buzz in the app, named by what happened. Android plays its own haptic constants,
 * which follow the phone's touch feedback setting. The newer ones throw on an older
 * Android, so each says from which version it may be used, and what to play before that.
 */

const { AndroidHaptics, ImpactFeedbackStyle, NotificationFeedbackType } = Haptics;
const SDK = Platform.OS === 'android' ? Number(Platform.Version) : 0;
/** Android 11 and Android 14. */
const R = 30;
const U = 34;

type Play = () => Promise<void>;
const native = (type: Haptics.AndroidHaptics): Play => () => Haptics.performAndroidHapticsAsync(type);
const select: Play = () => Haptics.selectionAsync();
const impact = (style: Haptics.ImpactFeedbackStyle): Play => () => Haptics.impactAsync(style);
const notify = (type: Haptics.NotificationFeedbackType): Play => () => Haptics.notificationAsync(type);

/** `android` from version `since` on, `older` on an Android before that, `other` everywhere else. */
function buzz(android: Haptics.AndroidHaptics, since: number, older: Play, other: Play = older) {
  const play = Platform.OS !== 'android' ? other : SDK >= since ? native(android) : older;
  return () => {
    // Feedback only: a phone that can't do it carries on without.
    play().catch(() => {});
  };
}

const long = native(AndroidHaptics.Long_Press);
const toggleOn = buzz(AndroidHaptics.Toggle_On, U, select, notify(NotificationFeedbackType.Success));
const toggleOff = buzz(AndroidHaptics.Toggle_Off, U, select);

export const haptics = {
  /** Moved to another tab, day, chip or step. */
  tick: buzz(AndroidHaptics.Segment_Tick, U, select),
  /** The same many times in a row, under a gliding finger. */
  scrub: buzz(AndroidHaptics.Segment_Frequent_Tick, U, select),
  /** Pressed a button. */
  tap: buzz(AndroidHaptics.Virtual_Key, 0, select, impact(ImpactFeedbackStyle.Light)),
  /** Ticked (true) or unticked. */
  toggle: (on: boolean) => (on ? toggleOn() : toggleOff()),
  /** Saved, or all done. */
  confirm: buzz(AndroidHaptics.Confirm, R, long, notify(NotificationFeedbackType.Success)),
  /** Could not be done. */
  reject: buzz(AndroidHaptics.Reject, R, long, notify(NotificationFeedbackType.Error)),
  /** A hold opened a menu. */
  hold: buzz(AndroidHaptics.Long_Press, 0, long, impact(ImpactFeedbackStyle.Medium)),
  /** Picked something up to drag it. */
  lift: buzz(AndroidHaptics.Drag_Start, U, long, impact(ImpactFeedbackStyle.Medium)),
  /** Dragged far enough: letting go now does it. */
  commit: buzz(AndroidHaptics.Gesture_End, R, long, impact(ImpactFeedbackStyle.Light)),
};
