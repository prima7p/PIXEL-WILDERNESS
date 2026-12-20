import { BIOME_COLORS, WORLD_PIXEL_SIZE } from '../config/clientConfig.js';

/**
 * Handles Quests & Achievements Panel, Full World Map Modal, and Character Stats Panel.
 */
export class QuestMapUI {
  constructor(app) {
    this.app = app;
    this.activeTab = 'quests';

    document.querySelectorAll('[data-quest-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.questTab;
        document.querySelectorAll('[data-quest-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('quests-list').classList.toggle('hidden', this.activeTab !== 'quests');
        document.getElementById('achievements-list').classList.toggle('hidden', this.activeTab !== 'achievements');
        this.renderQuests();
      });
    });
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
    const canvas = document.getElementById('worldmap-canvas');
    const ctx = canvas.getContext('2d');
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

      // Draw Boss Shrines & 128x128 Titan Landmarks
      ctx.font = 'bold 13px monospace';
      for (const s of bossShrines || []) {
        const mx = (s.x / WORLD_PIXEL_SIZE) * W;
        const my = (s.y / WORLD_PIXEL_SIZE) * H;
        ctx.fillStyle = '#fde047';
        ctx.fillText('★', mx - 5, my + 5);
      }
      for (const lm of overview.titanLandmarks || []) {
        const lx = (lm.x / WORLD_PIXEL_SIZE) * W;
        const ly = (lm.y / WORLD_PIXEL_SIZE) * H;
        ctx.fillStyle = '#c084fc';
        ctx.fillText('◈', lx - 5, ly + 5);
      }

      const bossHtml = (bossShrines || [])
        .map((s) => `★ ${s.name} (${s.bossType.replace(/_/g, ' ')})`)
        .join('<br/>');
      const lmHtml = (overview.titanLandmarks || [])
        .map((l) => `◈ ${l.name} (${l.biome.replace(/_/g, ' ')})`)
        .join('<br/>');
      document.getElementById('map-boss-list').innerHTML = `${bossHtml}<br/><br/><strong style="color:#c084fc">TITAN LANDMARKS (128×128)</strong><br/>${lmHtml}`;
    }

    // Draw Buildings & Sanctuary Core
    const scene = window.PW_WORLD_SCENE;
    if (scene) {
      for (const b of scene.buildings.values()) {
        const bx = (b.data.x / WORLD_PIXEL_SIZE) * W;
        const by = (b.data.y / WORLD_PIXEL_SIZE) * H;
        if (b.data.type === 'base_core') {
          ctx.fillStyle = '#fde047';
          ctx.fillRect(bx - 4, by - 4, 9, 9);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(bx - 2, by - 2, 5, 5);
        } else {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(bx - 2, by - 2, 5, 5);
        }
      }
    }

    // Draw Online Players
    const snap = this.app.ui.hud.latestSnapshot;
    for (const p of snap?.players || []) {
      const px = (p.x / WORLD_PIXEL_SIZE) * W;
      const py = (p.y / WORLD_PIXEL_SIZE) * H;
      ctx.fillStyle = p.id === this.app.state.selfPlayerId ? '#fde047' : '#ffffff';
      ctx.fillRect(px - 3, py - 3, 7, 7);
      ctx.fillStyle = '#000';
      ctx.fillText(p.name, px + 6, py + 4);
      ctx.fillStyle = '#fff';
      ctx.fillText(p.name, px + 5, py + 3);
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
    const skill = this.app.network.catalog?.classSkills?.[self.characterClass];
    const perksCatalog = this.app.network.catalog?.perks || {};
    const items = this.app.network.catalog?.items || {};
    const weapon = self.equipment?.weapon ? items[self.equipment.weapon] : null;
    const armor = self.equipment?.armor ? items[self.equipment.armor] : null;
    const tool = self.equipment?.tool ? items[self.equipment.tool] : null;

    const ownedPerks = Object.entries(self.stats?.perks || {})
      .filter(([, r]) => r > 0)
      .map(([id, rank]) => {
        const p = perksCatalog[id];
        return `<span class="perk-chip" style="border-color:${p?.color || '#fde047'}">${p?.name || id} <strong>Lv.${rank}</strong></span>`;
      })
      .join('');

    body.innerHTML = `
      <div class="form-grid">
        <div>
          <h3>IDENTITY</h3>
          <div class="char-panel-head">
            <img class="char-panel-portrait" src="/assets/ui/characters/${self.characterClass}.png" alt="${cls?.name || self.characterClass}" />
            <div>
              <p>Name: <strong>${self.name}</strong></p>
              <p>Class: <strong>${cls?.name || self.characterClass}</strong><br/><span class="muted-text">${cls?.bonus || ''}</span></p>
            </div>
          </div>
          <p>Active Skill [SPACE/F]: <strong>${skill?.name || 'Skill'}</strong><br/><span class="muted-text">${skill?.description || ''}</span></p>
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
      <div class="divider"></div>
      <h3>ROGUELITE PERKS</h3>
      <div class="perk-chips-wrap">${ownedPerks || '<span class="muted-text">Level up by fighting, gathering, or building to draft Survivor Perks!</span>'}</div>
    `;
  }
}
