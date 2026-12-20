/**
 * Definitions for all Base Buildings and 6 Defensive Towers.
 */
const BUILDINGS = {
  // === BASE STRUCTURES & TRAPS ===
  base_core: {
    id: 'base_core', name: 'Sanctuary Core', isTower: false, isCore: true, solid: true, passableByPlayers: false,
    maxHp: 600, cost: { wood: 8, stone: 8 }, upgradeCost: { stone: 12, iron_ore: 6, crystal: 4 }, maxLevel: 5,
    warmthRadius: 220, lightRadius: 230, healPerSec: 3.5,
    description: 'Heart of your base (1 per world). Grants warmth, respawn anchor, and +8% Tower DMG per level above Lv.1.'
  },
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
    warmthRadius: 150, lightRadius: 195, healPerSec: 2.5,
    description: 'Keeps players warm, illuminates the night, and slowly restores HP.'
  },
  torch: {
    id: 'torch', name: 'Watch Torch', isTower: false, solid: false, passableByPlayers: true,
    maxHp: 85, cost: { wood: 3, coal: 2 }, upgradeCost: { wood: 4, coal: 3 }, maxLevel: 3,
    warmthRadius: 95, lightRadius: 185,
    description: 'Compact lantern post that pierces night darkness and wards off chill.'
  },
  spike_trap: {
    id: 'spike_trap', name: 'Iron Spike Trap', isTower: false, isTrap: true, solid: false, passableByPlayers: true,
    maxHp: 120, cost: { iron_ore: 3, wood: 2 }, upgradeCost: { iron_ore: 4, stone: 3 }, maxLevel: 5,
    trapDamage: 24, trapCooldownMs: 850,
    description: 'Walkable floor trap that impales monsters stepping over it.'
  },
  slime_trap: {
    id: 'slime_trap', name: 'Slime Tar Trap', isTower: false, isTrap: true, solid: false, passableByPlayers: true,
    maxHp: 110, cost: { slime_gel: 3, stone: 2 }, upgradeCost: { slime_gel: 4, crystal: 2 }, maxLevel: 5,
    trapSlowFactor: 0.55, trapSlowMs: 2800, trapCooldownMs: 700,
    description: 'Sticky floor trap slowing monsters by 55% — primes Cannon Shatter & Fire Thermal combos!'
  },
  farm_plot: {
    id: 'farm_plot', name: 'Farm Plot', isTower: false, solid: false, passableByPlayers: true,
    maxHp: 100, cost: { wood: 6, berries: 3 }, upgradeCost: { wood: 6, water_flask: 2 }, maxLevel: 3,
    harvestIntervalMs: 35000,
    description: 'Cultivates fresh wild berries periodically.'
  },

  // === 10 DEFENSIVE TOWERS ===
  archer_tower: {
    id: 'archer_tower', name: 'Archer Tower', isTower: true, role: 'dps', solid: true, passableByPlayers: false,
    maxHp: 240, cost: { wood: 12, stone: 6, fiber: 4 },
    upgradeCost: { wood: 10, stone: 8, iron_ore: 2 }, maxLevel: 5,
    damage: 18, range: 235, fireRateMs: 650, projectileType: 'arrow',
    synergyHint: 'Pair with Warhorn Beacon for rapid-fire arrow storms.',
    description: 'Medium range, fast firing arrows.'
  },
  cannon_tower: {
    id: 'cannon_tower', name: 'Cannon Tower', isTower: true, role: 'aoe', solid: true, passableByPlayers: false,
    maxHp: 320, cost: { stone: 14, iron_ore: 8, coal: 6 },
    upgradeCost: { stone: 12, iron_ore: 6, coal: 5 }, maxLevel: 5,
    damage: 46, range: 225, fireRateMs: 1850, splashRadius: 72, projectileType: 'cannonball',
    synergyHint: 'Ice Tower / Slime Trap + Cannon triggers SHATTER (+40% DMG)!',
    description: 'Massive explosive AoE cannonballs, slower reload.'
  },
  magic_tower: {
    id: 'magic_tower', name: 'Magic Tower', isTower: true, role: 'dps', solid: true, passableByPlayers: false,
    maxHp: 250, cost: { stone: 10, gold_ore: 5, crystal: 6 },
    upgradeCost: { gold_ore: 4, crystal: 6 }, maxLevel: 5,
    damage: 34, range: 310, fireRateMs: 1050, armorPierce: true, lightRadius: 145, projectileType: 'arcane',
    synergyHint: 'Long-range armor-piercing bolts excel against Dark Knights & Bosses.',
    description: 'Long-range elemental arcane missiles that pierce defenses.'
  },
  ice_tower: {
    id: 'ice_tower', name: 'Ice Tower', isTower: true, role: 'control', solid: true, passableByPlayers: false,
    maxHp: 260, cost: { stone: 10, crystal: 6 },
    upgradeCost: { stone: 8, crystal: 5 }, maxLevel: 5,
    damage: 20, range: 240, fireRateMs: 1000, slowFactor: 0.45, slowDurationMs: 3200, lightRadius: 130, projectileType: 'frost',
    synergyHint: 'Primes SHATTER (+40% with Cannon) & THERMAL (+35% with Fire)!',
    description: 'Fires freezing frost shards (-45% speed). Combos with Cannon & Fire.'
  },
  fire_tower: {
    id: 'fire_tower', name: 'Fire Tower', isTower: true, role: 'aoe', solid: true, passableByPlayers: false,
    maxHp: 275, cost: { stone: 12, coal: 8, iron_ore: 4 },
    upgradeCost: { coal: 8, iron_ore: 5 }, maxLevel: 5,
    damage: 26, range: 210, fireRateMs: 1200, splashRadius: 64, burnDps: 8, burnDurationMs: 3500, lightRadius: 165, projectileType: 'fireball',
    synergyHint: 'Combos with Ice (THERMAL +35%) & Venom (TOXIC BLAST +45% AoE)!',
    description: 'Blasts fiery AoE zones & burn. Triggers Thermal Shock & Toxic Blast.'
  },
  tesla_tower: {
    id: 'tesla_tower', name: 'Tesla Tower', isTower: true, role: 'aoe', solid: true, passableByPlayers: false,
    maxHp: 290, cost: { iron_ore: 10, gold_ore: 6, crystal: 8 },
    upgradeCost: { iron_ore: 8, gold_ore: 5, crystal: 6 }, maxLevel: 5,
    damage: 30, range: 250, fireRateMs: 1100, chainCount: 3, chainRadius: 110, lightRadius: 155, projectileType: 'lightning',
    synergyHint: 'During Rain weather gains STORM SURGE (+2 extra chains & +20% DMG)!',
    description: 'Arcs chain lightning across 3 monsters (+2 chains & +20% DMG during Rain!).'
  },
  venom_tower: {
    id: 'venom_tower', name: 'Venom Spire', isTower: true, role: 'control', solid: true, passableByPlayers: false,
    maxHp: 255, cost: { stone: 10, slime_gel: 8, fiber: 4 },
    upgradeCost: { stone: 8, slime_gel: 6, crystal: 3 }, maxLevel: 5,
    damage: 16, range: 235, fireRateMs: 950, splashRadius: 56, poisonDps: 10, poisonDurationMs: 4200,
    armorShredMult: 1.25, lightRadius: 120, projectileType: 'venom',
    synergyHint: 'Corrodes armor (+25% DMG taken) & combos with Fire for TOXIC BLAST (+45% AoE)!',
    description: 'Launches acid flasks that poison crowds and corrode armor (+25% damage taken).'
  },
  ballista_tower: {
    id: 'ballista_tower', name: 'Heavy Ballista', isTower: true, role: 'dps', solid: true, passableByPlayers: false,
    maxHp: 295, cost: { wood: 16, iron_ore: 10, fiber: 6 },
    upgradeCost: { wood: 12, iron_ore: 8, gold_ore: 3 }, maxLevel: 5,
    damage: 52, range: 345, fireRateMs: 1650, pierceCount: 4, bossBonusMult: 1.3, projectileType: 'bolt',
    synergyHint: 'Pierces 4 enemies in a straight line + deals +30% DMG vs Bosses & Siege Golems!',
    description: 'Ultra-long range siege crossbow piercing up to 4 foes in a line (+30% vs Boss/Siege).'
  },
  aura_tower: {
    id: 'aura_tower', name: 'Warhorn Beacon', isTower: true, isSupportTower: true, role: 'support', solid: true, passableByPlayers: false,
    maxHp: 270, cost: { stone: 12, gold_ore: 6, crystal: 4 },
    upgradeCost: { stone: 10, gold_ore: 5, crystal: 4 }, maxLevel: 5,
    damage: 0, range: 195, fireRateMs: 0, auraSpeedBonus: 0.22, auraRangeBonus: 0.15, lightRadius: 175, projectileType: 'aura',
    synergyHint: 'Grants +22% Attack Speed & +15% Range to all towers inside its golden aura (+5%/+3% per Lv)!',
    description: 'Support beacon that buffs Attack Speed (+22%) and Range (+15%) of all nearby towers.'
  },
  solar_tower: {
    id: 'solar_tower', name: 'Solar Prism', isTower: true, isBeamTower: true, role: 'dps', solid: true, passableByPlayers: false,
    maxHp: 300, cost: { gold_ore: 10, crystal: 10, iron_ore: 6 },
    upgradeCost: { gold_ore: 8, crystal: 8 }, maxLevel: 5,
    damage: 22, range: 285, fireRateMs: 420, beamMaxMult: 2.5, lightRadius: 215, projectileType: 'solar_beam',
    synergyHint: 'Continuous scorching laser ramps up to 2.5× damage on locked Bosses & Siege Golems!',
    description: 'Focuses a continuous solar laser that melts Bosses (ramps up to 2.5× DMG) & lights the night.'
  }
};

module.exports = BUILDINGS;
