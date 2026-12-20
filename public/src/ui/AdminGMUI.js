/**
 * In-Game Game Master (GM) & Admin Sandbox Control Panel ([F9] / 👑 GM Dock Button).
 * Authorized server-side for Room Hosts and Server Admins (role === 'admin').
 */
export class AdminGMUI {
  constructor(app) {
    this.app = app;
    this.activeTab = 'world';
  }

  isServerAdmin() {
    return (this.app.network.user?.role || 'player') === 'admin';
  }

  isRoomHost() {
    const uid = this.app.network.user?.id;
    const room = this.app.network.currentRoom;
    return Boolean(uid && room && room.hostUserId === uid);
  }

  canUseGM() {
    return this.isServerAdmin() || this.isRoomHost();
  }

  syncVisibility() {
    const hudBtn = document.getElementById('btn-hud-gm');
    if (hudBtn) hudBtn.classList.toggle('hidden', !this.canUseGM());

    const dashLink = document.getElementById('btn-menu-admin-dash');
    if (dashLink) dashLink.classList.toggle('hidden', !this.isServerAdmin());
  }

  async _exec(payload) {
    const res = await this.app.network.send('admin:action', payload);
    if (res?.ok) {
      this.app.audio?.playSfx('ui_click');
      if (res.message) this.app.ui.toast(res.message, 'success');
      this.render();
    } else {
      this.app.ui.toast(res?.error || 'GM action failed.', 'error');
    }
    return res;
  }

