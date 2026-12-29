import { Feather } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { removeExpense } from '@/components/money/expenseActions';
import { CategorySplit } from '@/components/money/CategorySplit';
import { DayHead } from '@/components/money/DayHead';
import { byCategory, groupByDay, type Day } from '@/components/money/days';
import { figureFor, useMoney } from '@/components/money/phone';
import { wood } from '@/components/money/wood';
import { ExpenseRow } from '@/components/ExpenseRow';
import { Squirrel } from '@/components/mascot/Squirrel';
import { PanelSwipe, usePanelReveal, useSidePanel } from '@/components/SidePanel';
import { monthStats } from '@/components/MonthPlan';
import { haptics } from '@/lib/haptics';
import { spendingSeries, type SpendingPeriod as Period } from '@/lib/spendingSeries';
import { ScrubChart } from '@/components/ScrubChart';
import {
  BottomDrawer,
  DrawerSection,
  IconBadge,
  OptionRow,
  PickerDrawer,
  type PickerOption,
} from '@/components/ui/BottomDrawer';
import { FitNumber } from '@/components/ui/FitNumber';
import { Canopy, toneOf } from '@/components/ui/Canopy';
import { EmptyState } from '@/components/ui/EmptyState';
import { SwipeRow } from '@/components/ui/SwipeRow';
import { usePhoneToday } from '@/lib/dayFollow';
import { isSameMonth, keyToDate, monthName } from '@/lib/format';
import { openPage } from '@/lib/openPage';
import { useBigText } from '@/lib/useBigText';
import { askEntries, useHome } from '@/store/home';
import { CATEGORIES, placeFill, useExpenses, type CategoryId, type Expense } from '@/store/expenses';
import { colors, fonts, themed, touch, type } from '@/theme';

/** About how long the panel takes to come or go. */
const PANEL_MS = 560;

/** The row turns back first and only then goes: told to close once it has gone, it is an error in a browser. */
const afterSwipe = (run: () => void) => void setTimeout(run, 50);

/** Last seven days, today included. */
function inLastWeek(ts: number, now: Date) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
  return ts >= start;
}

function inPeriod(ts: number, period: Period, ym: { y: number; m: number }, now: Date) {
  if (period === 'week') return inLastWeek(ts, now);
  if (period === 'month') {
    const d = new Date(ts);
    return d.getFullYear() === ym.y && d.getMonth() === ym.m;
  }
  return true;
}

/**
 * All entries: the full expense history. Lives in the side panel to the right of home;
 * pulled in by swiping left on the Money block, pushed back by swiping right.
 *
 * Only the top bar stays put. The summary, search and filters scroll away with the list;
 * once they're gone the bar shows the total and what's filtered.
 */
