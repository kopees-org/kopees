import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const here = import.meta.dirname;

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@kopees/core': path.resolve(here, '../../packages/core/src/index.ts'),
      '@kopees/mcp/templates': path.resolve(here, '../../packages/mcp/src/templates.ts'),
    },
  },
  build: {
    // `play` is the playable phone that the landing page opens in a frame.
    rollupOptions: { input: ['index', 'play', 'privacy', 'terms', 'data-processing'].map((page) => path.resolve(here, `${page}.html`)) },
  },
  server: { port: 5174 },
});
