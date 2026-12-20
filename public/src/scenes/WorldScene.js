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
    this.landmarks = new Map();
    this.lootDrops = new Map();
    this.lastInputSent = '';
    this.lastInputAt = 0;
    this.currentBiome = 'green_forest';
  }

  create() {
    this.cameras.main.setBackgroundColor('#101720');
    this.cameras.main.setBounds(0, 0, WORLD_PIXEL_SIZE, WORLD_PIXEL_SIZE);
    this.cameras.main.setZoom(1.25);

    this.chunkRenderer = new ChunkRenderer(this);
    this.vfx = new VFXSystem(this);
    this.vfx.setPostFXEnabled(window.PW_APP?.settings?.enablePostFX !== false);
    this.buildPreview = new BuildPreview(this);
    this.inspectRangeGraphics = this.add.graphics().setDepth(12);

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
      f: Phaser.Input.Keyboard.KeyCodes.F,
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

      // 3B. Check clicked 128x128 Titan Landmark -> Commune for Blessing & Relics!
      const clickedLandmark = this._findLandmarkAt(worldPoint.x, worldPoint.y, 58);
      if (clickedLandmark) {
        app.network.send('landmark:interact', { landmarkId: clickedLandmark.id }).then((res) => {
          if (res.ok) {
            app.audio.playSfx('levelup');
            app.ui.toast(res.message, 'success');
          } else if (res.error) {
            app.ui.toast(res.error, 'info');
          }
        });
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
      // Try communing with nearby ready Titan Landmark first, else ready farm, else resource, else water
      const nearLandmark = this._findLandmarkAt(this._selfX(), this._selfY(), 115);
      if (nearLandmark && nearLandmark.data.ready) {
        app.network.send('landmark:interact', { landmarkId: nearLandmark.id }).then((res) => {
          if (res.ok) {
            app.audio.playSfx('levelup');
            app.ui.toast(res.message, 'success');
          } else if (res.error) {
            app.ui.toast(res.error, 'info');
          }
        });
        return;
      }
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

    // Active Class Skill trigger (Space or F)
    const triggerSkill = () => {
      if (!this.active || this._isTyping() || window.PW_APP?.isModalBlockingCanvas()) return;
      this.triggerClassSkill();
    };
    this.input.keyboard.on('keydown-SPACE', triggerSkill);
    this.input.keyboard.on('keydown-F', triggerSkill);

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

  triggerClassSkill() {
    const app = window.PW_APP;
    if (!app || !this.active) return;
    app.audio.unlock();
    const ptr = this.input.activePointer;
    const wp = this.cameras.main.getWorldPoint(ptr.x, ptr.y);
    app.network.send('player:skill', { targetX: wp.x, targetY: wp.y }).then((res) => {
      if (res.ok) {
        if (res.message) app.ui.toast(res.message, 'success');
      } else if (res.error) {
        app.ui.toast(res.error, 'info');
      }
    });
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
        this.vfx.spawnExplosionRing(ev.x, ev.y, 24, 0x86efac);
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
      } else if (ev.projectileType === 'solar_beam') {
        this.vfx.spawnSolarBeam(ev.fromX, ev.fromY - 14, ev.toX, ev.toY, ev.beamTier || 0);
        window.PW_APP?.audio.playSfx('tower_magic');
      } else {
        this.vfx.spawnProjectile(ev.fromX, ev.fromY - 12, ev.toX, ev.toY, ev.projectileType, ev.splashRadius || 0);
        const sfxMap = {
          arrow: 'tower_arrow',
          bolt: 'tower_arrow',
          cannonball: 'tower_cannon',
          arcane: 'tower_magic',
          frost: 'tower_ice',
          fireball: 'tower_fire',
          venom: 'tower_ice'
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
      if (ev.kind === 'gather') this.vfx.spawnHitBurst(ev.x, ev.y, 0x86efac, 6);
      else if (ev.kind === 'crit') this.vfx.spawnHitBurst(ev.x, ev.y, 0xfde047, 10);
      else if (ev.kind === 'player_hurt') {
        this.vfx.spawnHitBurst(ev.x, ev.y, 0xef4444, 7);
        window.PW_APP?.audio.playSfx('hurt');
      }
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
      this.vfx.spawnSkillEffect(ev);
      window.PW_APP?.audio.playSfx('skill');
    });

    net.on('vfx:synergy', (ev) => {
      this.vfx.spawnSynergyText(ev.x, ev.y, ev.label, ev.kind);
      window.PW_APP?.audio.playSfx('synergy');
    });

    net.on('vfx:trap_trigger', (ev) => {
      this.vfx.spawnTrapEffect(ev.x, ev.y, ev.type);
      window.PW_APP?.audio.playSfx('trap');
    });

    net.on('vfx:landmark_blessing', (ev) => {
      this.vfx.spawnExplosionRing(ev.x, ev.y, 92, 0xfde047);
      this.vfx.spawnSynergyText(ev.x, ev.y - 34, `◈ ${ev.blessingName}!`, 'storm');
      window.PW_APP?.audio.playSfx('levelup');
    });

    net.on('world:raid_alert', (ev) => {
      window.PW_APP?.audio.playSfx('raid_alarm');
      const prefix = ev.isBloodMoon ? 'BLOOD MOON WAVE' : 'NIGHT WAVE';
      window.PW_APP?.ui.hud.showAnnouncement(
        `${prefix} #${ev.waveNumber}: ${ev.count} raiders incoming from the ${ev.direction}!`,
        ev.isBloodMoon ? 'danger' : 'warning'
      );
      window.PW_APP?.ui.hud.setRaidMarker(ev);
    });
  }

  showInspectRange(x, y, currRange, nextRange = 0, isSupport = false) {
    if (!this.inspectRangeGraphics) return;
    const g = this.inspectRangeGraphics;
    g.clear();
    if (!currRange || currRange <= 0) return;

    const mainCol = isSupport ? 0xfde047 : 0x38bdf8;
    // Current range translucent fill + solid crisp ring
    g.fillStyle(mainCol, 0.08);
    g.fillCircle(x, y, currRange);
    g.lineStyle(2, mainCol, 0.85);
    g.strokeCircle(x, y, currRange);

    // Next-level upgrade range preview (segmented golden ring!)
    if (nextRange > currRange + 2) {
      g.lineStyle(2, 0xfde047, 0.8);
      const segs = 36;
      for (let i = 0; i < segs; i += 2) {
        const a0 = (Math.PI * 2 * i) / segs;
        const a1 = (Math.PI * 2 * (i + 1)) / segs;
        g.beginPath();
        g.arc(x, y, nextRange, a0, a1);
        g.strokePath();
      }
    }
  }

  clearInspectRange() {
    this.inspectRangeGraphics?.clear();
  }

  resetWorld() {
    this.active = false;
    this.buildPreview.cancel();
    this.clearInspectRange();
    this.chunkRenderer.clearAll();
    for (const p of this.players.values()) p.destroy();
    for (const m of this.monsters.values()) m.destroy();
    for (const b of this.buildings.values()) b.destroy();
    for (const r of this.resources.values()) r.container.destroy();
    for (const lm of this.landmarks.values()) lm.container.destroy();
    for (const l of this.lootDrops.values()) l.destroy();
    this.players.clear();
    this.monsters.clear();
    this.buildings.clear();
    this.resources.clear();
    this.landmarks.clear();
    this.lootDrops.clear();
  }

  handleWorldInit(data) {
    this.resetWorld();
    this.active = true;
    this.selfPlayerId = data.selfPlayerId;

    this.vfx.setWeather(data.survival?.weather || 'clear');
    this.vfx.updateDayNight(data.survival?.timeOfDay ?? 0.3, data.survival?.isBloodMoon);

    for (const lm of data.landmarks || []) this._upsertLandmark(lm);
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
      this.vfx.updateDayNight(snap.survival.timeOfDay, snap.survival.isBloodMoon);
      this.vfx.setWeather(snap.survival.weather);
      window.PW_APP?.audio.setBloodMoon(Boolean(snap.survival.isBloodMoon));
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
        window.PW_APP?.ui.hud.showBiomeBanner(p.biome);
      }
    }
    for (const [id, sprite] of this.players.entries()) {
      if (!seenPlayers.has(id)) {
        sprite.destroy();
        this.players.delete(id);
      }
    }

    // Sync Titan Landmarks cooldown/ready indicators
    for (const lm of snap.landmarks || []) {
      this._upsertLandmark(lm);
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
      const sprite = this.add.image(0, node.type.includes('tree') ? -8 : 0, texKey).setOrigin(0.5, 0.55).setScale(0.5);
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
    const img = this.add.image(drop.x, drop.y, 'loot_bag').setScale(0.5).setDepth(18);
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

  _upsertLandmark(data) {
    let entry = this.landmarks.get(data.id);
    if (!entry) {
      const container = this.add.container(data.x, data.y);
      const texKey = this.textures.exists(data.id) ? data.id : 'landmark_titan_sword';
      const sprite = this.add.sprite(0, -14, texKey, 0).setOrigin(0.5, 0.55).setScale(0.75);
      sprite.setInteractive({ useHandCursor: true });
      if (this.anims.exists(`${texKey}_anim`)) sprite.play(`${texKey}_anim`);

      const title = this.add.text(0, -64, `◈ ${data.name}`, {
        fontFamily: '"Pixelify Sans", monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fde047',
        stroke: '#090b12',
        strokeThickness: 4
      }).setOrigin(0.5, 1);

      const hint = this.add.text(0, 34, '[E / CLICK] CLAIM TITAN BLESSING', {
        fontFamily: '"Pixelify Sans", monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#7dd3fc',
        backgroundColor: '#0b1222',
        padding: { x: 4, y: 2 }
      }).setOrigin(0.5, 0);

      container.add([sprite, title, hint]);
      container.setDepth(15 + Math.floor(data.y * 0.01));
      entry = { id: data.id, data, container, sprite, title, hint, lastHintText: '[E / CLICK] CLAIM TITAN BLESSING', lastReady: true };
      this.landmarks.set(data.id, entry);
    } else {
      entry.data = data;
    }

    // Dirty-check text updates so Phaser doesn't re-upload 5 font GPU textures 15x/sec!
    const nextText = data.ready
      ? '[E / CLICK] CLAIM TITAN BLESSING'
      : `RECHARGING (${Math.ceil((data.cooldownMs || 0) / 1000)}s)`;
    if (entry.lastHintText !== nextText) {
      entry.lastHintText = nextText;
      entry.hint.setText(nextText);
    }
    if (entry.lastReady !== Boolean(data.ready)) {
      entry.lastReady = Boolean(data.ready);
      if (data.ready) {
        entry.hint.setColor('#7dd3fc');
        entry.sprite.clearTint();
      } else {
        entry.hint.setColor('#94a3b8');
        entry.sprite.setTint(0x94a3b8);
      }
    }
  }

  _findLandmarkAt(wx, wy, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const lm of this.landmarks.values()) {
      const d = Math.hypot(lm.container.x - wx, lm.container.y - wy);
      if (d <= bestD) {
        bestD = d;
        best = lm;
      }
    }
    return best;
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

    // Smoothly interpolate visible/nearby players and monsters (viewport-culled!)
    const cam = this.cameras.main;
    const viewMinX = cam.scrollX - 240;
    const viewMaxX = cam.scrollX + cam.width + 240;
    const viewMinY = cam.scrollY - 240;
    const viewMaxY = cam.scrollY + cam.height + 240;

    for (const p of this.players.values()) p.update(dtSec);
    for (const m of this.monsters.values()) {
      const onScreen = m.targetX >= viewMinX && m.targetX <= viewMaxX && m.targetY >= viewMinY && m.targetY <= viewMaxY;
      m.container.setVisible(onScreen);
      if (onScreen) {
        m.update(dtSec);
      } else {
        m.container.x = m.targetX;
        m.container.y = m.targetY;
      }
    }

    // Update dynamic Night & Blood Moon lighting ONLY when night/twilight is active!
    const tod = this.vfx.timeOfDay;
    if (tod >= 0.65 || tod < 0.28) {
      const lights = [];
      for (const p of this.players.values()) {
        lights.push({ x: p.container.x, y: p.container.y, radius: 135, tint: 'rgba(255,214,140,0.09)', flicker: false });
      }
      const lightMeta = {
        base_core: { radius: 240, tint: 'rgba(56,189,248,0.16)', flicker: true },
        campfire: { radius: 205, tint: 'rgba(255,155,60,0.18)', flicker: true },
        torch: { radius: 190, tint: 'rgba(255,175,70,0.15)', flicker: true },
        fire_tower: { radius: 165, tint: 'rgba(249,115,22,0.14)', flicker: true },
        magic_tower: { radius: 145, tint: 'rgba(168,85,247,0.14)', flicker: false },
        ice_tower: { radius: 130, tint: 'rgba(56,189,248,0.12)', flicker: false },
        tesla_tower: { radius: 155, tint: 'rgba(56,189,248,0.15)', flicker: true },
        venom_tower: { radius: 120, tint: 'rgba(132,204,22,0.12)', flicker: true },
        aura_tower: { radius: 180, tint: 'rgba(253,224,71,0.16)', flicker: true },
        solar_tower: { radius: 220, tint: 'rgba(251,191,36,0.18)', flicker: true }
      };
      for (const b of this.buildings.values()) {
        const lm = lightMeta[b.data.type];
        if (lm && b.container.x >= viewMinX && b.container.x <= viewMaxX && b.container.y >= viewMinY && b.container.y <= viewMaxY) {
          lights.push({ x: b.container.x, y: b.container.y, radius: lm.radius, tint: lm.tint, flicker: lm.flicker });
        }
      }
      for (const tlm of this.landmarks.values()) {
        if (tlm.container.x >= viewMinX && tlm.container.x <= viewMaxX && tlm.container.y >= viewMinY && tlm.container.y <= viewMaxY) {
          lights.push({
            x: tlm.container.x,
            y: tlm.container.y,
            radius: tlm.data.ready ? 210 : 115,
            tint: tlm.data.ready ? 'rgba(253,224,71,0.16)' : 'rgba(148,163,184,0.08)',
            flicker: true
          });
        }
      }
      this.vfx.updateLighting(cam, lights, dtSec);
    } else {
      this.vfx.lightOverlay.setVisible(false);
    }

    // Update grid Build Preview under cursor
    if (this.buildPreview.activeType) {
      const ptr = this.input.activePointer;
      const wp = this.cameras.main.getWorldPoint(ptr.x, ptr.y);
      this.buildPreview.update(wp.x, wp.y, this._selfX(), this._selfY());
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

    const sig = `${dx},${dy},${sprint ? 1 : 0}`;
    const now = performance.now();
    if (sig !== this.lastInputSent || ((dx !== 0 || dy !== 0) && now - this.lastInputAt > 120)) {
      this.lastInputSent = sig;
      this.lastInputAt = now;
      app.network.sendFast('player:input', { dx, dy, sprint });
    }
  }
}
