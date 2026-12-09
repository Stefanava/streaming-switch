// End-to-end: the three steps. Compare shows the facts, Your music updates with your calls, and Switch adds nothing
// until you agree. The server here has switching turned off, so nothing can reach an account.
import { test, expect } from '@playwright/test';

test('compare platforms is the first step and touches nothing', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-step="compare"]')).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('[data-stage="music"]')).toBeHidden();
  await expect(page.locator('#platform-table tbody tr')).toHaveCount(8);
  // Payout figures are mostly estimates, so they're shown but have no weight slider.
  await expect(page.locator('#platform-table')).toContainText('an industry estimate');
  await expect(page.locator('#weights label')).toHaveCount(4);
  await expect(page.locator('#weights')).not.toContainText('payout');
  // Only the platform whose catalogue we can check offers a music check.
  await expect(page.getByRole('link', { name: 'Check my music' })).toHaveCount(1);
  await page.getByRole('link', { name: 'Check my music' }).click();
  await expect(page.locator('[data-step="music"]')).toHaveAttribute('aria-current', 'step');
});

test('your calls update the overlap and are saved', async ({ page }) => {
  await page.goto('/#music');
  const call = page.locator('#summary [data-count="call"] .n');
  const before = Number(await call.textContent());
  expect(before).toBeGreaterThan(0);
  const first = page.locator('#review-list li').first().getByRole('button', { name: 'Close enough' });
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(call).toHaveText(String(before - 1));
  // The decision is saved for Switch, and survives a reload.
  await expect.poll(async () => Object.values(await (await page.request.get('/decisions')).json())).toEqual(['accept']);
  await page.reload();
  await expect(call).toHaveText(String(before - 1));
  await expect(page.locator('#kept-line')).toContainText("You'd keep");
});

test('switch shows a preview and adds nothing before you agree', async ({ page }) => {
  await page.goto('/#switch');
  await expect(page.locator('#switch-heading')).toHaveText("Here's what switching would do");
  await expect(page.getByRole('button', { name: 'Switch: add to Tidal' })).toBeDisabled();
  await expect(page.locator('#switch-done')).toBeHidden();
  // Opening Switch directly still loads the preview (or says there isn't one yet).
  await expect(page.locator('#plan')).not.toContainText('Working out', { timeout: 10000 });
  expect((await page.request.post('/switch', { data: { agree: true } })).status()).toBe(503);
  expect((await page.request.post('/undo', { data: { agree: true, id: 'x' } })).status()).toBe(503);
});

test('Q&A says when it is not set up, without calling the model', async ({ page }) => {
  await page.goto('/');
  await page.locator('#ask-input').fill('Which has the higher audio quality?');
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.locator('#ask-answer')).toContainText('Q&A is not set up');
  await expect(page.locator('#ask .disclaimer').first()).toContainText('For demonstration only');
});
