import { UNLOCKABLE_PHOTO_FILTERS } from '../../config/cosmeticsCatalog.ts';
import { WEATHER_LIST } from '../../config/environmentsCatalog.ts';
import { isFullscreenActive, toggleDesktopFullscreen } from '../../core/mobileViewport.ts';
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
  private hullFillEl: HTMLDivElement;
  private energyFillEl: HTMLDivElement;
  private beaconMeterEl: HTMLDivElement;
  private beaconBarFillEl: HTMLDivElement;
  private beaconPctEl: HTMLSpanElement;
  private bossBarEl: HTMLDivElement;
  private bossNameEl: HTMLDivElement;
  private bossPhaseEl: HTMLDivElement;
  private bossHpFillEl: HTMLDivElement;
  private subtitleEl: HTMLDivElement;
  private rewardToastEl: HTMLDivElement;
  private stallToast: HTMLDivElement;
  private alertToast: HTMLDivElement;
  private pitchLadderGroup: SVGGElement;
  private radarPip: HTMLDivElement;
  private perfOverlay: HTMLDivElement;
  private lockBoxEl: HTMLDivElement;
  private lockLabelEl: HTMLSpanElement;
  private threatToastEl: HTMLDivElement;
  private flarePillEl: HTMLSpanElement;
  private seekerPillEl: HTMLSpanElement;
  private photoStudioEl: HTMLDivElement;
  private photoRestoreBtn: HTMLButtonElement;
  private photoFilterSelect: HTMLSelectElement;
  private photoWeatherSelect: HTMLSelectElement;

  private alertTimeout = 0;
  private rewardTimeout = 0;
  private subtitleTimeout = 0;
  private lastHudDrawMs = 0;
  private lastPitchTx = '';
  private isPhotoFrozen = false;
  private activeFilterCss = 'none';

  constructor(
    private handlers: {
      onPause: () => void;
      onWeatherChange?: (w: WeatherId) => void;
      onCameraCycle?: () => void;
      onGearToggle?: () => void;
      onPhotoFreezeToggle?: (frozen: boolean) => void;
      onPhotoFovChange?: (fovDeg: number) => void;
      onPhotoExposureChange?: (val: number) => void;
      onPhotoCapture?: (filterCss: string) => string;
      getUnlockedPhotoFilters?: () => string[];
    }
  ) {
    this.el = document.createElement('div');
    this.el.className = 'hud-layer hidden';

    this.el.innerHTML = `
      <div class="hud-top-bar">
        <div class="hud-objective-box">
          <div class="hud-obj-label">ACTIVE OBJECTIVE</div>
          <div class="hud-obj-text" id="hud-obj-text">FREE FLIGHT</div>
          <div style="font-size:0.68rem;color:var(--text-metal);margin-top:2px" id="hud-dist-text">NAV --</div>
          <div class="hud-beacon-pill hidden" id="hud-beacon-meter">
            <span>SIG</span>
            <div class="hud-beacon-track"><div class="hud-beacon-fill" id="hud-beacon-fill"></div></div>
            <span id="hud-beacon-pct">0%</span>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;align-items:center;gap:6px">
          <div class="hud-compass-box">
            <div class="hud-obj-label">HDG</div>
            <div class="hud-heading-val" id="hud-hdg-val">000°</div>
          </div>

          <div class="hud-boss-bar hidden" id="hud-boss-bar">
            <div class="hud-boss-head">
              <span id="hud-boss-name">IRON GUARDIAN</span>
              <span id="hud-boss-phase">PHASE 1/2</span>
            </div>
            <div class="hud-boss-track"><div class="hud-boss-fill" id="hud-boss-fill"></div></div>
          </div>
        </div>

        <div class="hud-top-right">
          <button type="button" id="hud-fs-btn" class="mil-btn hud-mini-btn" title="Fullscreen">FS</button>
          <button type="button" id="hud-cam-btn" class="mil-btn hud-mini-btn">CAM</button>
          <button type="button" id="hud-pause-btn" class="mil-btn hud-mini-btn">PAUSE</button>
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
      <div class="hud-threat-toast hidden" id="hud-threat-toast">INCOMING PULSE — [F] FLARES</div>
      <div class="hud-alert-toast hidden" id="hud-notify-toast"></div>
      <div class="hud-lock-box hidden" id="hud-lock-box"><span class="hud-lock-label" id="hud-lock-label">TGT</span></div>
      <div class="hud-reward-toast hidden" id="hud-reward-toast"></div>
      <div class="hud-radio-subtitle hidden" id="hud-subtitle-bar"></div>
      <div class="dev-perf-overlay hidden" id="hud-perf-overlay"></div>

      <div class="hud-bottom-bar">
        <div class="hud-slim-vitals">
          <div class="hud-vital-row"><span>HULL</span><div class="hud-slim-track"><div class="hud-slim-fill hull" id="hud-hull-fill"></div></div></div>
          <div class="hud-vital-row"><span>BOOST</span><div class="hud-slim-track"><div class="hud-slim-fill energy" id="hud-energy-fill"></div></div></div>
          <div class="hud-combat-pills">
            <span id="hud-seeker-pill">MSL: RDY</span>
            <span id="hud-flare-pill">[F] FLARE: RDY</span>
          </div>
        </div>
        <div class="hud-mini-radar" aria-label="Tactical Navigation Indicator">
          <div style="position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;background:#F1F5F9;border-radius:50%"></div>
          <div id="hud-radar-pip" style="position:absolute;left:50%;top:16%;width:7px;height:7px;margin:-3.5px;background:#43B8FF;border-radius:50%;box-shadow:0 0 6px #43B8FF"></div>
        </div>
      </div>

      <div class="hud-photo-studio hidden" id="hud-photo-studio">
        <div class="hud-photo-row">
          <span class="view-subtitle">PHOTO STUDIO // ORBIT & FRAME</span>
          <button type="button" id="photo-freeze-btn" class="mil-btn hud-mini-btn">FREEZE</button>
          <button type="button" id="photo-hide-btn" class="mil-btn hud-mini-btn">HIDE UI</button>
          <button type="button" id="photo-snap-btn" class="mil-btn primary hud-mini-btn">CAPTURE PNG</button>
        </div>
        <div class="hud-photo-controls">
          <label>FOV <input id="photo-fov" type="range" min="42" max="90" value="54" /></label>
          <label>EXP <input id="photo-exp" type="range" min="0.6" max="1.75" step="0.05" value="1.0" /></label>
          <select id="photo-weather" class="hud-weather-pill"></select>
          <select id="photo-filter" class="hud-weather-pill"></select>
        </div>
      </div>

      <button type="button" id="photo-restore-btn" class="mil-btn hud-photo-restore hidden">SHOW STUDIO</button>
    `;

    this.objEl = this.el.querySelector('#hud-obj-text')!;
    this.distEl = this.el.querySelector('#hud-dist-text')!;
    this.headingEl = this.el.querySelector('#hud-hdg-val')!;
    this.speedEl = this.el.querySelector('#hud-speed-val')!;
    this.machEl = this.el.querySelector('#hud-mach-val')!;
    this.altEl = this.el.querySelector('#hud-alt-val')!;
    this.aglEl = this.el.querySelector('#hud-agl-val')!;
    this.hullFillEl = this.el.querySelector('#hud-hull-fill')!;
    this.energyFillEl = this.el.querySelector('#hud-energy-fill')!;
    this.beaconMeterEl = this.el.querySelector('#hud-beacon-meter')!;
    this.beaconBarFillEl = this.el.querySelector('#hud-beacon-fill')!;
    this.beaconPctEl = this.el.querySelector('#hud-beacon-pct')!;
    this.bossBarEl = this.el.querySelector('#hud-boss-bar')!;
    this.bossNameEl = this.el.querySelector('#hud-boss-name')!;
    this.bossPhaseEl = this.el.querySelector('#hud-boss-phase')!;
    this.bossHpFillEl = this.el.querySelector('#hud-boss-fill')!;
    this.subtitleEl = this.el.querySelector('#hud-subtitle-bar')!;
    this.rewardToastEl = this.el.querySelector('#hud-reward-toast')!;
    this.stallToast = this.el.querySelector('#hud-stall-toast')!;
    this.alertToast = this.el.querySelector('#hud-notify-toast')!;
    this.pitchLadderGroup = this.el.querySelector('#hud-pitch-ladder')!;
    this.radarPip = this.el.querySelector('#hud-radar-pip')!;
    this.perfOverlay = this.el.querySelector('#hud-perf-overlay')!;
    this.lockBoxEl = this.el.querySelector('#hud-lock-box')!;
    this.lockLabelEl = this.el.querySelector('#hud-lock-label')!;
    this.threatToastEl = this.el.querySelector('#hud-threat-toast')!;
    this.flarePillEl = this.el.querySelector('#hud-flare-pill')!;
    this.seekerPillEl = this.el.querySelector('#hud-seeker-pill')!;
    this.photoStudioEl = this.el.querySelector('#hud-photo-studio')!;
    this.photoRestoreBtn = this.el.querySelector('#photo-restore-btn')!;
    this.photoFilterSelect = this.el.querySelector('#photo-filter')!;
    this.photoWeatherSelect = this.el.querySelector('#photo-weather')!;
    this.photoWeatherSelect.innerHTML = WEATHER_LIST.map(
      (w) => `<option value="${w.id}">${w.label.toUpperCase()}</option>`
    ).join('');
    this.photoWeatherSelect.addEventListener('change', () => {
      handlers.onWeatherChange?.(this.photoWeatherSelect.value as WeatherId);
    });

    this.el.querySelector('#hud-pause-btn')!.addEventListener('click', handlers.onPause);
    this.el.querySelector('#hud-cam-btn')!.addEventListener('click', () => handlers.onCameraCycle?.());
    const fsBtn = this.el.querySelector<HTMLButtonElement>('#hud-fs-btn')!;
    const syncFs = () => {
      fsBtn.textContent = isFullscreenActive() ? 'WIN' : 'FS';
    };
    syncFs();
    fsBtn.addEventListener('click', () => void toggleDesktopFullscreen().then(syncFs));
    document.addEventListener('fullscreenchange', syncFs);

    const freezeBtn = this.el.querySelector<HTMLButtonElement>('#photo-freeze-btn')!;
    freezeBtn.addEventListener('click', () => {
      this.isPhotoFrozen = !this.isPhotoFrozen;
      freezeBtn.textContent = this.isPhotoFrozen ? 'UNFREEZE' : 'FREEZE';
      handlers.onPhotoFreezeToggle?.(this.isPhotoFrozen);
    });

    this.el.querySelector('#photo-hide-btn')!.addEventListener('click', () => {
      this.photoStudioEl.classList.add('hidden');
      this.el.classList.add('hud-clean-capture');
      this.photoRestoreBtn.classList.remove('hidden');
    });

    this.photoRestoreBtn.addEventListener('click', () => {
      this.el.classList.remove('hud-clean-capture');
      this.photoRestoreBtn.classList.add('hidden');
      this.photoStudioEl.classList.remove('hidden');
    });

    this.el.querySelector('#photo-fov')!.addEventListener('input', (e) => {
      handlers.onPhotoFovChange?.(Number((e.target as HTMLInputElement).value));
    });

    this.el.querySelector('#photo-exp')!.addEventListener('input', (e) => {
      handlers.onPhotoExposureChange?.(Number((e.target as HTMLInputElement).value));
    });

    this.photoFilterSelect.addEventListener('change', () => {
      this.activeFilterCss = this.photoFilterSelect.value || 'none';
      const canvas = document.querySelector<HTMLCanvasElement>('#app canvas, canvas');
      if (canvas) {
        canvas.style.filter = this.activeFilterCss === 'none' ? '' : this.activeFilterCss;
      }
    });

    this.el.querySelector('#photo-snap-btn')!.addEventListener('click', () => {
      if (!handlers.onPhotoCapture) return;
      const dataUrl = handlers.onPhotoCapture(this.activeFilterCss);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `sky-dominance-${Date.now()}.png`;
      a.click();
      this.showRewardToast('SCREENSHOT CAPTURED (PNG)');
    });
  }

  setVisible(visible: boolean, isPhotoMode = false): void {
    this.el.classList.toggle('hidden', !visible);
    this.el.classList.toggle('hud-photo-mode', visible && isPhotoMode);
    this.el.classList.remove('hud-clean-capture');
    this.photoStudioEl.classList.toggle('hidden', !(visible && isPhotoMode));
    this.photoRestoreBtn.classList.add('hidden');

    if (visible && isPhotoMode) {
      this.isPhotoFrozen = false;
      const freezeBtn = this.el.querySelector<HTMLButtonElement>('#photo-freeze-btn');
      if (freezeBtn) freezeBtn.textContent = 'FREEZE';
      const unlockedIds = this.handlers.getUnlockedPhotoFilters?.() ?? ['filter_natural'];
      this.photoFilterSelect.innerHTML = UNLOCKABLE_PHOTO_FILTERS.map((f) => {
        const owned = unlockedIds.includes(f.id);
        return `<option value="${f.value}" ${owned ? '' : 'disabled'}>${f.name}${owned ? '' : ' (LOCKED)'}</option>`;
      }).join('');
      this.activeFilterCss = 'none';
    } else {
      const canvas = document.querySelector<HTMLCanvasElement>('#app canvas, canvas');
      if (canvas) canvas.style.filter = '';
    }
  }

  syncWeather(id: WeatherId): void {
    this.photoWeatherSelect.value = id;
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

  showRewardToast(text: string): void {
    this.rewardToastEl.textContent = text;
    this.rewardToastEl.classList.remove('hidden');
    window.clearTimeout(this.rewardTimeout);
    this.rewardTimeout = window.setTimeout(() => {
      this.rewardToastEl.classList.add('hidden');
    }, 2800);
  }

  showSubtitle(payload: { speaker: string; text: string; durationMs?: number } | null): void {
    window.clearTimeout(this.subtitleTimeout);
    if (!payload) {
      this.subtitleEl.classList.add('hidden');
      return;
    }
    this.subtitleEl.innerHTML = `<strong style="color:var(--accent-blue)">[${payload.speaker}]</strong> ${payload.text}`;
    this.subtitleEl.classList.remove('hidden');
    this.subtitleTimeout = window.setTimeout(() => {
      this.subtitleEl.classList.add('hidden');
    }, payload.durationMs ?? 3800);
  }

  updateTelemetry(t: TelemetrySnapshot): void {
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
    this.hullFillEl.style.width = `${Math.max(0, Math.min(100, t.health))}%`;
    this.energyFillEl.style.width = `${Math.max(0, Math.min(100, t.boostEnergy))}%`;
  }

  updateMission(status: MissionRuntimeStatus, telemetry: TelemetrySnapshot): void {
    this.el.classList.toggle('hud-blackout-mode', Boolean(status.limitedHud));
    this.objEl.textContent = status.objectiveText;
    const timerSuffix =
      status.remainingSec > 0
        ? ` • ${String(Math.floor(status.remainingSec / 60)).padStart(2, '0')}:${String(
            Math.floor(status.remainingSec % 60)
          ).padStart(2, '0')}`
        : '';

    if (status.beaconSignalStrength !== undefined) {
      this.beaconMeterEl.classList.remove('hidden');
      const pct = Math.round(status.beaconSignalStrength * 100);
      this.beaconBarFillEl.style.width = `${pct}%`;
      this.beaconPctEl.textContent = `${pct}%`;
    } else {
      this.beaconMeterEl.classList.add('hidden');
    }

    if (status.bossStatus && status.bossStatus.active) {
      this.bossBarEl.classList.remove('hidden');
      this.bossNameEl.textContent = status.bossStatus.name;
      this.bossPhaseEl.textContent = `PHASE ${status.bossStatus.phase}/${status.bossStatus.maxPhases}`;
      const hpPct = Math.max(
        0,
        Math.min(100, (status.bossStatus.hp / Math.max(1, status.bossStatus.maxHp)) * 100)
      );
      this.bossHpFillEl.style.width = `${hpPct.toFixed(1)}%`;
    } else {
      this.bossBarEl.classList.add('hidden');
    }

    if (status.activeWaypoint) {
      this.distEl.textContent = `TGT ${status.distanceToTargetM} M${timerSuffix}`;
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
      this.distEl.textContent = `SCORE ${status.score}${timerSuffix}`;
      this.radarPip.style.opacity = '0.2';
    }
  }

  updatePerformance(perf: PerformanceSnapshot, show: boolean): void {
    this.perfOverlay.classList.toggle('hidden', !show);
    if (!show) return;
    this.perfOverlay.innerHTML = `
      <div>${perf.backend} • ${perf.fps} FPS (${perf.frameTimeMs} ms)</div>
      <div>DRAW ${perf.drawCalls} • TRIS ${perf.triangles.toLocaleString()}</div>
      <div>SCALE ${(perf.renderScale * 100).toFixed(0)}%${perf.memoryMb ? ` • RAM ${perf.memoryMb} MB` : ''}</div>
    `;
  }

  updateCombatHud(state: {
    lockBox: { xPct: number; yPct: number; distanceM: number; locked: boolean; label: string } | null;
    incomingThreat: boolean;
    flareReady: boolean;
    flareCooldownSec: number;
    seekerReady: boolean;
  }): void {
    this.threatToastEl.classList.toggle('hidden', !state.incomingThreat);
    this.seekerPillEl.textContent = state.seekerReady ? 'MSL: RDY' : 'MSL: REARM';
    this.seekerPillEl.style.color = state.seekerReady ? '#43B8FF' : '#94a3b8';
    const isTouchUi = document.getElementById('ui-root')?.classList.contains('touch-ui-active');
    const flarePrefix = isTouchUi ? 'FLARE' : '[F] FLARE';
    this.flarePillEl.textContent = state.flareReady ? `${flarePrefix}: RDY` : `${flarePrefix}: ${state.flareCooldownSec}S`;
    this.flarePillEl.style.color = state.flareReady ? '#fbbf24' : '#94a3b8';

    if (state.lockBox) {
      this.lockBoxEl.classList.remove('hidden');
      this.lockBoxEl.classList.toggle('locked', state.lockBox.locked);
      this.lockBoxEl.style.left = `${state.lockBox.xPct.toFixed(1)}%`;
      this.lockBoxEl.style.top = `${state.lockBox.yPct.toFixed(1)}%`;
      this.lockLabelEl.textContent = `${state.lockBox.label} ${state.lockBox.distanceM}M ${state.lockBox.locked ? 'LOCK' : ''}`;
    } else {
      this.lockBoxEl.classList.add('hidden');
    }
  }
}
