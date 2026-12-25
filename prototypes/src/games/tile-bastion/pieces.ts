import type { Piece, PieceCell, PlaceableTileType } from './types';

interface PieceTemplate {
  name: string;
  weight: number;
  cells: PieceCell[];
}

const TEMPLATES: PieceTemplate[] = [
  // 2-tile dominoes
  {
    name: 'Речная долина',
    weight: 10,
    cells: [
      { dx: 0, dy: 0, type: 'farm' },
      { dx: 1, dy: 0, type: 'water' },
    ],
  },
  {
    name: 'Кузнечный пост',
    weight: 10,
    cells: [
      { dx: 0, dy: 0, type: 'tower' },
      { dx: 1, dy: 0, type: 'forge' },
    ],
  },
  {
    name: 'Лесной дозор',
    weight: 10,
    cells: [
      { dx: 0, dy: 0, type: 'tower' },
      { dx: 1, dy: 0, type: 'forest' },
    ],
  },
  {
    name: 'Баррикада',
    weight: 8,
    cells: [
      { dx: 0, dy: 0, type: 'wall' },
      { dx: 1, dy: 0, type: 'wall' },
    ],
  },

  // 3-tile triominoes (I and L)
  {
    name: 'Золотой берег',
    weight: 9,
    cells: [
      { dx: 0, dy: 0, type: 'farm' },
      { dx: 1, dy: 0, type: 'water' },
      { dx: 2, dy: 0, type: 'farm' },
    ],
  },
  {
    name: 'Форпост',
    weight: 10,
    cells: [
      { dx: 0, dy: 0, type: 'wall' },
      { dx: 1, dy: 0, type: 'tower' },
      { dx: 1, dy: 1, type: 'forge' },
    ],
  },
  {
    name: 'Заслон',
    weight: 9,
    cells: [
      { dx: 0, dy: 0, type: 'wall' },
      { dx: 1, dy: 0, type: 'wall' },
      { dx: 2, dy: 0, type: 'tower' },
    ],
  },
  {
    name: 'Заповедник',
    weight: 8,
    cells: [
      { dx: 0, dy: 0, type: 'forest' },
      { dx: 1, dy: 0, type: 'water' },
      { dx: 0, dy: 1, type: 'forest' },
    ],
  },
  {
    name: 'Мельница',
    weight: 8,
    cells: [
      { dx: 0, dy: 0, type: 'farm' },
      { dx: 1, dy: 0, type: 'farm' },
      { dx: 0, dy: 1, type: 'forest' },
    ],
  },

  // 4-tile tetrominoes (T, L, O, S)
  {
    name: 'Бастион',
    weight: 8,
    cells: [
      { dx: 0, dy: 0, type: 'wall' },
      { dx: 1, dy: 0, type: 'tower' },
      { dx: 2, dy: 0, type: 'wall' },
      { dx: 1, dy: 1, type: 'forge' },
    ],
  },
  {
    name: 'Речной узел',
    weight: 7,
    cells: [
      { dx: 0, dy: 0, type: 'water' },
      { dx: 1, dy: 0, type: 'farm' },
      { dx: 0, dy: 1, type: 'farm' },
      { dx: 1, dy: 1, type: 'forest' },
    ],
  },
  {
    name: 'Лесная застава',
    weight: 7,
    cells: [
      { dx: 0, dy: 0, type: 'forest' },
      { dx: 1, dy: 0, type: 'tower' },
      { dx: 1, dy: 1, type: 'wall' },
      { dx: 2, dy: 1, type: 'wall' },
    ],
  },
  {
    name: 'Укреп-линия',
    weight: 6,
    cells: [
      { dx: 0, dy: 0, type: 'wall' },
      { dx: 0, dy: 1, type: 'wall' },
      { dx: 1, dy: 1, type: 'forge' },
      { dx: 2, dy: 1, type: 'tower' },
    ],
  },
];

let nextPieceId = 1;

export function normalizeCells(cells: PieceCell[]): PieceCell[] {
  let minX = Infinity;
  let minY = Infinity;
  for (const c of cells) {
    if (c.dx < minX) minX = c.dx;
    if (c.dy < minY) minY = c.dy;
  }
  return cells.map((c) => ({
    dx: c.dx - minX,
    dy: c.dy - minY,
    type: c.type,
  }));
}

export function rotateCellsCW(cells: PieceCell[]): PieceCell[] {
  // 90 deg clockwise: (x, y) -> (-y, x), then normalize to (0, 0)
  const rotated = cells.map((c) => ({
    dx: -c.dy,
    dy: c.dx,
    type: c.type,
  }));
  return normalizeCells(rotated);
}

export function getPieceBounds(cells: PieceCell[]): { w: number; h: number } {
  let maxX = 0;
  let maxY = 0;
  for (const c of cells) {
    if (c.dx > maxX) maxX = c.dx;
    if (c.dy > maxY) maxY = c.dy;
  }
  return { w: maxX + 1, h: maxY + 1 };
}

function pickWeightedTemplate(filter?: (t: PieceTemplate) => boolean): PieceTemplate {
  const pool = filter ? TEMPLATES.filter(filter) : TEMPLATES;
  const list = pool.length > 0 ? pool : TEMPLATES;
  const total = list.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * total;
  for (const item of list) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return list[list.length - 1];
}

function hasTileType(t: PieceTemplate, type: PlaceableTileType): boolean {
  return t.cells.some((c) => c.type === type);
}

export function createRandomPiece(filterType?: PlaceableTileType): Piece {
  const tpl = filterType
    ? pickWeightedTemplate((t) => hasTileType(t, filterType))
    : pickWeightedTemplate();
  let cells = normalizeCells(tpl.cells);
  const rotCount = Math.floor(Math.random() * 4);
  for (let i = 0; i < rotCount; i++) {
    cells = rotateCellsCW(cells);
  }
  return {
    id: nextPieceId++,
    name: tpl.name,
    cells,
    placed: false,
  };
}

export function generateHand(count = 3, wave = 1): Piece[] {
  const hand: Piece[] = [];
  // Guarantee at least 1 offensive tower piece and 1 economy/utility piece so every turn feels strategic
  if (count >= 1) {
    hand.push(createRandomPiece('tower'));
  }
  if (count >= 2) {
    hand.push(createRandomPiece(wave === 1 ? 'farm' : undefined));
  }
  while (hand.length < count) {
    hand.push(createRandomPiece());
  }
  return hand;
}
