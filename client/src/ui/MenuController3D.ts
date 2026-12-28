import { HERO_COSTUMES, SKIN_HEX, escapeHtml, getHeroCostume, getHeroCostumeSheetImage } from '../core/constants.ts';
import type { GameSettings, RoomState } from '../core/types.ts';
import type { NetworkClient } from '../network/NetworkClient.ts';
import type { AudioEngine } from '../systems/AudioEngine.ts';
import type { GameWorld3D } from '../scenes/GameWorld3D.ts';
import type { HUD3D } from './HUD3D.ts';
import type { Panels3D } from './Panels3D.ts';

const CLASS_META: Record<string, { label: string; perks: string[]; accent: string }> = {
  engineer:    { label: 'DWARVEN ENGINEER', perks: ['⚙ +20% Tower SPD', '🏰 +35% Base'],    accent: '#f59e0b' },
  necromancer: { label: 'SOUL NECROMANCER', perks: ['💀 22% Lifesteal', '✨ +5 ATK'],        accent: '#a855f7' },
  dragoon:     { label: 'DRAGON KNIGHT',    perks: ['🐉 +25% Boss DMG', '🛡 +35 HP/+3 DEF'], accent: '#f97316' },
  valkyrie:    { label: 'FROST VALKYRIE',   perks: ['❄ 35% Slow Hit', '⚡ +15% Speed'],     accent: '#38bdf8' },
  samurai:     { label: 'SHADOW SAMURAI',   perks: ['⚡ +16% Speed', '⚔ +6 Melee'],          accent: '#22d3ee' },
  paladin:     { label: 'RADIANT PALADIN',  perks: ['❤ +45 Max HP', '🛡 +4 Defense'],       accent: '#fde047' },
  tamer:       { label: 'BEAST TAMER',      perks: ['🦊 +14% Speed', '📘 +25% XP'],          accent: '#f472b6' },
  alchemist:   { label: 'CHRONO ALCHEMIST', perks: ['⚗ +4 Gather', '🏰 +25% Base'],         accent: '#a855f7' },
  ranger:      { label: 'RANGER',           perks: ['⚡ +Speed', '🏹 +Bow'],                 accent: '#4ade80' },
  knight:      { label: 'KNIGHT',           perks: ['❤ +Max HP', '⚔ +Melee'],               accent: '#60a5fa' },
  mage:        { label: 'ARCANIST',         perks: ['✨ +Stamina', '📘 +XP'],                accent: '#c084fc' },
  builder:     { label: 'MASTER BUILDER',   perks: ['⛏ +Gather', '🏰 +Base HP'],            accent: '#fb923c' }
};

/**
 * Coordinates Main Menu, Auth (Guest/Login/Register), Create/Join Room,
 * Room Lobby (Host controls), Pause Menu, Settings, and Global Hotkeys.
 */
export class MenuController3D {
  public activeScreen = 'screen-main-menu';
  public selectedSkin = 'zoro';
  private portraitFrame = 0;
  private portraitTimer: number | null = null;
  private pendingConfirm: (() => void) | null = null;
  private menuFxTick = 0;
  private menuFxRafId: number | null = null;
  private menuFxStep: (() => void) | null = null;
  private menuParticles: Array<{ x: number; y: number; vx: number; vy: number; sz: number; ph: number }> = [];
  private readonly menuPortraitCache = new Map<string, HTMLImageElement | 'missing'>();

  constructor(
    private readonly network: NetworkClient,
    private readonly audio: AudioEngine,
    private readonly hud: HUD3D,
    private readonly panels: Panels3D,
    private readonly settings: GameSettings,
    private readonly getWorld: () => GameWorld3D | null,
    private readonly quickConsume: (ids: string[], emptyMsg: string) => void
  ) {
    try {
      const savedSkin = localStorage.getItem('pw_hero_costume');
      if (savedSkin && (SKIN_HEX[savedSkin] || getHeroCostume(savedSkin))) {
        this.selectedSkin = savedSkin;
      }
    } catch {}
    this._initSwatches();
    this._bindAuth();
    this._bindMenus();
    this._bindRooms();
    this._bindInGameButtons();
    this._bindSettings();
    this._bindHotkeys();
    this._bindConfirmModal();
    this._bindMenuVisualPolish();
    document.getElementById('modal-backdrop')?.addEventListener('click', () => this.closeAllModals());

    // Wire Inventory & Equipment Low-Spec Performance preset branch with Settings + World3D
    this.panels.bindPresetChangeHandler((preset) => this.setPerformancePreset(preset, true));
    document.getElementById('btn-hud-perf')?.addEventListener('click', () => {
      const order: Array<'low' | 'medium' | 'high'> = ['low', 'medium', 'high'];
      const next = order[(order.indexOf(this.settings.vfxIntensity) + 1) % order.length];
      this.audio.playSfx('ui_click');
      this.setPerformancePreset(next, true);
      this.toast(
        next === 'low'
          ? '⚡ Mode LOW (Hemat RAM 8GB): Tanpa lag, partikel/glow/bayangan OFF!'
          : next === 'medium'
            ? '⚡ Mode MEDIUM: Grafis & performa seimbang.'
            : '⚡ Mode HIGH: Efek penuh 128-Bit.',
        'info'
      );
    });
  }

  public setPerformancePreset(preset: 'low' | 'medium' | 'high', userInitiated = false): void {
    this.settings.vfxIntensity = preset;
    const sel = document.getElementById('set-vfx-intensity') as HTMLSelectElement | null;
    if (sel) sel.value = preset;
    const hudBtn = document.getElementById('btn-hud-perf');
    if (hudBtn) {
      hudBtn.textContent = preset === 'low' ? '⚡ LOW' : preset === 'medium' ? '⚡ MED' : '⚡ HIGH';
      hudBtn.classList.toggle('is-low', preset === 'low');
    }
    try {
      localStorage.setItem('pw_perf_preset', preset);
      if (userInitiated) localStorage.setItem('pw_perf_preset_manual', '1');
    } catch {}
    this.panels.setPerformancePreset(preset);
    this.getWorld()?.applyVisualSettings(this.settings);
    this._syncMenuFxLoop();
  }

  private _syncMenuFxLoop(): void {
    const shouldRun = this.activeScreen === 'screen-main-menu' && this.settings.vfxIntensity !== 'low' && !document.hidden;
    if (shouldRun && this.menuFxRafId === null && this.menuFxStep) {
      this.menuFxRafId = requestAnimationFrame(this.menuFxStep);
    } else if (!shouldRun && this.menuFxRafId !== null) {
      cancelAnimationFrame(this.menuFxRafId);
      this.menuFxRafId = null;
      const fxCanvas = document.getElementById('menu-fx-canvas') as HTMLCanvasElement | null;
      fxCanvas?.getContext('2d')?.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    }
  }

  private _bindConfirmModal(): void {
    document.getElementById('btn-confirm-no')?.addEventListener('click', () => {
      this.pendingConfirm = null;
      document.getElementById('panel-confirm')?.classList.add('hidden');
    });
    document.getElementById('btn-confirm-yes')?.addEventListener('click', () => {
      const fn = this.pendingConfirm;
      this.pendingConfirm = null;
      document.getElementById('panel-confirm')?.classList.add('hidden');
      fn?.();
    });
  }

  confirmAction(title: string, message: string, onConfirm: () => void): void {
    document.getElementById('confirm-title')!.textContent = title;
    document.getElementById('confirm-message')!.textContent = message;
    this.pendingConfirm = onConfirm;
    document.getElementById('panel-confirm')!.classList.remove('hidden');
  }

  private async _runBtnState(btn: HTMLElement | null, task: () => Promise<boolean>): Promise<void> {
    if (!btn) { await task(); return; }
    btn.classList.remove('is-error', 'is-success');
    btn.classList.add('is-loading');
    try {
      const ok = await task();
      btn.classList.remove('is-loading');
      btn.classList.add(ok ? 'is-success' : 'is-error');
      window.setTimeout(() => btn.classList.remove('is-success', 'is-error'), 1100);
    } catch {
      btn.classList.remove('is-loading');
      btn.classList.add('is-error');
      window.setTimeout(() => btn.classList.remove('is-error'), 1100);
    }
  }

