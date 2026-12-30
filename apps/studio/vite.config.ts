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

/**
 * Opens the connection to a cross-origin API (VITE_API_URL, e.g. https://api.kopees.com)
 * while the page loads, so the first session check doesn't pay for DNS, TCP and TLS.
 * `use-credentials` matches Studio's cookie-carrying requests. Same-origin setups get nothing.
 */
function preconnectApi(apiUrl: string | undefined): Plugin {
  let origin: string | null = null;
  try {
    origin = apiUrl ? new URL(apiUrl).origin : null;
  } catch {
    origin = null;
  }
  return {
    name: 'kopees-preconnect-api',
    transformIndexHtml() {
      return origin
        ? [{ tag: 'link', attrs: { rel: 'preconnect', href: origin, crossorigin: 'use-credentials' }, injectTo: 'head' }]
        : [];
    },
  };
}

const apiProxy = process.env.KOPEES_API_PROXY ?? 'http://localhost:8787';

export default defineConfig(({ mode }) => {
  const apiUrl = process.env.VITE_API_URL ?? loadEnv(mode, import.meta.dirname, 'VITE_').VITE_API_URL;
  return {
    plugins: [react(), securityHeaders(apiUrl), preconnectApi(apiUrl)],
    resolve: {
      alias: {
        '@kopees/core/fonts': path.resolve(import.meta.dirname, '../../packages/core/src/fontList.ts'),
        '@kopees/core/icons': path.resolve(import.meta.dirname, '../../packages/core/src/iconList.ts'),
        '@kopees/core': path.resolve(import.meta.dirname, '../../packages/core/src/index.ts'),
        '@kopees/mcp/templates': path.resolve(import.meta.dirname, '../../packages/mcp/src/templates.ts'),
        '@kopees/mcp/engine': path.resolve(import.meta.dirname, '../../packages/mcp/src/engine.ts'),
      },
    },
    build: {
      // Ten characters, not Vite's eight, gave every file a new name once. A browser could have kept
      // a wrong page for a year under an old one (worker/assets.ts).
      rollupOptions: { output: { entryFileNames: 'assets/[name]-[hash:10].js', chunkFileNames: 'assets/[name]-[hash:10].js', assetFileNames: 'assets/[name]-[hash:10][extname]' } },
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
  };
});