export function EntriesPanel() {
  const { close, isOpen } = useSidePanel();
  const insets = useSafeAreaInsets();
  const tone = toneOf('money');
  const bigText = useBigText();
  const { expenses, places, currency, monthlyBudget } = useExpenses();
  const today = usePhoneToday();
  const now = useMemo(() => keyToDate(today), [today]);
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<Period>('month');
  /** The month the "Month" view shows; starts on this one. */
  const [ym, setYm] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  // The app stays open for weeks: on this month, a new one is gone along with.
  const [month, setMonth] = useState(today.slice(0, 7));
  if (month !== today.slice(0, 7)) {
    const was = keyToDate(`${month}-01`);
    setMonth(today.slice(0, 7));
    if (ym.y === was.getFullYear() && ym.m === was.getMonth()) setYm({ y: now.getFullYear(), m: now.getMonth() });
  }
  const [picking, setPicking] = useState(false);
  const thisMonth = isSameMonth(new Date(ym.y, ym.m, 1).getTime(), now);
  const monthTitle = new Date(ym.y, ym.m, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  // Spending per month ("2026-10" → total, count), for the month calendar.
  const monthTotals = useMemo(() => {
    const totals = new Map<string, { total: number; count: number }>();
    for (const e of expenses) {
      const d = new Date(e.createdAt);
      const k = `${d.getFullYear()}-${d.getMonth()}`;
      const cur = totals.get(k) ?? { total: 0, count: 0 };
      cur.total += e.amount;
      cur.count++;
      totals.set(k, cur);
    }
    return totals;
  }, [expenses]);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoryId | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const list = useRef<SectionList<Expense, Day>>(null);

  // Opened with a request (the week bars, the magnifier): shows that, and forgets it once left.
  const request = useHome((s) => s.entries);
  /** Came to search: the field is all there is on top of the list. */
  const [finding, setFinding] = useState(false);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const [asked, setAsked] = useState<number | null>(null);
  if (request && isOpen && request.n !== asked) {
    setAsked(request.n);
    setPeriod(request.period);
    setFinding(!!request.search);
    setQuery('');
    setPlaceId(null);
    setCategory(request.category ?? null);
  }
  useEffect(() => {
    if (!isOpen || !request) return;
    // Once the panel has slid in: a keyboard coming up on the way makes it stutter.
    const timer = request.search ? setTimeout(() => field.current?.focus(), PANEL_MS) : undefined;
    list.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
    return () => clearTimeout(timer);
  }, [request, isOpen]);
  useEffect(() => {
    if (isOpen || asked === null) return;
    // After it has slid away, so nothing changes in view.
    const timer = setTimeout(() => {
      const now = new Date();
      setAsked(null);
      setFinding(false);
      setQuery('');
      setPlaceId(null);
      setCategory(null);
      setPeriod('month');
      setYm({ y: now.getFullYear(), m: now.getMonth() });
      askEntries();
    }, PANEL_MS);
    return () => clearTimeout(timer);
  }, [isOpen, asked]);

  const money = useMoney();
  const placeById = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);

  // Everything that matches the search, and of that what is in the period; the place and
  // category filters narrow this further. Each filter counts against the *other* filter, so
  // its numbers say what you'd get by tapping it.
  const q = query.trim().toLowerCase();
  const matching = useMemo(
    () =>
      !q
        ? expenses
        : expenses.filter((e) => {
            const place = e.placeId ? (placeById.get(e.placeId)?.name ?? '') : '';
            return [e.title, CATEGORIES[e.category].label, place].some((s) => s.toLowerCase().includes(q));
          }),
    [expenses, q, placeById],
  );
  const base = useMemo(() => matching.filter((e) => inPeriod(e.createdAt, period, ym, now)), [matching, period, ym, now]);

  const filtered = useMemo(
    () =>
      base
        .filter((e) => (placeId ? e.placeId === placeId : true))
        .filter((e) => (category ? e.category === category : true))
        .sort((a, b) => b.createdAt - a.createdAt),
    [base, placeId, category],
  );

  const placeTotals = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of base) {
      if (!e.placeId || (category && e.category !== category)) continue;
      m.set(e.placeId, (m.get(e.placeId) ?? 0) + e.amount);
    }
    return m;
  }, [base, category]);

  const parts = useMemo(() => {
    const all = byCategory(placeId ? base.filter((e) => e.placeId === placeId) : base);
    // The picked one stays, to be let go of, even with nothing in this stretch.
    return category && !all.some(([c]) => c === category) ? [...all, [category, 0] as (typeof all)[number]] : all;
  }, [base, placeId, category]);

  const sections = useMemo(() => groupByDay(filtered), [filtered]);
  /** Found, but on other dates than the ones shown. */
  const elsewhere = q
    ? matching.filter((e) => (!placeId || e.placeId === placeId) && (!category || e.category === category)).length - filtered.length
    : 0;
  const total = filtered.reduce((sum, e) => sum + e.amount, 0);

  const place = placeId ? placeById.get(placeId) : undefined;
  const narrowed = !!placeId || !!category || !!q;
  const periodLabel =
    period === 'week' ? 'in the last 7 days' : period === 'month' ? `in ${thisMonth ? monthName(now.getTime()) : monthTitle}` : 'in all';
  const filterSummary = [
    period === 'week' ? 'Last 7 days' : period === 'month' ? (thisMonth ? 'This month' : monthTitle) : 'All time',
    place?.name,
    category && CATEGORIES[category].label,
  ]
    .filter(Boolean)
    .join(' · ');

  // The drawer of places is up.
  const [drawer, setDrawer] = useState(false);

  const clear = () => {
    haptics.tick();
    setQuery('');
    setPlaceId(null);
    setCategory(null);
  };
  const showAll = () => {
    haptics.tick();
    setPeriod('all');
    list.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
  };

  // The pieces arrive one after another as the panel fades in.
  const headerStyle = usePanelReveal(0);
  const cardStyle = usePanelReveal(1);
  const searchStyle = usePanelReveal(2);
  const filtersStyle = usePanelReveal(3);

  // Only options with entries (plus the picked one, kept first), biggest first.
  const shownPlaces = places
    .filter((p) => placeTotals.has(p.id) || p.id === placeId)
    .sort(
      (a, b) =>
        Number(b.id === placeId) - Number(a.id === placeId) ||
        (placeTotals.get(b.id) ?? 0) - (placeTotals.get(a.id) ?? 0),
    );
  const placeOptions: PickerOption[] = shownPlaces.map((p) => ({
    key: p.id,
    label: p.name,
    meta: money(placeTotals.get(p.id) ?? 0),
    lead: <View style={[styles.optionLead, { backgroundColor: placeFill(p) }]} />,
  }));
  // "All" rows: what you get with that filter off (the other one still applies).
  const placeSum = base.filter((e) => !category || e.category === category).reduce((n, e) => n + e.amount, 0);

  // What the glide chart draws: the days of the month, the last 7 days, or the last 12 months.
  const series = useMemo(() => spendingSeries(filtered, period, ym, now), [filtered, period, ym, now]);

  // The month's plan rides in the green card, as long as nothing narrows the list.
  const plan = period === 'month' && !narrowed ? monthStats(expenses, monthlyBudget, ym.y, ym.m) : null;
  const planLine = !plan
    ? ''
    : monthlyBudget <= 0
      ? 'Set a budget to get a daily plan.'
      : !plan.current
        ? plan.left >= 0
          ? `${money(plan.left)} left over that month.`
          : `${money(-plan.left)} over budget that month.`
        : plan.left < 0
          ? `Budget used up, with ${plan.daysLeft} ${plan.daysLeft === 1 ? 'day' : 'days'} to go.`
          : `${money(plan.perDayLeft)} a day keeps you on budget for ${plan.daysLeft === 1 ? 'the last day' : `the ${plan.daysLeft} days left`}.`;

  // Nothing logged at all: no band of zeros, no filters for nothing. Just the way to begin.
  const blank = expenses.length === 0;
  // A stretch with nothing in it has no chart. While something narrows the list the chart
  // stays, so the search field doesn't move under the finger.
  const charted = base.length > 0 || narrowed;

  const listHeader = blank ? undefined : (
    <View style={[styles.headerStack, finding && styles.finding]}>
      {!finding && (
        <Animated.View style={[styles.bandOut, cardStyle]}>
          <Canopy tone="money">
            <View style={styles.summaryTop}>
              <View style={{ flex: 1 }}>
                <View style={styles.summaryHead}>
                  <Text style={styles.summaryLabel} numberOfLines={2}>
                    Spent {periodLabel}
                    {place ? ` at ${place.name}` : ''}
                    {category ? ` on ${CATEGORIES[category].label.toLowerCase()}` : ''}
                  </Text>
                  {filtered.length > 0 && (
                    <Text style={styles.totalSub}>
                      {filtered.length} {filtered.length === 1 ? 'entry' : 'entries'}
                    </Text>
                  )}
                </View>
                <FitNumber value={total} format={figureFor(total, currency)} style={styles.total} maxFontSizeMultiplier={1.3} />
              </View>
              {!bigText && <Squirrel size={54} hopSignal={`${period}-${placeId}-${category}`} />}
            </View>
            {plan && <Text style={styles.planLine}>{planLine}</Text>}
            {/* Glide a finger along it to read any day (or month). */}
            {charted && (
              <View style={styles.chart}>
                <ScrubChart
                  key={`${period}-${ym.y}-${ym.m}-${today}`}
                  points={series.points}
                  start={series.start}
                  axis={series.axis}
                  money={money}
                />
              </View>
            )}
          </Canopy>
        </Animated.View>
      )}

      <Animated.View style={[styles.search, searchStyle]}>
        <Feather name="search" size={16} color={tone.soft} />
        <TextInput
          ref={field}
          value={query}
          onChangeText={setQuery}
          placeholder="Search title, place or category"
          placeholderTextColor={tone.soft}
          style={styles.searchInput}
          returnKeyType="search"
          accessibilityLabel="Search title, place or category"
          autoCorrect={false}
        />
        {query.length > 0 && (
          <Pressable onPress={() => setQuery('')} style={styles.searchClear} accessibilityRole="button" accessibilityLabel="Clear search">
            <Feather name="x" size={17} color={tone.ink} />
          </Pressable>
        )}
      </Animated.View>

      <Animated.View style={[styles.pills, filtersStyle]}>
        <Pill
          icon="calendar"
          label={period === 'week' ? 'Last 7 days' : period === 'all' ? 'All time' : thisMonth ? `This month` : monthTitle}
          strong
          onPress={() => setPicking(true)}
        />
        <Pill
          icon="map-pin"
          label={place ? place.name : 'Place'}
          dot={place ? placeFill(place) : undefined}
          picked={!!place}
          disabled={shownPlaces.length === 0 && !place}
          onPress={() => setDrawer(true)}
          onClear={() => setPlaceId(null)}
        />
      </Animated.View>
      {(parts.length > 1 || !!category) && (
        <Animated.View style={filtersStyle}>
          <CategorySplit parts={parts} money={money} selected={category} onPick={(c) => setCategory(c === category ? null : c)} />
        </Animated.View>
      )}
    </View>
  );

  const empty = blank ? (
    <EmptyState ink={colors.cream} title="No expenses yet" action="Add your first expense" onPress={() => openPage('/add-expense')} hazel={!bigText} />
  ) : elsewhere > 0 ? (
    <EmptyState ink={colors.cream} title={`Nothing ${periodLabel}`} action={`Show ${elsewhere} from other dates`} icon="calendar" onPress={showAll} />
  ) : narrowed ? (
    <EmptyState ink={colors.cream} title="Nothing found" action={!q ? 'Clear filters' : placeId || category ? 'Clear search and filters' : 'Clear search'} icon="x" onPress={clear} />
  ) : (
    <EmptyState ink={colors.cream} title={`Nothing spent ${periodLabel}`} action="Show all time" icon="layers" onPress={showAll} />
  );

  return (
    <View style={[styles.root, !isOpen && OUT_OF_REACH]}>
      <PanelSwipe mode="close">
        <Animated.View style={[styles.header, { backgroundColor: tone.bg, paddingTop: insets.top + 8 }, blank && styles.headerRounded, headerStyle]}>
          <Pressable onPress={close} style={[styles.round, { backgroundColor: tone.wash }]} accessibilityRole="button" accessibilityLabel="Back to Money">
            <Feather name="chevron-left" size={20} color={tone.ink} />
          </Pressable>
          <Pressable
            style={{ flex: 1 }}
            // Tapping the bar brings the filters back.
            onPress={() => list.current?.getScrollResponder()?.scrollTo({ y: 0, animated: true })}
            accessibilityRole="header"
            accessibilityHint={scrolled ? 'Scrolls back to the filters' : undefined}
          >
            {scrolled ? (
              <Animated.Text
                key="sum"
                entering={FadeIn.duration(160)}
                style={styles.kickerStrong}
                numberOfLines={1}
              >
                {money(total)} · {filterSummary}
              </Animated.Text>
            ) : null}
            <Text style={styles.title}>All entries</Text>
          </Pressable>
          {/* With nothing logged yet, the button in the middle is the way to add. */}
          {!blank && (
            <Pressable
              onPress={() => openPage('/add-expense')}
              style={[styles.round, styles.add]}
              accessibilityRole="button"
              accessibilityLabel="Add expense"
            >
              <Feather name="plus" size={20} color={colors.onHoney} />
            </Pressable>
          )}
        </Animated.View>
      </PanelSwipe>

      <PanelSwipe mode="close" style={{ flex: 1 }}>
        <SectionList
          ref={list}
          sections={sections}
          keyExtractor={(e) => e.id}
          stickySectionHeadersEnabled={false}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          // Room at the end for the undo bar.
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 92 }]}
          scrollEventThrottle={32}
          onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 170)}
          ListHeaderComponent={listHeader}
          renderSectionHeader={({ section }) => (
            <DayHead day={section} money={money} />
          )}
          renderItem={({ item }) => (
            <View>
              {/* A swipe to the right goes back to Money, wherever it starts. */}
              <View style={styles.bleed}>
                <SwipeRow ground={wood().hill} left={{ label: 'Delete', icon: 'trash-2', look: 'danger', onCommit: () => afterSwipe(() => removeExpense(item)) }}>
                  <View style={styles.item}>
                    <ExpenseRow e={item} place={item.placeId ? placeById.get(item.placeId) : undefined} money={money} />
                  </View>
                </SwipeRow>
              </View>
            </View>
          )}
          ListEmptyComponent={<View style={blank ? styles.emptyBlank : styles.empty}>{empty}</View>}
          ListFooterComponent={
            filtered.length > 0 && elsewhere > 0 ? (
              <Pressable onPress={showAll} style={({ pressed }) => [styles.more, pressed && { opacity: 0.55 }]} accessibilityRole="button">
                <Text style={styles.moreText}>{elsewhere} more from other dates</Text>
                <Text style={styles.moreShow}>Show</Text>
              </Pressable>
            ) : undefined
          }
        />
      </PanelSwipe>

      {picking && (
        <BottomDrawer title="Show" subtitle="A stretch of time, or any month of any year" onClosed={() => setPicking(false)}>
          {(close) => (
            <>
              <OptionRow
                lead={<IconBadge icon="clock" color={colors.acorn} />}
                label="Last 7 days"
                selected={period === 'week'}
                onPress={() => {
                  setPeriod('week');
                  close();
                }}
              />
              <OptionRow
                lead={<IconBadge icon="layers" color={colors.acorn} />}
                label="All time"
                meta={`${expenses.length} ${expenses.length === 1 ? 'entry' : 'entries'}`}
                selected={period === 'all'}
                onPress={() => {
                  setPeriod('all');
                  close();
                }}
              />
              <DrawerSection title="Pick a month" />
              <MonthCalendar
                selected={period === 'month' ? ym : null}
                totals={monthTotals}
                money={money}
                onPick={(y, m) => {
                  setPeriod('month');
                  setYm({ y, m });
                  close();
                }}
              />
            </>
          )}
        </BottomDrawer>
      )}

      {drawer && (
        <PickerDrawer
          title="Places"
          subtitle={`Where you spent ${periodLabel}`}
          allLabel="All places"
          allMeta={money(placeSum)}
          allIcon="map"
          options={placeOptions}
          selected={placeId}
          onSelect={setPlaceId}
          onClosed={() => setDrawer(false)}
        />
      )}
    </View>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Month-and-year picker: step through years with the arrows, tap a month. Months with
 * entries show their total; months that haven't happened yet can't be picked.
 */
