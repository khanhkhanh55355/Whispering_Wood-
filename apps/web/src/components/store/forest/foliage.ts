import { clamp, mixHex, rgba, stepSpring } from "./palette";
import { drawLeafStamp } from "./stamps";
import { drawPerchedOwl, maybeSpawnLeaf } from "./wildlife";
import type { BranchNode, ForestAssets, ForestPalette, ForestState, MainTree } from "./types";

export function updateAndDrawTree(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  palette: ForestPalette,
  tree: MainTree,
  time: number,
  dt: number
): void {
  const { width, dpr, pointer, sensitivity, reducedMotion, isDarkTheme, owlState } = state;
  const isNear = tree.layer === "near";
  const barkCol = isNear ? palette.nearBark : palette.midBark;
  const barkShadow = mixHex(barkCol, palette.barkShadow, 0.56);
  const depthAlpha = isNear ? 0.96 : 0.78;
  const sideSign = tree.x < width * 0.5 ? 1 : -1;

  function walk(branch: BranchNode, startX: number, startY: number, parentAngle: number, windAmbient: number): void {
    const depthFactor = 0.55 + branch.depth * 0.38;
    const gust =
      Math.sin(time * 1.15 + branch.phase + startX * 0.004) * 0.026 * depthFactor +
      Math.sin(time * 2.3 + branch.phase * 1.7) * 0.011 * depthFactor;

    let pointerForce = 0;
    if (pointer.active) {
      const dx = branch.worldTipX - pointer.x;
      const dy = branch.worldTipY - pointer.y;
      const dist = Math.hypot(dx, dy);
      const radius = isNear ? 235 : 195;
      if (dist < radius) {
        const falloff = Math.pow(1 - dist / radius, 1.6);
        const swipePush = clamp(pointer.vx * 0.00028, -0.36, 0.36);
        const repel = (dx >= 0 ? 1 : -1) * 0.06;
        pointerForce = (swipePush + repel) * falloff * sensitivity * (0.42 + branch.depth * 0.28);

        if (branch.depth >= 1 && dist < 135) {
          maybeSpawnLeaf(state, branch.worldTipX, branch.worldTipY, pointer.vx, pointer.vy);
        }
      }
    }

    const targetAngle = clamp(gust + windAmbient * depthFactor + pointerForce, -0.45, 0.45);
    if (!reducedMotion) {
      stepSpring(branch.spring, targetAngle, dt, branch.stiffness, branch.damping);
    } else {
      branch.spring.x = 0;
    }

    const angle = parentAngle + branch.relAngle + branch.spring.x;
    const endX = startX + Math.cos(angle) * branch.length;
    const endY = startY + Math.sin(angle) * branch.length;
    branch.worldTipX = endX;
    branch.worldTipY = endY;

    if (branch.depth === 1 && branch.boughSprite) {
      const sp = branch.boughSprite;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      ctx.setTransform(cos * dpr, sin * dpr, -sin * dpr, cos * dpr, startX * dpr, startY * dpr);
      ctx.globalAlpha = depthAlpha;
      ctx.drawImage(sp.canvas, -sp.ox, -sp.oy, sp.w, sp.h);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      if (branch === owlState.branch) {
        const midX = (startX + endX) * 0.5;
        const midY = (startY + endY) * 0.5;
        const ctrlX = midX - Math.sin(angle) * branch.length * branch.curve;
        const ctrlY = midY + Math.cos(angle) * branch.length * branch.curve;
        const ot = 0.44;
        const ou = 1 - ot;
        const ox = ou * ou * startX + 2 * ou * ot * ctrlX + ot * ot * endX;
        const oy = ou * ou * startY + 2 * ou * ot * ctrlY + ot * ot * endY - branch.thickness * 0.225;
        drawPerchedOwl(ctx, state, palette, ox, oy, angle, time, dt);
      }
      return;
    }

    const midX = (startX + endX) * 0.5;
    const midY = (startY + endY) * 0.5;
    const perpX = -Math.sin(angle);
    const perpY = Math.cos(angle);
    const ctrlX = midX + perpX * branch.length * branch.curve;
    const ctrlY = midY + perpY * branch.length * branch.curve;

    const t0 = branch.thickness * 0.5;
    const t1 = Math.max(0.45, branch.thickness * 0.28);
    const flareT0 = branch.depth === 0 ? t0 * 1.95 : t0;
    const rootCtrlX = branch.depth === 0 ? startX + (ctrlX - startX) * 0.5 : ctrlX;
    const rootCtrlY = branch.depth === 0 ? startY + (ctrlY - startY) * 0.5 : ctrlY;

    ctx.save();
    ctx.globalAlpha = depthAlpha;
    ctx.beginPath();
    if (branch.depth === 0) {
      const qx = startX + Math.cos(angle) * branch.length * 0.3 + perpX * branch.length * branch.curve * 0.25;
      const qy = startY + Math.sin(angle) * branch.length * 0.3 + perpY * branch.length * branch.curve * 0.25;
      ctx.moveTo(startX - flareT0 * 1.08, startY + 6);
      ctx.quadraticCurveTo(qx - perpX * t0 * 0.94, qy - perpY * t0 * 0.94, ctrlX - perpX * ((t0 + t1) * 0.5), cyB(ctrlY, perpY, t0, t1, -1));
      ctx.lineTo(endX - perpX * t1, endY - perpY * t1);
      ctx.lineTo(endX + perpX * t1, endY + perpY * t1);
      ctx.lineTo(ctrlX + perpX * ((t0 + t1) * 0.5), cyB(ctrlY, perpY, t0, t1, 1));
      ctx.quadraticCurveTo(qx + perpX * t0 * 0.94, qy + perpY * t0 * 0.94, startX + flareT0 * 1.08, startY + 6);
    } else {
      ctx.moveTo(startX - perpX * t0, startY - perpY * t0);
      ctx.quadraticCurveTo(ctrlX - perpX * ((t0 + t1) * 0.5), ctrlY - perpY * ((t0 + t1) * 0.5), endX - perpX * t1, endY - perpY * t1);
      ctx.lineTo(endX + perpX * t1, endY + perpY * t1);
      ctx.quadraticCurveTo(ctrlX + perpX * ((t0 + t1) * 0.5), ctrlY + perpY * ((t0 + t1) * 0.5), startX + perpX * t0, startY + perpY * t0);
    }
    ctx.closePath();
    ctx.fillStyle = barkCol;
    ctx.fill();

    if (branch.depth === 0) {
      ctx.beginPath();
      ctx.moveTo(startX - t0 * 0.22, startY - branch.length * 0.2);
      ctx.quadraticCurveTo(startX - t0 * 0.36, startY - 4, startX - flareT0 * 0.62, startY + 6);
      ctx.lineTo(startX - flareT0 * 0.2, startY + 6);
      ctx.quadraticCurveTo(startX - t0 * 0.14, startY - 6, startX - t0 * 0.22, startY - branch.length * 0.2);
      ctx.fillStyle = barkShadow;
      ctx.globalAlpha = depthAlpha * 0.42;
      ctx.fill();
    }

    if (branch.depth <= 2) {
      const baseSy = branch.depth === 0 ? startY + 6 : startY - perpY * flareT0 * sideSign * 0.72;
      const baseSx = branch.depth === 0 ? startX - flareT0 * sideSign * 0.78 : startX - perpX * flareT0 * sideSign * 0.72;
      ctx.beginPath();
      ctx.moveTo(baseSx, baseSy);
      ctx.quadraticCurveTo(
        rootCtrlX - perpX * ((t0 + t1) * 0.4) * sideSign,
        rootCtrlY - perpY * ((t0 + t1) * 0.4) * sideSign,
        endX - perpX * t1 * sideSign * 0.78,
        endY - perpY * t1 * sideSign * 0.78
      );
      ctx.strokeStyle = barkShadow;
      ctx.lineWidth = Math.max(1.1, branch.thickness * 0.28);
      ctx.globalAlpha = depthAlpha * 0.62;
      ctx.stroke();

      const rimSy = branch.depth === 0 ? startY + 6 : startY + perpY * flareT0 * sideSign * 0.82;
      const rimSx = branch.depth === 0 ? startX + flareT0 * sideSign * 0.88 : startX + perpX * flareT0 * sideSign * 0.82;
      ctx.beginPath();
      ctx.moveTo(rimSx, rimSy);
      ctx.quadraticCurveTo(
        rootCtrlX + perpX * ((t0 + t1) * 0.44) * sideSign,
        rootCtrlY + perpY * ((t0 + t1) * 0.44) * sideSign,
        endX + perpX * t1 * sideSign * 0.88,
        endY + perpY * t1 * sideSign * 0.88
      );
      ctx.strokeStyle = palette.barkRim;
      ctx.lineWidth = branch.depth === 0 ? 1.5 : 0.9;
      ctx.globalAlpha = depthAlpha * 0.48;
      ctx.stroke();
    }

    for (const st of branch.barkStreaks) {
      const p0x = (1 - st.t0) * (1 - st.t0) * startX + 2 * (1 - st.t0) * st.t0 * ctrlX + st.t0 * st.t0 * endX + perpX * branch.thickness * st.offset;
      const p0y = (1 - st.t0) * (1 - st.t0) * startY + 2 * (1 - st.t0) * st.t0 * ctrlY + st.t0 * st.t0 * endY + perpY * branch.thickness * st.offset;
      const p1x = (1 - st.t1) * (1 - st.t1) * startX + 2 * (1 - st.t1) * st.t1 * ctrlX + st.t1 * st.t1 * endX + perpX * branch.thickness * st.offset * 0.6;
      const p1y = (1 - st.t1) * (1 - st.t1) * startY + 2 * (1 - st.t1) * st.t1 * ctrlY + st.t1 * st.t1 * endY + perpY * branch.thickness * st.offset * 0.6;
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(p1x, p1y);
      ctx.strokeStyle = barkShadow;
      ctx.lineWidth = 0.9;
      ctx.globalAlpha = depthAlpha * 0.4;
      ctx.stroke();
    }

    for (const mp of branch.mossPatches) {
      const mt = mp.t;
      const mx = (1 - mt) * (1 - mt) * startX + 2 * (1 - mt) * mt * ctrlX + mt * mt * endX + perpX * t0 * 0.72 * mp.side;
      const my = (1 - mt) * (1 - mt) * startY + 2 * (1 - mt) * mt * ctrlY + mt * mt * endY + perpY * t0 * 0.72 * mp.side;
      drawLeafStamp(ctx, dpr, assets, mx, my, angle + mp.side * 0.3, Math.max(7, t0 * 0.9), 1, depthAlpha * 0.65);
    }

    for (const sp of branch.bareSpurs) {
      const u = 1 - sp.t;
      const sx = u * u * startX + 2 * u * sp.t * ctrlX + sp.t * sp.t * endX;
      const sy = u * u * startY + 2 * u * sp.t * ctrlY + sp.t * sp.t * endY;
      const sa = angle + sp.angle;
      const tx = sx + Math.cos(sa) * sp.len;
      const ty = sy + Math.sin(sa) * sp.len;
      const mcx = (sx + tx) * 0.5;
      const mcy = (sy + ty) * 0.5 + 4;
      const spPerpX = -Math.sin(sa);
      const spPerpY = Math.cos(sa);
      const st0 = Math.max(1.4, branch.thickness * 0.14);

      ctx.beginPath();
      ctx.moveTo(sx - spPerpX * st0, sy - spPerpY * st0);
      ctx.quadraticCurveTo(mcx - spPerpX * st0 * 0.5, mcy - spPerpY * st0 * 0.5, tx, ty);
      ctx.quadraticCurveTo(mcx + spPerpX * st0 * 0.5, mcy + spPerpY * st0 * 0.5, sx + spPerpX * st0, sy + spPerpY * st0);
      ctx.closePath();
      ctx.fillStyle = barkCol;
      ctx.globalAlpha = depthAlpha;
      ctx.fill();

      const fu = 1 - sp.forkT;
      const fx = fu * fu * sx + 2 * fu * sp.forkT * mcx + sp.forkT * sp.forkT * tx;
      const fy = fu * fu * sy + 2 * fu * sp.forkT * mcy + sp.forkT * sp.forkT * ty;
      const fa = sa + sp.forkAngle;
      const ftx = fx + Math.cos(fa) * sp.len * 0.42;
      const fty = fy + Math.sin(fa) * sp.len * 0.42;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(ftx, fty);
      ctx.strokeStyle = barkCol;
      ctx.lineWidth = Math.max(1.0, st0 * 0.75);
      ctx.lineCap = "round";
      ctx.stroke();

      drawLeafStamp(ctx, dpr, assets, fx, fy, fa - 0.35, 10 * sp.ornScale, sp.leafStamp, depthAlpha * 0.85);
      drawLeafStamp(ctx, dpr, assets, ftx, fty, fa + 0.25, 9 * sp.ornScale, (sp.leafStamp + 2) % 6, depthAlpha * 0.85);

      if (sp.hasOrnament) {
        const hu = 1 - sp.hangFrac;
        const hx = hu * hu * sx + 2 * hu * sp.hangFrac * mcx + sp.hangFrac * sp.hangFrac * tx;
        const hy = hu * hu * sy + 2 * hu * sp.hangFrac * mcy + sp.hangFrac * sp.hangFrac * ty;

        let pendTarget = Math.sin(time * 1.45 + sp.phase) * 0.08;
        if (pointer.active) {
          const odist = Math.hypot(hx - pointer.x, hy + sp.cordLen - pointer.y);
          if (odist < 135) {
            pendTarget += clamp(pointer.vx * 0.00055, -0.58, 0.58) * (1 - odist / 135) * sensitivity;
          }
        }
        if (!reducedMotion) {
          stepSpring(sp.spring, clamp(pendTarget, -0.68, 0.68), dt, 56, 6.2);
        } else {
          sp.spring.x = 0;
        }

        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(sp.spring.x);
        ctx.globalAlpha = depthAlpha;

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, sp.cordLen);
        ctx.strokeStyle = palette.barkRim;
        ctx.lineWidth = 1.0;
        ctx.stroke();

        ctx.translate(0, sp.cordLen);
        ctx.scale(sp.ornScale, sp.ornScale);

        if (isDarkTheme) {
          const pulse = 0.82 + 0.18 * Math.sin(time * 3.1 + sp.phase);
          if (assets.glowSprites.gold) {
            ctx.globalAlpha = depthAlpha * 0.65 * pulse;
            ctx.drawImage(assets.glowSprites.gold, -26, 9 - 26, 52, 52);
          }
          const lantern = assets.ornamentSprites.lantern;
          if (lantern) {
            ctx.globalAlpha = depthAlpha;
            ctx.drawImage(lantern.canvas, -lantern.ox, -lantern.oy, lantern.w, lantern.h);
          }
        } else {
          const os = assets.ornamentSprites[sp.lightVariant === "crystal-chime" ? "chime" : "dreamcatcher"];
          if (os) {
            ctx.drawImage(os.canvas, -os.ox, -os.oy, os.w, os.h);
          }
        }
        ctx.restore();
      }
    }
    ctx.restore();

    for (const vine of branch.vines) {
      const u = 1 - vine.t;
      const vx = u * u * startX + 2 * u * vine.t * ctrlX + vine.t * vine.t * endX;
      const vy = u * u * startY + 2 * u * vine.t * ctrlY + vine.t * vine.t * endY;
      let vTarget = Math.sin(time * 1.4 + vine.phase) * 0.14;
      if (pointer.active) {
        const vdist = Math.hypot(vx - pointer.x, vy + vine.len * 0.5 - pointer.y);
        if (vdist < 140) {
          vTarget += clamp(pointer.vx * 0.0005, -0.45, 0.45) * (1 - vdist / 140) * sensitivity;
        }
      }
      if (!reducedMotion) stepSpring(vine.spring, clamp(vTarget, -0.6, 0.6), dt, 70, 9);
      const tipX = vx + Math.sin(vine.spring.x) * vine.len;
      const tipY = vy + Math.cos(vine.spring.x * 0.6) * vine.len;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      ctx.quadraticCurveTo(vx + Math.sin(vine.spring.x * 0.4) * vine.len * 0.4, vy + vine.len * 0.55, tipX, tipY);
      ctx.strokeStyle = palette.forestMoss;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = depthAlpha * 0.72;
      ctx.stroke();
      ctx.restore();
    }

    for (const child of branch.children) {
      walk(child, endX, endY, angle, windAmbient);
    }

    if (branch === owlState.branch) {
      const ot = 0.44;
      const ou = 1 - ot;
      const ox = ou * ou * startX + 2 * ou * ot * ctrlX + ot * ot * endX;
      const oy = ou * ou * startY + 2 * ou * ot * ctrlY + ot * ot * endY - t0 * 0.45;
      drawPerchedOwl(ctx, state, palette, ox, oy, angle, time, dt);
    }

    for (const pb of branch.padBlobs) {
      const u = 1 - pb.t;
      const bx = u * u * startX + 2 * u * pb.t * ctrlX + pb.t * pb.t * endX + pb.dx;
      const by = u * u * startY + 2 * u * pb.t * ctrlY + pb.t * pb.t * endY + pb.dy;
      const cStamp = assets.clusterStamps[pb.stampIdx % assets.clusterStamps.length];
      if (cStamp) {
        const sz = pb.size;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(angle + Math.PI * 0.5 + (pb.rot || 0));
        ctx.scale(pb.flipX || 1, 1);
        ctx.globalAlpha = depthAlpha * 0.82;
        ctx.drawImage(cStamp, -sz * 0.5, -sz * 0.5, sz, sz);
        ctx.restore();
      }
    }

    for (const leaf of branch.leaves) {
      const u = 1 - leaf.t;
      const lx = u * u * startX + 2 * u * leaf.t * ctrlX + leaf.t * leaf.t * endX + (leaf.ox || 0);
      const ly = u * u * startY + 2 * u * leaf.t * ctrlY + leaf.t * leaf.t * endY + (leaf.oy || 0);

      let leafPush = Math.sin(time * 2.8 + leaf.phase) * 0.09;
      if (pointer.active) {
        const ldist = Math.hypot(lx - pointer.x, ly - pointer.y);
        if (ldist < 145) {
          leafPush += clamp(pointer.vx * 0.00058, -0.52, 0.52) * (1 - ldist / 145) * sensitivity;
        }
      }

      if (!reducedMotion) {
        stepSpring(leaf.spring, clamp(leafPush, -0.68, 0.68), dt, 120, 11);
      } else {
        leaf.spring.x = 0;
      }

      drawLeafStamp(
        ctx,
        dpr,
        assets,
        lx,
        ly,
        angle + leaf.angle + leaf.spring.x,
        leaf.size,
        leaf.stampIdx,
        depthAlpha * (0.74 + leaf.shade * 0.24)
      );
    }
  }

  const baseAmbient = Math.sin(time * 0.65 + tree.x * 0.003) * 0.022;
  walk(tree.root, tree.x, tree.y, tree.baseAngle, baseAmbient);
}

