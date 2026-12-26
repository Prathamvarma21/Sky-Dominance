export type AircraftId =
  | 'f22'
  | 'rafale'
  | 'su57'
  | 'f35'
  | 'tejas'
  | 'su30mki';

export interface AircraftLivery {
  id: string;
  name: string;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  metalness: number;
  roughness: number;
  unlockCostXp: number;
  unlockCostCredits: number;
}

export interface AircraftRatings {
  speed: number;          // 0..100
  handling: number;       // 0..100
  agility: number;        // 0..100
  acceleration: number;   // 0..100
  stability: number;      // 0..100
  energyCapacity: number; // 0..100
  durability: number;     // 0..100
  stealthIndex: number;   // 0..100
}

export interface FlightEnvelope {
  maxSpeedKts: number;
  cruiseSpeedKts: number;
  stallSpeedKts: number;
  boostSpeedKts: number;
  thrustAccel: number;
  boostAccel: number;
  pitchRate: number;      // rad/s
  rollRate: number;       // rad/s
  yawRate: number;        // rad/s
  liftCoeff: number;
  dragCoeff: number;
  massKg: number;
  energyDrainRate?: number;
  energyRechargeRate?: number;
}

export interface AircraftSpec {
  id: AircraftId;
  name: string;
  designation: string;
  role: string;
  countryTag: string;
  description: string;
  glbPath: string;
  referenceImage: string;
  unlockXp: number;
  unlockCostCredits: number;
  unlockMissionNumber: number;
  starterUnlocked: boolean;
  ratings: AircraftRatings;
  envelope: FlightEnvelope;
  liveries: AircraftLivery[];
  twinEngine: boolean;
  exhaustOffsets: [number, number, number][];
  wingtipOffsets: [number, number, number][];
  cockpitCameraOffset: [number, number, number];
  wingCameraOffset: [number, number, number];
}
