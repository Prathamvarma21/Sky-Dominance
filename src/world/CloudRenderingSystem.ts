import * as THREE from 'three';
import cloudsVert from '../shaders/clouds.vert.glsl?raw';
import cloudsFrag from '../shaders/clouds.frag.glsl?raw';
import type { WeatherStateParams } from '../types/environment.ts';
import type { CloudQualityLevel } from '../types/settings.ts';

export class CloudRenderingSystem {
  private group = new THREE.Group();
  private volumetricBox: THREE.Mesh;
  private volumetricUniforms: {
    uCameraPos: { value: THREE.Vector3 };
    uWorldOriginOffset: { value: THREE.Vector3 };
    uSunDirection: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Vector3 };
    uAmbientColor: { value: THREE.Vector3 };
    uFogColor: { value: THREE.Vector3 };
    uTime: { value: number };
    uCloudBaseY: { value: number };
    uCloudTopY: { value: number };
    uCloudCoverage: { value: number };
    uCloudDensity: { value: number };
    uCloudDarkness: { value: number };
    uWindSpeed: { value: number };
    uLightningFlash: { value: number };
    uMaxSteps: { value: number };
  };

  // Lightweight layered billboard clouds for LOW / MEDIUM mobile fallback
  private billboardLayer: THREE.InstancedMesh;
  private billboardOffsets: { x: number; y: number; z: number; sx: number; sy: number; rot: number }[] = [];
  private billboardMaterial: THREE.MeshLambertMaterial;
  private quality: CloudQualityLevel = 'volumetric_low';

  public cloudBaseY = 920;
  public cloudTopY = 1780;

  constructor(scene: THREE.Scene) {
    this.volumetricUniforms = {
      uCameraPos: { value: new THREE.Vector3() },
      uWorldOriginOffset: { value: new THREE.Vector3() },
      uSunDirection: { value: new THREE.Vector3(0.5, 0.5, -0.5) },
      uSunColor: { value: new THREE.Vector3(1, 0.95, 0.85) },
      uAmbientColor: { value: new THREE.Vector3(0.5, 0.65, 0.85) },
      uFogColor: { value: new THREE.Vector3(0.6, 0.72, 0.84) },
      uTime: { value: 0 },
      uCloudBaseY: { value: this.cloudBaseY },
      uCloudTopY: { value: this.cloudTopY },
      uCloudCoverage: { value: 0.45 },
      uCloudDensity: { value: 0.95 },
      uCloudDarkness: { value: 0.1 },
      uWindSpeed: { value: 14 },
      uLightningFlash: { value: 0 },
      uMaxSteps: { value: 16 },
    };

    // Large bounding enclosure rendered from inside (BackSide) around camera
    const boxGeo = new THREE.BoxGeometry(22000, 4000, 22000);
    const volMat = new THREE.ShaderMaterial({
      vertexShader: cloudsVert,
      fragmentShader: cloudsFrag,
      uniforms: this.volumetricUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    });
    this.volumetricBox = new THREE.Mesh(boxGeo, volMat);
    this.volumetricBox.frustumCulled = false;
    this.volumetricBox.renderOrder = 2;
    this.group.add(this.volumetricBox);

    // Procedural soft radial cloud puff canvas texture for billboard/layered mobile fallback
    const puffTex = this.createSoftCloudPuffTexture();
    const planeGeo = new THREE.PlaneGeometry(680, 320);
    this.billboardMaterial = new THREE.MeshLambertMaterial({
      map: puffTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const count = 90;
    this.billboardLayer = new THREE.InstancedMesh(planeGeo, this.billboardMaterial, count);
    this.billboardLayer.frustumCulled = false;
    this.billboardLayer.renderOrder = 2;

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 650 + Math.random() * 8800;
      this.billboardOffsets.push({
        x: Math.cos(ang) * dist,
        y: this.cloudBaseY + Math.random() * (this.cloudTopY - this.cloudBaseY),
        z: Math.sin(ang) * dist,
        sx: 0.8 + Math.random() * 1.9,
        sy: 0.7 + Math.random() * 1.2,
        rot: Math.random() * Math.PI * 2,
      });
    }
    this.group.add(this.billboardLayer);
    scene.add(this.group);
    this.setQuality('volumetric_low');
  }

  private createSoftCloudPuffTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    const puffs = [
      [128, 136, 98, 0.48],
      [88, 148, 72, 0.42],
      [168, 144, 76, 0.42],
      [112, 98, 68, 0.36],
      [154, 108, 64, 0.34],
    ];
    for (const [px, py, r, alpha] of puffs) {
      const g = ctx.createRadialGradient(px, py, 8, px, py, r);
      g.addColorStop(0, `rgba(255,255,255,${alpha})`);
      g.addColorStop(0.55, `rgba(242,246,252,${alpha * 0.65})`);
      g.addColorStop(1, 'rgba(242,246,252,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Slight warm-lit top / soft grey base
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  setQuality(q: CloudQualityLevel): void {
    this.quality = q;
    const isVol = q === 'volumetric_low' || q === 'volumetric_high';
    this.volumetricBox.visible = isVol;
    this.billboardLayer.visible = !isVol;
    this.volumetricUniforms.uMaxSteps.value = q === 'volumetric_high' ? 10 : 6;
    this.billboardLayer.count = q === 'layered' ? 84 : 44;
  }

  setReflectionSteps(reflecting: boolean): void {
    if (!this.volumetricBox.visible) return;
    this.volumetricUniforms.uMaxSteps.value = reflecting
      ? 4
      : this.quality === 'volumetric_high'
      ? 10
      : 6;
  }

  update(
    elapsedTime: number,
    cameraPos: THREE.Vector3,
    cameraQuat: THREE.Quaternion,
    worldOriginOffset: THREE.Vector3,
    sunDirection: THREE.Vector3,
    weather: WeatherStateParams,
    lightningFlash: number
  ): void {
    if (this.quality === 'volumetric_low' || this.quality === 'volumetric_high') {
      this.volumetricBox.position.set(cameraPos.x, (this.cloudBaseY + this.cloudTopY) * 0.5, cameraPos.z);
      this.volumetricUniforms.uCameraPos.value.copy(cameraPos);
      this.volumetricUniforms.uWorldOriginOffset.value.copy(worldOriginOffset);
      this.volumetricUniforms.uSunDirection.value.copy(sunDirection);
      this.volumetricUniforms.uSunColor.value.set(...weather.sunColor);
      this.volumetricUniforms.uAmbientColor.value.set(
        weather.fogColor[0] * 0.85,
        weather.fogColor[1] * 0.9,
        weather.fogColor[2]
      );
      this.volumetricUniforms.uFogColor.value.set(...weather.fogColor);
      this.volumetricUniforms.uTime.value = elapsedTime;
      this.volumetricUniforms.uCloudCoverage.value = weather.cloudCoverage;
      this.volumetricUniforms.uCloudDensity.value = weather.cloudDensity;
      this.volumetricUniforms.uCloudDarkness.value = weather.cloudDarkness;
      this.volumetricUniforms.uWindSpeed.value = weather.windSpeed;
      this.volumetricUniforms.uLightningFlash.value = lightningFlash;
    } else {
      const dummy = new THREE.Object3D();
      const tint = 1.0 - weather.cloudDarkness * 0.55 + lightningFlash * 0.35;
      this.billboardMaterial.color.setRGB(
        weather.sunColor[0] * tint,
        weather.sunColor[1] * tint,
        weather.sunColor[2] * tint
      );
      this.billboardMaterial.opacity = THREE.MathUtils.clamp(weather.cloudCoverage * 0.9, 0.25, 0.88);
      const drift = elapsedTime * weather.windSpeed * 0.6;
      const n = this.billboardLayer.count;
      for (let i = 0; i < n; i++) {
        const b = this.billboardOffsets[i];
        const wx = ((b.x + drift + worldOriginOffset.x) % 16000 + 16000) % 16000 - 8000 + cameraPos.x;
        const wz = ((b.z + drift * 0.4 + worldOriginOffset.z) % 16000 + 16000) % 16000 - 8000 + cameraPos.z;
        dummy.position.set(wx, b.y, wz);
        dummy.quaternion.copy(cameraQuat);
        dummy.scale.set(b.sx, b.sy, 1);
        dummy.updateMatrix();
        this.billboardLayer.setMatrixAt(i, dummy.matrix);
      }
      this.billboardLayer.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.volumetricBox.geometry.dispose();
    (this.volumetricBox.material as THREE.Material).dispose();
    this.billboardLayer.geometry.dispose();
    this.billboardMaterial.map?.dispose();
    this.billboardMaterial.dispose();
  }
}
