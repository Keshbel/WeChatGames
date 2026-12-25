export type FeverStage = 0 | 1 | 2 | 3;

export type EnemyKind = 'swarm' | 'armored' | 'splitter' | 'spitter' | 'charger' | 'tank' | 'boss';

export type BallElement = 'bio' | 'fire' | 'volt' | 'acid' | 'cryo' | 'plasma' | 'pyro_swarm' | 'cryo_lance';

export type GateKind = 'multiball' | 'damage' | 'godcharge' | 'fusion' | 'element' | 'heal';

export interface ShootableGate {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: GateKind;
  element?: BallElement;
  value: number;
  maxValue: number;
  chargeProgress: number;
  hitsPerStep: number;
  label: string;
  hitFlash: number;
  triggered: boolean;
}

export interface RicochetBall {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  element: BallElement;
  bouncesLeft: number;
  maxBounces: number;
  pierceLeft: number;
  returning: boolean;
  isBaby?: boolean;
  isGodBall?: boolean;
  trail: Array<{ x: number; y: number }>;
  hitCooldown: Map<number, number>;
  life: number;
}

export interface EnemyProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  grazed?: boolean;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseRadius: number;
  hp: number;
  maxHp: number;
  color: string;
  glow: string;
  spikes: number;
  rot: number;
  rotSpeed: number;
  hitFlash: number;
  knockY: number;
  scoreValue: number;
  dnaValue: number;
  godChargeGain: number;
  burnTimer: number;
  freezeTimer: number;
  acidStacks: number;
  // Special combat AI (spitters, chargers, boss)
  attackTimer: number;
  telegraphTimer: number;
  charging: boolean;
}

export interface DnaGem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  color: string;
  magnetized: boolean;
  life: number;
}

export interface WallRipple {
  side: 'left' | 'right';
  y: number;
  strength: number;
  color: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  isBubble?: boolean;
  isSpark?: boolean;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

export interface LightningArc {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export interface BackgroundCell {
  x: number;
  y: number;
  radius: number;
  speed: number;
  alpha: number;
  phase: number;
}

export interface SkillNodeDef {
  id: string;
  title: string;
  desc: string;
  icon: string;
  branch: 'swarm' | 'ricochet' | 'fever' | 'horde';
  x: number;
  y: number;
  maxLevel: number;
  baseCost: number;
  costMult: number;
  requires: string[];
}

export interface MetaSaveData {
  dnaBank: number;
  bestScore: number;
  totalKills: number;
  runsCount: number;
  levels: Record<string, number>;
}

export interface PlayerState {
  x: number;
  y: number;
  targetX: number;
  aimAngle: number;
  radius: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  fireCooldown: number;
  recoil: number;
  volleySize: number;
  damage: number;
  fireRate: number;
  bounces: number;
  ballSpeed: number;
  unlockedElements: BallElement[];
  fusedElements: BallElement[];
  catchStreak: number;
}

export interface GameSnapshot {
  mode: 'title' | 'playing' | 'tree';
  score: number;
  bestScore: number;
  runDna: number;
  dnaBank: number;
  kills: number;
  enemyCount: number;
  ballCount: number;
  combo: number;
  godCharge: number; // 0..100
  godModeActive: boolean;
  godRiserActive: boolean;
  godTimeLeft: number;
  dropTrackName: string;
  bpm: number;
  wave: number;
  elements: BallElement[];
  fused: BallElement[];
}
