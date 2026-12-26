import * as THREE from 'three';
import type { AircraftAssetManager, LoadedAircraftRig } from '../aircraft/AircraftAssetManager.ts';
import type { AssetManager } from '../core/AssetManager.ts';
import { normalizeWorldGLB } from '../core/AssetManager.ts';
import type { AircraftId } from '../types/aircraft.ts';
import type { AIPersonality } from '../types/mission.ts';
import type { GraphicsSettings } from '../types/settings.ts';
import type { FictionalCombatSystem } from './FictionalCombatSystem.ts';

export interface OpponentDrone {
  id: number;
  rig: LoadedAircraftRig | null;
  propRoot?: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  hp: number;
  maxHp: number;
  alive: boolean;
  personality: AIPersonality;
  isFriendly: boolean;
  isEscortTransport: boolean;
  orbitPhase: number;
  orbitRadius: number;
  altitudeBase: number;
  fireTimer: number;
  markerRing: THREE.Mesh;
}

const OPPONENT_IDS: AircraftId[] = ['su30mki', 'tejas', 'f35', 'rafale'];

export class AIOpponentController {
  public drones: OpponentDrone[] = [];
  private maxConcurrent = 3;
  private remainingToSpawn = 0;
  private nextId = 1;
  private activePersonality: AIPersonality = 'standard';
  private assetManager: AssetManager | null = null;

  constructor(
    private scene: THREE.Scene,
    private aircraftAssets: AircraftAssetManager,
    assets?: AssetManager
  ) {
    this.assetManager = assets ?? null;
  }

  setAssetManager(assets: AssetManager): void {
    this.assetManager = assets;
  }

  async spawnMissionSquadrons(
    config: {
      enemyCount?: number;
      personality?: AIPersonality;
      wingmanCount?: number;
      escortActive?: boolean;
      escortModel?: 'c18a' | 'atlas' | 'aeroplane';
    },
    playerPos: THREE.Vector3,
    graphics: GraphicsSettings,
    concurrentCap = 4
  ): Promise<void> {
    this.clear();

    const enemyCount = config.enemyCount ?? 0;
    this.activePersonality = config.personality ?? 'standard';
    this.remainingToSpawn = Math.max(0, enemyCount);
    this.maxConcurrent = Math.min(concurrentCap, Math.max(1, enemyCount));

    // Optional friendly escort transport
    if (config.escortActive) {
      await this.spawnFriendlyActor('transport', playerPos, graphics, 0, config.escortModel ?? 'c18a');
    }

    // Optional friendly wingmen
    const wingmen = config.wingmanCount ?? 0;
    for (let w = 0; w < wingmen; w++) {
      await this.spawnFriendlyActor('wingman', playerPos, graphics, w);
    }

    // Initial wave of hostile adversaries
    const initial = Math.min(this.maxConcurrent, this.remainingToSpawn);
    for (let i = 0; i < initial; i++) {
      this.remainingToSpawn -= 1;
      await this.spawnOne(playerPos, graphics, i, this.activePersonality);
    }
  }

  async spawnWave(
    totalCount: number,
    playerPos: THREE.Vector3,
    graphics: GraphicsSettings,
    concurrentCap = 3,
    personality: AIPersonality = 'standard'
  ): Promise<void> {
    await this.spawnMissionSquadrons(
      { enemyCount: totalCount, personality },
      playerPos,
      graphics,
      concurrentCap
    );
  }

