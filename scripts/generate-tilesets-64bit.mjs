/**
 * Pixel Wilderness 3D — 5-Biome 64-Bit Modular Tileset Generator (`256x128` PNG each)
 *
 * Generates 5 complete 4x2 modular tilesets (each containing 8 crisp 64x64 tiles:
 * Ground, Cobble Path, Water, Shoreline Auto-Tile, Palisade/Wall, Roof, Tree/Flora, Bridge)
 * into `client/public/assets/tilesets/`.
 *
 * Run: `npm run generate:tilesets`
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePNG, hexToRgba } from './lib/glbBuilder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../client/public/assets/tilesets');
const MANIFEST_PATH = path.resolve(__dirname, '../client/public/assets/manifest.json');

const BIOMES = {
  forest:  { gBase:'#3f7f44', gDark:'#2c5e33', gHi:'#62b35e', path:'#a89a7c', pathEdge:'#73654e', water:'#226ca8', waterRim:'#7bd4fc', waterDeep:'#144470', tree1:'#1a5223', tree2:'#2d7d35', tree3:'#59c75d', trunk:'#6b4124', wall:'#8c5a32', wallHi:'#bf854d', roof:'#a83c2f' },
  snow:    { gBase:'#c5dced', gDark:'#92b3cf', gHi:'#ebf6ff', path:'#7d8fa6', pathEdge:'#4a5a70', water:'#3693c9', waterRim:'#d9f5ff', waterDeep:'#1b5a85', tree1:'#143d32', tree2:'#216150', tree3:'#e8f6ff', trunk:'#59361e', wall:'#7d8a99', wallHi:'#bac7d6', roof:'#3b6ea5' },
  desert:  { gBase:'#d6b165', gDark:'#a8813b', gHi:'#f5dc98', path:'#ba8c56', pathEdge:'#7d5932', water:'#1e96a6', waterRim:'#99f6ff', waterDeep:'#115d69', tree1:'#1c5e28', tree2:'#2f8a3c', tree3:'#f43f5e', trunk:'#8a5d34', wall:'#c79c63', wallHi:'#edd09f', roof:'#b84a27' },
  swamp:   { gBase:'#374734', gDark:'#222e21', gHi:'#526b49', path:'#5c5446', pathEdge:'#363027', water:'#47781c', waterRim:'#bef264', waterDeep:'#24420a', tree1:'#2e2626', tree2:'#473c3b', tree3:'#789e47', trunk:'#3b2d2b', wall:'#544438', wallHi:'#7a6453', roof:'#3f5c3a' },
  dungeon: { gBase:'#3e354d', gDark:'#221c2e', gHi:'#5d5073', path:'#5a5269', pathEdge:'#2e283b', water:'#3b1d6e', waterRim:'#c084fc', waterDeep:'#1e0b3d', tree1:'#231c30', tree2:'#392e4f', tree3:'#a855f7', trunk:'#2d253d', wall:'#4d465c', wallHi:'#7b7191', roof:'#5b21b6' }
};

function buildBiomeTileset256x128(b) {
  const W = 256, H = 128;
  const rgba = Buffer.alloc(W * H * 4, 255);

  const paintTile = (col, row, fn) => {
    const ox = col * 64, oy = row * 64;
    const px = (x, y, w, h, hex, a = 255) => {
      const [r, g, bl, al] = hexToRgba(hex, a);
      const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
      const x1 = Math.min(64, Math.floor(x + w)), y1 = Math.min(64, Math.floor(y + h));
      for (let py = y0; py < y1; py++) {
        for (let px2 = x0; px2 < x1; px2++) {
          const off = ((oy + py) * W + (ox + px2)) * 4;
          rgba[off] = r; rgba[off + 1] = g; rgba[off + 2] = bl; rgba[off + 3] = al;
        }
      }
    };
    fn(px);
  };

  // (0,0) Ground
  paintTile(0, 0, (px) => {
    px(0, 0, 64, 64, b.gBase);
    for (let i = 0; i < 64; i++) px((i * 19 + 5) % 60, (i * 13 + 7) % 60, 4, 2, i % 3 ? b.gHi : b.gDark);
  });
  // (1,0) Cobblestone Path
  paintTile(1, 0, (px) => {
    px(0, 0, 64, 64, b.pathEdge);
    for (const [x, y, w, h] of [[2,2,28,14],[32,2,30,14],[2,18,22,14],[26,18,36,14],[2,34,34,14],[38,34,24,14],[2,50,24,12],[28,50,34,12]]) {
      px(x, y, w, h, b.path); px(x, y, w, 3, b.gHi);
    }
  });
  // (2,0) Water / Hazard Pool
  paintTile(2, 0, (px) => {
    px(0, 0, 64, 64, b.water);
    for (let y = 8; y < 58; y += 14) { px((y * 3) % 26, y, 24, 3, b.waterRim); px((y * 5 + 20) % 38, y + 5, 18, 3, b.waterDeep); }
  });
  // (3,0) Shoreline Auto-Tile Edge
  paintTile(3, 0, (px) => {
    px(0, 0, 64, 64, b.water);
    px(0, 0, 28, 64, b.gBase); px(24, 0, 6, 64, b.gDark); px(30, 0, 5, 64, b.waterRim);
  });
  // (0,1) Palisade / Fort Wall
  paintTile(0, 1, (px) => {
    px(0, 0, 64, 64, b.gBase);
    for (let x = 4; x < 60; x += 14) { px(x, 12, 11, 44, b.wall); px(x + 2, 8, 7, 6, b.wallHi); }
    px(0, 24, 64, 6, b.wallHi); px(0, 42, 64, 6, b.wall);
  });
  // (1,1) Pitched Shingle / Fortress Roof
  paintTile(1, 1, (px) => {
    px(0, 0, 64, 64, b.roof);
    for (let y = 0; y < 64; y += 12) { px(0, y, 64, 2, b.gDark); px(0, y + 2, 64, 3, b.wallHi); }
  });
  // (2,1) Biome Tree / Flora
  paintTile(2, 1, (px) => {
    px(0, 0, 64, 64, b.gBase);
    px(24, 36, 16, 18, b.trunk);
    px(10, 14, 44, 26, b.tree1); px(14, 10, 36, 22, b.tree2); px(18, 6, 26, 14, b.tree3);
  });
  // (3,1) Bridge Planks over Water
  paintTile(3, 1, (px) => {
    px(0, 0, 64, 64, b.water);
    px(0, 8, 64, 48, '#4a2c16');
    for (let x = 2; x < 64; x += 10) { px(x, 10, 8, 44, b.wall); px(x, 10, 8, 4, b.wallHi); }
  });

  return encodePNG(W, H, rgba);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const manifestTilesets = {};
let totalBytes = 0;

for (const [id, b] of Object.entries(BIOMES)) {
  const file = `tileset_${id}_256x128.png`;
  const buf = buildBiomeTileset256x128(b);
  fs.writeFileSync(path.join(OUT_DIR, file), buf);
  manifestTilesets[id] = file;
  totalBytes += buf.length;
}

if (process.argv.includes('--sync-manifest')) {
  let existing = { models: {}, textures: {}, icons: {}, sprites: {}, audio: {} };
  try { existing = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')); } catch {}
  existing.tilesets = manifestTilesets;
  existing.note = '105 Aset 64-Bit Lengkap: 54 model 3D .glb + 15 tekstur 64x64 + 16 ikon 32x32 + 15 sprite sheet + 5 tileset biome!';
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
  console.log(`Synced ${Object.keys(manifestTilesets).length} biome tilesets to manifest.json`);
}

console.log(`Generated ${Object.keys(manifestTilesets).length} biome tilesets (${(totalBytes / 1024).toFixed(1)} KB total) in ${OUT_DIR}`);
