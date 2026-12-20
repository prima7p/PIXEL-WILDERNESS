import { SKIN_HEX } from '../config/clientConfig.js';

/**
 * Generates crisp 16-bit procedural pixel-art tiles, spritesheets (all 8 player animations),
 * resources, base structures, 6 defensive towers, 16 biome monsters, 5 large bosses,
 * projectiles, and item icons (for HTML UI overlays).
 *
 * All textures use crisp pixel rectangles (no blurry gradients) so the entire game
 * shares a cohesive 16-bit retro aesthetic and can later swap in external PNG sheets via manifest.json.
 */
export class AssetGenerator {
  constructor(scene) {
    this.scene = scene;
    this.itemIconDataUrls = {};
  }

  generateAll() {
    this._generateTiles();
    this._generatePlayerSheets();
    this._generateResources();
    this._generateBuildingsAndTowers();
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

  // === 1. BIOME TILES (32x32) ===
  _generateTiles() {
    const specs = [
      { id: 0, base: '#469143', accents: ['#3a7d39', '#57a851', '#67ba5f'], pattern: 'grass' },
      { id: 1, base: '#346b35', accents: ['#28562b', '#417c40', '#5a4a36'], pattern: 'forest' },
      { id: 2, base: '#276da8', accents: ['#1f5b8f', '#3d8bc9', '#6ab7e8'], pattern: 'water' },
      { id: 3, base: '#dcb86a', accents: ['#cba355', '#ebd08a', '#b98f46'], pattern: 'sand' },
      { id: 4, base: '#2ea0b0', accents: ['#258796', '#55c6d4', '#8fe3eb'], pattern: 'water' },
      { id: 5, base: '#dcecf7', accents: ['#c3d9eb', '#eff7fc', '#b0cce0'], pattern: 'snow' },
      { id: 6, base: '#8bc8eb', accents: ['#6eb2db', '#b8e3fa', '#e5f7ff'], pattern: 'ice' },
      { id: 7, base: '#44523a', accents: ['#35402d', '#556348', '#2f3827'], pattern: 'swamp' },
      { id: 8, base: '#517a26', accents: ['#70ad28', '#3c5e1a', '#a1e344'], pattern: 'poison' },
      { id: 9, base: '#433a4f', accents: ['#372f42', '#524861', '#2c2536'], pattern: 'brick' },
      { id: 10, base: '#262030', accents: ['#191421', '#3b334a', '#524766'], pattern: 'wall' },
      { id: 11, base: '#4a3d52', accents: ['#9991a3', '#d9d3e0', '#8f2e2e'], pattern: 'trap' },
      { id: 12, base: '#9e9789', accents: ['#878072', '#b5ae9f', '#736c60'], pattern: 'cobble' }
    ];

    for (const s of specs) {
      const { canvas, ctx } = this._createCanvas(32, 32);
      this._px(ctx, 0, 0, 32, 32, s.base);

      if (s.pattern === 'grass' || s.pattern === 'forest') {
        for (let i = 0; i < 14; i++) {
          const x = (i * 11 + s.id * 5) % 28;
          const y = (i * 7 + s.id * 3) % 28;
          this._px(ctx, x, y, 2, 4, s.accents[i % s.accents.length]);
        }
      } else if (s.pattern === 'water') {
        for (let y = 4; y < 30; y += 8) {
          this._px(ctx, (y * 3) % 18, y, 10, 2, s.accents[2]);
          this._px(ctx, ((y * 5) + 10) % 20, y + 3, 8, 2, s.accents[1]);
        }
      } else if (s.pattern === 'sand' || s.pattern === 'snow') {
        for (let i = 0; i < 12; i++) {
          this._px(ctx, (i * 13) % 28, (i * 9) % 28, 4, 2, s.accents[i % s.accents.length]);
        }
      } else if (s.pattern === 'ice') {
        this._px(ctx, 4, 4, 10, 2, s.accents[2]);
        this._px(ctx, 6, 6, 8, 2, s.accents[1]);
        this._px(ctx, 18, 20, 10, 2, s.accents[2]);
      } else if (s.pattern === 'poison') {
        this._px(ctx, 6, 8, 6, 6, s.accents[0]);
        this._px(ctx, 8, 10, 2, 2, s.accents[2]);
        this._px(ctx, 18, 18, 8, 6, s.accents[0]);
        this._px(ctx, 20, 20, 2, 2, s.accents[2]);
      } else if (s.pattern === 'brick' || s.pattern === 'cobble') {
        this._px(ctx, 0, 15, 32, 2, s.accents[0]);
        this._px(ctx, 0, 30, 32, 2, s.accents[0]);
        this._px(ctx, 15, 0, 2, 16, s.accents[0]);
        this._px(ctx, 7, 16, 2, 16, s.accents[0]);
        this._px(ctx, 23, 16, 2, 16, s.accents[0]);
        this._px(ctx, 2, 2, 10, 4, s.accents[1]);
        this._px(ctx, 18, 18, 8, 4, s.accents[1]);
      } else if (s.pattern === 'wall') {
        this._px(ctx, 0, 0, 32, 8, s.accents[2]);
        this._px(ctx, 0, 8, 32, 2, s.accents[0]);
        this._px(ctx, 2, 12, 12, 8, s.accents[1]);
        this._px(ctx, 18, 12, 12, 8, s.accents[1]);
        this._px(ctx, 0, 22, 32, 10, s.accents[0]);
      } else if (s.pattern === 'trap') {
        this._px(ctx, 4, 4, 24, 24, '#362c3d');
        for (const [sx, sy] of [[8, 8], [20, 8], [8, 20], [20, 20], [14, 14]]) {
          this._px(ctx, sx, sy, 4, 4, s.accents[0]);
          this._px(ctx, sx + 1, sy + 1, 2, 2, s.accents[1]);
        }
      } else {
        for (let i = 0; i < 10; i++) {
          this._px(ctx, (i * 11) % 26, (i * 13) % 26, 5, 3, s.accents[i % s.accents.length]);
        }
      }

      this.scene.textures.addCanvas(`tile_${s.id}`, canvas);
    }
  }

  // === 2. PLAYER SPRITESHEETS WITH ALL 8 ANIMATIONS ===
  // Frame layout (23 frames horizontally, each 32x32):
  // 0-1: idle, 2-5: walk, 6-9: run, 10-12: attack, 13-15: gather, 16-17: build, 18-19: hurt, 20-22: death
  _generatePlayerSheets() {
    const classes = ['ranger', 'knight', 'mage', 'builder'];
    const skins = Object.keys(SKIN_HEX);

    for (const cls of classes) {
      for (const skin of skins) {
        const key = `player_${cls}_${skin}`;
        const frameCount = 23;
        const { canvas, ctx } = this._createCanvas(32 * frameCount, 32);
        const tunic = SKIN_HEX[skin] || '#48c774';

        for (let f = 0; f < frameCount; f++) {
          const ox = f * 32;
          this._drawPlayerFrame(ctx, ox, cls, tunic, f);
        }

        const tex = this.scene.textures.addCanvas(key, canvas);
        for (let f = 0; f < frameCount; f++) {
          tex.add(f, 0, f * 32, 0, 32, 32);
        }

        const anims = this.scene.anims;
        const defs = [
          { name: 'idle', start: 0, end: 1, rate: 3, repeat: -1 },
          { name: 'walk', start: 2, end: 5, rate: 8, repeat: -1 },
          { name: 'run', start: 6, end: 9, rate: 13, repeat: -1 },
          { name: 'attack', start: 10, end: 12, rate: 12, repeat: 0 },
          { name: 'gather', start: 13, end: 15, rate: 10, repeat: 0 },
          { name: 'build', start: 16, end: 17, rate: 8, repeat: 0 },
          { name: 'hurt', start: 18, end: 19, rate: 10, repeat: 0 },
          { name: 'death', start: 20, end: 22, rate: 6, repeat: 0 }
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

  _drawPlayerFrame(ctx, ox, cls, tunic, frame) {
    // Shadow
    this._px(ctx, ox + 9, 27, 14, 3, 'rgba(0,0,0,0.35)');

    // Death frames (20-22)
    if (frame >= 20) {
      const drop = (frame - 19) * 3;
      this._px(ctx, ox + 6, 17 + drop, 20, 8, '#1a1a24');
      this._px(ctx, ox + 8, 18 + drop, 16, 6, tunic);
      this._px(ctx, ox + 7, 18 + drop, 6, 6, '#f2c9a0');
      return;
    }

    const isHurt = frame === 18 || frame === 19;
    const bob =
      frame === 1 ? 1 :
      (frame === 3 || frame === 5 || frame === 7 || frame === 9) ? -1 : 0;
    const legShift =
      (frame === 2 || frame === 6) ? 2 :
      (frame === 4 || frame === 8) ? -2 : 0;
    const lean = (frame >= 6 && frame <= 9) ? 1 : 0;

    // Legs / Boots
    this._px(ctx, ox + 11, 22 + Math.max(0, legShift), 4, 6, '#3a2d28');
    this._px(ctx, ox + 17, 22 + Math.max(0, -legShift), 4, 6, '#3a2d28');

    // Torso outline + tunic
    this._px(ctx, ox + 9 + lean, 12 + bob, 14, 12, '#14141c');
    this._px(ctx, ox + 10 + lean, 13 + bob, 12, 10, isHurt ? '#ff6b6b' : tunic);
    // Belt
    this._px(ctx, ox + 10 + lean, 19 + bob, 12, 2, '#5c3c24');
    this._px(ctx, ox + 15 + lean, 19 + bob, 2, 2, '#f0c446');

    // Head outline + face
    this._px(ctx, ox + 10 + lean, 4 + bob, 12, 10, '#14141c');
    this._px(ctx, ox + 11 + lean, 5 + bob, 10, 8, isHurt ? '#ffd6d6' : '#f2c9a0');
    // Eyes
    this._px(ctx, ox + 13 + lean, 8 + bob, 2, 2, '#1a1a24');
    this._px(ctx, ox + 17 + lean, 8 + bob, 2, 2, '#1a1a24');

    // Distinct class headgear
    if (cls === 'ranger') {
      this._px(ctx, ox + 9 + lean, 3 + bob, 14, 4, '#245232');
      this._px(ctx, ox + 18 + lean, 1 + bob, 3, 3, '#e65540'); // feather
    } else if (cls === 'knight') {
      this._px(ctx, ox + 9 + lean, 3 + bob, 14, 5, '#8c99ad');
      this._px(ctx, ox + 14 + lean, 1 + bob, 4, 3, '#d94848'); // crest
    } else if (cls === 'mage') {
      this._px(ctx, ox + 8 + lean, 4 + bob, 16, 3, '#4c3282');
      this._px(ctx, ox + 12 + lean, 1 + bob, 8, 4, '#6a44b5'); // wizard hat
    } else {
      // Builder helmet
      this._px(ctx, ox + 9 + lean, 3 + bob, 14, 4, '#e0a928');
      this._px(ctx, ox + 13 + lean, 4 + bob, 6, 2, '#fff0b3');
    }

    // Action arms & tool/weapon swings
    if (frame >= 10 && frame <= 12) {
      // Attack sword slash
      const swing = frame - 10;
      this._px(ctx, ox + 22, 11 - swing * 2, 8, 3, '#dce6f2');
      this._px(ctx, ox + 20, 12 - swing * 2, 3, 4, '#8c5a32');
      if (swing === 1) {
        this._px(ctx, ox + 26, 6, 4, 14, 'rgba(255,255,220,0.75)');
      }
    } else if (frame >= 13 && frame <= 15) {
      // Gather pickaxe/axe swing
      const sw = frame - 13;
      this._px(ctx, ox + 21, 9 + sw * 3, 3, 10, '#784c2a');
      this._px(ctx, ox + 20, 8 + sw * 3, 8, 3, '#9ba8b8');
    } else if (frame === 16 || frame === 17) {
      // Build hammer tap
      const tap = frame === 17 ? 4 : 0;
      this._px(ctx, ox + 22, 10 + tap, 3, 9, '#784c2a');
      this._px(ctx, ox + 20, 9 + tap, 7, 4, '#c7ced6');
    }
  }

  // === 3. RESOURCE NODES ===
  _generateResources() {
    const draw = (key, w, h, fn) => {
      const { canvas, ctx } = this._createCanvas(w, h);
      fn(ctx);
      this.scene.textures.addCanvas(key, canvas);
    };

    draw('res_tree', 36, 44, (ctx) => {
      this._px(ctx, 10, 36, 16, 5, 'rgba(0,0,0,0.3)');
      this._px(ctx, 14, 22, 8, 18, '#5c3b21');
      this._px(ctx, 16, 24, 3, 14, '#734a2b');
      this._px(ctx, 4, 6, 28, 20, '#1f4d24');
      this._px(ctx, 6, 4, 24, 18, '#2d7033');
      this._px(ctx, 10, 6, 16, 10, '#449946');
      this._px(ctx, 12, 8, 6, 4, '#66bd64');
    });

    draw('res_pine_tree', 36, 44, (ctx) => {
      this._px(ctx, 11, 37, 14, 4, 'rgba(0,0,0,0.3)');
      this._px(ctx, 15, 28, 6, 12, '#4d321c');
      this._px(ctx, 6, 20, 24, 10, '#1e4a3d');
      this._px(ctx, 9, 12, 18, 10, '#2a6352');
      this._px(ctx, 13, 4, 10, 10, '#3a7d68');
      this._px(ctx, 13, 4, 10, 4, '#e6f5ff');
      this._px(ctx, 9, 12, 18, 3, '#d7ecf7');
    });

    draw('res_dead_tree', 36, 44, (ctx) => {
      this._px(ctx, 10, 36, 16, 5, 'rgba(0,0,0,0.3)');
      this._px(ctx, 14, 14, 8, 26, '#3c3130');
      this._px(ctx, 6, 10, 10, 4, '#4a3d3c');
      this._px(ctx, 20, 14, 10, 4, '#4a3d3c');
      this._px(ctx, 10, 6, 4, 8, '#4a3d3c');
      this._px(ctx, 16, 18, 3, 18, '#544644');
    });

    const rockDraw = (key, main, hi, fleck) => {
      draw(key, 32, 32, (ctx) => {
        this._px(ctx, 5, 24, 22, 5, 'rgba(0,0,0,0.3)');
        this._px(ctx, 4, 10, 24, 16, '#2b2b33');
        this._px(ctx, 6, 8, 20, 16, main);
        this._px(ctx, 8, 10, 10, 6, hi);
        if (fleck) {
          this._px(ctx, 10, 14, 4, 4, fleck);
          this._px(ctx, 18, 12, 4, 4, fleck);
          this._px(ctx, 15, 19, 5, 3, fleck);
        }
      });
    };

    rockDraw('res_rock', '#7a808a', '#9ea6b2', null);
    rockDraw('res_desert_rock', '#b38954', '#d4aa72', null);
    rockDraw('res_iron_vein', '#6b727d', '#8c94a1', '#c78c5d');
    rockDraw('res_gold_vein', '#737780', '#969ba6', '#ffd13b');
    rockDraw('res_coal_vein', '#5b6069', '#777c87', '#1d1e24');

    draw('res_crystal_node', 32, 36, (ctx) => {
      this._px(ctx, 6, 29, 20, 4, 'rgba(0,0,0,0.3)');
      this._px(ctx, 12, 4, 8, 26, '#4389e8');
      this._px(ctx, 14, 6, 4, 22, '#7dd3fc');
      this._px(ctx, 6, 14, 7, 16, '#6366f1');
      this._px(ctx, 19, 12, 7, 18, '#818cf8');
      this._px(ctx, 14, 6, 2, 10, '#ffffff');
    });

    draw('res_fiber_bush', 32, 32, (ctx) => {
      this._px(ctx, 5, 23, 22, 4, 'rgba(0,0,0,0.25)');
      this._px(ctx, 6, 12, 20, 13, '#2d6b34');
      this._px(ctx, 9, 8, 14, 14, '#469948');
      this._px(ctx, 12, 10, 6, 4, '#6ec468');
    });

    draw('res_berry_bush', 32, 32, (ctx) => {
      this._px(ctx, 5, 23, 22, 4, 'rgba(0,0,0,0.25)');
      this._px(ctx, 6, 12, 20, 13, '#286330');
      this._px(ctx, 9, 8, 14, 14, '#3e8c43');
      this._px(ctx, 10, 13, 3, 3, '#e83845');
      this._px(ctx, 18, 11, 3, 3, '#e83845');
      this._px(ctx, 15, 18, 3, 3, '#e83845');
      this._px(ctx, 21, 17, 3, 3, '#ff6370');
    });

    draw('res_cactus', 32, 36, (ctx) => {
      this._px(ctx, 9, 30, 14, 4, 'rgba(0,0,0,0.25)');
      this._px(ctx, 13, 6, 6, 25, '#2f823a');
      this._px(ctx, 6, 13, 7, 4, '#2f823a');
      this._px(ctx, 6, 9, 4, 8, '#3ea34b');
      this._px(ctx, 19, 16, 7, 4, '#2f823a');
      this._px(ctx, 22, 11, 4, 9, '#3ea34b');
      this._px(ctx, 14, 8, 2, 20, '#4ec25d');
    });

    draw('res_wild_animal', 32, 32, (ctx) => {
      this._px(ctx, 6, 25, 20, 4, 'rgba(0,0,0,0.25)');
      this._px(ctx, 8, 14, 15, 9, '#a66d3f');
      this._px(ctx, 20, 9, 7, 7, '#b87d4b');
      this._px(ctx, 22, 5, 2, 4, '#5e3c20');
      this._px(ctx, 25, 5, 2, 4, '#5e3c20');
      this._px(ctx, 9, 22, 3, 5, '#6e4526');
      this._px(ctx, 19, 22, 3, 5, '#6e4526');
      this._px(ctx, 24, 11, 2, 2, '#1a1a1a');
    });

    draw('res_dungeon_chest', 32, 32, (ctx) => {
      this._px(ctx, 4, 24, 24, 4, 'rgba(0,0,0,0.35)');
      this._px(ctx, 5, 10, 22, 16, '#382214');
      this._px(ctx, 7, 12, 18, 12, '#8c5327');
      this._px(ctx, 7, 16, 18, 2, '#f5c542');
      this._px(ctx, 14, 14, 4, 6, '#ffd95e');
      this._px(ctx, 7, 12, 18, 3, '#b56e35');
    });
  }

  // === 4. BUILDINGS & 6 DEFENSIVE TOWERS ===
  _generateBuildingsAndTowers() {
    const draw = (key, w, h, fn) => {
      const { canvas, ctx } = this._createCanvas(w, h);
      fn(ctx);
      this.scene.textures.addCanvas(key, canvas);
    };

    draw('bld_wooden_wall', 32, 32, (ctx) => {
      this._px(ctx, 1, 2, 30, 28, '#3b2414');
      this._px(ctx, 3, 4, 26, 24, '#8a5832');
      for (let x = 6; x < 28; x += 6) this._px(ctx, x, 4, 2, 24, '#5e3a1f');
      this._px(ctx, 3, 10, 26, 3, '#a66d3f');
      this._px(ctx, 3, 21, 26, 3, '#6b4222');
    });

    draw('bld_stone_wall', 32, 32, (ctx) => {
      this._px(ctx, 1, 2, 30, 28, '#2d3138');
      this._px(ctx, 3, 4, 26, 24, '#7d8591');
      this._px(ctx, 3, 12, 26, 2, '#4b515c');
      this._px(ctx, 3, 20, 26, 2, '#4b515c');
      this._px(ctx, 15, 4, 2, 8, '#4b515c');
      this._px(ctx, 9, 14, 2, 6, '#4b515c');
      this._px(ctx, 21, 14, 2, 6, '#4b515c');
      this._px(ctx, 4, 5, 10, 4, '#a2abb8');
    });

    draw('bld_gate', 32, 32, (ctx) => {
      this._px(ctx, 2, 2, 6, 28, '#54351c');
      this._px(ctx, 24, 2, 6, 28, '#54351c');
      this._px(ctx, 8, 8, 16, 16, '#9e6b3b');
      this._px(ctx, 15, 8, 2, 16, '#422814');
      this._px(ctx, 11, 15, 3, 2, '#f0c446');
      this._px(ctx, 18, 15, 3, 2, '#f0c446');
    });

    draw('bld_floor', 32, 32, (ctx) => {
      this._px(ctx, 0, 0, 32, 32, '#9e7246');
      for (let y = 0; y < 32; y += 8) {
        this._px(ctx, 0, y, 32, 1, '#6e4c2b');
        this._px(ctx, (y * 2) % 24, y, 1, 8, '#6e4c2b');
      }
    });

    draw('bld_roof', 32, 32, (ctx) => {
      this._px(ctx, 0, 0, 32, 32, 'rgba(138, 63, 47, 0.72)');
      for (let y = 2; y < 32; y += 6) {
        this._px(ctx, 0, y, 32, 2, 'rgba(92, 38, 28, 0.75)');
      }
    });

    draw('bld_storage_chest', 32, 32, (ctx) => {
      this._px(ctx, 4, 8, 24, 20, '#362113');
      this._px(ctx, 6, 10, 20, 16, '#945b2b');
      this._px(ctx, 6, 16, 20, 2, '#4a5568');
      this._px(ctx, 14, 14, 4, 5, '#f6c844');
    });

    draw('bld_workbench', 32, 32, (ctx) => {
      this._px(ctx, 3, 8, 26, 18, '#4a2e18');
      this._px(ctx, 5, 10, 22, 12, '#a86f3e');
      this._px(ctx, 8, 12, 6, 4, '#b8c2cf'); // hammer head
      this._px(ctx, 17, 13, 7, 3, '#d9d9d9'); // saw
      this._px(ctx, 5, 22, 4, 6, '#5c3a1f');
      this._px(ctx, 23, 22, 4, 6, '#5c3a1f');
    });

    draw('bld_campfire', 32, 32, (ctx) => {
      this._px(ctx, 6, 18, 20, 9, '#4a311e');
      this._px(ctx, 8, 20, 16, 5, '#6b472b');
      this._px(ctx, 10, 10, 12, 12, '#e85d1a');
      this._px(ctx, 12, 7, 8, 13, '#ffa826');
      this._px(ctx, 14, 12, 4, 6, '#fff29c');
    });

    draw('bld_farm_plot', 32, 32, (ctx) => {
      this._px(ctx, 2, 2, 28, 28, '#543822');
      for (let y = 6; y < 26; y += 6) {
        this._px(ctx, 4, y, 24, 3, '#3b2515');
        this._px(ctx, 7, y - 1, 4, 4, '#4ca649');
        this._px(ctx, 15, y - 1, 4, 4, '#4ca649');
        this._px(ctx, 23, y - 1, 4, 4, '#4ca649');
      }
    });

    // 6 DEFENSIVE TOWERS (32x40 tall distinct pixel turrets!)
    const towerBase = (ctx, stoneColor, trimColor, topFn) => {
      this._px(ctx, 4, 33, 24, 5, 'rgba(0,0,0,0.35)');
      this._px(ctx, 5, 14, 22, 22, '#23262e');
      this._px(ctx, 7, 16, 18, 18, stoneColor);
      this._px(ctx, 5, 12, 22, 5, trimColor);
      topFn(ctx);
    };

    draw('bld_archer_tower', 32, 40, (ctx) => {
      towerBase(ctx, '#8c6038', '#b07b48', () => {
        this._px(ctx, 6, 6, 4, 6, '#b07b48');
        this._px(ctx, 14, 6, 4, 6, '#b07b48');
        this._px(ctx, 22, 6, 4, 6, '#b07b48');
        this._px(ctx, 11, 20, 10, 6, '#382213');
        this._px(ctx, 14, 3, 4, 10, '#f5d78e'); // bow/arrow emblem
      });
    });

    draw('bld_cannon_tower', 32, 40, (ctx) => {
      towerBase(ctx, '#6c7380', '#484f5c', () => {
        this._px(ctx, 9, 4, 14, 10, '#2a2e36');
        this._px(ctx, 12, 2, 8, 8, '#17191f');
        this._px(ctx, 13, 4, 6, 3, '#f05a28'); // barrel glow
      });
    });

    draw('bld_magic_tower', 32, 40, (ctx) => {
      towerBase(ctx, '#584c7a', '#7c6aad', () => {
        this._px(ctx, 12, 2, 8, 11, '#a855f7');
        this._px(ctx, 14, 4, 4, 7, '#e9d5ff');
        this._px(ctx, 10, 8, 12, 3, '#c084fc');
      });
    });

    draw('bld_ice_tower', 32, 40, (ctx) => {
      towerBase(ctx, '#5789ad', '#8cd3f5', () => {
        this._px(ctx, 12, 2, 8, 11, '#38bdf8');
        this._px(ctx, 9, 6, 14, 5, '#bae6fd');
        this._px(ctx, 14, 4, 4, 7, '#ffffff');
      });
    });

    draw('bld_fire_tower', 32, 40, (ctx) => {
      towerBase(ctx, '#5c3c3c', '#8f4739', () => {
        this._px(ctx, 9, 6, 14, 8, '#dc2626');
        this._px(ctx, 11, 3, 10, 9, '#f97316');
        this._px(ctx, 14, 5, 4, 5, '#fef08a');
      });
    });

    draw('bld_tesla_tower', 32, 40, (ctx) => {
      towerBase(ctx, '#475569', '#94a3b8', () => {
        this._px(ctx, 14, 5, 4, 10, '#cbd5e1');
        this._px(ctx, 9, 8, 14, 2, '#facc15');
        this._px(ctx, 11, 1, 10, 6, '#38bdf8');
        this._px(ctx, 13, 2, 6, 4, '#fef08a');
      });
    });
  }

  // === 5. MONSTERS (16) & BOSSES (5) ===
  _generateMonstersAndBosses() {
    const monsterVisuals = {
      slime: { body: '#4ade80', hi: '#86efac', eye: '#14532d', shape: 'slime', size: 32 },
      ice_slime: { body: '#38bdf8', hi: '#bae6fd', eye: '#0c4a6e', shape: 'slime', size: 32 },
      poison_slime: { body: '#a3e635', hi: '#d9f99d', eye: '#365314', shape: 'slime', size: 32 },
      goblin: { body: '#5a9e43', hi: '#78bd5e', eye: '#ef4444', shape: 'humanoid', size: 32 },
      desert_raider: { body: '#c27c3e', hi: '#e3a25f', eye: '#facc15', shape: 'humanoid', size: 32 },
      swamp_zombie: { body: '#5c7557', hi: '#7e9978', eye: '#bef264', shape: 'humanoid', size: 32 },
      skeleton: { body: '#e5e7eb', hi: '#ffffff', eye: '#ef4444', shape: 'humanoid', size: 32 },
      dark_knight: { body: '#312e81', hi: '#6366f1', eye: '#f43f5e', shape: 'humanoid', size: 36 },
      wolf: { body: '#6b7280', hi: '#9ca3af', eye: '#facc15', shape: 'beast', size: 32 },
      frost_wolf: { body: '#93c5fd', hi: '#dbeafe', eye: '#2563eb', shape: 'beast', size: 32 },
      scorpion: { body: '#b45309', hi: '#f59e0b', eye: '#111827', shape: 'beast', size: 32 },
      sand_worm: { body: '#d97706', hi: '#fbbf24', eye: '#7c2d12', shape: 'golem', size: 36 },
      snow_golem: { body: '#cbd5e1', hi: '#f8fafc', eye: '#0284c7', shape: 'golem', size: 36 },
      shadow_creature: { body: '#3b0764', hi: '#7e22ce', eye: '#e879f9', shape: 'golem', size: 34 },
      ancient_guardian: { body: '#4c1d95', hi: '#a78bfa', eye: '#fde047', shape: 'golem', size: 38 },
      // 5 BOSSES (larger, crowned, imposing!)
      forest_guardian: { body: '#15803d', hi: '#4ade80', eye: '#fef08a', shape: 'boss', size: 56 },
      frost_king: { body: '#0284c7', hi: '#7dd3fc', eye: '#ffffff', shape: 'boss', size: 56 },
      desert_colossus: { body: '#b45309', hi: '#fcd34d', eye: '#ef4444', shape: 'boss', size: 56 },
      swamp_abomination: { body: '#3f6212', hi: '#a3e635', eye: '#e879f9', shape: 'boss', size: 56 },
      ancient_dragon: { body: '#991b1b', hi: '#f97316', eye: '#fde047', shape: 'dragon', size: 64 }
    };

    for (const [id, v] of Object.entries(monsterVisuals)) {
      const s = v.size;
      const { canvas, ctx } = this._createCanvas(s, s);
      this._px(ctx, s * 0.2, s - 6, s * 0.6, 4, 'rgba(0,0,0,0.35)');

      if (v.shape === 'slime') {
        this._px(ctx, 5, 11, 22, 16, '#14141c');
        this._px(ctx, 7, 13, 18, 12, v.body);
        this._px(ctx, 9, 14, 8, 4, v.hi);
        this._px(ctx, 11, 18, 3, 3, v.eye);
        this._px(ctx, 18, 18, 3, 3, v.eye);
      } else if (v.shape === 'humanoid') {
        const cx = Math.floor(s / 2);
        this._px(ctx, cx - 7, 5, 14, 10, '#14141c');
        this._px(ctx, cx - 6, 6, 12, 8, v.body);
        this._px(ctx, cx - 4, 9, 2, 2, v.eye);
        this._px(ctx, cx + 2, 9, 2, 2, v.eye);
        this._px(ctx, cx - 8, 15, 16, 11, '#14141c');
        this._px(ctx, cx - 6, 16, 12, 9, v.hi);
        this._px(ctx, cx - 5, 25, 4, 5, '#2b2b33');
        this._px(ctx, cx + 1, 25, 4, 5, '#2b2b33');
      } else if (v.shape === 'beast') {
        this._px(ctx, 5, 13, 22, 10, '#14141c');
        this._px(ctx, 7, 14, 18, 8, v.body);
        this._px(ctx, 18, 9, 9, 7, v.hi);
        this._px(ctx, 22, 11, 2, 2, v.eye);
        this._px(ctx, 8, 22, 3, 5, '#262626');
        this._px(ctx, 20, 22, 3, 5, '#262626');
      } else if (v.shape === 'golem') {
        this._px(ctx, 5, 6, s - 10, s - 12, '#14141c');
        this._px(ctx, 7, 8, s - 14, s - 16, v.body);
        this._px(ctx, 10, 10, s - 20, 6, v.hi);
        this._px(ctx, 11, 14, 4, 4, v.eye);
        this._px(ctx, s - 15, 14, 4, 4, v.eye);
      } else if (v.shape === 'boss') {
        this._px(ctx, 8, 10, s - 16, s - 16, '#12121a');
        this._px(ctx, 10, 12, s - 20, s - 20, v.body);
        this._px(ctx, 14, 14, s - 28, 10, v.hi);
        // Crown / horns
        this._px(ctx, 14, 4, 6, 8, '#fbbf24');
        this._px(ctx, 25, 2, 6, 10, '#fbbf24');
        this._px(ctx, 36, 4, 6, 8, '#fbbf24');
        // Glowing boss eyes
        this._px(ctx, 18, 24, 6, 5, v.eye);
        this._px(ctx, 32, 24, 6, 5, v.eye);
      } else if (v.shape === 'dragon') {
        // Ancient Dragon with wings!
        this._px(ctx, 2, 14, 18, 26, '#7f1d1d'); // left wing
        this._px(ctx, 44, 14, 18, 26, '#7f1d1d'); // right wing
        this._px(ctx, 16, 10, 32, 42, '#1a0a0a');
        this._px(ctx, 18, 12, 28, 38, v.body);
        this._px(ctx, 22, 28, 20, 18, v.hi); // glowing belly scales
        this._px(ctx, 20, 4, 6, 10, '#fbbf24'); // horns
        this._px(ctx, 38, 4, 6, 10, '#fbbf24');
        this._px(ctx, 23, 18, 5, 5, v.eye);
        this._px(ctx, 36, 18, 5, 5, v.eye);
      }

      this.scene.textures.addCanvas(`mon_${id}`, canvas);
    }
  }

  // === 6. PROJECTILES & LOOT BAG ===
  _generateProjectilesAndFX() {
    const draw = (key, w, h, fn) => {
      const { canvas, ctx } = this._createCanvas(w, h);
      fn(ctx);
      this.scene.textures.addCanvas(key, canvas);
    };

    draw('proj_arrow', 14, 6, (ctx) => {
      this._px(ctx, 0, 2, 10, 2, '#d9a066');
      this._px(ctx, 9, 1, 5, 4, '#e5e7eb');
    });
    draw('proj_cannonball', 12, 12, (ctx) => {
      this._px(ctx, 2, 2, 8, 8, '#1f2937');
      this._px(ctx, 4, 4, 3, 3, '#9ca3af');
    });
    draw('proj_arcane', 12, 12, (ctx) => {
      this._px(ctx, 1, 1, 10, 10, '#a855f7');
      this._px(ctx, 3, 3, 6, 6, '#f3e8ff');
    });
    draw('proj_frost', 12, 12, (ctx) => {
      this._px(ctx, 2, 1, 8, 10, '#38bdf8');
      this._px(ctx, 4, 3, 4, 6, '#e0f2fe');
    });
    draw('proj_fireball', 14, 14, (ctx) => {
      this._px(ctx, 1, 1, 12, 12, '#ef4444');
      this._px(ctx, 3, 3, 8, 8, '#f97316');
      this._px(ctx, 5, 5, 4, 4, '#fef08a');
    });
    draw('loot_bag', 20, 20, (ctx) => {
      this._px(ctx, 4, 6, 12, 12, '#451a03');
      this._px(ctx, 5, 7, 10, 10, '#b45309');
      this._px(ctx, 6, 4, 8, 4, '#f59e0b');
      this._px(ctx, 8, 10, 4, 4, '#fde047');
    });
  }

  // === 7. ITEM ICONS (24x24 pixel-art Data URLs for HTML Inventory/Crafting/HUD) ===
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
      wooden_wall: ['#8a5832', '#5c3b21', 'block'],
      stone_wall: ['#7d8591', '#4b515c', 'block'],
      gate: ['#9e6b3b', '#f0c446', 'block'],
      floor: ['#9e7246', '#6e4c2b', 'block'],
      roof: ['#9e4633', '#5c261c', 'block'],
      storage_chest: ['#945b2b', '#f6c844', 'block'],
      workbench: ['#a86f3e', '#cbd5e1', 'block'],
      campfire: ['#f97316', '#fde047', 'orb'],
      farm_plot: ['#543822', '#4ade80', 'block'],
      archer_tower: ['#b07b48', '#fde68a', 'tower'],
      cannon_tower: ['#484f5c', '#f97316', 'tower'],
      magic_tower: ['#7c3aed', '#e9d5ff', 'tower'],
      ice_tower: ['#0284c7', '#bae6fd', 'tower'],
      fire_tower: ['#dc2626', '#fde047', 'tower'],
      tesla_tower: ['#38bdf8', '#facc15', 'tower'],
      boss_summon_orb: ['#9333ea', '#f43f5e', 'orb']
    };

    for (const [id, [c1, c2, shape]] of Object.entries(iconSpecs)) {
      const { canvas, ctx } = this._createCanvas(24, 24);
      if (shape === 'log') {
        this._px(ctx, 3, 7, 18, 10, c2);
        this._px(ctx, 4, 8, 16, 8, c1);
        this._px(ctx, 17, 9, 3, 6, '#d6a374');
      } else if (shape === 'rock' || shape === 'ore') {
        this._px(ctx, 4, 6, 16, 13, '#1e1e26');
        this._px(ctx, 6, 8, 12, 9, c1);
        this._px(ctx, 8, 10, 4, 4, c2);
        this._px(ctx, 13, 12, 3, 3, c2);
      } else if (shape === 'crystal') {
        this._px(ctx, 9, 2, 6, 20, c1);
        this._px(ctx, 6, 8, 12, 11, c1);
        this._px(ctx, 10, 5, 3, 12, c2);
      } else if (shape === 'fiber') {
        this._px(ctx, 5, 14, 14, 4, c2);
        this._px(ctx, 7, 6, 3, 12, c1);
        this._px(ctx, 11, 4, 3, 14, c1);
        this._px(ctx, 15, 7, 3, 11, c1);
      } else if (shape === 'orb') {
        this._px(ctx, 5, 5, 14, 14, '#14141c');
        this._px(ctx, 7, 7, 10, 10, c1);
        this._px(ctx, 9, 8, 4, 4, c2);
      } else if (shape === 'meat') {
        this._px(ctx, 4, 8, 14, 10, c1);
        this._px(ctx, 6, 10, 8, 6, c2);
        this._px(ctx, 16, 11, 5, 4, '#f8fafc');
      } else if (shape === 'potion') {
        this._px(ctx, 9, 3, 6, 4, '#d6a374');
        this._px(ctx, 6, 7, 12, 13, '#1e293b');
        this._px(ctx, 8, 9, 8, 9, c1);
        this._px(ctx, 9, 10, 3, 3, c2);
      } else if (shape === 'sword') {
        this._px(ctx, 4, 17, 4, 4, c2);
        this._px(ctx, 6, 14, 6, 3, '#f59e0b');
        this._px(ctx, 10, 4, 4, 11, c1);
        this._px(ctx, 13, 3, 5, 5, c1);
      } else if (shape === 'bow') {
        this._px(ctx, 7, 4, 4, 16, c1);
        this._px(ctx, 11, 4, 5, 3, c1);
        this._px(ctx, 11, 17, 5, 3, c1);
        this._px(ctx, 15, 6, 2, 12, c2);
      } else if (shape === 'pick') {
        this._px(ctx, 10, 8, 3, 13, c2);
        this._px(ctx, 4, 5, 16, 4, c1);
      } else if (shape === 'axe') {
        this._px(ctx, 10, 6, 3, 15, c2);
        this._px(ctx, 12, 5, 7, 8, c1);
      } else if (shape === 'armor') {
        this._px(ctx, 5, 5, 14, 15, '#1e1e26');
        this._px(ctx, 7, 7, 10, 11, c1);
        this._px(ctx, 9, 8, 6, 4, c2);
      } else if (shape === 'tower') {
        this._px(ctx, 6, 8, 12, 14, c1);
        this._px(ctx, 5, 6, 14, 4, c2);
        this._px(ctx, 9, 2, 6, 5, c2);
      } else {
        this._px(ctx, 4, 4, 16, 16, '#1e1e26');
        this._px(ctx, 6, 6, 12, 12, c1);
        this._px(ctx, 8, 8, 8, 4, c2);
      }
      this.itemIconDataUrls[id] = canvas.toDataURL();
    }
  }
}
