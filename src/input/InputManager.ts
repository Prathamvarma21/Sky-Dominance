import type { FlightInputAxes } from '../aircraft/ArcadeFlightPhysics.ts';
import type { ControlSettings } from '../types/settings.ts';

export class InputManager {
  private keysDown = new Set<string>();
  private settings: ControlSettings;

  // Touch / Mobile axes fed by MobileControls
  public touchPitch = 0;
  public touchRoll = 0;
  public touchThrottleDelta = 0;
  public touchBoost = false;
  public touchAction = false;

  // Gyroscope tilt values
  private gyroPitch = 0;
  private gyroRoll = 0;
  private gyroBaselineBeta: number | null = null;

  // Event callbacks
  private onCameraSwitch?: () => void;
  private onLandingGear?: () => void;
  private onPauseToggle?: () => void;
  private onResetAircraft?: () => void;
  private onActionPress?: () => void;
  private onFlarePress?: () => void;
  private onOrbitDrag?: (dx: number, dy: number) => void;
  private onOrbitZoom?: (delta: number) => void;

  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDistance = 0;

  constructor(
    initialSettings: ControlSettings,
    private canvas: HTMLCanvasElement,
    callbacks: {
      onCameraSwitch: () => void;
      onLandingGear: () => void;
      onPauseToggle: () => void;
      onResetAircraft: () => void;
      onActionPress: () => void;
      onFlarePress?: () => void;
      onOrbitDrag: (dx: number, dy: number) => void;
      onOrbitZoom: (delta: number) => void;
    }
  ) {
    this.settings = structuredClone(initialSettings);
    this.onCameraSwitch = callbacks.onCameraSwitch;
    this.onLandingGear = callbacks.onLandingGear;
    this.onPauseToggle = callbacks.onPauseToggle;
    this.onResetAircraft = callbacks.onResetAircraft;
    this.onActionPress = callbacks.onActionPress;
    this.onFlarePress = callbacks.onFlarePress;
    this.onOrbitDrag = callbacks.onOrbitDrag;
    this.onOrbitZoom = callbacks.onOrbitZoom;

    this.bindEvents();
  }

  updateSettings(settings: ControlSettings): void {
    this.settings = structuredClone(settings);
    if (!settings.gyroscopeEnabled) {
      this.gyroPitch = 0;
      this.gyroRoll = 0;
      this.gyroBaselineBeta = null;
    }
  }

  async enableGyroscopeIfPermitted(): Promise<boolean> {
    try {
      const devOrient = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof devOrient.requestPermission === 'function') {
        const res = await devOrient.requestPermission();
        return res === 'granted';
      }
      return true;
    } catch {
      return false;
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('deviceorientation', this.handleDeviceOrientation);

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: true });
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
      return;
    }
    const code = e.code;
    const b = this.settings.bindings;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === b.action
    ) {
      e.preventDefault();
    }

    if (!this.keysDown.has(code)) {
      if (code === b.cameraSwitch) this.onCameraSwitch?.();
      else if (code === b.landingGear) this.onLandingGear?.();
      else if (code === b.pause || code === 'KeyP') this.onPauseToggle?.();
      else if (code === 'KeyR') this.onResetAircraft?.();
      else if (code === 'KeyF') this.onFlarePress?.();
      else if (code === b.action) this.onActionPress?.();
    }
    this.keysDown.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.keysDown.clear();
  };

  private handleDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (!this.settings.gyroscopeEnabled || e.beta === null || e.gamma === null) return;
    // Account for horizontal side orientation (90° primary vs 270° / -90° flipped landscape)
    const angle =
      screen.orientation?.angle ??
      (window as unknown as { orientation?: number }).orientation ??
      90;
    const landscapeSign = angle === 270 || angle === -90 ? -1 : 1;
    if (this.gyroBaselineBeta === null) {
      this.gyroBaselineBeta = e.beta;
    }
    const rawRoll =
      (Math.max(-35, Math.min(35, e.beta - this.gyroBaselineBeta)) / 35) * landscapeSign;
    const rawPitch =
      (Math.max(-35, Math.min(35, e.gamma * landscapeSign + 35)) / 35);
    this.gyroRoll = Math.abs(rawRoll) < 0.08 ? 0 : rawRoll;
    this.gyroPitch = Math.abs(rawPitch) < 0.08 ? 0 : rawPitch;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.target !== this.canvas) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDistance = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const prev = this.activePointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    if (this.activePointers.size === 1) {
      this.onOrbitDrag?.(dx, dy);
    } else if (this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (this.lastPinchDistance > 0) {
        this.onOrbitZoom?.((this.lastPinchDistance - dist) * 2.4);
      }
      this.lastPinchDistance = dist;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.lastPinchDistance = 0;
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    this.onOrbitZoom?.(e.deltaY);
  };

  isActionHeld(): boolean {
    return this.keysDown.has(this.settings.bindings.action) || this.touchAction;
  }

  getFlightInputAxes(): FlightInputAxes {
    const b = this.settings.bindings;
    const sens = this.settings.sensitivity;
    const invertSign = this.settings.invertY ? -1 : 1;

    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    let throttleDelta = 0;

    if (this.keysDown.has(b.pitchUp) || this.keysDown.has('ArrowDown')) pitch += 1;
    if (this.keysDown.has(b.pitchDown) || this.keysDown.has('ArrowUp')) pitch -= 1;
    if (this.keysDown.has(b.rollLeft) || this.keysDown.has('ArrowLeft')) roll -= 1;
    if (this.keysDown.has(b.rollRight) || this.keysDown.has('ArrowRight')) roll += 1;
    if (this.keysDown.has(b.yawLeft)) yaw -= 1;
    if (this.keysDown.has(b.yawRight)) yaw += 1;
    if (this.keysDown.has(b.throttleUp) || this.keysDown.has('ShiftRight') || this.keysDown.has('Equal')) throttleDelta += 1;
    if (this.keysDown.has(b.throttleDown) || this.keysDown.has('ControlRight') || this.keysDown.has('Minus')) throttleDelta -= 1;

    let boost = this.keysDown.has(b.boost) || this.keysDown.has('Enter') || this.touchBoost;

    // Combine Gamepad if connected
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (!pad) continue;
      const lx = Math.abs(pad.axes[0] ?? 0) > 0.1 ? pad.axes[0] : 0;
      const ly = Math.abs(pad.axes[1] ?? 0) > 0.1 ? pad.axes[1] : 0;
      roll += lx;
      pitch += ly;
      if (pad.buttons[7]?.pressed) throttleDelta += 1;
      if (pad.buttons[6]?.pressed) throttleDelta -= 1;
      if (pad.buttons[0]?.pressed) boost = true;
      break;
    }

    pitch += this.touchPitch + this.gyroPitch;
    roll += this.touchRoll + this.gyroRoll;
    throttleDelta += this.touchThrottleDelta;

    return {
      pitch: Math.max(-1, Math.min(1, pitch * sens * invertSign)),
      roll: Math.max(-1, Math.min(1, roll * sens)),
      yaw: Math.max(-1, Math.min(1, yaw * sens)),
      throttleDelta: Math.max(-1, Math.min(1, throttleDelta)),
      boost,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('deviceorientation', this.handleDeviceOrientation);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
  }
}
