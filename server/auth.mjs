import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createReportRoutes } from './reports.mjs';
import { initAdminStore, createAdminRoutes } from './admin.mjs';
import { OAuth2Client } from 'google-auth-library';

const CHALLENGE_LIFETIME = 10 * 60 * 1000;
export const LOCAL_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173', 'http://127.0.0.1:4173'];
const randomToken = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
const equal = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};
const validClientId = value => /^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(value);

export function createGoogleVerifier(clientId) {
  const client = new OAuth2Client(clientId);
  return async credential => {
    let timer;
    try {
      const ticket = await Promise.race([
        client.verifyIdToken({ idToken: credential, audience: clientId }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Google verification timed out')), 15000); timer.unref?.(); }),
      ]);
      return ticket.getPayload();
    } finally { clearTimeout(timer); }
  };
}

function cookies(request) {
  const result = {};
  for (const part of (request.headers.cookie || '').split(';')) {
    const separator = part.indexOf('=');
    if (separator > 0) result[part.slice(0, separator).trim()] = part.slice(separator + 1).trim();
  }
  return result;
}

async function jsonBody(request, limit = 16 * 1024) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] || '')) throw Object.assign(new Error('Expected a JSON request.'), { status: 415 });
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      request.resume();
      throw Object.assign(new Error('Request is too large.'), { status: 413 });
    }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(new Error('Invalid JSON request.'), { status: 400 }); }
}

function profilePicture(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com')) ? url.href : null;
  } catch { return null; }
}

