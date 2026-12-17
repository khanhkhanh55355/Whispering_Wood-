import { test, expect } from '@playwright/test';
test('production HTML uses fresh script nonces and blocks injected inline scripts', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const first = await page.goto('/dang-nhap');
  expect(first!.headers()['x-frame-options']).toBe('DENY');
  expect(first!.headers()['x-content-type-options']).toBe('nosniff');
  const policy = first!.headers()['content-security-policy'];
  expect(policy).not.toContain("'unsafe-inline' https://challenges");
  const nonce = policy.match(/'nonce-([^']+)'/)?.[1];
  expect(nonce).toBeTruthy();
  expect(await page.locator('head script').first().evaluate(element => (element as HTMLScriptElement).nonce)).toBe(nonce);
  await page.evaluate(() => { const script = document.createElement('script'); script.textContent = 'window.__wwInjected = true'; document.body.append(script); });
  expect(await page.evaluate(() => (window as unknown as { __wwInjected?: boolean }).__wwInjected)).toBeUndefined();
  const second = await page.reload();
  expect(second!.headers()['content-security-policy']).not.toContain(`nonce-${nonce}`);
  expect(errors).toEqual([]);
});
