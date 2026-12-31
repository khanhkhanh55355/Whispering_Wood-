const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');

function createForestModuleLoader() {
  const cache = new Map();
  const baseDir = path.join(root, 'src/components/store/forest');

  function loadRel(specifier, fromDir) {
    const resolvedBase = path.resolve(fromDir, specifier);
    const fullPath = resolvedBase.endsWith('.ts') ? resolvedBase : `${resolvedBase}.ts`;
    if (cache.has(fullPath)) return cache.get(fullPath).exports;

    const mod = { exports: {} };
    cache.set(fullPath, mod);
    const source = ts.transpileModule(fs.readFileSync(fullPath, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
    }).outputText;

    const localRequire = (req) => {
      if (req.startsWith('.')) return loadRel(req, path.dirname(fullPath));
      return require(req);
    };
    new Function('require', 'module', 'exports', source)(localRequire, mod, mod.exports);
    return mod.exports;
  }

  return loadRel('./engine', baseDir);
}

/**
 * Lightweight deterministic Canvas2D harness that tracks whether each offscreen
 * canvas has been painted (opaque) or evicted/wiped to transparent (alpha = 0).
 */
function createCanvasHarness({ width = 1280, height = 800, coarsePointer = false } = {}) {
  let nowMs = 1000;
  let rafSeq = 1;
  const rafQueue = new Map();
  const createdCanvases = [];
  const winListeners = new Map();
  const docListeners = new Map();

  const addListener = (map, type, fn) => {
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(fn);
  };
  const removeListener = (map, type, fn) => {
    map.get(type)?.delete(fn);
  };
  const dispatch = (map, type, event = {}) => {
    for (const fn of [...(map.get(type) ?? [])]) fn(event);
  };

  function makeGradient() {
    return { addColorStop() {} };
  }

  function makeCanvas(tag = 'offscreen') {
    let w = 0;
    let h = 0;
    let painted = false;
    let ctxLost = false;
    let probeAlphas = new Uint8Array(256);
    let drawCount = 0;
    let clearCount = 0;
    let lastTransform = null;
    let contextOptions = null;
    const listeners = new Map();

    const ctx = {
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      isContextLost: () => ctxLost,
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      scale() {},
      setTransform(...args) {
        lastTransform = args;
      },
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      bezierCurveTo() {},
      arc() {},
      ellipse() {},
      clip() {},
      fill() {
        painted = true;
      },
      stroke() {
        painted = true;
      },
      fillRect() {
        painted = true;
      },
      strokeRect() {
        painted = true;
      },
      clearRect() {
        clearCount += 1;
        probeAlphas.fill(0);
        if (tag === 'main') {
          drawCount += 1;
        }
      },
      drawImage(src, _sx, _sy, _sw, _sh, dx) {
        if (h === 1 && src && typeof src.__isOpaque === 'function') {
          const slot = typeof dx === 'number' ? dx : 0;
          if (slot >= probeAlphas.length) {
            const next = new Uint8Array(slot + 64);
            next.set(probeAlphas);
            probeAlphas = next;
          }
          probeAlphas[slot] = src.__isOpaque() ? 255 : 0;
        } else {
          painted = true;
        }
      },
      getImageData(_x, _y, gw = 1, gh = 1) {
        const len = Math.max(1, gw) * Math.max(1, gh);
        const data = new Uint8ClampedArray(len * 4);
        for (let i = 0; i < len; i++) {
          data[i * 4] = 255;
          data[i * 4 + 1] = 255;
          data[i * 4 + 2] = 255;
          data[i * 4 + 3] = probeAlphas[i] ?? 0;
        }
        return { data };
      },
      createLinearGradient: makeGradient,
      createRadialGradient: makeGradient,
    };

    const canvas = {
      tag,
      get width() {
        return w;
      },
      set width(val) {
        w = val;
        painted = false;
      },
      get height() {
        return h;
      },
      set height(val) {
        h = val;
        painted = false;
      },
      getContext(_type, opts) {
        if (opts && !contextOptions) contextOptions = opts;
        return ctx;
      },
      addEventListener(type, fn) {
        addListener(listeners, type, fn);
      },
      removeEventListener(type, fn) {
        removeListener(listeners, type, fn);
      },
      dispatchEvent(type, ev = {}) {
        dispatch(listeners, type, ev);
      },
      __isOpaque: () => !ctxLost && w > 0 && h > 0 && painted,
      __contextOptions: () => contextOptions,
      __wipeBackingStore() {
        painted = false;
      },
      __setContextLost(flag) {
        ctxLost = flag;
        if (flag) painted = false;
      },
      toDataURL() {
        return painted ? `data:image/png;base64,FOREST_${w}x${h}` : 'data:image/png;base64,BLANK';
      },
      __stats: () => ({ drawCount, clearCount, lastTransform, listenerCounts: Object.fromEntries([...listeners.entries()].map(([k, v]) => [k, v.size])) }),
    };

    if (tag === 'offscreen') createdCanvases.push(canvas);
    return canvas;
  }

  let stageWidth = width;
  let stageHeight = height;
  const stage = {
    dataset: {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: stageWidth, height: stageHeight }),
  };
  const backdrop = {
    src: '',
    dataset: {},
    removeAttribute(name) {
      if (name === 'src') this.src = '';
    },
  };
  const mainCanvas = makeCanvas('main');

  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    performance: globalThis.performance,
    getComputedStyle: globalThis.getComputedStyle,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    IntersectionObserver: globalThis.IntersectionObserver,
    ResizeObserver: globalThis.ResizeObserver,
    MutationObserver: globalThis.MutationObserver,
  };

  const docObj = {
    hidden: false,
    documentElement: {
      getAttribute: (attr) => (attr === 'data-theme' ? 'dark' : null),
    },
    createElement: (tagName) => {
      if (tagName === 'canvas') return makeCanvas('offscreen');
      throw new Error(`Unexpected element: ${tagName}`);
    },
    addEventListener: (type, fn) => addListener(docListeners, type, fn),
    removeEventListener: (type, fn) => removeListener(docListeners, type, fn),
  };

  const winObj = {
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: 1,
    matchMedia: (query) => ({
      matches: query.includes('pointer: coarse') ? coarsePointer : false,
      addEventListener() {},
      removeEventListener() {},
    }),
    addEventListener: (type, fn) => addListener(winListeners, type, fn),
    removeEventListener: (type, fn) => removeListener(winListeners, type, fn),
  };

  const raf = (cb) => {
    const id = rafSeq++;
    rafQueue.set(id, cb);
    return id;
  };
  const caf = (id) => {
    rafQueue.delete(id);
  };

  globalThis.window = winObj;
  globalThis.document = docObj;
  globalThis.performance = { now: () => nowMs };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
  globalThis.requestAnimationFrame = raf;
  globalThis.cancelAnimationFrame = caf;
  globalThis.IntersectionObserver = undefined;
  globalThis.ResizeObserver = undefined;
  globalThis.MutationObserver = undefined;

  return {
    mainCanvas,
    stage,
    backdrop,
    createdCanvases,
    winListeners,
    docListeners,
    advanceAndTick(deltaMs) {
      nowMs += deltaMs;
      const pending = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, cb] of pending) cb(nowMs);
    },
    setNow(ms) {
      nowMs = ms;
    },
    setHidden(flag) {
      docObj.hidden = flag;
      dispatch(docListeners, 'visibilitychange');
    },
    setStageSize(w, h) {
      stageWidth = w;
      stageHeight = h;
      winObj.innerWidth = w;
      winObj.innerHeight = h;
    },
    dispatchWindow(type, ev = {}) {
      dispatch(winListeners, type, ev);
    },
    hasPendingRaf: () => rafQueue.size > 0,
    cleanup() {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete globalThis[k];
        else globalThis[k] = v;
      }
    },
  };
}

