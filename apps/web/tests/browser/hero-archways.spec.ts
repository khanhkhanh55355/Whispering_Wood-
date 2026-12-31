import { test, expect, type Page } from './security.fixture';
import { assertPolish } from './polish.assertions';

const CORS = {
  'access-control-allow-origin': 'http://127.0.0.1:3100',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type,x-guest-order-token,x-guest-chat-token',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
};

const bannerImageA = '/assets/branding/og-default.png';
const bannerImageB = '/assets/placeholders/deck-placeholder.png';
const cloudBannerUrl = 'https://res.cloudinary.com/demo/image/upload/hero-moon.webp';
const cloudCategoryUrl = 'https://res.cloudinary.com/demo/image/upload/tarot-arch.webp';

type MockBanner = {
  id: string;
  title: string;
  description: string | null;
  translations: Partial<Record<'en' | 'zh' | 'ko', { title?: string; description?: string }>> | null;
  imageUrl: string;
  mobileUrl: string | null;
  linkUrl: string | null;
  sortOrder: number;
  isActive: boolean;
};

type MockCategory = {
  id: string;
  code: 'TAROT' | 'ORACLE' | 'LENORMAND' | 'ACCESSORY' | 'OTHER';
  slug: string;
  imageUrl: string | null;
  sortOrder: number;
  productCount: number;
};

async function mockStorefront(page: Page, banners: MockBanner[], categories: MockCategory[]) {
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    if (path === '/auth/session') {
      await route.fulfill({ status: 200, headers: CORS, json: { success: true, data: null } });
      return;
    }
    if (path === '/me') {
      await route.fulfill({ status: 401, headers: CORS, json: { success: false, error: { code: 'AUTH_REQUIRED', message: 'Login' } } });
      return;
    }
    let data: unknown = [];
    let meta;
    if (path === '/store/config') {
      data = {
        isMaintenanceMode: false,
        maintenanceMessage: null,
        messengerPageUrl: 'https://m.me/test-shop',
        banners,
        categories,
      };
    } else if (path === '/products') {
      data = [];
      meta = { page: 1, limit: 3, total: 0 };
    }
    await route.fulfill({ headers: CORS, json: { success: true, data, ...(meta ? { meta } : {}) } });
  });
}

