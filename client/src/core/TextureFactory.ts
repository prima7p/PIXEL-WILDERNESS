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
  // 1024×512 (8 cols × 4 rows = 32 cells of 128×128) Multi-Variant Terrain Texture Atlas!
  private readonly terrainAtlasIds = [0, 1, 3, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 16];
  private readonly terrainAtlasVariants: Array<{ tileId: number; variant: number; col: number; row: number }> = [
    // Rows 0–1 (primary base tiles for all 14 static terrain/wall tiles)
    { tileId: 0, variant: 0, col: 0, row: 0 },
    { tileId: 1, variant: 0, col: 1, row: 0 },
    { tileId: 3, variant: 0, col: 2, row: 0 },
    { tileId: 5, variant: 0, col: 3, row: 0 },
    { tileId: 6, variant: 0, col: 4, row: 0 },
    { tileId: 7, variant: 0, col: 5, row: 0 },
    { tileId: 9, variant: 0, col: 6, row: 0 },
    { tileId: 10, variant: 0, col: 7, row: 0 },
    { tileId: 11, variant: 0, col: 0, row: 1 },
    { tileId: 12, variant: 0, col: 1, row: 1 },
    { tileId: 13, variant: 0, col: 2, row: 1 },
    { tileId: 14, variant: 0, col: 3, row: 1 },
    { tileId: 15, variant: 0, col: 4, row: 1 },
    { tileId: 16, variant: 0, col: 5, row: 1 },
    // Rows 2–3 (14 Ground Scatter Micro-Variations eliminating flat copy-paste tiling!)
    { tileId: 0, variant: 1, col: 0, row: 2 },  // Meadow: wildflowers & daisies
    { tileId: 0, variant: 2, col: 1, row: 2 },  // Meadow: mossy stepping pebbles
    { tileId: 0, variant: 3, col: 2, row: 2 },  // Meadow: tall sunlit wind-swept grass
    { tileId: 1, variant: 1, col: 3, row: 2 },  // Forest: fallen autumn leaves & twigs
    { tileId: 1, variant: 2, col: 4, row: 2 },  // Forest: clover & tiny red toadstools
    { tileId: 3, variant: 1, col: 5, row: 2 },  // Desert: warm sandstone pebbles & cracks
    { tileId: 3, variant: 2, col: 6, row: 2 },  // Desert: half-buried ancient golden stones
    { tileId: 5, variant: 1, col: 7, row: 2 },  // Snow: frosted gravel & ice sparkles
    { tileId: 7, variant: 1, col: 0, row: 3 },  // Swamp: glowing lime spore ring & moss
    { tileId: 12, variant: 1, col: 1, row: 3 }, // Road: moss-overgrown cobbles
    { tileId: 12, variant: 2, col: 2, row: 3 }, // Road: weathered royal highway stones
    { tileId: 16, variant: 1, col: 3, row: 3 }, // Feygrove: dense sakura petal drift
    { tileId: 14, variant: 1, col: 4, row: 3 }, // Crystal: glowing crimson-azure shard clusters
    { tileId: 15, variant: 1, col: 5, row: 3 }  // Firelands: brighter magma fissure basalt
  ];
  private readonly terrainAtlasBuckets = new Map<number, Array<{ col: number; row: number; variant: number }>>();
  private terrainAtlasCanvas: HTMLCanvasElement | null = null;
  private terrainAtlasTex: THREE.CanvasTexture | null = null;
  private terrainAtlasMat: THREE.MeshStandardMaterial | null = null;
  private waterClock = 0;
  private pixelGrainTex: THREE.CanvasTexture | null = null;
  private pixelGrainBump: THREE.CanvasTexture | null = null;
  public readonly itemIcons: Record<string, string> = {};

  constructor() {
    for (const entry of this.terrainAtlasVariants) {
      let arr = this.terrainAtlasBuckets.get(entry.tileId);
      if (!arr) {
        arr = [];
        this.terrainAtlasBuckets.set(entry.tileId, arr);
      }
      arr.push({ col: entry.col, row: entry.row, variant: entry.variant });
    }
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

    // Also update ALL matching base + ground-scatter cells in the unified 1024×512 Terrain Atlas!
    if (key.startsWith('tile_') && this.terrainAtlasCanvas && this.terrainAtlasTex) {
      const tileId = Number(key.slice(5));
      const cells = this.terrainAtlasBuckets.get(tileId);
      const img = texture.image as CanvasImageSource | undefined;
      if (cells && img) {
        const ctx = this.terrainAtlasCanvas.getContext('2d')!;
        ctx.imageSmoothingEnabled = false;
        for (const cell of cells) {
          this._paintAtlasCell(ctx, img, tileId, cell.variant, cell.col * 128, cell.row * 128);
        }
        this.terrainAtlasTex.needsUpdate = true;
      }
    }
  }

  /**
   * Paints a 128×128 base terrain texture plus crisp 1×1 Ground Scatter micro-variation
   * accents onto the 1024×512 Terrain Texture Atlas so wide open worlds never look copy-pasted!
   */
  private _paintAtlasCell(
    ctx: CanvasRenderingContext2D,
    img: CanvasImageSource,
    tileId: number,
    variant: number,
    ox: number,
    oy: number
  ): void {
    ctx.clearRect(ox, oy, 128, 128);
    ctx.drawImage(img, ox, oy, 128, 128);
    if (variant === 0) return;

    const px = (x: number, y: number, w: number, h: number, col: string) => {
      ctx.fillStyle = col;
      ctx.fillRect(ox + x, oy + y, w, h);
    };

    if (tileId === 0 && variant === 1) {
      // Meadow v1: Wildflower & Daisy Glade
      for (const [fx, fy, c1, c2] of [
        [18, 22, '#fde047', '#ffffff'], [74, 28, '#f9a8d4', '#fdf2f8'],
        [44, 68, '#ffffff', '#fde047'], [98, 86, '#93c5fd', '#ffffff'],
        [24, 96, '#fde047', '#fef9c3'], [86, 52, '#ffffff', '#facc15']
      ] as Array<[number, number, string, string]>) {
        px(fx - 1, fy + 3, 5, 3, '#3b8236');
        px(fx, fy, 4, 4, c1); px(fx + 1, fy + 1, 2, 2, c2);
      }
    } else if (tileId === 0 && variant === 2) {
      // Meadow v2: Mossy Stepping Pebbles & Sunlit Clover
      for (const [rx, ry, rw, rh] of [[20, 26, 14, 10], [76, 44, 18, 12], [46, 86, 12, 8], [94, 92, 10, 8]]) {
        px(rx, ry + 2, rw, rh, '#546158');
        px(rx, ry, rw, rh - 2, '#9aa8a0');
        px(rx + 2, ry + 1, rw - 5, 3, '#d5e0d8');
        px(rx - 2, ry + rh - 3, 4, 3, '#4c9944');
      }
    } else if (tileId === 0 && variant === 3) {
      // Meadow v3: Sunlit Wind-Swept Tall Emerald Grass Clusters
      for (let i = 0; i < 18; i++) {
        const gx = (i * 23 + 11) % 114;
        const gy = (i * 31 + 9) % 112;
        px(gx, gy + 4, 3, 8, '#3f8a3a');
        px(gx + 3, gy + 2, 3, 10, '#78cf5d');
        px(gx + 5, gy, 2, 6, '#bef792');
      }
    } else if (tileId === 1 && variant === 1) {
      // Forest v1: Fallen Golden/Copper Leaves & Twigs
      for (const [lx, ly, c] of [[22, 24, '#d97706'], [68, 34, '#b45309'], [38, 76, '#f59e0b'], [92, 66, '#ea580c'], [56, 102, '#ca8a04'], [104, 24, '#d97706']] as Array<[number, number, string]>) {
        px(lx, ly + 2, 6, 3, '#254a28');
        px(lx, ly, 6, 4, c); px(lx + 1, ly, 3, 2, '#fde68a');
      }
    } else if (tileId === 1 && variant === 2) {
      // Forest v2: Clover Patch & Tiny Woodland Red Toadstools
      for (const [mx, my] of [[28, 38], [84, 78], [56, 22]]) {
        px(mx + 2, my + 5, 4, 5, '#ede4d3');
        px(mx, my, 8, 5, '#dc2626'); px(mx + 1, my + 1, 2, 2, '#ffffff'); px(mx + 5, my + 2, 2, 1, '#ffffff');
      }
    } else if (tileId === 3 && variant === 1) {
      // Desert v1: Sandstone Pebbles & Sun-Baked Cracks
      for (const [rx, ry, rw] of [[24, 30, 12], [82, 54, 16], [44, 92, 10]]) {
        px(rx, ry + 2, rw, 7, '#a37b36'); px(rx, ry, rw, 6, '#d9b266'); px(rx + 2, ry + 1, rw - 5, 2, '#fff0bf');
      }
      px(36, 48, 22, 1, '#9e7530'); px(54, 48, 1, 14, '#9e7530');
    } else if (tileId === 3 && variant === 2) {
      // Desert v2: Half-Buried Ruin Sandstone Tiles
      px(26, 28, 30, 22, '#c29c57'); px(28, 30, 26, 3, '#f7e4ad'); px(26, 48, 30, 2, '#997536');
      px(72, 68, 28, 24, '#bfa062'); px(74, 70, 24, 3, '#f7e4ad');
    } else if (tileId === 5 && variant === 1) {
      // Snow v1: Frosted Mountain Pebbles & Glacial Sparkles
      for (const [sx, sy] of [[26, 32], [80, 48], [48, 88]]) {
        px(sx, sy, 12, 8, '#94a8bd'); px(sx + 2, sy, 8, 3, '#ffffff');
      }
      for (const [kx, ky] of [[42, 22], [96, 86], [18, 92]]) {
        px(kx, ky, 5, 1, '#ffffff'); px(kx + 2, ky - 2, 1, 5, '#ffffff');
      }
    } else if (tileId === 7 && variant === 1) {
      // Swamp v1: Glowing Lime Spore Rings & Bog Moss
      for (const [sx, sy] of [[30, 34], [78, 72], [94, 28]]) {
        px(sx, sy, 10, 8, '#365314'); px(sx + 2, sy + 2, 6, 4, '#84cc16'); px(sx + 3, sy + 2, 2, 2, '#ecfccb');
      }
    } else if (tileId === 12 && variant === 1) {
      // Road v1: Mossy Overgrown Ancient Cobblestones
      for (const [mx, my, mw, mh] of [[12, 54, 16, 8], [58, 26, 14, 10], [84, 86, 18, 9], [36, 92, 14, 7]]) {
        px(mx, my, mw, mh, '#468a40'); px(mx + 2, my + 1, mw - 5, 3, '#7ad162'); px(mx + 4, my + 1, 4, 2, '#bbf79e');
      }
    } else if (tileId === 12 && variant === 2) {
      // Road v2: Sunlit Weathered Highway Cracks & Warm Sand Dust
      px(14, 18, 26, 4, '#e8dec8'); px(74, 42, 30, 4, '#e8dec8'); px(48, 72, 24, 3, '#dfd3b8');
      px(30, 32, 16, 1, '#6e604b'); px(82, 76, 18, 1, '#6e604b');
    } else if (tileId === 16 && variant === 1) {
      // Feygrove v1: Dense Pink Sakura Petal Drift!
      for (let i = 0; i < 20; i++) {
        const px2 = (i * 29 + 7) % 118;
        const py2 = (i * 19 + 11) % 118;
        px(px2, py2, 5, 3, i % 3 === 0 ? '#f9a8d4' : '#f472b6');
        px(px2 + 1, py2, 2, 1, '#fdf2f8');
      }
    } else if (tileId === 14 && variant === 1) {
      // Crystal v1: Twin Crimson & Glacial Crystal Flecks
      for (const [cx, cy] of [[24, 26], [78, 66], [42, 92]]) {
        px(cx, cy, 8, 8, '#0284c7'); px(cx + 2, cy + 1, 4, 5, '#bae6fd'); px(cx + 3, cy + 1, 2, 2, '#ffffff');
        px(cx + 10, cy + 4, 6, 6, '#e11d48'); px(cx + 11, cy + 5, 3, 2, '#fda4af');
      }
    } else if (tileId === 15 && variant === 1) {
      // Firelands v1: Bright Molten Basalt Magma Pool Flecks
      for (const [vx, vy] of [[28, 36], [76, 78], [84, 24]]) {
        px(vx, vy, 12, 6, '#dc2626'); px(vx + 2, vy + 1, 8, 4, '#f97316'); px(vx + 4, vy + 2, 4, 2, '#fef08a');
      }
    }
  }

  /**
   * Returns deterministic atlas grid coordinate (8×4 of 128×128 tiles) for a static terrain tile ID
   * using `tileHash` to organically mix Ground Scatter micro-variations with zero extra draw calls!
   */
  getTerrainAtlasCell(tileId: number, tileHash = 0): { col: number; row: number; uStep: number; vStep: number } | null {
    const bucket = this.terrainAtlasBuckets.get(tileId);
    if (!bucket || bucket.length === 0) return null;
    // Weight primary base tile ~55% and distribute remaining ~45% evenly across Ground Scatter variants!
    let idx = 0;
    if (bucket.length > 1) {
      const r = tileHash % 100;
      if (r >= 55) {
        idx = 1 + ((tileHash >>> 2) % (bucket.length - 1));
      }
    }
    const cell = bucket[idx];
    return { col: cell.col, row: cell.row, uStep: 1 / 8, vStep: 1 / 4 };
  }

  /**
   * Builds (once) and returns a single 1024×512 NearestFilter 128-Bit Multi-Variant Terrain Texture Atlas
   * packing all 14 static terrain/wall tiles + 14 Ground Scatter micro-variants into ONE draw call per chunk!
   */
  getTerrainAtlasMaterial(): THREE.MeshStandardMaterial {
    if (this.terrainAtlasMat) return this.terrainAtlasMat;

    const { canvas, ctx } = this._createCanvas(1024, 512);
    for (const tileId of this.terrainAtlasIds) {
      const cells = this.terrainAtlasBuckets.get(tileId);
      const mat = this.getVoxelMaterial(`tile_${tileId}`);
      const img = mat.map?.image as CanvasImageSource | undefined;
      if (cells && img) {
        for (const cell of cells) {
          this._paintAtlasCell(ctx, img, tileId, cell.variant, cell.col * 128, cell.row * 128);
        }
      }
    }

    this.terrainAtlasCanvas = canvas;
    this.terrainAtlasTex = this._makeTexture(canvas);
    const groundBump = this.customBumpMaps.get('bump_ground_128') || null;
    this.terrainAtlasMat = new THREE.MeshStandardMaterial({
      map: this.terrainAtlasTex,
      bumpMap: groundBump,
      bumpScale: 0.032,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
      vertexColors: true
    });
    return this.terrainAtlasMat;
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
    if (bumpKey === 'bump_ground_128' && this.terrainAtlasMat) {
      this.terrainAtlasMat.bumpMap = texture;
      this.terrainAtlasMat.needsUpdate = true;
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
      wood: ['#8f5a30', '#4f2f16', '#dca574', 'log'],
      stone: ['#8c95a3', '#474f5c', '#dde4ef', 'rock'],
      iron_ore: ['#7a8494', '#d97736', '#ffdfb8', 'ore'],
      gold_ore: ['#757e8c', '#f5b800', '#fef9c3', 'ore'],
      crystal: ['#3b82f6', '#1e3a8a', '#bae6fd', 'crystal'],
      fiber: ['#22c55e', '#14532d', '#86efac', 'fiber'],
      coal: ['#2b2d36', '#0e1015', '#71788a', 'coal'],
      rare_material: ['#9333ea', '#4c1d95', '#fde047', 'arcane_core'],
      slime_gel: ['#22c55e', '#15803d', '#bbf7d0', 'slime_jar'],
      copper_ore: ['#737a87', '#c25e28', '#fed7aa', 'ore'],
      silver_ore: ['#6b7585', '#cbd5e1', '#ffffff', 'ore'],
      mythril_ore: ['#4c5c75', '#38bdf8', '#e0f2fe', 'ore'],
      obsidian_shard: ['#312e48', '#120f1e', '#c084fc', 'crystal'],
      amethyst: ['#a855f7', '#581c87', '#f5d0fe', 'gem'],
      ruby_gem: ['#ef4444', '#7f1d1d', '#fecaca', 'gem'],
      spirit_stone: ['#14b8a6', '#115e59', '#fef08a', 'spirit_gem'],
      moonpetal: ['#f472b6', '#9d174d', '#fdf2f8', 'flower'],
      glowcap: ['#a855f7', '#581c87', '#67e8f9', 'mushroom'],
      spiritroot: ['#b45309', '#451a03', '#86efac', 'root'],
      emberbloom: ['#f97316', '#9a3412', '#fef08a', 'ember_flower'],
      berries: ['#dc2626', '#7f1d1d', '#fca5a5', 'berries'],
      cooked_meat: ['#b45309', '#6b2c0c', '#fde047', 'cooked_meat'],
      raw_meat: ['#dc2626', '#7f1d1d', '#fecaca', 'raw_meat'],
      water_flask: ['#0ea5e9', '#0369a1', '#e0f2fe', 'canteen'],
      herb_bread: ['#d97706', '#78350f', '#fef3c7', 'bread'],
      ember_stew: ['#ea580c', '#7c2d12', '#fde047', 'stew'],
      starlight_tea: ['#38bdf8', '#1e3a8a', '#f0f9ff', 'teacup'],
      healing_potion: ['#ef4444', '#991b1b', '#fecaca', 'potion_round'],
      stamina_tonic: ['#22c55e', '#14532d', '#bbf7d0', 'potion_vial'],
      antidote_elixir: ['#84cc16', '#365314', '#ecfccb', 'potion_hex'],
      rage_elixir: ['#f43f5e', '#881337', '#fde047', 'potion_rage'],
      spirit_bell_relic: ['#facc15', '#854d0e', '#fef9c3', 'bell'],
      wooden_sword: ['#a66d3f', '#5c3b21', '#e3b282', 'sword_wood'],
      stone_sword: ['#94a3b8', '#475569', '#f1f5f9', 'sword_stone'],
      iron_sword: ['#cbd5e1', '#475569', '#ffffff', 'sword_iron'],
      mythril_sword: ['#38bdf8', '#1d4ed8', '#e0f2fe', 'sword_mythril'],
      dragon_blade: ['#f97316', '#991b1b', '#fef08a', 'sword_dragon'],
      bow: ['#92400e', '#451a03', '#fde68a', 'bow'],
      pickaxe: ['#cbd5e1', '#78350f', '#ffffff', 'pick'],
      axe: ['#cbd5e1', '#78350f', '#ffffff', 'axe'],
      leather_armor: ['#a16207', '#613408', '#facc15', 'armor_leather'],
      iron_armor: ['#94a3b8', '#475569', '#f8fafc', 'armor_iron'],
      obsidian_armor: ['#2a243d', '#110d1c', '#f43f5e', 'armor_obsidian'],
      wooden_wall: ['#8a5832', '#52321a', '#d69c65', 'wall'],
      stone_wall: ['#7d8694', '#464d59', '#d2dae8', 'wall'],
      gate: ['#9e6b3b', '#52331a', '#fde047', 'gate'],
      floor: ['#9e7246', '#664526', '#d6a674', 'floor'],
      roof: ['#b34736', '#5c2218', '#f09586', 'roof'],
      storage_chest: ['#945b2b', '#4d2b11', '#fde047', 'chest'],
      workbench: ['#a86f3e', '#59361c', '#e2e8f0', 'workbench'],
      campfire: ['#f97316', '#dc2626', '#fef08a', 'campfire'],
      torch: ['#f97316', '#78350f', '#fef08a', 'torch'],
      farm_plot: ['#593a22', '#2e1d10', '#4ade80', 'farm'],
      archer_tower: ['#b07b48', '#5c3a1f', '#fde68a', 'tower_archer'],
      cannon_tower: ['#484f5c', '#1f242c', '#f97316', 'tower_cannon'],
      magic_tower: ['#8b5cf6', '#3b166b', '#f3e8ff', 'tower_magic'],
      ice_tower: ['#0284c7', '#0c4a6e', '#e0f2fe', 'tower_ice'],
      fire_tower: ['#dc2626', '#7f1d1d', '#fde047', 'tower_fire'],
      tesla_tower: ['#38bdf8', '#1e293b', '#fef08a', 'tower_tesla'],
      boss_summon_orb: ['#9333ea', '#3b0764', '#f43f5e', 'boss_orb']
    };

    for (const [id, [c1, c2, c3, shape]] of Object.entries(iconSpecs)) {
      // Mastercraft 32×32 JRPG Pixel Art Grid -> Selective Dark Ink Outline + Soft Ground Shadow + 4× 128-Bit Upscale!
      const grid: Array<string | null> = new Array(32 * 32).fill(null);
      const px = (x: number, y: number, w: number, h: number, c: string) => {
        for (let py = Math.floor(y); py < Math.floor(y + h); py++) {
          for (let px2 = Math.floor(x); px2 < Math.floor(x + w); px2++) {
            if (px2 >= 1 && px2 < 31 && py >= 1 && py < 31) grid[py * 32 + px2] = c;
          }
        }
      };
      const glint = (x: number, y: number, c = '#ffffff') => {
        px(x, y, 1, 1, c); px(x - 1, y, 1, 1, c); px(x + 1, y, 1, 1, c); px(x, y - 1, 1, 1, c); px(x, y + 1, 1, 1, c);
      };

      if (shape === 'log') {
        // Twin stacked timber logs with bark ridges & wood-ring cut ends!
        px(4, 15, 22, 10, c2); px(5, 16, 17, 8, c1); px(6, 16, 14, 2, c3); px(7, 20, 12, 1, c2);
        px(21, 16, 5, 8, c3); px(22, 17, 3, 6, c1); px(23, 19, 1, 2, c2);
        px(7, 8, 20, 9, c2); px(8, 9, 15, 7, c1); px(9, 9, 12, 2, c3); px(10, 13, 10, 1, c2);
        px(22, 9, 5, 7, c3); px(23, 10, 3, 5, c1); px(24, 12, 1, 1, c2);
        px(11, 8, 3, 2, '#4ade80'); // moss patch
      } else if (shape === 'rock' || shape === 'coal') {
        // Multi-faceted sculpted mountain boulder
        px(6, 12, 20, 13, c2); px(9, 8, 14, 17, c2); px(4, 16, 24, 8, c2);
        px(8, 10, 15, 13, c1); px(6, 15, 19, 8, c1);
        px(10, 9, 10, 5, c3); px(8, 12, 6, 4, c3);
        px(16, 17, 7, 5, c2); px(12, 20, 9, 3, c2);
        if (shape === 'coal') {
          px(10, 11, 3, 2, '#94a3b8'); px(18, 14, 2, 2, '#cbd5e1'); px(12, 17, 2, 1, '#e2e8f0');
        } else {
          px(11, 10, 3, 2, '#ffffff');
        }
      } else if (shape === 'ore') {
        // Deep Mountain Ore cluster: dark rock base inlaid with sparkling metallic veins!
        px(6, 12, 20, 13, '#333b48'); px(9, 8, 14, 17, '#333b48'); px(5, 16, 22, 8, '#262d38');
        px(8, 10, 16, 13, c1); px(7, 15, 18, 8, '#535c6b'); px(10, 9, 10, 4, '#9aa5b8');
        // Gleaming metallic ore chunks protruding cleanly
        px(9, 12, 6, 5, c2); px(10, 12, 4, 3, c3); px(10, 12, 2, 1, '#ffffff');
        px(17, 10, 6, 5, c2); px(18, 10, 4, 3, c3); px(19, 10, 1, 1, '#ffffff');
        px(14, 17, 7, 5, c2); px(15, 17, 5, 3, c3); px(16, 17, 2, 1, '#ffffff');
        px(7, 18, 4, 4, c2); px(8, 18, 2, 2, c3);
      } else if (shape === 'crystal') {
        // 3-Spire Luminous Crystal Cluster
        px(13, 3, 6, 24, c2); px(14, 5, 4, 21, c1); px(14, 5, 2, 15, c3); px(14, 6, 1, 6, '#ffffff');
        px(7, 11, 5, 15, c2); px(8, 12, 3, 13, c1); px(8, 12, 2, 8, c3);
        px(20, 10, 5, 16, c2); px(21, 11, 3, 14, c1); px(21, 11, 2, 9, c3);
        px(9, 23, 14, 4, c2); px(11, 23, 10, 2, c1);
        glint(15, 5);
      } else if (shape === 'gem') {
        // Faceted JRPG Teardrop Gemstone with table facet & specular cross
        px(14, 3, 4, 3, c2); px(11, 6, 10, 5, c2); px(8, 11, 16, 9, c2); px(10, 20, 12, 5, c2); px(13, 25, 6, 3, c2);
        px(13, 5, 6, 5, c1); px(10, 10, 12, 10, c1); px(12, 20, 8, 5, c1);
        px(12, 8, 6, 8, c3); px(10, 12, 4, 6, c3);
        px(17, 14, 4, 7, c2); px(13, 21, 6, 3, c2);
        glint(12, 9);
      } else if (shape === 'spirit_gem') {
        // Gold-framed Ancestral Runic Spirit Stone
        px(10, 4, 12, 24, '#854d0e'); px(7, 8, 18, 16, '#854d0e');
        px(11, 5, 10, 22, '#facc15'); px(8, 9, 16, 14, '#f59e0b'); px(11, 6, 6, 3, '#fef9c3');
        px(11, 9, 10, 14, c2); px(12, 10, 8, 12, c1); px(13, 11, 4, 7, '#99f6e4');
        glint(14, 12);
      } else if (shape === 'arcane_core') {
        // Levitating Ancient Core with golden gyroscope rings
        px(6, 13, 20, 6, '#b45309'); px(13, 6, 6, 20, '#b45309');
        px(7, 14, 18, 4, '#facc15'); px(14, 7, 4, 18, '#facc15');
        px(10, 10, 12, 12, c2); px(11, 11, 10, 10, c1); px(12, 12, 6, 6, '#e879f9');
        glint(15, 15);
      } else if (shape === 'berries') {
        // 3-Berry Crimson Woodland Cluster + Twin Serrated Leaves + Dew Glints!
        px(11, 5, 10, 5, '#15803d'); px(8, 7, 7, 4, '#22c55e'); px(17, 7, 7, 4, '#22c55e'); px(14, 4, 3, 4, '#4ade80');
        // Left, Right & Bottom Plump Berries
        px(7, 12, 9, 9, c2); px(8, 13, 7, 7, c1); px(9, 13, 3, 3, c3); px(9, 14, 1, 1, '#ffffff');
        px(16, 12, 9, 9, c2); px(17, 13, 7, 7, c1); px(18, 13, 3, 3, c3); px(18, 14, 1, 1, '#ffffff');
        px(11, 18, 10, 10, c2); px(12, 19, 8, 8, c1); px(13, 19, 4, 3, c3); px(13, 20, 2, 1, '#ffffff');
      } else if (shape === 'flower' || shape === 'ember_flower') {
        // 5-Petal Sculpted Blossom + Curved Stem + Leaves
        px(15, 16, 3, 12, '#15803d'); px(16, 16, 1, 11, '#22c55e');
        px(9, 20, 6, 3, '#16a34a'); px(18, 19, 6, 3, '#22c55e'); px(10, 20, 3, 1, '#86efac');
        px(12, 4, 8, 7, c2); px(13, 5, 6, 5, c1); px(14, 5, 3, 2, c3);
        px(6, 9, 8, 7, c2); px(7, 10, 6, 5, c1); px(8, 10, 3, 2, c3);
        px(18, 9, 8, 7, c2); px(19, 10, 6, 5, c1); px(20, 10, 3, 2, c3);
        px(9, 14, 7, 6, c2); px(10, 15, 5, 4, c1);
        px(16, 14, 7, 6, c2); px(17, 15, 5, 4, c1);
        px(13, 10, 6, 6, '#f59e0b'); px(14, 11, 4, 4, '#fef08a'); px(14, 11, 2, 2, '#ffffff');
        if (shape === 'ember_flower') { px(8, 5, 2, 2, '#fde047'); px(23, 6, 2, 2, '#fb923c'); }
      } else if (shape === 'mushroom') {
        // Bioluminescent Spotted Glowcap Mushroom + Floating Spores
        px(12, 16, 8, 12, '#94a3b8'); px(13, 16, 6, 11, '#e2e8f0'); px(13, 16, 2, 10, '#ffffff');
        px(7, 14, 18, 4, c3); // glowing cyan underside gills!
        px(5, 8, 22, 8, c2); px(7, 6, 18, 9, c1); px(10, 5, 12, 3, c1);
        px(9, 8, 3, 3, c3); px(18, 7, 3, 3, c3); px(14, 10, 3, 2, '#ffffff'); px(22, 11, 2, 2, c3);
        px(6, 5, 2, 2, '#67e8f9'); px(25, 6, 2, 2, '#f0abfc');
      } else if (shape === 'root') {
        px(13, 4, 6, 6, '#16a34a'); px(9, 5, 5, 4, c3); px(18, 5, 5, 4, c3); px(15, 3, 2, 3, '#bbf7d0');
        px(10, 10, 12, 10, c2); px(11, 11, 10, 8, c1); px(12, 11, 4, 5, '#f59e0b');
        px(7, 19, 5, 8, c2); px(8, 19, 3, 7, c1); px(14, 20, 4, 8, c1); px(20, 18, 5, 8, c2); px(21, 18, 3, 6, c1);
      } else if (shape === 'bread') {
        px(5, 13, 22, 13, c2); px(7, 10, 18, 14, c1); px(9, 10, 14, 5, c3); px(11, 11, 6, 2, '#ffffff');
        px(10, 14, 4, 2, c2); px(17, 14, 4, 2, c2);
        px(13, 13, 2, 2, '#4ade80'); px(19, 16, 2, 2, '#22c55e'); px(9, 17, 2, 2, '#4ade80');
      } else if (shape === 'stew') {
        px(5, 14, 22, 13, '#1e293b'); px(7, 15, 18, 10, '#475569'); px(8, 16, 5, 8, '#64748b');
        px(4, 15, 3, 4, '#64748b'); px(25, 15, 3, 4, '#64748b');
        px(7, 11, 18, 6, c2); px(9, 12, 14, 4, c1); px(11, 12, 5, 2, c3); px(18, 13, 3, 2, '#4ade80');
        px(11, 5, 2, 5, '#fef08a'); px(16, 4, 2, 6, '#ffffff'); px(20, 6, 2, 4, '#fde047');
      } else if (shape === 'teacup') {
        px(6, 24, 18, 3, '#94a3b8'); px(8, 24, 14, 2, '#f8fafc');
        px(6, 11, 17, 13, '#94a3b8'); px(8, 12, 13, 11, '#f8fafc'); px(8, 12, 4, 10, '#ffffff');
        px(23, 13, 4, 8, '#cbd5e1'); px(23, 15, 2, 4, '#0c1220');
        px(8, 12, 13, 5, c2); px(9, 12, 11, 4, c1); px(10, 13, 4, 2, c3);
        px(12, 5, 2, 5, '#bae6fd'); px(17, 6, 2, 4, '#ffffff');
      } else if (shape === 'bell') {
        px(14, 4, 4, 4, c2); px(15, 4, 2, 3, c3);
        px(10, 7, 12, 13, c2); px(7, 18, 18, 6, c2);
        px(11, 8, 10, 12, c1); px(9, 19, 14, 4, c1);
        px(11, 9, 4, 10, c3); px(12, 10, 2, 5, '#ffffff');
        px(14, 24, 4, 4, '#fde047'); glint(21, 9);
      } else if (shape === 'fiber') {
        px(7, 20, 18, 5, '#854d0e'); px(9, 21, 14, 2, '#facc15');
        px(8, 8, 4, 13, c2); px(9, 7, 3, 14, c1); px(10, 7, 1, 8, c3);
        px(14, 4, 4, 17, c2); px(15, 4, 3, 17, c1); px(16, 4, 1, 10, c3);
        px(20, 8, 4, 13, c2); px(21, 8, 2, 13, c1); px(21, 8, 1, 7, c3);
      } else if (shape === 'raw_meat' || shape === 'cooked_meat') {
        // Juicy RPG Drumstick / Steak with Bone!
        px(5, 9, 18, 15, c2); px(7, 10, 14, 12, c1); px(9, 11, 8, 4, c3);
        px(21, 15, 6, 5, '#cbd5e1'); px(22, 16, 5, 3, '#f8fafc');
        px(26, 13, 3, 4, '#f8fafc'); px(26, 18, 3, 4, '#e2e8f0');
        if (shape === 'cooked_meat') {
          px(9, 14, 8, 2, '#451a03'); px(11, 18, 7, 2, '#451a03'); px(10, 11, 3, 2, '#ffffff');
        } else {
          px(10, 15, 6, 2, '#fecaca'); px(12, 18, 5, 2, '#ffffff');
        }
      } else if (shape === 'canteen') {
        // Leather-strapped Adventurer Water Canteen
        px(12, 4, 8, 4, '#b45309'); px(13, 5, 6, 2, '#fde68a'); px(13, 8, 6, 3, '#94a3b8');
        px(7, 11, 18, 16, '#78350f'); px(9, 12, 14, 14, c2); px(10, 13, 12, 12, c1);
        px(11, 14, 4, 6, c3); px(12, 15, 2, 2, '#ffffff');
        px(7, 17, 18, 3, '#854d0e'); px(14, 16, 4, 5, '#facc15');
      } else if (shape === 'potion_round' || shape === 'potion_vial' || shape === 'potion_hex' || shape === 'potion_rage') {
        // 4 Distinct Alchemist Glass Flask Silhouettes!
        px(12, 4, 8, 4, '#92400e'); px(13, 5, 6, 2, '#fde68a');
        px(11, 8, 10, 3, '#94a3b8'); px(12, 9, 8, 2, '#e2e8f0');
        if (shape === 'potion_round') {
          px(7, 12, 18, 15, '#94a3b8'); px(9, 11, 14, 17, '#e2e8f0');
          px(9, 15, 14, 11, c2); px(10, 16, 12, 9, c1); px(10, 16, 12, 2, c3);
          px(11, 18, 3, 5, c3); px(12, 18, 2, 2, '#ffffff'); px(18, 21, 2, 2, c3);
        } else if (shape === 'potion_vial') {
          // Tall tapered emerald speed flask
          px(11, 11, 10, 5, '#cbd5e1'); px(8, 16, 16, 11, '#e2e8f0'); px(10, 26, 12, 2, '#94a3b8');
          px(9, 17, 14, 9, c2); px(10, 17, 12, 8, c1); px(10, 17, 12, 2, c3);
          px(11, 19, 3, 5, '#ffffff'); px(17, 21, 2, 2, c3);
        } else if (shape === 'potion_hex') {
          // Hexagonal apothecary antidote bottle + white cross emblem
          px(9, 11, 14, 16, '#cbd5e1'); px(7, 14, 18, 10, '#e2e8f0');
          px(9, 14, 14, 12, c2); px(10, 15, 12, 10, c1); px(11, 15, 10, 2, c3);
          px(15, 17, 2, 6, '#ffffff'); px(13, 19, 6, 2, '#ffffff');
        } else {
          // Horned Crimson Rage Elixir
          px(7, 11, 4, 4, '#f59e0b'); px(21, 11, 4, 4, '#f59e0b');
          px(8, 13, 16, 14, '#cbd5e1'); px(10, 14, 12, 12, c2); px(10, 16, 12, 9, c1);
          px(12, 16, 5, 5, c3); glint(14, 17);
        }
      } else if (shape === 'slime_jar') {
        px(10, 4, 12, 4, '#92400e'); px(11, 5, 10, 2, '#fde68a');
        px(8, 8, 16, 19, '#94a3b8'); px(9, 9, 14, 17, '#e2e8f0');
        px(10, 13, 12, 12, c2); px(10, 12, 12, 10, c1); px(11, 13, 4, 5, c3);
        px(13, 16, 2, 2, '#052e16'); px(18, 16, 2, 2, '#052e16'); px(11, 13, 2, 2, '#ffffff');
      } else if (shape === 'torch') {
        px(13, 14, 6, 14, c2); px(14, 14, 2, 13, '#b45309'); px(11, 12, 10, 3, '#475569'); px(12, 12, 6, 1, '#94a3b8');
        px(10, 6, 12, 7, '#dc2626'); px(11, 5, 10, 7, c1); px(13, 4, 6, 7, c3); px(15, 6, 3, 4, '#ffffff');
      } else if (shape === 'campfire') {
        px(4, 23, 24, 4, '#475569'); px(6, 22, 20, 3, '#94a3b8');
        px(6, 20, 20, 4, '#5c3b21'); px(8, 19, 16, 3, '#9a5b32');
        px(9, 10, 14, 10, c2); px(11, 7, 10, 12, c1); px(13, 5, 6, 10, c3); px(15, 10, 3, 5, '#ffffff');
        px(9, 6, 2, 2, '#fde047'); px(22, 8, 2, 2, '#fb923c');
      } else if (shape === 'boss_orb') {
        px(6, 6, 20, 20, c2); px(8, 8, 16, 16, c1); px(10, 10, 12, 12, c3);
        px(5, 14, 22, 4, '#f59e0b'); px(14, 5, 4, 22, '#f59e0b');
        px(10, 10, 12, 12, c2); px(12, 12, 8, 8, c1); glint(15, 15);
      } else if (shape === 'sword_wood' || shape === 'sword_stone' || shape === 'sword_iron' || shape === 'sword_mythril' || shape === 'sword_dragon') {
        // 5 Handcrafted Distinct Swords progressing from Carved Oak -> Blazing Dragonfire!
        const hiltCol = shape === 'sword_dragon' ? '#7f1d1d' : shape === 'sword_mythril' ? '#1e3a8a' : '#5c3a1f';
        const guardCol = shape === 'sword_mythril' ? '#7dd3fc' : shape === 'sword_iron' ? '#cbd5e1' : '#f59e0b';
        const pommelCol = shape === 'sword_mythril' ? '#c084fc' : shape === 'sword_dragon' ? '#ef4444' : shape === 'sword_iron' ? '#38bdf8' : '#facc15';
        // Pommel + Grip
        px(4, 24, 4, 4, pommelCol); px(5, 25, 2, 2, '#ffffff');
        px(7, 21, 4, 4, hiltCol); px(9, 19, 4, 4, hiltCol);
        // Crossguard
        px(7, 16, 4, 4, guardCol); px(12, 21, 4, 4, guardCol); px(9, 18, 5, 5, guardCol);
        if (shape === 'sword_mythril') {
          px(6, 14, 3, 3, '#e0f2fe'); px(14, 22, 3, 3, '#e0f2fe');
        } else if (shape === 'sword_dragon') {
          px(5, 14, 4, 4, '#fde047'); px(14, 23, 4, 4, '#fde047');
        }
        // Sculpted Diagonal Blade
        const len = shape === 'sword_dragon' ? 16 : shape === 'sword_mythril' ? 15 : 14;
        for (let i = 0; i < len; i++) {
          const bx = 11 + i;
          const by = 18 - i;
          const w = shape === 'sword_dragon' || shape === 'sword_stone' ? 5 : 4;
          px(bx, by, w, w, c2);
          px(bx + 1, by, w - 1, w - 1, c1);
          px(bx + 1, by, 2, 1, c3);
          if (shape === 'sword_dragon' && i % 3 === 1) {
            px(bx, by - 1, 2, 2, '#fef08a'); // serrated dragon fang
          }
          if (shape === 'sword_mythril' && i > 2 && i < len - 2) {
            px(bx + 1, by + 1, 1, 1, '#ffffff'); // luminous azure fuller
          }
          if (shape === 'sword_iron' && i > 2 && i < len - 2) {
            px(bx + 2, by + 1, 1, 1, '#64748b'); // steel fuller
          }
        }
        if (shape === 'sword_mythril' || shape === 'sword_dragon') glint(24, 6);
      } else if (shape === 'bow') {
        // Recurve Laminated Hunter Bow + Nocked Arrow
        px(11, 4, 5, 3, c2); px(9, 6, 4, 5, c1); px(8, 11, 4, 10, c2); px(9, 12, 2, 8, c1);
        px(9, 21, 4, 5, c1); px(11, 25, 5, 3, c2);
        px(8, 14, 4, 4, '#f59e0b'); // golden grip wrap
        px(16, 6, 2, 20, '#e2e8f0'); // taut string
        px(7, 15, 18, 2, '#d6a374'); px(23, 13, 5, 6, '#e2e8f0'); px(25, 14, 3, 4, '#ffffff');
        px(5, 13, 4, 2, '#4ade80'); px(5, 17, 4, 2, '#4ade80');
      } else if (shape === 'pick') {
        for (let i = 0; i < 16; i++) {
          px(6 + i, 24 - i, 3, 3, c2);
          px(6 + i, 24 - i, 1, 2, '#b45309');
        }
        px(9, 5, 15, 4, '#64748b'); px(10, 5, 13, 3, c1); px(11, 5, 10, 1, c3);
        px(21, 8, 4, 11, '#64748b'); px(22, 9, 3, 9, c1); px(23, 9, 1, 7, c3);
        px(7, 7, 4, 4, c3); px(22, 18, 3, 3, c3);
      } else if (shape === 'axe') {
        for (let i = 0; i < 17; i++) {
          px(6 + i, 24 - i, 3, 3, c2);
          px(6 + i, 24 - i, 1, 2, '#b45309');
        }
        px(14, 5, 12, 12, '#475569'); px(15, 6, 10, 10, c1); px(17, 6, 7, 4, c3);
        px(23, 7, 3, 10, '#ffffff'); // razor edge gleam
      } else if (shape === 'armor_leather' || shape === 'armor_iron' || shape === 'armor_obsidian') {
        // 3 Distinct Armor Cuirass Silhouettes!
        px(6, 6, 20, 21, c2); px(8, 7, 16, 19, c1);
        px(4, 7, 7, 7, c2); px(5, 8, 5, 5, c1); px(5, 8, 4, 2, c3);
        px(21, 7, 7, 7, c2); px(22, 8, 5, 5, c1); px(22, 8, 4, 2, c3);
        px(12, 5, 8, 5, '#0b1120'); // neckline
        if (shape === 'armor_leather') {
          px(10, 7, 12, 3, '#fef3c7'); // fur collar
          px(15, 10, 2, 15, c2); px(8, 19, 16, 3, '#452714'); px(14, 19, 4, 3, '#facc15');
        } else if (shape === 'armor_iron') {
          px(10, 11, 12, 7, c3); px(11, 12, 10, 5, '#cbd5e1');
          px(14, 12, 4, 5, '#38bdf8'); px(15, 13, 2, 2, '#ffffff');
          px(8, 20, 16, 3, '#334155'); px(14, 20, 4, 3, '#facc15');
        } else {
          // Spiked Volcanic Obsidian Plate + Blood Ruby Core!
          px(4, 5, 3, 3, '#a855f7'); px(25, 5, 3, 3, '#a855f7');
          px(10, 11, 12, 8, '#3b2d59'); px(13, 12, 6, 6, '#be123c'); px(14, 13, 4, 4, c3); glint(15, 14);
          px(8, 21, 16, 3, '#4c1d95'); px(14, 21, 4, 3, '#f43f5e');
        }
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
        px(15, 7, 2, 18, '#1e293b');
        px(7, 11, 18, 2, '#64748b'); px(7, 20, 18, 2, '#64748b');
        px(12, 15, 2, 3, c3); px(18, 15, 2, 3, c3);
      } else if (shape === 'floor') {
        px(4, 8, 24, 16, c2); px(5, 9, 22, 14, c1);
        px(5, 9, 22, 3, c3); px(5, 16, 22, 2, c2); px(15, 9, 2, 14, c2);
      } else if (shape === 'roof') {
        for (let r = 0; r < 10; r++) {
          px(4 + r, 22 - r * 2, 24 - r * 2, 3, r % 2 === 0 ? c1 : c2);
          px(5 + r, 22 - r * 2, 22 - r * 2, 1, c3);
        }
      } else if (shape === 'chest') {
        px(4, 9, 24, 18, c2); px(6, 11, 20, 14, c1); px(6, 11, 20, 3, '#d6a374');
        px(5, 15, 22, 3, '#475569'); px(5, 15, 22, 1, '#94a3b8');
        px(13, 14, 6, 6, '#b45309'); px(14, 15, 4, 4, c3); px(15, 16, 2, 2, '#451a03');
      } else if (shape === 'workbench') {
        px(4, 9, 24, 6, c1); px(5, 9, 22, 2, c3);
        px(6, 15, 4, 12, c2); px(22, 15, 4, 12, c2); px(10, 19, 12, 3, c2);
        px(9, 10, 6, 3, '#94a3b8'); px(18, 10, 5, 3, '#facc15');
      } else if (shape === 'farm') {
        px(4, 14, 24, 13, c2); px(5, 15, 22, 11, c1);
        for (const cx of [8, 15, 22]) {
          px(cx, 7, 3, 9, '#16a34a'); px(cx - 1, 9, 5, 3, c3); px(cx, 12, 2, 2, '#ef4444');
        }
      } else if (shape.startsWith('tower_')) {
        px(8, 13, 16, 15, '#334155'); px(10, 14, 12, 13, '#64748b'); px(10, 14, 5, 13, '#94a3b8');
        px(14, 19, 4, 6, '#0f172a');
        px(6, 10, 20, 5, c2); px(7, 11, 18, 3, c1);
        if (shape === 'tower_archer') {
          px(10, 4, 12, 6, '#92400e'); px(12, 5, 8, 4, c3); px(15, 2, 2, 6, '#e2e8f0');
        } else if (shape === 'tower_cannon') {
          px(9, 5, 15, 6, '#1e293b'); px(11, 6, 11, 3, '#475569'); px(23, 5, 4, 5, c3);
        } else if (shape === 'tower_magic') {
          px(12, 3, 8, 8, c1); px(14, 4, 4, 5, c3); glint(15, 5);
        } else if (shape === 'tower_ice') {
          px(13, 2, 6, 9, c1); px(14, 3, 3, 7, c3); px(10, 6, 3, 4, c3); px(19, 6, 3, 4, c3); glint(15, 4);
        } else if (shape === 'tower_fire') {
          px(9, 7, 14, 4, '#334155'); px(11, 3, 10, 6, c1); px(13, 2, 6, 5, c3); px(15, 4, 2, 3, '#ffffff');
        } else {
          px(14, 3, 4, 8, '#cbd5e1'); px(10, 5, 12, 2, c1); px(11, 2, 10, 3, c3); glint(15, 3);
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
            outlined[y * 32 + x] = '#0b101d';
          }
        }
      }

      // Output at crisp 2× Retina integer ratio (64×64 for 32×32 slots -> zero downscale shimmer + 4× faster decode!)
      const { canvas, ctx } = this._createCanvas(64, 64);
      // Soft grounded drop shadow beneath every icon for crisp 2.5D floating pop!
      ctx.fillStyle = 'rgba(5, 8, 16, 0.34)';
      ctx.fillRect(14, 56, 36, 4);
      ctx.fillRect(18, 59, 28, 2);

      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const col = outlined[y * 32 + x];
          if (!col) continue;
          ctx.fillStyle = col;
          ctx.fillRect(x * 2, y * 2, 2, 2);
          if (col !== '#0b101d') {
            // 128-Bit warm NW top-left rim highlight & cool SE bottom-right shadow bevel
            if (!filled(x, y - 1) || !filled(x - 1, y)) {
              ctx.fillStyle = 'rgba(255, 250, 228, 0.24)';
              ctx.fillRect(x * 2, y * 2, 2, 1);
            } else if (!filled(x, y + 1) || !filled(x + 1, y)) {
              ctx.fillStyle = 'rgba(8, 14, 28, 0.22)';
              ctx.fillRect(x * 2, y * 2 + 1, 2, 1);
            }
          }
        }
      }
      this.itemIcons[id] = canvas.toDataURL();
    }
  }
}
