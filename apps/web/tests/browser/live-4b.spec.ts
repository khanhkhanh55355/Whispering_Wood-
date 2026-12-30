import { createRequire } from 'node:module';
import { createHmac, randomUUID } from 'node:crypto';
import { test, expect, type Page } from './security.fixture';

const apiRequire = createRequire(require.resolve('../../../api/package.json'));
apiRequire('dotenv').config({ path: '../api/.env' });
const database = process.env.TEST_DATABASE_URL;
if (!database || !['localhost', '127.0.0.1'].includes(new URL(database).hostname) || new URL(database).pathname !== '/whispering_test') throw new Error('Local test database required');
const { PrismaClient } = apiRequire('@prisma/client');
const db = new PrismaClient({ datasources: { db: { url: database } } });
const password = 'BrowserQa123!';
const run = randomUUID();
const staffEmail = `qa-staff-${run}@example.test`;
const adminEmail = `qa-admin-${run}@example.test`;
const orderCode = `WW${Date.now()}`;
const contact = `qa-guest-${run}@example.test`;
let staffId: string;
let adminId: string;
let orderId: string;

// Independent RFC 6238 client, rather than importing the server's implementation.
function totp(secret: string, step = Math.floor(Date.now() / 30000)) {
  const bits = [...secret].map(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map(b => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', key).update(counter).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}
async function nextCode(secret: string, lastStep: number) {
  await expect.poll(() => Math.floor(Date.now() / 30000), { timeout: 35000, intervals: [500] }).toBeGreaterThan(lastStep);
  return totp(secret);
}
async function login(page: Page, email: string) {
  await page.goto('/admin/dang-nhap');
  await page.locator('[name=email]').fill(email);
  await page.locator('[name=password]').fill(password);
  await page.locator('form button[type=submit]').click();
}
async function openSecurity(page: Page) {
  await page.getByRole('button', { name: 'Bảo mật 2FA', exact: true }).click();
  return page.getByRole('dialog');
}

test.use({ baseURL: 'http://localhost:3100' });
let clientNumber = 1;
test.beforeEach(async ({ context }) => {
  const ip = `10.77.0.${clientNumber++}`;
  await context.route('**/api/v1/**', route => route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': ip } }));
});
test.beforeAll(async () => {
  const passwordHash = await apiRequire('bcryptjs').hash(password, 4);
  const staff = await db.user.create({ data: { email: staffEmail, fullName: `QA Staff ${run}`, role: 'STAFF', passwordHash, mustChangePassword: false } });
  staffId = staff.id;
  const admin = await db.user.create({ data: { email: adminEmail, fullName: `QA Admin ${run}`, role: 'ADMIN', passwordHash, mustChangePassword: false } });
  adminId = admin.id;
  const order = await db.order.create({ data: { orderCode, customerName: 'Browser QA Guest', customerPhone: '0909123456', customerEmail: contact, province: 'TP.HCM', district: 'Quan 1', ward: 'Phuong 1', street: 'QA test address', shippingMethod: 'SPX_STANDARD', subtotal: 2000, finalAmount: 2000, expiresAt: new Date(Date.now() + 600000) } });
  orderId = order.id;
});
test.afterAll(async () => {
  if (orderId) {
    await db.supportConversation.deleteMany({ where: { orderId } });
    await db.order.delete({ where: { id: orderId } });
  }
  const ids = [staffId, adminId].filter(Boolean);
  await db.$transaction(async (tx: typeof db) => {
    await tx.$executeRaw`SELECT set_config('whispering.allow_audit_delete', 'true', true)`;
    await tx.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { entityId: { in: ids } }] } });
  });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
});

