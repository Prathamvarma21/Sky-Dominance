import type { AircraftId } from '../types/aircraft.ts';
import type { EnvironmentId, WeatherId } from '../types/environment.ts';
import type {
  BossId,
  MissionDefinition,
  ObjectiveDefinition,
  RadioLine,
} from '../types/mission.ts';

function stdRewards(
  xp: number,
  unlockMissionId?: string,
  unlockAircraftId?: AircraftId,
  bossBonusCredits = 0
): MissionDefinition['rewards'] {
  return {
    xp,
    creditsOneStar: 100,
    creditsTwoStar: 200,
    creditsThreeStar: 350,
    firstClearBonusCredits: 150,
    bossBonusCredits,
    unlockMissionId,
    unlockAircraftId,
  };
}

function makeCourse(
  prefix: string,
  points: [number, number, number][],
  radius = 160
): { position: [number, number, number]; radius: number; label: string }[] {
  return points.map((p, i) => ({
    position: p,
    radius,
    label: `${prefix} ${i + 1}`,
  }));
}

interface MissionSeed {
  num: number;
  chapter: 1 | 2 | 3 | 4 | 5 | 6;
  chapterTitle: string;
  title: string;
  codename: string;
  env: EnvironmentId;
  weather: WeatherId;
  timeOfDayLabel: string;
  rec: AircraftId;
  difficulty: MissionDefinition['difficulty'];
  thumb: string;
  briefing: string;
  summary: string;
  objectives: ObjectiveDefinition[];
  timeLimitSec: number;
  startAirborne: boolean;
  startHealthPct?: number;
  limitedHud?: boolean;
  noRestart?: boolean;
  aiConfig?: MissionDefinition['aiConfig'];
  bossId?: BossId;
  xp: number;
  unlockAircraftId?: AircraftId;
  bossBonusCredits?: number;
  failureConditions: string;
  briefingDialogue: RadioLine[];
  completionDialogue: RadioLine[];
  baseScore?: number;
}

