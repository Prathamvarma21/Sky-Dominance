import { AIRCRAFT_CATALOG } from '../config/aircraftCatalog.ts';
import {
  PILOT_RANKS,
  UNLOCKABLE_BADGES,
  UNLOCKABLE_PHOTO_FILTERS,
  UNLOCKABLE_TRAILS,
} from '../config/cosmeticsCatalog.ts';
import type { AircraftId } from '../types/aircraft.ts';
import type { PilotRankId, PlayerSaveData } from '../types/save.ts';

export class EconomyManager {
  constructor(
    private getSave: () => PlayerSaveData,
    private persist: () => void
  ) {}

  get credits(): number {
    return this.getSave().credits;
  }

  canAfford(costCredits: number): boolean {
    return this.getSave().credits >= Math.max(0, costCredits);
  }

  addCredits(amount: number): number {
    const save = this.getSave();
    save.credits = Math.max(0, save.credits + Math.round(amount));
    this.persist();
    return save.credits;
  }

  spendCredits(costCredits: number): boolean {
    const cost = Math.max(0, Math.round(costCredits));
    const save = this.getSave();
    if (save.credits < cost) return false;
    save.credits -= cost;
    this.persist();
    return true;
  }

  computeRankForXp(xp: number): PilotRankId {
    let current: PilotRankId = PILOT_RANKS[0].rank;
    for (const r of PILOT_RANKS) {
      if (xp >= r.minXp) current = r.rank;
    }
    return current;
  }

  purchaseAircraftWithCredits(id: AircraftId): boolean {
    const save = this.getSave();
    if (save.unlockedAircraft.includes(id)) return true;
    const spec = AIRCRAFT_CATALOG[id];
    if (!this.spendCredits(spec.unlockCostCredits)) return false;
    save.unlockedAircraft.push(id);
    this.persist();
    return true;
  }

  purchaseLiveryWithCredits(liveryId: string, costCredits: number): boolean {
    const save = this.getSave();
    if (save.unlockedLiveries.includes(liveryId)) return true;
    if (!this.spendCredits(costCredits)) return false;
    save.unlockedLiveries.push(liveryId);
    this.persist();
    return true;
  }

  purchaseBadge(badgeId: string): boolean {
    const save = this.getSave();
    if (save.unlockedBadges.includes(badgeId)) return true;
    const def = UNLOCKABLE_BADGES.find((b) => b.id === badgeId);
    if (!def || !this.spendCredits(def.costCredits)) return false;
    save.unlockedBadges.push(badgeId);
    save.equippedBadgeId = badgeId;
    this.persist();
    return true;
  }

  purchasePhotoFilter(filterId: string): boolean {
    const save = this.getSave();
    if (save.unlockedPhotoFilters.includes(filterId)) return true;
    const def = UNLOCKABLE_PHOTO_FILTERS.find((f) => f.id === filterId);
    if (!def || !this.spendCredits(def.costCredits)) return false;
    save.unlockedPhotoFilters.push(filterId);
    this.persist();
    return true;
  }

  purchaseTrail(trailId: string): boolean {
    const save = this.getSave();
    if (save.unlockedTrails.includes(trailId)) return true;
    const def = UNLOCKABLE_TRAILS.find((t) => t.id === trailId);
    if (!def || !this.spendCredits(def.costCredits)) return false;
    save.unlockedTrails.push(trailId);
    save.equippedTrailId = trailId;
    this.persist();
    return true;
  }

  purchaseChallenge(challengeId: string, costCredits: number): boolean {
    const save = this.getSave();
    if (save.unlockedChallenges.includes(challengeId)) return true;
    if (!this.spendCredits(costCredits)) return false;
    save.unlockedChallenges.push(challengeId);
    this.persist();
    return true;
  }
}
