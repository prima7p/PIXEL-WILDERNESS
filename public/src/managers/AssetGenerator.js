import { SKIN_HEX } from '../config/clientConfig.js';

/**
 * 32-Bit HD Procedural Pixel-Art Generator ("Hybrid Modern 32-Bit" style).
 * - Multi-tone 4-6 ramp shading + soft tinted outlines (sel-out)
 * - 4-variant 32x32 biome tiles with organic flora, depth water, cracks & glowing runes
 * - 48x48 Player spritesheets (all 8 animations) + standalone 32-bit visible Weapon & Armor overlays
 * - 48x56 layered trees, faceted ores, glowing crystals, deer & gilded dungeon chests
 * - 48x60 4-frame ANIMATED Defensive Towers (all 6 towers!) + animated Campfire & Torch
 * - 44x44-52x52 biome monsters + colossal 96x96-112x112 32-bit Bosses
 * - 32x32 high-detail item icons for Inventory, Hotbar, Crafting & Build UI
 */
export class AssetGenerator {
  constructor(scene) {
    this.scene = scene;
    this.itemIconDataUrls = {};
  }

  generateAll() {
    this._generateTiles32();
    this._generatePlayerSheets32();
    this._generateEquipmentOverlays32();
    this._generateResources32();
    this._generateBuildingsAndTowers32();
    this._generateMonstersAndBosses32();
    this._generateProjectilesAndFX32();
    this._generateItemIcons32();
  }

  _createCanvas(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return { canvas, ctx };
  }

