import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { LEGAL_PAGES, legalReady, withoutLegalLinks } from './scripts/legal.mjs';

const here = import.meta.dirname;
// Drafts of the legal pages, and the links to them, stay out of the built site.
const legal = legalReady();
// The pricing page, and the links to it, are only in the built site once plans are sold.
const pricing = process.env.PRICING === '1';
const withoutPricingLinks = (html: string) => html.replace(/^\s*<a href="\/pricing">[^<]*<\/a>\n/gm, '');

export default defineConfig({
  plugins: [
    react(),
    { name: 'legal-links', apply: 'build', transformIndexHtml: (html) => (legal ? html : withoutLegalLinks(html)) },
    { name: 'pricing-links', apply: 'build', transformIndexHtml: (html) => (pricing ? html : withoutPricingLinks(html)) },
  ],
  resolve: {
    alias: {
      '@kopees/core': path.resolve(here, '../../packages/core/src/index.ts'),
      '@kopees/mcp/templates': path.resolve(here, '../../packages/mcp/src/templates.ts'),
    },
  },
  build: {
    // Not `assets`: app.kopees.com serves this page next to Studio, which has its own.
    assetsDir: 'site',
    // `play` is the playable phone that the landing page opens in a frame.
    rollupOptions: { input: ['index', 'play', ...(pricing ? ['pricing'] : []), ...(legal ? LEGAL_PAGES : [])].map((page) => path.resolve(here, `${page}.html`)) },
  },
  server: { port: 5174 },
});
