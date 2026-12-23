import { getMissionById } from '../config/campaignMissions.ts';
import { ENVIRONMENTS_CATALOG } from '../config/environmentsCatalog.ts';
import type { Engine } from '../core/Engine.ts';
import { gameEvents } from '../core/EventBus.ts';
import type { MissionDefinition, MissionRuntimeStatus } from '../types/mission.ts';
import type { ScreenRoute, TelemetrySnapshot } from '../types/state.ts';
import { CampaignView } from './components/CampaignView.ts';
import { ChallengesView } from './components/ChallengesView.ts';
import { CinematicLoader } from './components/CinematicLoader.ts';
import { FlightHUD } from './components/FlightHUD.ts';
import { FlightModesView } from './components/FlightModesView.ts';
import { HangarView } from './components/HangarView.ts';
import { LandscapePrompt } from './components/LandscapePrompt.ts';
import { MainMenu } from './components/MainMenu.ts';
import { PauseModal } from './components/PauseModal.ts';
import { ResultScreen } from './components/ResultScreen.ts';
import { SettingsModal } from './components/SettingsModal.ts';

export class UIManager {
  public currentRoute: ScreenRoute = 'loading';
  private previousRoute: ScreenRoute = 'main_menu';

  public readonly loader: CinematicLoader;
  private mainMenu: MainMenu;
  private hangarView: HangarView;
  private campaignView: CampaignView;
  private modesView: FlightModesView;
  private challengesView: ChallengesView;
  private hud: FlightHUD;
  private settingsModal: SettingsModal;
  private pauseModal: PauseModal;
  private resultScreen: ResultScreen;
  private assetErrorModal: HTMLDivElement;
  private busyOverlay: HTMLDivElement;
  private busyLabelEl: HTMLDivElement;
  private landscapePrompt: LandscapePrompt;

  private lastTelemetry: TelemetrySnapshot | null = null;

