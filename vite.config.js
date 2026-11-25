import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { accountPlugin } from './server/vite-auth.mjs';

export default defineConfig(({ mode }) => ({
  plugins: [react(), accountPlugin(loadEnv(mode, process.cwd(), ''))],
  server: { port: 5173, strictPort: true, headers: { 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups', 'Referrer-Policy': 'no-referrer-when-downgrade' } },
  preview: { port: 4173, strictPort: true, headers: { 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups', 'Referrer-Policy': 'no-referrer-when-downgrade' } },
}));