for (const role of ['STAFF', 'ADMIN'] as const) {
  test(`live ${role}: local SVG QR, TOTP challenge, invalid/replay rejection, disable with password`, async ({ page, context }) => {
    test.setTimeout(120000);
    const email = role === 'STAFF' ? staffEmail : adminEmail;
    const id = role === 'STAFF' ? staffId : adminId;
    await login(page, email);
    await expect(page).toHaveURL('http://localhost:3100/admin');
    const outbound: string[] = [];
    page.on('request', request => { if (!['localhost', '127.0.0.1'].includes(new URL(request.url()).hostname)) outbound.push(request.url()); });
    let modal = await openSecurity(page);
    await modal.getByRole('button', { name: 'Thiết lập 2FA', exact: true }).click();
    const svg = modal.locator('svg[role=img]');
    await expect(svg).toBeVisible();
    expect(await svg.locator('path').getAttribute('d')).toMatch(/^M/);
    expect(await svg.locator('script, image, foreignObject').count()).toBe(0);
    const secret = (await modal.locator('code').innerText()).trim();
    let step = Math.floor(Date.now() / 30000);
    await modal.locator('[name=code]').fill(totp(secret, step));
    await modal.getByRole('button', { name: 'Xác nhận bật 2FA' }).click();
    await expect(modal.getByText('2FA đang bật', { exact: true })).toBeVisible();
    const stored = await db.user.findUnique({ where: { id } });
    expect(stored.totpSecretEnc).not.toContain(secret);
    expect(stored.totpSecretEnc).toMatch(/^v1:/);
    expect(outbound).toEqual([]);
    await modal.getByRole('button', { name: 'Đóng', exact: true }).click();
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await login(page, email);
    await expect(page.locator('[name=totpCode]')).toBeVisible();
    expect((await context.cookies()).some(c => c.name === 'accessToken')).toBe(false);
    const wrong = String((Number(totp(secret)) + 1) % 1000000).padStart(6, '0');
    await page.locator('[name=totpCode]').fill(wrong);
    const invalid = page.waitForResponse(r => r.url().endsWith('/auth/admin/login') && r.status() === 401);
    await page.locator('form button[type=submit]').click();
    expect((await (await invalid).json()).error.code).toBe('AUTH_INVALID_TOTP');
    await page.locator('[name=totpCode]').fill(await nextCode(secret, step));
    step = Math.floor(Date.now() / 30000);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL('http://localhost:3100/admin');
    modal = await openSecurity(page);
    await modal.locator('[name=currentPassword]').fill(password);
    await modal.locator('[name=code]').fill(totp(secret, step));
    const replay = page.waitForResponse(r => r.url().endsWith('/totp/disable') && r.status() === 401);
    await modal.getByRole('button', { name: 'Tắt xác thực 2FA', exact: true }).click();
    expect((await (await replay).json()).error.code).toBe('AUTH_INVALID_TOTP');
    await modal.locator('[name=currentPassword]').fill('WrongPassword123!');
    await modal.locator('[name=code]').fill(await nextCode(secret, step));
    const badPassword = page.waitForResponse(r => r.url().endsWith('/totp/disable') && r.status() === 401);
    await modal.getByRole('button', { name: 'Tắt xác thực 2FA', exact: true }).click();
    expect((await (await badPassword).json()).error.code).toBe('AUTH_INVALID_CREDENTIALS');
    await modal.locator('[name=currentPassword]').fill(password);
    await modal.locator('[name=code]').fill(totp(secret));
    await modal.getByRole('button', { name: 'Tắt xác thực 2FA', exact: true }).click();
    await expect(modal.getByText('2FA chưa bật', { exact: true })).toBeVisible();
    expect((await db.user.findUnique({ where: { id } })).totpSecretEnc).toBeNull();
    expect(await db.auditLog.count({ where: { entityId: id, action: { in: ['TOTP_ENABLE', 'TOTP_DISABLE'] } } })).toBe(2);
  });
}

test('live Admin resets Staff 2FA with mandatory reason and invalidates existing Staff session', async ({ page, browser }) => {
  const staffContext = await browser.newContext({ baseURL: 'http://localhost:3100' });
  try {
    const staffPage = await staffContext.newPage();
    await login(staffPage, staffEmail);
    await expect(staffPage).toHaveURL('http://localhost:3100/admin');
    const modal = await openSecurity(staffPage);
    await modal.getByRole('button', { name: 'Thiết lập 2FA', exact: true }).click();
    const secret = (await modal.locator('code').innerText()).trim();
    await modal.locator('[name=code]').fill(totp(secret));
    await modal.getByRole('button', { name: 'Xác nhận bật 2FA' }).click();
    await expect(modal.getByText('2FA đang bật', { exact: true })).toBeVisible();
    await login(page, adminEmail);
    await expect(page).toHaveURL('http://localhost:3100/admin');
    await page.goto('/admin/tai-khoan?tab=staff');
    await page.getByRole('row').filter({ hasText: staffEmail }).getByRole('button').click();
    const edit = page.getByRole('dialog');
    await edit.getByRole('button', { name: 'Gỡ 2FA nhân sự' }).click();
    await expect(edit.getByRole('alert')).toBeVisible();
    const reason = 'QA 4B: Staff lost authenticator device';
    await edit.locator('[name=reason]').fill(reason);
    await edit.getByRole('button', { name: 'Gỡ 2FA nhân sự' }).click();
    await expect(edit).toHaveCount(0);
    const staff = await db.user.findUnique({ where: { id: staffId } });
    expect(staff.totpSecretEnc).toBeNull();
    const audit = await db.auditLog.findFirst({ where: { entityId: staffId, action: 'TOTP_RESET' } });
    expect(JSON.stringify(audit)).toContain(reason);
    const revoked = await staffContext.request.get('http://localhost:4000/api/v1/me');
    expect(revoked.status()).toBe(401);
  } finally { await staffContext.close(); }
});

