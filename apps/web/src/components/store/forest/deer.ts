import { clamp, mixHex, rgba, stepSpring } from "./palette";
import { getFloorY } from "./scene-builder";
import type { DeerEntity, ForestAssets, ForestPalette, ForestState } from "./types";

interface Point2D {
  x: number;
  y: number;
}

interface DeerTones {
  coatBase: string;
  coatDark: string;
  coatDeep: string;
  coatLight: string;
  bellyCream: string;
  farLimb: string;
  rim: string;
  hoof: string;
  antlerMain: string;
  antlerFar: string;
  antlerTip: string;
  specular: string;
}

function buildDeerTones(
  d: DeerEntity,
  palette: ForestPalette,
  isDarkTheme: boolean
): DeerTones {
  const isStag = d.hasAntlers && d.scale >= 0.78;
  const isFawn = !d.hasAntlers && d.scale < 0.65;

  // Individual coat variation derived strictly from Noctra Woods palette tokens
  const coatBase = isStag
    ? mixHex(palette.deerBody, palette.barkShadow, isDarkTheme ? 0.14 : 0.12)
    : isFawn
      ? mixHex(palette.deerBody, palette.deerBelly, isDarkTheme ? 0.16 : 0.18)
      : palette.deerBody;

  const coatDark = mixHex(coatBase, palette.barkShadow, isDarkTheme ? 0.46 : 0.40);
  const coatDeep = mixHex(palette.barkShadow, coatDark, 0.25);
  const coatLight = mixHex(coatBase, palette.deerBelly, isDarkTheme ? 0.30 : 0.34);
  const bellyCream = mixHex(palette.deerBelly, palette.deerRim, isDarkTheme ? 0.24 : 0.28);
  const farLimb = mixHex(coatBase, isDarkTheme ? palette.bgCanvas : palette.barkShadow, isDarkTheme ? 0.34 : 0.28);
  const antlerMain = palette.deerAntler;
  const antlerFar = mixHex(palette.deerAntler, isDarkTheme ? palette.bgCanvas : palette.barkShadow, isDarkTheme ? 0.36 : 0.30);
  const antlerTip = mixHex(palette.deerAntler, isDarkTheme ? palette.deerRim : palette.sunCore, isDarkTheme ? 0.45 : 0.42);

  return {
    coatBase,
    coatDark,
    coatDeep,
    coatLight,
    bellyCream,
    farLimb,
    rim: palette.deerRim,
    hoof: palette.barkShadow,
    antlerMain,
    antlerFar,
    antlerTip,
    specular: isDarkTheme ? palette.textPrimary : palette.sunCore
  };
}

/** Draws an organically tapered curved antler segment (thick base -> sharp bone tip). */
function drawTaperedHorn(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  w0: number,
  w1: number,
  fillCol: string,
  highlightCol: string | null,
  alpha: number
): void {
  const steps = 8;
  const left: Point2D[] = [];
  const right: Point2D[] = [];
  const center: Point2D[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x = u * u * x0 + 2 * u * t * cx + t * t * x1;
    const y = u * u * y0 + 2 * u * t * cy + t * t * y1;
    const dtx = 2 * u * (cx - x0) + 2 * t * (x1 - cx);
    const dty = 2 * u * (cy - y0) + 2 * t * (y1 - cy);
    const mag = Math.hypot(dtx, dty) || 1;
    const nx = -dty / mag;
    const ny = dtx / mag;
    const r = (w0 + (w1 - w0) * Math.pow(t, 0.78)) * 0.5;
    left.push({ x: x - nx * r, y: y - ny * r });
    right.push({ x: x + nx * r, y: y + ny * r });
    center.push({ x, y });
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i <= steps; i++) ctx.lineTo(left[i].x, left[i].y);
  for (let i = steps; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath();
  ctx.fillStyle = fillCol;
  ctx.fill();

  // Subtle bone catch-light along the upper/lit edge and ivory tip
  if (highlightCol) {
    ctx.beginPath();
    ctx.moveTo(right[1].x, right[1].y);
    for (let i = 2; i <= steps; i++) ctx.lineTo(right[i].x, right[i].y);
    ctx.strokeStyle = highlightCol;
    ctx.lineWidth = Math.max(0.45, w0 * 0.24);
    ctx.lineCap = "round";
    ctx.globalAlpha = alpha * 0.52;
    ctx.stroke();

    // Pale worn ivory tip
    const tipStart = center[Math.max(0, steps - 2)];
    ctx.beginPath();
    ctx.moveTo(tipStart.x, tipStart.y);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = highlightCol;
    ctx.lineWidth = Math.max(0.5, w1 * 1.4);
    ctx.globalAlpha = alpha * 0.72;
    ctx.stroke();
  }
  ctx.restore();
}

/** Draws a sculpted multi-point stag antler rack (near or recessed far side). */
function drawSculptedAntler(
  ctx: CanvasRenderingContext2D,
  isNear: boolean,
  isRoyal: boolean,
  tones: DeerTones,
  alpha: number
): void {
  const ox = isNear ? 0.8 : 3.2;
  const oy = isNear ? -6.2 : -6.8;
  const col = isNear ? tones.antlerMain : tones.antlerFar;
  const hi = isNear ? tones.antlerTip : null;
  const scale = isRoyal ? 1.0 : 0.76;
  const aAlpha = isNear ? alpha * 0.96 : alpha * 0.8;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);

  // Gnarled coronet / burr ring at skull pedicle
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.2, 1.25, -0.2, 0, Math.PI * 2);
  ctx.fillStyle = isNear ? mixHex(col, tones.coatDark, 0.35) : col;
  ctx.globalAlpha = aAlpha;
  ctx.fill();

  if (isNear) {
    // Sweeping main beam: arches slightly back, then curls upward & forward into royal crown
    drawTaperedHorn(ctx, 0, -0.3, -6.5, -13, 2.5, -26.5, 3.0, 1.55, col, hi, aAlpha);
    drawTaperedHorn(ctx, 2.3, -26.2, 7.2, -32.5, 13.5, -39.5, 1.65, 0.45, col, hi, aAlpha);

    // Brow tine curving forward over the forehead
    drawTaperedHorn(ctx, -1.6, -6.2, 5.2, -7.8, 10.5, -13.2, 1.75, 0.4, col, hi, aAlpha);
    // Bez tine (royal stags only)
    if (isRoyal) {
      drawTaperedHorn(ctx, -2.2, -12.5, 3.6, -15.8, 8.2, -21.8, 1.5, 0.38, col, hi, aAlpha);
    }
    // Back/trez tine sweeping upward-back
    drawTaperedHorn(ctx, -1.8, -17.5, -8.2, -22.5, -7.5, -31.5, 1.65, 0.4, col, hi, aAlpha);
    // Upper crown forks
    drawTaperedHorn(ctx, 3.8, -28.2, 3.4, -35.8, 6.2, -43.5, 1.4, 0.35, col, hi, aAlpha);
    if (isRoyal) {
      drawTaperedHorn(ctx, 8.2, -34.2, 13.2, -36.0, 17.5, -34.2, 1.15, 0.32, col, hi, aAlpha);
    }
  } else {
    // Recessed far-side antler offset naturally in perspective
    drawTaperedHorn(ctx, 0, -0.3, -2.8, -13, 6.2, -25.5, 2.4, 1.25, col, hi, aAlpha);
    drawTaperedHorn(ctx, 6.0, -25.2, 10.2, -30.5, 15.2, -36.2, 1.3, 0.38, col, hi, aAlpha);
    drawTaperedHorn(ctx, 0.2, -6.5, 6.2, -8.5, 10.4, -13.2, 1.35, 0.35, col, hi, aAlpha);
    drawTaperedHorn(ctx, 1.8, -16.8, -3.5, -22.2, -2.8, -30.2, 1.35, 0.36, col, hi, aAlpha);
    drawTaperedHorn(ctx, 7.6, -27.5, 8.4, -34.2, 11.2, -40.2, 1.15, 0.32, col, hi, aAlpha);
  }

  ctx.restore();
}

