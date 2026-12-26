import { BIOME_COLORS, SERVER_TILE_PX, SKIN_HEX, WORLD_PIXEL_SIZE } from '../core/constants.ts';
import type {
  GameSettings,
  InventoryData,
  MonsterState,
  OverviewMapData,
  PlayerState,
  QuestProgress,
  WorldSnapshotPayload
} from '../core/types.ts';
import type { GameWorld3D } from '../scenes/GameWorld3D.ts';

// Crisp cartographic colors for all 13 server tile IDs (0..12)
export const MAP_TILE_COLORS: Record<number, string> = {
  0: '#499946', // Grass
  1: '#327035', // Forest floor
  2: '#236cb0', // Lake Water
  3: '#e3be6d', // Desert Sand
  4: '#2aa4b8', // Oasis Water
  5: '#dcecf7', // Snow
  6: '#85ccf0', // Ice Sheet
  7: '#415238', // Swamp Mud
  8: '#68a621', // Swamp Poison Pool
  9: '#4d4161', // Dungeon Floor
  10: '#1c1726', // Dungeon Wall (high contrast!)
  11: '#7a3348', // Dungeon Trap
  12: '#b0a898'  // Stone Spawn Plaza / Shrine
};

/**
 * Builds a cached high-resolution 160x160 offscreen terrain canvas from the server's
 * exact tile encoding, including shoreline rims and wall contrast outlines.
 */
export function buildTerrainMapCanvas(overview: OverviewMapData): HTMLCanvasElement {
  const mapTiles = overview.mapTiles || 160;
  const off = document.createElement('canvas');
  off.width = mapTiles;
  off.height = mapTiles;
  const ctx = off.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  if (overview.tilesEncoded && overview.tilesEncoded.length === mapTiles * mapTiles) {
    const enc = overview.tilesEncoded;
    const tileAt = (x: number, y: number): number => {
      if (x < 0 || y < 0 || x >= mapTiles || y >= mapTiles) return 2;
      return parseInt(enc[y * mapTiles + x], 36) || 0;
    };

    for (let y = 0; y < mapTiles; y++) {
      for (let x = 0; x < mapTiles; x++) {
        const t = tileAt(x, y);
        let col = MAP_TILE_COLORS[t] || '#499946';

        // Crisp shoreline highlight where water meets walkable land
        if (t === 2 || t === 4) {
          const nearLand =
            (tileAt(x - 1, y) !== 2 && tileAt(x - 1, y) !== 4) ||
            (tileAt(x + 1, y) !== 2 && tileAt(x + 1, y) !== 4) ||
            (tileAt(x, y - 1) !== 2 && tileAt(x, y - 1) !== 4) ||
            (tileAt(x, y + 1) !== 2 && tileAt(x, y + 1) !== 4);
          if (nearLand) col = t === 4 ? '#7eeaf2' : '#58a8e8';
        }
        // Subtle checkerboard depth on dungeon floors & forests
        else if ((x + y) % 2 === 0 && (t === 0 || t === 3 || t === 5 || t === 7)) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
          ctx.fillStyle = 'rgba(0,0,0,0.06)';
          ctx.fillRect(x, y, 1, 1);
          continue;
        }

        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  } else {
    // Fallback if older server only sent 40x40 biomes
    const { size, biomes } = overview;
    const cell = mapTiles / size;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        ctx.fillStyle = BIOME_COLORS[biomes[y * size + x]] || '#3d8c40';
        ctx.fillRect(Math.floor(x * cell), Math.floor(y * cell), Math.ceil(cell), Math.ceil(cell));
      }
    }
  }

  return off;
}

/**
 * In-Game 3D HUD Controller: Survival Bars, Active Quest Tracker, Boss Health Bar,
 * Day/Night + Weather clock, Crisp Zoomed Radar / World Minimap, Resource Strip, and Hotbar.
 */
export class HUD3D {
  public overviewMap: OverviewMapData | null = null;
  public terrainCanvas: HTMLCanvasElement | null = null;
  public latestSnapshot: WorldSnapshotPayload | null = null;
  public selectedHotbarIndex = 0;
  public minimapMode: 'radar' | 'world' = 'radar';

