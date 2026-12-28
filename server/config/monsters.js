/**
 * Complete 1 km² Ecosystem Roster:
 * - 8 Passive / Neutral / Tameable Wildlife species (Daytime hunting, Companion Wolf Pet, Wild Horse Mount Upgrade!)
 * - 18 Aggressive Biome & Elite Monsters (including Forest Spider, Dark Mage, Young Wyvern)
 * - 5 Colossal Biome Bosses with special AoE skills
 * - Radius-based Threat Tiers (0-140m, 140-280m, 280-410m, 410-512m) & Day/Night Spawn Pools
 */
const MONSTERS = {
  // === PASSIVE / NEUTRAL / TAMEABLE WILDLIFE (DAYTIME ECOSYSTEM) ===
  rabbit: {
    id: 'rabbit', name: 'Wild Rabbit', biome: 'green_forest', isBoss: false,
    disposition: 'passive', timid: true,
    maxHp: 28, damage: 0, speed: 125, aggroRange: 0, attackRange: 0, attackCooldownMs: 1500,
    xp: 10, fleeThreshold: 1.0,
    loot: [
      { item: 'raw_meat', min: 1, max: 2, chance: 0.95 },
      { item: 'fiber', min: 1, max: 2, chance: 0.7 }
    ]
  },
  deer: {
    id: 'deer', name: 'Forest Deer', biome: 'green_forest', isBoss: false,
    disposition: 'passive', timid: true,
    maxHp: 54, damage: 0, speed: 138, aggroRange: 0, attackRange: 0, attackCooldownMs: 1500,
    xp: 20, fleeThreshold: 1.0,
    loot: [
      { item: 'raw_meat', min: 2, max: 4, chance: 1.0 },
      { item: 'fiber', min: 2, max: 3, chance: 0.85 }
    ]
  },
  wild_boar: {
    id: 'wild_boar', name: 'Wild Boar', biome: 'green_forest', isBoss: false,
    disposition: 'neutral',
    maxHp: 96, damage: 15, speed: 108, aggroRange: 240, attackRange: 38, attackCooldownMs: 950,
    xp: 36, fleeThreshold: 0,
    loot: [
      { item: 'raw_meat', min: 2, max: 4, chance: 1.0 },
      { item: 'fiber', min: 2, max: 4, chance: 0.8 }
    ]
  },
  wolf_pup: {
    id: 'wolf_pup', name: 'Wild Wolf Pup', biome: 'green_forest', isBoss: false,
    disposition: 'passive',
    tameable: { item: 'raw_meat', qty: 1, kind: 'pet', label: 'Tame Wolf Pet (1× Raw Meat)' },
    maxHp: 110, damage: 18, speed: 138, aggroRange: 230, attackRange: 38, attackCooldownMs: 780,
    xp: 24, fleeThreshold: 0.5,
    loot: [
      { item: 'raw_meat', min: 1, max: 2, chance: 0.9 }
    ]
  },
  wild_horse: {
    id: 'wild_horse', name: 'Wild Steed', biome: 'green_forest', isBoss: false,
    disposition: 'passive',
    tameable: { item: 'berries', qty: 2, kind: 'mount_upgrade', label: 'Tame Dire Steed 12m/s (2× Berries)' },
    maxHp: 120, damage: 0, speed: 150, aggroRange: 0, attackRange: 0, attackCooldownMs: 1500,
    xp: 35, fleeThreshold: 1.0,
    loot: [
      { item: 'raw_meat', min: 2, max: 4, chance: 0.9 },
      { item: 'fiber', min: 3, max: 5, chance: 0.9 }
    ]
  },
  frost_bear: {
    id: 'frost_bear', name: 'Frost Bear', biome: 'snow_mountain', isBoss: false,
    disposition: 'neutral',
    maxHp: 215, damage: 26, speed: 94, aggroRange: 260, attackRange: 44, attackCooldownMs: 1150,
    xp: 82, fleeThreshold: 0,
    loot: [
      { item: 'raw_meat', min: 3, max: 5, chance: 1.0 },
      { item: 'fiber', min: 3, max: 5, chance: 0.85 },
      { item: 'rare_material', min: 1, max: 1, chance: 0.25 }
    ]
  },
  crystal_lizard: {
    id: 'crystal_lizard', name: 'Crystal Lizard', biome: 'desert', isBoss: false,
    disposition: 'passive', timid: true,
    maxHp: 68, damage: 0, speed: 162, aggroRange: 0, attackRange: 0, attackCooldownMs: 1500,
    xp: 65, fleeThreshold: 1.0,
    loot: [
      { item: 'crystal', min: 2, max: 4, chance: 1.0 },
      { item: 'amethyst', min: 1, max: 2, chance: 0.65 },
      { item: 'gold_ore', min: 2, max: 4, chance: 0.9 }
    ]
  },
  crystal_wisp: {
    id: 'crystal_wisp', name: 'Crystal Wisp', biome: 'ancient_dungeon', isBoss: false,
    disposition: 'passive',
    maxHp: 75, damage: 0, speed: 112, aggroRange: 0, attackRange: 0, attackCooldownMs: 1500,
    xp: 55, fleeThreshold: 1.0,
    loot: [
      { item: 'crystal', min: 2, max: 3, chance: 1.0 },
      { item: 'spirit_stone', min: 1, max: 1, chance: 0.45 },
      { item: 'rare_material', min: 1, max: 1, chance: 0.45 }
    ]
  },

  // === GREEN FOREST (AGGRESSIVE) ===
  slime: {
    id: 'slime', name: 'Forest Slime', biome: 'green_forest', isBoss: false,
    maxHp: 45, damage: 7, speed: 68, aggroRange: 210, attackRange: 34, attackCooldownMs: 1150,
    xp: 18, fleeThreshold: 0.12,
    loot: [
      { item: 'slime_gel', min: 1, max: 2, chance: 0.9 },
      { item: 'berries', min: 1, max: 2, chance: 0.4 }
    ]
  },
  goblin: {
    id: 'goblin', name: 'Goblin Raider', biome: 'green_forest', isBoss: false,
    maxHp: 72, damage: 11, speed: 96, aggroRange: 260, attackRange: 38, attackCooldownMs: 950,
    xp: 32, fleeThreshold: 0.18,
    loot: [
      { item: 'wood', min: 2, max: 4, chance: 0.7 },
      { item: 'stone', min: 1, max: 3, chance: 0.5 },
      { item: 'iron_ore', min: 1, max: 2, chance: 0.3 }
    ]
  },
  wolf: {
    id: 'wolf', name: 'Timber Wolf', biome: 'green_forest', isBoss: false,
    maxHp: 84, damage: 14, speed: 122, aggroRange: 290, attackRange: 36, attackCooldownMs: 850,
    xp: 40, fleeThreshold: 0.1,
    loot: [
      { item: 'raw_meat', min: 1, max: 3, chance: 0.9 },
      { item: 'fiber', min: 1, max: 2, chance: 0.5 }
    ]
  },
  forest_spider: {
    id: 'forest_spider', name: 'Forest Spider', biome: 'green_forest', isBoss: false,
    maxHp: 105, damage: 16, speed: 124, aggroRange: 280, attackRange: 38, attackCooldownMs: 860,
    xp: 52, poisonChance: 0.35, fleeThreshold: 0.08,
    loot: [
      { item: 'fiber', min: 3, max: 5, chance: 0.9 },
      { item: 'slime_gel', min: 1, max: 2, chance: 0.6 },
      { item: 'iron_ore', min: 1, max: 2, chance: 0.35 }
    ]
  },

  // === SNOW MOUNTAIN ===
  ice_slime: {
    id: 'ice_slime', name: 'Ice Slime', biome: 'snow_mountain', isBoss: false,
    maxHp: 85, damage: 13, speed: 72, aggroRange: 230, attackRange: 36, attackCooldownMs: 1100,
    xp: 42, fleeThreshold: 0.08,
    loot: [
      { item: 'slime_gel', min: 1, max: 3, chance: 0.85 },
      { item: 'crystal', min: 1, max: 2, chance: 0.45 }
    ]
  },
  frost_wolf: {
    id: 'frost_wolf', name: 'Frost Wolf', biome: 'snow_mountain', isBoss: false,
    maxHp: 115, damage: 18, speed: 130, aggroRange: 310, attackRange: 38, attackCooldownMs: 820,
    xp: 58, fleeThreshold: 0.05,
    loot: [
      { item: 'raw_meat', min: 2, max: 3, chance: 0.9 },
      { item: 'iron_ore', min: 1, max: 2, chance: 0.45 }
    ]
  },
  snow_golem: {
    id: 'snow_golem', name: 'Snow Golem', biome: 'snow_mountain', isBoss: false,
    maxHp: 185, damage: 24, speed: 66, aggroRange: 250, attackRange: 44, attackCooldownMs: 1450,
    xp: 78, fleeThreshold: 0,
    loot: [
      { item: 'stone', min: 3, max: 6, chance: 0.8 },
      { item: 'crystal', min: 1, max: 3, chance: 0.65 }
    ]
  },

  // === DESERT ===
  scorpion: {
    id: 'scorpion', name: 'Desert Scorpion', biome: 'desert', isBoss: false,
    maxHp: 95, damage: 16, speed: 102, aggroRange: 260, attackRange: 38, attackCooldownMs: 920,
    xp: 48, poisonChance: 0.3, fleeThreshold: 0.1,
    loot: [
      { item: 'gold_ore', min: 1, max: 2, chance: 0.55 },
      { item: 'raw_meat', min: 1, max: 2, chance: 0.6 }
    ]
  },
  sand_worm: {
    id: 'sand_worm', name: 'Sand Worm', biome: 'desert', isBoss: false,
    maxHp: 150, damage: 22, speed: 84, aggroRange: 270, attackRange: 44, attackCooldownMs: 1200,
    xp: 68, fleeThreshold: 0,
    loot: [
      { item: 'stone', min: 2, max: 5, chance: 0.75 },
      { item: 'gold_ore', min: 1, max: 3, chance: 0.6 }
    ]
  },
  desert_raider: {
    id: 'desert_raider', name: 'Desert Raider', biome: 'desert', isBoss: false,
    maxHp: 120, damage: 20, speed: 112, aggroRange: 300, attackRange: 42, attackCooldownMs: 900,
    xp: 64, fleeThreshold: 0.15,
    loot: [
      { item: 'gold_ore', min: 1, max: 3, chance: 0.7 },
      { item: 'water_flask', min: 1, max: 1, chance: 0.45 },
      { item: 'iron_ore', min: 1, max: 2, chance: 0.4 }
    ]
  },

  // === DARK SWAMP ===
  poison_slime: {
    id: 'poison_slime', name: 'Poison Slime', biome: 'dark_swamp', isBoss: false,
    maxHp: 110, damage: 16, speed: 74, aggroRange: 240, attackRange: 38, attackCooldownMs: 1050,
    xp: 56, poisonChance: 0.45, fleeThreshold: 0.05,
    loot: [
      { item: 'slime_gel', min: 2, max: 4, chance: 0.9 },
      { item: 'coal', min: 1, max: 3, chance: 0.5 }
    ]
  },
  swamp_zombie: {
    id: 'swamp_zombie', name: 'Swamp Zombie', biome: 'dark_swamp', isBoss: false,
    maxHp: 165, damage: 23, speed: 78, aggroRange: 270, attackRange: 40, attackCooldownMs: 1150,
    xp: 74, poisonChance: 0.25, fleeThreshold: 0,
    loot: [
      { item: 'fiber', min: 2, max: 5, chance: 0.8 },
      { item: 'iron_ore', min: 1, max: 3, chance: 0.55 },
      { item: 'rare_material', min: 1, max: 1, chance: 0.18 }
    ]
  },
  shadow_creature: {
    id: 'shadow_creature', name: 'Shadow Creature', biome: 'dark_swamp', isBoss: false,
    maxHp: 145, damage: 27, speed: 126, aggroRange: 320, attackRange: 42, attackCooldownMs: 880,
    xp: 90, fleeThreshold: 0,
    loot: [
      { item: 'crystal', min: 1, max: 3, chance: 0.7 },
      { item: 'rare_material', min: 1, max: 1, chance: 0.3 }
    ]
  },
  dark_mage: {
    id: 'dark_mage', name: 'Dark Mage', biome: 'dark_swamp', isBoss: false,
    maxHp: 165, damage: 28, speed: 90, aggroRange: 340, attackRange: 145, attackCooldownMs: 1250,
    xp: 110, fleeThreshold: 0.1,
    loot: [
      { item: 'crystal', min: 2, max: 4, chance: 0.8 },
      { item: 'glowcap', min: 1, max: 3, chance: 0.7 },
      { item: 'amethyst', min: 1, max: 1, chance: 0.45 },
      { item: 'rare_material', min: 1, max: 1, chance: 0.35 }
    ]
  },

  // === ANCIENT DUNGEON ===
  skeleton: {
    id: 'skeleton', name: 'Dungeon Skeleton', biome: 'ancient_dungeon', isBoss: false,
    maxHp: 155, damage: 24, speed: 100, aggroRange: 300, attackRange: 42, attackCooldownMs: 920,
    xp: 85, fleeThreshold: 0,
    loot: [
      { item: 'iron_ore', min: 2, max: 4, chance: 0.75 },
      { item: 'coal', min: 2, max: 4, chance: 0.6 }
    ]
  },
  dark_knight: {
    id: 'dark_knight', name: 'Dark Knight', biome: 'ancient_dungeon', isBoss: false,
    maxHp: 240, damage: 32, speed: 94, aggroRange: 310, attackRange: 46, attackCooldownMs: 1050,
    xp: 120, fleeThreshold: 0,
    loot: [
      { item: 'iron_ore', min: 2, max: 5, chance: 0.85 },
      { item: 'gold_ore', min: 2, max: 4, chance: 0.7 },
      { item: 'rare_material', min: 1, max: 1, chance: 0.35 }
    ]
  },
  ancient_guardian: {
    id: 'ancient_guardian', name: 'Ancient Guardian', biome: 'ancient_dungeon', isBoss: false,
    maxHp: 290, damage: 36, speed: 82, aggroRange: 300, attackRange: 50, attackCooldownMs: 1200,
    xp: 145, fleeThreshold: 0,
    loot: [
      { item: 'crystal', min: 2, max: 5, chance: 0.85 },
      { item: 'rare_material', min: 1, max: 2, chance: 0.45 }
    ]
  },
  young_wyvern: {
    id: 'young_wyvern', name: 'Young Wyvern', biome: 'ancient_dungeon', isBoss: false,
    maxHp: 340, damage: 40, speed: 128, aggroRange: 360, attackRange: 56, attackCooldownMs: 1050,
    xp: 190, fleeThreshold: 0,
    loot: [
      { item: 'crystal', min: 3, max: 5, chance: 0.9 },
      { item: 'obsidian_shard', min: 2, max: 4, chance: 0.75 },
      { item: 'ruby_gem', min: 1, max: 1, chance: 0.4 },
      { item: 'gold_ore', min: 3, max: 6, chance: 0.8 },
      { item: 'rare_material', min: 1, max: 2, chance: 0.6 }
    ]
  },

  // === 5 BIOME BOSSES ===
  forest_guardian: {
    id: 'forest_guardian', name: 'Forest Guardian', biome: 'green_forest', isBoss: true,
    maxHp: 750, damage: 28, speed: 78, aggroRange: 380, attackRange: 58, attackCooldownMs: 1250,
    xp: 350, skillCooldownMs: 6500, skillName: 'Root Quake & Slime Summon',
    skillType: 'summon_aoe', summonType: 'slime', aoeRadius: 130, aoeDamage: 24,
    loot: [
      { item: 'wood', min: 15, max: 25, chance: 1.0 },
      { item: 'moonpetal', min: 4, max: 7, chance: 1.0 },
      { item: 'crystal', min: 4, max: 7, chance: 1.0 },
      { item: 'spirit_stone', min: 1, max: 2, chance: 1.0 },
      { item: 'rare_material', min: 2, max: 3, chance: 1.0 },
      { item: 'healing_potion', min: 2, max: 3, chance: 1.0 }
    ]
  },
  frost_king: {
    id: 'frost_king', name: 'Frost King', biome: 'snow_mountain', isBoss: true,
    maxHp: 1050, damage: 36, speed: 88, aggroRange: 400, attackRange: 60, attackCooldownMs: 1150,
    xp: 500, skillCooldownMs: 6000, skillName: 'Blizzard Nova',
    skillType: 'frost_nova', aoeRadius: 165, aoeDamage: 32,
    loot: [
      { item: 'crystal', min: 6, max: 10, chance: 1.0 },
      { item: 'mythril_ore', min: 4, max: 8, chance: 1.0 },
      { item: 'amethyst', min: 2, max: 4, chance: 1.0 },
      { item: 'iron_ore', min: 10, max: 16, chance: 1.0 },
      { item: 'rare_material', min: 2, max: 4, chance: 1.0 }
    ]
  },
  desert_colossus: {
    id: 'desert_colossus', name: 'Desert Colossus', biome: 'desert', isBoss: true,
    maxHp: 1250, damage: 42, speed: 74, aggroRange: 400, attackRange: 64, attackCooldownMs: 1350,
    xp: 560, skillCooldownMs: 6500, skillName: 'Sandstorm Shockwave',
    skillType: 'shockwave', aoeRadius: 175, aoeDamage: 38,
    loot: [
      { item: 'gold_ore', min: 12, max: 18, chance: 1.0 },
      { item: 'stone', min: 15, max: 25, chance: 1.0 },
      { item: 'rare_material', min: 3, max: 4, chance: 1.0 }
    ]
  },
  swamp_abomination: {
    id: 'swamp_abomination', name: 'Swamp Abomination', biome: 'dark_swamp', isBoss: true,
    maxHp: 1450, damage: 45, speed: 84, aggroRange: 410, attackRange: 62, attackCooldownMs: 1200,
    xp: 680, skillCooldownMs: 6000, skillName: 'Toxic Eruption',
    skillType: 'toxic_nova', aoeRadius: 170, aoeDamage: 36,
    loot: [
      { item: 'crystal', min: 8, max: 12, chance: 1.0 },
      { item: 'glowcap', min: 4, max: 8, chance: 1.0 },
      { item: 'antidote_elixir', min: 2, max: 3, chance: 1.0 },
      { item: 'coal', min: 12, max: 20, chance: 1.0 },
      { item: 'rare_material', min: 3, max: 5, chance: 1.0 }
    ]
  },
  ancient_dragon: {
    id: 'ancient_dragon', name: 'Ancient Dragon', biome: 'ancient_dungeon', isBoss: true,
    maxHp: 2200, damage: 58, speed: 100, aggroRange: 460, attackRange: 72, attackCooldownMs: 1150,
    xp: 1200, skillCooldownMs: 5500, skillName: 'Dragonfire Barrage',
    skillType: 'dragon_breath', aoeRadius: 210, aoeDamage: 52,
    loot: [
      { item: 'rare_material', min: 5, max: 8, chance: 1.0 },
      { item: 'obsidian_shard', min: 8, max: 12, chance: 1.0 },
      { item: 'ruby_gem', min: 3, max: 5, chance: 1.0 },
      { item: 'spirit_stone', min: 2, max: 3, chance: 1.0 },
      { item: 'crystal', min: 12, max: 18, chance: 1.0 },
      { item: 'gold_ore', min: 15, max: 24, chance: 1.0 },
      { item: 'dragon_blade', min: 1, max: 1, chance: 1.0 }
    ]
  }
};

