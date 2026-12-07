import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works from any sub-path or static host.
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  server: { port: 4327, strictPort: true },
  preview: { port: 4328, strictPort: true },
});
