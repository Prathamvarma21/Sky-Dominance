import type { AircraftId } from './aircraft.ts';
import type { EnvironmentId, WeatherId } from './environment.ts';

export type GameModeId =
  | 'free_flight'
  | 'campaign'
  | 'arcade_dogfight'
  | 'air_racing'
  | 'flight_training'
  | 'survival'
  | 'landing_challenges'
  | 'photo_mode';

export type MissionObjectiveType =
  | 'checkpoints'
  | 'dogfight'
  | 'survival'
  | 'landing'
  | 'recon_altitude'
  | 'rescue_beacon'
  | 'canyon_run';

export interface WaypointDef {
  position: [number, number, number];
  radius: number;
  label?: string;
}

export interface MissionDefinition {
  id: string;
  missionNumber: number;
  title: string;
  codename: string;
  mode: GameModeId;
  environmentId: EnvironmentId;
  weatherId: WeatherId;
  allowedAircraft: AircraftId[] | 'all';
  recommendedAircraft: AircraftId;
  difficulty: 'CADET' | 'VETERAN' | 'ACE' | 'ELITE';
  thumbnailPath: string;
  briefing: string;
  objectiveSummary: string;
  objectiveType: MissionObjectiveType;
  timeLimitSec: number; // 0 = no limit
  targetCount: number;
  enemyCount: number;
  waypoints?: WaypointDef[];
  startAirborne: boolean;
  starThresholds: {
    oneStarScore: number;
    twoStarScore: number;
    threeStarScore: number;
  };
  rewards: {
    xp: number;
    unlockMissionId?: string;
    unlockAircraftId?: AircraftId;
  };
  nextMissionId?: string;
}

export interface MissionRuntimeStatus {
  missionId: string;
  completedTargets: number;
  totalTargets: number;
  elapsedSec: number;
  remainingSec: number;
  score: number;
  objectiveText: string;
  activeWaypoint: [number, number, number] | null;
  distanceToTargetM: number;
  finished: boolean;
  victory: boolean;
  failureReason?: string;
}
