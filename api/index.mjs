import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuthService, LOCAL_ORIGINS } from '../server/auth.mjs';

function resolveOrigins() {
  if (process.env.AUTH_ORIGINS) {
    return process.env.AUTH_ORIGINS.split(',').map(value => value.trim()).filter(Boolean);
  }
  const origins = [...LOCAL_ORIGINS];
  for (const host of [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL]) {
    if (host) origins.push(`https://${host.trim()}`);
  }
  return [...new Set(origins)];
}

function getService() {
  if (!globalThis.__campuslyAuthService) {
    globalThis.__campuslyAuthService = createAuthService({
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      adminEmails: process.env.ADMIN_EMAILS || '',
      origins: resolveOrigins(),
      databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
      databasePath: process.env.AUTH_DATABASE_PATH || join(tmpdir(), 'campusly.sqlite'),
    });
  }
  return globalThis.__campuslyAuthService;
}

function normalizeRequestUrl(request) {
  const url = new URL(request.url || '/', 'http://localhost');
  const rewrittenPath = url.searchParams.get('__path');
  if (rewrittenPath) {
    url.searchParams.delete('__path');
    const qs = url.searchParams.toString();
    const cleanPath = rewrittenPath.startsWith('/') ? rewrittenPath : `/${rewrittenPath}`;
    return qs ? `${cleanPath}?${qs}` : cleanPath;
  }
  return request.url || '/';
}

export default async function handler(request, response) {
  const effectiveUrl = normalizeRequestUrl(request);
  const path = effectiveUrl.split('?')[0];
  if (request.method === 'GET' && path === '/api/health') {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({
      ok: true,
      engine: (process.env.DATABASE_URL || process.env.POSTGRES_URL) ? 'postgres' : 'sqlite',
      googleConfigured: Boolean((process.env.GOOGLE_CLIENT_ID || '').trim()),
    }));
    return;
  }
  const forwardedRequest = effectiveUrl === request.url
    ? request
    : new Proxy(request, { get: (target, prop) => (prop === 'url' ? effectiveUrl : Reflect.get(target, prop, target)) });
  const handled = await getService().handle(forwardedRequest, response);
  if (!handled && !response.headersSent) {
    response.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: 'API endpoint not found.' }));
  }
}