  _px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
  }

  _circle(ctx, cx, cy, r, color) {
    ctx.fillStyle = color;
    const r2 = r * r;
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        if (dx * dx + dy * dy <= r2) {
          ctx.fillRect(Math.floor(cx + dx), Math.floor(cy + dy), 1, 1);
        }
      }
    }
  }

  _ellipse(ctx, cx, cy, rx, ry, color) {
    ctx.fillStyle = color;
    for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
      for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
        if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1) {
          ctx.fillRect(Math.floor(cx + dx), Math.floor(cy + dy), 1, 1);
        }
      }
    }
  }

  _bevelBox(ctx, x, y, w, h, outline, base, hi, shadow) {
    this._px(ctx, x, y, w, h, outline);
    this._px(ctx, x + 1, y + 1, w - 2, h - 2, base);
    this._px(ctx, x + 1, y + 1, w - 2, 2, hi);
    this._px(ctx, x + 1, y + 1, 2, h - 2, hi);
    this._px(ctx, x + 1, y + h - 3, w - 2, 2, shadow);
    this._px(ctx, x + w - 3, y + 1, 2, h - 2, shadow);
  }

  // Color ramp helper for 32-bit shading from hex
  _shade(hex, factor) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 255) * factor)));
    const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 255) * factor)));
    const b = Math.max(0, Math.min(255, Math.round((num & 255) * factor)));
    return `rgb(${r},${g},${b})`;
  }

  // === 1. 32-BIT MULTI-VARIANT BIOME TILES (32x32 x 4 variants) ===
  _generateTiles32() {
    const specs = [
      { id: 0, base: '#418a41', dark: '#306e33', deeper: '#245729', hi: '#59ad54', hi2: '#82d672', pattern: 'grass' },
      { id: 1, base: '#2f6332', dark: '#214a26', deeper: '#17361c', hi: '#417d40', hi2: '#75593f', pattern: 'forest' },
      { id: 2, base: '#20629c', dark: '#174b7a', deeper: '#113a61', hi: '#3a86c7', hi2: '#8cd4fa', pattern: 'water' },
      { id: 3, base: '#deb764', dark: '#c79b48', deeper: '#a87f35', hi: '#efd28b', hi2: '#faf0c8', pattern: 'sand' },
      { id: 4, base: '#2394a8', dark: '#187587', deeper: '#125c6b', hi: '#4ec5d6', hi2: '#a8f4fa', pattern: 'water' },
      { id: 5, base: '#dae9f5', dark: '#bad2e6', deeper: '#9ab7d1', hi: '#eff7fc', hi2: '#ffffff', pattern: 'snow' },
      { id: 6, base: '#7ec0e6', dark: '#5aa2cf', deeper: '#4086b5', hi: '#b4e1fa', hi2: '#eefaff', pattern: 'ice' },
      { id: 7, base: '#3d4c35', dark: '#2d3927', deeper: '#20291c', hi: '#526646', hi2: '#748a62', pattern: 'swamp' },
      { id: 8, base: '#49731e', dark: '#345414', deeper: '#243d0d', hi: '#71ad26', hi2: '#c2fa52', pattern: 'poison' },
      { id: 9, base: '#41384f', dark: '#2d2538', deeper: '#1f1929', hi: '#584d6b', hi2: '#8d72bf', pattern: 'brick' },
      { id: 10, base: '#282133', dark: '#181321', deeper: '#0f0b14', hi: '#413754', hi2: '#685985', pattern: 'wall' },
      { id: 11, base: '#43364d', dark: '#2b2233', deeper: '#1d1624', hi: '#a39ab0', hi2: '#ece7f5', pattern: 'trap' },
      { id: 12, base: '#9b9486', dark: '#787164', deeper: '#5c564c', hi: '#bab3a4', hi2: '#dbd5c7', pattern: 'cobble' },
      { id: 13, base: '#4b2d69', dark: '#341d4d', deeper: '#211033', hi: '#7c4da8', hi2: '#e879f9', pattern: 'swamp' },
      { id: 14, base: '#cce9fc', dark: '#9ecff2', deeper: '#6ea8d9', hi: '#eef8ff', hi2: '#f43f5e', pattern: 'ice' },
      { id: 15, base: '#241b1e', dark: '#140f12', deeper: '#0a0709', hi: '#ea580c', hi2: '#fde047', pattern: 'sand' },
      { id: 16, base: '#3d9c5a', dark: '#297542', deeper: '#1b522d', hi: '#6ee794', hi2: '#f9a8d4', pattern: 'grass' }
    ];

    for (const s of specs) {
      for (let v = 0; v < 4; v++) {
        const { canvas, ctx } = this._createCanvas(32, 32);
        this._px(ctx, 0, 0, 32, 32, s.base);

        // Soft 32-bit micro-grain across 32x32 pixels
        for (let i = 0; i < 28; i++) {
          const x = (i * 11 + v * 7 + s.id * 5) % 31;
          const y = (i * 7 + v * 13 + s.id * 3) % 31;
          const c = i % 3 === 0 ? s.dark : i % 3 === 1 ? s.hi : s.deeper;
          this._px(ctx, x, y, 2, 1, c);
        }

        if (s.pattern === 'grass') {
          for (let i = 0; i < 10; i++) {
            const bx = (i * 9 + v * 5) % 27 + 2;
            const by = (i * 11 + v * 7) % 26 + 3;
            this._px(ctx, bx, by, 1, 3, s.deeper);
            this._px(ctx, bx + 1, by - 1, 1, 3, s.hi);
            this._px(ctx, bx + 2, by, 1, 2, s.dark);
          }
          if (v === 2) {
            // 32-bit buttercup & skyflower cluster
            this._px(ctx, 7, 13, 3, 2, s.deeper);
            this._px(ctx, 7, 11, 3, 3, '#facc15');
            this._px(ctx, 8, 12, 1, 1, '#ffffff');
            this._px(ctx, 21, 22, 3, 3, '#60a5fa');
            this._px(ctx, 22, 23, 1, 1, '#fef9c3');
          } else if (v === 3) {
            // Smooth pebble & clover
            this._px(ctx, 14, 18, 4, 3, '#64748b');
            this._px(ctx, 14, 18, 3, 1, '#cbd5e1');
            this._px(ctx, 22, 8, 4, 2, s.hi2);
          }
        } else if (s.pattern === 'forest') {
          for (let i = 0; i < 8; i++) {
            this._px(ctx, (i * 11 + v * 6) % 26, (i * 7 + v * 9) % 26, 4, 2, s.dark);
          }
          if (v === 2) {
            // Spotted red toadstool mushroom
            this._px(ctx, 12, 19, 3, 4, '#ede0c8');
            this._px(ctx, 10, 16, 7, 3, '#b91c1c');
            this._px(ctx, 11, 15, 5, 2, '#ef4444');
            this._px(ctx, 12, 16, 1, 1, '#ffffff');
            this._px(ctx, 15, 17, 1, 1, '#ffffff');
          } else if (v === 3) {
            // Mossy twig & golden leaf
            this._px(ctx, 18, 11, 6, 2, '#5c4028');
            this._px(ctx, 19, 10, 3, 2, '#d97706');
          }
        } else if (s.pattern === 'water') {
          const shift = v * 4;
          for (let y = 3; y < 30; y += 6) {
            this._px(ctx, (y * 3 + shift) % 18, y, 12, 2, s.hi);
            this._px(ctx, (y * 3 + shift + 3) % 20, y, 5, 1, s.hi2);
            this._px(ctx, (y * 5 + shift + 8) % 18, y + 3, 10, 2, s.dark);
          }
          if (v === 2) {
            this._px(ctx, 12, 14, 2, 1, '#ffffff');
            this._px(ctx, 22, 24, 2, 1, '#ffffff');
          }
        } else if (s.pattern === 'sand') {
          for (let y = 4; y < 30; y += 7) {
            this._px(ctx, (v * 5 + y) % 14, y, 16, 2, s.hi);
            this._px(ctx, (v * 5 + y + 2) % 14, y + 2, 14, 1, s.dark);
          }
          if (v === 2) {
            this._px(ctx, 20, 18, 5, 3, '#9c7838');
            this._px(ctx, 21, 18, 3, 1, s.hi2);
          } else if (v === 3) {
            // Tiny bleached desert bone/shell accent
            this._px(ctx, 8, 12, 4, 2, '#f5efe0');
            this._px(ctx, 9, 13, 2, 1, s.dark);
          }
        } else if (s.pattern === 'snow') {
          this._px(ctx, 2 + v * 3, 5, 14, 3, s.hi);
          this._px(ctx, 14 - v * 2, 19, 15, 3, s.dark);
          this._px(ctx, 7 + v * 5, 12, 2, 2, '#ffffff');
          this._px(ctx, 23 - v * 3, 24, 2, 2, '#ffffff');
        } else if (s.pattern === 'ice') {
          this._px(ctx, 3, 4 + v * 2, 14, 2, s.hi2);
          this._px(ctx, 6, 6 + v * 2, 12, 2, s.hi);
          this._px(ctx, 15, 17 + v, 12, 2, s.hi2);
          this._px(ctx, 8, 25, 11, 1, s.deeper);
        } else if (s.pattern === 'swamp') {
          this._px(ctx, 4 + v * 2, 8, 9, 5, s.dark);
          this._px(ctx, 16, 18 - v * 2, 11, 6, s.deeper);
          if (v === 2) {
            this._ellipse(ctx, 20, 12, 5, 3.5, '#2d6b34');
            this._ellipse(ctx, 20, 11, 3.5, 2, '#4ea851');
            this._px(ctx, 22, 11, 2, 1, '#f472b6'); // swamp lotus bud
          }
        } else if (s.pattern === 'poison') {
          this._ellipse(ctx, 9 + v * 2, 10, 5, 4, s.hi);
          this._ellipse(ctx, 9 + v * 2, 9, 2.5, 2, s.hi2);
          this._ellipse(ctx, 21 - v, 21, 5.5, 4, s.hi);
          this._px(ctx, 21 - v, 20, 2, 2, '#ecfccb');
        } else if (s.pattern === 'brick') {
          this._px(ctx, 0, 15, 32, 2, s.deeper);
          this._px(ctx, 0, 30, 32, 2, s.deeper);
          this._px(ctx, 15, 0, 2, 16, s.deeper);
          this._px(ctx, 7, 16, 2, 16, s.deeper);
          this._px(ctx, 23, 16, 2, 16, s.deeper);
          this._px(ctx, 2, 2, 11, 3, s.hi);
          this._px(ctx, 18, 2, 11, 3, s.hi);
          this._px(ctx, 10, 18, 11, 3, s.hi);
          if (v === 2) {
            this._px(ctx, 11, 22, 7, 1, '#a855f7');
            this._px(ctx, 14, 19, 1, 7, '#d8b4fe');
            this._px(ctx, 13, 21, 3, 3, 'rgba(192,132,252,0.5)');
          } else if (v === 3) {
            this._px(ctx, 4, 8, 4, 2, '#365314'); // dungeon moss crack
          }
        } else if (s.pattern === 'wall') {
          this._px(ctx, 0, 0, 32, 9, s.hi2);
          this._px(ctx, 0, 0, 32, 2, '#8b7aad');
          this._px(ctx, 0, 9, 32, 2, s.deeper);
          this._bevelBox(ctx, 1, 11, 14, 10, s.deeper, s.hi, s.hi2, s.dark);
          this._bevelBox(ctx, 17, 11, 14, 10, s.deeper, s.hi, s.hi2, s.dark);
          this._px(ctx, 0, 21, 32, 11, s.dark);
          this._px(ctx, 0, 29, 32, 3, s.deeper);
        } else if (s.pattern === 'trap') {
          this._bevelBox(ctx, 2, 2, 28, 28, s.deeper, '#382c42', '#554463', s.dark);
          for (const [sx, sy] of [[7, 7], [20, 7], [7, 20], [20, 20], [14, 14]]) {
            this._px(ctx, sx, sy, 5, 5, '#52525b');
            this._px(ctx, sx + 1, sy + 1, 3, 3, s.hi2);
            this._px(ctx, sx + 2, sy, 1, 2, '#ef4444');
          }
        } else if (s.pattern === 'cobble') {
          this._bevelBox(ctx, 1, 1, 14, 13, s.deeper, s.base, s.hi2, s.dark);
          this._bevelBox(ctx, 16, 1, 15, 13, s.deeper, s.base, s.hi, s.dark);
          this._bevelBox(ctx, 1, 16, 9, 15, s.deeper, s.base, s.hi, s.dark);
          this._bevelBox(ctx, 11, 16, 12, 15, s.deeper, s.base, s.hi2, s.dark);
          this._bevelBox(ctx, 24, 16, 7, 15, s.deeper, s.base, s.hi, s.dark);
        }

        this.scene.textures.addCanvas(`tile_${s.id}_${v}`, canvas);
        if (v === 0) this.scene.textures.addCanvas(`tile_${s.id}`, canvas);
      }
    }
  }

  // === 2. 32-BIT 48x48 PLAYER SPRITESHEETS (ALL 8 ANIMATIONS) ===
  _generatePlayerSheets32() {
    const classes = ['ranger', 'knight', 'mage', 'builder'];
    const skins = Object.keys(SKIN_HEX);

    for (const cls of classes) {
      for (const skin of skins) {
        const key = `player_${cls}_${skin}`;
        const frameCount = 23;
        const F = 48;
        const { canvas, ctx } = this._createCanvas(F * frameCount, F);
        const tunic = SKIN_HEX[skin] || '#48c774';

        for (let f = 0; f < frameCount; f++) {
          this._drawPlayerFrame32(ctx, f * F, cls, tunic, f);
        }

        const tex = this.scene.textures.addCanvas(key, canvas);
        for (let f = 0; f < frameCount; f++) {
          tex.add(f, 0, f * F, 0, F, F);
        }

        const anims = this.scene.anims;
        const defs = [
          { name: 'idle', start: 0, end: 1, rate: 3.5, repeat: -1 },
          { name: 'walk', start: 2, end: 5, rate: 9, repeat: -1 },
          { name: 'run', start: 6, end: 9, rate: 14, repeat: -1 },
          { name: 'attack', start: 10, end: 12, rate: 13, repeat: 0 },
          { name: 'gather', start: 13, end: 15, rate: 11, repeat: 0 },
          { name: 'build', start: 16, end: 17, rate: 9, repeat: 0 },
          { name: 'hurt', start: 18, end: 19, rate: 11, repeat: 0 },
          { name: 'death', start: 20, end: 22, rate: 7, repeat: 0 }
        ];
        for (const d of defs) {
          const animKey = `${key}_${d.name}`;
          if (!anims.exists(animKey)) {
            const frames = [];
            for (let i = d.start; i <= d.end; i++) frames.push({ key, frame: i });
            anims.create({ key: animKey, frames, frameRate: d.rate, repeat: d.repeat });
          }
        }
      }
    }
  }

  _drawPlayerFrame32(ctx, ox, cls, tunicHex, frame) {
    const tunicDark = this._shade(tunicHex, 0.62);
    const tunicHi = this._shade(tunicHex, 1.28);
    const outline = '#121521';

    // Soft elliptical 32-bit ground shadow
    this._ellipse(ctx, ox + 24, 42, 11, 3.5, 'rgba(0,0,0,0.42)');

    // Death animation (frames 20-22)
    if (frame >= 20) {
      const drop = (frame - 19) * 4;
      this._bevelBox(ctx, ox + 8, 25 + drop, 32, 12, outline, tunicHex, tunicHi, tunicDark);
      this._bevelBox(ctx, ox + 9, 26 + drop, 10, 9, outline, '#f2c9a0', '#ffe0bd', '#c99367');
      return;
    }

    const isHurt = frame === 18 || frame === 19;
    const bob = frame === 1 ? 1 : (frame === 3 || frame === 5 || frame === 7 || frame === 9) ? -2 : 0;
    const legShift = (frame === 2 || frame === 6) ? 3 : (frame === 4 || frame === 8) ? -3 : 0;
    const lean = (frame >= 6 && frame <= 9) ? 2 : 0;

    // Flowing 32-bit adventurer cape / travel pack behind body
    const capeSway = (frame === 2 || frame === 6) ? -2 : (frame === 4 || frame === 8) ? 1 : 0;
    this._px(ctx, ox + 10 + lean + capeSway, 20 + bob, 6, 15, outline);
    this._px(ctx, ox + 11 + lean + capeSway, 21 + bob, 4, 13, tunicDark);

    // Legs & detailed cuffed leather boots
    const drawBoot = (bx, by) => {
      this._px(ctx, bx, by, 6, 9, outline);
      this._px(ctx, bx + 1, by + 1, 4, 7, '#4a3222');
      this._px(ctx, bx + 1, by + 1, 4, 2, '#734f36');
      this._px(ctx, bx + 1, by + 6, 4, 2, '#291b12');
    };
    drawBoot(ox + 16, 33 + Math.max(0, legShift));
    drawBoot(ox + 26, 33 + Math.max(0, -legShift));

    // Detailed 32-bit torso tunic with shoulder pads, highlights & sash belt
    const tColor = isHurt ? '#ff6b6b' : tunicHex;
    const tHi = isHurt ? '#ffd6d6' : tunicHi;
    const tDark = isHurt ? '#b91c1c' : tunicDark;

    this._bevelBox(ctx, ox + 14 + lean, 18 + bob, 20, 17, outline, tColor, tHi, tDark);
    // Collar & chest seam
    this._px(ctx, ox + 21 + lean, 19 + bob, 6, 3, '#e2e8f0');
    this._px(ctx, ox + 23 + lean, 22 + bob, 2, 6, tDark);
    // Shoulder guards
    this._bevelBox(ctx, ox + 12 + lean, 18 + bob, 5, 6, outline, tHi, '#ffffff', tDark);
    this._bevelBox(ctx, ox + 31 + lean, 18 + bob, 5, 6, outline, tHi, '#ffffff', tDark);
    // Leather belt + gold buckle + pouch
    this._px(ctx, ox + 15 + lean, 29 + bob, 18, 3, '#472c18');
    this._px(ctx, ox + 15 + lean, 29 + bob, 18, 1, '#734828');
    this._px(ctx, ox + 22 + lean, 29 + bob, 4, 3, '#f59e0b');
    this._px(ctx, ox + 23 + lean, 29 + bob, 2, 1, '#fef08a');

    // Expressive 32-bit head & hair
    this._bevelBox(ctx, ox + 15 + lean, 6 + bob, 18, 14, outline, isHurt ? '#ffd6d6' : '#f2c79d', '#ffe3c4', '#cf966b');
    // Hair fringe & cheeks
    this._px(ctx, ox + 16 + lean, 7 + bob, 16, 3, '#4a3121');
    this._px(ctx, ox + 18 + lean, 15 + bob, 2, 1, '#e8968a');
    this._px(ctx, ox + 28 + lean, 15 + bob, 2, 1, '#e8968a');
    // Detailed eyes with iris + specular shine
    this._px(ctx, ox + 19 + lean, 12 + bob, 3, 3, '#1a1e2e');
    this._px(ctx, ox + 26 + lean, 12 + bob, 3, 3, '#1a1e2e');
    this._px(ctx, ox + 19 + lean, 12 + bob, 1, 1, '#ffffff');
    this._px(ctx, ox + 26 + lean, 12 + bob, 1, 1, '#ffffff');

    // Distinct 32-bit Class Headgear
    if (cls === 'ranger') {
      this._bevelBox(ctx, ox + 13 + lean, 4 + bob, 22, 6, outline, '#225934', '#3da65c', '#153821');
      this._px(ctx, ox + 29 + lean, 1 + bob, 4, 5, '#dc2626');
      this._px(ctx, ox + 30 + lean, 1 + bob, 2, 2, '#fca5a5');
    } else if (cls === 'knight') {
      this._bevelBox(ctx, ox + 14 + lean, 3 + bob, 20, 8, outline, '#8494ab', '#e2e8f0', '#475569');
      this._px(ctx, ox + 22 + lean, 0 + bob, 4, 4, '#dc2626');
      this._px(ctx, ox + 23 + lean, 0 + bob, 2, 2, '#fca5a5');
      this._px(ctx, ox + 18 + lean, 9 + bob, 12, 2, '#1e293b'); // visor slit
    } else if (cls === 'mage') {
      this._bevelBox(ctx, ox + 10 + lean, 6 + bob, 28, 4, outline, '#4c2c8c', '#7c4dff', '#2b1657');
      this._bevelBox(ctx, ox + 16 + lean, 1 + bob, 16, 6, outline, '#5c36a8', '#9c75ff', '#371d6b');
      this._px(ctx, ox + 22 + lean, 0 + bob, 4, 2, '#fde047');
    } else {
      // Engineer gilded helm with goggles
      this._bevelBox(ctx, ox + 14 + lean, 4 + bob, 20, 6, outline, '#d99a1e', '#fde047', '#925b0b');
      this._px(ctx, ox + 17 + lean, 7 + bob, 5, 3, '#38bdf8');
      this._px(ctx, ox + 26 + lean, 7 + bob, 5, 3, '#38bdf8');
      this._px(ctx, ox + 18 + lean, 7 + bob, 2, 1, '#ffffff');
      this._px(ctx, ox + 27 + lean, 7 + bob, 2, 1, '#ffffff');
    }

    // Action swing trails (weapon itself is rendered live via equipment overlay or fallback blade)
    if (frame >= 10 && frame <= 12) {
      const sw = frame - 10;
      if (sw === 1) {
        this._px(ctx, ox + 36, 9, 6, 24, 'rgba(254,249,195,0.75)');
        this._px(ctx, ox + 38, 12, 3, 18, 'rgba(255,255,255,0.9)');
      }
    } else if (frame >= 13 && frame <= 15) {
      const sw = frame - 13;
      this._px(ctx, ox + 33, 12 + sw * 4, 3, 13, '#784c2a');
      this._px(ctx, ox + 30, 10 + sw * 4, 11, 4, '#cbd5e1');
      this._px(ctx, ox + 31, 10 + sw * 4, 9, 1, '#ffffff');
    } else if (frame === 16 || frame === 17) {
      const tap = frame === 17 ? 5 : 0;
      this._px(ctx, ox + 34, 14 + tap, 3, 11, '#784c2a');
      this._bevelBox(ctx, ox + 31, 11 + tap, 10, 6, outline, '#cbd5e1', '#ffffff', '#64748b');
    }
  }

  // === 2B. VISIBLE 32-BIT EQUIPPED WEAPONS & ARMOR OVERLAYS ===
  _generateEquipmentOverlays32() {
    const draw = (key, w, h, fn) => {
      const { canvas, ctx } = this._createCanvas(w, h);
      fn(ctx);
      this.scene.textures.addCanvas(key, canvas);
    };

    const sword = (key, blade, hi, edge, hilt, gem) => {
      draw(key, 24, 24, (ctx) => {
        // Diagonal 32-bit broadsword held outward
        this._px(ctx, 2, 18, 4, 4, '#472c18');
        this._px(ctx, 5, 14, 6, 3, hilt);
        this._px(ctx, 7, 15, 2, 2, gem);
        for (let i = 0; i < 11; i++) {
          this._px(ctx, 8 + i, 13 - i, 4, 4, edge);
          this._px(ctx, 9 + i, 13 - i, 2, 3, blade);
          this._px(ctx, 9 + i, 13 - i, 1, 1, hi);
        }
      });
    };

    sword('eq_wooden_sword', '#a66d3f', '#d9a473', '#472c18', '#5c3a1f', '#fde047');
    sword('eq_stone_sword', '#94a3b8', '#e2e8f0', '#334155', '#78350f', '#cbd5e1');
    sword('eq_iron_sword', '#cbd5e1', '#ffffff', '#475569', '#d97706', '#38bdf8');
    sword('eq_dragon_blade', '#f97316', '#fef08a', '#7f1d1d', '#fbbf24', '#ef4444');

    draw('eq_bow', 24, 24, (ctx) => {
      this._px(ctx, 8, 2, 4, 20, '#5c3a1f');
      this._px(ctx, 9, 3, 2, 18, '#a66d3f');
      this._px(ctx, 12, 3, 4, 3, '#784c2a');
      this._px(ctx, 12, 18, 4, 3, '#784c2a');
      this._px(ctx, 15, 5, 1, 14, '#fef3c7'); // bowstring
      this._px(ctx, 8, 11, 13, 2, '#cbd5e1'); // nocked arrow
      this._px(ctx, 19, 10, 4, 4, '#ffffff');
    });

    // Visible Armor chestplate overlays (rendered right on hero torso!)
    draw('eq_leather_armor', 22, 16, (ctx) => {
      this._bevelBox(ctx, 1, 1, 20, 14, '#29170b', '#8f5426', '#bf783d', '#542f13');
      this._px(ctx, 9, 2, 4, 12, '#47250e');
      this._px(ctx, 10, 5, 2, 2, '#fde047');
    });

    draw('eq_iron_armor', 22, 16, (ctx) => {
      this._bevelBox(ctx, 1, 1, 20, 14, '#1e293b', '#94a3b8', '#f1f5f9', '#475569');
      this._px(ctx, 4, 3, 14, 3, '#e2e8f0');
      this._px(ctx, 9, 6, 4, 5, '#38bdf8'); // sapphire chest crest
      this._px(ctx, 10, 7, 2, 2, '#e0f2fe');
    });
  }

  // === 3. 32-BIT HIGH-DETAIL RESOURCE NODES (48x56) ===
  _generateResources32() {
    const draw = (key, w, h, fn) => {
      const { canvas, ctx } = this._createCanvas(w, h);
      fn(ctx);
      this.scene.textures.addCanvas(key, canvas);
    };

    draw('res_tree', 52, 60, (ctx) => {
      this._ellipse(ctx, 26, 52, 16, 5, 'rgba(0,0,0,0.38)');
      // Gnarled roots & textured bark trunk
      this._bevelBox(ctx, 20, 31, 12, 22, '#24140a', '#6b4226', '#915c36', '#422714');
      this._px(ctx, 17, 48, 5, 4, '#422714');
      this._px(ctx, 30, 48, 5, 4, '#422714');
      // 32-bit multi-tiered leafy canopy
      this._ellipse(ctx, 26, 24, 21, 15, '#133319');
      this._ellipse(ctx, 26, 22, 19, 13, '#1f5427');
      this._ellipse(ctx, 18, 18, 12, 9, '#2e7836');
      this._ellipse(ctx, 33, 19, 11, 9, '#2b7032');
      this._ellipse(ctx, 25, 13, 14, 9, '#3e9944');
      this._ellipse(ctx, 22, 10, 9, 5, '#64c762');
      this._ellipse(ctx, 20, 9, 4, 2, '#a3f09c');
    });

    draw('res_pine_tree', 52, 60, (ctx) => {
      this._ellipse(ctx, 26, 53, 14, 4.5, 'rgba(0,0,0,0.36)');
      this._bevelBox(ctx, 21, 38, 10, 16, '#26160b', '#57361e', '#7a4d2c', '#362010');
      const tiers = [[26, 36, 20, 9], [26, 26, 16, 9], [26, 16, 12, 8], [26, 8, 7, 6]];
      for (const [cx, cy, rx, ry] of tiers) {
        this._ellipse(ctx, cx, cy, rx, ry, '#14382f');
        this._ellipse(ctx, cx, cy - 1, rx - 2, ry - 2, '#215c4c');
        this._ellipse(ctx, cx, cy - 3, rx - 3, Math.max(2, ry - 4), '#dbeeff');
        this._ellipse(ctx, cx - 2, cy - 4, Math.max(2, rx - 6), 2, '#ffffff');
      }
    });

    draw('res_dead_tree', 52, 60, (ctx) => {
      this._ellipse(ctx, 26, 52, 15, 5, 'rgba(0,0,0,0.36)');
      this._bevelBox(ctx, 21, 18, 10, 35, '#1c1618', '#45383a', '#665457', '#2b2224');
      this._px(ctx, 9, 18, 14, 5, '#3b3032');
      this._px(ctx, 29, 22, 15, 5, '#3b3032');
      this._px(ctx, 13, 8, 4, 12, '#524345');
      this._px(ctx, 37, 11, 4, 13, '#524345');
      // Hanging glowing swamp moss
      this._px(ctx, 11, 23, 2, 7, '#65a30d');
      this._px(ctx, 39, 27, 2, 8, '#84cc16');
    });

    const oreRock32 = (key, outline, main, hi, shadow, fleck, fleckHi) => {
      draw(key, 44, 42, (ctx) => {
        this._ellipse(ctx, 22, 35, 16, 5, 'rgba(0,0,0,0.36)');
        this._ellipse(ctx, 22, 23, 17, 13, outline);
        this._ellipse(ctx, 22, 22, 15, 11, main);
        this._ellipse(ctx, 18, 17, 9, 6, hi);
        this._ellipse(ctx, 26, 28, 10, 5, shadow);
        this._px(ctx, 14, 14, 5, 2, 'rgba(255,255,255,0.35)');
        if (fleck) {
          for (const [fx, fy] of [[12, 21], [24, 17], [19, 26], [28, 24]]) {
            this._px(ctx, fx, fy, 6, 5, outline);
            this._px(ctx, fx + 1, fy + 1, 4, 3, fleck);
            this._px(ctx, fx + 1, fy + 1, 2, 1, fleckHi);
          }
        }
      });
    };

    oreRock32('res_rock', '#20242c', '#7a8391', '#b0b8c7', '#4e5561', null, null);
    oreRock32('res_desert_rock', '#473018', '#ba8c50', '#e3b878', '#876030', null, null);
    oreRock32('res_iron_vein', '#1f232b', '#6b7380', '#969fae', '#474e59', '#c97a44', '#ffd0a6');
    oreRock32('res_gold_vein', '#21252e', '#707785', '#9ba3b3', '#494f59', '#f5b800', '#fef9c3');
    oreRock32('res_coal_vein', '#14151a', '#555b66', '#7b828f', '#32363d', '#14151a', '#52525b');

    draw('res_crystal_node', 44, 48, (ctx) => {
      this._ellipse(ctx, 22, 41, 14, 4.5, 'rgba(0,0,0,0.36)');
      // Faceted multi-spire Arcane Crystal cluster
      const spire = (x, y, w, h, dark, mid, hi) => {
        this._px(ctx, x, y, w, h, dark);
        this._px(ctx, x + 2, y + 2, w - 4, h - 4, mid);
        this._px(ctx, x + 3, y + 3, Math.max(2, Math.floor(w * 0.35)), h - 7, hi);
        this._px(ctx, x + 3, y + 3, 2, 6, '#ffffff');
      };
      spire(15, 4, 14, 36, '#1e3a8a', '#3b82f6', '#7dd3fc');
      spire(6, 17, 11, 23, '#312e81', '#6366f1', '#a5b4fc');
      spire(27, 14, 11, 26, '#4c1d95', '#8b5cf6', '#ddd6fe');
    });

    draw('res_fiber_bush', 40, 40, (ctx) => {
      this._ellipse(ctx, 20, 32, 14, 4.5, 'rgba(0,0,0,0.3)');
      this._ellipse(ctx, 20, 22, 15, 11, '#18421e');
      this._ellipse(ctx, 20, 20, 13, 9, '#2e7535');
      this._ellipse(ctx, 16, 17, 8, 5, '#4eb352');
      this._ellipse(ctx, 15, 16, 4, 2, '#86efac');
    });

    draw('res_berry_bush', 40, 40, (ctx) => {
      this._ellipse(ctx, 20, 32, 14, 4.5, 'rgba(0,0,0,0.3)');
      this._ellipse(ctx, 20, 22, 15, 11, '#17401e');
      this._ellipse(ctx, 20, 20, 13, 9, '#2d7536');
      this._ellipse(ctx, 17, 16, 9, 5, '#4aa850');
      for (const [bx, by] of [[11, 18], [23, 15], [17, 24], [26, 22], [12, 26], [21, 19]]) {
        this._circle(ctx, bx, by, 2.5, '#b91c1c');
        this._px(ctx, bx - 1, by - 1, 2, 2, '#ef4444');
        this._px(ctx, bx - 1, by - 1, 1, 1, '#fecaca');
      }
    });

    draw('res_cactus', 40, 48, (ctx) => {
      this._ellipse(ctx, 20, 42, 11, 4, 'rgba(0,0,0,0.3)');
      this._bevelBox(ctx, 15, 7, 10, 35, '#13421a', '#2e873a', '#52bf5f', '#1c5c25');
      this._bevelBox(ctx, 6, 17, 10, 6, '#13421a', '#2e873a', '#52bf5f', '#1c5c25');
      this._bevelBox(ctx, 6, 11, 6, 12, '#13421a', '#359c43', '#5fd46e', '#1c5c25');
      this._bevelBox(ctx, 24, 21, 10, 6, '#13421a', '#2e873a', '#52bf5f', '#1c5c25');
      this._bevelBox(ctx, 28, 14, 6, 13, '#13421a', '#359c43', '#5fd46e', '#1c5c25');
      // Vibrant desert flower on top
      this._px(ctx, 17, 4, 6, 4, '#f43f5e');
      this._px(ctx, 19, 5, 2, 2, '#fde047');
    });

    draw('res_wild_animal', 44, 42, (ctx) => {
      this._ellipse(ctx, 22, 35, 13, 4, 'rgba(0,0,0,0.32)');
      this._bevelBox(ctx, 9, 17, 21, 13, '#3b2412', '#b37542', '#d99962', '#7a4b25');
      this._bevelBox(ctx, 26, 10, 11, 10, '#3b2412', '#c4844e', '#e3a66f', '#87542b');
      // Branching antlers
      this._px(ctx, 28, 3, 2, 7, '#5c3c20');
      this._px(ctx, 33, 3, 2, 7, '#5c3c20');
      this._px(ctx, 26, 5, 3, 2, '#5c3c20');
      this._px(ctx, 35, 5, 3, 2, '#5c3c20');
      // Legs & white tail
      this._px(ctx, 7, 19, 3, 4, '#f8fafc');
      this._px(ctx, 11, 29, 3, 7, '#5c3a1f');
      this._px(ctx, 16, 29, 3, 7, '#472c17');
      this._px(ctx, 24, 29, 3, 7, '#5c3a1f');
      this._px(ctx, 32, 13, 2, 2, '#111827');
    });

    draw('res_dungeon_chest', 40, 38, (ctx) => {
      this._ellipse(ctx, 20, 31, 15, 4.5, 'rgba(0,0,0,0.4)');
      this._bevelBox(ctx, 5, 11, 30, 20, '#24140a', '#8c4f23', '#bd7139', '#572f13');
      this._px(ctx, 5, 19, 30, 3, '#f59e0b');
      this._px(ctx, 7, 11, 3, 20, '#d97706');
      this._px(ctx, 30, 11, 3, 20, '#d97706');
      this._bevelBox(ctx, 16, 16, 8, 8, '#451a03', '#fbbf24', '#fef08a', '#b45309');
      this._px(ctx, 19, 19, 2, 3, '#24140a');
    });

    // 10 Expanded Flora, Sub-Biome Trees & Deep Mountain Ore Nodes (synced with 3D!)
    draw('res_sakura_tree', 56, 68, (ctx) => {
      this._ellipse(ctx, 28, 60, 16, 5, 'rgba(0,0,0,0.34)');
      this._bevelBox(ctx, 23, 36, 10, 24, '#291512', '#523127', '#7a4b3d', '#361e18');
      this._circle(ctx, 28, 24, 18, '#be185d');
      this._circle(ctx, 24, 21, 14, '#f472b6');
      this._circle(ctx, 33, 25, 12, '#f9a8d4');
      this._circle(ctx, 26, 15, 8, '#fdf2f8');
    });

    draw('res_autumn_tree', 56, 68, (ctx) => {
      this._ellipse(ctx, 28, 60, 16, 5, 'rgba(0,0,0,0.34)');
      this._bevelBox(ctx, 23, 36, 10, 24, '#29170b', '#6e4425', '#945f38', '#422714');
      this._circle(ctx, 28, 24, 18, '#9a3412');
      this._circle(ctx, 24, 21, 14, '#ea580c');
      this._circle(ctx, 33, 25, 12, '#f59e0b');
      this._circle(ctx, 26, 15, 8, '#fde047');
    });

    draw('res_apple_tree', 56, 68, (ctx) => {
      this._ellipse(ctx, 28, 60, 16, 5, 'rgba(0,0,0,0.34)');
      this._bevelBox(ctx, 23, 36, 10, 24, '#29170b', '#6e4425', '#945f38', '#422714');
      this._circle(ctx, 28, 24, 18, '#166534');
      this._circle(ctx, 25, 20, 14, '#2e8a38');
      this._circle(ctx, 33, 24, 11, '#4ade80');
      for (const [ax, ay] of [[18, 22], [32, 18], [26, 29], [36, 28]]) this._circle(ctx, ax, ay, 3, '#ef4444');
    });

    draw('res_willow_tree', 56, 68, (ctx) => {
      this._ellipse(ctx, 28, 60, 18, 5, 'rgba(0,0,0,0.34)');
      this._bevelBox(ctx, 22, 34, 12, 26, '#29170b', '#5c3c22', '#805532', '#382212');
      this._circle(ctx, 28, 22, 19, '#365314');
      this._circle(ctx, 28, 20, 16, '#4d7c0f');
      for (let x = 12; x <= 44; x += 6) this._px(ctx, x, 24, 3, 26, '#84cc16');
    });

    draw('res_giant_mushroom', 48, 52, (ctx) => {
      this._ellipse(ctx, 24, 46, 14, 4, 'rgba(0,0,0,0.34)');
      this._bevelBox(ctx, 18, 24, 12, 22, '#475569', '#e2e8f0', '#ffffff', '#94a3b8');
      this._ellipse(ctx, 24, 20, 20, 13, '#581c87');
      this._ellipse(ctx, 24, 18, 17, 10, '#a855f7');
      this._circle(ctx, 16, 16, 3, '#f0abfc');
      this._circle(ctx, 31, 15, 3, '#a5f3fc');
      this._circle(ctx, 24, 12, 2.5, '#ffffff');
    });

    draw('res_mossy_boulder', 44, 40, (ctx) => {
      this._ellipse(ctx, 22, 33, 16, 5, 'rgba(0,0,0,0.34)');
      this._ellipse(ctx, 21, 22, 15, 12, '#334155');
      this._ellipse(ctx, 20, 20, 13, 10, '#64748b');
      this._ellipse(ctx, 18, 13, 10, 5, '#22c55e');
      this._px(ctx, 25, 22, 5, 4, '#d97736');
      this._px(ctx, 26, 22, 2, 2, '#fed7aa');
    });

    draw('res_hollow_log', 44, 32, (ctx) => {
      this._ellipse(ctx, 22, 26, 16, 4, 'rgba(0,0,0,0.32)');
      this._bevelBox(ctx, 6, 13, 32, 13, '#24140a', '#6e4425', '#945f38', '#452814');
      this._px(ctx, 12, 11, 18, 4, '#22c55e');
      this._px(ctx, 15, 7, 6, 4, '#ef4444');
      this._px(ctx, 28, 8, 5, 4, '#c084fc');
    });

    draw('res_mythril_vein', 44, 44, (ctx) => {
      this._ellipse(ctx, 22, 36, 16, 5, 'rgba(0,0,0,0.36)');
      this._ellipse(ctx, 22, 24, 15, 12, '#1e293b');
      this._ellipse(ctx, 21, 22, 13, 10, '#475569');
      this._px(ctx, 12, 15, 7, 9, '#38bdf8'); this._px(ctx, 13, 16, 3, 5, '#e0f2fe');
      this._px(ctx, 24, 12, 8, 12, '#a855f7'); this._px(ctx, 26, 13, 3, 6, '#f3e8ff');
    });

    draw('res_obsidian_vein', 44, 48, (ctx) => {
      this._ellipse(ctx, 22, 41, 15, 5, 'rgba(0,0,0,0.4)');
      this._bevelBox(ctx, 13, 10, 18, 30, '#09070d', '#241b2e', '#4c3a63', '#140f1a');
      this._px(ctx, 17, 17, 5, 6, '#f43f5e'); this._px(ctx, 18, 18, 2, 3, '#fde047');
      this._px(ctx, 23, 26, 4, 5, '#ef4444');
    });

    draw('res_herb_patch', 38, 36, (ctx) => {
      this._ellipse(ctx, 19, 29, 12, 4, 'rgba(0,0,0,0.28)');
      this._circle(ctx, 19, 22, 10, '#15803d');
      this._circle(ctx, 13, 17, 4, '#f472b6');
      this._circle(ctx, 24, 16, 4, '#38bdf8');
      this._circle(ctx, 19, 12, 4, '#f97316');
      this._circle(ctx, 19, 12, 1.5, '#fef08a');
    });
  }

  // === 4. 32-BIT BUILDINGS & 4-FRAME ANIMATED DEFENSIVE TOWERS (48x60) ===
  _generateBuildingsAndTowers32() {
    const draw = (key, w, h, fn) => {
      const { canvas, ctx } = this._createCanvas(w, h);
      fn(ctx);
      this.scene.textures.addCanvas(key, canvas);
    };

    const makeAnimSheet = (key, animKey, w, h, frames, rate, drawFrameFn) => {
      const { canvas, ctx } = this._createCanvas(w * frames, h);
      for (let f = 0; f < frames; f++) {
        drawFrameFn(ctx, f * w, f);
      }
      const tex = this.scene.textures.addCanvas(key, canvas);
      for (let f = 0; f < frames; f++) tex.add(f, 0, f * w, 0, w, h);
      if (!this.scene.anims.exists(animKey)) {
        const list = [];
        for (let f = 0; f < frames; f++) list.push({ key, frame: f });
        this.scene.anims.create({ key: animKey, frames: list, frameRate: rate, repeat: -1 });
      }
    };

    // Base structures (36x36 crisp beveled 32-bit structures)
    draw('bld_wooden_wall', 36, 36, (ctx) => {
      this._bevelBox(ctx, 1, 2, 34, 32, '#29170b', '#87542d', '#b87b48', '#523017');
      for (let x = 7; x < 32; x += 7) this._px(ctx, x, 4, 2, 28, '#4f2f17');
      this._bevelBox(ctx, 3, 10, 30, 5, '#3b2210', '#a66b3c', '#cf915d', '#6e4322');
      this._bevelBox(ctx, 3, 22, 30, 5, '#3b2210', '#7a4b26', '#9e6538', '#4f2e15');
    });

    draw('bld_stone_wall', 36, 36, (ctx) => {
      this._bevelBox(ctx, 1, 2, 34, 32, '#1d2129', '#7b8494', '#b8c1d1', '#49505e');
      this._bevelBox(ctx, 3, 4, 14, 10, '#363c47', '#8a93a3', '#c7cfde', '#555d6b');
      this._bevelBox(ctx, 19, 4, 14, 10, '#363c47', '#7b8494', '#b0b9c9', '#4c5361');
      this._bevelBox(ctx, 3, 16, 9, 10, '#363c47', '#7b8494', '#b0b9c9', '#4c5361');
      this._bevelBox(ctx, 14, 16, 19, 10, '#363c47', '#8a93a3', '#c7cfde', '#555d6b');
    });

    draw('bld_gate', 36, 36, (ctx) => {
      this._bevelBox(ctx, 1, 2, 8, 32, '#2b180c', '#6b4222', '#99643a', '#422612');
      this._bevelBox(ctx, 27, 2, 8, 32, '#2b180c', '#6b4222', '#99643a', '#422612');
      this._bevelBox(ctx, 9, 7, 18, 22, '#2b180c', '#9e693a', '#c78c56', '#613c1d');
      this._px(ctx, 17, 7, 2, 22, '#2b180c');
      this._px(ctx, 13, 17, 3, 3, '#fde047');
      this._px(ctx, 20, 17, 3, 3, '#fde047');
    });

    draw('bld_floor', 32, 32, (ctx) => {
      this._px(ctx, 0, 0, 32, 32, '#9c6e42');
      for (let y = 0; y < 32; y += 8) {
        this._px(ctx, 0, y, 32, 1, '#5e3f21');
        this._px(ctx, 0, y + 1, 32, 1, '#bf8d5c');
        this._px(ctx, (y * 2 + 6) % 26, y, 1, 8, '#5e3f21');
      }
    });

    draw('bld_roof', 32, 32, (ctx) => {
      this._px(ctx, 0, 0, 32, 32, 'rgba(145, 58, 42, 0.74)');
      for (let y = 1; y < 32; y += 6) {
        this._px(ctx, 0, y, 32, 2, 'rgba(84, 30, 22, 0.78)');
        this._px(ctx, 0, y + 2, 32, 1, 'rgba(204, 102, 82, 0.52)');
      }
    });

    draw('bld_storage_chest', 36, 36, (ctx) => {
      this._ellipse(ctx, 18, 31, 13, 3.5, 'rgba(0,0,0,0.38)');
      this._bevelBox(ctx, 4, 8, 28, 22, '#26140a', '#915628', '#c47b41', '#593215');
      this._px(ctx, 4, 17, 28, 3, '#475569');
      this._bevelBox(ctx, 14, 14, 8, 7, '#451a03', '#fbbf24', '#fef08a', '#b45309');
    });

    draw('bld_workbench', 36, 36, (ctx) => {
      this._ellipse(ctx, 18, 31, 14, 4, 'rgba(0,0,0,0.36)');
      this._bevelBox(ctx, 3, 8, 30, 16, '#2b190d', '#a86e3d', '#d6975e', '#694120');
      this._px(ctx, 6, 24, 5, 7, '#543319');
      this._px(ctx, 25, 24, 5, 7, '#543319');
      // Tools resting on bench
      this._px(ctx, 7, 11, 8, 4, '#cbd5e1');
      this._px(ctx, 10, 15, 2, 6, '#5c3a1f');
      this._px(ctx, 20, 12, 9, 3, '#e2e8f0');
      this._px(ctx, 18, 12, 3, 5, '#dc2626');
    });

    draw('bld_farm_plot', 34, 34, (ctx) => {
      this._bevelBox(ctx, 1, 1, 32, 32, '#2e1d10', '#593b24', '#754f32', '#3b2515');
      for (let y = 6; y < 28; y += 7) {
        this._px(ctx, 4, y, 26, 3, '#362112');
        for (let x = 7; x < 28; x += 8) {
          this._px(ctx, x, y - 2, 4, 4, '#2d7a36');
          this._px(ctx, x + 1, y - 3, 3, 3, '#52c45a');
        }
      }
    });

    // Animated Campfire (36x36 x 4)
    makeAnimSheet('bld_campfire', 'anim_campfire', 36, 36, 4, 8, (ctx, ox, f) => {
      const flick = f % 2 === 0 ? 0 : -2;
      const sway = f === 1 ? 1 : f === 3 ? -1 : 0;
      this._ellipse(ctx, ox + 18, 28, 14, 6, 'rgba(0,0,0,0.38)');
      // Stone hearth ring
      for (const [sx, sy] of [[6, 24], [12, 27], [20, 27], [26, 24], [8, 20], [24, 20]]) {
        this._bevelBox(ctx, ox + sx, sy, 6, 5, '#1e242e', '#7a8391', '#b8c0cf', '#494f5c');
      }
      this._px(ctx, ox + 11, 21, 14, 5, '#5c3a1f');
      // Layered 32-bit dancing flame
      this._ellipse(ctx, ox + 18 + sway, 17 + flick, 8, 8 - flick * 0.5, '#dc2626');
      this._ellipse(ctx, ox + 18 + sway, 16 + flick, 6, 7 - flick * 0.5, '#f97316');
      this._ellipse(ctx, ox + 18, 17 + flick * 0.5, 4, 5, '#fde047');
      this._px(ctx, ox + 17, 17, 3, 3, '#ffffff');
      this._px(ctx, ox + 13 + f * 3, 5 - (f % 3), 2, 2, '#fde047');
    });

    // Animated Base Torch (32x36 x 4)
    makeAnimSheet('bld_torch', 'anim_torch', 32, 36, 4, 9, (ctx, ox, f) => {
      const flick = f % 2 === 0 ? 0 : -1;
      const sway = f === 1 ? 1 : f === 3 ? -1 : 0;
      this._ellipse(ctx, ox + 16, 31, 6, 2.5, 'rgba(0,0,0,0.35)');
      this._bevelBox(ctx, ox + 13, 15, 6, 17, '#29170b', '#754927', '#a66d3f', '#4a2c15');
      this._px(ctx, ox + 12, 13, 8, 3, '#475569');
      this._ellipse(ctx, ox + 16 + sway, 9 + flick, 5, 6, '#ea580c');
      this._ellipse(ctx, ox + 16 + sway, 8 + flick, 3.5, 4.5, '#facc15');
      this._px(ctx, ox + 15, 8 + flick, 2, 3, '#ffffff');
    });

    // === ALL 6 ANIMATED 32-BIT DEFENSIVE TOWERS (48x60 x 4 frames!) ===
    const drawTowerPedestal = (ctx, ox, outline, stone, hi, dark, trim, trimHi) => {
      this._ellipse(ctx, ox + 24, 53, 18, 5.5, 'rgba(0,0,0,0.42)');
      // Stepped stone foundation
      this._bevelBox(ctx, ox + 7, 41, 34, 13, outline, dark, stone, outline);
      // Main tower body with vertical depth shading
      this._bevelBox(ctx, ox + 10, 21, 28, 24, outline, stone, hi, dark);
      // Recessed arrow slit / window
      this._px(ctx, ox + 21, 30, 6, 9, outline);
      this._px(ctx, ox + 22, 31, 4, 7, '#0f172a');
      // Upper gallery crown
      this._bevelBox(ctx, ox + 7, 17, 34, 7, outline, trim, trimHi, dark);
    };

    // 1. Archer Tower (fluttering crimson banner + wooden watchdeck + mounted crossbow)
    makeAnimSheet('bld_archer_tower', 'anim_archer_tower', 48, 60, 4, 6, (ctx, ox, f) => {
      drawTowerPedestal(ctx, ox, '#26170d', '#8c5d36', '#bd8653', '#57361d', '#a67244', '#d9a473');
      // Timber battlements
      for (const bx of [8, 17, 26, 35]) {
        this._bevelBox(ctx, ox + bx, 11, 6, 7, '#26170d', '#a67244', '#d9a473', '#613c1f');
      }
      // Crossbow turret
      this._px(ctx, ox + 18, 9, 12, 3, '#472c18');
      this._px(ctx, ox + 22, 5, 4, 9, '#e2e8f0');
      // Fluttering crimson banner
      const wave = f % 2 === 0 ? 0 : 1;
      this._px(ctx, ox + 36, 3, 2, 13, '#cbd5e1');
      this._px(ctx, ox + 38, 4 + wave, 7, 4, '#dc2626');
      this._px(ctx, ox + 38, 4 + wave, 4, 2, '#f87171');
    });

    // 2. Cannon Tower (heavy iron battlements + brass-banded heavy cannon + glowing fuse)
    makeAnimSheet('bld_cannon_tower', 'anim_cannon_tower', 48, 60, 4, 6, (ctx, ox, f) => {
      drawTowerPedestal(ctx, ox, '#181c24', '#697282', '#9aa4b5', '#424854', '#4a5261', '#7d8799');
      // Heavy iron mortar barrel
      this._bevelBox(ctx, ox + 13, 6, 22, 13, '#0f1217', '#2f3540', '#596375', '#171a21');
      this._px(ctx, ox + 14, 10, 20, 3, '#d97706'); // brass band
      this._px(ctx, ox + 14, 10, 20, 1, '#fde047');
      // Glowing mouth & spark fuse
      this._ellipse(ctx, ox + 24, 6, 6, 3, '#090b0f');
      const spark = f % 2 === 0 ? '#fde047' : '#f97316';
      this._px(ctx, ox + 34, 7 - (f % 2), 3, 3, spark);
    });

    // 3. Magic Tower (obsidian spire + bobbing/glowing floating arcane crystal!)
    makeAnimSheet('bld_magic_tower', 'anim_magic_tower', 48, 60, 4, 6, (ctx, ox, f) => {
      drawTowerPedestal(ctx, ox, '#1b1429', '#524378', '#7d6ab0', '#33284f', '#6b569c', '#a78bfa');
      const bob = f === 1 ? -2 : f === 2 ? -3 : f === 3 ? -1 : 0;
      // Floating glowing violet diamond crystal
      this._ellipse(ctx, ox + 24, 10 + bob, 9, 9, 'rgba(168,85,247,0.32)');
      this._px(ctx, ox + 19, 3 + bob, 10, 14, '#581c87');
      this._px(ctx, ox + 20, 4 + bob, 8, 12, '#a855f7');
      this._px(ctx, ox + 22, 5 + bob, 4, 9, '#f3e8ff');
      this._px(ctx, ox + 22, 5 + bob, 2, 4, '#ffffff');
      // Orbiting rune spark
      const rx = 24 + Math.round(Math.cos((f / 4) * Math.PI * 2) * 11);
      this._px(ctx, ox + rx, 11 + bob, 3, 3, '#fde047');
    });

    // 4. Ice Tower (frosted crystal obelisk + floating shimmering frost shard)
    makeAnimSheet('bld_ice_tower', 'anim_ice_tower', 48, 60, 4, 6, (ctx, ox, f) => {
      drawTowerPedestal(ctx, ox, '#152b3d', '#4f82a8', '#8ad2f5', '#2f5775', '#6db6de', '#d6f2ff');
      const bob = f === 1 ? -2 : f === 2 ? -1 : 0;
      this._ellipse(ctx, ox + 24, 10 + bob, 9, 8, 'rgba(56,189,248,0.3)');
      this._px(ctx, ox + 20, 2 + bob, 8, 16, '#0284c7');
      this._px(ctx, ox + 16, 7 + bob, 16, 6, '#38bdf8');
      this._px(ctx, ox + 22, 4 + bob, 4, 12, '#e0f2fe');
      this._px(ctx, ox + 23, 5 + bob, 2, 5, '#ffffff');
    });

    // 5. Fire Tower (volcanic obsidian brazier + roaring 4-frame cauldron flame)
    makeAnimSheet('bld_fire_tower', 'anim_fire_tower', 48, 60, 4, 8, (ctx, ox, f) => {
      drawTowerPedestal(ctx, ox, '#261414', '#593636', '#8a5454', '#382020', '#7a3b2e', '#b85c44');
      const flick = f % 2 === 0 ? 0 : -2;
      const sway = f === 1 ? 1 : f === 3 ? -1 : 0;
      this._bevelBox(ctx, ox + 12, 13, 24, 7, '#1c0f0f', '#3b2424', '#5c3b3b', '#1c0f0f');
      this._ellipse(ctx, ox + 24 + sway, 9 + flick, 10, 7, '#dc2626');
      this._ellipse(ctx, ox + 24 + sway, 8 + flick, 7, 6, '#f97316');
      this._ellipse(ctx, ox + 24, 9 + flick, 4, 4, '#fef08a');
      this._px(ctx, ox + 23, 8 + flick, 2, 2, '#ffffff');
    });

    // 6. Tesla Tower (steel coil spire + crackling electric plasma sphere!)
    makeAnimSheet('bld_tesla_tower', 'anim_tesla_tower', 48, 60, 4, 9, (ctx, ox, f) => {
      drawTowerPedestal(ctx, ox, '#17202b', '#475569', '#94a3b8', '#293445', '#64748b', '#cbd5e1');
      // Copper coil rings
      this._px(ctx, ox + 21, 7, 6, 12, '#cbd5e1');
      this._px(ctx, ox + 15, 13, 18, 2, '#f59e0b');
      this._px(ctx, ox + 17, 10, 14, 2, '#fbbf24');
      // Crackling plasma dome
      this._ellipse(ctx, ox + 24, 6, 8, 6, 'rgba(56,189,248,0.45)');
      this._circle(ctx, ox + 24, 6, 4.5, '#38bdf8');
      this._circle(ctx, ox + 24, 6, 2.5, '#fef08a');
      // Electric arc sparks changing each frame
      const sx = f % 2 === 0 ? 13 : 33;
      const sy = f < 2 ? 4 : 9;
      this._px(ctx, ox + sx, sy, 3, 2, '#7dd3fc');
      this._px(ctx, ox + (48 - sx), sy + 2, 2, 2, '#fef08a');
    });
  }

  // === 5. 32-BIT MONSTERS (44-52px) & COLOSSAL 32-BIT BOSSES (96-112px) ===
  _generateMonstersAndBosses32() {
    const monsterVisuals = {
      // Passive / Neutral / Tameable Wildlife (8 species)
      rabbit: { body: '#f5f5f4', hi: '#fecdd3', dark: '#d6d3d1', eye: '#111827', shape: 'rabbit', size: 38 },
      deer: { body: '#a16207', hi: '#fef3c7', dark: '#713f12', eye: '#111827', shape: 'deer', size: 48 },
      wild_boar: { body: '#5c3a21', hi: '#92400e', dark: '#2e1b0f', eye: '#f97316', shape: 'boar', size: 44 },
      wolf_pup: { body: '#94a3b8', hi: '#e2e8f0', dark: '#475569', eye: '#38bdf8', shape: 'pup', size: 40 },
      wild_horse: { body: '#9a5b32', hi: '#fef3c7', dark: '#542f18', eye: '#111827', shape: 'horse', size: 52 },
      frost_bear: { body: '#e2e8f0', hi: '#bae6fd', dark: '#94a3b8', eye: '#0284c7', shape: 'bear', size: 54 },
      crystal_lizard: { body: '#06b6d4', hi: '#67e8f9', dark: '#0e7490', eye: '#fde047', shape: 'lizard', size: 44 },
      crystal_wisp: { body: '#38bdf8', hi: '#c084fc', dark: '#0284c7', eye: '#ffffff', shape: 'wisp', size: 40 },
      // Aggressive Elites (3 species)
      forest_spider: { body: '#1e293b', hi: '#475569', dark: '#0f172a', eye: '#ef4444', shape: 'spider', size: 44 },
      dark_mage: { body: '#3b0764', hi: '#9333ea', dark: '#1e0536', eye: '#e879f9', shape: 'mage', size: 48 },
      young_wyvern: { body: '#334155', hi: '#38bdf8', dark: '#1e293b', eye: '#fde047', shape: 'wyvern', size: 58 },
      // Classic Biome Monsters (15 species)
      slime: { body: '#22c55e', hi: '#86efac', dark: '#15803d', eye: '#052e16', shape: 'slime', size: 42 },
      ice_slime: { body: '#0ea5e9', hi: '#bae6fd', dark: '#0369a1', eye: '#082f49', shape: 'slime', size: 42 },
      poison_slime: { body: '#84cc16', hi: '#ecfccb', dark: '#4d7c0f', eye: '#1a2e05', shape: 'slime', size: 42 },
      goblin: { body: '#4d943a', hi: '#82cc68', dark: '#2d5c21', eye: '#ef4444', shape: 'humanoid', size: 44 },
      desert_raider: { body: '#c27836', hi: '#f0b071', dark: '#7c471b', eye: '#fde047', shape: 'humanoid', size: 44 },
      swamp_zombie: { body: '#526e4e', hi: '#82a37d', dark: '#31452e', eye: '#bef264', shape: 'humanoid', size: 46 },
      skeleton: { body: '#e2e8f0', hi: '#ffffff', dark: '#94a3b8', eye: '#ef4444', shape: 'humanoid', size: 44 },
      dark_knight: { body: '#312e81', hi: '#818cf8', dark: '#1e1b4b', eye: '#f43f5e', shape: 'humanoid', size: 50 },
      wolf: { body: '#64748b', hi: '#cbd5e1', dark: '#334155', eye: '#facc15', shape: 'beast', size: 44 },
      frost_wolf: { body: '#60a5fa', hi: '#e0f2fe', dark: '#1d4ed8', eye: '#ffffff', shape: 'beast', size: 44 },
      scorpion: { body: '#b45309', hi: '#fbbf24', dark: '#78350f', eye: '#111827', shape: 'scorpion', size: 46 },
      sand_worm: { body: '#d97706', hi: '#fde68a', dark: '#92400e', eye: '#451a03', shape: 'golem', size: 48 },
      snow_golem: { body: '#cbd5e1', hi: '#ffffff', dark: '#64748b', eye: '#0284c7', shape: 'golem', size: 50 },
      shadow_creature: { body: '#4c1d95', hi: '#c084fc', dark: '#2e1065', eye: '#f0abfc', shape: 'golem', size: 46 },
      ancient_guardian: { body: '#5b21b6', hi: '#c4b5fd', dark: '#2e1065', eye: '#fde047', shape: 'golem', size: 52 },
      // COLOSSAL 32-BIT BOSSES (96px - 112px!)
      forest_guardian: { body: '#15803d', hi: '#4ade80', dark: '#14532d', eye: '#fef08a', shape: 'boss', size: 96 },
      frost_king: { body: '#0284c7', hi: '#7dd3fc', dark: '#0c4a6e', eye: '#ffffff', shape: 'boss', size: 96 },
      desert_colossus: { body: '#b45309', hi: '#fcd34d', dark: '#78350f', eye: '#ef4444', shape: 'boss', size: 96 },
      swamp_abomination: { body: '#3f6212', hi: '#a3e635', dark: '#1a2e05', eye: '#e879f9', shape: 'boss', size: 96 },
      ancient_dragon: { body: '#991b1b', hi: '#f97316', dark: '#450a0a', eye: '#fde047', shape: 'dragon', size: 112 }
    };

    for (const [id, v] of Object.entries(monsterVisuals)) {
      const s = v.size;
      const { canvas, ctx } = this._createCanvas(s, s);
      this._ellipse(ctx, s / 2, s - 6, s * 0.34, 4.5, 'rgba(0,0,0,0.42)');

      if (v.shape === 'slime') {
        this._ellipse(ctx, 21, 24, 15, 11, '#10141f');
        this._ellipse(ctx, 21, 23, 13, 9.5, v.body);
        this._ellipse(ctx, 21, 26, 11, 5, v.dark);
        this._ellipse(ctx, 16, 18, 6, 3.5, v.hi);
        this._px(ctx, 13, 17, 3, 2, '#ffffff');
        // Translucent core bubble & cute fierce eyes
        this._circle(ctx, 25, 26, 2.2, v.hi);
        this._px(ctx, 14, 22, 3, 4, v.eye);
        this._px(ctx, 24, 22, 3, 4, v.eye);
        this._px(ctx, 14, 22, 1, 1, '#ffffff');
        this._px(ctx, 24, 22, 1, 1, '#ffffff');
      } else if (v.shape === 'humanoid') {
        const cx = Math.floor(s / 2);
        this._bevelBox(ctx, cx - 9, 6, 18, 13, '#10131c', v.body, v.hi, v.dark);
        this._px(ctx, cx - 5, 11, 3, 3, v.eye);
        this._px(ctx, cx + 2, 11, 3, 3, v.eye);
        this._bevelBox(ctx, cx - 10, 19, 20, 15, '#10131c', v.dark, v.body, '#0f121a');
        this._px(ctx, cx - 7, 33, 5, 7, '#1f2937');
        this._px(ctx, cx + 2, 33, 5, 7, '#1f2937');
        // Detailed weapon & shield
        this._bevelBox(ctx, cx + 10, 15, 5, 15, '#111827', '#cbd5e1', '#ffffff', '#64748b');
        this._bevelBox(ctx, cx - 15, 20, 6, 11, '#111827', '#78350f', '#b45309', '#451a03');
      } else if (v.shape === 'beast') {
        this._bevelBox(ctx, 6, 17, 26, 13, '#11141f', v.body, v.hi, v.dark);
        this._bevelBox(ctx, 26, 11, 12, 11, '#11141f', v.hi, '#ffffff', v.body);
        this._px(ctx, 28, 7, 3, 4, v.dark);
        this._px(ctx, 33, 7, 3, 4, v.dark);
        this._px(ctx, 32, 14, 3, 3, v.eye);
        this._px(ctx, 9, 29, 4, 8, v.dark);
        this._px(ctx, 25, 29, 4, 8, v.dark);
      } else if (v.shape === 'scorpion') {
        this._ellipse(ctx, 22, 26, 12, 8, '#1a1109');
        this._ellipse(ctx, 22, 25, 10, 6.5, v.body);
        this._ellipse(ctx, 22, 23, 7, 3, v.hi);
        // Curved stinger tail
        this._px(ctx, 7, 13, 6, 14, v.dark);
        this._px(ctx, 9, 7, 10, 6, v.body);
        this._px(ctx, 17, 9, 4, 4, '#ef4444'); // venomous barb
        // Pincers
        this._px(ctx, 31, 18, 8, 5, v.hi);
        this._px(ctx, 31, 28, 8, 5, v.hi);
      } else if (v.shape === 'golem') {
        this._bevelBox(ctx, 7, 7, s - 14, s - 16, '#10121c', v.body, v.hi, v.dark);
        this._bevelBox(ctx, 3, 16, 7, 18, '#10121c', v.dark, v.body, '#0b0d14');
        this._bevelBox(ctx, s - 10, 16, 7, 18, '#10121c', v.dark, v.body, '#0b0d14');
        this._px(ctx, Math.floor(s * 0.3), Math.floor(s * 0.34), 5, 5, v.eye);
        this._px(ctx, Math.floor(s * 0.6), Math.floor(s * 0.34), 5, 5, v.eye);
        this._px(ctx, Math.floor(s * 0.42), Math.floor(s * 0.56), Math.floor(s * 0.16), 4, v.hi);
      } else if (v.shape === 'boss') {
        // Colossal 96x96 32-Bit Boss Titan
        this._bevelBox(ctx, 18, 22, 60, 58, '#0c0e14', v.body, v.hi, v.dark);
        // Massive armored pauldrons
        this._bevelBox(ctx, 6, 26, 18, 26, '#0c0e14', v.dark, v.hi, '#0c0e14');
        this._bevelBox(ctx, 72, 26, 18, 26, '#0c0e14', v.dark, v.hi, '#0c0e14');
        // Ornate Boss Crown / Horns
        this._bevelBox(ctx, 24, 6, 10, 18, '#451a03', '#f59e0b', '#fef08a', '#92400e');
        this._bevelBox(ctx, 43, 2, 10, 22, '#451a03', '#fbbf24', '#ffffff', '#b45309');
        this._bevelBox(ctx, 62, 6, 10, 18, '#451a03', '#f59e0b', '#fef08a', '#92400e');
        // Glowing elemental core & menacing eyes
        this._ellipse(ctx, 48, 56, 12, 10, v.dark);
        this._ellipse(ctx, 48, 56, 8, 6, v.hi);
        this._ellipse(ctx, 48, 56, 4, 3, '#ffffff');
        this._px(ctx, 31, 34, 10, 7, v.eye);
        this._px(ctx, 55, 34, 10, 7, v.eye);
        this._px(ctx, 34, 36, 4, 3, '#ffffff');
        this._px(ctx, 58, 36, 4, 3, '#ffffff');
      } else if (v.shape === 'dragon') {
        // Colossal 112x112 32-Bit Ancient Dragon with wide membrane wings & golden scales!
        // Left & Right Wings
        this._bevelBox(ctx, 3, 22, 34, 48, '#2b0606', '#7f1d1d', '#b91c1c', '#450a0a');
        this._bevelBox(ctx, 75, 22, 34, 48, '#2b0606', '#7f1d1d', '#b91c1c', '#450a0a');
        this._px(ctx, 6, 26, 26, 5, '#450a0a');
        this._px(ctx, 80, 26, 26, 5, '#450a0a');
        // Dragon Body & Armored Golden-Orange Belly Plates
        this._bevelBox(ctx, 32, 18, 48, 72, '#1f0505', v.body, '#dc2626', v.dark);
        for (let y = 52; y <= 76; y += 8) {
          this._bevelBox(ctx, 40, y, 32, 7, '#7c2d12', '#f97316', '#fde047', '#c2410c');
        }
        // Golden Curved Horns & Glowing Molten Eyes
        this._bevelBox(ctx, 36, 4, 9, 18, '#451a03', '#f59e0b', '#fef08a', '#92400e');
        this._bevelBox(ctx, 67, 4, 9, 18, '#451a03', '#f59e0b', '#fef08a', '#92400e');
        this._px(ctx, 41, 31, 9, 7, '#fde047');
        this._px(ctx, 62, 31, 9, 7, '#fde047');
        this._px(ctx, 44, 33, 3, 3, '#ffffff');
        this._px(ctx, 65, 33, 3, 3, '#ffffff');
        // Fiery snout glow
        this._px(ctx, 48, 43, 16, 4, '#f97316');
        this._px(ctx, 52, 44, 8, 2, '#fef08a');
      } else if (v.shape === 'rabbit') {
        this._ellipse(ctx, 19, 25, 9, 7, '#1e293b');
        this._ellipse(ctx, 19, 24, 8, 6, v.body);
        this._bevelBox(ctx, 13, 6, 4, 11, '#475569', v.body, '#ffffff', v.dark);
        this._bevelBox(ctx, 21, 6, 4, 11, '#475569', v.body, '#ffffff', v.dark);
        this._px(ctx, 14, 8, 2, 7, v.hi);
        this._px(ctx, 22, 8, 2, 7, v.hi);
        this._px(ctx, 15, 22, 2, 2, v.eye);
        this._px(ctx, 22, 22, 2, 2, v.eye);
        this._px(ctx, 18, 24, 2, 2, v.hi);
        this._circle(ctx, 10, 26, 3, '#ffffff');
      } else if (v.shape === 'deer') {
        this._bevelBox(ctx, 10, 21, 24, 11, '#1c1208', v.body, '#ca8a04', v.dark);
        this._px(ctx, 14, 24, 3, 2, v.hi);
        this._px(ctx, 21, 25, 3, 2, v.hi);
        this._bevelBox(ctx, 28, 12, 11, 11, '#1c1208', v.body, '#ca8a04', v.dark);
        // Golden antlers
        this._px(ctx, 30, 4, 2, 9, '#fbbf24');
        this._px(ctx, 35, 4, 2, 9, '#fbbf24');
        this._px(ctx, 27, 6, 4, 2, '#fde047');
        this._px(ctx, 36, 6, 4, 2, '#fde047');
        this._px(ctx, 34, 15, 2, 2, v.eye);
        this._px(ctx, 12, 32, 3, 10, v.dark);
        this._px(ctx, 29, 32, 3, 10, v.dark);
      } else if (v.shape === 'boar') {
        this._bevelBox(ctx, 7, 17, 26, 15, '#120a05', v.body, v.hi, v.dark);
        this._bevelBox(ctx, 28, 21, 9, 9, '#120a05', v.hi, '#b45309', v.dark);
        this._px(ctx, 34, 26, 4, 2, '#fef3c7');
        this._px(ctx, 35, 23, 2, 4, '#ffffff');
        this._px(ctx, 29, 21, 2, 2, v.eye);
        this._px(ctx, 10, 32, 4, 6, v.dark);
        this._px(ctx, 26, 32, 4, 6, v.dark);
      } else if (v.shape === 'pup') {
        this._bevelBox(ctx, 8, 18, 20, 10, '#1e293b', v.body, v.hi, v.dark);
        this._bevelBox(ctx, 22, 12, 11, 10, '#1e293b', v.hi, '#ffffff', v.body);
        this._px(ctx, 23, 8, 3, 4, v.dark);
        this._px(ctx, 28, 8, 3, 4, v.dark);
        this._px(ctx, 21, 20, 5, 3, '#22d3ee');
        this._px(ctx, 28, 15, 2, 2, v.eye);
        this._px(ctx, 10, 28, 3, 6, v.dark);
        this._px(ctx, 23, 28, 3, 6, v.dark);
      } else if (v.shape === 'horse') {
        this._bevelBox(ctx, 8, 22, 30, 14, '#1a0e06', v.body, '#c27844', v.dark);
        this._bevelBox(ctx, 32, 11, 13, 13, '#1a0e06', v.body, '#c27844', v.dark);
        this._px(ctx, 29, 12, 4, 12, v.hi);
        this._px(ctx, 39, 15, 3, 2, v.eye);
        this._px(ctx, 5, 24, 4, 11, v.dark);
        this._px(ctx, 11, 36, 4, 10, v.dark);
        this._px(ctx, 32, 36, 4, 10, v.dark);
      } else if (v.shape === 'bear') {
        this._bevelBox(ctx, 7, 16, 34, 22, '#1e293b', v.body, '#ffffff', v.dark);
        this._bevelBox(ctx, 34, 14, 14, 14, '#1e293b', v.hi, '#ffffff', v.body);
        this._px(ctx, 36, 11, 4, 3, v.dark);
        this._px(ctx, 41, 18, 3, 3, v.eye);
        this._px(ctx, 10, 38, 6, 10, v.dark);
        this._px(ctx, 31, 38, 6, 10, v.dark);
      } else if (v.shape === 'lizard') {
        this._bevelBox(ctx, 8, 22, 24, 10, '#083344', v.body, v.hi, v.dark);
        this._px(ctx, 3, 25, 7, 4, v.dark);
        this._px(ctx, 13, 17, 4, 6, '#67e8f9');
        this._px(ctx, 20, 16, 4, 7, '#a5f3fc');
        this._px(ctx, 27, 18, 4, 5, '#67e8f9');
        this._bevelBox(ctx, 29, 20, 10, 9, '#083344', v.body, v.hi, v.dark);
        this._px(ctx, 34, 22, 3, 2, v.eye);
      } else if (v.shape === 'wisp') {
        this._circle(ctx, 20, 19, 12, 'rgba(56,189,248,0.28)');
        this._circle(ctx, 20, 19, 8, v.body);
        this._circle(ctx, 20, 18, 5, v.hi);
        this._circle(ctx, 20, 17, 2.5, '#ffffff');
        this._px(ctx, 8, 12, 3, 3, '#c084fc');
        this._px(ctx, 30, 23, 3, 3, '#7dd3fc');
      } else if (v.shape === 'spider') {
        this._ellipse(ctx, 22, 24, 11, 8, '#020617');
        this._ellipse(ctx, 22, 23, 9, 6.5, v.body);
        this._ellipse(ctx, 22, 20, 6, 3, v.hi);
        this._px(ctx, 17, 25, 2, 2, v.eye);
        this._px(ctx, 21, 26, 2, 2, v.eye);
        this._px(ctx, 25, 25, 2, 2, v.eye);
        for (const dy of [-5, -1, 3, 7]) {
          this._px(ctx, 5, 20 + dy, 9, 2, v.dark);
          this._px(ctx, 30, 20 + dy, 9, 2, v.dark);
        }
      } else if (v.shape === 'mage') {
        this._bevelBox(ctx, 14, 18, 20, 24, '#09030f', v.body, v.hi, v.dark);
        this._bevelBox(ctx, 16, 8, 16, 11, '#09030f', '#0f172a', '#1e293b', '#020617');
        this._bevelBox(ctx, 11, 5, 26, 4, '#09030f', v.hi, '#c084fc', v.body);
        this._px(ctx, 20, 1, 8, 5, v.hi);
        this._px(ctx, 19, 12, 3, 2, v.eye);
        this._px(ctx, 26, 12, 3, 2, v.eye);
        this._px(ctx, 37, 10, 3, 30, '#78350f');
        this._circle(ctx, 38.5, 9, 4, '#e879f9');
        this._circle(ctx, 38.5, 9, 2, '#ffffff');
      } else if (v.shape === 'wyvern') {
        this._bevelBox(ctx, 4, 16, 17, 22, '#0f172a', '#0284c7', v.hi, v.dark);
        this._bevelBox(ctx, 37, 16, 17, 22, '#0f172a', '#0284c7', v.hi, v.dark);
        this._bevelBox(ctx, 19, 14, 20, 30, '#0f172a', v.body, '#64748b', v.dark);
        this._px(ctx, 22, 8, 4, 7, '#fbbf24');
        this._px(ctx, 32, 8, 4, 7, '#fbbf24');
        this._px(ctx, 23, 20, 4, 3, v.eye);
        this._px(ctx, 31, 20, 4, 3, v.eye);
      }

      this.scene.textures.addCanvas(`mon_${id}`, canvas);
    }
  }

  // === 6. 32-BIT PROJECTILES & LOOT ===
  _generateProjectilesAndFX32() {
    const draw = (key, w, h, fn) => {
      const { canvas, ctx } = this._createCanvas(w, h);
      fn(ctx);
      this.scene.textures.addCanvas(key, canvas);
    };

    draw('proj_arrow', 18, 8, (ctx) => {
      this._px(ctx, 0, 2, 4, 4, '#ef4444'); // red fletching
      this._px(ctx, 3, 3, 10, 2, '#d9a066');
      this._px(ctx, 12, 1, 6, 6, '#e2e8f0');
      this._px(ctx, 14, 2, 3, 2, '#ffffff');
    });
    draw('proj_cannonball', 14, 14, (ctx) => {
      this._circle(ctx, 7, 7, 6, '#111827');
      this._circle(ctx, 7, 7, 4.5, '#374151');
      this._px(ctx, 4, 4, 3, 3, '#d1d5db');
    });
    draw('proj_arcane', 16, 16, (ctx) => {
      this._circle(ctx, 8, 8, 7, 'rgba(168,85,247,0.45)');
      this._circle(ctx, 8, 8, 4.5, '#a855f7');
      this._circle(ctx, 8, 8, 2.5, '#f5d0fe');
    });
    draw('proj_frost', 16, 16, (ctx) => {
      this._circle(ctx, 8, 8, 6.5, 'rgba(56,189,248,0.4)');
      this._px(ctx, 6, 2, 4, 12, '#38bdf8');
      this._px(ctx, 2, 6, 12, 4, '#7dd3fc');
      this._px(ctx, 6, 6, 4, 4, '#ffffff');
    });
    draw('proj_fireball', 16, 16, (ctx) => {
      this._circle(ctx, 8, 8, 7, '#dc2626');
      this._circle(ctx, 8, 8, 5, '#f97316');
      this._circle(ctx, 8, 8, 3, '#fef08a');
    });
    draw('loot_bag', 24, 24, (ctx) => {
      this._ellipse(ctx, 12, 20, 8, 2.5, 'rgba(0,0,0,0.38)');
      this._bevelBox(ctx, 5, 7, 14, 13, '#3b1804', '#b45309', '#f59e0b', '#78350f');
      this._px(ctx, 7, 4, 10, 4, '#fbbf24');
      this._px(ctx, 10, 11, 4, 4, '#fef08a');
    });
    draw('px_particle', 4, 4, (ctx) => {
      this._px(ctx, 0, 0, 4, 4, '#ffffff');
    });
  }

  // === 7. 32-BIT ITEM ICONS (32x32 HD pixel icons for Inventory/Crafting/HUD) ===
  _generateItemIcons32() {
    const iconSpecs = {
      wood: ['#8a5832', '#5c3b21', '#c78c56', 'log'],
      stone: ['#8c94a1', '#4b525e', '#cfd6e3', 'rock'],
      iron_ore: ['#7a828f', '#c97a44', '#ffd0a6', 'ore'],
      gold_ore: ['#7a828f', '#f5b800', '#fef9c3', 'ore'],
      crystal: ['#3b82f6', '#1e3a8a', '#bae6fd', 'crystal'],
      fiber: ['#22c55e', '#14532d', '#86efac', 'fiber'],
      coal: ['#27272a', '#111114', '#71717a', 'rock'],
      rare_material: ['#9333ea', '#581c87', '#fde047', 'crystal'],
      slime_gel: ['#22c55e', '#15803d', '#bbf7d0', 'orb'],
      copper_ore: ['#c25e28', '#6b2f10', '#fed7aa', 'ore'],
      silver_ore: ['#cbd5e1', '#64748b', '#ffffff', 'ore'],
      mythril_ore: ['#38bdf8', '#1e3a8a', '#e0f2fe', 'ore'],
      obsidian_shard: ['#312e42', '#110f1a', '#a855f7', 'crystal'],
      amethyst: ['#a855f7', '#581c87', '#f3e8ff', 'crystal'],
      ruby_gem: ['#ef4444', '#7f1d1d', '#fecaca', 'crystal'],
      spirit_stone: ['#2dd4bf', '#115e59', '#fef08a', 'orb'],
      moonpetal: ['#f472b6', '#9d174d', '#fdf2f8', 'fiber'],
      glowcap: ['#c084fc', '#581c87', '#a5f3fc', 'orb'],
      spiritroot: ['#b45309', '#451a03', '#86efac', 'fiber'],
      emberbloom: ['#f97316', '#9a3412', '#fef08a', 'fiber'],
      berries: ['#dc2626', '#7f1d1d', '#fca5a5', 'orb'],
      cooked_meat: ['#b45309', '#78350f', '#fde047', 'meat'],
      raw_meat: ['#dc2626', '#7f1d1d', '#fecaca', 'meat'],
      water_flask: ['#0ea5e9', '#0369a1', '#e0f2fe', 'potion'],
      herb_bread: ['#d97706', '#78350f', '#fef3c7', 'meat'],
      ember_stew: ['#ea580c', '#451a03', '#fde047', 'orb'],
      starlight_tea: ['#38bdf8', '#1e3a8a', '#f0f9ff', 'potion'],
      healing_potion: ['#ef4444', '#991b1b', '#fecaca', 'potion'],
      stamina_tonic: ['#22c55e', '#14532d', '#dcfce7', 'potion'],
      antidote_elixir: ['#84cc16', '#365314', '#ecfccb', 'potion'],
      rage_elixir: ['#f43f5e', '#881337', '#fde047', 'potion'],
      spirit_bell_relic: ['#facc15', '#854d0e', '#fef9c3', 'orb'],
      wooden_sword: ['#a66d3f', '#5c3b21', '#e3b282', 'sword'],
      stone_sword: ['#94a3b8', '#475569', '#f1f5f9', 'sword'],
      iron_sword: ['#cbd5e1', '#475569', '#ffffff', 'sword'],
      mythril_sword: ['#38bdf8', '#1d4ed8', '#f0f9ff', 'sword'],
      dragon_blade: ['#f97316', '#991b1b', '#fef08a', 'sword'],
      bow: ['#92400e', '#451a03', '#fde68a', 'bow'],
      pickaxe: ['#94a3b8', '#78350f', '#ffffff', 'pick'],
      axe: ['#cbd5e1', '#78350f', '#ffffff', 'axe'],
      leather_armor: ['#a16207', '#713f12', '#facc15', 'armor'],
      iron_armor: ['#94a3b8', '#475569', '#f8fafc', 'armor'],
      obsidian_armor: ['#312e42', '#110e1c', '#f43f5e', 'armor'],
      wooden_wall: ['#8a5832', '#5c3b21', '#c78c56', 'block'],
      stone_wall: ['#7d8591', '#4b515c', '#c7cfde', 'block'],
      gate: ['#9e6b3b', '#54351c', '#fde047', 'block'],
      floor: ['#9e7246', '#6e4c2b', '#cfa06e', 'block'],
      roof: ['#9e4633', '#5c261c', '#d97662', 'block'],
      storage_chest: ['#945b2b', '#4f2c11', '#fde047', 'block'],
      workbench: ['#a86f3e', '#5c3a1f', '#e2e8f0', 'block'],
      campfire: ['#f97316', '#dc2626', '#fef08a', 'orb'],
      torch: ['#f97316', '#78350f', '#fef08a', 'torch'],
      farm_plot: ['#543822', '#2e1d10', '#4ade80', 'block'],
      archer_tower: ['#b07b48', '#5c3a1f', '#fde68a', 'tower'],
      cannon_tower: ['#484f5c', '#1f242c', '#f97316', 'tower'],
      magic_tower: ['#7c3aed', '#3b166b', '#f3e8ff', 'tower'],
      ice_tower: ['#0284c7', '#0c4a6e', '#e0f2fe', 'tower'],
      fire_tower: ['#dc2626', '#7f1d1d', '#fde047', 'tower'],
      tesla_tower: ['#38bdf8', '#1e293b', '#fef08a', 'tower'],
      boss_summon_orb: ['#9333ea', '#3b0764', '#f43f5e', 'orb']
    };

    for (const [id, [c1, c2, c3, shape]] of Object.entries(iconSpecs)) {
      const { canvas, ctx } = this._createCanvas(32, 32);
      if (shape === 'log') {
        this._bevelBox(ctx, 3, 9, 26, 14, '#29170b', c1, c3, c2);
        this._bevelBox(ctx, 22, 11, 5, 10, c2, '#e3b888', '#fff0d6', c1);
      } else if (shape === 'rock' || shape === 'ore') {
        this._ellipse(ctx, 16, 17, 11, 9, '#181a21');
        this._ellipse(ctx, 16, 16, 9.5, 7.5, c1);
        this._ellipse(ctx, 13, 13, 5, 3, c3);
        if (shape === 'ore') {
          this._px(ctx, 10, 15, 5, 4, c2);
          this._px(ctx, 17, 17, 5, 4, c2);
          this._px(ctx, 11, 15, 2, 2, c3);
          this._px(ctx, 18, 17, 2, 2, c3);
        }
      } else if (shape === 'crystal') {
        this._px(ctx, 11, 3, 10, 26, c2);
        this._px(ctx, 7, 11, 18, 15, c2);
        this._px(ctx, 13, 5, 6, 22, c1);
        this._px(ctx, 14, 6, 3, 14, c3);
        this._px(ctx, 14, 6, 2, 5, '#ffffff');
      } else if (shape === 'fiber') {
        this._px(ctx, 7, 19, 18, 5, c2);
        this._px(ctx, 9, 7, 4, 16, c1);
        this._px(ctx, 14, 4, 4, 19, c3);
        this._px(ctx, 19, 8, 4, 15, c1);
      } else if (shape === 'torch') {
        this._bevelBox(ctx, 13, 14, 6, 15, '#29170b', c2, '#a66d3f', '#422612');
        this._ellipse(ctx, 16, 10, 6, 7, c1);
        this._ellipse(ctx, 16, 9, 3.5, 4.5, c3);
        this._px(ctx, 15, 9, 2, 2, '#ffffff');
      } else if (shape === 'orb') {
        this._circle(ctx, 16, 16, 10, '#12151f');
        this._circle(ctx, 16, 16, 8, c1);
        this._circle(ctx, 13, 13, 3.5, c3);
        this._px(ctx, 12, 12, 2, 2, '#ffffff');
      } else if (shape === 'meat') {
        this._ellipse(ctx, 14, 17, 9, 7, c2);
        this._ellipse(ctx, 14, 16, 7.5, 5.5, c1);
        this._px(ctx, 21, 14, 7, 5, '#f8fafc');
        this._px(ctx, 11, 14, 5, 3, c3);
      } else if (shape === 'potion') {
        this._bevelBox(ctx, 12, 4, 8, 5, '#3b2412', '#d9a473', '#fde68a', '#8c5a32');
        this._circle(ctx, 16, 19, 9, '#1e293b');
        this._circle(ctx, 16, 19, 7, c1);
        this._px(ctx, 12, 15, 4, 4, c3);
      } else if (shape === 'sword') {
        this._px(ctx, 4, 24, 5, 5, c2);
        this._px(ctx, 7, 20, 8, 4, '#f59e0b');
        for (let i = 0; i < 14; i++) {
          this._px(ctx, 11 + i, 19 - i, 5, 5, c2);
          this._px(ctx, 12 + i, 19 - i, 3, 3, c1);
          this._px(ctx, 12 + i, 19 - i, 1, 1, c3);
        }
      } else if (shape === 'bow') {
        this._px(ctx, 9, 4, 5, 24, c1);
        this._px(ctx, 14, 4, 6, 4, c2);
        this._px(ctx, 14, 24, 6, 4, c2);
        this._px(ctx, 19, 7, 2, 18, c3);
      } else if (shape === 'pick') {
        this._px(ctx, 14, 11, 4, 18, c2);
        this._bevelBox(ctx, 4, 6, 24, 6, '#1e293b', c1, c3, '#475569');
      } else if (shape === 'axe') {
        this._px(ctx, 13, 8, 4, 21, c2);
        this._bevelBox(ctx, 15, 6, 11, 11, '#1e293b', c1, c3, '#475569');
      } else if (shape === 'armor') {
        this._bevelBox(ctx, 6, 6, 20, 20, '#181c24', c1, c3, c2);
        this._px(ctx, 12, 11, 8, 8, c3);
      } else if (shape === 'tower') {
        this._bevelBox(ctx, 8, 12, 16, 17, '#181c24', c1, c3, c2);
        this._bevelBox(ctx, 6, 9, 20, 5, '#181c24', c3, '#ffffff', c1);
        this._circle(ctx, 16, 6, 3.5, c3);
      } else {
        this._bevelBox(ctx, 5, 5, 22, 22, '#181c24', c1, c3, c2);
      }
      this.itemIconDataUrls[id] = canvas.toDataURL();
    }
  }
}
