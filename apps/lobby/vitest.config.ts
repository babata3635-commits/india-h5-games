import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// e2e/ 下是 Playwright 的冒烟测试，不归 Vitest 跑
export default defineConfig({
  // 和 tsconfig 的 paths 一致：@/ 指向大厅根目录
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '') } },
  test: { include: ['lib/**/*.test.ts', 'components/**/*.test.ts', 'data/**/*.test.ts'] },
});
