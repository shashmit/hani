import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { BudgetDesk } from '@/components/money/BudgetDesk';
import { cleanAmount, parseAmount, symbolOf } from '@/components/money/expenseActions';
import { NewPlaceSheet } from '@/components/money/NewPlaceSheet';
import { toneOf } from '@/components/ui/Canopy';
import { PillButton } from '@/components/ui/PillButton';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Sheet } from '@/components/ui/Sheet';
import { ask } from '@/lib/ask';
import { useDraft } from '@/lib/drafts';
import { formatFigure, type Currency } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useBigText } from '@/lib/useBigText';
import { useIsDesktop } from '@/lib/useDesktop';
import { placeFill, spentByPlace, useExpenses, type Place } from '@/store/expenses';
import { colors, fonts, themed, touch, type } from '@/theme';

const tick = haptics.tick;
const success = haptics.confirm;
const LAYOUT = LinearTransition.springify().damping(19);

export default function Budget() {
  const { place } = useLocalSearchParams<{ place?: string }>();
  if (useIsDesktop()) return <BudgetDesk />;
  return place === 'new' ? <NewPlaceSheet /> : <BudgetPhone place={place} />;
}

/**
 * Budget sheet. The month's budget sits in a forest card with a bar showing how much of
 * it is set aside for places. Below, each place is a row; tap one and it opens in place
 * for editing (or removing), and the last row adds a new one. `place` comes up opened.
 */
