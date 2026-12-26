import * as THREE from 'three';
import type { AircraftSpec } from '../types/aircraft.ts';
import type { TelemetrySnapshot } from '../types/state.ts';

export interface FlightInputAxes {
  pitch: number;        // -1..1 (positive pulls nose up)
  roll: number;         // -1..1 (positive banks right)
  yaw: number;          // -1..1 (positive yaws right)
  throttleDelta: number;// -1..1
  boost: boolean;
}

const KTS_TO_MPS = 0.514444;
const MPS_TO_KTS = 1 / KTS_TO_MPS;

export class ArcadeFlightPhysics {
  public position = new THREE.Vector3(0, 600, 1800);
  public quaternion = new THREE.Quaternion();
  public velocity = new THREE.Vector3(0, 0, -240);

  public speedMps = 240;
  public throttle = 0.62;
  public boostEnergy = 100;
  public boostActive = false;
  public health = 100;
  public gearDown = false;
  public onGround = false;
  public gForce = 1.0;
  public verticalSpeedMps = 0;

  private spec: AircraftSpec;
  private pitchVel = 0;
  private rollVel = 0;
  private yawVel = 0;
  private prevVel = new THREE.Vector3();
  private crashed = false;
  private groundClearanceM = 1.92;

  private forwardVec = new THREE.Vector3();
  private rightVec = new THREE.Vector3();
  private upVec = new THREE.Vector3();
  private eulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(spec: AircraftSpec) {
    this.spec = spec;
  }

  setSpec(spec: AircraftSpec): void {
    this.spec = spec;
  }

  resetFlight(
    spawnPos: [number, number, number],
    headingRad: number,
    airborne: boolean,
    groundHeightAtSpawn: number,
    startHealthPct = 100
  ): void {
    this.crashed = false;
    this.health = Math.max(10, Math.min(100, startHealthPct));
    this.boostEnergy = 100;
    this.boostActive = false;
    this.pitchVel = 0;
    this.rollVel = 0;
    this.yawVel = 0;

    this.eulerTmp.set(0, headingRad, 0, 'YXZ');
    this.quaternion.setFromEuler(this.eulerTmp);

    if (airborne) {
      this.onGround = false;
      this.gearDown = false;
      this.throttle = 0.65;
      this.speedMps = this.spec.envelope.cruiseSpeedKts * KTS_TO_MPS;
      this.position.set(spawnPos[0], Math.max(spawnPos[1], groundHeightAtSpawn + 120), spawnPos[2]);
    } else {
      this.onGround = true;
      this.gearDown = true;
      this.throttle = 0.22;
      this.speedMps = 0;
      this.position.set(spawnPos[0], groundHeightAtSpawn + this.groundClearanceM, spawnPos[2]);
    }

    this.forwardVec.set(0, 0, -1).applyQuaternion(this.quaternion);
    this.velocity.copy(this.forwardVec).multiplyScalar(this.speedMps);
    this.prevVel.copy(this.velocity);
  }

  toggleLandingGear(): boolean {
    if (this.onGround && this.speedMps < 15) {
      return this.gearDown;
    }
    this.gearDown = !this.gearDown;
    return this.gearDown;
  }

  applyDamage(amount: number): void {
    this.health = Math.max(0, this.health - amount);
    if (this.health <= 0) {
      this.crashed = true;
    }
  }

