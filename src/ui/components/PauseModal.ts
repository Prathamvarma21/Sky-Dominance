export class PauseModal {
  public readonly el: HTMLDivElement;
  private restartBtn: HTMLButtonElement;

  constructor(handlers: {
    onResume: () => void;
    onRestart: () => void;
    onSettings: () => void;
    onExitMission: () => void;
    onClickSfx: () => void;
  }) {
    this.el = document.createElement('div');
    this.el.className = 'modal-backdrop hidden';

    const frame = document.createElement('div');
    frame.className = 'modal-frame';
    frame.style.width = 'min(420px, 90vw)';

    frame.innerHTML = `
      <div class="brand-lockup">
        <div class="view-title">FLIGHT PAUSED</div>
        <div class="view-subtitle">SYSTEMS STANDBY</div>
      </div>
    `;

    const list = document.createElement('div');
    list.className = 'pause-btn-grid';

    const add = (label: string, primary: boolean, fn: () => void) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mil-btn ${primary ? 'mil-btn-primary' : ''}`;
      btn.textContent = label;
      btn.addEventListener('click', () => {
        handlers.onClickSfx();
        fn();
      });
      list.appendChild(btn);
      return btn;
    };

    add('Resume', true, handlers.onResume);
    this.restartBtn = add('Restart Sortie', false, handlers.onRestart);
    add('Settings', false, handlers.onSettings);
    add('Exit Mission', false, handlers.onExitMission);

    frame.appendChild(list);
    this.el.appendChild(frame);
  }

  setVisible(visible: boolean, noRestart = false): void {
    this.restartBtn.disabled = noRestart;
    this.restartBtn.title = noRestart ? 'Restart disabled during No Second Chance missions' : '';
    this.el.classList.toggle('hidden', !visible);
  }
}
