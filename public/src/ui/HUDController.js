import { BIOME_COLORS, WORLD_PIXEL_SIZE } from '../config/clientConfig.js';

/**
 * Updates live HUD survival bars, Day/Night + Weather indicator, Boss Health Bar,
 * Resource strip, Hotbar (keys 1-8), and live Minimap Canvas.
 */
export class HUDController {
  constructor(app) {
    this.app = app;
    this.overviewMap = null;
    this.latestSnapshot = null;
    this.selectedHotbarIndex = 0;

    this.hudRoot = document.getElementById('hud-root');
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.minimapBox = document.getElementById('minimap-box');
    this.announcementTimer = null;
    this.biomeBannerTimer = null;
    this.raidMarker = null;
    this.lastPortraitClass = null;
    this.minimapBaseCanvas = null;
    this.lastMinimapDrawAt = 0;
    this._barCache = {};

    // Interactive HUD quick actions: Portrait -> Stats [P], Room Code -> Copy
    const portraitBtn = document.getElementById('hud-portrait-btn');
    if (portraitBtn) {
      portraitBtn.addEventListener('click', () => {
        this.app.audio?.playSfx('ui_click');
        this.app.ui?.toggleModal('panel-character');
      });
    }
    const roomCodeBtn = document.getElementById('hud-room-code');
    if (roomCodeBtn) {
      roomCodeBtn.addEventListener('click', () => {
        const code = roomCodeBtn.textContent?.trim();
        if (!code || code === 'ROOM' || code === 'SOLO') return;
        navigator.clipboard?.writeText(code).catch(() => {});
        this.app.audio?.playSfx('ui_click');
        this.app.ui?.toast(`Room code ${code} copied!`, 'success');
      });
    }
  }

  showBiomeBanner(biomeId) {
    const biome = this.app.network.catalog?.biomes?.[biomeId];
    const wrap = document.getElementById('biome-banner');
    if (!biome || !wrap) return;
    document.getElementById('biome-banner-title').textContent = `✦ ${biome.name.toUpperCase()} ✦`;
    document.getElementById('biome-banner-desc').textContent = biome.description || '';
    wrap.classList.remove('hidden');
    if (this.biomeBannerTimer) clearTimeout(this.biomeBannerTimer);
    this.biomeBannerTimer = setTimeout(() => wrap.classList.add('hidden'), 3600);
  }

  setRaidMarker(ev) {
    this.raidMarker = {
      x: ev.x,
      y: ev.y,
      isBloodMoon: Boolean(ev.isBloodMoon),
      until: Date.now() + 14000
    };
  }

  setVisible(visible) {
    this.hudRoot.classList.toggle('hidden', !visible);
  }

  setOverviewMap(overviewMap) {
    this.overviewMap = overviewMap;
    this._bakeMinimapBase();
  }

