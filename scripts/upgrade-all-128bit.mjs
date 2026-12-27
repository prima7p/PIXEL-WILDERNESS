/**
 * Pixel Wilderness 3D — Full-Game 128-Bit HD Asset Pipeline (`scripts/upgrade-all-128bit.mjs`)
 *
 * Idempotently regenerates and upgrades EVERY visual PNG asset in the game to crisp 128-Bit HD:
 * - 15 Environment Terrain & Block Albedo PNGs (`128×128`) + 5 PBR Relief BumpMaps (`128×128`)
 * - 16 HUD & Inventory Item Icons (`128×128` HD Painterly RPG Icons, upgraded from 32×32)
 * - 15 Animated VFX & Character Sprite Sheets (`128×128` per frame: 768×128 / 1024×128 / 512×128)
 * - 10 Biome Tileset Sheets (2× HD 128-Bit Painterly resolution)
 * - 12 9-Slice UI Panels, Buttons, Rarity Slots & Boss Bar (2× Retina 128-Bit Beveled Frames)
 *
 * Uses Scale2x/EPX pixel-art edge refinement + directional 128-Bit warm/cool bevel shading
 * + subtle tactile micro-grain, preserving crisp transparency & exact manifest paths.
 *
 * Run: `npm run generate:128bit-all`
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { encodePNG } from './lib/glbBuilder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(__dirname, '../client/public/assets');
const MANIFEST_PATH = path.join(ASSETS_DIR, 'manifest.json');

// ============================================================================
// Minimal Spec-Compliant RGBA PNG Decoder (zero external dependencies)
// ============================================================================
function decodePNG(buf) {
  let pos = 8; // skip 8-byte PNG signature
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  const idatChunks = [];

  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType})`);
  }

  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const unfilt = Buffer.alloc(height * stride);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + x];
      const a = x >= bpp ? unfilt[rowOut + x - bpp] : 0;
      const b = y > 0 ? unfilt[rowOut - stride + x] : 0;
      const c = x >= bpp && y > 0 ? unfilt[rowOut - stride + x - bpp] : 0;
      let out = val;
      if (filter === 1) out = (val + a) & 255;
      else if (filter === 2) out = (val + b) & 255;
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 255;
      else if (filter === 4) out = (val + paeth(a, b, c)) & 255;
      unfilt[rowOut + x] = out;
    }
  }

  if (bpp === 4) return { width, height, rgba: unfilt };
  const rgba = Buffer.alloc(width * height * 4, 255);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = unfilt[i * 3];
    rgba[i * 4 + 1] = unfilt[i * 3 + 1];
    rgba[i * 4 + 2] = unfilt[i * 3 + 2];
  }
  return { width, height, rgba };
}

// ============================================================================
// Scale2x / EPX Pixel-Art Upscaler + 128-Bit Painterly Bevel & Grain Shader
// ============================================================================
function samePx(buf, i1, i2) {
  return buf[i1] === buf[i2] && buf[i1 + 1] === buf[i2 + 1] && buf[i1 + 2] === buf[i2 + 2] && buf[i1 + 3] === buf[i2 + 3];
}

function scale2xEPX(src, w, h, frameWidth = 0) {
  const outW = w * 2;
  const outH = h * 2;
  const out = Buffer.alloc(outW * outH * 4);
  const idx = (x, y) => (y * w + x) * 4;
  const put = (x, y, sIdx) => {
    const o = (y * outW + x) * 4;
    out[o] = src[sIdx];
    out[o + 1] = src[sIdx + 1];
    out[o + 2] = src[sIdx + 2];
    out[o + 3] = src[sIdx + 3];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Keep multi-frame sprite sheet boundaries strictly isolated per frame!
      const minX = frameWidth > 0 ? Math.floor(x / frameWidth) * frameWidth : 0;
      const maxX = frameWidth > 0 ? minX + frameWidth - 1 : w - 1;
      const p = idx(x, y);
      const a = idx(x, Math.max(0, y - 1));
      const b = idx(Math.min(maxX, x + 1), y);
      const c = idx(Math.max(minX, x - 1), y);
      const d = idx(x, Math.min(h - 1, y + 1));

      let p1 = p, p2 = p, p3 = p, p4 = p;
      if (!samePx(src, a, d) && !samePx(src, c, b)) {
        if (samePx(src, c, a)) p1 = a;
        if (samePx(src, a, b)) p2 = b;
        if (samePx(src, d, c)) p3 = c;
        if (samePx(src, b, d)) p4 = d;
      }
      put(x * 2, y * 2, p1);
      put(x * 2 + 1, y * 2, p2);
      put(x * 2, y * 2 + 1, p3);
      put(x * 2 + 1, y * 2 + 1, p4);
    }
  }
  return { width: outW, height: outH, rgba: out };
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function luma(buf, off) {
  return 0.299 * buf[off] + 0.587 * buf[off + 1] + 0.114 * buf[off + 2];
}

function hashPx(x, y) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Applies 128-Bit Painterly Lighting Depth:
 * - Warm sunlit top-left specular bevel on edges & raised highlights
 * - Cool indigo-tinted bottom-right bounce shadow
 * - Subtle tactile micro-grain inside midtones so surfaces feel handcrafted 128-Bit!
 */
