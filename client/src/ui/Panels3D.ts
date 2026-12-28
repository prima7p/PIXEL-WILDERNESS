import { BIOME_COLORS, RARITY_COLORS, SKIN_HEX, WORLD_PIXEL_SIZE, WORLD_TILES, escapeHtml, getHeroCostume, getHeroCostumeSheetImage } from '../core/constants.ts';
import type {
  BuildingState,
  EquipmentState,
  InventoryData,
  ItemDef,
  QuestProgress
} from '../core/types.ts';
import type { NetworkClient } from '../network/NetworkClient.ts';
import type { AudioEngine } from '../systems/AudioEngine.ts';
import type { GameWorld3D } from '../scenes/GameWorld3D.ts';
import type { PerfPreset } from '../systems/VFXManager.ts';
import type { HUD3D, MapStyleMode } from './HUD3D.ts';

interface EquipSlotDom {
  key: 'weapon' | 'armor' | 'tool';
  label: string;
  glyph: string;
  card: HTMLDivElement;
  box: HTMLDivElement;
  img: HTMLImageElement;
  dur: HTMLSpanElement;
  placeholder: HTMLSpanElement;
  nameEl: HTMLDivElement;
  validSym: HTMLSpanElement;
  invalidSym: HTMLSpanElement;
  itemId: string | null;
  lastBoxClass?: string;
  lastBorder?: string;
}

interface BagSlotDom {
  index: number;
  cell: HTMLDivElement;
  keyEl: HTMLSpanElement | null;
  img: HTMLImageElement;
  qtyEl: HTMLSpanElement;
  durEl: HTMLSpanElement;
  validSym: HTMLSpanElement;
  invalidSym: HTMLSpanElement;
  itemId: string | null;
  quantity: number;
  lastClass?: string;
  lastBorder?: string;
}

export interface PresetBenchmarkMetrics {
  preset: PerfPreset;
  device: string;
  resolution: string;
  avgFrameMs: number;
  p95FrameMs: number;
  maxFrameMs: number;
  avgFps: number;
  avgInputMs: number;
  maxInputMs: number;
  heapBeforeMb: number | null;
  heapPeakMb: number | null;
  heapDeltaMb: number | null;
  opsRun: number;
  passedLowGate: boolean;
}

const INV_PERF_SUMMARIES: Record<PerfPreset, string> = {
  low: 'LOW: Outline + ✓/✖ + Stat langsung • Partikel, glow & shake OFF • Sprite reuse • Panel tersembunyi dijeda',
  medium: 'MEDIUM: Efek seimbang • Cap 2 burst bersamaan • Sprite pool aktif • Panel tersembunyi dijeda',
  high: 'HIGH: Efek 128-Bit penuh • Shimmer, glow & 4 burst pooled • Panel tersembunyi dijeda'
};

/**
 * Modular In-Game Panels: Inventory (Drag & Drop + Equipment), Crafting,
 * 3D Building & 6-Tower Palette, Structure Inspector + Storage Chest,
 * Quests & Achievements, Full World Map, Character Overview, and Chat.
 */
export class Panels3D {
  private dragFromIndex: number | null = null;
  private invRarityFilter = 'all';
  private invCatFilter = 'all';
  private selectedInvSlot: number | null = null;
  private perfPreset: PerfPreset = 'medium';
  private onPresetChange: ((preset: PerfPreset) => void) | null = null;

  // Reusable DOM + Sprite pools for Inventory & Equipment (zero innerHTML churn!)
  private invDomReady = false;
  private equipSlotNodes: EquipSlotDom[] = [];
  private bagSlotNodes: BagSlotDom[] = [];
  private invCatButtons = new Map<string, HTMLButtonElement>();
  private invRarityButtons = new Map<string, HTMLButtonElement>();
  private lastPaperDollSig = '';
  private lastStatsHtmlSig = '';
  private prevCombatStats: { atk: number; def: number; maxHp: number; spd: string } | null = null;
  private statDeltaTimer: number | null = null;
  private lastStatDelta: { atk: number; def: number; maxHp: number; until: number } | null = null;
  private slotSparkPool: HTMLSpanElement[] = [];
  private activeSlotBursts = 0;
  private invFxTimers = new Set<number>();
  private invBenchRunning = false;
  private activeCraftCat = 'all';
  private activeBuildTab: 'palette' | 'command' = 'palette';
  private deathCountdownTimer: number | null = null;
  private lastDeathCause = 'Slain in the Wilderness';
  private activeShopTab: 'buy' | 'sell' = 'buy';
  private lastShopGold: number | null = null;
  private goldRollTimer: number | null = null;
  private lockedItemIds = new Set<string>(this._loadLockedItems());
  private activeQuestTab = 'quests';
  private activeCodexCat = 'all';
  private selectedCodexItem: string | null = null;
  private activeJournalTab: 'history' | 'locations' | 'bestiary' | 'recipes' = 'history';
  private journalLog: Array<{ day: number; time: string; tag: string; text: string }> = [];
  private sessionStartMs = Date.now();
  private discoveredItems = new Set<string>();
  public inspectingUid: string | null = null;

  // Full-Screen Interactive World Roadmap state (zoom, pan, stage ping)
  private mapZoom = 1.0;
  private mapCenterX = WORLD_PIXEL_SIZE / 2;
  private mapCenterY = WORLD_PIXEL_SIZE / 2;
  private mapShowRoute = true;
  private mapShowFog = true;
  private exploredSpots: Array<{ x: number; y: number }> = [];
  private fogCanvas: HTMLCanvasElement | null = null;
  private lastWaystoneSig = '';
  private mapDragging = false;
  private mapDragStartX = 0;
  private mapDragStartY = 0;
  private mapDragOrigCX = WORLD_PIXEL_SIZE / 2;
  private mapDragOrigCY = WORLD_PIXEL_SIZE / 2;
  private mapFocusedBiome: string | null = null;
  private mapPingPos: { x: number; y: number; until: number } | null = null;
  private lastRoadmapSig = '';
  private atlasImg: HTMLImageElement | null = null;
  private atlasImgLoaded = false;

