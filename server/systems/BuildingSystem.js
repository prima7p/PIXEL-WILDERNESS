const crypto = require('crypto');
const BUILDINGS = require('../config/buildings');
const ITEMS = require('../config/items');
const { TILE_SIZE, WORLD_TILES, TILES, PLAYER_DEFAULTS, CHARACTER_CLASSES } = require('../config/gameConfig');

/**
 * Grid-based Base Building system with validation, rotation, permissions,
 * upgrades, repairs, storage chests, and farm crop harvesting.
 */
class BuildingSystem {
  constructor(worldManager) {
    this.world = worldManager;
    this.buildings = new Map(); // uid -> building object
    this.gridIndex = new Map(); // "layer:gx,gy" -> uid
  }

  loadFromDatabase() {
    const saved = this.world.repo.loadBuildings(this.world.worldId);
    for (const row of saved) {
      const def = BUILDINGS[row.type];
      if (!def) continue;
      const b = {
        uid: row.uid,
        type: row.type,
        name: def.name,
        isTower: Boolean(def.isTower),
        ownerPlayerId: row.ownerPlayerId,
        gridX: row.gridX,
        gridY: row.gridY,
        x: row.gridX * TILE_SIZE + TILE_SIZE / 2,
        y: row.gridY * TILE_SIZE + TILE_SIZE / 2,
        rotation: row.rotation || 0,
        level: row.level || 1,
        hp: row.hp,
        maxHp: row.maxHp,
        storage: Array.isArray(row.storage) ? row.storage : [],
        state: row.state || {},
        targetMode: row.targetMode || 'nearest',
        kills: row.kills || 0,
        totalDamage: row.totalDamage || 0,
        lastFireAt: 0,
        lastTrapTriggerAt: 0,
        overdriveUntil: 0
      };
      this.buildings.set(b.uid, b);
      this.gridIndex.set(this._slotKey(b.type, b.gridX, b.gridY), b.uid);
    }
  }

  getBaseCore() {
    for (const b of this.buildings.values()) {
      if (b.type === 'base_core' && b.hp > 0) return b;
    }
    return null;
  }

  getCoreTowerDamageMultiplier() {
    const core = this.getBaseCore();
    if (!core) return 1.0;
    return 1 + Math.max(0, (core.level || 1) - 1) * 0.08;
  }

  _layerFor(type) {
    if (type === 'floor') return 'floor';
    if (type === 'roof') return 'roof';
    if (BUILDINGS[type]?.isTrap) return 'trap';
    return 'main';
  }

  _slotKey(type, gx, gy) {
    return `${this._layerFor(type)}:${gx},${gy}`;
  }

  canPlaceAt(type, gx, gy) {
    const def = BUILDINGS[type];
    if (!def) return { ok: false, error: 'Unknown building type.' };
    if (!Number.isInteger(gx) || !Number.isInteger(gy)) return { ok: false, error: 'Invalid grid coordinates.' };
    if (gx < 2 || gy < 2 || gx >= WORLD_TILES - 2 || gy >= WORLD_TILES - 2) {
      return { ok: false, error: 'Cannot build at world border.' };
    }

    const tile = this.world.generator.getTileAt(gx, gy);
    if (tile === TILES.WATER || tile === TILES.OASIS_WATER || tile === TILES.DUNGEON_WALL || tile === TILES.SWAMP_POISON) {
      return { ok: false, error: 'Cannot build on water, poison, or solid walls.' };
    }

    if (type === 'base_core' && this.getBaseCore()) {
      return { ok: false, error: 'A Sanctuary Core already exists in this world.' };
    }

    const key = this._slotKey(type, gx, gy);
    if (this.gridIndex.has(key)) {
      return { ok: false, error: 'A structure already occupies this grid tile.' };
    }

    // Prevent overlapping an active non-depleted resource node on main layer
    if (this._layerFor(type) === 'main') {
      const node = this.world.resourceSystem.nodes.get(`res_${gx}_${gy}`);
      if (node && !node.depleted) {
        return { ok: false, error: 'Clear the resource node here before building.' };
      }
    }

    return { ok: true };
  }

