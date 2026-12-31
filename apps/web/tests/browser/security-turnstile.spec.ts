import { test, expect } from './security.fixture';
test('Turnstile prompt runs invisibly in interaction-only mode and only opens a modal when Cloudflare requests interaction', async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js*', route => route.fulfill({ contentType: 'text/javascript', body: `window.turnstile = { render(element, options) { element.dataset.theme = options.theme; window.__challengeAction = options.action; window.__challengeAppearance = options.appearance; window.__triggerInteractive = () => options['before-interactive-callback']?.(); window.__resolveTurnstile = (tok) => options.callback(tok); if (options.action === 'register') setTimeout(() => options.callback('fixture-one-use-token'), 100); return 'fixture-widget'; }, remove() {} };` }));
  await page.goto('/dang-nhap');
  await expect(page.locator('form').first()).toBeVisible();
  await page.locator('header select').selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const token = await page.evaluate(() => new Promise<string>((resolve, reject) => { window.dispatchEvent(new CustomEvent('ww:turnstile', { detail: { action: 'register', resolve, reject } })); }));
  expect(token).toBe('fixture-one-use-token');
  expect(await page.evaluate(() => (window as unknown as { __challengeAction: string }).__challengeAction)).toBe('register');
  expect(await page.evaluate(() => (window as unknown as { __challengeAppearance: string }).__challengeAppearance)).toBe('interaction-only');
  await expect(page.locator('dialog.ww-turnstile')).toHaveCount(0);

  // Interactive challenge stays hidden until before-interactive-callback fires, then reveals modal and cleans up on resolve.
  const pending = page.evaluate(() => new Promise<string>((resolve, reject) => { window.dispatchEvent(new CustomEvent('ww:turnstile', { detail: { action: 'live_chat', resolve, reject } })); }));
  await expect(page.locator('dialog.ww-turnstile')).toHaveAttribute('data-interactive', 'false');
  await page.evaluate(() => (window as unknown as { __triggerInteractive: () => void }).__triggerInteractive());
  await expect(page.locator('dialog.ww-turnstile')).toHaveAttribute('data-interactive', 'true');
  await page.evaluate(() => (window as unknown as { __resolveTurnstile: (tok: string) => void }).__resolveTurnstile('interactive-token'));
  expect(await pending).toBe('interactive-token');
  await expect(page.locator('dialog.ww-turnstile')).toHaveCount(0);
});
