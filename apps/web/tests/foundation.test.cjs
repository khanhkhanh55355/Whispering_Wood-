const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
// Run the actual TS helpers with the installed compiler; no second test runtime.
const cache = new Map();
function load(file) {
  const full = path.resolve(__dirname, '..', file);
  if (cache.has(full)) return cache.get(full).exports;
  const module = { exports: {} }; cache.set(full, module);
  const source = ts.transpileModule(fs.readFileSync(full, 'utf8'), { fileName: full, compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const localRequire = name => {
    if (!name.startsWith('.') && !name.startsWith('@/')) return require(name);
    let target = name.startsWith('@/') ? path.resolve(__dirname, '../src', name.slice(2)) : path.resolve(path.dirname(full), name);
    if (!fs.existsSync(target)) target += fs.existsSync(`${target}.ts`) ? '.ts' : '.tsx';
    if (target.endsWith('.json')) return JSON.parse(fs.readFileSync(target, 'utf8'));
    return load(path.relative(path.resolve(__dirname, '..'), target));
  };
  new Function('require', 'module', 'exports', source)(localRequire, module, module.exports);
  return module.exports;
}
const client = load('src/lib/api/client.ts');
const nativeFetch = global.fetch; const originalUrl = process.env.NEXT_PUBLIC_API_URL;
afterEach(() => { global.fetch = nativeFetch; delete global.window; if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = originalUrl; });
const json = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json', ...headers } });

test('adaptive challenges retry once with the matching action and preserve checkout idempotency and guest scope', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'fixture-key';
  const actions = []; const requests = [];
  global.window = { dispatchEvent(event) { if (event.type === 'ww:turnstile') { actions.push(event.detail.action); event.detail.resolve('fresh-token'); } } };
  try {
    for (const [path, action] of [['/auth/login', 'login'], ['/orders', 'checkout'], ['/products/variants/sku/back-in-stock', 'back_in_stock']]) {
      let count = 0;
      global.fetch = async (url, init) => { requests.push({ url, init }); return ++count === 1 ? json({ success: false, error: { code: 'TURNSTILE_REQUIRED' } }, 403) : json({ success: true, data: 'ok' }); };
      assert.equal((await client.post(path, { items: [] }, { headers: { 'Idempotency-Key': 'attempt-1' }, guestOrderToken: 'order-scope' })).data, 'ok');
      assert.equal(count, 2); assert.equal(actions.at(-1), action);
      const retry = requests.at(-1).init;
      assert.equal(retry.headers.get('x-turnstile-token'), 'fresh-token');
      assert.equal(retry.headers.get('Idempotency-Key'), 'attempt-1');
      assert.equal(retry.headers.get('x-guest-order-token'), 'order-scope');
      assert.equal(retry.body, JSON.stringify({ items: [] }));
    }
    let count = 0;
    global.fetch = async () => { count++; return json({ success: false, error: { code: 'TURNSTILE_REQUIRED' } }, 403); };
    await assert.rejects(client.post('/auth/login', {}), { code: 'TURNSTILE_REQUIRED' });
    assert.equal(count, 2, 'a repeated challenge cannot loop or create extra order attempts');
  } finally { delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY; }
});

test('pending-order errors retain only server-provided recovery orders', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  const pendingOrders = [{ orderCode: 'WW123', finalAmount: 700000, expiresAt: '2026-12-17T12:00:00Z', itemCount: 2 }];
  global.fetch = async () => json({ success: false, error: { code: 'PENDING_ORDER_LIMIT', pendingOrders } }, 429);
  await assert.rejects(client.post('/orders', {}), error => error.code === 'PENDING_ORDER_LIMIT' && JSON.stringify(error.pendingOrders) === JSON.stringify(pendingOrders));
});

