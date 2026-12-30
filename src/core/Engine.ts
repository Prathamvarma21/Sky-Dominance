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
import { FictionalCombatSystem } from '../gameplay/FictionalCombatSystem.ts';
import { MissionManager } from '../gameplay/MissionManager.ts';
import { HangarScene } from '../hangar/HangarScene.ts';
import { InputManager } from '../input/InputManager.ts';
import { MobileControls } from '../input/MobileControls.ts';
import { ProgressionSystem } from '../persistence/ProgressionSystem.ts';
import { SaveSystem } from '../persistence/SaveSystem.ts';
import type { AircraftId } from '../types/aircraft.ts';
import type { EnvironmentId, WeatherId } from '../types/environment.ts';
import type { GameModeId, MissionDefinition } from '../types/mission.ts';
import type { UserSettings } from '../types/settings.ts';
import type { EngineSceneMode, PerformanceSnapshot } from '../types/state.ts';
import { CloudRenderingSystem } from '../world/CloudRenderingSystem.ts';
import { EnvironmentManager } from '../world/EnvironmentManager.ts';
import { WeatherSystem } from '../world/WeatherSystem.ts';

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
  public readonly missions: MissionManager;

  private rafId = 0;
  private lastTimeMs = performance.now();
  private elapsedTime = 0;
  private statsSaveTimer = 0;
  private hangarSunDir = new THREE.Vector3(-0.34, 0.42, -0.84).normalize();
  private hangarOriginOffset = new THREE.Vector3();
  private onPauseRequested?: () => void;
  private onPerformanceSample?: (perf: PerformanceSnapshot) => void;
  private onViewportChanged?: () => void;
  private orientationTimers: number[] = [];
  private currentSortieParams: {
    mode: GameModeId;
    mission: MissionDefinition | null;
    envId: EnvironmentId;
    weatherId: WeatherId;
    startAirborne: boolean;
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
    void this.loadRainDropletTexture(initialSettings.graphics.textureTier);
    this.combat = new FictionalCombatSystem(this.flightScene);
    this.aiOpponents = new AIOpponentController(this.flightScene, this.aircraftAssets);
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
      onPause: () => this.onPauseRequested?.(),
    });

    syncViewportCssVars();
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.addEventListener('resize', this.handleResize);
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
    this.combat.clear();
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
      await this.rendering.warmupScene(this.hangar.scene, this.hangar.camera);
    }
  }

  async startFlightSortie(params: {
    mode: GameModeId;
    mission: MissionDefinition | null;
    envId: EnvironmentId;
    weatherId: WeatherId;
    startAirborne: boolean;
  }): Promise<void> {
    this.currentSortieParams = params;
    this.sceneMode = 'flight';
    this.paused = false;
    this.photoMode = params.mode === 'photo_mode';
    this.activeMode = params.mode;
    this.activeEnvironmentId = params.envId;
    this.activeWeatherId = params.weatherId;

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

    const spawnPos = params.startAirborne ? envSpec.spawnPosition : envSpec.airfieldPosition;
    const heading = params.startAirborne ? envSpec.spawnHeadingRad : envSpec.airfieldHeadingRad;
    const groundY = this.environment.getCollisionHeightAtScenePosition(spawnPos[0], spawnPos[2]);

    this.physics.resetFlight(spawnPos, heading, params.startAirborne, groundY);
    this.cameraController.setMode(this.photoMode ? 'orbit' : 'chase');
    this.cameraController.snapToTarget(this.physics.position, this.physics.quaternion);

    this.combat.clear();
    this.aiOpponents.clear();
    this.missions.startMission(
      params.mission,
      params.mode === 'photo_mode'
        ? 'PHOTO MODE — ORBIT & CAPTURE'
        : `${envSpec.name.toUpperCase()} — FREE FLIGHT`
    );

    if (params.mission && params.mission.enemyCount > 0) {
      await this.aiOpponents.spawnWave(
        params.mission.enemyCount,
        this.physics.position,
        this.settings.graphics,
        params.mode === 'survival' ? 3 : 4
      );
    } else if (params.mode === 'arcade_dogfight' && !params.mission) {
      await this.aiOpponents.spawnWave(5, this.physics.position, this.settings.graphics, 3);
      this.missions.startMission({
        id: 'skirmish_custom',
        missionNumber: 0,
        title: 'Quick Dogfight',
        codename: 'ARCADE INTERCEPT',
        mode: 'arcade_dogfight',
        environmentId: params.envId,
        weatherId: params.weatherId,
        allowedAircraft: 'all',
        recommendedAircraft: acId,
        difficulty: 'VETERAN',
        thumbnailPath: envSpec.thumbnailPath,
        briefing: 'Neutralize 5 tactical adversary drones.',
        objectiveSummary: 'Neutralize 5 adversary drones',
        objectiveType: 'dogfight',
        timeLimitSec: 240,
        targetCount: 5,
        enemyCount: 5,
        startAirborne: true,
        starThresholds: { oneStarScore: 1500, twoStarScore: 2200, threeStarScore: 3000 },
        rewards: { xp: 750 },
      });
    }

    this.rendering.bindSceneAndCamera(this.flightScene, this.cameraController.camera);
    this.mobileControls.setVisible(!this.photoMode);
    await this.environment.whenReady(1800);
    // Warm up initial terrain ring & shaders once DEM is ready
    this.environment.update(
      0.016,
      this.elapsedTime,
      this.cameraController.camera.position,
      this.physics.position,
      this.weather.sunDirection,
      this.weather.current
    );
    await this.rendering.warmupScene(this.flightScene, this.cameraController.camera);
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

  private loadRainDropletTexture(tier: '1k' | '2k'): Promise<void> {
    return this.assets
      .loadTexture(`./assets/textures/pbr/water_droplets/${tier}/normal.png`, {
        repeat: true,
        srgb: false,
      })
      .then((tex) => {
        this.rendering.setRainDropletTexture(tex);
      })
      .catch(() => {
        // Fallback droplet texture stays active
      });
  }

  applySettings(next: UserSettings): void {
    this.settings = next;
    this.rendering.applyGraphicsSettings(next.graphics);
    this.hangar.applyGraphicsSettings(next.graphics);
    this.weather.applyShadowResolution(next.graphics.shadowQuality);
    this.clouds.setQuality(next.graphics.cloudQuality);
    this.environment.applyGraphicsSettings(next.graphics);
    void this.loadRainDropletTexture(next.graphics.textureTier);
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
    const fired = this.combat.firePlayerPulse(
      this.physics.position,
      this.physics.quaternion,
      this.physics.speedMps,
      nearest?.pos ?? null
    );
    if (fired) {
      this.audio.playSfx('fire');
    }
  }

  private update(dt: number): void {
    this.elapsedTime += dt;

    if (this.sceneMode === 'hangar') {
      if (!this.pauseBackgroundRender) {
        this.hangar.update(dt, this.elapsedTime);
        this.hangar.renderReflection(this.settings.graphics);
        this.rendering.setBloomProfile(0.42, 0.55, 1.02);
        const hangarSteps =
          this.settings.graphics.preset === 'ULTRA'
            ? 8
            : this.settings.graphics.preset === 'HIGH'
            ? 6
            : 5;
        this.rendering.updateVolumetricFog({
          camera: this.hangar.camera,
          worldOriginOffset: this.hangarOriginOffset,
          sunDirection: this.hangarSunDir,
          sunColor: [1.0, 0.88, 0.72],
          fogColor: [0.09, 0.12, 0.16],
          fogDensity: 0.0028,
          groundBaseY: 0.0,
          heightFalloff: 0.08,
          maxDist: 48,
          startDist: 2.5,
          elapsedTime: this.elapsedTime,
          windSpeed: 2.0,
          godRayIntensity: 0.35,
          isHangar: true,
          steps: hangarSteps,
        });
        this.rendering.updateColorGrade(this.hangar.getColorGrade(), 0, 0, this.elapsedTime);
        this.rendering.render();
      }
      this.audio.updateFlightAudio(false, 0, 0, false, false, 0, true);
    } else if (this.sceneMode === 'flight') {
      const envSpec = ENVIRONMENTS_CATALOG[this.activeEnvironmentId];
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
              this.missions.registerCrash('AIRCRAFT STRUCTURAL FAILURE');
              gameEvents.emit('mission:ended', { ...this.missions.status });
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
          this.weather.current.rainIntensity
        );

        this.weather.update(
          dt,
          this.cameraController.camera.position,
          this.physics.velocity,
          envSpec,
          telemetry.altitudeM
        );
        this.rendering.setExposure(this.weather.current.exposure);

        this.environment.update(
          dt,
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
          }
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
          false
        );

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

      this.environment.renderReflection(
        this.cameraController.camera,
        this.weather.current,
        (reflecting) => this.clouds.setReflectionSteps(reflecting)
      );
      this.rendering.setBloomProfile(0.46, 0.58, 1.04);
      const volSteps =
        this.settings.graphics.preset === 'ULTRA'
          ? 10
          : this.settings.graphics.preset === 'HIGH'
          ? 7
          : 5;
      this.rendering.updateVolumetricFog({
        camera: this.cameraController.camera,
        worldOriginOffset: this.environment.terrain.worldOriginOffset,
        sunDirection: this.weather.sunDirection,
        sunColor: this.weather.current.sunColor,
        fogColor: this.weather.current.fogColor,
        fogDensity: this.weather.current.fogDensity * 1.15,
        groundBaseY: Math.max(envSpec.waterLevel, envSpec.airfieldPosition[1] - 60),
        heightFalloff: 0.00145,
        maxDist: 9200,
        startDist: 85,
        elapsedTime: this.elapsedTime,
        windSpeed: this.weather.current.windSpeed,
        godRayIntensity:
          0.42 * (1 - this.weather.current.starIntensity * 0.7) * (1 - this.weather.current.cloudDarkness * 0.45),
        isHangar: false,
        steps: volSteps,
      });
      const speedFactor = THREE.MathUtils.clamp(this.physics.speedMps / 420, 0, 1);
      this.rendering.updateColorGrade(
        this.weather.getColorGrade(
          this.activeEnvironmentId,
          this.settings.graphics.colorGradingPreset
        ),
        this.weather.current.rainIntensity,
        speedFactor,
        this.elapsedTime
      );
      this.rendering.render();
    }

    if (this.sceneMode !== 'none' && !(this.sceneMode === 'hangar' && this.pauseBackgroundRender)) {
      const perf = this.perfMonitor.recordFrame(
        dt,
        this.rendering.renderer,
        this.rendering.getCurrentScale(),
        this.settings.graphics.dynamicResolution,
        this.rendering.activeBackend,
        (newScale) => this.rendering.setDynamicScale(newScale),
        this.settings.graphics.renderScale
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
    this.environment.resize(w, h);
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
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.input.dispose();
    this.combat.dispose();
    this.missions.dispose();
    this.hangar.dispose();
    this.environment.dispose();
    this.clouds.dispose(this.flightScene);
    this.weather.dispose(this.flightScene);
    this.audio.dispose();
    this.assets.disposeAll();
    this.rendering.dispose();
  }
}
