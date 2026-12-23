import type { AircraftId } from './aircraft.ts';

export interface MissionProgressRecord {
  missionId: string;
  completed: boolean;
  stars: number; // 0..3
  bestScore: number;
  bestTimeSec: number;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  xpReward: number;
  iconCode: string;
}

export interface PlayerSaveData {
  version: number;
  callsign: string;
  xp: number;
  level: number;
  selectedAircraftId: AircraftId;
  selectedLiveries: Record<AircraftId, string>;
  unlockedAircraft: AircraftId[];
  unlockedLiveries: string[];
  unlockedMissions: string[];
  missionRecords: Record<string, MissionProgressRecord>;
  unlockedAchievements: string[];
  stats: {
    totalFlightTimeSec: number;
    totalDistanceKm: number;
    targetsCleared: number;
    missionsCompleted: number;
    safeLandings: number;
    maxSpeedKts: number;
    maxAltitudeM: number;
  };
  highScoresByMode: Record<string, number>;
  updatedAtIso: string;
}
