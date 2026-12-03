import { createAuthService, LOCAL_ORIGINS } from './auth.mjs';
import { resolve } from 'node:path';

export function accountPlugin(env) {
  let service;
  const attach = server => {
    service = createAuthService({
      clientId: env.GOOGLE_CLIENT_ID || '',
      adminEmails: env.ADMIN_EMAILS || '',
      origins: env.AUTH_ORIGINS ? env.AUTH_ORIGINS.split(',').map(s => s.trim()) : LOCAL_ORIGINS,
      databaseUrl: env.DATABASE_URL || env.POSTGRES_URL || '',
      databasePath: resolve(env.AUTH_DATABASE_PATH || 'server/data/accounts.sqlite'),
    });
    server.middlewares.use((request, response, next) => { void service.handle(request, response, next); });
    server.httpServer?.once('close', () => service?.close());
  };
  return { name: 'campusly-accounts', configureServer: attach, configurePreviewServer: attach };
}