  placeBuilding(player, { type, gridX, gridY, rotation = 0 }, now) {
    if (!player.alive) return { ok: false, error: 'Cannot build while defeated.' };
    const def = BUILDINGS[type];
    if (!def) return { ok: false, error: 'Unknown building type.' };

    const check = this.canPlaceAt(type, gridX, gridY);
    if (!check.ok) return check;

    const worldX = gridX * TILE_SIZE + TILE_SIZE / 2;
    const worldY = gridY * TILE_SIZE + TILE_SIZE / 2;
    const dist = Math.hypot(player.x - worldX, player.y - worldY);
    if (dist > PLAYER_DEFAULTS.BUILD_RANGE + 32) {
      return { ok: false, error: 'Too far away to place this structure.' };
    }

    // Consume either a crafted building/tower item from inventory OR raw resource cost (skipped in GM Free Build!)
    const inv = this.world.inventorySystem;
    let paid = Boolean(player.gm?.freeBuild);
    if (!paid && inv.countItem(player, type) >= 1) {
      inv.removeItem(player, type, 1);
      paid = true;
    } else if (!paid && inv.hasItems(player, def.cost)) {
      inv.consumeItems(player, def.cost);
      paid = true;
    }

    if (!paid) {
      return { ok: false, error: `Not enough resources to build ${def.name}.` };
    }

    const cls = CHARACTER_CLASSES[player.characterClass] || CHARACTER_CLASSES.ranger;
    const masonryRank = Number(player.stats?.perks?.fortified_masonry) || 0;
    const hpMult = (cls.buildHpMult || 1.0) * (1 + masonryRank * 0.25);
    const maxHp = Math.round(def.maxHp * hpMult);
    const cleanRot = [0, 90, 180, 270].includes(Number(rotation)) ? Number(rotation) : 0;

    const building = {
      uid: `bld_${crypto.randomBytes(6).toString('hex')}`,
      type,
      name: def.name,
      isTower: Boolean(def.isTower),
      ownerPlayerId: player.id,
      ownerName: player.name,
      gridX,
      gridY,
      x: worldX,
      y: worldY,
      rotation: cleanRot,
      level: 1,
      hp: maxHp,
      maxHp,
      storage: def.storageSlots ? new Array(def.storageSlots).fill(null) : [],
      state: type === 'farm_plot' ? { readyAt: now + (def.harvestIntervalMs || 35000), ready: false } : {},
      targetMode: 'nearest',
      kills: 0,
      totalDamage: 0,
      lastFireAt: 0,
      lastTrapTriggerAt: 0,
      overdriveUntil: 0
    };

    this.buildings.set(building.uid, building);
    this.gridIndex.set(this._slotKey(type, gridX, gridY), building.uid);
    this.world.repo.saveBuilding(this.world.worldId, building);

    player.actionAnim = 'build';
    player.actionAnimUntil = now + 350;
    player.stats.built = (player.stats.built || 0) + 1;

    this.world.questSystem.recordBuild(player, def);
    this.world.combatSystem.awardXp(player, def.isCore ? 35 : def.isTower ? 22 : 10);
    this.world.emitPlayerInventory(player);
    this.world.emitRoomEvent('building:placed', this.serialize(building));
    if (def.isCore) {
      this.world.emitRoomEvent('world:announcement', {
        text: `${player.name} established the Sanctuary Core! Defend it through Night & Blood Moon raids!`,
        type: 'success'
      });
    }
    this.world.savePlayerAsync(player);

    return { ok: true, building: this.serialize(building), message: `Built ${def.name}!` };
  }