function BudgetPhone({ place }: { place?: string }) {
  const { monthlyBudget, setBudget, currency, places, expenses, addPlace, updatePlace, removePlace } =
    useExpenses();
  const draft = useDraft('budget', { amount: monthlyBudget ? String(monthlyBudget) : '' });
  const { amount } = draft.values;
  /** Which row is open for editing: a place id, 'new', or none. */
  const [editing, setEditing] = useState<string | null>(place ?? null);

  const bigText = useBigText();
  const figure = (n: number) => formatFigure(n, currency);
  const symbol = symbolOf(currency);
  const spent = useMemo(() => spentByPlace(expenses), [expenses]);
  const allocated = places.reduce((sum, p) => sum + p.amount, 0);

  // Empty or 0 is going without one.
  const value = /^[0.,\s]*$/.test(amount) ? 0 : parseAmount(amount, currency);
  const budget = value ?? monthlyBudget;
  const free = budget - allocated;

  const open = (id: string | null) => {
    tick();
    setEditing(id);
  };

  const confirmRemove = (p: Place) =>
    ask(`Remove ${p.name}?`, 'Expenses tagged with it are kept, just untagged.', [
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          removePlace(p.id);
          setEditing(null);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const save = () => {
    if (value === null) return;
    // Left alone, it stays what a sync may have made it meanwhile.
    if (draft.touched.has('amount')) setBudget(value);
    success();
    draft.done();
    router.back();
  };

  return (
    <Sheet
      kicker="Money"
      title="Budget"
      draft={draft}
      footer={<PillButton label="Done" icon="check" disabled={value === null} onPress={save} />}
    >
      {/* The month */}
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLabel}>Budget for the month</Text>
            <View style={styles.amountRow}>
              <Text style={styles.symbol}>{symbol}</Text>
              <TextInput
                value={amount}
                onChangeText={(t) => draft.set({ amount: cleanAmount(t) })}
                keyboardType="decimal-pad"
                maxLength={14}
                maxFontSizeMultiplier={1.3}
                placeholder="0"
                placeholderTextColor="rgba(255,244,223,0.6)"
                selectionColor={colors.honey}
                style={styles.amount}
                selectTextOnFocus
                accessibilityLabel="Monthly budget"
              />
            </View>
          </View>
        </View>

        {/* How the month is split: one stripe per place, the rest is free. */}
        {(budget > 0 || allocated > 0) && (
          <>
            <View style={styles.split}>
              {places.map((p) => (
                <Animated.View key={p.id} layout={LAYOUT} style={[styles.splitPart, { flex: Math.max(p.amount, 0.0001), backgroundColor: placeFill(p) }]} />
              ))}
              {free > 0 && <Animated.View layout={LAYOUT} style={{ flex: free }} />}
            </View>
            <View style={styles.splitRow}>
              <Text style={styles.splitText}>{figure(allocated)} set aside</Text>
              {budget > 0 && (
                <Text style={[styles.splitText, free < 0 && styles.splitOver]}>
                  {free < 0 ? `${figure(-free)} over budget` : `${figure(free)} free`}
                </Text>
              )}
            </View>
          </>
        )}
      </View>

      {/* Places */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          Places
        </Text>
        {places.length === 0 && (
          <Text style={styles.help}>
            Give a shop or habit its own slice. Tag an expense with it and it comes out of that slice.
          </Text>
        )}

        <View style={styles.card}>
          {places.map((p, i) => {
            const used = spent[p.id] ?? 0;
            const left = p.amount - used;
            const isOpen = editing === p.id;
            return (
              <Animated.View key={p.id} layout={LAYOUT} exiting={FadeOut.duration(140)}>
                {i > 0 && <View style={styles.line} />}
                {isOpen ? (
                  <PlaceEditor
                    place={p}
                    currency={currency}
                    symbol={symbol}
                    onCancel={() => open(null)}
                    onRemove={() => confirmRemove(p)}
                    onSave={(d) => {
                      updatePlace(p.id, d);
                      success();
                      setEditing(null);
                    }}
                  />
                ) : (
                  <Pressable
                    onPress={() => open(p.id)}
                    style={({ pressed }) => [styles.place, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel={`${p.name}, ${figure(used)} spent of ${figure(p.amount)}. Tap to edit.`}
                  >
                    <View style={[styles.placeTop, bigText && styles.placeTopBig]}>
                      <View style={[styles.dot, { backgroundColor: placeFill(p) }]} />
                      <Text style={[styles.placeName, bigText && styles.placeNameBig]} numberOfLines={bigText ? 2 : 1}>
                        {p.name}
                      </Text>
                      <Text style={[styles.placeLeft, left < 0 && { color: colors.danger }]}>
                        {left < 0 ? `${figure(-left)} over` : `${figure(left)} left`}
                      </Text>
                      <Feather name="edit-2" size={13} color={colors.muted} />
                    </View>
                    <ProgressBar
                      value={p.amount > 0 ? used / p.amount : 0}
                      color={left < 0 ? colors.danger : placeFill(p)}
                      track={colors.chip}
                      height={6}
                    />
                    <Text style={styles.placeMeta}>
                      {figure(used)} spent of {figure(p.amount)}
                    </Text>
                  </Pressable>
                )}
              </Animated.View>
            );
          })}

          <Animated.View layout={LAYOUT}>
            {places.length > 0 && <View style={styles.line} />}
            {editing === 'new' ? (
              <PlaceEditor
                currency={currency}
                symbol={symbol}
                onCancel={() => open(null)}
                onSave={(d) => {
                  addPlace(d);
                  success();
                  setEditing(null);
                }}
              />
            ) : (
              <Pressable
                onPress={() => open('new')}
                style={({ pressed }) => [styles.addRow, pressed && styles.pressed]}
                accessibilityRole="button"
              >
                <View style={styles.addIcon}>
                  <Feather name="plus" size={16} color={colors.onHoney} />
                </View>
                <Text style={styles.addText}>Add a place</Text>
              </Pressable>
            )}
          </Animated.View>
        </View>
      </View>
    </Sheet>
  );
}

/** A place row opened up for typing: name, amount, and what to do with it. */
function PlaceEditor({
  place,
  currency,
  symbol,
  onSave,
  onCancel,
  onRemove,
}: {
  place?: Place;
  currency: Currency;
  symbol: string;
  onSave: (d: { name: string; amount: number }) => void;
  onCancel: () => void;
  onRemove?: () => void;
}) {
  const [name, setName] = useState(place?.name ?? '');
  const [amount, setAmount] = useState(place ? String(place.amount) : '');
  const bigText = useBigText();
  const value = parseAmount(amount, currency);
  const valid = name.trim().length > 0 && value !== null;
  const submit = () => {
    if (value !== null && name.trim()) onSave({ name: name.trim(), amount: value });
  };

  return (
    <Animated.View entering={FadeIn.duration(180)} style={styles.editor}>
      <View style={[styles.inputs, bigText && styles.inputsBig]}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Place, e.g. FreshMart"
          placeholderTextColor={colors.muted}
          style={[styles.input, !bigText && styles.nameInput]}
          // Opened to change it, nothing says it is the name that is wrong.
          autoFocus={!place}
          returnKeyType="next"
          accessibilityLabel="Place name"
        />
        <View style={[styles.input, styles.amountBox, bigText && styles.amountBig]}>
          <Text style={styles.amountSymbol}>{symbol}</Text>
          <TextInput
            value={amount}
            onChangeText={(t) => setAmount(cleanAmount(t))}
            placeholder="0"
            placeholderTextColor={colors.muted}
            keyboardType="decimal-pad"
            style={styles.amountField}
            onSubmitEditing={submit}
            accessibilityLabel="Amount for this place"
          />
        </View>
      </View>
      <View style={styles.actions}>
        {onRemove && (
          <Pressable onPress={onRemove} style={styles.removeBtn} accessibilityRole="button" accessibilityLabel="Remove place">
            <Feather name="trash-2" size={16} color={colors.danger} />
          </Pressable>
        )}
        <View style={{ flex: 1 }} />
        <PillButton label="Cancel" variant="ghost" size="sm" onPress={onCancel} />
        <PillButton label={place ? 'Save' : 'Add place'} icon="check" size="sm" disabled={!valid} onPress={submit} />
      </View>
    </Animated.View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    hero: { backgroundColor: colors.forest, borderRadius: 32, borderCurve: 'continuous', padding: 18, gap: 12 },
    heroTop: { flexDirection: 'row', alignItems: 'center' },
    heroLabel: { fontFamily: fonts.semibold, fontSize: 14, color: toneOf('money').soft },
    amountRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    symbol: { fontFamily: fonts.bold, letterSpacing: -0.6, fontSize: 30, color: toneOf('money').soft },
    amount: { flex: 1, fontFamily: fonts.display, fontSize: 46, color: colors.cream, padding: 0, minHeight: 54 },
    split: {
      flexDirection: 'row',
      height: 12,
      borderRadius: 6,
      overflow: 'hidden',
      gap: 2,
      backgroundColor: 'rgba(255,244,223,0.16)',
    },
    splitPart: { borderRadius: 3 },
    splitRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, justifyContent: 'space-between', marginTop: -4 },
    splitText: { fontFamily: fonts.medium, fontSize: 12.5, color: toneOf('money').soft },
    splitOver: { color: '#FFB4A6', fontFamily: fonts.semibold },

    section: { gap: 8 },
    sectionTitle: { ...type.section, color: colors.ink },
    help: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.muted },
    // On the ground, like the lists on Money's home.
    card: { marginHorizontal: -12 },
    line: { height: 1, backgroundColor: colors.line, opacity: 0.7, marginHorizontal: 12 },
    pressed: { backgroundColor: colors.chip },

    place: { paddingHorizontal: 12, paddingVertical: 14, gap: 10, borderRadius: 22 },
    placeTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
    placeTopBig: { flexWrap: 'wrap' },
    // What is left goes on the next line.
    placeNameBig: { flexBasis: '80%' },
    dot: { width: 12, height: 12, borderRadius: 6 },
    placeName: { flex: 1, fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
    placeLeft: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
    placeMeta: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.muted },

    addRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 12, borderRadius: 22 },
    addIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.honey,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addText: { fontFamily: fonts.semibold, fontSize: 15.5, color: colors.ink },

    editor: { padding: 8, gap: 10 },
    inputs: { flexDirection: 'row', gap: 8 },
    // Large text: one under the other.
    inputsBig: { flexDirection: 'column' },
    nameInput: { flex: 1, minWidth: 0 },
    amountBig: { width: '100%' },
    input: {
      minHeight: touch.field,
      borderRadius: 18,
      paddingHorizontal: 16,
      backgroundColor: colors.surface,
      fontFamily: fonts.semibold,
      fontSize: 15.5,
      color: colors.ink,
    },
    amountBox: { width: 118, flexDirection: 'row', alignItems: 'center', gap: 4 },
    amountSymbol: { fontFamily: fonts.semibold, fontSize: 15, color: colors.muted },
    amountField: { flex: 1, fontFamily: fonts.semibold, fontSize: 15.5, color: colors.ink, padding: 0, minWidth: 0 },
    actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    removeBtn: {
      width: touch.min,
      height: touch.min,
      borderRadius: touch.min / 2,
      backgroundColor: colors.dangerSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
  }),
);
