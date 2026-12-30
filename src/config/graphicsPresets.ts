import type { GraphicsQualityPreset, GraphicsSettings, KeyBindings, UserSettings } from '../types/settings.ts';

export const GRAPHICS_PRESETS: Record<
  GraphicsQualityPreset,
  Omit<GraphicsSettings, 'autoDetectedPreset' | 'showPerfOverlay' | 'preferWebGPU' | 'colorGradingPreset'>
> = {
  LOW: {
    preset: 'LOW',
    renderScale: 0.75,
    cloudQuality: 'billboard',
    shadowQuality: 'low',
    textureTier: '1k',
    bloomEnabled: false,
    smaaEnabled: false,
    sharpness: 0.0,
    planarReflections: false,
    volumetricFog: false,
    dynamicResolution: true,
  },
  MEDIUM: {
    preset: 'MEDIUM',
    renderScale: 0.9,
    cloudQuality: 'layered',
    shadowQuality: 'medium',
    textureTier: '1k',
    bloomEnabled: true,
    smaaEnabled: false,
    sharpness: 0.22,
    planarReflections: true,
    volumetricFog: true,
    dynamicResolution: true,
  },
  HIGH: {
    preset: 'HIGH',
    renderScale: 1.0,
    cloudQuality: 'volumetric_low',
    shadowQuality: 'medium',
    textureTier: '2k',
    bloomEnabled: true,
    smaaEnabled: true,
    sharpness: 0.34,
    planarReflections: true,
    volumetricFog: true,
    dynamicResolution: true,
  },
  ULTRA: {
    preset: 'ULTRA',
    renderScale: 1.0,
    cloudQuality: 'volumetric_high',
    shadowQuality: 'high',
    textureTier: '2k',
    bloomEnabled: true,
    smaaEnabled: true,
    sharpness: 0.40,
    planarReflections: true,
    volumetricFog: true,
    dynamicResolution: false,
  },
};

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  pitchUp: 'KeyS',
  pitchDown: 'KeyW',
  rollLeft: 'KeyA',
  rollRight: 'KeyD',
  yawLeft: 'KeyQ',
  yawRight: 'KeyE',
  throttleUp: 'ShiftLeft',
  throttleDown: 'ControlLeft',
  boost: 'KeyB',
  action: 'Space',
  cameraSwitch: 'KeyC',
  landingGear: 'KeyG',
  pause: 'Escape',
};

export const DEFAULT_USER_SETTINGS: UserSettings = {
  graphics: {
    ...GRAPHICS_PRESETS.HIGH,
    autoDetectedPreset: 'HIGH',
    colorGradingPreset: 'cinematic',
    showPerfOverlay: false,
    preferWebGPU: true,
  },
  audio: {
    masterVolume: 0.85,
    musicVolume: 0.65,
    engineVolume: 0.8,
    environmentVolume: 0.72,
    effectsVolume: 0.85,
  },
  controls: {
    sensitivity: 1.0,
    invertY: false,
    gyroscopeEnabled: false,
    fovDeg: 54,
    bindings: { ...DEFAULT_KEY_BINDINGS },
  },
};
