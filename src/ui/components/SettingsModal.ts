import { DEFAULT_KEY_BINDINGS } from '../../config/graphicsPresets.ts';
import type { GraphicsQualityManager } from '../../core/GraphicsQualityManager.ts';
import type {
  CloudQualityLevel,
  ColorGradingPreset,
  GraphicsQualityPreset,
  KeyBindings,
  ShadowQualityLevel,
  UserSettings,
} from '../../types/settings.ts';

export class SettingsModal {
  public readonly el: HTMLDivElement;
  private bodyEl: HTMLDivElement;
  private draft: UserSettings;
  private listeningKey: keyof KeyBindings | null = null;
  private confirmReset = false;

  constructor(
    initialSettings: UserSettings,
    private qualityManager: GraphicsQualityManager,
    private handlers: {
      onSave: (next: UserSettings) => void;
      onClose: () => void;
      onRequestGyroPermission: () => Promise<boolean>;
      onResetProgress: () => Promise<void>;
      onClickSfx: () => void;
    }
  ) {
    this.draft = structuredClone(initialSettings);
    this.el = document.createElement('div');
    this.el.className = 'modal-backdrop hidden';

    const frame = document.createElement('div');
    frame.className = 'modal-frame';

    const head = document.createElement('div');
    head.className = 'view-header-bar settings-modal-head';
    head.innerHTML = `
      <div>
        <div class="view-title">SYSTEM SETTINGS</div>
        <div class="view-subtitle">RENDER PIPELINE, AUDIO MIXER & FLIGHT CONTROLS</div>
      </div>
    `;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'mil-btn mil-btn-primary';
    closeBtn.textContent = 'APPLY & CLOSE';
    closeBtn.addEventListener('click', () => {
      this.handlers.onClickSfx();
      this.handlers.onSave(structuredClone(this.draft));
      this.handlers.onClose();
    });
    head.appendChild(closeBtn);

    this.bodyEl = document.createElement('div');
    this.bodyEl.style.cssText = 'display:flex;flex-direction:column;gap:16px';

    frame.append(head, this.bodyEl);
    this.el.appendChild(frame);

    window.addEventListener('keydown', this.handleRemapKey, true);
  }

  setVisible(visible: boolean, currentSettings?: UserSettings): void {
    if (visible && currentSettings) {
      this.draft = structuredClone(currentSettings);
      this.confirmReset = false;
      this.listeningKey = null;
      this.render();
    }
    this.el.classList.toggle('hidden', !visible);
  }

  private handleRemapKey = (e: KeyboardEvent): void => {
    if (!this.listeningKey) return;
    e.preventDefault();
    e.stopPropagation();
    this.draft.controls.bindings[this.listeningKey] = e.code;
    this.listeningKey = null;
    this.render();
  };

