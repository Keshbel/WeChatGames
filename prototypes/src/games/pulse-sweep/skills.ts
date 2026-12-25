export type BranchId = 'center' | 'field' | 'chain' | 'auto' | 'econ';

export type SkillId =
  | 'core_power'
  | 'field_radius'
  | 'field_magnet'
  | 'field_duration'
  | 'chain_lightning'
  | 'chain_shatter'
  | 'chain_crit'
  | 'auto_saws'
  | 'auto_drones'
  | 'auto_singularity'
  | 'econ_value'
  | 'econ_elites'
  | 'econ_rain';

export interface SkillNodeDef {
  id: SkillId;
  branch: BranchId;
  branchLabel: string;
  color: string;
  icon: string;
  shortName: string;
  name: string;
  desc: string;
  maxLevel: number;
  baseCost: number;
  costMult: number;
  parent: SkillId | null;
  x: number;
  y: number;
  effectText: (level: number) => string;
}

export type SkillLevels = Record<SkillId, number>;

export const DEFAULT_SKILL_LEVELS: SkillLevels = {
  core_power: 0,
  field_radius: 0,
  field_magnet: 0,
  field_duration: 0,
  chain_lightning: 0,
  chain_shatter: 0,
  chain_crit: 0,
  auto_saws: 0,
  auto_drones: 0,
  auto_singularity: 0,
  econ_value: 0,
  econ_elites: 0,
  econ_rain: 0,
};

