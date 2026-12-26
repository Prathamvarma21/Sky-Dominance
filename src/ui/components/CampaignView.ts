import { CAMPAIGN_MISSIONS } from '../../config/campaignMissions.ts';
import type { CampaignManager } from '../../gameplay/CampaignManager.ts';
import type { ProgressionSystem } from '../../persistence/ProgressionSystem.ts';
import type { MissionDefinition } from '../../types/mission.ts';

export class CampaignView {
  public readonly el: HTMLDivElement;
  private chapterTabsEl: HTMLDivElement;
  private gridEl: HTMLDivElement;
  private briefingBar: HTMLDivElement;
  private selectedChapter: 1 | 2 | 3 | 4 | 5 | 6 = 1;
  private selectedMission: MissionDefinition = CAMPAIGN_MISSIONS[0];

  constructor(
    private progression: ProgressionSystem,
    private campaignManager: CampaignManager,
    private handlers: {
      onOpenBriefing: (mission: MissionDefinition) => void;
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
        <div class="view-title">OPERATION BROKEN HORIZON</div>
        <div class="view-subtitle">SIX CHAPTERS • 30-MISSION STORY CAMPAIGN</div>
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

    this.chapterTabsEl = document.createElement('div');
    this.chapterTabsEl.className = 'chapter-tabs-bar';

    this.gridEl = document.createElement('div');
    this.gridEl.className = 'mission-grid';

    this.briefingBar = document.createElement('div');
    this.briefingBar.className = 'campaign-briefing-bar';

    this.el.append(header, this.chapterTabsEl, this.gridEl, this.briefingBar);
  }

  setVisible(visible: boolean): void {
    if (visible) this.render();
    this.el.classList.toggle('hidden', !visible);
  }

  private render(): void {
    const save = this.progression.data;
    const chapters = this.campaignManager.getChapterSummaries(this.progression);

    this.chapterTabsEl.innerHTML = '';
    for (const ch of chapters) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chapter-tab-btn ${ch.chapter === this.selectedChapter ? 'active' : ''}`;
      btn.innerHTML = `
        <span>CH 0${ch.chapter}</span>
        <small>${ch.completedCount}/${ch.missions.length} • ★${ch.starsEarned}</small>
      `;
      btn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.selectedChapter = ch.chapter;
        if (ch.missions[0]) {
          this.selectedMission = ch.missions[0];
        }
        this.render();
      });
      this.chapterTabsEl.appendChild(btn);
    }

    const activeList = chapters.find((c) => c.chapter === this.selectedChapter)?.missions ?? CAMPAIGN_MISSIONS.slice(0, 5);
    this.gridEl.innerHTML = '';

    for (const m of activeList) {
      const unlocked = this.campaignManager.isMissionUnlocked(m.id, this.progression);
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

      const bossPill = m.bossId ? '<span class="mission-boss-pill">BOSS</span>' : '';
      tile.innerHTML = `
        <div class="mission-tile-scrim">
          <div class="mission-num">M${String(m.missionNumber).padStart(2, '0')} // ${m.difficulty} ${bossPill}</div>
          <div class="mission-title">${m.title}</div>
          <div class="mission-meta">
            <span>${unlocked ? (record?.completed ? `BEST ${record.bestScore}` : 'READY') : 'LOCKED'}</span>
            <span class="stars-text">${starStr}</span>
          </div>
        </div>
      `;

      tile.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.selectedMission = m;
        this.render();
      });
      this.gridEl.appendChild(tile);
    }

    const sm = this.selectedMission;
    const isUnlocked = this.campaignManager.isMissionUnlocked(sm.id, this.progression);
    const unlockNote = sm.rewards.unlockAircraftId
      ? ` • UNLOCKS: ${sm.rewards.unlockAircraftId.toUpperCase()}`
      : '';
    this.briefingBar.innerHTML = `
      <div style="flex:1;min-width:260px">
        <div class="view-subtitle">MISSION ${String(sm.missionNumber).padStart(2, '0')} — ${sm.codename} (${sm.timeOfDayLabel})</div>
        <div style="font-size:0.86rem;color:var(--text-white);margin-top:2px">${sm.briefing}</div>
        <div style="font-family:var(--font-tech);font-size:0.72rem;color:var(--text-metal);margin-top:4px">
          OBJECTIVE: ${sm.objectiveSummary} • REWARDS: ${sm.rewards.creditsThreeStar} CR / +${sm.rewards.xp} XP${unlockNote}
        </div>
      </div>
    `;

    const actionWrap = document.createElement('div');
    actionWrap.style.display = 'flex';
    actionWrap.style.gap = '10px';

    const briefBtn = document.createElement('button');
    briefBtn.type = 'button';
    briefBtn.className = 'mil-btn';
    briefBtn.textContent = 'BRIEFING';
    briefBtn.disabled = !isUnlocked;
    briefBtn.addEventListener('click', () => {
      if (!isUnlocked) return;
      this.handlers.onClickSfx();
      this.handlers.onOpenBriefing(sm);
    });

    const deployBtn = document.createElement('button');
    deployBtn.type = 'button';
    deployBtn.className = 'mil-btn primary';
    deployBtn.textContent = isUnlocked ? 'DEPLOY' : 'LOCKED';
    deployBtn.disabled = !isUnlocked;
    deployBtn.addEventListener('click', () => {
      if (!isUnlocked) return;
      this.handlers.onClickSfx();
      this.handlers.onLaunchMission(sm);
    });

    actionWrap.append(briefBtn, deployBtn);
    this.briefingBar.appendChild(actionWrap);
  }
}