  constructor(
    private uiRoot: HTMLElement,
    private engine: Engine
  ) {
    const clickSfx = () => this.engine.audio.playSfx('ui_click');
    const hoverSfx = () => this.engine.audio.playSfx('ui_hover');

    this.loader = new CinematicLoader(() => {
      void this.engine.audio.unlockAndInit();
      void this.goToRoute('main_menu');
    });

    this.mainMenu = new MainMenu(this.engine.progression, {
      onQuickPlay: () => {
        const envId = this.engine.activeEnvironmentId;
        const env = ENVIRONMENTS_CATALOG[envId];
        void this.withBusyFeedback('LAUNCHING FREE FLIGHT AIRSPACE...', async () => {
          await this.engine.startFlightSortie({
            mode: 'free_flight',
            mission: null,
            envId,
            weatherId: env.defaultWeather,
            startAirborne: true,
          });
          this.hud.syncWeather(env.defaultWeather);
          await this.goToRoute('gameplay');
        });
      },
      onNavigate: (r) => void this.goToRoute(r),
      onHoverSfx: hoverSfx,
      onClickSfx: clickSfx,
      onExitPrompt: () => {
        // Return focus smoothly to live 3D aircraft showcase
        this.hangarToggleShowcase();
      },
    });

    this.hangarView = new HangarView(this.engine.progression, {
      onPreviewAircraft: (id, livId) => {
        void this.withBusyFeedback(`LOADING ${id.toUpperCase()} AIRFRAME...`, async () => {
          await this.engine.selectHangarAircraft(id, livId);
        });
      },
      onApplyLivery: (id, livId) => {
        this.engine.progression.selectAircraft(id, livId);
        this.engine.hangar.applyLivery(id, livId);
      },
      onShowcaseToggle: (patch) => {
        this.engine.hangar.setShowcaseFunction(patch);
      },
      onLaunchFreeFlight: () => {
        const envId = this.engine.activeEnvironmentId;
        const env = ENVIRONMENTS_CATALOG[envId];
        void this.withBusyFeedback('LAUNCHING FREE FLIGHT...', async () => {
          await this.engine.startFlightSortie({
            mode: 'free_flight',
            mission: null,
            envId,
            weatherId: env.defaultWeather,
            startAirborne: true,
          });
          this.hud.syncWeather(env.defaultWeather);
          await this.goToRoute('gameplay');
        });
      },
      onBack: () => void this.goToRoute('main_menu'),
      onClickSfx: clickSfx,
    });

    this.campaignView = new CampaignView(this.engine.progression, {
      onLaunchMission: (m) => void this.launchMission(m),
      onBack: () => void this.goToRoute('main_menu'),
      onClickSfx: clickSfx,
    });

    this.modesView = new FlightModesView({
      onLaunchFreeMode: ({ mode, envId, weatherId, startAirborne }) => {
        void this.withBusyFeedback('INITIALIZING THEATER & TERRAIN...', async () => {
          await this.engine.startFlightSortie({
            mode,
            mission: null,
            envId,
            weatherId,
            startAirborne,
          });
          this.hud.syncWeather(weatherId);
          await this.goToRoute('gameplay');
        });
      },
      onOpenCampaign: () => void this.goToRoute('campaign'),
      onBack: () => void this.goToRoute('main_menu'),
      onClickSfx: clickSfx,
    });

    this.challengesView = new ChallengesView(this.engine.progression, {
      onBack: () => void this.goToRoute('main_menu'),
      onClickSfx: clickSfx,
    });

    this.hud = new FlightHUD({
      onPause: () => this.togglePause(),
      onWeatherChange: (w) => {
        this.engine.setWeather(w);
        this.hud.showToast(`WEATHER: ${w.toUpperCase()}`);
      },
      onCameraCycle: () => {
        const mode = this.engine.cameraController.cycleMode();
        this.hud.setCameraMode(mode);
      },
      onGearToggle: () => {
        const down = this.engine.physics.toggleLandingGear();
        this.engine.aircraftController.setGearTarget(down);
        this.engine.audio.playSfx('gear');
      },
    });

    this.settingsModal = new SettingsModal(this.engine.settings, this.engine.qualityManager, {
      onSave: (next) => this.engine.applySettings(next),
      onClose: () => {
        this.settingsModal.setVisible(false);
        if (this.currentRoute === 'settings') {
          void this.goToRoute(this.previousRoute);
        }
      },
      onRequestGyroPermission: () => this.engine.input.enableGyroscopeIfPermitted(),
      onResetProgress: async () => {
        await this.engine.progression.resetAll();
        this.mainMenu.refresh();
      },
      onClickSfx: clickSfx,
    });

    this.pauseModal = new PauseModal({
      onResume: () => this.togglePause(false),
      onRestart: () => {
        this.pauseModal.setVisible(false);
        void this.engine.restartCurrentSortie().then(() => void this.goToRoute('gameplay'));
      },
      onSettings: () => {
        this.settingsModal.setVisible(true, this.engine.settings);
      },
      onExitMission: () => {
        this.pauseModal.setVisible(false);
        void this.engine
          .enterHangarMode(false)
          .catch(() => {})
          .finally(() => void this.goToRoute('main_menu'));
      },
      onClickSfx: clickSfx,
    });

    this.resultScreen = new ResultScreen({
      onNextMission: (nextId) => {
        const nextM = getMissionById(nextId);
        if (nextM) void this.launchMission(nextM);
        else void this.engine.enterHangarMode(false).then(() => void this.goToRoute('main_menu'));
      },
      onReplay: () => {
        void this.engine.restartCurrentSortie().then(() => void this.goToRoute('gameplay'));
      },
      onExitToMenu: () => {
        void this.engine
          .enterHangarMode(false)
          .catch(() => {})
          .finally(() => void this.goToRoute('main_menu'));
      },
      onClickSfx: clickSfx,
    });

    this.assetErrorModal = document.createElement('div');
    this.assetErrorModal.className = 'modal-backdrop hidden';
    this.assetErrorModal.style.zIndex = '80';

    this.busyOverlay = document.createElement('div');
    this.busyOverlay.className = 'busy-overlay hidden';
    this.busyLabelEl = document.createElement('div');
    this.busyLabelEl.className = 'view-subtitle';
    this.busyOverlay.innerHTML = '<div class="busy-spinner"></div>';
    this.busyOverlay.appendChild(this.busyLabelEl);
    this.landscapePrompt = new LandscapePrompt();

    this.uiRoot.append(
      this.mainMenu.el,
      this.hangarView.el,
      this.campaignView.el,
      this.modesView.el,
      this.challengesView.el,
      this.hud.el,
      this.engine.mobileControls.container,
      this.pauseModal.el,
      this.settingsModal.el,
      this.resultScreen.el,
      this.busyOverlay,
      this.assetErrorModal,
      this.loader.el,
      this.landscapePrompt.el
    );

    this.subscribeEvents();
  }

