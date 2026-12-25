export type FeverStage = 0 | 1 | 2 | 3;

export type EnemyKind = 'coccus' | 'hex' | 'blob' | 'boss';

export type GateEffectId =
  | 'split'
  | 'chain'
  | 'lysis'
  | 'pierce'
  | 'orb'
  | 'rapid'
  | 'fever_surge'
  | 'cryo_cool';

export interface GateOption {
  id: GateEffectId;
  symbol: string;
  label: string;
  sublabel: string;
  color: string;
  glow: string;
  isHot?: boolean;
  isCool?: boolean;
}

export interface GatePair {
  id: number;
  y: number;
  height: number;
  left: GateOption;
  right: GateOption;
  triggered: boolean;
}

export interface Player {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  radius: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  fireCooldown: number;
  muzzleFlash: number;
  // Build stats
  streams: number;
  damage: number;
  fireRate: number; // shots per second
  pierce: number;
  chainCount: number;
  lysisLevel: number;
  orbs: number;
  orbAngle: number;
  orbFireTimer: number;
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  pierceLeft: number;
  chainCount: number;
  color: string;
  isOverdrive: boolean;
  hitIds: Set<number>;
  life: number;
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
  wobblePhase: number;
  scoreValue: number;
  heatGain: number;
  freezeTimer: number;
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
  x: number; // normalized 0..1 of full canvas width
  y: number; // normalized 0..1 of full canvas height
  radius: number;
  speed: number;
  alpha: number;
  phase: number;
}

export interface ActiveBuffRecord {
  id: GateEffectId;
  symbol: string;
  label: string;
  color: string;
  stacks: number;
}

export interface GameSnapshot {
  running: boolean;
  gameOver: boolean;
  score: number;
  bestScore: number;
  kills: number;
  combo: number;
  temp: number;
  peakTemp: number;
  bpm: number;
  feverStage: FeverStage;
  overdriveTimer: number;
  canVent: boolean;
  gateCountdown: number;
  wave: number;
  revivedOnce: boolean;
}
