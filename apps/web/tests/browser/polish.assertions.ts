import { expect, type Page } from '@playwright/test';

const boxes = 'button, .ww-button, .ww-input, select, textarea, .ww-qty-stepper, .ww-panel, .ww-section-head, .ww-deck, .ww-filter, .ww-pdp-layout, .ww-trust, .ww-ticker, .ww-modal, .ww-stock, .ww-sale, .ww-vip, .ww-badge, .ww-thumbnail, .ww-riffle-card, .ww-notice, .ww-chat-panel, .erp-panel, .erp-table-wrap';

export async function assertPolish(page: Page, hover = false) {
  await page.mouse.move(0, 0);
  await expect.poll(() => page.locator(boxes).evaluateAll(elements => {
    const probe = document.createElement('span');
    probe.style.setProperty('transition', 'none', 'important');
    document.body.append(probe);
    const failures: string[] = [];
    for (const element of elements) {
      if (!element.getClientRects().length) continue;
      const style = getComputedStyle(element);
      const openSurface = !!element.closest('.ww-shell') && element.matches('.ww-home .ww-section-head, .ww-pdp-discovery .ww-section-head, .ww-pdp-sheet .ww-reviews .ww-section-head, .ww-header-icon, .ww-nav-trigger, .ww-view-btn, .ww-header-account button, .ww-locale, .ww-accordion-trigger, .ww-qty-btn');
      if (openSurface) {
        if (style.borderTopWidth !== '0px') failures.push(`open surface border ${element.className}`);
        if (element.matches('.ww-section-head, .ww-trust') && style.backdropFilter !== 'none') failures.push(`open surface blur ${element.className}`);
        continue;
      }
      if (element.matches('.ww-panel, .ww-section-head, .ww-deck, .ww-filter, .ww-pdp-layout, .ww-trust, .ww-ticker, .ww-modal') && style.backdropFilter !== 'blur(10px)') failures.push(`glass ${element.className}: ${style.backdropFilter}`);
      const name = `${element.tagName}.${element.className}: ${element.textContent?.slice(0, 50)}`;
      if ([style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomLeftRadius, style.borderBottomRightRadius].some(radius => radius !== '0px')) failures.push(`radius ${name}`);
      probe.style.color = style.getPropertyValue('--border-subtle');
      if (style.borderTopWidth !== '1px' || style.borderTopStyle !== 'solid' || style.borderTopColor !== getComputedStyle(probe).color) failures.push(`border ${name}: ${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopColor} expected ${getComputedStyle(probe).color} token ${style.getPropertyValue('--border-subtle')}`);
    }
    probe.remove();
    return failures;
  })).toEqual([]);
  expect(await page.locator('body').innerText()).not.toMatch(/\b(?:byte|backend|dry-run|commit|InventoryLog|AuditLog|Webhook|Endpoint|Idempotent|Read-only|API)\b|\b(?:OQ|BR|TC)-\d+|\b(?:IN_STOCK|PRE_ORDER|OUT_OF_STOCK|PENDING_PAYMENT|ORDER_TICKET|LIVE_CHAT|REDEEM_ORDER)\b|\?\?/i);
  if (!hover) return;
  const container = await page.locator('dialog[open]').count() ? page.locator('dialog[open]') : await page.locator('.ww-chat-panel').count() ? page.locator('.ww-chat-panel') : page.locator('body');
  // The hidden honeypot deliberately has a layout rect but cannot receive pointer input.
  // Hover assertions apply to controls a customer can actually interact with.
  for (const element of await container.locator('button:not(:disabled), .ww-button:not(:disabled), .ww-text-link, .ww-thumbnail, input:not(:disabled):not([type=checkbox]):not([type=radio]):not([name=website]), select:not(:disabled), textarea:not(:disabled), .erp-sidebar nav a').all()) {
    if (!await element.isVisible()) continue;
    await element.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'center' }));
    await element.hover();
    const colors = await element.evaluate(node => {
      const style = getComputedStyle(node), probe = document.createElement('span');
      probe.style.color = style.getPropertyValue('--accent-gold');
      document.body.append(probe);
      const borderless = !!node.closest('.ww-shell') && node.matches('.ww-header-icon, .ww-nav-trigger, .ww-view-btn, .ww-header-account button, .ww-locale, .ww-text-link, .ww-accordion-trigger, .ww-qty-btn');
      const result = { property: borderless ? 'color' : 'border-top-color', expected: getComputedStyle(probe).color };
      probe.remove();
      return result;
    });
    await expect(element).toHaveCSS(colors.property, colors.expected);
  }
  await page.mouse.move(0, 0);
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    for (const element of document.querySelectorAll('.erp-table-wrap, .ww-table-wrap')) element.scrollLeft = 0;
    window.scrollTo(0, 0);
  });
}