function cyB(ctrlY: number, perpY: number, t0: number, t1: number, sign: number): number {
  return ctrlY + sign * perpY * ((t0 + t1) * 0.5);
}

export function drawFarTrees(ctx: CanvasRenderingContext2D, state: ForestState, time: number, dt: number): void {
  const { bgTrees, pointer, sensitivity, reducedMotion, dpr } = state;
  for (const t of bgTrees) {
    let target = Math.sin(time * 0.7 + t.phase) * 0.015;
    if (pointer.active) {
      const dist = Math.abs(t.x - pointer.x);
      if (dist < 260) {
        target += clamp(pointer.vx * 0.00008, -0.06, 0.06) * (1 - dist / 260) * sensitivity;
      }
    }
    if (!reducedMotion) stepSpring(t.spring, target, dt, 65, 16);

    if (t.sprite) {
      const sp = t.sprite;
      const cos = Math.cos(t.spring.x);
      const sin = Math.sin(t.spring.x);
      ctx.setTransform(cos * dpr, sin * dpr, -sin * dpr, cos * dpr, t.x * dpr, t.y * dpr);
      ctx.globalAlpha = t.alpha;
      ctx.drawImage(sp.canvas, -sp.ox, -sp.oy, sp.w, sp.h);
    }
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
}

export function drawFernsLayer(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  layerIdx: 1 | 2,
  time: number,
  dt: number
): void {
  const { ferns, pointer, sensitivity, reducedMotion, dpr } = state;
  const layerAlpha = layerIdx === 2 ? 0.84 : 0.66;
  for (const fn of ferns) {
    if (fn.layer !== layerIdx) continue;
    let target = Math.sin(time * 1.3 + fn.phase) * 0.08;
    if (pointer.active) {
      const dist = Math.hypot(fn.x - pointer.x, fn.y - fn.size * 0.5 - pointer.y);
      if (dist < 140) {
        target += clamp(pointer.vx * 0.0005, -0.45, 0.45) * (1 - dist / 140) * sensitivity;
      }
    }
    if (!reducedMotion) stepSpring(fn.spring, clamp(target, -0.6, 0.6), dt, 92, 12);

    const sp = assets.fernStamps[(fn.stampIdx || 0) % Math.max(1, assets.fernStamps.length)];
    if (sp) {
      const sc = fn.size / sp.refLen;
      const cos = Math.cos(fn.spring.x) * sc;
      const sin = Math.sin(fn.spring.x) * sc;
      ctx.setTransform(cos * dpr, sin * dpr, -sin * dpr, cos * dpr, fn.x * dpr, fn.y * dpr);
      ctx.globalAlpha = layerAlpha;
      ctx.drawImage(sp.canvas, -sp.ox, -sp.oy, sp.w, sp.h);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
    }
  }
}

export function drawGrassLayer(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  palette: ForestPalette,
  layerIdx: 0 | 1 | 2,
  time: number,
  dt: number
): void {
  const { grassBlades, deerList, pointer, sensitivity, reducedMotion } = state;
  const col = layerIdx === 0 ? palette.grassBack : layerIdx === 1 ? palette.grassMid : palette.grassFront;
  const alpha = layerIdx === 0 ? 0.55 : layerIdx === 1 ? 0.75 : 0.92;

  ctx.fillStyle = col;
  ctx.globalAlpha = alpha;
  ctx.beginPath();

  for (const g of grassBlades) {
    if (g.layer !== layerIdx) continue;
    const tipGuessX = g.x + g.restBend * g.h * 0.5;
    const tipGuessY = g.y - g.h * 0.85;

    let target = Math.sin(time * 1.9 + g.phase + g.x * 0.015) * 0.12;
    if (pointer.active) {
      const dx = tipGuessX - pointer.x;
      const dy = tipGuessY - pointer.y;
      const dist = Math.hypot(dx, dy);
      const r = 135;
      if (dist < r) {
        const falloff = Math.pow(1 - dist / r, 1.5);
        const swipe = clamp(pointer.vx * 0.0009, -0.75, 0.75);
        const part = (dx >= 0 ? 1 : -1) * 0.26;
        target += (swipe + part) * falloff * sensitivity;
      }
    }

    for (const d of deerList) {
      if (d.state === "hidden" || Math.abs(d.vx) < 2) continue;
      const ddx = g.x - d.x;
      if (Math.abs(ddx) < 36 * d.scale) {
        target += (1 - Math.abs(ddx) / (36 * d.scale)) * clamp(d.vx * 0.0032, -0.55, 0.55);
      }
    }

    if (!reducedMotion) {
      stepSpring(g.spring, clamp(target, -0.95, 0.95), dt, 115, 13);
    } else {
      g.spring.x = 0;
    }

    const bend = g.restBend + g.spring.x;
    const tipX = g.x + Math.sin(bend) * g.h;
    const tipY = g.y - Math.cos(bend * 0.65) * g.h;
    const ctrlX = g.x + Math.sin(bend * 0.45) * g.h * 0.5;
    const ctrlY = g.y - g.h * 0.55;

    ctx.moveTo(g.x - g.w * 0.5, g.y);
    ctx.quadraticCurveTo(ctrlX - g.w * 0.2, ctrlY, tipX, tipY);
    ctx.quadraticCurveTo(ctrlX + g.w * 0.2, ctrlY, g.x + g.w * 0.5, g.y);
    ctx.closePath();
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}

export function drawFlowersLayer(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  palette: ForestPalette,
  layerIdx: 1 | 2,
  time: number,
  dt: number
): void {
  const { flowers, pointer, sensitivity, reducedMotion, dpr } = state;

  for (const f of flowers) {
    if (f.layer !== layerIdx) continue;
    const tipGuessX = f.x + f.restCurve * f.stemH * 0.5;
    const tipGuessY = f.y - f.stemH;

    let target = Math.sin(time * 1.45 + f.phase) * 0.11;
    if (pointer.active) {
      const dx = tipGuessX - pointer.x;
      const dy = tipGuessY - pointer.y;
      const dist = Math.hypot(dx, dy);
      const r = 150;
      if (dist < r) {
        const falloff = Math.pow(1 - dist / r, 1.4);
        const swipe = clamp(pointer.vx * 0.00085, -0.7, 0.7);
        const part = (dx >= 0 ? 1 : -1) * 0.24;
        target += (swipe + part) * falloff * sensitivity;
      }
    }

    if (!reducedMotion) {
      stepSpring(f.spring, clamp(target, -0.85, 0.85), dt, 88, 11);
    } else {
      f.spring.x = 0;
    }

    const angle = f.restCurve + f.spring.x;
    const headX = f.x + Math.sin(angle) * f.stemH;
    const headY = f.y - Math.cos(angle * 0.65) * f.stemH;
    const ctrlX = f.x + Math.sin(angle * 0.35) * f.stemH * 0.5;
    const ctrlY = f.y - f.stemH * 0.55;

    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.quadraticCurveTo(ctrlX, ctrlY, headX, headY);
    ctx.strokeStyle = palette.grassFront;
    ctx.lineWidth = f.layer === 2 ? 1.7 : 1.3;
    ctx.globalAlpha = f.layer === 2 ? 0.92 : 0.76;
    ctx.stroke();

    if (f.hasSideLeaf) {
      const lx = 0.25 * f.x + 0.5 * ctrlX + 0.25 * headX;
      const ly = 0.25 * f.y + 0.5 * ctrlY + 0.25 * headY;
      drawLeafStamp(ctx, dpr, assets, lx, ly, angle - 0.85, f.bloomSize * 1.35, 1, 0.82);
    }

    const fStamp = assets.flowerStamps[`${f.kind}_${f.accent}`];
    if (fStamp) {
      const scale = f.bloomSize / fStamp.refSize;
      const headAngle = angle * 0.7;
      const cos = Math.cos(headAngle) * scale;
      const sin = Math.sin(headAngle) * scale;
      ctx.setTransform(cos * dpr, sin * dpr, -sin * dpr, cos * dpr, headX * dpr, headY * dpr);
      ctx.globalAlpha = f.layer === 2 ? 0.9 : 0.74;
      ctx.drawImage(fStamp.canvas, -fStamp.ox, -fStamp.oy, 48, 48);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    ctx.globalAlpha = 1;
  }
}

export function drawMushroomsLayer(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  palette: ForestPalette,
  layerIdx: 1 | 2,
  time: number,
  dt: number
): void {
  const { mushrooms, pointer, sensitivity, reducedMotion, isDarkTheme, dpr } = state;
  const baseAlpha = layerIdx === 2 ? 0.92 : 0.74;

  for (const m of mushrooms) {
    if (m.layer !== layerIdx) continue;
    let target = Math.sin(time * 1.4 + m.phase) * 0.04;
    if (pointer.active) {
      const dist = Math.hypot(m.x - pointer.x, m.y - 10 - pointer.y);
      if (dist < 110) {
        target += clamp(pointer.vx * 0.0004, -0.32, 0.32) * (1 - dist / 110) * sensitivity;
      }
    }
    if (!reducedMotion) stepSpring(m.spring, clamp(target, -0.45, 0.45), dt, 120, 12);

    for (const cp of m.caps) {
      const mx = m.x + cp.dx;
      const my = m.y;
      const bend = cp.tilt + m.spring.x;
      const capX = mx + Math.sin(bend) * cp.h;
      const capY = my - Math.cos(bend) * cp.h;
      const glowCol = cp.tone === "celestialAccent" ? palette.celestialAccent : palette.goldAccent;

      if (isDarkTheme) {
        const pulse = 0.75 + 0.25 * Math.sin(time * 2.2 + m.phase + cp.dx);
        const mSprite = cp.tone === "celestialAccent" ? assets.glowSprites.celestialAccent : assets.glowSprites.goldAccent;
        if (mSprite) {
          const ar = cp.w * 3.1;
          ctx.globalAlpha = 0.45 * pulse;
          ctx.drawImage(mSprite, capX - ar, capY - ar, ar * 2, ar * 2);
        }
      }

      ctx.globalAlpha = baseAlpha;
      ctx.strokeStyle = isDarkTheme ? mixHex(palette.deerBelly, glowCol, 0.28) : palette.deerBelly;
      ctx.lineWidth = Math.max(1.4, cp.w * 0.32);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.quadraticCurveTo(mx + Math.sin(bend * 0.4) * cp.h * 0.3, my - cp.h * 0.55, capX, capY);
      ctx.stroke();

      const cos = Math.cos(bend);
      const sin = Math.sin(bend);
      ctx.setTransform(cos * dpr, sin * dpr, -sin * dpr, cos * dpr, capX * dpr, capY * dpr);
      ctx.fillStyle = isDarkTheme ? glowCol : cp.tone === "celestialAccent" ? palette.midBark : palette.goldAccent;
      ctx.beginPath();
      ctx.moveTo(-cp.w, 1);
      ctx.quadraticCurveTo(-cp.w * 0.85, -cp.w * 0.95, 0, -cp.w * 0.92);
      ctx.quadraticCurveTo(cp.w * 0.85, -cp.w * 0.95, cp.w, 1);
      ctx.quadraticCurveTo(0, 2.5, -cp.w, 1);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = isDarkTheme ? palette.gold : palette.textSecondary;
      ctx.globalAlpha = baseAlpha * 0.8;
      ctx.fillRect(-cp.w * 0.35 - 0.7, -cp.w * 0.35 - 0.7, 1.4, 1.4);
      ctx.fillRect(cp.w * 0.25 - 0.6, -cp.w * 0.48 - 0.6, 1.2, 1.2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  ctx.globalAlpha = 1;
}

export function drawMistLayer(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  layerIdx: 1 | 2,
  time: number,
  dt: number
): void {
  const { width, height, mistBands, reducedMotion } = state;

  if (layerIdx === 1 && assets.cachedVeilGrad) {
    ctx.fillStyle = assets.cachedVeilGrad;
    ctx.fillRect(0, height * 0.74, width, height * 0.26);
  }

  for (const mb of mistBands) {
    if (mb.layer !== layerIdx) continue;
    if (!reducedMotion) {
      mb.x += mb.speed * dt;
      if (mb.x > width + mb.w * 0.6) mb.x = -mb.w * 0.6;
      if (mb.x < -mb.w * 0.6) mb.x = width + mb.w * 0.6;
    }

    const sprite = assets.mistSprites[mb.spriteIdx % Math.max(1, assets.mistSprites.length)];
    if (!sprite) continue;
    const my = height * mb.yFrac + Math.sin(time * 0.55 + mb.phase) * 5;
    ctx.globalAlpha = mb.alpha;
    ctx.drawImage(sprite, mb.x - mb.w * 0.5, my - mb.h * 0.5, mb.w, mb.h);
  }
  ctx.globalAlpha = 1;
}

export function drawBeams(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  time: number,
  pass: 1 | 2
): void {
  if (!assets.beamSprite) return;
  const { width, height, dpr, isDarkTheme } = state;
  const originX = width * 0.8;
  const originY = height * 0.165;

  const diagLen = Math.hypot(width * 0.82, height);
  const shafts = isDarkTheme
    ? pass === 1
      ? [
          { angle: 2.38, spread: 0.11, len: height * 1.15, alpha: 0.11, phase: 0.2 },
          { angle: 2.15, spread: 0.14, len: height * 1.2, alpha: 0.12, phase: 1.5 },
          { angle: 1.92, spread: 0.1, len: height * 1.12, alpha: 0.1, phase: 2.9 }
        ]
      : [
          { angle: 2.25, spread: 0.055, len: height * 1.08, alpha: 0.13, phase: 0.9 },
          { angle: 1.94, spread: 0.058, len: height * 1.1, alpha: 0.135, phase: 2.4 }
        ]
    : pass === 1
      ? [
          { angle: 2.48, spread: 0.09, len: diagLen * 0.96, alpha: 0.34, phase: 0.2 },
          { angle: 2.28, spread: 0.102, len: height * 1.28, alpha: 0.4, phase: 1.2 },
          { angle: 2.08, spread: 0.102, len: height * 1.24, alpha: 0.38, phase: 2.2 },
          { angle: 1.88, spread: 0.09, len: height * 1.18, alpha: 0.32, phase: 3.2 }
        ]
      : [
          { angle: 2.38, spread: 0.05, len: diagLen * 0.9, alpha: 0.44, phase: 0.7 },
          { angle: 2.18, spread: 0.054, len: height * 1.24, alpha: 0.5, phase: 1.7 },
          { angle: 1.98, spread: 0.05, len: height * 1.18, alpha: 0.42, phase: 2.7 }
        ];

  ctx.save();
  if (!isDarkTheme && pass === 2) {
    ctx.globalCompositeOperation = "screen";
  }

  for (const sh of shafts) {
    const shimmer = 0.8 + 0.2 * Math.sin(time * 0.65 + sh.phase);
    const sway = Math.sin(time * 0.45 + sh.phase) * 0.012;
    const rot = sh.angle + sway - Math.PI * 0.5;
    const drawW = sh.len * sh.spread * 2.5;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    ctx.setTransform(cos * dpr, sin * dpr, -sin * dpr, cos * dpr, originX * dpr, originY * dpr);
    ctx.globalAlpha = sh.alpha * shimmer;
    ctx.drawImage(assets.beamSprite, -drawW * 0.5, isDarkTheme ? 24 : 0, drawW, sh.len);
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (!isDarkTheme && pass === 2 && assets.glowSprites.sunHalo) {
    const poolX = width * 0.45;
    const poolY = height - 24;
    const poolW = Math.min(width * 0.66, 800);
    const poolH = 154;
    ctx.globalAlpha = 0.32 + 0.04 * Math.sin(time * 0.5);
    ctx.drawImage(assets.glowSprites.sunHalo, poolX - poolW * 0.5, poolY - poolH * 0.5, poolW, poolH);
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

export function drawSkyAndGround(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  palette: ForestPalette,
  time: number
): void {
  const { width, height, stars, isDarkTheme } = state;

  const cx = width * 0.8;
  const cy = height * 0.165;
  const r = Math.min(width, height) * 0.066;

  if (isDarkTheme) {
    ctx.fillStyle = palette.celestial;
    for (const s of stars) {
      const twinkle = 0.65 + 0.35 * Math.sin(time * 1.4 + s.phase);
      ctx.globalAlpha = s.alpha * twinkle;
      const d = s.r * 1.8;
      ctx.fillRect(s.x - s.r, s.y - s.r, d, d);
    }
    ctx.globalAlpha = 1;

    if (assets.glowSprites.moonHalo) {
      const hr = r * 4.8;
      ctx.drawImage(assets.glowSprites.moonHalo, cx - hr, cy - hr, hr * 2, hr * 2);
    }
    ctx.strokeStyle = rgba(palette.celestial, 0.12);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.95, 0, Math.PI * 2);
    ctx.stroke();
    if (assets.moonSprite) {
      const drawSz = r * 2.5;
      ctx.drawImage(assets.moonSprite, cx - drawSz * 0.5, cy - drawSz * 0.5, drawSz, drawSz);
    }
  } else {
    // Toned-down directional woodland shade sky so sunlight becomes a clear focal highlight
    const skyGrad = ctx.createLinearGradient(0, 0, width * 0.92, height * 0.88);
    skyGrad.addColorStop(0, palette.skyShade);
    skyGrad.addColorStop(0.52, palette.skyMid);
    skyGrad.addColorStop(1, palette.skyHorizon);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // Soft canopy shadow vignette on the left/upper-left opposite the sun
    const shadeGrad = ctx.createRadialGradient(width * 0.08, height * 0.18, width * 0.04, width * 0.12, height * 0.24, Math.max(width, height) * 0.72);
    shadeGrad.addColorStop(0, rgba(palette.leafEmerald, 0.24));
    shadeGrad.addColorStop(0.48, rgba(palette.skyShade, 0.14));
    shadeGrad.addColorStop(1, rgba(palette.skyShade, 0));
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(0, 0, width, height);

    const pulse = 0.92 + 0.08 * Math.sin(time * 0.85);
    // Warm golden ambient halo (keeps golden saturation) + luminous inner corona
    if (assets.glowSprites.sunHalo) {
      const hr = r * 7.2;
      ctx.globalAlpha = 0.54 * pulse;
      ctx.drawImage(assets.glowSprites.sunHalo, cx - hr, cy - hr, hr * 2, hr * 2);
    }
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    if (assets.glowSprites.sunHalo) {
      const hr = r * 5.2;
      ctx.globalAlpha = 0.62 * pulse;
      ctx.drawImage(assets.glowSprites.sunHalo, cx - hr, cy - hr, hr * 2, hr * 2);
    }
    if (assets.glowSprites.sunCorona) {
      const cr = r * 2.5;
      ctx.globalAlpha = 0.86 * pulse;
      ctx.drawImage(assets.glowSprites.sunCorona, cx - cr, cy - cr, cr * 2, cr * 2);
    }
    ctx.restore();

    ctx.strokeStyle = rgba(palette.sunBeam, 0.44);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.65, 0, Math.PI * 2);
    ctx.stroke();

    const discR = r * 0.92;
    const sunGrad = ctx.createRadialGradient(cx - discR * 0.14, cy - discR * 0.14, discR * 0.08, cx, cy, discR);
    sunGrad.addColorStop(0, palette.sunCore);
    sunGrad.addColorStop(0.68, mixHex(palette.sunCore, palette.sunBeam, 0.55));
    sunGrad.addColorStop(1, palette.sunGlow);
    ctx.fillStyle = sunGrad;
    ctx.globalAlpha = 0.96;
    ctx.beginPath();
    ctx.arc(cx, cy, discR, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (assets.cachedHorizonGrad) {
    ctx.fillStyle = assets.cachedHorizonGrad;
    ctx.fillRect(0, height - 110, width, 110);
  }
}
