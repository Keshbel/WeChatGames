import {
  GRID_H,
  GRID_W,
  LAYERS,
  LayerId,
  MAX_DIG_DEPTH,
  ORES,
  OreId,
  SURFACE_ROW,
  Tile,
} from './types';

export function getLayerForRow(row: number): LayerId {
  if (row <= 14) return 'soil';
  if (row <= 30) return 'clay';
  if (row <= 48) return 'basalt';
  if (row <= MAX_DIG_DEPTH) return 'core';
  return 'bedrock';
}

function pickOreForRow(row: number): OreId | null {
  if (row < 1 || row > MAX_DIG_DEPTH) return null;

  // Ore density rises gently with depth so deeper runs feel richer
  const spawnChance = row <= 14 ? 0.24 : row <= 30 ? 0.27 : row <= 48 ? 0.3 : 0.34;
  if (Math.random() > spawnChance) return null;

  const candidates = Object.values(ORES).filter(
    (ore) => row >= ore.minDepth && row <= ore.maxDepth
  );
  if (candidates.length === 0) return null;

  const totalWeight = candidates.reduce((acc, item) => acc + item.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const ore of candidates) {
    roll -= ore.weight;
    if (roll <= 0) return ore.id;
  }
  return candidates[candidates.length - 1].id;
}

export function generateMine(): Tile[][] {
  const grid: Tile[][] = [];

  for (let row = 0; row < GRID_H; row++) {
    const line: Tile[] = [];
    const layer = getLayerForRow(row);
    const layerDef = LAYERS[layer];
    const isBedrock = row > MAX_DIG_DEPTH;

    for (let col = 0; col < GRID_W; col++) {
      if (row === SURFACE_ROW) {
        line.push({
          solid: false,
          layer: 'soil',
          hp: 0,
          maxHp: 1,
          ore: null,
          variant: 0,
          indestructible: false,
          pingAlpha: 0,
        });
        continue;
      }

      // Entry shaft starter indent right below the base pad so player immediately sees where to dig
      const isStarterShaft = row === 1 && (col === 6 || col === 7);

      // Gentle depth scaling within each layer
      const depthSpan = Math.max(1, layerDef.maxDepth - layerDef.minDepth);
      const localProgress = Math.max(0, Math.min(1, (row - layerDef.minDepth) / depthSpan));
      const hp = isBedrock
        ? 999999
        : Math.round(layerDef.baseHp * (0.88 + localProgress * 0.38));

      // Small natural air pockets at deeper levels for cozy cavern feel
      const isPocket =
        !isBedrock &&
        !isStarterShaft &&
        row >= 6 &&
        row <= MAX_DIG_DEPTH - 2 &&
        col >= 2 &&
        col <= GRID_W - 3 &&
        Math.random() < 0.035;

      const ore = isBedrock || isStarterShaft || isPocket ? null : pickOreForRow(row);

      line.push({
        solid: !isStarterShaft && !isPocket,
        layer,
        hp: isStarterShaft || isPocket ? 0 : hp,
        maxHp: hp,
        ore,
        variant: Math.floor(Math.random() * 4),
        indestructible: isBedrock,
        pingAlpha: 0,
      });
    }
    grid.push(line);
  }

  // Guarantee a couple of friendly early copper/coal veins near the top so the first 10 seconds feel great
  const starterCoords: Array<[number, number, OreId]> = [
    [2, 5, 'copper'],
    [2, 8, 'coal'],
    [3, 6, 'copper'],
    [4, 7, 'copper'],
  ];
  for (const [r, c, ore] of starterCoords) {
    if (grid[r]?.[c]?.solid) {
      grid[r][c].ore = ore;
    }
  }

  // Guarantee at least 3 Ancient Relics near the bottom of the Crystal Core
  const relicCols = [3, 7, 10];
  for (let i = 0; i < relicCols.length; i++) {
    const r = MAX_DIG_DEPTH - 2 + (i % 2);
    const c = relicCols[i];
    if (grid[r]?.[c]) {
      grid[r][c].solid = true;
      grid[r][c].ore = 'relic';
    }
  }

  return grid;
}
