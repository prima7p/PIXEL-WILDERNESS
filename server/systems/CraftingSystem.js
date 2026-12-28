const RECIPES = require('../config/recipes');
const ITEMS = require('../config/items');

/**
 * Server-validated Crafting System.
 */
class CraftingSystem {
  constructor(worldManager) {
    this.world = worldManager;
    this.recipeMap = new Map(RECIPES.map((r) => [r.id, r]));
  }

  craft(player, recipeId) {
    if (!player.alive) {
      return { ok: false, error: 'Cannot craft while defeated.' };
    }
    const recipe = this.recipeMap.get(recipeId);
    if (!recipe) {
      return { ok: false, error: 'Unknown crafting recipe.' };
    }

    const inv = this.world.inventorySystem;
    if (!inv.hasItems(player, recipe.ingredients)) {
      return { ok: false, error: 'Not enough materials to craft this item.' };
    }

    // Verify player has room AFTER simulating ingredient consumption (handles full 24/24 bag with exact mats!)
    const outputItem = Object.hasOwn(ITEMS, recipe.outputItem) ? ITEMS[recipe.outputItem] : null;
    if (!outputItem) return { ok: false, error: 'Invalid output item.' };

    const hasSpace = this._canFit(player, recipe.outputItem, recipe.outputQty, recipe.ingredients);
    if (!hasSpace) {
      return { ok: false, error: 'Inventory is full! Free a slot before crafting.' };
    }

    inv.consumeItems(player, recipe.ingredients);
    inv.addItem(player, recipe.outputItem, recipe.outputQty);

    this.world.questSystem.recordCraft(player, outputItem);
    this.world.emitPlayerInventory(player);
    this.world.savePlayerAsync(player);

    return {
      ok: true,
      itemId: recipe.outputItem,
      quantity: recipe.outputQty,
      message: `Crafted ${recipe.outputQty}x ${outputItem.name}!`
    };
  }

  _canFit(player, itemId, qty, ingredients = {}) {
    const def = ITEMS[itemId];
    const maxStack = def?.maxStack || 1;
    // Clone slot counts and simulate removing ingredients first
    const sim = player.inventory.slots.map((s) => (s ? { itemId: s.itemId, quantity: s.quantity } : null));
    for (const [reqId, reqQty] of Object.entries(ingredients || {})) {
      let need = Math.floor(reqQty);
      for (let i = sim.length - 1; i >= 0 && need > 0; i--) {
        if (sim[i] && sim[i].itemId === reqId) {
          const take = Math.min(sim[i].quantity, need);
          sim[i].quantity -= take;
          need -= take;
          if (sim[i].quantity <= 0) sim[i] = null;
        }
      }
    }
    let remaining = qty;
    for (const s of sim) {
      if (!s) {
        remaining -= maxStack;
      } else if (s.itemId === itemId && s.quantity < maxStack) {
        remaining -= maxStack - s.quantity;
      }
      if (remaining <= 0) return true;
    }
    return false;
  }
}

module.exports = CraftingSystem;
