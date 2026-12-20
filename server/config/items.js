/**
 * Complete item catalog across all 9 categories:
 * resource, food, weapon, armor, tool, building, tower, potion, special
 */
const ITEMS = {
  // === RESOURCES ===
  wood: {
    id: 'wood', name: 'Wood', category: 'resource', rarity: 'common', maxStack: 99,
    description: 'Sturdy timber chopped from forest and pine trees.'
  },
  stone: {
    id: 'stone', name: 'Stone', category: 'resource', rarity: 'common', maxStack: 99,
    description: 'Solid rock mined from boulders and cliffs.'
  },
  iron_ore: {
    id: 'iron_ore', name: 'Iron Ore', category: 'resource', rarity: 'uncommon', maxStack: 99,
    description: 'Metallic ore used to forge strong weapons, tools, and cannons.'
  },
  gold_ore: {
    id: 'gold_ore', name: 'Gold Ore', category: 'resource', rarity: 'rare', maxStack: 99,
    description: 'Precious shimmering ore found in deserts and ruins.'
  },
  crystal: {
    id: 'crystal', name: 'Arcane Crystal', category: 'resource', rarity: 'rare', maxStack: 99,
    description: 'Glowing crystal humming with elemental energy for Magic, Ice, and Tesla towers.'
  },
  fiber: {
    id: 'fiber', name: 'Plant Fiber', category: 'resource', rarity: 'common', maxStack: 99,
    description: 'Flexible fibers harvested from bushes and swamp reeds.'
  },
  coal: {
    id: 'coal', name: 'Coal', category: 'resource', rarity: 'common', maxStack: 99,
    description: 'Combustible fuel used for campfires, cannons, and Fire towers.'
  },
  rare_material: {
    id: 'rare_material', name: 'Ancient Core', category: 'special', rarity: 'epic', maxStack: 50,
    description: 'Rare relic dropped by elite monsters, dungeon chests, and bosses.'
  },
  slime_gel: {
    id: 'slime_gel', name: 'Slime Gel', category: 'resource', rarity: 'common', maxStack: 99,
    description: 'Sticky gel dropped by slimes. Useful for potions and traps.'
  },

  // === FOOD & WATER ===
  berries: {
    id: 'berries', name: 'Wild Berries', category: 'food', rarity: 'common', maxStack: 50,
    hungerRestore: 18, thirstRestore: 8, hpRestore: 4,
    description: 'Sweet forest berries that restore hunger and a little thirst.'
  },
  cooked_meat: {
    id: 'cooked_meat', name: 'Roasted Meat', category: 'food', rarity: 'uncommon', maxStack: 30,
    hungerRestore: 42, thirstRestore: 0, hpRestore: 14,
    description: 'Hearty meat from wild beasts. Greatly restores hunger and health.'
  },
  raw_meat: {
    id: 'raw_meat', name: 'Raw Meat', category: 'food', rarity: 'common', maxStack: 30,
    hungerRestore: 16, thirstRestore: 0, hpRestore: 2,
    description: 'Fresh meat gathered from animals. Better when cooked!'
  },
  water_flask: {
    id: 'water_flask', name: 'Water Flask', category: 'food', rarity: 'common', maxStack: 20,
    hungerRestore: 0, thirstRestore: 48, hpRestore: 5,
    description: 'Clean drinking water collected from lakes or oases.'
  },

  // === POTIONS ===
  healing_potion: {
    id: 'healing_potion', name: 'Healing Potion', category: 'potion', rarity: 'uncommon', maxStack: 20,
    hpRestore: 55, thirstRestore: 12, curePoison: true,
    description: 'Restores 55 HP immediately and cures swamp poison.'
  },

  // === WEAPONS ===
  wooden_sword: {
    id: 'wooden_sword', name: 'Wooden Sword', category: 'weapon', rarity: 'common', maxStack: 1,
    equipSlot: 'weapon', damage: 16, range: 64, attackSpeedMs: 360,
    description: 'Simple carved blade for early defense against slimes and goblins.'
  },
  stone_sword: {
    id: 'stone_sword', name: 'Stone Sword', category: 'weapon', rarity: 'uncommon', maxStack: 1,
    equipSlot: 'weapon', damage: 24, range: 66, attackSpeedMs: 370,
    description: 'Chiseled stone broadsword with solid impact.'
  },
  iron_sword: {
    id: 'iron_sword', name: 'Iron Sword', category: 'weapon', rarity: 'rare', maxStack: 1,
    equipSlot: 'weapon', damage: 36, range: 70, attackSpeedMs: 340,
    description: 'Forged iron sword capable of cleaving armored dungeon foes.'
  },
  dragon_blade: {
    id: 'dragon_blade', name: 'Dragonfire Blade', category: 'weapon', rarity: 'legendary', maxStack: 1,
    equipSlot: 'weapon', damage: 56, range: 76, attackSpeedMs: 310,
    description: 'Mythic relic forged from Ancient Cores. Blazes with arcane power.'
  },
  bow: {
    id: 'bow', name: 'Hunter Bow', category: 'weapon', rarity: 'uncommon', maxStack: 1,
    equipSlot: 'weapon', damage: 22, range: 300, ranged: true, attackSpeedMs: 420,
    description: 'Ranged wooden bow that fires swift arrows at distant enemies.'
  },

  // === TOOLS ===
  pickaxe: {
    id: 'pickaxe', name: 'Iron Pickaxe', category: 'tool', rarity: 'uncommon', maxStack: 1,
    equipSlot: 'tool', gatherPower: 22, preferredNode: 'ore',
    description: 'Mines stone, coal, iron, gold, and crystal much faster.'
  },
  axe: {
    id: 'axe', name: 'Woodcutter Axe', category: 'tool', rarity: 'uncommon', maxStack: 1,
    equipSlot: 'tool', gatherPower: 22, preferredNode: 'tree',
    description: 'Chops forest trees, pines, and swamp deadwood with ease.'
  },

  // === ARMOR ===
  leather_armor: {
    id: 'leather_armor', name: 'Wilderness Armor', category: 'armor', rarity: 'uncommon', maxStack: 1,
    equipSlot: 'armor', defense: 6, maxHpBonus: 25, tempResist: 0.4,
    description: 'Reinforced fiber and hide armor. Reduces damage and weather chill.'
  },
  iron_armor: {
    id: 'iron_armor', name: 'Iron Plate Armor', category: 'armor', rarity: 'rare', maxStack: 1,
    equipSlot: 'armor', defense: 14, maxHpBonus: 55, tempResist: 0.65,
    description: 'Heavy forged armor granting high damage mitigation and +55 Max HP.'
  },

  // === BUILDINGS (placeable items) ===
  base_core: {
    id: 'base_core', name: 'Sanctuary Core', category: 'building', rarity: 'epic', maxStack: 1,
    buildingType: 'base_core', description: 'Heart of your base. Provides warmth, respawn, light, and buffs all towers as you upgrade it.'
  },
  wooden_wall: {
    id: 'wooden_wall', name: 'Wooden Wall', category: 'building', rarity: 'common', maxStack: 50,
    buildingType: 'wooden_wall', description: 'Basic defensive timber barricade.'
  },
  stone_wall: {
    id: 'stone_wall', name: 'Stone Wall', category: 'building', rarity: 'uncommon', maxStack: 50,
    buildingType: 'stone_wall', description: 'Reinforced stone wall with high durability.'
  },
  gate: {
    id: 'gate', name: 'Wooden Gate', category: 'building', rarity: 'common', maxStack: 20,
    buildingType: 'gate', description: 'Allows players to pass through while blocking monsters.'
  },
  floor: {
    id: 'floor', name: 'Wooden Floor', category: 'building', rarity: 'common', maxStack: 50,
    buildingType: 'floor', description: 'Smooth base flooring that boosts walking comfort.'
  },
  roof: {
    id: 'roof', name: 'Shelter Roof', category: 'building', rarity: 'common', maxStack: 30,
    buildingType: 'roof', description: 'Protects players inside from harsh rain, snow, and sandstorms.'
  },
  storage_chest: {
    id: 'storage_chest', name: 'Storage Chest', category: 'building', rarity: 'uncommon', maxStack: 10,
    buildingType: 'storage_chest', description: 'Stores extra resources safely in your base.'
  },
  workbench: {
    id: 'workbench', name: 'Workbench', category: 'building', rarity: 'uncommon', maxStack: 10,
    buildingType: 'workbench', description: 'Unlocks advanced crafting and speeds up base expansion.'
  },
  campfire: {
    id: 'campfire', name: 'Campfire', category: 'building', rarity: 'common', maxStack: 10,
    buildingType: 'campfire', description: 'Provides warmth, light at night, and gentle health regeneration.'
  },
  torch: {
    id: 'torch', name: 'Watch Torch', category: 'building', rarity: 'common', maxStack: 30,
    buildingType: 'torch', description: 'Casts a warm bright light circle during dark nights and Blood Moons.'
  },
  spike_trap: {
    id: 'spike_trap', name: 'Iron Spike Trap', category: 'building', rarity: 'uncommon', maxStack: 30,
    buildingType: 'spike_trap', description: 'Walkable floor trap that deals sharp damage to monsters crossing it.'
  },
  slime_trap: {
    id: 'slime_trap', name: 'Slime Tar Trap', category: 'building', rarity: 'uncommon', maxStack: 30,
    buildingType: 'slime_trap', description: 'Slows monsters by 55% and sets up Shatter & Thermal Shock tower combos.'
  },
  farm_plot: {
    id: 'farm_plot', name: 'Farm Plot', category: 'building', rarity: 'uncommon', maxStack: 20,
    buildingType: 'farm_plot', description: 'Grows wild berries automatically over time for sustainable food.'
  },

  // === TOWERS (placeable items) ===
  archer_tower: {
    id: 'archer_tower', name: 'Archer Tower', category: 'tower', rarity: 'uncommon', maxStack: 10,
    buildingType: 'archer_tower', description: 'Rapid-fire arrow tower with balanced range and speed.'
  },
  cannon_tower: {
    id: 'cannon_tower', name: 'Cannon Tower', category: 'tower', rarity: 'rare', maxStack: 10,
    buildingType: 'cannon_tower', description: 'Heavy splash cannon that blasts clusters of monsters.'
  },
  magic_tower: {
    id: 'magic_tower', name: 'Magic Tower', category: 'tower', rarity: 'rare', maxStack: 10,
    buildingType: 'magic_tower', description: 'Long-range arcane spire firing high-damage elemental bolts.'
  },
  ice_tower: {
    id: 'ice_tower', name: 'Ice Tower', category: 'tower', rarity: 'rare', maxStack: 10,
    buildingType: 'ice_tower', description: 'Chills and slows enemies by 45% with piercing frost shards.'
  },
  fire_tower: {
    id: 'fire_tower', name: 'Fire Tower', category: 'tower', rarity: 'rare', maxStack: 10,
    buildingType: 'fire_tower', description: 'Unleashes scorching area flames that burn monsters over time.'
  },
  tesla_tower: {
    id: 'tesla_tower', name: 'Tesla Tower', category: 'tower', rarity: 'epic', maxStack: 10,
    buildingType: 'tesla_tower', description: 'Arcs chain lightning across up to 3 nearby monsters simultaneously.'
  },
  venom_tower: {
    id: 'venom_tower', name: 'Venom Spire', category: 'tower', rarity: 'rare', maxStack: 10,
    buildingType: 'venom_tower', description: 'Acid splash tower that poisons crowds, shreds armor (+25% DMG), and combos with Fire.'
  },
  ballista_tower: {
    id: 'ballista_tower', name: 'Heavy Ballista', category: 'tower', rarity: 'rare', maxStack: 10,
    buildingType: 'ballista_tower', description: 'Siege bolt thrower that pierces 4 foes in a line (+30% vs Bosses & Siege Golems).'
  },
  aura_tower: {
    id: 'aura_tower', name: 'Warhorn Beacon', category: 'tower', rarity: 'epic', maxStack: 10,
    buildingType: 'aura_tower', description: 'Support aura tower granting +22% Attack Speed & +15% Range to all nearby towers.'
  },
  solar_tower: {
    id: 'solar_tower', name: 'Solar Prism', category: 'tower', rarity: 'legendary', maxStack: 10,
    buildingType: 'solar_tower', description: 'Continuous scorching laser that ramps up to 2.5× damage on locked targets.'
  },

  // === SPECIAL ===
  boss_summon_orb: {
    id: 'boss_summon_orb', name: 'Summoning Relic', category: 'special', rarity: 'epic', maxStack: 10,
    description: 'Use to awaken the nearest biome Boss immediately for high-tier loot.'
  }
};

module.exports = ITEMS;
