import { SKIN_HEX } from '../config/clientConfig.js';

/**
 * 100% Pure Crisp 64-Bit Pixel-Art Start Screen & Home Menu Engine (480x270 integer pixel grid):
 * - Zero smooth vector curves or blurred gradients: Bayer-dithered pixel skies, pixel-stepped alpine peaks,
 *   stepped pixel moon & glow halos, shimmering pixel lake reflection, Sanctuary Core, 4 animated towers,
 *   and live Attract-Mode pixel battle with stepped Bresenham lightning.
 * - Two-stage Start Screen ("PRESS ANY KEY") + 64-bit Stereo Audio auto-unlock + Optional Video Loop.
 */
export class HomeScreenFX {
  constructor(app) {
    this.app = app;
    this.bgCanvas = document.getElementById('menu-bg-canvas');
    this.bgCtx = this.bgCanvas ? this.bgCanvas.getContext('2d') : null;
    this.bgVideo = document.getElementById('menu-bg-video');
    this.heroCanvas = document.getElementById('hero-preview-canvas');
    this.heroCtx = this.heroCanvas ? this.heroCanvas.getContext('2d') : null;

    this.running = true;
    this.usingVideo = false;
    this.splashActive = true;
    this.rafId = null;
    this.time = 0;
    this.lastTs = 0;
    this.previewAnim = 'portrait';
    this.previewFrameTimer = 0;
    this.previewFrame = 0;
    this.bgFrameAccum = 0.04;
    this.bloodMoonTheme = false;

    // Preload extracted RPG Character Pack transparent portraits
    this.portraits = {};
    for (const clsId of ['mage', 'warrior', 'ranger', 'rogue', 'knight', 'builder']) {
      const img = new Image();
      img.onload = () => {
        const activeCls = document.getElementById('select-hero-class')?.value || 'ranger';
        if (activeCls === clsId) this._renderHeroPreview(activeCls, this.app.ui?.selectedSkin || 'emerald');
      };
      img.src = `/assets/ui/characters/${clsId}.png`;
      this.portraits[clsId] = img;
    }

    this.targetMouseX = 0;
    this.targetMouseY = 0;
    this.mouseX = 0;
    this.mouseY = 0;

    // Pre-bake authentic Bayer-dithered pixel skies (480x270) once for zero runtime cost
    this.skyTwilight = this._bakeDitherSky(480, 200, ['#070b1a', '#0d1530', '#162147', '#232854', '#312b54', '#263042']);
    this.skyBlood = this._bakeDitherSky(480, 200, ['#0a040c', '#1e0713', '#380b1c', '#541122', '#6b1826', '#2e131e']);

    this.stars = Array.from({ length: 82 }, (_, i) => ({
      x: (i * 59 + 19) % 480,
      y: (i * 31 + 7) % 116,
      phase: i * 0.67,
      size: i % 8 === 0 ? 2 : 1
    }));

    this.clouds = [
      { x: 32, y: 26, w: 68, speed: 3.4 },
      { x: 196, y: 18, w: 88, speed: 2.3 },
      { x: 356, y: 40, w: 62, speed: 4.1 },
      { x: 112, y: 54, w: 74, speed: 1.9 }
    ];

    this.fireflies = Array.from({ length: 24 }, (_, i) => ({
      x: 24 + ((i * 43) % 432),
      y: 158 + ((i * 23) % 86),
      phase: i * 1.12,
      color: i % 3 === 0 ? '#38bdf8' : i % 5 === 0 ? '#c084fc' : '#fde047'
    }));

    this.embers = Array.from({ length: 20 }, (_, i) => ({
      x: (i % 9) - 4,
      life: (i * 0.1) % 1,
      speed: 0.45 + (i % 5) * 0.12
    }));

    // Live Attract-Mode Mini-Battle (480x270 coordinate space)
    this.raiders = [];
    this.projectiles = [];
    this.lightningArcs = [];
    this.fxBursts = [];
    this.spawnTimer = 0.4;
    this.towerCooldowns = { archer: 0.2, fire: 0.5, ice: 0.4, tesla: 0.7 };
    this._seedInitialRaiders();

    this._bindControls();
    this._initVideoBackdrop();
    this.start();
    this.refreshServerBadge();
  }

