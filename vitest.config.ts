import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@kopees/core/fonts': path.resolve(__dirname, 'packages/core/src/fontList.ts'),
      '@kopees/core/icons': path.resolve(__dirname, 'packages/core/src/iconList.ts'),
      '@kopees/core': path.resolve(__dirname, 'packages/core/src/index.ts'),
      '@kopees/mcp/templates': path.resolve(__dirname, 'packages/mcp/src/templates.ts'),
      '@kopees/mcp/engine': path.resolve(__dirname, 'packages/mcp/src/engine.ts'),
      '@kopees/mcp': path.resolve(__dirname, 'packages/mcp/src/index.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['packages/**/*.test.ts', 'apps/**/*.test.ts', 'apps/**/*.test.tsx'],
  },
});
