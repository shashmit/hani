import { Feather } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AcornJar } from '@/components/acorns/AcornJar';
import { openPage } from '@/lib/openPage';
import type { Place } from '@/store/expenses';
import { fonts, themed, type } from '@/theme';

import { wood } from './wood';

const SCALE = 0.66;

/** Phone: a jar for every place with its own share of the budget, as full as what is left in it. */
export function PlaceShelf({ places, spent, money }: { places: Place[]; spent: Record<string, number>; money: (n: number) => string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
      {places.map((p) => {
        const left = p.amount - (spent[p.id] ?? 0);
        const over = left < 0;
        return (
          <Pressable
            key={p.id}
            onPress={() => openPage({ pathname: '/budget', params: { place: p.id } })}
            style={({ pressed }) => [styles.place, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${p.name}, ${money(Math.abs(left))} ${over ? 'over' : 'left'} of ${money(p.amount)}`}
          >
            <Jar ratio={p.amount > 0 ? left / p.amount : 0} />
            <Text style={styles.name} numberOfLines={1}>
              {p.name}
            </Text>
            <Text style={[styles.left, over && styles.over]} numberOfLines={1}>
              {money(Math.abs(left))} {over ? 'over' : 'left'}
            </Text>
          </Pressable>
        );
      })}
      <Pressable
        onPress={() => openPage({ pathname: '/budget', params: { place: 'new' } })}
        style={({ pressed }) => [styles.place, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Add place"
      >
        <Jar ratio={0} add />
        <Text style={styles.name}>Add place</Text>
      </Pressable>
    </ScrollView>
  );
}

/** Standing on its length of the shelf; the next one's joins on. */
function Jar({ ratio, add }: { ratio: number; add?: boolean }) {
  return (
    <View style={styles.stand} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[styles.jar, add && styles.empty]}>
        <View style={styles.drawn}>
          <AcornJar ratio={ratio} />
        </View>
        {add && <Feather name="plus" size={24} color="#2A1D14" style={styles.plus} />}
      </View>
      <View style={styles.plank} />
    </View>
  );
}

const styles = themed(() => {
  const w = wood();
  return StyleSheet.create({
    shelf: { flexGrow: 1 },
    place: { width: 124, alignItems: 'center' },
    pressed: { opacity: 0.7 },
    stand: { alignSelf: 'stretch', alignItems: 'center' },
    // Drawn once, at 112 by 132; this is the room it takes at this size.
    jar: { width: 112 * SCALE, height: 132 * SCALE, alignItems: 'center', justifyContent: 'center' },
    empty: { opacity: 0.55 },
    drawn: { width: 112, height: 132, flexShrink: 0, transform: [{ scale: SCALE }] },
    plus: { position: 'absolute', top: '46%' },
    plank: { alignSelf: 'stretch', height: 9, backgroundColor: '#8A5527' },
    name: { ...type.item, fontSize: 15, color: w.ink, marginTop: 10, paddingHorizontal: 8 },
    left: { ...type.numeric, fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: w.soft },
    over: { color: '#FFB4A6' },
  });
});
