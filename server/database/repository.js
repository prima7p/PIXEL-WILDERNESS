const { PLAYER_DEFAULTS, WORLD_PIXEL_SIZE } = require('../config/gameConfig');

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed !== null && parsed !== undefined ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Prepared-statement data access layer for users, players, worlds,
 * chunks, rooms, inventories, buildings, towers, monsters, and quests.
 */
class GameRepository {
  constructor(db) {
    this.db = db;
  }

  // === USERS ===
  createUser({ username, passwordHash, salt, isGuest = false }) {
    const res = this.db.run(
      `INSERT INTO users (username, password_hash, salt, is_guest, last_login)
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [username, passwordHash, salt, isGuest ? 1 : 0]
    );
    return this.findUserById(Number(res.lastInsertRowid));
  }

  findUserByUsername(username) {
    return this.db.get('SELECT * FROM users WHERE LOWER(username) = LOWER(?)', [username]);
  }

  findUserById(id) {
    return this.db.get('SELECT * FROM users WHERE id = ?', [id]);
  }

  touchUserLogin(userId) {
    this.db.run('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [userId]);
  }

  // === PLAYERS ===
  getOrCreatePlayer(userId, defaults = {}) {
    let player = this.db.get('SELECT * FROM players WHERE user_id = ?', [userId]);
    if (player) return this._hydratePlayer(player);

    const center = WORLD_PIXEL_SIZE / 2;
    const name = defaults.name || `Survivor${userId}`;
    const characterClass = defaults.characterClass || 'ranger';
    const skinColor = defaults.skinColor || 'emerald';

    const playerId = this.db.transaction(() => {
      const res = this.db.run(
        `INSERT INTO players (user_id, name, character_class, skin_color, pos_x, pos_y, equipment_json, stats_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          name,
          characterClass,
          skinColor,
          center,
          center,
          JSON.stringify({ weapon: null, armor: null, tool: null }),
          JSON.stringify({ kills: 0, bossesKilled: 0, built: 0, visitedBiomes: ['green_forest'] })
        ]
      );

      const pid = Number(res.lastInsertRowid);
      this.db.run(
        `INSERT OR IGNORE INTO inventories (player_id, capacity, hotbar_json) VALUES (?, ?, ?)`,
        [pid, PLAYER_DEFAULTS.INVENTORY_SLOTS, JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7])]
      );

      // Give helpful starter supplies so new players can immediately explore, gather, and build
      const inv = this.db.get('SELECT id FROM inventories WHERE player_id = ?', [pid]);
      const starterItems = [
        [0, 'wooden_sword', 1],
        [1, 'axe', 1],
        [2, 'pickaxe', 1],
        [3, 'berries', 6],
        [4, 'water_flask', 2],
        [5, 'wood', 16],
        [6, 'stone', 10],
        [7, 'fiber', 6]
      ];
      for (const [slot, itemId, qty] of starterItems) {
        this.db.run(
          `INSERT OR IGNORE INTO player_items (inventory_id, slot_index, item_id, quantity)
           VALUES (?, ?, ?, ?)`,
          [inv.id, slot, itemId, qty]
        );
      }
      return pid;
    });

    player = this.db.get('SELECT * FROM players WHERE id = ?', [playerId]);
    return this._hydratePlayer(player);
  }

  _hydratePlayer(row) {
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      name: row.name,
      characterClass: row.character_class,
      skinColor: row.skin_color,
      level: row.level,
      xp: row.xp,
      hp: row.hp,
      maxHp: row.max_hp,
      stamina: row.stamina,
      hunger: row.hunger,
      thirst: row.thirst,
      temperature: row.temperature,
      x: row.pos_x,
      y: row.pos_y,
      worldId: row.world_id,
      equipment: safeJsonParse(row.equipment_json, {}),
      stats: safeJsonParse(row.stats_json, {})
    };
  }

  savePlayer(player) {
    this.db.run(
      `UPDATE players SET
         name = ?, character_class = ?, skin_color = ?,
         level = ?, xp = ?, hp = ?, max_hp = ?,
         stamina = ?, hunger = ?, thirst = ?, temperature = ?,
         pos_x = ?, pos_y = ?, world_id = ?,
         equipment_json = ?, stats_json = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        player.name,
        player.characterClass,
        player.skinColor,
        player.level,
        player.xp,
        player.hp,
        player.maxHp,
        player.stamina,
        player.hunger,
        player.thirst,
        player.temperature,
        player.x,
        player.y,
        player.worldId || null,
        JSON.stringify(player.equipment || {}),
        JSON.stringify(player.stats || {}),
        player.id
      ]
    );
  }

  // === INVENTORIES ===
  loadInventory(playerId) {
    let inv = this.db.get('SELECT * FROM inventories WHERE player_id = ?', [playerId]);
    if (!inv) {
      const res = this.db.run(
        `INSERT INTO inventories (player_id, capacity, hotbar_json) VALUES (?, ?, ?)`,
        [playerId, PLAYER_DEFAULTS.INVENTORY_SLOTS, JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7])]
      );
      inv = this.db.get('SELECT * FROM inventories WHERE id = ?', [Number(res.lastInsertRowid)]);
    }
    const rows = this.db.all(
      'SELECT slot_index, item_id, quantity, metadata_json FROM player_items WHERE inventory_id = ? ORDER BY slot_index ASC',
      [inv.id]
    );
    const slots = new Array(inv.capacity).fill(null);
    for (const r of rows) {
      if (r.slot_index >= 0 && r.slot_index < inv.capacity && r.quantity > 0) {
        slots[r.slot_index] = {
          itemId: r.item_id,
          quantity: r.quantity,
          metadata: safeJsonParse(r.metadata_json, {})
        };
      }
    }
    return {
      inventoryId: inv.id,
      capacity: inv.capacity,
      hotbar: safeJsonParse(inv.hotbar_json, [0, 1, 2, 3, 4, 5, 6, 7]),
      slots
    };
  }

  saveInventory(playerId, inventory) {
    const inv = this.db.get('SELECT id FROM inventories WHERE player_id = ?', [playerId]);
    if (!inv) return;
    this.db.transaction(() => {
      this.db.run(
        'UPDATE inventories SET hotbar_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [JSON.stringify(inventory.hotbar || [0, 1, 2, 3, 4, 5, 6, 7]), inv.id]
      );
      this.db.run('DELETE FROM player_items WHERE inventory_id = ?', [inv.id]);
      for (let i = 0; i < inventory.slots.length; i++) {
        const slot = inventory.slots[i];
        if (slot && slot.itemId && slot.quantity > 0) {
          this.db.run(
            `INSERT INTO player_items (inventory_id, slot_index, item_id, quantity, metadata_json)
             VALUES (?, ?, ?, ?, ?)`,
            [inv.id, i, slot.itemId, slot.quantity, JSON.stringify(slot.metadata || {})]
          );
        }
      }
    });
  }

  // === WORLDS & CHUNKS ===
  createWorld({ name, seed, difficulty = 'normal', hostUserId = null }) {
    const res = this.db.run(
      `INSERT INTO worlds (name, seed, difficulty, host_user_id)
       VALUES (?, ?, ?, ?)`,
      [name, seed, difficulty, hostUserId]
    );
    return this.getWorldById(Number(res.lastInsertRowid));
  }

  getWorldById(worldId) {
    return this.db.get('SELECT * FROM worlds WHERE id = ?', [worldId]);
  }

  listWorlds(limit = 20) {
    return this.db.all('SELECT * FROM worlds ORDER BY updated_at DESC LIMIT ?', [limit]);
  }

  listWorldsByHost(hostUserId, limit = 20) {
    return this.db.all(
      'SELECT * FROM worlds WHERE host_user_id = ? ORDER BY updated_at DESC LIMIT ?',
      [hostUserId, limit]
    );
  }

  updateWorldState(worldId, { dayNumber, timeOfDay, weather }) {
    this.db.run(
      `UPDATE worlds SET day_number = ?, time_of_day = ?, weather = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [dayNumber, timeOfDay, weather, worldId]
    );
  }

  saveWorldChunk(worldId, chunkX, chunkY, biome, dataObj) {
    this.db.run(
      `INSERT INTO world_chunks (world_id, chunk_x, chunk_y, biome, data_json, updated_at)
       VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(world_id, chunk_x, chunk_y)
       DO UPDATE SET biome = excluded.biome, data_json = excluded.data_json, updated_at = CURRENT_TIMESTAMP`,
      [worldId, chunkX, chunkY, biome, JSON.stringify(dataObj)]
    );
  }

  loadWorldChunk(worldId, chunkX, chunkY) {
    const row = this.db.get(
      'SELECT * FROM world_chunks WHERE world_id = ? AND chunk_x = ? AND chunk_y = ?',
      [worldId, chunkX, chunkY]
    );
    if (!row) return null;
    return {
      chunkX: row.chunk_x,
      chunkY: row.chunk_y,
      biome: row.biome,
      data: safeJsonParse(row.data_json, null)
    };
  }

  // === ROOMS ===
  saveRoom({ code, name, worldId, hostUserId, maxPlayers, status, settings }) {
    this.db.run(
      `INSERT INTO rooms (code, name, world_id, host_user_id, max_players, status, settings_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(code)
       DO UPDATE SET name = excluded.name, host_user_id = excluded.host_user_id,
         max_players = excluded.max_players, status = excluded.status, settings_json = excluded.settings_json`,
      [code, name, worldId, hostUserId || null, maxPlayers, status, JSON.stringify(settings || {})]
    );
  }

  // === BUILDINGS & TOWERS ===
  saveBuilding(worldId, building) {
    return this.db.transaction(() => {
      const existing = this.db.get('SELECT id FROM buildings WHERE uid = ?', [building.uid]);
      let buildingId;
      if (existing) {
        buildingId = existing.id;
        this.db.run(
          `UPDATE buildings SET
             rotation = ?, level = ?, hp = ?, max_hp = ?, storage_json = ?, state_json = ?
           WHERE id = ?`,
          [
            building.rotation || 0,
            building.level || 1,
            building.hp,
            building.maxHp,
            JSON.stringify(building.storage || []),
            JSON.stringify(building.state || {}),
            buildingId
          ]
        );
      } else {
        const res = this.db.run(
          `INSERT INTO buildings
           (uid, world_id, owner_player_id, type, grid_x, grid_y, rotation, level, hp, max_hp, storage_json, state_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            building.uid,
            worldId,
            building.ownerPlayerId || null,
            building.type,
            building.gridX,
            building.gridY,
            building.rotation || 0,
            building.level || 1,
            building.hp,
            building.maxHp,
            JSON.stringify(building.storage || []),
            JSON.stringify(building.state || {})
          ]
        );
        buildingId = Number(res.lastInsertRowid);
      }

      if (building.isTower) {
        this.db.run(
          `INSERT INTO towers (building_id, world_id, tower_type, level, target_mode, kills, total_damage)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(building_id)
           DO UPDATE SET level = excluded.level, target_mode = excluded.target_mode,
             kills = excluded.kills, total_damage = excluded.total_damage`,
          [
            buildingId,
            worldId,
            building.type,
            building.level || 1,
            building.targetMode || 'nearest',
            building.kills || 0,
            building.totalDamage || 0
          ]
        );
      }
      return buildingId;
    });
  }

  deleteBuilding(uid) {
    this.db.run('DELETE FROM buildings WHERE uid = ?', [uid]);
  }

  loadBuildings(worldId) {
    const rows = this.db.all(
      `SELECT b.*, t.target_mode, t.kills, t.total_damage, p.name AS owner_name
       FROM buildings b
       LEFT JOIN towers t ON t.building_id = b.id
       LEFT JOIN players p ON p.id = b.owner_player_id
       WHERE b.world_id = ?`,
      [worldId]
    );
    return rows.map((r) => ({
      dbId: r.id,
      uid: r.uid,
      worldId: r.world_id,
      ownerPlayerId: r.owner_player_id,
      ownerName: r.owner_name || null,
      type: r.type,
      gridX: r.grid_x,
      gridY: r.grid_y,
      rotation: r.rotation,
      level: r.level,
      hp: r.hp,
      maxHp: r.max_hp,
      storage: safeJsonParse(r.storage_json, []),
      state: safeJsonParse(r.state_json, {}),
      targetMode: r.target_mode || 'nearest',
      kills: r.kills || 0,
      totalDamage: r.total_damage || 0
    }));
  }

  // === MONSTERS ===
  syncWorldMonsters(worldId, monstersList) {
    this.db.transaction(() => {
      this.db.run('DELETE FROM monsters WHERE world_id = ?', [worldId]);
      for (const m of monstersList) {
        if (m.hp <= 0) continue;
        const persistedState =
          m.disposition === 'tamed' && m.ownerPlayerId
            ? `tamed:${m.ownerPlayerId}:${(m.name || 'Companion Wolf').slice(0, 32)}`
            : m.state;
        this.db.run(
          `INSERT INTO monsters (uid, world_id, monster_type, is_boss, pos_x, pos_y, hp, max_hp, state, home_x, home_y)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [m.uid, worldId, m.type, m.isBoss ? 1 : 0, m.x, m.y, m.hp, m.maxHp, persistedState, m.homeX, m.homeY]
        );
      }
    });
  }

  loadWorldMonsters(worldId) {
    return this.db.all('SELECT * FROM monsters WHERE world_id = ?', [worldId]);
  }

  // === QUESTS & ACHIEVEMENTS ===
  loadPlayerQuests(playerId) {
    const allQuests = this.db.all('SELECT * FROM quests ORDER BY id ASC');
    const progressRows = this.db.all('SELECT * FROM player_quests WHERE player_id = ?', [playerId]);
    const map = new Map(progressRows.map((p) => [p.quest_id, p]));
    return allQuests.map((q) => {
      const p = map.get(q.id);
      return {
        questId: q.id,
        code: q.code,
        title: q.title,
        description: q.description,
        category: q.category,
        targetType: q.target_type,
        targetKey: q.target_key,
        targetCount: q.target_count,
        rewardXp: q.reward_xp,
        rewardItems: safeJsonParse(q.reward_items_json, {}),
        progress: p ? p.progress : 0,
        completed: p ? Boolean(p.completed) : false,
        claimed: p ? Boolean(p.claimed) : false
      };
    });
  }

  savePlayerQuest(playerId, questId, { progress, completed, claimed }) {
    this.db.run(
      `INSERT INTO player_quests (player_id, quest_id, progress, completed, claimed, updated_at)
       VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(player_id, quest_id)
       DO UPDATE SET progress = excluded.progress, completed = excluded.completed,
         claimed = excluded.claimed, updated_at = CURRENT_TIMESTAMP`,
      [playerId, questId, progress, completed ? 1 : 0, claimed ? 1 : 0]
    );
  }

  loadPlayerAchievements(playerId) {
    return this.db
      .all('SELECT achievement_code, unlocked_at FROM player_achievements WHERE player_id = ?', [playerId])
      .map((r) => ({ code: r.achievement_code, unlockedAt: r.unlocked_at }));
  }

  unlockAchievement(playerId, code) {
    const res = this.db.run(
      'INSERT OR IGNORE INTO player_achievements (player_id, achievement_code) VALUES (?, ?)',
      [playerId, code]
    );
    return res.changes > 0;
  }
}

module.exports = GameRepository;
