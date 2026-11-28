import { defineConfig } from '@playwright/test';

const baseURL = process.env.TEST_BASE;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL ?? '')) {
  throw new Error('Запустите npm run test:browser для создания изолированного стенда.');
}

export default defineConfig({
  testDir: '.',
  timeout: 60000,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL, browserName: 'chromium', trace: 'retain-on-failure' },
});
