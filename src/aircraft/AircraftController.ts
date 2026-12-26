import * as THREE from 'three';
import type { LoadedAircraftRig } from './AircraftAssetManager.ts';
import type { FlightInputAxes } from './ArcadeFlightPhysics.ts';

const TRAIL_POINTS = 48;

export class AircraftController {
  public rig: LoadedAircraftRig | null = null;
  private gearDeployed = false;
  private gearBlend = 0; // 0 = retracted, 1 = deployed
  private trailColor = 0xe6f1ff;
  private vaporConeMesh: THREE.Mesh | null = null;
  private vaporConeMat: THREE.MeshBasicMaterial | null = null;
  private contactShadowMesh: THREE.Mesh | null = null;
  private contactShadowMat: THREE.MeshBasicMaterial | null = null;
  private contactShadowTex: THREE.CanvasTexture | null = null;
  private wingtipTrails: {
    line: THREE.Line;
    positions: Float32Array;
    points: THREE.Vector3[];
    material: THREE.LineBasicMaterial;
  }[] = [];

  setTrailColor(hexColor: string): void {
    const col = new THREE.Color(hexColor);
    this.trailColor = col.getHex();
    for (const tr of this.wingtipTrails) {
      tr.material.color.setHex(this.trailColor);
    }
  }

