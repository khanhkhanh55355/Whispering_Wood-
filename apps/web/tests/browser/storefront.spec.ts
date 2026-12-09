import { assertPolish } from './polish.assertions';
import { test, expect, type Page } from '@playwright/test';
const variantId = '11111111-1111-4111-8111-111111111111';
const productId = '22222222-2222-4222-8222-222222222222';
const variant = { id: variantId, productId, slug: 'standard', nameVi: 'Tiêu chuẩn', nameEn: 'Standard', sku: 'MOON-01', stockMode: 'IN_STOCK', effectivePrice: 773000, price: 800000, isOnSale: true, saleEndAt: null, stockQuantity: 4, cardCount: 78, cardSizeMm: '70 × 120', paperGsm: '350', cardFinish: 'Matte', edgeFinish: 'Gold', guidebookType: 'PRINTED', guidebookLang: 'en', isActive: true };
const product = { id: productId, slug: 'moon-tarot', title: 'Moon Tarot', titleEn: 'Moon Tarot', titleVi: 'Bài Mặt Trăng', shortSummary: 'Bộ bài dưới ánh trăng', tarotSystem: 'RWS', originCountry: 'VN', variants: [variant, { ...variant, id: '33333333-3333-4333-8333-333333333333', slug: 'collector', nameVi: 'Sưu tầm', nameEn: 'Collector', stockMode: 'ORDER', etaText: '10–14 ngày', effectivePrice: 900000, price: 900000, isOnSale: false }], media: [{ id: 'media-1', url: '/assets/placeholders/deck-placeholder.png', mediaType: 'IMAGE', role: 'COVER' }, { id: 'media-2', url: '/assets/branding/og-default.png', mediaType: 'IMAGE', role: 'SAMPLE_CARD' }], reviews: [{ id: 'review-1', authorName: 'Khách đã mua', rating: 5, comment: 'Hình bài rất đẹp.', mediaUrls: ['/assets/placeholders/deck-placeholder.png'] }], storyMarkdown: 'Câu chuyện từ khu rừng.' };
const member = { id: 'member-1', role: 'MEMBER', fullName: 'Minh Anh', email: 'member@example.test', phone: '0909123456', preferredLocale: 'vi', availablePoints: 80000, lifetimePoints: 10773, tier: 'VIP', createdAt: '2026-01-01T00:00:00Z' };
const pricedItem = { variantId, productId, comboId: null, productTitle: product.title, variantName: variant.nameVi, unitPrice: 773000, quantity: 1, stockModeAtBuy: 'IN_STOCK', isSaleItem: true };
const initialOrder = { id: 'order-1', orderCode: 'WW26120801', userId: null, status: 'PENDING_PAYMENT', paymentStatus: 'UNPAID', subtotal: 773000, discountAmount: 0, pointsUsed: 0, finalAmount: 773000, expiresAt: new Date(Date.now() + 600000).toISOString(), completedAt: null, paidAt: null, items: [{ ...pricedItem, id: 'order-item' }], guestOrderToken: 'scoped-order-token', qrUrl: '/assets/placeholders/deck-placeholder.png', isTicketWindowOpen: true, shippingMethod: 'SPX_STANDARD', customerName: 'Guest', customerPhone: '0909123456', street: '123 Đường Rừng', ward: 'Phường 1', district: 'Quận 3', province: 'TP.HCM', createdAt: '2026-12-08T00:00:00Z' };
type Call = { path: string; method: string; body: Record<string, unknown>; query: URLSearchParams; token?: string };
async function apiMock(page: Page, options: { member?: boolean; expired?: boolean; completed?: boolean } = {}) {
  const calls: Call[] = []; let cart: { variantId: string; quantity: number }[] = [{ variantId, quantity: 1 }]; let paid = false; const addresses = [1, 2, 3].map(n => ({ id: `address-${n}`, fullName: `Minh Anh ${n}`, phone: '0909123456', province: 'TP.HCM', district: 'Quận 3', ward: 'Phường 1', street: `${n} Đường Rừng`, isDefault: n === 1 }));
  await page.route('**/api/v1/**', async route => {
    const req = route.request(); const url = new URL(req.url()); const path = url.pathname.replace('/api/v1', '');
    const headers = { 'access-control-allow-origin': 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,x-guest-order-token,x-guest-chat-token', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS' };
    if (req.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return; }
    const body = req.postDataJSON() ?? {}; calls.push({ path, method: req.method(), body, query: url.searchParams, token: req.headers()['x-guest-order-token'] });
    let data: unknown = null; let meta;
    if (path === '/store/config') data = { categories: [{ code: 'TAROT', productCount: 1 }], banners: [], messengerPageUrl: 'https://m.me/test-shop' };
    else if (path === '/me') {
      if (!options.member) { await route.fulfill({ status: 401, headers, json: { success: false, error: { code: 'AUTH_REQUIRED', message: 'Đăng nhập' } } }); return; }
      data = member;
    } else if (path === '/products') { data = [product]; meta = { page: 1, total: 1, limit: 12 }; }
    else if (path === '/products/moon-tarot') data = product;
    else if (path === '/cart') { if (req.method() === 'POST') cart = body.items; data = { items: cart.map((it, i) => ({ ...it, id: `cart-${i}`, comboId: null })) }; }
    else if (path === '/orders/preview' || path === '/cart/validate') { const quantity = body.items.reduce((n: number, it: { quantity: number }) => n + it.quantity, 0); data = { items: body.items.map((it: { variantId: string; quantity: number }) => ({ ...pricedItem, ...it })), subtotal: 773000 * quantity, discountAmount: body.voucherCode ? 12345 : 0, discountSource: body.voucherCode ? 'VOUCHER_POINTS' : null, pointsUsed: body.redeemPoints ? 2345 : 0, finalAmount: 773000 * quantity - (body.voucherCode ? 12345 : 0), isFreeShipApplied: quantity >= 2 && body.shippingMethod !== 'EXPRESS_HCM', hasOrderItem: false, warnings: [] }; }
    else if (path === '/orders') data = { ...initialOrder, userId: options.member ? member.id : null, expiresAt: options.expired ? new Date(Date.now() - 10000).toISOString() : new Date(Date.now() + 600000).toISOString() };
    else if (path === '/orders/lookup' || path === '/orders/WW26120801') data = { ...initialOrder, userId: options.member ? member.id : null, ...(options.completed ? { status: 'COMPLETED', paymentStatus: 'PAID', completedAt: new Date().toISOString() } : paid ? { status: 'PAID', paymentStatus: 'PAID', paidAt: new Date().toISOString() } : {}), expiresAt: options.expired ? new Date(Date.now() - 10000).toISOString() : initialOrder.expiresAt };
    else if (path === '/me/addresses') { if (req.method() === 'POST' && body.replaceAddressId) { const i = addresses.findIndex(a => a.id === body.replaceAddressId); addresses[i] = { ...body, id: 'replacement' }; } data = req.method() === 'POST' ? addresses[0] : addresses; }
    else if (path === '/me/orders') { data = [{ ...initialOrder, status: 'COMPLETED' }]; meta = { page: 1, limit: 12, total: 1 }; }
    else if (path === '/me/points') data = { ...member, transactions: [{ id: 'points-1', orderId: 'order-1', type: 'REDEEM_ORDER', points: 500, note: 'Trả điểm hoàn một phần', createdAt: new Date().toISOString() }] };
    else if (path.endsWith('/reviews')) data = { id: 'new-review' };
    else if (path === '/combos' || path === '/combos/moon-combo') { const combo = { id: 'combo-1', slug: 'moon-combo', titleVi: 'Combo Mặt Trăng', comboPrice: 1200000, effectiveStockMode: 'ORDER', showBuySeparately: false, items: [{ id: 'ci-1', quantity: 2, variant: { ...variant, product, etaText: '10–14 ngày' } }] }; data = path === '/combos' ? [combo] : combo; }
    else if (path.startsWith('/policies/')) data = { title: 'Chính sách', bodyMarkdown: 'Nội dung do chủ shop cập nhật.', contentLocale: url.searchParams.get('locale') };
    await route.fulfill({ headers, json: { success: true, data, ...(meta ? { meta } : {}) } });
  });
  return { calls, pay: () => { paid = true; } };
}
async function guestCart(page: Page, quantity = 1) { await page.addInitScript(({ variantId, quantity }) => localStorage.setItem('ww-cart', JSON.stringify({ items: [{ variantId, quantity }] })), { variantId, quantity }); }
async function fillCheckout(page: Page) {
  for (const [label, value] of [['Họ và tên', 'Guest'], ['Số điện thoại', '0909123456'], ['Tỉnh / Thành phố', 'TP.HCM'], ['Quận / Huyện', 'Quận 3'], ['Phường / Xã', 'Phường 1'], ['Số nhà, đường', '123 Đường Rừng']]) await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByLabel('Tôi đồng ý chính sách mua hàng và đổi trả.').check();
}
test('catalog filters round-trip through URL, pagination metadata and locale', async ({ page }) => {
  const { calls } = await apiMock(page); await page.goto('/san-pham?category=TAROT&minPrice=500000&tags=moon');
  await expect(page.getByRole('heading', { name: 'Moon Tarot' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Xuất xứ', exact: true }).selectOption('VN'); await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  await expect(page).toHaveURL(/originCountry=VN/); await expect.poll(() => calls.filter(c => c.path === '/products').at(-1)?.query.get('originCountry')).toBe('VN');
  expect(calls.filter(c => c.path === '/products').at(-1)?.query.get('minPrice')).toBe('500000');
});
test('PDP selects URL variant, highlights comparison and adds actual variant to guest cart', async ({ page }) => {
  await apiMock(page); await page.goto('/san-pham/moon-tarot');
  await page.getByRole('button', { name: 'Sưu tầm', exact: true }).click(); await expect(page).toHaveURL(/variant=collector/); await expect(page.locator('th[data-selected=true]')).toContainText('Sưu tầm');
  await page.getByRole('button', { name: 'Tiêu chuẩn', exact: true }).click(); await page.getByRole('button', { name: 'Thêm vào giỏ', exact: true }).click(); await expect(page.getByRole('status').filter({ hasText: 'Đã thêm vào giỏ' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ww-cart')!).items[0].variantId)).toBe(variantId);
  await page.getByRole('button', { name: 'Ảnh 2', exact: true }).click(); await expect(page.locator('.ww-gallery-main img')).toHaveAttribute('src', '/assets/branding/og-default.png');
});
test('guest cart quantity is revalidated by backend and free shipping uses backend flag', async ({ page }) => {
  const { calls } = await apiMock(page); await guestCart(page); await page.goto('/gio-hang'); const quantity = page.getByRole('spinbutton'); await quantity.fill('2'); await quantity.blur();
  await expect(page.getByText('Đơn hàng được miễn phí vận chuyển SPX.', { exact: true })).toBeVisible();
  expect(calls.filter(c => c.path === '/cart/validate').at(-1)?.body.items).toEqual([{ variantId, quantity: 2 }]);
});
test('member imports guest selection without dropping existing cloud items', async ({ page }) => {
  const { calls } = await apiMock(page, { member: true }); await guestCart(page, 2); await page.goto('/gio-hang');
  await page.getByRole('button', { name: 'Thêm giỏ trên thiết bị (1)', exact: true }).click();
  await expect(page.getByRole('spinbutton')).toHaveValue('3');
  expect(calls.find(c => c.path === '/cart' && c.method === 'POST')?.body.items).toEqual([{ variantId, quantity: 3 }]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ww-cart')!).items)).toEqual([]);
});
test('failed validation still allows removing unavailable items', async ({ page }) => {
  await apiMock(page); await guestCart(page);
  await page.route('**/api/v1/cart/validate', route => route.fulfill({ status: 409, headers: { 'access-control-allow-origin': 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true' }, json: { success: false, error: { code: 'INSUFFICIENT_STOCK', message: 'Không đủ tồn kho.' } } }));
  await page.goto('/gio-hang'); await expect(page.getByRole('dialog')).toBeVisible(); await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Xóa', exact: true }).click(); await expect(page.getByRole('button', { name: 'Xóa', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ww-cart')!).items)).toEqual([]);
});
test('checkout renders exact backend benefits and creates one order, then polls with scoped token', async ({ page }) => {
  const mock = await apiMock(page); await guestCart(page); await page.goto('/thanh-toan');
  await page.getByLabel('Mã giảm giá', { exact: true }).fill('MOON'); await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  await expect(page.locator('dd').filter({ hasText: '760.655' })).toBeVisible(); await fillCheckout(page); await page.getByRole('button', { name: 'Tạo đơn & nhận VietQR', exact: true }).click();
  await expect(page.getByRole('heading', { name: initialOrder.orderCode })).toBeVisible(); expect(mock.calls.filter(c => c.path === '/orders')).toHaveLength(1);
  const body = mock.calls.find(c => c.path === '/orders')!.body; expect(body).toMatchObject({ acceptedPolicy: true, voucherCode: 'MOON', items: [{ variantId, quantity: 1 }] }); expect(body).not.toHaveProperty('finalAmount');
  await expect.poll(() => mock.calls.find(c => c.path === '/orders/WW26120801')?.token).toBe('scoped-order-token'); mock.pay(); await expect(page.getByText('Đã xác nhận thanh toán', { exact: true })).toBeVisible({ timeout: 10000 });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ww-cart')!).items)).toEqual([]);
});
test('expired QR removes payment image and offers reconciliation guidance', async ({ page }) => {
  await apiMock(page, { expired: true }); await guestCart(page); await page.goto('/thanh-toan'); await fillCheckout(page); await page.getByRole('button', { name: 'Tạo đơn & nhận VietQR', exact: true }).click();
  await expect(page.getByText(/Đã hết thời gian giữ chỗ/)).toBeVisible(); await expect(page.locator('.ww-qr-image')).toHaveCount(0);
});
test('fourth address requires replacement and sends selected ownership ID', async ({ page }) => {
  const { calls } = await apiMock(page, { member: true }); await page.goto('/tai-khoan/dia-chi'); await page.getByRole('button', { name: 'Thêm địa chỉ mới', exact: true }).click();
  const dialog = page.getByRole('dialog'); for (const [label, value] of [['Họ và tên', 'Minh Anh'], ['Số điện thoại', '0909123456'], ['Tỉnh / Thành phố', 'TP.HCM'], ['Quận / Huyện', 'Quận 1'], ['Phường / Xã', 'Phường 1'], ['Số nhà, đường', '4 Đường Rừng']]) await dialog.getByLabel(label, { exact: true }).fill(value);
  await dialog.getByRole('button', { name: 'Lưu thông tin', exact: true }).click(); expect(calls.filter(c => c.path === '/me/addresses' && c.method === 'POST')).toHaveLength(0);
  await dialog.getByRole('combobox').selectOption('address-2'); await dialog.getByRole('button', { name: 'Lưu thông tin', exact: true }).click(); await expect(dialog).not.toBeVisible();
  expect(calls.find(c => c.path === '/me/addresses' && c.method === 'POST')?.body.replaceAddressId).toBe('address-2');
});
test('completed member order shows backend points ledger and accepts a verified review', async ({ page }) => {
  const { calls } = await apiMock(page, { member: true, completed: true }); await page.goto('/tai-khoan/don-hang/WW26120801');
  await expect(page.getByText(/Dùng điểm mua hàng.*500/)).toBeVisible(); await page.getByRole('textbox', { name: 'Nội dung đánh giá' }).fill('Bộ bài đẹp và đóng gói kỹ.'); await page.getByRole('button', { name: 'Gửi đánh giá', exact: true }).click(); await expect(page.getByText('Đã gửi đánh giá.', { exact: true })).toBeVisible();
  expect(calls.find(c => c.path === `/products/${productId}/reviews`)?.body).toMatchObject({ rating: 5, comment: 'Bộ bài đẹp và đóng gói kỹ.' });
});
test('combo ORDER hides buy-separately suggestion and policy follows locale', async ({ page }) => {
  const { calls } = await apiMock(page); await page.goto('/combo/moon-combo'); await expect(page.getByText(/Combo được giao chung/)).toBeVisible(); await expect(page.getByText(/Các món có sẵn/)).toHaveCount(0);
  await page.goto('/chinh-sach/return-policy'); await page.locator('header select').selectOption('ko'); await expect.poll(() => calls.filter(c => c.path === '/policies/return-policy').at(-1)?.query.get('locale')).toBe('ko');
});
test('all storefront screens fit 320–1280px, all locales and both themes', async ({ page }) => {
  test.setTimeout(900000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message)); await apiMock(page, { member: true, completed: true });
  for (const route of ['/', '/san-pham', '/san-pham/moon-tarot', '/combo', '/combo/moon-combo', '/gio-hang', '/thanh-toan', '/tra-cuu-don', '/tai-khoan', '/tai-khoan/dia-chi', '/tai-khoan/don-hang', '/tai-khoan/don-hang/WW26120801', '/tai-khoan/diem-thuong', '/tai-khoan/ho-tro', '/chinh-sach/return-policy']) {
    console.log(`Responsive: ${route}`);
    await page.goto(route); await expect(page.locator('main h1')).toBeVisible({ timeout: 15000 });
    for (const width of [320, 375, 414, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const locale of ['vi', 'en', 'zh', 'ko']) {
        await page.locator('header select').selectOption(locale);
        for (const theme of ['dark', 'light']) {
          if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('header button[aria-pressed]').click();
          expect(await page.evaluate(() => document.documentElement.scrollWidth), `${route} ${width} ${locale} ${theme}`).toBe(width);
          const overflow = await page.locator('main').evaluate(root => [...root.querySelectorAll('.ww-button, .ww-text-link')].filter(el => { const rect = el.getBoundingClientRect(); return rect.width && (rect.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1); }).map(el => el.textContent)); expect(overflow, `${route} ${width} ${locale} ${theme}`).toEqual([]);
          await assertPolish(page);
          for (const frame of await page.locator('.ww-media-frame, .ww-deck-media').all()) expect(await frame.evaluate(el => getComputedStyle(el).getPropertyValue('--card-media-bg').trim().toLowerCase())).toBe('#11181f');
        }
      }
    }
  }
  expect(errors).toEqual([]);
});

test('storefront hover captures in both themes and three viewports', async ({ page }) => {
  test.setTimeout(900000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message)); await apiMock(page, { member: true, completed: true });
  for (const [name, route] of [['home', '/'], ['catalog', '/san-pham'], ['pdp', '/san-pham/moon-tarot'], ['combos', '/combo'], ['cart', '/gio-hang'], ['checkout', '/thanh-toan'], ['lookup', '/tra-cuu-don'], ['account', '/tai-khoan']]) {
    await page.goto(route); await page.locator('header select').selectOption('vi');
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ['dark', 'light']) {
        if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('header button[aria-pressed]').click();
        await expect(page.locator('main h1')).toBeVisible({ timeout: 15000 });
        await assertPolish(page, true);
        await page.screenshot({ path: `.next/test-results/3d-${name}-${width}-${theme}.png`, fullPage: true });
      }
    }
  }
  expect(errors).toEqual([]);
});
