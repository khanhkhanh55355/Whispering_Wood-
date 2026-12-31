import { parentThicknessAt } from "./bark";
import { clamp, createRng, mixHex, rgba } from "./palette";
import { bakeAllSceneSprites, createSpriteCanvas, releaseGroundCanvases, releaseSceneCanvases } from "./stamps";
import type {
  BgTree,
  BranchNode,
  DepthLayerName,
  FarArchetype,
  FarBranchNode,
  ForestAssets,
  ForestPalette,
  ForestState,
  MainTree,
  TreeSpecies
} from "./types";

export function getFloorY(x: number, width: number, height: number, layer: DepthLayerName): number {
  const nx = x / Math.max(1, width);
  if (layer === "far") {
    return height - 24 - Math.sin(nx * Math.PI * 2.2 + 0.5) * 9 - Math.cos(nx * Math.PI * 4.1) * 4;
  }
  if (layer === "mid") {
    return height - 13 - Math.sin(nx * Math.PI * 2.6 + 1.4) * 6 - Math.cos(nx * Math.PI * 3.5) * 3;
  }
  return height - 4 - Math.sin(nx * Math.PI * 2.0 + 2.3) * 3.5;
}

function buildTree(params: {
  x: number;
  y: number;
  angle: number;
  length: number;
  thickness: number;
  maxDepth: number;
  layer: "mid" | "near";
  species: TreeSpecies;
  rng: () => number;
}): MainTree {
  const { x, y, angle, length, thickness, maxDepth, layer, species, rng } = params;
  const isOak = species === "oak";
  const isWillow = species === "willow";
  const isBirch = species === "birch";
  const isWindswept = species === "windswept";
  const isTwin = species === "twin";
  const windBias = (rng() < 0.5 ? -1 : 1) * (isWindswept ? 0.34 : 0.08);
  const dominantSide = rng() < 0.5 ? -1 : 1;

  function createBranch(
    len: number,
    thick: number,
    relAngle: number,
    depth: number,
    attachT = 1,
    isLeader = false
  ): BranchNode {
    const isTrunk = depth === 0;
    const isTwig = depth >= maxDepth - 1;
    const gnarl = isOak ? 0.36 : isWindswept ? 0.28 : isWillow ? 0.24 : 0.18;
    const branch: BranchNode = {
      relAngle,
      attachT,
      isLeader,
      length: len,
      thickness: thick,
      depth,
      curve: (rng() - 0.5) * (isTrunk ? 0.22 : gnarl) + (isWindswept ? windBias * 0.24 : 0),
      barkSeed: Math.floor(rng() * 0x7fffffff) || 1,
      phase: rng() * Math.PI * 2,
      stiffness: isTrunk ? 185 : isTwig ? 54 : 95,
      damping: isTrunk ? 22 : isTwig ? 10 : 14,
      spring: { x: 0, v: 0 },
      worldTipX: x,
      worldTipY: y,
      barkStreaks: [],
      mossPatches: [],
      bareSpurs: [],
      padBlobs: [],
      vines: [],
      leaves: [],
      children: []
    };

    if (depth <= 1) {
      const streakCount = isTrunk ? 4 : 2;
      for (let s = 0; s < streakCount; s++) {
        branch.barkStreaks.push({
          t0: 0.08 + rng() * 0.45,
          t1: 0.48 + rng() * 0.44,
          offset: (rng() - 0.5) * 0.5
        });
      }
      if (rng() < 0.72) {
        branch.mossPatches.push({
          t: 0.18 + rng() * 0.62,
          side: rng() < 0.5 ? -1 : 1,
          len: 0.15 + rng() * 0.18
        });
      }
    }

    if (isTrunk && !isTwin && thick >= 10) {
      const spurCount = Math.floor(1 + rng() * 1.9);
      for (let sp = 0; sp < spurCount; sp++) {
        const side = sp % 2 === 0 ? -1 : 1;
        branch.bareSpurs.push({
          t: 0.36 + sp * 0.14 + rng() * 0.08,
          angle: side * (0.76 + rng() * 0.36),
          len: len * (0.28 + rng() * 0.16),
          forkT: 0.44 + rng() * 0.24,
          forkAngle: side * (0.34 + rng() * 0.24),
          hasOrnament: rng() < 0.85,
          hangFrac: 0.78 + rng() * 0.16,
          cordLen: (layer === "near" ? 20 : 14) + rng() * 10,
          ornScale: layer === "near" ? 1.0 : 0.78,
          lightVariant: rng() < 0.5 ? "dreamcatcher" : "crystal-chime",
          leafStamp: Math.floor(rng() * 6),
          phase: rng() * Math.PI * 2,
          spring: { x: 0, v: 0 }
        });
      }
    }

    if ((isWillow || (isOak && layer === "near")) && depth === 2 && rng() < 0.48) {
      branch.vines.push({
        t: 0.42 + rng() * 0.48,
        len: (isWillow ? 34 : 20) + rng() * 26,
        phase: rng() * Math.PI * 2,
        spring: { x: 0, v: 0 }
      });
    }

    if (depth >= 1) {
      if (depth >= 2) {
        const sprigPositions = isTwig ? [0.32, 0.68, 0.98] : [0.45, 0.85];
        for (const st of sprigPositions) {
          if (rng() < 0.15) continue;
          branch.padBlobs.push({
            t: clamp(st + (rng() - 0.5) * 0.1, 0.2, 1.0),
            dx: (rng() - 0.5) * 10,
            dy: (rng() - 0.5) * 8,
            size: (layer === "near" ? 42 : 32) * (0.82 + rng() * 0.36),
            rot: (rng() - 0.5) * 1.4,
            flipX: rng() < 0.5 ? 1 : -1,
            stampIdx: Math.floor(rng() * 6)
          });
        }
      }

      const tStart = depth === 1 ? 0.52 : 0.12;
      const leafCount = depth === 1 ? 4 : isTwig ? (isOak ? 10 : 8) : 6;
      for (let i = 0; i < leafCount; i++) {
        const frac = (i + 0.25 + rng() * 0.45) / leafCount;
        const t = tStart + frac * (0.98 - tStart);
        const side = i % 2 === 0 ? 1 : -1;
        branch.leaves.push({
          t,
          ox: (rng() - 0.5) * 6,
          oy: (rng() - 0.5) * 6,
          angle: side * (0.45 + rng() * 0.72) + (rng() - 0.5) * 0.22,
          size: (layer === "near" ? 17.5 : 14) * (0.8 + rng() * 0.42),
          stampIdx: rng() < 0.86 ? Math.floor(rng() * 5) : 5,
          shade: rng(),
          phase: rng() * Math.PI * 2,
          spring: { x: 0, v: 0 }
        });
      }

      if (isTwig) {
        for (let k = -1; k <= 1; k++) {
          branch.leaves.push({
            t: 0.99,
            ox: (rng() - 0.5) * 3,
            oy: (rng() - 0.5) * 3,
            angle: k * 0.52 + (rng() - 0.5) * 0.16,
            size: (layer === "near" ? 16.5 : 13.5) * (0.85 + rng() * 0.3),
            stampIdx: rng() < 0.88 ? Math.floor(rng() * 5) : 5,
            shade: rng(),
            phase: rng() * Math.PI * 2,
            spring: { x: 0, v: 0 }
          });
        }
      }
    }

    if (depth < maxDepth) {
      // Natural botanical branching: staggered alternating lateral limbs along the shaft
      // plus 1 continuous dominant leader at the tip (zero mechanical 3-prong pitchforks).
      const startSide = (depth % 2 === 0 ? dominantSide : -dominantSide) * (rng() < 0.72 ? 1 : -1);

      if (depth === 0) {
        if (isTwin) {
          // Organic asymmetric twin trunk: secondary trunk splits lower, primary leader continues upward
          const splitT = 0.74 + rng() * 0.14;
          const secSide = -dominantSide;
          const secThick = Math.max(2.2, parentThicknessAt(thick, splitT) * (0.64 + rng() * 0.12));
          branch.children.push(
            createBranch(
              len * (0.66 + rng() * 0.18),
              secThick,
              secSide * (0.36 + rng() * 0.16) + (isWindswept ? windBias * 0.25 : 0),
              depth + 1,
              splitT,
              false
            )
          );
          if (rng() < 0.65) {
            const lowT = 0.5 + rng() * 0.16;
            const lowThick = Math.max(1.8, parentThicknessAt(thick, lowT) * (0.44 + rng() * 0.1));
            branch.children.push(
              createBranch(
                len * (0.52 + rng() * 0.18),
                lowThick,
                dominantSide * (0.54 + rng() * 0.22),
                depth + 1,
                lowT,
                false
              )
            );
          }
          const leadThick = Math.max(2.4, parentThicknessAt(thick, 1) * (0.94 + rng() * 0.05));
          branch.children.push(
            createBranch(
              len * (0.76 + rng() * 0.18),
              leadThick,
              dominantSide * (0.12 + rng() * 0.16),
              depth + 1,
              1,
              true
            )
          );
        } else {
          // 2 staggered lateral boughs (3 on tall birches) alternating sides along upper half of trunk
          const lateralSpecs = isBirch
            ? [
                { t: 0.48 + rng() * 0.1, side: startSide, lenScale: 0.46 + rng() * 0.16, thickRatio: 0.42 + rng() * 0.09 },
                { t: 0.67 + rng() * 0.1, side: -startSide, lenScale: 0.52 + rng() * 0.16, thickRatio: 0.46 + rng() * 0.1 },
                { t: 0.84 + rng() * 0.09, side: startSide, lenScale: 0.48 + rng() * 0.14, thickRatio: 0.48 + rng() * 0.1 }
              ]
            : [
                { t: 0.55 + rng() * 0.14, side: startSide, lenScale: 0.58 + rng() * 0.2, thickRatio: 0.48 + rng() * 0.12 },
                { t: 0.77 + rng() * 0.13, side: -startSide, lenScale: 0.62 + rng() * 0.18, thickRatio: 0.54 + rng() * 0.12 }
              ];

          for (const lat of lateralSpecs) {
            const baseAngle = isOak ? 0.58 : isBirch ? 0.46 : isWillow ? 0.54 : 0.52;
            let latAngle = lat.side * (baseAngle + rng() * 0.26);
            if (isWindswept) latAngle += windBias * 0.42;
            let latLen = len * lat.lenScale;
            if (Math.sign(latAngle) === dominantSide && rng() < 0.65) latLen *= 1.14;
            if (isWindswept && Math.sign(latAngle) === Math.sign(windBias)) latLen *= 1.2;
            const latThick = Math.max(1.6, parentThicknessAt(thick, lat.t) * lat.thickRatio);
            branch.children.push(createBranch(latLen, latThick, latAngle, depth + 1, lat.t, false));
          }

          // Continuous main leader curving smoothly off the trunk tip (matching exact tip thickness!)
          const leaderBend =
            (isOak ? 0.18 : isBirch ? 0.09 : 0.15) * (rng() < 0.5 ? -1 : 1) * (0.45 + rng() * 0.75) +
            (isWindswept ? windBias * 0.35 : 0);
          const leaderLen = len * (isBirch ? 0.8 + rng() * 0.16 : 0.7 + rng() * 0.18);
          const leaderThick = Math.max(1.8, parentThicknessAt(thick, 1) * (0.96 + rng() * 0.04));
          branch.children.push(createBranch(leaderLen, leaderThick, leaderBend, depth + 1, 1, true));
        }
      } else {
        // Primary boughs & sub-branches: 1–2 staggered side shoots + 1 natural leader continuation
        const lateralCount = depth === 1 ? (rng() < 0.72 ? 2 : 1) : rng() < 0.45 ? 2 : 1;
        for (let c = 0; c < lateralCount; c++) {
          const latT =
            lateralCount === 1
              ? 0.52 + rng() * 0.3
              : c === 0
                ? 0.38 + rng() * 0.2
                : 0.68 + rng() * 0.2;
          const side = c % 2 === 0 ? startSide : -startSide;
          let latRel = side * ((isOak ? 0.54 : 0.46) + rng() * 0.32);
          if (isWindswept) latRel += windBias * 0.36;
          if (isWillow && depth >= 2) latRel += latRel >= 0 ? 0.16 : -0.16;
          const latLen = len * (0.52 + rng() * 0.24) * (1.08 - latT * 0.18);
          const latThick = Math.max(1.1, parentThicknessAt(thick, latT) * (0.46 + rng() * 0.14));
          branch.children.push(createBranch(latLen, latThick, latRel, depth + 1, latT, false));
        }

        // Continuing leader shoot with gentle organic deflection
        let leadRel = (rng() - 0.5) * (isOak ? 0.38 : 0.28);
        if (isWindswept) leadRel += windBias * 0.32;
        if (isWillow && depth >= 2) leadRel += leadRel >= 0 ? 0.14 : -0.14;
        const leadLen = len * (0.64 + rng() * 0.22);
        const leadThick = Math.max(1.1, parentThicknessAt(thick, 1) * (0.86 + rng() * 0.1));
        branch.children.push(createBranch(leadLen, leadThick, leadRel, depth + 1, 1, true));
      }
    }
    return branch;
  }

  const trunkLen = isTwin ? length * 0.72 : isBirch ? length * 1.18 : length * 1.06;
  const roots = [
    { dx: -thickness * (1.1 + rng() * 0.35), dy: 4, spread: thickness * 0.42 },
    { dx: thickness * (1.05 + rng() * 0.35), dy: 4, spread: thickness * 0.4 },
    { dx: (rng() - 0.5) * thickness * 0.65, dy: 5, spread: thickness * 0.34 }
  ];

  return {
    x,
    y,
    baseAngle: angle + (isWindswept ? windBias * 0.35 : 0),
    layer,
    species,
    maxDepth,
    roots,
    root: createBranch(trunkLen, thickness, 0, 0)
  };
}

