import type { CameraMode, UserSettings } from '../types/settings.ts';
import type { MissionRuntimeStatus } from '../types/mission.ts';
import type { ScreenRoute, TelemetrySnapshot } from '../types/state.ts';

export interface GameEvents {
  'route:change': { route: ScreenRoute };
  'settings:updated': { settings: UserSettings };
  'telemetry:update': TelemetrySnapshot;
  'mission:update': MissionRuntimeStatus;
  'mission:ended': MissionRuntimeStatus;
  'camera:changed': { mode: CameraMode };
  'audio:sfx': {
    type:
      | 'ui_hover'
      | 'ui_click'
      | 'gear'
      | 'boost'
      | 'fire'
      | 'lock'
      | 'hit'
      | 'checkpoint'
      | 'thunder'
      | 'mission_win'
      | 'mission_fail';
  };
  'aircraft:selected': { aircraftId: string; liveryId: string };
  'hud:notification': { text: string; tone?: 'info' | 'warn' | 'success' };
  'asset:error': { title: string; message: string; path: string };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<Listener<unknown>>>();

  on<K extends keyof GameEvents>(event: K, fn: Listener<GameEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<unknown>);
    return () => {
      set?.delete(fn as Listener<unknown>);
    };
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      (fn as Listener<GameEvents[K]>)(payload);
    }
  }
}

export const gameEvents = new EventBus();
