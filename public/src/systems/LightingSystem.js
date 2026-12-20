import { GAME_WIDTH, GAME_HEIGHT } from '../config/clientConfig.js';

/**
 * 2D Dynamic Night & Dungeon Lighting System.
 * Renders smooth atmospheric dusk/night darkness with warm flickering light
 * cutouts around Campfires, Torches, Players, Elemental Towers, Arcane Crystals,
 * Bosses, and ambient nighttime Fireflies.
 */
export class LightingSystem {
  constructor(scene) {
    this.scene = scene;
    this.scale = 0.5; // 640x360 offscreen canvas scaled to 1280x720 for blazing 60 FPS
    this.w = Math.floor(GAME_WIDTH * this.scale);
    this.h = Math.floor(GAME_HEIGHT * this.scale);

    this.canvas = document.createElement('canvas');
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.ctx = this.canvas.getContext('2d');

    if (scene.textures.exists('dynamic_lighting_tex')) {
      scene.textures.remove('dynamic_lighting_tex');
    }
    this.tex = scene.textures.addCanvas('dynamic_lighting_tex', this.canvas);

    this.overlay = scene.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'dynamic_lighting_tex')
      .setScrollFactor(0)
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT)
      .setDepth(895);

    // Subtle warm additive glow canvas for hearth/elemental bloom
    this.glowCanvas = document.createElement('canvas');
    this.glowCanvas.width = this.w;
    this.glowCanvas.height = this.h;
    this.glowCtx = this.glowCanvas.getContext('2d');
    if (scene.textures.exists('dynamic_glow_tex')) {
      scene.textures.remove('dynamic_glow_tex');
    }
    this.glowTex = scene.textures.addCanvas('dynamic_glow_tex', this.glowCanvas);
    this.glowOverlay = scene.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'dynamic_glow_tex')
      .setScrollFactor(0)
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(896);

    // Ambient night fireflies (world-drifting decorative sparkles)
    this.fireflies = [];
    for (let i = 0; i < 26; i++) {
      this.fireflies.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        phase: Math.random() * Math.PI * 2,
        speed: 8 + Math.random() * 14
      });
    }

    this.timeOfDay = 0.3;
    this.currentBiome = 'green_forest';
    this.elapsed = 0;
  }

  setTimeOfDay(tod) {
    this.timeOfDay = tod;
  }

  setBiome(biome) {
    this.currentBiome = biome || 'green_forest';
  }

  _computeAmbientDarkness() {
    const t = this.timeOfDay;
    let alpha = 0;
    let rgb = [8, 13, 34]; // midnight indigo

    if (t >= 0.73 || t < 0.19) {
      alpha = 0.72;
      rgb = [7, 12, 32];
    } else if (t >= 0.64 && t < 0.73) {
      // Golden dusk transitioning into twilight
      const k = (t - 0.64) / 0.09;
      alpha = k * 0.72;
      rgb = [
        Math.round(58 * (1 - k) + 7 * k),
        Math.round(24 * (1 - k) + 12 * k),
        Math.round(18 * (1 - k) + 32 * k)
      ];
    } else if (t >= 0.19 && t < 0.27) {
      // Dawn lightening
      const k = 1 - (t - 0.19) / 0.08;
      alpha = k * 0.72;
      rgb = [18, 22, 48];
    }

    // Ancient Dungeon & Dark Swamp stay moody even during daytime!
    if (this.currentBiome === 'ancient_dungeon') {
      alpha = Math.max(alpha, 0.62);
      rgb = [14, 10, 28];
    } else if (this.currentBiome === 'dark_swamp') {
      alpha = Math.max(alpha, 0.26);
    }

    return { alpha, rgb };
  }

  _worldToLightCanvas(wx, wy, cam) {
    // Accurate projection accounting for Phaser camera scroll & zoom
    const sx = (wx - cam.worldView.x) * cam.zoom;
    const sy = (wy - cam.worldView.y) * cam.zoom;
    return { x: sx * this.scale, y: sy * this.scale };
  }

  update(dtSec, scene) {
    this.elapsed += dtSec;
    const { alpha, rgb } = this._computeAmbientDarkness();

    const ctx = this.ctx;
    const gCtx = this.glowCtx;
    ctx.clearRect(0, 0, this.w, this.h);
    gCtx.clearRect(0, 0, this.w, this.h);

    if (alpha <= 0.015) {
      this.overlay.setVisible(false);
      this.glowOverlay.setVisible(false);
      return;
    }

    this.overlay.setVisible(true);
    this.glowOverlay.setVisible(true);

    // 1. Fill ambient darkness mask
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`;
    ctx.fillRect(0, 0, this.w, this.h);

    const cam = scene.cameras.main;
    const zoomScale = cam.zoom * this.scale;
    const flickerA = Math.sin(this.elapsed * 11) * 4 + Math.cos(this.elapsed * 17.5) * 3;
    const flickerB = Math.sin(this.elapsed * 9 + 1.4) * 3.5;

    const lights = [];

    // 2. Gather light emitters: Players (personal lantern)
    for (const p of scene.players.values()) {
      lights.push({
        x: p.container.x,
        y: p.container.y - 4,
        radius: 140 + flickerB * 0.6,
        color: 'rgba(255, 226, 150, 0.13)',
        strength: 0.92
      });
    }

    // 3. Buildings: Campfire, Torch, and Elemental Towers
    for (const b of scene.buildings.values()) {
      const t = b.data.type;
      if (t === 'campfire') {
        lights.push({
          x: b.data.x,
          y: b.data.y - 4,
          radius: 215 + flickerA * 1.4,
          color: 'rgba(255, 148, 52, 0.24)',
          strength: 1.0
        });
      } else if (t === 'torch') {
        lights.push({
          x: b.data.x,
          y: b.data.y - 8,
          radius: 175 + flickerA,
          color: 'rgba(255, 178, 66, 0.20)',
          strength: 0.98
        });
      } else if (t === 'fire_tower') {
        lights.push({ x: b.data.x, y: b.data.y - 12, radius: 145 + flickerB, color: 'rgba(249, 115, 22, 0.22)', strength: 0.9 });
      } else if (t === 'magic_tower') {
        lights.push({ x: b.data.x, y: b.data.y - 14, radius: 135, color: 'rgba(168, 85, 247, 0.22)', strength: 0.88 });
      } else if (t === 'ice_tower') {
        lights.push({ x: b.data.x, y: b.data.y - 14, radius: 125, color: 'rgba(56, 189, 248, 0.20)', strength: 0.85 });
      } else if (t === 'tesla_tower') {
        lights.push({ x: b.data.x, y: b.data.y - 14, radius: 140 + flickerA, color: 'rgba(96, 210, 255, 0.24)', strength: 0.92 });
      }
    }

    // 4. Arcane Crystals & Dungeon Chests shimmer in the dark
    for (const r of scene.resources.values()) {
      if (r.data.type === 'crystal_node') {
        lights.push({ x: r.data.x, y: r.data.y, radius: 85, color: 'rgba(96, 165, 250, 0.20)', strength: 0.72 });
      } else if (r.data.type === 'dungeon_chest') {
        lights.push({ x: r.data.x, y: r.data.y, radius: 75, color: 'rgba(250, 204, 21, 0.18)', strength: 0.65 });
      }
    }

    // 5. Bosses radiate an ominous glow
    for (const m of scene.monsters.values()) {
      if (m.isBoss) {
        lights.push({
          x: m.container.x,
          y: m.container.y,
          radius: 155 + flickerB,
          color: 'rgba(245, 158, 11, 0.20)',
          strength: 0.85
        });
      }
    }

    // Cut soft light pools out of darkness & draw warm colored halos
    ctx.globalCompositeOperation = 'destination-out';
    for (const l of lights) {
      const pos = this._worldToLightCanvas(l.x, l.y, cam);
      const rad = l.radius * zoomScale;
      if (pos.x + rad < 0 || pos.y + rad < 0 || pos.x - rad > this.w || pos.y - rad > this.h) continue;

      const grad = ctx.createRadialGradient(pos.x, pos.y, rad * 0.08, pos.x, pos.y, rad);
      grad.addColorStop(0, `rgba(0,0,0,${l.strength})`);
      grad.addColorStop(0.55, `rgba(0,0,0,${(l.strength * 0.52).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, rad, 0, Math.PI * 2);
      ctx.fill();

      // Colored warm bloom on additive layer
      const bloom = gCtx.createRadialGradient(pos.x, pos.y, 2, pos.x, pos.y, rad * 0.72);
      bloom.addColorStop(0, l.color);
      bloom.addColorStop(1, 'rgba(0,0,0,0)');
      gCtx.fillStyle = bloom;
      gCtx.beginPath();
      gCtx.arc(pos.x, pos.y, rad * 0.72, 0, Math.PI * 2);
      gCtx.fill();
    }

    // 6. Drifting nocturnal Fireflies in Green Forest & Dark Swamp!
    if (alpha > 0.24 && (this.currentBiome === 'green_forest' || this.currentBiome === 'dark_swamp')) {
      for (const f of this.fireflies) {
        f.phase += dtSec * 2.4;
        f.x += Math.cos(f.phase * 0.7) * f.speed * dtSec;
        f.y += Math.sin(f.phase * 0.9) * f.speed * 0.6 * dtSec;
        if (f.x < 0) f.x += this.w;
        if (f.x > this.w) f.x -= this.w;
        if (f.y < 0) f.y += this.h;
        if (f.y > this.h) f.y -= this.h;

        const glow = 0.35 + 0.65 * Math.abs(Math.sin(f.phase));
        gCtx.fillStyle = this.currentBiome === 'dark_swamp'
          ? `rgba(163, 230, 53, ${(glow * 0.85).toFixed(2)})`
          : `rgba(253, 224, 71, ${(glow * 0.85).toFixed(2)})`;
        gCtx.fillRect(Math.floor(f.x), Math.floor(f.y), 2, 2);
      }
    }

    this.tex.refresh();
    this.glowTex.refresh();
  }
}
