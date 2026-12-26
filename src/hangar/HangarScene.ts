import * as THREE from 'three';
import type { AircraftAssetManager, LoadedAircraftRig } from '../aircraft/AircraftAssetManager.ts';
import { AIRCRAFT_CATALOG } from '../config/aircraftCatalog.ts';
import { normalizeWorldGLB, type AssetManager } from '../core/AssetManager.ts';
import type { RenderingEngine } from '../core/RenderingEngine.ts';
import type { AircraftId } from '../types/aircraft.ts';
import type { GraphicsSettings } from '../types/settings.ts';

export class HangarScene {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;

  private hangarRoot: THREE.Object3D | null = null;
  private activeRig: LoadedAircraftRig | null = null;
  private dustPoints: THREE.Points | null = null;
  private keySpotLight: THREE.SpotLight;
  private doorSunlight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private hdriApplied = false;

  private orbitMode = false;
  private yaw = 0.62;
  private pitch = 0.14;
  private distance = 16.5;
  private targetOffset = new THREE.Vector3(-2.1, 1.35, 0);

  public showcase = {
    gearDown: true,
    canopyOpen: false,
    afterburner: false,
    lightsOn: true,
    demoSweep: false,
  };
  private canopyBlend = 0;
  private heightY = 1.65;

  constructor(
    private assets: AssetManager,
    private aircraftAssets: AircraftAssetManager,
    private rendering: RenderingEngine
  ) {
    this.camera = new THREE.PerspectiveCamera(
      38,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.2,
      220
    );

    this.scene.background = new THREE.Color('#0f1318');
    this.scene.fog = new THREE.FogExp2('#151a22', 0.011);

    // Natural industrial hangar hemisphere illumination (no excessive blue tint)
    const hemi = new THREE.HemisphereLight('#c8d4e0', '#2b2e33', 0.65);
    this.scene.add(hemi);

    // Crisp overhead high-bay industrial floodlight
    this.keySpotLight = new THREE.SpotLight('#fff6eb', 240, 65, Math.PI / 3.8, 0.55, 1.35);
    this.keySpotLight.position.set(5, 16, -4);
    this.keySpotLight.castShadow = true;
    this.keySpotLight.shadow.mapSize.set(1024, 1024);
    this.keySpotLight.shadow.bias = -0.00025;
    this.keySpotLight.shadow.normalBias = 0.02;
    this.scene.add(this.keySpotLight);
    this.scene.add(this.keySpotLight.target);

    // Natural daylight spilling through opened front hangar doors
    this.doorSunlight = new THREE.DirectionalLight('#f8e4c8', 1.45);
    this.doorSunlight.position.set(-10, 12, -26);
    this.scene.add(this.doorSunlight);

    // Subtle cool skylight bounce from opposite bay
    this.fillLight = new THREE.DirectionalLight('#b6c8dc', 0.55);
    this.fillLight.position.set(14, 7, 16);
    this.scene.add(this.fillLight);

    this.rendering.applyProceduralHangarEnvironment(this.scene);
    this.buildSubtleDust();
  }

