import * as THREE from 'three';
import { AIRCRAFT_CATALOG } from '../config/aircraftCatalog.ts';
import type { AssetManager } from '../core/AssetManager.ts';
import type { AircraftId, AircraftLivery, AircraftSpec } from '../types/aircraft.ts';
import type { GraphicsSettings } from '../types/settings.ts';
import heatHazeVert from '../shaders/heatHaze.vert.glsl?raw';
import heatHazeFrag from '../shaders/heatHaze.frag.glsl?raw';

export class AircraftModelLoadError extends Error {
  constructor(
    public readonly aircraftId: AircraftId,
    public readonly glbPath: string,
    public readonly causeError: unknown
  ) {
    const detail = causeError instanceof Error ? causeError.message : String(causeError);
    super(
      `Failed to load 3D aircraft model for "${aircraftId}" at "${glbPath}". Ensure the GLB file exists and is valid glTF 2.0 binary (${detail}).`
    );
    this.name = 'AircraftModelLoadError';
  }
}

export interface LoadedAircraftRig {
  spec: AircraftSpec;
  root: THREE.Group;
  lodGroups: {
    lod0: THREE.Object3D | null;
    lod1: THREE.Object3D | null;
    lod2: THREE.Object3D | null;
    lod3: THREE.Object3D | null;
    collision: THREE.Object3D | null;
  };
  parts: {
    canopy: THREE.Object3D | null;
    canopyHinge: THREE.Group | null;
    cockpit: THREE.Object3D | null;
    gearFront: THREE.Object3D | null;
    gearLeft: THREE.Object3D | null;
    gearRight: THREE.Object3D | null;
    gearDownMeshes: THREE.Object3D[];
    gearUpMeshes: THREE.Object3D[];
    landingLightMeshes: THREE.Object3D[];
    csLeft: THREE.Object3D | null;
    csRight: THREE.Object3D | null;
    navLights: THREE.Object3D | null;
  };
  mixer: THREE.AnimationMixer;
  clips: Record<string, THREE.AnimationAction>;
  afterburnerUniforms: {
    uTime: { value: number };
    uThrottle: { value: number };
    uBoost: { value: number };
  };
  afterburnerMeshes: THREE.Mesh[];
  navPointLights: THREE.PointLight[];
  navBulbMeshes: { mesh: THREE.Mesh; baseColor: THREE.Color }[];
  primaryMaterials: THREE.MeshStandardMaterial[];
  secondaryMaterials: THREE.MeshStandardMaterial[];
  airframeMaterials: {
    mat: THREE.MeshPhysicalMaterial;
    baseRoughness: number;
    baseEnv: number;
    baseClearcoat: number;
    baseClearcoatRoughness: number;
  }[];
  hasExternalEmbeddedMaterials: boolean;
}

export class AircraftAssetManager {
  private assets: AssetManager;
  private loadedHistory: AircraftId[] = [];
  private aircraftTextures = new Map<
    AircraftId,
    {
      albedo: THREE.Texture;
      normal: THREE.Texture;
      roughness: THREE.Texture;
      metallic: THREE.Texture;
      emissive: THREE.Texture;
    }
  >();

  constructor(assets: AssetManager) {
    this.assets = assets;
  }

  async ensureAircraftPBR(aircraftId: AircraftId): Promise<void> {
    if (this.aircraftTextures.has(aircraftId)) return;
    const base = `./assets/textures/aircraft/${aircraftId}`;
    try {
      const [albedo, normal, roughness, metallic, emissive] = await Promise.all([
        this.assets.loadTexture(`${base}/albedo.jpg`, { repeat: false, srgb: true, flipY: false }),
        this.assets.loadTexture(`${base}/normal.png`, { repeat: false, srgb: false, flipY: false }),
        this.assets.loadTexture(`${base}/roughness.png`, { repeat: false, srgb: false, flipY: false }),
        this.assets.loadTexture(`${base}/metallic.png`, { repeat: false, srgb: false, flipY: false }),
        this.assets.loadTexture(`${base}/emissive.png`, { repeat: false, srgb: true, flipY: false }),
      ]);
      this.aircraftTextures.set(aircraftId, { albedo, normal, roughness, metallic, emissive });
    } catch {
      // Optional texture set
    }
  }

