import type { StashKeys } from './crypto';
import type { SyncRequest, SyncResponse, Transport } from './engine';

/** Why a sync did not go through, in a form the screen can explain. */
export type SyncFailure =
  /** No connection, or the server could not be reached. */
  | 'offline'
  /** The server has no stash for this key (wrong key, wrong server, or it was erased). */
  | 'missing'
  /** The server does not take new stashes. */
  | 'closed'
  /** The server refused this key for this stash. */
  | 'denied'
  /** The server ran into a problem, or answered with something unexpected. */
  | 'server';

export class SyncError extends Error {
  kind: SyncFailure;
  constructor(kind: SyncFailure, message: string) {
    super(message);
    this.kind = kind;
  }
}

const MESSAGES: Record<SyncFailure, string> = {
  offline: "Can't reach the sync server. hani will try again when you're back online.",
  missing: 'There is no stash on this server for that key. Check the key and the server address.',
  closed: 'This server is not taking new stashes.',
  denied: 'The server did not accept this stash key.',
  server: 'The sync server had a problem. hani will try again shortly.',
};

/** Tidies a server address someone typed: adds https://, drops trailing slashes. */
export function cleanServer(raw: string): string {
  const text = raw.trim().replace(/\/+$/, '');
  if (!text) return '';
  return /^https?:\/\//i.test(text) ? text : `https://${text}`;
}

const root = (server: string, keys: StashKeys) => `${cleanServer(server)}/v1/vaults/${keys.vault}`;
const auth = (keys: StashKeys) => ({ authorization: `Bearer ${keys.token}` });

async function call(url: string, init: RequestInit, fetcher: typeof fetch): Promise<unknown> {
  let res: Response;
  try {
    res = await fetcher(url, init);
  } catch {
    throw new SyncError('offline', MESSAGES.offline);
  }
  if (!res.ok) {
    const kind: SyncFailure = res.status === 404 ? 'missing' : res.status === 401 ? 'denied' : res.status === 403 ? 'closed' : 'server';
    throw new SyncError(kind, MESSAGES[kind]);
  }
  try {
    return await res.json();
  } catch {
    throw new SyncError('server', MESSAGES.server);
  }
}

/** Talks to a hani sync server (see sync-server/) over HTTPS. */
export function httpTransport(server: string, keys: StashKeys, fetcher: typeof fetch = fetch): Transport {
  return async (req: SyncRequest) => {
    const body = (await call(
      `${root(server, keys)}/sync`,
      { method: 'POST', headers: { ...auth(keys), 'content-type': 'application/json' }, body: JSON.stringify(req) },
      fetcher,
    )) as Partial<SyncResponse> | null;
    if (!body || typeof body.cursor !== 'number' || !Array.isArray(body.changes)) throw new SyncError('server', MESSAGES.server);
    return { cursor: body.cursor, more: !!body.more, changes: body.changes };
  };
}

/** Erases this stash from the server (every device's copy on its own device is untouched). */
export async function eraseRemote(server: string, keys: StashKeys, fetcher: typeof fetch = fetch): Promise<void> {
  await call(root(server, keys), { method: 'DELETE', headers: auth(keys) }, fetcher);
}
