import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { whenLoaded } from '@/lib/backup';
import { deviceStorage } from '@/store/storage';

import { deriveKeys, KEY_BYTES, keyFromText, keyToText, type StashKeys } from './core/crypto';
import { freshState, scan, syncOnce, type EngineState } from './core/engine';
import { cleanServer, eraseRemote, httpTransport, SyncError, type SyncFailure } from './core/transport';
import { keychain } from './keychain';
import { randomBytes } from './random';
import { stash, SYNCED_STORES } from './stash';

/**
 * Sync between devices, end to end encrypted.
 *
 * Off by default: hani still works with no account and no network. Turning it on makes a
 * stash key on this device (kept in the system keychain) and from then on every change is
 * sealed with it and sent to a sync server, which stores blobs it cannot read. Any other
 * device given the same key joins the same stash.
 *
 * This file is the part that runs in the app: it decides when to sync and keeps the
 * state the Settings screen shows. The rules live in ./core, which has tests.
 */

/** The sync server built into this copy of hani, if any (set EXPO_PUBLIC_SYNC_URL when building). */
export const DEFAULT_SERVER = cleanServer(process.env.EXPO_PUBLIC_SYNC_URL ?? '');

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'waiting' | 'problem';

type SyncStore = {
  /** Sync is turned on for this device. */
  on: boolean;
  server: string;
  /** This device's ledger of what has and has not been sent (see core/engine). */
  engine: EngineState;
  lastSyncAt: number | null;

  // Not saved:
  status: SyncStatus;
  /** What went wrong, in words, while `status` is 'waiting' or 'problem'. */
  problem: string | null;
  problemKind: SyncFailure | 'key' | null;
  /** Changes on this device still to be sent. */
  waiting: number;
};

export const useSync = create<SyncStore>()(
  persist(
    (): SyncStore => ({
      on: false,
      server: DEFAULT_SERVER,
      engine: freshState(),
      lastSyncAt: null,
      status: 'off',
      problem: null,
      problemKind: null,
      waiting: 0,
    }),
    {
      name: 'hani.sync',
      version: 1,
      storage: deviceStorage,
      partialize: ({ on, server, engine, lastSyncAt }) => ({ on, server, engine, lastSyncAt }),
    },
  ),
);

/** True once the saved sync settings have been read in. */
export function useSyncReady() {
  return useSyncExternalStore(
    (onChange) => useSync.persist.onFinishHydration(onChange),
    () => useSync.persist.hasHydrated(),
    () => true,
  );
}

// ---- Runtime (one per app) ----

/** Wait this long after the last edit before sending, so typing a note is one change, not fifty. */
const SETTLE_MS = 1500;
/** While the app is open, look for changes from other devices this often. */
const POLL_MS = 45_000;
const RETRY_MS = [5_000, 15_000, 60_000, 300_000];

let ready = false;
let keys: StashKeys | null = null;
/** The live ledger. The store's copy is what gets saved. */
let ledger: EngineState = freshState();
let running = false;
let again = false;
let applying = false;
let failures = 0;
let settle: ReturnType<typeof setTimeout> | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;

const waitingCount = () => Object.values(ledger.entries).filter((e) => e.p).length;
const save = (extra: Partial<SyncStore> = {}) =>
  useSync.setState({ engine: { ...ledger, entries: { ...ledger.entries } }, waiting: waitingCount(), ...extra });

function whenSyncLoaded() {
  return new Promise<void>((done) => {
    if (useSync.persist.hasHydrated()) return done();
    const stop = useSync.persist.onFinishHydration(() => {
      stop();
      done();
    });
  });
}

/** Runs sync rounds until both sides have nothing more for each other. */
async function rounds(k: StashKeys, server: string, state: EngineState, create: boolean) {
  const transport = httpTransport(server, k);
  for (let i = 0; i < 100; i++) {
    const source = {
      read: stash.read,
      apply: (changes: Parameters<typeof stash.apply>[0]) => {
        // Changes we make ourselves must not be mistaken for the user's edits.
        applying = true;
        try {
          stash.apply(changes);
        } finally {
          applying = false;
        }
      },
    };
    const result = await syncOnce({ state, source, keys: k, transport, random: randomBytes, create: create && i === 0 });
    if (!result.more) return;
  }
}

async function run() {
  if (!ready || !keys || !useSync.getState().on) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  clearTimeout(retry);
  useSync.setState({ status: 'syncing' });
  try {
    do {
      again = false;
      await rounds(keys, useSync.getState().server, ledger, false);
    } while (again && keys && useSync.getState().on);
    failures = 0;
    if (useSync.getState().on) save({ status: 'idle', problem: null, problemKind: null, lastSyncAt: Date.now() });
  } catch (e) {
    if (!useSync.getState().on) return;
    const kind: SyncFailure = e instanceof SyncError ? e.kind : 'server';
    const message = e instanceof SyncError ? e.message : 'Something went wrong while syncing. hani will try again shortly.';
    // No connection or a server hiccup mends itself; a wrong key or a missing stash does not.
    const passing = kind === 'offline' || kind === 'server';
    save({ status: passing ? 'waiting' : 'problem', problem: message, problemKind: kind });
    if (passing) retry = setTimeout(() => void run(), RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]);
  } finally {
    running = false;
  }
}

