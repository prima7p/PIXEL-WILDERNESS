import { BIOME_COLORS, CHUNK_TILES, SERVER_TILE_PX, SKIN_HEX, WORLD_PIXEL_SIZE, WORLD_TILES, getHeroCostume, getHeroCostumeSheetImage } from '../core/constants.ts';
import type {
  GameSettings,
  InventoryData,
  MonsterState,
  OverviewMapData,
  PlayerState,
  QuestProgress,
  WaveHordeState,
  WorldSnapshotPayload
} from '../core/types.ts';
import type { GameWorld3D } from '../scenes/GameWorld3D.ts';

export type MapStyleMode = 'atlas' | 'parchment' | 'tactical';

// Crisp cartographic colors for all 13 server tile IDs (0..12)
export const MAP_TILE_COLORS: Record<number, string> = {
  0: '#499946', // Grass
  1: '#327035', // Forest floor
  2: '#236cb0', // Lake Water
  3: '#e3be6d', // Desert Sand
  4: '#2aa4b8', // Oasis Water
  5: '#dcecf7', // Snow
  6: '#85ccf0', // Ice Sheet
  7: '#415238', // Swamp Mud
  8: '#68a621', // Swamp Poison Pool
  9: '#4d4161', // Dungeon Floor
  10: '#1c1726', // Dungeon Wall (high contrast!)
  11: '#7a3348', // Dungeon Trap
  12: '#b0a898', // Stone Spawn Plaza / Shrine
  13: '#643a8a', // Mushroom Forest Mycelium
  14: '#b8e4fc', // Crystal Forest Glacial Snow
  15: '#3d1e1c', // Firelands Volcanic Obsidian
  16: '#48b068'  // Feygrove Enchanted Sakura Grass
};

const PARCHMENT_TILE_COLORS: Record<number, string> = {
  0: '#d7c49a', // Grass
  1: '#c5b083', // Forest
  2: '#b59d76', // Water
  3: '#e5d1a6', // Desert
  4: '#cab48a', // Oasis
  5: '#efe4ca', // Snow
  6: '#dfd2b4', // Ice
  7: '#b9a67d', // Swamp
  8: '#a69668', // Poison pool
  9: '#a89271', // Dungeon Floor
  10: '#5e452b', // Dungeon Wall ink
  11: '#8c5342', // Trap
  12: '#8a6942', // Road / Plaza ink
  13: '#b091b8', // Mushroom Forest
  14: '#e8eff2', // Crystal Forest
  15: '#7a4a3a', // Firelands
  16: '#dfbda8'  // Feygrove Sakura
};

const TACTICAL_TILE_COLORS: Record<number, string> = {
  0: '#0f2419', // Grass
  1: '#0a1c13', // Forest
  2: '#061529', // Water
  3: '#261f10', // Desert
  4: '#0b2d3d', // Oasis
  5: '#13273b', // Snow
  6: '#173854', // Ice
  7: '#11261b', // Swamp
  8: '#1e4219', // Poison pool
  9: '#221336', // Dungeon Floor
  10: '#5b21b6', // Dungeon Wall neon ridge
  11: '#6e1634', // Trap
  12: '#1e3a5f', // Road / Plaza
  13: '#31144d', // Mushroom Forest
  14: '#103754', // Crystal Forest
  15: '#3b120e', // Firelands
  16: '#12362a'  // Feygrove Sakura
};

