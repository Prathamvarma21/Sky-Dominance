import * as THREE from 'three';
import type { AircraftAssetManager, LoadedAircraftRig } from '../aircraft/AircraftAssetManager.ts';
import type { AircraftId } from '../types/aircraft.ts';
import type { GraphicsSettings } from '../types/settings.ts';
import type { FictionalCombatSystem } from './FictionalCombatSystem.ts';

export interface OpponentDrone {
  id: number;
  rig: LoadedAircraftRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  hp: number;
  maxHp: number;
  alive: boolean;
  orbitPhase: number;
  orbitRadius: number;
  altitudeBase: number;
  fireTimer: number;
  markerRing: THREE.Mesh;
}

// Lightweight adversary tactical frame (2.2 MB GLB avoids 16 MB stalls during dogfights)
const OPPONENT_IDS: AircraftId[] = ['su30mki'];

export class AIOpponentController {
  public drones: OpponentDrone[] = [];
  private maxConcurrent = 3;
  private remainingToSpawn = 0;
  private nextId = 1;

  constructor(
    private scene: THREE.Scene,
    private aircraftAssets: AircraftAssetManager
  ) {}

  async spawnWave(
    totalCount: number,
    playerPos: THREE.Vector3,
    graphics: GraphicsSettings,
    concurrentCap = 3
  ): Promise<void> {
    this.clear();
    this.remainingToSpawn = Math.max(0, totalCount);
    this.maxConcurrent = Math.min(concurrentCap, Math.max(1, totalCount));

    const initial = Math.min(this.maxConcurrent, this.remainingToSpawn);
    this.remainingToSpawn -= initial;
    await Promise.all(
      Array.from({ length: initial }, (_, i) => this.spawnOne(playerPos, graphics, i))
    );
  }

  private async spawnOne(
    playerPos: THREE.Vector3,
    graphics: GraphicsSettings,
    indexHint: number
  ): Promise<void> {
    const acId = OPPONENT_IDS[this.nextId % OPPONENT_IDS.length];
    const rig = await this.aircraftAssets.buildAircraftRig(acId, undefined, graphics, {
      isOpponent: true,
    });
    if (rig.parts.gearFront) rig.parts.gearFront.visible = false;
    if (rig.parts.gearLeft) rig.parts.gearLeft.visible = false;
    if (rig.parts.gearRight) rig.parts.gearRight.visible = false;

    const angle = (indexHint * 2.1) + Math.random() * 0.8;
    const dist = 1400 + indexHint * 450;
    const startPos = new THREE.Vector3(
      playerPos.x + Math.cos(angle) * dist,
      Math.max(480, playerPos.y + (Math.random() - 0.3) * 320),
      playerPos.z - 1100 + Math.sin(angle) * dist
    );
    rig.root.position.copy(startPos);
    this.scene.add(rig.root);

    // Abstract targeting bracket ring around adversary drone
    const markerGeo = new THREE.RingGeometry(18, 21, 4);
    const markerMat = new THREE.MeshBasicMaterial({
      color: '#ff5252',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthTest: false,
    });
    const markerRing = new THREE.Mesh(markerGeo, markerMat);
    markerRing.renderOrder = 10;
    this.scene.add(markerRing);

    this.drones.push({
      id: this.nextId++,
      rig,
      pos: startPos,
      vel: new THREE.Vector3(0, 0, -180),
      quat: new THREE.Quaternion(),
      hp: 3,
      maxHp: 3,
      alive: true,
      orbitPhase: angle,
      orbitRadius: 950 + (indexHint % 3) * 420,
      altitudeBase: Math.max(520, startPos.y),
      fireTimer: 3.0 + Math.random() * 3.0,
      markerRing,
    });
  }