/** Something in the app changed: note what and when, and send it once things settle. */
function touched() {
  if (!ready || applying || !keys || !useSync.getState().on) return;
  clearTimeout(settle);
  settle = setTimeout(() => {
    if (!ready || !keys || !useSync.getState().on) return;
    const before = waitingCount();
    const pending = scan(ledger, stash.read(), Date.now());
    if (pending || before !== waitingCount()) save();
    if (pending) void run();
  }, SETTLE_MS);
}

let started = false;

/**
 * Call once when the app starts. Waits until everything saved on the device has been read
 * in (an empty app must never be mistaken for "everything was deleted"), then keeps the
 * stash in step for as long as the app is open.
 */
export async function startSync() {
  if (started) return;
  started = true;
  await Promise.all([whenLoaded(), whenSyncLoaded()]);
  const saved = useSync.getState();
  ledger = { ...saved.engine, entries: { ...saved.engine.entries } };

  if (saved.on) {
    let text: string | null = null;
    try {
      text = await keychain.get();
      if (text) keys = deriveKeys(keyFromText(text));
    } catch {
      text = null;
    }
    if (!keys) {
      useSync.setState({
        status: 'problem',
        problemKind: 'key',
        problem: 'The stash key is missing from this device. Turn sync off, then join again with your key.',
      });
    }
  }
  ready = true;
  useSync.setState({ waiting: waitingCount(), ...(saved.on && keys ? { status: 'idle' as const } : {}) });

  for (const store of SYNCED_STORES) store.subscribe(touched);
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void run();
  });
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('online', () => void run());
    window.addEventListener('focus', () => void run());
  }
  setInterval(() => {
    if (AppState.currentState === 'active') void run();
  }, POLL_MS);

  void run();
}

/** A problem to show the person, from anything thrown while setting sync up. */
const reason = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Try again.');

async function begin(root: Uint8Array, server: string, create: boolean) {
  const address = cleanServer(server);
  if (!address) throw new Error('Enter the address of a sync server first.');
  await Promise.all([whenLoaded(), whenSyncLoaded()]);
  const k = deriveKeys(root);
  const state = freshState();
  // First exchange before anything is saved: if the server or the key is wrong, sync
  // simply stays off.
  await rounds(k, address, state, create);
  await keychain.set(keyToText(root));
  keys = k;
  ledger = state;
  failures = 0;
  save({ on: true, server: address, status: 'idle', problem: null, problemKind: null, lastSyncAt: Date.now() });
}

/**
 * Turns sync on with a brand new stash key. Resolves to the key as text, to show once so
 * it can be saved in a password manager. Throws an Error with a message fit to show.
 */
export async function startStash(server: string): Promise<string> {
  const root = randomBytes(KEY_BYTES);
  try {
    await begin(root, server, true);
  } catch (e) {
    throw new Error(reason(e));
  }
  return keyToText(root);
}

/** Joins the stash another device started, using its key. What is on this device is merged in. */
export async function joinStash(keyText: string, server: string): Promise<void> {
  const root = keyFromText(keyText);
  try {
    await begin(root, server, false);
  } catch (e) {
    throw new Error(reason(e));
  }
}

/** The stash key as text, for showing again. Null if this device does not hold one. */
export async function revealKey(): Promise<string | null> {
  try {
    return await keychain.get();
  } catch {
    return null;
  }
}

export function syncNow() {
  failures = 0;
  void run();
}

/**
 * The server lost this stash (it was erased from another device): send everything on
 * this device up again under the same key.
 */
export async function restoreStash(): Promise<void> {
  if (!keys) return;
  const state = freshState();
  try {
    await rounds(keys, useSync.getState().server, state, true);
  } catch (e) {
    throw new Error(reason(e));
  }
  ledger = state;
  save({ status: 'idle', problem: null, problemKind: null, lastSyncAt: Date.now() });
}

/**
 * Turns sync off on this device. Everything stays in the app. With `erase`, the sealed
 * copy on the server is deleted too, which ends sync for every device in the stash.
 */
export async function stopSync(erase: boolean): Promise<void> {
  const { server } = useSync.getState();
  if (erase && keys) {
    try {
      await eraseRemote(server, keys);
    } catch (e) {
      // Already gone is as good as erased; anything else, stay on so it can be tried again.
      if (!(e instanceof SyncError && e.kind === 'missing')) throw new Error(reason(e));
    }
  }
  clearTimeout(settle);
  clearTimeout(retry);
  keys = null;
  ledger = freshState();
  save({ on: false, status: 'off', problem: null, problemKind: null, lastSyncAt: null });
  await keychain.remove().catch(() => {});
}

/** Saves the server address while sync is off. */
export function setServer(server: string) {
  if (!useSync.getState().on) useSync.setState({ server: cleanServer(server) });
}