  private buildSubtleDust(): void {
    const nDust = 160;
    const dPos = new Float32Array(nDust * 3);
    for (let i = 0; i < nDust; i++) {
      dPos[i * 3] = (Math.random() - 0.5) * 28;
      dPos[i * 3 + 1] = 0.6 + Math.random() * 10;
      dPos[i * 3 + 2] = (Math.random() - 0.5) * 28;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    const dMat = new THREE.PointsMaterial({
      color: '#e5e7eb',
      size: 0.045,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dGeo, dMat);
    this.scene.add(this.dustPoints);
  }

  async init(graphics: GraphicsSettings, aircraftId: AircraftId, liveryId?: string): Promise<void> {
    if (!this.hdriApplied) {
      try {
        const hangarHdr = await this.assets.loadHDRI('./assets/hdri/hangar_interior.hdr');
        this.rendering.applyEnvironmentFromEquirect(hangarHdr, this.scene, 0.82);
        this.hdriApplied = true;
      } catch {
        // Fallback procedural hangar environment remains active
      }
    }

    if (!this.hangarRoot) {
      const tier = graphics.textureTier;
      const concBase = `./assets/textures/pbr/hangar_concrete/${tier}`;
      const steelBase = `./assets/textures/pbr/industrial_steel/${tier}`;

      const [
        gltf,
        floorAlb,
        floorNorm,
        floorRough,
        floorAo,
        steelAlb,
        steelNorm,
        steelRough,
        steelAo,
        horizonHdr,
      ] = await Promise.all([
        this.assets.loadGLB('./assets/models/hangar/hangar.glb'),
        this.assets.loadTexture(`${concBase}/albedo.jpg`, { repeat: true, srgb: true }).catch(() => null),
        this.assets.loadTexture(`${concBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${concBase}/roughness.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${concBase}/ao.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${steelBase}/albedo.jpg`, { repeat: true, srgb: true }).catch(() => null),
        this.assets.loadTexture(`${steelBase}/normal.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${steelBase}/roughness.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture(`${steelBase}/ao.png`, { repeat: true, srgb: false }).catch(() => null),
        this.assets.loadTexture('./assets/art/loading_bg.jpg', { repeat: false, srgb: true }).catch(() => null),
      ]);

      for (const t of [floorAlb, floorNorm, floorRough, floorAo]) {
        t?.repeat.set(9, 10);
      }
      for (const t of [steelAlb, steelNorm, steelRough, steelAo]) {
        t?.repeat.set(8, 3);
      }

      this.hangarRoot = gltf.scene.clone(true);
      this.hangarRoot.traverse((obj) => {
        if (obj.name.includes('equipment')) {
          obj.visible = false;
          return;
        }
        if (!(obj instanceof THREE.Mesh)) return;
        obj.receiveShadow = true;
        if (!(obj.material instanceof THREE.MeshStandardMaterial)) return;

        if (obj.material.name === 'hangar_concrete_floor') {
          // Real matte concrete PBR (not polished mirror!)
          if (floorAlb) obj.material.map = floorAlb;
          if (floorNorm) obj.material.normalMap = floorNorm;
          if (floorRough) obj.material.roughnessMap = floorRough;
          if (floorAo) obj.material.aoMap = floorAo;
          obj.material.color.set('#b8bcc2');
          obj.material.roughness = 0.84;
          obj.material.metalness = 0.04;
          obj.material.envMapIntensity = 0.55;
          obj.material.needsUpdate = true;
        } else if (
          obj.material.name === 'hangar_steel_wall' ||
          obj.material.name === 'hangar_truss_beam'
        ) {
          if (steelAlb) obj.material.map = steelAlb;
          if (steelNorm) obj.material.normalMap = steelNorm;
          if (steelRough) obj.material.roughnessMap = steelRough;
          if (steelAo) obj.material.aoMap = steelAo;
          obj.material.color.set('#a8b0b8');
          obj.material.metalness = 0.68;
          obj.material.roughness = 0.52;
          obj.material.envMapIntensity = 0.72;
          obj.material.needsUpdate = true;
        } else {
          obj.material.envMapIntensity = 0.68;
        }
      });

      if (horizonHdr) {
        const bgPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(82, 36),
          new THREE.MeshBasicMaterial({ map: horizonHdr, color: '#bcc6d2' })
        );
        bgPlane.position.set(0, 10, -48);
        this.hangarRoot.add(bgPlane);
      }

      this.scene.add(this.hangarRoot);

      try {
        const vehGltf = await this.assets.loadGLB('./assets/models/vehicles/service_vehicles_pack.glb');
        const vehClone = vehGltf.scene.clone(true);
        normalizeWorldGLB(vehClone, 11.5, { groundAtZero: true, rotationY: 0.45 });
        vehClone.position.set(13.5, 0, -5.5);
        this.hangarRoot.add(vehClone);
      } catch {
        // Optional service prop
      }
    }

    await this.showAircraft(aircraftId, liveryId, graphics);
  }

  async showAircraft(
    aircraftId: AircraftId,
    liveryId: string | undefined,
    graphics: GraphicsSettings
  ): Promise<void> {
    if (this.activeRig) {
      this.scene.remove(this.activeRig.root);
      this.activeRig = null;
    }

    const rig = await this.aircraftAssets.buildAircraftRig(aircraftId, liveryId, graphics);
    this.heightY = this.showcase.gearDown ? 1.9 : 2.25;
    rig.root.position.set(0, this.heightY, 0);
    this.activeRig = rig;
    this.scene.add(rig.root);
    this.applyShowcaseImmediate();
  }

  setShowcaseFunction(patch: Partial<typeof this.showcase>): void {
    Object.assign(this.showcase, patch);
    this.applyShowcaseImmediate();
  }

  private applyShowcaseImmediate(): void {
    if (!this.activeRig) return;
    const { parts, afterburnerMeshes } = this.activeRig;
    for (const g of [parts.gearFront, parts.gearLeft, parts.gearRight]) {
      if (g) g.visible = this.showcase.gearDown;
    }
    for (const m of parts.gearDownMeshes) m.visible = this.showcase.gearDown;
    for (const m of parts.gearUpMeshes) m.visible = !this.showcase.gearDown;
    for (const l of parts.landingLightMeshes) l.visible = this.showcase.lightsOn && this.showcase.gearDown;
    for (const plume of afterburnerMeshes) {
      plume.visible = this.showcase.afterburner;
      plume.scale.set(1.1, 1.1, 1.25);
    }
  }

  applyLivery(aircraftId: AircraftId, liveryId: string): void {
    if (!this.activeRig || this.activeRig.spec.id !== aircraftId) return;
    const spec = AIRCRAFT_CATALOG[aircraftId];
    const liv = spec.liveries.find((l) => l.id === liveryId) ?? spec.liveries[0];
    this.aircraftAssets.applyLivery(this.activeRig, liv);
  }

  setInteractiveMode(interactive: boolean): void {
    this.orbitMode = interactive;
    if (interactive) {
      this.targetOffset.set(0, 1.25, 0);
      this.distance = 15.0;
    } else {
      this.targetOffset.set(-2.1, 1.35, 0);
      this.distance = 16.5;
    }
  }

  addOrbitDrag(dx: number, dy: number): void {
    if (!this.orbitMode) return;
    this.yaw -= dx * 0.007;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.005, 0.04, 0.72);
  }

  addZoom(delta: number): void {
    if (!this.orbitMode) return;
    this.distance = THREE.MathUtils.clamp(this.distance + delta * 0.015, 9.5, 25.0);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, elapsedTime: number): void {
    if (!this.orbitMode) {
      this.yaw = 0.56 + Math.sin(elapsedTime * 0.12) * 0.24;
      this.pitch = 0.14 + Math.cos(elapsedTime * 0.1) * 0.03;
    }

    if (this.dustPoints) {
      this.dustPoints.rotation.y = elapsedTime * 0.012;
    }

    const cosP = Math.cos(this.pitch);
    const camX = Math.sin(this.yaw) * cosP * this.distance + this.targetOffset.x * 0.35;
    const camY = Math.max(0.85, Math.sin(this.pitch) * this.distance + 1.15);
    const camZ = -Math.cos(this.yaw) * cosP * this.distance;

    const desiredPos = new THREE.Vector3(camX, camY, camZ);
    this.camera.position.lerp(desiredPos, 1 - Math.exp(-5.0 * dt));
    this.camera.lookAt(this.targetOffset);

    if (this.activeRig) {
      this.activeRig.mixer.update(dt);
      const { parts, afterburnerUniforms, navPointLights } = this.activeRig;

      // Canopy hinge showcase animation
      const targetCanopy = this.showcase.canopyOpen ? 1 : 0;
      this.canopyBlend = THREE.MathUtils.lerp(this.canopyBlend, targetCanopy, 1 - Math.exp(-7.0 * dt));
      if (parts.canopyHinge) {
        parts.canopyHinge.rotation.x = this.canopyBlend * 0.54;
      }

      // Smooth gear hover attitude when retracted in showcase
      const targetY = this.showcase.gearDown ? 1.65 : 2.25 + Math.sin(elapsedTime * 1.4) * 0.08;
      this.heightY = THREE.MathUtils.lerp(this.heightY, targetY, 1 - Math.exp(-5.0 * dt));
      this.activeRig.root.position.y = this.heightY;

      // Subtle flight attitude / surface sweep when Demo Sweep enabled
      if (this.showcase.demoSweep) {
        this.activeRig.root.rotation.z = Math.sin(elapsedTime * 1.1) * 0.14;
        this.activeRig.root.rotation.x = Math.cos(elapsedTime * 0.85) * 0.07;
      } else {
        this.activeRig.root.rotation.z = THREE.MathUtils.lerp(this.activeRig.root.rotation.z, 0, 1 - Math.exp(-6 * dt));
        this.activeRig.root.rotation.x = THREE.MathUtils.lerp(this.activeRig.root.rotation.x, 0, 1 - Math.exp(-6 * dt));
      }

      afterburnerUniforms.uTime.value = elapsedTime;
      afterburnerUniforms.uThrottle.value = this.showcase.afterburner ? 1.0 : 0.0;
      afterburnerUniforms.uBoost.value = this.showcase.afterburner ? 1.0 : 0.0;

      const strobe = this.showcase.lightsOn ? (Math.sin(elapsedTime * 5.0) > 0.72 ? 2.6 : 0.65) : 0;
      for (const l of navPointLights) l.intensity = strobe;
    }
  }
}