function buildFarBranchTree(params: {
  x: number;
  y: number;
  angle: number;
  length: number;
  thickness: number;
  archetype: FarArchetype;
  rng: () => number;
}): BgTree {
  const { x, y, angle, length, thickness, archetype, rng } = params;
  const isTwin = archetype === "twin";
  const isWindswept = archetype === "windswept";
  const isTall = archetype === "birch";
  const windBias = (rng() < 0.5 ? -1 : 1) * (isWindswept ? 0.3 : 0.06);

  function branchNode(len: number, thick: number, relAngle: number, depth: number, attachT = 1): FarBranchNode {
    const node: FarBranchNode = {
      relAngle,
      attachT,
      length: len,
      thickness: thick,
      depth,
      curve: (rng() - 0.5) * (depth === 0 ? 0.18 : 0.28) + (isWindswept ? windBias * 0.2 : 0),
      blobs: [],
      children: []
    };
    if (depth >= 2) {
      const count = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < count; i++) {
        node.blobs.push({
          t: 0.46 + 0.54 * (i / Math.max(1, count - 1)),
          dx: (rng() - 0.5) * len * 0.38,
          dy: (rng() - 0.5) * len * 0.28,
          rx: len * (0.44 + rng() * 0.24),
          ry: len * (0.26 + rng() * 0.14),
          rot: (rng() - 0.5) * 0.9,
          flipX: rng() < 0.5 ? 1 : -1,
          stampIdx: Math.floor(rng() * 3)
        });
      }
    }
    if (depth < 2) {
      const startSide = rng() < 0.5 ? -1 : 1;
      const latCount = depth === 0 ? (isTwin ? 1 : 2) : rng() < 0.55 ? 2 : 1;
      for (let c = 0; c < latCount; c++) {
        const latT =
          isTwin && depth === 0
            ? 0.72 + rng() * 0.16
            : latCount === 1
              ? 0.54 + rng() * 0.28
              : c === 0
                ? 0.5 + rng() * 0.16
                : 0.74 + rng() * 0.16;
        const side = c % 2 === 0 ? startSide : -startSide;
        let rel = side * ((isTall ? 0.44 : 0.52) + rng() * 0.26);
        if (isWindswept) rel += windBias * 0.38;
        const lScale = 0.54 + rng() * 0.22;
        const latThick = Math.max(1.2, parentThicknessAt(thick, latT) * (isTwin && depth === 0 ? 0.68 : 0.5));
        node.children.push(branchNode(len * lScale, latThick, rel, depth + 1, latT));
      }
      // Natural continuing leader at tip
      const leadRel = (rng() - 0.5) * (isTall ? 0.18 : 0.3) + (isWindswept ? windBias * 0.3 : 0);
      const leadThick = Math.max(1.2, parentThicknessAt(thick, 1) * 0.88);
      node.children.push(branchNode(len * (0.68 + rng() * 0.2), leadThick, leadRel, depth + 1, 1));
    }
    return node;
  }

  return {
    x,
    y,
    baseAngle: angle + (isWindswept ? windBias * 0.3 : 0),
    phase: rng() * Math.PI * 2,
    alpha: 0.34 + rng() * 0.16,
    spring: { x: 0, v: 0 },
    root: branchNode(isTwin ? length * 0.74 : isTall ? length * 1.16 : length * 1.05, thickness, 0, 0, 1)
  };
}

