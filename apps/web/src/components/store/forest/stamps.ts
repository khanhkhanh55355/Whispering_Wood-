import { computeChildAttachment, computeSpurGeometry, drawWoodSpur, renderWoodSegment } from "./bark";
import { createRng, mixHex, rgba } from "./palette";
import type {
  BranchNode,
  FarBranchNode,
  ForestAssets,
  ForestPalette,
  ForestState,
  MainTree,
  SpriteBox
} from "./types";

/**
 * Creates a CPU-backed offscreen 2D sprite canvas (`willReadFrequently: true`).
 * CPU-backed Skia bitmaps are immune to Chromium GPU context hibernation/VRAM eviction
 * when a browser tab stays idle for a long time, while still blitting fast to the GPU main canvas.
 */
export function createSpriteCanvas(
  width: number,
  height: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return { canvas, ctx };
}

function makeGlowSprite(hex: string, innerAlpha = 0.85, midAlpha = 0.34, size = 64): HTMLCanvasElement {
  const { canvas: c, ctx: gctx } = createSpriteCanvas(size, size);
  if (!gctx) return c;
  const half = size * 0.5;
  const g = gctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, rgba(hex, innerAlpha));
  g.addColorStop(0.38, rgba(hex, midAlpha));
  g.addColorStop(1, rgba(hex, 0));
  gctx.fillStyle = g;
  gctx.beginPath();
  gctx.arc(half, half, half, 0, Math.PI * 2);
  gctx.fill();
  return c;
}

function drawNaturalLeafPath(lctx: CanvasRenderingContext2D, len: number, halfW: number, shape: string): void {
  lctx.beginPath();
  lctx.moveTo(0, 0);
  if (shape === "oak") {
    lctx.quadraticCurveTo(len * 0.14, -halfW * 0.55, len * 0.25, -halfW * 0.85);
    lctx.quadraticCurveTo(len * 0.34, -halfW * 0.45, len * 0.48, -halfW * 1.05);
    lctx.quadraticCurveTo(len * 0.6, -halfW * 0.52, len * 0.74, -halfW * 0.88);
    lctx.quadraticCurveTo(len * 0.88, -halfW * 0.35, len, 0);
    lctx.quadraticCurveTo(len * 0.88, halfW * 0.35, len * 0.74, halfW * 0.88);
    lctx.quadraticCurveTo(len * 0.6, halfW * 0.52, len * 0.48, halfW * 1.05);
    lctx.quadraticCurveTo(len * 0.34, halfW * 0.45, len * 0.25, halfW * 0.85);
    lctx.quadraticCurveTo(len * 0.14, halfW * 0.55, 0, 0);
  } else if (shape === "serrated") {
    const teeth = 4;
    for (let i = 0; i < teeth; i++) {
      const t1 = (i + 0.65) / teeth;
      const t2 = (i + 1) / teeth;
      const w1 = Math.sin(t1 * Math.PI) * halfW * 1.06;
      const w2 = Math.sin(t2 * Math.PI) * halfW * 0.74;
      lctx.lineTo(len * (0.08 + t1 * 0.86), -w1);
      lctx.lineTo(len * (0.08 + t2 * 0.92), -w2);
    }
    lctx.lineTo(len, 0);
    for (let i = teeth - 1; i >= 0; i--) {
      const t2 = (i + 1) / teeth;
      const t1 = (i + 0.65) / teeth;
      const w2 = Math.sin(t2 * Math.PI) * halfW * 0.74;
      const w1 = Math.sin(t1 * Math.PI) * halfW * 1.06;
      lctx.lineTo(len * (0.08 + t2 * 0.92), w2);
      lctx.lineTo(len * (0.08 + t1 * 0.86), w1);
    }
    lctx.lineTo(0, 0);
  } else {
    const bend = shape === "curved" ? halfW * 0.24 : 0;
    lctx.bezierCurveTo(len * 0.22, -halfW * 1.05 - bend, len * 0.62, -halfW * 0.62 - bend, len, -bend * 0.4);
    lctx.bezierCurveTo(len * 0.62, halfW * 0.58 - bend, len * 0.22, halfW * 0.98 - bend, 0, 0);
  }
  lctx.closePath();
}

export function createEmptyAssets(): ForestAssets {
  return {
    leafStamps: [],
    clusterStamps: [],
    farClusterStamps: [],
    mistSprites: [],
    moonSprite: null,
    glowSprites: {},
    beamSprite: null,
    flowerStamps: {},
    fernStamps: [],
    ornamentSprites: {},
    deerCoatGrad: null,
    deerNeckGrad: null,
    cachedHorizonGrad: null,
    cachedVeilGrad: null,
    cachedGroundLayers: {}
  };
}

export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore detached/mocked canvas cleanup errors
  }
}

export function releaseAssetCanvases(assets: ForestAssets): void {
  for (const c of assets.leafStamps) releaseCanvas(c);
  for (const c of assets.clusterStamps) releaseCanvas(c);
  for (const c of assets.farClusterStamps) releaseCanvas(c);
  for (const c of assets.mistSprites) releaseCanvas(c);
  releaseCanvas(assets.moonSprite);
  releaseCanvas(assets.beamSprite);
  for (const c of Object.values(assets.glowSprites)) releaseCanvas(c);
  for (const f of Object.values(assets.flowerStamps)) releaseCanvas(f.canvas);
  for (const fn of assets.fernStamps) releaseCanvas(fn.canvas);
  for (const orn of Object.values(assets.ornamentSprites)) releaseCanvas(orn?.canvas);
  assets.leafStamps = [];
  assets.clusterStamps = [];
  assets.farClusterStamps = [];
  assets.mistSprites = [];
  assets.moonSprite = null;
  assets.beamSprite = null;
  assets.glowSprites = {};
  assets.flowerStamps = {};
  assets.fernStamps = [];
  assets.ornamentSprites = {};
}

export function releaseGroundCanvases(assets: ForestAssets): void {
  for (const gl of Object.values(assets.cachedGroundLayers)) {
    releaseCanvas(gl?.canvas);
  }
  assets.cachedGroundLayers = {};
}

export function releaseSceneCanvases(state: ForestState): void {
  for (const t of state.bgTrees) {
    releaseCanvas(t.sprite?.canvas);
    t.sprite = undefined;
  }
  for (const tree of state.mainTrees) {
    releaseCanvas(tree.trunkSprite?.canvas);
    tree.trunkSprite = undefined;
    for (const b1 of tree.root.children) {
      releaseCanvas(b1.boughSprite?.canvas);
      b1.boughSprite = undefined;
    }
  }
}

