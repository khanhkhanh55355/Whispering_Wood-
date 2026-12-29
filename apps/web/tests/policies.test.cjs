const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const cache = new Map();

function load(file) {
  const full = path.resolve(root, file);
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
  const localRequire = name => {
    if (name === 'next/link') {
      return {
        __esModule: true,
        default: props => ({ type: 'a', props }),
      };
    }
    if (
      name === '@/components/ui/BoneSkeleton' ||
      name === '@/components/ui/SkeletonFixtures' ||
      name === '@/components/ui/Button' ||
      name === '@/features/account/AppProviders' ||
      name === '@/lib/api/catalog.api'
    ) {
      return {};
    }
    if (!name.startsWith('.') && !name.startsWith('@/')) return require(name);
    let target = name.startsWith('@/')
      ? path.resolve(root, 'src', name.slice(2))
      : path.resolve(path.dirname(full), name);
    if (!fs.existsSync(target)) target += fs.existsSync(`${target}.ts`) ? '.ts' : '.tsx';
    if (target.endsWith('.json')) return JSON.parse(fs.readFileSync(target, 'utf8'));
    return load(path.relative(root, target));
  };
  new Function('require', 'module', 'exports', source)(localRequire, mod, mod.exports);
  return mod.exports;
}

test('all 9 MOIT mandatory policy links are unique and localized across all 4 dictionaries', () => {
  const { MANDATORY_POLICY_LINKS } = load('src/features/catalog/policyLinks.ts');
  const { getDictionary } = load('src/lib/i18n.ts');

  assert.equal(MANDATORY_POLICY_LINKS.length, 9);
  const slugs = MANDATORY_POLICY_LINKS.map(item => item.slug);
  assert.equal(new Set(slugs).size, 9);
  assert.ok(slugs.includes('rights-and-obligations'));
  assert.ok(slugs.includes('terms-of-use'));
  assert.ok(slugs.includes('complaint-policy'));
  assert.ok(slugs.includes('pricing-policy'));
  assert.ok(slugs.includes('payment-policy'));
  assert.ok(slugs.includes('online-support'));

  for (const locale of ['vi', 'en', 'zh', 'ko']) {
    const ui = getDictionary(locale).ui;
    for (const item of MANDATORY_POLICY_LINKS) {
      assert.ok(
        typeof ui[item.tabLabelKey] === 'string' && ui[item.tabLabelKey].trim().length > 0,
        `Missing ${item.tabLabelKey} in ${locale}`,
      );
      assert.ok(
        typeof ui[item.footerLabelKey] === 'string' && ui[item.footerLabelKey].trim().length > 0,
        `Missing ${item.footerLabelKey} in ${locale}`,
      );
    }
  }
});

test('renderPolicyMarkdown renders markdown tables and blocks unsafe javascript links', () => {
  const { renderPolicyMarkdown } = load('src/features/catalog/PolicyContent.tsx');
  const md = [
    '| Kênh | Giờ |',
    '| --- | --- |',
    '| [Hotline](tel:0917040548) | `09:00 – 21:00` |',
    '| [Bad](javascript:alert(1)) | [Chính sách](/chinh-sach/privacy-policy) |',
  ].join('\n');

  const blocks = renderPolicyMarkdown(md);
  assert.equal(blocks.length, 1);
  const serialized = JSON.stringify(blocks);
  assert.match(serialized, /ww-policy-table/);
  assert.match(serialized, /tel:0917040548/);
  assert.match(serialized, /\/chinh-sach\/privacy-policy/);
  assert.doesNotMatch(serialized, /javascript:/i);
});

test('Article 4 legal footer keys exist in all 4 locales and seeded policies have no unresolved placeholders', () => {
  const { getDictionary } = load('src/lib/i18n.ts');
  for (const locale of ['vi', 'en', 'zh', 'ko']) {
    const ui = getDictionary(locale).ui;
    for (const key of ['footerLegalTitle', 'footerLegalOwner', 'footerLegalTax', 'footerLegalAddress', 'footerLegalHours']) {
      assert.ok(typeof ui[key] === 'string' && ui[key].trim().length > 0, `Missing ${key} in ${locale}`);
    }
    assert.match(ui.footerLegalTax, /082204009238/);
  }
  const seedPoliciesSource = fs.readFileSync(
    path.resolve(root, '../api/prisma/policies.seed.ts'),
    'utf8',
  );
  assert.doesNotMatch(seedPoliciesSource, /\[Cập nhật theo ĐKKD|\[Update per Business Registration|\[待按营业执照更新|\[사업자등록증 기준 업데이트/);
  assert.match(seedPoliciesSource, /082204009238/);
  assert.match(seedPoliciesSource, /9917 0405 48/);
  assert.match(seedPoliciesSource, /Techcombank/);
});
