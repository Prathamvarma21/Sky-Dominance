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
    version: 1,
    callsign: 'VIPER-01',
    xp: 0,
    level: 1,
    selectedAircraftId: 'f22',
    selectedLiveries: {
      f22: 'f22_ghost',
      rafale: 'rafale_slate',
      su57: 'su57_pixel',
      f35: 'f35_ram',
      tejas: 'tejas_iaf',
      su30mki: 'su30_ash',
    },
    unlockedAircraft: ['f22', 'rafale', 'su57', 'f35', 'tejas', 'su30mki'],
    unlockedLiveries: ['f22_ghost', 'rafale_slate', 'su57_pixel', 'f35_ram', 'tejas_iaf', 'su30_ash'],
    unlockedMissions: ['m01_first_ascent'],
    missionRecords: {},
    unlockedAchievements: [],
    stats: {
      totalFlightTimeSec: 0,
      totalDistanceKm: 0,
      targetsCleared: 0,
      missionsCompleted: 0,
      safeLandings: 0,
      maxSpeedKts: 0,
      maxAltitudeM: 0,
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
      // Fallback to Capacitor Preferences / localStorage
    }

    try {
      const pref = await Preferences.get({ key });
      if (pref.value) return JSON.parse(pref.value) as T;
    } catch {
      // Fallback to standard localStorage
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
      // Ignore and write mirrors
    }

    try {
      await Preferences.set({ key, value: serialized });
    } catch {
      // Ignore on desktop browser
    }

    try {
      localStorage.setItem(key, serialized);
    } catch {
      // Ignore quota
    }
  }

  async loadPlayerSave(): Promise<PlayerSaveData> {
    const stored = await this.readRecord<PlayerSaveData>(SAVE_KEY);
    const initial = createInitialPlayerSave();
    if (!stored) return initial;
    return {
      ...initial,
      ...stored,
      selectedLiveries: { ...initial.selectedLiveries, ...(stored.selectedLiveries ?? {}) },
      stats: { ...initial.stats, ...(stored.stats ?? {}) },
    };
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
