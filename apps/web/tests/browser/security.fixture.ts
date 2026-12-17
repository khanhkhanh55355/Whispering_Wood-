import { test as base, expect } from '@playwright/test';
export const test = base.extend({
  page: async ({ page }, use) => {
    const violations: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', error => { consoleErrors.push(error.message); });
    page.on('console', message => {
      if (message.type() !== 'error') return;
      const text = message.text();
      const url = message.location().url ?? '';
      // Error-state cases deliberately return failed HTTP responses from the mocked API.
      const expectedHttpFailure = /Failed to load resource/.test(text) && (url.includes('/api/v1/') || url === page.url());
      if (!expectedHttpFailure) consoleErrors.push(`${url}: ${text}`);
    });
    await page.exposeFunction('__wwRecordCsp', (value: string) => { violations.push(value); });
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', event => {
        const record = (window as unknown as { __wwRecordCsp: (value: string) => void }).__wwRecordCsp;
        record(`${event.effectiveDirective}: ${event.blockedURI}`);
      });
    });
    await use(page);
    expect(violations, 'CSP violations during this browser case').toEqual([]);
    expect(consoleErrors, 'Unexpected browser console/page errors').toEqual([]);
  },
});
export { expect };
export type { Page } from '@playwright/test';
