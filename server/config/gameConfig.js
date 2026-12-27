/**
 * Core shared gameplay constants (server authoritative).
 */
const TILE_SIZE = 32;
const CHUNK_TILES = 16;
const CHUNK_PIXEL_SIZE = TILE_SIZE * CHUNK_TILES; // 512 px
const WORLD_CHUNKS = 64; // 64x64 chunks = 1024x1024 tiles (1.05 km² • 9-Region Survival TD!)
const WORLD_TILES = WORLD_CHUNKS * CHUNK_TILES;
const WORLD_PIXEL_SIZE = WORLD_TILES * TILE_SIZE;

const BIOMES = {
  green_forest: {
    id: 'green_forest',
    name: 'Green Forest',
    difficulty: 1,
    baseTemp: 21,
    ambientColor: 0x3b7d3e,
    musicTrack: 'forest',
    description: 'Lush woodland with timber, stone, clear lakes, berries, slimes, and goblins.'
  },
  snow_mountain: {
    id: 'snow_mountain',
    name: 'Snow Mountain',
    difficulty: 2,
    baseTemp: -6,
    ambientColor: 0xdbeeff,
    musicTrack: 'snow',
    description: 'Freezing peaks rich in pine wood, coal, iron, and ice crystals.'
  },
  desert: {
    id: 'desert',
    name: 'Desert',
    difficulty: 2,
    baseTemp: 39,
    ambientColor: 0xe2c478,
    musicTrack: 'desert',
    description: 'Scorching dunes with rare gold veins, cacti, oases, scorpions, and raiders.'
  },
  dark_swamp: {
    id: 'dark_swamp',
    name: 'Dark Swamp',
    difficulty: 3,
    baseTemp: 15,
    ambientColor: 0x2f4338,
    musicTrack: 'swamp',
    description: 'Foggy wetlands filled with toxic pools, rare herbs, deadwood, and shadow creatures.'
  },
  ancient_dungeon: {
    id: 'ancient_dungeon',
    name: 'Ancient Dungeon',
    difficulty: 4,
    baseTemp: 12,
    ambientColor: 0x322b3d,
    musicTrack: 'dungeon',
    description: 'Subterranean ruins packed with traps, treasure chests, rare crystals, and the Ancient Dragon.'
  }
};

const TILES = {
  GRASS: 0,
  FOREST_FLOOR: 1,
  WATER: 2,
  SAND: 3,
  OASIS_WATER: 4,
  SNOW: 5,
  ICE: 6,
  SWAMP_MUD: 7,
  SWAMP_POISON: 8,
  DUNGEON_FLOOR: 9,
  DUNGEON_WALL: 10,
  DUNGEON_TRAP: 11,
  STONE_PATH: 12,
  MUSHROOM_TURF: 13,
  CRYSTAL_SNOW: 14,
  VOLCANIC_ROCK: 15,
  FEY_GRASS: 16
};

const SOLID_TILES = new Set([TILES.WATER, TILES.DUNGEON_WALL]);

const CHARACTER_CLASSES = {
  ranger: {
    id: 'ranger',
    name: 'Ranger',
    bonus: '+15% Move Speed, +10% Bow Damage',
    speedMult: 1.12,
    maxHpBonus: 0,
    attackBonus: 2,
    gatherBonus: 1
  },
  knight: {
    id: 'knight',
    name: 'Knight',
    bonus: '+30 Max HP, +4 Melee Damage',
    speedMult: 0.98,
    maxHpBonus: 30,
    attackBonus: 4,
    gatherBonus: 0
  },
  mage: {
    id: 'mage',
    name: 'Arcanist',
    bonus: '+25 Max Stamina, +20% XP Gain',
    speedMult: 1.03,
    maxHpBonus: 5,
    attackBonus: 3,
    gatherBonus: 1,
    xpMult: 1.2
  },
  builder: {
    id: 'builder',
    name: 'Engineer',
    bonus: '+35% Gather Power, +20% Building HP',
    speedMult: 1.0,
    maxHpBonus: 15,
    attackBonus: 1,
    gatherBonus: 4,
    buildHpMult: 1.2
  }
};

const SKIN_COLORS = [
  { id: 'zoro', name: 'Santoryu 3-Pedang', hex: '#d946ef' },
  { id: 'commando', name: 'Commando Tactical', hex: '#facc15' },
  { id: 'akatsuki', name: 'Jubah Awan Merah', hex: '#ef4444' },
  { id: 'naruto', name: 'Ninja Rasengan', hex: '#f97316' },
  { id: 'dark_knight', name: 'Dark Knight', hex: '#94a3b8' },
  { id: 'emerald', name: 'Emerald', hex: '#48c774' },
  { id: 'crimson', name: 'Crimson', hex: '#e05252' },
  { id: 'cobalt', name: 'Cobalt', hex: '#4b8bf5' },
  { id: 'amber', name: 'Amber', hex: '#f0b429' },
  { id: 'violet', name: 'Violet', hex: '#9b6ef3' },
  { id: 'slate', name: 'Silver', hex: '#a0aec0' }
];

const PLAYER_DEFAULTS = {
  BASE_MAX_HP: 100,
  BASE_MAX_STAMINA: 100,
  BASE_MAX_HUNGER: 100,
  BASE_MAX_THIRST: 100,
  BASE_SPEED: 160, // 5.0 m/sec run baseline (32px = 1m)
  SPRINT_MULTIPLIER: 1.42,
  MOUNT_SPEED: 320, // 10.0 m/sec Expedition Mount [H] (1km in ~1m 40s!)
  ANTI_CHEAT_SPEED_TOLERANCE: 1.45,
  BASE_ATTACK_DAMAGE: 10,
  MELEE_RANGE: 64,
  BOW_RANGE: 290,
  GATHER_RANGE: 76,
  BUILD_RANGE: 192,
  ATTACK_COOLDOWN_MS: 380,
  GATHER_COOLDOWN_MS: 420,
  INVENTORY_SLOTS: 24,
  HOTBAR_SLOTS: 8,
  RESPAWN_DELAY_MS: 3500
};

const WEATHER_TYPES = ['clear', 'rain', 'snow', 'sandstorm', 'fog'];

module.exports = {
  TILE_SIZE,
  CHUNK_TILES,
  CHUNK_PIXEL_SIZE,
  WORLD_CHUNKS,
  WORLD_TILES,
  WORLD_PIXEL_SIZE,
  BIOMES,
  TILES,
  SOLID_TILES,
  CHARACTER_CLASSES,
  SKIN_COLORS,
  PLAYER_DEFAULTS,
  WEATHER_TYPES
};
