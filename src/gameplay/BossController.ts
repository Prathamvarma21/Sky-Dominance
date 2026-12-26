import * as THREE from 'three';
import type { AircraftAssetManager, LoadedAircraftRig } from '../aircraft/AircraftAssetManager.ts';
import { AssetManager, normalizeWorldGLB } from '../core/AssetManager.ts';
import { gameEvents } from '../core/EventBus.ts';
import type { BossId, BossStatus } from '../types/mission.ts';
import type { GraphicsSettings } from '../types/settings.ts';
import type { FictionalCombatSystem } from './FictionalCombatSystem.ts';

interface BossDefinitionSpec {
  id: BossId;
  name: string;
  subtitle: string;
  maxHp: number;
  maxPhases: number;
  hitRadius: number;
  modelType: 'ucav' | 'fortress' | 'su57';
}

const BOSS_SPECS: Record<BossId, BossDefinitionSpec> = {
  iron_guardian: {
    id: 'iron_guardian',
    name: 'IRON GUARDIAN',
    subtitle: 'HEAVY AUTONOMOUS INTERCEPTOR WING',
    maxHp: 22,
    maxPhases: 2,
    hitRadius: 56,
    modelType: 'ucav',
  },
  leviathan: {
    id: 'leviathan',
    name: 'LEVIATHAN',
    subtitle: 'AERIAL FORTRESS PLATFORM',
    maxHp: 34,
    maxPhases: 3,
    hitRadius: 88,
    modelType: 'fortress',
  },
  the_last_ace: {
    id: 'the_last_ace',
    name: 'CRIMSON ZERO // THE LAST ACE',
    subtitle: 'PROTOTYPE SUPERMANEUVERABLE RIVAL',
    maxHp: 26,
    maxPhases: 3,
    hitRadius: 48,
    modelType: 'su57',
  },
};

export class BossController {
  private bossRoot: THREE.Object3D | null = null;
  private aceRig: LoadedAircraftRig | null = null;
  private shieldHalo: THREE.Mesh | null = null;
  private markerRing: THREE.Mesh | null = null;

  public active = false;
  public bossId: BossId = 'iron_guardian';
  public pos = new THREE.Vector3();
  public vel = new THREE.Vector3(0, 0, -140);
  public hp = 20;
  public maxHp = 20;
  public phase = 1;
  private orbitAngle = 0;
  private fireTimer = 2.5;
  private defeatedEmitted = false;

  constructor(
    private scene: THREE.Scene,
    private assets: AssetManager,
    private aircraftAssets: AircraftAssetManager
  ) {}

