import type { AircraftId } from './aircraft.ts';

export type PilotRankId =
  | 'Cadet'
  | 'Flight Officer'
  | 'Wingman'
  | 'Squadron Leader'
  | 'Commander'
  | 'Sky Ace'
  | 'Sky Legend';

export interface MissionProgressRecord {
  missionId: string;
  completed: boolean;
  stars: number; // 0..3
  bestScore: number;
  bestTimeSec: number;
}

export interface ChallengeRecord {
  challengeId: string;
  bestScore: number;
  bestTimeSec: number;
  completions: number;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  xpReward: number;
  creditReward: number;
  iconCode: string;
}

export interface UnlockableCosmetic {
  id: string;
  name: string;
  description: string;
  costCredits: number;
  value: string;
}

export interface PlayerSaveData {
  version: number;
  callsign: string;
  xp: number;
  credits: number;
  level: number;
  rank: PilotRankId;
  selectedAircraftId: AircraftId;
  selectedLiveries: Record<AircraftId, string>;
  unlockedAircraft: AircraftId[];
  unlockedLiveries: string[];
  unlockedBadges: string[];
  equippedBadgeId: string;
  unlockedPhotoFilters: string[];
  unlockedTrails: string[];
  equippedTrailId: string;
  unlockedChallenges: string[];
  unlockedMissions: string[];
  completedFirstClearBonuses: string[];
  missionRecords: Record<string, MissionProgressRecord>;
  challengeRecords: Record<string, ChallengeRecord>;
  dailyChallengeCompletedDates: string[];
  discoveredLocations: string[];
  unlockedAchievements: string[];
  developerAllUnlocked: boolean;
  stats: {
    totalFlightTimeSec: number;
    totalDistanceKm: number;
    targetsCleared: number;
    missionsCompleted: number;
    safeLandings: number;
    maxSpeedKts: number;
    maxAltitudeM: number;
    bossesDefeated: number;
    collectiblesFound: number;
  };
  highScoresByMode: Record<string, number>;
  updatedAtIso: string;
}
