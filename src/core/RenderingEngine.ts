import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { isTouchCapableDevice } from './mobileViewport.ts';
import type { GraphicsSettings } from '../types/settings.ts';

export class RenderingEngine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly pmremGenerator: THREE.PMREMGenerator;
  public webgpuSupported = false;
  public activeBackend: 'WebGL2' | 'WebGPU' = 'WebGL2';

  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;

  private activeScene: THREE.Scene | null = null;
  private activeCamera: THREE.Camera | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private currentScale = 1.0;
  private bloomEnabled = true;

  constructor(canvas: HTMLCanvasElement, settings: GraphicsSettings) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: settings.preset !== 'LOW',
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

    this.currentScale = settings.renderScale;
    this.bloomEnabled = settings.bloomEnabled;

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
    // Three.js post-processing pipeline uses WebGL 2 reliably with full GLSL shader compatibility across Desktop & Android WebView
    this.activeBackend = 'WebGL2';
  }

  bindSceneAndCamera(scene: THREE.Scene, camera: THREE.Camera): void {
    this.activeScene = scene;
    this.activeCamera = camera;

    if (!this.composer && this.bloomEnabled) {
      const width = Math.max(1, Math.floor(window.innerWidth * this.getEffectivePixelRatio()));
      const height = Math.max(1, Math.floor(window.innerHeight * this.getEffectivePixelRatio()));
      // Avoid heavy WebGL2 4x MSAA HalfFloat blit overhead every frame; hardware AA handles direct renders cleanly
      const rt = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        samples: 0,
      });
      this.composer = new EffectComposer(this.renderer, rt);
      this.renderPass = new RenderPass(scene, camera);
      // Half-res selective bloom strictly for solar discs & afterburners (>1.35 HDR)
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
        0.2,
        0.35,
        1.35
      );
      this.outputPass = new OutputPass();

      this.composer.addPass(this.renderPass);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.outputPass);
    } else if (this.renderPass) {
      this.renderPass.scene = scene;
      this.renderPass.camera = camera;
    }

    if (this.bloomPass) {
      this.bloomPass.enabled = this.bloomEnabled;
    }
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
    this.currentScale = settings.renderScale;
    this.bloomEnabled = settings.bloomEnabled;
    this.renderer.shadowMap.enabled = settings.shadowQuality !== 'off';
    this.renderer.shadowMap.type =
      settings.shadowQuality === 'low' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.needsUpdate = true;

    if (this.bloomEnabled && !this.composer && this.activeScene && this.activeCamera) {
      this.bindSceneAndCamera(this.activeScene, this.activeCamera);
    }
    if (this.bloomPass) {
      this.bloomPass.enabled = settings.bloomEnabled;
    }
    this.resize(window.innerWidth, window.innerHeight);
  }

  setDynamicScale(scale: number): void {
    if (Math.abs(this.currentScale - scale) < 0.08) return;
    this.currentScale = scale;
    this.resize(window.innerWidth, window.innerHeight);
  }

  getCurrentScale(): number {
    return this.currentScale;
  }

  private getEffectivePixelRatio(): number {
    const isDesktop = !isTouchCapableDevice();
    const cap = isDesktop ? (this.currentScale >= 1.0 ? 2.0 : 1.5) : this.currentScale > 1.02 ? 1.5 : 1.25;
    const baseDpr = Math.min(window.devicePixelRatio || 1, cap);
    return Math.max(0.5, baseDpr * this.currentScale);
  }

  async precompileScene(scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    try {
      await this.renderer.compileAsync(scene, camera);
    } catch {
      // Fallback safely if driver/context doesn't support parallel shader precompile
    }
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const pr = this.getEffectivePixelRatio();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(pr);
    this.composer?.setSize(w, h);
    this.bloomPass?.resolution.set(
      Math.max(1, Math.floor(w * pr * 0.5)),
      Math.max(1, Math.floor(h * pr * 0.5))
    );
  }

  setExposure(exposure: number): void {
    this.renderer.toneMappingExposure = exposure;
  }

  render(): void {
    if (!this.activeScene || !this.activeCamera) return;
    if (this.composer && this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.activeScene, this.activeCamera);
    }
  }

  dispose(): void {
    this.envTarget?.dispose();
    this.composer?.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
  }
}
