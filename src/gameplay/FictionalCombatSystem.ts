import * as THREE from 'three';

interface PulseBolt {
  mesh: THREE.Mesh;
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  fromPlayer: boolean;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  active: boolean;
  vel: THREE.Vector3;
  life: number;
}

export class FictionalCombatSystem {
  private bolts: PulseBolt[] = [];
  private bursts: BurstParticle[] = [];
  private fireCooldown = 0;

  constructor(private scene: THREE.Scene) {
    const boltGeo = new THREE.CylinderGeometry(0.16, 0.16, 9.5, 6);
    boltGeo.rotateX(Math.PI / 2);

    const playerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.65, 2.35, 4.4) });
    const foeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.4, 1.35, 0.45) });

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

    const sparkGeo = new THREE.OctahedronGeometry(1.1, 0);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(4.2, 2.6, 0.75),
      transparent: true,
      opacity: 0.92,
    });
    for (let i = 0; i < 36; i++) {
      const mesh = new THREE.Mesh(sparkGeo, sparkMat.clone());
      mesh.visible = false;
      scene.add(mesh);
      this.bursts.push({
        mesh,
        active: false,
        vel: new THREE.Vector3(),
        life: 0,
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

    this.fireCooldown = 0.16;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion).normalize();

    // Subtle arcade aim assist within narrow forward cone
    if (targetAssistPos) {
      const toTgt = targetAssistPos.clone().sub(origin);
      const dist = toTgt.length();
      if (dist > 20 && dist < 2400) {
        toTgt.normalize();
        if (dir.dot(toTgt) > 0.94) {
          dir.lerp(toTgt, 0.72).normalize();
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
  }

  spawnImpactBurst(pos: THREE.Vector3): void {
    let spawned = 0;
    for (const p of this.bursts) {
      if (p.active) continue;
      p.active = true;
      p.life = 0.75;
      p.mesh.position.copy(pos);
      p.mesh.scale.setScalar(1.2);
      p.mesh.visible = true;
      p.vel.set(
        (Math.random() - 0.5) * 95,
        (Math.random() - 0.5) * 95,
        (Math.random() - 0.5) * 95
      );
      if (++spawned >= 10) break;
    }
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    enemies: { pos: THREE.Vector3; radius: number; alive: boolean; onHit: () => void }[],
    onPlayerHit: (damage: number) => void
  ): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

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
      } else {
        if (b.pos.distanceToSquared(playerPos) < 16 * 16) {
          b.active = false;
          b.mesh.visible = false;
          this.spawnImpactBurst(playerPos);
          onPlayerHit(8);
        }
      }
    }

    for (const p of this.bursts) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(1.0 + (0.75 - p.life) * 3.5);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life / 0.75);
    }
  }

  applyWorldShift(dx: number, dz: number): void {
    for (const b of this.bolts) {
      if (!b.active) continue;
      b.pos.x -= dx;
      b.pos.z -= dz;
      b.mesh.position.copy(b.pos);
    }
    for (const p of this.bursts) {
      if (!p.active) continue;
      p.mesh.position.x -= dx;
      p.mesh.position.z -= dz;
    }
  }

  clear(): void {
    for (const b of this.bolts) {
      b.active = false;
      b.mesh.visible = false;
    }
    for (const p of this.bursts) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

  dispose(): void {
    this.clear();
    for (const b of this.bolts) {
      this.scene.remove(b.mesh);
    }
    for (const p of this.bursts) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
  }
}
