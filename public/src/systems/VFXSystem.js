import { GAME_WIDTH, GAME_HEIGHT } from '../config/clientConfig.js';

/**
 * Handles Visual Effects: floating damage numbers, tower projectiles,
 * elemental synergies, class skill bursts, traps, explosions, Tesla lightning arcs,
 * boss AoE rings, dynamic Night/Blood Moon lighting with warm light circles,
 * and Weather particles.
 */
export class VFXSystem {
  constructor(scene) {
    this.scene = scene;
    this.showDamageNumbers = true;

    // Lightweight crisp pixel-art Night & Blood Moon dynamic lighting canvas (256x144 scaled 5x, throttled to ~12 Hz!)
    this.lightScale = 5;
    this.lightW = Math.ceil(GAME_WIDTH / this.lightScale);
    this.lightH = Math.ceil(GAME_HEIGHT / this.lightScale);
    this.lightTexKey = 'pw_dynamic_lightmap';
    if (scene.textures.exists(this.lightTexKey)) {
      scene.textures.remove(this.lightTexKey);
    }
    this.lightCanvasTex = scene.textures.createCanvas(this.lightTexKey, this.lightW, this.lightH);
    this.lightCtx = this.lightCanvasTex.getContext();
    this.lightCtx.imageSmoothingEnabled = false;
    this.lightOverlay = scene.add.image(0, 0, this.lightTexKey)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT)
      .setDepth(900);

    this.timeOfDay = 0.3;
    this.isBloodMoon = false;
    this.currentBiome = 'green_forest';
    this.flickerPhase = 0;
    this.lightRedrawAccum = 0.1;
    this.cameraVignetteFx = null;
    this.postFxEnabled = false;

    this.weatherGraphics = scene.add.graphics().setScrollFactor(0).setDepth(910);
    this.biomeGraphics = scene.add.graphics().setScrollFactor(0).setDepth(895);
    this.weatherType = 'clear';
    this.particles = [];
    for (let i = 0; i < 48; i++) {
      this.particles.push({
        x: Math.random() * GAME_WIDTH,
        y: Math.random() * GAME_HEIGHT,
        vx: -25 - Math.random() * 45,
        vy: 190 + Math.random() * 140,
        size: 2 + Math.random() * 2
      });
    }

