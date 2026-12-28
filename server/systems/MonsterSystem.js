const crypto = require('crypto');
const { MONSTERS, BIOME_MONSTER_POOLS, DAY_WILDLIFE_POOLS } = require('../config/monsters');
const { TILE_SIZE, WORLD_TILES, WORLD_PIXEL_SIZE, SOLID_TILES } = require('../config/gameConfig');

const ACTIVE_AI_RADIUS_PX = 55 * TILE_SIZE; // 55m Active-Radius AI Freeze / Hibernation!
const SNAPSHOT_RADIUS_PX = 70 * TILE_SIZE;  // Send nearby creatures (+ all bosses/pets/raiders) cleanly!

/**
 * Server-authoritative Monster AI State Machine (Idle, Patrol, Chase, Attack, TakeDamage, Flee, Death),
 * Night Raid Waves, 5 Biome Bosses with special skills, and World Loot Drops.
 */
class MonsterSystem {
  constructor(worldManager) {
    this.world = worldManager;
    this.monsters = new Map(); // uid -> monster
    this.lootDrops = new Map(); // uid -> { uid, x, y, itemId, quantity, createdAt }
    this.waveHordes = []; // 2-Tier Long-Distance Macro Hordes marching from outer Wave Portals (268m)!
    this.bossRespawnTimers = new Map(); // bossType -> respawnAt timestamp (5 min auto-respawn!)
    this.activeWaveNumber = 0;
    this.lastWaveNightDay = 0;
    this.lastSpawnCheckAt = 0;
    this.lastNightWaveAt = 0;
    this.maxRegularMonsters = 42;
    this.maxActiveWaveMonsters = 56;
  }

