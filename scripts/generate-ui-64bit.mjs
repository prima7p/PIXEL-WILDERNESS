/**
 * Pixel Wilderness 3D — 64-Bit UI Pack Generator (`client/public/assets/ui/`)
 *
 * Generates 12 crisp nearest-neighbor pixel-art UI assets:
 * - 3x 9-slice panels (Wood-Gold, Neon 64-Bit, Obsidian Boss) `48x48`
 * - 3x 9-slice tactile buttons (Wood, Neon, Obsidian) `48x24`
 * - 4x Inventory/Hotbar rarity slot frames (Common, Rare, Epic, Legendary) `48x48`
 * - 1x Segmented Boss Health Bar frame `192x24`
 * - 1x Radar Minimap 9-slice bezel `48x48`
 *
 * Run: `npm run generate:ui`
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePNG, hexToRgba } from './lib/glbBuilder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../client/public/assets/ui');
const MANIFEST_PATH = path.resolve(__dirname, '../client/public/assets/manifest.json');

function makeCanvas(W, H) {
  const rgba = Buffer.alloc(W * H * 4, 0);
  const px = (x, y, w, h, hex, a = 255) => {
    const [r, g, b, al] = hexToRgba(hex, a);
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(W, Math.floor(x + w));
    const y1 = Math.min(H, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px2 = x0; px2 < x1; px2++) {
        const off = (py * W + px2) * 4;
        rgba[off] = r;
        rgba[off + 1] = g;
        rgba[off + 2] = b;
        rgba[off + 3] = al;
      }
    }
  };
  return { W, H, rgba, px };
}

function buildPanel9Slice({ outer, border, hi, inner, fill, rivet }) {
  const { W, H, rgba, px } = makeCanvas(48, 48);
  px(0, 0, W, H, outer);
  px(2, 2, W - 4, H - 4, border);
  // Top-left bevel highlight & bottom-right bevel shadow
  px(2, 2, W - 4, 2, hi);
  px(2, 2, 2, H - 4, hi);
  px(4, 4, W - 8, H - 8, inner);
  px(6, 6, W - 12, H - 12, fill, 238);
  // Inner crisp highlight line
  px(6, 6, W - 12, 1, hi, 95);
  // 4 corner pixel rivets
  for (const [rx, ry] of [[3, 3], [W - 7, 3], [3, H - 7], [W - 7, H - 7]]) {
    px(rx, ry, 4, 4, outer);
    px(rx + 1, ry + 1, 2, 2, rivet);
  }
  return encodePNG(W, H, rgba);
}

function buildButton9Slice({ outer, border, hi, fill, shade, rivet }) {
  const { W, H, rgba, px } = makeCanvas(48, 24);
  px(0, 0, W, H, outer);
  px(2, 2, W - 4, H - 4, border);
  px(3, 3, W - 6, H - 6, fill);
  px(3, 3, W - 6, 3, hi, 140);
  px(3, H - 6, W - 6, 3, shade);
  // Side corner bolts
  px(4, 4, 2, 2, rivet);
  px(W - 6, 4, 2, 2, rivet);
  px(4, H - 6, 2, 2, rivet);
  px(W - 6, H - 6, 2, 2, rivet);
  return encodePNG(W, H, rgba);
}

function buildSlotFrame({ outer, border, hi, fill, corner, glow }) {
  const { W, H, rgba, px } = makeCanvas(48, 48);
  px(0, 0, W, H, outer);
  px(2, 2, W - 4, H - 4, border);
  px(4, 4, W - 8, H - 8, fill, 242);
  // Recessed inner shadow top/left, light rim bottom/right
  px(4, 4, W - 8, 2, outer, 190);
  px(4, 4, 2, H - 8, outer, 190);
  px(4, H - 6, W - 8, 2, hi, 110);
  px(W - 6, 4, 2, H - 8, hi, 110);
  // Corner L-brackets for rarity tier readability
  const drawL = (x, y, dx, dy) => {
    px(x, y, 7, 2, corner);
    px(dx > 0 ? x : x + 5, y, 2, 7, corner);
    if (glow) px(x + (dx > 0 ? 1 : 4), y + (dy > 0 ? 1 : 4), 2, 2, glow);
  };
  drawL(1, 1, 1, 1);
  drawL(W - 8, 1, -1, 1);
  drawL(1, H - 8, 1, -1);
  drawL(W - 8, H - 8, -1, -1);
  return encodePNG(W, H, rgba);
}

function buildBossBarFrame() {
  const { W, H, rgba, px } = makeCanvas(192, 24);
  px(0, 0, W, H, '#12060a');
  px(2, 2, W - 4, H - 4, '#b45309');
  px(2, 2, W - 4, 2, '#fde047');
  px(4, 4, W - 8, H - 8, '#290d14', 240);
  // Ornate side skull-shield gems
  for (const sx of [3, W - 11]) {
    px(sx, 5, 8, 14, '#7f1d1d');
    px(sx + 2, 7, 4, 10, '#f59e0b');
    px(sx + 3, 9, 2, 6, '#fef08a');
  }
  // 25% / 50% / 75% phase ticks
  for (const frac of [0.25, 0.5, 0.75]) {
    const tx = Math.round(W * frac);
    px(tx - 1, 2, 2, 5, '#fde047');
    px(tx - 1, H - 7, 2, 5, '#fde047');
  }
  return encodePNG(W, H, rgba);
}

function buildMinimapFrame() {
  const { W, H, rgba, px } = makeCanvas(48, 48);
  px(0, 0, W, H, '#090d14');
  px(2, 2, W - 4, H - 4, '#c68d3a');
  px(2, 2, W - 4, 2, '#fde047');
  px(4, 4, W - 8, H - 8, '#1e293b');
  px(6, 6, W - 12, H - 12, '#000000', 0); // transparent center for map canvas!
  // Compass ticks N/S/E/W
  px(W / 2 - 2, 1, 4, 4, '#ef4444');
  px(W / 2 - 2, H - 5, 4, 4, '#fde047');
  px(1, H / 2 - 2, 4, 4, '#38bdf8');
  px(W - 5, H / 2 - 2, 4, 4, '#38bdf8');
  return encodePNG(W, H, rgba);
}

const UI_ASSETS = {
  panel_wood_9slice: () => buildPanel9Slice({ outer: '#140c07', border: '#c68d3a', hi: '#fde68a', inner: '#4a2e19', fill: '#1c1410', rivet: '#facc15' }),
  panel_neon_9slice: () => buildPanel9Slice({ outer: '#050412', border: '#22d3ee', hi: '#a5f3fc', inner: '#3b0764', fill: '#0b0a1c', rivet: '#e879f9' }),
  panel_obsidian_9slice: () => buildPanel9Slice({ outer: '#09060e', border: '#9333ea', hi: '#d8b4fe', inner: '#2e1065', fill: '#140e1f', rivet: '#fb923c' }),
  btn_wood_9slice: () => buildButton9Slice({ outer: '#140c07', border: '#b58038', hi: '#fde68a', fill: '#3a2618', shade: '#1e130c', rivet: '#facc15' }),
  btn_neon_9slice: () => buildButton9Slice({ outer: '#050412', border: '#22d3ee', hi: '#a5f3fc', fill: '#171336', shade: '#0a071a', rivet: '#e879f9' }),
  btn_obsidian_9slice: () => buildButton9Slice({ outer: '#09060e', border: '#a855f7', hi: '#e9d5ff', fill: '#281840', shade: '#140b24', rivet: '#fb923c' }),
  slot_common: () => buildSlotFrame({ outer: '#0e0a08', border: '#6b4c2e', hi: '#9c7349', fill: '#16110e', corner: '#94a3b8', glow: null }),
  slot_rare: () => buildSlotFrame({ outer: '#07121f', border: '#0284c7', hi: '#7dd3fc', fill: '#0c1829', corner: '#38bdf8', glow: '#e0f2fe' }),
  slot_epic: () => buildSlotFrame({ outer: '#12081f', border: '#9333ea', hi: '#d8b4fe', fill: '#1a0e2e', corner: '#c084fc', glow: '#f5d0fe' }),
  slot_legendary: () => buildSlotFrame({ outer: '#1c1004', border: '#d97706', hi: '#fef08a', fill: '#24170a', corner: '#facc15', glow: '#ffffff' }),
  boss_bar_frame: () => buildBossBarFrame(),
  minimap_frame: () => buildMinimapFrame()
};

fs.mkdirSync(OUT_DIR, { recursive: true });
const manifestUi = {};
let totalBytes = 0;

for (const [key, gen] of Object.entries(UI_ASSETS)) {
  const file = `${key}.png`;
  const buf = gen();
  fs.writeFileSync(path.join(OUT_DIR, file), buf);
  manifestUi[key] = file;
  totalBytes += buf.length;
}

if (process.argv.includes('--sync-manifest')) {
  let existing = { models: {}, textures: {}, icons: {}, sprites: {}, tilesets: {}, audio: {} };
  try { existing = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')); } catch {}
  existing.ui = manifestUi;
  const counts = {
    models: Object.keys(existing.models || {}).length,
    textures: Object.keys(existing.textures || {}).length,
    icons: Object.keys(existing.icons || {}).length,
    sprites: Object.keys(existing.sprites || {}).length,
    tilesets: Object.keys(existing.tilesets || {}).length,
    ui: Object.keys(existing.ui || {}).length
  };
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  existing.note = `${total} Aset 64-Bit Lengkap: ${counts.models} model 3D .glb + ${counts.textures} tekstur 64x64 + ${counts.icons} ikon 32x32 + ${counts.sprites} sprite sheet + ${counts.tilesets} tileset biome + ${counts.ui} aset UI 9-slice!`;
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
  console.log(`Synced ${counts.ui} UI PNG assets to manifest.json (Total: ${total})`);
}

console.log(`Generated ${Object.keys(manifestUi).length} UI 64-bit PNGs (${(totalBytes / 1024).toFixed(1)} KB total) in ${OUT_DIR}`);
