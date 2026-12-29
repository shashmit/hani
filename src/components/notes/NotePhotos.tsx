import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PillButton } from '@/components/ui/PillButton';
import { photoUri } from '@/lib/photos';
import { fonts, themed, touch } from '@/theme';

/** Phone: the photos in a note. One has the width of the page, more are a row to flick through. */
export function NotePhotos({ names, onRemove }: { names: string[]; onRemove: (name: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const uri = open && photoUri(open);
  const photo = (name: string) => {
    const at = photoUri(name);
    const style = names.length === 1 ? styles.one : styles.some;
    if (!at) {
      return (
        <View key={name} style={[styles.photo, style, styles.away]}>
          <Text style={styles.awayText}>This photo is on another device</Text>
        </View>
      );
    }
    return (
      <Pressable key={name} onPress={() => setOpen(name)} accessibilityRole="button" accessibilityLabel="Photo, tap to see it whole">
        <Image source={{ uri: at }} style={[styles.photo, style]} resizeMode="cover" />
      </Pressable>
    );
  };
  if (!names.length) return null;
  return (
    <View style={styles.root}>
      {names.length === 1 ? (
        photo(names[0])
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.row}>
          {names.map(photo)}
        </ScrollView>
      )}
      {open && uri && (
        <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(null)}>
          <SafeAreaView style={styles.viewer}>
            <Image source={{ uri }} style={styles.whole} resizeMode="contain" />
            <Pressable onPress={() => setOpen(null)} style={styles.close} accessibilityRole="button" accessibilityLabel="Close the photo">
              <Feather name="x" size={22} color="#FFF4DF" />
            </Pressable>
            <PillButton
              label="Remove from note"
              icon="trash-2"
              variant="glass"
              onPress={() => {
                setOpen(null);
                onRemove(open);
              }}
              style={styles.remove}
            />
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
}

const styles = themed((colors) =>
  StyleSheet.create({
    root: { marginTop: 18 },
    scroll: { flexGrow: 0, marginHorizontal: -22 },
    row: { gap: 10, paddingHorizontal: 22 },
    photo: { borderRadius: 18, borderCurve: 'continuous', backgroundColor: colors.chip },
    one: { width: '100%', height: 280 },
    some: { width: 180, height: 220 },
    away: { alignItems: 'center', justifyContent: 'center', padding: 16, height: 120 },
    awayText: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.inkSoft, textAlign: 'center' },
    viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' },
    whole: { flex: 1 },
    close: { position: 'absolute', top: 48, right: 16, width: touch.min, height: touch.min, borderRadius: touch.min / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
    remove: { alignSelf: 'center', marginVertical: 16 },
  }),
);
