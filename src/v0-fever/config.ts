import type { GateOption } from './types';

// Logical vessel playfield coordinates (centered on desktop, full width on mobile)
export const WORLD_WIDTH = 440;
export const WORLD_HEIGHT = 780;
export const WALL_MARGIN = 34;

export const TEMP_BASE = 36.6;
export const TEMP_STAGE1 = 37.8;
export const TEMP_OVERDRIVE = 39.5;
export const TEMP_OVERHEAT = 41.2;
export const TEMP_MAX = 42.0;

export const GATE_INTERVAL_SEC = 11.5;

export const GATE_POOL: GateOption[] = [
  {
    id: 'split',
    symbol: '×2',
    label: 'МУЛЬТИ-ПОТОК',
    sublabel: '+1 поток антител',
    color: '#2ef2a4',
    glow: 'rgba(46, 242, 164, 0.48)',
  },
  {
    id: 'chain',
    symbol: '⚡',
    label: 'БИО-РАЗРЯД',
    sublabel: 'цепная дуга по врагам',
    color: '#52d9ff',
    glow: 'rgba(82, 217, 255, 0.48)',
  },
  {
    id: 'lysis',
    symbol: '💥',
    label: 'ЦЕПНОЙ ЛИЗИС',
    sublabel: 'взрыв разрывает соседей',
    color: '#ff6bd6',
    glow: 'rgba(255, 107, 214, 0.48)',
  },
  {
    id: 'pierce',
    symbol: '⟫',
    label: 'ПРОБИТИЕ',
    sublabel: '+2 цели насквозь',
    color: '#7cffcb',
    glow: 'rgba(124, 255, 203, 0.45)',
  },
  {
    id: 'orb',
    symbol: '◎',
    label: 'ФАГОЦИТ',
    sublabel: '+1 орбитальный дрон',
    color: '#4bf0ff',
    glow: 'rgba(75, 240, 255, 0.48)',
  },
  {
    id: 'rapid',
    symbol: '»',
    label: 'АДРЕНАЛИН',
    sublabel: '+35% скорострельность',
    color: '#6eff9e',
    glow: 'rgba(110, 255, 158, 0.45)',
  },
  {
    id: 'fever_surge',
    symbol: '🔥+1.4°',
    label: 'РАЗГОН ЖАРА',
    sublabel: '+45% урон · скачок к дропу',
    color: '#ff9d3b',
    glow: 'rgba(255, 157, 59, 0.62)',
    isHot: true,
  },
  {
    id: 'cryo_cool',
    symbol: '❄️-1.6°',
    label: 'ОХЛАЖДЕНИЕ',
    sublabel: '+2 щит · заморозка волны',
    color: '#7cd8ff',
    glow: 'rgba(124, 216, 255, 0.55)',
    isCool: true,
  },
];
