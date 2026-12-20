import { GAME_WIDTH, GAME_HEIGHT } from '../config/clientConfig.js';

/**
 * Handles Visual Effects: floating damage numbers, tower projectiles,
 * explosions, Tesla lightning arcs, boss AoE rings, healing sparkles,
 * level-up bursts, Day/Night screen tint, and Weather particles.
 */
export class VFXSystem {
  constructor(scene) {
    this.scene = scene;
    this.showDamageNumbers = true;

    // Screen-space Day/Night lighting & Weather overlay
    this.nightOverlay = scene.add.rectangle(0, 0, GAME_WIDTH * 2, GAME_HEIGHT * 2, 0x070d24, 0)
      .setScrollFactor(0)
      .setOrigin(0)
      .setDepth(900);

    this.weatherGraphics = scene.add.graphics().setScrollFactor(0).setDepth(910);
    this.weatherType = 'clear';
    this.particles = [];
    for (let i = 0; i < 65; i++) {
      this.particles.push({
        x: Math.random() * GAME_WIDTH,
        y: Math.random() * GAME_HEIGHT,
        vx: -25 - Math.random() * 45,
        vy: 190 + Math.random() * 140,
        size: 2 + Math.random() * 2
      });
    }
  }

  setWeather(weather) {
    this.weatherType = weather || 'clear';
  }

  updateDayNight(timeOfDay) {
    // Compute smooth darkness alpha across Dawn -> Day -> Dusk -> Night
    let alpha = 0;
    let color = 0x070d24;
    if (timeOfDay >= 0.72 || timeOfDay < 0.20) {
      alpha = 0.42;
      color = 0x060b1f;
    } else if (timeOfDay >= 0.65 && timeOfDay < 0.72) {
      // Dusk warm amber into twilight
      const t = (timeOfDay - 0.65) / 0.07;
      alpha = t * 0.42;
      color = t < 0.5 ? 0x451a03 : 0x0f172a;
    } else if (timeOfDay >= 0.20 && timeOfDay < 0.28) {
      // Dawn fade out
      const t = 1 - (timeOfDay - 0.20) / 0.08;
      alpha = t * 0.42;
      color = 0x1e1b4b;
    }
    this.nightOverlay.setFillStyle(color, alpha);
  }

  update(dtSec) {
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
        } else if (projectileType === 'frost') {
          this.spawnExplosionRing(toX, toY, 26, 0x38bdf8);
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
  }

  spawnLevelUpEffect(x, y, level) {
    this.spawnExplosionRing(x, y, 64, 0xfde047);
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
