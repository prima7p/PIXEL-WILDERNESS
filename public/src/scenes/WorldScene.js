import { WORLD_PIXEL_SIZE } from '../config/clientConfig.js';
import { ChunkRenderer } from '../systems/ChunkRenderer.js';
import { VFXSystem } from '../systems/VFXSystem.js';
import { BuildPreview } from '../systems/BuildPreview.js';
import { PlayerSprite } from '../entities/PlayerSprite.js';
import { MonsterSprite } from '../entities/MonsterSprite.js';
import { BuildingSprite } from '../entities/BuildingSprite.js';

/**
 * Main Top-Down 2D Open-World Gameplay Scene (Phaser 3).
 * Synchronizes players, monsters, bosses, buildings, 6 towers, resource nodes,
 * loot drops, weather, and day/night lighting directly with the authoritative server.
 */
export class WorldScene extends Phaser.Scene {
  constructor() {
    super({ key: 'WorldScene' });
    this.active = false;
    this.selfPlayerId = null;
    this.players = new Map();
    this.monsters = new Map();
    this.buildings = new Map();
    this.resources = new Map();
    this.lootDrops = new Map();
    this.lastInputSent = '';
    this.lastInputAt = 0;
    this.currentBiome = 'green_forest';
    this.lastHoldActionAt = 0;
    this.lastDustAt = 0;
  }

  create() {
    this.cameras.main.setBackgroundColor('#101720');
    this.cameras.main.setBounds(0, 0, WORLD_PIXEL_SIZE, WORLD_PIXEL_SIZE);
    this.cameras.main.setZoom(1.25);

    this.chunkRenderer = new ChunkRenderer(this);
    this.vfx = new VFXSystem(this);
    this.buildPreview = new BuildPreview(this);

    // Interactive world-space hover tooltip & hovered tower range indicator
    this.hoverRangeCircle = this.add.circle(0, 0, 120, 0x38bdf8, 0.06)
      .setStrokeStyle(1.5, 0x38bdf8, 0.45)
      .setDepth(410)
      .setVisible(false);
    this.hoverLabel = this.add.text(0, 0, '', {
      fontFamily: '"Courier New", monospace',
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#fef9c3',
      backgroundColor: 'rgba(10, 15, 24, 0.86)',
      padding: { x: 6, y: 3 }
    }).setOrigin(0.5, 1).setDepth(550).setVisible(false);

    // Keyboard controls: WASD + Arrow keys + Shift sprint + R rotate + E water/interact
    this.keys = this.input.keyboard.addKeys({
      w: Phaser.Input.Keyboard.KeyCodes.W,
      a: Phaser.Input.Keyboard.KeyCodes.A,
      s: Phaser.Input.Keyboard.KeyCodes.S,
      d: Phaser.Input.Keyboard.KeyCodes.D,
      up: Phaser.Input.Keyboard.KeyCodes.UP,
      down: Phaser.Input.Keyboard.KeyCodes.DOWN,
      left: Phaser.Input.Keyboard.KeyCodes.LEFT,
      right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      shift: Phaser.Input.Keyboard.KeyCodes.SHIFT,
      r: Phaser.Input.Keyboard.KeyCodes.R,
      e: Phaser.Input.Keyboard.KeyCodes.E,
      space: Phaser.Input.Keyboard.KeyCodes.SPACE
    });

    // Disable right-click browser menu on canvas so right-click cancels Build Mode
    this.input.mouse.disableContextMenu();

    this.input.on('pointerdown', (pointer) => {
      if (!this.active) return;
      const app = window.PW_APP;
      if (!app || app.isModalBlockingCanvas()) return;

      app.audio.unlock();

      // Right-click cancels Build Mode
      if (pointer.rightButtonDown()) {
        if (this.buildPreview.activeType) {
          this.buildPreview.cancel();
          app.ui.onBuildModeChanged(null);
        }
        return;
      }

      const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);

      // 1. If in Build Mode, place building at snapped grid coordinates
      if (this.buildPreview.activeType) {
        this.buildPreview.update(worldPoint.x, worldPoint.y, this._selfX(), this._selfY());
        app.network.send('building:place', {
          type: this.buildPreview.activeType,
          gridX: this.buildPreview.gridX,
          gridY: this.buildPreview.gridY,
          rotation: this.buildPreview.rotation
        }).then((res) => {
          if (res.ok) {
            app.audio.playSfx('build');
            app.ui.toast(res.message, 'success');
          } else {
            app.ui.toast(res.error || 'Cannot place here.', 'error');
          }
        });
        return;
      }

      // 2. Check clicked monster -> attack
      const clickedMonster = this._findNearestMonsterAt(worldPoint.x, worldPoint.y, 44);
      if (clickedMonster) {
        this._performAttack(worldPoint.x, worldPoint.y, clickedMonster.uid);
        return;
      }

      // 3. Check clicked building -> inspect / upgrade / open storage / harvest farm
      const clickedBuilding = this._findBuildingAt(worldPoint.x, worldPoint.y, 26);
      if (clickedBuilding) {
        if (clickedBuilding.data.type === 'farm_plot' && clickedBuilding.data.state?.ready) {
          app.network.send('farm:harvest', { uid: clickedBuilding.uid }).then((res) => {
            if (res.ok) {
              app.audio.playSfx('loot');
              app.ui.toast(res.message, 'success');
            }
          });
        } else {
          app.ui.buildingUI.openInspect(clickedBuilding.data);
        }
        return;
      }

      // 4. Check clicked resource node -> gather
      const clickedResource = this._findResourceAt(worldPoint.x, worldPoint.y, 34);
      if (clickedResource) {
        app.network.send('resource:gather', { nodeUid: clickedResource.uid }).then((res) => {
          if (res.ok) {
            app.audio.playSfx('gather');
            if (res.harvested && res.gained?.length) {
              const summary = res.gained.map((g) => `+${g.quantity} ${g.itemId.replace(/_/g, ' ')}`).join(', ');
              app.ui.toast(`Gathered: ${summary}`, 'success');
            }
          } else if (res.error && res.error !== 'Cooldown') {
            app.ui.toast(res.error, 'info');
          }
        });
        return;
      }

      // 5. Default click -> directional melee/bow attack
      this._performAttack(worldPoint.x, worldPoint.y, null);
    });

