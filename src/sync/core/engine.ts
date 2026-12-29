import { fingerprint, fromBase64, fromUtf8, stableJson, toBase64, utf8 } from './bytes';
import { open, recordId, seal, type StashKeys } from './crypto';

/**
 * The sync engine. It knows nothing about hani's screens or stores: it is handed
 * "records" (a key such as "note:abc" and a plain value) and keeps them the same on every
 * device that holds the stash key.
 *
 * How it works:
 *  - Each record is one sealed blob on the server, with a timestamp. Newest timestamp
 *    wins, record by record, so editing a note on the phone and ticking a task on the Mac
 *    never collide.
 *  - This device keeps a small ledger: for every record, a fingerprint of its value, when
 *    it last changed, and whether that change still has to be sent. Comparing the ledger
 *    with what is in the app finds edits, new records and deletions without the stores
 *    having to report them.
 *  - A deleted record is sent as a sealed "gone" marker, so it disappears elsewhere too.
 */

/** One line of the ledger. */
export type Entry = {
  /** Fingerprint of the value ('' for a deleted record). */
  h: string;
  /** When this value was set, in ms. Compared across devices: the larger one wins. */
  t: number;
  /** Still to be sent. */
  p?: 1;
  /** Deleted here; kept until the server has the marker. */
  x?: 1;
};

export type EngineState = {
  /** How far into the server's change list this device has read. */
  cursor: number;
  entries: Record<string, Entry>;
  /** False until the first look at this device's data (see `scan`). */
  seeded: boolean;
};

export const freshState = (): EngineState => ({ cursor: 0, entries: {}, seeded: false });

/** A record as it is in the app. `stamp` is when it was last changed, if the record says. */
export type Local = { value: unknown; stamp?: number };
/** A change to make in the app: a new value, or null to remove the record. */
export type Change = { key: string; value: unknown | null };

/** The app's data, as the engine sees it. */
export type Source = {
  read: () => Map<string, Local>;
  /** Must skip (not throw on) values it cannot use. */
  apply: (changes: Change[]) => void;
};

/** A sealed record on the wire. */
export type Wire = { id: string; ts: number; blob: string };
export type SyncRequest = { since: number; create: boolean; push: Wire[] };
export type SyncResponse = { cursor: number; more: boolean; changes: Wire[] };
export type Transport = (req: SyncRequest) => Promise<SyncResponse>;

/** Most records sent in one request, and the most sealed text. */
export const MAX_PUSH = 200;
export const MAX_PUSH_CHARS = 1_500_000;
/** A single sealed record larger than this is not sent (the server would refuse it). */
export const MAX_BLOB_CHARS = 900_000;

const hashOf = (value: unknown) => fingerprint(stableJson(value));

/**
 * Brings the ledger up to date with what is in the app. Returns true if anything now
 * needs sending.
 *
 * The first scan on a device is special: records that were already there are dated by
 * their own timestamp (when they were made or edited), not "now". So a device joining a
 * stash with old data does not overwrite newer copies of the same records.
 */
export function scan(state: EngineState, current: Map<string, Local>, now: number): boolean {
  let pending = false;
  for (const [key, local] of current) {
    const h = hashOf(local.value);
    const e = state.entries[key];
    if (!e) {
      const t = state.seeded || local.stamp === undefined ? now : Math.max(1, Math.floor(local.stamp));
      state.entries[key] = { h, t, p: 1 };
    } else if (e.x || e.h !== h) {
      state.entries[key] = { h, t: Math.max(now, e.t + 1), p: 1 };
    }
  }
  for (const key of Object.keys(state.entries)) {
    const e = state.entries[key];
    if (!current.has(key) && !e.x) state.entries[key] = { h: '', t: Math.max(now, e.t + 1), p: 1, x: 1 };
    if (state.entries[key].p) pending = true;
  }
  state.seeded = true;
  return pending;
}

export type SyncResult = {
  sent: number;
  received: number;
  /** More to send or fetch: call again. */
  more: boolean;
  /** Records too large to send. */
  tooBig: number;
  /** Records from the server that could not be opened (wrong key or damaged). */
  unreadable: number;
};

