# hani sync server

A mailbox for sealed records. hani devices encrypt everything before sending it, so this
server only ever stores opaque ids, timestamps and ciphertext. It is one Cloudflare
Worker and one D1 database, and it fits in Cloudflare's free plan for personal use.

## What it stores

| Table | Columns | Notes |
| --- | --- | --- |
| `vaults` | `id`, `token_hash`, `seq`, `created_at` | One row per stash. `id` and the token are derived from the stash key on the device; only the token's SHA-256 is kept. |
| `records` | `vault`, `id`, `ts`, `seq`, `blob` | One row per record. `id` is a keyed hash, `blob` is XChaCha20-Poly1305 ciphertext, `ts` is when the record last changed. |

The newest `ts` wins for each record. A deleted record is a sealed "gone" marker.

## API

- `POST /v1/vaults/:vault/sync` with `Authorization: Bearer <token>` and
  `{ since, create, push: [{ id, ts, blob }] }`. Answers `{ cursor, more, changes }`:
  everything that changed since `since`, plus the stored version of anything pushed that
  lost to a newer copy. `create: true` makes the stash if it is not there.
- `DELETE /v1/vaults/:vault` erases a stash.

## Run it locally

```bash
npm install
npm run dev        # applies the migration to a local database, serves on http://127.0.0.1:8787
```

Then, from the repo root, run the sync tests against it:

```bash
HANI_SYNC_URL=http://127.0.0.1:8787 npm test
```

## Deploy

```bash
npx wrangler login
npx wrangler d1 create hani-sync     # copy the database_id it prints into wrangler.jsonc
npm run migrate
npm run deploy
```

Put the Worker's address into hani (Settings → Sync), or build hani with
`EXPO_PUBLIC_SYNC_URL` set to it.

Once your own devices are linked, set `OPEN_SIGNUP` to `"false"` in `wrangler.jsonc` and
deploy again. After that nobody else can start a stash on your server; your existing
stash keeps working.
