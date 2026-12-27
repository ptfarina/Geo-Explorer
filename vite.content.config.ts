import { defineConfig } from 'vite';

// Content script injetado nas páginas do Google Maps: isolado, IIFE sem imports externos.
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: 'src/content/map-watcher.ts',
      formats: ['iife'],
      name: 'GeoExplorerMapWatcher',
      fileName: () => 'content/map-watcher.js',
    },
    rollupOptions: {
      output: { inlineDynamicImports: true },
    },
  },
});
