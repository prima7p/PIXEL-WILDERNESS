const { TILE_SIZE, TILES, PLAYER_DEFAULTS, CHARACTER_CLASSES } = require('../config/gameConfig');
const ITEMS = require('../config/items');

const RESOURCE_NODE_DEFS = {
  tree: {
    name: 'Oak Tree', maxHp: 55, preferredTool: 'tree', respawnMs: 45000, xp: 8,
    drops: [{ item: 'wood', min: 3, max: 5 }, { item: 'fiber', min: 0, max: 2 }]
  },
  pine_tree: {
    name: 'Snow Pine', maxHp: 65, preferredTool: 'tree', respawnMs: 50000, xp: 10,
    drops: [{ item: 'wood', min: 4, max: 6 }, { item: 'coal', min: 0, max: 1 }]
  },
  dead_tree: {
    name: 'Swamp Deadwood', maxHp: 60, preferredTool: 'tree', respawnMs: 50000, xp: 10,
    drops: [{ item: 'wood', min: 3, max: 5 }, { item: 'coal', min: 1, max: 2 }]
  },
  rock: {
    name: 'Stone Boulder', maxHp: 65, preferredTool: 'ore', respawnMs: 50000, xp: 9,
    drops: [{ item: 'stone', min: 3, max: 6 }, { item: 'coal', min: 0, max: 1 }]
  },
  desert_rock: {
    name: 'Sandstone Rock', maxHp: 70, preferredTool: 'ore', respawnMs: 50000, xp: 10,
    drops: [{ item: 'stone', min: 3, max: 5 }, { item: 'gold_ore', min: 0, max: 2 }]
  },
  iron_vein: {
    name: 'Iron Ore Vein', maxHp: 85, preferredTool: 'ore', respawnMs: 65000, xp: 15,
    drops: [{ item: 'iron_ore', min: 2, max: 4 }, { item: 'stone', min: 1, max: 3 }]
  },
  gold_vein: {
    name: 'Gold Ore Vein', maxHp: 95, preferredTool: 'ore', respawnMs: 75000, xp: 20,
    drops: [{ item: 'gold_ore', min: 2, max: 4 }, { item: 'stone', min: 1, max: 2 }]
  },
  coal_vein: {
    name: 'Coal Seam', maxHp: 70, preferredTool: 'ore', respawnMs: 55000, xp: 12,
    drops: [{ item: 'coal', min: 2, max: 5 }, { item: 'stone', min: 1, max: 2 }]
  },
  crystal_node: {
    name: 'Arcane Crystal', maxHp: 100, preferredTool: 'ore', respawnMs: 85000, xp: 25,
    drops: [{ item: 'crystal', min: 2, max: 4 }]
  },
  fiber_bush: {
    name: 'Fiber Bush', maxHp: 28, preferredTool: null, respawnMs: 35000, xp: 5,
    drops: [{ item: 'fiber', min: 2, max: 5 }]
  },
  berry_bush: {
    name: 'Berry Bush', maxHp: 28, preferredTool: null, respawnMs: 35000, xp: 6,
    drops: [{ item: 'berries', min: 2, max: 4 }, { item: 'fiber', min: 1, max: 2 }]
  },
  cactus: {
    name: 'Desert Cactus', maxHp: 35, preferredTool: 'tree', respawnMs: 40000, xp: 8,
    drops: [{ item: 'fiber', min: 2, max: 4 }, { item: 'water_flask', min: 1, max: 1 }]
  },
  wild_animal: {
    name: 'Wild Deer', maxHp: 45, preferredTool: null, respawnMs: 55000, xp: 16,
    drops: [{ item: 'raw_meat', min: 2, max: 3 }, { item: 'fiber', min: 1, max: 2 }]
  },
  dungeon_chest: {
    name: 'Ancient Chest', maxHp: 40, preferredTool: null, respawnMs: 140000, xp: 45,
    drops: [
      { item: 'gold_ore', min: 3, max: 6 },
      { item: 'crystal', min: 2, max: 5 },
      { item: 'rare_material', min: 1, max: 2 },
      { item: 'spirit_stone', min: 0, max: 1 },
      { item: 'healing_potion', min: 1, max: 2 }
    ]
  },

  // === EXPANDED FLORA, TREES, MOSSY BOULDERS & SUB-BIOME VEINS ===
  sakura_tree: {
    name: 'Sakura Blossom Tree', maxHp: 58, preferredTool: 'tree', respawnMs: 48000, xp: 12,
    drops: [{ item: 'wood', min: 3, max: 5 }, { item: 'moonpetal', min: 2, max: 4 }]
  },
  autumn_tree: {
    name: 'Autumn Maple Tree', maxHp: 60, preferredTool: 'tree', respawnMs: 48000, xp: 11,
    drops: [{ item: 'wood', min: 4, max: 6 }, { item: 'emberbloom', min: 0, max: 2 }]
  },
  apple_tree: {
    name: 'Wild Apple Tree', maxHp: 55, preferredTool: 'tree', respawnMs: 45000, xp: 11,
    drops: [{ item: 'wood', min: 3, max: 5 }, { item: 'berries', min: 3, max: 5 }]
  },
  willow_tree: {
    name: 'Weeping Willow', maxHp: 64, preferredTool: 'tree', respawnMs: 52000, xp: 13,
    drops: [{ item: 'wood', min: 3, max: 5 }, { item: 'fiber', min: 2, max: 4 }, { item: 'spiritroot', min: 1, max: 2 }]
  },
  giant_mushroom: {
    name: 'Giant Glowcap', maxHp: 45, preferredTool: null, respawnMs: 42000, xp: 15,
    drops: [{ item: 'glowcap', min: 2, max: 4 }, { item: 'fiber', min: 1, max: 2 }]
  },
  mossy_boulder: {
    name: 'Mossy Boulder Cluster', maxHp: 72, preferredTool: 'ore', respawnMs: 52000, xp: 13,
    drops: [{ item: 'stone', min: 3, max: 5 }, { item: 'copper_ore', min: 1, max: 3 }, { item: 'silver_ore', min: 0, max: 1 }]
  },
  hollow_log: {
    name: 'Mossy Hollow Log', maxHp: 38, preferredTool: 'tree', respawnMs: 40000, xp: 10,
    drops: [{ item: 'wood', min: 2, max: 4 }, { item: 'glowcap', min: 1, max: 2 }]
  },
  mythril_vein: {
    name: 'Mythril & Amethyst Vein', maxHp: 110, preferredTool: 'ore', respawnMs: 80000, xp: 28,
    drops: [{ item: 'mythril_ore', min: 2, max: 4 }, { item: 'silver_ore', min: 1, max: 2 }, { item: 'amethyst', min: 1, max: 2 }]
  },
  obsidian_vein: {
    name: 'Obsidian & Ruby Spire', maxHp: 115, preferredTool: 'ore', respawnMs: 85000, xp: 32,
    drops: [{ item: 'obsidian_shard', min: 2, max: 4 }, { item: 'ruby_gem', min: 1, max: 2 }, { item: 'coal', min: 1, max: 3 }]
  },
  herb_patch: {
    name: 'Wild Herbal Cluster', maxHp: 24, preferredTool: null, respawnMs: 36000, xp: 9,
    drops: [{ item: 'moonpetal', min: 1, max: 2 }, { item: 'spiritroot', min: 1, max: 2 }, { item: 'emberbloom', min: 0, max: 1 }]
  }
};

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

