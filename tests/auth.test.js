import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { mkdir, mkdtemp, rm, rmdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createAuthService } from '../server/auth.mjs';

const clientId = '123456789-test-client.apps.googleusercontent.com';
const credential = 'test-only-credential-with-an-injected-verifier';
const profile = { sub: 'google-test-subject-001', name: 'Alex Student', email: 'alex@example.test', email_verified: true, iss: 'https://accounts.google.com', aud: clientId };
const firstCookie = response => response.headers.getSetCookie()[0].split(';')[0];

async function fixture(t, options = {}) {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let time = Date.now(), lastChallenge, calls = 0;
  const service = createAuthService({ databasePath: ':memory:', clientId, origins: [origin], now: () => time,
    // This dependency exists only in isolated tests. The real app always uses Google's verifier.
    verifyToken: async value => { calls++; assert.equal(value, credential); return { ...profile, exp: Math.floor(time / 1000) + 3600, nonce: lastChallenge.nonce, ...options.claims }; }, ...options.service });
  server.on('request', service.handle);
  let closed = false;
  const close = async () => { if (closed) return; closed = true; await new Promise(resolve => server.close(resolve)); service.close(); };
  t.after(close);
  const request = (path, options = {}) => fetch(origin + path, { ...options, headers: { ...(options.method === 'POST' ? { Origin: origin } : {}), ...options.headers } });
  async function challenge() {
    const response = await request('/api/auth/challenge');
    lastChallenge = await response.json();
    return { ...lastChallenge, cookie: firstCookie(response) };
  }
  const login = async (ch, headers = {}, body = { credential }) => request('/api/auth/google', { method: 'POST', headers: { Cookie: ch.cookie, 'Content-Type': 'application/json', 'X-CSRF-Token': ch.csrfToken, ...headers }, body: JSON.stringify(body) });
  return { origin, request, challenge, login, close, advance: ms => { time += ms; }, calls: () => calls };
}

