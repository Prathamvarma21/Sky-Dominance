import { AIRCRAFT_CATALOG, AIRCRAFT_LIST } from '../../config/aircraftCatalog.ts';
import type { ProgressionSystem } from '../../persistence/ProgressionSystem.ts';
import type { AircraftId } from '../../types/aircraft.ts';
import type { MissionDefinition } from '../../types/mission.ts';

export class BriefingView {
  public readonly el: HTMLDivElement;
  private contentEl: HTMLDivElement;
  private currentMission: MissionDefinition | null = null;

  constructor(
    private progression: ProgressionSystem,
    private handlers: {
      onLaunchMission: (mission: MissionDefinition) => void;
      onOpenHangar: () => void;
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
        <div class="view-title">TACTICAL SORTIE BRIEFING</div>
        <div class="view-subtitle">OPERATION BROKEN HORIZON // PRE-FLIGHT DISPATCH</div>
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
    this.contentEl.className = 'briefing-layout';

    this.el.append(header, this.contentEl);
  }

  setMission(mission: MissionDefinition): void {
    this.currentMission = mission;
    this.render();
  }

  setVisible(visible: boolean): void {
    if (visible && this.currentMission) {
      this.render();
    }
    this.el.classList.toggle('hidden', !visible);
  }

  private render(): void {
    const m = this.currentMission;
    if (!m) return;
    const save = this.progression.data;
    const recAircraft = AIRCRAFT_CATALOG[m.recommendedAircraft];
    const activeAc = AIRCRAFT_CATALOG[save.selectedAircraftId];
    const bossTag = m.bossId
      ? `<span class="briefing-badge boss">BOSS ENCOUNTER // +${m.rewards.bossBonusCredits ?? 500} CR</span>`
      : '';
    const flagTags = [
      m.limitedHud ? `<span class="briefing-badge warn">LIMITED HUD</span>` : '',
      m.noRestart ? `<span class="briefing-badge warn">NO RESTART</span>` : '',
      m.startHealthPct && m.startHealthPct < 100
        ? `<span class="briefing-badge warn">DAMAGED AIRFRAME (${m.startHealthPct}%)</span>`
        : '',
    ]
      .filter(Boolean)
      .join(' ');

    const objHtml = m.objectives
      .map(
        (o, idx) => `
      <div class="briefing-obj-item">
        <span class="briefing-obj-idx">${String(idx + 1).padStart(2, '0')}</span>
        <span>${o.label}</span>
        ${o.parallel ? '<span class="briefing-obj-tag">PARALLEL</span>' : ''}
      </div>`
      )
      .join('');

    const dialogueHtml = m.briefingDialogue
      .map(
        (d) => `
      <div class="briefing-radio-line">
        <strong style="color:var(--accent-blue)">[${d.speaker}]</strong> "${d.text}"
      </div>`
      )
      .join('');

    const unlockedOptions = AIRCRAFT_LIST.map((ac) => {
      const owned = this.progression.isAircraftUnlocked(ac.id);
      const selected = ac.id === save.selectedAircraftId;
      const reqLabel = ac.unlockMissionNumber > 0 ? `Mission ${ac.unlockMissionNumber} / ${ac.unlockCostCredits} CR` : 'Starter';
      return `<option value="${ac.id}" ${!owned ? 'disabled' : ''} ${selected ? 'selected' : ''}>
        ${ac.name} (${ac.role})${owned ? '' : ` [LOCKED — ${reqLabel}]`}
      </option>`;
    }).join('');

    this.contentEl.innerHTML = `
      <div class="briefing-hero" style="background-image:url('${m.thumbnailPath}')">
        <div class="briefing-hero-scrim">
          <div class="briefing-chapter">${m.chapterTitle} • ${m.codename}</div>
          <h2 class="briefing-mission-title">MISSION ${String(m.missionNumber).padStart(2, '0')} // ${m.title}</h2>
          <div class="briefing-meta-row">
            <span>THEATER: ${m.environmentId.replace('_', ' ').toUpperCase()}</span>
            <span>CONDITIONS: ${m.weatherId.toUpperCase()} (${m.timeOfDayLabel})</span>
            <span>DIFFICULTY: ${m.difficulty}</span>
          </div>
          <div class="briefing-badges-row">${bossTag} ${flagTags}</div>
        </div>
      </div>

      <div class="briefing-body-grid">
        <div class="briefing-card">
          <div class="briefing-sec-title">SITUATION BRIEFING</div>
          <p class="briefing-story">${m.briefing}</p>

          <div class="briefing-sec-title" style="margin-top:14px">MISSION OBJECTIVES</div>
          <div class="briefing-obj-list">${objHtml}</div>

          <div class="briefing-sec-title" style="margin-top:14px">FAILURE CONDITIONS</div>
          <div style="font-size:0.78rem;color:var(--text-metal)">${m.failureConditions}</div>
        </div>

        <div class="briefing-card">
          <div class="briefing-sec-title">RADIO DISPATCH</div>
          <div class="briefing-radio-box">${dialogueHtml || '<span>Standby on tactical frequency.</span>'}</div>

          <div class="briefing-sec-title" style="margin-top:14px">REWARDS & CLEARANCE</div>
          <div class="briefing-rewards-row">
            <div><span>1★ / 2★ / 3★</span><strong>${m.rewards.creditsOneStar} / ${m.rewards.creditsTwoStar} / ${m.rewards.creditsThreeStar} CR</strong></div>
            <div><span>FIRST CLEAR</span><strong>+${m.rewards.firstClearBonusCredits} CR</strong></div>
            <div><span>XP GRANT</span><strong>+${m.rewards.xp} XP</strong></div>
            ${
              m.rewards.unlockAircraftId
                ? `<div><span>UNLOCK</span><strong style="color:var(--accent-gold)">${m.rewards.unlockAircraftId.toUpperCase()}</strong></div>`
                : ''
            }
          </div>

          <div class="briefing-sec-title" style="margin-top:14px">SORTIE AIRFRAME (REC: ${recAircraft.name})</div>
          <select id="briefing-ac-select" class="mil-select" style="width:100%;margin-top:6px">
            ${unlockedOptions}
          </select>

          <div class="briefing-actions">
            <button type="button" id="briefing-hangar-btn" class="mil-btn">CUSTOMIZE IN HANGAR</button>
            <button type="button" id="briefing-launch-btn" class="mil-btn primary">DEPLOY: ${activeAc.designation}</button>
          </div>
        </div>
      </div>
    `;

    const sel = this.contentEl.querySelector<HTMLSelectElement>('#briefing-ac-select');
    const launchBtn = this.contentEl.querySelector<HTMLButtonElement>('#briefing-launch-btn');
    const hangarBtn = this.contentEl.querySelector<HTMLButtonElement>('#briefing-hangar-btn');

    sel?.addEventListener('change', () => {
      const chosen = sel.value as AircraftId;
      if (this.progression.selectAircraft(chosen)) {
        const chosenSpec = AIRCRAFT_CATALOG[chosen];
        if (launchBtn) launchBtn.textContent = `DEPLOY: ${chosenSpec.designation}`;
      }
    });

    hangarBtn?.addEventListener('click', () => {
      this.handlers.onClickSfx();
      this.handlers.onOpenHangar();
    });

    launchBtn?.addEventListener('click', () => {
      this.handlers.onClickSfx();
      this.handlers.onLaunchMission(m);
    });
  }
}