test('local release headers, catalog cache, private PII, blocked CSRF and unpublished env/maps', async ({ page, request }) => {
  const html = await page.goto('/dang-nhap');
  expect(html!.headers()['cache-control']).toMatch(/private/);
  expect(html!.headers()['cache-control']).toMatch(/no-store/);
  expect(html!.headers()['content-security-policy']).toContain("'nonce-");
  const catalog = await request.get('http://localhost:4000/api/v1/store/config');
  expect(catalog.status()).toBe(200);
  expect(catalog.headers()['cache-control']).toContain('s-maxage=30');
  const pii = await request.get('http://localhost:4000/api/v1/me');
  expect(pii.status()).toBe(401);
  expect(pii.headers()['cache-control']).toMatch(/no-store/);
  const csrf = await request.post('http://localhost:4000/api/v1/auth/admin/login', { headers: { Origin: 'https://untrusted.example' }, data: { email: staffEmail, password } });
  expect(csrf.status()).toBe(403);
  for (const path of ['/.env', '/.env.local', '/_next/static/chunks/main-app.js.map']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
    expect(await response.text()).not.toMatch(/DATABASE_URL=|JWT_ACCESS_SECRET=|"sourcesContent"/);
  }
  const migrations = await db.$queryRawUnsafe('SELECT count(*)::int AS count FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL');
  expect(migrations[0].count).toBe(17);
  const tables = await db.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname='public' AND NOT rowsecurity");
  expect(tables).toEqual([]);
  const policies = await db.$queryRawUnsafe("SELECT policyname FROM pg_policies WHERE schemaname='public'");
  expect(policies).toEqual([]);
});

test('live Guest lookup restores QR payment; Ticket reads/writes carry only header tokens', async ({ page }) => {
  const requests: { url: string; method: string; headers: Record<string, string> }[] = [];
  page.on('request', r => { if (r.url().includes('/api/v1/')) requests.push({ url: r.url(), method: r.method(), headers: r.headers() }); });
  // External QR is a provider boundary: replace only its image, never the API/DB.
  await page.route('https://qr.sepay.vn/**', r => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' }));
  await page.goto('/tra-cuu-don');
  await page.locator('[name=orderCode]').fill(orderCode);
  await page.locator('[name=contact]').fill(contact);
  const lookup = page.waitForResponse(r => r.url().endsWith('/orders/lookup'));
  await page.locator('form button[type=submit]').first().click();
  const result = (await (await lookup).json()).data;
  expect(result.qrUrl).toMatch(/^https:\/\/qr.sepay.vn\//);
  expect(result.status).toBe('PENDING_PAYMENT');
  expect(result.guestOrderToken).toBeTruthy();
  await expect(page.getByRole('heading', { name: orderCode, exact: true }).first()).toBeVisible();
  await page.goto('/thanh-toan');
  await expect(page.locator(`img[src*="qr.sepay.vn"]`)).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('ww-payment')!).code)).toBe(orderCode);
  // An old order exercises contact-based lookup and the independent 1h ticket token.
  await db.order.update({ where: { id: orderId }, data: { createdAt: new Date(Date.now() - 25 * 3600000), status: 'COMPLETED', paymentStatus: 'PAID', completedAt: new Date() } });
  await page.goto('/tra-cuu-don');
  await page.locator('[name=orderCode]').fill(orderCode);
  await page.locator('[name=contact]').fill(contact);
  await page.locator('form button[type=submit]').first().click();
  await page.getByRole('button', { name: 'Hỗ trợ theo đơn hàng', exact: true }).click();
  const modal = page.getByRole('dialog');
  await modal.locator('[name=subject]').fill('QA 4B header privacy');
  await modal.locator('[name=body]').fill('Initial guest message');
  const created = page.waitForResponse(r => r.url().endsWith('/support/tickets') && r.request().method() === 'POST');
  await modal.getByRole('button', { name: 'Gửi yêu cầu hỗ trợ' }).click();
  const ticket = (await (await created).json()).data;
  expect(ticket.guestTicketToken).toBeTruthy();
  await expect(modal.getByRole('log')).toContainText('Initial guest message');
  await modal.locator('[name=body]').fill('Follow-up with header token');
  await modal.locator('button[type=submit]').click();
  await expect(modal.getByRole('log')).toContainText('Follow-up with header token');
  const messages = requests.filter(r => r.url.includes(`/tickets/${ticket.ticketCode}/messages`));
  expect(messages.some(r => r.method === 'GET')).toBe(true);
  expect(messages.some(r => r.method === 'POST')).toBe(true);
  for (const r of messages) expect(r.headers['x-guest-ticket-token']).toBe(ticket.guestTicketToken);
  for (const r of requests) expect(r.url).not.toMatch(/[?&](contact|guestOrderToken|guestTicketToken)=/i);
  expect(page.url()).not.toContain(contact);
  expect(await db.supportMessage.count({ where: { conversationId: ticket.id } })).toBe(2);
});
