import {
  drawBeams,
  drawCelestialBody,
  drawFarTrees,
  drawFernsLayer,
  drawFlowersLayer,
  drawGrassLayer,
  drawMistLayer,
  drawMushroomsLayer,
  drawSkyAndGround,
  updateAndDrawTree
} from "./foliage";
import { clamp, isDarkModeActive, readForestPalette } from "./palette";
import { buildScene, drawGroundLayer, updateStaticGradients } from "./scene-builder";
import {
  bakeAllSceneSprites,
  buildForestAssets,
  createEmptyAssets,
  releaseAssetCanvases,
  releaseCanvas,
  releaseGroundCanvases,
  releaseSceneCanvases
} from "./stamps";
import type { ForestAssets, ForestEngineHandle, ForestMountOptions, ForestPalette, ForestState } from "./types";
import { drawButterflies, drawDriftingLeaves, drawFireflies, updateAndDrawDeer } from "./wildlife";

/** Locks mobile repaints cleanly to ~30fps on 60Hz screens without beat-frequency jitter or scroll freezes. */
const MOBILE_FRAME_INTERVAL_MS = 28;
/** Frame gap threshold indicating tab suspension, display sleep, or GPU reset. */
const LONG_GAP_MS = 2000;
/** Periodic single-readback batch integrity probe interval across every baked sprite canvas. */
const INTEGRITY_CHECK_INTERVAL_MS = 5000;
/** Minimum interval between automatic probe-triggered sprite rebakes. */
const AUTO_REBAKE_COOLDOWN_MS = 2000;
/** Inactivity duration (90s) before smoothly parking on the static forest snapshot to prevent GPU sleep blanking. */
const DEFAULT_IDLE_SLEEP_MS = 90000;
/** Passive activity timestamp throttle while awake so pointer/wheel input stays near zero cost. */
const ACTIVITY_THROTTLE_MS = 500;

interface SpriteProbeEntry {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
}