/** Pre-renders shared offscreen botanical, sky, glow, flower, fern and ornament stamps once per theme. */
export function buildForestAssets(ctx: CanvasRenderingContext2D, palette: ForestPalette, isDark: boolean, assets: ForestAssets): void {
  releaseAssetCanvases(assets);

  const leafDefs = [
    { base: palette.leafEmerald, tip: palette.leafSage, rim: palette.leafRim, shape: "serrated" },
    { base: palette.leafMoss, tip: palette.leafSage, rim: palette.leafRim, shape: "lance" },
    { base: palette.leafSage, tip: palette.celestialAccent, rim: palette.celestial, shape: "curved" },
    { base: palette.leafEmerald, tip: palette.leafMoss, rim: palette.leafRim, shape: "oak" },
    { base: palette.leafMoss, tip: palette.leafOlive, rim: palette.leafRim, shape: "serrated" },
    { base: palette.leafOlive, tip: mixHex(palette.leafOlive, palette.gold, 0.38), rim: palette.leafRim, shape: "curved" }
  ];

  for (const def of leafDefs) {
    const { canvas: c, ctx: lctx } = createSpriteCanvas(58, 36);
    if (!lctx) continue;
    lctx.translate(4, 18);

    const len = 48;
    const halfW = def.shape === "lance" ? 8.5 : def.shape === "oak" ? 13 : 11;
    const grad = lctx.createLinearGradient(0, -halfW, len, halfW);
    grad.addColorStop(0, def.base);
    grad.addColorStop(0.65, def.tip);
    grad.addColorStop(1, mixHex(def.tip, def.rim, 0.35));

    drawNaturalLeafPath(lctx, len, halfW, def.shape);
    lctx.fillStyle = grad;
    lctx.fill();

    lctx.strokeStyle = rgba(def.rim, 0.42);
    lctx.lineWidth = 0.9;
    lctx.stroke();

    lctx.strokeStyle = rgba(def.rim, 0.35);
    lctx.lineWidth = 0.8;
    lctx.beginPath();
    lctx.moveTo(0, 0);
    lctx.lineTo(len * 0.86, 0);
    for (let v = 1; v <= 3; v++) {
      const vx = len * (0.2 + v * 0.18);
      const vy = halfW * (0.55 - v * 0.1);
      lctx.moveTo(vx, 0);
      lctx.lineTo(vx + 5, -vy);
      lctx.moveTo(vx, 0);
      lctx.lineTo(vx + 5, vy);
    }
    lctx.stroke();
    assets.leafStamps.push(c);
  }

  const sprigRng = createRng(77119);
  const clusterThemes = [
    { cDark: mixHex(palette.leafEmerald, palette.barkShadow, 0.32), cMid: palette.leafEmerald, cLight: palette.leafMoss, mode: "wide" },
    { cDark: mixHex(palette.leafMoss, palette.barkShadow, 0.28), cMid: palette.leafMoss, cLight: palette.leafSage, mode: "airy" },
    { cDark: mixHex(palette.leafEmerald, palette.barkShadow, 0.28), cMid: palette.leafMoss, cLight: palette.leafOlive, mode: "oak" },
    { cDark: mixHex(palette.leafEmerald, palette.barkShadow, 0.34), cMid: palette.leafSage, cLight: palette.celestialAccent, mode: "droop" },
    { cDark: mixHex(palette.leafMoss, palette.barkShadow, 0.3), cMid: palette.leafSage, cLight: palette.leafOlive, mode: "skew" },
    { cDark: mixHex(palette.leafEmerald, palette.barkShadow, 0.3), cMid: palette.leafEmerald, cLight: palette.leafSage, mode: "fan" }
  ];

  for (const th of clusterThemes) {
    const { canvas: cc, ctx: cctx } = createSpriteCanvas(128, 128);
    if (!cctx) continue;

    const backCount = 9;
    const frontCount = 12;

    for (let i = 0; i < backCount; i++) {
      const a = (i / backCount) * Math.PI * 2 + (sprigRng() - 0.5) * 0.4;
      const r = 10 + sprigRng() * 26;
      const lx = 64 + Math.cos(a) * r;
      const ly = 64 + Math.sin(a) * r;
      const lLen = 17 + sprigRng() * 9;
      cctx.save();
      cctx.translate(lx, ly);
      cctx.rotate(a + (sprigRng() - 0.5) * 0.5);
      cctx.globalAlpha = 0.68;
      cctx.fillStyle = th.cDark;
      drawNaturalLeafPath(cctx, lLen, lLen * (th.mode === "droop" ? 0.2 : 0.25), th.mode === "oak" ? "oak" : "serrated");
      cctx.fill();
      cctx.restore();
    }

    for (let i = 0; i < frontCount; i++) {
      const a = (i / frontCount) * Math.PI * 2 + (sprigRng() - 0.5) * 0.45;
      const r = 8 + sprigRng() * 28;
      const lx = 64 + Math.cos(a) * r;
      const ly = 64 + Math.sin(a) * r;
      const lLen = 16 + sprigRng() * 9;
      cctx.save();
      cctx.translate(lx, ly);
      cctx.rotate(a + (sprigRng() - 0.5) * 0.55);
      cctx.globalAlpha = 0.82;
      cctx.fillStyle = i % 3 === 0 ? th.cLight : th.cMid;
      const sh = th.mode === "droop" ? "lance" : th.mode === "oak" ? "oak" : i % 2 === 0 ? "serrated" : "curved";
      drawNaturalLeafPath(cctx, lLen, lLen * (sh === "lance" ? 0.19 : 0.24), sh);
      cctx.fill();
      cctx.restore();
    }
    assets.clusterStamps.push(cc);
  }

  const skyBase = isDark ? palette.bgCanvas : palette.skyMid;
  const farBack = mixHex(skyBase, palette.leafEmerald, isDark ? 0.42 : 0.48);
  const farTop = mixHex(skyBase, palette.leafSage, isDark ? 0.36 : 0.40);
  for (let k = 0; k < 3; k++) {
    const { canvas: fc, ctx: fctx } = createSpriteCanvas(128, 128);
    if (!fctx) continue;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (sprigRng() - 0.5) * 0.4;
      const r = 10 + sprigRng() * 28;
      const lx = 64 + Math.cos(a) * r;
      const ly = 64 + Math.sin(a) * r;
      const lLen = 18 + sprigRng() * 10;
      fctx.save();
      fctx.translate(lx, ly);
      fctx.rotate(a + (sprigRng() - 0.5) * 0.5);
      fctx.globalAlpha = 0.76;
      fctx.fillStyle = i < 7 ? farBack : farTop;
      drawNaturalLeafPath(fctx, lLen, lLen * 0.25, i % 2 === 0 ? "serrated" : "oak");
      fctx.fill();
      fctx.restore();
    }
    assets.farClusterStamps.push(fc);
  }

  assets.mistSprites = [];
  const mistPrimary = isDark
    ? mixHex(palette.bgElevated, palette.textSecondary, 0.55)
    : mixHex(palette.skyHorizon, palette.sunCore, 0.45);
  const mistSecondary = isDark
    ? mixHex(palette.bgSurface, palette.textSecondary, 0.38)
    : mixHex(palette.skyMid, palette.sunBeam, 0.3);
  for (let m = 0; m < 3; m++) {
    const { canvas: mc, ctx: mctx } = createSpriteCanvas(360, 140);
    if (!mctx) continue;
    for (let p = 0; p < 9; p++) {
      const px = 96 + (p / 8) * 168 + (sprigRng() - 0.5) * 16;
      const py = 70 + (sprigRng() - 0.5) * 20;
      const prx = (isDark ? 50 : 48) + sprigRng() * 24;
      const pry = (isDark ? 15 : 16) + sprigRng() * 9;
      const col = p % 2 === 0 ? mistPrimary : mistSecondary;
      mctx.save();
      mctx.translate(px, py);
      mctx.scale(1, pry / prx);
      const g = mctx.createRadialGradient(0, 0, prx * 0.08, 0, 0, prx);
      g.addColorStop(0, rgba(col, isDark ? 0.14 : 0.16));
      g.addColorStop(0.55, rgba(col, isDark ? 0.06 : 0.07));
      g.addColorStop(1, rgba(col, 0));
      mctx.fillStyle = g;
      mctx.beginPath();
      mctx.arc(0, 0, prx, 0, Math.PI * 2);
      mctx.fill();
      mctx.restore();
    }
    assets.mistSprites.push(mc);
  }

  const { canvas: ms, ctx: mctx } = createSpriteCanvas(160, 160);
  if (mctx) {
    const mr = 64;
    mctx.translate(80, 80);
    const baseMoonCol = mixHex(palette.gold, palette.textPrimary, 0.72);
    const mareCol = mixHex(palette.bgElevated, palette.celestial, 0.28);
    const moonGrad = mctx.createRadialGradient(-mr * 0.28, -mr * 0.25, mr * 0.1, 0, 0, mr);
    moonGrad.addColorStop(0, palette.textPrimary);
    moonGrad.addColorStop(0.7, baseMoonCol);
    moonGrad.addColorStop(1, mixHex(baseMoonCol, palette.celestial, 0.25));

    mctx.save();
    mctx.beginPath();
    mctx.arc(0, 0, mr, 0, Math.PI * 2);
    mctx.clip();
    mctx.fillStyle = moonGrad;
    mctx.fillRect(-mr, -mr, mr * 2, mr * 2);

    const maria: Array<[number, number, number, number, number, number]> = [
      [-22, -14, 18, 12, -0.3, 0.16],
      [-6, -24, 14, 9, 0.2, 0.13],
      [14, -8, 16, 13, 0.4, 0.15],
      [-14, 14, 15, 10, -0.2, 0.12],
      [8, 18, 20, 11, 0.15, 0.14],
      [-28, 6, 10, 7, 0.5, 0.11]
    ];
    for (const [mx, my, rx, ry, rot, a] of maria) {
      mctx.save();
      mctx.translate(mx, my);
      mctx.rotate(rot);
      const mg = mctx.createRadialGradient(0, 0, 1, 0, 0, rx);
      mg.addColorStop(0, rgba(mareCol, a));
      mg.addColorStop(1, rgba(mareCol, 0));
      mctx.scale(1, ry / rx);
      mctx.fillStyle = mg;
      mctx.beginPath();
      mctx.arc(0, 0, rx, 0, Math.PI * 2);
      mctx.fill();
      mctx.restore();
    }

    const termGrad = mctx.createRadialGradient(-mr * 0.72, mr * 0.35, mr * 0.25, -mr * 0.35, mr * 0.2, mr * 1.35);
    termGrad.addColorStop(0, rgba(palette.bgCanvas, 0.48));
    termGrad.addColorStop(0.55, rgba(palette.bgCanvas, 0.16));
    termGrad.addColorStop(1, rgba(palette.bgCanvas, 0));
    mctx.fillStyle = termGrad;
    mctx.fillRect(-mr, -mr, mr * 2, mr * 2);
    mctx.restore();
  }
  assets.moonSprite = ms;

  assets.glowSprites = {
    gold: makeGlowSprite(palette.gold, 0.85, 0.32, 64),
    celestialAccent: makeGlowSprite(palette.celestialAccent, 0.82, 0.3, 64),
    goldAccent: makeGlowSprite(palette.goldAccent, 0.78, 0.28, 64),
    moonHalo: makeGlowSprite(palette.celestial, 0.32, 0.14, 128),
    sunHalo: makeGlowSprite(palette.sunGlow, 0.84, 0.36, 128),
    sunCorona: makeGlowSprite(palette.sunCore, 0.94, 0.44, 128),
    sunMote: makeGlowSprite(palette.sunGlow, 0.92, 0.42, 64)
  };

  const beamCol = isDark ? mixHex(palette.celestial, palette.textPrimary, 0.25) : palette.sunBeam;
  const { canvas: bc, ctx: bctx } = createSpriteCanvas(160, 512);
  if (bctx) {
    if (isDark) {
      const bvg = bctx.createLinearGradient(0, 0, 0, 512);
      bvg.addColorStop(0, rgba(beamCol, 0.92));
      bvg.addColorStop(0.55, rgba(beamCol, 0.56));
      bvg.addColorStop(1, rgba(beamCol, 0));
      bctx.fillStyle = bvg;
      bctx.beginPath();
      bctx.moveTo(68, 0);
      bctx.lineTo(92, 0);
      bctx.lineTo(156, 512);
      bctx.lineTo(4, 512);
      bctx.closePath();
      bctx.fill();
      if (bctx.globalCompositeOperation !== undefined) {
        bctx.globalCompositeOperation = "destination-in";
        const bhg = bctx.createLinearGradient(0, 0, 160, 0);
        bhg.addColorStop(0, "rgba(0,0,0,0)");
        bhg.addColorStop(0.28, "rgba(0,0,0,0.65)");
        bhg.addColorStop(0.5, "rgba(0,0,0,1)");
        bhg.addColorStop(0.72, "rgba(0,0,0,0.65)");
        bhg.addColorStop(1, "rgba(0,0,0,0)");
        bctx.fillStyle = bhg;
        bctx.fillRect(0, 0, 160, 512);
        bctx.globalCompositeOperation = "source-over";
      }
    } else {
      // True perspective cone radiating from the sun center, staying 0 over the sun disc & fading in smoothly past the corona
      const outerGrad = bctx.createLinearGradient(0, 0, 0, 512);
      outerGrad.addColorStop(0, rgba(palette.sunCore, 0));
      outerGrad.addColorStop(0.11, rgba(palette.sunCore, 0));
      outerGrad.addColorStop(0.24, rgba(palette.sunCore, 0.44));
      outerGrad.addColorStop(0.4, rgba(beamCol, 0.82));
      outerGrad.addColorStop(0.72, rgba(palette.sunGlow, 0.48));
      outerGrad.addColorStop(1, rgba(palette.sunGlow, 0));
      bctx.fillStyle = outerGrad;
      bctx.beginPath();
      bctx.moveTo(64, 0);
      bctx.lineTo(96, 0);
      bctx.lineTo(154, 512);
      bctx.lineTo(6, 512);
      bctx.closePath();
      bctx.fill();

      const coreGrad = bctx.createLinearGradient(0, 0, 0, 512);
      coreGrad.addColorStop(0, rgba(palette.sunCore, 0));
      coreGrad.addColorStop(0.13, rgba(palette.sunCore, 0));
      coreGrad.addColorStop(0.28, rgba(palette.sunCore, 0.38));
      coreGrad.addColorStop(0.46, rgba(palette.sunCore, 0.56));
      coreGrad.addColorStop(0.82, rgba(beamCol, 0.22));
      coreGrad.addColorStop(1, rgba(beamCol, 0));
      bctx.fillStyle = coreGrad;
      bctx.beginPath();
      bctx.moveTo(72, 0);
      bctx.lineTo(88, 0);
      bctx.lineTo(120, 512);
      bctx.lineTo(40, 512);
      bctx.closePath();
      bctx.fill();

      if (bctx.globalCompositeOperation !== undefined) {
        bctx.globalCompositeOperation = "destination-in";
        const bhg = bctx.createLinearGradient(0, 0, 160, 0);
        bhg.addColorStop(0, "rgba(0,0,0,0)");
        bhg.addColorStop(0.24, "rgba(0,0,0,0.52)");
        bhg.addColorStop(0.5, "rgba(0,0,0,1)");
        bhg.addColorStop(0.76, "rgba(0,0,0,0.52)");
        bhg.addColorStop(1, "rgba(0,0,0,0)");
        bctx.fillStyle = bhg;
        bctx.fillRect(0, 0, 160, 512);
        bctx.globalCompositeOperation = "source-over";
      }
    }
  }
  assets.beamSprite = bc;

  assets.flowerStamps = {};
  const flowerAccents = ["goldAccent", "rose", "gold", "celestial"] as const;
  const refSize = 14;
  for (const acc of flowerAccents) {
    const bloomColor = palette[acc] || palette.goldAccent;
    for (const kind of ["star", "bell", "mooncup"] as const) {
      const { canvas: fc, ctx: fctx } = createSpriteCanvas(48, 48);
      if (!fctx) continue;
      const ox = 24;
      const oy = kind === "bell" ? 12 : 24;
      fctx.translate(ox, oy);
      if (kind === "star") {
        for (let p = 0; p < 5; p++) {
          fctx.save();
          fctx.rotate((p / 5) * Math.PI * 2);
          fctx.beginPath();
          fctx.moveTo(0, 0);
          fctx.quadraticCurveTo(refSize * 0.55, -refSize * 0.42, refSize, 0);
          fctx.quadraticCurveTo(refSize * 0.55, refSize * 0.42, 0, 0);
          fctx.fillStyle = bloomColor;
          fctx.fill();
          fctx.restore();
        }
        fctx.beginPath();
        fctx.arc(0, 0, refSize * 0.24, 0, Math.PI * 2);
        fctx.fillStyle = palette.gold;
        fctx.fill();
      } else if (kind === "bell") {
        fctx.rotate(0.45);
        fctx.beginPath();
        fctx.moveTo(0, 0);
        fctx.quadraticCurveTo(-refSize * 0.75, refSize * 0.5, -refSize * 0.65, refSize * 1.15);
        fctx.lineTo(0, refSize * 0.92);
        fctx.lineTo(refSize * 0.65, refSize * 1.15);
        fctx.quadraticCurveTo(refSize * 0.75, refSize * 0.5, 0, 0);
        fctx.fillStyle = bloomColor;
        fctx.fill();
      } else {
        for (let p = -1; p <= 1; p++) {
          fctx.save();
          fctx.rotate(p * 0.45 - Math.PI / 2);
          fctx.beginPath();
          fctx.ellipse(refSize * 0.5, 0, refSize * 0.52, refSize * 0.32, 0, 0, Math.PI * 2);
          fctx.fillStyle = p === 0 ? mixHex(bloomColor, palette.textSecondary, 0.35) : bloomColor;
          fctx.fill();
          fctx.restore();
        }
      }
      assets.flowerStamps[`${kind}_${acc}`] = { canvas: fc, ox, oy, w: 48, h: 48, refSize };
    }
  }

  const makeOrn = (drawFn: (octx: CanvasRenderingContext2D) => void): SpriteBox => {
    const { canvas: oc, ctx: octx } = createSpriteCanvas(64, 112);
    if (octx) {
      octx.setTransform(2, 0, 0, 2, 32, 12);
      drawFn(octx);
    }
    return { canvas: oc, ox: 16, oy: 6, w: 32, h: 56 };
  };

  assets.ornamentSprites = {
    lantern: makeOrn((octx) => {
      octx.beginPath();
      octx.arc(0, 0, 2.2, 0, Math.PI * 2);
      octx.strokeStyle = palette.gold;
      octx.lineWidth = 1.1;
      octx.stroke();

      octx.fillStyle = palette.barkShadow;
      octx.beginPath();
      octx.moveTo(-6, 4);
      octx.quadraticCurveTo(0, 0, 6, 4);
      octx.closePath();
      octx.fill();

      octx.fillStyle = palette.gold;
      octx.beginPath();
      octx.moveTo(-4.5, 4);
      octx.lineTo(4.5, 4);
      octx.lineTo(3.6, 14);
      octx.lineTo(-3.6, 14);
      octx.closePath();
      octx.fill();

      octx.strokeStyle = palette.barkShadow;
      octx.lineWidth = 1.1;
      octx.strokeRect(-4, 4, 8, 10);
      octx.beginPath();
      octx.moveTo(0, 4);
      octx.lineTo(0, 14);
      octx.moveTo(-4, 14);
      octx.lineTo(4, 14);
      octx.lineTo(0, 17);
      octx.closePath();
      octx.stroke();
    }),
    chime: makeOrn((octx) => {
      octx.strokeStyle = palette.gold;
      octx.lineWidth = 1.2;
      octx.beginPath();
      octx.arc(0, 0, 2.2, 0, Math.PI * 2);
      octx.stroke();

      octx.fillStyle = palette.gold;
      octx.beginPath();
      octx.arc(0, 6, 5.5, 0.25 * Math.PI, 1.75 * Math.PI, false);
      octx.arc(1.8, 6, 4.3, 1.65 * Math.PI, 0.35 * Math.PI, true);
      octx.closePath();
      octx.fill();

      const chimes = [
        { dx: -4.2, len: 12, col: palette.celestial },
        { dx: 0, len: 16, col: palette.goldAccent },
        { dx: 4.2, len: 11, col: palette.celestialAccent }
      ];
      for (const ch of chimes) {
        octx.beginPath();
        octx.moveTo(ch.dx, 10);
        octx.lineTo(ch.dx, 10 + ch.len);
        octx.strokeStyle = palette.barkRim;
        octx.lineWidth = 0.7;
        octx.stroke();

        const cy = 10 + ch.len;
        octx.fillStyle = ch.col;
        octx.beginPath();
        octx.moveTo(ch.dx, cy - 3);
        octx.lineTo(ch.dx + 2.3, cy);
        octx.lineTo(ch.dx, cy + 4);
        octx.lineTo(ch.dx - 2.3, cy);
        octx.closePath();
        octx.fill();
      }
    }),
    dreamcatcher: makeOrn((octx) => {
      octx.strokeStyle = palette.nearBark;
      octx.lineWidth = 1.4;
      octx.beginPath();
      octx.arc(0, 7, 6.2, 0, Math.PI * 2);
      octx.stroke();

      octx.strokeStyle = palette.gold;
      octx.lineWidth = 0.65;
      octx.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI;
        octx.moveTo(Math.cos(a) * 5.8, 7 + Math.sin(a) * 5.8);
        octx.lineTo(-Math.cos(a) * 5.8, 7 - Math.sin(a) * 5.8);
      }
      octx.stroke();
      octx.fillStyle = palette.celestial;
      octx.beginPath();
      octx.arc(0, 7, 1.4, 0, Math.PI * 2);
      octx.fill();

      const feathers = [
        { dx: -4, len: 10, col: palette.goldAccent, tilt: 0.14 },
        { dx: 0, len: 13, col: palette.rose, tilt: 0 },
        { dx: 4, len: 10, col: palette.celestialAccent, tilt: -0.14 }
      ];
      for (const fe of feathers) {
        octx.save();
        octx.translate(fe.dx, 13);
        octx.rotate(fe.tilt);
        octx.beginPath();
        octx.moveTo(0, 0);
        octx.quadraticCurveTo(-2.2, fe.len * 0.5, 0, fe.len);
        octx.quadraticCurveTo(2.2, fe.len * 0.5, 0, 0);
        octx.fillStyle = fe.col;
        octx.fill();
        octx.restore();
      }
    })
  };

  const darkDeer = mixHex(palette.deerBody, palette.barkShadow, 0.35);
  assets.deerCoatGrad = ctx.createLinearGradient(0, -55, 0, -30);
  assets.deerCoatGrad.addColorStop(0, darkDeer);
  assets.deerCoatGrad.addColorStop(0.55, palette.deerBody);
  assets.deerCoatGrad.addColorStop(1, palette.deerBelly);

  assets.deerNeckGrad = ctx.createLinearGradient(-4, -10, 18, 4);
  assets.deerNeckGrad.addColorStop(0, darkDeer);
  assets.deerNeckGrad.addColorStop(0.65, palette.deerBody);
  assets.deerNeckGrad.addColorStop(1, palette.deerBelly);

  assets.fernStamps = [];
  for (let k = 0; k < 4; k++) {
    const fronds = 3 + (k % 3);
    const refLen = 44;
    const { canvas: fc, ctx: fctx } = createSpriteCanvas(128, 96);
    if (!fctx) continue;
    const ox = 64;
    const oy = 84;
    fctx.setTransform(1, 0, 0, 1, ox, oy);
    fctx.strokeStyle = palette.leafMoss;
    fctx.lineWidth = 1.3;
    for (let f = 0; f < fronds; f++) {
      const frac = fronds === 1 ? 0.5 : f / (fronds - 1);
      const fAngle = -Math.PI / 2 + (frac - 0.5) * 1.15 + (k % 2 === 0 ? 1 : -1) * 0.05;
      const flen = refLen * (0.85 + (f % 2) * 0.2);
      const tipX = Math.cos(fAngle) * flen;
      const tipY = Math.sin(fAngle) * flen;
      fctx.globalAlpha = 1;
      fctx.beginPath();
      fctx.moveTo(0, 0);
      fctx.quadraticCurveTo(Math.cos(fAngle) * flen * 0.4, Math.sin(fAngle) * flen * 0.65, tipX, tipY);
      fctx.stroke();
      const pairs = 5;
      for (let p = 1; p <= pairs; p++) {
        const t = p / (pairs + 1);
        const px = tipX * t;
        const py = tipY * t;
        const lsize = flen * 0.26 * (1 - t * 0.55);
        const lw = lsize * 1.15;
        const lh = lsize * 0.7;
        for (const [sign, sIdx] of [[-1, 0], [1, 1]] as const) {
          const st = assets.leafStamps[sIdx % assets.leafStamps.length];
          if (st) {
            fctx.save();
            fctx.translate(px, py);
            fctx.rotate(fAngle + sign * 0.85);
            fctx.globalAlpha = 0.78;
            fctx.drawImage(st, -2, -lh * 0.5, lw, lh);
            fctx.restore();
          }
        }
      }
    }
    assets.fernStamps.push({ canvas: fc, ox, oy, w: 128, h: 96, refLen });
  }
}