export function createAuthService({ clientId = '', origins = LOCAL_ORIGINS, databasePath = resolve('server/data/accounts.sqlite'), adminEmails = '', verifyToken, now = Date.now } = {}) {
  clientId = clientId.trim();
  const enabled = validClientId(clientId);
  const adminAddresses = new Set(adminEmails.split(',').map(email => email.trim().toLowerCase()).filter(Boolean));
  const allowedOrigins = new Set(origins.map(origin => {
    const url = new URL(origin.trim());
    if (url.origin !== origin.trim()) throw new Error('AUTH_ORIGINS must contain origins without paths or trailing slashes.');
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('Authentication requires HTTPS outside localhost.');
    return url.origin;
  }));
  const allowedHosts = new Set([...allowedOrigins].map(origin => new URL(origin).host));
  const secure = [...allowedOrigins].some(origin => origin.startsWith('https:'));
  const sessionCookie = secure ? '__Host-campusly_session' : 'campusly_session';
  const challengeCookie = secure ? '__Host-campusly_challenge' : 'campusly_challenge';
  if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec(`PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL, email TEXT NOT NULL, picture TEXT,
      created_at INTEGER NOT NULL, last_login_at INTEGER NOT NULL,
      suspended INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
      csrf_token TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS login_challenges (
      token_hash TEXT PRIMARY KEY, csrf_hash TEXT NOT NULL,
      nonce TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS google_workspace_accounts (
      user_id TEXT PRIMARY KEY REFERENCES users(id), email TEXT NOT NULL
    );`);
  const userCols = db.prepare('PRAGMA table_info(users)').all().map(col => col.name);
  if (!userCols.includes('suspended')) db.exec('ALTER TABLE users ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0');

  const store = initAdminStore({ db, now });
  const workspaceEmail = db.prepare('SELECT email FROM google_workspace_accounts WHERE user_id = ?');
  const setWorkspaceEmail = db.prepare('INSERT INTO google_workspace_accounts VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET email = excluded.email');
  const clearWorkspaceEmail = db.prepare('DELETE FROM google_workspace_accounts WHERE user_id = ?');
  const verify = verifyToken || createGoogleVerifier(clientId);
  const attempts = new Map();
  const cookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? '; Secure' : ''}`;
  function send(response, status, data, setCookies = []) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(setCookies.length ? { 'Set-Cookie': setCookies } : {}) });
    response.end(JSON.stringify(data));
    return true;
  }
  function getSession(request) {
    const token = cookies(request)[sessionCookie];
    if (!token || !/^[a-zA-Z0-9_-]{43}$/.test(token)) return null;
    return db.prepare(`SELECT sessions.token_hash, sessions.csrf_token, sessions.expires_at, users.*
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE token_hash = ? AND expires_at > ? AND users.suspended = 0`).get(digest(token), now()) || null;
  }
  function getRole(user) {
    if (!enabled || !user || user.suspended) return null;
    const email = user.email.toLowerCase();
    // Google is authoritative for Gmail and for Workspace identities with a verified hosted-domain claim.
    if (!(email.endsWith('@gmail.com') || workspaceEmail.get(user.id)?.email === email)) return null;
    if (adminAddresses.has(email)) return 'admin';
    return store.getDbRole(email);
  }
  const isAdmin = user => {
    const role = getRole(user);
    return role === 'admin' || role === 'moderator';
  };
  const validCsrf = (session, request) => equal(session?.csrf_token, request.headers['x-csrf-token']);
  const publicUser = user => {
    const role = getRole(user) || 'user';
    return {
      id: user.id, name: user.name, email: user.email, picture: user.picture,
      joinedAt: new Date(user.created_at).toISOString(), provider: 'google',
      isAdmin: role === 'admin' || role === 'moderator',
      role,
      isSuperAdmin: enabled && adminAddresses.has(user.email.toLowerCase()) && role === 'admin',
    };
  };
  const reportsEnabled = enabled && (adminAddresses.size > 0 || store.hasRoles());
  const reports = createReportRoutes({ db, enabled: reportsEnabled, store, getSession, getRole, isAdmin, validCsrf, send, jsonBody, now });
  const adminRoutes = createAdminRoutes({ db, store, enabled, adminAddresses, getSession, getRole, validCsrf, send, jsonBody, now, databasePath, clientId, origins: [...allowedOrigins], secure });
  function rateLimited(request) {
    const key = request.socket.remoteAddress || 'local';
    const time = now(), previous = attempts.get(key);
    for (const [address, value] of attempts) if (value.until < time) attempts.delete(address);
    if (!previous || previous.until < time) { attempts.set(key, { count: 1, until: time + 60000 }); return false; }
    previous.count++;
    return previous.count > store.getRateLimit();
  }

  async function handle(request, response, next) {
    const path = (request.url || '').split('?')[0];
    const reportPath = path === '/api/reports' || path.startsWith('/api/reports/') || path === '/api/admin/reports' || path.startsWith('/api/admin/reports/');
    const adminOrSitePath = path === '/api/site' || path === '/api/complaints' || path.startsWith('/api/complaints/') || path.startsWith('/api/admin/');
    if (!path.startsWith('/api/auth/') && !reportPath && !adminOrSitePath) { if (next) next(); return false; }
    try {
      if (!allowedHosts.has(request.headers.host)) { send(response, 403, { error: 'This address is not enabled for accounts.' }); return true; }
      if (request.method === 'POST' && !allowedOrigins.has(request.headers.origin)) { send(response, 403, { error: 'This request came from an unexpected website.' }); return true; }
      if (reportPath) { await reports(request, response, path); return true; }
      if (adminOrSitePath) {
        if (await adminRoutes(request, response, path)) return true;
        send(response, 404, { error: 'Admin endpoint not found.' });
        return true;
      }
      if (request.method === 'GET' && path === '/api/auth/config') {
        send(response, 200, { enabled, clientId: enabled ? clientId : null }); return true;
      }
      if (request.method === 'GET' && path === '/api/auth/session') {
        const session = getSession(request);
        send(response, 200, { user: session ? publicUser(session) : null, csrfToken: session?.csrf_token || null }); return true;
      }
      if (request.method === 'GET' && path === '/api/auth/challenge') {
        if (!enabled) { send(response, 503, { error: 'Google sign-in setup is pending.' }); return true; }
        if (rateLimited(request)) { send(response, 429, { error: 'Too many sign-in attempts. Try again in a minute.' }); return true; }
        const token = randomToken(), csrfToken = randomToken(), nonce = randomToken();
        db.prepare('DELETE FROM login_challenges WHERE expires_at <= ?').run(now());
        db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now());
        db.prepare('INSERT INTO login_challenges VALUES (?, ?, ?, ?)').run(digest(token), digest(csrfToken), nonce, now() + CHALLENGE_LIFETIME);
        send(response, 200, { csrfToken, nonce }, [cookie(challengeCookie, token, CHALLENGE_LIFETIME / 1000)]); return true;
      }
      if (request.method === 'POST' && path === '/api/auth/google') {
        if (!enabled) { send(response, 503, { error: 'Google sign-in setup is pending.' }); return true; }
        if (rateLimited(request)) { send(response, 429, { error: 'Too many sign-in attempts. Try again in a minute.' }); return true; }
        const token = cookies(request)[challengeCookie];
        const csrfToken = request.headers['x-csrf-token'];
        const challenge = token && /^[a-zA-Z0-9_-]{43}$/.test(token) ? db.prepare('SELECT * FROM login_challenges WHERE token_hash = ? AND expires_at > ?').get(digest(token), now()) : null;
        if (!challenge || typeof csrfToken !== 'string' || !equal(challenge.csrf_hash, digest(csrfToken))) { send(response, 403, { error: 'Your sign-in request expired. Please try again.' }); return true; }
        const body = await jsonBody(request);
        if (typeof body?.credential !== 'string' || body.credential.length < 20 || body.credential.length > 12000) { send(response, 400, { error: 'Google did not return a valid sign-in response.' }); return true; }
        // Consume before awaiting Google verification: parallel requests cannot reuse this challenge.
        const consumed = db.prepare('DELETE FROM login_challenges WHERE token_hash = ?').run(challenge.token_hash);
        if (consumed.changes !== 1) { send(response, 403, { error: 'Your sign-in request expired. Please try again.' }); return true; }
        let payload;
        try { payload = await verify(body.credential); } catch { send(response, 401, { error: 'Google sign-in could not be verified. Please try again.' }, [cookie(challengeCookie, '', 0)]); return true; }
        const issuerValid = ['accounts.google.com', 'https://accounts.google.com'].includes(payload?.iss);
        const audienceValid = payload?.aud === clientId;
        if (!issuerValid || !audienceValid || !Number.isFinite(payload?.exp) || payload.exp * 1000 <= now() || !equal(payload?.nonce, challenge.nonce) || payload?.email_verified !== true || typeof payload?.sub !== 'string' || !payload.sub || typeof payload?.email !== 'string' || payload.email.length > 320) {
          send(response, 401, { error: 'Google sign-in could not be verified. Please try again.' }, [cookie(challengeCookie, '', 0)]); return true;
        }
        const time = now();
        const name = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim().slice(0, 120) : 'Campusly member';
        db.prepare(`INSERT INTO users (id, google_sub, name, email, picture, created_at, last_login_at, suspended) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
          ON CONFLICT(google_sub) DO UPDATE SET name=excluded.name, email=excluded.email,
          picture=excluded.picture, last_login_at=excluded.last_login_at`).run(randomUUID(), payload.sub, name, payload.email, profilePicture(payload.picture), time, time);
        const user = db.prepare('SELECT * FROM users WHERE google_sub = ?').get(payload.sub);
        if (user.suspended) {
          send(response, 403, { error: 'This account has been suspended by an administrator.' }, [cookie(challengeCookie, '', 0)]);
          return true;
        }
        if (typeof payload.hd === 'string' && payload.hd.trim()) setWorkspaceEmail.run(user.id, user.email.toLowerCase());
        else clearWorkspaceEmail.run(user.id);
        const previous = getSession(request);
        if (previous) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(previous.token_hash);
        const sessionToken = randomToken(), sessionCsrf = randomToken();
        const sessionLifetime = store.getSessionLifetimeMs();
        db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(digest(sessionToken), user.id, sessionCsrf, time + sessionLifetime);
        store.logActivity({ actorEmail: user.email, actorRole: getRole(user) || 'user', action: 'auth.login', targetType: 'user', targetId: user.id });
        send(response, 200, { user: publicUser(user), csrfToken: sessionCsrf }, [cookie(sessionCookie, sessionToken, Math.floor(sessionLifetime / 1000)), cookie(challengeCookie, '', 0)]); return true;
      }
      if (request.method === 'POST' && path === '/api/auth/logout') {
        const session = getSession(request);
        if (session && !validCsrf(session, request)) { send(response, 403, { error: 'Please refresh the page and try signing out again.' }); return true; }
        if (session) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.token_hash);
        send(response, 200, { user: null }, [cookie(sessionCookie, '', 0), cookie(challengeCookie, '', 0)]); return true;
      }
      send(response, 404, { error: 'Account endpoint not found.' }); return true;
    } catch (error) {
      if (!response.headersSent) send(response, error.status || 500, { error: error.status ? error.message : 'The account service is temporarily unavailable. Please try again.' });
      return true;
    }
  }
  return { handle, close: () => db.close() };
}
