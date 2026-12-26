export type ScreenRoute =
  | 'loading'
  | 'main_menu'
  | 'hangar'
  | 'campaign'
  | 'modes'
  | 'challenges'
  | 'world_map'
  | 'settings'
  | 'briefing'
  | 'gameplay'
  | 'paused'
  | 'result';

export type EngineSceneMode = 'none' | 'hangar' | 'flight';

export interface TelemetrySnapshot {
  speedKts: number;
  mach: number;
  altitudeM: number;
  aglM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  throttle: number;       // 0..1
  boostActive: boolean;
  boostEnergy: number;    // 0..100
  health: number;         // 0..100
  gearDown: boolean;
  onGround: boolean;
  stallWarning: boolean;
  gForce: number;
  verticalSpeedMps: number;
  worldX: number;
  worldZ: number;
}

export interface PerformanceSnapshot {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  renderScale: number;
  memoryMb: number;
  backend: 'WebGL2' | 'WebGPU';
}
