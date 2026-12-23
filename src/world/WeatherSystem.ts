import * as THREE from 'three';
import { WEATHER_PRESETS } from '../config/environmentsCatalog.ts';
import type { EnvironmentSpec, WeatherId, WeatherStateParams } from '../types/environment.ts';

export class WeatherSystem {
  public targetWeather: WeatherId = 'clear';
  public current: WeatherStateParams;
  public sunDirection = new THREE.Vector3(0.6, 0.5, -0.6).normalize();
  public lightningFlash = 0;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rainPoints: THREE.Points | null = null;
  private rainPositions: Float32Array | null = null;
  private lightningCooldown = 2.5;
  private onThunderCallback?: () => void;

  constructor(scene: THREE.Scene, onThunder?: () => void) {
    this.current = structuredClone(WEATHER_PRESETS.clear);
    this.onThunderCallback = onThunder;

    this.sunLight = new THREE.DirectionalLight('#fff2df', 2.6);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 380;
    const sc = 85;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0005;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight('#88b4e2', '#26303d', 0.9);
    scene.add(this.hemiLight);

    this.createRainParticles(scene);
  }

  private createRainParticles(scene: THREE.Scene): void {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 45;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#cbdcf0',
      size: 0.32,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    this.rainPoints = pts;
    this.rainPositions = positions;
  }

