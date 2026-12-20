(function () {
  let token = localStorage.getItem('pw_admin_token') || localStorage.getItem('pw_token') || '';
  let pollTimer = null;
  let modifiersDirty = false;

  const $ = (id) => document.getElementById(id);

  function toast(msg, kind = 'ok') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = msg;
    $('admin-toast-stack').appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(path, { ...opts, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function showGate(errText = '') {
    $('admin-login-gate').classList.remove('hidden');
    $('admin-dashboard').classList.add('hidden');
    $('btn-refresh-all').classList.add('hidden');
    $('btn-admin-logout').classList.add('hidden');
    $('admin-user-pill').classList.add('hidden');
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    const errEl = $('admin-login-err');
    if (errText) {
      errEl.textContent = errText;
      errEl.classList.remove('hidden');
    } else {
      errEl.classList.add('hidden');
    }
  }

  function showDashboard(username) {
    $('admin-login-gate').classList.add('hidden');
    $('admin-dashboard').classList.remove('hidden');
    $('btn-refresh-all').classList.remove('hidden');
    $('btn-admin-logout').classList.remove('hidden');
    $('admin-user-pill').textContent = `👑 ${username}`;
    $('admin-user-pill').classList.remove('hidden');
    refreshAll();
    if (!pollTimer) {
      pollTimer = setInterval(() => {
        if ($('chk-auto-poll').checked) refreshAll(true);
      }, 5000);
    }
  }

  function fmtUptime(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m ${s}s` : `${s}s`;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  async function refreshAll(silent = false) {
    try {
      const [ov, usr, aud] = await Promise.all([
        api('/api/admin/overview'),
        api(`/api/admin/users?search=${encodeURIComponent($('user-search-input').value.trim())}`),
        api('/api/admin/audit?limit=80')
      ]);
      renderOverview(ov);
      renderUsers(usr.users || []);
      renderAudit(aud.logs || []);
    } catch (err) {
      if (!silent) toast(err.message, 'err');
      if (err.message.includes('Admin') || err.message.includes('Authentication')) {
        showGate(err.message);
      }
    }
  }

  function renderOverview(ov) {
    $('kpi-players').textContent = ov.onlinePlayers;
    $('kpi-rooms').textContent = ov.activeRooms;
    $('kpi-monsters').textContent = ov.totalMonsters;
    $('kpi-towers').textContent = ov.totalTowers;
    $('kpi-users').textContent = ov.dbCounts?.registered ?? 0;
    $('kpi-banned').textContent = ov.dbCounts?.banned ?? 0;
    $('kpi-mem').textContent = `${ov.memoryMb} MB`;
    $('kpi-uptime').textContent = fmtUptime(ov.uptimeSec || 0);
    $('rooms-count-lbl').textContent = ov.rooms?.length || 0;

    if (!modifiersDirty && ov.modifiers) {
      $('mod-xp').value = ov.modifiers.xpMult;
      $('mod-mhp').value = ov.modifiers.monsterHpMult;
      $('mod-mdmg').value = ov.modifiers.monsterDmgMult;
      $('mod-bm').value = ov.modifiers.bloodMoonIntervalDays;
      syncModLabels();
    }

    const tbody = $('rooms-tbody');
    if (!ov.rooms || ov.rooms.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="muted" style="text-align:center;padding:14px">No active multiplayer rooms right now.</td></tr>';
      return;
    }

    tbody.innerHTML = ov.rooms
      .map(
        (r) => `
      <tr>
        <td><code>${esc(r.code)}</code></td>
        <td><strong>${esc(r.name)}</strong>${r.locked ? ' <span class="badge warn">LOCKED</span>' : ''}</td>
        <td><span class="badge ${r.status === 'playing' ? 'ok' : 'gm'}">${esc(r.status.toUpperCase())}</span> • ${esc(r.difficulty.toUpperCase())}</td>
        <td>Day ${r.dayNumber} (${esc(r.phase)})${r.isBloodMoon ? ' <span class="badge bad">BLOOD MOON</span>' : ''} • ${esc(r.weather)}</td>
        <td>${r.playerCount}/${r.maxPlayers}</td>
        <td>${r.monsters} mobs • ${r.towers} towers</td>
        <td>
          <div class="act-group">
            <button class="px-btn xs accent" data-room-msg="${esc(r.code)}">📢 MSG</button>
            <button class="px-btn xs primary" data-room-save="${esc(r.code)}">💾 SAVE</button>
            <button class="px-btn xs danger" data-room-close="${esc(r.code)}">✖ CLOSE</button>
          </div>
        </td>
      </tr>`
      )
      .join('');

    tbody.querySelectorAll('[data-room-save]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await api(`/api/admin/rooms/${b.dataset.roomSave}/save`, { method: 'POST' });
          toast(`Saved room ${b.dataset.roomSave}!`);
          refreshAll(true);
        } catch (e) { toast(e.message, 'err'); }
      })
    );
    tbody.querySelectorAll('[data-room-close]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm(`Force close room ${b.dataset.roomClose}?`)) return;
        try {
          await api(`/api/admin/rooms/${b.dataset.roomClose}/close`, { method: 'POST', body: '{}' });
          toast(`Closed room ${b.dataset.roomClose}.`);
          refreshAll(true);
        } catch (e) { toast(e.message, 'err'); }
      })
    );
    tbody.querySelectorAll('[data-room-msg]').forEach((b) =>
      b.addEventListener('click', async () => {
        const text = prompt(`Broadcast message to room ${b.dataset.roomMsg}:`);
        if (!text) return;
        try {
          await api(`/api/admin/rooms/${b.dataset.roomMsg}/broadcast`, {
            method: 'POST',
            body: JSON.stringify({ text, type: 'warning' })
          });
          toast(`Sent message to ${b.dataset.roomMsg}!`);
        } catch (e) { toast(e.message, 'err'); }
      })
    );
  }

  function renderUsers(users) {
    const tbody = $('users-tbody');
    if (users.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted" style="text-align:center;padding:14px">No users found.</td></tr>';
      return;
    }
    const now = Date.now();
    tbody.innerHTML = users
      .map((u) => {
        const isMuted = u.mutedUntil > now;
        const statusHtml = u.banned
          ? `<span class="badge bad" title="${esc(u.banReason)}">BANNED</span>`
          : isMuted
            ? '<span class="badge warn">MUTED</span>'
            : '<span class="badge ok">ACTIVE</span>';
        return `
        <tr>
          <td>#${u.id}</td>
          <td><strong>${esc(u.username)}</strong>${u.isGuest ? ' <span class="badge">GUEST</span>' : ''}<div class="muted" style="margin:0">${esc(u.heroName)}</div></td>
          <td>${esc(u.characterClass)} • <strong>Lv.${u.level}</strong></td>
          <td>
            <select class="role-sel" data-user-role="${u.id}">
              <option value="player" ${u.role === 'player' ? 'selected' : ''}>player</option>
              <option value="mod" ${u.role === 'mod' ? 'selected' : ''}>mod</option>
              <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>admin</option>
            </select>
          </td>
          <td>${statusHtml}</td>
          <td>
            <div class="act-group">
              <button class="px-btn xs" data-user-mute="${u.id}" data-muted="${isMuted ? '1' : '0'}">${isMuted ? 'UNMUTE' : 'MUTE 10m'}</button>
              <button class="px-btn xs ${u.banned ? 'primary' : 'danger'}" data-user-ban="${u.id}" data-banned="${u.banned ? '1' : '0'}">${u.banned ? 'UNBAN' : 'BAN'}</button>
              <button class="px-btn xs danger" data-user-del="${u.id}">DEL</button>
            </div>
          </td>
        </tr>`;
      })
      .join('');

    tbody.querySelectorAll('[data-user-role]').forEach((sel) =>
      sel.addEventListener('change', async () => {
        try {
          await api(`/api/admin/users/${sel.dataset.userRole}/role`, {
            method: 'POST',
            body: JSON.stringify({ role: sel.value })
          });
          toast(`Updated role to ${sel.value}!`);
          refreshAll(true);
        } catch (e) {
          toast(e.message, 'err');
          refreshAll(true);
        }
      })
    );
    tbody.querySelectorAll('[data-user-mute]').forEach((b) =>
      b.addEventListener('click', async () => {
        const minutes = b.dataset.muted === '1' ? 0 : 10;
        try {
          await api(`/api/admin/users/${b.dataset.userMute}/mute`, {
            method: 'POST',
            body: JSON.stringify({ minutes })
          });
          toast(minutes > 0 ? 'User muted for 10 minutes.' : 'User unmuted.');
          refreshAll(true);
        } catch (e) { toast(e.message, 'err'); }
      })
    );
    tbody.querySelectorAll('[data-user-ban]').forEach((b) =>
      b.addEventListener('click', async () => {
        const nextBan = b.dataset.banned !== '1';
        const reason = nextBan ? prompt('Ban reason (optional):') || 'Banned by Admin' : '';
        try {
          await api(`/api/admin/users/${b.dataset.userBan}/ban`, {
            method: 'POST',
            body: JSON.stringify({ banned: nextBan, reason })
          });
          toast(nextBan ? 'Account banned & disconnected.' : 'Account unbanned.');
          refreshAll(true);
        } catch (e) { toast(e.message, 'err'); }
      })
    );
    tbody.querySelectorAll('[data-user-del]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm(`Permanently delete user #${b.dataset.userDel}?`)) return;
        try {
          await api(`/api/admin/users/${b.dataset.userDel}`, { method: 'DELETE' });
          toast('User deleted.');
          refreshAll(true);
        } catch (e) { toast(e.message, 'err'); }
      })
    );
  }

  function renderAudit(logs) {
    const tbody = $('audit-tbody');
    if (logs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted" style="text-align:center;padding:14px">No audit events recorded yet.</td></tr>';
      return;
    }
    tbody.innerHTML = logs
      .map(
        (l) => `
      <tr>
        <td class="muted">${esc(l.created_at)}</td>
        <td><span class="badge ${esc(l.category)}">${esc((l.category || 'admin').toUpperCase())}</span></td>
        <td><strong>${esc(l.actor_name)}</strong></td>
        <td><code>${esc(l.action)}</code></td>
        <td>${esc(l.target)}</td>
        <td class="muted">${esc(l.details)}</td>
      </tr>`
      )
      .join('');
  }

  function syncModLabels() {
    $('val-xp-mult').textContent = `${Number($('mod-xp').value).toFixed(2)}×`;
    $('val-hp-mult').textContent = `${Number($('mod-mhp').value).toFixed(2)}×`;
    $('val-dmg-mult').textContent = `${Number($('mod-mdmg').value).toFixed(2)}×`;
    $('val-bm-days').textContent = $('mod-bm').value;
  }

  ['mod-xp', 'mod-mhp', 'mod-mdmg', 'mod-bm'].forEach((id) => {
    $(id).addEventListener('input', () => {
      modifiersDirty = true;
      syncModLabels();
    });
  });

  $('btn-apply-mods').addEventListener('click', async () => {
    try {
      await api('/api/admin/modifiers', {
        method: 'POST',
        body: JSON.stringify({
          xpMult: Number($('mod-xp').value),
          monsterHpMult: Number($('mod-mhp').value),
          monsterDmgMult: Number($('mod-mdmg').value),
          bloodMoonIntervalDays: Number($('mod-bm').value)
        })
      });
      modifiersDirty = false;
      toast('Live server balance modifiers applied!');
      refreshAll(true);
    } catch (e) { toast(e.message, 'err'); }
  });

  $('btn-reset-mods').addEventListener('click', () => {
    $('mod-xp').value = 1;
    $('mod-mhp').value = 1;
    $('mod-mdmg').value = 1;
    $('mod-bm').value = 3;
    syncModLabels();
    $('btn-apply-mods').click();
  });

  $('btn-global-bcast').addEventListener('click', async () => {
    const text = $('global-bcast-text').value.trim();
    const type = $('global-bcast-type').value;
    if (!text) return;
    try {
      const res = await api('/api/admin/broadcast', {
        method: 'POST',
        body: JSON.stringify({ text, type })
      });
      $('global-bcast-text').value = '';
      toast(`Broadcasted to ${res.roomsNotified} room(s)!`);
      refreshAll(true);
    } catch (e) { toast(e.message, 'err'); }
  });

  $('btn-user-search').addEventListener('click', () => refreshAll());
  $('user-search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') refreshAll();
  });
  $('btn-refresh-all').addEventListener('click', () => refreshAll());

  $('btn-admin-logout').addEventListener('click', () => {
    token = '';
    localStorage.removeItem('pw_admin_token');
    showGate();
  });

  $('admin-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: $('admin-login-user').value.trim(),
          password: $('admin-login-pass').value
        })
      });
      if ((data.user?.role || 'player') !== 'admin') {
        throw new Error('This account does not have Server Admin privileges.');
      }
      token = data.token;
      localStorage.setItem('pw_admin_token', token);
      showDashboard(data.user.username);
    } catch (err) {
      showGate(err.message);
    }
  });

  // Auto-authenticate if valid Admin token is already saved
  (async function init() {
    if (!token) return showGate();
    try {
      const me = await api('/api/auth/me');
      if (me.user?.role === 'admin') {
        showDashboard(me.user.username);
      } else {
        showGate();
      }
    } catch {
      showGate();
    }
  })();
})();
