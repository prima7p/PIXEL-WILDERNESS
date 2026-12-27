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

  // === DEEP MOUNTAIN ORES & GEMS ===
  copper_ore: {
    id: 'copper_ore', name: 'Copper Ore', category: 'resource', rarity: 'common', maxStack: 99,
    description: 'Warm reddish ore chipped from mossy boulders and shallow veins.'
  },
  silver_ore: {
    id: 'silver_ore', name: 'Silver Ore', category: 'resource', rarity: 'uncommon', maxStack: 99,
    description: 'Lustrous mountain ore treasured by smiths and alchemists.'
  },
  mythril_ore: {
    id: 'mythril_ore', name: 'Mythril Ore', category: 'resource', rarity: 'rare', maxStack: 99,
    description: 'Feather-light azure alloy mined deep inside Crystal Forest and Northern Peaks.'
  },
  obsidian_shard: {
    id: 'obsidian_shard', name: 'Obsidian Shard', category: 'resource', rarity: 'rare', maxStack: 99,
    description: 'Razor-sharp volcanic glass fractured from the Firelands Wastes.'
  },
  amethyst: {
    id: 'amethyst', name: 'Amethyst Gem', category: 'resource', rarity: 'rare', maxStack: 50,
    description: 'Violet crystal pulsing with resonant dream energy.'
  },
  ruby_gem: {
    id: 'ruby_gem', name: 'Blood Ruby', category: 'resource', rarity: 'epic', maxStack: 50,
    description: 'Blazing crimson gemstone born within volcanic basalt fissures.'
  },
  spirit_stone: {
    id: 'spirit_stone', name: 'Spirit Stone', category: 'special', rarity: 'epic', maxStack: 50,
    description: 'Ancient runic gem humming with protective ancestral essence.'
  },

  // === MAGICAL HERBALS ===
  moonpetal: {
    id: 'moonpetal', name: 'Moonpetal Blossom', category: 'resource', rarity: 'uncommon', maxStack: 99,
    description: 'Silvery blossom gathered from Sakura Trees and Feygrove meadows.'
  },
  glowcap: {
    id: 'glowcap', name: 'Glowcap Mushroom', category: 'resource', rarity: 'uncommon', maxStack: 99,
    description: 'Bioluminescent fungus harvested in the Mushroom Forest and hollow logs.'
  },
  spiritroot: {
    id: 'spiritroot', name: 'Spiritroot Herb', category: 'resource', rarity: 'rare', maxStack: 99,
    description: 'Twisted aromatic root found beneath Weeping Willows and wild herb patches.'
  },
  emberbloom: {
    id: 'emberbloom', name: 'Emberbloom Flower', category: 'resource', rarity: 'rare', maxStack: 99,
    description: 'Fiery petal that radiates gentle heat even in snowstorms.'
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
  herb_bread: {
    id: 'herb_bread', name: 'Herb Bread', category: 'food', rarity: 'uncommon', maxStack: 30,
    hungerRestore: 38, thirstRestore: 6, hpRestore: 16,
    description: 'Fragrant rustic loaf baked with Moonpetal herbs for hearty travel rations.'
  },
  ember_stew: {
    id: 'ember_stew', name: 'Ember Stew', category: 'food', rarity: 'rare', maxStack: 20,
    hungerRestore: 68, thirstRestore: 18, hpRestore: 38, staminaRestore: 35,
    description: 'Spiced Emberbloom cauldron stew that restores hunger, health, and stamina.'
  },
  starlight_tea: {
    id: 'starlight_tea', name: 'Starlight Tea', category: 'food', rarity: 'rare', maxStack: 20,
    hungerRestore: 10, thirstRestore: 72, hpRestore: 22, staminaRestore: 55,
    description: 'Luminous brewed tea infused with Glowcap and Moonpetal.'
  },

  // === POTIONS & ALCHEMY ELIXIRS ===
  healing_potion: {
    id: 'healing_potion', name: 'Healing Potion', category: 'potion', rarity: 'uncommon', maxStack: 20,
    hpRestore: 55, thirstRestore: 12, curePoison: true,
    description: 'Restores 55 HP immediately and cures swamp poison.'
  },
  stamina_tonic: {
    id: 'stamina_tonic', name: 'Stamina Tonic', category: 'potion', rarity: 'uncommon', maxStack: 20,
    staminaRestore: 100, thirstRestore: 20, hpRestore: 10,
    description: 'Emerald herbal tonic that refills 100 Stamina for long sprints and raids.'
  },
  antidote_elixir: {
    id: 'antidote_elixir', name: 'Pure Antidote', category: 'potion', rarity: 'uncommon', maxStack: 20,
    hpRestore: 40, thirstRestore: 18, curePoison: true,
    description: 'Concentrated Spiritroot draft that purges lethal bog toxins and heals 40 HP.'
  },
  rage_elixir: {
    id: 'rage_elixir', name: 'Crimson Rage Elixir', category: 'potion', rarity: 'rare', maxStack: 15,
    hpRestore: 65, staminaRestore: 60, curePoison: true,
    description: 'Fiery Ruby-and-Emberbloom elixir granting an instant surge of vitality and vigor.'
  },
  spirit_bell_relic: {
    id: 'spirit_bell_relic', name: 'Dream Relic: Spirit Bell', category: 'potion', rarity: 'legendary', maxStack: 5,
    hpRestore: 250, staminaRestore: 120, hungerRestore: 80, thirstRestore: 80, curePoison: true,
    description: 'Mythic golden relic that chimes with dream light, fully restoring body and spirit.'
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
  mythril_sword: {
    id: 'mythril_sword', name: 'Mythril Saber', category: 'weapon', rarity: 'epic', maxStack: 1,
    equipSlot: 'weapon', damage: 46, range: 74, attackSpeedMs: 315,
    description: 'Razor-balanced azure Mythril blade inlaid with glowing Amethyst.'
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
  obsidian_armor: {
    id: 'obsidian_armor', name: 'Obsidian Plate Armor', category: 'armor', rarity: 'epic', maxStack: 1,
    equipSlot: 'armor', defense: 21, maxHpBonus: 90, tempResist: 0.85,
    description: 'Volcanic Obsidian & Blood Ruby fortress plate granting +90 Max HP and extreme climate protection.'
  },

  // === BUILDINGS (placeable items) ===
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
    id: 'torch', name: 'Base Torch', category: 'building', rarity: 'common', maxStack: 30,
    buildingType: 'torch', description: 'Casts warm flickering light through nightfall and dark dungeons.'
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

  // === SPECIAL ===
  boss_summon_orb: {
    id: 'boss_summon_orb', name: 'Summoning Relic', category: 'special', rarity: 'epic', maxStack: 10,
    description: 'Use to awaken the nearest biome Boss immediately for high-tier loot.'
  }
};

module.exports = ITEMS;
