import {
  CITADEL_CELLS,
  GRID_SIZE,
  PORTAL_CELLS,
  type FarmStats,
  type GridCell,
  type Piece,
  type PlacementPreview,
  type SynergyTag,
  type TileType,
  type TowerStats,
} from './types';

export const ORTHO_DIRS: readonly { dc: number; dr: number }[] = [
  { dc: 1, dr: 0 },
  { dc: -1, dr: 0 },
  { dc: 0, dr: 1 },
  { dc: 0, dr: -1 },
];

export function createInitialGrid(): GridCell[][] {
  const grid: GridCell[][] = [];
  for (let row = 0; row < GRID_SIZE; row++) {
    const line: GridCell[] = [];
    for (let col = 0; col < GRID_SIZE; col++) {
      line.push({
        col,
        row,
        type: 'empty',
        cooldown: 0,
        wispCooldown: 1.5 + Math.random() * 1.5,
        pulse: 0,
      });
    }
    grid.push(line);
  }
  for (const c of CITADEL_CELLS) {
    grid[c.row][c.col].type = 'citadel';
  }
  for (const p of PORTAL_CELLS) {
    grid[p.row][p.col].type = 'portal';
  }
  return grid;
}

export function inBounds(col: number, row: number): boolean {
  return col >= 0 && col < GRID_SIZE && row >= 0 && row < GRID_SIZE;
}

export function getNeighbors(
  grid: GridCell[][],
  col: number,
  row: number
): GridCell[] {
  const out: GridCell[] = [];
  for (const d of ORTHO_DIRS) {
    const nc = col + d.dc;
    const nr = row + d.dr;
    if (inBounds(nc, nr)) {
      out.push(grid[nr][nc]);
    }
  }
  return out;
}

export function computeTowerStats(
  grid: GridCell[][],
  col: number,
  row: number,
  globalDamageMult: number
): TowerStats {
  let forgeCount = 0;
  let forestCount = 0;
  for (const nb of getNeighbors(grid, col, row)) {
    if (nb.type === 'forge') forgeCount++;
    if (nb.type === 'forest') forestCount++;
  }
  const baseDamage = 14;
  const damage = Math.round(baseDamage * (1 + forgeCount * 0.5) * globalDamageMult);
  const range = 2.35 + forestCount * 0.65;
  const fireRate = 1.15;
  return { damage, range, fireRate, forgeCount, forestCount };
}

export function computeFarmStats(
  grid: GridCell[][],
  col: number,
  row: number
): FarmStats {
  let waterCount = 0;
  for (const nb of getNeighbors(grid, col, row)) {
    if (nb.type === 'water') waterCount++;
  }
  const hasWater = waterCount > 0;
  // Base 6 gold, x2 (=12) if adjacent to water, +2 per extra water
  const gold = hasWater ? 12 + Math.max(0, waterCount - 1) * 2 : 6;
  return { gold, hasWater, waterCount };
}

export function hasAdjacentWater(grid: GridCell[][], col: number, row: number): boolean {
  for (const nb of getNeighbors(grid, col, row)) {
    if (nb.type === 'water') return true;
  }
  return false;
}

export function getTileMoveCost(type: TileType): number {
  switch (type) {
    case 'empty':
    case 'portal':
    case 'citadel':
      return 1.0;
    case 'farm':
    case 'forge':
      return 1.25;
    case 'forest':
      return 1.7;
    case 'water':
      return 2.4;
    case 'tower':
      return 2.6;
    case 'wall':
      return 8.5;
  }
}

export function getTileSpeedFactor(type: TileType): number {
  switch (type) {
    case 'empty':
    case 'portal':
    case 'citadel':
      return 1.0;
    case 'farm':
    case 'forge':
      return 0.92;
    case 'forest':
      return 0.72;
    case 'water':
      return 0.52;
    case 'tower':
      return 0.75;
    case 'wall':
      return 0.24;
  }
}

/**
 * Computes shortest weighted path from (startCol, startRow) to the nearest Citadel cell.
 */
export function computePathToCitadel(
  grid: GridCell[][],
  startCol: number,
  startRow: number
): { col: number; row: number }[] {
  const total = GRID_SIZE * GRID_SIZE;
  const dist = new Float64Array(total).fill(Infinity);
  const prev = new Int32Array(total).fill(-1);
  const visited = new Uint8Array(total);

  const idx = (c: number, r: number) => r * GRID_SIZE + c;
  const startIdx = idx(startCol, startRow);
  dist[startIdx] = 0;

  for (let step = 0; step < total; step++) {
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < total; i++) {
      if (!visited[i] && dist[i] < bestDist) {
        bestDist = dist[i];
        best = i;
      }
    }
    if (best === -1) break;
    visited[best] = 1;

    const bc = best % GRID_SIZE;
    const br = Math.floor(best / GRID_SIZE);

    for (const d of ORTHO_DIRS) {
      const nc = bc + d.dc;
      const nr = br + d.dr;
      if (!inBounds(nc, nr)) continue;
      const ni = idx(nc, nr);
      if (visited[ni]) continue;
      // Small directional bias toward center & bottom to keep paths natural and predictable
      const centerBias = Math.abs(nc - 3.5) * 0.015;
      const cost = getTileMoveCost(grid[nr][nc].type) + centerBias;
      const nd = bestDist + cost;
      if (nd < dist[ni]) {
        dist[ni] = nd;
        prev[ni] = best;
      }
    }
  }

  let bestTarget = -1;
  let bestTargetDist = Infinity;
  for (const c of CITADEL_CELLS) {
    const ti = idx(c.col, c.row);
    if (dist[ti] < bestTargetDist) {
      bestTargetDist = dist[ti];
      bestTarget = ti;
    }
  }

  if (bestTarget === -1) return [];

  const path: { col: number; row: number }[] = [];
  let cur = bestTarget;
  while (cur !== -1) {
    path.push({ col: cur % GRID_SIZE, row: Math.floor(cur / GRID_SIZE) });
    cur = prev[cur];
  }
  path.reverse();
  return path;
}