// Hostile Monster Pools (used for Night Spawns & Wave Portals!)
const BIOME_MONSTER_POOLS = {
  green_forest: ['slime', 'slime', 'goblin', 'wolf', 'forest_spider'],
  snow_mountain: ['ice_slime', 'frost_wolf', 'snow_golem', 'young_wyvern'],
  desert: ['scorpion', 'sand_worm', 'desert_raider'],
  dark_swamp: ['poison_slime', 'swamp_zombie', 'shadow_creature', 'dark_mage'],
  ancient_dungeon: ['skeleton', 'dark_knight', 'ancient_guardian', 'dark_mage', 'young_wyvern']
};

// Daytime Passive / Neutral / Tameable Wildlife Pools!
const DAY_WILDLIFE_POOLS = {
  green_forest: ['rabbit', 'rabbit', 'deer', 'wild_boar', 'wolf_pup', 'wild_horse'],
  snow_mountain: ['frost_bear', 'frost_bear', 'crystal_lizard', 'wolf_pup'],
  desert: ['wild_horse', 'crystal_lizard', 'crystal_lizard', 'deer'],
  dark_swamp: ['wild_boar', 'crystal_lizard', 'crystal_wisp'],
  ancient_dungeon: ['crystal_wisp', 'crystal_lizard']
};

module.exports = {
  MONSTERS,
  BIOME_MONSTER_POOLS,
  DAY_WILDLIFE_POOLS
};
