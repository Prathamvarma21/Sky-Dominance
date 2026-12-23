import { sampleTerrainFull } from './terrainHeight.ts';
import { setActiveDemGrid, type DemMeta } from './demStore.ts';
import type { EnvironmentId } from '../types/environment.ts';

export interface TerrainDemMessage {
  type: 'setDem';
  envId: EnvironmentId;
  meta: DemMeta;
  heights: Float32Array;
}

export interface TerrainChunkRequest {
  type?: 'chunk';
  chunkKey: string;
  cx: number;
  cz: number;
  chunkSize: number;
  segments: number;
  envId: EnvironmentId;
  amplitude: number;
  frequency: number;
  sunDir: [number, number, number];
}

export interface TerrainChunkResponse {
  chunkKey: string;
  cx: number;
  cz: number;
  segments: number;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  terrainData: Float32Array; // x: sunShadow [0..1], y: ridgeAO [0..1], z: riverMask [0..1]
  indices: Uint32Array;
}

self.onmessage = (e: MessageEvent<TerrainChunkRequest | TerrainDemMessage>) => {
  if ('type' in e.data && e.data.type === 'setDem') {
    setActiveDemGrid({ envId: e.data.envId, meta: e.data.meta, heights: e.data.heights });
    return;
  }
  const { chunkKey, cx, cz, chunkSize, segments, envId, amplitude, frequency, sunDir } = e.data;
  const cols = segments + 1;
  const vertCount = cols * cols;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const terrainData = new Float32Array(vertCount * 3);
  const indices = new Uint32Array(segments * segments * 6);

  const originX = cx * chunkSize;
  const originZ = cz * chunkSize;
  const step = chunkSize / segments;
  const eps = Math.max(4, step * 0.5);

  const sx = sunDir[0];
  const sy = Math.max(0.14, sunDir[1]);
  const sz = sunDir[2];
  const invHorizon = 1.0 / Math.max(0.25, Math.hypot(sx, sz));
  const rayX = sx * invHorizon;
  const rayZ = sz * invHorizon;
  const sunTanSlope = sy * invHorizon;

  let pPtr = 0;
  let uPtr = 0;
  for (let iz = 0; iz <= segments; iz++) {
    const localZ = -chunkSize * 0.5 + iz * step;
    const absZ = originZ + localZ;
    for (let ix = 0; ix <= segments; ix++) {
      const localX = -chunkSize * 0.5 + ix * step;
      const absX = originX + localX;

      const center = sampleTerrainFull(absX, absZ, envId, amplitude, frequency);
      const h = center.height;
      const hL = sampleTerrainFull(absX - eps, absZ, envId, amplitude, frequency).height;
      const hR = sampleTerrainFull(absX + eps, absZ, envId, amplitude, frequency).height;
      const hD = sampleTerrainFull(absX, absZ - eps, envId, amplitude, frequency).height;
      const hU = sampleTerrainFull(absX, absZ + eps, envId, amplitude, frequency).height;

      const nx = hL - hR;
      const ny = 2.0 * eps;
      const nz = hD - hU;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);

      // Analytical 4-tap terrain self-shadow marching along sun vector + macro valley AO
      let maxBlockingSlope = -1.0;
      for (const dist of [120, 320, 680, 1250]) {
        const sampleH = sampleTerrainFull(
          absX + rayX * dist,
          absZ + rayZ * dist,
          envId,
          amplitude,
          frequency
        ).height;
        const slopeToSun = (sampleH - h) / dist;
        if (slopeToSun > maxBlockingSlope) maxBlockingSlope = slopeToSun;
      }
      const shadowDiff = maxBlockingSlope - sunTanSlope;
      const sunShadow = Math.max(0.14, Math.min(1.0, 1.0 - shadowDiff * 3.8));

      // Multi-neighbor valley cavity occlusion
      const avgSurround = 0.25 * (hL + hR + hD + hU);
      const macroSurround =
        0.25 *
        (sampleTerrainFull(absX - 180, absZ, envId, amplitude, frequency).height +
          sampleTerrainFull(absX + 180, absZ, envId, amplitude, frequency).height +
          sampleTerrainFull(absX, absZ - 180, envId, amplitude, frequency).height +
          sampleTerrainFull(absX, absZ + 180, envId, amplitude, frequency).height);
      const valleyDepth = Math.max(0, (macroSurround - h) * 0.004 + (avgSurround - h) * 0.012);
      const ridgeAO = Math.max(0.32, Math.min(1.0, 1.0 - valleyDepth));

      positions[pPtr] = localX;
      positions[pPtr + 1] = h;
      positions[pPtr + 2] = localZ;

      normals[pPtr] = nx * invLen;
      normals[pPtr + 1] = ny * invLen;
      normals[pPtr + 2] = nz * invLen;

      terrainData[pPtr] = sunShadow;
      terrainData[pPtr + 1] = ridgeAO;
      terrainData[pPtr + 2] = center.riverMask;
      pPtr += 3;

      uvs[uPtr] = ix / segments;
      uvs[uPtr + 1] = iz / segments;
      uPtr += 2;
    }
  }

  let idxPtr = 0;
  for (let iz = 0; iz < segments; iz++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[idxPtr++] = a;
      indices[idxPtr++] = c;
      indices[idxPtr++] = b;
      indices[idxPtr++] = b;
      indices[idxPtr++] = c;
      indices[idxPtr++] = d;
    }
  }

  const msg: TerrainChunkResponse = {
    chunkKey,
    cx,
    cz,
    segments,
    positions,
    normals,
    uvs,
    terrainData,
    indices,
  };

  (self as unknown as Worker).postMessage(msg, [
    positions.buffer,
    normals.buffer,
    uvs.buffer,
    terrainData.buffer,
    indices.buffer,
  ]);
};
