import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { blog, blogInputs } from './scripts/blog.mjs';
import { speedReports } from './scripts/speed.mjs';
import { LEGAL_PAGES, forPlans, legalReady, withoutLegalLinks } from './scripts/legal.mjs';

const here = import.meta.dirname;
// The pricing page, the links to it and what the legal pages say about paying are only in the built site once plans are sold.
const pricing = process.env.PRICING === '1';
// Drafts of the legal pages, and the links to them, stay out of it.
const legal = legalReady(pricing);
const extras = [...(pricing ? ['pricing'] : []), ...(legal ? LEGAL_PAGES : [])];
const withoutPricingLinks = (html: string) => html.replace(/^\s*<a href="\/pricing">[^<]*<\/a>\n/gm, '');

export default defineConfig({
  plugins: [
    react(),
    blog(extras),
    speedReports(process.env),
    { name: 'legal-plans', transformIndexHtml: { order: 'pre', handler: (html) => forPlans(html, pricing) } },
    { name: 'legal-links', apply: 'build', transformIndexHtml: (html) => (legal ? html : withoutLegalLinks(html)) },
    { name: 'pricing-links', apply: 'build', transformIndexHtml: (html) => (pricing ? html : withoutPricingLinks(html)) },
  ],
  resolve: {
    alias: {
      '@kopees/core/fonts': path.resolve(here, '../../packages/core/src/fontList.ts'),
      '@kopees/core/icons': path.resolve(here, '../../packages/core/src/iconList.ts'),
      '@kopees/core': path.resolve(here, '../../packages/core/src/index.ts'),
      '@kopees/mcp/templates': path.resolve(here, '../../packages/mcp/src/templates.ts'),
    },
  },
  build: {
    // Not `assets`: app.kopees.com serves this page next to Studio, which has its own.
    assetsDir: 'site',
    // `play` is the playable phone that the landing page opens in a frame.
    rollupOptions: {
      input: ['index', '404', 'play', ...extras, ...blogInputs].map((page) => path.resolve(here, `${page}.html`)),
      // Ten characters, for the reason in apps/studio/vite.config.ts.
      output: { entryFileNames: 'site/[name]-[hash:10].js', chunkFileNames: 'site/[name]-[hash:10].js', assetFileNames: 'site/[name]-[hash:10][extname]' },
    },
  },
  server: { port: 5174 },
});
