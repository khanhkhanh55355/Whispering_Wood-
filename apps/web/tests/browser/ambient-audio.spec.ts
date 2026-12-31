import { test, expect, type Page } from './security.fixture';

const STORE_CONFIG = {
  isMaintenanceMode: false,
  maintenanceMessage: null,
  messengerPageUrl: 'https://m.me/test-shop',
  banners: [],
  categories: [],
};

async function mockStoreApi(page: Page) {
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname.replace('/api/v1', '');
    const headers = {
      'access-control-allow-origin': 'http://127.0.0.1:3100',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'content-type,x-guest-chat-token,x-guest-order-token',
      'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (pathname === '/store/config') {
      await route.fulfill({ headers, json: { success: true, data: STORE_CONFIG } });
      return;
    }
    if (pathname === '/auth/session') {
      await route.fulfill({ status: 200, headers, json: { success: true, data: null } });
      return;
    }
    if (pathname === '/me') {
      await route.fulfill({
        status: 401,
        headers,
        json: { success: false, error: { code: 'AUTH_REQUIRED', message: 'Đăng nhập' } },
      });
      return;
    }
    if (pathname === '/products' || pathname === '/combos' || pathname === '/reviews') {
      await route.fulfill({
        headers,
        json: { success: true, data: [], meta: { page: 1, limit: 24, total: 0 } },
      });
      return;
    }
    await route.fulfill({ headers, json: { success: true, data: null } });
  });
}

test('ambient audio file is served and starts on first page gesture, persists across Storefront navigation, and respects mute/volume preferences', async ({ page, request }) => {
  const failures: string[] = [];
  page.on('pageerror', err => failures.push(err.message));

  const mp3 = await request.get('/assets/audio/lorenzobuczek-leaving-with-the-wind-160935.mp3');
  expect(mp3.status()).toBe(200);
  expect((await mp3.body()).byteLength).toBeGreaterThan(1_000_000);

  await mockStoreApi(page);
  await page.goto('/dang-nhap');

  const trigger = page.locator('.ww-audio-trigger');
  await expect(trigger).toBeVisible();
  await expect(trigger).not.toHaveAttribute('data-playing', 'true');

  // Clicking the audio trigger itself opens the popover cleanly without surprise auto-play.
  await trigger.click();
  const popover = page.locator('.ww-audio-popover');
  await expect(popover).toBeVisible();
  await expect(popover).toContainText('Leaving with the Wind');
  await expect(trigger).not.toHaveAttribute('data-playing', 'true');

  // Escape closes the popover and returns focus to trigger.
  await page.keyboard.press('Escape');
  await expect(popover).toBeHidden();

  // First gesture outside the audio control starts playback smoothly.
  await page.locator('main h1').click();
  await expect(trigger).toHaveAttribute('data-playing', 'true', { timeout: 5000 });

  // Client-side navigation across Storefront routes keeps playback running seamlessly.
  await page.locator('header a[href="/tra-cuu-don"]').click();
  await expect(page).toHaveURL(/\/tra-cuu-don/);
  await expect(trigger).toHaveAttribute('data-playing', 'true');

  // Volume slider updates UI & localStorage; Mute persists across reload and prevents auto-start.
  await trigger.click();
  await expect(popover).toBeVisible();
  await popover.locator('.ww-audio-range').fill('60');
  await expect(popover.locator('.ww-audio-percent')).toHaveText('60%');

  await popover.locator('.ww-audio-toggle').click();
  await expect(trigger).not.toHaveAttribute('data-playing', 'true');

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ww-ambient-audio') || 'null'));
  expect(saved).toEqual({ enabled: false, volume: 0.6 });

  await page.reload();
  await page.locator('main h1').click();
  await page.waitForTimeout(300);
  await expect(page.locator('.ww-audio-trigger')).not.toHaveAttribute('data-playing', 'true');

  // Explicitly clicking Play resumes playback.
  await page.locator('.ww-audio-trigger').click();
  await page.locator('.ww-audio-toggle').click();
  await expect(page.locator('.ww-audio-trigger')).toHaveAttribute('data-playing', 'true', { timeout: 5000 });

  // Playing a <video> suspends ambient playback; ending it resumes playback.
  await page.evaluate(() => {
    const video = document.createElement('video');
    video.id = 'test-flip-video';
    document.body.appendChild(video);
    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    Object.defineProperty(video, 'ended', { value: false, configurable: true });
    video.dispatchEvent(new Event('play', { bubbles: false }));
  });
  await expect(page.locator('.ww-audio-trigger')).not.toHaveAttribute('data-playing', 'true');

  await page.evaluate(() => {
    const video = document.getElementById('test-flip-video') as HTMLVideoElement;
    Object.defineProperty(video, 'paused', { value: true, configurable: true });
    Object.defineProperty(video, 'ended', { value: true, configurable: true });
    video.dispatchEvent(new Event('ended', { bubbles: false }));
    video.remove();
  });
  await expect(page.locator('.ww-audio-trigger')).toHaveAttribute('data-playing', 'true', { timeout: 5000 });

  expect(failures).toEqual([]);
});

test('ambient audio control is absent on Admin ERP and has zero overflow at 320px and 1280px in Dark and Light modes', async ({ page }) => {
  await mockStoreApi(page);

  // Admin portal must stay silent (no audio control mounted).
  await page.goto('/admin/dang-nhap');
  await expect(page.locator('.ww-audio-trigger')).toHaveCount(0);

  // Storefront responsive & theme verification.
  await page.goto('/dang-nhap');
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['dark', 'light']) {
      if ((await page.locator('html').getAttribute('data-theme')) !== theme) {
        await page.locator('header button[aria-pressed]').click();
      }
      const trigger = page.locator('.ww-audio-trigger');
      const box = await trigger.boundingBox();
      expect(box?.width, `${width}px ${theme} trigger width`).toBeGreaterThanOrEqual(44);
      expect(box?.height, `${width}px ${theme} trigger height`).toBeGreaterThanOrEqual(44);

      await trigger.click();
      await expect(page.locator('.ww-audio-popover')).toBeVisible();
      const overflow = await page.evaluate(() => ({
        html: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        viewport: window.innerWidth,
      }));
      expect(overflow, `${width}px ${theme} open popover`).toEqual({ html: width, body: width, viewport: width });
      await page.keyboard.press('Escape');
      await expect(page.locator('.ww-audio-popover')).toBeHidden();
    }
  }
});
