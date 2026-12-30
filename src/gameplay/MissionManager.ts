import * as THREE from 'three';
import type { MissionDefinition, MissionRuntimeStatus, WaypointDef } from '../types/mission.ts';
import type { AIOpponentController } from './AIOpponentController.ts';

export class MissionManager {
  public activeMission: MissionDefinition | null = null;
  public status: MissionRuntimeStatus = {
    missionId: 'free_flight',
    completedTargets: 0,
    totalTargets: 0,
    elapsedSec: 0,
    remainingSec: 0,
    score: 0,
    objectiveText: 'FREE FLIGHT — EXPLORE AIRSPACE',
    activeWaypoint: null,
    distanceToTargetM: 0,
    finished: false,
    victory: false,
  };

  private waypointGroup = new THREE.Group();
  private activeRingMesh: THREE.Mesh;
  private nextRingMesh: THREE.Mesh;
  private beaconBeam: THREE.Mesh;
  private waypoints: WaypointDef[] = [];
  private waypointIdx = 0;
  private originOffsetRef = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    // Sleek holographic tactical octagonal HUD flight-gate (no cartoon thick torus pipe)
    const ringGeo = new THREE.RingGeometry(58, 60.5, 8);
    const activeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.45, 1.45, 2.3),
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.activeRingMesh = new THREE.Mesh(ringGeo, activeMat);

    const nextGeo = new THREE.RingGeometry(44, 45.6, 8);
    const nextMat = new THREE.MeshBasicMaterial({
      color: '#94A3B8',
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.nextRingMesh = new THREE.Mesh(nextGeo, nextMat);

    // Subtle atmospheric marker column instead of opaque cylinder pole
    const beamGeo = new THREE.CylinderGeometry(0.9, 1.8, 900, 8, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#43B8FF',
      transparent: true,
      opacity: 0.09,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beaconBeam = new THREE.Mesh(beamGeo, beamMat);

    this.waypointGroup.add(this.activeRingMesh, this.nextRingMesh, this.beaconBeam);
    this.waypointGroup.visible = false;
    scene.add(this.waypointGroup);
  }

  startMission(mission: MissionDefinition | null, modeLabel?: string): void {
    this.activeMission = mission;
    this.originOffsetRef.set(0, 0, 0);
    this.waypointIdx = 0;
    this.waypoints = mission?.waypoints ? mission.waypoints.map((w) => ({ ...w, position: [...w.position] })) : [];

    if (!mission) {
      this.waypointGroup.visible = false;
      this.status = {
        missionId: 'free_flight',
        completedTargets: 0,
        totalTargets: 0,
        elapsedSec: 0,
        remainingSec: 0,
        score: 0,
        objectiveText: modeLabel ?? 'FREE FLIGHT — EXPLORE AIRSPACE',
        activeWaypoint: null,
        distanceToTargetM: 0,
        finished: false,
        victory: false,
      };
      return;
    }

    this.status = {
      missionId: mission.id,
      completedTargets: 0,
      totalTargets: mission.targetCount,
      elapsedSec: 0,
      remainingSec: mission.timeLimitSec,
      score: 0,
      objectiveText: mission.objectiveSummary,
      activeWaypoint: this.waypoints[0]?.position ?? null,
      distanceToTargetM: 0,
      finished: false,
      victory: false,
    };
    this.syncRingVisuals();
  }

  applyWorldShift(dx: number, dz: number): void {
    this.originOffsetRef.x += dx;
    this.originOffsetRef.z += dz;
    for (const wp of this.waypoints) {
      wp.position[0] -= dx;
      wp.position[2] -= dz;
    }
    this.syncRingVisuals();
  }

  registerDroneNeutralized(): void {
    if (!this.activeMission || this.status.finished) return;
    if (
      this.activeMission.objectiveType !== 'dogfight' &&
      this.activeMission.objectiveType !== 'survival'
    ) {
      return;
    }
    this.status.completedTargets += 1;
    this.status.score += 420;
    if (this.status.completedTargets >= this.status.totalTargets) {
      this.completeVictory();
    }
  }

  registerCrash(reason = 'AIRFRAME LOST'): void {
    if (!this.activeMission || this.status.finished) return;
    this.status.finished = true;
    this.status.victory = false;
    this.status.failureReason = reason;
  }

  private completeVictory(): void {
    if (!this.activeMission) return;
    this.status.finished = true;
    this.status.victory = true;
    const timeBonus =
      this.activeMission.timeLimitSec > 0
        ? Math.max(0, Math.round(this.status.remainingSec * 14))
        : 600;
    this.status.score += timeBonus;
  }

  update(
    dt: number,
    elapsedTime: number,
    aircraftPos: THREE.Vector3,
    onGround: boolean,
    gearDown: boolean,
    speedKts: number,
    aiController: AIOpponentController,
    onCheckpointCleared: () => void
  ): MissionRuntimeStatus {
    if (!this.activeMission || this.status.finished) {
      return this.status;
    }

    this.status.elapsedSec += dt;
    if (this.activeMission.timeLimitSec > 0) {
      this.status.remainingSec = Math.max(0, this.activeMission.timeLimitSec - this.status.elapsedSec);
      if (this.status.remainingSec <= 0) {
        this.status.finished = true;
        this.status.victory = false;
        this.status.failureReason = 'MISSION TIME EXPIRED';
        return this.status;
      }
    }

    const objType = this.activeMission.objectiveType;

    if (objType === 'dogfight' || objType === 'survival') {
      this.waypointGroup.visible = false;
      const nearest = aiController.getNearestAlive(aircraftPos);
      if (nearest) {
        this.status.activeWaypoint = [nearest.pos.x, nearest.pos.y, nearest.pos.z];
        this.status.distanceToTargetM = Math.round(aircraftPos.distanceTo(nearest.pos));
      } else {
        this.status.activeWaypoint = null;
        this.status.distanceToTargetM = 0;
      }
      this.status.objectiveText = `${this.activeMission.objectiveSummary} (${this.status.completedTargets}/${this.status.totalTargets})`;
      return this.status;
    }

    // Waypoint / Checkpoint / Landing / Recon / Beacon progression
    const currentWp = this.waypoints[this.waypointIdx];
    if (!currentWp) return this.status;

    const wpPos = new THREE.Vector3(...currentWp.position);
    const dist = aircraftPos.distanceTo(wpPos);
    this.status.activeWaypoint = currentWp.position;
    this.status.distanceToTargetM = Math.round(dist);

    this.waypointGroup.visible = true;
    const pulse = 1.0 + Math.sin(elapsedTime * 3.8) * 0.06;
    this.activeRingMesh.scale.setScalar(pulse);
    this.activeRingMesh.rotation.z = elapsedTime * 0.6;

    const isFinalLandingGate =
      objType === 'landing' && this.waypointIdx === this.waypoints.length - 1;

    if (isFinalLandingGate) {
      const flatDist = Math.hypot(aircraftPos.x - wpPos.x, aircraftPos.z - wpPos.z);
      const safeTouchdown = onGround && gearDown && flatDist < currentWp.radius * 1.8 && speedKts < 185;
      this.status.objectiveText = gearDown
        ? 'TOUCH DOWN ON RUNWAY ZONE'
        : 'EXTEND LANDING GEAR [G] & REDUCE THROTTLE';
      if (safeTouchdown) {
        this.status.completedTargets += 1;
        this.status.score += 1250;
        onCheckpointCleared();
        this.completeVictory();
      }
      return this.status;
    }

    if (dist <= currentWp.radius) {
      this.status.completedTargets += 1;
      this.status.score += 380;
      this.waypointIdx += 1;
      onCheckpointCleared();
      if (this.waypointIdx >= this.waypoints.length) {
        this.completeVictory();
      } else {
        this.syncRingVisuals();
      }
    }

    const label = currentWp.label ? `${currentWp.label} ` : '';
    this.status.objectiveText = `${label}(${this.status.completedTargets}/${this.status.totalTargets})`;
    return this.status;
  }

  private syncRingVisuals(): void {
    const cur = this.waypoints[this.waypointIdx];
    if (!cur) {
      this.waypointGroup.visible = false;
      return;
    }
    this.waypointGroup.visible = true;
    this.activeRingMesh.position.set(...cur.position);
    this.beaconBeam.position.set(cur.position[0], cur.position[1], cur.position[2]);

    const nxt = this.waypoints[this.waypointIdx + 1];
    if (nxt) {
      this.nextRingMesh.visible = true;
      this.nextRingMesh.position.set(...nxt.position);
      this.activeRingMesh.lookAt(nxt.position[0], cur.position[1], nxt.position[2]);
    } else {
      this.nextRingMesh.visible = false;
    }
  }

  dispose(): void {
    this.scene.remove(this.waypointGroup);
    this.activeRingMesh.geometry.dispose();
    (this.activeRingMesh.material as THREE.Material).dispose();
    this.nextRingMesh.geometry.dispose();
    (this.nextRingMesh.material as THREE.Material).dispose();
    this.beaconBeam.geometry.dispose();
    (this.beaconBeam.material as THREE.Material).dispose();
  }
}
