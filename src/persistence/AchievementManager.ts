import { ACHIEVEMENTS_CATALOG } from '../config/achievementsCatalog.ts';
import type { MissionDefinition, MissionRuntimeStatus } from '../types/mission.ts';
import type { PlayerSaveData } from '../types/save.ts';

export class AchievementManager {
  evaluate(
    save: PlayerSaveData,
    mission?: MissionDefinition | null,
    status?: MissionRuntimeStatus
  ): string[] {
    const unlockedNow: string[] = [];

    const grant = (id: string) => {
      if (save.unlockedAchievements.includes(id)) return;
      const def = ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
      save.unlockedAchievements.push(id);
      if (def) {
        save.xp += def.xpReward;
        save.credits += def.creditReward;
        save.level = 1 + Math.floor(save.xp / 1000);
      }
      unlockedNow.push(id);
    };

    if (save.stats.missionsCompleted >= 1) grant('first_sortie');
    if (save.stats.maxSpeedKts >= 890) grant('mach_breaker');
    if (save.stats.safeLandings >= 1) grant('grease_landing');
    if (save.stats.maxAltitudeM >= 1680) grant('himalayan_ace');
    if (mission?.weatherId === 'thunderstorm' && status?.victory) grant('storm_rider');
    if (mission?.bossId === 'iron_guardian' && status?.victory) grant('boss_iron_guardian');
    if (mission?.bossId === 'leviathan' && status?.victory) grant('boss_leviathan');
    if (save.unlockedAircraft.length >= 3) grant('fleet_commander');

    const threeStarCount = Object.values(save.missionRecords).filter((r) => r.stars >= 3).length;
    if (threeStarCount >= 5) grant('three_star_pilot');

    const completedChallenges = Object.values(save.challengeRecords).filter((c) => c.completions >= 1).length;
    if (completedChallenges >= 5) grant('challenger');

    if (save.discoveredLocations.length >= 5) grant('explorer');
    if (save.stats.missionsCompleted >= 30) grant('sky_dominator');

    return unlockedNow;
  }
}
