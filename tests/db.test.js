import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createDb, POSTGRES_SCHEMA, translatePlaceholders } from '../server/db.mjs';
import { createAuthService } from '../server/auth.mjs';
import vercelHandler from '../api/index.mjs';

test('translatePlaceholders converts ? outside single quotes to $1, $2, ...', () => {
  assert.equal(
    translatePlaceholders("SELECT * FROM users WHERE email = ? AND note = 'what?' AND id = ?"),
    "SELECT * FROM users WHERE email = $1 AND note = 'what?' AND id = $2",
  );
});

test('Postgres adapter initializes Supabase schema, translates queries, and reports stats', async () => {
  const calls = [];
  let ended = false;
  const mockPool = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes('pg_database_size')) return { rows: [{ size: 204800 }], rowCount: 1 };
      if (sql.startsWith('SELECT')) return { rows: [{ id: 'u1', email: 'a@gmail.com' }], rowCount: 1 };
      return { rows: [], rowCount: 2 };
    },
    async end() { ended = true; },
  };
  const db = createDb({ databaseUrl: 'postgresql://user:pass@pooler.supabase.com:6543/postgres', pool: mockPool });
  assert.equal(db.engine, 'postgres');
  await db.init();
  assert.equal(calls[0].sql, POSTGRES_SCHEMA);
  const row = await db.get('SELECT * FROM users WHERE id = ?', 'u1');
  assert.equal(row.email, 'a@gmail.com');
  assert.ok(calls.some(c => c.sql === 'SELECT * FROM users WHERE id = $1'));
  const res = await db.run('UPDATE users SET suspended = ? WHERE id = ?', 1, 'u1');
  assert.equal(res.changes, 2);
  const stats = await db.getStats();
  assert.equal(stats.engine, 'postgres');
  assert.equal(stats.fileSizeBytes, 204800);
  await db.close();
  assert.equal(ended, true);
});

test('auth service accepts Vercel pre-parsed request.body and vercel handler serves /api/health', async t => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const service = createAuthService({ databasePath: ':memory:', origins: [origin] });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await service.close();
  });

  // Simulate Vercel pre-parsed body on POST /api/complaints
  const fakeReq = {
    url: '/api/complaints',
    method: 'POST',
    headers: { host: new URL(origin).host, origin, 'content-type': 'application/json' },
    body: { subject: 'Broken map pin', category: 'Map correction', details: 'The block 32 pin needs a small nudge.' },
    readableEnded: true,
    socket: { remoteAddress: '127.0.0.1' },
  };
  let statusCode, bodyText = '';
  const fakeRes = {
    headersSent: false,
    writeHead(code) { statusCode = code; this.headersSent = true; },
    end(chunk) { bodyText += chunk || ''; },
  };
  await service.handle(fakeReq, fakeRes);
  assert.equal(statusCode, 201);
  assert.equal(JSON.parse(bodyText).complaint.subject, 'Broken map pin');

  // Verify Vercel handler health route and rewritten __path routing
  let hStatus, hBody = '';
  await vercelHandler(
    { method: 'GET', url: '/api/index?__path=/api/health', headers: {} },
    { headersSent: false, writeHead(c) { hStatus = c; this.headersSent = true; }, end(c) { hBody += c || ''; } },
  );
  assert.equal(hStatus, 200);
  assert.equal(JSON.parse(hBody).ok, true);

  let cfgStatus, cfgBody = '';
  await vercelHandler(
    { method: 'GET', url: '/api/index?__path=/api/auth/config', headers: { host: 'localhost:5173' } },
    { headersSent: false, writeHead(c) { cfgStatus = c; this.headersSent = true; }, end(c) { cfgBody += c || ''; } },
  );
  assert.equal(cfgStatus, 200);
  assert.equal(JSON.parse(cfgBody).enabled, false);
});
