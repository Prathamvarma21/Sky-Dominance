import * as THREE from 'three';
import type { AircraftAssetManager, LoadedAircraftRig } from '../aircraft/AircraftAssetManager.ts';
import { AIRCRAFT_CATALOG } from '../config/aircraftCatalog.ts';
import type { AssetManager } from '../core/AssetManager.ts';
import { PlanarReflectionSystem } from '../core/PlanarReflectionSystem.ts';
import type { ColorGradeParams } from '../core/PostProcessingPasses.ts';
import type { RenderingEngine } from '../core/RenderingEngine.ts';
import skyVert from '../shaders/sky.vert.glsl?raw';
import skyFrag from '../shaders/sky.frag.glsl?raw';
import type { AircraftId } from '../types/aircraft.ts';
import type { GraphicsSettings } from '../types/settings.ts';

const SHAFT_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SHAFT_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uCameraPos;
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(uCameraPos - vWorldPos);
    float edgeFade = pow(abs(dot(N, V)), 1.65);
    float axialFade = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
    float dustStreak = 0.82 + 0.18 * sin(vUv.x * 18.0 + uTime * 0.45) * cos(vUv.y * 9.0 - uTime * 0.25);
    float alpha = edgeFade * axialFade * dustStreak * uIntensity;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uColor * alpha, alpha);
  }
