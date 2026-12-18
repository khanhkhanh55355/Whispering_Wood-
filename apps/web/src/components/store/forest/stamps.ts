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

function makeGlowSprite(hex: string, innerAlpha = 0.85, midAlpha = 0.34, size = 64): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const gctx = c.getContext("2d");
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

/** Pre-renders shared offscreen botanical, sky, glow, flower, fern and ornament stamps once per theme. */
export function buildForestAssets(ctx: CanvasRenderingContext2D, palette: ForestPalette, isDark: boolean, assets: ForestAssets): void {
  assets.leafStamps = [];
  assets.clusterStamps = [];
  assets.farClusterStamps = [];

  const leafDefs = [
    { base: palette.leafEmerald, tip: palette.leafSage, rim: palette.leafRim, shape: "serrated" },
    { base: palette.leafMoss, tip: palette.leafSage, rim: palette.leafRim, shape: "lance" },
    { base: palette.leafSage, tip: palette.celestialAccent, rim: palette.celestial, shape: "curved" },
    { base: palette.leafEmerald, tip: palette.leafMoss, rim: palette.leafRim, shape: "oak" },
    { base: palette.leafMoss, tip: palette.leafOlive, rim: palette.leafRim, shape: "serrated" },
    { base: palette.leafOlive, tip: mixHex(palette.leafOlive, palette.gold, 0.38), rim: palette.leafRim, shape: "curved" }
  ];

  for (const def of leafDefs) {
    const c = document.createElement("canvas");
    c.width = 58;
    c.height = 36;
    const lctx = c.getContext("2d");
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
    const cc = document.createElement("canvas");
    cc.width = 128;
    cc.height = 128;
    const cctx = cc.getContext("2d");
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
    const fc = document.createElement("canvas");
    fc.width = 128;
    fc.height = 128;
    const fctx = fc.getContext("2d");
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
    const mc = document.createElement("canvas");
    mc.width = 360;
    mc.height = 140;
    const mctx = mc.getContext("2d");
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

  const ms = document.createElement("canvas");
  ms.width = 160;
  ms.height = 160;
  const mctx = ms.getContext("2d");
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
  const bc = document.createElement("canvas");
  bc.width = 160;
  bc.height = 512;
  const bctx = bc.getContext("2d");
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
      const fc = document.createElement("canvas");
      fc.width = 48;
      fc.height = 48;
      const fctx = fc.getContext("2d");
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
    const oc = document.createElement("canvas");
    oc.width = 64;
    oc.height = 112;
    const octx = oc.getContext("2d");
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
    const fc = document.createElement("canvas");
    fc.width = 128;
    fc.height = 96;
    const fctx = fc.getContext("2d");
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
  const subScale = Math.min(dpr, 1);

  const skyBase = isDarkTheme ? palette.bgCanvas : palette.skyMid;
  const trunkCol = mixHex(skyBase, palette.midBark, isDarkTheme ? 0.38 : 0.46);
  for (const t of state.bgTrees) {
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
      for (const ch of node.children) measureFar(ch, ex, ey, ang);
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
    const mc = document.createElement("canvas");
    mc.width = Math.round(w * subScale);
    mc.height = Math.round(h * subScale);
    const mctx = mc.getContext("2d");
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
      mctx.fillStyle = trunkCol;
      mctx.fill();

      for (const ch of node.children) renderFar(ch, ex, ey, ang);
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
    t.sprite = { canvas: mc, ox, oy, w, h };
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
    const isNear = tree.layer === "near";
    const barkCol = isNear ? palette.nearBark : palette.midBark;
    const barkShadow = mixHex(barkCol, palette.barkShadow, 0.56);
    const sideSign = tree.x < width * 0.5 ? 1 : -1;
    const ang = isRootNode ? 0 : pAngle + branch.relAngle;
    const ex = sx + Math.cos(ang) * branch.length;
    const ey = sy + Math.sin(ang) * branch.length;
    const perpX = -Math.sin(ang);
    const perpY = Math.cos(ang);
    const cxB = (sx + ex) * 0.5 + perpX * branch.length * branch.curve;
    const cyB = (sy + ey) * 0.5 + perpY * branch.length * branch.curve;
    const t0 = branch.thickness * 0.5;
    const t1 = Math.max(0.45, branch.thickness * 0.28);
    const flareT0 = branch.depth === 0 ? t0 * 1.95 : t0;
    const rootCtrlX = branch.depth === 0 ? sx + (cxB - sx) * 0.5 : cxB;
    const rootCtrlY = branch.depth === 0 ? sy + (cyB - sy) * 0.5 : cyB;

    bctx.globalAlpha = depthAlphaOverride;
    bctx.beginPath();
    if (branch.depth === 0) {
      const qx = sx + Math.cos(ang) * branch.length * 0.3 + perpX * branch.length * branch.curve * 0.25;
      const qy = sy + Math.sin(ang) * branch.length * 0.3 + perpY * branch.length * branch.curve * 0.25;
      bctx.moveTo(sx - flareT0 * 1.08, sy + 6);
      bctx.quadraticCurveTo(qx - perpX * t0 * 0.94, qy - perpY * t0 * 0.94, cxB - perpX * ((t0 + t1) * 0.5), cyB - perpY * ((t0 + t1) * 0.5));
      bctx.lineTo(ex - perpX * t1, ey - perpY * t1);
      bctx.lineTo(ex + perpX * t1, ey + perpY * t1);
      bctx.lineTo(cxB + perpX * ((t0 + t1) * 0.5), cyB + perpY * ((t0 + t1) * 0.5));
      bctx.quadraticCurveTo(qx + perpX * t0 * 0.94, qy + perpY * t0 * 0.94, sx + flareT0 * 1.08, sy + 6);
    } else {
      bctx.moveTo(sx - perpX * t0, sy - perpY * t0);
      bctx.quadraticCurveTo(cxB - perpX * ((t0 + t1) * 0.5), cyB - perpY * ((t0 + t1) * 0.5), ex - perpX * t1, ey - perpY * t1);
      bctx.lineTo(ex + perpX * t1, ey + perpY * t1);
      bctx.quadraticCurveTo(cxB + perpX * ((t0 + t1) * 0.5), cyB + perpY * ((t0 + t1) * 0.5), sx + perpX * t0, sy + perpY * t0);
    }
    bctx.closePath();
    bctx.fillStyle = barkCol;
    bctx.fill();

    if (branch.depth === 0) {
      bctx.beginPath();
      bctx.moveTo(sx - t0 * 0.22, sy - branch.length * 0.2);
      bctx.quadraticCurveTo(sx - t0 * 0.36, sy - 4, sx - flareT0 * 0.62, sy + 6);
      bctx.lineTo(sx - flareT0 * 0.2, sy + 6);
      bctx.quadraticCurveTo(sx - t0 * 0.14, sy - 6, sx - t0 * 0.22, sy - branch.length * 0.2);
      bctx.fillStyle = barkShadow;
      bctx.globalAlpha = depthAlphaOverride * 0.42;
      bctx.fill();
    }

    if (branch.depth <= 2) {
      const baseSy = branch.depth === 0 ? sy + 6 : sy - perpY * flareT0 * sideSign * 0.72;
      const baseSx = branch.depth === 0 ? sx - flareT0 * sideSign * 0.78 : sx - perpX * flareT0 * sideSign * 0.72;
      bctx.beginPath();
      bctx.moveTo(baseSx, baseSy);
      bctx.quadraticCurveTo(rootCtrlX - perpX * ((t0 + t1) * 0.4) * sideSign, rootCtrlY - perpY * ((t0 + t1) * 0.4) * sideSign, ex - perpX * t1 * sideSign * 0.78, ey - perpY * t1 * sideSign * 0.78);
      bctx.strokeStyle = barkShadow;
      bctx.lineWidth = Math.max(1.1, branch.thickness * 0.28);
      bctx.globalAlpha = depthAlphaOverride * 0.62;
      bctx.stroke();

      const rimSy = branch.depth === 0 ? sy + 6 : sy + perpY * flareT0 * sideSign * 0.82;
      const rimSx = branch.depth === 0 ? sx + flareT0 * sideSign * 0.88 : sx + perpX * flareT0 * sideSign * 0.82;
      bctx.beginPath();
      bctx.moveTo(rimSx, rimSy);
      bctx.quadraticCurveTo(rootCtrlX + perpX * ((t0 + t1) * 0.44) * sideSign, rootCtrlY + perpY * ((t0 + t1) * 0.44) * sideSign, ex + perpX * t1 * sideSign * 0.88, ey + perpY * t1 * sideSign * 0.88);
      bctx.strokeStyle = palette.barkRim;
      bctx.lineWidth = branch.depth === 0 ? 1.5 : 0.9;
      bctx.globalAlpha = depthAlphaOverride * 0.48;
      bctx.stroke();
    }

    for (const st of branch.barkStreaks) {
      const p0x = (1 - st.t0) * (1 - st.t0) * sx + 2 * (1 - st.t0) * st.t0 * cxB + st.t0 * st.t0 * ex + perpX * branch.thickness * st.offset;
      const p0y = (1 - st.t0) * (1 - st.t0) * sy + 2 * (1 - st.t0) * st.t0 * cyB + st.t0 * st.t0 * ey + perpY * branch.thickness * st.offset;
      const p1x = (1 - st.t1) * (1 - st.t1) * sx + 2 * (1 - st.t1) * st.t1 * cxB + st.t1 * st.t1 * ex + perpX * branch.thickness * st.offset * 0.6;
      const p1y = (1 - st.t1) * (1 - st.t1) * sy + 2 * (1 - st.t1) * st.t1 * cyB + st.t1 * st.t1 * ey + perpY * branch.thickness * st.offset * 0.6;
      bctx.beginPath();
      bctx.moveTo(p0x, p0y);
      bctx.lineTo(p1x, p1y);
      bctx.strokeStyle = barkShadow;
      bctx.lineWidth = 0.9;
      bctx.globalAlpha = depthAlphaOverride * 0.4;
      bctx.stroke();
    }

    for (const mp of branch.mossPatches) {
      const mt = mp.t;
      const mx = (1 - mt) * (1 - mt) * sx + 2 * (1 - mt) * mt * cxB + mt * mt * ex + perpX * t0 * 0.72 * mp.side;
      const my = (1 - mt) * (1 - mt) * sy + 2 * (1 - mt) * mt * cyB + mt * mt * ey + perpY * t0 * 0.72 * mp.side;
      const stamp = assets.leafStamps[1 % assets.leafStamps.length];
      if (stamp) {
        const sz = Math.max(7, t0 * 0.9);
        bctx.save();
        bctx.translate(mx, my);
        bctx.rotate(ang + mp.side * 0.3);
        bctx.globalAlpha = depthAlphaOverride * 0.65;
        bctx.drawImage(stamp, -2, -sz * 0.35, sz * 1.15, sz * 0.7);
        bctx.restore();
      }
    }

    for (const sp of branch.bareSpurs) {
      const u = 1 - sp.t;
      const spx = u * u * sx + 2 * u * sp.t * cxB + sp.t * sp.t * ex;
      const spy = u * u * sy + 2 * u * sp.t * cyB + sp.t * sp.t * ey;
      const sa = ang + sp.angle;
      const tx = spx + Math.cos(sa) * sp.len;
      const ty = spy + Math.sin(sa) * sp.len;
      const mcx = (spx + tx) * 0.5;
      const mcy = (spy + ty) * 0.5 + 4;
      const spPerpX = -Math.sin(sa);
      const spPerpY = Math.cos(sa);
      const st0 = Math.max(1.4, branch.thickness * 0.14);

      bctx.beginPath();
      bctx.moveTo(spx - spPerpX * st0, spy - spPerpY * st0);
      bctx.quadraticCurveTo(mcx - spPerpX * st0 * 0.5, mcy - spPerpY * st0 * 0.5, tx, ty);
      bctx.quadraticCurveTo(mcx + spPerpX * st0 * 0.5, mcy + spPerpY * st0 * 0.5, spx + spPerpX * st0, spy + spPerpY * st0);
      bctx.closePath();
      bctx.fillStyle = barkCol;
      bctx.globalAlpha = depthAlphaOverride;
      bctx.fill();

      const fu = 1 - sp.forkT;
      const fx = fu * fu * spx + 2 * fu * sp.forkT * mcx + sp.forkT * sp.forkT * tx;
      const fy = fu * fu * spy + 2 * fu * sp.forkT * mcy + sp.forkT * sp.forkT * ty;
      const fa = sa + sp.forkAngle;
      const ftx = fx + Math.cos(fa) * sp.len * 0.42;
      const fty = fy + Math.sin(fa) * sp.len * 0.42;
      bctx.beginPath();
      bctx.moveTo(fx, fy);
      bctx.lineTo(ftx, fty);
      bctx.strokeStyle = barkCol;
      bctx.lineWidth = Math.max(1.0, st0 * 0.75);
      bctx.lineCap = "round";
      bctx.stroke();

      for (const [lx, ly, la, ls, lsi] of [
        [fx, fy, fa - 0.35, 10 * sp.ornScale, sp.leafStamp],
        [ftx, fty, fa + 0.25, 9 * sp.ornScale, (sp.leafStamp + 2) % 6]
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

      if (sp.hasOrnament) {
        const hu = 1 - sp.hangFrac;
        const hx = hu * hu * spx + 2 * hu * sp.hangFrac * mcx + sp.hangFrac * sp.hangFrac * tx;
        const hy = hu * hu * spy + 2 * hu * sp.hangFrac * mcy + sp.hangFrac * sp.hangFrac * ty;
        bctx.save();
        bctx.translate(hx, hy);
        bctx.globalAlpha = depthAlphaOverride;
        bctx.beginPath();
        bctx.moveTo(0, 0);
        bctx.lineTo(0, sp.cordLen);
        bctx.strokeStyle = palette.barkRim;
        bctx.lineWidth = 1.0;
        bctx.stroke();
        bctx.translate(0, sp.cordLen);
        bctx.scale(sp.ornScale, sp.ornScale);
        if (isDarkTheme) {
          if (assets.glowSprites.gold) {
            bctx.globalAlpha = depthAlphaOverride * 0.58;
            bctx.drawImage(assets.glowSprites.gold, -26, 9 - 26, 52, 52);
          }
          const lantern = assets.ornamentSprites.lantern;
          if (lantern) {
            bctx.globalAlpha = depthAlphaOverride;
            bctx.drawImage(lantern.canvas, -lantern.ox, -lantern.oy, lantern.w, lantern.h);
          }
        } else {
          const os = assets.ornamentSprites[sp.lightVariant === "crystal-chime" ? "chime" : "dreamcatcher"];
          if (os) bctx.drawImage(os.canvas, -os.ox, -os.oy, os.w, os.h);
        }
        bctx.restore();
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

    for (const ch of branch.children) renderBranchStatic(bctx, tree, ch, ex, ey, ang, false, depthAlphaOverride);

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

  for (const tree of state.mainTrees) {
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
        for (const ch of br.children) measureSub(ch, ex, ey, ang, false);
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
      const sc = document.createElement("canvas");
      sc.width = Math.round(w * subScale);
      sc.height = Math.round(h * subScale);
      const sctx = sc.getContext("2d");
      if (!sctx) continue;
      sctx.setTransform(subScale, 0, 0, subScale, ox * subScale, oy * subScale);
      renderBranchStatic(sctx, tree, b1, 0, 0, 0, true, 1);
      b1.boughSprite = { canvas: sc, ox, oy, w, h };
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
