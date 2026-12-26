const {
  TILE_SIZE,
  CHUNK_TILES,
  WORLD_CHUNKS,
  WORLD_TILES,
  TILES,
  SOLID_TILES
} = require('../config/gameConfig');

/**
 * Deterministic PRNG & 2D Value Noise for rich organic seeded open-world generation:
 * - Natural domain-warped 5-biome island geography (no artificial straight quadrant cuts!)
 * - Scenic winding river with stone bridges
 * - Explorer cobblestone trails radiating from central Spawn Plaza to outer biomes
 * - Varied Ancient Dungeon fortress with outer walls, grand gate, halls & Dragon Sanctum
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

    // Deterministic Boss Shrine coordinates across all 5 biomes
    this.bossShrines = [
      { bossType: 'forest_guardian', biome: 'green_forest', tileX: 57, tileY: 74, name: 'Ancient Grove Shrine' },
      { bossType: 'frost_king', biome: 'snow_mountain', tileX: 30, tileY: 28, name: 'Frozen Crown Peak' },
      { bossType: 'desert_colossus', biome: 'desert', tileX: 32, tileY: 130, name: 'Sunken Sand Temple' },
      { bossType: 'swamp_abomination', biome: 'dark_swamp', tileX: 128, tileY: 128, name: 'Blighted Bog Heart' },
      { bossType: 'ancient_dragon', biome: 'ancient_dungeon', tileX: 130, tileY: 28, name: 'Dragon Sanctum' }
    ];

    // Precompute winding cobblestone explorer roads from Spawn (80,80) to the 5 shrines & landmarks
    this.roadTiles = new Set();
    this._carveRoad(80, 80, 57, 74, 1); // Forest Shrine
    this._carveRoad(80, 80, 38, 38, 2); // North-West road toward Snow Mountain
    this._carveRoad(80, 80, 52, 108, 3); // South-West road right to Desert Oasis shore
    this._carveRoad(80, 80, 116, 118, 4); // South-East road into Dark Swamp
    this._carveRoad(80, 80, 112, 50, 5); // North-East road to Ancient Dungeon Gate
  }

  _carveRoad(x0, y0, x1, y1, salt) {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sway = Math.sin(t * Math.PI) * (fbm2D(t * 3.5, salt * 2.1, this.seed + 409) - 0.5) * 14;
      const perpX = -(y1 - y0) / Math.max(1, Math.hypot(x1 - x0, y1 - y0));
      const perpY = (x1 - x0) / Math.max(1, Math.hypot(x1 - x0, y1 - y0));
      const rx = Math.round(x0 + (x1 - x0) * t + perpX * sway);
      const ry = Math.round(y0 + (y1 - y0) * t + perpY * sway);
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          this.roadTiles.add(`${rx + dx},${ry + dy}`);
        }
      }
    }
  }

  /**
   * Natural ocean coastline mask so the world looks like a rich fantasy island continent.
   */
  _isOceanBorder(tx, ty) {
    const nx = (tx - this.centerTile) / (WORLD_TILES * 0.5);
    const ny = (ty - this.centerTile) / (WORLD_TILES * 0.5);
    // Squircle island contour with organic noisy coastline!
    const edgeDist = Math.max(Math.abs(nx), Math.abs(ny)) * 0.72 + Math.hypot(nx, ny) * 0.28;
    const coastNoise = (fbm2D(tx * 0.05, ty * 0.05, this.seed + 701) - 0.5) * 0.14;
    return edgeDist + coastNoise > 0.94 || tx <= 2 || ty <= 2 || tx >= WORLD_TILES - 3 || ty >= WORLD_TILES - 3;
  }

  /**
   * Scenic winding river flowing from Snow Mountain (NW) past Green Forest into Dark Swamp (SE).
   */
  _isWindingRiver(tx, ty) {
    // Diagonal spline curve from (12, 46) -> (94, 88) -> (148, 118)
    const u = (tx - 10) / 145;
    if (u < 0 || u > 1) return false;
    const baseY = 44 + u * 78 + Math.sin(u * Math.PI * 2.2) * 11 + (fbm2D(u * 4, 1.3, this.seed + 511) - 0.5) * 8;
    const dist = Math.abs(ty - baseY);
    const width = 1.65 + fbm2D(tx * 0.08, ty * 0.08, this.seed + 523) * 1.1;
    // Keep generous starter meadow around Spawn Plaza dry for base building
    if (Math.hypot(tx - this.centerTile, ty - this.centerTile) < 9.5) return false;
    return dist < width;
  }

  /**
   * Returns which of the 5 biomes occupies tile (tx, ty) using strong organic domain warping
   * (zero artificial straight '+' lines!).
   */
  getBiomeAtTile(tx, ty) {
    const cx = this.centerTile;
    const cy = this.centerTile;

    // Two-layer organic domain warp for curved natural biome borders
    const warpX =
      (fbm2D(tx * 0.024, ty * 0.024, this.seed + 17) - 0.5) * 34 +
      (fbm2D(tx * 0.075, ty * 0.075, this.seed + 113) - 0.5) * 10;
    const warpY =
      (fbm2D(tx * 0.024, ty * 0.024, this.seed + 53) - 0.5) * 34 +
      (fbm2D(tx * 0.075, ty * 0.075, this.seed + 197) - 0.5) * 10;

    const wx = tx + warpX;
    const wy = ty + warpY;

    // Organic central Green Forest valley
    const forestDist = Math.hypot((wx - cx) * 0.92, (wy - cy) * 1.05);
    if (forestDist < 34) {
      return 'green_forest';
    }

    // Ancient Dungeon citadel in North-East highland
    const dungeonDist = Math.hypot((tx - 129) * 0.88, (ty - 29) * 0.92) + (fbm2D(tx * 0.05, ty * 0.05, this.seed + 307) - 0.5) * 14;
    if (dungeonDist < 29) {
      return 'ancient_dungeon';
    }

    // Organic curved angular sectors for Snow Mountain (NW), Desert (SW), Dark Swamp (SE), Ancient Dungeon (NE)
    const angle = Math.atan2(wy - cy, wx - cx); // -PI..PI
    if (angle < -Math.PI * 0.48 || angle > Math.PI * 0.92) return 'snow_mountain';
    if (angle >= Math.PI * 0.44) return 'desert';
    if (angle >= -Math.PI * 0.04) return 'dark_swamp';
    return 'ancient_dungeon';
  }

  getBiomeAtPixel(px, py) {
    const tx = Math.max(0, Math.min(WORLD_TILES - 1, Math.floor(px / TILE_SIZE)));
    const ty = Math.max(0, Math.min(WORLD_TILES - 1, Math.floor(py / TILE_SIZE)));
    return this.getBiomeAtTile(tx, ty);
  }

  /**
   * Determines the exact tile ID at global tile (tx, ty).
   */
  getTileAt(tx, ty) {
    // 1. Natural island ocean border
    if (this._isOceanBorder(tx, ty)) {
      return TILES.WATER;
    }

    // 2. Central Green Forest Spawn Plaza (always safe & welcoming)
    const distSpawn = Math.hypot(tx - this.centerTile, ty - this.centerTile);
    if (distSpawn <= 3.6) return TILES.STONE_PATH;

    // 3. Boss Shrines circular plazas
    for (const s of this.bossShrines) {
      const ds = Math.hypot(tx - s.tileX, ty - s.tileY);
      if (ds <= 4.6) {
        return s.biome === 'ancient_dungeon' ? TILES.DUNGEON_FLOOR : TILES.STONE_PATH;
      }
    }

    // 4. Explorer Cobblestone Roads & Stone Bridges across river!
    if (this.roadTiles.has(`${tx},${ty}`)) {
      return TILES.STONE_PATH;
    }

    // 5. Scenic Winding River
    if (this._isWindingRiver(tx, ty)) {
      const b = this.getBiomeAtTile(tx, ty);
      return b === 'snow_mountain' ? TILES.ICE : TILES.WATER;
    }

    if (distSpawn <= 8.5) return TILES.GRASS;

    const biome = this.getBiomeAtTile(tx, ty);
    const n1 = fbm2D(tx * 0.07, ty * 0.07, this.seed + 7);
    const n2 = fbm2D(tx * 0.14, ty * 0.14, this.seed + 91);

    if (biome === 'green_forest') {
      // Crystal Forest Lake south-east of spawn
      const lakeDist = Math.hypot((tx - 92) * 0.85, (ty - 85) * 1.1) + (n2 - 0.5) * 3;
      if (lakeDist < 5.2) return TILES.WATER;
      if (lakeDist < 6.4) return TILES.SAND; // gentle sandy beach around lake!
      if (n1 < 0.24) return TILES.WATER;
      if (n2 > 0.54) return TILES.FOREST_FLOOR;
      return TILES.GRASS;
    }

    if (biome === 'snow_mountain') {
      const glacier = Math.hypot(tx - 46, ty - 26) + (n2 - 0.5) * 6;
      if (glacier < 6.5 || n1 < 0.30) return TILES.ICE;
      if (n1 > 0.72) return TILES.STONE_PATH; // rocky mountain ridges
      return TILES.SNOW;
    }

    if (biome === 'desert') {
      // Iconic Lush Desert Oasis with turquoise lagoon + green grass ring!
      const oasisDist = Math.hypot((tx - 46) * 0.9, (ty - 114) * 1.1) + (n2 - 0.5) * 2.5;
      if (oasisDist < 5.4) return TILES.OASIS_WATER;
      if (oasisDist < 8.4) return TILES.GRASS;
      if (n1 < 0.20) return TILES.OASIS_WATER;
      return TILES.SAND;
    }

    if (biome === 'dark_swamp') {
      if (n1 < 0.27) return TILES.SWAMP_POISON;
      if (n1 < 0.37) return TILES.WATER;
      if (n2 > 0.64) return TILES.FOREST_FLOOR;
      return TILES.SWAMP_MUD;
    }

    // Ancient Dungeon: Realistic Fortress Ruins with grand outer perimeter, open Dragon courtyard, and varied chambers!
    const inKeep = tx >= 108 && tx <= 150 && ty >= 10 && ty <= 50;
    if (inKeep) {
      const onOuterWall = tx === 108 || tx === 150 || ty === 10 || ty === 50;
      const isMainGate = (tx === 108 && ty >= 36 && ty <= 44) || (ty === 50 && tx >= 112 && tx <= 122);
      if (onOuterWall && !isMainGate) return TILES.DUNGEON_WALL;

      // Grand Dragon Sanctum open hall around (130, 28)
      const sanctumDist = Math.hypot(tx - 130, ty - 28);
      if (sanctumDist <= 10.5) {
        if (sanctumDist >= 9.2 && !(tx >= 126 && tx <= 134 && ty > 34)) {
          return TILES.DUNGEON_WALL;
        }
        return TILES.DUNGEON_FLOOR;
      }

      // Scattered ruined pillars & chamber partitions (organic, NOT uniform + wallpaper!)
      const pillar = (tx % 7 === 0 && ty % 7 === 0 && n1 > 0.44);
      const ruinWall = (n1 < 0.27 && n2 > 0.45);
      if (pillar || ruinWall) return TILES.DUNGEON_WALL;
      if (n2 > 0.77) return TILES.DUNGEON_TRAP;
      return TILES.DUNGEON_FLOOR;
    }

    // Outer rocky badlands surrounding the Ancient Dungeon fortress
    if (n1 < 0.24) return TILES.DUNGEON_WALL;
    if (n2 > 0.68) return TILES.STONE_PATH;
    return TILES.DUNGEON_FLOOR;
  }

  isSolidTile(tx, ty) {
    const tile = this.getTileAt(tx, ty);
    return SOLID_TILES.has(tile);
  }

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

        const distSpawn = Math.hypot(tx - this.centerTile, ty - this.centerTile);
        if (
          distSpawn < 7.5 ||
          SOLID_TILES.has(tile) ||
          tile === TILES.DUNGEON_TRAP ||
          tile === TILES.SWAMP_POISON ||
          this.roadTiles.has(`${tx},${ty}`)
        ) {
          continue;
        }
        if (this._nearBossShrine(tx, ty, 6)) continue;

        const r = hash2D(tx, ty, this.seed + 313);
        const node = this._pickResourceNode(biome, tile, tx, ty, r);
        if (node) resourceNodes.push(node);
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
    return this.bossShrines.some((s) => Math.hypot(tx - s.tileX, ty - s.tileY) <= radius);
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

    if (r < 0.018) return { uid, type: 'dungeon_chest', biome, x: px, y: py, tx, ty };
    if (r < 0.036) return { uid, type: 'crystal_node', biome, x: px, y: py, tx, ty };
    if (r < 0.052) return { uid, type: 'gold_vein', biome, x: px, y: py, tx, ty };
    if (r < 0.064) return { uid, type: 'iron_vein', biome, x: px, y: py, tx, ty };
    return null;
  }

  /**
   * Produces both the 40x40 biome summary and exact 160x160 terrain encoding
   * for crisp Radar Minimap and Full World Atlas rendering.
   */
  getOverviewMap() {
    const step = 4;
    const size = Math.floor(WORLD_TILES / step);
    const biomes = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        biomes.push(this.getBiomeAtTile(x * step + 2, y * step + 2));
      }
    }

    const tileChars = new Array(WORLD_TILES * WORLD_TILES);
    for (let ty = 0; ty < WORLD_TILES; ty++) {
      for (let tx = 0; tx < WORLD_TILES; tx++) {
        tileChars[ty * WORLD_TILES + tx] = this.getTileAt(tx, ty).toString(36);
      }
    }

    return {
      size,
      step,
      biomes,
      mapTiles: WORLD_TILES,
      tilesEncoded: tileChars.join(''),
      spawn: {
        x: this.centerTile * TILE_SIZE,
        y: this.centerTile * TILE_SIZE
      },
      bossShrines: this.bossShrines.map((s) => ({
        bossType: s.bossType,
        biome: s.biome,
        name: s.name,
        x: s.tileX * TILE_SIZE,
        y: s.tileY * TILE_SIZE
      }))
    };
  }
}

module.exports = WorldGenerator;