  initializeBossesAndSpawns() {
    // Load persisted monsters & tamed Companion Pets if any
    const saved = this.world.repo.loadWorldMonsters(this.world.worldId);
    for (const row of saved) {
      const def = MONSTERS[row.monster_type];
      if (!def || row.hp <= 0) continue;
      const mon = this._createMonsterObj(row.uid, def, row.pos_x, row.pos_y, row.home_x, row.home_y, row.hp);
      if (typeof row.state === 'string' && row.state.startsWith('tamed:')) {
        const [, ownerStr, ...nameParts] = row.state.split(':');
        const ownerId = Number(ownerStr);
        if (Number.isInteger(ownerId) && ownerId > 0) {
          mon.disposition = 'tamed';
          mon.tameable = null;
          mon.ownerPlayerId = ownerId;
          mon.name = nameParts.join(':') || 'Companion Wolf';
          mon.maxHp = Math.max(190, row.max_hp || 190);
          mon.hp = Math.min(mon.maxHp, row.hp);
          mon.damage = 20;
          mon.speed = 165;
          mon.state = 'idle';
        }
      }
      this.monsters.set(row.uid, mon);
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

    // Seed daytime passive/neutral wildlife & tameables + starter mobs around the 64x64 Base outskirts!
    const center = WORLD_PIXEL_SIZE / 2;
    const starterRing = [
      ['rabbit', center + 280, center - 120],
      ['rabbit', center - 260, center + 160],
      ['deer', center + 360, center + 240],
      ['wolf_pup', center - 240, center - 220],
      ['wild_horse', center + 390, center - 260],
      ['wild_boar', center - 460, center + 340],
      ['slime', center + 520, center - 220],
      ['goblin', center - 540, center - 340],
      ['wolf', center - 480, center + 480]
    ];
    for (const [type, x, y] of starterRing) {
      if (this._countRegularMonsters() < 20 && !this._isTileBlocked(x, y)) {
        this.spawnMonster(type, x, y);
      }
    }
  }

  _createMonsterObj(uid, def, x, y, homeX, homeY, hpOverride = null) {
    // Distance-based Threat Scaling across the 1 km² world (Tier 3: 280-410m, Tier 4: 410-512m!)
    const centerPx = WORLD_PIXEL_SIZE / 2;
    const distTiles = Math.hypot(x - centerPx, y - centerPx) / TILE_SIZE;
    const isHostile = !def.disposition || def.disposition === 'hostile';
    const tierHpMult = !def.isBoss && isHostile ? (distTiles > 410 ? 1.45 : distTiles > 280 ? 1.2 : 1.0) : 1.0;
    const tierDmgMult = !def.isBoss && isHostile ? (distTiles > 410 ? 1.3 : distTiles > 280 ? 1.15 : 1.0) : 1.0;
    const scaledMaxHp = Math.round(def.maxHp * tierHpMult);

    return {
      uid,
      type: def.id,
      name: def.name,
      biome: def.biome,
      isBoss: Boolean(def.isBoss),
      disposition: def.disposition || 'hostile', // 'passive' | 'neutral' | 'hostile' | 'tamed'
      timid: Boolean(def.timid),
      tameable: def.tameable || null,
      ownerPlayerId: null,
      provokedUntil: 0,
      sleeping: false,
      x,
      y,
      homeX,
      homeY,
      vx: 0,
      vy: 0,
      hp: hpOverride != null ? hpOverride : scaledMaxHp,
      maxHp: scaledMaxHp,
      damage: Math.round(def.damage * tierDmgMult),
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

  /**
   * [E] Taming System for Wild Wolf Pup (Companion Pet) & Wild Steed (12 m/s Dire Steed Mount Upgrade!)
   */
  tameCreature(player, uid, now) {
    if (!player || !player.alive) return { ok: false, error: 'Cannot tame while defeated.' };
    const m = this.monsters.get(uid);
    if (!m || m.hp <= 0) return { ok: false, error: 'Creature not found.' };
    if (m.disposition === 'tamed') return { ok: false, error: `${m.name} is already tamed!` };
    if (!m.tameable) return { ok: false, error: `${m.name} cannot be tamed.` };

    const dist = Math.hypot(m.x - player.x, m.y - player.y);
    if (dist > 135) return { ok: false, error: `Move closer to tame ${m.name}.` };

    const { item, qty, kind } = m.tameable;
    const inv = this.world.inventorySystem;
    if (!inv.hasItems(player, { [item]: qty })) {
      return { ok: false, error: `Need ${qty}× ${item.replace(/_/g, ' ')} to tame ${m.name}!` };
    }

    if (kind === 'pet') {
      let existingPets = 0;
      for (const other of this.monsters.values()) {
        if (other.disposition === 'tamed' && other.ownerPlayerId === player.id && other.hp > 0) existingPets++;
      }
      if (existingPets >= 2) {
        return { ok: false, error: 'You already have 2 Companion Pets following you!' };
      }
      inv.consumeItems(player, { [item]: qty });
      m.disposition = 'tamed';
      m.tameable = null;
      m.ownerPlayerId = player.id;
      m.name = `${player.name}'s Wolf`;
      m.maxHp = 190;
      m.hp = 190;
      m.damage = 20;
      m.speed = 165;
      this.world.emitPlayerInventory(player);
      this.world.emitRoomEvent('vfx:heal', { x: m.x, y: m.y, amount: 100 });
      this.world.savePlayerAsync(player);
      return { ok: true, kind: 'pet', message: `🐺 Tamed ${m.name}! It will follow you & fight hostile monsters!` };
    }

    if (kind === 'mount_upgrade') {
      inv.consumeItems(player, { [item]: qty });
      if (!player.stats) player.stats = {};
      player.stats.mountTier = 2;
      player.mounted = true;
      player.stamina = player.maxStamina;
      player.hp = Math.min(player.maxHp, player.hp + 40);
      this.monsters.delete(m.uid);
      this.world.emitPlayerInventory(player);
      this.world.emitRoomEvent('vfx:levelup', { x: player.x, y: player.y, level: player.level });
      this.world.savePlayerAsync(player);
      return { ok: true, kind: 'mount_upgrade', message: '🐎 Tamed Dire Steed! Mount speed permanently upgraded to 12 m/s!' };
    }

    return { ok: false, error: 'Unsupported taming type.' };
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

  _findSafeSpawnNear(cx, cy, minDist = 140, maxDist = 210) {
    const radii = [minDist, Math.round((minDist + maxDist) / 2), maxDist];
    for (const r of radii) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const x = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, cx + Math.cos(a) * r));
        const y = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, cy + Math.sin(a) * r));
        if (!this._isTileBlocked(x, y) && !this.world.buildingSystem?.isBlockedForEntity(x, y, false)) {
          return { x, y };
        }
      }
    }
    return { x: cx, y: cy };
  }

  summonBiomeBossNear(player) {
    const biome = this.world.generator.getBiomeAtPixel(player.x, player.y);
    const shrine = this.world.generator.bossShrines.find((s) => s.biome === biome) || this.world.generator.bossShrines[0];
    const safe = this._findSafeSpawnNear(player.x, player.y, 145, 215);
    this.bossRespawnTimers.delete(shrine.bossType);
    const existing = Array.from(this.monsters.values()).find((m) => m.type === shrine.bossType && m.hp > 0);
    if (existing) {
      // Teleport/awaken the boss onto a guaranteed walkable tile near the summoner!
      existing.x = safe.x;
      existing.y = safe.y;
      existing.state = 'chase';
      existing.targetPlayerId = player.id;
      this.world.emitRoomEvent('world:announcement', {
        text: `${existing.name} has been awakened nearby!`,
        type: 'danger'
      });
      return { ok: true, message: `Awakened ${existing.name}!` };
    }
    const boss = this.spawnMonster(shrine.bossType, safe.x, safe.y);
    this.world.emitRoomEvent('world:announcement', {
      text: `BOSS SUMMONED: ${boss.name} enters the battlefield!`,
      type: 'danger'
    });
    return { ok: true, message: `Summoned ${boss.name}!` };
  }

  update(dtSec, now) {
    const isNight = this.world.survivalSystem.isNight();
    const diff = this.world.settings?.difficulty;
    const diffMult = diff === 'extreme' ? 1.6 : diff === 'hard' ? 1.3 : diff === 'easy' ? 0.75 : 1.0;

    // 1. Periodic ambient spawning around active players + Automatic 5-min Boss Respawn!
    if (now - this.lastSpawnCheckAt > 4500 && this.world.players.size > 0) {
      this.lastSpawnCheckAt = now;
      this._maintainBiomePopulation(isNight);
      for (const [bossType, respawnAt] of this.bossRespawnTimers.entries()) {
        if (now < respawnAt) continue;
        this.bossRespawnTimers.delete(bossType);
        const alreadyAlive = Array.from(this.monsters.values()).some((m) => m.type === bossType && m.hp > 0);
        if (alreadyAlive) continue;
        const shrine = this.world.generator.bossShrines.find((s) => s.bossType === bossType);
        if (shrine) {
          const bx = shrine.tileX * TILE_SIZE + TILE_SIZE / 2;
          const by = shrine.tileY * TILE_SIZE + TILE_SIZE / 2;
          const boss = this.spawnMonster(bossType, bx, by);
          if (boss) {
            this.world.emitRoomEvent('world:announcement', {
              text: `☠ ${boss.name} has respawned at ${shrine.name}!`,
              type: 'danger'
            });
          }
        }
      }
    }

    // 2. Long-Distance Wave Portal Assaults (keyed by night cycle ID so 00:00 midnight never fires a duplicate full wave!)
    const dayNum = this.world.survivalSystem.dayNumber;
    const nightId = this.world.survivalSystem.timeOfDay >= 0.78 ? dayNum : dayNum - 1;
    if (isNight && this.world.players.size > 0 && this.lastWaveNightDay !== nightId) {
      this.lastWaveNightDay = nightId;
      this.lastNightWaveAt = now;
      this.triggerWaveAssault({ dayNumber: dayNum });
    } else if (isNight && now - this.lastNightWaveAt > 42000 && this.world.players.size > 0 && this.waveHordes.length === 0) {
      this.lastNightWaveAt = now;
      this.triggerWaveAssault({ dayNumber: dayNum, reinforce: true });
    }
    this._updateWaveHordes(dtSec, now);

    // 3. Update every monster / wildlife AI + 55m Active-Radius AI Freeze!
    const alivePlayers = Array.from(this.world.players.values()).filter((p) => p.alive);
    for (const m of this.monsters.values()) {
      if (m.hp <= 0) continue;

      // Active-Radius AI Freeze (55m): freeze far-away ambient creatures for silky 60 FPS across 1 km²!
      if (!m.isWaveRaider && !m.isBoss && m.disposition !== 'tamed') {
        let nearAny = false;
        for (const p of alivePlayers) {
          if (Math.hypot(p.x - m.x, p.y - m.y) <= ACTIVE_AI_RADIUS_PX) {
            nearAny = true;
            break;
          }
        }
        if (!nearAny) {
          m.sleeping = true;
          m.state = 'idle';
          continue;
        }
      }
      m.sleeping = false;

      // Burn DoT tick
      if (m.burnUntil > now && now - m.lastBurnTick >= 500) {
        m.lastBurnTick = now;
        this.damageMonster(m, Math.max(2, Math.round(m.burnDps * 0.5)), null, now, 'fire');
        if (m.hp <= 0) continue;
      }

      // Hurt stagger state
      if (m.hurtUntil > now) {
        m.state = 'take_damage';
        continue;
      }

      if (m.disposition === 'tamed') {
        this._stepCompanionPetAI(m, dtSec, now);
      } else if (m.disposition === 'passive') {
        this._stepPassiveWildlifeAI(m, dtSec, now, alivePlayers);
      } else {
        this._stepMonsterAI(m, dtSec, now, isNight, diffMult);
      }
    }

    // 4. Loot drop expiration & automatic pickup proximity check
    this._updateLootDrops(now);
  }

  _stepPassiveWildlifeAI(m, dtSec, now, alivePlayers) {
    let threat = null;
    let bestD = Infinity;
    for (const p of alivePlayers) {
      const d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d < bestD) { bestD = d; threat = p; }
    }

    const spookDist = m.timid ? (m.provokedUntil > now ? 340 : 145) : (m.provokedUntil > now ? 280 : 0);
    if (threat && spookDist > 0 && bestD < spookDist) {
      m.state = 'flee';
      const angle = Math.atan2(m.y - threat.y, m.x - threat.x);
      this._moveMonster(m, Math.cos(angle) * m.speed * dtSec, Math.sin(angle) * m.speed * dtSec);
      return;
    }

    // Peaceful grazing & wandering
    if (now >= m.stateUntil) {
      if (m.state === 'patrol') {
        m.state = 'idle';
        m.stateUntil = now + 2200 + Math.random() * 2800;
      } else {
        m.state = 'patrol';
        m.stateUntil = now + 2400 + Math.random() * 2400;
        const a = Math.random() * Math.PI * 2;
        const r = 55 + Math.random() * 120;
        m.patrolTargetX = m.homeX + Math.cos(a) * r;
        m.patrolTargetY = m.homeY + Math.sin(a) * r;
      }
    }
    if (m.state === 'patrol') {
      const d = Math.hypot(m.patrolTargetX - m.x, m.patrolTargetY - m.y);
      if (d > 10) {
        const a = Math.atan2(m.patrolTargetY - m.y, m.patrolTargetX - m.x);
        this._moveMonster(m, Math.cos(a) * m.speed * 0.45 * dtSec, Math.sin(a) * m.speed * 0.45 * dtSec);
      } else {
        m.state = 'idle';
        m.stateUntil = now + 1800;
      }
    }
  }

  _stepCompanionPetAI(pet, dtSec, now) {
    const owner = this.world.players.get(pet.ownerPlayerId);
    if (!owner || !owner.alive) {
      pet.state = 'idle';
      return;
    }

    // Snap pet to owner after Fast Travel!
    const distOwner = Math.hypot(owner.x - pet.x, owner.y - pet.y);
    if (distOwner > 28 * TILE_SIZE) {
      pet.x = owner.x + 36;
      pet.y = owner.y + 36;
      return;
    }

    // Gentle out-of-combat pet regeneration
    if (pet.hp < pet.maxHp && now - pet.lastAttackAt > 4000) {
      pet.hp = Math.min(pet.maxHp, pet.hp + 4 * dtSec);
    }

    // Attack nearest hostile monster within 240px of owner or pet!
    let target = null;
    let bestD = 240;
    for (const enemy of this.monsters.values()) {
      if (enemy.hp <= 0 || enemy.uid === pet.uid) continue;
      if (enemy.disposition === 'passive' || enemy.disposition === 'tamed') continue;
      if (enemy.disposition === 'neutral' && (!enemy.provokedUntil || now > enemy.provokedUntil)) continue;
      const dToOwner = Math.hypot(enemy.x - owner.x, enemy.y - owner.y);
      const dToPet = Math.hypot(enemy.x - pet.x, enemy.y - pet.y);
      const d = Math.min(dToOwner, dToPet);
      if (d < bestD) { bestD = d; target = enemy; }
    }

    if (target) {
      const distT = Math.hypot(target.x - pet.x, target.y - pet.y);
      if (distT <= pet.attackRange + 8) {
        pet.state = 'attack';
        if (now - pet.lastAttackAt >= pet.attackCooldownMs) {
          pet.lastAttackAt = now;
          this.damageMonster(target, pet.damage, owner, now, 'player');
        }
      } else {
        pet.state = 'chase';
        const a = Math.atan2(target.y - pet.y, target.x - pet.x);
        this._moveMonster(pet, Math.cos(a) * pet.speed * dtSec, Math.sin(a) * pet.speed * dtSec, true);
      }
      return;
    }

    // Follow owner smoothly (match Mount speed if owner is riding!)
    if (distOwner > 68) {
      pet.state = 'chase';
      const followSpeed = owner.mounted ? 310 : Math.max(pet.speed, 175);
      const a = Math.atan2(owner.y - pet.y, owner.x - pet.x);
      this._moveMonster(pet, Math.cos(a) * followSpeed * dtSec, Math.sin(a) * followSpeed * dtSec, true);
    } else {
      pet.state = 'idle';
    }
  }

  _stepMonsterAI(m, dtSec, now, isNight, diffMult) {
    const def = MONSTERS[m.type];
    const isNeutralUnprovoked = m.disposition === 'neutral' && (!m.provokedUntil || now > m.provokedUntil);
    const effectiveAggro = isNeutralUnprovoked ? 0 : m.isWaveRaider ? 950 : isNight ? m.aggroRange * 1.45 : m.aggroRange;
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

    // Find nearest player building / tower (especially attractive to Night Wave raiders!)
    let nearestBuilding = null;
    let nearestBuildingDist = Infinity;
    if (m.isWaveRaider || isNight) {
      for (const b of this.world.buildingSystem.buildings.values()) {
        if (b.hp <= 0 || b.type === 'floor' || b.type === 'roof') continue;
        const d = Math.hypot(b.x - m.x, b.y - m.y);
        if (d < nearestBuildingDist) {
          nearestBuildingDist = d;
          nearestBuilding = b;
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

    if (nearestBuilding && (nearestBuildingDist < targetDist * 0.85 || (!targetRef && nearestBuildingDist <= 780))) {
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
            this.world.buildingSystem.damageBuilding(targetRef, dmg);
          }
        }
      } else {
        m.state = 'chase';
        const angle = Math.atan2(targetY - m.y, targetX - m.x);
        const prevX = m.x;
        const prevY = m.y;
        // Never allow monsters to phase through solid walls/towers even when targeting a building behind them!
        this._moveMonster(m, Math.cos(angle) * moveSpeed * dtSec, Math.sin(angle) * moveSpeed * dtSec, false);
        this._applySeparation(m, dtSec);
        // If physically blocked by a wall/tower right ahead, attack that blocking structure!
        if (Math.hypot(m.x - prevX, m.y - prevY) < 0.2) {
          let blocker = nearestBuilding;
          let blockerD = nearestBuildingDist;
          if (!blocker) {
            for (const b of this.world.buildingSystem.buildings.values()) {
              if (b.hp <= 0 || b.type === 'floor' || b.type === 'roof') continue;
              const d = Math.hypot(b.x - m.x, b.y - m.y);
              if (d < blockerD) { blockerD = d; blocker = b; }
            }
          }
          if (blocker && blockerD <= m.attackRange + 28 && now - m.lastAttackAt >= m.attackCooldownMs) {
            m.lastAttackAt = now;
            m.state = 'attack';
            this.world.buildingSystem.damageBuilding(blocker, Math.round(m.damage * diffMult));
          }
        }
      }
      return;
    }

    // O(1) Flow Field Guidance for Long-Distance Wave Raiders marching toward the 64x64 Central Base!
    if (m.isWaveRaider && this.world.flowField) {
      const centerPx = WORLD_PIXEL_SIZE / 2;
      const distBase = Math.hypot(centerPx - m.x, centerPx - m.y);
      if (distBase > TILE_SIZE * 4) {
        m.state = 'chase';
        const dir = this.world.flowField.getDirection(m.x, m.y);
        const movedBeforeX = m.x;
        const movedBeforeY = m.y;
        this._moveMonster(m, dir.dx * moveSpeed * dtSec, dir.dy * moveSpeed * dtSec, false);
        // If blocked by a player wall/tower directly ahead, immediately aggro & attack it!
        if (Math.hypot(m.x - movedBeforeX, m.y - movedBeforeY) < 0.25 && nearestBuilding && nearestBuildingDist < 120) {
          if (now - m.lastAttackAt >= m.attackCooldownMs) {
            m.lastAttackAt = now;
            m.state = 'attack';
            this.world.buildingSystem.damageBuilding(nearestBuilding, Math.round(m.damage * diffMult));
          }
        }
        return;
      }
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

  _applySeparation(m, dtSec) {
    if (m.isBoss) return;
    let pushX = 0;
    let pushY = 0;
    const minDist = 28;
    for (const other of this.monsters.values()) {
      if (other.uid === m.uid || other.hp <= 0 || other.sleeping) continue;
      const dx = m.x - other.x;
      const dy = m.y - other.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 0.01 && d2 < minDist * minDist) {
        const d = Math.sqrt(d2);
        const f = (minDist - d) / minDist;
        pushX += (dx / d) * f;
        pushY += (dy / d) * f;
      }
    }
    if (pushX !== 0 || pushY !== 0) {
      const mag = Math.hypot(pushX, pushY);
      const step = Math.min(52 * dtSec, mag * 46 * dtSec);
      this._moveMonster(m, (pushX / mag) * step, (pushY / mag) * step, false);
    }
  }

  _moveMonster(m, dx, dy, ignoreBuilding = false) {
    const canOccupy = (x, y) =>
      !this._isTileBlocked(x, y) && (ignoreBuilding || !this.world.buildingSystem.isBlockedForEntity(x, y, false));

    const nx = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, m.x + dx));
    const ny = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, m.y + dy));

    let moved = false;
    if (canOccupy(nx, m.y)) {
      m.x = nx;
      moved = true;
    }
    if (canOccupy(m.x, ny)) {
      m.y = ny;
      moved = true;
    }

    // Smooth wall-slide steering if head-on blocked by a corner or shoreline
    if (!moved && (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01)) {
      const slide = Math.hypot(dx, dy) * 0.72;
      const ang = Math.atan2(dy, dx);
      for (const offset of [Math.PI / 2, -Math.PI / 2]) {
        const sx = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, m.x + Math.cos(ang + offset) * slide));
        const sy = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, m.y + Math.sin(ang + offset) * slide));
        if (canOccupy(sx, sy)) {
          m.x = sx;
          m.y = sy;
          break;
        }
      }
    }
  }

  _isTileBlocked(px, py) {
    const tx = Math.floor(px / TILE_SIZE);
    const ty = Math.floor(py / TILE_SIZE);
    return SOLID_TILES.has(this.world.generator.getTileAt(tx, ty));
  }

  damageMonster(monster, damage, attackerPlayer, now, source = 'player') {
    if (!monster || monster.hp <= 0) return false;
    monster.hp = Math.max(0, monster.hp - damage);
    monster.hurtUntil = now + 140;
    if (monster.disposition === 'neutral' || monster.disposition === 'passive') {
      monster.provokedUntil = now + 22000;
    }

    this.world.emitRoomEvent('vfx:hit', {
      x: monster.x,
      y: monster.y,
      amount: Math.round(damage),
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
      this.bossRespawnTimers.set(monster.type, now + 300000); // Auto-respawn in 5 minutes!
      this.world.emitRoomEvent('world:announcement', {
        text: `VICTORY! ${monster.name} has been defeated! Rare loot dropped (respawns in 5m).`,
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

      // Automatic pickup when an alive player walks over loot (handles partial stack fit without destroying remainder!)
      for (const p of this.world.players.values()) {
        if (!p.alive) continue;
        if (Math.hypot(p.x - drop.x, p.y - drop.y) <= 46) {
          const added = this.world.inventorySystem.addItem(p, drop.itemId, drop.quantity);
          if (added > 0) {
            drop.quantity -= added;
            if (drop.quantity <= 0) {
              this.lootDrops.delete(uid);
            }
            this.world.emitRoomEvent('loot:collected', {
              uid,
              playerId: p.id,
              itemId: drop.itemId,
              quantity: added
            });
            this.world.emitPlayerInventory(p);
            this.world.savePlayerAsync(p);
            if (drop.quantity <= 0) break;
          }
        }
      }
    }
  }

  _maintainBiomePopulation(isNight) {
    const cap = isNight ? this.maxRegularMonsters + 12 : this.maxRegularMonsters + 18;
    if (this._countRegularMonsters() >= cap) {
      // Gently recycle far-away (>75m) sleeping ambient creatures so new zones populate naturally!
      const players = Array.from(this.world.players.values());
      for (const [uid, m] of this.monsters.entries()) {
        if (m.isBoss || m.isWaveRaider || m.disposition === 'tamed') continue;
        if (players.every((p) => Math.hypot(p.x - m.x, p.y - m.y) > 78 * TILE_SIZE)) {
          this.monsters.delete(uid);
          break;
        }
      }
      if (this._countRegularMonsters() >= cap) return;
    }

    const players = Array.from(this.world.players.values()).filter((p) => p.alive);
    if (players.length === 0) return;

    const anchor = players[Math.floor(Math.random() * players.length)];
    const angle = Math.random() * Math.PI * 2;
    const dist = 360 + Math.random() * 540;
    const sx = anchor.x + Math.cos(angle) * dist;
    const sy = anchor.y + Math.sin(angle) * dist;

    if (this._isTileBlocked(sx, sy)) return;

    const biome = this.world.generator.getBiomeAtPixel(sx, sy);
    const center = WORLD_PIXEL_SIZE / 2;
    const insideBase = Math.hypot(sx - center, sy - center) < 34 * TILE_SIZE;

    // Daytime -> ~68% Passive/Neutral/Tameable Wildlife (100% safe wildlife inside/near base!); Night -> ~85% Aggressive Monsters!
    const spawnWildlife = insideBase ? !isNight : (isNight ? Math.random() < 0.15 : Math.random() < 0.68);
    if (insideBase && isNight) return;

    const pool = spawnWildlife
      ? (DAY_WILDLIFE_POOLS[biome] || DAY_WILDLIFE_POOLS.green_forest)
      : (BIOME_MONSTER_POOLS[biome] || BIOME_MONSTER_POOLS.green_forest);
    const monsterType = pool[Math.floor(Math.random() * pool.length)];
    this.spawnMonster(monsterType, sx, sy);
  }

  /**
   * Launches a coordinated Long-Distance Wave Portal Assault (268 tiles away!)
   * Scaling from 1 Portal (Day 1) up to all 4 Cardinal Portals (Day 4+: 140–220 raiders total!).
   */
  triggerWaveAssault({ dayNumber = null, portalCount = null, reinforce = false } = {}) {
    const portals = this.world.generator.wavePortals || [];
    if (portals.length === 0) return { ok: false, error: 'No wave portals defined.' };

    const day = dayNumber || this.world.survivalSystem.dayNumber || 1;
    this.activeWaveNumber += 1;

    const lanesCount = portalCount
      ? Math.max(1, Math.min(portals.length, portalCount))
      : reinforce
        ? Math.min(portals.length, 1 + Math.floor(day / 2))
        : Math.min(portals.length, Math.max(1, day));

    // Rotate starting portal deterministically per wave so all 4 cardinal directions see action
    const selected = [];
    const startIdx = (this.activeWaveNumber - 1) % portals.length;
    for (let i = 0; i < lanesCount; i++) {
      selected.push(portals[(startIdx + i) % portals.length]);
    }

    const perPortalCount = Math.min(60, 24 + day * 8);
    let totalIncoming = 0;
    const laneNames = [];

    for (const p of selected) {
      const startX = p.tileX * TILE_SIZE + TILE_SIZE / 2;
      const startY = p.tileY * TILE_SIZE + TILE_SIZE / 2;
      const wps = (p.waypoints || []).map(([tx, ty]) => ({
        x: tx * TILE_SIZE + TILE_SIZE / 2,
        y: ty * TILE_SIZE + TILE_SIZE / 2
      }));
      const count = reinforce ? Math.ceil(perPortalCount * 0.6) : perPortalCount;
      totalIncoming += count;
      laneNames.push(`${p.lane} (${p.name.replace('Portal Wave ', '')})`);

      this.waveHordes.push({
        id: `horde_${crypto.randomBytes(4).toString('hex')}`,
        waveNumber: this.activeWaveNumber,
        portalId: p.id,
        lane: p.lane,
        biome: p.biome,
        name: p.name,
        x: startX,
        y: startY,
        waypoints: wps,
        wpIndex: 1,
        speedPx: 145 + Math.min(45, day * 6),
        remaining: count,
        maxCount: count,
        state: 'marching', // 'marching' (Tier-1 Macro) -> 'breaching' (Tier-2 Micro 3D!)
        lastSpawnAt: 0
      });
    }

    const etaSec = Math.round((195 * TILE_SIZE) / (145 + Math.min(45, day * 6)));
    this.world.emitRoomEvent('world:announcement', {
      text: `⚠ WAVE #${this.activeWaveNumber}: ${totalIncoming} musuh keluar dari Portal ${laneNames.join(' + ')} (195m)! ETA ~${etaSec} dtk — Cek Peta [M]!`,
      type: 'danger'
    });

    return { ok: true, waveNumber: this.activeWaveNumber, totalIncoming, lanes: laneNames, etaSec };
  }

  /**
   * 2-Tier Horde Simulation:
   * - Tier 1 (Macro March): Advances hordes seamlessly across 268+ tiles at ~0 CPU cost while visible on Radar & [M].
   * - Tier 2 (Micro 3D Breach): Once within 72 tiles of Base Core or 65 tiles of any player, streams real 3D raiders
   *   guided by O(1) FlowField vectors while capping concurrent 3D entities for silky 60 FPS!
   */
  _updateWaveHordes(dtSec, now) {
    if (this.waveHordes.length === 0) return;

    const centerPx = WORLD_PIXEL_SIZE / 2;
    const breachBasePx = 74 * TILE_SIZE;
    const breachPlayerPx = 64 * TILE_SIZE;

    let activeRaiders = 0;
    for (const m of this.monsters.values()) {
      if (m.isWaveRaider && m.hp > 0) activeRaiders++;
    }

    for (let i = this.waveHordes.length - 1; i >= 0; i--) {
      const h = this.waveHordes[i];
      if (h.remaining <= 0) {
        this.waveHordes.splice(i, 1);
        continue;
      }

      // Advance along cardinal lane waypoints toward the 64x64 Central Base Gate (halt macro advance once breaching outer perimeter!)
      const targetWp = h.waypoints[h.wpIndex] || { x: centerPx, y: centerPx };
      const dx = targetWp.x - h.x;
      const dy = targetWp.y - h.y;
      const distWp = Math.hypot(dx, dy);

      if (h.state !== 'breaching') {
        if (distWp > 18) {
          const step = Math.min(distWp, h.speedPx * dtSec);
          h.x += (dx / distWp) * step;
          h.y += (dy / distWp) * step;
        } else if (h.wpIndex < h.waypoints.length - 1) {
          h.wpIndex += 1;
        }
      }

      // Check Tier-2 activation distance (near Central Base Chokepoints OR near any explorer!)
      let nearContact = Math.hypot(centerPx - h.x, centerPx - h.y) <= breachBasePx;
      if (!nearContact) {
        for (const p of this.world.players.values()) {
          if (p.alive && Math.hypot(p.x - h.x, p.y - h.y) <= breachPlayerPx) {
            nearContact = true;
            break;
          }
        }
      }

      if (nearContact) {
        if (h.state !== 'breaching') {
          h.state = 'breaching';
          this.world.emitRoomEvent('world:announcement', {
            text: `🔥 HORDE JALUR ${h.lane} (${h.remaining} musuh) MENEMBUS GARIS PERTAHANAN!`,
            type: 'danger'
          });
        }

        // Stream live 3D raiders steadily without exceeding active 3D entity budget
        if (now - h.lastSpawnAt >= 750 && activeRaiders < this.maxActiveWaveMonsters) {
          h.lastSpawnAt = now;
          const batch = Math.min(3, h.remaining, this.maxActiveWaveMonsters - activeRaiders);
          const pool = BIOME_MONSTER_POOLS[h.biome] || BIOME_MONSTER_POOLS.green_forest;
          for (let k = 0; k < batch; k++) {
            const angle = Math.random() * Math.PI * 2;
            const spread = 24 + Math.random() * 72;
            const sx = h.x + Math.cos(angle) * spread;
            const sy = h.y + Math.sin(angle) * spread;
            const spawnX = this._isTileBlocked(sx, sy) ? h.x : sx;
            const spawnY = this._isTileBlocked(sx, sy) ? h.y : sy;
            const type = pool[Math.floor(Math.random() * pool.length)];
            this.spawnMonster(type, spawnX, spawnY, { isWaveRaider: true });
            h.remaining -= 1;
            activeRaiders += 1;
          }
        }
      }
    }
  }

  serializeHordes() {
    const centerPx = WORLD_PIXEL_SIZE / 2;
    return this.waveHordes.map((h) => {
      const distPx = Math.hypot(centerPx - h.x, centerPx - h.y);
      return {
        id: h.id,
        waveNumber: h.waveNumber,
        portalId: h.portalId,
        lane: h.lane,
        biome: h.biome,
        name: h.name,
        x: Math.round(h.x),
        y: Math.round(h.y),
        remaining: h.remaining,
        maxCount: h.maxCount,
        state: h.state,
        etaSec: Math.max(0, Math.round(distPx / Math.max(60, h.speedPx)))
      };
    });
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
    const now = Date.now();
    const players = Array.from(this.world.players.values());
    for (const m of this.monsters.values()) {
      // Only stream creatures within 70m of any online player (+ always stream Bosses, Pets, & Wave Raiders!)
      if (!m.isBoss && !m.isWaveRaider && m.disposition !== 'tamed' && players.length > 0) {
        let visible = false;
        for (const p of players) {
          if (Math.hypot(p.x - m.x, p.y - m.y) <= SNAPSHOT_RADIUS_PX) { visible = true; break; }
        }
        if (!visible) continue;
      }
      out.push({
        uid: m.uid,
        type: m.type,
        name: m.name,
        isBoss: m.isBoss,
        disposition: m.disposition || 'hostile',
        tameLabel: m.tameable?.label || null,
        ownerPlayerId: m.ownerPlayerId || null,
        x: Math.round(m.x),
        y: Math.round(m.y),
        hp: Math.round(m.hp),
        maxHp: m.maxHp,
        state: m.state,
        slowed: m.slowUntil > now,
        burning: m.burnUntil > now
      });
    }
    return out;
  }

  /**
   * Spawns a collectible world loot drop on the ground (used by Inventory Drop & events)
   * and broadcasts `loot:spawned` so all nearby 3D/2D clients render it immediately.
   */
  spawnLootDrop(x, y, itemId, quantity = 1) {
    const qty = Math.max(1, Math.floor(Number(quantity) || 1));
    const clampedX = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, Number(x) || WORLD_PIXEL_SIZE / 2));
    const clampedY = Math.max(TILE_SIZE * 2, Math.min(WORLD_PIXEL_SIZE - TILE_SIZE * 2, Number(y) || WORLD_PIXEL_SIZE / 2));
    const drop = {
      uid: `loot_${crypto.randomBytes(5).toString('hex')}`,
      x: Math.round(clampedX),
      y: Math.round(clampedY),
      itemId: String(itemId),
      quantity: qty,
      createdAt: Date.now()
    };
    this.lootDrops.set(drop.uid, drop);
    this.world.emitRoomEvent('loot:spawned', drop);
    return drop;
  }

  serializeLoot() {
    return Array.from(this.lootDrops.values());
  }
}

module.exports = MonsterSystem;
