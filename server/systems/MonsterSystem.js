const crypto = require('crypto');
const { MONSTERS, BIOME_MONSTER_POOLS } = require('../config/monsters');
const { TILE_SIZE, WORLD_TILES, WORLD_PIXEL_SIZE, SOLID_TILES } = require('../config/gameConfig');

/**
 * Server-authoritative Monster AI State Machine (Idle, Patrol, Chase, Attack, TakeDamage, Flee, Death),
 * Night Raid Waves, 5 Biome Bosses with special skills, and World Loot Drops.
 */
class MonsterSystem {
  constructor(worldManager) {
    this.world = worldManager;
    this.monsters = new Map(); // uid -> monster
    this.lootDrops = new Map(); // uid -> { uid, x, y, itemId, quantity, createdAt }
    this.lastSpawnCheckAt = 0;
    this.lastNightWaveAt = 0;
    this.maxRegularMonsters = 42;
  }

  initializeBossesAndSpawns() {
    // Load persisted monsters if any
    const saved = this.world.repo.loadWorldMonsters(this.world.worldId);
    for (const row of saved) {
      const def = MONSTERS[row.monster_type];
      if (!def || row.hp <= 0) continue;
      this.monsters.set(row.uid, this._createMonsterObj(row.uid, def, row.pos_x, row.pos_y, row.home_x, row.home_y, row.hp));
    }

    // Ensure all 5 Biome Bosses exist at their shrines
    for (const shrine of this.world.generator.bossShrines) {
      const alreadyExists = Array.from(this.monsters.values()).some((m) => m.type === shrine.bossType && m.hp > 0);
      if (!alreadyExists) {
        const bx = shrine.tileX * TILE_SIZE + TILE_SIZE / 2;
        const by = shrine.tileY * TILE_SIZE + TILE_SIZE / 2;
        this.spawnMonster(shrine.bossType, bx, by);
      }
    }

    // Seed an initial set of Green Forest slimes & goblins outside the spawn plaza
    const center = WORLD_PIXEL_SIZE / 2;
    const starterRing = [
      ['slime', center + 340, center - 160],
      ['slime', center - 350, center + 180],
      ['slime', center + 260, center + 310],
      ['goblin', center - 420, center - 290],
      ['goblin', center + 440, center - 310],
      ['wolf', center - 390, center + 410]
    ];
    for (const [type, x, y] of starterRing) {
      if (this._countRegularMonsters() < 12 && !this._isTileBlocked(x, y)) {
        this.spawnMonster(type, x, y);
      }
    }
  }

  _createMonsterObj(uid, def, x, y, homeX, homeY, hpOverride = null) {
    const hpMult = this.world.adminService?.modifiers?.monsterHpMult || 1.0;
    const dmgMult = this.world.adminService?.modifiers?.monsterDmgMult || 1.0;
    const scaledMaxHp = Math.max(10, Math.round(def.maxHp * hpMult));
    const scaledDmg = Math.max(1, Math.round(def.damage * dmgMult));
    return {
      uid,
      type: def.id,
      name: def.name,
      biome: def.biome,
      isBoss: Boolean(def.isBoss),
      x,
      y,
      homeX,
      homeY,
      vx: 0,
      vy: 0,
      hp: hpOverride != null ? hpOverride : scaledMaxHp,
      maxHp: scaledMaxHp,
      damage: scaledDmg,
      speed: def.speed,
      aggroRange: def.aggroRange,
      attackRange: def.attackRange,
      attackCooldownMs: def.attackCooldownMs,
      state: 'idle',
      stateUntil: 0,
      patrolTargetX: x,
      patrolTargetY: y,
      targetPlayerId: null,
      targetBuildingUid: null,
      lastAttackAt: 0,
      lastSkillAt: 0,
      hurtUntil: 0,
      slowUntil: 0,
      slowFactor: 0,
      burnUntil: 0,
      burnDps: 0,
      lastBurnTick: 0,
      isWaveRaider: false
    };
  }

