import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export class AssetManager {
  private gltfLoader: GLTFLoader;
  private rgbeLoader: RGBELoader;
  private textureLoader: THREE.TextureLoader;
  private ktx2Loader: KTX2Loader | null = null;
  private dracoLoader: DRACOLoader | null = null;

  private textureCache = new Map<string, THREE.Texture>();
  private hdriCache = new Map<string, THREE.DataTexture>();
  private gltfCache = new Map<string, GLTF>();
  private inFlightGltf = new Map<string, Promise<GLTF>>();
  private inFlightTextures = new Map<string, Promise<THREE.Texture>>();

  constructor(renderer?: THREE.WebGLRenderer) {
    this.textureLoader = new THREE.TextureLoader();
    this.rgbeLoader = new RGBELoader();
    this.rgbeLoader.setDataType(THREE.HalfFloatType);
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    // Optional Draco & KTX2 support when decoder assets are mounted
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('./assets/decoders/draco/');
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    if (renderer) {
      this.attachRenderer(renderer);
    }
  }

  attachRenderer(renderer: THREE.WebGLRenderer): void {
    if (this.ktx2Loader) return;
    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath('./assets/decoders/basis/');
    this.ktx2Loader.detectSupport(renderer);
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
  }

  async loadTexture(
    url: string,
    options: {
      repeat?: boolean;
      srgb?: boolean;
      anisotropy?: number;
      flipY?: boolean;
    } = {}
  ): Promise<THREE.Texture> {
    const cacheKey = `${url}|${options.srgb ? 'srgb' : 'lin'}|${options.repeat ? 'rep' : 'clamp'}`;
    const existing = this.textureCache.get(cacheKey);
    if (existing) return existing;

    const pending = this.inFlightTextures.get(cacheKey);
    if (pending) return pending;

    const promise = new Promise<THREE.Texture>((resolve, reject) => {
      const onLoaded = (tex: THREE.Texture) => {
        tex.wrapS = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.wrapT = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (options.flipY !== undefined) tex.flipY = options.flipY;
        tex.anisotropy = options.anisotropy ?? 4;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        this.textureCache.set(cacheKey, tex);
        this.inFlightTextures.delete(cacheKey);
        resolve(tex);
      };

      if (url.endsWith('.ktx2') && this.ktx2Loader) {
        this.ktx2Loader.load(url, onLoaded, undefined, (err) => {
          this.inFlightTextures.delete(cacheKey);
          reject(err);
        });
      } else {
        this.textureLoader.load(url, onLoaded, undefined, (err) => {
          this.inFlightTextures.delete(cacheKey);
          reject(err);
        });
      }
    });

    this.inFlightTextures.set(cacheKey, promise);
    return promise;
  }

  async loadGLB(url: string): Promise<GLTF> {
    const existing = this.gltfCache.get(url);
    if (existing) return existing;

    const pending = this.inFlightGltf.get(url);
    if (pending) return pending;

    const promise = (async (): Promise<GLTF> => {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} ${res.statusText}`.trim());
        }

        const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
        const buffer = await res.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const headAscii = new TextDecoder('ascii')
          .decode(bytes.subarray(0, Math.min(32, bytes.length)))
          .trimStart()
          .toLowerCase();

        if (
          contentType.includes('text/html') ||
          headAscii.startsWith('<!doctype') ||
          headAscii.startsWith('<html') ||
          headAscii.startsWith('<')
        ) {
          throw new Error('File not found on server (received HTML instead of binary glTF .glb)');
        }

        if (url.toLowerCase().endsWith('.glb')) {
          if (bytes.byteLength < 12) {
            throw new Error('GLB file is empty or truncated');
          }
          const magic = new DataView(buffer).getUint32(0, true);
          if (magic !== 0x46546c67) {
            throw new Error('Invalid GLB header (expected glTF 2.0 binary magic bytes)');
          }
        }

        const resourcePath = THREE.LoaderUtils.extractUrlBase(url);
        const gltf = await this.gltfLoader.parseAsync(buffer, resourcePath);
        this.gltfCache.set(url, gltf);
        return gltf;
      } finally {
        this.inFlightGltf.delete(url);
      }
    })();

    this.inFlightGltf.set(url, promise);
    return promise;
  }

  async loadHDRI(url: string): Promise<THREE.DataTexture> {
    const existing = this.hdriCache.get(url);
    if (existing) return existing;

    return new Promise<THREE.DataTexture>((resolve, reject) => {
      this.rgbeLoader.load(
        url,
        (tex) => {
          tex.mapping = THREE.EquirectangularReflectionMapping;
          tex.needsUpdate = true;
          this.hdriCache.set(url, tex);
          resolve(tex);
        },
        undefined,
        reject
      );
    });
  }

  releaseTexture(urlPrefix: string): void {
    for (const [key, tex] of this.textureCache.entries()) {
      if (key.startsWith(urlPrefix)) {
        tex.dispose();
        this.textureCache.delete(key);
      }
    }
  }

  releaseGLB(url: string): void {
    const gltf = this.gltfCache.get(url);
    if (!gltf) return;
    disposeObject3D(gltf.scene);
    this.gltfCache.delete(url);
  }

  disposeAll(): void {
    for (const tex of this.textureCache.values()) {
      tex.dispose();
    }
    this.textureCache.clear();
    for (const hdr of this.hdriCache.values()) {
      hdr.dispose();
    }
    this.hdriCache.clear();
    for (const gltf of this.gltfCache.values()) {
      disposeObject3D(gltf.scene);
    }
    this.gltfCache.clear();
    this.dracoLoader?.dispose();
    this.ktx2Loader?.dispose();
  }
}

export interface NormalizedWorldGLBMetrics {
  size: THREE.Vector3;
  box: THREE.Box3;
  scaleFactor: number;
}

export function normalizeWorldGLB(
  root: THREE.Object3D,
  targetLongestAxisM: number,
  options?: {
    groundAtZero?: boolean;
    centerXZ?: boolean;
    rotationX?: number;
    rotationY?: number;
    rotationZ?: number;
    castShadow?: boolean;
    receiveShadow?: boolean;
  }
): NormalizedWorldGLBMetrics {
  const groundAtZero = options?.groundAtZero ?? true;
  const centerXZ = options?.centerXZ ?? true;
  if (options?.rotationX) root.rotation.x += options.rotationX;
  if (options?.rotationY) root.rotation.y += options.rotationY;
  if (options?.rotationZ) root.rotation.z += options.rotationZ;

  root.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(root);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const longest = Math.max(0.001, rawSize.x, rawSize.y, rawSize.z);
  const scaleFactor = targetLongestAxisM / longest;
  root.scale.multiplyScalar(scaleFactor);

  root.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(root);
  const center = scaledBox.getCenter(new THREE.Vector3());

  if (centerXZ) {
    root.position.x -= center.x;
    root.position.z -= center.z;
  }
  if (groundAtZero) {
    root.position.y -= scaledBox.min.y;
  } else {
    root.position.y -= center.y;
  }

  root.updateMatrixWorld(true);
  const finalBox = new THREE.Box3().setFromObject(root);
  const finalSize = finalBox.getSize(new THREE.Vector3());

  const castShadow = options?.castShadow ?? true;
  const receiveShadow = options?.receiveShadow ?? true;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if (m instanceof THREE.MeshStandardMaterial) {
          if (m.map && m.map.colorSpace !== THREE.SRGBColorSpace) {
            m.map.colorSpace = THREE.SRGBColorSpace;
          }
          m.envMapIntensity = Math.min(1.1, m.envMapIntensity || 0.72);
        }
      }
    }
  });

  return { size: finalSize, box: finalBox, scaleFactor };
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
      obj.geometry?.dispose();
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) {
        if (!mat) continue;
        for (const key of Object.keys(mat)) {
          const val = (mat as Record<string, unknown>)[key];
          if (val && typeof val === 'object' && 'isTexture' in val) {
            (val as THREE.Texture).dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}
