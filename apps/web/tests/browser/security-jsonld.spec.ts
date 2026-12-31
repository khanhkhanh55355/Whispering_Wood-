import { expect, test } from './security.fixture';
import type { ProductDetail, CatalogVariant } from '../../src/types/catalog.types';
test('product structured data cannot break out of its JSON script', async ({ page }) => {
  const id = '11111111-1111-4111-8111-111111111111';
  const variant: CatalogVariant = { id: id.replace(/1$/, '2'), productId: id, slug: 'standard', nameVi: 'Fixture', nameEn: null, sku: 'TEST', price: 10000, effectivePrice: 10000, stockMode: 'IN_STOCK', stockQuantity: 1, isOnSale: false, salePrice: null, saleStartAt: null, saleEndAt: null, lowStockThreshold: 1, allowOrder: false, isPreOrder: false, etaText: null, etaDate: null, isLimited: false, cardCount: 78, cardSizeMm: null, paperGsm: null, cardFinish: null, edgeFinish: null, boxType: null, guidebookType: 'NONE', guidebookLang: null, warehouseCode: 'MAIN', isActive: true, sortOrder: 0 };
  const product: ProductDetail = {
    studioId: null, studio: null, isCollectorHighlight: false, collectorBadge: null, collectorSortOrder: 0, reviewsMeta: {page: 1, limit: 20, total: 0}, id, categoryId: id, slug: 'security-jsonld', title: '</script><script id="unsafe-jsonld">window.__injected=1</script>', titleVi: 'Fixture', titleEn: 'Fixture', originCountry: 'VN', isOwnBrand: true, tarotSystem: 'RWS', skillLevel: 'BEGINNER', publisher: null, author: null, illustrator: null, freeGuidebookUrl: null, isPublished: true, soldCount: 0, ratingAvg: 0, ratingCount: 0, productKind: 'PHYSICAL', createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', category: { id, code: 'TAROT', slug: 'tarot', imageUrl: null, sortOrder: 0 }, translations: [], variants: [variant], media: [], tags: [], reviews: [], shortSummary: 'Security fixture', storyMarkdown: '<img src=x onerror=alert(1)>', contentLocale: 'vi' };
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    const headers = { 'access-control-allow-origin': 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type' };
    if (url.pathname.endsWith('/auth/session')) return route.fulfill({ status: 200, headers, json: { success: true, data: null } });
    if (url.pathname.endsWith('/me')) return route.fulfill({ status: 401, headers, json: { success: false, error: { code: 'AUTH_INVALID_CREDENTIALS' } } });
    return route.fulfill({ headers, json: { success: true, data: url.pathname.includes('/products/security-jsonld') ? product : { categories: [], banners: [], isMaintenanceMode: false } } });
  });
  await page.goto('/san-pham/security-jsonld');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('</script>');
  await expect(page.locator('script#unsafe-jsonld')).toHaveCount(0);
  await expect(page.locator('img[onerror]')).toHaveCount(0);
});
