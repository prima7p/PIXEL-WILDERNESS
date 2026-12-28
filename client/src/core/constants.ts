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

export interface HeroCostumeDef {
  id: string;
  name: string;
  shortName: string;
  badge: string;
  accent: string;
  sheetUrl: string;
  gifUrl: string;
  frames: number;
  rows: number;
  worldScale: number;
  bustCrop: [number, number, number, number]; // [sx, sy, sw, sh] in 96x96 frame 0 for HUD avatar
}

export const HERO_COSTUMES: readonly HeroCostumeDef[] = [
  {
    id: 'zoro',
    name: 'Santoryu 3-Pedang',
    shortName: 'Santoryu',
    badge: '⚔ 3-SWORD',
    accent: '#e879f9',
    sheetUrl: '/assets/sprites/hero_zoro_sheet.png?v=3',
    gifUrl: '/assets/sprites/hero_zoro_idle.gif?v=3',
    frames: 8,
    rows: 3,
    worldScale: 2.35,
    bustCrop: [28, 22, 42, 42]
  },
  {
    id: 'commando',
    name: 'Commando Tactical',
    shortName: 'Commando',
    badge: '🔫 TACTICAL',
    accent: '#facc15',
    sheetUrl: '/assets/sprites/hero_commando_sheet.png?v=3',
    gifUrl: '/assets/sprites/hero_commando_idle.gif?v=3',
    frames: 8,
    rows: 3,
    worldScale: 2.15,
    bustCrop: [24, 14, 48, 48]
  },
  {
    id: 'akatsuki',
    name: 'Jubah Awan Merah',
    shortName: 'Awan Merah',
    badge: '☁ SHINOBI',
    accent: '#ef4444',
    sheetUrl: '/assets/sprites/hero_akatsuki_sheet.png?v=3',
    gifUrl: '/assets/sprites/hero_akatsuki_idle.gif?v=3',
    frames: 8,
    rows: 3,
    worldScale: 2.25,
    bustCrop: [28, 12, 40, 40]
  },
  {
    id: 'naruto',
    name: 'Ninja Rasengan',
    shortName: 'Rasengan',
    badge: '🌀 CHAKRA',
    accent: '#38bdf8',
    sheetUrl: '/assets/sprites/hero_naruto_sheet.png?v=3',
    gifUrl: '/assets/sprites/hero_naruto_idle.gif?v=3',
    frames: 8,
    rows: 3,
    worldScale: 2.25,
    bustCrop: [24, 18, 48, 48]
  },
  {
    id: 'dark_knight',
    name: 'Crimson Dark Knight',
    shortName: 'Dark Knight',
    badge: '🛡 KNIGHT',
    accent: '#c084fc',
    sheetUrl: '/assets/sprites/hero_dark_knight_sheet.png?v=3',
    gifUrl: '/assets/sprites/hero_dark_knight_idle.gif?v=3',
    frames: 8,
    rows: 3,
    worldScale: 2.35,
    bustCrop: [24, 14, 48, 48]
  }
] as const;

const COSTUME_MAP = new Map<string, HeroCostumeDef>(HERO_COSTUMES.map((c) => [c.id, c]));
const COSTUME_IMG_CACHE = new Map<string, HTMLImageElement>();

export function getHeroCostume(skinId: string | null | undefined): HeroCostumeDef | null {
  return skinId ? (COSTUME_MAP.get(skinId) || null) : null;
}

export function getHeroCostumeSheetImage(skinId: string, onLoad?: () => void): HTMLImageElement | null {
  const def = getHeroCostume(skinId);
  if (!def) return null;
  let img = COSTUME_IMG_CACHE.get(def.id);
  if (!img) {
    img = new Image();
    img.src = def.sheetUrl;
    COSTUME_IMG_CACHE.set(def.id, img);
  }
  if (onLoad && !(img.complete && img.naturalWidth > 0)) {
    img.addEventListener('load', onLoad, { once: true });
  }
  return img;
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
  zoro: '#e879f9',
  commando: '#facc15',
  akatsuki: '#ef4444',
  naruto: '#f97316',
  dark_knight: '#c084fc',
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
