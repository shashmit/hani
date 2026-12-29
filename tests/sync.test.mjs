// Tests for the sync core: encryption, the change ledger, and devices converging.
//
//   npm test                                  against an in-memory stand-in for the server
//   HANI_SYNC_URL=http://127.0.0.1:8787 npm test    also against a running sync-server
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { describe, test } from 'node:test';

import { fingerprint, fromBase64, fromUtf8, stableJson, toBase64, utf8 } from '../src/sync/core/bytes.ts';
import { deriveKeys, keyFromText, keyToText, open, padded, recordId, seal } from '../src/sync/core/crypto.ts';
import { freshState, scan, syncOnce } from '../src/sync/core/engine.ts';
import { SyncError, cleanServer, eraseRemote, httpTransport } from '../src/sync/core/transport.ts';

const random = (n) => new Uint8Array(randomBytes(n));
const newKeys = () => deriveKeys(random(32));

describe('bytes', () => {
  test('text survives the trip to bytes and back', () => {
    for (const text of ['', 'plain', 'naïve café', '₹36,620.00', 'acorn 🌰 and 👩‍👩‍👧', 'x'.repeat(10000) + '🐿️']) {
      assert.equal(fromUtf8(utf8(text)), text);
      assert.deepEqual([...utf8(text)], [...new TextEncoder().encode(text)]);
    }
  });
  test('base64 both ways, both alphabets', () => {
    for (let n = 0; n < 70; n++) {
      const bytes = random(n);
      assert.deepEqual(fromBase64(toBase64(bytes)), bytes);
      assert.deepEqual(fromBase64(toBase64(bytes, true)), bytes);
      assert.equal(toBase64(bytes), Buffer.from(bytes).toString('base64'));
    }
    assert.throws(() => fromBase64('not base64!'));
  });
  test('stable JSON ignores key order and undefined', () => {
    assert.equal(stableJson({ b: 1, a: [2, { d: 1, c: undefined }] }), stableJson({ a: [2, { d: 1 }], b: 1 }));
    assert.notEqual(fingerprint(stableJson({ a: 1 })), fingerprint(stableJson({ a: 2 })));
  });
});

describe('encryption', () => {
  test('a stash key reads back from its text, however it is typed', () => {
    const root = random(32);
    const text = keyToText(root);
    assert.match(text, /^([0-9A-Z]{4}-){13}[0-9A-Z]{4}$/);
    assert.deepEqual(keyFromText(text), root);
    assert.deepEqual(keyFromText(text.toLowerCase().replace(/-/g, ' ')), root);
  });
  test('a typo in a stash key is caught', () => {
    const text = keyToText(random(32));
    const swapped = text.slice(0, 7) + (text[7] === '7' ? '8' : '7') + text.slice(8);
    assert.throws(() => keyFromText(swapped), /typo/);
    assert.throws(() => keyFromText(text.slice(5)), /letters and numbers/);
  });
  test('the same key always derives the same parts, and they differ from each other', () => {
    const root = random(32);
    const a = deriveKeys(root);
    const b = deriveKeys(root);
    assert.equal(a.vault, b.vault);
    assert.equal(a.token, b.token);
    assert.deepEqual(a.enc, b.enc);
    assert.notDeepEqual(a.enc, a.ids);
    assert.notEqual(deriveKeys(random(32)).vault, a.vault);
  });
  test('sealed records open only with the same key, id and time', () => {
    const keys = newKeys();
    const id = recordId(keys, 'note:abc');
    const blob = seal(keys, id, 1000, utf8('{"secret":"dal recipe"}'), random(24));
    assert.equal(fromUtf8(open(keys, id, 1000, blob)).trim(), '{"secret":"dal recipe"}');
    assert.throws(() => open(newKeys(), id, 1000, blob));
    assert.throws(() => open(keys, recordId(keys, 'note:other'), 1000, blob));
    assert.throws(() => open(keys, id, 1001, blob));
    const bent = blob.slice();
    bent[40] ^= 1;
    assert.throws(() => open(keys, id, 1000, bent));
  });
  test('record ids and sealed sizes give nothing away', () => {
    const keys = newKeys();
    assert.notEqual(recordId(keys, 'note:abc'), recordId(newKeys(), 'note:abc'));
    assert.doesNotMatch(recordId(keys, 'note:abc'), /note|abc/);
    assert.equal(padded(utf8('a')).length, padded(utf8('a'.repeat(100))).length);
    // Two seals of the same record never look alike.
    const id = recordId(keys, 'k');
    assert.notDeepEqual(seal(keys, id, 1, utf8('same'), random(24)), seal(keys, id, 1, utf8('same'), random(24)));
  });
});

