import { ACHIEVEMENTS_CATALOG } from '../config/achievementsCatalog.ts';
import { AIRCRAFT_CATALOG } from '../config/aircraftCatalog.ts';
import type { AircraftId } from '../types/aircraft.ts';
import type { MissionDefinition, MissionRuntimeStatus } from '../types/mission.ts';
import type { PlayerSaveData } from '../types/save.ts';
import type { SaveSystem } from './SaveSystem.ts';

export class ProgressionSystem {
  public data: PlayerSaveData;

  constructor(initial: PlayerSaveData, private saveSystem: SaveSystem) {
    this.data = initial;
  }

  getTotalStars(): number {
    return Object.values(this.data.missionRecords).reduce((sum, r) => sum + r.stars, 0);
  }

  isAircraftUnlocked(id: AircraftId): boolean {
    return this.data.unlockedAircraft.includes(id) || AIRCRAFT_CATALOG[id].starterUnlocked;
  }

  isLiveryUnlocked(liveryId: string): boolean {
    return this.data.unlockedLiveries.includes(liveryId);
  }

  unlockAircraftWithXp(id: AircraftId): boolean {
    if (this.isAircraftUnlocked(id)) return true;
    const spec = AIRCRAFT_CATALOG[id];
    if (this.data.xp < spec.unlockXp) return false;
    this.data.unlockedAircraft.push(id);
    this.evaluateAchievements();
    void this.saveSystem.savePlayerSave(this.data);
    return true;
  }

  unlockLiveryWithXp(liveryId: string, costXp: number): boolean {
    if (this.isLiveryUnlocked(liveryId)) return true;
    if (this.data.xp < costXp) return false;
    this.data.unlockedLiveries.push(liveryId);
    void this.saveSystem.savePlayerSave(this.data);
    return true;
  }

  selectAircraft(id: AircraftId, liveryId?: string): void {
    if (!this.isAircraftUnlocked(id)) return;
    this.data.selectedAircraftId = id;
    if (liveryId && this.isLiveryUnlocked(liveryId)) {
      this.data.selectedLiveries[id] = liveryId;
    }
    void this.saveSystem.savePlayerSave(this.data);
  }

  recordFlightSample(dt: number, speedKts: number, altitudeM: number): void {
    this.data.stats.totalFlightTimeSec += dt;
    this.data.stats.totalDistanceKm += (speedKts * 0.514444 * dt) / 1000;
    if (speedKts > this.data.stats.maxSpeedKts) {
      this.data.stats.maxSpeedKts = Math.round(speedKts);
    }
    if (altitudeM > this.data.stats.maxAltitudeM) {
      this.data.stats.maxAltitudeM = Math.round(altitudeM);
    }
  }

  recordMissionResult(
    mission: MissionDefinition | null,
    status: MissionRuntimeStatus,
    modeKey: string
  ): { starsEarned: number; xpEarned: number; newlyUnlockedAchievements: string[] } {
    const prevHigh = this.data.highScoresByMode[modeKey] ?? 0;
    if (status.score > prevHigh) {
      this.data.highScoresByMode[modeKey] = status.score;
    }

    if (!mission || !status.victory) {
      const consolationXp = Math.round(status.score * 0.15);
      this.addXp(consolationXp);
      const newlyUnlocked = this.evaluateAchievements(mission, status);
      void this.saveSystem.savePlayerSave(this.data);
      return { starsEarned: 0, xpEarned: consolationXp, newlyUnlockedAchievements: newlyUnlocked };
    }

    let starsEarned = 1;
    if (status.score >= mission.starThresholds.threeStarScore) starsEarned = 3;
    else if (status.score >= mission.starThresholds.twoStarScore) starsEarned = 2;

    const existing = this.data.missionRecords[mission.id];
    this.data.missionRecords[mission.id] = {
      missionId: mission.id,
      completed: true,
      stars: Math.max(existing?.stars ?? 0, starsEarned),
      bestScore: Math.max(existing?.bestScore ?? 0, status.score),
      bestTimeSec: existing
        ? Math.min(existing.bestTimeSec, Math.round(status.elapsedSec))
        : Math.round(status.elapsedSec),
    };

    if (!existing?.completed) {
      this.data.stats.missionsCompleted += 1;
    }
    this.data.stats.targetsCleared += status.completedTargets;
    if (mission.objectiveType === 'landing') {
      this.data.stats.safeLandings += 1;
    }

    if (mission.rewards.unlockMissionId && !this.data.unlockedMissions.includes(mission.rewards.unlockMissionId)) {
      this.data.unlockedMissions.push(mission.rewards.unlockMissionId);
    }
    if (mission.rewards.unlockAircraftId && !this.data.unlockedAircraft.includes(mission.rewards.unlockAircraftId)) {
      this.data.unlockedAircraft.push(mission.rewards.unlockAircraftId);
    }

    const xpEarned = mission.rewards.xp + starsEarned * 150;
    this.addXp(xpEarned);

    const newlyUnlocked = this.evaluateAchievements(mission, status);
    void this.saveSystem.savePlayerSave(this.data);
    return { starsEarned, xpEarned, newlyUnlockedAchievements: newlyUnlocked };
  }

  private addXp(amount: number): void {
    this.data.xp += Math.max(0, amount);
    this.data.level = 1 + Math.floor(this.data.xp / 1000);
  }

  private evaluateAchievements(
    mission?: MissionDefinition | null,
    status?: MissionRuntimeStatus
  ): string[] {
    const unlockedNow: string[] = [];
    const grant = (id: string) => {
      if (this.data.unlockedAchievements.includes(id)) return;
      const def = ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
      this.data.unlockedAchievements.push(id);
      if (def) this.addXp(def.xpReward);
      unlockedNow.push(id);
    };

    if (this.data.stats.missionsCompleted >= 1) grant('first_sortie');
    if (this.data.stats.maxSpeedKts >= 890) grant('mach_breaker');
    if (this.data.stats.safeLandings >= 1) grant('grease_landing');
    if (this.data.stats.maxAltitudeM >= 1680) grant('himalayan_ace');
    if (mission?.weatherId === 'thunderstorm' && status?.victory) grant('storm_rider');
    if (this.data.unlockedAircraft.length >= 3) grant('fleet_commander');

    const threeStarCount = Object.values(this.data.missionRecords).filter((r) => r.stars >= 3).length;
    if (threeStarCount >= 5) grant('three_star_pilot');
    if (this.data.stats.missionsCompleted >= 20) grant('sky_dominator');

    return unlockedNow;
  }

  async resetAll(): Promise<void> {
    this.data = await this.saveSystem.resetPlayerSave();
  }
}
