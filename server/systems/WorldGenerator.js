const {
  TILE_SIZE,
  CHUNK_TILES,
  WORLD_CHUNKS,
  WORLD_TILES,
  TILES,
  SOLID_TILES
} = require('../config/gameConfig');

/**
 * Deterministic PRNG & 2D Value Noise for consistent seeded open-world generation
 * across all 5 biomes, secret chests, dungeon corridors, and boss shrines.
 */
function hash2D(x, y, seed) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smoothstep(x - xi);
  const yf = smoothstep(y - yi);

  const v00 = hash2D(xi, yi, seed);
  const v10 = hash2D(xi + 1, yi, seed);
  const v01 = hash2D(xi, yi + 1, seed);
  const v11 = hash2D(xi + 1, yi + 1, seed);

  const i1 = v00 + (v10 - v00) * xf;
  const i2 = v01 + (v11 - v01) * xf;
  return i1 + (i2 - i1) * yf;
}

function fbm2D(x, y, seed, octaves = 3) {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let maxAmp = 0;
  for (let i = 0; i < octaves; i++) {
    total += valueNoise2D(x * freq, y * freq, seed + i * 101) * amp;
    maxAmp += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return total / maxAmp;
}

class WorldGenerator {
  constructor(seed) {
    this.seed = Number(seed) || 12345;
    this.centerTile = Math.floor(WORLD_TILES / 2); // (80, 80)

    // Deterministic Boss Shrine coordinates in each of the 5 biomes
    this.bossShrines = [
      { bossType: 'forest_guardian', biome: 'green_forest', tileX: 60, tileY: 78, name: 'Ancient Grove Shrine' },
      { bossType: 'frost_king', biome: 'snow_mountain', tileX: 28, tileY: 26, name: 'Frozen Crown Peak' },
      { bossType: 'desert_colossus', biome: 'desert', tileX: 30, tileY: 132, name: 'Sunken Sand Temple' },
      { bossType: 'swamp_abomination', biome: 'dark_swamp', tileX: 130, tileY: 130, name: 'Blighted Bog Heart' },
      { bossType: 'ancient_dragon', biome: 'ancient_dungeon', tileX: 134, tileY: 26, name: 'Dragon Sanctum' }
    ];

    // 5 Monumental 128x128 Pixel-Art Titan Landmarks (interactive Open-World POIs!)
    this.titanLandmarks = [
      {
        id: 'landmark_titan_sword',
        biome: 'green_forest',
        tileX: 70,
        tileY: 66,
        name: "Fallen Titan's Blade",
        blessingName: 'Grove Titan Might',
        loot: { wood: 8, crystal: 2, healing_potion: 1 }
      },
      {
        id: 'landmark_frozen_crown',
        biome: 'snow_mountain',
        tileX: 44,
        tileY: 42,
        name: 'Glacial Crown Monolith',
        blessingName: 'Frost Titan Resilience',
        loot: { iron_ore: 6, crystal: 3, rare_material: 1 }
      },
      {
        id: 'landmark_sun_skull',
        biome: 'desert',
        tileX: 46,
        tileY: 110,
        name: 'Colossus Sand Skull',
        blessingName: 'Solar Titan Fortune',
        loot: { gold_ore: 8, crystal: 2, rare_material: 1 }
      },
      {
        id: 'landmark_blight_idol',
        biome: 'dark_swamp',
        tileX: 114,
        tileY: 114,
        name: 'Sunken Blight Totem',
        blessingName: 'Bog Titan Vitality',
        loot: { coal: 8, crystal: 3, rare_material: 1 }
      },
      {
        id: 'landmark_dragon_gate',
        biome: 'ancient_dungeon',
        tileX: 118,
        tileY: 42,
        name: 'Astral Dragon Gate',
        blessingName: 'Astral Titan Ascension',
        loot: { gold_ore: 8, crystal: 5, rare_material: 2 }
      }
    ];
  }

  /**
   * Returns which of the 5 biomes occupies tile (tx, ty).
   * Center is always Green Forest for a welcoming starting area;
   * outer quadrants organically blend into Snow Mountain, Desert, Dark Swamp, and Ancient Dungeon.
   */
  getBiomeAtTile(tx, ty) {
    const cx = this.centerTile;
    const cy = this.centerTile;
    const warpX = (fbm2D(tx * 0.04, ty * 0.04, this.seed + 17) - 0.5) * 16;
    const warpY = (fbm2D(tx * 0.04, ty * 0.04, this.seed + 53) - 0.5) * 16;

    const wx = tx + warpX;
    const wy = ty + warpY;
    const distFromCenter = Math.hypot(wx - cx, wy - cy);

    // Safe central Green Forest ring
    if (distFromCenter < 34) {
      return 'green_forest';
    }

    // Ancient Dungeon in North-East quadrant (distinct rectangular/ruined stronghold)
    if (tx >= 104 && ty <= 56) {
      return 'ancient_dungeon';
    }

    // Other outer quadrants
    if (wx < cx && wy < cy) return 'snow_mountain';
    if (wx < cx && wy >= cy) return 'desert';
    if (wx >= cx && wy >= cy) return 'dark_swamp';
    return 'ancient_dungeon';
  }

  getBiomeAtPixel(px, py) {
    const tx = Math.max(0, Math.min(WORLD_TILES - 1, Math.floor(px / TILE_SIZE)));
    const ty = Math.max(0, Math.min(WORLD_TILES - 1, Math.floor(py / TILE_SIZE)));
    return this.getBiomeAtTile(tx, ty);
  }

  /**
   * Determines the tile ID at global tile (tx, ty).
   */
  getTileAt(tx, ty) {
    // World boundary border
    if (tx <= 0 || ty <= 0 || tx >= WORLD_TILES - 1 || ty >= WORLD_TILES - 1) {
      return TILES.WATER;
    }

    // Keep exact spawn clearing safe and open with a small welcoming stone plaza
    const distSpawn = Math.hypot(tx - this.centerTile, ty - this.centerTile);
    if (distSpawn <= 3.2) return TILES.STONE_PATH;
    if (distSpawn <= 8) return TILES.GRASS;

    // Keep boss shrines & Titan Landmarks walkable with carved plazas
    for (const s of this.bossShrines) {
      const ds = Math.hypot(tx - s.tileX, ty - s.tileY);
      if (ds <= 5) {
        return s.biome === 'ancient_dungeon' ? TILES.DUNGEON_FLOOR : TILES.STONE_PATH;
      }
    }
    for (const lm of this.titanLandmarks) {
      const dl = Math.hypot(tx - lm.tileX, ty - lm.tileY);
      if (dl <= 4) {
        return lm.biome === 'ancient_dungeon' ? TILES.DUNGEON_FLOOR : TILES.STONE_PATH;
      }
    }

    const biome = this.getBiomeAtTile(tx, ty);
    const n1 = fbm2D(tx * 0.09, ty * 0.09, this.seed + 7);
    const n2 = fbm2D(tx * 0.16, ty * 0.16, this.seed + 91);

    if (biome === 'green_forest') {
      // Nice freshwater lake east-south of spawn for drinking water
      const lakeDist = Math.hypot(tx - (this.centerTile + 11), ty - (this.centerTile + 5));
      if (lakeDist < 4.5) return TILES.WATER;
      if (n1 < 0.24) return TILES.WATER;
      if (n2 > 0.62) return TILES.FOREST_FLOOR;
      return TILES.GRASS;
    }

    if (biome === 'snow_mountain') {
      if (n1 < 0.30) return TILES.ICE;
      return TILES.SNOW;
    }

    if (biome === 'desert') {
      // Deterministic Desert Oasis
      const oasisDist = Math.hypot(tx - 44, ty - 116);
      if (oasisDist < 4.5) return TILES.OASIS_WATER;
      if (oasisDist < 7.2) return TILES.GRASS;
      if (n1 < 0.20) return TILES.OASIS_WATER;
      return TILES.SAND;
    }

    if (biome === 'dark_swamp') {
      if (n1 < 0.25) return TILES.SWAMP_POISON;
      if (n1 < 0.34) return TILES.WATER;
      return TILES.SWAMP_MUD;
    }

    // Ancient Dungeon: room & corridor grid pattern + spike traps!
    const roomX = tx % 12;
    const roomY = ty % 12;
    const isBorderWall = roomX === 0 || roomY === 0;
    const isDoorway = (roomX === 0 && roomY >= 5 && roomY <= 7) || (roomY === 0 && roomX >= 5 && roomX <= 7);
    if (isBorderWall && !isDoorway) {
      return TILES.DUNGEON_WALL;
    }
    if (n2 > 0.78 && roomX > 2 && roomX < 10 && roomY > 2 && roomY < 10) {
      return TILES.DUNGEON_TRAP;
    }
    return TILES.DUNGEON_FLOOR;
  }

  isSolidTile(tx, ty) {
    const tile = this.getTileAt(tx, ty);
    return SOLID_TILES.has(tile);
  }

  /**
   * Generates a 16x16 chunk containing tiles, dominant biome, and resource nodes.
   */
  generateChunk(chunkX, chunkY) {
    const tiles = new Array(CHUNK_TILES * CHUNK_TILES);
    const biomeCounts = {};
    const resourceNodes = [];

    const startTx = chunkX * CHUNK_TILES;
    const startTy = chunkY * CHUNK_TILES;

    for (let ly = 0; ly < CHUNK_TILES; ly++) {
      for (let lx = 0; lx < CHUNK_TILES; lx++) {
        const tx = startTx + lx;
        const ty = startTy + ly;
        const tile = this.getTileAt(tx, ty);
        tiles[ly * CHUNK_TILES + lx] = tile;

        const biome = this.getBiomeAtTile(tx, ty);
        biomeCounts[biome] = (biomeCounts[biome] || 0) + 1;

        // Spawn resource nodes deterministically on walkable non-spawn tiles
        const distSpawn = Math.hypot(tx - this.centerTile, ty - this.centerTile);
        if (distSpawn < 5 || SOLID_TILES.has(tile) || tile === TILES.DUNGEON_TRAP || tile === TILES.SWAMP_POISON) {
          continue;
        }
        if (this._nearBossShrine(tx, ty, 6)) continue;

        const r = hash2D(tx, ty, this.seed + 313);
        const node = this._pickResourceNode(biome, tile, tx, ty, r);
        if (node) {
          resourceNodes.push(node);
        }
      }
    }

    let dominantBiome = 'green_forest';
    let maxCount = -1;
    for (const [b, c] of Object.entries(biomeCounts)) {
      if (c > maxCount) {
        maxCount = c;
        dominantBiome = b;
      }
    }

    return {
      chunkX,
      chunkY,
      biome: dominantBiome,
      tiles,
      resourceNodes
    };
  }

  _nearBossShrine(tx, ty, radius) {
    return (
      this.bossShrines.some((s) => Math.hypot(tx - s.tileX, ty - s.tileY) <= radius) ||
      this.titanLandmarks.some((l) => Math.hypot(tx - l.tileX, ty - l.tileY) <= Math.max(4, radius - 1))
    );
  }

  _pickResourceNode(biome, tile, tx, ty, r) {
    const uid = `res_${tx}_${ty}`;
    const px = tx * TILE_SIZE + TILE_SIZE / 2;
    const py = ty * TILE_SIZE + TILE_SIZE / 2;

    if (biome === 'green_forest') {
      if (r < 0.055) return { uid, type: 'tree', biome, x: px, y: py, tx, ty };
      if (r < 0.080) return { uid, type: 'rock', biome, x: px, y: py, tx, ty };
      if (r < 0.098) return { uid, type: 'berry_bush', biome, x: px, y: py, tx, ty };
      if (r < 0.112) return { uid, type: 'fiber_bush', biome, x: px, y: py, tx, ty };
      if (r < 0.122) return { uid, type: 'iron_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.130) return { uid, type: 'coal_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.137) return { uid, type: 'wild_animal', biome, x: px, y: py, tx, ty };
      return null;
    }

    if (biome === 'snow_mountain') {
      if (r < 0.045) return { uid, type: 'pine_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.072) return { uid, type: 'iron_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.092) return { uid, type: 'coal_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.110) return { uid, type: 'crystal_node', biome, x: px, y: py, tx, ty };
      if (r < 0.125) return { uid, type: 'rock', biome, x: px, y: py, tx, ty };
      if (r < 0.132) return { uid, type: 'wild_animal', biome, x: px, y: py, tx, ty };
      return null;
    }

    if (biome === 'desert') {
      if (tile === TILES.OASIS_WATER) return null;
      if (r < 0.032) return { uid, type: 'cactus', biome, x: px, y: py, tx, ty };
      if (r < 0.058) return { uid, type: 'desert_rock', biome, x: px, y: py, tx, ty };
      if (r < 0.082) return { uid, type: 'gold_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.095) return { uid, type: 'iron_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.102) return { uid, type: 'coal_vein', biome, x: px, y: py, tx, ty };
      return null;
    }

    if (biome === 'dark_swamp') {
      if (r < 0.042) return { uid, type: 'dead_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.072) return { uid, type: 'fiber_bush', biome, x: px, y: py, tx, ty };
      if (r < 0.092) return { uid, type: 'coal_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.108) return { uid, type: 'crystal_node', biome, x: px, y: py, tx, ty };
      if (r < 0.116) return { uid, type: 'berry_bush', biome, x: px, y: py, tx, ty };
      return null;
    }

    // Ancient Dungeon: treasure chests, crystals, gold, iron
    if (r < 0.018) return { uid, type: 'dungeon_chest', biome, x: px, y: py, tx, ty };
    if (r < 0.036) return { uid, type: 'crystal_node', biome, x: px, y: py, tx, ty };
    if (r < 0.052) return { uid, type: 'gold_vein', biome, x: px, y: py, tx, ty };
    if (r < 0.064) return { uid, type: 'iron_vein', biome, x: px, y: py, tx, ty };
    return null;
  }

  /**
   * Produces a compact 40x40 biome grid for the world map & minimap overlay.
   */
  getOverviewMap() {
    const step = 4; // 160 / 4 = 40
    const size = Math.floor(WORLD_TILES / step);
    const biomes = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        biomes.push(this.getBiomeAtTile(x * step + 2, y * step + 2));
      }
    }
    return {
      size,
      step,
      biomes,
      bossShrines: this.bossShrines.map((s) => ({
        bossType: s.bossType,
        biome: s.biome,
        name: s.name,
        x: s.tileX * TILE_SIZE,
        y: s.tileY * TILE_SIZE
      })),
      titanLandmarks: this.titanLandmarks.map((l) => ({
        id: l.id,
        biome: l.biome,
        name: l.name,
        blessingName: l.blessingName,
        x: l.tileX * TILE_SIZE + TILE_SIZE / 2,
        y: l.tileY * TILE_SIZE + TILE_SIZE / 2
      }))
    };
  }
}

module.exports = WorldGenerator;
