import { AIRCRAFT_CATALOG } from '../../config/aircraftCatalog.ts';
import type { ProgressionSystem } from '../../persistence/ProgressionSystem.ts';
import type { ScreenRoute } from '../../types/state.ts';

export class MainMenu {
  public readonly el: HTMLDivElement;
  private aircraftRoleEl: HTMLDivElement;
  private aircraftNameEl: HTMLDivElement;
  private aircraftThumbEl: HTMLImageElement;

  constructor(
    private progression: ProgressionSystem,
    private handlers: {
      onQuickPlay: () => void;
      onNavigate: (route: ScreenRoute) => void;
      onHoverSfx: () => void;
      onClickSfx: () => void;
      onExitPrompt: () => void;
    }
  ) {
    this.el = document.createElement('div');
    this.el.className = 'ui-layer main-menu-shell hidden';

    const leftRail = document.createElement('div');
    leftRail.className = 'menu-left-rail';

    const lockup = document.createElement('div');
    lockup.className = 'brand-lockup';
    lockup.innerHTML = `
      <div class="brand-title">SKY DOMINANCE</div>
      <div class="brand-tagline">RULE THE SKIES</div>
    `;

    const nav = document.createElement('nav');
    nav.className = 'menu-nav-list';
    const items: { label: string; hint: string; action: () => void }[] = [
      { label: 'Play', hint: 'QUICK FREE FLIGHT', action: () => this.handlers.onQuickPlay() },
      { label: 'Campaign', hint: '20 MISSIONS', action: () => this.handlers.onNavigate('campaign') },
      { label: 'Free Flight', hint: 'MODES & MAPS', action: () => this.handlers.onNavigate('modes') },
      { label: 'Aircraft Hangar', hint: '6 AIRFRAMES', action: () => this.handlers.onNavigate('hangar') },
      { label: 'Challenges', hint: 'BADGES & RECORDS', action: () => this.handlers.onNavigate('challenges') },
      { label: 'Settings', hint: 'GFX / AUDIO / INPUT', action: () => this.handlers.onNavigate('settings') },
      { label: 'Exit to Main Menu', hint: 'STANDBY', action: () => this.handlers.onExitPrompt() },
    ];

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-nav-item';
      btn.innerHTML = `<span>${item.label}</span><span class="nav-hint">${item.hint}</span>`;
      btn.addEventListener('mouseenter', () => this.handlers.onHoverSfx());
      btn.addEventListener('click', () => {
        this.handlers.onClickSfx();
        item.action();
      });
      nav.appendChild(btn);
    }

    leftRail.append(lockup, nav);

    const rightBadge = document.createElement('div');
    rightBadge.className = 'menu-right-badge';
    rightBadge.style.cssText = 'display:flex;align-items:flex-end;gap:14px';

    const textGroup = document.createElement('div');
    this.aircraftRoleEl = document.createElement('div');
    this.aircraftRoleEl.className = 'ac-role';
    this.aircraftNameEl = document.createElement('div');
    this.aircraftNameEl.className = 'ac-name';
    textGroup.append(this.aircraftRoleEl, this.aircraftNameEl);

    this.aircraftThumbEl = document.createElement('img');
    this.aircraftThumbEl.style.cssText =
      'width:128px;height:72px;object-fit:cover;border:1px solid rgba(67,184,255,0.55);box-shadow:0 4px 18px rgba(0,0,0,0.7)';
    rightBadge.append(textGroup, this.aircraftThumbEl);

    this.el.append(leftRail, rightBadge);
    this.refresh();
  }

  refresh(): void {
    const save = this.progression.data;
    const spec = AIRCRAFT_CATALOG[save.selectedAircraftId];
    this.aircraftRoleEl.textContent = `${spec.designation} // ${spec.role}`;
    this.aircraftNameEl.textContent = spec.name;
    this.aircraftThumbEl.src = spec.referenceImage;
    this.aircraftThumbEl.alt = spec.name;
  }

  setVisible(visible: boolean): void {
    if (visible) this.refresh();
    this.el.classList.toggle('hidden', !visible);
  }
}
