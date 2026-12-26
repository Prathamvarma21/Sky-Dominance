import { AIRCRAFT_CATALOG } from '../config/aircraftCatalog.ts';
import type { AircraftId } from '../types/aircraft.ts';
import type { ChallengeDefinition, MissionDefinition, MissionRuntimeStatus } from '../types/mission.ts';
import type { PlayerSaveData } from '../types/save.ts';
import { AchievementManager } from './AchievementManager.ts';
import { EconomyManager } from './EconomyManager.ts';
import { RewardManager, type ComputedMissionReward } from './RewardManager.ts';
import type { SaveSystem } from './SaveSystem.ts';

export interface MissionResultSummary extends ComputedMissionReward {
  newlyUnlockedAchievements: string[];
}

export class ProgressionSystem {
  public data: PlayerSaveData;
  public readonly economy: EconomyManager;
  public readonly rewards: RewardManager;
  public readonly achievements: AchievementManager;

  constructor(initial: PlayerSaveData, private saveSystem: SaveSystem) {
    this.data = initial;
    this.economy = new EconomyManager(
      () => this.data,
      () => this.persist()
    );
    this.rewards = new RewardManager();
    this.achievements = new AchievementManager();
    this.syncRank();
  }

  private persist(): void {
    this.syncRank();
    void this.saveSystem.savePlayerSave(this.data);
  }

  private syncRank(): void {
    this.data.level = 1 + Math.floor(this.data.xp / 1000);
    this.data.rank = this.economy.computeRankForXp(this.data.xp);
  }

  getTotalStars(): number {
    return Object.values(this.data.missionRecords).reduce((sum, r) => sum + r.stars, 0);
  }

  isAircraftUnlocked(id: AircraftId): boolean {
    if (this.data.developerAllUnlocked) return true;
    return this.data.unlockedAircraft.includes(id) || AIRCRAFT_CATALOG[id].starterUnlocked;
  }

  setDeveloperAllUnlocked(enabled: boolean): void {
    this.data.developerAllUnlocked = enabled;
    this.persist();
  }

  isLiveryUnlocked(liveryId: string): boolean {
    if (this.data.developerAllUnlocked) return true;
    return this.data.unlockedLiveries.includes(liveryId);
  }

  isChallengeUnlocked(challenge: ChallengeDefinition): boolean {
    if (this.data.developerAllUnlocked || challenge.unlockCostCredits <= 0) return true;
    return this.data.unlockedChallenges.includes(challenge.id);
  }

  unlockAircraftWithCredits(id: AircraftId): boolean {
    if (this.isAircraftUnlocked(id)) return true;
    const ok = this.economy.purchaseAircraftWithCredits(id);
    if (ok) {
      this.achievements.evaluate(this.data);
      this.persist();
    }
    return ok;
  }

  unlockAircraftWithXp(id: AircraftId): boolean {
    if (this.isAircraftUnlocked(id)) return true;
    const spec = AIRCRAFT_CATALOG[id];
    if (this.data.xp < spec.unlockXp) return false;
    if (!this.data.unlockedAircraft.includes(id)) {
      this.data.unlockedAircraft.push(id);
    }
    this.achievements.evaluate(this.data);
    this.persist();
    return true;
  }

  unlockLiveryWithCredits(liveryId: string, costCredits: number): boolean {
    if (this.isLiveryUnlocked(liveryId)) return true;
    return this.economy.purchaseLiveryWithCredits(liveryId, costCredits);
  }

  unlockLiveryWithXp(liveryId: string, costXp: number): boolean {
    if (this.isLiveryUnlocked(liveryId)) return true;
    if (this.data.xp < costXp) return false;
    this.data.unlockedLiveries.push(liveryId);
    this.persist();
    return true;
  }

  selectAircraft(id: AircraftId, liveryId?: string): boolean {
    if (!this.isAircraftUnlocked(id)) return false;
    this.data.selectedAircraftId = id;
    if (liveryId && this.isLiveryUnlocked(liveryId)) {
      this.data.selectedLiveries[id] = liveryId;
    }
    this.persist();
    return true;
  }

  unlockChallenge(id: string, costCredits: number): boolean {
    return this.economy.purchaseChallenge(id, costCredits);
  }

  unlockBadge(badgeId: string, _cost?: number): boolean {
    return this.economy.purchaseBadge(badgeId);
  }

  equipBadge(badgeId: string): void {
    if (this.data.developerAllUnlocked || this.data.unlockedBadges.includes(badgeId)) {
      this.data.equippedBadgeId = badgeId;
      this.persist();
    }
  }

  unlockPhotoFilter(filterId: string, _cost?: number): boolean {
    return this.economy.purchasePhotoFilter(filterId);
  }

  unlockTrail(trailId: string, _cost?: number): boolean {
    return this.economy.purchaseTrail(trailId);
  }

  equipTrail(trailId: string): void {
    if (this.data.developerAllUnlocked || this.data.unlockedTrails.includes(trailId)) {
      this.data.equippedTrailId = trailId;
      this.persist();
    }
  }

  discoverLocation(locationId: string, rewardCredits: number): boolean {
    return this.recordLocationDiscovered(locationId, rewardCredits);
  }

  recordCollectible(creditsReward = 50, xpReward = 40): void {
    this.data.stats.collectiblesFound += 1;
    this.data.xp += xpReward;
    this.economy.addCredits(creditsReward);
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

  recordLocationDiscovered(locationId: string, rewardCredits: number): boolean {
    if (this.data.discoveredLocations.includes(locationId)) return false;
    this.data.discoveredLocations.push(locationId);
    this.economy.addCredits(rewardCredits);
    this.achievements.evaluate(this.data);
    this.persist();
    return true;
  }

  recordCollectiblePicked(): void {
    this.recordCollectible(50, 40);
  }

  recordMissionResult(
    mission: MissionDefinition | null,
    status: MissionRuntimeStatus,
    modeKey: string,
    challengeId?: string,
    isDailyChallenge?: boolean
  ): MissionResultSummary {
    const reward = this.rewards.computeAndApplyMissionReward(this.data, mission, status, modeKey);

    if (challengeId && status.victory) {
      const prev = this.data.challengeRecords[challengeId];
      this.data.challengeRecords[challengeId] = {
        challengeId,
        bestScore: Math.max(prev?.bestScore ?? 0, status.score),
        bestTimeSec: prev ? Math.min(prev.bestTimeSec, Math.round(status.elapsedSec)) : Math.round(status.elapsedSec),
        completions: (prev?.completions ?? 0) + 1,
      };
      if (isDailyChallenge) {
        const today = new Date().toISOString().slice(0, 10);
        if (!this.data.dailyChallengeCompletedDates.includes(today)) {
          this.data.dailyChallengeCompletedDates.push(today);
          this.economy.addCredits(250);
        }
      }
    }

    const newlyUnlockedAchievements = this.achievements.evaluate(this.data, mission, status);
    this.syncRank();
    void this.saveSystem.savePlayerSave(this.data);

    return {
      ...reward,
      newlyUnlockedAchievements,
    };
  }

  async resetAll(): Promise<void> {
    this.data = await this.saveSystem.resetPlayerSave();
  }
}