  toast(message: string, type = 'info'): void {
    if (!message) return;
    const stack = document.getElementById('toast-stack')!;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    const ico = document.createElement('span');
    ico.className = 'toast-ico';
    ico.textContent = type === 'success' ? '✓' : type === 'error' ? '✖' : type === 'warning' ? '⚠' : '✦';
    const txt = document.createElement('span');
    txt.textContent = message;
    el.append(ico, txt);
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 240);
    }, 3000);
  }

  showScreen(id: string): void {
    this.activeScreen = id;
    document.querySelectorAll('.screen-overlay').forEach((s) => s.classList.toggle('active', s.id === id));
    this.hud.setVisible(id === 'playing');
    if (id !== 'playing') this.closeAllModals();
    this._syncMenuFxLoop();
    this._syncPortraitLoop();
  }

  openModal(id: string): void {
    this.closeAllModals();
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('hidden', 'panel-anim-paused');
    document.getElementById('modal-backdrop')?.classList.remove('hidden');
    if (id === 'panel-inventory') {
      this.panels.onInventoryVisibilityChange(true);
      this.panels.renderInventory();
    }
    if (id === 'panel-crafting') this.panels.renderCrafting();
    if (id === 'panel-shop') this.panels.renderShop();
    if (id === 'panel-building') this.panels.renderBuildingPalette();
    if (id === 'panel-quests') this.panels.renderQuests();
    if (id === 'panel-map') this.panels.renderWorldMap();
    if (id === 'panel-character') this.panels.renderCharacterStats();
    if (id === 'panel-compendium') this.panels.renderCompendium();
    if (id === 'panel-dialog') this.panels.openGuideDialog('intro');
    if (id === 'panel-journal') this.panels.renderJournal();
    if (id === 'panel-leaderboard') this.panels.renderLeaderboard();
    if (id === 'panel-saves') this.panels.renderSaveSlots((wId, wName) => this._launchSavedWorld(wId, wName));
  }

  toggleModal(id: string): void {
    const el = document.getElementById(id);
    if (!el) return;
    if (!el.classList.contains('hidden')) this.closeAllModals();
    else this.openModal(id);
  }

  closeAllModals(): void {
    const invWasOpen = !document.getElementById('panel-inventory')?.classList.contains('hidden');
    document.querySelectorAll('.game-modal').forEach((m) => {
      m.classList.add('hidden', 'panel-anim-paused');
    });
    document.getElementById('modal-backdrop')?.classList.add('hidden');
    if (invWasOpen) this.panels.onInventoryVisibilityChange(false);
  }

  hasOpenModal(): boolean {
    return Array.from(document.querySelectorAll('.game-modal')).some((m) => !m.classList.contains('hidden'));
  }

  syncAuthStatus(): void {
    const pill = document.getElementById('auth-status-pill')!;
    const saveBtn = document.getElementById('btn-save-profile')!;
    const outBtn = document.getElementById('btn-signout')!;
    const user = this.network.user;
    const profile = this.network.profile;

    if (user && profile) {
      pill.textContent = `${profile.name} (Lv.${profile.level})${user.isGuest ? ' • Guest' : ''}`;
      pill.classList.add('online');
      saveBtn.classList.remove('hidden');
      outBtn.classList.remove('hidden');
      (document.getElementById('input-hero-name') as HTMLInputElement).value = profile.name || user.username;
      (document.getElementById('select-hero-class') as HTMLSelectElement).value = profile.characterClass || 'ranger';
      this._selectSkin(profile.skinColor || 'emerald');
      this._syncHeroPreview();
    } else {
      pill.textContent = 'Not Signed In';
      pill.classList.remove('online');
      saveBtn.classList.add('hidden');
      outBtn.classList.add('hidden');
      this._syncHeroPreview();
    }
  }

  async ensureSignedIn(): Promise<boolean> {
    if (this.network.user && this.network.socket?.connected) return true;
    const name = (document.getElementById('input-hero-name') as HTMLInputElement).value.trim() ||
      (document.getElementById('input-guest-name') as HTMLInputElement).value.trim() || 'VoxelHero';
    const characterClass = (document.getElementById('select-hero-class') as HTMLSelectElement).value;
    try {
      if (this.network.user && !this.network.socket?.connected) {
        await this.network.connectSocket();
      } else {
        await this.network.loginGuest({ name, characterClass, skinColor: this.selectedSkin });
      }
      this.syncAuthStatus();
      return true;
    } catch (err) {
      this.toast((err as Error).message, 'error');
      return false;
    }
  }

  private _syncPortraitLoop(): void {
    const active = this.activeScreen === 'screen-main-menu' && !document.hidden;
    if (active && this.portraitTimer === null) {
      this.portraitTimer = window.setInterval(() => {
        if (this.activeScreen !== 'screen-main-menu' || document.hidden) return;
        this.portraitFrame = (this.portraitFrame + 1) % 8;
        this._drawHeroPortrait(this.portraitFrame);
      }, 135);
    } else if (!active && this.portraitTimer !== null) {
      clearInterval(this.portraitTimer);
      this.portraitTimer = null;
    }
  }

  private _initSwatches(): void {
    const row = document.getElementById('skin-swatch-row')!;
    row.innerHTML = '';
    for (const c of HERO_COSTUMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `costume-card${c.id === this.selectedSkin ? ' selected' : ''}`;
      btn.dataset.skin = c.id;
      btn.title = `${c.name} (${c.badge})`;
      btn.innerHTML = `<img class="costume-thumb" src="${c.gifUrl}" alt="${c.shortName}" /><span class="costume-name">${c.shortName}</span>`;
      btn.addEventListener('click', () => {
        this.audio.playSfx('ui_click');
        this._selectSkin(c.id);
      });
      row.appendChild(btn);
    }
    // 6th card: Classic 3D Voxel Hero
    const classicBtn = document.createElement('button');
    classicBtn.type = 'button';
    classicBtn.className = `costume-card${!getHeroCostume(this.selectedSkin) ? ' selected' : ''}`;
    classicBtn.dataset.skin = 'emerald';
    classicBtn.title = 'Classic 3D Voxel Hero';
    classicBtn.innerHTML = `<div class="costume-classic-dot">🧱</div><span class="costume-name">Classic 3D</span>`;
    classicBtn.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this._selectSkin('emerald');
    });
    row.appendChild(classicBtn);
    this._syncPortraitLoop();
  }

  private _selectSkin(id: string): void {
    this.selectedSkin = id;
    try { localStorage.setItem('pw_hero_costume', id); } catch {}
    const costume = getHeroCostume(id);
    const activeKey = costume ? costume.id : 'emerald';
    document.querySelectorAll<HTMLElement>('.costume-card').forEach((s) => s.classList.toggle('selected', s.dataset.skin === activeKey));
    const badge = document.getElementById('selected-costume-badge');
    if (badge) {
      badge.textContent = costume ? costume.badge : '🧱 CLASSIC 3D';
      badge.style.borderColor = costume ? costume.accent : '#4ade80';
      badge.style.color = costume ? costume.accent : '#86efac';
    }
    this._syncHeroPreview();
  }

  private _bindMenuVisualPolish(): void {
    // 1. Live Hero Class / Skin Preview sync (updates 128x128 HD portrait + 3D Hero standing on Island!)
    document.getElementById('select-hero-class')?.addEventListener('change', () => {
      this.audio.playSfx('ui_click');
      this._syncHeroPreview();
    });
    this._syncHeroPreview();

    // 3. Lightweight Pixel Firefly / Ember Canvas Overlay while on Main Menu
    const fxCanvas = document.getElementById('menu-fx-canvas') as HTMLCanvasElement | null;
    if (!fxCanvas) return;
    const ctx = fxCanvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      fxCanvas.width = Math.max(320, Math.floor(window.innerWidth / 2));
      fxCanvas.height = Math.max(200, Math.floor(window.innerHeight / 2));
    };
    resize();
    window.addEventListener('resize', resize);

    this.menuParticles = Array.from({ length: 44 }, () => ({
      x: Math.random() * fxCanvas.width,
      y: Math.random() * fxCanvas.height,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -0.22 - Math.random() * 0.45,
      sz: Math.random() > 0.65 ? 3 : 2,
      ph: Math.random() * Math.PI * 2
    }));

    const animateMenuVfx = () => {
      this.menuFxRafId = null;
      if (this.activeScreen !== 'screen-main-menu' || this.settings.vfxIntensity === 'low' || document.hidden) return;
      this.menuFxRafId = requestAnimationFrame(animateMenuVfx);
      this.menuFxTick++;

      const W = fxCanvas.width;
      const H = fxCanvas.height;
      ctx.clearRect(0, 0, W, H);
      const count = this.settings.vfxIntensity === 'medium' ? 22 : this.menuParticles.length;

      for (let i = 0; i < count; i++) {
        const p = this.menuParticles[i];
        p.x += p.vx + Math.sin(this.menuFxTick * 0.025 + p.ph) * 0.28;
        p.y += p.vy;
        if (p.y < -6) { p.y = H + 4; p.x = Math.random() * W; }
        if (p.x < -6) p.x = W + 4;
        if (p.x > W + 6) p.x = -4;

        const alpha = (0.35 + Math.sin(this.menuFxTick * 0.06 + p.ph) * 0.35).toFixed(2);
        const col = i % 3 === 0
          ? `rgba(74,222,128,${alpha})`
          : i % 3 === 1
            ? `rgba(56,189,248,${alpha})`
            : `rgba(253,224,71,${alpha})`;
        ctx.fillStyle = col;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.sz, p.sz);
      }
    };
    this.menuFxStep = animateMenuVfx;
    document.addEventListener('visibilitychange', () => this._syncMenuFxLoop());
    this._syncMenuFxLoop();
  }

  private _syncHeroPreview(): void {
    const cls = (document.getElementById('select-hero-class') as HTMLSelectElement | null)?.value || 'ranger';
    const meta = CLASS_META[cls] || CLASS_META.ranger;
    const costume = getHeroCostume(this.selectedSkin);
    const perksEl = document.getElementById('hero-class-perks');
    if (perksEl) {
      perksEl.innerHTML = meta.perks.map((p) => `<span>${p}</span>`).join('');
    }
    const titleEl = document.querySelector('.hero-preview-title');
    if (titleEl) {
      titleEl.textContent = costume ? `${costume.name.toUpperCase()}` : 'LIVE 128-BIT HERO';
    }
    const stageTag = document.getElementById('hero-stage-tag');
    if (stageTag) {
      stageTag.textContent = costume
        ? `${costume.shortName.toUpperCase()} (${meta.label}) • LIVE 3D HERO ISLAND`
        : `${meta.label} • LIVE 3D HERO ISLAND`;
    }
    this.getWorld()?.setMenuPreviewHero(cls, this.selectedSkin);
    this._drawHeroPortrait(this.portraitFrame);
  }

  private _drawHeroPortrait(breath: number): void {
    const cv = document.getElementById('menu-hero-preview') as HTMLCanvasElement | null;
    if (!cv) return;
    const c = cv.getContext('2d');
    if (!c) return;
    const cls = (document.getElementById('select-hero-class') as HTMLSelectElement | null)?.value || 'ranger';
    const costume = getHeroCostume(this.selectedSkin);
    c.imageSmoothingEnabled = false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);

    if (costume) {
      // Sleek dark studio spotlight backdrop + live animated frame from 768x96 costume sprite sheet!
      const grad = c.createRadialGradient(cv.width / 2, cv.height * 0.56, 8, cv.width / 2, cv.height * 0.56, cv.width * 0.58);
      grad.addColorStop(0, `${costume.accent}44`);
      grad.addColorStop(1, '#0c111e');
      c.fillStyle = grad;
      c.fillRect(0, 0, cv.width, cv.height);

      const sheet = getHeroCostumeSheetImage(costume.id, () => this._drawHeroPortrait(this.portraitFrame));
      if (sheet && sheet.complete && sheet.naturalWidth >= 96) {
        const fi = Math.abs(breath) % costume.frames;
        c.drawImage(sheet, fi * 96, 0, 96, 96, 0, 2, cv.width, cv.height);
        return;
      }
    }

    const tunic = SKIN_HEX[this.selectedSkin] || '#48c774';
    c.save();
    c.scale(cv.width / 64, cv.height / 64);

    const px = (x: number, y: number, w: number, h: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };

    const b = breath ? 1 : 0;
    // Soft twilight class backdrop + ground shadow
    const bgHex =
      cls === 'engineer' ? '#36210c' :
      cls === 'necromancer' ? '#170a26' :
      cls === 'dragoon' ? '#3b0e0e' :
      cls === 'valkyrie' ? '#0d2b45' :
      cls === 'samurai' ? '#0c2233' :
      cls === 'paladin' ? '#33240d' :
      cls === 'tamer' ? '#2e1226' :
      cls === 'alchemist' ? '#1a1336' :
      cls === 'mage' ? '#2e1065' :
      cls === 'knight' ? '#1e293b' :
      cls === 'builder' ? '#451a03' : '#143326';

    // Render forged 128x128 HD Pixel Art portrait if registered in manifest.json (with subtle 1px idle breath!)
    const portraitFile = this.getWorld()?.assets.manifest?.portraits?.[cls];
    if (portraitFile) {
      const cached = this.menuPortraitCache.get(cls);
      if (cached instanceof HTMLImageElement && cached.complete && cached.naturalWidth > 0) {
        c.restore();
        c.fillStyle = bgHex;
        c.fillRect(0, 0, cv.width, cv.height);
        c.fillStyle = 'rgba(255,255,255,0.06)';
        c.fillRect(4, 4, cv.width - 8, cv.height / 2);
        c.fillStyle = tunic;
        c.globalAlpha = 0.22;
        c.fillRect(0, cv.height - 14, cv.width, 14);
        c.globalAlpha = 1;
        c.drawImage(cached, 0, b ? 2 : 0, cv.width, cv.height);
        return;
      } else if (cached === undefined) {
        this.menuPortraitCache.set(cls, 'missing');
        const img = new Image();
        img.onload = () => {
          this.menuPortraitCache.set(cls, img);
          this._drawHeroPortrait(0);
        };
        img.onerror = () => this.menuPortraitCache.set(cls, 'missing');
        img.src = `/assets/portraits/${portraitFile}`;
      }
    }
    px(0, 0, 64, 64, bgHex);
    px(4, 4, 56, 26, 'rgba(255,255,255,0.06)');
    px(18, 54, 28, 5, 'rgba(0,0,0,0.48)');
    // Selective dark ink silhouette outline
    px(17, 25 + b, 30, 22, '#0b1120');
    px(19, 10 + b, 26, 20, '#0b1120');
    px(20, 44, 10, 12, '#0b1120');
    px(34, 44, 10, 12, '#0b1120');
    // Boots & legs
    px(22, 44, 7, 11, '#292524');
    px(35, 44, 7, 11, '#292524');
    px(21, 51, 9, 4, '#57361d');
    px(34, 51, 9, 4, '#57361d');
    // Tunic & shaded armor torso
    px(19, 27 + b, 26, 18, tunic);
    px(19, 27 + b, 26, 3, 'rgba(255,255,255,0.32)');
    px(19, 36 + b, 26, 9, 'rgba(10,16,32,0.22)');
    px(19, 39 + b, 26, 3, '#452714'); // leather belt
    px(29, 39 + b, 6, 3, '#facc15');  // gold buckle
    // Arms
    px(13, 28 + b, 6, 16, '#0b1120');
    px(45, 28 + b, 6, 16, '#0b1120');
    px(14, 29 + b, 5, 13, tunic);
    px(45, 29 + b, 5, 13, tunic);
    px(14, 40 + b, 5, 4, '#f4c7a1');
    px(45, 40 + b, 5, 4, '#f4c7a1');
    // 3-Tone shaded head & glint eyes
    px(21, 12 + b, 22, 16, '#f4c7a1');
    px(21, 12 + b, 22, 3, '#fde0c2');
    px(21, 25 + b, 22, 3, '#d69e74');
    px(22, 22 + b, 2, 2, '#f4a29a');
    px(40, 22 + b, 2, 2, '#f4a29a');
    px(25, 18 + b, 4, 4, '#0f172a');
    px(35, 18 + b, 4, 4, '#0f172a');
    px(26, 20 + b, 2, 2, cls === 'mage' ? '#c084fc' : '#38bdf8');
    px(36, 20 + b, 2, 2, cls === 'mage' ? '#c084fc' : '#38bdf8');
    px(25, 18 + b, 1, 1, '#ffffff');
    px(35, 18 + b, 1, 1, '#ffffff');

    // Class-distinctive headgear & weapon!
    if (cls === 'engineer') {
      // Brass Dwarven Tinkerer Helm + Copper Goggles + Hand Blunderbuss!
      px(18, 7 + b, 28, 8, '#b45309'); px(21, 4 + b, 22, 4, '#f59e0b');
      px(22, 11 + b, 8, 5, '#0b1120'); px(23, 12 + b, 6, 3, '#22d3ee');
      px(34, 11 + b, 8, 5, '#0b1120'); px(35, 12 + b, 6, 3, '#22d3ee');
      px(45, 22 + b, 11, 8, '#1e293b'); px(53, 21 + b, 4, 10, '#f59e0b'); px(55, 23 + b, 2, 6, '#fde047');
    } else if (cls === 'necromancer') {
      // Horned Obsidian Lich Hood + Cyan Soul-Skull Staff!
      px(17, 7 + b, 30, 8, '#1e1033');
      px(14, 1 + b, 5, 9, '#0f0a1a'); px(45, 1 + b, 5, 9, '#0f0a1a');
      px(28, 4 + b, 8, 6, '#22d3ee'); px(30, 6 + b, 4, 2, '#ffffff');
      px(48, 12 + b, 3, 36, '#1e1b2e');
      px(45, 6 + b, 9, 8, '#22d3ee'); px(47, 8 + b, 5, 4, '#ffffff');
    } else if (cls === 'dragoon') {
      // Horned Crimson-Gold Dragon Greathelm + Blazing Dragon Lance!
      px(18, 7 + b, 28, 10, '#991b1b'); px(20, 9 + b, 24, 3, '#ef4444');
      px(12, 1 + b, 6, 10, '#fbbf24'); px(46, 1 + b, 6, 10, '#fbbf24');
      px(29, 3 + b, 6, 6, '#f97316');
      px(49, 6 + b, 3, 40, '#450a0a');
      px(47, 2 + b, 7, 12, '#f97316'); px(49, 4 + b, 3, 7, '#fef08a');
    } else if (cls === 'valkyrie') {
      // Silver-Azure Winged Valkyrie Helm + Glacial Spear!
      px(18, 7 + b, 28, 8, '#cbd5e1'); px(21, 5 + b, 22, 3, '#ffffff');
      px(10, 2 + b, 9, 9, '#38bdf8'); px(45, 2 + b, 9, 9, '#38bdf8');
      px(12, 4 + b, 5, 5, '#e0f2fe'); px(47, 4 + b, 5, 5, '#e0f2fe');
      px(49, 8 + b, 3, 38, '#94a3b8');
      px(47, 2 + b, 7, 11, '#38bdf8'); px(49, 4 + b, 3, 6, '#ffffff');
    } else if (cls === 'samurai') {
      // Wide Ronin Kasa straw hat + golden crescent + luminous cyan Katana
      px(10, 9 + b, 44, 5, '#78350f');
      px(14, 6 + b, 36, 4, '#d97706');
      px(20, 3 + b, 24, 4, '#fbbf24');
      px(29, 2 + b, 6, 4, '#fef08a');
      px(20, 26 + b, 24, 4, '#dc2626'); // crimson scarf
      px(49, 8 + b, 3, 28, '#38bdf8');  // glowing cyan katana
      px(50, 8 + b, 1, 24, '#ffffff');
      px(46, 35 + b, 9, 3, '#facc15');
    } else if (cls === 'paladin') {
      // Winged Radiant Gold-White Greathelm + Solar Greatsword + Aegis Crest
      px(18, 7 + b, 28, 10, '#e2e8f0');
      px(20, 9 + b, 24, 3, '#ffffff');
      px(11, 4 + b, 8, 8, '#fde047'); // left wing
      px(45, 4 + b, 8, 8, '#fde047'); // right wing
      px(29, 3 + b, 6, 6, '#38bdf8');
      px(48, 10 + b, 5, 26, '#fde047'); // radiant blade
      px(49, 11 + b, 2, 22, '#ffffff');
      px(44, 34 + b, 13, 4, '#f59e0b');
    } else if (cls === 'tamer') {
      // Fox-Spirit Eared Hood + Glowing Scarf + Ancestral Spirit Staff
      px(18, 8 + b, 28, 7, '#9d174d');
      px(17, 2 + b, 7, 8, '#f472b6'); px(19, 4 + b, 3, 4, '#fdf2f8'); // left fox ear
      px(40, 2 + b, 7, 8, '#f472b6'); px(42, 4 + b, 3, 4, '#fdf2f8'); // right fox ear
      px(19, 26 + b, 26, 4, '#22d3ee'); // glowing cyan spirit scarf
      px(48, 13 + b, 3, 34, '#78350f');
      px(45, 8 + b, 9, 7, '#4ade80'); px(48, 10 + b, 3, 3, '#ffffff');
    } else if (cls === 'alchemist') {
      // Chrono-Alchemist Goggles + Neon Potion Vial + Arcane Wrench
      px(18, 7 + b, 28, 8, '#4c1d95');
      px(21, 5 + b, 22, 4, '#7c3aed');
      px(22, 11 + b, 8, 5, '#0b1120'); px(23, 12 + b, 6, 3, '#22d3ee');
      px(34, 11 + b, 8, 5, '#0b1120'); px(35, 12 + b, 6, 3, '#22d3ee');
      px(47, 16 + b, 7, 11, '#22c55e'); px(49, 13 + b, 3, 3, '#fde047'); // glowing elixir flask
      px(49, 18 + b, 2, 5, '#ffffff');
    } else if (cls === 'ranger') {
      px(18, 8 + b, 28, 7, '#166534');
      px(22, 5 + b, 20, 4, '#22c55e');
      px(40, 4 + b, 4, 6, '#ef4444'); // feather
      px(49, 18 + b, 3, 28, '#92400e'); // bow arc
      px(52, 22 + b, 2, 20, '#d6d3d1'); // bowstring
    } else if (cls === 'knight') {
      px(19, 7 + b, 26, 9, '#94a3b8');
      px(21, 9 + b, 22, 3, '#e2e8f0');
      px(29, 3 + b, 6, 6, '#ef4444'); // plume
      px(48, 12 + b, 5, 24, '#e2e8f0'); // broadsword
      px(45, 34 + b, 11, 3, '#facc15');
    } else if (cls === 'mage') {
      px(16, 10 + b, 32, 4, '#581c87');
      px(21, 4 + b, 22, 7, '#7e22ce');
      px(26, 1 + b, 12, 4, '#a855f7');
      px(48, 14 + b, 3, 34, '#78350f'); // staff
      px(46, 9 + b, 7, 7, '#38bdf8');   // arcane crystal
      px(48, 11 + b, 3, 3, '#ffffff');
    } else {
      px(18, 8 + b, 28, 7, '#d97706'); // builder helmet
      px(21, 5 + b, 22, 4, '#fbbf24');
      px(48, 18 + b, 3, 26, '#78350f'); // hammer handle
      px(44, 14 + b, 11, 7, '#cbd5e1'); // hammer head
    }
    c.restore();
  }

  private _bindAuth(): void {
    document.querySelectorAll<HTMLElement>('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.authTab!;
        document.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.auth-tab-pane').forEach((p) => p.classList.toggle('active', p.id === `auth-tab-${tab}`));
      });
    });

    document.getElementById('btn-auth-guest')!.addEventListener('click', async () => {
      this.audio.unlock();
      const name = (document.getElementById('input-guest-name') as HTMLInputElement).value.trim() || 'VoxelHero';
      const characterClass = (document.getElementById('select-hero-class') as HTMLSelectElement).value;
      try {
        await this.network.loginGuest({ name, characterClass, skinColor: this.selectedSkin });
        this.syncAuthStatus();
        this.toast(`Welcome, ${this.network.profile?.name}!`, 'success');
      } catch (err) { this.toast((err as Error).message, 'error'); }
    });

    document.getElementById('btn-auth-login')!.addEventListener('click', async () => {
      this.audio.unlock();
      try {
        await this.network.login({
          username: (document.getElementById('input-login-user') as HTMLInputElement).value.trim(),
          password: (document.getElementById('input-login-pass') as HTMLInputElement).value
        });
        this.syncAuthStatus();
        this.toast('Logged in & save loaded!', 'success');
      } catch (err) { this.toast((err as Error).message, 'error'); }
    });

    const regBtn = document.getElementById('btn-auth-register')!;
    regBtn.addEventListener('click', () => {
      this.audio.unlock();
      this._runBtnState(regBtn, async () => {
        try {
          await this.network.register({
            username: (document.getElementById('input-reg-user') as HTMLInputElement).value.trim(),
            password: (document.getElementById('input-reg-pass') as HTMLInputElement).value,
            characterClass: (document.getElementById('select-hero-class') as HTMLSelectElement).value,
            skinColor: this.selectedSkin
          });
          this.syncAuthStatus();
          this.toast('Account registered cleanly!', 'success');
          return true;
        } catch (err) {
          this.toast((err as Error).message, 'error');
          return false;
        }
      });
    });

    const saveProfileBtn = document.getElementById('btn-save-profile')!;
    saveProfileBtn.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this._runBtnState(saveProfileBtn, async () => {
        try {
          await this.network.updateProfile({
            name: (document.getElementById('input-hero-name') as HTMLInputElement).value.trim(),
            characterClass: (document.getElementById('select-hero-class') as HTMLSelectElement).value,
            skinColor: this.selectedSkin
          });
          this.syncAuthStatus();
          this.toast('Character profile saved!', 'success');
          return true;
        } catch (err) {
          this.toast((err as Error).message, 'error');
          return false;
        }
      });
    });

    document.getElementById('btn-signout')!.addEventListener('click', () => {
      this.confirmAction('SIGN OUT?', 'Keluar dari profil survivor saat ini?', () => {
        this.network.clearSession();
        this.syncAuthStatus();
        this.toast('Signed out.', 'info');
      });
    });
  }

  private _bindMenus(): void {
    document.querySelectorAll<HTMLElement>('[data-close-screen]').forEach((b) => {
      b.addEventListener('click', () => this.showScreen(b.dataset.closeScreen!));
    });
    document.querySelectorAll('[data-close-modal]').forEach((b) => {
      b.addEventListener('click', () => this.closeAllModals());
    });

    document.getElementById('btn-menu-play')!.addEventListener('click', async () => {
      this.audio.unlock();
      this.audio.playSfx('ui_click');
      if (!(await this.ensureSignedIn())) return;
      const res = await this.network.send('room:create', {
        name: `${this.network.profile?.name || 'Hero'}'s 3D Realm`,
        maxPlayers: 4,
        difficulty: 'normal',
        autoStart: true,
        displayName: (document.getElementById('input-hero-name') as HTMLInputElement).value.trim() || this.network.profile?.name,
        characterClass: (document.getElementById('select-hero-class') as HTMLSelectElement).value,
        skinColor: this.selectedSkin
      });
      if (!res.ok) this.toast(res.error || 'Could not launch world.', 'error');
    });

    const openJoin = async () => {
      this.audio.unlock();
      if (!(await this.ensureSignedIn())) return;
      this.showScreen('screen-join-room');
      this.refreshRoomList();
    };
    document.getElementById('btn-menu-multiplayer')!.addEventListener('click', openJoin);
    document.getElementById('btn-menu-join')!.addEventListener('click', openJoin);

    document.getElementById('btn-menu-create')!.addEventListener('click', async () => {
      this.audio.unlock();
      if (!(await this.ensureSignedIn())) return;
      const sel = document.getElementById('create-saved-world') as HTMLSelectElement;
      sel.innerHTML = '<option value="">-- Create Brand New Seeded World --</option>';
      try {
        for (const w of await this.network.fetchWorlds()) {
          const opt = document.createElement('option');
          opt.value = String(w.id);
          opt.textContent = `${w.name} (Day ${w.day_number}, Seed ${w.seed})`;
          sel.appendChild(opt);
        }
      } catch {}
      this.showScreen('screen-create-room');
    });

    document.getElementById('btn-menu-character')!.addEventListener('click', () => {
      const heroInput = document.getElementById('input-hero-name') as HTMLInputElement;
      heroInput.focus();
      this.toast('Customize your Hero Name, Voxel Class, and Skin Color on the right panel!', 'info');
    });

    document.getElementById('btn-randomize-hero')?.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      const names = ['Aegis', 'Kuro', 'Lyra', 'Thorin', 'Vex', 'Sora', 'Draco', 'Freya', 'Ronan', 'Nova'];
      const classes = Object.keys(CLASS_META);
      const skins = Object.keys(SKIN_HEX);
      const nameEl = document.getElementById('input-hero-name') as HTMLInputElement | null;
      const clsEl = document.getElementById('select-hero-class') as HTMLSelectElement | null;
      if (nameEl) nameEl.value = `${names[Math.floor(Math.random() * names.length)]}${Math.floor(10 + Math.random() * 89)}`;
      if (clsEl) clsEl.value = classes[Math.floor(Math.random() * classes.length)];
      this._selectSkin(skins[Math.floor(Math.random() * skins.length)]);
      this.toast('🎲 Hero diacak secara otomatis!', 'info');
    });

    document.getElementById('btn-menu-continue')?.addEventListener('click', async () => {
      this.audio.unlock();
      this.audio.playSfx('ui_click');
      try {
        const lastRaw = localStorage.getItem('pw_last_world');
        if (lastRaw) {
          const last = JSON.parse(lastRaw);
          if (last?.worldId) {
            await this._launchSavedWorld(Number(last.worldId), String(last.name || 'Saved World'));
            return;
          }
        }
      } catch {}
      this.openModal('panel-saves');
    });

    document.getElementById('btn-menu-saves')?.addEventListener('click', async () => {
      this.audio.unlock();
      await this.ensureSignedIn();
      this.openModal('panel-saves');
    });
    document.getElementById('btn-menu-howto')?.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.openModal('panel-howto');
    });

    document.getElementById('btn-menu-settings')!.addEventListener('click', () => this.openModal('panel-settings'));
    document.getElementById('btn-menu-credits')!.addEventListener('click', () => this.openModal('panel-credits'));

    // Show Continue button if a previous world bookmark exists
    try {
      if (localStorage.getItem('pw_last_world')) {
        document.getElementById('btn-menu-continue')?.classList.remove('hidden');
      }
    } catch {}
  }

  private async _launchSavedWorld(worldId: number, worldName: string): Promise<void> {
    if (!(await this.ensureSignedIn())) return;
    this.closeAllModals();
    const res = await this.network.send('room:create', {
      name: worldName,
      worldId,
      maxPlayers: 4,
      difficulty: (document.getElementById('create-difficulty') as HTMLSelectElement | null)?.value || 'normal',
      displayName: (document.getElementById('input-hero-name') as HTMLInputElement).value.trim() || this.network.profile?.name,
      characterClass: (document.getElementById('select-hero-class') as HTMLSelectElement).value,
      skinColor: this.selectedSkin,
      autoStart: true
    });
    if (!res.ok) this.toast(res.error || 'Could not load world.', 'error');
  }

  private _bindRooms(): void {
    const createRoom = async (autoStart: boolean) => {
      if (!(await this.ensureSignedIn())) return;
      const seedVal = (document.getElementById('create-world-seed') as HTMLInputElement).value;
      const worldIdVal = (document.getElementById('create-saved-world') as HTMLSelectElement).value;
      const res = await this.network.send('room:create', {
        name: (document.getElementById('create-room-name') as HTMLInputElement).value.trim() || 'Voxel Base',
        seed: seedVal ? Number(seedVal) : undefined,
        maxPlayers: Number((document.getElementById('create-max-players') as HTMLSelectElement).value),
        difficulty: (document.getElementById('create-difficulty') as HTMLSelectElement).value,
        startingLocation: (document.getElementById('create-start-loc') as HTMLSelectElement | null)?.value || 'shelter_center',
        dayLengthSec: Number((document.getElementById('create-day-length') as HTMLSelectElement).value),
        worldId: worldIdVal ? Number(worldIdVal) : undefined,
        displayName: (document.getElementById('input-hero-name') as HTMLInputElement).value.trim() || this.network.profile?.name,
        characterClass: (document.getElementById('select-hero-class') as HTMLSelectElement).value,
        skinColor: this.selectedSkin,
        autoStart
      });
      if (!res.ok) return this.toast(res.error || 'Failed to create room.', 'error');
      if (!autoStart) {
        this.renderLobby(res.room);
        this.showScreen('screen-lobby');
      }
    };

    document.getElementById('btn-confirm-create-room')!.addEventListener('click', () => createRoom(false));
    document.getElementById('btn-confirm-create-instant')!.addEventListener('click', () => createRoom(true));
    document.getElementById('btn-refresh-rooms')!.addEventListener('click', () => this.refreshRoomList());

    document.getElementById('btn-join-by-code')!.addEventListener('click', () => {
      const code = (document.getElementById('join-room-code') as HTMLInputElement).value.trim().toUpperCase();
      if (!code) return this.toast('Enter a room code first.', 'error');
      this.joinRoom(code);
    });

    document.getElementById('btn-copy-code')!.addEventListener('click', () => {
      const code = document.getElementById('lobby-room-code')!.textContent || '';
      navigator.clipboard?.writeText(code).catch(() => {});
      this.toast(`Copied Room Code: ${code}`, 'success');
    });

    document.getElementById('btn-leave-lobby')!.addEventListener('click', async () => {
      await this.network.send('room:leave');
      this.network.currentRoom = null;
      this.showScreen('screen-main-menu');
    });

    const applyLobbyBtn = document.getElementById('btn-apply-lobby-settings')!;
    applyLobbyBtn.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this._runBtnState(applyLobbyBtn, async () => {
        const res = await this.network.send('room:settings', {
          difficulty: (document.getElementById('lobby-set-difficulty') as HTMLSelectElement).value,
          dayLengthSec: Number((document.getElementById('lobby-set-daylen') as HTMLSelectElement).value),
          maxPlayers: Number((document.getElementById('lobby-set-max') as HTMLSelectElement).value)
        });
        if (res.ok) { this.toast('Host settings applied!', 'success'); return true; }
        this.toast(res.error, 'error');
        return false;
      });
    });

    document.getElementById('btn-start-game')!.addEventListener('click', async () => {
      const res = await this.network.send('room:start');
      if (!res.ok) this.toast(res.error, 'error');
    });
  }

  async refreshRoomList(): Promise<void> {
    const el = document.getElementById('room-list-container')!;
    el.innerHTML = '<p class="muted-text">Loading active multiplayer rooms...</p>';
    try {
      const rooms = await this.network.fetchRooms();
      if (rooms.length === 0) {
        el.innerHTML = '<p class="muted-text">No active rooms right now. Click "Create Room" to host one!</p>';
        return;
      }
      el.innerHTML = '';
      for (const r of rooms) {
        const card = document.createElement('div');
        card.className = 'room-card';
        card.innerHTML = `
          <div>
            <strong>${escapeHtml(r.name)}</strong> <span class="code-pill-sm">${escapeHtml(r.code)}</span>
            <div class="muted-text" style="margin:2px 0">World: ${escapeHtml(r.worldName)} • ${escapeHtml(r.difficulty).toUpperCase()} • ${r.playerCount}/${r.maxPlayers} Players</div>
          </div>
          <button class="px-btn px-btn-primary px-btn-sm">JOIN</button>
        `;
        card.querySelector('button')!.addEventListener('click', () => this.joinRoom(r.code));
        el.appendChild(card);
      }
    } catch (err) {
      el.innerHTML = `<p class="muted-text">Error: ${escapeHtml((err as Error).message)}</p>`;
    }
  }

  async joinRoom(code: string): Promise<void> {
    if (!(await this.ensureSignedIn())) return;
    const res = await this.network.send('room:join', {
      roomCode: code,
      displayName: (document.getElementById('input-hero-name') as HTMLInputElement).value.trim() || this.network.profile?.name,
      characterClass: (document.getElementById('select-hero-class') as HTMLSelectElement).value,
      skinColor: this.selectedSkin
    });
    if (!res.ok) return this.toast(res.error || 'Could not join room.', 'error');
    if (res.room.status === 'playing') this.showScreen('playing');
    else {
      this.renderLobby(res.room);
      this.showScreen('screen-lobby');
    }
  }

  renderLobby(room: RoomState): void {
    document.getElementById('lobby-room-title')!.textContent = room.name;
    document.getElementById('lobby-room-code')!.textContent = room.code;
    document.getElementById('lobby-world-seed')!.textContent = String(room.seed);
    document.getElementById('lobby-player-count')!.textContent = `${room.players.length}/${room.maxPlayers}`;

    const isHost = room.hostUserId === this.network.user?.id;
    (document.getElementById('lobby-set-difficulty') as HTMLSelectElement).value = room.settings?.difficulty || 'normal';
    (document.getElementById('lobby-set-daylen') as HTMLSelectElement).value = String(room.settings?.dayLengthSec || 1440);
    (document.getElementById('lobby-set-max') as HTMLSelectElement).value = String(room.maxPlayers || 4);

    ['lobby-set-difficulty', 'lobby-set-daylen', 'lobby-set-max', 'btn-apply-lobby-settings'].forEach((id) => {
      (document.getElementById(id) as HTMLButtonElement | HTMLSelectElement).disabled = !isHost;
    });
    document.getElementById('btn-start-game')!.classList.toggle('hidden', !isHost);
    document.getElementById('lobby-waiting-hint')!.classList.toggle('hidden', isHost);

    const list = document.getElementById('lobby-player-list')!;
    list.innerHTML = '';
    for (const p of room.players) {
      const row = document.createElement('div');
      row.className = 'lobby-player-row';
      row.innerHTML = `<span><span style="display:inline-block;width:10px;height:10px;background:${SKIN_HEX[p.skinColor] || '#48c774'};margin-right:6px"></span><strong>${escapeHtml(p.displayName)}</strong> (${escapeHtml(p.characterClass)}) ${p.isHost ? '👑 HOST' : '✓ READY'}</span>`;
      if (isHost && !p.isHost) {
        const kick = document.createElement('button');
        kick.className = 'px-btn px-btn-danger px-btn-xs';
        kick.textContent = 'KICK';
        kick.addEventListener('click', () => this.network.send('room:kick', { userId: p.userId }));
        row.appendChild(kick);
      }
      list.appendChild(row);
    }
  }

  private _bindInGameButtons(): void {
    document.querySelectorAll<HTMLElement>('[data-panel]').forEach((b) => {
      b.addEventListener('click', () => {
        this.audio.playSfx('ui_click');
        this.toggleModal(`panel-${b.dataset.panel}`);
      });
    });

    const saveNow = async (btn: HTMLElement | null) => {
      await this._runBtnState(btn, async () => {
        const res = await this.network.send('game:save');
        if (res.ok) {
          this.toast(res.message || 'World & inventory saved!', 'success');
          return true;
        }
        this.toast(res.error || 'Save failed.', 'error');
        return false;
      });
    };
    const hudSaveBtn = document.getElementById('btn-hud-save')!;
    const pauseSaveBtn = document.getElementById('btn-pause-save')!;
    hudSaveBtn.addEventListener('click', () => saveNow(hudSaveBtn));
    pauseSaveBtn.addEventListener('click', () => saveNow(pauseSaveBtn));

    document.getElementById('btn-perf-one')!.addEventListener('click', () => this.getWorld()?.runVfxStudioTest('single'));
    document.getElementById('btn-perf-stress')!.addEventListener('click', () => this.getWorld()?.runVfxStudioTest('multi'));

    document.getElementById('btn-hud-shop')!.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.toggleModal('panel-shop');
    });
    document.getElementById('btn-hud-compendium')!.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.toggleModal('panel-compendium');
    });
    document.getElementById('btn-hud-journal')?.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.toggleModal('panel-journal');
    });
    document.getElementById('btn-hud-leaderboard')?.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.toggleModal('panel-leaderboard');
    });
    document.getElementById('btn-refresh-leaderboard')?.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.panels.renderLeaderboard();
    });
    document.querySelectorAll<HTMLElement>('[data-journal-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.audio.playSfx('ui_click');
        this.panels.setJournalTab((tab.dataset.journalTab || 'history') as 'history' | 'locations' | 'bestiary' | 'recipes');
      });
    });
    document.querySelectorAll<HTMLElement>('[data-build-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.audio.playSfx('ui_click');
        this.panels.setBuildTab((tab.dataset.buildTab === 'command' ? 'command' : 'palette'));
      });
    });
    document.getElementById('btn-base-repair-all')?.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.panels.repairDamagedNearby();
    });
    document.getElementById('btn-death-respawn')?.addEventListener('click', async () => {
      this.audio.playSfx('levelup');
      const res = await this.network.send('player:respawn', {});
      if (res.ok) this.panels.hideDeathScreen();
      else this.toast(res.error || 'Respawning...', 'info');
    });
    document.getElementById('btn-death-summary')?.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.panels.showMatchResult('defeat', this.panels.getLastDeathCause());
    });
    document.getElementById('btn-hud-guide')!.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.toggleModal('panel-dialog');
    });
    document.getElementById('btn-result-continue')!.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.closeAllModals();
    });
    document.getElementById('btn-result-respawn')?.addEventListener('click', async () => {
      this.audio.playSfx('levelup');
      const res = await this.network.send('player:respawn', {});
      if (res.ok) this.closeAllModals();
      else this.toast(res.error || 'Respawning...', 'info');
    });
    document.getElementById('btn-result-load')?.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      this.openModal('panel-saves');
    });
    document.getElementById('btn-result-menu')?.addEventListener('click', async () => {
      await this.network.send('game:save');
      await this.network.send('room:leave');
      this.network.currentRoom = null;
      this.audio.stopBgm();
      this.getWorld()?.resetWorld();
      const chatEl = document.getElementById('chat-messages');
      if (chatEl) chatEl.innerHTML = '';
      this.showScreen('screen-main-menu');
    });
    document.getElementById('btn-hud-pause')!.addEventListener('click', () => this.toggleModal('panel-pause'));
    document.getElementById('btn-pause-resume')!.addEventListener('click', () => this.closeAllModals());
    document.getElementById('btn-pause-load')?.addEventListener('click', () => this.openModal('panel-saves'));
    document.getElementById('btn-pause-restart')?.addEventListener('click', () => {
      this.confirmAction('RETURN TO SHELTER?', 'Kembali ke Shelter Pusat? (Saat masih hidup, HP tidak dipulihkan • cooldown 30 dtk.)', async () => {
        const res = await this.network.send('player:respawn', {});
        if (!res.ok) this.toast(res.error || 'Cannot return to shelter yet.', 'warning');
        else this.toast(res.message || 'Returned to shelter.', 'success');
        this.closeAllModals();
      });
    });
    document.getElementById('btn-pause-settings')!.addEventListener('click', () => this.openModal('panel-settings'));
    document.getElementById('btn-pause-leave')!.addEventListener('click', () => {
      this.confirmAction('LEAVE TO MAIN MENU?', 'Progres dunia & inventaris akan disimpan otomatis sebelum keluar.', async () => {
        await this.network.send('game:save');
        await this.network.send('room:leave');
        this.network.currentRoom = null;
        this.audio.stopBgm();
        this.getWorld()?.resetWorld();
        document.getElementById('chat-messages')!.innerHTML = '';
        this.showScreen('screen-main-menu');
      });
    });
  }

  private _bindSettings(): void {
    const syncSliderVisuals = () => {
      const sliders: Array<[string, string]> = [
        ['set-master-vol', 'val-master-vol'],
        ['set-bgm-vol', 'val-bgm-vol'],
        ['set-sfx-vol', 'val-sfx-vol']
      ];
      for (const [inputId, labelId] of sliders) {
        const inp = document.getElementById(inputId) as HTMLInputElement | null;
        const lbl = document.getElementById(labelId);
        if (!inp) continue;
        const pct = Math.round(Number(inp.value) * 100);
        if (lbl) lbl.textContent = `${pct}%`;
        inp.style.background = `linear-gradient(90deg, #d97706 0%, #fde047 ${pct}%, #111827 ${pct}%)`;
      }
    };

    const apply = () => {
      this.settings.masterVolume = Number((document.getElementById('set-master-vol') as HTMLInputElement).value);
      this.settings.bgmVolume = Number((document.getElementById('set-bgm-vol') as HTMLInputElement).value);
      this.settings.sfxVolume = Number((document.getElementById('set-sfx-vol') as HTMLInputElement).value);
      this.settings.muted = (document.getElementById('set-mute') as HTMLInputElement).checked;
      this.settings.shadowsEnabled = (document.getElementById('set-shadows') as HTMLInputElement).checked;
      this.settings.showMinimap = (document.getElementById('set-minimap') as HTMLInputElement).checked;
      this.settings.showDamageNumbers = (document.getElementById('set-dmg-nums') as HTMLInputElement).checked;
      this.settings.uiScale = Number((document.getElementById('set-ui-scale') as HTMLSelectElement).value) || 1.0;
      this.settings.vfxIntensity = ((document.getElementById('set-vfx-intensity') as HTMLSelectElement).value || 'medium') as 'low' | 'medium' | 'high';
      this.settings.reducedMotion = (document.getElementById('set-reduced-motion') as HTMLInputElement).checked;
      this.settings.showPerfOverlay = (document.getElementById('set-perf-overlay') as HTMLInputElement).checked;

      syncSliderVisuals();
      this.audio.updateSettings(this.settings);
      this.panels.setPerformancePreset(this.settings.vfxIntensity);
      try {
        localStorage.setItem('pw_perf_preset', this.settings.vfxIntensity);
        localStorage.setItem('pw_perf_preset_manual', '1');
      } catch {}
      const perfBtn = document.getElementById('btn-hud-perf');
      if (perfBtn) {
        perfBtn.textContent = this.settings.vfxIntensity === 'low' ? '⚡ Perf: LOW' : this.settings.vfxIntensity === 'high' ? '⚡ Perf: HIGH' : '⚡ Perf: MED';
      }
      this.getWorld()?.applyVisualSettings(this.settings);
      this._syncMenuFxLoop();
    };
    syncSliderVisuals();
    [
      'set-master-vol', 'set-bgm-vol', 'set-sfx-vol', 'set-mute',
      'set-ui-scale', 'set-vfx-intensity', 'set-reduced-motion', 'set-perf-overlay',
      'set-shadows', 'set-minimap', 'set-dmg-nums'
    ].forEach((id) => {
      document.getElementById(id)!.addEventListener('input', apply);
      document.getElementById(id)!.addEventListener('change', () => {
        apply();
        if (!id.endsWith('-vol')) this.audio.playSfx('ui_click');
      });
    });

    // Radio button group in Settings: 3D Camera Mode
    document.querySelectorAll<HTMLInputElement>('input[name="set-camera"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        const w = this.getWorld();
        if (radio.checked && w) {
          this.audio.playSfx('ui_click');
          const targetMode = radio.value === 'orbit' ? 'orbit' : 'topdown';
          if (w.camera.mode !== targetMode) w.toggleCameraMode();
        }
      });
    });

    // Language Switcher (Indonesia / English), Fullscreen, Touch Controls & Reset Default!
    const applyLang = (lang: 'id' | 'en') => {
      const dict: Record<string, [string, string]> = {
        'btn-menu-play': ['▶ MAIN CEPAT (QUICK START)', '▶ PLAY (QUICK START)'],
        'btn-menu-continue': ['⏩ LANJUTKAN DUNIA TERAKHIR', '⏩ CONTINUE LAST WORLD'],
        'btn-menu-create': ['🌍 DUNIA BARU & SETUP', '🌍 NEW WORLD & SETUP'],
        'btn-menu-saves': ['💾 SLOT SIMPAN / LOAD', '💾 LOAD / SAVE SLOTS'],
        'btn-menu-howto': ['📘 CARA MAIN', '📘 HOW TO PLAY'],
        'btn-menu-settings': ['⚙ PENGATURAN', '⚙ SETTINGS'],
        'btn-pause-resume': ['▶ LANJUTKAN DUNIA 3D', '▶ RESUME 3D WORLD'],
        'btn-pause-save': ['💾 SIMPAN DUNIA & TAS', '💾 SAVE WORLD & INVENTORY']
      };
      for (const [elId, [idTxt, enTxt]] of Object.entries(dict)) {
        const el = document.getElementById(elId);
        if (!el) continue;
        if (elId === 'btn-menu-play') {
          el.innerHTML = `<span class="btn-sheen"></span>${lang === 'id' ? idTxt : enTxt}`;
        } else {
          el.textContent = lang === 'id' ? idTxt : enTxt;
        }
      }
      try { localStorage.setItem('pw_lang', lang); } catch {}
    };
    const langSel = document.getElementById('set-language') as HTMLSelectElement | null;
    if (langSel) {
      try {
        const savedLang = localStorage.getItem('pw_lang');
        if (savedLang === 'en' || savedLang === 'id') {
          langSel.value = savedLang;
          applyLang(savedLang);
        }
      } catch {}
      langSel.addEventListener('change', () => {
        const val = langSel.value === 'en' ? 'en' : 'id';
        applyLang(val);
        this.audio.playSfx('ui_click');
        this.toast(val === 'id' ? 'Bahasa: Indonesia' : 'Language: English', 'info');
      });
    }

    const touchChk = document.getElementById('set-touch-controls') as HTMLInputElement | null;
    const touchWrap = document.getElementById('mobile-touch-controls');
    const isCoarseTouch = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    if (touchChk && touchWrap) {
      if (isCoarseTouch) {
        touchChk.checked = true;
        touchWrap.classList.remove('hidden');
      }
      touchChk.addEventListener('change', () => {
        touchWrap.classList.toggle('hidden', !touchChk.checked);
        this.audio.playSfx('ui_click');
      });
    }

    document.getElementById('btn-set-fullscreen')?.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    document.getElementById('btn-settings-reset')?.addEventListener('click', () => {
      this.audio.playSfx('ui_click');
      (document.getElementById('set-master-vol') as HTMLInputElement).value = '0.55';
      (document.getElementById('set-bgm-vol') as HTMLInputElement).value = '0.35';
      (document.getElementById('set-sfx-vol') as HTMLInputElement).value = '0.75';
      (document.getElementById('set-mute') as HTMLInputElement).checked = false;
      (document.getElementById('set-ui-scale') as HTMLSelectElement).value = '1';
      (document.getElementById('set-vfx-intensity') as HTMLSelectElement).value = 'medium';
      (document.getElementById('set-shadows') as HTMLInputElement).checked = true;
      (document.getElementById('set-reduced-motion') as HTMLInputElement).checked = false;
      (document.getElementById('set-perf-overlay') as HTMLInputElement).checked = false;
      (document.getElementById('set-minimap') as HTMLInputElement).checked = true;
      (document.getElementById('set-dmg-nums') as HTMLInputElement).checked = true;
      if (langSel) { langSel.value = 'id'; applyLang('id'); }
      if (touchChk && touchWrap) { touchChk.checked = isCoarseTouch; touchWrap.classList.toggle('hidden', !isCoarseTouch); }
      const camRadio = document.querySelector<HTMLInputElement>('input[name="set-camera"][value="topdown"]');
      if (camRadio) camRadio.checked = true;
      const w = this.getWorld();
      if (w && w.camera.mode !== 'topdown') w.toggleCameraMode();
      apply();
      w?.setVisualTheme('protocol', true);
      this.toast('Settings reset to default!', 'success');
    });
  }

  private _bindHotkeys(): void {
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        if (typing) { (document.activeElement as HTMLElement).blur(); return; }
        if (this.activeScreen !== 'playing') {
          if (this.hasOpenModal()) this.closeAllModals();
          return;
        }
        const world = this.getWorld();
        if (world?.buildPreview.activeType) {
          world.buildPreview.cancel();
          this.hud.setBuildHint(null);
          return;
        }
        if (this.hasOpenModal()) this.closeAllModals();
        else this.openModal('panel-pause');
        return;
      }
      if (this.activeScreen !== 'playing' || typing) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        (document.getElementById('chat-input') as HTMLInputElement).focus();
        return;
      }

      if (e.key === 'F3') {
        e.preventDefault();
        this.settings.showPerfOverlay = !this.settings.showPerfOverlay;
        (document.getElementById('set-perf-overlay') as HTMLInputElement).checked = this.settings.showPerfOverlay;
        this.getWorld()?.applyVisualSettings(this.settings);
        return;
      }

      const blockingModalOpen = !document.getElementById('panel-pause')?.classList.contains('hidden') ||
        !document.getElementById('panel-result')?.classList.contains('hidden') ||
        !document.getElementById('panel-confirm')?.classList.contains('hidden');

      const k = e.key.toLowerCase();
      if (k === 'i') this.toggleModal('panel-inventory');
      else if (k === 'c') this.toggleModal('panel-crafting');
      else if (k === 't') this.toggleModal('panel-shop');
      else if (k === 'b') this.toggleModal('panel-building');
      else if (k === 'q') this.toggleModal('panel-quests');
      else if (k === 'k') this.toggleModal('panel-compendium');
      else if (k === 'j') this.toggleModal('panel-journal');
      else if (k === 'l') this.toggleModal('panel-leaderboard');
      else if (k === 'm') this.toggleModal('panel-map');
      else if (k === 'p') this.toggleModal('panel-character');
      else if (k === 'g') this.toggleModal('panel-dialog');
      else if (!blockingModalOpen && k === 'f') this.quickConsume(['ember_stew', 'cooked_meat', 'herb_bread', 'starlight_tea', 'berries', 'raw_meat', 'water_flask'], 'No food or drink in backpack!');
      else if (!blockingModalOpen && k === 'x') this.quickConsume(['healing_potion', 'antidote_elixir', 'stamina_tonic', 'rage_elixir', 'spirit_bell_relic'], 'No potion or elixir in backpack!');
      else if (!blockingModalOpen && e.key >= '1' && e.key <= '8') {
        const idx = Number(e.key) - 1;
        this.hud.selectedHotbarIndex = idx;
        const row = document.getElementById('hotbar-slots');
        if (row) {
          Array.from(row.children).forEach((el, i) => el.classList.toggle('selected', i === idx));
          if (row.children[idx]?.querySelector('img')) {
            this.hud.triggerHotbarCooldown(idx);
            this.panels.useSlot(idx);
          }
        }
      }
    });
  }
}
