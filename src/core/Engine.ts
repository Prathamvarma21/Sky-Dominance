import * as THREE from 'three';
import { AircraftAssetManager, AircraftModelLoadError } from '../aircraft/AircraftAssetManager.ts';
import { AircraftController } from '../aircraft/AircraftController.ts';
import { ArcadeFlightPhysics } from '../aircraft/ArcadeFlightPhysics.ts';
import { AudioManager } from '../audio/AudioManager.ts';
import { CameraController } from '../camera/CameraController.ts';
import { AIRCRAFT_CATALOG } from '../config/aircraftCatalog.ts';
import { ENVIRONMENTS_CATALOG } from '../config/environmentsCatalog.ts';
import { AssetManager } from './AssetManager.ts';
import { gameEvents } from './EventBus.ts';
import { GraphicsQualityManager } from './GraphicsQualityManager.ts';
import { syncViewportCssVars } from './mobileViewport.ts';
import { PerformanceMonitor } from './PerformanceMonitor.ts';
import { RenderingEngine } from './RenderingEngine.ts';
import { AIOpponentController } from '../gameplay/AIOpponentController.ts';
import { BossController } from '../gameplay/BossController.ts';
import { CampaignManager } from '../gameplay/CampaignManager.ts';
import { ChallengeManager } from '../gameplay/ChallengeManager.ts';
import { FictionalCombatSystem } from '../gameplay/FictionalCombatSystem.ts';
import { MissionManager } from '../gameplay/MissionManager.ts';
import { DialogueManager } from '../audio/DialogueManager.ts';
import { GameStateManager } from './GameStateManager.ts';
import { HangarScene } from '../hangar/HangarScene.ts';
import { InputManager } from '../input/InputManager.ts';
import { MobileControls } from '../input/MobileControls.ts';
import { UNLOCKABLE_TRAILS } from '../config/cosmeticsCatalog.ts';
import { ProgressionSystem } from '../persistence/ProgressionSystem.ts';
import { SaveSystem } from '../persistence/SaveSystem.ts';
import type { AircraftId } from '../types/aircraft.ts';
import type { EnvironmentId, WeatherId } from '../types/environment.ts';
import type { AIPersonality, GameModeId, MissionDefinition } from '../types/mission.ts';
import type { UserSettings } from '../types/settings.ts';
import type { EngineSceneMode, PerformanceSnapshot } from '../types/state.ts';
import { CloudRenderingSystem } from '../world/CloudRenderingSystem.ts';
import { EnvironmentManager } from '../world/EnvironmentManager.ts';
import { WeatherSystem } from '../world/WeatherSystem.ts';
import { WorldEventManager } from '../world/WorldEventManager.ts';

export class Engine {
  public readonly assets: AssetManager;
  public readonly rendering: RenderingEngine;
  public readonly qualityManager: GraphicsQualityManager;
  public readonly perfMonitor: PerformanceMonitor;
  public readonly aircraftAssets: AircraftAssetManager;
  public readonly audio: AudioManager;
  public readonly saveSystem: SaveSystem;
  public readonly progression: ProgressionSystem;
  public readonly hangar: HangarScene;
  public readonly input: InputManager;
  public readonly mobileControls: MobileControls;

  public settings: UserSettings;
  public sceneMode: EngineSceneMode = 'none';
  public pauseBackgroundRender = false;
  public paused = false;
  public photoMode = false;
  public activeMode: GameModeId = 'free_flight';
  public activeEnvironmentId: EnvironmentId = 'himalayan_skies';
  public activeWeatherId: WeatherId = 'sunrise';

  // Flight-only subsystems
  public readonly flightScene = new THREE.Scene();
  public readonly physics: ArcadeFlightPhysics;
  public readonly aircraftController: AircraftController;
  public readonly cameraController: CameraController;
  public readonly weather: WeatherSystem;
  public readonly clouds: CloudRenderingSystem;
  public readonly environment: EnvironmentManager;
  public readonly combat: FictionalCombatSystem;
  public readonly aiOpponents: AIOpponentController;
  public readonly bossController: BossController;
  public readonly worldEvents: WorldEventManager;
  public readonly missions: MissionManager;
  public readonly campaignManager = new CampaignManager();
  public readonly challengeManager = new ChallengeManager();
  public readonly dialogue = new DialogueManager();
  public readonly gameState = new GameStateManager();

