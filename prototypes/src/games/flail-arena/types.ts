export type UpgradeId =
  | 'dual_flail'
  | 'electro_chain'
  | 'heavy_hammer'
  | 'cleave_blade'
  | 'jet_whip'
  | 'long_chain'
  | 'parry_prism';

export interface UpgradeDef {
  id: UpgradeId;
  icon: string;
  name: string;
  desc: string;
  maxLevel: number;
}

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'dual_flail',
    icon: '⛓️',
    name: 'Вторая цепь',
    desc: 'Добавляет ещё одну полноценную физическую булаву на цепи. Двойной ураган!',
    maxLevel: 2,
  },
  {
    id: 'electro_chain',
    icon: '⚡',
    name: 'Электро-трос',
    desc: 'По звеньям цепи бежит разряд, поджаривая конструктов при касании троса.',
    maxLevel: 3,
  },
  {
    id: 'heavy_hammer',
    icon: '🔨',
    name: 'Молот-кувалда',
    desc: '+22% размер и масса булавы, мощная ударная волна и сильнее боулинг-отбрасывание.',
    maxLevel: 4,
  },
  {
    id: 'cleave_blade',
    icon: '⚔️',
    name: 'Клинок-рассекатель',
    desc: 'Раскалённая булава разрубает лёгких врагов насквозь, почти не теряя скорости вращения.',
    maxLevel: 3,
  },
  {
    id: 'jet_whip',
    icon: '🔥',
    name: 'Реактивный хлыст',
    desc: 'Рывок перезаряжается на 25% быстрее и выпускает огненную волну при старте.',
    maxLevel: 3,
  },
  {
    id: 'long_chain',
    icon: '🌀',
    name: 'Длинная цепь',
    desc: '+18% длина цепи: шире дуга удара и выше линейная скорость на конце булавы.',
    maxLevel: 3,
  },
  {
    id: 'parry_prism',
    icon: '💎',
    name: 'Призма-отбойник',
    desc: 'Отбитый снаряд раскалывается на 3 самонаводящихся луча + шире окно парирования.',
    maxLevel: 3,
  },
];

export interface ChainNode {
  x: number;
  y: number;
  px: number;
  py: number;
}

export interface Flail {
  nodes: ChainNode[];
  headVx: number;
  headVy: number;
  headSpeed: number;
  trail: Array<{ x: number; y: number; speed: number }>;
  hitCooldowns: Map<number, number>;
  chainZapCooldowns: Map<number, number>;
}

export type EnemyKind = 'drone' | 'shielder' | 'turret' | 'juggernaut';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  hp: number;
  maxHp: number;
  armorPlates: number;
  maxArmorPlates: number;
  facing: number;
  shieldHp: number;
  maxShieldHp: number;
  fireTimer: number;
  hitFlash: number;
  launchedTimer: number;
  spinAngle: number;
}

export interface Projectile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  friendly: boolean;
  damage: number;
  life: number;
  homing: boolean;
  color: string;
}

export interface DebrisPlate {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  w: number;
  h: number;
  color: string;
  life: number;
  maxLife: number;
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
}

export interface RingWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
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
  scale: number;
  life: number;
  maxLife: number;
}

export interface SaveData {
  bestWave: number;
  bestKills: number;
}
