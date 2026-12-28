export class BuildingUI {
  constructor(app) {
    this.app = app;
    this.inspectingUid = null;
  }

  renderPalette() {
    const buildings = this.app.network.catalog?.buildings || {};
    const items = this.app.network.catalog?.items || {};
    const icons = window.PW_ITEM_ICONS || {};

    const towersGrid = document.getElementById('build-towers-grid');
    const structGrid = document.getElementById('build-structures-grid');
    towersGrid.innerHTML = '';
    structGrid.innerHTML = '';

    for (const def of Object.values(buildings)) {
      const costText = Object.entries(def.cost || {})
        .map(([k, v]) => `${items[k]?.name || k}: ${v}`)
        .join(', ');

      const card = document.createElement('div');
      card.className = 'build-card';
      card.innerHTML = `
        <div class="build-card-head">
          ${icons[def.id] ? `<img src="${icons[def.id]}" alt="${def.id}" />` : ''}
          <span>${def.name}</span>
        </div>
        <div class="muted-text" style="margin:2px 0 4px">${def.description}</div>
        ${def.isTower ? `<div style="color:#7dd3fc">DMG ${def.damage} • RNG ${def.range}</div>` : `<div style="color:#86efac">HP ${def.maxHp}</div>`}
        <div style="color:#fde047;margin-top:3px">${costText}</div>
      `;
      card.addEventListener('click', () => {
        this.app.ui.closeAllModals();
        this.startBuildMode(def.id);
      });

      if (def.isTower) towersGrid.appendChild(card);
      else structGrid.appendChild(card);
    }
  }

  startBuildMode(buildingType) {
    const def = this.app.network.catalog?.buildings?.[buildingType];
    if (!def || !window.PW_WORLD_SCENE) return;
    window.PW_WORLD_SCENE.buildPreview.enter(buildingType, def);
    this.app.ui.onBuildModeChanged(def.name);
    this.app.audio.playSfx('ui_click');
  }

  openInspect(buildingData) {
    this.inspectingUid = buildingData.uid;
    this.app.ui.openModal('panel-inspect');
    this._renderInspect(buildingData);
  }

  refreshIfInspecting(buildingData) {
    const panel = document.getElementById('panel-inspect');
    if (!panel.classList.contains('hidden') && this.inspectingUid === buildingData.uid) {
      this._renderInspect(buildingData);
    }
  }

  _renderInspect(b) {
    const def = this.app.network.catalog?.buildings?.[b.type] || {};
    const items = this.app.network.catalog?.items || {};
    document.getElementById('inspect-title').textContent = `${b.name} (Level ${b.level}/${def.maxLevel || 5})`;

    const nextCost = b.nextUpgradeCost || (() => {
      const c = {};
      for (const [k, v] of Object.entries(def.upgradeCost || def.cost || {})) {
        c[k] = Math.ceil(v * (1 + (b.level - 1) * 0.45));
      }
      return c;
    })();
    const costLabel = Object.entries(nextCost)
      .map(([k, v]) => `${items[k]?.name || k} x${v}`)
      .join(', ');

    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const body = document.getElementById('inspect-body');
    const towerStatsHtml = b.isTower
      ? `
        <p><strong>Damage:</strong> ${Math.round(def.damage * (1 + (b.level - 1) * 0.30))} •
           <strong>Range:</strong> ${Math.round(def.range * (1 + (b.level - 1) * 0.06))} •
           <strong>Kills:</strong> ${b.kills || 0}</p>
        <label>Target Priority
          <select id="inspect-target-mode">
            <option value="nearest" ${b.targetMode === 'nearest' ? 'selected' : ''}>Nearest Monster</option>
            <option value="lowest_hp" ${b.targetMode === 'lowest_hp' ? 'selected' : ''}>Lowest HP</option>
            <option value="strongest" ${b.targetMode === 'strongest' ? 'selected' : ''}>Strongest / Boss</option>
          </select>
        </label>
      `
      : '';

    body.innerHTML = `
      <p><strong>HP:</strong> ${b.hp} / ${b.maxHp} • <strong>Owner:</strong> ${esc(b.ownerName || 'Survivor')}</p>
      ${towerStatsHtml}
      <p class="muted-text">Upgrade Cost: ${b.level >= (def.maxLevel || 5) ? 'MAX LEVEL' : costLabel}</p>
      <div class="inline-btns" style="margin-bottom:12px">
        <button id="btn-bld-upgrade" class="px-btn px-btn-primary px-btn-sm" ${b.level >= (def.maxLevel || 5) ? 'disabled' : ''}>⬆ UPGRADE</button>
        <button id="btn-bld-repair" class="px-btn px-btn-accent px-btn-sm" ${b.hp >= b.maxHp ? 'disabled' : ''}>🔧 REPAIR</button>
        <button id="btn-bld-demolish" class="px-btn px-btn-danger px-btn-sm">✖ DEMOLISH</button>
      </div>
      <div id="inspect-storage-section"></div>
    `;

    body.querySelector('#btn-bld-upgrade')?.addEventListener('click', () => {
      this.app.network.send('building:upgrade', { uid: b.uid }).then((res) => {
        if (res.ok) {
          this.app.audio.playSfx('levelup');
          this.app.ui.toast(res.message, 'success');
        } else {
          this.app.ui.toast(res.error, 'error');
        }
      });
    });

    body.querySelector('#btn-bld-repair')?.addEventListener('click', () => {
      this.app.network.send('building:repair', { uid: b.uid }).then((res) => {
        if (res.ok) {
          this.app.audio.playSfx('build');
          this.app.ui.toast(res.message, 'success');
        } else {
          this.app.ui.toast(res.error, 'error');
        }
      });
    });

    body.querySelector('#btn-bld-demolish')?.addEventListener('click', () => {
      this.app.network.send('building:demolish', { uid: b.uid }).then((res) => {
        if (res.ok) {
          this.app.audio.playSfx('hit');
          this.app.ui.toast(res.message, 'info');
          this.app.ui.closeAllModals();
        } else {
          this.app.ui.toast(res.error, 'error');
        }
      });
    });

    body.querySelector('#inspect-target-mode')?.addEventListener('change', (e) => {
      this.app.network.send('tower:setMode', { uid: b.uid, mode: e.target.value });
      this.app.ui.toast(`Tower target mode: ${e.target.value}`, 'info');
    });

    // Storage Chest transfer section
    if (b.type === 'storage_chest') {
      this._renderStorageUI(body.querySelector('#inspect-storage-section'), b);
    }
  }

  _renderStorageUI(container, b) {
    const icons = window.PW_ITEM_ICONS || {};
    container.innerHTML = `
      <div class="divider"></div>
      <h3>STORAGE CHEST (Click chest item to withdraw • Click backpack item to deposit)</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div>
          <div class="muted-text">Chest Contents</div>
          <div id="chest-slots-grid" class="inv-grid" style="grid-template-columns:repeat(4,48px)"></div>
        </div>
        <div>
          <div class="muted-text">Your Backpack</div>
          <div id="chest-player-grid" class="inv-grid" style="grid-template-columns:repeat(4,48px)"></div>
        </div>
      </div>
    `;

    const chestGrid = container.querySelector('#chest-slots-grid');
    (b.storage || []).forEach((slot, idx) => {
      const box = document.createElement('div');
      box.className = 'slot-box';
      if (slot) {
        if (icons[slot.itemId]) box.innerHTML = `<img src="${icons[slot.itemId]}" />`;
        box.innerHTML += `<span class="slot-qty">${slot.quantity}</span>`;
        box.title = `Withdraw ${slot.itemId}`;
        box.addEventListener('click', () => {
          this.app.network.send('storage:transfer', {
            buildingUid: b.uid,
            direction: 'withdraw',
            slotIndex: idx,
            quantity: slot.quantity
          }).then((res) => { if (res && !res.ok) this.app.ui.toast(res.error || 'Transfer failed.', 'error'); });
        });
      }
      chestGrid.appendChild(box);
    });

    const pGrid = container.querySelector('#chest-player-grid');
    (this.app.state.inventory?.slots || []).forEach((slot, idx) => {
      const box = document.createElement('div');
      box.className = 'slot-box';
      if (slot) {
        if (icons[slot.itemId]) box.innerHTML = `<img src="${icons[slot.itemId]}" />`;
        box.innerHTML += `<span class="slot-qty">${slot.quantity}</span>`;
        box.title = `Deposit ${slot.itemId}`;
        box.addEventListener('click', () => {
          this.app.network.send('storage:transfer', {
            buildingUid: b.uid,
            direction: 'deposit',
            slotIndex: idx,
            quantity: slot.quantity
          }).then((res) => { if (res && !res.ok) this.app.ui.toast(res.error || 'Transfer failed.', 'error'); });
        });
      }
      pGrid.appendChild(box);
    });
  }
}
