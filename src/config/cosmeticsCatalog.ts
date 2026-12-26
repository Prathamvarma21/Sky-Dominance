import type { EnvironmentId } from '../types/environment.ts';
import type { PilotRankId, UnlockableCosmetic } from '../types/save.ts';

export const PILOT_RANKS: { rank: PilotRankId; minXp: number; badgeCode: string }[] = [
  { rank: 'Cadet', minXp: 0, badgeCode: 'CDT' },
  { rank: 'Flight Officer', minXp: 1500, badgeCode: 'FLT' },
  { rank: 'Wingman', minXp: 4000, badgeCode: 'WNG' },
  { rank: 'Squadron Leader', minXp: 8500, badgeCode: 'SQL' },
  { rank: 'Commander', minXp: 14500, badgeCode: 'CMD' },
  { rank: 'Sky Ace', minXp: 22500, badgeCode: 'ACE' },
  { rank: 'Sky Legend', minXp: 32000, badgeCode: 'LGD' },
];

export const UNLOCKABLE_BADGES: UnlockableCosmetic[] = [
  {
    id: 'badge_horizont',
    name: 'Broken Horizon Crest',
    description: 'Task force insignia issued to Operation Broken Horizon aviators.',
    costCredits: 0,
    value: 'BRK-H',
  },
  {
    id: 'badge_glacier',
    name: 'Himalayan Talon',
    description: 'High-altitude alpine ridge squadron emblem.',
    costCredits: 350,
    value: 'HML-A',
  },
  {
    id: 'badge_carrier',
    name: 'Steel Deck Hook',
    description: 'Awarded to Pacific Horizon carrier approach specialists.',
    costCredits: 600,
    value: 'STL-H',
  },
  {
    id: 'badge_storm',
    name: 'Lightning Spear',
    description: 'All-weather storm penetration badge.',
    costCredits: 900,
    value: 'STM-X',
  },
  {
    id: 'badge_fortress',
    name: 'Leviathan Breaker',
    description: 'Elite heavy-boss interception commendation.',
    costCredits: 1400,
    value: 'LVN-1',
  },
  {
    id: 'badge_dominator',
    name: 'Sky Dominance Wings',
    description: 'Pinnacle squadron commander distinction.',
    costCredits: 2200,
    value: 'SKY-D',
  },
];

export const UNLOCKABLE_PHOTO_FILTERS: UnlockableCosmetic[] = [
  {
    id: 'filter_natural',
    name: 'Natural ACES',
    description: 'Standard photorealistic filmic color grading.',
    costCredits: 0,
    value: 'none',
  },
  {
    id: 'filter_golden',
    name: 'Golden Cinema',
    description: 'Warm sunset highlights with deep slate shadows.',
    costCredits: 250,
    value: 'sepia(0.24) contrast(1.08) saturate(1.18)',
  },
  {
    id: 'filter_teal',
    name: 'Stealth Steel',
    description: 'Crisp high-altitude aerospace contrast.',
    costCredits: 400,
    value: 'contrast(1.14) saturate(0.84) hue-rotate(-8deg)',
  },
  {
    id: 'filter_noir',
    name: 'Silver Monochrome',
    description: 'Archival gunmetal aviation photography.',
    costCredits: 550,
    value: 'grayscale(1) contrast(1.22)',
  },
  {
    id: 'filter_nvg',
    name: 'Recon Emerald',
    description: 'Low-light reconnaissance phosphor tone.',
    costCredits: 800,
    value: 'hue-rotate(85deg) saturate(1.45) contrast(1.15) brightness(1.06)',
  },
];

export const UNLOCKABLE_TRAILS: UnlockableCosmetic[] = [
  {
    id: 'trail_vapor',
    name: 'Pure Condensation',
    description: 'Natural ice-white wingtip aerodynamic vapor.',
    costCredits: 0,
    value: '#e6f1ff',
  },
  {
    id: 'trail_azure',
    name: 'Azure Ion Stream',
    description: 'Crisp high-altitude sky blue contrail tint.',
    costCredits: 300,
    value: '#43B8FF',
  },
  {
    id: 'trail_amber',
    name: 'Amber Sunflare',
    description: 'Aerobatic warm gold display smoke.',
    costCredits: 450,
    value: '#f59e0b',
  },
  {
    id: 'trail_crimson',
    name: 'Crimson Aggressor',
    description: 'Red-team demonstration wingtip ribbon.',
    costCredits: 650,
    value: '#ef4444',
  },
  {
    id: 'trail_emerald',
    name: 'Aurora Emerald',
    description: 'Emerald squadron smoke canister.',
    costCredits: 850,
    value: '#22c55e',
  },
  {
    id: 'trail_gold',
    name: 'Gold Sovereign',
    description: 'Ace championship gold vapor trails.',
    costCredits: 1400,
    value: '#fde047',
  },
];

