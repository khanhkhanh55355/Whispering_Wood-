import { assertPolish } from './polish.assertions';
import { test, expect, type Page } from './security.fixture';
const variantId = '11111111-1111-4111-8111-111111111111';
const productId = '22222222-2222-4222-8222-222222222222';
const variant = { id: variantId, productId, slug: 'standard', nameVi: 'Tiêu chuẩn', nameEn: 'Standard', sku: 'MOON-01', stockMode: 'IN_STOCK', effectivePrice: 773000, price: 800000, isOnSale: true, saleEndAt: null, stockQuantity: 4, cardCount: 78, cardSizeMm: '70 × 120', paperGsm: '350', cardFinish: 'Matte', edgeFinish: 'Gold', guidebookType: 'PRINTED', guidebookLang: 'en', isActive: true };
const product = { id: productId, slug: 'moon-tarot', title: 'Moon Tarot', titleEn: 'Moon Tarot', titleVi: 'Bài Mặt Trăng', shortSummary: 'Bộ bài dưới ánh trăng', tarotSystem: 'RWS', originCountry: 'VN', author: 'Linnea Thorne', publisher: 'Fog Alley Studio', variants: [variant, { ...variant, id: '33333333-3333-4333-8333-333333333333', slug: 'collector', nameVi: 'Sưu tầm', nameEn: 'Collector', stockMode: 'ORDER', etaText: '10–14 ngày', effectivePrice: 900000, price: 900000, isOnSale: false }], media: [{ id: 'media-1', url: '/assets/placeholders/deck-placeholder.png', mediaType: 'IMAGE', role: 'COVER' }, { id: 'media-2', url: '/assets/branding/og-default.png', mediaType: 'IMAGE', role: 'SAMPLE_CARD' }], reviews: [{ id: 'review-1', authorName: 'Khách đã mua', rating: 5, comment: 'Hình bài rất đẹp.', mediaUrls: ['/assets/placeholders/deck-placeholder.png'] }], storyMarkdown: '## Khởi nguồn\n\nCâu chuyện **từ khu rừng**.' };
const member = { id: 'member-1', role: 'MEMBER', fullName: 'Minh Anh', email: 'member@example.test', phone: '0909123456', preferredLocale: 'vi', availablePoints: 80000, lifetimePoints: 10773, tier: 'VIP', createdAt: '2026-01-01T00:00:00Z' };
const pricedItem = { variantId, productId, categoryId: 'category-tarot', comboId: null, productTitle: product.title, variantName: variant.nameVi, unitPrice: 773000, quantity: 1, stockModeAtBuy: 'IN_STOCK', isSaleItem: true };
const initialOrder = { id: 'order-1', orderCode: 'WW26120801', userId: null, status: 'PENDING_PAYMENT', paymentStatus: 'UNPAID', subtotal: 773000, discountAmount: 0, pointsUsed: 0, finalAmount: 773000, expiresAt: new Date(Date.now() + 600000).toISOString(), completedAt: null, paidAt: null, items: [{ ...pricedItem, id: 'order-item' }], guestOrderToken: 'scoped-order-token', qrUrl: '/assets/placeholders/deck-placeholder.png', isTicketWindowOpen: true, shippingMethod: 'SPX_STANDARD', customerName: 'Guest', customerPhone: '0909123456', street: '123 Đường Rừng', ward: 'Phường 1', district: 'Quận 3', province: 'TP.HCM', createdAt: '2026-12-08T00:00:00Z' };
type Call = { path: string; method: string; body: Record<string, unknown>; query: URLSearchParams; token?: string };
async function apiMock(page: Page, options: { member?: boolean; expired?: boolean; completed?: boolean } = {}) {
  const calls: Call[] = []; let cart: { variantId: string; quantity: number }[] = [{ variantId, quantity: 1 }]; let paid = false; const chatMessages: { id: string; conversationId: string; senderType: string; body: string; attachments: string[]; createdAt: string }[] = []; const addresses = [1, 2, 3].map(n => ({ id: `address-${n}`, fullName: `Minh Anh ${n}`, phone: '0909123456', province: 'TP.HCM', district: 'Quận 3', ward: 'Phường 1', street: `${n} Đường Rừng`, isDefault: n === 1 }));
  await page.route('**/api/v1/**', async route => {
    const req = route.request(); const url = new URL(req.url()); const path = url.pathname.replace('/api/v1', '');
    const headers = { 'access-control-allow-origin': 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,x-guest-order-token,x-guest-chat-token', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS' };
    if (req.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return; }
    const body = req.postDataJSON() ?? {}; calls.push({ path, method: req.method(), body, query: url.searchParams, token: req.headers()['x-guest-order-token'] });
    let data: unknown = null; let meta;
    if (path === '/store/config') data = { categories: [{ id: 'category-tarot', code: 'TAROT', productCount: 1 }], studios: [{ id: 'studio-forest', slug: 'forest', name: 'Forest Studio', isActive: true, sortOrder: 0 }], banners: [], messengerPageUrl: 'https://m.me/test-shop' };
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
    else if (path === '/support/live-chat/session') data = { conversationId: 'conv-1', status: 'OPEN', guestSessionToken: 'guest-chat-tok' };
    else if (path === '/support/live-chat/messages') {
      if (req.method() === 'POST') {
        const created = { id: `msg-${chatMessages.length + 1}`, conversationId: 'conv-1', senderType: 'CUSTOMER', body: String(body.body ?? ''), attachments: [], createdAt: new Date().toISOString() };
        chatMessages.push(created);
        data = created;
      } else data = chatMessages;
    }
    else if (path.startsWith('/policies/')) data = { title: 'Chính sách', bodyMarkdown: 'Nội dung do chủ shop cập nhật.', contentLocale: url.searchParams.get('locale') };
    await route.fulfill({ headers, json: { success: true, data, ...(meta ? { meta } : {}) } });
  });
  return { calls, pay: () => { paid = true; } };
}
async function guestCart(page: Page, quantity = 1) { await page.addInitScript(({ variantId, quantity }) => localStorage.setItem('ww-cart', JSON.stringify({ items: [{ variantId, quantity }] })), { variantId, quantity }); }
async function fillCheckout(page: Page) {
  for (const [label, value] of [['Họ và tên', 'Guest'], ['Số điện thoại', '0909123456'], ['Tỉnh / Thành phố', 'TP.HCM'], ['Quận / Huyện', 'Quận 3'], ['Phường / Xã', 'Phường 1'], ['Số nhà, đường', '123 Đường Rừng'], ['Email', 'guest@example.test']]) await page.getByLabel(label, { exact: true }).fill(value);
  await expect(page.getByRole('button', { name: 'Tạo đơn & nhận VietQR', exact: true })).toBeDisabled();
  await page.locator('[name="acceptedPolicy"]').check();
  await expect(page.getByRole('button', { name: 'Tạo đơn & nhận VietQR', exact: true })).toBeEnabled();
}
test('catalog filters round-trip through URL, pagination metadata and locale', async ({ page }) => {
  const { calls } = await apiMock(page); await page.goto('/san-pham?category=TAROT&minPrice=500000&tags=moon');
  await expect(page.getByRole('heading', { name: 'Moon Tarot' })).toBeVisible();
  const initialProductCalls = calls.filter(c => c.path === '/products').length;
  const vnChip = page.locator('.ww-filter-chip', { hasText: 'Forest Studio' });
  await expect(vnChip).toHaveAttribute('aria-pressed', 'false');
  await vnChip.click();
  await expect(vnChip).toHaveAttribute('aria-pressed', 'true');
  // Clicking chips must not reload or refetch until Apply is clicked
  await expect(page).not.toHaveURL(/studio=forest/);
  expect(calls.filter(c => c.path === '/products').length).toBe(initialProductCalls);
  await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  await expect(page).toHaveURL(/studio=forest/);
  await expect.poll(() => calls.filter(c => c.path === '/products').at(-1)?.query.get('studio')).toBe('forest');
  expect(calls.filter(c => c.path === '/products').at(-1)?.query.get('minPrice')).toBe('500000');
});
test('PDP selects URL variant, highlights comparison and adds actual variant to guest cart', async ({ page }) => {
  await apiMock(page); await page.goto('/san-pham/moon-tarot');
  await page.getByRole('button', { name: 'Sưu tầm', exact: true }).click(); await expect(page).toHaveURL(/variant=collector/); await expect(page.locator('th[data-selected=true]')).toContainText('Sưu tầm');
  await page.getByRole('button', { name: 'Tiêu chuẩn', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm vào giỏ', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã thêm vào giỏ' })).toBeVisible();
  await expect(page.locator('.ww-cart-drawer')).toBeVisible();
  await expect(page.locator('.ww-cart-drawer .ww-drawer-line-thumb img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ww-cart-drawer')).toHaveCount(0);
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
test('decrementing cart quantity keeps the page mounted without skeleton flash and minus at 1 removes the item', async ({ page }) => {
  await apiMock(page); await guestCart(page, 2); await page.goto('/gio-hang');
  const line = page.locator('.ww-cart-line').first();
  await expect(line).toBeVisible();
  await line.evaluate(el => { (el as HTMLElement).dataset.persisted = 'yes'; });
  await page.getByRole('button', { name: 'Giảm số lượng', exact: true }).click();
  await expect(page.getByRole('spinbutton')).toHaveValue('1');
  expect(await line.evaluate(el => (el as HTMLElement).dataset.persisted)).toBe('yes');
  await page.getByRole('button', { name: 'Giảm số lượng', exact: true }).click();
  await expect(page.locator('.ww-cart-line')).toHaveCount(0);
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
      const ensureDrawer = async (open: boolean) => {
        const btn = page.locator('.ww-mobile-menu-btn');
        if (await btn.isVisible()) {
          const expanded = (await btn.getAttribute('aria-expanded')) === 'true';
          if (expanded !== open) await btn.click();
        }
      };
      for (const locale of ['vi', 'en', 'zh', 'ko']) {
        await ensureDrawer(true);
        await page.locator('header select').selectOption(locale);
        for (const theme of ['dark', 'light']) {
          await ensureDrawer(true);
          if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('header button[aria-pressed]').click();
          await ensureDrawer(false);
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
        const menuBtn = page.locator('.ww-mobile-menu-btn');
        if (await menuBtn.isVisible() && (await menuBtn.getAttribute('aria-expanded')) !== 'true') await menuBtn.click();
        if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('header button[aria-pressed]').click();
        if (await menuBtn.isVisible() && (await menuBtn.getAttribute('aria-expanded')) === 'true') await menuBtn.click();
        await expect(page.locator('main h1')).toBeVisible({ timeout: 15000 });
        await assertPolish(page, true);
        await page.screenshot({ path: `.next/test-results/3d-${name}-${width}-${theme}.png`, fullPage: true });
      }
    }
  }
  expect(errors).toEqual([]);
});


