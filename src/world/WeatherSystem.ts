import * as THREE from 'three';
import { WEATHER_PRESETS } from '../config/environmentsCatalog.ts';
import { COLOR_GRADE_PRESETS, type ColorGradeParams } from '../core/PostProcessingPasses.ts';
import type { EnvironmentId, EnvironmentSpec, WeatherId, WeatherStateParams } from '../types/environment.ts';
import type { ColorGradingPreset } from '../types/settings.ts';

const WEATHER_COLOR_GRADES: Record<WeatherId, ColorGradeParams> = {
  clear: {
    temperature: 0.04,
    tint: 0.0,
    contrast: 1.06,
    saturation: 1.06,
    vibrance: 0.16,
    shadowTint: [0.92, 0.97, 1.06],
    highlightTint: [1.04, 1.01, 0.95],
    lift: [0, 0, 0],
    gain: [1.0, 1.0, 1.0],
    vignette: 0.18,
  },
  sunrise: {
    temperature: 0.24,
    tint: 0.06,
    contrast: 1.08,
    saturation: 1.10,
    vibrance: 0.22,
    shadowTint: [0.90, 0.92, 1.08],
    highlightTint: [1.12, 0.98, 0.84],
    lift: [0.002, 0.0, 0.004],
    gain: [1.04, 0.99, 0.94],
    vignette: 0.22,
  },
  sunset: {
    temperature: 0.34,
    tint: 0.12,
    contrast: 1.10,
    saturation: 1.14,
    vibrance: 0.24,
    shadowTint: [0.88, 0.88, 1.06],
    highlightTint: [1.16, 0.92, 0.78],
    lift: [0.003, 0.0, 0.004],
    gain: [1.06, 0.97, 0.90],
    vignette: 0.24,
  },
  overcast: {
    temperature: -0.10,
    tint: -0.02,
    contrast: 1.04,
    saturation: 0.86,
    vibrance: 0.06,
    shadowTint: [0.92, 0.96, 1.04],
    highlightTint: [0.97, 0.99, 1.02],
    lift: [0.004, 0.005, 0.006],
    gain: [0.96, 0.98, 1.01],
    vignette: 0.22,
  },
  fog: {
    temperature: -0.06,
    tint: 0.0,
    contrast: 0.96,
    saturation: 0.82,
    vibrance: 0.04,
    shadowTint: [0.93, 0.97, 1.03],
    highlightTint: [0.98, 0.99, 1.0],
    lift: [0.008, 0.009, 0.011],
    gain: [0.94, 0.96, 0.98],
    vignette: 0.24,
  },
  rain: {
    temperature: -0.22,
    tint: -0.04,
    contrast: 1.12,
    saturation: 0.88,
    vibrance: 0.14,
    shadowTint: [0.84, 0.94, 1.08],
    highlightTint: [0.94, 0.99, 1.06],
    lift: [0.0, 0.002, 0.005],
    gain: [0.94, 0.98, 1.04],
    vignette: 0.28,
  },
  thunderstorm: {
    temperature: -0.28,
    tint: -0.05,
    contrast: 1.16,
    saturation: 0.90,
    vibrance: 0.16,
    shadowTint: [0.80, 0.90, 1.10],
    highlightTint: [0.92, 0.98, 1.10],
    lift: [0.0, 0.002, 0.007],
    gain: [0.92, 0.96, 1.06],
    vignette: 0.34,
  },
  night: {
    temperature: -0.18,
    tint: 0.04,
    contrast: 1.14,
    saturation: 1.08,
    vibrance: 0.24,
    shadowTint: [0.84, 0.91, 1.08],
    highlightTint: [1.06, 0.98, 0.92],
    lift: [0.0, 0.001, 0.004],
    gain: [0.96, 0.98, 1.04],
    vignette: 0.30,
  },
};

export class WeatherSystem {
  public targetWeather: WeatherId = 'clear';
  public current: WeatherStateParams;
  public sunDirection = new THREE.Vector3(0.6, 0.5, -0.6).normalize();
  public lightningFlash = 0;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rainLines: THREE.LineSegments | null = null;
  private rainPositions: Float32Array | null = null;
  private rainHeads: Float32Array | null = null;
  private atmosPoints: THREE.Points | null = null;
  private atmosPositions: Float32Array | null = null;
  private lightningCooldown = 2.5;
  private onThunderCallback?: () => void;
  private tmpFocus = new THREE.Vector3();

