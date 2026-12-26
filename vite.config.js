import { defineConfig } from 'vite';

// Relative base ('./') makes the built site portable: it resolves correctly on
// Netlify (root), GitHub Pages (project subpath), or any static host, and even
// when opened from the filesystem. No host-specific path is hard-coded.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2020',
    cssMinify: true,
    assetsInlineLimit: 0,
  },
  server: {
    host: true,
    allowedHosts: ['.e2b.app'],
  },
  preview: {
    allowedHosts: ['.e2b.app'],
  },
});
