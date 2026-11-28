import { defineConfig, devices } from '@playwright/test'

// No database setup or cleanup; collector and application APIs are intercepted.
export default defineConfig({
  testDir: './specs', testMatch: 'plausible-analytics.spec.ts', workers: 1, retries: 0,
  reporter: [['list']], outputDir: '../../test-results/plausible-e2e',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:7015',
    ...devices['Desktop Edge'], channel: 'msedge',
    screenshot: 'only-on-failure', trace: 'retain-on-failure',
  },
})
