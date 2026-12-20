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
  private activeCraftCat = 'all';
  private activeQuestTab = 'quests';
  public inspectingUid: string | null = null;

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

    const grid = document.getElementById('inventory-grid')!;
    grid.innerHTML = '';
    const slots = inventory?.slots || new Array(24).fill(null);

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const def = slot ? items[slot.itemId] : null;
      const cell = document.createElement('div');
      cell.className = 'slot-box';
      cell.draggable = Boolean(slot);
      if (i < 8) cell.innerHTML = `<span class="slot-key">${i + 1}</span>`;

      if (slot && def) {
        if (icons[slot.itemId]) cell.innerHTML += `<img src="${icons[slot.itemId]}" alt="${slot.itemId}"/>`;
        if (slot.quantity > 1) cell.innerHTML += `<span class="slot-qty">${slot.quantity}</span>`;
        cell.style.borderColor = RARITY_COLORS[def.rarity] || '#3b4a66';
        cell.addEventListener('mouseenter', () => this._showTooltip(def));
        cell.addEventListener('click', () => this.useSlot(i));
      }

      cell.addEventListener('dragstart', () => { this.dragFromIndex = i; });
      cell.addEventListener('dragover', (e) => e.preventDefault());
      cell.addEventListener('drop', (e) => {
        e.preventDefault();
        if (this.dragFromIndex !== null && this.dragFromIndex !== i) {
          this.network.send('inventory:move', { fromIndex: this.dragFromIndex, toIndex: i });
          this.audio.playSfx('ui_click');
        }
        this.dragFromIndex = null;
      });
      grid.appendChild(cell);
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
      if (res.message) this.toast(res.message, 'success');
    });
  }

  private _showTooltip(def: ItemDef): void {
    const tip = document.getElementById('item-tooltip')!;
    const extras: string[] = [];
    if (def.damage) extras.push(`ATK: ${def.damage}`);
    if (def.defense) extras.push(`DEF: +${def.defense}`);
    if (def.maxHpBonus) extras.push(`Max HP: +${def.maxHpBonus}`);
    if (def.gatherPower) extras.push(`Gather: ${def.gatherPower}`);
    if (def.hungerRestore) extras.push(`Hunger: +${def.hungerRestore}`);
    if (def.thirstRestore) extras.push(`Thirst: +${def.thirstRestore}`);
    if (def.hpRestore) extras.push(`Heal: +${def.hpRestore}`);
    tip.innerHTML = `
      <strong style="color:${RARITY_COLORS[def.rarity] || '#fff'}">${def.name}</strong>
      <span style="color:#94a3b8;font-size:10px">[${def.rarity.toUpperCase()} ${def.category.toUpperCase()}]</span>
      <div style="margin:4px 0;color:#cbd5e1">${def.description}</div>
      ${extras.length ? `<div style="color:#fde047">${extras.join(' • ')}</div>` : ''}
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
      row.innerHTML = `
        <div class="recipe-left">
          ${icons[out.id] ? `<img src="${icons[out.id]}" alt="${out.id}"/>` : ''}
          <div>
            <div><strong>${out.name}</strong> ${r.outputQty > 1 ? `x${r.outputQty}` : ''}</div>
            <div style="margin-top:2px">${ingHtml}</div>
          </div>
        </div>
        <button class="px-btn px-btn-sm ${canCraft ? 'px-btn-primary' : ''}" ${canCraft ? '' : 'disabled'}>CRAFT</button>
      `;
      row.querySelector('button')!.addEventListener('click', () => {
        this.network.send('crafting:craft', { recipeId: r.id }).then((res) => {
          if (res.ok) {
            this.audio.playSfx('build');
            this.toast(res.message, 'success');
            this.renderCrafting();
          } else {
            this.toast(res.error || 'Crafting failed.', 'error');
          }
        });
      });
      list.appendChild(row);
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

  // === FULL WORLD MAP ===
  renderWorldMap(): void {
    const overview = this.hud.overviewMap;
    const canvas = document.getElementById('worldmap-canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    if (overview) {
      const { size, biomes, bossShrines } = overview;
      const cw = W / size;
      const ch = H / size;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          ctx.fillStyle = BIOME_COLORS[biomes[y * size + x]] || '#3d8c40';
          ctx.fillRect(Math.floor(x * cw), Math.floor(y * ch), Math.ceil(cw), Math.ceil(ch));
        }
      }
      ctx.font = 'bold 13px monospace';
      for (const s of bossShrines) {
        ctx.fillStyle = '#fde047';
        ctx.fillText('★', (s.x / WORLD_PIXEL_SIZE) * W - 5, (s.y / WORLD_PIXEL_SIZE) * H + 5);
      }
      document.getElementById('map-boss-list')!.innerHTML = bossShrines
        .map((s) => `• ${s.name} (${s.bossType.replace(/_/g, ' ')})`)
        .join('<br/>');
    }

    const world = this.getWorld();
    if (world) {
      ctx.fillStyle = '#38bdf8';
      for (const b of world.buildings.values()) {
        ctx.fillRect((b.data.x / WORLD_PIXEL_SIZE) * W - 2, (b.data.y / WORLD_PIXEL_SIZE) * H - 2, 5, 5);
      }
    }

    const selfId = this.getState().selfPlayerId;
    for (const p of this.hud.latestSnapshot?.players || []) {
      const px = (p.x / WORLD_PIXEL_SIZE) * W;
      const py = (p.y / WORLD_PIXEL_SIZE) * H;
      ctx.fillStyle = p.id === selfId ? '#fde047' : '#ffffff';
      ctx.fillRect(px - 3, py - 3, 7, 7);
      ctx.fillStyle = '#fff';
      ctx.fillText(p.name, px + 5, py + 4);
    }
  }

  // === CHARACTER STATS ===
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
    `;
  }
}
