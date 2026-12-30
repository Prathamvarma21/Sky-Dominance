import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  CinematicGradeOutputPass,
  VolumetricFogPass,
  type ColorGradeParams,
  type VolumetricFogParams,
} from './PostProcessingPasses.ts';
import type { GraphicsQualityPreset, GraphicsSettings } from '../types/settings.ts';

export class RenderingEngine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly pmremGenerator: THREE.PMREMGenerator;
  public webgpuSupported = false;
  public activeBackend: 'WebGL2' | 'WebGPU' = 'WebGL2';

  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  public readonly volumetricFogPass: VolumetricFogPass;
  private bloomPass: UnrealBloomPass | null = null;
  private smaaPass: SMAAPass | null = null;
  public readonly gradeOutputPass: CinematicGradeOutputPass;

  private activeScene: THREE.Scene | null = null;
  private activeCamera: THREE.Camera | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private preset: GraphicsQualityPreset = 'HIGH';
  private currentScale = 1.0;
  private bloomEnabled = true;
  private smaaEnabled = true;
  private volumetricFogEnabled = true;
  private lastW = 0;
  private lastH = 0;
  private lastPr = 0;

  constructor(canvas: HTMLCanvasElement, settings: GraphicsSettings) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = settings.shadowQuality !== 'off';
    this.renderer.shadowMap.type =
      settings.shadowQuality === 'low' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.volumetricFogPass = new VolumetricFogPass();
    this.gradeOutputPass = new CinematicGradeOutputPass();
    this.gradeOutputPass.setSharpness(settings.sharpness);

    this.preset = settings.preset;
    this.currentScale = settings.renderScale;
    this.bloomEnabled = settings.bloomEnabled;
    this.smaaEnabled = settings.smaaEnabled;
    this.volumetricFogEnabled = settings.volumetricFog;

    this.probeWebGPUCapability();
    this.resize(window.innerWidth, window.innerHeight);
  }

  private async probeWebGPUCapability(): Promise<void> {
    try {
      const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } };
      if (nav.gpu) {
        const adapter = await nav.gpu.requestAdapter();
        this.webgpuSupported = Boolean(adapter);
      }
    } catch {
      this.webgpuSupported = false;
    }
    this.activeBackend = 'WebGL2';
  }

  bindSceneAndCamera(scene: THREE.Scene, camera: THREE.Camera): void {
    this.activeScene = scene;
    this.activeCamera = camera;

    if (!this.composer) {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const pr = this.getEffectivePixelRatio(w, h);
      const width = Math.max(1, Math.floor(w * pr));
      const height = Math.max(1, Math.floor(h * pr));

      const depthTex = new THREE.DepthTexture(width, height);
      depthTex.type = THREE.UnsignedIntType;
      depthTex.format = THREE.DepthFormat;

      const rt = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        samples: 0,
        depthBuffer: true,
        depthTexture: depthTex,
      });

      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.setPixelRatio(1);
      this.renderPass = new RenderPass(scene, camera);

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
        0.46,
        0.58,
        1.04
      );
      this.smaaPass = new SMAAPass();

      this.composer.addPass(this.renderPass);
      this.composer.addPass(this.volumetricFogPass);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.smaaPass);
      this.composer.addPass(this.gradeOutputPass);
      this.lastW = 0;
      this.resize(w, h);
    } else if (this.renderPass) {
      this.renderPass.scene = scene;
      this.renderPass.camera = camera;
    }

    this.volumetricFogPass.enabled = this.volumetricFogEnabled;
    if (this.bloomPass) {
      this.bloomPass.enabled = this.bloomEnabled;
    }
    if (this.smaaPass) {
      this.smaaPass.enabled = this.smaaEnabled;
    }
  }

  setBloomProfile(strength: number, radius: number, threshold: number): void {
    if (!this.bloomPass) return;
    this.bloomPass.strength = strength;
    this.bloomPass.radius = radius;
    this.bloomPass.threshold = threshold;
  }

  updateVolumetricFog(params: VolumetricFogParams): void {
    this.volumetricFogPass.updateParams(params);
  }

  updateColorGrade(
    grade: ColorGradeParams,
    rainIntensity = 0,
    speedFactor = 0,
    elapsedTime = 0
  ): void {
    this.gradeOutputPass.setGrade(grade, rainIntensity, speedFactor, elapsedTime);
  }

  setRainDropletTexture(tex: THREE.Texture): void {
    this.gradeOutputPass.setDropletTexture(tex);
  }

  applyEnvironmentFromEquirect(equirectTex: THREE.Texture, scene: THREE.Scene, intensity = 0.9): void {
    const target = this.pmremGenerator.fromEquirectangular(equirectTex);
    this.envTarget?.dispose();
    this.envTarget = target;
    scene.environment = target.texture;
    scene.environmentIntensity = intensity;
  }

  applyFlightSkyEnvironment(
    scene: THREE.Scene,
    zenithHex: string,
    horizonHex: string,
    sunColor: [number, number, number]
  ): void {
    const envScene = new THREE.Scene();
    const zenith = new THREE.Color(zenithHex);
    const horizon = new THREE.Color(horizonHex);
    const skyBall = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 12),
      new THREE.MeshBasicMaterial({ color: horizon, side: THREE.BackSide })
    );
    const sunSpot = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 8, 8),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(sunColor[0] * 3.5, sunColor[1] * 3.5, sunColor[2] * 3.5),
      })
    );
    sunSpot.position.set(10, 8, -10);
    const zenithDome = new THREE.Mesh(
      new THREE.SphereGeometry(18, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48),
      new THREE.MeshBasicMaterial({ color: zenith, side: THREE.BackSide })
    );
    envScene.add(skyBall, zenithDome, sunSpot);
    const target = this.pmremGenerator.fromScene(envScene, 0.04);
    this.envTarget?.dispose();
    this.envTarget = target;
    scene.environment = target.texture;
    skyBall.geometry.dispose();
    (skyBall.material as THREE.Material).dispose();
    sunSpot.geometry.dispose();
    (sunSpot.material as THREE.Material).dispose();
    zenithDome.geometry.dispose();
    (zenithDome.material as THREE.Material).dispose();
  }

  applyProceduralHangarEnvironment(scene: THREE.Scene): void {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#0d1623');

    const topStripGeo = new THREE.PlaneGeometry(18, 2.2);
    const topStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 5.2, 6.2), side: THREE.DoubleSide });
    for (let i = -2; i <= 2; i++) {
      const strip = new THREE.Mesh(topStripGeo, topStripMat);
      strip.position.set(i * 6, 8, 0);
      strip.rotation.x = Math.PI / 2;
      envScene.add(strip);
    }

    const warmSide = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 0.9), side: THREE.DoubleSide })
    );
    warmSide.position.set(14, 2, -6);
    warmSide.lookAt(0, 2, 0);
    envScene.add(warmSide);

    const coolSide = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 1.7, 2.8), side: THREE.DoubleSide })
    );
    coolSide.position.set(-14, 2.5, 4);
    coolSide.lookAt(0, 2, 0);
    envScene.add(coolSide);

    const target = this.pmremGenerator.fromScene(envScene, 0.04);
    this.envTarget?.dispose();
    this.envTarget = target;
    scene.environment = target.texture;
    topStripGeo.dispose();
    topStripMat.dispose();
  }

  applyGraphicsSettings(settings: GraphicsSettings): void {
    this.preset = settings.preset;
    this.currentScale = settings.renderScale;
    this.bloomEnabled = settings.bloomEnabled;
    this.smaaEnabled = settings.smaaEnabled;
    this.volumetricFogEnabled = settings.volumetricFog;
    this.gradeOutputPass.setSharpness(settings.sharpness);
    this.renderer.shadowMap.enabled = settings.shadowQuality !== 'off';
    this.renderer.shadowMap.type =
      settings.shadowQuality === 'low' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.needsUpdate = true;

    if (this.bloomPass) {
      this.bloomPass.enabled = settings.bloomEnabled;
    }
    if (this.smaaPass) {
      this.smaaPass.enabled = settings.smaaEnabled;
    }
    this.volumetricFogPass.enabled = settings.volumetricFog;
    this.resize(window.innerWidth, window.innerHeight);
  }

  async warmupScene(scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    try {
      await this.renderer.compileAsync(scene, camera);
    } catch {
      this.renderer.compile(scene, camera);
    }
  }

  setDynamicScale(scale: number): void {
    const clamped = Math.max(0.55, Math.min(1.15, scale));
    if (Math.abs(this.currentScale - clamped) < 0.05) return;
    this.currentScale = clamped;
    this.resize(window.innerWidth, window.innerHeight);
  }

  getCurrentScale(): number {
    return this.currentScale;
  }

  private getEffectivePixelRatio(width: number, height: number): number {
    const cap =
      this.preset === 'ULTRA'
        ? 1.6
        : this.preset === 'HIGH'
        ? 1.35
        : this.preset === 'MEDIUM'
        ? 1.15
        : 0.95;
    const maxPixels =
      this.preset === 'ULTRA'
        ? 3_000_000
        : this.preset === 'HIGH'
        ? 2_100_000
        : this.preset === 'MEDIUM'
        ? 1_450_000
        : 920_000;
    const baseDpr = Math.min(window.devicePixelRatio || 1, cap);
    let pr = Math.max(0.5, baseDpr * this.currentScale);
    const totalPixels = width * pr * height * pr;
    if (totalPixels > maxPixels) {
      pr = Math.max(0.55, Math.sqrt(maxPixels / Math.max(1, width * height)));
    }
    return pr;
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const pr = this.getEffectivePixelRatio(w, h);
    if (this.lastW === w && this.lastH === h && Math.abs(this.lastPr - pr) < 0.005) {
      return;
    }
    this.lastW = w;
    this.lastH = h;
    this.lastPr = pr;

    const effW = Math.max(1, Math.floor(w * pr));
    const effH = Math.max(1, Math.floor(h * pr));
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setSize(effW, effH);
      this.bloomPass?.resolution.set(
        Math.max(1, Math.floor(effW * 0.5)),
        Math.max(1, Math.floor(effH * 0.5))
      );
    }
  }

  setExposure(exposure: number): void {
    this.renderer.toneMappingExposure = exposure;
  }

  render(): void {
    if (!this.activeScene || !this.activeCamera) return;
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.activeScene, this.activeCamera);
    }
  }

  dispose(): void {
    this.envTarget?.dispose();
    this.volumetricFogPass.dispose();
    this.smaaPass?.dispose();
    this.gradeOutputPass.dispose();
    this.composer?.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
  }
}
