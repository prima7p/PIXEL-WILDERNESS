import { BIOME_COLORS, WORLD_PIXEL_SIZE } from '../core/constants.ts';
import type {
  GameSettings,
  InventoryData,
  OverviewMapData,
  PlayerState,
  QuestProgress,
  WorldSnapshotPayload
} from '../core/types.ts';
import type { GameWorld3D } from '../scenes/GameWorld3D.ts';

/**
 * In-Game 3D HUD Controller: Survival Bars, Active Quest Tracker, Boss Health Bar,
 * Day/Night + Weather clock, Minimap Canvas, Resource Strip, and 8-Slot Hotbar.
 */
export class HUD3D {
  public overviewMap: OverviewMapData | null = null;
  public latestSnapshot: WorldSnapshotPayload | null = null;
  public selectedHotbarIndex = 0;

  private readonly hudRoot = document.getElementById('hud-root')!;
  private readonly minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
  private readonly minimapCtx = this.minimapCanvas.getContext('2d')!;
  private readonly minimapBox = document.getElementById('minimap-box')!;
  private announcementTimer: number | null = null;

  constructor(
    private readonly getIcons: () => Record<string, string>,
    private readonly getWorld: () => GameWorld3D | null,
    private readonly onHotbarActivate: (slotIdx: number) => void,
    private readonly onOpenQuests: () => void
  ) {
    document.getElementById('hud-quest-tracker')?.addEventListener('click', () => this.onOpenQuests());
  }

  setVisible(visible: boolean): void {
    this.hudRoot.classList.toggle('hidden', !visible);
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

    this._setBar('hp', self.hp, self.maxHp, `${self.hp}/${self.maxHp}`);
    this._setBar('stamina', self.stamina, self.maxStamina, `${self.stamina}`);
    this._setBar('hunger', self.hunger, self.maxHunger, `${self.hunger}`);
    this._setBar('thirst', self.thirst, self.maxThirst, `${self.thirst}`);
    this._setBar('xp', self.xp, self.xpNeeded, `${self.xp}/${self.xpNeeded}`);

    document.getElementById('hud-temp')!.textContent = `🌡 ${self.temperature}°C`;
    document.getElementById('hud-poison')!.classList.toggle('hidden', !self.poisoned);

    if (snap.survival) {
      const s = snap.survival;
      document.getElementById('hud-day-phase')!.textContent = `${s.isNight ? '🌙' : '☀'} Day ${s.dayNumber} • ${s.timeLabel} (${s.phase})`;
      document.getElementById('hud-weather')!.textContent = s.weather.toUpperCase();
      document.getElementById('hud-night-alert')!.classList.toggle('hidden', !s.isNight);
    }

    document.getElementById('hud-player-count')!.textContent = `👥 ${snap.players.length} Online`;
    document.getElementById('hud-room-code')!.textContent = roomCode || 'SOLO';

    // Boss Health Bar if near any active boss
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
      const pct = Math.max(0, Math.min(100, (activeBoss.hp / activeBoss.maxHp) * 100));
      document.getElementById('boss-bar-fill')!.style.width = `${pct}%`;
    } else {
      bossWrap.classList.add('hidden');
    }

    this.minimapBox.classList.toggle('hidden', !settings.showMinimap);
    if (settings.showMinimap) {
      this._renderMinimap(self, snap.players || []);
    }
  }

  updateInventoryHUD(inventory: InventoryData | null, resources: Record<string, number>, itemDefs: Record<string, { name: string; rarity: string; description: string }>): void {
    const icons = this.getIcons();
    const strip = document.getElementById('hud-resource-strip')!;
    strip.innerHTML = ['wood', 'stone', 'iron_ore', 'gold_ore', 'crystal']
      .map((k) => `<span class="res-chip" title="${k}">${icons[k] ? `<img src="${icons[k]}" alt="${k}"/>` : ''}${resources[k] ?? 0}</span>`)
      .join('');

    const row = document.getElementById('hotbar-slots')!;
    row.innerHTML = '';
    for (let i = 0; i < 8; i++) {
      const slot = inventory?.slots?.[i];
      const div = document.createElement('div');
      div.className = `slot-box${i === this.selectedHotbarIndex ? ' selected' : ''}`;
      div.innerHTML = `<span class="slot-key">${i + 1}</span>`;
      if (slot) {
        const def = itemDefs[slot.itemId];
        div.title = def ? `${def.name} (${def.rarity})\n${def.description}` : slot.itemId;
        if (icons[slot.itemId]) div.innerHTML += `<img src="${icons[slot.itemId]}" alt="${slot.itemId}"/>`;
        if (slot.quantity > 1) div.innerHTML += `<span class="slot-qty">${slot.quantity}</span>`;
      }
      div.addEventListener('click', () => {
        this.selectedHotbarIndex = i;
        this.onHotbarActivate(i);
      });
      row.appendChild(div);
    }
  }

  private _setBar(id: string, val: number, max: number, label: string): void {
    const pct = Math.max(0, Math.min(100, (val / Math.max(1, max)) * 100));
    document.getElementById(`bar-${id}`)!.style.width = `${pct}%`;
    document.getElementById(`txt-${id}`)!.textContent = label;
  }

  private _renderMinimap(self: PlayerState, players: PlayerState[]): void {
    const ctx = this.minimapCtx;
    const W = this.minimapCanvas.width;
    const H = this.minimapCanvas.height;
    ctx.clearRect(0, 0, W, H);

    if (this.overviewMap) {
      const { size, biomes, bossShrines } = this.overviewMap;
      const cw = W / size;
      const ch = H / size;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          ctx.fillStyle = BIOME_COLORS[biomes[y * size + x]] || '#3d8c40';
          ctx.fillRect(Math.floor(x * cw), Math.floor(y * ch), Math.ceil(cw), Math.ceil(ch));
        }
      }
      ctx.fillStyle = '#f59e0b';
      for (const s of bossShrines || []) {
        ctx.fillRect((s.x / WORLD_PIXEL_SIZE) * W - 2, (s.y / WORLD_PIXEL_SIZE) * H - 2, 4, 4);
      }
    }

    const world = this.getWorld();
    if (world) {
      ctx.fillStyle = '#38bdf8';
      for (const b of world.buildings.values()) {
        ctx.fillRect((b.data.x / WORLD_PIXEL_SIZE) * W - 1, (b.data.y / WORLD_PIXEL_SIZE) * H - 1, 2, 2);
      }
    }

    for (const p of players) {
      ctx.fillStyle = p.id === self.id ? '#fde047' : '#ffffff';
      ctx.fillRect((p.x / WORLD_PIXEL_SIZE) * W - 2, (p.y / WORLD_PIXEL_SIZE) * H - 2, 5, 5);
    }
  }
}
