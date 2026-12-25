export type UpgradeId =
  | 'second_chain'
  | 'fire_stone'
  | 'heavy_hammer'
  | 'jet_dash'
  | 'long_chain'
  | 'prism_parry';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  icon: string;
  maxLevel: number;
  desc: (nextLevel: number) => string;
}

export interface BossTierConfig {
  tier: number;
  name: string;
  subtitle: string;
  coreHp: number;
  plateHp: number;
  turbineHp: number;
  hullColor: number;
  brassColor: number;
  coreColor: number;
  cannonCooldown: number;
  cannonSalvo: number;
  droneCooldown: number;
  moveSpeed: number;
  scale: number;
}

export interface SaveData {
  bestTier: number;
  bossesDefeated: number;
}

export interface ForgeState {
  levels: Record<UpgradeId, number>;
}

export const SAVE_KEY = 'sky_leviathan_3d_v1';

export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    id: 'second_chain',
    name: 'Вторая цепь',
    icon: '⛓️',
    maxLevel: 1,
    desc: () => 'Добавляет второй боевой молот на отдельной физической цепи для двойного хлыста.',
  },
  {
    id: 'fire_stone',
    name: 'Огненный камень',
    icon: '🔥',
    maxLevel: 3,
    desc: (lvl) =>
      `Раскалённые удары создают огненный взрыв радиусом ${(2.8 + lvl * 0.7).toFixed(1)}м, обжигая соседние плиты и дронов.`,
  },
  {
    id: 'heavy_hammer',
    name: 'Молот-дробитель',
    icon: '⚒️',
    maxLevel: 3,
    desc: (lvl) =>
      `Увеличивает массу, размер и пробитие молота: +${lvl * 32}% к урону по броне и ядру.`,
  },
  {
    id: 'jet_dash',
    name: 'Реактивный рывок',
    icon: '🚀',
    maxLevel: 3,
    desc: (lvl) =>
      `Мощнее рывок-хлыст, быстрее полёт гиролёта и перезарядка рывка короче на ${lvl * 20}%.`,
  },
  {
    id: 'long_chain',
    name: 'Длинная цепь',
    icon: '🪝',
    maxLevel: 3,
    desc: (lvl) =>
      `Удлиняет цепь на +${lvl * 18}% для широкого замаха и более высокой скорости удара.`,
  },
  {
    id: 'prism_parry',
    name: 'Призма-отбойник',
    icon: '💠',
    maxLevel: 3,
    desc: (lvl) =>
      `Расширяет окно парирования снарядов и усиливает урон отбитых залпов на +${lvl * 45}%.`,
  },
];

export function getBossConfig(tier: number): BossTierConfig {
  if (tier === 1) {
    return {
      tier: 1,
      name: 'Броненосец «Гром»',
      subtitle: 'Патрульный воздушный броненосец',
      coreHp: 460,
      plateHp: 115,
      turbineHp: 145,
      hullColor: 0x3b2f34,
      brassColor: 0xc98f46,
      coreColor: 0x2dd4bf,
      cannonCooldown: 2.85,
      cannonSalvo: 1,
      droneCooldown: 8.5,
      moveSpeed: 2.35,
      scale: 1.0,
    };
  }
  if (tier === 2) {
    return {
      tier: 2,
      name: 'Дредноут «Вулкан»',
      subtitle: 'Осадный крейсер каньона',
      coreHp: 680,
      plateHp: 160,
      turbineHp: 195,
      hullColor: 0x422424,
      brassColor: 0xd97736,
      coreColor: 0xf97316,
      cannonCooldown: 2.35,
      cannonSalvo: 2,
      droneCooldown: 6.8,
      moveSpeed: 2.75,
      scale: 1.07,
    };
  }
  if (tier === 3) {
    return {
      tier: 3,
      name: 'Колосс «Солярис»',
      subtitle: 'Флагман Небесной Кузницы',
      coreHp: 940,
      plateHp: 215,
      turbineHp: 255,
      hullColor: 0x2a243d,
      brassColor: 0xeab308,
      coreColor: 0xfef08a,
      cannonCooldown: 2.05,
      cannonSalvo: 2,
      droneCooldown: 5.8,
      moveSpeed: 3.1,
      scale: 1.13,
    };
  }

  const extra = tier - 3;
  return {
    tier,
    name: `Колосс «Солярис» MK-${tier}`,
    subtitle: 'Бесконечная охота · Титан каньона',
    coreHp: Math.round(940 + extra * 290),
    plateHp: Math.round(215 + extra * 58),
    turbineHp: Math.round(255 + extra * 68),
    hullColor: 0x281e36,
    brassColor: 0xf59e0b,
    coreColor: 0x38bdf8,
    cannonCooldown: Math.max(1.35, 2.05 - extra * 0.14),
    cannonSalvo: Math.min(3, 2 + Math.floor(extra / 2)),
    droneCooldown: Math.max(3.8, 5.8 - extra * 0.35),
    moveSpeed: Math.min(4.2, 3.1 + extra * 0.2),
    scale: Math.min(1.22, 1.13 + extra * 0.025),
  };
}

export function romanTier(tier: number): string {
  const map = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  return map[tier - 1] ?? `${tier}`;
}