export const SKILL_NODES: readonly SkillNodeDef[] = [
  // Center
  {
    id: 'core_power',
    branch: 'center',
    branchLabel: 'Центр',
    color: '#38bdf8',
    icon: '⚡',
    shortName: 'Мощность',
    name: 'Мощность импульса',
    desc: 'Усиливает лазерные тики, урон Ударного импульса и ускоряет его перезарядку. Открывает все 4 ветки.',
    maxLevel: 5,
    baseCost: 12,
    costMult: 1.7,
    parent: null,
    x: 380,
    y: 230,
    effectText: (lvl) =>
      `Лазер: ${Math.round(24 * (1 + lvl * 0.48))}/с · Удар: ${Math.round(34 * (1 + lvl * 0.55))} · КД: ${Math.max(0.85, 1.5 - lvl * 0.12).toFixed(2)}с`,
  },

  // Field branch (top-left)
  {
    id: 'field_radius',
    branch: 'field',
    branchLabel: 'Ветка поля',
    color: '#2dd4bf',
    icon: '⭕',
    shortName: 'Радиус',
    name: 'Радиус захвата',
    desc: 'Заметно расширяет светящееся импульсное кольцо и радиус Ударного импульса.',
    maxLevel: 5,
    baseCost: 18,
    costMult: 1.7,
    parent: 'core_power',
    x: 245,
    y: 160,
    effectText: (lvl) => `Радиус: ${80 + lvl * 20}px → след.: ${80 + (lvl + 1) * 20}px`,
  },
  {
    id: 'field_magnet',
    branch: 'field',
    branchLabel: 'Ветка поля',
    color: '#2dd4bf',
    icon: '🧲',
    shortName: 'Магнит',
    name: 'Магнитное притяжение',
    desc: 'Притягивает искры с огромного расстояния и подтягивает ближайшие кристаллы и мини-осколки в кольцо.',
    maxLevel: 4,
    baseCost: 34,
    costMult: 1.75,
    parent: 'field_radius',
    x: 118,
    y: 108,
    effectText: (lvl) =>
      `Магнит искр: ${145 + lvl * 70}px, тяга кристаллов: ${lvl === 0 ? 'нет' : `сила ${lvl}`}`,
  },
  {
    id: 'field_duration',
    branch: 'field',
    branchLabel: 'Ветка поля',
    color: '#2dd4bf',
    icon: '🛡️',
    shortName: '+5с и Щит',
    name: '+5с забег и +1 Щит',
    desc: 'Увеличивает длительность забега на 5 секунд и добавляет +1 энергощит для агрессивной охоты.',
    maxLevel: 4,
    baseCost: 38,
    costMult: 1.8,
    parent: 'field_radius',
    x: 232,
    y: 62,
    effectText: (lvl) => `Забег: ${25 + lvl * 5}с, Щиты: ${3 + lvl} → след.: ${25 + (lvl + 1) * 5}с, ${3 + lvl + 1} щит.`,
  },

  // Chain branch (top-right)
  {
    id: 'chain_lightning',
    branch: 'chain',
    branchLabel: 'Цепные реакции',
    color: '#818cf8',
    icon: '🌩️',
    shortName: 'Молния',
    name: 'Цепная молния',
    desc: 'Импульсы перекидываются электрическими дугами на соседние кристаллы вокруг поля.',
    maxLevel: 4,
    baseCost: 20,
    costMult: 1.75,
    parent: 'core_power',
    x: 515,
    y: 160,
    effectText: (lvl) =>
      lvl === 0
        ? 'Нет дуг → след.: 1 прыжок (57% урона)'
        : `${lvl} прыжк. (${Math.round((0.45 + lvl * 0.12) * 100)}% урона)`,
  },
  {
    id: 'chain_shatter',
    branch: 'chain',
    branchLabel: 'Цепные реакции',
    color: '#818cf8',
    icon: '💥',
    shortName: 'Детонация',
    name: 'Цепная детонация',
    desc: 'Разрушенные и отброшенные импульсом цели взрываются ударной волной и осколками, подрывая соседей.',
    maxLevel: 4,
    baseCost: 36,
    costMult: 1.75,
    parent: 'chain_lightning',
    x: 642,
    y: 108,
    effectText: (lvl) =>
      lvl === 0
        ? 'Нет взрыва → след.: 3 осколка + взрыв 75px'
        : `${2 + lvl} осколков + цепной взрыв ${60 + lvl * 18}px`,
  },
  {
    id: 'chain_crit',
    branch: 'chain',
    branchLabel: 'Цепные реакции',
    color: '#818cf8',
    icon: '✨',
    shortName: 'Крит',
    name: 'Крит-резонанс',
    desc: 'Даёт шанс нанести мощный резонансный критический импульс и критический Ударный импульс.',
    maxLevel: 4,
    baseCost: 40,
    costMult: 1.8,
    parent: 'chain_lightning',
    x: 528,
    y: 62,
    effectText: (lvl) =>
      lvl === 0
        ? 'Шанс крита: 0% → след.: 15% (×2.4)'
        : `Шанс: ${lvl * 12 + 3}%, множитель: ×${(2.0 + lvl * 0.4).toFixed(1)}`,
  },

  // Automation branch (bottom-left)
  {
    id: 'auto_saws',
    branch: 'auto',
    branchLabel: 'Автоматизация',
    color: '#34d399',
    icon: '⚙️',
    shortName: 'Пилы',
    name: 'Орбитальные пилы',
    desc: 'Вокруг твоего поля вращаются неоновые пилы, рассекающие кристаллы по внешнему контуру.',
    maxLevel: 4,
    baseCost: 22,
    costMult: 1.8,
    parent: 'core_power',
    x: 245,
    y: 300,
    effectText: (lvl) => (lvl === 0 ? '0 пил → след.: 1 орбитальная пила' : `Активно пил: ${lvl}`),
  },
  {
    id: 'auto_drones',
    branch: 'auto',
    branchLabel: 'Автоматизация',
    color: '#34d399',
    icon: '🛸',
    shortName: 'Дроны',
    name: 'Авто-дроны',
    desc: 'Самостоятельные дроны патрулируют арену и сами выжигают кристаллы и турели мини-лазерами.',
    maxLevel: 4,
    baseCost: 46,
    costMult: 1.85,
    parent: 'auto_saws',
    x: 118,
    y: 352,
    effectText: (lvl) => (lvl === 0 ? '0 дронов → след.: 1 авто-дрон' : `Активно дронов: ${lvl}`),
  },
  {
    id: 'auto_singularity',
    branch: 'auto',
    branchLabel: 'Автоматизация',
    color: '#34d399',
    icon: '🌀',
    shortName: 'Воронка',
    name: 'Сингулярность',
    desc: 'Раз в 4 секунды создаёт гравитационную воронку, стягивающую кристаллы в плотный кластер под удар.',
    maxLevel: 3,
    baseCost: 54,
    costMult: 1.9,
    parent: 'auto_saws',
    x: 232,
    y: 398,
    effectText: (lvl) =>
      lvl === 0
        ? 'Отключена → след.: воронка каждые 4с (радиус 175px)'
        : `Радиус воронки: ${140 + lvl * 35}px, урон сжатия ×${lvl}`,
  },

  // Economy branch (bottom-right)
  {
    id: 'econ_value',
    branch: 'econ',
    branchLabel: 'Экономика',
    color: '#fbbf24',
    icon: '💎',
    shortName: '×1.5 ценн.',
    name: '×1.5 ценность кристаллов',
    desc: 'Умножает энергию всех кристаллов, ульев и турелей в 1.5 раза за каждый уровень.',
    maxLevel: 4,
    baseCost: 24,
    costMult: 1.85,
    parent: 'core_power',
    x: 515,
    y: 300,
    effectText: (lvl) =>
      `Множитель: ×${Math.pow(1.5, lvl).toFixed(2)} → след.: ×${Math.pow(1.5, lvl + 1).toFixed(2)}`,
  },
  {
    id: 'econ_elites',
    branch: 'econ',
    branchLabel: 'Экономика',
    color: '#fbbf24',
    icon: '🌟',
    shortName: 'Элиты',
    name: 'Элитные энергоядра',
    desc: 'На арене появляются призматические Элитные энергоядра с огромным запасом искр и зарядом Overdrive.',
    maxLevel: 3,
    baseCost: 48,
    costMult: 1.9,
    parent: 'econ_value',
    x: 642,
    y: 352,
    effectText: (lvl) =>
      lvl === 0 ? 'Не появляются → след.: до 2 элитных ядер на арене' : `Макс. элит на арене: ${lvl + 1}`,
  },
  {
    id: 'econ_rain',
    branch: 'econ',
    branchLabel: 'Экономика',
    color: '#fbbf24',
    icon: '🌠',
    shortName: 'Дождь',
    name: 'Счастливый дождь',
    desc: 'Периодически обрушивает на арену волну бонусных золотых кристаллов и свободных искр.',
    maxLevel: 3,
    baseCost: 52,
    costMult: 1.9,
    parent: 'econ_value',
    x: 528,
    y: 398,
    effectText: (lvl) =>
      lvl === 0
        ? 'Отключён → след.: золотой дождь каждые 8с'
        : `Волна каждые ${Math.max(4.5, 9.5 - lvl * 1.5).toFixed(1)}с (+${4 + lvl * 2} золотых)`,
  },
];

