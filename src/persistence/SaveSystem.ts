import { Preferences } from '@capacitor/preferences';
import { DEFAULT_USER_SETTINGS } from '../config/graphicsPresets.ts';
import type { PlayerSaveData } from '../types/save.ts';
import type { UserSettings } from '../types/settings.ts';

const DB_NAME = 'SkyDominanceDB';
const DB_VERSION = 1;
const STORE_NAME = 'kv_store';
const SAVE_KEY = 'player_save_v1';
const SETTINGS_KEY = 'user_settings_v1';

export function createInitialPlayerSave(): PlayerSaveData {
  return {
    version: 2,
    callsign: 'VIPER-01',
    xp: 0,
    credits: 250,
    level: 1,
    rank: 'Cadet',
    selectedAircraftId: 'tejas',
    selectedLiveries: {
      tejas: 'tejas_iaf',
      rafale: 'rafale_slate',
      su30mki: 'su30_ash',
      f35: 'f35_ram',
      su57: 'su57_pixel',
      f22: 'f22_ghost',
    },
    unlockedAircraft: ['tejas'],
    unlockedLiveries: [
      'tejas_iaf',
      'rafale_slate',
      'su30_ash',
      'f35_ram',
      'su57_pixel',
      'f22_ghost',
    ],
    unlockedBadges: ['badge_horizont'],
    equippedBadgeId: 'badge_horizont',
    unlockedPhotoFilters: ['filter_natural'],
    unlockedTrails: ['trail_vapor'],
    equippedTrailId: 'trail_vapor',
    unlockedChallenges: [
      'chl_01_canyon_race',
      'chl_02_mountain_race',
      'chl_03_ocean_trial',
      'chl_04_night_landing',
    ],
    unlockedMissions: ['m01'],
    completedFirstClearBonuses: [],
    missionRecords: {},
    challengeRecords: {},
    dailyChallengeCompletedDates: [],
    discoveredLocations: [],
    unlockedAchievements: [],
    developerAllUnlocked: false,
    stats: {
      totalFlightTimeSec: 0,
      totalDistanceKm: 0,
      targetsCleared: 0,
      missionsCompleted: 0,
      safeLandings: 0,
      maxSpeedKts: 0,
      maxAltitudeM: 0,
      bossesDefeated: 0,
      collectiblesFound: 0,
    },
    highScoresByMode: {},
    updatedAtIso: new Date().toISOString(),
  };
}

export class SaveSystem {
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  private openDB(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    return this.dbPromise;
  }

