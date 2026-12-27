import { RARITY_COLORS } from '../config/clientConfig.js';

const PERF_SUMMARIES = {
  low: 'LOW: Outline + ✓/✖ + Stat langsung • Tanpa partikel, glow, atau shake • Sprite reuse • Panel tersembunyi dijeda',
  medium: 'MEDIUM: Efek seimbang • Batas efek bersamaan • Sprite reuse aktif • Panel tersembunyi dijeda',
  high: 'HIGH: Efek penuh • Sprite reuse aktif • Panel tersembunyi dijeda'
};

/**
 * Inventory & Equipment Panel with Low/Medium/High Performance & Compatibility presets,
 * reusable DOM & sprite nodes (zero innerHTML teardown churn), direct stat-change feedback,
 * drag-and-drop slot swapping/equipping with ✓/✖ validation, and one-click Use/Equip/Unequip.
 */
export class InventoryUI {
  constructor(app) {
    this.app = app;
    this.dragFromIndex = null;
    this.perfPreset = 'medium';
    this.domReady = false;
    this.equipNodes = [];
    this.bagNodes = [];
    this.prevStats = null;
    this.feedbackTimer = null;

    try {
      const saved = localStorage.getItem('pw_perf_preset');
      if (saved === 'low' || saved === 'medium' || saved === 'high') this.perfPreset = saved;
    } catch {}

    document.querySelectorAll('[data-perf-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setPerformancePreset(btn.dataset.perfPreset || 'medium');
        this.app.audio.playSfx('ui_click');
      });
    });
    this.setPerformancePreset(this.perfPreset);
  }

  setPerformancePreset(preset) {
    this.perfPreset = preset;
    try { localStorage.setItem('pw_perf_preset', preset); } catch {}
    document.body.classList.remove('perf-low', 'perf-medium', 'perf-high');
    document.body.classList.add(`perf-${preset}`);
    document.querySelectorAll('[data-perf-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.perfPreset === preset);
    });
    const sum = document.getElementById('inv-perf-summary');
    if (sum) sum.textContent = PERF_SUMMARIES[preset] || PERF_SUMMARIES.medium;
  }

  onVisibilityChange(visible) {
    const panel = document.getElementById('panel-inventory');
    if (panel) panel.classList.toggle('panel-anim-paused', !visible);
    if (!visible) {
      this.dragFromIndex = null;
      for (const n of this.equipNodes) n.box.classList.remove('drop-valid', 'drop-invalid');
      for (const n of this.bagNodes) n.cell.classList.remove('drop-valid', 'drop-invalid');
    }
  }

  _showStatFeedback(msg, tone = 'up') {
    const el = document.getElementById('inv-stat-feedback');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden', 'delta-down', 'delta-invalid');
    if (tone === 'down') el.classList.add('delta-down');
    if (tone === 'invalid') el.classList.add('delta-invalid');
    if (this.feedbackTimer) clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  _ensureDom() {
    if (this.domReady) return;
    const eqWrap = document.getElementById('equip-slots');
    const grid = document.getElementById('inventory-grid');
    if (!eqWrap || !grid) return;

    eqWrap.innerHTML = '';
    this.equipNodes = [];
    for (const slotName of ['weapon', 'armor', 'tool']) {
      const row = document.createElement('div');
      row.className = 'equip-row';

      const box = document.createElement('div');
      box.className = 'slot-box';

      const img = document.createElement('img');
      img.alt = slotName;
      img.style.display = 'none';

      const keyEl = document.createElement('span');
      keyEl.className = 'slot-key';
      keyEl.textContent = slotName[0].toUpperCase();

      const validSym = document.createElement('span');
      validSym.className = 'slot-status-badge valid-sym';
      validSym.textContent = '✓';

      const invalidSym = document.createElement('span');
      invalidSym.className = 'slot-status-badge invalid-sym';
      invalidSym.textContent = '✖';

      box.append(img, keyEl, validSym, invalidSym);

      const lbl = document.createElement('div');
      const titleEl = document.createElement('strong');
      titleEl.style.textTransform = 'uppercase';
      titleEl.textContent = slotName;
      const br = document.createElement('br');
      const nameEl = document.createElement('span');
      nameEl.textContent = 'Empty';
      lbl.append(titleEl, br, nameEl);

      box.addEventListener('click', () => {
        const itemId = this.app.state.equipment?.[slotName];
        if (itemId) {
          this.app.network.send('inventory:unequip', { equipSlot: slotName }).then((res) => {
            if (res.ok) this.app.ui.toast(res.message, 'info');
            else this.app.ui.toast(res.error, 'error');
          });
        }
      });
      box.addEventListener('mouseenter', () => {
        const itemId = this.app.state.equipment?.[slotName];
        const def = itemId ? this.app.network.catalog?.items?.[itemId] : null;
        if (def) this._showTooltip(def);
      });
      box.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (this.dragFromIndex === null) return;
        const src = this.app.state.inventory?.slots?.[this.dragFromIndex];
        const def = src ? this.app.network.catalog?.items?.[src.itemId] : null;
        const valid = Boolean(def && def.equipSlot === slotName);
        box.classList.toggle('drop-valid', valid);
        box.classList.toggle('drop-invalid', !valid);
      });
      box.addEventListener('dragleave', () => box.classList.remove('drop-valid', 'drop-invalid'));
      box.addEventListener('drop', (e) => {
        e.preventDefault();
        box.classList.remove('drop-valid', 'drop-invalid');
        if (this.dragFromIndex === null) return;
        const idx = this.dragFromIndex;
        this.dragFromIndex = null;
        const src = this.app.state.inventory?.slots?.[idx];
        const def = src ? this.app.network.catalog?.items?.[src.itemId] : null;
        if (def && def.equipSlot === slotName) {
          this.useSlot(idx);
        } else {
          this._showStatFeedback(`✖ ${def?.name || 'Item'} tidak cocok untuk ${slotName.toUpperCase()}`, 'invalid');
          this.app.audio.playSfx('hit');
        }
      });

      row.append(box, lbl);
      eqWrap.appendChild(row);
      this.equipNodes.push({ slotName, box, img, keyEl, nameEl, itemId: null });
    }

    grid.innerHTML = '';
    this.bagNodes = [];
    for (let i = 0; i < 24; i++) {
      const cell = document.createElement('div');
      cell.className = 'slot-box';

      if (i < 8) {
        const key = document.createElement('span');
        key.className = 'slot-key';
        key.textContent = String(i + 1);
        cell.appendChild(key);
      }

      const img = document.createElement('img');
      img.alt = '';
      img.style.display = 'none';

      const qtyEl = document.createElement('span');
      qtyEl.className = 'slot-qty';
      qtyEl.style.display = 'none';

      const validSym = document.createElement('span');
      validSym.className = 'slot-status-badge valid-sym';
      validSym.textContent = '✓';

      cell.append(img, qtyEl, validSym);

      cell.addEventListener('mouseenter', () => {
        const slot = this.app.state.inventory?.slots?.[i];
        const def = slot ? this.app.network.catalog?.items?.[slot.itemId] : null;
        if (def) this._showTooltip(def);
      });
      cell.addEventListener('click', () => {
        if (this.app.state.inventory?.slots?.[i]) this.useSlot(i);
      });
      cell.addEventListener('dragstart', () => {
        if (this.app.state.inventory?.slots?.[i]) this.dragFromIndex = i;
      });
      cell.addEventListener('dragend', () => {
        for (const b of this.bagNodes) b.cell.classList.remove('drop-valid');
        for (const eq of this.equipNodes) eq.box.classList.remove('drop-valid', 'drop-invalid');
      });
      cell.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (this.dragFromIndex !== null && this.dragFromIndex !== i) cell.classList.add('drop-valid');
      });
      cell.addEventListener('dragleave', () => cell.classList.remove('drop-valid'));
      cell.addEventListener('drop', (e) => {
        e.preventDefault();
        cell.classList.remove('drop-valid');
        if (this.dragFromIndex !== null && this.dragFromIndex !== i) {
          this.app.network.send('inventory:move', { fromIndex: this.dragFromIndex, toIndex: i });
          this.app.audio.playSfx('ui_click');
        }
        this.dragFromIndex = null;
      });

      grid.appendChild(cell);
      this.bagNodes.push({ index: i, cell, img, qtyEl, itemId: null, quantity: 0 });
    }

    this.domReady = true;
  }

  render() {
    this._ensureDom();
    const inv = this.app.state.inventory;
    const eq = this.app.state.equipment || {};
    const catalog = this.app.network.catalog?.items || {};
    const icons = window.PW_ITEM_ICONS || {};

    // Direct stat-change feedback on equip/unequip
    const atk = (eq.weapon && catalog[eq.weapon]?.damage) || 10;
    const def = (eq.armor && catalog[eq.armor]?.defense) || 0;
    if (this.prevStats) {
      const dAtk = atk - this.prevStats.atk;
      const dDef = def - this.prevStats.def;
      if (dAtk !== 0 || dDef !== 0) {
        const parts = [];
        if (dAtk !== 0) parts.push(`ATK ${dAtk > 0 ? `+${dAtk}` : dAtk}`);
        if (dDef !== 0) parts.push(`DEF ${dDef > 0 ? `+${dDef}` : dDef}`);
        const net = dAtk + dDef;
        this._showStatFeedback(`${net >= 0 ? '✓' : '▼'} Stat: ${parts.join(' • ')}`, net >= 0 ? 'up' : 'down');
      }
    }
    this.prevStats = { atk, def };

    for (const node of this.equipNodes) {
      const itemId = eq[node.slotName] || null;
      const defItem = itemId ? catalog[itemId] : null;
      if (itemId && icons[itemId]) {
        if (node.itemId !== itemId) {
          node.img.src = icons[itemId];
          node.img.alt = itemId;
        }
        node.img.style.display = 'block';
        node.keyEl.style.display = 'none';
      } else {
        node.img.style.display = 'none';
        node.keyEl.style.display = '';
      }
      node.itemId = itemId;
      node.nameEl.style.color = defItem ? RARITY_COLORS[defItem.rarity] : '#64748b';
      node.nameEl.textContent = defItem ? defItem.name : 'Empty';
    }

    const slots = inv?.slots || new Array(24).fill(null);
    for (let i = 0; i < this.bagNodes.length; i++) {
      const node = this.bagNodes[i];
      const slot = slots[i] || null;
      const defItem = slot ? catalog[slot.itemId] : null;
      node.cell.draggable = Boolean(slot);

      if (slot && defItem) {
        if (icons[slot.itemId]) {
          if (node.itemId !== slot.itemId) {
            node.img.src = icons[slot.itemId];
            node.img.alt = slot.itemId;
          }
          node.img.style.display = 'block';
        } else {
          node.img.style.display = 'none';
        }
        if (slot.quantity > 1) {
          if (node.quantity !== slot.quantity || node.qtyEl.style.display === 'none') {
            node.qtyEl.textContent = String(slot.quantity);
          }
          node.qtyEl.style.display = '';
        } else {
          node.qtyEl.style.display = 'none';
        }
        node.cell.style.borderColor = RARITY_COLORS[defItem.rarity] || '#3b4a66';
        node.itemId = slot.itemId;
        node.quantity = slot.quantity;
      } else if (node.itemId !== null) {
        node.img.style.display = 'none';
        node.qtyEl.style.display = 'none';
        node.cell.style.borderColor = '';
        node.itemId = null;
        node.quantity = 0;
      }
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