test('freeship counts only deck categories, including expanded combo lines, and never guesses from basket totals', () => {
  const { deckQuantity } = load('src/features/cart/deckQuantity.ts');
  const categories = ['TAROT', 'ORACLE', 'LENORMAND', 'ACCESSORY', 'OTHER'].map(code => ({ id: code, code }));
  const items = [{ categoryId: 'ACCESSORY', quantity: 5, stockModeAtBuy: 'IN_STOCK' }, { categoryId: 'OTHER', quantity: 3, stockModeAtBuy: 'IN_STOCK' }, { categoryId: 'TAROT', comboId: 'combo', quantity: 1, stockModeAtBuy: 'IN_STOCK' }, { categoryId: 'ORACLE', comboId: 'combo', quantity: 1, stockModeAtBuy: 'ORDER' }, { categoryId: 'LENORMAND', quantity: 2, stockModeAtBuy: 'IN_STOCK' }, { categoryId: 'TAROT', quantity: 2, stockModeAtBuy: 'PRE_ORDER' }];
  assert.equal(deckQuantity({ items }, categories), 4);
  assert.equal(deckQuantity({ items: [{ categoryId: 'TAROT', quantity: 2, stockModeAtBuy: 'PRE_ORDER' }] }, categories), 0);
  assert.equal(deckQuantity({ items }, categories), 4);
  assert.equal(deckQuantity({ items: items.slice(0, 2) }, categories), 0);
  assert.equal(deckQuantity({ items }, []), 0);
  assert.equal(deckQuantity(undefined, categories), 0);
});

test('lookup exchanges contact in POST body then sends only the guest token on GET', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  const { ordersApi } = load('src/lib/api/orders.api.ts'); const requests = [];
  global.fetch = async (url, init) => { requests.push({ url, init }); return json({ success: true, data: { guestOrderToken: 'verified-token' } }); };
  const result = await ordersApi.lookup({ orderCode: 'WW123', contact: 'private@example.test' });
  await ordersApi.detail('WW123', result.data.guestOrderToken);
  assert.equal(requests[0].init.method, 'POST');
  assert.equal(JSON.parse(requests[0].init.body).contact, 'private@example.test');
  assert.equal(requests[1].init.headers.get('x-guest-order-token'), 'verified-token');
  assert.equal(new URL(requests[1].url).search, '');
  assert.ok(requests.every(request => !request.url.includes('private')));
});

test('concurrent GETs coalesce, resolved reads refresh and mutations isolate pending reads', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  global.window = { dispatchEvent() {} };
  const pending = [];
  global.fetch = (_url, init) => init.method === 'POST'
    ? Promise.resolve(json({ success: true, data: null }))
    : new Promise(resolve => pending.push(resolve));
  const a = client.get('/cart'); const b = client.get('/cart');
  assert.equal(pending.length, 1);
  await client.post('/auth/logout', {});
  const nextSession = client.get('/cart');
  assert.equal(pending.length, 2);
  pending[0](json({ success: true, data: ['old'] }));
  pending[1](json({ success: true, data: ['new'] }));
  assert.deepEqual((await a).data, ['old']); assert.deepEqual((await b).data, ['old']);
  assert.deepEqual((await nextSession).data, ['new']);
  const fresh = client.get('/cart'); assert.equal(pending.length, 3);
  pending[2](json({ success: true, data: [] })); await fresh;
});

