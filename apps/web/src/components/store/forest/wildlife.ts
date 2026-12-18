import { clamp, mixHex, rgba, stepSpring } from "./palette";
import { getFloorY } from "./scene-builder";
import { drawLeaf } from "./stamps";
import type { DeerEntity, ForestAssets, ForestPalette, ForestState } from "./types";

interface LegPoint {
  x: number;
  y: number;
}

export function maybeSpawnLeaf(state: ForestState, x: number, y: number, vx: number, vy: number): void {
  if (state.driftingLeaves.length > 26 || state.reducedMotion) return;
  const speed = Math.hypot(vx, vy);
  if (speed < 480 || Math.random() > 0.22) return;
  const accentChoice = Math.random() < 0.22 ? "gold" : Math.random() < 0.5 ? "goldAccent" : "leaf";
  state.driftingLeaves.push({
    x,
    y,
    vx: clamp(vx * 0.16, -90, 90) + (Math.random() - 0.5) * 30,
    vy: clamp(vy * 0.08, -40, 20) + 18 + Math.random() * 25,
    rot: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * 3.5,
    size: 7 + Math.random() * 6,
    life: 1,
    decay: 0.18 + Math.random() * 0.14,
    accentChoice
  });
}

function drawDeerLeg(
  ctx: CanvasRenderingContext2D,
  pts: [LegPoint, LegPoint, LegPoint, LegPoint],
  widths: [number, number, number],
  fillCol: string,
  hoofCol: string,
  alpha: number
): void {
  const [p0, p1, p2, p3] = pts;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = fillCol;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.beginPath();
  ctx.moveTo(p0.x - widths[0] * 0.5, p0.y);
  ctx.lineTo(p1.x - widths[1] * 0.5, p1.y);
  ctx.lineTo(p2.x - widths[2] * 0.45, p2.y);
  ctx.lineTo(p2.x + widths[2] * 0.45, p2.y);
  ctx.lineTo(p1.x + widths[1] * 0.5, p1.y);
  ctx.lineTo(p0.x + widths[0] * 0.5, p0.y);
  ctx.closePath();
  ctx.fillStyle = fillCol;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(p2.x, p2.y);
  ctx.lineTo(p3.x - 1.2, p3.y - 2.2);
  ctx.lineWidth = widths[2];
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(p3.x - 2.2, p3.y - 2.8);
  ctx.lineTo(p3.x + 2.4, p3.y + 0.2);
  ctx.lineTo(p3.x - 1.6, p3.y + 0.5);
  ctx.closePath();
  ctx.fillStyle = hoofCol;
  ctx.fill();
  ctx.restore();
}

