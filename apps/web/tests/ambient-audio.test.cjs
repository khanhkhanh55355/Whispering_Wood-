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

const audio = load('src/components/store/ambientAudio.ts');

test('default track constants and asset file match Leaving with the Wind MP3', () => {
  assert.equal(audio.AMBIENT_TRACK_TITLE, 'Leaving with the Wind');
  assert.equal(audio.AMBIENT_TRACK_SRC, '/assets/audio/lorenzobuczek-leaving-with-the-wind-160935.mp3');
  assert.equal(audio.AMBIENT_STORAGE_KEY, 'ww-ambient-audio');
  assert.equal(audio.AMBIENT_DEFAULT_VOLUME, 0.25);
  assert.equal(audio.AMBIENT_FADE_IN_MS, 1500);
  assert.equal(audio.AMBIENT_FADE_OUT_MS, 400);

  const assetPath = path.resolve(__dirname, '../public', audio.AMBIENT_TRACK_SRC.replace(/^\//, ''));
  assert.equal(fs.existsSync(assetPath), true, 'Expected static ambient MP3 to exist under public/assets/audio/');
  assert.ok(fs.statSync(assetPath).size > 0);
});

test('clampVolume bounds values to [0, 1] and recovers from non-finite inputs', () => {
  assert.equal(audio.clampVolume(-0.4), 0);
  assert.equal(audio.clampVolume(0), 0);
  assert.equal(audio.clampVolume(0.37), 0.37);
  assert.equal(audio.clampVolume(1.5), 1);
  assert.equal(audio.clampVolume(Number.NaN), 0.25);
  assert.equal(audio.clampVolume(Number.POSITIVE_INFINITY), 0.25);
});

test('loadAmbientPreference and saveAmbientPreference round-trip safely and survive corrupt or throwing storage', () => {
  const store = new Map();
  const memoryStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  };

  assert.deepEqual(audio.loadAmbientPreference(memoryStorage), { enabled: true, volume: 0.25 });

  audio.saveAmbientPreference({ enabled: false, volume: 0.6 }, memoryStorage);
  assert.deepEqual(audio.loadAmbientPreference(memoryStorage), { enabled: false, volume: 0.6 });

  store.set(audio.AMBIENT_STORAGE_KEY, '{broken-json');
  assert.deepEqual(audio.loadAmbientPreference(memoryStorage), { enabled: true, volume: 0.25 });

  store.set(audio.AMBIENT_STORAGE_KEY, JSON.stringify({ enabled: 'yes', volume: 99 }));
  assert.deepEqual(audio.loadAmbientPreference(memoryStorage), { enabled: true, volume: 1 });

  const throwingStorage = {
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { throw new Error('QuotaExceededError'); },
  };
  assert.deepEqual(audio.loadAmbientPreference(throwingStorage), { enabled: true, volume: 0.25 });
  assert.doesNotThrow(() => audio.saveAmbientPreference({ enabled: true, volume: 0.4 }, throwingStorage));
});

test('computeFadeVolume interpolates smoothly between endpoints and handles zero duration', () => {
  assert.equal(audio.computeFadeVolume(0, 0.25, 0, 1500), 0);
  assert.equal(audio.computeFadeVolume(0, 0.25, 750, 1500), 0.125);
  assert.equal(audio.computeFadeVolume(0, 0.25, 1500, 1500), 0.25);
  assert.equal(audio.computeFadeVolume(0, 0.25, 3000, 1500), 0.25);
  assert.equal(audio.computeFadeVolume(0.4, 0, 200, 400), 0.2);
  assert.equal(audio.computeFadeVolume(0.4, 0, 0, 0), 0);
});

test('shouldSuspendPlayback suspends when tab is hidden or any video is active', () => {
  assert.equal(audio.shouldSuspendPlayback({ documentHidden: false, activeVideoCount: 0 }), false);
  assert.equal(audio.shouldSuspendPlayback({ documentHidden: true, activeVideoCount: 0 }), true);
  assert.equal(audio.shouldSuspendPlayback({ documentHidden: false, activeVideoCount: 1 }), true);
  assert.equal(audio.shouldSuspendPlayback({ documentHidden: true, activeVideoCount: 2 }), true);
});

test('resolvePlayVolume restores default audible volume when starting from zero', () => {
  assert.equal(audio.resolvePlayVolume(0), 0.25);
  assert.equal(audio.resolvePlayVolume(-1), 0.25);
  assert.equal(audio.resolvePlayVolume(0.15), 0.15);
  assert.equal(audio.resolvePlayVolume(0.8), 0.8);
});
