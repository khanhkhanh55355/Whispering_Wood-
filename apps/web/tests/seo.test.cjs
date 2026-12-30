const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function loadTsModule(relPath, mocks = {}) {
  const filename = path.resolve(relPath);
  const originalResolve = Module._resolveFilename;
  const cache = new Map();

  function compileFile(targetPath) {
    if (cache.has(targetPath)) return cache.get(targetPath).exports;
    const loaded = new Module(targetPath, module);
    loaded.filename = targetPath;
    loaded.paths = module.paths;
    cache.set(targetPath, loaded);
    const source = fs.readFileSync(targetPath, 'utf8');
    const output = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
    loaded._compile(output, targetPath);
    return loaded.exports;
  }

  Module._resolveFilename = function (request, parent, isMain, options) {
    if (Object.prototype.hasOwnProperty.call(mocks, request)) {
      return `__mock__:${request}`;
    }
    if (request.startsWith('@/')) {
      const candidate = path.resolve('src', request.slice(2));
      for (const ext of ['.ts', '.tsx', '.js', '.mjs']) {
        if (fs.existsSync(candidate + ext)) return candidate + ext;
      }
    }
    if (request.startsWith('.') && parent?.filename) {
      const candidate = path.resolve(path.dirname(parent.filename), request);
      for (const ext of ['.ts', '.tsx', '.js', '.mjs']) {
        if (fs.existsSync(candidate + ext)) return candidate + ext;
      }
    }
    return originalResolve.call(this, request, parent, isMain, options);
  };

  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (Object.prototype.hasOwnProperty.call(mocks, request)) {
      return mocks[request];
    }
    const resolved = Module._resolveFilename(request, parent, isMain);
    if (resolved.startsWith('__mock__:')) {
      return mocks[resolved.slice('__mock__:'.length)];
    }
    if (resolved.endsWith('.ts') || resolved.endsWith('.tsx')) {
      return compileFile(resolved);
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    return compileFile(filename);
  } finally {
    Module._resolveFilename = originalResolve;
    Module._load = originalLoad;
  }
}

test('SEO helpers resolve canonical URLs, strip markdown, and block preview workers.dev hosts when custom domain is set', () => {
  const seo = loadTsModule('src/lib/seo.ts');

  assert.equal(
    seo.resolveSiteUrl('https://whisperingwoods.vn/'),
    'https://whisperingwoods.vn',
  );
  assert.equal(
    seo.resolveSiteUrl('https://whispering-woods-web.khanhkhanh55355.workers.dev.workers.dev'),
    'https://whispering-woods-web.khanhkhanh55355.workers.dev',
  );
  assert.equal(
    seo.toAbsoluteUrl('/san-pham/rider-waite', 'https://whisperingwoods.vn'),
    'https://whisperingwoods.vn/san-pham/rider-waite',
  );
  assert.equal(
    seo.toAbsoluteUrl('https://res.cloudinary.com/demo/card.webp', 'https://whisperingwoods.vn'),
    'https://res.cloudinary.com/demo/card.webp',
  );

  // Preview workers.dev host must be noindex once a custom canonical domain is configured
  assert.equal(
    seo.isPreviewDeploymentHost(
      'whispering-woods-web.khanhkhanh55355.workers.dev',
      'https://whisperingwoods.vn',
    ),
    true,
  );
  assert.equal(
    seo.isPreviewDeploymentHost('whisperingwoods.vn', 'https://whisperingwoods.vn'),
    false,
  );
  assert.equal(
    seo.isPreviewDeploymentHost(
      'whispering-woods-web.khanhkhanh55355.workers.dev',
      'https://whispering-woods-web.khanhkhanh55355.workers.dev',
    ),
    false,
  );
  assert.equal(
    seo.isPreviewDeploymentHost('localhost:3000', 'https://whisperingwoods.vn'),
    false,
  );

  // Private paths match exact path and nested subpaths only
  assert.equal(seo.isPrivateNoIndexPath('/tai-khoan'), true);
  assert.equal(seo.isPrivateNoIndexPath('/tai-khoan/don-hang/WW-001'), true);
  assert.equal(seo.isPrivateNoIndexPath('/dang-nhap'), true);
  assert.equal(seo.isPrivateNoIndexPath('/san-pham'), false);
  assert.equal(seo.isPrivateNoIndexPath('/tai-khoan-huong-dan'), false);

  // Markdown stripping & truncation
  assert.equal(
    seo.stripMarkdown('## **Bài Tarot** [chính hãng](https://example.com) _2026_'),
    'Bài Tarot chính hãng 2026',
  );
  const truncated = seo.truncateMetaDescription('Từ khóa '.repeat(40), 80);
  assert.ok(truncated.length <= 80);
  assert.ok(truncated.endsWith('…'));
});

