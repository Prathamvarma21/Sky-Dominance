import * as THREE from 'three';

interface PulseBolt {
  mesh: THREE.Mesh;
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  fromPlayer: boolean;
}

interface SeekerMissile {
  mesh: THREE.Mesh;
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  smokeTimer: number;
  targetPos: THREE.Vector3 | null;
}

interface DecoyFlare {
  mesh: THREE.Mesh;
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  active: boolean;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  isSmoke: boolean;
}

export class FictionalCombatSystem {
  private bolts: PulseBolt[] = [];
  private missiles: SeekerMissile[] = [];
  private flares: DecoyFlare[] = [];
  private bursts: BurstParticle[] = [];

  private fireCooldown = 0;
  private seekerCooldown = 0;
  private flareCooldown = 0;
  private flareImmunityTimer = 0;
  private threatWarningTimer = 0;

  constructor(private scene: THREE.Scene) {
    const boltGeo = new THREE.CylinderGeometry(0.16, 0.16, 9.5, 6);
    boltGeo.rotateX(Math.PI / 2);

    const playerMat = new THREE.MeshBasicMaterial({ color: '#43B8FF' });
    const foeMat = new THREE.MeshBasicMaterial({ color: '#ff7043' });

    for (let i = 0; i < 42; i++) {
      const fromPlayer = i < 30;
      const mesh = new THREE.Mesh(boltGeo, fromPlayer ? playerMat : foeMat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.bolts.push({
        mesh,
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        fromPlayer,
      });
    }

    const mslGeo = new THREE.CylinderGeometry(0.28, 0.34, 4.6, 8);
    mslGeo.rotateX(Math.PI / 2);
    const mslMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#f59e0b',
      emissiveIntensity: 0.75,
      roughness: 0.3,
    });
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(mslGeo, mslMat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.missiles.push({
        mesh,
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        smokeTimer: 0,
        targetPos: null,
      });
    }