export function evaluatePlacement(
  grid: GridCell[][],
  piece: Piece,
  anchorCol: number,
  anchorRow: number,
  globalDamageMult: number
): PlacementPreview {
  const placedCells = piece.cells.map((c) => {
    const col = anchorCol + c.dx;
    const row = anchorRow + c.dy;
    const ok = inBounds(col, row) && grid[row][col].type === 'empty';
    return { col, row, type: c.type, valid: ok };
  });

  const valid = placedCells.every((c) => c.valid);
  const tags: SynergyTag[] = [];
  const summary: string[] = [];

  if (!valid) {
    return { valid, anchorCol, anchorRow, cells: placedCells, tags, summary };
  }

  // Create virtual grid to evaluate exact before/after synergies
  const virtualGrid: GridCell[][] = grid.map((row) =>
    row.map((cell) => ({ ...cell }))
  );
  for (const c of placedCells) {
    virtualGrid[c.row][c.col].type = c.type;
  }

  let totalAddedGold = 0;
  let towerBoostCount = 0;
  let rangeBoostCount = 0;
  let wallCount = 0;

  // 1. Check newly placed tiles
  for (const c of placedCells) {
    if (c.type === 'farm') {
      const stats = computeFarmStats(virtualGrid, c.col, c.row);
      totalAddedGold += stats.gold;
      tags.push({
        col: c.col,
        row: c.row,
        text: stats.hasWater ? `+${stats.gold}🪙 ×2!` : `+${stats.gold}🪙`,
        color: stats.hasWater ? '#fde047' : '#fcd34d',
      });
    } else if (c.type === 'tower') {
      const stats = computeTowerStats(virtualGrid, c.col, c.row, globalDamageMult);
      if (stats.forgeCount > 0) {
        towerBoostCount += stats.forgeCount;
        tags.push({
          col: c.col,
          row: c.row,
          text: `+${stats.forgeCount * 50}% ⚔️`,
          color: '#fb923c',
        });
      } else if (stats.forestCount > 0) {
        rangeBoostCount += stats.forestCount;
        tags.push({
          col: c.col,
          row: c.row,
          text: `+${(stats.forestCount * 0.65).toFixed(1)} 🎯`,
          color: '#4ade80',
        });
      }
    } else if (c.type === 'wall') {
      wallCount++;
    }
  }

  // 2. Check existing tiles affected by newly placed tiles
  const visitedExisting = new Set<string>();
  for (const c of placedCells) {
    for (const d of ORTHO_DIRS) {
      const nc = c.col + d.dc;
      const nr = c.row + d.dr;
      if (!inBounds(nc, nr)) continue;
      const key = `${nc},${nr}`;
      if (visitedExisting.has(key)) continue;
      if (placedCells.some((p) => p.col === nc && p.row === nr)) continue;

      const existing = grid[nr][nc];
      if (existing.type === 'farm' && c.type === 'water') {
        visitedExisting.add(key);
        const before = computeFarmStats(grid, nc, nr);
        const after = computeFarmStats(virtualGrid, nc, nr);
        const delta = after.gold - before.gold;
        if (delta > 0) {
          totalAddedGold += delta;
          tags.push({
            col: nc,
            row: nr,
            text: `+${delta}🪙!`,
            color: '#fde047',
          });
        }
      } else if (existing.type === 'tower' && (c.type === 'forge' || c.type === 'forest')) {
        visitedExisting.add(key);
        const before = computeTowerStats(grid, nc, nr, globalDamageMult);
        const after = computeTowerStats(virtualGrid, nc, nr, globalDamageMult);
        if (after.forgeCount > before.forgeCount) {
          const df = after.forgeCount - before.forgeCount;
          towerBoostCount += df;
          tags.push({
            col: nc,
            row: nr,
            text: `+${df * 50}% ⚔️!`,
            color: '#fb923c',
          });
        }
        if (after.forestCount > before.forestCount) {
          const dr = after.forestCount - before.forestCount;
          rangeBoostCount += dr;
          tags.push({
            col: nc,
            row: nr,
            text: `+дальн. 🎯`,
            color: '#4ade80',
          });
        }
      }
    }
  }

  if (totalAddedGold > 0) {
    summary.push(`+${totalAddedGold} золота/волну`);
  }
  if (towerBoostCount > 0) {
    summary.push(`+${towerBoostCount * 50}% урона башен!`);
  }
  if (rangeBoostCount > 0) {
    summary.push(`+дальность башен`);
  }
  if (wallCount > 0) {
    summary.push(`Заслон (меняет маршрут)`);
  }

  return { valid, anchorCol, anchorRow, cells: placedCells, tags, summary };
}