test('ForestBackground.css locks fixed stage to 100lvh without dynamic dvh/bottom re-anchoring', () => {
  const css = fs.readFileSync(path.join(root, 'src/components/store/ForestBackground.css'), 'utf8');
  const fixedBlock = css.match(/\.ww-forest-stage--fixed\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
  assert.ok(fixedBlock, '.ww-forest-stage--fixed block must exist');
  assert.match(fixedBlock, /bottom:\s*auto;/);
  assert.match(fixedBlock, /height:\s*calc\(100lvh\s*\+\s*2px\);/);
  assert.doesNotMatch(fixedBlock, /100dvh/, 'fixed forest stage must not depend on dynamic 100dvh');
  assert.doesNotMatch(fixedBlock, /bottom:\s*-2px/, 'fixed forest stage must not re-anchor bottom edge during mobile scroll');
  const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(cleanCss, /#(?:000000|ffffff|000\b|fff\b)/i);
  assert.doesNotMatch(cleanCss, /\b(?:lavender|teal)\b/i);
});

test('mountForestBackground recovers all offscreen sprites on contextlost/contextrestored and releases resources on destroy', () => {
  const { mountForestBackground } = createForestModuleLoader();
  const h = createCanvasHarness({ width: 1280, height: 800, coarsePointer: false });
  try {
    const handle = mountForestBackground(h.mainCanvas, h.stage, { seed: 20261207 });
    const initialOffscreenCount = h.createdCanvases.length;
    assert.ok(initialOffscreenCount > 20, 'should pre-bake offscreen sprites on mount');
    assert.ok(h.mainCanvas.__stats().drawCount >= 1, 'should paint immediately on initial resize without blank flash');

    let prevented = false;
    h.mainCanvas.dispatchEvent('contextlost', {
      preventDefault() {
        prevented = true;
      },
    });
    assert.equal(prevented, true, 'contextlost handler must call preventDefault()');
    assert.equal(h.hasPendingRaf(), false, 'animation loop must pause while GPU context is lost');

    const countBeforeRestore = h.createdCanvases.length;
    h.mainCanvas.dispatchEvent('contextrestored');
    assert.ok(h.createdCanvases.length > countBeforeRestore, 'contextrestored must rebake all offscreen assets & sprites');
    assert.equal(h.hasPendingRaf(), true, 'animation loop must resume on contextrestored');

    // Every newly baked active offscreen sprite canvas should be opaque (not blank).
    const newestMoon = h.createdCanvases.findLast((c) => c.width === 160 && c.height === 160);
    assert.ok(newestMoon && newestMoon.__isOpaque(), 'rebaked moonSprite must be intact and opaque');

    handle.destroy();
    assert.equal(h.hasPendingRaf(), false);
    assert.equal(h.mainCanvas.__stats().listenerCounts.contextlost ?? 0, 0);
    assert.equal(h.mainCanvas.__stats().listenerCounts.contextrestored ?? 0, 0);
    assert.equal(newestMoon.width, 0, 'destroy() must release offscreen canvas GPU backing stores');
  } finally {
    h.cleanup();
  }
});

test('mountForestBackground detects silent offscreen sprite eviction (idle GPU purge) on tab wake, long frame gap, and periodic check', () => {
  const { mountForestBackground } = createForestModuleLoader();
  const h = createCanvasHarness({ width: 1280, height: 800, coarsePointer: false });
  try {
    const handle = mountForestBackground(h.mainCanvas, h.stage, { seed: 20261207 });

    // Scenario A: Silent eviction while tab is backgrounded -> visibilitychange triggers rebake
    const moon1 = h.createdCanvases.findLast((c) => c.width === 160 && c.height === 160);
    assert.ok(moon1 && moon1.__isOpaque());
    h.setHidden(true);
    moon1.__wipeBackingStore();
    const beforeWake = h.createdCanvases.length;
    h.setHidden(false);
    assert.ok(h.createdCanvases.length > beforeWake, 'visibilitychange back to visible must detect wiped sprites and rebake');

    // Scenario B: Silent eviction during sleep/long idle gap (> 2s) without visibilitychange
    const activeLargeSprites = h.createdCanvases.filter((c) => c.width > 120 && c.height > 120 && c.__isOpaque());
    assert.ok(activeLargeSprites.length > 0);
    for (const c of activeLargeSprites) c.__wipeBackingStore();
    const beforeGap = h.createdCanvases.length;
    h.advanceAndTick(3500);
    assert.ok(h.createdCanvases.length > beforeGap, 'long frame gap (>2s) must detect wiped tree/ground sprites and rebake');

    // Scenario C: Silent eviction of a single leaf stamp (58x36) while trunks remain intact -> periodic 5s batch check recovers
    const leafStamp = h.createdCanvases.findLast((c) => c.width === 58 && c.height === 36 && c.__isOpaque());
    assert.ok(leafStamp, 'must have active CPU-backed leafStamp canvas');
    assert.equal(leafStamp.__contextOptions()?.willReadFrequently, true, 'offscreen sprite canvases must be CPU-backed to resist GPU hibernation');
    leafStamp.__wipeBackingStore();
    const beforePeriodic = h.createdCanvases.length;
    for (let elapsed = 0; elapsed < 5500; elapsed += 500) {
      h.advanceAndTick(500);
    }
    assert.ok(h.createdCanvases.length > beforePeriodic, 'periodic batch integrity probe must detect a wiped leaf stamp and rebake');

    handle.destroy();
  } finally {
    h.cleanup();
  }
});

test('mobile runtime animates continuously during scroll without freezing, ignores URL-bar height jitter, and never registers scroll-pause listener', () => {
  const { mountForestBackground } = createForestModuleLoader();
  const h = createCanvasHarness({ width: 390, height: 844, coarsePointer: true });
  try {
    const handle = mountForestBackground(h.mainCanvas, h.stage, { seed: 20261207 });

    // Confirm no scroll listener exists to freeze the background on mobile
    assert.equal(h.winListeners.get('scroll')?.size ?? 0, 0, 'must not attach scroll listener that freezes canvas');

    const drawsBeforeScroll = h.mainCanvas.__stats().drawCount;
    // Simulate rapid mobile scroll bursts across 300ms (~10 frames at 30fps)
    for (let i = 0; i < 10; i++) {
      h.dispatchWindow('scroll');
      h.advanceAndTick(32);
    }
    const drawsAfterScroll = h.mainCanvas.__stats().drawCount;
    assert.ok(drawsAfterScroll - drawsBeforeScroll >= 8, `background must keep animating smoothly during mobile scroll (drew ${drawsAfterScroll - drawsBeforeScroll} frames)`);

    // Simulate mobile address bar hiding/showing (height delta < 200px, width unchanged) -> zero scene rebuild!
    const countBeforeBar = h.createdCanvases.length;
    h.setStageSize(390, 760);
    h.dispatchWindow('resize');
    assert.equal(h.createdCanvases.length, countBeforeBar, 'mobile URL-bar height jitter must not rebuild sprites');

    // Simulate real orientation change -> rebuilds AND repaints synchronously (no blank flash!)
    const drawsBeforeRotate = h.mainCanvas.__stats().drawCount;
    h.setStageSize(844, 390);
    h.dispatchWindow('resize');
    assert.ok(h.createdCanvases.length > countBeforeBar, 'orientation change must rebuild scene sprites');
    assert.ok(h.mainCanvas.__stats().drawCount > drawsBeforeRotate, 'resize must paint synchronously to avoid blank flash');

    handle.destroy();
  } finally {
    h.cleanup();
  }
});

test('static sleep backdrop captures forest snapshot, activates on sleep/contextlost without blanking, and resumes cleanly on wake', () => {
  const { mountForestBackground } = createForestModuleLoader();
  const h = createCanvasHarness({ width: 1280, height: 800, coarsePointer: false });
  try {
    const handle = mountForestBackground(h.mainCanvas, h.stage, {
      seed: 20261207,
      backdrop: h.backdrop,
      idleSleepMs: 90000,
    });

    assert.equal(h.stage.dataset.forestMode, 'live');
    assert.equal(h.backdrop.dataset.ready, 'true', 'initial mount must capture a ready static forest snapshot');
    assert.match(h.backdrop.src, /^data:image\/png;base64,FOREST_/, 'snapshot must come from a rendered forest canvas');
    const savedSnapshot = h.backdrop.src;

    // Entering background/sleep freezes rAF and displays the static forest snapshot
    h.setHidden(true);
    assert.equal(h.stage.dataset.forestMode, 'sleep', 'hidden tab must switch stage to static sleep backdrop');
    assert.equal(h.hasPendingRaf(), false, 'sleep mode must pause rAF loop');

    // Even if main canvas loses context while sleeping, the static snapshot stays intact (never overwritten with blank!)
    h.mainCanvas.__setContextLost(true);
    h.mainCanvas.dispatchEvent('contextlost', { preventDefault() {} });
    assert.equal(h.backdrop.src, savedSnapshot, 'blank/lost canvas must never overwrite the good static forest snapshot');
    assert.equal(h.stage.dataset.forestMode, 'sleep');

    // Waking while context is still lost keeps static forest visible instead of revealing a flat solid color
    h.setHidden(false);
    assert.equal(h.stage.dataset.forestMode, 'sleep', 'must stay on static forest backdrop while GPU context is lost');

    // Restoring GPU context rebakes, repaints, and smoothly returns to live animation
    h.mainCanvas.__setContextLost(false);
    h.mainCanvas.dispatchEvent('contextrestored');
    assert.equal(h.stage.dataset.forestMode, 'live', 'contextrestored must return cleanly to live animation');
    assert.equal(h.hasPendingRaf(), true);

    handle.destroy();
    assert.equal(h.backdrop.src, '', 'destroy() must clear static backdrop src');
    assert.equal(h.backdrop.dataset.ready, undefined);
  } finally {
    h.cleanup();
  }
});