/** Mounts the interactive Noctra Woods forest canvas loop onto a stage container. */
export function mountForestBackground(
  canvas: HTMLCanvasElement,
  stage: HTMLElement,
  options: ForestMountOptions = {}
): ForestEngineHandle {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return {
      setSensitivity: () => {},
      setSeed: () => {},
      refreshTheme: () => {},
      destroy: () => {}
    };
  }

  const reducedMotionQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;

  const state: ForestState = {
    width: 0,
    height: 0,
    dpr: 1,
    sensitivity: options.sensitivity ?? 1.15,
    reducedMotion: reducedMotionQuery ? reducedMotionQuery.matches : false,
    isDarkTheme: isDarkModeActive(),
    forestSeed: options.seed ?? 20261207,
    pointer: {
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      lastX: -9999,
      lastY: -9999,
      active: false
    },
    bgTrees: [],
    mainTrees: [],
    ferns: [],
    grassBlades: [],
    flowers: [],
    deerList: [],
    butterflies: [],
    mushrooms: [],
    mistBands: [],
    fireflies: [],
    driftingLeaves: [],
    stars: [],
    owlState: {
      branch: null,
      headTilt: { x: 0, v: 0 },
      lookDir: 1,
      blinkTimer: 2.8,
      blinkDur: 0
    }
  };

  const assets: ForestAssets = createEmptyAssets();
  const backdrop = options.backdrop ?? null;
  const idleSleepMs = options.idleSleepMs ?? DEFAULT_IDLE_SLEEP_MS;
  let palette: ForestPalette = readForestPalette(state.isDarkTheme);
  let isVisible = true;
  let contextLost = false;
  let isSleeping = false;
  let destroyed = false;
  let rafId: number | null = null;
  let themeRafId: number | null = null;
  let idleTimerId: ReturnType<typeof setTimeout> | null = null;
  let lastTime = performance.now();
  let lastFrameWallTime = lastTime;
  let lastDrawTime = 0;
  let simTime = 0;
  let lastIntegrityCheckAt = lastTime;
  let lastRebakeAt = -AUTO_REBAKE_COOLDOWN_MS;
  let lastActivityAt = lastTime;
  let lastActivityRecordAt = lastTime;
  let backdropReady = false;
  let backdropObjectUrl: string | null = null;
  let snapshotSeq = 0;
  let probeCanvas: HTMLCanvasElement | null = null;
  let probeCtx: CanvasRenderingContext2D | null = null;
  let probeSupported: boolean | null = null;
  let verifiedProbes: SpriteProbeEntry[] = [];

  const isMobileRuntime = () =>
    (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches) ||
    window.innerWidth < 900;

  const isMainContextLost = () =>
    contextLost || (typeof ctx.isContextLost === "function" && ctx.isContextLost());

  const getProbeCtx = (minWidth = 1): CanvasRenderingContext2D | null => {
    if (typeof document === "undefined") return null;
    if (!probeCanvas) {
      probeCanvas = document.createElement("canvas");
      probeCanvas.width = Math.max(1, minWidth);
      probeCanvas.height = 1;
      probeCtx = probeCanvas.getContext("2d", { willReadFrequently: true });
    } else if (probeCanvas.width < minWidth) {
      probeCanvas.width = minWidth;
      probeCanvas.height = 1;
    }
    return probeCtx;
  };

  const isCanvasContextValid = (source: HTMLCanvasElement | null | undefined): boolean => {
    if (!source || source.width <= 0 || source.height <= 0) return false;
    const srcCtx = source.getContext("2d");
    if (srcCtx && typeof srcCtx.isContextLost === "function" && srcCtx.isContextLost()) {
      return false;
    }
    return true;
  };

  const batchProbeOpacity = (entries: SpriteProbeEntry[]): boolean[] | null => {
    if (entries.length === 0) return [];
    const pctx = getProbeCtx(entries.length);
    if (!pctx || typeof pctx.getImageData !== "function") return null;
    try {
      pctx.clearRect(0, 0, entries.length, 1);
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (!isCanvasContextValid(entry.canvas)) continue;
        const cx = Math.max(0, Math.min(entry.canvas.width - 1, Math.floor(entry.x)));
        const cy = Math.max(0, Math.min(entry.canvas.height - 1, Math.floor(entry.y)));
        pctx.drawImage(entry.canvas, cx, cy, 1, 1, i, 0, 1, 1);
      }
      const data = pctx.getImageData(0, 0, entries.length, 1).data;
      const results: boolean[] = new Array(entries.length);
      for (let i = 0; i < entries.length; i++) {
        results[i] = (data[i * 4 + 3] ?? 0) > 0;
      }
      return results;
    } catch {
      return null;
    }
  };

  const collectCandidateProbes = (): SpriteProbeEntry[] => {
    const list: SpriteProbeEntry[] = [];
    const add = (canvas: HTMLCanvasElement | null | undefined, x: number, y: number) => {
      if (canvas && canvas.width > 0 && canvas.height > 0) {
        list.push({ canvas, x, y });
      }
    };

    add(assets.moonSprite, 80, 80);
    for (const c of assets.leafStamps) add(c, 28, 18);
    for (const c of assets.clusterStamps) add(c, 64, 64);
    for (const c of assets.farClusterStamps) add(c, 64, 64);
    add(assets.beamSprite, 80, 220);
    for (const c of assets.mistSprites) add(c, 180, 70);
    for (const fn of assets.fernStamps) add(fn.canvas, 64, 72);
    add(assets.ornamentSprites.lantern?.canvas, 32, 28);

    for (const gl of Object.values(assets.cachedGroundLayers)) {
      if (gl?.canvas) add(gl.canvas, gl.canvas.width * 0.5, gl.canvas.height - 2);
    }

    for (const bg of state.bgTrees) {
      if (bg.sprite) {
        add(bg.sprite.canvas, bg.sprite.probeX ?? bg.sprite.canvas.width * 0.5, bg.sprite.probeY ?? bg.sprite.canvas.height * 0.5);
      }
    }

    for (const tree of state.mainTrees) {
      if (tree.trunkSprite) {
        add(
          tree.trunkSprite.canvas,
          tree.trunkSprite.probeX ?? tree.trunkSprite.canvas.width * 0.5,
          tree.trunkSprite.probeY ?? tree.trunkSprite.canvas.height * 0.5
        );
      }
      for (const child of tree.root.children) {
        if (child.boughSprite) {
          add(
            child.boughSprite.canvas,
            child.boughSprite.probeX ?? child.boughSprite.canvas.width * 0.5,
            child.boughSprite.probeY ?? child.boughSprite.canvas.height * 0.5
          );
        }
      }
    }

    return list;
  };

  /** Enrolls every freshly baked sprite whose sample pixel reads opaque into the single-readback probe list. */
  const registerVerifiedProbes = () => {
    const candidates = collectCandidateProbes();
    const results = batchProbeOpacity(candidates);
    if (!results) {
      probeSupported = false;
      verifiedProbes = candidates;
      return;
    }
    const confirmed = candidates.filter((_, idx) => results[idx]);
    if (confirmed.length > 0) {
      probeSupported = true;
      verifiedProbes = confirmed;
    } else {
      // Stubbed/headless canvas without real pixel readback: fall back to context-lost checks only.
      probeSupported = false;
      verifiedProbes = candidates;
    }
  };

  const areSpritesIntact = (): boolean => {
    if (isMainContextLost()) return false;
    if (
      !isCanvasContextValid(assets.moonSprite) ||
      assets.leafStamps.length === 0 ||
      assets.clusterStamps.length === 0
    ) {
      return false;
    }

    const entries = verifiedProbes.length > 0 ? verifiedProbes : collectCandidateProbes();
    for (const entry of entries) {
      if (!isCanvasContextValid(entry.canvas)) return false;
    }

    if (probeSupported === true && entries.length > 0) {
      const results = batchProbeOpacity(entries);
      if (results && results.some((ok) => !ok)) {
        return false;
      }
    }

    return true;
  };

  const renderSingleFrame = (now: number, zeroStep = false) => {
    if (destroyed || state.width <= 0 || state.height <= 0 || isMainContextLost()) return;

    const dt = zeroStep ? 0.001 : Math.min(0.04, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    if (!zeroStep && !state.reducedMotion) {
      simTime += dt;
    }
    const time = simTime;

    if (!zeroStep) {
      state.pointer.vx *= 0.88;
      state.pointer.vy *= 0.88;
    }

    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, state.width, state.height);
    drawSkyAndGround(ctx, state, assets, palette, time);
    drawFarTrees(ctx, state, time, dt);
    drawCelestialBody(ctx, state, assets, palette, time);
    drawBeams(ctx, state, assets, time, 1);
    drawGroundLayer(ctx, state, assets, palette, "far");
    drawGrassLayer(ctx, state, palette, 0, time, dt);

    for (const t of state.mainTrees) {
      if (t.layer === "mid") updateAndDrawTree(ctx, state, assets, palette, t, time, dt);
    }

    drawBeams(ctx, state, assets, time, 2);
    drawMistLayer(ctx, state, assets, 1, time, dt);
    drawGroundLayer(ctx, state, assets, palette, "mid");
    drawGrassLayer(ctx, state, palette, 1, time, dt);
    drawFernsLayer(ctx, state, assets, 1, time, dt);
    drawMushroomsLayer(ctx, state, assets, palette, 1, time, dt);
    drawFlowersLayer(ctx, state, assets, palette, 1, time, dt);

    drawGroundLayer(ctx, state, assets, palette, "near");
    for (const d of state.deerList) {
      updateAndDrawDeer(ctx, state, assets, palette, d, time, dt);
    }

    for (const t of state.mainTrees) {
      if (t.layer === "near") updateAndDrawTree(ctx, state, assets, palette, t, time, dt);
    }

    drawMistLayer(ctx, state, assets, 2, time, dt);
    drawGrassLayer(ctx, state, palette, 2, time, dt);
    drawFernsLayer(ctx, state, assets, 2, time, dt);
    drawMushroomsLayer(ctx, state, assets, palette, 2, time, dt);
    drawFlowersLayer(ctx, state, assets, palette, 2, time, dt);
    drawButterflies(ctx, state, palette, time, dt);
    drawFireflies(ctx, state, assets, palette, time, dt);
    drawDriftingLeaves(ctx, state, palette, dt);
  };

  const setStageMode = (mode: "live" | "sleep") => {
    if (stage.dataset) {
      stage.dataset.forestMode = mode;
    }
  };

  const isMainCanvasRendered = (): boolean => {
    if (isMainContextLost() || canvas.width <= 0 || canvas.height <= 0) return false;
    if (probeSupported !== true) return true;
    const res = batchProbeOpacity([
      { canvas, x: Math.floor(canvas.width * 0.5), y: Math.max(0, canvas.height - 2) }
    ]);
    return res ? res[0] === true : true;
  };

  const revokeBackdropUrl = () => {
    if (backdropObjectUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(backdropObjectUrl);
    }
    backdropObjectUrl = null;
  };

  /**
   * Captures the currently rendered live forest frame into the static <img> backdrop
   * so idle sleep, tab hibernation, or GPU context loss never reveals a flat solid background.
   */
  const captureBackdropSnapshot = (onCaptured?: () => void) => {
    if (destroyed || !backdrop || state.width <= 0 || state.height <= 0 || !isMainCanvasRendered()) {
      onCaptured?.();
      return;
    }

    const seq = ++snapshotSeq;
    const applyUrl = (url: string, isBlob: boolean) => {
      if (destroyed || seq !== snapshotSeq) {
        if (isBlob && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
          URL.revokeObjectURL(url);
        }
        return;
      }
      const prevUrl = backdropObjectUrl;
      backdropObjectUrl = isBlob ? url : null;
      const markReady = () => {
        if (destroyed || seq !== snapshotSeq) return;
        backdropReady = true;
        if (backdrop.dataset) backdrop.dataset.ready = "true";
        if (prevUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
          URL.revokeObjectURL(prevUrl);
        }
        onCaptured?.();
      };

      backdrop.src = url;
      if (typeof backdrop.decode === "function") {
        backdrop.decode().then(markReady, markReady);
      } else {
        markReady();
      }
    };

    if (typeof canvas.toBlob === "function" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      try {
        canvas.toBlob(
          (blob) => {
            if (destroyed || seq !== snapshotSeq) return;
            if (blob) {
              applyUrl(URL.createObjectURL(blob), true);
              return;
            }
            if (typeof canvas.toDataURL === "function") {
              try {
                applyUrl(canvas.toDataURL("image/png"), false);
                return;
              } catch {
                // Ignore tainted/unavailable canvas export
              }
            }
            onCaptured?.();
          },
          "image/webp",
          0.88
        );
        return;
      } catch {
        // Fall through to toDataURL fallback
      }
    }

    if (typeof canvas.toDataURL === "function") {
      try {
        applyUrl(canvas.toDataURL("image/png"), false);
        return;
      } catch {
        // Ignore export error
      }
    }
    onCaptured?.();
  };

  const clearIdleTimer = () => {
    if (idleTimerId !== null) {
      clearTimeout(idleTimerId);
      idleTimerId = null;
    }
  };

  const rebakeAll = (now = performance.now(), repaint = true) => {
    if (destroyed || isMainContextLost()) return;
    state.isDarkTheme = isDarkModeActive();
    palette = readForestPalette(state.isDarkTheme);
    buildForestAssets(ctx, palette, state.isDarkTheme, assets);
    if (state.width > 0 && state.height > 0) {
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      updateStaticGradients(ctx, state, assets, palette);
      if (state.mainTrees.length > 0) {
        bakeAllSceneSprites(state, assets, palette);
      } else {
        buildScene(state, assets, palette);
      }
      if (repaint) {
        lastDrawTime = now;
        renderSingleFrame(now, true);
      }
    }
    registerVerifiedProbes();
    lastRebakeAt = now;
    lastIntegrityCheckAt = now;
    if (repaint && state.width > 0 && state.height > 0) {
      captureBackdropSnapshot();
    }
  };

  const verifyAndRecoverSprites = (now: number, force = false): boolean => {
    if (destroyed || state.width <= 0 || isMainContextLost()) return false;
    if (!force && now - lastIntegrityCheckAt < INTEGRITY_CHECK_INTERVAL_MS) return false;
    lastIntegrityCheckAt = now;
    const spritesOk = areSpritesIntact();
    const mainOk = isMainCanvasRendered();
    if ((!spritesOk || !mainOk) && (force || now - lastRebakeAt >= AUTO_REBAKE_COOLDOWN_MS)) {
      if (!mainOk && backdropReady) {
        setStageMode("sleep");
      }
      rebakeAll(now, true);
      if (isMainCanvasRendered() && !isSleeping) {
        setStageMode("live");
      } else if (backdropReady) {
        setStageMode("sleep");
      }
      return true;
    }
    return false;
  };

  const refreshTheme = () => {
    rebakeAll(performance.now(), true);
  };

  const resize = () => {
    if (destroyed) return;
    const rect = stage.getBoundingClientRect();
    const nextW = Math.max(320, rect.width);
    const nextH = Math.max(420, rect.height);
    const mobile = isMobileRuntime();
    const nextDpr = mobile ? 1.0 : Math.min(window.devicePixelRatio || 1, nextW >= 1100 ? 1.0 : 1.15);

    if (
      state.width > 0 &&
      mobile &&
      Math.abs(nextW - state.width) < 1 &&
      Math.abs(nextH - state.height) < 200
    ) {
      // Ignore mobile browser URL bar show/hide height fluctuations to prevent scroll jump/flicker.
      return;
    }

    if (
      Math.abs(nextW - state.width) < 1 &&
      Math.abs(nextH - state.height) < 1 &&
      nextDpr === state.dpr
    ) {
      return;
    }

    state.width = nextW;
    state.height = nextH;
    state.dpr = nextDpr;
    canvas.width = Math.round(nextW * nextDpr);
    canvas.height = Math.round(nextH * nextDpr);
    ctx.setTransform(nextDpr, 0, 0, nextDpr, 0, 0);
    // Ensure leaf/cluster stamp sources are intact before baking scene sprites on resize
    if (!areSpritesIntact()) {
      buildForestAssets(ctx, palette, state.isDarkTheme, assets);
    }
    updateStaticGradients(ctx, state, assets, palette);
    buildScene(state, assets, palette);
    registerVerifiedProbes();
    const now = performance.now();
    lastIntegrityCheckAt = now;
    lastDrawTime = now;
    renderSingleFrame(now, true);
    captureBackdropSnapshot();
  };

  const frame = (now: number) => {
    rafId = null;
    if (destroyed || !isVisible || document.hidden || contextLost || isSleeping) return;

    const rawGap = now - lastFrameWallTime;
    lastFrameWallTime = now;
    let recovered = false;
    if (rawGap > LONG_GAP_MS) {
      recovered = verifyAndRecoverSprites(now, true);
    } else if (now - lastIntegrityCheckAt >= INTEGRITY_CHECK_INTERVAL_MS) {
      recovered = verifyAndRecoverSprites(now, false);
    }
    if (recovered) {
      if (!state.reducedMotion && !isSleeping) {
        rafId = requestAnimationFrame(frame);
      }
      return;
    }

    const mobile = isMobileRuntime();
    const minInterval = mobile ? MOBILE_FRAME_INTERVAL_MS : 0;
    if (minInterval > 0 && now - lastDrawTime < minInterval) {
      rafId = requestAnimationFrame(frame);
      return;
    }

    lastDrawTime = now;
    renderSingleFrame(now);

    if (!state.reducedMotion && !isSleeping) {
      rafId = requestAnimationFrame(frame);
    }
  };

  const syncAnimationLoop = () => {
    const shouldRun =
      !destroyed && isVisible && !document.hidden && !contextLost && !isSleeping && !state.reducedMotion;
    if (shouldRun && rafId === null) {
      const now = performance.now();
      lastTime = now;
      lastFrameWallTime = now;
      rafId = requestAnimationFrame(frame);
    } else if (!shouldRun && rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const enterSleepMode = (captureFresh = true) => {
    if (destroyed) return;
    clearIdleTimer();
    const finishSleep = () => {
      if (destroyed) return;
      isSleeping = true;
      if (backdropReady) {
        setStageMode("sleep");
      }
      syncAnimationLoop();
    };
    if (captureFresh && backdrop && !isMainContextLost() && isMainCanvasRendered()) {
      captureBackdropSnapshot(finishSleep);
    } else {
      finishSleep();
    }
  };

  const scheduleIdleSleep = () => {
    clearIdleTimer();
    if (destroyed || state.reducedMotion || isSleeping || document.hidden || idleSleepMs <= 0) return;
    const elapsed = performance.now() - lastActivityAt;
    const remaining = Math.max(250, idleSleepMs - elapsed);
    idleTimerId = setTimeout(() => {
      idleTimerId = null;
      if (destroyed || document.hidden || isSleeping) return;
      if (performance.now() - lastActivityAt >= idleSleepMs - 100) {
        enterSleepMode(true);
      } else {
        scheduleIdleSleep();
      }
    }, remaining);
  };

  const wakeFromSleep = () => {
    if (destroyed || document.hidden) return;
    const now = performance.now();
    lastActivityAt = now;
    lastActivityRecordAt = now;

    if (isMainContextLost()) {
      if (backdropReady) setStageMode("sleep");
      return;
    }

    if (!isSleeping) {
      verifyAndRecoverSprites(now, true);
      scheduleIdleSleep();
      syncAnimationLoop();
      return;
    }

    // Keep the static forest backdrop visible while verifying/repainting the live canvas
    if (!areSpritesIntact()) {
      rebakeAll(now, true);
    } else {
      lastDrawTime = now;
      renderSingleFrame(now, true);
    }

    if (isMainCanvasRendered()) {
      isSleeping = false;
      setStageMode("live");
      syncAnimationLoop();
      scheduleIdleSleep();
    } else if (backdropReady) {
      // Main canvas could not repaint (e.g. permanently suspended GPU): keep crisp static forest visible
      setStageMode("sleep");
    }
  };

  const onUserActivity = () => {
    if (destroyed || document.hidden) return;
    if (isSleeping) {
      wakeFromSleep();
      return;
    }
    const now = performance.now();
    if (now - lastActivityRecordAt < ACTIVITY_THROTTLE_MS) return;
    lastActivityRecordAt = now;
    lastActivityAt = now;
  };

  const onVisibilityChange = () => {
    if (destroyed) return;
    if (document.hidden) {
      enterSleepMode(true);
    } else {
      wakeFromSleep();
    }
  };

  const onWake = () => {
    if (destroyed || document.hidden) return;
    wakeFromSleep();
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    clearIdleTimer();
    if (backdropReady) {
      setStageMode("sleep");
    }
    syncAnimationLoop();
  };

  const onContextRestored = () => {
    contextLost = false;
    const now = performance.now();
    rebakeAll(now, true);
    if (!document.hidden && isMainCanvasRendered()) {
      isSleeping = false;
      setStageMode("live");
      syncAnimationLoop();
      scheduleIdleSleep();
    } else if (backdropReady) {
      setStageMode("sleep");
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    onUserActivity();
    if (e.pointerType === "touch") return;
    const rect = stage.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < -40 || x > state.width + 40 || y < -40 || y > state.height + 40) {
      state.pointer.active = false;
      return;
    }
    if (state.pointer.lastX > -9000) {
      state.pointer.vx = clamp((x - state.pointer.lastX) * 42, -1400, 1400);
      state.pointer.vy = clamp((y - state.pointer.lastY) * 42, -1400, 1400);
    }
    state.pointer.x = x;
    state.pointer.y = y;
    state.pointer.lastX = x;
    state.pointer.lastY = y;
    state.pointer.active = true;
  };

  const onPointerLeave = () => {
    state.pointer.active = false;
  };

  const onReducedMotionChange = (e: MediaQueryListEvent) => {
    state.reducedMotion = e.matches;
    if (state.reducedMotion) {
      clearIdleTimer();
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      renderSingleFrame(performance.now(), true);
      captureBackdropSnapshot();
    } else {
      isSleeping = false;
      setStageMode("live");
      syncAnimationLoop();
      scheduleIdleSleep();
    }
  };

  canvas.addEventListener("contextlost", onContextLost);
  canvas.addEventListener("contextrestored", onContextRestored);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onUserActivity, { passive: true });
  window.addEventListener("keydown", onUserActivity, { passive: true });
  window.addEventListener("wheel", onUserActivity, { passive: true });
  window.addEventListener("touchstart", onUserActivity, { passive: true });
  window.addEventListener("pointerleave", onPointerLeave);
  window.addEventListener("resize", resize);
  window.addEventListener("pageshow", onWake);
  window.addEventListener("focus", onWake);
  document.addEventListener("visibilitychange", onVisibilityChange);
  reducedMotionQuery?.addEventListener("change", onReducedMotionChange);

  const intersectionObserver =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(
          (entries) => {
            isVisible = entries[0]?.isIntersecting ?? true;
            if (isVisible && !document.hidden) {
              verifyAndRecoverSprites(performance.now(), true);
            }
            syncAnimationLoop();
          },
          { threshold: 0.02 }
        )
      : null;
  intersectionObserver?.observe(stage);

  const resizeObserver =
    typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => {
          resize();
        })
      : null;
  resizeObserver?.observe(stage);

  // Automatically re-bake theme sprites when the user switches Dark <-> Light mode
  const themeObserver =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver(() => {
          if (themeRafId !== null) cancelAnimationFrame(themeRafId);
          themeRafId = requestAnimationFrame(() => {
            themeRafId = null;
            refreshTheme();
          });
        })
      : null;
  themeObserver?.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"]
  });

  setStageMode("live");
  refreshTheme();
  resize();
  syncAnimationLoop();
  scheduleIdleSleep();

  return {
    setSensitivity(value: number) {
      state.sensitivity = clamp(value, 0.2, 3);
    },
    setSeed(seed: number) {
      state.forestSeed = seed;
      buildScene(state, assets, palette);
      registerVerifiedProbes();
      if (state.width > 0) {
        const now = performance.now();
        lastDrawTime = now;
        renderSingleFrame(now, true);
        captureBackdropSnapshot();
      }
    },
    refreshTheme,
    destroy() {
      destroyed = true;
      clearIdleTimer();
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (themeRafId !== null) cancelAnimationFrame(themeRafId);
      rafId = null;
      themeRafId = null;
      canvas.removeEventListener("contextlost", onContextLost);
      canvas.removeEventListener("contextrestored", onContextRestored);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onUserActivity);
      window.removeEventListener("keydown", onUserActivity);
      window.removeEventListener("wheel", onUserActivity);
      window.removeEventListener("touchstart", onUserActivity);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pageshow", onWake);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      reducedMotionQuery?.removeEventListener("change", onReducedMotionChange);
      intersectionObserver?.disconnect();
      resizeObserver?.disconnect();
      themeObserver?.disconnect();
      revokeBackdropUrl();
      if (backdrop) {
        backdrop.removeAttribute?.("src");
        if (backdrop.dataset) delete backdrop.dataset.ready;
      }
      if (stage.dataset) delete stage.dataset.forestMode;
      releaseAssetCanvases(assets);
      releaseGroundCanvases(assets);
      releaseSceneCanvases(state);
      releaseCanvas(probeCanvas);
      probeCanvas = null;
      probeCtx = null;
      verifiedProbes = [];
    }
  };
}
