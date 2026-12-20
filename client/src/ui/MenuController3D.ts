import { SKIN_HEX } from '../core/constants.ts';
import type { GameSettings, RoomState } from '../core/types.ts';
import type { NetworkClient } from '../network/NetworkClient.ts';
import type { AudioEngine } from '../systems/AudioEngine.ts';
import type { GameWorld3D } from '../scenes/GameWorld3D.ts';
import type { HUD3D } from './HUD3D.ts';
import type { Panels3D } from './Panels3D.ts';

/**
 * Coordinates Main Menu, Auth (Guest/Login/Register), Create/Join Room,
 * Room Lobby (Host controls), Pause Menu, Settings, and Global Hotkeys.
 */
export class MenuController3D {
  public activeScreen = 'screen-main-menu';
  public selectedSkin = 'emerald';

  constructor(
    private readonly network: NetworkClient,
    private readonly audio: AudioEngine,
    private readonly hud: HUD3D,
    private readonly panels: Panels3D,
    private readonly settings: GameSettings,
    private readonly getWorld: () => GameWorld3D | null,
    private readonly quickConsume: (ids: string[], emptyMsg: string) => void
  ) {
    this._initSwatches();
    this._bindAuth();
    this._bindMenus();
    this._bindRooms();
    this._bindInGameButtons();
    this._bindSettings();
    this._bindHotkeys();
  }

  toast(message: string, type = 'info'): void {
    if (!message) return;
    const stack = document.getElementById('toast-stack')!;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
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
  }

  openModal(id: string): void {
    this.closeAllModals();
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('hidden');
    if (id === 'panel-inventory') this.panels.renderInventory();
    if (id === 'panel-crafting') this.panels.renderCrafting();
    if (id === 'panel-building') this.panels.renderBuildingPalette();
    if (id === 'panel-quests') this.panels.renderQuests();
    if (id === 'panel-map') this.panels.renderWorldMap();
    if (id === 'panel-character') this.panels.renderCharacterStats();
  }

  toggleModal(id: string): void {
    const el = document.getElementById(id);
    if (!el) return;
    if (!el.classList.contains('hidden')) this.closeAllModals();
    else this.openModal(id);
  }