// ---- A device, and a stand-in server that follows the same rules as sync-server ----

function device(keys, transport, start = {}) {
  const data = new Map(Object.entries(start));
  const stamps = new Map();
  const refused = new Set();
  const state = freshState();
  let clock = 0;
  const source = {
    read: () => new Map([...data].map(([k, value]) => [k, { value, stamp: stamps.get(k) }])),
    apply: (changes) => {
      for (const c of changes) {
        if (c.value === null) data.delete(c.key);
        else if (!refused.has(c.key.split(':')[0])) data.set(c.key, c.value);
      }
    },
  };
  return {
    data,
    stamps,
    state,
    source,
    refused,
    at: (t) => (clock = t),
    async sync(create = false) {
      let rounds = 0;
      for (;;) {
        const r = await syncOnce({ state, source, keys, transport: transport(keys), random, now: () => clock || Date.now(), create });
        if (!r.more || ++rounds > 50) return r;
      }
    },
    plain: () => Object.fromEntries([...data].sort()),
  };
}

function memoryServer() {
  const vaults = new Map();
  const seen = [];
  const transport = (keys) => async (req) => {
    seen.push(JSON.stringify(req));
    let v = vaults.get(keys.vault);
    if (!v) {
      if (!req.create) throw new SyncError('missing', 'no such stash');
      v = { token: keys.token, seq: 0, records: new Map() };
      vaults.set(keys.vault, v);
    }
    if (v.token !== keys.token) throw new SyncError('denied', 'wrong key');
    const before = v.seq;
    const kept = [];
    req.push.forEach((w, i) => {
      const old = v.records.get(w.id);
      if (!old || w.ts > old.ts) v.records.set(w.id, { ...w, seq: before + i + 1 });
      else kept.push(old);
    });
    v.seq += req.push.length;
    const changed = [...v.records.values()].filter((r) => r.seq > req.since && r.seq <= before).sort((a, b) => a.seq - b.seq);
    const page = changed.slice(0, 500);
    const more = changed.length > 500;
    const out = new Map([...page, ...kept].map((r) => [r.id, { id: r.id, ts: r.ts, blob: r.blob }]));
    return { cursor: more ? page[page.length - 1].seq : v.seq, more, changes: [...out.values()] };
  };
  return { transport, seen, name: 'in-memory server' };
}

function realServer(url) {
  return { transport: (keys) => httpTransport(url, keys), seen: null, name: `sync-server at ${url}` };
}

const servers = [memoryServer];
if (process.env.HANI_SYNC_URL) servers.push(() => realServer(process.env.HANI_SYNC_URL));