class ResourceSystem {
  constructor(worldManager) {
    this.world = worldManager;
    this.nodes = new Map(); // uid -> node state
  }

  registerChunkNodes(chunkNodes) {
    for (const raw of chunkNodes) {
      if (this.nodes.has(raw.uid)) continue;
      const def = RESOURCE_NODE_DEFS[raw.type];
      if (!def) continue;
      this.nodes.set(raw.uid, {
        uid: raw.uid,
        type: raw.type,
        name: def.name,
        biome: raw.biome,
        x: raw.x,
        y: raw.y,
        tx: raw.tx,
        ty: raw.ty,
        hp: def.maxHp,
        maxHp: def.maxHp,
        depleted: false,
        respawnAt: 0
      });
    }
  }

  update(now) {
    const gridIdx = this.world.buildingSystem?.gridIndex;
    for (const node of this.nodes.values()) {
      if (node.depleted && node.respawnAt > 0 && now >= node.respawnAt) {
        if (gridIdx?.has(`main:${node.tx},${node.ty}`)) {
          node.respawnAt = now + 30000; // Defer respawn while a building occupies this tile
          continue;
        }
        node.depleted = false;
        node.hp = node.maxHp;
        node.respawnAt = 0;
        this.world.emitRoomEvent('resource:updated', this.serializeNode(node));
      }
    }
  }