test('checkout and lookup errors retain their distinct recovery messages in every locale', () => {
  const { errorText, translate } = load('src/lib/i18n.ts');
  for (const locale of ['vi','en']) {
    for (const [code,key] of [['DISCOUNT_LIMIT_NOT_CONFIGURED','discountUnavailable'], ['INSUFFICIENT_POINTS','pointsInsufficient'], ['VOUCHER_INVALID_OR_EXPIRED','voucherInvalid'], ['ORDER_LOOKUP_NOT_FOUND','orderLookupNotFound']]) {
      assert.equal(errorText(locale, new client.AppError(code,'server message',400)), translate(locale,key));
      assert.notEqual(errorText(locale, new client.AppError(code,'server message',400)), translate(locale,'voucherBody'));
    }
  }
});
test('API preserves pagination and sends cookies, headers and encoded filters', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1/';
  let request;
  global.fetch = async (url, init) => { request = { url, init }; return json({ success: true, data: [], meta: { page: 2, limit: 24, total: 40 } }); };
  const result = await client.api('/products', { query: { q: 'Moon & Sun', tags: ['a', 'b'], isOwnBrand: false, ignored: undefined }, headers: { 'x-test': 'value' } });
  const url = new URL(request.url); assert.equal(url.pathname, '/api/v1/products'); assert.equal(url.searchParams.get('q'), 'Moon & Sun'); assert.deepEqual(url.searchParams.getAll('tags'), ['a', 'b']); assert.equal(url.searchParams.get('isOwnBrand'), 'false'); assert.equal(url.searchParams.has('ignored'), false);
  assert.equal(request.init.credentials, 'include'); assert.equal(request.init.headers.get('x-test'), 'value'); assert.equal(request.init.cache, 'no-store'); assert.equal(result.meta.total, 40);
});
test('normalized 401/403/503 errors retain code and notify the shell', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1'; const events = [];
  global.window = { dispatchEvent: event => events.push(event.detail) };
  for (const [status, code] of [[401, 'AUTH_INVALID_CREDENTIALS'], [403, 'GUEST_ORDER_NOT_ALLOWED'], [503, 'STORE_PAUSED']]) {
    global.fetch = async () => json({ success: false, error: { code, message: 'Expected', details: [{ field: 'email', issue: 'invalid' }] } }, status);
    await assert.rejects(client.get('/me'), error => error instanceof client.AppError && error.status === status && error.code === code && error.details[0].field === 'email');
  }
  assert.equal(events.length, 3);
});
test('network failures, non-JSON responses and rate limiting are actionable; abort stays an abort', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  global.fetch = async () => { throw new TypeError('offline'); }; await assert.rejects(client.get('/me'), { code: 'NETWORK_ERROR' });
  global.fetch = async () => new Response('<html>error</html>', { status: 502 }); await assert.rejects(client.get('/me'), { code: 'INVALID_RESPONSE', status: 502 });
  global.fetch = async () => json({ success: false, error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Wait' } }, 429, { 'Retry-After': '17' }); await assert.rejects(client.get('/me'), { retryAfter: 17 });
  global.fetch = async () => { throw new DOMException('aborted', 'AbortError'); }; await assert.rejects(client.get('/me'), { name: 'AbortError' });
});
test('guest credentials stay in headers and raw Excel does not become JSON', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1'; const calls = [];
  global.fetch = async (url, init) => { calls.push({ url, init }); return json({ success: true, data: null }); };
  const { supportApi } = load('src/lib/api/support.api.ts'); const { ordersApi } = load('src/lib/api/orders.api.ts'); const { adminApi } = load('src/lib/api/admin.api.ts');
  await supportApi.sendLive({ body: 'Hello' }, 'guest-chat'); await ordersApi.detail('WW/123', 'order-token');
  const file = new Blob(['sku,stockQuantity\nA,1'], { type: 'text/csv' }); await adminApi.importInventory(file, true);
  assert.equal(calls[0].init.headers.get('x-guest-chat-token'), 'guest-chat'); assert.equal(JSON.parse(calls[0].init.body).body, 'Hello');
  assert.equal(calls[1].init.headers.get('x-guest-order-token'), 'order-token'); assert.match(calls[1].url, /WW%2F123$/);
  assert.equal(calls[2].init.body, file); assert.equal(calls[2].init.headers.get('Content-Type'), 'text/csv'); assert.match(calls[2].url, /dryRun=true/);
});
test('binary export and signed upload preserve provider fields without leaking shop credentials', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  global.fetch = async () => new Response('csv-data'); const blob = await client.api('/admin/inventory/export-excel', { binary: true }); assert.equal(await blob.text(), 'csv-data');
  let request; global.fetch = async (url, init) => { request = { url, init }; return json({ secure_url: 'https://res.cloudinary.com/demo/image/upload/a.png' }); };
  const signature = { uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload', apiKey: 'public-key', signature: 'signature', params: { overwrite: false, public_id: 'uuid', folder: 'whispering/tickets/123', timestamp: 1, allowed_formats: 'png' } };
  await client.uploadSignedMedia(signature, new File(['image'], 'a.png', { type: 'image/png' }));
  assert.equal(request.init.credentials, 'omit'); assert.equal(request.init.body.get('overwrite'), 'false'); assert.equal(request.init.body.get('folder'), 'whispering/tickets/123'); assert.equal(request.init.headers, undefined);
  await assert.rejects(client.uploadSignedMedia({ ...signature, uploadUrl: 'https://attacker.test/upload' }, new File(['x'], 'x.png')), { code: 'INVALID_UPLOAD_URL' });
});
test('ticket window keeps the original completion deadline through refund and fails closed on missing timestamps', () => {
  const { isTicketWindowOpen } = load('src/features/support/ticketWindow.ts'); const completedAt = '2026-12-01T00:00:00Z'; const start = Date.parse(completedAt);
  assert.equal(isTicketWindowOpen({ completedAt, status: 'COMPLETED', isTicketWindowOpen: true }, start + 23 * 3600000), true);
  assert.equal(isTicketWindowOpen({ completedAt, status: 'REFUNDED', isTicketWindowOpen: true }, start + 25 * 3600000), false);
  assert.equal(isTicketWindowOpen({ completedAt: null, status: 'COMPLETED', isTicketWindowOpen: true }, start), false);
  assert.equal(isTicketWindowOpen({ completedAt, status: 'COMPLETED', isTicketWindowOpen: false }, start), false);
});
test('locale parity, Vietnamese fallback, integer money and Vietnam timezone', () => {
  const { getDictionary, resolveLocale, localizedContent, localeCodes } = load('src/lib/i18n.ts'); const base = Object.keys(getDictionary('vi').ui).sort();
  for (const locale of ['vi', 'en']) { const dict = getDictionary(locale); assert.deepEqual(Object.keys(dict.ui).sort(), base); assert.ok(Object.values(dict.ui).every(value => value && !value.includes('??'))); }
  assert.deepEqual(localeCodes, { vi: 'VN', en: 'EN' });
  const { resolveCategoryItem, resolveCategoryMessageKey } = load('src/features/catalog/categoryNav.ts');
  assert.equal(resolveCategoryItem('oracle')?.code, 'ORACLE');
  assert.equal(resolveCategoryItem('ACCESSORY')?.slug, 'phu-kien');
  assert.equal(resolveCategoryMessageKey('phu-kien'), 'ACCESSORY');
  assert.equal(resolveCategoryMessageKey('unknown'), null);
  assert.equal(resolveLocale('ja'), 'vi'); assert.equal(localizedContent({ vi: 'Gốc' }, 'en'), 'Gốc');
  const { formatMoney, formatDate } = load('src/lib/format.ts'); assert.match(formatMoney(3000000000), /VNĐ$/); assert.throws(() => formatMoney(1.5), RangeError); assert.throws(() => formatMoney(NaN), RangeError);
  assert.match(formatDate('2026-12-01T20:00:00Z', 'en'), /2 Dec 2026/);
});
test('password byte limit and return URL reject unsafe inputs', () => {
  const { validPassword, safeNext } = load('src/features/account/useAuthForm.ts');
  assert.equal(validPassword('Password123'), true); assert.equal(validPassword('password123'), false); assert.equal(validPassword('Aa1' + '界'.repeat(24)), false);
  assert.equal(safeNext(null), '/'); assert.equal(safeNext('//evil.test'), '/'); assert.equal(safeNext('/\\evil.test'), '/'); assert.equal(safeNext('/thanh-toan?ok=1'), '/thanh-toan?ok=1');
});

