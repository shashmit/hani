/**
 * hani sync server: a mailbox for sealed records.
 *
 * Devices seal every record with a key that never leaves them, so this Worker only ever
 * holds opaque ids, timestamps and ciphertext. It does three things: checks a device may
 * use a stash, keeps the newest version of each record, and hands a device the records
 * that changed since it last asked.
 */

type Wire = { id: string; ts: number; blob: string };

/** Largest request body, sealed record and number of records in one request. */
const MAX_BODY = 4_000_000;
const MAX_BLOB = 1_000_000;
const MAX_PUSH = 500;
/** Most changes handed back in one answer; the device asks again for the rest. */
const PAGE = 500;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-max-age': '86400',
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
const fail = (status: number, error: string) => json({ error }, status);

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares two hex digests of the same length without leaking where they differ. */
function sameDigest(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  return x.byteLength === y.byteLength && crypto.subtle.timingSafeEqual(x, y);
}

const isId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(v);
const isBlob = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_BLOB && /^[A-Za-z0-9+/]+=*$/.test(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

function readPush(raw: unknown): Wire[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_PUSH) return null;
  const seen = new Set<string>();
  const out: Wire[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return null;
    const { id, ts, blob } = item as Record<string, unknown>;
    if (!isId(id) || !isCount(ts) || ts < 1 || !isBlob(blob) || seen.has(id)) return null;
    seen.add(id);
    out.push({ id, ts, blob });
  }
  return out;
}

/** Reads a JSON body no larger than MAX_BODY. */
async function readBody(request: Request): Promise<unknown | undefined> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY || !request.body) return undefined;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(all));
  } catch {
    return undefined;
  }
}

async function sync(request: Request, env: Env, vault: string, tokenHash: string): Promise<Response> {
  const body = (await readBody(request)) as { since?: unknown; create?: unknown; push?: unknown } | undefined;
  if (!body || typeof body !== 'object') return fail(400, 'bad request');
  const push = readPush(body.push ?? []);
  if (!push || !isCount(body.since)) return fail(400, 'bad request');
  const since = body.since;

  const found = await env.DB.prepare('SELECT token_hash FROM vaults WHERE id = ?1').bind(vault).first<{ token_hash: string }>();
  if (!found) {
    if (body.create !== true) return fail(404, 'no such stash');
    if (env.OPEN_SIGNUP !== 'true') return fail(403, 'not taking new stashes');
    // Two devices racing to create the same stash: the first row wins, the check below settles it.
    await env.DB.prepare('INSERT OR IGNORE INTO vaults (id, token_hash, created_at) VALUES (?1, ?2, ?3)')
      .bind(vault, tokenHash, Date.now())
      .run();
    const made = await env.DB.prepare('SELECT token_hash FROM vaults WHERE id = ?1').bind(vault).first<{ token_hash: string }>();
    if (!made || !sameDigest(made.token_hash, tokenHash)) return fail(401, 'wrong key');
  } else if (!sameDigest(found.token_hash, tokenHash)) {
    return fail(401, 'wrong key');
  }

  const n = push.length;
  const pushed = JSON.stringify(push);
  // One transaction. Each pushed record takes the next change number, but is only stored
  // if it is newer than what is there. Then: the stash's new change count, what changed
  // since the device last asked (leaving out what it just sent), and the stored versions
  // of anything it sent that lost to a newer copy.
  const [, bump, changed, kept] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO records (vault, id, ts, seq, blob)
       SELECT ?1, json_extract(j.value, '$.id'), json_extract(j.value, '$.ts'),
              (SELECT seq FROM vaults WHERE id = ?1) + j.key + 1, json_extract(j.value, '$.blob')
       FROM json_each(?2) AS j WHERE true
       ON CONFLICT (vault, id) DO UPDATE SET ts = excluded.ts, seq = excluded.seq, blob = excluded.blob
       WHERE excluded.ts > records.ts`,
    ).bind(vault, pushed),
    env.DB.prepare('UPDATE vaults SET seq = seq + ?2 WHERE id = ?1 RETURNING seq').bind(vault, n),
    env.DB.prepare(
      `SELECT id, ts, seq, blob FROM records
       WHERE vault = ?1 AND seq > ?2 AND seq <= (SELECT seq FROM vaults WHERE id = ?1) - ?3
       ORDER BY seq LIMIT ?4`,
    ).bind(vault, since, n, PAGE + 1),
    env.DB.prepare(
      `SELECT id, ts, seq, blob FROM records
       WHERE vault = ?1 AND seq <= (SELECT seq FROM vaults WHERE id = ?1) - ?3
         AND id IN (SELECT json_extract(value, '$.id') FROM json_each(?2))`,
    ).bind(vault, pushed, n),
  ]);

  type Row = { id: string; ts: number; seq: number; blob: string };
  const seq = (bump.results as { seq: number }[])[0]?.seq;
  if (typeof seq !== 'number') return fail(404, 'no such stash');
  const rows = changed.results as Row[];
  const more = rows.length > PAGE;
  const page = more ? rows.slice(0, PAGE) : rows;

  const changes = new Map<string, Wire>();
  for (const r of [...page, ...(kept.results as Row[])]) changes.set(r.id, { id: r.id, ts: r.ts, blob: r.blob });
  // With more to come, the device resumes after the last change it was handed.
  return json({ cursor: more ? page[page.length - 1].seq : seq, more, changes: [...changes.values()] });
}

async function erase(env: Env, vault: string, tokenHash: string): Promise<Response> {
  const found = await env.DB.prepare('SELECT token_hash FROM vaults WHERE id = ?1').bind(vault).first<{ token_hash: string }>();
  if (!found) return fail(404, 'no such stash');
  if (!sameDigest(found.token_hash, tokenHash)) return fail(401, 'wrong key');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM records WHERE vault = ?1').bind(vault),
    env.DB.prepare('DELETE FROM vaults WHERE id = ?1').bind(vault),
  ]);
  return json({ ok: true });
}

export default {
  async fetch(request, env): Promise<Response> {
    try {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      const url = new URL(request.url);
      if (url.pathname === '/' && request.method === 'GET') return json({ app: 'hani-sync', version: 1 });

      const match = /^\/v1\/vaults\/([0-9a-f]{32})(\/sync)?$/.exec(url.pathname);
      if (!match) return fail(404, 'not found');
      const token = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(request.headers.get('authorization') ?? '')?.[1];
      if (!token) return fail(401, 'wrong key');
      const tokenHash = await sha256Hex(token);

      if (match[2] && request.method === 'POST') return await sync(request, env, match[1], tokenHash);
      if (!match[2] && request.method === 'DELETE') return await erase(env, match[1], tokenHash);
      return fail(405, 'method not allowed');
    } catch (e) {
      console.error(JSON.stringify({ message: 'request failed', error: e instanceof Error ? e.message : String(e) }));
      return fail(500, 'server error');
    }
  },
} satisfies ExportedHandler<Env>;