/** Draws an anatomically tapered deer leg with hock/knee sculpting, pastern, dewclaw & cloven hoof. */
function drawAnatomicalLeg(
  ctx: CanvasRenderingContext2D,
  pts: [Point2D, Point2D, Point2D, Point2D],
  isHind: boolean,
  isNear: boolean,
  tones: DeerTones,
  alpha: number
): void {
  const [hip, mid, joint, hoof] = pts;
  const w0 = isHind ? (isNear ? 11.2 : 9.8) : isNear ? 7.8 : 6.8;
  const w1 = isHind ? (isNear ? 5.6 : 5.0) : isNear ? 4.0 : 3.6;
  const w2 = isHind ? 2.8 : 2.3;
  const w3 = 1.85;

  // Fetlock joint just above the hoof for realistic angled pastern
  const fetlock: Point2D = {
    x: hoof.x - 1.9,
    y: hoof.y - 3.6
  };

  const baseCol = isNear ? tones.coatBase : tones.farLimb;
  const lowerSockCol = isNear ? mixHex(tones.coatBase, tones.coatDark, 0.32) : mixHex(tones.farLimb, tones.coatDark, 0.3);

  const perp = (a: Point2D, b: Point2D): Point2D => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const m = Math.hypot(dx, dy) || 1;
    return { x: -dy / m, y: dx / m };
  };

  const n0 = perp(hip, mid);
  const n1 = perp(hip, joint);
  const n2 = perp(mid, fetlock);
  const n3 = perp(joint, fetlock);

  ctx.save();
  ctx.globalAlpha = alpha;

  // Sculpted upper & lower limb silhouette
  ctx.beginPath();
  ctx.moveTo(hip.x - n0.x * w0 * 0.5, hip.y - n0.y * w0 * 0.5);
  ctx.quadraticCurveTo(
    mid.x - n1.x * w1 * (isHind ? 0.64 : 0.54),
    mid.y - n1.y * w1 * (isHind ? 0.64 : 0.54),
    joint.x - n2.x * w2 * 0.5,
    joint.y - n2.y * w2 * 0.5
  );
  ctx.lineTo(fetlock.x - n3.x * w3 * 0.5, fetlock.y - n3.y * w3 * 0.5);
  ctx.lineTo(fetlock.x + n3.x * w3 * 0.5, fetlock.y + n3.y * w3 * 0.5);
  ctx.lineTo(joint.x + n2.x * w2 * (isHind ? 0.62 : 0.52), joint.y + n2.y * w2 * (isHind ? 0.62 : 0.52));
  ctx.quadraticCurveTo(
    mid.x + n1.x * w1 * (isHind ? 0.58 : 0.52),
    mid.y + n1.y * w1 * (isHind ? 0.58 : 0.52),
    hip.x + n0.x * w0 * 0.5,
    hip.y + n0.y * w0 * 0.5
  );
  ctx.closePath();

  const legGrad = ctx.createLinearGradient(hip.x, hip.y, fetlock.x, fetlock.y);
  legGrad.addColorStop(0, isNear ? tones.coatBase : tones.farLimb);
  legGrad.addColorStop(0.55, baseCol);
  legGrad.addColorStop(1, lowerSockCol);
  ctx.fillStyle = legGrad;
  ctx.fill();

  // Subtle pale inner-leg highlight & muscle tendon accent on near limbs
  if (isNear) {
    ctx.beginPath();
    ctx.moveTo(mid.x - n1.x * w1 * 0.25, mid.y - n1.y * w1 * 0.25);
    ctx.lineTo(joint.x - n2.x * w2 * 0.25, joint.y - n2.y * w2 * 0.25);
    ctx.lineTo(fetlock.x - n3.x * w3 * 0.2, fetlock.y - n3.y * w3 * 0.2);
    ctx.strokeStyle = tones.bellyCream;
    ctx.lineWidth = 0.75;
    ctx.globalAlpha = alpha * 0.34;
    ctx.stroke();

    // Subtle dark thigh/shoulder contour shadow
    ctx.beginPath();
    ctx.moveTo(hip.x + n0.x * w0 * 0.32, hip.y + n0.y * w0 * 0.32);
    ctx.quadraticCurveTo(mid.x + n1.x * w1 * 0.38, mid.y + n1.y * w1 * 0.38, joint.x + n2.x * w2 * 0.3, joint.y + n2.y * w2 * 0.3);
    ctx.strokeStyle = tones.coatDark;
    ctx.lineWidth = isHind ? 1.3 : 1.0;
    ctx.globalAlpha = alpha * 0.36;
    ctx.stroke();
  }

  // Forward-angled pastern bone from fetlock down into hoof
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(fetlock.x, fetlock.y);
  ctx.lineTo(hoof.x - 0.6, hoof.y - 1.5);
  ctx.strokeStyle = lowerSockCol;
  ctx.lineWidth = 1.9;
  ctx.lineCap = "round";
  ctx.stroke();

  // Tiny back dewclaw nub at fetlock
  ctx.beginPath();
  ctx.arc(fetlock.x - 1.1, fetlock.y + 0.4, 0.75, 0, Math.PI * 2);
  ctx.fillStyle = tones.hoof;
  ctx.fill();

  // Sculpted cloven hoof
  ctx.beginPath();
  ctx.moveTo(hoof.x - 2.1, hoof.y - 2.2);
  ctx.lineTo(hoof.x + 1.1, hoof.y - 2.0);
  ctx.lineTo(hoof.x + 2.6, hoof.y + 0.3);
  ctx.lineTo(hoof.x - 1.7, hoof.y + 0.4);
  ctx.closePath();
  ctx.fillStyle = tones.hoof;
  ctx.fill();

  // Subtle highlight on upper hoof wall
  if (isNear) {
    ctx.beginPath();
    ctx.moveTo(hoof.x + 0.7, hoof.y - 1.7);
    ctx.lineTo(hoof.x + 2.1, hoof.y - 0.1);
    ctx.strokeStyle = tones.rim;
    ctx.lineWidth = 0.55;
    ctx.globalAlpha = alpha * 0.42;
    ctx.stroke();
  }

  ctx.restore();
}

