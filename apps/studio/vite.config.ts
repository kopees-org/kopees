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

export default defineConfig(({ mode }) => ({
  plugins: [react(), securityHeaders(process.env.VITE_API_URL ?? loadEnv(mode, __dirname, 'VITE_').VITE_API_URL)],
  resolve: {
    alias: {
      '@kopees/core': path.resolve(__dirname, '../../packages/core/src/index.ts'),
      '@kopees/mcp/engine': path.resolve(__dirname, '../../packages/mcp/src/engine.ts'),
    },
  },
  server: {
    port: 5173,
    // Keep the browser's Host header (localhost:5173), so the API builds sign-in redirect
    // URLs and cookies for the origin Studio actually runs on.
    proxy: {
      '/v1': { target: 'http://localhost:8787', changeOrigin: false },
      '/mcp': { target: 'http://localhost:8787', changeOrigin: false },
      '/health': { target: 'http://localhost:8787', changeOrigin: false },
    },
  },
}));
