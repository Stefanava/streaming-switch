import { defineConfig } from '@playwright/test';

// The check starts its own server on a spare port, saving review decisions to a throwaway file,
// so it never touches your real decisions in data/.
export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: process.env.BASE_URL || 'http://localhost:3100' },
  // No API key here, so the check can never spend money on the model, and switching is off, so it can never touch an account.
  webServer: { command: 'ANTHROPIC_API_KEY= SWITCH_DISABLED=1 PORT=3100 DECISIONS_FILE="$(mktemp -d)/review-decisions.json" node src/serve.js', url: 'http://localhost:3100', reuseExistingServer: false },
});