  private async readRecord<T>(key: string): Promise<T | null> {
    try {
      const db = await this.openDB();
      if (db) {
        const idbVal = await new Promise<T | null>((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          const req = store.get(key);
          req.onsuccess = () => resolve((req.result as T) ?? null);
          req.onerror = () => resolve(null);
        });
        if (idbVal) return idbVal;
      }
    } catch {
      // Fallback
    }

    try {
      const pref = await Preferences.get({ key });
      if (pref.value) return JSON.parse(pref.value) as T;
    } catch {
      // Fallback
    }

    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw) as T;
    } catch {
      // Ignore
    }
    return null;
  }

  private async writeRecord<T>(key: string, value: T): Promise<void> {
    const serialized = JSON.stringify(value);
    try {
      const db = await this.openDB();
      if (db) {
        await new Promise<void>((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(value, key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
    } catch {
      // Ignore
    }

    try {
      await Preferences.set({ key, value: serialized });
    } catch {
      // Ignore on web
    }

    try {
      localStorage.setItem(key, serialized);
    } catch {
      // Ignore quota
    }
  }

  async loadPlayerSave(): Promise<PlayerSaveData> {
    const stored = await this.readRecord<Partial<PlayerSaveData>>(SAVE_KEY);
    if (!stored) return createInitialPlayerSave();
    return migrateSaveRecord(stored);
  }

  async savePlayerSave(save: PlayerSaveData): Promise<void> {
    save.updatedAtIso = new Date().toISOString();
    await this.writeRecord(SAVE_KEY, save);
  }

  async resetPlayerSave(): Promise<PlayerSaveData> {
    const fresh = createInitialPlayerSave();
    await this.savePlayerSave(fresh);
    return fresh;
  }

  async loadSettings(): Promise<UserSettings> {
    const stored = await this.readRecord<UserSettings>(SETTINGS_KEY);
    if (!stored) return structuredClone(DEFAULT_USER_SETTINGS);
    return {
      graphics: { ...DEFAULT_USER_SETTINGS.graphics, ...(stored.graphics ?? {}) },
      audio: { ...DEFAULT_USER_SETTINGS.audio, ...(stored.audio ?? {}) },
      controls: {
        ...DEFAULT_USER_SETTINGS.controls,
        ...(stored.controls ?? {}),
        bindings: {
          ...DEFAULT_USER_SETTINGS.controls.bindings,
          ...(stored.controls?.bindings ?? {}),
        },
      },
    };
  }

  async saveSettings(settings: UserSettings): Promise<void> {
    await this.writeRecord(SETTINGS_KEY, settings);
  }
}

export function migrateSaveRecord(stored: Partial<PlayerSaveData>): PlayerSaveData {
  const initial = createInitialPlayerSave();
  const merged: PlayerSaveData = {
    ...initial,
    ...stored,
    version: 2,
    credits: typeof stored.credits === 'number' ? stored.credits : initial.credits + Math.round((stored.xp ?? 0) * 0.2),
    selectedLiveries: { ...initial.selectedLiveries, ...(stored.selectedLiveries ?? {}) },
    unlockedAircraft: Array.from(
      new Set([
        'tejas',
        ...(stored.unlockedAircraft ?? []),
        ...(stored.version === undefined && stored.selectedAircraftId ? [stored.selectedAircraftId] : []),
      ])
    ),
    unlockedLiveries: Array.from(new Set([...initial.unlockedLiveries, ...(stored.unlockedLiveries ?? [])])),
    unlockedBadges: Array.from(new Set([...initial.unlockedBadges, ...(stored.unlockedBadges ?? [])])),
    unlockedPhotoFilters: Array.from(new Set([...initial.unlockedPhotoFilters, ...(stored.unlockedPhotoFilters ?? [])])),
    unlockedTrails: Array.from(new Set([...initial.unlockedTrails, ...(stored.unlockedTrails ?? [])])),
    unlockedChallenges: Array.from(new Set([...initial.unlockedChallenges, ...(stored.unlockedChallenges ?? [])])),
    unlockedMissions: Array.from(new Set(['m01', ...(stored.unlockedMissions ?? [])])),
    completedFirstClearBonuses: [...(stored.completedFirstClearBonuses ?? [])],
    missionRecords: { ...(stored.missionRecords ?? {}) },
    challengeRecords: { ...(stored.challengeRecords ?? {}) },
    dailyChallengeCompletedDates: [...(stored.dailyChallengeCompletedDates ?? [])],
    discoveredLocations: [...(stored.discoveredLocations ?? [])],
    unlockedAchievements: [...(stored.unlockedAchievements ?? [])],
    stats: { ...initial.stats, ...(stored.stats ?? {}) },
    highScoresByMode: { ...(stored.highScoresByMode ?? {}) },
  };

  const legacyMap: Record<string, string> = {
    m01_first_ascent: 'm01',
    m01_first_wings: 'm01',
    m02_glacier_slalom: 'm02',
    m02_cleared_takeoff: 'm02',
    m03_high_altitude_recon: 'm03',
    m03_valley_run: 'm03',
    m04_canyon_runner: 'm04',
    m04_cloud_nine: 'm04',
    m05_drone_intercept: 'm05',
    m05_first_rival: 'm05',
  };
  for (const [oldId, newId] of Object.entries(legacyMap)) {
    if (merged.missionRecords[oldId] && !merged.missionRecords[newId]) {
      merged.missionRecords[newId] = { ...merged.missionRecords[oldId], missionId: newId };
    }
    if (merged.unlockedMissions.includes(oldId) && !merged.unlockedMissions.includes(newId)) {
      merged.unlockedMissions.push(newId);
    }
  }

  if (!merged.unlockedAircraft.includes(merged.selectedAircraftId)) {
    merged.selectedAircraftId = 'tejas';
  }

  return merged;
}

export { SaveSystem as SaveManager };
