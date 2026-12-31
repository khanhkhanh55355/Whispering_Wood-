import { test, expect, type Page } from './security.fixture';
const user = { id: 'member-1', fullName: 'Test Member', role: 'MEMBER', preferredLocale: 'vi', mustChangePassword: false };
const config = { isMaintenanceMode: false, maintenanceMessage: null, messengerPageUrl: 'https://m.me/test-shop', banners: [], categories: [] };
type Call = { path: string; method: string; body: Record<string, unknown> | null; headers: Record<string, string> };
async function mockApi(page: Page, options: { member?: boolean; attachments?: number; completedHours?: number } = {}) {
  const calls: Call[] = []; let loggedIn = !!options.member; const messages: { id: string; body: string; senderType: string; attachments: string[]; createdAt: string }[] = [];
  if (options.attachments) messages.push({ id: 'old-message', body: 'Ảnh của shop', senderType: 'STAFF', attachments: Array.from({ length: options.attachments }, (_, i) => `https://res.cloudinary.com/demo/image/upload/${i}.png`), createdAt: new Date().toISOString() });
  await page.route('**/api/v1/**', async route => {
    const request = route.request(); const url = new URL(request.url()); const path = url.pathname.replace('/api/v1', '');
    const headers = { 'access-control-allow-origin': 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,x-guest-chat-token,x-guest-order-token', 'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS' };
    if (request.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return; }
    const body = request.postData() ? JSON.parse(request.postData()!) : null; calls.push({ path, method: request.method(), body, headers: request.headers() });
    let data: unknown = null;
    if (path === '/store/config') data = config;
    else if (path === '/me' || path === '/auth/session') {
      if (!loggedIn) {
        if (path === '/auth/session') { await route.fulfill({ status: 200, headers, json: { success: true, data: null } }); return; }
        await route.fulfill({ status: 401, headers, json: { success: false, error: { code: 'AUTH_REQUIRED', message: 'Đăng nhập' } } }); return;
      }
      data = user;
    } else if (path === '/auth/login') { loggedIn = true; data = { user, accessToken: 'test-only' }; }
    else if (path === '/auth/logout') loggedIn = false;
    else if (path === '/auth/register' || path === '/auth/verify-email') data = user;
    else if (path === '/auth/forgot-password') data = { message: 'Check email' };
    else if (path === '/cart') data = { items: [{ quantity: 3 }] };
    else if (path === '/support/live-chat/session') data = { conversationId: 'conversation-1', guestSessionToken: loggedIn ? null : 'guest-token', status: 'OPEN' };
    else if (path.includes('/messages')) {
      if (request.method() === 'POST') { const message = { id: `message-${messages.length}`, body: String(body.body), senderType: 'CUSTOMER', attachments: body.attachments ?? [], createdAt: new Date().toISOString() }; messages.push(message); data = message; }
      else data = messages;
    } else if (path === '/orders/lookup') data = { orderCode: 'WW123', status: options.completedHours ? 'REFUNDED' : 'PAID', completedAt: options.completedHours ? new Date(Date.now() - options.completedHours * 3600000).toISOString() : null, isTicketWindowOpen: true, guestOrderToken: 'order-guest-token' };
    else if (path === '/support/tickets') data = { id: 'ticket-1', ticketCode: 'TK123', isTicketWindowOpen: true };
    else if (path === '/support/media/sign') data = { uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload', apiKey: 'public', signature: 'signed', params: { folder: 'whispering/tickets/conversation-1', public_id: 'upload-1', overwrite: false, timestamp: 1, allowed_formats: 'png' } };
    else if (path.startsWith('/policies/')) data = { title: 'Chính sách đang cập nhật', bodyMarkdown: 'Nội dung đang chờ chủ shop cập nhật.', contentLocale: 'vi' };
    await route.fulfill({ headers, json: { success: true, data } });
  });
  return calls;
}
test('Philosopher files render Vietnamese text instead of the fallback font', async ({ page }) => {
  await mockApi(page);
  await page.goto('/dang-nhap');
  await page.evaluate(() => document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  await session.send('DOM.enable');
  await session.send('CSS.enable');
  const { root } = await session.send('DOM.getDocument');
  for (const selector of ['main h1', 'main p', 'main button[type="submit"]', '.ww-brand']) {
    const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    expect(nodeId, selector).toBeGreaterThan(0);
    const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
    expect(fonts.length, selector).toBeGreaterThan(0);
    for (const font of fonts) {
      expect(font.familyName, selector).toBe('Philosopher');
      expect(font.isCustomFont, selector).toBe(true);
      expect(font.glyphCount, selector).toBeGreaterThan(0);
    }
  }
});

test('shell remains usable at every required width, in four locales and two themes', async ({ page }) => {
  test.setTimeout(180000);
  const failures: string[] = []; page.on('pageerror', error => failures.push(error.message)); await mockApi(page); await page.goto('/dang-nhap');
  const ensureMobileMenu = async (open: boolean) => {
    const btn = page.locator('.ww-mobile-menu-btn');
    if (await btn.isVisible()) {
      const expanded = (await btn.getAttribute('aria-expanded')) === 'true';
      if (expanded !== open) await btn.click();
    }
  };
  for (const width of [320, 375, 414, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const locale of ['vi', 'en', 'zh', 'ko']) {
      await ensureMobileMenu(true);
      await page.locator('header select').selectOption(locale);
      for (const theme of ['dark', 'light']) {
        await ensureMobileMenu(true);
        if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('header button[aria-pressed]').click();
        await ensureMobileMenu(false);
        await expect.poll(() => page.evaluate(() => ({ html: document.documentElement.scrollWidth, body: document.body.scrollWidth, viewport: innerWidth })), { message: `${width}px / ${locale} / ${theme}` }).toEqual({ html: width, body: width, viewport: width });
        for (const button of await page.locator('header .ww-button:visible, main .ww-button:visible').all()) {
          const box = await button.boundingBox(); expect(box?.height).toBeGreaterThanOrEqual(44); expect(box?.width).toBeGreaterThanOrEqual(44);
          expect(await button.evaluate(element => getComputedStyle(element).whiteSpace)).toBe('nowrap');
        }
      }
    }
  }
  await ensureMobileMenu(true);
  await page.locator('header select').selectOption('vi'); await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: '.next/test-results/auth-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 320, height: 900 });
  await ensureMobileMenu(false);
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('body *')].filter(element => {
    const rect = element.getBoundingClientRect(); return rect.width > 0 && getComputedStyle(element).position !== 'fixed' && rect.right > innerWidth + 1;
  }).map(element => ({ tag: element.tagName, className: element.className, width: element.getBoundingClientRect().width, right: element.getBoundingClientRect().right })))).toEqual([]);
  await page.screenshot({ path: '.next/test-results/auth-mobile.png', fullPage: false });
  await ensureMobileMenu(true);
  await page.locator('header button[aria-pressed]').click();
  await ensureMobileMenu(false);
  await page.screenshot({ path: '.next/test-results/auth-mobile-dark.png', fullPage: false });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: '.next/test-results/auth-desktop-dark.png', fullPage: true });
  expect(failures).toEqual([]);
});
test('login uses the actual API and header shows the cloud cart count; logout clears member state', async ({ page }) => {
  const calls = await mockApi(page); await page.goto('/dang-nhap?next=%2Fdang-nhap');
  await page.getByLabel('Email', { exact: true }).fill('member@example.test'); await page.getByLabel('Mật khẩu', { exact: true }).fill('Password123'); await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Giỏ hàng (3)' })).toBeVisible(); expect(calls.find(call => call.path === '/auth/login')?.body).toEqual({ email: 'member@example.test', password: 'Password123' });
  await page.getByRole('button', { name: 'Đăng xuất' }).click(); await expect(page.getByRole('link', { name: 'Giỏ hàng (0)' })).toBeVisible();
});
test('an old session probe cannot overwrite a newly successful login', async ({ page }) => {
  await mockApi(page); let release: () => void = () => {}; let completed = false;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/auth/session', async route => {
    await gate;
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true' }, json: { success: true, data: null } }); completed = true;
  });
  await page.goto('/dang-nhap?next=%2Fdang-nhap'); await page.getByLabel('Email', { exact: true }).fill('member@example.test'); await page.getByLabel('Mật khẩu', { exact: true }).fill('Password123'); await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Giỏ hàng (3)' })).toBeVisible(); release(); await expect.poll(() => completed).toBe(true);
  await expect(page.getByRole('link', { name: 'Tài khoản', exact: true })).toBeVisible(); await expect(page.getByRole('link', { name: 'Giỏ hàng (3)' })).toBeVisible();
});
test('verify/reset links scrub tokens and call only their intended mutations', async ({ page }) => {
  const calls = await mockApi(page); const token = 'a'.repeat(40); await page.goto(`/dang-nhap?verifyToken=${token}`);
  await expect(page).not.toHaveURL(/verifyToken/); await page.getByRole('button', { name: 'Xác thực email', exact: true }).click(); await expect(page.getByRole('status')).toContainText('Email đã được xác thực');
  await page.goto(`/quen-mat-khau?resetToken=${token}`); await expect(page).not.toHaveURL(/resetToken/); await page.getByLabel('Mật khẩu', { exact: true }).fill('NewPassword123'); await page.getByRole('button', { name: 'Lưu mật khẩu mới' }).click(); await expect(page.getByRole('status')).toContainText('Mật khẩu đã đổi');
  expect(calls.find(call => call.path === '/auth/reset-password')?.body).toEqual({ token, password: 'NewPassword123' });
});
test('registration validates password before calling the API and forgot-password stays enumeration-safe', async ({ page }) => {
  const calls = await mockApi(page); await page.goto('/dang-ky');
  await page.getByLabel('Họ và tên').fill('Test Member'); await page.getByLabel('Email', { exact: true }).fill('member@example.test'); await page.getByLabel('Mật khẩu', { exact: true }).fill('weak'); await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Hãy dùng ít nhất 8 ký tự' })).toBeVisible(); expect(calls.some(call => call.path === '/auth/register')).toBe(false);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Password123'); await page.getByRole('button', { name: 'Đăng ký', exact: true }).click(); await expect(page.getByRole('status')).toContainText('Đã tạo tài khoản');
  expect(calls.find(call => call.path === '/auth/register')?.body).toEqual({ email: 'member@example.test', password: 'Password123', fullName: 'Test Member', preferredLocale: 'vi' });
  await page.goto('/quen-mat-khau'); await page.getByLabel('Email', { exact: true }).fill('unknown@example.test'); await page.getByRole('button', { name: 'Gửi link đặt lại' }).click(); await expect(page.getByRole('status')).toContainText('Nếu email đã đăng ký');
});
test('signed attachment upload flows through the server signature and is sent with the message', async ({ page }) => {
  const calls = await mockApi(page); let uploaded = false;
  await page.route('https://api.cloudinary.com/**', async route => { uploaded = true; expect(route.request().headers().authorization).toBeUndefined(); await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { secure_url: 'https://res.cloudinary.com/demo/image/upload/proof.png' } }); });
  await page.goto('/dang-nhap'); await page.getByRole('button', { name: 'Hỗ trợ', exact: true }).click(); const chat = page.getByRole('region', { name: 'Hỗ trợ', exact: true });
  await expect(chat.getByLabel('Ảnh / video')).toBeEnabled(); await chat.getByLabel('Ảnh / video').setInputFiles({ name: 'proof.png', mimeType: 'image/png', buffer: Buffer.from('test image') });
  await expect(chat.getByRole('button', { name: /Bỏ tệp/ })).toBeVisible(); await chat.getByLabel('Tin nhắn', { exact: true }).fill('Ảnh mình gửi'); await chat.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(chat.getByText('Ảnh mình gửi', { exact: true })).toBeVisible(); expect(uploaded).toBe(true);
  expect(calls.find(call => call.path === '/support/media/sign')?.headers['x-guest-chat-token']).toBe('guest-token');
  expect(calls.find(call => call.path === '/support/live-chat/messages' && call.method === 'POST')?.body?.attachments).toEqual(['https://res.cloudinary.com/demo/image/upload/proof.png']);
});
test('guest chat restores its token, receives product context and enforces the conversation attachment budget', async ({ page }) => {
  const calls = await mockApi(page, { attachments: 15 }); await page.goto('/dang-nhap');
  await expect.poll(() => calls.some(call => call.path === '/auth/session')).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('ww:open-chat', { detail: { productId: 'product-1', productTitle: 'Moon Tarot', productSlug: 'moon-tarot' } })));
  const chat = page.getByRole('region', { name: 'Hỗ trợ', exact: true }); await expect(chat).toBeVisible(); await expect(chat.getByRole('link', { name: 'Moon Tarot ↗' })).toHaveAttribute('href', '/san-pham/moon-tarot'); await expect(chat.getByLabel('Ảnh / video')).toBeDisabled();
  expect(calls.find(call => call.path === '/support/live-chat/session')?.body).toEqual({ contextProductId: 'product-1' });
  await chat.getByLabel('Tin nhắn', { exact: true }).fill('Mình cần hỏi bộ bài này'); await chat.getByRole('button', { name: 'Gửi', exact: true }).click(); await expect(chat.getByText('Mình cần hỏi bộ bài này', { exact: true })).toBeVisible();
  await expect.poll(() => calls.find(call => call.path === '/support/live-chat/messages' && call.method === 'POST')?.headers['x-guest-chat-token']).toBe('guest-token');
  await chat.getByRole('button', { name: 'Đóng', exact: true }).click(); await page.getByRole('button', { name: 'Hỗ trợ', exact: true }).click();
  await expect.poll(() => calls.filter(call => call.path === '/support/live-chat/session').length).toBe(2);
  expect(calls.filter(call => call.path === '/support/live-chat/session')[1].headers['x-guest-chat-token']).toBe('guest-token');
});
test('member chat uses the account session and never sends the guest token', async ({ page }) => {
  const calls = await mockApi(page, { member: true }); await page.goto('/dang-nhap'); await page.getByRole('button', { name: 'Hỗ trợ', exact: true }).click();
  const chat = page.getByRole('region', { name: 'Hỗ trợ', exact: true }); await chat.getByLabel('Tin nhắn', { exact: true }).fill('Xin chào'); await chat.getByRole('button', { name: 'Gửi', exact: true }).click(); await expect(chat.getByText('Xin chào', { exact: true })).toBeVisible();
  expect(calls.find(call => call.path === '/support/live-chat/messages' && call.method === 'POST')?.headers['x-guest-chat-token']).toBeUndefined();
});
for (const hours of [23, 25]) test(`order ticket respects the original completion timestamp at ${hours}h after refund`, async ({ page }) => {
  const calls = await mockApi(page, { completedHours: hours, attachments: 10 }); await page.goto('/tra-cuu-don'); await page.getByLabel('Mã đơn hàng', { exact: true }).fill('WW123'); await page.getByLabel('SĐT hoặc email đặt hàng', { exact: true }).fill('guest@example.test'); await page.getByRole('button', { name: 'Tra cứu đơn', exact: true }).click();
  if (hours === 25) { await expect(page.getByRole('button', { name: 'Hỗ trợ theo đơn hàng', exact: true })).toBeDisabled(); await expect(page.getByText(/Đơn đã qua 24 giờ/).first()).toBeVisible(); await expect(page.getByRole('link', { name: 'Nhắn Fanpage', exact: true }).first()).toBeVisible(); return; }
  await page.getByRole('button', { name: 'Hỗ trợ theo đơn hàng', exact: true }).click(); const dialog = page.getByRole('dialog'); await expect(dialog).toBeVisible();
  {
    await dialog.getByLabel('Tiêu đề yêu cầu').fill('Hỏi đơn hàng'); await dialog.getByLabel('Tin nhắn', { exact: true }).fill('Mình cần hỗ trợ'); await dialog.getByRole('button', { name: 'Gửi yêu cầu hỗ trợ' }).click(); await expect(dialog.getByText(/TK123/)).toBeVisible(); await expect(dialog.getByLabel('Ảnh / video')).toBeDisabled();
    const ticketCall = calls.find(call => call.path === '/support/tickets');
    expect(ticketCall?.body).toMatchObject({ orderCode: 'WW123' });
    expect(ticketCall?.headers['x-guest-order-token']).toBe('order-guest-token');
  }
  await page.keyboard.press('Escape'); await expect(dialog).not.toBeVisible(); await expect(page.getByRole('button', { name: 'Hỗ trợ theo đơn hàng', exact: true })).toBeFocused();
});
test('network and guest-order popups offer recovery, maintenance/forbidden route correctly', async ({ page }) => {
  const calls = await mockApi(page); await page.goto('/dang-nhap');
  await expect.poll(() => calls.some(call => call.path === '/auth/session')).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('ww:api-error', { detail: { code: 'GUEST_ORDER_NOT_ALLOWED', message: 'Guest', status: 403 } })));
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Đăng nhập', exact: true })).toBeVisible(); await page.keyboard.press('Escape');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('ww:api-error', { detail: { code: 'STORE_PAUSED', status: 503 } }))); await expect(page).toHaveURL(/maintenance/); await expect(page.getByRole('heading', { level: 1 })).toContainText('Shop đang tạm nghỉ');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('ww:api-error', { detail: { code: 'AUTH_FORBIDDEN', status: 403 } }))); await expect(page).toHaveURL(/forbidden/);
});