function _mapHash(x: number, y: number): number {
  let n = Math.imul(x + 31, 374761393) ^ Math.imul(y + 17, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Builds a cached 128-Bit HD Cartographic offscreen terrain canvas (256x256 when gridSize=128)
 * with 3-band Ocean Bathymetry, 2-layer shoreline foam, NW hillshade on mountains/walls,
 * woodland canopy stippling, sand dune contours, and 3 switchable map styles.
 */
export function buildTerrainMapCanvas(overview: OverviewMapData, mode: MapStyleMode = 'atlas'): HTMLCanvasElement {
  const gridSize = overview.terrainSize || overview.mapTiles || WORLD_TILES;
  const sub = gridSize <= 160 ? 2 : 1;
  const outSize = gridSize * sub;
  const off = document.createElement('canvas');
  off.width = outSize;
  off.height = outSize;
  const ctx = off.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const palette =
    mode === 'parchment' ? PARCHMENT_TILE_COLORS :
    mode === 'tactical' ? TACTICAL_TILE_COLORS : MAP_TILE_COLORS;

  if (overview.tilesEncoded && overview.tilesEncoded.length === gridSize * gridSize) {
    const enc = overview.tilesEncoded;
    const tileAt = (x: number, y: number): number => {
      if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return 2;
      return parseInt(enc[y * gridSize + x], 36) || 0;
    };
    const isWater = (t: number) => t === 2 || t === 4;

    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const t = tileAt(x, y);
        const ox = x * sub;
        const oy = y * sub;
        const h = _mapHash(x, y);

        if (isWater(t)) {
          // 3-band Ocean Bathymetry + 2-layer shoreline foam
          const nLand = !isWater(tileAt(x, y - 1));
          const sLand = !isWater(tileAt(x, y + 1));
          const wLand = !isWater(tileAt(x - 1, y));
          const eLand = !isWater(tileAt(x + 1, y));
          const near1 = nLand || sLand || wLand || eLand ||
            !isWater(tileAt(x - 1, y - 1)) || !isWater(tileAt(x + 1, y - 1)) ||
            !isWater(tileAt(x - 1, y + 1)) || !isWater(tileAt(x + 1, y + 1));
          let near2 = false;
          if (!near1) {
            near2 =
              !isWater(tileAt(x - 2, y)) || !isWater(tileAt(x + 2, y)) ||
              !isWater(tileAt(x, y - 2)) || !isWater(tileAt(x, y + 2)) ||
              !isWater(tileAt(x - 2, y - 1)) || !isWater(tileAt(x + 2, y + 1));
          }

          let baseCol: string;
          if (mode === 'atlas') {
            if (t === 4) baseCol = near1 ? '#4dd0e1' : '#1f91a8';
            else baseCol = near1 ? '#3689c9' : near2 ? '#1a548f' : '#0d2e57';
          } else if (mode === 'parchment') {
            baseCol = near1 ? '#dcc69f' : near2 ? '#c7b088' : '#b29971';
          } else {
            baseCol = near1 ? '#0e365c' : near2 ? '#081e3b' : '#040b18';
          }
          ctx.fillStyle = baseCol;
          ctx.fillRect(ox, oy, sub, sub);

          // Crisp 1-subpixel shoreline foam rim hugging the exact coastline edge
          if (sub === 2 && (nLand || sLand || wLand || eLand)) {
            ctx.fillStyle =
              mode === 'parchment' ? '#6e4e2e' :
              mode === 'tactical' ? '#22d3ee' :
              t === 4 ? '#b8f7ff' : '#8ed9ff';
            if (nLand) ctx.fillRect(ox, oy, 2, 1);
            if (sLand) ctx.fillRect(ox, oy + 1, 2, 1);
            if (wLand) ctx.fillRect(ox, oy, 1, 2);
            if (eLand) ctx.fillRect(ox + 1, oy, 1, 2);
          } else if (sub === 2 && !near1 && !near2 && h > 0.89) {
            // Subtle deep ocean wave glint / parchment sea hatch
            ctx.fillStyle =
              mode === 'parchment' ? 'rgba(92,62,32,0.28)' :
              mode === 'tactical' ? 'rgba(56,189,248,0.16)' : 'rgba(125,211,252,0.22)';
            ctx.fillRect(ox, oy, 2, 1);
          }
          continue;
        }

        const base = palette[t] || palette[0];
        ctx.fillStyle = base;
        ctx.fillRect(ox, oy, sub, sub);

        if (sub === 2) {
          if (t === 0 || t === 1) {
            // 3-tone woodland canopy stippling (NW highlight + SE canopy shadow)
            if (h > 0.62) {
              ctx.fillStyle =
                mode === 'parchment' ? 'rgba(92,66,34,0.20)' :
                mode === 'tactical' ? 'rgba(34,197,94,0.16)' :
                t === 1 ? '#1f4f24' : '#337534';
              ctx.fillRect(ox + 1, oy + 1, 1, 1);
              ctx.fillStyle =
                mode === 'parchment' ? 'rgba(255,248,225,0.22)' :
                mode === 'tactical' ? 'rgba(74,222,128,0.14)' :
                t === 1 ? '#458f48' : '#65b85a';
              ctx.fillRect(ox, oy, 1, 1);
            } else if ((x + y) % 2 === 0) {
              ctx.fillStyle = 'rgba(0,0,0,0.06)';
              ctx.fillRect(ox, oy + 1, 1, 1);
            }
          } else if (t === 3) {
            // Desert sand dune diagonal contour lines
            const dune = (x + y * 2) % 5;
            if (dune === 0) {
              ctx.fillStyle = mode === 'parchment' ? '#efe0bc' : mode === 'tactical' ? '#3d3017' : '#f2d588';
              ctx.fillRect(ox, oy, 2, 1);
            } else if (dune === 3) {
              ctx.fillStyle = mode === 'parchment' ? '#c9b285' : mode === 'tactical' ? '#1c160b' : '#c99f51';
              ctx.fillRect(ox, oy + 1, 2, 1);
            }
          } else if (t === 5 || t === 6) {
            // Alpine NW Mountain Hillshade & Ice Crystal Glint
            const ridge = ((x * 2 - y) + Math.floor(h * 3)) % 6;
            if (ridge === 0 || ridge === 1) {
              ctx.fillStyle = mode === 'parchment' ? '#faf3e1' : mode === 'tactical' ? '#1e3e5c' : '#f4fbff';
              ctx.fillRect(ox, oy, 1, 1);
            } else if (ridge === 3 || ridge === 4) {
              ctx.fillStyle = mode === 'parchment' ? '#cbb997' : mode === 'tactical' ? '#0c1c2c' : '#a8cbe6';
              ctx.fillRect(ox + 1, oy + 1, 1, 1);
            }
            if (t === 6 && h > 0.72) {
              ctx.fillStyle = mode === 'parchment' ? '#f7efda' : '#bae6fd';
              ctx.fillRect(ox, oy, 1, 1);
            }
          } else if (t === 7 || t === 8) {
            // Dark Swamp mossy mire & glowing poison shimmer
            if (t === 8) {
              ctx.fillStyle = mode === 'parchment' ? '#8c7d52' : mode === 'tactical' ? '#4ade80' : '#a3e635';
              ctx.fillRect(ox, oy, 1, 1);
            } else if (h > 0.65) {
              ctx.fillStyle = mode === 'parchment' ? 'rgba(72,54,30,0.22)' : 'rgba(132,204,22,0.22)';
              ctx.fillRect(ox + 1, oy, 1, 1);
            }
          } else if (t === 9 || t === 10 || t === 11) {
            // Gothic Citadel Wall Bevel & Shadow
            if (t === 10) {
              ctx.fillStyle = mode === 'parchment' ? '#8c6943' : mode === 'tactical' ? '#a855f7' : '#4a3d66';
              ctx.fillRect(ox, oy, 2, 1);
              ctx.fillStyle = mode === 'parchment' ? '#3d2a17' : '#0d0914';
              ctx.fillRect(ox, oy + 1, 2, 1);
            } else if (tileAt(x - 1, y) === 10 || tileAt(x, y - 1) === 10) {
              ctx.fillStyle = 'rgba(0,0,0,0.34)';
              ctx.fillRect(ox, oy, 2, 2);
            } else if ((x + y) % 2 === 0) {
              ctx.fillStyle = 'rgba(255,255,255,0.06)';
              ctx.fillRect(ox, oy, 1, 1);
            }
          } else if (t === 12) {
            // Crisp Stone Explorer Roads & Bridges highlight + bevel
            ctx.fillStyle =
              mode === 'parchment' ? '#a68255' :
              mode === 'tactical' ? '#38bdf8' : '#cec5b4';
            ctx.fillRect(ox, oy, 1, 1);
            ctx.fillStyle =
              mode === 'parchment' ? '#634729' :
              mode === 'tactical' ? '#0e2942' : '#857d6e';
            ctx.fillRect(ox + 1, oy + 1, 1, 1);
          } else if (t === 13) {
            // Mushroom Forest bioluminescent neon mushroom stipples
            if (h > 0.60) {
              ctx.fillStyle = mode === 'parchment' ? '#7e4f8c' : '#e879f9';
              ctx.fillRect(ox, oy, 1, 1);
            } else if (h < 0.25) {
              ctx.fillStyle = mode === 'parchment' ? '#5e3c6b' : '#3b175c';
              ctx.fillRect(ox + 1, oy + 1, 1, 1);
            }
          } else if (t === 14) {
            // Crystal Forest crimson-and-ice crystal sparkles
            if (h > 0.72) {
              ctx.fillStyle = mode === 'parchment' ? '#a64452' : '#f43f5e';
              ctx.fillRect(ox, oy, 1, 1);
            } else if (h < 0.32) {
              ctx.fillStyle = mode === 'parchment' ? '#d4e2eb' : '#38bdf8';
              ctx.fillRect(ox + 1, oy, 1, 1);
            }
          } else if (t === 15) {
            // Firelands volcanic obsidian + molten lava fissures
            if (h > 0.56) {
              ctx.fillStyle = mode === 'parchment' ? '#b84b2c' : '#f97316';
              ctx.fillRect(ox, oy, 1, 1);
              if (h > 0.80) {
                ctx.fillStyle = '#fde047';
                ctx.fillRect(ox + 1, oy, 1, 1);
              }
            } else {
              ctx.fillStyle = mode === 'parchment' ? '#4a2b1d' : '#170c0f';
              ctx.fillRect(ox + 1, oy + 1, 1, 1);
            }
          } else if (t === 16) {
            // Feygrove Sakura Blossom canopies & pink petals
            if (h > 0.55) {
              ctx.fillStyle = mode === 'parchment' ? '#c97b8e' : '#f472b6';
              ctx.fillRect(ox, oy, 1, 1);
              if (h > 0.78) {
                ctx.fillStyle = '#fdf2f8';
                ctx.fillRect(ox + 1, oy, 1, 1);
              }
            } else if (h < 0.25) {
              ctx.fillStyle = mode === 'parchment' ? '#7a9e6a' : '#267844';
              ctx.fillRect(ox + 1, oy + 1, 1, 1);
            }
          }

          // Subtle aged parchment paper grain across entire map
          if (mode === 'parchment' && h > 0.84) {
            ctx.fillStyle = 'rgba(110,74,36,0.10)';
            ctx.fillRect(ox, oy, 1, 1);
          }
        }
      }
    }

    // Decorative outer Archipelago Islets in the deep sea corners (illustrated fantasy continent vibe!)
    if (sub === 2) {
      const islets: Array<[number, number, number]> = [
        [14, 18, 3], [22, 12, 2], [outSize - 16, 16, 3], [outSize - 24, 11, 2],
        [16, outSize - 16, 3], [26, outSize - 12, 2], [outSize - 18, outSize - 18, 3],
        [outSize - 28, outSize - 13, 2], [11, Math.round(outSize * 0.52), 2], [outSize - 12, Math.round(outSize * 0.48), 2]
      ];
      for (const [ix, iy, r] of islets) {
        ctx.fillStyle = mode === 'parchment' ? '#6e4e2e' : mode === 'tactical' ? '#22d3ee' : '#8ed9ff';
        ctx.fillRect(ix - r - 1, iy - r, r * 2 + 2, r * 2);
        ctx.fillStyle = mode === 'parchment' ? '#cbb489' : mode === 'tactical' ? '#133322' : '#4a9447';
        ctx.fillRect(ix - r, iy - r + 1, r * 2, Math.max(2, r * 2 - 2));
        ctx.fillStyle = mode === 'parchment' ? '#e5d4b0' : mode === 'tactical' ? '#38bdf8' : '#7ac96b';
        ctx.fillRect(ix - r + 1, iy - r + 1, Math.max(1, r), 1);
      }
    }
  } else {
    // Fallback if older server only sent biome overview
    const { size, biomes } = overview;
    const cell = outSize / size;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        ctx.fillStyle = BIOME_COLORS[biomes[y * size + x]] || '#3d8c40';
        ctx.fillRect(Math.floor(x * cell), Math.floor(y * cell), Math.ceil(cell), Math.ceil(cell));
      }
    }
  }

  return off;
}

/**
 * In-Game 3D HUD Controller: Survival Bars, Active Quest Tracker, Boss Health Bar,
 * Day/Night + Weather clock, Crisp Zoomed Radar / World Minimap, Resource Strip, and Hotbar.
 */
export class HUD3D {
  public overviewMap: OverviewMapData | null = null;
  public terrainCanvas: HTMLCanvasElement | null = null;
  public terrainCanvases: Partial<Record<MapStyleMode, HTMLCanvasElement>> = {};
  public mapStyle: MapStyleMode = 'atlas';
  public customPin: { x: number; y: number } | null = null;
  public latestSnapshot: WorldSnapshotPayload | null = null;
  public selectedHotbarIndex = 0;
  public minimapMode: 'radar' | 'world' = 'radar';

