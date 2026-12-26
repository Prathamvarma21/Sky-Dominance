import { AIRCRAFT_CATALOG, AIRCRAFT_LIST } from '../../config/aircraftCatalog.ts';
import {
  UNLOCKABLE_BADGES,
  UNLOCKABLE_PHOTO_FILTERS,
  UNLOCKABLE_TRAILS,
} from '../../config/cosmeticsCatalog.ts';
import type { ProgressionSystem } from '../../persistence/ProgressionSystem.ts';
import type { AircraftId } from '../../types/aircraft.ts';

type HangarTab = 'specs' | 'liveries' | 'cosmetics';

export class HangarView {
  public readonly el: HTMLDivElement;
  private previewId: AircraftId = 'tejas';
  private previewLiveryId = 'tejas_ghost';
  private activeTab: HangarTab = 'specs';

  private headerMetaEl: HTMLDivElement;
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

    const leftHead = document.createElement('div');
    leftHead.innerHTML = `
      <div class="view-title">AIRCRAFT HANGAR</div>
      <div class="view-subtitle">DRAG TO ORBIT • SCROLL TO ZOOM • 6 AIRFRAMES • 10 LIVERIES EACH</div>
    `;

    const rightHead = document.createElement('div');
    rightHead.style.cssText = 'display:flex;align-items:center;gap:12px';

    this.headerMetaEl = document.createElement('div');
    this.headerMetaEl.className = 'hangar-wallet-pill';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'mil-btn';
    backBtn.textContent = 'BACK';
    backBtn.addEventListener('click', () => {
      this.handlers.onClickSfx();
      this.handlers.onBack();
    });
    rightHead.append(this.headerMetaEl, backBtn);
    header.append(leftHead, rightHead);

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
    const d = this.progression.data;
    const spec = AIRCRAFT_CATALOG[this.previewId];
    const acUnlocked = this.progression.isAircraftUnlocked(this.previewId);
    const isEquipped = d.selectedAircraftId === this.previewId;
    const activeLivery = spec.liveries.find((l) => l.id === this.previewLiveryId) ?? spec.liveries[0];

    this.headerMetaEl.textContent = `${d.rank.toUpperCase()} • ${d.credits} CR • ${d.xp} XP`;

    this.specsCol.innerHTML = `
      <div style="display:flex;gap:10px;align-items:center">
        <img src="${spec.referenceImage}" alt="${spec.name}" style="width:86px;height:52px;object-fit:cover;border:1px solid var(--border-metal);flex-shrink:0" />
        <div>
          <div class="view-subtitle">${spec.designation} • ${spec.countryTag}</div>
          <div class="view-title" style="font-size:1.35rem">${spec.name}</div>
        </div>
      </div>

      <div class="hangar-subtabs">
        <button type="button" data-tab="specs" class="hangar-tab-chip ${this.activeTab === 'specs' ? 'active' : ''}">SPECS</button>
        <button type="button" data-tab="liveries" class="hangar-tab-chip ${this.activeTab === 'liveries' ? 'active' : ''}">10 LIVERIES</button>
        <button type="button" data-tab="cosmetics" class="hangar-tab-chip ${this.activeTab === 'cosmetics' ? 'active' : ''}">TRAILS & GEAR</button>
      </div>

      <div id="hangar-tab-body" class="hangar-tab-body"></div>
      <div id="hangar-action-row" style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap"></div>
    `;