function MonthCalendar({
  selected,
  totals,
  money,
  onPick,
}: {
  selected: { y: number; m: number } | null;
  totals: Map<string, { total: number; count: number }>;
  money: (n: number) => string;
  onPick: (y: number, m: number) => void;
}) {
  const now = new Date();
  const [year, setYear] = useState(selected?.y ?? now.getFullYear());
  const go = (by: number) => {
    haptics.tick();
    setYear((y) => Math.min(now.getFullYear(), Math.max(2000, y + by)));
  };
  return (
    <View style={styles.cal}>
      <View style={styles.calHead}>
        <Pressable onPress={() => go(-1)} style={styles.calNav} accessibilityRole="button" accessibilityLabel={`Year ${year - 1}`}>
          <Feather name="chevron-left" size={18} color={colors.ink} />
        </Pressable>
        <Text style={styles.calYear} accessibilityRole="header">
          {year}
        </Text>
        <Pressable
          onPress={() => go(1)}
          disabled={year >= now.getFullYear()}
          style={[styles.calNav, year >= now.getFullYear() && { opacity: 0.35 }]}
          accessibilityRole="button"
          accessibilityLabel={`Year ${year + 1}`}
        >
          <Feather name="chevron-right" size={18} color={colors.ink} />
        </Pressable>
      </View>
      <View style={styles.calGrid}>
        {MONTHS.map((name, m) => {
          const future = year === now.getFullYear() && m > now.getMonth();
          const on = selected?.y === year && selected.m === m;
          const isNow = year === now.getFullYear() && m === now.getMonth();
          const t = totals.get(`${year}-${m}`);
          const full = new Date(year, m, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
          return (
            <View key={name} style={styles.calCell}>
              <Pressable
                onPress={() => {
                  haptics.tick();
                  onPick(year, m);
                }}
                disabled={future}
                style={({ pressed }) => [
                  styles.calMonth,
                  isNow && styles.calNow,
                  on && styles.calOn,
                  future && { opacity: 0.35 },
                  pressed && { transform: [{ scale: 0.96 }] },
                ]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: future }}
                accessibilityLabel={`${full}${t ? `, ${money(t.total)} spent in ${t.count} ${t.count === 1 ? 'entry' : 'entries'}` : ', no entries'}`}
              >
                <Text style={[styles.calName, on && { color: colors.cream }]}>{name}</Text>
                <Text style={[styles.calTotal, on && { color: colors.cream, opacity: 0.85 }]} numberOfLines={1}>
                  {t ? money(t.total) : future ? '' : '–'}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** A compact control: opens a drawer; when something is picked it fills in and gets an x to clear. */
function Pill({
  icon,
  label,
  dot,
  picked,
  strong,
  disabled,
  onPress,
  onClear,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  label: string;
  /** Colour dot shown in place of the icon when picked. */
  dot?: string;
  picked?: boolean;
  /** The main pill (period): always filled. */
  strong?: boolean;
  disabled?: boolean;
  onPress: () => void;
  onClear?: () => void;
}) {
  const on = picked || strong;
  const clearable = picked && onClear;
  return (
    <View style={[styles.pill, on && styles.pillOn, disabled && { opacity: 0.45 }]}>
      <Pressable
        onPress={() => {
          haptics.tick();
          onPress();
        }}
        disabled={disabled}
        hitSlop={PILL_SLOP}
        style={({ pressed }) => [styles.pillMain, clearable && styles.pillPicked, pressed && { opacity: 0.6 }]}
        accessibilityRole="button"
        accessibilityLabel={`${label}. Opens a list to choose from.`}
      >
        {dot ? <View style={[styles.pillDot, { backgroundColor: dot }]} /> : <Feather name={icon} size={14} color={on ? colors.forest : colors.cream} />}
        <Text style={[styles.pillText, on && styles.pillTextOn]} numberOfLines={1}>
          {label}
        </Text>
        {!clearable && <Feather name="chevron-down" size={14} color={on ? colors.forest : colors.cream} />}
      </Pressable>
      {clearable && (
        <Pressable
          onPress={() => {
            haptics.tick();
            onClear();
          }}
          hitSlop={PILL_SLOP}
          style={styles.pillClear}
          accessibilityRole="button"
          accessibilityLabel={`Clear ${label}`}
        >
          <Feather name="x" size={14} color={colors.forest} />
        </Pressable>
      )}
    </View>
  );
}

/**
 * In a browser the rows that can be swiped take clicks even while the panel is away, over
 * Money's own rows (their gesture turns pointer events back on). Phones leave them alone.
 */
const OUT_OF_REACH = Platform.OS === 'web' ? ({ visibility: 'hidden' } as object) : undefined;

/** Drawn 40 high, 48 to press; the rows of pills are 8 apart. */
const PILL_SLOP = { top: 4, bottom: 4 };

const styles = themed((colors) => {
  const w = wood();
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: w.hill },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  kickerStrong: { fontFamily: fonts.semibold, fontSize: 13, color: colors.honey },
  title: { fontFamily: fonts.displaySoft, fontSize: 26, lineHeight: 32, color: colors.cream },
  headerRounded: { borderBottomLeftRadius: 34, borderBottomRightRadius: 34, borderCurve: 'continuous' },
  round: {
    width: touch.min,
    height: touch.min,
    borderRadius: touch.min / 2,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: { backgroundColor: colors.honey },

  headerStack: { gap: 12 },
  finding: { paddingTop: 16 },
  bandOut: { marginHorizontal: -20 },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  summaryHead: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  summaryLabel: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: toneOf('money').soft },
  total: { fontFamily: fonts.bold, letterSpacing: -1.4, fontSize: 44, lineHeight: 52, color: colors.cream, marginTop: 4 },
  totalSub: { ...type.chip, color: toneOf('money').soft },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: w.wash,
    borderRadius: 26,
    paddingLeft: 18,
    minHeight: touch.field,
  },
  searchClear: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  chart: { marginTop: 16 },
  searchInput: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: w.ink, paddingVertical: 8, paddingRight: 12 },

  cal: { paddingHorizontal: 4, paddingBottom: 8, gap: 10 },
  calHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  calNav: {
    width: touch.min,
    height: touch.min,
    borderRadius: touch.min / 2,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calYear: { fontFamily: fonts.bold, letterSpacing: -0.6, fontSize: 22, color: colors.ink },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  calCell: { width: '25%', padding: 4 },
  calMonth: {
    minHeight: 62,
    borderRadius: 20,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  calNow: { borderColor: colors.honey },
  calOn: { backgroundColor: colors.forest, borderColor: colors.forest },
  calName: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  calTotal: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: touch.chip,
    borderRadius: 20,
    backgroundColor: w.wash,
    maxWidth: '100%',
  },
  pillMain: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11 },
  pillPicked: { paddingRight: 0 },
  pillClear: { width: 38, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: colors.cream },
  pillDot: { width: 12, height: 12, borderRadius: 6 },
  pillText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 13.5, color: w.ink },
  pillTextOn: { color: colors.forest },
  planLine: { fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: toneOf('money').soft, marginTop: 8 },
  optionLead: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },

  list: { paddingHorizontal: 20 },
  // Rows sit straight on the ground, a hairline between one and the next.
  // They reach the edges, and so does what a swipe uncovers.
  bleed: { marginHorizontal: -20 },
  item: { paddingHorizontal: 20 },
  empty: { paddingTop: 12 },
  emptyBlank: { paddingTop: 96 },
  more: { minHeight: touch.min, marginTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  moreText: { fontFamily: fonts.medium, fontSize: 14, color: w.soft },
  moreShow: { fontFamily: fonts.bold, fontSize: 14, color: colors.honey },
  });
});
