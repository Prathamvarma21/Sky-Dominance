import * as THREE from 'three';
import terrainVert from '../shaders/terrain.vert.glsl?raw';
import terrainFrag from '../shaders/terrain.frag.glsl?raw';
import type { AssetManager } from '../core/AssetManager.ts';
import type { EnvironmentId, EnvironmentSpec, WeatherStateParams } from '../types/environment.ts';
import type { GraphicsQualityPreset, GraphicsSettings } from '../types/settings.ts';
import type { TerrainChunkRequest, TerrainChunkResponse, TerrainDemMessage } from './TerrainWorker.ts';
import { setActiveDemGrid, type DemMeta } from './demStore.ts';
import { sampleTerrainHeight } from './terrainHeight.ts';

interface StreamedChunk {
  cx: number;
  cz: number;
  segments: number;
  mesh: THREE.Mesh;
}

export class TerrainStreamingSystem {
  public readonly group = new THREE.Group();
  public readonly worldOriginOffset = new THREE.Vector3(0, 0, 0);

  private worker: Worker;
  private chunks = new Map<string, StreamedChunk>();
  private inFlight = new Set<string>();
  private pendingBuildQueue: TerrainChunkResponse[] = [];
  private envSpec: EnvironmentSpec;
  private terrainMaterial: THREE.ShaderMaterial;
  private chunkSize = 1400;
  private viewRingRadius = 4;
  private preset: GraphicsQualityPreset = 'HIGH';
  private currentTier: '1k' | '2k' = '1k';
  private pendingTexturesLoaded = false;
  private packedNrmaCache = new Map<string, THREE.DataTexture>();
  private demCache = new Map<
    EnvironmentId,
    { meta: DemMeta; heights: Float32Array; orthoTex: THREE.Texture | null }
  >();
  private activeDemEnvId: EnvironmentId | null = null;
  private demGeneration = 0;
  private demReadyPromise: Promise<void> = Promise.resolve();
  private onDemLoaded?: () => void;
  private lastGridCx = Number.NaN;
  private lastGridCz = Number.NaN;

