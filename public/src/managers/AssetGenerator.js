import { SKIN_HEX } from '../config/clientConfig.js';

/**
 * HD 64x64 Multi-Frame Animated Procedural Pixel-Art Generator for Phaser 3.
 *
 * Generates crisp 2x HiDPI pixel-art assets with multi-tone shading & outlines:
 * - 13 HD 64x64 Biome Terrain Tiles
 * - 24 HD 64x64 Hero Spritesheets (4 classes x 6 skins, 30 frames across 8 animations, class-specific weapons & capes)
 * - 14 HD 64x64 / 72x88 Resource Nodes
 * - 19 Base Structures, Traps, Sanctuary Core & 6 Defensive Towers (animated 4-frame sheets for glowing/fiery structures)
 * - 21 Animated 4-Frame Monster & Boss Spritesheets (64x64 regular, 88x88 Siege, 112x112 Bosses, 128x128 Dragon)
 * - HD Projectiles, Loot Bags & 32x32 UI Item Icons
 *
 * Respects custom overrides loaded from public/assets/manifest.json (Aseprite / PNG / Spritesheet):
 * if a texture key already exists in Phaser, procedural generation skips it automatically.
 */
export class AssetGenerator {
  constructor(scene) {
    this.scene = scene;
    this.itemIconDataUrls = {};
    this.playerFrameSize = 64;
    this.playerAnimRanges = {
      idle: [0, 1, 2, 3],
      walk: [4, 5, 6, 7, 8, 9],
      run: [10, 11, 12, 13, 14, 15],
      attack: [16, 17, 18, 19],
      gather: [20, 21, 22],
      build: [23, 24],
      hurt: [25, 26],
      death: [27, 28, 29]
    };
  }