/** Pre-renders the 3 rolling woodland ground strips once per resize/theme switch. */
export function updateStaticGradients(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  palette: ForestPalette
): void {
  const { width, height, dpr, isDarkTheme } = state;
  const skyHorizon = isDarkTheme ? palette.bgCanvas : palette.skyHorizon;
  const g = ctx.createLinearGradient(0, height - 110, 0, height);
  g.addColorStop(0, rgba(skyHorizon, 0));
  g.addColorStop(1, rgba(palette.meadowGround, isDarkTheme ? 0.9 : 0.86));
  assets.cachedHorizonGrad = g;

  const veilCol = isDarkTheme ? mixHex(palette.bgElevated, palette.textSecondary, 0.45) : palette.skyHorizon;
  const vg = ctx.createLinearGradient(0, height * 0.74, 0, height);
  vg.addColorStop(0, rgba(veilCol, 0));
  vg.addColorStop(0.55, rgba(veilCol, isDarkTheme ? 0.06 : 0.1));
  vg.addColorStop(1, rgba(veilCol, isDarkTheme ? 0.11 : 0.16));
  assets.cachedVeilGrad = vg;

  releaseGroundCanvases(assets);
  if (width > 0 && height > 0) {
    const stripTop = height - 64;
    const stripH = 78;
    const steps = 28;
    const gScale = dpr || 1;
    for (const layer of ["far", "mid", "near"] as const) {
      const topCol =
        layer === "far"
          ? mixHex(skyHorizon, palette.meadowGround, isDarkTheme ? 0.5 : 0.56)
          : layer === "mid"
            ? mixHex(skyHorizon, palette.meadowGround, isDarkTheme ? 0.76 : 0.82)
            : palette.meadowGround;
      const botCol = mixHex(topCol, palette.meadowGround, 0.7);
      const topY = (layer === "far" ? height - 42 : layer === "mid" ? height - 26 : height - 12) - stripTop;
      const { canvas: gc, ctx: gctx } = createSpriteCanvas(Math.round(width * gScale), Math.round(stripH * gScale));
      if (!gctx) continue;
      gctx.setTransform(gScale, 0, 0, gScale, 0, 0);
      const grad = gctx.createLinearGradient(0, topY, 0, height + 6 - stripTop);
      grad.addColorStop(0, topCol);
      grad.addColorStop(1, botCol);
      gctx.fillStyle = grad;
      gctx.beginPath();
      gctx.moveTo(-10, stripH);
      for (let i = 0; i <= steps; i++) {
        const gx = (i / steps) * (width + 20) - 10;
        gctx.lineTo(gx, getFloorY(gx, width, height, layer) - stripTop);
      }
      gctx.lineTo(width + 10, stripH);
      gctx.closePath();
      gctx.fill();
      assets.cachedGroundLayers[layer] = { canvas: gc, stripTop, stripH };
    }
  }
}

