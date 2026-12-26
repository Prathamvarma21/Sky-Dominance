import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as THREE from 'three';
import { AIRCRAFT_LIST } from '../config/aircraftCatalog.ts';
import { CAMPAIGN_MISSIONS } from '../config/campaignMissions.ts';
import { CHALLENGES_CATALOG } from '../config/challengesCatalog.ts';
import { ENVIRONMENT_LIST, WEATHER_LIST } from '../config/environmentsCatalog.ts';
import { normalizeWorldGLB } from '../core/AssetManager.ts';
import { ArcadeFlightPhysics } from '../aircraft/ArcadeFlightPhysics.ts';
import { MissionManager } from '../gameplay/MissionManager.ts';
import { AIOpponentController } from '../gameplay/AIOpponentController.ts';
import { ChallengeManager } from '../gameplay/ChallengeManager.ts';
import { createInitialPlayerSave, migrateSaveRecord } from '../persistence/SaveSystem.ts';
import { RewardManager } from '../persistence/RewardManager.ts';
import { sampleTerrainHeight } from '../world/terrainHeight.ts';
import { setActiveDemGrid } from '../world/demStore.ts';

describe('SKY DOMINANCE Catalogs & Core Systems', () => {
  it('defines all 6 distinct aircraft with 10 liveries each and campaign unlock milestones', () => {
    expect(AIRCRAFT_LIST).toHaveLength(6);
    for (const ac of AIRCRAFT_LIST) {
      expect(ac.liveries).toHaveLength(10);
      expect(ac.envelope.maxSpeedKts).toBeGreaterThan(ac.envelope.cruiseSpeedKts);
      expect(ac.envelope.boostSpeedKts).toBeGreaterThan(ac.envelope.maxSpeedKts);
      expect(ac.glbPath).toMatch(/\.glb$/);
    }
    const starter = AIRCRAFT_LIST.find((a) => a.starterUnlocked);
    expect(starter?.id).toBe('tejas');
  });

  it('defines all 6 environments and 8 weather states', () => {
    expect(ENVIRONMENT_LIST).toHaveLength(6);
    expect(WEATHER_LIST).toHaveLength(8);
  });

  it('defines Operation Broken Horizon sequential 30-mission campaign across 6 chapters', () => {
    expect(CAMPAIGN_MISSIONS).toHaveLength(30);
    const chapters = new Set(CAMPAIGN_MISSIONS.map((m) => m.chapter));
    expect(chapters.size).toBe(6);

    for (let i = 0; i < CAMPAIGN_MISSIONS.length; i++) {
      const m = CAMPAIGN_MISSIONS[i];
      expect(m.missionNumber).toBe(i + 1);
      expect(m.objectives.length).toBeGreaterThanOrEqual(1);
      expect(m.starThresholds.twoStarScore).toBeGreaterThan(m.starThresholds.oneStarScore);
      expect(m.starThresholds.threeStarScore).toBeGreaterThan(m.starThresholds.twoStarScore);
      if (i < CAMPAIGN_MISSIONS.length - 1) {
        expect(m.nextMissionId).toBe(CAMPAIGN_MISSIONS[i + 1].id);
        expect(m.rewards.unlockMissionId).toBe(CAMPAIGN_MISSIONS[i + 1].id);
      }
    }

    expect(CAMPAIGN_MISSIONS[4].rewards.unlockAircraftId).toBe('rafale');
    expect(CAMPAIGN_MISSIONS[9].rewards.unlockAircraftId).toBe('su30mki');
    expect(CAMPAIGN_MISSIONS[14].bossId).toBe('iron_guardian');
    expect(CAMPAIGN_MISSIONS[14].rewards.unlockAircraftId).toBe('f35');
    expect(CAMPAIGN_MISSIONS[19].rewards.unlockAircraftId).toBe('su57');
    expect(CAMPAIGN_MISSIONS[24].bossId).toBe('leviathan');
    expect(CAMPAIGN_MISSIONS[24].rewards.unlockAircraftId).toBe('f22');
    expect(CAMPAIGN_MISSIONS[28].bossId).toBe('the_last_ace');
  });

  it('defines 15 challenges and deterministic date-seeded daily challenge', () => {
    expect(CHALLENGES_CATALOG).toHaveLength(15);
    const cm = new ChallengeManager();
    const dA = cm.getDailyChallenge(new Date('2026-12-26T00:00:00Z'));
    const dB = cm.getDailyChallenge(new Date('2026-12-26T18:00:00Z'));
    expect(dA.dateKey).toBe('2026-12-26');
    expect(dA.challenge.id).toBe(dB.challenge.id);
    expect(dA.bonusCredits).toBe(250);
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

  it('simulates smooth acceleration, runway takeoff, landing, and custom startHealthPct', () => {
    const physics = new ArcadeFlightPhysics(AIRCRAFT_LIST[4]); // Tejas
    physics.resetFlight([0, 48, 0], 0, false, 48, 45);
    expect(physics.onGround).toBe(true);
    expect(physics.gearDown).toBe(true);
    expect(physics.health).toBe(45);

    for (let i = 0; i < 120; i++) {
      physics.step(1 / 60, { pitch: 0.65, roll: 0, yaw: 0, throttleDelta: 1, boost: true }, 48, 0, 0);
    }
    expect(physics.speedMps).toBeGreaterThan(70);
    expect(physics.onGround).toBe(false);

    physics.position.y = 48.2;
    physics.velocity.y = -3.0;
    physics.quaternion.identity();
    const res = physics.step(1 / 60, { pitch: 0, roll: 0, yaw: 0, throttleDelta: -1, boost: false }, 48, 0, 0);
    expect(res.landedCleanly).toBe(true);
    expect(res.isCrashed).toBe(false);
  });

  it('advances sequential objectives cleanly through speed band and checkpoints to victory', () => {
    const scene = new THREE.Scene();
    const mm = new MissionManager(scene);
    const mission = CAMPAIGN_MISSIONS[0]; // M01: 6s speed_band -> 3 checkpoints
    mm.startMission(mission, 'campaign');

    let stepCount = 0;
    const dummyAi = {
      getNearestEnemyPosition: () => null,
      getFriendlyLeadPosition: () => null,
      isFriendlyEscortAlive: () => true,
    } as unknown as AIOpponentController;

    // Hold 320 kts for > 6 seconds to clear objective 1
    let status = mm.update(6.5, 6.5, new THREE.Vector3(0, 320, 0), false, false, 320, dummyAi, () => {
      stepCount += 1;
    });
    expect(status.finished).toBe(false);

    // Fly through all 3 checkpoints in objective 2
    for (const wp of mission.objectives[1].waypoints ?? []) {
      status = mm.update(0.2, 8.0, new THREE.Vector3(...wp.position), false, false, 320, dummyAi, () => {
        stepCount += 1;
      });
    }

    expect(stepCount).toBe(3);
    expect(status.finished).toBe(true);
    expect(status.victory).toBe(true);
    expect(status.score).toBeGreaterThan(0);
    mm.dispose();
  });

  it('grants first-completion bonus once only and migrates v1 saves safely to v2', () => {
    const migrated = migrateSaveRecord({
      callsign: 'VIPER-LEGACY',
      xp: 3200,
      selectedAircraftId: 'f22',
      unlockedMissions: ['m01', 'm02'],
      missionRecords: {
        m01: { missionId: 'm01', completed: true, stars: 3, bestScore: 2200, bestTimeSec: 90 },
      },
    });
    expect(migrated.version).toBe(2);
    expect(migrated.callsign).toBe('VIPER-LEGACY');
    expect(migrated.unlockedAircraft).toContain('f22');
    expect(migrated.unlockedMissions).toContain('m02');

    const save = createInitialPlayerSave();
    const rm = new RewardManager();
    const m = CAMPAIGN_MISSIONS[0];
    const mockWin = {
      missionId: m.id,
      completedTargets: 2,
      totalTargets: 2,
      elapsedSec: 75,
      remainingSec: 120,
      score: 4000,
      objectiveText: 'DONE',
      objectiveStates: [],
      activeWaypoint: null,
      distanceToTargetM: 0,
      bossStatus: null,
      finished: true,
      victory: true,
    };

    const first = rm.computeAndApplyMissionReward(save, m, mockWin, m.id);
    expect(first.firstClearBonusCredits).toBe(150);
    expect(first.starsEarned).toBe(3);

    const second = rm.computeAndApplyMissionReward(save, m, mockWin, m.id);
    expect(second.firstClearBonusCredits).toBe(0);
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
    expect(peakY).toBeGreaterThan(150);
    expect(Number.isFinite(mirrorFarY)).toBe(true);
    setActiveDemGrid(null);
  });

  it('validates all 33 glTF 2.0 GLB assets on disk and normalizes world orientations cleanly', () => {
    const modelsRoot = path.resolve(process.cwd(), 'public/assets/models');
    const glbFiles: string[] = [];
    const walk = (dir: string) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full);
        else if (ent.isFile() && ent.name.endsWith('.glb')) glbFiles.push(full);
      }
    };
    walk(modelsRoot);
    expect(glbFiles.length).toBeGreaterThanOrEqual(33);

    for (const filePath of glbFiles) {
      const buf = fs.readFileSync(filePath);
      expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
      expect(buf.readUInt32LE(4)).toBe(2);          // glTF v2
      const jsonLen = buf.readUInt32LE(12);
      const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
      expect(gltf.extensionsRequired ?? []).toEqual([]);
      expect((gltf.meshes ?? []).length).toBeGreaterThanOrEqual(1);
    }

    // Verify normalizeWorldGLB scales & aligns a +X hull rotated -90 deg cleanly onto Z and minY=0
    const mockHull = new THREE.Mesh(new THREE.BoxGeometry(15, 5, 3));
    const metrics = normalizeWorldGLB(mockHull, 150, { groundAtZero: true, rotationY: -Math.PI / 2 });
    expect(Math.round(metrics.size.z)).toBe(150);
    expect(Math.round(metrics.size.x)).toBe(30);
    expect(metrics.box.min.y).toBeCloseTo(0, 3);
  });
});
