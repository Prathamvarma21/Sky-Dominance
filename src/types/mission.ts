import type { AircraftId } from './aircraft.ts';
import type { EnvironmentId, WeatherId } from './environment.ts';

export type GameModeId =
  | 'campaign'
  | 'sky_battle'
  | 'air_racing'
  | 'survival'
  | 'landing_challenges'
  | 'free_flight'
  | 'photo_mode';

export type ObjectiveType =
  | 'checkpoints'
  | 'reach_destination'
  | 'speed_band'
  | 'altitude_band'
  | 'timed_course'
  | 'collect_objects'
  | 'locate_beacons'
  | 'follow_ai'
  | 'escort_ai'
  | 'dogfight'
  | 'survival'
  | 'avoid_obstacles'
  | 'landing'
  | 'explore_location'
  | 'boss_battle';

export type AIPersonality =
  | 'rookie'
  | 'standard'
  | 'aggressive'
  | 'defensive'
  | 'elite'
  | 'wingman'
  | 'transport'
  | 'civilian';

export type BossId = 'iron_guardian' | 'leviathan' | 'the_last_ace';

export interface WaypointDef {
  position: [number, number, number];
  radius: number;
  label?: string;
}

export interface ObjectiveDefinition {
  id: string;
  type: ObjectiveType;
  label: string;
  targetCount: number;
  waypoints?: WaypointDef[];
  minSpeedKts?: number;
  maxSpeedKts?: number;
  minAltitudeM?: number;
  maxAltitudeM?: number;
  holdDurationSec?: number;
  enemyCount?: number;
  enemyPersonality?: AIPersonality;
  escortModel?: 'c18a' | 'atlas' | 'aeroplane';
  bossId?: BossId;
  locationId?: string;
  parallel?: boolean;
}

export interface RadioLine {
  speaker: string;
  text: string;
  delaySec?: number;
}

export interface BossStatus {
  bossId: BossId;
  name: string;
  subtitle: string;
  hp: number;
  maxHp: number;
  phase: number;
  maxPhases: number;
  active: boolean;
}

export interface MissionDefinition {
  id: string;
  missionNumber: number;
  chapter: 1 | 2 | 3 | 4 | 5 | 6;
  chapterTitle: string;
  title: string;
  codename: string;
  mode: GameModeId;
  environmentId: EnvironmentId;
  weatherId: WeatherId;
  timeOfDayLabel: string;
  allowedAircraft: AircraftId[] | 'all';
  recommendedAircraft: AircraftId;
  difficulty: 'CADET' | 'VETERAN' | 'ACE' | 'ELITE';
  thumbnailPath: string;
  briefing: string;
  objectiveSummary: string;
  objectives: ObjectiveDefinition[];
  timeLimitSec: number; // 0 = no limit
  startAirborne: boolean;
  startPositionOverride?: [number, number, number];
  startHeadingOverride?: number;
  startHealthPct?: number;
  limitedHud?: boolean;
  noRestart?: boolean;
  aiConfig?: {
    wingmanCount?: number;
    enemyCount?: number;
    personality?: AIPersonality;
    escortActive?: boolean;
  };
  bossId?: BossId;
  briefingDialogue: RadioLine[];
  completionDialogue: RadioLine[];
  failureConditions: string;
  starThresholds: {
    oneStarScore: number;
    twoStarScore: number;
    threeStarScore: number;
  };
  rewards: {
    xp: number;
    creditsOneStar: number;
    creditsTwoStar: number;
    creditsThreeStar: number;
    firstClearBonusCredits: number;
    bossBonusCredits?: number;
    unlockMissionId?: string;
    unlockAircraftId?: AircraftId;
  };
  nextMissionId?: string;
}

export interface ChallengeDefinition {
  id: string;
  number: number;
  title: string;
  category: string;
  description: string;
  environmentId: EnvironmentId;
  weatherId: WeatherId;
  mode: GameModeId;
  unlockCostCredits: number;
  missionTemplate: Omit<MissionDefinition, 'chapter' | 'chapterTitle' | 'missionNumber'>;
}

export interface ObjectiveRuntimeState {
  id: string;
  label: string;
  type: ObjectiveType;
  progress: number;
  target: number;
  completed: boolean;
  holdProgressSec?: number;
}

export interface MissionRuntimeStatus {
  missionId: string;
  completedTargets: number;
  totalTargets: number;
  elapsedSec: number;
  remainingSec: number;
  score: number;
  objectiveText: string;
  objectiveStates: ObjectiveRuntimeState[];
  activeWaypoint: [number, number, number] | null;
  distanceToTargetM: number;
  beaconSignalStrength?: number; // 0..1 for locate_beacons
  limitedHud?: boolean;
  noRestart?: boolean;
  bossStatus: BossStatus | null;
  finished: boolean;
  victory: boolean;
  failureReason?: string;
}