`;

export class HangarScene {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;

  private hangarRoot: THREE.Object3D | null = null;
  private floorMesh: THREE.Object3D | null = null;
  private contactShadowMesh: THREE.Mesh | null = null;
  private activeRig: LoadedAircraftRig | null = null;
  private dustPoints: THREE.Points | null = null;
  private lightShaftGroup = new THREE.Group();
  private shaftUniforms: {
    uCameraPos: { value: THREE.Vector3 };
    uTime: { value: number };
  };
  private exteriorSkyDome: THREE.Mesh | null = null;
  private exteriorSkyUniforms: {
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
  } | null = null;

  private planarReflector: PlanarReflectionSystem;
  private floorReflectUniforms = {
    uPlanarReflectTex: { value: null as THREE.Texture | null },
    uPlanarReflectMatrix: { value: new THREE.Matrix4() },
    uPlanarReflectStrength: { value: 0.0 },
    uPlanarTexelSize: { value: new THREE.Vector2(1 / 512, 1 / 512) },
  };

  private keySpotLight: THREE.SpotLight;
  private doorSunlight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private hdriApplied = false;

  private orbitMode = false;
  private yaw = 0.62;
  private pitch = 0.14;
  private distance = 16.5;
  private targetOffset = new THREE.Vector3(-2.1, 1.35, 0);

  public showcase = {
    gearDown: true,
    canopyOpen: false,
    afterburner: false,
    lightsOn: true,
    demoSweep: false,
  };
  private canopyBlend = 0;
  private heightY = 1.65;
  private desiredCamPos = new THREE.Vector3();

  constructor(
    private assets: AssetManager,
    private aircraftAssets: AircraftAssetManager,
    private rendering: RenderingEngine
  ) {
    this.camera = new THREE.PerspectiveCamera(
      38,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.2,
      360
    );

    this.scene.background = new THREE.Color('#0f1318');
    this.scene.fog = new THREE.FogExp2('#151a22', 0.0032);

    const hemi = new THREE.HemisphereLight('#c8d4e0', '#2b2e33', 0.68);
    this.scene.add(hemi);

    this.keySpotLight = new THREE.SpotLight('#fff6eb', 275, 72, Math.PI / 3.6, 0.52, 1.25);
    this.keySpotLight.position.set(5, 16, -4);
    this.keySpotLight.castShadow = true;
    this.keySpotLight.shadow.mapSize.set(2048, 2048);
    this.keySpotLight.shadow.bias = -0.0002;
    this.keySpotLight.shadow.normalBias = 0.022;
    this.scene.add(this.keySpotLight);
    this.scene.add(this.keySpotLight.target);

    this.doorSunlight = new THREE.DirectionalLight('#f8dfc0', 1.65);
    this.doorSunlight.position.set(-10, 12, -26);
    this.scene.add(this.doorSunlight);

    this.fillLight = new THREE.DirectionalLight('#b6c8dc', 0.58);
    this.fillLight.position.set(14, 7, 16);
    this.scene.add(this.fillLight);

    this.planarReflector = new PlanarReflectionSystem({
      clipBias: 0.005,
      scale: 0.4,
      maxWidth: 640,
      maxHeight: 360,
    });
    this.floorReflectUniforms.uPlanarReflectTex.value = this.planarReflector.texture;
    this.floorReflectUniforms.uPlanarReflectMatrix.value = this.planarReflector.textureMatrix;

    this.shaftUniforms = {
      uCameraPos: { value: new THREE.Vector3() },
      uTime: { value: 0 },
    };

    this.rendering.applyProceduralHangarEnvironment(this.scene);
    this.buildSubtleDust();
    this.buildExteriorSkyDome();
    this.buildExteriorAirbaseVista();
    this.buildContactShadow();
    this.buildVolumetricLightShafts();
  }

  private buildExteriorAirbaseVista(): void {
    const vista = new THREE.Group();
    const mountainMat = new THREE.MeshStandardMaterial({
      color: '#253244',
      roughness: 0.95,
      metalness: 0.02,
    });
    // Distant silhouetted mountain peaks visible through the opened hangar blast doors
    const ridgeSpecs: [number, number, number, number][] = [
      [-85, -185, 58, 42],
      [-28, -205, 76, 56],
      [35, -195, 68, 48],
      [95, -180, 54, 40],
    ];
    for (const [x, z, r, h] of ridgeSpecs) {
      const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mountainMat);
      peak.position.set(x, h * 0.42 - 1, z);
      peak.rotation.y = x * 0.03;
      vista.add(peak);
    }

    // Receding taxiway & runway edge lights outside the open hangar apron
    const taxiAmber = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.8, 0.7) });
    const approachBlue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.8, 3.0) });
    const lampGeo = new THREE.SphereGeometry(0.18, 6, 6);
    for (let z = -36; z >= -98; z -= 12) {
      const lLamp = new THREE.Mesh(lampGeo, z < -62 ? taxiAmber : approachBlue);
      lLamp.position.set(-11.5, 0.18, z);
      const rLamp = new THREE.Mesh(lampGeo, z < -62 ? taxiAmber : approachBlue);
      rLamp.position.set(11.5, 0.18, z);
      vista.add(lLamp, rLamp);
    }
    this.scene.add(vista);
  }

  private buildContactShadow(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(128, 128, 14, 128, 128, 126);
    grad.addColorStop(0.0, 'rgba(4, 6, 10, 0.72)');
    grad.addColorStop(0.42, 'rgba(4, 6, 10, 0.46)');
    grad.addColorStop(0.75, 'rgba(4, 6, 10, 0.14)');
    grad.addColorStop(1.0, 'rgba(4, 6, 10, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(16, 21), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.025, 0);
    mesh.renderOrder = 1;
    this.contactShadowMesh = mesh;
    this.scene.add(mesh);
  }

  private buildSubtleDust(): void {
    const nDust = 200;
    const dPos = new Float32Array(nDust * 3);
    for (let i = 0; i < nDust; i++) {
      dPos[i * 3] = (Math.random() - 0.5) * 32;
      dPos[i * 3 + 1] = 0.5 + Math.random() * 11;
      dPos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    const dMat = new THREE.PointsMaterial({
      color: '#e5edf7',
      size: 0.045,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dGeo, dMat);
    this.scene.add(this.dustPoints);
  }

  private buildExteriorSkyDome(): void {
    const placeholderTex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    placeholderTex.needsUpdate = true;

    this.exteriorSkyUniforms = {
      uHdriA: { value: placeholderTex },
      uHdriB: { value: placeholderTex },
      uHdriBlend: { value: 0 },
      uHasHdriA: { value: 0 },
      uHasHdriB: { value: 0 },
      uHdriExposure: { value: 0.95 },
      uHdriAzimuthOffset: { value: 0.12 },
      uSkyPanorama: { value: placeholderTex },
      uHasPanorama: { value: 0 },
      uSunDirection: { value: new THREE.Vector3(-0.32, 0.36, -0.88).normalize() },
      uSunColor: { value: new THREE.Vector3(1.0, 0.82, 0.62) },
      uSkyZenith: { value: new THREE.Vector3(0.12, 0.26, 0.48) },
      uSkyHorizon: { value: new THREE.Vector3(0.76, 0.65, 0.56) },
      uStarIntensity: { value: 0 },
      uOvercast: { value: 0.12 },
      uTime: { value: 0 },
    };

    const skyGeo = new THREE.SphereGeometry(165, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      uniforms: this.exteriorSkyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.exteriorSkyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.exteriorSkyDome);
  }

  private buildVolumetricLightShafts(): void {
    const makeShaftMat = (colorHex: string, intensity: number) =>
      new THREE.ShaderMaterial({
        vertexShader: SHAFT_VERT,
        fragmentShader: SHAFT_FRAG,
        uniforms: {
          uCameraPos: this.shaftUniforms.uCameraPos,
          uTime: this.shaftUniforms.uTime,
          uColor: { value: new THREE.Color(colorHex) },
          uIntensity: { value: intensity },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

    // Overhead high-bay volumetric light cones
    const coneGeo = new THREE.CylinderGeometry(1.1, 4.4, 15.2, 18, 1, true);
    const bayMat = makeShaftMat('#dce9f7', 0.055);
    for (const z of [-14.4, -4.8, 4.8]) {
      for (const x of [-9.5, 0, 9.5]) {
        const cone = new THREE.Mesh(coneGeo, bayMat);
        cone.position.set(x, 8.2, z);
        this.lightShaftGroup.add(cone);
      }
    }

    // Warm morning sunbeam shaft streaming through open front hangar blast doors
    const doorBeamGeo = new THREE.CylinderGeometry(3.8, 8.5, 34, 20, 1, true);
    const doorBeamMat = makeShaftMat('#ffd9a8', 0.075);
    const doorBeam = new THREE.Mesh(doorBeamGeo, doorBeamMat);
    doorBeam.position.set(-2.5, 7.2, -17.5);
    doorBeam.rotation.set(Math.PI * 0.36, 0, -0.22);
    this.lightShaftGroup.add(doorBeam);

    this.scene.add(this.lightShaftGroup);
  }

  private injectPlanarFloorReflection(mat: THREE.MeshStandardMaterial): void {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPlanarReflectTex = this.floorReflectUniforms.uPlanarReflectTex;
      shader.uniforms.uPlanarReflectMatrix = this.floorReflectUniforms.uPlanarReflectMatrix;
      shader.uniforms.uPlanarReflectStrength = this.floorReflectUniforms.uPlanarReflectStrength;
      shader.uniforms.uPlanarTexelSize = this.floorReflectUniforms.uPlanarTexelSize;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform mat4 uPlanarReflectMatrix;
          varying vec4 vFloorReflCoord;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 reflWorldPos = vec4( transformed, 1.0 );
          #ifdef USE_INSTANCING
            reflWorldPos = instanceMatrix * reflWorldPos;
          #endif
          reflWorldPos = modelMatrix * reflWorldPos;
          vFloorReflCoord = uPlanarReflectMatrix * reflWorldPos;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uPlanarReflectTex;
          uniform float uPlanarReflectStrength;
          uniform vec2 uPlanarTexelSize;
          varying vec4 vFloorReflCoord;`
        )
        .replace(
          '#include <opaque_fragment>',
          `
          if (uPlanarReflectStrength > 0.01 && vFloorReflCoord.w > 0.001) {
            vec2 baseUv = vFloorReflCoord.xy / vFloorReflCoord.w;
            // Normal perturbation + roughness-scaled 5-tap blur for sealed concrete look
            vec2 normDistort = vec2(normal.x, normal.z) * 0.022;
            vec2 rUv = clamp(baseUv + normDistort, 0.003, 0.997);
            float blurRad = mix(1.0, 5.5, clamp(roughnessFactor, 0.0, 1.0));
            vec2 off = uPlanarTexelSize * blurRad;

            vec3 refl = texture2D(uPlanarReflectTex, rUv).rgb * 0.36;
            refl += texture2D(uPlanarReflectTex, clamp(rUv + vec2(off.x, off.y), 0.003, 0.997)).rgb * 0.16;
            refl += texture2D(uPlanarReflectTex, clamp(rUv + vec2(-off.x, off.y), 0.003, 0.997)).rgb * 0.16;
            refl += texture2D(uPlanarReflectTex, clamp(rUv + vec2(off.x, -off.y), 0.003, 0.997)).rgb * 0.16;
            refl += texture2D(uPlanarReflectTex, clamp(rUv + vec2(-off.x, -off.y), 0.003, 0.997)).rgb * 0.16;

            float ndv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
            float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.4);
            float gloss = pow(clamp(1.0 - roughnessFactor * 0.78, 0.08, 0.95), 1.6);
            float aoAtten = clamp(diffuseColor.a * reflectedLight.indirectDiffuse.r + 0.35, 0.35, 1.0);
            float validEdge =
              smoothstep(0.0, 0.04, baseUv.x) * (1.0 - smoothstep(0.96, 1.0, baseUv.x)) *
              smoothstep(0.0, 0.04, baseUv.y) * (1.0 - smoothstep(0.96, 1.0, baseUv.y));
            outgoingLight += refl * fresnel * gloss * uPlanarReflectStrength * validEdge * min(aoAtten, 1.0);
          }
          #include <opaque_fragment>`
        );
    };
    mat.customProgramCacheKey = () => 'hangar_floor_planar_refl_v1';
    mat.needsUpdate = true;
  }

  async init(graphics: GraphicsSettings, aircraftId: AircraftId, liveryId?: string): Promise<void> {
    if (!this.hdriApplied) {
      try {
        const [hangarHdr, exteriorSkyHdr] = await Promise.all([
          this.assets.loadHDRI('./assets/hdri/hangar_interior.hdr'),
          this.assets.loadHDRI('./assets/hdri/sunrise_sky.hdr').catch(() => null),
        ]);
        this.rendering.applyEnvironmentFromEquirect(hangarHdr, this.scene, 0.85);
        if (exteriorSkyHdr && this.exteriorSkyUniforms) {
          this.exteriorSkyUniforms.uHdriA.value = exteriorSkyHdr;
          this.exteriorSkyUniforms.uHdriB.value = exteriorSkyHdr;
          this.exteriorSkyUniforms.uHasHdriA.value = 1;
          this.exteriorSkyUniforms.uHasHdriB.value = 1;
        }
        this.hdriApplied = true;
      } catch {
        // Fallback procedural hangar environment remains active
      }
    }

    if (!this.hangarRoot) {
      const tier = graphics.textureTier;
      const concBase = `./assets/textures/pbr/hangar_concrete/${tier}`;
      const steelBase = `./assets/textures/pbr/industrial_steel/${tier}`;
      const aeroBase = `./assets/textures/pbr/aerospace_metal/${tier}`;

      const [
        gltf,
        floorAlb,
        floorNorm,
        floorRough,
        floorAo,
        steelAlb,
        steelNorm,
        steelRough,
        steelAo,
        steelMet,
        aeroNorm,
        aeroRough,
        aeroAo,
      ] = await Promise.all([
        this.assets.loadGLB('./assets/models/hangar/hangar.glb'),
        this.assets.loadTexture(`${concBase}/albedo.jpg`, { repeat: true, srgb: true }).catch(() => null),
        this.assets.loadTexture(`${concBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${concBase}/roughness.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${concBase}/ao.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${steelBase}/albedo.jpg`, { repeat: true, srgb: true }).catch(() => null),
        this.assets.loadTexture(`${steelBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${steelBase}/roughness.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${steelBase}/ao.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${steelBase}/metallic.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${aeroBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${aeroBase}/roughness.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${aeroBase}/ao.png`, { repeat: true, srgb: false }).catch(() => null),
      ]);

      // Ensure aoMap uses TEXCOORD_0 (channel 0) cleanly on procedural hangar meshes
      for (const aoTex of [floorAo, steelAo, aeroAo]) {
        if (aoTex) aoTex.channel = 0;
      }

      this.hangarRoot = gltf.scene.clone(true);
      this.floorMesh = this.hangarRoot.getObjectByName('hangar_floor') ?? null;
      this.hangarRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const nextMats = mats.map((m) => {
          if (!(m instanceof THREE.MeshStandardMaterial)) return m;
          const mat = m.clone();

          if (mat.name === 'hangar_concrete_floor') {
            if (floorAlb) mat.map = floorAlb;
            if (floorNorm) mat.normalMap = floorNorm;
            if (floorRough) mat.roughnessMap = floorRough;
            if (floorAo) mat.aoMap = floorAo;
            mat.color.set('#b4b9c0');
            mat.roughness = 0.62; // Sealed industrial concrete (modulated by roughnessMap + Fresnel planar reflections)
            mat.metalness = 0.04;
            mat.envMapIntensity = 0.62;
            mat.normalScale.set(0.85, 0.85);
            this.injectPlanarFloorReflection(mat);
          } else if (mat.name === 'hangar_steel_wall' || mat.name === 'hangar_truss_beam') {
            if (steelAlb) mat.map = steelAlb;
            if (steelNorm) mat.normalMap = steelNorm;
            if (steelRough) mat.roughnessMap = steelRough;
            if (steelAo) mat.aoMap = steelAo;
            if (steelMet) mat.metalnessMap = steelMet;
            mat.color.set(mat.name === 'hangar_truss_beam' ? '#9ba4b0' : '#a8b1ba');
            mat.metalness = 0.72;
            mat.roughness = 0.48;
            mat.envMapIntensity = 0.78;
          } else if (mat.name === 'hangar_safety_yellow' || mat.name === 'equipment_blue_steel') {
            if (aeroNorm) mat.normalMap = aeroNorm;
            if (aeroRough) mat.roughnessMap = aeroRough;
            if (aeroAo) mat.aoMap = aeroAo;
            mat.normalScale.set(0.55, 0.55);
            mat.envMapIntensity = 0.72;
          } else if (mat.name === 'hangar_light_emissive') {
            mat.emissive.set('#f4f8ff');
            mat.emissiveIntensity = 3.5;
          } else if (mat.name === 'hangar_amber_beacon') {
            mat.emissive.set('#ff9b28');
            mat.emissiveIntensity = 3.0;
          } else {
            mat.envMapIntensity = 0.68;
          }
          mat.needsUpdate = true;
          return mat;
        });
        obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
      });

      this.scene.add(this.hangarRoot);
    }

    this.applyGraphicsSettings(graphics);
    await this.showAircraft(aircraftId, liveryId, graphics);
  }

  applyGraphicsSettings(graphics: GraphicsSettings): void {
    const scale = graphics.preset === 'ULTRA' ? 0.5 : graphics.preset === 'HIGH' ? 0.4 : 0.3;
    this.planarReflector.setScale(scale);
    this.planarReflector.setMaxSize(
      graphics.preset === 'ULTRA' ? 800 : graphics.preset === 'HIGH' ? 640 : 480,
      graphics.preset === 'ULTRA' ? 450 : graphics.preset === 'HIGH' ? 360 : 270
    );
    this.floorReflectUniforms.uPlanarReflectStrength.value = graphics.planarReflections ? 0.78 : 0.0;
    this.lightShaftGroup.visible = graphics.volumetricFog;

    const shadowRes =
      graphics.shadowQuality === 'high' ? 2048 : graphics.shadowQuality === 'medium' ? 1024 : 512;
    this.keySpotLight.castShadow = graphics.shadowQuality !== 'off';
    if (this.keySpotLight.shadow.mapSize.x !== shadowRes) {
      this.keySpotLight.shadow.mapSize.set(shadowRes, shadowRes);
      this.keySpotLight.shadow.map?.dispose();
      this.keySpotLight.shadow.map = null;
    }
  }

  async showAircraft(
    aircraftId: AircraftId,
    liveryId: string | undefined,
    graphics: GraphicsSettings
  ): Promise<void> {
    if (this.activeRig) {
      this.scene.remove(this.activeRig.root);
      this.activeRig = null;
    }

    const rig = await this.aircraftAssets.buildAircraftRig(aircraftId, liveryId, graphics);
    this.heightY = this.showcase.gearDown ? 1.65 : 2.2;
    rig.root.position.set(0, this.heightY, 0);
    this.activeRig = rig;
    this.scene.add(rig.root);

    if (this.contactShadowMesh) {
      rig.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(rig.root);
      const sz = box.getSize(new THREE.Vector3());
      this.contactShadowMesh.scale.set(
        THREE.MathUtils.clamp(sz.x / 14.5, 0.72, 1.35),
        THREE.MathUtils.clamp(sz.z / 19.5, 0.72, 1.35),
        1
      );
    }

    this.applyShowcaseImmediate();
  }

  setShowcaseFunction(patch: Partial<typeof this.showcase>): void {
    Object.assign(this.showcase, patch);
    this.applyShowcaseImmediate();
  }

  private applyShowcaseImmediate(): void {
    if (!this.activeRig) return;
    const { parts, afterburnerMeshes } = this.activeRig;
    for (const g of [parts.gearFront, parts.gearLeft, parts.gearRight]) {
      if (g) g.visible = this.showcase.gearDown;
    }
    for (const m of parts.gearDownMeshes) m.visible = this.showcase.gearDown;
    for (const m of parts.gearUpMeshes) m.visible = !this.showcase.gearDown;
    for (const l of parts.landingLightMeshes) l.visible = this.showcase.lightsOn && this.showcase.gearDown;
    for (const plume of afterburnerMeshes) {
      plume.visible = this.showcase.afterburner;
      plume.scale.set(1.1, 1.1, 1.25);
    }
  }

  applyLivery(aircraftId: AircraftId, liveryId: string): void {
    if (!this.activeRig || this.activeRig.spec.id !== aircraftId) return;
    const spec = AIRCRAFT_CATALOG[aircraftId];
    const liv = spec.liveries.find((l) => l.id === liveryId) ?? spec.liveries[0];
    this.aircraftAssets.applyLivery(this.activeRig, liv);
  }

  setInteractiveMode(interactive: boolean): void {
    this.orbitMode = interactive;
    if (interactive) {
      this.targetOffset.set(0, 1.25, 0);
      this.distance = 15.0;
    } else {
      this.targetOffset.set(-2.1, 1.35, 0);
      this.distance = 16.5;
    }
  }

  addOrbitDrag(dx: number, dy: number): void {
    if (!this.orbitMode) return;
    this.yaw -= dx * 0.007;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.005, 0.04, 0.72);
  }

  addZoom(delta: number): void {
    if (!this.orbitMode) return;
    this.distance = THREE.MathUtils.clamp(this.distance + delta * 0.015, 9.5, 25.0);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.planarReflector.resize(width, height);
  }

  renderReflection(graphics: GraphicsSettings): void {
    if (!graphics.planarReflections || !this.hangarRoot) return;
    this.floorReflectUniforms.uPlanarTexelSize.value.set(
      1 / this.planarReflector.renderTarget.width,
      1 / this.planarReflector.renderTarget.height
    );
    this.planarReflector.render(this.rendering.renderer, this.scene, this.camera, 0.02, {
      hideObjects: [this.floorMesh, this.lightShaftGroup, this.contactShadowMesh, this.dustPoints],
      beforeRender: () => {
        if (this.activeRig) this.aircraftAssets.setRigLOD(this.activeRig, 90);
      },
      afterRender: () => {
        if (this.activeRig) this.aircraftAssets.setRigLOD(this.activeRig, 10);
      },
    });
  }

  getColorGrade(): ColorGradeParams {
    return {
      temperature: -0.04,
      tint: 0.0,
      contrast: 1.07,
      saturation: 1.04,
      vibrance: 0.14,
      shadowTint: [0.92, 0.96, 1.05],
      highlightTint: [1.05, 1.01, 0.95],
      lift: [0.0, 0.0, 0.002],
      gain: [1.0, 1.0, 1.0],
      vignette: 0.24,
    };
  }

  update(dt: number, elapsedTime: number): void {
    if (!this.orbitMode) {
      this.yaw = 0.56 + Math.sin(elapsedTime * 0.12) * 0.24;
      this.pitch = 0.14 + Math.cos(elapsedTime * 0.1) * 0.03;
    }

    if (this.dustPoints) {
      this.dustPoints.rotation.y = elapsedTime * 0.012;
    }

    const cosP = Math.cos(this.pitch);
    const camX = Math.sin(this.yaw) * cosP * this.distance + this.targetOffset.x * 0.35;
    const camY = Math.max(0.85, Math.sin(this.pitch) * this.distance + 1.15);
    const camZ = -Math.cos(this.yaw) * cosP * this.distance;

    this.desiredCamPos.set(camX, camY, camZ);
    this.camera.position.lerp(this.desiredCamPos, 1 - Math.exp(-5.0 * dt));
    this.camera.lookAt(this.targetOffset);
    this.camera.updateMatrixWorld();

    this.shaftUniforms.uCameraPos.value.copy(this.camera.position);
    this.shaftUniforms.uTime.value = elapsedTime;
    if (this.exteriorSkyUniforms) {
      this.exteriorSkyUniforms.uTime.value = elapsedTime;
    }

    if (this.activeRig) {
      this.activeRig.mixer.update(dt);
      const { parts, afterburnerUniforms, navPointLights, navBulbMeshes } = this.activeRig;

      const targetCanopy = this.showcase.canopyOpen ? 1 : 0;
      this.canopyBlend = THREE.MathUtils.lerp(this.canopyBlend, targetCanopy, 1 - Math.exp(-7.0 * dt));
      if (parts.canopyHinge) {
        parts.canopyHinge.rotation.x = this.canopyBlend * 0.54;
      }

      const targetY = this.showcase.gearDown ? 1.65 : 2.25 + Math.sin(elapsedTime * 1.4) * 0.08;
      this.heightY = THREE.MathUtils.lerp(this.heightY, targetY, 1 - Math.exp(-5.0 * dt));
      this.activeRig.root.position.y = this.heightY;

      if (this.contactShadowMesh) {
        const shadowMat = this.contactShadowMesh.material as THREE.MeshBasicMaterial;
        shadowMat.opacity = this.showcase.gearDown ? 0.92 : 0.54;
      }

      if (this.showcase.demoSweep) {
        this.activeRig.root.rotation.z = Math.sin(elapsedTime * 1.1) * 0.14;
        this.activeRig.root.rotation.x = Math.cos(elapsedTime * 0.85) * 0.07;
      } else {
        this.activeRig.root.rotation.z = THREE.MathUtils.lerp(this.activeRig.root.rotation.z, 0, 1 - Math.exp(-6 * dt));
        this.activeRig.root.rotation.x = THREE.MathUtils.lerp(this.activeRig.root.rotation.x, 0, 1 - Math.exp(-6 * dt));
      }

      afterburnerUniforms.uTime.value = elapsedTime;
      afterburnerUniforms.uThrottle.value = this.showcase.afterburner ? 1.0 : 0.0;
      afterburnerUniforms.uBoost.value = this.showcase.afterburner ? 1.0 : 0.0;

      const strobeOn = Math.sin(elapsedTime * 5.0) > 0.72;
      const strobe = this.showcase.lightsOn ? (strobeOn ? 2.8 : 0.7) : 0;
      for (const l of navPointLights) l.intensity = strobe;
      const bulbMul = this.showcase.lightsOn ? (strobeOn ? 1.35 : 0.45) : 0.05;
      for (const nb of navBulbMeshes) {
        (nb.mesh.material as THREE.MeshBasicMaterial).color.copy(nb.baseColor).multiplyScalar(bulbMul);
      }
    }
  }

  dispose(): void {
    this.planarReflector.dispose();
  }
}