  constructor(
    private readonly network: NetworkClient,
    private readonly audio: AudioEngine,
    private readonly hud: HUD3D,
    private readonly getWorld: () => GameWorld3D | null,
    private readonly getState: () => {
      selfPlayerId: number | null;
      inventory: InventoryData | null;
      equipment: EquipmentState;
      quests: QuestProgress[];
      achievements: Array<{ code: string }>;
    },
    private readonly toast: (msg: string, type?: string) => void,
    private readonly closeAllModals: () => void,
    private readonly openModal: (id: string) => void
  ) {
    // Quest / Achievement tab toggle
    document.querySelectorAll<HTMLElement>('[data-quest-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeQuestTab = btn.dataset.questTab || 'quests';
        document.querySelectorAll('[data-quest-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('quests-list')!.classList.toggle('hidden', this.activeQuestTab !== 'quests');
        document.getElementById('achievements-list')!.classList.toggle('hidden', this.activeQuestTab !== 'achievements');
        this.renderQuests();
      });
    });

    // Shop Buy / Sell tab toggle
    document.querySelectorAll<HTMLElement>('[data-shop-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeShopTab = btn.dataset.shopTab === 'sell' ? 'sell' : 'buy';
        document.querySelectorAll('[data-shop-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        this.renderShop();
      });
    });

    // Compendium / Codex category tabs
    document.querySelectorAll<HTMLElement>('[data-codex-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeCodexCat = btn.dataset.codexCat || 'all';
        document.querySelectorAll('[data-codex-cat]').forEach((b) => b.classList.toggle('active', b === btn));
        this.renderCompendium();
      });
    });

    // Backpack 1-Click Server Sort (preserves Hotbar 1-8!)
    document.getElementById('btn-inv-sort')?.addEventListener('click', () => {
      this.network.send('inventory:sort', {}).then((res) => {
        if (res.ok) {
          this.audio.playSfx('ui_click');
          this.toast(res.message || 'Backpack sorted!', 'success');
        } else {
          this.toast(res.error || 'Sort failed.', 'error');
        }
      });
    });

    // Low-Spec Performance & Compatibility preset buttons inside Inventory & Equipment
    document.querySelectorAll<HTMLButtonElement>('[data-perf-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = (btn.dataset.perfPreset || 'medium') as PerfPreset;
        this.audio.playSfx('ui_click');
        if (this.onPresetChange) this.onPresetChange(preset);
        else this.setPerformancePreset(preset);
      });
    });
    document.getElementById('btn-inv-perf-bench')?.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.runInventoryPresetBenchmark(this.perfPreset);
    });

    // Chat submit
    const chatForm = document.getElementById('chat-form') as HTMLFormElement;
    const chatInput = document.getElementById('chat-input') as HTMLInputElement;
    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (!text) { chatInput.blur(); return; }
      this.network.send('chat:send', { text });
      chatInput.value = '';
      chatInput.blur();
    });

    this._initFullScreenMapControls();
    // Pre-build reusable Inventory DOM & Spark Pool once at boot to eliminate first-open spike on Low-Spec CPUs!
    this._ensureInventoryDom();
    this._ensureSparkPool();
  }

  private _worldTiles(): number {
    return this.hud.overviewMap?.mapTiles || WORLD_TILES;
  }

  private _worldPx(): number {
    return this._worldTiles() * 32;
  }

  private _initFullScreenMapControls(): void {
    const canvas = document.getElementById('worldmap-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;

    const styleBtn = document.getElementById('btn-map-style');
    const styleOrder: MapStyleMode[] = ['atlas', 'parchment', 'tactical'];
    const styleLabels: Record<MapStyleMode, string> = {
      atlas: '🗺 ATLAS',
      parchment: '📜 PERKAMEN',
      tactical: '⚡ TAKTIS'
    };
    styleBtn?.addEventListener('click', () => {
      const idx = styleOrder.indexOf(this.hud.mapStyle);
      const next = styleOrder[(idx + 1) % styleOrder.length];
      this.hud.setMapStyle(next);
      styleBtn.textContent = styleLabels[next];
      this.audio.playSfx('ui_click');
      this.renderWorldMap();
    });

    const clearPinBtn = document.getElementById('btn-map-clear-pin');
    clearPinBtn?.addEventListener('click', () => {
      this.hud.clearCustomPin();
      clearPinBtn.classList.add('hidden');
      this.audio.playSfx('ui_click');
      this.toast('📍 Custom Pin dihapus.', 'info');
      this.renderWorldMap();
    });

    document.getElementById('btn-map-zoom-in')?.addEventListener('click', () => {
      this.mapZoom = Math.min(5.0, this.mapZoom * 1.35);
      this.renderWorldMap();
    });
    document.getElementById('btn-map-zoom-out')?.addEventListener('click', () => {
      this.mapZoom = Math.max(1.0, this.mapZoom / 1.35);
      if (this.mapZoom <= 1.02) {
        this.mapZoom = 1.0;
        const half = this._worldPx() / 2;
        this.mapCenterX = half;
        this.mapCenterY = half;
      }
      this.renderWorldMap();
    });
    document.getElementById('btn-map-reset')?.addEventListener('click', () => {
      this.mapZoom = 1.0;
      const half = this._worldPx() / 2;
      this.mapCenterX = half;
      this.mapCenterY = half;
      this.mapFocusedBiome = null;
      this.mapPingPos = null;
      this.renderWorldMap();
    });
    document.getElementById('btn-map-center')?.addEventListener('click', () => {
      const selfId = this.getState().selfPlayerId;
      const self = this.hud.latestSnapshot?.players.find((p) => p.id === selfId);
      if (self) {
        this.mapCenterX = self.x;
        this.mapCenterY = self.y;
        this.mapZoom = Math.max(2.2, this.mapZoom);
        this.renderWorldMap();
      }
    });
    const routeBtn = document.getElementById('btn-map-route');
    routeBtn?.addEventListener('click', () => {
      this.mapShowRoute = !this.mapShowRoute;
      routeBtn.textContent = this.mapShowRoute ? '★ ROUTE: ON' : '★ ROUTE: OFF';
      this.renderWorldMap();
    });
    const fogBtn = document.getElementById('btn-map-fog');
    fogBtn?.addEventListener('click', () => {
      this.mapShowFog = !this.mapShowFog;
      fogBtn.textContent = this.mapShowFog ? '🌫 FOG: ON' : '🌫 FOG: OFF';
      this.renderWorldMap();
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
      this.mapZoom = Math.max(1.0, Math.min(5.0, this.mapZoom * factor));
      if (this.mapZoom <= 1.02) {
        this.mapZoom = 1.0;
        const half = this._worldPx() / 2;
        this.mapCenterX = half;
        this.mapCenterY = half;
      }
      this.scheduleWorldMapRender();
    }, { passive: false });

    const handlePinClick = (e: MouseEvent) => {
      e.preventDefault();
      const hit = this._screenToWorld(canvas, e.clientX, e.clientY);
      if (!hit.inside) return;
      const worldPx = this._worldPx();
      const span = worldPx / this.mapZoom;
      const { drawSize } = this._mapProjection(canvas);
      const existing = this.hud.customPin;
      if (existing) {
        const pxDist = (Math.hypot(existing.x - hit.wx, existing.y - hit.wy) / span) * drawSize;
        if (pxDist < 18) {
          this.hud.clearCustomPin();
          document.getElementById('btn-map-clear-pin')?.classList.add('hidden');
          this.audio.playSfx('ui_click');
          this.toast('📍 Custom Pin dihapus.', 'info');
          this.renderWorldMap();
          return;
        }
      }
      this.hud.setCustomPin(hit.wx, hit.wy);
      document.getElementById('btn-map-clear-pin')?.classList.remove('hidden');
      this.audio.playSfx('ui_click');
      const tx = Math.floor(hit.wx / 32);
      const ty = Math.floor(hit.wy / 32);
      this.toast(`📍 Pin dipasang di X:${tx} Z:${ty} — Kompas HUD aktif!`, 'success');
      this.renderWorldMap();
    };
    canvas.addEventListener('contextmenu', handlePinClick);
    canvas.addEventListener('dblclick', handlePinClick);

    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.mapDragging = true;
      this.mapDragStartX = e.clientX;
      this.mapDragStartY = e.clientY;
      this.mapDragOrigCX = this.mapCenterX;
      this.mapDragOrigCY = this.mapCenterY;
    });

    window.addEventListener('mousemove', (e) => {
      const panel = document.getElementById('panel-map');
      if (!panel || panel.classList.contains('hidden')) return;
      const worldPx = this._worldPx();
      const worldTiles = this._worldTiles();
      if (this.mapDragging) {
        const rect = canvas.getBoundingClientRect();
        const span = worldPx / this.mapZoom;
        const scale = span / Math.max(1, Math.min(rect.width, rect.height));
        this.mapCenterX = Math.max(0, Math.min(worldPx, this.mapDragOrigCX - (e.clientX - this.mapDragStartX) * scale));
        this.mapCenterY = Math.max(0, Math.min(worldPx, this.mapDragOrigCY - (e.clientY - this.mapDragStartY) * scale));
        this.scheduleWorldMapRender();
      } else if (e.target === canvas) {
        const hit = this._screenToWorld(canvas, e.clientX, e.clientY);
        const tx = Math.max(0, Math.min(worldTiles - 1, Math.floor(hit.wx / 32)));
        const ty = Math.max(0, Math.min(worldTiles - 1, Math.floor(hit.wy / 32)));
        const bar = document.getElementById('worldmap-coords-bar');
        const pinHint = this.hud.customPin
          ? ` • 📍 Pin X:${Math.floor(this.hud.customPin.x / 32)} Z:${Math.floor(this.hud.customPin.y / 32)}`
          : '';
        if (bar) bar.textContent = `Cursor: X:${tx} Z:${ty} (${worldTiles}×${worldTiles}m) • Zoom: ${this.mapZoom.toFixed(1)}×${pinHint} • RMB/2×Klik: Pin 📍`;
      }
    });

    window.addEventListener('mouseup', () => {
      this.mapDragging = false;
    });

    window.addEventListener('resize', () => {
      const panel = document.getElementById('panel-map');
      if (panel && !panel.classList.contains('hidden')) this.renderWorldMap();
    });
  }

  private _screenToWorld(
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number
  ): { wx: number; wy: number; inside: boolean } {
    const rect = canvas.getBoundingClientRect();
    const { ox, oy, drawSize } = this._mapProjection(canvas);
    const cx = ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const cy = ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    const inside = cx >= ox && cx <= ox + drawSize && cy >= oy && cy <= oy + drawSize;
    const worldPx = this._worldPx();
    const span = worldPx / this.mapZoom;
    const wx = Math.max(0, Math.min(worldPx, this.mapCenterX - span / 2 + ((cx - ox) / drawSize) * span));
    const wy = Math.max(0, Math.min(worldPx, this.mapCenterY - span / 2 + ((cy - oy) / drawSize) * span));
    return { wx, wy, inside };
  }

  private _mapProjection(canvas: HTMLCanvasElement): { ox: number; oy: number; drawSize: number } {
    const drawSize = Math.min(canvas.width, canvas.height);
    return {
      ox: (canvas.width - drawSize) / 2,
      oy: (canvas.height - drawSize) / 2,
      drawSize
    };
  }

  private getIcons(): Record<string, string> {
    return this.getWorld()?.textures.itemIcons || {};
  }

  addChatMessage(msg: { sender?: string; text: string; system?: boolean }): void {
    const log = document.getElementById('chat-messages')!;
    const div = document.createElement('div');
    div.className = `chat-msg${msg.system ? ' system' : ''}`;
    if (msg.system) {
      div.textContent = `[System] ${msg.text}`;
    } else {
      const span = document.createElement('span');
      span.className = 'chat-sender';
      span.textContent = `${msg.sender}: `;
      div.appendChild(span);
      div.appendChild(document.createTextNode(msg.text));
    }
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    while (log.children.length > 60) log.removeChild(log.firstChild!);
  }

  public bindPresetChangeHandler(handler: (preset: PerfPreset) => void): void {
    this.onPresetChange = handler;
  }

  public getPerformancePreset(): PerfPreset {
    return this.perfPreset;
  }

  public setPerformancePreset(preset: PerfPreset): void {
    this.perfPreset = preset;
    document.querySelectorAll<HTMLButtonElement>('[data-perf-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.perfPreset === preset);
    });
    const summaryEl = document.getElementById('inv-perf-summary');
    if (summaryEl) summaryEl.textContent = INV_PERF_SUMMARIES[preset];
    if (preset === 'low') {
      this._clearInventoryTransientFx();
    }
    const panel = document.getElementById('panel-inventory');
    if (panel && !panel.classList.contains('hidden')) {
      this.lastPaperDollSig = '';
      this.renderInventory();
    }
  }

  public onInventoryVisibilityChange(visible: boolean): void {
    const panel = document.getElementById('panel-inventory');
    if (panel) panel.classList.toggle('panel-anim-paused', !visible);
    if (!visible) {
      this.dragFromIndex = null;
      this._clearInventoryTransientFx();
    }
  }

  private _trackInvTimer(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      this.invFxTimers.delete(id);
      fn();
    }, ms);
    this.invFxTimers.add(id);
    return id;
  }

  private _clearInventoryTransientFx(): void {
    for (const id of this.invFxTimers) window.clearTimeout(id);
    this.invFxTimers.clear();
    this.activeSlotBursts = 0;
    for (const sp of this.slotSparkPool) {
      sp.classList.remove('active');
    }
    for (const eq of this.equipSlotNodes) {
      eq.card.classList.remove('drop-valid', 'drop-invalid', 'shake-invalid', 'equip-instant-valid', 'equip-instant-invalid');
      eq.box.classList.remove('drop-valid', 'drop-invalid', 'shake-invalid', 'slot-pop', 'slot-instant-outline');
    }
    for (const bag of this.bagSlotNodes) {
      bag.cell.classList.remove('is-dragging', 'drop-valid', 'drop-invalid', 'shake-invalid', 'slot-pop', 'slot-instant-outline');
    }
    document.getElementById('inv-doll-frame')?.classList.remove('equip-flash');
  }

  private _ensureSparkPool(): void {
    if (this.slotSparkPool.length > 0) return;
    const host = document.getElementById('app-shell') || document.body;
    for (let i = 0; i < 16; i++) {
      const sp = document.createElement('span');
      sp.className = 'slot-spark pooled-spark';
      host.appendChild(sp);
      this.slotSparkPool.push(sp);
    }
  }

  private _showDirectStatFeedback(text: string, tone: 'up' | 'down' | 'invalid'): void {
    const el = document.getElementById('inv-stat-feedback');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden', 'delta-down', 'delta-invalid');
    if (tone === 'down') el.classList.add('delta-down');
    if (tone === 'invalid') el.classList.add('delta-invalid');
    if (this.statDeltaTimer !== null) window.clearTimeout(this.statDeltaTimer);
    this.statDeltaTimer = window.setTimeout(() => {
      el.classList.add('hidden');
      this.statDeltaTimer = null;
    }, 2400);
  }

  private _ensureInventoryDom(): void {
    if (this.invDomReady) return;
    const eqWrap = document.getElementById('equip-slots');
    const grid = document.getElementById('inventory-grid');
    if (!eqWrap || !grid) return;

    // Build reusable Equipment slot DOM & sprite nodes ONCE
    eqWrap.innerHTML = '';
    this.equipSlotNodes = [];
    const slotMeta: Array<{ key: 'weapon' | 'armor' | 'tool'; label: string; glyph: string }> = [
      { key: 'weapon', label: 'WEAPON', glyph: '⚔' },
      { key: 'armor', label: 'ARMOR', glyph: '🛡' },
      { key: 'tool', label: 'TOOL', glyph: '⛏' }
    ];

    for (const meta of slotMeta) {
      const card = document.createElement('div');
      card.className = 'equip-slot-card';
      card.dataset.equipSlot = meta.key;

      const box = document.createElement('div');
      box.className = 'slot-box';

      const img = document.createElement('img');
      img.alt = meta.key;
      img.style.display = 'none';

      const dur = document.createElement('span');
      dur.className = 'slot-dur';
      dur.innerHTML = '<i style="width:96%"></i>';
      dur.style.display = 'none';

      const placeholder = document.createElement('span');
      placeholder.className = 'slot-key';
      placeholder.style.position = 'static';
      placeholder.style.fontSize = '15px';
      placeholder.style.opacity = '0.55';
      placeholder.textContent = meta.glyph;

      const validSym = document.createElement('span');
      validSym.className = 'slot-status-badge valid-sym';
      validSym.textContent = '✓';

      const invalidSym = document.createElement('span');
      invalidSym.className = 'slot-status-badge invalid-sym';
      invalidSym.textContent = '✖';

      box.append(img, dur, placeholder, validSym, invalidSym);

      const lbl = document.createElement('div');
      lbl.className = 'equip-slot-meta';
      const tagEl = document.createElement('div');
      tagEl.className = 'equip-slot-tag';
      tagEl.textContent = `${meta.glyph} ${meta.label}`;
      const nameEl = document.createElement('div');
      nameEl.className = 'equip-slot-name';
      nameEl.textContent = 'Kosong';
      lbl.append(tagEl, nameEl);

      card.append(box, lbl);

      const node: EquipSlotDom = {
        key: meta.key,
        label: meta.label,
        glyph: meta.glyph,
        card,
        box,
        img,
        dur,
        placeholder,
        nameEl,
        validSym,
        invalidSym,
        itemId: null
      };

      const getDef = () => {
        const id = this.getState().equipment[meta.key];
        return id ? this.network.catalog?.items?.[id] || null : null;
      };
      card.addEventListener('mouseenter', () => {
        const d = getDef();
        if (d) this._showTooltip(d, null, meta.key);
      });
      card.addEventListener('click', () => {
        const d = getDef();
        if (d) this._showTooltip(d, null, meta.key);
      });
      card.addEventListener('dblclick', () => {
        if (!this.getState().equipment[meta.key]) return;
        this.unequipSlot(meta.key);
      });

      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (this.dragFromIndex === null) return;
        const slots = this.getState().inventory?.slots || [];
        const src = slots[this.dragFromIndex];
        const srcDef = src ? this.network.catalog?.items?.[src.itemId] : null;
        const valid = Boolean(srcDef && srcDef.equipSlot === meta.key);
        card.classList.toggle('drop-valid', valid);
        card.classList.toggle('drop-invalid', !valid);
        box.classList.toggle('drop-valid', valid);
        box.classList.toggle('drop-invalid', !valid);
      });
      card.addEventListener('dragleave', () => {
        card.classList.remove('drop-valid', 'drop-invalid');
        box.classList.remove('drop-valid', 'drop-invalid');
      });
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drop-valid', 'drop-invalid');
        box.classList.remove('drop-valid', 'drop-invalid');
        if (this.dragFromIndex === null) return;
        const srcIdx = this.dragFromIndex;
        this.dragFromIndex = null;
        const slots = this.getState().inventory?.slots || [];
        const src = slots[srcIdx];
        const srcDef = src ? this.network.catalog?.items?.[src.itemId] : null;
        if (srcDef && srcDef.equipSlot === meta.key) {
          this._triggerEquipFeedback(card, box, true);
          this.useSlot(srcIdx);
        } else {
          this._triggerEquipFeedback(card, box, false);
          this.audio.playSfx('hit');
          const msg = `✖ ${srcDef?.name || 'Item'} tidak cocok untuk slot ${meta.label}!`;
          this._showDirectStatFeedback(msg, 'invalid');
          this.toast(msg, 'error');
        }
      });

      eqWrap.appendChild(card);
      this.equipSlotNodes.push(node);
    }

    // Build reusable Category & Rarity filter buttons ONCE
    const catRow = document.getElementById('inv-cat-tabs');
    if (catRow) {
      catRow.innerHTML = '';
      this.invCatButtons.clear();
      for (const [cid, clbl] of [['all', 'All'], ['gear', '⚔ Gear'], ['ore', '⛏ Ore'], ['herb', '🌿 Herb/Food'], ['build', '🏰 Build']]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rarity-pill';
        b.textContent = clbl;
        b.addEventListener('click', () => {
          this.invCatFilter = cid;
          this.audio.playSfx('ui_click');
          this.renderInventory();
        });
        catRow.appendChild(b);
        this.invCatButtons.set(cid, b);
      }
    }

    const filterRow = document.getElementById('inv-rarity-filters');
    if (filterRow) {
      filterRow.innerHTML = '';
      this.invRarityButtons.clear();
      for (const r of ['all', 'common', 'uncommon', 'rare', 'epic', 'legendary']) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rarity-pill';
        b.textContent = r === 'all' ? '★ALL' : r.slice(0, 3).toUpperCase();
        b.title = `Filter Rarity: ${r.toUpperCase()}`;
        b.addEventListener('click', () => {
          this.invRarityFilter = r;
          this.audio.playSfx('ui_click');
          this.renderInventory();
        });
        filterRow.appendChild(b);
        this.invRarityButtons.set(r, b);
      }
    }

    // Build 24 reusable Backpack Slot DOM & Sprite nodes ONCE (zero innerHTML churn!)
    grid.innerHTML = '';
    this.bagSlotNodes = [];
    for (let i = 0; i < 24; i++) {
      const cell = document.createElement('div');
      cell.className = 'slot-box';
      cell.dataset.bagSlot = String(i);

      let keyEl: HTMLSpanElement | null = null;
      if (i < 8) {
        keyEl = document.createElement('span');
        keyEl.className = 'slot-key';
        keyEl.textContent = String(i + 1);
        cell.appendChild(keyEl);
      }

      const img = document.createElement('img');
      img.alt = '';
      img.style.display = 'none';

      const qtyEl = document.createElement('span');
      qtyEl.className = 'slot-qty';
      qtyEl.style.display = 'none';

      const durEl = document.createElement('span');
      durEl.className = 'slot-dur';
      durEl.title = 'Durability 100%';
      durEl.innerHTML = '<i style="width:100%"></i>';
      durEl.style.display = 'none';

      const validSym = document.createElement('span');
      validSym.className = 'slot-status-badge valid-sym';
      validSym.textContent = '✓';

      const invalidSym = document.createElement('span');
      invalidSym.className = 'slot-status-badge invalid-sym';
      invalidSym.textContent = '✖';

      cell.append(img, qtyEl, durEl, validSym, invalidSym);

      const getSlotDef = () => {
        const s = this.getState().inventory?.slots?.[i];
        return s ? this.network.catalog?.items?.[s.itemId] || null : null;
      };

      cell.addEventListener('mouseenter', () => {
        const d = getSlotDef();
        if (d) this._showTooltip(d, i, null);
      });
      cell.addEventListener('click', () => {
        const d = getSlotDef();
        if (!d) return;
        const prev = this.selectedInvSlot;
        this.selectedInvSlot = i;
        if (prev !== null && this.bagSlotNodes[prev]) this.bagSlotNodes[prev].cell.classList.remove('selected');
        cell.classList.add('selected');
        this._showTooltip(d, i, null);
        this.audio.playSfx('ui_click');
      });
      cell.addEventListener('dblclick', () => {
        const d = getSlotDef();
        if (!d) return;
        this._burstSlotVfx(cell);
        if (d.equipSlot) this._flashPaperDoll();
        this.useSlot(i);
      });

      cell.addEventListener('dragstart', () => {
        const s = this.getState().inventory?.slots?.[i];
        if (!s) return;
        this.dragFromIndex = i;
        cell.classList.add('is-dragging');
        this._burstSlotVfx(cell);
      });
      cell.addEventListener('dragend', () => {
        cell.classList.remove('is-dragging');
        for (const b of this.bagSlotNodes) b.cell.classList.remove('drop-valid', 'drop-invalid');
        for (const eq of this.equipSlotNodes) {
          eq.card.classList.remove('drop-valid', 'drop-invalid');
          eq.box.classList.remove('drop-valid', 'drop-invalid');
        }
      });
      cell.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (this.dragFromIndex !== null && this.dragFromIndex !== i) {
          cell.classList.add('drop-valid');
        }
      });
      cell.addEventListener('dragleave', () => cell.classList.remove('drop-valid'));
      cell.addEventListener('drop', (e) => {
        e.preventDefault();
        cell.classList.remove('drop-valid');
        if (this.dragFromIndex !== null && this.dragFromIndex !== i) {
          this._burstSlotVfx(cell);
          this.network.send('inventory:move', { fromIndex: this.dragFromIndex, toIndex: i });
          this.audio.playSfx('ui_click');
        }
        this.dragFromIndex = null;
      });

      grid.appendChild(cell);
      this.bagSlotNodes.push({
        index: i,
        cell,
        keyEl,
        img,
        qtyEl,
        durEl,
        validSym,
        invalidSym,
        itemId: null,
        quantity: 0
      });
    }

    this.invDomReady = true;
  }

  private _triggerEquipFeedback(card: HTMLElement, box: HTMLElement, valid: boolean): void {
    if (this.perfPreset === 'low') {
      // Preset LOW: Crisp outline + valid/invalid symbol only — zero particles, glow, reflow, or shake!
      const cls = valid ? 'equip-instant-valid' : 'equip-instant-invalid';
      card.classList.add(cls);
      box.classList.add(valid ? 'drop-valid' : 'drop-invalid');
      this._trackInvTimer(() => {
        card.classList.remove(cls);
        box.classList.remove('drop-valid', 'drop-invalid');
      }, 360);
      return;
    }
    if (valid) {
      this._burstSlotVfx(box);
      this._flashPaperDoll();
    } else {
      card.classList.remove('shake-invalid');
      void card.offsetWidth;
      card.classList.add('shake-invalid');
      box.classList.add('drop-invalid', 'shake-invalid');
      this._trackInvTimer(() => {
        card.classList.remove('shake-invalid');
        box.classList.remove('drop-invalid', 'shake-invalid');
      }, 380);
    }
  }

  public unequipSlot(equipSlot: 'weapon' | 'armor' | 'tool'): Promise<{ ok?: boolean; message?: string; error?: string }> {
    return this.network.send('inventory:unequip', { equipSlot }).then((res) => {
      if (res.ok) {
        this._flashPaperDoll();
        this.audio.playSfx('ui_click');
        this.toast(res.message, 'info');
      } else {
        this.toast(res.error, 'error');
      }
      return res;
    });
  }

  // === INVENTORY & EQUIPMENT — 128-BIT GEAR STUDIO (REUSABLE DOM & SPRITE POOL) ===
  renderInventory(): void {
    this._ensureInventoryDom();
    const { inventory, equipment, selfPlayerId } = this.getState();
    const items = this.network.catalog?.items || {};
    const icons = this.getIcons();
    const slots = inventory?.slots || new Array(24).fill(null);
    const self = this.hud.latestSnapshot?.players.find((p) => p.id === selfPlayerId);
    const isLow = this.perfPreset === 'low';

    // 1. Live Hero Paper-Doll Canvas (cached redraw signature!) + Total Combat Stats + Direct Stat Deltas
    const heroCls = self?.characterClass || 'ranger';
    const heroSkin = self?.skinColor || 'emerald';
    const dollSig = `${heroCls}|${heroSkin}|${equipment.weapon || ''}|${equipment.armor || ''}|${equipment.tool || ''}|${this.perfPreset}`;
    if (dollSig !== this.lastPaperDollSig) {
      this.lastPaperDollSig = dollSig;
      this._renderHeroPaperDoll(heroCls, heroSkin, equipment);
    }
    const dollCap = document.getElementById('inv-doll-caption');
    if (dollCap) dollCap.textContent = `${heroCls.toUpperCase()} • LV.${self?.level || 1}`;

    const wep = equipment.weapon ? items[equipment.weapon] : null;
    const arm = equipment.armor ? items[equipment.armor] : null;
    const atk = wep?.damage || 10;
    const def = self?.defense ?? (arm?.defense || 0);
    const maxHp = self?.maxHp || (100 + (arm?.maxHpBonus || 0));
    const spd = self?.mounted ? (self.mountTier === 2 ? '12m' : '10m') : '5.0m';

    const nowMs = Date.now();
    if (this.prevCombatStats) {
      const dAtk = atk - this.prevCombatStats.atk;
      const dDef = def - this.prevCombatStats.def;
      const dHp = maxHp - this.prevCombatStats.maxHp;
      if (dAtk !== 0 || dDef !== 0 || dHp !== 0) {
        this.lastStatDelta = { atk: dAtk, def: dDef, maxHp: dHp, until: nowMs + 2400 };
        const parts: string[] = [];
        if (dAtk !== 0) parts.push(`ATK ${dAtk > 0 ? `+${dAtk}` : dAtk}`);
        if (dDef !== 0) parts.push(`DEF ${dDef > 0 ? `+${dDef}` : dDef}`);
        if (dHp !== 0) parts.push(`HP ${dHp > 0 ? `+${dHp}` : dHp}`);
        const net = dAtk + dDef + dHp;
        this._showDirectStatFeedback(`${net >= 0 ? '✓' : '▼'} Stat Diperbarui: ${parts.join(' • ')}`, net >= 0 ? 'up' : 'down');
      }
    }
    this.prevCombatStats = { atk, def, maxHp, spd };
    const activeDelta = this.lastStatDelta && nowMs < this.lastStatDelta.until ? this.lastStatDelta : null;
    const fmtDelta = (d: number) =>
      d > 0 ? `<em class="stat-delta-up">+${d}</em>` : d < 0 ? `<em class="stat-delta-down">${d}</em>` : '';
    const statBoxCls = (d: number) =>
      d > 0 ? ' class="stat-changed-up"' : d < 0 ? ' class="stat-changed-down"' : '';

    const statsEl = document.getElementById('inv-hero-stats');
    if (statsEl) {
      const da = activeDelta?.atk || 0;
      const dd = activeDelta?.def || 0;
      const dh = activeDelta?.maxHp || 0;
      const statsSig = `${atk}|${def}|${maxHp}|${spd}|${da}|${dd}|${dh}`;
      if (statsSig !== this.lastStatsHtmlSig) {
        this.lastStatsHtmlSig = statsSig;
        statsEl.innerHTML = `
          <div${statBoxCls(da)}><span>⚔ ATK</span><strong>${atk}${fmtDelta(da)}</strong></div>
          <div${statBoxCls(dd)}><span>🛡 DEF</span><strong>${def}${fmtDelta(dd)}</strong></div>
          <div${statBoxCls(dh)}><span>❤ HP</span><strong>${maxHp}${fmtDelta(dh)}</strong></div>
          <div><span>⚡ SPD</span><strong>${spd}</strong></div>
        `;
      }
    }

    // 2. Backpack Capacity Pill
    const usedSlots = slots.filter(Boolean).length;
    const capPill = document.getElementById('inv-cap-pill');
    if (capPill) {
      capPill.textContent = usedSlots >= slots.length ? `${usedSlots} / ${slots.length} • FULL!` : `${usedSlots} / ${slots.length} SLOTS`;
      capPill.classList.toggle('bag-full', usedSlots >= slots.length);
    }

    // 3. Patch reusable Equipment Slot DOM + Sprite nodes IN PLACE (zero redundant class/style mutations!)
    for (const eq of this.equipSlotNodes) {
      const itemId = equipment[eq.key] || null;
      const def = itemId ? items[itemId] : null;
      const isRare = Boolean(!isLow && def && ['rare', 'epic', 'legendary'].includes(def.rarity.toLowerCase()));
      const nextBoxClass = `slot-box${def?.rarity ? ` rarity-${def.rarity.toLowerCase()}` : ''}${isRare ? ' rare-glint' : ''}`;
      if (eq.lastBoxClass !== nextBoxClass) {
        eq.lastBoxClass = nextBoxClass;
        eq.box.className = nextBoxClass;
      }
      const nextBorder = def ? (RARITY_COLORS[def.rarity] || '#475569') : '';
      if (eq.lastBorder !== nextBorder) {
        eq.lastBorder = nextBorder;
        eq.box.style.borderColor = nextBorder;
      }

      if (itemId && icons[itemId]) {
        if (eq.itemId !== itemId || eq.img.getAttribute('src') !== icons[itemId]) {
          eq.img.src = icons[itemId];
          eq.img.alt = itemId;
        }
        eq.img.style.display = 'block';
        eq.dur.style.display = 'block';
        eq.placeholder.style.display = 'none';
      } else {
        eq.img.style.display = 'none';
        eq.dur.style.display = 'none';
        eq.placeholder.style.display = '';
      }
      eq.itemId = itemId;
      eq.nameEl.style.color = def ? RARITY_COLORS[def.rarity] : '#64748b';
      eq.nameEl.textContent = def ? def.name : 'Kosong';
    }

    // 4. Sync active states on reusable Category & Rarity Filter buttons
    for (const [cid, btn] of this.invCatButtons) btn.classList.toggle('active', cid === this.invCatFilter);
    for (const [r, btn] of this.invRarityButtons) btn.classList.toggle('active', r === this.invRarityFilter);

    const matchesCategory = (def: ItemDef | null): boolean => {
      if (this.invCatFilter === 'all' || !def) return true;
      if (this.invCatFilter === 'gear') return ['weapon', 'armor', 'tool', 'special'].includes(def.category);
      if (this.invCatFilter === 'ore') return def.category === 'resource' && !['fiber', 'moonpetal', 'glowcap', 'spiritroot', 'emberbloom'].includes(def.id);
      if (this.invCatFilter === 'herb') return ['food', 'potion'].includes(def.category) || ['fiber', 'moonpetal', 'glowcap', 'spiritroot', 'emberbloom'].includes(def.id);
      return ['building', 'tower'].includes(def.category);
    };

    // 5. Patch 24 reusable Backpack Slot DOM + Sprite nodes IN PLACE!
    for (let i = 0; i < this.bagSlotNodes.length; i++) {
      const node = this.bagSlotNodes[i];
      const slot = slots[i] || null;
      const def = slot ? items[slot.itemId] : null;
      const matchesRarity = this.invRarityFilter === 'all' || (def && def.rarity.toLowerCase() === this.invRarityFilter);
      const matchesCat = matchesCategory(def);
      const isRare = Boolean(!isLow && def && ['rare', 'epic', 'legendary'].includes(def.rarity.toLowerCase()));

      const isLocked = Boolean(slot && this.lockedItemIds.has(slot.itemId));
      const nextCellClass = `slot-box${def?.rarity ? ` rarity-${def.rarity.toLowerCase()}` : ''}${isRare ? ' rare-glint' : ''}${this.selectedInvSlot === i ? ' selected' : ''}${isLocked ? ' is-locked' : ''}${(!matchesRarity || !matchesCat) && slot ? ' dimmed' : ''}`;
      if (node.lastClass !== nextCellClass) {
        node.lastClass = nextCellClass;
        node.cell.className = nextCellClass;
      }
      const wantDrag = Boolean(slot);
      if (node.cell.draggable !== wantDrag) node.cell.draggable = wantDrag;

      if (slot && def) {
        const iconSrc = icons[slot.itemId] || '';
        if (iconSrc) {
          if (node.itemId !== slot.itemId || node.img.getAttribute('src') !== iconSrc) {
            node.img.src = iconSrc;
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
        node.durEl.style.display = def.equipSlot ? 'block' : 'none';
        const nextBorder = RARITY_COLORS[def.rarity] || '#3b4a66';
        if (node.lastBorder !== nextBorder) {
          node.lastBorder = nextBorder;
          node.cell.style.borderColor = nextBorder;
        }
        node.itemId = slot.itemId;
        node.quantity = slot.quantity;
      } else {
        if (node.itemId !== null) {
          node.img.style.display = 'none';
          node.qtyEl.style.display = 'none';
          node.durEl.style.display = 'none';
          node.cell.style.borderColor = '';
          node.lastBorder = '';
          node.itemId = null;
          node.quantity = 0;
        }
      }
    }

    // Refresh active detail panel if a selected slot still holds an item
    if (this.selectedInvSlot !== null && slots[this.selectedInvSlot]) {
      const selDef = items[slots[this.selectedInvSlot]!.itemId];
      if (selDef) this._showTooltip(selDef, this.selectedInvSlot, null);
    }
  }

  private _flashPaperDoll(): void {
    const frame = document.getElementById('inv-doll-frame');
    if (!frame) return;
    if (this.perfPreset === 'low') {
      // Instant crisp outline flash — no glow box-shadow, no animation, no forced reflow!
      frame.style.outline = '2px solid #4ade80';
      this._trackInvTimer(() => { frame.style.outline = ''; }, 280);
      return;
    }
    frame.classList.remove('equip-flash');
    void frame.offsetWidth;
    frame.classList.add('equip-flash');
  }

  private _renderHeroPaperDoll(cls: string, skin: string, equipment: EquipmentState): void {
    const cv = document.getElementById('inv-hero-doll') as HTMLCanvasElement | null;
    if (!cv) return;
    const c = cv.getContext('2d');
    if (!c) return;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, cv.width, cv.height);

    const costume = getHeroCostume(skin);
    if (costume) {
      if (this.perfPreset !== 'low') {
        const grad = c.createRadialGradient(cv.width / 2, cv.height * 0.54, 6, cv.width / 2, cv.height * 0.54, 54);
        grad.addColorStop(0, `${costume.accent}3a`);
        grad.addColorStop(1, 'rgba(13,19,32,0)');
        c.fillStyle = grad;
        c.fillRect(0, 0, cv.width, cv.height);
      }
      c.fillStyle = 'rgba(0,0,0,0.48)';
      c.fillRect(24, 112, 64, 6);

      const sheet = getHeroCostumeSheetImage(costume.id, () => this._renderHeroPaperDoll(cls, skin, equipment));
      if (sheet && sheet.complete && sheet.naturalWidth >= 96) {
        c.drawImage(sheet, 0, 0, 96, 96, 4, 14, 104, 104);
        return;
      }
    }

    const tunic = SKIN_HEX[skin] || '#48c774';
    const px = (x: number, y: number, w: number, h: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(x, y, w, h);
    };

    const armorId = equipment.armor || null;
    const wepId = equipment.weapon || null;
    const bodyCol =
      armorId === 'obsidian_armor' ? '#312e42' :
      armorId === 'iron_armor' ? '#94a3b8' :
      armorId === 'leather_armor' ? '#92400e' : tunic;
    const trimCol =
      armorId === 'obsidian_armor' ? '#f43f5e' :
      armorId === 'iron_armor' ? '#f8fafc' :
      armorId === 'leather_armor' ? '#facc15' : 'rgba(255,255,255,0.32)';

    // Ground platform shadow (skip cyan glow halo on Low preset!)
    if (this.perfPreset !== 'low') {
      px(24, 112, 64, 10, 'rgba(34,211,238,0.16)');
    }
    px(30, 114, 52, 6, 'rgba(0,0,0,0.55)');

    // Selective dark ink silhouette
    px(34, 48, 44, 38, '#0b1120');
    px(38, 18, 36, 32, '#0b1120');
    px(38, 84, 16, 28, '#0b1120');
    px(58, 84, 16, 28, '#0b1120');

    // Legs & Boots
    px(40, 86, 12, 24, armorId === 'obsidian_armor' ? '#241f36' : '#292524');
    px(60, 86, 12, 24, armorId === 'obsidian_armor' ? '#241f36' : '#292524');
    px(39, 102, 14, 8, armorId ? trimCol : '#57361d');
    px(59, 102, 14, 8, armorId ? trimCol : '#57361d');

    // Arms
    px(24, 52, 10, 26, '#0b1120'); px(26, 54, 8, 20, bodyCol); px(26, 72, 8, 6, '#f4c7a1');
    px(78, 52, 10, 26, '#0b1120'); px(78, 54, 8, 20, bodyCol); px(78, 72, 8, 6, '#f4c7a1');

    // Torso & Equipped Armor Plates
    px(36, 50, 40, 34, bodyCol);
    px(36, 50, 40, 5, trimCol);
    if (armorId) {
      px(24, 50, 14, 11, bodyCol); px(24, 50, 14, 3, trimCol); // left pauldron
      px(74, 50, 14, 11, bodyCol); px(74, 50, 14, 3, trimCol); // right pauldron
      px(50, 58, 12, 10, trimCol); px(53, 60, 6, 6, armorId === 'obsidian_armor' ? '#fde047' : '#38bdf8');
    }
    px(36, 74, 40, 5, '#452714');
    px(51, 74, 10, 5, '#facc15');

    // Head & Class Headgear
    px(40, 20, 32, 28, '#f4c7a1');
    px(40, 20, 32, 4, '#fde0c2');
    px(46, 30, 6, 6, '#0f172a'); px(60, 30, 6, 6, '#0f172a');
    px(47, 31, 2, 2, cls === 'mage' ? '#c084fc' : '#38bdf8');
    px(61, 31, 2, 2, cls === 'mage' ? '#c084fc' : '#38bdf8');
    px(46, 30, 1, 1, '#ffffff'); px(60, 30, 1, 1, '#ffffff');

    if (cls === 'engineer' && armorId !== 'obsidian_armor') {
      px(34, 12, 44, 13, '#0b1120'); px(36, 14, 40, 9, '#b45309'); px(40, 10, 32, 6, '#f59e0b');
      px(42, 18, 11, 7, '#0b1120'); px(44, 19, 7, 5, '#38bdf8'); px(45, 20, 3, 2, '#e0f2fe');
      px(59, 18, 11, 7, '#0b1120'); px(61, 19, 7, 5, '#38bdf8'); px(62, 20, 3, 2, '#e0f2fe');
      px(40, 44, 32, 9, '#92400e'); px(44, 46, 24, 5, '#d97706');
    } else if (cls === 'necromancer' && armorId !== 'obsidian_armor') {
      px(30, 8, 52, 22, '#0b1120'); px(32, 10, 48, 16, '#1e1b4b'); px(36, 12, 40, 8, '#3b0764');
      px(48, 6, 16, 6, '#a855f7'); px(53, 8, 6, 4, '#22d3ee');
      px(46, 30, 6, 6, '#a855f7'); px(60, 30, 6, 6, '#a855f7');
    } else if (cls === 'dragoon' && armorId !== 'obsidian_armor') {
      px(34, 10, 44, 15, '#0b1120'); px(36, 12, 40, 11, '#991b1b'); px(38, 13, 36, 4, '#dc2626');
      px(24, 3, 12, 14, '#f97316'); px(26, 4, 6, 8, '#fde047');
      px(76, 3, 12, 14, '#f97316'); px(80, 4, 6, 8, '#fde047');
      px(50, 7, 12, 8, '#facc15');
    } else if (cls === 'valkyrie' && armorId !== 'obsidian_armor') {
      px(35, 11, 42, 14, '#0b1120'); px(37, 13, 38, 10, '#e0f2fe'); px(39, 14, 34, 4, '#ffffff');
      px(20, 4, 16, 14, '#38bdf8'); px(24, 6, 10, 8, '#f0f9ff');
      px(76, 4, 16, 14, '#38bdf8'); px(78, 6, 10, 8, '#f0f9ff');
      px(51, 8, 10, 7, '#0284c7');
    } else if (cls === 'samurai' && armorId !== 'obsidian_armor') {
      px(18, 14, 76, 8, '#0b1120'); px(22, 15, 68, 6, '#b45309'); px(32, 10, 48, 6, '#f59e0b');
      px(48, 7, 16, 6, '#fef08a'); px(38, 46, 36, 6, '#dc2626');
    } else if (cls === 'paladin' && armorId !== 'obsidian_armor') {
      px(36, 12, 40, 14, '#0b1120'); px(38, 14, 36, 10, '#f1f5f9'); px(40, 15, 32, 3, '#ffffff');
      px(26, 7, 12, 12, '#fde047'); px(74, 7, 12, 12, '#fde047'); px(51, 6, 10, 9, '#38bdf8');
    } else if (cls === 'tamer' && armorId !== 'obsidian_armor') {
      px(34, 14, 44, 9, '#9d174d');
      px(34, 4, 10, 12, '#f472b6'); px(37, 7, 4, 6, '#fdf2f8');
      px(68, 4, 10, 12, '#f472b6'); px(71, 7, 4, 6, '#fdf2f8');
      px(36, 46, 40, 6, '#22d3ee');
    } else if (cls === 'alchemist' && armorId !== 'obsidian_armor') {
      px(36, 13, 40, 11, '#581c87'); px(40, 10, 32, 5, '#9333ea');
      px(43, 19, 10, 6, '#0b1120'); px(45, 20, 6, 4, '#4ade80');
      px(59, 19, 10, 6, '#0b1120'); px(61, 20, 6, 4, '#4ade80');
    } else if (cls === 'knight' || armorId === 'iron_armor' || armorId === 'obsidian_armor') {
      const helmCol = armorId === 'obsidian_armor' ? '#312e42' : '#64748b';
      px(36, 12, 40, 14, '#0b1120');
      px(38, 14, 36, 10, helmCol);
      px(40, 15, 32, 3, trimCol);
      px(51, 5, 10, 9, armorId === 'obsidian_armor' ? '#f43f5e' : '#ef4444');
    } else if (cls === 'mage') {
      px(30, 16, 52, 6, '#581c87'); px(40, 8, 32, 10, '#7e22ce'); px(48, 3, 16, 6, '#a855f7');
    } else if (cls === 'builder') {
      px(36, 13, 40, 11, '#d97706'); px(40, 10, 32, 5, '#fbbf24');
    } else {
      px(34, 14, 44, 9, '#166534'); px(42, 9, 28, 6, '#22c55e'); px(68, 6, 5, 10, '#ef4444');
    }

    // Live Equipped Weapon Visual in Right Hand!
    if (wepId === 'bow') {
      px(90, 26, 5, 50, '#92400e'); px(95, 32, 3, 38, '#e2e8f0'); px(86, 49, 14, 3, '#fde047');
    } else if (wepId) {
      const bladeCol =
        wepId === 'dragon_blade' ? '#f97316' :
        wepId === 'mythril_sword' ? '#38bdf8' :
        wepId === 'iron_sword' ? '#e2e8f0' :
        wepId === 'stone_sword' ? '#94a3b8' : '#b45309';
      const bladeHi =
        wepId === 'dragon_blade' ? '#fef08a' :
        wepId === 'mythril_sword' ? '#f0f9ff' : '#ffffff';
      px(88, 16, 11, 54, '#0b1120');
      px(90, 18, 7, 50, bladeCol);
      px(92, 19, 3, 46, bladeHi);
      px(82, 66, 22, 6, '#facc15');
      px(90, 72, 6, 11, '#78350f');
    }
  }

  private _burstSlotVfx(slotEl: HTMLElement): void {
    if (this.perfPreset === 'low') {
      // Preset LOW: Instant crisp outline only — zero particles, glow, or layout reflow!
      slotEl.classList.add('slot-instant-outline');
      this._trackInvTimer(() => slotEl.classList.remove('slot-instant-outline'), 200);
      return;
    }
    const maxBursts = this.perfPreset === 'medium' ? 2 : 4;
    if (this.activeSlotBursts >= maxBursts) return;
    this.activeSlotBursts++;

    slotEl.classList.remove('slot-pop');
    void slotEl.offsetWidth;
    slotEl.classList.add('slot-pop');

    this._ensureSparkPool();
    const rect = slotEl.getBoundingClientRect();
    const cx = Math.round(rect.left + rect.width / 2);
    const cy = Math.round(rect.top + rect.height / 2);
    const dirs: Array<[number, number]> = this.perfPreset === 'medium'
      ? [[-12, -12], [12, 12]]
      : [[-14, -14], [14, -14], [-14, 14], [14, 14]];

    const usedSparks: HTMLSpanElement[] = [];
    for (const [dx, dy] of dirs) {
      const sp = this.slotSparkPool.find((el) => !el.classList.contains('active'));
      if (!sp) break;
      sp.style.left = `${cx}px`;
      sp.style.top = `${cy}px`;
      sp.style.setProperty('--sx', `${dx}px`);
      sp.style.setProperty('--sy', `${dy}px`);
      sp.classList.add('active');
      usedSparks.push(sp);
    }
    this._trackInvTimer(() => {
      for (const sp of usedSparks) sp.classList.remove('active');
      slotEl.classList.remove('slot-pop');
      this.activeSlotBursts = Math.max(0, this.activeSlotBursts - 1);
    }, 310);
  }

  public async runInventoryPresetBenchmark(targetPreset: PerfPreset = this.perfPreset): Promise<PresetBenchmarkMetrics> {
    const outEl = document.getElementById('inv-perf-bench-out');
    const gateEl = document.getElementById('inv-perf-gate');
    if (this.invBenchRunning) {
      return {
        preset: targetPreset,
        device: navigator.userAgent,
        resolution: `${window.innerWidth}x${window.innerHeight}`,
        avgFrameMs: 0, p95FrameMs: 0, maxFrameMs: 0, avgFps: 0,
        avgInputMs: 0, maxInputMs: 0, heapBeforeMb: null, heapPeakMb: null, heapDeltaMb: null,
        opsRun: 0, passedLowGate: false
      };
    }
    this.invBenchRunning = true;
    const prevPreset = this.perfPreset;
    if (this.onPresetChange) this.onPresetChange(targetPreset);
    else this.setPerformancePreset(targetPreset);

    if (outEl) {
      outEl.classList.remove('hidden');
      outEl.textContent = `⏳ Menguji preset ${targetPreset.toUpperCase()} (open/close, drag-drop, equip/unequip)...`;
    }

    const perfMem = () => {
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      return mem ? mem.usedJSHeapSize / (1024 * 1024) : null;
    };
    const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));

    const frameTimes: number[] = [];
    const inputTimes: number[] = [];
    let measuring = true;
    let lastRaf = performance.now();
    let heapPeak = perfMem();
    const heapBefore = heapPeak;

    const rafLoop = (ts: number) => {
      if (!measuring) return;
      frameTimes.push(ts - lastRaf);
      lastRaf = ts;
      const curMem = perfMem();
      if (curMem !== null && (heapPeak === null || curMem > heapPeak)) heapPeak = curMem;
      requestAnimationFrame(rafLoop);
    };
    requestAnimationFrame(rafLoop);

    const panel = document.getElementById('panel-inventory');
    let opsRun = 0;
    try {
      // 1. Repeated Open/Close stress (12 cycles)
      for (let i = 0; i < 12; i++) {
        const t0 = performance.now();
        this.openModal('panel-inventory');
        await nextFrame();
        inputTimes.push(performance.now() - t0);
        opsRun++;
        const t1 = performance.now();
        this.closeAllModals();
        await nextFrame();
        inputTimes.push(performance.now() - t1);
        opsRun++;
      }

      // 2. Open & exercise Drag-and-Drop valid/invalid + Swap + Equip/Unequip
      this.openModal('panel-inventory');
      await nextFrame();

      const slots = this.getState().inventory?.slots || [];
      const firstFilled = slots.findIndex(Boolean);
      const firstEmpty = slots.findIndex((s) => !s);
      const targetSwap = firstEmpty !== -1 ? firstEmpty : (firstFilled === 0 ? 1 : 0);

      // Drag-and-drop swap & invalid/valid equipment hover checks (10 cycles)
      if (firstFilled !== -1 && this.bagSlotNodes[firstFilled] && this.bagSlotNodes[targetSwap]) {
        for (let i = 0; i < 6; i++) {
          const fromIdx = i % 2 === 0 ? firstFilled : targetSwap;
          const toIdx = i % 2 === 0 ? targetSwap : firstFilled;
          const t0 = performance.now();
          this.dragFromIndex = fromIdx;
          this._burstSlotVfx(this.bagSlotNodes[fromIdx].cell);
          this.bagSlotNodes[toIdx].cell.classList.add('drop-valid');
          await this.network.send('inventory:move', { fromIndex: fromIdx, toIndex: toIdx });
          this.bagSlotNodes[toIdx].cell.classList.remove('drop-valid');
          this.dragFromIndex = null;
          await nextFrame();
          inputTimes.push(performance.now() - t0);
          opsRun++;
        }
      }

      // Invalid equipment drop feedback check (2 cycles)
      if (this.equipSlotNodes[0]) {
        for (let i = 0; i < 2; i++) {
          const t0 = performance.now();
          this._triggerEquipFeedback(this.equipSlotNodes[0].card, this.equipSlotNodes[0].box, false);
          await nextFrame();
          inputTimes.push(performance.now() - t0);
          opsRun++;
        }
      }

      // Equip & Unequip cycle if any equippable gear exists
      const items = this.network.catalog?.items || {};
      const curSlots = this.getState().inventory?.slots || [];
      const gearIdx = curSlots.findIndex((s) => s && items[s.itemId]?.equipSlot);
      if (gearIdx !== -1) {
        const gearSlot = items[curSlots[gearIdx]!.itemId].equipSlot!;
        for (let i = 0; i < 4; i++) {
          const t0 = performance.now();
          await this.network.send('inventory:use', { slotIndex: gearIdx });
          await nextFrame();
          inputTimes.push(performance.now() - t0);
          opsRun++;

          const t1 = performance.now();
          await this.network.send('inventory:unequip', { equipSlot: gearSlot });
          await nextFrame();
          inputTimes.push(performance.now() - t1);
          opsRun++;
        }
      }
    } finally {
      measuring = false;
      this.invBenchRunning = false;
      if (panel?.classList.contains('hidden')) this.openModal('panel-inventory');
    }

    const sortedFrames = [...frameTimes].sort((a, b) => a - b);
    const avgFrameMs = frameTimes.length ? frameTimes.reduce((s, v) => s + v, 0) / frameTimes.length : 16.6;
    const p95FrameMs = sortedFrames[Math.min(sortedFrames.length - 1, Math.floor(sortedFrames.length * 0.95))] || avgFrameMs;
    const maxFrameMs = sortedFrames[sortedFrames.length - 1] || avgFrameMs;
    const avgFps = 1000 / Math.max(1, avgFrameMs);
    const avgInputMs = inputTimes.length ? inputTimes.reduce((s, v) => s + v, 0) / inputTimes.length : 0;
    const maxInputMs = inputTimes.length ? Math.max(...inputTimes) : 0;
    const heapDeltaMb = heapBefore !== null && heapPeak !== null ? Math.max(0, heapPeak - heapBefore) : null;
    const passedLowGate = targetPreset === 'low' && p95FrameMs <= 33.4 && avgInputMs <= 65 && (heapDeltaMb === null || heapDeltaMb <= 25);

    const result: PresetBenchmarkMetrics = {
      preset: targetPreset,
      device: `${navigator.hardwareConcurrency || '?'}C CPU`,
      resolution: `${window.innerWidth}x${window.innerHeight}`,
      avgFrameMs: Number(avgFrameMs.toFixed(2)),
      p95FrameMs: Number(p95FrameMs.toFixed(2)),
      maxFrameMs: Number(maxFrameMs.toFixed(2)),
      avgFps: Number(avgFps.toFixed(1)),
      avgInputMs: Number(avgInputMs.toFixed(2)),
      maxInputMs: Number(maxInputMs.toFixed(2)),
      heapBeforeMb: heapBefore !== null ? Number(heapBefore.toFixed(2)) : null,
      heapPeakMb: heapPeak !== null ? Number(heapPeak.toFixed(2)) : null,
      heapDeltaMb: heapDeltaMb !== null ? Number(heapDeltaMb.toFixed(2)) : null,
      opsRun,
      passedLowGate
    };

    if (outEl) {
      const memStr = result.heapPeakMb !== null ? `RAM: ${result.heapPeakMb}MB (+${result.heapDeltaMb}MB)` : 'RAM: N/A';
      outEl.innerHTML =
        `<strong>[${targetPreset.toUpperCase()}]</strong> ${result.resolution} • ` +
        `Frame avg <strong>${result.avgFrameMs}ms</strong> (p95 ${result.p95FrameMs}ms / max ${result.maxFrameMs}ms • ${result.avgFps} FPS) • ` +
        `Input <strong>${result.avgInputMs}ms</strong> • ${memStr} • ${result.opsRun} ops`;
    }
    if (gateEl && targetPreset === 'low') {
      gateEl.textContent = passedLowGate ? 'PRE-DEMO LOW GATE: PASS ✓' : 'PRE-DEMO LOW GATE: REVIEW ⚠';
      gateEl.classList.toggle('pass', passedLowGate);
      gateEl.classList.toggle('fail', !passedLowGate);
    }
    if (prevPreset !== targetPreset) {
      // Keep active preset synced cleanly
    }
    return result;
  }

  useSlot(slotIndex: number): void {
    this.network.send('inventory:use', { slotIndex }).then((res) => {
      if (!res.ok) {
        if (res.error) this.toast(res.error, 'info');
        return;
      }
      if (res.action === 'select_build' && res.buildingType) {
        this.closeAllModals();
        this.startBuildMode(res.buildingType);
        return;
      }
      this.audio.playSfx(res.action === 'consumed' ? 'heal' : 'ui_click');
      if (res.action === 'equipped' || res.action === 'consumed') {
        if (this.perfPreset !== 'low') {
          const selfId = this.getState().selfPlayerId;
          const p = selfId != null ? this.getWorld()?.players.get(selfId)?.root.position : null;
          if (p) this.getWorld()?.vfx.spawnShieldBubble(p.x, p.z);
        }
      }
      if (res.message) this.toast(res.message, 'success');
    });
  }

  private _showTooltip(def: ItemDef, bagIndex: number | null = null, equippedSlot: 'weapon' | 'armor' | 'tool' | null = null): void {
    const tip = document.getElementById('item-tooltip')!;
    const actionsEl = document.getElementById('inv-item-actions');
    const { equipment } = this.getState();
    const items = this.network.catalog?.items || {};
    const equippedId = def.equipSlot ? equipment[def.equipSlot] : null;
    const eq = equippedId && equippedId !== def.id ? items[equippedId] : null;

    const cmp = (label: string, val: number, cur: number) => {
      if (!eq) return `${label}: ${val}`;
      const diff = val - cur;
      if (diff === 0) return `${label}: ${val} (=)`;
      const cls = diff > 0 ? 'cmp-up' : 'cmp-down';
      return `${label}: ${cur}→${val} <span class="${cls}">${diff > 0 ? `▲+${diff}` : `▼${diff}`}</span>`;
    };

    const extras: string[] = [];
    if (def.damage || eq?.damage) extras.push(cmp('ATK', def.damage || 0, eq?.damage || 0));
    if (def.defense || eq?.defense) extras.push(cmp('DEF', def.defense || 0, eq?.defense || 0));
    if (def.maxHpBonus || eq?.maxHpBonus) extras.push(cmp('MaxHP', def.maxHpBonus || 0, eq?.maxHpBonus || 0));
    if (def.gatherPower || eq?.gatherPower) extras.push(cmp('Gather', def.gatherPower || 0, eq?.gatherPower || 0));
    if (def.hungerRestore) extras.push(`Hunger: +${def.hungerRestore}`);
    if (def.thirstRestore) extras.push(`Thirst: +${def.thirstRestore}`);
    if (def.staminaRestore) extras.push(`Stamina: +${def.staminaRestore}`);
    if (def.hpRestore) extras.push(`Heal: +${def.hpRestore}`);

    const cmpNote = eq ? `<div style="font-size:10px;color:#7dd3fc;margin-top:2px">Banding vs Equipped: ${eq.name}</div>` : '';
    tip.innerHTML = `
      <strong style="color:${RARITY_COLORS[def.rarity] || '#fff'}">${def.name}</strong>
      <span style="color:#94a3b8;font-size:10px">[${def.rarity.toUpperCase()} ${def.category.toUpperCase()}]</span>
      <div style="margin:4px 0;color:#cbd5e1">${def.description}</div>
      ${extras.length ? `<div style="color:#fde047">${extras.join(' • ')}</div>` : ''}
      ${cmpNote}
    `;

    if (actionsEl) {
      actionsEl.innerHTML = '';
      if (equippedSlot) {
        const unBtn = document.createElement('button');
        unBtn.type = 'button';
        unBtn.className = 'px-btn px-btn-danger px-btn-xs full-width';
        unBtn.textContent = `✖ UNEQUIP ${equippedSlot.toUpperCase()}`;
        unBtn.addEventListener('click', () => {
          this.unequipSlot(equippedSlot);
        });
        actionsEl.appendChild(unBtn);
      } else if (bagIndex !== null) {
        if (def.equipSlot || def.category === 'food' || def.category === 'potion' || def.buildingType || def.id === 'boss_summon_orb') {
          const actBtn = document.createElement('button');
          actBtn.type = 'button';
          actBtn.className = 'px-btn px-btn-primary px-btn-xs';
          actBtn.style.flex = '1';
          actBtn.textContent = def.equipSlot
            ? `⚔ EQUIP ${def.equipSlot.toUpperCase()}`
            : def.buildingType
              ? '🏰 PLACE BUILDING'
              : `✨ USE ${def.name.toUpperCase()}`;
          actBtn.addEventListener('click', () => {
            if (def.equipSlot) this._flashPaperDoll();
            this.useSlot(bagIndex);
          });
          actionsEl.appendChild(actBtn);
        }
        const locked = this.lockedItemIds.has(def.id);
        const lockBtn = document.createElement('button');
        lockBtn.type = 'button';
        lockBtn.className = `px-btn px-btn-xs${locked ? ' px-btn-accent' : ''}`;
        lockBtn.title = locked ? 'Buka kunci agar bisa dijual di Shop' : 'Kunci favorit agar tidak sengaja terjual di Shop';
        lockBtn.textContent = locked ? '🔒 LOCKED' : '🔓 LOCK';
        lockBtn.addEventListener('click', () => {
          this._toggleItemLock(def.id);
          this.audio.playSfx('ui_click');
          this.renderInventory();
        });
        actionsEl.appendChild(lockBtn);

        const slotObj = this.getState().inventory?.slots?.[bagIndex];
        if (slotObj && slotObj.quantity >= 2) {
          const splitBtn = document.createElement('button');
          splitBtn.type = 'button';
          splitBtn.className = 'px-btn px-btn-xs';
          splitBtn.title = 'Split stack in half into next free slot';
          splitBtn.textContent = '✂ SPLIT';
          splitBtn.addEventListener('click', () => {
            this.network.send('inventory:split', { slotIndex: bagIndex }).then((res) => {
              if (res.ok) { this.audio.playSfx('ui_click'); this.toast(res.message, 'info'); }
              else this.toast(res.error || 'Could not split stack.', 'error');
            });
          });
          actionsEl.appendChild(splitBtn);
        }

        const dropBtn = document.createElement('button');
        dropBtn.type = 'button';
        dropBtn.className = 'px-btn px-btn-danger px-btn-xs';
        dropBtn.title = 'Drop 1 item onto the ground';
        dropBtn.textContent = '🗑 DROP';
        dropBtn.addEventListener('click', () => {
          this.network.send('inventory:drop', { slotIndex: bagIndex, dropAll: false }).then((res) => {
            if (res.ok) { this.audio.playSfx('ui_click'); this.toast(res.message, 'info'); }
            else this.toast(res.error || 'Could not drop item.', 'error');
          });
        });
        actionsEl.appendChild(dropBtn);
      }
    }
  }

  private _loadLockedItems(): string[] {
    try {
      const raw = localStorage.getItem('pw_locked_items');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  }

  private _toggleItemLock(itemId: string): void {
    if (this.lockedItemIds.has(itemId)) this.lockedItemIds.delete(itemId);
    else this.lockedItemIds.add(itemId);
    try {
      localStorage.setItem('pw_locked_items', JSON.stringify([...this.lockedItemIds]));
    } catch {}
  }

  // === CRAFTING ===
  renderCrafting(): void {
    const catalog = this.network.catalog;
    if (!catalog) return;
    const icons = this.getIcons();
    const slots = this.getState().inventory?.slots || [];

    const countOwned = (id: string) => slots.reduce((sum, s) => sum + (s && s.itemId === id ? s.quantity : 0), 0);

    const tabs = document.getElementById('craft-category-tabs')!;
    tabs.innerHTML = '';
    const cats = [
      ['all', 'All'], ['weapon', 'Weapons'], ['tool', 'Tools'], ['armor', 'Armor'],
      ['food', 'Food'], ['potion', 'Potions'], ['building', 'Base'], ['tower', 'Towers'], ['special', 'Special']
    ];
    for (const [id, label] of cats) {
      const btn = document.createElement('button');
      btn.className = `px-tab${id === this.activeCraftCat ? ' active' : ''}`;
      btn.textContent = label;
      btn.addEventListener('click', () => { this.activeCraftCat = id; this.renderCrafting(); });
      tabs.appendChild(btn);
    }

    const list = document.getElementById('crafting-list')!;
    list.innerHTML = '';
    for (const r of catalog.recipes.filter((x) => this.activeCraftCat === 'all' || x.category === this.activeCraftCat)) {
      const out = catalog.items[r.outputItem];
      if (!out) continue;
      let canCraft = true;
      const ingHtml = Object.entries(r.ingredients)
        .map(([k, req]) => {
          const have = countOwned(k);
          if (have < req) canCraft = false;
          return `<span class="ing-tag ${have >= req ? 'ing-ok' : 'ing-miss'}">${have >= req ? '✓' : '✖'} ${catalog.items[k]?.name || k} ${have}/${req}</span>`;
        })
        .join('');

      const row = document.createElement('div');
      row.className = `recipe-row${canCraft ? ' craft-ready' : ' craft-locked'}`;
      let craftQty = 1;
      const maxCraftable = Math.max(
        1,
        Math.min(
          10,
          ...Object.entries(r.ingredients).map(([k, req]) => Math.floor(countOwned(k) / Math.max(1, req)))
        )
      );
      const rarityCol = RARITY_COLORS[out.rarity] || '#e2e8f0';
      row.innerHTML = `
        <div class="recipe-left">
          <div class="craft-icon-frame" style="border-color:${rarityCol}">${icons[out.id] ? `<img src="${icons[out.id]}" alt="${out.id}"/>` : ''}</div>
          <div>
            <div><strong style="color:${rarityCol}">${out.name}</strong> ${r.outputQty > 1 ? `<span class="craft-qty-pill">×${r.outputQty}</span>` : ''}</div>
            <div class="craft-ing-row">${ingHtml}</div>
          </div>
        </div>
        <div class="stepper-row">
          <div class="stepper-box" title="Quantity Stepper">
            <button type="button" class="stepper-btn" data-step="-1">−</button>
            <span class="stepper-val">1</span>
            <button type="button" class="stepper-btn" data-step="1">+</button>
          </div>
          <button type="button" class="px-btn px-btn-sm craft-go-btn ${canCraft ? 'px-btn-primary' : ''}" ${canCraft ? '' : 'disabled'}>⚒ CRAFT</button>
        </div>
      `;
      const valEl = row.querySelector('.stepper-val')!;
      row.querySelectorAll<HTMLButtonElement>('.stepper-btn').forEach((sb) => {
        sb.addEventListener('click', () => {
          const delta = Number(sb.dataset.step) || 0;
          craftQty = Math.max(1, Math.min(Math.max(1, maxCraftable), craftQty + delta));
          valEl.textContent = String(craftQty);
        });
      });
      row.querySelector('.craft-go-btn')!.addEventListener('click', async () => {
        let crafted = 0;
        let lastMsg = '';
        for (let i = 0; i < craftQty; i++) {
          const res = await this.network.send('crafting:craft', { recipeId: r.id });
          if (res.ok) {
            crafted++;
            lastMsg = res.message;
          } else {
            if (crafted === 0) this.toast(res.error || 'Crafting failed.', 'error');
            break;
          }
        }
        if (crafted > 0) {
          this.audio.playSfx('build');
          this.toast(crafted > 1 ? `Crafted ${crafted}× ${out.name}!` : lastMsg, 'success');
          this.renderCrafting();
        }
      });
      list.appendChild(row);
    }
  }

  private _rollGoldBadge(el: HTMLElement, nextGold: number): void {
    if (this.goldRollTimer !== null) {
      window.clearInterval(this.goldRollTimer);
      this.goldRollTimer = null;
    }
    const prev = this.lastShopGold;
    this.lastShopGold = nextGold;
    if (prev === null || prev === nextGold || this.perfPreset === 'low' || document.body.classList.contains('reduced-motion')) {
      el.textContent = `🪙 ${nextGold} Gold Ore`;
      return;
    }
    let step = 0;
    const totalSteps = 6;
    el.classList.add('gold-rolling');
    this.goldRollTimer = window.setInterval(() => {
      step++;
      const val = Math.round(prev + ((nextGold - prev) * step) / totalSteps);
      el.textContent = `🪙 ${val} Gold Ore`;
      if (step >= totalSteps) {
        if (this.goldRollTimer !== null) window.clearInterval(this.goldRollTimer);
        this.goldRollTimer = null;
        el.classList.remove('gold-rolling');
      }
    }, 45);
  }

  private _spawnShopFloatText(anchorEl: HTMLElement, text: string, kind: 'ok' | 'err'): void {
    if (this.perfPreset === 'low') return;
    const rect = anchorEl.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = `shop-float-txt ${kind}`;
    el.textContent = text;
    el.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
    el.style.top = `${Math.round(rect.top + 8)}px`;
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 560);
  }

  private _playShopSuccessFx(row: HTMLElement, label: string): void {
    if (this.perfPreset === 'low' || document.body.classList.contains('reduced-motion')) return;
    const flash = document.createElement('span');
    flash.className = 'shop-flash-2f';
    row.appendChild(flash);
    window.setTimeout(() => flash.remove(), 55);
    this._burstSlotVfx(row);
    this._spawnShopFloatText(row, label, 'ok');
  }

  private _playShopFailFx(row: HTMLElement, warnText: string): void {
    const priceEl = row.querySelector<HTMLElement>('.shop-price-txt');
    if (this.perfPreset !== 'low' && !document.body.classList.contains('reduced-motion')) {
      row.classList.remove('shop-shake-4px');
      void row.offsetWidth;
      row.classList.add('shop-shake-4px');
      window.setTimeout(() => row.classList.remove('shop-shake-4px'), 240);
      if (priceEl) {
        priceEl.classList.remove('shop-price-blink-err');
        void priceEl.offsetWidth;
        priceEl.classList.add('shop-price-blink-err');
        window.setTimeout(() => priceEl.classList.remove('shop-price-blink-err'), 420);
      }
      this._spawnShopFloatText(row, warnText, 'err');
    }
  }

  // === WILDERNESS MERCHANT SHOP (+ TOKO, ROLLING GOLD, JUICY 128-BIT FX & QUANTITY STEPPER) ===
  renderShop(): void {
    const catalog = this.network.catalog;
    const list = document.getElementById('shop-list');
    const goldBadge = document.getElementById('shop-gold-balance');
    if (!catalog || !list) return;

    const icons = this.getIcons();
    const slots = this.getState().inventory?.slots || [];
    const countOwned = (id: string) => slots.reduce((sum, s) => sum + (s && s.itemId === id ? s.quantity : 0), 0);
    const goldOwned = countOwned('gold_ore');
    if (goldBadge) this._rollGoldBadge(goldBadge, goldOwned);

    const buyOffers: Array<{ itemId: string; price: number }> = [
      { itemId: 'healing_potion', price: 2 },
      { itemId: 'stamina_tonic', price: 2 },
      { itemId: 'antidote_elixir', price: 2 },
      { itemId: 'herb_bread', price: 1 },
      { itemId: 'starlight_tea', price: 2 },
      { itemId: 'cooked_meat', price: 1 },
      { itemId: 'water_flask', price: 1 },
      { itemId: 'iron_ore', price: 2 },
      { itemId: 'crystal', price: 4 },
      { itemId: 'iron_sword', price: 6 },
      { itemId: 'iron_armor', price: 8 },
      { itemId: 'mythril_sword', price: 12 },
      { itemId: 'boss_summon_orb', price: 10 }
    ];
    const sellOffers: Array<{ itemId: string; per: number; gold: number }> = [
      { itemId: 'wood', per: 5, gold: 1 },
      { itemId: 'stone', per: 5, gold: 1 },
      { itemId: 'copper_ore', per: 3, gold: 1 },
      { itemId: 'silver_ore', per: 2, gold: 1 },
      { itemId: 'slime_gel', per: 2, gold: 1 },
      { itemId: 'iron_ore', per: 2, gold: 1 },
      { itemId: 'moonpetal', per: 2, gold: 1 },
      { itemId: 'glowcap', per: 2, gold: 1 },
      { itemId: 'crystal', per: 1, gold: 2 },
      { itemId: 'mythril_ore', per: 1, gold: 2 },
      { itemId: 'obsidian_shard', per: 1, gold: 2 },
      { itemId: 'amethyst', per: 1, gold: 3 },
      { itemId: 'ruby_gem', per: 1, gold: 4 }
    ];

    list.innerHTML = '';
    if (this.activeShopTab === 'buy') {
      for (const offer of buyOffers) {
        const def = catalog.items[offer.itemId];
        if (!def) continue;
        let qty = 1;
        const row = document.createElement('div');
        row.className = 'recipe-row shop-card-row';
        const renderRowState = () => {
          const total = offer.price * qty;
          const ok = goldOwned >= total;
          const btn = row.querySelector<HTMLButtonElement>('.shop-act-btn')!;
          const priceEl = row.querySelector('.shop-price-txt')!;
          priceEl.innerHTML = `<span class="ing-tag ${ok ? 'ing-ok' : 'ing-miss'}">🪙 ${total} Gold Ore</span> <span class="muted-text">(Owned: ${countOwned(offer.itemId)})</span>`;
          btn.className = `px-btn px-btn-sm shop-act-btn ${ok ? 'px-btn-primary' : 'shop-short-btn'}`;
          row.querySelector('.stepper-val')!.textContent = String(qty);
        };
        row.innerHTML = `
          <div class="recipe-left">
            ${icons[def.id] ? `<img src="${icons[def.id]}" alt="${def.id}"/>` : ''}
            <div>
              <div><strong style="color:${RARITY_COLORS[def.rarity] || '#fff'}">${def.name}</strong></div>
              <div class="shop-price-txt" style="margin-top:2px"></div>
            </div>
          </div>
          <div class="stepper-row">
            <div class="stepper-box">
              <button type="button" class="stepper-btn" data-step="-1">−</button>
              <span class="stepper-val">1</span>
              <button type="button" class="stepper-btn" data-step="1">+</button>
            </div>
            <button type="button" class="px-btn px-btn-sm shop-act-btn">BUY</button>
          </div>
        `;
        renderRowState();
        row.querySelectorAll<HTMLButtonElement>('.stepper-btn').forEach((sb) => {
          sb.addEventListener('click', () => {
            qty = Math.max(1, Math.min(20, qty + (Number(sb.dataset.step) || 0)));
            renderRowState();
          });
        });
        const actBtn = row.querySelector<HTMLButtonElement>('.shop-act-btn')!;
        actBtn.addEventListener('click', () => {
          const total = offer.price * qty;
          actBtn.classList.add('btn-pressed-4px');
          window.setTimeout(() => actBtn.classList.remove('btn-pressed-4px'), 100);
          if (goldOwned < total) {
            this.audio.playSfx('hurt');
            this._playShopFailFx(row, 'GOLD KURANG!');
            this.toast(`Butuh ${total} Gold Ore (punya ${goldOwned}).`, 'error');
            return;
          }
          this.network.send('shop:trade', { mode: 'buy', itemId: offer.itemId, qty }).then((res) => {
            if (res.ok) {
              this.audio.playSfx('loot');
              this._playShopSuccessFx(row, `-${total} 🪙`);
              this.toast(res.message, 'success');
              window.setTimeout(() => this.renderShop(), 130);
            } else {
              this.audio.playSfx('hurt');
              this._playShopFailFx(row, 'GAGAL!');
              this.toast(res.error || 'Trade failed.', 'error');
            }
          });
        });
        list.appendChild(row);
      }
    } else {
      for (const offer of sellOffers) {
        const def = catalog.items[offer.itemId];
        if (!def) continue;
        let qty = 1;
        const owned = countOwned(offer.itemId);
        const isLocked = this.lockedItemIds.has(offer.itemId);
        const row = document.createElement('div');
        row.className = 'recipe-row shop-card-row';
        const renderRowState = () => {
          const need = offer.per * qty;
          const gain = offer.gold * qty;
          const ok = !isLocked && owned >= need;
          const btn = row.querySelector<HTMLButtonElement>('.shop-act-btn')!;
          row.querySelector('.shop-price-txt')!.innerHTML = isLocked
            ? `<span class="ing-tag ing-miss">🔒 TERKUNCI DI INVENTORY</span>`
            : `<span class="ing-tag ${ok ? 'ing-ok' : 'ing-miss'}">Sell ${need}× (${owned} owned)</span> → <strong style="color:#fde047">+${gain} 🪙 Gold</strong>`;
          btn.textContent = isLocked ? '🔒' : 'SELL';
          btn.className = `px-btn px-btn-sm shop-act-btn ${ok ? 'px-btn-accent' : 'shop-short-btn'}`;
          row.querySelector('.stepper-val')!.textContent = String(qty);
        };
        row.innerHTML = `
          <div class="recipe-left">
            ${icons[def.id] ? `<img src="${icons[def.id]}" alt="${def.id}"/>` : ''}
            <div>
              <div><strong>${def.name}</strong></div>
              <div class="shop-price-txt" style="margin-top:2px"></div>
            </div>
          </div>
          <div class="stepper-row">
            <div class="stepper-box">
              <button type="button" class="stepper-btn" data-step="-1">−</button>
              <span class="stepper-val">1</span>
              <button type="button" class="stepper-btn" data-step="1">+</button>
            </div>
            <button type="button" class="px-btn px-btn-sm shop-act-btn">SELL</button>
          </div>
        `;
        renderRowState();
        row.querySelectorAll<HTMLButtonElement>('.stepper-btn').forEach((sb) => {
          sb.addEventListener('click', () => {
            qty = Math.max(1, Math.min(20, qty + (Number(sb.dataset.step) || 0)));
            renderRowState();
          });
        });
        const actBtn = row.querySelector<HTMLButtonElement>('.shop-act-btn')!;
        actBtn.addEventListener('click', () => {
          const need = offer.per * qty;
          const gain = offer.gold * qty;
          actBtn.classList.add('btn-pressed-4px');
          window.setTimeout(() => actBtn.classList.remove('btn-pressed-4px'), 100);
          if (isLocked) {
            this.audio.playSfx('hurt');
            this._playShopFailFx(row, 'TERKUNCI 🔒');
            this.toast(`${def.name} dikunci favorit — buka kunci di Inventory [I] dulu.`, 'warning');
            return;
          }
          if (owned < need) {
            this.audio.playSfx('hurt');
            this._playShopFailFx(row, 'BAHAN KURANG!');
            this.toast(`Butuh ${need}× ${def.name} (punya ${owned}).`, 'error');
            return;
          }
          this.network.send('shop:trade', { mode: 'sell', itemId: offer.itemId, qty }).then((res) => {
            if (res.ok) {
              this.audio.playSfx('loot');
              this._playShopSuccessFx(row, `+${gain} 🪙`);
              this.toast(res.message, 'success');
              window.setTimeout(() => this.renderShop(), 130);
            } else {
              this.audio.playSfx('hurt');
              this._playShopFailFx(row, 'GAGAL!');
              this.toast(res.error || 'Trade failed.', 'error');
            }
          });
        });
        list.appendChild(row);
      }
    }
  }

  // === BUILDING & 6 TOWERS PALETTE + INSPECTOR ===
  renderBuildingPalette(): void {
    const catalog = this.network.catalog;
    if (!catalog) return;
    const icons = this.getIcons();
    const tGrid = document.getElementById('build-towers-grid')!;
    const sGrid = document.getElementById('build-structures-grid')!;
    tGrid.innerHTML = '';
    sGrid.innerHTML = '';

    for (const def of Object.values(catalog.buildings)) {
      const costStr = Object.entries(def.cost).map(([k, v]) => `${catalog.items[k]?.name || k}: ${v}`).join(', ');
      const elClass = def.isTower ? ` tower-card-${def.id.replace('_tower', '')}` : '';
      const card = document.createElement('div');
      card.className = `build-card${elClass}`;
      card.innerHTML = `
        <div class="build-card-head">${icons[def.id] ? `<img src="${icons[def.id]}" alt="${def.id}"/>` : ''}<span>${def.name}</span>${def.isTower ? `<span class="tower-mini-lv">LV.1–${def.maxLevel || 10}</span>` : ''}</div>
        <div class="muted-text" style="margin:2px 0 4px">${def.description}</div>
        ${def.isTower ? `<div style="color:#7dd3fc">⚔ DMG ${def.damage} • 🎯 RNG ${def.range}</div>` : `<div style="color:#86efac">🛡 HP ${def.maxHp}</div>`}
        <div style="color:#fde047;margin-top:3px;font-size:10.5px">${costStr}</div>
      `;
      card.addEventListener('click', () => {
        this.closeAllModals();
        this.startBuildMode(def.id);
      });
      if (def.isTower) tGrid.appendChild(card);
      else sGrid.appendChild(card);
    }
    this.setBuildTab(this.activeBuildTab);
  }

  public setBuildTab(tab: 'palette' | 'command'): void {
    this.activeBuildTab = tab;
    document.querySelectorAll<HTMLElement>('[data-build-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.buildTab === tab);
    });
    document.getElementById('build-palette-view')?.classList.toggle('hidden', tab !== 'palette');
    document.getElementById('build-command-view')?.classList.toggle('hidden', tab !== 'command');
    if (tab === 'command') this.renderBaseCommand();
  }

  public renderBaseCommand(): void {
    const world = this.getWorld();
    const listEl = document.getElementById('base-damaged-list');
    const kpisEl = document.getElementById('base-cmd-kpis');
    if (!world || !listEl || !kpisEl) return;

    const all = Array.from(world.buildings.values()).map((vb) => vb.data);
    let totalHp = 0;
    let totalMaxHp = 0;
    let towers = 0;
    let walls = 0;
    let utility = 0;
    let totalKills = 0;

    for (const b of all) {
      totalHp += Math.max(0, b.hp || 0);
      totalMaxHp += Math.max(1, b.maxHp || 1);
      if (b.isTower) {
        towers++;
        totalKills += b.kills || 0;
      } else if (b.type.includes('wall') || b.type === 'gate') {
        walls++;
      } else {
        utility++;
      }
    }

    const integrityPct = totalMaxHp > 0 ? Math.round((totalHp / totalMaxHp) * 100) : 100;
    const pctEl = document.getElementById('base-integrity-pct');
    const fillEl = document.getElementById('base-integrity-fill');
    const txtEl = document.getElementById('base-integrity-txt');
    if (pctEl) pctEl.textContent = `${integrityPct}%`;
    if (fillEl) {
      fillEl.style.width = `${integrityPct}%`;
      fillEl.className = `bar-fill ${integrityPct < 45 ? 'hp' : integrityPct < 80 ? 'hunger' : 'stamina'}`;
    }
    if (txtEl) txtEl.textContent = all.length ? `${Math.round(totalHp)} / ${Math.round(totalMaxHp)} HP` : 'Belum ada struktur';

    kpisEl.innerHTML = `
      <div class="base-kpi-card"><span>TOWERS</span><strong style="color:#38bdf8">${towers}</strong></div>
      <div class="base-kpi-card"><span>WALLS / GATES</span><strong style="color:#86efac">${walls}</strong></div>
      <div class="base-kpi-card"><span>UTILITY / CHEST</span><strong style="color:#fde047">${utility}</strong></div>
      <div class="base-kpi-card"><span>TOWER KILLS</span><strong style="color:#fb7185">${totalKills}</strong></div>
    `;

    const sorted = [...all].sort((a, b) => (a.hp / Math.max(1, a.maxHp)) - (b.hp / Math.max(1, b.maxHp)));
    listEl.innerHTML = '';
    if (!sorted.length) {
      listEl.innerHTML = '<p class="muted-text" style="text-align:center">Belum ada benteng atau tower. Buka tab <strong>Build &amp; Towers</strong> untuk mulai membangun!</p>';
      return;
    }

    for (const b of sorted.slice(0, 24)) {
      const dmgd = b.hp < b.maxHp;
      const pct = Math.round((b.hp / Math.max(1, b.maxHp)) * 100);
      const row = document.createElement('div');
      row.className = `base-struct-row${dmgd ? ' damaged' : ''}`;
      row.innerHTML = `
        <div>
          <strong>${b.isTower ? '🗼' : '🧱'} ${escapeHtml(b.name)} (Lv.${b.level || 1})</strong>
          <div class="muted-text" style="font-size:10px">HP ${Math.round(b.hp)}/${b.maxHp} (${pct}%)${b.isTower ? ` • Kills ${b.kills || 0}` : ''}</div>
        </div>
        <div class="inline-btns">
          ${dmgd ? `<button type="button" class="px-btn px-btn-accent px-btn-xs" data-cmd-rep="${b.uid}">🔧 REPAIR</button>` : ''}
          <button type="button" class="px-btn px-btn-xs" data-cmd-ins="${b.uid}">INSPECT</button>
        </div>
      `;
      row.querySelector(`[data-cmd-rep="${b.uid}"]`)?.addEventListener('click', async () => {
        const res = await this.network.send('building:repair', { uid: b.uid });
        if (res.ok) { this.audio.playSfx('build'); this.toast(res.message, 'success'); this.renderBaseCommand(); }
        else this.toast(res.error || 'Move closer or need materials.', 'error');
      });
      row.querySelector(`[data-cmd-ins="${b.uid}"]`)?.addEventListener('click', () => {
        this.openInspect(b);
      });
      listEl.appendChild(row);
    }
  }

  public async repairDamagedNearby(): Promise<void> {
    const world = this.getWorld();
    if (!world) return;
    const damaged = Array.from(world.buildings.values())
      .map((vb) => vb.data)
      .filter((b) => b.hp < b.maxHp);
    if (!damaged.length) {
      this.toast('Seluruh struktur markas dalam kondisi 100% utuh!', 'info');
      return;
    }
    let repaired = 0;
    let lastErr = '';
    for (const b of damaged.slice(0, 12)) {
      const res = await this.network.send('building:repair', { uid: b.uid });
      if (res.ok) repaired++;
      else if (res.error) lastErr = res.error;
    }
    if (repaired > 0) {
      this.audio.playSfx('build');
      this.toast(`Berhasil memperbaiki ${repaired} struktur markas!`, 'success');
      this.renderBaseCommand();
    } else {
      this.toast(lastErr || 'Dekati struktur yang rusak atau siapkan 2 Wood/Stone.', 'warning');
    }
  }

  startBuildMode(buildingType: string): void {
    const world = this.getWorld();
    const def = this.network.catalog?.buildings?.[buildingType];
    if (!world || !def) return;
    world.buildPreview.enter(buildingType, def);
    this.hud.setBuildHint(def.name);
    this.audio.playSfx('ui_click');
  }

  openInspect(b: BuildingState): void {
    this.inspectingUid = b.uid;
    this.openModal('panel-inspect');
    this.renderInspect(b);
  }

  renderInspect(b: BuildingState): void {
    const def = this.network.catalog?.buildings?.[b.type];
    const items = this.network.catalog?.items || {};
    const maxLv = def?.maxLevel || 5;
    const lv = Math.max(1, b.level || 1);
    const tierIdx = lv >= 9 ? 4 : lv >= 7 ? 3 : lv >= 5 ? 2 : lv >= 3 ? 1 : 0;
    const tierLabels = ['TIER I • FRONTIER', 'TIER II • BASTION', 'TIER III • CITADEL', 'TIER IV • MASTERWORK', 'TIER V • MYTHIC APEX'];
    const evoName = b.isTower && def?.evolutionNames?.[tierIdx] ? def.evolutionNames[tierIdx] : b.name;
    document.getElementById('inspect-title')!.textContent = `${lv >= 10 ? '👑 ' : ''}${evoName} (Lv.${lv}/${maxLv})`;

    const slots = this.getState().inventory?.slots || [];
    const countOwned = (id: string) => slots.reduce((sum, s) => sum + (s && s.itemId === id ? s.quantity : 0), 0);

    // Authoritative upgrade cost from server (fallback mirrors BuildingSystem.computeUpgradeCost)
    let costMap: Record<string, number> | null = b.nextUpgradeCost ?? null;
    if (!costMap && lv < maxLv && def) {
      costMap = {};
      const mult = 1 + (lv - 1) * 0.45;
      for (const [k, v] of Object.entries(def.upgradeCost || def.cost || {})) {
        costMap[k] = Math.ceil(v * mult);
      }
      if (def.isTower) {
        if (lv >= 4) {
          const mid = (lv - 3) * 2;
          costMap.gold_ore = Math.max(costMap.gold_ore || 0, mid);
          costMap.crystal = Math.max(costMap.crystal || 0, mid);
        }
        if (lv >= 7) {
          const hi = (lv - 6) * 2;
          costMap.mythril_ore = (costMap.mythril_ore || 0) + hi;
          costMap.obsidian_shard = (costMap.obsidian_shard || 0) + hi;
        }
        if (lv === 9) costMap.rare_material = (costMap.rare_material || 0) + 1;
      }
    }

    let canAfford = lv < maxLv;
    const costPills = costMap
      ? Object.entries(costMap)
          .map(([k, req]) => {
            const have = countOwned(k);
            if (have < req) canAfford = false;
            return `<span class="ing-tag ${have >= req ? 'ing-ok' : 'ing-miss'}">${items[k]?.name || k} ${have}/${req}</span>`;
          })
          .join(' ')
      : '<span class="ing-tag ing-ok">👑 MAX LEVEL REACHED</span>';

    const calcTowerStats = (level: number) => {
      if (!def) return { dmg: 0, rng: 0, spd: 1, splash: 0, slow: 0, burn: 0, chain: 1 };
      let dmg = Math.round((def.damage || 10) * (1 + (level - 1) * 0.30));
      const rng = Math.round((def.range || 200) * (1 + (level - 1) * 0.06));
      let rateMs = Math.max(240, Math.round((def.fireRateMs || 1000) * Math.pow(0.93, level - 1)));
      let splash = def.splashRadius ? Math.round(def.splashRadius * (1 + (level - 1) * 0.06)) : 0;
      let slow = Math.round((def.slowFactor || 0) * 100);
      let burn = def.burnDps ? Math.round(def.burnDps * (1 + (level - 1) * 0.25)) : 0;
      let chain = def.chainCount ? def.chainCount + Math.floor((level - 1) / 3) : 1;
      if (level >= 5) {
        if (b.type === 'archer_tower') rateMs = Math.max(220, Math.round(rateMs * 0.88));
        else if (b.type === 'cannon_tower' || b.type === 'fire_tower') splash = Math.round(splash * 1.15);
        else if (b.type === 'ice_tower') slow = Math.max(slow, 55);
        else if (b.type === 'tesla_tower') chain += 1;
      }
      if (level >= 10) {
        if (b.type === 'cannon_tower') { dmg = Math.round(dmg * 1.2); splash = Math.round(splash * 1.35); }
        else if (b.type === 'ice_tower') { slow = 65; splash = 56; }
        else if (b.type === 'fire_tower') { burn = Math.round(burn * 2.0); splash = Math.round(splash * 1.25); }
        else if (b.type === 'tesla_tower') chain = Math.max(chain, 6);
      }
      return { dmg, rng, spd: Number((rateMs / 1000).toFixed(2)), splash, slow, burn, chain };
    };

    let towerHtml = '';
    if (b.isTower && def) {
      const cur = calcTowerStats(lv);
      const nxt = lv < maxLv ? calcTowerStats(lv + 1) : null;
      const hpGain = Math.round(def.maxHp * (lv + 1 >= 8 ? 0.42 : 0.32));
      const pips = Array.from({ length: maxLv }, (_, idx) => {
        const step = idx + 1;
        const filled = step <= lv ? ' filled' : '';
        const mile = step === 5 || step === 10 ? ' milestone' : '';
        return `<span class="tower-pip${filled}${mile}" title="Lv.${step}${step === 5 ? ' Evolution' : step === 10 ? ' Apex Paragon' : ''}"></span>`;
      }).join('');

      const diffRow = (lbl: string, val: string, nextVal?: string) =>
        `<div class="tower-stat-cell"><span>${lbl}</span><strong>${val}${nextVal && nextVal !== val ? ` <em class="cmp-up">→ ${nextVal}</em>` : ''}</strong></div>`;

      const extraRows: string[] = [];
      if (cur.splash || nxt?.splash) extraRows.push(diffRow('SPLASH', `${cur.splash}px`, nxt ? `${nxt.splash}px` : undefined));
      if (cur.slow || nxt?.slow) extraRows.push(diffRow('SLOW', `${cur.slow}%`, nxt ? `${nxt.slow}%` : undefined));
      if (cur.burn || nxt?.burn) extraRows.push(diffRow('BURN', `${cur.burn}/s`, nxt ? `${nxt.burn}/s` : undefined));
      if (def.chainCount) extraRows.push(diffRow('CHAINS', `${cur.chain}x`, nxt ? `${nxt.chain}x` : undefined));

      const milestoneText =
        lv >= 10
          ? `👑 <strong>APEX PARAGON AKTIF:</strong> ${def.apexSkill || 'Max Power!'}`
          : lv < 5
          ? `⚡ <strong>Evolusi Lv.5 (${def.evolutionNames?.[2] || 'Citadel'}):</strong> Upgrade siluet senjata 3D & bonus kekuatan besar!`
          : `👑 <strong>Evolusi Puncak Lv.10 (${def.evolutionNames?.[4] || 'Apex'}):</strong> ${def.apexSkill || 'Mythic Halo & Apex Skill!'}`;

      towerHtml = `
        <div class="tower-evo-head">
          <span class="tower-tier-badge tier-${tierIdx + 1}">${tierLabels[tierIdx]}</span>
          <span class="muted-text">Kills: <strong style="color:#fde047">${b.kills || 0}</strong></span>
        </div>
        <div class="tower-pips">${pips}</div>
        <div class="tower-stat-diff">
          ${diffRow('HP', `${b.maxHp}`, nxt ? `${b.maxHp + hpGain}` : undefined)}
          ${diffRow('DMG', `${cur.dmg}`, nxt ? `${nxt.dmg}` : undefined)}
          ${diffRow('RNG', `${cur.rng}`, nxt ? `${nxt.rng}` : undefined)}
          ${diffRow('RELOAD', `${cur.spd}s`, nxt ? `${nxt.spd}s` : undefined)}
          ${extraRows.join('')}
        </div>
        <div class="tower-milestone-box${lv >= 10 ? ' apex' : ''}">${milestoneText}</div>
        <label style="display:block;margin:8px 0">Target Selection
          <select id="inspect-target-mode">
            <option value="nearest" ${b.targetMode === 'nearest' ? 'selected' : ''}>Nearest Monster</option>
            <option value="lowest_hp" ${b.targetMode === 'lowest_hp' ? 'selected' : ''}>Lowest HP</option>
            <option value="strongest" ${b.targetMode === 'strongest' ? 'selected' : ''}>Strongest / Boss</option>
          </select>
        </label>
      `;
    }

    const body = document.getElementById('inspect-body')!;
    body.innerHTML = `
      <p style="margin:0 0 8px"><strong>HP:</strong> ${b.hp}/${b.maxHp} • <strong>Owner:</strong> ${escapeHtml(b.ownerName || 'Survivor')}</p>
      ${towerHtml}
      <div style="margin:8px 0">
        <div class="muted-text" style="margin-bottom:4px">Upgrade Cost (Lv.${lv} → ${lv >= maxLv ? 'MAX' : `Lv.${lv + 1}`}):</div>
        <div style="display:flex;flex-wrap:wrap;gap:4px">${costPills}</div>
      </div>
      <div class="inline-btns" style="margin:10px 0 12px">
        <button id="btn-bld-upgrade" class="px-btn ${canAfford ? 'px-btn-primary' : ''} px-btn-sm" ${lv >= maxLv ? 'disabled' : ''}>${lv >= maxLv ? '👑 MAX LV' : lv === 4 ? '⚡ EVOLVE LV.5' : lv === 9 ? '👑 ASCEND LV.10' : `⬆ UPGRADE LV.${lv + 1}`}</button>
        <button id="btn-bld-repair" class="px-btn px-btn-accent px-btn-sm" ${b.hp >= b.maxHp ? 'disabled' : ''}>🔧 REPAIR</button>
        <button id="btn-bld-demolish" class="px-btn px-btn-danger px-btn-sm">✖ DEMOLISH</button>
      </div>
      <div id="inspect-storage"></div>
    `;

    body.querySelector('#btn-bld-upgrade')?.addEventListener('click', () => {
      this.network.send('building:upgrade', { uid: b.uid }).then((res) => {
        if (res.ok) { this.audio.playSfx('levelup'); this.toast(res.message, 'success'); }
        else this.toast(res.error, 'error');
      });
    });
    body.querySelector('#btn-bld-repair')?.addEventListener('click', () => {
      this.network.send('building:repair', { uid: b.uid }).then((res) => {
        if (res.ok) { this.audio.playSfx('build'); this.toast(res.message, 'success'); }
        else this.toast(res.error, 'error');
      });
    });
    body.querySelector('#btn-bld-demolish')?.addEventListener('click', () => {
      this.network.send('building:demolish', { uid: b.uid }).then((res) => {
        if (res.ok) { this.toast(res.message, 'info'); this.closeAllModals(); }
        else this.toast(res.error, 'error');
      });
    });
    body.querySelector('#inspect-target-mode')?.addEventListener('change', (e) => {
      const mode = (e.target as HTMLSelectElement).value;
      this.network.send('tower:setMode', { uid: b.uid, mode });
      this.toast(`Tower targeting: ${mode}`, 'info');
    });

    if (b.type === 'storage_chest') {
      const icons = this.getIcons();
      const wrap = body.querySelector('#inspect-storage')!;
      wrap.innerHTML = `
        <div class="divider"></div>
        <h3>STORAGE CHEST (Click item to Withdraw / Deposit)</h3>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <div><div class="muted-text">Chest</div><div id="chest-slots" class="inv-grid" style="grid-template-columns:repeat(4,48px)"></div></div>
          <div><div class="muted-text">Backpack</div><div id="chest-bag" class="inv-grid" style="grid-template-columns:repeat(4,48px)"></div></div>
        </div>
      `;
      const cGrid = wrap.querySelector('#chest-slots')!;
      (b.storage || []).forEach((s, idx) => {
        const box = document.createElement('div');
        box.className = 'slot-box';
        if (s) {
          box.innerHTML = `${icons[s.itemId] ? `<img src="${icons[s.itemId]}"/>` : ''}<span class="slot-qty">${s.quantity}</span>`;
          box.addEventListener('click', () => {
            this.network.send('storage:transfer', { buildingUid: b.uid, direction: 'withdraw', slotIndex: idx, quantity: s.quantity })
              .then((res) => { if (!res.ok) this.toast(res.error || 'Transfer failed.', 'error'); });
          });
        }
        cGrid.appendChild(box);
      });
      const bGrid = wrap.querySelector('#chest-bag')!;
      (this.getState().inventory?.slots || []).forEach((s, idx) => {
        const box = document.createElement('div');
        box.className = 'slot-box';
        if (s) {
          box.innerHTML = `${icons[s.itemId] ? `<img src="${icons[s.itemId]}"/>` : ''}<span class="slot-qty">${s.quantity}</span>`;
          box.addEventListener('click', () => {
            this.network.send('storage:transfer', { buildingUid: b.uid, direction: 'deposit', slotIndex: idx, quantity: s.quantity })
              .then((res) => { if (!res.ok) this.toast(res.error || 'Transfer failed.', 'error'); });
          });
        }
        bGrid.appendChild(box);
      });
    }
  }

  // === QUESTS & ACHIEVEMENTS ===
  renderQuests(): void {
    const { quests, achievements } = this.getState();
    const items = this.network.catalog?.items || {};
    const qList = document.getElementById('quests-list')!;
    qList.innerHTML = '';

    for (const q of quests) {
      const rewardStr = [`${q.rewardXp} XP`, ...Object.entries(q.rewardItems || {}).map(([k, v]) => `${v}× ${items[k]?.name || k}`)].join(' • ');
      const pct = Math.max(0, Math.min(100, Math.round((q.progress / Math.max(1, q.targetCount)) * 100)));
      const card = document.createElement('div');
      card.className = `quest-card${q.completed ? ' done' : ''}${q.claimed ? ' claimed' : ''}`;
      card.innerHTML = `
        <div style="flex:1;min-width:0">
          <div class="quest-card-top">
            <strong>${q.claimed ? '✓ ' : q.completed ? '🎁 ' : '📜 '}${escapeHtml(q.title)}</strong>
            <span class="quest-prog-pill">${q.progress}/${q.targetCount}</span>
          </div>
          <div class="muted-text" style="margin:2px 0 5px;font-size:11px">${escapeHtml(q.description)}</div>
          <div class="quest-prog-track"><div class="quest-prog-fill" style="width:${pct}%"></div></div>
          <div style="color:#fde047;font-size:10.5px;margin-top:4px">✦ Reward: ${escapeHtml(rewardStr)}</div>
        </div>
        <div style="margin-left:10px;flex-shrink:0">${
          q.claimed ? '<span class="quest-status-claimed">✓ CLAIMED</span>'
            : q.completed ? '<button class="px-btn px-btn-primary px-btn-sm">🎁 CLAIM</button>'
            : `<span class="muted-text" style="font-size:10.5px">${pct}%</span>`
        }</div>
      `;
      card.querySelector('button')?.addEventListener('click', () => {
        this.network.send('quest:claim', { questCode: q.code }).then((res) => {
          if (res.ok) { this.audio.playSfx('levelup'); this.toast(res.message, 'success'); }
          else this.toast(res.error, 'error');
        });
      });
      qList.appendChild(card);
    }

    const aList = document.getElementById('achievements-list')!;
    aList.innerHTML = '';
    const unlockedSet = new Set(achievements.map((a) => a.code));
    for (const a of this.network.catalog?.achievements || []) {
      const ok = unlockedSet.has(a.code);
      const card = document.createElement('div');
      card.className = `quest-card${ok ? ' done' : ''}`;
      card.innerHTML = `<div><strong>${ok ? '🏆' : '🔒'} ${a.title}</strong><div class="muted-text">${a.description}</div></div><span style="color:${ok ? '#4ade80' : '#64748b'}">${ok ? 'UNLOCKED' : 'LOCKED'}</span>`;
      aList.appendChild(card);
    }
  }

  private mapRenderRafId: number | null = null;
  private lastMapSnapshotRenderAt = 0;

  public scheduleWorldMapRender(): void {
    if (this.mapRenderRafId !== null) return;
    this.mapRenderRafId = requestAnimationFrame(() => {
      this.mapRenderRafId = null;
      this.renderWorldMap();
    });
  }

  public renderWorldMapThrottled(): void {
    const now = performance.now();
    const minInterval = this.perfPreset === 'low' ? 360 : 140;
    if (now - this.lastMapSnapshotRenderAt < minInterval) return;
    this.lastMapSnapshotRenderAt = now;
    this.scheduleWorldMapRender();
  }

  // === FULL-SCREEN INTERACTIVE 128-BIT WORLD ATLAS ([M]) ===
  renderWorldMap(): void {
    const overview = this.hud.overviewMap;
    const viewport = document.getElementById('worldmap-viewport');
    const canvas = document.getElementById('worldmap-canvas') as HTMLCanvasElement;
    if (!canvas) return;

    // Sync Clear Pin button visibility
    document.getElementById('btn-map-clear-pin')?.classList.toggle('hidden', !this.hud.customPin);

    // Match full-screen viewport pixels crisply
    if (viewport && viewport.clientWidth > 60 && viewport.clientHeight > 60) {
      if (canvas.width !== viewport.clientWidth || canvas.height !== viewport.clientHeight) {
        canvas.width = viewport.clientWidth;
        canvas.height = viewport.clientHeight;
      }
    }

    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;
    const style = this.hud.mapStyle;
    const isIllustrated = style === 'atlas' || style === 'parchment';
    const now = Date.now();
    ctx.imageSmoothingEnabled = isIllustrated;
    ctx.fillStyle = style === 'parchment' ? '#3b2e1e' : style === 'tactical' ? '#040a14' : '#3d6876';
    ctx.fillRect(0, 0, W, H);

    // Lazy-load the bespoke 1024x1024 Meluna-style Illustrated Fantasy Continent Atlas once!
    if (isIllustrated && !this.atlasImg) {
      const img = new Image();
      img.onload = () => {
        this.atlasImgLoaded = true;
        const panel = document.getElementById('panel-map');
        if (panel && !panel.classList.contains('hidden')) this.renderWorldMap();
      };
      img.src = '/assets/maps/world_atlas_illustrated.png?v=1';
      this.atlasImg = img;
    }

    const worldPx = this._worldPx();
    const { ox, oy, drawSize } = this._mapProjection(canvas);
    const span = worldPx / this.mapZoom;
    const halfSpan = span / 2;
    this.mapCenterX = Math.max(halfSpan, Math.min(worldPx - halfSpan, this.mapCenterX));
    this.mapCenterY = Math.max(halfSpan, Math.min(worldPx - halfSpan, this.mapCenterY));

    const viewMinX = this.mapCenterX - halfSpan;
    const viewMinY = this.mapCenterY - halfSpan;
    const toScreen = (wx: number, wy: number) => ({
      x: ox + ((wx - viewMinX) / span) * drawSize,
      y: oy + ((wy - viewMinY) / span) * drawSize
    });

    // Clip to square map canvas area
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, drawSize, drawSize);
    ctx.clip();

    // 1. Hand-Illustrated Fantasy Cartography Atlas (Atlas / Parchment) OR Live 1:1 Tactical Pixel Terrain (Tactical)
    const activeTerrain = this.hud.getTerrainCanvas(style);
    if (isIllustrated && this.atlasImg && this.atlasImgLoaded && this.atlasImg.naturalWidth > 0) {
      const aSz = this.atlasImg.naturalWidth;
      const srcX = (viewMinX / worldPx) * aSz;
      const srcY = (viewMinY / worldPx) * aSz;
      const srcSpan = (span / worldPx) * aSz;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.atlasImg, srcX, srcY, srcSpan, srcSpan, ox, oy, drawSize, drawSize);
      if (style === 'parchment') {
        // Warm antique golden-sepia parchment glaze over the illustrated fantasy continent
        ctx.fillStyle = 'rgba(182, 134, 72, 0.30)';
        ctx.fillRect(ox, oy, drawSize, drawSize);
      }
    } else if (activeTerrain) {
      const terrainSize = activeTerrain.width || overview?.terrainSize || this._worldTiles();
      const srcX = (viewMinX / worldPx) * terrainSize;
      const srcY = (viewMinY / worldPx) * terrainSize;
      const srcSpan = (span / worldPx) * terrainSize;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(activeTerrain, srcX, srcY, srcSpan, srcSpan, ox, oy, drawSize, drawSize);
    } else if (overview) {
      const { size, biomes } = overview;
      const cw = drawSize / size;
      const ch = drawSize / size;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          ctx.fillStyle = BIOME_COLORS[biomes[y * size + x]] || '#3d8c40';
          ctx.fillRect(ox + Math.floor(x * cw), oy + Math.floor(y * ch), Math.ceil(cw), Math.ceil(ch));
        }
      }
    }

    // Subtle vintage parchment edge patina
    if (style === 'parchment') {
      const vig = ctx.createRadialGradient(
        ox + drawSize / 2, oy + drawSize / 2, drawSize * 0.28,
        ox + drawSize / 2, oy + drawSize / 2, drawSize * 0.72
      );
      vig.addColorStop(0, 'rgba(255,244,214,0)');
      vig.addColorStop(1, 'rgba(66,42,18,0.40)');
      ctx.fillStyle = vig;
      ctx.fillRect(ox, oy, drawSize, drawSize);
    }

    // 2. Tactical 9-Region Grid Borders (shown ONLY in Tactical mode; Atlas/Parchment uses organic hand-inked borders!)
    const S = worldPx;
    if (!isIllustrated) {
      const regionBorderColors: Record<string, string> = {
        R1: '#7dd3fc', R2: '#bae6fd', R3: '#c084fc',
        R4: '#fbbf24', R5: '#4ade80', R6: '#84cc16',
        R7: '#f59e0b', R8: '#f472b6', R9: '#a855f7'
      };
      const cellW = S / 3;
      for (const r of overview?.regions || []) {
        const x1 = r.gx * cellW;
        const y1 = r.gy * cellW;
        const x2 = x1 + cellW;
        const y2 = y1 + cellW;
        const col = regionBorderColors[r.id] || '#fde047';

        ctx.save();
        ctx.beginPath();
        const segs = 14;
        const jitter = (u: number, v: number) => Math.sin(u * 0.0023 + v * 0.0017) * 210 + Math.cos(u * 0.0041 - v * 0.0031) * 120;
        const traceEdge = (ax: number, ay: number, bx: number, by: number, first: boolean) => {
          const isHoriz = Math.abs(by - ay) < 1;
          for (let k = first ? 0 : 1; k <= segs; k++) {
            const t = k / segs;
            let px = ax + (bx - ax) * t;
            let py = ay + (by - ay) * t;
            const taper = Math.sin(t * Math.PI);
            if (isHoriz && ay > 10 && ay < S - 10) py += jitter(px, ay) * taper;
            if (!isHoriz && ax > 10 && ax < S - 10) px += jitter(ax, py) * taper;
            const sp = toScreen(px, py);
            if (first && k === 0) ctx.moveTo(sp.x, sp.y);
            else ctx.lineTo(sp.x, sp.y);
          }
        };
        traceEdge(x1, y1, x2, y1, true);
        traceEdge(x2, y1, x2, y2, false);
        traceEdge(x2, y2, x1, y2, false);
        traceEdge(x1, y2, x1, y1, false);
        ctx.closePath();

        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.24;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
    }

    const drawBanner = (text: string, x: number, y: number, color = '#ffffff', fontSize = 12, serif = false) => {
      if (x < ox - 120 || x > ox + drawSize + 120 || y < oy - 36 || y > oy + drawSize + 36) return;
      ctx.font = serif
        ? `bold ${fontSize}px Georgia, "Palatino Linotype", "Times New Roman", serif`
        : `bold ${fontSize}px "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = serif ? 4.5 : 3.5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = isIllustrated
        ? (serif ? 'rgba(248, 240, 220, 0.92)' : 'rgba(20, 14, 10, 0.92)')
        : 'rgba(8, 12, 20, 0.96)';
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    };

    // 3. Stage 1 -> 5 Progression Roadmap Dashed Route Line
    if (this.mapShowRoute && overview?.bossShrines?.length) {
      const routePoints = [
        ...(overview.spawn ? [overview.spawn] : []),
        ...overview.bossShrines
      ];
      ctx.save();
      ctx.strokeStyle = isIllustrated ? 'rgba(138, 36, 22, 0.72)' : 'rgba(253, 224, 71, 0.80)';
      ctx.lineWidth = isIllustrated ? 2.2 : 2.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      routePoints.forEach((pt, idx) => {
        const sp = toScreen(pt.x, pt.y);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 2b. Concentric Survival TD Rings (subtle in Illustrated Atlas, full grid in Tactical!)
    const pxPerTile = (32 / span) * drawSize;
    if (overview?.spawn && (!isIllustrated || this.mapZoom >= 1.5)) {
      const cSp = toScreen(overview.spawn.x, overview.spawn.y);
      const baseHalfPx = (overview.baseHalfTiles || 32) * pxPerTile;
      ctx.save();
      ctx.strokeStyle = isIllustrated ? 'rgba(34, 120, 62, 0.55)' : 'rgba(34, 197, 94, 0.92)';
      ctx.lineWidth = isIllustrated ? 1.5 : 2;
      ctx.strokeRect(cSp.x - baseHalfPx, cSp.y - baseHalfPx, baseHalfPx * 2, baseHalfPx * 2);

      for (const rg of overview.concentricRings || []) {
        if (rg.id === 'base') continue;
        ctx.strokeStyle = isIllustrated ? '#6b4724' : rg.color;
        ctx.globalAlpha = style === 'tactical' ? 0.48 : 0.22;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(cSp.x, cSp.y, rg.maxR * pxPerTile, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2c. 4 Cardinal Invasion Lanes (flashing crimson when an active Horde marches!)
    const activeHordes = this.hud.latestSnapshot?.hordes || [];
    const activePortalIds = new Set(activeHordes.map((h) => h.portalId));
    for (const portal of overview?.wavePortals || []) {
      const wps = portal.waypoints || [];
      if (wps.length < 2) continue;
      const underAttack = activePortalIds.has(portal.id);
      if (isIllustrated && !underAttack && this.mapZoom < 1.5) continue;
      ctx.save();
      ctx.strokeStyle = underAttack ? 'rgba(220, 38, 38, 0.94)' : 'rgba(248, 113, 113, 0.36)';
      ctx.lineWidth = underAttack ? 3.2 : 1.5;
      ctx.setLineDash(underAttack ? [9, 5] : [4, 6]);
      if (underAttack) ctx.lineDashOffset = -((now / 45) % 14);
      ctx.beginPath();
      wps.forEach((pt, idx) => {
        const sp = toScreen(pt.x, pt.y);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 4. Atmospheric Misty Fog of War (light artistic mist in Atlas/Parchment so the illustrated continent shines!)
    const selfIdForMap = this.getState().selfPlayerId;
    const selfForMap = this.hud.latestSnapshot?.players.find((p) => p.id === selfIdForMap);
    if (selfForMap) {
      this.recordExploration(selfForMap.x, selfForMap.y);
    }
    const discoveredSet = new Set(selfForMap?.stats?.discoveredWaystones || ['shelter_center']);

    if (this.mapShowFog) {
      const fogSz = 256;
      if (!this.fogCanvas) this.fogCanvas = document.createElement('canvas');
      if (this.fogCanvas.width !== fogSz || this.fogCanvas.height !== fogSz) {
        this.fogCanvas.width = fogSz;
        this.fogCanvas.height = fogSz;
      }
      const fctx = this.fogCanvas.getContext('2d')!;
      fctx.globalCompositeOperation = 'source-over';
      fctx.clearRect(0, 0, fogSz, fogSz);
      fctx.fillStyle =
        style === 'parchment' ? 'rgba(88, 66, 38, 0.34)' :
        style === 'tactical' ? 'rgba(3, 9, 20, 0.72)' : 'rgba(24, 42, 54, 0.28)';
      fctx.fillRect(0, 0, fogSz, fogSz);

      const isLowMap = this.perfPreset === 'low';
      if (!isLowMap) {
        const cloudColA =
          style === 'parchment' ? 'rgba(224, 202, 162, 0.20)' :
          style === 'tactical' ? 'rgba(34, 211, 238, 0.08)' : 'rgba(214, 232, 240, 0.14)';
        const cloudColB =
          style === 'parchment' ? 'rgba(166, 134, 92, 0.14)' :
          style === 'tactical' ? 'rgba(14, 116, 144, 0.10)' : 'rgba(98, 128, 148, 0.14)';
        const driftPx = (now * 0.005) % (fogSz + 64);
        for (let i = 0; i < 14; i++) {
          const seedX = ((i * 197 + 43) % 1000) / 1000;
          const seedY = ((i * 353 + 91) % 1000) / 1000;
          const r = fogSz * (0.08 + ((i * 29) % 5) * 0.018);
          const cx = -32 + ((seedX * (fogSz + 64) + driftPx * (0.55 + (i % 3) * 0.22)) % (fogSz + 64));
          const cy = seedY * fogSz + Math.sin(now * 0.0005 + i) * 3;
          const cg = fctx.createRadialGradient(cx, cy, r * 0.18, cx, cy, r);
          cg.addColorStop(0, i % 2 === 0 ? cloudColA : cloudColB);
          cg.addColorStop(1, 'rgba(0,0,0,0)');
          fctx.fillStyle = cg;
          fctx.beginPath();
          fctx.ellipse(cx, cy, r * 1.35, r * 0.72, 0, 0, Math.PI * 2);
          fctx.fill();
        }
      }

      fctx.globalCompositeOperation = 'destination-out';
      const revealCircle = (wx: number, wy: number, radTiles: number) => {
        const fx = ((wx - viewMinX) / span) * fogSz;
        const fy = ((wy - viewMinY) / span) * fogSz;
        const rPx = Math.max(4, ((radTiles * 32) / span) * fogSz);
        if (fx + rPx < 0 || fx - rPx > fogSz || fy + rPx < 0 || fy - rPx > fogSz) return;
        if (isLowMap) {
          fctx.fillStyle = '#000';
          fctx.beginPath();
          fctx.arc(fx, fy, rPx, 0, Math.PI * 2);
          fctx.fill();
        } else {
          const grad = fctx.createRadialGradient(fx, fy, rPx * 0.58, fx, fy, rPx);
          grad.addColorStop(0, 'rgba(0,0,0,1)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          fctx.fillStyle = grad;
          fctx.beginPath();
          fctx.arc(fx, fy, rPx, 0, Math.PI * 2);
          fctx.fill();
        }
      };
      const fogScale = this._worldTiles() / 1024;
      if (overview?.spawn) revealCircle(overview.spawn.x, overview.spawn.y, 108 * fogScale);
      for (const w of overview?.waystones || []) {
        if (discoveredSet.has(w.id)) revealCircle(w.x, w.y, (w.kind === 'watchtower' ? 160 : 92) * fogScale);
      }
      for (const pt of this.exploredSpots) revealCircle(pt.x, pt.y, 54 * fogScale);
      if (selfForMap) revealCircle(selfForMap.x, selfForMap.y, 72 * fogScale);
      ctx.drawImage(this.fogCanvas, 0, 0, fogSz, fogSz, ox, oy, drawSize, drawSize);
    }

    // 5. Regal Meluna-Style Fantasy Serif Region Titles (placed in open clearings -> ZERO overlap!)
    const melunaRegionLayout: Record<string, { title: string; fx: number; fy: number }> = {
      R1: { title: 'GLACIER PEAKS',    fx: 0.17, fy: 0.29 },
      R2: { title: 'FROST HIGHLANDS',  fx: 0.50, fy: 0.09 },
      R3: { title: 'DRAGON VOLCANO',   fx: 0.80, fy: 0.085 },
      R4: { title: 'SOLARIA RUINS',    fx: 0.16, fy: 0.40 },
      R5: { title: 'HEARTLAND',        fx: 0.50, fy: 0.39 },
      R6: { title: 'MISTY HARBOR',     fx: 0.85, fy: 0.40 },
      R7: { title: 'GOLDEN DESERT',    fx: 0.17, fy: 0.67 },
      R8: { title: 'ANCIENT WOODS',    fx: 0.50, fy: 0.63 },
      R9: { title: 'CURSED SWAMP',     fx: 0.83, fy: 0.72 }
    };
    const regionColors: Record<string, string> = {
      snow_mountain: '#e0f2fe',
      ancient_dungeon: '#e9d5ff',
      green_forest: '#bbf7d0',
      desert: '#fef08a',
      dark_swamp: '#bef264'
    };
    if (overview?.regions?.length) {
      for (const r of overview.regions) {
        const lay = melunaRegionLayout[r.id];
        if (isIllustrated && lay) {
          const sp = toScreen(lay.fx * S, lay.fy * S);
          const titleSize = Math.round(12 + Math.min(4, (this.mapZoom - 1) * 2.5));
          drawBanner(lay.title, sp.x, sp.y, '#1e1610', titleSize, true);
          drawBanner(`${r.id} • ${r.lv}`, sp.x, sp.y + 13, '#fef3c7', 9.5, false);
        } else {
          const cellTopY = (r.gy * (S / 3)) + 28 * 32;
          const cellMidX = (r.gx + 0.5) * (S / 3);
          const sp = toScreen(cellMidX, cellTopY);
          drawBanner(`${r.id} · ${r.name} (${r.lv})`, sp.x, sp.y, regionColors[r.biome] || '#ffffff', 11, false);
        }
      }
    }

    // 5b. 4 Rare Fantasy Sub-Biome Labels (cleanly tucked inside each painted glade!)
    for (const sb of overview?.subBiomes || []) {
      const sp = toScreen(sb.x, sb.y);
      const rPx = sb.radius * pxPerTile;
      if (!isIllustrated || this.mapZoom >= 1.35) {
        ctx.save();
        ctx.strokeStyle = sb.color;
        ctx.globalAlpha = 0.48;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      const subOffsetY = sb.id === 'firelands' ? 20 : sb.id === 'crystal_forest' ? 18 : 6;
      drawBanner(`${sb.icon} ${sb.name}`, sp.x, sp.y + subOffsetY, isIllustrated ? '#fffbeb' : sb.color, 9.5, false);
    }

    // 5c. 4 Bridge Chokepoints (85m) — visible cleanly when zoomed in or Tactical mode
    for (const ch of overview?.chokepoints || []) {
      const sp = toScreen(ch.x, ch.y);
      if (!isIllustrated || this.mapZoom >= 1.25) {
        this._drawShieldIcon(ctx, sp.x, sp.y);
        if (this.mapZoom >= 1.55) drawBanner(`🛡 ${ch.lane}`, sp.x, sp.y - 11, '#bae6fd', 9.5);
      }
    }

    // 5d. 4 Inner Wave Portals (195m) — smart offset AWAY from R2/R4/R6/R8 Waystones & Region titles (ZERO collision!)
    const portalLabelOffset: Record<string, [number, number]> = {
      N: [18, 4],
      S: [18, 4],
      W: [20, 4],
      E: [-20, 4]
    };
    for (const portal of overview?.wavePortals || []) {
      const sp = toScreen(portal.x, portal.y);
      const hot = activePortalIds.has(portal.id);
      this._drawPortalIcon(ctx, sp.x, sp.y, hot, now);
      const [oxL, oyL] = portalLabelOffset[portal.lane] || [0, 18];
      const lbl = this.mapZoom >= 1.5 ? `🔥 PORTAL ${portal.lane} (195m)` : `🔥 ${portal.lane}`;
      drawBanner(lbl, sp.x + oxL, sp.y + oyL, hot ? '#fef08a' : '#fca5a5', 9.5);
    }

    // 5e. Live Marching Wave Hordes with Unit Count & ETA!
    for (const h of activeHordes) {
      const sp = toScreen(h.x, h.y);
      const pulse = 11 + ((now % 700) / 700) * 16;
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#991b1b';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 8.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 4, 0, Math.PI * 2); ctx.fill();
      drawBanner(`⚠ ${h.remaining} MUSUH • ${h.etaSec}s`, sp.x, sp.y - 12, '#fecaca', 11);
    }

    // 5f. Central Castle Marker & 8 Diamond Crystal Waystone Obelisks (short clean non-overlapping labels!)
    const shortWaystoneLabels: Record<string, { label: string; dx: number; dy: number }> = {
      shelter_center:    { label: 'Markas Pusat', dx: 0, dy: 26 },
      glacier_mine:      { label: 'R1 Tambang',   dx: 38, dy: 4 },
      mountain_outpost:  { label: 'R2 Pondok',    dx: 0, dy: -13 },
      citadel_gate:      { label: 'R3 Gerbang',   dx: -8, dy: 19 },
      city_warehouse:    { label: 'R4 Kota Barat', dx: -12, dy: 20 },
      swamp_pier:        { label: 'R6 Dermaga',   dx: 12, dy: 20 },
      desert_oasis:      { label: 'R7 Oasis',     dx: 18, dy: -12 },
      forest_watchtower: { label: 'R8 Menara',    dx: 0, dy: 19 },
      blighted_sanctum:  { label: 'R9 Pos Rawa',  dx: -44, dy: 4 }
    };
    let drewCenterCastle = false;
    for (const w of overview?.waystones || []) {
      const sp = toScreen(w.x, w.y);
      const unlocked = discoveredSet.has(w.id);
      const meta = shortWaystoneLabels[w.id];
      const dispName = (this.mapZoom >= 1.65 || !meta) ? w.name : meta.label;
      const dxL = meta ? meta.dx : 0;
      const dyL = meta ? meta.dy : 20;
      if (w.id === 'shelter_center') {
        if (!isIllustrated) this._drawCastleIcon(ctx, sp.x, sp.y);
        drawBanner(`🏰 ${dispName}`, sp.x + dxL, sp.y + dyL, '#fde047', 11);
        drewCenterCastle = true;
      } else {
        this._drawWaystoneIcon(ctx, sp.x, sp.y, unlocked, now);
        drawBanner(`${unlocked ? '◆' : '🔒'} ${dispName}`, sp.x + dxL, sp.y + dyL, unlocked ? '#a5f3fc' : '#e2e8f0', 9.5);
      }
    }
    if (!drewCenterCastle && overview?.spawn && !isIllustrated) {
      const sp = toScreen(overview.spawn.x, overview.spawn.y);
      this._drawCastleIcon(ctx, sp.x, sp.y);
    }

    // 6. Boss Shrines — Ornate 128-Bit Golden Crown Medallions (Stage 1..5, cleanly positioned!)
    if (overview) {
      overview.bossShrines.forEach((s, idx) => {
        const sp = toScreen(s.x, s.y);
        this._drawBossMedallion(ctx, sp.x, sp.y, idx + 1, this.mapFocusedBiome === s.biome);
        const labelAbove = s.bossType !== 'desert_colossus';
        const dxB = s.bossType === 'swamp_abomination' ? -16 : 0;
        drawBanner(
          `☠ ${s.bossType.replace(/_/g, ' ').toUpperCase()}`,
          sp.x + dxB,
          sp.y + (labelAbove ? -18 : 24),
          '#fde047',
          10.5
        );
      });
    }

    // 7. Base Buildings & Towers
    const world = this.getWorld();
    if (world) {
      for (const b of world.buildings.values()) {
        const sp = toScreen(b.data.x, b.data.y);
        const sz = b.data.isTower ? 7 : 5;
        ctx.fillStyle = '#090c14';
        ctx.fillRect(sp.x - sz / 2 - 1, sp.y - sz / 2 - 1, sz + 2, sz + 2);
        ctx.fillStyle = b.data.isTower ? '#38bdf8' : b.data.type === 'campfire' ? '#f97316' : '#a78bfa';
        ctx.fillRect(sp.x - sz / 2, sp.y - sz / 2, sz, sz);
      }
    }

    // 8. Active Monsters (color-coded dots when zoomed in)
    for (const m of this.hud.latestSnapshot?.monsters || []) {
      const sp = toScreen(m.x, m.y);
      if (m.isBoss) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(sp.x, sp.y, 16, 0, Math.PI * 2); ctx.stroke();
      } else if (this.mapZoom >= 1.5) {
        ctx.fillStyle =
          m.disposition === 'tamed' ? '#22d3ee' :
          m.disposition === 'passive' ? '#4ade80' :
          m.disposition === 'neutral' ? '#f59e0b' : '#ef4444';
        ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
      }
    }

    // 9. Custom Waypoint Pin (📍) with Animated Golden Guidance Line from Player
    if (this.hud.customPin) {
      const pinSp = toScreen(this.hud.customPin.x, this.hud.customPin.y);
      let distMeters = 0;
      if (selfForMap) {
        const selfSp = toScreen(selfForMap.x, selfForMap.y);
        distMeters = Math.round(Math.hypot(this.hud.customPin.x - selfForMap.x, this.hud.customPin.y - selfForMap.y) / 32);
        ctx.save();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.90)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -((now / 60) % 12);
        ctx.beginPath();
        ctx.moveTo(selfSp.x, selfSp.y);
        ctx.lineTo(pinSp.x, pinSp.y);
        ctx.stroke();
        ctx.restore();
      }
      this._drawCustomPin(ctx, pinSp.x, pinSp.y, now);
      drawBanner(`📍 PIN${distMeters > 0 ? ` (${distMeters}m)` : ''}`, pinSp.x, pinSp.y - 22, '#fda4af', 11);
    }

    // 9b. Pulsing Focus Ping Ring when user clicks a Roadmap Stage or Waystone
    if (this.mapPingPos && now < this.mapPingPos.until) {
      const sp = toScreen(this.mapPingPos.x, this.mapPingPos.y);
      const pulse = 14 + ((now % 800) / 800) * 26;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, pulse, 0, Math.PI * 2); ctx.stroke();
    }

    // 10. Online Players with crisp directional arrow & names
    const selfId = this.getState().selfPlayerId;
    for (const p of this.hud.latestSnapshot?.players || []) {
      const sp = toScreen(p.x, p.y);
      if (p.id === selfId) {
        ctx.save();
        ctx.translate(sp.x, sp.y);
        const rot =
          p.facing === 'up' ? 0 :
          p.facing === 'right' ? Math.PI / 2 :
          p.facing === 'down' ? Math.PI : -Math.PI / 2;
        ctx.rotate(rot);
        ctx.fillStyle = '#090c14';
        ctx.beginPath();
        ctx.moveTo(0, -10); ctx.lineTo(7.5, 7.5); ctx.lineTo(0, 4); ctx.lineTo(-7.5, 7.5); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(0, -7.5); ctx.lineTo(5.5, 5.5); ctx.lineTo(0, 2.5); ctx.lineTo(-5.5, 5.5); ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = '#090c14';
        ctx.beginPath(); ctx.arc(sp.x, sp.y, 7.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(sp.x, sp.y, 5.5, 0, Math.PI * 2); ctx.fill();
      }
      drawBanner(p.id === selfId ? `★ ${p.name}` : p.name, sp.x, sp.y - 13, p.id === selfId ? '#fde047' : '#ffffff', 12);
    }

    ctx.restore();

    // 10b. Ornate Double Cartographic Frame, Top-Left Ribbon Scroll Banner, Bottom-Right Brass Compass & Scale Bar
    const outerFrame = style === 'parchment' ? '#8f6430' : style === 'tactical' ? '#22d3ee' : '#b8893c';
    const innerFrame = style === 'parchment' ? '#4f3518' : style === 'tactical' ? '#0e4f6e' : '#3a2b18';
    ctx.strokeStyle = outerFrame;
    ctx.lineWidth = 3;
    ctx.strokeRect(ox + 1.5, oy + 1.5, drawSize - 3, drawSize - 3);
    ctx.strokeStyle = innerFrame;
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + 5, oy + 5, drawSize - 10, drawSize - 10);

    if (isIllustrated) {
      this._drawTitleScrollBanner(ctx, ox + 114, oy + 26, 'PIXEL WILDERNESS', style);
      this._drawCompassRose(ctx, ox + drawSize - 48, oy + drawSize - 48, style);
    } else {
      this._drawCompassRose(ctx, ox + drawSize - 42, oy + 42, style);
      if (this.mapZoom <= 1.25 && drawSize >= 460 && overview?.regions?.length) {
        this._drawRegionLegendOverlay(ctx, ox + drawSize - 146, oy + drawSize - 142, overview.regions, style);
      }
    }
    this._drawScaleBar(ctx, ox + 16, oy + drawSize - 42, pxPerTile, style);

    // 11. Render interactive Waystone Fast-Travel list & Stage 1 -> 5 Progression Roadmap Sidebar
    this._renderWaystonesSidebar();
    this._renderRoadmapSidebar();
  }

  private _drawCastleIcon(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const px = Math.round(x);
    const py = Math.round(y);
    ctx.fillStyle = '#090c14';
    ctx.fillRect(px - 11, py - 11, 22, 20);
    // Castle battlements (3 gold-trimmed merlons)
    ctx.fillStyle = '#fde047';
    ctx.fillRect(px - 10, py - 10, 5, 5);
    ctx.fillRect(px - 2.5, py - 10, 5, 5);
    ctx.fillRect(px + 5, py - 10, 5, 5);
    // Emerald fortified keep body + highlight
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(px - 9, py - 5, 18, 13);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(px - 9, py - 5, 18, 3);
    // Arched oak fortress gate + glowing banner
    ctx.fillStyle = '#451a03';
    ctx.fillRect(px - 3, py + 1, 6, 7);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(px - 1, py - 15, 2, 6);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(px + 1, py - 15, 6, 4);
  }

  private _drawWaystoneIcon(ctx: CanvasRenderingContext2D, x: number, y: number, unlocked: boolean, now: number): void {
    if (unlocked) {
      const aura = 10 + Math.sin(now * 0.005) * 2.5;
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(x, y, aura, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = '#090c14';
    ctx.beginPath();
    ctx.moveTo(x, y - 10); ctx.lineTo(x + 7.5, y); ctx.lineTo(x, y + 10); ctx.lineTo(x - 7.5, y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = unlocked ? '#06b6d4' : '#475569';
    ctx.beginPath();
    ctx.moveTo(x, y - 8); ctx.lineTo(x + 5.5, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 5.5, y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = unlocked ? '#a5f3fc' : '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(x, y - 7); ctx.lineTo(x + 2, y); ctx.lineTo(x, y + 1); ctx.lineTo(x - 4, y);
    ctx.closePath();
    ctx.fill();
  }

  private _drawShieldIcon(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.fillStyle = '#090c14';
    ctx.beginPath();
    ctx.moveTo(x - 7, y - 7); ctx.lineTo(x + 7, y - 7); ctx.lineTo(x + 7, y + 1);
    ctx.lineTo(x, y + 8); ctx.lineTo(x - 7, y + 1); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(x - 5, y - 5); ctx.lineTo(x + 5, y - 5); ctx.lineTo(x + 5, y + 0.5);
    ctx.lineTo(x, y + 6); ctx.lineTo(x - 5, y + 0.5); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(Math.round(x - 4), Math.round(y - 4), 4, 4);
  }

  private _drawPortalIcon(ctx: CanvasRenderingContext2D, x: number, y: number, hot: boolean, now: number): void {
    const pulse = 10 + ((now % 900) / 900) * (hot ? 15 : 6);
    ctx.strokeStyle = hot ? '#ef4444' : 'rgba(239, 68, 68, 0.58)';
    ctx.lineWidth = hot ? 2.5 : 1.5;
    ctx.beginPath(); ctx.arc(x, y, pulse, 0, Math.PI * 2); ctx.stroke();

    // Spinning vortex blades
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((now * (hot ? 0.005 : 0.0022)) % (Math.PI * 2));
    ctx.fillStyle = '#090c14';
    ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 0.65);
      ctx.stroke();
    }
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();
  }

  private _drawBossMedallion(ctx: CanvasRenderingContext2D, x: number, y: number, stageNum: number, focused: boolean): void {
    // Pixel crown perched above the medallion
    ctx.fillStyle = '#090c14';
    ctx.fillRect(Math.round(x - 7), Math.round(y - 16), 14, 6);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(Math.round(x - 6), Math.round(y - 15), 2, 4);
    ctx.fillRect(Math.round(x - 1), Math.round(y - 16), 2, 5);
    ctx.fillRect(Math.round(x + 4), Math.round(y - 15), 2, 4);
    ctx.fillRect(Math.round(x - 6), Math.round(y - 12), 12, 2);

    // Ornate Boss medallion coin
    ctx.fillStyle = '#090c14';
    ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = focused ? '#ef4444' : '#f59e0b';
    ctx.beginPath(); ctx.arc(x, y, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(x, y, 7.8, 0, Math.PI * 2); ctx.stroke();

    ctx.font = 'bold 11px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#090c14';
    ctx.fillText(String(stageNum), x, y + 0.5);
    ctx.textBaseline = 'alphabetic';
  }

  private _drawCustomPin(ctx: CanvasRenderingContext2D, x: number, y: number, now: number): void {
    const pulse = 7 + ((now % 1100) / 1100) * 14;
    ctx.strokeStyle = `rgba(244, 63, 94, ${0.9 - ((now % 1100) / 1100) * 0.7})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, pulse, 0, Math.PI * 2); ctx.stroke();

    // Teardrop ruby-gold pin sprite
    ctx.fillStyle = '#090c14';
    ctx.beginPath();
    ctx.arc(x, y - 10, 8, 0, Math.PI * 2);
    ctx.moveTo(x - 6, y - 6); ctx.lineTo(x, y + 2); ctx.lineTo(x + 6, y - 6);
    ctx.fill();

    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(x, y - 10, 6, 0, Math.PI * 2);
    ctx.moveTo(x - 4.5, y - 6.5); ctx.lineTo(x, y); ctx.lineTo(x + 4.5, y - 6.5);
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath(); ctx.arc(x, y - 10, 2.5, 0, Math.PI * 2); ctx.fill();
  }

  private _drawTitleScrollBanner(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    title: string,
    style: MapStyleMode
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    const hw = 82;
    const hh = 14;
    const ink = '#2d1e12';
    const backTail = style === 'parchment' ? '#8f5d2c' : '#9c6c34';
    const ribbonTop = style === 'parchment' ? '#d4a261' : '#e0b36c';
    const ribbonBot = style === 'parchment' ? '#a87439' : '#b88340';

    // Left & right curled ribbon swallowtails
    ctx.fillStyle = backTail;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-hw + 8, -hh + 6);
    ctx.lineTo(-hw - 22, -hh + 5);
    ctx.lineTo(-hw - 12, 3);
    ctx.lineTo(-hw - 22, hh + 3);
    ctx.lineTo(-hw + 8, hh + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(hw - 8, -hh + 6);
    ctx.lineTo(hw + 22, -hh + 5);
    ctx.lineTo(hw + 12, 3);
    ctx.lineTo(hw + 22, hh + 3);
    ctx.lineTo(hw - 8, hh + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Gently arched main parchment banner body (exact Meluna curved scroll!)
    const grad = ctx.createLinearGradient(0, -hh, 0, hh);
    grad.addColorStop(0, ribbonTop);
    grad.addColorStop(1, ribbonBot);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-hw, -hh + 3);
    ctx.quadraticCurveTo(0, -hh - 7, hw, -hh + 3);
    ctx.lineTo(hw, hh + 1);
    ctx.quadraticCurveTo(0, hh - 7, -hw, hh + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle inner gold-ink scroll trim
    ctx.strokeStyle = 'rgba(255, 245, 214, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-hw + 5, -hh + 5);
    ctx.quadraticCurveTo(0, -hh - 3, hw - 5, -hh + 5);
    ctx.stroke();

    // Royal Serif Title Lettering
    ctx.font = 'bold 12px Georgia, "Palatino Linotype", "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 242, 206, 0.72)';
    ctx.strokeText(title, 0, -0.5);
    ctx.fillStyle = '#24160b';
    ctx.fillText(title, 0, -0.5);
    ctx.restore();
  }

  private _drawCompassRose(ctx: CanvasRenderingContext2D, cx: number, cy: number, style: MapStyleMode): void {
    ctx.save();
    ctx.translate(cx, cy);
    const isArt = style === 'atlas' || style === 'parchment';
    const rad = isArt ? 34 : 29;

    // Translucent medallion backdrop (antique parchment ring for Atlas/Parchment)
    ctx.fillStyle = isArt ? 'rgba(34, 46, 52, 0.36)' : 'rgba(9, 15, 28, 0.84)';
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = style === 'tactical' ? '#22d3ee' : (isArt ? '#332418' : '#d4a64a');
    ctx.lineWidth = isArt ? 2 : 1.6;
    ctx.beginPath(); ctx.arc(0, 0, rad - 7, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = isArt ? 'rgba(224, 194, 134, 0.78)' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, rad - 10, 0, Math.PI * 2); ctx.stroke();

    // 4 minor diagonal antique brass points
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate(Math.PI / 4 + (i * Math.PI) / 2);
      ctx.fillStyle = style === 'tactical' ? '#0ea5e9' : '#c79e5a';
      ctx.beginPath(); ctx.moveTo(0, -(rad - 12)); ctx.lineTo(3.6, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = style === 'tactical' ? '#0369a1' : '#6b4d24';
      ctx.beginPath(); ctx.moveTo(0, -(rad - 12)); ctx.lineTo(-3.6, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    // 4 major cardinal spires (shaded two-tone brass / crimson North!)
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      const len = i === 0 ? rad - 6 : rad - 8;
      ctx.fillStyle = i === 0 ? (isArt ? '#e6c37a' : '#ef4444') : (style === 'tactical' ? '#7dd3fc' : '#e6c37a');
      ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(4.8, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = i === 0 ? (isArt ? '#7d5b28' : '#991b1b') : (style === 'tactical' ? '#0284c7' : '#7d5b28');
      ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(-4.8, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
      if (isArt) {
        ctx.strokeStyle = '#24180e';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(4.8, 0); ctx.lineTo(0, 4); ctx.lineTo(-4.8, 0); ctx.closePath(); ctx.stroke();
      }
      ctx.restore();
    }

    // Center antique brass pin
    ctx.fillStyle = '#fef08a';
    ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();

    // Crisp Serif Cardinal Labels
    ctx.font = isArt ? 'bold 11px Georgia, "Times New Roman", serif' : 'bold 9.5px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lblOff = rad - 1;
    if (isArt) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(248, 240, 220, 0.85)';
      for (const [ch, lx, ly] of [['N', 0, -lblOff], ['S', 0, lblOff], ['W', -lblOff, 0.5], ['E', lblOff, 0.5]] as const) {
        ctx.strokeText(ch, lx, ly);
        ctx.fillStyle = '#1e140c';
        ctx.fillText(ch, lx, ly);
      }
    } else {
      ctx.fillStyle = '#fca5a5'; ctx.fillText('N', 0, -23.5);
      ctx.fillStyle = '#e2e8f0'; ctx.fillText('S', 0, 24);
      ctx.fillText('W', -24, 0.5);
      ctx.fillText('E', 24, 0.5);
    }
    ctx.restore();
  }

  private _drawScaleBar(ctx: CanvasRenderingContext2D, x: number, y: number, pxPerTile: number, style: MapStyleMode): void {
    const candidates = [500, 250, 200, 150, 100, 75, 50, 25];
    let meters = 250;
    for (const c of candidates) {
      const px = c * pxPerTile;
      if (px >= 64 && px <= 148) { meters = c; break; }
    }
    const barW = Math.max(54, Math.min(160, Math.round(meters * pxPerTile)));
    const padX = 8;

    ctx.save();
    ctx.fillStyle = style === 'parchment' ? 'rgba(54, 34, 16, 0.85)' : 'rgba(9, 15, 28, 0.85)';
    ctx.fillRect(x - padX, y - 18, barW + padX * 2 + 44, 32);
    ctx.strokeStyle = style === 'tactical' ? '#22d3ee' : '#d4a64a';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x - padX, y - 18, barW + padX * 2 + 44, 32);

    // Alternating 4-segment surveyor scale bar
    const segW = barW / 4;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0
        ? (style === 'tactical' ? '#22d3ee' : '#fde047')
        : '#0f172a';
      ctx.fillRect(x + i * segW, y, segW, 6);
    }
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, barW, 6);

    ctx.font = 'bold 9.5px "Courier New", monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillText('0', x, y - 5);
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(meters / 2)}m`, x + barW / 2, y - 5);
    ctx.textAlign = 'right';
    ctx.fillText(`${meters}m`, x + barW, y - 5);

    ctx.textAlign = 'left';
    ctx.fillStyle = style === 'tactical' ? '#7dd3fc' : '#fde047';
    ctx.fillText(`${this.mapZoom.toFixed(1)}×`, x + barW + 8, y + 6);
    ctx.restore();
  }

  private _drawRegionLegendOverlay(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    regions: Array<{ id: string; name: string; lv: string }>,
    style: MapStyleMode
  ): void {
    const glyphs: Record<string, [string, string]> = {
      R1: ['❄', '#7dd3fc'], R2: ['⛰', '#bae6fd'], R3: ['🐉', '#e879f9'],
      R4: ['🏛', '#fde047'], R5: ['👑', '#4ade80'], R6: ['☠', '#a3e635'],
      R7: ['☀', '#fbbf24'], R8: ['🌿', '#f9a8d4'], R9: ['🌀', '#c084fc']
    };
    const w = 136;
    const h = 132;
    ctx.save();
    ctx.fillStyle = style === 'parchment' ? 'rgba(48, 30, 14, 0.86)' : 'rgba(8, 13, 25, 0.84)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = style === 'tactical' ? '#22d3ee' : '#d4a64a';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, w, h);

    ctx.font = 'bold 9px "Courier New", monospace';
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'left';
    ctx.fillText('✦ 9 REGION CRESTS', x + 7, y + 12);

    ctx.font = 'bold 8.5px "Courier New", monospace';
    regions.forEach((r, idx) => {
      const ry = y + 24 + idx * 11.5;
      const [g, col] = glyphs[r.id] || ['◆', '#cbd5e1'];
      ctx.fillStyle = col;
      ctx.fillText(`${g} ${r.id}`, x + 7, ry);
      ctx.fillStyle = '#e2e8f0';
      const shortName = r.name.length > 14 ? `${r.name.slice(0, 13)}…` : r.name;
      ctx.fillText(shortName, x + 36, ry);
    });
    ctx.restore();
  }

  // === NUMBERED PARCHMENT RPG COMPENDIUM / CODEX ([K]) ===
  recordDiscoveredInventory(inventory: InventoryData | null): void {
    for (const s of inventory?.slots || []) {
      if (s && s.itemId) this.discoveredItems.add(s.itemId);
    }
  }

  renderCompendium(): void {
    const catalog = this.network.catalog;
    const grid = document.getElementById('compendium-grid');
    const detail = document.getElementById('compendium-detail');
    const pill = document.getElementById('codex-progress-pill');
    if (!catalog || !grid || !detail) return;

    const slots = this.getState().inventory?.slots || [];
    this.recordDiscoveredInventory(this.getState().inventory);
    const eq = this.getState().equipment || {};
    if (eq.weapon) this.discoveredItems.add(eq.weapon);
    if (eq.armor) this.discoveredItems.add(eq.armor);
    if (eq.tool) this.discoveredItems.add(eq.tool);

    const ownedCount = (id: string) => slots.reduce((s, sl) => s + (sl && sl.itemId === id ? sl.quantity : 0), 0);
    const icons = this.getIcons();
    const allItems = Object.values(catalog.items);
    if (pill) pill.textContent = `${this.discoveredItems.size} / ${allItems.length} Discovered`;

    const matchesCat = (item: ItemDef): boolean => {
      if (this.activeCodexCat === 'all') return true;
      if (this.activeCodexCat === 'ores') {
        return ['wood', 'stone', 'coal', 'copper_ore', 'silver_ore', 'iron_ore', 'gold_ore', 'mythril_ore', 'obsidian_shard', 'crystal', 'amethyst', 'ruby_gem', 'spirit_stone', 'rare_material', 'slime_gel'].includes(item.id);
      }
      if (this.activeCodexCat === 'herbals') {
        return item.category === 'food' || item.category === 'potion' || ['fiber', 'moonpetal', 'glowcap', 'spiritroot', 'emberbloom'].includes(item.id);
      }
      if (this.activeCodexCat === 'gear') {
        return item.category === 'weapon' || item.category === 'armor' || item.category === 'tool' || item.category === 'special';
      }
      return item.category === 'building' || item.category === 'tower';
    };

    const list = allItems.filter(matchesCat);
    const showDetail = (item: ItemDef, idxNum: number) => {
      this.selectedCodexItem = item.id;
      const stats: string[] = [];
      if (item.damage) stats.push(`⚔ DMG ${item.damage}`);
      if (item.defense) stats.push(`🛡 DEF +${item.defense}`);
      if (item.maxHpBonus) stats.push(`❤ HP +${item.maxHpBonus}`);
      if (item.hpRestore) stats.push(`❤ +${item.hpRestore} HP`);
      if (item.staminaRestore) stats.push(`⚡ +${item.staminaRestore} ST`);
      if (item.hungerRestore) stats.push(`🍖 +${item.hungerRestore}`);
      if (item.thirstRestore) stats.push(`💧 +${item.thirstRestore}`);
      if (item.curePoison) stats.push('🧪 Cure Poison');

      const recipe = catalog.recipes.find((r) => r.outputItem === item.id);
      const recipeHtml = recipe
        ? `<div style="color:#fde047;margin-top:3px">⚒ Craft: ${Object.entries(recipe.ingredients).map(([k, v]) => `${catalog.items[k]?.name || k} ×${v}`).join(' + ')}</div>`
        : '';

      detail.innerHTML = `
        ${icons[item.id] ? `<img src="${icons[item.id]}" alt="${item.id}"/>` : ''}
        <div style="flex:1;min-width:0">
          <div>
            <strong style="color:${RARITY_COLORS[item.rarity] || '#fde047'}">#${String(idxNum).padStart(2, '0')} ${item.name}</strong>
            <span class="muted-text" style="margin-left:6px">[${item.category.toUpperCase()} • ${item.rarity.toUpperCase()}]</span>
            ${ownedCount(item.id) > 0 ? `<span style="color:#4ade80;margin-left:6px;font-weight:700">✓ Tas: ${ownedCount(item.id)}</span>` : ''}
          </div>
          <div style="margin-top:2px">${item.description}</div>
          ${stats.length ? `<div style="color:#7dd3fc;margin-top:2px">${stats.join(' • ')}</div>` : ''}
          ${recipeHtml}
        </div>
      `;
    };

    grid.innerHTML = '';
    list.forEach((item, idx) => {
      const globalNum = allItems.indexOf(item) + 1;
      const hasNow = ownedCount(item.id) > 0 || this.discoveredItems.has(item.id);
      const card = document.createElement('div');
      card.className = `codex-card${hasNow ? ' owned' : ''}${this.selectedCodexItem === item.id ? ' selected' : ''}`;
      card.innerHTML = `
        <span class="codex-num">#${String(globalNum).padStart(2, '0')}</span>
        ${hasNow ? '<span class="codex-badge">✓</span>' : ''}
        ${icons[item.id] ? `<img src="${icons[item.id]}" alt="${item.id}"/>` : ''}
        <span class="codex-name">${item.name}</span>
        <span class="codex-rarity" style="color:${RARITY_COLORS[item.rarity] || '#f8fafc'}">${item.rarity}</span>
      `;
      card.addEventListener('click', () => {
        this.audio.playSfx('ui_click');
        grid.querySelectorAll('.codex-card').forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
        showDetail(item, globalNum);
      });
      grid.appendChild(card);
      if (idx === 0 && !this.selectedCodexItem) {
        showDetail(item, globalNum);
      }
    });
  }

  resetExploration(): void {
    this.exploredSpots = [];
    this.hud.clearCustomPin();
    document.getElementById('btn-map-clear-pin')?.classList.add('hidden');
    this.lastWaystoneSig = '';
    this.lastRoadmapSig = '';
    const half = this._worldPx() / 2;
    this.mapCenterX = half;
    this.mapCenterY = half;
    this.mapZoom = 1.0;
  }

  recordExploration(wx: number, wy: number): void {
    const last = this.exploredSpots[this.exploredSpots.length - 1];
    if (!last || Math.hypot(wx - last.x, wy - last.y) > 220) {
      this.exploredSpots.push({ x: wx, y: wy });
      if (this.exploredSpots.length > 360) this.exploredSpots.shift();
    }
  }

  private _renderWaystonesSidebar(): void {
    const container = document.getElementById('map-waystones-list');
    const overview = this.hud.overviewMap;
    if (!container || !overview?.waystones?.length) return;

    const selfId = this.getState().selfPlayerId;
    const self = this.hud.latestSnapshot?.players.find((p) => p.id === selfId);
    const discovered = new Set(self?.stats?.discoveredWaystones || ['shelter_center']);
    const sig = `${[...discovered].sort().join(',')}|${self ? Math.floor(self.x / 160) : 0}|${self ? Math.floor(self.y / 160) : 0}`;
    if (sig === this.lastWaystoneSig && container.childElementCount > 0) return;
    this.lastWaystoneSig = sig;

    container.innerHTML = '';
    for (const w of overview.waystones) {
      const unlocked = discovered.has(w.id);
      const distTiles = self ? Math.round(Math.hypot(w.x - self.x, w.y - self.y) / 32) : 0;
      const card = document.createElement('div');
      card.className = `roadmap-card${unlocked ? ' visited' : ''}`;
      card.innerHTML = `
        <div class="roadmap-card-head">
          <span><strong>${unlocked ? '🌀' : '🔒'} ${w.name}</strong></span>
          <span class="stage-badge ${unlocked ? 'done' : ''}">${distTiles}m</span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:4px">
          <span class="muted-text" style="margin:0;font-size:10px">${unlocked ? 'Siap Fast Travel' : 'Jelajahi untuk buka'}</span>
          <button type="button" class="px-btn px-btn-xs ${unlocked ? 'px-btn-accent' : ''}" ${unlocked ? '' : 'disabled'}>TELEPORT</button>
        </div>
      `;
      card.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).tagName === 'BUTTON') return;
        this.mapCenterX = w.x;
        this.mapCenterY = w.y;
        this.mapZoom = 2.6;
        this.mapPingPos = { x: w.x, y: w.y, until: Date.now() + 4000 };
        this.renderWorldMap();
      });
      card.querySelector('button')!.addEventListener('click', () => {
        this.network.send('world:fastTravel', { waystoneId: w.id }).then((res) => {
          if (res.ok) {
            this.audio.playSfx('levelup');
            const world = this.getWorld();
            if (world && typeof res.x === 'number' && typeof res.y === 'number') {
              world.snapSelfTo(res.x / 32, res.y / 32);
              world.vfx.spawnTeleportBeam(res.x / 32, res.y / 32);
            }
            this.toast(res.message, 'success');
            this.closeAllModals();
          } else {
            this.toast(res.error || 'Fast travel failed.', 'error');
          }
        });
      });
      container.appendChild(card);
    }
  }

  private _renderRoadmapSidebar(): void {
    const container = document.getElementById('roadmap-stages-list');
    const overview = this.hud.overviewMap;
    if (!container || !overview) return;

    const selfId = this.getState().selfPlayerId;
    const self = this.hud.latestSnapshot?.players.find((p) => p.id === selfId);
    const visited = new Set(self?.stats?.visitedBiomes || ['green_forest']);
    const sig = `${[...visited].sort().join(',')}|${this.mapFocusedBiome || ''}|${overview.bossShrines.length}`;
    if (sig === this.lastRoadmapSig && container.childElementCount > 0) return;
    this.lastRoadmapSig = sig;

    const stageMeta: Record<string, { num: number; lv: string; tip: string }> = {
      green_forest: { num: 1, lv: 'Lv.1–3', tip: 'Build starter Base, Campfire & Archer Tower. Slay Forest Guardian.' },
      snow_mountain: { num: 2, lv: 'Lv.3–5', tip: 'Follow NW road for Iron & Crystals. Watch freezing temp! Boss: Frost King.' },
      desert: { num: 3, lv: 'Lv.4–6', tip: 'Follow SW road to Oasis water & Gold Veins. Boss: Desert Colossus.' },
      dark_swamp: { num: 4, lv: 'Lv.6–8', tip: 'Follow SE road. Bring Healing Potions vs Poison. Boss: Swamp Abomination.' },
      ancient_dungeon: { num: 5, lv: 'Lv.8+', tip: 'Breach NE Citadel Gate, loot chests & slay Ancient Dragon for Dragonfire Blade!' }
    };

    container.innerHTML = '';
    for (const s of overview.bossShrines) {
      const meta = stageMeta[s.biome] || { num: 1, lv: 'Lv.1+', tip: '' };
      const isVisited = visited.has(s.biome);
      const card = document.createElement('div');
      card.className = `roadmap-card${isVisited ? ' visited' : ''}${this.mapFocusedBiome === s.biome ? ' focused' : ''}`;
      card.innerHTML = `
        <div class="roadmap-card-head">
          <span><span class="stage-num">${meta.num}</span><strong>${s.biome.replace(/_/g, ' ').toUpperCase()}</strong></span>
          <span class="stage-badge ${isVisited ? 'done' : ''}">${isVisited ? '✓ VISITED' : meta.lv}</span>
        </div>
        <div style="color:#fde047;margin-bottom:2px">☠ ${s.bossType.replace(/_/g, ' ')} • ${s.name}</div>
        <div class="muted-text" style="margin:0;font-size:10px">${meta.tip}</div>
      `;
      card.addEventListener('click', () => {
        this.mapFocusedBiome = s.biome;
        this.mapCenterX = s.x;
        this.mapCenterY = s.y;
        this.mapZoom = 2.4;
        this.mapPingPos = { x: s.x, y: s.y, until: Date.now() + 4500 };
        this.audio.playSfx('ui_click');
        this.renderWorldMap();
      });
      container.appendChild(card);
    }
  }

  // === CHARACTER STATS & 4-CLASS INTERACTIVE SKILL TREE ===
  renderCharacterStats(): void {
    const selfId = this.getState().selfPlayerId;
    const self = this.hud.latestSnapshot?.players.find((p) => p.id === selfId);
    const body = document.getElementById('character-stats-body')!;
    if (!self) {
      body.innerHTML = '<p class="muted-text">Enter a 3D world to inspect your character stats.</p>';
      return;
    }
    const items = this.network.catalog?.items || {};
    const cls = this.network.catalog?.classes?.[self.characterClass];

    const trees: Record<string, Array<{ tier: number; lv: number; name: string; desc: string }>> = {
      ranger: [
        { tier: 1, lv: 1, name: 'Swift Stride', desc: '+15% Movement Speed & agile scouting across biomes.' },
        { tier: 2, lv: 4, name: 'Hawkeye Volley', desc: 'Ranged bow precision & rapid kiting vs Boss AoE.' },
        { tier: 3, lv: 8, name: 'Wilderness Master', desc: 'Master Crit timing & seamless Forest-to-Dungeon raids.' }
      ],
      knight: [
        { tier: 1, lv: 1, name: 'Iron Bastion', desc: '+Max HP & strong melee poise against night raids.' },
        { tier: 2, lv: 4, name: 'Vanguard Cleave', desc: 'Heavy sword arcs with Crit hitstop & knock-pressure.' },
        { tier: 3, lv: 8, name: 'Dragonbane Aegis', desc: 'Frontline Boss tanking with Armor Shield aura.' }
      ],
      mage: [
        { tier: 1, lv: 1, name: 'Arcane Surge', desc: 'Expanded Stamina pool & bonus XP mastery.' },
        { tier: 2, lv: 4, name: 'Rune Resonance', desc: 'Synergizes with Magic, Frost & Tesla Towers.' },
        { tier: 3, lv: 8, name: 'Astral Ascension', desc: 'Rapid leveling & elemental crowd control.' }
      ],
      builder: [
        { tier: 1, lv: 1, name: 'Master Harvester', desc: 'Faster Wood/Stone/Ore gathering for quick bases.' },
        { tier: 2, lv: 4, name: 'Fortress Architect', desc: 'Reinforced Walls, Gates & 6-Tower killbox layouts.' },
        { tier: 3, lv: 8, name: 'Citadel Commander', desc: 'Self-sustaining Farm Plots, Chests & Boss defenses.' }
      ],
      samurai: [
        { tier: 1, lv: 1, name: 'Iaijutsu Focus', desc: '+16% Move Speed & +6 lethal katana slash damage.' },
        { tier: 2, lv: 4, name: 'Moonlit Gale', desc: 'High-tempo boss flanking & relentless crit pressure.' },
        { tier: 3, lv: 8, name: 'Shadow Shogun', desc: 'Master Mythril & Dragonfire arcs across night raids.' }
      ],
      paladin: [
        { tier: 1, lv: 1, name: 'Solar Vow', desc: '+45 Max HP & +4 innate Defense for frontline survival.' },
        { tier: 2, lv: 4, name: 'Aegis Bastion', desc: 'Holds choke points & absorbs Boss AoE slams cleanly.' },
        { tier: 3, lv: 8, name: 'Radiant Champion', desc: 'Unbreakable Obsidian-tier tanking for 4-player co-op.' }
      ],
      tamer: [
        { tier: 1, lv: 1, name: 'Wild Spirit Bond', desc: '+14% Speed & +25% XP across 1 km² exploration.' },
        { tier: 2, lv: 4, name: 'Pack Leader', desc: 'Tame Wolf Pups & Wild Steeds for rapid expedition hunts.' },
        { tier: 3, lv: 8, name: 'Feygrove Sovereign', desc: 'Commands apex companions across all 9 world regions.' }
      ],
      alchemist: [
        { tier: 1, lv: 1, name: 'Transmutation Craft', desc: '+4 Gather Power for rare ores, herbs, & dream relics.' },
        { tier: 2, lv: 4, name: 'Elixir Mastery', desc: 'Maximizes Antidote, Stamina Tonic & Rage Elixir sustain.' },
        { tier: 3, lv: 8, name: 'Chrono Citadel', desc: '+25% reinforced Base & Tower HP for late-game waves.' }
      ],
      engineer: [
        { tier: 1, lv: 1, name: 'Tower Overclock', desc: 'Nearby Defense Towers within 7.5m fire 20% faster!' },
        { tier: 2, lv: 4, name: 'Bastion Tinkerer', desc: '+35% Base HP & rapid Ore/Stone gathering for Lv.10 Towers.' },
        { tier: 3, lv: 8, name: 'Overclock Surge', desc: 'Blunderbuss shock blast + instant AoE Tower repairs [Space].' }
      ],
      necromancer: [
        { tier: 1, lv: 1, name: 'Soul Siphon', desc: '22% innate Lifesteal heals you on every combat hit.' },
        { tier: 2, lv: 4, name: 'Lich Resilience', desc: '+20 Max Stamina & rapid XP progression across dark biomes.' },
        { tier: 3, lv: 8, name: 'Soul Harvest', desc: 'AoE dark drain healing 35% of all damage dealt [Space].' }
      ],
      dragoon: [
        { tier: 1, lv: 1, name: 'Dragonscale Plate', desc: '+35 Max HP, +3 innate Defense & +6 Lance Attack.' },
        { tier: 2, lv: 4, name: 'Boss Slayer Vow', desc: 'Deals +25% bonus damage to all 5 Colossal World Bosses!' },
        { tier: 3, lv: 8, name: 'Dragon Dive', desc: 'Crimson dragonflame AoE (2.25x vs Bosses) + Burn [Space].' }
      ],
      valkyrie: [
        { tier: 1, lv: 1, name: 'Glacial Lance', desc: 'Every strike chills enemies with 35% Frost Slow!' },
        { tier: 2, lv: 4, name: 'Frostwind Stride', desc: '+15% Move Speed & +2 Defense for effortless kiting.' },
        { tier: 3, lv: 8, name: 'Glacial Tempest', desc: 'Freezing AoE storm locking enemies at 60% Deep Slow [Space].' }
      ]
    };
    const nodes = trees[self.characterClass] || trees.ranger;
    const clsAny = cls as ({ skillName?: string; skillDesc?: string; skillCdMs?: number } & typeof cls) | undefined;
    const heroEvoLabel =
      self.level >= 10
        ? '👑 MYTHIC CHAMPION (Lv.10+ Halo, Wings & Orbiting Motes Active!)'
        : self.level >= 5
        ? '⚡ VETERAN HERO (Lv.5+ Prestige Ring & Gilded Pauldrons • Next: Lv.10 Mythic Wings)'
        : '🌱 NOVICE HERO (Reach Lv.5 for Prestige Ring & Lv.10 for Mythic Halo + Wings!)';

    body.innerHTML = `
      <div class="form-grid">
        <div>
          <h3>IDENTITY</h3>
          <p>Name: <strong>${escapeHtml(self.name)}</strong></p>
          <p>Class: <strong>${escapeHtml(cls?.name || self.characterClass)}</strong><br/><span class="muted-text">${escapeHtml(cls?.bonus || '')}</span></p>
          <p>Level: <strong>${self.level}</strong> (XP ${self.xp}/${self.xpNeeded})</p>
          <p>Biome: <strong>${self.biome.replace(/_/g, ' ')}</strong></p>
        </div>
        <div>
          <h3>COMBAT &amp; PROGRESS</h3>
          <p>Max HP: <strong>${self.maxHp}</strong> • Defense: <strong>${self.defense}</strong></p>
          <p>Weapon: <strong>${self.equipment?.weapon ? items[self.equipment.weapon]?.name : 'Fists'}</strong></p>
          <p>Armor: <strong>${self.equipment?.armor ? items[self.equipment.armor]?.name : 'None'}</strong></p>
          <p>Kills: <strong>${self.stats?.kills || 0}</strong> • Bosses: <strong>${self.stats?.bossesKilled || 0}</strong></p>
          <p>Built: <strong>${self.stats?.built || 0}</strong> • Biomes: <strong>${(self.stats?.visitedBiomes || []).length}/5</strong></p>
        </div>
      </div>
      <div class="hero-sig-skill-box">
        <div><strong>⚡ SIGNATURE ACTIVE SKILL [<kbd>SPACE</kbd>]:</strong> <span style="color:#fde047">${clsAny?.skillName || 'Hero Skill'}</span> (${Math.round((clsAny?.skillCdMs || 11000) / 1000)}s CD)</div>
        <div class="muted-text" style="margin:2px 0 4px">${clsAny?.skillDesc || 'Press Space in combat to unleash your class ultimate!'}</div>
        <div style="color:#7dd3fc;font-size:11px">${heroEvoLabel}</div>
      </div>
      <div class="skill-tree-wrap">
        <h3>✦ CLASS SKILL TREE (${(cls?.name || self.characterClass).toUpperCase()})</h3>
        <div class="skill-tree-grid">
          ${nodes.map((n) => {
            const unlocked = self.level >= n.lv;
            return `
              <div class="skill-node${unlocked ? ' unlocked' : ''}">
                <div class="skill-node-tier">TIER ${n.tier} • ${unlocked ? '✓ UNLOCKED' : `LOCKED (LV.${n.lv})`}</div>
                <div class="skill-node-name">${n.name}</div>
                <div class="skill-node-desc">${n.desc}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // === NPC GUIDE DIALOG (WITH PIXEL PORTRAIT & INTERACTIVE CHOICES) ===
  openGuideDialog(topic = 'intro'): void {
    const scripts: Record<string, { speaker: string; text: string; choices: Array<{ label: string; action: () => void }> }> = {
      intro: {
        speaker: '🧙 ELDER RANGER GUIDE',
        text: 'Selamat datang di Pixel Wilderness! Sebelum malam tiba, kumpulkan Kayu & Batu, buat Campfire + Archer Tower, lalu telusuri jalan batu menuju 5 Boss Shrine.',
        choices: [
          { label: '▶ Tips Bertahan Hidup Malam Pertama', action: () => this.openGuideDialog('night') },
          { label: '▶ Cara Kalahkan 5 Boss & Dapat Dragon Blade', action: () => this.openGuideDialog('boss') },
          { label: '🛒 Buka Toko Perlengkapan [T]', action: () => this.openModal('panel-shop') },
          { label: '🗺 Buka Peta Roadmap [M]', action: () => this.openModal('panel-map') },
          { label: '🛡 Buka Skill Tree & Status [P]', action: () => this.openModal('panel-character') }
        ]
      },
      night: {
        speaker: '🧙 ELDER RANGER — SURVIVAL',
        text: 'Perhatikan bar Siang/Malam di kanan atas! Bangun Campfire untuk kehangatan, pagar kayu/batu, dan minimal 2 Tower (Archer + Ice/Fire). Tekan [F] untuk makan cepat, [X] untuk Healing Potion, & [H] untuk Mount.',
        choices: [
          { label: '🏰 Buka Menu Build & 6 Tower [B]', action: () => this.openModal('panel-building') },
          { label: '← Kembali ke Topik Utama', action: () => this.openGuideDialog('intro') }
        ]
      },
      boss: {
        speaker: '🧙 ELDER RANGER — BOSS RAID',
        text: 'Ikuti penunjuk kompas (◆) di atas layar! Urutan terbaik: 1) Forest Guardian → 2) Frost King (Salju) → 3) Desert Colossus (Gurun) → 4) Swamp Abomination (Rawa) → 5) Ancient Dragon di Dungeon!',
        choices: [
          { label: '📜 Cek Quest Aktif [Q]', action: () => this.openModal('panel-quests') },
          { label: '← Kembali ke Topik Utama', action: () => this.openGuideDialog('intro') }
        ]
      }
    };
    const data = scripts[topic] || scripts.intro;
    document.getElementById('dialog-speaker')!.textContent = data.speaker;
    document.getElementById('dialog-text')!.textContent = data.text;
    const choicesEl = document.getElementById('dialog-choices')!;
    choicesEl.innerHTML = '';
    for (const ch of data.choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'px-btn dialog-choice-btn';
      btn.textContent = ch.label;
      btn.addEventListener('click', () => {
        this.audio.playSfx('ui_click');
        ch.action();
      });
      choicesEl.appendChild(btn);
    }
    this._drawGuidePortrait();
  }

  private _drawGuidePortrait(): void {
    const cv = document.getElementById('dialog-portrait') as HTMLCanvasElement | null;
    if (!cv) return;
    const c = cv.getContext('2d');
    if (!c) return;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, cv.width, cv.height);

    const guideFile = this.getWorld()?.assets.manifest?.portraits?.elder_guide;
    if (guideFile) {
      const img = new Image();
      img.onload = () => {
        c.clearRect(0, 0, cv.width, cv.height);
        c.fillStyle = '#0f2342';
        c.fillRect(0, 0, cv.width, cv.height);
        c.drawImage(img, 0, 0, cv.width, cv.height);
      };
      img.src = `/assets/portraits/${guideFile}`;
      return;
    }

    c.save();
    c.scale(cv.width / 64, cv.height / 64);
    const px = (x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    px(14, 38, 36, 24, '#1e3a5f'); px(14, 38, 36, 4, '#38bdf8');
    px(18, 16, 28, 22, '#f4c7a1');
    px(22, 24, 4, 4, '#0f172a'); px(38, 24, 4, 4, '#0f172a');
    px(23, 25, 1, 1, '#ffffff'); px(39, 25, 1, 1, '#ffffff');
    // Wise silver beard & wizard/ranger hood
    px(20, 32, 24, 10, '#e2e8f0'); px(24, 42, 16, 6, '#cbd5e1');
    px(12, 12, 40, 7, '#0f294a'); px(18, 5, 28, 8, '#1d4ed8'); px(26, 2, 12, 4, '#fbbf24');
    c.restore();
  }

  // === #16 DEDICATED DEATH & RESPAWN COUNTDOWN SCREEN ===
  public showDeathScreen(cause: string): void {
    this.lastDeathCause = cause || 'Slain in the Wilderness';
    this.logJournalEvent('DEFEAT', `Defeated by ${this.lastDeathCause}`);
    const causeEl = document.getElementById('death-cause-text');
    const secEl = document.getElementById('death-cd-sec');
    const barEl = document.getElementById('death-cd-bar');
    const respawnBtn = document.getElementById('btn-death-respawn') as HTMLButtonElement | null;

    if (causeEl) causeEl.textContent = `Cause of Death: ${this.lastDeathCause}`;
    if (respawnBtn) respawnBtn.disabled = true;

    if (this.deathCountdownTimer !== null) {
      window.clearInterval(this.deathCountdownTimer);
      this.deathCountdownTimer = null;
    }

    const totalMs = 3500;
    const startedAt = Date.now();
    const tick = () => {
      const elapsed = Date.now() - startedAt;
      const remMs = Math.max(0, totalMs - elapsed);
      if (secEl) secEl.textContent = remMs > 0 ? `${(remMs / 1000).toFixed(1)}s` : 'READY!';
      if (barEl) barEl.style.width = `${Math.round((remMs / totalMs) * 100)}%`;
      if (remMs <= 0) {
        if (respawnBtn) respawnBtn.disabled = false;
        if (this.deathCountdownTimer !== null) {
          window.clearInterval(this.deathCountdownTimer);
          this.deathCountdownTimer = null;
        }
      }
    };
    tick();
    this.deathCountdownTimer = window.setInterval(tick, 100);
    this.openModal('panel-death-screen');
  }

  public hideDeathScreen(): void {
    if (this.deathCountdownTimer !== null) {
      window.clearInterval(this.deathCountdownTimer);
      this.deathCountdownTimer = null;
    }
    const el = document.getElementById('panel-death-screen');
    if (el && !el.classList.contains('hidden')) {
      this.closeAllModals();
    }
  }

  public getLastDeathCause(): string {
    return this.lastDeathCause;
  }

  // === #17 VICTORY / DEFEAT / GAME OVER & RESPAWN MODAL ===
  showMatchResult(outcome: 'victory' | 'defeat', subtitle: string): void {
    const selfId = this.getState().selfPlayerId;
    const self = this.hud.latestSnapshot?.players.find((p) => p.id === selfId);
    const day = this.hud.latestSnapshot?.survival?.dayNumber || 1;
    const kills = self?.stats?.kills || 0;
    const bosses = self?.stats?.bossesKilled || 0;
    const built = self?.stats?.built || 0;
    const biomes = (self?.stats?.visitedBiomes || ['green_forest']).length;
    const score = (self?.level || 1) * 120 + kills * 25 + bosses * 450 + built * 15 + day * 50;
    const elapsedSec = Math.max(1, Math.floor((Date.now() - this.sessionStartMs) / 1000));
    const durStr = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(elapsedSec % 60).padStart(2, '0')}`;
    const stars = outcome === 'victory' ? 3 : Math.min(3, Math.max(1, Math.floor((kills + bosses * 5 + day) / 6)));
    const rank = outcome === 'victory' || score >= 1800 ? 'S' : score >= 950 ? 'A' : score >= 450 ? 'B' : 'C';

    this.logJournalEvent(outcome === 'victory' ? 'VICTORY' : 'DEFEAT', subtitle);

    const rankEl = document.getElementById('result-rank');
    if (rankEl) {
      rankEl.textContent = rank;
      rankEl.className = `result-rank-badge rank-${rank.toLowerCase()}`;
    }
    document.getElementById('result-title')!.textContent = outcome === 'victory' ? `🏆 ${subtitle}` : `☠ MATCH SUMMARY`;
    document.getElementById('result-stars')!.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    const causeEl = document.getElementById('result-cause');
    if (causeEl) causeEl.textContent = outcome === 'defeat' ? `Cause of Death: ${subtitle}` : `Achievement Unlocked • Final Score: ${score.toLocaleString()}`;

    document.getElementById('result-body')!.innerHTML = `
      <div class="result-stat-card"><span>SURVIVAL TIME</span><strong>${durStr}</strong></div>
      <div class="result-stat-card"><span>DAYS SURVIVED</span><strong>DAY ${day}</strong></div>
      <div class="result-stat-card"><span>MONSTERS SLAIN</span><strong>${kills}</strong></div>
      <div class="result-stat-card"><span>BOSSES SLAIN</span><strong>${bosses} / 5</strong></div>
      <div class="result-stat-card"><span>BASE BUILT</span><strong>${built}</strong></div>
      <div class="result-stat-card"><span>FINAL SCORE</span><strong style="color:#fde047">${score.toLocaleString()}</strong></div>
      <div class="result-stat-card"><span>BIOMES</span><strong>${biomes} / 5</strong></div>
      <div class="result-stat-card"><span>HERO LEVEL</span><strong>LV ${self?.level || 1}</strong></div>
    `;

    document.getElementById('btn-result-respawn')?.classList.toggle('hidden', outcome !== 'defeat');
    document.getElementById('btn-result-load')?.classList.toggle('hidden', outcome !== 'defeat');
    document.getElementById('btn-result-continue')?.classList.toggle('hidden', outcome === 'defeat');
    this.openModal('panel-result');
  }

  // === SURVIVAL JOURNAL ([J]): DAILY RECORDS, DISCOVERED AREAS, BESTIARY, RECIPES ===
  public resetSessionClock(): void {
    this.sessionStartMs = Date.now();
    this.journalLog = [{ day: 1, time: '06:00', tag: 'START', text: 'Survival Protocol initiated — Shelter deployed.' }];
  }

  public logJournalEvent(tag: string, text: string): void {
    const s = this.hud.latestSnapshot?.survival;
    this.journalLog.unshift({
      day: s?.dayNumber || 1,
      time: s?.timeLabel || '06:00',
      tag,
      text
    });
    if (this.journalLog.length > 60) this.journalLog.pop();
  }

  public setJournalTab(tab: 'history' | 'locations' | 'bestiary' | 'recipes'): void {
    this.activeJournalTab = tab;
    document.querySelectorAll<HTMLElement>('[data-journal-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.journalTab === tab);
    });
    this.renderJournal();
  }

  public renderJournal(): void {
    const body = document.getElementById('journal-body');
    if (!body) return;
    const catalog = this.network.catalog;
    const selfId = this.getState().selfPlayerId;
    const self = this.hud.latestSnapshot?.players.find((p) => p.id === selfId);

    if (this.activeJournalTab === 'history') {
      const rows = this.journalLog.length
        ? this.journalLog
            .map((e) => `<div class="journal-entry"><span class="journal-tag">DAY ${e.day} • ${escapeHtml(e.time)} • ${escapeHtml(e.tag)}</span><div>${escapeHtml(e.text)}</div></div>`)
            .join('')
        : '<p class="muted-text">Belum ada catatan perjalanan. Jelajahi dunia untuk merekam riwayat survival!</p>';
      body.innerHTML = `<div class="journal-list">${rows}</div>`;
      return;
    }

    if (this.activeJournalTab === 'locations') {
      const visited = new Set(self?.stats?.visitedBiomes || ['green_forest']);
      const discoveredWs = new Set(self?.stats?.discoveredWaystones || ['shelter_center']);
      const biomes = Object.values(catalog?.biomes || {});
      const waystones = this.hud.overviewMap?.waystones || [];
      body.innerHTML = `
        <h3 style="margin:0 0 6px">5 MAIN BIOMES (${visited.size}/${biomes.length} Discovered)</h3>
        <div class="journal-grid">
          ${biomes.map((b) => {
            const ok = visited.has(b.id);
            return `<div class="journal-card${ok ? ' unlocked' : ''}"><strong>${ok ? '✓' : '🔒'} ${b.name}</strong><div class="muted-text" style="font-size:10px">${b.description}</div></div>`;
          }).join('')}
        </div>
        <h3 style="margin:10px 0 6px">WAYSTONES &amp; REGIONS (${discoveredWs.size}/${waystones.length || 9})</h3>
        <div class="journal-grid">
          ${waystones.map((w) => {
            const ok = discoveredWs.has(w.id);
            return `<div class="journal-card${ok ? ' unlocked' : ''}"><strong>${ok ? '🌀' : '🔒'} ${w.name}</strong><div class="muted-text" style="font-size:10px">Coord: ${Math.round(w.x / 32)}, ${Math.round(w.y / 32)}</div></div>`;
          }).join('')}
        </div>
      `;
      return;
    }

    if (this.activeJournalTab === 'bestiary') {
      const monsters = Object.values(catalog?.monsters || {});
      const portraits = this.getWorld()?.assets.manifest?.portraits || {};
      body.innerHTML = `
        <p class="muted-text" style="margin:0 0 8px">Total ${monsters.length} Spesies Satwa Liar, Monster &amp; 5 Boss Kolosal:</p>
        <div class="journal-grid">
          ${monsters.map((m) => {
            const pFile = portraits[m.id];
            return `
              <div class="journal-card${m.isBoss ? ' boss' : ' unlocked'}">
                <div class="journal-boss-row">
                  ${pFile ? `<img src="/assets/portraits/${pFile}" alt="${escapeHtml(m.name)}" class="journal-boss-portrait" />` : ''}
                  <div>
                    <strong>${m.isBoss ? '☠ BOSS: ' : ''}${escapeHtml(m.name)}</strong>
                    <div class="muted-text" style="font-size:10px">HP: ${m.maxHp} • Biome: ${escapeHtml(m.biome.replace(/_/g, ' '))}</div>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
      return;
    }

    const recipes = catalog?.recipes || [];
    const items = catalog?.items || {};
    body.innerHTML = `
      <p class="muted-text" style="margin:0 0 8px">Total ${recipes.length} Resep Survival &amp; Tower Defense:</p>
      <div class="journal-grid">
        ${recipes.map((r) => `
          <div class="journal-card unlocked">
            <strong>${items[r.outputItem]?.name || r.outputItem}</strong>
            <div class="muted-text" style="font-size:10px">${Object.entries(r.ingredients).map(([k, v]) => `${items[k]?.name || k} ×${v}`).join(', ')}</div>
          </div>
        `).join('')}
      </div>
    `;
  }

  // === LIVE SURVIVAL LEADERBOARD ===
  public async renderLeaderboard(): Promise<void> {
    const body = document.getElementById('leaderboard-body');
    if (!body) return;
    body.innerHTML = '<p class="muted-text">Memuat papan skor survival...</p>';
    try {
      const res = await this.network.send('world:leaderboard', {});
      const entries = (res.entries || []) as Array<{ name: string; characterClass: string; level: number; kills: number; bosses: number; day: number; score: number }>;
      if (!entries.length) {
        body.innerHTML = '<p class="muted-text">Masuk ke dalam dunia 3D untuk melihat peringkat skor survival aktif!</p>';
        return;
      }
      body.innerHTML = entries
        .map((e, i) => `
          <div class="lb-row${i === 0 ? ' top1' : ''}">
            <span class="lb-rank">#${i + 1}</span>
            <div class="lb-info">
              <strong>${escapeHtml(e.name)}</strong> <span class="muted-text">(${escapeHtml(e.characterClass)} • Lv.${e.level})</span>
              <div class="muted-text" style="font-size:10px">Day ${e.day} • Kills ${e.kills} • Bosses ${e.bosses}</div>
            </div>
            <strong class="lb-score">${e.score.toLocaleString()}</strong>
          </div>
        `)
        .join('');
    } catch {
      body.innerHTML = '<p class="muted-text">Leaderboard tersedia saat sedang berada di dalam sesi permainan.</p>';
    }
  }

  // === SAVE SLOTS MANAGER (3 LOCAL BOOKMARKS + SQLITE WORLDS) ===
  public async renderSaveSlots(onLoadWorld: (worldId: number, name: string) => void): Promise<void> {
    const list = document.getElementById('save-slots-list');
    if (!list) return;
    list.innerHTML = '<p class="muted-text">Memuat Save Slots...</p>';

    let serverWorlds: Array<{ id: number; name: string; seed: number; day_number: number; difficulty?: string }> = [];
    try {
      serverWorlds = await this.network.fetchWorlds();
    } catch {}

    let localSlots: Array<{ worldId: number; name: string; seed: number; day: number; savedAt: string } | null> = [null, null, null];
    try {
      const raw = localStorage.getItem('pw_save_slots_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) localSlots = [parsed[0] || null, parsed[1] || null, parsed[2] || null];
      }
    } catch {}

    const persistSlots = () => {
      try { localStorage.setItem('pw_save_slots_v1', JSON.stringify(localSlots)); } catch {}
    };

    const curRoom = this.network.currentRoom;
    const curDay = this.hud.latestSnapshot?.survival?.dayNumber || 1;

    list.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const slot = localSlots[i];
      const card = document.createElement('div');
      card.className = 'save-slot-card';
      card.innerHTML = `
        <div>
          <strong>SLOT ${i + 1}: ${slot ? escapeHtml(slot.name) : 'Empty Slot'}</strong>
          <div class="muted-text" style="font-size:10px">${slot ? `Day ${Number(slot.day) || 1} • Seed ${escapeHtml(String(slot.seed ?? ''))} • ${escapeHtml(slot.savedAt)}` : 'Klik SAVE saat bermain untuk menyimpan bookmark ke slot ini.'}</div>
        </div>
        <div class="inline-btns">
          ${curRoom ? `<button type="button" class="px-btn px-btn-accent px-btn-xs" data-slot-save="${i}">💾 SAVE</button>` : ''}
          ${slot ? `<button type="button" class="px-btn px-btn-primary px-btn-xs" data-slot-load="${i}">▶ LOAD</button>` : ''}
          ${slot ? `<button type="button" class="px-btn px-btn-danger px-btn-xs" data-slot-del="${i}">✖</button>` : ''}
        </div>
      `;
      card.querySelector(`[data-slot-save="${i}"]`)?.addEventListener('click', async () => {
        if (!curRoom) return;
        await this.network.send('game:save');
        localSlots[i] = {
          worldId: curRoom.worldId,
          name: curRoom.worldName || curRoom.name,
          seed: curRoom.seed,
          day: curDay,
          savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };
        persistSlots();
        this.audio.playSfx('build');
        this.toast(`Saved to Slot ${i + 1}!`, 'success');
        this.renderSaveSlots(onLoadWorld);
      });
      card.querySelector(`[data-slot-load="${i}"]`)?.addEventListener('click', () => {
        if (slot) onLoadWorld(slot.worldId, slot.name);
      });
      card.querySelector(`[data-slot-del="${i}"]`)?.addEventListener('click', () => {
        localSlots[i] = null;
        persistSlots();
        this.renderSaveSlots(onLoadWorld);
      });
      list.appendChild(card);
    }

    if (serverWorlds.length > 0) {
      const hdr = document.createElement('div');
      hdr.className = 'muted-text';
      hdr.style.margin = '10px 0 4px';
      hdr.textContent = `SQLite Server Worlds (${serverWorlds.length}):`;
      list.appendChild(hdr);
      for (const w of serverWorlds.slice(0, 6)) {
        const row = document.createElement('div');
        row.className = 'save-slot-card';
        row.innerHTML = `
          <div><strong>🌍 ${escapeHtml(w.name)}</strong><div class="muted-text" style="font-size:10px">Day ${w.day_number} • Seed ${w.seed} • ${escapeHtml(w.difficulty || 'normal').toUpperCase()}</div></div>
          <button type="button" class="px-btn px-btn-primary px-btn-xs">▶ LOAD</button>
        `;
        row.querySelector('button')!.addEventListener('click', () => onLoadWorld(w.id, w.name));
        list.appendChild(row);
      }
    }
  }
}
