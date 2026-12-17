import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@kopees/core': path.resolve(__dirname, '../../packages/core/src/index.ts'),
      '@kopees/mcp/engine': path.resolve(__dirname, '../../packages/mcp/src/engine.ts'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/v1': 'http://localhost:8787',
      '/mcp': 'http://localhost:8787',
      '/health': 'http://localhost:8787',
    },
  },
});
