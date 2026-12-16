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
const nativeFetch = global.fetch;
const originalUrl = process.env.NEXT_PUBLIC_API_URL;
afterEach(() => {
  global.fetch = nativeFetch;
  if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
  else process.env.NEXT_PUBLIC_API_URL = originalUrl;
});

test('activeHeroBanners filters active slides and sorts by sortOrder ascending', () => {
  const result = hero.activeHeroBanners([
    { id: 'b', title: 'B', description: null, translations: null, imageUrl: 'https://res.cloudinary.com/demo/image/upload/b.webp', mobileUrl: null, linkUrl: null, sortOrder: 2, isActive: true },
    { id: 'c', title: 'Hidden', description: null, translations: null, imageUrl: 'https://res.cloudinary.com/demo/image/upload/c.webp', mobileUrl: null, linkUrl: null, sortOrder: 0, isActive: false },
    { id: 'a', title: 'A', description: null, translations: null, imageUrl: 'https://res.cloudinary.com/demo/image/upload/a.webp', mobileUrl: null, linkUrl: null, sortOrder: 1, isActive: true },
  ]);
  assert.deepEqual(result.map((b) => b.id), ['a', 'b']);
  assert.deepEqual(hero.activeHeroBanners([]), []);
  assert.deepEqual(hero.activeHeroBanners(undefined), []);
});

test('resolveBannerText uses locale translation and falls back cleanly to Vietnamese', () => {
  const banner = {
    title: 'Tiêu đề gốc',
    description: 'Mô tả gốc',
    translations: {
      en: { title: 'English Title', description: 'English Desc' },
      zh: { title: '中文标题' },
    },
  };
  assert.deepEqual(hero.resolveBannerText(banner, 'vi'), { title: 'Tiêu đề gốc', description: 'Mô tả gốc' });
  assert.deepEqual(hero.resolveBannerText(banner, 'en'), { title: 'English Title', description: 'English Desc' });
  assert.deepEqual(hero.resolveBannerText(banner, 'zh'), { title: '中文标题', description: 'Mô tả gốc' });
  assert.deepEqual(hero.resolveBannerText(banner, 'ko'), { title: 'Tiêu đề gốc', description: 'Mô tả gốc' });
});

test('normalizeBannerTranslations strips blanks and safeHeroHref blocks unsafe URLs', () => {
  assert.equal(hero.normalizeBannerTranslations({ en: { title: '   ', description: '' }, ko: {} }), null);
  assert.deepEqual(
    hero.normalizeBannerTranslations({ en: { title: '  Moon  ', description: '' }, zh: { description: '  说明  ' } }),
    { en: { title: 'Moon' }, zh: { description: '说明' } },
  );
  assert.deepEqual(hero.safeHeroHref('/san-pham?category=tarot'), { href: '/san-pham?category=tarot', external: false });
  assert.deepEqual(hero.safeHeroHref('https://whisperingwoods.vn/tarot'), { href: 'https://whisperingwoods.vn/tarot', external: true });
  assert.equal(hero.safeHeroHref('//evil.test'), null);
  assert.equal(hero.safeHeroHref('javascript:alert(1)'), null);
});

test('adminApi sends scoped media sign, banner translations and category imageUrl payloads', async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://shop.test/api/v1';
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify({ success: true, data: {} }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const { adminApi } = load('src/lib/api/admin.api.ts');
  await adminApi.signMedia({ mimeType: 'image/webp', sizeBytes: 1234, scope: 'banner' });
  await adminApi.createBanner({
    title: 'Slide 1',
    description: 'Mô tả',
    translations: { en: { title: 'Slide One' } },
    imageUrl: 'https://res.cloudinary.com/demo/image/upload/slide1.webp',
    sortOrder: 0,
    isActive: true,
  });
  await adminApi.updateCategory('cat-tarot', { imageUrl: 'https://res.cloudinary.com/demo/image/upload/tarot.webp' });
  await adminApi.updateCategory('cat-tarot', { imageUrl: null });

  assert.deepEqual(calls[0].body, { mimeType: 'image/webp', sizeBytes: 1234, scope: 'banner' });
  assert.equal(calls[1].body.description, 'Mô tả');
  assert.deepEqual(calls[1].body.translations, { en: { title: 'Slide One' } });
  assert.deepEqual(calls[2].body, { imageUrl: 'https://res.cloudinary.com/demo/image/upload/tarot.webp' });
  assert.deepEqual(calls[3].body, { imageUrl: null });
});
