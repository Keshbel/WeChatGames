export type TileType =
  | 'empty'
  | 'citadel'
  | 'portal'
  | 'farm'
  | 'water'
  | 'tower'
  | 'forge'
  | 'forest'
  | 'wall';

export type PlaceableTileType = 'farm' | 'water' | 'tower' | 'forge' | 'forest' | 'wall';

export type GamePhase = 'build' | 'wave' | 'victory' | 'gameover';

export interface PieceCell {
  dx: number;
  dy: number;
  type: PlaceableTileType;
}

export interface Piece {
  id: number;
  name: string;
  cells: PieceCell[];
  placed: boolean;
}

export interface GridCell {
  col: number;
  row: number;
  type: TileType;
  cooldown: number;
  wispCooldown: number;
  pulse: number;
}

export interface TileMeta {
  type: TileType;
  label: string;
  emoji: string;
  shortDesc: string;
  topColor: string;
  sideColor: string;
  accentColor: string;
}

export interface TowerStats {
  damage: number;
  range: number; // in grid tiles
  fireRate: number; // shots per second
  forgeCount: number;
  forestCount: number;
}

export interface FarmStats {
  gold: number;
  hasWater: boolean;
  waterCount: number;
}

export interface SynergyTag {
  col: number;
  row: number;
  text: string;
  color: string;
}

export interface PlacementPreview {
  valid: boolean;
  anchorCol: number;
  anchorRow: number;
  cells: { col: number; row: number; type: PlaceableTileType; valid: boolean }[];
  tags: SynergyTag[];
  summary: string[];
}

export type EnemyKind = 'golem' | 'prism' | 'colossus';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number; // grid coordinates (e.g. 1.5 = center of col 1)
  y: number;
  hp: number;
  maxHp: number;
  baseSpeed: number; // tiles per second
  radius: number; // in tile units
  reward: number;
  damage: number;
  path: { col: number; row: number }[];
  pathIndex: number;
  slowTimer: number;
  hitFlash: number;
  wobble: number;
  color: string;
  rimColor: string;
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetId: number;
  damage: number;
  color: string;
  isWisp: boolean;
  life: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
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

export interface SaveData {
  bestWave: number;
}

export const GRID_SIZE = 8;

export const CITADEL_CELLS: readonly { col: number; row: number }[] = [
  { col: 3, row: 7 },
  { col: 4, row: 7 },
];

export const PORTAL_CELLS: readonly { col: number; row: number }[] = [
  { col: 1, row: 0 },
  { col: 6, row: 0 },
];

export const TILE_META: Record<TileType, TileMeta> = {
  empty: {
    type: 'empty',
    label: 'Луг',
    emoji: '',
    shortDesc: 'Свободная клетка',
    topColor: '#2a4d3e',
    sideColor: '#1d362c',
    accentColor: '#3a6b54',
  },
  citadel: {
    type: 'citadel',
    label: 'Цитадель',
    emoji: '🏰',
    shortDesc: 'Защищай от големов',
    topColor: '#3b82f6',
    sideColor: '#1d4ed8',
    accentColor: '#93c5fd',
  },
  portal: {
    type: 'portal',
    label: 'Портал',
    emoji: '🌀',
    shortDesc: 'Отсюда выходят враги',
    topColor: '#6d28d9',
    sideColor: '#4c1d95',
    accentColor: '#c4b5fd',
  },
  farm: {
    type: 'farm',
    label: 'Ферма',
    emoji: '🌾',
    shortDesc: '+6 золота/волну (×2 у Воды)',
    topColor: '#d99b26',
    sideColor: '#9c6812',
    accentColor: '#fde047',
  },
  water: {
    type: 'water',
    label: 'Вода',
    emoji: '🌊',
    shortDesc: '×2 соседним Фермам, замедляет врагов',
    topColor: '#0ea5e9',
    sideColor: '#0369a1',
    accentColor: '#7dd3fc',
  },
  tower: {
    type: 'tower',
    label: 'Башня',
    emoji: '🗼',
    shortDesc: 'Стреляет по врагам (+50% у Кузницы, +дальн. у Леса)',
    topColor: '#64748b',
    sideColor: '#334155',
    accentColor: '#38bdf8',
  },
  forge: {
    type: 'forge',
    label: 'Кузница',
    emoji: '⚒️',
    shortDesc: '+50% урона соседним Башням',
    topColor: '#ea580c',
    sideColor: '#9a3412',
    accentColor: '#fdba74',
  },
  forest: {
    type: 'forest',
    label: 'Лес',
    emoji: '🌲',
    shortDesc: '+дальность Башням, выпускает духов',
    topColor: '#15803d',
    sideColor: '#14532d',
    accentColor: '#4ade80',
  },
  wall: {
    type: 'wall',
    label: 'Стена',
    emoji: '🧱',
    shortDesc: 'Перенаправляет и сильно замедляет врагов',
    topColor: '#94a3b8',
    sideColor: '#475569',
    accentColor: '#e2e8f0',
  },
};