  upgradeBuilding(player, uid) {
    if (!player.alive) return { ok: false, error: 'Cannot upgrade while defeated.' };
    const b = this.buildings.get(uid);
    if (!b) return { ok: false, error: 'Building not found.' };
    const def = BUILDINGS[b.type];
    if (!def) return { ok: false, error: 'Invalid building.' };
    if (b.level >= (def.maxLevel || 5)) {
      return { ok: false, error: `${def.name} is already at max level (${def.maxLevel}).` };
    }

    // Scale upgrade cost gently by current level
    const cost = {};
    for (const [itemId, qty] of Object.entries(def.upgradeCost || def.cost)) {
      cost[itemId] = Math.ceil(qty * (1 + (b.level - 1) * 0.5));
    }

    const inv = this.world.inventorySystem;
    if (!player.gm?.freeBuild) {
      if (!inv.hasItems(player, cost)) {
        return { ok: false, error: 'Not enough resources to upgrade.' };
      }
      inv.consumeItems(player, cost);
    }

    b.level += 1;
    const hpGain = Math.round(def.maxHp * 0.35);
    b.maxHp += hpGain;
    b.hp = b.maxHp;

    this.world.repo.saveBuilding(this.world.worldId, b);
    if (b.isTower && b.level >= 2) {
      this.world.questSystem.unlockAchievement(player, 'tower_commander');
    }

    this.world.emitPlayerInventory(player);
    this.world.emitRoomEvent('building:updated', this.serialize(b));
    this.world.savePlayerAsync(player);

    return { ok: true, building: this.serialize(b), message: `Upgraded ${def.name} to Lv.${b.level}!` };
  }

  repairBuilding(player, uid) {
    const b = this.buildings.get(uid);
    if (!b) return { ok: false, error: 'Building not found.' };
    if (b.hp >= b.maxHp) return { ok: false, error: 'Structure is already at full health.' };

    const inv = this.world.inventorySystem;
    const cost = b.type.includes('stone') || b.isTower ? { stone: 2 } : { wood: 2 };
    if (!inv.hasItems(player, cost)) {
      return { ok: false, error: 'Need 2 Wood/Stone to repair.' };
    }
    inv.consumeItems(player, cost);
    b.hp = b.maxHp;

    this.world.repo.saveBuilding(this.world.worldId, b);
    this.world.emitPlayerInventory(player);
    this.world.emitRoomEvent('building:updated', this.serialize(b));
    return { ok: true, message: `Repaired ${b.name}!` };
  }

  setTowerTargetMode(player, uid, mode) {
    const b = this.buildings.get(uid);
    if (!b || !b.isTower) return { ok: false, error: 'Tower not found.' };
    if (!['nearest', 'lowest_hp', 'strongest'].includes(mode)) {
      return { ok: false, error: 'Invalid targeting mode.' };
    }
    b.targetMode = mode;
    this.world.repo.saveBuilding(this.world.worldId, b);
    this.world.emitRoomEvent('building:updated', this.serialize(b));
    return { ok: true };
  }

  demolishBuilding(player, uid, isRoomHost = false) {
    const b = this.buildings.get(uid);
    if (!b) return { ok: false, error: 'Building not found.' };
    if (b.ownerPlayerId && b.ownerPlayerId !== player.id && !isRoomHost) {
      return { ok: false, error: 'Only the owner or room host can demolish this structure.' };
    }

    // Refund 50% of base resources
    const def = BUILDINGS[b.type];
    if (def?.cost) {
      for (const [itemId, qty] of Object.entries(def.cost)) {
        const refund = Math.max(1, Math.floor(qty * 0.5));
        this.world.inventorySystem.addItem(player, itemId, refund);
      }
    }

    this._removeBuildingInternal(b);
    this.world.emitPlayerInventory(player);
    return { ok: true, message: `Demolished ${b.name} (50% materials refunded).` };
  }

  damageBuilding(building, damage) {
    building.hp = Math.max(0, building.hp - damage);
    this.world.emitRoomEvent('vfx:hit', {
      x: building.x,
      y: building.y,
      amount: Math.round(damage),
      kind: 'building'
    });
    if (building.hp <= 0) {
      const isCore = building.type === 'base_core';
      this._removeBuildingInternal(building);
      this.world.emitRoomEvent('world:announcement', {
        text: isCore
          ? `SANCTUARY CORE SHATTERED! Regroup and rebuild it to restore your base defense aura!`
          : `${building.name} was destroyed by monsters!`,
        type: 'danger'
      });
    } else {
      this.world.emitRoomEvent('building:updated', this.serialize(building));
    }
  }

