-- One row per stash. The server never sees the stash key: `token_hash` is the SHA-256 of
-- a token derived from it, and proves a device may read and write this stash.
CREATE TABLE vaults (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  -- Counts every change in this stash. A device remembers how far it has read.
  seq INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- One row per record. `id` is an opaque keyed hash and `blob` is sealed on the device, so
-- nothing here says what a record is or holds. `ts` is when it was last changed; the
-- newest change wins.
CREATE TABLE records (
  vault TEXT NOT NULL,
  id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  blob TEXT NOT NULL,
  PRIMARY KEY (vault, id)
) WITHOUT ROWID;

CREATE INDEX records_by_seq ON records (vault, seq);
