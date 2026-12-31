const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const cache = new Map();
function load(file) {
  const full = path.resolve(__dirname, '..', file);
  if (cache.has(full)) return cache.get(full).exports;
  const mod = { exports: {} };
  cache.set(full, mod);
  const source = ts.transpileModule(fs.readFileSync(full, 'utf8'), {
    fileName: full,
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const localRequire = (name) => {
    if (name === 'next/link') return () => null;
    if (!name.startsWith('.') && !name.startsWith('@/')) return require(name);
    let target = name.startsWith('@/')
      ? path.resolve(__dirname, '../src', name.slice(2))
      : path.resolve(path.dirname(full), name);
    if (!fs.existsSync(target)) target += fs.existsSync(`${target}.ts`) ? '.ts' : '.tsx';
    if (target.endsWith('.json')) return JSON.parse(fs.readFileSync(target, 'utf8'));
    return load(path.relative(path.resolve(__dirname, '..'), target));
  };
  new Function('require', 'module', 'exports', source)(localRequire, mod, mod.exports);
  return mod.exports;
}

const hero = load('src/features/catalog/heroBanner.ts');
const newsHelpers = load('src/features/news/newsHelpers.ts');
const markdown = load('src/components/store/MarkdownContent.tsx');
const seo = load('src/lib/seo.ts');

const nativeFetch = global.fetch;
const originalUrl = process.env.NEXT_PUBLIC_API_URL;
afterEach(() => {
  global.fetch = nativeFetch;
  if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
  else process.env.NEXT_PUBLIC_API_URL = originalUrl;
});

test('activeHeroBanners and bannerScheduleState filter future and expired slides', () => {
  const now = Date.parse('2026-12-31T12:00:00.000Z');
  const slides = [
    {
      id: 'live',
      title: 'Live',
      description: null,
      translations: null,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/live.webp',
      mobileUrl: null,
      linkUrl: '/tin-tuc/sale',
      postId: 'p1',
      postSlug: 'sale',
      startsAt: '2026-12-31T00:00:00.000Z',
      endsAt: '2027-01-02T00:00:00.000Z',
      sortOrder: 1,
      isActive: true,
    },
    {
      id: 'scheduled',
      title: 'Future',
      description: null,
      translations: null,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/future.webp',
      mobileUrl: null,
      linkUrl: null,
      postId: null,
      startsAt: '2027-01-01T00:00:00.000Z',
      endsAt: null,
      sortOrder: 0,
      isActive: true,
    },
    {
      id: 'expired',
      title: 'Expired',
      description: null,
      translations: null,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/old.webp',
      mobileUrl: null,
      linkUrl: null,
      postId: null,
      startsAt: null,
      endsAt: '2026-12-31T12:00:00.000Z',
      sortOrder: 0,
      isActive: true,
    },
  ];
  assert.equal(hero.bannerScheduleState(slides[0], now), 'ACTIVE');
  assert.equal(hero.bannerScheduleState(slides[1], now), 'SCHEDULED');
  assert.equal(hero.bannerScheduleState(slides[2], now), 'EXPIRED');
  assert.deepEqual(
    hero.activeHeroBanners(slides, now).map((s) => s.id),
    ['live'],
  );
  assert.equal(hero.isNewsHeroBanner(slides[0]), true);
  assert.equal(hero.isNewsHeroBanner({ postSlug: null, linkUrl: '/tin-tuc/holiday' }), true);
  assert.equal(hero.isNewsHeroBanner({ postSlug: null, linkUrl: '/san-pham' }), false);
});

test('isSafeMarkdownImageUrl allows Cloudinary HTTPS images and blocks untrusted hosts or SVG', () => {
  assert.equal(
    markdown.isSafeMarkdownImageUrl('https://res.cloudinary.com/demo/image/upload/v1/whispering/posts/a.webp'),
    true,
  );
  assert.equal(markdown.isSafeMarkdownImageUrl('https://evil.example/a.png'), false);
  assert.equal(
    markdown.isSafeMarkdownImageUrl('https://res.cloudinary.com/demo/image/upload/a.svg'),
    false,
  );
  assert.equal(markdown.isSafeMarkdownImageUrl('javascript:alert(1)'), false);
});

test('newsHelpers parses post types and converts datetime-local safely', () => {
  assert.equal(newsHelpers.parseShopPostType('sale'), 'SALE');
  assert.equal(newsHelpers.parseShopPostType('PRE_ORDER'), 'PRE_ORDER');
  assert.equal(newsHelpers.parseShopPostType('unknown'), undefined);
  assert.equal(newsHelpers.localDateTimeInputToIso(''), null);
  const iso = newsHelpers.localDateTimeInputToIso('2026-12-31T18:30');
  assert.ok(iso && iso.endsWith('Z'));
  assert.match(newsHelpers.isoToLocalDateTimeInput(iso), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
});

test('buildPostMetadata and buildPostStructuredData build Article SEO with cover image', () => {
  const post = {
    id: 'p1',
    slug: 'sale-mua-trang',
    type: 'SALE',
    coverImageUrl: 'https://res.cloudinary.com/demo/image/upload/whispering/posts/cover.webp',
    title: 'Sale Mùa Trăng',
    excerpt: 'Ưu đãi tháng 12.',
    bodyMarkdown: 'Chi tiết chương trình.',
    contentLocale: 'vi',
    ctaLabel: null,
    ctaUrl: null,
    publishedAt: '2026-12-30T10:00:00.000Z',
    startsAt: null,
    endsAt: null,
    campaignState: null,
    voucher: null,
    createdAt: '2026-12-30T10:00:00.000Z',
    updatedAt: '2026-12-30T11:00:00.000Z',
  };
  const meta = seo.buildPostMetadata(post, post.slug);
  assert.equal(meta.alternates.canonical, '/tin-tuc/sale-mua-trang');
  assert.equal(meta.openGraph.type, 'article');
  assert.equal(meta.openGraph.images[0].url, post.coverImageUrl);
  const ld = seo.buildPostStructuredData(post, { home: 'Trang chủ', news: 'Tin tức' }, 'https://whispering.vn');
  assert.equal(ld.articleJsonLd['@type'], 'Article');
  assert.equal(ld.articleJsonLd.headline, 'Sale Mùa Trăng');
  assert.equal(ld.breadcrumbJsonLd.itemListElement.length, 3);
});

test('all 4 locale dictionaries contain matching Shop News keys', () => {
  const readUi = (loc) =>
    Object.keys(
      JSON.parse(fs.readFileSync(path.resolve(__dirname, `../messages/${loc}.json`), 'utf8')).ui,
    ).sort();
  const viKeys = readUi('vi');
  for (const loc of ['en', 'zh', 'ko']) {
    assert.deepEqual(readUi(loc), viKeys, `Locale ${loc} UI keys drifted from vi.json`);
  }
  assert.ok(viKeys.includes('newsNav'));
  assert.ok(viKeys.includes('erpSettingsTabNews'));
});

test('catalogApi and adminApi hit the Shop News endpoints cleanly', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify({ success: true, data: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const { catalogApi } = load('src/lib/api/catalog.api.ts');
  const { adminApi } = load('src/lib/api/admin.api.ts');
  await catalogApi.posts({ locale: 'en', type: 'SALE', page: 2, limit: 12 });
  await catalogApi.post('sale-mua-trang', 'vi');
  await adminApi.posts({ status: 'PUBLISHED' });
  await adminApi.createPost({
    slug: 'tin-moi',
    type: 'NEWS',
    status: 'DRAFT',
    translations: [{ locale: 'vi', title: 'Tin mới', bodyMarkdown: 'Nội dung' }],
  });
  assert.match(calls[0].url, /\/posts\?locale=en&type=SALE&page=2&limit=12$/);
  assert.match(calls[1].url, /\/posts\/sale-mua-trang\?locale=vi$/);
  assert.match(calls[2].url, /\/admin\/posts\?status=PUBLISHED$/);
  assert.equal(calls[3].method, 'POST');
  assert.equal(calls[3].body.slug, 'tin-moi');
});

test('ctaPresets parses and builds presets, single/multi product groups, combos, and external links', () => {
  const cta = load('src/features/admin/news/ctaPresets.ts');
  assert.deepEqual(cta.parseCtaDestination(null), {
    kind: 'none',
    productSlugs: [],
    comboSlug: '',
    externalUrl: '',
  });
  assert.equal(cta.parseCtaDestination('/san-pham?onSale=true').kind, 'on_sale');
  assert.deepEqual(cta.parseCtaDestination('/san-pham/rider-waite'), {
    kind: 'product_group',
    productSlugs: ['rider-waite'],
    comboSlug: '',
    externalUrl: '',
  });
  assert.deepEqual(cta.parseCtaDestination('/san-pham?slugs=deck-a,deck-b,deck-a'), {
    kind: 'product_group',
    productSlugs: ['deck-a', 'deck-b'],
    comboSlug: '',
    externalUrl: '',
  });
  assert.deepEqual(cta.parseCtaDestination('/combo/new-moon-kit'), {
    kind: 'combo_item',
    productSlugs: [],
    comboSlug: 'new-moon-kit',
    externalUrl: '',
  });
  assert.equal(cta.buildCtaUrl({ kind: 'on_sale', productSlugs: [], comboSlug: '', externalUrl: '' }), '/san-pham?onSale=true');
  assert.equal(
    cta.buildCtaUrl({ kind: 'product_group', productSlugs: ['deck-a'], comboSlug: '', externalUrl: '' }),
    '/san-pham/deck-a',
  );
  assert.equal(
    cta.buildCtaUrl({ kind: 'product_group', productSlugs: ['deck-a', 'deck-b'], comboSlug: '', externalUrl: '' }),
    '/san-pham?slugs=deck-a,deck-b',
  );
  assert.throws(() =>
    cta.buildCtaUrl({ kind: 'product_group', productSlugs: [], comboSlug: '', externalUrl: '' }),
  );
  assert.throws(() =>
    cta.buildCtaUrl({ kind: 'external', productSlugs: [], comboSlug: '', externalUrl: 'http://insecure.test' }),
  );
});