/** One round trip: send what changed here, take in what changed elsewhere. */
export async function syncOnce(opts: {
  state: EngineState;
  source: Source;
  keys: StashKeys;
  transport: Transport;
  random: (bytes: number) => Uint8Array;
  now?: () => number;
  /** Make the mailbox on the server if it is not there yet (turning sync on for the first time). */
  create?: boolean;
}): Promise<SyncResult> {
  const { state, source, keys, transport, random } = opts;
  const now = opts.now ?? Date.now;

  const current = source.read();
  scan(state, current, now());

  // ---- What to send: oldest change first ----
  const pending = Object.keys(state.entries)
    .filter((k) => state.entries[k].p)
    .sort((a, b) => state.entries[a].t - state.entries[b].t);
  const push: Wire[] = [];
  const sent = new Map<string, number>();
  let chars = 0;
  let tooBig = 0;
  let left = 0;
  for (const key of pending) {
    const e = state.entries[key];
    if (push.length >= MAX_PUSH || chars >= MAX_PUSH_CHARS) {
      left++;
      continue;
    }
    const id = recordId(keys, key);
    const body = e.x ? { k: key, t: e.t, x: 1 } : { k: key, t: e.t, v: current.get(key)?.value };
    const blob = toBase64(seal(keys, id, e.t, utf8(stableJson(body)), random(24)));
    if (blob.length > MAX_BLOB_CHARS) {
      tooBig++;
      continue;
    }
    push.push({ id, ts: e.t, blob });
    sent.set(key, e.t);
    chars += blob.length;
  }

  const res = await transport({ since: state.cursor, create: !!opts.create, push });

  // ---- What came back ----
  const changes: Change[] = [];
  const settled = new Set<string>();
  let unreadable = 0;
  for (const w of res.changes) {
    let body: { k?: unknown; t?: unknown; v?: unknown; x?: unknown };
    try {
      body = JSON.parse(fromUtf8(open(keys, w.id, w.ts, fromBase64(w.blob))));
    } catch {
      unreadable++;
      continue;
    }
    // The seal already ties the blob to this id and time; this ties the id to the key inside.
    if (typeof body?.k !== 'string' || body.t !== w.ts || recordId(keys, body.k) !== w.id) {
      unreadable++;
      continue;
    }
    const key = body.k;
    const gone = body.x === 1;
    const h = gone ? '' : hashOf(body.v);
    const e = state.entries[key];

    if (e && e.t > w.ts) {
      // Ours is newer. Make sure it goes out.
      e.p = 1;
      continue;
    }
    settled.add(key);
    if (e && e.t === w.ts && e.h === h && !!e.x === gone) {
      // Our own change, read back.
      if (gone) delete state.entries[key];
      else delete e.p;
      continue;
    }
    if (gone) {
      if (e && !e.x) changes.push({ key, value: null });
      delete state.entries[key];
    } else {
      changes.push({ key, value: body.v });
      state.entries[key] = { h, t: w.ts };
    }
  }

  // What we sent and the server kept: no longer pending, unless edited again meanwhile.
  for (const [key, t] of sent) {
    const e = state.entries[key];
    if (settled.has(key) || !e || e.t !== t) continue;
    if (e.x) delete state.entries[key];
    else delete e.p;
  }

  if (changes.length) {
    source.apply(changes);
    // Fingerprint what the app really holds now. A record the app could not take in (made
    // by a newer hani, say) is dropped from the ledger, so it is never mistaken for a
    // record that was deleted here.
    const after = source.read();
    for (const c of changes) {
      const e = state.entries[c.key];
      if (c.value === null || !e) continue;
      const local = after.get(c.key);
      if (local) e.h = hashOf(local.value);
      else delete state.entries[c.key];
    }
  }

  state.cursor = res.cursor;
  return { sent: push.length, received: changes.length, more: res.more || left > 0, tooBig, unreadable };
}