test('Catalog, Product, Combo, and Policy metadata builders generate dynamic titles, canonicals, OG images, and facet noindex', () => {
  const seo = loadTsModule('src/lib/seo.ts');

  const tarotCat = seo.buildCatalogMetadata({ category: 'tarot' });
  assert.equal(tarotCat.alternates.canonical, '/san-pham?category=tarot');
  assert.equal(tarotCat.robots, undefined);
  assert.match(String(tarotCat.title), /Tarot/i);

  const filteredCat = seo.buildCatalogMetadata({
    category: 'tarot',
    sort: 'price_asc',
    minPrice: '500000',
  });
  assert.equal(filteredCat.alternates.canonical, '/san-pham?category=tarot');
  assert.deepEqual(filteredCat.robots, { index: false, follow: true });

  const productMeta = seo.buildProductMetadata(
    {
      slug: 'luminous-tarot',
      title: 'Luminous Tarot',
      publisher: 'U.S. Games',
      author: 'A. Writer',
      shortSummary: 'Bộ bài **chính hãng** mạ cạnh vàng.',
      storyMarkdown: null,
      media: [
        { mediaType: 'IMAGE', role: 'COVER', url: 'https://res.cloudinary.com/demo/luminous.webp' },
      ],
    },
    'luminous-tarot',
  );
  assert.equal(productMeta.title, 'Luminous Tarot (U.S. Games)');
  assert.equal(productMeta.alternates.canonical, '/san-pham/luminous-tarot');
  assert.equal(productMeta.description, 'Bộ bài chính hãng mạ cạnh vàng.');
  assert.equal(productMeta.openGraph.images[0].url, 'https://res.cloudinary.com/demo/luminous.webp');

  const comboMeta = seo.buildComboMetadata(
    {
      slug: 'starter-bundle',
      titleVi: 'Khởi đầu RWS',
      description: 'Trọn bộ bài và khăn trải.',
      coverUrl: 'https://res.cloudinary.com/demo/combo.webp',
    },
    'starter-bundle',
  );
  assert.equal(comboMeta.title, 'Combo Khởi đầu RWS');
  assert.equal(comboMeta.alternates.canonical, '/combo/starter-bundle');
  assert.equal(comboMeta.openGraph.images[0].url, 'https://res.cloudinary.com/demo/combo.webp');

  const policyMeta = seo.buildPolicyMetadata(
    {
      slug: 'return-policy',
      title: 'Chính sách đổi trả 48h',
      bodyMarkdown: '# Đổi trả\nHỗ trợ đổi mới khi có video unbox.',
    },
    'return-policy',
  );
  assert.equal(policyMeta.title, 'Chính sách đổi trả 48h');
  assert.equal(policyMeta.alternates.canonical, '/chinh-sach/return-policy');
  assert.match(String(policyMeta.description), /Hỗ trợ đổi mới/);
});