  _bakeDitherSky(w, h, palette) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const bandH = Math.ceil(h / palette.length);
    for (let b = 0; b < palette.length; b++) {
      const y0 = b * bandH;
      ctx.fillStyle = palette[b];
      ctx.fillRect(0, y0, w, bandH + 1);
      // Classic 2x2 pixel checkerboard dither seam into next color band!
      if (b < palette.length - 1) {
        ctx.fillStyle = palette[b + 1];
        const seamY = y0 + bandH - 6;
        for (let dy = 0; dy < 6; dy++) {
          const density = dy < 2 ? 4 : dy < 4 ? 2 : 1;
          for (let x = (dy % 2) * density; x < w; x += density * 2) {
            ctx.fillRect(x, seamY + dy, 1, 1);
          }
        }
      }
    }
    return c;
  }

  _px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
  }

  // Pure integer pixel circle (zero anti-aliasing!)
  _pxCircle(ctx, cx, cy, r, color) {
    ctx.fillStyle = color;
    const ix = Math.floor(cx);
    const iy = Math.floor(cy);
    const rr = Math.floor(r);
    for (let dy = -rr; dy <= rr; dy++) {
      const dx = Math.floor(Math.sqrt(rr * rr - dy * dy));
      ctx.fillRect(ix - dx, iy + dy, dx * 2 + 1, 1);
    }
  }

  // Pure pixel Bresenham line (crisp pixel lightning!)
  _pxLine(ctx, x0, y0, x1, y1, size, color) {
    ctx.fillStyle = color;
    let ix0 = Math.floor(x0);
    let iy0 = Math.floor(y0);
    const ix1 = Math.floor(x1);
    const iy1 = Math.floor(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;
    for (let guard = 0; guard < 500; guard++) {
      ctx.fillRect(ix0, iy0, size, size);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = err * 2;
      if (e2 > -dy) { err -= dy; ix0 += sx; }
      if (e2 < dx) { err += dx; iy0 += sy; }
    }
  }

  _seedInitialRaiders() {
    this._spawnAttractRaider('left', 26);
    this._spawnAttractRaider('left', 62);
    this._spawnAttractRaider('right', 452);
    this._spawnAttractRaider('right', 416);
  }

  async _initVideoBackdrop() {
    if (!this.bgVideo) return;
    try {
      const res = await fetch('/assets/manifest.json');
      if (!res.ok) return;
      const manifest = await res.json();
      const videoUrl = manifest?.video?.startScreen;
      if (!videoUrl || typeof videoUrl !== 'string') return;

      this.bgVideo.src = videoUrl;
      this.bgVideo.addEventListener('canplay', () => {
        this.usingVideo = true;
        this.bgVideo.classList.remove('hidden');
        this.bgCanvas?.classList.add('hidden');
        this.bgVideo.play().catch(() => {});
      }, { once: true });

      this.bgVideo.addEventListener('error', () => {
        this.usingVideo = false;
        this.bgVideo.classList.add('hidden');
        this.bgCanvas?.classList.remove('hidden');
      }, { once: true });
    } catch {}
  }

  _bindControls() {
    const splashEl = document.getElementById('start-splash');
    const enterBtn = document.getElementById('btn-start-enter');
    if (splashEl) splashEl.addEventListener('click', () => this.dismissStartSplash());
    if (enterBtn) {
      enterBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.dismissStartSplash();
      });
    }

    window.addEventListener('keydown', (e) => {
      if (!this.splashActive) return;
      if (this.app.ui?.activeScreen !== 'screen-main-menu') return;
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
      e.preventDefault();
      this.dismissStartSplash();
    });

    const titleBtn = document.getElementById('btn-menu-title');
    if (titleBtn) {
      titleBtn.addEventListener('click', () => {
        this.app.audio.playSfx('ui_click');
        this.showStartSplash();
      });
    }

    window.addEventListener('mousemove', (e) => {
      if (!this.running) return;
      this.targetMouseX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      this.targetMouseY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    });

    const themeBtn = document.getElementById('btn-menu-theme');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        this.bloodMoonTheme = !this.bloodMoonTheme;
        themeBtn.innerHTML = this.bloodMoonTheme
          ? '<svg class="px-svg" shape-rendering="crispEdges" viewBox="0 0 8 8"><rect x="2" y="1" width="4" height="6" fill="currentColor"/><rect x="1" y="2" width="6" height="4" fill="currentColor"/></svg> BLOOD MOON'
          : '<svg class="px-svg" shape-rendering="crispEdges" viewBox="0 0 8 8"><rect x="3" y="1" width="3" height="1" fill="currentColor"/><rect x="2" y="2" width="2" height="4" fill="currentColor"/><rect x="3" y="6" width="3" height="1" fill="currentColor"/><rect x="4" y="5" width="2" height="1" fill="currentColor"/></svg> TWILIGHT';
        themeBtn.classList.toggle('crimson-mode', this.bloodMoonTheme);
        this.app.audio.unlock();
        this.app.audio.setBloodMoon(this.bloodMoonTheme);
        this.app.audio.playSfx(this.bloodMoonTheme ? 'raid_alarm' : 'ui_click');
        if (this.bloodMoonTheme) {
          this._spawnAttractRaider('left', 10, 'siege_golem');
          this._spawnAttractRaider('right', 470, 'siege_golem');
        }
      });
    }

    document.querySelectorAll('[data-preview-anim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.previewAnim = btn.dataset.previewAnim;
        this.previewFrame = 0;
        document.querySelectorAll('[data-preview-anim]').forEach((b) => b.classList.toggle('active', b === btn));
        this.app.audio.playSfx('ui_click');
      });
    });

    document.querySelectorAll('[data-codex-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.codexTab;
        document.querySelectorAll('[data-codex-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        this.renderCodex(tab);
      });
    });

    window.addEventListener('pw:assets-ready', () => this.updateHeroCard());
  }

  dismissStartSplash() {
    if (!this.splashActive) return;
    this.splashActive = false;

    const splashEl = document.getElementById('start-splash');
    const menuShell = document.getElementById('home-menu-shell');
    if (splashEl) {
      splashEl.classList.add('dismissed');
      setTimeout(() => {
        if (!this.splashActive) splashEl.classList.add('hidden');
      }, 360);
    }
    if (menuShell) menuShell.classList.remove('menu-hidden');

    this.app.audio.unlock();
    this.app.audio.setBiome('green_forest');
    this.app.audio.setBloodMoon(this.bloodMoonTheme);
    this.app.audio.playSfx('start_enter');
    setTimeout(() => {
      if (this.running && !this.app.settings.muted) this.app.audio.startBgm();
    }, 260);
  }

  showStartSplash() {
    this.splashActive = true;
    const splashEl = document.getElementById('start-splash');
    const menuShell = document.getElementById('home-menu-shell');
    if (menuShell) menuShell.classList.add('menu-hidden');
    if (splashEl) {
      splashEl.classList.remove('hidden');
      void splashEl.offsetWidth;
      splashEl.classList.remove('dismissed');
    }
  }

  setRunning(active) {
    this.running = Boolean(active);
    if (this.usingVideo && this.bgVideo) {
      if (this.running) this.bgVideo.play().catch(() => {});
      else this.bgVideo.pause();
    }
    if (this.running && !this.rafId) {
      this.lastTs = performance.now();
      this.rafId = requestAnimationFrame((ts) => this._loop(ts));
    } else if (!this.running && this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  start() {
    if (this.rafId) return;
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame((ts) => this._loop(ts));
  }

  async refreshServerBadge() {
    const badge = document.getElementById('menu-server-badge');
    if (!badge) return;
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      if (data?.status === 'ok') {
        badge.innerHTML = `<span class="live-dot"></span> SERVER ONLINE • ${data.activeRooms ?? 0} ACTIVE ROOMS`;
        badge.classList.add('online');
      }
    } catch {
      badge.innerHTML = `<span class="live-dot offline"></span> CONNECTING...`;
    }
  }

  updateHeroCard() {
    const classId = document.getElementById('select-hero-class')?.value || 'ranger';
    const heroName = document.getElementById('input-hero-name')?.value.trim() || 'Survivor';
    const skinId = this.app.ui?.selectedSkin || 'emerald';

    const cls = this.app.network.catalog?.classes?.[classId];
    const skill = this.app.network.catalog?.classSkills?.[classId];

    document.querySelectorAll('[data-class-card]').forEach((card) => {
      card.classList.toggle('selected', card.dataset.classCard === classId);
    });

    const titleEl = document.getElementById('hero-stage-title');
    if (titleEl) titleEl.textContent = `${heroName} • ${cls?.name || classId.toUpperCase()}`;

    const skillBadge = document.getElementById('hero-stage-skill');
    if (skillBadge) {
      skillBadge.innerHTML = skill
        ? `<strong style="color:${skill.color || '#38bdf8'}">⚡ ${skill.name}</strong> — ${skill.description}`
        : 'Press [SPACE] or [F] in battle for your signature Class Skill.';
    }

    const statProfiles = {
      mage: { hp: 70, atk: 88, spd: 82, def: 64 },
      warrior: { hp: 88, atk: 96, spd: 76, def: 76 },
      ranger: { hp: 66, atk: 80, spd: 94, def: 60 },
      rogue: { hp: 62, atk: 92, spd: 98, def: 52 },
      knight: { hp: 98, atk: 84, spd: 66, def: 96 },
      builder: { hp: 82, atk: 66, spd: 74, def: 94 }
    };
    const stats = statProfiles[classId] || statProfiles.ranger;
    const setBar = (id, valId, val) => {
      const el = document.getElementById(id);
      if (el) el.style.width = `${val}%`;
      const num = document.getElementById(valId);
      if (num) num.textContent = String(val);
    };
    setBar('preview-stat-hp', 'preview-val-hp', stats.hp);
    setBar('preview-stat-atk', 'preview-val-atk', stats.atk);
    setBar('preview-stat-spd', 'preview-val-spd', stats.spd);
    setBar('preview-stat-def', 'preview-val-def', stats.def);

    this._renderHeroPreview(classId, skinId);
  }

  renderCodex(tab = 'towers') {
    const body = document.getElementById('codex-content');
    if (!body) return;
    const cat = this.app.network.catalog;
    const icons = window.PW_ITEM_ICONS || {};
    if (!cat) {
      body.innerHTML = '<p class="muted-text">Loading game catalog...</p>';
      return;
    }

    if (tab === 'towers') {
      const towers = Object.values(cat.buildings || {}).filter((b) => b.isTower || b.isCore || b.isTrap);
      body.innerHTML = `
        <div class="synergy-strip">
          <span class="syn-chip cyan">❄ Ice + 💣 Cannon = <strong>SHATTER +40%</strong></span>
          <span class="syn-chip orange">❄ Ice + 🔥 Fire = <strong>THERMAL +35%</strong></span>
          <span class="syn-chip lime">☠ Venom + 🔥 Fire = <strong>TOXIC BLAST +45%</strong></span>
          <span class="syn-chip gold">🌧 Rain + ⚡ Tesla = <strong>+2 CHAINS</strong></span>
          <span class="syn-chip gold">📯 Warhorn = <strong>+22% SPD &amp; +15% RNG</strong></span>
        </div>
        <div class="codex-grid">
          ${towers
            .map(
              (b) => `
            <div class="codex-card">
              <div class="codex-card-head">
                ${icons[b.id] ? `<img src="${icons[b.id]}" alt="${b.name}" />` : ''}
                <div>
                  <strong>${b.name}</strong>
                  <div class="codex-tag">${b.isCore ? 'BASE CORE' : b.isTrap ? 'FLOOR TRAP' : `${(b.role || 'TOWER').toUpperCase()} TOWER • MAX LV.${b.maxLevel || 5}`}</div>
                </div>
              </div>
              <p class="muted-text">${b.description}</p>
            </div>`
            )
            .join('')}
        </div>
      `;
    } else if (tab === 'skills') {
      const classes = Object.values(cat.classes || {});
      body.innerHTML = `
        <div class="codex-grid two-col">
          ${classes
            .map((c) => {
              const sk = cat.classSkills?.[c.id];
              return `
              <div class="codex-card" style="border-color:${sk?.color || '#38bdf8'}">
                <div class="codex-card-head">
                  <img class="codex-hero-portrait" src="/assets/ui/characters/${c.id}.png" alt="${c.name}" />
                  <div>
                    <strong style="color:${sk?.color || '#fde047'}">${c.name}</strong>
                    <div class="codex-tag">${c.bonus}</div>
                  </div>
                </div>
                <div style="font-size:13px;margin:6px 0 4px"><strong>⚡ ${sk?.name || 'Skill'}</strong> (${((sk?.cooldownMs || 10000) / 1000).toFixed(1)}s CD)</div>
                <p class="muted-text">${sk?.description || ''}</p>
              </div>`;
            })
            .join('')}
        </div>
      `;
    } else {
      const perks = Object.values(cat.perks || {});
      body.innerHTML = `
        <div class="codex-grid">
          ${perks
            .map(
              (p) => `
            <div class="codex-card" style="border-color:${p.color || '#fde047'}">
              <div class="codex-card-head">
                <div>
                  <strong>${p.name}</strong>
                  <div class="codex-tag" style="color:${p.color || '#fde047'}">${p.tag} • MAX RANK ${p.maxRank}</div>
                </div>
              </div>
              <p class="muted-text">${p.description}</p>
            </div>`
            )
            .join('')}
        </div>
      `;
    }
  }

  _loop(ts) {
    if (!this.running) {
      this.rafId = null;
      return;
    }
    const dt = Math.min(0.06, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    this.time += dt;

    this.mouseX += (this.targetMouseX - this.mouseX) * Math.min(1, dt * 4.5);
    this.mouseY += (this.targetMouseY - this.mouseY) * Math.min(1, dt * 4.5);

    if (!this.usingVideo) {
      this.bgFrameAccum += dt;
      if (this.bgFrameAccum >= 0.033) {
        this._renderBackdropPixel(this.bgFrameAccum);
        this.bgFrameAccum = 0;
      }
    }

    this.previewFrameTimer += dt;
    if (this.previewFrameTimer >= 0.14) {
      this.previewFrameTimer = 0;
      this.previewFrame = (this.previewFrame + 1) % 24;
      const classId = document.getElementById('select-hero-class')?.value || 'ranger';
      const skinId = this.app.ui?.selectedSkin || 'emerald';
      this._renderHeroPreview(classId, skinId);
    }

    this.rafId = requestAnimationFrame((nextTs) => this._loop(nextTs));
  }

  // === LIVE ATTRACT-MODE PIXEL BATTLE ===
  _spawnAttractRaider(side, xOverride = null, forceType = null) {
    if (this.raiders.length >= (this.bloodMoonTheme ? 13 : 8)) return;
    const pool = this.bloodMoonTheme
      ? ['siege_golem', 'goblin', 'wolf', 'slime']
      : ['slime', 'goblin', 'wolf'];
    const type = forceType || pool[Math.floor(Math.random() * pool.length)];
    const defs = {
      slime: { hp: 36, speed: 15, w: 10, h: 9, color: '#4ade80', hi: '#86efac' },
      goblin: { hp: 48, speed: 20, w: 10, h: 14, color: '#65a30d', hi: '#a3e635' },
      wolf: { hp: 44, speed: 25, w: 14, h: 9, color: '#94a3b8', hi: '#cbd5e1' },
      siege_golem: { hp: 105, speed: 12, w: 18, h: 19, color: '#991b1b', hi: '#f97316' }
    };
    const d = defs[type] || defs.slime;
    this.raiders.push({
      type,
      side,
      x: xOverride != null ? xOverride : side === 'left' ? -14 : 494,
      y: 212 + Math.floor((Math.random() - 0.5) * 14),
      hp: d.hp,
      maxHp: d.hp,
      speed: d.speed,
      w: d.w,
      h: d.h,
      color: d.color,
      hi: d.hi,
      phase: Math.random() * Math.PI * 2,
      slowUntil: 0,
      burnUntil: 0,
      hurtUntil: 0
    });
  }

  _updateAttractBattle(dt, baseX) {
    const leftWallX = baseX - 14;
    const rightWallX = baseX + 272;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = this.bloodMoonTheme ? 0.85 : 1.45;
      this._spawnAttractRaider(Math.random() < 0.5 ? 'left' : 'right');
    }

    for (const r of this.raiders) {
      r.phase += dt * 8;
      const spd = r.speed * (this.time < r.slowUntil ? 0.48 : 1.0);
      if (r.side === 'left') {
        if (r.x < leftWallX - 8) r.x += spd * dt;
        else if (Math.random() < dt * 2.5) this._spawnBurst(leftWallX, r.y, '#f87171', 4);
      } else {
        if (r.x > rightWallX + 8) r.x -= spd * dt;
        else if (Math.random() < dt * 2.5) this._spawnBurst(rightWallX, r.y, '#f87171', 4);
      }
      if (this.time < r.burnUntil) r.hp -= 12 * dt;
    }

    const towers = [
      { key: 'archer', x: baseX + 18, y: 162, rate: 0.9, range: 165 },
      { key: 'fire', x: baseX + 68, y: 162, rate: 1.55, range: 185 },
      { key: 'ice', x: baseX + 190, y: 162, rate: 1.25, range: 185 },
      { key: 'tesla', x: baseX + 240, y: 154, rate: 1.4, range: 180 }
    ];

    for (const tw of towers) {
      this.towerCooldowns[tw.key] -= dt;
      if (this.towerCooldowns[tw.key] > 0) continue;

      let target = null;
      let bestD = tw.range;
      for (const r of this.raiders) {
        if (r.hp <= 0) continue;
        const d = Math.hypot(r.x - tw.x, r.y - tw.y);
        if (d < bestD) { bestD = d; target = r; }
      }
      if (!target) continue;
      this.towerCooldowns[tw.key] = tw.rate * (this.bloodMoonTheme ? 0.8 : 1.0);

      if (tw.key === 'tesla') {
        const pts = [{ x: tw.x, y: tw.y }];
        const hit = new Set();
        let curr = target;
        for (let hop = 0; hop < 3 && curr; hop++) {
          hit.add(curr);
          pts.push({ x: curr.x, y: curr.y - 5 });
          curr.hp -= 24;
          curr.hurtUntil = this.time + 0.14;
          this._spawnBurst(curr.x, curr.y - 5, '#38bdf8', 5);
          let next = null;
          let md = 76;
          for (const cand of this.raiders) {
            if (cand.hp <= 0 || hit.has(cand)) continue;
            const cd = Math.hypot(cand.x - curr.x, cand.y - curr.y);
            if (cd < md) { md = cd; next = cand; }
          }
          curr = next;
        }
        this.lightningArcs.push({ pts, age: 0, duration: 0.24 });
      } else {
        this.projectiles.push({
          kind: tw.key,
          sx: tw.x,
          sy: tw.y,
          tx: target.x,
          ty: target.y - 5,
          target,
          age: 0,
          duration: Math.max(0.18, bestD / 270)
        });
      }
    }

    this.projectiles = this.projectiles.filter((p) => {
      p.age += dt;
      if (p.target && p.target.hp > 0) {
        p.tx = p.target.x;
        p.ty = p.target.y - 5;
      }
      if (p.age >= p.duration) {
        if (p.kind === 'fire') {
          this._spawnBurst(p.tx, p.ty, '#f97316', 9);
          for (const r of this.raiders) {
            if (Math.hypot(r.x - p.tx, r.y - p.ty) <= 34) {
              r.hp -= this.time < r.slowUntil ? 34 : 24;
              r.burnUntil = this.time + 2.5;
              r.hurtUntil = this.time + 0.14;
            }
          }
        } else if (p.kind === 'ice') {
          this._spawnBurst(p.tx, p.ty, '#7dd3fc', 6);
          if (p.target) {
            p.target.hp -= 18;
            p.target.slowUntil = this.time + 2.6;
            p.target.hurtUntil = this.time + 0.14;
          }
        } else {
          this._spawnBurst(p.tx, p.ty, '#fde68a', 4);
          if (p.target) {
            p.target.hp -= 18;
            p.target.hurtUntil = this.time + 0.12;
          }
        }
        return false;
      }
      return true;
    });

    this.raiders = this.raiders.filter((r) => {
      if (r.hp <= 0) {
        this._spawnBurst(r.x, r.y - 5, r.type === 'siege_golem' ? '#fb7185' : '#fde047', r.type === 'siege_golem' ? 12 : 7);
        return false;
      }
      return true;
    });

    this.lightningArcs = this.lightningArcs.filter((a) => {
      a.age += dt;
      return a.age < a.duration;
    });

    this.fxBursts = this.fxBursts.filter((b) => {
      b.age += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vy += 55 * dt;
      return b.age < b.life;
    });
  }

  _spawnBurst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.6;
      const spd = 18 + Math.random() * 38;
      this.fxBursts.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        color,
        size: 1 + Math.floor(Math.random() * 2),
        age: 0,
        life: 0.35 + Math.random() * 0.25
      });
    }
  }

  // === PURE CRISP PIXEL-ART HERO PORTRAIT STAGE (128x128) ===
  _renderHeroPreview(classId, skinId) {
    const ctx = this.heroCtx;
    if (!ctx) return;
    const W = this.heroCanvas.width; // 128
    const H = this.heroCanvas.height; // 128
    ctx.imageSmoothingEnabled = false;

    // Stepped pixel twilight backdrop (zero blurry gradient)
    this._px(ctx, 0, 0, W, 32, '#091022');
    this._px(ctx, 0, 32, W, 32, '#101c38');
    this._px(ctx, 0, 64, W, 32, '#17274a');
    this._px(ctx, 0, 96, W, 32, '#0d1526');
    // Pixel stars inside portrait
    this._px(ctx, 14, 12, 2, 2, '#f8fafc');
    this._px(ctx, 106, 18, 2, 2, '#bae6fd');
    this._px(ctx, 26, 36, 2, 2, '#fde047');
    this._px(ctx, 96, 44, 1, 1, '#c084fc');

    // Stepped concentric pixel aura ring behind hero
    const auraColors = {
      mage: '#a855f7',
      warrior: '#ef4444',
      ranger: '#4ade80',
      rogue: '#f43f5e',
      knight: '#3b82f6',
      builder: '#38bdf8'
    };
    const aura = auraColors[classId] || '#4ade80';
    const skinHex = SKIN_HEX[skinId] || aura;
    const pulse = Math.round(Math.sin(this.time * 4) * 2);
    ctx.globalAlpha = 0.16;
    this._pxCircle(ctx, 64, 58, 40 + pulse, aura);
    ctx.globalAlpha = 0.25;
    this._pxCircle(ctx, 64, 58, 28 + pulse, aura);
    ctx.globalAlpha = 1;

    // Stepped pixel stone & moss pedestal
    this._px(ctx, 16, 98, 96, 22, '#0b101c');
    this._px(ctx, 18, 100, 92, 18, '#334155');
    this._px(ctx, 22, 100, 84, 5, '#64748b');
    this._px(ctx, 18, 92, 92, 10, '#285e2e');
    this._px(ctx, 24, 92, 80, 5, '#4ade80');
    this._px(ctx, 30, 108, 68, 3, this.previewAnim === 'portrait' ? skinHex : aura);

    // Mode 1: High-Detail Extracted RPG Character Pack Portrait Art (ART tab)
    const portraitImg = this.portraits?.[classId];
    if (this.previewAnim === 'portrait' && portraitImg && portraitImg.complete && portraitImg.naturalWidth > 0) {
      const bob = Math.round(Math.sin(this.time * 3.2) * 1.5);
      const maxDim = 92;
      const scale = Math.min(maxDim / portraitImg.naturalWidth, maxDim / portraitImg.naturalHeight);
      const dw = Math.round(portraitImg.naturalWidth * scale);
      const dh = Math.round(portraitImg.naturalHeight * scale);
      const dx = Math.round((W - dw) / 2);
      const dy = Math.round(101 - dh + bob);
      // Crisp pixel ground shadow under boots
      this._px(ctx, 42, 95, 44, 4, 'rgba(6,10,18,0.58)');
      ctx.drawImage(portraitImg, dx, dy, dw, dh);
      return;
    }

    // Mode 2: Live Animated In-Game HD 64x64 Spritesheet (IDLE / WALK / ATK)
    const texKey = `player_${classId}_${skinId}`;
    const game = this.app.phaserGame;
    const ranges = window.PW_HD_SPRITES?.playerAnimRanges || {
      idle: [0, 1, 2, 3],
      walk: [4, 5, 6, 7, 8, 9],
      attack: [16, 17, 18, 19],
      gather: [20, 21, 22]
    };
    const animKey = this.previewAnim === 'portrait' ? 'idle' : this.previewAnim;
    const frames = ranges[animKey] || ranges.idle;
    const frameIndex = frames[this.previewFrame % frames.length];

    if (game && game.textures && game.textures.exists(texKey)) {
      const tex = game.textures.get(texKey);
      const source = tex.getSourceImage();
      const frameObj = tex.has(frameIndex) ? tex.get(frameIndex) : tex.get(0);
      if (source && frameObj) {
        ctx.drawImage(source, frameObj.cutX, frameObj.cutY, frameObj.cutWidth, frameObj.cutHeight, 16, 12, 96, 96);
        return;
      }
    }

    const hex = SKIN_HEX[skinId] || '#48c774';
    this._px(ctx, 50, 32, 28, 22, '#f3c6a5');
    this._px(ctx, 44, 54, 40, 32, hex);
  }

  // === 100% PURE PIXEL-ART 480x270 PARALLAX + ATTRACT-MODE DIORAMA ===
  _renderBackdropPixel(dt) {
    const ctx = this.bgCtx;
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    const W = 480;
    const H = 270;
    const bm = this.bloodMoonTheme;

    // 1. Pre-baked Bayer-Dithered Pixel Sky
    ctx.drawImage(bm ? this.skyBlood : this.skyTwilight, 0, 0);

    // 2. Stepped Pixel Aurora / Crimson Eclipse Bands
    const pSky = Math.round(this.mouseX * -4);
    for (let i = 0; i < 3; i++) {
      const ay = 22 + i * 13 + Math.round(Math.sin(this.time + i) * 3);
      this._px(ctx, 40 + pSky + i * 30, ay, 240, 2, bm ? 'rgba(244,63,94,0.22)' : 'rgba(56,189,248,0.18)');
      this._px(ctx, 70 + pSky + i * 30, ay + 2, 180, 2, bm ? 'rgba(251,146,60,0.14)' : 'rgba(74,222,128,0.14)');
    }

    // 3. Twinkling 1px/2px Pixel Stars
    for (const s of this.stars) {
      const bright = Math.sin(this.time * 2.1 + s.phase) > 0.1;
      this._px(ctx, s.x + pSky, s.y, s.size, s.size, bright ? (bm ? '#fecdd3' : '#f8fafc') : '#475569');
    }

    // 4. Stepped Pixel Moon + Concentric Pixel Halo + Pixel Craters
    const moonX = 374 + Math.round(pSky * 1.2);
    const moonY = 50 + Math.round(this.mouseY * -3);
    ctx.globalAlpha = 0.12;
    this._pxCircle(ctx, moonX, moonY, 34, bm ? '#f43f5e' : '#38bdf8');
    ctx.globalAlpha = 0.2;
    this._pxCircle(ctx, moonX, moonY, 24, bm ? '#fb7185' : '#fef08a');
    ctx.globalAlpha = 1;
    this._pxCircle(ctx, moonX, moonY, 15, bm ? '#fb7185' : '#fef08a');
    this._pxCircle(ctx, moonX - 4, moonY - 3, 3, bm ? '#be123c' : '#eab308');
    this._pxCircle(ctx, moonX + 5, moonY + 4, 2, bm ? '#be123c' : '#eab308');
    this._px(ctx, moonX + 3, moonY - 6, 3, 2, bm ? '#9f1239' : '#f59e0b');

    // 5. Stepped Pixel Clouds
    for (const c of this.clouds) {
      c.x = (c.x + c.speed * dt) % (W + 110);
      const cx = Math.floor(c.x - 80 + pSky);
      this._px(ctx, cx, c.y + 4, c.w, 6, bm ? '#3d1220' : '#1b284a');
      this._px(ctx, cx + 8, c.y, c.w - 16, 6, bm ? '#591a2c' : '#2a3d6b');
      this._px(ctx, cx + 14, c.y, c.w - 30, 2, bm ? '#7a253b' : '#3b538a');
    }

    // 6. Sweeping Pixel Alpine Mountain Ranges (natural wide ridges, zero steep pyramids)
    const drawPixelRidge = (offsetX, peaks, baseCol, hiCol, snowCol) => {
      for (let x = 0; x < W; x += 2) {
        const wx = x - offsetX;
        let topY = 186;
        let onEastSlope = false;
        let peakDist = 999;
        for (const [px0, py0, slope] of peaks) {
          const dist = Math.abs(wx - px0);
          const y = py0 + Math.floor(dist * slope);
          const jag = ((Math.floor(wx / 6) * 17 + px0) % 5) - 2;
          const jy = y + (dist > 10 ? jag : 0);
          if (jy < topY) {
            topY = jy;
            onEastSlope = wx > px0;
            peakDist = dist;
          }
        }
        const h = 186 - topY;
        if (h <= 0) continue;
        this._px(ctx, x, topY, 2, h, onEastSlope ? hiCol : baseCol);
        if (snowCol && peakDist < 22) {
          const snowH = Math.max(2, 13 - Math.floor(peakDist * 0.55));
          this._px(ctx, x, topY, 2, snowH, onEastSlope ? '#f8fafc' : snowCol);
        }
      }
    };

    drawPixelRidge(
      Math.round(this.mouseX * -6),
      [[56, 114, 0.46], [176, 98, 0.42], [298, 108, 0.45], [418, 94, 0.44]],
      bm ? '#291220' : '#142240',
      bm ? '#4a1d32' : '#243a66',
      bm ? '#fda4af' : '#94a3b8'
    );

    drawPixelRidge(
      Math.round(this.mouseX * -10),
      [[18, 134, 0.48], [122, 122, 0.45], [242, 126, 0.46], [358, 118, 0.44], [464, 128, 0.48]],
      bm ? '#1c0b16' : '#0d1830',
      bm ? '#331424' : '#192b4f',
      null
    );

    // 7. Crisp Stepped Pixel Pine Forest Silhouette
    const pMid = Math.round(this.mouseX * -13);
    this._px(ctx, 0, 166, W, 32, bm ? '#180c14' : '#0f2121');
    for (let x = -16; x < W + 24; x += 14) {
      const tx = x + pMid;
      const th = 18 + ((Math.abs(x) * 11) % 16);
      const top = 172 - th;
      this._px(ctx, tx + 4, top, 2, th, bm ? '#26121e' : '#183831');
      this._px(ctx, tx + 2, top + 4, 6, 4, bm ? '#2f1624' : '#1e473c');
      this._px(ctx, tx, top + 8, 10, 5, bm ? '#24101c' : '#16362f');
      this._px(ctx, tx - 2, top + 13, 14, 6, bm ? '#1c0c16' : '#112a25');
    }

    // 8. Foreground Meadow, Citadel Plaza & Shimmering Pixel Lake
    const pFg = Math.round(this.mouseX * -16);
    const baseX = 111 + pFg;
    this._updateAttractBattle(dt, baseX);

    this._px(ctx, 0, 192, W, 42, bm ? '#22171e' : '#1d4029');
    this._px(ctx, 0, 198, W, 36, bm ? '#191016' : '#163320');
    // Pixel grass tufts
    for (let gx = 4; gx < W; gx += 18) {
      this._px(ctx, gx + (pFg % 18), 202 + (gx % 14), 2, 3, bm ? '#3d1d2b' : '#2f6939');
    }

    // Shimmering Pixel Lake (bottom strip) with horizontal stepped moon & core reflections
    const waterY = 234;
    this._px(ctx, 0, waterY, W, 4, bm ? '#5c1a33' : '#3b82b8'); // pixel shoreline foam!
    this._px(ctx, 0, waterY + 4, W, 16, bm ? '#330d1e' : '#153d69');
    this._px(ctx, 0, waterY + 20, W, 16, bm ? '#1f0712' : '#0c2340');
    for (let ry = 0; ry < 5; ry++) {
      const rw = 20 - ry * 2 + Math.round(Math.sin(this.time * 4 + ry) * 4);
      this._px(ctx, moonX - rw / 2, waterY + 6 + ry * 6, rw, 2, bm ? '#fb7185' : '#fef08a');
    }

    // Citadel Cobble Plaza & Fortified Stone Walls
    this._px(ctx, baseX, 198, 258, 32, '#283142');
    this._px(ctx, baseX + 4, 200, 250, 26, '#434f66');
    this._px(ctx, baseX + 6, 202, 246, 4, '#64748b');

    for (let x = baseX - 14; x <= baseX + 258; x += 20) {
      if (x >= baseX + 102 && x <= baseX + 146) continue;
      this._px(ctx, x, 218, 16, 16, '#1e2533');
      this._px(ctx, x + 2, 220, 12, 5, '#94a3b8');
      this._px(ctx, x + 2, 226, 12, 6, '#475569');
    }

    // 9. 4 Crisp Pixel Towers (Archer, Fire, Ice, Tesla)
    const drawTower = (tx, baseCol, topCol, glowCol, topFn) => {
      ctx.globalAlpha = 0.16;
      this._pxCircle(ctx, tx + 10, 170, 22, glowCol);
      ctx.globalAlpha = 1;
      this._px(ctx, tx, 174, 20, 40, '#141821');
      this._px(ctx, tx + 2, 176, 16, 36, baseCol);
      this._px(ctx, tx - 2, 170, 24, 6, topCol);
      topFn(tx);
    };

    drawTower(baseX + 8, '#8a5832', '#b5804d', '#fde68a', (x) => {
      this._px(ctx, x + 9, 154, 2, 16, '#e2e8f0');
      const wv = Math.round(Math.sin(this.time * 6));
      this._px(ctx, x + 11, 156 + wv, 10, 6, '#dc2626');
      this._px(ctx, x + 13, 158 + wv, 4, 2, '#fde047');
    });

    drawTower(baseX + 58, '#5c3c3c', '#994b3b', '#f97316', (x) => {
      const fh = 10 + Math.round((Math.sin(this.time * 12) + 1) * 3);
      this._px(ctx, x + 3, 170 - fh, 14, fh, '#dc2626');
      this._px(ctx, x + 5, 170 - fh + 2, 10, fh - 2, '#f97316');
      this._px(ctx, x + 8, 168 - Math.round(fh * 0.4), 4, 4, '#fef08a');
    });

    drawTower(baseX + 180, '#4a779e', '#7dd3fc', '#38bdf8', (x) => {
      const ib = Math.round(Math.sin(this.time * 4) * 2);
      this._px(ctx, x + 6, 154 + ib, 8, 14, '#0284c7');
      this._px(ctx, x + 8, 156 + ib, 4, 10, '#e0f2fe');
    });

    drawTower(baseX + 230, '#475569', '#94a3b8', '#38bdf8', (x) => {
      this._px(ctx, x + 8, 156, 4, 14, '#cbd5e1');
      this._px(ctx, x + 4, 160, 12, 2, '#facc15');
      this._px(ctx, x + 6, 150, 8, 6, '#38bdf8');
      this._px(ctx, x + 8, 151, 4, 4, Math.sin(this.time * 14) > 0 ? '#ffffff' : '#fef08a');
    });

    // 10. Centerpiece Pixel Sanctuary Core + Stepped Pixel Light Beam + Lake Reflection
    const coreX = baseX + 122;
    const bob = Math.round(Math.sin(this.time * 3.1) * 3);
    ctx.globalAlpha = 0.12;
    this._px(ctx, coreX - 4, 60, 22, 145, '#38bdf8');
    this._pxCircle(ctx, coreX + 7, 182 + bob, 32, '#38bdf8');
    ctx.globalAlpha = 0.22;
    this._pxCircle(ctx, coreX + 7, 182 + bob, 20, '#7dd3fc');
    ctx.globalAlpha = 1;

    this._px(ctx, coreX - 4, 204, 22, 10, '#1e293b');
    this._px(ctx, coreX - 2, 200, 18, 4, '#f59e0b');
    this._px(ctx, coreX + 1, 168 + bob, 12, 28, '#0284c7');
    this._px(ctx, coreX + 3, 164 + bob, 8, 34, '#38bdf8');
    this._px(ctx, coreX + 5, 168 + bob, 4, 20, '#e0f2fe');
    this._px(ctx, coreX + 6, 170 + bob, 2, 10, '#ffffff');
    // Pixel reflection in lake
    this._px(ctx, coreX + 2, waterY + 6, 10, 4, 'rgba(56,189,248,0.45)');
    this._px(ctx, coreX + 3, waterY + 13, 8, 3, 'rgba(56,189,248,0.32)');
    this._px(ctx, coreX + 4, waterY + 20, 6, 2, 'rgba(56,189,248,0.22)');

    // 11. Pixel Campfire + Rising Embers
    const campX = baseX + 92;
    const campY = 208;
    ctx.globalAlpha = 0.18;
    this._pxCircle(ctx, campX + 6, campY, 24, '#f97316');
    ctx.globalAlpha = 1;
    this._px(ctx, campX, campY + 4, 14, 4, '#5c3b21');
    const fh = 8 + Math.round((Math.sin(this.time * 14) + 1) * 3);
    this._px(ctx, campX + 2, campY + 4 - fh, 10, fh, '#f97316');
    this._px(ctx, campX + 4, campY + 5 - fh, 6, Math.max(3, fh - 3), '#fde047');

    for (const e of this.embers) {
      e.life += dt * e.speed;
      if (e.life >= 1) e.life = 0;
      const ex = campX + 6 + e.x + Math.round(Math.sin(this.time * 4 + e.x) * 4);
      const ey = campY - Math.floor(e.life * 44);
      this._px(ctx, ex, ey, 1, 1, e.life < 0.5 ? '#fef08a' : '#f97316');
    }

    // 12. Live Attract-Mode Pixel Raiders
    for (const r of this.raiders) {
      const hop = Math.round(Math.abs(Math.sin(r.phase)) * (r.type === 'slime' ? 4 : 2));
      const rx = Math.floor(r.x - r.w / 2);
      const ry = Math.floor(r.y - r.h - hop);
      const isHurt = this.time < r.hurtUntil;
      const isSlowed = this.time < r.slowUntil;
      const isBurning = this.time < r.burnUntil;

      this._px(ctx, rx, r.y - 1, r.w, 3, 'rgba(0,0,0,0.45)');
      this._px(ctx, rx - 1, ry - 1, r.w + 2, r.h + 2, '#0b0e16');
      const bodyCol = isHurt ? '#ffffff' : isSlowed ? '#38bdf8' : isBurning ? '#f97316' : r.color;
      this._px(ctx, rx, ry, r.w, r.h, bodyCol);
      this._px(ctx, rx + 2, ry + 2, r.w - 4, Math.max(2, Math.floor(r.h * 0.4)), isHurt ? '#ffffff' : r.hi);
      const eyeX = r.side === 'left' ? rx + r.w - 4 : rx + 2;
      this._px(ctx, eyeX, ry + 3, 2, 2, r.type === 'siege_golem' ? '#fef08a' : '#ef4444');
      if (r.type === 'siege_golem') this._px(ctx, rx + 5, ry + 9, 8, 5, '#fde047');

      if (r.hp < r.maxHp) {
        const bw = r.w + 4;
        this._px(ctx, rx - 2, ry - 5, bw, 3, '#0f172a');
        this._px(ctx, rx - 1, ry - 4, Math.max(1, Math.round((bw - 2) * (r.hp / r.maxHp))), 1, '#ef4444');
      }
    }

    // 13. Live Pixel Projectiles & Stepped Bresenham Lightning
    for (const p of this.projectiles) {
      const t = p.age / p.duration;
      const arc = p.kind === 'fire' ? Math.sin(t * Math.PI) * 22 : Math.sin(t * Math.PI) * 8;
      const cx = p.sx + (p.tx - p.sx) * t;
      const cy = p.sy + (p.ty - p.sy) * t - arc;
      if (p.kind === 'fire') {
        this._px(ctx, cx - 3, cy - 3, 6, 6, '#ef4444');
        this._px(ctx, cx - 1, cy - 1, 3, 3, '#fef08a');
      } else if (p.kind === 'ice') {
        this._px(ctx, cx - 3, cy - 1, 6, 3, '#38bdf8');
        this._px(ctx, cx - 1, cy - 1, 2, 2, '#ffffff');
      } else {
        this._px(ctx, cx - 3, cy, 6, 2, '#fde68a');
      }
    }

    for (const a of this.lightningArcs) {
      for (let i = 0; i < a.pts.length - 1; i++) {
        const p1 = a.pts[i];
        const p2 = a.pts[i + 1];
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2 + Math.round((Math.random() - 0.5) * 14);
        this._pxLine(ctx, p1.x, p1.y, mx, my, 2, '#38bdf8');
        this._pxLine(ctx, mx, my, p2.x, p2.y, 2, '#38bdf8');
        this._pxLine(ctx, p1.x, p1.y, mx, my, 1, '#fef08a');
        this._pxLine(ctx, mx, my, p2.x, p2.y, 1, '#fef08a');
      }
    }

    for (const b of this.fxBursts) {
      this._px(ctx, b.x, b.y, b.size, b.size, b.color);
    }

    // 14. Crisp Pixel Fireflies / Blood Spores
    for (const f of this.fireflies) {
      const fx = f.x + pFg + Math.round(Math.sin(this.time * 1.2 + f.phase) * 10);
      const fy = f.y + Math.round(Math.cos(this.time * 1.6 + f.phase) * 5);
      if (Math.sin(this.time * 2.8 + f.phase) > -0.25) {
        this._px(ctx, fx, fy, 2, 2, bm ? '#fb7185' : f.color);
      }
    }
  }
}
