import { defineConfig, devices } from '@playwright/test';

// 冒烟测试跑在生产构建上（先在仓库根目录 pnpm build）。
export default defineConfig({
  testDir: './e2e',
  timeout: 150_000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: 'http://localhost:4173', trace: 'off', screenshot: 'only-on-failure' },
  webServer: {
    command: 'pnpm start',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { viewport: { width: 1366, height: 800 } } },
  ],
});
