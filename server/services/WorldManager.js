const {
  TILE_SIZE,
  CHUNK_TILES,
  WORLD_CHUNKS,
  WORLD_PIXEL_SIZE,
  SOLID_TILES,
  CHARACTER_CLASSES,
  SKIN_COLORS,
  PLAYER_DEFAULTS
} = require('../config/gameConfig');
const env = require('../config/env');

const WorldGenerator = require('../systems/WorldGenerator');
const FlowField = require('../systems/FlowField');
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
      dayLengthSec: Number(settings?.dayLengthSec) || env.DEFAULT_DAY_LENGTH_SEC,
      startingLocation: settings?.startingLocation || 'shelter_center'
    };
    this.repo = repo;
    this.io = io;

    this.players = new Map(); // playerId -> active player state
    this.socketToPlayerId = new Map(); // socketId -> playerId
    this.loadedChunks = new Map(); // "cx,cy" -> chunk object
    this.dirtyChunks = new Map(); // batched chunk persistence (zero disk I/O during movement!)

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
    this.flowField = new FlowField(this);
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

    // Apply updated customization if chosen in Lobby (strict whitelist validation)
    if (customization.displayName && customization.displayName.length >= 2) {
      dbPlayer.name = String(customization.displayName).replace(/[<>"'&]/g, '').trim().slice(0, 20) || dbPlayer.name;
    }
    if (typeof customization.characterClass === 'string' && Object.hasOwn(CHARACTER_CLASSES, customization.characterClass)) {
      dbPlayer.characterClass = customization.characterClass;
    }
    if (typeof customization.skinColor === 'string' && SKIN_COLORS.some((s) => s.id === customization.skinColor)) {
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
      // Safety: never leave a reconnecting player stuck defeated at 0 HP
      if (existing.hp <= 0 || (!existing.alive && Date.now() >= (existing.respawnAt || 0))) {
        this.combatSystem.respawnPlayer(existing);
      }
      this.sendFullStateToPlayer(existing);
      return existing;
    }

    const inventory = this.repo.loadInventory(dbPlayer.id);
    const spawnCenter = WORLD_PIXEL_SIZE / 2;
    const isSameWorld = dbPlayer.worldId === this.worldId;
    const startId = this.settings.startingLocation || 'shelter_center';
    const startWaystone = !isSameWorld && startId !== 'shelter_center'
      ? (this.overviewMap?.waystones || []).find((w) => w.id === startId)
      : null;
    const spawnX = startWaystone ? startWaystone.x : spawnCenter;
    const spawnY = startWaystone ? startWaystone.y : spawnCenter;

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
      x: isSameWorld ? dbPlayer.x : spawnX + (Math.random() - 0.5) * 64,
      y: isSameWorld ? dbPlayer.y : spawnY + (Math.random() - 0.5) * 64,
      worldId: this.worldId,
      equipment: dbPlayer.equipment || { weapon: null, armor: null, tool: null },
      stats: (() => {
        const base = dbPlayer.stats || {
          kills: 0,
          bossesKilled: 0,
          built: 0,
          visitedBiomes: ['green_forest'],
          discoveredWaystones: ['shelter_center']
        };
        if (!Array.isArray(base.discoveredWaystones)) base.discoveredWaystones = ['shelter_center'];
        if (startWaystone && !base.discoveredWaystones.includes(startWaystone.id)) {
          base.discoveredWaystones.push(startWaystone.id);
        }
        return base;
      })(),
      inventory,
      alive: true,
      respawnAt: 0,
      facing: 'down',
      input: { dx: 0, dy: 0, sprint: false },
      isMoving: false,
      isSprinting: false,
      mounted: false,
      lastMountToggleAt: 0,
      actionAnim: 'idle',
      actionAnimUntil: 0,
      anim: 'idle',
      currentBiome: 'green_forest',
      poisonUntil: 0,
      lastAttackAt: 0,
      lastGatherAt: 0,
      sentChunks: new Set()
    };

    // Ensure spawn position is never out-of-bounds or inside solid water/wall
    const outOfScale = !Number.isFinite(player.x) || !Number.isFinite(player.y) ||
      player.x < TILE_SIZE * 10 || player.y < TILE_SIZE * 10 ||
      player.x > WORLD_PIXEL_SIZE - TILE_SIZE * 10 || player.y > WORLD_PIXEL_SIZE - TILE_SIZE * 10;
    if (outOfScale || this._isBlockedForPlayer(player.x, player.y)) {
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
    const onFootMax = PLAYER_DEFAULTS.BASE_SPEED * (cls.speedMult || 1) * PLAYER_DEFAULTS.SPRINT_MULTIPLIER;
    const mountMax = (player.stats?.mountTier >= 2 ? 384 : PLAYER_DEFAULTS.MOUNT_SPEED || 320);
    const maxSpeed = Math.max(onFootMax, mountMax) * PLAYER_DEFAULTS.ANTI_CHEAT_SPEED_TOLERANCE;
    const dist = Math.hypot(targetX - player.x, targetY - player.y);
    const maxDist = maxSpeed * Math.max(0.05, dtSec);
    return dist <= maxDist;
  }

  toggleMount(player, forceState = null) {
    if (!player || !player.alive) return { ok: false, error: 'Cannot mount while defeated.' };
    const now = Date.now();
    if (forceState === null && player.lastMountToggleAt && now - player.lastMountToggleAt < 450) {
      return { ok: false, error: 'Wait a moment before toggling mount.' };
    }
    const next = forceState !== null ? Boolean(forceState) : !player.mounted;
    player.mounted = next;
    player.lastMountToggleAt = now;
    const tier2 = (player.stats?.mountTier || 1) >= 2;
    return {
      ok: true,
      mounted: next,
      mountTier: tier2 ? 2 : 1,
      message: next
        ? (tier2 ? '🐎 Mounted Dire Steed (12 m/s)! Press [H] to dismount.' : '🐎 Mounted Expedition Steed (10 m/s)! Press [H] to dismount.')
        : '🚶 Dismounted Steed.'
    };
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
    this.flowField?.updateIfDirty(now);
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
      player.mounted = false;
      return;
    }

    const { dx, dy, sprint } = player.input || { dx: 0, dy: 0, sprint: false };
    const moving = Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01;
    player.isMoving = moving;
    player.isSprinting = !player.mounted && moving && sprint && player.stamina > 2;

    if (moving) {
      const cls = CHARACTER_CLASSES[player.characterClass] || CHARACTER_CLASSES.ranger;
      const mountSpeed = (player.stats?.mountTier || 1) >= 2 ? 384 : (PLAYER_DEFAULTS.MOUNT_SPEED || 320);
      let speed = player.mounted
        ? mountSpeed * (0.95 + (cls.speedMult || 1) * 0.05)
        : PLAYER_DEFAULTS.BASE_SPEED * (cls.speedMult || 1);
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
      this._checkWaystoneDiscovery(player);
    }

    // Resolve synchronized animation state
    if (player.actionAnimUntil && now < player.actionAnimUntil) {
      player.anim = player.actionAnim;
    } else if (player.mounted && moving) {
      player.anim = 'run';
    } else if (player.isSprinting) {
      player.anim = 'run';
    } else if (moving) {
      player.anim = 'walk';
    } else {
      player.anim = 'idle';
    }
  }

  _checkWaystoneDiscovery(player) {
    if (!player.stats) player.stats = {};
    if (!Array.isArray(player.stats.discoveredWaystones)) {
      player.stats.discoveredWaystones = ['shelter_center'];
    }
    const discovered = player.stats.discoveredWaystones;
    for (const w of this.generator.waystones || []) {
      if (discovered.includes(w.id)) continue;
      const wx = w.tileX * TILE_SIZE;
      const wy = w.tileY * TILE_SIZE;
      if (Math.hypot(player.x - wx, player.y - wy) <= TILE_SIZE * 14) {
        discovered.push(w.id);
        this.emitToPlayer(player, 'world:announcement', {
          text: `🌀 Waystone Unlocked: ${w.name}! Open World Map [M] to Fast Travel!`,
          type: 'success'
        });
        this.savePlayerAsync(player);
      }
    }
  }

  fastTravelPlayer(player, waystoneId) {
    if (!player || !player.alive) return { ok: false, error: 'Cannot fast travel right now.' };
    const now = Date.now();
    if (player.lastFastTravelAt && now - player.lastFastTravelAt < 3500) {
      return { ok: false, error: 'Waystone recharging (wait 3s)...' };
    }
    const w = (this.generator.waystones || []).find((x) => x.id === waystoneId);
    if (!w) return { ok: false, error: 'Unknown Waystone.' };

    const discovered = player.stats?.discoveredWaystones || ['shelter_center'];
    if (!discovered.includes(w.id)) {
      return { ok: false, error: `Explore to discover ${w.name} first before Fast Travel!` };
    }

    player.x = w.tileX * TILE_SIZE + TILE_SIZE / 2;
    player.y = w.tileY * TILE_SIZE + TILE_SIZE / 2;
    player.lastFastTravelAt = now;
    player.currentBiome = w.biome;
    this._streamNearbyChunksForPlayer(player);
    this.savePlayerAsync(player);
    return {
      ok: true,
      x: player.x,
      y: player.y,
      name: w.name,
      message: `🌀 Teleported to ${w.name}!`
    };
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
      // Queue for batched SQLite save instead of synchronous disk fsync inside the movement loop!
      this.dirtyChunks.set(key, chunk);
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

    // Evict far-away chunk keys (>5 chunks away) from player.sentChunks so client-pruned chunks
    // re-stream cleanly when the player returns from 1 km² expeditions!
    for (const key of player.sentChunks) {
      const [scx, scy] = key.split(',').map(Number);
      if (Math.abs(scx - pcx) > 5 || Math.abs(scy - pcy) > 5) {
        player.sentChunks.delete(key);
      }
    }

    // Keep server Node.js RAM lean on 8 GB hosts by evicting far-away chunks when >140 chunks cached
    if (this.loadedChunks.size > 140) {
      const activePlayers = [...this.players.values()];
      for (const key of this.loadedChunks.keys()) {
        const [scx, scy] = key.split(',').map(Number);
        const nearAny = activePlayers.some((p) => {
          const apx = Math.floor(p.x / (CHUNK_TILES * TILE_SIZE));
          const apy = Math.floor(p.y / (CHUNK_TILES * TILE_SIZE));
          return Math.abs(scx - apx) <= 6 && Math.abs(scy - apy) <= 6;
        });
        if (!nearAny) this.loadedChunks.delete(key);
      }
    }

    if (newlyLoaded.length > 0) {
      const nodes = this.resourceSystem.getNodesInChunks(newKeys);
      this.emitToPlayer(player, 'world:chunks', {
        centerChunkX: pcx,
        centerChunkY: pcy,
        chunks: newlyLoaded,
        resources: nodes
      });
    }
  }

  /**
   * Self-healing chunk recovery: if a client detects any missing chunk in its immediate 3x3
   * area (e.g. after Fast Travel, respawn, or brief packet drop), cleanly re-streams the 5x5 grid.
   */
  resendNearbyChunksForPlayer(player) {
    if (!player) return;
    const now = Date.now();
    if (player.lastChunkRecoverAt && now - player.lastChunkRecoverAt < 900) return;
    player.lastChunkRecoverAt = now;
    const pcx = Math.floor(player.x / (TILE_SIZE * CHUNK_TILES));
    const pcy = Math.floor(player.y / (TILE_SIZE * CHUNK_TILES));
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        player.sentChunks.delete(`${pcx + dx},${pcy + dy}`);
      }
    }
    this._streamNearbyChunksForPlayer(player);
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
      bosses: activeBosses,
      hordes: this.monsterSystem.serializeHordes()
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
        mounted: Boolean(p.mounted),
        mountTier: p.stats?.mountTier || 1,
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

  getLeaderboard() {
    const day = this.survivalSystem.dayNumber || 1;
    const rows = [];
    for (const p of this.players.values()) {
      const kills = p.stats?.kills || 0;
      const bosses = p.stats?.bossesKilled || 0;
      const built = p.stats?.built || 0;
      const score = p.level * 120 + kills * 25 + bosses * 450 + built * 15 + day * 50;
      rows.push({
        id: p.id,
        name: p.name,
        characterClass: p.characterClass,
        level: p.level,
        kills,
        bosses,
        built,
        day,
        score
      });
    }
    rows.sort((a, b) => b.score - a.score);
    return rows;
  }

  saveWorldState() {
    try {
      this.repo.updateWorldState(this.worldId, {
        dayNumber: this.survivalSystem.dayNumber,
        timeOfDay: this.survivalSystem.timeOfDay,
        weather: this.survivalSystem.weather
      });
      if (this.dirtyChunks.size > 0) {
        this.repo.db.transaction(() => {
          for (const chunk of this.dirtyChunks.values()) {
            this.repo.saveWorldChunk(this.worldId, chunk.chunkX, chunk.chunkY, chunk.biome, {
              tiles: chunk.tiles,
              resourceNodes: chunk.resourceNodes
            });
          }
        });
        this.dirtyChunks.clear();
      }
      for (const p of this.players.values()) {
        this.repo.savePlayer(p);
        this.repo.saveInventory(p.id, p.inventory);
      }
      for (const b of this.buildingSystem.buildings.values()) {
        this.repo.saveBuilding(this.worldId, b);
      }
      this.repo.syncWorldMonsters(this.worldId, Array.from(this.monsterSystem.monsters.values()));
    } catch (err) {
      console.error('[WorldManager] Failed to persist world:', err.message);
    }
  }
}

module.exports = WorldManager;
