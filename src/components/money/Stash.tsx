import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { AcornHeap } from '@/components/acorns/AcornHeap';
import { acornsLeft, acornWorth } from '@/components/acorns/heap';
import { CaptureButtons } from '@/components/assist/CaptureButtons';
import { Bubble } from '@/components/mascot/Bubble';
import { Squirrel } from '@/components/mascot/Squirrel';
import { FitNumber } from '@/components/ui/FitNumber';
import { useAbilities } from '@/lib/assist/useAssist';
import { formatFigure, type Currency } from '@/lib/format';
import { openPage } from '@/lib/openPage';
import { useBigText } from '@/lib/useBigText';
import { colors, fonts, themed } from '@/theme';

import { symbolOf } from './expenseActions';
import { figureFor } from './phone';
import { wood } from './wood';

type Month = {
  currency: Currency;
  name: string;
  count: number;
  spent: number;
  left: number;
  monthlyBudget: number;
  daily: { days: number; amount: number };
};

const toBudget = () => openPage('/budget');
const scan = (by: 'photo' | 'library' | 'voice') => () => openPage({ pathname: '/add-expense', params: { by } });

/**
 * Phone: how the month stands, as Hazel would show it. What is left of the budget lies on the
 * hill in acorns, each worth the same round amount, and goes down as it is spent.
 */
export function Stash({ month }: { month: Month }) {
  const { currency, name, count, spent, left, monthlyBudget, daily } = month;
  const can = useAbilities();
  const big = useBigText();
  const figure = (n: number) => formatFigure(n, currency);

  const budgeted = monthlyBudget > 0;
  const over = budgeted && left < 0;
  const shown = budgeted ? Math.abs(left) : spent;
  const worth = acornWorth(monthlyBudget);
  const line = !budgeted
    ? `spent in ${name}`
    : over
      ? `over your ${name} budget`
      : left === 0
        ? `left for ${name}`
        : daily.days === 1
          ? `left for the last day of ${name}`
          : `left for ${name}, so ${figure(daily.amount)} a day`;

  const scene = (
    <>
      <View style={styles.amountRow}>
        {/* The sign is not in the rounded typeface, so it is set apart, smaller. */}
        <Text style={[styles.sign, over && styles.over]} maxFontSizeMultiplier={1.2}>
          {symbolOf(currency)}
        </Text>
        <View style={styles.number}>
          <FitNumber value={shown} format={plain(shown, currency)} style={[styles.amount, over && styles.over]} maxFontSizeMultiplier={1.2} />
        </View>
      </View>
      <Text style={styles.line}>{line}</Text>
      {!big && (
        <View style={styles.scene}>
          <Svg style={styles.hill} width="100%" height={HILL} viewBox="0 0 100 10" preserveAspectRatio="none">
            <Path d="M0 6.5 C 18 1.5 40 0 62 1.6 C 80 3 92 5 100 7.5 L 100 10 L 0 10 Z" fill={wood().hill} />
          </Svg>
          <View style={styles.standing}>
            <View style={styles.heap}>
              {budgeted ? <AcornHeap count={acornsLeft(left, worth)} /> : <Bubble text="Set a budget and I’ll stash it here in acorns" color={colors.cream} ink="#2A1D14" tail="right" />}
            </View>
            <Squirrel size={HAZEL} hopSignal={count} />
          </View>
        </View>
      )}
    </>
  );

  return (
    <View>
      <Pressable
        onPress={toBudget}
        style={({ pressed }) => [styles.sky, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${figure(shown)} ${line}${budgeted ? `. ${figure(spent)} spent of ${figure(monthlyBudget)}` : ''}`}
        accessibilityHint={budgeted ? 'Opens the budget' : 'Sets a budget'}
      >
        {scene}
      </Pressable>
      <View style={styles.ground}>
        {budgeted ? (
          <Text style={styles.key}>
            {over ? `${figure(spent)} spent of ${figure(monthlyBudget)}` : `Each acorn is ${figure(worth)} of your ${figure(monthlyBudget)}`}
          </Text>
        ) : (
          big && (
            <Text style={styles.key} onPress={toBudget} accessibilityRole="button">
              Set a budget
            </Text>
          )
        )}
        <CaptureButtons can={can} onPhoto={scan('photo')} onLibrary={scan('library')} onVoice={scan('voice')} />
      </View>
    </View>
  );
}

/** The figure without its currency sign. */
const plain = (value: number, currency: Currency) => {
  const format = figureFor(value, currency);
  return (n: number) => format(n).replace(/[^\d.,]/g, '');
};

const HILL = 64;
const HAZEL = 124;

const styles = themed((colors) => {
  const w = wood();
  return StyleSheet.create({
    sky: { backgroundColor: w.sky, paddingTop: 6 },
    pressed: { opacity: 0.85 },
    amountRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 5, paddingHorizontal: 20 },
    sign: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, marginTop: 10, color: w.soft },
    number: { flex: 1, minWidth: 0 },
    amount: { fontFamily: fonts.display, fontSize: 72, lineHeight: 80, letterSpacing: -1, color: w.ink },
    // Berry is too dark to read here.
    over: { color: '#FFB4A6' },
    line: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24, color: w.ink, paddingHorizontal: 20 },
    scene: { marginTop: 14, minHeight: HAZEL + 14, justifyContent: 'flex-end' },
    hill: { position: 'absolute', left: 0, right: 0, bottom: -1 },
    standing: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, paddingLeft: 24, paddingRight: 18, paddingBottom: 24 },
    heap: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 6 },
    ground: { backgroundColor: w.hill, paddingHorizontal: 20, gap: 16 },
    key: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: w.soft },
  });
});
