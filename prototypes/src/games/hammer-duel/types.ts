export type WeaponId = 'hammer' | 'axe' | 'flail';

export type GemId = 'fire' | 'storm' | 'gravity' | 'armor' | 'dash';

export type EnemyKind = 'swordsman' | 'hammerer' | 'lancer' | 'champion';

export interface Vec2 {
  x: number;
  y: number;
}

export interface ChainNode {
  x: number;
  y: number;
  px: number;
  py: number;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  tag: string;
  icon: string;
  desc: string;
  kind: 'chain' | 'rigid';
  length: number;
  segments: number;
  headRadius: number;
  mass: number;
  damageScale: number;
  knockbackScale: number;
  overchargeSpeed: number;
  hasInnateFire: boolean;
}

export interface WeaponInstance {
  kind: 'chain' | 'rigid';
  style: 'hammer' | 'axe' | 'flail' | 'sword' | 'iron-flail' | 'lance' | 'champ-mace' | 'champ-cleaver';
  length: number;
  headRadius: number;
  mass: number;
  damageScale: number;
  knockbackScale: number;
  overchargeSpeed: number;
  hasFireGem: boolean;
  // Chain state
  nodes: ChainNode[];
  // Rigid lever state
  angle: number;
  angVel: number;
  // Computed head kinematics
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  speed: number;
  trail: Array<{ x: number; y: number; hot: boolean }>;
  clashFlash: number;
}

export interface Flyer {
  id: number;
  isPlayer: boolean;
  kind: EnemyKind | 'player';
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  prevVx: number;
  prevVy: number;
  radius: number;
  hp: number;
  maxHp: number;
  facing: number;
  tilt: number;
  rotorPhase: number;
  weapons: WeaponInstance[];
  hasShield: boolean;
  shieldAngle: number;
  hitFlash: number;
  invulnTimer: number;
  stunTimer: number;
  gearCooldown: number;
  smokeTimer: number;
  sparkTimer: number;
  // Dying spiral-down state
  dying: boolean;
  crashed: boolean;
  deathSpin: number;
  deathAngle: number;
  // Enemy AI state
  aiTimer: number;
  aiOrbitDir: number;
  aiDashCd: number;
  aiStrafePhase: number;
  // Visual palette
  hullColor: string;
  trimColor: string;
  glassColor: string;
}

export interface WallGear {
  side: 'left' | 'right';
  x: number;
  y: number;
  radius: number;
  angle: number;
  spinSpeed: number;
  teeth: number;
  heat: number;
}

export interface StonePillar {
  x: number;
  y: number;
  radius: number;
  hitFlash: number;
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
}

export interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  grow: number;
  life: number;
  maxLife: number;
  dark: boolean;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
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

export interface DebrisPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angVel: number;
  w: number;
  h: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface LightningArc {
  points: Vec2[];
  life: number;
  maxLife: number;
}

export interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

export interface GemUpgradeSpec {
  id: GemId;
  name: string;
  icon: string;
  desc: string;
  color: string;
}

export interface SaveData {
  bestRound: number;
  bestKills: number;
  weapon: WeaponId;
}

export interface ArenaBounds {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}