test('refined storefront masthead, open sections and search work across locales and themes', async ({ page }) => {
  test.setTimeout(180000);
  await apiMock(page);
  await page.goto('/');
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const locale of ['vi', 'en', 'zh', 'ko']) {
      await page.locator('header select').selectOption(locale);
      for (const theme of ['dark', 'light']) {
        if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('header button[aria-pressed]').click();
        await page.mouse.move(0, 0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        // Hero and section headings stay minimal; the editorial spotlight keeps its label.
        await expect(page.locator('.ww-ticker, .ww-home .ww-hero .ww-eyebrow, .ww-home .ww-section-head .ww-eyebrow')).toHaveCount(0);
        await expect(page.locator('.ww-collector-badge')).toHaveCount(1);
        await expect(page.locator('.ww-collector-badge')).toHaveText(/\S+/);
        await expect(page.locator('.ww-home')).not.toContainText(/SEPay|Freeship|SPX/i);
        await expect(page.locator('.ww-utility-bar .ww-utility-message').first()).toBeVisible();
        await expect(page.locator('.ww-header button[aria-pressed]')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(page.locator('.ww-hero h1')).toHaveCSS('font-weight', '700');
        await expect(page.locator('.ww-hero.ww-panel')).toHaveCount(1);
        await expect(page.locator('.ww-hero, .ww-trust').first()).toHaveCSS('backdrop-filter', 'blur(10px)');
        await expect(page.locator('.ww-hero')).toHaveCSS('border-top-width', '1px');
        await expect(page.locator('.ww-home .ww-section-head').first()).toHaveCSS('border-top-width', '0px');
        await expect(page.locator('.ww-home .ww-section-head').first()).toHaveCSS('border-bottom-width', '1px');
        await expect(page.locator('.ww-utility-bar a')).toHaveCount(0);
        if (width < 900) {
          const menu = page.locator('.ww-account-menu');
          await menu.locator('summary').click();
          await expect(menu.getByRole('link')).toHaveCount(2);
          for (const link of await menu.getByRole('link').all()) {
            await expect(link).toBeVisible();
            const box = (await link.boundingBox())!;
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
          }
          await page.keyboard.press('Escape');
          await expect(menu.locator('summary')).toBeFocused();
          await expect(menu).not.toHaveAttribute('open', '');
        } else {
          await expect(page.locator('.ww-header-account > a')).toHaveCount(2);
        }
        await expect(page.locator('.ww-brand-subtitle')).toHaveText('Rừng Thì Thầm');
        await expect(page.locator('.ww-header-cart')).not.toContainText(/Giỏ hàng|Cart|购物车|장바구니/);
        for (const control of await page.locator('.ww-header a:visible, .ww-header button:visible, .ww-header select:visible, .ww-header summary:visible').all()) {
          await expect(control).toBeVisible();
          const box = await control.boundingBox();
          expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
        }
        if (width === 1280) {
          const brand = (await page.locator('.ww-brand').boundingBox())!;
          expect(Math.abs(brand.x + brand.width / 2 - width / 2)).toBeLessThan(1);
          const nav = (await page.locator('.ww-navigation').boundingBox())!;
          const utilities = (await page.locator('.ww-utilities').boundingBox())!;
          expect(Math.abs(nav.y + nav.height / 2 - utilities.y - utilities.height / 2)).toBeLessThan(1);
          const cart = (await page.locator('.ww-utilities > a.ww-header-cart').boundingBox())!;
          const account = (await page.locator('.ww-header-account').boundingBox())!;
          expect(account.x).toBeGreaterThanOrEqual(cart.x + cart.width);
        }
        await assertPolish(page);
        if (locale === 'vi') await page.screenshot({ path: `../../docs/verification/storefront/refined-home-${width}-${theme}.png`, fullPage: true });
      }
    }
    await page.locator('[aria-controls="store-search"]').click();
    await expect(page.locator('#store-search input')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('[aria-controls="store-search"]')).toBeFocused();
    await expect(page.locator('#store-search')).toHaveCount(0);
  }
  await page.locator('[aria-controls="store-search"]').click();
  await page.locator('#store-search input').fill('Moon Tarot');
  await page.locator('#store-search button').click();
  await expect(page).toHaveURL(/san-pham\?q=Moon\+Tarot/);
});

