const {
  TILE_SIZE,
  CHUNK_TILES,
  WORLD_CHUNKS,
  WORLD_PIXEL_SIZE,
  SOLID_TILES,
  CHARACTER_CLASSES,
  PLAYER_DEFAULTS
} = require('../config/gameConfig');
const env = require('../config/env');

const WorldGenerator = require('../systems/WorldGenerator');
const SurvivalSystem = require('../systems/SurvivalSystem');
const ResourceSystem = require('../systems/ResourceSystem');
const InventorySystem = require('../systems/InventorySystem');
const CraftingSystem = require('../systems/CraftingSystem');
const BuildingSystem = require('../systems/BuildingSystem');
const TowerSystem = require('../systems/TowerSystem');
const MonsterSystem = require('../systems/MonsterSystem');
const CombatSystem = require('../systems/CombatSystem');
const QuestSystem = require('../systems/QuestSystem');

/**
 * Authoritative World Simulation Manager for a single Room.
 * Runs the server game loop, validates all player actions, streams chunks,
 * broadcasts snapshots, and persists state to SQLite.
 */
class WorldManager {
  constructor({ roomCode, worldRow, settings, repo, io }) {
    this.roomCode = roomCode;
    this.worldRow = worldRow;
    this.worldId = worldRow.id;
    this.seed = worldRow.seed;
    this.settings = {
      difficulty: settings?.difficulty || worldRow.difficulty || 'normal',
      dayLengthSec: Number(settings?.dayLengthSec) || env.DEFAULT_DAY_LENGTH_SEC
    };
    this.repo = repo;
    this.io = io;

    this.players = new Map(); // playerId -> active player state
    this.socketToPlayerId = new Map(); // socketId -> playerId
    this.loadedChunks = new Map(); // "cx,cy" -> chunk object

    // Instantiate modular game systems
    this.generator = new WorldGenerator(this.seed);
    this.overviewMap = this.generator.getOverviewMap();
    this.survivalSystem = new SurvivalSystem(this);
    this.resourceSystem = new ResourceSystem(this);
    this.inventorySystem = new InventorySystem(this);
    this.craftingSystem = new CraftingSystem(this);
    this.buildingSystem = new BuildingSystem(this);
    this.towerSystem = new TowerSystem(this);
    this.monsterSystem = new MonsterSystem(this);
    this.combatSystem = new CombatSystem(this);
    this.questSystem = new QuestSystem(this);

    // Preload starting center chunks (3x3 around spawn)
    const centerChunk = Math.floor(WORLD_CHUNKS / 2);
    for (let cy = centerChunk - 1; cy <= centerChunk + 1; cy++) {
      for (let cx = centerChunk - 1; cx <= centerChunk + 1; cx++) {
        this.getOrGenerateChunk(cx, cy);
      }
    }

    this.buildingSystem.loadFromDatabase();
    this.monsterSystem.initializeBossesAndSpawns();

    this.tickTimer = null;
    this.snapshotTimer = null;
    this.saveTimer = null;
    this.lastTickTime = Date.now();
  }

  start() {
    if (this.tickTimer) return;
    this.lastTickTime = Date.now();

    const tickMs = Math.round(1000 / env.TICK_RATE);
    const snapMs = Math.round(1000 / env.SNAPSHOT_RATE);

    this.tickTimer = setInterval(() => this.tick(), tickMs);
    this.snapshotTimer = setInterval(() => this.broadcastSnapshot(), snapMs);
    this.saveTimer = setInterval(() => this.saveWorldState(), 20000);
  }

