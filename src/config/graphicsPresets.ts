import type { GraphicsQualityPreset, GraphicsSettings, KeyBindings, UserSettings } from '../types/settings.ts';

export const GRAPHICS_PRESETS: Record<GraphicsQualityPreset, Omit<GraphicsSettings, 'autoDetectedPreset' | 'showPerfOverlay' | 'preferWebGPU'>> = {
  LOW: {
    preset: 'LOW',
    renderScale: 0.65,
    cloudQuality: 'billboard',
    shadowQuality: 'low',
    textureTier: '1k',
    bloomEnabled: false,
    dynamicResolution: true,
  },
  MEDIUM: {
    preset: 'MEDIUM',
    renderScale: 0.8,
    cloudQuality: 'layered',
    shadowQuality: 'medium',
    textureTier: '1k',
    bloomEnabled: false,
    dynamicResolution: false,
  },
  HIGH: {
    preset: 'HIGH',
    renderScale: 0.9,
    cloudQuality: 'volumetric_low',
    shadowQuality: 'high',
    textureTier: '2k',
    bloomEnabled: true,
    dynamicResolution: false,
  },
  ULTRA: {
    preset: 'ULTRA',
    renderScale: 1.05,
    cloudQuality: 'volumetric_high',
    shadowQuality: 'high',
    textureTier: '2k',
    bloomEnabled: true,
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