  attachRig(rig: LoadedAircraftRig, scene: THREE.Scene, startGearDown: boolean): void {
    this.detachRig(scene);
    this.rig = rig;
    this.gearDeployed = startGearDown;
    this.gearBlend = startGearDown ? 1 : 0;
    this.applyGearPose(this.gearBlend);

    // Transonic Mach ~1.0 Prandtl-Glauert vapor shock cone
    const coneGeo = new THREE.ConeGeometry(4.2, 6.0, 24, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xeef6ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.position.set(0, 0.25, 1.35);
    coneMesh.visible = false;
    rig.root.add(coneMesh);
    this.vaporConeMesh = coneMesh;
    this.vaporConeMat = coneMat;

    scene.add(rig.root);

    // Soft Ground Contact Shadow projected onto runway/carrier deck below aircraft
    const shCanvas = document.createElement('canvas');
    shCanvas.width = 128;
    shCanvas.height = 128;
    const ctx = shCanvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,0.68)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    this.contactShadowTex = new THREE.CanvasTexture(shCanvas);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const shGeo = new THREE.PlaneGeometry(15, 19);
    shGeo.rotateX(-Math.PI / 2);
    this.contactShadowMesh = new THREE.Mesh(shGeo, this.contactShadowMat);
    this.contactShadowMesh.renderOrder = 2;
    scene.add(this.contactShadowMesh);

    // Wingtip condensation ribbon trails
    for (let i = 0; i < 2; i++) {
      const positions = new Float32Array(TRAIL_POINTS * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({
        color: this.trailColor,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      scene.add(line);
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k < TRAIL_POINTS; k++) pts.push(new THREE.Vector3());
      this.wingtipTrails.push({ line, positions, points: pts, material: mat });
    }
  }

  detachRig(scene: THREE.Scene): void {
    if (this.vaporConeMesh && this.rig) {
      this.rig.root.remove(this.vaporConeMesh);
      this.vaporConeMesh.geometry.dispose();
      this.vaporConeMat?.dispose();
      this.vaporConeMesh = null;
      this.vaporConeMat = null;
    }
    if (this.contactShadowMesh) {
      scene.remove(this.contactShadowMesh);
      this.contactShadowMesh.geometry.dispose();
      this.contactShadowMat?.dispose();
      this.contactShadowTex?.dispose();
      this.contactShadowMesh = null;
      this.contactShadowMat = null;
      this.contactShadowTex = null;
    }
    if (this.rig) {
      scene.remove(this.rig.root);
      this.rig = null;
    }
    for (const tr of this.wingtipTrails) {
      scene.remove(tr.line);
      tr.line.geometry.dispose();
      tr.material.dispose();
    }
    this.wingtipTrails = [];
  }

  setGearTarget(down: boolean): void {
    if (this.gearDeployed === down) return;
    this.gearDeployed = down;
    if (!this.rig) return;

    const clipName = down ? 'landing_gear_extend' : 'landing_gear_retract';
    const otherName = down ? 'landing_gear_retract' : 'landing_gear_extend';
    const action = this.rig.clips[clipName];
    const other = this.rig.clips[otherName];
    if (action) {
      other?.stop();
      action.reset().play();
    }
  }

  update(
    dt: number,
    elapsedTime: number,
    position: THREE.Vector3,
    quaternion: THREE.Quaternion,
    input: FlightInputAxes,
    throttle: number,
    boostActive: boolean,
    speedKts: number,
    gForce: number,
    cameraPos: THREE.Vector3,
    assetManager: { setRigLOD: (rig: LoadedAircraftRig, dist: number) => void },
    groundHeightAtPos = 0
  ): void {
    if (!this.rig) return;

    this.rig.root.position.copy(position);
    this.rig.root.quaternion.copy(quaternion);
    this.rig.mixer.update(dt);

    // Grounded Contact Shadow projection near runway / carrier deck
    if (this.contactShadowMesh && this.contactShadowMat) {
      const agl = Math.max(0, position.y - groundHeightAtPos);
      if (agl < 65) {
        this.contactShadowMesh.visible = true;
        this.contactShadowMesh.position.set(position.x, groundHeightAtPos + 0.08, position.z);
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
        this.contactShadowMesh.rotation.y = Math.atan2(forward.x, forward.z);
        const spread = 1 + agl * 0.025;
        this.contactShadowMesh.scale.set(spread, 1, spread);
        this.contactShadowMat.opacity = Math.max(0, (1 - agl / 65) * 0.72);
      } else {
        this.contactShadowMesh.visible = false;
      }
    }

    // Distance-based LOD switch
    const camDist = position.distanceTo(cameraPos);
    assetManager.setRigLOD(this.rig, camDist);

    // Smooth landing gear backup interpolation if clip isn't active
    const targetGear = this.gearDeployed ? 1 : 0;
    this.gearBlend = THREE.MathUtils.lerp(this.gearBlend, targetGear, 1 - Math.exp(-4.5 * dt));
    if (!Object.values(this.rig.clips).some((a) => a.isRunning())) {
      this.applyGearPose(this.gearBlend);
    }

    // Animated trailing-edge control surfaces responding to live stick input
    const leftDeflect = THREE.MathUtils.clamp(input.pitch * 0.35 + input.roll * 0.32, -0.45, 0.45);
    const rightDeflect = THREE.MathUtils.clamp(input.pitch * 0.35 - input.roll * 0.32, -0.45, 0.45);
    if (this.rig.parts.csLeft) {
      this.rig.parts.csLeft.rotation.x = THREE.MathUtils.lerp(
        this.rig.parts.csLeft.rotation.x,
        leftDeflect,
        1 - Math.exp(-12 * dt)
      );
    }
    if (this.rig.parts.csRight) {
      this.rig.parts.csRight.rotation.x = THREE.MathUtils.lerp(
        this.rig.parts.csRight.rotation.x,
        rightDeflect,
        1 - Math.exp(-12 * dt)
      );
    }

    // Afterburner plumes & shock diamonds
    this.rig.afterburnerUniforms.uTime.value = elapsedTime;
    this.rig.afterburnerUniforms.uThrottle.value = throttle;
    this.rig.afterburnerUniforms.uBoost.value = boostActive ? 1.0 : 0.0;

    const plumeScaleZ = THREE.MathUtils.clamp(throttle * 0.9 + (boostActive ? 0.75 : 0), 0.08, 1.85);
    for (const plume of this.rig.afterburnerMeshes) {
      plume.visible = throttle > 0.14 || boostActive;
      plume.scale.set(boostActive ? 1.25 : 0.92, boostActive ? 1.25 : 0.92, plumeScaleZ);
    }

    // Subtle navigation strobe pulse
    const strobe = Math.sin(elapsedTime * 5.2) > 0.78 ? 2.4 : 0.5;
    for (const l of this.rig.navPointLights) {
      l.intensity = strobe;
    }

    // Transonic Mach ~1.0 vapor cone envelope
    if (this.vaporConeMesh && this.vaporConeMat) {
      const mach = speedKts / 661.5;
      const distFromSonic = Math.abs(mach - 1.02);
      if (distFromSonic < 0.14 && !this.gearDeployed) {
        const strength = (1.0 - distFromSonic / 0.14) * (boostActive ? 0.36 : 0.22);
        this.vaporConeMat.opacity = strength;
        const pulse = 0.94 + Math.sin(elapsedTime * 34) * 0.06;
        this.vaporConeMesh.scale.set(pulse, pulse, 1.0 + strength * 0.45);
        this.vaporConeMesh.visible = strength > 0.015;
      } else {
        this.vaporConeMesh.visible = false;
        this.vaporConeMat.opacity = 0;
      }
    }

    // Wingtip condensation trails during high-G turns or high speed
    const vaporOpacity = THREE.MathUtils.clamp(
      (Math.abs(gForce - 1.0) * 0.25 + Math.max(0, (speedKts - 480) / 700) * 0.35),
      0,
      0.52
    );

    const offsets = this.rig.spec.wingtipOffsets;
    for (let i = 0; i < this.wingtipTrails.length && i < offsets.length; i++) {
      const tr = this.wingtipTrails[i];
      tr.material.opacity = vaporOpacity;
      const worldTip = new THREE.Vector3(...offsets[i]).applyQuaternion(quaternion).add(position);
      tr.points.pop();
      tr.points.unshift(worldTip);
      for (let k = 0; k < TRAIL_POINTS; k++) {
        tr.positions[k * 3] = tr.points[k].x;
        tr.positions[k * 3 + 1] = tr.points[k].y;
        tr.positions[k * 3 + 2] = tr.points[k].z;
      }
      tr.line.geometry.attributes.position.needsUpdate = true;
    }
  }

  applyWorldShift(dx: number, dz: number): void {
    for (const tr of this.wingtipTrails) {
      for (const p of tr.points) {
        p.x -= dx;
        p.z -= dz;
      }
    }
  }

  private applyGearPose(deployedBlend: number): void {
    if (!this.rig) return;
    const retractedRotX = THREE.MathUtils.degToRad(92) * (1 - deployedBlend);
    const { gearFront, gearLeft, gearRight, gearDownMeshes, gearUpMeshes } = this.rig.parts;
    for (const g of [gearFront, gearLeft, gearRight]) {
      if (g) {
        g.rotation.x = retractedRotX;
        g.visible = deployedBlend > 0.06;
      }
    }
    const showGearDown = deployedBlend > 0.25;
    for (const m of gearDownMeshes) m.visible = showGearDown;
    for (const m of gearUpMeshes) m.visible = !showGearDown;
  }
}
