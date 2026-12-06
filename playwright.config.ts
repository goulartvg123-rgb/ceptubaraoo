import { defineConfig, devices } from '@playwright/test';

const localURL = 'http://127.0.0.1:4173/';

export default defineConfig({
  testDir: './tests',
  testIgnore: '**/unit/**',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.CEP_BASE_URL || localURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.CEP_CHROMIUM },
  },
  webServer: process.env.CEP_BASE_URL ? undefined : {
    command: 'node server.mjs',
    url: localURL,
    reuseExistingServer: !process.env.CI,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