  applyShadowResolution(shadowQuality: 'off' | 'low' | 'medium' | 'high'): void {
    if (shadowQuality === 'off') {
      this.sunLight.castShadow = false;
      return;
    }
    this.sunLight.castShadow = true;
    const res = shadowQuality === 'high' ? 2048 : shadowQuality === 'medium' ? 1024 : 512;
    if (this.sunLight.shadow.mapSize.x !== res) {
      this.sunLight.shadow.mapSize.set(res, res);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  setWeatherImmediate(id: WeatherId, envSpec: EnvironmentSpec): void {
    this.targetWeather = id;
    this.current = structuredClone(WEATHER_PRESETS[id]);
    // Blend environment palette nuances into clear/default weather
    if (id === envSpec.defaultWeather) {
      const fogCol = new THREE.Color(envSpec.palette.fogColor);
      this.current.fogColor = [fogCol.r, fogCol.g, fogCol.b];
    }
    this.syncLightsToParams();
  }

  transitionToWeather(id: WeatherId): void {
    this.targetWeather = id;
  }

  update(dt: number, cameraPos: THREE.Vector3, aircraftVel: THREE.Vector3): void {
    const tgt = WEATHER_PRESETS[this.targetWeather];
    const rate = 1 - Math.exp(-0.45 * dt);

    this.current.sunElevationDeg = THREE.MathUtils.lerp(this.current.sunElevationDeg, tgt.sunElevationDeg, rate);
    this.current.sunAzimuthDeg = THREE.MathUtils.lerp(this.current.sunAzimuthDeg, tgt.sunAzimuthDeg, rate);
    this.current.sunIntensity = THREE.MathUtils.lerp(this.current.sunIntensity, tgt.sunIntensity, rate);
    this.current.ambientIntensity = THREE.MathUtils.lerp(this.current.ambientIntensity, tgt.ambientIntensity, rate);
    this.current.fogDensity = THREE.MathUtils.lerp(this.current.fogDensity, tgt.fogDensity, rate);
    this.current.cloudCoverage = THREE.MathUtils.lerp(this.current.cloudCoverage, tgt.cloudCoverage, rate);
    this.current.cloudDensity = THREE.MathUtils.lerp(this.current.cloudDensity, tgt.cloudDensity, rate);
    this.current.cloudDarkness = THREE.MathUtils.lerp(this.current.cloudDarkness, tgt.cloudDarkness, rate);
    this.current.windSpeed = THREE.MathUtils.lerp(this.current.windSpeed, tgt.windSpeed, rate);
    this.current.turbulence = THREE.MathUtils.lerp(this.current.turbulence, tgt.turbulence, rate);
    this.current.rainIntensity = THREE.MathUtils.lerp(this.current.rainIntensity, tgt.rainIntensity, rate);
    this.current.lightningFrequency = THREE.MathUtils.lerp(this.current.lightningFrequency, tgt.lightningFrequency, rate);
    this.current.starIntensity = THREE.MathUtils.lerp(this.current.starIntensity, tgt.starIntensity, rate);
    this.current.exposure = THREE.MathUtils.lerp(this.current.exposure, tgt.exposure, rate);

    for (let k = 0; k < 3; k++) {
      this.current.sunColor[k] = THREE.MathUtils.lerp(this.current.sunColor[k], tgt.sunColor[k], rate);
      this.current.fogColor[k] = THREE.MathUtils.lerp(this.current.fogColor[k], tgt.fogColor[k], rate);
    }

    // Lightning flash pulse during thunderstorm
    if (this.current.lightningFrequency > 0.05) {
      this.lightningCooldown -= dt;
      if (this.lightningCooldown <= 0) {
        this.lightningFlash = 1.65;
        this.lightningCooldown = 2.8 + Math.random() * (6.0 / Math.max(0.15, this.current.lightningFrequency));
        this.onThunderCallback?.();
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 5.2);

    this.syncLightsToParams(cameraPos);
    this.updateRain(dt, cameraPos, aircraftVel);
  }

  private syncLightsToParams(focusPos?: THREE.Vector3): void {
    const elev = THREE.MathUtils.degToRad(this.current.sunElevationDeg);
    const azim = THREE.MathUtils.degToRad(this.current.sunAzimuthDeg);
    this.sunDirection.set(
      Math.cos(elev) * Math.sin(azim),
      Math.sin(elev),
      Math.cos(elev) * Math.cos(azim)
    ).normalize();

    const focus = focusPos ?? new THREE.Vector3();
    this.sunLight.position.copy(focus).addScaledVector(this.sunDirection, 180);
    this.sunLight.target.position.copy(focus);
    this.sunLight.target.updateMatrixWorld();

    this.sunLight.color.setRGB(...this.current.sunColor);
    this.sunLight.intensity = this.current.sunIntensity + this.lightningFlash * 2.2;
    this.hemiLight.intensity = this.current.ambientIntensity + this.lightningFlash * 0.45;
  }

  private updateRain(dt: number, cameraPos: THREE.Vector3, aircraftVel: THREE.Vector3): void {
    if (!this.rainPoints || !this.rainPositions) return;
    const mat = this.rainPoints.material as THREE.PointsMaterial;
    const rain = this.current.rainIntensity;
    if (rain < 0.02) {
      this.rainPoints.visible = false;
      return;
    }

    this.rainPoints.visible = true;
    mat.opacity = rain * 0.48;
    this.rainPoints.position.copy(cameraPos);

    const pos = this.rainPositions;
    const count = pos.length / 3;
    const vx = -aircraftVel.x * 0.25;
    const vy = -38 - aircraftVel.y * 0.25;
    const vz = -aircraftVel.z * 0.25;

    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      pos[ix] += vx * dt;
      pos[ix + 1] += vy * dt;
      pos[ix + 2] += vz * dt;

      if (pos[ix] > 45) pos[ix] -= 90;
      else if (pos[ix] < -45) pos[ix] += 90;
      if (pos[ix + 1] < -22.5) pos[ix + 1] += 45;
      else if (pos[ix + 1] > 22.5) pos[ix + 1] -= 45;
      if (pos[ix + 2] > 45) pos[ix + 2] -= 90;
      else if (pos[ix + 2] < -45) pos[ix + 2] += 90;
    }
    this.rainPoints.geometry.attributes.position.needsUpdate = true;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.sunLight, this.sunLight.target, this.hemiLight);
    if (this.rainPoints) {
      scene.remove(this.rainPoints);
      this.rainPoints.geometry.dispose();
      (this.rainPoints.material as THREE.Material).dispose();
    }
  }
}