/** Draws a fluffy bi-colored deer tail (dark top coat + luminous cream underside). */
function drawDeerTail(
  ctx: CanvasRenderingContext2D,
  tailLift: number,
  tones: DeerTones,
  alpha: number
): void {
  ctx.save();
  ctx.translate(-29.5, -47.2);
  ctx.rotate(-0.32 - tailLift * 1.28);
  ctx.globalAlpha = alpha;

  // Fluffy cream-white underside & feathered edge
  ctx.beginPath();
  ctx.moveTo(0.5, -0.5);
  ctx.bezierCurveTo(-5, -4.5, -10.5, -2.0, -13.5, 2.2);
  ctx.bezierCurveTo(-9.5, 6.2, -4.0, 7.2, 0.8, 3.6);
  ctx.closePath();
  ctx.fillStyle = tones.bellyCream;
  ctx.fill();

  // Rich dark dorsal coat over upper half of tail (reveals cream flash when lifted)
  ctx.beginPath();
  ctx.moveTo(0.4, -0.5);
  ctx.bezierCurveTo(-4.8, -4.0, -10.2, -1.8, -13.2, 2.0);
  ctx.bezierCurveTo(-9.2, 2.8, -4.2, 2.2, 0.2, 1.4);
  ctx.closePath();
  ctx.fillStyle = tones.coatDark;
  ctx.globalAlpha = alpha * (tailLift > 0.35 ? 0.58 : 0.94);
  ctx.fill();

  // Delicate tail fur edge wisps
  ctx.strokeStyle = tones.bellyCream;
  ctx.lineWidth = 0.65;
  ctx.lineCap = "round";
  ctx.globalAlpha = alpha * 0.62;
  ctx.beginPath();
  ctx.moveTo(-6.5, 4.6);
  ctx.lineTo(-9.0, 5.8);
  ctx.moveTo(-9.8, 3.5);
  ctx.lineTo(-12.4, 4.4);
  ctx.stroke();

  ctx.restore();
}

