import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // chemins relatifs : le jeu marche aussi sous https://nbillaud1.github.io/woos/
  server: { port: 4181, strictPort: true },
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
});
