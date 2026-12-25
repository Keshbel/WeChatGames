export type BaseElement = 'fire' | 'ice' | 'lightning' | 'crystal';
export type HybridElement = 'steam' | 'cryo_chain' | 'plasma' | 'shard_volley';
export type BallKind = BaseElement | HybridElement;

export interface BallSpec {
  kind: BallKind;
  name: string;
  icon: string;
  color: string;
  glow: string;
  isHybrid: boolean;
  damageMult: number;
  speedMult: number;
  radius: number;
  maxBounces: number;
  piercing: boolean;
  description: string;
}

export const BALL_SPECS: Record<BallKind, BallSpec> = {
  fire: {
    kind: 'fire',
    name: 'Огонь',
    icon: '🔥',
    color: '#fb7185',
    glow: '#f97316',
    isHybrid: false,
    damageMult: 1.25,
    speedMult: 1.0,
    radius: 8,
    maxBounces: 7,
    piercing: false,
    description: 'Повышенный урон + поджог',
  },
  ice: {
    kind: 'ice',
    name: 'Лёд',
    icon: '❄️',
    color: '#38bdf8',
    glow: '#7dd3fc',
    isHybrid: false,
    damageMult: 0.95,
    speedMult: 0.96,
    radius: 8,
    maxBounces: 7,
    piercing: false,
    description: 'Замедляет врагов на 45%',
  },
  lightning: {
    kind: 'lightning',
    name: 'Молния',
    icon: '⚡',
    color: '#facc15',
    glow: '#fef08a',
    isHybrid: false,
    damageMult: 0.95,
    speedMult: 1.22,
    radius: 7.5,
    maxBounces: 8,
    piercing: false,
    description: 'Быстрый шар + разряд по соседу',
  },
  crystal: {
    kind: 'crystal',
    name: 'Кристалл',
    icon: '💎',
    color: '#c084fc',
    glow: '#e879f9',
    isHybrid: false,
    damageMult: 1.0,
    speedMult: 1.04,
    radius: 8,
    maxBounces: 10,
    piercing: false,
    description: '+20% урона за каждый рикошет',
  },
  steam: {
    kind: 'steam',
    name: 'Пар',
    icon: '💨',
    color: '#e2e8f0',
    glow: '#38bdf8',
    isHybrid: true,
    damageMult: 1.45,
    speedMult: 1.02,
    radius: 9.5,
    maxBounces: 9,
    piercing: false,
    description: 'AoE-взрыв пара + массовое замедление',
  },
  cryo_chain: {
    kind: 'cryo_chain',
    name: 'Крио-цепь',
    icon: '⛓️',
    color: '#22d3ee',
    glow: '#fde047',
    isHybrid: true,
    damageMult: 1.35,
    speedMult: 1.15,
    radius: 9,
    maxBounces: 9,
    piercing: false,
    description: 'Замедляет + цепная молния в 2 цели',
  },
  plasma: {
    kind: 'plasma',
    name: 'Плазма',
    icon: '☀️',
    color: '#fb923c',
    glow: '#fde047',
    isHybrid: true,
    damageMult: 1.75,
    speedMult: 1.2,
    radius: 9.5,
    maxBounces: 7,
    piercing: true,
    description: 'Пробивает врагов насквозь + высокий урон',
  },
  shard_volley: {
    kind: 'shard_volley',
    name: 'Осколочный залп',
    icon: '✨',
    color: '#f472b6',
    glow: '#c084fc',
    isHybrid: true,
    damageMult: 1.35,
    speedMult: 1.08,
    radius: 9,
    maxBounces: 10,
    piercing: false,
    description: 'При ударе расщепляется на 3 осколка',
  },
};

export const BASE_ELEMENTS: BaseElement[] = ['fire', 'ice', 'lightning', 'crystal'];

export interface FusionOption {
  a: BaseElement;
  b: BaseElement;
  result: HybridElement;
}

export function resolveFusion(a: BaseElement, b: BaseElement): HybridElement | null {
  if (a === b) return null;
  if (a === 'crystal' || b === 'crystal') return 'shard_volley';
  const pair = [a, b].sort().join('+');
  if (pair === 'fire+ice') return 'steam';
  if (pair === 'ice+lightning') return 'cryo_chain';
  if (pair === 'fire+lightning') return 'plasma';
  return null;
}

export interface EquippedBall {
  id: number;
  kind: BallKind;
}

export type EnemyType = 'slime' | 'cube' | 'hex' | 'prism' | 'boss';

export interface Enemy {
  id: number;
  type: EnemyType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  armor: number;
  speed: number;
  crystalValue: number;
  color: string;
  accent: string;
  hitFlash: number;
  slowTimer: number;
  burnTimer: number;
  burnTickTimer: number;
  burnDps: number;
  age: number;
  phase: number;
  rot: number;
}

export interface ProjectileBall {
  id: number;
  kind: BallKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  bouncesLeft: number;
  bounceCount: number;
  age: number;
  maxAge: number;
  isMiniShard: boolean;
  hitCooldowns: Map<number, number>;
  trail: Array<{ x: number; y: number }>;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  shape: 'circle' | 'shard';
  rot: number;
  vrot: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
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

export interface CrystalDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  age: number;
}

export interface SaveData {
  bestWave: number;
  totalRuns: number;
}
