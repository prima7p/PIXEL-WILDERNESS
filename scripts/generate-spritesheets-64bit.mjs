/**
 * Pixel Wilderness 3D — 64-Bit HD Pixel Art Sprite Sheet Generator (15 PNG Sheets)
 *
 * Generates crisp, transparent, selective-outlined 64-bit pixel art sprite sheets into
 * `client/public/assets/sprites/`:
 * - 5 Pro 8-Frame Animation Sheets (`512x64`): Slime, Knight Slash, Ranger Run, Dragon Flight, Campfire
 * - 4 Hero 4-Direction Turnaround Sheets (`256x64`): Ranger, Knight, Mage, Builder
 * - 6 VFX 6-Frame Sprite Sheets (`384x64`): Slash, Fire, Lightning, Frost, Level-Up, Dust
 *
 * Zero external dependencies — reuses `encodePNG` from `scripts/lib/glbBuilder.mjs`.
 * Run: `npm run generate:sprites`
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePNG, hexToRgba } from './lib/glbBuilder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SPRITE_DIR = path.resolve(__dirname, '../client/public/assets/sprites');
const MANIFEST_PATH = path.resolve(__dirname, '../client/public/assets/manifest.json');

function createSheet(frameCount, frameSize = 64) {
  const width = frameCount * frameSize;
  const height = frameSize;
  const rgba = Buffer.alloc(width * height * 4, 0);

  const frameApi = (frameIdx) => {
    const ox = frameIdx * frameSize;
    const fbuf = new Array(frameSize * frameSize).fill(null);

    const set = (x, y, hex, a = 255) => {
      const ix = Math.round(x), iy = Math.round(y);
      if (ix >= 0 && iy >= 0 && ix < frameSize && iy < frameSize) fbuf[iy * frameSize + ix] = [hex, a];
    };
    const rect = (x, y, w, h, hex, a = 255) => {
      for (let py = Math.round(y); py < Math.round(y + h); py++)
        for (let px = Math.round(x); px < Math.round(x + w); px++) set(px, py, hex, a);
    };
    const ellipse = (cx, cy, rx, ry, fn) => {
      for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++)
        for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
          const nx = (x - cx) / rx, ny = (y - cy) / ry, d = nx * nx + ny * ny;
          if (d <= 1) { const col = fn(nx, ny, d); if (col) set(x, y, col); }
        }
    };
    const outline = (hex) => {
      const cp = fbuf.slice();
      const has = (x, y) => x >= 0 && y >= 0 && x < frameSize && y < frameSize && cp[y * frameSize + x] !== null;
      for (let y = 0; y < frameSize; y++)
        for (let x = 0; x < frameSize; x++)
          if (cp[y * frameSize + x] === null && (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1))) {
            fbuf[y * frameSize + x] = [hex, 255];
          }
    };
    const commit = (shadowCx = 0, shadowRx = 0) => {
      if (shadowRx > 0) {
        for (let y = 51; y <= 58; y++) {
          for (let x = Math.floor(shadowCx - shadowRx); x <= Math.ceil(shadowCx + shadowRx); x++) {
            const nx = (x - shadowCx) / shadowRx, ny = (y - 54.5) / 3.5;
            if (nx * nx + ny * ny <= 1 && x >= 0 && x < frameSize && y >= 0 && y < frameSize) {
              const off = (y * width + (ox + x)) * 4;
              rgba[off] = 8; rgba[off + 1] = 12; rgba[off + 2] = 20; rgba[off + 3] = 75;
            }
          }
        }
      }
      for (let y = 0; y < frameSize; y++) {
        for (let x = 0; x < frameSize; x++) {
          const v = fbuf[y * frameSize + x];
          if (!v) continue;
          const [r, g, b, al] = hexToRgba(v[0], v[1]);
          const off = (y * width + (ox + x)) * 4;
          rgba[off] = r; rgba[off + 1] = g; rgba[off + 2] = b; rgba[off + 3] = al;
        }
      }
    };
    return { set, rect, ellipse, outline, commit };
  };

  return { frameApi, toPNG: () => encodePNG(width, height, rgba) };
}

// ============================================================================
// 1. 5 PRO 8-FRAME ANIMATION SHEETS (512x64)
// ============================================================================
function buildSlimeSheet() {
  const sh = createSheet(8, 64);
  for (let f = 0; f < 8; f++) {
    const g = sh.frameApi(f);
    const yOff = [0, 3, -12, -19, -14, -4, 4, 1][f];
    const rx = [15, 19, 12, 13, 12, 15, 20, 16][f];
    const ry = [12, 8, 16, 15, 16, 12, 7, 11][f];
    const cy = 53 - ry + yOff;
    g.ellipse(32, cy, rx, ry, (nx, ny) => ny < -0.25 && nx < -0.1 ? '#bbf7d0' : (-nx * 0.5 - ny * 0.7 > 0.25 ? '#4ade80' : ny > 0.45 ? '#15803d' : '#22c55e'));
    g.rect(25, cy - 2, 3, 4, '#052e16'); g.rect(25, cy - 2, 1, 1, '#ffffff');
    g.rect(36, cy - 2, 3, 4, '#052e16'); g.rect(36, cy - 2, 1, 1, '#ffffff');
    if (f === 6) { g.rect(10, 48, 2, 2, '#86efac'); g.rect(52, 47, 2, 2, '#86efac'); }
    g.outline('#052e16');
    g.commit(32, Math.max(7, rx - Math.abs(yOff) * 0.35));
  }
  return sh.toPNG();
}

function buildKnightSlashSheet() {
  const sh = createSheet(8, 64);
  for (let f = 0; f < 8; f++) {
    const g = sh.frameApi(f);
    const lean = [-4, -5, -2, 5, 6, 4, 2, 0][f];
    const cx = 24 + lean, cy = 34;
    g.rect(cx - 5, 44, 4, 9, '#334155'); g.rect(cx + 2, 44, 4, 9, '#334155');
    g.rect(cx - 6, cy - 4, 13, 14, '#64748b'); g.rect(cx - 6, cy + 6, 13, 2, '#dc2626');
    g.rect(cx - 6, cy - 16, 13, 12, '#94a3b8'); g.rect(cx - 2, cy - 12, 8, 3, '#0f172a');
    g.rect(cx - 2, cy - 20, 5, 4, '#dc2626');
    if (f === 0 || f === 1) {
      for (let k = 0; k < 14; k++) g.rect(cx - 6 - k * 0.7, cy - 6 - k * 0.7, 3, 2, k > 9 ? '#ffffff' : '#cbd5e1');
    } else if (f === 3 || f === 4) {
      for (let k = 0; k < 18; k++) g.rect(cx + 7 + k, cy + (f === 3 ? -4 : 4), 2, 3, k > 12 ? '#ffffff' : '#e2e8f0');
      for (let a = -1.3; a <= 1.25; a += 0.06) {
        const r0 = f === 3 ? 13 : 17, r1 = f === 3 ? 23 : 25;
        for (let r = r0; r <= r1; r++) g.set(cx + 6 + Math.cos(a) * r, cy + Math.sin(a) * r, r > r1 - 2 ? '#ffffff' : r > r0 + 3 ? '#38bdf8' : '#7c3aed');
      }
      g.rect(cx + 29, cy - 10, 2, 2, '#ffffff'); g.rect(cx + 31, cy + 9, 2, 2, '#e879f9');
    } else {
      for (let k = 0; k < 14; k++) g.rect(cx + 6 + k * 0.8, cy + 2 + k * 0.3, 2, 2, '#cbd5e1');
    }
    g.outline('#0f172a');
    g.commit(cx, 11);
  }
  return sh.toPNG();
}

function buildRangerRunSheet() {
  const sh = createSheet(8, 64);
  for (let f = 0; f < 8; f++) {
    const g = sh.frameApi(f);
    const tau = (f / 8) * Math.PI * 2;
    const bounce = Math.round(-Math.abs(Math.sin(tau)) * 3.5);
    const cx = 33, cy = 30 + bounce;
    const cloak = -7 + Math.round(Math.sin(tau * 2 - 0.7) * 3);
    for (let i = 0; i < 16; i++) g.rect(cx - 9 + Math.round(cloak * (i / 16)), cy - 1 + i, 12, 2, i > 11 ? '#4ade80' : '#1f5130');
    const lStep = Math.round(Math.sin(tau) * 8);
    g.rect(cx + lStep - 2, 43 + (lStep > 2 ? -2 : 0), 5, 10, '#452815');
    g.rect(cx - lStep - 1, 43 + (-lStep > 2 ? -2 : 0), 5, 10, '#452815');
    g.rect(cx - 5, cy + 1, 11, 14, '#7c4a26'); g.rect(cx - 5, cy + 11, 11, 2, '#eab308');
    g.rect(cx - 6, cy - 11, 13, 12, '#2d6a3e'); g.rect(cx, cy - 8, 7, 8, '#f0c299');
    g.rect(cx + 2, cy - 6, 2, 3, '#1e293b'); g.rect(cx + 5, cy - 6, 2, 3, '#1e293b');
    if (f === 1 || f === 5) { g.ellipse(16, 51, 4, 3, () => '#d6d3d1'); g.rect(11, 49, 2, 2, '#a8a29e'); }
    g.outline('#121d14');
    g.commit(cx, 10);
  }
  return sh.toPNG();
}

function buildDragonFlySheet() {
  const sh = createSheet(8, 64);
  for (let f = 0; f < 8; f++) {
    const g = sh.frameApi(f);
    const tau = (f / 8) * Math.PI * 2;
    const wingFlap = Math.sin(tau);
    const bodyY = Math.round(-Math.sin(tau - 0.8) * 5);
    const cy = 32 + bodyY;
    for (let i = 0; i < 14; i++) g.rect(18 - i, cy + 2 + Math.round(Math.sin(tau - i * 0.35) * 3), 3, 3, i > 10 ? '#dc2626' : '#3b1820');
    const tipLag = Math.sin(tau - 0.9) * 14;
    const midY = cy - 4 + Math.round(wingFlap * 11), tipY = cy - 6 + Math.round(tipLag);
    for (let wx = 0; wx < 18; wx++) {
      const p = wx / 17;
      const wy = Math.round(cy - 3 + (midY - (cy - 3)) * Math.min(1, p * 2) + (tipY - midY) * Math.max(0, p * 2 - 1));
      g.rect(28 - wx, wy, 2, 7 - Math.floor(p * 4), '#7a1f24');
      g.rect(28 - wx, wy, 2, 2, '#1f0e13');
    }
    g.rect(20, cy - 4, 18, 11, '#3b1820'); g.rect(24, cy + 4, 12, 3, '#f97316');
    g.rect(36, cy - 10, 12, 10, '#3b1820'); g.rect(46, cy - 6, 7, 6, '#991b1b');
    g.rect(38, cy - 15, 3, 6, '#fbbf24'); g.rect(42, cy - 7, 3, 2, '#fde047');
    if (f >= 3 && f <= 5) { g.rect(54 + (f - 3) * 2, cy - 4, 3, 3, '#f97316'); g.rect(55 + (f - 3) * 2, cy - 3, 1, 1, '#fef08a'); }
    g.outline('#14070a');
    g.commit(32, 12 - bodyY * 0.4);
  }
  return sh.toPNG();
}

function buildCampfireSheet() {
  const sh = createSheet(8, 64);
  for (let f = 0; f < 8; f++) {
    const g = sh.frameApi(f);
    const tau = (f / 8) * Math.PI * 2;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.ellipse(32 + Math.cos(a) * 16, 48 + Math.sin(a) * 4, 4, 3, () => i % 2 ? '#64748b' : '#475569');
    }
    g.rect(19, 44, 26, 5, '#6b4124'); g.rect(24, 42, 16, 5, '#9c6838');
    for (let y = 14; y <= 44; y++) {
      const p = (y - 14) / 30, sway = Math.sin(p * 5 - tau) * 4.5 * (1 - p), half = Math.sin(p * Math.PI) * (13 + Math.sin(tau) * 1.5);
      for (let x = 32 + sway - half; x <= 32 + sway + half; x++) {
        const d = Math.abs(x - (32 + sway)) / Math.max(1, half);
        g.set(x, y, p > 0.5 && d < 0.35 ? '#ffffff' : p > 0.3 && d < 0.62 ? '#facc15' : d < 0.85 ? '#f97316' : '#dc2626');
      }
    }
    const e1y = 40 - ((f * 4) % 28), e2y = 40 - (((f + 4) * 4) % 28);
    g.rect(24 + Math.sin(tau) * 3, e1y, 2, 2, e1y < 20 ? '#f97316' : '#fde047');
    g.rect(40 - Math.cos(tau) * 3, e2y, 2, 2, e2y < 20 ? '#ea580c' : '#fef08a');
    g.outline('#240e12');
    g.commit(32, 0);
  }
  return sh.toPNG();
}

// ============================================================================
// 2. 4 HERO 4-DIRECTION TURNAROUND SHEETS (256x64)
// ============================================================================
const HERO_PALS = {
  ranger:  { out:'#111d15', main:'#2d6a3e', hi:'#4ade80', dark:'#183d23', tunic:'#7c4a26', accent:'#eab308', boot:'#452815', weapon:'#9c6838', eye:'#1e293b' },
  knight:  { out:'#0f172a', main:'#94a3b8', hi:'#e2e8f0', dark:'#475569', tunic:'#64748b', accent:'#dc2626', boot:'#334155', weapon:'#e2e8f0', eye:'#0f172a' },
  mage:    { out:'#190b2e', main:'#5b21b6', hi:'#a78bfa', dark:'#2e1065', tunic:'#4c1d95', accent:'#f59e0b', boot:'#2e1d12', weapon:'#38bdf8', eye:'#e0f2fe' },
  builder: { out:'#1f1307', main:'#d97706', hi:'#fbbf24', dark:'#92400e', tunic:'#7c4a26', accent:'#38bdf8', boot:'#452815', weapon:'#cbd5e1', eye:'#38bdf8' }
};

function buildTurnaroundSheet(cls) {
  const p = HERO_PALS[cls];
  const sh = createSheet(4, 64);
  for (let d = 0; d < 4; d++) {
    const g = sh.frameApi(d);
    if (d === 0 || d === 3) { g.rect(23, 44, 7, 10, p.boot); g.rect(34, 44, 7, 10, p.boot); }
    else { g.rect(26, 44, 10, 10, p.boot); }
    if (d === 3) {
      g.rect(19, 27, 26, 20, p.dark); g.rect(23, 27, 18, 18, p.main);
      if (cls === 'ranger') { for (let i = 0; i < 11; i++) g.rect(25 + i, 27 + i, 5, 5, '#6b4124'); g.rect(36, 23, 4, 5, p.accent); }
    } else if (d === 0) {
      g.rect(18, 27, 28, 19, p.dark); g.rect(21, 27, 22, 17, p.tunic); g.rect(21, 39, 22, 3, p.dark); g.rect(30, 39, 4, 3, p.accent);
      g.rect(15, 28, 6, 14, p.main); g.rect(43, 28, 6, 14, p.main);
    } else {
      const flip = d === 2 ? 1 : -1;
      g.rect(25 - flip * 6, 27, 13, 20, p.dark); g.rect(24, 27, 16, 17, p.tunic); g.rect(24, 39, 16, 3, p.accent);
      g.rect(28 + flip * 3, 29, 6, 13, p.main);
    }
    g.rect(21, 11, 22, 17, p.main); g.rect(23, 10, 18, 6, p.hi);
    if (cls === 'knight') g.rect(29, 4, 6, 8, p.accent);
    if (cls === 'mage') { g.rect(13, 13, 38, 4, p.main); g.rect(22, 10, 20, 3, p.accent); g.rect(25, 3, 14, 7, p.main); }
    if (d === 0) {
      g.rect(24, 16, 16, 11, cls === 'knight' ? '#cbd5e1' : '#f0c299');
      if (cls === 'knight') g.rect(25, 19, 14, 3, '#0f172a');
      else { g.rect(27, 19, 3, 3, p.eye); g.rect(34, 19, 3, 3, p.eye); }
      if (cls === 'builder') { g.rect(24, 14, 6, 4, p.accent); g.rect(34, 14, 6, 4, p.accent); }
    } else if (d === 1 || d === 2) {
      const fx = d === 2 ? 32 : 22;
      g.rect(fx, 16, 10, 11, cls === 'knight' ? '#cbd5e1' : '#f0c299');
      g.rect(d === 2 ? 37 : 24, 19, 3, 3, p.eye);
    }
    if (d !== 3) {
      const wx = d === 1 ? 12 : 48;
      g.rect(wx, 20, 3, 24, p.weapon);
      if (cls === 'mage') g.rect(wx - 2, 14, 7, 7, p.weapon);
    }
    g.outline(p.out);
    g.commit(32, 11);
  }
  return sh.toPNG();
}

// ============================================================================
// 3. 6 VFX 6-FRAME SPRITE SHEETS (384x64)
// ============================================================================
function buildVfxSheet(kind) {
  const sh = createSheet(6, 64);
  for (let f = 0; f < 6; f++) {
    const g = sh.frameApi(f);
    if (kind === 'slash') {
      const a = [[-1.4,-0.6,18,21],[-1.3,0.2,14,23],[-1,1,12,25],[-0.4,1.3,16,25],[0.3,1.4,19,23],[0.8,1.4,21,23]][f];
      for (let ang = a[0]; ang <= a[1]; ang += 0.05) for (let r = a[2]; r <= a[3]; r++) g.rect(30 + Math.cos(ang) * r, 32 + Math.sin(ang) * r, 2, 2, r >= a[3] - 1 ? '#ffffff' : r >= a[2] + 3 ? '#38bdf8' : '#1d4ed8');
    } else if (kind === 'fire') {
      if (f === 0) { g.ellipse(32, 32, 6, 6, () => '#f97316'); g.ellipse(32, 32, 3, 3, () => '#ffffff'); }
      else if (f <= 2) { g.ellipse(32, 32, 12 + f * 4, 12 + f * 4, () => '#dc2626'); g.ellipse(32, 32, 8 + f * 4, 8 + f * 4, () => '#f97316'); g.ellipse(32, 30, 6 + f * 2, 6 + f * 2, () => '#fde047'); g.ellipse(32, 29, 4, 4, () => '#ffffff'); }
      else { for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.ellipse(32 + Math.cos(a) * (12 + f * 2), 32 + Math.sin(a) * (12 + f * 2), Math.max(3, 9 - f), Math.max(3, 9 - f), () => i % 2 ? '#52525b' : '#f97316'); } }
    } else if (kind === 'lightning') {
      const pts = [[32,4],[26+(f%2)*8,16],[38-(f%3)*5,28],[24+f*2,42],[34,58]], th = f >= 1 && f <= 3 ? 3 : 1;
      for (let i = 0; i < 4; i++) for (let s = 0; s <= 14; s++) { const x = pts[i][0] + (pts[i+1][0] - pts[i][0]) * (s / 14), y = pts[i][1] + (pts[i+1][1] - pts[i][1]) * (s / 14); g.rect(x - th - 1, y - 1, th * 2 + 2, 3, '#7c3aed'); g.rect(x - th, y, th * 2, 2, '#38bdf8'); if (th > 1) g.rect(x - 1, y, 2, 2, '#ffffff'); }
    } else if (kind === 'frost') {
      const reach = [6, 14, 21, 23, 25, 27][f];
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; if (f <= 3) for (let r = 4; r <= reach; r += 2) g.rect(32 + Math.cos(a) * r - 2, 32 + Math.sin(a) * r - 2, 4, 4, r > reach - 5 ? '#ffffff' : '#38bdf8'); else g.rect(32 + Math.cos(a) * reach - 2, 32 + Math.sin(a) * reach - 2, 4, 4, '#bae6fd'); }
    } else if (kind === 'levelup') {
      const h = [12, 26, 40, 46, 36, 18][f], w = [18, 22, 24, 18, 12, 6][f];
      g.rect(32 - w / 2, 56 - h, w, h, '#facc15', 130); g.rect(32 - w / 4, 56 - h, w / 2, h, '#fde047'); g.rect(31, 56 - h, 2, h, '#ffffff');
    } else {
      const r = [4, 8, 11, 10, 7, 4][f];
      g.ellipse(32 - f * 3, 36 - f * 2, r, r, () => '#a8a29e'); g.ellipse(32 + f * 3, 38 - f * 2, Math.max(2, r - 1), Math.max(2, r - 1), () => '#d6d3d1');
    }
    g.commit(0, 0);
  }
  return sh.toPNG();
}

const SHEETS = [
  { key: 'anim_slime', file: 'anim_slime_512x64.png', build: buildSlimeSheet },
  { key: 'anim_knight_slash', file: 'anim_knight_slash_512x64.png', build: buildKnightSlashSheet },
  { key: 'anim_ranger_run', file: 'anim_ranger_run_512x64.png', build: buildRangerRunSheet },
  { key: 'anim_dragon_fly', file: 'anim_dragon_fly_512x64.png', build: buildDragonFlySheet },
  { key: 'anim_campfire', file: 'anim_campfire_512x64.png', build: buildCampfireSheet },
  { key: 'turnaround_ranger', file: 'turnaround_ranger_256x64.png', build: () => buildTurnaroundSheet('ranger') },
  { key: 'turnaround_knight', file: 'turnaround_knight_256x64.png', build: () => buildTurnaroundSheet('knight') },
  { key: 'turnaround_mage', file: 'turnaround_mage_256x64.png', build: () => buildTurnaroundSheet('mage') },
  { key: 'turnaround_builder', file: 'turnaround_builder_256x64.png', build: () => buildTurnaroundSheet('builder') },
  { key: 'vfx_slash', file: 'vfx_slash_384x64.png', build: () => buildVfxSheet('slash') },
  { key: 'vfx_fire', file: 'vfx_fire_384x64.png', build: () => buildVfxSheet('fire') },
  { key: 'vfx_lightning', file: 'vfx_lightning_384x64.png', build: () => buildVfxSheet('lightning') },
  { key: 'vfx_frost', file: 'vfx_frost_384x64.png', build: () => buildVfxSheet('frost') },
  { key: 'vfx_levelup', file: 'vfx_levelup_384x64.png', build: () => buildVfxSheet('levelup') },
  { key: 'vfx_dust', file: 'vfx_dust_384x64.png', build: () => buildVfxSheet('dust') }
];

fs.mkdirSync(SPRITE_DIR, { recursive: true });
const manifestSprites = {};
let totalBytes = 0;

for (const s of SHEETS) {
  const buf = s.build();
  fs.writeFileSync(path.join(SPRITE_DIR, s.file), buf);
  manifestSprites[s.key] = s.file;
  totalBytes += buf.length;
}

if (process.argv.includes('--sync-manifest')) {
  let existing = { models: {}, textures: {}, icons: {}, audio: {} };
  try { existing = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')); } catch {}
  existing.sprites = manifestSprites;
  existing.note = '100 Aset 64-Bit Lengkap: 54 model 3D .glb beranimasi + 15 tekstur blok 64x64 + 16 ikon HUD 32x32 + 15 sprite sheet 64-bit!';
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
  console.log(`Synced ${Object.keys(manifestSprites).length} sprite sheets to manifest.json`);
}

console.log(`Generated ${SHEETS.length} crisp 64-bit sprite sheets (${(totalBytes / 1024).toFixed(1)} KB total) in ${SPRITE_DIR}`);
