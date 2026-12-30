import { WEATHER_LIST } from '../../config/environmentsCatalog.ts';
import type { WeatherId } from '../../types/environment.ts';
import type { MissionRuntimeStatus } from '../../types/mission.ts';
import type { CameraMode } from '../../types/settings.ts';
import type { PerformanceSnapshot, TelemetrySnapshot } from '../../types/state.ts';

export class FlightHUD {
  public readonly el: HTMLDivElement;

  private objEl: HTMLDivElement;
  private distEl: HTMLDivElement;
  private headingEl: HTMLDivElement;
  private speedEl: HTMLDivElement;
  private machEl: HTMLDivElement;
  private altEl: HTMLDivElement;
  private aglEl: HTMLDivElement;
  private stallToast: HTMLDivElement;
  private alertToast: HTMLDivElement;
  private pitchLadderGroup: SVGGElement;
  private radarPip: HTMLDivElement;
  private perfOverlay: HTMLDivElement;
  private weatherSelect: HTMLSelectElement;
  private alertTimeout = 0;
  private lastHudDrawMs = 0;
  private lastMissionDrawMs = 0;
  private lastPerfDrawMs = 0;
  private lastObjText = '';
  private lastDistText = '';
  private lastPitchTx = '';

  constructor(handlers: {
    onPause: () => void;
    onWeatherChange?: (w: WeatherId) => void;
    onCameraCycle?: () => void;
    onGearToggle?: () => void;
  }) {
    this.el = document.createElement('div');
    this.el.className = 'hud-layer hidden';

    this.el.innerHTML = `
      <div class="hud-top-bar">
        <div class="hud-objective-box">
          <div class="hud-obj-label">ACTIVE OBJECTIVE</div>
          <div class="hud-obj-text" id="hud-obj-text">FREE FLIGHT</div>
          <div style="font-size:0.68rem;color:var(--text-metal);margin-top:2px" id="hud-dist-text">NAV --</div>
        </div>

        <div class="hud-compass-box">
          <div class="hud-obj-label">HDG</div>
          <div class="hud-heading-val" id="hud-hdg-val">000°</div>
        </div>

        <div class="hud-top-right">
          <select id="hud-weather-select" class="hud-weather-pill" aria-label="Live Weather Switcher">
            ${WEATHER_LIST.map(
              (w) => `<option value="${w.id}">WX: ${w.label.toUpperCase()}</option>`
            ).join('')}
          </select>
          <button type="button" id="hud-pause-btn" class="mil-btn" style="padding:6px 12px;font-size:0.8rem">PAUSE</button>
        </div>
      </div>

      <div class="hud-center-reticle">
        <svg viewBox="-110 -80 220 160" width="220" height="160" style="overflow:visible">
          <g id="hud-pitch-ladder" stroke="rgba(241,245,249,0.72)" stroke-width="1.3" fill="none">
            <line x1="-55" y1="-25" x2="-22" y2="-25" />
            <line x1="22" y1="-25" x2="55" y2="-25" />
            <line x1="-55" y1="25" x2="-22" y2="25" stroke-dasharray="4 3" />
            <line x1="22" y1="25" x2="55" y2="25" stroke-dasharray="4 3" />
          </g>
          <path d="M -24 0 L -8 0 L 0 7 L 8 0 L 24 0" stroke="#43B8FF" stroke-width="1.8" fill="none" />
          <circle cx="0" cy="0" r="2.2" fill="#43B8FF" />
        </svg>
      </div>

      <div class="hud-side-readouts hud-speed-box">
        <div class="hud-unit-label">IAS // KTS</div>
        <div class="hud-big-num" id="hud-speed-val">420</div>
        <div style="font-size:0.68rem;color:var(--text-metal)" id="hud-mach-val">M 0.64</div>
      </div>

      <div class="hud-side-readouts hud-alt-box">
        <div class="hud-unit-label">ALT // M</div>
        <div class="hud-big-num" id="hud-alt-val">680</div>
        <div style="font-size:0.68rem;color:var(--text-metal)" id="hud-agl-val">AGL 420 M</div>
      </div>

      <div class="hud-alert-toast hidden" id="hud-stall-toast" style="border-color:var(--accent-red);color:#fecaca">STALL WARNING</div>
      <div class="hud-alert-toast hidden" id="hud-notify-toast"></div>
      <div class="dev-perf-overlay hidden" id="hud-perf-overlay"></div>

      <div class="hud-bottom-bar">
        <div class="hud-mini-radar" aria-label="Tactical Navigation Indicator">
          <div style="position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;background:#F1F5F9;border-radius:50%"></div>
          <div id="hud-radar-pip" style="position:absolute;left:50%;top:16%;width:7px;height:7px;margin:-3.5px;background:#43B8FF;border-radius:50%;box-shadow:0 0 6px #43B8FF"></div>
        </div>
      </div>
    `;

    this.objEl = this.el.querySelector('#hud-obj-text')!;
    this.distEl = this.el.querySelector('#hud-dist-text')!;
    this.headingEl = this.el.querySelector('#hud-hdg-val')!;
    this.speedEl = this.el.querySelector('#hud-speed-val')!;
    this.machEl = this.el.querySelector('#hud-mach-val')!;
    this.altEl = this.el.querySelector('#hud-alt-val')!;
    this.aglEl = this.el.querySelector('#hud-agl-val')!;
    this.stallToast = this.el.querySelector('#hud-stall-toast')!;
    this.alertToast = this.el.querySelector('#hud-notify-toast')!;
    this.pitchLadderGroup = this.el.querySelector('#hud-pitch-ladder')!;
    this.radarPip = this.el.querySelector('#hud-radar-pip')!;
    this.perfOverlay = this.el.querySelector('#hud-perf-overlay')!;
    this.weatherSelect = this.el.querySelector('#hud-weather-select')!;

    this.weatherSelect.addEventListener('change', () => {
      handlers.onWeatherChange?.(this.weatherSelect.value as WeatherId);
      this.weatherSelect.blur();
    });
    this.el.querySelector('#hud-pause-btn')!.addEventListener('click', handlers.onPause);
  }

