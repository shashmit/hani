import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, interpolate, LayoutAnimationConfig, LinearTransition, useAnimatedStyle } from 'react-native-reanimated';

import { ExpenseRow } from '@/components/ExpenseRow';
import { CategoryBars } from '@/components/money/CategoryBars';
import { DayHead } from '@/components/money/DayHead';
import { byCategory, homeDays, perDay } from '@/components/money/days';
import { MoneyDesk } from '@/components/money/MoneyDesk';
import { useMoney } from '@/components/money/phone';
import { PlaceShelf } from '@/components/money/PlaceShelf';
import { Stash } from '@/components/money/Stash';
import { wood } from '@/components/money/wood';
import { PanelSwipe, useOpenEntries, usePanelExit, useSidePanel } from '@/components/SidePanel';
import { BlockHeader } from '@/components/ui/BlockHeader';
import { useBlockBottom } from '@/lib/blockSpace';
import { usePhoneToday } from '@/lib/dayFollow';
import { formatFigure, isSameMonth, keyToDate, monthName } from '@/lib/format';
import { useBandScroll } from '@/lib/useBandScroll';
import { useIsDesktop } from '@/lib/useDesktop';
import { spentByPlace, useExpenses } from '@/store/expenses';
import { colors, fonts, themed, touch } from '@/theme';

/** The month so far: what is spent, what is left, and what that comes to a day. */
function useMonth() {
  const { expenses, monthlyBudget, currency } = useExpenses();
  const today = usePhoneToday();
  const month = useMemo(() => {
    const now = keyToDate(today);
    return expenses.filter((e) => isSameMonth(e.createdAt, now));
  }, [expenses, today]);
  const spent = month.reduce((sum, e) => sum + e.amount, 0);
  const left = monthlyBudget - spent;
  const hasBudget = monthlyBudget > 0;
  return {
    currency,
    name: monthName(keyToDate(today).getTime()),
    month,
    count: month.length,
    daily: perDay(left, keyToDate(today)),
    spent,
    left,
    hasBudget,
    monthlyBudget,
  };
}

export function ExpensesBlock() {
  return useIsDesktop() ? <MoneyDesk /> : <MoneyPhone />;
}

