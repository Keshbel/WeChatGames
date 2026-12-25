import type { BallElement, SkillNodeDef } from './types';

export const WORLD_WIDTH = 680;
export const WORLD_HEIGHT = 800;
export const WALL_MARGIN = 44;

export const ELEMENT_META: Record<
  BallElement,
  { name: string; short: string; color: string; glow: string; isFusion?: boolean }
> = {
  bio: { name: 'Антитело', short: 'BIO', color: '#4ff7ff', glow: 'rgba(79, 247, 255, 0.72)' },
  fire: { name: 'Соляр-импульс', short: '☀', color: '#ffe45e', glow: 'rgba(255, 228, 94, 0.8)' },
  volt: { name: 'Био-разряд', short: '⚡', color: '#58c4ff', glow: 'rgba(88, 196, 255, 0.85)' },
  acid: { name: 'Лизис-кислота', short: '☣', color: '#3effa8', glow: 'rgba(62, 255, 168, 0.82)' },
  cryo: { name: 'Крио-шип', short: '❄', color: '#b8f4ff', glow: 'rgba(184, 244, 255, 0.85)' },
  plasma: { name: 'ПЛАЗМА (⚡+☣)', short: '⚡☣', color: '#a882ff', glow: 'rgba(168, 130, 255, 0.92)', isFusion: true },
  pyro_swarm: { name: 'СОЛЯР-РОЙ (☀+BIO)', short: '☀×2', color: '#fff082', glow: 'rgba(255, 240, 130, 0.92)', isFusion: true },
  cryo_lance: { name: 'КРИО-КОПЬЁ (❄+⚡)', short: '❄⚡', color: '#73fbff', glow: 'rgba(115, 251, 255, 0.92)', isFusion: true },
};

export const SKILL_TREE: SkillNodeDef[] = [
  { id: 'core_dmg', title: 'Сила антител', desc: '+22% базовый урон всех шаров', icon: '🧬', branch: 'swarm', x: 0, y: 0, maxLevel: 8, baseCost: 12, costMult: 1.55, requires: [] },
  { id: 'volley_size', title: 'Митоз залпа', desc: '+1 шар в каждом выстреле', icon: '◎', branch: 'swarm', x: -1, y: 1, maxLevel: 5, baseCost: 22, costMult: 1.85, requires: ['core_dmg'] },
  { id: 'fire_rate', title: 'Пульс-пулемёт', desc: '+20% скорострельность залпов', icon: '»', branch: 'swarm', x: -2, y: 1, maxLevel: 6, baseCost: 18, costMult: 1.65, requires: ['core_dmg'] },
  { id: 'start_volt', title: 'Ген Разряда ⚡', desc: 'Старт с Электро-шарами (цепные молнии)', icon: '⚡', branch: 'swarm', x: -1, y: 2, maxLevel: 3, baseCost: 40, costMult: 2.0, requires: ['volley_size'] },
  { id: 'start_acid', title: 'Ген Лизиса ☣', desc: 'Кислотные шары взрывают соседей при смерти', icon: '☣', branch: 'swarm', x: -2, y: 2, maxLevel: 3, baseCost: 42, costMult: 2.0, requires: ['fire_rate'] },
  { id: 'auto_fusion', title: 'СУПЕР-СИНТЕЗ', desc: 'Сливает ⚡+☣ в ПЛАЗМУ прямо на старте!', icon: '✦', branch: 'swarm', x: -1.5, y: 3, maxLevel: 1, baseCost: 130, costMult: 1, requires: ['start_volt', 'start_acid'] },
  { id: 'bounces', title: 'Упругий пинбол', desc: '+2 отскока каждому шару внутри орды', icon: '⤮', branch: 'ricochet', x: 0, y: 1, maxLevel: 6, baseCost: 20, costMult: 1.7, requires: ['core_dmg'] },
  { id: 'wall_split', title: 'Рикошет-деление', desc: 'Удар о стену сосуда: шанс родить мини-шар (+18%)', icon: '⑂', branch: 'ricochet', x: 0, y: 2, maxLevel: 4, baseCost: 48, costMult: 1.9, requires: ['bounces'] },
  { id: 'catch_boost', title: 'Возврат и разгон', desc: 'Пойманные шары сразу дают +25% урона след. залпу', icon: '↻', branch: 'ricochet', x: 0, y: 3, maxLevel: 3, baseCost: 75, costMult: 1.9, requires: ['wall_split'] },
  { id: 'fever_gain', title: 'Адреналин', desc: '+30% скорость набора заряда Режима Бога', icon: '🔥', branch: 'fever', x: 1, y: 1, maxLevel: 5, baseCost: 18, costMult: 1.65, requires: ['core_dmg'] },
  { id: 'storm_power', title: 'Цитокиновая ярость', desc: '+2,5 сек длительность дропа и +35% урон', icon: '★', branch: 'fever', x: 1, y: 2, maxLevel: 4, baseCost: 45, costMult: 1.9, requires: ['fever_gain'] },
  { id: 'start_fire', title: 'Соляр-рой на старте', desc: 'Солярные шары + деление во время дропа', icon: '☀', branch: 'fever', x: 1, y: 3, maxLevel: 2, baseCost: 95, costMult: 2.2, requires: ['storm_power'] },
  { id: 'horde_density', title: 'Плотность орды', desc: '+30% больше врагов на экране и +35% ДНК с каждого', icon: '👾', branch: 'horde', x: 2, y: 1, maxLevel: 5, baseCost: 16, costMult: 1.6, requires: ['core_dmg'] },
  { id: 'magnet', title: 'Магнит ДНК', desc: '+55% радиус притяжения и +1 щит ♥', icon: '🧲', branch: 'horde', x: 2, y: 2, maxLevel: 4, baseCost: 34, costMult: 1.75, requires: ['horde_density'] },
  { id: 'gate_charge', title: 'Пробой ворот', desc: 'Стреляемые ворота заряжаются вдвое быстрее', icon: '⛩', branch: 'horde', x: 2, y: 3, maxLevel: 3, baseCost: 65, costMult: 1.9, requires: ['magnet'] },
];

export function getSkillCost(node: SkillNodeDef, currentLevel: number): number {
  return Math.round(node.baseCost * Math.pow(node.costMult, currentLevel));
}
