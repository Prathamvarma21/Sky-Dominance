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
  private inFlightHdri = new Map<string, Promise<THREE.DataTexture>>();
  private gltfCache = new Map<string, GLTF>();
  private inFlightGltf = new Map<string, Promise<GLTF>>();
  private inFlightTextures = new Map<string, Promise<THREE.Texture>>();
  public maxAnisotropy = 8;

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
    this.maxAnisotropy = Math.min(16, Math.max(4, renderer.capabilities.getMaxAnisotropy()));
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

    const loadSingle = (targetUrl: string): Promise<THREE.Texture> =>
      new Promise<THREE.Texture>((resolve, reject) => {
        const onLoaded = (tex: THREE.Texture) => {
          tex.wrapS = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
          tex.wrapT = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
          tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          if (options.flipY !== undefined) tex.flipY = options.flipY;
          tex.anisotropy = options.anisotropy ?? this.maxAnisotropy;
          tex.generateMipmaps = true;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.needsUpdate = true;
          resolve(tex);
        };

        if (targetUrl.endsWith('.ktx2') && this.ktx2Loader) {
          this.ktx2Loader.load(targetUrl, onLoaded, undefined, reject);
        } else {
          this.textureLoader.load(targetUrl, onLoaded, undefined, reject);
        }
      });

    const promise = (async (): Promise<THREE.Texture> => {
      try {
        const tex = await loadSingle(url);
        this.textureCache.set(cacheKey, tex);
        return tex;
      } catch (err) {
        if (url.includes('/2k/')) {
          const fallbackUrl = url.replace('/2k/', '/1k/');
          const tex = await loadSingle(fallbackUrl);
          this.textureCache.set(cacheKey, tex);
          return tex;
        }
        throw err;
      } finally {
        this.inFlightTextures.delete(cacheKey);
      }
    })();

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

    const pending = this.inFlightHdri.get(url);
    if (pending) return pending;

    const promise = new Promise<THREE.DataTexture>((resolve, reject) => {
      this.rgbeLoader.load(
        url,
        (tex) => {
          tex.mapping = THREE.EquirectangularReflectionMapping;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.needsUpdate = true;
          this.hdriCache.set(url, tex);
          this.inFlightHdri.delete(url);
          resolve(tex);
        },
        undefined,
        (err) => {
          this.inFlightHdri.delete(url);
          reject(err);
        }
      );
    });

    this.inFlightHdri.set(url, promise);
    return promise;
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