test('basket merging preserves variant/combo identity, price snapshot and quantity limits', () => {
  const { mergeBasket } = load('src/features/cart/useCart.ts');
  const first = { variantId: 'same-id', quantity: 2, previousUnitPrice: 800000 };
  const result = mergeBasket([first, { comboId: 'same-id', quantity: 1 }], { variantId: 'same-id', quantity: 3 });
  assert.deepEqual(result, [{ ...first, quantity: 5 }, { comboId: 'same-id', quantity: 1 }]);
  assert.equal(first.quantity, 2);
  assert.throws(() => mergeBasket([{ variantId: 'a', quantity: 1000 }], { variantId: 'a', quantity: 1 }), { code: 'VALIDATION_ERROR' });
  assert.throws(() => mergeBasket([], { variantId: 'a', quantity: 1.5 }), { code: 'VALIDATION_ERROR' });
  assert.throws(() => mergeBasket(Array.from({ length: 100 }, (_, i) => ({ variantId: String(i), quantity: 1 })), { comboId: 'new', quantity: 1 }), { code: 'VALIDATION_ERROR' });
});
test('sensitive public submissions wait for a fresh Turnstile challenge before sending the API request', async () => {
 process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
 process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'fixture-site-key';
 const actions = [];
 global.window = { dispatchEvent(event) { if (event.type === 'ww:turnstile') { actions.push(event.detail.action); event.detail.resolve('one-use-token'); } } };
 let sent;
 global.fetch = async (_url, init) => { sent = init; return json({ success: true, data: null }); };
  try {
    await client.post('/auth/register', {});
    assert.deepEqual(actions, ['register']);
    assert.equal(sent.headers.get('x-turnstile-token'), 'one-use-token');

    const { supportApi } = load('src/lib/api/support.api.ts');
    // Resuming guest or member chat does not eagerly prompt Turnstile.
    await supportApi.session({}, 'existing-guest-token', false);
    assert.deepEqual(actions, ['register']);
    assert.equal(sent.headers.get('x-turnstile-token'), null);

    // Brand-new guest chat explicitly requests Turnstile with live_chat action.
    await supportApi.session({}, null, true);
    assert.deepEqual(actions, ['register', 'live_chat']);
    assert.equal(sent.headers.get('x-turnstile-token'), 'one-use-token');

    // Adaptive fallback still retries live-chat session once if server returns TURNSTILE_REQUIRED.
    let attempts = 0;
    global.fetch = async (_url, init) => { sent = init; return ++attempts === 1 ? json({ success: false, error: { code: 'TURNSTILE_REQUIRED' } }, 403) : json({ success: true, data: { conversationId: 'c1', guestSessionToken: 't1', status: 'OPEN' } }); };
    await supportApi.session({}, null, false);
    assert.equal(attempts, 2);
    assert.deepEqual(actions, ['register', 'live_chat', 'live_chat']);
    assert.equal(sent.headers.get('x-turnstile-token'), 'one-use-token');
  }
  finally { delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY; }
});
test('guest ticket access exchanges contact in POST body and forwards ticket tokens only via headers', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  const { supportApi } = load('src/lib/api/support.api.ts');
  const requests = [];
  global.fetch = async (url, init) => { requests.push({ url, init }); return json({ success: true, data: { guestTicketToken: 'ticket-tok-1' } }); };
  const access = await supportApi.ticketAccess('TK-123', { contact: 'guest@example.test' });
  await supportApi.ticketMessages('TK-123', { limit: 20 }, { guestTicketToken: access.data.guestTicketToken, guestOrderToken: 'order-tok-1' });
  await supportApi.sendTicket('TK-123', { body: 'Follow up' }, { guestTicketToken: access.data.guestTicketToken });
  await supportApi.sign({ mimeType: 'image/png', sizeBytes: 1024, purpose: 'ticket' }, null, { guestTicketToken: access.data.guestTicketToken });
  assert.equal(requests[0].init.method, 'POST');
  assert.match(requests[0].url, /\/support\/tickets\/TK-123\/access$/);
  assert.equal(JSON.parse(requests[0].init.body).contact, 'guest@example.test');
  assert.equal(requests[1].init.headers.get('x-guest-ticket-token'), 'ticket-tok-1');
  assert.equal(requests[1].init.headers.get('x-guest-order-token'), 'order-tok-1');
  assert.equal(new URL(requests[1].url).search, '?limit=20');
  assert.equal(requests[2].init.headers.get('x-guest-ticket-token'), 'ticket-tok-1');
  assert.equal(requests[3].init.headers.get('x-guest-ticket-token'), 'ticket-tok-1');
  assert.ok(requests.every(req => !req.url.includes('guest@example.test') && !req.url.includes('ticket-tok-1') && !req.url.includes('order-tok-1')));
});

