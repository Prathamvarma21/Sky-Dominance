import { ACHIEVEMENTS_CATALOG } from '../../config/achievementsCatalog.ts';
import type { ChallengeManager } from '../../gameplay/ChallengeManager.ts';
import type { ProgressionSystem } from '../../persistence/ProgressionSystem.ts';
import type { MissionDefinition } from '../../types/mission.ts';

type ChallengeTab = 'challenges' | 'daily' | 'achievements';

export class ChallengesView {
  public readonly el: HTMLDivElement;
  private tab: ChallengeTab = 'challenges';
  private tabBarEl: HTMLDivElement;
  private contentEl: HTMLDivElement;

  constructor(
    private progression: ProgressionSystem,
    private challengeManager: ChallengeManager,
    private handlers: {
      onLaunchChallenge: (mission: MissionDefinition) => void;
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
        <div class="view-title">CHALLENGES, DAILY OPS & SERVICE RECORD</div>
        <div class="view-subtitle">15 TACTICAL TRIALS • DAILY ROTATING SORTIE • COMMENDATIONS</div>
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

    this.tabBarEl = document.createElement('div');
    this.tabBarEl.className = 'chapter-tabs-bar';

    this.contentEl = document.createElement('div');
    this.contentEl.className = 'challenges-scroll-body';

    this.el.append(header, this.tabBarEl, this.contentEl);
  }

  setVisible(visible: boolean): void {
    if (visible) this.render();
    this.el.classList.toggle('hidden', !visible);
  }

  private render(): void {
    const d = this.progression.data;
    const hrs = (d.stats.totalFlightTimeSec / 3600).toFixed(2);

    this.tabBarEl.innerHTML = '';
    const tabs: { id: ChallengeTab; label: string }[] = [
      { id: 'challenges', label: '15 CHALLENGES' },
      { id: 'daily', label: 'DAILY CHALLENGE' },
      { id: 'achievements', label: 'ACHIEVEMENTS & STATS' },
    ];
    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chapter-tab-btn ${this.tab === t.id ? 'active' : ''}`;
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.tab = t.id;
        this.render();
      });
      this.tabBarEl.appendChild(btn);
    }

    const bannerHtml = `
      <div class="challenges-hero-banner" style="background:url('./assets/art/key_art.jpg') center/cover no-repeat">
        <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,13,20,0.94) 0%,rgba(8,13,20,0.52) 58%,rgba(8,13,20,0.22) 100%);display:flex;justify-content:space-between;align-items:center;padding:0 22px;flex-wrap:wrap;gap:12px">
          <div>
            <div class="view-subtitle">PILOT SERVICE RECORD // ${d.callsign} • ${d.rank.toUpperCase()}</div>
            <div class="view-title" style="font-size:1.65rem">LEVEL ${d.level} • ${d.xp} XP • ${d.credits} CR</div>
          </div>
          <div style="display:flex;gap:18px;font-family:var(--font-tech);font-size:0.75rem;color:var(--text-white)">
            <div>STARS: <strong>${this.progression.getTotalStars()}/90</strong></div>
            <div>HOURS: <strong>${hrs}</strong></div>
            <div>TARGETS: <strong>${d.stats.targetsCleared}</strong></div>
            <div>LANDMARKS: <strong>${d.discoveredLocations.length}/12</strong></div>
          </div>
        </div>
      </div>
    `;

    if (this.tab === 'challenges') {
      const list = this.challengeManager.getAllChallenges();
      this.contentEl.innerHTML = `${bannerHtml}<div class="challenge-card-grid" id="chl-grid"></div>`;
      const grid = this.contentEl.querySelector('#chl-grid')!;

      for (const chl of list) {
        const unlocked = this.challengeManager.isUnlocked(chl, this.progression);
        const rec = d.challengeRecords[chl.id];
        const card = document.createElement('div');
        card.className = `challenge-card ${unlocked ? '' : 'locked'}`;
        card.innerHTML = `
          <div class="challenge-card-top" style="background-image:url('${chl.missionTemplate.thumbnailPath}')">
            <div class="challenge-card-scrim">
              <span>#${String(chl.number).padStart(2, '0')} // ${chl.category}</span>
              <span>${chl.missionTemplate.difficulty}</span>
            </div>
          </div>
          <div class="challenge-card-body">
            <div class="challenge-title">${chl.title}</div>
            <div class="challenge-desc">${chl.description}</div>
            <div class="challenge-meta-row">
              <span>${rec ? `BEST ${rec.bestScore} (${rec.bestTimeSec.toFixed(1)}s)` : 'NO RECORD'}</span>
              <span style="color:var(--accent-gold)">+${chl.missionTemplate.rewards.creditsThreeStar} CR</span>
            </div>
          </div>
        `;
        const footer = document.createElement('div');
        footer.className = 'challenge-card-footer';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `mil-btn ${unlocked ? 'primary' : ''}`;
        btn.style.width = '100%';
        if (unlocked) {
          btn.textContent = 'DEPLOY TRIAL';
          btn.addEventListener('click', () => {
            this.handlers.onClickSfx();
            this.handlers.onLaunchChallenge(this.challengeManager.toMissionDefinition(chl));
          });
        } else {
          const canBuy = d.credits >= chl.unlockCostCredits;
          btn.textContent = `UNLOCK (${chl.unlockCostCredits} CR)`;
          btn.disabled = !canBuy;
          btn.addEventListener('click', () => {
            this.handlers.onClickSfx();
            if (this.progression.unlockChallenge(chl.id, chl.unlockCostCredits)) {
              this.render();
            }
          });
        }
        footer.appendChild(btn);
        card.appendChild(footer);
        grid.appendChild(card);
      }
      return;
    }

    if (this.tab === 'daily') {
      const daily = this.challengeManager.getDailyChallenge();
      const doneToday = d.dailyChallengeCompletedDates.includes(daily.dateKey);
      this.contentEl.innerHTML = `
        ${bannerHtml}
        <div class="briefing-hero" style="background-image:url('${daily.challenge.missionTemplate.thumbnailPath}');min-height:210px">
          <div class="briefing-hero-scrim">
            <div class="briefing-chapter">DAILY ROTATING CHALLENGE // SEED ${daily.dateKey}</div>
            <h2 class="briefing-mission-title">${daily.missionDefinition.title}</h2>
            <p class="briefing-story">${daily.challenge.description}</p>
            <div class="briefing-meta-row">
              <span>OBJECTIVE: ${daily.missionDefinition.objectiveSummary}</span>
              <span>BONUS: +50% CREDITS + ${daily.bonusCredits} CR DAILY GRANT</span>
              <span>STATUS: ${doneToday ? 'COMPLETED TODAY' : 'AVAILABLE'}</span>
            </div>
            <div style="margin-top:12px">
              <button type="button" id="daily-deploy-btn" class="mil-btn primary">DEPLOY DAILY SORTIE</button>
            </div>
          </div>
        </div>
      `;
      this.contentEl.querySelector('#daily-deploy-btn')?.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.handlers.onLaunchChallenge(daily.missionDefinition);
      });
      return;
    }

    // Achievements & Stats
    this.contentEl.innerHTML = `
      ${bannerHtml}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px">
        <div class="hangar-specs-col" style="width:auto">
          <div class="view-subtitle">DISTANCE FLOWN</div>
          <div class="view-title">${d.stats.totalDistanceKm.toFixed(1)} KM</div>
        </div>
        <div class="hangar-specs-col" style="width:auto">
          <div class="view-subtitle">PEAK AIRSPEED</div>
          <div class="view-title">${d.stats.maxSpeedKts} KTS</div>
        </div>
        <div class="hangar-specs-col" style="width:auto">
          <div class="view-subtitle">SAFE LANDINGS</div>
          <div class="view-title">${d.stats.safeLandings}</div>
        </div>
        <div class="hangar-specs-col" style="width:auto">
          <div class="view-subtitle">BOSSES DEFEATED</div>
          <div class="view-title">${d.stats.bossesDefeated}</div>
        </div>
      </div>
      <div class="view-subtitle" style="margin-top:6px">TACTICAL ACHIEVEMENTS (${d.unlockedAchievements.length}/${ACHIEVEMENTS_CATALOG.length})</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px">
        ${ACHIEVEMENTS_CATALOG.map((ach) => {
          const unlocked = d.unlockedAchievements.includes(ach.id);
          return `
            <div class="hangar-specs-col" style="width:auto;opacity:${unlocked ? '1' : '0.48'};border-left-color:${unlocked ? 'var(--accent-blue)' : 'var(--border-metal)'}">
              <div style="display:flex;justify-content:space-between;font-family:var(--font-tech);font-size:0.7rem">
                <span style="color:var(--accent-blue)">[${ach.iconCode}] ${unlocked ? 'UNLOCKED' : 'LOCKED'}</span>
                <span>+${ach.creditReward} CR • +${ach.xpReward} XP</span>
              </div>
              <div style="font-family:var(--font-display);font-size:1.12rem;letter-spacing:0.1em">${ach.title}</div>
              <div style="font-size:0.76rem;color:var(--text-metal)">${ach.description}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }
}