const SEEDS: MissionSeed[] = [
  // ================= CHAPTER 1: THE BEGINNING =================
  {
    num: 1,
    chapter: 1,
    chapterTitle: 'CHAPTER 1: THE BEGINNING',
    title: 'First Wings',
    codename: 'OP HORIZON-01',
    env: 'himalayan_skies',
    weather: 'sunrise',
    timeOfDayLabel: 'DAWN // 06:10',
    rec: 'tejas',
    difficulty: 'CADET',
    thumb: './assets/campaign/first_wings.jpg',
    briefing:
      'Welcome to Task Force Horizon, Cadet. Launch from Himalayan Base Alpha, stabilize cruise thrust inside the speed corridor, and pass three alpine calibration gates.',
    summary: 'Takeoff, hold 240–420 kts cruise for 6s, clear 3 gates.',
    objectives: [
      {
        id: 'm01_speed',
        type: 'speed_band',
        label: 'Hold Cruise Speed 240–420 KTS (6s)',
        targetCount: 6,
        minSpeedKts: 240,
        maxSpeedKts: 420,
        holdDurationSec: 6,
      },
      {
        id: 'm01_gates',
        type: 'checkpoints',
        label: 'Clear Training Gates',
        targetCount: 3,
        waypoints: makeCourse('ALP', [
          [0, 320, -1100],
          [340, 540, -2400],
          [-180, 680, -3700],
        ], 190),
      },
    ],
    timeLimitSec: 210,
    startAirborne: false,
    xp: 450,
    failureConditions: 'Ground impact or timer expiry.',
    briefingDialogue: [
      { speaker: 'CONTROL', text: 'Rookie Horizon-01, runway clear. Apply throttle and check stick response.' },
      { speaker: 'INSTRUCTOR', text: 'Keep a steady cruise band, then thread the ridge markers.' },
    ],
    completionDialogue: [
      { speaker: 'INSTRUCTOR', text: 'Clean first sortie, Cadet. Your hands are steady on the Tejas.' },
    ],
  },
  {
    num: 2,
    chapter: 1,
    chapterTitle: 'CHAPTER 1: THE BEGINNING',
    title: 'Cleared for Takeoff',
    codename: 'OP HORIZON-02',
    env: 'emerald_valley',
    weather: 'clear',
    timeOfDayLabel: 'MORNING // 08:30',
    rec: 'tejas',
    difficulty: 'CADET',
    thumb: './assets/environments/emerald_valley.jpg',
    briefing:
      'Execute a full runway departure from Emerald Valley Station, retract gear cleanly, and navigate four valley departure gates.',
    summary: 'Runway departure and 4 valley departure gates.',
    objectives: [
      {
        id: 'm02_gates',
        type: 'checkpoints',
        label: 'Departure Corridor Gates',
        targetCount: 4,
        waypoints: makeCourse('DEP', [
          [0, 220, -900],
          [420, 420, -2050],
          [760, 620, -3250],
          [160, 540, -4550],
        ], 175),
      },
    ],
    timeLimitSec: 185,
    startAirborne: false,
    xp: 520,
    failureConditions: 'Airframe loss or departure timeout.',
    briefingDialogue: [
      { speaker: 'TOWER', text: 'Wind calm 040. Horizon-01, you are cleared for immediate takeoff.' },
    ],
    completionDialogue: [
      { speaker: 'TOWER', text: 'Departure trajectory verified. Transitioning you to low-level ridge ops.' },
    ],
  },
  {
    num: 3,
    chapter: 1,
    chapterTitle: 'CHAPTER 1: THE BEGINNING',
    title: 'Valley Run',
    codename: 'OP HORIZON-03',
    env: 'himalayan_skies',
    weather: 'clear',
    timeOfDayLabel: 'NOON // 11:45',
    rec: 'tejas',
    difficulty: 'CADET',
    thumb: './assets/campaign/valley_run.jpg',
    briefing:
      'Thread through the granite canyon corridor at low altitude to evade simulated long-range radar sweep.',
    summary: 'Fly through 5 steep alpine gorge checkpoints.',
    objectives: [
      {
        id: 'm03_canyon',
        type: 'checkpoints',
        label: 'Alpine Canyon Gates',
        targetCount: 5,
        waypoints: makeCourse('VLY', [
          [180, 420, -1200],
          [680, 520, -2500],
          [1100, 640, -3900],
          [620, 740, -5200],
          [-260, 820, -6400],
        ], 160),
      },
    ],
    timeLimitSec: 180,
    startAirborne: true,
    xp: 600,
    failureConditions: 'Collision with canyon cliffs or timeout.',
    briefingDialogue: [
      { speaker: 'AWACS', text: 'Keep tucked inside the gorge walls and ride every bank cleanly.' },
    ],
    completionDialogue: [
      { speaker: 'AWACS', text: 'Telemetry looks sharp—zero radar paint across the entire glacier pass.' },
    ],
  },
  {
    num: 4,
    chapter: 1,
    chapterTitle: 'CHAPTER 1: THE BEGINNING',
    title: 'Cloud Nine',
    codename: 'OP HORIZON-04',
    env: 'himalayan_skies',
    weather: 'overcast',
    timeOfDayLabel: 'AFTERNOON // 14:15',
    rec: 'tejas',
    difficulty: 'CADET',
    thumb: './assets/campaign/first_wings.jpg',
    briefing:
      'Climb above the heavy mountain overcast deck, maintain altitude inside upper cloud strata, and descend through exit gates.',
    summary: 'Hold altitude 1050–2100m for 8s and clear 3 cloud deck gates.',
    objectives: [
      {
        id: 'm04_alt',
        type: 'altitude_band',
        label: 'Maintain Cloud Deck Altitude 1050–2100m (8s)',
        targetCount: 8,
        minAltitudeM: 1050,
        maxAltitudeM: 2100,
        holdDurationSec: 8,
      },
      {
        id: 'm04_exit',
        type: 'checkpoints',
        label: 'Descent Exit Gates',
        targetCount: 3,
        waypoints: makeCourse('CLD', [
          [-320, 1250, -1700],
          [420, 920, -3200],
          [0, 520, -4500],
        ], 180),
      },
    ],
    timeLimitSec: 200,
    startAirborne: true,
    xp: 680,
    failureConditions: 'Airframe loss or instrument ceiling violation timeout.',
    briefingDialogue: [
      { speaker: 'WINGMAN', text: 'Ceiling is thick below 900m—push nose up into the clear stratum!' },
    ],
    completionDialogue: [
      { speaker: 'WINGMAN', text: 'Visual restored below the deck. Ready for live aggressor intercepts.' },
    ],
  },
  {
    num: 5,
    chapter: 1,
    chapterTitle: 'CHAPTER 1: THE BEGINNING',
    title: 'First Rival',
    codename: 'OP HORIZON-05',
    env: 'emerald_valley',
    weather: 'sunset',
    timeOfDayLabel: 'DUSK // 17:50',
    rec: 'tejas',
    difficulty: 'CADET',
    thumb: './assets/environments/emerald_valley.jpg',
    briefing:
      'Rogue interceptor drones entered the Emerald training box. Engage with your arc-pulse lock system to earn clearance for the Dassault Rafale.',
    summary: 'Neutralize 3 Rogue Interceptor Drones (Unlocks Rafale).',
    objectives: [
      {
        id: 'm05_dogfight',
        type: 'dogfight',
        label: 'Neutralize Rogue Interceptors',
        targetCount: 3,
        enemyCount: 3,
        enemyPersonality: 'rookie',
      },
    ],
    aiConfig: { enemyCount: 3, personality: 'rookie', wingmanCount: 1 },
    timeLimitSec: 220,
    startAirborne: true,
    xp: 850,
    unlockAircraftId: 'rafale',
    failureConditions: 'Airframe destroyed or airspace defense timer expires.',
    briefingDialogue: [
      { speaker: 'AWACS', text: 'Horizon-01, weapons free on simulation drones. Lead your target inside lock range!' },
    ],
    completionDialogue: [
      { speaker: 'COMMAND', text: 'All bogeys down! Dassault Rafale hangar clearance transferred to your callsign.' },
    ],
  },

  // ================= CHAPTER 2: INTO THE UNKNOWN =================
  {
    num: 6,
    chapter: 2,
    chapterTitle: 'CHAPTER 2: INTO THE UNKNOWN',
    title: 'Desert Rush',
    codename: 'OP UNKNOWN-06',
    env: 'desert_storm',
    weather: 'sunset',
    timeOfDayLabel: 'DUSK // 18:10',
    rec: 'rafale',
    difficulty: 'VETERAN',
    thumb: './assets/environments/desert_storm.jpg',
    briefing:
      'Race your newly cleared Rafale through six sandstone canyon checkpoints before the desert sand-front closes the gorge.',
    summary: 'Timed canyon race across 6 checkpoints in 150s.',
    objectives: [
      {
        id: 'm06_race',
        type: 'timed_course',
        label: 'Canyon Sprint Checkpoints',
        targetCount: 6,
        waypoints: makeCourse('RED', [
          [-240, 320, -1100],
          [-680, 410, -2300],
          [-920, 460, -3550],
          [-380, 380, -4750],
          [320, 490, -5900],
          [0, 340, -7000],
        ], 150),
      },
    ],
    timeLimitSec: 150,
    startAirborne: true,
    xp: 900,
    failureConditions: 'Timer expires before clearing gate 6.',
    briefingDialogue: [
      { speaker: 'CONTROL', text: 'Full afterburner authorized down Red Mesa Gorge. Watch your wing clearance!' },
    ],
    completionDialogue: [
      { speaker: 'CONTROL', text: 'Record sector split! Telemetry shows signal distortion south of the gorge.' },
    ],
  },
  {
    num: 7,
    chapter: 2,
    chapterTitle: 'CHAPTER 2: INTO THE UNKNOWN',
    title: 'Lost Signal',
    codename: 'OP UNKNOWN-07',
    env: 'desert_storm',
    weather: 'clear',
    timeOfDayLabel: 'MIDDAY // 12:20',
    rec: 'rafale',
    difficulty: 'VETERAN',
    thumb: './assets/environments/desert_storm.jpg',
    briefing:
      'Three reconnaissance transponders fell silent in the canyon wastes. Follow your HUD signal strength meter to pinpoint and recover each beacon.',
    summary: 'Triangulate and fly through 3 hidden signal beacons.',
    objectives: [
      {
        id: 'm07_beacons',
        type: 'locate_beacons',
        label: 'Pinpoint Hidden Signal Beacons',
        targetCount: 3,
        waypoints: makeCourse('SIG', [
          [-1200, 480, -1800],
          [-1450, 540, -2900],
          [1150, 620, -3400],
        ], 210),
      },
    ],
    timeLimitSec: 230,
    startAirborne: true,
    xp: 960,
    failureConditions: 'Battery exhaustion timer expired before recovering beacons.',
    briefingDialogue: [
      { speaker: 'AWACS', text: 'Beacons only broadcast short pings. Track the signal bars and audio pulse!' },
    ],
    completionDialogue: [
      { speaker: 'AWACS', text: 'All three black boxes downloaded. Someone jammed our convoy corridor!' },
    ],
  },
  {
    num: 8,
    chapter: 2,
    chapterTitle: 'CHAPTER 2: INTO THE UNKNOWN',
    title: 'Sky Escort',
    codename: 'OP UNKNOWN-08',
    env: 'emerald_valley',
    weather: 'clear',
    timeOfDayLabel: 'AFTERNOON // 15:00',
    rec: 'rafale',
    difficulty: 'VETERAN',
    thumb: './assets/environments/emerald_valley.jpg',
    briefing:
      'Skylord Heavy Transport is hauling radar components across Emerald Valley. Keep the transport intact while intercepting hostile raiders.',
    summary: 'Protect friendly transport (28s) and clear 3 interceptors.',
    objectives: [
      {
        id: 'm08_escort',
        type: 'escort_ai',
        label: 'Escort Friendly Transport',
        targetCount: 28,
        holdDurationSec: 28,
        escortModel: 'c18a',
        parallel: true,
      },
      {
        id: 'm08_clear',
        type: 'dogfight',
        label: 'Clear Escort Raiders',
        targetCount: 3,
        enemyCount: 3,
        enemyPersonality: 'standard',
      },
    ],
    aiConfig: { enemyCount: 3, personality: 'standard', escortActive: true },
    timeLimitSec: 220,
    startAirborne: true,
    xp: 1050,
    failureConditions: 'Friendly Skylord Transport lost or player destroyed.',
    briefingDialogue: [
      { speaker: 'SKYLORD-1', text: 'Horizon lead, our wing cameras spot bandits closing from two o’clock!' },
    ],
    completionDialogue: [
      { speaker: 'SKYLORD-1', text: 'Appreciate the cover, Horizon! We’re clear into the ocean relay.' },
    ],
  },
  {
    num: 9,
    chapter: 2,
    chapterTitle: 'CHAPTER 2: INTO THE UNKNOWN',
    title: 'Ocean Crossing',
    codename: 'OP UNKNOWN-09',
    env: 'pacific_horizon',
    weather: 'sunrise',
    timeOfDayLabel: 'DAWN // 06:40',
    rec: 'rafale',
    difficulty: 'VETERAN',
    thumb: './assets/environments/pacific_horizon.jpg',
    briefing:
      'Sweep low over the Pacific Horizon chain, collecting airborne supply buoys while navigating toward the carrier battle group sector.',
    summary: 'Collect 3 supply pods and reach 3 island approach gates.',
    objectives: [
      {
        id: 'm09_collect',
        type: 'collect_objects',
        label: 'Collect Supply Pods',
        targetCount: 3,
        waypoints: makeCourse('POD', [
          [420, 260, -1050],
          [-540, 280, -2100],
          [840, 260, -2600],
        ], 175),
        parallel: true,
      },
      {
        id: 'm09_route',
        type: 'checkpoints',
        label: 'Island Nav Checkpoints',
        targetCount: 3,
        waypoints: makeCourse('PAC', [
          [0, 340, -1200],
          [600, 360, -2500],
          [1300, 320, -1800],
        ], 190),
      },
    ],
    timeLimitSec: 220,
    startAirborne: true,
    xp: 1120,
    failureConditions: 'Ditching in ocean or supply timer expiry.',
    briefingDialogue: [
      { speaker: 'CARRIER ATC', text: 'CVN Steel Horizon is standing by offshore. Grab those drop pods en route.' },
    ],
    completionDialogue: [
      { speaker: 'CARRIER ATC', text: 'Pods secured and vector locked. Prepare for carrier deck qualification!' },
    ],
  },
  {
    num: 10,
    chapter: 2,
    chapterTitle: 'CHAPTER 2: INTO THE UNKNOWN',
    title: 'Steel Horizon',
    codename: 'OP UNKNOWN-10',
    env: 'pacific_horizon',
    weather: 'sunset',
    timeOfDayLabel: 'GOLDEN HOUR // 17:30',
    rec: 'rafale',
    difficulty: 'VETERAN',
    thumb: './assets/campaign/steel_horizon.jpg',
    briefing:
      'Execute a tactical approach and arrestor-wire carrier landing onto CVN Steel Horizon. Deploy landing gear [G] and cut throttle on touchdown.',
    summary: 'Line up carrier glideslope and land safely on CVN deck (Unlocks Su-30MKI).',
    objectives: [
      {
        id: 'm10_approach',
        type: 'checkpoints',
        label: 'Carrier Glideslope Gates',
        targetCount: 2,
        waypoints: makeCourse('GLIDE', [
          [1600, 260, -2950],
          [1600, 125, -2100],
        ], 185),
      },
      {
        id: 'm10_land',
        type: 'landing',
        label: 'Touchdown & Arrest on CVN Steel Horizon',
        targetCount: 1,
        waypoints: [{ position: [1600, 21, -1350], radius: 340, label: 'CARRIER DECK' }],
      },
    ],
    timeLimitSec: 210,
    startAirborne: true,
    xp: 1300,
    unlockAircraftId: 'su30mki',
    failureConditions: 'Deck overshoot crash or approach timeout.',
    briefingDialogue: [
      { speaker: 'LSO PADDLES', text: 'Call the ball, Horizon! Gear down early and watch your sink rate onto the stern.' },
    ],
    completionDialogue: [
      { speaker: 'LSO PADDLES', text: 'Wire Three caught! Outstanding trap—Sukhoi Su-30 MKI now assigned to your flight.' },
    ],
  },

  // ================= CHAPTER 3: RISING STORM =================
  {
    num: 11,
    chapter: 3,
    chapterTitle: 'CHAPTER 3: RISING STORM',
    title: 'Midnight Run',
    codename: 'OP STORM-11',
    env: 'midnight_city',
    weather: 'night',
    timeOfDayLabel: 'MIDNIGHT // 00:15',
    rec: 'su30mki',
    difficulty: 'VETERAN',
    thumb: './assets/campaign/midnight_run.jpg',
    briefing:
      'Infiltrate the neon-lit Metropolis harbor under cover of darkness without tripping downtown defense towers.',
    summary: 'Fly low through 5 nocturnal city harbor & skyline gates.',
    objectives: [
      {
        id: 'm11_city',
        type: 'checkpoints',
        label: 'Midnight Skyline Corridor',
        targetCount: 5,
        waypoints: makeCourse('MDN', [
          [380, 280, -1100],
          [1150, 320, -2100],
          [920, 410, -3300],
          [-240, 360, -4400],
          [-1100, 310, -5600],
        ], 155),
      },
    ],
    timeLimitSec: 175,
    startAirborne: true,
    xp: 1350,
    failureConditions: 'Tower impact or nocturnal extraction window closes.',
    briefingDialogue: [
      { speaker: 'INTEL', text: 'Harbor bridge lights ahead. Thread the suspension span cleanly and watch high-rises.' },
    ],
    completionDialogue: [
      { speaker: 'INTEL', text: 'Infiltration complete—enemy command net moving into Thunder Peaks.' },
    ],
  },
  {
    num: 12,
    chapter: 3,
    chapterTitle: 'CHAPTER 3: RISING STORM',
    title: 'Thunder Strike',
    codename: 'OP STORM-12',
    env: 'thunder_skies',
    weather: 'thunderstorm',
    timeOfDayLabel: 'SQUALL // 16:40',
    rec: 'su30mki',
    difficulty: 'VETERAN',
    thumb: './assets/campaign/thunder_strike.jpg',
    briefing:
      'Cross a violent electrical squall line while holding tactical dash speed and hitting storm reconnaissance markers.',
    summary: 'Maintain 320–560 kts for 10s while passing 4 storm gates.',
    objectives: [
      {
        id: 'm12_speed',
        type: 'speed_band',
        label: 'Maintain Storm Penetration Speed 320–560 KTS (10s)',
        targetCount: 10,
        minSpeedKts: 320,
        maxSpeedKts: 560,
        holdDurationSec: 10,
        parallel: true,
      },
      {
        id: 'm12_gates',
        type: 'checkpoints',
        label: 'Lightning Corridor Gates',
        targetCount: 4,
        waypoints: makeCourse('THN', [
          [-260, 560, -1300],
          [-980, 680, -2550],
          [-1250, 820, -3700],
          [-440, 740, -4900],
        ], 165),
      },
    ],
    timeLimitSec: 185,
    startAirborne: true,
    xp: 1420,
    failureConditions: 'Airframe stall/crash or squall cutoff timeout.',
    briefingDialogue: [
      { speaker: 'AWACS', text: 'Turbulence is severe—trust your flight vector and keep speed above stall!' },
    ],
    completionDialogue: [
      { speaker: 'AWACS', text: 'Weather radar confirms a hostile stealth wing hiding inside the cell!' },
    ],
  },
  {
    num: 13,
    chapter: 3,
    chapterTitle: 'CHAPTER 3: RISING STORM',
    title: 'Ghost Squadron',
    codename: 'OP STORM-13',
    env: 'thunder_skies',
    weather: 'rain',
    timeOfDayLabel: 'DUSK // 18:05',
    rec: 'su30mki',
    difficulty: 'ACE',
    thumb: './assets/environments/thunder_skies.jpg',
    briefing:
      'Engage an aggressive interceptor wing shielding a classified airborne command craft inside Thunder Skies.',
    summary: 'Eliminate 4 Defensive/Aggressive Ghost Squadron rivals.',
    objectives: [
      {
        id: 'm13_dogfight',
        type: 'dogfight',
        label: 'Defeat Ghost Squadron Rivals',
        targetCount: 4,
        enemyCount: 4,
        enemyPersonality: 'aggressive',
      },
    ],
    aiConfig: { enemyCount: 4, personality: 'aggressive', wingmanCount: 1 },
    timeLimitSec: 230,
    startAirborne: true,
    xp: 1500,
    failureConditions: 'Hull destroyed or engagement clock expires.',
    briefingDialogue: [
      { speaker: 'WINGMAN', text: 'Bandits break left through the rain curtains—watch your six!' },
    ],
    completionDialogue: [
      { speaker: 'AWACS', text: 'Ghost Squadron shattered, but a massive radar signature just lit up nearby!' },
    ],
  },
  {
    num: 14,
    chapter: 3,
    chapterTitle: 'CHAPTER 3: RISING STORM',
    title: 'Broken Wings',
    codename: 'OP STORM-14',
    env: 'himalayan_skies',
    weather: 'overcast',
    timeOfDayLabel: 'LATE PM // 16:55',
    rec: 'su30mki',
    difficulty: 'ACE',
    thumb: './assets/environments/himalayan_skies.jpg',
    briefing:
      'Lightning damaged your avionics over the northern glacier (Airframe starts at 45% integrity!). Follow the safe corridor back and land intact at Himalayan Base Alpha.',
    summary: 'Start at 45% hull, hit 2 safe pass gates, and land cleanly on runway.',
    objectives: [
      {
        id: 'm14_rtb',
        type: 'checkpoints',
        label: 'Safe Return Approach',
        targetCount: 2,
        waypoints: makeCourse('RTB', [
          [140, 460, 2200],
          [0, 190, 950],
        ], 200),
      },
      {
        id: 'm14_land',
        type: 'landing',
        label: 'Emergency Landing at Himalayan Base',
        targetCount: 1,
        waypoints: [{ position: [0, 48, 0], radius: 360, label: 'RUNWAY 09' }],
      },
    ],
    timeLimitSec: 210,
    startAirborne: true,
    startHealthPct: 45,
    xp: 1580,
    failureConditions: 'Airframe hull reaches zero or runway crash.',
    briefingDialogue: [
      { speaker: 'HORIZON-01', text: 'Hydraulic pressure dropping—hull at 45%! Limping home to Alpha!' },
      { speaker: 'TOWER', text: 'Crash crews rolled out. Keep your wings level and drop gear cleanly.' },
    ],
    completionDialogue: [
      { speaker: 'TOWER', text: 'Touchdown confirmed! Ground crew patching systems ahead of boss contact.' },
    ],
  },
  {
    num: 15,
    chapter: 3,
    chapterTitle: 'CHAPTER 3: RISING STORM',
    title: 'Iron Guardian',
    codename: 'BOSS // IRON GUARDIAN',
    env: 'thunder_skies',
    weather: 'thunderstorm',
    timeOfDayLabel: 'STORM ZERO // 19:00',
    rec: 'su30mki',
    difficulty: 'ACE',
    thumb: './assets/campaign/thunder_strike.jpg',
    briefing:
      'BOSS ENCOUNTER: IRON GUARDIAN — an experimental heavy autonomous wing carrier patrolling Thunder Skies. Break its dual defense phases and bring it down to unlock the F-35 Lightning II.',
    summary: 'Defeat Boss 01: IRON GUARDIAN (Unlocks F-35 Lightning II + 500 Cr Boss Bonus).',
    objectives: [
      {
        id: 'm15_boss',
        type: 'boss_battle',
        label: 'Destroy Boss: IRON GUARDIAN',
        targetCount: 100,
        bossId: 'iron_guardian',
      },
    ],
    bossId: 'iron_guardian',
    aiConfig: { enemyCount: 2, personality: 'defensive' },
    timeLimitSec: 260,
    startAirborne: true,
    xp: 2100,
    unlockAircraftId: 'f35',
    bossBonusCredits: 500,
    failureConditions: 'Player destroyed or Iron Guardian escapes perimeter.',
    briefingDialogue: [
      { speaker: 'AWACS', text: 'BOSS WARNING! Iron Guardian heavy UCAV platform entering sector—break its core shields!' },
    ],
    completionDialogue: [
      { speaker: 'COMMAND', text: 'Iron Guardian splashed! F-35 Lightning II hangar authorization approved!' },
    ],
  },

  // ================= CHAPTER 4: BEYOND THE LIMITS =================
  {
    num: 16,
    chapter: 4,
    chapterTitle: 'CHAPTER 4: BEYOND THE LIMITS',
    title: 'Frozen Horizon',
    codename: 'OP LIMITS-16',
    env: 'himalayan_skies',
    weather: 'clear',
    timeOfDayLabel: 'DAWN // 07:05',
    rec: 'f35',
    difficulty: 'ACE',
    thumb: './assets/campaign/valley_run.jpg',
    briefing:
      'Test the F-35 Lightning II along high-elevation glacier ridgelines before high-speed time trials begin.',
    summary: 'Clear 5 high-altitude snowy mountain gates.',
    objectives: [
      {
        id: 'm16_course',
        type: 'checkpoints',
        label: 'Glacier Ridge Gates',
        targetCount: 5,
        waypoints: makeCourse('ICE', [
          [-450, 950, -1350],
          [380, 1280, -2650],
          [1150, 1450, -3850],
          [420, 1650, -5200],
          [-640, 1280, -6500],
        ], 155),
      },
    ],
    timeLimitSec: 175,
    startAirborne: true,
    xp: 1650,
    failureConditions: 'Terrain impact or course timer expiration.',
    briefingDialogue: [
      { speaker: 'CONTROL', text: 'High altitude reduces lift density—use afterburner across the top ridge!' },
    ],
    completionDialogue: [
      { speaker: 'CONTROL', text: 'Zero airframe ice buildup. Ready for desert speed trials.' },
    ],
  },
  {
    num: 17,
    chapter: 4,
    chapterTitle: 'CHAPTER 4: BEYOND THE LIMITS',
    title: 'Against the Clock',
    codename: 'OP LIMITS-17',
    env: 'desert_storm',
    weather: 'clear',
    timeOfDayLabel: 'NOON // 13:15',
    rec: 'f35',
    difficulty: 'ACE',
    thumb: './assets/environments/desert_storm.jpg',
    briefing:
      'Push sustained supersonic agility across a tight desert timed race in under 125 seconds.',
    summary: 'Complete 5 timed canyon gates under 125s and stay supersonic/fast.',
    objectives: [
      {
        id: 'm17_speed',
        type: 'speed_band',
        label: 'Sustain High Speed 390–650 KTS (8s)',
        targetCount: 8,
        minSpeedKts: 390,
        maxSpeedKts: 650,
        holdDurationSec: 8,
        parallel: true,
      },
      {
        id: 'm17_race',
        type: 'timed_course',
        label: 'Time Trial Canyon Gates',
        targetCount: 5,
        waypoints: makeCourse('CLK', [
          [260, 310, -1100],
          [940, 420, -2400],
          [140, 360, -3700],
          [-680, 450, -5000],
          [-120, 340, -6400],
        ], 145),
      },
    ],
    timeLimitSec: 125,
    startAirborne: true,
    xp: 1720,
    failureConditions: 'Time limit 125s expires.',
    briefingDialogue: [
      { speaker: 'CONTROL', text: 'Clock is ticking, Horizon—keep throttle near 90%+ between gates!' },
    ],
    completionDialogue: [
      { speaker: 'CONTROL', text: 'With seconds to spare! Now brace for dense valley fog.' },
    ],
  },
  {
    num: 18,
    chapter: 4,
    chapterTitle: 'CHAPTER 4: BEYOND THE LIMITS',
    title: 'Into the Fog',
    codename: 'OP LIMITS-18',
    env: 'emerald_valley',
    weather: 'fog',
    timeOfDayLabel: 'MIST // 06:50',
    rec: 'f35',
    difficulty: 'ACE',
    thumb: './assets/environments/emerald_valley.jpg',
    briefing:
      'Visibility has collapsed across Emerald Valley. Rely on beacon audio pulses to locate two transponder gates, then touch down on the fog-shrouded runway.',
    summary: 'Locate 2 fog beacons and land safely at Emerald Valley Station.',
    objectives: [
      {
        id: 'm18_beacons',
        type: 'locate_beacons',
        label: 'Locate Fogged Approach Beacons',
        targetCount: 2,
        waypoints: makeCourse('FOG', [
          [-780, 380, -2100],
          [420, 260, -1100],
        ], 210),
      },
      {
        id: 'm18_land',
        type: 'landing',
        label: 'Instrument Runway Landing',
        targetCount: 1,
        waypoints: [{ position: [0, 34, 0], radius: 340, label: 'RUNWAY' }],
      },
    ],
    timeLimitSec: 225,
    startAirborne: true,
    xp: 1780,
    failureConditions: 'Tree ridge collision or missed approach timeout.',
    briefingDialogue: [
      { speaker: 'TOWER', text: 'Ceiling 90 meters in valley mist—trust your beacon tone and gear indicator.' },
    ],
    completionDialogue: [
      { speaker: 'TOWER', text: 'Clean rollout through zero-vis soup. Rescue beacon coming up offshore!' },
    ],
  },
  {
    num: 19,
    chapter: 4,
    chapterTitle: 'CHAPTER 4: BEYOND THE LIMITS',
    title: 'Sky Rescue',
    codename: 'OP LIMITS-19',
    env: 'pacific_horizon',
    weather: 'overcast',
    timeOfDayLabel: 'MORNING // 09:20',
    rec: 'f35',
    difficulty: 'ACE',
    thumb: './assets/environments/pacific_horizon.jpg',
    briefing:
      'Fly recon past the Reykjanes Sea Beacon to mark survivors, then recover four emergency rescue telemetry canisters drifting offshore.',
    summary: 'Overfly Sea Beacon Landmark and collect 4 airborne rescue buoys.',
    objectives: [
      {
        id: 'm19_explore',
        type: 'explore_location',
        label: 'Locate Reykjanes Sea Beacon',
        targetCount: 1,
        locationId: 'loc_pacific_lighthouse',
        parallel: true,
      },
      {
        id: 'm19_collect',
        type: 'collect_objects',
        label: 'Recover Rescue Telemetry Pods',
        targetCount: 4,
        waypoints: makeCourse('SAR', [
          [680, 230, 1200],
          [1100, 250, -350],
          [-640, 270, -1650],
          [-1350, 290, -2700],
        ], 185),
      },
    ],
    timeLimitSec: 230,
    startAirborne: true,
    xp: 1840,
    failureConditions: 'Mission timer expires before recovering rescue canisters.',
    briefingDialogue: [
      { speaker: 'COAST GUARD', text: 'Drop altitude over the lighthouse first—we’ve tagged the rescue drops!' },
    ],
    completionDialogue: [
      { speaker: 'COAST GUARD', text: 'All survivor coordinates confirmed! Coast guard chopper en route.' },
    ],
  },
  {
    num: 20,
    chapter: 4,
    chapterTitle: 'CHAPTER 4: BEYOND THE LIMITS',
    title: 'The Last Runway',
    codename: 'OP LIMITS-20',
    env: 'thunder_skies',
    weather: 'rain',
    timeOfDayLabel: 'STORM // 17:15',
    rec: 'f35',
    difficulty: 'ACE',
    thumb: './assets/environments/thunder_skies.jpg',
    briefing:
      'Guide your jet safely down wet crosswind rain onto the forward mountain runway to unlock the fifth-generation Sukhoi Su-57.',
    summary: 'Fly wet-weather approach path and land cleanly (Unlocks Su-57).',
    objectives: [
      {
        id: 'm20_approach',
        type: 'checkpoints',
        label: 'Crosswind Approach Pattern',
        targetCount: 2,
        waypoints: makeCourse('WET', [
          [180, 320, -2200],
          [40, 180, -1050],
        ], 180),
      },
      {
        id: 'm20_land',
        type: 'landing',
        label: 'Wet Runway Touchdown',
        targetCount: 1,
        waypoints: [{ position: [0, 44, 0], radius: 340, label: 'FORWARD AIRBASE' }],
      },
    ],
    timeLimitSec: 200,
    startAirborne: true,
    xp: 1950,
    unlockAircraftId: 'su57',
    failureConditions: 'Wet runway overrun crash or approach timeout.',
    briefingDialogue: [
      { speaker: 'TOWER', text: 'Runway surface flooded—reduce approach speed early and flare gently.' },
    ],
    completionDialogue: [
      { speaker: 'COMMAND', text: 'Textbooks will teach that trap! Sukhoi Su-57 flight keys unlocked.' },
    ],
  },

  // ================= CHAPTER 5: AIR SUPREMACY =================
  {
    num: 21,
    chapter: 5,
    chapterTitle: 'CHAPTER 5: AIR SUPREMACY',
    title: 'Rival Aces',
    codename: 'OP SUPREMACY-21',
    env: 'emerald_valley',
    weather: 'clear',
    timeOfDayLabel: 'AFTERNOON // 15:40',
    rec: 'su57',
    difficulty: 'ACE',
    thumb: './assets/environments/emerald_valley.jpg',
    briefing:
      'Take your newly cleared Su-57 into the sky supremacy championship against four defensive/elite rival demonstrators.',
    summary: 'Outfly and neutralize 4 Elite Rival Aces.',
    objectives: [
      {
        id: 'm21_dogfight',
        type: 'dogfight',
        label: 'Defeat Championship Rival Aces',
        targetCount: 4,
        enemyCount: 4,
        enemyPersonality: 'elite',
      },
    ],
    aiConfig: { enemyCount: 4, personality: 'elite', wingmanCount: 1 },
    timeLimitSec: 240,
    startAirborne: true,
    xp: 2050,
    failureConditions: 'Shot down by rival squadron or timer expiry.',
    briefingDialogue: [
      { speaker: 'REFEREE', text: 'Championship heat live! Watch defensive scissors from the elite flight.' },
    ],
    completionDialogue: [
      { speaker: 'REFEREE', text: 'Uncontested clean sweep! Next sector moves straight into Ocean Fury.' },
    ],
  },
  {
    num: 22,
    chapter: 5,
    chapterTitle: 'CHAPTER 5: AIR SUPREMACY',
    title: 'Ocean Fury',
    codename: 'OP SUPREMACY-22',
    env: 'pacific_horizon',
    weather: 'thunderstorm',
    timeOfDayLabel: 'GALE // 18:25',
    rec: 'su57',
    difficulty: 'ACE',
    thumb: './assets/environments/pacific_horizon.jpg',
    briefing:
      'Survive a fierce 65-second oceanic storm scramble while enemy raiders contest offshore airspace.',
    summary: 'Survive 65s over Pacific storm waters while neutralizing 2 interceptors.',
    objectives: [
      {
        id: 'm22_survive',
        type: 'survival',
        label: 'Survive Ocean Storm Scramble (65s)',
        targetCount: 65,
        holdDurationSec: 65,
        parallel: true,
      },
      {
        id: 'm22_clear',
        type: 'dogfight',
        label: 'Down Offshore Raiders',
        targetCount: 2,
        enemyCount: 2,
        enemyPersonality: 'aggressive',
      },
    ],
    aiConfig: { enemyCount: 3, personality: 'aggressive' },
    timeLimitSec: 185,
    startAirborne: true,
    xp: 2150,
    failureConditions: 'Airframe failure over open ocean.',
    briefingDialogue: [
      { speaker: 'CARRIER ATC', text: 'Gale gusts at 50 knots! Stay airborne and clear the deck perimeter!' },
    ],
    completionDialogue: [
      { speaker: 'CARRIER ATC', text: 'Sea lanes held clear. Watch out—power grid blackout hits the coast!' },
    ],
  },
  {
    num: 23,
    chapter: 5,
    chapterTitle: 'CHAPTER 5: AIR SUPREMACY',
    title: 'Blackout',
    codename: 'OP SUPREMACY-23',
    env: 'midnight_city',
    weather: 'night',
    timeOfDayLabel: 'BLACKOUT // 02:10',
    rec: 'su57',
    difficulty: 'ELITE',
    thumb: './assets/campaign/midnight_run.jpg',
    briefing:
      'EMP jamming disabled primary HUD overlays! Navigate visually by 3D guidance rings and pitch attitude with Limited HUD enabled, then land at Metropolis Harbor.',
    summary: 'Limited HUD: clear 3 night harbor gates and land safely.',
    objectives: [
      {
        id: 'm23_gates',
        type: 'checkpoints',
        label: 'Visual Blackout Gates',
        targetCount: 3,
        waypoints: makeCourse('BLK', [
          [750, 310, -1400],
          [1100, 360, -2400],
          [240, 190, -1100],
        ], 175),
      },
      {
        id: 'm23_land',
        type: 'landing',
        label: 'Manual Night Landing',
        targetCount: 1,
        waypoints: [{ position: [0, 12, 0], radius: 360, label: 'HARBOR RUNWAY' }],
      },
    ],
    limitedHud: true,
    timeLimitSec: 215,
    startAirborne: true,
    xp: 2250,
    failureConditions: 'Night obstacle strike or emergency approach timeout.',
    briefingDialogue: [
      { speaker: 'INTEL', text: 'HUD pitch ladder & speed tapes offline! Watch sky horizon and ring beacons!' },
    ],
    completionDialogue: [
      { speaker: 'INTEL', text: 'Remarkable airmanship! Avionics restored cleanly at wheel-stop.' },
    ],
  },
  {
    num: 24,
    chapter: 5,
    chapterTitle: 'CHAPTER 5: AIR SUPREMACY',
    title: 'Red Horizon',
    codename: 'OP SUPREMACY-24',
    env: 'desert_storm',
    weather: 'sunset',
    timeOfDayLabel: 'RED DUSK // 18:40',
    rec: 'su57',
    difficulty: 'ELITE',
    thumb: './assets/environments/desert_storm.jpg',
    briefing:
      'Multi-objective strike over Red Mesa: locate the desert industrial complex, neutralize three defenders, and scoop two high-altitude telemetry pods.',
    summary: 'Explore Industrial Plant + collect 2 pods + neutralize 3 defenders.',
    objectives: [
      {
        id: 'm24_plant',
        type: 'explore_location',
        label: 'Recon Canyon Industrial Plant',
        targetCount: 1,
        locationId: 'loc_desert_refinery',
        parallel: true,
      },
      {
        id: 'm24_pods',
        type: 'collect_objects',
        label: 'Acquire Telemetry Pods',
        targetCount: 2,
        waypoints: makeCourse('RED-P', [
          [-1250, 520, -2400],
          [320, 480, -3200],
        ], 195),
        parallel: true,
      },
      {
        id: 'm24_combat',
        type: 'dogfight',
        label: 'Clear Refinery Interceptors',
        targetCount: 3,
        enemyCount: 3,
        enemyPersonality: 'aggressive',
      },
    ],
    aiConfig: { enemyCount: 3, personality: 'aggressive' },
    timeLimitSec: 250,
    startAirborne: true,
    xp: 2350,
    failureConditions: 'Shot down or operational clock expires.',
    briefingDialogue: [
      { speaker: 'AWACS', text: 'Multiple objectives active—sweeps, pods, and refinery defenders. Stay sharp!' },
    ],
    completionDialogue: [
      { speaker: 'AWACS', text: 'Telemetry reveals a flying fortress lifting off over Pacific Sector!' },
    ],
  },
  {
    num: 25,
    chapter: 5,
    chapterTitle: 'CHAPTER 5: AIR SUPREMACY',
    title: 'Leviathan',
    codename: 'BOSS // LEVIATHAN',
    env: 'pacific_horizon',
    weather: 'sunset',
    timeOfDayLabel: 'DUSK // 18:15',
    rec: 'su57',
    difficulty: 'ELITE',
    thumb: './assets/campaign/leviathan.jpg',
    briefing:
      'BOSS ENCOUNTER: LEVIATHAN — a massive heavy flying fortress dominating the Pacific airspace. Strip its outer escort layers and break all three hull phases to earn the flagship F-22 Raptor.',
    summary: 'Defeat Boss 02: LEVIATHAN Flying Fortress (Unlocks F-22 Raptor + 500 Cr).',
    objectives: [
      {
        id: 'm25_boss',
        type: 'boss_battle',
        label: 'Destroy Boss: LEVIATHAN',
        targetCount: 100,
        bossId: 'leviathan',
      },
    ],
    bossId: 'leviathan',
    aiConfig: { enemyCount: 2, personality: 'defensive' },
    timeLimitSec: 290,
    startAirborne: true,
    xp: 2800,
    unlockAircraftId: 'f22',
    bossBonusCredits: 500,
    failureConditions: 'Player destroyed or Leviathan clears perimeter.',
    briefingDialogue: [
      { speaker: 'CARRIER ATC', text: 'All hands! LEVIATHAN colossal flying fortress airborne at angels six!' },
      { speaker: 'HORIZON-01', text: 'Locked in. Breaking into attack run!' },
    ],
    completionDialogue: [
      { speaker: 'COMMAND', text: 'LEVIATHAN IS DOWN! Flagship F-22 Raptor released to Horizon-01!' },
    ],
  },

  // ================= CHAPTER 6: SKY DOMINANCE =================
  {
    num: 26,
    chapter: 6,
    chapterTitle: 'CHAPTER 6: SKY DOMINANCE',
    title: 'Elite Squadron',
    codename: 'OP DOMINANCE-26',
    env: 'himalayan_skies',
    weather: 'clear',
    timeOfDayLabel: 'MORNING // 08:45',
    rec: 'f22',
    difficulty: 'ELITE',
    thumb: './assets/environments/himalayan_skies.jpg',
    briefing:
      'Command your F-22 Raptor in formation, hold wingman proximity along the glacier ridge, then sweep five elite enemy aces from the sky.',
    summary: 'Fly formation with wingman (10s) then clear 5 Elite Squadron aces.',
    objectives: [
      {
        id: 'm26_form',
        type: 'follow_ai',
        label: 'Hold Wingman Formation (10s)',
        targetCount: 10,
        holdDurationSec: 10,
      },
      {
        id: 'm26_dogfight',
        type: 'dogfight',
        label: 'Sweep Elite Squadron',
        targetCount: 5,
        enemyCount: 5,
        enemyPersonality: 'elite',
      },
    ],
    aiConfig: { wingmanCount: 1, enemyCount: 5, personality: 'elite' },
    timeLimitSec: 265,
    startAirborne: true,
    xp: 2900,
    failureConditions: 'Shot down or formation/combat timer expires.',
    briefingDialogue: [
      { speaker: 'WINGMAN-2', text: 'On your wing, Lead! Keep tight formation until merge!' },
    ],
    completionDialogue: [
      { speaker: 'WINGMAN-2', text: 'Five splash! Only iron nerves left between us and the summit!' },
    ],
  },
  {
    num: 27,
    chapter: 6,
    chapterTitle: 'CHAPTER 6: SKY DOMINANCE',
    title: 'No Second Chance',
    codename: 'OP DOMINANCE-27',
    env: 'thunder_skies',
    weather: 'rain',
    timeOfDayLabel: 'SQUALL // 16:20',
    rec: 'f22',
    difficulty: 'ELITE',
    thumb: './assets/environments/thunder_skies.jpg',
    briefing:
      'High-stakes zero-restart corridor run! Mid-mission quick-restart is locked out—thread six lightning canyon checkpoints cleanly on one run.',
    summary: 'No-Restart Course: clear 6 high-speed canyon checkpoints cleanly.',
    objectives: [
      {
        id: 'm27_run',
        type: 'checkpoints',
        label: 'Single-Run Canyon Gauntlet',
        targetCount: 6,
        waypoints: makeCourse('NSC', [
          [-260, 480, -1150],
          [-840, 560, -2350],
          [-1260, 680, -3550],
          [-640, 590, -4750],
          [240, 650, -5950],
          [880, 740, -7150],
        ], 145),
      },
    ],
    noRestart: true,
    timeLimitSec: 165,
    startAirborne: true,
    xp: 3100,
    failureConditions: 'Crash or timeout (quick-restart disabled during mission).',
    briefingDialogue: [
      { speaker: 'COMMAND', text: 'Telemetry lock engaged—no resets on this gauntlet. Make every bank count!' },
    ],
    completionDialogue: [
      { speaker: 'COMMAND', text: 'Clean first-try run confirmed! Moving into the storm core.' },
    ],
  },
  {
    num: 28,
    chapter: 6,
    chapterTitle: 'CHAPTER 6: SKY DOMINANCE',
    title: 'Final Storm',
    codename: 'OP DOMINANCE-28',
    env: 'thunder_skies',
    weather: 'thunderstorm',
    timeOfDayLabel: 'TEMPEST // 19:35',
    rec: 'f22',
    difficulty: 'ELITE',
    thumb: './assets/campaign/thunder_strike.jpg',
    briefing:
      'Survive brutal storm turbulence at high altitude while tracking down two hidden radar relays before our final duel.',
    summary: 'Hold altitude 850–2400m (12s) and locate 2 storm radar relays.',
    objectives: [
      {
        id: 'm28_alt',
        type: 'altitude_band',
        label: 'Ride Storm Stratum 850–2400m (12s)',
        targetCount: 12,
        minAltitudeM: 850,
        maxAltitudeM: 2400,
        holdDurationSec: 12,
        parallel: true,
      },
      {
        id: 'm28_beacons',
        type: 'locate_beacons',
        label: 'Triangulate Tempest Relays',
        targetCount: 2,
        waypoints: makeCourse('TMP', [
          [-1250, 960, -2800],
          [750, 1180, -3400],
        ], 210),
      },
    ],
    timeLimitSec: 215,
    startAirborne: true,
    xp: 3250,
    failureConditions: 'Lightning squall terrain strike or relay timer expires.',
    briefingDialogue: [
      { speaker: 'AWACS', text: 'Storm eye is tearing the sky apart—find those two relays fast!' },
    ],
    completionDialogue: [
      { speaker: 'AWACS', text: 'Enemy flagship transponder just lit up over the Pacific—one Ace remains!' },
    ],
  },
  {
    num: 29,
    chapter: 6,
    chapterTitle: 'CHAPTER 6: SKY DOMINANCE',
    title: 'The Last Ace',
    codename: 'BOSS // THE LAST ACE',
    env: 'pacific_horizon',
    weather: 'sunset',
    timeOfDayLabel: 'SUNSET // 18:45',
    rec: 'f22',
    difficulty: 'ELITE',
    thumb: './assets/campaign/steel_horizon.jpg',
    briefing:
      'BOSS ENCOUNTER: THE LAST ACE — your supreme rival in a tuned crimson prototype stealth fighter. Outmaneuver every phase above the burning Pacific sunset.',
    summary: 'Defeat Boss 03: THE LAST ACE (+500 Cr Boss Bonus).',
    objectives: [
      {
        id: 'm29_boss',
        type: 'boss_battle',
        label: 'Defeat Boss: THE LAST ACE',
        targetCount: 100,
        bossId: 'the_last_ace',
      },
    ],
    bossId: 'the_last_ace',
    timeLimitSec: 270,
    startAirborne: true,
    xp: 3800,
    bossBonusCredits: 500,
    failureConditions: 'Outmatched by rival Ace or fuel cutoff.',
    briefingDialogue: [
      { speaker: 'CRIMSON-ZERO', text: 'Only one squadron owns this horizon. Show me everything you learned!' },
    ],
    completionDialogue: [
      { speaker: 'CRIMSON-ZERO', text: 'You fly with true mastery... the sky is yours, Horizon-01.' },
    ],
  },
  {
    num: 30,
    chapter: 6,
    chapterTitle: 'CHAPTER 6: SKY DOMINANCE',
    title: 'Sky Dominance',
    codename: 'OP DOMINANCE-30',
    env: 'himalayan_skies',
    weather: 'sunset',
    timeOfDayLabel: 'GOLDEN FINALE // 18:55',
    rec: 'f22',
    difficulty: 'ELITE',
    thumb: './assets/campaign/sky_dominance.jpg',
    briefing:
      'MULTI-STAGE FINALE: Escort Task Force formation through golden sunset peaks, shatter the final intercept wave, and touch down victorious at Himalayan Base Alpha.',
    summary: 'Hold formation (8s) -> Clear 4 Final Challengers -> Victory Landing.',
    objectives: [
      {
        id: 'm30_form',
        type: 'follow_ai',
        label: 'Lead Golden Formation (8s)',
        targetCount: 8,
        holdDurationSec: 8,
      },
      {
        id: 'm30_wave',
        type: 'dogfight',
        label: 'Clear Final Challengers',
        targetCount: 4,
        enemyCount: 4,
        enemyPersonality: 'elite',
      },
      {
        id: 'm30_land',
        type: 'landing',
        label: 'Victory Runway Return',
        targetCount: 1,
        waypoints: [{ position: [0, 48, 0], radius: 360, label: 'HIMALAYAN BASE ALPHA' }],
      },
    ],
    aiConfig: { wingmanCount: 1, enemyCount: 4, personality: 'elite' },
    timeLimitSec: 320,
    startAirborne: true,
    xp: 5000,
    bossBonusCredits: 500,
    failureConditions: 'Airframe loss or finale timer expires.',
    briefingDialogue: [
      { speaker: 'COMMAND', text: 'All wings airborne above the Himalayas! Bring Operation Broken Horizon to a victorious close!' },
    ],
    completionDialogue: [
      { speaker: 'COMMAND', text: 'SKY DOMINANCE ACHIEVED! Welcome home, Squadron Commander!' },
    ],
  },
];