  _removeBuildingInternal(b) {
    this.buildings.delete(b.uid);
    this.gridIndex.delete(this._slotKey(b.type, b.gridX, b.gridY));
    this.world.repo.deleteBuilding(b.uid);
    this.world.emitRoomEvent('building:removed', { uid: b.uid, x: b.x, y: b.y });
  }

  // === STORAGE CHEST OPERATIONS ===
  transferStorage(player, { buildingUid, direction, slotIndex, itemId, quantity = 1 }) {
    const b = this.buildings.get(buildingUid);
    if (!b || b.type !== 'storage_chest') return { ok: false, error: 'Storage chest not found.' };
    const dist = Math.hypot(player.x - b.x, player.y - b.y);
    if (dist > 140) return { ok: false, error: 'Move closer to the Storage Chest.' };

    const qty = Math.max(1, Math.floor(Number(quantity) || 1));
    const inv = this.world.inventorySystem;

    if (direction === 'deposit') {
      const slot = player.inventory.slots[slotIndex];
      if (!slot || slot.quantity <= 0) return { ok: false, error: 'Invalid player slot.' };
      const moveQty = Math.min(slot.quantity, qty);
      const added = this._addToChest(b, slot.itemId, moveQty);
      if (added <= 0) return { ok: false, error: 'Storage Chest is full.' };
      slot.quantity -= added;
      if (slot.quantity <= 0) player.inventory.slots[slotIndex] = null;
    } else if (direction === 'withdraw') {
      const cSlot = b.storage[slotIndex];
      if (!cSlot || cSlot.quantity <= 0) return { ok: false, error: 'Empty chest slot.' };
      const moveQty = Math.min(cSlot.quantity, qty);
      const added = inv.addItem(player, cSlot.itemId, moveQty);
      if (added <= 0) return { ok: false, error: 'Your inventory is full.' };
      cSlot.quantity -= added;
      if (cSlot.quantity <= 0) b.storage[slotIndex] = null;
    } else {
      return { ok: false, error: 'Invalid transfer direction.' };
    }

    this.world.repo.saveBuilding(this.world.worldId, b);
    this.world.emitPlayerInventory(player);
    this.world.emitRoomEvent('building:updated', this.serialize(b));
    this.world.savePlayerAsync(player);
    return { ok: true, storage: b.storage };
  }

  _addToChest(b, itemId, qty) {
    const def = ITEMS[itemId];
    const maxStack = def?.maxStack || 1;
    let remaining = qty;
    for (let i = 0; i < b.storage.length && remaining > 0; i++) {
      const s = b.storage[i];
      if (s && s.itemId === itemId && s.quantity < maxStack) {
        const add = Math.min(maxStack - s.quantity, remaining);
        s.quantity += add;
        remaining -= add;
      }
    }
    for (let i = 0; i < b.storage.length && remaining > 0; i++) {
      if (!b.storage[i]) {
        const add = Math.min(maxStack, remaining);
        b.storage[i] = { itemId, quantity: add };
        remaining -= add;
      }
    }
    return qty - remaining;
  }

  // === FARM PLOT HARVESTING ===
  harvestFarm(player, buildingUid, now) {
    const b = this.buildings.get(buildingUid);
    if (!b || b.type !== 'farm_plot') return { ok: false, error: 'Farm plot not found.' };
    if (!b.state?.ready) return { ok: false, error: 'Crops are still growing.' };
    const dist = Math.hypot(player.x - b.x, player.y - b.y);
    if (dist > 110) return { ok: false, error: 'Move closer to harvest.' };

    const yieldQty = 2 + b.level;
    this.world.inventorySystem.addItem(player, 'berries', yieldQty);
    b.state.ready = false;
    b.state.readyAt = now + Math.max(15000, (BUILDINGS.farm_plot.harvestIntervalMs || 35000) - (b.level - 1) * 5000);
    this.world.repo.saveBuilding(this.world.worldId, b);
    this.world.emitPlayerInventory(player);
    this.world.emitRoomEvent('building:updated', this.serialize(b));
    return { ok: true, message: `Harvested ${yieldQty}x Wild Berries!` };
  }

