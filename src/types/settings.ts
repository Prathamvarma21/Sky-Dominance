export type GraphicsQualityPreset = 'LOW' | 'MEDIUM' | 'HIGH' | 'ULTRA';

export type CloudQualityLevel = 'billboard' | 'layered' | 'volumetric_low' | 'volumetric_high';

export type ShadowQualityLevel = 'off' | 'low' | 'medium' | 'high';

export type ColorGradingPreset = 'cinematic' | 'tactical' | 'vivid' | 'natural';

export type CameraMode =
  | 'chase'
  | 'cockpit'
  | 'cinematic'
  | 'wing'
  | 'orbit';

export interface KeyBindings {
  pitchUp: string;
  pitchDown: string;
  rollLeft: string;
  rollRight: string;
  yawLeft: string;
  yawRight: string;
  throttleUp: string;
  throttleDown: string;
  boost: string;
  action: string;
  cameraSwitch: string;
  landingGear: string;
  pause: string;
}

export interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
  engineVolume: number;
  environmentVolume: number;
  effectsVolume: number;
}

export interface GraphicsSettings {
  preset: GraphicsQualityPreset;
  autoDetectedPreset: GraphicsQualityPreset;
  renderScale: number;          // 0.5 .. 1.25
  cloudQuality: CloudQualityLevel;
  shadowQuality: ShadowQualityLevel;
  textureTier: '1k' | '2k';
  bloomEnabled: boolean;
  smaaEnabled: boolean;
  sharpness: number;            // 0.0 .. 0.6
  planarReflections: boolean;
  volumetricFog: boolean;
  colorGradingPreset: ColorGradingPreset;
  dynamicResolution: boolean;
  showPerfOverlay: boolean;
  preferWebGPU: boolean;
}

export interface ControlSettings {
  sensitivity: number;
  invertY: boolean;
  gyroscopeEnabled: boolean;
  fovDeg: number;
  bindings: KeyBindings;
}

export interface UserSettings {
  graphics: GraphicsSettings;
  audio: AudioSettings;
  controls: ControlSettings;
}
