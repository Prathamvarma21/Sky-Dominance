import { ENVIRONMENT_LIST, WEATHER_LIST } from '../../config/environmentsCatalog.ts';
import { CAMPAIGN_MISSIONS } from '../../config/campaignMissions.ts';
import type { EnvironmentId, WeatherId } from '../../types/environment.ts';
import type { GameModeId } from '../../types/mission.ts';

const GAME_MODES: { id: GameModeId; label: string; desc: string }[] = [
  { id: 'free_flight', label: 'Free Flight', desc: 'Unrestricted open-sky exploration & stunts' },
  { id: 'campaign', label: 'Campaign', desc: '20-mission sequential tactical operations' },
  { id: 'arcade_dogfight', label: 'Arcade Dogfight', desc: 'Fast-paced interceptor drone engagements' },
  { id: 'air_racing', label: 'Air Racing', desc: 'Timed canyon & alpine gate sprint' },
  { id: 'flight_training', label: 'Flight Training', desc: 'Runway takeoff, climbs & approach drills' },
  { id: 'survival', label: 'Survival', desc: 'Endure escalating waves of rival craft' },
  { id: 'landing_challenges', label: 'Landing Challenges', desc: 'Precision glide slope & touchdown tests' },
  { id: 'photo_mode', label: 'Photo Mode', desc: 'Freeze airframe & compose orbit shots' },
];

export class FlightModesView {
  public readonly el: HTMLDivElement;
  private selectedMode: GameModeId = 'free_flight';
  private selectedEnv: EnvironmentId = 'himalayan_skies';
  private selectedWeather: WeatherId = 'sunrise';
  private startAirborne = true;

  private modeListEl: HTMLDivElement;
  private envGridEl: HTMLDivElement;
  private weatherSelect: HTMLSelectElement;
  private startModeSelect: HTMLSelectElement;

  constructor(
    private handlers: {
      onLaunchFreeMode: (params: {
        mode: GameModeId;
        envId: EnvironmentId;
        weatherId: WeatherId;
        startAirborne: boolean;
      }) => void;
      onOpenCampaign: () => void;
      onBack: () => void;
      onClickSfx: () => void;
    }
  ) {
    this.el = document.createElement('div');
    this.el.className = 'overlay-panel-view hidden';

    const header = document.createElement('div');
    header.className = 'view-header-bar';
    header.innerHTML = `
      <div>
        <div class="view-title">FLIGHT OPERATIONS & THEATERS</div>
        <div class="view-subtitle">SELECT GAME MODE, TERRAIN ENVIRONMENT & ATMOSPHERIC WEATHER</div>
      </div>
    `;
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'mil-btn';
    backBtn.textContent = 'BACK';
    backBtn.addEventListener('click', () => {
      this.handlers.onClickSfx();
      this.handlers.onBack();
    });
    header.appendChild(backBtn);

    const body = document.createElement('div');
    body.style.cssText = 'display:flex;flex-direction:column;gap:12px;flex:1;min-height:0;overflow-y:auto;padding:8px 0';

    this.modeListEl = document.createElement('div');
    this.modeListEl.className = 'mode-chip-strip';

    this.envGridEl = document.createElement('div');
    this.envGridEl.className = 'mission-grid modes-env-grid';

    const footerBar = document.createElement('div');
    footerBar.className = 'modes-footer-bar';

    const controlsGroup = document.createElement('div');
    controlsGroup.style.cssText = 'display:flex;flex-wrap:wrap;gap:12px;align-items:center';

    this.weatherSelect = document.createElement('select');
    this.weatherSelect.className = 'hud-weather-pill';
    for (const w of WEATHER_LIST) {
      const opt = document.createElement('option');
      opt.value = w.id;
      opt.textContent = `WEATHER: ${w.label.toUpperCase()}`;
      this.weatherSelect.appendChild(opt);
    }
    this.weatherSelect.addEventListener('change', () => {
      this.selectedWeather = this.weatherSelect.value as WeatherId;
    });

    this.startModeSelect = document.createElement('select');
    this.startModeSelect.className = 'hud-weather-pill';
    this.startModeSelect.innerHTML = `
      <option value="airborne">START: AIRBORNE PATROL</option>
      <option value="runway">START: RUNWAY TAKEOFF</option>
    `;
    this.startModeSelect.addEventListener('change', () => {
      this.startAirborne = this.startModeSelect.value === 'airborne';
    });

    controlsGroup.append(this.weatherSelect, this.startModeSelect);

    const launchBtn = document.createElement('button');
    launchBtn.type = 'button';
    launchBtn.className = 'mil-btn mil-btn-primary';
    launchBtn.textContent = 'LAUNCH FLIGHT';
    launchBtn.addEventListener('click', () => {
      this.handlers.onClickSfx();
      if (this.selectedMode === 'campaign') {
        this.handlers.onOpenCampaign();
        return;
      }
      this.handlers.onLaunchFreeMode({
        mode: this.selectedMode,
        envId: this.selectedEnv,
        weatherId: this.selectedWeather,
        startAirborne: this.startAirborne,
      });
    });

    footerBar.append(controlsGroup, launchBtn);
    body.append(this.modeListEl, this.envGridEl);
    this.el.append(header, body, footerBar);
    this.render();
  }

  setVisible(visible: boolean): void {
    if (visible) this.render();
    this.el.classList.toggle('hidden', !visible);
  }

  private render(): void {
    this.modeListEl.innerHTML = '';
    for (const gm of GAME_MODES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `livery-chip ${gm.id === this.selectedMode ? 'active' : ''}`;
      btn.title = gm.desc;
      btn.textContent = gm.label.toUpperCase();
      btn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        if (gm.id === 'campaign') {
          this.handlers.onOpenCampaign();
          return;
        }
        this.selectedMode = gm.id;
        // Match sensible start posture for training vs landing
        if (gm.id === 'flight_training') {
          this.startAirborne = false;
          this.startModeSelect.value = 'runway';
        } else if (gm.id === 'landing_challenges') {
          this.startAirborne = true;
          this.startModeSelect.value = 'airborne';
        }
        this.render();
      });
      this.modeListEl.appendChild(btn);
    }

    this.envGridEl.innerHTML = '';
    for (const env of ENVIRONMENT_LIST) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'mission-tile';
      tile.style.backgroundImage = `url('${env.thumbnailPath}')`;
      if (env.id === this.selectedEnv) {
        tile.style.borderColor = 'var(--accent-blue)';
      }
      tile.innerHTML = `
        <div class="mission-tile-scrim">
          <div class="mission-num">${env.subtitle.toUpperCase()}</div>
          <div class="mission-title">${env.name}</div>
          <div class="mission-meta"><span>${env.description.slice(0, 68)}...</span></div>
        </div>
      `;
      tile.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.selectedEnv = env.id;
        this.selectedWeather = env.defaultWeather;
        this.weatherSelect.value = env.defaultWeather;
        this.render();
      });
      this.envGridEl.appendChild(tile);
    }

    // Also link representative preset mission counts quietly
    void CAMPAIGN_MISSIONS.length;
  }
}