test('pending payment storage separates active QR recovery from new checkout with items in cart', () => {
  const storage = load('src/features/checkout/pendingPaymentStorage.ts');
  const map = new Map();
  const mockStorage = {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
  };

  // Explicit resume wins even when cart has items; cart with items without explicit resume must NOT hijack checkout.
  assert.equal(storage.shouldAutoRestoreActivePayment({ explicitResumeCode: 'WW1', cartItemCount: 2, hasActivePayment: true }), 'explicit');
  assert.equal(storage.shouldAutoRestoreActivePayment({ explicitResumeCode: null, cartItemCount: 1, hasActivePayment: true }), 'none');
  assert.equal(storage.shouldAutoRestoreActivePayment({ explicitResumeCode: null, cartItemCount: 0, hasActivePayment: true }), 'active');
  assert.equal(storage.shouldAutoRestoreActivePayment({ explicitResumeCode: null, cartItemCount: 0, hasActivePayment: false }), 'none');

  // Guest pending list survives clearActivePayment (leaving QR screen) and is removed only on forgetPendingPayment.
  storage.rememberPendingPayment({ code: 'WW-1', token: 'tok-1' }, { storage: mockStorage, notify: false });
  storage.rememberPendingPayment({ code: 'WW-2', token: 'tok-2' }, { storage: mockStorage, notify: false });
  assert.equal(storage.readPayment(undefined, mockStorage)?.code, 'WW-2');
  assert.deepEqual(storage.readPendingPayments(undefined, mockStorage).map(item => item.code), ['WW-2', 'WW-1']);

  storage.clearActivePayment(mockStorage);
  assert.equal(storage.readPayment(undefined, mockStorage), null);
  assert.deepEqual(storage.readPendingPayments(undefined, mockStorage).map(item => item.code), ['WW-2', 'WW-1']);

  // One-shot resume intent is owner-scoped and consumed once.
  storage.requestResumePayment('WW-1', undefined, mockStorage);
  assert.equal(storage.consumeResumePayment('member-1', mockStorage), null);
  const consumed = storage.consumeResumePayment(undefined, mockStorage);
  assert.deepEqual(consumed, { code: 'WW-1', token: 'tok-1', owner: undefined });
  assert.equal(storage.consumeResumePayment(undefined, mockStorage), null);

  storage.forgetPendingPayment('WW-1', { storage: mockStorage, notify: false });
  assert.deepEqual(storage.readPendingPayments(undefined, mockStorage).map(item => item.code), ['WW-2']);

  // Active status check rejects paid, cancelled, or expired orders.
  const future = new Date(Date.now() + 600_000).toISOString();
  const past = new Date(Date.now() - 10_000).toISOString();
  assert.equal(storage.isPendingOrderActive({ status: 'PENDING_PAYMENT', expiresAt: future }), true);
  assert.equal(storage.isPendingOrderActive({ status: 'PENDING_PAYMENT', expiresAt: past }), false);
  assert.equal(storage.isPendingOrderActive({ status: 'PAID', expiresAt: future }), false);
  assert.equal(storage.isPendingOrderActive({ status: 'CANCELLED_BY_USER', expiresAt: future }), false);
});