export function drawGroundLayer(
  ctx: CanvasRenderingContext2D,
  state: ForestState,
  assets: ForestAssets,
  palette: ForestPalette,
  layer: DepthLayerName
): void {
  const gl = assets.cachedGroundLayers[layer];
  if (gl) {
    ctx.drawImage(gl.canvas, 0, gl.stripTop, state.width, gl.stripH);
    return;
  }
  const { width, height, isDarkTheme } = state;
  const skyHorizon = isDarkTheme ? palette.bgCanvas : palette.skyHorizon;
  const topCol =
    layer === "far"
      ? mixHex(skyHorizon, palette.meadowGround, isDarkTheme ? 0.5 : 0.56)
      : layer === "mid"
        ? mixHex(skyHorizon, palette.meadowGround, isDarkTheme ? 0.76 : 0.82)
        : palette.meadowGround;
  const botCol = mixHex(topCol, palette.meadowGround, 0.7);
  const steps = 28;
  const topY = layer === "far" ? height - 42 : layer === "mid" ? height - 26 : height - 12;
  const g = ctx.createLinearGradient(0, topY, 0, height + 6);
  g.addColorStop(0, topCol);
  g.addColorStop(1, botCol);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-10, height + 14);
  for (let i = 0; i <= steps; i++) {
    const gx = (i / steps) * (width + 20) - 10;
    ctx.lineTo(gx, getFloorY(gx, width, height, layer));
  }
  ctx.lineTo(width + 10, height + 14);
  ctx.closePath();
  ctx.fill();
}

