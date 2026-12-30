import { clamp, createRng, mixHex, rgba } from "./palette";
import type {
  BranchNode,
  ForestPalette,
  MainTree,
  TreeRootAnchor,
  TreeSpecies
} from "./types";

export interface WoodSegmentInput {
  ctx: CanvasRenderingContext2D;
  branch: BranchNode;
  species: TreeSpecies;
  layer: "mid" | "near";
  roots: TreeRootAnchor[];
  sx: number;
  sy: number;
  ang: number;
  sideSign: number;
  palette: ForestPalette;
  isDarkTheme: boolean;
  alpha: number;
}

export interface SpurGeometry {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  mcx: number;
  mcy: number;
  sa: number;
  spPerpX: number;
  spPerpY: number;
  st0: number;
  fx: number;
  fy: number;
  fa: number;
  ftx: number;
  fty: number;
  hx: number;
  hy: number;
}

interface CurveSample {
  t: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  rLeft: number;
  rRight: number;
}

interface KnotSpec {
  t: number;
  u: number;
  rx: number;
  ry: number;
  tilt: number;
}

interface WoodTones {
  base: string;
  crevice: string;
  deepShadow: string;
  midWood: string;
  warmPlate: string;
  darkPlate: string;
  litWood: string;
  rimHighlight: string;
  ambientBounce: string;
  knotHeart: string;
  knotRim: string;
  mossDark: string;
  mossMid: string;
  mossTip: string;
  lichen: string;
}

function buildWoodTones(
  species: TreeSpecies,
  layer: "mid" | "near",
  palette: ForestPalette,
  isDarkTheme: boolean
): WoodTones {
  const isNear = layer === "near";
  const rawBark = isNear ? palette.nearBark : palette.midBark;

  // Species-specific earthy timber variation derived strictly from Noctra Woods tokens
  let base = rawBark;
  if (species === "birch") {
    base = mixHex(rawBark, palette.barkRim, isDarkTheme ? 0.22 : 0.26);
  } else if (species === "oak" || species === "twin") {
    base = mixHex(rawBark, palette.barkShadow, isDarkTheme ? 0.14 : 0.12);
  } else if (species === "willow") {
    base = mixHex(rawBark, palette.forestMoss, isDarkTheme ? 0.12 : 0.08);
  }

  const crevice = mixHex(base, palette.barkShadow, isDarkTheme ? 0.88 : 0.80);
  const deepShadow = mixHex(base, palette.barkShadow, isDarkTheme ? 0.60 : 0.50);
  const midWood = base;
  const warmPlate = mixHex(base, palette.barkRim, isDarkTheme ? 0.18 : 0.18);
  const darkPlate = mixHex(base, palette.barkShadow, isDarkTheme ? 0.38 : 0.32);
  // Matte wood lit face — stays earthy timber rather than shiny cream
  const litWood = mixHex(base, palette.barkRim, isDarkTheme ? 0.30 : 0.30);
  const rimHighlight = mixHex(
    palette.barkRim,
    isDarkTheme ? palette.textPrimary : palette.sunCore,
    isDarkTheme ? 0.16 : 0.14
  );
  const ambientBounce = mixHex(
    deepShadow,
    isDarkTheme ? palette.celestial : palette.skyHorizon,
    isDarkTheme ? 0.14 : 0.18
  );

  return {
    base,
    crevice,
    deepShadow,
    midWood,
    warmPlate,
    darkPlate,
    litWood,
    rimHighlight,
    ambientBounce,
    knotHeart: mixHex(palette.barkShadow, crevice, 0.45),
    knotRim: mixHex(warmPlate, rimHighlight, 0.38),
    mossDark: mixHex(palette.forestMoss, palette.barkShadow, 0.36),
    mossMid: palette.forestMoss,
    mossTip: mixHex(palette.leafSage, palette.leafOlive, 0.45),
    lichen: mixHex(palette.leafSage, palette.barkRim, 0.52)
  };
}

function evalCenterline(
  sx: number,
  sy: number,
  cx: number,
  cy: number,
  ex: number,
  ey: number,
  t: number
): { x: number; y: number; tx: number; ty: number; nx: number; ny: number } {
  const u = 1 - t;
  const x = u * u * sx + 2 * u * t * cx + t * t * ex;
  const y = u * u * sy + 2 * u * t * cy + t * t * ey;
  const dtx = 2 * u * (cx - sx) + 2 * t * (ex - cx);
  const dty = 2 * u * (cy - sy) + 2 * t * (ey - cy);
  const mag = Math.hypot(dtx, dty) || 1;
  const tx = dtx / mag;
  const ty = dty / mag;
  return { x, y, tx, ty, nx: -ty, ny: tx };
}

export interface ChildAttachment {
  x: number;
  y: number;
  parentAngle: number;
}

/** Computes exact parent curve point, tangent angle, and slight flank inset for a child branch at attachT. */
export function computeChildAttachment(
  sx: number,
  sy: number,
  cx: number,
  cy: number,
  ex: number,
  ey: number,
  parentThickness: number,
  attachT: number,
  childRelAngle: number,
  isLeader: boolean
): ChildAttachment {
  const t = clamp(attachT, 0.05, 1.0);
  const pt = evalCenterline(sx, sy, cx, cy, ex, ey, t);
  const parentAngle = Math.atan2(pt.ty, pt.tx);

  // Leaders continue seamlessly from the tip center; lateral limbs emerge naturally from the bark flank
  if (isLeader || t >= 0.97) {
    return { x: pt.x, y: pt.y, parentAngle };
  }

  const localHalfR = parentThickness * (0.5 - 0.22 * Math.pow(t, 0.84));
  const side = childRelAngle >= 0 ? 1 : -1;
  const inset = localHalfR * 0.28 * side;
  return {
    x: pt.x + pt.nx * inset,
    y: pt.y + pt.ny * inset,
    parentAngle
  };
}

/** Returns parent diameter at normalized position t along its tapered shaft. */
export function parentThicknessAt(parentThickness: number, t: number): number {
  return parentThickness * (1 - 0.44 * Math.pow(clamp(t, 0, 1), 0.84));
}