/** Phone: the stash, what was spent last, where the month went, and the places. */
function MoneyPhone() {
  const { expenses, places } = useExpenses();
  const days = useMemo(() => homeDays(expenses), [expenses]);
  const summary = useMonth();
  const { currency, hasBudget, left, spent, month, name } = summary;
  const parts = useMemo(() => byCategory(month), [month]);
  const money = useMoney();
  const { page, onScroll, scroll } = useBandScroll<Animated.ScrollView>();
  const today = usePhoneToday();
  const placeSpent = useMemo(() => spentByPlace(expenses, keyToDate(today)), [expenses, today]);
  const placeById = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);
  const bottom = useBlockBottom();
  const blank = expenses.length === 0;

  // Swipe left (finger right → left) on the block pulls in the All entries panel.
  const { progress: panel } = useSidePanel();
  const openEntries = useOpenEntries();
  const grabberStyle = useAnimatedStyle(() => ({
    opacity: interpolate(panel.value, [0, 0.15], [0.22, 0], 'clamp'),
  }));
  // As the panel opens, the pieces drift left by different amounts and fan out.
  const recentExit = usePanelExit(1);
  const placesExit = usePanelExit(2);

  return (
    <View style={styles.fill}>
      <BlockHeader
        tone="money"
        title="Money"
        scroll={scroll}
        summary={{
          name: 'Money',
          figure: hasBudget ? `${formatFigure(Math.abs(left), currency)} ${left < 0 ? 'over' : 'left'}` : `${formatFigure(spent, currency)} spent`,
        }}
        // Nothing to look through yet.
        actions={blank ? [] : [{ icon: 'search', label: 'Search expenses', onPress: () => openEntries({ period: 'all', search: true }) }]}
      />
      <Animated.ScrollView
        ref={page}
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={styles.fill}
        contentContainerStyle={[styles.page, { paddingBottom: bottom }]}
        showsVerticalScrollIndicator={false}
        bounces={false}
        overScrollMode="never"
      >
        <PanelSwipe mode="open" panel="entries">
          <Stash month={summary} />
        </PanelSwipe>

        <Animated.View style={recentExit}>
          <PanelSwipe mode="open" panel="entries" style={styles.recent}>
            {blank ? (
              <Text style={styles.blank}>What you spend shows up here, day by day.</Text>
            ) : (
              <>
                {/* Rows move when one is added or removed, not when the page first shows. */}
                <LayoutAnimationConfig skipEntering>
                  {days.map((day, n) => (
                    <Animated.View key={day.key} entering={FadeIn.duration(200)} exiting={FadeOut.duration(140)} layout={LinearTransition.duration(200)}>
                      <DayHead day={day} money={money} first={n === 0} />
                      {day.data.map((e) => (
                        <Animated.View
                          key={e.id}
                          entering={FadeIn.duration(200)}
                          exiting={FadeOut.duration(140)}
                          layout={LinearTransition.duration(200)}
                        >
                          <ExpenseRow e={e} place={e.placeId ? placeById.get(e.placeId) : undefined} money={money} />
                        </Animated.View>
                      ))}
                    </Animated.View>
                  ))}
                </LayoutAnimationConfig>
                <Pressable
                  // All of them, as it says; swiping the page in shows this month.
                  onPress={() => openEntries({ period: 'all' })}
                  style={({ pressed }) => [styles.all, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`See all ${expenses.length} entries`}
                >
                  <Text style={styles.allText}>See all {expenses.length}</Text>
                </Pressable>
              </>
            )}
          </PanelSwipe>
        </Animated.View>

        <Animated.View style={placesExit}>
          {/* One category is no split. */}
          {parts.length > 1 && (
            <View style={styles.split}>
              <Text style={styles.head} accessibilityRole="header">
                Where {name} went
              </Text>
              <CategoryBars parts={parts} money={money} onPick={(category) => openEntries({ period: 'month', category })} />
            </View>
          )}
          {(places.length > 0 || hasBudget) && (
            <View style={styles.places}>
              <Text style={[styles.head, styles.placesHead]} accessibilityRole="header">
                Places
              </Text>
              <PlaceShelf places={places} spent={placeSpent} money={money} />
            </View>
          )}
        </Animated.View>
        {/* The empty ground under a short list pulls All entries in too. */}
        <PanelSwipe mode="open" panel="entries" style={styles.rest}>
          {null}
        </PanelSwipe>
      </Animated.ScrollView>
      {/* Little handle on the right edge: "there is more this way" */}
      {!blank && <Animated.View pointerEvents="none" style={[styles.grabber, grabberStyle]} />}
    </View>
  );
}

const styles = themed(() => {
  const w = wood();
  return StyleSheet.create({
    fill: { flex: 1, minWidth: 0, backgroundColor: w.hill },
    page: { flexGrow: 1 },
    pressed: { opacity: 0.6 },
    rest: { flexGrow: 1 },
    recent: { paddingHorizontal: 20, paddingTop: 30 },
    blank: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 25, color: w.soft },
    all: { minHeight: touch.min, marginTop: 6, justifyContent: 'center', alignSelf: 'flex-start' },
    allText: { fontFamily: fonts.displaySoft, fontSize: 17, color: colors.honey },
    split: { paddingHorizontal: 20, paddingTop: 28, gap: 6 },
    places: { paddingTop: 30, gap: 16 },
    placesHead: { paddingHorizontal: 20 },
    head: { fontFamily: fonts.displaySoft, fontSize: 21, lineHeight: 27, color: w.ink },
    // Right-edge handle hinting at the side panel
    grabber: { position: 'absolute', right: 5, top: '54%', width: 4, height: 44, borderRadius: 2, backgroundColor: w.ink },
  });
});
