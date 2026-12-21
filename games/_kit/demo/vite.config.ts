import { defineConfig } from 'vite';

// 特效库演示页：pnpm --filter @khelo/game-kit exec vite --config demo/vite.config.ts
// 然后打开 http://localhost:5399/fx2.html
export default defineConfig({
  root: __dirname,
  base: './',
  server: { host: true, port: 5399, strictPort: true },
});