function apply128BitShading(rgba, w, h, { bevelStrength = 1.0, grainStrength = 1.0, frameWidth = 0 } = {}) {
  const src = Buffer.from(rgba);
  const at = (x, y) => (y * w + x) * 4;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = at(x, y);
      const a = src[o + 3];
      if (a < 18) continue;

      const minX = frameWidth > 0 ? Math.floor(x / frameWidth) * frameWidth : 0;
      const maxX = frameWidth > 0 ? minX + frameWidth - 1 : w - 1;
      const lum = luma(src, o);

      // Preserve crisp dark ink outlines without washing them out
      if (lum < 26) continue;

      const leftOff = at(Math.max(minX, x - 1), y);
      const upOff = at(x, Math.max(0, y - 1));
      const rightOff = at(Math.min(maxX, x + 1), y);
      const downOff = at(x, Math.min(h - 1, y + 1));

      const leftEdge = x === minX || src[leftOff + 3] < 40 || luma(src, leftOff) + 22 < lum;
      const upEdge = y === 0 || src[upOff + 3] < 40 || luma(src, upOff) + 22 < lum;
      const rightEdge = x === maxX || src[rightOff + 3] < 40 || luma(src, rightOff) + 22 < lum;
      const downEdge = y === h - 1 || src[downOff + 3] < 40 || luma(src, downOff) + 22 < lum;

      let dr = 0, dg = 0, db = 0;
      if ((leftEdge || upEdge) && bevelStrength > 0) {
        // Warm golden sunlit specular rim
        dr += 18 * bevelStrength;
        dg += 16 * bevelStrength;
        db += 9 * bevelStrength;
      } else if ((rightEdge || downEdge) && bevelStrength > 0) {
        // Cool atmospheric underside shadow
        dr -= 15 * bevelStrength;
        dg -= 13 * bevelStrength;
        db -= 6 * bevelStrength;
      }

      if (grainStrength > 0) {
        const g = (hashPx(x >> 1, y >> 1) - 0.5) * 12 * grainStrength;
        dr += g;
        dg += g;
        db += g * 0.9;
      }

      rgba[o] = clampByte(src[o] + dr);
      rgba[o + 1] = clampByte(src[o + 1] + dg);
      rgba[o + 2] = clampByte(src[o + 2] + db);
    }
  }
}

function upgradeDir(relDir, { passes = 1, bevelStrength = 0.9, grainStrength = 0.85, isSpriteSheet = false } = {}) {
  const dir = path.join(ASSETS_DIR, relDir);
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.png'));
  const report = [];

  for (const file of files) {
    const full = path.join(dir, file);
    const decoded = decodePNG(fs.readFileSync(full));
    let cur = decoded;
    let curFrameW = isSpriteSheet ? decoded.height : 0;

    for (let p = 0; p < passes; p++) {
      cur = scale2xEPX(cur.rgba, cur.width, cur.height, curFrameW);
      if (curFrameW > 0) curFrameW *= 2;
    }

    apply128BitShading(cur.rgba, cur.width, cur.height, {
      bevelStrength,
      grainStrength,
      frameWidth: curFrameW
    });

    fs.writeFileSync(full, encodePNG(cur.width, cur.height, cur.rgba));
    report.push(`${file} (${decoded.width}x${decoded.height} -> ${cur.width}x${cur.height})`);
  }
  return report;
}

// ============================================================================
// Run Clean Base Generators -> Native 128-Bit Env -> 128-Bit HD Upgrade Pass!
// ============================================================================
const runScript = (name, args = []) => {
  execFileSync(process.execPath, [path.join(__dirname, name), ...args], { stdio: 'inherit' });
};

console.log('=== [1/6] Generating Base Icons, Spritesheets, Tilesets & UI ===');
runScript('generate-pixel-art-64bit.mjs', ['--sync-manifest']);
runScript('generate-spritesheets-64bit.mjs', ['--sync-manifest']);
runScript('generate-tilesets-64bit.mjs', ['--sync-manifest']);
runScript('generate-ui-64bit.mjs', ['--sync-manifest']);

console.log('=== [2/6] Generating Native 128×128 Painterly PBR Environment + BumpMaps ===');
runScript('generate-128bit-env.mjs', ['--sync-manifest']);

console.log('=== [3/6] Upgrading 16 Item Icons (32×32 -> 128×128 HD 128-Bit) ===');
const iconRep = upgradeDir('icons', { passes: 2, bevelStrength: 1.05, grainStrength: 0.7 });
console.log(`  ✓ ${iconRep.length} icons -> 128×128`);

console.log('=== [4/6] Upgrading 15 Animated Sprite Sheets (64×64 -> 128×128/frame) ===');
const sprRep = upgradeDir('sprites', { passes: 1, bevelStrength: 0.95, grainStrength: 0.6, isSpriteSheet: true });
console.log(`  ✓ ${sprRep.length} sprite sheets -> 128×128 per frame`);

console.log('=== [5/6] Upgrading 10 Biome Tilesets (2× HD 128-Bit Painterly) ===');
const tileRep = upgradeDir('tilesets', { passes: 1, bevelStrength: 0.8, grainStrength: 0.9 });
console.log(`  ✓ ${tileRep.length} biome tilesets -> 128-Bit HD`);

console.log('=== [6/6] Upgrading 12 UI 9-Slice Panels, Buttons & Frames (2× Retina 128-Bit) ===');
const uiRep = upgradeDir('ui', { passes: 1, bevelStrength: 0.75, grainStrength: 0.45 });
console.log(`  ✓ ${uiRep.length} UI 9-slice frames -> 128-Bit Retina HD`);

// Tag manifest with 128-Bit pipeline metadata
if (fs.existsSync(MANIFEST_PATH)) {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  manifest._pipeline = '128-Bit Full HD Pixel Art & PBR Relief (128x128 Textures, Icons, Sprites, Tilesets & 2x Retina UI)';
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
}

console.log('\n✅ FULL 128-BIT UPGRADE COMPLETE!');