    // Keyboard shortcuts inside scene
    this.input.keyboard.on('keydown-R', () => {
      if (this.active && this.buildPreview.activeType && !this._isTyping()) {
        this.buildPreview.rotate();
        window.PW_APP?.audio.playSfx('ui_click');
      }
    });

    this.input.keyboard.on('keydown-E', () => {
      if (!this.active || this._isTyping()) return;
      const app = window.PW_APP;
      // Try harvesting a nearby ready farm first, else nearest resource, else collect water
      const nearFarm = this._findNearestReadyFarm(this._selfX(), this._selfY(), 96);
      if (nearFarm) {
        app.network.send('farm:harvest', { uid: nearFarm.uid }).then((res) => {
          if (res.ok) {
            app.audio.playSfx('loot');
            app.ui.toast(res.message, 'success');
          }
        });
        return;
      }
      const nearNode = this._findResourceAt(this._selfX(), this._selfY(), 86);
      if (nearNode) {
        app.network.send('resource:gather', { nodeUid: nearNode.uid }).then((res) => {
          if (res.ok) app.audio.playSfx('gather');
        });
        return;
      }
      app.network.send('resource:collectWater').then((res) => {
        if (res.ok) {
          app.audio.playSfx('heal');
          app.ui.toast(res.message, 'success');
        } else if (res.error && res.error !== 'Cooldown') {
          app.ui.toast(res.error, 'info');
        }
      });
    });

    // Mouse wheel smooth camera zoom
    this.input.on('wheel', (_pointer, _objs, _dx, dy) => {
      if (!this.active || window.PW_APP?.isModalBlockingCanvas()) return;
      const nextZoom = Phaser.Math.Clamp(this.cameras.main.zoom - dy * 0.0008, 0.75, 2.0);
      this.cameras.main.setZoom(nextZoom);
    });

