/**
 * Pixel Wilderness 3D — 64-Bit HD Pixel Art Texture (64x64) & Icon (32x32) Generator
 *
 * Generates crisp, hue-shifted, selective-outlined retro 64-bit PNG assets:
 * - 15 seamless 64x64 terrain & building block textures -> `client/public/assets/textures/`
 * - 16 crisp 32x32 survival RPG HUD icons              -> `client/public/assets/icons/`
 *
 * Zero external dependencies — reuses `encodePNG` from `scripts/lib/glbBuilder.mjs`.
 * Run: `npm run generate:pixel-art` (or `node scripts/generate-pixel-art-64bit.mjs --sync-manifest`)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePNG, hexToRgba } from './lib/glbBuilder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEX_DIR = path.resolve(__dirname, '../client/public/assets/textures');
const ICON_DIR = path.resolve(__dirname, '../client/public/assets/icons');
const MANIFEST_PATH = path.resolve(__dirname, '../client/public/assets/manifest.json');

function createCanvas(size, transparent = false) {
  const rgba = Buffer.alloc(size * size * 4, transparent ? 0 : 255);
  const px = (x, y, w, h, hex, a = 255) => {
    const [r, g, b, al] = hexToRgba(hex, a);
    const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(size, Math.floor(x + w)), y1 = Math.min(size, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px2 = x0; px2 < x1; px2++) {
        const off = (py * size + px2) * 4;
        rgba[off] = r; rgba[off + 1] = g; rgba[off + 2] = b; rgba[off + 3] = al;
      }
    }
  };
  const fill = (hex) => px(0, 0, size, size, hex);
  const ellipse = (cx, cy, rx, ry, fn) => {
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
      for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
        const nx = (x - cx) / rx, ny = (y - cy) / ry, d = nx * nx + ny * ny;
        if (d <= 1) { const col = fn(nx, ny, d); if (col) px(x, y, 1, 1, col); }
      }
    }
  };
  const outline = (hex) => {
    const [r, g, b, al] = hexToRgba(hex, 255);
    const cp = Buffer.from(rgba);
    const has = (x, y) => x >= 0 && y >= 0 && x < size && y < size && cp[(y * size + x) * 4 + 3] > 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const off = (y * size + x) * 4;
        if (cp[off + 3] === 0 && (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1))) {
          rgba[off] = r; rgba[off + 1] = g; rgba[off + 2] = b; rgba[off + 3] = al;
        }
      }
    }
  };
  return { rgba, px, fill, ellipse, outline, toPNG: () => encodePNG(size, size, rgba) };
}

// ============================================================================
// 1. 15 Seamless 64x64 Hue-Shifted Terrain & Block Textures
// ============================================================================
const TEXTURE_BUILDERS = {
  tile_0: (c) => { // Harmonious Painterly Meadow Grass (Lush, cohesive, zero visual noise!)
    c.fill('#4d9e48');
    // Soft broad organic patches for velvety depth
    for (let i = 0; i < 48; i++) {
      const x = (i * 19 + 5) % 60, y = (i * 13 + 7) % 60;
      c.px(x, y, 6, 4, i % 3 === 0 ? '#438f40' : i % 3 === 1 ? '#59ad50' : '#53a64b');
    }
    // Delicate sunlit grass tufts (low contrast, painterly hue-shifted)
    for (let i = 0; i < 18; i++) {
      const bx = (i * 23 + 4) % 58, by = (i * 17 + 8) % 58;
      c.px(bx, by + 1, 2, 3, '#397d38');
      c.px(bx + 2, by, 2, 3, '#6cc45c');
      if (i % 4 === 0) c.px(bx + 2, by - 1, 2, 1, '#9be082');
    }
  },
  tile_1: (c) => { // Velvety Deep Forest Floor (Rich emerald moss & subtle leaf litter — no repeating mushrooms!)
    c.fill('#326e37');
    for (let i = 0; i < 52; i++) {
      const x = (i * 23 + 3) % 60, y = (i * 17 + 9) % 60;
      c.px(x, y, 6, 4, i % 3 === 0 ? '#295d2f' : i % 3 === 1 ? '#3c7d3f' : '#2f6633');
    }
    for (let i = 0; i < 14; i++) {
      const bx = (i * 19 + 6) % 58, by = (i * 29 + 4) % 58;
      c.px(bx, by, 3, 2, i % 2 === 0 ? '#4d944c' : '#234f29');
    }
    // Tiny subtle warm fallen twig/leaf accent
    c.px(18, 42, 4, 2, '#5e4c36');
    c.px(44, 18, 3, 2, '#64a854');
  },
  tile_2: (c) => { // Luminous Crystal River Water (Seamless tileable for smooth UV flow!)
    c.fill('#2074b8');
    for (let y = 0; y < 64; y += 8) {
      const ox = (y * 3) % 32;
      c.px(ox, y, 28, 3, '#2c86cc');
      c.px((ox + 34) % 64, y + 3, 22, 3, '#19619e');
      c.px((ox + 6) % 64, y + 1, 14, 2, '#5cb4eb');
      if (y % 16 === 0) c.px((ox + 10) % 64, y + 1, 6, 1, '#b8eaff');
    }
  },
  tile_3: (c) => { // Warm Sunlit Desert Sand (Soft sculpted dunes)
    c.fill('#e3bf6f');
    for (let y = 4; y < 62; y += 12) {
      const ox = (y * 3) % 24;
      c.px(ox, y, 36, 4, '#edd085');
      c.px((ox + 8) % 64, y + 4, 30, 3, '#cfa655');
    }
    c.px(42, 40, 5, 3, '#ba9143'); c.px(43, 40, 3, 1, '#faecc0');
  },
  tile_4: (c) => { // Shimmering Turquoise Oasis Water (Seamless for UV flow)
    c.fill('#229db0');
    for (let y = 0; y < 64; y += 8) {
      const ox = (y * 5) % 32;
      c.px(ox, y, 26, 3, '#38b8c9');
      c.px((ox + 32) % 64, y + 3, 22, 3, '#198091');
      c.px((ox + 8) % 64, y + 1, 12, 2, '#7ce6f0');
      if (y % 16 === 0) c.px((ox + 12) % 64, y + 1, 5, 1, '#d9fdff');
    }
  },
  tile_5: (c) => { // Soft Crisp Snow Mountain
    c.fill('#dcecf7');
    for (let y = 6; y < 60; y += 14) {
      const ox = (y * 2) % 24;
      c.px(ox, y, 34, 4, '#eef7ff');
      c.px((ox + 16) % 44, y + 5, 24, 3, '#bdd6eb');
    }
    c.px(16, 18, 3, 3, '#ffffff'); c.px(48, 42, 2, 2, '#ffffff');
  },
  tile_6: (c) => { // Glacial Ice
    c.fill('#82c8f0');
    c.px(6, 8, 28, 4, '#eaf8ff'); c.px(12, 12, 22, 3, '#b8e6ff');
    c.px(26, 36, 30, 4, '#eaf8ff'); c.px(14, 50, 26, 2, '#5ca8d6');
  },
  tile_7: (c) => { // Atmospheric Dark Swamp Moss & Mud
    c.fill('#3b4f36');
    for (let i = 0; i < 42; i++) {
      c.px((i * 19 + 4) % 58, (i * 13 + 6) % 58, 7, 5, i % 3 === 0 ? '#2f402b' : i % 3 === 1 ? '#475e40' : '#354730');
    }
    c.px(12, 14, 18, 9, '#2b3a27');
    c.px(36, 38, 16, 8, '#4e6945');
  },
  tile_8: (c) => { // Glowing Swamp Poison Pool (Seamless for UV flow)
    c.fill('#477a1e');
    for (let y = 0; y < 64; y += 10) {
      const ox = (y * 5) % 28;
      c.px(ox, y, 24, 3, '#6eb524');
      c.px((ox + 6) % 64, y + 1, 10, 2, '#bef264');
      c.px((ox + 30) % 64, y + 4, 18, 3, '#335913');
    }
  },
  tile_9: (c) => { // Ancient Dungeon Runic Flagstone
    c.fill('#3d344d');
    for (let r = 0; r < 4; r++) {
      const y = r * 16, off = (r % 2) * 16;
      c.px(0, y, 64, 2, '#292136');
      for (let x = off; x < 96; x += 32) {
        const bx = x % 64;
        c.px(bx, y, 2, 16, '#292136');
        c.px((bx + 2) % 64, y + 2, 28, 12, '#483e5c');
        c.px((bx + 2) % 64, y + 2, 26, 2, '#5f5278');
      }
    }
    c.px(26, 27, 12, 2, '#a855f7'); c.px(31, 22, 2, 12, '#d8b4fe');
  },
  tile_10: (c) => { // Dungeon Fortress Wall
    c.fill('#282136');
    for (let r = 0; r < 4; r++) {
      const y = r * 16, off = (r % 2) * 16;
      c.px(0, y, 64, 2, '#171124');
      for (let x = off; x < 96; x += 32) { const bx = x % 64; c.px(bx, y, 2, 16, '#171124'); c.px((bx + 2) % 64, y + 2, 26, 3, '#493d61'); }
    }
  },
  tile_12: (c) => { // Soft Sunlit RPG Village Flagstone Road (Warm low-contrast mortar — zero harsh black grid!)
    c.fill('#857c6e');
    const slabs = [
      [2, 2, 29, 28, '#aba293'],
      [33, 2, 29, 14, '#a2998a'],
      [33, 18, 29, 12, '#b0a798'],
      [2, 32, 18, 30, '#a39a8b'],
      [22, 32, 40, 14, '#ada495'],
      [22, 48, 24, 14, '#a69d8e'],
      [48, 48, 14, 14, '#b3aa9b']
    ];
    for (const [x, y, w, h, base] of slabs) {
      c.px(x, y, w, h, base);
      c.px(x + 1, y + 1, w - 2, 2, '#c7bfb0');
      c.px(x, y + h - 2, w, 2, '#91887a');
    }
    // Subtle sunlit moss/pebble flecks in mortar corners
    c.px(31, 16, 2, 2, '#628a52');
    c.px(20, 46, 2, 2, '#628a52');
    c.px(10, 14, 4, 2, '#beb6a7');
    c.px(38, 38, 5, 2, '#beb6a7');
  },
  wood_bark: (c) => {
    c.fill('#6b4124');
    for (let x = 2; x < 64; x += 6) { c.px(x, 0, 2, 64, '#361e0f'); c.px(x + 2, (x * 5) % 44, 2, 18, '#96613a'); c.px(x + 3, (x * 3) % 48, 1, 10, '#c28859'); }
  },
  wood_plank: (c) => {
    c.fill('#9e6838');
    for (let y = 0; y < 64; y += 16) {
      c.px(0, y, 64, 2, '#472a13'); c.px(0, y + 2, 64, 3, '#cf945b'); c.px(0, y + 13, 64, 2, '#734822');
      c.px((y * 2 + 20) % 58, y, 2, 16, '#472a13');
    }
  },
  stone_block: (c) => {
    c.fill('#7a8494');
    for (let r = 0; r < 4; r++) {
      const y = r * 16, off = (r % 2) * 16;
      c.px(0, y, 64, 2, '#353c47');
      for (let x = off; x < 96; x += 32) { const bx = x % 64; c.px(bx, y, 2, 16, '#353c47'); c.px((bx + 2) % 64, y + 2, 26, 3, '#b8c3d4'); c.px((bx + 4) % 64, y + 2, 10, 2, '#e2e9f2'); }
    }
  }
};

// ============================================================================
// 2. 16 Crisp 32x32 Hue-Shifted RPG Survival HUD Icons (Transparent PNG)
// ============================================================================
function drawSwordIcon(c, blade, hi, dark, guard) {
  for (let i = 0; i < 16; i++) {
    c.px(11 + i, 20 - i, 4, 4, dark);
    c.px(12 + i, 19 - i, 3, 3, blade);
    c.px(12 + i, 19 - i, 1, 1, hi);
  }
  c.px(7, 19, 8, 3, guard); c.px(10, 16, 3, 9, guard);
  c.px(4, 23, 5, 5, '#6b4124'); c.px(3, 26, 3, 3, '#eab308');
  c.outline('#141b2d');
}

const ICON_BUILDERS = {
  wooden_sword: (c) => drawSwordIcon(c, '#a86e3c', '#e6b885', '#5e3819', '#8a5228'),
  stone_sword: (c) => drawSwordIcon(c, '#94a3b8', '#e2e8f0', '#475569', '#eab308'),
  iron_sword: (c) => drawSwordIcon(c, '#cbd5e1', '#ffffff', '#52688f', '#f59e0b'),
  dragon_blade: (c) => drawSwordIcon(c, '#f97316', '#fef08a', '#991b1b', '#fbbf24'),
  axe: (c) => {
    for (let i = 0; i < 18; i++) c.px(7 + i * 0.7, 25 - i * 0.85, 3, 3, i % 3 ? '#6b4124' : '#9c6838');
    c.px(15, 5, 11, 11, '#94a3b8'); c.px(17, 6, 8, 4, '#ffffff'); c.px(23, 8, 3, 7, '#cbd5e1');
    c.outline('#141b2d');
  },
  pickaxe: (c) => {
    for (let i = 0; i < 18; i++) c.px(7 + i * 0.8, 25 - i * 0.8, 3, 3, '#7c4a26');
    c.px(7, 6, 17, 4, '#94a3b8'); c.px(9, 6, 13, 2, '#f8fafc');
    c.px(20, 8, 5, 11, '#94a3b8'); c.px(22, 10, 2, 7, '#e2e8f0');
    c.outline('#141b2d');
  },
  bow: (c) => {
    c.px(9, 4, 4, 24, '#8a5832'); c.px(10, 5, 2, 22, '#cf945b');
    c.px(13, 4, 6, 3, '#6b4124'); c.px(13, 25, 6, 3, '#6b4124');
    c.px(18, 6, 2, 20, '#fef3c7');
    c.outline('#24110b');
  },
  healing_potion: (c) => {
    c.px(13, 4, 6, 4, '#c28550'); c.px(12, 8, 8, 4, '#93c5fd');
    c.ellipse(16, 20, 8.5, 8, (nx, ny) => ny < -0.25 ? '#93c5fd' : (-nx - ny > 0.4 ? '#fb7185' : -nx - ny > -0.2 ? '#dc2646' : '#881337'));
    c.px(11, 16, 2, 5, '#ffe4e6');
    c.outline('#2a0a1e');
  },
  water_flask: (c) => {
    c.px(13, 4, 6, 4, '#c28550'); c.px(12, 8, 8, 4, '#bae6fd');
    c.ellipse(16, 20, 8.5, 8, (nx, ny) => -nx - ny > 0.4 ? '#7dd3fc' : -nx - ny > -0.2 ? '#0ea5e9' : '#075985');
    c.px(11, 16, 2, 5, '#ffffff');
    c.outline('#0c2745');
  },
  cooked_meat: (c) => {
    c.ellipse(14, 16, 9, 6.5, (nx, ny) => ny < -0.2 ? '#ea580c' : ny < 0.3 ? '#b45309' : '#78350f');
    c.px(11, 13, 5, 2, '#fde047'); c.px(21, 14, 6, 4, '#f8fafc');
    c.outline('#2e1307');
  },
  wood: (c) => {
    c.px(4, 10, 24, 12, '#7c4a26'); c.px(4, 10, 24, 3, '#b57b47'); c.px(4, 19, 24, 3, '#472a13');
    c.px(21, 11, 6, 10, '#e3ba88'); c.px(23, 13, 2, 6, '#9c6838');
    c.outline('#24110b');
  },
  stone: (c) => {
    c.ellipse(16, 17, 10, 8, (nx, ny) => ny < -0.2 ? '#cbd5e1' : ny < 0.3 ? '#8c94a1' : '#4b525e');
    c.px(10, 12, 5, 3, '#f8fafc');
    c.outline('#181c24');
  },
  iron_ore: (c) => {
    c.ellipse(16, 17, 10, 8, (nx, ny) => ny < 0 ? '#8c94a1' : '#4b525e');
    c.px(10, 14, 5, 4, '#d98a52'); c.px(11, 14, 2, 2, '#ffd0a6');
    c.px(17, 18, 5, 4, '#d98a52'); c.px(18, 18, 2, 2, '#ffd0a6');
    c.outline('#181c24');
  },
  gold_ore: (c) => {
    c.ellipse(16, 17, 10, 8, (nx, ny) => ny < 0 ? '#8c94a1' : '#4b525e');
    c.px(10, 13, 6, 5, '#eab308'); c.px(11, 13, 3, 2, '#fef9c3');
    c.px(17, 17, 5, 5, '#eab308'); c.px(18, 17, 2, 2, '#fef9c3');
    c.outline('#181c24');
  },
  crystal: (c) => {
    for (let y = 4; y <= 27; y++) {
      const p = (y - 4) / 23, half = p < 0.3 ? Math.max(1, p * 24) : Math.max(2, 7 - p * 2);
      for (let x = 16 - half; x <= 16 + half; x++) c.px(x, y, 1, 1, x < 15 ? (p < 0.45 ? '#ffffff' : '#7dd3fc') : x < 18 ? '#38bdf8' : '#1d4ed8');
    }
    c.outline('#0b1538');
  },
  campfire: (c) => {
    c.px(6, 22, 20, 4, '#7c4a26'); c.px(9, 20, 14, 4, '#5c381c');
    c.ellipse(16, 16, 7, 8, (nx, ny) => ny > 0.2 ? '#fde047' : Math.abs(nx) < 0.4 ? '#f97316' : '#dc2626');
    c.px(14, 15, 4, 5, '#fef9c3');
    c.outline('#240e12');
  }
};

fs.mkdirSync(TEX_DIR, { recursive: true });
fs.mkdirSync(ICON_DIR, { recursive: true });

const manifestTextures = {};
for (const [key, fn] of Object.entries(TEXTURE_BUILDERS)) {
  const c = createCanvas(64, false);
  fn(c);
  const file = `${key}_64.png`;
  fs.writeFileSync(path.join(TEX_DIR, file), c.toPNG());
  manifestTextures[key] = file;
}

const manifestIcons = {};
for (const [key, fn] of Object.entries(ICON_BUILDERS)) {
  const c = createCanvas(32, true);
  fn(c);
  const file = `${key}_32.png`;
  fs.writeFileSync(path.join(ICON_DIR, file), c.toPNG());
  manifestIcons[key] = file;
}

if (process.argv.includes('--sync-manifest')) {
  let existing = { models: {}, textures: {}, icons: {}, audio: {} };
  try { existing = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')); } catch {}
  existing.textures = { ...(existing.textures || {}), ...manifestTextures };
  existing.icons = { ...(existing.icons || {}), ...manifestIcons };
  existing.note = '100% Aset 64-Bit Aktif: 54 model 3D .glb beranimasi + 15 tekstur blok 64x64 + 16 ikon HUD 32x32!';
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
  console.log(`Synced ${Object.keys(manifestTextures).length} textures & ${Object.keys(manifestIcons).length} icons to manifest.json`);
}

console.log(`Generated ${Object.keys(manifestTextures).length} (64x64) textures & ${Object.keys(manifestIcons).length} (32x32) icons!`);