import { assertPolish } from './polish.assertions';
test('support and recovery popups retain square controls, neutral borders and glass in both themes', async ({ page }) => {
  test.setTimeout(180000);
  await mockApi(page, { completedHours: 23 });
  await page.goto('/dang-nhap');
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['dark', 'light']) {
      if (await page.locator('html').getAttribute('data-theme') !== theme) {
        const menuBtn = page.locator('.ww-mobile-menu-btn');
        if (await menuBtn.isVisible() && (await menuBtn.getAttribute('aria-expanded')) !== 'true') await menuBtn.click();
        await page.locator('header button[aria-pressed]').click();
        if (await menuBtn.isVisible() && (await menuBtn.getAttribute('aria-expanded')) === 'true') await menuBtn.click();
      }
      expect(await page.evaluate(() => !!document.elementFromPoint(20, innerHeight - 30)?.closest('.ww-chat'))).toBe(false);
      for (const code of ['ORDER_EXPIRED', 'INSUFFICIENT_STOCK', 'VOUCHER_EXCLUDED_SALE_ITEM', 'GUEST_ORDER_NOT_ALLOWED', 'ADDRESS_LIMIT_REACHED']) {
        await page.evaluate(code => window.dispatchEvent(new CustomEvent('ww:api-error', { detail: { code, status: 409 } })), code);
        await expect(page.getByRole('dialog')).toBeVisible();
        await assertPolish(page, true);
        expect(await page.getByRole('dialog').evaluate(el => getComputedStyle(el).backdropFilter)).toBe('blur(10px)');
        await page.screenshot({ path: `.next/test-results/3d-popup-${code}-${width}-${theme}.png` });
        await page.keyboard.press('Escape');
      }
      await page.getByRole('button', { name: 'Hỗ trợ', exact: true }).click();
      const chat = page.getByRole('region', { name: 'Hỗ trợ', exact: true });
      await expect(chat).toBeVisible();
      await expect(chat.getByLabel('Tin nhắn')).toBeEnabled();
      await assertPolish(page, true);
      await page.screenshot({ path: `.next/test-results/3d-chat-${width}-${theme}.png` });
      await chat.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.goto('/tra-cuu-don');
      await page.getByLabel('Mã đơn hàng', { exact: true }).fill('WW123');
      await page.getByLabel('SĐT hoặc email đặt hàng', { exact: true }).fill('guest@example.test');
      await page.getByRole('button', { name: 'Tra cứu đơn', exact: true }).click();
      await page.getByRole('button', { name: 'Hỗ trợ theo đơn hàng', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await assertPolish(page, true);
      await page.screenshot({ path: `.next/test-results/3d-popup-ticket-${width}-${theme}.png` });
      await page.keyboard.press('Escape');
      await page.goto('/dang-nhap');
    }
  }
});