export const CAMPAIGN_MISSIONS: MissionDefinition[] = SEEDS.map((s, idx) => {
  const id = `m${String(s.num).padStart(2, '0')}`;
  const nextId = idx + 1 < SEEDS.length ? `m${String(SEEDS[idx + 1].num).padStart(2, '0')}` : undefined;
  const baseThreshold = s.baseScore ?? 1100 + s.num * 110;
  return {
    id,
    missionNumber: s.num,
    chapter: s.chapter,
    chapterTitle: s.chapterTitle,
    title: s.title,
    codename: s.codename,
    mode: 'campaign',
    environmentId: s.env,
    weatherId: s.weather,
    timeOfDayLabel: s.timeOfDayLabel,
    allowedAircraft: 'all',
    recommendedAircraft: s.rec,
    difficulty: s.difficulty,
    thumbnailPath: s.thumb,
    briefing: s.briefing,
    objectiveSummary: s.summary,
    objectives: s.objectives,
    timeLimitSec: s.timeLimitSec,
    startAirborne: s.startAirborne,
    startPositionOverride: s.startAirborne ? [0, 420, 400] : [0, 50, 0],
    startHeadingOverride: 0,
    startHealthPct: s.startHealthPct,
    limitedHud: s.limitedHud,
    noRestart: s.noRestart,
    aiConfig: s.aiConfig,
    bossId: s.bossId,
    briefingDialogue: s.briefingDialogue,
    completionDialogue: s.completionDialogue,
    failureConditions: s.failureConditions,
    starThresholds: {
      oneStarScore: Math.round(baseThreshold * 0.72),
      twoStarScore: baseThreshold,
      threeStarScore: Math.round(baseThreshold * 1.48),
    },
    rewards: stdRewards(s.xp, nextId, s.unlockAircraftId, s.bossBonusCredits ?? 0),
    nextMissionId: nextId,
  };
});
export { SEEDS as CAMPAIGN_SEEDS };
