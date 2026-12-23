import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 2,
  // On Windows, Edge is the same engine the app's window uses, and it is already installed.
  use: { channel: process.platform === 'win32' ? 'msedge' : undefined, baseURL: 'http://localhost:5183', viewport: { width: 1120, height: 720 }, trace: 'retain-on-failure' },
  webServer: { command: 'pnpm dev', url: 'http://localhost:5183', reuseExistingServer: true },
})