    // 64-bit per-biome ambient atmospheric motes (lightweight count)
    this.biomeMotes = Array.from({ length: 20 }, (_, i) => ({
      x: Math.random() * GAME_WIDTH,
      y: Math.random() * GAME_HEIGHT,
      vx: -14 + Math.random() * 28,
      vy: 10 + Math.random() * 20,
      phase: i * 0.9,
      size: 2 + (i % 3)
    }));
  }

  setBiome(biomeId) {
    this.currentBiome = biomeId || 'green_forest';
  }

  setWeather(weather) {
    this.weatherType = weather || 'clear';
  }

  updateDayNight(timeOfDay, isBloodMoon = false) {
    this.timeOfDay = timeOfDay;
    this.isBloodMoon = Boolean(isBloodMoon);
  }

  /**
   * Optional lightweight Camera Vignette PostFX (zero heavy multi-pass Bloom!).
   */
  setPostFXEnabled(enabled) {
    this.postFxEnabled = Boolean(enabled);
    const cam = this.scene.cameras?.main;
    if (!cam || this.scene.renderer?.type !== Phaser.WEBGL || !cam.postFX) return;

    cam.postFX.clear();
    this.cameraVignetteFx = null;

    if (this.postFxEnabled) {
      this.cameraVignetteFx = cam.postFX.addVignette(0.5, 0.5, 0.88, 0.22);
    }
  }

  /**
   * Renders dynamic darkness/Blood Moon overlay with crisp light cutouts,
   * throttled to ~12 Hz so WebGL never stalls on 60 FPS texture uploads!
   */
  updateLighting(camera, lightSources = [], dtSec = 0.016) {
    this.flickerPhase += dtSec * 6.5;
    const t = this.timeOfDay;
    let alpha = 0;
    let rgb = [7, 13, 36];

    if (t >= 0.72 || t < 0.20) {
      alpha = this.isBloodMoon ? 0.56 : 0.52;
      rgb = this.isBloodMoon ? [42, 6, 18] : [6, 11, 31];
    } else if (t >= 0.65 && t < 0.72) {
      const k = (t - 0.65) / 0.07;
      alpha = k * (this.isBloodMoon ? 0.56 : 0.52);
      rgb = k < 0.5 ? [58, 22, 8] : this.isBloodMoon ? [42, 6, 18] : [12, 18, 40];
    } else if (t >= 0.20 && t < 0.28) {
      const k = 1 - (t - 0.20) / 0.08;
      alpha = k * 0.48;
      rgb = [24, 20, 56];
    }

    if (alpha <= 0.01) {
      this.lightOverlay.setVisible(false);
      return;
    }
    this.lightOverlay.setVisible(true);

    // Throttle GPU texture upload to ~12.5 Hz (every 80ms) — eliminates 80% of lighting GPU stalls!
    this.lightRedrawAccum += dtSec;
    if (this.lightRedrawAccum < 0.08) return;
    this.lightRedrawAccum = 0;

    const ctx = this.lightCtx;
    const W = this.lightW;
    const H = this.lightH;
    const scale = this.lightScale;
    const zoom = camera?.zoom || 1;
    const halfW = GAME_WIDTH / 2;
    const halfH = GAME_HEIGHT / 2;
    const camCenterX = camera ? camera.scrollX + halfW : halfW;
    const camCenterY = camera ? camera.scrollY + halfH : halfH;

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);

    // Fast native stepped circles on 256x144 nearest-neighbor canvas (zero Math.sqrt scanline loops!)
    const fillBand = (cx, cy, r, style) => {
      ctx.fillStyle = style;
      ctx.beginPath();
      ctx.arc(Math.round(cx), Math.round(cy), Math.round(r), 0, Math.PI * 2);
      ctx.fill();
    };

    const visibleLights = [];
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < lightSources.length; i++) {
      const src = lightSources[i];
      const screenX = (src.x - camCenterX) * zoom + halfW;
      const screenY = (src.y - camCenterY) * zoom + halfH;
      const flicker = src.flicker ? 1 + Math.sin(this.flickerPhase + i * 1.9) * 0.05 : 1;
      const radiusPx = src.radius * zoom * flicker;

      if (screenX + radiusPx < 0 || screenX - radiusPx > GAME_WIDTH || screenY + radiusPx < 0 || screenY - radiusPx > GAME_HEIGHT) {
        continue;
      }

      const lx = screenX / scale;
      const ly = screenY / scale;
      const lr = Math.max(7, radiusPx / scale);
      visibleLights.push({ lx, ly, lr, tint: src.tint });

      fillBand(lx, ly, lr, 'rgba(0,0,0,0.34)');
      fillBand(lx, ly, lr * 0.68, 'rgba(0,0,0,0.58)');
      fillBand(lx, ly, lr * 0.38, 'rgba(0,0,0,0.92)');
    }

    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < visibleLights.length; i++) {
      const vl = visibleLights[i];
      if (!vl.tint) continue;
      fillBand(vl.lx, vl.ly, Math.max(5, vl.lr * 0.55), vl.tint);
    }

    this.lightCanvasTex.refresh();
  }

  update(dtSec) {
    // 1. 64-Bit Per-Biome Atmospheric Floating Motes & Dawn/Dusk Warm Sunbeams
    this.biomeGraphics.clear();
    const biomePalette = {
      green_forest: { color: 0x86efac, alt: 0xfef08a, vyMult: 1.0, alpha: 0.42 },
      snow_mountain: { color: 0xe0f2fe, alt: 0xffffff, vyMult: 0.75, alpha: 0.55 },
      desert: { color: 0xfde68a, alt: 0xf59e0b, vyMult: 0.3, alpha: 0.38 },
      dark_swamp: { color: 0xa3e635, alt: 0x4ade80, vyMult: -0.45, alpha: 0.5 },
      ancient_dungeon: { color: 0xc084fc, alt: 0xf43f5e, vyMult: -0.7, alpha: 0.52 }
    };
    const bp = biomePalette[this.currentBiome] || biomePalette.green_forest;

    for (let i = 0; i < this.biomeMotes.length; i++) {
      const m = this.biomeMotes[i];
      m.phase += dtSec * 2.2;
      m.x += (m.vx + Math.sin(m.phase) * 14) * dtSec;
      m.y += m.vy * bp.vyMult * dtSec;
      if (m.y > GAME_HEIGHT + 8) { m.y = -6; m.x = Math.random() * GAME_WIDTH; }
      if (m.y < -8) { m.y = GAME_HEIGHT + 6; m.x = Math.random() * GAME_WIDTH; }
      if (m.x > GAME_WIDTH + 8) m.x = -6;
      if (m.x < -8) m.x = GAME_WIDTH + 6;

      const a = bp.alpha * (0.45 + 0.55 * Math.abs(Math.sin(m.phase)));
      this.biomeGraphics.fillStyle(i % 2 === 0 ? bp.color : bp.alt, a);
      this.biomeGraphics.fillRect(m.x, m.y, m.size, m.size);
    }

    // Diagonal golden god-rays during Dawn (0.22..0.32) or Dusk (0.62..0.70)
    if ((this.timeOfDay >= 0.22 && this.timeOfDay <= 0.32) || (this.timeOfDay >= 0.62 && this.timeOfDay <= 0.70)) {
      this.biomeGraphics.fillStyle(0xfde68a, 0.045);
      for (let r = 0; r < 4; r++) {
        const bx = 140 + r * 310;
        this.biomeGraphics.fillTriangle(bx, 0, bx + 110, 0, bx - 140, GAME_HEIGHT);
      }
    }

    // 2. Dynamic Weather Particles
    this.weatherGraphics.clear();
    if (this.weatherType === 'clear') return;

    if (this.weatherType === 'fog') {
      this.weatherGraphics.fillStyle(0x94a3b8, 0.14);
      this.weatherGraphics.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      return;
    }

    if (this.weatherType === 'sandstorm') {
      this.weatherGraphics.fillStyle(0xd97706, 0.14);
      this.weatherGraphics.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    }

    for (const p of this.particles) {
      const mult = this.weatherType === 'snow' ? 0.35 : this.weatherType === 'sandstorm' ? 1.5 : 1.0;
      p.x += (this.weatherType === 'sandstorm' ? -280 : p.vx) * dtSec * mult;
      p.y += (this.weatherType === 'sandstorm' ? 50 : p.vy) * dtSec * mult;

      if (p.y > GAME_HEIGHT) { p.y = -8; p.x = Math.random() * GAME_WIDTH; }
      if (p.x < 0) { p.x = GAME_WIDTH + 8; p.y = Math.random() * GAME_HEIGHT; }

      if (this.weatherType === 'rain') {
        this.weatherGraphics.lineStyle(1, 0x93c5fd, 0.55);
        this.weatherGraphics.lineBetween(p.x, p.y, p.x - 4, p.y + 11);
      } else if (this.weatherType === 'snow') {
        this.weatherGraphics.fillStyle(0xf8fafc, 0.78);
        this.weatherGraphics.fillRect(p.x, p.y, p.size, p.size);
      } else if (this.weatherType === 'sandstorm') {
        this.weatherGraphics.fillStyle(0xfcd34d, 0.48);
        this.weatherGraphics.fillRect(p.x, p.y, 12, 2);
      }
    }
  }

  spawnDamageNumber(x, y, amount, kind = 'player') {
    if (!this.showDamageNumbers) return;
    const colorMap = {
      player: '#fef08a',
      crit: '#fb923c',
      player_hurt: '#ef4444',
      gather: '#86efac',
      heal: '#4ade80',
      fire: '#f97316',
      poison: '#a3e635',
      trap: '#f43f5e',
      building: '#f87171',
      archer_tower: '#fde68a',
      cannon_tower: '#fb923c',
      magic_tower: '#d8b4fe',
      ice_tower: '#7dd3fc',
      fire_tower: '#f97316',
      tesla_tower: '#38bdf8',
      venom_tower: '#a3e635',
      ballista_tower: '#f8fafc',
      solar_tower: '#fde047'
    };

    const prefix = kind === 'heal' ? '+' : kind === 'crit' ? 'CRIT ' : '-';
    const txt = this.scene.add.text(x + (Math.random() - 0.5) * 14, y - 16, `${prefix}${amount}`, {
      fontFamily: '"Courier New", monospace',
      fontSize: kind === 'crit' ? '15px' : '12px',
      fontStyle: 'bold',
      color: colorMap[kind] || '#ffffff',
      stroke: '#090b10',
      strokeThickness: 3
    }).setOrigin(0.5).setDepth(500);

    this.scene.tweens.add({
      targets: txt,
      y: y - 44,
      alpha: 0,
      duration: 720,
      ease: 'Cubic.easeOut',
      onComplete: () => txt.destroy()
    });
  }

  spawnSlashEffect(x, y, angle) {
    const arc = this.scene.add.arc(x + Math.cos(angle) * 20, y + Math.sin(angle) * 20, 22, Phaser.Math.RadToDeg(angle) - 55, Phaser.Math.RadToDeg(angle) + 55, false, 0xfef9c3, 0.55);
    arc.setDepth(450);
    this.scene.tweens.add({
      targets: arc,
      scale: 1.35,
      alpha: 0,
      duration: 180,
      onComplete: () => arc.destroy()
    });
  }

  spawnProjectile(fromX, fromY, toX, toY, projectileType = 'arrow', splashRadius = 0) {
    const texKey = this.scene.textures.exists(`proj_${projectileType}`) ? `proj_${projectileType}` : 'proj_arrow';
    const proj = this.scene.add.image(fromX, fromY, texKey).setScale(0.5).setDepth(460);
    proj.setRotation(Math.atan2(toY - fromY, toX - fromX));

    const dist = Math.hypot(toX - fromX, toY - fromY);
    const duration = Math.max(90, Math.min(340, dist * (projectileType === 'bolt' ? 0.52 : 0.9)));

    this.scene.tweens.add({
      targets: proj,
      x: toX,
      y: toY,
      duration,
      onComplete: () => {
        proj.destroy();
        if (splashRadius > 0) {
          const ringCol = projectileType === 'fireball' ? 0xf97316 : projectileType === 'venom' ? 0x84cc16 : 0xfacc15;
          this.spawnExplosionRing(toX, toY, splashRadius, ringCol);
        } else if (projectileType === 'frost') {
          this.spawnExplosionRing(toX, toY, 26, 0x38bdf8);
        }
      }
    });
  }

  spawnSolarBeam(fromX, fromY, toX, toY, beamTier = 0) {
    const g = this.scene.add.graphics().setDepth(472);
    const outerW = 4 + Math.min(6, beamTier);
    const innerW = Math.max(2, Math.round(outerW * 0.45));
    g.lineStyle(outerW, 0xf59e0b, 0.85);
    g.lineBetween(fromX, fromY, toX, toY);
    g.lineStyle(innerW, 0xffffff, 1);
    g.lineBetween(fromX, fromY, toX, toY);
    this.spawnHitBurst(toX, toY, beamTier >= 3 ? 0xffffff : 0xfde047, 5 + beamTier);
    this.scene.tweens.add({
      targets: g,
      alpha: 0,
      duration: 240,
      onComplete: () => g.destroy()
    });
  }

  spawnChainLightning(points) {
    if (!points || points.length < 2) return;
    const g = this.scene.add.graphics().setDepth(470);
    g.lineStyle(3, 0x38bdf8, 0.95);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const midX = (a.x + b.x) / 2 + (Math.random() - 0.5) * 18;
      const midY = (a.y + b.y) / 2 + (Math.random() - 0.5) * 18;
      g.lineBetween(a.x, a.y, midX, midY);
      g.lineBetween(midX, midY, b.x, b.y);
    }
    g.lineStyle(1.5, 0xfef08a, 1);
    for (let i = 0; i < points.length - 1; i++) {
      g.lineBetween(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
    }
    this.scene.tweens.add({
      targets: g,
      alpha: 0,
      duration: 210,
      onComplete: () => g.destroy()
    });
  }

  spawnHitBurst(x, y, color = 0xfef08a, count = 8) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const dist = 14 + Math.random() * 24;
      const sz = 2 + Math.floor(Math.random() * 3);
      const p = this.scene.add.rectangle(x, y, sz, sz, color, 0.95).setDepth(480);
      this.scene.tweens.add({
        targets: p,
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist - 6,
        alpha: 0,
        scale: 0.3,
        duration: 240 + Math.random() * 160,
        ease: 'Quad.easeOut',
        onComplete: () => p.destroy()
      });
    }
  }

  spawnExplosionRing(x, y, radius, color = 0xf97316) {
    const ring = this.scene.add.circle(x, y, 8, color, 0.35).setStrokeStyle(2, color, 0.9).setDepth(465);
    this.spawnHitBurst(x, y, color, radius > 50 ? 14 : 8);
    this.scene.tweens.add({
      targets: ring,
      radius,
      scale: radius / 8,
      alpha: 0,
      duration: 280,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy()
    });
  }

  spawnBossSkillEffect(x, y, radius, skillType) {
    const colorMap = {
      summon_aoe: 0x4ade80,
      frost_nova: 0x38bdf8,
      shockwave: 0xf59e0b,
      toxic_nova: 0xa3e635,
      dragon_breath: 0xef4444
    };
    const color = colorMap[skillType] || 0xf43f5e;
    this.spawnExplosionRing(x, y, radius, color);
    this.scene.cameras?.main?.shake(180, 0.005);
  }

  spawnSynergyText(x, y, label, kind = 'shatter') {
    const colorMap = {
      shatter: { text: '#7dd3fc', ring: 0x38bdf8 },
      thermal: { text: '#fb923c', ring: 0xf97316 },
      toxic_blast: { text: '#bef264', ring: 0x84cc16 },
      storm: { text: '#fde047', ring: 0x38bdf8 }
    };
    const style = colorMap[kind] || colorMap.shatter;
    this.spawnExplosionRing(x, y, 42, style.ring);

    const txt = this.scene.add.text(x, y - 28, label, {
      fontFamily: '"Courier New", monospace',
      fontSize: '13px',
      fontStyle: 'bold',
      color: style.text,
      stroke: '#090b10',
      strokeThickness: 4
    }).setOrigin(0.5).setDepth(530);

    this.scene.tweens.add({
      targets: txt,
      y: y - 62,
      alpha: 0,
      duration: 920,
      ease: 'Cubic.easeOut',
      onComplete: () => txt.destroy()
    });
  }

  spawnSkillEffect(ev) {
    if (!ev) return;
    if (ev.kind === 'ranger_volley') {
      for (const a of ev.arrows || []) {
        this.spawnProjectile(ev.x, ev.y, a.toX, a.toY, 'arrow', 0);
      }
      this.spawnExplosionRing(ev.x, ev.y, 38, 0x4ade80);
    } else if (ev.kind === 'knight_slam') {
      this.spawnExplosionRing(ev.x, ev.y, ev.radius || 140, 0xf59e0b);
      this.scene.cameras?.main?.shake(140, 0.0045);
    } else if (ev.kind === 'mage_nova') {
      if (Number.isFinite(ev.fromX)) {
        this.spawnExplosionRing(ev.fromX, ev.fromY, 34, 0xa855f7);
      }
      this.spawnExplosionRing(ev.x, ev.y, ev.radius || 150, 0xc084fc);
      this.scene.cameras?.main?.shake(120, 0.004);
    } else if (ev.kind === 'warrior_cleave') {
      this.spawnExplosionRing(ev.x, ev.y, ev.radius || 128, 0xef4444);
      this.spawnExplosionRing(ev.x, ev.y, Math.round((ev.radius || 128) * 0.72), 0xfde047);
      this.scene.cameras?.main?.shake(150, 0.005);
    } else if (ev.kind === 'rogue_dash') {
      if (Number.isFinite(ev.fromX)) {
        this.spawnChainLightning([{ x: ev.fromX, y: ev.fromY }, { x: ev.x, y: ev.y }]);
        this.spawnHitBurst(ev.fromX, ev.fromY, 0xf43f5e, 8);
      }
      this.spawnExplosionRing(ev.x, ev.y, 48, 0xf43f5e);
    } else if (ev.kind === 'builder_overdrive') {
      this.spawnExplosionRing(ev.x, ev.y, ev.radius || 250, 0xfacc15);
    }
  }

  spawnTrapEffect(x, y, type) {
    const color = type === 'slime_trap' ? 0xa3e635 : 0xf43f5e;
    this.spawnExplosionRing(x, y, 22, color);
  }

  spawnLevelUpEffect(x, y, level) {
    this.spawnExplosionRing(x, y, 68, 0xfde047);
    const beam = this.scene.add.rectangle(x, y - 90, 26, 220, 0xfef08a, 0.42).setDepth(515);
    this.scene.tweens.add({
      targets: beam,
      scaleX: 0.1,
      alpha: 0,
      duration: 750,
      onComplete: () => beam.destroy()
    });
    const txt = this.scene.add.text(x, y - 34, `LEVEL UP! Lv.${level}`, {
      fontFamily: '"Courier New", monospace',
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#fde047',
      stroke: '#090b10',
      strokeThickness: 4
    }).setOrigin(0.5).setDepth(520);
    this.scene.tweens.add({
      targets: txt,
      y: y - 72,
      alpha: 0,
      duration: 1400,
      onComplete: () => txt.destroy()
    });
  }
}
