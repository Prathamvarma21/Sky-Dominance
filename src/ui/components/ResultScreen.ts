import type { MissionResultSummary } from '../../persistence/ProgressionSystem.ts';
import type { MissionDefinition, MissionRuntimeStatus } from '../../types/mission.ts';

export class ResultScreen {
  public readonly el: HTMLDivElement;
  private contentEl: HTMLDivElement;

  constructor(
    private handlers: {
      onNextMission: (nextId: string) => void;
      onReplay: () => void;
      onExitToMenu: () => void;
      onClickSfx: () => void;
    }
  ) {
    this.el = document.createElement('div');
    this.el.className = 'modal-backdrop hidden';

    const frame = document.createElement('div');
    frame.className = 'modal-frame';
    frame.style.width = 'min(540px, 92vw)';
    this.contentEl = document.createElement('div');
    this.contentEl.style.cssText = 'display:flex;flex-direction:column;gap:14px';
    frame.appendChild(this.contentEl);
    this.el.appendChild(frame);
  }

  showResult(
    mission: MissionDefinition | null,
    status: MissionRuntimeStatus,
    rewards: MissionResultSummary
  ): void {
    const title = status.victory ? 'MISSION COMPLETED' : 'MISSION FAILED';
    const starsStr = '★'.repeat(rewards.starsEarned) + '☆'.repeat(3 - rewards.starsEarned);
    const secs = Math.round(status.elapsedSec);
    const timeStr = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;

    const extras: string[] = [];
    if (rewards.firstClearBonusCredits > 0) extras.push(`+${rewards.firstClearBonusCredits} CR FIRST CLEAR`);
    if (rewards.bossBonusCredits > 0) extras.push(`+${rewards.bossBonusCredits} CR BOSS BOUNTY`);
    if (rewards.unlockedAircraftId) extras.push(`AIRCRAFT UNLOCKED: ${rewards.unlockedAircraftId.toUpperCase()}`);
    if (rewards.newlyUnlockedAchievements.length > 0) {
      extras.push(`COMMENDATIONS: ${rewards.newlyUnlockedAchievements.join(', ')}`);
    }

    this.contentEl.innerHTML = `
      <div class="brand-lockup" style="border-left-color:${status.victory ? 'var(--accent-blue)' : 'var(--accent-red)'}">
        <div class="view-subtitle">${mission ? mission.codename : 'SORTIE DEBRIEF'}</div>
        <div class="view-title">${title}</div>
      </div>
      ${status.failureReason ? `<div style="font-family:var(--font-tech);color:#fca5a5;font-size:0.82rem">REASON: ${status.failureReason}</div>` : ''}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-family:var(--font-tech);font-size:0.82rem">
        <div>SCORE <strong style="color:var(--text-white);display:block;font-size:1.25rem">${status.score}</strong></div>
        <div>TIME <strong style="color:var(--text-white);display:block;font-size:1.25rem">${timeStr}</strong></div>
        <div>RATING <strong class="stars-text" style="display:block;font-size:1.4rem">${starsStr}</strong></div>
        <div>CREDITS & XP <strong style="color:var(--accent-gold);display:block;font-size:1.18rem">+${rewards.creditsEarned} CR • +${rewards.xpEarned} XP</strong></div>
      </div>
      ${
        extras.length > 0
          ? `<div style="font-family:var(--font-tech);font-size:0.74rem;color:var(--accent-amber);border-top:1px solid var(--border-metal);padding-top:8px">${extras.join(' • ')}</div>`
          : ''
      }
      <div id="result-actions" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px"></div>
    `;

    const actions = this.contentEl.querySelector('#result-actions')!;
    if (status.victory && mission?.nextMissionId) {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'mil-btn mil-btn-primary';
      nextBtn.textContent = 'NEXT MISSION';
      nextBtn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.setVisible(false);
        this.handlers.onNextMission(mission.nextMissionId!);
      });
      actions.appendChild(nextBtn);
    }

    if (!mission?.noRestart || !status.victory) {
      const replayBtn = document.createElement('button');
      replayBtn.type = 'button';
      replayBtn.className = 'mil-btn';
      replayBtn.textContent = 'REPLAY';
      replayBtn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        this.setVisible(false);
        this.handlers.onReplay();
      });
      actions.appendChild(replayBtn);
    }

    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'mil-btn';
    menuBtn.textContent = 'MAIN MENU';
    menuBtn.addEventListener('click', () => {
      this.handlers.onClickSfx();
      this.setVisible(false);
      this.handlers.onExitToMenu();
    });

    actions.append(menuBtn);
    this.setVisible(true);
  }

  setVisible(visible: boolean): void {
    this.el.classList.toggle('hidden', !visible);
  }
}
