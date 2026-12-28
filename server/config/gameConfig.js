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
    bonus: '+15% Move Speed, +15% Bow Damage',
    speedMult: 1.12,
    maxHpBonus: 0,
    attackBonus: 2,
    gatherBonus: 1,
    skillName: 'Volley Rain',
    skillDesc: 'Fires piercing arrows at up to 3 nearby enemies.',
    skillCdMs: 10000,
    skillColor: 0x4ade80
  },
  knight: {
    id: 'knight',
    name: 'Knight',
    bonus: '+30 Max HP, +4 Melee Damage',
    speedMult: 0.98,
    maxHpBonus: 30,
    attackBonus: 4,
    gatherBonus: 0,
    skillName: 'Whirlwind Cleave',
    skillDesc: '360° heavy steel slash hitting all surrounding foes.',
    skillCdMs: 10000,
    skillColor: 0x60a5fa
  },
  mage: {
    id: 'mage',
    name: 'Arcanist',
    bonus: '+25 Max Stamina, +20% XP Gain',
    speedMult: 1.03,
    maxHpBonus: 5,
    attackBonus: 3,
    staminaBonus: 25,
    gatherBonus: 1,
    xpMult: 1.2,
    skillName: 'Arcane Nova',
    skillDesc: 'Unleashes an expanding violet shockwave & restores Stamina.',
    skillCdMs: 11000,
    skillColor: 0xc084fc
  },
  builder: {
    id: 'builder',
    name: 'Master Builder',
    bonus: '+35% Gather Power, +20% Building HP',
    speedMult: 1.0,
    maxHpBonus: 15,
    attackBonus: 1,
    gatherBonus: 4,
    buildHpMult: 1.2,
    skillName: 'Fortress Repair',
    skillDesc: 'Repairs nearby towers & walls (+120 HP) and heals self.',
    skillCdMs: 12000,
    skillColor: 0xfb923c
  },
  samurai: {
    id: 'samurai',
    name: 'Shadow Samurai',
    bonus: '+16% Move Speed, +6 Melee Attack',
    speedMult: 1.16,
    maxHpBonus: 10,
    attackBonus: 6,
    gatherBonus: 0,
    skillName: 'Shadow Slash',
    skillDesc: 'Blazing 2.2x critical iaijutsu cross-slash burst!',
    skillCdMs: 10000,
    skillColor: 0x22d3ee
  },
  paladin: {
    id: 'paladin',
    name: 'Radiant Paladin',
    bonus: '+45 Max HP, +4 Defense, +3 Attack',
    speedMult: 0.99,
    maxHpBonus: 45,
    attackBonus: 3,
    defenseBonus: 4,
    gatherBonus: 0,
    skillName: 'Holy Sanctuary',
    skillDesc: 'Heals self & nearby allies (+45 HP) and smites foes!',
    skillCdMs: 12000,
    skillColor: 0xfde047
  },
  tamer: {
    id: 'tamer',
    name: 'Beast Tamer',
    bonus: '+14% Move Speed, +25% XP & Spirit',
    speedMult: 1.14,
    maxHpBonus: 15,
    attackBonus: 3,
    gatherBonus: 2,
    xpMult: 1.25,
    skillName: 'Wild Roar',
    skillDesc: 'Heals companion pets & blasts nearby foes with spirit shockwave.',
    skillCdMs: 11000,
    skillColor: 0xf472b6
  },
  alchemist: {
    id: 'alchemist',
    name: 'Chrono Alchemist',
    bonus: '+4 Gather Power, +25% Base HP, +20 Stamina',
    speedMult: 1.04,
    maxHpBonus: 20,
    attackBonus: 2,
    staminaBonus: 20,
    gatherBonus: 4,
    buildHpMult: 1.25,
    skillName: 'Elixir Splash',
    skillDesc: 'Cures poison, heals +40 HP & splashes toxic acid on foes.',
    skillCdMs: 12000,
    skillColor: 0x4ade80
  },
  engineer: {
    id: 'engineer',
    name: 'Dwarven Engineer',
    bonus: 'Tower Overclock (+20% Speed), +35% Base HP, +Gather',
    speedMult: 1.01,
    maxHpBonus: 25,
    attackBonus: 4,
    defenseBonus: 2,
    gatherBonus: 3,
    buildHpMult: 1.35,
    skillName: 'Overclock Surge',
    skillDesc: 'Blunderbuss blast + repairs nearby defense towers (+90 HP)!',
    skillCdMs: 11000,
    skillColor: 0xf59e0b
  },
  necromancer: {
    id: 'necromancer',
    name: 'Soul Necromancer',
    bonus: '22% Lifesteal, +5 Attack, +20 Stamina',
    speedMult: 1.05,
    maxHpBonus: 10,
    attackBonus: 5,
    staminaBonus: 20,
    lifestealPct: 0.22,
    gatherBonus: 1,
    xpMult: 1.15,
    skillName: 'Soul Harvest',
    skillDesc: 'Drains dark soul AoE from foes & heals 35% of damage dealt!',
    skillCdMs: 11000,
    skillColor: 0xa855f7
  },
  dragoon: {
    id: 'dragoon',
    name: 'Dragon Knight',
    bonus: '+25% Boss Slayer DMG, +35 Max HP, +3 DEF',
    speedMult: 1.04,
    maxHpBonus: 35,
    attackBonus: 6,
    defenseBonus: 3,
    bossDmgMult: 1.25,
    gatherBonus: 0,
    skillName: 'Dragon Dive',
    skillDesc: 'Crimson dragonflame AoE (2.2x vs Bosses) that burns foes!',
    skillCdMs: 12000,
    skillColor: 0xf97316
  },
  valkyrie: {
    id: 'valkyrie',
    name: 'Frost Valkyrie',
    bonus: '35% Frost Slow Attacks, +15% Speed, +2 DEF',
    speedMult: 1.15,
    maxHpBonus: 20,
    attackBonus: 4,
    defenseBonus: 2,
    staminaBonus: 15,
    frostSlow: 0.35,
    gatherBonus: 1,
    skillName: 'Glacial Tempest',
    skillDesc: 'Freezing storm AoE dealing damage & 60% Deep Slow for 4.5s!',
    skillCdMs: 11000,
    skillColor: 0x38bdf8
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
