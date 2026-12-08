import type { ForestPalette, SpringState } from "./types";

const DARK_FALLBACK: ForestPalette = {
  bgCanvas: "#182B44",
  bgSurface: "#213957",
  bgElevated: "#2D4A6B",
  borderSubtle: "#3B5A7D",
  forestFar: "#1B3348",
  midBark: "#463A35",
  nearBark: "#3A2E29",
  barkShadow: "#211B19",
  barkRim: "#786557",
  forestMoss: "#2D5C54",
  leafFar: "#1E3E4A",
  leafEmerald: "#1D4744",
  leafMoss: "#295E50",
  leafSage: "#387568",
  leafOlive: "#4E6B52",
  leafRim: "#6CCBC4",
  meadowGround: "#142736",
  grassBack: "#1E414A",
  grassMid: "#285759",
  grassFront: "#36706A",
  deerBody: "#6E523F",
  deerBelly: "#B89D82",
  deerRim: "#A8BCD1",
  deerAntler: "#D6C6B2",
  gold: "#EBD58D",
  lavender: "#C8A6E3",
  rose: "#D996C8",
  celestial: "#8AC6EB",
  teal: "#6CCBC4",
  textPrimary: "#EDF2F7",
  textSecondary: "#BDCEE0"
};

const LIGHT_FALLBACK: ForestPalette = {
  bgCanvas: "#F2F4F8",
  bgSurface: "#FAFBFD",
  bgElevated: "#E8EEF5",
  borderSubtle: "#D2DCE8",
  forestFar: "#CFE0EC",
  midBark: "#7C6351",
  nearBark: "#69503E",
  barkShadow: "#4A372B",
  barkRim: "#A1856F",
  forestMoss: "#5B8B78",
  leafFar: "#C4DBDD",
  leafEmerald: "#447563",
  leafMoss: "#588C74",
  leafSage: "#72A58A",
  leafOlive: "#8B9B68",
  leafRim: "#DCE6F2",
  meadowGround: "#DDE8EA",
  grassBack: "#A7C7BE",
  grassMid: "#78A89A",
  grassFront: "#4C8777",
  deerBody: "#7B5A42",
  deerBelly: "#C9B29A",
  deerRim: "#E8EEF5",
  deerAntler: "#5C4332",
  gold: "#8C6715",
  lavender: "#7A4D9E",
  rose: "#9E4A88",
  celestial: "#25699E",
  teal: "#1E7D76",
  textPrimary: "#1E3452",
  textSecondary: "#3D5473"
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

/** Reads Moonlit Sanctuary CSS tokens from :root / [data-theme] with exact fallback tokens. */
export function readForestPalette(isDark: boolean): ForestPalette {
  const fb = isDark ? DARK_FALLBACK : LIGHT_FALLBACK;
  const cs = getComputedStyle(document.documentElement);
  const pick = (cssVar: string, fallback: string) => cs.getPropertyValue(cssVar).trim() || fallback;

  return {
    bgCanvas: pick("--bg-canvas", fb.bgCanvas),
    bgSurface: pick("--bg-surface", fb.bgSurface),
    bgElevated: pick("--bg-elevated", fb.bgElevated),
    borderSubtle: pick("--border-subtle", fb.borderSubtle),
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
    lavender: pick("--accent-lavender", fb.lavender),
    rose: pick("--accent-rose", fb.rose),
    celestial: pick("--accent-celestial", fb.celestial),
    teal: pick("--accent-teal", fb.teal),
    textPrimary: pick("--text-primary", fb.textPrimary),
    textSecondary: pick("--text-secondary", fb.textSecondary)
  };
}
