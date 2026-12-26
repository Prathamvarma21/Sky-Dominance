import { CAMPAIGN_MISSIONS } from '../config/campaignMissions.ts';
import type { MissionDefinition } from '../types/mission.ts';
import type { ProgressionSystem } from '../persistence/ProgressionSystem.ts';

export interface ChapterSummary {
  chapter: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  missions: MissionDefinition[];
  completedCount: number;
  starsEarned: number;
  maxStars: number;
}

export class CampaignManager {
  getAllMissions(): MissionDefinition[] {
    return CAMPAIGN_MISSIONS;
  }

  getMissionById(id: string): MissionDefinition | undefined {
    return CAMPAIGN_MISSIONS.find((m) => m.id === id);
  }

  getNextMission(currentMissionId: string): MissionDefinition | undefined {
    const cur = this.getMissionById(currentMissionId);
    if (!cur) return undefined;
    if (cur.nextMissionId) {
      return this.getMissionById(cur.nextMissionId);
    }
    const idx = CAMPAIGN_MISSIONS.findIndex((m) => m.id === currentMissionId);
    return idx >= 0 && idx + 1 < CAMPAIGN_MISSIONS.length ? CAMPAIGN_MISSIONS[idx + 1] : undefined;
  }

  getChapterSummaries(progression: ProgressionSystem): ChapterSummary[] {
    const chapterMap = new Map<1 | 2 | 3 | 4 | 5 | 6, MissionDefinition[]>();
    for (const m of CAMPAIGN_MISSIONS) {
      const list = chapterMap.get(m.chapter) ?? [];
      list.push(m);
      chapterMap.set(m.chapter, list);
    }

    const result: ChapterSummary[] = [];
    for (const [chapter, missions] of [...chapterMap.entries()].sort((a, b) => a[0] - b[0])) {
      let completedCount = 0;
      let starsEarned = 0;
      for (const m of missions) {
        const rec = progression.data.missionRecords[m.id];
        if (rec?.completed) completedCount++;
        starsEarned += rec?.stars ?? 0;
      }
      result.push({
        chapter,
        title: missions[0]?.chapterTitle ?? `Chapter ${chapter}`,
        missions,
        completedCount,
        starsEarned,
        maxStars: missions.length * 3,
      });
    }
    return result;
  }

  isMissionUnlocked(missionId: string, progression: ProgressionSystem): boolean {
    if (progression.data.developerAllUnlocked || missionId === 'm01') return true;
    return progression.data.unlockedMissions.includes(missionId);
  }
}
