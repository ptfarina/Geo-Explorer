import { defineConfig } from 'vite';

// Firefox MV3 usa event page com background.scripts (não service worker).
// O bundle precisa ser IIFE autossuficiente, sem imports dinâmicos nem CSS.
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    cssCodeSplit: false,
    lib: {
      entry: 'src/background.ts',
      formats: ['iife'],
      name: 'GeoExplorerBackground',
      fileName: () => 'background.js',
    },
    rollupOptions: {
      output: { inlineDynamicImports: true },
    },
  },
});
