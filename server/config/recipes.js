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

  // Food & Potions
  {
    id: 'craft_cooked_meat', outputItem: 'cooked_meat', outputQty: 2, category: 'food',
    ingredients: { raw_meat: 2, wood: 1 }
  },
  {
    id: 'craft_healing_potion', outputItem: 'healing_potion', outputQty: 2, category: 'potion',
    ingredients: { berries: 4, water_flask: 1, slime_gel: 2 }
  },

  // Base Buildings & Traps
  {
    id: 'craft_base_core', outputItem: 'base_core', outputQty: 1, category: 'building',
    ingredients: { wood: 8, stone: 8 }
  },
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
    id: 'craft_torch', outputItem: 'torch', outputQty: 2, category: 'building',
    ingredients: { wood: 3, coal: 2 }
  },
  {
    id: 'craft_spike_trap', outputItem: 'spike_trap', outputQty: 2, category: 'building',
    ingredients: { iron_ore: 3, wood: 2 }
  },
  {
    id: 'craft_slime_trap', outputItem: 'slime_trap', outputQty: 2, category: 'building',
    ingredients: { slime_gel: 3, stone: 2 }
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
  {
    id: 'craft_venom_tower', outputItem: 'venom_tower', outputQty: 1, category: 'tower',
    ingredients: { stone: 10, slime_gel: 8, fiber: 4 }
  },
  {
    id: 'craft_ballista_tower', outputItem: 'ballista_tower', outputQty: 1, category: 'tower',
    ingredients: { wood: 16, iron_ore: 10, fiber: 6 }
  },
  {
    id: 'craft_aura_tower', outputItem: 'aura_tower', outputQty: 1, category: 'tower',
    ingredients: { stone: 12, gold_ore: 6, crystal: 4 }
  },
  {
    id: 'craft_solar_tower', outputItem: 'solar_tower', outputQty: 1, category: 'tower',
    ingredients: { gold_ore: 10, crystal: 10, iron_ore: 6 }
  },

  // Special
  {
    id: 'craft_boss_summon_orb', outputItem: 'boss_summon_orb', outputQty: 1, category: 'special',
    ingredients: { crystal: 4, gold_ore: 4, rare_material: 1 }
  }
];

module.exports = RECIPES;
