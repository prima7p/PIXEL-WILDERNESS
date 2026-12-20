/**
 * Building & 10-Tower Arsenal Palette UI + Tower Upgrade Guide & Inspector
 * (Tier Stepper Lv.1-5, Before -> After Stat Delta Preview, Owned/Required Cost Chips,
 * Target Priority Segmented Buttons, Elemental Combo Guide, Live Range Ring, & Storage Chest).
 */
export class BuildingUI {
  constructor(app) {
    this.app = app;
    this.inspectingUid = null;
    this.activeTowerFilter = 'all';
  }

  _countOwned(itemId) {
    const res = this.app.state.resources || {};
    if (res[itemId] != null) return res[itemId];
    let total = 0;
    for (const s of this.app.state.inventory?.slots || []) {
      if (s && s.itemId === itemId) total += s.quantity || 0;
    }
    return total;
  }

  _canAfford(costObj, directItemId = null) {
    if (directItemId && this._countOwned(directItemId) >= 1) return true;
    for (const [itemId, qty] of Object.entries(costObj || {})) {
      if (this._countOwned(itemId) < qty) return false;
    }
    return true;
  }

  _renderCostChipsHtml(costObj) {
    const items = this.app.network.catalog?.items || {};
    const icons = window.PW_ITEM_ICONS || {};
    return Object.entries(costObj || {})
      .map(([itemId, need]) => {
        const have = this._countOwned(itemId);
        const ok = have >= need;
        const name = items[itemId]?.name || itemId.replace(/_/g, ' ');
        const icon = icons[itemId] ? `<img src="${icons[itemId]}" alt="${name}" />` : '';
        return `<span class="cost-chip ${ok ? 'ok' : 'miss'}" title="${name}: ${have}/${need}">${icon}<span>${have}/${need}</span></span>`;
      })
      .join('');
  }

  _calcTowerStats(def, level) {
    const lv = Math.max(1, level || 1);
    const dmg = def.damage ? Math.round(def.damage * (1 + (lv - 1) * 0.35)) : 0;
    const range = def.range ? Math.round(def.range * (1 + (lv - 1) * 0.08)) : 0;
    const rateMs = def.fireRateMs ? Math.max(180, Math.round(def.fireRateMs * Math.pow(0.92, lv - 1))) : 0;
    const dps = rateMs > 0 ? Math.round((dmg / (rateMs / 1000)) * 10) / 10 : 0;
    const auraSpd = def.auraSpeedBonus ? Math.round((def.auraSpeedBonus + (lv - 1) * 0.05) * 100) : 0;
    const auraRng = def.auraRangeBonus ? Math.round((def.auraRangeBonus + (lv - 1) * 0.03) * 100) : 0;
    const chain = def.chainCount ? def.chainCount + Math.floor((lv - 1) / 2) : 0;
    const pierce = def.pierceCount ? def.pierceCount + (lv >= 4 ? 1 : 0) : 0;
    const beamMax = def.beamMaxMult ? (def.beamMaxMult + (lv - 1) * 0.15).toFixed(2) : null;
    return { dmg, range, rateMs, dps, auraSpd, auraRng, chain, pierce, beamMax };
  }

