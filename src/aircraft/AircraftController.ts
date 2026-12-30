import * as THREE from 'three';
import type { LoadedAircraftRig } from './AircraftAssetManager.ts';
import type { FlightInputAxes } from './ArcadeFlightPhysics.ts';

const TRAIL_POINTS = 48;

export class AircraftController {
  public rig: LoadedAircraftRig | null = null;
  private gearDeployed = false;
  private gearBlend = 0; // 0 = retracted, 1 = deployed
  private lastRainGloss = -1;
  private tmpWorldTip = new THREE.Vector3();
  private wingtipTrails: {
    line: THREE.Line;
    positions: Float32Array;
    points: THREE.Vector3[];
    material: THREE.LineBasicMaterial;
  }[] = [];

  attachRig(rig: LoadedAircraftRig, scene: THREE.Scene, startGearDown: boolean): void {
    this.detachRig(scene);
    this.rig = rig;
    this.gearDeployed = startGearDown;
    this.gearBlend = startGearDown ? 1 : 0;
    this.applyGearPose(this.gearBlend);
    scene.add(rig.root);

    // Wingtip condensation ribbon trails
    for (let i = 0; i < 2; i++) {
      const positions = new Float32Array(TRAIL_POINTS * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xe6f1ff,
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
    rainIntensity = 0
  ): void {
    if (!this.rig) return;

    this.rig.root.position.copy(position);
    this.rig.root.quaternion.copy(quaternion);
    this.rig.mixer.update(dt);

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

    // Subtle navigation strobe pulse + HDR bulb glow + wet-airframe gloss in rain
    const strobeOn = Math.sin(elapsedTime * 5.2) > 0.78;
    const strobe = strobeOn ? 2.8 : 0.6;
    for (const l of this.rig.navPointLights) {
      l.intensity = strobe;
    }
    const bulbMul = strobeOn ? 1.35 : 0.45;
    for (const nb of this.rig.navBulbMeshes) {
      const m = nb.mesh.material as THREE.MeshBasicMaterial;
      m.color.copy(nb.baseColor).multiplyScalar(bulbMul);
    }
    if (Math.abs(rainIntensity - this.lastRainGloss) > 0.005) {
      this.lastRainGloss = rainIntensity;
      for (const am of this.rig.airframeMaterials) {
        am.mat.roughness = THREE.MathUtils.lerp(am.baseRoughness, Math.max(0.14, am.baseRoughness * 0.44), rainIntensity);
        am.mat.envMapIntensity = THREE.MathUtils.lerp(am.baseEnv, am.baseEnv * 1.45, rainIntensity);
        am.mat.clearcoat = THREE.MathUtils.lerp(am.baseClearcoat, 0.90, rainIntensity);
        am.mat.clearcoatRoughness = THREE.MathUtils.lerp(am.baseClearcoatRoughness, 0.06, rainIntensity);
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
      const tip = this.tmpWorldTip.set(offsets[i][0], offsets[i][1], offsets[i][2]).applyQuaternion(quaternion).add(position);
      const last = tr.points.pop()!;
      last.copy(tip);
      tr.points.unshift(last);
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