function sampleWoodProfile(
  branch: BranchNode,
  species: TreeSpecies,
  roots: TreeRootAnchor[],
  sx: number,
  sy: number,
  cx: number,
  cy: number,
  ex: number,
  ey: number,
  rng: () => number
): CurveSample[] {
  const isTrunk = branch.depth === 0;
  const isBough = branch.depth === 1;
  const steps = isTrunk ? 24 : isBough ? 14 : 9;
  const t0 = branch.thickness * 0.5;
  const t1 = Math.max(0.45, branch.thickness * 0.28);

  const leftRootBoost =
    isTrunk && roots[0] ? clamp(Math.abs(roots[0].dx) / Math.max(4, branch.thickness), 0.86, 1.28) : 0.94;
  const rightRootBoost =
    isTrunk && roots[1] ? clamp(Math.abs(roots[1].dx) / Math.max(4, branch.thickness), 0.86, 1.28) : 0.94;

  const roughBase = isTrunk
    ? species === "oak" || species === "twin"
      ? 0.085
      : species === "birch"
        ? 0.032
        : 0.06
    : isBough
      ? 0.044
      : 0.022;

  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  const p3 = rng() * Math.PI * 2;
  const samples: CurveSample[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pt = evalCenterline(sx, sy, cx, cy, ex, ey, t);
    // Smooth organic taper — no outward shelf at crown so boughs merge naturally
    const baseR = t0 + (t1 - t0) * Math.pow(t, 0.84);

    let rLeft = baseR;
    let rRight = baseR;

    if (isTrunk && t < 0.42) {
      const flare = Math.pow(1 - t / 0.42, 2.2);
      rLeft += t0 * flare * leftRootBoost * 0.94;
      rRight += t0 * flare * rightRootBoost * 0.94;
    }

    // Smoothly taper bark edge roughness near ends; leaders keep clean alignment
    const jointFade = Math.sin(clamp(t, 0, 1) * Math.PI);
    const amp = baseR * roughBase * jointFade;
    const waveL =
      Math.sin(t * 15.5 + p1) * 0.54 +
      Math.sin(t * 34.0 + p2) * 0.31 +
      Math.sin(t * 61.0 + p3) * 0.15;
    const waveR =
      Math.sin(t * 16.5 + p1 + 2.1) * 0.54 +
      Math.sin(t * 36.0 + p2 + 3.4) * 0.31 +
      Math.sin(t * 59.0 + p3 + 1.3) * 0.15;

    rLeft = Math.max(0.45, rLeft + waveL * amp);
    rRight = Math.max(0.45, rRight + waveR * amp);

    samples.push({ t, ...pt, rLeft, rRight });
  }
  return samples;
}

