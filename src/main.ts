import './ui/styles/main.css';
import { App } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { Engine } from './core/Engine.ts';
import { GraphicsQualityManager } from './core/GraphicsQualityManager.ts';
import { tryEnterMobileLandscape } from './core/mobileViewport.ts';
import { ProgressionSystem } from './persistence/ProgressionSystem.ts';
import { SaveSystem } from './persistence/SaveSystem.ts';
import { UIManager } from './ui/UIManager.ts';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui-root') as HTMLElement;

  const saveSystem = new SaveSystem();
  const [playerSave, storedSettings] = await Promise.all([
    saveSystem.loadPlayerSave(),
    saveSystem.loadSettings(),
  ]);

  // Auto-detect device graphics tier on first run
  const qm = new GraphicsQualityManager();
  const detected = qm.detectDevicePreset();
  if (!localStorage.getItem('user_settings_v1')) {
    storedSettings.graphics = qm.buildPresetSettings(detected);
  } else {
    storedSettings.graphics.autoDetectedPreset = detected;
  }

  const progression = new ProgressionSystem(playerSave, saveSystem);
  const engine = new Engine(canvas, storedSettings, progression, saveSystem);
  const ui = new UIManager(uiRoot, engine);

  // Configure native Android landscape orientation, status bar & lifecycle hooks
  await tryEnterMobileLandscape();
  try {
    await App.addListener('backButton', () => ui.handleHardwareBackButton());
    await App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) {
        void engine.audio.suspendForLifecycle();
        if (ui.currentRoute === 'gameplay') ui.togglePause(true);
      } else {
        void engine.audio.resumeFromLifecycle();
      }
    });
  } catch {
    // Non-native browser environment
  }

  engine.pauseBackgroundRender = true;
  engine.startLoop();

  // Preload essential startup assets (Selected Aircraft GLB & Hangar GLB + HDRI + PBR)
  ui.loader.setProgress(12, 'LOADING 3D HANGAR ENVIRONMENT');
  try {
    await engine.assets.loadGLB('./assets/models/hangar/hangar.glb');
    ui.loader.setProgress(38, 'LOADING HERO FIGHTER AIRFRAME');

    await engine.enterHangarMode(false).catch(() => {
      // AircraftModelLoadError event displays the asset error screen clearly once inside Hangar
    });
    ui.loader.setProgress(68, 'WARMING HDRI ATMOSPHERE & PBR TEXTURES');

    const tier = storedSettings.graphics.textureTier;
    await Promise.allSettled([
      engine.assets.loadHDRI('./assets/hdri/sunrise_sky.hdr'),
      engine.assets.loadTexture(`./assets/textures/pbr/rock/${tier}/albedo.jpg`, {
        repeat: true,
        srgb: true,
      }),
      engine.assets.loadTexture(`./assets/textures/pbr/snow/${tier}/albedo.jpg`, {
        repeat: true,
        srgb: true,
      }),
    ]);

    ui.loader.setProgress(92, 'CALIBRATING FLIGHT SYSTEMS');
    try {
      await SplashScreen.hide();
    } catch {
      // Browser environment
    }
    ui.loader.setProgress(100, 'READY FOR DEPLOYMENT');
  } catch (err) {
    console.error('Startup preload warning:', err);
    ui.loader.setProgress(100, 'READY FOR DEPLOYMENT');
  }
}

void bootstrap();
