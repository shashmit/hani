import { Feather } from '@expo/vector-icons';
import { Fragment, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { DeskButton, DeskEmpty, DeskIconButton, DeskSelect } from '@/components/desktop/controls';
import { DeskRow, useDeskList } from '@/components/desktop/DeskList';
import { DeskSplit, showSide } from '@/components/desktop/DeskSplit';
import { BLEED, deskType, PAGE_PAD } from '@/components/desktop/frame';
import { ScrubChart } from '@/components/ScrubChart';
import type { MenuEntry } from '@/lib/deskMenu';
import { addDays, dateKey, dayLabel, formatMoney, isSameMonth, keyToDate } from '@/lib/format';
import { spendingSeries, type ScrubPoint } from '@/lib/spendingSeries';
import { useGrowing } from '@/lib/useGrowing';
import { useToday } from '@/lib/useToday';
import { useDesk, useDeskSignal } from '@/store/desk';
import { CATEGORIES, placeFill, useExpenses, type CategoryId, type Expense } from '@/store/expenses';
import { themed } from '@/theme';

import { categoryItems, expenseMenu, removeExpense } from './expenseActions';
import { ExpenseAddLine } from './ExpenseAddLine';
import { ExpenseInspector } from './ExpenseInspector';
import { MoneyOverview } from './MoneyOverview';

type Month = { y: number; m: number };
/** `month: null` is this month, whichever that is. */
type Period = { kind: 'week' } | { kind: 'all' } | { kind: 'month'; month: Month | null };

const WEEK = 'Last 7 days';
const ALL = 'All time';
/** Narrower than this, the list drops its category column (the icon says it too). */
const ROOMY = 620;

const monthOf = (ts: number): Month => ({ y: new Date(ts).getFullYear(), m: new Date(ts).getMonth() });
const monthTitle = ({ y, m }: Month) => new Date(y, m, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const dayId = (day: string) => `money-day-${day}`;
const entries = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

/** Desktop Money: one figure, one add line, one list, and the budget or the selected entry beside it. */
export function MoneyDesk() {
  const { expenses, places, currency, monthlyBudget } = useExpenses();
  const placeId = useDesk((s) => s.placeId);
  const query = useDesk((s) => s.query.money ?? '').trim();
  const selected = useDesk((s) => s.selected.money ?? null);
  const { setPlaceId, setQuery, signal } = useDesk.getState();
  const today = useToday();

  const [period, setPeriod] = useState<Period>({ kind: 'month', month: null });
  const [category, setCategory] = useState<CategoryId | null>(null);
  const [hovered, setHovered] = useState<ScrubPoint | null>(null);
  const [width, setWidth] = useState(0);

  const money = (n: number) => formatMoney(n, currency);
  const thisMonth = monthOf(keyToDate(today).getTime());
  const month = period.kind === 'month' ? (period.month ?? thisMonth) : thisMonth;
  const y = Math.floor((month.y * 12 + month.m) / 12);
  const m = (month.y * 12 + month.m) % 12;
  const isNow = y === thisMonth.y && m === thisMonth.m;
  const toMonth = (to: Month) => {
    setPeriod({ kind: 'month', month: to.y === thisMonth.y && to.m === thisMonth.m ? null : to });
    setHovered(null);
  };
  const place = places.find((p) => p.id === placeId);

  // Everything the filters let through, of any date; then the part in this period.
  const matching = useMemo(() => {
    const q = query.toLowerCase();
    const names = new Map(places.map((p) => [p.id, p.name]));
    return expenses
      .filter((e) => {
        if (placeId && e.placeId !== placeId) return false;
        if (category && e.category !== category) return false;
        if (!q) return true;
        return [e.title, CATEGORIES[e.category].label, names.get(e.placeId ?? '') ?? '', String(e.amount)].some((t) => t.toLowerCase().includes(q));
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [expenses, places, placeId, category, query]);
  const shown = useMemo(() => {
    if (period.kind === 'all') return matching;
    if (period.kind === 'month') return matching.filter((e) => isSameMonth(e.createdAt, new Date(y, m, 1)));
    const from = keyToDate(addDays(today, -6)).getTime();
    return matching.filter((e) => e.createdAt >= from);
  }, [matching, period.kind, y, m, today]);

  const days = useMemo(() => {
    const map = new Map<string, { key: string; /** Its first entry's place in the list. */ start: number; total: number; items: Expense[] }>();
    for (const [i, e] of shown.entries()) {
      const key = dateKey(new Date(e.createdAt));
      const day = map.get(key) ?? { key, start: i, total: 0, items: [] };
      day.total += e.amount;
      day.items.push(e);
      map.set(key, day);
    }
    return [...map.values()];
  }, [shown]);
  const total = shown.reduce((sum, e) => sum + e.amount, 0);
  const series = useMemo(() => spendingSeries(shown, period.kind, { y, m }, keyToDate(today)), [shown, period.kind, y, m, today]);
  const placeById = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);

  // ---- The list ----

  const ids = useMemo(() => shown.map((e) => e.id), [shown]);
  const { limit, reach, onScroll } = useGrowing(ids.length, `${period.kind}-${y}-${m}-${placeId}-${category}-${query}`);
  const find = (id: string) => expenses.find((e) => e.id === id);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  /** Once what is asked for has been drawn. */
  const soon = (run: () => void) => requestAnimationFrame(() => requestAnimationFrame(run));
  const showRow = (id: string) => soon(() => document.getElementById(`desk-money-${id}`)?.scrollIntoView({ block: 'nearest' }));

  const list = useDeskList({
    block: 'money',
    ids,
    label: 'Entries',
    onOpen: (id) => signal('edit', 'money', id),
    onSpace: showSide,
    onDelete: (id) => {
      const e = find(id);
      if (e) removeExpense(e);
    },
    onMenu: (id, at) => {
      const e = find(id);
      if (e) expenseMenu(e, at);
    },
    onReveal: (id) => {
      reach(ids.indexOf(id));
      showRow(id);
    },
  });

  useDeskSignal('reveal', 'money', (id) => {
    const e = id && find(id);
    if (!e) return;
    toMonth(monthOf(e.createdAt));
    setCategory(null);
    if (placeId && e.placeId !== placeId) setPlaceId(null);
  });

  /** Whether an entry like this is in the list as it is. */
  const shows = (e: Pick<Expense, 'createdAt' | 'placeId' | 'category'>) => {
    if (query || (placeId && e.placeId !== placeId) || (category && e.category !== category)) return false;
    if (period.kind === 'all') return true;
    if (period.kind === 'month') return isSameMonth(e.createdAt, new Date(y, m, 1));
    return dateKey(new Date(e.createdAt)) >= addDays(today, -6);
  };

  /** A bar was pressed: its day in the list, or its month. */
  const pick = (p: ScrubPoint) => {
    const [py, pm, pd] = p.key.split('-').map(Number);
    if (pd === undefined) return toMonth({ y: py, m: pm });
    const key = dateKey(new Date(py, pm, pd));
    const day = days.find((d) => d.key === key);
    if (!day) return;
    reach(day.start);
    soon(() => {
      const head = document.getElementById(dayId(key));
      if (head) scroller.current?.scrollTo({ y: head.offsetTop, animated: false });
    });
  };

  // ---- The controls over it ----

  const periodItems = (): MenuEntry[] => {
    const totals = new Map<string, { month: Month; total: number }>();
    totals.set(`${thisMonth.y}-${thisMonth.m}`, { month: thisMonth, total: 0 });
    for (const e of expenses) {
      const at = monthOf(e.createdAt);
      const key = `${at.y}-${at.m}`;
      const row = totals.get(key) ?? { month: at, total: 0 };
      row.total += e.amount;
      totals.set(key, row);
    }
    const months = [...totals.values()].sort((a, b) => b.month.y - a.month.y || b.month.m - a.month.m);
    return [
      { label: WEEK, checked: period.kind === 'week', onPress: () => setPeriod({ kind: 'week' }) },
      { label: ALL, checked: period.kind === 'all', onPress: () => setPeriod({ kind: 'all' }) },
      'separator',
      ...months.map(({ month: at, total: sum }) => ({
        label: monthTitle(at),
        meta: money(sum),
        checked: period.kind === 'month' && at.y === y && at.m === m,
        onPress: () => toMonth(at),
      })),
    ];
  };
  const periodName = period.kind === 'week' ? WEEK : period.kind === 'all' ? ALL : monthTitle(month);
  const step = (by: number) => {
    const d = new Date(y, m + by, 1);
    toMonth({ y: d.getFullYear(), m: d.getMonth() });
  };
  const clear = () => {
    setQuery('money', '');
    setPlaceId(null);
    setCategory(null);
  };

  const narrowed = !!placeId || !!category || !!query;
  const left = monthlyBudget - total;
  /** Wide enough for the longest amount, so none is ever cut short. */
  const amountW = useMemo(() => Math.max(96, ...shown.map((e) => Math.ceil(formatMoney(e.amount, currency).length * 8))), [shown, currency]);
  const roomy = width === 0 || width >= ROOMY;
  const current = selected && ids.includes(selected) ? find(selected) : undefined;
  /** The first ever: the chart would only be an empty line. */
  const fresh = expenses.length === 0;

  const empty = () => {
    if (fresh) return <DeskEmpty text="No spending yet. Type an amount above to start." hazel={72} />;
    if (narrowed) {
      const what = query ? `“${query}”` : [category && CATEGORIES[category].label, place?.name].filter(Boolean).join(' at ');
      const where = period.kind === 'month' ? ` in ${monthTitle(month)}` : period.kind === 'week' ? ' in the last 7 days' : '';
      const elsewhere = matching.length;
      return (
        <DeskEmpty
          text={`Nothing matches ${what}${where}.`}
          action={
            elsewhere > 0
              ? { label: `Show ${elsewhere} from other dates`, onPress: () => setPeriod({ kind: 'all' }) }
              : { label: 'Clear', onPress: clear }
          }
        />
      );
    }
    if (period.kind === 'week') return <DeskEmpty text="Nothing spent in the last 7 days." action={{ label: 'Go to this month', onPress: () => toMonth(thisMonth) }} />;
    return <DeskEmpty text={`Nothing spent in ${monthTitle(month)}.`} action={isNow ? undefined : { label: 'Go to this month', onPress: () => toMonth(thisMonth) }} />;
  };

  return (
    <DeskSplit side={current ? <ExpenseInspector key={current.id} e={current} /> : <MoneyOverview month={month} />}>
      <View style={styles.top} onLayout={(e) => setWidth(e.nativeEvent.layout.width - 2 * PAGE_PAD)}>
        <View style={styles.bar}>
          <View style={styles.period}>
            {period.kind === 'month' && <DeskIconButton icon="chevron-left" label="Previous month" onPress={() => step(-1)} />}
            <DeskSelect plain label="Period" value={periodName} items={periodItems} />
            {period.kind === 'month' && !isNow && <DeskIconButton icon="chevron-right" label="Next month" onPress={() => step(1)} />}
          </View>
          {places.length > 0 && (
            <DeskSelect
              label="Place"
              dot={place && placeFill(place)}
              value={place?.name}
              onClear={() => setPlaceId(null)}
              items={() => places.map((p) => ({ label: p.name, dot: placeFill(p), checked: p.id === placeId, onPress: () => setPlaceId(p.id) }))}
            />
          )}
          <DeskSelect
            label="Category"
            dot={category ? CATEGORIES[category].color : undefined}
            value={category ? CATEGORIES[category].label : undefined}
            onClear={() => setCategory(null)}
            items={() => categoryItems(category, setCategory)}
          />
        </View>

        <View style={[styles.figureRow, fresh && styles.figureAlone]}>
          <Text style={styles.figure}>{money(total)}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {shown.length > 0 ? `spent, ${entries(shown.length)}` : 'spent'}
          </Text>
          {hovered ? (
            <Text style={styles.aside} numberOfLines={1}>
              {hovered.label} <Text style={styles.asideStrong}>{hovered.value > 0 ? money(hovered.value) : 'nothing spent'}</Text>
            </Text>
          ) : (
            period.kind === 'month' &&
            !narrowed &&
            monthlyBudget > 0 && (
              <Text style={[styles.aside, left < 0 && styles.danger]} numberOfLines={1}>
                <Text style={[styles.asideStrong, left < 0 && styles.danger]}>{money(Math.abs(left))}</Text> {left < 0 ? 'over' : 'left of'} {money(monthlyBudget)}
              </Text>
            )
          )}
        </View>

        {!fresh && (
          <View style={styles.chart}>
            <ScrubChart compact {...series} start={period.kind === 'month' && !isNow ? -1 : series.start} money={money} onHover={setHovered} onPick={pick} />
          </View>
        )}
        <ExpenseAddLine filter={placeId} shows={shows} onAdded={showRow} />
      </View>

      <ScrollView ref={scroller} style={styles.scroll} contentContainerStyle={styles.page} onScroll={onScroll} scrollEventThrottle={50}>
        {shown.length === 0 && empty()}
        <View {...list.listProps} style={styles.list}>
          {days.map((day) => {
            const { start } = day;
            if (start >= limit) return null;
            return (
              <Fragment key={day.key}>
                <View id={dayId(day.key)} style={styles.day}>
                  <Text style={styles.dayText}>{dayLabel(day.items[0].createdAt)}</Text>
                  {day.items.length > 1 && <Text style={[styles.dayText, styles.tabular]}>{money(day.total)}</Text>}
                </View>
                {day.items.slice(0, limit - start).map((e) => {
                  const cat = CATEGORIES[e.category];
                  const at = e.placeId ? placeById.get(e.placeId) : undefined;
                  return (
                    <DeskRow key={e.id} {...list.row(e.id)} style={ROW} label={`${e.title}, ${money(e.amount)}, ${at ? `${at.name}, ` : ''}${cat.label}`}>
                      {({ selected: on }) => (
                        <>
                          <Feather name={cat.icon} size={15} color={cat.color} />
                          <Text style={styles.title} numberOfLines={1}>
                            {e.title}
                          </Text>
                          {roomy && (
                            <Text style={[styles.category, on && styles.onSel]} numberOfLines={1}>
                              {cat.label}
                            </Text>
                          )}
                          <Text style={[styles.place, on && styles.onSel]} numberOfLines={1}>
                            {at?.name ?? ''}
                          </Text>
                          <Text style={[styles.amount, { width: amountW }]} numberOfLines={1}>
                            {money(e.amount)}
                          </Text>
                        </>
                      )}
                    </DeskRow>
                  );
                })}
              </Fragment>
            );
          })}
          {/* A search that also finds something in other months must not look complete. */}
          {!!query && shown.length > 0 && matching.length > shown.length && limit >= shown.length && (
            <View style={styles.more}>
              <Text style={styles.moreText}>{matching.length - shown.length} more from other dates</Text>
              <DeskButton label="Show" onPress={() => setPeriod({ kind: 'all' })} />
            </View>
          )}
        </View>
      </ScrollView>
    </DeskSplit>
  );
}

/** Day headings are a little under the usual 28, so the list shows a whole month's start. */
const DAY_H = 26;
const ROW = { gap: 10 };

const styles = themed((colors) =>
  StyleSheet.create({
    top: { paddingHorizontal: PAGE_PAD, paddingTop: 12, paddingBottom: 4 },
    bar: { height: 28, flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: -BLEED, zIndex: 1 },
    period: { flex: 1, flexDirection: 'row' },
    figureRow: { height: 40, flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingTop: 5 },
    // Without the chart under it.
    figureAlone: { marginBottom: 8 },
    figure: { ...deskType.figure, color: colors.ink },
    meta: { ...deskType.meta, flex: 1, minWidth: 0, color: colors.inkSoft },
    aside: { ...deskType.meta, flexShrink: 0, fontVariant: ['tabular-nums'], color: colors.inkSoft },
    asideStrong: { fontFamily: deskType.head.fontFamily, color: colors.ink },
    danger: { color: colors.danger },
    chart: { height: 76, paddingTop: 6 },

    scroll: { flex: 1 },
    // Room for the last row to clear the undo message.
    page: { flexGrow: 1, paddingHorizontal: PAGE_PAD, paddingBottom: 64 },
    list: { flexGrow: 1 },
    // Stays at the top while its day scrolls by. It covers the rows' bleed too.
    day: {
      height: DAY_H,
      flexDirection: 'row',
      alignItems: 'flex-end',
      paddingBottom: 3,
      justifyContent: 'space-between',
      marginHorizontal: -BLEED,
      paddingHorizontal: BLEED,
      backgroundColor: colors.ground,
      position: 'sticky' as 'relative',
      top: 0,
      zIndex: 1,
    },
    more: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
    moreText: { ...deskType.row, color: colors.inkSoft },
    dayText: { ...deskType.head, color: colors.inkSoft },
    tabular: { fontVariant: ['tabular-nums'] },
    title: { ...deskType.row, flex: 1, minWidth: 0, color: colors.ink },
    category: { ...deskType.meta, width: 94, color: colors.muted },
    place: { ...deskType.meta, width: 110, color: colors.muted },
    onSel: { color: colors.inkSoft },
    amount: { ...deskType.rowStrong, flexShrink: 0, textAlign: 'right', fontVariant: ['tabular-nums'], color: colors.ink },
  }),
);
