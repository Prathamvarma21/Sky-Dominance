import { ENVIRONMENT_LIST, WEATHER_LIST } from '../../config/environmentsCatalog.ts';
import type { EnvironmentId, WeatherId } from '../../types/environment.ts';
import type { AIPersonality, GameModeId } from '../../types/mission.ts';

const GAME_MODES: { id: GameModeId; label: string; desc: string }[] = [
  { id: 'campaign', label: 'Story Campaign', desc: 'Operation Broken Horizon: 6 chapters & 30 tactical missions' },
  { id: 'sky_battle', label: 'Sky Battle', desc: 'Arcade interceptor engagement vs custom adversary waves' },
  { id: 'air_racing', label: 'Air Racing', desc: 'High-speed timed 6-gate canyon & ridge circuit' },
  { id: 'survival', label: 'Survival', desc: 'Endure escalating hostile waves across 90s combat clock' },
  { id: 'landing_challenges', label: 'Landing Challenges', desc: 'Precision runway or CVN carrier deck arrest approach' },
  { id: 'free_flight', label: 'Open World Free Flight', desc: 'Explore theaters, discover landmarks & airborne caches' },
  { id: 'photo_mode', label: 'Photo Mode', desc: 'Freeze gameplay, tweak camera lenses/filters & save HD stills' },
];

export class FlightModesView {
  public readonly el: HTMLDivElement;
  private selectedMode: GameModeId = 'free_flight';
  private selectedEnv: EnvironmentId = 'himalayan_skies';
  private selectedWeather: WeatherId = 'sunrise';
  private selectedDifficulty: AIPersonality = 'standard';
  private startAirborne = true;

  private modeListEl: HTMLDivElement;
  private envGridEl: HTMLDivElement;
  private weatherSelect: HTMLSelectElement;
  private startModeSelect: HTMLSelectElement;
  private aiSelect: HTMLSelectElement;
  private modeRuleSummaryEl: HTMLDivElement;

  constructor(
    private handlers: {
      onLaunchFreeMode: (params: {
        mode: GameModeId;
        envId: EnvironmentId;
        weatherId: WeatherId;
        startAirborne: boolean;
        aiDifficulty?: AIPersonality;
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
        <div class="view-title">FLIGHT OPERATIONS & 7 GAME MODES</div>
        <div class="view-subtitle">SELECT MODE RULESET, THEATER ENVIRONMENT & WEATHER</div>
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

    this.modeRuleSummaryEl = document.createElement('div');
    this.modeRuleSummaryEl.className = 'mode-rule-banner';

    this.envGridEl = document.createElement('div');
    this.envGridEl.className = 'mission-grid modes-env-grid';

    const footerBar = document.createElement('div');
    footerBar.className = 'modes-footer-bar';

    const controlsGroup = document.createElement('div');
    controlsGroup.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;align-items:center';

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

    this.aiSelect = document.createElement('select');
    this.aiSelect.className = 'hud-weather-pill';
    this.aiSelect.innerHTML = `
      <option value="rookie">AI: ROOKIE WING</option>
      <option value="standard" selected>AI: STANDARD PATROL</option>
      <option value="aggressive">AI: AGGRESSIVE INTERCEPT</option>
      <option value="elite">AI: ELITE ACE</option>
    `;
    this.aiSelect.addEventListener('change', () => {
      this.selectedDifficulty = this.aiSelect.value as AIPersonality;
    });

    controlsGroup.append(this.weatherSelect, this.startModeSelect, this.aiSelect);

    const deployBtn = document.createElement('button');
    deployBtn.type = 'button';
    deployBtn.className = 'mil-btn primary';
    deployBtn.style.minWidth = '190px';
    deployBtn.textContent = 'LAUNCH SORTIE';
    deployBtn.addEventListener('click', () => {
      this.handlers.onClickSfx();
      if (this.selectedMode === 'campaign') {
        this.handlers.onOpenCampaign();
        return;
      }
      this.handlers.onLaunchFreeMode({
        mode: this.selectedMode,
        envId: this.selectedEnv,
        weatherId: this.selectedWeather,
        startAirborne: this.selectedMode === 'landing_challenges' ? true : this.startAirborne,
        aiDifficulty: this.selectedDifficulty,
      });
    });

    footerBar.append(controlsGroup, deployBtn);
    body.append(this.modeListEl, this.modeRuleSummaryEl, this.envGridEl);
    this.el.append(header, body, footerBar);
  }

  setMode(mode: GameModeId): void {
    this.selectedMode = mode;
    this.render();
  }

  setVisible(visible: boolean): void {
    if (visible) this.render();
    this.el.classList.toggle('hidden', !visible);
  }

  private render(): void {
    this.modeListEl.innerHTML = '';
    for (const gm of GAME_MODES) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `mode-chip ${gm.id === this.selectedMode ? 'active' : ''}`;
      chip.textContent = gm.label;
      chip.title = gm.desc;
      chip.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.selectedMode = gm.id;
        this.render();
      });
      this.modeListEl.appendChild(chip);
    }

    const activeMeta = GAME_MODES.find((g) => g.id === this.selectedMode);
    this.modeRuleSummaryEl.innerHTML = `
      <strong style="color:var(--accent-blue)">${activeMeta?.label.toUpperCase()}</strong>
      <span style="color:var(--text-silver)"> — ${activeMeta?.desc}</span>
    `;

    this.aiSelect.style.display =
      this.selectedMode === 'sky_battle' || this.selectedMode === 'survival' ? '' : 'none';
    this.startModeSelect.style.display =
      this.selectedMode === 'free_flight' ? '' : 'none';

    this.envGridEl.innerHTML = '';
    for (const env of ENVIRONMENT_LIST) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'mission-tile';
      card.style.backgroundImage = `url('${env.thumbnailPath}')`;
      if (env.id === this.selectedEnv) {
        card.style.borderColor = 'var(--accent-blue)';
        card.style.boxShadow = '0 0 0 1px var(--accent-blue) inset';
      }
      card.innerHTML = `
        <div class="mission-tile-scrim">
          <div class="mission-num">${env.subtitle}</div>
          <div class="mission-title">${env.name}</div>
          <div class="mission-meta">
            <span>${env.hasCarrier ? 'CARRIER + AIRFIELD' : 'AIRFIELD READY'}</span>
            <span>${env.defaultWeather.toUpperCase()}</span>
          </div>
        </div>
      `;
      card.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.selectedEnv = env.id;
        this.selectedWeather = env.defaultWeather;
        this.weatherSelect.value = env.defaultWeather;
        this.render();
      });
      this.envGridEl.appendChild(card);
    }
  }
}