for (const make of servers) {
  const server = make();
  describe(`devices on the ${server.name}`, () => {
    test('a second device with the key gets everything; edits flow both ways', async () => {
      const keys = newKeys();
      const mac = device(keys, server.transport, { 'note:n1': { id: 'n1', title: 'Sync plan' }, 'task:t1': { id: 't1', done: false } });
      await mac.sync(true);
      const phone = device(keys, server.transport);
      await phone.sync();
      assert.deepEqual(phone.plain(), mac.plain());

      phone.data.set('task:t1', { id: 't1', done: true });
      mac.data.set('expense:e1', { id: 'e1', amount: 640 });
      await phone.sync();
      await mac.sync();
      await phone.sync();
      assert.deepEqual(phone.plain(), mac.plain());
      assert.equal(mac.data.get('task:t1').done, true);
      assert.equal(phone.data.get('expense:e1').amount, 640);
      // Settled: nothing left to send on either side.
      assert.equal((await mac.sync()).sent, 0);
      assert.equal((await phone.sync()).sent, 0);
    });

    test('the same record edited on two devices: the later edit wins on both', async () => {
      const keys = newKeys();
      const a = device(keys, server.transport, { 'note:n': { id: 'n', body: 'first' } });
      a.at(1000);
      await a.sync(true);
      const b = device(keys, server.transport);
      b.at(1000);
      await b.sync();

      a.at(2000);
      a.data.set('note:n', { id: 'n', body: 'from a, earlier' });
      // a notices its edit at 2000 but is offline, so it is not sent yet.
      scan(a.state, a.source.read(), 2000);
      b.at(3000);
      b.data.set('note:n', { id: 'n', body: 'from b, later' });
      await b.sync();
      // a syncs after b, but its edit is older: b's stays.
      a.at(4000);
      await a.sync();
      await b.sync();
      assert.equal(a.data.get('note:n').body, 'from b, later');
      assert.equal(b.data.get('note:n').body, 'from b, later');
    });

    test('deleting a record removes it everywhere, and it does not come back', async () => {
      const keys = newKeys();
      const a = device(keys, server.transport, { 'task:x': { id: 'x' }, 'task:y': { id: 'y' } });
      await a.sync(true);
      const b = device(keys, server.transport);
      await b.sync();
      a.data.delete('task:x');
      await a.sync();
      await b.sync();
      assert.deepEqual(Object.keys(b.plain()), ['task:y']);
      // A brand new device never sees the deleted record either.
      const c = device(keys, server.transport);
      await c.sync();
      assert.deepEqual(Object.keys(c.plain()), ['task:y']);
      assert.equal(Object.keys(a.state.entries).length, 1);
    });

    test('a device joining with an old copy does not overwrite newer data', async () => {
      const keys = newKeys();
      const a = device(keys, server.transport, { 'note:n': { id: 'n', body: 'edited last week' } });
      a.stamps.set('note:n', 5000);
      await a.sync(true);
      // b restored the same note from an older backup before joining.
      const b = device(keys, server.transport, { 'note:n': { id: 'n', body: 'older copy' }, 'note:m': { id: 'm', body: 'only on b' } });
      b.stamps.set('note:n', 1000);
      b.stamps.set('note:m', 1200);
      await b.sync();
      await a.sync();
      assert.equal(b.data.get('note:n').body, 'edited last week');
      assert.equal(a.data.get('note:n').body, 'edited last week');
      assert.equal(a.data.get('note:m').body, 'only on b');
    });

    test('a record this device cannot use is left alone, not deleted for everyone', async () => {
      const keys = newKeys();
      const newer = device(keys, server.transport, { 'habit:h1': { id: 'h1' }, 'note:n': { id: 'n' } });
      await newer.sync(true);
      const older = device(keys, server.transport);
      older.refused.add('habit');
      await older.sync();
      await older.sync();
      assert.deepEqual(Object.keys(older.plain()), ['note:n']);
      await newer.sync();
      assert.ok(newer.data.has('habit:h1'));
    });

    test('a large stash arrives whole, across several requests', async () => {
      const keys = newKeys();
      const start = {};
      for (let i = 0; i < 1300; i++) start[`expense:e${i}`] = { id: `e${i}`, amount: i, title: `Entry ${i}` };
      const a = device(keys, server.transport, start);
      await a.sync(true);
      const b = device(keys, server.transport);
      await b.sync();
      assert.equal(b.data.size, 1300);
      assert.deepEqual(b.plain(), a.plain());
    });

    test('without the right key there is nothing to read', async () => {
      const keys = newKeys();
      const a = device(keys, server.transport, { 'note:n': { id: 'n', body: 'private' } });
      await a.sync(true);
      // A stranger with another key has no stash on this server.
      await assert.rejects(device(newKeys(), server.transport).sync(), (e) => e instanceof SyncError && e.kind === 'missing');
      // Knowing the mailbox id is not enough: the token must match too.
      const forged = { ...newKeys(), vault: keys.vault };
      await assert.rejects(device(forged, server.transport).sync(), (e) => e instanceof SyncError && e.kind === 'denied');
    });

    if (server.seen) {
      test('nothing readable leaves the device', async () => {
        const keys = newKeys();
        const a = device(keys, server.transport, { 'note:secret-note-id': { id: 'secret-note-id', title: 'Passport number', body: 'Z1234567 hidden in the dal recipe' } });
        const from = server.seen.length;
        await a.sync(true);
        const wire = server.seen.slice(from).join('\n');
        for (const leak of ['Passport', 'Z1234567', 'dal recipe', 'secret-note-id', 'note:', 'title', 'body']) {
          assert.ok(!wire.includes(leak), `"${leak}" was sent in the clear`);
          assert.ok(!wire.includes(Buffer.from(leak).toString('base64').replace(/=+$/, '')), `"${leak}" was sent base64-encoded`);
        }
      });
    } else {
      test('a stash can be erased from the server', async () => {
        const keys = newKeys();
        const a = device(keys, server.transport, { 'note:n': { id: 'n' } });
        await a.sync(true);
        await eraseRemote(process.env.HANI_SYNC_URL, keys);
        await assert.rejects(device(keys, server.transport).sync(), (e) => e instanceof SyncError && e.kind === 'missing');
      });
    }
  });
}

test('server addresses are tidied', () => {
  assert.equal(cleanServer(' sync.example.com/ '), 'https://sync.example.com');
  assert.equal(cleanServer('http://127.0.0.1:8787'), 'http://127.0.0.1:8787');
  assert.equal(cleanServer(''), '');
});
