import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { TextureFactory } from './TextureFactory.ts';

export interface ModelAssetConfig {
  file: string;
  scale?: number;
  yOffset?: number;
  rotationY?: number;
  autoGround?: boolean;
  pixelated?: boolean;
  flatShading?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  animations?: Record<string, string>;
}

export interface AssetManifest {
  note?: string;
  models?: Record<string, string | ModelAssetConfig>;
  textures?: Record<string, string>;
  bumpMaps?: Record<string, string>;
  icons?: Record<string, string>;
  portraits?: Record<string, string>;
  sprites?: Record<string, string>;
  tilesets?: Record<string, string>;
  ui?: Record<string, string>;
  audio?: Record<string, string>;
}

interface LoadedModelTemplate {
  key: string;
  config: Required<Pick<ModelAssetConfig, 'scale' | 'yOffset' | 'rotationY' | 'autoGround' | 'pixelated' | 'flatShading' | 'castShadow' | 'receiveShadow'>> & {
    file: string;
    animations: Record<string, string>;
  };
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  hasSkinnedMesh: boolean;
  alignOffset: THREE.Vector3;
}

export interface InstantiatedModel {
  key: string;
  root: THREE.Group;
  mixer?: THREE.AnimationMixer;
  clips: Map<string, THREE.AnimationClip>;
  animMap: Record<string, string>;
  turretHead?: THREE.Object3D;
  animPart?: THREE.Object3D;
}

/**
 * Custom 3D Asset & GLTF/GLB Loader for Pixel Wilderness 3D.
 *
 * Reads `/assets/manifest.json` and loads:
 * - `.glb` / `.gltf` models from `/assets/models/` (Blockbench / Blender / Image-to-3D)
 * - `.png` pixel-art textures from `/assets/textures/`
 * - `.png` UI item icons from `/assets/icons/`
 *
 * Automatically enforces crisp `THREE.NearestFilter` (no blur/mipmaps),
 * auto-grounding (`y = 0`), shadow casting, and AnimationClip cloning so
 * user-created 3D pixel-art models drop straight into the live game.
 */
export class AssetLoader {
  private readonly textures: TextureFactory;
  private readonly gltfLoader = new GLTFLoader();
  private readonly texLoader = new THREE.TextureLoader();
  private readonly modelTemplates = new Map<string, LoadedModelTemplate>();
  private readonly spriteTextures = new Map<string, THREE.Texture>();
  private readonly failedKeys = new Map<string, string>();
  private loaded = false;

  public manifest: AssetManifest = {};

  constructor(textures: TextureFactory) {
    this.textures = textures;
  }

  public isLoaded(): boolean {
    return this.loaded;
  }

  public hasModel(key: string): boolean {
    return this.modelTemplates.has(key);
  }

  public getSpriteTexture(key: string): THREE.Texture | null {
    return this.spriteTextures.get(key) || null;
  }

  public getLoadedSummary(): {
    models: string[];
    textures: string[];
    bumpMaps: string[];
    icons: string[];
    sprites: string[];
    tilesets: string[];
    ui: string[];
    failed: Record<string, string>;
  } {
    return {
      models: [...this.modelTemplates.keys()],
      textures: Object.keys(this.manifest.textures || {}).filter((k) => !this.failedKeys.has(`texture:${k}`)),
      bumpMaps: Object.keys(this.manifest.bumpMaps || {}).filter((k) => !this.failedKeys.has(`bump:${k}`)),
      icons: Object.keys(this.manifest.icons || {}).filter((k) => !this.failedKeys.has(`icon:${k}`)),
      sprites: [...this.spriteTextures.keys()],
      tilesets: Object.keys(this.manifest.tilesets || {}),
      ui: Object.keys(this.manifest.ui || {}),
      failed: Object.fromEntries(this.failedKeys.entries())
    };
  }

  private _resolvePath(folder: 'models' | 'textures' | 'icons' | 'sprites' | 'tilesets' | 'ui', file: string): string {
    const trimmed = file.trim();
    if (/^(https?:)?\/\//i.test(trimmed) || trimmed.startsWith('/')) {
      return trimmed;
    }
    return `/assets/${folder}/${trimmed.replace(/^\.?\//, '')}`;
  }

