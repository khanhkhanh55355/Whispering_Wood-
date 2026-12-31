export type TreeSpecies = "oak" | "birch" | "willow" | "windswept" | "twin";
export type FarArchetype = "oak" | "birch" | "twin" | "windswept";
export type DepthLayerName = "far" | "mid" | "near";
export type AccentTone = "goldAccent" | "rose" | "gold" | "celestial" | "celestialAccent";
export type FlowerKind = "star" | "bell" | "mooncup";
export type FlowerAccent = "goldAccent" | "rose" | "gold" | "celestial";

export interface SpringState {
  x: number;
  v: number;
}

export interface PointerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  lastX: number;
  lastY: number;
  active: boolean;
}

export interface SpriteBox {
  canvas: HTMLCanvasElement;
  ox: number;
  oy: number;
  w: number;
  h: number;
  /** Guaranteed-opaque pixel coordinate inside the baked sprite for GPU eviction probes. */
  probeX?: number;
  probeY?: number;
}

export interface FlowerStamp extends SpriteBox {
  refSize: number;
}

export interface FernStamp extends SpriteBox {
  refLen: number;
}

export interface GroundLayerCache {
  canvas: HTMLCanvasElement;
  stripTop: number;
  stripH: number;
}

export interface ForestPalette {
  bgCanvas: string;
  bgSurface: string;
  bgElevated: string;
  borderSubtle: string;
  skyShade: string;
  skyMid: string;
  skyHorizon: string;
  sunCore: string;
  sunGlow: string;
  sunBeam: string;
  forestFar: string;
  midBark: string;
  nearBark: string;
  barkShadow: string;
  barkRim: string;
  forestMoss: string;
  leafFar: string;
  leafEmerald: string;
  leafMoss: string;
  leafSage: string;
  leafOlive: string;
  leafRim: string;
  meadowGround: string;
  grassBack: string;
  grassMid: string;
  grassFront: string;
  deerBody: string;
  deerBelly: string;
  deerRim: string;
  deerAntler: string;
  gold: string;
  goldAccent: string;
  rose: string;
  celestial: string;
  celestialAccent: string;
  textPrimary: string;
  textSecondary: string;
}

export interface ForestAssets {
  leafStamps: HTMLCanvasElement[];
  clusterStamps: HTMLCanvasElement[];
  farClusterStamps: HTMLCanvasElement[];
  mistSprites: HTMLCanvasElement[];
  moonSprite: HTMLCanvasElement | null;
  glowSprites: {
    gold?: HTMLCanvasElement;
    celestialAccent?: HTMLCanvasElement;
    goldAccent?: HTMLCanvasElement;
    moonHalo?: HTMLCanvasElement;
    sunHalo?: HTMLCanvasElement;
    sunCorona?: HTMLCanvasElement;
    sunMote?: HTMLCanvasElement;
  };
  beamSprite: HTMLCanvasElement | null;
  flowerStamps: Record<string, FlowerStamp>;
  fernStamps: FernStamp[];
  ornamentSprites: {
    lantern?: SpriteBox;
    chime?: SpriteBox;
    dreamcatcher?: SpriteBox;
  };
  deerCoatGrad: CanvasGradient | null;
  deerNeckGrad: CanvasGradient | null;
  cachedHorizonGrad: CanvasGradient | null;
  cachedVeilGrad: CanvasGradient | null;
  cachedGroundLayers: Partial<Record<DepthLayerName, GroundLayerCache>>;
}

export interface BarkStreak {
  t0: number;
  t1: number;
  offset: number;
}

export interface MossPatch {
  t: number;
  side: number;
  len: number;
}

export interface BareSpur {
  t: number;
  angle: number;
  len: number;
  forkT: number;
  forkAngle: number;
  hasOrnament: boolean;
  hangFrac: number;
  cordLen: number;
  ornScale: number;
  lightVariant: "dreamcatcher" | "crystal-chime";
  leafStamp: number;
  phase: number;
  spring: SpringState;
}

export interface BranchVine {
  t: number;
  len: number;
  phase: number;
  spring: SpringState;
}

export interface PadBlob {
  t: number;
  dx: number;
  dy: number;
  size: number;
  rot: number;
  flipX: number;
  stampIdx: number;
}

export interface BranchLeaf {
  t: number;
  ox: number;
  oy: number;
  angle: number;
  size: number;
  stampIdx: number;
  shade: number;
  phase: number;
  spring: SpringState;
}

export interface BranchNode {
  relAngle: number;
  attachT: number;
  isLeader: boolean;
  length: number;
  thickness: number;
  depth: number;
  curve: number;
  barkSeed: number;
  phase: number;
  stiffness: number;
  damping: number;
  spring: SpringState;
  worldTipX: number;
  worldTipY: number;
  barkStreaks: BarkStreak[];
  mossPatches: MossPatch[];
  bareSpurs: BareSpur[];
  padBlobs: PadBlob[];
  vines: BranchVine[];
  leaves: BranchLeaf[];
  children: BranchNode[];
  boughSprite?: SpriteBox;
}