  stop() {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.snapshotTimer) clearInterval(this.snapshotTimer);
    if (this.saveTimer) clearInterval(this.saveTimer);
    this.tickTimer = null;
    this.snapshotTimer = null;
    this.saveTimer = null;
    this.saveWorldState();
  }

  addPlayer(user, socket, customization = {}) {
    const dbPlayer = this.repo.getOrCreatePlayer(user.id, {
      name: customization.displayName || user.username,
      characterClass: customization.characterClass || 'ranger',
      skinColor: customization.skinColor || 'emerald'
    });

    // Apply updated customization if chosen in Lobby
    if (customization.displayName && customization.displayName.length >= 2) {
      dbPlayer.name = customization.displayName.slice(0, 20);
    }
    if (customization.characterClass && CHARACTER_CLASSES[customization.characterClass]) {
      dbPlayer.characterClass = customization.characterClass;
    }
    if (customization.skinColor) {
      dbPlayer.skinColor = customization.skinColor;
    }

    // Reconnect case: reuse active in-memory player without duplicating entity!
    if (this.players.has(dbPlayer.id)) {
      const existing = this.players.get(dbPlayer.id);
      if (existing.socketId) {
        this.socketToPlayerId.delete(existing.socketId);
      }
      existing.socketId = socket.id;
      existing.connected = true;
      existing.sentChunks = new Set();
      this.socketToPlayerId.set(socket.id, existing.id);
      this.sendFullStateToPlayer(existing);
      return existing;
    }

    const inventory = this.repo.loadInventory(dbPlayer.id);
    const spawnCenter = WORLD_PIXEL_SIZE / 2;
    const isSameWorld = dbPlayer.worldId === this.worldId;

    const player = {
      id: dbPlayer.id,
      userId: user.id,
      socketId: socket.id,
      connected: true,
      name: dbPlayer.name,
      characterClass: dbPlayer.characterClass,
      skinColor: dbPlayer.skinColor,
      level: dbPlayer.level,
      xp: dbPlayer.xp,
      hp: dbPlayer.hp > 0 ? dbPlayer.hp : PLAYER_DEFAULTS.BASE_MAX_HP,
      maxHp: dbPlayer.maxHp || PLAYER_DEFAULTS.BASE_MAX_HP,
      stamina: dbPlayer.stamina ?? 100,
      maxStamina: PLAYER_DEFAULTS.BASE_MAX_STAMINA,
      hunger: dbPlayer.hunger ?? 100,
      maxHunger: PLAYER_DEFAULTS.BASE_MAX_HUNGER,
      thirst: dbPlayer.thirst ?? 100,
      maxThirst: PLAYER_DEFAULTS.BASE_MAX_THIRST,
      temperature: dbPlayer.temperature ?? 21,
      x: isSameWorld ? dbPlayer.x : spawnCenter + (Math.random() - 0.5) * 80,
      y: isSameWorld ? dbPlayer.y : spawnCenter + (Math.random() - 0.5) * 80,
      worldId: this.worldId,
      equipment: dbPlayer.equipment || { weapon: null, armor: null, tool: null },
      stats: dbPlayer.stats || { kills: 0, bossesKilled: 0, built: 0, visitedBiomes: ['green_forest'] },
      inventory,
      alive: true,
      respawnAt: 0,
      facing: 'down',
      input: { dx: 0, dy: 0, sprint: false },
      isMoving: false,
      isSprinting: false,
      actionAnim: 'idle',
      actionAnimUntil: 0,
      anim: 'idle',
      currentBiome: 'green_forest',
      poisonUntil: 0,
      lastAttackAt: 0,
      lastGatherAt: 0,
      sentChunks: new Set()
    };

    // Ensure spawn position is never inside solid water/wall
    if (this._isBlockedForPlayer(player.x, player.y)) {
      player.x = spawnCenter;
      player.y = spawnCenter;
    }

    this.inventorySystem.recalculatePlayerDerivedStats(player);
    this.questSystem.loadForPlayer(player);

    this.players.set(player.id, player);
    this.socketToPlayerId.set(socket.id, player.id);

    this.savePlayerAsync(player);
    this.sendFullStateToPlayer(player);
    return player;
  }

  removePlayerBySocket(socketId) {
    const playerId = this.socketToPlayerId.get(socketId);
    if (!playerId) return null;
    this.socketToPlayerId.delete(socketId);

    const player = this.players.get(playerId);
    if (player) {
      this.savePlayerAsync(player);
      this.players.delete(playerId);
      this.emitRoomEvent('player:left', { playerId: player.id, name: player.name });
    }
    return player;
  }

  getPlayerBySocket(socketId) {
    const id = this.socketToPlayerId.get(socketId);
    return id ? this.players.get(id) : null;
  }

  setPlayerInput(player, input) {
    if (!player) return;
    let dx = Number(input?.dx) || 0;
    let dy = Number(input?.dy) || 0;
    // Clamp input vector to unit length server-side (anti-speed-hack!)
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    player.input = {
      dx,
      dy,
      sprint: Boolean(input?.sprint)
    };
    if (input?.facing && ['up', 'down', 'left', 'right'].includes(input.facing)) {
      player.facing = input.facing;
    }
  }

  /**
   * Authoritative position verification if a client sends a direct move step:
   * rejects speed exceeding allowed movement envelope.
   */
  validateMovementSpeed(player, targetX, targetY, dtSec) {
    const cls = CHARACTER_CLASSES[player.characterClass] || CHARACTER_CLASSES.ranger;
    const maxSpeed =
      PLAYER_DEFAULTS.BASE_SPEED *
      (cls.speedMult || 1) *
      PLAYER_DEFAULTS.SPRINT_MULTIPLIER *
      PLAYER_DEFAULTS.ANTI_CHEAT_SPEED_TOLERANCE;
    const dist = Math.hypot(targetX - player.x, targetY - player.y);
    const maxDist = maxSpeed * Math.max(0.05, dtSec);
    return dist <= maxDist;
  }

  tick() {
    const now = Date.now();
    const dtSec = Math.min(0.12, (now - this.lastTickTime) / 1000);
    this.lastTickTime = now;

    // 1. Update player movements & animations authoritatively
    for (const player of this.players.values()) {
      this._stepPlayerMovement(player, dtSec, now);
    }

    // 2. Update world systems
    this.survivalSystem.update(dtSec, now);
    this.resourceSystem.update(now);
    this.buildingSystem.update(now);
    this.towerSystem.update(now);
    this.monsterSystem.update(dtSec, now);
  }

  _stepPlayerMovement(player, dtSec, now) {
    if (!player.alive) {
      player.anim = 'death';
      player.isMoving = false;
      player.isSprinting = false;
      return;
    }

    const { dx, dy, sprint } = player.input || { dx: 0, dy: 0, sprint: false };
    const moving = Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01;
    player.isMoving = moving;
    player.isSprinting = moving && sprint && player.stamina > 2;

    if (moving) {
      const cls = CHARACTER_CLASSES[player.characterClass] || CHARACTER_CLASSES.ranger;
      let speed = PLAYER_DEFAULTS.BASE_SPEED * (cls.speedMult || 1);
      if (player.isSprinting) speed *= PLAYER_DEFAULTS.SPRINT_MULTIPLIER;

      const stepX = dx * speed * dtSec;
      const stepY = dy * speed * dtSec;

      const nx = Math.max(TILE_SIZE * 1.5, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 1.5, player.x + stepX));
      const ny = Math.max(TILE_SIZE * 1.5, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 1.5, player.y + stepY));

      if (!this._isBlockedForPlayer(nx, player.y)) player.x = nx;
      if (!this._isBlockedForPlayer(player.x, ny)) player.y = ny;

      if (Math.abs(dx) >= Math.abs(dy)) {
        player.facing = dx < 0 ? 'left' : 'right';
      } else {
        player.facing = dy < 0 ? 'up' : 'down';
      }

      this._streamNearbyChunksForPlayer(player);
    }

    // Resolve synchronized animation state
    if (player.actionAnimUntil && now < player.actionAnimUntil) {
      player.anim = player.actionAnim;
    } else if (player.isSprinting) {
      player.anim = 'run';
    } else if (moving) {
      player.anim = 'walk';
    } else {
      player.anim = 'idle';
    }
  }

  _isBlockedForPlayer(px, py) {
    const tx = Math.floor(px / TILE_SIZE);
    const ty = Math.floor(py / TILE_SIZE);
    if (SOLID_TILES.has(this.generator.getTileAt(tx, ty))) return true;
    return this.buildingSystem.isBlockedForEntity(px, py, true);
  }

  getOrGenerateChunk(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= WORLD_CHUNKS || cy >= WORLD_CHUNKS) return null;
    const key = `${cx},${cy}`;
    if (this.loadedChunks.has(key)) return this.loadedChunks.get(key);

    // Try SQLite cache first, else generate deterministically
    const saved = this.repo.loadWorldChunk(this.worldId, cx, cy);
    let chunk;
    if (saved && saved.data?.tiles) {
      chunk = {
        chunkX: cx,
        chunkY: cy,
        biome: saved.biome,
        tiles: saved.data.tiles,
        resourceNodes: saved.data.resourceNodes || []
      };
    } else {
      chunk = this.generator.generateChunk(cx, cy);
      this.repo.saveWorldChunk(this.worldId, cx, cy, chunk.biome, {
        tiles: chunk.tiles,
        resourceNodes: chunk.resourceNodes
      });
    }

    this.loadedChunks.set(key, chunk);
    this.resourceSystem.registerChunkNodes(chunk.resourceNodes);
    return chunk;
  }

  _streamNearbyChunksForPlayer(player) {
    const pcx = Math.floor(player.x / (TILE_SIZE * CHUNK_TILES));
    const pcy = Math.floor(player.y / (TILE_SIZE * CHUNK_TILES));

    const newlyLoaded = [];
    const newKeys = [];

    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const cx = pcx + dx;
        const cy = pcy + dy;
        if (cx < 0 || cy < 0 || cx >= WORLD_CHUNKS || cy >= WORLD_CHUNKS) continue;
        const key = `${cx},${cy}`;
        if (player.sentChunks.has(key)) continue;

        const chunk = this.getOrGenerateChunk(cx, cy);
        if (!chunk) continue;
        player.sentChunks.add(key);
        newKeys.push(key);
        newlyLoaded.push({
          chunkX: chunk.chunkX,
          chunkY: chunk.chunkY,
          biome: chunk.biome,
          tiles: chunk.tiles
        });
      }
    }

    if (newlyLoaded.length > 0) {
      const nodes = this.resourceSystem.getNodesInChunks(newKeys);
      this.emitToPlayer(player, 'world:chunks', {
        chunks: newlyLoaded,
        resources: nodes
      });
    }
  }

  sendFullStateToPlayer(player) {
    player.sentChunks = new Set();
    this.emitToPlayer(player, 'world:init', {
      worldId: this.worldId,
      worldName: this.worldRow.name,
      seed: this.seed,
      selfPlayerId: player.id,
      overviewMap: this.overviewMap,
      survival: this.survivalSystem.getState(),
      buildings: this.buildingSystem.getAllSerialized(),
      monsters: this.monsterSystem.serializeAll(),
      loot: this.monsterSystem.serializeLoot(),
      players: this.serializePlayers()
    });
    this._streamNearbyChunksForPlayer(player);
    this.emitPlayerInventory(player);
    this.emitPlayerQuests(player);
  }

  broadcastSnapshot() {
    if (this.players.size === 0) return;

    // Detect nearby active bosses for Boss Health Bar HUD
    const activeBosses = [];
    for (const m of this.monsterSystem.monsters.values()) {
      if (m.isBoss && m.hp > 0) {
        activeBosses.push({
          uid: m.uid,
          type: m.type,
          name: m.name,
          x: Math.round(m.x),
          y: Math.round(m.y),
          hp: Math.round(m.hp),
          maxHp: m.maxHp
        });
      }
    }

    this.emitRoomEvent('world:snapshot', {
      t: Date.now(),
      survival: this.survivalSystem.getState(),
      players: this.serializePlayers(),
      monsters: this.monsterSystem.serializeAll(),
      bosses: activeBosses
    });
  }

  serializePlayers() {
    const out = [];
    for (const p of this.players.values()) {
      out.push({
        id: p.id,
        name: p.name,
        characterClass: p.characterClass,
        skinColor: p.skinColor,
        level: p.level,
        xp: p.xp,
        xpNeeded: this.combatSystem.xpNeededForLevel(p.level),
        hp: Math.round(p.hp),
        maxHp: Math.round(p.maxHp),
        stamina: Math.round(p.stamina),
        maxStamina: Math.round(p.maxStamina),
        hunger: Math.round(p.hunger),
        maxHunger: p.maxHunger,
        thirst: Math.round(p.thirst),
        maxThirst: p.maxThirst,
        temperature: Math.round(p.temperature),
        x: Math.round(p.x),
        y: Math.round(p.y),
        facing: p.facing,
        anim: p.anim,
        alive: p.alive,
        biome: p.currentBiome,
        poisoned: Boolean(p.poisonUntil && p.poisonUntil > Date.now()),
        equipment: p.equipment,
        defense: p.defense || 0,
        stats: p.stats
      });
    }
    return out;
  }

  emitRoomEvent(event, payload) {
    if (this.io) {
      this.io.to(this.roomCode).emit(event, payload);
    }
  }

  emitToPlayer(player, event, payload) {
    if (this.io && player.socketId) {
      this.io.to(player.socketId).emit(event, payload);
    }
  }

  emitPlayerInventory(player) {
    this.emitToPlayer(player, 'inventory:update', {
      inventory: player.inventory,
      equipment: player.equipment,
      resources: this.inventorySystem.getResourceSummary(player)
    });
  }

  emitPlayerQuests(player) {
    this.emitToPlayer(player, 'quests:update', {
      quests: player.quests || [],
      achievements: player.achievements || []
    });
  }

  savePlayerAsync(player) {
    try {
      this.repo.savePlayer(player);
      this.repo.saveInventory(player.id, player.inventory);
    } catch (err) {
      console.error('[WorldManager] Failed to save player:', err.message);
    }
  }

  saveWorldState() {
    try {
      this.repo.updateWorldState(this.worldId, {
        dayNumber: this.survivalSystem.dayNumber,
        timeOfDay: this.survivalSystem.timeOfDay,
        weather: this.survivalSystem.weather
      });
      for (const p of this.players.values()) {
        this.repo.savePlayer(p);
        this.repo.saveInventory(p.id, p.inventory);
      }
      this.repo.syncWorldMonsters(this.worldId, Array.from(this.monsterSystem.monsters.values()));
    } catch (err) {
      console.error('[WorldManager] Failed to persist world:', err.message);
    }
  }
}

module.exports = WorldManager;
