import type { AircraftId } from '../types/aircraft.ts';
import type { MissionDefinition, MissionRuntimeStatus } from '../types/mission.ts';
import type { PlayerSaveData } from '../types/save.ts';

export interface ComputedMissionReward {
  starsEarned: number;
  xpEarned: number;
  creditsEarned: number;
  firstClearBonusCredits: number;
  bossBonusCredits: number;
  unlockedMissionId?: string;
  unlockedAircraftId?: AircraftId;
}

export class RewardManager {
  computeAndApplyMissionReward(
    save: PlayerSaveData,
    mission: MissionDefinition | null,
    status: MissionRuntimeStatus,
    modeKey: string
  ): ComputedMissionReward {
    const prevHigh = save.highScoresByMode[modeKey] ?? 0;
    if (status.score > prevHigh) {
      save.highScoresByMode[modeKey] = status.score;
    }

    if (!mission || !status.victory) {
      const consolationXp = Math.round(status.score * 0.15);
      const consolationCredits = Math.min(80, Math.round(status.score * 0.03));
      save.xp += Math.max(0, consolationXp);
      save.credits += Math.max(0, consolationCredits);
      save.level = 1 + Math.floor(save.xp / 1000);
      return {
        starsEarned: 0,
        xpEarned: consolationXp,
        creditsEarned: consolationCredits,
        firstClearBonusCredits: 0,
        bossBonusCredits: 0,
      };
    }

    let starsEarned = 1;
    if (status.score >= mission.starThresholds.threeStarScore) starsEarned = 3;
    else if (status.score >= mission.starThresholds.twoStarScore) starsEarned = 2;

    const starCredits =
      starsEarned === 3
        ? mission.rewards.creditsThreeStar
        : starsEarned === 2
          ? mission.rewards.creditsTwoStar
          : mission.rewards.creditsOneStar;

    // Strict once-only first completion bonus check
    const alreadyGotFirstBonus = save.completedFirstClearBonuses.includes(mission.id);
    const firstClearBonusCredits = alreadyGotFirstBonus ? 0 : mission.rewards.firstClearBonusCredits;
    if (!alreadyGotFirstBonus && firstClearBonusCredits > 0) {
      save.completedFirstClearBonuses.push(mission.id);
    }

    const bossBonusCredits = mission.bossId ? (mission.rewards.bossBonusCredits ?? 500) : 0;

    const existing = save.missionRecords[mission.id];
    const isFirstMissionRecord = !existing?.completed;

    save.missionRecords[mission.id] = {
      missionId: mission.id,
      completed: true,
      stars: Math.max(existing?.stars ?? 0, starsEarned),
      bestScore: Math.max(existing?.bestScore ?? 0, status.score),
      bestTimeSec: existing
        ? Math.min(existing.bestTimeSec, Math.round(status.elapsedSec))
        : Math.round(status.elapsedSec),
    };

    if (isFirstMissionRecord) {
      save.stats.missionsCompleted += 1;
    }
    save.stats.targetsCleared += status.completedTargets;
    if (mission.objectives.some((o) => o.type === 'landing')) {
      save.stats.safeLandings += 1;
    }
    if (mission.bossId && isFirstMissionRecord) {
      save.stats.bossesDefeated += 1;
    }

    let unlockedMissionId: string | undefined;
    if (mission.rewards.unlockMissionId && !save.unlockedMissions.includes(mission.rewards.unlockMissionId)) {
      save.unlockedMissions.push(mission.rewards.unlockMissionId);
      unlockedMissionId = mission.rewards.unlockMissionId;
    }

    let unlockedAircraftId: AircraftId | undefined;
    if (mission.rewards.unlockAircraftId && !save.unlockedAircraft.includes(mission.rewards.unlockAircraftId)) {
      save.unlockedAircraft.push(mission.rewards.unlockAircraftId);
      unlockedAircraftId = mission.rewards.unlockAircraftId;
    }

    const xpEarned = mission.rewards.xp + starsEarned * 150;
    const creditsEarned = starCredits + firstClearBonusCredits + bossBonusCredits;

    save.xp += xpEarned;
    save.credits += creditsEarned;
    save.level = 1 + Math.floor(save.xp / 1000);

    return {
      starsEarned,
      xpEarned,
      creditsEarned,
      firstClearBonusCredits,
      bossBonusCredits,
      unlockedMissionId,
      unlockedAircraftId,
    };
  }
}
