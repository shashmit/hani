import { Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { PillButton } from '@/components/ui/PillButton';
import { Field, Sheet, useSheetInput, usePlaceholder } from '@/components/ui/Sheet';
import { haptics } from '@/lib/haptics';
import { useIsDesktop } from '@/lib/useDesktop';
import { joinStash, revealKey, setServer, startStash, useSync } from '@/sync';
import { colors, fonts, themed } from '@/theme';

type IconName = React.ComponentProps<typeof Feather>['name'];

const good = haptics.confirm;
const bad = haptics.reject;
const here = Platform.OS === 'web' ? 'computer' : 'phone';

/**
 * Sync setup, opened from Settings:
 *   /sync            turn sync on (makes a stash key, then shows it)
 *   /sync?mode=join  join a stash from another device with its key
 *   /sync?mode=key   show this device's stash key again
 */
export default function SyncScreen() {
  const placeholder = usePlaceholder();
  const input = useSheetInput();
  const desktop = useIsDesktop();
  const { mode } = useLocalSearchParams<{ mode?: 'join' | 'key' }>();
  const saved = useSync((s) => s.server);
  const [server, setServerText] = useState(saved);
  const [keyText, setKeyText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The key to show: just made, or fetched from the keychain in key mode. */
  const [shown, setShown] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (mode !== 'key') return;
    let live = true;
    revealKey().then((k) => {
      if (!live) return;
      if (k) setShown(k);
      else setError(`The stash key is not on this ${here} any more.`);
    });
    return () => {
      live = false;
    };
  }, [mode]);

  const run = async (work: () => Promise<string | void>) => {
    setBusy(true);
    setError(null);
    try {
      const made = await work();
      good();
      if (typeof made === 'string') setShown(made);
      else router.back();
    } catch (e) {
      bad();
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!shown) return;
    await Clipboard.setStringAsync(shown);
    good();
    setCopied(true);
  };

  // ---- The key itself: after turning on, or when asked for again ----
  if (shown || mode === 'key') {
    return (
      <Sheet
        kicker="Sync"
        title={mode === 'key' ? 'Your stash key' : 'Save your stash key'}
        footer={
          <View style={styles.buttons}>
            <PillButton label={copied ? 'Copied' : 'Copy key'} icon={copied ? 'check' : 'copy'} variant="ghost" disabled={!shown} onPress={copy} style={styles.grow} />
            <PillButton label={mode === 'key' ? 'Done' : "I've saved it"} icon="check" onPress={() => router.back()} style={styles.grow} />
          </View>
        }
      >
        <Text style={styles.lead}>
          {mode === 'key'
            ? 'Type or paste this into hani on another device to join this stash.'
            : 'Sync is on. This key is the only thing that can open your stash, so put it in your password manager now.'}
        </Text>
        {shown ? (
          <View style={styles.keyBox} accessibilityLabel="Stash key">
            {shown.split('-').map((group, i) => (
              <Text key={i} style={styles.keyGroup} selectable>
                {group}
              </Text>
            ))}
          </View>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Point icon="key" text="Anyone with this key can read your stash. Share it only with your own devices." />
        <Point icon="alert-triangle" text={`hani cannot recover it for you. If you lose the key and every device that has it, the synced copy stays locked. What is on this ${here} is not affected.`} />
      </Sheet>
    );
  }

  // ---- Join a stash started on another device ----
  if (mode === 'join') {
    const ok = keyText.trim().length > 0 && server.trim().length > 0 && !busy;
    return (
      <Sheet
        kicker="Sync"
        title="Join your stash"
        footer={<PillButton label={busy ? 'Joining…' : 'Join stash'} icon="link" disabled={!ok} onPress={() => run(() => joinStash(keyText, server))} />}
      >
        <Text style={styles.lead}>
          Paste the stash key from your other device (Settings, Sync, Stash key). What is already on this {here} is kept and merged in.
        </Text>
        <Field label="Stash key">
          <TextInput
            value={keyText}
            onChangeText={(t) => {
              setKeyText(t);
              setError(null);
            }}
            placeholder="XXXX-XXXX-XXXX-…"
            placeholderTextColor={placeholder}
            style={[input, styles.keyInput, desktop && styles.keyInputDesk]}
            multiline
            autoCapitalize="characters"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
            accessibilityLabel="Stash key"
          />
        </Field>
        <ServerField value={server} onChange={setServerText} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Sheet>
    );
  }

  // ---- Turn sync on ----
  const ok = server.trim().length > 0 && !busy;
  return (
    <Sheet
      kicker="Sync"
      title="Sync your stash"
      footer={
        <PillButton
          label={busy ? 'Turning on…' : 'Turn on sync'}
          icon="refresh-cw"
          disabled={!ok}
          onPress={() =>
            run(async () => {
              setServer(server);
              return startStash(server);
            })
          }
        />
      }
    >
      <Text style={styles.lead}>Keep money, tasks, bookmarks and notes the same on every device you own.</Text>
      <Point icon="lock" text={`Everything is locked on this ${here} before it leaves, with a key made right here.`} />
      <Point icon="eye-off" text="The server stores sealed records it cannot open. No account, no email, no password." />
      <Point icon="key" text="You keep the key, in your password manager. Other devices join with it." />
      <ServerField value={server} onChange={setServerText} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </Sheet>
  );
}

function ServerField({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const placeholder = usePlaceholder();
  const input = useSheetInput();
  const desktop = useIsDesktop();
  return (
    <Field label="Sync server">
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="hani-sync.example.workers.dev"
        placeholderTextColor={placeholder}
        style={[input, !desktop && styles.serverInput]}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        keyboardType="url"
        accessibilityLabel="Sync server address"
      />
    </Field>
  );
}

function Point({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.point}>
      <View style={styles.pointIcon}>
        <Feather name={icon} size={15} color={colors.forestInk} />
      </View>
      <Text style={styles.pointText}>{text}</Text>
    </View>
  );
}

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, monospace' });

const styles = themed((colors) =>
  StyleSheet.create({
    lead: { fontFamily: fonts.medium, fontSize: 15.5, lineHeight: 22, color: colors.inkSoft },
    point: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
    pointIcon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.sageSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pointText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.inkSoft, paddingTop: 5 },
    keyBox: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      backgroundColor: colors.surface,
      borderRadius: 24,
      borderCurve: 'continuous',
      padding: 16,
    },
    keyGroup: {
      fontFamily: MONO,
      fontSize: 16,
      letterSpacing: 1,
      color: colors.ink,
      backgroundColor: colors.chip,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 7,
      overflow: 'hidden',
    },
    keyInput: { height: 104, paddingTop: 16, paddingBottom: 16, fontFamily: MONO, fontSize: 15, textAlignVertical: 'top' },
    keyInputDesk: { height: 76, paddingTop: 8, paddingBottom: 8, fontSize: 13.5 },
    serverInput: { fontSize: 15.5 },
    error: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: colors.danger },
    buttons: { flexDirection: 'row', gap: 10 },
    grow: { flex: 1 },
  }),
);
