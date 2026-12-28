/**
 * Definitions for all Base Buildings and 6 Defensive Towers.
 */
const BUILDINGS = {
  // === BASE STRUCTURES ===
  wooden_wall: {
    id: 'wooden_wall', name: 'Wooden Wall', isTower: false, solid: true, passableByPlayers: false,
    maxHp: 140, cost: { wood: 3 }, upgradeCost: { wood: 5, stone: 2 }, maxLevel: 5,
    description: 'Defensive wooden barrier.'
  },
  stone_wall: {
    id: 'stone_wall', name: 'Stone Wall', isTower: false, solid: true, passableByPlayers: false,
    maxHp: 320, cost: { stone: 5 }, upgradeCost: { stone: 8, iron_ore: 2 }, maxLevel: 5,
    description: 'Heavy fortified stone barrier.'
  },
  gate: {
    id: 'gate', name: 'Base Gate', isTower: false, solid: true, passableByPlayers: true,
    maxHp: 200, cost: { wood: 6, fiber: 2 }, upgradeCost: { wood: 6, iron_ore: 2 }, maxLevel: 5,
    description: 'Lets allied players walk through while halting monsters.'
  },
  floor: {
    id: 'floor', name: 'Wooden Floor', isTower: false, solid: false, passableByPlayers: true,
    maxHp: 90, cost: { wood: 2 }, upgradeCost: { wood: 3 }, maxLevel: 3,
    description: 'Walkable flooring tile for your base.'
  },
  roof: {
    id: 'roof', name: 'Shelter Roof', isTower: false, solid: false, passableByPlayers: true,
    maxHp: 110, cost: { wood: 4, fiber: 2 }, upgradeCost: { wood: 5, fiber: 3 }, maxLevel: 3,
    providesShelter: true,
    description: 'Shields players underneath from rain, cold snow, and desert heat.'
  },
  storage_chest: {
    id: 'storage_chest', name: 'Storage Chest', isTower: false, solid: true, passableByPlayers: false,
    maxHp: 180, cost: { wood: 10, iron_ore: 2 }, upgradeCost: { wood: 10, iron_ore: 4 }, maxLevel: 3,
    storageSlots: 16,
    description: 'Store items safely at your base.'
  },
  workbench: {
    id: 'workbench', name: 'Workbench', isTower: false, solid: true, passableByPlayers: false,
    maxHp: 170, cost: { wood: 10, stone: 4 }, upgradeCost: { wood: 8, iron_ore: 4 }, maxLevel: 3,
    description: 'Base crafting station.'
  },
  campfire: {
    id: 'campfire', name: 'Campfire', isTower: false, solid: true, passableByPlayers: false,
    maxHp: 130, cost: { wood: 6, stone: 4 }, upgradeCost: { wood: 6, coal: 4 }, maxLevel: 3,
    warmthRadius: 160, healPerSec: 2.5, lightRadius: 210,
    description: 'Keeps players warm, illuminates the night, and slowly restores HP.'
  },
  torch: {
    id: 'torch', name: 'Base Torch', isTower: false, solid: false, passableByPlayers: true,
    maxHp: 70, cost: { wood: 2, fiber: 1 }, upgradeCost: { wood: 3, coal: 2 }, maxLevel: 3,
    warmthRadius: 75, lightRadius: 175,
    description: 'Illuminates your base and dungeon paths with warm flickering flame.'
  },
  farm_plot: {
    id: 'farm_plot', name: 'Farm Plot', isTower: false, solid: false, passableByPlayers: true,
    maxHp: 100, cost: { wood: 6, berries: 3 }, upgradeCost: { wood: 6, water_flask: 2 }, maxLevel: 3,
    harvestIntervalMs: 35000,
    description: 'Cultivates fresh wild berries periodically.'
  },

  // === 6 DEFENSIVE TOWERS (LV.1-10 • 5-TIER VISUAL EVOLUTION + APEX PARAGON SKILLS) ===
  archer_tower: {
    id: 'archer_tower', name: 'Archer Tower', isTower: true, solid: true, passableByPlayers: false,
    maxHp: 240, cost: { wood: 12, stone: 6, fiber: 4 },
    upgradeCost: { wood: 10, stone: 8, iron_ore: 2 }, maxLevel: 10,
    damage: 18, range: 235, fireRateMs: 650, projectileType: 'arrow',
    evolutionNames: ['Timber Watchtower', 'Frontier Bastion', 'Twin Repeater Tower', 'Sovereign Spire', 'Grand Sovereign Ballista'],
    apexSkill: 'Multi-Shot: fires 2 arrows at up to 2 enemies per volley!',
    description: 'Medium range, fast firing arrows. Evolves at Lv.5 & unlocks Multi-Shot at Lv.10.'
  },
  cannon_tower: {
    id: 'cannon_tower', name: 'Cannon Tower', isTower: true, solid: true, passableByPlayers: false,
    maxHp: 320, cost: { stone: 14, iron_ore: 8, coal: 6 },
    upgradeCost: { stone: 12, iron_ore: 6, coal: 5 }, maxLevel: 10,
    damage: 46, range: 225, fireRateMs: 1850, splashRadius: 72, projectileType: 'cannonball',
    evolutionNames: ['Bronze Cannon Post', 'Fortress Bastion', 'Double-Barrel Mortar', 'Ironclad Citadel', 'Titan Siege Citadel'],
    apexSkill: 'Mega Shockwave: +45% explosive blast radius & +20% siege surge!',
    description: 'Massive explosive AoE cannonballs. Evolves at Lv.5 & unlocks Mega Shockwave at Lv.10.'
  },
  magic_tower: {
    id: 'magic_tower', name: 'Magic Tower', isTower: true, solid: true, passableByPlayers: false,
    maxHp: 250, cost: { stone: 10, gold_ore: 5, crystal: 6 },
    upgradeCost: { gold_ore: 4, crystal: 6 }, maxLevel: 10,
    damage: 34, range: 310, fireRateMs: 1050, armorPierce: true, projectileType: 'arcane',
    evolutionNames: ['Arcane Watchspire', 'Runic Obelisk', 'Twin-Halo Archspire', 'Astral Sanctum', 'Astral Archmage Obelisk'],
    apexSkill: 'Arcane Nova: 35% Crit chance (1.8x damage) piercing all defenses!',
    description: 'Long-range elemental arcane missiles. Evolves at Lv.5 & unlocks Arcane Crit at Lv.10.'
  },
  ice_tower: {
    id: 'ice_tower', name: 'Ice Tower', isTower: true, solid: true, passableByPlayers: false,
    maxHp: 260, cost: { stone: 10, crystal: 6 },
    upgradeCost: { stone: 8, crystal: 5 }, maxLevel: 10,
    damage: 20, range: 240, fireRateMs: 1000, slowFactor: 0.45, slowDurationMs: 3200, projectileType: 'frost',
    evolutionNames: ['Frost Shard Post', 'Glacial Bastion', 'Frostcrown Citadel', 'Permafrost Spire', 'Absolute Zero Monolith'],
    apexSkill: 'Deep Freeze: 65% slow for 4.8s with icy AoE chill pulse!',
    description: 'Fires freezing frost shards. Evolves at Lv.5 & unlocks Deep Freeze AoE at Lv.10.'
  },
  fire_tower: {
    id: 'fire_tower', name: 'Fire Tower', isTower: true, solid: true, passableByPlayers: false,
    maxHp: 275, cost: { stone: 12, coal: 8, iron_ore: 4 },
    upgradeCost: { coal: 8, iron_ore: 5 }, maxLevel: 10,
    damage: 26, range: 210, fireRateMs: 1200, splashRadius: 64, burnDps: 8, burnDurationMs: 3500, projectileType: 'fireball',
    evolutionNames: ['Ember Brazier', 'Forge Bastion', 'Inferno Twin-Brazier', 'Pyre Citadel', 'Solar Inferno Monolith'],
    apexSkill: 'Solar Burn: 2x Burn DPS for 5.0s & +35% scorch blast radius!',
    description: 'Blasts fiery AoE zones that burn over time. Unlocks Solar Burn at Lv.10.'
  },
  tesla_tower: {
    id: 'tesla_tower', name: 'Tesla Tower', isTower: true, solid: true, passableByPlayers: false,
    maxHp: 290, cost: { iron_ore: 10, gold_ore: 6, crystal: 8 },
    upgradeCost: { iron_ore: 8, gold_ore: 5, crystal: 6 }, maxLevel: 10,
    damage: 30, range: 250, fireRateMs: 1100, chainCount: 3, chainRadius: 110, projectileType: 'lightning',
    evolutionNames: ['Copper Coil Spire', 'Aether Bastion', 'High-Voltage Spire', 'Tempest Obelisk', 'Stormlord Aether Spire'],
    apexSkill: 'Super-Chain: arcs high-voltage lightning across up to 6 enemies!',
    description: 'Arcs chain lightning across multiple monsters. Unlocks 6-Target Super-Chain at Lv.10.'
  }
};

module.exports = BUILDINGS;
