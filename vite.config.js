import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // three.js is big; it's only loaded on the host screen, never on phones.
    chunkSizeWarningLimit: 900,
  },
});