  private async spawnFriendlyActor(
    personality: 'wingman' | 'transport' | 'civilian',
    playerPos: THREE.Vector3,
    graphics: GraphicsSettings,
    indexHint: number,
    escortModel: 'c18a' | 'atlas' | 'aeroplane' = 'c18a'
  ): Promise<void> {
    let rig: LoadedAircraftRig | null = null;
    let propRoot: THREE.Object3D | undefined;

    if (personality === 'transport' && this.assetManager) {
      const url =
        escortModel === 'atlas'
          ? './assets/models/aircraft/atlas_h400_loadmaster.glb'
          : escortModel === 'aeroplane'
          ? './assets/models/aircraft/aeroplane.glb'
          : './assets/models/aircraft/c18a_skylord_transport.glb';
      try {
        const gltf = await this.assetManager.loadGLB(url);
        const clone = gltf.scene.clone(true);
        normalizeWorldGLB(clone, escortModel === 'aeroplane' ? 28 : 42, {
          groundAtZero: false,
          rotationY: Math.PI,
        });
        propRoot = new THREE.Group();
        propRoot.add(clone);
        this.scene.add(propRoot);
      } catch {
        // Fallback to light friendly aircraft frame
        rig = await this.aircraftAssets.buildAircraftRig('tejas', undefined, graphics, { isOpponent: true });
      }
    } else {
      rig = await this.aircraftAssets.buildAircraftRig(
        personality === 'wingman' ? 'f22' : 'tejas',
        undefined,
        graphics,
        { isOpponent: true }
      );
    }

    if (rig) {
      if (rig.parts.gearFront) rig.parts.gearFront.visible = false;
      if (rig.parts.gearLeft) rig.parts.gearLeft.visible = false;
      if (rig.parts.gearRight) rig.parts.gearRight.visible = false;
      this.scene.add(rig.root);
    }

    const startPos =
      personality === 'transport'
        ? new THREE.Vector3(playerPos.x + 120, Math.max(520, playerPos.y + 45), playerPos.z - 520)
        : new THREE.Vector3(
            playerPos.x + (indexHint % 2 === 0 ? -150 : 150),
            Math.max(460, playerPos.y + 25),
            playerPos.z - 320
          );

    if (rig) rig.root.position.copy(startPos);
    if (propRoot) propRoot.position.copy(startPos);

    const markerGeo = new THREE.RingGeometry(18, 21, 4);
    const markerMat = new THREE.MeshBasicMaterial({
      color: personality === 'transport' ? '#fbbf24' : '#38bdf8',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
    });
    const markerRing = new THREE.Mesh(markerGeo, markerMat);
    markerRing.renderOrder = 10;
    this.scene.add(markerRing);

    this.drones.push({
      id: this.nextId++,
      rig,
      propRoot,
      pos: startPos,
      vel: new THREE.Vector3(0, 0, -140),
      quat: new THREE.Quaternion(),
      hp: personality === 'transport' ? 14 : 999,
      maxHp: personality === 'transport' ? 14 : 999,
      alive: true,
      personality,
      isFriendly: true,
      isEscortTransport: personality === 'transport',
      orbitPhase: indexHint * 1.4,
      orbitRadius: 400,
      altitudeBase: startPos.y,
      fireTimer: 2.2,
      markerRing,
    });
  }

  private async spawnOne(
    playerPos: THREE.Vector3,
    graphics: GraphicsSettings,
    indexHint: number,
    personality: AIPersonality
  ): Promise<void> {
    const acId = OPPONENT_IDS[this.nextId % OPPONENT_IDS.length];
    const rig = await this.aircraftAssets.buildAircraftRig(acId, undefined, graphics, {
      isOpponent: true,
    });
    if (rig.parts.gearFront) rig.parts.gearFront.visible = false;
    if (rig.parts.gearLeft) rig.parts.gearLeft.visible = false;
    if (rig.parts.gearRight) rig.parts.gearRight.visible = false;

    const angle = indexHint * 2.1 + Math.random() * 0.8;
    const dist = 1350 + indexHint * 420;
    const startPos = new THREE.Vector3(
      playerPos.x + Math.cos(angle) * dist,
      Math.max(480, playerPos.y + (Math.random() - 0.3) * 320),
      playerPos.z - 1050 + Math.sin(angle) * dist
    );
    rig.root.position.copy(startPos);
    this.scene.add(rig.root);

    const markerGeo = new THREE.RingGeometry(18, 21, 4);
    const markerMat = new THREE.MeshBasicMaterial({
      color: personality === 'elite' ? '#f43f5e' : '#ff5252',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.76,
      depthTest: false,
    });
    const markerRing = new THREE.Mesh(markerGeo, markerMat);
    markerRing.renderOrder = 10;
    this.scene.add(markerRing);

    const hpByPersonality =
      personality === 'rookie'
        ? 2
        : personality === 'elite'
        ? 5
        : personality === 'aggressive' || personality === 'defensive'
        ? 4
        : 3;

    this.drones.push({
      id: this.nextId++,
      rig,
      pos: startPos,
      vel: new THREE.Vector3(0, 0, -180),
      quat: new THREE.Quaternion(),
      hp: hpByPersonality,
      maxHp: hpByPersonality,
      alive: true,
      personality,
      isFriendly: false,
      isEscortTransport: false,
      orbitPhase: angle,
      orbitRadius: 900 + (indexHint % 3) * 400,
      altitudeBase: Math.max(520, startPos.y),
      fireTimer: 3.2 + Math.random() * 2.4,
      markerRing,
    });
  }