export function updateAndDrawDeer(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  palette: ForestPalette,
  d: DeerEntity,
  time: number,
  dt: number
): void {
  const { width, height, pointer, sensitivity, reducedMotion } = state;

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
        maybeSpawnLeaf(state, d.x, d.y - 16, (dx >= 0 ? 1 : -1) * 620, -240);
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

  const baseAlpha = d.alpha * (d.scale < 0.65 ? 0.84 : 0.94);
  const bodyCol = palette.deerBody;
  const darkCoat = mixHex(palette.deerBody, palette.barkShadow, 0.35);
  const farLegCol = mixHex(palette.deerBody, palette.bgCanvas, 0.28);
  const bellyCol = palette.deerBelly;
  const rimCol = palette.deerRim;
  const hoofCol = palette.barkShadow;

  ctx.save();
  ctx.translate(d.x, d.y - jumpY);
  ctx.scale(d.dir * d.scale, d.scale);
  ctx.rotate(bodyPitch);

  const stride = isFleeing ? 18 : 9.5 * Math.min(1, moveRatio);
  const lift = isFleeing ? 13 : 4.2 * Math.min(1, moveRatio);

  const hindLegPose = (phaseOffset: number, hipX: number): [LegPoint, LegPoint, LegPoint, LegPoint] => {
    const p = d.gaitPhase + phaseOffset;
    const swing = Math.sin(p) * stride;
    const stepUp = Math.max(0, Math.cos(p)) * lift;
    return [
      { x: hipX, y: -42 },
      { x: hipX + 4.5 + swing * 0.32, y: -27 - stepUp * 0.35 },
      { x: hipX - 3.8 + swing * 0.65, y: -14 - stepUp * 0.68 },
      { x: hipX - 1.5 + swing, y: -stepUp }
    ];
  };

  const frontLegPose = (phaseOffset: number, shX: number): [LegPoint, LegPoint, LegPoint, LegPoint] => {
    const p = d.gaitPhase + phaseOffset;
    const swing = Math.sin(p) * stride;
    const stepUp = Math.max(0, Math.cos(p)) * lift;
    return [
      { x: shX, y: -41 },
      { x: shX - 1.8 + swing * 0.28, y: -26 - stepUp * 0.3 },
      { x: shX + 0.8 + swing * 0.68 + (isFleeing ? 4 : 0), y: -13 - stepUp * 0.72 },
      { x: shX + 1.5 + swing, y: -stepUp }
    ];
  };

  const backFar = hindLegPose(isFleeing ? 0.3 : Math.PI, -21);
  const frontFar = frontLegPose(isFleeing ? Math.PI + 0.25 : 0, 17);
  const backNear = hindLegPose(0, -23);
  const frontNear = frontLegPose(Math.PI, 19);

  drawDeerLeg(ctx, backFar, [8.5, 4.8, 2.2], farLegCol, hoofCol, baseAlpha * 0.92);
  drawDeerLeg(ctx, frontFar, [6.2, 3.6, 2.0], farLegCol, hoofCol, baseAlpha * 0.92);

  ctx.save();
  ctx.translate(-29, -49);
  ctx.rotate(-0.35 - d.tailLift.x * 1.25);
  ctx.globalAlpha = baseAlpha;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-7, -3.5, -12, 2.5);
  ctx.quadraticCurveTo(-5, 6.5, 0, 3);
  ctx.closePath();
  ctx.fillStyle = d.tailLift.x > 0.28 ? bellyCol : darkCoat;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = baseAlpha;
  ctx.beginPath();
  ctx.moveTo(-27, -49);
  ctx.bezierCurveTo(-17, -53, -3, -50, 12, -50);
  ctx.bezierCurveTo(21, -50, 26, -46, 27, -40);
  ctx.bezierCurveTo(27, -33, 21, -29, 13, -30);
  ctx.bezierCurveTo(3, -30, -8, -33, -17, -34);
  ctx.bezierCurveTo(-26, -35, -32, -41, -27, -49);
  ctx.closePath();
  ctx.fillStyle = assets.deerCoatGrad || bodyCol;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(15, -31);
  ctx.quadraticCurveTo(2, -31, -13, -35);
  ctx.strokeStyle = bellyCol;
  ctx.lineWidth = 2.6;
  ctx.globalAlpha = baseAlpha * 0.72;
  ctx.stroke();

  ctx.fillStyle = bellyCol;
  ctx.globalAlpha = baseAlpha * (d.scale < 0.7 ? 0.58 : 0.38);
  const spots: Array<[number, number, number]> = [
    [-16, -45, 1.3],
    [-10, -47, 1.1],
    [-4, -44, 1.4],
    [3, -46, 1.2],
    [-13, -41, 1.1],
    [-6, -40, 1.2],
    [1, -41, 1.1],
    [8, -44, 1.0]
  ];
  for (const [sx, sy, sr] of spots) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.moveTo(-26, -49);
  ctx.bezierCurveTo(-15, -53, 0, -50, 16, -50);
  ctx.strokeStyle = rimCol;
  ctx.lineWidth = 1.15;
  ctx.globalAlpha = baseAlpha * 0.48;
  ctx.stroke();
  ctx.restore();

  drawDeerLeg(ctx, backNear, [9.2, 5.0, 2.3], bodyCol, hoofCol, baseAlpha);
  drawDeerLeg(ctx, frontNear, [6.6, 3.8, 2.1], bodyCol, hoofCol, baseAlpha);

  ctx.save();
  ctx.translate(19, -46);
  ctx.rotate(d.headDip.x);
  ctx.globalAlpha = baseAlpha;

  ctx.beginPath();
  ctx.moveTo(-6, 5);
  ctx.bezierCurveTo(2, -7, 8, -18, 12, -28);
  ctx.lineTo(19, -25);
  ctx.bezierCurveTo(17, -12, 14, 2, 7, 13);
  ctx.closePath();
  ctx.fillStyle = assets.deerNeckGrad || bodyCol;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(18, -21);
  ctx.quadraticCurveTo(14, -4, 7, 11);
  ctx.strokeStyle = bellyCol;
  ctx.lineWidth = 2.0;
  ctx.globalAlpha = baseAlpha * 0.68;
  ctx.stroke();

  ctx.globalAlpha = baseAlpha;
  ctx.save();
  ctx.translate(15, -26);
  ctx.rotate(-d.headDip.x * 0.35);

  ctx.beginPath();
  ctx.moveTo(-5, 2);
  ctx.quadraticCurveTo(-3, -6.5, 5, -7.5);
  ctx.lineTo(12, -4.5);
  ctx.lineTo(20, -2.2);
  ctx.quadraticCurveTo(22, 0.5, 19, 2.5);
  ctx.lineTo(7, 4.5);
  ctx.quadraticCurveTo(0, 5.5, -5, 2);
  ctx.closePath();
  ctx.fillStyle = bodyCol;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(20.2, -0.5, 1.35, 0, Math.PI * 2);
  ctx.fillStyle = hoofCol;
  ctx.fill();

  const earAlert = isFleeing ? -0.2 : Math.sin(time * 2.1 + d.x * 0.05) * 0.06;
  const drawEar = (ex: number, ey: number, rot: number, col: string) => {
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-3.6, -6, 0, -13);
    ctx.quadraticCurveTo(3.6, -6, 0, 0);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.quadraticCurveTo(-1.4, -6, 0, -10.5);
    ctx.quadraticCurveTo(1.4, -6, 0, -2);
    ctx.fillStyle = bellyCol;
    ctx.globalAlpha = baseAlpha * 0.55;
    ctx.fill();
    ctx.restore();
  };
  drawEar(-0.5, -6, -0.52 + earAlert, bodyCol);
  drawEar(2.5, -6.5, -0.2 + earAlert, farLegCol);

  ctx.beginPath();
  ctx.arc(7.8, -2.5, 1.35, 0, Math.PI * 2);
  ctx.fillStyle = hoofCol;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(8.2, -2.8, 0.55, 0, Math.PI * 2);
  ctx.fillStyle = rimCol;
  ctx.fill();

  if (d.hasAntlers) {
    ctx.globalAlpha = baseAlpha * 0.94;
    ctx.strokeStyle = palette.deerAntler;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(3, -6.5);
    ctx.bezierCurveTo(-1, -18, 4, -29, 13, -36);
    ctx.moveTo(3, -19);
    ctx.quadraticCurveTo(-3, -24, -2, -31);
    ctx.moveTo(7, -28);
    ctx.quadraticCurveTo(8, -35, 11, -39);
    ctx.stroke();

    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(1, -6);
    ctx.bezierCurveTo(-5, -18, 1, -30, 12, -39);
    ctx.stroke();

    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.quadraticCurveTo(7, -14, 11, -19);
    ctx.moveTo(-1, -20);
    ctx.quadraticCurveTo(-7, -25, -6, -32);
    ctx.moveTo(4, -29);
    ctx.quadraticCurveTo(4, -36, 7, -42);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
  ctx.restore();
}

