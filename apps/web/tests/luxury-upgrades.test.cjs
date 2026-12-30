const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');

function loadTs(relPath) {
  const full = path.join(root, relPath);
  const mod = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(full, 'utf8'), {
    fileName: full,
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localRequire = name => {
    if (!name.startsWith('.') && !name.startsWith('@/')) return require(name);
    let target = name.startsWith('@/') ? path.resolve(root, 'src', name.slice(2)) : path.resolve(path.dirname(full), name);
    if (!fs.existsSync(target)) target += fs.existsSync(`${target}.ts`) ? '.ts' : '.tsx';
    if (target.endsWith('.json')) return JSON.parse(fs.readFileSync(target, 'utf8'));
    return loadTs(path.relative(root, target));
  };
  new Function('require', 'module', 'exports', source)(localRequire, mod, mod.exports);
  return mod.exports;
}

const helpers = loadTs('src/features/catalog/luxuryHelpers.ts');

test('resolveCoverMedia prioritizes COVER image, falls back to first IMAGE, ignores VIDEO, and defaults to placeholder', () => {
  assert.equal(helpers.resolveCoverMedia([]), '/assets/placeholders/deck-placeholder.png');
  assert.equal(
    helpers.resolveCoverMedia([
      { id: 'v1', mediaType: 'VIDEO', role: 'FLIP_VIDEO', url: 'https://cdn.test/flip.mp4' },
    ]),
    '/assets/placeholders/deck-placeholder.png',
  );
  assert.equal(
    helpers.resolveCoverMedia([
      { id: 'v1', mediaType: 'VIDEO', role: 'FLIP_VIDEO', url: 'https://cdn.test/flip.mp4' },
      { id: 'g1', mediaType: 'IMAGE', role: 'GALLERY', url: 'https://cdn.test/gallery.webp' },
    ]),
    'https://cdn.test/gallery.webp',
  );
  assert.equal(
    helpers.resolveCoverMedia([
      { id: 'g1', mediaType: 'IMAGE', role: 'GALLERY', url: 'https://cdn.test/gallery.webp' },
      { id: 'c1', mediaType: 'IMAGE', role: 'COVER', url: 'https://cdn.test/cover.webp' },
    ]),
    'https://cdn.test/cover.webp',
  );
});

test('buildMediaLookup maps variants and combos cleanly and falls back safely', () => {
  const products = [
    {
      id: 'p1',
      slug: 'luminous-tarot',
      title: 'Luminous Tarot',
      media: [{ id: 'm1', mediaType: 'IMAGE', role: 'COVER', url: 'https://cdn.test/luminous.webp' }],
      variants: [{ id: 'var-1' }, { id: 'var-2' }],
    },
  ];
  const combos = [
    {
      id: 'c1',
      slug: 'moonlit-set',
      coverUrl: 'https://cdn.test/combo.webp',
      items: [],
    },
    {
      id: 'c2',
      slug: 'no-cover-set',
      coverUrl: null,
      items: [{ variantId: 'var-1', quantity: 1 }],
    },
  ];

  const lookup = helpers.buildMediaLookup(products, combos);
  assert.deepEqual(lookup.byVariantId.get('var-1'), {
    coverUrl: 'https://cdn.test/luminous.webp',
    slug: 'luminous-tarot',
  });
  assert.deepEqual(lookup.byVariantId.get('var-2'), {
    coverUrl: 'https://cdn.test/luminous.webp',
    slug: 'luminous-tarot',
  });
  assert.deepEqual(lookup.byComboId.get('c1'), {
    coverUrl: 'https://cdn.test/combo.webp',
    slug: 'moonlit-set',
  });
  assert.deepEqual(lookup.byComboId.get('c2'), {
    coverUrl: 'https://cdn.test/luminous.webp',
    slug: 'no-cover-set',
  });
});

test('selectForestPicks prioritizes PRE_ORDER products, fills with newest available, skips duplicates/unpublished, and falls back safely', () => {
  const mk = (id, stockModes, isPublished = true) => ({
    id,
    slug: id,
    isPublished,
    variants: stockModes.map((stockMode, i) => ({ id: `${id}-v${i}`, stockMode })),
  });

  const pre1 = mk('pre-1', ['PRE_ORDER']);
  const pre2 = mk('pre-2', ['IN_STOCK', 'PRE_ORDER']);
  const oos = mk('oos-1', ['OUT_OF_STOCK']);
  const new1 = mk('new-1', ['IN_STOCK']);
  const new2 = mk('new-2', ['ORDER']);
  const draft = mk('draft-1', ['PRE_ORDER'], false);

  // 1. Pre-order items come first, then newest non-OUT_OF_STOCK fills up to limit (3)
  assert.deepEqual(
    helpers.selectForestPicks([draft, pre1], [oos, pre1, new1, new2], 3).map(p => p.id),
    ['pre-1', 'new-1', 'new-2'],
  );

  // 2. Multiple pre-order items (including from newest list) stay ahead of regular newest items
  assert.deepEqual(
    helpers.selectForestPicks([pre1], [new1, pre2, new2], 3).map(p => p.id),
    ['pre-1', 'pre-2', 'new-1'],
  );

  // 3. When no pre-order exists, picks newest available products while skipping OUT_OF_STOCK first
  assert.deepEqual(
    helpers.selectForestPicks([], [oos, new1, new2], 2).map(p => p.id),
    ['new-1', 'new-2'],
  );

  // 4. Safe fallback includes OUT_OF_STOCK only when not enough available products exist
  assert.deepEqual(
    helpers.selectForestPicks([], [oos, new1], 3).map(p => p.id),
    ['new-1', 'oos-1'],
  );
});

test('buildOwnedCollection includes only COMPLETED orders, merges duplicates, and falls back for archived items', () => {
  const lookup = helpers.buildMediaLookup(
    [
      {
        id: 'p1',
        slug: 'star-tarot',
        media: [{ id: 'm1', mediaType: 'IMAGE', role: 'COVER', url: 'https://cdn.test/star.webp' }],
        variants: [{ id: 'v1' }],
      },
    ],
    [],
  );
  const orders = [
    {
      id: 'o1',
      status: 'COMPLETED',
      completedAt: '2026-12-01T00:00:00Z',
      createdAt: '2026-11-28T00:00:00Z',
      items: [
        { id: 'i1', variantId: 'v1', comboId: null, productTitle: 'Star Tarot', variantName: 'Standard', quantity: 1 },
        { id: 'i2', variantId: 'v-archived', comboId: null, productTitle: 'Archived Deck', variantName: 'Rare', quantity: 1 },
      ],
    },
    {
      id: 'o2',
      status: 'COMPLETED',
      completedAt: '2026-12-05T00:00:00Z',
      createdAt: '2026-12-03T00:00:00Z',
      items: [
        { id: 'i3', variantId: 'v1', comboId: null, productTitle: 'Star Tarot', variantName: 'Standard', quantity: 2 },
      ],
    },
    {
      id: 'o3',
      status: 'SHIPPING',
      completedAt: null,
      createdAt: '2026-12-09T00:00:00Z',
      items: [
        { id: 'i4', variantId: 'v-pending', comboId: null, productTitle: 'Pending Deck', variantName: 'Standard', quantity: 1 },
      ],
    },
  ];

  const owned = helpers.buildOwnedCollection(orders, lookup);
  assert.equal(owned.length, 2);
  const star = owned.find(item => item.variantId === 'v1');
  const archived = owned.find(item => item.variantId === 'v-archived');
  assert.equal(star.quantity, 3);
  assert.equal(star.coverUrl, 'https://cdn.test/star.webp');
  assert.equal(star.href, '/san-pham/star-tarot');
  assert.equal(archived.coverUrl, '/assets/placeholders/deck-placeholder.png');
  assert.equal(archived.href, null);
});

test('computeTierProgress tracks lifetimePoints against the 10,000 VIP threshold accurately', () => {
  assert.deepEqual(helpers.computeTierProgress('STANDARD', 0), {
    currentTier: 'STANDARD',
    isVip: false,
    threshold: 10000,
    remainingPoints: 10000,
    progressPct: 0,
  });
  assert.deepEqual(helpers.computeTierProgress('STANDARD', 4500), {
    currentTier: 'STANDARD',
    isVip: false,
    threshold: 10000,
    remainingPoints: 5500,
    progressPct: 45,
  });
  assert.deepEqual(helpers.computeTierProgress('STANDARD', 9999), {
    currentTier: 'STANDARD',
    isVip: false,
    threshold: 10000,
    remainingPoints: 1,
    progressPct: 99,
  });
  assert.deepEqual(helpers.computeTierProgress('VIP', 10000), {
    currentTier: 'VIP',
    isVip: true,
    threshold: 10000,
    remainingPoints: 0,
    progressPct: 100,
  });
  assert.deepEqual(helpers.computeTierProgress('VIP', 25000), {
    currentTier: 'VIP',
    isVip: true,
    threshold: 10000,
    remainingPoints: 0,
    progressPct: 100,
  });
});

test('curated search topics cover 5 clean catalog/combo entry points and third chat prompt omits warranty hour window across all locales', () => {
  assert.equal(helpers.CURATED_SEARCH_TOPICS.length, 5);
  assert.ok(helpers.CURATED_SEARCH_TOPICS.some(topic => topic.href === '/combo'));

  for (const locale of ['vi', 'en', 'zh', 'ko']) {
    const dict = JSON.parse(fs.readFileSync(path.join(root, `messages/${locale}.json`), 'utf8'));
    assert.ok(dict.ui.chatPromptAdvice, `${locale} missing chatPromptAdvice`);
    assert.ok(dict.ui.chatPromptOrderEta, `${locale} missing chatPromptOrderEta`);
    assert.ok(dict.ui.chatPromptOrderCare, `${locale} missing chatPromptOrderCare`);
    assert.doesNotMatch(dict.ui.chatPromptOrderCare, /24|48/, `${locale} chatPromptOrderCare must not mention 24h/48h`);
  }
});

test('resolveProductTitle uses canonical general titles and dedupeMetaParts avoids duplicate names/credits', () => {
  const sameNames = { title: 'Tiếng Việt', titleVi: 'Monsoon Tarot', titleEn: 'Monsoon Tarot' };
  assert.equal(helpers.resolveProductTitle(sameNames, 'vi'), 'Monsoon Tarot');
  assert.equal(helpers.resolveProductTitle(sameNames, 'en'), 'Monsoon Tarot');
  assert.deepEqual(
    helpers.dedupeMetaParts(['Monsoon Tarot', 'Chun Wei Huan', 'Chun Wei Huan'], 'Monsoon Tarot'),
    ['Chun Wei Huan'],
  );

  const bilingual = { title: 'Stale', titleVi: 'Bài Mặt Trăng', titleEn: 'Moon Tarot' };
  assert.equal(helpers.resolveProductTitle(bilingual, 'vi'), 'Bài Mặt Trăng');
  assert.equal(helpers.resolveProductTitle(bilingual, 'en'), 'Moon Tarot');
  assert.deepEqual(
    helpers.dedupeMetaParts(['Moon Tarot', 'Linnea Thorne', 'Ari Vane'], 'Bài Mặt Trăng'),
    ['Moon Tarot', 'Linnea Thorne', 'Ari Vane'],
  );
});

test('reconcileRecentlyViewed prunes deleted or unpublished products and refreshes live entries', () => {
  const recentMod = loadTs('src/features/catalog/recentlyViewed.ts', specifier => {
    if (specifier === './luxuryHelpers') return helpers;
    return require(specifier);
  });
  const stored = [
    { id: 'deleted-1', slug: 'old-deck', title: 'Deleted Deck', coverUrl: '/a.png', effectivePrice: 640000, price: 640000, isOnSale: false, stockMode: 'IN_STOCK', etaText: null },
    { id: 'live-1', slug: 'monsoon-tarot', title: 'Tiếng Việt', coverUrl: '/old.png', effectivePrice: 900000, price: 900000, isOnSale: false, stockMode: 'IN_STOCK', etaText: null },
  ];
  const liveProducts = [
    {
      id: 'live-1',
      slug: 'monsoon-tarot',
      title: 'Tiếng Việt',
      titleVi: 'Monsoon Tarot',
      titleEn: 'Monsoon Tarot',
      isPublished: true,
      media: [{ mediaType: 'IMAGE', role: 'COVER', url: 'https://cdn.test/monsoon.webp' }],
      variants: [{ effectivePrice: 1000000, price: 1000000, isOnSale: false, stockMode: 'IN_STOCK', etaText: null }],
    },
  ];
  const { kept, unresolved } = recentMod.reconcileRecentlyViewed(stored, liveProducts, true, 'vi');
  assert.equal(unresolved.length, 0);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].id, 'live-1');
  assert.equal(kept[0].title, 'Monsoon Tarot');
  assert.equal(kept[0].effectivePrice, 1000000);
  assert.equal(kept[0].coverUrl, 'https://cdn.test/monsoon.webp');
});
