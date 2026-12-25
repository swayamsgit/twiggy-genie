// Storage: one JSON record per user, session and shared group cart.
//
// In production this is Cloudflare KV (see ARCHITECTURE.md for why KV, and what
// the tradeoff costs). Locally the same interface is backed by a Map, so the Node
// server, the tests and the eval script exercise the exact same code path.

const USER_PREFIX = 'u:';
const SESSION_PREFIX = 's:';
const GROUP_PREFIX = 'g:';

export class Store {
  constructor(kv) {
    this.kv = kv;
  }

  async _get(key) {
    const raw = await this.kv.get(key);
    if (raw == null) return null;
    if (typeof raw === 'object') return raw;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async _put(key, value) {
    await this.kv.put(key, JSON.stringify(value));
    return value;
  }

  async _delete(key) {
    await this.kv.delete(key);
  }

  getUser(id) {
    return this._get(USER_PREFIX + id);
  }

  saveUser(user) {
    user.updated_at = new Date().toISOString();
    return this._put(USER_PREFIX + user.id, user);
  }

  getSession(id) {
    return this._get(SESSION_PREFIX + id);
  }

  saveSession(session) {
    return this._put(SESSION_PREFIX + session.id, session);
  }

  // Atomic counter, used for limits that must hold across isolates. Falls back
  // to the local map when the backend has no atomic bump (tests, Node server).
  bump(key, ttlSeconds) {
    return this.kv.bump(key, ttlSeconds);
  }

  // Several counters in one round trip: the mint guard needs a per-minute and a
  // per-hour count together, and two calls doubled the cost of every mint.
  bumpMany(items) {
    if (typeof this.kv.bumpMany === 'function') return this.kv.bumpMany(items);
    return Promise.all(items.map(({ key, ttlSeconds }) => this.kv.bump(key, ttlSeconds)));
  }

  getGroup(token) {
    return this._get(GROUP_PREFIX + token);
  }

  saveGroup(group) {
    return this._put(GROUP_PREFIX + group.token, group);
  }
}

// Local/Node KV shim. Mirrors the parts of the Workers KV API we use.
export class MemoryKV {
  constructor() {
    this.map = new Map();
  }

  async get(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }

  async put(key, value) {
    this.map.set(key, value);
  }

  async delete(key) {
    this.map.delete(key);
  }

  async bumpMany(items) {
    const out = [];
    for (const { key, ttlSeconds } of items) out.push(await this.bump(key, ttlSeconds));
    return out;
  }