  private rafId = 0;
  private lastTimeMs = performance.now();
  private elapsedTime = 0;
  private statsSaveTimer = 0;
  private onPauseRequested?: () => void;
  private onPerformanceSample?: (perf: PerformanceSnapshot) => void;
  private onViewportChanged?: () => void;
  private orientationTimers: number[] = [];
  private lastLockActive = false;
  private lockProjTmp = new THREE.Vector3();
  private fwdTmp = new THREE.Vector3();
  private currentSortieParams: {
    mode: GameModeId;
    mission: MissionDefinition | null;
    envId: EnvironmentId;
    weatherId: WeatherId;
    startAirborne: boolean;
    aiDifficulty?: AIPersonality;
    spawnOverride?: [number, number, number];
  } | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    initialSettings: UserSettings,
    progression: ProgressionSystem,
    saveSystem: SaveSystem
  ) {
    this.settings = initialSettings;
    this.progression = progression;
    this.saveSystem = saveSystem;

    this.qualityManager = new GraphicsQualityManager();
    this.perfMonitor = new PerformanceMonitor();
    this.rendering = new RenderingEngine(canvas, initialSettings.graphics);
    this.assets = new AssetManager(this.rendering.renderer);
    this.aircraftAssets = new AircraftAssetManager(this.assets);
    this.audio = new AudioManager(initialSettings.audio);
    this.hangar = new HangarScene(this.assets, this.aircraftAssets, this.rendering);

    const starterSpec = AIRCRAFT_CATALOG[progression.data.selectedAircraftId];
    const starterEnv = ENVIRONMENTS_CATALOG.himalayan_skies;
    this.physics = new ArcadeFlightPhysics(starterSpec);
    this.aircraftController = new AircraftController();
    this.cameraController = new CameraController(initialSettings.controls.fovDeg);

    this.weather = new WeatherSystem(this.flightScene, () => {
      this.audio.playSfx('thunder');
    });
    this.weather.applyShadowResolution(initialSettings.graphics.shadowQuality);
    this.clouds = new CloudRenderingSystem(this.flightScene);
    this.clouds.setQuality(initialSettings.graphics.cloudQuality);
    this.environment = new EnvironmentManager(
      this.flightScene,
      starterEnv,
      this.assets,
      this.rendering,
      initialSettings.graphics
    );
    this.combat = new FictionalCombatSystem(this.flightScene);
    this.aiOpponents = new AIOpponentController(this.flightScene, this.aircraftAssets, this.assets);
    this.bossController = new BossController(this.flightScene, this.assets, this.aircraftAssets);
    this.worldEvents = new WorldEventManager(this.flightScene, this.assets);
    this.missions = new MissionManager(this.flightScene);

    this.input = new InputManager(initialSettings.controls, canvas, {
      onCameraSwitch: () => {
        if (this.sceneMode !== 'flight' || this.paused) return;
        const mode = this.cameraController.cycleMode();
        this.audio.playSfx('ui_click');
        gameEvents.emit('camera:changed', { mode });
        gameEvents.emit('hud:notification', { text: `CAMERA: ${mode.toUpperCase()}` });
      },
      onLandingGear: () => {
        if (this.sceneMode !== 'flight' || this.paused) return;
        const down = this.physics.toggleLandingGear();
        this.aircraftController.setGearTarget(down);
        this.audio.playSfx('gear');
        gameEvents.emit('hud:notification', {
          text: down ? 'LANDING GEAR: EXTENDED' : 'LANDING GEAR: RETRACTED',
        });
      },
      onPauseToggle: () => {
        if (this.sceneMode === 'flight') {
          this.onPauseRequested?.();
        }
      },
      onResetAircraft: () => {
        if (this.sceneMode === 'flight' && !this.paused) {
          void this.restartCurrentSortie();
        }
      },
      onActionPress: () => {
        if (this.sceneMode === 'flight' && !this.paused && !this.photoMode) {
          this.tryFirePulse();
        }
      },
      onFlarePress: () => {
        if (this.sceneMode === 'flight' && !this.paused && !this.photoMode) {
          this.tryDeployFlares();
        }
      },
      onOrbitDrag: (dx, dy) => {
        if (this.sceneMode === 'hangar') this.hangar.addOrbitDrag(dx, dy);
        else if (this.sceneMode === 'flight') this.cameraController.addOrbitDrag(dx, dy);
      },
      onOrbitZoom: (delta) => {
        if (this.sceneMode === 'hangar') this.hangar.addZoom(delta);
        else if (this.sceneMode === 'flight') this.cameraController.addOrbitZoom(delta);
      },
    });

    this.mobileControls = new MobileControls(this.input, {
      onCameraSwitch: () => {
        const mode = this.cameraController.cycleMode();
        this.audio.playSfx('ui_click');
        gameEvents.emit('camera:changed', { mode });
      },
      onLandingGear: () => {
        const down = this.physics.toggleLandingGear();
        this.aircraftController.setGearTarget(down);
        this.audio.playSfx('gear');
        gameEvents.emit('hud:notification', {
          text: down ? 'GEAR EXTENDED' : 'GEAR RETRACTED',
        });
      },
      onFlare: () => {
        if (this.sceneMode === 'flight' && !this.paused && !this.photoMode) {
          this.tryDeployFlares();
        }
      },
      onPause: () => this.onPauseRequested?.(),
    });

    syncViewportCssVars();
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    document.addEventListener('fullscreenchange', this.handleResize);
    document.addEventListener('webkitfullscreenchange', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  setHooks(hooks: {
    onPauseRequested: () => void;
    onPerformanceSample: (perf: PerformanceSnapshot) => void;
    onViewportChanged?: () => void;
  }): void {
    this.onPauseRequested = hooks.onPauseRequested;
    this.onPerformanceSample = hooks.onPerformanceSample;
    this.onViewportChanged = hooks.onViewportChanged;
  }

  startLoop(): void {
    this.lastTimeMs = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      if (document.hidden) {
        this.lastTimeMs = now;
        return;
      }
      const rawDt = (now - this.lastTimeMs) / 1000;
      this.lastTimeMs = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      this.update(dt);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  async enterHangarMode(interactiveOrbit = false): Promise<void> {
    this.sceneMode = 'hangar';
    this.paused = false;
    this.photoMode = false;
    this.mobileControls.setVisible(false);
    this.aiOpponents.clear();
    this.bossController.clear();
    this.worldEvents.clear();
    this.combat.clear();
    this.dialogue.clear();
    this.aircraftController.detachRig(this.flightScene);

    const acId = this.progression.data.selectedAircraftId;
    const livId = this.progression.data.selectedLiveries[acId];
    try {
      await this.hangar.init(this.settings.graphics, acId, livId);
    } catch (err) {
      if (err instanceof AircraftModelLoadError) {
        gameEvents.emit('asset:error', {
          title: 'AIRCRAFT 3D MODEL MISSING OR INVALID',
          message: err.message,
          path: err.glbPath,
        });
      }
      throw err;
    } finally {
      this.hangar.setInteractiveMode(interactiveOrbit);
      this.rendering.bindSceneAndCamera(this.hangar.scene, this.hangar.camera);
      this.rendering.setExposure(1.0);
    }
  }

  async startFlightSortie(params: {
    mode: GameModeId;
    mission: MissionDefinition | null;
    envId: EnvironmentId;
    weatherId: WeatherId;
    startAirborne: boolean;
    aiDifficulty?: AIPersonality;
    spawnOverride?: [number, number, number];
  }): Promise<void> {
    this.currentSortieParams = params;
    this.sceneMode = 'flight';
    this.paused = false;
    this.photoMode = params.mode === 'photo_mode';
    this.activeMode = params.mode;
    this.activeEnvironmentId = params.envId;
    this.activeWeatherId = params.weatherId;
    this.gameState.setModeState(params.mode, this.progression.data.developerAllUnlocked);

    const envSpec = ENVIRONMENTS_CATALOG[params.envId];
    const acId = this.progression.data.selectedAircraftId;
    const livId = this.progression.data.selectedLiveries[acId];
    const acSpec = AIRCRAFT_CATALOG[acId];

    this.physics.setSpec(acSpec);
    this.environment.setEnvironment(envSpec, this.settings.graphics);
    this.weather.setWeatherImmediate(params.weatherId, envSpec);

    let rig;
    try {
      rig = await this.aircraftAssets.buildAircraftRig(acId, livId, this.settings.graphics);
    } catch (err) {
      await this.enterHangarMode(false).catch(() => {});
      if (err instanceof AircraftModelLoadError) {
        gameEvents.emit('asset:error', {
          title: 'AIRCRAFT 3D MODEL MISSING OR INVALID',
          message: err.message,
          path: err.glbPath,
        });
      }
      throw err;
    }
    this.aircraftController.attachRig(rig, this.flightScene, !params.startAirborne);
    const trailSpec = UNLOCKABLE_TRAILS.find((t) => t.id === this.progression.data.equippedTrailId);
    this.aircraftController.setTrailColor(trailSpec?.value ?? '#e6f1ff');

    const spawnPos: [number, number, number] =
      params.mission?.startPositionOverride ??
      params.spawnOverride ??
      (params.startAirborne ? envSpec.spawnPosition : envSpec.airfieldPosition);
    const heading = params.mission?.startHeadingOverride ?? (params.startAirborne ? envSpec.spawnHeadingRad : envSpec.airfieldHeadingRad);
    const groundY = this.environment.getCollisionHeightAtScenePosition(spawnPos[0], spawnPos[2]);

    this.physics.resetFlight(
      spawnPos,
      heading,
      params.startAirborne,
      groundY,
      params.mission?.startHealthPct ?? 100
    );
    this.cameraController.setMode(this.photoMode ? 'orbit' : 'chase');
    this.cameraController.snapToTarget(this.physics.position, this.physics.quaternion);

    this.combat.clear();
    this.aiOpponents.clear();
    this.bossController.clear();
    this.worldEvents.clear();
    this.dialogue.clear();

    let missionToRun: MissionDefinition | null = params.mission;
    if (!missionToRun && params.mode !== 'free_flight' && params.mode !== 'photo_mode') {
      missionToRun = this.buildDynamicModeMission(params.mode, envSpec.id, params.weatherId, acId, params.aiDifficulty ?? 'standard');
    }

    this.missions.startMission(missionToRun, params.mode);

    if (missionToRun?.aiConfig) {
      await this.aiOpponents.spawnMissionSquadrons(
        missionToRun.aiConfig,
        this.physics.position,
        this.settings.graphics,
        params.mode === 'survival' ? 3 : 4
      );
    }

    if (missionToRun?.bossId) {
      const bStatus = await this.bossController.spawnBoss(
        missionToRun.bossId,
        this.physics.position,
        this.settings.graphics
      );
      this.missions.setBossStatus(bStatus);
    }

    if (missionToRun?.briefingDialogue?.length) {
      this.dialogue.enqueueLines(missionToRun.briefingDialogue);
    }

    void this.worldEvents.populateForEnvironment(envSpec, this.settings.graphics);

    this.rendering.bindSceneAndCamera(this.flightScene, this.cameraController.camera);
    this.mobileControls.setVisible(!this.photoMode);
    this.environment.update(
      this.elapsedTime,
      this.cameraController.camera.position,
      this.physics.position,
      this.weather.sunDirection,
      this.weather.current
    );
    await this.rendering.precompileScene(this.flightScene, this.cameraController.camera);
  }

  private buildDynamicModeMission(
    mode: GameModeId,
    envId: EnvironmentId,
    weatherId: WeatherId,
    acId: AircraftId,
    personality: AIPersonality
  ): MissionDefinition {
    const env = ENVIRONMENTS_CATALOG[envId];
    if (mode === 'sky_battle') {
      return {
        id: `skirmish_${envId}`,
        missionNumber: 0,
        chapter: 1,
        chapterTitle: 'CUSTOM SKY BATTLE',
        title: `Sky Battle // ${env.name}`,
        codename: `BATTLE (${personality.toUpperCase()})`,
        mode: 'sky_battle',
        environmentId: envId,
        weatherId,
        timeOfDayLabel: 'COMBAT',
        allowedAircraft: 'all',
        recommendedAircraft: acId,
        difficulty: personality === 'elite' ? 'ELITE' : personality === 'aggressive' ? 'ACE' : 'VETERAN',
        thumbnailPath: env.thumbnailPath,
        briefing: `Neutralize 5 ${personality} enemy interceptors over ${env.name}.`,
        objectiveSummary: 'Neutralize 5 Hostile Interceptors',
        objectives: [{ id: 'sb_dog', type: 'dogfight', label: 'Neutralize Hostile Interceptors', targetCount: 5, enemyCount: 5, enemyPersonality: personality }],
        aiConfig: { enemyCount: 5, personality },
        timeLimitSec: 260,
        startAirborne: true,
        briefingDialogue: [{ speaker: 'AWACS', text: `Sky Battle live over ${env.name}. Weapons free!` }],
        completionDialogue: [{ speaker: 'AWACS', text: 'Airspace clear! Returning telemetry.' }],
        failureConditions: 'Airframe lost or clock expires.',
        starThresholds: { oneStarScore: 1500, twoStarScore: 2300, threeStarScore: 3100 },
        rewards: { xp: 780, creditsOneStar: 120, creditsTwoStar: 220, creditsThreeStar: 350, firstClearBonusCredits: 100 },
      };
    }
    if (mode === 'air_racing') {
      return {
        id: `race_${envId}`,
        missionNumber: 0,
        chapter: 1,
        chapterTitle: 'CUSTOM AIR RACING',
        title: `Air Circuit // ${env.name}`,
        codename: 'TIME TRIAL',
        mode: 'air_racing',
        environmentId: envId,
        weatherId,
        timeOfDayLabel: 'TRIAL',
        allowedAircraft: 'all',
        recommendedAircraft: acId,
        difficulty: 'VETERAN',
        thumbnailPath: env.thumbnailPath,
        briefing: `Race through 6 aerial circuit gates over ${env.name}.`,
        objectiveSummary: 'Clear 6 Aerial Race Gates in 145s',
        objectives: [
          {
            id: 'rc_gates',
            type: 'timed_course',
            label: 'Aerial Race Circuit',
            targetCount: 6,
            waypoints: [
              { position: [220, 340, -1100], radius: 165, label: 'G1' },
              { position: [680, 460, -2300], radius: 165, label: 'G2' },
              { position: [120, 420, -3500], radius: 165, label: 'G3' },
              { position: [-620, 500, -4700], radius: 165, label: 'G4' },
              { position: [-180, 410, -5900], radius: 165, label: 'G5' },
              { position: [0, 320, -7100], radius: 175, label: 'FINISH' },
            ],
          },
        ],
        timeLimitSec: 145,
        startAirborne: true,
        briefingDialogue: [],
        completionDialogue: [],
        failureConditions: 'Timer expires.',
        starThresholds: { oneStarScore: 1400, twoStarScore: 2100, threeStarScore: 2900 },
        rewards: { xp: 680, creditsOneStar: 110, creditsTwoStar: 210, creditsThreeStar: 340, firstClearBonusCredits: 100 },
      };
    }
    if (mode === 'survival') {
      return {
        id: `surv_${envId}`,
        missionNumber: 0,
        chapter: 1,
        chapterTitle: 'CUSTOM SURVIVAL',
        title: `Endurance // ${env.name}`,
        codename: 'SURVIVAL WAVE',
        mode: 'survival',
        environmentId: envId,
        weatherId,
        timeOfDayLabel: 'CONTESTED',
        allowedAircraft: 'all',
        recommendedAircraft: acId,
        difficulty: 'ACE',
        thumbnailPath: env.thumbnailPath,
        briefing: `Survive 80 seconds against persistent hostile interceptors over ${env.name}.`,
        objectiveSummary: 'Survive 80s Under Hostile Pressure',
        objectives: [{ id: 'sv_hold', type: 'survival', label: 'Survive Escalating Waves (80s)', targetCount: 80, holdDurationSec: 80 }],
        aiConfig: { enemyCount: 4, personality },
        timeLimitSec: 180,
        startAirborne: true,
        briefingDialogue: [{ speaker: 'CONTROL', text: 'Incoming bandits! Hold your airframe intact until extraction window!' }],
        completionDialogue: [{ speaker: 'CONTROL', text: 'Survival block complete!' }],
        failureConditions: 'Airframe destroyed.',
        starThresholds: { oneStarScore: 1600, twoStarScore: 2400, threeStarScore: 3200 },
        rewards: { xp: 850, creditsOneStar: 130, creditsTwoStar: 240, creditsThreeStar: 380, firstClearBonusCredits: 120 },
      };
    }
    // landing_challenges
    const landPad: [number, number, number] = env.hasCarrier ? [1600, 21, -1350] : env.airfieldPosition;
    const approachPos: [number, number, number] = env.hasCarrier ? [1600, 150, -2250] : [0, env.airfieldPosition[1] + 150, -1100];
    return {
      id: `land_${envId}`,
      missionNumber: 0,
      chapter: 1,
      chapterTitle: 'LANDING TRIAL',
      title: `Precision Approach // ${env.name}`,
      codename: env.hasCarrier ? 'CARRIER DECK TRAP' : 'RUNWAY APPROACH',
      mode: 'landing_challenges',
      environmentId: envId,
      weatherId,
      timeOfDayLabel: 'APPROACH',
      allowedAircraft: 'all',
      recommendedAircraft: acId,
      difficulty: 'VETERAN',
      thumbnailPath: env.thumbnailPath,
      briefing: `Clear approach gate, lower gear [G], and arrest smoothly onto the deck.`,
      objectiveSummary: 'Pass Approach Gate & Land Cleanly',
      objectives: [
        { id: 'ln_app', type: 'checkpoints', label: 'Final Approach Gate', targetCount: 1, waypoints: [{ position: approachPos, radius: 195, label: 'GLIDESLOPE' }] },
        { id: 'ln_td', type: 'landing', label: env.hasCarrier ? 'Carrier Deck Landing' : 'Runway Landing', targetCount: 1, waypoints: [{ position: landPad, radius: 340, label: 'TOUCHDOWN' }] },
      ],
      timeLimitSec: 195,
      startAirborne: true,
      briefingDialogue: [{ speaker: 'LSO', text: 'Call the ball! Gear down and watch speed on final.' }],
      completionDialogue: [{ speaker: 'LSO', text: 'Textbook touchdown confirmed!' }],
      failureConditions: 'Crash landing or timeout.',
      starThresholds: { oneStarScore: 1300, twoStarScore: 1950, threeStarScore: 2700 },
      rewards: { xp: 720, creditsOneStar: 120, creditsTwoStar: 220, creditsThreeStar: 350, firstClearBonusCredits: 100 },
    };
  }

  capturePhotoScreenshot(filterCss = 'none'): string {
    this.rendering.render();
    const srcCanvas = this.rendering.renderer.domElement;
    if (filterCss === 'none' || !filterCss) {
      return srcCanvas.toDataURL('image/png');
    }
    const out = document.createElement('canvas');
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
    const ctx = out.getContext('2d');
    if (!ctx) return srcCanvas.toDataURL('image/png');
    ctx.filter = filterCss;
    ctx.drawImage(srcCanvas, 0, 0);
    return out.toDataURL('image/png');
  }

  setPhotoExposure(val: number): void {
    this.rendering.setExposure(val);
  }

  setPhotoFov(fovDeg: number): void {
    this.cameraController.setBaseFov(fovDeg);
  }

  async restartCurrentSortie(): Promise<void> {
    if (!this.currentSortieParams) return;
    await this.startFlightSortie(this.currentSortieParams);
  }

  setWeather(weatherId: WeatherId): void {
    this.activeWeatherId = weatherId;
    this.weather.transitionToWeather(weatherId);
    void this.environment.applyWeatherHDRI(weatherId);
  }

  applySettings(next: UserSettings): void {
    this.settings = next;
    this.rendering.applyGraphicsSettings(next.graphics);
    this.weather.applyShadowResolution(next.graphics.shadowQuality);
    this.clouds.setQuality(next.graphics.cloudQuality);
    this.environment.applyGraphicsSettings(next.graphics);
    this.audio.applySettings(next.audio);
    this.input.updateSettings(next.controls);
    this.cameraController.setBaseFov(next.controls.fovDeg);
    void this.saveSystem.saveSettings(next);
    gameEvents.emit('settings:updated', { settings: next });
  }

  async selectHangarAircraft(id: AircraftId, liveryId?: string): Promise<void> {
    this.progression.selectAircraft(id, liveryId);
    if (this.sceneMode === 'hangar') {
      try {
        await this.hangar.showAircraft(
          id,
          liveryId ?? this.progression.data.selectedLiveries[id],
          this.settings.graphics
        );
      } catch (err) {
        if (err instanceof AircraftModelLoadError) {
          gameEvents.emit('asset:error', {
            title: 'AIRCRAFT 3D MODEL MISSING OR INVALID',
            message: err.message,
            path: err.glbPath,
          });
        }
        throw err;
      }
    }
    gameEvents.emit('aircraft:selected', {
      aircraftId: id,
      liveryId: liveryId ?? this.progression.data.selectedLiveries[id],
    });
  }

  private tryFirePulse(): void {
    const nearest = this.aiOpponents.getNearestAlive(this.physics.position);
    const assistTarget =
      this.bossController.active && (!nearest || this.bossController.pos.distanceToSquared(this.physics.position) < nearest.pos.distanceToSquared(this.physics.position))
        ? this.bossController.pos
        : nearest?.pos ?? null;
    const fired = this.combat.firePlayerPulse(
      this.physics.position,
      this.physics.quaternion,
      this.physics.speedMps,
      assistTarget
    );
    if (fired) {
      this.audio.playSfx('fire');
    }
  }

  private tryDeployFlares(): void {
    if (this.combat.tryDeployFlares(this.physics.position, this.physics.velocity, this.physics.quaternion)) {
      this.audio.playSfx('flare');
      gameEvents.emit('hud:notification', { text: 'DECOY FLARES DEPLOYED', tone: 'info' });
    }
  }

  private emitCombatHudTelemetry(): void {
    const nearest = this.aiOpponents.getNearestAlive(this.physics.position);
    let targetPos: THREE.Vector3 | null = null;
    let label = '';

    if (
      this.bossController.active &&
      (!nearest ||
        this.bossController.pos.distanceToSquared(this.physics.position) <
          nearest.pos.distanceToSquared(this.physics.position))
    ) {
      targetPos = this.bossController.pos;
      label = this.bossController.getStatus().name;
    } else if (nearest) {
      targetPos = nearest.pos;
      label = nearest.personality.toUpperCase();
    }

    let lockBox: { xPct: number; yPct: number; distanceM: number; locked: boolean; label: string } | null = null;
    let isLockedNow = false;

    if (targetPos) {
      const dist = targetPos.distanceTo(this.physics.position);
      if (dist < 4200) {
        this.lockProjTmp.copy(targetPos).project(this.cameraController.camera);
        if (this.lockProjTmp.z < 1) {
          const xPct = (this.lockProjTmp.x * 0.5 + 0.5) * 100;
          const yPct = (-this.lockProjTmp.y * 0.5 + 0.5) * 100;
          if (xPct >= -5 && xPct <= 105 && yPct >= -5 && yPct <= 105) {
            this.fwdTmp.set(0, 0, -1).applyQuaternion(this.physics.quaternion).normalize();
            const dirToTgt = targetPos.clone().sub(this.physics.position).normalize();
            isLockedNow = dist < 2400 && this.fwdTmp.dot(dirToTgt) > 0.93;
            lockBox = {
              xPct: THREE.MathUtils.clamp(xPct, 4, 96),
              yPct: THREE.MathUtils.clamp(yPct, 6, 94),
              distanceM: Math.round(dist),
              locked: isLockedNow,
              label,
            };
          }
        }
      }
    }

    if (isLockedNow && !this.lastLockActive) {
      this.audio.playSfx('lock');
    }
    this.lastLockActive = isLockedNow;

    const cs = this.combat.getHudCombatState();
    gameEvents.emit('combat:hud', {
      lockBox,
      incomingThreat: cs.incomingThreat,
      flareReady: cs.flareReady,
      flareCooldownSec: cs.flareCooldownSec,
      seekerReady: cs.seekerReady,
    });
  }

  private update(dt: number): void {
    this.elapsedTime += dt;

    if (this.sceneMode === 'hangar') {
      if (!this.pauseBackgroundRender) {
        this.hangar.update(dt, this.elapsedTime);
        this.rendering.render();
      }
      this.audio.updateFlightAudio(false, 0, 0, false, false, 0, true);
    } else if (this.sceneMode === 'flight') {
      if (!this.paused) {
        const axes = this.input.getFlightInputAxes();
        if (this.input.isActionHeld() && !this.photoMode) {
          this.tryFirePulse();
        }

        if (!this.photoMode) {
          const groundY = this.environment.getCollisionHeightAtScenePosition(
            this.physics.position.x,
            this.physics.position.z
          );
          const { isCrashed, landedCleanly } = this.physics.step(
            dt,
            axes,
            groundY,
            this.weather.current.turbulence,
            this.weather.current.windSpeed,
            () => {
              this.audio.playSfx('hit');
              gameEvents.emit('hud:notification', { text: 'TERRAIN IMPACT WARNING', tone: 'warn' });
            }
          );

          if (landedCleanly) {
            this.audio.playSfx('gear');
            gameEvents.emit('hud:notification', { text: 'TOUCHDOWN CONFIRMED', tone: 'success' });
          }

          if (isCrashed) {
            this.audio.playSfx('mission_fail');
            if (this.missions.activeMission) {
              this.missions.triggerCrashFailure();
            } else {
              void this.restartCurrentSortie();
            }
          }
        }

        // Floating-origin rebase check
        this.environment.terrain.checkAndApplyFloatingOrigin(this.physics.position, (dx, dz) => {
          this.physics.applyWorldShift(dx, dz);
          this.aircraftController.applyWorldShift(dx, dz);
          this.cameraController.applyWorldShift(dx, dz);
          this.environment.applyWorldShift(dx, dz);
          this.combat.applyWorldShift(dx, dz);
          this.aiOpponents.applyWorldShift(dx, dz);
          this.bossController.applyWorldShift(dx, dz);
          this.worldEvents.applyWorldShift(dx, dz);
          this.missions.applyWorldShift(dx, dz);
        });

        const acSpec = AIRCRAFT_CATALOG[this.progression.data.selectedAircraftId];
        const telemetry = this.physics.getTelemetry();
        const camGround = this.environment.getCollisionHeightAtScenePosition(
          this.cameraController.camera.position.x,
          this.cameraController.camera.position.z
        );

        this.cameraController.update(
          dt,
          this.elapsedTime,
          this.physics.position,
          this.physics.quaternion,
          acSpec,
          telemetry.speedKts,
          telemetry.boostActive,
          this.weather.current.turbulence,
          camGround,
          telemetry.onGround
        );

        const playerGround = this.environment.getCollisionHeightAtScenePosition(
          this.physics.position.x,
          this.physics.position.z
        );
        this.aircraftController.update(
          dt,
          this.elapsedTime,
          this.physics.position,
          this.physics.quaternion,
          axes,
          telemetry.throttle,
          telemetry.boostActive,
          telemetry.speedKts,
          telemetry.gForce,
          this.cameraController.camera.position,
          this.aircraftAssets,
          playerGround
        );

        this.weather.update(dt, this.cameraController.camera.position, this.physics.velocity);
        this.rendering.setExposure(this.weather.current.exposure);

        this.environment.update(
          this.elapsedTime,
          this.cameraController.camera.position,
          this.physics.position,
          this.weather.sunDirection,
          this.weather.current
        );

        this.clouds.update(
          this.elapsedTime,
          this.cameraController.camera.position,
          this.cameraController.camera.quaternion,
          this.environment.terrain.worldOriginOffset,
          this.weather.sunDirection,
          this.weather.current,
          this.weather.lightningFlash
        );

        if (this.bossController.active) {
          this.bossController.update(
            dt,
            this.elapsedTime,
            this.physics.position,
            this.cameraController.camera.position,
            this.combat,
            (x, z) => this.environment.getCollisionHeightAtScenePosition(x, z)
          );
          this.missions.setBossStatus(this.bossController.getStatus());
        }

        const bossTarget = this.bossController.getCombatTarget(this.combat);
        const extraTargets = bossTarget ? [bossTarget] : [];

        this.aiOpponents.update(
          dt,
          this.elapsedTime,
          this.physics.position,
          this.cameraController.camera.position,
          this.combat,
          this.settings.graphics,
          (x, z) => this.environment.getCollisionHeightAtScenePosition(x, z),
          () => {
            this.audio.playSfx('hit');
            this.missions.registerDroneNeutralized();
            gameEvents.emit('hud:notification', { text: 'TARGET NEUTRALIZED +420', tone: 'success' });
          },
          (dmg) => {
            this.physics.applyDamage(dmg);
            this.audio.playSfx('hit');
            gameEvents.emit('hud:notification', { text: `HULL HIT (-${dmg}%)`, tone: 'warn' });
          },
          extraTargets
        );

        this.worldEvents.update(
          dt,
          this.elapsedTime,
          this.physics.position,
          this.environment.terrain.worldOriginOffset,
          this.progression
        );

        const missionStatus = this.missions.update(
          dt,
          this.elapsedTime,
          this.physics.position,
          this.physics.onGround,
          this.physics.gearDown,
          telemetry.speedKts,
          this.aiOpponents,
          () => {
            this.audio.playSfx('checkpoint');
            gameEvents.emit('hud:notification', { text: 'WAYPOINT CLEARED', tone: 'success' });
          }
        );

        if (missionStatus.finished) {
          this.audio.playSfx(missionStatus.victory ? 'mission_win' : 'mission_fail');
          if (missionStatus.victory && this.missions.activeMission?.completionDialogue?.length) {
            this.dialogue.enqueueLines(this.missions.activeMission.completionDialogue);
          }
          this.paused = true;
          gameEvents.emit('mission:ended', { ...missionStatus });
        }

        this.mobileControls.syncThrottleDisplay(telemetry.throttle);
        this.audio.updateFlightAudio(
          true,
          telemetry.throttle,
          telemetry.speedKts,
          telemetry.boostActive,
          telemetry.onGround,
          this.weather.current.rainIntensity,
          false,
          acSpec.twinEngine
        );

        // Target lock-on screen projection & combat HUD sync
        this.emitCombatHudTelemetry();

        telemetry.aglM = Math.max(
          0,
          Math.round(
            this.physics.position.y -
              this.environment.getCollisionHeightAtScenePosition(
                this.physics.position.x,
                this.physics.position.z
              )
          )
        );
        gameEvents.emit('telemetry:update', telemetry);
        gameEvents.emit('mission:update', missionStatus);

        this.progression.recordFlightSample(dt, telemetry.speedKts, telemetry.altitudeM);
        this.statsSaveTimer += dt;
        if (this.statsSaveTimer > 6) {
          this.statsSaveTimer = 0;
          void this.saveSystem.savePlayerSave(this.progression.data);
        }
      } else {
        this.audio.updateFlightAudio(false, 0, 0, false, false, 0, false);
      }

      this.rendering.render();
    }

    if (this.sceneMode !== 'none') {
      const perf = this.perfMonitor.recordFrame(
        dt,
        this.rendering.renderer,
        this.rendering.getCurrentScale(),
        this.settings.graphics.dynamicResolution,
        this.rendering.activeBackend,
        (newScale) => this.rendering.setDynamicScale(newScale)
      );
      this.onPerformanceSample?.(perf);
    }
  }

  private handleResize = (): void => {
    syncViewportCssVars();
    const vv = window.visualViewport;
    const w = Math.max(1, Math.round(vv?.width ?? window.innerWidth));
    const h = Math.max(1, Math.round(vv?.height ?? window.innerHeight));
    this.rendering.resize(w, h);
    this.hangar.resize(w, h);
    this.cameraController.resize(w, h);
    this.mobileControls.refreshVisibility();
    this.onViewportChanged?.();
  };

  private handleOrientationChange = (): void => {
    this.handleResize();
    for (const id of this.orientationTimers) window.clearTimeout(id);
    this.orientationTimers = [
      window.setTimeout(this.handleResize, 150),
      window.setTimeout(this.handleResize, 360),
    ];
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      void this.audio.suspendForLifecycle();
    } else {
      void this.audio.resumeFromLifecycle();
      this.lastTimeMs = performance.now();
    }
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    for (const id of this.orientationTimers) window.clearTimeout(id);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    document.removeEventListener('fullscreenchange', this.handleResize);
    document.removeEventListener('webkitfullscreenchange', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.input.dispose();
    this.combat.dispose();
    this.aiOpponents.dispose();
    this.bossController.dispose();
    this.worldEvents.dispose();
    this.missions.dispose();
    this.environment.dispose();
    this.clouds.dispose(this.flightScene);
    this.weather.dispose(this.flightScene);
    this.audio.dispose();
    this.assets.disposeAll();
    this.rendering.dispose();
  }
}
