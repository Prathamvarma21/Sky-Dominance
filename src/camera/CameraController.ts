import * as THREE from 'three';
import type { AircraftSpec } from '../types/aircraft.ts';
import type { CameraMode } from '../types/settings.ts';

const MODE_ORDER: CameraMode[] = ['chase', 'cockpit', 'cinematic', 'wing', 'orbit'];

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'chase';
  private baseFov = 54;
  private smoothPos = new THREE.Vector3(0, 604, 1815);
  private smoothTarget = new THREE.Vector3(0, 600, 1800);
  private chaseQuat = new THREE.Quaternion();
  private smoothChaseDist = 13.2;
  private orbitYaw = 0.5;
  private orbitPitch = 0.24;
  private orbitDist = 20;
  private cinematicAngle = 0;

  constructor(fovDeg = 54) {
    this.baseFov = fovDeg;
    this.camera = new THREE.PerspectiveCamera(
      fovDeg,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.35,
      28000
    );
  }

  setBaseFov(fovDeg: number): void {
    this.baseFov = THREE.MathUtils.clamp(fovDeg, 42, 86);
  }

  cycleMode(): CameraMode {
    const idx = MODE_ORDER.indexOf(this.mode);
    this.mode = MODE_ORDER[(idx + 1) % MODE_ORDER.length];
    return this.mode;
  }

  setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  addOrbitDrag(deltaX: number, deltaY: number): void {
    this.orbitYaw -= deltaX * 0.0065;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + deltaY * 0.0055, -0.55, 1.25);
  }

  addOrbitZoom(delta: number): void {
    this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + delta * 0.02, 12, 65);
  }

  snapToTarget(pos: THREE.Vector3, quat: THREE.Quaternion): void {
    this.chaseQuat.copy(quat);
    this.smoothChaseDist = 13.2;
    const back = new THREE.Vector3(0, 2.95, 13.2).applyQuaternion(quat);
    this.smoothPos.copy(pos).add(back);
    this.smoothTarget.copy(pos);
    this.camera.position.copy(this.smoothPos);
    this.camera.lookAt(this.smoothTarget);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  applyWorldShift(dx: number, dz: number): void {
    this.smoothPos.x -= dx;
    this.smoothPos.z -= dz;
    this.smoothTarget.x -= dx;
    this.smoothTarget.z -= dz;
    this.camera.position.x -= dx;
    this.camera.position.z -= dz;
  }

  update(
    dt: number,
    elapsedTime: number,
    aircraftPos: THREE.Vector3,
    aircraftQuat: THREE.Quaternion,
    spec: AircraftSpec,
    speedKts: number,
    boostActive: boolean,
    turbulence: number,
    terrainHeightAtCam: number,
    onGround = false
  ): void {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(aircraftQuat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(aircraftQuat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(aircraftQuat);

    const desiredPos = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    const desiredUp = new THREE.Vector3(0, 1, 0);
    let targetFov = this.baseFov;

    if (this.mode === 'chase') {
      // Orientation-damped offset anchored directly to aircraftPos prevents rubber-band jitter at 500+ kts
      const slerpAlpha = 1 - Math.exp(-8.5 * dt);
      this.chaseQuat.slerp(aircraftQuat, slerpAlpha);
      const targetDist = 13.2 + THREE.MathUtils.clamp((speedKts - 350) / 1100, 0, 1) * 1.9 + (boostActive ? 1.5 : 0);
      this.smoothChaseDist = THREE.MathUtils.lerp(this.smoothChaseDist, targetDist, 1 - Math.exp(-6.0 * dt));

      const chaseFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.chaseQuat);
      const chaseUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.chaseQuat);

      desiredPos
        .copy(aircraftPos)
        .addScaledVector(chaseFwd, -this.smoothChaseDist)
        .addScaledVector(chaseUp, 2.95);
      desiredTarget.copy(aircraftPos).addScaledVector(chaseFwd, 30).addScaledVector(chaseUp, 0.55);
      desiredUp.lerp(chaseUp, 0.5).normalize();
      targetFov = this.baseFov + (boostActive ? 5.5 : 0) + THREE.MathUtils.clamp(speedKts / 1400, 0, 1) * 3.5;

      this.smoothPos.copy(desiredPos);
      this.smoothTarget.copy(desiredTarget);
    } else if (this.mode === 'cockpit') {
      const off = new THREE.Vector3(...spec.cockpitCameraOffset).applyQuaternion(aircraftQuat);
      desiredPos.copy(aircraftPos).add(off);
      desiredTarget.copy(desiredPos).addScaledVector(forward, 220);
      desiredUp.copy(up);
      targetFov = this.baseFov + 8;
      this.smoothPos.copy(desiredPos);
      this.smoothTarget.copy(desiredTarget);
    } else if (this.mode === 'cinematic') {
      this.cinematicAngle += dt * 0.25;
      const rad = 17.5;
      desiredPos.set(
        aircraftPos.x + Math.cos(this.cinematicAngle) * rad,
        aircraftPos.y + 3.2 + Math.sin(this.cinematicAngle * 0.7) * 2.2,
        aircraftPos.z + Math.sin(this.cinematicAngle) * rad
      );
      desiredTarget.copy(aircraftPos).addScaledVector(forward, 4);
      targetFov = this.baseFov - 6;
      this.smoothPos.copy(desiredPos);
      this.smoothTarget.copy(desiredTarget);
    } else if (this.mode === 'wing') {
      const off = new THREE.Vector3(...spec.wingCameraOffset).applyQuaternion(aircraftQuat);
      desiredPos.copy(aircraftPos).add(off);
      desiredTarget.copy(aircraftPos).addScaledVector(forward, 90).addScaledVector(right, 1.5);
      desiredUp.copy(up);
      targetFov = this.baseFov + 2;
      this.smoothPos.copy(desiredPos);
      this.smoothTarget.copy(desiredTarget);
    } else {
      // Free Orbit around aircraft
      const cosP = Math.cos(this.orbitPitch);
      desiredPos.set(
        aircraftPos.x + Math.sin(this.orbitYaw) * cosP * this.orbitDist,
        aircraftPos.y + Math.sin(this.orbitPitch) * this.orbitDist,
        aircraftPos.z + Math.cos(this.orbitYaw) * cosP * this.orbitDist
      );
      desiredTarget.copy(aircraftPos);
      targetFov = this.baseFov - 4;
      this.smoothPos.copy(desiredPos);
      this.smoothTarget.copy(desiredTarget);
    }

    // Clamp chase/external camera cleanly above terrain
    if (this.mode !== 'cockpit') {
      this.smoothPos.y = Math.max(this.smoothPos.y, terrainHeightAtCam + 3.5);
    }

    // Restrained, coherent rumble ONLY during active afterburner or heavy storm flight (zero stationary jitter!)
    let shakeAmp = 0;
    if (!onGround && speedKts > 60 && this.mode !== 'orbit') {
      shakeAmp = (boostActive ? 0.032 : 0) + Math.max(0, turbulence - 0.35) * 0.045;
    }
    const shakeX = shakeAmp > 0 ? Math.sin(elapsedTime * 19.0) * shakeAmp : 0;
    const shakeY = shakeAmp > 0 ? Math.cos(elapsedTime * 15.0) * shakeAmp * 0.75 : 0;

    this.camera.position.set(this.smoothPos.x + shakeX, this.smoothPos.y + shakeY, this.smoothPos.z);
    this.camera.up.lerp(desiredUp, 1 - Math.exp(-12 * dt)).normalize();
    this.camera.lookAt(this.smoothTarget.x + shakeX, this.smoothTarget.y + shakeY, this.smoothTarget.z);

    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-6 * dt));
    this.camera.updateProjectionMatrix();
  }
}