export function buildScene(state: ForestState, assets: ForestAssets, palette: ForestPalette): void {
  const { width, height } = state;
  const rng = createRng(state.forestSeed);
  releaseSceneCanvases(state);
  state.bgTrees = [];
  state.mainTrees = [];
  state.ferns = [];
  state.grassBlades = [];
  state.flowers = [];
  state.deerList = [];
  state.butterflies = [];
  state.mushrooms = [];
  state.mistBands = [];
  state.fireflies = [];
  state.stars = [];
  state.owlState.branch = null;

  const isMobile = width < 700;

  const starCount = isMobile ? 24 : 46;
  for (let i = 0; i < starCount; i++) {
    state.stars.push({
      x: rng() * width,
      y: rng() * height * 0.56,
      r: 0.7 + rng() * 1.4,
      phase: rng() * Math.PI * 2,
      alpha: 0.18 + rng() * 0.35
    });
  }

  const farCount = isMobile ? 7 : 13;
  const farArchetypes: FarArchetype[] = ["oak", "birch", "twin", "windswept"];
  for (let i = 0; i < farCount; i++) {
    const xFrac = clamp((i + 0.1 + rng() * 0.8) / farCount, 0.02, 0.98);
    const fx = xFrac * width;
    const centerProximity = Math.max(0, 1 - Math.abs(xFrac - 0.5) / 0.24);
    const archetype = farArchetypes[Math.floor(rng() * farArchetypes.length)];
    // Multi-age girth mix: slender saplings, medium trunks, and distant ancient giants
    const girthRoll = rng();
    let farThick =
      girthRoll < 0.36
        ? 4.2 + rng() * 3.4
        : girthRoll < 0.78
          ? 8.5 + rng() * 5.8
          : 15.5 + rng() * 9.5;
    if (archetype === "birch") farThick *= 0.76;
    if (archetype === "oak" || archetype === "twin") farThick *= 1.18;
    const celestialZone = Math.max(0, 1 - Math.abs(xFrac - 0.8) / 0.16);
    const trunkLen = height * (0.24 + rng() * 0.19 + (girthRoll > 0.78 ? 0.05 : 0) + celestialZone * 0.06 - centerProximity * 0.05);
    state.bgTrees.push(
      buildFarBranchTree({
        x: fx,
        y: getFloorY(fx, width, height, "far") + 10,
        angle: -Math.PI / 2 + (rng() - 0.5) * 0.14,
        length: trunkLen,
        thickness: farThick,
        archetype,
        rng
      })
    );
  }

  const speciesPool: TreeSpecies[] = ["oak", "birch", "willow", "windswept", "twin"];
  const speciesGirthFactor = (sp: TreeSpecies): number =>
    sp === "oak" || sp === "twin" ? 1.24 : sp === "willow" ? 1.12 : sp === "birch" ? 0.74 : 0.92;

  const midTotal = isMobile ? 5 : 10;
  // Shuffled size tiers guarantee genuine thick/medium/slender contrast across the forest
  const midTiers: Array<"slender" | "medium" | "ancient"> = isMobile
    ? ["slender", "ancient", "medium", "slender", "medium"]
    : ["ancient", "slender", "medium", "slender", "ancient", "medium", "slender", "medium", "ancient", "slender"];
  for (let i = midTiers.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = midTiers[i];
    midTiers[i] = midTiers[j];
    midTiers[j] = tmp;
  }

  for (let i = 0; i < midTotal; i++) {
    let xFrac = (i + 0.12 + rng() * 0.76) / midTotal;
    if (Math.abs(xFrac - 0.5) < 0.09) {
      xFrac += xFrac < 0.5 ? -0.12 : 0.12;
    }
    xFrac = clamp(xFrac, 0.05, 0.95);
    const mx = xFrac * width;
    const edgeBoost = Math.abs(xFrac - 0.5) * 2;
    const tier = midTiers[i];
    const species =
      tier === "ancient"
        ? (rng() < 0.55 ? "oak" : rng() < 0.8 ? "willow" : "twin")
        : tier === "slender"
          ? (rng() < 0.52 ? "birch" : rng() < 0.82 ? "windswept" : "willow")
          : speciesPool[Math.floor(rng() * speciesPool.length)];
    const leanCenter = xFrac < 0.5 ? 0.06 : -0.06;

    const baseMidThick =
      tier === "ancient"
        ? 17 + edgeBoost * 5.5 + rng() * 7.5
        : tier === "medium"
          ? 10.5 + edgeBoost * 3.0 + rng() * 4.5
          : 5.5 + edgeBoost * 1.4 + rng() * 3.2;
    const midThick = clamp(baseMidThick * speciesGirthFactor(species), 5.0, 31.0);
    const celestialBoost = Math.max(0, 1 - Math.abs(xFrac - 0.8) / 0.15) * 0.07;
    const midLen =
      tier === "ancient"
        ? height * (0.26 + edgeBoost * 0.1 + celestialBoost + rng() * 0.08)
        : tier === "slender"
          ? height * (0.19 + edgeBoost * 0.08 + celestialBoost + rng() * 0.09)
          : height * (0.22 + edgeBoost * 0.09 + celestialBoost + rng() * 0.08);

    state.mainTrees.push(
      buildTree({
        x: mx,
        y: getFloorY(mx, width, height, "mid") + 10,
        angle: -Math.PI / 2 + leanCenter + (rng() - 0.5) * 0.18,
        length: midLen,
        thickness: midThick,
        maxDepth: tier === "slender" ? 3 : rng() < 0.65 ? 4 : 3,
        layer: "mid",
        species,
        rng
      })
    );
  }

  // Asymmetric foreground guardian trees: tall canopies framing the sky and veiling the moon/sun
  const giantOnLeft = rng() < 0.5;
  const nearSpecs: Array<{ x: number; lean: number; len: number; thick: number; species: TreeSpecies; maxDepth: number }> = isMobile
    ? [
        {
          x: width * (0.01 + rng() * 0.05),
          lean: 0.16 + rng() * 0.09,
          len: height * (giantOnLeft ? 0.37 + rng() * 0.05 : 0.32 + rng() * 0.06),
          thick: giantOnLeft ? 26 + rng() * 9 : 12 + rng() * 6,
          species: giantOnLeft ? (rng() < 0.6 ? "oak" : "twin") : (rng() < 0.5 ? "birch" : "windswept"),
          maxDepth: 4
        },
        {
          x: width * (0.86 + rng() * 0.08),
          lean: -0.14 - rng() * 0.08,
          len: height * (!giantOnLeft ? 0.39 + rng() * 0.05 : 0.35 + rng() * 0.05),
          thick: !giantOnLeft ? 27 + rng() * 9 : 14 + rng() * 6,
          species: !giantOnLeft ? (rng() < 0.6 ? "oak" : "willow") : (rng() < 0.5 ? "birch" : "windswept"),
          maxDepth: 4
        }
      ]
    : [
        {
          x: width * (0.01 + rng() * 0.035),
          lean: 0.17 + rng() * 0.08,
          len: height * (giantOnLeft ? 0.4 + rng() * 0.05 : 0.35 + rng() * 0.06),
          thick: giantOnLeft ? 34 + rng() * 11 : 21 + rng() * 7,
          species: giantOnLeft ? (rng() < 0.6 ? "oak" : "twin") : (rng() < 0.5 ? "willow" : "oak"),
          maxDepth: 4
        },
        {
          x: width * (0.095 + rng() * 0.055),
          lean: 0.04 + rng() * 0.08,
          len: height * (0.29 + rng() * 0.08),
          thick: giantOnLeft ? 9.5 + rng() * 4.5 : 17 + rng() * 7,
          species: giantOnLeft ? (rng() < 0.65 ? "birch" : "windswept") : (rng() < 0.5 ? "oak" : "windswept"),
          maxDepth: giantOnLeft ? 3 : 4
        },
        {
          // Tall airy tree positioned along the moon/sun sightline (x ~ 80%) so celestial glow peeks through its crown
          x: width * (0.8 + rng() * 0.045),
          lean: -0.02 - rng() * 0.06,
          len: height * (0.33 + rng() * 0.06),
          thick: !giantOnLeft ? 10.5 + rng() * 4.5 : 16 + rng() * 7,
          species: !giantOnLeft ? (rng() < 0.7 ? "birch" : "windswept") : (rng() < 0.55 ? "birch" : "windswept"),
          maxDepth: 4
        },
        {
          x: width * (0.945 + rng() * 0.04),
          lean: -0.17 - rng() * 0.08,
          len: height * (!giantOnLeft ? 0.41 + rng() * 0.05 : 0.36 + rng() * 0.05),
          thick: !giantOnLeft ? 35 + rng() * 11 : 22 + rng() * 7,
          species: !giantOnLeft ? (rng() < 0.6 ? "oak" : "willow") : (rng() < 0.5 ? "willow" : "twin"),
          maxDepth: 4
        }
      ];

  for (const ns of nearSpecs) {
    state.mainTrees.push(
      buildTree({
        x: ns.x,
        y: height + 10,
        angle: -Math.PI / 2 + ns.lean,
        length: ns.len,
        thickness: ns.thick,
        maxDepth: ns.maxDepth,
        layer: "near",
        species: ns.species,
        rng
      })
    );
  }
  state.mainTrees.sort((a, b) => a.y - b.y);

  const nearTrees = state.mainTrees.filter((t) => t.layer === "near" && t.root.children.length > 0 && t.root.thickness >= 14);
  const perchTree = nearTrees[0] || state.mainTrees[0];
  if (perchTree && perchTree.root.children.length > 0) {
    const lateralPerches = perchTree.root.children.filter((c) => !c.isLeader && Math.abs(c.relAngle) >= 0.25);
    const chosen = lateralPerches[lateralPerches.length - 1] || perchTree.root.children[0];
    state.owlState.branch = chosen;
    state.owlState.lookDir = perchTree.x < width * 0.5 ? 1 : -1;
  }

  const mushCount = isMobile ? 5 : 9;
  for (let i = 0; i < mushCount; i++) {
    let xFrac = rng();
    if (Math.abs(xFrac - 0.5) < 0.16 && rng() < 0.72) {
      xFrac = xFrac < 0.5 ? 0.04 + rng() * 0.28 : 0.68 + rng() * 0.28;
    }
    const mx = xFrac * width;
    const layer: 1 | 2 = rng() < 0.45 ? 1 : 2;
    const count = 2 + Math.floor(rng() * 3);
    const caps = [];
    for (let c = 0; c < count; c++) {
      caps.push({
        dx: (c - (count - 1) * 0.5) * 7 + (rng() - 0.5) * 3,
        h: 9 + rng() * 11,
        w: 4.5 + rng() * 4.5,
        tilt: (rng() - 0.5) * 0.28,
        tone: (rng() < 0.55 ? "celestialAccent" : "goldAccent") as "celestialAccent" | "goldAccent"
      });
    }
    state.mushrooms.push({
      x: mx,
      y: getFloorY(mx, width, height, layer === 1 ? "mid" : "near") + 3,
      layer,
      caps,
      phase: rng() * Math.PI * 2,
      spring: { x: 0, v: 0 }
    });
  }

  const mistCount = isMobile ? 4 : 6;
  for (let i = 0; i < mistCount; i++) {
    state.mistBands.push({
      x: (i / mistCount) * width + rng() * 60,
      yFrac: 0.77 + rng() * 0.18,
      w: (isMobile ? 220 : 340) + rng() * 190,
      h: 44 + rng() * 34,
      speed: (7 + rng() * 10) * (rng() < 0.5 ? 1 : -1),
      layer: i % 2 === 0 ? 1 : 2,
      spriteIdx: i % 3,
      alpha: 0.62 + rng() * 0.28,
      phase: rng() * Math.PI * 2
    });
  }

  const fernCount = isMobile ? 10 : 22;
  for (let i = 0; i < fernCount; i++) {
    let xFrac = rng();
    if (Math.abs(xFrac - 0.5) < 0.15 && rng() < 0.6) {
      xFrac = xFrac < 0.5 ? rng() * 0.34 : 0.66 + rng() * 0.34;
    }
    const fx = xFrac * width;
    const layer: 1 | 2 = rng() < 0.5 ? 1 : 2;
    state.ferns.push({
      x: fx,
      y: getFloorY(fx, width, height, layer === 1 ? "mid" : "near") + 3,
      fronds: 3 + Math.floor(rng() * 3),
      size: (isMobile ? 24 : 32) + rng() * 22,
      phase: rng() * Math.PI * 2,
      layer,
      stampIdx: Math.floor(rng() * 4),
      spring: { x: 0, v: 0 }
    });
  }

  const grassCount = isMobile ? 130 : 210;
  for (let i = 0; i < grassCount; i++) {
    const x = (i / (grassCount - 1)) * width + (rng() - 0.5) * 14;
    const edgeFactor = Math.abs(x / width - 0.5) * 2;
    const baseH = (isMobile ? 30 : 36) + edgeFactor * (isMobile ? 38 : 58) + rng() * 36;
    const layerRoll = rng();
    const layer: 0 | 1 | 2 = layerRoll < 0.34 ? 0 : layerRoll < 0.7 ? 1 : 2;
    const floorKind: DepthLayerName = layer === 0 ? "far" : layer === 1 ? "mid" : "near";
    state.grassBlades.push({
      x,
      y: getFloorY(x, width, height, floorKind) + 5,
      h: baseH * (layer === 0 ? 0.86 : layer === 1 ? 1.0 : 1.08),
      w: 2.2 + rng() * 2.5,
      restBend: (rng() - 0.5) * 0.4,
      phase: rng() * Math.PI * 2,
      layer,
      spring: { x: 0, v: 0 }
    });
  }

  const flowerCount = isMobile ? 18 : 36;
  const kinds = ["star", "bell", "mooncup"] as const;
  const accentTypes = ["goldAccent", "rose", "gold", "celestial"] as const;
  for (let i = 0; i < flowerCount; i++) {
    let xFrac = rng();
    if (Math.abs(xFrac - 0.5) < 0.15 && rng() < 0.4) {
      xFrac = xFrac < 0.5 ? rng() * 0.32 : 0.68 + rng() * 0.32;
    }
    const x = xFrac * width;
    const edgeFactor = Math.abs(xFrac - 0.5) * 2;
    const stemH = (isMobile ? 38 : 48) + edgeFactor * 48 + rng() * 38;
    const layer: 1 | 2 = rng() < 0.45 ? 1 : 2;
    state.flowers.push({
      x,
      y: getFloorY(x, width, height, layer === 1 ? "mid" : "near") + 4,
      stemH,
      restCurve: (rng() - 0.5) * 0.32,
      petalCount: 5 + Math.floor(rng() * 2),
      bloomSize: 5.5 + rng() * 4.5,
      kind: kinds[Math.floor(rng() * kinds.length)],
      accent: accentTypes[Math.floor(rng() * accentTypes.length)],
      phase: rng() * Math.PI * 2,
      layer,
      hasSideLeaf: rng() > 0.3,
      spring: { x: 0, v: 0 }
    });
  }

  const deerSpecs: Array<{ x: number; dir: 1 | -1; scale: number; antlers: boolean; speed: number; stateTimer: number }> = isMobile
    ? [
        { x: width * (0.16 + rng() * 0.12), dir: 1, scale: 0.74, antlers: true, speed: 22, stateTimer: 2.2 },
        { x: width * (0.48 + rng() * 0.1), dir: -1, scale: 0.64, antlers: false, speed: 24, stateTimer: 2.9 },
        { x: width * (0.76 + rng() * 0.1), dir: -1, scale: 0.55, antlers: false, speed: 26, stateTimer: 3.6 }
      ]
    : [
        { x: width * (0.15 + rng() * 0.1), dir: 1, scale: 0.88, antlers: true, speed: 24, stateTimer: 2.8 },
        { x: width * (0.34 + rng() * 0.1), dir: 1, scale: 0.56, antlers: false, speed: 27, stateTimer: 4.1 },
        { x: width * (0.62 + rng() * 0.1), dir: -1, scale: 0.76, antlers: false, speed: 22, stateTimer: 1.6 },
        { x: width * (0.81 + rng() * 0.08), dir: -1, scale: 0.68, antlers: true, speed: 25, stateTimer: 3.4 }
      ];

  for (const ds of deerSpecs) {
    state.deerList.push({
      x: ds.x,
      y: getFloorY(ds.x, width, height, "near") + 1,
      vx: 0,
      dir: ds.dir,
      scale: ds.scale,
      hasAntlers: ds.antlers,
      walkSpeed: ds.speed,
      fleeSpeed: ds.speed * 8.2,
      state: "walk",
      stateTimer: ds.stateTimer,
      gaitPhase: rng() * Math.PI * 2,
      headDip: { x: 0, v: 0 },
      tailLift: { x: 0, v: 0 },
      alpha: 1,
      hideTimer: 0
    });
  }

  const fireflyCount = isMobile ? 18 : 34;
  for (let i = 0; i < fireflyCount; i++) {
    state.fireflies.push({
      x: rng() * width,
      y: height * (0.2 + rng() * 0.72),
      vx: (rng() - 0.5) * 26,
      vy: (rng() - 0.5) * 18,
      r: 1.8 + rng() * 2.1,
      phase: rng() * Math.PI * 2,
      speed: 0.9 + rng() * 1.1,
      tone: rng() < 0.72 ? "gold" : "celestialAccent",
      trail: []
    });
  }

  const butterflyCount = isMobile ? 7 : 12;
  const bfColors = ["goldAccent", "celestial", "gold", "rose", "celestialAccent"] as const;
  for (let i = 0; i < butterflyCount; i++) {
    state.butterflies.push({
      x: rng() * width,
      y: height * (0.45 + rng() * 0.45),
      vx: (rng() - 0.5) * 34,
      vy: (rng() - 0.5) * 18,
      size: (isMobile ? 6.5 : 7.5) + rng() * 4.5,
      wingPhase: rng() * Math.PI * 2,
      flapSpeed: 10 + rng() * 6,
      tone: bfColors[Math.floor(rng() * bfColors.length)],
      wanderPhase: rng() * Math.PI * 2,
      targetIdx: Math.floor(rng() * Math.max(1, state.flowers.length)),
      restTimer: 0
    });
  }

  bakeAllSceneSprites(state, assets, palette);
}