  showAssetError(title: string, message: string, path: string): void {
    this.assetErrorModal.innerHTML = `
      <div class="modal-frame" style="width:min(560px,92vw);border-top-color:var(--accent-red)">
        <div class="brand-lockup" style="border-left-color:var(--accent-red)">
          <div class="view-subtitle" style="color:#fca5a5">REQUIRED 3D ASSET NOT LOADED</div>
          <div class="view-title">${title}</div>
        </div>
        <p style="font-size:0.86rem;line-height:1.5;color:var(--text-white)">${message}</p>
        <div style="font-family:var(--font-tech);font-size:0.74rem;padding:10px;background:rgba(8,13,20,0.85);border:1px solid var(--border-metal);color:var(--accent-blue)">
          EXPECTED PATH: ${path.replace('./', 'public/')}
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button type="button" id="err-retry-btn" class="mil-btn mil-btn-primary">RETRY ASSET LOAD</button>
          <button type="button" id="err-hangar-btn" class="mil-btn">SELECT OTHER AIRCRAFT</button>
        </div>
      </div>
    `;
    this.assetErrorModal.querySelector('#err-retry-btn')!.addEventListener('click', () => {
      this.assetErrorModal.classList.add('hidden');
      void this.engine.enterHangarMode(this.currentRoute === 'hangar').catch(() => {});
    });
    this.assetErrorModal.querySelector('#err-hangar-btn')!.addEventListener('click', () => {
      this.assetErrorModal.classList.add('hidden');
      void this.goToRoute('hangar');
    });
    this.assetErrorModal.classList.remove('hidden');
  }

  private subscribeEvents(): void {
    gameEvents.on('telemetry:update', (t) => {
      this.lastTelemetry = t;
      this.hud.updateTelemetry(t);
    });
    gameEvents.on('mission:update', (m) => {
      if (this.lastTelemetry) {
        this.hud.updateMission(m, this.lastTelemetry);
      }
    });
    gameEvents.on('camera:changed', ({ mode }) => {
      this.hud.setCameraMode(mode);
    });
    gameEvents.on('hud:notification', ({ text }) => {
      this.hud.showToast(text);
    });
    gameEvents.on('asset:error', ({ title, message, path }) => {
      this.showAssetError(title, message, path);
    });
    gameEvents.on('mission:ended', (status: MissionRuntimeStatus) => {
      const m = this.engine.missions.activeMission;
      const modeKey = m ? m.id : this.engine.activeMode;
      const rewards = this.engine.progression.recordMissionResult(m, status, modeKey);
      this.engine.mobileControls.setVisible(false);
      this.resultScreen.showResult(m, status, rewards);
      this.currentRoute = 'result';
    });

    this.engine.setHooks({
      onPauseRequested: () => this.togglePause(),
      onPerformanceSample: (perf) => {
        this.hud.updatePerformance(perf, this.engine.settings.graphics.showPerfOverlay);
      },
      onViewportChanged: () => {
        this.landscapePrompt.refresh();
      },
    });
  }

