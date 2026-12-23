import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import skyVert from '../shaders/sky.vert.glsl?raw';
import skyFrag from '../shaders/sky.frag.glsl?raw';
import oceanVert from '../shaders/ocean.vert.glsl?raw';
import oceanFrag from '../shaders/ocean.frag.glsl?raw';
import type { AssetManager } from '../core/AssetManager.ts';
import type { RenderingEngine } from '../core/RenderingEngine.ts';
import type { EnvironmentSpec, WeatherId, WeatherStateParams } from '../types/environment.ts';
import type { GraphicsSettings } from '../types/settings.ts';
import { TerrainStreamingSystem } from './TerrainStreamingSystem.ts';
import { sampleTerrainHeight } from './terrainHeight.ts';

export class EnvironmentManager {
  public readonly terrain: TerrainStreamingSystem;
  private skyDome: THREE.Mesh;
  private skyUniforms: {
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

  private propsGroup = new THREE.Group();
  private propsBuildGeneration = 0;
  private runwayMaterial: THREE.MeshStandardMaterial | null = null;
  private carrierGroup: THREE.Group | null = null;
  private envSpec: EnvironmentSpec;
  private activeWeatherId: WeatherId;

  constructor(
    private scene: THREE.Scene,
    envSpec: EnvironmentSpec,
    private assets: AssetManager,
    private rendering: RenderingEngine,
    graphics: GraphicsSettings
  ) {
    this.envSpec = envSpec;
    this.activeWeatherId = envSpec.defaultWeather;
    this.terrain = new TerrainStreamingSystem(scene, envSpec, assets, graphics);

    const placeholderTex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    placeholderTex.needsUpdate = true;

    this.skyUniforms = {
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

    const oceanGeo = new THREE.PlaneGeometry(24000, 24000, 96, 96);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.ShaderMaterial({
      vertexShader: oceanVert,
      fragmentShader: oceanFrag,
      uniforms: this.oceanUniforms,
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.visible = envSpec.hasOcean;
    this.oceanMesh.position.y = envSpec.waterLevel;
    scene.add(this.oceanMesh);

    scene.add(this.propsGroup);
    void this.loadSkyAndWaterAssets(graphics.textureTier, envSpec.defaultWeather);
    void this.buildEnvironmentLandmarkProps(envSpec, graphics);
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

  async applyWeatherHDRI(weatherId: WeatherId): Promise<void> {
    this.activeWeatherId = weatherId;
    try {
      const hdrTex = await this.assets.loadHDRI(this.getHdriPath(weatherId));
      this.rendering.applyEnvironmentFromEquirect(hdrTex, this.scene, 0.76);
    } catch {
      this.rendering.applyFlightSkyEnvironment(
        this.scene,
        this.envSpec.palette.skyZenith,
        this.envSpec.palette.skyHorizon,
        [1.0, 0.9, 0.78]
      );
    }
  }

  private async loadSkyAndWaterAssets(tier: '1k' | '2k', weatherId: WeatherId): Promise<void> {
    try {
      const skyPath =
        tier === '2k'
          ? './assets/textures/sky/equirect_sky_4k.jpg'
          : './assets/textures/sky/equirect_sky_2k.jpg';
      const [skyTex, waveNorm] = await Promise.all([
        this.assets.loadTexture(skyPath, { repeat: false, srgb: true }),
        this.assets.loadTexture(`./assets/textures/pbr/ocean_wave/${tier}/normal.png`, {
          repeat: true,
          srgb: false,
        }),
      ]);
      skyTex.mapping = THREE.EquirectangularReflectionMapping;
      this.skyUniforms.uSkyPanorama.value = skyTex;
      this.skyUniforms.uHasPanorama.value = 1;
      this.oceanUniforms.uWaveNormal.value = waveNorm;
    } catch {
      // Procedural atmospheric scattering remains active
    }
    await this.applyWeatherHDRI(weatherId);
  }

  setEnvironment(envSpec: EnvironmentSpec, graphics: GraphicsSettings): void {
    this.envSpec = envSpec;
    this.terrain.setEnvironment(envSpec);
    this.oceanMesh.visible = envSpec.hasOcean;
    this.oceanMesh.position.y = envSpec.waterLevel;
    this.propsGroup.position.set(0, 0, 0);
    void this.applyWeatherHDRI(envSpec.defaultWeather);
    void this.buildEnvironmentLandmarkProps(envSpec, graphics);
  }

  applyGraphicsSettings(graphics: GraphicsSettings): void {
    this.terrain.applyGraphicsSettings(graphics);
    void this.loadSkyAndWaterAssets(graphics.textureTier, this.activeWeatherId);
    void this.buildEnvironmentLandmarkProps(this.envSpec, graphics);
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
    this.carrierGroup = null;
  }

  private createRunwayMarkingsDecal(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 2048;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 512, 2048);

    // Subtle weathered tire skid marks at both touchdown aiming zones
    for (const tzY of [280, 1768]) {
      for (let s = 0; s < 14; s++) {
        const sx = 210 + (s % 7) * 14 + Math.sin(s * 3.1) * 4;
        const grad = ctx.createLinearGradient(0, tzY - 120, 0, tzY + 120);
        grad.addColorStop(0, 'rgba(15,17,20,0)');
        grad.addColorStop(0.5, 'rgba(15,17,20,0.45)');
        grad.addColorStop(1, 'rgba(15,17,20,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(sx, tzY - 120, 5, 240);
      }
    }

    // Crisp side edge lines
    ctx.fillStyle = 'rgba(232, 236, 240, 0.85)';
    ctx.fillRect(26, 24, 8, 2000);
    ctx.fillRect(478, 24, 8, 2000);

    // Dashed centerline
    for (let y = 180; y < 1870; y += 90) {
      ctx.fillRect(250, y, 12, 46);
    }

    // Piano-key threshold markings & aiming bars
    for (const yBase of [34, 1954]) {
      for (let i = 0; i < 8; i++) {
        if (i === 3 || i === 4) continue;
        ctx.fillRect(54 + i * 54, yBase, 24, 60);
      }
    }
    // Aiming point blocks
    for (const yAim of [230, 1775]) {
      ctx.fillRect(156, yAim, 26, 44);
      ctx.fillRect(330, yAim, 26, 44);
    }

    // Runway numbers 09 / 27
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
        graphics.preset === 'LOW' ? 320 : graphics.preset === 'MEDIUM' ? 820 : 1650;

      for (let spIdx = 0; spIdx < treeUrls.length; spIdx++) {
        try {
          const gltf = await this.assets.loadGLB(treeUrls[spIdx]);
          if (gen !== this.propsBuildGeneration) return;
          const subMeshes: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
          gltf.scene.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(gltf.scene);
          const h = Math.max(1, box.max.y - box.min.y);
          const normScale = 16.0 / h; // Normalize real tree asset to realistic ~16m alpine pine height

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

            // Slope check so trees don't grow on sheer vertical granite cliffs
            const hx = sampleTerrainHeight(x + 12, z, envSpec.id, envSpec.terrainAmplitude, envSpec.terrainFrequency);
            const hz = sampleTerrainHeight(x, z + 12, envSpec.id, envSpec.terrainAmplitude, envSpec.terrainFrequency);
            const slope = Math.hypot(hx - y, hz - y) / 12;
            if (slope > 0.72) continue;

            const sc = 0.72 + ((seed * 19) % 100) / 110;
            dummy.position.set(x, y - 0.8, z);
            dummy.rotation.set(0, (seed % 360) * (Math.PI / 180), 0);
            dummy.scale.set(sc, sc * (0.88 + (seed % 25) / 80), sc);
            dummy.updateMatrix();
            transforms.push(dummy.matrix.clone());
          }

          for (const sub of subMeshes) {
            const inst = new THREE.InstancedMesh(sub.geo, sub.mat, transforms.length);
            for (let k = 0; k < transforms.length; k++) {
              inst.setMatrixAt(k, transforms[k]);
            }
            inst.instanceMatrix.needsUpdate = true;
            inst.castShadow = graphics.shadowQuality !== 'off';
            inst.receiveShadow = true;
            this.propsGroup.add(inst);
          }
        } catch (err) {
          console.warn(`[ENV] Failed to load 3D vegetation asset ${treeUrls[spIdx]}:`, err);
        }
      }
    }

    // Real 3D Photogrammetry Boulders along ridges & riverbanks (1280-tri LOD)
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

      const boulderCount = graphics.preset === 'LOW' ? 90 : 220;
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

    // 1. Realistic Airport Environment (PolyHaven Asphalt PBR + Markings Decal + Concrete Apron + Steel Hangars)
    const [ax, ay, az] = envSpec.airfieldPosition;
    const airfield = new THREE.Group();
    airfield.position.set(ax, ay + 0.15, az);

    const tier = graphics.textureTier;
    const aspBase = `./assets/textures/pbr/runway_asphalt/${tier}`;
    const concBase = `./assets/textures/pbr/hangar_concrete/${tier}`;
    const steelBase = `./assets/textures/pbr/industrial_steel/${tier}`;

    const [aspAlb, aspNorm, aspRough, aspAo, concAlb, concNorm, steelAlb, steelNorm] =
      await Promise.all([
        this.assets.loadTexture(`${aspBase}/albedo.jpg`, { repeat: true, srgb: true }).catch(() => null),
        this.assets.loadTexture(`${aspBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${aspBase}/roughness.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${aspBase}/ao.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${concBase}/albedo.jpg`, { repeat: true, srgb: true }).catch(() => null),
        this.assets.loadTexture(`${concBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${steelBase}/albedo.jpg`, { repeat: true, srgb: true }).catch(() => null),
        this.assets.loadTexture(`${steelBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
      ]);
    if (gen !== this.propsBuildGeneration) return;

    for (const t of [aspAlb, aspNorm, aspRough, aspAo]) {
      t?.repeat.set(4, 48);
    }
    for (const t of [concAlb, concNorm]) {
      t?.repeat.set(8, 18);
    }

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

    // Runway paint & tire skid decal overlay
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
    markingsOverlay.position.y = 0.24;
    markingsOverlay.receiveShadow = true;
    airfield.add(markingsOverlay);

    // Concrete Taxiway & Aircraft Parking Apron beside runway
    const apronMat = new THREE.MeshStandardMaterial({
      map: concAlb ?? null,
      normalMap: concNorm ?? null,
      color: '#c0c5cc',
      roughness: 0.86,
      metalness: 0.03,
      envMapIntensity: 0.55,
    });
    const apron = new THREE.Mesh(new THREE.BoxGeometry(110, 0.35, 360), apronMat);
    apron.position.set(105, 0, 40);
    apron.receiveShadow = true;
    const taxiA = new THREE.Mesh(new THREE.BoxGeometry(45, 0.36, 28), apronMat);
    taxiA.position.set(48, 0, -90);
    const taxiB = new THREE.Mesh(new THREE.BoxGeometry(45, 0.36, 28), apronMat);
    taxiB.position.set(48, 0, 170);
    airfield.add(apron, taxiA, taxiB);

    // Runway edge lights & PAPI approach lights (subtle warm white/amber/red)
    const dummy = new THREE.Object3D();
    const bulbGeo = new THREE.BoxGeometry(0.8, 0.6, 0.8);
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#fef3c7' });
    const edgeLights = new THREE.InstancedMesh(bulbGeo, bulbMat, 48);
    let idx = 0;
    for (let i = 0; i < 22; i++) {
      const z = -780 + i * 74;
      dummy.position.set(-33, 0.45, z);
      dummy.updateMatrix();
      edgeLights.setMatrixAt(idx++, dummy.matrix);
      dummy.position.set(33, 0.45, z);
      dummy.updateMatrix();
      edgeLights.setMatrixAt(idx++, dummy.matrix);
    }
    edgeLights.count = idx;
    airfield.add(edgeLights);

    for (let p = 0; p < 4; p++) {
      const papi = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 0.8, 1.2),
        new THREE.MeshBasicMaterial({ color: p < 2 ? '#ef4444' : '#f8fafc' })
      );
      papi.position.set(-42 - p * 4.5, 0.5, 520);
      airfield.add(papi);
    }

    // Control Tower & Steel Hardened Aircraft Shelters
    const steelMat = new THREE.MeshStandardMaterial({
      map: steelAlb ?? null,
      normalMap: steelNorm ?? null,
      color: '#8f98a3',
      metalness: 0.62,
      roughness: 0.56,
    });
    const towerStem = new THREE.Mesh(new THREE.BoxGeometry(11, 34, 11), apronMat);
    towerStem.position.set(132, 17, -95);
    const towerCab = new THREE.Mesh(
      new THREE.CylinderGeometry(9.5, 7.5, 7.5, 8),
      new THREE.MeshStandardMaterial({
        color: '#22303c',
        emissive: '#fbbf24',
        emissiveIntensity: 0.35,
        metalness: 0.6,
        roughness: 0.18,
      })
    );
    towerCab.position.set(132, 37, -95);
    const shelterGeo = new THREE.CylinderGeometry(16, 16, 36, 12, 1, false, 0, Math.PI);
    shelterGeo.rotateZ(Math.PI / 2);
    shelterGeo.rotateY(Math.PI / 2);
    for (const sz of [10, 75, 140]) {
      const hasDome = new THREE.Mesh(shelterGeo, steelMat);
      hasDome.position.set(138, 0, sz);
      airfield.add(hasDome);
    }
    airfield.add(towerStem, towerCab);
    this.propsGroup.add(airfield);

    // 2. Wait once for real-world DEM heightmap so forests & boulders build cleanly without double-spawning
    await this.terrain.whenDemReady(1600);
    if (gen !== this.propsBuildGeneration) return;
    await this.populateRealVegetationAndRocks(envSpec, graphics, gen);
    if (gen !== this.propsBuildGeneration) return;

    // 3. Multi-Tier Stepped Skyscrapers (Midnight City)
    if (envSpec.hasCityGrid) {
      const bCount = graphics.preset === 'LOW' ? 320 : 620;
      const tier1 = new THREE.BoxGeometry(1, 0.65, 1);
      tier1.translate(0, 0.325, 0);
      const tier2 = new THREE.BoxGeometry(0.68, 0.25, 0.68);
      tier2.translate(0, 0.775, 0);
      const spire = new THREE.BoxGeometry(0.14, 0.14, 0.14);
      spire.translate(0, 0.95, 0);
      const bGeo = mergeGeometries([tier1, tier2, spire]);
      tier1.dispose();
      tier2.dispose();
      spire.dispose();

      let facadeAlb: THREE.Texture | undefined;
      let facadeEmissive: THREE.Texture | undefined;
      try {
        [facadeAlb, facadeEmissive] = await Promise.all([
          this.assets.loadTexture(`./assets/textures/pbr/building_facade/${tier}/albedo.jpg`, {
            repeat: true,
            srgb: true,
          }),
          this.assets.loadTexture(`./assets/textures/pbr/building_facade/${tier}/emissive.png`, {
            repeat: true,
            srgb: true,
          }),
        ]);
      } catch {
        // fallback
      }
      if (gen !== this.propsBuildGeneration) return;
      const bMat = new THREE.MeshStandardMaterial({
        map: facadeAlb ?? null,
        emissiveMap: facadeEmissive ?? null,
        emissive: new THREE.Color('#ffe0ad'),
        emissiveIntensity: 1.5,
        roughness: 0.32,
        metalness: 0.75,
      });
      const buildings = new THREE.InstancedMesh(bGeo, bMat, bCount);
      let placed = 0;
      for (let gx = -13; gx <= 13 && placed < bCount; gx++) {
        for (let gz = -19; gz <= 11 && placed < bCount; gz++) {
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
          const h = 55 + downtownFactor * (145 + (Math.abs(gx * 41 + gz * 29) % 165));
          const w = 36 + (Math.abs(gx + gz) % 3) * 18;
          dummy.position.set(wx, y - 2, wz);
          dummy.rotation.set(0, ((gx + gz) % 2) * 0.12, 0);
          dummy.scale.set(w, h, w);
          dummy.updateMatrix();
          buildings.setMatrixAt(placed++, dummy.matrix);
        }
      }
      buildings.count = placed;
      buildings.instanceMatrix.needsUpdate = true;
      this.propsGroup.add(buildings);
    }

    // 4. Offshore Aircraft Carrier Strike Platform (Pacific Horizon)
    if (envSpec.hasCarrier) {
      const carrier = new THREE.Group();
      carrier.position.set(1600, envSpec.waterLevel + 9, -1350);

      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(42, 18, 310),
        steelMat
      );
      const bow = new THREE.Mesh(new THREE.ConeGeometry(28, 52, 4), steelMat);
      bow.rotation.x = -Math.PI / 2;
      bow.rotation.z = Math.PI / 4;
      bow.scale.set(1.0, 1.0, 0.45);
      bow.position.set(0, 2, -165);

      const deck = new THREE.Mesh(new THREE.BoxGeometry(68, 2.5, 336), runwayMat);
      deck.position.y = 10;

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 0.2, 290),
        new THREE.MeshBasicMaterial({ color: '#f8fafc' })
      );
      stripe.position.set(-4, 11.4, 8);
      stripe.rotation.y = -0.14;

      const foulLeft = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.2, 290),
        new THREE.MeshBasicMaterial({ color: '#f59e0b' })
      );
      foulLeft.position.set(-22, 11.4, 8);
      foulLeft.rotation.y = -0.14;

      const islandBase = new THREE.Mesh(new THREE.BoxGeometry(12, 22, 42), steelMat);
      islandBase.position.set(25, 22, 16);
      const bridgeGlass = new THREE.Mesh(
        new THREE.BoxGeometry(12.6, 3.2, 22),
        new THREE.MeshStandardMaterial({
          color: '#1e293b',
          emissive: '#fbbf24',
          emissiveIntensity: 0.35,
          metalness: 0.85,
          roughness: 0.12,
        })
      );
      bridgeGlass.position.set(25, 30, 12);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.8, 18, 8), steelMat);
      mast.position.set(25, 42, 18);

      carrier.add(hull, bow, deck, stripe, foulLeft, islandBase, bridgeGlass, mast);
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
      if (Math.abs(absX - 1600) < 34 && Math.abs(absZ - -1350) < 168) {
        groundY = Math.max(groundY, this.envSpec.waterLevel + 20.5);
      }
    }
    return groundY;
  }

  applyWorldShift(dx: number, dz: number): void {
    this.propsGroup.position.x -= dx;
    this.propsGroup.position.z -= dz;
  }

  update(
    elapsedTime: number,
    cameraPos: THREE.Vector3,
    aircraftPos: THREE.Vector3,
    sunDirection: THREE.Vector3,
    weather: WeatherStateParams
  ): void {
    this.skyDome.position.copy(cameraPos);

    if (this.runwayMaterial) {
      // Controlled wet asphalt roughness during rain (never turning entire runway into a mirror)
      this.runwayMaterial.roughness = THREE.MathUtils.lerp(0.82, 0.34, weather.rainIntensity);
    }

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
    this.terrain.dispose(this.scene);
    this.scene.remove(this.skyDome, this.oceanMesh, this.propsGroup);
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.oceanMesh.geometry.dispose();
    (this.oceanMesh.material as THREE.Material).dispose();
  }
}
