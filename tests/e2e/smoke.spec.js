// End-to-end: the three steps. Compare shows the facts, Your music updates with your calls, and Switch adds nothing
// until you agree. The server here has switching turned off, so nothing can reach an account.
import { test, expect } from '@playwright/test';

// Steps open in order, so tests get to a later step the way a person would.
async function toMusic(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Check my music' }).click();
  await expect(page.locator('[data-step="music"]')).toHaveAttribute('aria-current', 'step');
}
async function makeEveryCall(page) {
  for (const li of await page.locator('#review-list li, #album-review-list li').all()) {
    const btn = li.getByRole('button', { name: 'Close enough' });
    if ((await btn.getAttribute('aria-pressed')) !== 'true' && (await li.getByRole('button', { name: 'Not the same' }).getAttribute('aria-pressed')) !== 'true') await btn.click();
  }
}

test('compare platforms is the first step and touches nothing', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-step="compare"]')).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('[data-stage="music"]')).toBeHidden();
  // Later steps are locked until you've done the one before.
  await expect(page.locator('[data-step="music"]')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('[data-step="switch"]')).toHaveAttribute('aria-disabled', 'true');
  await page.locator('[data-step="switch"]').click({ force: true }); // force: it's disabled, which is the point
  await expect(page.locator('[data-step="compare"]')).toHaveAttribute('aria-current', 'step');
  await page.goto('/#switch');
  await expect(page.locator('[data-step="compare"]')).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('#platform-table tbody tr')).toHaveCount(7);
  // Payout figures are mostly estimates, so they're shown but have no weight slider.
  await expect(page.locator('#platform-table')).toContainText('an industry estimate');
  // No scores or weights: current platform first, then checked ones, then the rest by price.
  await expect(page.locator('#weights')).toHaveCount(0);
  // Your current platform is shown above the table to compare against, not ranked in it.
  await expect(page.locator('#platform-table .current')).toContainText('Spotify');
  expect(await page.locator('#platform-table tbody td.name strong').allTextContents()).not.toContain('Spotify');
  await expect(page.locator('#platform-table tbody tr').first()).toContainText('Tidal');
  // Only the platform whose catalogue we can check offers a music check.
  await expect(page.getByRole('link', { name: 'Check my music' })).toHaveCount(1);
  await page.getByRole('link', { name: 'Check my music' }).click();
  await expect(page.locator('[data-step="music"]')).toHaveAttribute('aria-current', 'step');
});

test('your calls update the overlap and are saved', async ({ page }) => {
  await toMusic(page);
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

test('switch opens only after every call, then shows a preview and adds nothing before you agree', async ({ page }) => {
  await toMusic(page);
  await expect(page.locator('#to-switch')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('#to-switch-why')).toContainText('first');
  await makeEveryCall(page);
  await expect(page.locator('#to-switch')).not.toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('[data-step="switch"]')).not.toHaveAttribute('aria-disabled', 'true');
  await page.locator('#to-switch').click();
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
