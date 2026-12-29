import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    include: ['src/**/*.test.ts'],
    // some shapes really take a while to grow
    testTimeout: 30000,
    // Babylon ships ES modules without file extensions, which node cannot resolve on its own
    server: { deps: { inline: [/@babylonjs/] } },
  },
});
