import { isTouchCapableDevice } from '../core/mobileViewport.ts';
import type { InputManager } from './InputManager.ts';

export class MobileControls {
  public readonly container: HTMLDivElement;
  private stickBase: HTMLDivElement;
  private stickKnob: HTMLDivElement;
  private throttleTrack: HTMLDivElement;
  private throttleFill: HTMLDivElement;

  private stickPointerId: number | null = null;
  private throttlePointerId: number | null = null;
  private throttleTargetValue = 0.62;
  private currentThrottleValue = 0.62;
  private desiredVisible = false;

  constructor(
    private input: InputManager,
    callbacks: {
      onCameraSwitch: () => void;
      onLandingGear: () => void;
      onFlare?: () => void;
      onPause?: () => void;
    }
  ) {
    this.container = document.createElement('div');
    this.container.className = 'mobile-controls-layer hidden';

    // Left Virtual Flight Joystick
    this.stickBase = document.createElement('div');
    this.stickBase.className = 'touch-joystick-base';
    this.stickKnob = document.createElement('div');
    this.stickKnob.className = 'touch-joystick-knob';
    this.stickBase.appendChild(this.stickKnob);

    // Right Vertical Throttle Slider
    const rightCol = document.createElement('div');
    rightCol.className = 'touch-right-cluster';

    this.throttleTrack = document.createElement('div');
    this.throttleTrack.className = 'touch-throttle-track';
    this.throttleFill = document.createElement('div');
    this.throttleFill.className = 'touch-throttle-fill';
    const thLabel = document.createElement('span');
    thLabel.className = 'touch-throttle-label';
    thLabel.textContent = 'THR';
    this.throttleTrack.append(this.throttleFill, thLabel);

    const btnGrid = document.createElement('div');
    btnGrid.className = 'touch-action-buttons';

    const boostBtn = this.makeHoldButton('BOOST', 'btn-boost', (down) => {
      this.input.touchBoost = down;
    });
    const fireBtn = this.makeHoldButton('PULSE', 'btn-pulse', (down) => {
      this.input.touchAction = down;
    });
    const gearBtn = this.makeTapButton('GEAR', callbacks.onLandingGear);
    const camBtn = this.makeTapButton('CAM', callbacks.onCameraSwitch);
    const flareBtn = this.makeTapButton('FLARE', () => callbacks.onFlare?.());
    flareBtn.style.gridColumn = 'span 2';

    btnGrid.append(boostBtn, fireBtn, gearBtn, camBtn, flareBtn);
    rightCol.append(btnGrid, this.throttleTrack);
    this.container.append(this.stickBase, rightCol);

    this.bindTouchHandlers();
  }

  private makeHoldButton(
    label: string,
    extraClass: string,
    onChange: (pressed: boolean) => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `touch-btn ${extraClass}`;
    btn.textContent = label;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events may not support capture
      }
      btn.classList.add('active');
      onChange(true);
    });
    const release = (e: PointerEvent) => {
      e.preventDefault();
      btn.classList.remove('active');
      onChange(false);
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    return btn;
  }

  private makeTapButton(label: string, onTap: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'touch-btn touch-btn-sm';
    btn.textContent = label;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onTap();
    });
    return btn;
  }

  private bindTouchHandlers(): void {
    this.stickBase.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.stickPointerId !== null) return;
      this.stickPointerId = e.pointerId;
      this.stickBase.setPointerCapture(e.pointerId);
      this.updateStickFromEvent(e);
    });

    this.stickBase.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      this.updateStickFromEvent(e);
    });

    const releaseStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointerId) return;
      this.stickPointerId = null;
      this.input.touchPitch = 0;
      this.input.touchRoll = 0;
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
    };
    this.stickBase.addEventListener('pointerup', releaseStick);
    this.stickBase.addEventListener('pointercancel', releaseStick);

    this.throttleTrack.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.throttlePointerId = e.pointerId;
      this.throttleTrack.setPointerCapture(e.pointerId);
      this.updateThrottleFromEvent(e);
    });

    this.throttleTrack.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.throttlePointerId) return;
      this.updateThrottleFromEvent(e);
    });

    const releaseThrottle = (e: PointerEvent) => {
      if (e.pointerId !== this.throttlePointerId) return;
      this.throttlePointerId = null;
      this.input.touchThrottleDelta = 0;
    };
    this.throttleTrack.addEventListener('pointerup', releaseThrottle);
    this.throttleTrack.addEventListener('pointercancel', releaseThrottle);
  }

  private updateStickFromEvent(e: PointerEvent): void {
    const rect = this.stickBase.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.42;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    this.stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    this.input.touchRoll = dx / maxR;
    this.input.touchPitch = -dy / maxR;
  }

  private updateThrottleFromEvent(e: PointerEvent): void {
    const rect = this.throttleTrack.getBoundingClientRect();
    const ratio = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    this.throttleTargetValue = ratio;
    this.throttleFill.style.height = `${Math.round(ratio * 100)}%`;
  }

  syncThrottleDisplay(actualThrottle: number): void {
    this.currentThrottleValue = actualThrottle;
    if (this.throttlePointerId !== null) {
      const diff = this.throttleTargetValue - this.currentThrottleValue;
      this.input.touchThrottleDelta = Math.abs(diff) > 0.02 ? Math.sign(diff) * 1.4 : 0;
    } else {
      this.throttleFill.style.height = `${Math.round(actualThrottle * 100)}%`;
    }
  }

  setVisible(visible: boolean): void {
    this.desiredVisible = visible;
    this.refreshVisibility();
  }

  refreshVisibility(): void {
    const show =
      this.desiredVisible &&
      (isTouchCapableDevice() || window.innerWidth <= 1024);
    this.container.classList.toggle('hidden', !show);
    document.getElementById('ui-root')?.classList.toggle('touch-ui-active', show);
    if (!show) {
      this.resetAllInputs();
    }
  }

  private resetAllInputs(): void {
    this.stickPointerId = null;
    this.throttlePointerId = null;
    this.input.touchPitch = 0;
    this.input.touchRoll = 0;
    this.input.touchThrottleDelta = 0;
    this.input.touchBoost = false;
    this.input.touchAction = false;
    this.stickKnob.style.transform = 'translate(-50%, -50%)';
    this.container.querySelectorAll('.touch-btn.active').forEach((el) => el.classList.remove('active'));
  }
}

export { MobileControls as MobileControlManager };
