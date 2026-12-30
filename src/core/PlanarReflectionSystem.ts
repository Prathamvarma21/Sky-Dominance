import * as THREE from 'three';

/**
 * Reusable oblique-clipped planar reflection render target for horizontal surfaces
 * (hangar sealed concrete floor, flight ocean, wet runway surfaces).
 */
export class PlanarReflectionSystem {
  public readonly renderTarget: THREE.WebGLRenderTarget;
  public readonly textureMatrix = new THREE.Matrix4();
  public readonly virtualCamera = new THREE.PerspectiveCamera();

  private clipBias: number;
  private resolutionScale: number;
  private maxWidth: number;
  private maxHeight: number;
  private reflectorPlane = new THREE.Plane();
  private normal = new THREE.Vector3(0, 1, 0);
  private reflectorWorldPos = new THREE.Vector3();
  private cameraWorldPos = new THREE.Vector3();
  private rotationMatrix = new THREE.Matrix4();
  private lookAtPosition = new THREE.Vector3();
  private view = new THREE.Vector3();
  private target = new THREE.Vector3();
  private clipPlane = new THREE.Vector4();
  private q = new THREE.Vector4();

  constructor(options: { clipBias?: number; scale?: number; maxWidth?: number; maxHeight?: number } = {}) {
    this.clipBias = options.clipBias ?? 0.004;
    this.resolutionScale = options.scale ?? 0.5;
    this.maxWidth = options.maxWidth ?? 800;
    this.maxHeight = options.maxHeight ?? 450;
    const width = Math.min(this.maxWidth, Math.max(64, Math.floor(window.innerWidth * this.resolutionScale)));
    const height = Math.min(this.maxHeight, Math.max(64, Math.floor(window.innerHeight * this.resolutionScale)));
    this.renderTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples: 0,
      depthBuffer: true,
    });
    this.renderTarget.texture.generateMipmaps = false;
  }

  get texture(): THREE.Texture {
    return this.renderTarget.texture;
  }

  setScale(scale: number): void {
    const clamped = Math.max(0.22, Math.min(0.85, scale));
    if (Math.abs(clamped - this.resolutionScale) < 0.04) return;
    this.resolutionScale = clamped;
    this.resize(window.innerWidth, window.innerHeight);
  }

  setMaxSize(maxWidth: number, maxHeight: number): void {
    if (this.maxWidth === maxWidth && this.maxHeight === maxHeight) return;
    this.maxWidth = maxWidth;
    this.maxHeight = maxHeight;
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(width: number, height: number): void {
    const w = Math.min(this.maxWidth, Math.max(64, Math.floor(width * this.resolutionScale)));
    const h = Math.min(this.maxHeight, Math.max(64, Math.floor(height * this.resolutionScale)));
    if (this.renderTarget.width !== w || this.renderTarget.height !== h) {
      this.renderTarget.setSize(w, h);
    }
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.Camera,
    planeY: number,
    options: {
      hideObjects?: (THREE.Object3D | null | undefined)[];
      beforeRender?: (virtualCamera: THREE.PerspectiveCamera) => void;
      afterRender?: () => void;
    } = {}
  ): void {
    this.reflectorWorldPos.set(0, planeY, 0);
    this.normal.set(0, 1, 0);
    this.cameraWorldPos.setFromMatrixPosition(mainCamera.matrixWorld);

    // Only render when camera is above the reflection plane
    if (this.cameraWorldPos.y <= planeY + 0.05) return;

    this.view.subVectors(this.reflectorWorldPos, this.cameraWorldPos);
    this.view.reflect(this.normal).negate();
    this.view.add(this.reflectorWorldPos);

    this.rotationMatrix.extractRotation(mainCamera.matrixWorld);
    this.lookAtPosition.set(0, 0, -1).applyMatrix4(this.rotationMatrix).add(this.cameraWorldPos);

    this.target.subVectors(this.reflectorWorldPos, this.lookAtPosition);
    this.target.reflect(this.normal).negate();
    this.target.add(this.reflectorWorldPos);

    this.virtualCamera.position.copy(this.view);
    this.virtualCamera.up.set(0, 1, 0).applyMatrix4(this.rotationMatrix).reflect(this.normal);
    this.virtualCamera.lookAt(this.target);

    if (mainCamera instanceof THREE.PerspectiveCamera) {
      this.virtualCamera.fov = mainCamera.fov;
      this.virtualCamera.aspect = mainCamera.aspect;
      this.virtualCamera.near = mainCamera.near;
      this.virtualCamera.far = mainCamera.far;
    }
    this.virtualCamera.updateMatrixWorld();
    this.virtualCamera.projectionMatrix.copy(mainCamera.projectionMatrix);

    // Projective texture matrix mapping world position -> reflection UV [0..1]
    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this.textureMatrix.multiply(this.virtualCamera.projectionMatrix);
    this.textureMatrix.multiply(this.virtualCamera.matrixWorldInverse);

    // Oblique clip plane at y = planeY (Lengyel method)
    this.reflectorPlane.setFromNormalAndCoplanarPoint(this.normal, this.reflectorWorldPos);
    this.reflectorPlane.applyMatrix4(this.virtualCamera.matrixWorldInverse);
    this.clipPlane.set(
      this.reflectorPlane.normal.x,
      this.reflectorPlane.normal.y,
      this.reflectorPlane.normal.z,
      this.reflectorPlane.constant
    );

    const proj = this.virtualCamera.projectionMatrix;
    this.q.x = (Math.sign(this.clipPlane.x) + proj.elements[8]) / proj.elements[0];
    this.q.y = (Math.sign(this.clipPlane.y) + proj.elements[9]) / proj.elements[5];
    this.q.z = -1.0;
    this.q.w = (1.0 + proj.elements[10]) / proj.elements[14];
    this.clipPlane.multiplyScalar(2.0 / this.clipPlane.dot(this.q));
    proj.elements[2] = this.clipPlane.x;
    proj.elements[6] = this.clipPlane.y;
    proj.elements[10] = this.clipPlane.z + 1.0 - this.clipBias;
    proj.elements[14] = this.clipPlane.w;

    const prevVisibility: { obj: THREE.Object3D; visible: boolean }[] = [];
    for (const obj of options.hideObjects ?? []) {
      if (obj) {
        prevVisibility.push({ obj, visible: obj.visible });
        obj.visible = false;
      }
    }

    const prevTarget = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;

    try {
      renderer.xr.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      options.beforeRender?.(this.virtualCamera);
      renderer.setRenderTarget(this.renderTarget);
      renderer.state.buffers.depth.setMask(true);
      renderer.clear(true, true, false);
      renderer.render(scene, this.virtualCamera);
    } finally {
      options.afterRender?.();
      for (const entry of prevVisibility) {
        entry.obj.visible = entry.visible;
      }
      renderer.xr.enabled = prevXr;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.setRenderTarget(prevTarget);
    }
  }

  dispose(): void {
    this.renderTarget.dispose();
  }
}
