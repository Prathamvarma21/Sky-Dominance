import * as THREE from 'three';
import type {
  BossStatus,
  GameModeId,
  MissionDefinition,
  MissionRuntimeStatus,
} from '../types/mission.ts';
import type { AIOpponentController } from './AIOpponentController.ts';
import { ObjectiveManager } from './ObjectiveManager.ts';
import { gameEvents } from '../core/EventBus.ts';

export class MissionManager {
  public activeMission: MissionDefinition | null = null;
  public activeMode: GameModeId = 'free_flight';

  public elapsedSec = 0;
  public score = 0;
  public finished = false;
  public victory = false;
  public failureReason: string | undefined;

  private objectives: ObjectiveManager;
  private startWaypointCount = 0;
  private bossStatus: BossStatus | null = null;

  constructor(private scene: THREE.Scene) {
    this.objectives = new ObjectiveManager(this.scene);
  }

  startMission(mission: MissionDefinition | null, mode: GameModeId): void {
    this.activeMission = mission;
    this.activeMode = mode;
    this.elapsedSec = 0;
    this.score = 0;
    this.finished = false;
    this.victory = false;
    this.failureReason = undefined;
    this.bossStatus = null;

    if (mission) {
      this.objectives.configure(mission);
      this.startWaypointCount = mission.objectives.reduce((sum, o) => sum + o.targetCount, 0);
    }
  }

  setBossStatus(status: BossStatus | null): void {
    this.bossStatus = status;
  }

  applyWorldShift(dx: number, dz: number): void {
    this.objectives.applyWorldShift(dx, dz);
  }

  registerDroneNeutralized(points = 420): void {
    this.score += points;
    if (this.objectives.registerEnemyNeutralized()) {
      gameEvents.emit('objective:completed', { label: 'Target Wave Progress', rewardScore: points });
    }
  }

  registerCollectibleBonus(points = 250): void {
    this.score += points;
  }

  triggerCrashFailure(): void {
    if (this.finished) return;
    this.finished = true;
    this.victory = false;
    this.failureReason = 'AIRFRAME LOST';
  }

  update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    onGround: boolean,
    gearDown: boolean,
    speedKts: number,
    aiOpponents: AIOpponentController,
    onStep?: () => void
  ): MissionRuntimeStatus {
    const mode = this.activeMode;
    const m = this.activeMission;

    if (!m || mode === 'free_flight' || mode === 'photo_mode') {
      this.elapsedSec += dt;
      return {
        missionId: m?.id ?? mode,
        completedTargets: 0,
        totalTargets: 0,
        elapsedSec: this.elapsedSec,
        remainingSec: 0,
        score: this.score,
        objectiveText:
          mode === 'photo_mode'
            ? 'PHOTO STUDIO — [P] OR PAUSE TO CAPTURE'
            : 'OPEN WORLD FREE FLIGHT — EXPLORE LANDMARKS & AIRSPACE',
        objectiveStates: [],
        activeWaypoint: null,
        distanceToTargetM: 0,
        limitedHud: false,
        noRestart: false,
        bossStatus: null,
        finished: false,
        victory: false,
      };
    }

    if (this.finished) {
      return {
        missionId: m.id,
        completedTargets: this.startWaypointCount,
        totalTargets: this.startWaypointCount,
        elapsedSec: this.elapsedSec,
        remainingSec: m.timeLimitSec > 0 ? Math.max(0, m.timeLimitSec - this.elapsedSec) : 0,
        score: this.score,
        objectiveText: this.victory ? 'MISSION COMPLETE' : `FAILED: ${this.failureReason ?? 'ABORTED'}`,
        objectiveStates: [],
        activeWaypoint: null,
        distanceToTargetM: 0,
        limitedHud: m.limitedHud,
        noRestart: m.noRestart,
        bossStatus: this.bossStatus,
        finished: true,
        victory: this.victory,
        failureReason: this.failureReason,
      };
    }

    this.elapsedSec += dt;

    // Passive score buildup for survival / battle endurance
    if (mode === 'survival') {
      this.score += Math.round(dt * 32);
    }

    const res = this.objectives.update(
      dt,
      elapsedTime,
      playerPos,
      onGround,
      gearDown,
      speedKts,
      aiOpponents,
      this.bossStatus,
      (sfx) => {
        if (sfx === 'checkpoint') {
          this.score += 320;
          onStep?.();
        } else if (sfx === 'collect') {
          this.score += 280;
          gameEvents.emit('audio:sfx', { type: 'collect' });
          gameEvents.emit('hud:notification', { text: 'AIRBORNE CACHE +280', tone: 'success' });
        } else if (sfx === 'beacon_ping') {
          gameEvents.emit('audio:sfx', { type: 'beacon_ping' });
        }
      }
    );

    for (const done of res.newlyCompleted) {
      this.score += done.scoreBonus;
      gameEvents.emit('objective:completed', {
        label: done.label,
        rewardScore: done.scoreBonus,
      });
    }

    if (res.failureReason) {
      this.finished = true;
      this.victory = false;
      this.failureReason = res.failureReason;
    } else if (res.allCompleted) {
      this.victory = true;
      this.finished = true;
      const timeBonus = m.timeLimitSec > 0 ? Math.round((m.timeLimitSec - this.elapsedSec) * 18) : 650;
      this.score += Math.max(250, timeBonus);
    } else if (m.timeLimitSec > 0 && this.elapsedSec >= m.timeLimitSec) {
      this.finished = true;
      this.victory = false;
      this.failureReason = 'TIME EXPIRED';
    }

    return {
      missionId: m.id,
      completedTargets: res.completedCount,
      totalTargets: res.totalCount,
      elapsedSec: this.elapsedSec,
      remainingSec: m.timeLimitSec > 0 ? Math.max(0, m.timeLimitSec - this.elapsedSec) : 0,
      score: this.score,
      objectiveText: res.activeLabel,
      objectiveStates: res.objectiveStates,
      activeWaypoint: res.activeWaypoint,
      distanceToTargetM: res.distanceToTargetM,
      beaconSignalStrength: res.beaconSignalStrength,
      limitedHud: m.limitedHud,
      noRestart: m.noRestart,
      bossStatus: this.bossStatus,
      finished: this.finished,
      victory: this.victory,
      failureReason: this.failureReason,
    };
  }

  dispose(): void {
    this.objectives.dispose();
  }
}
