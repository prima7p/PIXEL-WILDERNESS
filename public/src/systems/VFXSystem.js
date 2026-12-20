import { GAME_WIDTH, GAME_HEIGHT } from '../config/clientConfig.js';
import { LightingSystem } from './LightingSystem.js';

/**
 * Handles Visual Effects: Dynamic Night Lighting (delegated to LightingSystem),
 * floating damage numbers, pixel particle bursts (wood chips, ore sparks, dust,
 * level-up sparkles), tower projectiles, explosions, Tesla lightning arcs,
 * boss AoE rings, micro camera shake, and Weather particles.
 */
export class VFXSystem {
  constructor(scene) {
    this.scene = scene;
    this.showDamageNumbers = true;

    this.lighting = new LightingSystem(scene);

    this.weatherGraphics = scene.add.graphics().setScrollFactor(0).setDepth(910);
    this.weatherType = 'clear';
    this.particles = [];
    for (let i = 0; i < 72; i++) {
      this.particles.push({
        x: Math.random() * GAME_WIDTH,
        y: Math.random() * GAME_HEIGHT,
        vx: -25 - Math.random() * 45,
        vy: 190 + Math.random() * 140,
        size: 2 + Math.random() * 2
      });
    }

    // Active pixel burst particles in world-space (lightweight pool, zero GC pressure)
    this.burstGraphics = scene.add.graphics().setDepth(480);
    this.worldParticles = [];
  }

  setWeather(weather) {
    this.weatherType = weather || 'clear';
  }

  setBiome(biome) {
    this.lighting.setBiome(biome);
  }

  updateDayNight(timeOfDay) {
    this.lighting.setTimeOfDay(timeOfDay);
  }

  shake(intensity = 0.004, duration = 120) {
    this.scene.cameras.main.shake(duration, intensity, false);
  }