export function drawPerchedOwl(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  palette: ForestPalette,
  ox: number,
  oy: number,
  branchAngle: number,
  time: number,
  dt: number
): void {
  const { owlState, pointer, reducedMotion, isDarkTheme } = state;

  if (!reducedMotion) {
    owlState.blinkTimer -= dt;
    if (owlState.blinkTimer <= 0) {
      owlState.blinkDur = 0.16;
      owlState.blinkTimer = 2.6 + Math.random() * 3.4;
    }
    if (owlState.blinkDur > 0) owlState.blinkDur -= dt;
  }
  const isBlinking = owlState.blinkDur > 0;

  let targetTilt = Math.sin(time * 0.9) * 0.05;
  let headOffset = 0;
  if (pointer.active && !reducedMotion) {
    const dx = pointer.x - ox;
    const dy = pointer.y - (oy - 18);
    const dist = Math.hypot(dx, dy);
    if (dist < 220) {
      const factor = 1 - dist / 220;
      targetTilt = clamp((dy / 160) * 0.24, -0.25, 0.25) * factor;
      headOffset = clamp((dx / 120) * 2.4, -2.5, 2.5) * factor;
    }
  }
  if (!reducedMotion) stepSpring(owlState.headTilt, targetTilt, dt, 90, 12);

  const bodyCol = mixHex(palette.nearBark, palette.deerBody, 0.55);
  const bellyCol = palette.deerBelly;
  const eyeCol = palette.gold;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(clamp((branchAngle + Math.PI * 0.5) * 0.18, -0.18, 0.18));

  ctx.strokeStyle = palette.barkShadow;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-4, -1);
  ctx.lineTo(-5, 2.5);
  ctx.moveTo(-2, -1);
  ctx.lineTo(-2, 3);
  ctx.moveTo(3, -1);
  ctx.lineTo(3, 3);
  ctx.moveTo(5, -1);
  ctx.lineTo(6, 2.5);
  ctx.stroke();

  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.ellipse(0, -11, 8.2, 11.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = bellyCol;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.ellipse(0, -10, 5.0, 7.6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.92;
  ctx.fillStyle = mixHex(bodyCol, palette.barkShadow, 0.32);
  ctx.beginPath();
  ctx.ellipse(-owlState.lookDir * 4.5, -10, 3.6, 9.2, owlState.lookDir * 0.18, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-owlState.lookDir * 3, -2);
  ctx.lineTo(-owlState.lookDir * 7, 5);
  ctx.lineTo(-owlState.lookDir * 1.5, 4);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.translate(headOffset * 0.4, -22);
  ctx.rotate(owlState.headTilt.x);

  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.arc(0, 0, 7.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-6, -3);
  ctx.lineTo(-8.5, -9.5);
  ctx.lineTo(-2.5, -6);
  ctx.moveTo(6, -3);
  ctx.lineTo(8.5, -9.5);
  ctx.lineTo(2.5, -6);
  ctx.fill();

  ctx.fillStyle = bellyCol;
  ctx.globalAlpha = 0.78;
  ctx.beginPath();
  ctx.ellipse(-2.6 + headOffset * 0.35, 0.2, 3.0, 3.3, 0, 0, Math.PI * 2);
  ctx.ellipse(2.6 + headOffset * 0.35, 0.2, 3.0, 3.3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.96;
  for (const ex of [-2.5, 2.5]) {
    const px = ex + headOffset * 0.45;
    if (isBlinking) {
      ctx.strokeStyle = palette.barkShadow;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px - 1.7, 0);
      ctx.lineTo(px + 1.7, 0);
      ctx.stroke();
    } else {
      if (isDarkTheme) {
        ctx.fillStyle = rgba(eyeCol, 0.34);
        ctx.beginPath();
        ctx.arc(px, 0, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = eyeCol;
      ctx.beginPath();
      ctx.arc(px, 0, 1.85, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = palette.barkShadow;
      ctx.beginPath();
      ctx.arc(px, 0, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = palette.gold;
  ctx.beginPath();
  ctx.moveTo(headOffset * 0.45 - 1.2, 1.5);
  ctx.lineTo(headOffset * 0.45 + 1.2, 1.5);
  ctx.lineTo(headOffset * 0.45, 4.0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

export function drawButterflies(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  palette: ForestPalette,
  time: number,
  dt: number
): void {
  const { butterflies, flowers, width, height, pointer, sensitivity, reducedMotion } = state;

  for (const bf of butterflies) {
    if (!reducedMotion) {
      bf.wingPhase += bf.flapSpeed * dt;
      const fl = flowers[bf.targetIdx % Math.max(1, flowers.length)];
      if (fl) {
        const goalX = fl.x;
        const goalY = fl.y - fl.stemH - 10;
        const dx = goalX - bf.x;
        const dy = goalY - bf.y;
        const distGoal = Math.hypot(dx, dy);
        if (distGoal < 18) {
          bf.restTimer += dt;
          if (bf.restTimer > 1.4) {
            bf.restTimer = 0;
            bf.targetIdx = Math.floor(Math.random() * flowers.length);
          }
        } else {
          bf.vx += (dx / distGoal) * 32 * dt;
          bf.vy += (dy / distGoal) * 24 * dt;
        }
      }

      bf.vx += Math.sin(time * 1.9 + bf.wanderPhase) * 28 * dt;
      bf.vy += Math.cos(time * 2.4 + bf.wanderPhase * 1.3) * 22 * dt;

      if (pointer.active) {
        const pdx = bf.x - pointer.x;
        const pdy = bf.y - pointer.y;
        const pdist = Math.hypot(pdx, pdy);
        if (pdist < 135 && pdist > 1) {
          const boost = (1 - pdist / 135) * 240 * dt * sensitivity;
          bf.vx += (pdx / pdist) * boost + pointer.vx * 0.08 * dt;
          bf.vy += (pdy / pdist) * boost - 45 * dt;
          bf.wingPhase += 12 * dt;
          bf.restTimer = 0;
        }
      }

      bf.vx = clamp(bf.vx * 0.975, -95, 95);
      bf.vy = clamp(bf.vy * 0.975, -65, 65);
      bf.x += bf.vx * dt;
      bf.y += bf.vy * dt;

      if (bf.x < -16) bf.x = width + 16;
      if (bf.x > width + 16) bf.x = -16;
      if (bf.y < height * 0.25) bf.vy += 40 * dt;
      if (bf.y > height - 16) bf.vy -= 55 * dt;
    }

    const wingCol = palette[bf.tone] || palette.goldAccent;
    const trimCol = mixHex(wingCol, palette.barkShadow, 0.45);
    const flap = reducedMotion ? 0.8 : 0.22 + 0.78 * Math.abs(Math.sin(bf.wingPhase));
    const heading = Math.atan2(bf.vy, bf.vx);
    const bobY = reducedMotion ? 0 : Math.sin(bf.wingPhase) * 1.8;

    ctx.save();
    ctx.translate(bf.x, bf.y + bobY);
    ctx.rotate(clamp(heading * 0.22, -0.45, 0.45));
    ctx.globalAlpha = 0.88;

    const s = bf.size;
    for (const side of [-1, 1] as const) {
      ctx.save();
      ctx.scale(side * flap, 1);

      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.bezierCurveTo(s * 0.6, -s * 1.05, s * 1.35, -s * 0.85, s * 1.15, -s * 0.05);
      ctx.bezierCurveTo(s * 0.8, s * 0.15, s * 0.35, s * 0.1, 0, 1);
      ctx.closePath();
      ctx.fillStyle = wingCol;
      ctx.fill();
      ctx.strokeStyle = trimCol;
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, 1);
      ctx.bezierCurveTo(s * 0.6, s * 0.15, s * 0.98, s * 0.45, s * 0.72, s * 0.88);
      ctx.bezierCurveTo(s * 0.35, s * 1.02, s * 0.1, s * 0.6, 0, 3);
      ctx.closePath();
      ctx.fillStyle = mixHex(wingCol, palette.textSecondary, 0.22);
      ctx.fill();
      ctx.strokeStyle = trimCol;
      ctx.lineWidth = 0.7;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(s * 0.68, -s * 0.42, s * 0.13, 0, Math.PI * 2);
      ctx.fillStyle = palette.gold;
      ctx.globalAlpha = 0.72;
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = trimCol;
    ctx.beginPath();
    ctx.ellipse(0, 1, 1.05, s * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = trimCol;
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(-0.4, -s * 0.3);
    ctx.quadraticCurveTo(-s * 0.2, -s * 0.65, -s * 0.35, -s * 0.72);
    ctx.moveTo(0.4, -s * 0.3);
    ctx.quadraticCurveTo(s * 0.2, -s * 0.65, s * 0.35, -s * 0.72);
    ctx.stroke();

    ctx.restore();
  }
}

export function drawFireflies(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  palette: ForestPalette,
  time: number,
  dt: number
): void {
  const { fireflies, width, height, pointer, reducedMotion } = state;

  for (const ff of fireflies) {
    if (!reducedMotion) {
      ff.trail.push({ x: ff.x, y: ff.y });
      if (ff.trail.length > 6) ff.trail.shift();

      ff.vx += Math.sin(time * ff.speed + ff.phase) * 14 * dt;
      ff.vy += Math.cos(time * ff.speed * 1.2 + ff.phase) * 10 * dt;
      ff.vx = clamp(ff.vx * 0.992, -38, 38);
      ff.vy = clamp(ff.vy * 0.992, -26, 26);

      ff.x += ff.vx * dt;
      ff.y += ff.vy * dt;

      if (pointer.active) {
        const dx = ff.x - pointer.x;
        const dy = ff.y - pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 130 && dist > 1) {
          const push = (1 - dist / 130) * 190 * dt;
          ff.vx += (dx / dist) * push + pointer.vx * 0.04 * dt;
          ff.vy += (dy / dist) * push + pointer.vy * 0.04 * dt;
        }
      }

      if (ff.x < -12) {
        ff.x = width + 12;
        ff.trail.length = 0;
      }
      if (ff.x > width + 12) {
        ff.x = -12;
        ff.trail.length = 0;
      }
      if (ff.y < height * 0.14) ff.y = height * 0.86;
      if (ff.y > height * 0.94) ff.y = height * 0.22;
    }

    const pulse = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(time * 2.5 + ff.phase));

    if (!state.isDarkTheme) {
      // Shimmering warm golden sunlit dust motes that brighten inside the diagonal sunbeam corridor
      const sunX = width * 0.8;
      const sunY = height * 0.165;
      const beamAngle = Math.atan2(ff.y - sunY, ff.x - sunX);
      const inBeam = clamp(1 - Math.abs(beamAngle - 2.14) / 0.44, 0, 1);
      const moteAlpha = pulse * (0.42 + inBeam * 0.56);
      const glowR = ff.r * (3.8 + inBeam * 2.8);
      if (assets.glowSprites.sunMote) {
        ctx.globalAlpha = moteAlpha * 0.86;
        ctx.drawImage(assets.glowSprites.sunMote, ff.x - glowR, ff.y - glowR, glowR * 2, glowR * 2);
      }
      ctx.globalAlpha = moteAlpha;
      ctx.fillStyle = ff.tone === "gold" ? palette.sunCore : palette.sunBeam;
      ctx.beginPath();
      ctx.arc(ff.x, ff.y, ff.r * (0.7 + inBeam * 0.34), 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    const col = ff.tone === "gold" ? palette.gold : palette.celestialAccent;

    if (ff.trail.length > 1) {
      ctx.globalAlpha = pulse * 0.24;
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1, ff.r * 0.65);
      ctx.beginPath();
      ctx.moveTo(ff.trail[0].x, ff.trail[0].y);
      for (let i = 1; i < ff.trail.length; i++) {
        ctx.lineTo(ff.trail[i].x, ff.trail[i].y);
      }
      ctx.lineTo(ff.x, ff.y);
      ctx.stroke();
    }

    const glowR = ff.r * 4.4;
    const gSprite = ff.tone === "gold" ? assets.glowSprites.gold : assets.glowSprites.celestialAccent;
    if (gSprite) {
      ctx.globalAlpha = pulse;
      ctx.drawImage(gSprite, ff.x - glowR, ff.y - glowR, glowR * 2, glowR * 2);
    }

    ctx.globalAlpha = pulse * 0.96;
    ctx.fillStyle = mixHex(col, palette.textSecondary, 0.35);
    ctx.beginPath();
    ctx.arc(ff.x, ff.y, ff.r * 0.82, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawDriftingLeaves(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  palette: ForestPalette,
  dt: number
): void {
  const { driftingLeaves, height } = state;
  for (let i = driftingLeaves.length - 1; i >= 0; i--) {
    const dl = driftingLeaves[i];
    dl.x += (dl.vx + Math.sin(dl.rot * 2) * 14) * dt;
    dl.y += dl.vy * dt;
    dl.vx *= 0.985;
    dl.rot += dl.vRot * dt;
    dl.life -= dl.decay * dt;

    if (dl.life <= 0 || dl.y > height + 20) {
      driftingLeaves.splice(i, 1);
      continue;
    }
    const col =
      dl.accentChoice === "gold"
        ? palette.gold
        : dl.accentChoice === "goldAccent"
          ? palette.goldAccent
          : palette.leafSage;
    drawLeaf(ctx, dl.x, dl.y, dl.rot, dl.size, 0.4, col, palette.leafRim, dl.life * 0.8);
  }
}