  private readonly hudRoot = document.getElementById('hud-root')!;
  private readonly minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
  private readonly minimapCtx = this.minimapCanvas.getContext('2d')!;
  private readonly minimapBox = document.getElementById('minimap-box')!;
  private readonly lowHpVignette = document.getElementById('low-hp-vignette')!;
  private readonly atmoOverlay = document.getElementById('atmosphere-overlay')!;
  private readonly godraysOverlay = document.getElementById('godrays-overlay')!;
  private readonly hpGhostEl = document.getElementById('bar-hp-ghost')!;
  private readonly bossGhostEl = document.getElementById('boss-bar-ghost')!;
  private readonly dayProgressEl = document.getElementById('hud-day-progress')!;
  private readonly heroAvatarCanvas = document.getElementById('hud-hero-avatar') as HTMLCanvasElement;
  private readonly activeLabelEl = document.getElementById('hotbar-active-label')!;
  private readonly objectiveCompassEl = document.getElementById('hud-objective-compass')!;
  private readonly interactPromptEl = document.getElementById('hud-interact-prompt')!;
  private readonly statusTrayEl = document.getElementById('hud-status-tray')!;
  private readonly statusIcons: Record<string, string> = {};
  private lastStatusSig = '';
  private lastTempIconKey = '';
  private lastAtmoClass = '';
  private lastMinimapDrawAt = 0;
  private announcementTimer: number | null = null;
  private lastHpPct = 100;
  private lastBossPct = 100;
  private lastAvatarSig = '';
  private radarPulse = 0;
  private lastSelfMapX: number | null = null;
  private lastSelfMapY: number | null = null;
  private lastArrowAngle = 0;
  private readonly radarTileSize = 69;
  private readonly radarTileCanvas = document.createElement('canvas');
  private readonly radarTileCtx: CanvasRenderingContext2D;
  private readonly radarTileImg: ImageData;
  private readonly radarPixels32: Uint32Array;
  private lastRadarTileSig = '';
  private readonly radarPalettes32: Record<MapStyleMode, [Uint32Array, Uint32Array]>;
  private readonly hotbarCdUntil = new Array<number>(8).fill(0);
  private hotbarDomReady = false;
  private readonly hotbarNodes: Array<{ div: HTMLDivElement; img: HTMLImageElement; qty: HTMLSpanElement; itemId: string | null }> = [];
  private resStripReady = false;
  private readonly resChipNodes = new Map<string, { img: HTMLImageElement; txt: Text; hasSrc: boolean }>();

  constructor(
    private readonly getIcons: () => Record<string, string>,
    private readonly getWorld: () => GameWorld3D | null,
    private readonly onHotbarActivate: (slotIdx: number) => void,
    private readonly onOpenQuests: () => void,
    private readonly onOpenMap: () => void
  ) {
    this.radarTileCanvas.width = this.radarTileSize;
    this.radarTileCanvas.height = this.radarTileSize;
    this.radarTileCtx = this.radarTileCanvas.getContext('2d')!;
    this.radarTileImg = this.radarTileCtx.createImageData(this.radarTileSize, this.radarTileSize);
    this.radarPixels32 = new Uint32Array(this.radarTileImg.data.buffer);
    const hexToAbgr = (hex: string, delta = 0): number => {
      const v = parseInt(hex.slice(1), 16);
      const r = Math.max(0, Math.min(255, ((v >> 16) & 255) + delta));
      const g = Math.max(0, Math.min(255, ((v >> 8) & 255) + delta));
      const b = Math.max(0, Math.min(255, (v & 255) + delta));
      return (255 << 24) | (b << 16) | (g << 8) | r;
    };
    const buildPal32 = (src: Record<number, string>): [Uint32Array, Uint32Array] => {
      const a = new Uint32Array(20);
      const b = new Uint32Array(20);
      for (let i = 0; i < 20; i++) {
        const hex = src[i] || src[0];
        const shade = i === 12 ? 15 : i === 2 || i === 4 ? 8 : 6;
        a[i] = hexToAbgr(hex, shade);
        b[i] = hexToAbgr(hex, -shade);
      }
      return [a, b];
    };
    this.radarPalettes32 = {
      atlas: buildPal32(MAP_TILE_COLORS),
      parchment: buildPal32(PARCHMENT_TILE_COLORS),
      tactical: buildPal32(TACTICAL_TILE_COLORS)
    };

    document.getElementById('hud-quest-tracker')?.addEventListener('click', () => this.onOpenQuests());
    document.getElementById('btn-minimap-expand')?.addEventListener('click', () => this.onOpenMap());
    const modeBtn = document.getElementById('btn-minimap-mode');
    modeBtn?.addEventListener('click', () => {
      this.minimapMode = this.minimapMode === 'radar' ? 'world' : 'radar';
      modeBtn.textContent = this.minimapMode === 'radar' ? 'RADAR' : 'WORLD';
    });
    this._buildStatusIcons128();
    this._mountVitalIcons();
  }

