const {
  TILE_SIZE,
  CHUNK_TILES,
  WORLD_TILES,
  TILES,
  SOLID_TILES
} = require('../config/gameConfig');

/**
 * Deterministic PRNG & 2D Value Noise for 1 km² (1,024 × 1,024 tiles / 64 × 64 Chunks)
 * 9-Region Split-Zone Open-World Survival Tower Defense Continent:
 *
 * - INNER SURVIVAL TD ZONE (Region R5 Heartland, 0..210m from center 512,512):
 *     • Central Base (64×64 tiles, 480..544) with 4 Main Gates (N/S/W/E)
 *     • Defensive Ring Moat River (~85m) crossed ONLY by 4 narrow Stone Bridge Chokepoints
 *     • 4 Inner Wave Portals at 195m radius (ETA ~40s — intense TD pacing, NOT 6 minutes!)
 *
 * - OUTER 8 EXPEDITION REGIONS (220m..512m from center, 1,024m side / 1,448m diagonal!):
 *     • 3×3 Grid = 9 distinct Regions (R1..R9, each ~341×341m) with clear progression Lv.1..Lv.10
 *     • 9 Fast-Travel Waystones (1 per Region, spaced ~252m apart!)
 *     • Enterable 5-building Abandoned City (R4 West), Glacial Mines (R1 NW),
 *       Ancient Desert Oasis (R7 SW), Misty Swamp Boardwalks (R6 E / R9 SE),
 *       Ancient Forest Watchtower (R8 S), and 3-Entrance Endgame Citadel (R3 NE)!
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
    this.centerTile = Math.floor(WORLD_TILES / 2); // (512, 512) on 1,024×1,024 world!
    this.baseHalfSize = 32; // 64×64 Central Survival Base compound (480..544)

    // 3×3 = 9 Macro Expedition Regions (~341×341 m each across the 1.05 km² continent!)
    this.regions = [
      { id: 'R1', gx: 0, gy: 0, name: 'Gletser & Tambang Tua', biome: 'snow_mountain', lv: 'Lv.5–7', tileX: 170, tileY: 170 },
      { id: 'R2', gx: 1, gy: 0, name: 'Pegunungan Tambang Utara', biome: 'snow_mountain', lv: 'Lv.3–5', tileX: 512, tileY: 170 },
      { id: 'R3', gx: 2, gy: 0, name: 'Zona Akhir: Benteng Naga', biome: 'ancient_dungeon', lv: 'Lv.9+', tileX: 854, tileY: 170 },
      { id: 'R4', gx: 0, gy: 1, name: 'Kota Terbengkalai', biome: 'desert', lv: 'Lv.3–5', tileX: 170, tileY: 512 },
      { id: 'R5', gx: 1, gy: 1, name: 'Heartland Markas 64×64', biome: 'green_forest', lv: 'Lv.1–4', tileX: 512, tileY: 512 },
      { id: 'R6', gx: 2, gy: 1, name: 'Rawa Berkabut & Dermaga', biome: 'dark_swamp', lv: 'Lv.5–7', tileX: 854, tileY: 512 },
      { id: 'R7', gx: 0, gy: 2, name: 'Gurun Kuno & Sunken Ruins', biome: 'desert', lv: 'Lv.6–8', tileX: 170, tileY: 854 },
      { id: 'R8', gx: 1, gy: 2, name: 'Hutan Purba & Watchtower', biome: 'green_forest', lv: 'Lv.2–4', tileX: 512, tileY: 854 },
      { id: 'R9', gx: 2, gy: 2, name: 'Hutan Rawa Terkutuk', biome: 'dark_swamp', lv: 'Lv.7–9', tileX: 854, tileY: 854 }
    ];

    // Concentric Defense & Expedition Rings around Center (512, 512)
    this.concentricRings = [
      { id: 'base', name: 'Markas Pusat (64×64)', minR: 0, maxR: 32, color: '#22c55e' },
      { id: 'chokepoint', name: 'Sungai Lingkar & 4 Chokepoint', minR: 32, maxR: 105, color: '#38bdf8' },
      { id: 'td_portals', name: 'Cincin Portal Wave TD (195m)', minR: 105, maxR: 210, color: '#ef4444' },
      { id: 'outer_1km', name: 'Zona Ekspedisi 9-Region (1 km)', minR: 210, maxR: 490, color: '#f59e0b' }
    ];

    // 4 Narrow Strategic Bridge Chokepoints across the Ring River (~85m from Base Core)
    this.chokepoints = [
      { id: 'choke_north', lane: 'N', name: 'Jembatan Chokepoint Utara', tileX: 512, tileY: 427 },
      { id: 'choke_south', lane: 'S', name: 'Jembatan Chokepoint Selatan', tileX: 512, tileY: 597 },
      { id: 'choke_west', lane: 'W', name: 'Jembatan Chokepoint Barat', tileX: 427, tileY: 512 },
      { id: 'choke_east', lane: 'E', name: 'Jembatan Chokepoint Timur', tileX: 597, tileY: 512 }
    ];

    // 4 Inner Wave Spawn Portals at 195m radius (ETA ~40s to Base — keeps TD combat punchy!)
    this.wavePortals = [
      {
        id: 'portal_north',
        lane: 'N',
        name: 'Portal Wave Utara (195m)',
        biome: 'snow_mountain',
        tileX: 512,
        tileY: 317,
        waypoints: [
          [512, 317], [496, 354], [526, 392], [512, 427], [512, 480], [512, 512]
        ]
      },
      {
        id: 'portal_south',
        lane: 'S',
        name: 'Portal Wave Selatan (195m)',
        biome: 'green_forest',
        tileX: 512,
        tileY: 707,
        waypoints: [
          [512, 707], [528, 668], [498, 632], [512, 597], [512, 544], [512, 512]
        ]
      },
      {
        id: 'portal_west',
        lane: 'W',
        name: 'Portal Wave Barat (195m)',
        biome: 'desert',
        tileX: 317,
        tileY: 512,
        waypoints: [
          [317, 512], [356, 498], [392, 526], [427, 512], [480, 512], [512, 512]
        ]
      },
      {
        id: 'portal_east',
        lane: 'E',
        name: 'Portal Wave Timur (195m)',
        biome: 'dark_swamp',
        tileX: 707,
        tileY: 512,
        waypoints: [
          [707, 512], [668, 526], [632, 498], [597, 512], [544, 512], [512, 512]
        ]
      }
    ];

    // 9 Fast-Travel Waystones (1 per Region, spaced ~240–295m apart across the 1 km² world!)
    this.waystones = [
      { id: 'shelter_center', region: 'R5', name: 'R5 · Markas Pusat (64×64)', biome: 'green_forest', kind: 'shelter', tileX: 512, tileY: 512 },
      { id: 'mountain_outpost', region: 'R2', name: 'R2 · Pondok Tambang Utara', biome: 'snow_mountain', kind: 'mountain', tileX: 512, tileY: 260 },
      { id: 'forest_watchtower', region: 'R8', name: 'R8 · Pos Pengamatan Selatan', biome: 'green_forest', kind: 'watchtower', tileX: 512, tileY: 764 },
      { id: 'city_warehouse', region: 'R4', name: 'R4 · Gudang Kota Barat', biome: 'desert', kind: 'city', tileX: 260, tileY: 512 },
      { id: 'swamp_pier', region: 'R6', name: 'R6 · Dermaga Rawa Timur', biome: 'dark_swamp', kind: 'swamp', tileX: 764, tileY: 512 },
      { id: 'glacier_mine', region: 'R1', name: 'R1 · Tambang Gletser (NW)', biome: 'snow_mountain', kind: 'mountain', tileX: 220, tileY: 220 },
      { id: 'citadel_gate', region: 'R3', name: 'R3 · Gerbang Zona Akhir (NE)', biome: 'ancient_dungeon', kind: 'endgame', tileX: 768, tileY: 256 },
      { id: 'desert_oasis', region: 'R7', name: 'R7 · Oasis Gurun Kuno (SW)', biome: 'desert', kind: 'city', tileX: 220, tileY: 804 },
      { id: 'blighted_sanctum', region: 'R9', name: 'R9 · Pos Rawa Terkutuk (SE)', biome: 'dark_swamp', kind: 'swamp', tileX: 804, tileY: 804 }
    ];

    // 5 Colossal Outer-Rim Boss Shrines (390m to 486m away — genuine 1 km Mount Expeditions!)
    this.bossShrines = [
      { bossType: 'forest_guardian', biome: 'green_forest', tileX: 472, tileY: 900, name: 'Ancient Grove Sanctum (R8)' },
      { bossType: 'frost_king', biome: 'snow_mountain', tileX: 168, tileY: 168, name: 'Frozen Crown Peak (R1)' },
      { bossType: 'desert_colossus', biome: 'desert', tileX: 168, tileY: 856, name: 'Sunken Ruins Citadel (R7)' },
      { bossType: 'swamp_abomination', biome: 'dark_swamp', tileX: 856, tileY: 856, name: 'Blighted Bog Heart (R9)' },
      { bossType: 'ancient_dragon', biome: 'ancient_dungeon', tileX: 856, tileY: 176, name: 'Dragon Sanctum Complex (R3)' }
    ];

    // 4 Rare Fantasy Sub-Biomes embedded in the outer 1 km² regions (inspired by Fantasy Biomes!)
    this.subBiomes = [
      { id: 'feygrove', name: 'Feygrove Sakura', icon: '🌸', color: '#f472b6', tileX: 548, tileY: 830, radius: 68 },
      { id: 'mushroom_forest', name: 'Mushroom Forest', icon: '🍄', color: '#c084fc', tileX: 836, tileY: 650, radius: 66 },
      { id: 'crystal_forest', name: 'Crystal Forest', icon: '💎', color: '#38bdf8', tileX: 325, tileY: 178, radius: 66 },
      { id: 'firelands', name: 'Firelands Wastes', icon: '🔥', color: '#f97316', tileX: 734, tileY: 168, radius: 62 }
    ];

    // 5 Enterable Ruined Buildings & Warehouses in R4 Abandoned City (252m West!)
    this.cityBuildings = [
      { x1: 230, y1: 482, x2: 246, y2: 496, doorSide: 'south', name: 'Warehouse North' },
      { x1: 268, y1: 480, x2: 284, y2: 494, doorSide: 'west', name: 'Abandoned Armory' },
      { x1: 228, y1: 526, x2: 244, y2: 540, doorSide: 'east', name: 'Supply Depot' },
      { x1: 268, y1: 526, x2: 284, y2: 540, doorSide: 'north', name: 'Ruined Hall' },
      { x1: 248, y1: 548, x2: 264, y2: 560, doorSide: 'north', name: 'Outpost Bunker' }
    ];

    // Roadblocks in R4 Abandoned City forcing exploration through side alleys
    this.cityRoadblocks = new Set([
      '256,498', '257,498', '258,498',
      '259,534', '260,534', '261,534'
    ]);

    // Precompute all 4 Inner Invasion Highways + Outer 9-Region Continental Mount Roads + 3 Endgame Approaches!
    this.roadTiles = new Set();

    // 1. Inner 4 Invasion Highways (Wave Portals 195m -> Chokepoints 85m -> Base Gates 32m)
    for (let pIdx = 0; pIdx < this.wavePortals.length; pIdx++) {
      const portal = this.wavePortals[pIdx];
      const wps = portal.waypoints;
      const width = portal.lane === 'E' ? 1 : 2;
      for (let i = 0; i < wps.length - 1; i++) {
        this._carveRoad(wps[i][0], wps[i][1], wps[i + 1][0], wps[i + 1][1], 10 + pIdx * 10 + i, width, 6);
      }
    }

    // 2. Outer Continental Mount Highways connecting R5 -> R2, R4, R6, R8 -> Corner Regions R1, R3, R7, R9!
    this._carveRoad(512, 317, 512, 260, 51, 2, 8);  // N Portal -> R2 Mountain Outpost
    this._carveRoad(512, 707, 512, 764, 52, 2, 8);  // S Portal -> R8 Forest Watchtower
    this._carveRoad(317, 512, 260, 512, 53, 2, 8);  // W Portal -> R4 City Warehouse
    this._carveRoad(707, 512, 764, 512, 54, 1, 6);  // E Portal -> R6 Swamp Pier

    // Outer Ring Road linking all 8 Expedition Regions (perfect for 10 m/s Mount cruising!)
    this._carveRoad(512, 260, 220, 220, 61, 1, 18); // R2 -> R1 Glacier Mine
    this._carveRoad(220, 220, 168, 168, 62, 1, 8);  // R1 -> Frost King Peak
    this._carveRoad(260, 512, 220, 220, 63, 1, 16); // R4 -> R1 Glacier Mine
    this._carveRoad(260, 512, 220, 804, 64, 1, 18); // R4 -> R7 Desert Oasis
    this._carveRoad(220, 804, 168, 856, 65, 1, 8);  // R7 -> Desert Colossus
    this._carveRoad(512, 764, 220, 804, 66, 1, 16); // R8 -> R7 Desert Oasis
    this._carveRoad(512, 764, 472, 900, 67, 1, 10); // R8 -> Forest Guardian
    this._carveRoad(512, 764, 804, 804, 68, 0, 16); // R8 -> R9 Swamp Sanctum
    this._carveRoad(764, 512, 804, 804, 69, 0, 16); // R6 -> R9 Swamp Sanctum
    this._carveRoad(804, 804, 856, 856, 70, 0, 8);  // R9 -> Swamp Abomination

    // 3 Strategic Approaches to the Colossal R3 NE Endgame Citadel (788..912, 112..236)!
    this._carveRoad(512, 260, 768, 256, 71, 1, 16); // R2 -> R3 Citadel Gate
    this._carveRoad(764, 512, 768, 256, 72, 0, 16); // R6 -> R3 Citadel Gate
    this._carveRoad(768, 256, 796, 176, 73, 1, 6);  // Entrance #1: Citadel Gate -> West Front Gate (788, 176)
    this._carveRoad(512, 260, 690, 118, 74, 0, 14); // Entrance #2: Mountain Mine Secret Trail -> North Tunnel
    this._carveRoad(690, 118, 844, 112, 75, 0, 8);  // North Tunnel Breach (844, 112)
    this._carveRoad(764, 512, 882, 340, 76, 0, 14); // Entrance #3: Hidden Swamp Boardwalk -> South Breach
    this._carveRoad(882, 340, 868, 236, 77, 0, 8);  // South Ruins Breach (868, 236)
  }

  _carveRoad(x0, y0, x1, y1, salt, extraWidth = 1, swayAmp = 10) {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.ceil(dist * 2.0);
    const perpX = -(y1 - y0) / Math.max(1, dist);
    const perpY = (x1 - x0) / Math.max(1, dist);
    const halfLo = -Math.floor(extraWidth / 2);
    const halfHi = Math.ceil(extraWidth / 2);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sway = Math.sin(t * Math.PI) * (fbm2D(t * 3.2, salt * 2.1, this.seed + 409) - 0.5) * swayAmp;
      const rx = Math.round(x0 + (x1 - x0) * t + perpX * sway);
      const ry = Math.round(y0 + (y1 - y0) * t + perpY * sway);
      for (let dy = halfLo; dy <= halfHi; dy++) {
        for (let dx = halfLo; dx <= halfHi; dx++) {
          this.roadTiles.add(`${rx + dx},${ry + dy}`);
        }
      }
    }
  }

  _isOceanBorder(tx, ty) {
    const nx = (tx - this.centerTile) / (WORLD_TILES * 0.5);
    const ny = (ty - this.centerTile) / (WORLD_TILES * 0.5);
    const edgeDist = Math.max(Math.abs(nx), Math.abs(ny)) * 0.72 + Math.hypot(nx, ny) * 0.28;
    const coastNoise = (fbm2D(tx * 0.015, ty * 0.015, this.seed + 701) - 0.5) * 0.11;
    return edgeDist + coastNoise > 0.96 || tx <= 5 || ty <= 5 || tx >= WORLD_TILES - 6 || ty >= WORLD_TILES - 6;
  }

  /**
   * Circular Defensive Ring Moat River (~85m around the 64x64 Central Base),
   * funneling all 4 Wave Portal assaults through the 4 narrow Bridge Chokepoints!
   */
  _isRingMoatRiver(tx, ty) {
    const dx = tx - this.centerTile;
    const dy = ty - this.centerTile;
    const r = Math.hypot(dx, dy);
    const warp = (fbm2D(tx * 0.032, ty * 0.032, this.seed + 511) - 0.5) * 8.5;
    return Math.abs(r + warp - 85) < 3.4;
  }

  getBiomeAtTile(tx, ty) {
    const cx = this.centerTile;
    const cy = this.centerTile;
    const dist = Math.hypot(tx - cx, ty - cy);

    // Inner Heartland R5 (0..145m around Base Core) is always lush Green Forest!
    if (Math.abs(tx - cx) <= 44 && Math.abs(ty - cy) <= 44) {
      return 'green_forest';
    }
    if (dist < 138 + (fbm2D(tx * 0.018, ty * 0.018, this.seed + 19) - 0.5) * 24) {
      return 'green_forest';
    }

    // Colossal R3 Endgame Citadel Complex in North-East corner (~360..500m away!)
    const dungeonDist =
      Math.hypot((tx - 852) * 0.88, (ty - 178) * 0.90) +
      (fbm2D(tx * 0.016, ty * 0.016, this.seed + 307) - 0.5) * 38;
    if (dungeonDist < 170) {
      return 'ancient_dungeon';
    }

    // Organic 3x3 Region mapping across the remaining 7 outer regions!
    const wx = tx + (fbm2D(tx * 0.008, ty * 0.008, this.seed + 17) - 0.5) * 76;
    const wy = ty + (fbm2D(tx * 0.008, ty * 0.008, this.seed + 53) - 0.5) * 76;
    const rx = wx < 341 ? 0 : wx < 683 ? 1 : 2;
    const ry = wy < 341 ? 0 : wy < 683 ? 1 : 2;

    if (ry === 0 && rx <= 1) return 'snow_mountain'; // R1 Glacier (NW) & R2 Mountain Mines (N)
    if (ry === 0 && rx === 2) return 'ancient_dungeon'; // R3 Endgame Citadel (NE)
    if (rx === 0 && ry >= 1) return 'desert';        // R4 Abandoned City (W) & R7 Ancient Desert (SW)
    if (rx === 2 && ry >= 1) return 'dark_swamp';    // R6 Misty Swamp (E) & R9 Cursed Bog (SE)
    return 'green_forest';                            // R8 Ancient Forest & Watchtower (S)
  }

  getSubBiomeAtTile(tx, ty) {
    for (const sb of this.subBiomes) {
      const d = Math.hypot(tx - sb.tileX, ty - sb.tileY);
      if (d > sb.radius + 16) continue;
      const warp = (fbm2D(tx * 0.035, ty * 0.035, this.seed + 823) - 0.5) * 26;
      if (d + warp <= sb.radius) return sb.id;
    }
    return null;
  }

  getBiomeAtPixel(px, py) {
    const tx = Math.max(0, Math.min(WORLD_TILES - 1, Math.floor(px / TILE_SIZE)));
    const ty = Math.max(0, Math.min(WORLD_TILES - 1, Math.floor(py / TILE_SIZE)));
    return this.getBiomeAtTile(tx, ty);
  }

  _getAbandonedCityTile(tx, ty) {
    if (tx < 220 || tx > 294 || ty < 472 || ty > 568) return null;

    if (this.cityRoadblocks.has(`${tx},${ty}`)) return TILES.DUNGEON_WALL;

    for (const b of this.cityBuildings) {
      if (tx >= b.x1 && tx <= b.x2 && ty >= b.y1 && ty <= b.y2) {
        const onEdge = tx === b.x1 || tx === b.x2 || ty === b.y1 || ty === b.y2;
        if (!onEdge) return TILES.STONE_PATH;
        const midX = Math.floor((b.x1 + b.x2) / 2);
        const midY = Math.floor((b.y1 + b.y2) / 2);
        const isDoor =
          (b.doorSide === 'north' && ty === b.y1 && Math.abs(tx - midX) <= 1) ||
          (b.doorSide === 'south' && ty === b.y2 && Math.abs(tx - midX) <= 1) ||
          (b.doorSide === 'west' && tx === b.x1 && Math.abs(ty - midY) <= 1) ||
          (b.doorSide === 'east' && tx === b.x2 && Math.abs(ty - midY) <= 1);
        return isDoor ? TILES.STONE_PATH : TILES.DUNGEON_WALL;
      }
    }

    if (Math.abs(tx - 258) <= 2 || Math.abs(ty - 512) <= 2) return TILES.STONE_PATH;
    return null;
  }

  getTileAt(tx, ty) {
    if (this._isOceanBorder(tx, ty)) return TILES.WATER;

    const cx = this.centerTile;
    const cy = this.centerTile;
    const adx = Math.abs(tx - cx);
    const ady = Math.abs(ty - cy);

    // 1. RING 0: 64×64 Central Survival Base Compound (480..544)
    const distSpawn = Math.hypot(tx - cx, ty - cy);
    if (distSpawn <= 7.0) return TILES.STONE_PATH;
    if (adx <= this.baseHalfSize && ady <= this.baseHalfSize) {
      if (adx <= 2 || ady <= 2) return TILES.STONE_PATH;
      if (adx === this.baseHalfSize || ady === this.baseHalfSize) return TILES.STONE_PATH;
      return TILES.GRASS;
    }

    // 2. 4 Narrow Bridge Chokepoints (5 tiles wide) across the Ring River
    for (const ch of this.chokepoints) {
      const dx = Math.abs(tx - ch.tileX);
      const dy = Math.abs(ty - ch.tileY);
      if ((ch.lane === 'N' || ch.lane === 'S') && dx <= 2 && dy <= 10) return TILES.STONE_PATH;
      if ((ch.lane === 'W' || ch.lane === 'E') && dy <= 2 && dx <= 10) return TILES.STONE_PATH;
    }

    // 3. 4 Inner Wave Portal Arenas (195m radius)
    for (const p of this.wavePortals) {
      if (Math.hypot(tx - p.tileX, ty - p.tileY) <= 6.2) return TILES.DUNGEON_FLOOR;
    }

    // 4. 9 Regional Waystone Plazas
    for (const w of this.waystones) {
      if (Math.hypot(tx - w.tileX, ty - w.tileY) <= 4.8) {
        return w.biome === 'ancient_dungeon' ? TILES.DUNGEON_FLOOR : TILES.STONE_PATH;
      }
    }

    // 5. 5 Outer Boss Shrine Arenas
    for (const s of this.bossShrines) {
      if (Math.hypot(tx - s.tileX, ty - s.tileY) <= 6.5) {
        return s.biome === 'ancient_dungeon' ? TILES.DUNGEON_FLOOR : TILES.STONE_PATH;
      }
    }

    // 6. R4 Abandoned Ruined City Buildings, Warehouses & Roadblocks
    const cityTile = this._getAbandonedCityTile(tx, ty);
    if (cityTile !== null) return cityTile;

    // 7. Continental Mount Roads, Inner Wave Highways & 3 Endgame Approaches
    if (this.roadTiles.has(`${tx},${ty}`)) return TILES.STONE_PATH;

    // 8. Circular Defensive Ring Moat River (~85m)
    if (this._isRingMoatRiver(tx, ty)) return TILES.WATER;

    const biome = this.getBiomeAtTile(tx, ty);
    const subBiome = this.getSubBiomeAtTile(tx, ty);
    const n1 = fbm2D(tx * 0.032, ty * 0.032, this.seed + 7);
    const n2 = fbm2D(tx * 0.075, ty * 0.075, this.seed + 91);

    // 8b. 4 Rare Fantasy Sub-Biomes (preserves roads, bridges, portals, & Citadel Keep!)
    const inKeepZone = tx >= 788 && tx <= 912 && ty >= 112 && ty <= 236;
    if (subBiome && !inKeepZone) {
      if (subBiome === 'feygrove') {
        if (n1 < 0.16) return TILES.OASIS_WATER;
        return n2 > 0.34 ? TILES.FEY_GRASS : TILES.GRASS;
      }
      if (subBiome === 'mushroom_forest') {
        if (n1 < 0.22) return TILES.SWAMP_POISON;
        return TILES.MUSHROOM_TURF;
      }
      if (subBiome === 'crystal_forest') {
        if (n1 < 0.24) return TILES.ICE;
        return TILES.CRYSTAL_SNOW;
      }
      if (subBiome === 'firelands') {
        return TILES.VOLCANIC_ROCK;
      }
    }

    if (biome === 'green_forest') {
      if (distSpawn > 115 && n1 < 0.21) return TILES.WATER;
      if (n2 > 0.54) return TILES.FOREST_FLOOR;
      return TILES.GRASS;
    }

    if (biome === 'snow_mountain') {
      if (n1 < 0.27) return TILES.ICE;
      if (n1 > 0.71) return TILES.STONE_PATH;
      return TILES.SNOW;
    }

    if (biome === 'desert') {
      const oasisDist = Math.hypot((tx - 246) * 0.9, (ty - 772) * 1.1) + (n2 - 0.5) * 8;
      if (oasisDist < 15.0) return TILES.OASIS_WATER;
      if (oasisDist < 22.0) return TILES.GRASS;
      if (n1 < 0.17) return TILES.OASIS_WATER;
      return TILES.SAND;
    }

    if (biome === 'dark_swamp') {
      if (n1 < 0.31) return TILES.SWAMP_POISON;
      if (n1 < 0.40) return TILES.WATER;
      if (n2 > 0.63) return TILES.FOREST_FLOOR;
      return TILES.SWAMP_MUD;
    }

    // R3 NE Colossal Endgame Citadel (788..912, 112..236) with 3 Strategic Entrances!
    const inKeep = tx >= 788 && tx <= 912 && ty >= 112 && ty <= 236;
    if (inKeep) {
      const onOuterWall = tx === 788 || tx === 912 || ty === 112 || ty === 236;
      const isWestGate = tx === 788 && ty >= 170 && ty <= 182;    // Entrance #1: Main Front Gate
      const isNorthTunnel = ty === 112 && tx >= 838 && tx <= 850; // Entrance #2: Mountain Mine Tunnel
      const isSouthBreach = ty === 236 && tx >= 862 && tx <= 874; // Entrance #3: Swamp Ruins Breach
      if (onOuterWall && !isWestGate && !isNorthTunnel && !isSouthBreach) {
        return TILES.DUNGEON_WALL;
      }

      const sanctumDist = Math.hypot(tx - 856, ty - 176);
      if (sanctumDist <= 20.0) {
        const isSanctumDoor =
          (Math.abs(tx - 856) <= 5 && ty > 188) ||
          (Math.abs(ty - 176) <= 5 && tx < 842);
        if (sanctumDist >= 18.0 && !isSanctumDoor) return TILES.DUNGEON_WALL;
        return TILES.DUNGEON_FLOOR;
      }

      const pillar = tx % 10 === 0 && ty % 10 === 0 && n1 > 0.42;
      const ruinWall = n1 < 0.24 && n2 > 0.49;
      if (pillar || ruinWall) return TILES.DUNGEON_WALL;
      if (n2 > 0.78) return TILES.DUNGEON_TRAP;
      return TILES.DUNGEON_FLOOR;
    }

    if (n1 < 0.22) return TILES.DUNGEON_WALL;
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

        if (!SOLID_TILES.has(tile) && tile !== TILES.OASIS_WATER && tile !== TILES.SWAMP_POISON) {
          const node = this._pickResourceNode(tx, ty, tile, biome);
          if (node) resourceNodes.push(node);
        }
      }
    }

    let dominantBiome = 'green_forest';
    let bestCount = -1;
    for (const [b, c] of Object.entries(biomeCounts)) {
      if (c > bestCount) {
        bestCount = c;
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

  _nearLandmark(tx, ty) {
    for (const w of this.waystones) {
      if (Math.hypot(tx - w.tileX, ty - w.tileY) < 6) return true;
    }
    for (const p of this.wavePortals) {
      if (Math.hypot(tx - p.tileX, ty - p.tileY) < 7) return true;
    }
    for (const s of this.bossShrines) {
      if (Math.hypot(tx - s.tileX, ty - s.tileY) < 7) return true;
    }
    return false;
  }

  _pickResourceNode(tx, ty, tile, biome) {
    const cx = this.centerTile;
    const cy = this.centerTile;
    const distSpawn = Math.hypot(tx - cx, ty - cy);

    if (distSpawn < 11) return null;
    if (this._nearLandmark(tx, ty)) return null;

    for (const b of this.cityBuildings) {
      const midX = Math.floor((b.x1 + b.x2) / 2);
      const midY = Math.floor((b.y1 + b.y2) / 2);
      if (tx === midX && ty === midY) {
        return {
          uid: `res_${tx}_${ty}`,
          type: 'dungeon_chest',
          biome,
          x: tx * TILE_SIZE + TILE_SIZE / 2,
          y: ty * TILE_SIZE + TILE_SIZE / 2,
          tx,
          ty
        };
      }
    }

    if (tile === TILES.STONE_PATH || tile === TILES.DUNGEON_TRAP) return null;

    const inCentralBase = Math.abs(tx - cx) <= this.baseHalfSize && Math.abs(ty - cy) <= this.baseHalfSize;
    const r = hash2D(tx, ty, this.seed + 999);
    const uid = `res_${tx}_${ty}`;
    const px = tx * TILE_SIZE + TILE_SIZE / 2;
    const py = ty * TILE_SIZE + TILE_SIZE / 2;

    if (inCentralBase) {
      if (r < 0.010) return { uid, type: 'tree', biome, x: px, y: py, tx, ty };
      if (r < 0.015) return { uid, type: 'apple_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.022) return { uid, type: 'mossy_boulder', biome, x: px, y: py, tx, ty };
      if (r < 0.028) return { uid, type: 'berry_bush', biome, x: px, y: py, tx, ty };
      if (r < 0.034) return { uid, type: 'herb_patch', biome, x: px, y: py, tx, ty };
      return null;
    }

    // Sub-Biome signature flora & deep mountain rare mineral spawns!
    if (tile === TILES.FEY_GRASS) {
      if (r < 0.068) return { uid, type: 'sakura_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.095) return { uid, type: 'apple_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.128) return { uid, type: 'herb_patch', biome, x: px, y: py, tx, ty };
      if (r < 0.148) return { uid, type: 'mossy_boulder', biome, x: px, y: py, tx, ty };
      if (r < 0.160) return { uid, type: 'hollow_log', biome, x: px, y: py, tx, ty };
      return null;
    }
    if (tile === TILES.MUSHROOM_TURF) {
      if (r < 0.076) return { uid, type: 'giant_mushroom', biome, x: px, y: py, tx, ty };
      if (r < 0.104) return { uid, type: 'willow_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.126) return { uid, type: 'hollow_log', biome, x: px, y: py, tx, ty };
      if (r < 0.145) return { uid, type: 'crystal_node', biome, x: px, y: py, tx, ty };
      if (r < 0.162) return { uid, type: 'herb_patch', biome, x: px, y: py, tx, ty };
      return null;
    }
    if (tile === TILES.CRYSTAL_SNOW) {
      if (r < 0.056) return { uid, type: 'mythril_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.096) return { uid, type: 'crystal_node', biome, x: px, y: py, tx, ty };
      if (r < 0.130) return { uid, type: 'pine_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.150) return { uid, type: 'iron_vein', biome, x: px, y: py, tx, ty };
      return null;
    }
    if (tile === TILES.VOLCANIC_ROCK) {
      if (r < 0.062) return { uid, type: 'obsidian_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.092) return { uid, type: 'gold_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.118) return { uid, type: 'coal_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.134) return { uid, type: 'herb_patch', biome, x: px, y: py, tx, ty };
      if (r < 0.144) return { uid, type: 'dungeon_chest', biome, x: px, y: py, tx, ty };
      return null;
    }

    if (biome === 'green_forest') {
      if (r < 0.038) return { uid, type: 'tree', biome, x: px, y: py, tx, ty };
      if (r < 0.054) return { uid, type: 'autumn_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.066) return { uid, type: 'apple_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.076) return { uid, type: 'sakura_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.084) return { uid, type: 'willow_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.104) return { uid, type: 'mossy_boulder', biome, x: px, y: py, tx, ty };
      if (r < 0.116) return { uid, type: 'rock', biome, x: px, y: py, tx, ty };
      if (r < 0.126) return { uid, type: 'hollow_log', biome, x: px, y: py, tx, ty };
      if (r < 0.140) return { uid, type: 'berry_bush', biome, x: px, y: py, tx, ty };
      if (r < 0.152) return { uid, type: 'herb_patch', biome, x: px, y: py, tx, ty };
      if (r < 0.162) return { uid, type: 'fiber_bush', biome, x: px, y: py, tx, ty };
      if (r < 0.170) return { uid, type: 'coal_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.178) return { uid, type: 'iron_vein', biome, x: px, y: py, tx, ty };
      return null;
    }

    if (biome === 'snow_mountain') {
      if (r < 0.048) return { uid, type: 'pine_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.088) return { uid, type: 'iron_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.108) return { uid, type: 'mythril_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.132) return { uid, type: 'coal_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.150) return { uid, type: 'rock', biome, x: px, y: py, tx, ty };
      if (r < 0.166) return { uid, type: 'crystal_node', biome, x: px, y: py, tx, ty };
      return null;
    }

    if (biome === 'desert') {
      if (r < 0.036) return { uid, type: 'cactus', biome, x: px, y: py, tx, ty };
      if (r < 0.074) return { uid, type: 'gold_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.096) return { uid, type: 'desert_rock', biome, x: px, y: py, tx, ty };
      if (r < 0.114) return { uid, type: 'iron_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.124) return { uid, type: 'herb_patch', biome, x: px, y: py, tx, ty };
      if (r < 0.132) return { uid, type: 'dungeon_chest', biome, x: px, y: py, tx, ty };
      return null;
    }

    if (biome === 'dark_swamp') {
      if (r < 0.036) return { uid, type: 'dead_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.056) return { uid, type: 'willow_tree', biome, x: px, y: py, tx, ty };
      if (r < 0.072) return { uid, type: 'giant_mushroom', biome, x: px, y: py, tx, ty };
      if (r < 0.084) return { uid, type: 'hollow_log', biome, x: px, y: py, tx, ty };
      if (r < 0.104) return { uid, type: 'coal_vein', biome, x: px, y: py, tx, ty };
      if (r < 0.122) return { uid, type: 'crystal_node', biome, x: px, y: py, tx, ty };
      if (r < 0.134) return { uid, type: 'fiber_bush', biome, x: px, y: py, tx, ty };
      if (r < 0.144) return { uid, type: 'berry_bush', biome, x: px, y: py, tx, ty };
      return null;
    }

    if (r < 0.018) return { uid, type: 'dungeon_chest', biome, x: px, y: py, tx, ty };
    if (r < 0.034) return { uid, type: 'obsidian_vein', biome, x: px, y: py, tx, ty };
    if (r < 0.048) return { uid, type: 'crystal_node', biome, x: px, y: py, tx, ty };
    if (r < 0.062) return { uid, type: 'gold_vein', biome, x: px, y: py, tx, ty };
    if (r < 0.074) return { uid, type: 'iron_vein', biome, x: px, y: py, tx, ty };
    return null;
  }

  /**
   * Produces a super-lightweight 128×128 (step=8) overview & terrain map of the 1,024×1,024 (1 km²)
   * continent (~16 KB payload!), plus 9 Regions, 4 Concentric Rings, 4 Chokepoints, 4 Wave Portals,
   * 9 Waystones, and 5 Boss Shrines!
   */
  getOverviewMap() {
    const step = 8; // 1024 / 8 = 128×128 crisp cartographic grid (~16 KB!)
    const size = Math.floor(WORLD_TILES / step);
    const biomes = new Array(size * size);
    const tileIds = new Array(size * size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const tx = x * step + 4;
        const ty = y * step + 4;
        const idx = y * size + x;
        biomes[idx] = this.getBiomeAtTile(tx, ty);
        tileIds[idx] = this.getTileAt(tx, ty);
      }
    }

    const stampTile = (tx, ty, tileId) => {
      const ox = Math.floor(tx / step);
      const oy = Math.floor(ty / step);
      if (ox >= 0 && oy >= 0 && ox < size && oy < size) {
        tileIds[oy * size + ox] = tileId;
      }
    };

    // Preserve thin strategic features so step=8 sampling NEVER skips the circular Ring Moat River,
    // 64x64 Central Base cross/perimeter roads, 4 bridge chokepoints, or Continental Mount Roads!
    const cx = this.centerTile;
    const cy = this.centerTile;
    for (let ty = cy - 98; ty <= cy + 98; ty += 2) {
      for (let tx = cx - 98; tx <= cx + 98; tx += 2) {
        if (this._isRingMoatRiver(tx, ty)) {
          stampTile(tx, ty, TILES.WATER);
        }
      }
    }

    // Stamp Central 64x64 Base 4-way cross roads & perimeter ring road
    for (let d = -this.baseHalfSize; d <= this.baseHalfSize; d += 2) {
      stampTile(cx + d, cy, TILES.STONE_PATH);
      stampTile(cx, cy + d, TILES.STONE_PATH);
      stampTile(cx + d, cy - this.baseHalfSize, TILES.STONE_PATH);
      stampTile(cx + d, cy + this.baseHalfSize, TILES.STONE_PATH);
      stampTile(cx - this.baseHalfSize, cy + d, TILES.STONE_PATH);
      stampTile(cx + this.baseHalfSize, cy + d, TILES.STONE_PATH);
    }

    // Stamp all 4 narrow Bridge Chokepoints over the Ring River
    for (const ch of this.chokepoints) {
      for (let d = -10; d <= 10; d += 2) {
        if (ch.lane === 'N' || ch.lane === 'S') stampTile(ch.tileX, ch.tileY + d, TILES.STONE_PATH);
        else stampTile(ch.tileX + d, ch.tileY, TILES.STONE_PATH);
      }
    }

    // Stamp EVERY carved Invasion Highway & Continental Mount Road in O(|roadTiles|) (~1ms!)
    for (const key of this.roadTiles) {
      const comma = key.indexOf(',');
      const tx = Number(key.slice(0, comma));
      const ty = Number(key.slice(comma + 1));
      stampTile(tx, ty, TILES.STONE_PATH);
    }

    const tileChars = tileIds.map((t) => t.toString(36));

    return {
      size,
      step,
      biomes,
      mapTiles: WORLD_TILES,
      terrainSize: size,
      tilesEncoded: tileChars.join(''),
      baseHalfTiles: this.baseHalfSize,
      concentricRings: this.concentricRings,
      regions: this.regions.map((r) => ({
        id: r.id,
        gx: r.gx,
        gy: r.gy,
        name: r.name,
        biome: r.biome,
        lv: r.lv,
        x: r.tileX * TILE_SIZE,
        y: r.tileY * TILE_SIZE
      })),
      spawn: {
        x: this.centerTile * TILE_SIZE,
        y: this.centerTile * TILE_SIZE
      },
      chokepoints: this.chokepoints.map((c) => ({
        id: c.id,
        lane: c.lane,
        name: c.name,
        x: c.tileX * TILE_SIZE,
        y: c.tileY * TILE_SIZE
      })),
      wavePortals: this.wavePortals.map((p) => ({
        id: p.id,
        lane: p.lane,
        name: p.name,
        biome: p.biome,
        x: p.tileX * TILE_SIZE,
        y: p.tileY * TILE_SIZE,
        waypoints: p.waypoints.map(([wx, wy]) => ({ x: wx * TILE_SIZE, y: wy * TILE_SIZE }))
      })),
      waystones: this.waystones.map((w) => ({
        id: w.id,
        region: w.region,
        name: w.name,
        biome: w.biome,
        kind: w.kind,
        x: w.tileX * TILE_SIZE,
        y: w.tileY * TILE_SIZE
      })),
      bossShrines: this.bossShrines.map((s) => ({
        bossType: s.bossType,
        biome: s.biome,
        name: s.name,
        x: s.tileX * TILE_SIZE,
        y: s.tileY * TILE_SIZE
      })),
      subBiomes: this.subBiomes.map((sb) => ({
        id: sb.id,
        name: sb.name,
        icon: sb.icon,
        color: sb.color,
        radius: sb.radius,
        x: sb.tileX * TILE_SIZE,
        y: sb.tileY * TILE_SIZE
      }))
    };
  }
}

module.exports = WorldGenerator;
