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
    // The page itself, and the playable phone it opens in a frame.
    rollupOptions: { input: { index: path.resolve(here, 'index.html'), play: path.resolve(here, 'play.html') } },
  },
  server: { port: 5174 },
});
