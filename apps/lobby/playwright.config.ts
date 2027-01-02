import { defineConfig, devices } from '@playwright/test';

// 冒烟测试跑在生产构建上（先在仓库根目录 pnpm build）。
export default defineConfig({
  testDir: './e2e',
  timeout: 150_000,
  retries: process.env.CI ? 1 : 0,
  // 自动检查里逐条打印：超时被停掉时，日志能看出卡在哪一条（默认的点点满一行才输出）
  reporter: process.env.CI ? 'list' : undefined,
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    screenshot: 'only-on-failure',
    // 用例按英文界面写；默认语言（Hinglish）在 hinglish.spec.ts 里单独测
    storageState: {
      cookies: [],
      origins: [
        { origin: 'http://localhost:4173', localStorage: [{ name: 'k24_lang', value: 'en' }] },
      ],
    },
  },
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