  private readonly hudRoot = document.getElementById('hud-root')!;
  private readonly minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
  private readonly minimapCtx = this.minimapCanvas.getContext('2d')!;
  private readonly minimapBox = document.getElementById('minimap-box')!;
  private readonly lowHpVignette = document.getElementById('low-hp-vignette')!;
  private readonly atmoOverlay = document.getElementById('atmosphere-overlay')!;
  private readonly godraysOverlay = document.getElementById('godrays-overlay')!;
  private readonly hpGhostEl = document.getElementById('bar-hp-ghost')!;
  private readonly bossGhostEl = document.getElementById('boss-bar-ghost')!;
  private readonly dayProgressEl = document.getElementById('hud-day-progress')!;
  private readonly heroAvatarCanvas = document.getElementById('hud-hero-avatar') as HTMLCanvasElement;
  private readonly activeLabelEl = document.getElementById('hotbar-active-label')!;
  private readonly objectiveCompassEl = document.getElementById('hud-objective-compass')!;
  private readonly interactPromptEl = document.getElementById('hud-interact-prompt')!;
  private announcementTimer: number | null = null;
  private lastHpPct = 100;
  private lastBossPct = 100;
  private lastAvatarSig = '';
  private radarPulse = 0;
  private readonly hotbarCdUntil = new Array<number>(8).fill(0);

  constructor(
    private readonly getIcons: () => Record<string, string>,
    private readonly getWorld: () => GameWorld3D | null,
    private readonly onHotbarActivate: (slotIdx: number) => void,
    private readonly onOpenQuests: () => void,
    private readonly onOpenMap: () => void
  ) {
    document.getElementById('hud-quest-tracker')?.addEventListener('click', () => this.onOpenQuests());
    document.getElementById('btn-minimap-expand')?.addEventListener('click', () => this.onOpenMap());
    const modeBtn = document.getElementById('btn-minimap-mode');
    modeBtn?.addEventListener('click', () => {
      this.minimapMode = this.minimapMode === 'radar' ? 'world' : 'radar';
      modeBtn.textContent = this.minimapMode === 'radar' ? 'RADAR' : 'WORLD';
    });
  }

  setOverviewMap(overview: OverviewMapData): void {
    this.overviewMap = overview;
    this.terrainCanvas = buildTerrainMapCanvas(overview);
  }

  setVisible(visible: boolean): void {
    this.hudRoot.classList.toggle('hidden', !visible);
    this.atmoOverlay.classList.toggle('hidden', !visible);
    if (!visible) {
      this.lowHpVignette.classList.add('hidden');
      this.godraysOverlay.classList.add('hidden');
    }
  }

  showAnnouncement(text: string, type = 'info'): void {
    const el = document.getElementById('announcement-banner')!;
    el.textContent = text;
    el.style.borderColor = type === 'danger' ? '#ef4444' : type === 'success' ? '#4ade80' : '#fde047';
    el.classList.remove('hidden');
    if (this.announcementTimer !== null) clearTimeout(this.announcementTimer);
    this.announcementTimer = window.setTimeout(() => el.classList.add('hidden'), 5000);
  }

