import { AIRCRAFT_CATALOG, AIRCRAFT_LIST } from '../../config/aircraftCatalog.ts';
import type { ProgressionSystem } from '../../persistence/ProgressionSystem.ts';
import type { AircraftId } from '../../types/aircraft.ts';

export class HangarView {
  public readonly el: HTMLDivElement;
  private previewId: AircraftId = 'f22';
  private previewLiveryId = 'f22_ghost';

  private specsCol: HTMLDivElement;
  private bottomTabs: HTMLDivElement;

  constructor(
    private progression: ProgressionSystem,
    private handlers: {
      onPreviewAircraft: (id: AircraftId, liveryId?: string) => void;
      onApplyLivery?: (id: AircraftId, liveryId: string) => void;
      onShowcaseToggle?: (patch: {
        gearDown?: boolean;
        canopyOpen?: boolean;
        afterburner?: boolean;
        lightsOn?: boolean;
        demoSweep?: boolean;
      }) => void;
      onLaunchFreeFlight: () => void;
      onBack: () => void;
      onClickSfx: () => void;
    }
  ) {
    this.el = document.createElement('div');
    this.el.className = 'hangar-overlay-view hidden';

    const header = document.createElement('div');
    header.className = 'view-header-bar';
    header.innerHTML = `
      <div>
        <div class="view-title">AIRCRAFT HANGAR</div>
        <div class="view-subtitle">DRAG TO ORBIT • PINCH OR SCROLL TO ZOOM • LIVE 3D INSPECTION</div>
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

    const grid = document.createElement('div');
    grid.className = 'hangar-main-grid';
    this.specsCol = document.createElement('div');
    this.specsCol.className = 'hangar-specs-col';
    grid.appendChild(this.specsCol);

    this.bottomTabs = document.createElement('div');
    this.bottomTabs.className = 'hangar-bottom-strip';

    this.el.append(header, grid, this.bottomTabs);
  }

  setVisible(visible: boolean): void {
    if (visible) {
      this.previewId = this.progression.data.selectedAircraftId;
      this.previewLiveryId = this.progression.data.selectedLiveries[this.previewId];
      this.render();
    }
    this.el.classList.toggle('hidden', !visible);
  }

  private render(): void {
    const spec = AIRCRAFT_CATALOG[this.previewId];
    const acUnlocked = this.progression.isAircraftUnlocked(this.previewId);
    const isEquipped = this.progression.data.selectedAircraftId === this.previewId;
    const xp = this.progression.data.xp;

    this.specsCol.innerHTML = `
      <div style="display:flex;gap:10px;align-items:center">
        <img src="${spec.referenceImage}" alt="${spec.name}" style="width:94px;height:56px;object-fit:cover;border:1px solid var(--border-metal);flex-shrink:0" />
        <div>
          <div class="view-subtitle">${spec.designation} • ${spec.countryTag}</div>
          <div class="view-title" style="font-size:1.5rem">${spec.name}</div>
        </div>
      </div>
      <p style="font-size:0.78rem;color:var(--text-metal);line-height:1.45">${spec.description}</p>
      <div id="hangar-action-row" style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap"></div>
    `;

    const actionRow = this.specsCol.querySelector('#hangar-action-row')!;
    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'mil-btn mil-btn-primary';
    mainBtn.style.flex = '1';

    if (acUnlocked) {
      mainBtn.textContent = isEquipped ? 'ACTIVE IN FLIGHT LINE' : 'SELECT AIRCRAFT';
      mainBtn.disabled = isEquipped && this.progression.data.selectedLiveries[this.previewId] === this.previewLiveryId;
      mainBtn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.progression.selectAircraft(this.previewId, this.previewLiveryId);
        this.render();
      });
    } else {
      const canBuy = xp >= spec.unlockXp;
      mainBtn.textContent = canBuy ? `UNLOCK (${spec.unlockXp} XP)` : `LOCKED (${spec.unlockXp} XP REQ)`;
      mainBtn.disabled = !canBuy;
      mainBtn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        if (this.progression.unlockAircraftWithXp(this.previewId)) {
          this.progression.selectAircraft(this.previewId, this.previewLiveryId);
          this.render();
        }
      });
    }
    actionRow.appendChild(mainBtn);

    const flyNowBtn = document.createElement('button');
    flyNowBtn.type = 'button';
    flyNowBtn.className = 'mil-btn';
    flyNowBtn.textContent = 'FREE FLIGHT';
    flyNowBtn.addEventListener('click', () => {
      this.handlers.onClickSfx();
      this.progression.selectAircraft(this.previewId, this.previewLiveryId);
      this.handlers.onLaunchFreeFlight();
    });
    actionRow.appendChild(flyNowBtn);

    // Bottom 6-Aircraft Selector Rail
    this.bottomTabs.innerHTML = '';
    for (const ac of AIRCRAFT_LIST) {
      const unlocked = this.progression.isAircraftUnlocked(ac.id);
      const selected = ac.id === this.previewId;
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = `aircraft-tab-btn ${selected ? 'active' : ''}`;
      tab.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px">
          <img src="${ac.referenceImage}" alt="${ac.name}" style="width:66px;height:40px;object-fit:cover;border:1px solid rgba(130,144,159,0.35)" />
          <div>
            <div style="font-family:var(--font-tech);font-size:0.62rem;color:var(--accent-blue)">
              ${ac.designation} • ${unlocked ? 'READY' : 'LOCKED'}
            </div>
            <div style="font-family:var(--font-display);font-size:1.02rem;letter-spacing:0.1em">${ac.name}</div>
          </div>
        </div>
      `;
      tab.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.previewId = ac.id;
        this.previewLiveryId = this.progression.data.selectedLiveries[ac.id];
        this.handlers.onPreviewAircraft(this.previewId, this.previewLiveryId);
        this.render();
      });
      this.bottomTabs.appendChild(tab);
    }
  }
}
