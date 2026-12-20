export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;
export const TILE_SIZE = 32;
export const CHUNK_TILES = 16;
export const WORLD_CHUNKS = 10;
export const WORLD_TILES = CHUNK_TILES * WORLD_CHUNKS;
export const WORLD_PIXEL_SIZE = WORLD_TILES * TILE_SIZE;

export const SKIN_HEX = {
  emerald: '#48c774',
  crimson: '#e05252',
  cobalt: '#4b8bf5',
  amber: '#f0b429',
  violet: '#9b6ef3',
  slate: '#a0aec0'
};

export const BIOME_COLORS = {
  green_forest: '#3d8c40',
  snow_mountain: '#cfe6f7',
  desert: '#e0bd6d',
  dark_swamp: '#3a5241',
  ancient_dungeon: '#4a3d5c'
};

export const RARITY_COLORS = {
  common: '#d1d5db',
  uncommon: '#4ade80',
  rare: '#60a5fa',
  epic: '#c084fc',
  legendary: '#fbbf24'
};

export const DEFAULT_SETTINGS = {
  masterVolume: 0.55,
  bgmVolume: 0.35,
  sfxVolume: 0.75,
  muted: false,
  showMinimap: true,
  showDamageNumbers: true,
  enablePostFX: false,
  cameraZoom: 1.25
};
