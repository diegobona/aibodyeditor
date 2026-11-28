import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './specs', testMatch: 'stripe-live-ui.spec.ts', workers: 1, retries: 0,
  reporter: [['list']], outputDir: '../../test-results/stripe-e2e',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:7001',
    ...devices['Desktop Edge'], channel: 'msedge',
    screenshot: 'only-on-failure', trace: 'retain-on-failure',
  },
})
