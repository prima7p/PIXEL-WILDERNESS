import { RARITY_COLORS } from '../config/clientConfig.js';

/**
 * Crafting Menu UI with category tabs, live material check, and server-validated crafting.
 */
export class CraftingUI {
  constructor(app) {
    this.app = app;
    this.activeCategory = 'all';
  }

  _countOwned(itemId) {
    let total = 0;
    for (const s of this.app.state.inventory?.slots || []) {
      if (s && s.itemId === itemId) total += s.quantity;
    }
    return total;
  }

  render() {
    const catalog = this.app.network.catalog;
    if (!catalog) return;

    const categories = [
      { id: 'all', label: 'All' },
      { id: 'weapon', label: 'Weapons' },
      { id: 'tool', label: 'Tools' },
      { id: 'armor', label: 'Armor' },
      { id: 'food', label: 'Food' },
      { id: 'potion', label: 'Potions' },
      { id: 'building', label: 'Base' },
      { id: 'tower', label: 'Towers' },
      { id: 'special', label: 'Special' }
    ];

    const tabs = document.getElementById('craft-category-tabs');
    tabs.innerHTML = '';
    for (const c of categories) {
      const btn = document.createElement('button');
      btn.className = `px-tab${c.id === this.activeCategory ? ' active' : ''}`;
      btn.textContent = c.label;
      btn.addEventListener('click', () => {
        this.activeCategory = c.id;
        this.render();
      });
      tabs.appendChild(btn);
    }

    const list = document.getElementById('crafting-list');
    list.innerHTML = '';
    const icons = window.PW_ITEM_ICONS || {};

    const recipes = catalog.recipes.filter(
      (r) => this.activeCategory === 'all' || r.category === this.activeCategory
    );

    for (const r of recipes) {
      const out = catalog.items[r.outputItem];
      if (!out) continue;

      let canCraft = true;
      const ingHtml = Object.entries(r.ingredients)
        .map(([itemId, req]) => {
          const have = this._countOwned(itemId);
          if (have < req) canCraft = false;
          const itemName = catalog.items[itemId]?.name || itemId;
          return `<span class="ing-tag ${have >= req ? 'ing-ok' : 'ing-miss'}">${itemName} ${have}/${req}</span>`;
        })
        .join('');

      const row = document.createElement('div');
      row.className = 'recipe-row';
      row.innerHTML = `
        <div class="recipe-left">
          ${icons[out.id] ? `<img src="${icons[out.id]}" alt="${out.id}" />` : ''}
          <div>
            <div><strong style="color:${RARITY_COLORS[out.rarity] || '#f8fafc'}">${out.name}</strong> ${r.outputQty > 1 ? `x${r.outputQty}` : ''}</div>
            <div style="margin-top:2px">${ingHtml}</div>
          </div>
        </div>
        <button class="px-btn px-btn-sm ${canCraft ? 'px-btn-primary' : ''}" ${canCraft ? '' : 'disabled'}>CRAFT</button>
      `;

      row.querySelector('button').addEventListener('click', () => {
        this.app.network.send('crafting:craft', { recipeId: r.id }).then((res) => {
          if (res.ok) {
            this.app.audio.playSfx('build');
            this.app.ui.toast(res.message, 'success');
            this.render();
          } else {
            this.app.ui.toast(res.error || 'Crafting failed.', 'error');
          }
        });
      });

      list.appendChild(row);
    }
  }
}