test('Storefront Hero carousel switches slides, translates with Vietnamese fallback, and renders archway photo + icon fallback across themes and viewports', async ({ page }) => {
  test.setTimeout(120000);
  const banners: MockBanner[] = [
    {
      id: 'b-hidden',
      title: 'Slide Ẩn',
      description: 'Không được hiển thị',
      translations: null,
      imageUrl: bannerImageB,
      mobileUrl: null,
      linkUrl: null,
      sortOrder: 0,
      isActive: false,
    },
    {
      id: 'b-2',
      title: 'Bộ Sưu Tập Trăng Khuyết',
      description: 'Các ấn bản Oracle giới hạn từ nhà xuất bản độc lập.',
      translations: { en: { title: 'Crescent Moon Collection', description: 'Limited Oracle editions from indie publishers.' } },
      imageUrl: bannerImageB,
      mobileUrl: null,
      linkUrl: '/combo',
      sortOrder: 2,
      isActive: true,
    },
    {
      id: 'b-1',
      title: 'Rừng Đêm Ánh Trăng',
      description: 'Khám phá những bộ bài Tarot nguyên bản dưới ánh trăng.',
      translations: { en: { title: 'Moonlit Whispering Woods', description: 'Explore authentic Tarot editions beneath moonlight.' } },
      imageUrl: bannerImageA,
      mobileUrl: null,
      linkUrl: '/san-pham',
      sortOrder: 1,
      isActive: true,
    },
  ];
  const categories: MockCategory[] = [
    { id: 'c1', code: 'TAROT', slug: 'tarot', imageUrl: bannerImageA, sortOrder: 1, productCount: 12 },
    { id: 'c2', code: 'ORACLE', slug: 'oracle', imageUrl: null, sortOrder: 2, productCount: 5 },
    { id: 'c3', code: 'LENORMAND', slug: 'lenormand', imageUrl: null, sortOrder: 3, productCount: 3 },
    { id: 'c4', code: 'OTHER', slug: 'khac', imageUrl: bannerImageB, sortOrder: 4, productCount: 8 },
  ];

  await mockStorefront(page, banners, categories);
  await page.goto('/');

  // First active slide sorted by sortOrder asc (b-1), inactive ignored, fixed 2 CTAs intact
  await expect(page.locator('.ww-hero h1')).toHaveText('Rừng Đêm Ánh Trăng');
  await expect(page.locator('.ww-hero .ww-hero-desc')).toHaveText('Khám phá những bộ bài Tarot nguyên bản dưới ánh trăng.');
  await expect(page.locator('.ww-hero .ww-actions a')).toHaveCount(2);
  await expect(page.locator('.ww-hero .ww-actions a').nth(0)).toHaveAttribute('href', '/san-pham');
  await expect(page.locator('.ww-hero .ww-actions a').nth(0)).toHaveText('Khám phá ↗');
  await expect(page.locator('.ww-hero .ww-actions a').nth(1)).toHaveAttribute('href', '/tra-cuu-don');
  await expect(page.locator('.ww-hero .ww-actions a').nth(1)).toHaveText('Tra cứu đơn');
  await expect(page.locator('.ww-hero-dot')).toHaveCount(2);
  await expect(page.locator('.ww-hero-image')).toHaveAttribute('src', bannerImageA);

  // Switch to slide 2
  await page.getByRole('button', { name: 'Slide tiếp theo', exact: true }).click();
  await expect(page.locator('.ww-hero h1')).toHaveText('Bộ Sưu Tập Trăng Khuyết');
  await expect(page.locator('.ww-hero-image')).toHaveAttribute('src', bannerImageB);

  // Switch back to slide 1 and test English translation + Korean fallback to Vietnamese
  await page.getByRole('button', { name: 'Slide 1', exact: true }).click();
  await page.locator('header select').selectOption('en');
  await expect(page.locator('.ww-hero h1')).toHaveText('Moonlit Whispering Woods');
  await expect(page.locator('.ww-hero .ww-hero-desc')).toHaveText('Explore authentic Tarot editions beneath moonlight.');
  await page.locator('header select').selectOption('ko');
  await expect(page.locator('.ww-hero h1')).toHaveText('Rừng Đêm Ánh Trăng');
  await page.locator('header select').selectOption('vi');

  // Category archways: TAROT has photo + scrim, ORACLE falls back to SVG icon
  const tarotPortal = page.locator('.ww-portal').nth(0);
  const oraclePortal = page.locator('.ww-portal').nth(1);
  await expect(tarotPortal.locator('.ww-portal-photo')).toHaveAttribute('src', bannerImageA);
  await expect(tarotPortal.locator('.ww-portal-scrim')).toHaveCount(1);
  await expect(oraclePortal.locator('.ww-portal-photo')).toHaveCount(0);
  await expect(oraclePortal.locator('.ww-portal-art')).toHaveCount(1);

  // Responsive & Dark/Light mode + Noctra Woods polish assertions
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['dark', 'light']) {
      if (await page.locator('html').getAttribute('data-theme') !== theme) {
        const menuBtn = page.locator('.ww-mobile-menu-btn');
        const needMenu = width < 900 && (await menuBtn.isVisible());
        if (needMenu) await menuBtn.click();
        await page.locator('header button[aria-pressed]').click();
        if (needMenu) await menuBtn.click();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}-${theme}`).toBe(width);
      for (const frame of await page.locator('.ww-hero-stage, .ww-portal').all()) {
        expect(await frame.evaluate((el) => getComputedStyle(el).getPropertyValue('--card-media-bg').trim().toLowerCase())).toBe('#11181f');
      }
      await assertPolish(page, width === 1280 && theme === 'dark');
    }
  }
});

test('Storefront Hero hides navigation for 1 slide and falls back to default banner image when 0 active slides', async ({ page }) => {
  await mockStorefront(
    page,
    [
      {
        id: 'only-1',
        title: 'Slide Duy Nhất',
        description: 'Mô tả duy nhất',
        translations: null,
        imageUrl: bannerImageA,
        mobileUrl: null,
        linkUrl: null,
        sortOrder: 0,
        isActive: true,
      },
    ],
    [],
  );
  await page.goto('/');
  await expect(page.locator('.ww-hero h1')).toHaveText('Slide Duy Nhất');
  await expect(page.locator('.ww-hero-controls')).toHaveCount(0);

  await page.unroute('**/api/v1/**');
  await mockStorefront(page, [], []);
  await page.reload();
  await expect(page.locator('.ww-hero-stage .ww-hero-image')).toHaveAttribute('src', '/assets/banners/hero-default.webp');
  await expect(page.locator('.ww-hero-controls')).toHaveCount(0);
});

test('Admin creates/toggles Hero slide with translations and updates/clears Category Archway image in /admin/cai-dat', async ({ page }) => {
  test.setTimeout(120000);
  // These synthetic upload URLs have no provider asset; serve the existing local fixture as CDN content.
  await page.route(url => [cloudBannerUrl, cloudCategoryUrl].includes(url.href), route => route.fulfill({ path: 'public/assets/placeholders/deck-placeholder.png', contentType: 'image/png' }));
  const calls: { path: string; method: string; body: Record<string, unknown> }[] = [];
  let banners: MockBanner[] = [];
  let categories: MockCategory[] = [
    { id: 'cat-tarot', code: 'TAROT', slug: 'tarot', imageUrl: null, sortOrder: 1, productCount: 5 },
    { id: 'cat-oracle', code: 'ORACLE', slug: 'oracle', imageUrl: null, sortOrder: 2, productCount: 2 },
    { id: 'cat-lenormand', code: 'LENORMAND', slug: 'lenormand', imageUrl: null, sortOrder: 3, productCount: 1 },
    { id: 'cat-other', code: 'OTHER', slug: 'khac', imageUrl: null, sortOrder: 4, productCount: 3 },
  ];

  await page.route('https://api.cloudinary.com/**', async (route) => {
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { secure_url: cloudCategoryUrl },
    });
  });

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    const method = req.method();
    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    let body: Record<string, unknown> = {};
    if (req.headers()['content-type']?.includes('json')) body = req.postDataJSON() ?? {};
    calls.push({ path, method, body });

    let data: unknown = [];
    let meta = { page: 1, limit: 24, total: 0 };
    if (path === '/me' || path === '/auth/session') {
      data = { id: 'admin-1', role: 'ADMIN', fullName: 'Chủ Shop', email: 'admin@example.test', preferredLocale: 'vi', mustChangePassword: false };
    } else if (path === '/admin/settings') {
      data = { id: 'default', reservationMinutes: 10, isMaintenanceMode: false, maintenanceMessage: null, holidayDates: [], shopBirthdayMonth: 12, shopBirthdayDay: 29, birthdayUserOffer: null, birthdayShopOffer: null, maxOrderDiscountPercent: null, messengerPageUrl: null, updatedAt: '2026-12-09T00:00:00Z' };
    } else if (path === '/admin/banners' && method === 'GET') {
      data = banners;
      meta.total = banners.length;
    } else if (path === '/admin/banners' && method === 'POST') {
      const created: MockBanner = {
        id: 'banner-new',
        title: String(body.title),
        description: (body.description as string | null) ?? null,
        translations: (body.translations as MockBanner['translations']) ?? null,
        imageUrl: String(body.imageUrl),
        mobileUrl: (body.mobileUrl as string | null) ?? null,
        linkUrl: (body.linkUrl as string | null) ?? null,
        sortOrder: Number(body.sortOrder ?? 0),
        isActive: body.isActive !== false,
      };
      banners = [...banners, created];
      data = created;
    } else if (path.startsWith('/admin/banners/') && method === 'PATCH') {
      const id = path.split('/').at(-1)!;
      banners = banners.map((b) => (b.id === id ? { ...b, ...body } as MockBanner : b));
      data = banners.find((b) => b.id === id);
    } else if (path === '/admin/categories' && method === 'GET') {
      data = categories;
      meta.total = categories.length;
    } else if (path.startsWith('/admin/categories/') && method === 'PATCH') {
      const id = path.split('/').at(-1)!;
      categories = categories.map((c) => (c.id === id ? { ...c, imageUrl: (body.imageUrl as string | null) ?? null } : c));
      data = categories.find((c) => c.id === id);
    } else if (path === '/admin/media/sign' && method === 'POST') {
      data = {
        uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
        resourceType: 'image',
        cloudName: 'demo',
        apiKey: 'key',
        params: { folder: body.scope === 'category' ? 'whispering/categories' : 'whispering/banners', public_id: 'uuid-1', overwrite: false, allowed_formats: 'jpg,jpeg,png,webp', timestamp: 1700000000 },
        signature: 'sig',
        expiresAt: '2026-12-10T00:00:00Z',
        declaredSizeBytes: Number(body.sizeBytes),
      };
    }
    await route.fulfill({ headers: CORS, json: { success: true, data, meta } });
  });

  await page.goto('/admin/cai-dat');
  await page.getByRole('tab', { name: 'Banner & Cổng vòm', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Banner Hero & Cổng danh mục' })).toBeVisible();

  // Create Hero slide with English translation and verify live Hero preview
  await page.getByRole('button', { name: 'Thêm slide Hero', exact: true }).click();
  await page.getByLabel('Tiêu đề slide', { exact: true }).fill('Đêm Rừng Ánh Trăng');
  await page.getByLabel('Mô tả ngắn (tùy chọn)', { exact: true }).fill('Ấn phẩm Tarot chính hãng.');
  await page.getByLabel('Đường dẫn ảnh khung tối (Cloudinary)', { exact: true }).fill(cloudBannerUrl);
  await page.getByLabel('Tiêu đề slide (English)', { exact: true }).fill('Moonlit Forest Night');
  await expect(page.locator('.erp-hero-preview h5')).toHaveText('Đêm Rừng Ánh Trăng');
  await page.locator('.erp-panel .erp-heading button', { hasText: 'English' }).click();
  await expect(page.locator('.erp-hero-preview h5')).toHaveText('Moonlit Forest Night');

  await page.getByRole('button', { name: 'Lưu slide', exact: true }).click();
  await expect.poll(() => calls.find((c) => c.path === '/admin/banners' && c.method === 'POST')?.body).toMatchObject({
    title: 'Đêm Rừng Ánh Trăng',
    description: 'Ấn phẩm Tarot chính hãng.',
    translations: { en: { title: 'Moonlit Forest Night' } },
    imageUrl: cloudBannerUrl,
    isActive: true,
  });

  // Toggle active status from list
  await page.locator('tbody button', { hasText: 'Đã tắt' }).click();
  await expect.poll(() => calls.find((c) => c.path === '/admin/banners/banner-new' && c.method === 'PATCH')?.body).toEqual({
    isActive: false,
  });

  // Upload image to TAROT archway via scoped media/sign, save, then clear back to default icon
  const tarotCard = page.locator('.erp-archway-card').first();
  await tarotCard.locator('input[type="file"]').setInputFiles({
    name: 'tarot.png',
    mimeType: 'image/png',
    buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  });
  await expect.poll(() => calls.find((c) => c.path === '/admin/media/sign')?.body).toMatchObject({
    scope: 'category',
    mimeType: 'image/png',
  });
  await expect(tarotCard.locator('input[type="url"]')).toHaveValue(cloudCategoryUrl);
  await tarotCard.getByRole('button', { name: 'Lưu ảnh', exact: true }).click();
  await expect.poll(() => calls.find((c) => c.path === '/admin/categories/cat-tarot' && c.method === 'PATCH')?.body).toEqual({
    imageUrl: cloudCategoryUrl,
  });

  await tarotCard.getByRole('button', { name: 'Xóa ảnh', exact: true }).click();
  await expect.poll(() => calls.filter((c) => c.path === '/admin/categories/cat-tarot' && c.method === 'PATCH').at(-1)?.body).toEqual({
    imageUrl: null,
  });

  // Verify responsive layout, Dark/Light mode and Noctra Woods polish rules
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['dark', 'light']) {
      if (await page.locator('html').getAttribute('data-theme') !== theme) {
        await page.locator('.erp-topbar button[aria-pressed]').click();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `admin-${width}-${theme}`).toBe(width);
      await assertPolish(page, false);
    }
  }
});