/** Draws the sculpted torso with withers, rump mirror, muscular contours, dapples & fur tufts. */
function drawDeerTorso(
  ctx: CanvasRenderingContext2D,
  d: DeerEntity,
  assets: ForestAssets,
  tones: DeerTones,
  alpha: number,
  breathOffset: number
): void {
  const isFawn = !d.hasAntlers && d.scale < 0.65;
  const isStag = d.hasAntlers && d.scale >= 0.78;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Anatomical deer torso path: rounded rump -> loin -> saddle -> raised withers -> deep brisket -> tucked flank
  ctx.beginPath();
  ctx.moveTo(-29.5, -45.5);
  ctx.bezierCurveTo(-26.5, -52.2, -17.5, -53.2, -8.5, -50.6);
  ctx.bezierCurveTo(-1.0, -49.2, 5.5, -50.2, 12.2, -52.8);
  ctx.bezierCurveTo(18.5, -52.2, 25.2, -48.5, 27.2, -41.5);
  ctx.bezierCurveTo(28.0, -35.8, 23.2, -30.2, 14.8, -30.4 + breathOffset);
  ctx.bezierCurveTo(5.8, -30.6 + breathOffset, -3.5, -31.8 + breathOffset * 0.7, -11.5, -34.2);
  ctx.bezierCurveTo(-16.8, -35.8, -21.8, -34.8, -26.2, -37.2);
  ctx.bezierCurveTo(-30.5, -39.4, -31.6, -42.5, -29.5, -45.5);
  ctx.closePath();

  const bodyGrad = ctx.createLinearGradient(0, -54, 0, -29);
  bodyGrad.addColorStop(0.0, tones.coatDark);
  bodyGrad.addColorStop(0.28, tones.coatBase);
  bodyGrad.addColorStop(0.68, tones.coatLight);
  bodyGrad.addColorStop(1.0, tones.bellyCream);
  ctx.fillStyle = isStag || isFawn ? bodyGrad : assets.deerCoatGrad || bodyGrad;
  ctx.fill();

  // Clip all coat markings, muscle shading & fur texture cleanly inside torso silhouette
  ctx.save();
  ctx.clip();

  // Dorsal dark spine ridge running along the back into the rump
  ctx.beginPath();
  ctx.moveTo(-29.5, -46.5);
  ctx.bezierCurveTo(-22, -52.5, -8, -51.5, 14, -52.5);
  ctx.strokeStyle = tones.coatDark;
  ctx.lineWidth = 3.2;
  ctx.globalAlpha = alpha * 0.62;
  ctx.stroke();

  // Characteristic white-cream rump mirror patch (mảng lông mông sáng)
  ctx.beginPath();
  ctx.ellipse(-28.5, -42.5, 4.8, 6.2, 0.22, 0, Math.PI * 2);
  ctx.fillStyle = tones.bellyCream;
  ctx.globalAlpha = alpha * 0.86;
  ctx.fill();

  // Subtle dark border framing the rump patch
  ctx.beginPath();
  ctx.arc(-28.2, -42.5, 5.6, -0.75, 0.85);
  ctx.strokeStyle = tones.coatDark;
  ctx.lineWidth = 1.25;
  ctx.globalAlpha = alpha * 0.42;
  ctx.stroke();

  // Soft pale cream underbelly sweep extending up into chest brisket
  ctx.beginPath();
  ctx.moveTo(24, -33.5);
  ctx.bezierCurveTo(15, -29.5, 0, -30.5, -14.5, -34.8);
  ctx.lineTo(-14.5, -28);
  ctx.lineTo(25, -28);
  ctx.closePath();
  ctx.fillStyle = tones.bellyCream;
  ctx.globalAlpha = alpha * 0.78;
  ctx.fill();

  // Subtle muscular contour shading: shoulder blade & tucked flank hollow
  ctx.beginPath();
  ctx.moveTo(11, -48);
  ctx.quadraticCurveTo(15.5, -41.5, 12.5, -34.5);
  ctx.strokeStyle = tones.coatDark;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.globalAlpha = alpha * 0.22;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-12.5, -44.5);
  ctx.quadraticCurveTo(-15.5, -39.5, -13.5, -34.5);
  ctx.strokeStyle = tones.coatDark;
  ctx.lineWidth = 2.8;
  ctx.globalAlpha = alpha * 0.24;
  ctx.stroke();

  // Warm sunlit haunch & shoulder highlight swells
  ctx.beginPath();
  ctx.ellipse(-20.5, -44.2, 6.2, 4.0, -0.22, 0, Math.PI * 2);
  ctx.fillStyle = tones.coatLight;
  ctx.globalAlpha = alpha * 0.28;
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(17.5, -43.5, 5.4, 3.6, 0.28, 0, Math.PI * 2);
  ctx.fillStyle = tones.coatLight;
  ctx.globalAlpha = alpha * 0.25;
  ctx.fill();

  // Natural sika / woodland fawn coat dapples (elongated soft ovals along upper flank)
  const dappleAlpha = isFawn ? 0.72 : isStag ? 0.28 : 0.46;
  const dapples: Array<[number, number, number, number, number]> = [
    [-21.5, -47.2, 1.45, 0.95, -0.15],
    [-16.2, -48.6, 1.35, 0.9, -0.05],
    [-10.5, -47.8, 1.5, 0.95, 0.05],
    [-4.8, -46.8, 1.35, 0.9, 0.08],
    [1.2, -47.6, 1.4, 0.92, -0.06],
    [6.8, -48.2, 1.25, 0.85, -0.12],
    [-19.2, -43.6, 1.3, 0.88, -0.1],
    [-13.5, -44.2, 1.55, 1.0, 0.0],
    [-7.4, -43.2, 1.4, 0.92, 0.08],
    [-1.4, -43.6, 1.3, 0.88, 0.04],
    [4.4, -44.4, 1.25, 0.85, -0.05],
    [10.2, -45.2, 1.15, 0.8, -0.12],
    [-15.8, -40.2, 1.15, 0.78, -0.05],
    [-9.2, -39.8, 1.25, 0.82, 0.05],
    [-2.8, -40.2, 1.15, 0.78, 0.04],
    [3.2, -40.8, 1.1, 0.75, -0.04]
  ];
  ctx.fillStyle = tones.bellyCream;
  for (let i = 0; i < dapples.length; i++) {
    const [dx, dy, rx, ry, rot] = dapples[i];
    ctx.beginPath();
    ctx.ellipse(dx, dy, rx, ry, rot, 0, Math.PI * 2);
    ctx.globalAlpha = alpha * dappleAlpha * (i % 3 === 0 ? 0.95 : 0.76);
    ctx.fill();
  }

  // Delicate painterly fur-tuft strokes along lower flank & chest brisket
  ctx.strokeStyle = tones.coatDark;
  ctx.lineWidth = 0.65;
  ctx.lineCap = "round";
  ctx.globalAlpha = alpha * 0.24;
  ctx.beginPath();
  for (let fx = -16; fx <= 18; fx += 4.2) {
    ctx.moveTo(fx, -36.5 + (fx > 10 ? 1.5 : 0));
    ctx.lineTo(fx - 2.2, -34.2 + (fx > 10 ? 1.2 : 0));
  }
  ctx.stroke();

  ctx.restore(); // end torso clip

  // Moonlit / sunlit dorsal catch-light tracing rump, back saddle & withers
  ctx.beginPath();
  ctx.moveTo(-28.2, -46.8);
  ctx.bezierCurveTo(-23, -52.4, -14, -52.2, -6, -50.2);
  ctx.bezierCurveTo(1, -49.0, 7, -50.5, 13.5, -52.4);
  ctx.strokeStyle = tones.rim;
  ctx.lineWidth = 1.1;
  ctx.lineCap = "round";
  ctx.globalAlpha = alpha * 0.54;
  ctx.stroke();

  ctx.restore();
}

