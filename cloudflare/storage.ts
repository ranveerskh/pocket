import {AsyncLocalStorage} from 'node:async_hooks';

export interface Env {
  ASSETS: Fetcher;
  POCKET_STORAGE: DurableObjectNamespace;
}

// Each invocation keeps its own bindings across awaits. Never keep an account's
// credentials or request environment in mutable module-level variables.
export const storageContext = new AsyncLocalStorage<Env>();
type WriteOptions = {onlyIfNew?: boolean; onlyIfMatch?: string};
type ReadOptions = {type?: 'json' | 'text'; etag?: string};
type RecordValue = {key: string; value: string; etag: string};
const stores = new Set([
  'pocket-device-sync-v1', 'pocket-local-pairing-v1',
  'pocket-pod-credentials-v1', 'pocket-pod-watch-v1',
  'pocket-resume-receipts-v1', 'pocket-ai-credentials-v1', 'pocket-ai-usage-v1',
]);

// Wrangler aliases @netlify/blobs to this adapter ONLY in the Worker bundle.
// Netlify's build keeps its existing storage implementation and handlers.
export function getStore({name}: {name: string; consistency?: string}) {
  const env = storageContext.getStore();
  if (!env || !stores.has(name)) throw new Error('Pocket storage unavailable.');
  const stub = env.POCKET_STORAGE.get(env.POCKET_STORAGE.idFromName(name));
  async function call(payload: object): Promise<any> {
    const response = await stub.fetch('https://storage.internal/', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error('Pocket storage unavailable.');
    return response.json();
  }
  async function getWithMetadata(key: string, options: ReadOptions = {}) {
    const record = await call({op: 'get', key}) as RecordValue | null;
    if (!record) return null;
    return {
      etag: record.etag,
      data: options.etag === record.etag ? null : options.type === 'json' ? JSON.parse(record.value) : record.value,
    };
  }
  const set = (key: string, value: string, options: WriteOptions = {}) => call({op: 'set', key, value, ...options});
  return {
    getWithMetadata,
    async get(key: string, options: ReadOptions = {}) { return (await getWithMetadata(key, options))?.data ?? null; },
    set,
    setJSON(key: string, value: unknown, options: WriteOptions = {}) { return set(key, JSON.stringify(value), options); },
    async delete(key: string) { await call({op: 'delete', key}); },
    async *list({prefix = ''}: {paginate?: boolean; prefix?: string} = {}) {
      let cursor = '';
      do {
        const page = await call({op: 'list', prefix, cursor}) as {blobs: {key: string}[]; cursor: string};
        yield {blobs: page.blobs};
        cursor = page.cursor;
      } while (cursor);
    },
  };
}

// One SQLite-backed object per store supplies strongly consistent revisions.
// Conditional writes are atomic: sync merges, pairing claims and auto-stop
// leases must never use eventually consistent KV or read-then-write emulation.
// This object is reachable only through a server-side binding, never a URL route.
export class PocketStorage {
  constructor(private readonly ctx: DurableObjectState) {
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS blobs (key TEXT PRIMARY KEY, value TEXT NOT NULL, etag TEXT NOT NULL)');
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return new Response(null, {status: 405});
    const p = await request.json() as {op: string; key?: string; value?: string; onlyIfNew?: boolean; onlyIfMatch?: string; prefix?: string; cursor?: string};
    const sql = this.ctx.storage.sql;
    if (p.op === 'list') {
      const prefix = p.prefix || '', cursor = p.cursor || '';
      const rows = sql.exec<{key: string}>(
        'SELECT key FROM blobs WHERE key > ? AND substr(key, 1, ?) = ? ORDER BY key LIMIT 201',
        cursor, prefix.length, prefix,
      ).toArray();
      const blobs = rows.slice(0, 200);
      return Response.json({blobs, cursor: rows.length > 200 ? blobs[blobs.length - 1].key : ''});
    }
    if (typeof p.key !== 'string' || !p.key || p.key.length > 1024) return new Response(null, {status: 400});
    if (p.op === 'get') return Response.json(sql.exec<RecordValue>('SELECT key, value, etag FROM blobs WHERE key = ?', p.key).toArray()[0] || null);
    if (p.op === 'delete') {
      sql.exec('DELETE FROM blobs WHERE key = ?', p.key);
      return Response.json({});
    }
    if (p.op !== 'set' || typeof p.value !== 'string' || new TextEncoder().encode(p.value).byteLength > 2_000_000) return new Response(null, {status: 400});
    const result = this.ctx.storage.transactionSync(() => {
      const old = sql.exec<{etag: string}>('SELECT etag FROM blobs WHERE key = ?', p.key!).toArray()[0];
      if ((p.onlyIfNew && old) || (p.onlyIfMatch && p.onlyIfMatch !== old?.etag)) return {modified: false};
      const etag = crypto.randomUUID();
      sql.exec('INSERT INTO blobs (key, value, etag) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, etag = excluded.etag', p.key!, p.value!, etag);
      return {modified: true, etag};
    });
    return Response.json(result);
  }
}
