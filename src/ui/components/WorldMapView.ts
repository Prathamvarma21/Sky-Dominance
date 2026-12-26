import { WORLD_LOCATIONS, type WorldLocationDef } from '../../config/cosmeticsCatalog.ts';
import { ENVIRONMENTS_CATALOG } from '../../config/environmentsCatalog.ts';
import type { ProgressionSystem } from '../../persistence/ProgressionSystem.ts';
import type { EnvironmentId } from '../../types/environment.ts';

export class WorldMapView {
  public readonly el: HTMLDivElement;
  private filterEnv: EnvironmentId | 'all' = 'all';
  private filterEl: HTMLDivElement;
  private gridEl: HTMLDivElement;

  constructor(
    private progression: ProgressionSystem,
    private handlers: {
      onDeployToLocation: (loc: WorldLocationDef) => void;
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
        <div class="view-title">GLOBAL OPERATIONS WORLD MAP</div>
        <div class="view-subtitle">DISCOVER AIRFIELDS, CARRIER GROUPS, INDUSTRIAL HUBS & BEACONS</div>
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

    this.filterEl = document.createElement('div');
    this.filterEl.className = 'chapter-tabs-bar';

    this.gridEl = document.createElement('div');
    this.gridEl.className = 'challenge-card-grid';
    this.gridEl.style.overflowY = 'auto';
    this.gridEl.style.flex = '1';

    this.el.append(header, this.filterEl, this.gridEl);
  }

  setVisible(visible: boolean): void {
    if (visible) this.render();
    this.el.classList.toggle('hidden', !visible);
  }

  private render(): void {
    const envs: { id: EnvironmentId | 'all'; label: string }[] = [
      { id: 'all', label: `ALL SECTORS (${WORLD_LOCATIONS.length})` },
      { id: 'himalayan_skies', label: 'HIMALAYAN' },
      { id: 'desert_storm', label: 'DESERT' },
      { id: 'pacific_horizon', label: 'PACIFIC' },
      { id: 'midnight_city', label: 'MIDNIGHT CITY' },
      { id: 'emerald_valley', label: 'EMERALD VALLEY' },
      { id: 'thunder_skies', label: 'THUNDER SKIES' },
    ];

    this.filterEl.innerHTML = '';
    for (const e of envs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chapter-tab-btn ${this.filterEnv === e.id ? 'active' : ''}`;
      btn.textContent = e.label;
      btn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.filterEnv = e.id;
        this.render();
      });
      this.filterEl.appendChild(btn);
    }

    const discovered = this.progression.data.discoveredLocations;
    const filtered = WORLD_LOCATIONS.filter(
      (l) => this.filterEnv === 'all' || l.environmentId === this.filterEnv
    );

    this.gridEl.innerHTML = '';
    for (const loc of filtered) {
      const spec = ENVIRONMENTS_CATALOG[loc.environmentId];
      const isFound = discovered.includes(loc.id);
      const card = document.createElement('div');
      card.className = 'challenge-card';
      card.innerHTML = `
        <div class="challenge-card-top" style="background-image:url('${spec.thumbnailPath}')">
          <div class="challenge-card-scrim">
            <span>${loc.category.toUpperCase()} // ${spec.name.toUpperCase()}</span>
            <span style="color:${isFound ? '#4ade80' : '#f59e0b'}">${isFound ? 'DISCOVERED' : `+${loc.rewardCredits} CR`}</span>
          </div>
        </div>
        <div class="challenge-card-body">
          <div class="challenge-title">${loc.name}</div>
          <div class="challenge-desc">${loc.description}</div>
          <div class="challenge-meta-row">
            <span>COORDS: X:${loc.position[0]} Z:${loc.position[1]}</span>
            <span>ALT: ${loc.spawnAltitudeM}M</span>
          </div>
        </div>
      `;
      const footer = document.createElement('div');
      footer.className = 'challenge-card-footer';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mil-btn primary';
      btn.style.width = '100%';
      btn.textContent = 'DEPLOY TO SECTOR';
      btn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.handlers.onDeployToLocation(loc);
      });
      footer.appendChild(btn);
      card.appendChild(footer);
      this.gridEl.appendChild(card);
    }
  }
}