  spawnMonster(type, x, y, opts = {}) {
    const def = MONSTERS[type];
    if (!def) return null;
    const clampedX = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, x));
    const clampedY = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, y));
    const uid = `mon_${crypto.randomBytes(5).toString('hex')}`;
    const m = this._createMonsterObj(uid, def, clampedX, clampedY, clampedX, clampedY);
    if (opts.isWaveRaider) m.isWaveRaider = true;
    this.monsters.set(uid, m);
    return m;
  }

  summonBiomeBossNear(player, requestedBossType = null) {
    const biome = this.world.generator.getBiomeAtPixel(player.x, player.y);
    const shrine = requestedBossType
      ? this.world.generator.bossShrines.find((s) => s.bossType === requestedBossType)
      : this.world.generator.bossShrines.find((s) => s.biome === biome) || this.world.generator.bossShrines[0];
    const bossType = requestedBossType || shrine?.bossType || 'forest_guardian';
    const existing = Array.from(this.monsters.values()).find((m) => m.type === bossType && m.hp > 0);
    if (existing) {
      // Teleport/awaken the boss closer to the summoner
      existing.x = player.x + 170;
      existing.y = player.y;
      existing.state = 'chase';
      existing.targetPlayerId = player.id;
      this.world.emitRoomEvent('world:announcement', {
        text: `${existing.name} has been awakened nearby!`,
        type: 'danger'
      });
      return { ok: true, message: `Awakened ${existing.name}!` };
    }
    const spawned = this.spawnMonster(bossType, player.x + 170, player.y);
    if (!spawned) return { ok: false, error: `Unknown boss type: ${bossType}` };
    this.world.emitRoomEvent('world:announcement', {
      text: `${spawned.name} has been summoned nearby!`,
      type: 'danger'
    });
    return { ok: true, message: `Summoned ${spawned.name}!` };
  }

  clearRegularMonsters() {
    let removed = 0;
    for (const [uid, m] of Array.from(this.monsters.entries())) {
      if (m.isBoss) continue;
      this.monsters.delete(uid);
      this.world.emitRoomEvent('monster:died', { uid, x: m.x, y: m.y, isBoss: false, drops: [] });
      removed++;
    }
    return removed;
  }

  update(dtSec, now) {
    const isNight = this.world.survivalSystem.isNight();
    const isBloodMoon = this.world.survivalSystem.isBloodMoon();
    const diffMult = this.world.settings?.difficulty === 'hard' ? 1.3 : this.world.settings?.difficulty === 'easy' ? 0.75 : 1.0;

    // 1. Periodic ambient spawning around active players
    if (now - this.lastSpawnCheckAt > 4500 && this.world.players.size > 0) {
      this.lastSpawnCheckAt = now;
      this._maintainBiomePopulation(isNight);
    }

    // 2. Night & Blood Moon Defense Wave Spawner — targets Sanctuary Core, bases & towers!
    const waveInterval = isBloodMoon ? 9500 : 14000;
    if (isNight && now - this.lastNightWaveAt > waveInterval && this.world.players.size > 0) {
      this.lastNightWaveAt = now;
      this._spawnNightWave(isBloodMoon);
    }

    // 3. Update every monster AI + status effects
    for (const m of this.monsters.values()) {
      if (m.hp <= 0) continue;

      // Burn DoT tick
      if (m.burnUntil > now && now - m.lastBurnTick >= 500) {
        m.lastBurnTick = now;
        this.damageMonster(m, Math.max(2, Math.round(m.burnDps * 0.5)), null, now, 'fire');
        if (m.hp <= 0) continue;
      }

      // Venom Acid Poison DoT tick
      if (m.poisonUntil > now && now - (m.lastPoisonTick || 0) >= 500) {
        m.lastPoisonTick = now;
        this.damageMonster(m, Math.max(2, Math.round((m.poisonDps || 8) * 0.5)), null, now, 'poison');
        if (m.hp <= 0) continue;
      }

      // Hurt stagger state
      if (m.hurtUntil > now) {
        m.state = 'take_damage';
        continue;
      }

      this._stepMonsterAI(m, dtSec, now, isNight, diffMult);
    }

    // 4. Loot drop expiration & automatic pickup proximity check
    this._updateLootDrops(now);
  }

  _stepMonsterAI(m, dtSec, now, isNight, diffMult) {
    const def = MONSTERS[m.type];
    const effectiveAggro = m.isWaveRaider ? 950 : isNight ? m.aggroRange * 1.45 : m.aggroRange;
    const speedMult = m.slowUntil > now ? 1 - (m.slowFactor || 0.4) : 1.0;
    const moveSpeed = m.speed * speedMult * (isNight ? 1.12 : 1.0);

    // Find nearest alive player
    let nearestPlayer = null;
    let nearestPlayerDist = Infinity;
    for (const p of this.world.players.values()) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d < nearestPlayerDist) {
        nearestPlayerDist = d;
        nearestPlayer = p;
      }
    }

    // Find nearest player building / tower / Sanctuary Core (especially attractive to Night & Blood Moon raiders!)
    let nearestBuilding = null;
    let nearestBuildingDist = Infinity;
    const baseCore = this.world.buildingSystem.getBaseCore();
    if (m.isWaveRaider || def.isSiege || isNight) {
      for (const b of this.world.buildingSystem.buildings.values()) {
        if (b.hp <= 0 || b.type === 'floor' || b.type === 'roof' || b.type === 'spike_trap' || b.type === 'slime_trap') continue;
        const d = Math.hypot(b.x - m.x, b.y - m.y);
        if (d < nearestBuildingDist) {
          nearestBuildingDist = d;
          nearestBuilding = b;
        }
      }
      // If a Sanctuary Core is nearby and no wall is directly blocking, siege/wave raiders prioritize marching toward it!
      if (baseCore && (m.isWaveRaider || def.isSiege)) {
        const coreDist = Math.hypot(baseCore.x - m.x, baseCore.y - m.y);
        if (!nearestBuilding || (nearestBuildingDist > 120 && coreDist < 1200)) {
          nearestBuilding = baseCore;
          nearestBuildingDist = coreDist;
        }
      }
    }

    // Flee state when low HP (for timid monsters, never bosses or raiders)
    if (!m.isBoss && !m.isWaveRaider && def.fleeThreshold > 0 && m.hp / m.maxHp <= def.fleeThreshold && nearestPlayer && nearestPlayerDist < 240) {
      m.state = 'flee';
      const angle = Math.atan2(m.y - nearestPlayer.y, m.x - nearestPlayer.x);
      this._moveMonster(m, Math.cos(angle) * moveSpeed * 1.05 * dtSec, Math.sin(angle) * moveSpeed * 1.05 * dtSec);
      return;
    }

    // Pick target: player vs base structure
    let targetX = null;
    let targetY = null;
    let targetKind = null;
    let targetRef = null;
    let targetDist = Infinity;

    if (nearestPlayer && nearestPlayerDist <= effectiveAggro) {
      targetX = nearestPlayer.x;
      targetY = nearestPlayer.y;
      targetKind = 'player';
      targetRef = nearestPlayer;
      targetDist = nearestPlayerDist;
    }

    if (nearestBuilding && (def.isSiege || nearestBuildingDist < targetDist * 0.85 || (!targetRef && nearestBuildingDist <= 1200))) {
      targetX = nearestBuilding.x;
      targetY = nearestBuilding.y;
      targetKind = 'building';
      targetRef = nearestBuilding;
      targetDist = nearestBuildingDist;
    }

    if (targetRef) {
      // Boss Special Skill Check
      if (m.isBoss && targetKind === 'player' && targetDist <= (def.aoeRadius || 160) + 40) {
        if (now - m.lastSkillAt >= (def.skillCooldownMs || 6000)) {
          m.lastSkillAt = now;
          this._triggerBossSkill(m, def, now);
        }
      }

      const effectiveAttackRange = targetKind === 'building' ? m.attackRange + 14 : m.attackRange;
      if (targetDist <= effectiveAttackRange) {
        m.state = 'attack';
        m.vx = 0;
        m.vy = 0;
        if (now - m.lastAttackAt >= m.attackCooldownMs) {
          m.lastAttackAt = now;
          const dmg = Math.round(m.damage * diffMult);
          if (targetKind === 'player') {
            this.world.combatSystem.damagePlayer(targetRef, dmg, m, now);
            if (def.poisonChance && Math.random() < def.poisonChance) {
              targetRef.poisonUntil = Math.max(targetRef.poisonUntil || 0, now + 4500);
            }
          } else {
            const bldDmg = Math.round(dmg * (def.buildingDamageMult || 1.0));
            this.world.buildingSystem.damageBuilding(targetRef, bldDmg);
          }
        }
      } else {
        m.state = 'chase';
        const angle = Math.atan2(targetY - m.y, targetX - m.x);
        this._moveMonster(m, Math.cos(angle) * moveSpeed * dtSec, Math.sin(angle) * moveSpeed * dtSec, targetKind === 'building');
      }
      return;
    }

    // Idle <-> Patrol around home
    if (now >= m.stateUntil) {
      if (m.state === 'patrol') {
        m.state = 'idle';
        m.stateUntil = now + 1800 + Math.random() * 2500;
        m.vx = 0;
        m.vy = 0;
      } else {
        m.state = 'patrol';
        m.stateUntil = now + 2200 + Math.random() * 2500;
        const rAngle = Math.random() * Math.PI * 2;
        const rDist = 60 + Math.random() * 120;
        m.patrolTargetX = m.homeX + Math.cos(rAngle) * rDist;
        m.patrolTargetY = m.homeY + Math.sin(rAngle) * rDist;
      }
    }

    if (m.state === 'patrol') {
      const dist = Math.hypot(m.patrolTargetX - m.x, m.patrolTargetY - m.y);
      if (dist > 10) {
        const angle = Math.atan2(m.patrolTargetY - m.y, m.patrolTargetX - m.x);
        this._moveMonster(m, Math.cos(angle) * moveSpeed * 0.55 * dtSec, Math.sin(angle) * moveSpeed * 0.55 * dtSec);
      } else {
        m.state = 'idle';
        m.stateUntil = now + 1500;
      }
    }
  }

  _triggerBossSkill(boss, def, now) {
    this.world.emitRoomEvent('boss:skill', {
      bossUid: boss.uid,
      bossType: boss.type,
      skillName: def.skillName,
      skillType: def.skillType,
      x: boss.x,
      y: boss.y,
      radius: def.aoeRadius || 150
    });

    // Damage all players inside AoE radius
    for (const p of this.world.players.values()) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - boss.x, p.y - boss.y);
      if (d <= (def.aoeRadius || 150)) {
        this.world.combatSystem.damagePlayer(p, def.aoeDamage || 30, boss, now);
        if (def.skillType === 'toxic_nova') {
          p.poisonUntil = Math.max(p.poisonUntil || 0, now + 5000);
        }
      }
    }

    // Forest Guardian summons slime minions
    if (def.skillType === 'summon_aoe' && this._countRegularMonsters() < this.maxRegularMonsters) {
      this.spawnMonster(def.summonType || 'slime', boss.x + 48, boss.y + 30);
      this.spawnMonster(def.summonType || 'slime', boss.x - 48, boss.y - 30);
    }
  }

  _moveMonster(m, dx, dy, ignoreBuilding = false) {
    const nx = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, m.x + dx));
    const ny = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, m.y + dy));

    if (!this._isTileBlocked(nx, m.y) && (ignoreBuilding || !this.world.buildingSystem.isBlockedForEntity(nx, m.y, false))) {
      m.x = nx;
    }
    if (!this._isTileBlocked(m.x, ny) && (ignoreBuilding || !this.world.buildingSystem.isBlockedForEntity(m.x, ny, false))) {
      m.y = ny;
    }
  }

  _isTileBlocked(px, py) {
    const tx = Math.floor(px / TILE_SIZE);
    const ty = Math.floor(py / TILE_SIZE);
    return SOLID_TILES.has(this.world.generator.getTileAt(tx, ty));
  }

  damageMonster(monster, damage, attackerPlayer, now, source = 'player') {
    if (!monster || monster.hp <= 0) return false;
    // Venom Spire Acid Armor Shred (+25% damage taken while corroded)
    const shredMult = monster.armorShredUntil && monster.armorShredUntil > now ? 1.25 : 1.0;
    const effectiveDamage = Math.max(1, Math.round(damage * shredMult));
    monster.hp = Math.max(0, monster.hp - effectiveDamage);
    monster.hurtUntil = now + 140;

    this.world.emitRoomEvent('vfx:hit', {
      x: monster.x,
      y: monster.y,
      amount: effectiveDamage,
      kind: source
    });

    if (monster.hp > 0) return false;

    // Monster Death
    monster.state = 'death';
    const def = MONSTERS[monster.type];
    this.monsters.delete(monster.uid);

    // Spawn loot drops on ground
    const droppedItems = [];
    for (const entry of def.loot || []) {
      if (Math.random() <= entry.chance) {
        const qty = entry.min + Math.floor(Math.random() * (entry.max - entry.min + 1));
        if (qty > 0) {
          const dropUid = `loot_${crypto.randomBytes(5).toString('hex')}`;
          const drop = {
            uid: dropUid,
            x: monster.x + (Math.random() - 0.5) * 32,
            y: monster.y + (Math.random() - 0.5) * 32,
            itemId: entry.item,
            quantity: qty,
            createdAt: now
          };
          this.lootDrops.set(dropUid, drop);
          droppedItems.push(drop);
        }
      }
    }

    // Award XP & Quest progress to attacker or nearby players
    const beneficiaries = new Set();
    if (attackerPlayer && attackerPlayer.alive) beneficiaries.add(attackerPlayer);
    for (const p of this.world.players.values()) {
      if (p.alive && Math.hypot(p.x - monster.x, p.y - monster.y) <= 420) {
        beneficiaries.add(p);
      }
    }

    for (const p of beneficiaries) {
      this.world.combatSystem.awardXp(p, def.xp);
      this.world.questSystem.recordKill(p, monster);
    }

    this.world.emitRoomEvent('monster:died', {
      uid: monster.uid,
      type: monster.type,
      name: monster.name,
      isBoss: monster.isBoss,
      x: monster.x,
      y: monster.y,
      drops: droppedItems
    });

    if (monster.isBoss) {
      this.world.emitRoomEvent('world:announcement', {
        text: `VICTORY! ${monster.name} has been defeated! Rare loot dropped!`,
        type: 'success'
      });
    }

    return true;
  }

  _updateLootDrops(now) {
    for (const [uid, drop] of this.lootDrops.entries()) {
      // Expire after 90 seconds
      if (now - drop.createdAt > 90000) {
        this.lootDrops.delete(uid);
        this.world.emitRoomEvent('loot:removed', { uid });
        continue;
      }

      // Automatic pickup when an alive player walks over loot
      for (const p of this.world.players.values()) {
        if (!p.alive) continue;
        if (Math.hypot(p.x - drop.x, p.y - drop.y) <= 46) {
          const added = this.world.inventorySystem.addItem(p, drop.itemId, drop.quantity);
          if (added > 0) {
            this.lootDrops.delete(uid);
            this.world.emitRoomEvent('loot:collected', {
              uid,
              playerId: p.id,
              itemId: drop.itemId,
              quantity: added
            });
            this.world.emitPlayerInventory(p);
            this.world.savePlayerAsync(p);
          }
          break;
        }
      }
    }
  }

  _maintainBiomePopulation(isNight) {
    const cap = isNight ? this.maxRegularMonsters : Math.floor(this.maxRegularMonsters * 0.72);
    if (this._countRegularMonsters() >= cap) return;

    const players = Array.from(this.world.players.values()).filter((p) => p.alive);
    if (players.length === 0) return;

    const anchor = players[Math.floor(Math.random() * players.length)];
    const angle = Math.random() * Math.PI * 2;
    const dist = 360 + Math.random() * 340;
    const sx = anchor.x + Math.cos(angle) * dist;
    const sy = anchor.y + Math.sin(angle) * dist;

    // Keep exact spawn plaza peaceful during daytime
    const center = WORLD_PIXEL_SIZE / 2;
    if (!isNight && Math.hypot(sx - center, sy - center) < 250) return;
    if (this._isTileBlocked(sx, sy)) return;

    const biome = this.world.generator.getBiomeAtPixel(sx, sy);
    const pool = BIOME_MONSTER_POOLS[biome] || BIOME_MONSTER_POOLS.green_forest;
    const monsterType = pool[Math.floor(Math.random() * pool.length)];
    this.spawnMonster(monsterType, sx, sy);
  }

  _spawnNightWave(isBloodMoon = false) {
    const cap = isBloodMoon ? this.maxRegularMonsters + 18 : this.maxRegularMonsters + 10;
    if (this._countRegularMonsters() >= cap) return;
    const players = Array.from(this.world.players.values()).filter((p) => p.alive);
    if (players.length === 0) return;

    const baseCore = this.world.buildingSystem.getBaseCore();
    const anchor = baseCore || players[Math.floor(Math.random() * players.length)];
    const day = this.world.survivalSystem.dayNumber;
    const count = isBloodMoon
      ? Math.min(8, 4 + Math.floor(day * 0.7))
      : Math.min(5, 2 + Math.floor(day * 0.6));
    const biome = this.world.generator.getBiomeAtPixel(anchor.x, anchor.y);
    const pool = BIOME_MONSTER_POOLS[biome] || BIOME_MONSTER_POOLS.green_forest;

    // Pick a cohesive directional assault vector so players get a meaningful Raid Warning!
    const baseAngle = Math.random() * Math.PI * 2;
    const dirLabel = this._angleToCompass(baseAngle);
    let spawnedCount = 0;
    let leadX = anchor.x + Math.cos(baseAngle) * 460;
    let leadY = anchor.y + Math.sin(baseAngle) * 460;

    let spawnedSiege = false;
    for (let i = 0; i < count; i++) {
      let sx = 0;
      let sy = 0;
      let validSpot = false;
      for (let attempt = 0; attempt < 8; attempt++) {
        const angle = baseAngle + (Math.random() - 0.5) * 0.65 + attempt * 0.5;
        const dist = 420 + Math.random() * 140;
        sx = anchor.x + Math.cos(angle) * dist;
        sy = anchor.y + Math.sin(angle) * dist;
        if (!this._isTileBlocked(sx, sy)) {
          validSpot = true;
          break;
        }
      }
      if (!validSpot) continue;
      // Blood Moon waves always include at least one Siege Demolisher!
      const type = isBloodMoon && !spawnedSiege ? 'siege_golem' : pool[Math.floor(Math.random() * pool.length)];
      const m = this.spawnMonster(type, sx, sy, { isWaveRaider: true });
      if (m) {
        if (type === 'siege_golem') spawnedSiege = true;
        spawnedCount++;
        leadX = m.x;
        leadY = m.y;
      }
    }

    if (spawnedCount > 0) {
      this.world.survivalSystem.waveNumber += 1;
      this.world.emitRoomEvent('world:raid_alert', {
        waveNumber: this.world.survivalSystem.waveNumber,
        direction: dirLabel,
        x: Math.round(leadX),
        y: Math.round(leadY),
        isBloodMoon,
        count: spawnedCount
      });
    }
  }

  _angleToCompass(angle) {
    const deg = ((angle * 180) / Math.PI + 360) % 360;
    if (deg >= 315 || deg < 45) return 'EAST';
    if (deg >= 45 && deg < 135) return 'SOUTH';
    if (deg >= 135 && deg < 225) return 'WEST';
    return 'NORTH';
  }

  _countRegularMonsters() {
    let c = 0;
    for (const m of this.monsters.values()) {
      if (!m.isBoss) c++;
    }
    return c;
  }

  serializeAll() {
    const out = [];
    for (const m of this.monsters.values()) {
      out.push({
        uid: m.uid,
        type: m.type,
        name: m.name,
        isBoss: m.isBoss,
        x: Math.round(m.x),
        y: Math.round(m.y),
        hp: Math.round(m.hp),
        maxHp: m.maxHp,
        state: m.state,
        slowed: m.slowUntil > Date.now(),
        burning: m.burnUntil > Date.now()
      });
    }
    return out;
  }

  serializeLoot() {
    return Array.from(this.lootDrops.values());
  }
}

module.exports = MonsterSystem;