    this.specsCol.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.activeTab = btn.dataset.tab as HangarTab;
        this.render();
      });
    });

    const tabBody = this.specsCol.querySelector('#hangar-tab-body')!;

    if (this.activeTab === 'specs') {
      tabBody.innerHTML = `
        <p style="font-size:0.76rem;color:var(--text-metal);line-height:1.4;margin-bottom:8px">${spec.description}</p>
        <div class="stat-grid-compact">
          ${this.statRow('TOP SPEED', spec.ratings.speed)}
          ${this.statRow('HANDLING', spec.ratings.handling)}
          ${this.statRow('ACCEL', spec.ratings.acceleration)}
          ${this.statRow('STABILITY', spec.ratings.stability)}
          ${this.statRow('ENERGY', spec.ratings.energyCapacity)}
          ${this.statRow('DURABILITY', spec.ratings.durability)}
        </div>
        <div style="font-family:var(--font-tech);font-size:0.68rem;color:var(--accent-blue);margin-top:6px">
          UNLOCK: ${spec.unlockMissionNumber > 0 ? `Mission ${spec.unlockMissionNumber} or ${spec.unlockCostCredits} CR` : 'Starter Airframe'}
        </div>
        <label style="display:flex;justify-content:space-between;align-items:center;font-family:var(--font-tech);font-size:0.68rem;color:var(--text-metal);margin-top:8px;border-top:1px solid var(--border-metal);padding-top:6px;cursor:pointer">
          <span>DEV TESTING MODE (UNLOCK ALL)</span>
          <input id="hangar-dev-unlock" type="checkbox" ${d.developerAllUnlocked ? 'checked' : ''} />
        </label>
      `;
      tabBody.querySelector('#hangar-dev-unlock')?.addEventListener('change', (e) => {
        this.handlers.onClickSfx();
        this.progression.setDeveloperAllUnlocked((e.target as HTMLInputElement).checked);
        this.render();
      });
    } else if (this.activeTab === 'liveries') {
      tabBody.innerHTML = `
        <div class="view-subtitle" style="margin-bottom:6px">ACTIVE: ${activeLivery.name}</div>
        <div class="livery-swatch-list" id="livery-swatch-list"></div>
      `;
      const list = tabBody.querySelector('#livery-swatch-list')!;
      for (const liv of spec.liveries) {
        const owned = this.progression.isLiveryUnlocked(liv.id);
        const active = liv.id === this.previewLiveryId;
        const row = document.createElement('button');
        row.type = 'button';
        row.className = `livery-swatch-btn ${active ? 'active' : ''}`;
        row.innerHTML = `
          <span class="swatch-dot" style="background:${liv.primaryColor};box-shadow:0 0 0 1px ${liv.accentColor}"></span>
          <span style="flex:1;text-align:left">${liv.name}</span>
          <span style="font-size:0.66rem;color:${owned ? '#4ade80' : '#f59e0b'}">${
          owned ? (active ? 'APPLIED' : 'OWNED') : `${liv.unlockCostCredits} CR`
        }</span>
        `;
        row.addEventListener('click', () => {
          this.handlers.onClickSfx();
          if (owned) {
            this.previewLiveryId = liv.id;
            this.progression.selectAircraft(this.previewId, liv.id);
            this.handlers.onApplyLivery?.(this.previewId, liv.id);
            this.render();
          } else if (this.progression.unlockLiveryWithCredits(liv.id, liv.unlockCostCredits)) {
            this.previewLiveryId = liv.id;
            this.progression.selectAircraft(this.previewId, liv.id);
            this.handlers.onApplyLivery?.(this.previewId, liv.id);
            this.render();
          }
        });
        list.appendChild(row);
      }
    } else {
      // Cosmetics & Showcase Toggles
      tabBody.innerHTML = `
        <div class="view-subtitle" style="margin-bottom:4px">WINGTIP TRAILS</div>
        <div class="livery-swatch-list" id="trail-list"></div>
        <div class="view-subtitle" style="margin:8px 0 4px">PILOT BADGES & PHOTO FILTERS</div>
        <div class="livery-swatch-list" id="badge-list"></div>
      `;
      const trailList = tabBody.querySelector('#trail-list')!;
      for (const tr of UNLOCKABLE_TRAILS) {
        const owned = d.developerAllUnlocked || d.unlockedTrails.includes(tr.id);
        const equipped = d.equippedTrailId === tr.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `livery-swatch-btn ${equipped ? 'active' : ''}`;
        btn.innerHTML = `
          <span class="swatch-dot" style="background:${tr.value}"></span>
          <span style="flex:1;text-align:left">${tr.name}</span>
          <span style="font-size:0.66rem">${owned ? (equipped ? 'EQUIPPED' : 'SELECT') : `${tr.costCredits} CR`}</span>
        `;
        btn.addEventListener('click', () => {
          this.handlers.onClickSfx();
          if (owned) {
            this.progression.equipTrail(tr.id);
            this.render();
          } else if (this.progression.unlockTrail(tr.id, tr.costCredits)) {
            this.render();
          }
        });
        trailList.appendChild(btn);
      }

      const badgeList = tabBody.querySelector('#badge-list')!;
      for (const pf of UNLOCKABLE_PHOTO_FILTERS.filter((f) => f.costCredits > 0)) {
        const owned = d.developerAllUnlocked || d.unlockedPhotoFilters.includes(pf.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'livery-swatch-btn';
        btn.innerHTML = `
          <span style="flex:1;text-align:left">FILTER: ${pf.name}</span>
          <span style="font-size:0.66rem;color:${owned ? '#4ade80' : '#f59e0b'}">${owned ? 'OWNED' : `${pf.costCredits} CR`}</span>
        `;
        btn.addEventListener('click', () => {
          this.handlers.onClickSfx();
          if (!owned && this.progression.unlockPhotoFilter(pf.id, pf.costCredits)) {
            this.render();
          }
        });
        badgeList.appendChild(btn);
      }
      for (const bg of UNLOCKABLE_BADGES) {
        const owned = d.developerAllUnlocked || d.unlockedBadges.includes(bg.id);
        const equipped = d.equippedBadgeId === bg.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `livery-swatch-btn ${equipped ? 'active' : ''}`;
        btn.innerHTML = `
          <span style="flex:1;text-align:left">BADGE [${bg.value}] ${bg.name}</span>
          <span style="font-size:0.66rem">${owned ? (equipped ? 'EQUIPPED' : 'EQUIP') : `${bg.costCredits} CR`}</span>
        `;
        btn.addEventListener('click', () => {
          this.handlers.onClickSfx();
          if (owned) {
            this.progression.equipBadge(bg.id);
            this.render();
          } else if (this.progression.unlockBadge(bg.id, bg.costCredits)) {
            this.render();
          }
        });
        badgeList.appendChild(btn);
      }
    }

    const actionRow = this.specsCol.querySelector('#hangar-action-row')!;
    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'mil-btn primary';
    mainBtn.style.flex = '1';

    if (acUnlocked) {
      mainBtn.textContent = isEquipped ? 'ACTIVE IN FLIGHT LINE' : 'SELECT AIRCRAFT';
      mainBtn.disabled = isEquipped && d.selectedLiveries[this.previewId] === this.previewLiveryId;
      mainBtn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.progression.selectAircraft(this.previewId, this.previewLiveryId);
        this.render();
      });
    } else {
      const canBuyCredits = d.credits >= spec.unlockCostCredits;
      mainBtn.textContent = canBuyCredits
        ? `BUY EARLY (${spec.unlockCostCredits} CR)`
        : `LOCKED (M${String(spec.unlockMissionNumber).padStart(2, '0')} / ${spec.unlockCostCredits} CR)`;
      mainBtn.disabled = !canBuyCredits;
      mainBtn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        if (this.progression.unlockAircraftWithCredits(this.previewId)) {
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

  private statRow(label: string, val: number): string {
    return `
      <div class="stat-bar-row">
        <div class="stat-bar-labels"><span>${label}</span><span>${val}</span></div>
        <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.min(100, val)}%"></div></div>
      </div>
    `;
  }
}