/** Bakes tight bounding-box offscreen sprites for far bgTrees and depth >= 1 boughs. */
export function bakeAllSceneSprites(state: ForestState, assets: ForestAssets, palette: ForestPalette): void {
  const { width, height, dpr, isDarkTheme } = state;
  if (width <= 0 || height <= 0) return;
  releaseSceneCanvases(state);
  const subScale = Math.min(dpr, 1);

  const skyBase = isDarkTheme ? palette.bgCanvas : palette.skyMid;
  const trunkCol = mixHex(skyBase, palette.midBark, isDarkTheme ? 0.38 : 0.46);
  const farShadowCol = mixHex(trunkCol, palette.barkShadow, isDarkTheme ? 0.44 : 0.34);
  const farRimCol = mixHex(trunkCol, palette.barkRim, isDarkTheme ? 0.24 : 0.32);
  for (const t of state.bgTrees) {
    const farSideSign = t.x < width * 0.5 ? 1 : -1;
    let minX = 0;
    let maxX = 0;
    let minY = 0;
    let maxY = 0;
    const expand = (x: number, y: number, pad = 0) => {
      if (x - pad < minX) minX = x - pad;
      if (x + pad > maxX) maxX = x + pad;
      if (y - pad < minY) minY = y - pad;
      if (y + pad > maxY) maxY = y + pad;
    };

    const measureFar = (node: FarBranchNode, sx: number, sy: number, pAngle: number) => {
      const ang = pAngle + node.relAngle;
      const ex = sx + Math.cos(ang) * node.length;
      const ey = sy + Math.sin(ang) * node.length;
      const perpX = -Math.sin(ang);
      const perpY = Math.cos(ang);
      const cxN = (sx + ex) * 0.5 + perpX * node.length * node.curve;
      const cyN = (sy + ey) * 0.5 + perpY * node.length * node.curve;
      expand(sx, sy, node.thickness);
      expand(cxN, cyN, node.thickness);
      expand(ex, ey, node.thickness);
      for (const ch of node.children) {
        const att = computeChildAttachment(sx, sy, cxN, cyN, ex, ey, node.thickness, ch.attachT, ch.relAngle, ch.attachT >= 0.97);
        measureFar(ch, att.x, att.y, att.parentAngle);
      }
      for (const bl of node.blobs) {
        const u = 1 - bl.t;
        const bx = u * u * sx + 2 * u * bl.t * cxN + bl.t * bl.t * ex + bl.dx;
        const by = u * u * sy + 2 * u * bl.t * cyN + bl.t * bl.t * ey + bl.dy;
        expand(bx, by, (bl.rx + bl.ry) * 0.72);
      }
    };

    measureFar(t.root, 0, 0, t.baseAngle);
    const pad = 20;
    const w = Math.max(8, Math.ceil(maxX - minX + pad * 2));
    const h = Math.max(8, Math.ceil(maxY - minY + pad * 2));
    const ox = -minX + pad;
    const oy = -minY + pad;
    const { canvas: mc, ctx: mctx } = createSpriteCanvas(Math.round(w * subScale), Math.round(h * subScale));
    if (!mctx) continue;
    mctx.setTransform(subScale, 0, 0, subScale, ox * subScale, oy * subScale);

    const renderFar = (node: FarBranchNode, sx: number, sy: number, pAngle: number) => {
      const ang = pAngle + node.relAngle;
      const ex = sx + Math.cos(ang) * node.length;
      const ey = sy + Math.sin(ang) * node.length;
      const perpX = -Math.sin(ang);
      const perpY = Math.cos(ang);
      const cxN = (sx + ex) * 0.5 + perpX * node.length * node.curve;
      const cyN = (sy + ey) * 0.5 + perpY * node.length * node.curve;
      const r0 = node.thickness * 0.5;
      const r1 = Math.max(0.6, node.thickness * 0.26);
      mctx.beginPath();
      mctx.moveTo(sx - perpX * r0, sy - perpY * r0);
      mctx.quadraticCurveTo(cxN - perpX * ((r0 + r1) * 0.5), cyN - perpY * ((r0 + r1) * 0.5), ex - perpX * r1, ey - perpY * r1);
      mctx.lineTo(ex + perpX * r1, ey + perpY * r1);
      mctx.quadraticCurveTo(cxN + perpX * ((r0 + r1) * 0.5), cyN + perpY * ((r0 + r1) * 0.5), sx + perpX * r0, sy + perpY * r0);
      mctx.closePath();
      if (node.depth === 0) {
        const fg = mctx.createLinearGradient(
          cxN - perpX * r0 * farSideSign,
          cyN - perpY * r0 * farSideSign,
          cxN + perpX * r0 * farSideSign,
          cyN + perpY * r0 * farSideSign
        );
        fg.addColorStop(0, farShadowCol);
        fg.addColorStop(0.58, trunkCol);
        fg.addColorStop(1, farRimCol);
        mctx.fillStyle = fg;
      } else {
        mctx.fillStyle = trunkCol;
      }
      mctx.fill();

      // Subtle bark ridge depth line on far trunks so distant silhouettes read gently wooden
      if (node.depth === 0 && node.thickness >= 7) {
        mctx.save();
        mctx.beginPath();
        mctx.moveTo(sx - perpX * r0 * 0.22 * farSideSign, sy - perpY * r0 * 0.22 * farSideSign);
        mctx.quadraticCurveTo(
          cxN - perpX * r0 * 0.14 * farSideSign,
          cyN - perpY * r0 * 0.14 * farSideSign,
          ex - perpX * r1 * 0.12 * farSideSign,
          ey - perpY * r1 * 0.12 * farSideSign
        );
        mctx.strokeStyle = farShadowCol;
        mctx.lineWidth = Math.max(0.8, node.thickness * 0.11);
        mctx.globalAlpha = 0.42;
        mctx.stroke();
        mctx.restore();
      }

      for (const ch of node.children) {
        const att = computeChildAttachment(sx, sy, cxN, cyN, ex, ey, node.thickness, ch.attachT, ch.relAngle, ch.attachT >= 0.97);
        renderFar(ch, att.x, att.y, att.parentAngle);
      }
      for (let bi = 0; bi < node.blobs.length; bi++) {
        const bl = node.blobs[bi];
        const u = 1 - bl.t;
        const bx = u * u * sx + 2 * u * bl.t * cxN + bl.t * bl.t * ex + bl.dx;
        const by = u * u * sy + 2 * u * bl.t * cyN + bl.t * bl.t * ey + bl.dy;
        const fStamp = assets.farClusterStamps[(bl.stampIdx ?? bi) % assets.farClusterStamps.length];
        if (fStamp) {
          const fsz = (bl.rx + bl.ry) * 1.35;
          mctx.save();
          mctx.translate(bx, by);
          mctx.rotate(bl.rot || 0);
          mctx.scale(bl.flipX || 1, 1);
          mctx.drawImage(fStamp, -fsz * 0.5, -fsz * 0.5, fsz, fsz);
          mctx.restore();
        }
      }
    };

    renderFar(t.root, 0, 0, t.baseAngle);
    const fAng = t.baseAngle + t.root.relAngle;
    const fEx = Math.cos(fAng) * t.root.length;
    const fEy = Math.sin(fAng) * t.root.length;
    const fCx = fEx * 0.5 - Math.sin(fAng) * t.root.length * t.root.curve;
    const fCy = fEy * 0.5 + Math.cos(fAng) * t.root.length * t.root.curve;
    const fu = 0.8;
    const ft = 0.2;
    const fPx = 2 * fu * ft * fCx + ft * ft * fEx;
    const fPy = 2 * fu * ft * fCy + ft * ft * fEy;
    const fProbeX = Math.max(0, Math.min(mc.width - 1, Math.round((ox + fPx) * subScale)));
    const fProbeY = Math.max(0, Math.min(mc.height - 1, Math.round((oy + fPy) * subScale)));
    t.sprite = { canvas: mc, ox, oy, w, h, probeX: fProbeX, probeY: fProbeY };
  }

  const renderBranchStatic = (
    bctx: CanvasRenderingContext2D,
    tree: MainTree,
    branch: BranchNode,
    sx: number,
    sy: number,
    pAngle: number,
    isRootNode: boolean,
    depthAlphaOverride: number
  ) => {
    const sideSign = tree.x < width * 0.5 ? 1 : -1;
    const ang = isRootNode ? 0 : pAngle + branch.relAngle;
    const ex = sx + Math.cos(ang) * branch.length;
    const ey = sy + Math.sin(ang) * branch.length;
    const perpX = -Math.sin(ang);
    const perpY = Math.cos(ang);
    const cxB = (sx + ex) * 0.5 + perpX * branch.length * branch.curve;
    const cyB = (sy + ey) * 0.5 + perpY * branch.length * branch.curve;

    renderWoodSegment({
      ctx: bctx,
      branch,
      species: tree.species,
      layer: tree.layer,
      roots: tree.roots,
      sx,
      sy,
      ang,
      sideSign,
      palette,
      isDarkTheme,
      alpha: depthAlphaOverride
    });

    for (const sp of branch.bareSpurs) {
      const g = computeSpurGeometry(branch, sx, sy, ang, sp);
      drawWoodSpur(bctx, tree, g, palette, isDarkTheme, depthAlphaOverride);

      for (const [lx, ly, la, ls, lsi] of [
        [g.fx, g.fy, g.fa - 0.35, 10 * sp.ornScale, sp.leafStamp],
        [g.ftx, g.fty, g.fa + 0.25, 9 * sp.ornScale, (sp.leafStamp + 2) % 6]
      ] as const) {
        const lst = assets.leafStamps[lsi % assets.leafStamps.length];
        if (lst) {
          bctx.save();
          bctx.translate(lx, ly);
          bctx.rotate(la);
          bctx.globalAlpha = depthAlphaOverride * 0.85;
          bctx.drawImage(lst, -2, -ls * 0.35, ls * 1.15, ls * 0.7);
          bctx.restore();
        }
      }
    }

    for (const vine of branch.vines) {
      const u = 1 - vine.t;
      const vx = u * u * sx + 2 * u * vine.t * cxB + vine.t * vine.t * ex;
      const vy = u * u * sy + 2 * u * vine.t * cyB + vine.t * vine.t * ey;
      bctx.beginPath();
      bctx.moveTo(vx, vy);
      bctx.quadraticCurveTo(vx, vy + vine.len * 0.55, vx, vy + vine.len);
      bctx.strokeStyle = palette.forestMoss;
      bctx.lineWidth = 1.4;
      bctx.globalAlpha = depthAlphaOverride * 0.72;
      bctx.stroke();
    }

    for (const ch of branch.children) {
      const att = computeChildAttachment(sx, sy, cxB, cyB, ex, ey, branch.thickness, ch.attachT, ch.relAngle, ch.isLeader);
      renderBranchStatic(bctx, tree, ch, att.x, att.y, att.parentAngle, false, depthAlphaOverride);
    }

    for (const pb of branch.padBlobs) {
      const u = 1 - pb.t;
      const bx = u * u * sx + 2 * u * pb.t * cxB + pb.t * pb.t * ex + pb.dx;
      const by = u * u * sy + 2 * u * pb.t * cyB + pb.t * pb.t * ey + pb.dy;
      const cStamp = assets.clusterStamps[pb.stampIdx % assets.clusterStamps.length];
      if (cStamp) {
        const sz = pb.size;
        bctx.save();
        bctx.translate(bx, by);
        bctx.rotate(ang + Math.PI * 0.5 + (pb.rot || 0));
        bctx.scale(pb.flipX || 1, 1);
        bctx.globalAlpha = depthAlphaOverride * 0.82;
        bctx.drawImage(cStamp, -sz * 0.5, -sz * 0.5, sz, sz);
        bctx.restore();
      }
    }

    for (const lf of branch.leaves) {
      const u = 1 - lf.t;
      const lx = u * u * sx + 2 * u * lf.t * cxB + lf.t * lf.t * ex + (lf.ox || 0);
      const ly = u * u * sy + 2 * u * lf.t * cyB + lf.t * lf.t * ey + (lf.oy || 0);
      const stamp = assets.leafStamps[lf.stampIdx % assets.leafStamps.length];
      if (stamp) {
        const lw = lf.size * 1.15;
        const lh = lf.size * 0.7;
        bctx.save();
        bctx.translate(lx, ly);
        bctx.rotate(ang + lf.angle);
        bctx.globalAlpha = depthAlphaOverride * (0.74 + lf.shade * 0.24);
        bctx.drawImage(stamp, -2, -lh * 0.5, lw, lh);
        bctx.restore();
      }
    }
  };

  const trunkScale = Math.min(2, Math.max(dpr, width < 700 ? 1.25 : 1.75));
  for (const tree of state.mainTrees) {
    // Bake high-detail realistic wooden trunk + buttress roots + static spurs once per resize/theme
    const trunk = tree.root;
    const tAng = tree.baseAngle;
    const tex = Math.cos(tAng) * trunk.length;
    const tey = Math.sin(tAng) * trunk.length;
    const tPerpX = -Math.sin(tAng);
    const tPerpY = Math.cos(tAng);
    const tcx = tex * 0.5 + tPerpX * trunk.length * trunk.curve;
    const tcy = tey * 0.5 + tPerpY * trunk.length * trunk.curve;

    let tMinX = 0;
    let tMaxX = 0;
    let tMinY = 0;
    let tMaxY = 0;
    const expandT = (x: number, y: number, pad = 0) => {
      if (x - pad < tMinX) tMinX = x - pad;
      if (x + pad > tMaxX) tMaxX = x + pad;
      if (y - pad < tMinY) tMinY = y - pad;
      if (y + pad > tMaxY) tMaxY = y + pad;
    };

    expandT(0, 4, trunk.thickness * 1.55 + 10);
    expandT(tcx, tcy, trunk.thickness * 0.9);
    expandT(tex, tey, trunk.thickness * 0.8);
    for (const rt of tree.roots) {
      expandT(rt.dx * 1.26, rt.dy + 6, rt.spread + 10);
    }
    for (const sp of trunk.bareSpurs) {
      const g = computeSpurGeometry(trunk, 0, 0, tAng, sp);
      expandT(g.sx, g.sy, 14);
      expandT(g.tx, g.ty, 14);
      expandT(g.fx, g.fy, 16);
      expandT(g.ftx, g.fty, 16);
    }

    const tPad = 18;
    const tw = Math.max(16, Math.ceil(tMaxX - tMinX + tPad * 2));
    const th = Math.max(16, Math.ceil(tMaxY - tMinY + tPad * 2));
    const tox = -tMinX + tPad;
    const toy = -tMinY + tPad;
    const { canvas: tc, ctx: tctx } = createSpriteCanvas(Math.round(tw * trunkScale), Math.round(th * trunkScale));
    if (tctx) {
      tctx.setTransform(trunkScale, 0, 0, trunkScale, tox * trunkScale, toy * trunkScale);
      const sideSign = tree.x < width * 0.5 ? 1 : -1;
      renderWoodSegment({
        ctx: tctx,
        branch: trunk,
        species: tree.species,
        layer: tree.layer,
        roots: tree.roots,
        sx: 0,
        sy: 0,
        ang: tAng,
        sideSign,
        palette,
        isDarkTheme,
        alpha: 1
      });

      for (const sp of trunk.bareSpurs) {
        const g = computeSpurGeometry(trunk, 0, 0, tAng, sp);
        drawWoodSpur(tctx, tree, g, palette, isDarkTheme, 1);
        for (const [lx, ly, la, ls, lsi] of [
          [g.fx, g.fy, g.fa - 0.35, 10 * sp.ornScale, sp.leafStamp],
          [g.ftx, g.fty, g.fa + 0.25, 9 * sp.ornScale, (sp.leafStamp + 2) % 6]
        ] as const) {
          const lst = assets.leafStamps[lsi % assets.leafStamps.length];
          if (lst) {
            tctx.save();
            tctx.translate(lx, ly);
            tctx.rotate(la);
            tctx.globalAlpha = 0.85;
            tctx.drawImage(lst, -2, -ls * 0.35, ls * 1.15, ls * 0.7);
            tctx.restore();
          }
        }
      }

      const pu = 0.8;
      const pt = 0.2;
      const pxLocal = 2 * pu * pt * tcx + pt * pt * tex;
      const pyLocal = 2 * pu * pt * tcy + pt * pt * tey;
      const probeX = Math.max(0, Math.min(tc.width - 1, Math.round((tox + pxLocal) * trunkScale)));
      const probeY = Math.max(0, Math.min(tc.height - 1, Math.round((toy + pyLocal) * trunkScale)));
      tree.trunkSprite = { canvas: tc, ox: tox, oy: toy, w: tw, h: th, probeX, probeY };
    }

    for (const b1 of tree.root.children) {
      let minX = 0;
      let maxX = 0;
      let minY = 0;
      let maxY = 0;
      const expand = (x: number, y: number, pad = 0) => {
        if (x - pad < minX) minX = x - pad;
        if (x + pad > maxX) maxX = x + pad;
        if (y - pad < minY) minY = y - pad;
        if (y + pad > maxY) maxY = y + pad;
      };

      const measureSub = (br: BranchNode, sx: number, sy: number, pAngle: number, isRootSub: boolean) => {
        const ang = isRootSub ? 0 : pAngle + br.relAngle;
        const ex = sx + Math.cos(ang) * br.length;
        const ey = sy + Math.sin(ang) * br.length;
        const perpX = -Math.sin(ang);
        const perpY = Math.cos(ang);
        const cx = (sx + ex) * 0.5 + perpX * br.length * br.curve;
        const cy = (sy + ey) * 0.5 + perpY * br.length * br.curve;
        expand(sx, sy, br.thickness);
        expand(cx, cy, br.thickness);
        expand(ex, ey, br.thickness);
        for (const ch of br.children) {
          const att = computeChildAttachment(sx, sy, cx, cy, ex, ey, br.thickness, ch.attachT, ch.relAngle, ch.isLeader);
          measureSub(ch, att.x, att.y, att.parentAngle, false);
        }
        for (const pb of br.padBlobs) {
          const u = 1 - pb.t;
          const bx = u * u * sx + 2 * u * pb.t * cx + pb.t * pb.t * ex + pb.dx;
          const by = u * u * sy + 2 * u * pb.t * cy + pb.t * pb.t * ey + pb.dy;
          expand(bx, by, pb.size * 0.72);
        }
        for (const lf of br.leaves) {
          const u = 1 - lf.t;
          const lx = u * u * sx + 2 * u * lf.t * cx + lf.t * lf.t * ex + (lf.ox || 0);
          const ly = u * u * sy + 2 * u * lf.t * cy + lf.t * lf.t * ey + (lf.oy || 0);
          expand(lx, ly, lf.size * 1.25);
        }
      };

      measureSub(b1, 0, 0, 0, true);
      const pad = 22;
      const w = Math.max(8, Math.ceil(maxX - minX + pad * 2));
      const h = Math.max(8, Math.ceil(maxY - minY + pad * 2));
      const ox = -minX + pad;
      const oy = -minY + pad;
      const { canvas: sc, ctx: sctx } = createSpriteCanvas(Math.round(w * subScale), Math.round(h * subScale));
      if (!sctx) continue;
      sctx.setTransform(subScale, 0, 0, subScale, ox * subScale, oy * subScale);
      renderBranchStatic(sctx, tree, b1, 0, 0, 0, true, 1);
      const bu = 0.85;
      const bt = 0.15;
      const bCx = b1.length * 0.5;
      const bCy = b1.length * b1.curve;
      const bPx = 2 * bu * bt * bCx + bt * bt * b1.length;
      const bPy = 2 * bu * bt * bCy;
      const probeX = Math.max(0, Math.min(sc.width - 1, Math.round((ox + bPx) * subScale)));
      const probeY = Math.max(0, Math.min(sc.height - 1, Math.round((oy + bPy) * subScale)));
      b1.boughSprite = { canvas: sc, ox, oy, w, h, probeX, probeY };
    }
  }
}