  setVisible(visible: boolean, isPhotoMode = false): void {
    this.el.classList.toggle('hidden', !visible);
    this.el.classList.toggle('hud-photo-mode', visible && isPhotoMode);
  }

  syncWeather(id: WeatherId): void {
    this.weatherSelect.value = id;
  }

  setCameraMode(_mode: CameraMode): void {}

  showToast(text: string): void {
    this.alertToast.textContent = text;
    this.alertToast.classList.remove('hidden');
    window.clearTimeout(this.alertTimeout);
    this.alertTimeout = window.setTimeout(() => {
      this.alertToast.classList.add('hidden');
    }, 2200);
  }

  updateTelemetry(t: TelemetrySnapshot): void {
    // Update SVG pitch ladder smoothly every frame, throttle text/bar layout churn to ~18 Hz
    const pitchPx = Math.max(-42, Math.min(42, t.pitchDeg * 1.4));
    const tx = `rotate(${-t.rollDeg}) translate(0, ${pitchPx.toFixed(1)})`;
    if (tx !== this.lastPitchTx) {
      this.lastPitchTx = tx;
      this.pitchLadderGroup.setAttribute('transform', tx);
    }

    const now = performance.now();
    if (now - this.lastHudDrawMs < 55) return;
    this.lastHudDrawMs = now;

    this.speedEl.textContent = String(t.speedKts);
    this.machEl.textContent = `M ${t.mach.toFixed(2)}`;
    this.altEl.textContent = String(t.altitudeM);
    this.aglEl.textContent = `AGL ${t.aglM} M`;
    this.headingEl.textContent = `${String(t.headingDeg).padStart(3, '0')}°`;
    this.stallToast.classList.toggle('hidden', !t.stallWarning);
  }

  updateMission(status: MissionRuntimeStatus, telemetry: TelemetrySnapshot): void {
    const now = performance.now();
    if (now - this.lastMissionDrawMs < 65 && status.objectiveText === this.lastObjText) return;
    this.lastMissionDrawMs = now;

    if (status.objectiveText !== this.lastObjText) {
      this.lastObjText = status.objectiveText;
      this.objEl.textContent = status.objectiveText;
    }
    const timerSuffix =
      status.remainingSec > 0
        ? ` • ${String(Math.floor(status.remainingSec / 60)).padStart(2, '0')}:${String(
            Math.floor(status.remainingSec % 60)
          ).padStart(2, '0')}`
        : '';

    if (status.activeWaypoint) {
      const distStr = `TGT ${status.distanceToTargetM} M${timerSuffix}`;
      if (distStr !== this.lastDistText) {
        this.lastDistText = distStr;
        this.distEl.textContent = distStr;
      }
      const dx = status.activeWaypoint[0] - telemetry.worldX;
      const dz = status.activeWaypoint[2] - telemetry.worldZ;
      const worldAngle = Math.atan2(dx, -dz);
      const relAngle = worldAngle - (telemetry.headingDeg * Math.PI) / 180;
      const pctRadius = 38 * Math.min(1, Math.max(0.18, status.distanceToTargetM / 2800));
      const pxPct = 50 + Math.sin(relAngle) * pctRadius;
      const pyPct = 50 - Math.cos(relAngle) * pctRadius;
      this.radarPip.style.left = `${pxPct.toFixed(1)}%`;
      this.radarPip.style.top = `${pyPct.toFixed(1)}%`;
      this.radarPip.style.opacity = '1';
    } else {
      const openStr = `OPEN AIRSPACE${timerSuffix}`;
      if (openStr !== this.lastDistText) {
        this.lastDistText = openStr;
        this.distEl.textContent = openStr;
      }
      this.radarPip.style.opacity = '0.2';
    }
  }

  updatePerformance(perf: PerformanceSnapshot, show: boolean): void {
    this.perfOverlay.classList.toggle('hidden', !show);
    if (!show) return;
    const now = performance.now();
    if (now - this.lastPerfDrawMs < 250) return;
    this.lastPerfDrawMs = now;
    this.perfOverlay.innerHTML = `
      <div>${perf.backend} • ${perf.fps} FPS (${perf.frameTimeMs} ms)</div>
      <div>DRAW ${perf.drawCalls} • TRIS ${perf.triangles.toLocaleString()}</div>
      <div>SCALE ${(perf.renderScale * 100).toFixed(0)}%${perf.memoryMb ? ` • RAM ${perf.memoryMb} MB` : ''}</div>
    `;
  }
}
