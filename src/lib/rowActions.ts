import type { AccessibilityActionEvent } from 'react-native';

/**
 * What a row's hold menu and swipes do, for screen readers too: spread it onto the row.
 *   <Pressable {...rowActions([{ label: 'Edit', run: edit }, { label: 'Delete', run: remove }])}>
 */
export function rowActions(actions: { label: string; run: () => void }[]) {
  return {
    accessibilityActions: actions.map(({ label }) => ({ name: label, label })),
    onAccessibilityAction: (e: AccessibilityActionEvent) => actions.find((a) => a.label === e.nativeEvent.actionName)?.run(),
  };
}
