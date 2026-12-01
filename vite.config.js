import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 4181, strictPort: true },
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
});
