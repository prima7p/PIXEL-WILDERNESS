import * as THREE from 'three';

/**
 * 128-Bit HD Pixel Art & PBR Texture Factory.
 * Generates detailed 128x128 pixel-art CanvasTextures with THREE.NearestFilter
 * + 128x128 relief BumpMaps + calibrated roughness/metalness + 128x128 UI item icons.
 */
export class TextureFactory {
  private readonly materialCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly customTextures = new Map<string, THREE.Texture>();
  private readonly customBumpMaps = new Map<string, THREE.Texture>();
  private readonly animatedWaterKeys = new Set(['tile_2', 'tile_4', 'tile_8']);
  private waterClock = 0;
  private pixelGrainTex: THREE.CanvasTexture | null = null;
  private pixelGrainBump: THREE.CanvasTexture | null = null;
  public readonly itemIcons: Record<string, string> = {};

  constructor() {
    this._generateItemIcons128();
  }

  /**
   * Shared 128×128 neutral white-centered pixel-art micro-grain & subtle beveled-edge texture.
   * Multiplies cleanly with any `material.color` so every 3D voxel & .glb mesh gains handcrafted
   * 128-Bit pixel texture instead of flat untextured plastic!
   */
  getPixelGrainTexture(): THREE.CanvasTexture {
    if (this.pixelGrainTex) return this.pixelGrainTex;
    const { canvas, ctx } = this._createCanvas(128, 128);
    ctx.fillStyle = '#f2f4f8';
    ctx.fillRect(0, 0, 128, 128);
    // Crisp 128-Bit subtle edge bevel framing each voxel face
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 128, 4);
    ctx.fillRect(0, 0, 4, 128);
    ctx.fillStyle = '#d4dce8';
    ctx.fillRect(0, 124, 128, 4);
    ctx.fillRect(124, 0, 4, 128);
    // Deterministic 4×4 painterly pixel micro-dither grain
    for (let y = 4; y < 124; y += 4) {
      for (let x = 4; x < 124; x += 4) {
        const h = (Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263)) >>> 0;
        const v = h % 10;
        if (v < 2) ctx.fillStyle = '#e2e8f0';
        else if (v < 4) ctx.fillStyle = '#fcfdff';
        else if (v === 5) ctx.fillStyle = '#eaeef5';
        else continue;
        ctx.fillRect(x, y, 4, 4);
      }
    }
    const tex = this._makeTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    this.pixelGrainTex = tex;
    return tex;
  }

  getPixelGrainBump(): THREE.CanvasTexture {
    if (this.pixelGrainBump) return this.pixelGrainBump;
    const { canvas, ctx } = this._createCanvas(128, 128);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#a4a4a4';
    ctx.fillRect(0, 0, 128, 4);
    ctx.fillRect(0, 0, 4, 128);
    ctx.fillStyle = '#5c5c5c';
    ctx.fillRect(0, 124, 128, 4);
    ctx.fillRect(124, 0, 4, 128);
    for (let y = 4; y < 124; y += 4) {
      for (let x = 4; x < 124; x += 4) {
        const h = (Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263)) >>> 0;
        const lum = 112 + (h % 32);
        ctx.fillStyle = `rgb(${lum},${lum},${lum})`;
        ctx.fillRect(x, y, 4, 4);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    this.pixelGrainBump = tex;
    return tex;
  }

  private _pbrProfileFor(key: string): { bumpKey: string; bumpScale: number; roughness: number; metalness: number } {
    if (key === 'tile_2' || key === 'tile_4') return { bumpKey: 'bump_water_128', bumpScale: 0.045, roughness: 0.16, metalness: 0.14 };
    if (key === 'tile_6') return { bumpKey: 'bump_water_128', bumpScale: 0.032, roughness: 0.18, metalness: 0.12 };
    if (key === 'tile_8') return { bumpKey: 'bump_water_128', bumpScale: 0.04, roughness: 0.24, metalness: 0.08 };
    if (key === 'tile_12' || key === 'stone_block') return { bumpKey: 'bump_cobble_128', bumpScale: 0.065, roughness: 0.80, metalness: 0.04 };
    if (key === 'tile_9' || key === 'tile_10' || key === 'tile_11') return { bumpKey: 'bump_dungeon_128', bumpScale: 0.075, roughness: 0.76, metalness: 0.08 };
    if (key === 'wood_bark' || key === 'wood_plank' || key === 'roof_red') return { bumpKey: 'bump_wood_128', bumpScale: 0.055, roughness: 0.86, metalness: 0.02 };
    return { bumpKey: 'bump_ground_128', bumpScale: 0.028, roughness: 0.92, metalness: 0.0 };
  }

  /**
   * Registers a user-provided crisp pixel-art texture (from `/assets/textures/`).
   * If a material with `key` is already cached and in use in the scene, updates it live!
   */
  applyCustomTexture(key: string, texture: THREE.Texture): void {
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    if (this.animatedWaterKeys.has(key)) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
    }
    texture.needsUpdate = true;

    this.customTextures.set(key, texture);
    const existing = this.materialCache.get(key);
    if (existing) {
      existing.map = texture;
      existing.needsUpdate = true;
    }
  }

  /**
   * Registers a 128-bit grayscale relief/bump map (`bump_*.png`) and binds it live
   * to all matching cached MeshStandardMaterials for tactile 3D surface lighting!
   */
  applyCustomBumpMap(bumpKey: string, texture: THREE.Texture): void {
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.needsUpdate = true;
    this.customBumpMaps.set(bumpKey, texture);

    for (const [matKey, mat] of this.materialCache.entries()) {
      const prof = this._pbrProfileFor(matKey);
      if (prof.bumpKey === bumpKey) {
        mat.bumpMap = this.animatedWaterKeys.has(matKey) ? texture.clone() : texture;
        if (mat.bumpMap) mat.bumpMap.needsUpdate = true;
        mat.bumpScale = prof.bumpScale;
        mat.needsUpdate = true;
      }
    }
  }

  /**
   * Gently scrolls liquid Albedo + counter-phase BumpMap UV offsets every frame
   * so rivers, lakes, oases, and poison pools shimmer with live 128-bit specular caustics!
   */
  updateAnimatedTextures(dtSec: number): void {
    this.waterClock += dtSec;
    for (const key of this.animatedWaterKeys) {
      const mat = this.materialCache.get(key);
      const map = mat?.map;
      if (!map) continue;
      if (map.wrapS !== THREE.RepeatWrapping) {
        map.wrapS = THREE.RepeatWrapping;
        map.wrapT = THREE.RepeatWrapping;
        map.needsUpdate = true;
      }
      const speed = key === 'tile_8' ? 0.045 : 0.082;
      map.offset.x = (this.waterClock * speed) % 1;
      map.offset.y = Math.sin(this.waterClock * 0.9) * 0.035;
      if (mat.bumpMap) {
        mat.bumpMap.offset.x = (-this.waterClock * speed * 0.65 + 10) % 1;
        mat.bumpMap.offset.y = Math.cos(this.waterClock * 1.15) * 0.05;
      }
    }
  }

  /**
   * Overrides a procedural 32x32 UI icon with a custom image URL from `/assets/icons/`.
   */
  applyCustomIcon(itemId: string, url: string): void {
    this.itemIcons[itemId] = url;
  }

  private _createCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    return { canvas, ctx };
  }

  private _makeTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Returns a cached 128-bit PBR pixel-art MeshStandardMaterial with NearestFilter,
   * relief bumpMap, and calibrated roughness/metalness so water glints and stones show depth.
   */
  getVoxelMaterial(key: string): THREE.MeshStandardMaterial {
    const existing = this.materialCache.get(key);
    if (existing) return existing;

    const S = 64;
    const { canvas, ctx } = this._createCanvas(128, 128);
    ctx.scale(2, 2);
    const px = (x: number, y: number, w: number, h: number, c: string) => {
      ctx.fillStyle = c;
      ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
    };

    const specs: Record<
      string,
      { base: string; dark: string; deeper: string; hi: string; hi2: string; pattern: string; transparent?: boolean; opacity?: number; emissive?: number }
    > = {
      tile_0: { base: '#459444', dark: '#357836', deeper: '#265c29', hi: '#5eb557', hi2: '#89db7b', pattern: 'grass' },
      tile_1: { base: '#306632', dark: '#224d25', deeper: '#17361b', hi: '#438042', hi2: '#785a40', pattern: 'forest' },
      tile_2: { base: '#2167a6', dark: '#174e80', deeper: '#103961', hi: '#4092d6', hi2: '#9ae0ff', pattern: 'water', transparent: true, opacity: 0.88 },
      tile_3: { base: '#e0ba67', dark: '#c79e4a', deeper: '#a67d33', hi: '#f2d68d', hi2: '#fcf0c7', pattern: 'sand' },
      tile_4: { base: '#2699ad', dark: '#1a788a', deeper: '#125a69', hi: '#52cadb', hi2: '#b3f7fc', pattern: 'water', transparent: true, opacity: 0.88 },
      tile_5: { base: '#dcebf7', dark: '#bad3e8', deeper: '#9ab8d4', hi: '#f0f7fc', hi2: '#ffffff', pattern: 'snow' },
      tile_6: { base: '#80c4eb', dark: '#5aa6d4', deeper: '#3d86b5', hi: '#b8e5fc', hi2: '#f0fbff', pattern: 'ice' },
      tile_7: { base: '#3e4f36', dark: '#2d3b27', deeper: '#1f291b', hi: '#556b49', hi2: '#7a9468', pattern: 'swamp' },
      tile_8: { base: '#4d7a1e', dark: '#365913', deeper: '#243d0b', hi: '#78ba27', hi2: '#cbff5c', pattern: 'poison', emissive: 0x26400a },
      tile_9: { base: '#453b54', dark: '#2f273b', deeper: '#1f1929', hi: '#5e5273', hi2: '#9a7fd1', pattern: 'brick' },
      tile_10: { base: '#2c2538', dark: '#1b1624', deeper: '#100c17', hi: '#463b59', hi2: '#6d5e8a', pattern: 'wall' },
      tile_11: { base: '#493a54', dark: '#2c2236', deeper: '#1b1421', hi: '#aca4ba', hi2: '#f2eef7', pattern: 'trap' },
      tile_12: { base: '#9e9788', dark: '#787164', deeper: '#595348', hi: '#bfb8a8', hi2: '#e0dad0', pattern: 'cobble' },
      tile_13: { base: '#4b2d69', dark: '#341d4d', deeper: '#211033', hi: '#7c4da8', hi2: '#e879f9', pattern: 'swamp', emissive: 0x2b1047 },
      tile_14: { base: '#cce9fc', dark: '#9ecff2', deeper: '#6ea8d9', hi: '#eef8ff', hi2: '#f43f5e', pattern: 'ice', emissive: 0x0c345c },
      tile_15: { base: '#241b1e', dark: '#140f12', deeper: '#0a0709', hi: '#ea580c', hi2: '#fde047', pattern: 'ore', emissive: 0x6b1800 },
      tile_16: { base: '#3d9c5a', dark: '#297542', deeper: '#1b522d', hi: '#6ee794', hi2: '#f9a8d4', pattern: 'grass' },
      wood_bark: { base: '#6e4425', dark: '#4c2d17', deeper: '#331d0e', hi: '#945f38', hi2: '#b57b4e', pattern: 'bark' },
      wood_plank: { base: '#9e6b3b', dark: '#6e4724', deeper: '#472c14', hi: '#c78c54', hi2: '#e3ae78', pattern: 'plank' },
      leaves_oak: { base: '#2e8035', dark: '#1e5c24', deeper: '#133d18', hi: '#52b856', hi2: '#8ae084', pattern: 'leaves' },
      leaves_pine: { base: '#246352', dark: '#164236', deeper: '#0e2b23', hi: '#3a8c76', hi2: '#e6f5ff', pattern: 'leaves' },
      leaves_dead: { base: '#4a3d3c', dark: '#2e2525', deeper: '#1d1717', hi: '#695756', hi2: '#85706e', pattern: 'bark' },
      stone_block: { base: '#7d8694', dark: '#545b66', deeper: '#363b42', hi: '#abb5c4', hi2: '#d5dde8', pattern: 'brick' },
      iron_ore: { base: '#707885', dark: '#4a5059', deeper: '#30343b', hi: '#d4824a', hi2: '#ffd0a6', pattern: 'ore' },
      gold_ore: { base: '#707885', dark: '#4a5059', deeper: '#30343b', hi: '#f5be18', hi2: '#fef9c3', pattern: 'ore' },
      coal_ore: { base: '#5a606b', dark: '#18191f', deeper: '#0c0d12', hi: '#7d8491', hi2: '#424652', pattern: 'ore' },
      crystal: { base: '#3b82f6', dark: '#1e3a8a', deeper: '#172554', hi: '#7dd3fc', hi2: '#ffffff', pattern: 'ice', emissive: 0x1d4ed8 },
      roof_red: { base: '#a64433', dark: '#70291e', deeper: '#4a1810', hi: '#cf6451', hi2: '#eb8d7c', pattern: 'shingle' },
      farm_soil: { base: '#593b24', dark: '#382213', deeper: '#24140a', hi: '#785234', hi2: '#4ca649', pattern: 'plank' }
    };

    const s = specs[key] || specs.stone_block;
    px(0, 0, S, S, s.base);

    // Rich 64x64 micro-dithering & surface grain
    for (let i = 0; i < 84; i++) {
      const x = (i * 19 + 5) % (S - 2);
      const y = (i * 13 + 7) % (S - 2);
      const c = i % 4 === 0 ? s.dark : i % 4 === 1 ? s.hi : i % 4 === 2 ? s.deeper : s.base;
      px(x, y, 2, 2, c);
    }

    if (s.pattern === 'grass' || s.pattern === 'forest') {
      for (let i = 0; i < 28; i++) {
        const bx = (i * 17 + 3) % (S - 4);
        const by = (i * 23 + 6) % (S - 6);
        px(bx, by, 2, 5, s.deeper);
        px(bx + 2, by - 1, 2, 5, s.hi);
        px(bx + 1, by - 2, 2, 2, s.hi2);
      }
      if (key === 'tile_0') {
        // Tiny 64-bit buttercup & bluebell accents
        px(12, 18, 4, 4, '#facc15'); px(13, 19, 2, 2, '#ffffff');
        px(46, 44, 4, 4, '#60a5fa'); px(47, 45, 2, 2, '#fef9c3');
      } else if (key === 'tile_16') {
        // Enchanted Feygrove Sakura Petals & Starbloom accents
        px(10, 14, 5, 4, '#f472b6'); px(11, 15, 2, 2, '#fdf2f8');
        px(42, 22, 5, 4, '#f9a8d4'); px(43, 23, 2, 2, '#ffffff');
        px(24, 46, 4, 4, '#fde047'); px(48, 48, 4, 4, '#c084fc');
      } else {
        // Forest toadstool & fallen moss
        px(24, 34, 4, 5, '#ede0c8'); px(21, 30, 10, 4, '#dc2626'); px(24, 31, 2, 2, '#ffffff');
      }
    } else if (s.pattern === 'water' || s.pattern === 'poison') {
      for (let y = 6; y < S - 4; y += 11) {
        const ox = (y * 5) % 28;
        px(ox, y, 22, 3, s.hi);
        px(ox + 4, y, 10, 2, s.hi2);
        px((ox + 26) % (S - 18), y + 4, 18, 3, s.dark);
      }
    } else if (s.pattern === 'sand') {
      for (let y = 6; y < S - 4; y += 12) {
        px((y * 3) % 22, y, 32, 3, s.hi);
        px((y * 3) % 22 + 3, y + 3, 28, 2, s.dark);
      }
      px(44, 42, 6, 4, s.deeper); px(45, 42, 4, 2, s.hi2);
    } else if (s.pattern === 'snow') {
      for (let y = 8; y < S; y += 16) {
        px((y * 2) % 24, y, 28, 4, s.hi);
        px((y * 3 + 12) % 30, y + 6, 24, 3, s.dark);
      }
      px(14, 18, 3, 3, '#ffffff'); px(48, 40, 3, 3, '#ffffff');
    } else if (s.pattern === 'ice') {
      px(6, 8, 26, 4, s.hi2); px(12, 12, 22, 3, s.hi);
      px(26, 36, 28, 4, s.hi2); px(14, 50, 24, 2, s.deeper);
    } else if (s.pattern === 'swamp') {
      px(8, 12, 18, 10, s.dark); px(34, 38, 22, 12, s.deeper);
      px(36, 14, 12, 9, '#2e7535'); px(39, 16, 6, 4, '#59bd5c'); px(42, 16, 3, 2, '#f472b6');
    } else if (s.pattern === 'brick' || s.pattern === 'wall' || s.pattern === 'cobble') {
      const rows = 4;
      const rh = S / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rh;
        const offset = (r % 2) * 16;
        px(0, y, S, 2, s.deeper);
        for (let x = offset; x < S + 32; x += 32) {
          const bx = x % S;
          px(bx, y, 2, rh, s.deeper);
          px((bx + 2) % S, y + 2, 26, 3, s.hi);
          px((bx + 2) % S, y + 2, 12, 2, s.hi2);
          px((bx + 2) % S, y + rh - 3, 28, 2, s.dark);
        }
      }
      if (key === 'tile_9') {
        // Glowing purple dungeon rune
        px(24, 26, 16, 2, '#a855f7'); px(31, 20, 2, 14, '#e9d5ff');
      }
    } else if (s.pattern === 'trap') {
      px(4, 4, 56, 56, s.deeper);
      px(8, 8, 48, 48, s.base);
      for (const [sx, sy] of [[14, 14], [40, 14], [14, 40], [40, 40], [27, 27]]) {
        px(sx, sy, 10, 10, '#52525b');
        px(sx + 2, sy + 2, 6, 6, s.hi2);
        px(sx + 4, sy + 2, 2, 4, '#ef4444');
      }
    } else if (s.pattern === 'bark') {
      for (let x = 2; x < S; x += 6) {
        px(x, 0, 2, S, s.deeper);
        px(x + 2, (x * 5) % 44, 2, 18, s.hi);
        px(x + 3, (x * 3) % 48, 1, 10, s.hi2);
      }
    } else if (s.pattern === 'plank') {
      for (let y = 0; y < S; y += 16) {
        px(0, y, S, 2, s.deeper);
        px(0, y + 2, S, 3, s.hi);
        px(0, y + 13, S, 2, s.dark);
        px((y * 2 + 20) % (S - 4), y, 2, 16, s.deeper);
      }
    } else if (s.pattern === 'shingle') {
      for (let y = 0; y < S; y += 12) {
        px(0, y, S, 2, s.deeper);
        px(0, y + 2, S, 3, s.hi);
        for (let x = (y % 24 === 0 ? 0 : 8); x < S; x += 16) {
          px(x, y, 2, 12, s.dark);
        }
      }
    } else if (s.pattern === 'leaves') {
      for (let i = 0; i < 64; i++) {
        const lx = (i * 13) % (S - 6);
        const ly = (i * 19) % (S - 6);
        px(lx, ly, 6, 5, i % 3 === 0 ? s.dark : i % 3 === 1 ? s.hi : s.deeper);
        if (i % 5 === 0) px(lx + 1, ly + 1, 3, 2, s.hi2);
      }
    } else if (s.pattern === 'ore') {
      for (const [ox, oy] of [[10, 12], [38, 10], [22, 34], [44, 42], [10, 46]]) {
        px(ox, oy, 12, 10, s.deeper);
        px(ox + 2, oy + 2, 8, 6, s.hi);
        px(ox + 3, oy + 2, 4, 3, s.hi2);
      }
    }

    // Native 128×128 sub-texel micro-grain & directional highlight pass
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < 240; i++) {
      const gx = (i * 29 + 11) % 126;
      const gy = (i * 37 + 17) % 126;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(10,14,24,0.08)';
      ctx.fillRect(gx, gy, 2, 1);
    }

    const customTex = this.customTextures.get(key);
    const prof = this._pbrProfileFor(key);
    const baseBump = this.customBumpMaps.get(prof.bumpKey);
    const bumpTex = baseBump ? (this.animatedWaterKeys.has(key) ? baseBump.clone() : baseBump) : null;
    if (bumpTex) bumpTex.needsUpdate = true;

    const mat = new THREE.MeshStandardMaterial({
      map: customTex || this._makeTexture(canvas),
      bumpMap: bumpTex,
      bumpScale: prof.bumpScale,
      roughness: prof.roughness,
      metalness: prof.metalness,
      flatShading: true,
      transparent: Boolean(s.transparent),
      opacity: s.opacity ?? 1,
      emissive: s.emissive ? new THREE.Color(s.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: s.emissive ? 0.85 : 0
    });
    this.materialCache.set(key, mat);
    return mat;
  }

  private _generateItemIcons128(): void {
    const iconSpecs: Record<string, [string, string, string, string]> = {
      wood: ['#8a5832', '#5c3b21', '#d6a374', 'log'],
      stone: ['#8c94a1', '#4b525e', '#d5dde8', 'rock'],
      iron_ore: ['#7a828f', '#c97a44', '#ffd0a6', 'ore'],
      gold_ore: ['#7a828f', '#f5b800', '#fef9c3', 'ore'],
      crystal: ['#3b82f6', '#1e3a8a', '#bae6fd', 'crystal'],
      fiber: ['#22c55e', '#14532d', '#86efac', 'fiber'],
      coal: ['#27272a', '#111114', '#71717a', 'rock'],
      rare_material: ['#9333ea', '#581c87', '#fde047', 'crystal'],
      slime_gel: ['#22c55e', '#15803d', '#bbf7d0', 'slime_jar'],
      copper_ore: ['#c25e28', '#6b2f10', '#fed7aa', 'ore'],
      silver_ore: ['#cbd5e1', '#64748b', '#ffffff', 'ore'],
      mythril_ore: ['#38bdf8', '#1e3a8a', '#e0f2fe', 'ore'],
      obsidian_shard: ['#312e42', '#110f1a', '#a855f7', 'crystal'],
      amethyst: ['#a855f7', '#581c87', '#f3e8ff', 'gem'],
      ruby_gem: ['#ef4444', '#7f1d1d', '#fecaca', 'gem'],
      spirit_stone: ['#2dd4bf', '#115e59', '#fef08a', 'gem'],
      moonpetal: ['#f472b6', '#9d174d', '#fdf2f8', 'flower'],
      glowcap: ['#c084fc', '#581c87', '#a5f3fc', 'mushroom'],
      spiritroot: ['#b45309', '#451a03', '#86efac', 'root'],
      emberbloom: ['#f97316', '#9a3412', '#fef08a', 'flower'],
      berries: ['#dc2626', '#7f1d1d', '#fca5a5', 'orb'],
      cooked_meat: ['#b45309', '#78350f', '#fde047', 'meat'],
      raw_meat: ['#dc2626', '#7f1d1d', '#fecaca', 'meat'],
      water_flask: ['#0ea5e9', '#0369a1', '#e0f2fe', 'potion'],
      herb_bread: ['#d97706', '#78350f', '#fef3c7', 'bread'],
      ember_stew: ['#ea580c', '#451a03', '#fde047', 'stew'],
      starlight_tea: ['#38bdf8', '#1e3a8a', '#f0f9ff', 'teacup'],
      healing_potion: ['#ef4444', '#991b1b', '#fecaca', 'potion'],
      stamina_tonic: ['#22c55e', '#14532d', '#dcfce7', 'potion'],
      antidote_elixir: ['#84cc16', '#365314', '#ecfccb', 'potion'],
      rage_elixir: ['#f43f5e', '#881337', '#fde047', 'potion'],
      spirit_bell_relic: ['#facc15', '#854d0e', '#fef9c3', 'bell'],
      wooden_sword: ['#a66d3f', '#5c3b21', '#e3b282', 'sword'],
      stone_sword: ['#94a3b8', '#475569', '#f1f5f9', 'sword'],
      iron_sword: ['#cbd5e1', '#475569', '#ffffff', 'sword'],
      mythril_sword: ['#38bdf8', '#1d4ed8', '#f0f9ff', 'sword'],
      dragon_blade: ['#f97316', '#991b1b', '#fef08a', 'sword'],
      bow: ['#92400e', '#451a03', '#fde68a', 'bow'],
      pickaxe: ['#94a3b8', '#78350f', '#f8fafc', 'pick'],
      axe: ['#cbd5e1', '#78350f', '#ffffff', 'axe'],
      leather_armor: ['#a16207', '#713f12', '#facc15', 'armor'],
      iron_armor: ['#94a3b8', '#475569', '#f8fafc', 'armor'],
      obsidian_armor: ['#312e42', '#110e1c', '#f43f5e', 'armor'],
      wooden_wall: ['#8a5832', '#5c3b21', '#c78c56', 'wall'],
      stone_wall: ['#7d8591', '#4b515c', '#c7cfde', 'wall'],
      gate: ['#9e6b3b', '#54351c', '#fde047', 'gate'],
      floor: ['#9e7246', '#6e4c2b', '#cfa06e', 'floor'],
      roof: ['#a64433', '#5c261c', '#eb8d7c', 'roof'],
      storage_chest: ['#945b2b', '#4f2c11', '#fde047', 'chest'],
      workbench: ['#a86f3e', '#5c3a1f', '#e2e8f0', 'workbench'],
      campfire: ['#f97316', '#dc2626', '#fef08a', 'campfire'],
      torch: ['#f97316', '#78350f', '#fef08a', 'torch'],
      farm_plot: ['#543822', '#2e1d10', '#4ade80', 'farm'],
      archer_tower: ['#b07b48', '#5c3a1f', '#fde68a', 'tower_archer'],
      cannon_tower: ['#484f5c', '#1f242c', '#f97316', 'tower_cannon'],
      magic_tower: ['#7c3aed', '#3b166b', '#f3e8ff', 'tower_magic'],
      ice_tower: ['#0284c7', '#0c4a6e', '#e0f2fe', 'tower_ice'],
      fire_tower: ['#dc2626', '#7f1d1d', '#fde047', 'tower_fire'],
      tesla_tower: ['#38bdf8', '#1e293b', '#fef08a', 'tower_tesla'],
      boss_summon_orb: ['#9333ea', '#3b0764', '#f43f5e', 'boss_orb']
    };

    for (const [id, [c1, c2, c3, shape]] of Object.entries(iconSpecs)) {
      // Draw crisp handcrafted 32×32 design grid, auto-apply selective dark ink outline,
      // then upscale 4× to 128×128 with directional 128-Bit specular rim & shadow bevel!
      const grid: Array<string | null> = new Array(32 * 32).fill(null);
      const px = (x: number, y: number, w: number, h: number, c: string) => {
        for (let py = Math.floor(y); py < Math.floor(y + h); py++) {
          for (let px2 = Math.floor(x); px2 < Math.floor(x + w); px2++) {
            if (px2 >= 1 && px2 < 31 && py >= 1 && py < 31) grid[py * 32 + px2] = c;
          }
        }
      };

      if (shape === 'log') {
        px(3, 10, 26, 12, c2); px(4, 11, 24, 10, c1); px(5, 11, 18, 3, c3); px(22, 11, 5, 10, c3); px(24, 13, 2, 6, c2);
      } else if (shape === 'rock' || shape === 'ore') {
        px(6, 9, 20, 15, c2); px(8, 10, 16, 12, c1); px(9, 10, 10, 4, c3);
        if (shape === 'ore') { px(10, 15, 5, 4, c2); px(11, 15, 3, 2, c3); px(18, 16, 5, 4, c2); px(19, 16, 3, 2, c3); }
      } else if (shape === 'crystal') {
        px(12, 3, 8, 25, c2); px(7, 11, 18, 15, c2); px(13, 5, 6, 22, c1); px(9, 13, 14, 11, c1); px(14, 5, 3, 14, c3); px(10, 13, 3, 6, c3);
      } else if (shape === 'gem') {
        // Faceted JRPG teardrop/hexagonal gemstone (Deep Mountain Ore style!)
        px(11, 4, 10, 24, c2); px(7, 10, 18, 13, c2);
        px(12, 6, 8, 20, c1); px(9, 11, 14, 11, c1);
        px(11, 8, 5, 9, c3); px(12, 9, 2, 4, '#ffffff');
      } else if (shape === 'flower') {
        px(14, 16, 4, 12, '#15803d'); px(10, 20, 5, 3, '#22c55e'); px(17, 19, 5, 3, '#22c55e');
        px(8, 6, 16, 12, c2); px(10, 4, 12, 14, c1); px(7, 8, 18, 8, c1);
        px(11, 6, 6, 5, c3); px(14, 10, 4, 4, '#fde047');
      } else if (shape === 'mushroom') {
        px(12, 16, 8, 12, '#e2e8f0'); px(12, 16, 3, 12, '#ffffff'); px(17, 16, 3, 12, '#94a3b8');
        px(5, 7, 22, 11, c2); px(7, 5, 18, 11, c1); px(9, 8, 3, 3, c3); px(18, 7, 3, 3, c3); px(13, 11, 3, 2, '#ffffff');
      } else if (shape === 'root') {
        px(13, 5, 6, 6, '#22c55e'); px(10, 4, 4, 4, c3); px(18, 4, 4, 4, c3);
        px(11, 10, 10, 10, c2); px(12, 11, 8, 8, c1); px(13, 11, 3, 5, '#f59e0b');
        px(8, 19, 4, 8, c2); px(14, 20, 4, 8, c1); px(20, 18, 4, 8, c2);
      } else if (shape === 'bread') {
        px(5, 12, 22, 14, c2); px(7, 10, 18, 14, c1); px(9, 10, 14, 5, c3);
        px(11, 13, 3, 2, '#22c55e'); px(18, 14, 3, 2, '#22c55e'); px(14, 16, 4, 2, c2);
      } else if (shape === 'stew') {
        px(6, 14, 20, 13, '#334155'); px(8, 15, 16, 10, '#475569');
        px(7, 12, 18, 6, c2); px(9, 13, 14, 4, c1); px(11, 13, 4, 2, c3); px(17, 14, 3, 2, '#22c55e');
        px(11, 6, 2, 5, '#fef08a'); px(17, 5, 2, 6, '#fde047');
      } else if (shape === 'teacup') {
        px(6, 11, 17, 15, '#cbd5e1'); px(8, 12, 13, 12, '#f8fafc');
        px(23, 14, 4, 8, '#cbd5e1'); px(23, 16, 2, 4, '#0c1220');
        px(8, 12, 13, 5, c1); px(10, 13, 5, 2, c3); px(13, 6, 2, 4, '#bae6fd');
      } else if (shape === 'bell') {
        px(14, 4, 4, 4, c2); px(10, 7, 12, 14, c2); px(7, 18, 18, 6, c2);
        px(11, 8, 10, 12, c1); px(9, 19, 14, 4, c1); px(11, 9, 4, 9, c3);
        px(14, 24, 4, 4, '#fef08a');
      } else if (shape === 'fiber') {
        px(7, 20, 18, 5, c2); px(9, 21, 14, 2, '#facc15');
        px(9, 7, 4, 14, c1); px(10, 7, 2, 8, c3);
        px(14, 4, 4, 17, c1); px(15, 4, 2, 10, c3);
        px(19, 8, 4, 13, c1); px(20, 8, 2, 7, c3);
      } else if (shape === 'torch') {
        px(13, 14, 6, 14, c2); px(14, 14, 2, 13, '#b45309'); px(12, 13, 8, 2, '#475569');
        px(10, 6, 12, 8, c1); px(12, 4, 8, 8, c3); px(14, 6, 4, 4, '#ffffff');
      } else if (shape === 'campfire') {
        px(5, 22, 22, 5, '#5c3b21'); px(7, 20, 18, 4, '#8a5832'); px(5, 25, 22, 3, '#64748b');
        px(9, 11, 14, 10, c2); px(11, 8, 10, 12, c1); px(13, 6, 6, 10, c3); px(15, 11, 3, 5, '#ffffff');
      } else if (shape === 'slime_jar') {
        px(11, 4, 10, 4, '#b45309'); px(12, 5, 8, 2, '#fde68a');
        px(8, 8, 16, 19, '#1e293b'); px(9, 9, 14, 17, '#e2e8f0');
        px(10, 13, 12, 12, c2); px(10, 12, 12, 10, c1); px(11, 13, 4, 5, c3); px(17, 17, 2, 2, '#ffffff');
      } else if (shape === 'boss_orb') {
        px(7, 7, 18, 18, c2); px(9, 9, 14, 14, c1); px(11, 11, 10, 10, c3); px(12, 11, 4, 4, '#ffffff');
        px(6, 14, 20, 4, '#facc15'); px(14, 6, 4, 20, '#facc15'); px(12, 12, 8, 8, c1); px(13, 13, 3, 3, '#ffffff');
      } else if (shape === 'orb') {
        px(7, 7, 18, 18, c2); px(9, 9, 14, 14, c1); px(11, 10, 6, 6, c3); px(12, 11, 2, 2, '#ffffff');
      } else if (shape === 'meat') {
        px(5, 10, 18, 13, c2); px(7, 11, 14, 11, c1); px(9, 12, 8, 4, c3); px(21, 14, 7, 5, '#f8fafc'); px(26, 13, 2, 7, '#e2e8f0');
      } else if (shape === 'potion') {
        px(12, 4, 8, 4, '#b45309'); px(13, 5, 6, 2, '#fde68a'); px(13, 8, 6, 3, '#cbd5e1');
        px(7, 11, 18, 16, '#1e293b'); px(9, 12, 14, 14, c2); px(9, 14, 14, 11, c1); px(11, 15, 4, 5, c3); px(12, 16, 2, 2, '#ffffff');
      } else if (shape === 'sword') {
        px(4, 24, 5, 5, c2); px(5, 25, 3, 3, '#f59e0b');
        px(7, 19, 8, 4, '#f59e0b'); px(8, 20, 6, 2, '#fef08a');
        for (let i = 0; i < 14; i++) {
          px(11 + i, 19 - i, 5, 5, c2);
          px(12 + i, 19 - i, 3, 3, c1);
          px(12 + i, 19 - i, 2, 1, c3);
        }
      } else if (shape === 'bow') {
        px(9, 4, 4, 24, c2); px(10, 5, 2, 22, c1);
        px(13, 4, 6, 4, c1); px(13, 24, 6, 4, c1);
        px(19, 6, 2, 20, '#e2e8f0'); // bowstring
        px(8, 15, 18, 2, '#d6a374'); px(24, 13, 4, 6, '#e2e8f0'); px(6, 13, 4, 6, '#ef4444'); // arrow!
      } else if (shape === 'pick') {
        for (let i = 0; i < 15; i++) px(7 + i, 24 - i, 3, 3, c2);
        px(10, 5, 16, 5, c1); px(12, 5, 12, 2, c3);
        px(21, 9, 5, 9, c1); px(23, 10, 2, 7, c3);
        px(8, 6, 4, 4, c3);
      } else if (shape === 'axe') {
        for (let i = 0; i < 16; i++) px(7 + i, 24 - i, 3, 3, c2);
        px(14, 5, 12, 11, c1); px(16, 6, 9, 4, c3); px(23, 7, 3, 9, '#ffffff');
      } else if (shape === 'armor') {
        px(6, 6, 20, 21, c2); px(8, 7, 16, 19, c1);
        px(5, 7, 6, 7, c3); px(21, 7, 6, 7, c3); // shoulder pauldrons
        px(12, 6, 8, 4, '#0f172a'); // neckline
        px(10, 12, 12, 4, c3); px(14, 13, 4, 4, '#38bdf8'); // chestplate emblem
        px(8, 20, 16, 3, '#452714'); px(14, 20, 4, 3, '#facc15');
      } else if (shape === 'wall') {
        px(4, 6, 24, 21, c2);
        for (let row = 0; row < 3; row++) {
          const y = 7 + row * 7;
          px(5, y, 22, 5, c1); px(5, y, 22, 2, c3);
          px(row % 2 === 0 ? 15 : 10, y, 2, 6, c2);
          if (row % 2 === 1) px(21, y, 2, 6, c2);
        }
      } else if (shape === 'gate') {
        px(5, 5, 22, 22, c2); px(7, 7, 18, 18, c1);
        px(15, 7, 2, 18, '#1e293b'); // center seam
        px(7, 11, 18, 2, '#64748b'); px(7, 20, 18, 2, '#64748b'); // iron straps
        px(12, 15, 2, 3, c3); px(18, 15, 2, 3, c3); // gold handles
      } else if (shape === 'floor') {
        px(4, 8, 24, 16, c2); px(5, 9, 22, 14, c1);
        px(5, 9, 22, 3, c3); px(5, 16, 22, 2, c2); px(15, 9, 2, 14, c2);
      } else if (shape === 'roof') {
        for (let r = 0; r < 10; r++) {
          px(4 + r, 22 - r * 2, 24 - r * 2, 3, r % 2 === 0 ? c1 : c2);
          px(5 + r, 22 - r * 2, 22 - r * 2, 1, c3);
        }
      } else if (shape === 'chest') {
        px(4, 9, 24, 18, c2); px(6, 11, 20, 14, c1);
        px(5, 15, 22, 3, '#475569'); // iron trim
        px(13, 14, 6, 6, c3); px(15, 16, 2, 2, '#78350f'); // golden lock
        px(6, 11, 20, 2, '#d6a374');
      } else if (shape === 'workbench') {
        px(4, 9, 24, 6, c1); px(5, 9, 22, 2, c3);
        px(6, 15, 4, 12, c2); px(22, 15, 4, 12, c2); px(10, 19, 12, 3, c2);
        px(9, 10, 6, 3, '#94a3b8'); px(18, 10, 5, 3, '#facc15'); // tools on top
      } else if (shape === 'farm') {
        px(4, 13, 24, 14, c2); px(5, 14, 22, 12, c1);
        for (const cx of [8, 15, 22]) {
          px(cx, 7, 3, 9, '#22c55e'); px(cx - 1, 9, 5, 3, c3); px(cx, 12, 2, 2, '#ef4444');
        }
      } else if (shape.startsWith('tower_')) {
        // Distinct 128-Bit silhouette per all 6 Castle Tower archetypes!
        px(8, 13, 16, 15, '#475569'); px(10, 14, 12, 13, '#64748b'); px(10, 14, 5, 13, '#94a3b8');
        px(6, 10, 20, 5, c2); px(7, 11, 18, 3, c1);
        if (shape === 'tower_archer') {
          px(10, 4, 12, 6, '#92400e'); px(12, 5, 8, 4, c3); px(15, 2, 2, 6, '#e2e8f0');
        } else if (shape === 'tower_cannon') {
          px(10, 5, 14, 6, '#1e293b'); px(12, 6, 10, 3, '#475569'); px(22, 6, 4, 4, c3);
        } else if (shape === 'tower_magic') {
          px(12, 3, 8, 8, c1); px(14, 4, 4, 5, c3); px(15, 5, 2, 2, '#ffffff');
        } else if (shape === 'tower_ice') {
          px(13, 2, 6, 9, c1); px(14, 3, 3, 7, c3); px(10, 6, 3, 4, c3); px(19, 6, 3, 4, c3);
        } else if (shape === 'tower_fire') {
          px(9, 7, 14, 4, '#334155'); px(11, 3, 10, 6, c1); px(13, 2, 6, 5, c3); px(15, 4, 2, 3, '#ffffff');
        } else {
          px(14, 3, 4, 8, '#cbd5e1'); px(10, 5, 12, 2, c1); px(11, 2, 10, 3, c3);
        }
      } else {
        px(6, 6, 20, 20, c2); px(8, 8, 16, 16, c1); px(9, 8, 12, 4, c3);
      }

      // Selective crisp dark ink outline around every icon silhouette!
      const outlined = grid.slice();
      const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < 32 && y < 32 && grid[y * 32 + x] !== null;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          if (!filled(x, y) && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) {
            outlined[y * 32 + x] = '#0c1220';
          }
        }
      }

      const { canvas, ctx } = this._createCanvas(128, 128);
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const col = outlined[y * 32 + x];
          if (!col) continue;
          ctx.fillStyle = col;
          ctx.fillRect(x * 4, y * 4, 4, 4);
          if (col !== '#0c1220') {
            // 128-Bit warm top-left bevel & cool bottom-right shade inside each sculpted pixel
            if (!filled(x, y - 1) || !filled(x - 1, y)) {
              ctx.fillStyle = 'rgba(255,250,225,0.22)';
              ctx.fillRect(x * 4, y * 4, 4, 1);
              ctx.fillRect(x * 4, y * 4, 1, 4);
            } else if (!filled(x, y + 1) || !filled(x + 1, y)) {
              ctx.fillStyle = 'rgba(10,16,32,0.22)';
              ctx.fillRect(x * 4, y * 4 + 3, 4, 1);
              ctx.fillRect(x * 4 + 3, y * 4, 1, 4);
            }
          }
        }
      }
      this.itemIcons[id] = canvas.toDataURL();
    }
  }
}
