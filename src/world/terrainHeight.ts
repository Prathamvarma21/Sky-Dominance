import type { EnvironmentId } from '../types/environment.ts';
import { getActiveDemGrid, sampleDemWorldHeight } from './demStore.ts';

function hash2(ix: number, iz: number): number {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = ((n ^ (n >> 13)) * 1274126177) | 0;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function noise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function ridgedFbm(x: number, z: number, octaves: number): number {
  let sum = 0;
  let amp = 0.56;
  let freq = 1;
  let weight = 1;
  for (let i = 0; i < octaves; i++) {
    // Subtle coordinate warp adds realistic curved alpine spines
    const wx = x * freq + (i > 0 ? Math.sin(z * freq * 0.7) * 0.25 : 0);
    const wz = z * freq + (i > 0 ? Math.cos(x * freq * 0.7) * 0.25 : 0);
    let n = noise2(wx, wz);
    n = 1.0 - Math.abs(n * 2.0 - 1.0);
    n = n * n * weight;
    weight = Math.max(0.18, Math.min(1.0, n * 1.75));
    sum += n * amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum;
}

function fbm(x: number, z: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x * freq, z * freq) * amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / Math.max(e1 - e0, 1e-6)));
  return t * t * (3 - 2 * t);
}

export interface TerrainSample {
  height: number;
  riverMask: number; // 0..1 flowing glacial / canyon river mask
}

export function sampleTerrainFull(
  absX: number,
  absZ: number,
  envId: EnvironmentId,
  amplitude: number,
  frequency: number
): TerrainSample {
  const activeDem = getActiveDemGrid(envId);
  if (activeDem) {
    return sampleDemWorldHeight(activeDem, absX, absZ);
  }

  const nx = absX * frequency;
  const nz = absZ * frequency;

  let h = 0;
  let riverMask = 0;
  let airfieldElevation = 48;

  if (envId === 'himalayan_skies' || envId === 'thunder_skies') {
    airfieldElevation = envId === 'himalayan_skies' ? 48 : 44;
    // Domain-warped jagged Himalayan massifs
    const warpX = (fbm(nx * 0.35 + 3.1, nz * 0.35 - 1.7, 3) - 0.5) * 1.4;
    const warpZ = (fbm(nx * 0.35 - 4.2, nz * 0.35 + 5.8, 3) - 0.5) * 1.4;
    const ridges = ridgedFbm(nx + warpX, nz + warpZ, 6);
    const spurs = ridgedFbm(nx * 2.2 - warpZ * 0.5, nz * 2.2 + warpX * 0.5, 4);
    const baseHills = fbm(nx * 0.42, nz * 0.42, 3);

    // Wide glacial valley corridor with a winding river beside the airfield
    const valleyCenter = Math.sin(absZ * 0.00024) * 1550 + Math.cos(absZ * 0.00062) * 320;
    const valleyDist = Math.abs(absX - valleyCenter);
    const valleyMask = smoothstep(280, 2350, valleyDist);

    // River channel offset slightly east of runway (-480m from valley center when near airfield)
    const riverCenter = valleyCenter + 380;
    const riverDist = Math.abs(absX - riverCenter);
    if (absZ < -1200 || absZ > 1200 || absX > 260) {
      riverMask = 1.0 - smoothstep(32, 96, riverDist);
    }

    const peakBoost = Math.pow(Math.max(0, ridges), 1.25);
    h =
      (peakBoost * 0.88 + spurs * 0.24 + baseHills * 0.16) * amplitude * valleyMask +
      (baseHills - 0.25) * 48 -
      riverMask * 14;
  } else if (envId === 'desert_storm') {
    airfieldElevation = 32;
    const warp = (fbm(nx * 0.45, nz * 0.45, 3) - 0.5) * 0.9;
    const mesaRaw = fbm(nx * 0.85 + warp, nz * 0.85 - warp, 5);
    // Sharp sandstone cliff strata terraces
    const steps = 6.0;
    const stepBase = Math.floor(mesaRaw * steps) / steps;
    const stepFrac = (mesaRaw * steps) % 1;
    const terraced = stepBase + smoothstep(0.65, 0.96, stepFrac) / steps;

    const canyonPath = Math.sin(absZ * 0.00042) * 1100 + Math.sin(absZ * 0.00095) * 280;
    const canyonDist = Math.abs(absX - canyonPath);
    const canyonMask = smoothstep(190, 960, canyonDist);
    const dunes = Math.sin(absX * 0.014 + fbm(nx * 2.2, nz * 2.2, 2) * 4.5) * 14 * (1.0 - canyonMask * 0.7);
    h = terraced * amplitude * canyonMask + dunes + 22;
  } else if (envId === 'pacific_horizon') {
    airfieldElevation = 14;
    const islandNoise = fbm(nx * 0.68 + 11.4, nz * 0.68 - 7.1, 4);
    const peaks = ridgedFbm(nx * 1.5, nz * 1.5, 5);
    const islandMask = smoothstep(0.50, 0.78, islandNoise);
    h = -45 + islandMask * (52 + Math.pow(peaks, 1.15) * amplitude * 0.92);
    const homeDist = Math.hypot(absX, absZ);
    const homeIsland = 1.0 - smoothstep(950, 2700, homeDist);
    h = Math.max(h, -15 + homeIsland * 36);
  } else if (envId === 'midnight_city') {
    airfieldElevation = 12;
    const harbor = Math.sin(absX * 0.00040 + absZ * 0.00018);
    const cityBasin = smoothstep(-0.32, 0.14, harbor);
    const outerHills = smoothstep(4200, 7800, Math.hypot(absX, absZ));
    const hillH = ridgedFbm(nx * 0.85, nz * 0.85, 4) * amplitude;
    h = -14 + cityBasin * 26 + outerHills * hillH;
  } else {
    // emerald_valley
    airfieldElevation = 34;
    const warp = (fbm(nx * 0.4, nz * 0.4, 3) - 0.5) * 1.1;
    const ridges = ridgedFbm(nx * 0.9 + warp, nz * 0.9 - warp, 5);
    const riverCenter = Math.sin(absZ * 0.00035) * 1200;
    const riverDist = Math.abs(absX - riverCenter);
    const riverCarve = smoothstep(140, 1550, riverDist);
    riverMask = 1.0 - smoothstep(45, 120, riverDist);
    h = 10 + Math.pow(ridges, 1.15) * amplitude * riverCarve + fbm(nx * 2.0, nz * 2.0, 2) * 32 - riverMask * 10;
  }

  // Smoothly blend airfield valley strip around (0, 0) without harsh square step
  const dxAir = Math.abs(absX);
  const dzAir = Math.abs(absZ);
  const rxMask = 1.0 - smoothstep(95, 480, dxAir);
  const rzMask = 1.0 - smoothstep(920, 1650, dzAir);
  const plateauBlend = rxMask * rzMask;
  if (plateauBlend > 0.001) {
    h = h + (airfieldElevation - h) * plateauBlend;
    riverMask *= 1.0 - plateauBlend;
  }

  return { height: h, riverMask };
}

export function sampleTerrainHeight(
  absX: number,
  absZ: number,
  envId: EnvironmentId,
  amplitude: number,
  frequency: number
): number {
  return sampleTerrainFull(absX, absZ, envId, amplitude, frequency).height;
}