  private currentGrade: ColorGradeParams = structuredClone(WEATHER_COLOR_GRADES.clear);

  constructor(scene: THREE.Scene, onThunder?: () => void) {
    this.current = structuredClone(WEATHER_PRESETS.clear);
    this.onThunderCallback = onThunder;

    this.sunLight = new THREE.DirectionalLight('#fff2df', 2.6);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 360;
    const sc = 58;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.025;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight('#88b4e2', '#26303d', 0.9);
    scene.add(this.hemiLight);

    this.createRainStreaks(scene);
    this.createAtmosphereParticles(scene);
  }

  private createRainStreaks(scene: THREE.Scene): void {
    const count = 820;
    const heads = new Float32Array(count * 3);
    const segPos = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 90;
      const y = (Math.random() - 0.5) * 46;
      const z = (Math.random() - 0.5) * 90;
      heads[i * 3] = x;
      heads[i * 3 + 1] = y;
      heads[i * 3 + 2] = z;
      segPos[i * 6] = x;
      segPos[i * 6 + 1] = y;
      segPos[i * 6 + 2] = z;
      segPos[i * 6 + 3] = x;
      segPos[i * 6 + 4] = y - 1.6;
      segPos[i * 6 + 5] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(segPos, 3));
    const mat = new THREE.LineBasicMaterial({
      color: '#d4e4f7',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    scene.add(lines);
    this.rainLines = lines;
    this.rainPositions = segPos;
    this.rainHeads = heads;
  }

  private createAtmosphereParticles(scene: THREE.Scene): void {
    const count = 340;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 110;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 52;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 110;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: '#eef4ff',
      size: 0.24,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    this.atmosPoints = pts;
    this.atmosPositions = pos;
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
    this.currentGrade = structuredClone(WEATHER_COLOR_GRADES[id]);
    if (id === envSpec.defaultWeather) {
      const fogCol = new THREE.Color(envSpec.palette.fogColor);
      this.current.fogColor = [fogCol.r, fogCol.g, fogCol.b];
    }
    this.syncLightsToParams();
  }

  transitionToWeather(id: WeatherId): void {
    this.targetWeather = id;
  }

  getColorGrade(envId: EnvironmentId, preset: ColorGradingPreset): ColorGradeParams {
    const pMod = COLOR_GRADE_PRESETS[preset];
    const g: ColorGradeParams = {
      temperature: this.currentGrade.temperature + (pMod.temperature ?? 0),
      tint: this.currentGrade.tint + (pMod.tint ?? 0),
      contrast: this.currentGrade.contrast * ((pMod.contrast ?? 1) / 1.07),
      saturation: this.currentGrade.saturation * ((pMod.saturation ?? 1) / 1.06),
      vibrance: this.currentGrade.vibrance + ((pMod.vibrance ?? 0.16) - 0.16),
      shadowTint: pMod.shadowTint
        ? [
            this.currentGrade.shadowTint[0] * 0.5 + pMod.shadowTint[0] * 0.5,
            this.currentGrade.shadowTint[1] * 0.5 + pMod.shadowTint[1] * 0.5,
            this.currentGrade.shadowTint[2] * 0.5 + pMod.shadowTint[2] * 0.5,
          ]
        : [...this.currentGrade.shadowTint],
      highlightTint: pMod.highlightTint
        ? [
            this.currentGrade.highlightTint[0] * 0.5 + pMod.highlightTint[0] * 0.5,
            this.currentGrade.highlightTint[1] * 0.5 + pMod.highlightTint[1] * 0.5,
            this.currentGrade.highlightTint[2] * 0.5 + pMod.highlightTint[2] * 0.5,
          ]
        : [...this.currentGrade.highlightTint],
      lift: [...this.currentGrade.lift],
      gain: [...this.currentGrade.gain],
      vignette: pMod.vignette !== undefined ? this.currentGrade.vignette * 0.65 + pMod.vignette * 0.35 : this.currentGrade.vignette,
    };

    // Subtle biome color grading character
    if (envId === 'desert_storm') {
      g.temperature += 0.12;
      g.highlightTint[0] *= 1.05;
      g.highlightTint[2] *= 0.94;
    } else if (envId === 'himalayan_skies') {
      g.temperature -= 0.04;
      g.vibrance += 0.04;
    } else if (envId === 'emerald_valley') {
      g.tint -= 0.04;
      g.vibrance += 0.06;
    } else if (envId === 'midnight_city') {
      g.contrast += 0.04;
      g.vibrance += 0.08;
    }

    if (this.lightningFlash > 0.05) {
      g.gain[0] += this.lightningFlash * 0.12;
      g.gain[1] += this.lightningFlash * 0.15;
      g.gain[2] += this.lightningFlash * 0.22;
    }

    return g;
  }

  update(
    dt: number,
    cameraPos: THREE.Vector3,
    aircraftVel: THREE.Vector3,
    envSpec?: EnvironmentSpec,
    aircraftAltM = 500
  ): void {
    const tgt = WEATHER_PRESETS[this.targetWeather];
    const tgtGrade = WEATHER_COLOR_GRADES[this.targetWeather];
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

    this.currentGrade.temperature = THREE.MathUtils.lerp(this.currentGrade.temperature, tgtGrade.temperature, rate);
    this.currentGrade.tint = THREE.MathUtils.lerp(this.currentGrade.tint, tgtGrade.tint, rate);
    this.currentGrade.contrast = THREE.MathUtils.lerp(this.currentGrade.contrast, tgtGrade.contrast, rate);
    this.currentGrade.saturation = THREE.MathUtils.lerp(this.currentGrade.saturation, tgtGrade.saturation, rate);
    this.currentGrade.vibrance = THREE.MathUtils.lerp(this.currentGrade.vibrance, tgtGrade.vibrance, rate);
    this.currentGrade.vignette = THREE.MathUtils.lerp(this.currentGrade.vignette, tgtGrade.vignette, rate);

    for (let k = 0; k < 3; k++) {
      this.current.sunColor[k] = THREE.MathUtils.lerp(this.current.sunColor[k], tgt.sunColor[k], rate);
      this.current.fogColor[k] = THREE.MathUtils.lerp(this.current.fogColor[k], tgt.fogColor[k], rate);
      this.currentGrade.shadowTint[k] = THREE.MathUtils.lerp(this.currentGrade.shadowTint[k], tgtGrade.shadowTint[k], rate);
      this.currentGrade.highlightTint[k] = THREE.MathUtils.lerp(this.currentGrade.highlightTint[k], tgtGrade.highlightTint[k], rate);
      this.currentGrade.lift[k] = THREE.MathUtils.lerp(this.currentGrade.lift[k], tgtGrade.lift[k], rate);
      this.currentGrade.gain[k] = THREE.MathUtils.lerp(this.currentGrade.gain[k], tgtGrade.gain[k], rate);
    }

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
    this.updateAtmosphereParticles(dt, cameraPos, aircraftVel, envSpec, aircraftAltM);
  }

  private syncLightsToParams(focusPos?: THREE.Vector3): void {
    const elev = THREE.MathUtils.degToRad(this.current.sunElevationDeg);
    const azim = THREE.MathUtils.degToRad(this.current.sunAzimuthDeg);
    this.sunDirection.set(
      Math.cos(elev) * Math.sin(azim),
      Math.sin(elev),
      Math.cos(elev) * Math.cos(azim)
    ).normalize();

    const focus = focusPos ?? this.tmpFocus.set(0, 0, 0);
    this.sunLight.position.copy(focus).addScaledVector(this.sunDirection, 180);
    this.sunLight.target.position.copy(focus);
    this.sunLight.target.updateMatrixWorld();

    this.sunLight.color.setRGB(...this.current.sunColor);
    this.sunLight.intensity = this.current.sunIntensity + this.lightningFlash * 2.2;
    this.hemiLight.intensity = this.current.ambientIntensity + this.lightningFlash * 0.45;
  }

  private updateRain(dt: number, cameraPos: THREE.Vector3, aircraftVel: THREE.Vector3): void {
    if (!this.rainLines || !this.rainPositions || !this.rainHeads) return;
    const mat = this.rainLines.material as THREE.LineBasicMaterial;
    const rain = this.current.rainIntensity;
    if (rain < 0.02) {
      this.rainLines.visible = false;
      return;
    }

    this.rainLines.visible = true;
    mat.opacity = rain * 0.44;
    this.rainLines.position.copy(cameraPos);

    const heads = this.rainHeads;
    const segs = this.rainPositions;
    const count = heads.length / 3;
    const vx = -aircraftVel.x * 0.28 + this.current.windSpeed * 0.4;
    const vy = -44 - aircraftVel.y * 0.28;
    const vz = -aircraftVel.z * 0.28;

    const invNorm = 1 / Math.max(1, Math.hypot(vx, vy, vz));
    const streakLen = 1.8 + Math.min(4.2, aircraftVel.length() * 0.012);
    const dx = vx * invNorm * streakLen;
    const dy = vy * invNorm * streakLen;
    const dz = vz * invNorm * streakLen;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const i6 = i * 6;
      heads[i3] += vx * dt;
      heads[i3 + 1] += vy * dt;
      heads[i3 + 2] += vz * dt;

      if (heads[i3] > 45) heads[i3] -= 90;
      else if (heads[i3] < -45) heads[i3] += 90;
      if (heads[i3 + 1] < -23) heads[i3 + 1] += 46;
      else if (heads[i3 + 1] > 23) heads[i3 + 1] -= 46;
      if (heads[i3 + 2] > 45) heads[i3 + 2] -= 90;
      else if (heads[i3 + 2] < -45) heads[i3 + 2] += 90;

      segs[i6] = heads[i3];
      segs[i6 + 1] = heads[i3 + 1];
      segs[i6 + 2] = heads[i3 + 2];
      segs[i6 + 3] = heads[i3] - dx;
      segs[i6 + 4] = heads[i3 + 1] - dy;
      segs[i6 + 5] = heads[i3 + 2] - dz;
    }
    this.rainLines.geometry.attributes.position.needsUpdate = true;
  }

