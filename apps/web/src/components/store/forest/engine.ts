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
import { bakeAllSceneSprites, buildForestAssets, createEmptyAssets } from "./stamps";
import type { ForestAssets, ForestEngineHandle, ForestMountOptions, ForestPalette, ForestState } from "./types";
import { drawButterflies, drawDriftingLeaves, drawFireflies, updateAndDrawDeer } from "./wildlife";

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
  let palette: ForestPalette = readForestPalette(state.isDarkTheme);
  let isVisible = true;
  let destroyed = false;
  let rafId: number | null = null;
  let themeRafId: number | null = null;
  let lastTime = performance.now();
  let lastDrawTime = 0;
  let scrollPauseUntil = 0;

  const isMobileRuntime = () =>
    (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches) ||
    window.innerWidth < 900;

  const refreshTheme = () => {
    if (destroyed) return;
    state.isDarkTheme = isDarkModeActive();
    palette = readForestPalette(state.isDarkTheme);
    buildForestAssets(ctx, palette, state.isDarkTheme, assets);
    if (state.width > 0) {
      updateStaticGradients(ctx, state, assets, palette);
    }
    if (state.mainTrees.length > 0) {
      bakeAllSceneSprites(state, assets, palette);
    }
    if (state.reducedMotion && state.width > 0) {
      renderSingleFrame(performance.now());
    }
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
    updateStaticGradients(ctx, state, assets, palette);
    buildScene(state, assets, palette);
    if (state.reducedMotion) {
      renderSingleFrame(performance.now());
    }
  };

  const renderSingleFrame = (now: number) => {
    const dt = Math.min(0.045, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    const time = now / 1000;

    state.pointer.vx *= 0.88;
    state.pointer.vy *= 0.88;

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

  const frame = (now: number) => {
    rafId = null;
    if (destroyed || !isVisible || document.hidden) return;

    const mobile = isMobileRuntime();
    if (mobile && now < scrollPauseUntil) {
      rafId = requestAnimationFrame(frame);
      return;
    }

    // Throttle mobile canvas repaints to ~24fps to keep touch scrolling smooth and battery-friendly.
    const minInterval = mobile ? 42 : 0;
    if (minInterval > 0 && now - lastDrawTime < minInterval) {
      rafId = requestAnimationFrame(frame);
      return;
    }

    lastDrawTime = now;
    renderSingleFrame(now);

    if (!state.reducedMotion) {
      rafId = requestAnimationFrame(frame);
    }
  };

  const syncAnimationLoop = () => {
    const shouldRun = !destroyed && isVisible && !document.hidden;
    if (shouldRun && rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(frame);
    } else if (!shouldRun && rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const onPointerMove = (e: PointerEvent) => {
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
  };

  const onScroll = () => {
    if (isMobileRuntime()) {
      scrollPauseUntil = performance.now() + 180;
    }
  };

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerleave", onPointerLeave);
  window.addEventListener("resize", resize);
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", syncAnimationLoop);
  reducedMotionQuery?.addEventListener("change", onReducedMotionChange);

  const intersectionObserver =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(
          (entries) => {
            isVisible = entries[0]?.isIntersecting ?? true;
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

  refreshTheme();
  resize();
  syncAnimationLoop();

  return {
    setSensitivity(value: number) {
      state.sensitivity = clamp(value, 0.2, 3);
    },
    setSeed(seed: number) {
      state.forestSeed = seed;
      buildScene(state, assets, palette);
    },
    refreshTheme,
    destroy() {
      destroyed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (themeRafId !== null) cancelAnimationFrame(themeRafId);
      rafId = null;
      themeRafId = null;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", syncAnimationLoop);
      reducedMotionQuery?.removeEventListener("change", onReducedMotionChange);
      intersectionObserver?.disconnect();
      resizeObserver?.disconnect();
      themeObserver?.disconnect();
    }
  };
}
