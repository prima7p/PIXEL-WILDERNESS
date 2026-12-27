/**
 * All Crafting Recipes validated server-side.
 */
const RECIPES = [
  // Weapons
  {
    id: 'craft_wooden_sword', outputItem: 'wooden_sword', outputQty: 1, category: 'weapon',
    ingredients: { wood: 6, fiber: 2 }
  },
  {
    id: 'craft_stone_sword', outputItem: 'stone_sword', outputQty: 1, category: 'weapon',
    ingredients: { wood: 4, stone: 8 }
  },
  {
    id: 'craft_iron_sword', outputItem: 'iron_sword', outputQty: 1, category: 'weapon',
    ingredients: { wood: 4, iron_ore: 8, coal: 2 }
  },
  {
    id: 'craft_mythril_sword', outputItem: 'mythril_sword', outputQty: 1, category: 'weapon',
    ingredients: { mythril_ore: 6, silver_ore: 4, amethyst: 2 }
  },
  {
    id: 'craft_dragon_blade', outputItem: 'dragon_blade', outputQty: 1, category: 'weapon',
    ingredients: { iron_ore: 10, gold_ore: 6, crystal: 6, rare_material: 2 }
  },
  {
    id: 'craft_bow', outputItem: 'bow', outputQty: 1, category: 'weapon',
    ingredients: { wood: 8, fiber: 6 }
  },

  // Tools
  {
    id: 'craft_pickaxe', outputItem: 'pickaxe', outputQty: 1, category: 'tool',
    ingredients: { wood: 5, stone: 6 }
  },
  {
    id: 'craft_axe', outputItem: 'axe', outputQty: 1, category: 'tool',
    ingredients: { wood: 5, stone: 5 }
  },

  // Armor
  {
    id: 'craft_leather_armor', outputItem: 'leather_armor', outputQty: 1, category: 'armor',
    ingredients: { fiber: 10, wood: 4, slime_gel: 2 }
  },
  {
    id: 'craft_iron_armor', outputItem: 'iron_armor', outputQty: 1, category: 'armor',
    ingredients: { iron_ore: 12, coal: 4, fiber: 4 }
  },
  {
    id: 'craft_obsidian_armor', outputItem: 'obsidian_armor', outputQty: 1, category: 'armor',
    ingredients: { obsidian_shard: 8, mythril_ore: 4, ruby_gem: 2 }
  },

  // Food & Potions
  {
    id: 'craft_cooked_meat', outputItem: 'cooked_meat', outputQty: 2, category: 'food',
    ingredients: { raw_meat: 2, wood: 1 }
  },
  {
    id: 'craft_herb_bread', outputItem: 'herb_bread', outputQty: 2, category: 'food',
    ingredients: { fiber: 3, moonpetal: 2 }
  },
  {
    id: 'craft_ember_stew', outputItem: 'ember_stew', outputQty: 2, category: 'food',
    ingredients: { raw_meat: 2, emberbloom: 2, glowcap: 2 }
  },
  {
    id: 'craft_starlight_tea', outputItem: 'starlight_tea', outputQty: 2, category: 'food',
    ingredients: { water_flask: 1, moonpetal: 2, glowcap: 1 }
  },
  {
    id: 'craft_healing_potion', outputItem: 'healing_potion', outputQty: 2, category: 'potion',
    ingredients: { berries: 4, water_flask: 1, slime_gel: 2 }
  },
  {
    id: 'craft_stamina_tonic', outputItem: 'stamina_tonic', outputQty: 2, category: 'potion',
    ingredients: { water_flask: 1, spiritroot: 2, berries: 2 }
  },
  {
    id: 'craft_antidote_elixir', outputItem: 'antidote_elixir', outputQty: 2, category: 'potion',
    ingredients: { water_flask: 1, spiritroot: 2, glowcap: 2 }
  },
  {
    id: 'craft_rage_elixir', outputItem: 'rage_elixir', outputQty: 1, category: 'potion',
    ingredients: { emberbloom: 2, ruby_gem: 1, water_flask: 1 }
  },
  {
    id: 'craft_spirit_bell_relic', outputItem: 'spirit_bell_relic', outputQty: 1, category: 'potion',
    ingredients: { spirit_stone: 1, amethyst: 2, gold_ore: 3, moonpetal: 3 }
  },

  // Base Buildings
  {
    id: 'craft_wooden_wall', outputItem: 'wooden_wall', outputQty: 2, category: 'building',
    ingredients: { wood: 4 }
  },
  {
    id: 'craft_stone_wall', outputItem: 'stone_wall', outputQty: 2, category: 'building',
    ingredients: { stone: 6 }
  },
  {
    id: 'craft_gate', outputItem: 'gate', outputQty: 1, category: 'building',
    ingredients: { wood: 6, fiber: 2 }
  },
  {
    id: 'craft_floor', outputItem: 'floor', outputQty: 4, category: 'building',
    ingredients: { wood: 4 }
  },
  {
    id: 'craft_roof', outputItem: 'roof', outputQty: 2, category: 'building',
    ingredients: { wood: 6, fiber: 4 }
  },
  {
    id: 'craft_campfire', outputItem: 'campfire', outputQty: 1, category: 'building',
    ingredients: { wood: 6, stone: 4 }
  },
  {
    id: 'craft_torch', outputItem: 'torch', outputQty: 3, category: 'building',
    ingredients: { wood: 3, fiber: 2 }
  },
  {
    id: 'craft_storage_chest', outputItem: 'storage_chest', outputQty: 1, category: 'building',
    ingredients: { wood: 10, iron_ore: 2 }
  },
  {
    id: 'craft_workbench', outputItem: 'workbench', outputQty: 1, category: 'building',
    ingredients: { wood: 10, stone: 4 }
  },
  {
    id: 'craft_farm_plot', outputItem: 'farm_plot', outputQty: 1, category: 'building',
    ingredients: { wood: 6, berries: 3, water_flask: 1 }
  },

  // Defensive Towers (can be crafted into inventory OR direct-built from Build Mode!)
  {
    id: 'craft_archer_tower', outputItem: 'archer_tower', outputQty: 1, category: 'tower',
    ingredients: { wood: 12, stone: 6, fiber: 4 }
  },
  {
    id: 'craft_cannon_tower', outputItem: 'cannon_tower', outputQty: 1, category: 'tower',
    ingredients: { stone: 14, iron_ore: 8, coal: 6 }
  },
  {
    id: 'craft_magic_tower', outputItem: 'magic_tower', outputQty: 1, category: 'tower',
    ingredients: { stone: 10, gold_ore: 5, crystal: 6 }
  },
  {
    id: 'craft_ice_tower', outputItem: 'ice_tower', outputQty: 1, category: 'tower',
    ingredients: { stone: 10, crystal: 6, water_flask: 2 }
  },
  {
    id: 'craft_fire_tower', outputItem: 'fire_tower', outputQty: 1, category: 'tower',
    ingredients: { stone: 12, coal: 8, iron_ore: 4 }
  },
  {
    id: 'craft_tesla_tower', outputItem: 'tesla_tower', outputQty: 1, category: 'tower',
    ingredients: { iron_ore: 10, gold_ore: 6, crystal: 8 }
  },

  // Special
  {
    id: 'craft_boss_summon_orb', outputItem: 'boss_summon_orb', outputQty: 1, category: 'special',
    ingredients: { crystal: 4, gold_ore: 4, rare_material: 1 }
  }
];

module.exports = RECIPES;
