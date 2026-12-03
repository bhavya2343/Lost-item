import { mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import pg from 'pg';

const { Pool, types } = pg;
types.setTypeParser(20, val => Number(val));
types.setTypeParser(1700, val => Number(val));

export function translatePlaceholders(sql) {
  let out = '';
  let index = 1;
  let inSingle = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingle && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingle = !inSingle;
      }
      continue;
    }
    if (!inSingle && ch === '?') {
      out += `$${index++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

export const POSTGRES_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  picture TEXT,
  created_at BIGINT NOT NULL,
  last_login_at BIGINT NOT NULL,
  suspended INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  csrf_token TEXT NOT NULL,
  expires_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS login_challenges (
  token_hash TEXT PRIMARY KEY,
  csrf_hash TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS google_workspace_accounts (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  email TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS item_reports (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('Lost', 'Found')),
  category TEXT NOT NULL,
  location TEXT NOT NULL,
  date TEXT NOT NULL,
  photo BYTEA,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'hidden')),
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at BIGINT
);
CREATE INDEX IF NOT EXISTS item_reports_owner ON item_reports(owner_id, created_at);
CREATE INDEX IF NOT EXISTS item_reports_public ON item_reports(status, resolved, created_at);
CREATE TABLE IF NOT EXISTS admin_roles (
  email TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK(role IN ('admin', 'moderator')),
  note TEXT NOT NULL DEFAULT '',
  added_by TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS complaints (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  reporter_name TEXT NOT NULL DEFAULT '',
  reporter_email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  category TEXT NOT NULL,
  details TEXT NOT NULL,
  report_id TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'resolved', 'dismissed')),
  resolution_note TEXT NOT NULL DEFAULT '',
  handled_by TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'info' CHECK(level IN ('info', 'warning', 'urgent')),
  kind TEXT NOT NULL DEFAULT 'announcement',
  audience TEXT NOT NULL DEFAULT 'all',
  user_id TEXT,
  report_id TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS categories (
  name TEXT PRIMARY KEY,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  built_in INTEGER NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS content_blocks (
  key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS map_overrides (
  place_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'caution', 'closed')),
  note TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS activity_logs_time ON activity_logs(created_at DESC);
CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at BIGINT NOT NULL
);
`;

const SQLITE_SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
${POSTGRES_SCHEMA.replaceAll('BIGINT', 'INTEGER').replaceAll('BYTEA', 'BLOB')}
`;

function isLocalPostgres(connectionString) {
  try {
    const url = new URL(connectionString);
    return ['localhost', '127.0.0.1', '::1'].includes(url.hostname) && !url.searchParams.has('sslmode');
  } catch {
    return false;
  }
}

export function createDb({ databaseUrl = '', databasePath = resolve('server/data/accounts.sqlite'), pool: injectedPool = null } = {}) {
  const url = (databaseUrl || '').trim();
  if (url || injectedPool) {
    const pool = injectedPool || new Pool({
      connectionString: url,
      max: 5,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 10000,
      ssl: isLocalPostgres(url) ? false : { rejectUnauthorized: false },
    });
    return {
      engine: 'postgres',
      async init() {
        await pool.query(POSTGRES_SCHEMA);
        await pool.query(`
          ALTER TABLE notifications ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'announcement';
          ALTER TABLE notifications ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'all';
          ALTER TABLE notifications ADD COLUMN IF NOT EXISTS user_id TEXT;
          ALTER TABLE notifications ADD COLUMN IF NOT EXISTS report_id TEXT;
          CREATE INDEX IF NOT EXISTS notifications_feed ON notifications(active, audience, created_at DESC);
        `);
      },
      async exec(sql) {
        await pool.query(sql);
      },
      async get(sql, ...params) {
        const res = await pool.query(translatePlaceholders(sql), params);
        return res.rows[0];
      },
      async all(sql, ...params) {
        const res = await pool.query(translatePlaceholders(sql), params);
        return res.rows;
      },
      async run(sql, ...params) {
        const res = await pool.query(translatePlaceholders(sql), params);
        return { changes: res.rowCount ?? 0 };
      },
      async getStats() {
        const res = await pool.query('SELECT pg_database_size(current_database()) AS size');
        return {
          engine: 'postgres',
          databasePath: 'supabase-postgres',
          fileSizeBytes: Number(res.rows[0]?.size || 0),
          integrity: 'ok (Supabase Postgres)',
        };
      },
      async cleanup() {},
      async close() {
        await pool.end?.();
      },
    };
  }

  let sqlite = null;
  async function openSqlite() {
    if (sqlite) return sqlite;
    const { DatabaseSync } = await import('node:sqlite');
    if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });
    sqlite = new DatabaseSync(databasePath);
    return sqlite;
  }

  return {
    engine: 'sqlite',
    async init() {
      const db = await openSqlite();
      db.exec(SQLITE_SCHEMA);
      const cols = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
      if (!cols.includes('suspended')) db.exec('ALTER TABLE users ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0');
      const notifCols = db.prepare('PRAGMA table_info(notifications)').all().map(c => c.name);
      if (!notifCols.includes('kind')) db.exec("ALTER TABLE notifications ADD COLUMN kind TEXT NOT NULL DEFAULT 'announcement'");
      if (!notifCols.includes('audience')) db.exec("ALTER TABLE notifications ADD COLUMN audience TEXT NOT NULL DEFAULT 'all'");
      if (!notifCols.includes('user_id')) db.exec('ALTER TABLE notifications ADD COLUMN user_id TEXT');
      if (!notifCols.includes('report_id')) db.exec('ALTER TABLE notifications ADD COLUMN report_id TEXT');
      db.exec('CREATE INDEX IF NOT EXISTS notifications_feed ON notifications(active, audience, created_at DESC);');
    },
    async exec(sql) {
      const db = await openSqlite();
      db.exec(sql);
    },
    async get(sql, ...params) {
      const db = await openSqlite();
      return db.prepare(sql).get(...params);
    },
    async all(sql, ...params) {
      const db = await openSqlite();
      return db.prepare(sql).all(...params);
    },
    async run(sql, ...params) {
      const db = await openSqlite();
      const res = db.prepare(sql).run(...params);
      return { changes: Number(res.changes || 0) };
    },
    async getStats() {
      const db = await openSqlite();
      let fileSizeBytes = null;
      if (databasePath !== ':memory:') {
        try { fileSizeBytes = statSync(databasePath).size; } catch { fileSizeBytes = null; }
      }
      const integrity = db.prepare('PRAGMA integrity_check(1)').get()?.integrity_check || 'unknown';
      return {
        engine: 'sqlite',
        databasePath: databasePath === ':memory:' ? ':memory:' : 'configured',
        fileSizeBytes,
        integrity,
      };
    },
    async cleanup() {
      const db = await openSqlite();
      if (databasePath !== ':memory:') db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    },
    async close() {
      sqlite?.close();
      sqlite = null;
    },
  };
}