export interface WorldLocationDef {
  id: string;
  name: string;
  environmentId: EnvironmentId;
  category: 'Airfield' | 'Carrier' | 'Industrial' | 'Beacon' | 'Harbor' | 'Landmark';
  position: [number, number];
  spawnAltitudeM: number;
  description: string;
  rewardCredits: number;
}

export const WORLD_LOCATIONS: WorldLocationDef[] = [
  {
    id: 'loc_himalayan_base',
    name: 'Himalayan Base Alpha',
    environmentId: 'himalayan_skies',
    category: 'Airfield',
    position: [0, 0],
    spawnAltitudeM: 320,
    description: 'High-altitude alpine airbase with main runway 09/27, control tower, and radar array.',
    rewardCredits: 100,
  },
  {
    id: 'loc_himalayan_relay',
    name: 'Summit Telecom Relay',
    environmentId: 'himalayan_skies',
    category: 'Beacon',
    position: [1350, -3400],
    spawnAltitudeM: 1250,
    description: 'High-elevation mountain transponder station overlooking the glacier gorge.',
    rewardCredits: 150,
  },
  {
    id: 'loc_desert_strip',
    name: 'Red Mesa Airfield',
    environmentId: 'desert_storm',
    category: 'Airfield',
    position: [0, 0],
    spawnAltitudeM: 280,
    description: 'Sandstone canyon tarmac and logistics aprons built into a dry plateau.',
    rewardCredits: 100,
  },
  {
    id: 'loc_desert_refinery',
    name: 'Canyon Industrial Plant',
    environmentId: 'desert_storm',
    category: 'Industrial',
    position: [-1450, -2600],
    spawnAltitudeM: 520,
    description: 'Heavy geothermal and fuel processing complex tucked behind red rock cliffs.',
    rewardCredits: 160,
  },
  {
    id: 'loc_pacific_atoll',
    name: 'Atoll Airfield',
    environmentId: 'pacific_horizon',
    category: 'Airfield',
    position: [0, 0],
    spawnAltitudeM: 240,
    description: 'Coastal coral runway with twin harbor approaches.',
    rewardCredits: 100,
  },
  {
    id: 'loc_pacific_carrier',
    name: 'CVN Steel Horizon',
    environmentId: 'pacific_horizon',
    category: 'Carrier',
    position: [1600, -1350],
    spawnAltitudeM: 280,
    description: 'Offshore heavy aircraft carrier battle group with landing deck.',
    rewardCredits: 220,
  },
  {
    id: 'loc_pacific_rig',
    name: 'Deepwater Rig Platform',
    environmentId: 'pacific_horizon',
    category: 'Industrial',
    position: [-1750, -2950],
    spawnAltitudeM: 320,
    description: 'Semi-submersible offshore platform patrolled by coast guard cutters.',
    rewardCredits: 180,
  },
  {
    id: 'loc_pacific_lighthouse',
    name: 'Reykjanes Sea Beacon',
    environmentId: 'pacific_horizon',
    category: 'Landmark',
    position: [720, 1450],
    spawnAltitudeM: 220,
    description: 'Coastal maritime lighthouse guiding shipping lanes past rocky reefs.',
    rewardCredits: 140,
  },
  {
    id: 'loc_midnight_port',
    name: 'Metropolis Harbor Airfield',
    environmentId: 'midnight_city',
    category: 'Airfield',
    position: [0, 0],
    spawnAltitudeM: 320,
    description: 'Illuminated metropolitan airport terminal & concrete coastal runway.',
    rewardCredits: 120,
  },
  {
    id: 'loc_midnight_bridge',
    name: 'Skyline Suspension Span',
    environmentId: 'midnight_city',
    category: 'Landmark',
    position: [1200, -2100],
    spawnAltitudeM: 360,
    description: 'Steel harbor suspension bridge connecting downtown high-rises.',
    rewardCredits: 180,
  },
  {
    id: 'loc_emerald_valley_field',
    name: 'Emerald Valley Station',
    environmentId: 'emerald_valley',
    category: 'Airfield',
    position: [0, 0],
    spawnAltitudeM: 300,
    description: 'Pine-bordered forest runway and radar observation station.',
    rewardCredits: 100,
  },
  {
    id: 'loc_thunder_peak_radar',
    name: 'Tempest Early Warning Radar',
    environmentId: 'thunder_skies',
    category: 'Beacon',
    position: [-1250, -2800],
    spawnAltitudeM: 920,
    description: 'Exposed storm-ridge radar outpost inside active thunderheads.',
    rewardCredits: 200,
  },
];
