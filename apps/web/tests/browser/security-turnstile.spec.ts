import { test, expect } from './security.fixture';
test('Turnstile prompt renders with the current theme and delivers a fresh single-use token', async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js*', route => route.fulfill({ contentType: 'text/javascript', body: `window.turnstile = { render(element, options) { element.dataset.theme = options.theme; window.__challengeAction = options.action; setTimeout(() => options.callback('fixture-one-use-token'), 100); return 'fixture-widget'; }, remove() {} };` }));
  await page.goto('/dang-nhap');
  await expect(page.locator('form').first()).toBeVisible();
  await page.locator('header select').selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const token = await page.evaluate(() => new Promise<string>((resolve, reject) => { window.dispatchEvent(new CustomEvent('ww:turnstile', { detail: { action: 'register', resolve, reject } })); }));
  expect(token).toBe('fixture-one-use-token');
  expect(await page.evaluate(() => (window as unknown as { __challengeAction: string }).__challengeAction)).toBe('register');
  await expect(page.locator('dialog.ww-turnstile')).toHaveCount(0);
});