test('round 2 storefront refinements: utility ticker, 4-item dropdown header, gold active states and dynamic catalog headings', async ({ page }) => {
  test.setTimeout(120000);
  await apiMock(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');

  // 1. Utility bar marquee runs full-width without policy link and pauses on hover
  const marquee = page.locator('.ww-utility-marquee');
  await expect(page.locator('.ww-utility-bar a')).toHaveCount(0);
  await expect(marquee.locator('.ww-utility-group')).toHaveCount(2);
  await expect(marquee.locator('.ww-utility-message').first()).toContainText('SEPay');
  await marquee.hover();
  await expect(marquee).toHaveAttribute('data-paused', 'true');
  await page.mouse.move(0, 0);
  await expect(marquee).toHaveAttribute('data-paused', 'false');

  // 2. Hero CTAs updated to Khám phá -> /san-pham and Tra cứu đơn -> /tra-cuu-don
  const heroLinks = page.locator('.ww-hero .ww-actions a');
  await expect(heroLinks).toHaveCount(2);
  await expect(heroLinks.nth(0)).toHaveText('Khám phá ↗');
  await expect(heroLinks.nth(0)).toHaveAttribute('href', '/san-pham');
  await expect(heroLinks.nth(1)).toHaveText('Tra cứu đơn');
  await expect(heroLinks.nth(1)).toHaveAttribute('href', '/tra-cuu-don');

  // 3. Header structure: Home, Products, Contact, Order Lookup, Search on left; brand + gold subtitle center; compact locale + icon cart right
  await expect(page.locator('.ww-nav > a, .ww-nav > .ww-nav-item > button')).toHaveCount(4);
  await expect(page.locator('.ww-navigation > button[aria-controls="store-search"]')).toHaveCount(1);
  const contactBox = (await page.locator('button[aria-controls="nav-contact-menu"]').boundingBox())!;
  const lookupNavBox = (await page.locator('.ww-nav a[href="/tra-cuu-don"]').boundingBox())!;
  const searchBtnBox = (await page.locator('button[aria-controls="store-search"]').boundingBox())!;
  expect(lookupNavBox.x).toBeGreaterThan(contactBox.x);
  expect(lookupNavBox.x + lookupNavBox.width).toBeLessThanOrEqual(searchBtnBox.x + 1);
  await expect(page.locator('.ww-brand-title')).toHaveText('WHISPERING WOODS');
  await expect(page.locator('.ww-brand-subtitle')).toHaveText('Rừng Thì Thầm');

  const localeOptions = await page.locator('header select.ww-locale option').allTextContents();
  expect(localeOptions).toEqual(['VN', 'EN', 'ZH', 'KO']);
  await expect(page.locator('.ww-header-cart')).toHaveAttribute('aria-label', 'Giỏ hàng (0)');
  await expect(page.locator('.ww-header-cart')).toHaveText('0');

  // Home active state uses --accent-gold
  const homeLink = page.locator('.ww-nav-link[href="/"]');
  await expect(homeLink).toHaveAttribute('data-active', 'true');
  const goldColor = await page.evaluate(() => {
    const s = document.createElement('span');
    s.style.color = 'var(--accent-gold)';
    document.body.append(s);
    const color = getComputedStyle(s).color;
    s.remove();
    return color;
  });
  await expect(homeLink).toHaveCSS('color', goldColor);
  await expect(page.locator('.ww-brand-subtitle')).toHaveCSS('color', goldColor);

  // Contact dropdown contents (plain text phone & email + clickable Fanpage CTA) + Esc keyboard close
  const contactBtn = page.locator('button[aria-controls="nav-contact-menu"]');
  await contactBtn.click();
  const contactMenu = page.locator('#nav-contact-menu');
  await expect(contactMenu).toBeVisible();
  await expect(contactMenu).toContainText('091 704 05 48');
  await expect(contactMenu).toContainText('whisperingwoods291225@gmail.com');
  await expect(contactMenu.locator('a[href^="tel:"], a[href^="mailto:"]')).toHaveCount(0);
  const fbLink = contactMenu.locator('a[href="https://m.me/test-shop"]');
  await expect(fbLink).toHaveAttribute('target', '_blank');
  await expect(fbLink).toHaveAttribute('rel', 'noopener noreferrer');
  await page.keyboard.press('Escape');
  await expect(contactMenu).toHaveCount(0);
  await expect(contactBtn).toBeFocused();

  // Products dropdown: 7 items, navigate to Oracle and verify active gold + dynamic H1 + no numbered eyebrow
  const productsBtn = page.locator('button[aria-controls="nav-products-menu"]');
  await productsBtn.click();
  const productsMenu = page.locator('#nav-products-menu');
  await expect(productsMenu.locator('a')).toHaveCount(7);
  await expect(productsMenu.locator('a').last()).toHaveAttribute('href', '/san-pham?category=khac');
  await productsMenu.locator('a[href="/san-pham?category=oracle"]').click();
  await expect(page).toHaveURL(/\/san-pham\?category=oracle/);
  await expect(page.locator('main .ww-section-head .ww-eyebrow')).toHaveCount(0);
  await expect(page.locator('main h1')).toHaveText('Sản phẩm / Oracle');
  await expect(productsBtn).toHaveAttribute('data-active', 'true');
  await expect(productsBtn).toHaveCSS('color', goldColor);

  await productsBtn.click();
  const oracleSubItem = page.locator('#nav-products-menu a[href="/san-pham?category=oracle"]');
  await expect(oracleSubItem).toHaveAttribute('data-active', 'true');
  await expect(oracleSubItem).toHaveCSS('color', goldColor);

  // Switch to Accessories and English locale to verify multi-locale dynamic H1
  await page.locator('#nav-products-menu a[href="/san-pham?category=phu-kien"]').click();
  await expect(page.locator('main h1')).toHaveText('Sản phẩm / Phụ kiện');
  await page.locator('header select').selectOption('en');
  await expect(page.locator('main h1')).toHaveText('Products / Accessories');
  await page.locator('header select').selectOption('vi');

  // All products shows plain Sản phẩm; Combo highlights Products & Combo sub-item without eyebrow
  await page.goto('/san-pham');
  await expect(page.locator('main h1')).toHaveText('Sản phẩm');
  await page.goto('/combo');
  await expect(page.locator('main .ww-section-head .ww-eyebrow')).toHaveCount(0);
  await expect(productsBtn).toHaveAttribute('data-active', 'true');
  await productsBtn.click();
  await expect(page.locator('#nav-products-menu a[href="/combo"]')).toHaveAttribute('data-active', 'true');
  // Click outside closes dropdown
  await page.mouse.click(1100, 300);
  await expect(page.locator('#nav-products-menu')).toHaveCount(0);

  // Mobile 320px dropdown stays within viewport with zero horizontal overflow
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/');
  await productsBtn.click();
  const mobileDropdownBox = (await page.locator('#nav-products-menu').boundingBox())!;
  expect(mobileDropdownBox.x).toBeGreaterThanOrEqual(0);
  expect(mobileDropdownBox.x + mobileDropdownBox.width).toBeLessThanOrEqual(321);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.keyboard.press('Escape');

  // Visual inspection captures for Home & Catalog in Dark and Light across 320/768/1280px
  for (const [label, route] of [['home', '/'], ['catalog-oracle', '/san-pham?category=oracle']]) {
    await page.goto(route);
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ['dark', 'light']) {
        if (await page.locator('html').getAttribute('data-theme') !== theme) {
          await page.locator('header button[aria-pressed]').click();
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${label}-${width}-${theme}`).toBe(width);
        await page.screenshot({ path: `.next/test-results/r2-${label}-${width}-${theme}.png`, fullPage: true });
      }
    }
  }
});

test('round 3 refinements: compact tick-box filters, minimalist footer, combo DeckCard layout and Reviews panel', async ({ page }) => {
  test.setTimeout(120000);
  await apiMock(page);
  await page.setViewportSize({ width: 1280, height: 900 });

  // 1. Catalog compact tick-box sidebar (draft-and-apply, no advanced drawer, plain VN) + header toolbar
  await page.goto('/san-pham');
  await expect(page.locator('main h1')).toBeVisible({ timeout: 15000 });
  const filter = page.locator('.ww-filter');
  await expect(filter.locator('input[name="q"]')).toHaveAttribute('placeholder', 'Tìm tên, tác giả, NXB...');
  await expect(filter).not.toContainText('Thử danh mục trống');
  await expect(filter).not.toContainText('Bộ lọc nâng cao');
  await expect(filter).not.toContainText('Own Brand');
  const rwsChip = filter.locator('.ww-filter-chip', { hasText: 'Rider Waite Smith (RWS)' });
  const inStockChip = filter.locator('.ww-filter-chip', { hasText: 'Có sẵn' });
  const vnOriginChip = filter.locator('.ww-filter-chip', { hasText: 'Forest Studio' });
  await expect(rwsChip).toBeVisible();
  await expect(inStockChip).toBeVisible();
  await expect(vnOriginChip).toBeVisible();
  await rwsChip.click();
  await inStockChip.click();
  await expect(rwsChip).toHaveAttribute('aria-pressed', 'true');
  await expect(inStockChip).toHaveAttribute('aria-pressed', 'true');
  await expect(page).not.toHaveURL(/system=RWS/);
  await filter.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  await expect(page).toHaveURL(/system=RWS/);
  await expect(page).toHaveURL(/stockMode=IN_STOCK/);

  // Header toolbar: sort, per-page limit (12/24/48), and grid/list view switch
  const toolbar = page.locator('.ww-catalog-toolbar');
  await toolbar.getByRole('combobox', { name: 'Sắp xếp', exact: true }).selectOption('price_asc');
  await expect(page).toHaveURL(/sort=price_asc/);
  await toolbar.getByRole('combobox', { name: 'Hiển thị', exact: true }).selectOption('24');
  await expect(page).toHaveURL(/limit=24/);
  const listBtn = toolbar.getByRole('button', { name: 'Xem dạng danh sách', exact: true });
  const gridBtn = toolbar.getByRole('button', { name: 'Xem dạng lưới', exact: true });
  await expect(gridBtn).toHaveAttribute('aria-pressed', 'true');
  await listBtn.click();
  await expect(listBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.ww-product-grid')).toHaveAttribute('data-view', 'list');
  const listDeckBox = (await page.locator('.ww-product-grid .ww-deck').first().boundingBox())!;
  const listMediaBox = (await page.locator('.ww-product-grid .ww-deck-media').first().boundingBox())!;
  const listBodyBox = (await page.locator('.ww-product-grid .ww-deck-body').first().boundingBox())!;
  expect(listMediaBox.x + listMediaBox.width).toBeLessThanOrEqual(listBodyBox.x + 1);
  expect(listMediaBox.y + listMediaBox.height).toBeLessThanOrEqual(listDeckBox.y + listDeckBox.height + 1);
  await page.screenshot({ path: '.next/test-results/r3-catalog-list-1280-dark.png', fullPage: true });
  await gridBtn.click();
  await expect(page.locator('.ww-product-grid')).toHaveAttribute('data-view', 'grid');

  // 2. Minimalist centered Footer with symmetrical horizontal deer antlers ornament & no internal codes
  const footer = page.locator('footer.ww-footer');
  await expect(footer.locator('.ww-footer-wordmark')).toHaveText('WHISPERING WOODS');
  await expect(footer.locator('.ww-footer-contact')).toHaveCount(0);
  await expect(footer.locator('.ww-footer-antlers img.ww-footer-antlers-img--dark')).toHaveAttribute('src', '/assets/branding/footer-antlers-dark.webp');
  await expect(footer.locator('.ww-footer-antlers img.ww-footer-antlers-img--light')).toHaveAttribute('src', '/assets/branding/footer-antlers-light.webp');
  await expect(footer.locator('.ww-footer-policies a')).toHaveCount(9);
  const footerLegal = footer.locator('.ww-footer-legal');
  await expect(footerLegal).toContainText('Trương Thế Ngọc');
  await expect(footerLegal).toContainText('082204009238');
  await expect(footerLegal).toContainText('Khu Phố 4, Xã Vĩnh Bình, Tỉnh Đồng Tháp');
  await expect(footerLegal).toContainText('091 704 05 48');
  await expect(footerLegal).toContainText('whisperingwoods291225@gmail.com');
  await expect(footer.locator('.ww-footer-meta')).toContainText('© 2026 WHISPERING WOODS');
  await expect(footer).not.toContainText(/BR-012/i);

  // 3. Combo list matches DeckCard structure with Sản phẩm / Combo header
  await page.goto('/combo');
  await expect(page.locator('main h1')).toHaveText('Sản phẩm / Combo');
  await expect(page.locator('main .ww-section-head')).toContainText('1 combo');
  const comboCard = page.locator('.ww-product-grid .ww-deck').first();
  await expect(comboCard.locator('a.ww-deck-media[data-theme="dark"]')).toHaveAttribute('href', '/combo/moon-combo');
  await expect(comboCard.locator('.ww-price-row .ww-price')).toContainText('1.200.000');
  await expect(comboCard.locator('.ww-price-row a.ww-text-link')).toHaveAttribute('href', '/combo/moon-combo');
  await page.locator('header select').selectOption('en');
  await expect(page.locator('main h1')).toHaveText('Products / Bundle');
  await page.locator('header select').selectOption('vi');

  // 4. Reviews wrapped in .ww-panel on both Home and PDP
  for (const route of ['/', '/san-pham/moon-tarot']) {
    await page.goto(route);
    const reviewsPanel = page.locator('section.ww-reviews.ww-panel');
    await expect(reviewsPanel).toBeVisible();
    await expect(reviewsPanel).toHaveCSS('backdrop-filter', 'blur(10px)');
  }

  // 5. Order lookup page: nav item active gold, clean H1 only, submit button centered inside form
  await page.goto('/tra-cuu-don');
  await expect(page.locator('.ww-nav a[href="/tra-cuu-don"]')).toHaveAttribute('data-active', 'true');
  await expect(page.locator('main .ww-section-head .ww-eyebrow')).toHaveCount(0);
  await expect(page.locator('main .ww-section-head .ww-muted')).toHaveCount(0);
  await expect(page.locator('main h1')).toHaveText('Tra cứu đơn hàng');
  const lookupFormBox = (await page.locator('main form.ww-form-grid').boundingBox())!;
  const lookupBtnBox = (await page.locator('main button.ww-lookup-submit').boundingBox())!;
  expect(Math.abs((lookupBtnBox.x + lookupBtnBox.width / 2) - (lookupFormBox.x + lookupFormBox.width / 2))).toBeLessThan(2);
  await page.screenshot({ path: '.next/test-results/r3-lookup-1280-light.png', fullPage: true });

  // Visual inspection captures across 320/768/1280px and dark/light modes
  for (const [label, route] of [['home', '/'], ['catalog', '/san-pham'], ['combo', '/combo']]) {
    await page.goto(route);
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ['dark', 'light']) {
        if (await page.locator('html').getAttribute('data-theme') !== theme) {
          await page.locator('header button[aria-pressed]').click();
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${label}-${width}-${theme}`).toBe(width);
        await assertPolish(page, width === 1280 && label === 'catalog');
        await page.screenshot({ path: `.next/test-results/r3-${label}-${width}-${theme}.png`, fullPage: true });
      }
    }
  }
});

