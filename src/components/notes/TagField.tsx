import { Feather } from '@expo/vector-icons';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { fieldBox } from '@/components/desktop/controls';
import { desk, deskType, R } from '@/components/desktop/frame';
import { useDesk, type BlockKey } from '@/store/desk';
import { cleanTag } from '@/store/notes';
import { colors, themed } from '@/theme';

type Hover = { hovered?: boolean };
type KeyEvent = { key: string; preventDefault: () => void; nativeEvent: { isComposing?: boolean } };

/** The mouse must not take the keyboard away from the field. */
const keepFocus = { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } as object;

/**
 * Tags as chips with a small field after them, for the desktop. Return, a comma or a space
 * adds; ⌫ in the empty field takes the last one off; ↑ ↓ pick from tags already in use.
 */
export function TagField({
  tags,
  known,
  block,
  onChange,
}: {
  tags: string[];
  /** Tags in use elsewhere, most used first. */
  known: string[];
  /** Whose list gets the keyboard back on Escape. */
  block: BlockKey;
  /** The whole new set, and what was done, for undo. */
  onChange: (next: string[], label: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const [at, setAt] = useState(-1);
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  const typed = cleanTag(draft);
  const offers = known.filter((t) => !tags.includes(t) && t !== typed && (!typed || t.includes(typed))).slice(0, 5);
  const open = focused && offers.length > 0;

  const put = (v: string) => {
    setDraft(v);
    setAt(-1);
  };
  const add = (raw: string) => {
    const t = cleanTag(raw);
    put('');
    if (t && !tags.includes(t)) onChange([...tags, t], `Tagged #${t}`);
  };
  const remove = (t: string) => onChange(tags.filter((x) => x !== t), `Removed #${t}`);

  const onKey = (e: KeyEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' && open) setAt(Math.min(offers.length - 1, at + 1));
    else if (e.key === 'ArrowUp' && open) setAt(Math.max(-1, at - 1));
    else if (e.key === 'Enter') {
      if (at >= 0 && offers[at]) add(offers[at]);
      else if (typed) add(draft);
      else useDesk.getState().signal('list', block);
    } else if (e.key === 'Escape') {
      if (draft) put('');
      else useDesk.getState().signal('list', block);
    } else if (e.key === 'Backspace' && !draft && tags.length) remove(tags[tags.length - 1]);
    else return;
    e.preventDefault();
  };

  return (
    <View style={[styles.root, open && styles.raised]}>
      {tags.map((t) => (
        <View key={t} style={styles.chip}>
          <Text style={styles.chipText} numberOfLines={1}>
            #{t}
          </Text>
          <Pressable
            onPress={() => remove(t)}
            style={({ hovered }: Hover) => [styles.x, hovered && { backgroundColor: desk.selQuiet }]}
            accessibilityRole="button"
            accessibilityLabel={`Remove tag ${t}`}
          >
            <Feather name="x" size={11} color={colors.forestInk} />
          </Pressable>
        </View>
      ))}
      <View>
        <View style={[styles.box, fieldBox(focused), !focused && styles.quiet]}>
          <TextInput
            ref={input}
            value={draft}
            onChangeText={(t) => (/[,\s]$/.test(t) ? add(t.slice(0, -1)) : put(t))}
            onKeyPress={(e) => onKey(e as unknown as KeyEvent)}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              if (typed) add(draft);
            }}
            placeholder="Add a tag"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            style={styles.input}
            accessibilityLabel="Add a tag"
            {...({ dataSet: { deskInput: '' } } as object)}
          />
        </View>
        {open && (
          <View style={styles.offers} {...keepFocus}>
            {offers.map((t, i) => (
              <Pressable
                key={t}
                onPress={() => add(t)}
                tabIndex={-1}
                style={({ hovered }: Hover) => [styles.offer, (hovered || i === at) && { backgroundColor: i === at ? desk.sel : desk.hover }]}
                accessibilityRole="button"
                accessibilityLabel={`Tag ${t}`}
              >
                <Text style={styles.offerText} numberOfLines={1}>
                  #{t}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    root: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
    // The offers lie over whatever comes after the field.
    raised: { zIndex: 5 },
    chip: {
      height: 24,
      maxWidth: 220,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      paddingLeft: 8,
      paddingRight: 4,
      borderRadius: R.control,
      backgroundColor: colors.sageSoft,
    },
    chipText: { ...deskType.meta, flexShrink: 1, color: colors.forestInk },
    x: { width: 16, height: 16, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
    box: { height: 24, borderRadius: R.control, justifyContent: 'center', paddingHorizontal: 7 },
    quiet: { backgroundColor: 'transparent', borderColor: 'transparent' },
    input: { ...deskType.meta, width: 84, padding: 0, color: colors.ink },
    offers: {
      position: 'absolute',
      top: 28,
      left: 0,
      width: 160,
      padding: 4,
      borderRadius: R.pop,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: desk.pop,
      boxShadow: desk.popShadow,
    },
    offer: { height: 26, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 6 },
    offerText: { ...deskType.row, fontSize: 13, color: colors.ink },
  }),
);
