import { gameEvents } from './EventBus.ts';
import type { ChallengeDefinition, GameModeId, MissionDefinition } from '../types/mission.ts';
import type { ScreenRoute } from '../types/state.ts';

export class GameStateManager {
  public route: ScreenRoute = 'loading';
  public previousRoute: ScreenRoute = 'main_menu';
  public activeMode: GameModeId = 'free_flight';
  public pendingBriefingMission: MissionDefinition | null = null;
  public activeMission: MissionDefinition | null = null;
  public activeChallenge: ChallengeDefinition | null = null;
  public isDailyChallenge = false;
  public paused = false;
  public photoMode = false;
  public activePhotoFilterCss = 'none';

  setRoute(route: ScreenRoute): void {
    if (this.route !== route && this.route !== 'settings') {
      this.previousRoute = this.route;
    }
    this.route = route;
    gameEvents.emit('route:change', { route });
  }

  setModeState(mode: GameModeId, devUnlock: boolean): void {
    this.activeMode = mode;
    this.photoMode = mode === 'photo_mode';
    gameEvents.emit('state:changed', { mode, developerAllUnlocked: devUnlock });
  }
}