test('Structured data builders emit absolute URLs for Organization, WebSite, BreadcrumbList, Product offers, and Combo', () => {
  const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = 'https://whisperingwoods.vn';
  try {
    const seo = loadTsModule('src/lib/seo.ts');
    const pdpStruct = loadTsModule('src/features/catalog/pdp/productStructuredData.ts', {
      '@/features/account/AppProviders': { useLocale: () => ({}) },
    });

    const org = seo.buildOrganizationJsonLd();
    assert.equal(org.url, 'https://whisperingwoods.vn');
    assert.equal(org.logo, 'https://whisperingwoods.vn/assets/branding/logo-deer-dark.webp');

    const website = seo.buildWebSiteJsonLd();
    assert.equal(website['@type'], 'WebSite');
    assert.equal(
      website.potentialAction.target.urlTemplate,
      'https://whisperingwoods.vn/san-pham?q={search_term_string}',
    );

    const product = {
      slug: 'arcana-deck',
      title: 'Arcana Deck',
      publisher: 'Lo Scarabeo',
      shortSummary: 'Chất giấy 350gsm.',
      storyMarkdown: null,
      ratingAvg: 4.9,
      ratingCount: 12,
      variants: [
        {
          sku: 'ARC-STD',
          slug: 'standard',
          effectivePrice: 650000,
          stockMode: 'IN_STOCK',
          isActive: true,
        },
        {
          sku: 'ARC-GILD',
          slug: 'gilded',
          effectivePrice: 890000,
          stockMode: 'PRE_ORDER',
          isActive: true,
        },
      ],
      media: [{ mediaType: 'IMAGE', url: 'https://res.cloudinary.com/demo/arcana.webp' }],
    };

    const { productJsonLd, breadcrumbJsonLd } = pdpStruct.buildProductStructuredData(
      product,
      product.variants[0],
      product.media,
      (k) => (k === 'home' ? 'Trang chủ' : 'Sản phẩm'),
    );

    assert.equal(productJsonLd.url, 'https://whisperingwoods.vn/san-pham/arcana-deck');
    assert.ok(Array.isArray(productJsonLd.offers));
    assert.equal(productJsonLd.offers.length, 2);
    assert.equal(
      productJsonLd.offers[0].url,
      'https://whisperingwoods.vn/san-pham/arcana-deck?variant=standard',
    );
    assert.equal(productJsonLd.offers[0].itemCondition, 'https://schema.org/NewCondition');
    assert.equal(productJsonLd.offers[1].availability, 'https://schema.org/PreOrder');
    assert.equal(breadcrumbJsonLd.itemListElement[0].item, 'https://whisperingwoods.vn/');
    assert.equal(breadcrumbJsonLd.itemListElement[1].item, 'https://whisperingwoods.vn/san-pham');
    assert.equal(
      breadcrumbJsonLd.itemListElement[2].item,
      'https://whisperingwoods.vn/san-pham/arcana-deck',
    );

    const { comboJsonLd, breadcrumbJsonLd: comboBreadcrumb } = seo.buildComboStructuredData(
      {
        slug: 'moon-pack',
        titleVi: 'Gói Ánh Trăng',
        description: 'Gồm bài và khăn trải.',
        comboPrice: 950000,
        coverUrl: '/assets/branding/og-default.png',
        effectiveStockMode: 'IN_STOCK',
      },
      { home: 'Trang chủ', combos: 'Combo' },
    );
    assert.equal(comboJsonLd['@type'], 'Product');
    assert.equal(comboJsonLd.url, 'https://whisperingwoods.vn/combo/moon-pack');
    assert.equal(comboJsonLd.offers.price, 950000);
    assert.equal(comboBreadcrumb.itemListElement[2].item, 'https://whisperingwoods.vn/combo/moon-pack');
  } finally {
    if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
  }
});

test('Public storefront routes export dynamic generateMetadata or canonical metadata and private routes export noindex', () => {
  const mustHaveCanonicalOrDynamic = [
    'src/app/(store)/page.tsx',
    'src/app/(store)/san-pham/page.tsx',
    'src/app/(store)/san-pham/[slug]/page.tsx',
    'src/app/(store)/combo/page.tsx',
    'src/app/(store)/combo/[slug]/page.tsx',
    'src/app/(store)/chinh-sach/[slug]/page.tsx',
  ];
  for (const rel of mustHaveCanonicalOrDynamic) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.match(src, /generateMetadata|alternates:\s*\{\s*canonical:/, `${rel} must define canonical or generateMetadata`);
  }

  const mustHaveNoIndex = [
    'src/app/(store)/dang-nhap/page.tsx',
    'src/app/(store)/dang-ky/page.tsx',
    'src/app/(store)/quen-mat-khau/page.tsx',
    'src/app/(store)/gio-hang/page.tsx',
    'src/app/(store)/thanh-toan/page.tsx',
    'src/app/(store)/tra-cuu-don/page.tsx',
    'src/app/(store)/tai-khoan/layout.tsx',
    'src/app/admin/layout.tsx',
    'src/app/forbidden/page.tsx',
    'src/app/maintenance/page.tsx',
  ];
  for (const rel of mustHaveNoIndex) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.match(src, /buildNoIndexMetadata/, `${rel} must mark page as noindex`);
  }

  // Server page for /san-pham must import shared query constants from a non-client module (not CatalogListPage).
  const catalogPageSrc = fs.readFileSync(path.resolve('src/app/(store)/san-pham/page.tsx'), 'utf8');
  assert.doesNotMatch(catalogPageSrc, /from ['"]@\/features\/catalog\/CatalogListPage['"]/);
  const catalogQuerySrc = fs.readFileSync(path.resolve('src/features/catalog/catalogQuery.ts'), 'utf8');
  assert.doesNotMatch(catalogQuerySrc, /^['"]use client['"]/m);
});