export interface TreeRootAnchor {
  dx: number;
  dy: number;
  spread: number;
}

export interface MainTree {
  x: number;
  y: number;
  baseAngle: number;
  layer: "mid" | "near";
  species: TreeSpecies;
  maxDepth: number;
  roots: TreeRootAnchor[];
  root: BranchNode;
  trunkSprite?: SpriteBox;
}

export interface FarBranchBlob {
  t: number;
  dx: number;
  dy: number;
  rx: number;
  ry: number;
  rot: number;
  flipX: number;
  stampIdx: number;
}

export interface FarBranchNode {
  relAngle: number;
  attachT: number;
  length: number;
  thickness: number;
  depth: number;
  curve: number;
  blobs: FarBranchBlob[];
  children: FarBranchNode[];
}

export interface BgTree {
  x: number;
  y: number;
  baseAngle: number;
  phase: number;
  alpha: number;
  spring: SpringState;
  root: FarBranchNode;
  sprite?: SpriteBox;
}

export interface FernEntity {
  x: number;
  y: number;
  fronds: number;
  size: number;
  phase: number;
  layer: 1 | 2;
  stampIdx: number;
  spring: SpringState;
}

export interface GrassBlade {
  x: number;
  y: number;
  h: number;
  w: number;
  restBend: number;
  phase: number;
  layer: 0 | 1 | 2;
  spring: SpringState;
}

export interface FlowerEntity {
  x: number;
  y: number;
  stemH: number;
  restCurve: number;
  petalCount: number;
  bloomSize: number;
  kind: FlowerKind;
  accent: FlowerAccent;
  phase: number;
  layer: 1 | 2;
  hasSideLeaf: boolean;
  spring: SpringState;
}

export interface DeerEntity {
  x: number;
  y: number;
  vx: number;
  dir: 1 | -1;
  scale: number;
  hasAntlers: boolean;
  walkSpeed: number;
  fleeSpeed: number;
  state: "walk" | "graze" | "flee" | "hidden";
  stateTimer: number;
  gaitPhase: number;
  headDip: SpringState;
  tailLift: SpringState;
  alpha: number;
  hideTimer: number;
}

export interface ButterflyEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  wingPhase: number;
  flapSpeed: number;
  tone: AccentTone;
  wanderPhase: number;
  targetIdx: number;
  restTimer: number;
}

export interface MushroomCap {
  dx: number;
  h: number;
  w: number;
  tilt: number;
  tone: "celestialAccent" | "goldAccent";
}

export interface MushroomPatch {
  x: number;
  y: number;
  layer: 1 | 2;
  caps: MushroomCap[];
  phase: number;
  spring: SpringState;
}

export interface MistBand {
  x: number;
  yFrac: number;
  w: number;
  h: number;
  speed: number;
  layer: 1 | 2;
  spriteIdx: number;
  alpha: number;
  phase: number;
}

export interface FireflyPoint {
  x: number;
  y: number;
}

export interface FireflyEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  speed: number;
  tone: "gold" | "celestialAccent";
  trail: FireflyPoint[];
}

export interface DriftingLeaf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  size: number;
  life: number;
  decay: number;
  accentChoice: "gold" | "goldAccent" | "leaf";
}

export interface StarEntity {
  x: number;
  y: number;
  r: number;
  phase: number;
  alpha: number;
}

export interface OwlState {
  branch: BranchNode | null;
  headTilt: SpringState;
  lookDir: 1 | -1;
  blinkTimer: number;
  blinkDur: number;
}

export interface ForestState {
  width: number;
  height: number;
  dpr: number;
  sensitivity: number;
  reducedMotion: boolean;
  isDarkTheme: boolean;
  forestSeed: number;
  pointer: PointerState;
  bgTrees: BgTree[];
  mainTrees: MainTree[];
  ferns: FernEntity[];
  grassBlades: GrassBlade[];
  flowers: FlowerEntity[];
  deerList: DeerEntity[];
  butterflies: ButterflyEntity[];
  mushrooms: MushroomPatch[];
  mistBands: MistBand[];
  fireflies: FireflyEntity[];
  driftingLeaves: DriftingLeaf[];
  stars: StarEntity[];
  owlState: OwlState;
}

export interface ForestMountOptions {
  sensitivity?: number;
  seed?: number;
  /** Optional static fallback <img> element rendered beneath the canvas for sleep/context-loss continuity. */
  backdrop?: HTMLImageElement | null;
  /** Milliseconds of inactivity before smoothly parking on the static forest snapshot (default 90000). */
  idleSleepMs?: number;
}

export interface ForestEngineHandle {
  setSensitivity: (value: number) => void;
  setSeed: (seed: number) => void;
  refreshTheme: () => void;
  destroy: () => void;
}