  renderPalette() {
    const buildings = this.app.network.catalog?.buildings || {};
    const icons = window.PW_ITEM_ICONS || {};

    const filterBar = document.getElementById('build-tower-filters');
    const towersGrid = document.getElementById('build-towers-grid');
    const guidePane = document.getElementById('build-upgrade-guide');
    const structGrid = document.getElementById('build-structures-grid');
    if (!towersGrid || !structGrid) return;

    const allTowers = Object.values(buildings).filter((b) => b.isTower);
    const allStructs = Object.values(buildings).filter((b) => !b.isTower);

    // 1. Render Category Filter & Upgrade Guide Tab Strip
    if (filterBar) {
      const counts = {
        all: allTowers.length,
        dps: allTowers.filter((t) => t.role === 'dps').length,
        aoe: allTowers.filter((t) => t.role === 'aoe').length,
        control: allTowers.filter((t) => t.role === 'control').length,
        support: allTowers.filter((t) => t.role === 'support').length
      };
      const tabs = [
        { id: 'all', label: `ALL (${counts.all})` },
        { id: 'dps', label: `⚔ DPS (${counts.dps})` },
        { id: 'aoe', label: `💥 AOE (${counts.aoe})` },
        { id: 'control', label: `❄ CONTROL (${counts.control})` },
        { id: 'support', label: `📯 SUPPORT (${counts.support})` },
        { id: 'guide', label: '📖 UPGRADE & COMBO GUIDE' }
      ];
      filterBar.innerHTML = tabs
        .map(
          (t) =>
            `<button type="button" class="px-tab${this.activeTowerFilter === t.id ? ' active' : ''}" data-tower-filter="${t.id}">${t.label}</button>`
        )
        .join('');
      filterBar.querySelectorAll('[data-tower-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.activeTowerFilter = btn.dataset.towerFilter;
          this.app.audio?.playSfx('ui_click');
          this.renderPalette();
        });
      });
    }

    // 2. Render Tower Arsenal Grid OR Interactive Upgrade & Synergy Guide
    if (this.activeTowerFilter === 'guide') {
      towersGrid.classList.add('hidden');
      if (guidePane) {
        guidePane.classList.remove('hidden');
        this._renderUpgradeGuide(guidePane);
      }
    } else {
      towersGrid.classList.remove('hidden');
      if (guidePane) guidePane.classList.add('hidden');
      towersGrid.innerHTML = '';

      const filtered = allTowers.filter((t) => this.activeTowerFilter === 'all' || t.role === this.activeTowerFilter);
      for (const def of filtered) {
        const affordable = this._canAfford(def.cost, def.id);
        const s1 = this._calcTowerStats(def, 1);
        const role = (def.role || 'dps').toUpperCase();
        const statLine = def.isSupportTower
          ? `AURA +${s1.auraSpd}% SPD • +${s1.auraRng}% RNG • R${s1.range}`
          : def.isBeamTower
            ? `DMG ${s1.dmg} (×${s1.beamMax}) • RNG ${s1.range}`
            : def.pierceCount
              ? `DMG ${s1.dmg} • PIERCE ${s1.pierce} • RNG ${s1.range}`
              : `DMG ${s1.dmg} • RNG ${s1.range} • ${(s1.rateMs / 1000).toFixed(2)}s`;

        const card = document.createElement('div');
        card.className = `build-card tower-card role-${def.role || 'dps'}${affordable ? ' affordable' : ''}`;
        card.innerHTML = `
          <div class="build-card-top">
            <div class="build-card-head">
              ${icons[def.id] ? `<img src="${icons[def.id]}" alt="${def.name}" />` : ''}
              <div>
                <div class="build-card-name">${def.name}</div>
                <span class="role-badge role-${def.role || 'dps'}">${role}</span>
              </div>
            </div>
            ${affordable ? '<span class="ready-pill">✓ READY</span>' : ''}
          </div>
          <div class="build-card-stat">${statLine}</div>
          <div class="muted-text build-card-desc">${def.description}</div>
          ${def.synergyHint ? `<div class="build-card-syn">⚡ ${def.synergyHint}</div>` : ''}
          <div class="cost-chips-row">${this._renderCostChipsHtml(def.cost)}</div>
        `;
        card.addEventListener('click', () => {
          this.app.ui.closeAllModals();
          this.startBuildMode(def.id);
        });
        towersGrid.appendChild(card);
      }
    }

    // 3. Render Base Structures, Core & Traps
    structGrid.innerHTML = '';
    for (const def of allStructs) {
      const affordable = this._canAfford(def.cost, def.id);
      const card = document.createElement('div');
      card.className = `build-card${affordable ? ' affordable' : ''}`;
      card.innerHTML = `
        <div class="build-card-top">
          <div class="build-card-head">
            ${icons[def.id] ? `<img src="${icons[def.id]}" alt="${def.name}" />` : ''}
            <span class="build-card-name">${def.name}</span>
          </div>
          ${affordable ? '<span class="ready-pill">✓</span>' : ''}
        </div>
        <div class="muted-text build-card-desc">${def.description}</div>
        <div style="color:#86efac;font-size:10px;font-weight:700;margin-bottom:4px">HP ${def.maxHp} • MAX LV.${def.maxLevel || 3}</div>
        <div class="cost-chips-row">${this._renderCostChipsHtml(def.cost)}</div>
      `;
      card.addEventListener('click', () => {
        this.app.ui.closeAllModals();
        this.startBuildMode(def.id);
      });
      structGrid.appendChild(card);
    }
  }

  _renderUpgradeGuide(container) {
    container.innerHTML = `
      <div class="guide-section">
        <h3>⚡ 5 ELEMENTAL &amp; TACTICAL TOWER COMBOS</h3>
        <div class="combo-guide-grid">
          <div class="combo-card cyan">
            <strong>❄ ICE / SLIME + 💣 CANNON</strong>
            <div class="combo-tag">SHATTER +40% DMG</div>
            <p>Slow enemies with Ice Tower or Slime Tar Trap so Cannon shells shatter them for massive AoE bursts.</p>
          </div>
          <div class="combo-card orange">
            <strong>❄ ICE + 🔥 FIRE TOWER</strong>
            <div class="combo-tag">THERMAL SHOCK +35% DMG</div>
            <p>Alternating Frost and Fire triggers Thermal Shock on every chilled or burning raider.</p>
          </div>
          <div class="combo-card lime">
            <strong>☠ VENOM SPIRE + 🔥 FIRE TOWER</strong>
            <div class="combo-tag">TOXIC BLAST +45% + ARMOR SHRED</div>
            <p>Venom corrodes enemy armor (+25% DMG from all sources) and ignites with Fire for a +45% Toxic Blast!</p>
          </div>
          <div class="combo-card sky">
            <strong>🌧 RAIN WEATHER + ⚡ TESLA TOWER</strong>
            <div class="combo-tag">STORM SURGE +2 CHAINS &amp; +20% DMG</div>
            <p>During storms Tesla chains jump to 5+ monsters simultaneously with amplified electric damage.</p>
          </div>
          <div class="combo-card gold">
            <strong>📯 WARHORN BEACON + ANY TOWER</strong>
            <div class="combo-tag">+22%→+42% SPD &amp; +15%→+27% RNG</div>
            <p>Place a Warhorn Beacon beside Ballista, Solar Prism, or Cannon clusters to supercharge DPS &amp; range!</p>
          </div>
        </div>
      </div>

      <div class="guide-section">
        <h3>⬆ TOWER UPGRADE TIER SCALING (LV.1 → ★ LV.5 MAX)</h3>
        <div class="tier-guide-table">
          <div class="tg-row tg-head"><span>TIER</span><span>DAMAGE</span><span>RANGE</span><span>FIRE SPEED</span><span>HP &amp; BONUS</span></div>
          <div class="tg-row"><span>LV.1 Base</span><span>100%</span><span>100%</span><span>100%</span><span>Base Stats</span></div>
          <div class="tg-row"><span>LV.2 Iron</span><span class="up">+35%</span><span class="up">+8%</span><span class="up">+9% faster</span><span>+35% HP • Achievement</span></div>
          <div class="tg-row"><span>LV.3 Gold</span><span class="up">+70%</span><span class="up">+16%</span><span class="up">+18% faster</span><span>+70% HP • Tesla +1 Chain</span></div>
          <div class="tg-row"><span>LV.4 Crystal</span><span class="up">+105%</span><span class="up">+24%</span><span class="up">+28% faster</span><span>+105% HP • Ballista +1 Pierce</span></div>
          <div class="tg-row tg-max"><span>★ LV.5 MAX</span><span class="up">+140%</span><span class="up">+32%</span><span class="up">+39% faster</span><span>+140% HP • Tesla +2 Chains • Solar 3.1×</span></div>
        </div>
      </div>
    `;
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
    const icons = window.PW_ITEM_ICONS || {};
    const maxLv = def.maxLevel || 5;
    const isMax = b.level >= maxLv;

    document.getElementById('inspect-title').textContent = `${b.name} — LV.${b.level} / ${maxLv}`;

    // Show live Current Range (cyan) + Next-Level Upgrade Range (dashed gold) on the Phaser map!
    const currStats = b.isTower ? this._calcTowerStats(def, b.level) : null;
    const nextStats = b.isTower && !isMax ? this._calcTowerStats(def, b.level + 1) : null;
    if (b.isTower && currStats) {
      window.PW_WORLD_SCENE?.showInspectRange?.(
        b.x,
        b.y,
        currStats.range,
        nextStats ? nextStats.range : 0,
        Boolean(def.isSupportTower)
      );
    } else if (b.type === 'base_core') {
      window.PW_WORLD_SCENE?.showInspectRange?.(b.x, b.y, def.warmthRadius || 220, 0, true);
    } else {
      window.PW_WORLD_SCENE?.clearInspectRange?.();
    }

    // Calculate next upgrade cost & check affordability
    const nextCost = {};
    if (!isMax) {
      for (const [k, v] of Object.entries(def.upgradeCost || def.cost || {})) {
        nextCost[k] = Math.ceil(v * (1 + (b.level - 1) * 0.5));
      }
    }
    const canUpgrade = !isMax && this._canAfford(nextCost);
    const hpGain = Math.round((def.maxHp || 100) * 0.35);
    const hpPct = Math.max(0, Math.min(100, Math.round((b.hp / Math.max(1, b.maxHp)) * 100)));

    // 5-Step Visual Tier Stepper
    const tierSteps = Array.from({ length: maxLv }, (_, idx) => {
      const lvNum = idx + 1;
      const cls = lvNum < b.level ? 'done' : lvNum === b.level ? 'current' : lvNum === b.level + 1 ? 'next' : '';
      return `<div class="tier-step ${cls}">${lvNum === maxLv ? `★${lvNum}` : `LV.${lvNum}`}</div>`;
    }).join('');

    // Count allied towers buffed by a Warhorn Beacon
    let buffedAllies = 0;
    if (b.type === 'aura_tower' && window.PW_WORLD_SCENE) {
      for (const other of window.PW_WORLD_SCENE.buildings.values()) {
        if (!other.data.isTower || other.data.type === 'aura_tower' || other.uid === b.uid) continue;
        if (Math.hypot(other.data.x - b.x, other.data.y - b.y) <= (currStats?.range || 195)) buffedAllies++;
      }
    }

    // Stat Delta Comparison Cards (Before -> After)
    let deltaGridHtml = '';
    if (b.isTower && currStats) {
      if (def.isSupportTower) {
        deltaGridHtml = `
          <div class="delta-grid">
            <div class="delta-box">
              <span class="delta-lbl">AURA SPEED</span>
              <div class="delta-val">+${currStats.auraSpd}% ${nextStats ? `<em class="delta-up">→ +${nextStats.auraSpd}%</em>` : '<em class="delta-max">MAX</em>'}</div>
            </div>
            <div class="delta-box">
              <span class="delta-lbl">AURA RANGE</span>
              <div class="delta-val">+${currStats.auraRng}% ${nextStats ? `<em class="delta-up">→ +${nextStats.auraRng}%</em>` : '<em class="delta-max">MAX</em>'}</div>
            </div>
            <div class="delta-box">
              <span class="delta-lbl">RADIUS</span>
              <div class="delta-val">${currStats.range}px ${nextStats ? `<em class="delta-up">→ ${nextStats.range}px</em>` : ''}</div>
            </div>
            <div class="delta-box">
              <span class="delta-lbl">BUFFED TOWERS</span>
              <div class="delta-val" style="color:#fde047">${buffedAllies} Active</div>
            </div>
          </div>
        `;
      } else {
        const currRateSec = (currStats.rateMs / 1000).toFixed(2);
        const nextRateSec = nextStats ? (nextStats.rateMs / 1000).toFixed(2) : null;
        deltaGridHtml = `
          <div class="delta-grid">
            <div class="delta-box">
              <span class="delta-lbl">DAMAGE</span>
              <div class="delta-val">${currStats.dmg} ${nextStats ? `<em class="delta-up">→ ${nextStats.dmg} (+${nextStats.dmg - currStats.dmg})</em>` : '<em class="delta-max">MAX</em>'}</div>
            </div>
            <div class="delta-box">
              <span class="delta-lbl">RANGE</span>
              <div class="delta-val">${currStats.range}px ${nextStats ? `<em class="delta-up">→ ${nextStats.range}px</em>` : '<em class="delta-max">MAX</em>'}</div>
            </div>
            <div class="delta-box">
              <span class="delta-lbl">FIRE RATE</span>
              <div class="delta-val">${currRateSec}s ${nextRateSec ? `<em class="delta-up">→ ${nextRateSec}s</em>` : '<em class="delta-max">MAX</em>'}</div>
            </div>
            <div class="delta-box">
              <span class="delta-lbl">MAX HP</span>
              <div class="delta-val">${b.maxHp} ${!isMax ? `<em class="delta-up">→ ${b.maxHp + hpGain}</em>` : '<em class="delta-max">MAX</em>'}</div>
            </div>
          </div>
        `;
      }
    } else if (b.type === 'base_core') {
      const curBonus = Math.max(0, (b.level - 1) * 8);
      const nxtBonus = !isMax ? b.level * 8 : null;
      deltaGridHtml = `
        <div class="delta-grid">
          <div class="delta-box">
            <span class="delta-lbl">GLOBAL TOWER DMG</span>
            <div class="delta-val">+${curBonus}% ${nxtBonus != null ? `<em class="delta-up">→ +${nxtBonus}%</em>` : '<em class="delta-max">MAX</em>'}</div>
          </div>
          <div class="delta-box">
            <span class="delta-lbl">MAX HP</span>
            <div class="delta-val">${b.maxHp} ${!isMax ? `<em class="delta-up">→ ${b.maxHp + hpGain}</em>` : '<em class="delta-max">MAX</em>'}</div>
          </div>
        </div>
      `;
    } else {
      deltaGridHtml = `
        <div class="delta-grid two-col">
          <div class="delta-box">
            <span class="delta-lbl">MAX HP</span>
            <div class="delta-val">${b.maxHp} ${!isMax ? `<em class="delta-up">→ ${b.maxHp + hpGain}</em>` : '<em class="delta-max">MAX</em>'}</div>
          </div>
          <div class="delta-box">
            <span class="delta-lbl">SPECIAL</span>
            <div class="delta-val" style="font-size:11px;color:#cbd5e1">${def.description || 'Base Structure'}</div>
          </div>
        </div>
      `;
    }

    // Target Priority Segmented Buttons (for offensive towers)
    const targetModeHtml = b.isTower && !def.isSupportTower
      ? `
        <div class="inspect-target-row">
          <span class="delta-lbl">TARGET PRIORITY</span>
          <div class="target-seg-group">
            <button type="button" class="target-seg-btn${(b.targetMode || 'nearest') === 'nearest' ? ' active' : ''}" data-target-mode="nearest">◎ NEAREST</button>
            <button type="button" class="target-seg-btn${b.targetMode === 'lowest_hp' ? ' active' : ''}" data-target-mode="lowest_hp">♡ LOW HP</button>
            <button type="button" class="target-seg-btn${b.targetMode === 'strongest' ? ' active' : ''}" data-target-mode="strongest">☠ BOSS / STRONG</button>
          </div>
        </div>
      `
      : '';

    const body = document.getElementById('inspect-body');
    body.innerHTML = `
      <div class="inspect-hero-head">
        <div class="inspect-icon-frame tier-${Math.min(5, b.level || 1)}">
          ${icons[b.type] ? `<img src="${icons[b.type]}" alt="${b.name}" />` : ''}
        </div>
        <div class="inspect-hero-meta">
          <div class="inspect-badges-row">
            ${def.role ? `<span class="role-badge role-${def.role}">${def.role.toUpperCase()}</span>` : ''}
            <span class="owner-tag">Owner: ${b.ownerName || 'Survivor'}</span>
            ${b.isTower && !def.isSupportTower ? `<span class="kills-tag">☠ ${b.kills || 0} Kills • ${currStats?.dps || 0} DPS</span>` : ''}
            ${b.overdriveActive ? '<span class="overdrive-tag">⚡ OVERDRIVE</span>' : ''}
          </div>
          <div class="bar-track bar-md" style="margin:5px 0">
            <div class="bar-fill ${hpPct < 35 ? 'hp' : 'thirst'}" style="width:${hpPct}%"></div>
            <span class="bar-val">HP ${b.hp} / ${b.maxHp}</span>
          </div>
          <div class="tier-stepper">${tierSteps}</div>
        </div>
      </div>

      ${deltaGridHtml}
      ${def.synergyHint ? `<div class="inspect-synergy-tip">⚡ <strong>SYNERGY GUIDE:</strong> ${def.synergyHint}</div>` : ''}
      ${targetModeHtml}

      <div class="inspect-upgrade-box">
        <div class="inspect-cost-wrap">
          <span class="delta-lbl">${isMax ? 'UPGRADE STATUS' : `UPGRADE TO LV.${b.level + 1} COST`}</span>
          <div class="cost-chips-row">
            ${isMax ? '<span class="ready-pill">★ MAX TIER REACHED</span>' : this._renderCostChipsHtml(nextCost)}
          </div>
        </div>
        <div class="inline-btns">
          <button id="btn-bld-upgrade" class="px-btn px-btn-primary px-btn-sm" ${isMax ? 'disabled' : ''}>
            ${isMax ? '★ MAX' : canUpgrade ? `⬆ UPGRADE LV.${b.level + 1}` : `⬆ NEED MATS`}
          </button>
          <button id="btn-bld-repair" class="px-btn px-btn-accent px-btn-sm" ${b.hp >= b.maxHp ? 'disabled' : ''}>🔧 REPAIR</button>
          <button id="btn-bld-demolish" class="px-btn px-btn-danger px-btn-sm">✖ DEMOLISH</button>
        </div>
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

    body.querySelectorAll('[data-target-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.targetMode;
        this.app.network.send('tower:setMode', { uid: b.uid, mode });
        this.app.audio?.playSfx('ui_click');
        this.app.ui.toast(`Tower target priority: ${mode.replace('_', ' ')}`, 'info');
      });
    });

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
          });
        });
      }
      chestGrid.appendChild(box);
    });

    const pGrid = container.querySelector('#chest-player-grid');
    (this.app.state.inventory?.slots || []).slice(0, 16).forEach((slot, idx) => {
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
          });
        });
      }
      pGrid.appendChild(box);
    });
  }
}
