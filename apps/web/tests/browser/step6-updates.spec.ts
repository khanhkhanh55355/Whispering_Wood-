import { test, expect, type Page } from './security.fixture';
import vi from '../../messages/vi.json';
import en from '../../messages/en.json';
import zh from '../../messages/zh.json';
import ko from '../../messages/ko.json';

const studios = [{ id: 'other', slug: 'other', name: 'Other', sortOrder: 0, isActive: true }, { id: 'studio', slug: 'forest', name: 'Forest Studio', sortOrder: 1, isActive: true }];
const variant = { id: 'variant', productId: 'product', slug: 'standard', sku: 'DECK-1', nameVi: 'Standard', price: 500000, effectivePrice: 500000, stockQuantity: 3, isActive: true, isPreOrder: false, stockMode: 'IN_STOCK', isOnSale: false };
const product = { id: 'product', slug: 'forest-deck', title: 'Forest Deck', titleVi: 'Forest Deck', titleEn: 'Forest Deck', categoryId: 'tarot', category: { id: 'tarot', code: 'TAROT' }, studio: studios[1], studioId: 'studio', tags: [{ id: 'tag', slug: 'origin-vn', name: 'Vietnam' }], variants: [variant], media: [{ id: 'cover', role: 'COVER', mediaType: 'IMAGE', url: '/assets/placeholders/deck-placeholder.png' }], isPublished: true, collectorBadge: 'OUT_OF_PRINT', isCollectorHighlight: true, collectorSortOrder: 0, tarotSystem: 'RWS', skillLevel: 'BEGINNER', originCountry: 'VN', ratingAvg: 5, ratingCount: 2, reviews: [{ id: 'r1', authorName: 'A', rating: 5, comment: 'First review', mediaUrls: [] }], reviewsMeta: { page: 1, limit: 1, total: 2 } };
const member = { id: 'member', role: 'MEMBER', fullName: 'Member', email: 'member@example.test', phone: '0909123456', preferredLocale: 'vi', availablePoints: 0, lifetimePoints: 0, tier: 'STANDARD', birthday: '1990-01-01', createdAt: '2026-01-01T00:00:00Z', emailVerifiedAt: '2026-01-01T00:00:00Z' };
const pending = { orderCode: 'WW1734430000000ABCDEF01', status: 'PENDING_PAYMENT', finalAmount: 500000, expiresAt: new Date(Date.now() + 600000).toISOString(), itemCount: 1 };
async function mock(page: Page, options: { empty?: boolean; role?: 'MEMBER' | 'ADMIN' | 'STAFF'; owned?: boolean; pending?: boolean } = {}) {
  const calls: { path: string; method: string; body: Record<string, unknown>; query: string }[] = [];
  let adminProduct = { ...product, translations: [], media: [product.media[0], { ...product.media[0], id: 'sample-1', role: 'SAMPLE_CARD' }, { ...product.media[0], id: 'sample-2', role: 'SAMPLE_CARD' }] };
  let matched = false;
  await page.route('**/api/v1/**', async route => {
    const req = route.request(); const url = new URL(req.url()); const path = url.pathname.replace('/api/v1', '');
    const headers = { 'access-control-allow-origin': 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,x-guest-order-token,idempotency-key', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const body = req.postDataJSON() ?? {}; calls.push({ path, method: req.method(), body, query: url.search });
    let data: unknown = []; let meta = { page: 1, limit: 100, total: 1 };
    if (path === '/me' || path === '/auth/session') {
      if (!options.role) {
        if (path === '/auth/session') return route.fulfill({ status: 200, headers, json: { success: true, data: null } });
        return route.fulfill({ status: 401, headers, json: { success: false, error: { code: 'AUTH_REQUIRED' } } });
      }
      data = { ...member, role: options.role };
    } else if (path === '/store/config') data = { categories: [{ id: 'tarot', code: 'TAROT', productCount: 1 }], studios, banners: [], isMaintenanceMode: false };
    else if (path === '/products') { data = options.empty && url.searchParams.has('collectorHighlight') ? [] : [product]; }
    else if (path === '/products/forest-deck') data = url.searchParams.get('reviewPage') === '2' ? { ...product, reviews: [{ ...product.reviews[0], id: 'r2', comment: 'Second review' }], reviewsMeta: { page: 2, limit: 1, total: 2 } } : product;
    else if (path === '/products/product/reviews') return route.fulfill({ status: 409, headers, json: { success: false, error: { code: 'REVIEW_ALREADY_EXISTS' } } });
    else if (path === '/me/orders') { data = options.owned ? [{ status: 'COMPLETED', items: [{ variantId: 'variant' }] }] : options.pending && url.searchParams.get('status') === 'PENDING_PAYMENT' ? [pending] : []; meta = { page: 1, limit: 100, total: options.owned || options.pending ? 1 : 0 }; }
    else if (path === '/cart') data = { items: [{ id: 'cart', variantId: 'variant', quantity: 1 }] };
    else if (path === '/orders/preview' || path === '/cart/validate') data = { items: [{ ...variant, variantId: 'variant', productTitle: 'Forest Deck', variantName: 'Standard', categoryId: 'tarot', quantity: 1, unitPrice: 500000, stockModeAtBuy: 'IN_STOCK' }], subtotal: 500000, discountAmount: 0, finalAmount: 500000, pointsUsed: 0, warnings: [] };
    else if (path === '/orders' && req.method() === 'POST') return route.fulfill({ status: 429, headers, json: { success: false, error: { code: 'PENDING_ORDER_LIMIT', pendingOrders: [pending] } } });
    else if (path.startsWith('/orders/WW')) data = { ...pending, items: [], guestOrderToken: null, qrUrl: '/assets/placeholders/deck-placeholder.png' };
    else if (path === '/admin/studios') data = req.method() === 'POST' ? { ...body, id: 'new' } : studios;
    else if (path.startsWith('/admin/studios/')) data = { ...studios[1], ...body };
    else if (path === '/admin/products') data = [adminProduct];
    else if (path === '/admin/products/product') { if (req.method() === 'PATCH') adminProduct = { ...adminProduct, ...body }; data = adminProduct; }
    else if (path === '/admin/categories') data = [{ id: 'tarot', code: 'TAROT' }];
    else if (path === '/admin/dashboard') data = { netRevenue: 0, netBankCash: 0, totalOrders: 0, refundedOrders: 0, cancelledOrders: 0, refundRate: 0, cancellationRate: 0, unmatchedPayments: 2, lowStock: [], lateOrders: [] };
    else if (path === '/admin/sepay/unmatched') {
      if (req.method() === 'POST') { matched = true; data = { ...pending, status: 'PAID' }; }
      else data = matched ? [] : [1, 2].map(n => ({ id: `payment-${n}`, sepayTxId: `SEPAY-${n}`, amount: 250000, content: pending.orderCode, status: 'UNMATCHED', receivedAt: '2026-12-17T00:00:00Z' }));
    }
    else if (path === '/staff/support/conversations') data = [{ id: 'guest-conv', type: 'LIVE_CHAT', status: 'OPEN', displayName: 'Unverified Guest', participantType: 'GUEST', customer: null, order: null, contextProduct: null, lastMessage: { body: 'Hello' } }];
    else if (path === '/staff/support/conversations/guest-conv/context') data = { conversationId: 'guest-conv', isIdentityVerified: false, participantType: 'GUEST', customer: null, guestContact: 'claimed@example.test', totalOrders: 0, totalSpent: 0, recentOrders: [] };
    return route.fulfill({ headers, json: { success: true, data, meta } });
  });
  return calls;
}

const matrix = (['vi', 'en', 'zh', 'ko'] as const).flatMap(locale => ([320, 768, 1280] as const).flatMap(width => (['dark', 'light'] as const).map(theme => ({ locale, width, theme, dict: { vi, en, zh, ko }[locale] }))));
for (const { locale, width, theme, dict } of matrix) {
  test(`collector, Studio filter and PDP at ${width}px ${locale} ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.context().addCookies([{ name: 'ww-locale', value: locale, domain: '127.0.0.1', path: '/' }]);
    await page.addInitScript(value => localStorage.setItem('ww-theme', value), theme);
    const calls = await mock(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: dict.ui.collectorShowcase })).toBeVisible();
    await expect(page.getByText(dict.ui.collectorOutOfPrint, { exact: true })).toBeVisible();
    expect(calls.some(c => c.query.includes('collectorHighlight=true') && c.query.includes('sort=collector_order') && c.query.includes('limit=4'))).toBeTruthy();
    await page.goto('/san-pham?studio=forest');
    if (width < 900) await page.locator('button[aria-controls="catalog-filter-fields"]').click();
    const chips = page.locator('[data-studio="true"] button');
    await expect(chips.last()).toContainText(dict.ui.studioOther);
    await expect(page.locator('.ww-active-chip').filter({ hasText: 'Forest Studio' })).toBeVisible();
    await page.goto('/san-pham/forest-deck');
    await expect(page.getByRole('link', { name: 'Forest Studio', exact: true })).toHaveAttribute('href', '/san-pham?studio=forest');
    await expect(page.getByText('Vietnam', { exact: true })).toBeVisible();
    await expect(page.locator('.ww-pdp-hero .ww-eyebrow')).not.toContainText(dict.ui.VN);
    await expect(page.getByRole('heading', { name: dict.ui.writeReview })).toHaveCount(0);
    await page.getByRole('button', { name: dict.ui.loadMoreReviews, exact: true }).click();
    await expect(page.getByText('Second review', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: `../../docs/verification/step-6/${locale}-${width}-${theme}.png`, fullPage: true });
  });
}
test('empty collector response leaves no showcase or empty panel', async ({ page }) => {
  await mock(page, { empty: true }); await page.goto('/');
  await expect(page.locator('.ww-product-grid .ww-deck').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: vi.ui.collectorShowcase })).toHaveCount(0);
});
test('review eligibility, duplicate feedback and locked birthday', async ({ page }) => {
  await mock(page, { role: 'MEMBER', owned: true }); await page.goto('/san-pham/forest-deck');
  await expect(page.getByRole('heading', { name: vi.ui.writeReview })).toBeVisible();
  await page.locator('[name="comment"]').fill('My review'); await page.getByRole('button', { name: vi.ui.sendReview }).click();
  await expect(page.getByText(vi.ui.reviewAlreadyExists)).toBeVisible();
  await expect(page.getByRole('heading', { name: vi.ui.writeReview })).toHaveCount(0);
  await page.goto('/tai-khoan');
  await expect(page.locator('[name="birthday"]')).toHaveAttribute('readonly', '');
  await expect(page.getByText(vi.ui.birthdayLockedHint)).toBeVisible();
});
test('pending quota opens recovery modal and cancellation preserves checkout fields', async ({ page }) => {
  const calls = await mock(page, { role: 'MEMBER' }); await page.goto('/thanh-toan');
  for (const [name, value] of Object.entries({ customerName: 'Member', customerPhone: '0909123456', province: 'TP.HCM', district: 'Quan 1', ward: 'Phuong 1', street: '12 Forest' })) await page.locator(`[name="${name}"]`).fill(value);
  await page.locator('[name="acceptedPolicy"]').check(); await page.getByRole('button', { name: vi.ui.createOrder, exact: true }).click();
  await expect(page.getByRole('heading', { name: vi.ui.pendingOrderTitle })).toBeVisible();
  await expect(page.getByRole('button', { name: vi.ui.resumeQr, exact: true })).toBeVisible();
  await page.getByRole('button', { name: vi.ui.cancelOldOrder }).click();
  await expect(page.getByRole('heading', { name: vi.ui.pendingOrderTitle })).toHaveCount(0);
  await expect(page.locator('[name="street"]')).toHaveValue('12 Forest');
  expect(calls.some(c => c.path.endsWith('/cancel') && c.method === 'POST')).toBeTruthy();
});
test('Admin Studio panel creates and archives without a delete action', async ({ page }) => {
  const calls = await mock(page, { role: 'ADMIN' }); await page.goto('/admin/san-pham?tab=studios');
  await expect(page.getByText(vi.ui.studioArchiveHint)).toBeVisible();
  await page.locator('[name="name"]').fill('New Studio');
  await page.getByRole('button', { name: vi.ui.save, exact: true }).click();
  await expect.poll(() => calls.some(c => c.path === '/admin/studios' && c.method === 'POST' && c.body.name === 'New Studio')).toBeTruthy();
  await page.getByRole('button', { name: new RegExp('Forest Studio') }).click();
  await page.locator('[name="isActive"]').uncheck(); await page.getByRole('button', { name: vi.ui.save, exact: true }).click();
  await expect.poll(() => calls.some(c => c.path === '/admin/studios/studio' && c.method === 'PATCH' && c.body.isActive === false)).toBeTruthy();
  expect(calls.some(c => c.method === 'DELETE')).toBeFalsy();
});

test('Ticket accepts more than five total files, rejects images over 10MB and closes uploads at ten', async ({ page }) => {
  const calls = await mock(page, { role: 'MEMBER' }); let count = 5;
  await page.route('**/support/tickets/TK-6/messages*', route => route.fulfill({ headers: { 'access-control-allow-origin': 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true' }, json: { success: true, data: [{ id: 'message', conversationId: 'conversation', senderType: 'CUSTOMER', body: 'Evidence', attachments: Array.from({ length: count }, (_, i) => `https://res.cloudinary.com/demo/image/upload/evidence-${i}.png`) }] } }));
  await page.goto('/tai-khoan/ho-tro');
  await page.locator('[name="ticketCode"]').fill('TK-6'); await page.getByRole('button', { name: vi.ui.openTicket, exact: true }).click();
  const upload = page.locator('input[type="file"]'); await expect(upload).toBeEnabled();
  await upload.setInputFiles({ name: 'large.png', mimeType: 'image/png', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(page.getByText(vi.ui.attachmentHint, { exact: true })).toBeVisible();
  expect(calls.some(c => c.path === '/support/media/sign')).toBeFalsy();
  count = 10; await page.getByRole('button', { name: vi.ui.refresh, exact: true }).click();
  await expect(upload).toBeDisabled();
  const robots = await page.request.get('/robots.txt');
  for (const path of ['/admin', '/tai-khoan', '/thanh-toan', '/tra-cuu-don', '/gio-hang']) expect(await robots.text()).toContain(`Disallow: ${path}`);
});

test('pending banner resumes the verified Member order directly into its QR panel', async ({ page }) => {
  await mock(page, { role: 'MEMBER', pending: true });
  await page.goto('/gio-hang');
  await page.getByRole('button', { name: `${vi.ui.resumeQr} · ${pending.orderCode}`, exact: true }).click();
  await expect(page).toHaveURL('/thanh-toan');
  await expect(page.getByRole('region', { name: 'SEPay VietQR', exact: true })).toBeVisible();
});

test('Buy Now and Cart checkout open new checkout form even when an unpaid order is pending, while global banner exposes resume & cancel', async ({ page }) => {
  const calls = await mock(page, { role: 'MEMBER', pending: true });
  // Seed an active unpaid order in sessionStorage as if the customer left the QR screen via Back/Logo.
  await page.addInitScript(code => {
    sessionStorage.setItem('ww-payment', JSON.stringify({ code, owner: 'member' }));
  }, pending.orderCode);

  // Global pending banner is visible on PDP, and clicking "Mua ngay" opens the checkout form (not the old QR).
  await page.goto('/san-pham/forest-deck');
  const banner = page.getByRole('complementary', { name: vi.ui.pendingOrderBannerTitle, exact: true });
  await expect(banner).toBeVisible();
  await expect(banner.getByRole('button', { name: `${vi.ui.resumeQr} · ${pending.orderCode}`, exact: true })).toBeVisible();
  await page.getByRole('button', { name: vi.ui.buyNow, exact: true }).click();
  await expect(page).toHaveURL('/thanh-toan');
  await expect(page.getByRole('button', { name: vi.ui.createOrder, exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'SEPay VietQR', exact: true })).toHaveCount(0);

  // Going to cart and clicking Checkout also opens the new checkout form rather than hijacking to the old QR.
  await page.goto('/gio-hang');
  await page.getByRole('link', { name: new RegExp(vi.ui.checkout) }).click();
  await expect(page).toHaveURL('/thanh-toan');
  await expect(page.getByRole('button', { name: vi.ui.createOrder, exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'SEPay VietQR', exact: true })).toHaveCount(0);

  // Explicitly clicking "Tiếp tục thanh toán QR" from the banner opens the QR screen and lets the customer cancel right there.
  await banner.getByRole('button', { name: `${vi.ui.resumeQr} · ${pending.orderCode}`, exact: true }).click();
  const qr = page.getByRole('region', { name: 'SEPay VietQR', exact: true });
  await expect(qr).toBeVisible();
  await qr.getByRole('button', { name: vi.ui.cancelOrder, exact: true }).click();
  await expect.poll(() => calls.some(c => c.path === `/orders/${pending.orderCode}/cancel` && c.method === 'POST')).toBeTruthy();
  await expect(page.getByRole('button', { name: vi.ui.createOrder, exact: true })).toBeVisible();
});

for (const { locale, width, dict } of matrix.filter(row => row.theme === 'dark')) {
  test(`v4 ERP Product Editor, multi-match and unverified Guest warning ${locale} ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.context().addCookies([{ name: 'ww-locale', value: locale, domain: '127.0.0.1', path: '/' }]);
    await page.addInitScript(theme => localStorage.setItem('ww-theme', theme), width === 768 ? 'light' : 'dark');
    const calls = await mock(page, { role: 'ADMIN' });
    await page.goto('/admin/san-pham');
    await page.getByRole('button', { name: dict.ui.erp165, exact: true }).click();
    const editor = page.getByRole('dialog', { name: product.titleVi, exact: true });
    await expect(editor.locator('[name="studioId"]')).toHaveValue('studio');
    await editor.locator('[name="collectorBadge"]').selectOption('LIMITED');
    await editor.locator('[name="collectorSortOrder"]').fill('7');
    await editor.getByRole('button', { name: dict.ui.erp185, exact: true }).click();
    await expect.poll(() => calls.find(c => c.path === '/admin/products/product' && c.method === 'PATCH')?.body).toMatchObject({ studioId: 'studio', isCollectorHighlight: true, collectorBadge: 'LIMITED', collectorSortOrder: 7 });
    await page.goto('/admin/doi-soat');
    await page.getByRole('checkbox', { name: `${dict.ui.selectPayments}: SEPAY-1`, exact: true }).check();
    await page.getByRole('checkbox', { name: `${dict.ui.selectPayments}: SEPAY-2`, exact: true }).check();
    await page.getByRole('button', { name: dict.ui.erp290, exact: true }).first().click();
    await expect(page.getByText(dict.ui.rematchExpiredHint, { exact: true })).toBeVisible();
    await page.getByLabel(dict.ui.erp293, { exact: true }).fill(pending.orderCode);
    await page.getByLabel(dict.ui.erp294, { exact: true }).fill('Verified bank reconciliation');
    await page.getByRole('button', { name: dict.ui.erp295, exact: true }).click();
    await expect.poll(() => calls.find(c => c.path === '/admin/sepay/unmatched' && c.method === 'POST')?.body).toMatchObject({ unmatchedPaymentIds: ['payment-1', 'payment-2'], orderCode: pending.orderCode, reason: 'Verified bank reconciliation' });
    await mock(page, { role: 'STAFF' });
    await page.goto('/admin/ho-tro');
    await page.getByRole('button', { name: /Unverified Guest/ }).click();
    await expect(page.getByText(dict.ui.guestIdentityWarning, { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  });
}