/** Fast stamped botanical leaf drawing using direct setTransform (zero save/restore). */
export function drawLeafStamp(
  ctx: CanvasRenderingContext2D,
  dpr: number,
  assets: ForestAssets,
  x: number,
  y: number,
  angle: number,
  size: number,
  stampIdx: number,
  alpha: number
): void {
  const stamp = assets.leafStamps[stampIdx % assets.leafStamps.length];
  if (!stamp) return;
  const w = size * 1.15;
  const h = size * 0.7;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  ctx.setTransform(cos * dpr, sin * dpr, -sin * dpr, cos * dpr, x * dpr, y * dpr);
  ctx.globalAlpha = alpha;
  ctx.drawImage(stamp, -2, -h * 0.5, w, h);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/** Draws a vector leaf for drifting shed leaves. */
export function drawLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  aspect: number,
  fillCol: string,
  rimCol: string,
  alpha: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;

  const w = size * aspect;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(size * 0.45, -w, size, 0);
  ctx.quadraticCurveTo(size * 0.45, w, 0, 0);
  ctx.fillStyle = fillCol;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(size * 0.1, 0);
  ctx.quadraticCurveTo(size * 0.48, -w * 0.85, size * 0.94, 0);
  ctx.strokeStyle = rimCol;
  ctx.lineWidth = 0.75;
  ctx.stroke();

  ctx.restore();
}