test('missing Google configuration stays signed out and cannot issue a login session', async t => {
  const app = await fixture(t, { service: { clientId: '' } });
  assert.deepEqual(await (await app.request('/api/auth/config')).json(), { enabled: false, clientId: null });
  assert.equal((await app.request('/api/auth/challenge')).status, 503);
  const response = await app.request('/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential }) });
  assert.equal(response.status, 503);
  assert.equal(app.calls(), 0);
  assert.equal((await (await app.request('/api/auth/session')).json()).user, null);
});

test('verified sign-in creates an opaque HttpOnly session that restores the same account and signs out', async t => {
  const app = await fixture(t), ch = await app.challenge();
  const response = await app.login(ch);
  assert.equal(response.status, 200);
  const session = await response.json(), cookie = firstCookie(response);
  assert.equal(session.user.name, profile.name);
  assert.equal(session.user.email, profile.email);
  assert.equal(session.user.provider, 'google');
  assert.match(session.user.id, /^[a-f0-9-]{36}$/);
  assert.match(response.headers.getSetCookie()[0], /HttpOnly; SameSite=Lax; Max-Age=604800/);
  assert.ok(!cookie.includes(credential));
  assert.ok(!cookie.includes(profile.sub));
  const restored = await (await app.request('/api/auth/session', { headers: { Cookie: cookie } })).json();
  assert.deepEqual(restored.user, session.user);
  const denied = await app.request('/api/auth/logout', { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(denied.status, 403);
  const out = await app.request('/api/auth/logout', { method: 'POST', headers: { Cookie: cookie, 'X-CSRF-Token': restored.csrfToken } });
  assert.equal(out.status, 200);
  assert.match(out.headers.getSetCookie()[0], /Max-Age=0/);
  assert.equal((await (await app.request('/api/auth/session', { headers: { Cookie: cookie } })).json()).user, null);
});

test('CSRF, untrusted origins, and challenge replay are rejected before creating sessions', async t => {
  const app = await fixture(t), ch = await app.challenge();
  assert.equal((await app.login(ch, { 'X-CSRF-Token': 'wrong-token' })).status, 403);
  assert.equal((await app.login(ch, { Origin: 'https://untrusted.example' })).status, 403);
  assert.equal((await app.login(ch, { Origin: '' })).status, 403);
  assert.equal(app.calls(), 0);
  const responses = await Promise.all([app.login(ch), app.login(ch)]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 403]);
  assert.equal(app.calls(), 1);
});

test('expired challenges and sessions are rejected', async t => {
  const app = await fixture(t), expired = await app.challenge();
  app.advance(11 * 60 * 1000);
  assert.equal((await app.login(expired)).status, 403);
  const response = await app.login(await app.challenge());
  const cookie = firstCookie(response);
  app.advance(8 * 24 * 60 * 60 * 1000);
  assert.equal((await (await app.request('/api/auth/session', { headers: { Cookie: cookie } })).json()).user, null);
});

for (const [label, claims] of [
  ['wrong audience', { aud: 'another-app.apps.googleusercontent.com' }],
  ['wrong issuer', { iss: 'https://untrusted.example' }],
  ['expired credential', { exp: 1 }],
  ['wrong nonce', { nonce: 'not-the-browser-challenge' }],
  ['unverified email', { email_verified: false }],
]) test(`Google claims with ${label} cannot create an account session`, async t => {
  const app = await fixture(t, { claims });
  const response = await app.login(await app.challenge());
  assert.equal(response.status, 401);
  assert.equal((await (await app.request('/api/auth/session')).json()).user, null);
});

test('a failed Google signature verification cannot create a session', async t => {
  const app = await fixture(t, { service: { verifyToken: async () => { throw new Error('Invalid signature'); } } });
  const response = await app.login(await app.challenge());
  assert.equal(response.status, 401);
  assert.ok(!response.headers.getSetCookie().some(cookie => cookie.startsWith('campusly_session=')));
});

test('identity uses Google subject rather than email, and sign-in rotates the previous session', async t => {
  const claims = {}, app = await fixture(t, { claims });
  const first = await app.login(await app.challenge()), firstSession = await first.json(), oldCookie = firstCookie(first);
  claims.email = 'updated-address@example.test';
  const ch = await app.challenge();
  const second = await app.login(ch, { Cookie: `${ch.cookie}; ${oldCookie}` }), newSession = await second.json();
  assert.equal(newSession.user.id, firstSession.user.id);
  assert.equal(newSession.user.email, claims.email);
  assert.equal((await (await app.request('/api/auth/session', { headers: { Cookie: oldCookie } })).json()).user, null);
});

test('unsupported content types and oversized credentials do not authenticate', async t => {
  const app = await fixture(t), ch = await app.challenge();
  assert.equal((await app.login(ch, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await app.login(ch, {}, { credential: 'x'.repeat(15000) })).status, 400);
  assert.equal(app.calls(), 0);
});

test('parallel requests with slow bodies can consume a sign-in challenge only once', async t => {
  const app = await fixture(t), ch = await app.challenge();
  const body = JSON.stringify({ credential });
  const requests = [];
  const responses = Array.from({ length: 2 }, () => new Promise((resolve, reject) => {
    const request = httpRequest(`${app.origin}/api/auth/google`, { method: 'POST', headers: { Origin: app.origin, Cookie: ch.cookie, 'X-CSRF-Token': ch.csrfToken, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, response => { response.resume(); response.once('end', () => resolve(response.statusCode)); });
    request.once('error', reject); request.write(body.slice(0, 5)); requests.push(request);
  }));
  await new Promise(resolve => setTimeout(resolve, 20));
  for (const request of requests) request.end(body.slice(5));
  assert.deepEqual((await Promise.all(responses)).sort(), [200, 403]);
  assert.equal(app.calls(), 1);
});

test('accounts and sessions survive reopening the SQLite store', async t => {
  await mkdir(resolve('artifacts/testing'), { recursive: true });
  const directory = await mkdtemp(resolve('artifacts/testing/auth-'));
  const databasePath = join(directory, 'accounts.sqlite');
  let first, second;
  try {
    first = await fixture(t, { service: { databasePath } });
    const response = await first.login(await first.challenge()), account = await response.json(), cookie = firstCookie(response);
    await first.close();
    second = await fixture(t, { service: { databasePath } });
    const restored = await (await second.request('/api/auth/session', { headers: { Cookie: cookie } })).json();
    assert.deepEqual(restored.user, account.user);
    const returned = await (await second.login(await second.challenge())).json();
    assert.equal(returned.user.id, account.user.id);
  } finally {
    await first?.close(); await second?.close();
    for (const suffix of ['', '-wal', '-shm']) await rm(databasePath + suffix, { force: true });
    await rmdir(directory);
  }
});

test('only an authorized admin can publish or hide a signed-in report and its photo', async t => {
  const claims = {};
  const app = await fixture(t, { claims, service: { adminEmails: ' Admin@Example.test ' } });
  async function signIn(identity) {
    Object.assign(claims, identity);
    const response = await app.login(await app.challenge());
    assert.equal(response.status, 200);
    const { user, csrfToken } = await response.json();
    const headers = { Cookie: firstCookie(response), 'X-CSRF-Token': csrfToken, 'Content-Type': 'application/json' };
    return { user, get: path => app.request(path, { headers }), post: (path, body, extra = {}) =>
      app.request(path, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body) }) };
  }

  const reporter = await signIn({ sub: 'reporter', email: 'student@example.test', hd: 'example.test' });
  const outsider = await signIn({ sub: 'outsider', email: 'admin@example.test', hd: undefined });
  const admin = await signIn({ sub: 'moderator', email: 'admin@example.test', hd: 'example.test' });
  assert.equal(reporter.user.isAdmin, false);
  assert.equal(outsider.user.isAdmin, false);
  assert.equal(admin.user.isAdmin, true);
  assert.equal((await app.request('/api/admin/reports')).status, 401);
  assert.equal((await outsider.get('/api/admin/reports')).status, 403);

  const photo = Buffer.from([255, 216, 255, 255, 217]);
  const item = { id: crypto.randomUUID(), type: 'Lost', title: 'Blue water bottle',
    description: 'Blue steel bottle with a white lid.', category: 'Everyday essentials',
    location: 'library', date: '2025-12-01', photo: `data:image/jpeg;base64,${photo.toString('base64')}` };
  assert.equal((await app.request('/api/reports', { method: 'POST' })).status, 401);
  assert.equal((await reporter.post('/api/reports', { ...item, date: '2025-02-30' })).status, 400);
  const created = await reporter.post('/api/reports', { ...item, status: 'approved', owner_id: admin.user.id });
  assert.equal(created.status, 201);
  const { report } = await created.json();
  assert.equal(report.status, 'pending');
  assert.equal((await reporter.post('/api/reports', item)).status, 201);
  const mine = (await (await reporter.get('/api/reports')).json()).mine;
  assert.deepEqual(mine.map(row => row.id), [item.id]);
  assert.deepEqual((await (await app.request('/api/reports')).json()).items, []);
  assert.equal((await app.request(report.photo)).status, 404);
  assert.equal((await outsider.get(report.photo)).status, 404);
  assert.equal((await admin.get(report.photo)).status, 200);
  assert.deepEqual(Buffer.from(await (await reporter.get(report.photo)).arrayBuffer()), photo);

  const reviewPath = `/api/admin/reports/${item.id}`;
  const approval = { status: 'approved', previousStatus: 'pending' };
  assert.equal((await outsider.post(reviewPath, approval)).status, 403);
  assert.equal((await admin.post(reviewPath, approval, { 'X-CSRF-Token': 'incorrect' })).status, 403);
  assert.equal((await admin.post(reviewPath, approval, { Origin: 'https://wrong.example' })).status, 403);
  const queue = (await (await admin.get('/api/admin/reports')).json()).reports;
  assert.deepEqual(queue.map(row => row.status), ['pending']);
  assert.equal((await admin.post(reviewPath, approval)).status, 200);
  assert.equal((await admin.post(reviewPath, { status: 'hidden', previousStatus: 'pending' })).status, 409);
  const publicList = await (await app.request('/api/reports')).json();
  assert.deepEqual(publicList.items.map(row => row.id), [item.id]);
  assert.doesNotMatch(JSON.stringify(publicList), /student@example|owner_id/);
  assert.equal((await app.request(report.photo)).status, 200);

  assert.equal((await admin.post(reviewPath, { status: 'hidden', previousStatus: 'approved' })).status, 200);
  assert.deepEqual((await (await app.request('/api/reports')).json()).items, []);
  assert.equal((await app.request(report.photo)).status, 404);
  assert.equal((await admin.post(reviewPath, { status: 'approved', previousStatus: 'hidden' })).status, 200);
  const reunitePath = `/api/reports/${item.id}/reunite`;
  assert.equal((await outsider.post(reunitePath, {})).status, 404);
  assert.equal((await reporter.post(reunitePath, {})).status, 200);
  assert.deepEqual((await (await app.request('/api/reports')).json()).items, []);
  assert.equal((await admin.post(reviewPath, { status: 'hidden', previousStatus: 'approved' })).status, 409);
});
