import { BIOME_COLORS, RARITY_COLORS, WORLD_PIXEL_SIZE } from '../core/constants.ts';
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
import type { HUD3D } from './HUD3D.ts';

/**
 * Modular In-Game Panels: Inventory (Drag & Drop + Equipment), Crafting,
 * 3D Building & 6-Tower Palette, Structure Inspector + Storage Chest,
 * Quests & Achievements, Full World Map, Character Overview, and Chat.
 */
export class Panels3D {
  private dragFromIndex: number | null = null;
  private invRarityFilter = 'all';
  private activeCraftCat = 'all';
  private activeShopTab: 'buy' | 'sell' = 'buy';
  private activeQuestTab = 'quests';
  public inspectingUid: string | null = null;

  // Full-Screen Interactive World Roadmap state (zoom, pan, stage ping)
  private mapZoom = 1.0;
  private mapCenterX = WORLD_PIXEL_SIZE / 2;
  private mapCenterY = WORLD_PIXEL_SIZE / 2;
  private mapShowRoute = true;
  private mapDragging = false;
  private mapDragStartX = 0;
  private mapDragStartY = 0;
  private mapDragOrigCX = WORLD_PIXEL_SIZE / 2;
  private mapDragOrigCY = WORLD_PIXEL_SIZE / 2;
  private mapFocusedBiome: string | null = null;
  private mapPingPos: { x: number; y: number; until: number } | null = null;
  private lastRoadmapSig = '';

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
  }

  private _initFullScreenMapControls(): void {
    const canvas = document.getElementById('worldmap-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;

    document.getElementById('btn-map-zoom-in')?.addEventListener('click', () => {
      this.mapZoom = Math.min(4.5, this.mapZoom * 1.35);
      this.renderWorldMap();
    });
    document.getElementById('btn-map-zoom-out')?.addEventListener('click', () => {
      this.mapZoom = Math.max(1.0, this.mapZoom / 1.35);
      if (this.mapZoom <= 1.02) {
        this.mapZoom = 1.0;
        this.mapCenterX = WORLD_PIXEL_SIZE / 2;
        this.mapCenterY = WORLD_PIXEL_SIZE / 2;
      }
      this.renderWorldMap();
    });
    document.getElementById('btn-map-reset')?.addEventListener('click', () => {
      this.mapZoom = 1.0;
      this.mapCenterX = WORLD_PIXEL_SIZE / 2;
      this.mapCenterY = WORLD_PIXEL_SIZE / 2;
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

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
      this.mapZoom = Math.max(1.0, Math.min(4.5, this.mapZoom * factor));
      if (this.mapZoom <= 1.02) {
        this.mapZoom = 1.0;
        this.mapCenterX = WORLD_PIXEL_SIZE / 2;
        this.mapCenterY = WORLD_PIXEL_SIZE / 2;
      }
      this.renderWorldMap();
    }, { passive: false });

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
      if (this.mapDragging) {
        const rect = canvas.getBoundingClientRect();
        const span = WORLD_PIXEL_SIZE / this.mapZoom;
        const scale = span / Math.max(1, Math.min(rect.width, rect.height));
        this.mapCenterX = Math.max(0, Math.min(WORLD_PIXEL_SIZE, this.mapDragOrigCX - (e.clientX - this.mapDragStartX) * scale));
        this.mapCenterY = Math.max(0, Math.min(WORLD_PIXEL_SIZE, this.mapDragOrigCY - (e.clientY - this.mapDragStartY) * scale));
        this.renderWorldMap();
      } else if (e.target === canvas) {
        const rect = canvas.getBoundingClientRect();
        const { ox, oy, drawSize } = this._mapProjection(canvas);
        const cx = ((e.clientX - rect.left) / rect.width) * canvas.width;
        const cy = ((e.clientY - rect.top) / rect.height) * canvas.height;
        const span = WORLD_PIXEL_SIZE / this.mapZoom;
        const wx = this.mapCenterX - span / 2 + ((cx - ox) / drawSize) * span;
        const wy = this.mapCenterY - span / 2 + ((cy - oy) / drawSize) * span;
        const tx = Math.max(0, Math.min(159, Math.floor(wx / 32)));
        const ty = Math.max(0, Math.min(159, Math.floor(wy / 32)));
        const bar = document.getElementById('worldmap-coords-bar');
        if (bar) bar.textContent = `Cursor: X:${tx} Z:${ty} • Zoom: ${this.mapZoom.toFixed(1)}× • Scroll: Zoom • Drag: Pan`;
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

  // === INVENTORY & EQUIPMENT ===
  renderInventory(): void {
    const { inventory, equipment } = this.getState();
    const items = this.network.catalog?.items || {};
    const icons = this.getIcons();

    const eqWrap = document.getElementById('equip-slots')!;
    eqWrap.innerHTML = '';
    for (const slotName of ['weapon', 'armor', 'tool'] as const) {
      const itemId = equipment[slotName];
      const def = itemId ? items[itemId] : null;
      const row = document.createElement('div');
      row.className = 'equip-row';

      const box = document.createElement('div');
      box.className = 'slot-box';
      box.innerHTML = itemId && icons[itemId]
        ? `<img src="${icons[itemId]}" alt="${itemId}"/>`
        : `<span class="slot-key">${slotName[0].toUpperCase()}</span>`;
      box.addEventListener('click', () => {
        if (itemId) {
          this.network.send('inventory:unequip', { equipSlot: slotName }).then((res) => {
            if (res.ok) this.toast(res.message, 'info');
            else this.toast(res.error, 'error');
          });
        }
      });
      box.addEventListener('mouseenter', () => { if (def) this._showTooltip(def); });

      const lbl = document.createElement('div');
      lbl.innerHTML = `<strong style="text-transform:uppercase">${slotName}</strong><br/><span style="color:${def ? RARITY_COLORS[def.rarity] : '#64748b'}">${def ? def.name : 'Empty'}</span>`;
      row.append(box, lbl);
      eqWrap.appendChild(row);
    }

    // Rarity filter pills above Backpack Grid
    const filterRow = document.getElementById('inv-rarity-filters');
    if (filterRow) {
      filterRow.innerHTML = '';
      for (const r of ['all', 'common', 'uncommon', 'rare', 'epic', 'legendary']) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `rarity-pill${this.invRarityFilter === r ? ' active' : ''}`;
        b.textContent = r === 'all' ? 'ALL' : r.slice(0, 3).toUpperCase();
        b.title = `Filter: ${r.toUpperCase()}`;
        b.addEventListener('click', () => {
          this.invRarityFilter = r;
          this.audio.playSfx('ui_click');
          this.renderInventory();
        });
        filterRow.appendChild(b);
      }
    }

    const grid = document.getElementById('inventory-grid')!;
    grid.innerHTML = '';
    const slots = inventory?.slots || new Array(24).fill(null);

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const def = slot ? items[slot.itemId] : null;
      const cell = document.createElement('div');
      const matchesFilter = this.invRarityFilter === 'all' || (def && def.rarity.toLowerCase() === this.invRarityFilter);
      cell.className = `slot-box${def?.rarity ? ` rarity-${def.rarity.toLowerCase()}` : ''}${!matchesFilter && slot ? ' dimmed' : ''}`;
      cell.draggable = Boolean(slot);
      if (i < 8) cell.innerHTML = `<span class="slot-key">${i + 1}</span>`;

      if (slot && def) {
        if (icons[slot.itemId]) cell.innerHTML += `<img src="${icons[slot.itemId]}" alt="${slot.itemId}"/>`;
        if (slot.quantity > 1) cell.innerHTML += `<span class="slot-qty">${slot.quantity}</span>`;
        cell.style.borderColor = RARITY_COLORS[def.rarity] || '#3b4a66';
        cell.addEventListener('mouseenter', () => this._showTooltip(def));
        cell.addEventListener('click', () => {
          this._burstSlotVfx(cell);
          this.useSlot(i);
        });
      }

      cell.addEventListener('dragstart', () => {
        this.dragFromIndex = i;
        this._burstSlotVfx(cell);
      });
      cell.addEventListener('dragover', (e) => e.preventDefault());
      cell.addEventListener('drop', (e) => {
        e.preventDefault();
        if (this.dragFromIndex !== null && this.dragFromIndex !== i) {
          this._burstSlotVfx(cell);
          this.network.send('inventory:move', { fromIndex: this.dragFromIndex, toIndex: i });
          this.audio.playSfx('ui_click');
        }
        this.dragFromIndex = null;
      });
      grid.appendChild(cell);
    }
  }

  private _burstSlotVfx(slotEl: HTMLElement): void {
    slotEl.classList.remove('slot-pop');
    void slotEl.offsetWidth;
    slotEl.classList.add('slot-pop');
    const dirs: Array<[number, number]> = [[-14, -14], [14, -14], [-14, 14], [14, 14]];
    for (const [dx, dy] of dirs) {
      const sp = document.createElement('span');
      sp.className = 'slot-spark';
      sp.style.left = '21px';
      sp.style.top = '21px';
      sp.style.setProperty('--sx', `${dx}px`);
      sp.style.setProperty('--sy', `${dy}px`);
      slotEl.appendChild(sp);
      window.setTimeout(() => sp.remove(), 360);
    }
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
        const selfId = this.getState().selfPlayerId;
        const p = selfId != null ? this.getWorld()?.players.get(selfId)?.root.position : null;
        if (p) this.getWorld()?.vfx.spawnShieldBubble(p.x, p.z);
      }
      if (res.message) this.toast(res.message, 'success');
    });
  }

  private _showTooltip(def: ItemDef): void {
    const tip = document.getElementById('item-tooltip')!;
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
    if (def.hpRestore) extras.push(`Heal: +${def.hpRestore}`);

    const cmpNote = eq ? `<div style="font-size:10px;color:#7dd3fc;margin-top:2px">Banding vs Equipped: ${eq.name}</div>` : '';
    tip.innerHTML = `
      <strong style="color:${RARITY_COLORS[def.rarity] || '#fff'}">${def.name}</strong>
      <span style="color:#94a3b8;font-size:10px">[${def.rarity.toUpperCase()} ${def.category.toUpperCase()}]</span>
      <div style="margin:4px 0;color:#cbd5e1">${def.description}</div>
      ${extras.length ? `<div style="color:#fde047">${extras.join(' • ')}</div>` : ''}
      ${cmpNote}
    `;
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
          return `<span class="ing-tag ${have >= req ? 'ing-ok' : 'ing-miss'}">${catalog.items[k]?.name || k} ${have}/${req}</span>`;
        })
        .join('');

      const row = document.createElement('div');
      row.className = 'recipe-row';
      let craftQty = 1;
      const maxCraftable = Math.max(
        1,
        Math.min(
          10,
          ...Object.entries(r.ingredients).map(([k, req]) => Math.floor(countOwned(k) / Math.max(1, req)))
        )
      );
      row.innerHTML = `
        <div class="recipe-left">
          ${icons[out.id] ? `<img src="${icons[out.id]}" alt="${out.id}"/>` : ''}
          <div>
            <div><strong>${out.name}</strong> ${r.outputQty > 1 ? `x${r.outputQty}` : ''}</div>
            <div style="margin-top:2px">${ingHtml}</div>
          </div>
        </div>
        <div class="stepper-row">
          <div class="stepper-box" title="Quantity Stepper">
            <button type="button" class="stepper-btn" data-step="-1">−</button>
            <span class="stepper-val">1</span>
            <button type="button" class="stepper-btn" data-step="1">+</button>
          </div>
          <button type="button" class="px-btn px-btn-sm craft-go-btn ${canCraft ? 'px-btn-primary' : ''}" ${canCraft ? '' : 'disabled'}>CRAFT</button>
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

  // === WILDERNESS MERCHANT SHOP (+ TOKO & QUANTITY STEPPER) ===
  renderShop(): void {
    const catalog = this.network.catalog;
    const list = document.getElementById('shop-list');
    const goldBadge = document.getElementById('shop-gold-balance');
    if (!catalog || !list) return;

    const icons = this.getIcons();
    const slots = this.getState().inventory?.slots || [];
    const countOwned = (id: string) => slots.reduce((sum, s) => sum + (s && s.itemId === id ? s.quantity : 0), 0);
    const goldOwned = countOwned('gold_ore');
    if (goldBadge) goldBadge.textContent = `🪙 ${goldOwned} Gold Ore`;

    const buyOffers: Array<{ itemId: string; price: number }> = [
      { itemId: 'healing_potion', price: 2 },
      { itemId: 'cooked_meat', price: 1 },
      { itemId: 'water_flask', price: 1 },
      { itemId: 'iron_ore', price: 2 },
      { itemId: 'crystal', price: 4 },
      { itemId: 'iron_sword', price: 6 },
      { itemId: 'iron_armor', price: 8 },
      { itemId: 'boss_summon_orb', price: 10 }
    ];
    const sellOffers: Array<{ itemId: string; per: number; gold: number }> = [
      { itemId: 'wood', per: 5, gold: 1 },
      { itemId: 'stone', per: 5, gold: 1 },
      { itemId: 'slime_gel', per: 2, gold: 1 },
      { itemId: 'iron_ore', per: 2, gold: 1 },
      { itemId: 'crystal', per: 1, gold: 2 }
    ];

    list.innerHTML = '';
    if (this.activeShopTab === 'buy') {
      for (const offer of buyOffers) {
        const def = catalog.items[offer.itemId];
        if (!def) continue;
        let qty = 1;
        const row = document.createElement('div');
        row.className = 'recipe-row';
        const renderRowState = () => {
          const total = offer.price * qty;
          const ok = goldOwned >= total;
          const btn = row.querySelector<HTMLButtonElement>('.shop-act-btn')!;
          const priceEl = row.querySelector('.shop-price-txt')!;
          priceEl.innerHTML = `<span class="ing-tag ${ok ? 'ing-ok' : 'ing-miss'}">🪙 ${total} Gold Ore</span> <span class="muted-text">(Owned: ${countOwned(offer.itemId)})</span>`;
          btn.disabled = !ok;
          btn.className = `px-btn px-btn-sm shop-act-btn ${ok ? 'px-btn-primary' : ''}`;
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
        row.querySelector('.shop-act-btn')!.addEventListener('click', () => {
          this.network.send('shop:trade', { mode: 'buy', itemId: offer.itemId, qty }).then((res) => {
            if (res.ok) {
              this.audio.playSfx('loot');
              this.toast(res.message, 'success');
              this.renderShop();
            } else {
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
        const row = document.createElement('div');
        row.className = 'recipe-row';
        const renderRowState = () => {
          const need = offer.per * qty;
          const gain = offer.gold * qty;
          const ok = owned >= need;
          const btn = row.querySelector<HTMLButtonElement>('.shop-act-btn')!;
          row.querySelector('.shop-price-txt')!.innerHTML =
            `<span class="ing-tag ${ok ? 'ing-ok' : 'ing-miss'}">Sell ${need}× (${owned} owned)</span> → <strong style="color:#fde047">+${gain} 🪙 Gold</strong>`;
          btn.disabled = !ok;
          btn.className = `px-btn px-btn-sm shop-act-btn ${ok ? 'px-btn-accent' : ''}`;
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
        row.querySelector('.shop-act-btn')!.addEventListener('click', () => {
          this.network.send('shop:trade', { mode: 'sell', itemId: offer.itemId, qty }).then((res) => {
            if (res.ok) {
              this.audio.playSfx('loot');
              this.toast(res.message, 'success');
              this.renderShop();
            } else {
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
      const card = document.createElement('div');
      card.className = 'build-card';
      card.innerHTML = `
        <div class="build-card-head">${icons[def.id] ? `<img src="${icons[def.id]}" alt="${def.id}"/>` : ''}<span>${def.name}</span></div>
        <div class="muted-text" style="margin:2px 0 4px">${def.description}</div>
        ${def.isTower ? `<div style="color:#7dd3fc">DMG ${def.damage} • RNG ${def.range}</div>` : `<div style="color:#86efac">HP ${def.maxHp}</div>`}
        <div style="color:#fde047;margin-top:3px">${costStr}</div>
      `;
      card.addEventListener('click', () => {
        this.closeAllModals();
        this.startBuildMode(def.id);
      });
      if (def.isTower) tGrid.appendChild(card);
      else sGrid.appendChild(card);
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
    document.getElementById('inspect-title')!.textContent = `${b.name} (Lv.${b.level}/${maxLv})`;

    const nextCost: string[] = [];
    for (const [k, v] of Object.entries(def?.upgradeCost || def?.cost || {})) {
      nextCost.push(`${items[k]?.name || k} x${Math.ceil(v * (1 + (b.level - 1) * 0.5))}`);
    }

    const body = document.getElementById('inspect-body')!;
    body.innerHTML = `
      <p><strong>HP:</strong> ${b.hp}/${b.maxHp} • <strong>Owner:</strong> ${b.ownerName || 'Survivor'}</p>
      ${
        b.isTower && def
          ? `<p><strong>Damage:</strong> ${Math.round((def.damage || 10) * (1 + (b.level - 1) * 0.35))} • <strong>Kills:</strong> ${b.kills || 0}</p>
             <label>Target Selection
               <select id="inspect-target-mode">
                 <option value="nearest" ${b.targetMode === 'nearest' ? 'selected' : ''}>Nearest Monster</option>
                 <option value="lowest_hp" ${b.targetMode === 'lowest_hp' ? 'selected' : ''}>Lowest HP</option>
                 <option value="strongest" ${b.targetMode === 'strongest' ? 'selected' : ''}>Strongest / Boss</option>
               </select>
             </label>`
          : ''
      }
      <p class="muted-text">Upgrade Cost: ${b.level >= maxLv ? 'MAX LEVEL' : nextCost.join(', ')}</p>
      <div class="inline-btns" style="margin-bottom:12px">
        <button id="btn-bld-upgrade" class="px-btn px-btn-primary px-btn-sm" ${b.level >= maxLv ? 'disabled' : ''}>⬆ UPGRADE</button>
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
          box.addEventListener('click', () => this.network.send('storage:transfer', { buildingUid: b.uid, direction: 'withdraw', slotIndex: idx, quantity: s.quantity }));
        }
        cGrid.appendChild(box);
      });
      const bGrid = wrap.querySelector('#chest-bag')!;
      (this.getState().inventory?.slots || []).slice(0, 16).forEach((s, idx) => {
        const box = document.createElement('div');
        box.className = 'slot-box';
        if (s) {
          box.innerHTML = `${icons[s.itemId] ? `<img src="${icons[s.itemId]}"/>` : ''}<span class="slot-qty">${s.quantity}</span>`;
          box.addEventListener('click', () => this.network.send('storage:transfer', { buildingUid: b.uid, direction: 'deposit', slotIndex: idx, quantity: s.quantity }));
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
      const rewardStr = [`${q.rewardXp} XP`, ...Object.entries(q.rewardItems || {}).map(([k, v]) => `${v}x ${items[k]?.name || k}`)].join(', ');
      const card = document.createElement('div');
      card.className = `quest-card${q.completed ? ' done' : ''}`;
      card.innerHTML = `
        <div>
          <strong>${q.title}</strong> (${q.progress}/${q.targetCount})
          <div class="muted-text" style="margin:2px 0">${q.description}</div>
          <div style="color:#fde047;font-size:11px">Reward: ${rewardStr}</div>
        </div>
        <div>${
          q.claimed ? '<span style="color:#4ade80;font-weight:700">✓ CLAIMED</span>'
            : q.completed ? '<button class="px-btn px-btn-primary px-btn-sm">CLAIM</button>'
            : '<span class="muted-text">Active</span>'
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

  // === FULL-SCREEN INTERACTIVE WORLD ROADMAP ([M]) ===
  renderWorldMap(): void {
    const overview = this.hud.overviewMap;
    const viewport = document.getElementById('worldmap-viewport');
    const canvas = document.getElementById('worldmap-canvas') as HTMLCanvasElement;
    if (!canvas) return;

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
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0c1d33';
    ctx.fillRect(0, 0, W, H);

    const { ox, oy, drawSize } = this._mapProjection(canvas);
    const span = WORLD_PIXEL_SIZE / this.mapZoom;
    const halfSpan = span / 2;
    this.mapCenterX = Math.max(halfSpan, Math.min(WORLD_PIXEL_SIZE - halfSpan, this.mapCenterX));
    this.mapCenterY = Math.max(halfSpan, Math.min(WORLD_PIXEL_SIZE - halfSpan, this.mapCenterY));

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

    // 1. Crisp 160x160 full real terrain (island, river, bridges, explorer roads, oasis, dungeon keep!)
    const mapTiles = overview?.mapTiles || 160;
    if (this.hud.terrainCanvas) {
      const srcX = (viewMinX / WORLD_PIXEL_SIZE) * mapTiles;
      const srcY = (viewMinY / WORLD_PIXEL_SIZE) * mapTiles;
      const srcSpan = (span / WORLD_PIXEL_SIZE) * mapTiles;
      ctx.drawImage(this.hud.terrainCanvas, srcX, srcY, srcSpan, srcSpan, ox, oy, drawSize, drawSize);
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

    // 2. Subtle tactical grid
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const gx = ox + (drawSize / 4) * i;
      const gy = oy + (drawSize / 4) * i;
      ctx.beginPath();
      ctx.moveTo(gx, oy); ctx.lineTo(gx, oy + drawSize);
      ctx.moveTo(ox, gy); ctx.lineTo(ox + drawSize, gy);
      ctx.stroke();
    }

    const drawBanner = (text: string, x: number, y: number, color = '#ffffff', fontSize = 13) => {
      ctx.font = `bold ${fontSize}px "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(8, 12, 20, 0.94)';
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
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.78)';
      ctx.lineWidth = 2.5;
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

    // 4. Biome Region Titles projected cleanly in world space
    const regions = [
      { label: '❄ SNOW MOUNTAIN (STAGE 2)', x: 1120, y: 520, color: '#e0f2fe' },
      { label: '⚔ ANCIENT DUNGEON (STAGE 5)', x: 4050, y: 420, color: '#e9d5ff' },
      { label: '🌲 GREEN FOREST (STAGE 1)', x: 2560, y: 2180, color: '#bbf7d0' },
      { label: '☀ DESERT & OASIS (STAGE 3)', x: 1180, y: 4680, color: '#fef08a' },
      { label: '☠ DARK SWAMP (STAGE 4)', x: 3960, y: 4680, color: '#bef264' }
    ];
    for (const r of regions) {
      const sp = toScreen(r.x, r.y);
      drawBanner(r.label, sp.x, sp.y, r.color, 13);
    }

    // 5. Spawn Plaza Home Marker
    if (overview?.spawn) {
      const sp = toScreen(overview.spawn.x, overview.spawn.y);
      ctx.fillStyle = '#090c14';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2); ctx.fill();
      drawBanner('⌂ SPAWN PLAZA', sp.x, sp.y + 19, '#86efac', 11);
    }

    // 6. Boss Shrines with numbered Stage Badges (1..5)
    if (overview) {
      overview.bossShrines.forEach((s, idx) => {
        const sp = toScreen(s.x, s.y);
        ctx.fillStyle = '#090c14';
        ctx.beginPath(); ctx.arc(sp.x, sp.y, 11, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = this.mapFocusedBiome === s.biome ? '#ef4444' : '#f59e0b';
        ctx.beginPath(); ctx.arc(sp.x, sp.y, 8.5, 0, Math.PI * 2); ctx.fill();
        ctx.font = 'bold 11px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#090c14';
        ctx.fillText(String(idx + 1), sp.x, sp.y + 0.5);
        ctx.textBaseline = 'alphabetic';
        drawBanner(`☠ ${s.bossType.replace(/_/g, ' ').toUpperCase()}`, sp.x, sp.y - 14, '#fde047', 11);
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

    // 8. Active Monsters (red dots when zoomed in)
    for (const m of this.hud.latestSnapshot?.monsters || []) {
      const sp = toScreen(m.x, m.y);
      if (m.isBoss) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(sp.x, sp.y, 14, 0, Math.PI * 2); ctx.stroke();
      } else if (this.mapZoom >= 1.5) {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
      }
    }

    // 9. Pulsing Focus Ping Ring when user clicks a Roadmap Stage
    if (this.mapPingPos && Date.now() < this.mapPingPos.until) {
      const sp = toScreen(this.mapPingPos.x, this.mapPingPos.y);
      const pulse = 14 + ((Date.now() % 800) / 800) * 26;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, pulse, 0, Math.PI * 2); ctx.stroke();
    }

    // 10. Online Players with crisp directional marker & names
    const selfId = this.getState().selfPlayerId;
    for (const p of this.hud.latestSnapshot?.players || []) {
      const sp = toScreen(p.x, p.y);
      ctx.fillStyle = '#090c14';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p.id === selfId ? '#fde047' : '#ffffff';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 5.5, 0, Math.PI * 2); ctx.fill();
      drawBanner(p.id === selfId ? `★ ${p.name}` : p.name, sp.x, sp.y - 11, p.id === selfId ? '#fde047' : '#ffffff', 12);
    }

    ctx.restore();

    // Crisp outer border + Compass Rose (N/S/E/W)
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox, oy, drawSize, drawSize);
    drawBanner('N', ox + drawSize / 2, oy + 18, '#f87171', 14);
    drawBanner('S', ox + drawSize / 2, oy + drawSize - 8, '#cbd5e1', 12);
    drawBanner('W', ox + 14, oy + drawSize / 2 + 4, '#cbd5e1', 12);
    drawBanner('E', ox + drawSize - 14, oy + drawSize / 2 + 4, '#cbd5e1', 12);

    // 11. Render interactive Stage 1 -> 5 Progression Roadmap Sidebar
    this._renderRoadmapSidebar();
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
      ]
    };
    const nodes = trees[self.characterClass] || trees.ranger;

    body.innerHTML = `
      <div class="form-grid">
        <div>
          <h3>IDENTITY</h3>
          <p>Name: <strong>${self.name}</strong></p>
          <p>Class: <strong>${cls?.name || self.characterClass}</strong><br/><span class="muted-text">${cls?.bonus || ''}</span></p>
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
        text: 'Perhatikan bar Siang/Malam di kanan atas! Bangun Campfire untuk kehangatan, pagar kayu/batu, dan minimal 2 Tower (Archer + Ice/Fire). Tekan [F] untuk makan cepat & [H] untuk Healing Potion.',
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
    c.clearRect(0, 0, 64, 64);
    const px = (x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    px(14, 38, 36, 24, '#1e3a5f'); px(14, 38, 36, 4, '#38bdf8');
    px(18, 16, 28, 22, '#f4c7a1');
    px(22, 24, 4, 4, '#0f172a'); px(38, 24, 4, 4, '#0f172a');
    px(23, 25, 1, 1, '#ffffff'); px(39, 25, 1, 1, '#ffffff');
    // Wise silver beard & wizard/ranger hood
    px(20, 32, 24, 10, '#e2e8f0'); px(24, 42, 16, 6, '#cbd5e1');
    px(12, 12, 40, 7, '#0f294a'); px(18, 5, 28, 8, '#1d4ed8'); px(26, 2, 12, 4, '#fbbf24');
  }

  // === VICTORY / DEFEAT MATCH RESULT SUMMARY MODAL ===
  showMatchResult(outcome: 'victory' | 'defeat', subtitle: string): void {
    const selfId = this.getState().selfPlayerId;
    const self = this.hud.latestSnapshot?.players.find((p) => p.id === selfId);
    const day = this.hud.latestSnapshot?.survival?.dayNumber || 1;
    const kills = self?.stats?.kills || 0;
    const bosses = self?.stats?.bossesKilled || 0;
    const built = self?.stats?.built || 0;
    const biomes = (self?.stats?.visitedBiomes || ['green_forest']).length;
    const stars = outcome === 'victory' ? 3 : Math.min(3, Math.max(1, Math.floor((kills + bosses * 5 + day) / 6)));

    document.getElementById('result-title')!.textContent = outcome === 'victory' ? `🏆 ${subtitle}` : `☠ ${subtitle}`;
    document.getElementById('result-stars')!.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    document.getElementById('result-body')!.innerHTML = `
      <div class="result-stat-card"><span>HERO LEVEL</span><strong>LV ${self?.level || 1}</strong></div>
      <div class="result-stat-card"><span>SURVIVAL DAY</span><strong>DAY ${day}</strong></div>
      <div class="result-stat-card"><span>MONSTERS SLAIN</span><strong>${kills}</strong></div>
      <div class="result-stat-card"><span>BOSSES DEFEATED</span><strong>${bosses} / 5</strong></div>
      <div class="result-stat-card"><span>BASE STRUCTURES</span><strong>${built}</strong></div>
      <div class="result-stat-card"><span>BIOMES EXPLORED</span><strong>${biomes} / 5</strong></div>
    `;
    this.openModal('panel-result');
  }
}