/** Draws the sculpted head, ears, expressive blinking eye, muzzle & optional antlers. */
function drawDeerHeadAndNeck(
  ctx: CanvasRenderingContext2D,
  d: DeerEntity,
  tones: DeerTones,
  alpha: number,
  time: number,
  isFleeing: boolean
): void {
  const isStag = d.hasAntlers && d.scale >= 0.78;
  const earAlert = isFleeing ? -0.22 : Math.sin(time * 2.1 + d.x * 0.05) * 0.065;
  const earFlick = Math.pow(Math.max(0, Math.sin(time * 1.15 + d.scale * 17)), 18) * 0.22;

  // Periodic natural eye blink (~every 4.2s, brief 0.15s close)
  const blinkPhase = (time * 0.24 + d.scale * 3.7) % 1;
  const isBlinking = !isFleeing && blinkPhase > 0.965;

  ctx.save();
  ctx.translate(18.5, -45.5);
  ctx.rotate(d.headDip.x);
  ctx.globalAlpha = alpha;

  // S-curved muscular neck flowing organically from withers & brisket
  ctx.beginPath();
  ctx.moveTo(-8.5, -5.8);
  ctx.bezierCurveTo(0.5, -11.5, 6.2, -20.5, 10.6, -29.2);
  ctx.lineTo(18.8, -25.8);
  ctx.bezierCurveTo(16.8, -14.5, 15.2, -1.5, 7.6, 12.6);
  ctx.bezierCurveTo(1.5, 14.5, -6.5, 9.5, -8.5, -5.8);
  ctx.closePath();

  const neckGrad = ctx.createLinearGradient(-2, -24, 18, 8);
  neckGrad.addColorStop(0.0, tones.coatDark);
  neckGrad.addColorStop(0.38, tones.coatBase);
  neckGrad.addColorStop(0.80, tones.coatLight);
  neckGrad.addColorStop(1.0, tones.bellyCream);
  ctx.fillStyle = neckGrad;
  ctx.fill();

  ctx.save();
  ctx.clip();

  // Pale cream throat bib curving smoothly under the chin down front of neck
  ctx.beginPath();
  ctx.moveTo(19.2, -23.5);
  ctx.bezierCurveTo(15.2, -14.5, 12.2, -3.5, 7.8, 9.5);
  ctx.lineTo(13.8, 12.5);
  ctx.lineTo(22.0, -23.5);
  ctx.closePath();
  ctx.fillStyle = tones.bellyCream;
  ctx.globalAlpha = alpha * (isStag ? 0.56 : 0.72);
  ctx.fill();

  // Shaggy winter neck ruff / mane fur on mature stags
  if (isStag) {
    ctx.strokeStyle = tones.coatDark;
    ctx.lineWidth = 1.1;
    ctx.lineCap = "round";
    ctx.globalAlpha = alpha * 0.44;
    ctx.beginPath();
    const tufts: Array<[number, number, number, number]> = [
      [14.2, -15.5, 11.2, -10.2],
      [13.4, -9.5, 9.8, -3.8],
      [11.8, -3.5, 7.6, 2.8],
      [9.8, 2.2, 5.2, 8.6],
      [6.2, -4.5, 2.4, 2.2],
      [4.2, 1.5, 0.2, 7.8]
    ];
    for (const [x0, y0, x1, y1] of tufts) {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Subtle lit edge along nape of neck
  ctx.beginPath();
  ctx.moveTo(-6.5, -6.2);
  ctx.bezierCurveTo(1.2, -12.0, 6.8, -20.8, 10.8, -28.8);
  ctx.strokeStyle = tones.rim;
  ctx.lineWidth = 0.9;
  ctx.globalAlpha = alpha * 0.48;
  ctx.stroke();

  // Head assembly
  ctx.globalAlpha = alpha;
  ctx.save();
  ctx.translate(14.8, -27.2);
  ctx.rotate(-d.headDip.x * 0.36);

  const drawEar = (ex: number, ey: number, rot: number, isNear: boolean) => {
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;

    // Leaf-shaped outer ear
    ctx.beginPath();
    ctx.moveTo(-1.2, 1.0);
    ctx.bezierCurveTo(-4.4, -4.8, -3.2, -10.8, 0.2, -14.2);
    ctx.bezierCurveTo(3.8, -10.4, 4.2, -4.4, 1.4, 0.8);
    ctx.closePath();
    ctx.fillStyle = isNear ? tones.coatBase : tones.farLimb;
    ctx.fill();

    // Signature dark outer ear rim
    ctx.strokeStyle = tones.coatDark;
    ctx.lineWidth = isNear ? 0.85 : 0.65;
    ctx.globalAlpha = alpha * (isNear ? 0.72 : 0.48);
    ctx.stroke();

    // Soft pale-cream inner ear hollow & fine inner fur tufts
    if (isNear) {
      ctx.beginPath();
      ctx.moveTo(-0.4, -1.2);
      ctx.bezierCurveTo(-2.1, -5.2, -1.5, -9.2, 0.1, -11.6);
      ctx.bezierCurveTo(1.7, -9.0, 2.0, -5.0, 0.5, -1.2);
      ctx.closePath();
      ctx.fillStyle = tones.bellyCream;
      ctx.globalAlpha = alpha * 0.72;
      ctx.fill();

      ctx.strokeStyle = tones.bellyCream;
      ctx.lineWidth = 0.55;
      ctx.globalAlpha = alpha * 0.68;
      ctx.beginPath();
      ctx.moveTo(-1.4, -3.6);
      ctx.lineTo(0.4, -4.8);
      ctx.moveTo(-1.2, -6.2);
      ctx.lineTo(0.5, -7.2);
      ctx.stroke();
    }
    ctx.restore();
  };

  // Far antler + far ear drawn behind the cranium for authentic 3D layering
  if (d.hasAntlers) {
    drawSculptedAntler(ctx, false, isStag, tones, alpha);
  }
  drawEar(2.4, -6.6, -0.18 + earAlert, false);

  // Sculpted cervidae head silhouette (forehead -> concave nasal bridge -> delicate muzzle -> cheek)
  ctx.beginPath();
  ctx.moveTo(-5.2, 2.4);
  ctx.bezierCurveTo(-4.8, -4.2, -0.5, -8.2, 5.2, -8.0);
  ctx.bezierCurveTo(8.8, -7.8, 10.6, -5.4, 13.8, -4.0);
  ctx.bezierCurveTo(17.2, -2.8, 20.6, -2.4, 22.6, -1.2);
  ctx.bezierCurveTo(23.8, -0.2, 23.4, 1.8, 21.2, 2.8);
  ctx.bezierCurveTo(17.6, 3.6, 13.2, 3.8, 9.2, 4.4);
  ctx.bezierCurveTo(4.0, 5.4, -1.8, 5.8, -5.2, 2.4);
  ctx.closePath();

  const headGrad = ctx.createLinearGradient(0, -8.5, 16, 5.5);
  headGrad.addColorStop(0.0, tones.coatDark);
  headGrad.addColorStop(0.48, tones.coatBase);
  headGrad.addColorStop(0.86, tones.coatLight);
  headGrad.addColorStop(1.0, tones.bellyCream);
  ctx.fillStyle = headGrad;
  ctx.fill();

  ctx.save();
  ctx.clip();

  // Pale cream chin, lower jaw & muzzle band behind the nose
  ctx.beginPath();
  ctx.ellipse(18.2, 1.6, 3.6, 2.4, -0.12, 0, Math.PI * 2);
  ctx.fillStyle = tones.bellyCream;
  ctx.globalAlpha = alpha * 0.72;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(4.5, 5.2);
  ctx.quadraticCurveTo(12.5, 4.2, 20.5, 2.4);
  ctx.strokeStyle = tones.bellyCream;
  ctx.lineWidth = 2.0;
  ctx.globalAlpha = alpha * 0.62;
  ctx.stroke();

  // Darker forehead & nasal bridge shading
  ctx.beginPath();
  ctx.moveTo(2.5, -7.8);
  ctx.quadraticCurveTo(11.5, -5.2, 20.5, -1.8);
  ctx.strokeStyle = tones.coatDark;
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = alpha * 0.36;
  ctx.stroke();

  // Dark velvety nose pad + nostril accent
  ctx.beginPath();
  ctx.ellipse(22.1, -0.3, 1.9, 1.55, 0.25, 0, Math.PI * 2);
  ctx.fillStyle = tones.coatDeep;
  ctx.globalAlpha = alpha;
  ctx.fill();

  // Delicate mouth / lower lip crease
  ctx.beginPath();
  ctx.moveTo(21.6, 1.4);
  ctx.quadraticCurveTo(18.5, 2.1, 15.6, 1.5);
  ctx.strokeStyle = tones.coatDeep;
  ctx.lineWidth = 0.65;
  ctx.globalAlpha = alpha * 0.72;
  ctx.stroke();

  ctx.restore(); // end head clip

  // Subtle moist specular sheen on tip of nose
  ctx.beginPath();
  ctx.arc(21.6, -0.8, 0.45, 0, Math.PI * 2);
  ctx.fillStyle = tones.specular;
  ctx.globalAlpha = alpha * 0.55;
  ctx.fill();

  // Expressive almond eye with pale orbital eye-ring & crisp specular catch-light
  ctx.save();
  ctx.translate(9.4, -2.8);
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.35, 1.7, -0.1, 0, Math.PI * 2);
  ctx.fillStyle = tones.bellyCream;
  ctx.globalAlpha = alpha * 0.48;
  ctx.fill();

  if (isBlinking) {
    ctx.beginPath();
    ctx.moveTo(-1.6, 0.1);
    ctx.quadraticCurveTo(0, 0.7, 1.6, -0.1);
    ctx.strokeStyle = tones.coatDeep;
    ctx.lineWidth = 0.9;
    ctx.globalAlpha = alpha * 0.92;
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.ellipse(0, 0, 1.65, 1.28, -0.12, 0, Math.PI * 2);
    ctx.fillStyle = tones.coatDeep;
    ctx.globalAlpha = alpha;
    ctx.fill();

    // Crisp moon/sun catch-light
    ctx.beginPath();
    ctx.arc(0.45, -0.38, 0.48, 0, Math.PI * 2);
    ctx.fillStyle = tones.specular;
    ctx.globalAlpha = alpha * 0.9;
    ctx.fill();
  }
  ctx.restore();

  // Soft crown/bridge rim catch-light
  ctx.beginPath();
  ctx.moveTo(0.2, -7.2);
  ctx.quadraticCurveTo(5.8, -7.8, 12.2, -4.4);
  ctx.strokeStyle = tones.rim;
  ctx.lineWidth = 0.75;
  ctx.globalAlpha = alpha * 0.46;
  ctx.stroke();

  // Near ear & near sculpted antler on top
  drawEar(-1.1, -6.0, -0.54 + earAlert - earFlick, true);
  if (d.hasAntlers) {
    drawSculptedAntler(ctx, true, isStag, tones, alpha);
  }

  ctx.restore(); // end head
  ctx.restore(); // end neck
}

/** Updates physics/behavior and renders a realistic woodland deer with articulated gait & fur detail. */
export function updateAndDrawDeer(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  palette: ForestPalette,
  d: DeerEntity,
  time: number,
  dt: number,
  onStartle?: (x: number, y: number, vx: number, vy: number) => void
): void {
  const { width, height, pointer, sensitivity, reducedMotion, isDarkTheme } = state;

  if (d.state === "hidden") {
    d.hideTimer -= dt;
    if (d.hideTimer <= 0) {
      const enterLeft = pointer.active ? pointer.x > width * 0.5 : Math.random() < 0.5;
      d.dir = enterLeft ? 1 : -1;
      d.x = enterLeft ? -55 : width + 55;
      d.state = "walk";
      d.stateTimer = 3.5 + Math.random() * 4;
      d.alpha = 0;
    }
    return;
  }

  const bodyCenterY = d.y - 46 * d.scale;
  const startleRadius = (135 + 35 * sensitivity) * Math.max(0.85, d.scale);
  if (pointer.active && !reducedMotion) {
    const dx = d.x - pointer.x;
    const dy = bodyCenterY - pointer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < startleRadius) {
      if (d.state !== "flee") {
        onStartle?.(d.x, d.y - 16, (dx >= 0 ? 1 : -1) * 620, -240);
      }
      d.state = "flee";
      d.dir = dx >= 0 ? 1 : -1;
      d.stateTimer = 1.6;
    }
  }

  if (reducedMotion) {
    d.vx = 0;
  } else if (d.state === "flee") {
    d.stateTimer -= dt;
    const targetVx = d.dir * d.fleeSpeed;
    d.vx += (targetVx - d.vx) * Math.min(1, dt * 8);
    d.gaitPhase += dt * 13.5;

    if (d.x < -75 || d.x > width + 75) {
      d.state = "hidden";
      d.vx = 0;
      d.hideTimer = 1.8 + Math.random() * 2.2;
      return;
    }
    if (d.stateTimer <= 0) {
      d.state = "walk";
      d.stateTimer = 2.5 + Math.random() * 3.5;
    }
  } else if (d.state === "walk") {
    d.stateTimer -= dt;
    const targetVx = d.dir * d.walkSpeed;
    d.vx += (targetVx - d.vx) * Math.min(1, dt * 4);
    d.gaitPhase += dt * 4.2;

    const minX = width * 0.08;
    const maxX = width * 0.92;
    if (d.x < minX && d.dir < 0) d.dir = 1;
    if (d.x > maxX && d.dir > 0) d.dir = -1;

    if (d.stateTimer <= 0) {
      d.state = "graze";
      d.stateTimer = 2.2 + Math.random() * 2.8;
    }
  } else {
    d.stateTimer -= dt;
    d.vx += (0 - d.vx) * Math.min(1, dt * 5);
    if (d.stateTimer <= 0) {
      d.state = "walk";
      if (Math.random() < 0.35) d.dir *= -1;
      d.stateTimer = 3.2 + Math.random() * 4.2;
    }
  }

  d.x += d.vx * dt;
  d.y = getFloorY(d.x, width, height, "near") + 1;
  d.alpha = Math.min(1, d.alpha + dt * 1.8);

  const targetHeadDip =
    d.state === "graze"
      ? 0.78 + Math.sin(time * 2.6 + d.x * 0.02) * 0.06
      : d.state === "flee"
        ? -0.15
        : 0;
  const targetTailLift = d.state === "flee" ? 1 : 0;
  if (!reducedMotion) {
    stepSpring(d.headDip, targetHeadDip, dt, 65, 11);
    stepSpring(d.tailLift, targetTailLift, dt, 110, 12);
  } else {
    d.headDip.x = 0.25;
    d.tailLift.x = 0;
  }

  const isFleeing = d.state === "flee";
  const moveRatio = clamp(Math.abs(d.vx) / d.walkSpeed, 0, 1.8);
  const jumpY = isFleeing
    ? Math.max(0, Math.sin(d.gaitPhase)) * 12
    : Math.abs(Math.sin(d.gaitPhase)) * 1.2 * Math.min(1, moveRatio);
  const bodyPitch = isFleeing ? Math.cos(d.gaitPhase) * 0.075 : 0;
  const breathOffset = reducedMotion ? 0 : Math.sin(time * 1.9 + d.scale * 11) * 0.45;

  const baseAlpha = d.alpha * (d.scale < 0.65 ? 0.88 : 0.96);
  const tones = buildDeerTones(d, palette, isDarkTheme);

  // Soft ground contact shadow anchored directly to meadow floor
  ctx.save();
  ctx.translate(d.x, d.y + 1.2);
  const shadowScale = clamp(1 - jumpY * 0.025, 0.62, 1);
  ctx.beginPath();
  ctx.ellipse(0, 0, 31 * d.scale * shadowScale, 4.2 * d.scale * shadowScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = rgba(palette.barkShadow, (isDarkTheme ? 0.36 : 0.24) * d.alpha * shadowScale);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(d.x, d.y - jumpY);
  ctx.scale(d.dir * d.scale, d.scale);
  ctx.rotate(bodyPitch);

  const stride = isFleeing ? 18 : 9.5 * Math.min(1, moveRatio);
  const lift = isFleeing ? 13 : 4.2 * Math.min(1, moveRatio);

  const hindLegPose = (phaseOffset: number, hipX: number): [Point2D, Point2D, Point2D, Point2D] => {
    const p = d.gaitPhase + phaseOffset;
    const swing = Math.sin(p) * stride;
    const stepUp = Math.max(0, Math.cos(p)) * lift;
    return [
      { x: hipX, y: -42.5 },
      { x: hipX + 4.8 + swing * 0.32, y: -27.2 - stepUp * 0.35 },
      { x: hipX - 4.2 + swing * 0.65, y: -14.2 - stepUp * 0.68 },
      { x: hipX - 1.5 + swing, y: -stepUp }
    ];
  };

  const frontLegPose = (phaseOffset: number, shX: number): [Point2D, Point2D, Point2D, Point2D] => {
    const p = d.gaitPhase + phaseOffset;
    const swing = Math.sin(p) * stride;
    const stepUp = Math.max(0, Math.cos(p)) * lift;
    return [
      { x: shX, y: -41.5 },
      { x: shX - 1.6 + swing * 0.28, y: -25.8 - stepUp * 0.3 },
      { x: shX + 1.0 + swing * 0.68 + (isFleeing ? 4 : 0), y: -13.0 - stepUp * 0.72 },
      { x: shX + 1.6 + swing, y: -stepUp }
    ];
  };

  const backFar = hindLegPose(isFleeing ? 0.3 : Math.PI, -21);
  const frontFar = frontLegPose(isFleeing ? Math.PI + 0.25 : 0, 17);
  const backNear = hindLegPose(0, -23);
  const frontNear = frontLegPose(Math.PI, 19);

  // 1) Recessed far legs
  drawAnatomicalLeg(ctx, backFar, true, false, tones, baseAlpha * 0.94);
  drawAnatomicalLeg(ctx, frontFar, false, false, tones, baseAlpha * 0.94);

  // 2) Fluffy bi-colored tail
  drawDeerTail(ctx, d.tailLift.x, tones, baseAlpha);

  // 3) Sculpted muscular torso with dapples, rump mirror & fur tufts
  drawDeerTorso(ctx, d, assets, tones, baseAlpha, breathOffset);

  // 4) S-curved neck, stag mane ruff, sculpted head, ears, blinking eye & tapered antlers
  drawDeerHeadAndNeck(ctx, d, tones, baseAlpha, time, isFleeing);

  // 5) Foreground articulated near legs (shoulder & haunch sit naturally over torso/neck base)
  drawAnatomicalLeg(ctx, backNear, true, true, tones, baseAlpha);
  drawAnatomicalLeg(ctx, frontNear, false, true, tones, baseAlpha);

  ctx.restore();
}
