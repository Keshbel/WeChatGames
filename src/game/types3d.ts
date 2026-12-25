export type OrbElement =
  | 'arcane'
  | 'volt'
  | 'magma'
  | 'frost'
  | 'plasma'
  | 'hellswarm'
  | 'glacier';

export type Enemy3DKind = 'imp' | 'golem' | 'obelisk' | 'juggernaut' | 'boss';

export type Gate3DKind = 'multiorb' | 'bounces' | 'damage' | 'element' | 'fusion' | 'godcharge' | 'heal';

export interface Hero3D {
  x: number;
  z: number;
  vx: number;
  aimAngle: number; // angle in XZ plane around -Z (0 = straight -Z)
  radius: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  dashTimer: number;
  dashCooldown: number;
  dashDir: number;
  fireCooldown: number;
  recoil: number;
  // Build stats
  volley: number;
  damage: number;
  fireRate: number;
  bounces: number;
  pierce: number;
  orbSpeed: number;
  elements: OrbElement[];
  fusions: OrbElement[];
}

export interface Orb3D {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  damage: number;
  element: OrbElement;
  bouncesLeft: number;
  pierceLeft: number;
  isGod: boolean;
  isBaby?: boolean;
  hitCd: Map<number, number>;
  life: number;
}

export interface Enemy3D {
  id: number;
  kind: Enemy3DKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  hp: number;
  maxHp: number;
  rotY: number;
  rotSpeed: number;
  hitFlash: number;
  knockZ: number;
  scoreValue: number;
  dnaValue: number;
  godGain: number;
  burnTimer: number;
  freezeTimer: number;
  attackTimer: number;
  telegraphTimer: number;
  charging: boolean;
}

export interface EnemyShot3D {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  life: number;
  grazed?: boolean;
}

export interface Gate3D {
  id: number;
  side: 'left' | 'right';
  x: number;
  z: number;
  w: number;
  kind: Gate3DKind;
  element?: OrbElement;
  value: number;
  maxValue: number;
  charge: number; // 0..1
  hitsPerStep: number;
  label: string;
  hitFlash: number;
  triggered: boolean;
}

export interface Debris3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  scale: number;
  color: number;
  life: number;
  maxLife: number;
}

export interface ShockRing3D {
  x: number;
  y: number;
  z: number;
  radius: number;
  maxRadius: number;
  color: number;
  alpha: number;
}

export interface Arc3D {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  color: number;
  life: number;
  maxLife: number;
}

export interface Gem3D {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  value: number;
  color: number;
  magnet: boolean;
  life: number;
}

export interface WallFlash3D {
  side: 'left' | 'right';
  z: number;
  strength: number;
  color: number;
}

export interface FloatingPop3D {
  x: number;
  y: number;
  z: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export interface Snapshot3D {
  mode: 'title' | 'playing' | 'tree';
  score: number;
  bestScore: number;
  runDna: number;
  dnaBank: number;
  kills: number;
  enemyCount: number;
  orbCount: number;
  combo: number;
  hp: number;
  maxHp: number;
  dashReady: boolean;
  godCharge: number;
  godModeActive: boolean;
  godRiserActive: boolean;
  godTimeLeft: number;
  godModesUsed: number;
  dropTrackName: string;
  bpm: number;
  stageProgress: number;
  bossActive: boolean;
  bounces: number;
  elements: OrbElement[];
  fusions: OrbElement[];
  bannerText: string;
  bannerSub: string;
  bannerColor: string;
  bannerVisible: boolean;
}
