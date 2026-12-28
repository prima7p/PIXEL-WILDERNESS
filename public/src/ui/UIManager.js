import { SKIN_HEX } from '../config/clientConfig.js';
import { HUDController } from './HUDController.js';
import { InventoryUI } from './InventoryUI.js';
import { CraftingUI } from './CraftingUI.js';
import { BuildingUI } from './BuildingUI.js';
import { QuestMapUI } from './QuestMapUI.js';
import { ChatUI } from './ChatUI.js';

/**
 * Coordinates all Screens (Main Menu, Create Room, Join Room, Lobby, Gameplay HUD),
 * Modals, Settings, Authentication, and Keyboard Shortcuts.
 */
export class UIManager {
  constructor(app) {
    this.app = app;
    this.selectedSkin = 'emerald';
    this.activeScreen = 'screen-main-menu';

    this.hud = new HUDController(app);
    this.inventoryUI = new InventoryUI(app);
    this.craftingUI = new CraftingUI(app);
    this.buildingUI = new BuildingUI(app);
    this.questMapUI = new QuestMapUI(app);
    this.chatUI = new ChatUI(app);

    this._initSkinSwatches();
    this._bindAuthUI();
    this._bindMenuUI();
    this._bindRoomUI();
    this._bindInGameUI();
    this._bindSettingsUI();
    this._bindKeyboardShortcuts();
  }

