import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';

import { concat, toBase64, toHex, utf8 } from './bytes';

/**
 * End-to-end encryption for sync.
 *
 * Everything hangs off one 32-byte stash key that is made on the device and never leaves
 * it except in the user's own hands (their password manager, or typed into another
 * device). From it we derive, with HKDF-SHA256, four unrelated values:
 *
 *   vault   which mailbox on the server is ours (public to the server)
 *   token   proves we may read and write that mailbox (the server keeps only its hash)
 *   enc     seals every record (XChaCha20-Poly1305)
 *   ids     turns "note:abc" into an opaque record id, so the server cannot tell
 *           notes from expenses or see our own ids
 *
 * The server therefore holds: opaque ids, a timestamp per record, and ciphertext.
 */

export const KEY_BYTES = 32;
const SALT = utf8('hani-sync-v1');
const FORMAT = 1;
const NONCE_BYTES = 24;

export type StashKeys = {
  /** Mailbox id on the server (hex). */
  vault: string;
  /** Bearer token for that mailbox. */
  token: string;
  enc: Uint8Array;
  ids: Uint8Array;
};

export function deriveKeys(root: Uint8Array): StashKeys {
  if (root.length !== KEY_BYTES) throw new Error('A stash key is 32 bytes.');
  const part = (label: string, length: number) => hkdf(sha256, root, SALT, utf8(label), length);
  return {
    vault: toHex(part('vault', 16)),
    token: toBase64(part('token', 32), true),
    enc: part('records', 32),
    ids: part('record-ids', 32),
  };
}

/** The opaque id the server knows a record by. */
export function recordId(keys: StashKeys, key: string): string {
  return toBase64(hmac(sha256, keys.ids, utf8(key)).subarray(0, 18), true);
}

/** Ties a sealed record to its mailbox, id and timestamp: moving or re-dating it breaks the seal. */
const bound = (keys: StashKeys, id: string, ts: number) => utf8(`hani${FORMAT}|${keys.vault}|${id}|${ts}`);

/**
 * Text is padded with spaces up to a size step before sealing, so the server sees a
 * coarse size and not the exact length of a note or a title. (JSON ignores the spaces.)
 */
export function padded(text: Uint8Array): Uint8Array {
  const step = text.length <= 1024 ? 128 : text.length <= 16384 ? 1024 : 8192;
  const size = Math.ceil((text.length + 1) / step) * step;
  const out = new Uint8Array(size).fill(0x20);
  out.set(text);
  return out;
}

/** Seals `plain` for record `id` at time `ts`. `nonce` must be 24 fresh random bytes. */
export function seal(keys: StashKeys, id: string, ts: number, plain: Uint8Array, nonce: Uint8Array): Uint8Array {
  if (nonce.length !== NONCE_BYTES) throw new Error('A nonce is 24 bytes.');
  const sealed = xchacha20poly1305(keys.enc, nonce, bound(keys, id, ts)).encrypt(padded(plain));
  return concat(Uint8Array.of(FORMAT), nonce, sealed);
}

/** Opens a sealed record. Throws if it was made with another key or changed on the way. */
export function open(keys: StashKeys, id: string, ts: number, blob: Uint8Array): Uint8Array {
  if (blob[0] !== FORMAT) throw new Error('This record was sealed by a newer hani.');
  const nonce = blob.subarray(1, 1 + NONCE_BYTES);
  return xchacha20poly1305(keys.enc, nonce, bound(keys, id, ts)).decrypt(blob.subarray(1 + NONCE_BYTES));
}

// ---- The stash key as text ----

/** Crockford base32: no I, L, O or U, so it survives being read aloud or typed. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CHECK_CHARS = 4;

function base32(bytes: Uint8Array): string {
  let out = '';
  let bits = 0;
  let have = 0;
  for (const b of bytes) {
    bits = (bits << 8) | b;
    have += 8;
    while (have >= 5) {
      have -= 5;
      out += ALPHABET[(bits >> have) & 31];
    }
    bits &= (1 << have) - 1;
  }
  if (have > 0) out += ALPHABET[(bits << (5 - have)) & 31];
  return out;
}

function unbase32(text: string, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let bits = 0;
  let have = 0;
  let at = 0;
  for (const ch of text) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error('bad character');
    bits = (bits << 5) | v;
    have += 5;
    if (have >= 8) {
      have -= 8;
      if (at < length) out[at++] = (bits >> have) & 0xff;
      bits &= (1 << have) - 1;
    }
  }
  if (at !== length) throw new Error('bad length');
  return out;
}

const check = (root: Uint8Array) => base32(sha256(concat(utf8('hani-key-check'), root))).slice(0, CHECK_CHARS);

/** The stash key written out for a person: 14 groups of four, the last one a typo check. */
export function keyToText(root: Uint8Array): string {
  return (base32(root) + check(root)).match(/.{1,4}/g)!.join('-');
}

/**
 * Reads a stash key someone typed or pasted. Spaces, dashes and case don't matter, and
 * the letters people mix up (O/0, I/L/1) are read the way they were meant. Throws an
 * Error with a message fit to show.
 */
export function keyFromText(text: string): Uint8Array {
  const clean = text
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/U/g, 'V');
  const bodyChars = Math.ceil((KEY_BYTES * 8) / 5);
  if (clean.length !== bodyChars + CHECK_CHARS) {
    throw new Error(`A stash key has ${bodyChars + CHECK_CHARS} letters and numbers. This one has ${clean.length}.`);
  }
  let root: Uint8Array;
  try {
    root = unbase32(clean.slice(0, bodyChars), KEY_BYTES);
  } catch {
    throw new Error('That stash key has a character that does not belong in one.');
  }
  if (check(root) !== clean.slice(bodyChars)) throw new Error('That stash key has a typo somewhere. Check it and try again.');
  return root;
}
