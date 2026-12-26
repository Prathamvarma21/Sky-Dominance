import * as THREE from 'three';
import type {
  BossStatus,
  MissionDefinition,
  ObjectiveDefinition,
  ObjectiveRuntimeState,
  WaypointDef,
} from '../types/mission.ts';
import type { AIOpponentController } from './AIOpponentController.ts';
import { WORLD_LOCATIONS } from '../config/cosmeticsCatalog.ts';

interface RuntimeObjectiveEntry {
  def: ObjectiveDefinition;
  progress: number;
  target: number;
  holdProgressSec: number;
  completed: boolean;
  waypoints: WaypointDef[];
  waypointIndex: number;
}

export interface ObjectiveTickResult {
  objectiveStates: ObjectiveRuntimeState[];
  completedCount: number;
  totalCount: number;
  activeLabel: string;
  activeWaypoint: [number, number, number] | null;
  distanceToTargetM: number;
  beaconSignalStrength?: number;
  newlyCompleted: { label: string; scoreBonus: number }[];
  allCompleted: boolean;
  failureReason?: string;
}

export class ObjectiveManager {
  private entries: RuntimeObjectiveEntry[] = [];
  private waypointGroup = new THREE.Group();
  private activeRingMesh: THREE.Mesh;
  private nextRingMesh: THREE.Mesh;
  private beaconBeam: THREE.Mesh;
  private collectibleGroup = new THREE.Group();
  private collectibleMeshes: { mesh: THREE.Mesh; waypointIdx: number; entryId: string }[] = [];
  private beaconSignalCooldown = 0;