  update(now) {
    const monsters = this.world.monsterSystem?.monsters;
    for (const b of Array.from(this.buildings.values())) {
      if (b.type === 'farm_plot' && b.state && !b.state.ready && now >= (b.state.readyAt || 0)) {
        b.state.ready = true;
        this.world.emitRoomEvent('building:updated', this.serialize(b));
      }

      // Floor Traps (Spike Trap & Slime Tar Trap) trigger when monsters step over them
      const def = BUILDINGS[b.type];
      if (def?.isTrap && b.hp > 0 && monsters && monsters.size > 0) {
        if (now - (b.lastTrapTriggerAt || 0) < (def.trapCooldownMs || 800)) continue;
        const hits = [];
        for (const m of monsters.values()) {
          if (m.hp <= 0) continue;
          if (Math.hypot(m.x - b.x, m.y - b.y) <= 28) {
            hits.push(m);
          }
        }
        if (hits.length === 0) continue;
        b.lastTrapTriggerAt = now;

        const ownerPlayer = this.world.players.get(b.ownerPlayerId) || null;
        for (const m of hits) {
          if (def.trapDamage) {
            const dmg = Math.round(def.trapDamage * (1 + (b.level - 1) * 0.3));
            this.world.monsterSystem.damageMonster(m, dmg, ownerPlayer, now, 'trap');
          }
          if (def.trapSlowFactor) {
            const slowMs = Math.round((def.trapSlowMs || 2800) * (1 + (b.level - 1) * 0.15));
            m.slowFactor = Math.max(m.slowFactor || 0, def.trapSlowFactor);
            m.slowUntil = Math.max(m.slowUntil || 0, now + slowMs);
          }
        }

        this.world.emitRoomEvent('vfx:trap_trigger', {
          uid: b.uid,
          type: b.type,
          x: b.x,
          y: b.y
        });

        // Light durability wear per activation
        b.hp = Math.max(0, b.hp - 5);
        if (b.hp <= 0) {
          this._removeBuildingInternal(b);
        } else {
          this.world.emitRoomEvent('building:updated', this.serialize(b));
        }
      }
    }
  }

  isBlockedForEntity(px, py, isPlayer = false) {
    const gx = Math.floor(px / TILE_SIZE);
    const gy = Math.floor(py / TILE_SIZE);
    const uid = this.gridIndex.get(`main:${gx},${gy}`);
    if (!uid) return false;
    const b = this.buildings.get(uid);
    if (!b) return false;
    const def = BUILDINGS[b.type];
    if (!def || !def.solid) return false;
    if (isPlayer && def.passableByPlayers) return false;
    return true;
  }

  getAllSerialized() {
    const list = [];
    for (const b of this.buildings.values()) list.push(this.serialize(b));
    return list;
  }

  serialize(b) {
    return {
      uid: b.uid,
      type: b.type,
      name: b.name,
      isTower: b.isTower,
      isTrap: Boolean(BUILDINGS[b.type]?.isTrap),
      isCore: Boolean(BUILDINGS[b.type]?.isCore),
      ownerPlayerId: b.ownerPlayerId,
      ownerName: b.ownerName || null,
      gridX: b.gridX,
      gridY: b.gridY,
      x: b.x,
      y: b.y,
      rotation: b.rotation,
      level: b.level,
      hp: Math.round(b.hp),
      maxHp: Math.round(b.maxHp),
      targetMode: b.targetMode,
      kills: b.kills || 0,
      overdriveActive: Boolean(b.overdriveUntil && b.overdriveUntil > Date.now()),
      storage: b.type === 'storage_chest' ? b.storage : undefined,
      state: b.state
    };
  }
}

module.exports = BuildingSystem;
