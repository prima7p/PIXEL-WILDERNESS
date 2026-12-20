const { QUESTS } = require('../config/quests');

/**
 * Initializes all 12 core tables (+ player_achievements) using portable SQL
 * compatible with SQLite now and easily portable to PostgreSQL later.
 */
function initializeSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      is_guest INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_login TEXT
    );

    CREATE TABLE IF NOT EXISTS worlds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      seed INTEGER NOT NULL,
      day_number INTEGER NOT NULL DEFAULT 1,
      time_of_day REAL NOT NULL DEFAULT 0.25,
      weather TEXT NOT NULL DEFAULT 'clear',
      difficulty TEXT NOT NULL DEFAULT 'normal',
      host_user_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (host_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS world_chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      world_id INTEGER NOT NULL,
      chunk_x INTEGER NOT NULL,
      chunk_y INTEGER NOT NULL,
      biome TEXT NOT NULL,
      data_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(world_id, chunk_x, chunk_y),
      FOREIGN KEY (world_id) REFERENCES worlds(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      world_id INTEGER NOT NULL,
      host_user_id INTEGER,
      max_players INTEGER NOT NULL DEFAULT 4,
      status TEXT NOT NULL DEFAULT 'lobby',
      settings_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (world_id) REFERENCES worlds(id) ON DELETE CASCADE,
      FOREIGN KEY (host_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      name TEXT NOT NULL,
      character_class TEXT NOT NULL DEFAULT 'ranger',
      skin_color TEXT NOT NULL DEFAULT 'emerald',
      level INTEGER NOT NULL DEFAULT 1,
      xp INTEGER NOT NULL DEFAULT 0,
      hp REAL NOT NULL DEFAULT 100,
      max_hp REAL NOT NULL DEFAULT 100,
      stamina REAL NOT NULL DEFAULT 100,
      hunger REAL NOT NULL DEFAULT 100,
      thirst REAL NOT NULL DEFAULT 100,
      temperature REAL NOT NULL DEFAULT 21,
      pos_x REAL NOT NULL DEFAULT 2560,
      pos_y REAL NOT NULL DEFAULT 2560,
      world_id INTEGER,
      equipment_json TEXT NOT NULL DEFAULT '{}',
      stats_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (world_id) REFERENCES worlds(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS inventories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER NOT NULL UNIQUE,
      capacity INTEGER NOT NULL DEFAULT 24,
      hotbar_json TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6,7]',
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS player_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inventory_id INTEGER NOT NULL,
      slot_index INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      UNIQUE(inventory_id, slot_index),
      FOREIGN KEY (inventory_id) REFERENCES inventories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS buildings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uid TEXT NOT NULL UNIQUE,
      world_id INTEGER NOT NULL,
      owner_player_id INTEGER,
      type TEXT NOT NULL,
      grid_x INTEGER NOT NULL,
      grid_y INTEGER NOT NULL,
      rotation INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 1,
      hp REAL NOT NULL DEFAULT 100,
      max_hp REAL NOT NULL DEFAULT 100,
      storage_json TEXT NOT NULL DEFAULT '[]',
      state_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (world_id) REFERENCES worlds(id) ON DELETE CASCADE,
      FOREIGN KEY (owner_player_id) REFERENCES players(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS towers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      building_id INTEGER NOT NULL UNIQUE,
      world_id INTEGER NOT NULL,
      tower_type TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 1,
      target_mode TEXT NOT NULL DEFAULT 'nearest',
      kills INTEGER NOT NULL DEFAULT 0,
      total_damage REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
      FOREIGN KEY (world_id) REFERENCES worlds(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS monsters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uid TEXT NOT NULL UNIQUE,
      world_id INTEGER NOT NULL,
      monster_type TEXT NOT NULL,
      is_boss INTEGER NOT NULL DEFAULT 0,
      pos_x REAL NOT NULL,
      pos_y REAL NOT NULL,
      hp REAL NOT NULL,
      max_hp REAL NOT NULL,
      state TEXT NOT NULL DEFAULT 'idle',
      home_x REAL NOT NULL,
      home_y REAL NOT NULL,
      FOREIGN KEY (world_id) REFERENCES worlds(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS quests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_key TEXT NOT NULL,
      target_count INTEGER NOT NULL,
      reward_xp INTEGER NOT NULL DEFAULT 50,
      reward_items_json TEXT NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS player_quests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER NOT NULL,
      quest_id INTEGER NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      claimed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(player_id, quest_id),
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
      FOREIGN KEY (quest_id) REFERENCES quests(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS player_achievements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER NOT NULL,
      achievement_code TEXT NOT NULL,
      unlocked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(player_id, achievement_code),
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_buildings_world ON buildings(world_id);
    CREATE INDEX IF NOT EXISTS idx_chunks_world ON world_chunks(world_id);
    CREATE INDEX IF NOT EXISTS idx_items_inv ON player_items(inventory_id);
    CREATE INDEX IF NOT EXISTS idx_monsters_world ON monsters(world_id);
  `);

  // Seed quests catalog idempotently
  for (const q of QUESTS) {
    db.run(
      `INSERT OR IGNORE INTO quests
       (code, title, description, category, target_type, target_key, target_count, reward_xp, reward_items_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        q.code,
        q.title,
        q.description,
        q.category,
        q.targetType,
        q.targetKey,
        q.targetCount,
        q.rewardXp,
        JSON.stringify(q.rewardItems || {})
      ]
    );
  }
}

module.exports = { initializeSchema };
