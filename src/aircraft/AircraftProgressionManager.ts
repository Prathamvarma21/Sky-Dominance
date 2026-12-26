import { AIRCRAFT_CATALOG, AIRCRAFT_LIST } from '../config/aircraftCatalog.ts';
import type { ProgressionSystem } from '../persistence/ProgressionSystem.ts';
import type { AircraftId, AircraftLivery, AircraftSpec } from '../types/aircraft.ts';

export class AircraftProgressionManager {
  constructor(private progression: ProgressionSystem) {}

  getAllAircraft(): AircraftSpec[] {
    return AIRCRAFT_LIST;
  }

  isUnlocked(id: AircraftId): boolean {
    return this.progression.isAircraftUnlocked(id);
  }

  getUnlockHint(id: AircraftId): string {
    const spec = AIRCRAFT_CATALOG[id];
    if (this.isUnlocked(id)) return 'AVAILABLE IN FLIGHT LINE';
    return `UNLOCK AT MISSION ${String(spec.unlockMissionNumber).padStart(2, '0')} OR ${spec.unlockCostCredits} CR`;
  }

  getLiveries(id: AircraftId): AircraftLivery[] {
    return AIRCRAFT_CATALOG[id].liveries;
  }

  isLiveryUnlocked(liveryId: string): boolean {
    return this.progression.isLiveryUnlocked(liveryId);
  }

  unlockOrPurchaseAircraft(id: AircraftId): boolean {
    return this.progression.unlockAircraftWithCredits(id);
  }

  unlockOrPurchaseLivery(liveryId: string, costCredits: number): boolean {
    return this.progression.unlockLiveryWithCredits(liveryId, costCredits);
  }

  select(id: AircraftId, liveryId?: string): void {
    this.progression.selectAircraft(id, liveryId);
  }

  setDeveloperUnlockAll(enabled: boolean): void {
    this.progression.setDeveloperAllUnlocked(enabled);
  }

  isDeveloperUnlockAll(): boolean {
    return this.progression.data.developerAllUnlocked;
  }
}