export const SKILL_MAP: Record<SkillId, SkillNodeDef> = SKILL_NODES.reduce(
  (acc, node) => {
    acc[node.id] = node;
    return acc;
  },
  {} as Record<SkillId, SkillNodeDef>
);

export function getSkillCost(node: SkillNodeDef, currentLevel: number): number {
  return Math.round(node.baseCost * Math.pow(node.costMult, currentLevel));
}

export function isSkillUnlocked(node: SkillNodeDef, levels: SkillLevels): boolean {
  if (!node.parent) return true;
  return levels[node.parent] > 0;
}

export interface ComputedStats {
  runDuration: number;
  maxShields: number;
  fieldRadius: number;
  pulseDps: number;
  tickInterval: number;
  slamDamage: number;
  slamCooldown: number;
  sparkMagnetRadius: number;
  crystalPullStrength: number;
  chainJumps: number;
  chainDamageRatio: number;
  shatterShards: number;
  shatterBlastRadius: number;
  critChance: number;
  critMult: number;
  sawCount: number;
  droneCount: number;
  singularityLevel: number;
  valueMult: number;
  eliteLevel: number;
  rainLevel: number;
}

export function computeStats(levels: SkillLevels): ComputedStats {
  const core = levels.core_power;
  return {
    runDuration: 25 + levels.field_duration * 5,
    maxShields: 3 + levels.field_duration,
    fieldRadius: 80 + levels.field_radius * 20,
    pulseDps: 24 * (1 + core * 0.48),
    tickInterval: Math.max(0.08, 0.155 - core * 0.014),
    slamDamage: 34 * (1 + core * 0.55),
    slamCooldown: Math.max(0.85, 1.5 - core * 0.12),
    sparkMagnetRadius: 145 + levels.field_magnet * 70,
    crystalPullStrength: levels.field_magnet * 60,
    chainJumps: levels.chain_lightning,
    chainDamageRatio: 0.45 + levels.chain_lightning * 0.12,
    shatterShards: levels.chain_shatter > 0 ? 2 + levels.chain_shatter : 0,
    shatterBlastRadius: levels.chain_shatter > 0 ? 60 + levels.chain_shatter * 18 : 0,
    critChance: levels.chain_crit > 0 ? 0.03 + levels.chain_crit * 0.12 : 0,
    critMult: 2.0 + levels.chain_crit * 0.4,
    sawCount: levels.auto_saws,
    droneCount: levels.auto_drones,
    singularityLevel: levels.auto_singularity,
    valueMult: Math.pow(1.5, levels.econ_value),
    eliteLevel: levels.econ_elites,
    rainLevel: levels.econ_rain,
  };
}