  private updateAtmosphereParticles(
    dt: number,
    cameraPos: THREE.Vector3,
    aircraftVel: THREE.Vector3,
    envSpec?: EnvironmentSpec,
    aircraftAltM = 500
  ): void {
    if (!this.atmosPoints || !this.atmosPositions || !envSpec) return;
    const mat = this.atmosPoints.material as THREE.PointsMaterial;

    const isDesertDust = envSpec.id === 'desert_storm' && this.current.windSpeed > 12;
    const isAlpineSnow =
      (envSpec.id === 'himalayan_skies' || envSpec.id === 'thunder_skies') &&
      aircraftAltM > envSpec.snowlineAltitude - 60 &&
      this.current.cloudCoverage > 0.35;

    if (!isDesertDust && !isAlpineSnow) {
      this.atmosPoints.visible = false;
      return;
    }

    this.atmosPoints.visible = true;
    this.atmosPoints.position.copy(cameraPos);
    if (isDesertDust) {
      mat.color.set('#e0b384');
      mat.opacity = THREE.MathUtils.clamp((this.current.windSpeed - 10) / 35, 0.08, 0.32);
    } else {
      mat.color.set('#eef5ff');
      mat.opacity = THREE.MathUtils.clamp(this.current.cloudCoverage * 0.42, 0.14, 0.38);
    }

    const pos = this.atmosPositions;
    const count = pos.length / 3;
    const vx = -aircraftVel.x * 0.2 + this.current.windSpeed * 0.55;
    const vy = (isAlpineSnow ? -6.5 : -1.2) - aircraftVel.y * 0.2;
    const vz = -aircraftVel.z * 0.2;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      pos[i3] += vx * dt;
      pos[i3 + 1] += vy * dt;
      pos[i3 + 2] += vz * dt;
      if (pos[i3] > 55) pos[i3] -= 110;
      else if (pos[i3] < -55) pos[i3] += 110;
      if (pos[i3 + 1] < -26) pos[i3 + 1] += 52;
      else if (pos[i3 + 1] > 26) pos[i3 + 1] -= 52;
      if (pos[i3 + 2] > 55) pos[i3 + 2] -= 110;
      else if (pos[i3 + 2] < -55) pos[i3 + 2] += 110;
    }
    this.atmosPoints.geometry.attributes.position.needsUpdate = true;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.sunLight, this.sunLight.target, this.hemiLight);
    if (this.rainLines) {
      scene.remove(this.rainLines);
      this.rainLines.geometry.dispose();
      (this.rainLines.material as THREE.Material).dispose();
    }
    if (this.atmosPoints) {
      scene.remove(this.atmosPoints);
      this.atmosPoints.geometry.dispose();
      (this.atmosPoints.material as THREE.Material).dispose();
    }
  }
}