  constructor(
    scene: THREE.Scene,
    envSpec: EnvironmentSpec,
    private assets: AssetManager,
    graphics: GraphicsSettings
  ) {
    this.envSpec = envSpec;
    this.preset = graphics.preset;
    this.currentTier = graphics.textureTier;
    this.viewRingRadius =
      graphics.preset === 'LOW' ? 2 : graphics.preset === 'MEDIUM' ? 3 : 4;

    const fallbackTex = this.createSolidDataTexture(128, 128, 128, 255);
    const fallbackNrma = this.createSolidDataTexture(128, 128, 210, 255);
    const fallbackNormal = this.createSolidDataTexture(128, 128, 255, 255);

    this.terrainMaterial = new THREE.ShaderMaterial({
      vertexShader: terrainVert,
      fragmentShader: terrainFrag,
      uniforms: {
        uRockAlbedo: { value: fallbackTex },
        uRockNRMA: { value: fallbackNrma },
        uSnowAlbedo: { value: fallbackTex },
        uSnowNRMA: { value: fallbackNrma },
        uGrassAlbedo: { value: fallbackTex },
        uGrassNRMA: { value: fallbackNrma },
        uForestAlbedo: { value: fallbackTex },
        uSandAlbedo: { value: fallbackTex },
        uSandNRMA: { value: fallbackNrma },
        uMacroOrtho: { value: fallbackTex },
        uHasMacroOrtho: { value: 0.0 },
        uMacroSpan: { value: 15400.0 },
        uFacadeAlbedo: { value: fallbackTex },
        uWaveNormal: { value: fallbackNormal },
        uTime: { value: 0 },
        uSunDirection: { value: new THREE.Vector3(0.5, 0.6, -0.5).normalize() },
        uSunColor: { value: new THREE.Vector3(1, 0.92, 0.8) },
        uAmbientColor: { value: new THREE.Vector3(0.55, 0.68, 0.85) },
        uFogColor: { value: new THREE.Vector3(0.6, 0.72, 0.84) },
        uFogDensity: { value: 0.00011 },
        uSnowline: { value: envSpec.snowlineAltitude },
        uWaterLevel: { value: envSpec.waterLevel },
        uTextureScale: { value: 0.011 },
        uCloudCoverage: { value: 0.4 },
        uCloudOffset: { value: new THREE.Vector2(0, 0) },
        uIsDesert: { value: envSpec.id === 'desert_storm' ? 1.0 : 0.0 },
        uIsCity: { value: envSpec.id === 'midnight_city' ? 1.0 : 0.0 },
        uRainWetness: { value: 0.0 },
        uWorldOriginOffset: { value: this.worldOriginOffset },
        uCameraPos: { value: new THREE.Vector3() },
      },
    });

    this.worker = new Worker(new URL('./TerrainWorker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (ev: MessageEvent<TerrainChunkResponse>) => {
      this.onChunkBuilt(ev.data);
    };

    scene.add(this.group);
    void this.loadTerrainTextures(graphics.textureTier);
  }

  private createSolidDataTexture(r: number, g: number, b: number, a: number): THREE.DataTexture {
    const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
    tex.needsUpdate = true;
    return tex;
  }

  private packCanvas: HTMLCanvasElement | null = null;
  private packCtx: CanvasRenderingContext2D | null = null;

  private packNRMA(
    key: string,
    normalTex: THREE.Texture | null,
    roughTex: THREE.Texture | null,
    aoTex: THREE.Texture | null,
    packSize: number
  ): THREE.DataTexture | null {
    const cached = this.packedNrmaCache.get(key);
    if (cached) return cached;
    if (!normalTex?.image) return null;

    if (!this.packCanvas) {
      this.packCanvas = document.createElement('canvas');
      this.packCtx = this.packCanvas.getContext('2d', { willReadFrequently: true });
    }
    const canvas = this.packCanvas;
    const ctx = this.packCtx;
    if (!ctx) return null;
    if (canvas.width !== packSize || canvas.height !== packSize) {
      canvas.width = packSize;
      canvas.height = packSize;
    }

    const extract = (tex: THREE.Texture | null): Uint8ClampedArray | null => {
      if (!tex?.image) return null;
      ctx.clearRect(0, 0, packSize, packSize);
      ctx.drawImage(tex.image as CanvasImageSource, 0, 0, packSize, packSize);
      return ctx.getImageData(0, 0, packSize, packSize).data;
    };

    const nData = extract(normalTex);
    if (!nData) return null;
    const rData = extract(roughTex);
    const aData = extract(aoTex);

    const len = packSize * packSize;
    const packed = new Uint8Array(len * 4);
    for (let i = 0; i < len; i++) {
      const i4 = i * 4;
      packed[i4] = nData[i4];
      packed[i4 + 1] = nData[i4 + 1];
      packed[i4 + 2] = rData ? rData[i4] : 210;
      packed[i4 + 3] = aData ? aData[i4] : 255;
    }

    const nrma = new THREE.DataTexture(packed, packSize, packSize, THREE.RGBAFormat);
    nrma.wrapS = THREE.RepeatWrapping;
    nrma.wrapT = THREE.RepeatWrapping;
    nrma.colorSpace = THREE.NoColorSpace;
    nrma.generateMipmaps = true;
    nrma.minFilter = THREE.LinearMipmapLinearFilter;
    nrma.magFilter = THREE.LinearFilter;
    nrma.anisotropy = this.assets.maxAnisotropy;
    nrma.needsUpdate = true;

    this.packedNrmaCache.set(key, nrma);
    return nrma;
  }

  private yieldToMain(): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, 0));
  }

  private async loadOptional(url: string, srgb: boolean): Promise<THREE.Texture | null> {
    return this.assets.loadTexture(url, { repeat: true, srgb }).catch(() => null);
  }

  async loadTerrainTextures(tier: '1k' | '2k'): Promise<void> {
    if (this.pendingTexturesLoaded && this.currentTier === tier) return;
    this.currentTier = tier;
    const packSize = tier === '2k' ? 512 : 256;

    const [
      rockA, rockN, rockR, rockAo,
      snowA, snowN, snowR, snowAo,
      grassA, grassN, grassR, grassAo,
      forestA,
      sandA, sandN, sandR, sandAo,
      facadeA, waveN,
    ] = await Promise.all([
      this.loadOptional(`./assets/textures/pbr/rock/${tier}/albedo.jpg`, true),
      this.loadOptional(`./assets/textures/pbr/rock/${tier}/normal.png`, false),
      this.loadOptional(`./assets/textures/pbr/rock/${tier}/roughness.png`, false),
      this.loadOptional(`./assets/textures/pbr/rock/${tier}/ao.png`, false),
      this.loadOptional(`./assets/textures/pbr/snow/${tier}/albedo.jpg`, true),
      this.loadOptional(`./assets/textures/pbr/snow/${tier}/normal.png`, false),
      this.loadOptional(`./assets/textures/pbr/snow/${tier}/roughness.png`, false),
      this.loadOptional(`./assets/textures/pbr/snow/${tier}/ao.png`, false),
      this.loadOptional(`./assets/textures/pbr/grass/${tier}/albedo.jpg`, true),
      this.loadOptional(`./assets/textures/pbr/grass/${tier}/normal.png`, false),
      this.loadOptional(`./assets/textures/pbr/grass/${tier}/roughness.png`, false),
      this.loadOptional(`./assets/textures/pbr/grass/${tier}/ao.png`, false),
      this.loadOptional(`./assets/textures/pbr/forest_floor/${tier}/albedo.jpg`, true),
      this.loadOptional(`./assets/textures/pbr/desert_sand/${tier}/albedo.jpg`, true),
      this.loadOptional(`./assets/textures/pbr/desert_sand/${tier}/normal.png`, false),
      this.loadOptional(`./assets/textures/pbr/desert_sand/${tier}/roughness.png`, false),
      this.loadOptional(`./assets/textures/pbr/desert_sand/${tier}/ao.png`, false),
      this.loadOptional(`./assets/textures/pbr/building_facade/${tier}/albedo.jpg`, true),
      this.loadOptional(`./assets/textures/pbr/ocean_wave/${tier}/normal.png`, false),
    ]);

    const u = this.terrainMaterial.uniforms;
    if (rockA) u.uRockAlbedo.value = rockA;
    if (snowA) u.uSnowAlbedo.value = snowA;
    if (grassA) u.uGrassAlbedo.value = grassA;
    if (forestA) u.uForestAlbedo.value = forestA;
    if (sandA) u.uSandAlbedo.value = sandA;
    if (facadeA) u.uFacadeAlbedo.value = facadeA;
    if (waveN) u.uWaveNormal.value = waveN;

    const rockNrma = this.packNRMA(`rock_${tier}`, rockN, rockR, rockAo, packSize);
    if (rockNrma) u.uRockNRMA.value = rockNrma;
    await this.yieldToMain();
    const snowNrma = this.packNRMA(`snow_${tier}`, snowN, snowR, snowAo, packSize);
    if (snowNrma) u.uSnowNRMA.value = snowNrma;
    await this.yieldToMain();
    const grassNrma = this.packNRMA(`grass_${tier}`, grassN, grassR, grassAo, packSize);
    if (grassNrma) u.uGrassNRMA.value = grassNrma;
    await this.yieldToMain();
    const sandNrma = this.packNRMA(`sand_${tier}`, sandN, sandR, sandAo, packSize);
    if (sandNrma) u.uSandNRMA.value = sandNrma;

    this.pendingTexturesLoaded = true;
  }

  setEnvironment(envSpec: EnvironmentSpec, onDemLoaded?: () => void): void {
    if (
      this.envSpec.id === envSpec.id &&
      this.activeDemEnvId === envSpec.id &&
      this.worldOriginOffset.lengthSq() === 0
    ) {
      this.onDemLoaded = onDemLoaded;
      this.demReadyPromise = Promise.resolve();
      return;
    }

    this.envSpec = envSpec;
    this.onDemLoaded = onDemLoaded;
    this.worldOriginOffset.set(0, 0, 0);
    this.lastGridCx = Number.NaN;
    this.lastGridCz = Number.NaN;
    this.clearAllChunks();
    const u = this.terrainMaterial.uniforms;
    u.uSnowline.value = envSpec.snowlineAltitude;
    u.uWaterLevel.value = envSpec.waterLevel;
    u.uIsDesert.value = envSpec.id === 'desert_storm' ? 1.0 : 0.0;
    u.uIsCity.value = envSpec.id === 'midnight_city' ? 1.0 : 0.0;
    u.uHasMacroOrtho.value = 0.0;
    this.demReadyPromise = this.loadRealWorldTerrain(envSpec);
  }

  async whenDemReady(timeoutMs = 1500): Promise<void> {
    await Promise.race([
      this.demReadyPromise,
      new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
    ]);
  }

  private async decodeRg16Png(url: string, meta: DemMeta): Promise<Float32Array> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
    const canvas = document.createElement('canvas');
    canvas.width = meta.width;
    canvas.height = meta.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0, meta.width, meta.height);
    bmp.close();
    const pixels = ctx.getImageData(0, 0, meta.width, meta.height).data;
    const count = meta.width * meta.height;
    const heights = new Float32Array(count);
    const span = Math.max(meta.rawMaxM - meta.rawMinM, 1);
    for (let i = 0; i < count; i++) {
      const r = pixels[i * 4];
      const g = pixels[i * 4 + 1];
      const q = (r << 8) | g;
      heights[i] = meta.rawMinM + (q / 65535) * span;
    }
    return heights;
  }

  private async loadRealWorldTerrain(envSpec: EnvironmentSpec): Promise<void> {
    const gen = ++this.demGeneration;
    const id = envSpec.id;
    try {
      let cached = this.demCache.get(id);
      if (!cached) {
        const [metaRes, orthoTex] = await Promise.all([
          fetch(`./assets/terrain/${id}_meta.json`).then((r) => {
            if (!r.ok) throw new Error(`Missing DEM metadata for ${id}`);
            return r.json() as Promise<DemMeta>;
          }),
          this.assets
            .loadTexture(`./assets/terrain/${id}_ortho.jpg`, {
              repeat: true,
              srgb: true,
              flipY: false,
              anisotropy: 8,
            })
            .catch(() => null),
        ]);
        if (gen !== this.demGeneration) return;

        if (orthoTex) {
          orthoTex.wrapS = THREE.MirroredRepeatWrapping;
          orthoTex.wrapT = THREE.MirroredRepeatWrapping;
          orthoTex.needsUpdate = true;
        }

        const heights = await this.decodeRg16Png(`./assets/terrain/${id}_dem.png`, metaRes);
        if (gen !== this.demGeneration) return;
        cached = { meta: metaRes, heights, orthoTex };
        this.demCache.set(id, cached);
      }

      if (cached.orthoTex) {
        this.terrainMaterial.uniforms.uMacroOrtho.value = cached.orthoTex;
        this.terrainMaterial.uniforms.uMacroSpan.value = cached.meta.worldSpanM;
        this.terrainMaterial.uniforms.uHasMacroOrtho.value = 1.0;
      }

      this.activeDemEnvId = id;
      setActiveDemGrid({ envId: id, meta: cached.meta, heights: cached.heights });
      const workerHeights = cached.heights.slice();
      const demMsg: TerrainDemMessage = {
        type: 'setDem',
        envId: id,
        meta: cached.meta,
        heights: workerHeights,
      };
      this.worker.postMessage(demMsg, [workerHeights.buffer]);
      this.lastGridCx = Number.NaN;
      this.lastGridCz = Number.NaN;
      this.clearAllChunks();
      this.onDemLoaded?.();
    } catch (err) {
      console.warn(`[TERRAIN] Falling back to procedural terrain for ${id}:`, err);
    }
  }

  applyGraphicsSettings(graphics: GraphicsSettings): void {
    this.preset = graphics.preset;
    this.viewRingRadius =
      graphics.preset === 'LOW' ? 2 : graphics.preset === 'MEDIUM' ? 3 : 4;
    this.lastGridCx = Number.NaN;
    void this.loadTerrainTextures(graphics.textureTier);
  }

  checkAndApplyFloatingOrigin(
    aircraftPos: THREE.Vector3,
    onWorldShift: (dx: number, dz: number) => void
  ): void {
    const threshold = 6000;
    if (Math.abs(aircraftPos.x) < threshold && Math.abs(aircraftPos.z) < threshold) {
      return;
    }
    const shiftX = Math.round(aircraftPos.x / this.chunkSize) * this.chunkSize;
    const shiftZ = Math.round(aircraftPos.z / this.chunkSize) * this.chunkSize;
    if (shiftX === 0 && shiftZ === 0) return;

    this.worldOriginOffset.x += shiftX;
    this.worldOriginOffset.z += shiftZ;
    for (const chunk of this.chunks.values()) {
      chunk.mesh.position.x -= shiftX;
      chunk.mesh.position.z -= shiftZ;
    }
    onWorldShift(shiftX, shiftZ);
  }

  getHeightAtScenePosition(sceneX: number, sceneZ: number): number {
    const absX = sceneX + this.worldOriginOffset.x;
    const absZ = sceneZ + this.worldOriginOffset.z;
    return sampleTerrainHeight(
      absX,
      absZ,
      this.envSpec.id,
      this.envSpec.terrainAmplitude,
      this.envSpec.terrainFrequency
    );
  }

  private getSegmentLOD(distChunks: number): number {
    if (this.preset === 'ULTRA') {
      return distChunks <= 1.5 ? 64 : distChunks <= 2.9 ? 32 : 14;
    }
    if (this.preset === 'HIGH') {
      return distChunks <= 1.5 ? 56 : distChunks <= 2.9 ? 28 : 12;
    }
    if (this.preset === 'MEDIUM') {
      return distChunks <= 1.5 ? 44 : distChunks <= 2.9 ? 22 : 10;
    }
    return distChunks <= 1.5 ? 32 : distChunks <= 2.9 ? 16 : 8;
  }

  update(
    elapsedTime: number,
    cameraPos: THREE.Vector3,
    aircraftPos: THREE.Vector3,
    sunDirection: THREE.Vector3,
    weather: WeatherStateParams
  ): void {
    const u = this.terrainMaterial.uniforms;
    u.uTime.value = elapsedTime;
    u.uSunDirection.value.copy(sunDirection);
    u.uSunColor.value.set(...weather.sunColor);
    const amb = new THREE.Color(this.envSpec.palette.ambientColor);
    u.uAmbientColor.value.set(amb.r, amb.g, amb.b).multiplyScalar(weather.ambientIntensity);
    u.uFogColor.value.set(...weather.fogColor);
    u.uFogDensity.value = weather.fogDensity;
    u.uCloudCoverage.value = weather.cloudCoverage;
    u.uCloudOffset.value.set(elapsedTime * weather.windSpeed * 0.45, elapsedTime * weather.windSpeed * 0.25);
    u.uRainWetness.value = weather.rainIntensity;
    u.uCameraPos.value.copy(cameraPos);

    const absCamX = aircraftPos.x + this.worldOriginOffset.x;
    const absCamZ = aircraftPos.z + this.worldOriginOffset.z;
    const centerCx = Math.round(absCamX / this.chunkSize);
    const centerCz = Math.round(absCamZ / this.chunkSize);

    for (let q = 0; q < 2 && this.pendingBuildQueue.length > 0; q++) {
      this.uploadChunkMesh(this.pendingBuildQueue.shift()!);
    }

    if (centerCx === this.lastGridCx && centerCz === this.lastGridCz && this.chunks.size > 0) {
      return;
    }
    this.lastGridCx = centerCx;
    this.lastGridCz = centerCz;

    const needed = new Set<string>();
    for (let dz = -this.viewRingRadius; dz <= this.viewRingRadius; dz++) {
      for (let dx = -this.viewRingRadius; dx <= this.viewRingRadius; dx++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const distChunks = Math.hypot(dx, dz);
        if (distChunks > this.viewRingRadius + 0.6) continue;

        const segments = this.getSegmentLOD(distChunks);
        const key = `${cx}_${cz}_${segments}`;
        needed.add(key);

        if (!this.chunks.has(key) && !this.inFlight.has(key)) {
          this.inFlight.add(key);
          const req: TerrainChunkRequest = {
            chunkKey: key,
            cx,
            cz,
            chunkSize: this.chunkSize,
            segments,
            envId: this.envSpec.id,
            amplitude: this.envSpec.terrainAmplitude,
            frequency: this.envSpec.terrainFrequency,
            sunDir: [sunDirection.x, sunDirection.y, sunDirection.z],
          };
          this.worker.postMessage(req);
        }
      }
    }

    const activeCoords = new Set<string>();
    for (const key of needed) {
      const [cx, cz] = key.split('_');
      activeCoords.add(`${cx}_${cz}`);
    }

    for (const [key, chunk] of this.chunks.entries()) {
      const coord = `${chunk.cx}_${chunk.cz}`;
      if (!activeCoords.has(coord) || (!needed.has(key) && this.hasOtherLodReady(chunk.cx, chunk.cz, key, needed))) {
        this.group.remove(chunk.mesh);
        chunk.mesh.geometry.dispose();
        this.chunks.delete(key);
      }
    }
  }

  private hasOtherLodReady(cx: number, cz: number, oldKey: string, needed: Set<string>): boolean {
    for (const nKey of needed) {
      if (nKey !== oldKey && nKey.startsWith(`${cx}_${cz}_`) && this.chunks.has(nKey)) {
        return true;
      }
    }
    return false;
  }

  private onChunkBuilt(res: TerrainChunkResponse): void {
    this.inFlight.delete(res.chunkKey);
    if (this.chunks.size < 9) {
      this.uploadChunkMesh(res);
    } else {
      this.pendingBuildQueue.push(res);
    }
  }

  private uploadChunkMesh(res: TerrainChunkResponse): void {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(res.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(res.normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(res.uvs, 2));
    geo.setAttribute('aTerrainData', new THREE.BufferAttribute(res.terrainData, 3));
    geo.setIndex(new THREE.BufferAttribute(res.indices, 1));
    geo.computeBoundingSphere();

    const mesh = new THREE.Mesh(geo, this.terrainMaterial);
    mesh.position.set(
      res.cx * this.chunkSize - this.worldOriginOffset.x,
      0,
      res.cz * this.chunkSize - this.worldOriginOffset.z
    );
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = true;

    this.group.add(mesh);
    this.chunks.set(res.chunkKey, {
      cx: res.cx,
      cz: res.cz,
      segments: res.segments,
      mesh,
    });
  }

  clearAllChunks(): void {
    this.inFlight.clear();
    this.pendingBuildQueue.length = 0;
    this.lastGridCx = Number.NaN;
    this.lastGridCz = Number.NaN;
    for (const chunk of this.chunks.values()) {
      this.group.remove(chunk.mesh);
      chunk.mesh.geometry.dispose();
    }
    this.chunks.clear();
  }

  dispose(scene: THREE.Scene): void {
    this.clearAllChunks();
    this.worker.terminate();
    for (const tex of this.packedNrmaCache.values()) {
      tex.dispose();
    }
    this.packedNrmaCache.clear();
    this.terrainMaterial.dispose();
    scene.remove(this.group);
  }
}
