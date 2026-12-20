/**
 * Quests and Achievements catalog.
 */
const QUESTS = [
  {
    code: 'gather_wood',
    title: 'Lumberjack Start',
    description: 'Chop trees and gather 12 Wood.',
    category: 'gathering',
    targetType: 'gather',
    targetKey: 'wood',
    targetCount: 12,
    rewardXp: 60,
    rewardItems: { berries: 4, stone: 4 }
  },
  {
    code: 'gather_stone',
    title: 'Quarry Breaker',
    description: 'Mine rocks and collect 10 Stone.',
    category: 'gathering',
    targetType: 'gather',
    targetKey: 'stone',
    targetCount: 10,
    rewardXp: 70,
    rewardItems: { wood: 6, coal: 3 }
  },
  {
    code: 'craft_weapon',
    title: 'Armed & Ready',
    description: 'Craft any weapon (Sword or Bow).',
    category: 'crafting',
    targetType: 'craft_category',
    targetKey: 'weapon',
    targetCount: 1,
    rewardXp: 90,
    rewardItems: { healing_potion: 2 }
  },
  {
    code: 'build_base',
    title: 'Base Architect',
    description: 'Place 4 base structures (Sanctuary Core, Walls, Traps, Campfire, or Workbench).',
    category: 'building',
    targetType: 'build',
    targetKey: 'any_base',
    targetCount: 4,
    rewardXp: 110,
    rewardItems: { wood: 10, stone: 8 }
  },
  {
    code: 'build_core',
    title: 'Heart of Defense',
    description: 'Establish a Sanctuary Core to anchor and buff your base defenses.',
    category: 'building',
    targetType: 'build',
    targetKey: 'base_core',
    targetCount: 1,
    rewardXp: 125,
    rewardItems: { iron_ore: 6, coal: 4, slime_gel: 4 }
  },
  {
    code: 'build_tower',
    title: 'First Line of Defense',
    description: 'Construct your first Defensive Tower.',
    category: 'tower',
    targetType: 'build',
    targetKey: 'any_tower',
    targetCount: 1,
    rewardXp: 140,
    rewardItems: { iron_ore: 5, crystal: 3 }
  },
  {
    code: 'defeat_monsters',
    title: 'Wilderness Hunter',
    description: 'Defeat 5 monsters across the wilderness.',
    category: 'combat',
    targetType: 'kill',
    targetKey: 'any_monster',
    targetCount: 5,
    rewardXp: 160,
    rewardItems: { gold_ore: 4, healing_potion: 2 }
  },
  {
    code: 'explore_biomes',
    title: 'World Explorer',
    description: 'Discover 3 different biomes.',
    category: 'exploration',
    targetType: 'explore_biome',
    targetKey: 'unique_biome',
    targetCount: 3,
    rewardXp: 220,
    rewardItems: { crystal: 5, water_flask: 3 }
  },
  {
    code: 'discover_landmarks',
    title: 'Titan Archaeologist',
    description: 'Commune with 2 ancient 128x128 Titan Landmarks across the open world.',
    category: 'exploration',
    targetType: 'landmark',
    targetKey: 'unique_landmark',
    targetCount: 2,
    rewardXp: 240,
    rewardItems: { crystal: 6, rare_material: 2 }
  },
  {
    code: 'defeat_boss',
    title: 'Boss Slayer',
    description: 'Defeat any Biome Boss (Forest Guardian, Frost King, Desert Colossus, Swamp Abomination, or Ancient Dragon).',
    category: 'boss',
    targetType: 'kill_boss',
    targetKey: 'any_boss',
    targetCount: 1,
    rewardXp: 500,
    rewardItems: { rare_material: 3, crystal: 8 }
  }
];

const ACHIEVEMENTS = [
  { code: 'first_blood', title: 'First Victory', description: 'Defeat your very first monster.' },
  { code: 'master_builder', title: 'Master Builder', description: 'Build 10 structures or towers.' },
  { code: 'tower_commander', title: 'Tower Commander', description: 'Upgrade a tower to level 2 or higher.' },
  { code: 'world_traveler', title: 'Grand Explorer', description: 'Visit all 5 biomes including Ancient Dungeon.' },
  { code: 'dragon_slayer', title: 'Legend of the Wilderness', description: 'Slay the Ancient Dragon.' },
  { code: 'night_survivor', title: 'Dawn Survivor', description: 'Survive through a full night cycle.' },
  { code: 'blood_moon_survivor', title: 'Blood Moon Defier', description: 'Survive a crimson Blood Moon siege night until dawn.' },
  { code: 'skill_master', title: 'Survivor Awakening', description: 'Claim 3 roguelite level-up perks.' },
  { code: 'titan_seeker', title: 'Titan Scholar', description: 'Commune with all 5 ancient Biome Titan Landmarks.' }
];

module.exports = {
  QUESTS,
  ACHIEVEMENTS
};
