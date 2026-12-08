import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: process.env.BASE_URL || 'http://localhost:3000' },
  webServer: { command: 'node src/serve.js', url: 'http://localhost:3000', reuseExistingServer: true },
});
