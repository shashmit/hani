import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AcornJar } from '@/components/acorns/AcornJar';
import { DeskEmpty, SideHead } from '@/components/desktop/controls';
import { BLEED, desk, deskType, R } from '@/components/desktop/frame';
import { monthStats } from '@/components/MonthPlan';
import { formatMoney } from '@/lib/format';
import { useDesk } from '@/store/desk';
import { placeFill, spentByPlace, useExpenses } from '@/store/expenses';
import { colors, themed } from '@/theme';

type Hover = { hovered?: boolean };
const openBudget = () => router.push('/budget');

/** The side column with nothing selected: the month's budget, and what each place has left. */
export function MoneyOverview({ month }: { /** The month the list is on. */ month: { y: number; m: number } }) {
  const { expenses, places, monthlyBudget, currency } = useExpenses();
  const { placeId, setPlaceId } = useDesk();
  const { y, m } = month;
  const stats = useMemo(() => monthStats(expenses, monthlyBudget, y, m), [expenses, monthlyBudget, y, m]);
  const spent = useMemo(() => spentByPlace(expenses, new Date(y, m, 1)), [expenses, y, m]);
  const money = (n: number) => formatMoney(n, currency);
  const over = stats.left < 0;
  const name = new Date(y, m, 1).toLocaleDateString('en-US', { month: 'long' });
  const days = stats.daysLeft === 1 ? 'for the last day' : `for the ${stats.daysLeft} days left`;

  return (
    <View>
      {/* A month gone by is named; this month needs no name. Its Edit opens the places too. */}
      <SideHead title={stats.current ? 'Budget' : `${name} budget`} action={monthlyBudget > 0 ? { label: 'Edit', onPress: openBudget } : undefined} />
      {monthlyBudget > 0 ? (
        <View style={styles.budget}>
          <View style={styles.month}>
            <View style={styles.jar}>
              <View style={styles.jarInner}>
                <AcornJar ratio={Math.max(0, stats.left / monthlyBudget)} />
              </View>
            </View>
            <View style={styles.words}>
              <Text style={[styles.page, over && styles.danger]} numberOfLines={1}>
                {over ? `${money(-stats.left)} over` : stats.current ? `${money(stats.perDayLeft)} a day` : `${money(stats.left)} left`}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {over || !stats.current ? `of ${money(monthlyBudget)}` : days}
              </Text>
            </View>
          </View>
          <Bar share={stats.spent / monthlyBudget} color={over ? colors.danger : colors.acorn} height={4} />
        </View>
      ) : (
        <View style={styles.empty}>
          <DeskEmpty text="No monthly budget" action={{ label: 'Set a budget', onPress: openBudget }} />
        </View>
      )}

      <View style={styles.places}>
        <SideHead title="Places" action={places.length > 0 && !(monthlyBudget > 0) ? { label: 'Edit', onPress: openBudget } : undefined} />
        {places.length === 0 && (
          <View style={styles.empty}>
            <DeskEmpty text="Set money aside for somewhere you spend often." action={{ label: 'Add a place', onPress: openBudget }} />
          </View>
        )}
        {places.map((p) => {
          const used = spent[p.id] ?? 0;
          const left = p.amount - used;
          const on = p.id === placeId;
          const text = left < 0 ? `${money(-left)} over` : `${money(left)} left`;
          return (
            <Pressable
              key={p.id}
              onPress={() => setPlaceId(on ? null : p.id)}
              style={({ hovered }: Hover) => [styles.place, hovered && !on && styles.hover, on && styles.on]}
              accessibilityRole="button"
              aria-pressed={on}
              accessibilityLabel={`${p.name}, ${text}. ${on ? 'Shows every place' : 'Shows only this place'}`}
            >
              <View style={styles.placeHead}>
                <View style={[styles.dot, { backgroundColor: placeFill(p) }]} />
                <Text style={styles.name} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={[styles.left, left < 0 && styles.danger]}>{text}</Text>
              </View>
              <Bar share={p.amount > 0 ? used / p.amount : used > 0 ? 1 : 0} color={left < 0 ? colors.danger : placeFill(p)} height={3} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** How much of it is spent. */
function Bar({ share, color, height }: { share: number; color: string; height: number }) {
  return (
    <View style={[styles.track, { height }]}>
      <View style={[styles.fill, { width: `${Math.max(0, Math.min(1, share)) * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

const JAR = 56;
/** The jar is drawn 112 by 132. */
const SCALE = JAR / 112;

const styles = themed((colors) =>
  StyleSheet.create({
    // <DeskEmpty> brings its own room above.
    empty: { marginTop: -14 },
    budget: { gap: 12 },
    month: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    jar: { width: JAR, height: 132 * SCALE },
    jarInner: { width: 112, height: 132, transform: [{ scale: SCALE }], transformOrigin: 'top left' },
    words: { flex: 1, minWidth: 0, gap: 1 },
    page: { ...deskType.page, fontSize: 18, fontVariant: ['tabular-nums'], color: colors.ink },
    meta: { ...deskType.meta, color: colors.inkSoft },
    danger: { color: colors.danger },
    places: { marginTop: 22 },
    place: { height: 44, justifyContent: 'center', gap: 6, marginHorizontal: -BLEED, paddingHorizontal: BLEED, borderRadius: R.row },
    hover: { backgroundColor: desk.hover },
    on: { backgroundColor: desk.selQuiet },
    placeHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    name: { ...deskType.row, flex: 1, minWidth: 0, color: colors.ink },
    left: { ...deskType.meta, fontVariant: ['tabular-nums'], color: colors.inkSoft },
    track: { borderRadius: 2, overflow: 'hidden', backgroundColor: `${colors.ink}1A` },
    fill: { height: '100%', borderRadius: 2 },
  }),
);