test('luxury P1 & P3 upgrades: search zero-state, PDP accordions + sticky bar, Velvet CartDrawer, chat quick prompts, spotlight and member collection', async ({ page }) => {
  await apiMock(page, { member: true, completed: true });

  // 1. Homepage Editorial Spotlight 60/40 + Editorial Search Zero-State
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const spotlight = page.locator('section.ww-panel').filter({ has: page.locator('.ww-collector-badge') });
  await expect(spotlight).toBeVisible();
  await expect(spotlight).toContainText('Moon Tarot');
  await expect(spotlight.locator('.ww-collector-badge')).toBeVisible();

  await page.locator('[aria-controls="store-search"]').click();
  const zeroSearch = page.locator('.ww-search-zero');
  await expect(zeroSearch).toBeVisible();
  await expect(zeroSearch.locator('.ww-search-topic-link')).toHaveCount(5);
  await expect(zeroSearch.locator('.ww-search-suggest-item')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(zeroSearch).toHaveCount(0);

  // 2. PDP 3 Hairline Accordions (preserving compare table + Markdown story + colophon) + scroll-aware Sticky Bar + Velvet CartDrawer
  await page.goto('/san-pham/moon-tarot');
  await expect(page.locator('#pdp-compare')).toBeVisible();
  await expect(page.locator('#pdp-story .ww-story-body h2')).toHaveText('Khởi nguồn');
  await expect(page.locator('#pdp-story .ww-story-body strong')).toHaveText('từ khu rừng');
  await expect(page.locator('#pdp-story .ww-story-colophon')).toContainText('Linnea Thorne');
  await expect(page.locator('#pdp-story')).not.toContainText(/##|\*\*/);
  const accordionTriggers = page.locator('.ww-accordions .ww-accordion-trigger');
  await expect(accordionTriggers).toHaveCount(3);
  await accordionTriggers.nth(0).click();
  await expect(page.locator('#pdp-acc-specs')).toContainText('70 × 120');
  await expect(page.locator('#pdp-acc-specs a[href="#pdp-compare"]')).toBeVisible();
  await accordionTriggers.nth(1).click();
  await expect(page.locator('#pdp-acc-eta')).toContainText('giao chung 1 đợt');
  await accordionTriggers.nth(2).click();
  await expect(page.locator('#pdp-acc-auth a[href="/chinh-sach/return-policy"]')).toBeVisible();

  // Sticky bar hidden at top, visible after scrolling past main CTA
  await expect(page.locator('.ww-pdp-sticky-bar')).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator('.ww-pdp-sticky-bar')).toBeVisible();
  await page.locator('.ww-pdp-sticky-bar button', { hasText: 'Thêm vào giỏ' }).click();
  await expect(page.locator('.ww-cart-drawer')).toBeVisible();
  await expect(page.locator('.ww-cart-drawer .ww-drawer-line-thumb img').first()).toBeVisible();
  await page.keyboard.press('Escape');

  // 3. Live Chat 3 Quick Prompts (3rd prompt omits 24h/48h)
  await page.locator('.ww-chat button[aria-expanded="false"]').click();
  const prompts = page.locator('.ww-chat-prompts .ww-chat-prompt-btn');
  await expect(prompts).toHaveCount(3);
  await expect(prompts.nth(2)).toContainText('Hỗ trợ đơn hàng & bảo hành');
  await expect(prompts.nth(2)).not.toContainText(/24|48/);
  await prompts.nth(0).click();
  await expect(page.locator('.ww-chat-messages')).toContainText('Tư vấn chọn bộ bài phù hợp');
  await page.keyboard.press('Escape');

  // 4. Member Account Membership Card & Owned Collection + Active Tab + Order History Thumbnails
  await page.goto('/tai-khoan');
  await expect(page.locator('.ww-account-nav a[data-active="true"]')).toHaveAttribute('href', '/tai-khoan');
  const memberCard = page.locator('section.ww-member-card');
  await expect(memberCard).toBeVisible();
  await expect(memberCard).toContainText('Minh Anh');
  await expect(memberCard).toContainText('VIP');
  const ownedShelf = page.locator('section.ww-owned-shelf');
  await expect(ownedShelf).toBeVisible();
  await expect(ownedShelf.locator('.ww-owned-card')).toHaveCount(1);
  await expect(ownedShelf.locator('.ww-owned-cover img')).toBeVisible();

  await page.goto('/tai-khoan/don-hang');
  await expect(page.locator('.ww-order-thumbs .ww-order-thumb img').first()).toBeVisible();

  // 5. Responsive check across 320 / 768 / 1280px (Dark + Light) with zero horizontal overflow
  for (const route of ['/', '/san-pham/moon-tarot', '/tai-khoan']) {
    await page.goto(route);
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 820 });
      for (const theme of ['dark', 'light']) {
        if (await page.locator('html').getAttribute('data-theme') !== theme) {
          await page.locator('header button[aria-pressed]').click();
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${route}-${width}-${theme}`).toBe(width);
      }
    }
  }
});