  getNearestAlive(pos: THREE.Vector3): OpponentDrone | null {
    let best: OpponentDrone | null = null;
    let bestD2 = Infinity;
    for (const d of this.drones) {
      if (!d.alive || d.isFriendly) continue;
      const d2 = d.pos.distanceToSquared(pos);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = d;
      }
    }
    return best;
  }

  getNearestEnemyPosition(pos: THREE.Vector3): THREE.Vector3 | null {
    return this.getNearestAlive(pos)?.pos.clone() ?? null;
  }

  getFriendlyLeadPosition(): THREE.Vector3 | null {
    const escort = this.drones.find((d) => d.alive && d.isEscortTransport);
    if (escort) return escort.pos.clone();
    const wingman = this.drones.find((d) => d.alive && d.isFriendly);
    return wingman ? wingman.pos.clone() : null;
  }

  isFriendlyEscortAlive(): boolean {
    const escort = this.drones.find((d) => d.isEscortTransport);
    return escort ? escort.alive && escort.hp > 0 : true;
  }

  update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    combat: FictionalCombatSystem,
    graphics: GraphicsSettings,
    groundHeightFn: (x: number, z: number) => number,
    onEnemyDestroyed: () => void,
    onPlayerHit: (damage: number) => void,
    extraCombatTargets: { pos: THREE.Vector3; radius: number; alive: boolean; onHit: () => void }[] = []
  ): void {
    // Respawn pending waves up to cap
    const hostileAliveList = this.drones.filter((d) => d.alive && !d.isFriendly);
    if (this.remainingToSpawn > 0 && hostileAliveList.length < this.maxConcurrent) {
      this.remainingToSpawn -= 1;
      void this.spawnOne(playerPos, graphics, hostileAliveList.length + 1, this.activePersonality);
    }

    const fwd = new THREE.Vector3();
    const desired = new THREE.Vector3();
    const escortTarget = this.drones.find((d) => d.alive && d.isEscortTransport);

    for (const d of this.drones) {
      if (!d.alive) {
        if (d.rig) d.rig.root.visible = false;
        if (d.propRoot) d.propRoot.visible = false;
        d.markerRing.visible = false;
        continue;
      }

      if (d.isEscortTransport) {
        // Transport cruises steadily forward along north corridor
        d.orbitPhase += dt * 0.08;
        const headingAngle = Math.sin(d.orbitPhase) * 0.35;
        desired.set(Math.sin(headingAngle) * 115, 0, -Math.cos(headingAngle) * 115);
        d.vel.lerp(desired, Math.min(1, dt * 1.4));
        d.pos.addScaledVector(d.vel, dt);
        const minG = groundHeightFn(d.pos.x, d.pos.z) + 280;
        d.pos.y = THREE.MathUtils.lerp(d.pos.y, Math.max(minG, d.altitudeBase), dt * 0.8);

        // Simulate occasional threat attrition on escort when bandits are alive nearby
        if (hostileAliveList.length > 0 && Math.random() < dt * 0.14) {
          d.hp = Math.max(0, d.hp - 1);
          if (d.hp <= 0) {
            d.alive = false;
            combat.spawnImpactBurst(d.pos);
          }
        }
      } else if (d.personality === 'wingman') {
        // Wingman tracks ahead-left of player in smooth formation
        const targetPos = new THREE.Vector3(
          playerPos.x - 160 + Math.sin(elapsedTime * 0.5) * 45,
          Math.max(460, playerPos.y + 28),
          playerPos.z - 220
        );
        desired.copy(targetPos).sub(d.pos).multiplyScalar(0.95);
        if (desired.lengthSq() > 260 * 260) {
          desired.setLength(260);
        }
        d.vel.lerp(desired, Math.min(1, dt * 2.2));
        d.pos.addScaledVector(d.vel, dt);
      } else {
        // Hostile personalities
        const speedMul =
          d.personality === 'elite'
            ? 1.24
            : d.personality === 'aggressive'
            ? 1.15
            : d.personality === 'rookie'
            ? 0.85
            : 1.0;

        d.orbitPhase += dt * (0.28 + (d.id % 3) * 0.08) * speedMul;
        const focusPos = escortTarget && d.id % 2 === 0 ? escortTarget.pos : playerPos;

        let targetX = focusPos.x + Math.cos(d.orbitPhase) * d.orbitRadius;
        let targetZ = focusPos.z + Math.sin(d.orbitPhase) * d.orbitRadius;
        let targetY = d.altitudeBase + Math.sin(elapsedTime * 0.65 + d.id) * 140;

        if (d.personality === 'aggressive' || d.personality === 'elite') {
          targetX = THREE.MathUtils.lerp(targetX, focusPos.x, 0.35);
          targetZ = THREE.MathUtils.lerp(targetZ, focusPos.z, 0.35);
        } else if (d.personality === 'defensive' && d.pos.distanceTo(playerPos) < 850) {
          targetX += Math.sin(elapsedTime * 4.5 + d.id) * 280;
          targetY += Math.cos(elapsedTime * 3.8 + d.id) * 180;
        }

        const groundFloor = groundHeightFn(d.pos.x, d.pos.z) + 190;
        targetY = Math.max(groundFloor, targetY);

        desired.set(targetX - d.pos.x, targetY - d.pos.y, targetZ - d.pos.z);
        if (desired.lengthSq() > 0.1) {
          desired.normalize().multiplyScalar(175 * speedMul);
        }

        const turnLerp = d.personality === 'elite' ? 2.4 : d.personality === 'rookie' ? 1.1 : 1.7;
        d.vel.lerp(desired, Math.min(1, dt * turnLerp));
        d.pos.addScaledVector(d.vel, dt);

        // Tactical energy bolt bursts
        d.fireTimer -= dt;
        const distToPlayer = d.pos.distanceTo(playerPos);
        if (d.fireTimer <= 0 && distToPlayer < 1950) {
          d.fireTimer =
            d.personality === 'elite'
              ? 2.2
              : d.personality === 'aggressive'
              ? 2.7
              : d.personality === 'rookie'
              ? 5.6
              : 3.9;
          combat.fireOpponentPulse(d.pos, playerPos);
        }

        if (d.hp < d.maxHp * 0.65 && Math.random() < dt * 8) {
          combat.spawnSmokePlume(d.pos, true);
        }
      }

      const activeRoot = d.rig ? d.rig.root : d.propRoot;
      if (activeRoot) {
        activeRoot.visible = true;
        activeRoot.position.copy(d.pos);
        if (d.vel.lengthSq() > 1) {
          fwd.copy(d.vel).normalize();
          const upVec = new THREE.Vector3(
            THREE.MathUtils.clamp(-fwd.x * 0.4, -0.5, 0.5),
            1,
            0
          ).normalize();
          const lookMat = new THREE.Matrix4().lookAt(
            new THREE.Vector3(0, 0, 0),
            fwd,
            upVec
          );
          d.quat.setFromRotationMatrix(lookMat);
          activeRoot.quaternion.slerp(d.quat, Math.min(1, dt * 3.5));
        }
      }

      d.markerRing.visible = true;
      d.markerRing.position.copy(d.pos);
      d.markerRing.lookAt(cameraPos);
      const camDist = d.pos.distanceTo(cameraPos);
      const scale = THREE.MathUtils.clamp(camDist * 0.0028, 0.55, 2.8);
      d.markerRing.scale.setScalar(scale);
    }

    const hitTargets: { pos: THREE.Vector3; radius: number; alive: boolean; onHit: () => void }[] = [
      ...this.drones
        .filter((d) => !d.isFriendly)
        .map((d) => ({
          pos: d.pos,
          radius: 40,
          alive: d.alive,
          onHit: () => {
            d.hp -= 1;
            if (d.hp <= 0) {
              d.alive = false;
              combat.spawnImpactBurst(d.pos);
              onEnemyDestroyed();
            }
          },
        })),
      ...extraCombatTargets,
    ];

    combat.update(dt, playerPos, hitTargets, onPlayerHit);
  }

  applyWorldShift(dx: number, dz: number): void {
    for (const d of this.drones) {
      d.pos.x -= dx;
      d.pos.z -= dz;
      if (d.rig) d.rig.root.position.copy(d.pos);
      if (d.propRoot) d.propRoot.position.copy(d.pos);
      d.markerRing.position.copy(d.pos);
    }
  }

  clear(): void {
    this.remainingToSpawn = 0;
    for (const d of this.drones) {
      if (d.rig) this.scene.remove(d.rig.root);
      if (d.propRoot) this.scene.remove(d.propRoot);
      this.scene.remove(d.markerRing);
      d.markerRing.geometry.dispose();
      (d.markerRing.material as THREE.Material).dispose();
    }
    this.drones = [];
  }

  dispose(): void {
    this.clear();
  }
}

export { AIOpponentController as AIController };
