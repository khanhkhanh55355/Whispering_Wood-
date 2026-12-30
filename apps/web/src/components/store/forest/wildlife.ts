import { updateAndDrawDeer as renderDetailedDeer } from "./deer";
import { clamp, mixHex, rgba, stepSpring } from "./palette";
import { drawLeaf } from "./stamps";
import type { DeerEntity, ForestAssets, ForestPalette, ForestState } from "./types";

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

export function updateAndDrawDeer(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  palette: ForestPalette,
  d: DeerEntity,
  time: number,
  dt: number
): void {
  renderDetailedDeer(ctx, state, assets, palette, d, time, dt, (x, y, vx, vy) => {
    maybeSpawnLeaf(state, x, y, vx, vy);
  });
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
