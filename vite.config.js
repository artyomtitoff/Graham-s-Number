import { defineConfig } from 'vite';

// Base path matches the GitHub Pages project site: /Graham-s-Number/
export default defineConfig({
  base: '/Graham-s-Number/',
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