  getNearestAlive(pos: THREE.Vector3): OpponentDrone | null {
    let best: OpponentDrone | null = null;
    let bestD2 = Infinity;
    for (const d of this.drones) {
      if (!d.alive) continue;
      const d2 = d.pos.distanceToSquared(pos);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = d;
      }
    }
    return best;
  }

  update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    combat: FictionalCombatSystem,
    graphics: GraphicsSettings,
    getTerrainHeight: (x: number, z: number) => number,
    onDroneNeutralized: () => void,
    onPlayerHit: (dmg: number) => void
  ): void {
    const aliveList = this.drones.filter((d) => d.alive);
    if (aliveList.length < this.maxConcurrent && this.remainingToSpawn > 0) {
      this.remainingToSpawn -= 1;
      void this.spawnOne(playerPos, graphics, aliveList.length + 1);
    }

    for (const d of this.drones) {
      if (!d.alive) continue;

      d.orbitPhase += dt * 0.24;
      const targetX = playerPos.x + Math.cos(d.orbitPhase) * d.orbitRadius;
      const targetZ = playerPos.z + Math.sin(d.orbitPhase * 1.15) * d.orbitRadius;
      const groundH = getTerrainHeight(d.pos.x, d.pos.z);
      const targetY = Math.max(groundH + 210, d.altitudeBase + Math.sin(d.orbitPhase * 2.0) * 180);

      const desiredDir = new THREE.Vector3(
        targetX - d.pos.x,
        targetY - d.pos.y,
        targetZ - d.pos.z
      ).normalize();

      const currDir = d.vel.clone().normalize();
      currDir.lerp(desiredDir, 1 - Math.exp(-1.9 * dt)).normalize();
      const speed = 195 + Math.sin(elapsedTime + d.id) * 28;
      d.vel.copy(currDir).multiplyScalar(speed);
      d.pos.addScaledVector(d.vel, dt);

      // Bank aircraft visually into turn
      const lookMat = new THREE.Matrix4().lookAt(d.pos, d.pos.clone().add(currDir), new THREE.Vector3(0, 1, 0));
      const targetQuat = new THREE.Quaternion().setFromRotationMatrix(lookMat);
      d.quat.slerp(targetQuat, 1 - Math.exp(-4.0 * dt));

      d.rig.root.position.copy(d.pos);
      d.rig.root.quaternion.copy(d.quat);
      d.rig.afterburnerUniforms.uTime.value = elapsedTime;
      d.rig.afterburnerUniforms.uThrottle.value = 0.78;
      d.rig.afterburnerUniforms.uBoost.value = 0.25;
      this.aircraftAssets.setRigLOD(d.rig, d.pos.distanceTo(cameraPos));

      // Keep abstract target diamond facing camera and scaled subtly by distance
      d.markerRing.position.copy(d.pos);
      d.markerRing.lookAt(cameraPos);
      const distCam = d.pos.distanceTo(cameraPos);
      d.markerRing.scale.setScalar(THREE.MathUtils.clamp(distCam / 650, 0.85, 5.5));

      // Telegraphed arcade pulse fire when within engagement range
      d.fireTimer -= dt;
      if (d.fireTimer <= 0 && distCam < 1600) {
        d.fireTimer = 3.2 + Math.random() * 2.5;
        combat.fireOpponentPulse(d.pos, playerPos);
      }
    }

    // Check collisions with player pulses
    combat.update(
      dt,
      playerPos,
      this.drones.map((d) => ({
        pos: d.pos,
        radius: 28,
        alive: d.alive,
        onHit: () => {
          d.hp -= 1;
          if (d.hp <= 0 && d.alive) {
            d.alive = false;
            d.rig.root.visible = false;
            d.markerRing.visible = false;
            onDroneNeutralized();
          }
        },
      })),
      onPlayerHit
    );
  }

  applyWorldShift(dx: number, dz: number): void {
    for (const d of this.drones) {
      d.pos.x -= dx;
      d.pos.z -= dz;
      d.rig.root.position.copy(d.pos);
      d.markerRing.position.copy(d.pos);
    }
  }

  clear(): void {
    for (const d of this.drones) {
      this.scene.remove(d.rig.root);
      this.scene.remove(d.markerRing);
      d.markerRing.geometry.dispose();
      (d.markerRing.material as THREE.Material).dispose();
    }
    this.drones = [];
    this.remainingToSpawn = 0;
  }
}
