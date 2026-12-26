import { CHALLENGES_CATALOG } from '../config/challengesCatalog.ts';
import type { ProgressionSystem } from '../persistence/ProgressionSystem.ts';
import type { ChallengeDefinition, MissionDefinition } from '../types/mission.ts';

export class ChallengeManager {
  getAllChallenges(): ChallengeDefinition[] {
    return CHALLENGES_CATALOG;
  }

  getChallengeById(id: string): ChallengeDefinition | undefined {
    return CHALLENGES_CATALOG.find((c) => c.id === id);
  }

  getDailyChallengeDateKey(date = new Date()): string {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  getDailyChallenge(date = new Date()): {
    dateKey: string;
    challenge: ChallengeDefinition;
    missionDefinition: MissionDefinition;
    bonusCredits: number;
  } {
    const y = date.getUTCFullYear();
    const m = date.getUTCMonth() + 1;
    const d = date.getUTCDate();
    const seed = y * 372 + m * 31 + d;
    const idx = seed % CHALLENGES_CATALOG.length;
    const base = CHALLENGES_CATALOG[idx];
    const dateKey = this.getDailyChallengeDateKey(date);

    const cloned: MissionDefinition = {
      ...structuredClone(base.missionTemplate),
      id: `daily_${dateKey}`,
      chapter: 1,
      chapterTitle: `DAILY ROTATION // ${dateKey}`,
      missionNumber: 99,
      title: `DAILY: ${base.title}`,
      codename: `DAILY-${dateKey}`,
      rewards: {
        ...base.missionTemplate.rewards,
        xp: Math.round(base.missionTemplate.rewards.xp * 1.4),
        creditsOneStar: Math.round(base.missionTemplate.rewards.creditsOneStar * 1.5),
        creditsTwoStar: Math.round(base.missionTemplate.rewards.creditsTwoStar * 1.5),
        creditsThreeStar: Math.round(base.missionTemplate.rewards.creditsThreeStar * 1.5),
      },
    };

    return {
      dateKey,
      challenge: base,
      missionDefinition: cloned,
      bonusCredits: 250,
    };
  }

  isUnlocked(challenge: ChallengeDefinition, progression: ProgressionSystem): boolean {
    if (challenge.unlockCostCredits <= 0 || progression.data.developerAllUnlocked) return true;
    return progression.data.unlockedChallenges.includes(challenge.id);
  }

  toMissionDefinition(challenge: ChallengeDefinition): MissionDefinition {
    return {
      ...structuredClone(challenge.missionTemplate),
      chapter: 1,
      chapterTitle: `CHALLENGE // ${challenge.category}`,
      missionNumber: challenge.number,
    };
  }
}