  spawnPixelBurst(x, y, colorHex = 0xffffff, count = 8, speed = 75) {
    for (let i = 0; i < count; i++) {
      if (this.worldParticles.length > 160) this.worldParticles.shift();
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.8);
      this.worldParticles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 22,
        life: 0.32 + Math.random() * 0.25,
        maxLife: 0.55,
        size: 2 + Math.floor(Math.random() * 2),
        color: colorHex
      });
    }
  }

  spawnFootDust(x, y) {
    this.spawnPixelBurst(x, y + 12, 0xd6d3d1, 2, 26);
  }

  update(dtSec) {
    // 1. Update Dynamic Night & Torch Lighting
    this.lighting.update(dtSec, this.scene);

    // 2. Update world-space pixel burst particles
    this.burstGraphics.clear();
    for (let i = this.worldParticles.length - 1; i >= 0; i--) {
      const p = this.worldParticles[i];
      p.life -= dtSec;
      if (p.life <= 0) {
        this.worldParticles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.vy += 120 * dtSec; // gentle pixel gravity
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      this.burstGraphics.fillStyle(p.color, alpha);
      this.burstGraphics.fillRect(Math.floor(p.x), Math.floor(p.y), p.size, p.size);
    }

    // 3. Weather overlay particles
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
      const mult = this.weatherType === 'snow' ? 0.35 : this.weatherType === 'sandstorm' ? 1.55 : 1.0;
      p.x += (this.weatherType === 'sandstorm' ? -280 : p.vx) * dtSec * mult;
      p.y += (this.weatherType === 'sandstorm' ? 50 : p.vy) * dtSec * mult;

      if (p.y > GAME_HEIGHT) { p.y = -8; p.x = Math.random() * GAME_WIDTH; }
      if (p.x < 0) { p.x = GAME_WIDTH + 8; p.y = Math.random() * GAME_HEIGHT; }

      if (this.weatherType === 'rain') {
        this.weatherGraphics.lineStyle(1, 0x93c5fd, 0.58);
        this.weatherGraphics.lineBetween(p.x, p.y, p.x - 4, p.y + 11);
      } else if (this.weatherType === 'snow') {
        this.weatherGraphics.fillStyle(0xf8fafc, 0.82);
        this.weatherGraphics.fillRect(p.x, p.y, p.size, p.size);
      } else if (this.weatherType === 'sandstorm') {
        this.weatherGraphics.fillStyle(0xfcd34d, 0.52);
        this.weatherGraphics.fillRect(p.x, p.y, 12, 2);
      }
    }
  }

  spawnDamageNumber(x, y, amount, kind = 'player') {
    // Pixel impact particles matching hit type
    if (kind === 'gather') {
      this.spawnPixelBurst(x, y, 0xc29563, 6, 75);
    } else if (kind === 'crit') {
      this.spawnPixelBurst(x, y, 0xfde047, 10, 105);
      this.shake(0.0035, 90);
    } else if (kind === 'player_hurt') {
      this.spawnPixelBurst(x, y, 0xef4444, 7, 85);
      this.shake(0.0045, 110);
    } else if (kind === 'heal') {
      this.spawnPixelBurst(x, y, 0x4ade80, 8, 60);
    } else {
      this.spawnPixelBurst(x, y, 0xf87171, 5, 70);
    }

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
      tesla_tower: '#38bdf8'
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
      y: y - 46,
      alpha: 0,
      duration: 740,
      ease: 'Cubic.easeOut',
      onComplete: () => txt.destroy()
    });
  }

  spawnSlashEffect(x, y, angle) {
    const arc = this.scene.add.arc(
      x + Math.cos(angle) * 20,
      y + Math.sin(angle) * 20,
      24,
      Phaser.Math.RadToDeg(angle) - 58,
      Phaser.Math.RadToDeg(angle) + 58,
      false,
      0xfef9c3,
      0.62
    );
    arc.setDepth(450);
    this.scene.tweens.add({
      targets: arc,
      scale: 1.38,
      alpha: 0,
      duration: 175,
      onComplete: () => arc.destroy()
    });
  }

  spawnProjectile(fromX, fromY, toX, toY, projectileType = 'arrow', splashRadius = 0) {
    const texKey = this.scene.textures.exists(`proj_${projectileType}`) ? `proj_${projectileType}` : 'proj_arrow';
    const proj = this.scene.add.image(fromX, fromY, texKey).setDepth(460);
    proj.setRotation(Math.atan2(toY - fromY, toX - fromX));

    const dist = Math.hypot(toX - fromX, toY - fromY);
    const duration = Math.max(90, Math.min(340, dist * 0.9));

    this.scene.tweens.add({
      targets: proj,
      x: toX,
      y: toY,
      duration,
      onComplete: () => {
        proj.destroy();
        if (splashRadius > 0) {
          this.spawnExplosionRing(toX, toY, splashRadius, projectileType === 'fireball' ? 0xf97316 : 0xfacc15);
          this.spawnPixelBurst(toX, toY, projectileType === 'fireball' ? 0xf97316 : 0xfde047, 14, 120);
          this.shake(0.004, 110);
        } else if (projectileType === 'frost') {
          this.spawnExplosionRing(toX, toY, 26, 0x38bdf8);
          this.spawnPixelBurst(toX, toY, 0x7dd3fc, 8, 80);
        } else if (projectileType === 'arcane') {
          this.spawnPixelBurst(toX, toY, 0xc084fc, 7, 85);
        }
      }
    });
  }

  spawnChainLightning(points) {
    if (!points || points.length < 2) return;
    const g = this.scene.add.graphics().setDepth(470);
    g.lineStyle(3, 0x38bdf8, 0.95);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const midX = (a.x + b.x) / 2 + (Math.random() - 0.5) * 20;
      const midY = (a.y + b.y) / 2 + (Math.random() - 0.5) * 20;
      g.lineBetween(a.x, a.y, midX, midY);
      g.lineBetween(midX, midY, b.x, b.y);
      this.spawnPixelBurst(b.x, b.y, 0x7dd3fc, 5, 70);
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

  spawnExplosionRing(x, y, radius, color = 0xf97316) {
    const ring = this.scene.add.circle(x, y, 8, color, 0.35).setStrokeStyle(2, color, 0.9).setDepth(465);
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
    this.spawnPixelBurst(x, y, color, 18, 150);
    this.shake(0.007, 220);
  }

  spawnLevelUpEffect(x, y, level) {
    this.spawnExplosionRing(x, y, 64, 0xfde047);
    this.spawnPixelBurst(x, y, 0xfde047, 18, 115);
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
      y: y - 74,
      alpha: 0,
      duration: 1450,
      onComplete: () => txt.destroy()
    });
  }
}