  async spawnBoss(
    bossId: BossId,
    playerPos: THREE.Vector3,
    graphics: GraphicsSettings
  ): Promise<BossStatus> {
    this.clear();
    const spec = BOSS_SPECS[bossId];
    this.bossId = bossId;
    this.active = true;
    this.defeatedEmitted = false;
    this.hp = spec.maxHp;
    this.maxHp = spec.maxHp;
    this.phase = 1;
    this.orbitAngle = 0;
    this.fireTimer = 2.2;

    this.pos.set(playerPos.x + 260, Math.max(820, playerPos.y + 180), playerPos.z - 1650);

    if (spec.modelType === 'ucav') {
      const gltf = await this.assets.loadGLB('./assets/models/aircraft/ucav_drone.glb');
      const clone = gltf.scene.clone(true);
      normalizeWorldGLB(clone, 48, { groundAtZero: false, rotationY: Math.PI });
      this.bossRoot = new THREE.Group();
      this.bossRoot.add(clone);
    } else if (spec.modelType === 'fortress') {
      const gltf = await this.assets.loadGLB('./assets/models/bosses/boeing_b17g_flying_fortress.glb');
      const clone = gltf.scene.clone(true);
      normalizeWorldGLB(clone, 145, { groundAtZero: false, rotationY: Math.PI });
      this.bossRoot = new THREE.Group();
      this.bossRoot.add(clone);
    } else {
      this.aceRig = await this.aircraftAssets.buildAircraftRig('su57', 'su57_crimson_ace', graphics, {
        isOpponent: true,
      });
      if (this.aceRig.parts.gearFront) this.aceRig.parts.gearFront.visible = false;
      if (this.aceRig.parts.gearLeft) this.aceRig.parts.gearLeft.visible = false;
      if (this.aceRig.parts.gearRight) this.aceRig.parts.gearRight.visible = false;
      this.bossRoot = this.aceRig.root;
    }

    this.bossRoot.position.copy(this.pos);
    this.scene.add(this.bossRoot);

    const haloGeo = new THREE.TorusGeometry(spec.hitRadius * 0.65, 1.4, 8, 36);
    const haloMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.35,
    });
    this.shieldHalo = new THREE.Mesh(haloGeo, haloMat);
    this.bossRoot.add(this.shieldHalo);

    const markerGeo = new THREE.RingGeometry(32, 37, 4);
    const markerMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    });
    this.markerRing = new THREE.Mesh(markerGeo, markerMat);
    this.markerRing.renderOrder = 12;
    this.scene.add(this.markerRing);

    const status = this.getStatus();
    gameEvents.emit('audio:sfx', { type: 'boss_warn' });
    gameEvents.emit('boss:update', status);
    return status;
  }

  getStatus(): BossStatus {
    const spec = BOSS_SPECS[this.bossId];
    return {
      bossId: this.bossId,
      name: spec.name,
      subtitle: spec.subtitle,
      hp: this.hp,
      maxHp: this.maxHp,
      phase: this.phase,
      maxPhases: spec.maxPhases,
      active: this.active,
    };
  }

  getCombatTarget(combat: FictionalCombatSystem): {
    pos: THREE.Vector3;
    radius: number;
    alive: boolean;
    onHit: () => void;
  } | null {
    if (!this.active || this.hp <= 0) return null;
    const spec = BOSS_SPECS[this.bossId];
    return {
      pos: this.pos,
      radius: spec.hitRadius,
      alive: this.active && this.hp > 0,
      onHit: () => {
        this.hp = Math.max(0, this.hp - 1);
        const ratio = this.hp / Math.max(1, this.maxHp);
        const nextPhase =
          spec.maxPhases === 3
            ? ratio <= 0.34
              ? 3
              : ratio <= 0.67
              ? 2
              : 1
            : ratio <= 0.5
            ? 2
            : 1;

        if (nextPhase > this.phase) {
          this.phase = nextPhase;
          gameEvents.emit('audio:sfx', { type: 'boss_warn' });
          gameEvents.emit('hud:notification', {
            text: `${spec.name} ENTERED PHASE ${this.phase}`,
            tone: 'warn',
          });
        }

        if (this.hp <= 0 && !this.defeatedEmitted) {
          this.defeatedEmitted = true;
          this.active = false;
          combat.spawnImpactBurst(this.pos);
          combat.spawnImpactBurst(this.pos.clone().add(new THREE.Vector3(24, 12, -16)));
          if (this.bossRoot) this.bossRoot.visible = false;
          if (this.markerRing) this.markerRing.visible = false;
        }
        gameEvents.emit('boss:update', this.getStatus());
      },
    };
  }

  update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    combat: FictionalCombatSystem,
    groundHeightFn: (x: number, z: number) => number
  ): void {
    if (!this.active || !this.bossRoot) return;
    const spec = BOSS_SPECS[this.bossId];
    const phaseSpeed = 1 + (this.phase - 1) * 0.25;
    this.orbitAngle += dt * (spec.modelType === 'fortress' ? 0.14 : 0.34) * phaseSpeed;

    const orbitRad = spec.modelType === 'fortress' ? 1650 : 1200;
    const targetX = playerPos.x + Math.cos(this.orbitAngle) * orbitRad;
    const targetZ = playerPos.z + Math.sin(this.orbitAngle) * orbitRad - 300;
    const groundY = groundHeightFn(this.pos.x, this.pos.z) + 340;
    const targetY = Math.max(groundY, 820 + Math.sin(elapsedTime * 0.55) * (150 * this.phase));

    const desired = new THREE.Vector3(targetX - this.pos.x, targetY - this.pos.y, targetZ - this.pos.z);
    if (desired.lengthSq() > 0.1) {
      desired.normalize().multiplyScalar((spec.modelType === 'fortress' ? 118 : 195) * phaseSpeed);
    }
    this.vel.lerp(desired, Math.min(1, dt * 1.45));
    this.pos.addScaledVector(this.vel, dt);

    this.bossRoot.position.copy(this.pos);
    if (this.vel.lengthSq() > 1) {
      const fwd = this.vel.clone().normalize();
      const lookMat = new THREE.Matrix4().lookAt(
        new THREE.Vector3(0, 0, 0),
        fwd,
        new THREE.Vector3(0, 1, 0)
      );
      const q = new THREE.Quaternion().setFromRotationMatrix(lookMat);
      this.bossRoot.quaternion.slerp(q, Math.min(1, dt * 2.5));
    }

    if (this.shieldHalo) {
      this.shieldHalo.rotation.y += dt * 1.5 * phaseSpeed;
      this.shieldHalo.rotation.x += dt * 0.8;
    }

    if (this.markerRing) {
      this.markerRing.position.copy(this.pos);
      this.markerRing.lookAt(cameraPos);
      const camD = this.pos.distanceTo(cameraPos);
      this.markerRing.scale.setScalar(THREE.MathUtils.clamp(camD * 0.0032, 0.75, 3.2));
    }

    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && this.pos.distanceTo(playerPos) < 2600) {
      this.fireTimer = Math.max(1.2, (spec.modelType === 'fortress' ? 2.4 : 2.1) - this.phase * 0.3);
      combat.fireOpponentPulse(this.pos, playerPos);
    }
    if (this.hp < this.maxHp * 0.65 && Math.random() < dt * 10) {
      combat.spawnSmokePlume(this.pos, true);
    }
  }

  applyWorldShift(dx: number, dz: number): void {
    this.pos.x -= dx;
    this.pos.z -= dz;
    if (this.bossRoot) this.bossRoot.position.copy(this.pos);
    if (this.markerRing) this.markerRing.position.copy(this.pos);
  }

  clear(): void {
    this.active = false;
    if (this.bossRoot) {
      this.scene.remove(this.bossRoot);
      this.bossRoot = null;
    }
    this.aceRig = null;
    if (this.shieldHalo) {
      this.shieldHalo.geometry.dispose();
      (this.shieldHalo.material as THREE.Material).dispose();
      this.shieldHalo = null;
    }
    if (this.markerRing) {
      this.scene.remove(this.markerRing);
      this.markerRing.geometry.dispose();
      (this.markerRing.material as THREE.Material).dispose();
      this.markerRing = null;
    }
    gameEvents.emit('boss:update', null);
  }

  dispose(): void {
    this.clear();
  }
}
