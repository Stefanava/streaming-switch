// End-to-end: the dashboard loads results, and reviewing a match updates the counts.
import { test, expect } from '@playwright/test';

test('dashboard shows coverage and review decisions update it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#summary .card')).toHaveCount(4);
  const review = page.locator('#summary .card.needs_review .n');
  const before = Number(await review.textContent());
  expect(before).toBeGreaterThan(0);
  await page.locator('#review-list li').first().getByRole('button', { name: 'Close enough' }).click();
  await expect(review).toHaveText(String(before - 1));
  // The decision is saved for migration, and survives a reload.
  await expect.poll(async () => Object.values(await (await page.request.get('/decisions')).json())).toEqual(['accept']);
  await page.reload();
  await expect(review).toHaveText(String(before - 1));
  await expect(page.locator('#platform-table tbody tr')).toHaveCount(8);
  // Payout figures are mostly estimates, so they're shown but have no weight slider.
  await expect(page.locator('#platform-table')).toContainText('an industry estimate');
  await expect(page.locator('#weights label')).toHaveCount(4);
  await expect(page.locator('#weights')).not.toContainText('payout');
});

test('Q&A says when it is not set up, without calling the model', async ({ page }) => {
  await page.goto('/');
  await page.locator('#ask-input').fill('Which has the higher audio quality?');
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.locator('#ask-answer')).toContainText('Q&A is not set up');
  await expect(page.locator('#ask .disclaimer').first()).toContainText('For demonstration only');
});
