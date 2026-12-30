import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // Someone always brings an old phone: iPhones from the 6s on (iOS 15), and Android browsers from 2021.
    target: ['safari15', 'chrome94', 'edge94', 'firefox93'],
    // three.js is big; it's only loaded on the host screen, never on phones.
    chunkSizeWarningLimit: 900,
  },
});
