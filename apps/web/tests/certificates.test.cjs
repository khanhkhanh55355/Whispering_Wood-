const { test } = require('node:test');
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

const certs = load('src/features/catalog/certificates.ts');
const watermark = load('src/features/admin/media/certificateWatermark.ts');

test('activeCertificates filters inactive records and sorts by sortOrder ascending then newest', () => {
  const rows = [
    {
      id: 'b',
      studioId: null,
      partnerName: 'B Studio',
      title: 'Cert B',
      description: null,
      translations: null,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/b.webp',
      issuedDate: null,
      sortOrder: 2,
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      studio: null,
    },
    {
      id: 'hidden',
      studioId: null,
      partnerName: 'Hidden Studio',
      title: 'Hidden',
      description: null,
      translations: null,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/h.webp',
      issuedDate: null,
      sortOrder: 0,
      isActive: false,
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
      studio: null,
    },
    {
      id: 'a-old',
      studioId: null,
      partnerName: 'A Studio',
      title: 'Cert A Old',
      description: null,
      translations: null,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/a1.webp',
      issuedDate: null,
      sortOrder: 1,
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      studio: null,
    },
    {
      id: 'a-new',
      studioId: null,
      partnerName: 'A Studio',
      title: 'Cert A New',
      description: null,
      translations: null,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/a2.webp',
      issuedDate: null,
      sortOrder: 1,
      isActive: true,
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
      studio: null,
    },
  ];
  assert.deepEqual(
    certs.activeCertificates(rows).map((item) => item.id),
    ['a-new', 'a-old', 'b'],
  );
  assert.deepEqual(certs.activeCertificates(undefined), []);
});

test('resolveCertificateText and formatCertificateDate handle all 4 locales cleanly', () => {
  const cert = {
    title: 'Chứng nhận chính thức',
    description: 'Ủy quyền phân phối tại Việt Nam',
    translations: {
      en: { title: 'Official Certificate', description: 'Authorized in Vietnam' },
      zh: { title: '官方合作证书' },
    },
  };
  assert.deepEqual(certs.resolveCertificateText(cert, 'vi'), {
    title: 'Chứng nhận chính thức',
    description: 'Ủy quyền phân phối tại Việt Nam',
  });
  assert.deepEqual(certs.resolveCertificateText(cert, 'en'), {
    title: 'Official Certificate',
    description: 'Authorized in Vietnam',
  });
  assert.deepEqual(certs.resolveCertificateText(cert, 'zh'), {
    title: '官方合作证书',
    description: 'Ủy quyền phân phối tại Việt Nam',
  });
  assert.deepEqual(certs.resolveCertificateText(cert, 'ko'), {
    title: 'Chứng nhận chính thức',
    description: 'Ủy quyền phân phối tại Việt Nam',
  });

  assert.equal(certs.extractIsoDatePart('2026-05-15T00:00:00.000Z'), '2026-05-15');
  assert.equal(certs.extractIsoDatePart(null), '');
  assert.ok(certs.formatCertificateDate('2026-05-15T00:00:00.000Z', 'vi').includes('2026'));
  assert.equal(certs.formatCertificateDate('invalid', 'en'), null);
});

test('computeWatermarkLayout scales landscape and portrait images cleanly and locks default text', () => {
  assert.equal(watermark.DEFAULT_CERTIFICATE_WATERMARK, 'WHISPERING WOODS · OFFICIAL PARTNER');

  const landscape = watermark.computeWatermarkLayout(3600, 2400);
  assert.equal(landscape.width, 1800);
  assert.equal(landscape.height, 1200);
  assert.ok(landscape.fontSize >= 16 && landscape.fontSize <= 34);

  const portrait = watermark.computeWatermarkLayout(2000, 3000);
  assert.equal(portrait.width, 1200);
  assert.equal(portrait.height, 1800);

  const small = watermark.computeWatermarkLayout(1000, 700);
  assert.equal(small.width, 1000);
  assert.equal(small.height, 700);
});

test('certificate i18n keys stay synchronized across vi, en, zh, ko', () => {
  const locales = ['vi', 'en', 'zh', 'ko'];
  const dicts = Object.fromEntries(
    locales.map((loc) => [
      loc,
      JSON.parse(fs.readFileSync(path.resolve(__dirname, `../messages/${loc}.json`), 'utf8')).ui,
    ]),
  );
  const certKeys = Object.keys(dicts.vi).filter(
    (key) => key.startsWith('certificate') || key.startsWith('erpCert'),
  );
  assert.ok(certKeys.length >= 25);
  for (const loc of locales) {
    for (const key of certKeys) {
      assert.equal(typeof dicts[loc][key], 'string', `Missing ${loc}.ui.${key}`);
      assert.ok(dicts[loc][key].trim().length > 0, `Empty ${loc}.ui.${key}`);
    }
  }
});
