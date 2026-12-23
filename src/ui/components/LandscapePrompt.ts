import { isLandscapeViewport, isMobileHandset, tryEnterMobileLandscape } from '../../core/mobileViewport.ts';

/**
 * Non-blocking mobile portrait prompt inviting handset players to rotate or lock horizontal fullscreen.
 */
export class LandscapePrompt {
  public readonly el: HTMLDivElement;
  private dismissed = false;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'landscape-guard hidden';
    this.el.innerHTML = `
      <div class="landscape-guard-card">
        <div class="landscape-device-icon" aria-hidden="true">
          <div class="landscape-phone-outline"></div>
        </div>
        <div class="view-subtitle">HORIZONTAL FLIGHT MODE</div>
        <div class="view-title" style="font-size:1.35rem">ROTATE DEVICE HORIZONTALLY</div>
        <p style="font-size:0.8rem;color:var(--text-metal);line-height:1.45;max-width:340px">
          SKY DOMINANCE is calibrated for wide horizontal cockpits and dual-thumb flight controls.
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:4px">
          <button type="button" id="lg-lock-btn" class="mil-btn mil-btn-primary">SWITCH TO HORIZONTAL</button>
          <button type="button" id="lg-dismiss-btn" class="mil-btn">CONTINUE ANYWAY</button>
        </div>
      </div>
    `;

    this.el.querySelector('#lg-lock-btn')!.addEventListener('click', () => {
      void tryEnterMobileLandscape().then(() => this.refresh());
    });
    this.el.querySelector('#lg-dismiss-btn')!.addEventListener('click', () => {
      this.dismissed = true;
      this.el.classList.add('hidden');
    });

    this.refresh();
  }

  refresh(): void {
    const shouldShow = !this.dismissed && isMobileHandset() && !isLandscapeViewport();
    this.el.classList.toggle('hidden', !shouldShow);
    if (isLandscapeViewport()) {
      // Re-arm cleanly if user rotated horizontal then later back to portrait
      this.dismissed = false;
    }
  }
}
