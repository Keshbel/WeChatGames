export type LayerId = 'soil' | 'clay' | 'basalt' | 'core' | 'bedrock';

export type OreId =
  | 'coal'
  | 'copper'
  | 'silver'
  | 'gold'
  | 'amethyst'
  | 'ruby'
  | 'star_quartz'
  | 'relic';

export type UpgradeKey = 'drill' | 'battery' | 'backpack' | 'engine' | 'drone';

export interface LayerDef {
  id: LayerId;
  name: string;
  minDepth: number;
  maxDepth: number;
  baseHp: number;
  drainMultiplier: number;
  fill: string;
  fillAlt: string;
  stroke: string;
  bgTint: string;
}

export interface OreDef {
  id: OreId;
  name: string;
  value: number;
  color: string;
  glow: string;
  shape: 'chunk' | 'crystal' | 'gem' | 'relic';
  minDepth: number;
  maxDepth: number;
  weight: number;
}

export interface Tile {
  solid: boolean;
  layer: LayerId;
  hp: number;
  maxHp: number;
  ore: OreId | null;
  variant: number;
  indestructible: boolean;
  pingAlpha: number;
}

export interface Pickup {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ore: OreId;
  age: number;
  claimedByDrone: boolean;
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
  gravity: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface UpgradesState {
  drill: number;
  battery: number;
  backpack: number;
  engine: number;
  drone: number;
}

export interface SaveData {
  gold: number;
  maxDepth: number;
  coreReached: boolean;
  upgrades: UpgradesState;
}

export interface UpgradeSpec {
  key: UpgradeKey;
  icon: string;
  name: string;
  maxLevel: number;
  baseCost: number;
  costMult: number;
  describe: (level: number) => string;
}

export const SAVE_KEY = 'wechat_proto_deep_bore_v1';

export const GRID_W = 14;
export const SURFACE_ROW = 0;
export const MAX_DIG_DEPTH = 65;
export const GRID_H = 68; // 0: surface air, 1..65: diggable, 66..67: bedrock
export const TILE_SIZE = 54;

export const LAYERS: Record<LayerId, LayerDef> = {
  soil: {
    id: 'soil',
    name: 'Земля',
    minDepth: 1,
    maxDepth: 14,
    baseHp: 22,
    drainMultiplier: 1.0,
    fill: '#6c4932',
    fillAlt: '#5f3e29',
    stroke: '#4a2f1e',
    bgTint: '#1f1612',
  },
  clay: {
    id: 'clay',
    name: 'Глина и сланец',
    minDepth: 15,
    maxDepth: 30,
    baseHp: 56,
    drainMultiplier: 1.35,
    fill: '#4f5d73',
    fillAlt: '#435066',
    stroke: '#333e50',
    bgTint: '#141923',
  },
  basalt: {
    id: 'basalt',
    name: 'Базальт',
    minDepth: 31,
    maxDepth: 48,
    baseHp: 125,
    drainMultiplier: 1.75,
    fill: '#3c314b',
    fillAlt: '#31273f',
    stroke: '#241c30',
    bgTint: '#120e1b',
  },
  core: {
    id: 'core',
    name: 'Кристальное ядро',
    minDepth: 49,
    maxDepth: 65,
    baseHp: 240,
    drainMultiplier: 2.25,
    fill: '#1e4257',
    fillAlt: '#173649',
    stroke: '#102837',
    bgTint: '#091722',
  },
  bedrock: {
    id: 'bedrock',
    name: 'Коренная порода',
    minDepth: 66,
    maxDepth: 67,
    baseHp: 999999,
    drainMultiplier: 2.5,
    fill: '#141720',
    fillAlt: '#10131b',
    stroke: '#0a0c12',
    bgTint: '#080a10',
  },
};

export const ORES: Record<OreId, OreDef> = {
  coal: {
    id: 'coal',
    name: 'Уголь',
    value: 10,
    color: '#334155',
    glow: '#94a3b8',
    shape: 'chunk',
    minDepth: 1,
    maxDepth: 14,
    weight: 42,
  },
  copper: {
    id: 'copper',
    name: 'Медь',
    value: 18,
    color: '#e07a3d',
    glow: '#fdba74',
    shape: 'chunk',
    minDepth: 1,
    maxDepth: 16,
    weight: 38,
  },
  silver: {
    id: 'silver',
    name: 'Серебро',
    value: 38,
    color: '#cbd5e1',
    glow: '#f8fafc',
    shape: 'gem',
    minDepth: 15,
    maxDepth: 30,
    weight: 40,
  },
  gold: {
    id: 'gold',
    name: 'Золото',
    value: 65,
    color: '#fbbf24',
    glow: '#fef08a',
    shape: 'gem',
    minDepth: 17,
    maxDepth: 32,
    weight: 30,
  },
  amethyst: {
    id: 'amethyst',
    name: 'Аметист',
    value: 120,
    color: '#a855f7',
    glow: '#e9d5ff',
    shape: 'crystal',
    minDepth: 31,
    maxDepth: 48,
    weight: 38,
  },
  ruby: {
    id: 'ruby',
    name: 'Рубин',
    value: 185,
    color: '#f43f5e',
    glow: '#fda4af',
    shape: 'crystal',
    minDepth: 34,
    maxDepth: 50,
    weight: 26,
  },
  star_quartz: {
    id: 'star_quartz',
    name: 'Звёздный кварц',
    value: 320,
    color: '#38bdf8',
    glow: '#bae6fd',
    shape: 'crystal',
    minDepth: 49,
    maxDepth: 65,
    weight: 38,
  },
  relic: {
    id: 'relic',
    name: 'Древняя реликвия',
    value: 580,
    color: '#2dd4bf',
    glow: '#fef08a',
    shape: 'relic',
    minDepth: 52,
    maxDepth: 65,
    weight: 18,
  },
};

export const DEFAULT_SAVE: SaveData = {
  gold: 0,
  maxDepth: 0,
  coreReached: false,
  upgrades: {
    drill: 1,
    battery: 1,
    backpack: 1,
    engine: 1,
    drone: 0,
  },
};

export function getDrillPower(level: number): number {
  return Math.round(34 * Math.pow(1.48, level - 1));
}

export function getBatteryCapacity(level: number): number {
  return Math.round(100 + (level - 1) * 45 + Math.pow(level - 1, 1.35) * 18);
}

export function getBackpackCapacity(level: number): number {
  return 12 + (level - 1) * 6;
}

export function getEngineSpeed(level: number): number {
  return Math.round(185 + (level - 1) * 28);
}

export function getDroneRangeTiles(level: number): number {
  return level <= 0 ? 0 : 2.8 + (level - 1) * 1.1;
}

export const UPGRADE_SPECS: UpgradeSpec[] = [
  {
    key: 'drill',
    icon: '🔩',
    name: 'Бур',
    maxLevel: 8,
    baseCost: 45,
    costMult: 1.9,
    describe: (lvl) => `Мощность бурения: ${getDrillPower(lvl)} ед/с · быстрее пробивает твёрдые слои`,
  },
  {
    key: 'battery',
    icon: '🔋',
    name: 'Батарея',
    maxLevel: 8,
    baseCost: 40,
    costMult: 1.85,
    describe: (lvl) => `Запас энергии: ${getBatteryCapacity(lvl)} ед · глубже и безопаснее спуски`,
  },
  {
    key: 'backpack',
    icon: '🎒',
    name: 'Рюкзак',
    maxLevel: 8,
    baseCost: 35,
    costMult: 1.8,
    describe: (lvl) => `Вместимость руды: ${getBackpackCapacity(lvl)} шт за один рейс`,
  },
  {
    key: 'engine',
    icon: '🚀',
    name: 'Двигатель',
    maxLevel: 7,
    baseCost: 50,
    costMult: 1.85,
    describe: (lvl) => `Скорость полёта и подъёма: ${getEngineSpeed(lvl)} px/с`,
  },
  {
    key: 'drone',
    icon: '🛸',
    name: 'Дрон-сборщик',
    maxLevel: 5,
    baseCost: 85,
    costMult: 2.1,
    describe: (lvl) =>
      lvl === 0
        ? 'Не активен · собирает ближайшие кристаллы и подсвечивает руду в породе'
        : `Радиус сбора и сканера: ${getDroneRangeTiles(lvl).toFixed(1)} кл`,
  },
];

export function getUpgradeCost(spec: UpgradeSpec, currentLevel: number): number {
  const step = spec.key === 'drone' ? currentLevel : currentLevel - 1;
  return Math.round((spec.baseCost * Math.pow(spec.costMult, step)) / 5) * 5;
}
