import type { ForestPalette, SpringState } from "./types";

const DARK_FALLBACK: ForestPalette = {
  bgCanvas: "#0F1419",
  bgSurface: "#161C22",
  bgElevated: "#1E262E",
  borderSubtle: "#2C3640",
  skyShade: "#0F1419",
  skyMid: "#0F1419",
  skyHorizon: "#121D26",
  sunCore: "#EAE4D7",
  sunGlow: "#D6BC83",
  sunBeam: "#88B2C9",
  forestFar: "#1B2A36",
  midBark: "#423731",
  nearBark: "#322924",
  barkShadow: "#191513",
  barkRim: "#7A695A",
  forestMoss: "#2C574E",
  leafFar: "#1C353F",
  leafEmerald: "#204B46",
  leafMoss: "#2A5C4F",
  leafSage: "#397365",
  leafOlive: "#4A684E",
  leafRim: "#88B2C9",
  meadowGround: "#121D26",
  grassBack: "#1B3A42",
  grassMid: "#265254",
  grassFront: "#336963",
  deerBody: "#705543",
  deerBelly: "#B59E86",
  deerRim: "#C7C2B6",
  deerAntler: "#D6BC83",
  gold: "#D6BC83",
  goldAccent: "#D6BC83",
  rose: "#C98DA4",
  celestial: "#88B2C9",
  celestialAccent: "#88B2C9",
  textPrimary: "#EAE4D7",
  textSecondary: "#B5B1A6"
};

const LIGHT_FALLBACK: ForestPalette = {
  bgCanvas: "#D2CBBF",
  bgSurface: "#DBD4C6",
  bgElevated: "#CCC4B4",
  borderSubtle: "#ABA18E",
  skyShade: "#8C9B94",
  skyMid: "#A8B3AA",
  skyHorizon: "#B9BDB1",
  sunCore: "#FBF1D2",
  sunGlow: "#E2BA6A",
  sunBeam: "#F0D48C",
  forestFar: "#7D9189",
  midBark: "#58473B",
  nearBark: "#44362C",
  barkShadow: "#2D231B",
  barkRim: "#D9BF8B",
  forestMoss: "#426859",
  leafFar: "#7F968C",
  leafEmerald: "#2D5446",
  leafMoss: "#3F6854",
  leafSage: "#547D67",
  leafOlive: "#6C7C4E",
  leafRim: "#F2DFAC",
  meadowGround: "#8F9E94",
  grassBack: "#708B7F",
  grassMid: "#4B7465",
  grassFront: "#315A4C",
  deerBody: "#624836",
  deerBelly: "#BDA58B",
  deerRim: "#F6E5B6",
  deerAntler: "#4A3729",
  gold: "#8A6A28",
  goldAccent: "#8A6A28",
  rose: "#8F4A66",
  celestial: "#2B5E7B",
  celestialAccent: "#2B5E7B",
  textPrimary: "#14191F",
  textSecondary: "#464A4F"
};

/** Deterministic LCG PRNG so trees keep coherent botanical structure on resize. */
export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function parseHex(hex: string): [number, number, number] {
  if (!hex || typeof hex !== "string") return [40, 60, 88];
  const clean = hex.trim().replace("#", "");
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16)
    ];
  }
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0
  ];
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function mixHex(hexA: string, hexB: string, t: number): string {
  const a = parseHex(hexA);
  const b = parseHex(hexB);
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `#${[r, g, bl].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export function stepSpring(sp: SpringState, target: number, dt: number, k = 90, c = 15): void {
  const acc = (target - sp.x) * k - sp.v * c;
  sp.v += acc * dt;
  sp.x += sp.v * dt;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function isDarkModeActive(): boolean {
  return document.documentElement.getAttribute("data-theme") !== "light";
}

/** Reads Noctra Woods CSS tokens from :root / [data-theme] with exact fallback tokens (no lavender/celestialAccent). */
export function readForestPalette(isDark: boolean): ForestPalette {
  const fb = isDark ? DARK_FALLBACK : LIGHT_FALLBACK;
  const cs = getComputedStyle(document.documentElement);
  const pick = (cssVar: string, fallback: string) => cs.getPropertyValue(cssVar).trim() || fallback;

  return {
    bgCanvas: pick("--bg-canvas", fb.bgCanvas),
    bgSurface: pick("--bg-surface", fb.bgSurface),
    bgElevated: pick("--bg-elevated", fb.bgElevated),
    borderSubtle: pick("--border-subtle", fb.borderSubtle),
    skyShade: pick("--forest-sky-shade", fb.skyShade),
    skyMid: pick("--forest-sky-mid", fb.skyMid),
    skyHorizon: pick("--forest-sky-horizon", fb.skyHorizon),
    sunCore: pick("--forest-sun-core", fb.sunCore),
    sunGlow: pick("--forest-sun-glow", fb.sunGlow),
    sunBeam: pick("--forest-sun-beam", fb.sunBeam),
    forestFar: pick("--forest-far", fb.forestFar),
    midBark: pick("--forest-mid-bark", fb.midBark),
    nearBark: pick("--forest-near-bark", fb.nearBark),
    barkShadow: pick("--forest-bark-shadow", fb.barkShadow),
    barkRim: pick("--forest-bark-rim", fb.barkRim),
    forestMoss: pick("--forest-moss", fb.forestMoss),
    leafFar: pick("--forest-leaf-far", fb.leafFar),
    leafEmerald: pick("--forest-leaf-emerald", fb.leafEmerald),
    leafMoss: pick("--forest-leaf-moss", fb.leafMoss),
    leafSage: pick("--forest-leaf-sage", fb.leafSage),
    leafOlive: pick("--forest-leaf-olive", fb.leafOlive),
    leafRim: pick("--forest-leaf-rim", fb.leafRim),
    meadowGround: pick("--meadow-ground", fb.meadowGround),
    grassBack: pick("--grass-back", fb.grassBack),
    grassMid: pick("--grass-mid", fb.grassMid),
    grassFront: pick("--grass-front", fb.grassFront),
    deerBody: pick("--deer-body", fb.deerBody),
    deerBelly: pick("--deer-belly", fb.deerBelly),
    deerRim: pick("--deer-rim", fb.deerRim),
    deerAntler: pick("--deer-antler", fb.deerAntler),
    gold: pick("--accent-gold", fb.gold),
    goldAccent: pick("--accent-gold", fb.goldAccent),
    rose: pick("--accent-rose", fb.rose),
    celestial: pick("--accent-celestial", fb.celestial),
    celestialAccent: pick("--accent-celestial", fb.celestialAccent),
    textPrimary: pick("--text-primary", fb.textPrimary),
    textSecondary: pick("--text-secondary", fb.textSecondary)
  };
}
