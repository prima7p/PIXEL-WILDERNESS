const ITEMS = require('../config/items');
const { PLAYER_DEFAULTS, CHARACTER_CLASSES } = require('../config/gameConfig');

/**
 * Server-authoritative Inventory, Stacking, Drag-and-Drop Slot Swapping,
 * Hotbar, Equipment, and Consumables system.
 */
class InventorySystem {
  constructor(worldManager) {
    this.world = worldManager;
  }

  countItem(player, itemId) {
    let total = 0;
    for (const slot of player.inventory.slots) {
      if (slot && slot.itemId === itemId) total += slot.quantity;
    }
    return total;
  }

  hasItems(player, requirements) {
    for (const [itemId, qty] of Object.entries(requirements || {})) {
      if (this.countItem(player, itemId) < qty) return false;
    }
    return true;
  }

  consumeItems(player, requirements) {
    if (!this.hasItems(player, requirements)) return false;
    for (const [itemId, qty] of Object.entries(requirements || {})) {
      this.removeItem(player, itemId, qty);
    }
    return true;
  }

  addItem(player, itemId, quantity = 1) {
    const def = ITEMS[itemId];
    if (!def || quantity <= 0) return 0;

    let remaining = Math.floor(quantity);
    const maxStack = def.maxStack || 1;
    const slots = player.inventory.slots;

    // 1. Fill existing partial stacks
    if (maxStack > 1) {
      for (let i = 0; i < slots.length && remaining > 0; i++) {
        const s = slots[i];
        if (s && s.itemId === itemId && s.quantity < maxStack) {
          const space = maxStack - s.quantity;
          const add = Math.min(space, remaining);
          s.quantity += add;
          remaining -= add;
        }
      }
    }

    // 2. Fill empty slots
    for (let i = 0; i < slots.length && remaining > 0; i++) {
      if (!slots[i]) {
        const add = Math.min(maxStack, remaining);
        slots[i] = { itemId, quantity: add, metadata: {} };
        remaining -= add;
      }
    }

    return quantity - remaining;
  }

  removeItem(player, itemId, quantity = 1) {
    let remaining = Math.floor(quantity);
    const slots = player.inventory.slots;
    for (let i = slots.length - 1; i >= 0 && remaining > 0; i--) {
      const s = slots[i];
      if (s && s.itemId === itemId) {
        const take = Math.min(s.quantity, remaining);
        s.quantity -= take;
        remaining -= take;
        if (s.quantity <= 0) slots[i] = null;
      }
    }
    return quantity - remaining;
  }

  /**
   * Drag & Drop slot move / merge / swap.
   */
  moveSlot(player, fromIndex, toIndex) {
    const slots = player.inventory.slots;
    if (
      !Number.isInteger(fromIndex) ||
      !Number.isInteger(toIndex) ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= slots.length ||
      toIndex >= slots.length ||
      fromIndex === toIndex
    ) {
      return { ok: false, error: 'Invalid slot index.' };
    }

    const from = slots[fromIndex];
    const to = slots[toIndex];
    if (!from) return { ok: false, error: 'Empty source slot.' };

    if (to && to.itemId === from.itemId) {
      const def = ITEMS[from.itemId];
      const maxStack = def?.maxStack || 1;
      if (to.quantity < maxStack) {
        const moveQty = Math.min(maxStack - to.quantity, from.quantity);
        to.quantity += moveQty;
        from.quantity -= moveQty;
        if (from.quantity <= 0) slots[fromIndex] = null;
        this.world.savePlayerAsync(player);
        return { ok: true };
      }
    }

    // Swap
    slots[toIndex] = from;
    slots[fromIndex] = to;
    this.world.savePlayerAsync(player);
    return { ok: true };
  }

  /**
   * Use a food/potion/special item OR equip a weapon/armor/tool from an inventory slot.
   */
  useSlot(player, slotIndex) {
    if (!player.alive) return { ok: false, error: 'Cannot use items while defeated.' };
    const slots = player.inventory.slots;
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= slots.length) {
      return { ok: false, error: 'Invalid slot.' };
    }
    const slot = slots[slotIndex];
    if (!slot) return { ok: false, error: 'Slot is empty.' };
    const def = ITEMS[slot.itemId];
    if (!def) return { ok: false, error: 'Unknown item.' };

    // Equippable item (weapon, armor, tool) — safe swap even when backpack is 24/24 full!
    if (def.equipSlot) {
      const prevItemId = player.equipment[def.equipSlot] || null;
      if (prevItemId && slot.quantity > 1 && slots.every((s) => s !== null)) {
        return { ok: false, error: 'Make 1 empty backpack slot before swapping stacked gear.' };
      }
      player.equipment[def.equipSlot] = def.id;
      if (slot.quantity <= 1) {
        slots[slotIndex] = prevItemId ? { itemId: prevItemId, quantity: 1, metadata: {} } : null;
      } else {
        slot.quantity -= 1;
        if (prevItemId) this.addItem(player, prevItemId, 1);
      }
      this.recalculatePlayerDerivedStats(player);
      this.world.savePlayerAsync(player);
      return { ok: true, action: 'equipped', itemId: def.id, message: `Equipped ${def.name}` };
    }