  step(
    dt: number,
    input: FlightInputAxes,
    terrainHeightAtPos: number,
    turbulence: number,
    windSpeed: number,
    onImpact?: (severity: number) => void
  ): { isCrashed: boolean; landedCleanly: boolean } {
    if (this.crashed || dt <= 0) {
      return { isCrashed: this.crashed, landedCleanly: false };
    }

    const env = this.spec.envelope;
    const minSpeedMps = this.onGround ? 0 : env.stallSpeedKts * 0.62 * KTS_TO_MPS;
    const maxSpeedMps = (this.boostActive ? env.boostSpeedKts : env.maxSpeedKts) * KTS_TO_MPS;

    // Crisp responsive throttle spool & afterburner activation
    this.throttle = THREE.MathUtils.clamp(this.throttle + input.throttleDelta * dt * 1.15, 0, 1);

    if (input.boost && this.boostEnergy > 4 && this.throttle > 0.2) {
      this.boostActive = true;
      this.boostEnergy = Math.max(0, this.boostEnergy - dt * 20);
      this.throttle = Math.max(this.throttle, 0.94);
    } else {
      this.boostActive = false;
      this.boostEnergy = Math.min(100, this.boostEnergy + dt * 11.0);
    }

    // Smooth responsive aerodynamic angular control (never unresponsive or rubbery)
    const speedAuthority = this.onGround
      ? THREE.MathUtils.clamp((this.speedMps - 22) / 36, 0, 1)
      : THREE.MathUtils.clamp(this.speedMps / (env.stallSpeedKts * KTS_TO_MPS), 0.42, 1.15);

    const targetPitchVel = input.pitch * env.pitchRate * speedAuthority;
    const targetRollVel = -input.roll * env.rollRate * (this.onGround ? 0.0 : speedAuthority);
    const yawAuth = this.onGround ? THREE.MathUtils.clamp(this.speedMps / 12, 0.25, 0.9) : 1.0;
    const targetYawVel = -input.yaw * env.yawRate * yawAuth;

    const angularResp = 1 - Math.exp(-8.5 * dt);
    this.pitchVel = THREE.MathUtils.lerp(this.pitchVel, targetPitchVel, angularResp);
    this.rollVel = THREE.MathUtils.lerp(this.rollVel, targetRollVel, angularResp);
    this.yawVel = THREE.MathUtils.lerp(this.yawVel, targetYawVel, angularResp);

    // Gentle low-frequency atmospheric drift only in heavy storms (zero continuous horizon vibration)
    const tTime = performance.now() * 0.001;
    const stormFactor = Math.max(0, turbulence - 0.3);
    const turbPitch = this.onGround ? 0 : Math.sin(tTime * 1.4) * stormFactor * 0.05;
    const turbRoll = this.onGround ? 0 : Math.cos(tTime * 1.7) * stormFactor * 0.08;

    const dqPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (this.pitchVel + turbPitch) * dt);
    const dqRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (this.rollVel + turbRoll) * dt);
    const dqYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yawVel * dt);

    this.quaternion.multiply(dqYaw).multiply(dqPitch).multiply(dqRoll).normalize();

    this.forwardVec.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    this.rightVec.set(1, 0, 0).applyQuaternion(this.quaternion).normalize();
    this.upVec.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();

    // Coordinated bank-to-turn yaw coupling in world Y axis
    if (!this.onGround) {
      const bankSin = this.rightVec.y; // positive when left wing down, negative when right wing down
      const turnRate = bankSin * 0.48 * speedAuthority;
      const worldYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turnRate * dt);
      this.quaternion.premultiply(worldYaw).normalize();
      this.forwardVec.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
      this.upVec.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();
    }

    // Longitudinal thrust, quadratic drag, and climb/dive gravity energy exchange
    const thrustForce = this.throttle * env.thrustAccel + (this.boostActive ? env.boostAccel : 0);
    const dragDecel = env.dragCoeff * (this.speedMps * this.speedMps) * 0.0085 + (this.gearDown ? 6.5 : 0);
    const brakeDecel = this.onGround && this.throttle < 0.08 ? 26.0 : 0.0;
    const gravityPitchAccel = -this.forwardVec.y * 18.5; // dives speed up, steep climbs bleed speed

    this.speedMps = THREE.MathUtils.clamp(
      this.speedMps + (thrustForce - dragDecel - brakeDecel + gravityPitchAccel) * dt,
      minSpeedMps,
      maxSpeedMps
    );

    // Aerodynamic velocity vector lags slightly behind nose direction for realistic AoA drift
    const targetVel = this.forwardVec.clone().multiplyScalar(this.speedMps);
    const liftRatio = THREE.MathUtils.clamp(this.speedMps / (env.stallSpeedKts * KTS_TO_MPS), 0, 1);
    if (!this.onGround && liftRatio < 1.0) {
      // Gravity sink when near stall
      targetVel.y -= (1.0 - liftRatio) * 32.0;
    }

    // Subtle wind drift
    if (!this.onGround) {
      targetVel.x += windSpeed * 0.16;
      targetVel.z += windSpeed * 0.09;
    }

    const velAlign = this.onGround ? 12.0 : 4.2;
    this.velocity.lerp(targetVel, 1 - Math.exp(-velAlign * dt));
    this.verticalSpeedMps = this.velocity.y;

    // G-force telemetry calculation
    const dv = this.velocity.clone().sub(this.prevVel).divideScalar(Math.max(dt, 0.001));
    this.gForce = THREE.MathUtils.clamp(1.0 + dv.dot(this.upVec) / 9.81, -3.5, 9.8);
    this.prevVel.copy(this.velocity);

    this.position.addScaledVector(this.velocity, dt);

    // Ground & Terrain Collision / Landing / Takeoff logic
    let landedCleanly = false;
    const minGroundY = terrainHeightAtPos + (this.gearDown ? this.groundClearanceM : 0.85);

    if (this.onGround) {
      const takeoffSpeedMps = env.stallSpeedKts * 0.86 * KTS_TO_MPS;
      const pitchingUp = this.forwardVec.y > 0.08 && this.speedMps > takeoffSpeedMps;
      if (pitchingUp) {
        this.onGround = false;
      } else {
        // Stay pinned on runway surface, auto-level roll & clamp nose down
        this.position.y = minGroundY;
        this.eulerTmp.setFromQuaternion(this.quaternion, 'YXZ');
        this.eulerTmp.x = THREE.MathUtils.clamp(this.eulerTmp.x, -0.02, 0.22);
        this.eulerTmp.z = THREE.MathUtils.lerp(this.eulerTmp.z, 0, 1 - Math.exp(-10 * dt));
        this.quaternion.setFromEuler(this.eulerTmp);
        this.velocity.y = 0;
      }
    } else if (this.position.y <= minGroundY) {
      this.eulerTmp.setFromQuaternion(this.quaternion, 'YXZ');
      const absRoll = Math.abs(this.eulerTmp.z);
      const gentleDescent = this.verticalSpeedMps > -14.0 && absRoll < 0.42 && this.gearDown;

      if (gentleDescent) {
        this.position.y = minGroundY;
        this.onGround = true;
        this.velocity.y = 0;
        this.eulerTmp.x = Math.max(0, this.eulerTmp.x * 0.3);
        this.eulerTmp.z = 0;
        this.quaternion.setFromEuler(this.eulerTmp);
        landedCleanly = true;
      } else {
        // Terrain strike impact
        const impactDmg = this.gearDown ? 38 : 100;
        this.applyDamage(impactDmg);
        onImpact?.(impactDmg);
        if (!this.crashed) {
          this.position.y = minGroundY + 18;
          this.eulerTmp.x = 0.22;
          this.eulerTmp.z = 0;
          this.quaternion.setFromEuler(this.eulerTmp);
        }
      }
    }

    // Ceiling clamp
    if (this.position.y > 12500) {
      this.position.y = 12500;
    }

    return { isCrashed: this.crashed, landedCleanly };
  }

  applyWorldShift(dx: number, dz: number): void {
    this.position.x -= dx;
    this.position.z -= dz;
  }

  getTelemetry(): TelemetrySnapshot {
    this.eulerTmp.setFromQuaternion(this.quaternion, 'YXZ');
    const headingDeg = ((THREE.MathUtils.radToDeg(-this.eulerTmp.y) % 360) + 360) % 360;
    const speedKts = this.speedMps * MPS_TO_KTS;
    return {
      speedKts: Math.round(speedKts),
      mach: Number((this.speedMps / 340.3).toFixed(2)),
      altitudeM: Math.max(0, Math.round(this.position.y)),
      aglM: Math.max(0, Math.round(this.position.y)),
      headingDeg: Math.round(headingDeg),
      pitchDeg: Math.round(THREE.MathUtils.radToDeg(this.eulerTmp.x)),
      rollDeg: Math.round(THREE.MathUtils.radToDeg(this.eulerTmp.z)),
      throttle: this.throttle,
      boostActive: this.boostActive,
      boostEnergy: Math.round(this.boostEnergy),
      health: Math.round(this.health),
      gearDown: this.gearDown,
      onGround: this.onGround,
      stallWarning: !this.onGround && speedKts < this.spec.envelope.stallSpeedKts,
      gForce: Number(this.gForce.toFixed(1)),
      verticalSpeedMps: Math.round(this.verticalSpeedMps),
      worldX: this.position.x,
      worldZ: this.position.z,
    };
  }
}