  toast(message, type = 'info') {
    if (!message) return;
    const stack = document.getElementById('toast-stack');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 250);
    }, 3000);
  }

  showScreen(screenId) {
    this.activeScreen = screenId;
    document.querySelectorAll('.screen-overlay').forEach((s) => {
      s.classList.toggle('active', s.id === screenId);
    });
    this.hud.setVisible(screenId === 'playing');
    if (screenId !== 'playing') {
      this.closeAllModals();
    }
  }

  openModal(modalId) {
    this.closeAllModals();
    const el = document.getElementById(modalId);
    if (!el) return;
    el.classList.remove('hidden', 'panel-anim-paused');

    if (modalId === 'panel-inventory') {
      this.inventoryUI.onVisibilityChange(true);
      this.inventoryUI.render();
    }
    if (modalId === 'panel-crafting') this.craftingUI.render();
    if (modalId === 'panel-building') this.buildingUI.renderPalette();
    if (modalId === 'panel-quests') this.questMapUI.renderQuests();
    if (modalId === 'panel-map') this.questMapUI.renderWorldMap();
    if (modalId === 'panel-character') this.questMapUI.renderCharacterStats();
  }

  toggleModal(modalId) {
    const el = document.getElementById(modalId);
    if (!el) return;
    if (!el.classList.contains('hidden')) {
      this.closeAllModals();
    } else {
      this.openModal(modalId);
    }
  }

  closeAllModals() {
    const invWasOpen = !document.getElementById('panel-inventory')?.classList.contains('hidden');
    document.querySelectorAll('.game-modal').forEach((m) => m.classList.add('hidden', 'panel-anim-paused'));
    if (invWasOpen) this.inventoryUI.onVisibilityChange(false);
  }

  hasOpenModal() {
    return Array.from(document.querySelectorAll('.game-modal')).some((m) => !m.classList.contains('hidden'));
  }

  onBuildModeChanged(buildingName) {
    this.hud.setBuildHint(buildingName);
  }

  syncAuthStatus() {
    const pill = document.getElementById('auth-status-pill');
    const saveBtn = document.getElementById('btn-save-profile');
    const user = this.app.network.user;
    const profile = this.app.network.playerProfile;

    if (user && profile) {
      pill.textContent = `${profile.name} (Lv.${profile.level})${user.isGuest ? ' • Guest' : ''}`;
      pill.classList.add('online');
      saveBtn.classList.remove('hidden');
      document.getElementById('input-hero-name').value = profile.name || user.username;
      document.getElementById('select-hero-class').value = profile.characterClass || 'ranger';
      this._selectSkin(profile.skinColor || 'emerald');
    } else {
      pill.textContent = 'Not Signed In';
      pill.classList.remove('online');
      saveBtn.classList.add('hidden');
    }
  }

  async ensureSignedIn() {
    if (this.app.network.user && this.app.network.socket?.connected) {
      return true;
    }
    const name = document.getElementById('input-hero-name').value.trim() ||
      document.getElementById('input-guest-name').value.trim() || 'Explorer';
    const characterClass = document.getElementById('select-hero-class').value;
    try {
      if (this.app.network.user && !this.app.network.socket?.connected) {
        await this.app.network.connectSocket();
      } else {
        await this.app.network.loginAsGuest({
          name,
          characterClass,
          skinColor: this.selectedSkin
        });
      }
      this.syncAuthStatus();
      return true;
    } catch (err) {
      this.toast(err.message, 'error');
      return false;
    }
  }

  _initSkinSwatches() {
    const row = document.getElementById('skin-swatch-row');
    row.innerHTML = '';
    for (const [id, hex] of Object.entries(SKIN_HEX)) {
      const div = document.createElement('div');
      div.className = `skin-swatch${id === this.selectedSkin ? ' selected' : ''}`;
      div.style.background = hex;
      div.title = id;
      div.dataset.skin = id;
      div.addEventListener('click', () => this._selectSkin(id));
      row.appendChild(div);
    }
  }

  _selectSkin(id) {
    this.selectedSkin = id;
    document.querySelectorAll('.skin-swatch').forEach((s) => {
      s.classList.toggle('selected', s.dataset.skin === id);
    });
  }

  _bindAuthUI() {
    document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.authTab;
        document.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.auth-tab-pane').forEach((p) => {
          p.classList.toggle('active', p.id === `auth-tab-${tab}`);
        });
      });
    });

    document.getElementById('btn-auth-guest').addEventListener('click', async () => {
      this.app.audio.unlock();
      const name = document.getElementById('input-guest-name').value.trim() ||
        document.getElementById('input-hero-name').value.trim() || 'Survivor';
      const characterClass = document.getElementById('select-hero-class').value;
      try {
        await this.app.network.loginAsGuest({ name, characterClass, skinColor: this.selectedSkin });
        this.syncAuthStatus();
        this.toast(`Welcome, ${this.app.network.playerProfile.name}!`, 'success');
      } catch (err) {
        this.toast(err.message, 'error');
      }
    });

    document.getElementById('btn-auth-login').addEventListener('click', async () => {
      this.app.audio.unlock();
      const username = document.getElementById('input-login-user').value.trim();
      const password = document.getElementById('input-login-pass').value;
      try {
        await this.app.network.login({ username, password });
        this.syncAuthStatus();
        this.toast(`Logged in as ${username}! Saved character loaded.`, 'success');
      } catch (err) {
        this.toast(err.message, 'error');
      }
    });

    document.getElementById('btn-auth-register').addEventListener('click', async () => {
      this.app.audio.unlock();
      const username = document.getElementById('input-reg-user').value.trim();
      const password = document.getElementById('input-reg-pass').value;
      const characterClass = document.getElementById('select-hero-class').value;
      try {
        await this.app.network.register({
          username,
          password,
          characterClass,
          skinColor: this.selectedSkin
        });
        this.syncAuthStatus();
        this.toast(`Account created! Welcome to Pixel Wilderness, ${username}!`, 'success');
      } catch (err) {
        this.toast(err.message, 'error');
      }
    });

    document.getElementById('btn-save-profile').addEventListener('click', async () => {
      try {
        await this.app.network.updateProfile({
          name: document.getElementById('input-hero-name').value.trim(),
          characterClass: document.getElementById('select-hero-class').value,
          skinColor: this.selectedSkin
        });
        this.syncAuthStatus();
        this.toast('Hero profile saved!', 'success');
      } catch (err) {
        this.toast(err.message, 'error');
      }
    });
  }

  _bindMenuUI() {
    document.querySelectorAll('[data-close-screen]').forEach((btn) => {
      btn.addEventListener('click', () => this.showScreen(btn.dataset.closeScreen));
    });
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeAllModals());
    });

    // Quick Play: creates a multiplayer-ready room and launches immediately!
    document.getElementById('btn-menu-play').addEventListener('click', async () => {
      this.app.audio.unlock();
      this.app.audio.playSfx('ui_click');
      if (!(await this.ensureSignedIn())) return;
      const res = await this.app.network.send('room:create', {
        name: `${this.app.network.playerProfile.name}'s Wilderness`,
        maxPlayers: 4,
        difficulty: 'normal',
        autoStart: true,
        displayName: document.getElementById('input-hero-name').value.trim() || this.app.network.playerProfile.name,
        characterClass: document.getElementById('select-hero-class').value,
        skinColor: this.selectedSkin
      });
      if (!res.ok) this.toast(res.error || 'Could not start world.', 'error');
    });

    document.getElementById('btn-menu-multiplayer').addEventListener('click', async () => {
      this.app.audio.unlock();
      if (!(await this.ensureSignedIn())) return;
      this.showScreen('screen-join-room');
      this.refreshRoomList();
    });

    document.getElementById('btn-menu-join').addEventListener('click', async () => {
      this.app.audio.unlock();
      if (!(await this.ensureSignedIn())) return;
      this.showScreen('screen-join-room');
      this.refreshRoomList();
    });

    document.getElementById('btn-menu-create').addEventListener('click', async () => {
      this.app.audio.unlock();
      if (!(await this.ensureSignedIn())) return;
      await this._populateSavedWorlds();
      this.showScreen('screen-create-room');
    });

    document.getElementById('btn-menu-settings').addEventListener('click', () => {
      this.openModal('panel-settings');
    });

    document.getElementById('btn-menu-credits').addEventListener('click', () => {
      this.openModal('panel-credits');
    });

    document.getElementById('btn-menu-exit').addEventListener('click', () => {
      this.app.network.clearSession();
      this.syncAuthStatus();
      this.toast('Signed out cleanly.', 'info');
    });
  }

  async _populateSavedWorlds() {
    const sel = document.getElementById('create-saved-world');
    sel.innerHTML = '<option value="">-- Create Brand New World --</option>';
    try {
      const worlds = await this.app.network.fetchWorlds();
      for (const w of worlds) {
        const opt = document.createElement('option');
        opt.value = w.id;
        opt.textContent = `${w.name} (Day ${w.day_number}, Seed ${w.seed})`;
        sel.appendChild(opt);
      }
    } catch {}
  }

  _bindRoomUI() {
    const createRoom = async (autoStart) => {
      if (!(await this.ensureSignedIn())) return;
      const payload = {
        name: document.getElementById('create-room-name').value.trim() || 'Wilderness Base',
        seed: document.getElementById('create-world-seed').value || undefined,
        maxPlayers: Number(document.getElementById('create-max-players').value),
        difficulty: document.getElementById('create-difficulty').value,
        dayLengthSec: Number(document.getElementById('create-day-length').value),
        worldId: document.getElementById('create-saved-world').value || undefined,
        displayName: document.getElementById('input-hero-name').value.trim() || this.app.network.playerProfile.name,
        characterClass: document.getElementById('select-hero-class').value,
        skinColor: this.selectedSkin,
        autoStart
      };
      const res = await this.app.network.send('room:create', payload);
      if (!res.ok) {
        this.toast(res.error || 'Failed to create room.', 'error');
        return;
      }
      if (!autoStart) {
        this.renderLobby(res.room);
        this.showScreen('screen-lobby');
      }
    };

    document.getElementById('btn-confirm-create-room').addEventListener('click', () => createRoom(false));
    document.getElementById('btn-confirm-create-instant').addEventListener('click', () => createRoom(true));

    document.getElementById('btn-refresh-rooms').addEventListener('click', () => this.refreshRoomList());

    document.getElementById('btn-join-by-code').addEventListener('click', () => {
      const code = document.getElementById('join-room-code').value.trim().toUpperCase();
      if (!code) return this.toast('Enter a room code first.', 'error');
      this.joinRoomByCode(code);
    });

    document.getElementById('btn-copy-code').addEventListener('click', () => {
      const code = document.getElementById('lobby-room-code').textContent;
      navigator.clipboard?.writeText(code).catch(() => {});
      this.toast(`Copied room code: ${code}`, 'success');
    });

    document.getElementById('btn-leave-lobby').addEventListener('click', async () => {
      await this.app.network.send('room:leave');
      this.app.network.currentRoom = null;
      this.showScreen('screen-main-menu');
    });

    document.getElementById('btn-apply-lobby-settings').addEventListener('click', async () => {
      const res = await this.app.network.send('room:settings', {
        difficulty: document.getElementById('lobby-set-difficulty').value,
        dayLengthSec: Number(document.getElementById('lobby-set-daylen').value),
        maxPlayers: Number(document.getElementById('lobby-set-max').value)
      });
      if (res.ok) this.toast('Room settings updated!', 'success');
      else this.toast(res.error, 'error');
    });

    document.getElementById('btn-start-game').addEventListener('click', async () => {
      const res = await this.app.network.send('room:start');
      if (!res.ok) this.toast(res.error, 'error');
    });
  }

  async refreshRoomList() {
    const container = document.getElementById('room-list-container');
    container.innerHTML = '<p class="muted-text">Loading active multiplayer rooms...</p>';
    try {
      const rooms = await this.app.network.fetchRooms();
      if (rooms.length === 0) {
        container.innerHTML = '<p class="muted-text">No active rooms right now. Click "Create World / Room" to host one!</p>';
        return;
      }
      const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      container.innerHTML = '';
      for (const r of rooms) {
        const card = document.createElement('div');
        card.className = 'room-card';
        card.innerHTML = `
          <div>
            <strong>${esc(r.name)}</strong> <span class="code-pill-sm">${esc(r.code)}</span>
            <div class="muted-text" style="margin:2px 0">World: ${esc(r.worldName)} • ${esc(r.difficulty.toUpperCase())} • ${esc(r.status.toUpperCase())} • ${r.playerCount}/${r.maxPlayers} Players</div>
          </div>
          <button class="px-btn px-btn-primary px-btn-sm">JOIN</button>
        `;
        card.querySelector('button').addEventListener('click', () => this.joinRoomByCode(r.code));
        container.appendChild(card);
      }
    } catch (err) {
      const escErr = String(err?.message || err).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      container.innerHTML = `<p class="muted-text">Error: ${escErr}</p>`;
    }
  }

  async joinRoomByCode(code) {
    if (!(await this.ensureSignedIn())) return;
    const res = await this.app.network.send('room:join', {
      roomCode: code,
      displayName: document.getElementById('input-hero-name').value.trim() || this.app.network.playerProfile.name,
      characterClass: document.getElementById('select-hero-class').value,
      skinColor: this.selectedSkin
    });
    if (!res.ok) {
      this.toast(res.error || 'Could not join room.', 'error');
      return;
    }
    if (res.room.status === 'playing') {
      this.showScreen('playing');
    } else {
      this.renderLobby(res.room);
      this.showScreen('screen-lobby');
    }
  }

  renderLobby(room) {
    if (!room) return;
    document.getElementById('lobby-room-title').textContent = room.name;
    document.getElementById('lobby-room-code').textContent = room.code;
    document.getElementById('lobby-world-seed').textContent = room.seed;
    document.getElementById('lobby-player-count').textContent = `${room.players.length}/${room.maxPlayers}`;

    const isHost = room.hostUserId === this.app.network.user?.id;
    const diffSel = document.getElementById('lobby-set-difficulty');
    const daySel = document.getElementById('lobby-set-daylen');
    const diffVal = room.settings?.difficulty || 'normal';
    const dayVal = String(room.settings?.dayLengthSec || 1440);
    if (Array.from(diffSel.options).some((o) => o.value === diffVal)) diffSel.value = diffVal;
    if (Array.from(daySel.options).some((o) => o.value === dayVal)) daySel.value = dayVal;
    document.getElementById('lobby-set-max').value = String(room.maxPlayers || 4);

    ['lobby-set-difficulty', 'lobby-set-daylen', 'lobby-set-max', 'btn-apply-lobby-settings'].forEach((id) => {
      document.getElementById(id).disabled = !isHost;
    });
    document.getElementById('btn-start-game').classList.toggle('hidden', !isHost);
    document.getElementById('lobby-waiting-hint').classList.toggle('hidden', isHost);

    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const list = document.getElementById('lobby-player-list');
    list.innerHTML = '';
    for (const p of room.players) {
      const row = document.createElement('div');
      row.className = 'lobby-player-row';
      row.innerHTML = `
        <span>
          <span style="display:inline-block;width:10px;height:10px;background:${SKIN_HEX[p.skinColor] || '#48c774'};margin-right:6px"></span>
          <strong>${esc(p.displayName)}</strong> (${esc(p.characterClass)}) ${p.isHost ? '👑 HOST' : ''}
        </span>
      `;
      if (isHost && !p.isHost) {
        const kick = document.createElement('button');
        kick.className = 'px-btn px-btn-danger px-btn-xs';
        kick.textContent = 'KICK';
        kick.addEventListener('click', () => {
          this.app.network.send('room:kick', { userId: p.userId });
        });
        row.appendChild(kick);
      }
      list.appendChild(row);
    }
  }

  _bindInGameUI() {
    document.querySelectorAll('[data-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.audio.playSfx('ui_click');
        this.toggleModal(`panel-${btn.dataset.panel}`);
      });
    });

    document.getElementById('btn-hud-save').addEventListener('click', () => this._saveGame());
    document.getElementById('btn-hud-pause').addEventListener('click', () => this.toggleModal('panel-pause'));

    document.getElementById('btn-pause-resume').addEventListener('click', () => this.closeAllModals());
    document.getElementById('btn-pause-save').addEventListener('click', () => this._saveGame());
    document.getElementById('btn-pause-settings').addEventListener('click', () => this.openModal('panel-settings'));
    document.getElementById('btn-pause-leave').addEventListener('click', async () => {
      await this.app.network.send('game:save');
      await this.app.network.send('room:leave');
      this.app.network.currentRoom = null;
      this.app.audio.stopBgm();
      window.PW_WORLD_SCENE?.resetWorld();
      this.chatUI.clear();
      this.showScreen('screen-main-menu');
    });
  }

  async _saveGame() {
    const res = await this.app.network.send('game:save');
    if (res.ok) this.toast(res.message || 'Progress saved!', 'success');
    else this.toast(res.error || 'Save failed.', 'error');
  }

  _bindSettingsUI() {
    const apply = () => {
      this.app.settings.masterVolume = Number(document.getElementById('set-master-vol').value);
      this.app.settings.bgmVolume = Number(document.getElementById('set-bgm-vol').value);
      this.app.settings.sfxVolume = Number(document.getElementById('set-sfx-vol').value);
      this.app.settings.muted = document.getElementById('set-mute').checked;
      this.app.settings.showMinimap = document.getElementById('set-minimap').checked;
      this.app.settings.showDamageNumbers = document.getElementById('set-dmg-nums').checked;

      this.app.audio.updateSettings(this.app.settings);
      if (window.PW_WORLD_SCENE?.vfx) {
        window.PW_WORLD_SCENE.vfx.showDamageNumbers = this.app.settings.showDamageNumbers;
      }
    };
    ['set-master-vol', 'set-bgm-vol', 'set-sfx-vol', 'set-mute', 'set-minimap', 'set-dmg-nums'].forEach((id) => {
      document.getElementById(id).addEventListener('input', apply);
      document.getElementById(id).addEventListener('change', apply);
    });
  }

  _bindKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      if (this.activeScreen !== 'playing') return;
      const tag = document.activeElement?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        if (typing) {
          document.activeElement.blur();
          return;
        }
        if (window.PW_WORLD_SCENE?.buildPreview?.activeType) {
          window.PW_WORLD_SCENE.buildPreview.cancel();
          this.onBuildModeChanged(null);
          return;
        }
        if (this.hasOpenModal()) {
          this.closeAllModals();
        } else {
          this.openModal('panel-pause');
        }
        return;
      }

      if (typing) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        this.chatUI.focusInput();
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'i') this.toggleModal('panel-inventory');
      else if (k === 'c') this.toggleModal('panel-crafting');
      else if (k === 'b') this.toggleModal('panel-building');
      else if (k === 'q') this.toggleModal('panel-quests');
      else if (k === 'm') this.toggleModal('panel-map');
      else if (k === 'p') this.toggleModal('panel-character');
      else if (k === 'f') this._quickConsume(['cooked_meat', 'berries', 'raw_meat', 'water_flask'], 'No food/water in backpack!');
      else if (k === 'h') this._quickConsume(['healing_potion', 'cooked_meat', 'berries'], 'No healing potion or food in backpack!');
      else if (e.key >= '1' && e.key <= '8') {
        this.hud.activateHotbarSlot(Number(e.key) - 1);
      }
    });
  }

  _quickConsume(priorityIds, emptyMsg) {
    const slots = this.app.state.inventory?.slots || [];
    for (const id of priorityIds) {
      const idx = slots.findIndex((s) => s && s.itemId === id && s.quantity > 0);
      if (idx !== -1) {
        this.inventoryUI.useSlot(idx);
        return;
      }
    }
    this.toast(emptyMsg, 'info');
  }
}
