/**
 * Roguelite Level-Up Perks & Active Class Skills for Pixel Survivors: Defense.
 * Server-authoritative catalog shared with frontend via /api/catalog.
 */
const PERKS = {
  swift_boots: {
    id: 'swift_boots',
    name: 'Windrunner Stride',
    tag: 'MOBILITY',
    maxRank: 3,
    color: '#38bdf8',
    description: '+10% Movement Speed per rank for kiting hordes and escaping raids.'
  },
  vital_heart: {
    id: 'vital_heart',
    name: 'Titan Vitality',
    tag: 'SURVIVAL',
    maxRank: 3,
    color: '#ef4444',
    description: '+30 Max HP per rank and instantly restores 30 HP on pick.'
  },
  keen_blade: {
    id: 'keen_blade',
    name: 'Executioner Edge',
    tag: 'OFFENSE',
    maxRank: 3,
    color: '#f59e0b',
    description: '+18% Melee & Bow Attack Damage per rank.'
  },
  rapid_strike: {
    id: 'rapid_strike',
    name: 'Frenzy Tempo',
    tag: 'OFFENSE',
    maxRank: 3,
    color: '#fb923c',
    description: '+15% faster Attack Speed per rank.'
  },
  vampiric_edge: {
    id: 'vampiric_edge',
    name: 'Blood Leech',
    tag: 'SURVIVAL',
    maxRank: 3,
    color: '#ec4899',
    description: 'Heal for 12% of weapon damage dealt to monsters per rank.'
  },
  tower_overclock: {
    id: 'tower_overclock',
    name: 'Tower Overclock',
    tag: 'DEFENSE',
    maxRank: 3,
    color: '#a855f7',
    description: 'Your towers gain +14% Fire Rate and +10% Damage per rank.'
  },
  fortified_masonry: {
    id: 'fortified_masonry',
    name: 'Fortified Masonry',
    tag: 'DEFENSE',
    maxRank: 3,
    color: '#60a5fa',
    description: '+25% Max HP on every wall, trap, core, and tower you build per rank.'
  },
  master_harvester: {
    id: 'master_harvester',
    name: 'Master Harvester',
    tag: 'ECONOMY',
    maxRank: 3,
    color: '#4ade80',
    description: '+30% Resource Gathering Power per rank.'
  },
  arcane_battery: {
    id: 'arcane_battery',
    name: 'Arcane Surge',
    tag: 'SKILL',
    maxRank: 3,
    color: '#818cf8',
    description: '+20 Max Stamina and -15% Class Skill Cooldown per rank.'
  },
  thorns_aura: {
    id: 'thorns_aura',
    name: 'Bramble Thorns',
    tag: 'DEFENSE',
    maxRank: 3,
    color: '#84cc16',
    description: 'Reflect 25% melee damage back to attacking monsters per rank.'
  }
};

const CLASS_SKILLS = {
  mage: {
    id: 'mage_nova',
    name: 'Arcane Blink Nova',
    cooldownMs: 9500,
    color: '#c084fc',
    description: 'Blinks toward cursor and detonates an Arcane Nova that blasts and burns nearby enemies.'
  },
  warrior: {
    id: 'warrior_cleave',
    name: 'Whirlwind Cleave',
    cooldownMs: 9500,
    color: '#ef4444',
    description: 'Unleashes a blazing 360° broadsword spin dealing heavy AoE damage, knockback & 15% lifesteal.'
  },
  ranger: {
    id: 'ranger_volley',
    name: 'Arrow Volley',
    cooldownMs: 9500,
    color: '#4ade80',
    description: 'Fires a 5-arrow piercing fan toward cursor that damages and slows monsters.'
  },
  rogue: {
    id: 'rogue_dash',
    name: 'Shadow Dash',
    cooldownMs: 8500,
    color: '#f43f5e',
    description: 'Dashes swiftly through enemies toward cursor, slashing all foes along the path with guaranteed Crit + Venom.'
  },
  knight: {
    id: 'knight_slam',
    name: 'Aegis Slam',
    cooldownMs: 10500,
    color: '#f59e0b',
    description: 'Shockwave slams nearby monsters with knockback + slow and restores 25 HP + 4s Shield.'
  },
  builder: {
    id: 'builder_overdrive',
    name: 'Turret Overdrive',
    cooldownMs: 12000,
    color: '#38bdf8',
    description: 'Repairs all nearby structures (+35% HP) and overclocks nearby towers (+60% fire rate) for 7s.'
  }
};

module.exports = {
  PERKS,
  CLASS_SKILLS
};