  constructor(private scene: THREE.Scene) {
    this.waypointGroup.name = 'MissionWaypoints';
    this.collectibleGroup.name = 'MissionCollectibles';

    const ringGeo = new THREE.TorusGeometry(48, 2.2, 10, 42);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
    });
    this.activeRingMesh = new THREE.Mesh(ringGeo, ringMat);

    const nextGeo = new THREE.TorusGeometry(40, 1.35, 8, 32);
    const nextMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.34,
    });
    this.nextRingMesh = new THREE.Mesh(nextGeo, nextMat);

    const beamGeo = new THREE.CylinderGeometry(1.4, 3.6, 520, 12, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beaconBeam = new THREE.Mesh(beamGeo, beamMat);

    this.waypointGroup.add(this.activeRingMesh, this.nextRingMesh, this.beaconBeam, this.collectibleGroup);
    this.waypointGroup.visible = false;
    this.scene.add(this.waypointGroup);
  }

  configure(mission: MissionDefinition): void {
    this.clearCollectibles();
    this.beaconSignalCooldown = 0;

    this.entries = mission.objectives.map((def) => {
      const clonedWaypoints = (def.waypoints ?? []).map((wp) => ({
        position: [...wp.position] as [number, number, number],
        radius: wp.radius,
        label: wp.label,
      }));

      // Auto-populate explore_location waypoint if locationId given without explicit waypoints
      if (def.type === 'explore_location' && clonedWaypoints.length === 0 && def.locationId) {
        const loc = WORLD_LOCATIONS.find((l) => l.id === def.locationId);
        if (loc) {
          clonedWaypoints.push({
            position: [loc.position[0], Math.max(240, loc.spawnAltitudeM), loc.position[1]],
            radius: 420,
            label: loc.name,
          });
        }
      }

      return {
        def,
        progress: 0,
        target: Math.max(1, def.targetCount),
        holdProgressSec: 0,
        completed: false,
        waypoints: clonedWaypoints,
        waypointIndex: 0,
      };
    });

    // Spawn 3D collectible meshes if mission contains collect_objects
    const collectGeo = new THREE.OctahedronGeometry(26, 0);
    for (const entry of this.entries) {
      if (entry.def.type === 'collect_objects') {
        entry.waypoints.forEach((wp, idx) => {
          const mat = new THREE.MeshStandardMaterial({
            color: 0xfacc15,
            emissive: 0xf59e0b,
            emissiveIntensity: 0.75,
            roughness: 0.25,
            metalness: 0.85,
          });
          const mesh = new THREE.Mesh(collectGeo, mat);
          mesh.position.set(...wp.position);
          this.collectibleGroup.add(mesh);
          this.collectibleMeshes.push({ mesh, waypointIdx: idx, entryId: entry.def.id });
        });
      }
    }

    this.waypointGroup.visible = this.entries.some(
      (e) => e.waypoints.length > 0 || e.def.type === 'landing'
    );
  }

  private clearCollectibles(): void {
    for (const c of this.collectibleMeshes) {
      this.collectibleGroup.remove(c.mesh);
      (c.mesh.material as THREE.Material).dispose();
    }
    this.collectibleMeshes = [];
  }

  applyWorldShift(dx: number, dz: number): void {
    for (const entry of this.entries) {
      for (const wp of entry.waypoints) {
        wp.position[0] -= dx;
        wp.position[2] -= dz;
      }
    }
    for (const item of this.collectibleMeshes) {
      item.mesh.position.x -= dx;
      item.mesh.position.z -= dz;
    }
  }

  registerEnemyNeutralized(): boolean {
    let advanced = false;
    for (const entry of this.getActiveEntries()) {
      if (entry.def.type === 'dogfight' && !entry.completed) {
        entry.progress = Math.min(entry.target, entry.progress + 1);
        advanced = true;
        if (entry.progress >= entry.target) {
          entry.completed = true;
        }
      }
    }
    return advanced;
  }

  getActiveEntries(): RuntimeObjectiveEntry[] {
    const active: RuntimeObjectiveEntry[] = [];
    let firstIncompleteSeqFound = false;
    for (const entry of this.entries) {
      if (entry.completed) continue;
      if (entry.def.parallel) {
        active.push(entry);
      } else if (!firstIncompleteSeqFound) {
        active.push(entry);
        firstIncompleteSeqFound = true;
      }
    }
    return active;
  }

  update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    onGround: boolean,
    gearDown: boolean,
    speedKts: number,
    aiOpponents: AIOpponentController,
    bossStatus: BossStatus | null,
    onStepAudio?: (sfx: 'checkpoint' | 'collect' | 'beacon_ping') => void
  ): ObjectiveTickResult {
    const activeEntries = this.getActiveEntries();
    const newlyCompleted: { label: string; scoreBonus: number }[] = [];
    let failureReason: string | undefined;
    let activeWaypoint: [number, number, number] | null = null;
    let distanceToTargetM = 0;
    let beaconSignalStrength: number | undefined;
    let primaryIsHiddenBeacon = false;

    for (const entry of activeEntries) {
      const def = entry.def;
      const wp = entry.waypoints[entry.waypointIndex];

      switch (def.type) {
        case 'checkpoints':
        case 'timed_course':
        case 'reach_destination':
        case 'explore_location': {
          if (wp) {
            const dist = Math.hypot(
              playerPos.x - wp.position[0],
              playerPos.y - wp.position[1],
              playerPos.z - wp.position[2]
            );
            if (!activeWaypoint) {
              activeWaypoint = [...wp.position];
              distanceToTargetM = Math.round(dist);
            }
            if (dist <= wp.radius) {
              entry.waypointIndex++;
              entry.progress = Math.min(entry.target, entry.progress + 1);
              onStepAudio?.('checkpoint');
              if (entry.progress >= entry.target || entry.waypointIndex >= entry.waypoints.length) {
                entry.completed = true;
                newlyCompleted.push({ label: def.label, scoreBonus: 550 });
              }
            }
          } else {
            entry.completed = true;
            newlyCompleted.push({ label: def.label, scoreBonus: 350 });
          }
          break;
        }

        case 'collect_objects': {
          let closestWp: WaypointDef | null = null;
          let closestDist = Infinity;
          for (const item of this.collectibleMeshes) {
            if (item.entryId !== def.id || !item.mesh.visible) continue;
            item.mesh.rotation.y += dt * 1.9;
            item.mesh.rotation.x = Math.sin(elapsedTime * 1.8 + item.waypointIdx) * 0.28;
            const cwp = entry.waypoints[item.waypointIdx];
            if (!cwp) continue;
            const d = playerPos.distanceTo(item.mesh.position);
            if (d <= cwp.radius) {
              item.mesh.visible = false;
              entry.progress = Math.min(entry.target, entry.progress + 1);
              onStepAudio?.('collect');
            } else if (d < closestDist) {
              closestDist = d;
              closestWp = cwp;
            }
          }
          if (!activeWaypoint && closestWp) {
            activeWaypoint = [...closestWp.position];
            distanceToTargetM = Math.round(closestDist);
          }
          if (entry.progress >= entry.target) {
            entry.completed = true;
            newlyCompleted.push({ label: def.label, scoreBonus: 650 });
          }
          break;
        }

        case 'locate_beacons': {
          if (wp) {
            const dist = Math.hypot(
              playerPos.x - wp.position[0],
              playerPos.y - wp.position[1],
              playerPos.z - wp.position[2]
            );
            const strength = Math.max(0.06, Math.min(1, 1 - dist / 4800));
            beaconSignalStrength = strength;
            distanceToTargetM = Math.round(dist);
            if (dist < 1100 && !activeWaypoint) {
              activeWaypoint = [...wp.position];
            } else {
              primaryIsHiddenBeacon = true;
              // Still pass bearing direction in activeWaypoint only for HUD compass/nav calculation
              activeWaypoint = [...wp.position];
            }
            this.beaconSignalCooldown -= dt;
            if (this.beaconSignalCooldown <= 0) {
              this.beaconSignalCooldown = Math.max(0.32, 1.8 - strength * 1.45);
              onStepAudio?.('beacon_ping');
            }
            if (dist <= wp.radius) {
              entry.waypointIndex++;
              entry.progress = Math.min(entry.target, entry.progress + 1);
              onStepAudio?.('checkpoint');
              if (entry.progress >= entry.target || entry.waypointIndex >= entry.waypoints.length) {
                entry.completed = true;
                newlyCompleted.push({ label: def.label, scoreBonus: 700 });
              }
            }
          }
          break;
        }

        case 'speed_band': {
          const minS = def.minSpeedKts ?? 220;
          const maxS = def.maxSpeedKts ?? 460;
          const needed = def.holdDurationSec ?? entry.target;
          if (speedKts >= minS && speedKts <= maxS) {
            entry.holdProgressSec = Math.min(needed, entry.holdProgressSec + dt);
          } else {
            entry.holdProgressSec = Math.max(0, entry.holdProgressSec - dt * 0.35);
          }
          entry.progress = Math.min(entry.target, Math.floor((entry.holdProgressSec / needed) * entry.target));
          if (entry.holdProgressSec >= needed) {
            entry.progress = entry.target;
            entry.completed = true;
            newlyCompleted.push({ label: def.label, scoreBonus: 450 });
          }
          break;
        }

        case 'altitude_band': {
          const minA = def.minAltitudeM ?? 350;
          const maxA = def.maxAltitudeM ?? 1400;
          const needed = def.holdDurationSec ?? entry.target;
          if (playerPos.y >= minA && playerPos.y <= maxA) {
            entry.holdProgressSec = Math.min(needed, entry.holdProgressSec + dt);
          } else {
            entry.holdProgressSec = Math.max(0, entry.holdProgressSec - dt * 0.35);
          }
          entry.progress = Math.min(entry.target, Math.floor((entry.holdProgressSec / needed) * entry.target));
          if (entry.holdProgressSec >= needed) {
            entry.progress = entry.target;
            entry.completed = true;
            newlyCompleted.push({ label: def.label, scoreBonus: 450 });
          }
          break;
        }

        case 'follow_ai': {
          const leadPos = aiOpponents.getFriendlyLeadPosition() ?? aiOpponents.getNearestEnemyPosition(playerPos);
          const needed = def.holdDurationSec ?? entry.target;
          if (leadPos) {
            const d = leadPos.distanceTo(playerPos);
            if (!activeWaypoint) {
              activeWaypoint = [leadPos.x, leadPos.y, leadPos.z];
              distanceToTargetM = Math.round(d);
            }
            if (d >= 45 && d <= 680) {
              entry.holdProgressSec = Math.min(needed, entry.holdProgressSec + dt);
            }
          }
          entry.progress = Math.min(entry.target, Math.floor((entry.holdProgressSec / needed) * entry.target));
          if (entry.holdProgressSec >= needed) {
            entry.progress = entry.target;
            entry.completed = true;
            newlyCompleted.push({ label: def.label, scoreBonus: 650 });
          }
          break;
        }

        case 'escort_ai': {
          const friendlyAlive = aiOpponents.isFriendlyEscortAlive();
          if (!friendlyAlive) {
            failureReason = 'ESCORT TRANSPORT LOST';
            break;
          }
          const needed = def.holdDurationSec ?? entry.target;
          const leadPos = aiOpponents.getFriendlyLeadPosition();
          if (leadPos && !activeWaypoint) {
            activeWaypoint = [leadPos.x, leadPos.y, leadPos.z];
            distanceToTargetM = Math.round(leadPos.distanceTo(playerPos));
          }
          entry.holdProgressSec = Math.min(needed, entry.holdProgressSec + dt);
          entry.progress = Math.min(entry.target, Math.floor((entry.holdProgressSec / needed) * entry.target));
          if (entry.holdProgressSec >= needed) {
            entry.progress = entry.target;
            entry.completed = true;
            newlyCompleted.push({ label: def.label, scoreBonus: 850 });
          }
          break;
        }

        case 'dogfight': {
          const enemyPos = aiOpponents.getNearestEnemyPosition(playerPos);
          if (enemyPos && !activeWaypoint) {
            activeWaypoint = [enemyPos.x, enemyPos.y, enemyPos.z];
            distanceToTargetM = Math.round(enemyPos.distanceTo(playerPos));
          }
          break;
        }

        case 'survival':
        case 'avoid_obstacles': {
          const needed = def.holdDurationSec ?? entry.target;
          entry.holdProgressSec = Math.min(needed, entry.holdProgressSec + dt);
          entry.progress = Math.min(entry.target, Math.floor((entry.holdProgressSec / needed) * entry.target));
          if (wp && !activeWaypoint) {
            activeWaypoint = [...wp.position];
            distanceToTargetM = Math.round(
              Math.hypot(playerPos.x - wp.position[0], playerPos.y - wp.position[1], playerPos.z - wp.position[2])
            );
          }
          if (entry.holdProgressSec >= needed) {
            entry.progress = entry.target;
            entry.completed = true;
            newlyCompleted.push({ label: def.label, scoreBonus: 750 });
          }
          break;
        }

        case 'landing': {
          const pad = wp ?? { position: [0, 62, 0] as [number, number, number], radius: 340 };
          const horizDist = Math.hypot(playerPos.x - pad.position[0], playerPos.z - pad.position[2]);
          const altDiff = Math.abs(playerPos.y - pad.position[1]);
          if (!activeWaypoint) {
            activeWaypoint = [...pad.position];
            distanceToTargetM = Math.round(horizDist);
          }
          if (onGround && gearDown && speedKts < 72 && horizDist < pad.radius && altDiff < 140) {
            entry.progress = entry.target;
            entry.completed = true;
            onStepAudio?.('checkpoint');
            newlyCompleted.push({ label: def.label, scoreBonus: 900 });
          }
          break;
        }

        case 'boss_battle': {
          if (bossStatus && bossStatus.active) {
            entry.progress = Math.max(0, Math.round(bossStatus.maxHp - bossStatus.hp));
            entry.target = Math.max(1, Math.round(bossStatus.maxHp));
            if (bossStatus.hp <= 0) {
              entry.progress = entry.target;
              entry.completed = true;
              newlyCompleted.push({ label: def.label, scoreBonus: 1800 });
            }
          }
          break;
        }
      }
    }

    // Update 3D guidance ring visibility & next-ring preview
    const primaryEntry = activeEntries[0];
    const primaryWp = primaryEntry?.waypoints[primaryEntry.waypointIndex];
    const nextWp = primaryEntry?.waypoints[primaryEntry.waypointIndex + 1];

    if (
      primaryWp &&
      primaryEntry.def.type !== 'collect_objects' &&
      (!primaryIsHiddenBeacon || distanceToTargetM < 1100)
    ) {
      this.waypointGroup.visible = true;
      this.activeRingMesh.visible = true;
      this.beaconBeam.visible = true;
      this.activeRingMesh.position.set(...primaryWp.position);
      this.activeRingMesh.rotation.z = elapsedTime * 1.1;
      const pulse = 1 + Math.sin(elapsedTime * 3.5) * 0.05;
      this.activeRingMesh.scale.setScalar(pulse);
      this.beaconBeam.position.set(primaryWp.position[0], primaryWp.position[1] + 190, primaryWp.position[2]);

      if (nextWp) {
        this.nextRingMesh.visible = true;
        this.nextRingMesh.position.set(...nextWp.position);
        this.activeRingMesh.lookAt(nextWp.position[0], primaryWp.position[1], nextWp.position[2]);
      } else {
        this.nextRingMesh.visible = false;
      }
    } else {
      this.activeRingMesh.visible = false;
      this.nextRingMesh.visible = false;
      this.beaconBeam.visible = false;
      this.waypointGroup.visible = this.collectibleMeshes.some((m) => m.mesh.visible);
    }

    const objectiveStates: ObjectiveRuntimeState[] = this.entries.map((e) => ({
      id: e.def.id,
      label: e.def.label,
      type: e.def.type,
      progress: e.progress,
      target: e.target,
      completed: e.completed,
      holdProgressSec: Math.round(e.holdProgressSec),
    }));

    const completedCount = this.entries.filter((e) => e.completed).length;
    const totalCount = this.entries.length;
    const allCompleted = totalCount > 0 && completedCount === totalCount;

    const lead = activeEntries[0];
    const activeLabel = lead
      ? `${lead.def.label} (${lead.progress}/${lead.target})`
      : 'ALL OBJECTIVES COMPLETE';

    return {
      objectiveStates,
      completedCount,
      totalCount,
      activeLabel,
      activeWaypoint,
      distanceToTargetM,
      beaconSignalStrength,
      newlyCompleted,
      allCompleted,
      failureReason,
    };
  }

  dispose(): void {
    this.clearCollectibles();
    this.scene.remove(this.waypointGroup);
    this.activeRingMesh.geometry.dispose();
    (this.activeRingMesh.material as THREE.Material).dispose();
    this.nextRingMesh.geometry.dispose();
    (this.nextRingMesh.material as THREE.Material).dispose();
    this.beaconBeam.geometry.dispose();
    (this.beaconBeam.material as THREE.Material).dispose();
  }
}