    // Consumables: Food / Water / Healing Potion
    if (def.category === 'food' || def.category === 'potion') {
      if (def.hungerRestore) {
        player.hunger = Math.min(player.maxHunger, player.hunger + def.hungerRestore);
      }
      if (def.thirstRestore) {
        player.thirst = Math.min(player.maxThirst, player.thirst + def.thirstRestore);
      }
      if (def.hpRestore) {
        player.hp = Math.min(player.maxHp, player.hp + def.hpRestore);
        this.world.emitRoomEvent('vfx:heal', { x: player.x, y: player.y, amount: def.hpRestore });
      }
      if (def.staminaRestore) {
        player.stamina = Math.min(player.maxStamina, player.stamina + def.staminaRestore);
      }
      if (def.curePoison) {
        player.poisonUntil = 0;
      }
      slot.quantity -= 1;
      if (slot.quantity <= 0) slots[slotIndex] = null;
      this.world.savePlayerAsync(player);
      return { ok: true, action: 'consumed', itemId: def.id, message: `Used ${def.name}` };
    }

    // Boss Summoning Relic
    if (def.id === 'boss_summon_orb') {
      const spawned = this.world.monsterSystem.summonBiomeBossNear(player);
      if (!spawned.ok) return spawned;
      slot.quantity -= 1;
      if (slot.quantity <= 0) slots[slotIndex] = null;
      this.world.savePlayerAsync(player);
      return { ok: true, action: 'summon', message: spawned.message };
    }

    // Placeable building / tower item notifies client to enter Build Mode
    if (def.buildingType) {
      return { ok: true, action: 'select_build', buildingType: def.buildingType };
    }

    return { ok: false, error: `${def.name} is a crafting material.` };
  }

  unequip(player, equipSlot) {
    if (!['weapon', 'armor', 'tool'].includes(equipSlot)) {
      return { ok: false, error: 'Invalid equipment slot.' };
    }
    const currentId = player.equipment[equipSlot];
    if (!currentId) return { ok: false, error: 'Nothing equipped.' };
    const added = this.addItem(player, currentId, 1);
    if (added < 1) return { ok: false, error: 'Inventory is full!' };
    player.equipment[equipSlot] = null;
    this.recalculatePlayerDerivedStats(player);
    this.world.savePlayerAsync(player);
    return { ok: true, message: `Unequipped ${ITEMS[currentId]?.name || currentId}` };
  }

  /**
   * Stacks & sorts Backpack slots (8..23) by Rarity -> Category -> Name while keeping Quick Slots (0..7) intact!
   */
  sortBackpack(player) {
    const slots = player.inventory.slots;
    const rarityRank = { legendary: 5, epic: 4, rare: 3, uncommon: 2, common: 1 };
    const catRank = { weapon: 1, armor: 2, tool: 3, potion: 4, food: 5, special: 6, tower: 7, building: 8, resource: 9 };

    // Merge stacks cleanly within backpack slots 8..slots.length-1
    const bag = [];
    for (let i = 8; i < slots.length; i++) {
      const s = slots[i];
      if (!s) continue;
      const def = ITEMS[s.itemId];
      const maxStack = def?.maxStack || 1;
      let qty = s.quantity;
      if (maxStack > 1) {
        for (const existing of bag) {
          if (existing.itemId === s.itemId && existing.quantity < maxStack) {
            const add = Math.min(maxStack - existing.quantity, qty);
            existing.quantity += add;
            qty -= add;
            if (qty <= 0) break;
          }
        }
      }
      if (qty > 0) bag.push({ itemId: s.itemId, quantity: qty, metadata: s.metadata || {} });
    }

    bag.sort((a, b) => {
      const da = ITEMS[a.itemId] || {};
      const db = ITEMS[b.itemId] || {};
      const rDiff = (rarityRank[db.rarity] || 0) - (rarityRank[da.rarity] || 0);
      if (rDiff !== 0) return rDiff;
      const cDiff = (catRank[da.category] || 99) - (catRank[db.category] || 99);
      if (cDiff !== 0) return cDiff;
      return String(da.name || a.itemId).localeCompare(String(db.name || b.itemId));
    });

    for (let i = 8; i < slots.length; i++) {
      slots[i] = bag[i - 8] || null;
    }
    this.world.savePlayerAsync(player);
    return { ok: true, message: 'Backpack sorted by Rarity & Category (Hotbar 1–8 preserved)!' };
  }

  recalculatePlayerDerivedStats(player) {
    const cls = CHARACTER_CLASSES[player.characterClass] || CHARACTER_CLASSES.ranger;
    const armor = player.equipment?.armor ? ITEMS[player.equipment.armor] : null;
    const levelBonusHp = (player.level - 1) * 12;
    player.maxHp = PLAYER_DEFAULTS.BASE_MAX_HP + (cls.maxHpBonus || 0) + (armor?.maxHpBonus || 0) + levelBonusHp;
    player.hp = Math.min(player.hp, player.maxHp);
    player.defense = armor?.defense || 0;
    player.maxStamina = PLAYER_DEFAULTS.BASE_MAX_STAMINA + (player.characterClass === 'mage' ? 25 : 0);
  }

  getResourceSummary(player) {
    const keys = ['wood', 'stone', 'iron_ore', 'gold_ore', 'crystal', 'fiber', 'coal', 'berries', 'water_flask', 'rare_material'];
    const summary = {};
    for (const k of keys) summary[k] = this.countItem(player, k);
    return summary;
  }
}

module.exports = InventorySystem;
