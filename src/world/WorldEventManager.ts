import * as THREE from 'three';
import { WORLD_LOCATIONS } from '../config/cosmeticsCatalog.ts';
import { AssetManager, normalizeWorldGLB } from '../core/AssetManager.ts';
import { gameEvents } from '../core/EventBus.ts';
import type { ProgressionSystem } from '../persistence/ProgressionSystem.ts';
import type { EnvironmentSpec } from '../types/environment.ts';
import type { GraphicsSettings } from '../types/settings.ts';

interface AmbientActor {
  root: THREE.Object3D;
  kind: 'plane' | 'helicopter' | 'ship' | 'vehicle';
  center: THREE.Vector3;
  radius: number;
  speedRad: number;
  phase: number;
  baseY: number;
}

interface AmbientCollectible {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  collected: boolean;
}

export class WorldEventManager {
  private group = new THREE.Group();
  private actors: AmbientActor[] = [];
  private collectibles: AmbientCollectible[] = [];
  private activeEnvSpec: EnvironmentSpec | null = null;
  private discoveryCooldown = 0;

  constructor(private scene: THREE.Scene, private assets: AssetManager) {
    this.group.name = 'OpenWorldSimulation';
    this.scene.add(this.group);
  }

  async populateForEnvironment(
    envSpec: EnvironmentSpec,
    graphics: GraphicsSettings
  ): Promise<void> {
    this.clear();
    this.activeEnvSpec = envSpec;

    const loadScaled = async (
      url: string,
      longestM: number,
      groundAtZero = false,
      rotationY = 0
    ): Promise<THREE.Object3D | null> => {
      try {
        const gltf = await this.assets.loadGLB(url);
        const clone = gltf.scene.clone(true);
        normalizeWorldGLB(clone, longestM, { groundAtZero, rotationY });
        const holder = new THREE.Group();
        holder.add(clone);
        return holder;
      } catch {
        return null;
      }
    };

    // Keep LOW/Android lean while populating vibrant ambient life on HIGH/MEDIUM/ULTRA
    const jobs: Promise<void>[] = [];

    // 1. Ambient Commercial / Civilian Aircraft orbiting high altitude
    jobs.push(
      loadScaled('./assets/models/aircraft/aeroplane.glb', 24).then((root) => {
        if (!root) return;
        this.group.add(root);
        this.actors.push({
          root,
          kind: 'plane',
          center: new THREE.Vector3(200, 1180, -1800),
          radius: 1750,
          speedRad: 0.055,
          phase: 0.3,
          baseY: 1180,
        });
      })
    );

    if (graphics.preset !== 'LOW') {
      // 2. Patrolling Helicopter around airfield / carrier basin
      jobs.push(
        loadScaled('./assets/models/aircraft/seahawk_helicopter.glb', 18).then((root) => {
          if (!root) return;
          this.group.add(root);
          const ctr = envSpec.hasCarrier
            ? new THREE.Vector3(1450, envSpec.waterLevel + 185, -1250)
            : new THREE.Vector3(240, envSpec.airfieldPosition[1] + 190, -450);
          this.actors.push({
            root,
            kind: 'helicopter',
            center: ctr,
            radius: 480,
            speedRad: 0.13,
            phase: 1.1,
            baseY: ctr.y,
          });
        })
      );

      // 3. Distant Heavy Transport Patrol (Atlas Loadmaster)
      jobs.push(
        loadScaled('./assets/models/aircraft/atlas_h400_loadmaster.glb', 42).then((root) => {
          if (!root) return;
          this.group.add(root);
          this.actors.push({
            root,
            kind: 'plane',
            center: new THREE.Vector3(-800, 1480, -2400),
            radius: 2200,
            speedRad: -0.042,
            phase: 2.6,
            baseY: 1480,
          });
        })
      );

      // 4. Moving Ground Service Vehicle near runway apron
      jobs.push(
        loadScaled('./assets/models/vehicles/service_vehicles_pack.glb', 22, true).then((root) => {
          if (!root) return;
          this.group.add(root);
          this.actors.push({
            root,
            kind: 'vehicle',
            center: new THREE.Vector3(96, envSpec.airfieldPosition[1], 120),
            radius: 90,
            speedRad: 0.09,
            phase: 0.5,
            baseY: envSpec.airfieldPosition[1],
          });
        })
      );
    }

    // 5. Maritime ships in ocean theaters (+X bow rotated -90 deg to +Z; keels seated below waterline)
    if (envSpec.hasOcean) {
      jobs.push(
        loadScaled('./assets/models/ships/coast_guard_vessel.glb', 88, true, -Math.PI / 2).then((root) => {
          if (!root) return;
          this.group.add(root);
          this.actors.push({
            root,
            kind: 'ship',
            center: new THREE.Vector3(480, envSpec.waterLevel - 2.2, -1800),
            radius: 820,
            speedRad: 0.022,
            phase: 0.7,
            baseY: envSpec.waterLevel - 2.2,
          });
        })
      );
      if (graphics.preset !== 'LOW') {
        jobs.push(
          loadScaled('./assets/models/ships/cargo_ship.glb', 165, true, -Math.PI / 2).then((root) => {
            if (!root) return;
            this.group.add(root);
            this.actors.push({
              root,
              kind: 'ship',
              center: new THREE.Vector3(-1250, envSpec.waterLevel - 16.0, -2100),
              radius: 1050,
              speedRad: -0.015,
              phase: 1.9,
              baseY: envSpec.waterLevel - 16.0,
            });
          })
        );
      }
    }

    await Promise.allSettled(jobs);

    // Ambient exploration sky caches (reward exploration Credits/XP in open world)
    const cacheCoords: [number, number, number][] = [
      [350, envSpec.airfieldPosition[1] + 280, -1400],
      [-720, envSpec.airfieldPosition[1] + 460, -2300],
      [980, envSpec.airfieldPosition[1] + 540, -1700],
      [-280, envSpec.airfieldPosition[1] + 720, -3200],
    ];
    const geo = new THREE.OctahedronGeometry(20, 0);
    for (const c of cacheCoords) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0284c7',
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.9,
      });
      const mesh = new THREE.Mesh(geo, mat);
      const pos = new THREE.Vector3(...c);
      mesh.position.copy(pos);
      this.group.add(mesh);
      this.collectibles.push({ mesh, pos, collected: false });
    }
  }

  update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    worldOriginOffset: THREE.Vector3,
    progression: ProgressionSystem
  ): void {
    for (const a of this.actors) {
      a.phase += dt * a.speedRad;
      const nx = a.center.x + Math.cos(a.phase) * a.radius;
      const nz = a.center.z + Math.sin(a.phase) * a.radius;
      const ny =
        a.kind === 'plane'
          ? a.baseY + Math.sin(elapsedTime * 0.4 + a.phase) * 35
          : a.baseY;
      a.root.position.set(nx, ny, nz);

      // Face tangent direction along orbit (planes/helicopters/rotated ships point bow/nose along +Z)
      const tx = -Math.sin(a.phase) * Math.sign(a.speedRad);
      const tz = Math.cos(a.phase) * Math.sign(a.speedRad);
      a.root.rotation.y = a.kind === 'vehicle' ? Math.atan2(tx, tz) + Math.PI : Math.atan2(tx, tz);
      if (a.kind === 'plane') {
        a.root.rotation.z = Math.sign(a.speedRad) * 0.22;
      }
    }

    // Collectibles detection
    for (const col of this.collectibles) {
      if (col.collected) continue;
      col.mesh.rotation.y += dt * 2.1;
      if (col.pos.distanceTo(playerPos) < 165) {
        col.collected = true;
        col.mesh.visible = false;
        progression.recordCollectible(120, 90);
        gameEvents.emit('audio:sfx', { type: 'collect' });
        gameEvents.emit('reward:toast', {
          credits: 120,
          xp: 90,
          label: 'AIRSPACE CACHE DISCOVERED',
        });
      }
    }

    // Landmark discovery detection (world-origin normalized)
    this.discoveryCooldown -= dt;
    if (this.discoveryCooldown <= 0 && this.activeEnvSpec) {
      this.discoveryCooldown = 0.5;
      const absX = playerPos.x + worldOriginOffset.x;
      const absZ = playerPos.z + worldOriginOffset.z;
      for (const loc of WORLD_LOCATIONS) {
        if (loc.environmentId !== this.activeEnvSpec.id) continue;
        if (progression.data.discoveredLocations.includes(loc.id)) continue;
        const d = Math.hypot(absX - loc.position[0], absZ - loc.position[1]);
        if (d < 780) {
          if (progression.discoverLocation(loc.id, loc.rewardCredits)) {
            gameEvents.emit('audio:sfx', { type: 'collect' });
            gameEvents.emit('world:discovered', {
              locationId: loc.id,
              title: loc.name,
              rewardCredits: loc.rewardCredits,
            });
            gameEvents.emit('reward:toast', {
              credits: loc.rewardCredits,
              xp: 120,
              label: `DISCOVERED: ${loc.name.toUpperCase()}`,
            });
          }
        }
      }
    }
  }

  applyWorldShift(dx: number, dz: number): void {
    for (const a of this.actors) {
      a.center.x -= dx;
      a.center.z -= dz;
    }
    for (const col of this.collectibles) {
      col.pos.x -= dx;
      col.pos.z -= dz;
      col.mesh.position.copy(col.pos);
    }
  }

  clear(): void {
    this.actors = [];
    for (const col of this.collectibles) {
      col.mesh.geometry.dispose();
      (col.mesh.material as THREE.Material).dispose();
    }
    this.collectibles = [];
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
  }

  dispose(): void {
    this.clear();
    this.scene.remove(this.group);
  }
}
