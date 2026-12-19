import { defineConfig } from 'vitest/config';

// e2e/ 下是 Playwright 的冒烟测试，不归 Vitest 跑
export default defineConfig({
  test: { include: ['lib/**/*.test.ts', 'components/**/*.test.ts', 'data/**/*.test.ts'] },
});
