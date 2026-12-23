import { ACHIEVEMENTS_CATALOG } from '../../config/achievementsCatalog.ts';
import type { ProgressionSystem } from '../../persistence/ProgressionSystem.ts';

export class ChallengesView {
  public readonly el: HTMLDivElement;
  private contentEl: HTMLDivElement;

  constructor(
    private progression: ProgressionSystem,
    private handlers: { onBack: () => void; onClickSfx: () => void }
  ) {
    this.el = document.createElement('div');
    this.el.className = 'overlay-panel-view hidden';

    const header = document.createElement('div');
    header.className = 'view-header-bar';
    header.innerHTML = `
      <div>
        <div class="view-title">CHALLENGES & ACHIEVEMENTS</div>
        <div class="view-subtitle">SERVICE RECORD, FLIGHT TELEMETRY & COMMENDATIONS</div>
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

    this.contentEl = document.createElement('div');
    this.contentEl.className = 'challenges-scroll-body';

    this.el.append(header, this.contentEl);
  }

  setVisible(visible: boolean): void {
    if (visible) this.render();
    this.el.classList.toggle('hidden', !visible);
  }

  private render(): void {
    const d = this.progression.data;
    const hrs = (d.stats.totalFlightTimeSec / 3600).toFixed(2);
    this.contentEl.innerHTML = `
      <div class="challenges-hero-banner" style="background:url('./assets/art/key_art.jpg') center/cover no-repeat">
        <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,13,20,0.92) 0%,rgba(8,13,20,0.45) 55%,rgba(8,13,20,0.18) 100%);display:flex;flex-direction:column;justify-content:center;padding:0 22px">
          <div class="view-subtitle">PILOT COMBAT DOSSIER // ${d.callsign}</div>
          <div class="view-title" style="font-size:1.7rem">LEVEL ${d.level} • ${d.xp} XP</div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px">
        <div class="hangar-specs-col" style="width:auto">
          <div class="view-subtitle">TOTAL FLIGHT TIME</div>
          <div class="view-title">${hrs} HRS</div>
        </div>
        <div class="hangar-specs-col" style="width:auto">
          <div class="view-subtitle">DISTANCE FLOWN</div>
          <div class="view-title">${d.stats.totalDistanceKm.toFixed(1)} KM</div>
        </div>
        <div class="hangar-specs-col" style="width:auto">
          <div class="view-subtitle">PEAK AIRSPEED</div>
          <div class="view-title">${d.stats.maxSpeedKts} KTS</div>
        </div>
        <div class="hangar-specs-col" style="width:auto">
          <div class="view-subtitle">CAMPAIGN STARS</div>
          <div class="view-title">${this.progression.getTotalStars()} / 60</div>
        </div>
      </div>
      <div class="view-subtitle" style="margin-top:6px">TACTICAL ACHIEVEMENTS</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px">
        ${ACHIEVEMENTS_CATALOG.map((ach) => {
          const unlocked = d.unlockedAchievements.includes(ach.id);
          return `
            <div class="hangar-specs-col" style="width:auto;opacity:${unlocked ? '1' : '0.48'};border-left-color:${unlocked ? 'var(--accent-blue)' : 'var(--border-metal)'}">
              <div style="display:flex;justify-content:space-between;font-family:var(--font-tech);font-size:0.7rem">
                <span style="color:var(--accent-blue)">[${ach.iconCode}] ${unlocked ? 'UNLOCKED' : 'LOCKED'}</span>
                <span>+${ach.xpReward} XP</span>
              </div>
              <div style="font-family:var(--font-display);font-size:1.15rem;letter-spacing:0.1em">${ach.title}</div>
              <div style="font-size:0.76rem;color:var(--text-metal)">${ach.description}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }
}
