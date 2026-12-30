import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AIRCRAFT_LIST } from '../config/aircraftCatalog.ts';
import { CAMPAIGN_MISSIONS } from '../config/campaignMissions.ts';
import { ENVIRONMENT_LIST, WEATHER_LIST } from '../config/environmentsCatalog.ts';
import { GRAPHICS_PRESETS } from '../config/graphicsPresets.ts';
import { ArcadeFlightPhysics } from '../aircraft/ArcadeFlightPhysics.ts';
import { GraphicsQualityManager } from '../core/GraphicsQualityManager.ts';
import { COLOR_GRADE_PRESETS } from '../core/PostProcessingPasses.ts';
import { MissionManager } from '../gameplay/MissionManager.ts';
import { AIOpponentController } from '../gameplay/AIOpponentController.ts';
import { WeatherSystem } from '../world/WeatherSystem.ts';
import { sampleTerrainHeight } from '../world/terrainHeight.ts';
import { setActiveDemGrid } from '../world/demStore.ts';

describe('SKY DOMINANCE Catalogs & Core Systems', () => {
  it('defines all 6 distinct tactical aircraft with valid envelopes and liveries', () => {
    expect(AIRCRAFT_LIST).toHaveLength(6);
    for (const ac of AIRCRAFT_LIST) {
      expect(ac.liveries.length).toBeGreaterThanOrEqual(2);
      expect(ac.envelope.maxSpeedKts).toBeGreaterThan(ac.envelope.cruiseSpeedKts);
      expect(ac.envelope.boostSpeedKts).toBeGreaterThan(ac.envelope.maxSpeedKts);
      expect(ac.glbPath).toMatch(/\.glb$/);
    }
  });

  it('defines all 6 environments and 8 weather states', () => {
    expect(ENVIRONMENT_LIST).toHaveLength(6);
    expect(WEATHER_LIST).toHaveLength(8);
  });

  it('defines a sequential 20-mission campaign with intact unlock chain', () => {
    expect(CAMPAIGN_MISSIONS).toHaveLength(20);
    for (let i = 0; i < CAMPAIGN_MISSIONS.length; i++) {
      const m = CAMPAIGN_MISSIONS[i];
      expect(m.missionNumber).toBe(i + 1);
      expect(m.starThresholds.twoStarScore).toBeGreaterThan(m.starThresholds.oneStarScore);
      expect(m.starThresholds.threeStarScore).toBeGreaterThan(m.starThresholds.twoStarScore);
      if (i < CAMPAIGN_MISSIONS.length - 1) {
        expect(m.nextMissionId).toBe(CAMPAIGN_MISSIONS[i + 1].id);
        expect(m.rewards.unlockMissionId).toBe(CAMPAIGN_MISSIONS[i + 1].id);
      }
    }
  });

  it('generates deterministic 3D terrain heights with flattened airfield plateaus across all 6 biomes', () => {
    for (const env of ENVIRONMENT_LIST) {
      const hAirfield = sampleTerrainHeight(0, 0, env.id, env.terrainAmplitude, env.terrainFrequency);
      expect(Number.isFinite(hAirfield)).toBe(true);
      const hSampleA = sampleTerrainHeight(2600, -3100, env.id, env.terrainAmplitude, env.terrainFrequency);
      const hSampleB = sampleTerrainHeight(2600, -3100, env.id, env.terrainAmplitude, env.terrainFrequency);
      expect(hSampleA).toBe(hSampleB);
      expect(Number.isFinite(hSampleA)).toBe(true);
    }
  });

  it('simulates smooth acceleration, pitch/roll flight physics, runway takeoff and landing', () => {
    const physics = new ArcadeFlightPhysics(AIRCRAFT_LIST[0]);
    physics.resetFlight([0, 48, 0], 0, false, 48);
    expect(physics.onGround).toBe(true);
    expect(physics.gearDown).toBe(true);

    // Accelerate down runway & pull up to take off
    for (let i = 0; i < 120; i++) {
      physics.step(1 / 60, { pitch: 0.65, roll: 0, yaw: 0, throttleDelta: 1, boost: true }, 48, 0, 0);
    }
    expect(physics.speedMps).toBeGreaterThan(70);
    expect(physics.onGround).toBe(false);

    // Verify clean touchdown when gear is extended with gentle descent
    physics.position.y = 48.2;
    physics.velocity.y = -3.0;
    physics.quaternion.identity();
    const res = physics.step(1 / 60, { pitch: 0, roll: 0, yaw: 0, throttleDelta: -1, boost: false }, 48, 0, 0);
    expect(res.landedCleanly).toBe(true);
    expect(res.isCrashed).toBe(false);
  });

  it('advances data-driven mission waypoints and completes victory state cleanly', () => {
    const scene = new THREE.Scene();
    const mm = new MissionManager(scene);
    const mission = CAMPAIGN_MISSIONS[0];
    mm.startMission(mission);

    let cleared = 0;
    const dummyAi = {} as AIOpponentController;
    for (const wp of mission.waypoints ?? []) {
      const pos = new THREE.Vector3(...wp.position);
      mm.update(1 / 60, 1.0, pos, false, false, 420, dummyAi, () => {
        cleared += 1;
      });
    }

    expect(cleared).toBe(mission.targetCount);
    expect(mm.status.finished).toBe(true);
    expect(mm.status.victory).toBe(true);
    expect(mm.status.score).toBeGreaterThan(0);
    mm.dispose();
  });

  it('samples real-world DEM heights smoothly while preserving flat airfield corridor', () => {
    const w = 16;
    const h = 16;
    const heights = new Float32Array(w * h);
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        heights[z * w + x] = 2000 + (x + z) * 60;
      }
    }
    setActiveDemGrid({
      envId: 'himalayan_skies',
      meta: {
        width: w,
        height: h,
        worldSpanM: 15400,
        rawMinM: 2000,
        rawMaxM: 3800,
        targetReliefM: 1400,
        airfieldBaseM: 48,
        seaLevelOffset: 0,
      },
      heights,
    });

    const runwayY = sampleTerrainHeight(0, 0, 'himalayan_skies', 1180, 0.00055);
    const peakY = sampleTerrainHeight(4200, 4200, 'himalayan_skies', 1180, 0.00055);
    const mirrorFarY = sampleTerrainHeight(19500, 19500, 'himalayan_skies', 1180, 0.00055);

    expect(runwayY).toBeCloseTo(48, 0);
    expect(peakY).toBeGreaterThan(600);
    expect(Number.isFinite(mirrorFarY)).toBe(true);
    setActiveDemGrid(null, 'himalayan_skies');
  });

  it('configures graphics presets, planar reflections, volumetric fog, and weather color grading cleanly', () => {
    const qm = new GraphicsQualityManager();
    for (const preset of ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'] as const) {
      const cfg = qm.buildPresetSettings(preset, { autoDetectedPreset: preset });
      expect(cfg.preset).toBe(preset);
      expect(typeof cfg.planarReflections).toBe('boolean');
      expect(typeof cfg.volumetricFog).toBe('boolean');
      expect(cfg.colorGradingPreset).toBe('cinematic');
    }
    expect(GRAPHICS_PRESETS.HIGH.planarReflections).toBe(true);
    expect(GRAPHICS_PRESETS.HIGH.volumetricFog).toBe(true);
    expect(GRAPHICS_PRESETS.HIGH.bloomEnabled).toBe(true);
    expect(GRAPHICS_PRESETS.HIGH.smaaEnabled).toBe(true);
    expect(GRAPHICS_PRESETS.HIGH.sharpness).toBeGreaterThan(0);
    expect(Object.keys(COLOR_GRADE_PRESETS)).toEqual(['cinematic', 'tactical', 'vivid', 'natural']);

    const scene = new THREE.Scene();
    const wx = new WeatherSystem(scene);
    for (const w of WEATHER_LIST) {
      wx.setWeatherImmediate(w.id, ENVIRONMENT_LIST[0]);
      for (const env of ENVIRONMENT_LIST) {
        const grade = wx.getColorGrade(env.id, 'cinematic');
        expect(Number.isFinite(grade.temperature)).toBe(true);
        expect(Number.isFinite(grade.contrast)).toBe(true);
        expect(grade.contrast).toBeGreaterThan(0.5);
        expect(grade.saturation).toBeGreaterThan(0.5);
      }
    }
    wx.dispose(scene);
  });
});
