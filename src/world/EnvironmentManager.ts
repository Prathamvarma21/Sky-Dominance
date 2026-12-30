import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import skyVert from '../shaders/sky.vert.glsl?raw';
import skyFrag from '../shaders/sky.frag.glsl?raw';
import oceanVert from '../shaders/ocean.vert.glsl?raw';
import oceanFrag from '../shaders/ocean.frag.glsl?raw';
import type { AssetManager } from '../core/AssetManager.ts';
import { PlanarReflectionSystem } from '../core/PlanarReflectionSystem.ts';
import type { RenderingEngine } from '../core/RenderingEngine.ts';
import type { EnvironmentSpec, WeatherId, WeatherStateParams } from '../types/environment.ts';
import type { GraphicsSettings } from '../types/settings.ts';
import { TerrainStreamingSystem } from './TerrainStreamingSystem.ts';
import { sampleTerrainHeight } from './terrainHeight.ts';

const WET_RUNWAY_VERT = /* glsl */ `
  uniform mat4 uReflectionMatrix;
  varying vec3 vWorldPos;
  varying vec4 vReflCoord;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vReflCoord = uReflectionMatrix * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WET_RUNWAY_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tPlanarReflection;
  uniform float uWetness;
  uniform vec3 uCameraPos;
  varying vec3 vWorldPos;
  varying vec4 vReflCoord;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    if (uWetness < 0.04 || vReflCoord.w <= 0.001) discard;
    float puddle = smoothstep(0.42, 0.68, noise2(vWorldPos.xz * 0.065));
    if (puddle < 0.02) discard;

    vec2 projUv = clamp(vReflCoord.xy / vReflCoord.w, 0.003, 0.997);
    vec3 refl = texture2D(tPlanarReflection, projUv).rgb;
    vec3 V = normalize(uCameraPos - vWorldPos);
    float fresnel = 0.08 + 0.92 * pow(1.0 - max(V.y, 0.0), 3.6);
    float alpha = puddle * uWetness * fresnel * 0.72;
    gl_FragColor = vec4(refl, clamp(alpha, 0.0, 0.85));
  }
`;

