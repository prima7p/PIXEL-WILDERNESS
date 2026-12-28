/**
 * Pixel Wilderness 3D — 128×128 Hybrid Sub-Grid Environment, Autotile & Props Generator
 *
 * Implements Web-Browser HD Pixel Art 128×128 production standards:
 * 1. Hybrid Sub-Grid Pipeline: `px2()` (64×64 base shapes, 2×2 blocks) + `px1()` (crisp 1×1 detail cracks,
 *    leaf tips, stone edges, specular glints & mortar shadows) with a locked harmonious palette.
 * 2. 20 Crisp `128×128` Albedo PNGs (`tile_0..16`, `wood_bark`, `wood_plank`, `stone_block`)
 *    covering all 5 Biomes + 4 Rare Sub-Biomes (`Mushroom`, `Crystal`, `Firelands`, `Feygrove`).
 * 3. 5 Crisp `128×128` Grayscale Relief/Bump Maps (`bump_*.png`) for real 3D PBR lighting.
 * 4. 9 Modular Biome Tileset Atlases (`1024×512`, safely ≤ 2048×2048 WebGL cap = 32× `128×128` tiles):
 *    - Rows 0–1 (16 tiles): 4-bit N/E/S/W Autotile edge & corner transitions
 *    - Row 2 (0–3): 4 Ground Scatter micro-variations (anti copy-paste repetition)
 *    - Row 2 (4–7): Road, Curb, Fortified Wall, Shingle Roof
 *    - Row 3 (0–7): Caustic Water, Shore Foam, Wood/Stone Bridges, Cliff, Ruin, Sacred & Landmark tiles
 * 5. 9 Separate Transparent Props Sheets (`512×256` = 4 freestanding biome props with crisp 1px dark outline).
 *
 * Run: `npm run generate:128bit`
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePNG, hexToRgba } from './lib/glbBuilder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEX_DIR = path.resolve(__dirname, '../client/public/assets/textures');
const TILESET_DIR = path.resolve(__dirname, '../client/public/assets/tilesets');
const MANIFEST_PATH = path.resolve(__dirname, '../client/public/assets/manifest.json');

function createCanvas(W, H = W, transparent = false) {
  const rgba = Buffer.alloc(W * H * 4, transparent ? 0 : 255);
  const px = (x, y, w, h, hex, a = 255) => {
    const [r, g, b, al] = hexToRgba(hex, a);
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(W, Math.floor(x + w));
    const y1 = Math.min(H, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px2 = x0; px2 < x1; px2++) {
        const off = (py * W + px2) * 4;
        if (al >= 255) {
          rgba[off] = r; rgba[off + 1] = g; rgba[off + 2] = b; rgba[off + 3] = 255;
        } else {
          const dstA = rgba[off + 3] / 255;
          const srcA = al / 255;
          const outA = srcA + dstA * (1 - srcA);
          if (outA <= 0) continue;
          rgba[off] = Math.round((r * srcA + rgba[off] * dstA * (1 - srcA)) / outA);
          rgba[off + 1] = Math.round((g * srcA + rgba[off + 1] * dstA * (1 - srcA)) / outA);
          rgba[off + 2] = Math.round((b * srcA + rgba[off + 2] * dstA * (1 - srcA)) / outA);
          rgba[off + 3] = Math.round(outA * 255);
        }
      }
    }
  };
  // Hybrid Sub-Grid helpers: 64×64 base scale (2×2 px) + 128×128 1×1 detail pass
  const px2 = (gx, gy, gw, gh, hex, a = 255) => px(gx * 2, gy * 2, gw * 2, gh * 2, hex, a);
  const px1 = (x, y, w, h, hex, a = 255) => px(x, y, w, h, hex, a);
  const fill = (hex) => px(0, 0, W, H, hex);
  const gray = (x, y, w, h, v) => {
    const c = Math.max(0, Math.min(255, Math.round(v)));
    const hex = `#${c.toString(16).padStart(2, '0').repeat(3)}`;
    px(x, y, w, h, hex);
  };
  // Crisp 1px dark selective outline around opaque silhouettes on transparent prop canvases
  const applyOutline = (outlineHex = '#0b101d') => {
    const [or, og, ob] = hexToRgba(outlineHex, 255);
    const snap = Buffer.from(rgba);
    const isOpaque = (x, y) => x >= 0 && y >= 0 && x < W && y < H && snap[(y * W + x) * 4 + 3] > 180;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (isOpaque(x, y)) continue;
        if (isOpaque(x - 1, y) || isOpaque(x + 1, y) || isOpaque(x, y - 1) || isOpaque(x, y + 1)) {
          const off = (y * W + x) * 4;
          rgba[off] = or; rgba[off + 1] = og; rgba[off + 2] = ob; rgba[off + 3] = 255;
        }
      }
    }
  };
  return { W, H, rgba, px, px2, px1, fill, gray, applyOutline, toPNG: () => encodePNG(W, H, rgba) };
}

// Deterministic hash for seamless 128×128 organic painterly patterns
function h2(x, y, seed = 1) {
  let n = Math.imul(x + 37, 374761393) ^ Math.imul(y + 17, 668265263) ^ Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// Reusable 1×1 HD micro-grain accent pass (keeps 128×128 lush without noisy static)
function microDetailPass(c, seed, hiHex, shHex, count = 110) {
  for (let i = 0; i < count; i++) {
    const x = Math.floor(h2(i, 1, seed) * 126);
    const y = Math.floor(h2(i, 2, seed + 7) * 126);
    c.px1(x, y, 2, 1, i % 2 === 0 ? hiHex : shHex, 85);
  }
}

// ============================================================================
// 1. 20 Hybrid Sub-Grid 128×128 Albedo Textures (5 Biomes + 4 Sub-Biomes)
// ============================================================================
const ALBEDO_128 = {
  tile_0: (c) => { // Sunlit JRPG Meadow Grass (warm harmonious 128×128, zero harsh black noise!)
    c.fill('#58ad4a');
    for (let gy = 0; gy < 64; gy += 4) {
      for (let gx = 0; gx < 64; gx += 4) {
        const r = h2(gx, gy, 11);
        c.px2(gx, gy, 4, 4, r < 0.24 ? '#4d9e44' : r < 0.62 ? '#58ad4a' : r < 0.88 ? '#65ba52' : '#73c75a');
      }
    }
    for (let i = 0; i < 64; i++) {
      const bx = Math.floor(h2(i, 1, 21) * 122);
      const by = Math.floor(h2(i, 2, 22) * 122);
      c.px1(bx, by + 2, 2, 4, '#438f3d');
      c.px1(bx + 2, by + 1, 2, 5, '#76cc5c');
      c.px1(bx + 2, by, 1, 2, '#b6f28a'); // sunlit 1×1 grass blade tip
      if (i % 8 === 0) c.px1(bx + 4, by + 3, 2, 1, '#3d8538');
    }
    for (const [fx, fy, col] of [[24, 34, '#fef08a'], [94, 84, '#e0f2fe'], [64, 20, '#ffffff']]) {
      c.px1(fx, fy, 3, 3, col); c.px1(fx + 1, fy + 1, 1, 1, '#ffffff');
    }
    microDetailPass(c, 19, '#c7f59d', '#3b8236', 75);
  },
  tile_1: (c) => { // Velvety Sun-Dappled Deep Forest Floor
    c.fill('#397a41');
    for (let gy = 0; gy < 64; gy += 4) {
      for (let gx = 0; gx < 64; gx += 4) {
        const r = h2(gx, gy, 31);
        c.px2(gx, gy, 4, 4, r < 0.30 ? '#2f6937' : r < 0.65 ? '#397a41' : r < 0.88 ? '#468c4a' : '#549e54');
      }
    }
    for (let i = 0; i < 54; i++) {
      const x = Math.floor(h2(i, 3, 33) * 122);
      const y = Math.floor(h2(i, 4, 34) * 122);
      c.px1(x, y, 4, 2, i % 6 === 0 ? '#7a5a3a' : i % 2 === 0 ? '#57a653' : '#285c30');
      c.px1(x + 1, y - 1, 2, 1, i % 6 === 0 ? '#b58958' : '#8fd67c');
    }
    microDetailPass(c, 39, '#9be089', '#204d27', 80);
  },
  tile_2: (c) => { // Vivid Sunlit Crystal River Water with Diagonal Caustic Ribbons
    c.fill('#1b82c4');
    for (let gy = 0; gy < 64; gy += 2) {
      for (let gx = 0; gx < 64; gx += 4) {
        const wave = Math.sin((gx / 64) * Math.PI * 4 + (gy / 64) * Math.PI * 2);
        c.px2(gx, gy, 4, 2, wave > 0.42 ? '#34a0de' : wave < -0.42 ? '#166ca8' : '#2088cc');
      }
    }
    for (let i = 0; i < 16; i++) {
      const y = i * 8, ox = (i * 23) % 128;
      c.px1(ox, y + 1, 36, 3, '#69c9f5', 200);
      c.px1((ox + 8) % 128, y + 1, 18, 1, '#e0f8ff', 240);
      c.px1((ox + 54) % 128, y + 4, 28, 2, '#125a8f', 150);
    }
  },
  tile_3: (c) => { // Sculpted Desert Dunes + 1×1 Wind Ripples
    c.fill('#e3bf6e');
    for (let y = 0; y < 128; y += 4) {
      const shift = Math.round(Math.sin((y / 128) * Math.PI * 4) * 14);
      c.px1(0, y, 128, 2, y % 16 < 6 ? '#f0d58c' : y % 16 < 12 ? '#e3bf6e' : '#cfa655');
      c.px1((shift + 32 + 128) % 128, y, 42, 1, '#fff3c4', 180);
      c.px1((shift + 36 + 128) % 128, y + 2, 34, 1, '#b58a3e', 110);
    }
    for (let i = 0; i < 32; i++) {
      const x = Math.floor(h2(i, 5, 41) * 124), y = Math.floor(h2(i, 6, 42) * 124);
      c.px1(x, y, 3, 2, i % 2 ? '#b3873b' : '#fff5d1');
      c.px1(x, y, 1, 1, '#ffffff', 150);
    }
  },
  tile_4: (c) => { // Shimmering Turquoise Oasis Water
    c.fill('#1f9db0');
    for (let gy = 0; gy < 64; gy += 2) {
      for (let gx = 0; gx < 64; gx += 4) {
        const wave = Math.sin((gx / 64) * Math.PI * 4 - (gy / 64) * Math.PI * 2);
        c.px2(gx, gy, 4, 2, wave > 0.4 ? '#35bacb' : wave < -0.4 ? '#157f91' : '#219db0');
      }
    }
    for (let i = 0; i < 16; i++) {
      const y = i * 8, ox = (i * 29) % 128;
      c.px1(ox, y + 1, 32, 3, '#7ce8f2', 190);
      c.px1((ox + 6) % 128, y + 1, 14, 1, '#f0ffff', 235);
    }
  },
  tile_5: (c) => { // Crystalline Snowdrifts + 1×1 Ice Sparkles
    c.fill('#dcecf7');
    for (let gy = 0; gy < 64; gy += 4) {
      for (let gx = 0; gx < 64; gx += 4) {
        const r = h2(gx, gy, 51);
        c.px2(gx, gy, 4, 4, r < 0.25 ? '#c6dced' : r < 0.7 ? '#dcecf7' : '#edf6fc');
      }
    }
    for (let i = 0; i < 24; i++) {
      const x = Math.floor(h2(i, 7, 52) * 122), y = Math.floor(h2(i, 8, 53) * 122);
      c.px1(x, y, 3, 1, '#ffffff');
      c.px1(x + 1, y - 1, 1, 3, '#ffffff');
      if (i % 4 === 0) c.px1(x, y + 2, 4, 1, '#9fc4e0', 140);
    }
  },
  tile_6: (c) => { // Reflective Glacial Ice with Crisp 1×1 Fracture Lines
    c.fill('#82c8f0');
    for (let i = 0; i < 10; i++) {
      c.px1((i * 19) % 110, (i * 13) % 118, 28, 5, '#b8e8ff', 190);
      c.px1((i * 19 + 4) % 114, (i * 13 + 1) % 120, 14, 1, '#ffffff', 235);
    }
    for (let s = 0; s < 56; s++) {
      const cx = (14 + s * 2) % 126;
      const cy = (16 + Math.floor(s * 0.92)) % 126;
      c.px1(cx, cy, 1, 2, '#3d86b8');
      c.px1(cx + 1, cy, 1, 1, '#f0fbff');
    }
  },
  tile_7: (c) => { // Dark Swamp Organic Moss & Mud
    c.fill('#3a4f36');
    for (let gy = 0; gy < 64; gy += 4) {
      for (let gx = 0; gx < 64; gx += 4) {
        const r = h2(gx, gy, 71);
        c.px2(gx, gy, 4, 4, r < 0.3 ? '#2c3d29' : r < 0.65 ? '#3a4f36' : '#4a6343');
      }
    }
    for (let i = 0; i < 34; i++) {
      const x = Math.floor(h2(i, 9, 72) * 120), y = Math.floor(h2(i, 10, 73) * 120);
      c.px1(x, y, 6, 4, i % 4 === 0 ? '#5c7d4d' : '#233020');
      c.px1(x + 1, y, 3, 1, i % 4 === 0 ? '#85ad6d' : '#3a4f36');
    }
    microDetailPass(c, 77, '#7ca362', '#1a2418', 95);
  },
  tile_8: (c) => { // Bioluminescent Swamp Poison Pool
    c.fill('#45781d');
    for (let y = 0; y < 128; y += 8) {
      const ox = (y * 3) % 128;
      c.px1(ox, y, 36, 4, '#6ab324', 200);
      c.px1((ox + 10) % 128, y + 1, 16, 1, '#d9f99d', 240);
      c.px1((ox + 56) % 128, y + 4, 26, 3, '#2d5210', 180);
    }
    for (const [bx, by] of [[24, 34], [86, 22], [58, 92], [104, 78]]) {
      c.px1(bx, by, 8, 8, '#84cc16');
      c.px1(bx + 2, by + 2, 4, 4, '#ecfccb');
      c.px1(bx + 2, by + 2, 2, 1, '#ffffff');
    }
  },
  tile_9: (c) => { // Ancient Dungeon Carved Runic Flagstones + 1×1 Chiseled Cracks
    c.fill('#20192e');
    const slabs = [
      [3,3,58,28],[65,3,60,28],[3,35,38,28],[45,35,54,28],[103,35,22,28],
      [3,67,56,28],[63,67,62,28],[3,99,42,26],[49,99,48,26],[101,99,24,26]
    ];
    for (const [x, y, w, h] of slabs) {
      c.px1(x, y, w, h, '#433957');
      c.px1(x + 1, y + 1, w - 2, 2, '#695b85');
      c.px1(x + 1, y + 1, 2, h - 2, '#5a4d73');
      c.px1(x, y + h - 2, w, 2, '#2d253d');
      // 1×1 fine stone fracture
      c.px1(x + Math.floor(w * 0.4), y + 4, 1, 8, '#282038');
      c.px1(x + Math.floor(w * 0.4) + 1, y + 10, 5, 1, '#282038');
    }
    // Glowing recessed amethyst rune sigil at tile center
    c.px1(52, 62, 24, 3, '#a855f7');
    c.px1(62, 50, 3, 26, '#a855f7');
    c.px1(58, 58, 11, 11, '#c084fc');
    c.px1(61, 61, 5, 5, '#fae8ff');
    c.px1(63, 63, 1, 1, '#ffffff');
  },
  tile_10: (c) => { // Dungeon Obsidian Fortress Wall + 1×1 Carved Brick Edges
    c.fill('#140f21');
    for (let r = 0; r < 4; r++) {
      const y = r * 32, off = (r % 2) * 32;
      for (let x = off; x < 160; x += 64) {
        const bx = x % 128;
        c.px1(bx + 2, y + 2, 60, 28, '#2d253d');
        c.px1(bx + 2, y + 2, 60, 3, '#52456e');
        c.px1(bx + 4, y + 3, 24, 1, '#78669c'); // 1×1 top chamfer gleam
        c.px1(bx + 2, y + 27, 60, 3, '#1c1629');
        c.px1(bx + 18, y + 8, 1, 10, '#191324');
      }
    }
  },
  tile_11: (c) => { // Dungeon Iron Spike Trap (NEW 128×128 Hybrid!)
    c.fill('#211a2e');
    c.px1(4, 4, 120, 120, '#3e334f');
    c.px1(6, 6, 116, 3, '#63547d');
    c.px1(6, 119, 116, 3, '#261e33');
    c.px1(12, 12, 104, 104, '#2d243b');
    for (const [sx, sy] of [[24, 24], [84, 24], [24, 84], [84, 84], [54, 54]]) {
      c.px1(sx, sy, 20, 20, '#14111d'); // recessed hole
      c.px1(sx + 3, sy + 3, 14, 14, '#52525b');
      c.px1(sx + 5, sy + 5, 10, 10, '#cbd5e1');
      c.px1(sx + 7, sy + 6, 4, 4, '#ffffff'); // razor spike tip gleam
      c.px1(sx + 9, sy + 10, 3, 4, '#dc2626'); // danger glint
    }
  },
  tile_12: (c) => { // Warm Sunlit Medieval Sandstone Cobblestone Road + Rounded Stones & Creeping Moss!
    c.fill('#7c6e58'); // warm earthen-sand mortar instead of cold prison-gray!
    const slabs = [
      [3, 3, 56, 54, '#cbbba0'], [63, 3, 60, 26, '#c2b296'], [63, 33, 60, 24, '#d1c2a7'],
      [3, 61, 36, 62, '#c4b498'], [43, 61, 80, 28, '#cfc0a5'], [43, 93, 46, 30, '#c6b69a'], [93, 93, 30, 30, '#d4c5aa']
    ];
    for (const [x, y, w, h, base] of slabs) {
      // Rounded chamfered cobble stone silhouette (softened corners!)
      c.px1(x + 2, y, w - 4, h, base);
      c.px1(x, y + 2, w, h - 4, base);
      c.px1(x + 3, y + 1, w - 6, 3, '#ebe1cc'); // warm sunlit top bevel
      c.px1(x + 1, y + 3, 2, h - 6, '#e0d4bc');
      c.px1(x + 2, y + h - 3, w - 4, 2, '#a39378'); // cool underside shade
      c.px1(x + w - 3, y + 2, 2, h - 4, '#ab9b80');
      // Subtle 1×1 weathered sandstone crack & speckles
      c.px1(x + 9, y + Math.floor(h * 0.5), Math.min(12, w - 16), 1, '#9c8c72');
      for (let i = 0; i < 6; i++) {
        const sx = x + 6 + Math.floor(h2(x + i, y, 91) * Math.max(2, w - 14));
        const sy = y + 6 + Math.floor(h2(x, y + i, 92) * Math.max(2, h - 14));
        c.px1(sx, sy, 3, 1, i % 2 ? '#e3d8c1' : '#a8997f');
      }
    }
    // Lush creeping emerald moss in stone mortar joints
    for (const [mx, my] of [[58, 29], [38, 59], [88, 91], [59, 57], [4, 58]]) {
      c.px1(mx, my, 7, 5, '#4b8f44');
      c.px1(mx + 1, my + 1, 4, 2, '#78c963');
      c.px1(mx + 2, my + 1, 2, 1, '#bbf79e');
    }
  },
  tile_13: (c) => { // Sub-Biome: Mushroom Forest (NEW 128×128 Bioluminescent Violet Floor!)
    c.fill('#452763');
    for (let gy = 0; gy < 64; gy += 4) {
      for (let gx = 0; gx < 64; gx += 4) {
        const r = h2(gx, gy, 131);
        c.px2(gx, gy, 4, 4, r < 0.3 ? '#321a4a' : r < 0.65 ? '#452763' : r < 0.88 ? '#5a3580' : '#6e429c');
      }
    }
    // Luminous mycelial rings & 1×1 floating neon spores
    for (let i = 0; i < 36; i++) {
      const x = Math.floor(h2(i, 1, 133) * 120), y = Math.floor(h2(i, 2, 134) * 120);
      c.px1(x, y, 5, 3, i % 3 === 0 ? '#7c3aed' : '#2e1645');
      if (i % 4 === 0) { c.px1(x + 1, y, 2, 2, '#e879f9'); c.px1(x + 1, y, 1, 1, '#ffffff'); }
      if (i % 7 === 0) c.px1(x + 3, y + 1, 2, 1, '#67e8f9');
    }
    microDetailPass(c, 139, '#f0abfc', '#210f33', 95);
  },
  tile_14: (c) => { // Sub-Biome: Crystal Forest (NEW 128×128 Glacial Azure + Crimson Shards!)
    c.fill('#bfe4fa');
    for (let gy = 0; gy < 64; gy += 4) {
      for (let gx = 0; gx < 64; gx += 4) {
        const r = h2(gx, gy, 141);
        c.px2(gx, gy, 4, 4, r < 0.28 ? '#99ccf0' : r < 0.68 ? '#bfe4fa' : '#e0f4ff');
      }
    }
    // 1×1 refraction fractures & ruby-crystal flecks
    for (let i = 0; i < 24; i++) {
      const x = Math.floor(h2(i, 3, 143) * 116), y = Math.floor(h2(i, 4, 144) * 116);
      c.px1(x, y, 10, 2, '#7cc2eb');
      c.px1(x + 1, y, 6, 1, '#ffffff');
      if (i % 5 === 0) {
        c.px1(x + 3, y + 3, 4, 4, '#e11d48');
        c.px1(x + 4, y + 3, 2, 2, '#fda4af');
        c.px1(x + 4, y + 3, 1, 1, '#ffffff');
      }
    }
  },
  tile_15: (c) => { // Sub-Biome: Firelands / Obsidian Wastes (NEW 128×128 Basalt + Molten Cracks!)
    c.fill('#21191d');
    for (let gy = 0; gy < 64; gy += 4) {
      for (let gx = 0; gx < 64; gx += 4) {
        const r = h2(gx, gy, 151);
        c.px2(gx, gy, 4, 4, r < 0.32 ? '#140f12' : r < 0.68 ? '#21191d' : '#30242b');
      }
    }
    // Glowing 1×1 volcanic magma veins threading across cooled basalt
    for (let i = 0; i < 6; i++) {
      let vx = (i * 23 + 8) % 120;
      let vy = (i * 19 + 6) % 120;
      for (let s = 0; s < 18; s++) {
        c.px1(vx % 126, vy % 126, 3, 2, '#b91c1c');
        c.px1((vx + 1) % 126, vy % 126, 2, 1, '#f97316');
        if (s % 3 === 0) c.px1((vx + 1) % 126, vy % 126, 1, 1, '#fef08a');
        vx += s % 2 === 0 ? 2 : 1;
        vy += s % 3 === 0 ? 2 : 1;
      }
    }
    microDetailPass(c, 159, '#4a3840', '#0a0709', 100);
  },
  tile_16: (c) => { // Sub-Biome: Feygrove Sakura Meadow (NEW 128×128 Fairy Glade + Pink Petals!)
    c.fill('#3b9c58');
    for (let gy = 0; gy < 64; gy += 4) {
      for (let gx = 0; gx < 64; gx += 4) {
        const r = h2(gx, gy, 161);
        c.px2(gx, gy, 4, 4, r < 0.28 ? '#2c7d46' : r < 0.62 ? '#3b9c58' : '#52b86d');
      }
    }
    for (let i = 0; i < 42; i++) {
      const x = Math.floor(h2(i, 5, 163) * 122), y = Math.floor(h2(i, 6, 164) * 122);
      c.px1(x, y + 1, 2, 4, '#246b3b');
      c.px1(x + 2, y, 2, 4, '#6ee794');
      if (i % 3 === 0) { // fallen 1×1 sakura petals!
        c.px1(x + 3, y + 2, 3, 2, '#f472b6');
        c.px1(x + 3, y + 2, 1, 1, '#fdf2f8');
      } else if (i % 11 === 0) {
        c.px1(x + 1, y, 2, 2, '#fde047');
      }
    }
    microDetailPass(c, 169, '#bbf7d0', '#1d5730', 85);
  },
  wood_bark: (c) => {
    c.fill('#6b4124');
    for (let x = 0; x < 128; x += 8) {
      c.px1(x, 0, 2, 128, '#3b2110');
      c.px1(x + 2, 0, 4, 128, '#7d4d2c');
      c.px1(x + 3, (x * 7) % 88, 2, 32, '#a87044');
      c.px1(x + 3, (x * 7) % 88, 1, 14, '#c78c5c'); // 1×1 ridge highlight
      c.px1(x + 6, (x * 5) % 92, 2, 26, '#4f2e18');
    }
  },
  wood_plank: (c) => {
    c.fill('#9c6637');
    for (let y = 0; y < 128; y += 32) {
      c.px1(0, y, 128, 3, '#472912');
      c.px1(0, y + 3, 128, 4, '#cf945b');
      c.px1(0, y + 3, 128, 1, '#e6b27c');
      c.px1(0, y + 27, 128, 3, '#734822');
      c.px1(12, y + 12, 44, 1, '#b87d48');
      c.px1(68, y + 18, 42, 1, '#825229');
      const seam = (y * 2 + 40) % 116;
      c.px1(seam, y, 2, 32, '#472912');
      c.px1(seam + 6, y + 14, 4, 4, '#2e2018');
      c.px1(seam + 7, y + 15, 1, 1, '#94a3b8');
    }
  },
  stone_block: (c) => {
    c.fill('#454d59');
    for (let r = 0; r < 4; r++) {
      const y = r * 32, off = (r % 2) * 32;
      for (let x = off; x < 160; x += 64) {
        const bx = x % 128;
        c.px1(bx + 2, y + 2, 60, 28, '#7e8899');
        c.px1(bx + 2, y + 2, 60, 3, '#bcc6d6');
        c.px1(bx + 4, y + 3, 24, 1, '#edf2f7');
        c.px1(bx + 2, y + 27, 60, 3, '#5c6473');
        c.px1(bx + 22, y + 10, 1, 8, '#4f5766');
      }
    }
  }
};

// ============================================================================
// 2. 5 Grayscale 128×128 Relief/Bump Maps (for Three.js MeshStandardMaterial)
// ============================================================================
const BUMP_128 = {
  bump_ground_128: (c) => {
    c.gray(0, 0, 128, 128, 128);
    for (let y = 0; y < 128; y += 4) {
      for (let x = 0; x < 128; x += 4) {
        c.gray(x, y, 4, 4, 105 + h2(x, y, 101) * 58);
      }
    }
  },
  bump_cobble_128: (c) => {
    c.gray(0, 0, 128, 128, 36);
    const slabs = [
      [3,3,58,56],[65,3,60,28],[65,35,60,24],[3,63,36,62],[43,63,82,28],[43,95,48,30],[95,95,30,30]
    ];
    for (const [x, y, w, h] of slabs) {
      c.gray(x, y, w, h, 185);
      c.gray(x + 3, y + 3, w - 6, h - 6, 228);
      c.gray(x + 6, y + 6, w - 12, h - 12, 244);
    }
  },
  bump_dungeon_128: (c) => {
    c.gray(0, 0, 128, 128, 32);
    const slabs = [
      [3,3,58,28],[65,3,60,28],[3,35,38,28],[45,35,54,28],[103,35,22,28],
      [3,67,56,28],[63,67,62,28],[3,99,42,26],[49,99,48,26],[101,99,24,26]
    ];
    for (const [x, y, w, h] of slabs) {
      c.gray(x, y, w, h, 195);
      c.gray(x + 3, y + 3, w - 6, h - 6, 238);
    }
    c.gray(52, 62, 24, 3, 20);
    c.gray(62, 50, 3, 26, 20);
  },
  bump_water_128: (c) => {
    for (let y = 0; y < 128; y += 2) {
      for (let x = 0; x < 128; x += 2) {
        const w = Math.sin((x / 128) * Math.PI * 6 + (y / 128) * Math.PI * 4) * 0.5 +
                  Math.cos((y / 128) * Math.PI * 8 - (x / 128) * Math.PI * 2) * 0.5;
        c.gray(x, y, 2, 2, 128 + w * 110);
      }
    }
  },
  bump_wood_128: (c) => {
    c.gray(0, 0, 128, 128, 190);
    for (let y = 0; y < 128; y += 32) {
      c.gray(0, y, 128, 3, 30);
      c.gray(0, y + 3, 128, 4, 240);
      c.gray(0, y + 27, 128, 3, 130);
    }
  }
};

// ============================================================================
// 3. 9 Modular Biome Palettes (5 Core Biomes + 4 Rare Fantasy Sub-Biomes!)
// ============================================================================
const BIOME_TILESETS = {
  forest:   { g:'#4d9e48', gD:'#367836', gH:'#6ec95f', accent:'#fde047', r:'#ada495', rH:'#d6cec0', w:'#1e72b5', wS:'#4cc4db', f:'#dff8ff', t1:'#1a5223', t2:'#2e7d3a', t3:'#66c959', t4:'#b8f285', wall:'#8c5a32', roof:'#a83c2f', core: true },
  snow:     { g:'#dcecf7', gD:'#b2cde3', gH:'#ffffff', accent:'#38bdf8', r:'#8091a6', rH:'#cbd5e1', w:'#2478b5', wS:'#7dd3fc', f:'#ffffff', t1:'#12382f', t2:'#1f5c4e', t3:'#d6eefc', t4:'#ffffff', wall:'#7d8a99', roof:'#3b6ea5', core: true },
  desert:   { g:'#e3bf6e', gD:'#c49a47', gH:'#f7e1a0', accent:'#fb923c', r:'#c49a62', rH:'#ebd09e', w:'#1c99ab', wS:'#5eead4', f:'#e0fffa', t1:'#1c5e28', t2:'#328a3d', t3:'#68bd59', t4:'#fde047', wall:'#c79c63', roof:'#b84a27', core: true },
  swamp:    { g:'#3a4f36', gD:'#263624', gH:'#58754e', accent:'#bef264', r:'#5e4b3c', rH:'#876e5a', w:'#45781d', wS:'#84cc16', f:'#d9f99d', t1:'#262121', t2:'#423938', t3:'#6d9444', t4:'#bef264', wall:'#544438', roof:'#3f5c3a', core: true },
  dungeon:  { g:'#433954', gD:'#2b2338', gH:'#63547d', accent:'#c084fc', r:'#524866', rH:'#8273a1', w:'#3b1d6e', wS:'#9333ea', f:'#f0abfc', t1:'#1d1629', t2:'#35284d', t3:'#7e22ce', t4:'#e879f9', wall:'#4d465c', roof:'#5b21b6', core: true },
  feygrove: { g:'#3b9c58', gD:'#297542', gH:'#6ee794', accent:'#f472b6', r:'#c7bfb0', rH:'#f1ece1', w:'#2492b8', wS:'#7dd3fc', f:'#fdf2f8', t1:'#9d174d', t2:'#db2777', t3:'#f472b6', t4:'#fbcfe8', wall:'#7c4a26', roof:'#be185d', core: false },
  mushroom: { g:'#452763', gD:'#2f1847', gH:'#6e429c', accent:'#67e8f9', r:'#63547d', rH:'#a78bfa', w:'#3b1d6e', wS:'#a855f7', f:'#f5d0fe', t1:'#4c1d95', t2:'#7c3aed', t3:'#c084fc', t4:'#67e8f9', wall:'#4c3866', roof:'#6d28d9', core: false },
  crystal:  { g:'#bfe4fa', gD:'#8cc2e8', gH:'#f0f9ff', accent:'#f43f5e', r:'#7ea5c4', rH:'#dbeafe', w:'#0284c7', wS:'#38bdf8', f:'#ffffff', t1:'#881337', t2:'#e11d48', t3:'#fb7185', t4:'#fecdd3', wall:'#64748b', roof:'#0369a1', core: false },
  firelands:{ g:'#21191d', gD:'#120d10', gH:'#382a32', accent:'#f97316', r:'#45363d', rH:'#6e5762', w:'#b91c1c', wS:'#f97316', f:'#fef08a', t1:'#450a0a', t2:'#991b1b', t3:'#ea580c', t4:'#fde047', wall:'#2b2229', roof:'#9a3412', core: false }
};

function paintGroundBase(px, b, variant = 0) {
  px(0, 0, 128, 128, b.g);
  for (let gy = 0; gy < 64; gy += 4) {
    for (let gx = 0; gx < 64; gx += 4) {
      const r = h2(gx + variant * 19, gy + variant * 31, 701 + variant);
      px(gx * 2, gy * 2, 8, 8, r < 0.28 ? b.gD : r < 0.72 ? b.g : b.gH);
    }
  }
  // 4 Micro-Scatter variations (anti copy-paste!)
  const count = variant === 0 ? 28 : variant === 1 ? 46 : variant === 2 ? 36 : 52;
  for (let i = 0; i < count; i++) {
    const x = Math.floor(h2(i, 1 + variant, 811) * 120);
    const y = Math.floor(h2(i, 2 + variant, 812) * 120);
    if (variant === 1 && i % 4 === 0) {
      // Smooth scattered pebbles
      px(x, y, 5, 3, b.r); px(x + 1, y, 3, 1, b.rH);
    } else if (variant === 2 && i % 5 === 0) {
      // Accent flora / petals / glowing specks
      px(x, y, 3, 3, b.accent); px(x + 1, y, 1, 1, '#ffffff');
    } else {
      px(x, y, 4, 2, i % 2 === 0 ? b.gD : b.gH);
      px(x + 1, y - 1, 1, 2, b.gH);
    }
  }
}

// Legacy-compatible 512×256 sheet (8 tiles) for core biomes
function buildTileset512x256(b) {
  const cv = createCanvas(512, 256);
  const paintTile = (col, row, fn) => {
    const ox = col * 128, oy = row * 128;
    const px = (x, y, w, h, hex, a = 255) => cv.px(ox + x, oy + y, w, h, hex, a);
    fn(px);
  };
  paintTile(0, 0, (px) => paintGroundBase(px, b, 0));
  paintTile(1, 0, (px) => {
    px(0, 0, 128, 128, b.gD);
    for (const [x, y, w, h] of [[3,3,58,56],[65,3,60,28],[65,35,60,24],[3,63,36,62],[43,63,82,28],[43,95,48,30],[95,95,30,30]]) {
      px(x, y, w, h, b.r); px(x + 2, y + 2, w - 4, 3, b.rH); px(x + 6, y + Math.floor(h / 2), 10, 1, b.gD);
    }
  });
  paintTile(2, 0, (px) => {
    px(0, 0, 128, 128, b.w);
    for (let y = 8; y < 120; y += 16) { px((y * 3) % 64, y, 48, 4, b.wS); px((y * 3 + 10) % 88, y, 22, 1, b.f); }
  });
  paintTile(3, 0, (px) => {
    px(0, 0, 128, 128, b.w);
    px(0, 0, 48, 128, b.g); px(42, 0, 10, 128, b.gD); px(52, 0, 18, 128, b.wS); px(52, 0, 5, 128, b.f);
  });
  paintTile(0, 1, (px) => {
    px(0, 0, 128, 128, b.g);
    for (let x = 8; x < 120; x += 28) { px(x, 22, 22, 88, b.wall); px(x + 4, 14, 14, 12, b.rH); }
    px(0, 48, 128, 12, b.rH); px(0, 84, 128, 12, b.wall);
  });
  paintTile(1, 1, (px) => {
    px(0, 0, 128, 128, b.roof);
    for (let y = 0; y < 128; y += 20) { px(0, y, 128, 3, b.gD); px(0, y + 3, 128, 4, b.rH, 130); }
  });
  paintTile(2, 1, (px) => {
    paintGroundBase(px, b, 2);
    px(48, 72, 32, 40, b.wall);
    px(16, 30, 96, 52, b.t1); px(24, 20, 80, 44, b.t2); px(34, 12, 60, 32, b.t3); px(44, 6, 38, 16, b.t4);
  });
  paintTile(3, 1, (px) => {
    px(0, 0, 128, 128, b.w);
    px(0, 16, 128, 96, '#3d2414');
    for (let x = 4; x < 124; x += 20) { px(x, 20, 16, 88, b.wall); px(x, 20, 16, 5, b.rH); }
  });
  return cv.toPNG();
}

// ============================================================================
// 4. Modular 1024×512 Biome Autotile + Ground Scatter Atlas (32× `128×128`)
// ============================================================================
function buildAutotileAtlas1024x512(b) {
  const cv = createCanvas(1024, 512);
  const paintTile = (col, row, fn) => {
    const ox = col * 128, oy = row * 128;
    const px = (x, y, w, h, hex, a = 255) => cv.px(ox + x, oy + y, w, h, hex, a);
    fn(px);
  };

  // Rows 0–1 (16 Tiles): 4-Bit Autotile Mask (bit0=N, bit1=E, bit2=S, bit3=W exposed to water/cliff)
  for (let mask = 0; mask < 16; mask++) {
    const col = mask % 8;
    const row = Math.floor(mask / 8);
    paintTile(col, row, (px) => {
      paintGroundBase(px, b, mask % 4);
      const n = (mask & 1) !== 0;
      const e = (mask & 2) !== 0;
      const s = (mask & 4) !== 0;
      const w = (mask & 8) !== 0;
      if (n) { px(0, 0, 128, 18, b.w); px(0, 18, 128, 6, b.wS); px(0, 22, 128, 3, b.f); px(0, 25, 128, 5, b.gD); }
      if (s) { px(0, 110, 128, 18, b.w); px(0, 104, 128, 6, b.wS); px(0, 103, 128, 3, b.f); px(0, 98, 128, 5, b.gD); }
      if (w) { px(0, 0, 18, 128, b.w); px(18, 0, 6, 128, b.wS); px(22, 0, 3, 128, b.f); px(25, 0, 5, 128, b.gD); }
      if (e) { px(110, 0, 18, 128, b.w); px(104, 0, 6, 128, b.wS); px(103, 0, 3, 128, b.f); px(98, 0, 5, 128, b.gD); }
    });
  }

  // Row 2 (Cols 0–3): 4 Dedicated Ground Scatter Micro-Variations
  for (let v = 0; v < 4; v++) {
    paintTile(v, 2, (px) => paintGroundBase(px, b, v));
  }
  // Row 2 (Cols 4–7): Flagstone Road, Curb, Fortified Wall, Shingle Roof
  paintTile(4, 2, (px) => {
    px(0, 0, 128, 128, b.gD);
    for (const [x, y, w, h] of [[3,3,58,56],[65,3,60,28],[65,35,60,24],[3,63,36,62],[43,63,82,28],[43,95,48,30],[95,95,30,30]]) {
      px(x, y, w, h, b.r); px(x + 2, y + 2, w - 4, 3, b.rH); px(x + 8, y + Math.floor(h / 2), 12, 1, b.gD);
    }
  });
  paintTile(5, 2, (px) => {
    paintGroundBase(px, b, 1);
    px(0, 18, 128, 92, b.r); px(0, 14, 128, 6, b.rH); px(0, 108, 128, 6, b.gD);
  });
  paintTile(6, 2, (px) => {
    px(0, 0, 128, 128, b.gD);
    for (let r = 0; r < 4; r++) {
      const y = r * 32, off = (r % 2) * 32;
      for (let x = off; x < 160; x += 64) {
        const bx = x % 128;
        px(bx + 2, y + 2, 60, 28, b.wall); px(bx + 2, y + 2, 60, 3, b.rH); px(bx + 2, y + 27, 60, 3, b.gD);
      }
    }
  });
  paintTile(7, 2, (px) => {
    px(0, 0, 128, 128, b.roof);
    for (let y = 0; y < 128; y += 16) {
      px(0, y, 128, 2, b.gD); px(0, y + 2, 128, 3, b.rH, 130);
      for (let x = (y % 32 === 0 ? 0 : 16); x < 128; x += 32) px(x, y, 2, 16, b.gD, 150);
    }
  });

  // Row 3 (Cols 0–7): Caustic Water, Shore Foam, Wood Bridge, Stone Bridge, Cliff, Ruin, Sacred, Landmark
  paintTile(0, 3, (px) => {
    px(0, 0, 128, 128, b.w);
    for (let y = 8; y < 120; y += 16) { px((y * 3) % 64, y, 48, 4, b.wS); px((y * 3 + 10) % 88, y, 22, 1, b.f); }
  });
  paintTile(1, 3, (px) => {
    px(0, 0, 128, 128, b.w);
    px(0, 16, 128, 10, b.wS); px(0, 20, 128, 3, b.f);
    px(0, 96, 128, 10, b.wS); px(0, 99, 128, 3, b.f);
  });
  paintTile(2, 3, (px) => {
    px(0, 0, 128, 128, b.w); px(0, 16, 128, 96, '#3d2414');
    for (let x = 4; x < 124; x += 20) { px(x, 20, 16, 88, b.wall); px(x, 20, 16, 5, b.rH); }
  });
  paintTile(3, 3, (px) => {
    px(0, 0, 128, 128, b.w); px(0, 14, 128, 100, b.gD);
    for (let x = 4; x < 124; x += 24) { px(x, 18, 20, 92, b.r); px(x, 18, 20, 5, b.rH); }
  });
  paintTile(4, 3, (px) => {
    px(0, 0, 128, 24, b.g); px(0, 24, 128, 8, b.gD);
    px(0, 32, 128, 96, b.wall);
    for (let x = 8; x < 120; x += 24) { px(x, 38, 16, 82, b.r); px(x + 2, 40, 12, 6, b.rH); }
  });
  paintTile(5, 3, (px) => {
    paintGroundBase(px, b, 1);
    px(16, 16, 96, 96, b.r); px(20, 20, 88, 88, b.gD); px(24, 24, 80, 80, b.r);
    px(26, 26, 76, 4, b.rH); px(52, 24, 2, 80, b.gD);
  });
  paintTile(6, 3, (px) => {
    paintGroundBase(px, b, 2);
    px(24, 24, 80, 80, b.gD); px(30, 30, 68, 68, b.r);
    px(48, 48, 32, 32, b.accent); px(56, 56, 16, 16, '#ffffff');
  });
  paintTile(7, 3, (px) => {
    paintGroundBase(px, b, 3);
    px(16, 16, 96, 96, b.t1); px(28, 28, 72, 72, b.t2); px(42, 42, 44, 44, b.t3); px(54, 54, 20, 20, b.accent);
  });

  return cv.toPNG();
}

// ============================================================================
// 5. Separate Transparent Biome Props Sheet (`512×256` = 4 Freestanding Props)
// ============================================================================
function buildPropsSheet512x256(b) {
  const cv = createCanvas(512, 256, true);
  // Prop 0 (0..127): Signature 128-Bit Tree / Giant Flora
  cv.px(52, 140, 24, 86, b.wall); cv.px(56, 144, 8, 78, b.rH, 120);
  cv.px(16, 76, 96, 74, b.t1); cv.px(24, 54, 80, 64, b.t2);
  cv.px(34, 34, 60, 48, b.t3); cv.px(46, 22, 36, 26, b.t4);
  cv.px(44, 84, 8, 6, b.accent); cv.px(78, 66, 8, 6, b.accent);

  // Prop 1 (128..255): Sculpted Biome Boulder + Ore/Crystal Vein
  cv.px(154, 152, 76, 72, b.gD); cv.px(162, 136, 60, 80, b.r);
  cv.px(168, 138, 42, 22, b.rH); cv.px(176, 168, 18, 14, b.accent); cv.px(180, 170, 6, 4, '#ffffff');

  // Prop 2 (256..383): Biome Crystal Cluster / Mushroom / Bush Accent
  cv.px(292, 144, 56, 80, b.t2); cv.px(306, 96, 28, 126, b.t3);
  cv.px(312, 102, 10, 74, b.t4); cv.px(314, 106, 4, 24, '#ffffff');
  cv.px(278, 160, 20, 62, b.accent); cv.px(344, 154, 20, 68, b.accent);

  // Prop 3 (384..511): Ruin Pillar / Biome Lantern Monument
  cv.px(420, 198, 56, 28, b.r); cv.px(424, 200, 48, 6, b.rH);
  cv.px(430, 86, 36, 114, b.wall); cv.px(434, 90, 12, 106, b.rH, 130);
  cv.px(422, 68, 52, 22, b.r); cv.px(426, 70, 44, 6, b.rH);
  cv.px(438, 42, 20, 26, b.accent); cv.px(444, 48, 8, 12, '#ffffff');

  cv.applyOutline('#0b101d');
  return cv.toPNG();
}

fs.mkdirSync(TEX_DIR, { recursive: true });
fs.mkdirSync(TILESET_DIR, { recursive: true });

const manifestTextures = {};
let albedoBytes = 0;
for (const [key, fn] of Object.entries(ALBEDO_128)) {
  const cv = createCanvas(128, 128);
  fn(cv);
  const buf = cv.toPNG();
  const file = `${key}_64.png`;
  fs.writeFileSync(path.join(TEX_DIR, file), buf);
  manifestTextures[key] = file;
  albedoBytes += buf.length;
}

const manifestBumps = {};
let bumpBytes = 0;
for (const [key, fn] of Object.entries(BUMP_128)) {
  const cv = createCanvas(128, 128);
  fn(cv);
  const buf = cv.toPNG();
  const file = `${key}.png`;
  fs.writeFileSync(path.join(TEX_DIR, file), buf);
  manifestBumps[key] = file;
  bumpBytes += buf.length;
}

const manifestTilesets128 = {};
let tsBytes = 0;
let autoBytes = 0;
let propBytes = 0;
for (const [id, b] of Object.entries(BIOME_TILESETS)) {
  if (b.core) {
    const file = `tileset_${id}_512x256.png`;
    const buf = buildTileset512x256(b);
    fs.writeFileSync(path.join(TILESET_DIR, file), buf);
    manifestTilesets128[`${id}_128`] = file;
    tsBytes += buf.length;
  }
  const autoFile = `tileset_${id}_autotile_1024x512.png`;
  const autoBuf = buildAutotileAtlas1024x512(b);
  fs.writeFileSync(path.join(TILESET_DIR, autoFile), autoBuf);
  manifestTilesets128[`${id}_autotile_128`] = autoFile;
  autoBytes += autoBuf.length;

  const propFile = `props_${id}_512x256.png`;
  const propBuf = buildPropsSheet512x256(b);
  fs.writeFileSync(path.join(TILESET_DIR, propFile), propBuf);
  manifestTilesets128[`${id}_props_128`] = propFile;
  propBytes += propBuf.length;
}

if (process.argv.includes('--sync-manifest')) {
  let existing = { models: {}, textures: {}, icons: {}, sprites: {}, tilesets: {}, ui: {}, audio: {} };
  try { existing = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')); } catch {}
  existing.textures = { ...(existing.textures || {}), ...manifestTextures };
  existing.bumpMaps = manifestBumps;
  existing.tilesets = { ...(existing.tilesets || {}), ...manifestTilesets128 };
  const counts = {
    models: Object.keys(existing.models || {}).length,
    textures: Object.keys(existing.textures || {}).length,
    bumpMaps: Object.keys(existing.bumpMaps || {}).length,
    icons: Object.keys(existing.icons || {}).length,
    sprites: Object.keys(existing.sprites || {}).length,
    tilesets: Object.keys(existing.tilesets || {}).length,
    ui: Object.keys(existing.ui || {}).length
  };
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  existing.note = `${total} Aset 128-Bit HD Lengkap: ${counts.models} model 3D .glb + ${counts.textures} tekstur Hybrid 128x128 + ${counts.bumpMaps} peta relief bumpMap + ${counts.sprites} sprite sheet + ${counts.tilesets} tileset autotile & props modular + ${counts.ui} aset UI 9-slice!`;
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
  console.log(`Synced 128-Bit Hybrid textures (${counts.textures}), bumpMaps (${counts.bumpMaps}), & modular tilesets (${counts.tilesets}) to manifest.json (Total: ${total})`);
}

console.log(
  `Generated 20x 128x128 Hybrid Albedo (${(albedoBytes / 1024).toFixed(1)} KB) + 5x BumpMaps (${(bumpBytes / 1024).toFixed(1)} KB) + 5x 512x256 Core (${(tsBytes / 1024).toFixed(1)} KB) + 9x 1024x512 Autotile Atlases (${(autoBytes / 1024).toFixed(1)} KB) + 9x 512x256 Props Sheets (${(propBytes / 1024).toFixed(1)} KB)`
);