  setBuildHint(name: string | null): void {
    const el = document.getElementById('hud-build-hint')!;
    if (name) {
      el.textContent = `BUILDING: ${name} (R: Rotate • RMB: Cancel)`;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  }

  updateQuestTracker(quests: QuestProgress[]): void {
    const el = document.getElementById('hud-quest-tracker');
    if (!el) return;
    const claimable = quests.find((q) => q.completed && !q.claimed);
    el.classList.toggle('claimable', Boolean(claimable));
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

  updateSnapshot(
    snap: WorldSnapshotPayload,
    selfPlayerId: number | null,
    roomCode: string | null,
    settings: GameSettings,
    biomeNames: Record<string, { name: string }>
  ): void {
    this.latestSnapshot = snap;
    const self = (snap.players || []).find((p) => p.id === selfPlayerId);
    if (!self) return;

    document.getElementById('hud-player-name')!.textContent = self.name;
    document.getElementById('hud-level-badge')!.textContent = `LV ${self.level}`;
    document.getElementById('hud-biome-badge')!.textContent = biomeNames[self.biome]?.name || 'Green Forest';
    this._renderHeroAvatar(self.characterClass || 'ranger', self.skinColor || 'emerald');

    this._setBar('hp', self.hp, self.maxHp, `${self.hp}/${self.maxHp}`);
    const hpPct = Math.max(0, Math.min(100, (self.hp / Math.max(1, self.maxHp)) * 100));
    if (hpPct > this.lastHpPct) {
      this.hpGhostEl.style.transition = 'none';
      this.hpGhostEl.style.width = `${hpPct}%`;
      void this.hpGhostEl.offsetWidth;
      this.hpGhostEl.style.transition = '';
    } else {
      this.hpGhostEl.style.width = `${hpPct}%`;
    }
    this.lastHpPct = hpPct;
    this.lowHpVignette.classList.toggle('hidden', !(hpPct > 0 && hpPct <= 30));

    this._setBar('stamina', self.stamina, self.maxStamina, `${self.stamina}`);
    this._setBar('hunger', self.hunger, self.maxHunger, `${self.hunger}`);
    this._setBar('thirst', self.thirst, self.maxThirst, `${self.thirst}`);
    this._setBar('xp', self.xp, self.xpNeeded, `${self.xp}/${self.xpNeeded}`);

    document.getElementById('hud-temp')!.textContent = `🌡 ${self.temperature}°C`;
    document.getElementById('hud-poison')!.classList.toggle('hidden', !self.poisoned);

    const coordsEl = document.getElementById('minimap-coords');
    if (coordsEl) {
      coordsEl.textContent = `X:${Math.floor(self.x / SERVER_TILE_PX)} Z:${Math.floor(self.y / SERVER_TILE_PX)}`;
    }

    if (snap.survival) {
      const s = snap.survival;
      document.getElementById('hud-day-phase')!.textContent = `${s.isNight ? '🌙' : '☀'} Day ${s.dayNumber} • ${s.timeLabel} (${s.phase})`;
      document.getElementById('hud-weather')!.textContent = s.weather.toUpperCase();
      document.getElementById('hud-night-alert')!.classList.toggle('hidden', !s.isNight);
      this.dayProgressEl.style.width = `${Math.max(2, Math.min(100, Math.round((s.timeOfDay ?? 0.3) * 100)))}%`;

      const phaseLower = (s.phase || '').toLowerCase();
      const atmoClass =
        self.biome === 'ancient_dungeon' ? 'atmo-dungeon' :
        self.biome === 'dark_swamp' ? 'atmo-swamp' :
        self.biome === 'snow_mountain' ? 'atmo-snow' :
        s.isNight ? 'atmo-night' :
        phaseLower.includes('dusk') ? 'atmo-dusk' :
        phaseLower.includes('dawn') ? 'atmo-dawn' : 'atmo-day';
      this.atmoOverlay.className = `atmosphere-overlay ${atmoClass}`;
      const showSunbeams = !s.isNight && self.biome !== 'ancient_dungeon' && self.biome !== 'dark_swamp' && s.weather === 'clear';
      this.godraysOverlay.classList.toggle('hidden', !showSunbeams);
    }

    document.getElementById('hud-player-count')!.textContent = `👥 ${snap.players.length} Online`;
    document.getElementById('hud-room-code')!.textContent = roomCode || 'SOLO';

    let activeBoss: { name: string; hp: number; maxHp: number } | null = null;
    let bestD = 700;
    for (const b of snap.bosses || []) {
      const d = Math.hypot(b.x - self.x, b.y - self.y);
      if (d < bestD) {
        bestD = d;
        activeBoss = b;
      }
    }
    const bossWrap = document.getElementById('boss-bar-wrap')!;
    if (activeBoss) {
      bossWrap.classList.remove('hidden');
      document.getElementById('boss-bar-name')!.textContent = `☠ BOSS: ${activeBoss.name}`;
      document.getElementById('boss-bar-hp')!.textContent = `${activeBoss.hp} / ${activeBoss.maxHp}`;
      const pct = Math.max(0, Math.min(100, (activeBoss.hp / Math.max(1, activeBoss.maxHp)) * 100));
      document.getElementById('boss-bar-fill')!.style.width = `${pct}%`;
      if (pct > this.lastBossPct) {
        this.bossGhostEl.style.transition = 'none';
        this.bossGhostEl.style.width = `${pct}%`;
        void this.bossGhostEl.offsetWidth;
        this.bossGhostEl.style.transition = '';
      } else {
        this.bossGhostEl.style.width = `${pct}%`;
      }
      this.lastBossPct = pct;
    } else {
      bossWrap.classList.add('hidden');
      this.lastBossPct = 100;
    }

    this.minimapBox.classList.toggle('hidden', !settings.showMinimap);
    if (settings.showMinimap) {
      this._renderMinimap(self, snap.players || [], snap.monsters || []);
    }
    this._updateObjectiveCompass(self, snap.bosses || []);
    this._updateInteractPrompt(self);
  }

  private _updateObjectiveCompass(self: PlayerState, bosses: Array<{ name: string; x: number; y: number }>): void {
    const visited = new Set(self.stats?.visitedBiomes || ['green_forest']);
    let target: { label: string; x: number; y: number } | null = null;
    let bestD = Infinity;

    for (const s of this.overviewMap?.bossShrines || []) {
      if (!visited.has(s.biome)) {
        const d = Math.hypot(s.x - self.x, s.y - self.y);
        if (d < bestD) { bestD = d; target = { label: s.name, x: s.x, y: s.y }; }
      }
    }
    if (!target) {
      for (const b of bosses) {
        const d = Math.hypot(b.x - self.x, b.y - self.y);
        if (d < bestD) { bestD = d; target = { label: `Boss: ${b.name}`, x: b.x, y: b.y }; }
      }
    }
    if (!target || bestD < 96) {
      this.objectiveCompassEl.classList.add('hidden');
      return;
    }
    const dx = target.x - self.x;
    const dy = target.y - self.y;
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const dirs = ['→ E', '↘ SE', '↓ S', '↙ SW', '← W', '↖ NW', '↑ N', '↗ NE'];
    const idx = Math.round(((deg + 360) % 360) / 45) % 8;
    const distTiles = Math.round(bestD / SERVER_TILE_PX);
    this.objectiveCompassEl.textContent = `◆ ${dirs[idx]} ${distTiles}m • ${target.label}`;
    this.objectiveCompassEl.classList.remove('hidden');
  }

  private _updateInteractPrompt(self: PlayerState): void {
    const world = this.getWorld();
    if (!world) {
      this.interactPromptEl.classList.add('hidden');
      return;
    }
    const sx = self.x / SERVER_TILE_PX;
    const sz = self.y / SERVER_TILE_PX;
    let hint: string | null = null;

    for (const b of world.buildings.values()) {
      if (b.data.type === 'farm_plot' && b.data.state?.ready) {
        if (Math.hypot(b.root.position.x - sx, b.root.position.z - sz) <= 2.9) {
          hint = 'Harvest Farm Plot';
          break;
        }
      }
    }
    if (!hint) {
      let bestD = 2.6;
      for (const r of world.resources.values()) {
        const d = Math.hypot(r.group.position.x - sx, r.group.position.z - sz);
        if (d < bestD) {
          bestD = d;
          hint = `Gather ${r.data.name}`;
        }
      }
    }
    if (hint) {
      this.interactPromptEl.innerHTML = `<kbd>E</kbd> ${hint}`;
      this.interactPromptEl.classList.remove('hidden');
    } else {
      this.interactPromptEl.classList.add('hidden');
    }
  }

  updateInventoryHUD(
    inventory: InventoryData | null,
    resources: Record<string, number>,
    itemDefs: Record<string, { name: string; rarity: string; description: string }>
  ): void {
    const icons = this.getIcons();
    const strip = document.getElementById('hud-resource-strip')!;
    strip.innerHTML = ['wood', 'stone', 'iron_ore', 'gold_ore', 'crystal']
      .map((k) => `<span class="res-chip" title="${k}">${icons[k] ? `<img src="${icons[k]}" alt="${k}"/>` : ''}${resources[k] ?? 0}</span>`)
      .join('');

    const row = document.getElementById('hotbar-slots')!;
    const now = performance.now();
    row.innerHTML = '';
    for (let i = 0; i < 8; i++) {
      const slot = inventory?.slots?.[i];
      const def = slot ? itemDefs[slot.itemId] : null;
      const rarityClass = def?.rarity ? ` rarity-${def.rarity.toLowerCase()}` : '';
      const div = document.createElement('div');
      div.className = `slot-box${rarityClass}${i === this.selectedHotbarIndex ? ' selected' : ''}`;
      div.innerHTML = `<span class="slot-key">${i + 1}</span>`;
      if (slot) {
        div.title = def ? `${def.name} (${def.rarity})\n${def.description}` : slot.itemId;
        if (icons[slot.itemId]) div.innerHTML += `<img src="${icons[slot.itemId]}" alt="${slot.itemId}"/>`;
        if (slot.quantity > 1) div.innerHTML += `<span class="slot-qty">${slot.quantity}</span>`;
      }
      const remMs = this.hotbarCdUntil[i] - now;
      if (remMs > 20) {
        const sweep = document.createElement('span');
        sweep.className = 'slot-cd-sweep';
        sweep.style.animationDuration = `${Math.round(remMs)}ms`;
        div.appendChild(sweep);
      }
      div.addEventListener('click', () => {
        this.selectedHotbarIndex = i;
        this.triggerHotbarCooldown(i);
        this.onHotbarActivate(i);
      });
      row.appendChild(div);
    }

    const activeSlot = inventory?.slots?.[this.selectedHotbarIndex];
    if (activeSlot) {
      const activeDef = itemDefs[activeSlot.itemId];
      const label = activeDef ? activeDef.name : activeSlot.itemId.replace(/_/g, ' ');
      this.activeLabelEl.textContent = `${label}${activeSlot.quantity > 1 ? ` ×${activeSlot.quantity}` : ''}`;
      this.activeLabelEl.classList.remove('hidden');
    } else {
      this.activeLabelEl.classList.add('hidden');
    }
  }

  private _renderHeroAvatar(cls: string, skin: string): void {
    const sig = `${cls}:${skin}`;
    if (sig === this.lastAvatarSig) return;
    this.lastAvatarSig = sig;
    const c = this.heroAvatarCanvas.getContext('2d');
    if (!c) return;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, 44, 44);
    const tunic = SKIN_HEX[skin] || '#48c774';
    const px = (x: number, y: number, w: number, h: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(x, y, w, h);
    };
    // Crisp 64-bit upper-body RPG portrait
    px(10, 27, 24, 15, tunic);
    px(10, 27, 24, 3, 'rgba(255,255,255,0.28)');
    px(13, 11, 18, 16, '#f4c7a1');
    px(16, 18, 3, 3, '#0f172a');
    px(25, 18, 3, 3, '#0f172a');
    px(17, 19, 1, 1, '#ffffff');
    px(26, 19, 1, 1, '#ffffff');
    if (cls === 'ranger') {
      px(10, 7, 24, 6, '#166534'); px(14, 4, 16, 4, '#22c55e'); px(30, 3, 4, 6, '#ef4444');
    } else if (cls === 'knight') {
      px(11, 6, 22, 8, '#94a3b8'); px(13, 8, 18, 3, '#e2e8f0'); px(19, 2, 6, 5, '#ef4444');
    } else if (cls === 'mage') {
      px(8, 9, 28, 4, '#581c87'); px(13, 4, 18, 6, '#7e22ce'); px(18, 1, 8, 4, '#c084fc');
    } else {
      px(10, 7, 24, 6, '#d97706'); px(13, 4, 18, 4, '#fbbf24');
    }
  }

  triggerHotbarCooldown(slotIdx: number, durationMs = 420): void {
    if (slotIdx < 0 || slotIdx >= 8) return;
    this.hotbarCdUntil[slotIdx] = performance.now() + durationMs;
    const row = document.getElementById('hotbar-slots');
    const slotEl = row?.children?.[slotIdx] as HTMLElement | undefined;
    if (!slotEl) return;
    slotEl.querySelectorAll('.slot-cd-sweep').forEach((n) => n.remove());
    const sweep = document.createElement('span');
    sweep.className = 'slot-cd-sweep';
    sweep.style.animationDuration = `${durationMs}ms`;
    slotEl.appendChild(sweep);
    window.setTimeout(() => sweep.remove(), durationMs + 40);
  }

  private _setBar(id: string, val: number, max: number, label: string): void {
    const pct = Math.max(0, Math.min(100, (val / Math.max(1, max)) * 100));
    document.getElementById(`bar-${id}`)!.style.width = `${pct}%`;
    document.getElementById(`txt-${id}`)!.textContent = label;
  }

  /**
   * Renders a crystal-clear Minimap in either:
   * - RADAR mode (zoomed 52x52 tile view around the player showing real lakes, walls, trees, mobs, towers, & directional player arrow)
   * - WORLD mode (full 160x160 detailed terrain overview with biome labels & boss skulls)
   */
  private _renderMinimap(self: PlayerState, players: PlayerState[], monsters: MonsterState[]): void {
    const ctx = this.minimapCtx;
    const W = this.minimapCanvas.width;
    const H = this.minimapCanvas.height;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0c1420';
    ctx.fillRect(0, 0, W, H);

    const mapTiles = this.overviewMap?.mapTiles || 160;
    const isRadar = this.minimapMode === 'radar';
    const viewTiles = isRadar ? 52 : mapTiles;
    const selfTx = self.x / SERVER_TILE_PX;
    const selfTy = self.y / SERVER_TILE_PX;

    const camMinX = isRadar ? Math.max(0, Math.min(mapTiles - viewTiles, selfTx - viewTiles / 2)) : 0;
    const camMinY = isRadar ? Math.max(0, Math.min(mapTiles - viewTiles, selfTy - viewTiles / 2)) : 0;

    const toCanvas = (serverX: number, serverY: number) => ({
      x: ((serverX / SERVER_TILE_PX - camMinX) / viewTiles) * W,
      y: ((serverY / SERVER_TILE_PX - camMinY) / viewTiles) * H
    });

    // 1. Real 160x160 terrain bitmap
    if (this.terrainCanvas) {
      ctx.drawImage(this.terrainCanvas, camMinX, camMinY, viewTiles, viewTiles, 0, 0, W, H);
    }

    // 2. Subtle tactical grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    const stepPx = W / 4;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * stepPx, 0); ctx.lineTo(i * stepPx, H);
      ctx.moveTo(0, i * stepPx); ctx.lineTo(W, i * stepPx);
      ctx.stroke();
    }

    // 3. Loaded Resource nodes (subtle dark-green tree & ore dots in Radar mode!)
    const world = this.getWorld();
    if (world && isRadar) {
      for (const r of world.resources.values()) {
        const pt = toCanvas(r.data.x, r.data.y);
        if (pt.x < -3 || pt.y < -3 || pt.x > W + 3 || pt.y > H + 3) continue;
        ctx.fillStyle =
          r.data.type.includes('tree') ? '#194d20' :
          r.data.type === 'crystal_node' ? '#60a5fa' :
          r.data.type === 'gold_vein' || r.data.type === 'dungeon_chest' ? '#facc15' : '#cbd5e1';
        ctx.fillRect(Math.floor(pt.x) - 1, Math.floor(pt.y) - 1, 3, 3);
      }
    }

    // 4. Base Buildings & Towers (bright cyan/blue with dark outline)
    if (world) {
      for (const b of world.buildings.values()) {
        const pt = toCanvas(b.data.x, b.data.y);
        if (pt.x < -4 || pt.y < -4 || pt.x > W + 4 || pt.y > H + 4) continue;
        const sz = b.data.isTower ? 5 : 3;
        ctx.fillStyle = '#090c14';
        ctx.fillRect(Math.floor(pt.x) - Math.floor(sz / 2) - 1, Math.floor(pt.y) - Math.floor(sz / 2) - 1, sz + 2, sz + 2);
        ctx.fillStyle = b.data.isTower ? '#38bdf8' : b.data.type === 'campfire' ? '#f97316' : '#a78bfa';
        ctx.fillRect(Math.floor(pt.x) - Math.floor(sz / 2), Math.floor(pt.y) - Math.floor(sz / 2), sz, sz);
      }
    }

    // 5. Boss Shrines (crisp diamond markers)
    for (const s of this.overviewMap?.bossShrines || []) {
      const pt = toCanvas(s.x, s.y);
      if (pt.x < -6 || pt.y < -6 || pt.x > W + 6 || pt.y > H + 6) continue;
      ctx.fillStyle = '#090c14';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Active Monsters & Bosses (with pulsing Boss beacon)
    this.radarPulse = (this.radarPulse + 0.05) % 1;
    for (const m of monsters) {
      const pt = toCanvas(m.x, m.y);
      if (pt.x < -4 || pt.y < -4 || pt.x > W + 4 || pt.y > H + 4) continue;
      if (m.isBoss) {
        ctx.strokeStyle = `rgba(239, 68, 68, ${(1 - this.radarPulse) * 0.8})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4 + this.radarPulse * 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#090c14';
        ctx.fillRect(pt.x - 4, pt.y - 4, 8, 8);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(pt.x - 3, pt.y - 3, 6, 6);
      } else if (isRadar) {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(Math.floor(pt.x) - 1, Math.floor(pt.y) - 1, 3, 3);
      }
    }

    // 7. Players (allies = crisp white/cyan dot; self = bold golden directional pointer + Radar sonar pulse!)
    for (const p of players) {
      const pt = toCanvas(p.x, p.y);
      if (p.id === self.id) {
        if (isRadar) {
          ctx.strokeStyle = `rgba(74, 222, 128, ${(1 - this.radarPulse) * 0.45})`;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 6 + this.radarPulse * 28, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.save();
        ctx.translate(pt.x, pt.y);
        const rot =
          p.facing === 'up' ? 0 :
          p.facing === 'right' ? Math.PI / 2 :
          p.facing === 'down' ? Math.PI : -Math.PI / 2;
        ctx.rotate(rot);
        ctx.fillStyle = '#090c14';
        ctx.beginPath();
        ctx.moveTo(0, -7); ctx.lineTo(5.5, 5.5); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 5.5); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(0, -5); ctx.lineTo(4, 4); ctx.lineTo(0, 2); ctx.lineTo(-4, 4); ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = '#090c14';
        ctx.fillRect(pt.x - 3.5, pt.y - 3.5, 7, 7);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(pt.x - 2.5, pt.y - 2.5, 5, 5);
      }
    }

    // 8. Crisp Biome mini-labels in WORLD mode + Compass 'N' badge
    if (!isRadar) {
      ctx.font = 'bold 9px "Courier New", monospace';
      ctx.textAlign = 'center';
      const drawMiniTag = (txt: string, x: number, y: number) => {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(txt, x, y);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(txt, x, y);
      };
      drawMiniTag('SNOW', W * 0.22, H * 0.16);
      drawMiniTag('DUNGEON', W * 0.78, H * 0.16);
      drawMiniTag('FOREST', W * 0.5, H * 0.52);
      drawMiniTag('DESERT', W * 0.22, H * 0.88);
      drawMiniTag('SWAMP', W * 0.78, H * 0.88);
    }

    // North compass indicator
    ctx.fillStyle = 'rgba(10, 15, 24, 0.8)';
    ctx.fillRect(W / 2 - 8, 2, 16, 12);
    ctx.font = 'bold 10px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f87171';
    ctx.fillText('N', W / 2, 11);
  }
}