  closeAllModals(): void {
    document.querySelectorAll('.game-modal').forEach((m) => m.classList.add('hidden'));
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
    } else {
      pill.textContent = 'Not Signed In';
      pill.classList.remove('online');
      saveBtn.classList.add('hidden');
      outBtn.classList.add('hidden');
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

  private _initSwatches(): void {
    const row = document.getElementById('skin-swatch-row')!;
    row.innerHTML = '';
    for (const [id, hex] of Object.entries(SKIN_HEX)) {
      const div = document.createElement('div');
      div.className = `skin-swatch${id === this.selectedSkin ? ' selected' : ''}`;
      div.style.background = hex;
      div.dataset.skin = id;
      div.addEventListener('click', () => this._selectSkin(id));
      row.appendChild(div);
    }
  }

  private _selectSkin(id: string): void {
    this.selectedSkin = id;
    document.querySelectorAll<HTMLElement>('.skin-swatch').forEach((s) => s.classList.toggle('selected', s.dataset.skin === id));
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

    document.getElementById('btn-auth-register')!.addEventListener('click', async () => {
      this.audio.unlock();
      try {
        await this.network.register({
          username: (document.getElementById('input-reg-user') as HTMLInputElement).value.trim(),
          password: (document.getElementById('input-reg-pass') as HTMLInputElement).value,
          characterClass: (document.getElementById('select-hero-class') as HTMLSelectElement).value,
          skinColor: this.selectedSkin
        });
        this.syncAuthStatus();
        this.toast('Account registered cleanly!', 'success');
      } catch (err) { this.toast((err as Error).message, 'error'); }
    });

    document.getElementById('btn-save-profile')!.addEventListener('click', async () => {
      try {
        await this.network.updateProfile({
          name: (document.getElementById('input-hero-name') as HTMLInputElement).value.trim(),
          characterClass: (document.getElementById('select-hero-class') as HTMLSelectElement).value,
          skinColor: this.selectedSkin
        });
        this.syncAuthStatus();
        this.toast('Character profile saved!', 'success');
      } catch (err) { this.toast((err as Error).message, 'error'); }
    });

    document.getElementById('btn-signout')!.addEventListener('click', () => {
      this.network.clearSession();
      this.syncAuthStatus();
      this.toast('Signed out.', 'info');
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

    document.getElementById('btn-menu-settings')!.addEventListener('click', () => this.openModal('panel-settings'));
    document.getElementById('btn-menu-credits')!.addEventListener('click', () => this.openModal('panel-credits'));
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

    document.getElementById('btn-apply-lobby-settings')!.addEventListener('click', async () => {
      const res = await this.network.send('room:settings', {
        difficulty: (document.getElementById('lobby-set-difficulty') as HTMLSelectElement).value,
        dayLengthSec: Number((document.getElementById('lobby-set-daylen') as HTMLSelectElement).value),
        maxPlayers: Number((document.getElementById('lobby-set-max') as HTMLSelectElement).value)
      });
      if (res.ok) this.toast('Host settings applied!', 'success');
      else this.toast(res.error, 'error');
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
            <strong>${r.name}</strong> <span class="code-pill-sm">${r.code}</span>
            <div class="muted-text" style="margin:2px 0">World: ${r.worldName} • ${r.difficulty.toUpperCase()} • ${r.playerCount}/${r.maxPlayers} Players</div>
          </div>
          <button class="px-btn px-btn-primary px-btn-sm">JOIN</button>
        `;
        card.querySelector('button')!.addEventListener('click', () => this.joinRoom(r.code));
        el.appendChild(card);
      }
    } catch (err) {
      el.innerHTML = `<p class="muted-text">Error: ${(err as Error).message}</p>`;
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
    (document.getElementById('lobby-set-daylen') as HTMLSelectElement).value = String(room.settings?.dayLengthSec || 240);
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
      row.innerHTML = `<span><span style="display:inline-block;width:10px;height:10px;background:${SKIN_HEX[p.skinColor] || '#48c774'};margin-right:6px"></span><strong>${p.displayName}</strong> (${p.characterClass}) ${p.isHost ? '👑 HOST' : '✓ READY'}</span>`;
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

    const saveNow = async () => {
      const res = await this.network.send('game:save');
      if (res.ok) this.toast(res.message || 'World & inventory saved!', 'success');
      else this.toast(res.error || 'Save failed.', 'error');
    };
    document.getElementById('btn-hud-save')!.addEventListener('click', saveNow);
    document.getElementById('btn-pause-save')!.addEventListener('click', saveNow);
    document.getElementById('btn-hud-pause')!.addEventListener('click', () => this.toggleModal('panel-pause'));
    document.getElementById('btn-pause-resume')!.addEventListener('click', () => this.closeAllModals());
    document.getElementById('btn-pause-settings')!.addEventListener('click', () => this.openModal('panel-settings'));
    document.getElementById('btn-pause-leave')!.addEventListener('click', async () => {
      await this.network.send('game:save');
      await this.network.send('room:leave');
      this.network.currentRoom = null;
      this.audio.stopBgm();
      this.getWorld()?.resetWorld();
      document.getElementById('chat-messages')!.innerHTML = '';
      this.showScreen('screen-main-menu');
    });
  }

  private _bindSettings(): void {
    const apply = () => {
      this.settings.masterVolume = Number((document.getElementById('set-master-vol') as HTMLInputElement).value);
      this.settings.bgmVolume = Number((document.getElementById('set-bgm-vol') as HTMLInputElement).value);
      this.settings.sfxVolume = Number((document.getElementById('set-sfx-vol') as HTMLInputElement).value);
      this.settings.muted = (document.getElementById('set-mute') as HTMLInputElement).checked;
      this.settings.shadowsEnabled = (document.getElementById('set-shadows') as HTMLInputElement).checked;
      this.settings.showMinimap = (document.getElementById('set-minimap') as HTMLInputElement).checked;
      this.settings.showDamageNumbers = (document.getElementById('set-dmg-nums') as HTMLInputElement).checked;

      this.audio.updateSettings(this.settings);
      const world = this.getWorld();
      if (world) {
        world.renderer.setShadowsEnabled(this.settings.shadowsEnabled);
        world.vfx.showDamageNumbers = this.settings.showDamageNumbers;
      }
    };
    ['set-master-vol', 'set-bgm-vol', 'set-sfx-vol', 'set-mute', 'set-shadows', 'set-minimap', 'set-dmg-nums'].forEach((id) => {
      document.getElementById(id)!.addEventListener('input', apply);
      document.getElementById(id)!.addEventListener('change', apply);
    });
  }

  private _bindHotkeys(): void {
    window.addEventListener('keydown', (e) => {
      if (this.activeScreen !== 'playing') return;
      const tag = document.activeElement?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        if (typing) { (document.activeElement as HTMLElement).blur(); return; }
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
      if (typing) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        (document.getElementById('chat-input') as HTMLInputElement).focus();
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'i') this.toggleModal('panel-inventory');
      else if (k === 'c') this.toggleModal('panel-crafting');
      else if (k === 'b') this.toggleModal('panel-building');
      else if (k === 'q') this.toggleModal('panel-quests');
      else if (k === 'm') this.toggleModal('panel-map');
      else if (k === 'p') this.toggleModal('panel-character');
      else if (k === 'f') this.quickConsume(['cooked_meat', 'berries', 'raw_meat', 'water_flask'], 'No food/water in backpack!');
      else if (k === 'h') this.quickConsume(['healing_potion', 'cooked_meat', 'berries'], 'No healing potion or food!');
      else if (e.key >= '1' && e.key <= '8') {
        const idx = Number(e.key) - 1;
        this.hud.selectedHotbarIndex = idx;
        this.panels.useSlot(idx);
      }
    });
  }
}