  private _buildStatusIcons128(): void {
    const specs: Record<string, { frame: 'vital' | 'buff' | 'debuff'; c1: string; c2: string; c3: string; shape: string }> = {
      hp: { frame: 'vital', c1: '#ef4444', c2: '#991b1b', c3: '#fecaca', shape: 'heart' },
      stamina: { frame: 'vital', c1: '#4ade80', c2: '#15803d', c3: '#dcfce7', shape: 'bolt' },
      hunger: { frame: 'vital', c1: '#f97316', c2: '#9a3412', c3: '#ffedd5', shape: 'meat' },
      thirst: { frame: 'vital', c1: '#38bdf8', c2: '#0369a1', c3: '#e0f2fe', shape: 'drop' },
      xp: { frame: 'vital', c1: '#c084fc', c2: '#6b21a8', c3: '#fef08a', shape: 'star' },
      temp_normal: { frame: 'vital', c1: '#fbbf24', c2: '#b45309', c3: '#fef9c3', shape: 'thermo' },
      temp_cold: { frame: 'vital', c1: '#38bdf8', c2: '#075985', c3: '#f0f9ff', shape: 'thermo' },
      temp_hot: { frame: 'vital', c1: '#ef4444', c2: '#7f1d1d', c3: '#fde047', shape: 'thermo' },
      buff_armor: { frame: 'buff', c1: '#38bdf8', c2: '#1e3a8a', c3: '#e0f2fe', shape: 'shield' },
      buff_mount: { frame: 'buff', c1: '#fde047', c2: '#854d0e', c3: '#fef9c3', shape: 'boot' },
      buff_warmth: { frame: 'buff', c1: '#fb923c', c2: '#9a3412', c3: '#fef08a', shape: 'flame' },
      buff_pet: { frame: 'buff', c1: '#22d3ee', c2: '#155e75', c3: '#e0f2fe', shape: 'paw' },
      debuff_poison: { frame: 'debuff', c1: '#a3e635', c2: '#3f6212', c3: '#f0fdf4', shape: 'skull' },
      debuff_freeze: { frame: 'debuff', c1: '#7dd3fc', c2: '#075985', c3: '#ffffff', shape: 'snow' },
      debuff_heat: { frame: 'debuff', c1: '#ef4444', c2: '#7f1d1d', c3: '#fde047', shape: 'flame' },
      debuff_starve: { frame: 'debuff', c1: '#f97316', c2: '#7c2d12', c3: '#fed7aa', shape: 'meat' },
      debuff_thirst: { frame: 'debuff', c1: '#60a5fa', c2: '#1e3a8a', c3: '#dbeafe', shape: 'drop' },
      debuff_raid: { frame: 'debuff', c1: '#c084fc', c2: '#4c1d95', c3: '#fde047', shape: 'moon' }
    };

    const cv = document.createElement('canvas');
    cv.width = 48;
    cv.height = 48;
    const ctx = cv.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    for (const [key, s] of Object.entries(specs)) {
      ctx.clearRect(0, 0, 48, 48);
      const grid: Array<string | null> = new Array(16 * 16).fill(null);
      const px = (x: number, y: number, w: number, h: number, c: string) => {
        for (let py = y; py < y + h; py++) {
          for (let px2 = x; px2 < x + w; px2++) {
            if (px2 >= 0 && px2 < 16 && py >= 0 && py < 16) grid[py * 16 + px2] = c;
          }
        }
      };

      // Shape-coded frame (colorblind safe!)
      if (s.frame === 'buff') {
        px(2, 1, 12, 13, '#0b1120'); px(1, 2, 14, 10, '#0b1120'); px(4, 14, 8, 1, '#0b1120');
        px(3, 2, 10, 11, '#102920'); px(2, 3, 12, 8, '#102920');
        px(3, 2, 10, 1, '#4ade80'); px(2, 3, 1, 8, '#22c55e'); px(13, 3, 1, 8, '#15803d'); px(4, 13, 8, 1, '#15803d');
      } else if (s.frame === 'debuff') {
        px(1, 1, 14, 14, '#0b1120');
        px(2, 2, 12, 12, '#290d16');
        px(2, 2, 12, 1, '#ef4444'); px(2, 13, 12, 1, '#991b1b');
        px(2, 2, 1, 12, '#ef4444'); px(13, 2, 1, 12, '#991b1b');
        px(1, 1, 2, 2, '#f43f5e'); px(13, 1, 2, 2, '#f43f5e');
        px(1, 13, 2, 2, '#991b1b'); px(13, 13, 2, 2, '#991b1b');
      } else {
        px(2, 1, 12, 14, '#0b1120'); px(1, 2, 14, 12, '#0b1120');
        px(2, 2, 12, 12, '#131c2e');
        px(3, 2, 10, 1, '#475569');
      }

      const { c1, c2, c3, shape } = s;
      if (shape === 'heart') {
        px(4, 5, 3, 4, c1); px(9, 5, 3, 4, c1); px(5, 6, 6, 4, c1); px(6, 10, 4, 2, c2); px(7, 12, 2, 1, c2); px(5, 5, 2, 2, c3);
      } else if (shape === 'bolt') {
        px(8, 3, 3, 4, c1); px(5, 6, 6, 3, c1); px(6, 9, 4, 4, c2); px(8, 4, 2, 2, c3);
      } else if (shape === 'meat') {
        px(4, 6, 7, 5, c1); px(5, 5, 5, 6, c1); px(5, 6, 3, 2, c3); px(10, 7, 3, 2, '#f8fafc');
      } else if (shape === 'drop') {
        px(7, 3, 2, 3, c1); px(5, 6, 6, 5, c1); px(6, 11, 4, 2, c2); px(6, 7, 2, 2, c3);
      } else if (shape === 'star') {
        px(7, 3, 2, 10, c1); px(3, 7, 10, 2, c1); px(5, 5, 6, 6, c1); px(7, 6, 2, 2, c3);
      } else if (shape === 'thermo') {
        px(7, 3, 2, 7, '#cbd5e1'); px(6, 9, 4, 4, c1); px(7, 6, 2, 5, c1); px(7, 10, 1, 1, c3);
      } else if (shape === 'flame') {
        px(6, 4, 4, 8, c1); px(5, 7, 6, 5, c1); px(7, 3, 2, 2, c2); px(7, 7, 2, 4, c3);
      } else if (shape === 'shield') {
        px(4, 4, 8, 6, c1); px(5, 10, 6, 2, c2); px(7, 12, 2, 1, c2); px(5, 5, 3, 3, c3);
      } else if (shape === 'boot') {
        px(5, 4, 4, 6, c1); px(5, 9, 7, 3, c1); px(6, 5, 2, 3, c3); px(3, 6, 2, 2, '#38bdf8');
      } else if (shape === 'paw') {
        px(6, 8, 4, 4, c1); px(4, 5, 2, 2, c3); px(7, 4, 2, 2, c3); px(10, 5, 2, 2, c3);
      } else if (shape === 'skull') {
        px(5, 4, 6, 5, c1); px(6, 9, 4, 3, c2); px(6, 6, 1, 2, '#0b1120'); px(9, 6, 1, 2, '#0b1120'); px(6, 4, 3, 1, c3);
      } else if (shape === 'snow') {
        px(7, 3, 2, 10, c1); px(3, 7, 10, 2, c1); px(5, 5, 2, 2, c3); px(9, 9, 2, 2, c3); px(9, 5, 2, 2, c3); px(5, 9, 2, 2, c3);
      } else if (shape === 'moon') {
        px(5, 4, 5, 8, c1); px(7, 5, 4, 6, '#290d16'); px(6, 4, 2, 3, c3);
      }

      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const col = grid[y * 16 + x];
          if (!col) continue;
          ctx.fillStyle = col;
          ctx.fillRect(x * 3, y * 3, 3, 3);
        }
      }
      this.statusIcons[key] = cv.toDataURL();
    }
  }

  private _mountVitalIcons(): void {
    const map: Array<[string, string]> = [
      ['ico-vital-hp', 'hp'],
      ['ico-vital-stamina', 'stamina'],
      ['ico-vital-hunger', 'hunger'],
      ['ico-vital-thirst', 'thirst'],
      ['ico-vital-xp', 'xp'],
      ['ico-vital-temp', 'temp_normal']
    ];
    for (const [elId, icoKey] of map) {
      const img = document.getElementById(elId) as HTMLImageElement | null;
      if (img && this.statusIcons[icoKey]) img.src = this.statusIcons[icoKey];
    }
  }

  private _renderStatusTray(self: PlayerState, snap: WorldSnapshotPayload): void {
    const entries: Array<{ key: string; kind: 'buff' | 'debuff'; label: string; tip: string }> = [];
    if (self.poisoned) {
      entries.push({ key: 'debuff_poison', kind: 'debuff', label: 'POISON', tip: 'Racun Rawa aktif! Gunakan Antidote atau Healing Potion.' });
    }
    if (self.temperature <= 0) {
      entries.push({ key: 'debuff_freeze', kind: 'debuff', label: 'FREEZE', tip: `Suhu membeku (${self.temperature}°C)! Dekati Campfire atau pakai Armor.` });
    } else if (self.temperature >= 36) {
      entries.push({ key: 'debuff_heat', kind: 'debuff', label: 'HEAT', tip: `Panas ekstrem (${self.temperature}°C)! Minum Water Flask atau Starlight Tea.` });
    }
    if (self.hunger <= 20) {
      entries.push({ key: 'debuff_starve', kind: 'debuff', label: 'STARVE', tip: 'Lapar kritis! Tekan [F] untuk makan cepat.' });
    }
    if (self.thirst <= 20) {
      entries.push({ key: 'debuff_thirst', kind: 'debuff', label: 'THIRST', tip: 'Dehidrasi kritis! Minum Water Flask atau dekati Danau/Oasis.' });
    }
    if (snap.survival?.isNight || (snap.hordes && snap.hordes.length > 0)) {
      entries.push({ key: 'debuff_raid', kind: 'debuff', label: 'RAID', tip: 'Malam / Gelombang Horde aktif menyerang markas!' });
    }

    // Positive Buffs (Shield Frame)
    if (self.defense > 0) {
      entries.push({ key: 'buff_armor', kind: 'buff', label: `DEF ${self.defense}`, tip: `Armor terpasang: mengurangi damage sebesar ${self.defense}.` });
    }
    if (self.mounted) {
      const spd = self.mountTier === 2 ? '12m/s' : '10m/s';
      entries.push({ key: 'buff_mount', kind: 'buff', label: spd, tip: `Expedition Mount aktif (${spd}). Tekan [H] untuk turun.` });
    }
    const world = this.getWorld();
    if (world) {
      const sx = self.x / SERVER_TILE_PX;
      const sz = self.y / SERVER_TILE_PX;
      let nearFire = false;
      for (const b of world.buildings.values()) {
        if (b.data.type === 'campfire' && Math.hypot(b.root.position.x - sx, b.root.position.z - sz) <= 6.2) {
          nearFire = true;
          break;
        }
      }
      if (nearFire) {
        entries.push({ key: 'buff_warmth', kind: 'buff', label: 'WARM', tip: 'Hangat Api Unggun: lindungi dari dingin & regenerasi HP.' });
      }
    }
    const hasPet = (snap.monsters || []).some((m) => m.disposition === 'tamed' && m.ownerPlayerId === self.id);
    if (hasPet) {
      entries.push({ key: 'buff_pet', kind: 'buff', label: 'PET', tip: 'Companion Wolf aktif bertarung mendampingi kamu!' });
    }

    const sig = entries.map((e) => `${e.key}:${e.label}`).join('|');
    if (sig === this.lastStatusSig) return;
    this.lastStatusSig = sig;
    this.statusTrayEl.innerHTML = entries
      .slice(0, 6)
      .map((e) => `<span class="status-chip ${e.kind}" title="${e.tip}"><img src="${this.statusIcons[e.key]}" alt="${e.label}"/><span>${e.label}</span></span>`)
      .join('');
  }

  setOverviewMap(overview: OverviewMapData): void {
    this.overviewMap = overview;
    this.terrainCanvases = {};
    this.terrainCanvas = this.getTerrainCanvas(this.mapStyle);
    this.lastRadarTileSig = '';
    this.lastSelfMapX = null;
    this.lastSelfMapY = null;
  }

  getTerrainCanvas(mode: MapStyleMode = this.mapStyle): HTMLCanvasElement | null {
    if (!this.overviewMap) return null;
    if (!this.terrainCanvases[mode]) {
      const built = buildTerrainMapCanvas(this.overviewMap, mode);
      // On Low-Spec / 8 GB RAM preset, keep only 1 active map canvas in RAM instead of caching all 3 styles
      if (document.body.classList.contains('perf-low')) {
        this.terrainCanvases = { [mode]: built };
      } else {
        this.terrainCanvases[mode] = built;
      }
    }
    return this.terrainCanvases[mode] || null;
  }

  setMapStyle(mode: MapStyleMode): void {
    this.mapStyle = mode;
    this.terrainCanvas = this.getTerrainCanvas(mode);
  }

  setCustomPin(x: number, y: number): void {
    this.customPin = { x, y };
  }

  clearCustomPin(): void {
    this.customPin = null;
  }

  setVisible(visible: boolean): void {
    this.hudRoot.classList.toggle('hidden', !visible);
    this.atmoOverlay.classList.toggle('hidden', !visible);
    if (!visible) {
      this.lowHpVignette.classList.add('hidden');
      this.godraysOverlay.classList.add('hidden');
    }
  }

  showAnnouncement(text: string, type = 'info'): void {
    const el = document.getElementById('announcement-banner')!;
    el.textContent = text;
    el.style.borderColor = type === 'danger' ? '#ef4444' : type === 'success' ? '#4ade80' : '#fde047';
    el.classList.remove('hidden');
    if (this.announcementTimer !== null) clearTimeout(this.announcementTimer);
    this.announcementTimer = window.setTimeout(() => el.classList.add('hidden'), 5000);
  }

  setBuildHint(name: string | null): void {
    const el = document.getElementById('hud-build-hint')!;
    if (name) {
      el.textContent = `BUILDING: ${name} (R: Rotate • RMB: Cancel)`;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  }

  updateQuestTracker(quests: QuestProgress[]): void {
    const el = document.getElementById('hud-quest-tracker');
    if (!el) return;
    const claimable = quests.find((q) => q.completed && !q.claimed);
    el.classList.toggle('claimable', Boolean(claimable));
    if (claimable) {
      el.textContent = `🎁 Claim Reward: ${claimable.title}!`;
      el.style.borderColor = '#4ade80';
      return;
    }
    const active = quests.find((q) => !q.completed);
    if (active) {
      el.textContent = `📜 ${active.title} (${active.progress}/${active.targetCount})`;
      el.style.borderColor = '#f5c542';
    } else {
      el.textContent = '🏆 All Quests Completed!';
      el.style.borderColor = '#a855f7';
    }
  }

  updateSnapshot(
    snap: WorldSnapshotPayload,
    selfPlayerId: number | null,
    roomCode: string | null,
    settings: GameSettings,
    biomeNames: Record<string, { name: string }>
  ): void {
    this.latestSnapshot = snap;
    const self = (snap.players || []).find((p) => p.id === selfPlayerId);
    if (!self) return;

    document.getElementById('hud-player-name')!.textContent = self.name;
    document.getElementById('hud-level-badge')!.textContent = `LV ${self.level}`;
    document.getElementById('hud-biome-badge')!.textContent = biomeNames[self.biome]?.name || 'Green Forest';
    this._renderHeroAvatar(self.characterClass || 'ranger', self.skinColor || 'emerald');

    const isLow = settings.vfxIntensity === 'low';
    this._setBar('hp', self.hp, self.maxHp, `${self.hp}/${self.maxHp}`);
    const hpPct = Math.max(0, Math.min(100, (self.hp / Math.max(1, self.maxHp)) * 100));
    if (isLow) {
      this.hpGhostEl.style.width = `${hpPct}%`;
    } else if (hpPct > this.lastHpPct) {
      this.hpGhostEl.style.transition = 'none';
      this.hpGhostEl.style.width = `${hpPct}%`;
      void this.hpGhostEl.offsetWidth;
      this.hpGhostEl.style.transition = '';
    } else {
      this.hpGhostEl.style.width = `${hpPct}%`;
    }
    this.lastHpPct = hpPct;
    this.lowHpVignette.classList.toggle('hidden', isLow || !(hpPct > 0 && hpPct <= 30));

    this._setBar('stamina', self.stamina, self.maxStamina, `${self.stamina}`);
    this._setBar('hunger', self.hunger, self.maxHunger, `${self.hunger}`);
    this._setBar('thirst', self.thirst, self.maxThirst, `${self.thirst}`);
    this._setBar('xp', self.xp, self.xpNeeded, `${self.xp}/${self.xpNeeded}`);

    document.getElementById('hud-temp')!.textContent = `${self.temperature}°C`;
    const tempKey = self.temperature <= 2 ? 'temp_cold' : self.temperature >= 34 ? 'temp_hot' : 'temp_normal';
    if (tempKey !== this.lastTempIconKey) {
      this.lastTempIconKey = tempKey;
      const tempImg = document.getElementById('ico-vital-temp') as HTMLImageElement | null;
      if (tempImg && this.statusIcons[tempKey]) tempImg.src = this.statusIcons[tempKey];
    }
    document.getElementById('hud-poison')!.classList.add('hidden');
    this._renderStatusTray(self, snap);

    const coordsEl = document.getElementById('minimap-coords');
    if (coordsEl) {
      const tx = Math.floor(self.x / SERVER_TILE_PX);
      const ty = Math.floor(self.y / SERVER_TILE_PX);
      const mapTiles = this.overviewMap?.mapTiles || WORLD_TILES;
      const third = mapTiles / 3;
      const rx = Math.max(0, Math.min(2, Math.floor(tx / third)));
      const ry = Math.max(0, Math.min(2, Math.floor(ty / third)));
      const regTag = `R${ry * 3 + rx + 1}`;
      coordsEl.textContent = `${regTag} ${tx},${ty}${self.mounted ? ' 🐎' : ''}`;
    }

    if (snap.survival) {
      const s = snap.survival;
      document.getElementById('hud-day-phase')!.textContent = `${s.isNight ? '🌙' : '☀'} Day ${s.dayNumber} • ${s.timeLabel} (${s.phase})`;
      document.getElementById('hud-weather')!.textContent = s.weather.toUpperCase();
      document.getElementById('hud-night-alert')!.classList.add('hidden');
      this.dayProgressEl.style.width = `${Math.max(2, Math.min(100, Math.round((s.timeOfDay ?? 0.3) * 100)))}%`;

      const phaseLower = (s.phase || '').toLowerCase();
      const atmoClass =
        self.biome === 'ancient_dungeon' ? 'atmo-dungeon' :
        self.biome === 'dark_swamp' ? 'atmo-swamp' :
        self.biome === 'snow_mountain' ? 'atmo-snow' :
        s.isNight ? 'atmo-night' :
        phaseLower.includes('dusk') ? 'atmo-dusk' :
        phaseLower.includes('dawn') ? 'atmo-dawn' : 'atmo-day';
      const nextAtmo = `atmosphere-overlay ${atmoClass}`;
      if (nextAtmo !== this.lastAtmoClass) {
        this.lastAtmoClass = nextAtmo;
        this.atmoOverlay.className = nextAtmo;
      }
      const showSunbeams = !isLow && !s.isNight && self.biome !== 'ancient_dungeon' && self.biome !== 'dark_swamp' && s.weather === 'clear';
      this.godraysOverlay.classList.toggle('hidden', !showSunbeams);
    }

    document.getElementById('hud-player-count')!.textContent = `👥 ${snap.players.length} Online`;
    document.getElementById('hud-room-code')!.textContent = roomCode || 'SOLO';

    let activeBoss: { name: string; hp: number; maxHp: number } | null = null;
    let bestD = 700;
    for (const b of snap.bosses || []) {
      const d = Math.hypot(b.x - self.x, b.y - self.y);
      if (d < bestD) {
        bestD = d;
        activeBoss = b;
      }
    }
    const bossWrap = document.getElementById('boss-bar-wrap')!;
    if (activeBoss) {
      bossWrap.classList.remove('hidden');
      document.getElementById('boss-bar-name')!.textContent = `☠ BOSS: ${activeBoss.name}`;
      document.getElementById('boss-bar-hp')!.textContent = `${activeBoss.hp} / ${activeBoss.maxHp}`;
      const pct = Math.max(0, Math.min(100, (activeBoss.hp / Math.max(1, activeBoss.maxHp)) * 100));
      document.getElementById('boss-bar-fill')!.style.width = `${pct}%`;
      if (isLow) {
        this.bossGhostEl.style.width = `${pct}%`;
      } else if (pct > this.lastBossPct) {
        this.bossGhostEl.style.transition = 'none';
        this.bossGhostEl.style.width = `${pct}%`;
        void this.bossGhostEl.offsetWidth;
        this.bossGhostEl.style.transition = '';
      } else {
        this.bossGhostEl.style.width = `${pct}%`;
      }
      this.lastBossPct = pct;
    } else {
      bossWrap.classList.add('hidden');
      this.lastBossPct = 100;
    }

    const invOpen = !document.getElementById('panel-inventory')?.classList.contains('hidden');
    const mapOpen = !document.getElementById('panel-map')?.classList.contains('hidden');
    this.minimapBox.classList.toggle('hidden', !settings.showMinimap);
    if (settings.showMinimap && !mapOpen && !(isLow && invOpen)) {
      const nowPerf = performance.now();
      const mmInterval = isLow ? 500 : invOpen ? 350 : 120;
      if (nowPerf - this.lastMinimapDrawAt >= mmInterval) {
        this.lastMinimapDrawAt = nowPerf;
        this._renderMinimap(self, snap.players || [], snap.monsters || [], snap.hordes || []);
      }
    }
    if (!(isLow && invOpen)) {
      this._updateObjectiveCompass(self, snap.bosses || [], snap.hordes || []);
      this._updateInteractPrompt(self);
    }
  }

  private _updateObjectiveCompass(
    self: PlayerState,
    bosses: Array<{ name: string; x: number; y: number }>,
    hordes: WaveHordeState[]
  ): void {
    // Highest priority: Early Warning Horde Assault Compass when waves march from far Portals!
    if (hordes.length > 0) {
      let nearest = hordes[0];
      let bestHD = Math.hypot(nearest.x - self.x, nearest.y - self.y);
      for (const h of hordes) {
        const d = Math.hypot(h.x - self.x, h.y - self.y);
        if (d < bestHD) { bestHD = d; nearest = h; }
      }
      const distTiles = Math.round(bestHD / SERVER_TILE_PX);
      const tag = nearest.state === 'breaching' ? '🔥 BREACH' : `⚠ WAVE #${nearest.waveNumber}`;
      this.objectiveCompassEl.textContent = `${tag} JALUR ${nearest.lane} • ${distTiles}m • ${nearest.remaining} MUSUH • ETA ${nearest.etaSec}s`;
      this.objectiveCompassEl.style.borderColor = '#ef4444';
      this.objectiveCompassEl.classList.remove('hidden');
      return;
    }
    // Priority 2: Player-placed Custom Waypoint Pin (📍) from World Map [M]
    if (this.customPin) {
      const dx = this.customPin.x - self.x;
      const dy = this.customPin.y - self.y;
      const d = Math.hypot(dx, dy);
      if (d <= 14 * SERVER_TILE_PX) {
        this.customPin = null;
        document.getElementById('btn-map-clear-pin')?.classList.add('hidden');
        this.showAnnouncement('📍 Tiba di titik Custom Pin!', 'success');
      } else {
        const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
        const dirs = ['→ E', '↘ SE', '↓ S', '↙ SW', '← W', '↖ NW', '↑ N', '↗ NE'];
        const idx = Math.round(((deg + 360) % 360) / 45) % 8;
        const distTiles = Math.round(d / SERVER_TILE_PX);
        this.objectiveCompassEl.textContent = `📍 ${dirs[idx]} ${distTiles}m • Custom Pin`;
        this.objectiveCompassEl.style.borderColor = '#f59e0b';
        this.objectiveCompassEl.style.color = '#fde047';
        this.objectiveCompassEl.classList.remove('hidden');
        return;
      }
    }
    this.objectiveCompassEl.style.borderColor = '';
    this.objectiveCompassEl.style.color = '';

    const visited = new Set(self.stats?.visitedBiomes || ['green_forest']);
    let target: { label: string; x: number; y: number } | null = null;
    let bestD = Infinity;

    for (const s of this.overviewMap?.bossShrines || []) {
      if (!visited.has(s.biome)) {
        const d = Math.hypot(s.x - self.x, s.y - self.y);
        if (d < bestD) { bestD = d; target = { label: s.name, x: s.x, y: s.y }; }
      }
    }
    if (!target) {
      for (const b of bosses) {
        const d = Math.hypot(b.x - self.x, b.y - self.y);
        if (d < bestD) { bestD = d; target = { label: `Boss: ${b.name}`, x: b.x, y: b.y }; }
      }
    }
    if (!target || bestD < 96) {
      this.objectiveCompassEl.classList.add('hidden');
      return;
    }
    const dx = target.x - self.x;
    const dy = target.y - self.y;
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const dirs = ['→ E', '↘ SE', '↓ S', '↙ SW', '← W', '↖ NW', '↑ N', '↗ NE'];
    const idx = Math.round(((deg + 360) % 360) / 45) % 8;
    const distTiles = Math.round(bestD / SERVER_TILE_PX);
    this.objectiveCompassEl.textContent = `◆ ${dirs[idx]} ${distTiles}m • ${target.label}`;
    this.objectiveCompassEl.classList.remove('hidden');
  }

  private _updateInteractPrompt(self: PlayerState): void {
    const world = this.getWorld();
    if (!world) {
      this.interactPromptEl.classList.add('hidden');
      return;
    }
    const sx = self.x / SERVER_TILE_PX;
    const sz = self.y / SERVER_TILE_PX;
    let hint: string | null = null;

    // 1. Nearby Tameable Wildlife (Wolf Pup / Wild Steed)
    let bestTameD = 3.6;
    for (const m of world.monsters.values()) {
      if (!m.tameLabel) continue;
      const d = Math.hypot(m.root.position.x - sx, m.root.position.z - sz);
      if (d < bestTameD) {
        bestTameD = d;
        hint = `🐾 ${m.tameLabel}`;
      }
    }

    if (!hint) {
      for (const b of world.buildings.values()) {
        if (b.data.type === 'farm_plot' && b.data.state?.ready) {
          if (Math.hypot(b.root.position.x - sx, b.root.position.z - sz) <= 2.9) {
            hint = 'Harvest Farm Plot';
            break;
          }
        }
      }
    }
    if (!hint) {
      let bestD = 2.6;
      for (const r of world.resources.values()) {
        const d = Math.hypot(r.group.position.x - sx, r.group.position.z - sz);
        if (d < bestD) {
          bestD = d;
          hint = `Gather ${r.data.name}`;
        }
      }
    }
    if (hint) {
      this.interactPromptEl.innerHTML = `<kbd>E</kbd> ${hint}`;
      this.interactPromptEl.classList.remove('hidden');
    } else {
      this.interactPromptEl.classList.add('hidden');
    }
  }

  updateInventoryHUD(
    inventory: InventoryData | null,
    resources: Record<string, number>,
    itemDefs: Record<string, { name: string; rarity: string; description: string }>
  ): void {
    const icons = this.getIcons();
    const strip = document.getElementById('hud-resource-strip')!;
    const resKeys = ['wood', 'stone', 'iron_ore', 'gold_ore', 'crystal'];
    if (!this.resStripReady) {
      strip.innerHTML = '';
      for (const k of resKeys) {
        const chip = document.createElement('span');
        chip.className = 'res-chip';
        chip.title = k;
        const img = document.createElement('img');
        img.alt = k;
        img.style.display = 'none';
        const txt = document.createTextNode('0');
        chip.append(img, txt);
        strip.appendChild(chip);
        this.resChipNodes.set(k, { img, txt, hasSrc: false });
      }
      this.resStripReady = true;
    }
    for (const k of resKeys) {
      const node = this.resChipNodes.get(k)!;
      if (!node.hasSrc && icons[k]) {
        node.img.src = icons[k];
        node.img.style.display = '';
        node.hasSrc = true;
      }
      const nextVal = String(resources[k] ?? 0);
      if (node.txt.data !== nextVal) node.txt.data = nextVal;
    }

    const row = document.getElementById('hotbar-slots')!;
    if (!this.hotbarDomReady) {
      row.innerHTML = '';
      for (let i = 0; i < 8; i++) {
        const div = document.createElement('div');
        div.className = 'slot-box';
        const keySpan = document.createElement('span');
        keySpan.className = 'slot-key';
        keySpan.textContent = String(i + 1);
        const img = document.createElement('img');
        img.alt = '';
        img.style.display = 'none';
        const qty = document.createElement('span');
        qty.className = 'slot-qty';
        qty.style.display = 'none';
        div.append(keySpan, img, qty);
        div.addEventListener('click', () => {
          this.selectedHotbarIndex = i;
          this.triggerHotbarCooldown(i);
          this.onHotbarActivate(i);
        });
        row.appendChild(div);
        this.hotbarNodes.push({ div, img, qty, itemId: null });
      }
      this.hotbarDomReady = true;
    }

    for (let i = 0; i < 8; i++) {
      const node = this.hotbarNodes[i];
      const slot = inventory?.slots?.[i];
      const def = slot ? itemDefs[slot.itemId] : null;
      const rarityClass = def?.rarity ? ` rarity-${def.rarity.toLowerCase()}` : '';
      node.div.className = `slot-box${rarityClass}${i === this.selectedHotbarIndex ? ' selected' : ''}`;
      if (slot) {
        node.div.title = def ? `${def.name} (${def.rarity})\n${def.description}` : slot.itemId;
        const src = icons[slot.itemId] || '';
        if (src) {
          if (node.itemId !== slot.itemId || node.img.getAttribute('src') !== src) {
            node.img.src = src;
            node.img.alt = slot.itemId;
          }
          node.img.style.display = 'block';
        } else {
          node.img.style.display = 'none';
        }
        if (slot.quantity > 1) {
          node.qty.textContent = String(slot.quantity);
          node.qty.style.display = '';
        } else {
          node.qty.style.display = 'none';
        }
        node.itemId = slot.itemId;
      } else if (node.itemId !== null) {
        node.div.title = '';
        node.img.style.display = 'none';
        node.qty.style.display = 'none';
        node.itemId = null;
      }
    }

    const activeSlot = inventory?.slots?.[this.selectedHotbarIndex];
    if (activeSlot) {
      const activeDef = itemDefs[activeSlot.itemId];
      const label = activeDef ? activeDef.name : activeSlot.itemId.replace(/_/g, ' ');
      this.activeLabelEl.textContent = `${label}${activeSlot.quantity > 1 ? ` ×${activeSlot.quantity}` : ''}`;
      this.activeLabelEl.classList.remove('hidden');
    } else {
      this.activeLabelEl.classList.add('hidden');
    }
  }

  private _renderHeroAvatar(cls: string, skin: string): void {
    const sig = `${cls}:${skin}`;
    if (sig === this.lastAvatarSig) return;
    this.lastAvatarSig = sig;
    const c = this.heroAvatarCanvas.getContext('2d');
    if (!c) return;
    const W = this.heroAvatarCanvas.width;
    const H = this.heroAvatarCanvas.height;
    c.imageSmoothingEnabled = false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);

    const costume = getHeroCostume(skin);
    if (costume) {
      c.fillStyle = '#0f172a';
      c.fillRect(0, 0, W, H);
      c.fillStyle = `${costume.accent}33`;
      c.fillRect(2, 2, W - 4, H - 4);
      const sheet = getHeroCostumeSheetImage(costume.id, () => {
        this.lastAvatarSig = '';
        this._renderHeroAvatar(cls, skin);
      });
      if (sheet && sheet.complete && sheet.naturalWidth >= 96) {
        const [sx, sy, sw, sh] = costume.bustCrop;
        c.drawImage(sheet, sx, sy, sw, sh, 2, 2, W - 4, H - 4);
        return;
      }
    }

    c.save();
    c.scale(W / 44, H / 44);

    const tunic = SKIN_HEX[skin] || '#48c774';
    const px = (x: number, y: number, w: number, h: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(x, y, w, h);
    };

    // 128-Bit Twilight RPG Portrait Backdrop + Golden Aura Rim
    const bgHex = cls === 'mage' ? '#2e1065' : cls === 'knight' ? '#1e293b' : cls === 'builder' ? '#451a03' : '#143326';
    px(0, 0, 44, 44, bgHex);
    px(2, 2, 40, 20, 'rgba(255,255,255,0.06)');
    px(6, 6, 32, 32, 'rgba(253,224,71,0.08)');

    // Selective dark ink portrait silhouette outline
    px(8, 25, 28, 19, '#0b1120');
    px(11, 9, 22, 20, '#0b1120');

    // Shaded shoulders, tunic, collar & gold clasp
    px(10, 27, 24, 17, tunic);
    px(10, 27, 24, 3, 'rgba(255,255,255,0.28)');
    px(10, 38, 24, 6, 'rgba(10,16,32,0.26)');
    px(18, 27, 8, 5, '#452714');
    px(20, 28, 4, 3, '#facc15');

    // 3-Tone shaded head, jaw shadow, rosy cheek & glint eyes
    px(13, 11, 18, 16, '#f4c7a1');
    px(13, 11, 18, 3, '#fde0c2'); // brow highlight
    px(13, 24, 18, 3, '#d69e74'); // chin shadow
    px(14, 21, 2, 2, '#f4a29a'); // subtle cheek blush
    px(28, 21, 2, 2, '#f4a29a');
    px(16, 17, 4, 4, '#0f172a');
    px(24, 17, 4, 4, '#0f172a');
    px(17, 19, 2, 2, cls === 'mage' ? '#c084fc' : '#38bdf8'); // iris
    px(25, 19, 2, 2, cls === 'mage' ? '#c084fc' : '#38bdf8');
    px(16, 17, 1, 1, '#ffffff'); // eye catchlight
    px(24, 17, 1, 1, '#ffffff');
    px(20, 23, 4, 1, '#a16244');

    // Detailed 128-Bit Class Headgear with ink outline & highlights
    if (cls === 'ranger') {
      px(8, 5, 28, 9, '#0b1120');
      px(9, 7, 26, 6, '#166534');
      px(13, 3, 18, 5, '#22c55e');
      px(15, 4, 12, 2, '#86efac');
      px(30, 2, 5, 8, '#0b1120');
      px(31, 3, 3, 6, '#ef4444');
      px(32, 3, 1, 3, '#fca5a5');
    } else if (cls === 'knight') {
      px(9, 4, 26, 11, '#0b1120');
      px(10, 6, 24, 8, '#64748b');
      px(11, 6, 22, 4, '#cbd5e1');
      px(13, 7, 14, 2, '#f8fafc');
      px(18, 1, 8, 6, '#0b1120');
      px(19, 2, 6, 5, '#dc2626');
      px(20, 2, 3, 2, '#fca5a5');
    } else if (cls === 'mage') {
      px(6, 8, 32, 6, '#0b1120');
      px(7, 9, 30, 4, '#581c87');
      px(12, 3, 20, 7, '#7e22ce');
      px(17, 1, 10, 4, '#a855f7');
      px(13, 8, 18, 2, '#facc15');
    } else {
      px(8, 5, 28, 9, '#0b1120');
      px(10, 6, 24, 7, '#d97706');
      px(12, 4, 20, 4, '#fbbf24');
      px(14, 5, 12, 2, '#fef08a');
      // Cyan glowing engineer goggles
      px(13, 10, 7, 4, '#0b1120'); px(14, 11, 5, 2, '#38bdf8');
      px(24, 10, 7, 4, '#0b1120'); px(25, 11, 5, 2, '#38bdf8');
    }
    c.restore();
  }

  triggerHotbarCooldown(slotIdx: number, durationMs = 420): void {
    if (slotIdx < 0 || slotIdx >= 8) return;
    this.hotbarCdUntil[slotIdx] = performance.now() + durationMs;
    const row = document.getElementById('hotbar-slots');
    const slotEl = row?.children?.[slotIdx] as HTMLElement | undefined;
    if (!slotEl) return;
    slotEl.querySelectorAll('.slot-cd-sweep').forEach((n) => n.remove());
    const sweep = document.createElement('span');
    sweep.className = 'slot-cd-sweep';
    sweep.style.animationDuration = `${durationMs}ms`;
    slotEl.appendChild(sweep);
    window.setTimeout(() => sweep.remove(), durationMs + 40);
  }

  private _setBar(id: string, val: number, max: number, label: string): void {
    const pct = Math.max(0, Math.min(100, (val / Math.max(1, max)) * 100));
    document.getElementById(`bar-${id}`)!.style.width = `${pct}%`;
    document.getElementById(`txt-${id}`)!.textContent = label;
  }

  /**
   * Renders a crystal-clear Minimap in either:
   * - RADAR mode (zoomed 52x52 tile view around the player showing real lakes, walls, trees, mobs, towers, & directional player arrow)
   * - WORLD mode (full 160x160 detailed terrain overview with biome labels & boss skulls)
   */
  private _renderMinimap(
    self: PlayerState,
    players: PlayerState[],
    monsters: MonsterState[],
    hordes: WaveHordeState[] = []
  ): void {
    const ctx = this.minimapCtx;
    const W = this.minimapCanvas.width;
    const H = this.minimapCanvas.height;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0c1420';
    ctx.fillRect(0, 0, W, H);

    const mapTiles = this.overviewMap?.mapTiles || WORLD_TILES;
    const isRadar = this.minimapMode === 'radar';
    const viewTiles = isRadar ? 68 : mapTiles;
    const selfTx = self.x / SERVER_TILE_PX;
    const selfTy = self.y / SERVER_TILE_PX;

    const camMinX = isRadar ? Math.max(0, Math.min(mapTiles - viewTiles, selfTx - viewTiles / 2)) : 0;
    const camMinY = isRadar ? Math.max(0, Math.min(mapTiles - viewTiles, selfTy - viewTiles / 2)) : 0;

    const toCanvas = (serverX: number, serverY: number) => ({
      x: ((serverX / SERVER_TILE_PX - camMinX) / viewTiles) * W,
      y: ((serverY / SERVER_TILE_PX - camMinY) / viewTiles) * H
    });

    // 1. Crisp terrain bitmap (overview fallback) + EXACT 1:1 LIVE TILEMAP OVERLAY in RADAR mode!
    if (this.terrainCanvas) {
      const tScale = this.terrainCanvas.width / mapTiles;
      ctx.drawImage(
        this.terrainCanvas,
        camMinX * tScale,
        camMinY * tScale,
        viewTiles * tScale,
        viewTiles * tScale,
        0,
        0,
        W,
        H
      );
    }

    const world = this.getWorld();
    if (world && isRadar) {
      const tileMinX = Math.floor(camMinX);
      const tileMinY = Math.floor(camMinY);
      const sz = this.radarTileSize;
      const sig = `${tileMinX},${tileMinY},${this.mapStyle},${world.chunks.getTilesVersion()}`;
      if (sig !== this.lastRadarTileSig) {
        this.lastRadarTileSig = sig;
        const [palA, palB] = this.radarPalettes32[this.mapStyle] || this.radarPalettes32.atlas;
        const px32 = this.radarPixels32;
        const chunks = world.chunks;
        for (let ry = 0; ry < sz; ry++) {
          const gy = tileMinY + ry;
          const cz = Math.floor(gy / CHUNK_TILES);
          const lz = ((gy % CHUNK_TILES) + CHUNK_TILES) % CHUNK_TILES;
          const rowOff = ry * sz;
          let prevCx = -99999;
          let chunkArr: number[] | undefined;
          for (let rx = 0; rx < sz; rx++) {
            const gx = tileMinX + rx;
            const cx = Math.floor(gx / CHUNK_TILES);
            if (cx !== prevCx) {
              prevCx = cx;
              chunkArr = chunks.getChunkTiles(cx, cz);
            }
            if (!chunkArr) {
              px32[rowOff + rx] = 0; // transparent -> seamlessly falls back to overview terrainCanvas
              continue;
            }
            const lx = ((gx % CHUNK_TILES) + CHUNK_TILES) % CHUNK_TILES;
            const t = chunkArr[lz * CHUNK_TILES + lx] ?? 0;
            const tid = t >= 0 && t < 20 ? t : 0;
            px32[rowOff + rx] = ((gx + gy) & 1) === 0 ? palA[tid] : palB[tid];
          }
        }
        this.radarTileCtx.putImageData(this.radarTileImg, 0, 0);
      }
      const pxPerTile = W / viewTiles;
      const offX = (tileMinX - camMinX) * pxPerTile;
      const offY = (tileMinY - camMinY) * pxPerTile;
      ctx.drawImage(this.radarTileCanvas, offX, offY, sz * pxPerTile, sz * pxPerTile);
    }

    // 2. Subtle style-adaptive cartographic grid lines
    ctx.strokeStyle =
      this.mapStyle === 'parchment' ? 'rgba(92,62,32,0.18)' :
      this.mapStyle === 'tactical' ? 'rgba(56,189,248,0.16)' : 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    const stepPx = W / 4;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * stepPx, 0); ctx.lineTo(i * stepPx, H);
      ctx.moveTo(0, i * stepPx); ctx.lineTo(W, i * stepPx);
      ctx.stroke();
    }

    // 3. Loaded Resource nodes (clean compact 2x2 tree & ore dots so stone roads stay unmistakable!)
    if (world && isRadar) {
      for (const r of world.resources.values()) {
        const pt = toCanvas(r.data.x, r.data.y);
        if (pt.x < -2 || pt.y < -2 || pt.x > W + 2 || pt.y > H + 2) continue;
        ctx.fillStyle =
          r.data.type.includes('tree') ? '#14532d' :
          r.data.type === 'crystal_node' ? '#38bdf8' :
          r.data.type === 'gold_vein' || r.data.type === 'dungeon_chest' ? '#facc15' : 'rgba(203,213,225,0.75)';
        ctx.fillRect(Math.floor(pt.x), Math.floor(pt.y), 2, 2);
      }
    }

    // 4. Base Buildings & Towers (bright cyan/blue with dark outline)
    if (world) {
      for (const b of world.buildings.values()) {
        const pt = toCanvas(b.data.x, b.data.y);
        if (pt.x < -4 || pt.y < -4 || pt.x > W + 4 || pt.y > H + 4) continue;
        const sz = b.data.isTower ? 5 : 3;
        ctx.fillStyle = '#090c14';
        ctx.fillRect(Math.floor(pt.x) - Math.floor(sz / 2) - 1, Math.floor(pt.y) - Math.floor(sz / 2) - 1, sz + 2, sz + 2);
        ctx.fillStyle = b.data.isTower ? '#38bdf8' : b.data.type === 'campfire' ? '#f97316' : '#a78bfa';
        ctx.fillRect(Math.floor(pt.x) - Math.floor(sz / 2), Math.floor(pt.y) - Math.floor(sz / 2), sz, sz);
      }
    }

    // 4b. Waystone Fast-Travel Beacons (128-Bit diamond crystals) & 4 Wave Portals (crimson vortexes)
    for (const w of this.overviewMap?.waystones || []) {
      const pt = toCanvas(w.x, w.y);
      if (pt.x < -6 || pt.y < -6 || pt.x > W + 6 || pt.y > H + 6) continue;
      ctx.fillStyle = '#090c14';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - 5.5); ctx.lineTo(pt.x + 4.5, pt.y);
      ctx.lineTo(pt.x, pt.y + 5.5); ctx.lineTo(pt.x - 4.5, pt.y); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - 4); ctx.lineTo(pt.x + 3, pt.y);
      ctx.lineTo(pt.x, pt.y + 4); ctx.lineTo(pt.x - 3, pt.y); ctx.closePath();
      ctx.fill();
    }
    for (const wp of this.overviewMap?.wavePortals || []) {
      const pt = toCanvas(wp.x, wp.y);
      if (pt.x < -6 || pt.y < -6 || pt.x > W + 6 || pt.y > H + 6) continue;
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.78)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 4.8, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#991b1b';
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(pt.x - 1, pt.y - 1, 2, 2);
    }

    // 4b-pin. Custom Waypoint Pin (📍) synced from World Map [M] with dashed guidance line!
    if (this.customPin) {
      const selfPt = toCanvas(self.x, self.y);
      const pinPt = toCanvas(this.customPin.x, this.customPin.y);
      const clampedX = Math.max(8, Math.min(W - 8, pinPt.x));
      const clampedY = Math.max(14, Math.min(H - 8, pinPt.y));

      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(selfPt.x, selfPt.y);
      ctx.lineTo(clampedX, clampedY);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = `rgba(244, 63, 94, ${0.9 - this.radarPulse * 0.6})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(clampedX, clampedY, 3.5 + this.radarPulse * 5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#090c14';
      ctx.beginPath();
      ctx.arc(clampedX, clampedY - 4, 4.5, 0, Math.PI * 2);
      ctx.moveTo(clampedX - 3.5, clampedY - 2);
      ctx.lineTo(clampedX, clampedY + 3);
      ctx.lineTo(clampedX + 3.5, clampedY - 2);
      ctx.fill();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(clampedX, clampedY - 4, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(clampedX - 1, clampedY - 5, 2, 2);
    }

    // 4c. Live Incoming Long-Distance Wave Hordes (pulsing crimson radar pings + edge alert arrows!)
    for (const h of hordes) {
      const pt = toCanvas(h.x, h.y);
      const cx = Math.max(8, Math.min(W - 8, pt.x));
      const cy = Math.max(8, Math.min(H - 8, pt.y));
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.95 - this.radarPulse * 0.65})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 4 + this.radarPulse * 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Boss Shrines (crisp diamond markers)
    for (const s of this.overviewMap?.bossShrines || []) {
      const pt = toCanvas(s.x, s.y);
      if (pt.x < -6 || pt.y < -6 || pt.x > W + 6 || pt.y > H + 6) continue;
      ctx.fillStyle = '#090c14';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Active Monsters & Bosses (with pulsing Boss beacon)
    this.radarPulse = (this.radarPulse + 0.05) % 1;
    for (const m of monsters) {
      const pt = toCanvas(m.x, m.y);
      if (pt.x < -4 || pt.y < -4 || pt.x > W + 4 || pt.y > H + 4) continue;
      if (m.isBoss) {
        ctx.strokeStyle = `rgba(239, 68, 68, ${(1 - this.radarPulse) * 0.8})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4 + this.radarPulse * 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#090c14';
        ctx.fillRect(pt.x - 4, pt.y - 4, 8, 8);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(pt.x - 3, pt.y - 3, 6, 6);
      } else if (isRadar) {
        ctx.fillStyle =
          m.disposition === 'tamed' ? '#22d3ee' :
          m.disposition === 'passive' ? '#4ade80' :
          m.disposition === 'neutral' ? '#f59e0b' : '#ef4444';
        ctx.fillRect(Math.floor(pt.x) - 1, Math.floor(pt.y) - 1, 3, 3);
      }
    }

    // 7. Players (allies = crisp white/cyan dot; self = bold golden directional pointer + Radar sonar pulse!)
    for (const p of players) {
      const pt = toCanvas(p.x, p.y);
      if (p.id === self.id) {
        if (isRadar) {
          ctx.strokeStyle = `rgba(74, 222, 128, ${(1 - this.radarPulse) * 0.45})`;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 6 + this.radarPulse * 28, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (this.lastSelfMapX !== null && this.lastSelfMapY !== null) {
          const mvx = p.x - this.lastSelfMapX;
          const mvy = p.y - this.lastSelfMapY;
          if (mvx * mvx + mvy * mvy > 0.25) {
            this.lastArrowAngle = Math.atan2(mvy, mvx) + Math.PI / 2;
          }
        } else {
          this.lastArrowAngle =
            p.facing === 'up' ? 0 :
            p.facing === 'right' ? Math.PI / 2 :
            p.facing === 'down' ? Math.PI : -Math.PI / 2;
        }
        this.lastSelfMapX = p.x;
        this.lastSelfMapY = p.y;
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(this.lastArrowAngle);
        ctx.fillStyle = '#090c14';
        ctx.beginPath();
        ctx.moveTo(0, -7); ctx.lineTo(5.5, 5.5); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 5.5); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(0, -5); ctx.lineTo(4, 4); ctx.lineTo(0, 2); ctx.lineTo(-4, 4); ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = '#090c14';
        ctx.fillRect(pt.x - 3.5, pt.y - 3.5, 7, 7);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(pt.x - 2.5, pt.y - 2.5, 5, 5);
      }
    }

    // 8. Crisp Biome mini-labels in WORLD mode + Compass 'N' badge
    if (!isRadar) {
      ctx.font = 'bold 9px "Courier New", monospace';
      ctx.textAlign = 'center';
      const drawMiniTag = (txt: string, x: number, y: number) => {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(txt, x, y);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(txt, x, y);
      };
      drawMiniTag('N·SNOW', W * 0.5, H * 0.14);
      drawMiniTag('NE·CITADEL', W * 0.80, H * 0.20);
      drawMiniTag('BASE 64²', W * 0.5, H * 0.52);
      drawMiniTag('W·CITY', W * 0.16, H * 0.52);
      drawMiniTag('E·SWAMP', W * 0.84, H * 0.52);
      drawMiniTag('S·FOREST', W * 0.5, H * 0.88);
    }

    // North compass shield badge
    ctx.fillStyle = this.mapStyle === 'parchment' ? 'rgba(62, 42, 22, 0.88)' : 'rgba(10, 15, 24, 0.88)';
    ctx.fillRect(W / 2 - 9, 2, 18, 13);
    ctx.strokeStyle = this.mapStyle === 'tactical' ? '#22d3ee' : '#d4a64a';
    ctx.lineWidth = 1;
    ctx.strokeRect(W / 2 - 9, 2, 18, 13);
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f87171';
    ctx.fillText('N', W / 2, 12);
  }
}