  render() {
    const tabsRow = document.getElementById('gm-tabs-row');
    const body = document.getElementById('gm-tab-body');
    const badge = document.getElementById('gm-role-badge');
    if (!tabsRow || !body) return;

    if (badge) {
      badge.textContent = this.isServerAdmin() ? 'SERVER ADMIN' : 'ROOM HOST GM';
      badge.className = `gm-role-pill ${this.isServerAdmin() ? 'admin' : 'host'}`;
    }

    const tabs = [
      { id: 'world', label: '🌍 World & Raid' },
      { id: 'spawner', label: '🎁 Spawner & Cheats' },
      { id: 'warp', label: '🧭 Teleport & Warp' },
      { id: 'players', label: '👥 Players & Room' }
    ];
    tabsRow.innerHTML = tabs
      .map(
        (t) =>
          `<button type="button" class="px-tab${this.activeTab === t.id ? ' active' : ''}" data-gm-tab="${t.id}">${t.label}</button>`
      )
      .join('');
    tabsRow.querySelectorAll('[data-gm-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.gmTab;
        this.app.audio?.playSfx('ui_click');
        this.render();
      });
    });

    if (this.activeTab === 'world') this._renderWorldTab(body);
    else if (this.activeTab === 'spawner') this._renderSpawnerTab(body);
    else if (this.activeTab === 'warp') this._renderWarpTab(body);
    else this._renderPlayersTab(body);
  }

  _renderWorldTab(body) {
    body.innerHTML = `
      <div class="gm-section">
        <h3>TIME OF DAY &amp; WEATHER DIRECTOR</h3>
        <div class="gm-btn-row">
          <button type="button" class="px-btn px-btn-sm" data-gm-time="day">☀ DAY</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-time="dusk">🌇 DUSK</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-time="night">🌙 NIGHT</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-weather="clear">CLEAR</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-weather="rain">🌧 RAIN</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-weather="snow">❄ SNOW</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-weather="sandstorm">🏜 SANDSTORM</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-weather="fog">🌫 FOG</button>
        </div>
      </div>

      <div class="gm-section">
        <h3>RAIDS, BOSSES &amp; BATTLEFIELD CONTROL</h3>
        <div class="gm-btn-row">
          <button type="button" class="px-btn px-btn-danger px-btn-sm" data-gm-act="trigger_bloodmoon">🩸 TRIGGER BLOOD MOON</button>
          <button type="button" class="px-btn px-btn-accent px-btn-sm" data-gm-act="spawn_wave">⚔ SPAWN RAID WAVE</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-act="clear_monsters">💥 CLEAR MONSTERS</button>
          <button type="button" class="px-btn px-btn-primary px-btn-sm" data-gm-save>💾 FORCE SAVE</button>
        </div>
        <div class="gm-inline-row" style="margin-top:8px">
          <select class="gm-boss-sel">
            <option value="">Nearest Biome Boss</option>
            <option value="forest_guardian">Forest Guardian (Green Forest)</option>
            <option value="frost_titan">Frost Titan (Snow Mountain)</option>
            <option value="sand_colossus">Sand Colossus (Desert)</option>
            <option value="swamp_hydra">Swamp Hydra (Dark Swamp)</option>
            <option value="ancient_dragon">Ancient Dragon (Ancient Dungeon)</option>
          </select>
          <button type="button" class="px-btn px-btn-danger px-btn-sm gm-boss-btn">☠ SUMMON BOSS</button>
        </div>
      </div>

      <div class="gm-section">
        <h3>ROOM ANNOUNCEMENT BROADCAST</h3>
        <div class="gm-inline-row">
          <input type="text" class="gm-bcast-input" maxlength="200" placeholder="Broadcast banner to all players in room..." />
          <select class="gm-bcast-type" style="width:120px">
            <option value="warning">WARNING</option>
            <option value="danger">DANGER</option>
            <option value="success">SUCCESS</option>
            <option value="info">INFO</option>
          </select>
          <button type="button" class="px-btn px-btn-accent px-btn-sm gm-bcast-btn">📢 SEND</button>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-gm-time]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: 'set_time', preset: b.dataset.gmTime }))
    );
    body.querySelectorAll('[data-gm-weather]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: 'set_weather', weather: b.dataset.gmWeather }))
    );
    body.querySelectorAll('[data-gm-act]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: b.dataset.gmAct }))
    );
    body.querySelector('[data-gm-save]')?.addEventListener('click', () => this.app.ui._saveGame());
    body.querySelector('.gm-boss-btn')?.addEventListener('click', () => {
      const bossType = body.querySelector('.gm-boss-sel')?.value || null;
      this._exec({ action: 'summon_boss', bossType });
    });
    body.querySelector('.gm-bcast-btn')?.addEventListener('click', () => {
      const inp = body.querySelector('.gm-bcast-input');
      const type = body.querySelector('.gm-bcast-type')?.value || 'warning';
      if (inp?.value.trim()) {
        this._exec({ action: 'broadcast', text: inp.value.trim(), type });
        inp.value = '';
      }
    });
  }

  _renderSpawnerTab(body) {
    const snap = this.app.ui.hud.latestSnapshot;
    const self = (snap?.players || []).find((p) => p.id === this.app.state.selfPlayerId);
    const gm = self?.gm || { godMode: false, freeBuild: false, noCooldown: false };
    const items = Object.values(this.app.network.catalog?.items || {});

    body.innerHTML = `
      <div class="gm-section">
        <h3>SANDBOX &amp; CREATIVE TOGGLES</h3>
        <div class="gm-toggle-grid">
          <button type="button" class="gm-toggle-btn${gm.godMode ? ' on' : ''}" data-gm-flag="godMode">
            <strong>🛡 GOD MODE</strong>
            <span>${gm.godMode ? 'ACTIVE — Invincible & Full Vitals' : 'OFF — Normal Survival'}</span>
          </button>
          <button type="button" class="gm-toggle-btn${gm.freeBuild ? ' on' : ''}" data-gm-flag="freeBuild">
            <strong>🏗 FREE BUILD</strong>
            <span>${gm.freeBuild ? 'ACTIVE — Free Place & Upgrade' : 'OFF — Uses Materials'}</span>
          </button>
          <button type="button" class="gm-toggle-btn${gm.noCooldown ? ' on' : ''}" data-gm-flag="noCooldown">
            <strong>⚡ NO COOLDOWN</strong>
            <span>${gm.noCooldown ? 'ACTIVE — Instant Class Skills' : 'OFF — Normal Cooldown'}</span>
          </button>
        </div>
      </div>

      <div class="gm-section">
        <h3>1-CLICK SANDBOX PACKS &amp; BOOSTS</h3>
        <div class="gm-btn-row">
          <button type="button" class="px-btn px-btn-primary px-btn-sm" data-gm-pack="materials">📦 +99 ALL MATERIALS</button>
          <button type="button" class="px-btn px-btn-accent px-btn-sm" data-gm-pack="towers">🏰 ALL 10 TOWERS KIT</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-pack="gear">⚔ LEGENDARY GEAR</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-act="level_up">★ +1 LEVEL &amp; PERK</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-act="heal_player">💚 FULL HEAL</button>
        </div>
      </div>

      <div class="gm-section">
        <h3>CUSTOM ITEM SPAWNER</h3>
        <div class="gm-inline-row">
          <select class="gm-item-sel">
            ${items
              .map((it) => `<option value="${it.id}">[${(it.category || 'item').toUpperCase()}] ${it.name}</option>`)
              .join('')}
          </select>
          <input type="number" class="gm-item-qty" min="1" max="99" value="10" style="width:76px" />
          <button type="button" class="px-btn px-btn-primary px-btn-sm gm-spawn-item-btn">➕ SPAWN</button>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-gm-flag]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: 'toggle_gm', flag: b.dataset.gmFlag }))
    );
    body.querySelectorAll('[data-gm-pack]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: 'give_pack', pack: b.dataset.gmPack }))
    );
    body.querySelectorAll('[data-gm-act]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: b.dataset.gmAct }))
    );
    body.querySelector('.gm-spawn-item-btn')?.addEventListener('click', () => {
      const itemId = body.querySelector('.gm-item-sel')?.value;
      const quantity = Number(body.querySelector('.gm-item-qty')?.value) || 1;
      if (itemId) this._exec({ action: 'give_item', itemId, quantity });
    });
  }

  _renderWarpTab(body) {
    const overview = this.app.ui.hud.overviewMap;
    const landmarks = overview?.titanLandmarks || [];
    const shrines = overview?.bossShrines || [];

    body.innerHTML = `
      <div class="gm-section">
        <h3>QUICK ANCHORS &amp; 5 BIOMES</h3>
        <div class="gm-warp-grid">
          <button type="button" class="px-btn px-btn-primary px-btn-sm" data-warp="spawn">🏡 Spawn Plaza</button>
          <button type="button" class="px-btn px-btn-accent px-btn-sm" data-warp="core">💎 Sanctuary Core</button>
          <button type="button" class="px-btn px-btn-sm" data-warp="biome" data-key="green_forest">🌲 Green Forest</button>
          <button type="button" class="px-btn px-btn-sm" data-warp="biome" data-key="snow_mountain">❄ Snow Mountain</button>
          <button type="button" class="px-btn px-btn-sm" data-warp="biome" data-key="desert">🏜 Desert &amp; Oasis</button>
          <button type="button" class="px-btn px-btn-sm" data-warp="biome" data-key="dark_swamp">☠ Dark Swamp</button>
          <button type="button" class="px-btn px-btn-sm" data-warp="biome" data-key="ancient_dungeon">🏰 Ancient Dungeon</button>
        </div>
      </div>

      <div class="gm-section">
        <h3>5 TITAN LANDMARKS (128×128)</h3>
        <div class="gm-warp-grid">
          ${landmarks
            .map(
              (lm) =>
                `<button type="button" class="px-btn px-btn-sm" data-warp="landmark" data-key="${lm.id}">◈ ${lm.name}</button>`
            )
            .join('')}
        </div>
      </div>

      <div class="gm-section">
        <h3>5 BIOME BOSS SHRINES</h3>
        <div class="gm-warp-grid">
          ${shrines
            .map(
              (s) =>
                `<button type="button" class="px-btn px-btn-danger px-btn-sm" data-warp="boss" data-key="${s.bossType}">☠ ${s.bossType.replace(/_/g, ' ')}</button>`
            )
            .join('')}
        </div>
      </div>
    `;

    body.querySelectorAll('[data-warp]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: 'teleport', preset: b.dataset.warp, key: b.dataset.key }))
    );
  }

  _renderPlayersTab(body) {
    const room = this.app.network.currentRoom;
    const snap = this.app.ui.hud.latestSnapshot;
    const players = snap?.players || [];
    const selfId = this.app.state.selfPlayerId;
    const isAdmin = this.isServerAdmin();

    body.innerHTML = `
      <div class="gm-section">
        <h3>ROOM SETTINGS &amp; ACCESS</h3>
        <div class="gm-btn-row">
          <button type="button" class="px-btn px-btn-sm${room?.locked ? ' px-btn-danger' : ' px-btn-primary'}" data-gm-lock="${!room?.locked}">
            ${room?.locked ? '🔓 UNLOCK ROOM' : '🔒 LOCK ROOM'}
          </button>
          <button type="button" class="px-btn px-btn-sm" data-gm-diff="easy">EASY</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-diff="normal">NORMAL</button>
          <button type="button" class="px-btn px-btn-sm" data-gm-diff="hard">HARD</button>
          ${isAdmin ? '<a href="/admin" target="_blank" class="px-btn px-btn-accent px-btn-sm" style="text-decoration:none">🖥 OPEN /admin CONSOLE</a>' : ''}
        </div>
      </div>

      <div class="gm-section">
        <h3>ACTIVE PLAYERS IN ROOM (${players.length})</h3>
        <div class="gm-players-list">
          ${players
            .map(
              (p) => `
            <div class="gm-player-row">
              <div class="gm-p-info">
                <strong>${p.name}</strong> <span class="lvl-badge">LV ${p.level}</span>
                <span class="muted-text">${p.characterClass} • HP ${p.hp}/${p.maxHp} • ${p.biome.replace(/_/g, ' ')}</span>
              </div>
              <div class="gm-p-actions">
                <button type="button" class="px-btn px-btn-xs" data-p-act="heal_player" data-pid="${p.id}">HEAL</button>
                <button type="button" class="px-btn px-btn-xs" data-p-act="level_up" data-pid="${p.id}">+LVL</button>
                ${
                  p.id !== selfId
                    ? `
                  <button type="button" class="px-btn px-btn-xs" data-p-tp="${p.id}">TP TO</button>
                  <button type="button" class="px-btn px-btn-xs" data-p-summon="${p.id}">SUMMON</button>
                  <button type="button" class="px-btn px-btn-xs" data-p-mute="${p.userId}">MUTE 5m</button>
                  <button type="button" class="px-btn px-btn-xs px-btn-danger" data-p-kick="${p.userId}">KICK</button>
                  ${isAdmin ? `<button type="button" class="px-btn px-btn-xs px-btn-danger" data-p-ban="${p.userId}">BAN</button>` : ''}
                `
                    : '<span class="ready-pill">YOU</span>'
                }
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>
    `;

    body.querySelector('[data-gm-lock]')?.addEventListener('click', (e) => {
      this._exec({ action: 'room_lock', locked: e.currentTarget.dataset.gmLock === 'true' });
    });
    body.querySelectorAll('[data-gm-diff]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: 'set_difficulty', difficulty: b.dataset.gmDiff }))
    );
    body.querySelectorAll('[data-p-act]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: b.dataset.pAct, targetPlayerId: Number(b.dataset.pid) }))
    );
    body.querySelectorAll('[data-p-tp]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: 'teleport', preset: 'player', targetPlayerId: Number(b.dataset.pTp) }))
    );
    body.querySelectorAll('[data-p-summon]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: 'summon_player', targetPlayerId: Number(b.dataset.pSummon) }))
    );
    body.querySelectorAll('[data-p-mute]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: 'mute_player', targetUserId: Number(b.dataset.pMute), minutes: 5 }))
    );
    body.querySelectorAll('[data-p-kick]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: 'kick_player', targetUserId: Number(b.dataset.pKick) }))
    );
    body.querySelectorAll('[data-p-ban]').forEach((b) =>
      b.addEventListener('click', () => this._exec({ action: 'ban_player', targetUserId: Number(b.dataset.pBan), reason: 'Banned via In-Game GM Panel' }))
    );
  }
}
