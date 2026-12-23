import { CAMPAIGN_MISSIONS } from '../../config/campaignMissions.ts';
import type { ProgressionSystem } from '../../persistence/ProgressionSystem.ts';
import type { MissionDefinition } from '../../types/mission.ts';

export class CampaignView {
  public readonly el: HTMLDivElement;
  private gridEl: HTMLDivElement;
  private briefingBar: HTMLDivElement;
  private selectedMission: MissionDefinition = CAMPAIGN_MISSIONS[0];

  constructor(
    private progression: ProgressionSystem,
    private handlers: {
      onLaunchMission: (mission: MissionDefinition) => void;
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
        <div class="view-title">20-MISSION CAMPAIGN</div>
        <div class="view-subtitle">SEQUENTIAL TACTICAL DEPLOYMENT ACROSS SIX THEATERS</div>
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

    this.gridEl = document.createElement('div');
    this.gridEl.className = 'mission-grid';

    this.briefingBar = document.createElement('div');
    this.briefingBar.className = 'campaign-briefing-bar';

    this.el.append(header, this.gridEl, this.briefingBar);
  }

  setVisible(visible: boolean): void {
    if (visible) this.render();
    this.el.classList.toggle('hidden', !visible);
  }

  private render(): void {
    const save = this.progression.data;
    this.gridEl.innerHTML = '';

    for (const m of CAMPAIGN_MISSIONS) {
      const unlocked = save.unlockedMissions.includes(m.id);
      const record = save.missionRecords[m.id];
      const stars = record?.stars ?? 0;
      const starStr = '★'.repeat(stars) + '☆'.repeat(3 - stars);

      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = `mission-tile ${unlocked ? '' : 'locked'}`;
      tile.style.backgroundImage = `url('${m.thumbnailPath}')`;
      if (m.id === this.selectedMission.id) {
        tile.style.borderColor = 'var(--accent-blue)';
      }

      tile.innerHTML = `
        <div class="mission-tile-scrim">
          <div class="mission-num">MISSION ${String(m.missionNumber).padStart(2, '0')} // ${m.difficulty}</div>
          <div class="mission-title">${m.title}</div>
          <div class="mission-meta">
            <span>${unlocked ? (record?.completed ? `BEST ${record.bestScore}` : 'READY') : 'LOCKED'}</span>
            <span class="stars-text">${starStr}</span>
          </div>
        </div>
      `;

      tile.addEventListener('click', () => {
        if (!unlocked) return;
        this.handlers.onClickSfx();
        this.selectedMission = m;
        this.render();
      });
      this.gridEl.appendChild(tile);
    }

    const sm = this.selectedMission;
    const isUnlocked = save.unlockedMissions.includes(sm.id);
    this.briefingBar.innerHTML = `
      <div style="flex:1;min-width:260px">
        <div class="view-subtitle">MISSION ${String(sm.missionNumber).padStart(2, '0')} — ${sm.codename}</div>
        <div style="font-size:0.86rem;color:var(--text-white);margin-top:2px">${sm.briefing}</div>
        <div style="font-family:var(--font-tech);font-size:0.72rem;color:var(--text-metal);margin-top:4px">
          OBJECTIVE: ${sm.objectiveSummary} • REWARD: +${sm.rewards.xp} XP
        </div>
      </div>
    `;
    const launchBtn = document.createElement('button');
    launchBtn.type = 'button';
    launchBtn.className = 'mil-btn mil-btn-primary';
    launchBtn.textContent = isUnlocked ? 'DEPLOY SORTIE' : 'LOCKED';
    launchBtn.disabled = !isUnlocked;
    launchBtn.addEventListener('click', () => {
      this.handlers.onClickSfx();
      this.handlers.onLaunchMission(sm);
    });
    this.briefingBar.appendChild(launchBtn);
  }
}
