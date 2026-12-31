import { test, expect } from './security.fixture';

test.describe('ForestBackground resilience & mobile smoothness', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('desktop checkout renders full moon & tree sprites, survives contextlost/contextrestored, and emits zero Canvas2D warnings', async ({ page }) => {
    const canvasWarnings: string[] = [];
    page.on('console', (msg) => {
      const text = msg.text();
      if (/willReadFrequently|Canvas2D/i.test(text)) canvasWarnings.push(text);
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/thanh-toan', { waitUntil: 'domcontentloaded' });

    const canvas = page.locator('.ww-forest-canvas');
    await expect(canvas).toBeVisible();

    const sampleMoonAndCanopy = async () =>
      page.evaluate(() => {
        const el = document.querySelector<HTMLCanvasElement>('.ww-forest-canvas');
        if (!el || el.width === 0 || el.height === 0) return null;
        const probe = document.createElement('canvas');
        probe.width = el.width;
        probe.height = el.height;
        const pctx = probe.getContext('2d', { willReadFrequently: true });
        if (!pctx) return null;
        pctx.drawImage(el, 0, 0);
        const moonX = Math.round(el.width * 0.8);
        const moonY = Math.round(el.height * 0.165);
        const moonPx = pctx.getImageData(moonX, moonY, 1, 1).data;
        const moonLuma = (moonPx[0] + moonPx[1] + moonPx[2]) / 3;
        // Count non-transparent pixels across left foreground tree zone (x: 0..16%, y: 40..90%)
        const treeData = pctx.getImageData(0, Math.round(el.height * 0.4), Math.round(el.width * 0.16), Math.round(el.height * 0.5)).data;
        let opaqueTreePx = 0;
        for (let i = 3; i < treeData.length; i += 16) {
          if (treeData[i] > 100) opaqueTreePx += 1;
        }
        return { width: el.width, height: el.height, moonAlpha: moonPx[3], moonLuma, opaqueTreePx };
      });

    await expect
      .poll(async () => {
        const sample = await sampleMoonAndCanopy();
        return sample ? sample.moonAlpha > 200 && sample.moonLuma > 130 && sample.opaqueTreePx > 100 : false;
      }, { timeout: 10000 })
      .toBe(true);

    // Static sleep backdrop must be pre-captured and decoded behind the live canvas
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const img = document.querySelector<HTMLImageElement>('.ww-forest-backdrop');
            return Boolean(img && img.dataset.ready === 'true' && img.naturalWidth > 0 && /^(blob:|data:)/.test(img.src));
          }),
        { timeout: 10000 },
      )
      .toBe(true);

    // Simulate GPU context loss: stage must smoothly switch to the crisp static forest backdrop (no flat solid background)
    await page.evaluate(() => {
      const el = document.querySelector<HTMLCanvasElement>('.ww-forest-canvas');
      if (!el) return;
      el.dispatchEvent(new Event('contextlost', { cancelable: true }));
      const ctx = el.getContext('2d');
      ctx?.clearRect(0, 0, el.width, el.height);
    });
    await expect(page.locator('.ww-forest-stage')).toHaveAttribute('data-forest-mode', 'sleep');

    // Simulate context restore: live canvas rebakes and seamlessly takes back over
    await page.evaluate(() => {
      const el = document.querySelector<HTMLCanvasElement>('.ww-forest-canvas');
      el?.dispatchEvent(new Event('contextrestored'));
    });
    await expect(page.locator('.ww-forest-stage')).toHaveAttribute('data-forest-mode', 'live');

    await expect
      .poll(async () => {
        const sample = await sampleMoonAndCanopy();
        return sample ? sample.moonAlpha > 200 && sample.moonLuma > 130 && sample.opaqueTreePx > 100 : false;
      }, { timeout: 5000 })
      .toBe(true);

    expect(canvasWarnings).toEqual([]);
  });

  test('mobile storefront keeps animating continuously during scroll without freezing or clearing canvas', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'no-preference',
    });
    const page = await context.newPage();

    await page.addInitScript(() => {
      const origClear = CanvasRenderingContext2D.prototype.clearRect;
      (window as unknown as Record<string, number>).__wwForestFrames = 0;
      CanvasRenderingContext2D.prototype.clearRect = function (x: number, y: number, w: number, h: number) {
        if (this.canvas && this.canvas.classList && this.canvas.classList.contains('ww-forest-canvas')) {
          (window as unknown as Record<string, number>).__wwForestFrames += 1;
        }
        return origClear.call(this, x, y, w, h);
      };
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.ww-forest-canvas')).toBeVisible();

    await expect
      .poll(() => page.evaluate(() => (window as unknown as Record<string, number>).__wwForestFrames), { timeout: 10000 })
      .toBeGreaterThan(2);

    const beforeScroll = await page.evaluate(() => (window as unknown as Record<string, number>).__wwForestFrames);

    // Scroll continuously in small steps across ~400ms
    for (let y = 120; y <= 960; y += 120) {
      await page.evaluate((pos) => window.scrollTo(0, pos), y);
      await page.waitForTimeout(55);
    }

    const afterScroll = await page.evaluate(() => (window as unknown as Record<string, number>).__wwForestFrames);
    expect(afterScroll - beforeScroll).toBeGreaterThanOrEqual(4);

    await context.close();
  });
});
