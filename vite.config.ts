import { defineConfig } from 'vite';

// CrazyGames serves HTML5 builds from a nested folder, so every asset URL must be
// relative. `base: './'` keeps the dist output relocatable.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5173 },
  build: {
    target: 'es2020',
    assetsInlineLimit: 8192,
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
});