  async buildAircraftRig(
    aircraftId: AircraftId,
    liveryId: string | undefined,
    graphics: GraphicsSettings,
    options: { isOpponent?: boolean } = {}
  ): Promise<LoadedAircraftRig> {
    const spec = AIRCRAFT_CATALOG[aircraftId];

    let gltf;
    try {
      gltf = await this.assets.loadGLB(spec.glbPath);
    } catch (err) {
      // Strict error propagation: never silently replace a missing real GLB with primitive geometry
      throw new AircraftModelLoadError(aircraftId, spec.glbPath, err);
    }

    if (!this.loadedHistory.includes(aircraftId)) {
      this.loadedHistory.push(aircraftId);
      if (this.loadedHistory.length > 3) {
        const oldest = this.loadedHistory.shift();
        if (oldest && oldest !== aircraftId) {
          this.assets.releaseGLB(AIRCRAFT_CATALOG[oldest].glbPath);
        }
      }
    }

    const clonedRoot = gltf.scene.clone(true);

    // Inspect mesh count, triangle count, materials & bounding dimensions
    let meshCount = 0;
    let triangleCount = 0;
    let hasEmbeddedTextures = false;
    const matNames = new Set<string>();

    clonedRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      meshCount += 1;
      const idxCount = obj.geometry.index?.count ?? obj.geometry.attributes.position?.count ?? 0;
      triangleCount += Math.floor(idxCount / 3);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        matNames.add(m.name || 'unnamed');
        if (m instanceof THREE.MeshStandardMaterial && (m.map || m.normalMap || m.roughnessMap)) {
          hasEmbeddedTextures = true;
        }
      }
    });

    // 1. Detect nose-to-tail axis and direction geometrically so nose always points along -Z
    clonedRoot.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(clonedRoot);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const xLongest = rawSize.x > rawSize.z * 1.15;
    const yawAlign = this.detectForwardYaw(clonedRoot, rawBox, xLongest);

    const modelPivot = new THREE.Group();
    modelPivot.name = `aircraft_pivot_${aircraftId}`;
    clonedRoot.rotation.y = yawAlign;
    modelPivot.add(clonedRoot);
    modelPivot.updateMatrixWorld(true);

    // 2. Normalize scale uniformly to real-world dimensions without distorting proportions
    const orientedBox = new THREE.Box3().setFromObject(modelPivot);
    const orientedSize = orientedBox.getSize(new THREE.Vector3());
    const targetLengthMap: Record<AircraftId, number> = {
      f22: 18.9,
      rafale: 15.27,
      su57: 20.1,
      f35: 15.67,
      tejas: 13.2,
      su30mki: 21.9,
    };
    const targetLengthM = targetLengthMap[aircraftId] ?? 18.9;
    const longestHoriz = Math.max(orientedSize.z, orientedSize.x, 0.001);
    if (Math.abs(longestHoriz - targetLengthM) > 0.5) {
      modelPivot.scale.setScalar(targetLengthM / longestHoriz);
      modelPivot.updateMatrixWorld(true);
    }

    // 3. Center horizontally and ground landing gear tires cleanly at y = -1.65m (hangar floor / runway contact)
    const finalBox = new THREE.Box3().setFromObject(modelPivot);
    const size = finalBox.getSize(new THREE.Vector3());
    const center = finalBox.getCenter(new THREE.Vector3());
    modelPivot.position.x -= center.x;
    modelPivot.position.z -= center.z;
    modelPivot.position.y -= finalBox.min.y + 1.65;
    modelPivot.updateMatrixWorld(true);

    console.info(
      `[AIRCRAFT AUDIT] ${spec.name} (${spec.glbPath}) | meshes=${meshCount} | tris=${triangleCount.toLocaleString()} | size=${size.x.toFixed(2)}x${size.y.toFixed(2)}x${size.z.toFixed(2)}m | yaw=${THREE.MathUtils.radToDeg(yawAlign).toFixed(0)}deg | anims=${gltf.animations.length} | mats=[${[...matNames].join(', ')}]`
    );

    const rigRoot = new THREE.Group();
    rigRoot.name = `aircraft_${aircraftId}`;
    rigRoot.add(modelPivot);

    const lod0 = clonedRoot.getObjectByName('LOD0') ?? null;
    const lod1 = clonedRoot.getObjectByName('LOD1') ?? null;
    const lod2 = clonedRoot.getObjectByName('LOD2') ?? null;
    const lod3 = clonedRoot.getObjectByName('LOD3') ?? null;
    const collision = clonedRoot.getObjectByName('collision_mesh') ?? null;
    if (collision) collision.visible = false;

    const hasExplicitLODs = Boolean(lod0 || lod1 || lod2 || lod3);
    if (hasExplicitLODs) {
      const initialLod = options.isOpponent ? (lod2 ?? lod0) : (lod0 ?? lod1);
      for (const grp of [lod0, lod1, lod2, lod3]) {
        if (grp) grp.visible = grp === initialLod;
      }
    }

    const primaryMaterials: THREE.MeshStandardMaterial[] = [];
    const secondaryMaterials: THREE.MeshStandardMaterial[] = [];
    const airframeMaterials: {
      mat: THREE.MeshPhysicalMaterial;
      baseRoughness: number;
      baseEnv: number;
      baseClearcoat: number;
      baseClearcoatRoughness: number;
    }[] = [];

    if (!hasEmbeddedTextures) {
      await this.ensureAircraftPBR(aircraftId);
    }
    const pbrSet = this.aircraftTextures.get(aircraftId);

    clonedRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = !options.isOpponent && graphics.shadowQuality !== 'off';
      obj.receiveShadow = !options.isOpponent;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = mats.map((mat) => {
        if (!(mat instanceof THREE.MeshStandardMaterial)) return mat;
        const clonedMat = new THREE.MeshPhysicalMaterial();
        THREE.MeshStandardMaterial.prototype.copy.call(clonedMat, mat);
        clonedMat.name = mat.name;

        // Preserve original high-quality GLB materials & textures untouched when present
        if (hasEmbeddedTextures) {
          for (const t of [clonedMat.map, clonedMat.normalMap, clonedMat.roughnessMap, clonedMat.metalnessMap, clonedMat.aoMap]) {
            if (t) t.anisotropy = Math.max(t.anisotropy, this.assets.maxAnisotropy);
          }
          if (clonedMat.map) clonedMat.map.colorSpace = THREE.SRGBColorSpace;
          if (clonedMat.emissiveMap) clonedMat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
          if (clonedMat.normalMap) clonedMat.normalMap.colorSpace = THREE.NoColorSpace;
          if (clonedMat.roughnessMap) clonedMat.roughnessMap.colorSpace = THREE.NoColorSpace;
          if (clonedMat.metalnessMap) clonedMat.metalnessMap.colorSpace = THREE.NoColorSpace;
          if (clonedMat.aoMap) {
            clonedMat.aoMap.colorSpace = THREE.NoColorSpace;
            clonedMat.aoMap.channel = 0;
          }

          const isBlendedGlass = clonedMat.transparent || clonedMat.opacity < 0.99;
          if (isBlendedGlass) {
            clonedMat.transparent = true;
            clonedMat.depthWrite = false;
            clonedMat.envMapIntensity = 1.55;
            clonedMat.clearcoat = options.isOpponent ? 0.0 : 1.0;
            clonedMat.clearcoatRoughness = 0.04;
            clonedMat.ior = 1.52;
            clonedMat.reflectivity = 0.92;
          } else {
            clonedMat.envMapIntensity = 0.92;
            if (/hud|light|emissive/i.test(clonedMat.name)) {
              clonedMat.emissiveIntensity = Math.max(clonedMat.emissiveIntensity, 2.4);
            } else {
              const isDarkTire = /tire|rubber|wheel/i.test(clonedMat.name);
              clonedMat.clearcoat = options.isOpponent || isDarkTire ? 0.0 : 0.28;
              clonedMat.clearcoatRoughness = isDarkTire ? 0.8 : 0.22;
              airframeMaterials.push({
                mat: clonedMat,
                baseRoughness: clonedMat.roughness,
                baseEnv: clonedMat.envMapIntensity,
                baseClearcoat: clonedMat.clearcoat,
                baseClearcoatRoughness: clonedMat.clearcoatRoughness,
              });
            }
          }
          return clonedMat;
        }

        if (clonedMat.name === 'airframe_primary') {
          if (pbrSet) {
            clonedMat.map = pbrSet.albedo;
            clonedMat.normalMap = pbrSet.normal;
            clonedMat.roughnessMap = pbrSet.roughness;
            clonedMat.metalnessMap = pbrSet.metallic;
            clonedMat.emissiveMap = pbrSet.emissive;
            clonedMat.emissive = new THREE.Color('#ffffff');
            clonedMat.emissiveIntensity = 0.65;
            clonedMat.color.set('#ffffff');
          }
          clonedMat.normalScale = new THREE.Vector2(0.75, 0.75);
          clonedMat.envMapIntensity = 0.92;
          clonedMat.clearcoat = 0.30;
          clonedMat.clearcoatRoughness = 0.22;
          primaryMaterials.push(clonedMat);
          airframeMaterials.push({
            mat: clonedMat,
            baseRoughness: clonedMat.roughness,
            baseEnv: clonedMat.envMapIntensity,
            baseClearcoat: clonedMat.clearcoat,
            baseClearcoatRoughness: clonedMat.clearcoatRoughness,
          });
        } else if (clonedMat.name === 'airframe_secondary') {
          if (pbrSet) clonedMat.normalMap = pbrSet.normal;
          clonedMat.normalScale = new THREE.Vector2(0.5, 0.5);
          clonedMat.envMapIntensity = 0.85;
          clonedMat.clearcoat = 0.22;
          clonedMat.clearcoatRoughness = 0.28;
          secondaryMaterials.push(clonedMat);
        } else if (clonedMat.name === 'canopy_glass') {
          clonedMat.transparent = true;
          clonedMat.depthWrite = false;
          clonedMat.envMapIntensity = 1.6;
          clonedMat.roughness = 0.04;
          clonedMat.metalness = 0.15;
          clonedMat.clearcoat = 1.0;
          clonedMat.clearcoatRoughness = 0.03;
          clonedMat.ior = 1.52;
        }
        return clonedMat;
      });
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
    });

    const activeSource = lod0 ?? clonedRoot;
    const gearDownMeshes: THREE.Object3D[] = [];
    const gearUpMeshes: THREE.Object3D[] = [];
    const landingLightMeshes: THREE.Object3D[] = [];
    for (const n of ['F-22-landingOn_6', 'F-22-landingOnLight_7', 'F-35-landingOn_6', 'F-35-landingOnLight_7']) {
      const obj = activeSource.getObjectByName(n);
      if (obj) {
        gearDownMeshes.push(obj);
        if (n.includes('Light')) landingLightMeshes.push(obj);
      }
    }
    for (const n of ['F-22-landingOff_5', 'F-35-landingOff_5']) {
      const offObj = activeSource.getObjectByName(n);
      if (offObj) gearUpMeshes.push(offObj);
    }

    const canopyObj =
      activeSource.getObjectByName('canopy') ??
      activeSource.getObjectByName('F-22-canopy_1') ??
      activeSource.getObjectByName('F-35-canopy_1') ??
      activeSource.getObjectByName('glass_HAL_Tejas_glass_0') ??
      (aircraftId === 'rafale' ? activeSource.getObjectByName('Object_34') : null) ??
      (aircraftId === 'su30mki' ? activeSource.getObjectByName('Object_5') : null) ??
      (aircraftId === 'su57' ? activeSource.getObjectByName('Object_10') : null) ??
      null;

    // Attach separated canopy to a calibrated rear-hinge pivot so Hangar showcase opens smoothly
    let canopyHinge: THREE.Group | null = null;
    if (canopyObj && !options.isOpponent) {
      rigRoot.updateMatrixWorld(true);
      const cBox = new THREE.Box3().setFromObject(canopyObj);
      const cCtr = cBox.getCenter(new THREE.Vector3());
      canopyHinge = new THREE.Group();
      canopyHinge.name = `canopy_hinge_${aircraftId}`;
      canopyHinge.position.set(cCtr.x, cBox.min.y, cBox.max.z);
      rigRoot.add(canopyHinge);
      rigRoot.updateMatrixWorld(true);
      canopyHinge.attach(canopyObj);
    }

    const parts = {
      canopy: canopyObj,
      canopyHinge,
      cockpit:
        activeSource.getObjectByName('cockpit') ??
        activeSource.getObjectByName('F-22-cockpit_2') ??
        activeSource.getObjectByName('F-35-cockpit_2') ??
        null,
      gearFront: activeSource.getObjectByName('landing_gear_front') ?? null,
      gearLeft: activeSource.getObjectByName('landing_gear_left') ?? null,
      gearRight: activeSource.getObjectByName('landing_gear_right') ?? null,
      gearDownMeshes,
      gearUpMeshes,
      landingLightMeshes,
      csLeft: activeSource.getObjectByName('control_surface_left') ?? null,
      csRight: activeSource.getObjectByName('control_surface_right') ?? null,
      navLights: activeSource.getObjectByName('navigation_lights') ?? null,
    };

    const mixer = new THREE.AnimationMixer(clonedRoot);
    const clips: Record<string, THREE.AnimationAction> = {};
    for (const clip of gltf.animations) {
      const action = mixer.clipAction(clip);
      action.clampWhenFinished = true;
      action.loop = THREE.LoopOnce;
      clips[clip.name] = action;
    }

    // Subtle realistic exhaust plasma cone positioned neatly at nozzles (never giant glowing spheres)
    const afterburnerUniforms = {
      uTime: { value: 0 },
      uThrottle: { value: 0 },
      uBoost: { value: 0 },
    };
    const afterburnerMat = new THREE.ShaderMaterial({
      vertexShader: heatHazeVert,
      fragmentShader: heatHazeFrag,
      uniforms: afterburnerUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const afterburnerMeshes: THREE.Mesh[] = [];
    const plumeGeo = new THREE.ConeGeometry(0.32, 3.4, 14, 1, true);
    plumeGeo.translate(0, -1.7, 0);
    plumeGeo.rotateX(-Math.PI / 2);

    for (const [ex, ey, ez] of spec.exhaustOffsets) {
      const plume = new THREE.Mesh(plumeGeo, afterburnerMat);
      plume.position.set(ex, ey, ez + 0.08);
      plume.frustumCulled = false;
      rigRoot.add(plume);
      afterburnerMeshes.push(plume);
    }

    const navPointLights: THREE.PointLight[] = [];
    const navBulbMeshes: { mesh: THREE.Mesh; baseColor: THREE.Color }[] = [];
    if (!options.isOpponent && graphics.preset !== 'LOW') {
      const portTip = spec.wingtipOffsets[0];
      const stbdTip = spec.wingtipOffsets[1];
      const bulbGeo = new THREE.SphereGeometry(0.085, 8, 6);

      const redColor = new THREE.Color(3.6, 0.32, 0.24);
      const redBulb = new THREE.Mesh(bulbGeo, new THREE.MeshBasicMaterial({ color: redColor.clone() }));
      redBulb.position.set(portTip[0], portTip[1] + 0.05, portTip[2]);
      const red = new THREE.PointLight('#ff2e2e', 0.95, 7);
      red.position.copy(redBulb.position);

      const greenColor = new THREE.Color(0.28, 3.6, 0.85);
      const greenBulb = new THREE.Mesh(bulbGeo, new THREE.MeshBasicMaterial({ color: greenColor.clone() }));
      greenBulb.position.set(stbdTip[0], stbdTip[1] + 0.05, stbdTip[2]);
      const green = new THREE.PointLight('#2dff7a', 0.95, 7);
      green.position.copy(greenBulb.position);

      rigRoot.add(red, green, redBulb, greenBulb);
      navPointLights.push(red, green);
      navBulbMeshes.push(
        { mesh: redBulb, baseColor: redColor },
        { mesh: greenBulb, baseColor: greenColor }
      );
    }

    const rig: LoadedAircraftRig = {
      spec,
      root: rigRoot,
      lodGroups: { lod0, lod1, lod2, lod3, collision },
      parts,
      mixer,
      clips,
      afterburnerUniforms,
      afterburnerMeshes,
      navPointLights,
      navBulbMeshes,
      primaryMaterials,
      secondaryMaterials,
      airframeMaterials,
      hasExternalEmbeddedMaterials: hasEmbeddedTextures,
    };

    if (!hasEmbeddedTextures) {
      const chosenLivery = spec.liveries.find((l) => l.id === liveryId) ?? spec.liveries[0];
      this.applyLivery(rig, chosenLivery);
    }
    return rig;
  }

  applyLivery(rig: LoadedAircraftRig, livery: AircraftLivery): void {
    // Never overwrite original high-quality embedded GLB materials
    if (rig.hasExternalEmbeddedMaterials) return;
    const isStarter = rig.spec.liveries[0]?.id === livery.id;
    for (const mat of rig.primaryMaterials) {
      if (mat.map && isStarter) {
        mat.color.set('#ffffff');
      } else {
        mat.color.set(livery.primaryColor).lerp(new THREE.Color('#ffffff'), 0.42);
      }
      mat.metalness = Math.min(0.65, livery.metalness);
      mat.roughness = Math.max(0.38, livery.roughness);
      mat.needsUpdate = true;
    }
    for (const mat of rig.secondaryMaterials) {
      mat.color.set(livery.secondaryColor);
      mat.metalness = Math.max(0.2, livery.metalness - 0.08);
      mat.roughness = Math.min(0.85, livery.roughness + 0.08);
      mat.needsUpdate = true;
    }
  }

  setRigLOD(rig: LoadedAircraftRig, cameraDistanceM: number): void {
    const { lod0, lod1, lod2, lod3 } = rig.lodGroups;
    if (!lod0 && !lod1 && !lod2 && !lod3) return;
    let active: THREE.Object3D | null = lod0;
    if (cameraDistanceM > 420 && lod3) active = lod3;
    else if (cameraDistanceM > 180 && lod2) active = lod2;
    else if (cameraDistanceM > 65 && lod1) active = lod1;
    else active = lod0;

    for (const grp of [lod0, lod1, lod2, lod3]) {
      if (grp) grp.visible = grp === active;
    }
  }

  private detectForwardYaw(root: THREE.Object3D, box: THREE.Box3, xLongest: boolean): number {
    const axisMin = xLongest ? box.min.x : box.min.z;
    const axisMax = xLongest ? box.max.x : box.max.z;
    const span = Math.max(axisMax - axisMin, 0.001);

    let negLatMin = Infinity;
    let negLatMax = -Infinity;
    let negYMin = Infinity;
    let negYMax = -Infinity;
    let posLatMin = Infinity;
    let posLatMax = -Infinity;
    let posYMin = Infinity;
    let posYMax = -Infinity;

    const v = new THREE.Vector3();
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const posAttr = obj.geometry.attributes.position;
      if (!posAttr) return;
      const stride = Math.max(1, Math.floor(posAttr.count / 1200));
      for (let i = 0; i < posAttr.count; i += stride) {
        v.fromBufferAttribute(posAttr, i).applyMatrix4(obj.matrixWorld);
        const t = ((xLongest ? v.x : v.z) - axisMin) / span;
        const lat = xLongest ? v.z : v.x;
        if (t <= 0.18) {
          negLatMin = Math.min(negLatMin, lat);
          negLatMax = Math.max(negLatMax, lat);
          negYMin = Math.min(negYMin, v.y);
          negYMax = Math.max(negYMax, v.y);
        } else if (t >= 0.82) {
          posLatMin = Math.min(posLatMin, lat);
          posLatMax = Math.max(posLatMax, lat);
          posYMin = Math.min(posYMin, v.y);
          posYMax = Math.max(posYMax, v.y);
        }
      }
    });

    const negSpread =
      (Number.isFinite(negLatMax) ? negLatMax - negLatMin : 0) +
      (Number.isFinite(negYMax) ? (negYMax - negYMin) * 1.4 : 0);
    const posSpread =
      (Number.isFinite(posLatMax) ? posLatMax - posLatMin : 0) +
      (Number.isFinite(posYMax) ? (posYMax - posYMin) * 1.4 : 0);

    const noseAtPositiveEnd = posSpread < negSpread;
    if (xLongest) {
      return noseAtPositiveEnd ? Math.PI / 2 : -Math.PI / 2;
    }
    return noseAtPositiveEnd ? Math.PI : 0;
  }
}