function sampleAt(samples: CurveSample[], t: number): CurveSample {
  const scaled = clamp(t, 0, 1) * (samples.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(samples.length - 1, i0 + 1);
  const f = scaled - i0;
  const a = samples[i0];
  const b = samples[i1];
  const nx = a.nx + (b.nx - a.nx) * f;
  const ny = a.ny + (b.ny - a.ny) * f;
  const nMag = Math.hypot(nx, ny) || 1;
  const tx = a.tx + (b.tx - a.tx) * f;
  const ty = a.ty + (b.ty - a.ty) * f;
  const tMag = Math.hypot(tx, ty) || 1;
  return {
    t,
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    tx: tx / tMag,
    ty: ty / tMag,
    nx: nx / nMag,
    ny: ny / nMag,
    rLeft: a.rLeft + (b.rLeft - a.rLeft) * f,
    rRight: a.rRight + (b.rRight - a.rRight) * f
  };
}

function woodPoint(s: CurveSample, u: number): { x: number; y: number } {
  const r = u < 0 ? s.rLeft * u : s.rRight * u;
  return { x: s.x + s.nx * r, y: s.y + s.ny * r };
}

function traceWoodSilhouette(
  ctx: CanvasRenderingContext2D,
  samples: CurveSample[],
  isTrunk: boolean,
  sx: number,
  sy: number
): void {
  const first = samples[0];
  const last = samples[samples.length - 1];
  ctx.beginPath();

  if (isTrunk) {
    // Organic soil skirt flaring into forest floor
    ctx.moveTo(sx - first.rLeft * 1.05, sy + 9);
    ctx.quadraticCurveTo(
      first.x - first.nx * first.rLeft * 1.02,
      first.y - first.ny * first.rLeft * 1.02 + 2,
      samples[1].x - samples[1].nx * samples[1].rLeft,
      samples[1].y - samples[1].ny * samples[1].rLeft
    );
  } else {
    // Rounded ball-and-socket base heel so every branch fork (0->1, 1->2, 2->3) merges cleanly
    ctx.moveTo(first.x - first.nx * first.rLeft, first.y - first.ny * first.rLeft);
  }

  for (let i = isTrunk ? 2 : 1; i < samples.length; i++) {
    const s = samples[i];
    ctx.lineTo(s.x - s.nx * s.rLeft, s.y - s.ny * s.rLeft);
  }

  // Compact rounded tip dome so child leaders seat seamlessly without double-alpha overlap
  const tipR = (last.rLeft + last.rRight) * 0.5;
  ctx.bezierCurveTo(
    last.x - last.nx * last.rLeft * 0.65 + last.tx * tipR * 0.36,
    last.y - last.ny * last.rLeft * 0.65 + last.ty * tipR * 0.36,
    last.x + last.nx * last.rRight * 0.65 + last.tx * tipR * 0.36,
    last.y + last.ny * last.rRight * 0.65 + last.ty * tipR * 0.36,
    last.x + last.nx * last.rRight,
    last.y + last.ny * last.rRight
  );

  for (let i = samples.length - 2; i >= (isTrunk ? 1 : 0); i--) {
    const s = samples[i];
    ctx.lineTo(s.x + s.nx * s.rRight, s.y + s.ny * s.rRight);
  }

  if (isTrunk) {
    ctx.quadraticCurveTo(
      first.x + first.nx * first.rRight * 1.02,
      first.y + first.ny * first.rRight * 1.02 + 2,
      sx + first.rRight * 1.05,
      sy + 9
    );
  } else {
    const baseR = (first.rLeft + first.rRight) * 0.5;
    ctx.bezierCurveTo(
      first.x + first.nx * first.rRight * 0.68 - first.tx * baseR * 0.38,
      first.y + first.ny * first.rRight * 0.68 - first.ty * baseR * 0.38,
      first.x - first.nx * first.rLeft * 0.68 - first.tx * baseR * 0.38,
      first.y - first.ny * first.rLeft * 0.68 - first.ty * baseR * 0.38,
      first.x - first.nx * first.rLeft,
      first.y - first.ny * first.rLeft
    );
  }

  ctx.closePath();
}

/** Pre-generates wood knot positions so bark fissures can organically deflect around them. */
function generateKnots(
  samples: CurveSample[],
  branch: BranchNode,
  species: TreeSpecies,
  rng: () => number
): KnotSpec[] {
  const isTrunk = branch.depth === 0;
  if (!isTrunk && branch.thickness < 10) return [];

  const count = isTrunk
    ? species === "oak" || species === "twin"
      ? 2 + (rng() < 0.55 ? 1 : 0)
      : 1 + (rng() < 0.45 ? 1 : 0)
    : rng() < 0.4
      ? 1
      : 0;

  const knots: KnotSpec[] = [];
  for (let k = 0; k < count; k++) {
    const kt = 0.22 + ((k + 0.28 + rng() * 0.44) / Math.max(1, count)) * 0.54;
    const ku = (rng() - 0.5) * 0.78;
    const s = sampleAt(samples, kt);
    const localR = (s.rLeft + s.rRight) * 0.5;
    const rx = clamp(localR * (0.2 + rng() * 0.11), 1.5, 6.2);
    const ry = rx * (1.55 + rng() * 0.48);
    knots.push({ t: kt, u: ku, rx, ry, tilt: (rng() - 0.5) * 0.16 });
  }
  return knots;
}

/** Draws flared organic buttress root spurs gripping the woodland floor. */
function drawButtressRoots(
  ctx: CanvasRenderingContext2D,
  roots: TreeRootAnchor[],
  samples: CurveSample[],
  sx: number,
  sy: number,
  thickness: number,
  sideSign: number,
  tones: WoodTones,
  alpha: number,
  isDarkTheme: boolean
): void {
  if (roots.length === 0) return;

  for (let idx = 0; idx < Math.min(2, roots.length); idx++) {
    const rt = roots[idx];
    const dir = rt.dx < 0 ? -1 : 1;
    const anchor = sampleAt(samples, 0.15 + idx * 0.03);
    const startPt = woodPoint(anchor, dir * 0.58);
    const tipX = sx + rt.dx * 1.2;
    const tipY = sy + rt.dy + 5;
    const midX = (startPt.x + tipX) * 0.52;
    const midY = (startPt.y + tipY) * 0.5 + 3.2;
    const rootW = Math.max(2.4, rt.spread * 0.52);
    const isLitSide = dir === sideSign;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(startPt.x, startPt.y - rootW * 0.42);
    ctx.quadraticCurveTo(midX, midY - rootW * 0.48, tipX, tipY);
    ctx.quadraticCurveTo(midX + dir * 1.5, midY + rootW * 0.38, sx + dir * thickness * 0.28, sy + 9);
    ctx.closePath();

    const rGrad = ctx.createLinearGradient(midX, midY - rootW, midX, midY + rootW);
    rGrad.addColorStop(0, isLitSide ? tones.litWood : tones.midWood);
    rGrad.addColorStop(0.58, isLitSide ? tones.midWood : tones.deepShadow);
    rGrad.addColorStop(1, tones.crevice);
    ctx.fillStyle = rGrad;
    ctx.globalAlpha = alpha * 0.94;
    ctx.fill();

    // Subtle upper root crest highlight
    ctx.beginPath();
    ctx.moveTo(startPt.x, startPt.y - rootW * 0.28);
    ctx.quadraticCurveTo(midX, midY - rootW * 0.36, tipX - dir * 3, tipY - 1);
    ctx.strokeStyle = isLitSide ? tones.rimHighlight : tones.warmPlate;
    ctx.lineWidth = Math.max(0.75, thickness * 0.05);
    ctx.lineCap = "round";
    ctx.globalAlpha = alpha * (isLitSide ? (isDarkTheme ? 0.32 : 0.38) : 0.16);
    ctx.stroke();

    // Shadowed soil-contact underside
    ctx.beginPath();
    ctx.moveTo(startPt.x - dir * 1.2, startPt.y + rootW * 0.3);
    ctx.quadraticCurveTo(midX, midY + rootW * 0.28, tipX - dir * 2, tipY + 1.5);
    ctx.strokeStyle = tones.crevice;
    ctx.lineWidth = Math.max(0.9, thickness * 0.075);
    ctx.globalAlpha = alpha * 0.48;
    ctx.stroke();
    ctx.restore();
  }
}

/** Draws overlapping bark shingle plates inside the clipped wood silhouette. */
function drawBarkPlates(
  ctx: CanvasRenderingContext2D,
  samples: CurveSample[],
  branch: BranchNode,
  species: TreeSpecies,
  sideSign: number,
  tones: WoodTones,
  alpha: number,
  rng: () => number
): void {
  const isTrunk = branch.depth === 0;
  const isTrunkLike = branch.depth === 0 || (branch.depth === 1 && branch.isLeader);
  const plateCount = isTrunkLike
    ? species === "birch"
      ? 10
      : Math.round(11 + clamp(branch.thickness * 0.62, 4, 24))
    : Math.round(4 + clamp(branch.thickness * 0.35, 2, 9));

  for (let i = 0; i < plateCount; i++) {
    const t0 = rng() * 0.82;
    const span = (isTrunk ? 0.13 : 0.2) + rng() * (species === "oak" || species === "twin" ? 0.19 : 0.26);
    const t1 = Math.min(0.995, t0 + span);
    const uCenter = (rng() - 0.5) * 1.52;
    const uHalf = (isTrunk ? 0.12 : 0.17) + rng() * (species === "oak" ? 0.16 : 0.13);
    const drift = (rng() - 0.5) * 0.12;
    const litAlignment = uCenter * sideSign;
    const isLighter = litAlignment > 0.06 ? rng() < 0.68 : rng() < 0.24;

    const segs = 4;
    ctx.beginPath();
    for (let k = 0; k <= segs; k++) {
      const f = k / segs;
      const t = t0 + (t1 - t0) * f;
      const pinch = Math.sin(f * Math.PI);
      const u = clamp(uCenter + drift * f - uHalf * (0.35 + 0.65 * pinch), -1.04, 1.04);
      const p = woodPoint(sampleAt(samples, t), u);
      if (k === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let k = segs; k >= 0; k--) {
      const f = k / segs;
      const t = t0 + (t1 - t0) * f;
      const pinch = Math.sin(f * Math.PI);
      const u = clamp(uCenter + drift * f + uHalf * (0.35 + 0.65 * pinch), -1.04, 1.04);
      const p = woodPoint(sampleAt(samples, t), u);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();

    ctx.fillStyle = isLighter ? tones.warmPlate : tones.darkPlate;
    ctx.globalAlpha = alpha * (isLighter ? 0.24 + rng() * 0.16 : 0.26 + rng() * 0.18);
    ctx.fill();
  }
}

/** Draws tapered dark bark fissures that flow around wood knots, paired with warm 3D ridge highlights. */
function drawFurrowsAndRidges(
  ctx: CanvasRenderingContext2D,
  samples: CurveSample[],
  branch: BranchNode,
  species: TreeSpecies,
  knots: KnotSpec[],
  sideSign: number,
  tones: WoodTones,
  alpha: number,
  isDarkTheme: boolean,
  rng: () => number
): void {
  const isTrunk = branch.depth === 0;
  const isOakLike = species === "oak" || species === "twin";
  const isBraided = species === "willow" || species === "windswept";
  const isBirch = species === "birch";

  const isTrunkLike = isTrunk || (branch.depth === 1 && branch.isLeader);
  const baseCount = isTrunkLike
    ? isBirch
      ? 6
      : Math.round(7 + clamp(branch.thickness * 0.4, 3, 16))
    : Math.round(3 + clamp(branch.thickness * 0.25, 1, 7));

  const thickFactor = clamp(branch.thickness / 18, 0.42, 1.95);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (let i = 0; i < baseCount; i++) {
    // Birch trees have rugged dark fissured bark near the lower trunk base;
    // continuing leaders start half their fissures right at t=0 so bark texture never goes bald at the crown seam.
    const t0 = isBirch
      ? rng() * 0.1
      : branch.depth === 1 && branch.isLeader && i % 2 === 0
        ? 0
        : rng() * 0.32;
    const span = isBirch ? 0.22 + rng() * 0.24 : 0.44 + rng() * 0.56;
    const t1 = Math.min(0.995, t0 + span);
    const lane = ((i + 0.5) / baseCount) * 1.62 - 0.81 + (rng() - 0.5) * 0.16;
    const braidSlope = isBraided ? (i % 2 === 0 ? 1 : -1) * (0.28 + rng() * 0.22) : (rng() - 0.5) * 0.14;
    const wobbleAmp = isOakLike ? 0.11 : isBraided ? 0.08 : 0.06;
    const wobbleFreq = 6 + rng() * 7;
    const wobblePhase = rng() * Math.PI * 2;
    const steps = isTrunk ? 10 : 6;

    const pts: Array<{ x: number; y: number; nx: number; ny: number; t: number; u: number }> = [];
    for (let k = 0; k <= steps; k++) {
      const f = k / steps;
      const t = t0 + (t1 - t0) * f;
      let u = lane + braidSlope * f + Math.sin(f * wobbleFreq + wobblePhase) * wobbleAmp;

      // Deflect bark grain organically around nearby knots!
      for (const kn of knots) {
        const dt = t - kn.t;
        const du = u - kn.u;
        const distSq = dt * dt * 110 + du * du * 5.2;
        if (distSq < 1.3) {
          const push = Math.exp(-distSq * 2.1) * 0.36;
          u += (du >= 0 ? 1 : -1) * push;
        }
      }
      u = clamp(u, -0.94, 0.94);

      const s = sampleAt(samples, t);
      const p = woodPoint(s, u);
      pts.push({ x: p.x, y: p.y, nx: s.nx, ny: s.ny, t, u });
    }

    const avgU = (pts[0].u + pts[pts.length - 1].u) * 0.5;
    const shadowWeight = clamp(0.64 - avgU * sideSign * 0.26, 0.36, 0.92);
    const crackWidth = (isOakLike ? 1.5 : isBraided ? 1.18 : 0.95) * thickFactor * (0.74 + rng() * 0.5);

    // 1) Dark sunken bark fissure (drawn as slightly thicker core + softer full path for tapered ends)
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k++) {
      const prev = pts[k - 1];
      const curr = pts[k];
      ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
    }
    const endPt = pts[pts.length - 1];
    ctx.lineTo(endPt.x, endPt.y);
    ctx.strokeStyle = tones.crevice;
    ctx.lineWidth = crackWidth;
    ctx.globalAlpha = alpha * shadowWeight * (isDarkTheme ? 0.84 : 0.74);
    ctx.stroke();

    // Inner deeper shadow core along middle 60% of the fissure for natural tapered crack depth
    if (isTrunk && pts.length >= 6) {
      ctx.beginPath();
      ctx.moveTo(pts[2].x, pts[2].y);
      for (let k = 3; k < pts.length - 1; k++) {
        ctx.lineTo(pts[k].x, pts[k].y);
      }
      ctx.strokeStyle = tones.crevice;
      ctx.lineWidth = crackWidth * 1.45;
      ctx.globalAlpha = alpha * shadowWeight * (isDarkTheme ? 0.5 : 0.42);
      ctx.stroke();
    }

    // 2) Paired lit bark-ridge edge right beside the fissure (3D wood relief)
    const litVisibility = clamp(0.42 + avgU * sideSign * 0.44, 0.14, 0.88);
    const lipOffset = (crackWidth * 0.78 + 0.55) * -sideSign;
    ctx.beginPath();
    ctx.moveTo(pts[0].x + pts[0].nx * lipOffset, pts[0].y + pts[0].ny * lipOffset);
    for (let k = 1; k < pts.length; k++) {
      const prev = pts[k - 1];
      const curr = pts[k];
      const px = prev.x + prev.nx * lipOffset;
      const py = prev.y + prev.ny * lipOffset;
      const cx = (px + curr.x + curr.nx * lipOffset) * 0.5;
      const cy = (py + curr.y + curr.ny * lipOffset) * 0.5;
      ctx.quadraticCurveTo(px, py, cx, cy);
    }
    ctx.lineTo(endPt.x + endPt.nx * lipOffset, endPt.y + endPt.ny * lipOffset);
    ctx.strokeStyle = avgU * sideSign > 0.15 ? tones.rimHighlight : tones.warmPlate;
    ctx.lineWidth = Math.max(0.55, crackWidth * 0.54);
    ctx.globalAlpha = alpha * litVisibility * (isDarkTheme ? 0.42 : 0.46);
    ctx.stroke();

    // 3) Y-fork branching cracks connecting adjacent bark plates
    if (isTrunk && (isOakLike || branch.thickness >= 13) && pts.length >= 5 && rng() < 0.62) {
      const forkIdx = 2 + Math.floor(rng() * (pts.length - 4));
      const fp = pts[forkIdx];
      const forkDir = rng() < 0.5 ? -1 : 1;
      const nextT = clamp(fp.t + 0.08 + rng() * 0.12, 0.05, 0.92);
      const nextU = clamp(fp.u + forkDir * (0.18 + rng() * 0.2), -0.92, 0.92);
      const target = woodPoint(sampleAt(samples, nextT), nextU);

      ctx.beginPath();
      ctx.moveTo(fp.x, fp.y);
      ctx.lineTo(target.x, target.y);
      ctx.strokeStyle = tones.crevice;
      ctx.lineWidth = Math.max(0.65, crackWidth * 0.68);
      ctx.globalAlpha = alpha * shadowWeight * 0.64;
      ctx.stroke();
    }
  }

  // Horizontal bark-plate cross-fractures on rugged oaks & twin trunks
  if (isTrunk && isOakLike && branch.thickness >= 10) {
    const crossCount = Math.round(5 + branch.thickness * 0.28);
    for (let c = 0; c < crossCount; c++) {
      const ct = 0.08 + rng() * 0.78;
      const cu0 = (rng() - 0.5) * 1.2;
      const cu1 = clamp(cu0 + (rng() < 0.5 ? -1 : 1) * (0.22 + rng() * 0.26), -0.92, 0.92);
      const s = sampleAt(samples, ct);
      const p0 = woodPoint(s, cu0);
      const p1 = woodPoint(sampleAt(samples, clamp(ct + (rng() - 0.5) * 0.024, 0.04, 0.94)), cu1);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.strokeStyle = tones.crevice;
      ctx.lineWidth = Math.max(0.65, thickFactor * 0.85);
      ctx.globalAlpha = alpha * 0.48;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(p0.x + s.tx * 0.9, p0.y + s.ty * 0.9);
      ctx.lineTo(p1.x + s.tx * 0.9, p1.y + s.ty * 0.9);
      ctx.strokeStyle = tones.warmPlate;
      ctx.lineWidth = 0.55;
      ctx.globalAlpha = alpha * 0.26;
      ctx.stroke();
    }
  }
}

/** Draws papery horizontal lenticels & mature dark bark bands on birch wood. */
function drawBirchLenticels(
  ctx: CanvasRenderingContext2D,
  samples: CurveSample[],
  branch: BranchNode,
  sideSign: number,
  tones: WoodTones,
  alpha: number,
  isDarkTheme: boolean,
  rng: () => number
): void {
  const isTrunk = branch.depth === 0;
  const count = isTrunk ? Math.round(18 + branch.thickness * 0.85) : Math.round(7 + branch.thickness * 0.5);
  ctx.lineCap = "round";

  for (let i = 0; i < count; i++) {
    const t = (isTrunk ? 0.16 : 0.12) + rng() * (isTrunk ? 0.76 : 0.76);
    const uMid = (rng() - 0.5) * 1.4;
    const foreshorten = Math.sqrt(Math.max(0.22, 1 - Math.min(0.9, uMid * uMid)));
    const halfSpan = (0.14 + rng() * 0.26) * foreshorten;
    const s = sampleAt(samples, t);
    const p0 = woodPoint(s, clamp(uMid - halfSpan, -0.94, 0.94));
    const p1 = woodPoint(s, clamp(uMid + halfSpan, -0.94, 0.94));
    const pm = woodPoint(s, uMid);
    const bow = (rng() - 0.5) * 1.6;

    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.quadraticCurveTo(pm.x + s.tx * bow, pm.y + s.ty * bow, p1.x, p1.y);
    ctx.strokeStyle = tones.crevice;
    ctx.lineWidth = (isTrunk ? 0.75 : 0.55) + rng() * 0.8;
    ctx.globalAlpha = alpha * (0.44 + (1 - uMid * sideSign) * 0.18);
    ctx.stroke();

    if (rng() < 0.38) {
      ctx.beginPath();
      ctx.moveTo(p0.x + s.tx * 0.9, p0.y + s.ty * 0.9);
      ctx.lineTo(p1.x + s.tx * 0.9, p1.y + s.ty * 0.9);
      ctx.strokeStyle = tones.rimHighlight;
      ctx.lineWidth = 0.5;
      ctx.globalAlpha = alpha * (isDarkTheme ? 0.22 : 0.28);
      ctx.stroke();
    }
  }

  if (isTrunk && branch.thickness >= 10) {
    const bands = 2 + Math.floor(rng() * 2);
    for (let b = 0; b < bands; b++) {
      const bt = 0.26 + b * 0.22 + rng() * 0.12;
      const bu = (rng() - 0.5) * 0.6;
      const s = sampleAt(samples, bt);
      const p0 = woodPoint(s, clamp(bu - 0.44, -0.94, 0.94));
      const p1 = woodPoint(s, clamp(bu + 0.44, -0.94, 0.94));
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.strokeStyle = tones.deepShadow;
      ctx.lineWidth = Math.max(1.2, branch.thickness * 0.1);
      ctx.globalAlpha = alpha * 0.44;
      ctx.stroke();
    }
  }
}

/** Draws authentic sunken wood knots with concentric bark collar rings & warm catch-light lip. */
function drawWoodKnots(
  ctx: CanvasRenderingContext2D,
  samples: CurveSample[],
  knots: KnotSpec[],
  sideSign: number,
  tones: WoodTones,
  alpha: number,
  isDarkTheme: boolean
): void {
  for (const kn of knots) {
    const s = sampleAt(samples, kn.t);
    const center = woodPoint(s, kn.u);
    const trunkAngle = Math.atan2(s.ty, s.tx);

    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate(trunkAngle + kn.tilt);

    for (let ring = 2; ring >= 1; ring--) {
      const scale = 1 + ring * 0.44;
      ctx.beginPath();
      ctx.ellipse(0, 0, kn.ry * scale, kn.rx * scale, 0, 0, Math.PI * 2);
      ctx.strokeStyle = ring === 2 ? tones.deepShadow : tones.crevice;
      ctx.lineWidth = ring === 1 ? 0.95 : 0.65;
      ctx.globalAlpha = alpha * (ring === 1 ? 0.58 : 0.34);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.ellipse(0, 0, kn.ry * 0.78, kn.rx * 0.78, 0, 0, Math.PI * 2);
    ctx.fillStyle = tones.knotHeart;
    ctx.globalAlpha = alpha * 0.82;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(0, 0, kn.ry * 0.42, kn.rx * 0.42, 0, 0, Math.PI * 2);
    ctx.strokeStyle = tones.warmPlate;
    ctx.lineWidth = 0.6;
    ctx.globalAlpha = alpha * 0.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(
      0,
      sideSign * kn.rx * 0.24,
      kn.ry * 1.1,
      kn.rx * 1.04,
      0,
      sideSign > 0 ? 0.15 * Math.PI : 1.15 * Math.PI,
      sideSign > 0 ? 0.85 * Math.PI : 1.85 * Math.PI
    );
    ctx.strokeStyle = tones.knotRim;
    ctx.lineWidth = 0.9;
    ctx.globalAlpha = alpha * (isDarkTheme ? 0.38 : 0.46);
    ctx.stroke();

    ctx.restore();
  }
}

/** Draws fine fibrous wood grain striations and fluted root hollows on trunks. */
function drawWoodGrainAndSculpting(
  ctx: CanvasRenderingContext2D,
  samples: CurveSample[],
  branch: BranchNode,
  sideSign: number,
  tones: WoodTones,
  alpha: number,
  isDarkTheme: boolean,
  rng: () => number
): void {
  const isTrunk = branch.depth === 0;

  const fiberCount = isTrunk ? Math.round(16 + branch.thickness * 0.75) : Math.round(5 + branch.thickness * 0.35);
  ctx.lineCap = "round";
  for (let i = 0; i < fiberCount; i++) {
    const t0 = rng() * 0.76;
    const t1 = Math.min(0.995, t0 + 0.14 + rng() * 0.26);
    const u = (rng() - 0.5) * 1.76;
    const p0 = woodPoint(sampleAt(samples, t0), u);
    const pm = woodPoint(sampleAt(samples, (t0 + t1) * 0.5), clamp(u + (rng() - 0.5) * 0.08, -0.96, 0.96));
    const p1 = woodPoint(sampleAt(samples, t1), clamp(u + (rng() - 0.5) * 0.08, -0.96, 0.96));

    const isBrightFiber = u * sideSign > 0.2 && rng() < 0.48;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.quadraticCurveTo(pm.x, pm.y, p1.x, p1.y);
    ctx.strokeStyle = isBrightFiber ? tones.rimHighlight : tones.crevice;
    ctx.lineWidth = 0.5 + rng() * 0.35;
    ctx.globalAlpha = alpha * (isBrightFiber ? (isDarkTheme ? 0.15 : 0.2) : 0.24);
    ctx.stroke();
  }

  if (!isTrunk) return;

  // Deep fluted root hollows rising from the forest floor up the lower 28% of the trunk
  const hollowOffsets = [-0.46, 0.05, 0.44];
  for (let h = 0; h < hollowOffsets.length; h++) {
    const uBase = hollowOffsets[h] + (rng() - 0.5) * 0.12;
    const topT = 0.19 + rng() * 0.14;
    const sTop = sampleAt(samples, topT);
    const sMid = sampleAt(samples, topT * 0.45);
    const sBot = sampleAt(samples, 0.0);
    const pTop = woodPoint(sTop, uBase * 0.55);
    const pMidL = woodPoint(sMid, uBase - 0.11);
    const pMidR = woodPoint(sMid, uBase + 0.11);
    const pBotL = woodPoint(sBot, clamp(uBase - 0.23, -0.98, 0.98));
    const pBotR = woodPoint(sBot, clamp(uBase + 0.23, -0.98, 0.98));

    ctx.beginPath();
    ctx.moveTo(pTop.x, pTop.y);
    ctx.quadraticCurveTo(pMidL.x, pMidL.y, pBotL.x, pBotL.y + 8);
    ctx.lineTo(pBotR.x, pBotR.y + 8);
    ctx.quadraticCurveTo(pMidR.x, pMidR.y, pTop.x, pTop.y);
    ctx.closePath();
    ctx.fillStyle = tones.crevice;
    ctx.globalAlpha = alpha * (h === 1 ? 0.46 : 0.36);
    ctx.fill();

    // Lit root flute ridge right beside each hollow
    const ridgeEdge = woodPoint(sBot, clamp(uBase + sideSign * 0.23, -0.96, 0.96));
    const ridgeMid = woodPoint(sMid, clamp(uBase + sideSign * 0.13, -0.96, 0.96));
    ctx.beginPath();
    ctx.moveTo(pTop.x + sTop.nx * sideSign * 1.4, pTop.y + sTop.ny * sideSign * 1.4);
    ctx.quadraticCurveTo(ridgeMid.x, ridgeMid.y, ridgeEdge.x, ridgeEdge.y + 5);
    ctx.strokeStyle = tones.warmPlate;
    ctx.lineWidth = Math.max(0.85, branch.thickness * 0.075);
    ctx.globalAlpha = alpha * (isDarkTheme ? 0.3 : 0.36);
    ctx.stroke();
  }
}

/** Draws fine velvety bark moss micro-tufts & subtle woodland lichen flecks. */
function drawMossAndLichen(
  ctx: CanvasRenderingContext2D,
  samples: CurveSample[],
  branch: BranchNode,
  species: TreeSpecies,
  sideSign: number,
  tones: WoodTones,
  alpha: number,
  isDarkTheme: boolean,
  rng: () => number
): void {
  const isTrunk = branch.depth === 0;
  const drawMossCluster = (tCenter: number, sideDir: number, spanT: number, density: number) => {
    const tufts = Math.round(14 * density);
    for (let i = 0; i < tufts; i++) {
      const f = i / Math.max(1, tufts - 1);
      const t = clamp(tCenter + (f - 0.5) * spanT + (rng() - 0.5) * 0.04, 0.02, 0.92);
      const edgeU = sideDir * (0.48 + rng() * 0.48);
      const s = sampleAt(samples, t);
      const p = woodPoint(s, edgeU);
      const r = clamp(((s.rLeft + s.rRight) * 0.075 + rng() * 0.95) * density, 0.75, 2.5);

      ctx.beginPath();
      ctx.ellipse(
        p.x,
        p.y,
        r * (1.25 + rng() * 0.45),
        r * (0.68 + rng() * 0.32),
        Math.atan2(s.ty, s.tx) + (rng() - 0.5) * 0.45,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = i % 3 === 0 ? tones.mossDark : i % 3 === 1 ? tones.mossMid : tones.mossTip;
      ctx.globalAlpha = alpha * (isDarkTheme ? 0.54 : 0.44) * (0.58 + rng() * 0.42);
      ctx.fill();
    }
  };

  for (const mp of branch.mossPatches) {
    drawMossCluster(mp.t, mp.side, mp.len * 0.78, isTrunk ? 1.0 : 0.65);
  }

  if (isTrunk && branch.thickness >= 10) {
    drawMossCluster(0.11, -sideSign, 0.16, 1.05);
  }

  if (isTrunk && branch.thickness >= 12 && species !== "birch") {
    const lichenCount = 3 + Math.floor(rng() * 3);
    for (let l = 0; l < lichenCount; l++) {
      const lt = 0.24 + rng() * 0.56;
      const lu = sideSign * (0.05 + rng() * 0.52);
      const s = sampleAt(samples, lt);
      const p = woodPoint(s, lu);
      const lr = clamp(branch.thickness * (0.06 + rng() * 0.05), 1.1, 2.4);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, lr * 1.25, lr * 0.78, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fillStyle = tones.lichen;
      ctx.globalAlpha = alpha * (isDarkTheme ? 0.22 : 0.26);
      ctx.fill();
    }
  }
}

/** Draws subtle broken moonlight/sunlight edge catch-lights faded smoothly away from branch joints. */
function drawOrganicRimLight(
  ctx: CanvasRenderingContext2D,
  samples: CurveSample[],
  branch: BranchNode,
  sideSign: number,
  tones: WoodTones,
  alpha: number,
  isDarkTheme: boolean,
  rng: () => number
): void {
  const isTrunk = branch.depth === 0;
  ctx.lineCap = "round";

  const tStart = isTrunk ? 0.03 : 0.08;
  const tEnd = 0.94;
  const segments = isTrunk ? 5 : 3;
  for (let seg = 0; seg < segments; seg++) {
    const f0 = tStart + (seg / segments) * (tEnd - tStart) + rng() * 0.03;
    const f1 = Math.min(tEnd, tStart + ((seg + 0.72 + rng() * 0.18) / segments) * (tEnd - tStart));
    const i0 = Math.floor(f0 * (samples.length - 1));
    const i1 = Math.max(i0 + 1, Math.floor(f1 * (samples.length - 1)));

    ctx.beginPath();
    for (let i = i0; i <= i1; i++) {
      const p = woodPoint(samples[i], sideSign * 0.94);
      if (i === i0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = tones.rimHighlight;
    ctx.lineWidth = isTrunk ? Math.max(0.85, branch.thickness * 0.055) : 0.7;
    ctx.globalAlpha = alpha * (isDarkTheme ? 0.30 : 0.34) * (0.7 + rng() * 0.3);
    ctx.stroke();
  }

  // Soft shaded contour along opposite bark edge (also faded at joints for seamless blending)
  const s0 = isTrunk ? 0 : 1;
  const s1 = Math.max(s0 + 1, samples.length - 2);
  ctx.beginPath();
  for (let i = s0; i <= s1; i++) {
    const p = woodPoint(samples[i], -sideSign * 0.92);
    if (i === s0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = tones.crevice;
  ctx.lineWidth = isTrunk ? Math.max(1.0, branch.thickness * 0.09) : Math.max(0.7, branch.thickness * 0.1);
  ctx.globalAlpha = alpha * 0.38;
  ctx.stroke();
}

/**
 * Renders a realistic matte-bark wooden trunk or limb with:
 * - Organic bark-cragged silhouette, rounded seamless branch joints & root buttresses
 * - Matte 3D cylindrical wood shading + ground/crown ambient occlusion
 * - Overlapping bark plates, knot-deflected tapered fissures & paired 3D ridge highlights
 * - Species-specific oak crags, birch lenticels & willow braided bark
 * - Authentic wood knots with concentric grain rings, fine velvety moss & lichen
 */
export function renderWoodSegment(input: WoodSegmentInput): void {
  const { ctx, branch, species, layer, roots, sx, sy, ang, sideSign, palette, isDarkTheme, alpha } = input;
  const ex = sx + Math.cos(ang) * branch.length;
  const ey = sy + Math.sin(ang) * branch.length;
  const perpX = -Math.sin(ang);
  const perpY = Math.cos(ang);
  const cx = (sx + ex) * 0.5 + perpX * branch.length * branch.curve;
  const cy = (sy + ey) * 0.5 + perpY * branch.length * branch.curve;

  // Outer twigs (depth >= 3) get clean rounded-base matte timber shading
  if (branch.depth >= 3) {
    const tones = buildWoodTones(species, layer, palette, isDarkTheme);
    const t0 = branch.thickness * 0.5;
    const t1 = Math.max(0.45, branch.thickness * 0.28);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(sx - perpX * t0, sy - perpY * t0);
    ctx.quadraticCurveTo(cx - perpX * ((t0 + t1) * 0.5), cy - perpY * ((t0 + t1) * 0.5), ex - perpX * t1, ey - perpY * t1);
    ctx.lineTo(ex + perpX * t1, ey + perpY * t1);
    ctx.quadraticCurveTo(cx + perpX * ((t0 + t1) * 0.5), cy + perpY * ((t0 + t1) * 0.5), sx + perpX * t0, sy + perpY * t0);
    ctx.closePath();
    ctx.fillStyle = tones.midWood;
    ctx.fill();
    ctx.restore();
    return;
  }

  const rng = createRng(branch.barkSeed);
  const tones = buildWoodTones(species, layer, palette, isDarkTheme);
  const isTrunk = branch.depth === 0;
  const samples = sampleWoodProfile(branch, species, roots, sx, sy, cx, cy, ex, ey, rng);
  const knots = branch.depth <= 1 ? generateKnots(samples, branch, species, rng) : [];

  ctx.save();

  // Layer 0: Flared buttress roots gripping the earth
  if (isTrunk) {
    drawButtressRoots(ctx, roots, samples, sx, sy, branch.thickness, sideSign, tones, alpha, isDarkTheme);
  }

  // Layer 1: Organic wood silhouette + matte 3D cylindrical bark gradient
  traceWoodSilhouette(ctx, samples, isTrunk, sx, sy);
  const mid = samples[Math.floor(samples.length * 0.45)];
  const gradHalfW = Math.max(mid.rLeft, mid.rRight) * 1.18;
  const gx0 = mid.x - mid.nx * gradHalfW * sideSign;
  const gy0 = mid.y - mid.ny * gradHalfW * sideSign;
  const gx1 = mid.x + mid.nx * gradHalfW * sideSign;
  const gy1 = mid.y + mid.ny * gradHalfW * sideSign;
  const cylGrad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
  cylGrad.addColorStop(0.0, tones.ambientBounce);
  cylGrad.addColorStop(0.22, tones.deepShadow);
  cylGrad.addColorStop(0.56, tones.midWood);
  cylGrad.addColorStop(0.86, tones.warmPlate);
  cylGrad.addColorStop(1.0, tones.litWood);

  ctx.globalAlpha = alpha;
  ctx.fillStyle = cylGrad;
  ctx.fill();

  // Clip all wood texture strictly inside the bark contour
  ctx.save();
  ctx.clip();

  // Vertical soil moisture darkening at trunk base (keep crown bright so leader merges invisibly)
  if (isTrunk) {
    const aoGrad = ctx.createLinearGradient(sx, sy + 9, ex, ey);
    aoGrad.addColorStop(0.0, rgba(tones.crevice, 0.42));
    aoGrad.addColorStop(0.2, rgba(tones.crevice, 0.0));
    aoGrad.addColorStop(1.0, rgba(tones.crevice, 0.0));
    ctx.fillStyle = aoGrad;
    ctx.globalAlpha = alpha;
    ctx.fill();
  }

  // Layer 2: Overlapping bark shingle plates
  if (branch.depth <= 1) {
    drawBarkPlates(ctx, samples, branch, species, sideSign, tones, alpha, rng);
  }

  // Layer 3: Species-specific knot-deflected fissures/ridges or birch lenticels
  if (branch.depth <= 1 || branch.thickness >= 4.5) {
    drawFurrowsAndRidges(ctx, samples, branch, species, knots, sideSign, tones, alpha, isDarkTheme, rng);
  }
  if (species === "birch" && branch.depth <= 1) {
    drawBirchLenticels(ctx, samples, branch, sideSign, tones, alpha, isDarkTheme, rng);
  }

  // Layer 4: Sunken wood knots with concentric rings
  if (knots.length > 0) {
    drawWoodKnots(ctx, samples, knots, sideSign, tones, alpha, isDarkTheme);
  }

  // Layer 5: Fine fibrous grain & fluted root hollows
  if (branch.depth <= 1) {
    drawWoodGrainAndSculpting(ctx, samples, branch, sideSign, tones, alpha, isDarkTheme, rng);
  }

  // Layer 6: Velvety clinging moss micro-tufts & pale lichen
  if (branch.depth <= 1) {
    drawMossAndLichen(ctx, samples, branch, species, sideSign, tones, alpha, isDarkTheme, rng);
  }

  ctx.restore(); // end interior clip

  // Layer 7: Subtle broken moonlight/sunlight catch-light rim (faded cleanly before joints)
  if (branch.depth <= 2) {
    drawOrganicRimLight(ctx, samples, branch, sideSign, tones, alpha, isDarkTheme, rng);
  }

  ctx.restore();
}

/** Shared exact spur geometry so baked trunk spurs & live swinging ornaments align sub-pixel. */
export function computeSpurGeometry(
  branch: BranchNode,
  sx: number,
  sy: number,
  ang: number,
  sp: BranchNode["bareSpurs"][number]
): SpurGeometry {
  const ex = sx + Math.cos(ang) * branch.length;
  const ey = sy + Math.sin(ang) * branch.length;
  const perpX = -Math.sin(ang);
  const perpY = Math.cos(ang);
  const cx = (sx + ex) * 0.5 + perpX * branch.length * branch.curve;
  const cy = (sy + ey) * 0.5 + perpY * branch.length * branch.curve;

  const u = 1 - sp.t;
  const side = sp.angle >= 0 ? 1 : -1;
  const localHalfR = branch.thickness * (0.5 - 0.22 * sp.t);
  // Anchor spur cleanly at the trunk flank rather than piercing from the centerline
  const spx = u * u * sx + 2 * u * sp.t * cx + sp.t * sp.t * ex + perpX * localHalfR * 0.45 * side;
  const spy = u * u * sy + 2 * u * sp.t * cy + sp.t * sp.t * ey + perpY * localHalfR * 0.45 * side;
  const sa = ang + sp.angle;
  const tx = spx + Math.cos(sa) * sp.len;
  const ty = spy + Math.sin(sa) * sp.len;
  const mcx = (spx + tx) * 0.5;
  const mcy = (spy + ty) * 0.5 + 4;
  const spPerpX = -Math.sin(sa);
  const spPerpY = Math.cos(sa);
  const st0 = Math.max(1.3, branch.thickness * 0.13);

  const fu = 1 - sp.forkT;
  const fx = fu * fu * spx + 2 * fu * sp.forkT * mcx + sp.forkT * sp.forkT * tx;
  const fy = fu * fu * spy + 2 * fu * sp.forkT * mcy + sp.forkT * sp.forkT * ty;
  const fa = sa + sp.forkAngle;
  const ftx = fx + Math.cos(fa) * sp.len * 0.42;
  const fty = fy + Math.sin(fa) * sp.len * 0.42;

  const hu = 1 - sp.hangFrac;
  const hx = hu * hu * spx + 2 * hu * sp.hangFrac * mcx + sp.hangFrac * sp.hangFrac * tx;
  const hy = hu * hu * spy + 2 * hu * sp.hangFrac * mcy + sp.hangFrac * sp.hangFrac * ty;

  return { sx: spx, sy: spy, tx, ty, mcx, mcy, sa, spPerpX, spPerpY, st0, fx, fy, fa, ftx, fty, hx, hy };
}

/** Draws a softly shaded organic woody spur blending naturally out of the trunk flank. */
export function drawWoodSpur(
  ctx: CanvasRenderingContext2D,
  tree: MainTree,
  g: SpurGeometry,
  palette: ForestPalette,
  isDarkTheme: boolean,
  alpha: number
): void {
  const tones = buildWoodTones(tree.species, tree.layer, palette, isDarkTheme);
  ctx.save();
  ctx.globalAlpha = alpha;

  ctx.beginPath();
  ctx.moveTo(g.sx - g.spPerpX * g.st0 * 1.18, g.sy - g.spPerpY * g.st0 * 1.18);
  ctx.quadraticCurveTo(g.mcx - g.spPerpX * g.st0 * 0.48, g.mcy - g.spPerpY * g.st0 * 0.48, g.tx, g.ty);
  ctx.quadraticCurveTo(g.mcx + g.spPerpX * g.st0 * 0.48, g.mcy + g.spPerpY * g.st0 * 0.48, g.sx + g.spPerpX * g.st0 * 1.18, g.sy + g.spPerpY * g.st0 * 1.18);
  ctx.closePath();

  const sg = ctx.createLinearGradient(g.mcx, g.mcy - g.st0, g.mcx, g.mcy + g.st0);
  sg.addColorStop(0, tones.warmPlate);
  sg.addColorStop(0.55, tones.midWood);
  sg.addColorStop(1, tones.deepShadow);
  ctx.fillStyle = sg;
  ctx.fill();

  // Delicate dark collar fold hugging the trunk exit
  ctx.beginPath();
  ctx.moveTo(g.sx - g.spPerpX * g.st0 * 1.1, g.sy - g.spPerpY * g.st0 * 1.1);
  ctx.quadraticCurveTo(
    g.sx + Math.cos(g.sa) * g.st0 * 0.45,
    g.sy + Math.sin(g.sa) * g.st0 * 0.45,
    g.sx + g.spPerpX * g.st0 * 1.1,
    g.sy + g.spPerpY * g.st0 * 1.1
  );
  ctx.strokeStyle = tones.crevice;
  ctx.lineWidth = Math.max(0.7, g.st0 * 0.36);
  ctx.globalAlpha = alpha * 0.38;
  ctx.stroke();

  // Forked side twig
  ctx.beginPath();
  ctx.moveTo(g.fx, g.fy);
  ctx.lineTo(g.ftx, g.fty);
  ctx.strokeStyle = tones.midWood;
  ctx.lineWidth = Math.max(0.95, g.st0 * 0.72);
  ctx.lineCap = "round";
  ctx.globalAlpha = alpha;
  ctx.stroke();

  ctx.restore();
}