  async bump(key, ttlSeconds = 60) {
    const now = Date.now();
    const current = this.map.get(key);
    if (!current || current.expires_at <= now) {
      const fresh = { n: 1, expires_at: now + ttlSeconds * 1000 };
      this.map.set(key, fresh);
      return fresh.n;
    }
    current.n += 1;
    this.map.set(key, current);
    return current.n;
  }
}

// ---------------------------------------------------------------------------
// Durable Object store (primary in production)
//
// KV free-tier puts are capped per day; a single busy demo day exhausted them
// and every write returned 429 while reads kept working. Durable Objects have
// their own free allowance, so state that needs writes lives here instead.
// Each shard is one SQLite-backed DO holding a plain key/value table.
// ---------------------------------------------------------------------------

const SHARDS = 8;

export class StoreDO {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at TEXT NOT NULL)'
    );
  }

  async fetch(request) {
    const url = new URL(request.url);
    const op = url.pathname.replace(/^\//, '');
    const sql = this.ctx.storage.sql;
    if (op === 'get') {
      const k = url.searchParams.get('k') || '';
      const rows = [...sql.exec('SELECT v FROM kv WHERE k = ?', k)];
      if (!rows.length) return new Response('', { status: 404 });
      return new Response(rows[0].v, { headers: { 'content-type': 'text/plain' } });
    }
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    if (op === 'put') {
      if (typeof body.k !== 'string') return new Response('k required', { status: 400 });
      sql.exec(
        'INSERT INTO kv (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at',
        body.k,
        String(body.v),
        new Date().toISOString()
      );
      return new Response('ok');
    }
    if (op === 'delete') {
      sql.exec('DELETE FROM kv WHERE k = ?', String(body.k));
      return new Response('ok');
    }
    if (op === 'bumpmany') {
      const items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) return new Response(JSON.stringify({ counts: [] }), { headers: { 'content-type': 'application/json' } });
      const now = Date.now();
      sql.exec('CREATE TABLE IF NOT EXISTS counter (k TEXT PRIMARY KEY, n INTEGER NOT NULL, expires_at INTEGER NOT NULL)');
      sql.exec('DELETE FROM counter WHERE expires_at <= ?', now);
      const counts = [];
      for (const item of items) {
        if (typeof item.k !== 'string') {
          counts.push(0);
          continue;
        }
        const ttl = Number(item.ttl || 60);
        sql.exec(
          'INSERT INTO counter (k, n, expires_at) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1',
          item.k,
          now + ttl * 1000
        );
        const rows = [...sql.exec('SELECT n FROM counter WHERE k = ?', item.k)];
        counts.push(rows.length ? rows[0].n : 0);
      }
      return new Response(JSON.stringify({ counts }), { headers: { 'content-type': 'application/json' } });
    }
    if (op === 'bump') {
      if (typeof body.k !== 'string') return new Response('k required', { status: 400 });
      const ttl = Number(body.ttl || 60);
      const now = Date.now();
      sql.exec('CREATE TABLE IF NOT EXISTS counter (k TEXT PRIMARY KEY, n INTEGER NOT NULL, expires_at INTEGER NOT NULL)');
      sql.exec('DELETE FROM counter WHERE expires_at <= ?', now);
      sql.exec(
        'INSERT INTO counter (k, n, expires_at) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1',
        body.k,
        now + ttl * 1000
      );
      const rows = [...sql.exec('SELECT n FROM counter WHERE k = ?', body.k)];
      return new Response(JSON.stringify({ n: rows.length ? rows[0].n : 0 }), { headers: { 'content-type': 'application/json' } });
    }
    if (op === 'count') {
      const rows = [...sql.exec('SELECT count(*) AS n FROM kv')];
      return new Response(JSON.stringify({ count: rows[0].n }), { headers: { 'content-type': 'application/json' } });
    }
    return new Response('bad op', { status: 400 });
  }
}

// Client that speaks the same get/put/delete shape as KV, so Store and the rest
// of the app do not care which backend is behind it.
export class DurableStore {
  constructor(namespace, shards = SHARDS) {
    this.ns = namespace;
    this.shards = shards;
  }

  _stub(key) {
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
    const name = 'shard-' + (Math.abs(h) % this.shards);
    return this.ns.get(this.ns.idFromName(name));
  }

  async _call(key, path, init) {
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await this._stub(key).fetch('https://store.internal/' + path, init);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('store unavailable');
  }

  async get(key) {
    const res = await this._call(key, 'get?k=' + encodeURIComponent(key), { method: 'GET' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('store get failed: ' + res.status);
    return await res.text();
  }

  async put(key, value) {
    const res = await this._call(key, 'put', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ k: key, v: typeof value === 'string' ? value : String(value) }),
    });
    if (!res.ok) throw new Error('store put failed: ' + res.status);
  }

  async bumpMany(items) {
    const res = await this._call(items[0] ? items[0].key : 'counters', 'bumpmany', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items: items.map(({ key, ttlSeconds }) => ({ k: key, ttl: ttlSeconds })) }),
    });
    if (!res.ok) throw new Error('store bumpmany failed: ' + res.status);
    const body = await res.json();
    return body.counts;
  }

  async bump(key, ttlSeconds = 60) {
    const res = await this._call(key, 'bump', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ k: key, ttl: ttlSeconds }),
    });
    if (!res.ok) throw new Error('store bump failed: ' + res.status);
    const body = await res.json();
    return Number(body.n);
  }

  async delete(key) {
    const res = await this._call(key, 'delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ k: key }),
    });
    if (!res.ok) throw new Error('store delete failed: ' + res.status);
  }
}