  generateAll() {
    this._generateTiles();
    this._generatePlayerSheets();
    this._generateResources();
    this._generateBuildingsAndTowers();
    this._generateTitanLandmarks();
    this._generateMonstersAndBosses();
    this._generateProjectilesAndFX();
    this._generateItemIcons();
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

  /**
   * Curated 64-color Hue-Shifted shading helper:
   * Shadows shift cool (toward deep indigo/plum), highlights shift warm (toward sunlit gold/cream).
   */
  _shade(hex, delta) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    const coolShift = delta < 0 ? Math.abs(delta) * 0.25 : 0;
    const warmShift = delta > 0 ? delta * 0.18 : 0;
    const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 255) + delta + warmShift - coolShift * 0.45)));
    const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 255) + delta + warmShift * 0.55 - coolShift * 0.3)));
    const b = Math.max(0, Math.min(255, Math.round((num & 255) + delta - warmShift * 0.35 + coolShift * 0.85)));
    return `rgb(${r},${g},${b})`;
  }

  _addStatic(key, w, h, drawFn) {
    if (this.scene.textures.exists(key)) return;
    const { canvas, ctx } = this._createCanvas(w, h);
    drawFn(ctx);
    this.scene.textures.addCanvas(key, canvas);
  }

  _addAnimatedSheet(key, animKey, fw, fh, frameCount, rate, drawFrameFn) {
    if (!this.scene.textures.exists(key)) {
      const { canvas, ctx } = this._createCanvas(fw * frameCount, fh);
      for (let f = 0; f < frameCount; f++) {
        drawFrameFn(ctx, f * fw, f);
      }
      const tex = this.scene.textures.addCanvas(key, canvas);
      for (let f = 0; f < frameCount; f++) {
        tex.add(f, 0, f * fw, 0, fw, fh);
      }
    }
    if (!this.scene.anims.exists(animKey) && this.scene.textures.exists(key)) {
      const frames = [];
      for (let i = 0; i < frameCount; i++) frames.push({ key, frame: i });
      this.scene.anims.create({ key: animKey, frames, frameRate: rate, repeat: -1 });
    }
  }

  // === 1. HD 64x64 BIOME TILES ===
  _generateTiles() {
    const specs = [
      { id: 0, base: '#458f42', accents: ['#377535', '#55a650', '#6ec265', '#2d612c'], pattern: 'grass' },
      { id: 1, base: '#336934', accents: ['#265228', '#407a3f', '#5a4a36', '#214223'], pattern: 'forest' },
      { id: 2, base: '#256ba6', accents: ['#1d5687', '#3a88c7', '#73c2f5', '#bae6fd'], pattern: 'water' },
      { id: 3, base: '#dbb667', accents: ['#c79e4f', '#edd28e', '#b58b40', '#f5e2ad'], pattern: 'sand' },
      { id: 4, base: '#2b9dad', accents: ['#218291', '#51c4d4', '#94e9f2', '#d8fbff'], pattern: 'water' },
      { id: 5, base: '#dcecf7', accents: ['#c1d8eb', '#f0f8ff', '#adc9de', '#ffffff'], pattern: 'snow' },
      { id: 6, base: '#87c5ea', accents: ['#68add6', '#b8e3fa', '#e8f8ff', '#5298c4'], pattern: 'ice' },
      { id: 7, base: '#425038', accents: ['#333e2b', '#546347', '#2b3424', '#637352'], pattern: 'swamp' },
      { id: 8, base: '#4d7523', accents: ['#6eab27', '#385917', '#a6eb46', '#d9f99d'], pattern: 'poison' },
      { id: 9, base: '#42394e', accents: ['#342c3f', '#544a64', '#292233', '#665b78'], pattern: 'brick' },
      { id: 10, base: '#262030', accents: ['#181320', '#3c344c', '#564b6b', '#6d6087'], pattern: 'wall' },
      { id: 11, base: '#483b50', accents: ['#9991a3', '#e2dce8', '#992b2b', '#2e2536'], pattern: 'trap' },
      { id: 12, base: '#9b9486', accents: ['#827b6d', '#b8b1a2', '#6e675a', '#cfc9bc'], pattern: 'cobble' }
    ];

    for (const s of specs) {
      this._addStatic(`tile_${s.id}`, 64, 64, (ctx) => {
        this._px(ctx, 0, 0, 64, 64, s.base);

        if (s.pattern === 'grass' || s.pattern === 'forest') {
          for (let i = 0; i < 30; i++) {
            const x = (i * 19 + s.id * 11) % 58;
            const y = (i * 13 + s.id * 7) % 56;
            this._px(ctx, x, y, 2, 6, s.accents[i % 3]);
            this._px(ctx, x + 2, y + 2, 2, 4, s.accents[(i + 1) % 4]);
          }
          // Tiny wildflower / leaf flecks
          this._px(ctx, 14, 22, 3, 3, s.pattern === 'grass' ? '#fde047' : '#85583a');
          this._px(ctx, 44, 48, 3, 3, s.pattern === 'grass' ? '#f8fafc' : '#63412b');
        } else if (s.pattern === 'water') {
          for (let y = 6; y < 60; y += 12) {
            const sx = (y * 5) % 34;
            this._px(ctx, sx, y, 18, 3, s.accents[1]);
            this._px(ctx, sx + 4, y + 1, 10, 2, s.accents[2]);
            this._px(ctx, (sx + 24) % 44, y + 5, 14, 2, s.accents[0]);
            if (y % 24 === 6) this._px(ctx, sx + 8, y, 4, 2, s.accents[3]);
          }
        } else if (s.pattern === 'sand' || s.pattern === 'snow') {
          for (let i = 0; i < 24; i++) {
            const x = (i * 23) % 54;
            const y = (i * 17) % 58;
            this._px(ctx, x, y, 10, 2, s.accents[i % 3]);
            this._px(ctx, x + 2, y + 2, 6, 2, s.accents[(i + 2) % 4]);
          }
        } else if (s.pattern === 'ice') {
          this._px(ctx, 8, 8, 22, 3, s.accents[2]);
          this._px(ctx, 12, 11, 16, 3, s.accents[1]);
          this._px(ctx, 34, 38, 20, 3, s.accents[2]);
          this._px(ctx, 38, 41, 12, 2, s.accents[1]);
          this._px(ctx, 14, 44, 14, 2, s.accents[3]);
        } else if (s.pattern === 'poison') {
          for (const [bx, by, bw, bh] of [[10, 12, 14, 12], [36, 36, 16, 12], [40, 10, 10, 8]]) {
            this._px(ctx, bx, by, bw, bh, s.accents[0]);
            this._px(ctx, bx + 3, by + 2, bw - 6, bh - 6, s.accents[2]);
            this._px(ctx, bx + 4, by + 3, 3, 2, s.accents[3]);
          }
        } else if (s.pattern === 'brick' || s.pattern === 'cobble') {
          for (let y = 0; y < 64; y += 16) {
            this._px(ctx, 0, y + 14, 64, 2, s.accents[2]);
            const off = (y / 16) % 2 === 0 ? 0 : 16;
            for (let x = off; x < 64; x += 32) {
              this._px(ctx, x, y, 2, 14, s.accents[2]);
              this._px(ctx, x + 3, y + 2, 24, 4, s.accents[1]);
              this._px(ctx, x + 4, y + 2, 8, 2, s.accents[3]);
            }
          }
        } else if (s.pattern === 'wall') {
          this._px(ctx, 0, 0, 64, 14, s.accents[2]);
          this._px(ctx, 2, 2, 60, 4, s.accents[3]);
          this._px(ctx, 0, 14, 64, 4, s.accents[0]);
          this._px(ctx, 4, 22, 24, 16, s.accents[1]);
          this._px(ctx, 36, 22, 24, 16, s.accents[1]);
          this._px(ctx, 0, 44, 64, 20, s.accents[0]);
        } else if (s.pattern === 'trap') {
          this._px(ctx, 6, 6, 52, 52, s.accents[3]);
          this._px(ctx, 10, 10, 44, 44, '#362c3d');
          for (const [sx, sy] of [[14, 14], [40, 14], [14, 40], [40, 40], [27, 27]]) {
            this._px(ctx, sx, sy, 10, 10, s.accents[0]);
            this._px(ctx, sx + 2, sy + 2, 6, 6, s.accents[1]);
            this._px(ctx, sx + 4, sy + 4, 2, 2, s.accents[2]);
          }
        } else {
          for (let i = 0; i < 20; i++) {
            this._px(ctx, (i * 19) % 52, (i * 23) % 54, 10, 5, s.accents[i % 4]);
          }
        }
      });
    }
  }

  // === 2. HD 64x64 PLAYER SPRITESHEETS (6 CLASSES incl. 5-HERO RPG PACK, 30 FRAMES EACH) ===
  _generatePlayerSheets() {
    const classes = ['mage', 'warrior', 'ranger', 'rogue', 'knight', 'builder'];
    const skins = Object.keys(SKIN_HEX);
    const FW = this.playerFrameSize; // 64
    const frameCount = 30;

    for (const cls of classes) {
      for (const skin of skins) {
        const key = `player_${cls}_${skin}`;
        const tunic = SKIN_HEX[skin] || '#48c774';

        if (!this.scene.textures.exists(key)) {
          const { canvas, ctx } = this._createCanvas(FW * frameCount, FW);
          for (let f = 0; f < frameCount; f++) {
            this._drawPlayerFrameHD(ctx, f * FW, cls, tunic, f);
          }
          const tex = this.scene.textures.addCanvas(key, canvas);
          for (let f = 0; f < frameCount; f++) {
            tex.add(f, 0, f * FW, 0, FW, FW);
          }
        }

        const anims = this.scene.anims;
        const defs = [
          { name: 'idle', start: 0, end: 3, rate: 5, repeat: -1 },
          { name: 'walk', start: 4, end: 9, rate: 10, repeat: -1 },
          { name: 'run', start: 10, end: 15, rate: 15, repeat: -1 },
          { name: 'attack', start: 16, end: 19, rate: 14, repeat: 0 },
          { name: 'gather', start: 20, end: 22, rate: 11, repeat: 0 },
          { name: 'build', start: 23, end: 24, rate: 9, repeat: 0 },
          { name: 'hurt', start: 25, end: 26, rate: 11, repeat: 0 },
          { name: 'death', start: 27, end: 29, rate: 6, repeat: 0 }
        ];
        for (const d of defs) {
          const animKey = `${key}_${d.name}`;
          if (!anims.exists(animKey) && this.scene.textures.exists(key)) {
            const frames = [];
            for (let i = d.start; i <= d.end; i++) frames.push({ key, frame: i });
            anims.create({ key: animKey, frames, frameRate: d.rate, repeat: d.repeat });
          }
        }
      }
    }
  }

  _drawPlayerFrameHD(ctx, ox, cls, tunic, frame) {
    const tunicDark = this._shade(tunic, -38);
    const tunicHi = this._shade(tunic, 34);
    const capeColor =
      cls === 'ranger' ? '#1f5230' :
      cls === 'warrior' ? '#991b1b' :
      cls === 'rogue' ? '#27272a' :
      cls === 'knight' ? '#1d4ed8' :
      cls === 'mage' ? '#4c1d95' : '#92400e';
    const capeHi = this._shade(capeColor, 26);

    // Ground contact shadow
    this._px(ctx, ox + 17, 54, 30, 6, 'rgba(0,0,0,0.38)');
    this._px(ctx, ox + 21, 55, 22, 4, 'rgba(0,0,0,0.28)');

    // Death frames (27-29)
    if (frame >= 27) {
      const drop = (frame - 26) * 6;
      this._px(ctx, ox + 10, 32 + drop, 44, 16, '#12131c');
      this._px(ctx, ox + 13, 35 + drop, 38, 10, tunicDark);
      this._px(ctx, ox + 15, 35 + drop, 24, 6, tunic);
      this._px(ctx, ox + 12, 34 + drop, 12, 12, '#f2c9a0');
      this._px(ctx, ox + 15, 38 + drop, 4, 2, '#1a1a24');
      return;
    }

    const isHurt = frame === 25 || frame === 26;
    const isIdle = frame <= 3;
    const isWalk = frame >= 4 && frame <= 9;
    const isRun = frame >= 10 && frame <= 15;
    const isAttack = frame >= 16 && frame <= 19;
    const isGather = frame >= 20 && frame <= 22;
    const isBuild = frame === 23 || frame === 24;

    const bob = isIdle
      ? [0, 1, 2, 1][frame]
      : isWalk
        ? [0, -2, -1, 0, -2, -1][frame - 4]
        : isRun
          ? [0, -3, -1, 1, -3, -1][frame - 10]
          : isHurt ? -1 : 0;

    const stride = isWalk
      ? [0, 3, 5, 0, -3, -5][frame - 4]
      : isRun
        ? [2, 6, 8, -2, -6, -8][frame - 10]
        : 0;

    const lean = isRun ? 3 : isAttack ? 2 : isHurt ? -3 : 0;
    const capeSway = isRun ? -6 + (frame % 2) * 2 : isWalk ? -3 + (frame % 3) : [0, -1, -2, -1][frame % 4];

    // Sprint dust particles behind feet
    if (isRun && frame % 2 === 1) {
      this._px(ctx, ox + 8, 52, 6, 4, 'rgba(226,232,240,0.45)');
      this._px(ctx, ox + 13, 50, 4, 4, 'rgba(226,232,240,0.35)');
    }

    // Flowing Back Cape
    this._px(ctx, ox + 14 + lean + capeSway, 26 + bob, 14, 22, '#12131c');
    this._px(ctx, ox + 16 + lean + capeSway, 28 + bob, 10, 18, capeColor);
    this._px(ctx, ox + 18 + lean + capeSway, 28 + bob, 4, 14, capeHi);

    // Legs & Articulated Leather/Steel Boots
    const leftLegY = 44 + Math.max(0, Math.round(stride * 0.5));
    const rightLegY = 44 + Math.max(0, Math.round(-stride * 0.5));
    const leftLegX = ox + 22 + Math.round(stride * 0.45);
    const rightLegX = ox + 34 - Math.round(stride * 0.45);

    this._px(ctx, leftLegX - 1, leftLegY - 1, 10, 13, '#12131c');
    this._px(ctx, leftLegX + 1, leftLegY, 6, 10, '#3a2d28');
    this._px(ctx, leftLegX + 1, leftLegY + 6, 7, 4, '#241b18');

    this._px(ctx, rightLegX - 1, rightLegY - 1, 10, 13, '#12131c');
    this._px(ctx, rightLegX + 1, rightLegY, 6, 10, '#4a3832');
    this._px(ctx, rightLegX + 1, rightLegY + 6, 7, 4, '#241b18');

    // Torso Armor / Tunic with 4-tone shading
    const tx = ox + 19 + lean;
    const ty = 24 + bob;
    this._px(ctx, tx - 2, ty - 2, 30, 24, '#12131c');
    this._px(ctx, tx, ty, 26, 20, isHurt ? '#f87171' : tunicDark);
    this._px(ctx, tx + 2, ty, 20, 16, isHurt ? '#fca5a5' : tunic);
    this._px(ctx, tx + 4, ty + 2, 10, 6, isHurt ? '#fee2e2' : tunicHi);

    // Shoulder Pauldrons
    const pauldronCol = cls === 'knight' ? '#cbd5e1' : cls === 'builder' ? '#f59e0b' : tunicHi;
    this._px(ctx, tx - 3, ty, 7, 8, '#12131c');
    this._px(ctx, tx - 2, ty + 1, 5, 6, pauldronCol);
    this._px(ctx, tx + 22, ty, 7, 8, '#12131c');
    this._px(ctx, tx + 23, ty + 1, 5, 6, pauldronCol);

    // Belt + Gold Buckle
    this._px(ctx, tx, ty + 14, 26, 4, '#4a2e1a');
    this._px(ctx, tx + 10, ty + 13, 6, 6, '#f5c542');
    this._px(ctx, tx + 12, ty + 15, 2, 2, '#fef08a');

    // Head + Shaded Skin + Expressive Eyes
    const hx = ox + 20 + lean;
    const hy = 8 + bob;
    this._px(ctx, hx - 2, hy - 2, 28, 20, '#12131c');
    this._px(ctx, hx, hy, 24, 16, isHurt ? '#ffd6d6' : '#e0b088');
    this._px(ctx, hx + 2, hy, 18, 14, isHurt ? '#ffe8e8' : '#f5cfa8');
    this._px(ctx, hx + 4, hy + 2, 8, 4, '#fce2c4');
    // Eyes with crisp white glint
    this._px(ctx, hx + 6, hy + 7, 4, 4, '#111827');
    this._px(ctx, hx + 7, hy + 7, 2, 2, '#ffffff');
    this._px(ctx, hx + 15, hy + 7, 4, 4, '#111827');
    this._px(ctx, hx + 16, hy + 7, 2, 2, '#ffffff');

    // Distinct HD Headgear & Hair matching the 5-Character RPG Pack!
    if (cls === 'ranger') {
      // Archer: brown ponytail hair + woodland hood trim + back quiver
      this._px(ctx, ox + 12 + lean, 16 + bob, 6, 12, '#78350f'); // quiver
      this._px(ctx, ox + 13 + lean, 13 + bob, 4, 4, '#ef4444'); // arrow fletch
      this._px(ctx, hx - 2, hy - 4, 28, 9, '#12131c');
      this._px(ctx, hx, hy - 2, 24, 6, '#7c4a26');
      this._px(ctx, hx - 5, hy - 1, 7, 11, '#5e351a'); // side ponytail
      this._px(ctx, hx + 2, hy - 2, 16, 3, '#a16236');
    } else if (cls === 'warrior') {
      // Warrior: spiky dark hair + crimson battle scarf around neck
      this._px(ctx, hx - 2, hy - 5, 28, 10, '#12131c');
      this._px(ctx, hx, hy - 3, 24, 7, '#292220');
      this._px(ctx, hx + 4, hy - 6, 6, 4, '#3d322f');
      this._px(ctx, hx + 14, hy - 6, 6, 4, '#3d322f');
      // Red scarf across collar
      this._px(ctx, tx, ty - 1, 26, 6, '#991b1b');
      this._px(ctx, tx + 3, ty, 18, 3, '#ef4444');
    } else if (cls === 'rogue') {
      // Rogue: dark charcoal assassin hood + crimson face mask!
      this._px(ctx, hx - 4, hy - 5, 32, 12, '#12131c');
      this._px(ctx, hx - 2, hy - 3, 28, 8, '#27272a');
      this._px(ctx, hx + 2, hy - 3, 18, 4, '#3f3f46');
      // Crimson ninja/assassin face mask over lower face
      this._px(ctx, hx + 1, hy + 10, 22, 6, '#991b1b');
      this._px(ctx, hx + 3, hy + 11, 16, 3, '#dc2626');
    } else if (cls === 'knight') {
      // Knight: full steel visored helm + cobalt blue plume!
      this._px(ctx, hx - 3, hy - 4, 30, 12, '#12131c');
      this._px(ctx, hx - 1, hy - 2, 26, 9, '#94a3b8');
      this._px(ctx, hx + 2, hy - 2, 16, 4, '#e2e8f0');
      this._px(ctx, hx + 8, hy - 9, 10, 7, '#2563eb'); // cobalt plume
      this._px(ctx, hx + 10, hy - 8, 5, 4, '#60a5fa');
    } else if (cls === 'mage') {
      // Mage: dark spiky hair + purple/gold trimmed collar!
      this._px(ctx, hx - 2, hy - 5, 28, 10, '#12131c');
      this._px(ctx, hx, hy - 3, 24, 7, '#1e2030');
      this._px(ctx, hx + 4, hy - 5, 6, 4, '#333754');
      this._px(ctx, tx - 1, ty - 1, 28, 5, '#4c1d95');
      this._px(ctx, tx + 1, ty, 24, 2, '#f59e0b');
    } else {
      // Blacksmith/Engineer: sturdy hair + beard + smith apron trim
      this._px(ctx, hx - 2, hy - 4, 28, 9, '#12131c');
      this._px(ctx, hx, hy - 2, 24, 6, '#4a311e');
      this._px(ctx, hx + 4, hy + 12, 16, 5, '#3b2516'); // beard
      this._px(ctx, tx + 3, ty + 2, 20, 16, '#78350f'); // leather smith apron
    }

    // Class-Specific Weapons & Multi-Frame Action Swings
    if (isAttack) {
      const sw = frame - 16; // 0..3
      if (cls === 'ranger') {
        this._px(ctx, ox + 45, 22 + bob, 4, 22, '#92400e');
        this._px(ctx, ox + 42, 20 + bob, 5, 4, '#b45309');
        this._px(ctx, ox + 42, 42 + bob, 5, 4, '#b45309');
        this._px(ctx, ox + 40, 23 + bob, 2, 20, '#fde68a');
        this._px(ctx, ox + 42 + sw * 4, 31 + bob, 14, 3, '#4ade80');
        this._px(ctx, ox + 54 + sw * 4, 30 + bob, 5, 5, '#fef08a');
      } else if (cls === 'warrior') {
        // Heavy crimson-gold Broadsword cleave arc
        const sy = 18 - sw * 3;
        this._px(ctx, ox + 42, sy, 20, 6, '#cbd5e1');
        this._px(ctx, ox + 44, sy + 1, 16, 2, '#ffffff');
        this._px(ctx, ox + 40, sy - 2, 5, 10, '#f59e0b');
        if (sw === 1 || sw === 2) {
          this._px(ctx, ox + 52, 10, 9, 34, 'rgba(239, 68, 68, 0.78)');
          this._px(ctx, ox + 55, 14, 4, 26, '#fef08a');
        }
      } else if (cls === 'rogue') {
        // Dual silver dagger X-slash!
        const dOff = sw * 4;
        this._px(ctx, ox + 42 + dOff, 22 + bob, 12, 4, '#e2e8f0');
        this._px(ctx, ox + 10 - dOff * 0.5, 28 + bob, 10, 4, '#e2e8f0');
        if (sw === 1 || sw === 2) {
          this._px(ctx, ox + 48, 16, 10, 24, 'rgba(244, 63, 94, 0.78)');
        }
      } else if (cls === 'knight') {
        // Blue-gold Shield + Broadsword Slash
        this._px(ctx, ox + 10, 26 + bob, 11, 16, '#1e3a8a');
        this._px(ctx, ox + 12, 28 + bob, 7, 12, '#2563eb');
        this._px(ctx, ox + 14, 30 + bob, 3, 8, '#fde047');
        const sy = 20 - sw * 3;
        this._px(ctx, ox + 44, sy, 16, 5, '#e2e8f0');
        this._px(ctx, ox + 42, sy - 1, 4, 7, '#f59e0b');
        if (sw === 1 || sw === 2) {
          this._px(ctx, ox + 52, 12, 8, 30, 'rgba(254, 240, 138, 0.78)');
        }
      } else if (cls === 'mage') {
        // Sapphire Crystal Staff + Blue Arcane Flame Burst
        this._px(ctx, ox + 46, 18 + bob, 4, 30, '#78350f');
        this._px(ctx, ox + 43, 10 + bob, 10, 11, '#0284c7');
        this._px(ctx, ox + 45, 12 + bob, 6, 7, '#7dd3fc');
        if (sw >= 1) {
          const r = 6 + sw * 3;
          this._px(ctx, ox + 50, 16 - sw * 2, r, r, 'rgba(56, 189, 248, 0.88)');
          this._px(ctx, ox + 52, 18 - sw * 2, Math.max(3, r - 4), Math.max(3, r - 4), '#ffffff');
        }
      } else {
        // Blacksmith Hammer Smash + Sparks
        const sy = 18 + sw * 5;
        this._px(ctx, ox + 44, sy, 5, 18, '#78350f');
        this._px(ctx, ox + 40, sy - 4, 14, 8, '#94a3b8');
        if (sw === 2) {
          this._px(ctx, ox + 50, sy - 4, 10, 10, 'rgba(250, 204, 21, 0.85)');
        }
      }
    } else if (isGather) {
      const sw = frame - 20;
      this._px(ctx, ox + 43, 16 + sw * 6, 5, 20, '#784c2a');
      this._px(ctx, ox + 40, 14 + sw * 6, 16, 6, '#cbd5e1');
      this._px(ctx, ox + 42, 14 + sw * 6, 12, 2, '#ffffff');
    } else if (isBuild) {
      const tap = frame === 24 ? 8 : 0;
      this._px(ctx, ox + 44, 18 + tap, 5, 18, '#784c2a');
      this._px(ctx, ox + 40, 16 + tap, 14, 8, '#cbd5e1');
      if (frame === 24) this._px(ctx, ox + 49, 24, 6, 6, '#fde047');
    } else {
      // Resting class weapons matching the 5-Character RPG Pack!
      const armBob = bob + Math.round(stride * 0.25);
      if (cls === 'ranger') {
        this._px(ctx, ox + 46, 24 + armBob, 3, 18, '#92400e');
        this._px(ctx, ox + 44, 24 + armBob, 2, 18, '#fde68a');
      } else if (cls === 'warrior') {
        this._px(ctx, ox + 46, 18 + armBob, 5, 24, '#e2e8f0');
        this._px(ctx, ox + 43, 36 + armBob, 11, 4, '#f59e0b');
      } else if (cls === 'rogue') {
        // Dual daggers held ready!
        this._px(ctx, ox + 11, 32 + armBob, 4, 13, '#cbd5e1');
        this._px(ctx, ox + 10, 31 + armBob, 6, 3, '#f59e0b');
        this._px(ctx, ox + 47, 32 + armBob, 4, 13, '#cbd5e1');
        this._px(ctx, ox + 46, 31 + armBob, 6, 3, '#f59e0b');
      } else if (cls === 'knight') {
        this._px(ctx, ox + 10, 28 + armBob, 10, 15, '#1e3a8a');
        this._px(ctx, ox + 12, 30 + armBob, 6, 11, '#2563eb');
        this._px(ctx, ox + 14, 32 + armBob, 2, 7, '#fde047');
        this._px(ctx, ox + 46, 20 + armBob, 4, 20, '#e2e8f0');
        this._px(ctx, ox + 44, 36 + armBob, 8, 3, '#f59e0b');
      } else if (cls === 'mage') {
        // Sapphire staff + blue hand flame!
        this._px(ctx, ox + 47, 18 + armBob, 3, 30, '#78350f');
        this._px(ctx, ox + 44, 11 + armBob, 9, 9, '#0284c7');
        this._px(ctx, ox + 46, 13 + armBob, 5, 5, '#7dd3fc');
        this._px(ctx, ox + 11, 24 + armBob, 6, 8, '#38bdf8');
        this._px(ctx, ox + 13, 26 + armBob, 2, 4, '#ffffff');
      } else {
        this._px(ctx, ox + 46, 24 + armBob, 4, 18, '#78350f');
        this._px(ctx, ox + 42, 20 + armBob, 12, 7, '#94a3b8');
      }
    }
  }

  // === 3. HD 64x64 / 72x88 RESOURCE NODES ===
  _generateResources() {
    this._addStatic('res_tree', 72, 88, (ctx) => {
      this._px(ctx, 18, 72, 36, 10, 'rgba(0,0,0,0.34)');
      this._px(ctx, 26, 44, 20, 34, '#3d2414');
      this._px(ctx, 29, 46, 14, 30, '#5c3b21');
      this._px(ctx, 32, 48, 6, 26, '#7a5030');
      this._px(ctx, 8, 14, 56, 38, '#173b1b');
      this._px(ctx, 12, 8, 48, 36, '#28692e');
      this._px(ctx, 18, 12, 36, 24, '#3e9141');
      this._px(ctx, 22, 14, 16, 10, '#66bd64');
      this._px(ctx, 42, 22, 10, 8, '#54ad53');
    });

    this._addStatic('res_pine_tree', 72, 88, (ctx) => {
      this._px(ctx, 20, 74, 32, 8, 'rgba(0,0,0,0.34)');
      this._px(ctx, 30, 56, 12, 24, '#4d321c');
      this._px(ctx, 10, 40, 52, 20, '#183d32');
      this._px(ctx, 16, 24, 40, 20, '#255c4c');
      this._px(ctx, 24, 8, 24, 20, '#367864');
      // Snow caps
      this._px(ctx, 24, 8, 24, 7, '#eef8ff');
      this._px(ctx, 16, 24, 40, 6, '#d8eefc');
      this._px(ctx, 12, 40, 48, 5, '#c5e2f5');
    });

    this._addStatic('res_dead_tree', 72, 88, (ctx) => {
      this._px(ctx, 20, 72, 32, 9, 'rgba(0,0,0,0.32)');
      this._px(ctx, 28, 28, 16, 50, '#2e2524');
      this._px(ctx, 31, 30, 8, 44, '#4a3d3b');
      this._px(ctx, 12, 20, 18, 8, '#3d3231');
      this._px(ctx, 42, 28, 18, 8, '#3d3231');
      this._px(ctx, 20, 12, 8, 16, '#4a3d3b');
    });

    const rockDraw = (key, dark, main, hi, fleck) => {
      this._addStatic(key, 64, 64, (ctx) => {
        this._px(ctx, 10, 48, 44, 10, 'rgba(0,0,0,0.34)');
        this._px(ctx, 8, 20, 48, 32, '#1e2028');
        this._px(ctx, 12, 16, 40, 32, dark);
        this._px(ctx, 14, 18, 32, 24, main);
        this._px(ctx, 18, 20, 18, 10, hi);
        if (fleck) {
          this._px(ctx, 18, 28, 8, 8, fleck);
          this._px(ctx, 36, 24, 8, 8, fleck);
          this._px(ctx, 28, 38, 10, 6, fleck);
          this._px(ctx, 20, 29, 3, 3, '#ffffff');
          this._px(ctx, 38, 25, 3, 3, '#ffffff');
        }
      });
    };

    rockDraw('res_rock', '#5c626e', '#7d8491', '#a8b1bf', null);
    rockDraw('res_desert_rock', '#8f6a3b', '#b88d56', '#dbaf76', null);
    rockDraw('res_iron_vein', '#525863', '#717885', '#969fab', '#d99866');
    rockDraw('res_gold_vein', '#5a5f6b', '#7a808c', '#9da4b0', '#ffd13b');
    rockDraw('res_coal_vein', '#444852', '#606670', '#7f8694', '#181920');

    this._addStatic('res_crystal_node', 64, 72, (ctx) => {
      this._px(ctx, 12, 58, 40, 8, 'rgba(0,0,0,0.35)');
      this._px(ctx, 22, 6, 20, 54, '#1d4ed8');
      this._px(ctx, 26, 10, 12, 46, '#38bdf8');
      this._px(ctx, 10, 28, 16, 32, '#4f46e5');
      this._px(ctx, 38, 24, 16, 36, '#6366f1');
      this._px(ctx, 28, 12, 4, 24, '#ffffff');
      this._px(ctx, 42, 28, 4, 14, '#c7d2fe');
    });

    this._addStatic('res_fiber_bush', 64, 64, (ctx) => {
      this._px(ctx, 10, 46, 44, 8, 'rgba(0,0,0,0.28)');
      this._px(ctx, 12, 24, 40, 26, '#235929');
      this._px(ctx, 16, 16, 32, 28, '#3c8c3f');
      this._px(ctx, 22, 18, 16, 10, '#66c462');
    });

    this._addStatic('res_berry_bush', 64, 64, (ctx) => {
      this._px(ctx, 10, 46, 44, 8, 'rgba(0,0,0,0.28)');
      this._px(ctx, 12, 24, 40, 26, '#215427');
      this._px(ctx, 16, 16, 32, 28, '#38823c');
      for (const [bx, by] of [[18, 26], [36, 22], [28, 36], [42, 34], [22, 38]]) {
        this._px(ctx, bx, by, 6, 6, '#e11d48');
        this._px(ctx, bx + 1, by + 1, 2, 2, '#fda4af');
      }
    });

    this._addStatic('res_cactus', 64, 72, (ctx) => {
      this._px(ctx, 18, 60, 28, 8, 'rgba(0,0,0,0.28)');
      this._px(ctx, 26, 10, 12, 52, '#277031');
      this._px(ctx, 12, 26, 14, 8, '#277031');
      this._px(ctx, 12, 18, 8, 16, '#399946');
      this._px(ctx, 38, 32, 14, 8, '#277031');
      this._px(ctx, 44, 22, 8, 18, '#399946');
      this._px(ctx, 29, 14, 4, 42, '#52c962');
    });

    this._addStatic('res_wild_animal', 64, 64, (ctx) => {
      this._px(ctx, 12, 50, 40, 8, 'rgba(0,0,0,0.28)');
      this._px(ctx, 16, 28, 30, 18, '#8f5a30');
      this._px(ctx, 18, 30, 24, 12, '#b07544');
      this._px(ctx, 40, 18, 14, 14, '#c48652');
      this._px(ctx, 44, 10, 4, 8, '#5e3c20');
      this._px(ctx, 50, 10, 4, 8, '#5e3c20');
      this._px(ctx, 18, 44, 6, 10, '#6e4526');
      this._px(ctx, 38, 44, 6, 10, '#6e4526');
      this._px(ctx, 48, 22, 4, 4, '#14141c');
    });

    this._addStatic('res_dungeon_chest', 64, 64, (ctx) => {
      this._px(ctx, 8, 48, 48, 8, 'rgba(0,0,0,0.38)');
      this._px(ctx, 10, 20, 44, 32, '#2e1a0e');
      this._px(ctx, 14, 24, 36, 24, '#8c5327');
      this._px(ctx, 14, 24, 36, 7, '#b56e35');
      this._px(ctx, 14, 32, 36, 4, '#f5c542');
      this._px(ctx, 28, 28, 8, 12, '#fde047');
      this._px(ctx, 30, 30, 4, 4, '#ffffff');
    });
  }

  // === 4. ULTRA-HD 128x160 SANCTUARY CORE & 6 TOWERS + 64x64 BASE STRUCTURES ===
  _generateBuildingsAndTowers() {
    // Monumental 128x160 4-Frame Animated Sanctuary Core (Hue-Shifted 64-Color Palette)
    this._addAnimatedSheet('bld_base_core', 'bld_base_core_anim', 128, 160, 4, 6, (ctx, ox, f) => {
      const bob = [0, -5, -8, -5][f];
      // Ground shadow + carved stepped stone plinth
      this._px(ctx, ox + 14, 134, 100, 18, 'rgba(10,8,22,0.48)');
      this._px(ctx, ox + 16, 106, 96, 36, '#14192e');
      this._px(ctx, ox + 22, 110, 84, 28, '#2d3a59');
      this._px(ctx, ox + 26, 112, 76, 10, '#4f628c');
      this._px(ctx, ox + 28, 112, 34, 4, '#7d95c4');
      // Engraved gold rune frieze
      this._px(ctx, ox + 20, 98, 88, 10, '#78350f');
      this._px(ctx, ox + 24, 100, 80, 6, '#f59e0b');
      this._px(ctx, ox + 30, 100, 40, 2, '#fef08a');
      this._px(ctx, ox + 56, 116, 16, 14, '#0284c7');
      this._px(ctx, ox + 60, 119, 8, 8, f % 2 === 0 ? '#7dd3fc' : '#ffffff');
      // Corner brazier crystals
      this._px(ctx, ox + 22, 92, 8, 10, '#38bdf8');
      this._px(ctx, ox + 98, 92, 8, 10, '#38bdf8');
      // Levitating multi-faceted Sanctuary Crystal Obelisk
      this._px(ctx, ox + 38, 20 + bob, 52, 70, '#0c234a');
      this._px(ctx, ox + 42, 16 + bob, 44, 76, '#0369a1');
      this._px(ctx, ox + 48, 10 + bob, 32, 84, '#0ea5e9');
      this._px(ctx, ox + 54, 16 + bob, 20, 66, '#7dd3fc');
      this._px(ctx, ox + 58, 22 + bob, 10, 44, '#e0f2fe');
      this._px(ctx, ox + 60, 26 + bob, 5, 22, '#ffffff');
      // Orbiting golden-cyan rune stones
      const orb1 = [[14, 54], [104, 42], [96, 74], [22, 68]][f];
      const orb2 = [[102, 68], [20, 46], [28, 76], [98, 46]][f];
      this._px(ctx, ox + orb1[0], orb1[1], 10, 10, '#f59e0b');
      this._px(ctx, ox + orb1[0] + 2, orb1[1] + 2, 6, 6, '#fef08a');
      this._px(ctx, ox + orb2[0], orb2[1], 8, 8, '#38bdf8');
      this._px(ctx, ox + orb2[0] + 2, orb2[1] + 2, 4, 4, '#ffffff');
    });

    this._addStatic('bld_wooden_wall', 64, 64, (ctx) => {
      this._px(ctx, 2, 4, 60, 56, '#362010');
      this._px(ctx, 6, 8, 52, 48, '#8a5832');
      for (let x = 12; x < 56; x += 12) this._px(ctx, x, 8, 4, 48, '#59361c');
      this._px(ctx, 6, 18, 52, 6, '#ad7344');
      this._px(ctx, 6, 42, 52, 6, '#694020');
    });

    this._addStatic('bld_stone_wall', 64, 64, (ctx) => {
      this._px(ctx, 2, 4, 60, 56, '#262a33');
      this._px(ctx, 6, 8, 52, 48, '#7a828f');
      this._px(ctx, 6, 24, 52, 4, '#474e59');
      this._px(ctx, 6, 40, 52, 4, '#474e59');
      this._px(ctx, 30, 8, 4, 16, '#474e59');
      this._px(ctx, 18, 28, 4, 12, '#474e59');
      this._px(ctx, 42, 28, 4, 12, '#474e59');
      this._px(ctx, 8, 10, 20, 8, '#aab4c4');
      this._px(ctx, 24, 29, 16, 6, '#9ca6b5');
    });

    this._addStatic('bld_gate', 64, 64, (ctx) => {
      this._px(ctx, 4, 4, 12, 56, '#4d2f18');
      this._px(ctx, 48, 4, 12, 56, '#4d2f18');
      this._px(ctx, 16, 16, 32, 32, '#9e6b3b');
      this._px(ctx, 30, 16, 4, 32, '#3d2411');
      this._px(ctx, 22, 30, 6, 4, '#f5c542');
      this._px(ctx, 36, 30, 6, 4, '#f5c542');
    });

    this._addStatic('bld_floor', 64, 64, (ctx) => {
      this._px(ctx, 0, 0, 64, 64, '#9c7045');
      for (let y = 0; y < 64; y += 16) {
        this._px(ctx, 0, y, 64, 2, '#6b4928');
        this._px(ctx, (y * 2) % 48, y, 2, 16, '#6b4928');
        this._px(ctx, 4, y + 3, 24, 3, '#b58454');
      }
    });

    this._addStatic('bld_roof', 64, 64, (ctx) => {
      this._px(ctx, 0, 0, 64, 64, 'rgba(138, 63, 47, 0.75)');
      for (let y = 4; y < 64; y += 12) {
        this._px(ctx, 0, y, 64, 4, 'rgba(92, 38, 28, 0.78)');
        this._px(ctx, 4, y + 4, 56, 2, 'rgba(176, 88, 68, 0.5)');
      }
    });

    this._addStatic('bld_storage_chest', 64, 64, (ctx) => {
      this._px(ctx, 8, 16, 48, 40, '#2e1b0f');
      this._px(ctx, 12, 20, 40, 32, '#945b2b');
      this._px(ctx, 12, 20, 40, 8, '#b5733a');
      this._px(ctx, 12, 32, 40, 4, '#475569');
      this._px(ctx, 28, 28, 8, 10, '#f6c844');
      this._px(ctx, 30, 30, 4, 4, '#ffffff');
    });

    this._addStatic('bld_workbench', 64, 64, (ctx) => {
      this._px(ctx, 6, 16, 52, 36, '#452a16');
      this._px(ctx, 10, 20, 44, 24, '#a86f3e');
      this._px(ctx, 16, 24, 12, 8, '#cbd5e1');
      this._px(ctx, 34, 26, 14, 6, '#e2e8f0');
      this._px(ctx, 10, 44, 8, 12, '#5c3a1f');
      this._px(ctx, 46, 44, 8, 12, '#5c3a1f');
    });

    // Animated Campfire (64x64, 4 frames)
    this._addAnimatedSheet('bld_campfire', 'bld_campfire_anim', 64, 64, 4, 8, (ctx, ox, f) => {
      this._px(ctx, ox + 12, 38, 40, 16, '#422a19');
      this._px(ctx, ox + 16, 40, 32, 10, '#6e472b');
      const fh = [22, 28, 25, 30][f];
      const fx = [0, -2, 2, -1][f];
      this._px(ctx, ox + 18 + fx, 44 - fh, 28, fh, '#dc2626');
      this._px(ctx, ox + 22 + fx, 44 - fh + 4, 20, fh - 4, '#f97316');
      this._px(ctx, ox + 26, 44 - Math.round(fh * 0.65), 12, Math.round(fh * 0.55), '#fde047');
      this._px(ctx, ox + 29, 36, 6, 6, '#ffffff');
      this._px(ctx, ox + 20 + f * 7, 14 - f * 2, 4, 4, '#fde047');
    });

    // Animated Watch Torch (64x64, 4 frames)
    this._addAnimatedSheet('bld_torch', 'bld_torch_anim', 64, 64, 4, 8, (ctx, ox, f) => {
      this._px(ctx, ox + 22, 52, 20, 8, 'rgba(0,0,0,0.32)');
      this._px(ctx, ox + 28, 26, 8, 30, '#6b4226');
      this._px(ctx, ox + 25, 24, 14, 6, '#475569');
      const fh = [14, 18, 16, 20][f];
      this._px(ctx, ox + 24, 25 - fh, 16, fh, '#f97316');
      this._px(ctx, ox + 27, 25 - fh + 3, 10, fh - 4, '#fde047');
      this._px(ctx, ox + 30, 16, 4, 6, '#ffffff');
    });

    this._addStatic('bld_spike_trap', 64, 64, (ctx) => {
      this._px(ctx, 6, 6, 52, 52, '#293548');
      this._px(ctx, 10, 10, 44, 44, '#475569');
      for (const [sx, sy] of [[14, 14], [38, 14], [14, 38], [38, 38], [26, 26]]) {
        this._px(ctx, sx, sy, 12, 12, '#94a3b8');
        this._px(ctx, sx + 2, sy + 2, 8, 8, '#f1f5f9');
        this._px(ctx, sx + 4, sy + 4, 4, 4, '#ef4444');
      }
    });

    // Animated 4-Frame Bubbling Slime Tar Trap
    this._addAnimatedSheet('bld_slime_trap', 'bld_slime_trap_anim', 64, 64, 4, 5, (ctx, ox, f) => {
      this._px(ctx, ox + 6, 10, 52, 44, '#2d4710');
      this._px(ctx, ox + 10, 14, 44, 36, '#65a30d');
      this._px(ctx, ox + 14, 18, 20, 14, '#84cc16');
      this._px(ctx, ox + 34, 28, 16, 14, '#84cc16');
      const b1 = [0, 2, 4, 2][f];
      const b2 = [3, 1, 0, 2][f];
      this._px(ctx, ox + 18, 20 - b1, 8, 6 + b1, '#bef264');
      this._px(ctx, ox + 20, 21 - b1, 3, 2, '#ffffff');
      this._px(ctx, ox + 38, 32 - b2, 7, 5 + b2, '#bef264');
      this._px(ctx, ox + 40, 33 - b2, 2, 2, '#ffffff');
    });

    this._addStatic('bld_farm_plot', 64, 64, (ctx) => {
      this._px(ctx, 4, 4, 56, 56, '#523620');
      for (let y = 12; y < 54; y += 12) {
        this._px(ctx, 8, y, 48, 6, '#382314');
        for (const lx of [14, 30, 46]) {
          this._px(ctx, lx, y - 3, 8, 8, '#4ca649');
          this._px(ctx, lx + 2, y - 2, 4, 4, '#86efac');
        }
      }
    });

    // Helper for Ultra-HD 128x160 Shaded Masonry Tower Base (4x pixel density!)
    const towerBase128 = (ctx, ox, stoneColor, trimColor, topFn) => {
      const dark = this._shade(stoneColor, -42);
      const hi = this._shade(stoneColor, 32);
      const trimDark = this._shade(trimColor, -34);
      const trimHi = this._shade(trimColor, 34);

      this._px(ctx, ox + 14, 134, 100, 18, 'rgba(10,8,22,0.46)');
      // Stepped foundation footing
      this._px(ctx, ox + 16, 118, 96, 24, '#121524');
      this._px(ctx, ox + 22, 122, 84, 16, dark);
      this._px(ctx, ox + 24, 122, 40, 6, stoneColor);
      // Main tower masonry shaft
      this._px(ctx, ox + 22, 56, 84, 70, '#121524');
      this._px(ctx, ox + 28, 60, 72, 62, dark);
      this._px(ctx, ox + 28, 60, 52, 62, stoneColor);
      this._px(ctx, ox + 30, 62, 22, 56, hi);
      // Brick courses & arrow slit
      for (let by = 72; by < 118; by += 14) {
        this._px(ctx, ox + 28, by, 72, 2, '#1a1d2e');
      }
      this._px(ctx, ox + 58, 78, 12, 26, '#0d101c');
      this._px(ctx, ox + 60, 80, 8, 22, '#1f2937');
      // Upper parapet deck
      this._px(ctx, ox + 16, 46, 96, 18, '#121524');
      this._px(ctx, ox + 20, 50, 88, 12, trimDark);
      this._px(ctx, ox + 20, 50, 74, 8, trimColor);
      this._px(ctx, ox + 24, 50, 44, 4, trimHi);
      topFn(ctx, ox);
    };

    // 1. Ultra-HD 128x160 Archer Tower (4-frame waving banner + crenelations)
    this._addAnimatedSheet('bld_archer_tower', 'bld_archer_tower_anim', 128, 160, 4, 6, (ctx, ox, f) => {
      towerBase128(ctx, ox, '#8c5f3a', '#b8824d', (c, x) => {
        for (const cx of [20, 54, 88]) {
          this._px(c, x + cx, 30, 20, 20, '#121524');
          this._px(c, x + cx + 3, 33, 14, 16, '#b8824d');
          this._px(c, x + cx + 3, 33, 10, 5, '#deb078');
        }
        // Crossbow rack & fluttering crimson-gold war banner
        this._px(c, x + 60, 6, 6, 44, '#e2e8f0');
        this._px(c, x + 59, 4, 8, 6, '#fde047');
        const wave = [0, 3, 5, 2][f];
        this._px(c, x + 66, 10, 30, 16, '#991b1b');
        this._px(c, x + 66, 10, 22, 12, '#dc2626');
        this._px(c, x + 84, 10 + wave, 16, 14, '#ef4444');
        this._px(c, x + 70, 14, 12, 6, '#fde047');
      });
    });

    // 2. Ultra-HD 128x160 Cannon Tower (4-frame iron mortar, stacked shells, sparking fuse & smoke)
    this._addAnimatedSheet('bld_cannon_tower', 'bld_cannon_tower_anim', 128, 160, 4, 7, (ctx, ox, f) => {
      towerBase128(ctx, ox, '#636c7d', '#444b5c', (c, x) => {
        this._px(c, x + 32, 18, 64, 34, '#121524');
        this._px(c, x + 38, 22, 52, 26, '#2e3440');
        this._px(c, x + 44, 10, 40, 32, '#1b1f29');
        this._px(c, x + 50, 12, 28, 10, '#4c566a');
        this._px(c, x + 52, 16, 24, 10, f % 2 === 0 ? '#f97316' : '#ef4444');
        this._px(c, x + 58, 18, 12, 5, '#fef08a');
        // Stacked iron cannonballs
        this._px(c, x + 24, 42, 12, 10, '#1f2937');
        this._px(c, x + 26, 43, 4, 4, '#94a3b8');
        // Fuse sparks & drifting smoke
        this._px(c, x + 90, 22 + (f % 2) * 3, 8, 8, '#fde047');
        this._px(c, x + 52 + f * 5, 2, 14, 8, 'rgba(203,213,225,0.52)');
      });
    });

    // 3. Ultra-HD 128x160 Magic Tower (4-frame gothic spire + levitating arcane orb & runes)
    this._addAnimatedSheet('bld_magic_tower', 'bld_magic_tower_anim', 128, 160, 4, 6, (ctx, ox, f) => {
      const bob = [0, -5, -9, -5][f];
      towerBase128(ctx, ox, '#54467a', '#7c6aad', (c, x) => {
        this._px(c, x + 28, 30, 12, 20, '#3b2e5e');
        this._px(c, x + 88, 30, 12, 20, '#3b2e5e');
        this._px(c, x + 58, 80, 12, 22, '#a855f7'); // glowing arcane window
        // Floating orb + spinning rune sparkles
        this._px(c, x + 42, 12 + bob, 44, 38, '#581c87');
        this._px(c, x + 46, 16 + bob, 36, 30, '#9333ea');
        this._px(c, x + 52, 20 + bob, 24, 20, '#d8b4fe');
        this._px(c, x + 58, 24 + bob, 10, 10, '#ffffff');
        const sx = [26, 94, 86, 34][f];
        this._px(c, x + sx, 22 + (f % 2) * 8, 8, 8, '#fde047');
      });
    });

    // 4. Ultra-HD 128x160 Ice Tower (4-frame glacial turret + icicles + spinning frost prism)
    this._addAnimatedSheet('bld_ice_tower', 'bld_ice_tower_anim', 128, 160, 4, 6, (ctx, ox, f) => {
      const bob = [0, -4, -7, -4][f];
      towerBase128(ctx, ox, '#46749c', '#8cd3f5', (c, x) => {
        // Hanging icicles along eaves
        for (const ix of [24, 42, 76, 96]) {
          this._px(c, x + ix, 62, 6, 12 + (ix % 6), '#bae6fd');
        }
        // Spinning crystalline frost prism
        this._px(c, x + 48, 6 + bob, 32, 42, '#0369a1');
        this._px(c, x + 36, 20 + bob, 56, 18, '#38bdf8');
        this._px(c, x + 54, 12 + bob, 20, 30, '#bae6fd');
        this._px(c, x + 60, 16 + bob, 8, 18, '#ffffff');
        this._px(c, x + 30 + f * 16, 14, 6, 6, '#e0f2fe');
      });
    });

    // 5. Ultra-HD 128x160 Fire Tower (4-frame obsidian-brass forge brazier + roaring inferno)
    this._addAnimatedSheet('bld_fire_tower', 'bld_fire_tower_anim', 128, 160, 4, 8, (ctx, ox, f) => {
      const fh = [32, 42, 36, 46][f];
      towerBase128(ctx, ox, '#573539', '#8f4739', (c, x) => {
        this._px(c, x + 30, 38, 68, 16, '#2b181a');
        this._px(c, x + 36, 40, 56, 10, '#f59e0b');
        this._px(c, x + 36, 46 - fh, 56, fh, '#dc2626');
        this._px(c, x + 44, 46 - fh + 6, 40, fh - 6, '#f97316');
        this._px(c, x + 52, 46 - Math.round(fh * 0.62), 24, Math.round(fh * 0.56), '#fde047');
        this._px(c, x + 58, 36, 12, 8, '#ffffff');
        this._px(c, x + 40 + f * 12, 4, 6, 6, '#fde047');
      });
    });

    // 6. Ultra-HD 128x160 Tesla Tower (4-frame bronze copper coil + crackling pixel lightning arcs)
    this._addAnimatedSheet('bld_tesla_tower', 'bld_tesla_tower_anim', 128, 160, 4, 10, (ctx, ox, f) => {
      towerBase128(ctx, ox, '#425066', '#94a3b8', (c, x) => {
        // Copper conductor rings
        this._px(c, x + 56, 18, 16, 36, '#cbd5e1');
        this._px(c, x + 36, 36, 56, 6, '#d97706');
        this._px(c, x + 40, 26, 48, 6, '#f59e0b');
        // High-voltage plasma sphere
        this._px(c, x + 44, 4, 40, 22, '#0284c7');
        this._px(c, x + 48, 6, 32, 18, '#38bdf8');
        this._px(c, x + 54, 10, 20, 10, f % 2 === 0 ? '#fef08a' : '#ffffff');
        // Forked crackling sparks
        const side = f % 2 === 0 ? 18 : 96;
        this._px(c, x + side, 10 + f * 5, 14, 4, '#38bdf8');
        this._px(c, x + side + 4, 14 + f * 5, 10, 4, '#fef08a');
      });
    });

    // 7. Ultra-HD 128x160 Venom Spire (4-frame mossy alchemy cauldron + bubbling neon acid)
    this._addAnimatedSheet('bld_venom_tower', 'bld_venom_tower_anim', 128, 160, 4, 7, (ctx, ox, f) => {
      towerBase128(ctx, ox, '#3a4f38', '#65a30d', (c, x) => {
        // Acidic moss streaks down tower shaft
        this._px(c, x + 36, 64, 8, 22, '#65a30d');
        this._px(c, x + 80, 68, 8, 18, '#4d7c0f');
        // Iron alchemy cauldron filled with glowing green venom
        this._px(c, x + 28, 22, 72, 30, '#141923');
        this._px(c, x + 34, 26, 60, 22, '#334155');
        this._px(c, x + 38, 20, 52, 12, '#65a30d');
        this._px(c, x + 44, 18, 40, 8, '#a3e635');
        // Rising toxic bubbles
        const b1 = [0, 6, 12, 5][f];
        const b2 = [10, 4, 0, 8][f];
        this._px(c, x + 44, 14 - b1, 10, 10, '#84cc16');
        this._px(c, x + 46, 16 - b1, 4, 4, '#ecfccb');
        this._px(c, x + 70, 16 - b2, 8, 8, '#bef264');
        this._px(c, x + 72, 18 - b2, 3, 3, '#ffffff');
      });
    });

    // 8. Ultra-HD 128x160 Heavy Ballista (4-frame fortified oak-iron siege crossbow turret)
    this._addAnimatedSheet('bld_ballista_tower', 'bld_ballista_tower_anim', 128, 160, 4, 5, (ctx, ox, f) => {
      const pull = [0, 3, 5, 2][f];
      towerBase128(ctx, ox, '#6b5340', '#94a3b8', (c, x) => {
        // Heavy oak swivel chassis
        this._px(c, x + 48, 20, 32, 30, '#451a03');
        this._px(c, x + 52, 22, 24, 26, '#78350f');
        // Wide steel crossbow prod arms
        this._px(c, x + 14, 22 + pull, 100, 10, '#1e293b');
        this._px(c, x + 18, 24 + pull, 92, 6, '#94a3b8');
        this._px(c, x + 14, 20 + pull, 10, 14, '#f59e0b');
        this._px(c, x + 104, 20 + pull, 10, 14, '#f59e0b');
        // Bowstring + oversized steel piercing bolt
        this._px(c, x + 22, 34 + pull, 84, 3, '#fde68a');
        this._px(c, x + 60, 4 + pull, 8, 42, '#cbd5e1');
        this._px(c, x + 56, 2 + pull, 16, 12, '#f8fafc');
        this._px(c, x + 60, 4 + pull, 8, 6, '#38bdf8');
      });
    });

    // 9. Ultra-HD 128x160 Warhorn Beacon (4-frame royal marble pillar + golden aura horn)
    this._addAnimatedSheet('bld_aura_tower', 'bld_aura_tower_anim', 128, 160, 4, 6, (ctx, ox, f) => {
      const bob = [0, -4, -7, -4][f];
      towerBase128(ctx, ox, '#64748b', '#f59e0b', (c, x) => {
        // Gold vertical relief inlays on marble shaft
        this._px(c, x + 40, 66, 6, 48, '#f59e0b');
        this._px(c, x + 82, 66, 6, 48, '#f59e0b');
        // Levitating golden Warhorn Crest & pulsing aura rings
        this._px(c, x + 36, 14 + bob, 56, 32, '#92400e');
        this._px(c, x + 40, 18 + bob, 48, 24, '#f59e0b');
        this._px(c, x + 46, 22 + bob, 36, 14, '#fde047');
        this._px(c, x + 56, 25 + bob, 16, 8, '#ffffff');
        // Expanding golden sound-wave pixels
        const wave = [2, 6, 10, 6][f];
        this._px(c, x + 24 - wave, 24 + bob, 6, 14, '#fde047');
        this._px(c, x + 98 + wave, 24 + bob, 6, 14, '#fde047');
      });
    });

    // 10. Ultra-HD 128x160 Solar Prism (4-frame gilded sandstone obelisk + blazing Sun Crystal)
    this._addAnimatedSheet('bld_solar_tower', 'bld_solar_tower_anim', 128, 160, 4, 8, (ctx, ox, f) => {
      const bob = [0, -4, -8, -4][f];
      towerBase128(ctx, ox, '#9a6f3b', '#fde047', (c, x) => {
        // Gilded solar focusing petals
        this._px(c, x + 22, 24, 14, 28, '#b45309');
        this._px(c, x + 24, 26, 8, 22, '#f59e0b');
        this._px(c, x + 92, 24, 14, 28, '#b45309');
        this._px(c, x + 96, 26, 8, 22, '#f59e0b');
        // Blazing Solar Prism Crystal
        this._px(c, x + 44, 6 + bob, 40, 40, '#ea580c');
        this._px(c, x + 48, 10 + bob, 32, 32, '#f59e0b');
        this._px(c, x + 52, 14 + bob, 24, 24, '#fde047');
        this._px(c, x + 58, 20 + bob, 12, 12, f % 2 === 0 ? '#ffffff' : '#fef9c3');
        // Solar flare glints
        this._px(c, x + 60, 0 + bob, 8, 6, '#fef08a');
        this._px(c, x + 34 + (f % 2) * 52, 12 + bob, 8, 8, '#fde047');
      });
    });
  }

  // === 4B. 5 MONUMENTAL 128x128 4-FRAME ANIMATED BIOME TITAN LANDMARKS ===
  _generateTitanLandmarks() {
    // 1. Green Forest — Fallen Titan's Blade (giant moss-covered greatsword with pulsing runes!)
    this._addAnimatedSheet('landmark_titan_sword', 'landmark_titan_sword_anim', 128, 128, 4, 5, (ctx, ox, f) => {
      const rune = f % 2 === 0 ? '#4ade80' : '#fef08a';
      this._px(ctx, ox + 12, 102, 104, 18, 'rgba(10,12,24,0.45)');
      // Cracked mossy stone dais
      this._px(ctx, ox + 18, 86, 92, 28, '#1e2638');
      this._px(ctx, ox + 24, 90, 80, 20, '#475569');
      this._px(ctx, ox + 28, 90, 40, 8, '#7889a6');
      // Lush moss drapes
      this._px(ctx, ox + 22, 84, 30, 10, '#226633');
      this._px(ctx, ox + 74, 86, 28, 8, '#2d8242');
      // Colossal buried greatsword blade & golden hilt
      this._px(ctx, ox + 50, 32, 28, 62, '#141826');
      this._px(ctx, ox + 54, 34, 20, 58, '#64748b');
      this._px(ctx, ox + 56, 34, 8, 56, '#cbd5e1');
      // Glowing Titan runes along fuller
      for (const ry of [44, 56, 68, 80]) {
        this._px(ctx, ox + 62, ry, 4, 6, rune);
      }
      // Ornate crossguard & pommel
      this._px(ctx, ox + 30, 26, 68, 12, '#78350f');
      this._px(ctx, ox + 34, 28, 60, 8, '#f59e0b');
      this._px(ctx, ox + 58, 28, 12, 8, rune);
      this._px(ctx, ox + 58, 10, 12, 18, '#5c3b21');
      this._px(ctx, ox + 54, 4, 20, 10, '#fde047');
      // Floating forest fireflies
      this._px(ctx, ox + 24 + f * 18, 48 - f * 4, 4, 4, '#fde047');
    });

    // 2. Snow Mountain — Glacial Crown Monolith (shattered icy Titan crown & spinning frost shard)
    this._addAnimatedSheet('landmark_frozen_crown', 'landmark_frozen_crown_anim', 128, 128, 4, 5, (ctx, ox, f) => {
      const bob = [0, -4, -6, -4][f];
      this._px(ctx, ox + 12, 102, 104, 18, 'rgba(10,16,34,0.45)');
      this._px(ctx, ox + 20, 80, 88, 34, '#1e3a5f');
      this._px(ctx, ox + 26, 84, 76, 26, '#38bdf8');
      this._px(ctx, ox + 30, 84, 38, 10, '#bae6fd');
      // Giant fractured crown prongs
      for (const [cx, ch] of [[24, 44], [46, 56], [70, 56], [92, 44]]) {
        this._px(ctx, ox + cx, 84 - ch, 14, ch, '#0369a1');
        this._px(ctx, ox + cx + 3, 84 - ch + 3, 8, ch - 6, '#7dd3fc');
        this._px(ctx, ox + cx + 4, 84 - ch + 3, 4, 14, '#ffffff');
      }
      // Floating frost heart crystal
      this._px(ctx, ox + 52, 24 + bob, 24, 34, '#0284c7');
      this._px(ctx, ox + 56, 20 + bob, 16, 40, '#e0f2fe');
      this._px(ctx, ox + 60, 26 + bob, 8, 22, '#ffffff');
    });

    // 3. Desert — Colossus Sand Skull (buried ancient titan skull with blazing ruby eye!)
    this._addAnimatedSheet('landmark_sun_skull', 'landmark_sun_skull_anim', 128, 128, 4, 5, (ctx, ox, f) => {
      const glow = f % 2 === 0 ? '#ef4444' : '#fde047';
      this._px(ctx, ox + 10, 100, 108, 18, 'rgba(42,20,8,0.42)');
      // Sun-bleached giant Titan cranium
      this._px(ctx, ox + 20, 24, 88, 76, '#451a03');
      this._px(ctx, ox + 26, 28, 76, 68, '#d6c29f');
      this._px(ctx, ox + 30, 30, 50, 34, '#f5ead6');
      // Giant curved desert horns
      this._px(ctx, ox + 6, 16, 22, 34, '#78350f');
      this._px(ctx, ox + 10, 20, 14, 26, '#b45309');
      this._px(ctx, ox + 100, 16, 22, 34, '#78350f');
      this._px(ctx, ox + 104, 20, 14, 26, '#b45309');
      // Deep sockets + blazing ruby solar eye
      this._px(ctx, ox + 36, 52, 20, 18, '#1c1917');
      this._px(ctx, ox + 72, 52, 20, 18, '#1c1917');
      this._px(ctx, ox + 41, 56, 10, 10, glow);
      this._px(ctx, ox + 77, 56, 10, 10, glow);
      // Jaw & golden treasure piles
      for (const tx of [38, 52, 66, 80]) this._px(ctx, ox + tx, 82, 8, 16, '#e7dcc8');
      this._px(ctx, ox + 14, 96, 26, 12, '#f59e0b');
      this._px(ctx, ox + 88, 96, 26, 12, '#fde047');
    });

    // 4. Dark Swamp — Sunken Blight Totem (vine-wrapped monolith with pulsing violet-lime lanterns)
    this._addAnimatedSheet('landmark_blight_idol', 'landmark_blight_idol_anim', 128, 128, 4, 6, (ctx, ox, f) => {
      const orb = f % 2 === 0 ? '#a3e635' : '#e879f9';
      this._px(ctx, ox + 14, 102, 100, 18, 'rgba(8,14,10,0.48)');
      this._px(ctx, ox + 38, 14, 52, 98, '#1a1f24');
      this._px(ctx, ox + 44, 18, 40, 90, '#36453b');
      this._px(ctx, ox + 48, 22, 16, 82, '#526658');
      // Carved ancient mask & hanging swamp lanterns
      this._px(ctx, ox + 50, 34, 10, 10, orb);
      this._px(ctx, ox + 68, 34, 10, 10, orb);
      this._px(ctx, ox + 52, 54, 24, 10, '#141816');
      this._px(ctx, ox + 18, 42, 22, 8, '#3b2d26');
      this._px(ctx, ox + 88, 42, 22, 8, '#3b2d26');
      this._px(ctx, ox + 18, 50 + (f % 2) * 2, 14, 18, orb);
      this._px(ctx, ox + 96, 50 + ((f + 1) % 2) * 2, 14, 18, orb);
      // Creeping vines
      this._px(ctx, ox + 36, 74, 56, 8, '#3f6212');
      this._px(ctx, ox + 42, 86, 44, 8, '#4d7c0f');
    });

    // 5. Ancient Dungeon — Astral Dragon Gate (colossal obsidian archway & swirling crimson-violet portal)
    this._addAnimatedSheet('landmark_dragon_gate', 'landmark_dragon_gate_anim', 128, 128, 4, 7, (ctx, ox, f) => {
      this._px(ctx, ox + 10, 104, 108, 16, 'rgba(8,4,16,0.52)');
      // Obsidian pillars & carved horned arch
      this._px(ctx, ox + 16, 18, 96, 94, '#140c21');
      this._px(ctx, ox + 22, 24, 20, 86, '#31224a');
      this._px(ctx, ox + 86, 24, 20, 86, '#31224a');
      this._px(ctx, ox + 20, 14, 88, 20, '#46326b');
      // Swirling portal core
      this._px(ctx, ox + 42, 34, 44, 74, '#3b0764');
      this._px(ctx, ox + 48, 40, 32, 62, f % 2 === 0 ? '#9333ea' : '#be123c');
      this._px(ctx, ox + 54, 48, 20, 44, f % 2 === 0 ? '#f43f5e' : '#c084fc');
      this._px(ctx, ox + 60, 58 + (f % 2) * 6, 8, 20, '#fde047');
      // Crown spikes
      this._px(ctx, ox + 24, 4, 10, 14, '#f59e0b');
      this._px(ctx, ox + 59, 2, 10, 16, '#fde047');
      this._px(ctx, ox + 94, 4, 10, 14, '#f59e0b');
    });
  }

  // === 5. HD 64x64 / 112x112 / 128x128 ANIMATED 4-FRAME MONSTERS & BOSSES ===
  _generateMonstersAndBosses() {
    const monsterVisuals = {
      slime: { body: '#4ade80', hi: '#86efac', eye: '#14532d', shape: 'slime', size: 64 },
      ice_slime: { body: '#38bdf8', hi: '#bae6fd', eye: '#0c4a6e', shape: 'slime', size: 64 },
      poison_slime: { body: '#a3e635', hi: '#d9f99d', eye: '#365314', shape: 'slime', size: 64 },
      goblin: { body: '#5a9e43', hi: '#78bd5e', eye: '#ef4444', shape: 'humanoid', size: 64 },
      desert_raider: { body: '#c27c3e', hi: '#e3a25f', eye: '#facc15', shape: 'humanoid', size: 64 },
      swamp_zombie: { body: '#5c7557', hi: '#7e9978', eye: '#bef264', shape: 'humanoid', size: 64 },
      skeleton: { body: '#e5e7eb', hi: '#ffffff', eye: '#ef4444', shape: 'humanoid', size: 64 },
      dark_knight: { body: '#312e81', hi: '#6366f1', eye: '#f43f5e', shape: 'humanoid', size: 72 },
      wolf: { body: '#6b7280', hi: '#9ca3af', eye: '#facc15', shape: 'beast', size: 64 },
      frost_wolf: { body: '#93c5fd', hi: '#dbeafe', eye: '#2563eb', shape: 'beast', size: 64 },
      scorpion: { body: '#b45309', hi: '#f59e0b', eye: '#111827', shape: 'beast', size: 64 },
      sand_worm: { body: '#d97706', hi: '#fbbf24', eye: '#7c2d12', shape: 'golem', size: 72 },
      snow_golem: { body: '#cbd5e1', hi: '#f8fafc', eye: '#0284c7', shape: 'golem', size: 72 },
      shadow_creature: { body: '#3b0764', hi: '#7e22ce', eye: '#e879f9', shape: 'golem', size: 68 },
      ancient_guardian: { body: '#4c1d95', hi: '#a78bfa', eye: '#fde047', shape: 'golem', size: 76 },
      siege_golem: { body: '#7f1d1d', hi: '#ef4444', eye: '#fef08a', shape: 'siege', size: 88 },
      // 5 TOWERING ULTRA-HD 160x160 ANIMATED BIOME BOSSES
      forest_guardian: { body: '#15803d', hi: '#4ade80', eye: '#fef08a', shape: 'boss', size: 160 },
      frost_king: { body: '#0284c7', hi: '#7dd3fc', eye: '#ffffff', shape: 'boss', size: 160 },
      desert_colossus: { body: '#b45309', hi: '#fcd34d', eye: '#ef4444', shape: 'boss', size: 160 },
      swamp_abomination: { body: '#3f6212', hi: '#a3e635', eye: '#e879f9', shape: 'boss', size: 160 },
      ancient_dragon: { body: '#991b1b', hi: '#f97316', eye: '#fde047', shape: 'dragon', size: 160 }
    };

    for (const [id, v] of Object.entries(monsterVisuals)) {
      const s = v.size;
      const dark = this._shade(v.body, -34);
      this._addAnimatedSheet(`mon_${id}`, `mon_${id}_anim`, s, s, 4, v.shape === 'dragon' ? 7 : 6, (ctx, ox, f) => {
        const bob = [0, -3, -1, 2][f];
        const step = [0, 4, 0, -4][f];
        this._px(ctx, ox + s * 0.2, s - 10, s * 0.6, 7, 'rgba(0,0,0,0.38)');

        if (v.shape === 'slime') {
          const squashX = [0, -3, 0, 3][f];
          const squashY = [0, 4, 0, -3][f];
          this._px(ctx, ox + 10 - squashX, 22 - squashY, 44 + squashX * 2, 32 + squashY, '#14141c');
          this._px(ctx, ox + 14 - squashX, 26 - squashY, 36 + squashX * 2, 24 + squashY, dark);
          this._px(ctx, ox + 16 - squashX, 26 - squashY, 32 + squashX * 2, 20 + squashY, v.body);
          this._px(ctx, ox + 18, 28 - squashY, 16, 7, v.hi);
          this._px(ctx, ox + 22, 36 - squashY, 6, 6, v.eye);
          this._px(ctx, ox + 36, 36 - squashY, 6, 6, v.eye);
          this._px(ctx, ox + 23, 37 - squashY, 2, 2, '#ffffff');
          this._px(ctx, ox + 37, 37 - squashY, 2, 2, '#ffffff');
        } else if (v.shape === 'humanoid') {
          const cx = ox + Math.floor(s / 2);
          // Legs stepping
          this._px(ctx, cx - 10, s - 16 + Math.max(0, step), 8, 12, '#23232c');
          this._px(ctx, cx + 2, s - 16 + Math.max(0, -step), 8, 12, '#23232c');
          // Body + armor
          this._px(ctx, cx - 16, 28 + bob, 32, 22, '#14141c');
          this._px(ctx, cx - 12, 30 + bob, 24, 18, v.hi);
          this._px(ctx, cx - 10, 30 + bob, 14, 8, this._shade(v.hi, 20));
          // Head
          this._px(ctx, cx - 14, 10 + bob, 28, 20, '#14141c');
          this._px(ctx, cx - 12, 12 + bob, 24, 16, v.body);
          this._px(ctx, cx - 8, 18 + bob, 4, 4, v.eye);
          this._px(ctx, cx + 4, 18 + bob, 4, 4, v.eye);
          // Weapon swinging
          this._px(ctx, cx + 16, 20 + bob - step, 6, 22, '#cbd5e1');
          this._px(ctx, cx + 14, 34 + bob - step, 10, 4, '#f59e0b');
        } else if (v.shape === 'beast') {
          this._px(ctx, ox + 10, 26 + bob, 42, 20, '#14141c');
          this._px(ctx, ox + 14, 28 + bob, 34, 16, v.body);
          this._px(ctx, ox + 36, 18 + bob, 18, 14, v.hi);
          this._px(ctx, ox + 44, 22 + bob, 4, 4, v.eye);
          // Bounding legs & tail
          this._px(ctx, ox + 16 + step, 44, 6, 12, '#262626');
          this._px(ctx, ox + 38 - step, 44, 6, 12, '#262626');
          this._px(ctx, ox + 6, 22 + bob - step, 8, 6, v.hi);
        } else if (v.shape === 'golem' || v.shape === 'siege') {
          this._px(ctx, ox + 10, 12 + bob, s - 20, s - 24, '#14141c');
          this._px(ctx, ox + 14, 16 + bob, s - 28, s - 32, dark);
          this._px(ctx, ox + 18, 18 + bob, s - 36, s - 38, v.body);
          this._px(ctx, ox + 22, 20 + bob, s - 44, 12, v.hi);
          this._px(ctx, ox + 22, 30 + bob, 8, 8, v.eye);
          this._px(ctx, ox + s - 30, 30 + bob, 8, 8, v.eye);
          // Glowing furnace core for Blood Moon Siege Demolisher
          if (v.shape === 'siege') {
            const coreCol = f % 2 === 0 ? '#fde047' : '#f97316';
            this._px(ctx, ox + s / 2 - 9, 44 + bob, 18, 14, '#450a0a');
            this._px(ctx, ox + s / 2 - 6, 47 + bob, 12, 8, coreCol);
            // Massive siege fists slamming
            this._px(ctx, ox + 2, 34 + bob + step, 12, 22, '#991b1b');
            this._px(ctx, ox + s - 14, 34 + bob - step, 12, 22, '#991b1b');
          }
        } else if (v.shape === 'boss') {
          // Ultra-HD 160x160 Hue-Shifted Boss Titan!
          this._px(ctx, ox + 22, 28 + bob, s - 44, s - 46, '#10121e');
          this._px(ctx, ox + 28, 34 + bob, s - 56, s - 58, dark);
          this._px(ctx, ox + 34, 38 + bob, s - 68, s - 66, v.body);
          this._px(ctx, ox + 42, 42 + bob, s - 84, 24, v.hi);
          // Shoulder armor plates & crown/antlers
          this._px(ctx, ox + 16, 48 + bob, 22, 28, dark);
          this._px(ctx, ox + s - 38, 48 + bob, 22, 28, dark);
          this._px(ctx, ox + 40, 12 + bob, 16, 22, '#f59e0b');
          this._px(ctx, ox + 72, 6 + bob, 16, 28, '#fde047');
          this._px(ctx, ox + 104, 12 + bob, 16, 22, '#f59e0b');
          // Glowing eyes & pulsing Titan heart core
          this._px(ctx, ox + 50, 66 + bob, 16, 12, v.eye);
          this._px(ctx, ox + 94, 66 + bob, 16, 12, v.eye);
          this._px(ctx, ox + 54, 68 + bob, 6, 6, '#ffffff');
          this._px(ctx, ox + 98, 68 + bob, 6, 6, '#ffffff');
          this._px(ctx, ox + 66, 92 + bob, 28, 22, '#10121e');
          this._px(ctx, ox + 70, 96 + bob, 20, 14, f % 2 === 0 ? '#fde047' : v.hi);
          // Massive slamming fists
          this._px(ctx, ox + 6, 72 + bob + step * 2, 22, 34, v.body);
          this._px(ctx, ox + s - 28, 72 + bob - step * 2, 22, 34, v.body);
        } else if (v.shape === 'dragon') {
          // Colossal 160x160 Ancient Dragon with 4-frame flapping wings & fiery maw!
          const wingY = [32, 16, 26, 42][f];
          const wingH = [66, 80, 70, 56][f];
          this._px(ctx, ox + 4, wingY, 46, wingH, '#6b1218');
          this._px(ctx, ox + 10, wingY + 8, 34, wingH - 16, '#b91c1c');
          this._px(ctx, ox + 14, wingY + 12, 18, 12, '#ef4444');
          this._px(ctx, ox + 110, wingY, 46, wingH, '#6b1218');
          this._px(ctx, ox + 116, wingY + 8, 34, wingH - 16, '#b91c1c');
          this._px(ctx, ox + 128, wingY + 12, 18, 12, '#ef4444');

          this._px(ctx, ox + 40, 24 + bob, 80, 108, '#1a0a12');
          this._px(ctx, ox + 46, 30 + bob, 68, 96, v.body);
          this._px(ctx, ox + 54, 70 + bob, 52, 46, v.hi);
          this._px(ctx, ox + 60, 78 + bob, 40, 10, '#fde047');
          this._px(ctx, ox + 60, 96 + bob, 40, 10, '#fde047');
          // Twin golden horns + fiery crest
          this._px(ctx, ox + 48, 8 + bob, 14, 24, '#f59e0b');
          this._px(ctx, ox + 98, 8 + bob, 14, 24, '#f59e0b');
          this._px(ctx, ox + 74, 12 + bob, 12, 18, '#fde047');
          // Blazing dragon eyes
          this._px(ctx, ox + 56, 46 + bob, 14, 12, v.eye);
          this._px(ctx, ox + 90, 46 + bob, 14, 12, v.eye);
          this._px(ctx, ox + 60, 49 + bob, 6, 6, '#ffffff');
          this._px(ctx, ox + 94, 49 + bob, 6, 6, '#ffffff');
        }
      });
    }
  }

  // === 6. HD PROJECTILES & LOOT BAG ===
  _generateProjectilesAndFX() {
    this._addStatic('proj_arrow', 28, 12, (ctx) => {
      this._px(ctx, 2, 4, 18, 4, '#d9a066');
      this._px(ctx, 18, 2, 10, 8, '#f1f5f9');
      this._px(ctx, 0, 2, 5, 8, '#4ade80');
    });
    this._addStatic('proj_cannonball', 24, 24, (ctx) => {
      this._px(ctx, 4, 4, 16, 16, '#111827');
      this._px(ctx, 6, 6, 12, 12, '#374151');
      this._px(ctx, 8, 8, 5, 5, '#cbd5e1');
    });
    this._addStatic('proj_arcane', 24, 24, (ctx) => {
      this._px(ctx, 2, 2, 20, 20, '#9333ea');
      this._px(ctx, 6, 6, 12, 12, '#d8b4fe');
      this._px(ctx, 9, 9, 6, 6, '#ffffff');
    });
    this._addStatic('proj_frost', 24, 24, (ctx) => {
      this._px(ctx, 4, 2, 16, 20, '#0284c7');
      this._px(ctx, 7, 5, 10, 14, '#7dd3fc');
      this._px(ctx, 10, 8, 4, 8, '#ffffff');
    });
    this._addStatic('proj_fireball', 28, 28, (ctx) => {
      this._px(ctx, 2, 2, 24, 24, '#dc2626');
      this._px(ctx, 6, 6, 16, 16, '#f97316');
      this._px(ctx, 10, 10, 8, 8, '#fef08a');
    });
    this._addStatic('proj_venom', 24, 24, (ctx) => {
      this._px(ctx, 3, 3, 18, 18, '#365314');
      this._px(ctx, 6, 6, 12, 12, '#84cc16');
      this._px(ctx, 8, 8, 6, 6, '#ecfccb');
    });
    this._addStatic('proj_bolt', 38, 14, (ctx) => {
      this._px(ctx, 2, 5, 24, 4, '#78350f');
      this._px(ctx, 22, 2, 14, 10, '#cbd5e1');
      this._px(ctx, 26, 4, 10, 6, '#ffffff');
      this._px(ctx, 0, 2, 6, 10, '#f59e0b');
    });
    this._addStatic('loot_bag', 40, 40, (ctx) => {
      this._px(ctx, 8, 12, 24, 24, '#451a03');
      this._px(ctx, 10, 14, 20, 20, '#b45309');
      this._px(ctx, 12, 8, 16, 8, '#f59e0b');
      this._px(ctx, 16, 20, 8, 8, '#fde047');
      this._px(ctx, 18, 22, 4, 4, '#ffffff');
    });
  }

  // === 7. HD 32x32 ITEM ICONS (Data URLs for HTML Inventory/Crafting/HUD/Codex) ===
  _generateItemIcons() {
    const iconSpecs = {
      wood: ['#8a5832', '#5c3b21', 'log'],
      stone: ['#8c94a1', '#5a606b', 'rock'],
      iron_ore: ['#7a828f', '#d99866', 'ore'],
      gold_ore: ['#7a828f', '#ffd13b', 'ore'],
      crystal: ['#3b82f6', '#93c5fd', 'crystal'],
      fiber: ['#4ade80', '#15803d', 'fiber'],
      coal: ['#27272a', '#52525b', 'rock'],
      rare_material: ['#a855f7', '#fde047', 'crystal'],
      slime_gel: ['#4ade80', '#bbf7d0', 'orb'],
      berries: ['#ef4444', '#4ade80', 'orb'],
      cooked_meat: ['#b45309', '#f59e0b', 'meat'],
      raw_meat: ['#dc2626', '#fca5a5', 'meat'],
      water_flask: ['#38bdf8', '#e0f2fe', 'potion'],
      healing_potion: ['#ef4444', '#fecaca', 'potion'],
      wooden_sword: ['#a66d3f', '#5c3b21', 'sword'],
      stone_sword: ['#94a3b8', '#475569', 'sword'],
      iron_sword: ['#e2e8f0', '#64748b', 'sword'],
      dragon_blade: ['#f97316', '#fde047', 'sword'],
      bow: ['#92400e', '#fde68a', 'bow'],
      pickaxe: ['#94a3b8', '#78350f', 'pick'],
      axe: ['#cbd5e1', '#78350f', 'axe'],
      leather_armor: ['#a16207', '#713f12', 'armor'],
      iron_armor: ['#94a3b8', '#cbd5e1', 'armor'],
      base_core: ['#38bdf8', '#fde047', 'crystal'],
      wooden_wall: ['#8a5832', '#5c3b21', 'block'],
      stone_wall: ['#7d8591', '#4b515c', 'block'],
      gate: ['#9e6b3b', '#f0c446', 'block'],
      floor: ['#9e7246', '#6e4c2b', 'block'],
      roof: ['#9e4633', '#5c261c', 'block'],
      storage_chest: ['#945b2b', '#f6c844', 'block'],
      workbench: ['#a86f3e', '#cbd5e1', 'block'],
      campfire: ['#f97316', '#fde047', 'orb'],
      torch: ['#f97316', '#fde047', 'crystal'],
      spike_trap: ['#94a3b8', '#ef4444', 'block'],
      slime_trap: ['#65a30d', '#bef264', 'orb'],
      farm_plot: ['#543822', '#4ade80', 'block'],
      archer_tower: ['#b07b48', '#fde68a', 'tower'],
      cannon_tower: ['#484f5c', '#f97316', 'tower'],
      magic_tower: ['#7c3aed', '#e9d5ff', 'tower'],
      ice_tower: ['#0284c7', '#bae6fd', 'tower'],
      fire_tower: ['#dc2626', '#fde047', 'tower'],
      tesla_tower: ['#38bdf8', '#facc15', 'tower'],
      venom_tower: ['#65a30d', '#bef264', 'tower'],
      ballista_tower: ['#94a3b8', '#f59e0b', 'tower'],
      aura_tower: ['#f59e0b', '#fef08a', 'tower'],
      solar_tower: ['#ea580c', '#ffffff', 'tower'],
      boss_summon_orb: ['#9333ea', '#f43f5e', 'orb']
    };

    for (const [id, [c1, c2, shape]] of Object.entries(iconSpecs)) {
      // HD 64x64 shaded 64-bit UI Item Icons with crisp highlights & depth!
      const { canvas, ctx } = this._createCanvas(64, 64);
      const hi = this._shade(c1, 42);
      const dk = this._shade(c1, -38);
      // Soft radial backdrop glow inside icon
      const bg = ctx.createRadialGradient(32, 32, 4, 32, 32, 28);
      bg.addColorStop(0, `${c1}30`);
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 64, 64);

      if (shape === 'log') {
        this._px(ctx, 6, 18, 52, 28, '#14141c');
        this._px(ctx, 8, 20, 48, 24, c2);
        this._px(ctx, 10, 22, 44, 18, c1);
        this._px(ctx, 12, 24, 32, 6, hi);
        this._px(ctx, 44, 24, 8, 16, '#e2b587');
      } else if (shape === 'rock' || shape === 'ore') {
        this._px(ctx, 10, 14, 44, 36, '#14141c');
        this._px(ctx, 14, 18, 36, 28, dk);
        this._px(ctx, 16, 20, 32, 22, c1);
        this._px(ctx, 18, 22, 16, 8, hi);
        this._px(ctx, 20, 26, 10, 10, c2);
        this._px(ctx, 34, 32, 8, 8, c2);
        this._px(ctx, 22, 27, 4, 4, '#ffffff');
      } else if (shape === 'crystal') {
        this._px(ctx, 22, 4, 20, 56, '#14141c');
        this._px(ctx, 24, 6, 16, 52, dk);
        this._px(ctx, 16, 18, 32, 32, c1);
        this._px(ctx, 26, 10, 10, 40, c2);
        this._px(ctx, 28, 14, 5, 18, '#ffffff');
      } else if (shape === 'fiber') {
        this._px(ctx, 12, 38, 40, 12, c2);
        this._px(ctx, 18, 14, 8, 34, c1);
        this._px(ctx, 30, 8, 8, 40, hi);
        this._px(ctx, 40, 16, 8, 32, c1);
      } else if (shape === 'orb') {
        this._px(ctx, 12, 12, 40, 40, '#14141c');
        this._px(ctx, 16, 16, 32, 32, dk);
        this._px(ctx, 18, 18, 28, 26, c1);
        this._px(ctx, 22, 20, 12, 10, c2);
        this._px(ctx, 24, 21, 5, 5, '#ffffff');
      } else if (shape === 'meat') {
        this._px(ctx, 8, 18, 42, 30, '#14141c');
        this._px(ctx, 10, 20, 38, 26, c1);
        this._px(ctx, 16, 26, 22, 14, c2);
        this._px(ctx, 42, 26, 14, 12, '#f8fafc');
      } else if (shape === 'potion') {
        this._px(ctx, 24, 6, 16, 10, '#d6a374');
        this._px(ctx, 14, 16, 36, 40, '#0f172a');
        this._px(ctx, 18, 22, 28, 30, dk);
        this._px(ctx, 20, 24, 24, 24, c1);
        this._px(ctx, 22, 26, 8, 8, c2);
        this._px(ctx, 23, 27, 4, 4, '#ffffff');
      } else if (shape === 'sword') {
        this._px(ctx, 10, 44, 12, 12, c2);
        this._px(ctx, 16, 36, 16, 8, '#f59e0b');
        this._px(ctx, 24, 10, 14, 30, dk);
        this._px(ctx, 26, 10, 10, 28, c1);
        this._px(ctx, 32, 8, 14, 14, hi);
        this._px(ctx, 36, 10, 6, 6, '#ffffff');
      } else if (shape === 'bow') {
        this._px(ctx, 18, 8, 10, 48, c1);
        this._px(ctx, 28, 8, 14, 8, hi);
        this._px(ctx, 28, 48, 14, 8, hi);
        this._px(ctx, 40, 14, 5, 36, c2);
      } else if (shape === 'pick') {
        this._px(ctx, 26, 20, 8, 36, c2);
        this._px(ctx, 10, 12, 44, 12, c1);
        this._px(ctx, 14, 12, 36, 4, hi);
      } else if (shape === 'axe') {
        this._px(ctx, 26, 14, 8, 42, c2);
        this._px(ctx, 32, 12, 20, 22, c1);
        this._px(ctx, 36, 12, 14, 8, hi);
      } else if (shape === 'armor') {
        this._px(ctx, 12, 10, 40, 44, '#14141c');
        this._px(ctx, 16, 14, 32, 36, dk);
        this._px(ctx, 18, 16, 28, 30, c1);
        this._px(ctx, 22, 18, 18, 10, c2);
        this._px(ctx, 24, 20, 8, 4, '#ffffff');
      } else if (shape === 'tower') {
        this._px(ctx, 16, 20, 32, 38, '#14141c');
        this._px(ctx, 18, 22, 28, 34, c1);
        this._px(ctx, 14, 16, 36, 10, c2);
        this._px(ctx, 24, 6, 16, 12, hi);
        this._px(ctx, 28, 8, 8, 6, '#ffffff');
      } else {
        this._px(ctx, 10, 10, 44, 44, '#14141c');
        this._px(ctx, 14, 14, 36, 36, dk);
        this._px(ctx, 16, 16, 32, 32, c1);
        this._px(ctx, 20, 20, 24, 10, c2);
      }
      this.itemIconDataUrls[id] = canvas.toDataURL();
    }
  }
}
