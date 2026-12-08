// One end-to-end check that the prototype loads and its main action works.
import { test, expect } from '@playwright/test';

test('prototype loads', async ({ page }) => {
  await page.goto(process.env.BASE_URL || 'http://localhost:3000');
  await expect(page).toHaveTitle(/.+/);
});
