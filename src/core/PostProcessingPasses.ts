import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import volumetricFogFrag from '../shaders/volumetricFog.frag.glsl?raw';
import cinematicGradeFrag from '../shaders/cinematicGrade.frag.glsl?raw';
import type { ColorGradingPreset } from '../types/settings.ts';

const QUAD_VERT = /* glsl */ `
  precision highp float;
  uniform mat4 modelViewMatrix;
  uniform mat4 projectionMatrix;
  attribute vec3 position;
  attribute vec2 uv;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHADER_QUAD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export interface VolumetricFogParams {
  camera: THREE.Camera;
  worldOriginOffset: THREE.Vector3;
  sunDirection: THREE.Vector3;
  sunColor: [number, number, number];
  fogColor: [number, number, number];
  fogDensity: number;
  groundBaseY: number;
  heightFalloff: number;
  maxDist: number;
  startDist: number;
  elapsedTime: number;
  windSpeed: number;
  godRayIntensity: number;
  isHangar: boolean;
  steps: number;
}

export class VolumetricFogPass extends Pass {
  public readonly uniforms: Record<string, THREE.IUniform>;
  private material: THREE.ShaderMaterial;
  private fsQuad: FullScreenQuad;
  private projVec = new THREE.Vector3();
  private camFwd = new THREE.Vector3();

  constructor() {
    super();
    this.needsSwap = true;
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      uInvProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uWorldOriginOffset: { value: new THREE.Vector3() },
      uSunDirection: { value: new THREE.Vector3(0.5, 0.5, -0.5).normalize() },
      uSunColor: { value: new THREE.Vector3(1, 0.92, 0.8) },
      uFogColor: { value: new THREE.Vector3(0.6, 0.72, 0.84) },
      uFogDensity: { value: 0.00012 },
      uGroundBaseY: { value: 0 },
      uHeightFalloff: { value: 0.0014 },
      uMaxDist: { value: 9500 },
      uStartDist: { value: 95 },
      uTime: { value: 0 },
      uWindSpeed: { value: 14 },
      uGodRayIntensity: { value: 0.45 },
      uIsHangar: { value: 0 },
      uSunScreenPos: { value: new THREE.Vector2(0.5, 0.5) },
      uSunVisible: { value: 1.0 },
      uHasDepth: { value: 0.0 },
      uSteps: { value: 10 },
    };

    this.material = new THREE.ShaderMaterial({
      name: 'VolumetricFogPass',
      uniforms: this.uniforms,
      vertexShader: SHADER_QUAD_VERT,
      fragmentShader: volumetricFogFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  updateParams(p: VolumetricFogParams): void {
    p.camera.updateMatrixWorld();
    this.uniforms.uInvProj.value.copy(p.camera.projectionMatrixInverse);
    this.uniforms.uCamWorld.value.copy(p.camera.matrixWorld);
    this.uniforms.uCamPos.value.copy(p.camera.position);
    this.uniforms.uWorldOriginOffset.value.copy(p.worldOriginOffset);
    this.uniforms.uSunDirection.value.copy(p.sunDirection).normalize();
    this.uniforms.uSunColor.value.set(...p.sunColor);
    this.uniforms.uFogColor.value.set(...p.fogColor);
    this.uniforms.uFogDensity.value = p.fogDensity;
    this.uniforms.uGroundBaseY.value = p.groundBaseY;
    this.uniforms.uHeightFalloff.value = p.heightFalloff;
    this.uniforms.uMaxDist.value = p.maxDist;
    this.uniforms.uStartDist.value = p.startDist;
    this.uniforms.uTime.value = p.elapsedTime;
    this.uniforms.uWindSpeed.value = p.windSpeed;
    this.uniforms.uGodRayIntensity.value = p.godRayIntensity;
    this.uniforms.uIsHangar.value = p.isHangar ? 1.0 : 0.0;
    this.uniforms.uSteps.value = p.steps;

    // Project distant sun position into screen UV for crepuscular rays
    this.camFwd.set(0, 0, -1).applyQuaternion(p.camera.quaternion).normalize();
    const sunDot = this.camFwd.dot(this.uniforms.uSunDirection.value);
    this.uniforms.uSunVisible.value = THREE.MathUtils.smoothstep(sunDot, -0.15, 0.35);

    this.projVec
      .copy(p.camera.position)
      .addScaledVector(this.uniforms.uSunDirection.value, 5000)
      .project(p.camera);
    this.uniforms.uSunScreenPos.value.set(
      this.projVec.x * 0.5 + 0.5,
      this.projVec.y * 0.5 + 0.5
    );
  }

  render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.tDepth.value = readBuffer.depthTexture ?? null;
    this.uniforms.uHasDepth.value = readBuffer.depthTexture ? 1.0 : 0.0;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
      this.fsQuad.render(renderer);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) {
        renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
      }
      this.fsQuad.render(renderer);
    }
  }

  dispose(): void {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}

export interface ColorGradeParams {
  temperature: number;
  tint: number;
  contrast: number;
  saturation: number;
  vibrance: number;
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
  lift: [number, number, number];
  gain: [number, number, number];
  vignette: number;
}

export const COLOR_GRADE_PRESETS: Record<ColorGradingPreset, Partial<ColorGradeParams>> = {
  cinematic: {
    contrast: 1.07,
    saturation: 1.06,
    vibrance: 0.16,
    vignette: 0.22,
  },
  tactical: {
    temperature: -0.1,
    contrast: 1.11,
    saturation: 0.94,
    vibrance: 0.1,
    shadowTint: [0.88, 0.96, 1.08],
    highlightTint: [1.02, 1.01, 0.98],
    vignette: 0.25,
  },
  vivid: {
    contrast: 1.09,
    saturation: 1.18,
    vibrance: 0.28,
    vignette: 0.18,
  },
  natural: {
    temperature: 0.0,
    tint: 0.0,
    contrast: 1.0,
    saturation: 1.0,
    vibrance: 0.04,
    shadowTint: [1, 1, 1],
    highlightTint: [1, 1, 1],
    vignette: 0.12,
  },
};

export class CinematicGradeOutputPass extends Pass {
  public readonly uniforms: Record<string, THREE.IUniform>;
  private material: THREE.RawShaderMaterial;
  private fsQuad: FullScreenQuad;
  private outputColorSpace: string | null = null;
  private toneMapping: THREE.ToneMapping | null = null;

  constructor() {
    super();
    this.needsSwap = true;

    const fallbackDroplet = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    fallbackDroplet.needsUpdate = true;

    this.uniforms = {
      tDiffuse: { value: null },
      uDropletTex: { value: fallbackDroplet },
      uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
      uSharpness: { value: 0.34 },
      toneMappingExposure: { value: 1.05 },
      uTemperature: { value: 0.0 },
      uTint: { value: 0.0 },
      uContrast: { value: 1.06 },
      uSaturation: { value: 1.06 },
      uVibrance: { value: 0.16 },
      uShadowTint: { value: new THREE.Vector3(0.95, 0.98, 1.04) },
      uHighlightTint: { value: new THREE.Vector3(1.03, 1.0, 0.96) },
      uLift: { value: new THREE.Vector3(0, 0, 0) },
      uGain: { value: new THREE.Vector3(1, 1, 1) },
      uVignette: { value: 0.22 },
      uRainIntensity: { value: 0.0 },
      uSpeedFactor: { value: 0.0 },
      uTime: { value: 0.0 },
    };

    this.material = new THREE.RawShaderMaterial({
      name: 'CinematicGradeOutputPass',
      uniforms: this.uniforms,
      vertexShader: QUAD_VERT,
      fragmentShader: cinematicGradeFrag,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  setDropletTexture(tex: THREE.Texture): void {
    this.uniforms.uDropletTex.value = tex;
  }

  setSharpness(sharpness: number): void {
    this.uniforms.uSharpness.value = Math.max(0, Math.min(0.65, sharpness));
  }

  override setSize(width: number, height: number): void {
    this.uniforms.uTexelSize.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }

  setGrade(grade: ColorGradeParams, rainIntensity: number, speedFactor: number, elapsedTime: number): void {
    this.uniforms.uTemperature.value = grade.temperature;
    this.uniforms.uTint.value = grade.tint;
    this.uniforms.uContrast.value = grade.contrast;
    this.uniforms.uSaturation.value = grade.saturation;
    this.uniforms.uVibrance.value = grade.vibrance;
    this.uniforms.uShadowTint.value.set(...grade.shadowTint);
    this.uniforms.uHighlightTint.value.set(...grade.highlightTint);
    this.uniforms.uLift.value.set(...grade.lift);
    this.uniforms.uGain.value.set(...grade.gain);
    this.uniforms.uVignette.value = grade.vignette;
    this.uniforms.uRainIntensity.value = rainIntensity;
    this.uniforms.uSpeedFactor.value = speedFactor;
    this.uniforms.uTime.value = elapsedTime;
  }

  render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;

    if (
      this.outputColorSpace !== renderer.outputColorSpace ||
      this.toneMapping !== renderer.toneMapping
    ) {
      this.outputColorSpace = renderer.outputColorSpace;
      this.toneMapping = renderer.toneMapping;
      this.material.defines = {};
      if (THREE.ColorManagement.getTransfer(renderer.outputColorSpace as THREE.ColorSpace) === THREE.SRGBTransfer) {
        this.material.defines.SRGB_TRANSFER = '';
      }
      if (this.toneMapping === THREE.LinearToneMapping) this.material.defines.LINEAR_TONE_MAPPING = '';
      else if (this.toneMapping === THREE.ReinhardToneMapping) this.material.defines.REINHARD_TONE_MAPPING = '';
      else if (this.toneMapping === THREE.CineonToneMapping) this.material.defines.CINEON_TONE_MAPPING = '';
      else if (this.toneMapping === THREE.ACESFilmicToneMapping) this.material.defines.ACES_FILMIC_TONE_MAPPING = '';
      else if (this.toneMapping === THREE.AgXToneMapping) this.material.defines.AGX_TONE_MAPPING = '';
      else if (this.toneMapping === THREE.NeutralToneMapping) this.material.defines.NEUTRAL_TONE_MAPPING = '';
      else if (this.toneMapping === THREE.CustomToneMapping) this.material.defines.CUSTOM_TONE_MAPPING = '';
      this.material.needsUpdate = true;
    }

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
      this.fsQuad.render(renderer);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) {
        renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
      }
      this.fsQuad.render(renderer);
    }
  }

  dispose(): void {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}
