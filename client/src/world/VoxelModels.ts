import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader.ts';
import type { TextureFactory } from '../core/TextureFactory.ts';

/**
 * 128-Bit HD Low-Poly Voxel 3D Model Factory.
 * Applies shared 128×128 pixel-art surface grain + PBR relief bumpMap onto every sculpted
 * voxel primitive so heroes, mounts, wildlife, monsters, towers, and bosses never look like flat plastic!
 */
export class VoxelModels {
  public readonly textures: TextureFactory;
  public readonly assets: AssetLoader;
  private readonly colorMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly geoCache = new Map<string, THREE.BufferGeometry>();
  private blobShadowGeo: THREE.PlaneGeometry | null = null;
  private blobShadowMat: THREE.MeshBasicMaterial | null = null;

  constructor(textures: TextureFactory, assets: AssetLoader) {
    this.textures = textures;
    this.assets = assets;
  }

  private _geo<T extends THREE.BufferGeometry>(key: string, create: () => T): T {
    let g = this.geoCache.get(key) as T | undefined;
    if (!g) {
      g = create();
      this.geoCache.set(key, g);
    }
    return g;
  }

  mat(color: number, emissive = 0x000000, opacity = 1): THREE.MeshStandardMaterial {
    const key = `${color}_${emissive}_${opacity}`;
    const cached = this.colorMatCache.get(key);
    if (cached) return cached;
    const isGlowing = emissive !== 0;
    const m = new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: isGlowing ? 0.85 : 0,
      map: isGlowing ? null : this.textures.getPixelGrainTexture(),
      bumpMap: isGlowing ? null : this.textures.getPixelGrainBump(),
      bumpScale: isGlowing ? 0 : 0.028,
      roughness: isGlowing ? 0.35 : 0.82,
      metalness: isGlowing ? 0.12 : 0.04,
      flatShading: true,
      transparent: opacity < 1,
      opacity
    });
    this.colorMatCache.set(key, m);
    return m;
  }

  mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, castShadow = true): THREE.Mesh {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  }

  box(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0, castShadow = true): THREE.Mesh {
    return this.mesh(this._geo(`b:${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), material, x, y, z, castShadow);
  }

  cyl(rt: number, rb: number, h: number, segs: number, material: THREE.Material, x = 0, y = 0, z = 0, castShadow = true): THREE.Mesh {
    return this.mesh(this._geo(`c:${rt},${rb},${h},${segs}`, () => new THREE.CylinderGeometry(rt, rb, h, segs)), material, x, y, z, castShadow);
  }

  cone(r: number, h: number, segs: number, material: THREE.Material, x = 0, y = 0, z = 0, castShadow = true): THREE.Mesh {
    return this.mesh(this._geo(`cn:${r},${h},${segs}`, () => new THREE.ConeGeometry(r, h, segs)), material, x, y, z, castShadow);
  }

  dodec(r: number, material: THREE.Material, x = 0, y = 0, z = 0, castShadow = true): THREE.Mesh {
    return this.mesh(this._geo(`d:${r}`, () => new THREE.DodecahedronGeometry(r, 0)), material, x, y, z, castShadow);
  }

  octa(r: number, material: THREE.Material, x = 0, y = 0, z = 0, castShadow = true): THREE.Mesh {
    return this.mesh(this._geo(`o:${r}`, () => new THREE.OctahedronGeometry(r, 0)), material, x, y, z, castShadow);
  }

  /**
   * Shared ultra-lightweight soft oval ground contact shadow (2 triangles, 1 shared 64×64 CanvasTexture).
   * Gives Nintendo/Tunic-style depth & grounding to every hero, animal, tree, rock, and building
   * with ZERO real-time shadow-map GPU overhead (works identically on LOW, MEDIUM, and HIGH!).
   */
  createBlobShadow(radiusX = 1.0, radiusZ = radiusX, y = 0.032): THREE.Mesh {
    if (!this.blobShadowGeo || !this.blobShadowMat) {
      const cv = document.createElement('canvas');
      cv.width = 64;
      cv.height = 64;
      const ctx = cv.getContext('2d')!;
      const grad = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
      grad.addColorStop(0, 'rgba(10, 16, 26, 0.56)');
      grad.addColorStop(0.52, 'rgba(10, 16, 26, 0.32)');
      grad.addColorStop(0.82, 'rgba(10, 16, 26, 0.10)');
      grad.addColorStop(1, 'rgba(10, 16, 26, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);

      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;

      this.blobShadowGeo = new THREE.PlaneGeometry(1, 1);
      this.blobShadowGeo.rotateX(-Math.PI / 2);
      this.blobShadowMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1
      });
    }
    const mesh = new THREE.Mesh(this.blobShadowGeo, this.blobShadowMat);
    mesh.scale.set(radiusX, 1, radiusZ);
    mesh.position.y = y;
    mesh.renderOrder = 2;
    return mesh;
  }

  // === 14 64-BIT LOW-POLY RESOURCE NODES ===
  createResourceVisual(type: string, skipMixer = false): { group: THREE.Group; mixer?: THREE.AnimationMixer } {
    const shadowR =
      type.includes('tree') ? 1.75 :
      type === 'giant_mushroom' || type === 'mossy_boulder' ? 1.38 :
      type.includes('bush') || type === 'herb_patch' ? 1.02 :
      type === 'hollow_log' ? 1.45 : 1.18;

    const custom = this.assets.instantiateModel([`resource_${type}`, type], { skipMixer });
    if (custom) {
      if (custom.mixer && custom.clips.size > 0) {
        const idleClip = custom.clips.get('idle') || custom.clips.values().next().value;
        if (idleClip) {
          custom.mixer.clipAction(idleClip).play();
          custom.mixer.update(Math.random() * idleClip.duration);
        }
      }
      custom.root.add(this.createBlobShadow(shadowR, shadowR * 0.92, 0.028));
      return { group: custom.root, mixer: custom.mixer };
    }
    const group = this.createResourceMesh(type);
    group.add(this.createBlobShadow(shadowR, shadowR * 0.92, 0.028));
    return { group };
  }

  createResourceMesh(type: string): THREE.Group {
    const custom = this.assets.instantiateModel([`resource_${type}`, type]);
    if (custom) return custom.root;

    const g = new THREE.Group();
    const bark = this.textures.getVoxelMaterial('wood_bark');
    const oakLeaves = this.textures.getVoxelMaterial('leaves_oak');
    const pineLeaves = this.textures.getVoxelMaterial('leaves_pine');
    const deadWood = this.textures.getVoxelMaterial('leaves_dead');
    const stone = this.textures.getVoxelMaterial('stone_block');

    if (type === 'tree') {
      // Tapered 7-sided oak trunk + flared roots + sculpted low-poly canopy domes
      g.add(this.cyl(0.14, 0.25, 1.05, 7, bark, 0, 0.52, 0));
      g.add(this.dodec(0.68, oakLeaves, 0, 1.38, 0));
      g.add(this.dodec(0.46, this.mat(0x3a9440), -0.35, 1.18, 0.22));
      g.add(this.dodec(0.44, this.mat(0x286e2e), 0.34, 1.2, -0.2));
      g.add(this.dodec(0.42, this.mat(0x52bd56), 0.05, 1.82, 0.06));
    } else if (type === 'pine_tree') {
      // Classic 64-bit layered conical Snow Pine!
      g.add(this.cyl(0.12, 0.2, 0.75, 6, bark, 0, 0.38, 0));
      g.add(this.cone(0.74, 0.85, 7, pineLeaves, 0, 0.96, 0));
      g.add(this.cone(0.58, 0.78, 7, pineLeaves, 0, 1.48, 0));
      g.add(this.cone(0.42, 0.68, 7, pineLeaves, 0, 1.94, 0));
      g.add(this.cone(0.24, 0.36, 7, this.mat(0xeef7ff), 0, 2.24, 0));
    } else if (type === 'dead_tree') {
      const trunk = this.cyl(0.1, 0.24, 1.55, 6, deadWood, 0, 0.76, 0);
      trunk.rotation.z = 0.08;
      const b1 = this.cyl(0.05, 0.1, 0.78, 5, deadWood, 0.28, 1.18, 0);
      b1.rotation.z = -0.85;
      const b2 = this.cyl(0.04, 0.09, 0.68, 5, deadWood, -0.26, 1.05, 0.14);
      b2.rotation.z = 0.78;
      g.add(trunk, b1, b2);
    } else if (type === 'rock' || type === 'desert_rock') {
      const rockMat = type === 'desert_rock' ? this.mat(0xc79658) : stone;
      const main = this.dodec(0.48, rockMat, 0, 0.32, 0);
      main.scale.set(1.15, 0.78, 1.05);
      const sub = this.dodec(0.3, rockMat, 0.28, 0.22, 0.2);
      g.add(main, sub);
    } else if (type === 'iron_vein' || type === 'gold_vein' || type === 'coal_vein') {
      const oreKey = type === 'iron_vein' ? 'iron_ore' : type === 'gold_vein' ? 'gold_ore' : 'coal_ore';
      const nuggetColor = type === 'iron_vein' ? 0xd98a52 : type === 'gold_vein' ? 0xffd230 : 0x1e2028;
      const nuggetEmissive = type === 'gold_vein' ? 0x6b4c00 : 0x000000;
      const main = this.dodec(0.5, this.textures.getVoxelMaterial(oreKey), 0, 0.34, 0);
      main.scale.set(1.12, 0.82, 1.08);
      g.add(main);
      const nMat = this.mat(nuggetColor, nuggetEmissive);
      g.add(this.octa(0.18, nMat, -0.26, 0.56, 0.18));
      g.add(this.octa(0.16, nMat, 0.26, 0.48, -0.14));
      g.add(this.octa(0.14, nMat, 0.05, 0.68, 0.05));
    } else if (type === 'crystal_node') {
      const cry = this.textures.getVoxelMaterial('crystal');
      const main = this.octa(0.34, cry, 0, 0.62, 0);
      main.scale.set(0.75, 1.9, 0.75);
      const s1 = this.octa(0.24, this.mat(0x6366f1, 0x312e81), -0.28, 0.38, 0.14);
      s1.scale.set(0.75, 1.6, 0.75);
      s1.rotation.z = 0.35;
      const s2 = this.octa(0.24, this.mat(0x7dd3fc, 0x0284c7), 0.26, 0.42, -0.14);
      s2.scale.set(0.75, 1.65, 0.75);
      s2.rotation.z = -0.3;
      g.add(main, s1, s2);
    } else if (type === 'fiber_bush' || type === 'berry_bush') {
      g.add(this.dodec(0.42, oakLeaves, 0, 0.32, 0));
      g.add(this.dodec(0.28, this.mat(0x4cb550), 0.24, 0.26, 0.16));
      g.add(this.dodec(0.26, this.mat(0x286e2e), -0.22, 0.26, -0.14));
      if (type === 'berry_bush') {
        const berry = this.mat(0xef4444, 0x450a0a);
        for (const [bx, by, bz] of [[0.24, 0.48, 0.24], [-0.22, 0.46, 0.2], [0.06, 0.68, -0.12], [-0.14, 0.56, -0.22]]) {
          g.add(this.octa(0.08, berry, bx, by, bz, false));
        }
      }
    } else if (type === 'cactus') {
      const cMat = this.mat(0x2f8a3c);
      g.add(this.cyl(0.16, 0.19, 1.2, 6, cMat, 0, 0.6, 0));
      const armL = this.cyl(0.1, 0.11, 0.45, 6, cMat, -0.28, 0.76, 0);
      const jL = this.box(0.22, 0.16, 0.16, cMat, -0.18, 0.58, 0);
      const armR = this.cyl(0.1, 0.11, 0.48, 6, cMat, 0.28, 0.64, 0);
      const jR = this.box(0.22, 0.16, 0.16, cMat, 0.18, 0.46, 0);
      g.add(armL, jL, armR, jR, this.octa(0.12, this.mat(0xf43f5e, 0x4c0519), 0, 1.26, 0, false));
    } else if (type === 'wild_animal') {
      const fur = this.mat(0xb37644);
      const leg = this.mat(0x6b4223);
      const body = this.cyl(0.2, 0.22, 0.66, 7, fur, 0, 0.52, 0);
      body.rotation.z = Math.PI / 2;
      g.add(body);
      g.add(this.cyl(0.1, 0.14, 0.36, 6, this.mat(0xc78954), 0.34, 0.72, 0));
      g.add(this.dodec(0.16, this.mat(0xc78954), 0.44, 0.88, 0));
      g.add(this.cone(0.05, 0.28, 5, leg, 0.45, 1.1, 0.09, false));
      g.add(this.cone(0.05, 0.28, 5, leg, 0.45, 1.1, -0.09, false));
      for (const [lx, lz] of [[-0.22, -0.11], [-0.22, 0.11], [0.22, -0.11], [0.22, 0.11]]) {
        g.add(this.cyl(0.05, 0.04, 0.44, 5, leg, lx, 0.22, lz));
      }
    } else if (type === 'dungeon_chest') {
      g.add(this.box(0.78, 0.36, 0.56, this.textures.getVoxelMaterial('wood_plank'), 0, 0.18, 0));
      // Vaulted cylindrical chest lid!
      const lid = this.cyl(0.28, 0.28, 0.78, 8, this.textures.getVoxelMaterial('wood_bark'), 0, 0.36, 0);
      lid.rotation.z = Math.PI / 2;
      g.add(lid);
      g.add(this.box(0.16, 0.24, 0.62, this.mat(0xfde047, 0x78350f), 0, 0.34, 0, false));
    } else if (type === 'sakura_tree') {
      // Lush Pink & White Sakura Cherry Blossom Tree!
      g.add(this.cyl(0.14, 0.24, 1.08, 7, this.mat(0x523127), 0, 0.54, 0));
      g.add(this.dodec(0.68, this.mat(0xf472b6), 0, 1.42, 0));
      g.add(this.dodec(0.48, this.mat(0xf9a8d4), -0.36, 1.22, 0.22));
      g.add(this.dodec(0.45, this.mat(0xec4899), 0.36, 1.24, -0.2));
      g.add(this.dodec(0.42, this.mat(0xfdf2f8), 0.05, 1.88, 0.06));
      // Fallen blossom petals around the roots
      g.add(this.box(0.22, 0.04, 0.22, this.mat(0xf9a8d4), -0.35, 0.03, 0.28, false));
      g.add(this.box(0.18, 0.04, 0.18, this.mat(0xf472b6), 0.34, 0.03, -0.22, false));
    } else if (type === 'autumn_tree') {
      // Vibrant Autumn Maple Tree (crimson, burnt orange & golden amber)!
      g.add(this.cyl(0.14, 0.25, 1.05, 7, bark, 0, 0.52, 0));
      g.add(this.dodec(0.66, this.mat(0xea580c), 0, 1.40, 0));
      g.add(this.dodec(0.46, this.mat(0xf59e0b), -0.34, 1.20, 0.24));
      g.add(this.dodec(0.44, this.mat(0xc2410c), 0.34, 1.18, -0.22));
      g.add(this.dodec(0.42, this.mat(0xfbbf24), 0.06, 1.84, 0.04));
    } else if (type === 'apple_tree') {
      // Wild Orchard Apple Tree studded with bright red 3D apples!
      g.add(this.cyl(0.14, 0.24, 1.02, 7, bark, 0, 0.51, 0));
      g.add(this.dodec(0.68, oakLeaves, 0, 1.38, 0));
      g.add(this.dodec(0.45, this.mat(0x3a9440), -0.32, 1.18, 0.22));
      g.add(this.dodec(0.44, this.mat(0x286e2e), 0.32, 1.20, -0.18));
      const appleMat = this.mat(0xef4444, 0x450a0a);
      for (const [ax, ay, az] of [[0.42, 1.36, 0.34], [-0.42, 1.24, 0.28], [0.16, 1.62, -0.44], [-0.20, 1.56, -0.34], [0.08, 1.12, 0.48]]) {
        g.add(this.octa(0.11, appleMat, ax, ay, az, false));
      }
    } else if (type === 'willow_tree') {
      // Broad Weeping Willow with hanging emerald leaf curtains!
      g.add(this.cyl(0.18, 0.30, 1.06, 7, bark, 0, 0.53, 0));
      g.add(this.dodec(0.72, this.mat(0x4d9941), 0, 1.48, 0));
      const vineMat = this.mat(0x65a30d);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        g.add(this.box(0.16, 0.92, 0.16, vineMat, Math.cos(a) * 0.54, 0.96, Math.sin(a) * 0.54));
      }
    } else if (type === 'giant_mushroom') {
      // Giant Glowing Purple Mushroom (Mushroom Forest signature flora!)
      g.add(this.cyl(0.16, 0.26, 0.96, 7, this.mat(0xe2e8f0), 0, 0.48, 0));
      const cap = this.cone(0.78, 0.58, 8, this.mat(0x9333ea, 0x4c1d95), 0, 1.14, 0);
      g.add(cap);
      const spotMat = this.mat(0xe879f9, 0xa855f7);
      for (const [sx, sy, sz] of [[0.34, 1.14, 0.22], [-0.32, 1.12, 0.26], [0.06, 1.24, -0.34], [-0.26, 1.20, -0.22]]) {
        g.add(this.octa(0.10, spotMat, sx, sy, sz, false));
      }
      // Mini side mushroom
      g.add(this.cyl(0.06, 0.09, 0.36, 5, this.mat(0xe2e8f0), 0.38, 0.18, 0.24));
      g.add(this.cone(0.26, 0.22, 6, this.mat(0xc084fc, 0x6b21a8), 0.38, 0.42, 0.24));
    } else if (type === 'mossy_boulder') {
      // Multi-stone stacked mossy boulder cluster + warm copper ore glints!
      const b1 = this.dodec(0.48, stone, -0.08, 0.32, 0);
      b1.scale.set(1.18, 0.85, 1.05);
      const b2 = this.dodec(0.32, stone, 0.32, 0.22, 0.22);
      const moss = this.dodec(0.34, this.mat(0x3f8f3b), -0.06, 0.54, 0.04);
      moss.scale.set(1.15, 0.42, 1.05);
      const cop = this.mat(0xd97736, 0x451a03);
      g.add(b1, b2, moss, this.octa(0.11, cop, 0.22, 0.36, 0.34, false), this.octa(0.10, cop, -0.28, 0.42, -0.16, false));
    } else if (type === 'hollow_log') {
      // Fallen Mossy Hollow Log with bright red woodland toadstools!
      const log = this.cyl(0.22, 0.24, 1.15, 7, bark, 0, 0.20, 0);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = 0.35;
      const mossCap = this.box(0.62, 0.08, 0.24, this.mat(0x3f8f3b), 0, 0.40, 0, false);
      mossCap.rotation.y = 0.35;
      g.add(log, mossCap);
      g.add(this.cyl(0.05, 0.06, 0.22, 5, this.mat(0xf8fafc), -0.22, 0.48, 0.08, false));
      g.add(this.cone(0.16, 0.14, 6, this.mat(0xef4444), -0.22, 0.62, 0.08, false));
      g.add(this.cyl(0.04, 0.05, 0.16, 5, this.mat(0xf8fafc), 0.24, 0.44, -0.06, false));
      g.add(this.cone(0.12, 0.11, 6, this.mat(0xc084fc, 0x6b21a8), 0.24, 0.55, -0.06, false));
    } else if (type === 'mythril_vein') {
      // Shimmering Mythril & Amethyst Crystal Ore Outcrop!
      const base = this.dodec(0.52, this.mat(0x475569), 0, 0.34, 0);
      base.scale.set(1.15, 0.85, 1.08);
      g.add(base);
      const mythMat = this.mat(0x38bdf8, 0x0369a1);
      const ameMat = this.mat(0xc084fc, 0x6b21a8);
      g.add(this.octa(0.22, mythMat, -0.22, 0.62, 0.14));
      const sp = this.octa(0.24, ameMat, 0.18, 0.72, -0.10);
      sp.scale.set(0.75, 1.65, 0.75);
      g.add(sp, this.octa(0.16, mythMat, 0.02, 0.56, 0.28));
    } else if (type === 'obsidian_vein') {
      // Scorched Volcanic Obsidian Spire with Molten Blood Ruby Seams!
      const s1 = this.cone(0.46, 1.25, 6, this.mat(0x1b1626), 0, 0.62, 0);
      const s2 = this.cone(0.28, 0.82, 5, this.mat(0x282038), 0.28, 0.41, 0.18);
      s2.rotation.z = -0.22;
      const rubyMat = this.mat(0xf43f5e, 0x9f1239);
      g.add(s1, s2, this.octa(0.17, rubyMat, -0.18, 0.52, 0.24), this.octa(0.15, rubyMat, 0.20, 0.68, -0.16));
    } else if (type === 'herb_patch') {
      // Vibrant Magical Herbal Blossom Cluster!
      g.add(this.dodec(0.32, this.mat(0x22c55e), 0, 0.18, 0, false));
      const petals: Array<[number, number, number, number, number]> = [
        [-0.22, 0.38, 0.16, 0xf472b6, 0x9d174d],
        [0.20, 0.42, -0.14, 0x38bdf8, 0x0284c7],
        [0.02, 0.48, 0.06, 0xf97316, 0x9a3412],
        [-0.14, 0.34, -0.22, 0xfde047, 0x854d0e]
      ];
      for (const [px, py, pz, col, em] of petals) {
        g.add(this.cyl(0.03, 0.03, 0.28, 4, this.mat(0x16a34a), px, py - 0.14, pz, false));
        g.add(this.octa(0.11, this.mat(col, em), px, py, pz, false));
      }
    } else {
      g.add(this.dodec(0.45, stone, 0, 0.3, 0));
    }

    return g;
  }

  // === 10 64-BIT LOW-POLY BASE BUILDINGS & 6 CASTLE TOWERS ===
  createBuildingMesh(type: string): { root: THREE.Group; animPart?: THREE.Object3D; turretHead?: THREE.Object3D; mixer?: THREE.AnimationMixer } {
    const custom = this.assets.instantiateModel([`building_${type}`, type]);
    if (custom) {
      if (custom.mixer && custom.clips.size > 0) {
        const idleClip = custom.clips.get('idle') || custom.clips.values().next().value;
        if (idleClip) {
          custom.mixer.clipAction(idleClip).play();
          custom.mixer.update(Math.random() * idleClip.duration);
        }
      }
      return {
        root: custom.root,
        animPart: custom.animPart,
        turretHead: custom.turretHead,
        mixer: custom.mixer
      };
    }

    const root = new THREE.Group();
    const plank = this.textures.getVoxelMaterial('wood_plank');
    const stone = this.textures.getVoxelMaterial('stone_block');
    const bark = this.textures.getVoxelMaterial('wood_bark');
    const roof = this.textures.getVoxelMaterial('roof_red');

    if (type === 'wooden_wall') {
      // Tier 1 Frontier Timber Palisade with staggered sharpened logs & hemp rope lashings!
      const ropeMat = this.mat(0xd4a96a);
      const specs: Array<[number, number]> = [[-0.36, 0.94], [-0.12, 1.06], [0.12, 0.98], [0.36, 1.10]];
      for (const [lx, h] of specs) {
        root.add(this.cyl(0.11, 0.12, h, 6, bark, lx, h / 2, 0));
        root.add(this.cone(0.11, 0.22, 6, plank, lx, h + 0.11, 0));
      }
      root.add(this.box(0.98, 0.14, 0.28, plank, 0, 0.38, 0));
      root.add(this.box(0.98, 0.14, 0.28, plank, 0, 0.78, 0));
      root.add(this.box(0.10, 0.18, 0.32, ropeMat, -0.34, 0.78, 0, false));
      root.add(this.box(0.10, 0.18, 0.32, ropeMat, 0.34, 0.78, 0, false));
      return { root };
    }
    if (type === 'stone_wall') {
      // Tier 2 Medieval Sandstone Castle Rampart + battlement merlons + warm wall torch!
      const sandStone = this.mat(0xc4b59a);
      root.add(this.box(0.98, 1.16, 0.90, sandStone, 0, 0.58, 0));
      for (const [mx, mz] of [[-0.32, -0.28], [0.32, 0.28], [0.32, -0.28], [-0.32, 0.28]]) {
        root.add(this.box(0.30, 0.26, 0.28, sandStone, mx, 1.28, mz));
      }
      root.add(this.octa(0.10, this.mat(0xfbbf24, 0xf97316), 0.28, 0.94, 0.50, false));
      return { root };
    }
    if (type === 'gate') {
      const sandStone = this.mat(0xc4b59a);
      root.add(this.box(0.30, 0.24, 0.38, sandStone, -0.38, 0.12, 0));
      root.add(this.box(0.30, 0.24, 0.38, sandStone, 0.38, 0.12, 0));
      root.add(this.cyl(0.13, 0.16, 1.35, 6, bark, -0.38, 0.76, 0));
      root.add(this.cyl(0.13, 0.16, 1.35, 6, bark, 0.38, 0.76, 0));
      root.add(this.box(1.04, 0.22, 0.30, bark, 0, 1.42, 0));
      root.add(this.box(0.58, 0.88, 0.12, plank, 0, 0.46, 0));
      root.add(this.box(0.14, 0.18, 0.14, this.mat(0xfde047, 0xf59e0b), 0, 1.22, 0.22, false));
      return { root };
    }
    if (type === 'floor') {
      root.add(this.box(1.0, 0.12, 1.0, plank, 0, 0.04, 0, false));
      return { root };
    }
    if (type === 'roof') {
      // Pitched 4-sided pyramid shingle roof!
      const pir = this.cone(0.76, 0.56, 4, roof, 0, 1.98, 0);
      pir.rotation.y = Math.PI / 4;
      root.add(pir);
      return { root };
    }
    if (type === 'storage_chest') {
      root.add(this.box(0.76, 0.36, 0.56, plank, 0, 0.18, 0));
      const lid = this.cyl(0.28, 0.28, 0.76, 8, bark, 0, 0.36, 0);
      lid.rotation.z = Math.PI / 2;
      root.add(lid);
      root.add(this.box(0.16, 0.22, 0.62, this.mat(0xfde047), 0, 0.32, 0, false));
      return { root };
    }
    if (type === 'workbench') {
      root.add(this.box(0.88, 0.18, 0.76, plank, 0, 0.58, 0));
      for (const [lx, lz] of [[-0.32, -0.26], [0.32, -0.26], [-0.32, 0.26], [0.32, 0.26]]) {
        root.add(this.cyl(0.07, 0.08, 0.52, 6, bark, lx, 0.26, lz));
      }
      // Mini anvil & hammer on workbench
      root.add(this.box(0.28, 0.16, 0.16, this.mat(0x475569), -0.18, 0.75, 0.04, false));
      root.add(this.cyl(0.04, 0.04, 0.3, 5, this.mat(0xcbd5e1), 0.18, 0.72, -0.06, false));
      return { root };
    }
    if (type === 'campfire') {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        root.add(this.dodec(0.14, stone, Math.cos(a) * 0.36, 0.1, Math.sin(a) * 0.36));
      }
      const l1 = this.cyl(0.07, 0.07, 0.58, 6, bark, 0, 0.12, 0);
      l1.rotation.z = Math.PI / 2;
      const l2 = this.cyl(0.07, 0.07, 0.58, 6, bark, 0, 0.14, 0);
      l2.rotation.x = Math.PI / 2;
      root.add(l1, l2);
      const flame = new THREE.Group();
      flame.add(this.cone(0.24, 0.56, 6, this.mat(0xf97316, 0xea580c), 0, 0.42, 0, false));
      flame.add(this.cone(0.14, 0.38, 5, this.mat(0xfde047, 0xfacc15), 0, 0.48, 0, false));
      root.add(flame);
      return { root, animPart: flame };
    }
    if (type === 'torch') {
      root.add(this.cyl(0.06, 0.09, 0.94, 6, bark, 0, 0.47, 0));
      root.add(this.cyl(0.11, 0.08, 0.14, 6, this.mat(0x475569), 0, 0.96, 0));
      const flame = new THREE.Group();
      flame.add(this.cone(0.14, 0.34, 6, this.mat(0xf97316, 0xea580c), 0, 1.15, 0, false));
      flame.add(this.cone(0.08, 0.22, 5, this.mat(0xfef08a, 0xfacc15), 0, 1.18, 0, false));
      root.add(flame);
      return { root, animPart: flame };
    }
    if (type === 'farm_plot') {
      root.add(this.box(0.96, 0.14, 0.96, this.textures.getVoxelMaterial('farm_soil'), 0, 0.07, 0, false));
      const crops = new THREE.Group();
      for (const [cx, cz] of [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]]) {
        crops.add(this.cone(0.14, 0.32, 5, this.mat(0x4ade80), cx, 0.26, cz, false));
      }
      root.add(crops);
      return { root, animPart: crops };
    }

    // === 6 ICONIC HYBRID WILDERNESS -> MEDIEVAL ARCANE FANTASY TOWERS ===
    const sandStone = this.mat(0xc2b296);
    const towerMat =
      type === 'archer_tower' ? plank :
      type === 'cannon_tower' ? sandStone :
      type === 'magic_tower' ? this.mat(0x524378) :
      type === 'ice_tower' ? this.mat(0x4f8cb8) :
      type === 'fire_tower' ? this.mat(0x5e3636) :
      type === 'tesla_tower' ? this.mat(0x475569) : sandStone;

    // Warm medieval sandstone pedestal + tapered cylindrical shaft + battlement ring
    root.add(this.cyl(0.52, 0.58, 0.38, 8, type === 'fire_tower' ? this.mat(0x261a24) : sandStone, 0, 0.19, 0));
    root.add(this.cyl(0.36, 0.44, 1.18, 8, towerMat, 0, 0.95, 0));
    root.add(this.cyl(0.48, 0.42, 0.22, 8, type === 'magic_tower' ? this.mat(0xe2d8c5) : sandStone, 0, 1.62, 0));

    const turretHead = new THREE.Group();
    turretHead.position.set(0, 1.78, 0);
    root.add(turretHead);

    let animPart: THREE.Object3D | undefined;

    if (type === 'archer_tower') {
      // Tier 1 Wilderness Timber Watchtower: roof posts + emerald banner + rotating timber ballista!
      for (const [px, pz] of [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]]) {
        root.add(this.cyl(0.05, 0.05, 0.58, 5, bark, px, 2.0, pz));
      }
      root.add(this.cone(0.60, 0.54, 8, roof, 0, 2.54, 0));
      root.add(this.box(0.32, 0.44, 0.04, this.mat(0x16a34a), 0, 1.32, 0.48, false));
      turretHead.add(this.box(0.62, 0.1, 0.12, bark, 0, 0.12, 0));
      turretHead.add(this.cyl(0.05, 0.05, 0.72, 6, this.mat(0xe2e8f0), 0, 0.14, 0.14));
      turretHead.children[1].rotation.x = Math.PI / 2;
    } else if (type === 'cannon_tower') {
      // Tier 2 Medieval Fortress Cannon Bastion: oak-iron carriage + bronze-banded heavy siege cannon!
      turretHead.add(this.cyl(0.34, 0.38, 0.30, 8, plank, 0, 0.14, 0));
      const barrel = this.cyl(0.15, 0.20, 0.92, 8, this.mat(0x1e222b), 0, 0.28, 0.30);
      barrel.rotation.x = Math.PI / 2 - 0.16;
      const ring = this.mesh(new THREE.TorusGeometry(0.18, 0.045, 6, 10), this.mat(0xd97706), 0, 0.26, 0.22, false);
      const muzzle = this.mesh(new THREE.TorusGeometry(0.16, 0.045, 6, 10), this.mat(0xf59e0b), 0, 0.34, 0.64, false);
      turretHead.add(barrel, ring, muzzle);
    } else if (type === 'magic_tower') {
      // Tier 3 Ivory & Amethyst Arcane Spire: gilded halo + levitating spinning amethyst prism!
      const halo = this.mesh(new THREE.TorusGeometry(0.40, 0.045, 6, 12), this.mat(0xfbbf24, 0x92400e), 0, 0.45, 0, false);
      halo.rotation.x = Math.PI / 2;
      const crystal = this.octa(0.34, this.mat(0xa855f7, 0x6b21a8), 0, 0.56, 0, false);
      crystal.scale.set(0.85, 1.48, 0.85);
      turretHead.add(halo, crystal);
      animPart = crystal;
    } else if (type === 'ice_tower') {
      // Tier 3 Glacial Frost Obelisk: crown of frost spikes + levitating glacial diamond!
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const sp = this.cone(0.1, 0.38, 5, this.mat(0x7dd3fc, 0x0284c7), Math.cos(a) * 0.38, 0.16, Math.sin(a) * 0.38, false);
        turretHead.add(sp);
      }
      const crystal = this.octa(0.36, this.mat(0x38bdf8, 0x0369a1), 0, 0.60, 0, false);
      crystal.scale.set(0.8, 1.52, 0.8);
      turretHead.add(crystal);
      animPart = crystal;
    } else if (type === 'fire_tower') {
      // Tier 2 Forged-Iron Flame Brazier Tower: iron-spiked cauldron + roaring blaze!
      turretHead.add(this.cyl(0.48, 0.28, 0.28, 8, this.mat(0x261515), 0, 0.14, 0));
      const blaze = new THREE.Group();
      blaze.add(this.cone(0.38, 0.72, 7, this.mat(0xef4444, 0xdc2626), 0, 0.52, 0, false));
      blaze.add(this.cone(0.24, 0.50, 6, this.mat(0xfde047, 0xf97316), 0, 0.58, 0, false));
      turretHead.add(blaze);
      animPart = blaze;
    } else if (type === 'tesla_tower') {
      // Tier 3 Arcane-Copper Aether Spire: medieval stone-iron mast + 3 copper coils + aether orb!
      turretHead.add(this.cyl(0.09, 0.13, 0.82, 8, this.mat(0x94a3b8), 0, 0.40, 0));
      for (const [ry, rad] of [[0.2, 0.36], [0.44, 0.29], [0.66, 0.22]]) {
        const coil = this.mesh(new THREE.TorusGeometry(rad, 0.048, 6, 12), this.mat(0xd97706, 0x78350f), 0, ry, 0, false);
        coil.rotation.x = Math.PI / 2;
        turretHead.add(coil);
      }
      const orb = this.mesh(new THREE.IcosahedronGeometry(0.26, 0), this.mat(0x22d3ee, 0x0ea5e9), 0, 0.94, 0, false);
      turretHead.add(orb);
      animPart = orb;
    }

    return { root, animPart, turretHead };
  }

  /**
   * Combined crisp pixel-art Billboard Sprite showing Name + straight horizontal HP Bar.
   * Always faces the camera squarely (never tilts or distorts in 3D!).
   */
  createUnitPlate(text: string, textColor = '#fde047', barColor = '#4ade80', hpRatio = 1, isBoss = false): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(isBoss ? 3.8 : 2.5, isBoss ? 0.95 : 0.64, 1);
    sprite.renderOrder = 999;
    this.updateUnitPlate(sprite, text, textColor, barColor, hpRatio);
    return sprite;
  }

  updateUnitPlate(sprite: THREE.Sprite, text: string, textColor = '#fde047', barColor = '#4ade80', hpRatio = 1): void {
    const mat = sprite.material as THREE.SpriteMaterial;
    const tex = mat.map as THREE.CanvasTexture | null;
    const canvas = tex?.image as HTMLCanvasElement | undefined;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const hasBar = hpRatio >= 0;
    const fontSize = text.length > 22 ? 15 : text.length > 16 ? 17 : 20;
    const textY = hasBar ? 20 : 32;

    if (!hasBar) {
      // Crisp floating landmark plaque pill for Waystones & Wave Portals
      ctx.font = `bold ${fontSize}px "Courier New", monospace`;
      const tw = Math.min(238, Math.ceil(ctx.measureText(text).width) + 20);
      const px = Math.round((256 - tw) / 2);
      ctx.fillStyle = 'rgba(9, 14, 26, 0.80)';
      ctx.fillRect(px, 16, tw, 30);
      ctx.strokeStyle = barColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, 17, tw - 2, 28);
    }

    // Crisp name label (auto-scaled so long titles never clip!)
    ctx.font = `bold ${fontSize}px "Courier New", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#090c14';
    ctx.strokeText(text, 128, textY, 244);
    ctx.fillStyle = textColor;
    ctx.fillText(text, 128, textY, 244);

    if (hasBar) {
      // Crisp horizontal HP bar directly beneath name
      const barW = 144;
      const barH = 12;
      const bx = (256 - barW) / 2;
      const by = 40;
      ctx.fillStyle = '#090c14';
      ctx.fillRect(bx - 2, by - 2, barW + 4, barH + 4);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bx, by, barW, barH);
      const ratio = Math.max(0, Math.min(1, hpRatio));
      ctx.fillStyle = ratio < 0.28 ? '#ef4444' : barColor;
      ctx.fillRect(bx, by, Math.round(barW * ratio), barH);
      ctx.fillStyle = 'rgba(255,255,255,0.26)';
      ctx.fillRect(bx, by, Math.round(barW * ratio), 3);
    }

    tex!.needsUpdate = true;
  }

  /**
   * Compact crisp horizontal billboard HP Bar for damaged buildings & resource nodes.
   */
  createHpBarSprite(barColor = '#4ade80', ratio = 1): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 20;
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.15, 0.18, 1);
    sprite.renderOrder = 998;
    this.updateHpBarSprite(sprite, barColor, ratio);
    return sprite;
  }

  updateHpBarSprite(sprite: THREE.Sprite, barColor = '#4ade80', ratio = 1): void {
    const mat = sprite.material as THREE.SpriteMaterial;
    const tex = mat.map as THREE.CanvasTexture | null;
    const canvas = tex?.image as HTMLCanvasElement | undefined;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 20);
    ctx.fillStyle = '#090c14';
    ctx.fillRect(4, 2, 120, 16);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(6, 4, 116, 12);
    const r = Math.max(0, Math.min(1, ratio));
    ctx.fillStyle = r < 0.28 ? '#ef4444' : barColor;
    ctx.fillRect(6, 4, Math.round(116 * r), 12);
    tex!.needsUpdate = true;
  }
}
