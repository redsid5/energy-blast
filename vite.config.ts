import { defineConfig } from 'vite';
// Built into /docs so GitHub Pages can serve it straight from the main branch.
export default defineConfig({
  base: './',
  build: { outDir: 'docs', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1200 },
});