    this._bindNetworkEvents();
    window.PW_WORLD_SCENE = this;
  }

  _isTyping() {
    const tag = document.activeElement?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  _selfX() {
    return this.players.get(this.selfPlayerId)?.container.x || WORLD_PIXEL_SIZE / 2;
  }

  _selfY() {
    return this.players.get(this.selfPlayerId)?.container.y || WORLD_PIXEL_SIZE / 2;
  }

  _performAttack(tx, ty, monsterUid) {
    const app = window.PW_APP;
    app.network.send('player:attack', { targetX: tx, targetY: ty, monsterUid });
  }

  _bindNetworkEvents() {
    const net = window.PW_APP?.network;
    if (!net) return;

    net.on('world:init', (data) => this.handleWorldInit(data));
    net.on('world:chunks', (data) => this.handleChunks(data));
    net.on('world:snapshot', (data) => this.handleSnapshot(data));
    net.on('world:weather', (data) => {
      this.vfx.setWeather(data.weather);
      window.PW_APP?.audio.setWeatherAmbience(data.weather);
    });

    net.on('resource:updated', (node) => this._upsertResource(node));
    net.on('resource:depleted', (ev) => {
      const r = this.resources.get(ev.uid);
      if (r) {
        const burstColor =
          ev.type?.includes('tree') ? 0x8a5832 :
          ev.type === 'gold_vein' || ev.type === 'dungeon_chest' ? 0xfde047 :
          ev.type === 'crystal_node' ? 0x38bdf8 :
          ev.type === 'berry_bush' ? 0xef4444 : 0x94a3b8;
        this.vfx.spawnExplosionRing(ev.x, ev.y, 24, burstColor);
        this.vfx.spawnPixelBurst(ev.x, ev.y, burstColor, 12, 95);
        r.container.destroy();
        this.resources.delete(ev.uid);
      }
    });

    net.on('building:placed', (b) => this._upsertBuilding(b));
    net.on('building:updated', (b) => {
      this._upsertBuilding(b);
      window.PW_APP?.ui.buildingUI.refreshIfInspecting(b);
    });
    net.on('building:removed', (ev) => {
      const b = this.buildings.get(ev.uid);
      if (b) {
        this.vfx.spawnExplosionRing(ev.x, ev.y, 28, 0xf87171);
        b.destroy();
        this.buildings.delete(ev.uid);
      }
    });

    net.on('tower:fired', (ev) => {
      const b = this.buildings.get(ev.towerUid);
      if (b) b.pulseFire();
      if (ev.chainPoints) {
        this.vfx.spawnChainLightning(ev.chainPoints);
        window.PW_APP?.audio.playSfx('tower_tesla');
      } else {
        this.vfx.spawnProjectile(ev.fromX, ev.fromY - 12, ev.toX, ev.toY, ev.projectileType, ev.splashRadius || 0);
        const sfxMap = {
          arrow: 'tower_arrow',
          cannonball: 'tower_cannon',
          arcane: 'tower_magic',
          frost: 'tower_ice',
          fireball: 'tower_fire'
        };
        window.PW_APP?.audio.playSfx(sfxMap[ev.projectileType] || 'tower_arrow');
      }
    });

    net.on('player:attacked', (ev) => {
      if (ev.ranged) {
        this.vfx.spawnProjectile(ev.x, ev.y, ev.toX, ev.toY, 'arrow', 0);
        if (ev.playerId === this.selfPlayerId) window.PW_APP?.audio.playSfx('bow');
      } else {
        this.vfx.spawnSlashEffect(ev.x, ev.y, ev.angle);
        if (ev.playerId === this.selfPlayerId) window.PW_APP?.audio.playSfx('attack');
      }
    });

    net.on('player:left', (ev) => {
      const p = this.players.get(ev.playerId);
      if (p) {
        p.destroy();
        this.players.delete(ev.playerId);
      }
    });

    net.on('monster:died', (ev) => {
      const m = this.monsters.get(ev.uid);
      if (m) {
        this.vfx.spawnExplosionRing(ev.x, ev.y, ev.isBoss ? 72 : 28, ev.isBoss ? 0xfbbf24 : 0xef4444);
        m.destroy();
        this.monsters.delete(ev.uid);
      }
      for (const drop of ev.drops || []) {
        this._spawnLootSprite(drop);
      }
    });

    net.on('boss:skill', (ev) => {
      this.vfx.spawnBossSkillEffect(ev.x, ev.y, ev.radius, ev.skillType);
      window.PW_APP?.audio.playSfx('boss_skill');
      window.PW_APP?.ui.toast(`BOSS SKILL: ${ev.skillName}!`, 'warning');
    });

    net.on('loot:spawned', (drop) => {
      if (drop?.uid) this._spawnLootSprite(drop);
    });

    net.on('loot:collected', (ev) => {
      const sprite = this.lootDrops.get(ev.uid);
      if (sprite) {
        sprite.destroy();
        this.lootDrops.delete(ev.uid);
      }
      if (ev.playerId === this.selfPlayerId) {
        window.PW_APP?.audio.playSfx('loot');
        window.PW_APP?.ui.toast(`Picked up ${ev.quantity}x ${ev.itemId.replace(/_/g, ' ')}`, 'success');
      }
    });

    net.on('loot:removed', (ev) => {
      const sprite = this.lootDrops.get(ev.uid);
      if (sprite) {
        sprite.destroy();
        this.lootDrops.delete(ev.uid);
      }
    });

    net.on('vfx:hit', (ev) => {
      this.vfx.spawnDamageNumber(ev.x, ev.y, ev.amount, ev.kind);
      if (ev.kind === 'player_hurt') window.PW_APP?.audio.playSfx('hurt');
    });

    net.on('vfx:heal', (ev) => {
      this.vfx.spawnDamageNumber(ev.x, ev.y, ev.amount, 'heal');
      window.PW_APP?.audio.playSfx('heal');
    });

    net.on('vfx:levelup', (ev) => {
      this.vfx.spawnLevelUpEffect(ev.x, ev.y, ev.level);
      window.PW_APP?.audio.playSfx('levelup');
    });

    net.on('vfx:skill', (ev) => {
      this.vfx.spawnExplosionRing(ev.x, ev.y, Math.max(44, Math.min(180, ev.radius || 110)), ev.color || 0xfde047);
    });
  }

  resetWorld() {
    this.active = false;
    this.buildPreview.cancel();
    this.chunkRenderer.clearAll();
    for (const p of this.players.values()) p.destroy();
    for (const m of this.monsters.values()) m.destroy();
    for (const b of this.buildings.values()) b.destroy();
    for (const r of this.resources.values()) r.container.destroy();
    for (const l of this.lootDrops.values()) l.destroy();
    this.players.clear();
    this.monsters.clear();
    this.buildings.clear();
    this.resources.clear();
    this.lootDrops.clear();
  }

  handleWorldInit(data) {
    this.resetWorld();
    this.active = true;
    this.selfPlayerId = data.selfPlayerId;

    this.vfx.setWeather(data.survival?.weather || 'clear');
    this.vfx.updateDayNight(data.survival?.timeOfDay ?? 0.3);

    for (const b of data.buildings || []) this._upsertBuilding(b);
    for (const m of data.monsters || []) this._upsertMonster(m, true);
    for (const drop of data.loot || []) this._spawnLootSprite(drop);
    for (const p of data.players || []) this._upsertPlayer(p, true);

    const selfSprite = this.players.get(this.selfPlayerId);
    if (selfSprite) {
      this.cameras.main.startFollow(selfSprite.container, true, 0.14, 0.14);
    }

    window.PW_APP?.audio.startBgm();
  }

  handleChunks(data) {
    for (const chunk of data.chunks || []) {
      this.chunkRenderer.renderChunk(chunk);
    }
    for (const node of data.resources || []) {
      this._upsertResource(node);
    }
  }

  handleSnapshot(snap) {
    if (!this.active) return;

    if (snap.survival) {
      this.vfx.updateDayNight(snap.survival.timeOfDay);
      this.vfx.setWeather(snap.survival.weather);
    }

    // Sync players (prevent duplication, prune departed)
    const seenPlayers = new Set();
    for (const p of snap.players || []) {
      seenPlayers.add(p.id);
      this._upsertPlayer(p, false);
      if (p.id === this.selfPlayerId && p.biome && p.biome !== this.currentBiome) {
        this.currentBiome = p.biome;
        this.vfx.setBiome(p.biome);
        window.PW_APP?.audio.setBiome(p.biome);
      }
    }
    for (const [id, sprite] of this.players.entries()) {
      if (!seenPlayers.has(id)) {
        sprite.destroy();
        this.players.delete(id);
      }
    }

    // Sync monsters
    const seenMonsters = new Set();
    for (const m of snap.monsters || []) {
      seenMonsters.add(m.uid);
      this._upsertMonster(m, false);
    }
    for (const [uid, sprite] of this.monsters.entries()) {
      if (!seenMonsters.has(uid)) {
        sprite.destroy();
        this.monsters.delete(uid);
      }
    }
  }

  _upsertPlayer(data, snap) {
    let entity = this.players.get(data.id);
    if (!entity) {
      entity = new PlayerSprite(this, data, data.id === this.selfPlayerId);
      this.players.set(data.id, entity);
      if (data.id === this.selfPlayerId) {
        this.cameras.main.startFollow(entity.container, true, 0.14, 0.14);
      }
    } else {
      entity.sync(data, snap);
    }
  }

  _upsertMonster(data, snap) {
    let entity = this.monsters.get(data.uid);
    if (!entity) {
      entity = new MonsterSprite(this, data);
      this.monsters.set(data.uid, entity);
    } else {
      entity.sync(data, snap);
    }
  }

  _upsertBuilding(data) {
    let entity = this.buildings.get(data.uid);
    if (!entity) {
      entity = new BuildingSprite(this, data);
      this.buildings.set(data.uid, entity);
    } else {
      entity.updateData(data);
    }
  }

  _upsertResource(node) {
    if (node.depleted) {
      const existing = this.resources.get(node.uid);
      if (existing) {
        existing.container.destroy();
        this.resources.delete(node.uid);
      }
      return;
    }

    let entry = this.resources.get(node.uid);
    if (!entry) {
      const container = this.add.container(node.x, node.y);
      const texKey = this.textures.exists(`res_${node.type}`) ? `res_${node.type}` : 'res_rock';
      const sprite = this.add.image(0, node.type.includes('tree') ? -11 : -2, texKey)
        .setOrigin(0.5, 0.58)
        .setScale(0.84);
      const hpBg = this.add.rectangle(0, 16, 26, 4, 0x0f172a, 0.85).setVisible(false);
      const hpFill = this.add.rectangle(-12, 16, 24, 2, 0x4ade80, 1).setOrigin(0, 0.5).setVisible(false);
      container.add([sprite, hpBg, hpFill]);
      container.setDepth(15 + Math.floor(node.y * 0.01));
      entry = { uid: node.uid, data: node, container, sprite, hpBg, hpFill };
      this.resources.set(node.uid, entry);
    } else {
      entry.data = node;
    }

    const ratio = node.hp / Math.max(1, node.maxHp);
    const damaged = ratio < 0.99;
    entry.hpBg.setVisible(damaged);
    entry.hpFill.setVisible(damaged);
    entry.hpFill.width = Math.max(1, Math.round(24 * ratio));
  }

  _spawnLootSprite(drop) {
    if (this.lootDrops.has(drop.uid)) return;
    const img = this.add.image(drop.x, drop.y, 'loot_bag').setDepth(18);
    this.tweens.add({
      targets: img,
      y: drop.y - 5,
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
    this.lootDrops.set(drop.uid, img);
  }

  _findNearestMonsterAt(wx, wy, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const m of this.monsters.values()) {
      const d = Math.hypot(m.container.x - wx, m.container.y - wy);
      if (d <= (m.isBoss ? maxDist + 22 : bestD)) {
        bestD = d;
        best = m;
      }
    }
    return best;
  }

  _findBuildingAt(wx, wy, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const b of this.buildings.values()) {
      const d = Math.hypot(b.container.x - wx, b.container.y - wy);
      if (d <= bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  _findNearestReadyFarm(wx, wy, maxDist) {
    for (const b of this.buildings.values()) {
      if (b.data.type === 'farm_plot' && b.data.state?.ready) {
        if (Math.hypot(b.container.x - wx, b.container.y - wy) <= maxDist) return b;
      }
    }
    return null;
  }

  _findResourceAt(wx, wy, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const r of this.resources.values()) {
      const d = Math.hypot(r.container.x - wx, r.container.y - wy);
      if (d <= bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  update(_time, delta) {
    const dtSec = Math.min(0.05, delta / 1000);
    this.vfx.update(dtSec);

    if (!this.active) return;

    // Smoothly interpolate all players and monsters
    for (const p of this.players.values()) p.update(dtSec);
    for (const m of this.monsters.values()) m.update(dtSec);

    // Update grid Build Preview under cursor
    const ptr = this.input.activePointer;
    const wp = this.cameras.main.getWorldPoint(ptr.x, ptr.y);
    if (this.buildPreview.activeType) {
      this.buildPreview.update(wp.x, wp.y, this._selfX(), this._selfY());
      this.hoverLabel.setVisible(false);
      this.hoverRangeCircle.setVisible(false);
    } else if (window.PW_APP && !window.PW_APP.isModalBlockingCanvas()) {
      this._updateHoverInspection(wp.x, wp.y);

      // Hold Left-Click for smooth auto-gather / auto-attack
      const nowMs = performance.now();
      if (ptr.leftButtonDown() && nowMs - this.lastHoldActionAt > 440) {
        const m = this._findNearestMonsterAt(wp.x, wp.y, 44);
        if (m) {
          this.lastHoldActionAt = nowMs;
          this._performAttack(wp.x, wp.y, m.uid);
        } else {
          const r = this._findResourceAt(wp.x, wp.y, 34);
          if (r) {
            this.lastHoldActionAt = nowMs;
            window.PW_APP.network.send('resource:gather', { nodeUid: r.uid }).then((res) => {
              if (res.ok) window.PW_APP.audio.playSfx('gather');
            });
          }
        }
      }
    } else {
      this.hoverLabel.setVisible(false);
      this.hoverRangeCircle.setVisible(false);
    }

    // Send movement input to server only when changed or every 100ms while moving
    const app = window.PW_APP;
    if (!app) return;

    let dx = 0;
    let dy = 0;
    let sprint = false;
    if (!this._isTyping() && !app.isModalBlockingCanvas()) {
      if (this.keys.a.isDown || this.keys.left.isDown) dx -= 1;
      if (this.keys.d.isDown || this.keys.right.isDown) dx += 1;
      if (this.keys.w.isDown || this.keys.up.isDown) dy -= 1;
      if (this.keys.s.isDown || this.keys.down.isDown) dy += 1;
      sprint = this.keys.shift.isDown;
    }

    const now = performance.now();
    // Spawn crisp footstep dust puffs when sprinting!
    if (sprint && (dx !== 0 || dy !== 0) && now - this.lastDustAt > 150) {
      this.lastDustAt = now;
      this.vfx.spawnFootDust(this._selfX(), this._selfY());
    }

    const sig = `${dx},${dy},${sprint ? 1 : 0}`;
    if (sig !== this.lastInputSent || ((dx !== 0 || dy !== 0) && now - this.lastInputAt > 120)) {
      this.lastInputSent = sig;
      this.lastInputAt = now;
      app.network.sendFast('player:input', { dx, dy, sprint });
    }
  }

  _updateHoverInspection(wx, wy) {
    const monster = this._findNearestMonsterAt(wx, wy, 40);
    if (monster) {
      this.hoverRangeCircle.setVisible(false);
      this.hoverLabel
        .setText(`${monster.label.text} — Click to Attack`)
        .setPosition(monster.container.x, monster.container.y - (monster.isBoss ? 54 : 36))
        .setVisible(true);
      return;
    }

    const bld = this._findBuildingAt(wx, wy, 24);
    if (bld) {
      const b = bld.data;
      const hint = b.type === 'farm_plot' && b.state?.ready ? 'Click to Harvest!' : 'Click to Inspect / Upgrade';
      this.hoverLabel
        .setText(`${b.name} Lv.${b.level} (${b.hp}/${b.maxHp}) • ${hint}`)
        .setPosition(b.x, b.y - 26)
        .setVisible(true);

      const def = window.PW_APP?.network.catalog?.buildings?.[b.type];
      if (b.isTower && def?.range) {
        const effRange = Math.round(def.range * (1 + (b.level - 1) * 0.08));
        this.hoverRangeCircle.setPosition(b.x, b.y).setRadius(effRange).setVisible(true);
      } else {
        this.hoverRangeCircle.setVisible(false);
      }
      return;
    }

    const res = this._findResourceAt(wx, wy, 30);
    if (res) {
      this.hoverRangeCircle.setVisible(false);
      this.hoverLabel
        .setText(`${res.data.name} (${res.data.hp}/${res.data.maxHp}) • Hold Click / E`)
        .setPosition(res.data.x, res.data.y - 26)
        .setVisible(true);
      return;
    }

    this.hoverLabel.setVisible(false);
    this.hoverRangeCircle.setVisible(false);
  }
}
