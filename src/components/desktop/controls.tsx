import { Feather } from '@expo/vector-icons';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Squirrel } from '@/components/mascot/Squirrel';
import { anchorOf, openMenu, type Anchor, type MenuEntry } from '@/lib/deskMenu';
import { useDesk, type BlockKey } from '@/store/desk';
import { colors, themed } from '@/theme';

import { ADD_H, CONTROL_H, desk, deskType, R } from './frame';

/** The desktop's small working parts. All 28 high unless they say otherwise. */

type FeatherName = ComponentProps<typeof Feather>['name'];
type Hover = { hovered?: boolean; pressed?: boolean };
type KeyEvent = { key: string; shiftKey: boolean; metaKey: boolean; ctrlKey: boolean; preventDefault: () => void; nativeEvent: { isComposing?: boolean } };

/** A tooltip. (React Native Web drops `title`, so it goes straight on the element.) */
export const tip = (text: string) => (node: unknown) => {
  if (node) (node as HTMLElement).title = text;
};

// ---- Buttons ----

export function DeskButton({
  label,
  icon,
  keys,
  kind = 'quiet',
  onPress,
  disabled,
}: {
  label: string;
  icon?: FeatherName;
  keys?: string;
  /** honey: the one main action of a window or form. */
  kind?: 'honey' | 'quiet' | 'danger';
  /** Gets where the button is, for a menu below it. */
  onPress: (at: Anchor) => void;
  disabled?: boolean;
}) {
  const ink = kind === 'honey' ? colors.onHoney : kind === 'danger' ? colors.danger : colors.ink;
  const node = useRef<ComponentRef<typeof View>>(null);
  return (
    <Pressable
      ref={node}
      onPress={() => onPress(anchorOf(node.current))}
      disabled={disabled}
      style={({ hovered }: Hover) => [
        styles.button,
        kind === 'honey' && styles.honey,
        kind === 'danger' && styles.danger,
        hovered && !disabled && (kind === 'honey' ? styles.honeyHover : kind === 'danger' ? styles.dangerHover : styles.quietHover),
        disabled && styles.disabled,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {icon && <Feather name={icon} size={14} color={ink} />}
      <Text style={[styles.buttonText, { color: ink }]} numberOfLines={1}>
        {label}
      </Text>
      {keys ? <Text style={[styles.keys, { color: ink }]}>{keys}</Text> : null}
    </Pressable>
  );
}

export function DeskIconButton({
  icon,
  label,
  keys,
  on,
  onPress,
  size = 28,
  rowAction,
  disabled,
}: {
  icon: FeatherName;
  label: string;
  keys?: string;
  /** Pressed in: what it shows is showing. */
  on?: boolean;
  onPress: (at: Anchor) => void;
  size?: 24 | 28;
  /** Inside a <DeskRow>: it leaves the selection and the keyboard alone. */
  rowAction?: boolean;
  disabled?: boolean;
}) {
  const node = useRef<ComponentRef<typeof View>>(null);
  const text = keys ? `${label} (${keys})` : label;
  useEffect(() => tip(text)(node.current), [text]);
  return (
    <Pressable
      ref={node}
      onPress={() => onPress(anchorOf(node.current))}
      disabled={disabled}
      style={({ hovered }: Hover) => [
        styles.icon,
        { width: size, height: size },
        on && styles.iconOn,
        hovered && !on && !disabled && { backgroundColor: desk.hover },
        disabled && styles.disabled,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-pressed={on}
      {...(rowAction ? ({ tabIndex: -1, dataSet: { rowAction: '' } } as object) : null)}
    >
      <Feather name={icon} size={size === 24 ? 14 : 16} color={on ? colors.ink : colors.inkSoft} />
    </Pressable>
  );
}

// ---- Fields ----

/** Box round a field: a hairline, and a soft ring while it is being typed in. */
export const fieldBox = (focused: boolean, invalid?: boolean) => ({
  backgroundColor: desk.field,
  borderWidth: 1,
  borderColor: invalid ? colors.danger : focused ? desk.ring : desk.fieldLine,
  boxShadow: focused ? (invalid ? `0 0 0 3px ${colors.danger}40` : desk.halo) : undefined,
});

/**
 * An editable value in the side column. It keeps a draft while you type and hands it over
 * on Return or when you leave the field, once, and only if it changed. Escape puts the old
 * value back. Return and Escape give the keyboard back to the list, or to whoever `onDone`
 * says. With `check`, a value that can't be used stays in the field with the reason under it.
 */
export function DeskInput({
  value,
  onCommit,
  label,
  placeholder,
  multiline,
  lines = 1,
  autoFocus,
  numeric,
  big,
  invalid,
  check,
  onDone,
  block,
}: {
  value: string;
  onCommit: (v: string) => void;
  label: string;
  placeholder?: string;
  /** Paragraphs: Return starts a new line, and leaving the field (or ⌘Return) saves. */
  multiline?: boolean;
  /** Wraps, growing up to this many lines. With `multiline`, also the height it starts at. */
  lines?: number;
  autoFocus?: boolean;
  /** Digits, a dot and a comma only. */
  numeric?: boolean;
  /** In the figure size. */
  big?: boolean;
  invalid?: boolean;
  /** What is wrong with a value, if anything. */
  check?: (v: string) => string | undefined;
  /** Instead of going to the list. */
  onDone?: () => void;
  /** Which block's list gets the keyboard back. */
  block: BlockKey;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  /** The same draft, readable at once by a blur in the same tick. */
  const pending = useRef<string | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const text = draft ?? value;
  const wraps = !!multiline || lines > 1;
  const line = big ? deskType.figure.lineHeight : deskType.row.lineHeight;

  const put = (v: string | null) => {
    pending.current = v;
    setDraft(v);
    setWrong(null);
  };
  /** False if the value can't be used: then it stays as typed. */
  const commit = () => {
    const v = pending.current;
    const problem = v !== null && v !== value && check?.(v);
    if (problem) {
      setWrong(problem);
      return false;
    }
    put(null);
    if (v !== null && v !== value) onCommit(v);
    return true;
  };
  const back = () => (onDone ? onDone() : useDesk.getState().signal('list', block));

  // Taken off screen mid-edit (another item was picked): what was typed is still saved.
  const leave = useEffectEvent(() => {
    const v = pending.current;
    pending.current = null;
    if (v !== null && v !== value && !check?.(v)) onCommit(v);
  });
  useLayoutEffect(() => () => leave(), []);

  // A text area does not grow on its own on the web.
  useLayoutEffect(() => {
    const el = input.current as unknown as HTMLTextAreaElement | null;
    if (!wraps || !el) return;
    el.style.height = 'auto';
    const most = multiline ? Infinity : lines * line;
    el.style.height = `${Math.min(most, Math.max(multiline ? lines * line : line, el.scrollHeight))}px`;
  }, [text, wraps, multiline, lines, line]);

  const onKey = (e: KeyEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      put(null);
      back();
    } else if (e.key === 'Enter' && (!multiline || e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (commit()) back();
    }
  };

  const bad = invalid || !!wrong;
  const field = (
    <View style={[styles.field, wraps && styles.fieldWraps, big && styles.fieldBig, fieldBox(focused, bad)]}>
      <TextInput
        ref={input}
        value={text}
        onChangeText={(t) => put(numeric ? t.replace(/[^0-9.,]/g, '') : multiline ? t : t.replace(/\s*\n\s*/g, ' '))}
        onKeyPress={(e) => onKey(e as unknown as KeyEvent)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        multiline={wraps}
        {...(wraps ? { rows: 1 } : null)}
        autoFocus={autoFocus}
        selectTextOnFocus={numeric}
        inputMode={numeric ? 'decimal' : undefined}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[styles.input, big && styles.inputBig]}
        accessibilityLabel={label}
        aria-invalid={bad}
        {...({ dataSet: { bare: '', deskInput: '', ...(draft !== null && { deskDraft: '' }) } } as object)}
      />
    </View>
  );
  if (!check) return field;
  return (
    <View>
      {field}
      {wrong && (
        <Text style={styles.wrong} role="alert">
          {wrong}
        </Text>
      )}
    </View>
  );
}

/** The frame of an add line: 36 high, with the ring of whichever part is being typed in. */
export function DeskAddLine({ children, invalid }: { children: ReactNode; invalid?: boolean }) {
  const [focused, setFocused] = useState(false);
  // Only a text field lights the line up; its selects show their own focus.
  const watch = {
    onFocus: (e: React.FocusEvent) => setFocused((e.target as HTMLElement).matches('input, textarea')),
    onBlur: () => setFocused(false),
  } as object;
  return (
    <View style={[styles.addLine, fieldBox(focused, invalid)]} {...watch}>
      {children}
    </View>
  );
}

/** A bare text field for inside <DeskAddLine>. Return submits and the cursor stays. */
export function DeskAddInput({
  value,
  onChangeText,
  onSubmit,
  onEscape,
  placeholder,
  inputRef,
  width,
  autoFocus,
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmit: () => void;
  onEscape?: () => void;
  placeholder: string;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  /** Fixed; without it the field takes the room there is. */
  width?: number;
  autoFocus?: boolean;
}) {
  return (
    <TextInput
      ref={inputRef}
      autoFocus={autoFocus}
      value={value}
      onChangeText={onChangeText}
      onKeyPress={(e) => {
        const k = e as unknown as KeyEvent;
        if (k.nativeEvent.isComposing) return;
        if (k.key === 'Enter') {
          k.preventDefault();
          onSubmit();
        } else if (k.key === 'Escape' && onEscape) {
          k.preventDefault();
          onEscape();
        }
      }}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      style={[styles.input, width ? { flex: 0, width } : styles.grow]}
      accessibilityLabel={placeholder}
      {...({ dataSet: { bare: '' } } as object)}
    />
  );
}

// ---- Choosing ----

/** A control that opens a menu: a place, a category, a sort order. */
export function DeskSelect({
  label,
  value,
  dot,
  icon,
  items,
  onOpen,
  onClear,
  width,
  plain,
}: {
  /** What is chosen here. Shown while nothing is. */
  label: string;
  value?: string;
  dot?: string;
  icon?: FeatherName;
  items?: () => MenuEntry[];
  /** Opens something else than a menu (a month). */
  onOpen?: (at: Anchor) => void;
  /** With a value, an × takes the arrow's place. */
  onClear?: () => void;
  width?: number;
  /** No box: for toolbars and inside an add line. */
  plain?: boolean;
}) {
  const node = useRef<ComponentRef<typeof View>>(null);
  const clears = !!onClear && !!value;
  const open = () => {
    const at = anchorOf(node.current);
    if (onOpen) onOpen(at);
    else if (items) openMenu(at, items(), { minWidth: at.w });
  };
  return (
    <View style={[styles.select, width ? { width } : null, !plain && fieldBox(false)]}>
      <Pressable
        ref={node}
        onPress={open}
        {...({
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            open();
          },
        } as object)}
        style={({ hovered }: Hover) => [styles.selectFace, clears && styles.selectClears, hovered && { backgroundColor: desk.hover }]}
        accessibilityRole="button"
        aria-haspopup={onOpen ? 'dialog' : 'menu'}
        accessibilityLabel={value ? `${label}: ${value}` : label}
      >
        {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
        {icon ? <Feather name={icon} size={14} color={colors.inkSoft} /> : null}
        <Text style={[styles.selectText, width ? styles.grow : null, !value && { color: colors.inkSoft }]} numberOfLines={1}>
          {value ?? label}
        </Text>
        {!clears && <Feather name="chevron-down" size={13} color={colors.muted} />}
      </Pressable>
      {clears && (
        <Pressable
          onPress={onClear}
          style={({ hovered }: Hover) => [styles.clear, hovered && { backgroundColor: desk.hover }]}
          accessibilityRole="button"
          accessibilityLabel={`Clear ${label.toLowerCase()}`}
        >
          <Feather name="x" size={13} color={colors.inkSoft} />
        </Pressable>
      )}
    </View>
  );
}

/** A few choices side by side. One Tab stop: ← → move between them. */
export function DeskSegments({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: string; label: string }[];
  value: string;
  onChange: (key: string) => void;
}) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const step = {
    onKeyDown: (e: React.KeyboardEvent) => {
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      const i = options.findIndex((x) => x.key === value) + by;
      if (i < 0 || i >= options.length) return;
      onChange(options[i].key);
      (box.current as unknown as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]')[i]?.focus();
    },
  } as object;
  return (
    <View ref={box} style={styles.segments} role="radiogroup" aria-label={label} {...step}>
      {options.map((x) => {
        const on = x.key === value;
        return (
          <Pressable
            key={x.key}
            onPress={() => !on && onChange(x.key)}
            tabIndex={on ? 0 : -1}
            style={({ hovered }: Hover) => [styles.segment, on && styles.segmentOn, hovered && !on && { backgroundColor: desk.hover }]}
            role="radio"
            aria-checked={on}
          >
            <Text style={[styles.segmentText, on && { color: colors.ink }]}>{x.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---- Words around them ----

/** Nothing here: one line and at most one thing to do about it. `hazel` only on first use. */
export function DeskEmpty({
  text,
  action,
  hazel,
}: {
  text: string;
  action?: { label: string; keys?: string; onPress: () => void };
  hazel?: number;
}) {
  return (
    <View style={styles.empty}>
      {hazel ? <Squirrel size={hazel} still /> : null}
      <Text style={styles.emptyText}>{text}</Text>
      {action && <DeskButton {...action} />}
    </View>
  );
}

/** Heading of a part of the side column, with at most one action. */
export function SideHead({ title, action }: { title: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={styles.sideHead}>
      <Text style={styles.sideTitle} accessibilityRole="header">
        {title}
      </Text>
      {action && (
        <Pressable
          onPress={action.onPress}
          style={({ hovered }: Hover) => [styles.sideAction, hovered && { backgroundColor: desk.hover }]}
          accessibilityRole="button"
          accessibilityLabel={`${action.label} ${title.toLowerCase()}`}
        >
          <Text style={styles.sideActionText}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** A labelled field in the side column. */
export function SideField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.sideField}>
      <Text style={styles.sideLabel}>{label}</Text>
      {children}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    grow: { flex: 1, minWidth: 0 },
    button: {
      height: CONTROL_H,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 10,
      borderRadius: R.control,
      backgroundColor: colors.chip,
    },
    buttonText: { ...deskType.rowStrong, fontSize: 13 },
    quietHover: { backgroundColor: colors.line },
    honey: { height: 32, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.honey },
    honeyHover: { backgroundColor: colors.honeyDeep },
    danger: { backgroundColor: 'transparent' },
    dangerHover: { backgroundColor: colors.dangerSoft },
    disabled: { opacity: 0.45 },
    keys: { ...deskType.key, opacity: 0.7 },
    icon: { alignItems: 'center', justifyContent: 'center', borderRadius: R.control },
    iconOn: { backgroundColor: desk.selQuiet },

    field: { minHeight: CONTROL_H + 2, justifyContent: 'center', borderRadius: R.control, paddingHorizontal: 8 },
    fieldWraps: { paddingVertical: 5 },
    fieldBig: { minHeight: 44 },
    wrong: { ...deskType.meta, color: colors.danger, marginTop: 4 },
    input: { ...deskType.row, color: colors.ink, padding: 0, width: '100%' },
    inputBig: deskType.figure,

    addLine: { height: ADD_H, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: R.add, paddingLeft: 11, paddingRight: 4 },

    select: { height: CONTROL_H, flexDirection: 'row', borderRadius: R.control, maxWidth: '100%' },
    selectFace: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 8, paddingRight: 7, borderRadius: R.control - 1 },
    selectClears: { paddingRight: 24 },
    selectText: { ...deskType.row, fontSize: 13, color: colors.ink, flexShrink: 1 },
    clear: { position: 'absolute', right: 3, top: '50%', marginTop: -10, width: 20, height: 20, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
    dot: { width: 8, height: 8, borderRadius: 4 },

    segments: { flexDirection: 'row', height: CONTROL_H, padding: 2, gap: 2, borderRadius: R.control, backgroundColor: colors.chip },
    segment: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: R.control - 2, paddingHorizontal: 8 },
    segmentOn: { backgroundColor: colors.surface, boxShadow: '0 1px 2px rgba(0,0,0,.14)' },
    segmentText: { ...deskType.head, color: colors.inkSoft },

    empty: { alignItems: 'flex-start', gap: 10, paddingVertical: 16 },
    emptyText: { ...deskType.row, color: colors.inkSoft },

    sideHead: { flexDirection: 'row', alignItems: 'center', height: 28, marginBottom: 6 },
    sideTitle: { ...deskType.rowStrong, flex: 1, color: colors.ink },
    sideAction: { height: 24, justifyContent: 'center', paddingHorizontal: 8, marginRight: -8, borderRadius: 6 },
    sideActionText: { ...deskType.head, color: colors.forestInk },
    sideField: { gap: 5, marginBottom: 12 },
    sideLabel: { ...deskType.head, color: colors.inkSoft },
  }),
);