  private render(): void {
    const g = this.draft.graphics;
    const a = this.draft.audio;
    const c = this.draft.controls;

    this.bodyEl.innerHTML = `
      <div class="view-subtitle">GRAPHICS & PERFORMANCE (AUTO-DETECTED: ${g.autoDetectedPreset})</div>
      <div class="settings-grid">
        <div class="setting-item">
          <label><span>GRAPHICS PRESET</span></label>
          <select id="set-preset">
            ${(['LOW', 'MEDIUM', 'HIGH', 'ULTRA'] as GraphicsQualityPreset[])
              .map((p) => `<option value="${p}" ${g.preset === p ? 'selected' : ''}>${p}</option>`)
              .join('')}
          </select>
        </div>
        <div class="setting-item">
          <label><span>RENDER RESOLUTION</span><span>${Math.round(g.renderScale * 100)}%</span></label>
          <input id="set-scale" type="range" min="0.5" max="1.25" step="0.05" value="${g.renderScale}" />
        </div>
        <div class="setting-item">
          <label><span>CLOUD SHADER QUALITY</span></label>
          <select id="set-clouds">
            <option value="billboard" ${g.cloudQuality === 'billboard' ? 'selected' : ''}>BILLBOARD (MOBILE FAST)</option>
            <option value="layered" ${g.cloudQuality === 'layered' ? 'selected' : ''}>LAYERED CLOUD DECK</option>
            <option value="volumetric_low" ${g.cloudQuality === 'volumetric_low' ? 'selected' : ''}>VOLUMETRIC RAYMARCH (BALANCED)</option>
            <option value="volumetric_high" ${g.cloudQuality === 'volumetric_high' ? 'selected' : ''}>VOLUMETRIC RAYMARCH (ULTRA)</option>
          </select>
        </div>
        <div class="setting-item">
          <label><span>SHADOW QUALITY</span></label>
          <select id="set-shadows">
            <option value="off" ${g.shadowQuality === 'off' ? 'selected' : ''}>OFF</option>
            <option value="low" ${g.shadowQuality === 'low' ? 'selected' : ''}>LOW (512px)</option>
            <option value="medium" ${g.shadowQuality === 'medium' ? 'selected' : ''}>MEDIUM (1024px)</option>
            <option value="high" ${g.shadowQuality === 'high' ? 'selected' : ''}>HIGH (2048px)</option>
          </select>
        </div>
        <div class="setting-item">
          <label><span>COLOR GRADING MOOD</span></label>
          <select id="set-grade">
            ${(['cinematic', 'tactical', 'vivid', 'natural'] as ColorGradingPreset[])
              .map((m) => `<option value="${m}" ${g.colorGradingPreset === m ? 'selected' : ''}>${m.toUpperCase()}</option>`)
              .join('')}
          </select>
        </div>
        <div class="setting-item">
          <label><span>PLANAR REFLECTIONS</span><input id="set-planar" type="checkbox" ${g.planarReflections ? 'checked' : ''} /></label>
        </div>
        <div class="setting-item">
          <label><span>VOLUMETRIC FOG & RAYS</span><input id="set-volfog" type="checkbox" ${g.volumetricFog ? 'checked' : ''} /></label>
        </div>
        <div class="setting-item">
          <label><span>EMISSIVE HDR BLOOM</span><input id="set-bloom" type="checkbox" ${g.bloomEnabled ? 'checked' : ''} /></label>
        </div>
        <div class="setting-item">
          <label><span>SMAA ANTI-ALIASING</span><input id="set-smaa" type="checkbox" ${g.smaaEnabled ? 'checked' : ''} /></label>
        </div>
        <div class="setting-item">
          <label><span>SHARPNESS / CLARITY</span><span>${Math.round((g.sharpness / 0.6) * 100)}%</span></label>
          <input id="set-sharp" type="range" min="0" max="0.6" step="0.04" value="${g.sharpness}" />
        </div>
        <div class="setting-item">
          <label><span>DYNAMIC RESOLUTION</span><input id="set-dynres" type="checkbox" ${g.dynamicResolution ? 'checked' : ''} /></label>
        </div>
        <div class="setting-item">
          <label><span>DEVELOPER PERF OVERLAY</span><input id="set-perf" type="checkbox" ${g.showPerfOverlay ? 'checked' : ''} /></label>
        </div>
      </div>

      <div class="view-subtitle">AUDIO MIXER</div>
      <div class="settings-grid">
        ${this.sliderHtml('set-vol-master', 'MASTER VOLUME', a.masterVolume)}
        ${this.sliderHtml('set-vol-music', 'ORCHESTRAL MUSIC', a.musicVolume)}
        ${this.sliderHtml('set-vol-engine', 'JET ENGINE & BOOST', a.engineVolume)}
        ${this.sliderHtml('set-vol-env', 'WIND & WEATHER', a.environmentVolume)}
        ${this.sliderHtml('set-vol-sfx', 'COMBAT & UI SFX', a.effectsVolume)}
      </div>

      <div class="view-subtitle">FLIGHT CONTROLS & CAMERA</div>
      <div class="settings-grid">
        <div class="setting-item">
          <label><span>CONTROL SENSITIVITY</span><span>${c.sensitivity.toFixed(2)}x</span></label>
          <input id="set-sens" type="range" min="0.4" max="2.0" step="0.05" value="${c.sensitivity}" />
        </div>
        <div class="setting-item">
          <label><span>CAMERA FIELD OF VIEW</span><span>${c.fovDeg}°</span></label>
          <input id="set-fov" type="range" min="50" max="88" step="1" value="${c.fovDeg}" />
        </div>
        <div class="setting-item">
          <label><span>INVERT PITCH AXIS (Y)</span><input id="set-invert" type="checkbox" ${c.invertY ? 'checked' : ''} /></label>
        </div>
        <div class="setting-item">
          <label><span>MOBILE GYROSCOPE TILT</span><input id="set-gyro" type="checkbox" ${c.gyroscopeEnabled ? 'checked' : ''} /></label>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center">
        <div class="view-subtitle">DESKTOP KEY BINDINGS (CLICK TO REMAP)</div>
        <button type="button" id="set-reset-keys" class="livery-chip">RESTORE DEFAULT KEYS</button>
      </div>
      <div class="keymap-grid" id="set-keymap-grid"></div>

      <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--border-metal);padding-top:12px">
        <span style="font-family:var(--font-tech);font-size:0.72rem;color:var(--text-metal)">LOCAL SAVE & PROGRESSION</span>
        <button type="button" id="set-reset-save" class="mil-btn mil-btn-danger">
          ${this.confirmReset ? 'CONFIRM PERMANENT RESET?' : 'RESET PROGRESS'}
        </button>
      </div>
    `;

    this.bodyEl.querySelector('#set-preset')!.addEventListener('change', (e) => {
      const p = (e.target as HTMLSelectElement).value as GraphicsQualityPreset;
      this.draft.graphics = this.qualityManager.buildPresetSettings(p, this.draft.graphics);
      this.render();
    });
    this.bodyEl.querySelector('#set-scale')!.addEventListener('input', (e) => {
      this.draft.graphics.renderScale = Number((e.target as HTMLInputElement).value);
      this.handlers.onSave(structuredClone(this.draft));
    });
    this.bodyEl.querySelector('#set-clouds')!.addEventListener('change', (e) => {
      this.draft.graphics.cloudQuality = (e.target as HTMLSelectElement).value as CloudQualityLevel;
    });
    this.bodyEl.querySelector('#set-shadows')!.addEventListener('change', (e) => {
      this.draft.graphics.shadowQuality = (e.target as HTMLSelectElement).value as ShadowQualityLevel;
    });
    this.bodyEl.querySelector('#set-grade')!.addEventListener('change', (e) => {
      this.draft.graphics.colorGradingPreset = (e.target as HTMLSelectElement).value as ColorGradingPreset;
      this.handlers.onSave(structuredClone(this.draft));
    });
    this.bodyEl.querySelector('#set-planar')!.addEventListener('change', (e) => {
      this.draft.graphics.planarReflections = (e.target as HTMLInputElement).checked;
      this.handlers.onSave(structuredClone(this.draft));
    });
    this.bodyEl.querySelector('#set-volfog')!.addEventListener('change', (e) => {
      this.draft.graphics.volumetricFog = (e.target as HTMLInputElement).checked;
      this.handlers.onSave(structuredClone(this.draft));
    });
    this.bodyEl.querySelector('#set-bloom')!.addEventListener('change', (e) => {
      this.draft.graphics.bloomEnabled = (e.target as HTMLInputElement).checked;
      this.handlers.onSave(structuredClone(this.draft));
    });
    this.bodyEl.querySelector('#set-smaa')!.addEventListener('change', (e) => {
      this.draft.graphics.smaaEnabled = (e.target as HTMLInputElement).checked;
      this.handlers.onSave(structuredClone(this.draft));
    });
    this.bodyEl.querySelector('#set-sharp')!.addEventListener('input', (e) => {
      this.draft.graphics.sharpness = Number((e.target as HTMLInputElement).value);
      this.handlers.onSave(structuredClone(this.draft));
    });
    this.bodyEl.querySelector('#set-dynres')!.addEventListener('change', (e) => {
      this.draft.graphics.dynamicResolution = (e.target as HTMLInputElement).checked;
    });
    this.bodyEl.querySelector('#set-perf')!.addEventListener('change', (e) => {
      this.draft.graphics.showPerfOverlay = (e.target as HTMLInputElement).checked;
    });

    const bindVol = (id: string, key: keyof UserSettings['audio']) => {
      this.bodyEl.querySelector(`#${id}`)!.addEventListener('input', (e) => {
        this.draft.audio[key] = Number((e.target as HTMLInputElement).value);
        this.handlers.onSave(structuredClone(this.draft));
      });
    };
    bindVol('set-vol-master', 'masterVolume');
    bindVol('set-vol-music', 'musicVolume');
    bindVol('set-vol-engine', 'engineVolume');
    bindVol('set-vol-env', 'environmentVolume');
    bindVol('set-vol-sfx', 'effectsVolume');

    this.bodyEl.querySelector('#set-sens')!.addEventListener('input', (e) => {
      this.draft.controls.sensitivity = Number((e.target as HTMLInputElement).value);
    });
    this.bodyEl.querySelector('#set-fov')!.addEventListener('input', (e) => {
      this.draft.controls.fovDeg = Number((e.target as HTMLInputElement).value);
    });
    this.bodyEl.querySelector('#set-invert')!.addEventListener('change', (e) => {
      this.draft.controls.invertY = (e.target as HTMLInputElement).checked;
    });
    this.bodyEl.querySelector('#set-gyro')!.addEventListener('change', async (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      if (checked) {
        const ok = await this.handlers.onRequestGyroPermission();
        this.draft.controls.gyroscopeEnabled = ok;
        if (!ok) this.render();
      } else {
        this.draft.controls.gyroscopeEnabled = false;
      }
    });

    this.bodyEl.querySelector('#set-reset-keys')!.addEventListener('click', () => {
      this.draft.controls.bindings = { ...DEFAULT_KEY_BINDINGS };
      this.render();
    });

    const keyGrid = this.bodyEl.querySelector('#set-keymap-grid')!;
    (Object.keys(this.draft.controls.bindings) as (keyof KeyBindings)[]).forEach((k) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `keymap-btn ${this.listeningKey === k ? 'listening' : ''}`;
      btn.innerHTML = `<span>${k.toUpperCase()}</span><span>${
        this.listeningKey === k ? 'PRESS KEY...' : this.draft.controls.bindings[k]
      }</span>`;
      btn.addEventListener('click', () => {
        this.listeningKey = k;
        this.render();
      });
      keyGrid.appendChild(btn);
    });

    this.bodyEl.querySelector('#set-reset-save')!.addEventListener('click', async () => {
      if (!this.confirmReset) {
        this.confirmReset = true;
        this.render();
        return;
      }
      await this.handlers.onResetProgress();
      this.confirmReset = false;
      this.render();
    });
  }

  private sliderHtml(id: string, label: string, val: number): string {
    return `
      <div class="setting-item">
        <label><span>${label}</span><span>${Math.round(val * 100)}%</span></label>
        <input id="${id}" type="range" min="0" max="1" step="0.02" value="${val}" />
      </div>
    `;
  }
}