  private _normalizeConfig(entry: string | ModelAssetConfig): LoadedModelTemplate['config'] {
    const cfg: ModelAssetConfig = typeof entry === 'string' ? { file: entry } : entry;
    return {
      file: cfg.file,
      scale: typeof cfg.scale === 'number' && Number.isFinite(cfg.scale) ? cfg.scale : 1,
      yOffset: typeof cfg.yOffset === 'number' && Number.isFinite(cfg.yOffset) ? cfg.yOffset : 0,
      rotationY: typeof cfg.rotationY === 'number' && Number.isFinite(cfg.rotationY) ? cfg.rotationY : 0,
      autoGround: cfg.autoGround !== false,
      pixelated: cfg.pixelated !== false,
      flatShading: cfg.flatShading !== false,
      castShadow: cfg.castShadow !== false,
      receiveShadow: cfg.receiveShadow !== false,
      animations: cfg.animations || {}
    };
  }

  private _applyPixelMaterialStyle(
    root: THREE.Object3D,
    opts: { pixelated: boolean; flatShading: boolean; castShadow: boolean; receiveShadow: boolean }
  ): void {
    const configureTex = (tex: THREE.Texture | null | undefined, isColor: boolean) => {
      if (!tex) return;
      if (opts.pixelated) {
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
      }
      if (isColor) {
        tex.colorSpace = THREE.SRGBColorSpace;
      }
      tex.needsUpdate = true;
    };

    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = opts.castShadow;
      mesh.receiveShadow = opts.receiveShadow;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        const m = mat as THREE.MeshStandardMaterial;
        configureTex(m.map, true);
        configureTex(m.emissiveMap, true);
        configureTex(m.alphaMap, false);
        configureTex(m.roughnessMap, false);
        configureTex(m.metalnessMap, false);

        if (opts.flatShading && 'flatShading' in m) {
          m.flatShading = true;
        }
        // Inject 128-Bit handcrafted pixel grain + subtle relief bump onto untextured solid-color .glb meshes!
        const hasEmissive = Boolean(m.emissive && m.emissive.getHex() !== 0);
        if (!m.map && !hasEmissive && 'roughness' in m) {
          m.map = this.textures.getPixelGrainTexture();
          if (!m.bumpMap) {
            m.bumpMap = this.textures.getPixelGrainBump();
            m.bumpScale = 0.025;
          }
          m.needsUpdate = true;
        }
        // Keep retro matte 128-Bit voxel feel instead of shiny plastic default PBR
        if (typeof m.roughness === 'number' && m.roughness < 0.75 && !m.roughnessMap) {
          m.roughness = 0.84;
        }
        if (typeof m.metalness === 'number' && m.metalness > 0.2 && !m.metalnessMap) {
          m.metalness = 0.08;
        }
        m.needsUpdate = true;
      }
    });
  }

  /**
   * Loads `/assets/manifest.json` and preloads every declared `.glb`, texture, and icon.
   * Safe to call on startup — silently falls back to built-in procedural meshes on error.
   */
  async loadManifest(manifestUrl = '/assets/manifest.json'): Promise<boolean> {
    this.failedKeys.clear();

    try {
      const res = await fetch(manifestUrl, { cache: 'no-cache' });
      if (!res.ok) {
        this.loaded = true;
        return false;
      }
      const data = (await res.json()) as AssetManifest;
      this.manifest = data && typeof data === 'object' ? data : {};
    } catch (err) {
      console.warn('[AssetLoader] Could not read /assets/manifest.json; using built-in procedural 3D models.', err);
      this.loaded = true;
      return false;
    }

    const tasks: Promise<void>[] = [];

    // 1. Custom Pixel Textures (.png) -> override TextureFactory materials
    for (const [key, file] of Object.entries(this.manifest.textures || {})) {
      if (key.startsWith('_') || typeof file !== 'string' || !file.trim()) continue;
      const url = this._resolvePath('textures', file);
      tasks.push(
        this._loadPixelTexture(url)
          .then((tex) => {
            this.textures.applyCustomTexture(key, tex);
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : String(err);
            this.failedKeys.set(`texture:${key}`, `${url} (${msg})`);
            console.warn(`[AssetLoader] Failed to load custom texture "${key}" from ${url}:`, err);
          })
      );
    }

    // 1b. Custom 128-Bit Relief Bump Maps (.png) -> MeshStandardMaterial tactile depth
    for (const [key, file] of Object.entries(this.manifest.bumpMaps || {})) {
      if (key.startsWith('_') || typeof file !== 'string' || !file.trim()) continue;
      const url = this._resolvePath('textures', file);
      tasks.push(
        this._loadLinearBumpTexture(url)
          .then((tex) => {
            this.textures.applyCustomBumpMap(key, tex);
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : String(err);
            this.failedKeys.set(`bump:${key}`, `${url} (${msg})`);
            console.warn(`[AssetLoader] Failed to load bump map "${key}" from ${url}:`, err);
          })
      );
    }

    // 2. Custom UI Item Icons (.png) -> override TextureFactory.itemIcons
    for (const [itemId, file] of Object.entries(this.manifest.icons || {})) {
      if (itemId.startsWith('_') || typeof file !== 'string' || !file.trim()) continue;
      const url = this._resolvePath('icons', file);
      tasks.push(
        this._verifyImageUrl(url)
          .then(() => {
            this.textures.applyCustomIcon(itemId, url);
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : String(err);
            this.failedKeys.set(`icon:${itemId}`, `${url} (${msg})`);
            console.warn(`[AssetLoader] Failed to load custom icon "${itemId}" from ${url}:`, err);
          })
      );
    }

    // 3. Custom 3D Models (.glb / .gltf) -> Blockbench / Blender / Image-to-3D
    for (const [key, entry] of Object.entries(this.manifest.models || {})) {
      if (key.startsWith('_') || !entry) continue;
      const cfg = this._normalizeConfig(entry);
      if (!cfg.file) continue;
      const url = this._resolvePath('models', cfg.file);
      tasks.push(
        this.gltfLoader
          .loadAsync(url)
          .then((gltf) => {
            this._applyPixelMaterialStyle(gltf.scene, cfg);
            let hasSkinnedMesh = false;
            gltf.scene.traverse((obj) => {
              if ((obj as THREE.SkinnedMesh).isSkinnedMesh) hasSkinnedMesh = true;
            });
            // Precompute alignment offset ONCE at load time (eliminates expensive Box3.setFromObject on every spawn!)
            const basePos = gltf.scene.position.clone();
            const alignOffset = basePos.clone();
            alignOffset.y += cfg.yOffset;
            if (cfg.autoGround) {
              gltf.scene.scale.setScalar(cfg.scale);
              if (cfg.rotationY !== 0) gltf.scene.rotation.y = (cfg.rotationY * Math.PI) / 180;
              gltf.scene.updateMatrixWorld(true);
              const box = new THREE.Box3().setFromObject(gltf.scene);
              if (!box.isEmpty()) {
                const center = box.getCenter(new THREE.Vector3());
                alignOffset.set(basePos.x - center.x, basePos.y - box.min.y + cfg.yOffset, basePos.z - center.z);
              }
              gltf.scene.scale.setScalar(1);
              gltf.scene.rotation.y = 0;
              gltf.scene.position.copy(basePos);
              gltf.scene.updateMatrixWorld(true);
            }
            this.modelTemplates.set(key, {
              key,
              config: cfg,
              scene: gltf.scene,
              animations: gltf.animations || [],
              hasSkinnedMesh,
              alignOffset
            });
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : String(err);
            this.failedKeys.set(`model:${key}`, `${url} (${msg})`);
            console.warn(`[AssetLoader] Failed to load 3D model "${key}" from ${url}:`, err);
          })
      );
    }

    // 4. Custom 64-Bit Animated VFX Sprite Sheets (.png) -> billboard combat & atmosphere effects
    for (const [key, file] of Object.entries(this.manifest.sprites || {})) {
      if (key.startsWith('_') || !key.startsWith('vfx_') || typeof file !== 'string' || !file.trim()) continue;
      const url = this._resolvePath('sprites', file);
      tasks.push(
        this._loadPixelTexture(url)
          .then((tex) => {
            this.spriteTextures.set(key, tex);
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : String(err);
            this.failedKeys.set(`sprite:${key}`, `${url} (${msg})`);
            console.warn(`[AssetLoader] Failed to load VFX sprite "${key}" from ${url}:`, err);
          })
      );
    }

    await Promise.all(tasks);
    this.loaded = true;

    const summary = this.getLoadedSummary();
    const total = summary.models.length + summary.textures.length + summary.icons.length + summary.sprites.length;
    if (total > 0 || Object.keys(summary.failed).length > 0) {
      console.info(
        `[AssetLoader] Ready — models: ${summary.models.length}, textures: ${summary.textures.length}, icons: ${summary.icons.length}, vfxSprites: ${summary.sprites.length}, ui: ${summary.ui.length}`,
        summary
      );
    }
    return total > 0;
  }

  private _loadPixelTexture(url: string): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
      this.texLoader.load(
        url,
        (tex) => {
          tex.magFilter = THREE.NearestFilter;
          tex.minFilter = THREE.NearestFilter;
          tex.generateMipmaps = false;
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        (err) => reject(err)
      );
    });
  }

  private _loadLinearBumpTexture(url: string): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
      this.texLoader.load(
        url,
        (tex) => {
          tex.magFilter = THREE.NearestFilter;
          tex.minFilter = THREE.NearestFilter;
          tex.generateMipmaps = false;
          tex.colorSpace = THREE.NoColorSpace;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        (err) => reject(err)
      );
    });
  }

  private _verifyImageUrl(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image failed to load'));
      img.src = url;
    });
  }

  /**
   * Instantiates the first matching custom 3D model from `keys` (e.g. `['player_ranger', 'player']`).
   * Returns `null` if none of the keys are loaded, allowing automatic fallback to procedural meshes.
   */
  instantiateModel(keys: string | string[], opts?: { skipMixer?: boolean }): InstantiatedModel | null {
    const candidates = Array.isArray(keys) ? keys : [keys];
    let tpl: LoadedModelTemplate | undefined;
    for (const key of candidates) {
      const found = this.modelTemplates.get(key);
      if (found) {
        tpl = found;
        break;
      }
    }
    if (!tpl) return null;

    // Fast Group.clone(true) for non-skinned voxel models (3-5x faster & lower GC than SkeletonUtils.clone!)
    const cloned = (tpl.hasSkinnedMesh ? SkeletonUtils.clone(tpl.scene) : tpl.scene.clone(true)) as THREE.Group;
    const cfg = tpl.config;

    const wrapper = new THREE.Group();
    wrapper.name = `custom_model:${tpl.key}`;

    cloned.scale.setScalar(cfg.scale);
    if (cfg.rotationY !== 0) {
      cloned.rotation.y = (cfg.rotationY * Math.PI) / 180;
    }
    cloned.position.copy(tpl.alignOffset);
    wrapper.add(cloned);

    let turretHead: THREE.Object3D | undefined;
    let animPart: THREE.Object3D | undefined;
    cloned.traverse((obj) => {
      const n = obj.name.toLowerCase();
      if (!turretHead && (n === 'turret' || n === 'turrethead' || n === 'turret_head' || n === 'head_turret')) {
        turretHead = obj;
      }
      if (!animPart && (n === 'anim' || n === 'animpart' || n === 'anim_part' || n === 'flame' || n === 'crystal')) {
        animPart = obj;
      }
    });

    const clips = new Map<string, THREE.AnimationClip>();
    if (!opts?.skipMixer) {
      for (const clip of tpl.animations) {
        clips.set(clip.name.toLowerCase(), clip);
      }
    }

    const mixer = !opts?.skipMixer && tpl.animations.length > 0 ? new THREE.AnimationMixer(cloned) : undefined;

    return {
      key: tpl.key,
      root: wrapper,
      mixer,
      clips,
      animMap: cfg.animations,
      turretHead,
      animPart
    };
  }
}
