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

    document.getElementById('hud-quest-tracker')?.addEventListener('click', () => {
      this.app.ui.openModal('panel-quests');
    });
  }

  updateQuestTracker(quests = []) {
    const el = document.getElementById('hud-quest-tracker');
    if (!el) return;
    const claimable = quests.find((q) => q.completed && !q.claimed);
    if (claimable) {
      el.textContent = `🎁 Claim Reward: ${claimable.title}!`;
      el.style.borderColor = '#4ade80';
      return;
    }
    const active = quests.find((q) => !q.completed);
    if (active) {
      el.textContent = `📜 ${active.title} (${active.progress}/${active.targetCount})`;
      el.style.borderColor = '#f5c542';
    } else {
      el.textContent = '🏆 All Quests Completed!';
      el.style.borderColor = '#a855f7';
    }
  }

  setVisible(visible) {
    this.hudRoot.classList.toggle('hidden', !visible);
  }

  setOverviewMap(overviewMap) {
    this.overviewMap = overviewMap;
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

    // Player header
    document.getElementById('hud-player-name').textContent = self.name;
    document.getElementById('hud-level-badge').textContent = `LV ${self.level}`;
    const biomeObj = this.app.network.catalog?.biomes?.[self.biome];
    document.getElementById('hud-biome-badge').textContent = biomeObj?.name || 'Green Forest';

    // Vital bars
    this._setBar('hp', self.hp, self.maxHp, `${self.hp}/${self.maxHp}`);
    this._setBar('stamina', self.stamina, self.maxStamina, `${self.stamina}`);
    this._setBar('hunger', self.hunger, self.maxHunger, `${self.hunger}`);
    this._setBar('thirst', self.thirst, self.maxThirst, `${self.thirst}`);
    this._setBar('xp', self.xp, self.xpNeeded, `${self.xp}/${self.xpNeeded}`);

    document.getElementById('hud-temp').textContent = `🌡 ${self.temperature}°C`;
    document.getElementById('hud-poison').classList.toggle('hidden', !self.poisoned);

    // Day/Night & Weather
    const s = snap.survival;
    if (s) {
      const icon = s.isNight ? '🌙' : '☀';
      document.getElementById('hud-day-phase').textContent = `${icon} Day ${s.dayNumber} • ${s.timeLabel} (${s.phase})`;
      document.getElementById('hud-weather').textContent = s.weather.toUpperCase();
      document.getElementById('hud-night-alert')?.classList.toggle('hidden', !s.isNight);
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
  }

  activateHotbarSlot(index) {
    this.selectedHotbarIndex = index;
    const inv = this.app.state.inventory;
    this.updateInventoryHUD(inv, this.app.state.resources);
    if (!inv?.slots?.[index]) return;
    this.app.ui.inventoryUI.useSlot(index);
  }

  _setBar(id, val, max, label) {
    const pct = Math.max(0, Math.min(100, (val / Math.max(1, max)) * 100));
    document.getElementById(`bar-${id}`).style.width = `${pct}%`;
    document.getElementById(`txt-${id}`).textContent = label;
  }

  _renderMinimap(self, players) {
    const ctx = this.minimapCtx;
    const W = this.minimapCanvas.width;
    const H = this.minimapCanvas.height;
    ctx.clearRect(0, 0, W, H);

    if (this.overviewMap) {
      const { size, biomes, bossShrines } = this.overviewMap;
      const cellW = W / size;
      const cellH = H / size;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const b = biomes[y * size + x];
          ctx.fillStyle = BIOME_COLORS[b] || '#3d8c40';
          ctx.fillRect(Math.floor(x * cellW), Math.floor(y * cellH), Math.ceil(cellW), Math.ceil(cellH));
        }
      }
      // Boss shrine markers
      ctx.fillStyle = '#f59e0b';
      for (const s of bossShrines || []) {
        const mx = (s.x / WORLD_PIXEL_SIZE) * W;
        const my = (s.y / WORLD_PIXEL_SIZE) * H;
        ctx.fillRect(mx - 2, my - 2, 4, 4);
      }
    }

    // Buildings & towers
    const scene = window.PW_WORLD_SCENE;
    if (scene) {
      ctx.fillStyle = '#38bdf8';
      for (const b of scene.buildings.values()) {
        const bx = (b.data.x / WORLD_PIXEL_SIZE) * W;
        const by = (b.data.y / WORLD_PIXEL_SIZE) * H;
        ctx.fillRect(bx - 1, by - 1, 2, 2);
      }
    }

    // Players
    for (const p of players) {
      const px = (p.x / WORLD_PIXEL_SIZE) * W;
      const py = (p.y / WORLD_PIXEL_SIZE) * H;
      ctx.fillStyle = p.id === self.id ? '#fde047' : '#ffffff';
      ctx.fillRect(px - 2, py - 2, 5, 5);
    }
  }
}