  _bakeMinimapBase() {
    if (!this.overviewMap || !this.minimapCanvas) return;
    const W = this.minimapCanvas.width;
    const H = this.minimapCanvas.height;
    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    const ctx = off.getContext('2d');
    const { size, biomes, bossShrines, titanLandmarks } = this.overviewMap;
    const cellW = W / size;
    const cellH = H / size;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const b = biomes[y * size + x];
        ctx.fillStyle = BIOME_COLORS[b] || '#3d8c40';
        ctx.fillRect(Math.floor(x * cellW), Math.floor(y * cellH), Math.ceil(cellW), Math.ceil(cellH));
      }
    }
    ctx.fillStyle = '#f59e0b';
    for (const s of bossShrines || []) {
      const mx = Math.floor((s.x / WORLD_PIXEL_SIZE) * W);
      const my = Math.floor((s.y / WORLD_PIXEL_SIZE) * H);
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }
    for (const lm of titanLandmarks || []) {
      const lx = Math.floor((lm.x / WORLD_PIXEL_SIZE) * W);
      const ly = Math.floor((lm.y / WORLD_PIXEL_SIZE) * H);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(lx - 2, ly - 2, 5, 5);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(lx - 1, ly - 1, 3, 3);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    for (let g = 1; g < 4; g++) {
      ctx.fillRect(Math.floor((W / 4) * g), 0, 1, H);
      ctx.fillRect(0, Math.floor((H / 4) * g), W, 1);
    }
    this.minimapBaseCanvas = off;
    this.lastMinimapDrawAt = 0;
  }

  showAnnouncement(text, type = 'info') {
    const el = document.getElementById('announcement-banner');
    el.textContent = text;
    el.style.borderColor = type === 'danger' ? '#ef4444' : type === 'success' ? '#4ade80' : '#fde047';
    el.classList.remove('hidden');
    if (this.announcementTimer) clearTimeout(this.announcementTimer);
    this.announcementTimer = setTimeout(() => el.classList.add('hidden'), 5200);
  }

  setBuildHint(buildingName) {
    const el = document.getElementById('hud-build-hint');
    if (buildingName) {
      el.textContent = `BUILDING: ${buildingName} (R: Rotate • RMB: Cancel)`;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  }

  updateSnapshot(snap, selfPlayerId, roomCode) {
    this.latestSnapshot = snap;
    const self = (snap.players || []).find((p) => p.id === selfPlayerId);
    if (!self) return;

    // Player header & RPG Portrait Avatar
    document.getElementById('hud-player-name').textContent = self.name;
    document.getElementById('hud-level-badge').textContent = `LV ${self.level}`;
    const biomeObj = this.app.network.catalog?.biomes?.[self.biome];
    const biomeBadge = document.getElementById('hud-biome-badge');
    biomeBadge.textContent = biomeObj?.name || 'Green Forest';
    biomeBadge.dataset.biome = self.biome || 'green_forest';

    if (self.characterClass && self.characterClass !== this.lastPortraitClass) {
      this.lastPortraitClass = self.characterClass;
      const portraitEl = document.getElementById('hud-hero-portrait');
      if (portraitEl) portraitEl.src = `/assets/ui/characters/${self.characterClass}.png`;
    }
    const portraitBtn = document.getElementById('hud-portrait-btn');
    if (portraitBtn) {
      portraitBtn.classList.toggle('low-hp', self.hp / Math.max(1, self.maxHp) <= 0.3);
    }

    // Vital bars
    this._setBar('hp', self.hp, self.maxHp, `${self.hp}/${self.maxHp}`);
    this._setBar('stamina', self.stamina, self.maxStamina, `${self.stamina}`);
    this._setBar('hunger', self.hunger, self.maxHunger, `${self.hunger}`);
    this._setBar('thirst', self.thirst, self.maxThirst, `${self.thirst}`);
    this._setBar('xp', self.xp, self.xpNeeded, `${self.xp}/${self.xpNeeded}`);

    document.getElementById('hud-temp').textContent = `🌡 ${self.temperature}°C`;
    document.getElementById('hud-poison').classList.toggle('hidden', !self.poisoned);

    // Tile coordinates under Compass Minimap
    const coordsEl = document.getElementById('hud-coords');
    if (coordsEl) {
      coordsEl.textContent = `X:${Math.floor(self.x / 32)} Y:${Math.floor(self.y / 32)}`;
    }

    // Day/Night, Blood Moon, Wave & Weather
    const s = snap.survival;
    if (s) {
      const icon = s.isBloodMoon ? '🩸' : s.isNight ? '🌙' : '☀';
      document.getElementById('hud-day-phase').textContent = `${icon} Day ${s.dayNumber} • ${s.timeLabel}`;
      const weatherEl = document.getElementById('hud-weather');
      weatherEl.textContent = s.weather.toUpperCase();
      weatherEl.dataset.weather = s.weather;
      document.getElementById('hud-bloodmoon').classList.toggle('hidden', !s.isBloodMoon);
      const waveEl = document.getElementById('hud-wave-badge');
      if (s.waveNumber > 0) {
        waveEl.textContent = `WAVE #${s.waveNumber}`;
        waveEl.classList.remove('hidden');
      } else {
        waveEl.classList.add('hidden');
      }
    }

    // Sanctuary Core HUD Status Bar
    const coreWrap = document.getElementById('core-bar-wrap');
    if (snap.baseCore) {
      const c = snap.baseCore;
      coreWrap.classList.remove('hidden');
      const buffStr = c.towerBonusPct > 0 ? ` (+${c.towerBonusPct}% Tower DMG)` : '';
      document.getElementById('core-bar-name').textContent = `💎 SANCTUARY CORE LV.${c.level}${buffStr}`;
      document.getElementById('core-bar-hp').textContent = `${c.hp} / ${c.maxHp}`;
      const pct = Math.max(0, Math.min(100, (c.hp / Math.max(1, c.maxHp)) * 100));
      document.getElementById('core-bar-fill').style.width = `${pct}%`;
    } else {
      coreWrap.classList.add('hidden');
    }

    // Active Class Skill Plaque with Live Cooldown Sweep Fill
    const skillDef = this.app.network.catalog?.classSkills?.[self.characterClass];
    const skillBtn = document.getElementById('btn-hud-skill');
    const skillLabel = document.getElementById('hud-skill-label');
    const skillCdFill = document.getElementById('hud-skill-cd-fill');
    const skillName = skillDef?.name || 'Class Skill';
    const maxCd = skillDef?.cooldownMs || 10000;
    const remMs = self.skillReadyInMs || 0;
    if (remMs > 100) {
      const sec = (remMs / 1000).toFixed(1);
      if (skillLabel) skillLabel.textContent = `⏳ ${skillName} (${sec}s)`;
      if (skillCdFill) skillCdFill.style.width = `${Math.max(0, Math.min(100, ((maxCd - remMs) / maxCd) * 100))}%`;
      skillBtn.classList.add('on-cooldown');
    } else {
      if (skillLabel) skillLabel.textContent = `⚡ ${skillName} • READY`;
      if (skillCdFill) skillCdFill.style.width = '100%';
      skillBtn.classList.remove('on-cooldown');
    }

    // Pending Level-Up Perk Draft Button
    const perkBtn = document.getElementById('btn-hud-perks');
    if ((self.pendingPerks || 0) > 0) {
      perkBtn.textContent = `★ PICK LEVEL-UP PERK (${self.pendingPerks})`;
      perkBtn.classList.remove('hidden');
    } else {
      perkBtn.classList.add('hidden');
    }

    document.getElementById('hud-player-count').textContent = `👥 ${snap.players.length} Online`;
    document.getElementById('hud-room-code').textContent = roomCode || 'SOLO';

    // Nearest active Boss Bar (within 650 px)
    let activeBoss = null;
    let bestBossDist = 650;
    for (const b of snap.bosses || []) {
      const d = Math.hypot(b.x - self.x, b.y - self.y);
      if (d < bestBossDist) {
        bestBossDist = d;
        activeBoss = b;
      }
    }
    const bossWrap = document.getElementById('boss-bar-wrap');
    if (activeBoss) {
      bossWrap.classList.remove('hidden');
      document.getElementById('boss-bar-name').textContent = `☠ BOSS: ${activeBoss.name}`;
      document.getElementById('boss-bar-hp').textContent = `${activeBoss.hp} / ${activeBoss.maxHp}`;
      const pct = Math.max(0, Math.min(100, (activeBoss.hp / activeBoss.maxHp) * 100));
      document.getElementById('boss-bar-fill').style.width = `${pct}%`;
    } else {
      bossWrap.classList.add('hidden');
    }

    // Minimap
    this.minimapBox.classList.toggle('hidden', !this.app.settings.showMinimap);
    if (this.app.settings.showMinimap) {
      this._renderMinimap(self, snap.players || []);
    }
  }

  updateInventoryHUD(inventory, resources) {
    // Quick resource strip
    const strip = document.getElementById('hud-resource-strip');
    const keys = ['wood', 'stone', 'iron_ore', 'gold_ore', 'crystal'];
    const icons = window.PW_ITEM_ICONS || {};
    strip.innerHTML = keys
      .map((k) => {
        const icon = icons[k] ? `<img src="${icons[k]}" alt="${k}" />` : '';
        return `<span class="res-chip" title="${k}">${icon}${resources?.[k] ?? 0}</span>`;
      })
      .join('');

    // 8-slot hotbar
    const row = document.getElementById('hotbar-slots');
    row.innerHTML = '';
    for (let i = 0; i < 8; i++) {
      const slot = inventory?.slots?.[i];
      const div = document.createElement('div');
      div.className = `slot-box${i === this.selectedHotbarIndex ? ' selected' : ''}`;
      div.innerHTML = `<span class="slot-key">${i + 1}</span>`;
      if (slot) {
        const def = this.app.network.catalog?.items?.[slot.itemId];
        if (def?.rarity) div.classList.add(`rarity-${def.rarity}`);
        div.title = def ? `${def.name} (${def.rarity})\n${def.description}` : slot.itemId;
        const iconUrl = icons[slot.itemId];
        if (iconUrl) {
          div.innerHTML += `<img src="${iconUrl}" alt="${slot.itemId}" />`;
        }
        if (slot.quantity > 1) {
          div.innerHTML += `<span class="slot-qty">${slot.quantity}</span>`;
        }
      }
      div.addEventListener('click', () => this.activateHotbarSlot(i));
      row.appendChild(div);
    }

    // Update Selected Hotbar Item Pill above hotbar
    const selEl = document.getElementById('hud-selected-item');
    if (selEl) {
      const activeSlot = inventory?.slots?.[this.selectedHotbarIndex];
      const activeDef = activeSlot ? this.app.network.catalog?.items?.[activeSlot.itemId] : null;
      if (activeDef) {
        selEl.textContent = activeDef.name;
        selEl.className = `selected-item-pill rarity-txt-${activeDef.rarity || 'common'}`;
      } else {
        selEl.className = 'selected-item-pill hidden';
      }
    }
  }

  activateHotbarSlot(index) {
    this.selectedHotbarIndex = index;
    const inv = this.app.state.inventory;
    this.updateInventoryHUD(inv, this.app.state.resources);
    if (!inv?.slots?.[index]) return;
    this.app.ui.inventoryUI.useSlot(index);
  }

  _setBar(id, val, max, label) {
    const pct = Math.max(0, Math.min(100, Math.round((val / Math.max(1, max)) * 100)));
    const sig = `${pct}|${label}`;
    if (this._barCache[id] === sig) return;
    this._barCache[id] = sig;
    document.getElementById(`bar-${id}`).style.width = `${pct}%`;
    document.getElementById(`txt-${id}`).textContent = label;
  }

  _renderMinimap(self, players) {
    const now = performance.now();
    if (now - this.lastMinimapDrawAt < 180) return;
    this.lastMinimapDrawAt = now;

    const ctx = this.minimapCtx;
    const W = this.minimapCanvas.width;
    const H = this.minimapCanvas.height;

    if (this.minimapBaseCanvas) {
      ctx.drawImage(this.minimapBaseCanvas, 0, 0);
    } else {
      ctx.clearRect(0, 0, W, H);
    }

    // Buildings, Sanctuary Core & towers
    const scene = window.PW_WORLD_SCENE;
    if (scene) {
      for (const b of scene.buildings.values()) {
        const bx = Math.floor((b.data.x / WORLD_PIXEL_SIZE) * W);
        const by = Math.floor((b.data.y / WORLD_PIXEL_SIZE) * H);
        if (b.data.type === 'base_core') {
          ctx.fillStyle = '#fde047';
          ctx.fillRect(bx - 3, by - 3, 6, 6);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(bx - 2, by - 2, 4, 4);
        } else {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(bx - 1, by - 1, 2, 2);
        }
      }
    }

    // Active Raid Wave Alert marker (pulsing pixel target frame)
    if (this.raidMarker && Date.now() < this.raidMarker.until) {
      const rx = Math.floor((this.raidMarker.x / WORLD_PIXEL_SIZE) * W);
      const ry = Math.floor((this.raidMarker.y / WORLD_PIXEL_SIZE) * H);
      const blink = Math.floor(Date.now() / 220) % 2 === 0;
      ctx.fillStyle = '#070b14';
      ctx.fillRect(rx - 5, ry - 5, 10, 10);
      ctx.fillStyle = this.raidMarker.isBloodMoon ? (blink ? '#f43f5e' : '#fecdd3') : '#f97316';
      ctx.fillRect(rx - 4, ry - 4, 8, 8);
      ctx.fillStyle = '#070b14';
      ctx.fillRect(rx - 2, ry - 2, 4, 4);
    }

    // Players (crisp black-outlined pixel square; self has pulsing gold beacon)
    const selfPulse = Math.floor(Date.now() / 320) % 2 === 0;
    for (const p of players) {
      const px = Math.floor((p.x / WORLD_PIXEL_SIZE) * W);
      const py = Math.floor((p.y / WORLD_PIXEL_SIZE) * H);
      const isSelf = p.id === self.id;
      ctx.fillStyle = '#070b14';
      ctx.fillRect(px - 3, py - 3, 7, 7);
      ctx.fillStyle = isSelf ? (selfPulse ? '#fde047' : '#ffffff') : '#38bdf8';
      ctx.fillRect(px - 2, py - 2, 5, 5);
    }
  }
}