    const flareGeo = new THREE.OctahedronGeometry(0.85, 0);
    const flareMat = new THREE.MeshBasicMaterial({ color: '#fde047' });
    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(flareGeo, flareMat);
      mesh.visible = false;
      scene.add(mesh);
      this.flares.push({
        mesh,
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
      });
    }

    const sparkGeo = new THREE.OctahedronGeometry(1.1, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.9 });
    for (let i = 0; i < 52; i++) {
      const mesh = new THREE.Mesh(sparkGeo, sparkMat.clone());
      mesh.visible = false;
      scene.add(mesh);
      this.bursts.push({
        mesh,
        active: false,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.75,
        isSmoke: false,
      });
    }
  }

  firePlayerPulse(
    origin: THREE.Vector3,
    quaternion: THREE.Quaternion,
    aircraftSpeedMps: number,
    targetAssistPos?: THREE.Vector3 | null
  ): boolean {
    if (this.fireCooldown > 0) return false;
    const slot = this.bolts.find((b) => !b.active && b.fromPlayer);
    if (!slot) return false;

    this.fireCooldown = 0.15;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion).normalize();

    if (targetAssistPos) {
      const toTgt = targetAssistPos.clone().sub(origin);
      const dist = toTgt.length();
      if (dist > 20 && dist < 2400) {
        toTgt.normalize();
        if (dir.dot(toTgt) > 0.93) {
          dir.lerp(toTgt, 0.75).normalize();
          if (this.seekerCooldown <= 0) {
            this.fireSeekerMissile(origin, quaternion, aircraftSpeedMps, targetAssistPos);
          }
        }
      }
    }

    slot.active = true;
    slot.life = 2.1;
    slot.pos.copy(origin).addScaledVector(dir, 10);
    slot.vel.copy(dir).multiplyScalar(aircraftSpeedMps + 920);
    slot.mesh.position.copy(slot.pos);
    slot.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    slot.mesh.visible = true;
    return true;
  }

  fireSeekerMissile(
    origin: THREE.Vector3,
    quaternion: THREE.Quaternion,
    aircraftSpeedMps: number,
    targetPos: THREE.Vector3
  ): boolean {
    if (this.seekerCooldown > 0) return false;
    const slot = this.missiles.find((m) => !m.active);
    if (!slot) return false;

    this.seekerCooldown = 2.0;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion).normalize();
    slot.active = true;
    slot.life = 4.2;
    slot.smokeTimer = 0;
    slot.targetPos = targetPos;
    slot.pos.copy(origin).addScaledVector(dir, 12).add(new THREE.Vector3(0, -1.2, 0));
    slot.vel.copy(dir).multiplyScalar(Math.max(540, aircraftSpeedMps + 440));
    slot.mesh.position.copy(slot.pos);
    slot.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    slot.mesh.visible = true;
    return true;
  }

  tryDeployFlares(origin: THREE.Vector3, vel: THREE.Vector3, quaternion: THREE.Quaternion): boolean {
    if (this.flareCooldown > 0) return false;
    this.flareCooldown = 5.0;
    this.flareImmunityTimer = 1.65;
    this.threatWarningTimer = 0;

    // Deflect active enemy bolts mid-air
    for (const b of this.bolts) {
      if (b.active && !b.fromPlayer) {
        b.vel.x += (Math.random() - 0.5) * 420;
        b.vel.y -= 180;
        b.life = Math.min(b.life, 0.55);
      }
    }

    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion);
    const down = new THREE.Vector3(0, -1, 0).applyQuaternion(quaternion);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);

    let spawned = 0;
    for (const fl of this.flares) {
      if (fl.active) continue;
      fl.active = true;
      fl.life = 1.7;
      fl.pos.copy(origin).addScaledVector(back, 5);
      const sideSign = spawned % 2 === 0 ? 1 : -1;
      fl.vel
        .copy(vel)
        .multiplyScalar(0.35)
        .addScaledVector(right, sideSign * (32 + Math.random() * 24))
        .addScaledVector(down, 24 + Math.random() * 16)
        .addScaledVector(back, 22);
      fl.mesh.position.copy(fl.pos);
      fl.mesh.scale.setScalar(1.2);
      fl.mesh.visible = true;
      if (++spawned >= 6) break;
    }
    return true;
  }

  fireOpponentPulse(origin: THREE.Vector3, targetPos: THREE.Vector3): void {
    const slot = this.bolts.find((b) => !b.active && !b.fromPlayer);
    if (!slot) return;
    const dir = targetPos.clone().sub(origin).normalize();
    slot.active = true;
    slot.life = 2.4;
    slot.pos.copy(origin).addScaledVector(dir, 12);
    slot.vel.copy(dir).multiplyScalar(480);
    slot.mesh.position.copy(slot.pos);
    slot.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    slot.mesh.visible = true;
    this.threatWarningTimer = 1.8;
  }

  spawnImpactBurst(pos: THREE.Vector3): void {
    let spawned = 0;
    for (const p of this.bursts) {
      if (p.active) continue;
      p.active = true;
      p.isSmoke = false;
      p.maxLife = 0.8;
      p.life = 0.8;
      p.mesh.position.copy(pos);
      p.mesh.scale.setScalar(1.4);
      (p.mesh.material as THREE.MeshBasicMaterial).color.set('#ffd166');
      p.mesh.visible = true;
      p.vel.set(
        (Math.random() - 0.5) * 115,
        (Math.random() - 0.5) * 115,
        (Math.random() - 0.5) * 115
      );
      if (++spawned >= 12) break;
    }
  }

  spawnSmokePlume(pos: THREE.Vector3, heavy = false): void {
    const slot = this.bursts.find((p) => !p.active);
    if (!slot) return;
    slot.active = true;
    slot.isSmoke = true;
    slot.maxLife = heavy ? 1.45 : 0.7;
    slot.life = slot.maxLife;
    slot.mesh.position.copy(pos);
    slot.mesh.scale.setScalar(heavy ? 2.4 : 1.0);
    (slot.mesh.material as THREE.MeshBasicMaterial).color.set(heavy ? '#64748b' : '#cbd5e1');
    slot.mesh.visible = true;
    slot.vel.set(
      (Math.random() - 0.5) * 14,
      8 + Math.random() * 14,
      (Math.random() - 0.5) * 14
    );
  }

  getHudCombatState(): {
    seekerReady: boolean;
    flareReady: boolean;
    flareCooldownSec: number;
    incomingThreat: boolean;
  } {
    return {
      seekerReady: this.seekerCooldown <= 0,
      flareReady: this.flareCooldown <= 0,
      flareCooldownSec: Math.ceil(Math.max(0, this.flareCooldown)),
      incomingThreat: this.threatWarningTimer > 0,
    };
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    enemies: { pos: THREE.Vector3; radius: number; alive: boolean; onHit: () => void }[],
    onPlayerHit: (damage: number) => void
  ): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.seekerCooldown = Math.max(0, this.seekerCooldown - dt);
    this.flareCooldown = Math.max(0, this.flareCooldown - dt);
    this.flareImmunityTimer = Math.max(0, this.flareImmunityTimer - dt);
    this.threatWarningTimer = Math.max(0, this.threatWarningTimer - dt);

    for (const b of this.bolts) {
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        b.mesh.visible = false;
        continue;
      }
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);

      if (b.fromPlayer) {
        for (const e of enemies) {
          if (!e.alive) continue;
          if (b.pos.distanceToSquared(e.pos) < e.radius * e.radius) {
            b.active = false;
            b.mesh.visible = false;
            this.spawnImpactBurst(b.pos);
            e.onHit();
            break;
          }
        }
      } else if (this.flareImmunityTimer <= 0 && b.pos.distanceToSquared(playerPos) < 16 * 16) {
        b.active = false;
        b.mesh.visible = false;
        this.spawnImpactBurst(playerPos);
        onPlayerHit(8);
      }
    }

    // Guided Seeker Missiles
    for (const m of this.missiles) {
      if (!m.active) continue;
      m.life -= dt;
      if (m.life <= 0) {
        m.active = false;
        m.mesh.visible = false;
        continue;
      }
      if (m.targetPos) {
        const desiredDir = m.targetPos.clone().sub(m.pos).normalize();
        const curSpeed = m.vel.length();
        const newDir = m.vel.clone().normalize().lerp(desiredDir, Math.min(1, dt * 4.5)).normalize();
        m.vel.copy(newDir).multiplyScalar(curSpeed);
        m.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), newDir);
      }
      m.pos.addScaledVector(m.vel, dt);
      m.mesh.position.copy(m.pos);

      m.smokeTimer -= dt;
      if (m.smokeTimer <= 0) {
        m.smokeTimer = 0.045;
        this.spawnSmokePlume(m.pos, false);
      }

      for (const e of enemies) {
        if (!e.alive) continue;
        if (m.pos.distanceToSquared(e.pos) < (e.radius + 14) * (e.radius + 14)) {
          m.active = false;
          m.mesh.visible = false;
          this.spawnImpactBurst(m.pos);
          this.spawnImpactBurst(e.pos);
          // Seeker hit counts as 2 strike hits
          e.onHit();
          if (e.alive) e.onHit();
          break;
        }
      }
    }

    // Decoy Flares
    for (const fl of this.flares) {
      if (!fl.active) continue;
      fl.life -= dt;
      if (fl.life <= 0) {
        fl.active = false;
        fl.mesh.visible = false;
        continue;
      }
      fl.vel.y -= 28 * dt;
      fl.vel.multiplyScalar(1 - dt * 0.45);
      fl.pos.addScaledVector(fl.vel, dt);
      fl.mesh.position.copy(fl.pos);
      fl.mesh.scale.setScalar(Math.max(0.2, fl.life * 0.95));
    }

    // Explosion sparks & damage smoke plumes
    for (const p of this.bursts) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      const tNorm = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar((p.isSmoke ? 1.8 : 1.0) + tNorm * (p.isSmoke ? 5.2 : 3.5));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity =
        Math.max(0, (p.life / p.maxLife) * (p.isSmoke ? 0.55 : 0.92));
    }
  }

  applyWorldShift(dx: number, dz: number): void {
    for (const b of this.bolts) {
      if (!b.active) continue;
      b.pos.x -= dx;
      b.pos.z -= dz;
      b.mesh.position.copy(b.pos);
    }
    for (const m of this.missiles) {
      if (!m.active) continue;
      m.pos.x -= dx;
      m.pos.z -= dz;
      m.mesh.position.copy(m.pos);
    }
    for (const fl of this.flares) {
      if (!fl.active) continue;
      fl.pos.x -= dx;
      fl.pos.z -= dz;
      fl.mesh.position.copy(fl.pos);
    }
    for (const p of this.bursts) {
      if (!p.active) continue;
      p.mesh.position.x -= dx;
      p.mesh.position.z -= dz;
    }
  }

  clear(): void {
    this.flareImmunityTimer = 0;
    this.threatWarningTimer = 0;
    for (const b of this.bolts) {
      b.active = false;
      b.mesh.visible = false;
    }
    for (const m of this.missiles) {
      m.active = false;
      m.mesh.visible = false;
    }
    for (const fl of this.flares) {
      fl.active = false;
      fl.mesh.visible = false;
    }
    for (const p of this.bursts) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

  dispose(): void {
    this.clear();
    for (const b of this.bolts) this.scene.remove(b.mesh);
    for (const m of this.missiles) this.scene.remove(m.mesh);
    for (const fl of this.flares) this.scene.remove(fl.mesh);
    for (const p of this.bursts) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
  }
}
