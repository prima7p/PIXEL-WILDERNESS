import { RARITY_COLORS } from '../config/clientConfig.js';

/**
 * Inventory & Equipment Panel with native HTML5 Drag-and-Drop slot swapping,
 * item rarity tooltips, and one-click Use/Equip/Unequip.
 */
export class InventoryUI {
  constructor(app) {
    this.app = app;
    this.dragFromIndex = null;
  }

  render() {
    const inv = this.app.state.inventory;
    const eq = this.app.state.equipment || {};
    const catalog = this.app.network.catalog?.items || {};
    const icons = window.PW_ITEM_ICONS || {};

    // Equipment slots
    const eqWrap = document.getElementById('equip-slots');
    eqWrap.innerHTML = '';
    for (const slotName of ['weapon', 'armor', 'tool']) {
      const itemId = eq[slotName];
      const def = itemId ? catalog[itemId] : null;
      const row = document.createElement('div');
      row.className = 'equip-row';

      const box = document.createElement('div');
      box.className = `slot-box${def?.rarity ? ` rarity-${def.rarity}` : ''}`;
      if (itemId && icons[itemId]) {
        box.innerHTML = `<img src="${icons[itemId]}" alt="${itemId}" />`;
      } else {
        box.innerHTML = `<span class="slot-key">${slotName[0].toUpperCase()}</span>`;
      }
      box.addEventListener('click', () => {
        if (itemId) {
          this.app.network.send('inventory:unequip', { equipSlot: slotName }).then((res) => {
            if (res.ok) this.app.ui.toast(res.message, 'info');
            else this.app.ui.toast(res.error, 'error');
          });
        }
      });
      box.addEventListener('mouseenter', () => {
        if (def) this._showTooltip(def);
      });

      const lbl = document.createElement('div');
      lbl.innerHTML = `<strong style="text-transform:uppercase">${slotName}</strong><br/><span style="color:${def ? RARITY_COLORS[def.rarity] : '#64748b'}">${def ? def.name : 'Empty'}</span>`;
      row.appendChild(box);
      row.appendChild(lbl);
      eqWrap.appendChild(row);
    }

    // 24-slot backpack grid
    const grid = document.getElementById('inventory-grid');
    grid.innerHTML = '';
    const slots = inv?.slots || new Array(24).fill(null);

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const def = slot ? catalog[slot.itemId] : null;
      const cell = document.createElement('div');
      cell.className = 'slot-box';
      cell.draggable = Boolean(slot);
      if (i < 8) cell.innerHTML = `<span class="slot-key">${i + 1}</span>`;

      if (slot && def) {
        if (icons[slot.itemId]) cell.innerHTML += `<img src="${icons[slot.itemId]}" alt="${slot.itemId}" />`;
        if (slot.quantity > 1) cell.innerHTML += `<span class="slot-qty">${slot.quantity}</span>`;
        if (def.rarity) cell.classList.add(`rarity-${def.rarity}`);
        cell.style.borderColor = RARITY_COLORS[def.rarity] || '#3b4a66';

        cell.addEventListener('mouseenter', () => this._showTooltip(def));
        cell.addEventListener('click', () => this.useSlot(i));
      }

      // Drag & Drop handlers
      cell.addEventListener('dragstart', () => {
        this.dragFromIndex = i;
      });
      cell.addEventListener('dragover', (e) => {
        e.preventDefault();
      });
      cell.addEventListener('drop', (e) => {
        e.preventDefault();
        if (this.dragFromIndex !== null && this.dragFromIndex !== i) {
          this.app.network.send('inventory:move', { fromIndex: this.dragFromIndex, toIndex: i });
          this.app.audio.playSfx('ui_click');
        }
        this.dragFromIndex = null;
      });

      grid.appendChild(cell);
    }
  }

  useSlot(slotIndex) {
    this.app.network.send('inventory:use', { slotIndex }).then((res) => {
      if (!res.ok) {
        if (res.error) this.app.ui.toast(res.error, 'info');
        return;
      }
      if (res.action === 'select_build' && res.buildingType) {
        this.app.ui.closeAllModals();
        this.app.ui.buildingUI.startBuildMode(res.buildingType);
        return;
      }
      this.app.audio.playSfx(res.action === 'consumed' ? 'heal' : 'ui_click');
      if (res.message) this.app.ui.toast(res.message, 'success');
    });
  }

  _showTooltip(def) {
    const tip = document.getElementById('item-tooltip');
    const color = RARITY_COLORS[def.rarity] || '#fff';
    const extras = [];
    if (def.damage) extras.push(`ATK: ${def.damage}`);
    if (def.defense) extras.push(`DEF: +${def.defense}`);
    if (def.maxHpBonus) extras.push(`Max HP: +${def.maxHpBonus}`);
    if (def.gatherPower) extras.push(`Gather: ${def.gatherPower}`);
    if (def.hungerRestore) extras.push(`Hunger: +${def.hungerRestore}`);
    if (def.thirstRestore) extras.push(`Thirst: +${def.thirstRestore}`);
    if (def.hpRestore) extras.push(`Heal: +${def.hpRestore}`);

    tip.innerHTML = `
      <strong style="color:${color}">${def.name}</strong>
      <span style="color:#94a3b8;text-transform:uppercase;font-size:10px">[${def.rarity} ${def.category}]</span>
      <div style="margin:4px 0;color:#cbd5e1">${def.description || ''}</div>
      ${extras.length ? `<div style="color:#fde047">${extras.join(' • ')}</div>` : ''}
    `;
  }
}