export class EnvironmentManager {
  public readonly terrain: TerrainStreamingSystem;
  private skyDome: THREE.Mesh;
  private skyUniforms: {
    uHdriA: { value: THREE.Texture | null };
    uHdriB: { value: THREE.Texture | null };
    uHdriBlend: { value: number };
    uHasHdriA: { value: number };
    uHasHdriB: { value: number };
    uHdriExposure: { value: number };
    uHdriAzimuthOffset: { value: number };
    uSkyPanorama: { value: THREE.Texture | null };
    uHasPanorama: { value: number };
    uSunDirection: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Vector3 };
    uSkyZenith: { value: THREE.Vector3 };
    uSkyHorizon: { value: THREE.Vector3 };
    uStarIntensity: { value: number };
    uOvercast: { value: number };
    uTime: { value: number };
  };

  private oceanMesh: THREE.Mesh;
  private oceanUniforms: {
    uWaveNormal: { value: THREE.Texture | null };
    tPlanarReflection: { value: THREE.Texture | null };
    uHasPlanarReflection: { value: number };
    uReflectionMatrix: { value: THREE.Matrix4 };
    uTime: { value: number };
    uWaveScale: { value: number };
    uSunDirection: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Vector3 };
    uSkyZenith: { value: THREE.Vector3 };
    uSkyHorizon: { value: THREE.Vector3 };
    uFogColor: { value: THREE.Vector3 };
    uFogDensity: { value: number };
    uCameraPos: { value: THREE.Vector3 };
    uWorldOriginOffset: { value: THREE.Vector3 };
  };

  private planarReflector: PlanarReflectionSystem;
  private wetRunwayMesh: THREE.Mesh | null = null;
  private wetRunwayUniforms: {
    tPlanarReflection: { value: THREE.Texture | null };
    uReflectionMatrix: { value: THREE.Matrix4 };
    uWetness: { value: number };
    uCameraPos: { value: THREE.Vector3 };
  };

  private propsGroup = new THREE.Group();
  private propsBuildGeneration = 0;
  private runwayMaterial: THREE.MeshStandardMaterial | null = null;
  private carrierGroup: THREE.Group | null = null;
  private towerRadar: THREE.Object3D | null = null;
  private carrierRadar: THREE.Object3D | null = null;
  private windsockGroup: THREE.Group | null = null;
  private windsockCloth: THREE.Mesh | null = null;

  private envSpec: EnvironmentSpec;
  private activeWeatherId: WeatherId;
  private hdriBlend = 1.0;
  private hdriTransitionGen = 0;
  private planarEnabled = true;
  private builtEnvId: EnvironmentSpec['id'] | null = null;
  private propsReadyPromise: Promise<void> = Promise.resolve();
  private lastPropPreset: GraphicsSettings['preset'] | null = null;
  private lastPropTier: GraphicsSettings['textureTier'] | null = null;

  constructor(
    private scene: THREE.Scene,
    envSpec: EnvironmentSpec,
    private assets: AssetManager,
    private rendering: RenderingEngine,
    graphics: GraphicsSettings
  ) {
    this.envSpec = envSpec;
    this.activeWeatherId = envSpec.defaultWeather;
    this.planarEnabled = graphics.planarReflections;
    this.terrain = new TerrainStreamingSystem(scene, envSpec, assets, graphics);

    const placeholderTex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    placeholderTex.needsUpdate = true;

    this.planarReflector = new PlanarReflectionSystem({
      clipBias: 0.005,
      scale: graphics.preset === 'ULTRA' ? 0.45 : graphics.preset === 'HIGH' ? 0.36 : 0.28,
      maxWidth: graphics.preset === 'ULTRA' ? 960 : graphics.preset === 'HIGH' ? 768 : 512,
      maxHeight: graphics.preset === 'ULTRA' ? 540 : graphics.preset === 'HIGH' ? 432 : 288,
    });
    this.lastPropPreset = graphics.preset;
    this.lastPropTier = graphics.textureTier;

    this.skyUniforms = {
      uHdriA: { value: placeholderTex },
      uHdriB: { value: placeholderTex },
      uHdriBlend: { value: 1.0 },
      uHasHdriA: { value: 0 },
      uHasHdriB: { value: 0 },
      uHdriExposure: { value: 0.92 },
      uHdriAzimuthOffset: { value: 0.0 },
      uSkyPanorama: { value: placeholderTex },
      uHasPanorama: { value: 0 },
      uSunDirection: { value: new THREE.Vector3(0.5, 0.4, -0.6).normalize() },
      uSunColor: { value: new THREE.Vector3(1, 0.9, 0.8) },
      uSkyZenith: { value: new THREE.Vector3(0.1, 0.25, 0.5) },
      uSkyHorizon: { value: new THREE.Vector3(0.65, 0.78, 0.9) },
      uStarIntensity: { value: 0 },
      uOvercast: { value: 0 },
      uTime: { value: 0 },
    };

    const skyGeo = new THREE.SphereGeometry(22000, 48, 24);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;
    scene.add(this.skyDome);

    this.oceanUniforms = {
      uWaveNormal: { value: placeholderTex },
      tPlanarReflection: { value: this.planarReflector.texture },
      uHasPlanarReflection: { value: 0 },
      uReflectionMatrix: { value: this.planarReflector.textureMatrix },
      uTime: { value: 0 },
      uWaveScale: { value: 1.0 },
      uSunDirection: { value: new THREE.Vector3(0.5, 0.5, -0.5) },
      uSunColor: { value: new THREE.Vector3(1, 0.92, 0.82) },
      uSkyZenith: { value: new THREE.Vector3(0.1, 0.28, 0.55) },
      uSkyHorizon: { value: new THREE.Vector3(0.65, 0.78, 0.9) },
      uFogColor: { value: new THREE.Vector3(0.6, 0.75, 0.88) },
      uFogDensity: { value: 0.0001 },
      uCameraPos: { value: new THREE.Vector3() },
      uWorldOriginOffset: { value: this.terrain.worldOriginOffset },
    };

    const oceanGeo = this.createConcentratedOceanGeometry(24000, 144);
    const oceanMat = new THREE.ShaderMaterial({
      vertexShader: oceanVert,
      fragmentShader: oceanFrag,
      uniforms: this.oceanUniforms,
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.visible = envSpec.hasOcean;
    this.oceanMesh.position.y = envSpec.waterLevel;
    scene.add(this.oceanMesh);

    this.wetRunwayUniforms = {
      tPlanarReflection: { value: this.planarReflector.texture },
      uReflectionMatrix: { value: this.planarReflector.textureMatrix },
      uWetness: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() },
    };

    scene.add(this.propsGroup);
    this.builtEnvId = envSpec.id;
    void this.loadSkyAndWaterAssets(graphics.textureTier, envSpec.defaultWeather, true);
    this.propsReadyPromise = this.buildEnvironmentLandmarkProps(envSpec, graphics);
  }

  private createConcentratedOceanGeometry(size: number, segments: number): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const half = size * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i) / half;
      const nz = pos.getZ(i) / half;
      const wx = Math.sign(nx) * (0.24 * Math.abs(nx) + 0.76 * nx * nx) * half;
      const wz = Math.sign(nz) * (0.24 * Math.abs(nz) + 0.76 * nz * nz) * half;
      pos.setX(i, wx);
      pos.setZ(i, wz);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  private getHdriPath(weatherId: WeatherId): string {
    switch (weatherId) {
      case 'sunrise':
      case 'fog':
        return './assets/hdri/sunrise_sky.hdr';
      case 'sunset':
        return './assets/hdri/sunset_sky.hdr';
      case 'overcast':
      case 'rain':
      case 'thunderstorm':
        return './assets/hdri/storm_sky.hdr';
      case 'night':
        return './assets/hdri/night_sky.hdr';
      case 'clear':
      default:
        return './assets/hdri/clear_sky.hdr';
    }
  }

  async applyWeatherHDRI(weatherId: WeatherId, immediate = false): Promise<void> {
    this.activeWeatherId = weatherId;
    const gen = ++this.hdriTransitionGen;
    try {
      const hdrTex = await this.assets.loadHDRI(this.getHdriPath(weatherId));
      if (gen !== this.hdriTransitionGen) return;

      this.rendering.applyEnvironmentFromEquirect(hdrTex, this.scene, 0.80);

      if (immediate || this.skyUniforms.uHasHdriB.value < 0.5) {
        this.skyUniforms.uHdriA.value = hdrTex;
        this.skyUniforms.uHdriB.value = hdrTex;
        this.skyUniforms.uHasHdriA.value = 1;
        this.skyUniforms.uHasHdriB.value = 1;
        this.hdriBlend = 1.0;
        this.skyUniforms.uHdriBlend.value = 1.0;
      } else {
        this.skyUniforms.uHdriA.value = this.skyUniforms.uHdriB.value;
        this.skyUniforms.uHasHdriA.value = this.skyUniforms.uHasHdriB.value;
        this.skyUniforms.uHdriB.value = hdrTex;
        this.skyUniforms.uHasHdriB.value = 1;
        this.hdriBlend = 0.0;
        this.skyUniforms.uHdriBlend.value = 0.0;
      }
    } catch {
      this.rendering.applyFlightSkyEnvironment(
        this.scene,
        this.envSpec.palette.skyZenith,
        this.envSpec.palette.skyHorizon,
        [1.0, 0.9, 0.78]
      );
    }
  }

  private async loadSkyAndWaterAssets(
    tier: '1k' | '2k',
    weatherId: WeatherId,
    immediate = false
  ): Promise<void> {
    const skyPath =
      tier === '2k'
        ? './assets/textures/sky/equirect_sky_4k.jpg'
        : './assets/textures/sky/equirect_sky_2k.jpg';
    const [skyTex, waveNorm] = await Promise.all([
      this.assets.loadTexture(skyPath, { repeat: false, srgb: true }).catch(() => null),
      this.assets
        .loadTexture(`./assets/textures/pbr/ocean_wave/${tier}/normal.png`, {
          repeat: true,
          srgb: false,
        })
        .catch(() => null),
    ]);

    if (skyTex) {
      skyTex.mapping = THREE.EquirectangularReflectionMapping;
      this.skyUniforms.uSkyPanorama.value = skyTex;
      this.skyUniforms.uHasPanorama.value = 1;
    }
    if (waveNorm) {
      this.oceanUniforms.uWaveNormal.value = waveNorm;
    }

    await this.applyWeatherHDRI(weatherId, immediate);
  }

  async whenReady(timeoutMs = 1800): Promise<void> {
    await Promise.all([
      this.terrain.whenDemReady(timeoutMs),
      Promise.race([
        this.propsReadyPromise,
        new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
      ]),
    ]);
  }

  setEnvironment(envSpec: EnvironmentSpec, graphics: GraphicsSettings): void {
    const reuseProps =
      this.builtEnvId === envSpec.id &&
      this.lastPropPreset === graphics.preset &&
      this.lastPropTier === graphics.textureTier &&
      this.propsGroup.children.length > 0;

    this.envSpec = envSpec;
    this.terrain.setEnvironment(envSpec);
    this.oceanMesh.visible = envSpec.hasOcean;
    this.oceanMesh.position.y = envSpec.waterLevel;
    this.propsGroup.position.set(0, 0, 0);

    if (this.activeWeatherId !== envSpec.defaultWeather || this.skyUniforms.uHasHdriB.value < 0.5) {
      void this.applyWeatherHDRI(envSpec.defaultWeather, true);
    }
    if (!reuseProps) {
      this.builtEnvId = envSpec.id;
      this.lastPropPreset = graphics.preset;
      this.lastPropTier = graphics.textureTier;
      this.propsReadyPromise = this.buildEnvironmentLandmarkProps(envSpec, graphics);
    }
  }

  applyGraphicsSettings(graphics: GraphicsSettings): void {
    this.planarEnabled = graphics.planarReflections;
    const scale = graphics.preset === 'ULTRA' ? 0.45 : graphics.preset === 'HIGH' ? 0.36 : 0.28;
    this.planarReflector.setScale(scale);
    this.planarReflector.setMaxSize(
      graphics.preset === 'ULTRA' ? 960 : graphics.preset === 'HIGH' ? 768 : 512,
      graphics.preset === 'ULTRA' ? 540 : graphics.preset === 'HIGH' ? 432 : 288
    );
    this.terrain.applyGraphicsSettings(graphics);
    if (this.lastPropTier !== graphics.textureTier) {
      void this.loadSkyAndWaterAssets(graphics.textureTier, this.activeWeatherId, false);
    }
    if (this.lastPropPreset !== graphics.preset || this.lastPropTier !== graphics.textureTier) {
      this.builtEnvId = this.envSpec.id;
      this.lastPropPreset = graphics.preset;
      this.lastPropTier = graphics.textureTier;
      this.propsReadyPromise = this.buildEnvironmentLandmarkProps(this.envSpec, graphics);
    }
  }

  resize(width: number, height: number): void {
    this.planarReflector.resize(width, height);
  }

  renderReflection(
    camera: THREE.Camera,
    weather: WeatherStateParams,
    onReflectionMode?: (reflecting: boolean) => void
  ): void {
    if (!this.planarEnabled) {
      this.oceanUniforms.uHasPlanarReflection.value = 0;
      this.wetRunwayUniforms.uWetness.value = 0;
      return;
    }

    if (this.envSpec.hasOcean && this.oceanMesh.visible) {
      this.planarReflector.render(this.rendering.renderer, this.scene, camera, this.envSpec.waterLevel, {
        hideObjects: [this.oceanMesh],
        beforeRender: (vcam) => {
          this.skyDome.position.copy(vcam.position);
          onReflectionMode?.(true);
        },
        afterRender: () => {
          onReflectionMode?.(false);
          this.skyDome.position.copy(camera.position);
        },
      });
      this.oceanUniforms.uHasPlanarReflection.value = 1;
      this.wetRunwayUniforms.uWetness.value = 0;
      return;
    }

    this.oceanUniforms.uHasPlanarReflection.value = 0;

    // Landlocked maps get wet runway puddle planar reflections during rain near airfield
    if (this.wetRunwayMesh && weather.rainIntensity > 0.08) {
      const [ax, ay, az] = this.envSpec.airfieldPosition;
      const dx = camera.position.x + this.terrain.worldOriginOffset.x - ax;
      const dz = camera.position.z + this.terrain.worldOriginOffset.z - az;
      if (Math.hypot(dx, dz) < 3200) {
        this.planarReflector.render(this.rendering.renderer, this.scene, camera, ay + 0.39, {
          hideObjects: [this.wetRunwayMesh],
          beforeRender: (vcam) => {
            this.skyDome.position.copy(vcam.position);
            onReflectionMode?.(true);
          },
          afterRender: () => {
            onReflectionMode?.(false);
            this.skyDome.position.copy(camera.position);
          },
        });
        this.wetRunwayUniforms.uWetness.value = weather.rainIntensity;
        return;
      }
    }
    this.wetRunwayUniforms.uWetness.value = 0;
  }

  private clearProps(): void {
    while (this.propsGroup.children.length > 0) {
      const child = this.propsGroup.children[0];
      this.propsGroup.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m.dispose());
        }
      });
    }
    this.runwayMaterial = null;
    this.wetRunwayMesh = null;
    this.carrierGroup = null;
    this.towerRadar = null;
    this.carrierRadar = null;
    this.windsockGroup = null;
    this.windsockCloth = null;
  }

  private createRunwayMarkingsDecal(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 2048;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 512, 2048);

    // Touchdown tire skid marks
    for (const tzY of [280, 1768]) {
      for (let s = 0; s < 16; s++) {
        const sx = 204 + (s % 8) * 14 + Math.sin(s * 3.1) * 4;
        const grad = ctx.createLinearGradient(0, tzY - 130, 0, tzY + 130);
        grad.addColorStop(0, 'rgba(12,14,17,0)');
        grad.addColorStop(0.5, 'rgba(12,14,17,0.48)');
        grad.addColorStop(1, 'rgba(12,14,17,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(sx, tzY - 130, 5, 260);
      }
    }

    ctx.fillStyle = 'rgba(236, 240, 245, 0.88)';
    ctx.fillRect(26, 24, 8, 2000);
    ctx.fillRect(478, 24, 8, 2000);

    for (let y = 180; y < 1870; y += 90) {
      ctx.fillRect(250, y, 12, 46);
    }

    for (const yBase of [34, 1954]) {
      for (let i = 0; i < 8; i++) {
        if (i === 3 || i === 4) continue;
        ctx.fillRect(54 + i * 54, yBase, 24, 60);
      }
    }
    for (const yAim of [230, 1775]) {
      ctx.fillRect(156, yAim, 26, 44);
      ctx.fillRect(330, yAim, 26, 44);
    }

    ctx.font = 'bold 48px "Arial Narrow", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('09', 256, 152);
    ctx.save();
    ctx.translate(256, 1896);
    ctx.rotate(Math.PI);
    ctx.fillText('27', 0, 0);
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private createCarrierDeckTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 2048;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#2a2f36';
    ctx.fillRect(0, 0, 512, 2048);

    // Subtle non-skid grit speckle
    for (let i = 0; i < 4500; i++) {
      const x = (i * 97) % 512;
      const y = (i * 193) % 2048;
      const g = 34 + (i % 26);
      ctx.fillStyle = `rgb(${g},${g + 3},${g + 6})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Angled landing runway area markings
    ctx.save();
    ctx.translate(225, 1080);
    ctx.rotate(-0.14);

    // White dashed centerline
    ctx.fillStyle = '#f1f5f9';
    for (let y = -820; y < 820; y += 76) {
      ctx.fillRect(-5, y, 10, 42);
    }
    // Red-white-yellow foul lines
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-130, -820, 7, 1640);
    ctx.fillRect(122, -820, 7, 1640);

    // Tire marks at arresting gear touchdown zone
    for (let s = 0; s < 14; s++) {
      const sx = -42 + (s % 7) * 12;
      const grad = ctx.createLinearGradient(0, 120, 0, 520);
      grad.addColorStop(0, 'rgba(10,12,15,0)');
      grad.addColorStop(0.5, 'rgba(10,12,15,0.52)');
      grad.addColorStop(1, 'rgba(10,12,15,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx, 120, 5, 400);
    }
    ctx.restore();

    // Bow hull number "78"
    ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
    ctx.font = 'bold 92px "Arial Narrow", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('78', 256, 210);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private async populateRealVegetationAndRocks(
    envSpec: EnvironmentSpec,
    graphics: GraphicsSettings,
    gen: number
  ): Promise<void> {
    const treeUrls = [
      './assets/models/props/pine_tree_01/pine_tree_01.glb',
      './assets/models/props/fir_tree_01/fir_tree_01.glb',
    ];
    const rockUrl = './assets/models/props/boulder_01/boulder_lod.glb';
    const dummy = new THREE.Object3D();

    if (envSpec.hasTrees) {
      const totalPerSpecies =
        graphics.preset === 'LOW'
          ? 240
          : graphics.preset === 'MEDIUM'
          ? 520
          : graphics.preset === 'HIGH'
          ? 850
          : 1100;

      for (let spIdx = 0; spIdx < treeUrls.length; spIdx++) {
        try {
          const gltf = await this.assets.loadGLB(treeUrls[spIdx]);
          if (gen !== this.propsBuildGeneration) return;
          const subMeshes: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
          gltf.scene.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(gltf.scene);
          const h = Math.max(1, box.max.y - box.min.y);
          const normScale = 16.0 / h;

          gltf.scene.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return;
            const g = obj.geometry.clone();
            g.applyMatrix4(obj.matrixWorld);
            g.scale(normScale, normScale, normScale);
            const mat = Array.isArray(obj.material) ? obj.material[0].clone() : obj.material.clone();
            if (mat instanceof THREE.MeshStandardMaterial) {
              if (mat.alphaMap || mat.transparent) {
                mat.alphaTest = 0.35;
                mat.transparent = false;
                mat.side = THREE.DoubleSide;
              }
              mat.envMapIntensity = 0.65;
            }
            subMeshes.push({ geo: g, mat });
          });

          if (subMeshes.length === 0) continue;

          const transforms: THREE.Matrix4[] = [];
          for (let i = 0; i < totalPerSpecies * 4 && transforms.length < totalPerSpecies; i++) {
            const seed = i * 97 + spIdx * 4099;
            const ang = (seed * 2.39996) % (Math.PI * 2);
            const rad = 580 + ((seed * 73) % 5800);
            const x = Math.cos(ang) * rad + Math.sin(i * 1.7) * 45;
            const z = Math.sin(ang) * rad + Math.cos(i * 1.3) * 45;
            if (Math.abs(x) < 230 && Math.abs(z) < 1250) continue;

            const y = sampleTerrainHeight(
              x,
              z,
              envSpec.id,
              envSpec.terrainAmplitude,
              envSpec.terrainFrequency
            );
            if (y <= envSpec.waterLevel + 6 || y > envSpec.snowlineAltitude - 35) continue;

            const hx = sampleTerrainHeight(x + 12, z, envSpec.id, envSpec.terrainAmplitude, envSpec.terrainFrequency);
            const hz = sampleTerrainHeight(x, z + 12, envSpec.id, envSpec.terrainAmplitude, envSpec.terrainFrequency);
            const slope = Math.hypot(hx - y, hz - y) / 12;
            if (slope > 0.72) continue;

            const sc = 0.78 + ((seed * 19) % 100) / 100;
            dummy.position.set(x, y - 0.8, z);
            dummy.rotation.set(0, (seed % 360) * (Math.PI / 180), 0);
            dummy.scale.set(sc, sc * (0.9 + (seed % 25) / 75), sc);
            dummy.updateMatrix();
            transforms.push(dummy.matrix.clone());
          }

          for (const sub of subMeshes) {
            const inst = new THREE.InstancedMesh(sub.geo, sub.mat, transforms.length);
            for (let k = 0; k < transforms.length; k++) {
              inst.setMatrixAt(k, transforms[k]);
            }
            inst.instanceMatrix.needsUpdate = true;
            inst.computeBoundingSphere();
            inst.castShadow = false;
            inst.receiveShadow = true;
            this.propsGroup.add(inst);
          }
          await new Promise<void>((r) => window.setTimeout(r, 0));
          if (gen !== this.propsBuildGeneration) return;
        } catch (err) {
          console.warn(`[ENV] Failed to load 3D vegetation asset ${treeUrls[spIdx]}:`, err);
        }
      }
    }

    if (graphics.preset === 'LOW') return;

    try {
      const rockGltf = await this.assets.loadGLB(rockUrl);
      if (gen !== this.propsBuildGeneration) return;
      const rockSub: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
      rockGltf.scene.updateMatrixWorld(true);
      const rBox = new THREE.Box3().setFromObject(rockGltf.scene);
      const rSize = Math.max(0.5, rBox.getSize(new THREE.Vector3()).length());
      const rScale = 7.5 / rSize;

      rockGltf.scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const g = obj.geometry.clone();
        g.applyMatrix4(obj.matrixWorld);
        g.scale(rScale, rScale, rScale);
        const mat = Array.isArray(obj.material) ? obj.material[0].clone() : obj.material.clone();
        if (mat instanceof THREE.MeshStandardMaterial) mat.envMapIntensity = 0.65;
        rockSub.push({ geo: g, mat });
      });

      const boulderCount = graphics.preset === 'MEDIUM' ? 110 : graphics.preset === 'HIGH' ? 140 : 180;
      const bTransforms: THREE.Matrix4[] = [];
      for (let i = 0; i < boulderCount * 3 && bTransforms.length < boulderCount; i++) {
        const ang = (i * 2.39996 + 1.1) % (Math.PI * 2);
        const rad = 520 + ((i * 113) % 5200);
        const x = Math.cos(ang) * rad;
        const z = Math.sin(ang) * rad;
        if (Math.abs(x) < 220 && Math.abs(z) < 1200) continue;
        const y = sampleTerrainHeight(x, z, envSpec.id, envSpec.terrainAmplitude, envSpec.terrainFrequency);
        if (y <= envSpec.waterLevel + 1) continue;

        const sc = 0.8 + ((i * 31) % 100) / 45;
        dummy.position.set(x, y - 0.5, z);
        dummy.rotation.set((i % 7) * 0.2, i * 0.7, (i % 5) * 0.15);
        dummy.scale.set(sc * 1.3, sc * 0.85, sc);
        dummy.updateMatrix();
        bTransforms.push(dummy.matrix.clone());
      }
      for (const sub of rockSub) {
        const inst = new THREE.InstancedMesh(sub.geo, sub.mat, bTransforms.length);
        for (let k = 0; k < bTransforms.length; k++) inst.setMatrixAt(k, bTransforms[k]);
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.receiveShadow = true;
        this.propsGroup.add(inst);
      }
    } catch (err) {
      console.warn('[ENV] Failed to load 3D boulder asset:', err);
    }
  }

  private async buildEnvironmentLandmarkProps(
    envSpec: EnvironmentSpec,
    graphics: GraphicsSettings
  ): Promise<void> {
    const gen = ++this.propsBuildGeneration;
    this.clearProps();

    const [ax, ay, az] = envSpec.airfieldPosition;
    const airfield = new THREE.Group();
    airfield.position.set(ax, ay + 0.15, az);

    const tier = graphics.textureTier;
    const aspBase = `./assets/textures/pbr/runway_asphalt/${tier}`;
    const concBase = `./assets/textures/pbr/hangar_concrete/${tier}`;
    const steelBase = `./assets/textures/pbr/industrial_steel/${tier}`;

    const [
      aspAlb, aspNorm, aspRough, aspAo,
      concAlb, concNorm, concRough, concAo,
      steelAlb, steelNorm, steelRough, steelAo,
    ] = await Promise.all([
      this.assets.loadTexture(`${aspBase}/albedo.jpg`, { repeat: true, srgb: true }).catch(() => null),
      this.assets.loadTexture(`${aspBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
      this.assets.loadTexture(`${aspBase}/roughness.png`, { repeat: true, srgb: false }).catch(() => null),
      this.assets.loadTexture(`${aspBase}/ao.png`, { repeat: true, srgb: false }).catch(() => null),
      this.assets.loadTexture(`${concBase}/albedo.jpg`, { repeat: true, srgb: true }).catch(() => null),
      this.assets.loadTexture(`${concBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
      this.assets.loadTexture(`${concBase}/roughness.png`, { repeat: true, srgb: false }).catch(() => null),
      this.assets.loadTexture(`${concBase}/ao.png`, { repeat: true, srgb: false }).catch(() => null),
      this.assets.loadTexture(`${steelBase}/albedo.jpg`, { repeat: true, srgb: true }).catch(() => null),
      this.assets.loadTexture(`${steelBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
      this.assets.loadTexture(`${steelBase}/roughness.png`, { repeat: true, srgb: false }).catch(() => null),
      this.assets.loadTexture(`${steelBase}/ao.png`, { repeat: true, srgb: false }).catch(() => null),
    ]);
    if (gen !== this.propsBuildGeneration) return;

    for (const t of [aspAlb, aspNorm, aspRough, aspAo]) t?.repeat.set(4, 48);
    for (const t of [concAlb, concNorm, concRough, concAo]) t?.repeat.set(8, 18);
    for (const ao of [aspAo, concAo, steelAo]) if (ao) ao.channel = 0;

    const runwayMat = new THREE.MeshStandardMaterial({
      map: aspAlb ?? null,
      normalMap: aspNorm ?? null,
      roughnessMap: aspRough ?? null,
      aoMap: aspAo ?? null,
      color: '#cfd4da',
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.65,
    });
    this.runwayMaterial = runwayMat;

    const runway = new THREE.Mesh(new THREE.BoxGeometry(64, 0.4, 1700), runwayMat);
    runway.receiveShadow = true;
    airfield.add(runway);

    // Paved runway shoulders & blast pad overruns
    const apronMat = new THREE.MeshStandardMaterial({
      map: concAlb ?? null,
      normalMap: concNorm ?? null,
      roughnessMap: concRough ?? null,
      aoMap: concAo ?? null,
      color: '#c0c5cc',
      roughness: 0.86,
      metalness: 0.03,
      envMapIntensity: 0.55,
    });
    const shoulderL = new THREE.Mesh(new THREE.BoxGeometry(7, 0.34, 1860), apronMat);
    shoulderL.position.set(-35.5, -0.02, 0);
    const shoulderR = new THREE.Mesh(new THREE.BoxGeometry(7, 0.34, 1860), apronMat);
    shoulderR.position.set(35.5, -0.02, 0);
    const overrunN = new THREE.Mesh(new THREE.BoxGeometry(64, 0.36, 80), runwayMat);
    overrunN.position.set(0, -0.02, -890);
    const overrunS = new THREE.Mesh(new THREE.BoxGeometry(64, 0.36, 80), runwayMat);
    overrunS.position.set(0, -0.02, 890);
    airfield.add(shoulderL, shoulderR, overrunN, overrunS);

    const decalMat = new THREE.MeshStandardMaterial({
      map: this.createRunwayMarkingsDecal(),
      transparent: true,
      roughness: 0.72,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const markingsOverlay = new THREE.Mesh(new THREE.PlaneGeometry(64, 1700), decalMat);
    markingsOverlay.rotation.x = -Math.PI / 2;
    markingsOverlay.position.y = 0.23;
    markingsOverlay.receiveShadow = true;
    airfield.add(markingsOverlay);

    // Wet runway planar reflection puddle overlay (active in rain on landlocked maps)
    const wetOverlayMat = new THREE.ShaderMaterial({
      vertexShader: WET_RUNWAY_VERT,
      fragmentShader: WET_RUNWAY_FRAG,
      uniforms: this.wetRunwayUniforms,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const wetOverlay = new THREE.Mesh(new THREE.PlaneGeometry(64, 1700), wetOverlayMat);
    wetOverlay.rotation.x = -Math.PI / 2;
    wetOverlay.position.y = 0.25;
    this.wetRunwayMesh = wetOverlay;
    airfield.add(wetOverlay);

    // Concrete Apron & Taxiways
    const apron = new THREE.Mesh(new THREE.BoxGeometry(115, 0.35, 380), apronMat);
    apron.position.set(108, 0, 40);
    apron.receiveShadow = true;
    const taxiA = new THREE.Mesh(new THREE.BoxGeometry(48, 0.36, 28), apronMat);
    taxiA.position.set(50, 0, -90);
    const taxiB = new THREE.Mesh(new THREE.BoxGeometry(48, 0.36, 28), apronMat);
    taxiB.position.set(50, 0, 170);
    airfield.add(apron, taxiA, taxiB);

    const steelMat = new THREE.MeshStandardMaterial({
      map: steelAlb ?? null,
      normalMap: steelNorm ?? null,
      roughnessMap: steelRough ?? null,
      aoMap: steelAo ?? null,
      color: '#8f98a3',
      metalness: 0.68,
      roughness: 0.50,
      envMapIntensity: 0.72,
    });

    // Detailed Runway Edge Lights (Pedestals + HDR Glowing Bulbs) + ALSF-2 Approach Bars
    const dummy = new THREE.Object3D();
    const pedGeo = new THREE.CylinderGeometry(0.28, 0.38, 0.48, 8);
    const bulbGeo = new THREE.SphereGeometry(0.32, 8, 6);
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: '#272f38', metalness: 0.75, roughness: 0.4 });
    const hdrAmberMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.2, 1.4) });
    const hdrApproachMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 2.9, 3.2) });
    const hdrRedMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.35, 0.25) });

    const edgePeds = new THREE.InstancedMesh(pedGeo, darkMetalMat, 52);
    const edgeBulbs = new THREE.InstancedMesh(bulbGeo, hdrAmberMat, 52);
    let idx = 0;
    for (let i = 0; i < 24; i++) {
      const z = -820 + i * 71;
      for (const sideX of [-33.5, 33.5]) {
        dummy.position.set(sideX, 0.35, z);
        dummy.updateMatrix();
        edgePeds.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(sideX, 0.65, z);
        dummy.updateMatrix();
        edgeBulbs.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
    }
    edgePeds.count = idx;
    edgeBulbs.count = idx;
    airfield.add(edgePeds, edgeBulbs);

    // ALSF-2 Approach Lighting Gantries off North & South ends
    const gantryGeo = new THREE.BoxGeometry(18, 0.35, 0.45);
    const barLampGeo = new THREE.BoxGeometry(1.6, 0.4, 0.5);
    for (const dir of [-1, 1]) {
      for (let g = 1; g <= 6; g++) {
        const gz = dir * (910 + g * 58);
        const gantry = new THREE.Mesh(gantryGeo, steelMat);
        gantry.position.set(0, 1.6 + g * 0.35, gz);
        airfield.add(gantry);
        for (const lx of [-6, -3, 0, 3, 6]) {
          const lamp = new THREE.Mesh(barLampGeo, hdrApproachMat);
          lamp.position.set(lx, 1.9 + g * 0.35, gz);
          airfield.add(lamp);
        }
      }
    }

    // PAPI Precision Approach Lamps
    for (let p = 0; p < 4; p++) {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 1.5), darkMetalMat);
      housing.position.set(-43 - p * 4.5, 0.55, 520);
      const lens = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 0.45, 0.25),
        p < 2 ? hdrRedMat : hdrApproachMat
      );
      lens.position.set(-43 - p * 4.5, 0.65, 520.75);
      airfield.add(housing, lens);
    }

    // Detailed Multi-Tier Air Traffic Control Tower + Rotating Radar + Red Beacon
    const tower = new THREE.Group();
    tower.position.set(136, 0, -95);
    const towerBase = new THREE.Mesh(new THREE.BoxGeometry(15, 7, 15), apronMat);
    towerBase.position.y = 3.5;
    const towerShaft = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 7.2, 30, 8), apronMat);
    towerShaft.position.y = 21;
    const obsDeck = new THREE.Mesh(new THREE.CylinderGeometry(11.4, 10.6, 1.4, 12), steelMat);
    obsDeck.position.y = 36.2;
    const towerCab = new THREE.Mesh(
      new THREE.CylinderGeometry(10.0, 7.8, 6.2, 10),
      new THREE.MeshStandardMaterial({
        color: '#1b2836',
        emissive: '#fbbf24',
        emissiveIntensity: 1.45,
        metalness: 0.72,
        roughness: 0.14,
      })
    );
    towerCab.position.y = 39.8;
    const towerRoof = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 10.4, 1.2, 10), steelMat);
    towerRoof.position.y = 43.3;

    const radarGroup = new THREE.Group();
    radarGroup.position.set(0, 46.2, 0);
    const radarPed = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 3.2, 8), steelMat);
    radarPed.position.y = -1.3;
    const radarBar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.1, 0.8), steelMat);
    radarGroup.add(radarPed, radarBar);
    this.towerRadar = radarGroup;

    const towerBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), hdrRedMat);
    towerBeacon.position.set(3.8, 48.2, 0);
    const mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 4.8, 6), steelMat);
    mastPole.position.set(3.8, 45.8, 0);
    tower.add(towerBase, towerShaft, obsDeck, towerCab, towerRoof, radarGroup, mastPole, towerBeacon);
    airfield.add(tower);

    // Ribbed Concrete Hardened Aircraft Shelters (HAS) with open blast bay interiors
    const hasShellGeo = new THREE.CylinderGeometry(16, 16, 38, 14, 1, false, 0, Math.PI);
    hasShellGeo.rotateZ(Math.PI / 2);
    hasShellGeo.rotateY(Math.PI / 2);
    const hasRibGeo = new THREE.CylinderGeometry(16.8, 16.8, 1.8, 14, 1, false, 0, Math.PI);
    hasRibGeo.rotateZ(Math.PI / 2);
    hasRibGeo.rotateY(Math.PI / 2);
    const bayDarkMat = new THREE.MeshStandardMaterial({ color: '#0d1218', roughness: 0.9 });
    for (const sz of [10, 78, 146]) {
      const shelter = new THREE.Group();
      shelter.position.set(144, 0, sz);
      const vault = new THREE.Mesh(hasShellGeo, apronMat);
      vault.receiveShadow = true;
      shelter.add(vault);
      for (const rx of [-14, -5, 5, 14]) {
        const rib = new THREE.Mesh(hasRibGeo, steelMat);
        rib.position.x = rx;
        shelter.add(rib);
      }
      const bayVoid = new THREE.Mesh(new THREE.BoxGeometry(2.5, 11, 24), bayDarkMat);
      bayVoid.position.set(-18.2, 5.5, 0);
      const bayLight = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 14), hdrApproachMat);
      bayLight.position.set(-17.8, 11.2, 0);
      shelter.add(bayVoid, bayLight);
      airfield.add(shelter);
    }

    // Aviation Fuel Farm & Animated Windsock
    for (let f = 0; f < 3; f++) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 16, 14), steelMat);
      tank.rotation.z = Math.PI / 2;
      tank.position.set(148, 4.4, -180 - f * 13);
      airfield.add(tank);
    }
    const windsockMast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 10, 8), steelMat);
    windsockMast.position.set(-46, 5, -240);
    const sockGroup = new THREE.Group();
    sockGroup.position.set(-46, 9.8, -240);
    const sockCloth = new THREE.Mesh(
      new THREE.ConeGeometry(0.75, 4.2, 10, 1, true),
      new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.7, side: THREE.DoubleSide })
    );
    sockCloth.rotation.z = Math.PI / 2;
    sockCloth.position.set(2.1, 0, 0);
    sockGroup.add(sockCloth);
    this.windsockGroup = sockGroup;
    this.windsockCloth = sockCloth;
    airfield.add(windsockMast, sockGroup);

    this.propsGroup.add(airfield);

    // 2. Real-world DEM vegetation & boulders
    await this.terrain.whenDemReady(1600);
    if (gen !== this.propsBuildGeneration) return;
    await this.populateRealVegetationAndRocks(envSpec, graphics, gen);
    if (gen !== this.propsBuildGeneration) return;

    // 3. Detailed Multi-Archetype Skyscrapers & Harbor Suspension Bridge (Midnight City)
    if (envSpec.hasCityGrid) {
      const bCountPerStyle = graphics.preset === 'LOW' ? 110 : 210;

      // Archetype A: Setback Art-Deco crown tower
      const a1 = new THREE.BoxGeometry(1, 0.62, 1);
      a1.translate(0, 0.31, 0);
      const a2 = new THREE.BoxGeometry(0.72, 0.24, 0.72);
      a2.translate(0, 0.74, 0);
      const a3 = new THREE.BoxGeometry(0.42, 0.12, 0.42);
      a3.translate(0, 0.92, 0);
      const aSpire = new THREE.BoxGeometry(0.08, 0.14, 0.08);
      aSpire.translate(0, 1.04, 0);
      const geoA = mergeGeometries([a1, a2, a3, aSpire]);

      // Archetype B: Chamfered Glass Supertall + Rooftop Helipad/HVAC crown
      const b1 = new THREE.CylinderGeometry(0.56, 0.62, 0.92, 8);
      b1.translate(0, 0.46, 0);
      const bCrown = new THREE.CylinderGeometry(0.38, 0.48, 0.10, 8);
      bCrown.translate(0, 0.97, 0);
      const geoB = mergeGeometries([b1, bCrown]);

      // Archetype C: Twin-Tower Podium Complex
      const cPod = new THREE.BoxGeometry(1.1, 0.22, 0.85);
      cPod.translate(0, 0.11, 0);
      const cL = new THREE.BoxGeometry(0.42, 0.74, 0.68);
      cL.translate(-0.28, 0.59, 0);
      const cR = new THREE.BoxGeometry(0.42, 0.64, 0.68);
      cR.translate(0.28, 0.54, 0);
      const geoC = mergeGeometries([cPod, cL, cR]);

      for (const g of [a1, a2, a3, aSpire, b1, bCrown, cPod, cL, cR]) g.dispose();

      const facBase = `./assets/textures/pbr/building_facade/${tier}`;
      const [facAlb, facNorm, facRough, facMet, facAo, facEmissive] = await Promise.all([
        this.assets.loadTexture(`${facBase}/albedo.jpg`, { repeat: true, srgb: true }).catch(() => null),
        this.assets.loadTexture(`${facBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${facBase}/roughness.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${facBase}/metallic.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${facBase}/ao.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${facBase}/emissive.png`, { repeat: true, srgb: true }).catch(() => null),
      ]);
      if (gen !== this.propsBuildGeneration) return;
      if (facAo) facAo.channel = 0;
      for (const t of [facAlb, facNorm, facRough, facMet, facAo, facEmissive]) {
        t?.repeat.set(2, 6);
      }

      const bMat = new THREE.MeshStandardMaterial({
        map: facAlb ?? null,
        normalMap: facNorm ?? null,
        roughnessMap: facRough ?? null,
        metalnessMap: facMet ?? null,
        aoMap: facAo ?? null,
        emissiveMap: facEmissive ?? null,
        emissive: new THREE.Color('#ffdca8'),
        emissiveIntensity: 2.6,
        roughness: 0.34,
        metalness: 0.78,
      });

      const instA = new THREE.InstancedMesh(geoA, bMat, bCountPerStyle);
      const instB = new THREE.InstancedMesh(geoB, bMat, bCountPerStyle);
      const instC = new THREE.InstancedMesh(geoC, bMat, bCountPerStyle);
      const totalBeacons = bCountPerStyle * 3;
      const beaconInst = new THREE.InstancedMesh(new THREE.SphereGeometry(1.1, 6, 6), hdrRedMat, totalBeacons);
      const counts = [0, 0, 0];
      let beaconCount = 0;

      for (let gx = -13; gx <= 13; gx++) {
        for (let gz = -19; gz <= 11; gz++) {
          const wx = gx * 250 + ((gx * 37 + gz * 17) % 5) * 14;
          const wz = gz * 250;
          if (Math.abs(wx) < 210 && Math.abs(wz) < 1250) continue;
          const y = sampleTerrainHeight(
            wx,
            wz,
            envSpec.id,
            envSpec.terrainAmplitude,
            envSpec.terrainFrequency
          );
          if (y < envSpec.waterLevel + 2) continue;

          const distCenter = Math.hypot(wx, wz + 1400);
          const downtownFactor = Math.max(0.25, 1.0 - distCenter / 4400);
          const h = 58 + downtownFactor * (155 + (Math.abs(gx * 41 + gz * 29) % 175));
          const w = 36 + (Math.abs(gx + gz) % 3) * 18;
          const arch = Math.abs(gx * 7 + gz * 13) % 3;
          if (counts[arch] >= bCountPerStyle) continue;

          dummy.position.set(wx, y - 2, wz);
          dummy.rotation.set(0, ((gx + gz) % 4) * 0.25, 0);
          dummy.scale.set(w, h, w);
          dummy.updateMatrix();
          const targetInst = arch === 0 ? instA : arch === 1 ? instB : instC;
          targetInst.setMatrixAt(counts[arch]++, dummy.matrix);

          if (h > 130 && beaconCount < totalBeacons) {
            dummy.position.set(wx, y - 2 + h * (arch === 0 ? 1.11 : 1.02), wz);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(1);
            dummy.updateMatrix();
            beaconInst.setMatrixAt(beaconCount++, dummy.matrix);
          }
        }
      }

      instA.count = counts[0];
      instB.count = counts[1];
      instC.count = counts[2];
      beaconInst.count = beaconCount;
      instA.instanceMatrix.needsUpdate = true;
      instB.instanceMatrix.needsUpdate = true;
      instC.instanceMatrix.needsUpdate = true;
      beaconInst.instanceMatrix.needsUpdate = true;
      this.propsGroup.add(instA, instB, instC, beaconInst);

      // Harbor Cable-Stayed Suspension Bridge spanning bay south-west
      const bridge = new THREE.Group();
      bridge.position.set(-1450, envSpec.waterLevel + 24, -1800);
      bridge.rotation.y = 0.35;
      const deckRoad = new THREE.Mesh(new THREE.BoxGeometry(28, 3.2, 920), runwayMat);
      bridge.add(deckRoad);
      for (const bz of [-210, 210]) {
        const pylonL = new THREE.Mesh(new THREE.BoxGeometry(4.5, 130, 6), steelMat);
        pylonL.position.set(-15, 48, bz);
        const pylonR = new THREE.Mesh(new THREE.BoxGeometry(4.5, 130, 6), steelMat);
        pylonR.position.set(15, 48, bz);
        const crossBar = new THREE.Mesh(new THREE.BoxGeometry(34, 4.5, 5), steelMat);
        crossBar.position.set(0, 96, bz);
        const pylonLampL = new THREE.Mesh(new THREE.SphereGeometry(1.5, 6, 6), hdrRedMat);
        pylonLampL.position.set(-15, 114, bz);
        const pylonLampR = new THREE.Mesh(new THREE.SphereGeometry(1.5, 6, 6), hdrRedMat);
        pylonLampR.position.set(15, 114, bz);
        bridge.add(pylonL, pylonR, crossBar, pylonLampL, pylonLampR);

        // Fan stay cables
        for (const cz of [-160, -100, -45, 45, 100, 160]) {
          for (const cx of [-14, 14]) {
            const pTop = new THREE.Vector3(cx, 106, bz);
            const pBot = new THREE.Vector3(cx, 2, bz + cz);
            const len = pTop.distanceTo(pBot);
            const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, len, 4), steelMat);
            cable.position.copy(pTop).lerp(pBot, 0.5);
            cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pTop.clone().sub(pBot).normalize());
            bridge.add(cable);
          }
        }
      }
      // Glowing bridge street light strips
      const bridgeGlow = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.4, 910), hdrAmberMat);
      bridgeGlow.position.set(0, 1.9, 0);
      bridge.add(bridgeGlow);
      this.propsGroup.add(bridge);
    }

    // 4. Detailed Nimitz/Ford-Class Supercarrier (Pacific Horizon)
    if (envSpec.hasCarrier) {
      const carrier = new THREE.Group();
      carrier.position.set(1600, envSpec.waterLevel + 9, -1350);

      // Flared hull + tapered bow
      const hullLower = new THREE.Mesh(new THREE.BoxGeometry(42, 16, 300), steelMat);
      hullLower.position.y = -1;
      const hullFlare = new THREE.Mesh(new THREE.BoxGeometry(58, 7, 290), steelMat);
      hullFlare.position.y = 7.5;
      const bow = new THREE.Mesh(new THREE.ConeGeometry(28, 62, 6), steelMat);
      bow.rotation.x = -Math.PI / 2;
      bow.scale.set(1.05, 1.0, 0.44);
      bow.position.set(0, 2.5, -172);

      // Flight deck with custom non-skid carrier texture + PBR
      const carrierDeckMat = new THREE.MeshStandardMaterial({
        map: this.createCarrierDeckTexture(),
        normalMap: aspNorm ?? null,
        roughnessMap: aspRough ?? null,
        aoMap: aspAo ?? null,
        roughness: 0.72,
        metalness: 0.12,
        envMapIntensity: 0.65,
      });
      const deckMain = new THREE.Mesh(new THREE.BoxGeometry(68, 2.6, 342), carrierDeckMat);
      deckMain.position.y = 11.4;
      const cantedSponson = new THREE.Mesh(new THREE.BoxGeometry(28, 2.4, 210), carrierDeckMat);
      cantedSponson.position.set(-28, 11.3, 18);
      cantedSponson.rotation.y = -0.14;

      // Under-deck structural sponson brackets
      for (let sz = -130; sz <= 130; sz += 26) {
        const bracketL = new THREE.Mesh(new THREE.BoxGeometry(18, 3.2, 2.2), steelMat);
        bracketL.position.set(-34, 8.8, sz);
        bracketL.rotation.z = 0.35;
        const bracketR = new THREE.Mesh(new THREE.BoxGeometry(14, 3.2, 2.2), steelMat);
        bracketR.position.set(30, 8.8, sz);
        bracketR.rotation.z = -0.35;
        carrier.add(bracketL, bracketR);
      }

      // 4 Catapult shuttle tracks & raised Jet Blast Deflectors (JBDs)
      for (const [cx, cz] of [[-12, -108], [12, -108], [-22, -20], [2, -20]]) {
        const cat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 86), darkMetalMat);
        cat.position.set(cx, 12.75, cz);
        const jbd = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.4, 0.5), steelMat);
        jbd.position.set(cx, 13.6, cz + 46);
        jbd.rotation.x = -0.55;
        carrier.add(cat, jbd);
      }

      // 4 Arresting gear wires across canted landing zone
      for (let w = 0; w < 4; w++) {
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 34, 6), darkMetalMat);
        wire.rotation.z = Math.PI / 2;
        wire.rotation.y = -0.14;
        wire.position.set(-6, 12.8, 72 + w * 14);
        carrier.add(wire);
      }

      // 2 Deck-edge aircraft elevators
      for (const ez of [-45, 58]) {
        const elev = new THREE.Mesh(new THREE.BoxGeometry(18, 1.8, 22), steelMat);
        elev.position.set(40, 11.4, ez);
        carrier.add(elev);
      }

      // Deck-edge HDR perimeter lights & Optical Landing System ("meatball")
      for (let dz = -155; dz <= 155; dz += 22) {
        const dLampL = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 6), hdrAmberMat);
        dLampL.position.set(-34, 12.9, dz);
        const dLampR = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 6), hdrAmberMat);
        dLampR.position.set(34, 12.9, dz);
        carrier.add(dLampL, dLampR);
      }
      const olsStand = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.8, 1.2), darkMetalMat);
      olsStand.position.set(-38, 13.8, 35);
      const olsGlow = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.7, 0.4), hdrRedMat);
      olsGlow.position.set(-38, 14.0, 35.65);
      carrier.add(olsStand, olsGlow);

      // Multi-Tier Supercarrier Island Superstructure
      const island = new THREE.Group();
      island.position.set(27, 12.7, 24);
      const islandBase = new THREE.Mesh(new THREE.BoxGeometry(12, 16, 44), steelMat);
      islandBase.position.y = 8;
      const priFlyDeck = new THREE.Mesh(new THREE.BoxGeometry(14.5, 4.2, 26), steelMat);
      priFlyDeck.position.set(-1.0, 18, -4);
      const bridgeGlass = new THREE.Mesh(
        new THREE.BoxGeometry(14.9, 2.8, 22),
        new THREE.MeshStandardMaterial({
          color: '#1b2836',
          emissive: '#fbbf24',
          emissiveIntensity: 1.4,
          metalness: 0.85,
          roughness: 0.12,
        })
      );
      bridgeGlass.position.set(-1.0, 18.2, -4);
      // SPY Phased-Array Radar Panels
      for (const rz of [-14, 6]) {
        const spy = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.2, 4.2), darkMetalMat);
        spy.position.set(-6.2, 13, rz);
        island.add(spy);
      }
      // Lattice Mast + Rotating SPN Radar + Funnel Stack
      const mainMast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.1, 20, 8), steelMat);
      mainMast.position.set(0, 29, -2);
      const cRadar = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.2, 0.9), steelMat);
      cRadar.position.set(0, 38, -2);
      this.carrierRadar = cRadar;
      const cBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), hdrRedMat);
      cBeacon.position.set(0, 40.2, -2);
      const funnel = new THREE.Mesh(new THREE.BoxGeometry(8.5, 11, 13), steelMat);
      funnel.position.set(1.2, 21.5, 14);
      funnel.rotation.x = 0.12;
      island.add(islandBase, priFlyDeck, bridgeGlass, mainMast, cRadar, cBeacon, funnel);

      carrier.add(hullLower, hullFlare, bow, deckMain, cantedSponson, island);
      this.carrierGroup = carrier;
      this.propsGroup.add(carrier);
    }
  }

  getCollisionHeightAtScenePosition(sceneX: number, sceneZ: number): number {
    let groundY = this.terrain.getHeightAtScenePosition(sceneX, sceneZ);
    if (this.envSpec.hasOcean) {
      groundY = Math.max(groundY, this.envSpec.waterLevel);
    }
    if (this.carrierGroup) {
      const absX = sceneX + this.terrain.worldOriginOffset.x;
      const absZ = sceneZ + this.terrain.worldOriginOffset.z;
      if (Math.abs(absX - 1600) < 38 && Math.abs(absZ - -1350) < 172) {
        groundY = Math.max(groundY, this.envSpec.waterLevel + 21.7);
      }
    }
    return groundY;
  }

  applyWorldShift(dx: number, dz: number): void {
    this.propsGroup.position.x -= dx;
    this.propsGroup.position.z -= dz;
  }

  update(
    dt: number,
    elapsedTime: number,
    cameraPos: THREE.Vector3,
    aircraftPos: THREE.Vector3,
    sunDirection: THREE.Vector3,
    weather: WeatherStateParams
  ): void {
    this.skyDome.position.copy(cameraPos);

    // Smooth HDRI sky crossfade when transitioning weather
    if (this.hdriBlend < 1.0) {
      this.hdriBlend = Math.min(1.0, this.hdriBlend + dt * 0.55);
      this.skyUniforms.uHdriBlend.value = this.hdriBlend;
    }

    // Rotate tower & carrier surveillance radars + animate airfield windsock
    if (this.towerRadar) this.towerRadar.rotation.y += dt * 1.4;
    if (this.carrierRadar) this.carrierRadar.rotation.y += dt * 1.7;
    if (this.windsockGroup && this.windsockCloth) {
      this.windsockGroup.rotation.y = Math.sin(elapsedTime * 0.3) * 0.15;
      const sag = THREE.MathUtils.clamp(1.0 - weather.windSpeed / 36, 0.08, 0.85);
      this.windsockCloth.rotation.z = Math.PI * 0.5 + sag * 0.72 + Math.sin(elapsedTime * 7.5) * 0.06;
    }

    if (this.runwayMaterial) {
      this.runwayMaterial.roughness = THREE.MathUtils.lerp(0.82, 0.28, weather.rainIntensity);
    }
    this.wetRunwayUniforms.uCameraPos.value.copy(cameraPos);

    const zenithCol = new THREE.Color(this.envSpec.palette.skyZenith);
    const horizonCol = new THREE.Color(this.envSpec.palette.skyHorizon);
    if (weather.starIntensity > 0.3) {
      zenithCol.lerp(new THREE.Color('#040812'), weather.starIntensity);
      horizonCol.lerp(new THREE.Color('#0e1a2c'), weather.starIntensity);
    }
    if (weather.cloudDarkness > 0.35) {
      zenithCol.lerp(new THREE.Color('#252f3d'), weather.cloudDarkness * 0.7);
      horizonCol.lerp(new THREE.Color(...weather.fogColor), weather.cloudDarkness * 0.75);
    }

    this.skyUniforms.uSunDirection.value.copy(sunDirection);
    this.skyUniforms.uSunColor.value.set(...weather.sunColor);
    this.skyUniforms.uSkyZenith.value.set(zenithCol.r, zenithCol.g, zenithCol.b);
    this.skyUniforms.uSkyHorizon.value.set(horizonCol.r, horizonCol.g, horizonCol.b);
    this.skyUniforms.uStarIntensity.value = weather.starIntensity;
    this.skyUniforms.uOvercast.value = weather.cloudDarkness;
    this.skyUniforms.uTime.value = elapsedTime;
    this.skyUniforms.uHdriExposure.value = weather.starIntensity > 0.4 ? 1.15 : 0.92;
    this.skyUniforms.uHdriAzimuthOffset.value = (weather.sunAzimuthDeg - 135) / 360;

    if (this.oceanMesh.visible) {
      this.oceanMesh.position.x = Math.round(cameraPos.x / 200) * 200;
      this.oceanMesh.position.z = Math.round(cameraPos.z / 200) * 200;
      this.oceanUniforms.uTime.value = elapsedTime;
      this.oceanUniforms.uSunDirection.value.copy(sunDirection);
      this.oceanUniforms.uSunColor.value.set(...weather.sunColor);
      this.oceanUniforms.uSkyZenith.value.set(zenithCol.r, zenithCol.g, zenithCol.b);
      this.oceanUniforms.uSkyHorizon.value.set(horizonCol.r, horizonCol.g, horizonCol.b);
      this.oceanUniforms.uFogColor.value.set(...weather.fogColor);
      this.oceanUniforms.uFogDensity.value = weather.fogDensity;
      this.oceanUniforms.uCameraPos.value.copy(cameraPos);
      this.oceanUniforms.uWaveScale.value = 0.8 + weather.windSpeed * 0.04;
    }

    this.terrain.update(elapsedTime, cameraPos, aircraftPos, sunDirection, weather);
  }

  dispose(): void {
    this.clearProps();
    this.planarReflector.dispose();
    this.terrain.dispose(this.scene);
    this.scene.remove(this.skyDome, this.oceanMesh, this.propsGroup);
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.oceanMesh.geometry.dispose();
    (this.oceanMesh.material as THREE.Material).dispose();
  }
}