test('support message parser turns inserted product snippets into clickable cards without exposing raw slugs', () => {
  const { parseSupportMessage, summarizeSupportPreview, classifySupportAttachment } = load('src/features/support/messageLinks.ts');
  const blocks = parseSupportMessage('Monsoon Tarot (1.000.000đ) — /san-pham/monsoon-tarot\nđây nè em iu');
  assert.deepEqual(blocks, [
    { type: 'product', title: 'Monsoon Tarot', price: '1.000.000đ', href: '/san-pham/monsoon-tarot' },
    { type: 'line', parts: [{ type: 'text', text: 'đây nè em iu' }] },
  ]);
  assert.equal(
    summarizeSupportPreview('Monsoon Tarot (1.000.000đ) — /san-pham/monsoon-tarot\nđây nè em iu'),
    'Monsoon Tarot · 1.000.000đ — đây nè em iu',
  );

  // Attachment classifier recognizes trusted Cloudinary images/videos and downgrades foreign hosts to plain links.
  assert.equal(classifySupportAttachment('https://res.cloudinary.com/demo/image/upload/v1/whispering/tickets/a.jpg'), 'image');
  assert.equal(classifySupportAttachment('https://res.cloudinary.com/demo/video/upload/v1/whispering/tickets/unbox.mp4'), 'video');
  assert.equal(classifySupportAttachment('https://evil.example/image/upload/x.png'), 'link');
  assert.equal(classifySupportAttachment('http://res.cloudinary.com/demo/image/upload/x.png'), 'link');

  // Inline safe paths linkify cleanly while external/unsafe URLs remain plain text.
  const inline = parseSupportMessage('Xem thử /combo/moon-combo hoặc javascript:alert(1) nhé');
  assert.deepEqual(inline, [
    {
      type: 'line',
      parts: [
        { type: 'text', text: 'Xem thử ' },
        { type: 'link', label: 'Moon Combo', href: '/combo/moon-combo' },
        { type: 'text', text: ' hoặc javascript:alert(1) nhé' },
      ],
    },
  ]);
});

