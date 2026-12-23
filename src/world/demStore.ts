import type { EnvironmentId } from '../types/environment.ts';

export interface DemMeta {
  width: number;
  height: number;
  worldSpanM: number;
  rawMinM: number;
  rawMaxM: number;
  targetReliefM: number;
  airfieldBaseM: number;
  seaLevelOffset: number;
}

export interface DemGrid {
  envId: EnvironmentId;
  meta: DemMeta;
  heights: Float32Array;
}

const activeDems = new Map<EnvironmentId, DemGrid>();

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / Math.max(e1 - e0, 1e-6)));
  return t * t * (3 - 2 * t);
}

/** Mirrored triangle-wave wrap in [0..1] so distant infinite terrain has zero boundary seams. */
function mirror01(t: number): number {
  const m = ((t % 2) + 2) % 2;
  return m <= 1 ? m : 2 - m;
}

export function setActiveDemGrid(grid: DemGrid | null, envId?: EnvironmentId): void {
  if (!grid && envId) {
    activeDems.delete(envId);
    return;
  }
  if (grid) {
    activeDems.set(grid.envId, grid);
  }
}

export function getActiveDemGrid(envId: EnvironmentId): DemGrid | undefined {
  return activeDems.get(envId);
}

export function sampleDemRawElevation(grid: DemGrid, absX: number, absZ: number): number {
  const { width, height, worldSpanM } = grid.meta;
  const u = mirror01(absX / worldSpanM + 0.5);
  const v = mirror01(absZ / worldSpanM + 0.5);

  const fx = u * (width - 1);
  const fz = v * (height - 1);
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const x1 = Math.min(width - 1, x0 + 1);
  const z1 = Math.min(height - 1, z0 + 1);
  const tx = fx - x0;
  const tz = fz - z0;

  const h00 = grid.heights[z0 * width + x0];
  const h10 = grid.heights[z0 * width + x1];
  const h01 = grid.heights[z1 * width + x0];
  const h11 = grid.heights[z1 * width + x1];

  const top = h00 + (h10 - h00) * tx;
  const bot = h01 + (h11 - h01) * tx;
  return top + (bot - top) * tz;
}

/**
 * Maps real-world DEM elevation into SKY DOMINANCE scene elevation while carving a safe
 * level airfield approach & runway corridor around (0, 0).
 */
export function sampleDemWorldHeight(
  grid: DemGrid,
  absX: number,
  absZ: number
): { height: number; riverMask: number } {
  const raw = sampleDemRawElevation(grid, absX, absZ);
  const { rawMinM, rawMaxM, targetReliefM, airfieldBaseM } = grid.meta;
  const isCoastal = rawMinM <= 0 && (grid.envId === 'pacific_horizon' || grid.envId === 'midnight_city' || grid.envId === 'thunder_skies');

  let baseH: number;
  if (isCoastal) {
    const posScale = targetReliefM / Math.max(rawMaxM, 1);
    if (raw <= 0.5) {
      baseH = Math.max(-28, raw * 0.12 - 2.0);
    } else {
      baseH = raw * posScale + (grid.envId === 'pacific_horizon' ? 2.0 : 4.0);
    }
  } else {
    const norm = (raw - rawMinM) / Math.max(rawMaxM - rawMinM, 1);
    baseH = airfieldBaseM - 6.0 + norm * targetReliefM;
  }

  // Subtle deterministic close-range crag variation for ultra-low flybys (< 100m AGL)
  const microCrag =
    Math.sin(absX * 0.023 + absZ * 0.017) * 2.8 +
    Math.cos(absX * 0.051 - absZ * 0.043) * 1.4;
  baseH += microCrag * (isCoastal && raw <= 1.0 ? 0.0 : 1.0);

  // Smooth runway corridor around world origin (0, 0)
  const airBlendX = smoothstep(145, 620, Math.abs(absX));
  const airBlendZ = smoothstep(980, 1950, Math.abs(absZ));
  const airWeight = 1.0 - (1.0 - airBlendX) * (1.0 - airBlendZ);

  const height = airfieldBaseM + (baseH - airfieldBaseM) * airWeight;

  // Identify low riverbeds / valley bottoms inside inland alpine biomes
  let riverMask = 0;
  if (!isCoastal && grid.envId !== 'desert_storm') {
    const tNorm = (raw - rawMinM) / Math.max(rawMaxM - rawMinM, 1);
    if (tNorm < 0.038 && airWeight > 0.45) {
      riverMask = (1.0 - tNorm / 0.038) * airWeight;
    }
  }

  return { height, riverMask };
}
