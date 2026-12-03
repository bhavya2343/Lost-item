import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { createAuthService, LOCAL_ORIGINS } from './auth.mjs';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const port = Number(process.env.PORT || 5173);
const root = resolve('dist');
const service = createAuthService({
  clientId: process.env.GOOGLE_CLIENT_ID || '',
  adminEmails: process.env.ADMIN_EMAILS || '',
  origins: process.env.AUTH_ORIGINS ? process.env.AUTH_ORIGINS.split(',').map(value => value.trim()) : LOCAL_ORIGINS,
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
  databasePath: resolve(process.env.AUTH_DATABASE_PATH || 'server/data/accounts.sqlite'),
});
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const server = createServer(async (request, response) => {
  if (request.method === 'GET' && (request.url || '').split('?')[0] === '/api/health') {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    response.end(JSON.stringify({ ok: true }));
    return;
  }
  if (await service.handle(request, response)) return;
  if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405); response.end(); return; }
  try {
    const pathname = decodeURIComponent((request.url || '/').split('?')[0]);
    let file = resolve(root, `.${pathname}`);
    if (file !== root && !file.startsWith(root + sep)) { response.writeHead(403); response.end(); return; }
    try { if (!(await stat(file)).isFile()) file = resolve(root, 'index.html'); } catch { file = resolve(root, 'index.html'); }
    const content = await readFile(file);
    response.writeHead(200, { 'Content-Type': `${types[extname(file)] || 'application/octet-stream'}${['.html', '.js', '.css', '.json'].includes(extname(file)) ? '; charset=utf-8' : ''}`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups', 'Referrer-Policy': 'no-referrer-when-downgrade' });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch { response.writeHead(404); response.end('Build the website with npm run build first.'); }
});
server.once('close', service.close);
server.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Campusly is running at http://localhost:${port}/`));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