test('member order status groups cover all backend statuses cleanly and filter without backend changes', async () => {
  const mod = load('src/features/account/memberOrderStatus.ts');
  const allStatuses = ['PENDING_PAYMENT', 'PENDING_RECONCILE', 'PAID', 'CONFIRMED', 'WAITING_RESTOCK', 'PACKING', 'SHIPPING', 'COMPLETED', 'CANCELLED_EXPIRED', 'CANCELLED_BY_USER', 'CANCELLED_BY_ADMIN', 'REFUNDED'];
  const grouped = mod.MEMBER_ORDER_STATUS_GROUPS.flatMap(g => g.statuses);
  assert.equal(mod.MEMBER_ORDER_STATUS_GROUPS.length, 5);
  assert.deepEqual([...grouped].sort(), [...allStatuses].sort());
  assert.equal(mod.resolveMemberStatusGroup('processing'), 'processing');
  assert.equal(mod.resolveMemberStatusGroup('WAITING_RESTOCK'), 'processing');
  assert.equal(mod.resolveMemberStatusGroup('PENDING_RECONCILE'), 'pending');
  assert.equal(mod.resolveMemberStatusGroup('REFUNDED'), 'cancelled');
  assert.equal(mod.resolveMemberStatusGroup('invalid'), undefined);
  assert.equal(mod.memberOrderStatusLabelKey('PACKING'), 'memberStatusProcessing');
  assert.equal(mod.memberOrderStatusLabelKey('CANCELLED_BY_ADMIN'), 'memberStatusCancelledShort');
  assert.equal(mod.memberOrderStatusLabelKey('REFUNDED'), 'REFUNDED');
  assert.equal(mod.memberOrderStatusDetailKey('PACKING'), 'PACKING');
  assert.equal(mod.memberOrderStatusDetailKey('WAITING_RESTOCK'), 'WAITING_RESTOCK');
  assert.equal(mod.memberOrderStatusDetailKey('PENDING_RECONCILE'), 'PENDING_RECONCILE');
  assert.equal(mod.memberOrderStatusDetailKey('CANCELLED_EXPIRED'), 'CANCELLED_EXPIRED');
  assert.equal(mod.memberOrderStatusDetailKey('PENDING_PAYMENT'), null);
  assert.equal(mod.memberOrderStatusDetailKey('SHIPPING'), null);
  assert.equal(mod.memberOrderStatusDetailKey('COMPLETED'), null);
  assert.equal(mod.memberOrderStatusDetailKey('REFUNDED'), null);
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  const urls = [];
  global.fetch = async (url) => {
    urls.push(String(url));
    return json({
      success: true,
      data: [
        { id: '1', status: 'PAID', items: [] },
        { id: '2', status: 'PACKING', items: [] },
        { id: '3', status: 'SHIPPING', items: [] },
        { id: '4', status: 'CANCELLED_EXPIRED', items: [] },
      ],
      meta: { page: 1, limit: 100, total: 4 },
    });
  };
  const processing = await mod.fetchMemberOrdersByGroup('processing', 1, 12);
  assert.deepEqual(processing.data.map(o => o.id), ['1', '2']);
  assert.equal(processing.meta.total, 2);
  assert.equal(urls.length, 1);
  assert.match(urls[0], /limit=100/);
  const shipping = await mod.fetchMemberOrdersByGroup('shipping', 1, 12);
  assert.match(urls[1], /status=SHIPPING/);
  assert.equal(shipping.data.length, 4);
});

test('store config background fetch stays quiet on 502 and recovers via transient retry', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  const apiErrors = [];
  global.window = {
    dispatchEvent(event) {
      if (event.type === 'ww:api-error') apiErrors.push(event.detail);
    },
  };
  const storeConfigMod = load('src/features/catalog/useStoreConfig.ts');
  storeConfigMod.invalidateStoreConfig();

  let attempts = 0;
  const payload = { isMaintenanceMode: false, maintenanceMessage: null, messengerPageUrl: null, banners: [], studios: [], categories: [] };
  global.fetch = async () => {
    attempts += 1;
    if (attempts === 1) return new Response('<html>502 Bad Gateway</html>', { status: 502 });
    return json({ success: true, data: payload });
  };

  const config = await storeConfigMod.fetchStoreConfig(true, [0, 0]);
  assert.equal(attempts, 2);
  assert.equal(config.isMaintenanceMode, false);
  assert.equal(apiErrors.length, 0, 'transient 502 on /store/config must never trigger global ErrorPopup');

  // Even when every retry returns 502, no global error modal event is emitted.
  storeConfigMod.invalidateStoreConfig();
  attempts = 0;
  global.fetch = async () => {
    attempts += 1;
    return new Response('<html>502 Bad Gateway</html>', { status: 502 });
  };
  await assert.rejects(storeConfigMod.fetchStoreConfig(true, [0, 0]), { status: 502 });
  assert.equal(attempts, 3);
  assert.equal(apiErrors.length, 0);
});

