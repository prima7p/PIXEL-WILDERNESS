import type { GameSettings } from './types.ts';

/**
 * Shared 3D Voxel coordinate conversion constants.
 * 1 server tile (32px) === 1.0 Three.js voxel unit!
 */
export const SERVER_TILE_PX = 32;
export const CHUNK_TILES = 16;
export const WORLD_CHUNKS = 64;
export const WORLD_TILES = CHUNK_TILES * WORLD_CHUNKS; // 1024x1024 voxels (1.05 km² • 9 Regions!)
export const WORLD_PIXEL_SIZE = WORLD_TILES * SERVER_TILE_PX; // 32768 px

export function toWorldX(serverX: number): number {
  return serverX / SERVER_TILE_PX;
}

export function toWorldZ(serverY: number): number {
  return serverY / SERVER_TILE_PX;
}

export function toServerX(worldX: number): number {
  return worldX * SERVER_TILE_PX;
}

export function toServerY(worldZ: number): number {
  return worldZ * SERVER_TILE_PX;
}

/** Escape untrusted user/server strings before inserting into HTML templates. */
export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const SKIN_HEX: Record<string, string> = {
  emerald: '#48c774',
  crimson: '#e05252',
  cobalt: '#4b8bf5',
  amber: '#f0b429',
  violet: '#9b6ef3',
  slate: '#a0aec0'
};

export const BIOME_COLORS: Record<string, string> = {
  green_forest: '#3d8c40',
  snow_mountain: '#cfe6f7',
  desert: '#e0bd6d',
  dark_swamp: '#3a5241',
  ancient_dungeon: '#4a3d5c'
};

export const BIOME_FOG_COLORS: Record<string, number> = {
  green_forest: 0x7cb8d8,
  snow_mountain: 0xcbe2f5,
  desert: 0xe6c785,
  dark_swamp: 0x2d4035,
  ancient_dungeon: 0x1a1526
};

export const RARITY_COLORS: Record<string, string> = {
  common: '#d1d5db',
  uncommon: '#4ade80',
  rare: '#60a5fa',
  epic: '#c084fc',
  legendary: '#fbbf24'
};

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.55,
  bgmVolume: 0.35,
  sfxVolume: 0.75,
  muted: false,
  showMinimap: true,
  showDamageNumbers: true,
  shadowsEnabled: true,
  uiScale: 1.0,
  vfxIntensity: 'medium',
  reducedMotion: false,
  showPerfOverlay: false
};
