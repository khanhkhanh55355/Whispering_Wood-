const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');

function loadTs(relPath) {
  const mod = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(root, relPath), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'module', 'exports', source)(name => require(name), mod, mod.exports);
  return mod.exports;
}

const toast = loadTs('src/lib/toast.ts');
const media = loadTs('src/lib/media.ts');

test('emitToast safely no-ops without window and dispatches ww:toast when window exists', () => {
  const prevWindow = globalThis.window;
  const prevCustomEvent = globalThis.CustomEvent;
  try {
    delete globalThis.window;
    assert.doesNotThrow(() => toast.emitToast({ message: 'No window' }));

    const dispatched = [];
    globalThis.CustomEvent = class FakeCustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail;
      }
    };
    globalThis.window = {
      dispatchEvent(ev) {
        dispatched.push(ev);
        return true;
      },
    };
    toast.emitToast({ message: 'Saved', tone: 'gold', actionLabel: 'Cart', actionHref: '/gio-hang' });
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].type, toast.TOAST_EVENT);
    assert.deepEqual(dispatched[0].detail, {
      message: 'Saved',
      tone: 'gold',
      actionLabel: 'Cart',
      actionHref: '/gio-hang',
    });
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevCustomEvent === undefined) delete globalThis.CustomEvent;
    else globalThis.CustomEvent = prevCustomEvent;
  }
});

test('copyToClipboard rejects empty input and uses clipboard API when available', async () => {
  assert.equal(await toast.copyToClipboard(''), false);
  const written = [];
  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        clipboard: {
          async writeText(value) {
            written.push(value);
          },
        },
      },
    });
    assert.equal(await toast.copyToClipboard('WW26121101'), true);
    assert.deepEqual(written, ['WW26121101']);
  } finally {
    if (prevDesc) Object.defineProperty(globalThis, 'navigator', prevDesc);
    else delete globalThis.navigator;
  }
});

test('optimizeCloudinaryUrl injects f_auto,q_auto,c_limit,w_ only on untrasformed Cloudinary URLs', () => {
  assert.equal(
    media.optimizeCloudinaryUrl('https://res.cloudinary.com/demo/image/upload/v123/deck.png', 640),
    'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_640/v123/deck.png',
  );
  assert.equal(
    media.optimizeCloudinaryUrl('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v123/deck.png', 640),
    'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v123/deck.png',
  );
  assert.equal(
    media.optimizeCloudinaryUrl('/assets/placeholders/deck-placeholder.png', 640),
    '/assets/placeholders/deck-placeholder.png',
  );
  assert.equal(
    media.optimizeCloudinaryUrl('https://example.com/other.webp', 640),
    'https://example.com/other.webp',
  );
});

test('motion CSS sheets preserve Noctra Woods token discipline and reduced-motion guard', () => {
  const tokens = fs.readFileSync(path.join(root, 'src/styles/noctra-woods.css'), 'utf8');
  const globals = fs.readFileSync(path.join(root, 'src/app/globals.css'), 'utf8');
  const storefront = fs.readFileSync(path.join(root, 'src/styles/storefront.css'), 'utf8');
  const erp = fs.readFileSync(path.join(root, 'src/styles/erp.css'), 'utf8');
  assert.match(tokens, /--ease-editorial:/);
  assert.match(tokens, /--ease-subtle:/);
  assert.match(globals, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(globals, /::view-transition-new\(root\)/);
  assert.match(storefront, /@keyframes\s+ww-utility-marquee/);
  assert.match(storefront, /@keyframes\s+ww-drawer-in/);
  assert.match(storefront, /@keyframes\s+ww-lightbox-in/);
  assert.match(storefront, /@keyframes\s+ww-heart-pop/);
  const galleryFadeBlock = storefront.match(/@keyframes\s+ww-gallery-fade\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
  assert.ok(galleryFadeBlock, 'ww-gallery-fade keyframes should exist');
  assert.doesNotMatch(galleryFadeBlock, /transform\s*:/, 'ww-gallery-fade must not override hover/tap zoom transform');
  for (const [name, css] of [['noctra-woods.css', tokens.replace(/\/\*[\s\S]*?\*\//g, '')], ['globals.css', globals], ['storefront.css', storefront], ['erp.css', erp]]) {
    assert.doesNotMatch(css, /#(?:000000|ffffff|000\b|fff\b)/i, `${name} must not use pure black/white`);
    assert.doesNotMatch(css, /\b(?:lavender|teal)\b/i, `${name} must not introduce lavender/teal`);
    assert.doesNotMatch(css, /ww-pulse-dot/, `${name} must not use blinking pulse dots`);
    assert.doesNotMatch(css, /inset\s+-?[23]px\s+0|border-left:\s*3px/, `${name} must not use colored left accent borders`);
  }
});

test('UI refinement discipline: no decorative Sparkles, non-nesting Modal stack, straight-line square-point analytics', () => {
  const home = fs.readFileSync(path.join(root, 'src/features/catalog/HomePage.tsx'), 'utf8');
  const archway = fs.readFileSync(path.join(root, 'src/features/admin/media/uploadScopedImage.ts'), 'utf8');
  const sidebar = fs.readFileSync(path.join(root, 'src/components/admin/ErpSidebar.tsx'), 'utf8');
  const modal = fs.readFileSync(path.join(root, 'src/components/ui/Modal.tsx'), 'utf8');
  const analytics = fs.readFileSync(path.join(root, 'src/components/admin/AnalyticsCharts.tsx'), 'utf8');
  const orderTable = fs.readFileSync(path.join(root, 'src/components/admin/OrderTable.tsx'), 'utf8');

  assert.doesNotMatch(home, /\bSparkles\b/);
  assert.doesNotMatch(archway, /\bSparkles\b/);
  assert.doesNotMatch(sidebar, /erp-nav-num/);
  assert.match(modal, /openDialogStack/);
  assert.match(modal, /data-suspended|dataset\.suspended/);
  assert.match(analytics, /useSearchParams/);
  assert.match(analytics, /className="analytics-line"/);
  assert.match(analytics, /className="analytics-point"/);
  assert.match(orderTable, /data-clickable="true"/);
});