test('quiet background API helpers suppress global modal on 502 and ErrorPopup uses serverError title for 5xx', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  const apiErrors = [];
  global.window = {
    dispatchEvent(event) {
      if (event.type === 'ww:api-error') apiErrors.push(event.detail);
    },
  };
  const { ordersApi } = load('src/lib/api/orders.api.ts');
  const { authApi } = load('src/lib/api/auth.api.ts');
  global.fetch = async () => new Response('<html>502 Bad Gateway</html>', { status: 502 });

  await assert.rejects(ordersApi.cart({ quiet: true }), { status: 502 });
  await assert.rejects(ordersApi.detail('WW-1', 'tok-1', { quiet: true }), { status: 502 });
  await assert.rejects(authApi.orders({ status: 'PENDING_PAYMENT', limit: 100 }, { quiet: true }), { status: 502 });
  await assert.rejects(authApi.wishlist('vi', { quiet: true }), { status: 502 });
  assert.equal(apiErrors.length, 0);

  const errorPopupSource = fs.readFileSync(path.resolve(__dirname, '../src/components/ui/ErrorPopup.tsx'), 'utf8');
  assert.match(errorPopupSource, /error\.status >= 500 \|\| error\.code === 'INVALID_RESPONSE'/);
  assert.match(errorPopupSource, /isAdminRoute \? '\/admin\/dang-nhap' : '\/dang-nhap'/);
  assert.match(errorPopupSource, /\{!isAdminRoute && <Button variant="secondary" onClick=\{\(\) => \{ close\(\); window\.dispatchEvent\(new Event\('ww:open-chat'\)\); \}\}>\{t\('support'\)\}<\/Button>\}/);

  const { adminApi } = load('src/lib/api/admin.api.ts');
  const { staffApi } = load('src/lib/api/staff.api.ts');
  await assert.rejects(adminApi.orders({ q: 'WW', limit: 5 }, { quiet: true }), { status: 502 });
  await assert.rejects(adminApi.products({ q: 'tarot', limit: 5 }, { quiet: true }), { status: 502 });
  await assert.rejects(adminApi.customers.list({ q: 'a@b.c', limit: 5 }, { quiet: true }), { status: 502 });
  await assert.rejects(staffApi.orders({ q: 'WW', limit: 5 }, { quiet: true }), { status: 502 });
  await assert.rejects(staffApi.products({ q: 'tarot', limit: 5 }, { quiet: true }), { status: 502 });
  assert.equal(apiErrors.length, 0);
});

test('Modal scroll lock ref-counts nested overlays and mandatory TOTP hides close control', () => {
  const originalDocument = global.document;
  try {
    global.document = { body: { style: { overflow: 'auto' } } };
    const { acquireBodyScrollLock } = load('src/lib/modalA11y.ts');
    const releaseDrawer = acquireBodyScrollLock();
    assert.equal(global.document.body.style.overflow, 'hidden');
    const releaseErrorModal = acquireBodyScrollLock();
    assert.equal(global.document.body.style.overflow, 'hidden');
    // Closing top modal while drawer stays open must keep body scroll locked.
    releaseErrorModal();
    releaseErrorModal(); // idempotent double release
    assert.equal(global.document.body.style.overflow, 'hidden');
    releaseDrawer();
    assert.equal(global.document.body.style.overflow, 'auto');
  } finally {
    if (originalDocument === undefined) delete global.document;
    else global.document = originalDocument;
  }

  const totpSource = fs.readFileSync(path.resolve(__dirname, '../src/components/admin/TotpSecurityModal.tsx'), 'utf8');
  assert.match(totpSource, /hideClose=\{mandatory && !enabled\}/);
});
