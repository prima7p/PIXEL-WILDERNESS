import { BIOME_COLORS, WORLD_PIXEL_SIZE } from '../config/clientConfig.js';

/**
 * Handles Quests & Achievements Panel, Full World Map Modal, and Character Stats Panel.
 */
export class QuestMapUI {
  constructor(app) {
    this.app = app;
    this.activeTab = 'quests';

    // Full-Screen Interactive World Roadmap state
    this.mapZoom = 1.0;
    this.mapCenterX = WORLD_PIXEL_SIZE / 2;
    this.mapCenterY = WORLD_PIXEL_SIZE / 2;
    this.mapShowRoute = true;
    this.mapDragging = false;
    this.mapDragStartX = 0;
    this.mapDragStartY = 0;
    this.mapDragOrigCX = WORLD_PIXEL_SIZE / 2;
    this.mapDragOrigCY = WORLD_PIXEL_SIZE / 2;
    this.mapFocusedBiome = null;
    this.mapPingPos = null;
    this.lastRoadmapSig = '';

    document.querySelectorAll('[data-quest-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.questTab;
        document.querySelectorAll('[data-quest-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('quests-list').classList.toggle('hidden', this.activeTab !== 'quests');
        document.getElementById('achievements-list').classList.toggle('hidden', this.activeTab !== 'achievements');
        this.renderQuests();
      });
    });

    this._initFullScreenMapControls();
  }

  _initFullScreenMapControls() {
    const canvas = document.getElementById('worldmap-canvas');
    if (!canvas) return;

    document.getElementById('minimap-box')?.addEventListener('click', () => {
      this.app.ui.openModal('panel-map');
    });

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
      const snap = this.app.ui.hud.latestSnapshot;
      const self = (snap?.players || []).find((p) => p.id === this.app.state.selfPlayerId);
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
        const maxTile = (this.app.ui.hud.overviewMap?.mapTiles || 1024) - 1;
        const tx = Math.max(0, Math.min(maxTile, Math.floor(wx / 32)));
        const ty = Math.max(0, Math.min(maxTile, Math.floor(wy / 32)));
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

  _mapProjection(canvas) {
    const drawSize = Math.min(canvas.width, canvas.height);
    return {
      ox: (canvas.width - drawSize) / 2,
      oy: (canvas.height - drawSize) / 2,
      drawSize
    };
  }

  renderQuests() {
    const quests = this.app.state.quests || [];
    const achievements = this.app.state.achievements || [];
    const allAch = this.app.network.catalog?.achievements || [];
    const items = this.app.network.catalog?.items || {};

    const qList = document.getElementById('quests-list');
    qList.innerHTML = '';
    for (const q of quests) {
      const rewardStr = [
        `${q.rewardXp} XP`,
        ...Object.entries(q.rewardItems || {}).map(([k, v]) => `${v}x ${items[k]?.name || k}`)
      ].join(', ');

      const card = document.createElement('div');
      card.className = `quest-card${q.completed ? ' done' : ''}`;
      card.innerHTML = `
        <div>
          <strong>${q.title}</strong> (${q.progress}/${q.targetCount})
          <div class="muted-text" style="margin:2px 0">${q.description}</div>
          <div style="color:#fde047;font-size:11px">Reward: ${rewardStr}</div>
        </div>
        <div>
          ${
            q.claimed
              ? '<span style="color:#4ade80;font-weight:700">✓ CLAIMED</span>'
              : q.completed
                ? '<button class="px-btn px-btn-primary px-btn-sm">CLAIM</button>'
                : '<span class="muted-text">In Progress</span>'
          }
        </div>
      `;

      const claimBtn = card.querySelector('button');
      if (claimBtn) {
        claimBtn.addEventListener('click', () => {
          this.app.network.send('quest:claim', { questCode: q.code }).then((res) => {
            if (res.ok) {
              this.app.audio.playSfx('levelup');
              this.app.ui.toast(res.message, 'success');
            } else {
              this.app.ui.toast(res.error, 'error');
            }
          });
        });
      }
      qList.appendChild(card);
    }

    const aList = document.getElementById('achievements-list');
    aList.innerHTML = '';
    const unlockedSet = new Set(achievements.map((a) => a.code));
    for (const a of allAch) {
      const unlocked = unlockedSet.has(a.code);
      const card = document.createElement('div');
      card.className = `quest-card${unlocked ? ' done' : ''}`;
      card.innerHTML = `
        <div>
          <strong>${unlocked ? '🏆' : '🔒'} ${a.title}</strong>
          <div class="muted-text" style="margin:2px 0">${a.description}</div>
        </div>
        <span style="color:${unlocked ? '#4ade80' : '#64748b'}">${unlocked ? 'UNLOCKED' : 'LOCKED'}</span>
      `;
      aList.appendChild(card);
    }
  }

  renderWorldMap() {
    const overview = this.app.ui.hud.overviewMap;
    const viewport = document.getElementById('worldmap-viewport');
    const canvas = document.getElementById('worldmap-canvas');
    if (!canvas) return;

    if (viewport && viewport.clientWidth > 60 && viewport.clientHeight > 60) {
      if (canvas.width !== viewport.clientWidth || canvas.height !== viewport.clientHeight) {
        canvas.width = viewport.clientWidth;
        canvas.height = viewport.clientHeight;
      }
    }

    const ctx = canvas.getContext('2d');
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
    const toScreen = (wx, wy) => ({
      x: ox + ((wx - viewMinX) / span) * drawSize,
      y: oy + ((wy - viewMinY) / span) * drawSize
    });

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, drawSize, drawSize);
    ctx.clip();

    const terrainSize = this.app.ui.hud.terrainCanvas?.width || overview?.terrainSize || overview?.mapTiles || 1024;
    if (this.app.ui.hud.terrainCanvas) {
      const srcX = (viewMinX / WORLD_PIXEL_SIZE) * terrainSize;
      const srcY = (viewMinY / WORLD_PIXEL_SIZE) * terrainSize;
      const srcSpan = (span / WORLD_PIXEL_SIZE) * terrainSize;
      ctx.drawImage(this.app.ui.hud.terrainCanvas, srcX, srcY, srcSpan, srcSpan, ox, oy, drawSize, drawSize);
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

    const drawBanner = (text, x, y, color = '#ffffff', fontSize = 13) => {
      ctx.font = `bold ${fontSize}px "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(8, 12, 20, 0.94)';
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    };

    if (this.mapShowRoute && overview?.bossShrines?.length) {
      const routePoints = [...(overview.spawn ? [overview.spawn] : []), ...overview.bossShrines];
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

    const regions = [
      { label: '❄ SNOW MOUNTAIN (STAGE 2)', x: WORLD_PIXEL_SIZE * 0.22, y: WORLD_PIXEL_SIZE * 0.14, color: '#e0f2fe' },
      { label: '⚔ ANCIENT DUNGEON (STAGE 5)', x: WORLD_PIXEL_SIZE * 0.79, y: WORLD_PIXEL_SIZE * 0.14, color: '#e9d5ff' },
      { label: '🌲 GREEN FOREST (STAGE 1)', x: WORLD_PIXEL_SIZE * 0.50, y: WORLD_PIXEL_SIZE * 0.44, color: '#bbf7d0' },
      { label: '☀ DESERT & OASIS (STAGE 3)', x: WORLD_PIXEL_SIZE * 0.23, y: WORLD_PIXEL_SIZE * 0.86, color: '#fef08a' },
      { label: '☠ DARK SWAMP (STAGE 4)', x: WORLD_PIXEL_SIZE * 0.77, y: WORLD_PIXEL_SIZE * 0.86, color: '#bef264' }
    ];
    for (const r of regions) {
      const sp = toScreen(r.x, r.y);
      drawBanner(r.label, sp.x, sp.y, r.color, 13);
    }

    if (overview?.spawn) {
      const sp = toScreen(overview.spawn.x, overview.spawn.y);
      ctx.fillStyle = '#090c14';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2); ctx.fill();
      drawBanner('⌂ SPAWN PLAZA', sp.x, sp.y + 19, '#86efac', 11);
    }

    if (overview) {
      (overview.bossShrines || []).forEach((s, idx) => {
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

    const scene = window.PW_WORLD_SCENE;
    if (scene) {
      for (const b of scene.buildings.values()) {
        const sp = toScreen(b.data.x, b.data.y);
        const sz = b.data.isTower ? 7 : 5;
        ctx.fillStyle = '#090c14';
        ctx.fillRect(sp.x - sz / 2 - 1, sp.y - sz / 2 - 1, sz + 2, sz + 2);
        ctx.fillStyle = b.data.isTower ? '#38bdf8' : b.data.type === 'campfire' ? '#f97316' : '#a78bfa';
        ctx.fillRect(sp.x - sz / 2, sp.y - sz / 2, sz, sz);
      }
    }

    const snap = this.app.ui.hud.latestSnapshot;
    for (const m of snap?.monsters || []) {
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

    if (this.mapPingPos && Date.now() < this.mapPingPos.until) {
      const sp = toScreen(this.mapPingPos.x, this.mapPingPos.y);
      const pulse = 14 + ((Date.now() % 800) / 800) * 26;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, pulse, 0, Math.PI * 2); ctx.stroke();
    }

    for (const p of snap?.players || []) {
      const sp = toScreen(p.x, p.y);
      const isSelf = p.id === this.app.state.selfPlayerId;
      ctx.fillStyle = '#090c14';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isSelf ? '#fde047' : '#ffffff';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 5.5, 0, Math.PI * 2); ctx.fill();
      drawBanner(isSelf ? `★ ${p.name}` : p.name, sp.x, sp.y - 11, isSelf ? '#fde047' : '#ffffff', 12);
    }

    ctx.restore();

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox, oy, drawSize, drawSize);
    drawBanner('N', ox + drawSize / 2, oy + 18, '#f87171', 14);
    drawBanner('S', ox + drawSize / 2, oy + drawSize - 8, '#cbd5e1', 12);
    drawBanner('W', ox + 14, oy + drawSize / 2 + 4, '#cbd5e1', 12);
    drawBanner('E', ox + drawSize - 14, oy + drawSize / 2 + 4, '#cbd5e1', 12);

    this._renderRoadmapSidebar();
  }

  _renderRoadmapSidebar() {
    const container = document.getElementById('roadmap-stages-list');
    const overview = this.app.ui.hud.overviewMap;
    if (!container || !overview) return;

    const snap = this.app.ui.hud.latestSnapshot;
    const self = (snap?.players || []).find((p) => p.id === this.app.state.selfPlayerId);
    const visited = new Set(self?.stats?.visitedBiomes || ['green_forest']);
    const shrines = overview.bossShrines || [];
    const sig = `${[...visited].sort().join(',')}|${this.mapFocusedBiome || ''}|${shrines.length}`;
    if (sig === this.lastRoadmapSig && container.childElementCount > 0) return;
    this.lastRoadmapSig = sig;

    const stageMeta = {
      green_forest: { num: 1, lv: 'Lv.1–3', tip: 'Build starter Base, Campfire & Archer Tower. Slay Forest Guardian.' },
      snow_mountain: { num: 2, lv: 'Lv.3–5', tip: 'Follow NW road for Iron & Crystals. Watch freezing temp! Boss: Frost King.' },
      desert: { num: 3, lv: 'Lv.4–6', tip: 'Follow SW road to Oasis water & Gold Veins. Boss: Desert Colossus.' },
      dark_swamp: { num: 4, lv: 'Lv.6–8', tip: 'Follow SE road. Bring Healing Potions vs Poison. Boss: Swamp Abomination.' },
      ancient_dungeon: { num: 5, lv: 'Lv.8+', tip: 'Breach NE Citadel Gate, loot chests & slay Ancient Dragon!' }
    };

    container.innerHTML = '';
    for (const s of shrines) {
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
        this.app.audio.playSfx('ui_click');
        this.renderWorldMap();
      });
      container.appendChild(card);
    }
  }

  renderCharacterStats() {
    const snap = this.app.ui.hud.latestSnapshot;
    const self = (snap?.players || []).find((p) => p.id === this.app.state.selfPlayerId);
    const body = document.getElementById('character-stats-body');
    if (!self) {
      body.innerHTML = '<p class="muted-text">Enter a world to view your character stats.</p>';
      return;
    }
    const cls = this.app.network.catalog?.classes?.[self.characterClass];
    const items = this.app.network.catalog?.items || {};
    const weapon = self.equipment?.weapon ? items[self.equipment.weapon] : null;
    const armor = self.equipment?.armor ? items[self.equipment.armor] : null;
    const tool = self.equipment?.tool ? items[self.equipment.tool] : null;

    body.innerHTML = `
      <div class="form-grid">
        <div>
          <h3>IDENTITY</h3>
          <p>Name: <strong>${self.name}</strong></p>
          <p>Class: <strong>${cls?.name || self.characterClass}</strong><br/><span class="muted-text">${cls?.bonus || ''}</span></p>
          <p>Level: <strong>${self.level}</strong> (XP ${self.xp}/${self.xpNeeded})</p>
          <p>Current Biome: <strong>${self.biome.replace(/_/g, ' ')}</strong></p>
        </div>
        <div>
          <h3>COMBAT &amp; PROGRESS</h3>
          <p>Max Health: <strong>${self.maxHp}</strong> • Defense: <strong>${self.defense}</strong></p>
          <p>Weapon: <strong>${weapon ? `${weapon.name} (${weapon.damage} ATK)` : 'Fists (10 ATK)'}</strong></p>
          <p>Armor: <strong>${armor ? armor.name : 'None'}</strong></p>
          <p>Tool: <strong>${tool ? tool.name : 'Bare Hands'}</strong></p>
          <p>Monsters Defeated: <strong>${self.stats?.kills || 0}</strong> • Bosses: <strong>${self.stats?.bossesKilled || 0}</strong></p>
          <p>Structures Built: <strong>${self.stats?.built || 0}</strong> • Biomes Visited: <strong>${(self.stats?.visitedBiomes || []).length}/5</strong></p>
        </div>
      </div>
    `;
  }
}
