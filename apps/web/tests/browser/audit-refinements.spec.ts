import { test, expect, type Page } from './security.fixture';

const variantId = '11111111-1111-4111-8111-111111111111';
const product = {
  id: '22222222-2222-4222-8222-222222222222', slug: 'audit-tarot', title: 'Audit Tarot', titleEn: 'Audit Tarot',
  titleVi: 'Audit Tarot', tarotSystem: 'RWS', originCountry: 'VN', media: [], reviews: [], tags: [],
  variants: [{ id: variantId, slug: 'standard', nameVi: 'Tiêu chuẩn', nameEn: 'Standard', sku: 'AUDIT-01',
    stockMode: 'IN_STOCK', effectivePrice: 640000, price: 640000, stockQuantity: 8, guidebookType: 'PRINTED', isActive: true }],
};
const member = { id: 'audit-member', role: 'MEMBER', fullName: 'Audit Member', email: 'audit@example.test', phone: '0909123456', availablePoints: 500, lifetimePoints: 500, tier: 'STANDARD', preferredLocale: 'vi', mustChangePassword: false };

async function fixture(page: Page, options: { member?: boolean; staff?: boolean; authDelay?: number } = {}) {
  let loggedIn = !!options.member;
  const user = options.staff ? { ...member, role: 'STAFF', mustChangePassword: true } : member;
  await page.route('**/api/v1/**', async route => {
    const request = route.request(); const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const headers = { 'access-control-allow-origin': 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    let data: unknown = [];
    if (path === '/me' || path === '/auth/session') {
      if (options.authDelay) await new Promise(resolve => setTimeout(resolve, options.authDelay));
      if (!loggedIn) {
        if (path === '/auth/session') return route.fulfill({ status: 200, headers, json: { success: true, data: null } });
        return route.fulfill({ status: 401, headers, json: { success: false, error: { code: 'AUTH_REQUIRED', message: 'Sign in' } } });
      }
      data = user;
    } else if (path === '/auth/login') { loggedIn = true; data = { user, accessToken: 'fixture-only' }; }
    else if (path === '/store/config') data = { categories: [{ id: 'category-tarot', code: 'TAROT', productCount: 1 }], studios: [{ id: 'studio-forest', slug: 'forest', name: 'Forest Studio', isActive: true, sortOrder: 0 }], banners: [] };
    else if (path === '/products') data = [product];
    else if (path === '/products/audit-tarot') data = product;
    else if (path === '/cart') data = { items: [{ id: 'cart-1', variantId, quantity: 1 }] };
    else if (path === '/orders/preview' || path === '/cart/validate') {
      const body = request.postDataJSON();
      if (body.redeemPoints) return route.fulfill({ status: 400, headers, json: { success: false, error: { code: 'DISCOUNT_LIMIT_NOT_CONFIGURED', message: 'Ưu đãi chưa được bật.' } } });
      data = { items: [{ variantId, productTitle: product.title, variantName: 'Standard', unitPrice: 640000, quantity: 1 }], subtotal: 640000, discountAmount: 0, pointsUsed: 0, finalAmount: 640000, hasOrderItem: false, isFreeShipApplied: false, warnings: [] };
    }
    await route.fulfill({ headers, json: { success: true, data, meta: { page: 1, limit: 12, total: path === '/products' ? 1 : 0 } } });
  });
}

for (const submit of ['button', 'Enter'] as const) {
  test(`header search submits a trimmed query using ${submit} in every locale`, async ({ page }) => {
    await fixture(page);
    for (const locale of ['vi', 'en', 'zh', 'ko']) {
      await page.goto('/');
      await page.locator('header select').selectOption(locale);
      await page.locator('[aria-controls="store-search"]').click();
      const input = page.locator('#store-search input[name="q"]');
      await input.fill('   ');
      await page.locator('#store-search button[type="submit"]').click();
      await expect(input).toBeFocused();
      await expect(page).toHaveURL(/\/$/);

      await input.fill('  Audit Tarot  ');
      if (submit === 'Enter') await input.press('Enter');
      else await page.locator('#store-search button[type="submit"]').click();
      await expect(page).toHaveURL(/\/san-pham\?q=Audit\+Tarot$/);
      await expect(page.locator('#store-search')).toHaveCount(0);
      await expect(page.getByRole('heading', { name: product.title, exact: true })).toBeVisible();
    }
  });
}

test('cart drawer contains keyboard focus and restores it on Escape', async ({ page }) => {
  await fixture(page); await page.goto('/san-pham/audit-tarot');
  await expect(page.getByRole('button', { name: 'Thêm vào giỏ', exact: true })).toBeEnabled();
  const trigger = page.getByRole('link', { name: /^Giỏ hàng/ });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Giỏ hàng của bạn', exact: true });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 18; i++) {
    await page.keyboard.press(i < 9 ? 'Tab' : 'Shift+Tab');
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape'); await expect(dialog).not.toBeVisible(); await expect(trigger).toBeFocused();
});

test('Staff first-login password form starts empty without changing seed credentials', async ({ page }) => {
  await fixture(page, { staff: true }); await page.goto('/admin/dang-nhap');
  await page.getByLabel('Email nhân viên').fill('staff@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Fixture@12345');
  await page.getByRole('button', { name: /Đăng nhập quản lý/ }).click();
  await expect(page.getByRole('heading', { name: 'Đặt mật khẩu riêng' })).toBeVisible();
  await expect(page.getByLabel('Mật khẩu hiện tại')).toHaveValue('');
  await expect(page.getByLabel('Mật khẩu mới')).toHaveValue('');
});

test('failed points preview keeps the valid order summary and correct recovery copy', async ({ page }) => {
  await fixture(page, { member: true }); await page.goto('/thanh-toan');
  const summary = page.locator('.ww-summary');
  await expect(summary).toContainText('640.000 VNĐ');
  await page.getByLabel('Điểm muốn dùng').fill('500');
  await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  await expect(page.locator('main')).toContainText('Ưu đãi hiện chưa được bật.');
  await expect(summary).toContainText('640.000 VNĐ');
  await expect(page.locator('main')).not.toContainText('Hàng đang sale không được giảm thêm.');
});

test('mobile filters start collapsed, can be applied, and targets are at least 44px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 }); await fixture(page); await page.goto('/san-pham');
  const toggle = page.getByRole('button', { name: 'Bộ lọc', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.ww-filter-form')).not.toBeVisible();
  await expect(page.getByRole('heading', { name: product.title })).toBeVisible();
  await toggle.click(); await page.locator('.ww-filter-chip', { hasText: 'Forest Studio' }).click();
  await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  await expect(page).toHaveURL(/studio=forest/);
  await expect(page.locator('.ww-filter-form')).not.toBeVisible();
  for (const selector of ['.ww-wishlist-btn', '.ww-view-btn', '.ww-toolbar-select', '.ww-preset-btn']) {
    for (const control of await page.locator(selector).all()) {
      const box = await control.boundingBox(); expect(box?.height, selector).toBeGreaterThanOrEqual(44); expect(box?.width, selector).toBeGreaterThanOrEqual(44);
    }
  }
});

test('mobile header reserves the same height while guest session resolves', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 }); await fixture(page, { authDelay: 1500 });
  await page.goto('/dang-nhap', { waitUntil: 'domcontentloaded' });
  const header = page.locator('header.ww-header');
  const before = await header.boundingBox();
  await expect(page.locator('.ww-header-account')).toHaveAttribute('aria-busy', 'false');
  const after = await header.boundingBox();
  expect(Math.abs(after!.height - before!.height)).toBeLessThan(1);
  expect(after!.height).toBeLessThan(230);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