  /**
   * Server-validated resource gathering by player click or interaction.
   */
  gatherNode(player, nodeUid, now) {
    if (!player.alive) return { ok: false, error: 'Cannot gather while defeated.' };
    if (player.lastGatherAt && now - player.lastGatherAt < PLAYER_DEFAULTS.GATHER_COOLDOWN_MS) {
      return { ok: false, error: 'Cooldown' };
    }

    const node = this.nodes.get(nodeUid);
    if (!node || node.depleted) {
      return { ok: false, error: 'Resource node is not available.' };
    }

    const dist = Math.hypot(player.x - node.x, player.y - node.y);
    if (dist > PLAYER_DEFAULTS.GATHER_RANGE + 24) {
      return { ok: false, error: 'Move closer to gather this resource.' };
    }

    player.lastGatherAt = now;
    player.actionAnim = 'gather';
    player.actionAnimUntil = now + 350;

    const def = RESOURCE_NODE_DEFS[node.type];
    const cls = CHARACTER_CLASSES[player.characterClass] || CHARACTER_CLASSES.ranger;
    const toolItem = player.equipment?.tool ? ITEMS[player.equipment.tool] : null;

    let power = 14 + (cls.gatherBonus || 0) * 3;
    if (toolItem && toolItem.gatherPower) {
      power = toolItem.gatherPower + (cls.gatherBonus || 0) * 3;
      if (def.preferredTool && toolItem.preferredNode === def.preferredTool) {
        power = Math.round(power * 1.45);
      }
    }

    node.hp = Math.max(0, node.hp - power);
    this.world.emitRoomEvent('vfx:hit', {
      x: node.x,
      y: node.y,
      amount: power,
      kind: 'gather'
    });

    if (node.hp > 0) {
      this.world.emitRoomEvent('resource:updated', this.serializeNode(node));
      return { ok: true, harvested: false, hp: node.hp, maxHp: node.maxHp };
    }

    // Node depleted — award loot and schedule respawn
    node.depleted = true;
    node.respawnAt = now + def.respawnMs;

    const gained = [];
    for (const drop of def.drops) {
      const qty = randInt(drop.min, drop.max);
      if (qty > 0) {
        const added = this.world.inventorySystem.addItem(player, drop.item, qty);
        if (added > 0) {
          gained.push({ itemId: drop.item, quantity: added });
          this.world.questSystem.recordGather(player, drop.item, added);
        }
      }
    }

    this.world.combatSystem.awardXp(player, def.xp);
    this.world.emitRoomEvent('resource:depleted', {
      uid: node.uid,
      x: node.x,
      y: node.y,
      type: node.type,
      gained,
      playerId: player.id
    });
    this.world.emitPlayerInventory(player);
    this.world.savePlayerAsync(player);

    return { ok: true, harvested: true, gained };
  }

  /**
   * Lets players drink / collect a water flask when standing next to a Lake or Oasis tile.
   */
  collectWater(player, now) {
    if (!player.alive) return { ok: false, error: 'Dead' };
    if (player.lastGatherAt && now - player.lastGatherAt < 800) {
      return { ok: false, error: 'Cooldown' };
    }

    const tx = Math.floor(player.x / TILE_SIZE);
    const ty = Math.floor(player.y / TILE_SIZE);
    let nearWater = false;
    for (let dy = -2; dy <= 2 && !nearWater; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const t = this.world.generator.getTileAt(tx + dx, ty + dy);
        if (t === TILES.WATER || t === TILES.OASIS_WATER) {
          nearWater = true;
          break;
        }
      }
    }
    if (!nearWater) {
      return { ok: false, error: 'Stand near a lake or oasis to collect fresh water.' };
    }

    player.lastGatherAt = now;
    player.thirst = Math.min(player.maxThirst, player.thirst + 35);
    this.world.inventorySystem.addItem(player, 'water_flask', 1);
    this.world.emitPlayerInventory(player);
    return { ok: true, message: 'Refilled thirst and collected a Water Flask!' };
  }

  getNodesInChunks(chunkKeys) {
    const set = new Set(chunkKeys);
    const list = [];
    for (const node of this.nodes.values()) {
      if (node.depleted) continue;
      const cx = Math.floor(node.tx / 16);
      const cy = Math.floor(node.ty / 16);
      if (set.has(`${cx},${cy}`)) {
        list.push(this.serializeNode(node));
      }
    }
    return list;
  }

  serializeNode(node) {
    return {
      uid: node.uid,
      type: node.type,
      name: node.name,
      x: node.x,
      y: node.y,
      hp: node.hp,
      maxHp: node.maxHp,
      depleted: node.depleted
    };
  }
}

module.exports = ResourceSystem;
