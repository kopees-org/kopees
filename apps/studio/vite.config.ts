import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { headersFile } from './src/securityHeaders';

/** Emits dist/_headers (CSP, HSTS, caching) for Cloudflare static assets. */
function securityHeaders(apiUrl: string | undefined): Plugin {
  return {
    name: 'kopees-security-headers',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(apiUrl) });
    },
  };
}

const apiProxy = process.env.KOPEES_API_PROXY ?? 'http://localhost:8787';

export default defineConfig(({ mode }) => ({
  plugins: [react(), securityHeaders(process.env.VITE_API_URL ?? loadEnv(mode, import.meta.dirname, 'VITE_').VITE_API_URL)],
  resolve: {
    alias: {
      '@kopees/core': path.resolve(import.meta.dirname, '../../packages/core/src/index.ts'),
      '@kopees/mcp/engine': path.resolve(import.meta.dirname, '../../packages/mcp/src/engine.ts'),
    },
  },
  server: {
    port: 5173,
    // Keep the browser's Host header (localhost:5173), so the API builds sign-in redirect
    // URLs and cookies for the origin Studio actually runs on.
    // KOPEES_API_PROXY points the dev proxy at an API on another port.
    proxy: {
      '/v1': { target: apiProxy, changeOrigin: false },
      '/mcp': { target: apiProxy, changeOrigin: false },
      '/health': { target: apiProxy, changeOrigin: false },
    },
  },
}));