  private hangarToggleShowcase(): void {
    this.engine.hangar.setInteractiveMode(true);
    this.hud.showToast('HANGAR CAMERA FREE');
  }

  private async withBusyFeedback(label: string, fn: () => Promise<void>): Promise<void> {
    this.busyLabelEl.textContent = label;
    this.busyOverlay.classList.remove('hidden');
    // Yield two rAF ticks so browser paints active spinner cleanly before synchronous GLB/texture work
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    try {
      await fn();
    } catch {
      // Handled via assetErrorModal or warning logs
    } finally {
      this.busyOverlay.classList.add('hidden');
    }
  }

  async launchMission(mission: MissionDefinition): Promise<void> {
    const env = ENVIRONMENTS_CATALOG[mission.environmentId];
    await this.withBusyFeedback(`DEPLOYING: ${mission.title.toUpperCase()}...`, async () => {
      await this.engine.startFlightSortie({
        mode: mission.mode,
        mission,
        envId: mission.environmentId,
        weatherId: mission.weatherId ?? env.defaultWeather,
        startAirborne: mission.startAirborne,
      });
      this.hud.syncWeather(mission.weatherId);
      await this.goToRoute('gameplay');
    });
  }

  togglePause(forceState?: boolean): void {
    if (this.currentRoute !== 'gameplay' && this.currentRoute !== 'paused') return;
    const nextPaused = forceState ?? !this.engine.paused;
    this.engine.paused = nextPaused;
    this.pauseModal.setVisible(nextPaused);
    this.engine.mobileControls.setVisible(!nextPaused && !this.engine.photoMode);
    this.currentRoute = nextPaused ? 'paused' : 'gameplay';
    if (!nextPaused) {
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
  }

  async goToRoute(route: ScreenRoute): Promise<void> {
    if (route === 'settings') {
      this.previousRoute = this.currentRoute === 'settings' ? 'main_menu' : this.currentRoute;
      this.engine.pauseBackgroundRender = this.previousRoute !== 'gameplay';
      this.settingsModal.setVisible(true, this.engine.settings);
      this.currentRoute = 'settings';
      return;
    }

    this.currentRoute = route;
    this.mainMenu.setVisible(route === 'main_menu');
    this.hangarView.setVisible(route === 'hangar');
    this.campaignView.setVisible(route === 'campaign');
    this.modesView.setVisible(route === 'modes');
    this.challengesView.setVisible(route === 'challenges');
    this.hud.setVisible(route === 'gameplay' || route === 'paused', this.engine.photoMode);
    this.settingsModal.setVisible(false);
    this.pauseModal.setVisible(route === 'paused');

    // Pause background Hangar 3D GPU load when full-screen menu panels obscure it
    this.engine.pauseBackgroundRender =
      route === 'campaign' || route === 'modes' || route === 'challenges';

    if (route === 'gameplay') {
      // Clear any focused HTML button so Spacebar never fires Ghost Clicks during combat
      (document.activeElement as HTMLElement | null)?.blur?.();
    }

    if (route === 'main_menu' || route === 'hangar' || route === 'campaign' || route === 'modes' || route === 'challenges') {
      if (this.engine.sceneMode !== 'hangar') {
        await this.engine.enterHangarMode(route === 'hangar').catch(() => {});
      } else {
        this.engine.hangar.setInteractiveMode(route === 'hangar');
      }
    }
  }

  handleHardwareBackButton(): void {
    if (this.currentRoute === 'settings') {
      this.settingsModal.setVisible(false);
      void this.goToRoute(this.previousRoute);
    } else if (this.currentRoute === 'gameplay') {
      this.togglePause(true);
    } else if (this.currentRoute === 'paused') {
      this.togglePause(false);
    } else if (this.currentRoute !== 'main_menu' && this.currentRoute !== 'loading') {
      void this.goToRoute('main_menu');
    }
  }
}
