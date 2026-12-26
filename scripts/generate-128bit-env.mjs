/**
 * Pixel Wilderness 3D — 128-Bit HD Environment, Bump Relief & Tileset Generator
 *
 * Upgrades terrain & architectural surfaces to 128-Bit HD Pixel-Voxel standards:
 * - 15 crisp `128x128` painterly Albedo PNGs (`client/public/assets/textures/`)
 * - 5 crisp `128x128` Grayscale Relief/Bump Maps (`bump_*.png`) for real 3D PBR lighting
 * - 5 full `512x256` 128-Bit Biome Modular Tilesets (8x `128x128` tiles per biome)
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
          const t = al / 255;
          rgba[off] = Math.round(rgba[off] * (1 - t) + r * t);
          rgba[off + 1] = Math.round(rgba[off + 1] * (1 - t) + g * t);
          rgba[off + 2] = Math.round(rgba[off + 2] * (1 - t) + b * t);
          rgba[off + 3] = 255;
        }
      }
    }
  };
  const fill = (hex) => px(0, 0, W, H, hex);
  const gray = (x, y, w, h, v) => {
    const c = Math.max(0, Math.min(255, Math.round(v)));
    const hex = `#${c.toString(16).padStart(2, '0').repeat(3)}`;
    px(x, y, w, h, hex);
  };
  return { W, H, rgba, px, fill, gray, toPNG: () => encodePNG(W, H, rgba) };
}

// Deterministic hash for organic 128x128 painterly patterns
function h2(x, y, seed = 1) {
  let n = Math.imul(x + 37, 374761393) ^ Math.imul(y + 17, 668265263) ^ Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// ============================================================================
// 1. 15 Painterly 128x128 HD Pixel-Art Albedo Textures
// ============================================================================
const ALBEDO_128 = {
  tile_0: (c) => { // 128-Bit Velvety Sunlit Meadow Grass
    c.fill('#4d9e48');
    // Broad soft value clouds (4-tone painterly shading)
    for (let y = 0; y < 128; y += 8) {
      for (let x = 0; x < 128; x += 8) {
        const r = h2(x, y, 11);
        const col = r < 0.28 ? '#438f40' : r < 0.58 ? '#4d9e48' : r < 0.85 ? '#58ad4f' : '#65bc58';
        c.px(x, y, 8, 8, col);
      }
    }
    // Fine hue-shifted 128-bit grass blades & clover tufts
    for (let i = 0; i < 64; i++) {
      const bx = Math.floor(h2(i, 1, 21) * 122);
      const by = Math.floor(h2(i, 2, 22) * 122);
      c.px(bx, by + 2, 2, 4, '#367836');
      c.px(bx + 2, by + 1, 2, 5, '#68c259');
      if (i % 3 === 0) c.px(bx + 2, by, 2, 2, '#9be082');
      if (i % 7 === 0) c.px(bx + 4, by + 3, 2, 2, '#3d853c');
    }
  },
  tile_1: (c) => { // 128-Bit Deep Forest Emerald Moss & Leaf Litter
    c.fill('#316b36');
    for (let y = 0; y < 128; y += 8) {
      for (let x = 0; x < 128; x += 8) {
        const r = h2(x, y, 31);
        const col = r < 0.32 ? '#27592d' : r < 0.65 ? '#316b36' : r < 0.88 ? '#3c7d3e' : '#498f48';
        c.px(x, y, 8, 8, col);
      }
    }
    for (let i = 0; i < 48; i++) {
      const x = Math.floor(h2(i, 3, 33) * 122);
      const y = Math.floor(h2(i, 4, 34) * 122);
      c.px(x, y, 4, 2, i % 5 === 0 ? '#5c4934' : i % 2 === 0 ? '#4d964b' : '#224d27');
      if (i % 6 === 0) c.px(x + 1, y - 1, 2, 1, '#7cc26b');
    }
  },
  tile_2: (c) => { // 128-Bit Crystal River Water with Underwater Caustic Web
    c.fill('#1e72b5');
    for (let y = 0; y < 128; y += 4) {
      for (let x = 0; x < 128; x += 8) {
        const wave = Math.sin((x / 128) * Math.PI * 4 + (y / 128) * Math.PI * 2);
        const col = wave > 0.45 ? '#2f8dd1' : wave < -0.45 ? '#175c96' : '#2178bd';
        c.px(x, y, 8, 4, col);
      }
    }
    // Delicate luminous caustic ribbons (tile seamlessly for smooth UV scrolling!)
    for (let i = 0; i < 16; i++) {
      const y = i * 8;
      const ox = (i * 23) % 128;
      c.px(ox, y + 1, 34, 3, '#58b4eb', 190);
      c.px((ox + 8) % 128, y + 1, 16, 2, '#b8ecff', 210);
      c.px((ox + 54) % 128, y + 4, 28, 3, '#134d80', 150);
    }
  },
  tile_3: (c) => { // 128-Bit Sculpted Desert Dunes
    c.fill('#e3bf6e');
    for (let y = 0; y < 128; y += 4) {
      const shift = Math.round(Math.sin((y / 128) * Math.PI * 4) * 14);
      c.px(0, y, 128, 2, y % 16 < 6 ? '#f0d58c' : y % 16 < 12 ? '#e3bf6e' : '#cfa655');
      c.px((shift + 32 + 128) % 128, y, 42, 2, '#f7e4a8', 140);
    }
    for (let i = 0; i < 24; i++) {
      const x = Math.floor(h2(i, 5, 41) * 124), y = Math.floor(h2(i, 6, 42) * 124);
      c.px(x, y, 3, 2, i % 2 ? '#ba9143' : '#fff2c7');
    }
  },
  tile_4: (c) => { // 128-Bit Shimmering Turquoise Oasis Water
    c.fill('#1f9db0');
    for (let y = 0; y < 128; y += 4) {
      for (let x = 0; x < 128; x += 8) {
        const wave = Math.sin((x / 128) * Math.PI * 4 - (y / 128) * Math.PI * 2);
        c.px(x, y, 8, 4, wave > 0.4 ? '#35bacb' : wave < -0.4 ? '#157f91' : '#219db0');
      }
    }
    for (let i = 0; i < 16; i++) {
      const y = i * 8, ox = (i * 29) % 128;
      c.px(ox, y + 1, 32, 3, '#7ce8f2', 190);
      c.px((ox + 6) % 128, y + 1, 14, 2, '#e0feff', 220);
    }
  },
  tile_5: (c) => { // 128-Bit Crystalline Snowdrifts
    c.fill('#dcecf7');
    for (let y = 0; y < 128; y += 8) {
      for (let x = 0; x < 128; x += 8) {
        const r = h2(x, y, 51);
        c.px(x, y, 8, 8, r < 0.25 ? '#c6dced' : r < 0.7 ? '#dcecf7' : '#edf6fc');
      }
    }
    for (let i = 0; i < 18; i++) {
      const x = Math.floor(h2(i, 7, 52) * 122), y = Math.floor(h2(i, 8, 53) * 122);
      c.px(x, y, 4, 2, '#ffffff');
      if (i % 3 === 0) c.px(x + 1, y - 1, 2, 4, '#ffffff');
    }
  },
  tile_6: (c) => { // 128-Bit Reflective Glacial Ice with Deep Fractures
    c.fill('#82c8f0');
    for (let i = 0; i < 10; i++) {
      c.px((i * 19) % 110, (i * 13) % 118, 28, 5, '#b8e8ff', 190);
      c.px((i * 19 + 4) % 114, (i * 13 + 1) % 120, 14, 2, '#ffffff', 220);
    }
    // Crisp crystalline refraction cracks
    for (let s = 0; s < 48; s++) {
      c.px(16 + s * 2, 18 + Math.floor(s * 0.9), 2, 2, '#4f99c9');
      c.px(18 + s * 2, 18 + Math.floor(s * 0.9), 2, 2, '#e8f9ff');
    }
  },
  tile_7: (c) => { // 128-Bit Dark Swamp Organic Moss & Mud
    c.fill('#3a4f36');
    for (let y = 0; y < 128; y += 8) {
      for (let x = 0; x < 128; x += 8) {
        const r = h2(x, y, 71);
        c.px(x, y, 8, 8, r < 0.3 ? '#2c3d29' : r < 0.65 ? '#3a4f36' : '#4a6343');
      }
    }
    for (let i = 0; i < 28; i++) {
      const x = Math.floor(h2(i, 9, 72) * 120), y = Math.floor(h2(i, 10, 73) * 120);
      c.px(x, y, 6, 4, i % 4 === 0 ? '#5c7d4d' : '#253322');
    }
  },
  tile_8: (c) => { // 128-Bit Bioluminescent Swamp Poison Pool
    c.fill('#45781d');
    for (let y = 0; y < 128; y += 8) {
      const ox = (y * 3) % 128;
      c.px(ox, y, 36, 4, '#6ab324', 200);
      c.px((ox + 10) % 128, y + 1, 16, 2, '#bef264', 230);
      c.px((ox + 56) % 128, y + 4, 26, 3, '#2d5210', 180);
    }
    for (const [bx, by] of [[24, 34], [86, 22], [58, 92], [104, 78]]) {
      c.px(bx, by, 8, 8, '#84cc16');
      c.px(bx + 2, by + 2, 4, 4, '#ecfccb');
    }
  },
  tile_9: (c) => { // 128-Bit Ancient Dungeon Carved Runic Flagstones
    c.fill('#251e33');
    const slabs = [
      [3,3,58,28],[65,3,60,28],[3,35,38,28],[45,35,54,28],[103,35,22,28],
      [3,67,56,28],[63,67,62,28],[3,99,42,26],[49,99,48,26],[101,99,24,26]
    ];
    for (const [x, y, w, h] of slabs) {
      c.px(x, y, w, h, '#433957');
      c.px(x + 1, y + 1, w - 2, 3, '#63557d');
      c.px(x + 1, y + 1, 3, h - 2, '#574a70');
      c.px(x, y + h - 3, w, 3, '#312942');
    }
    // Glowing recessed amethyst rune sigil at tile center
    c.px(52, 62, 24, 3, '#a855f7');
    c.px(62, 50, 3, 26, '#a855f7');
    c.px(58, 58, 11, 11, '#c084fc');
    c.px(61, 61, 5, 5, '#f5d0fe');
  },
  tile_10: (c) => { // 128-Bit Dungeon Obsidian Fortress Wall
    c.fill('#161124');
    for (let r = 0; r < 4; r++) {
      const y = r * 32, off = (r % 2) * 32;
      for (let x = off; x < 160; x += 64) {
        const bx = x % 128;
        c.px(bx + 2, y + 2, 60, 28, '#2d253d');
        c.px(bx + 2, y + 2, 60, 4, '#4d4066');
        c.px(bx + 2, y + 26, 60, 4, '#1e182b');
      }
    }
  },
  tile_12: (c) => { // 128-Bit Sunlit Beveled Flagstone Road with Soft Moss Crevices
    c.fill('#827a6c');
    const slabs = [
      [3, 3, 58, 56, '#ada495'],
      [65, 3, 60, 28, '#a49b8c'],
      [65, 35, 60, 24, '#b3aa9b'],
      [3, 63, 36, 62, '#a59c8d'],
      [43, 63, 82, 28, '#b0a798'],
      [43, 95, 48, 30, '#a89f90'],
      [95, 95, 30, 30, '#b5ac9d']
    ];
    for (const [x, y, w, h, base] of slabs) {
      c.px(x, y, w, h, base);
      // Chamfered 128-bit top-left sunlight rim & bottom-right bevel shadow
      c.px(x + 2, y + 2, w - 4, 3, '#cfc7b8');
      c.px(x + 2, y + 2, 3, h - 4, '#c4bcad');
      c.px(x + 1, y + h - 3, w - 2, 3, '#8f8779');
      c.px(x + w - 3, y + 1, 3, h - 2, '#968e80');
      // Subtle weathered sandstone speckles
      for (let i = 0; i < 6; i++) {
        const sx = x + 6 + Math.floor(h2(x + i, y, 91) * Math.max(2, w - 14));
        const sy = y + 6 + Math.floor(h2(x, y + i, 92) * Math.max(2, h - 14));
        c.px(sx, sy, 4, 2, i % 2 ? '#c2baa9' : '#968d7f');
      }
    }
    // Delicate creeping emerald moss tucked into stone mortar intersections
    for (const [mx, my] of [[61, 31], [39, 61], [91, 93], [61, 59]]) {
      c.px(mx, my, 6, 5, '#4b8244');
      c.px(mx + 1, my + 1, 3, 2, '#6eb05d');
    }
  },
  wood_bark: (c) => {
    c.fill('#6b4124');
    for (let x = 0; x < 128; x += 8) {
      c.px(x, 0, 2, 128, '#3d2211');
      c.px(x + 2, 0, 4, 128, '#7d4d2c');
      c.px(x + 3, (x * 7) % 88, 2, 32, '#a66e43');
      c.px(x + 6, (x * 5) % 92, 2, 26, '#523019');
    }
  },
  wood_plank: (c) => {
    c.fill('#9c6637');
    for (let y = 0; y < 128; y += 32) {
      c.px(0, y, 128, 3, '#4a2b13');
      c.px(0, y + 3, 128, 5, '#cf945b');
      c.px(0, y + 26, 128, 4, '#734822');
      // Wood grain streaks & iron peg
      c.px(12, y + 12, 44, 2, '#b87d48');
      c.px(68, y + 18, 42, 2, '#825229');
      const seam = (y * 2 + 40) % 116;
      c.px(seam, y, 3, 32, '#4a2b13');
      c.px(seam + 6, y + 14, 4, 4, '#36261d');
    }
  },
  stone_block: (c) => {
    c.fill('#474f5c');
    for (let r = 0; r < 4; r++) {
      const y = r * 32, off = (r % 2) * 32;
      for (let x = off; x < 160; x += 64) {
        const bx = x % 128;
        c.px(bx + 2, y + 2, 60, 28, '#7e8899');
        c.px(bx + 2, y + 2, 60, 4, '#bcc6d6');
        c.px(bx + 4, y + 4, 24, 2, '#e2e9f2');
        c.px(bx + 2, y + 26, 60, 4, '#5e6675');
      }
    }
  }
};

// ============================================================================
// 2. 5 Grayscale 128x128 Relief/Bump Maps (for Three.js MeshStandardMaterial!)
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
    c.gray(0, 0, 128, 128, 36); // recessed mortar joints!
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
    // Deep carved rune trough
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
// 3. 5 Full 128-Bit Biome Modular Tilesets (`512x256` = 4x2 grid of `128x128`)
// ============================================================================
const BIOME_TILESETS = {
  forest:  { g:'#4d9e48', gD:'#387a38', gH:'#6ec95f', r:'#ada495', rH:'#d6cec0', w:'#1e72b5', wS:'#4cc4db', f:'#dff8ff', t1:'#1a5223', t2:'#2e7d3a', t3:'#66c959', t4:'#b8f285', wall:'#8c5a32', roof:'#a83c2f' },
  snow:    { g:'#dcecf7', gD:'#b2cde3', gH:'#ffffff', r:'#8091a6', rH:'#cbd5e1', w:'#2478b5', wS:'#7dd3fc', f:'#ffffff', t1:'#12382f', t2:'#1f5c4e', t3:'#d6eefc', t4:'#ffffff', wall:'#7d8a99', roof:'#3b6ea5' },
  desert:  { g:'#e3bf6e', gD:'#c49a47', gH:'#f7e1a0', r:'#c49a62', rH:'#ebd09e', w:'#1c99ab', wS:'#5eead4', f:'#e0fffa', t1:'#1c5e28', t2:'#328a3d', t3:'#68bd59', t4:'#fde047', wall:'#c79c63', roof:'#b84a27' },
  swamp:   { g:'#3a4f36', gD:'#263624', gH:'#58754e', r:'#5e4b3c', rH:'#876e5a', w:'#45781d', wS:'#84cc16', f:'#d9f99d', t1:'#262121', t2:'#423938', t3:'#6d9444', t4:'#bef264', wall:'#544438', roof:'#3f5c3a' },
  dungeon: { g:'#433954', gD:'#2b2338', gH:'#63547d', r:'#524866', rH:'#8273a1', w:'#3b1d6e', wS:'#9333ea', f:'#f0abfc', t1:'#1d1629', t2:'#35284d', t3:'#7e22ce', t4:'#e879f9', wall:'#4d465c', roof:'#5b21b6' }
};

function buildTileset512x256(b) {
  const cv = createCanvas(512, 256);
  const paintTile = (col, row, fn) => {
    const ox = col * 128, oy = row * 128;
    const px = (x, y, w, h, hex, a = 255) => cv.px(ox + x, oy + y, w, h, hex, a);
    fn(px);
  };
  // (0,0) Ground 128
  paintTile(0, 0, (px) => {
    px(0, 0, 128, 128, b.g);
    for (let i = 0; i < 60; i++) px((i * 29 + 5) % 120, (i * 19 + 7) % 120, 8, 5, i % 3 === 0 ? b.gD : b.gH);
  });
  // (1,0) Beveled Flagstone Road 128
  paintTile(1, 0, (px) => {
    px(0, 0, 128, 128, b.gD);
    for (const [x, y, w, h] of [[3,3,58,56],[65,3,60,28],[65,35,60,24],[3,63,36,62],[43,63,82,28],[43,95,48,30],[95,95,30,30]]) {
      px(x, y, w, h, b.r); px(x + 2, y + 2, w - 4, 4, b.rH);
    }
  });
  // (2,0) Caustic Water 128
  paintTile(2, 0, (px) => {
    px(0, 0, 128, 128, b.w);
    for (let y = 8; y < 120; y += 16) { px((y * 3) % 64, y, 48, 4, b.wS); px((y * 3 + 10) % 88, y, 22, 2, b.f); }
  });
  // (3,0) 3-Layer Shoreline Auto-Tile 128
  paintTile(3, 0, (px) => {
    px(0, 0, 128, 128, b.w);
    px(0, 0, 48, 128, b.g); px(42, 0, 10, 128, b.gD); px(52, 0, 18, 128, b.wS); px(52, 0, 6, 128, b.f);
  });
  // (0,1) Fortified Wall 128
  paintTile(0, 1, (px) => {
    px(0, 0, 128, 128, b.g);
    for (let x = 8; x < 120; x += 28) { px(x, 22, 22, 88, b.wall); px(x + 4, 14, 14, 12, b.rH); }
    px(0, 48, 128, 12, b.rH); px(0, 84, 128, 12, b.wall);
  });
  // (1,1) Sculpted Shingle Roof 128
  paintTile(1, 1, (px) => {
    px(0, 0, 128, 128, b.roof);
    for (let y = 0; y < 128; y += 20) { px(0, y, 128, 3, b.gD); px(0, y + 3, 128, 5, b.rH, 120); }
  });
  // (2,1) 4-Tier 128-Bit Tree 128
  paintTile(2, 1, (px) => {
    px(0, 0, 128, 128, b.g);
    px(48, 72, 32, 40, b.wall);
    px(16, 30, 96, 52, b.t1); px(24, 20, 80, 44, b.t2); px(34, 12, 60, 32, b.t3); px(44, 6, 38, 16, b.t4);
  });
  // (3,1) Beveled Plank Bridge 128
  paintTile(3, 1, (px) => {
    px(0, 0, 128, 128, b.w);
    px(0, 16, 128, 96, '#3d2414');
    for (let x = 4; x < 124; x += 20) { px(x, 20, 16, 88, b.wall); px(x, 20, 16, 6, b.rH); }
  });
  return cv.toPNG();
}

fs.mkdirSync(TEX_DIR, { recursive: true });
fs.mkdirSync(TILESET_DIR, { recursive: true });

let albedoBytes = 0;
for (const [key, fn] of Object.entries(ALBEDO_128)) {
  const cv = createCanvas(128, 128);
  fn(cv);
  const buf = cv.toPNG();
  fs.writeFileSync(path.join(TEX_DIR, `${key}_64.png`), buf);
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
for (const [id, b] of Object.entries(BIOME_TILESETS)) {
  const file = `tileset_${id}_512x256.png`;
  const buf = buildTileset512x256(b);
  fs.writeFileSync(path.join(TILESET_DIR, file), buf);
  manifestTilesets128[`${id}_128`] = file;
  tsBytes += buf.length;
}

if (process.argv.includes('--sync-manifest')) {
  let existing = { models: {}, textures: {}, icons: {}, sprites: {}, tilesets: {}, ui: {}, audio: {} };
  try { existing = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')); } catch {}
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
  existing.note = `${total} Aset 128-Bit HD Lengkap: ${counts.models} model 3D .glb + ${counts.textures} tekstur 128x128 + ${counts.bumpMaps} peta relief bumpMap + ${counts.icons} ikon 32x32 + ${counts.sprites} sprite sheet + ${counts.tilesets} tileset biome + ${counts.ui} aset UI 9-slice!`;
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
  console.log(`Synced 128-Bit bumpMaps (${counts.bumpMaps}) & tilesets to manifest.json (Total: ${total})`);
}

console.log(
  `Generated 15x 128x128 Albedo (${(albedoBytes / 1024).toFixed(1)} KB) + 5x 128x128 BumpMaps (${(bumpBytes / 1024).toFixed(1)} KB) + 5x 512x256 Tilesets (${(tsBytes / 1024).toFixed(1)} KB)`
);
