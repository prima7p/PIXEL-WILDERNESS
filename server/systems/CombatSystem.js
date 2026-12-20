const ITEMS = require('../config/items');
const { PERKS, CLASS_SKILLS } = require('../config/perks');
const { PLAYER_DEFAULTS, CHARACTER_CLASSES, WORLD_PIXEL_SIZE } = require('../config/gameConfig');

/**
 * Server-authoritative Player Combat, Active Class Skills, Roguelite Level-Up Perks,
 * Damage Validation, Knockback, XP/Level-Up, and Death/Respawn System.
 */
class CombatSystem {
  constructor(worldManager) {
    this.world = worldManager;
  }

  getPerkRank(player, perkId) {
    return Number(player?.stats?.perks?.[perkId]) || 0;
  }

  playerAttack(player, { targetX, targetY, monsterUid }, now) {
    if (!player.alive) return { ok: false, error: 'Cannot attack while defeated.' };

    const cls = CHARACTER_CLASSES[player.characterClass] || CHARACTER_CLASSES.ranger;
    const weapon = player.equipment?.weapon ? ITEMS[player.equipment.weapon] : null;
    const rapidRank = this.getPerkRank(player, 'rapid_strike');
    const baseCd = (weapon?.attackSpeedMs || PLAYER_DEFAULTS.ATTACK_COOLDOWN_MS) * (cls.attackSpeedMult || 1.0);
    const cooldown = Math.max(140, Math.round(baseCd * Math.pow(0.85, rapidRank)));
    if (player.lastAttackAt && now - player.lastAttackAt < cooldown - 35) {
      return { ok: false, error: 'Attack cooldown' };
    }

    player.lastAttackAt = now;
    player.actionAnim = 'attack';
    player.actionAnimUntil = now + 320;

    const isRanged = Boolean(weapon?.ranged);
    const range = weapon?.range || PLAYER_DEFAULTS.MELEE_RANGE;
    const keenRank = this.getPerkRank(player, 'keen_blade');

    let baseDamage = (weapon?.damage || PLAYER_DEFAULTS.BASE_ATTACK_DAMAGE) + (cls.attackBonus || 0) + (player.level - 1) * 2;
    if (isRanged && player.characterClass === 'ranger') {
      baseDamage = Math.round(baseDamage * 1.15);
    }
    if (keenRank > 0) {
      baseDamage = Math.round(baseDamage * (1 + keenRank * 0.18));
    }

    const aimX = Number.isFinite(targetX) ? targetX : player.x + 32;
    const aimY = Number.isFinite(targetY) ? targetY : player.y;
    const aimAngle = Math.atan2(aimY - player.y, aimX - player.x);

    // Emit player swing / bow shot VFX
    this.world.emitRoomEvent('player:attacked', {
      playerId: player.id,
      x: player.x,
      y: player.y,
      angle: aimAngle,
      ranged: isRanged,
      toX: isRanged ? player.x + Math.cos(aimAngle) * Math.min(range, Math.hypot(aimX - player.x, aimY - player.y)) : aimX,
      toY: isRanged ? player.y + Math.sin(aimAngle) * Math.min(range, Math.hypot(aimX - player.x, aimY - player.y)) : aimY
    });

    // Resolve target monster(s) authoritatively on the server
    const hitMonsters = [];
    if (monsterUid && this.world.monsterSystem.monsters.has(monsterUid)) {
      const direct = this.world.monsterSystem.monsters.get(monsterUid);
      const dist = Math.hypot(direct.x - player.x, direct.y - player.y);
      if (dist <= range + 28) {
        hitMonsters.push(direct);
      }
    }

    if (hitMonsters.length === 0) {
      for (const m of this.world.monsterSystem.monsters.values()) {
        if (m.hp <= 0) continue;
        const dist = Math.hypot(m.x - player.x, m.y - player.y);
        if (dist > range + 20) continue;

        const mAngle = Math.atan2(m.y - player.y, m.x - player.x);
        const angleDiff = Math.abs(Math.atan2(Math.sin(mAngle - aimAngle), Math.cos(mAngle - aimAngle)));
        if (isRanged ? angleDiff < 0.45 : angleDiff < 1.15) {
          hitMonsters.push(m);
          if (isRanged) break; // Arrow hits first monster along line
        }
      }
    }

    let totalDealt = 0;
    const critChance = 0.14 + (cls.critBonus || 0);
    for (const m of hitMonsters) {
      const crit = Math.random() < critChance;
      const dmg = crit ? Math.round(baseDamage * 1.45) : baseDamage;
      totalDealt += dmg;

      // Apply light knockback (reduced for bosses)
      const kb = m.isBoss ? 5 : 18;
      const kAngle = Math.atan2(m.y - player.y, m.x - player.x);
      this.world.monsterSystem._moveMonster(m, Math.cos(kAngle) * kb, Math.sin(kAngle) * kb);

      this.world.monsterSystem.damageMonster(m, dmg, player, now, crit ? 'crit' : 'player');
    }

    // Blood Leech vampiric perk healing
    const vampRank = this.getPerkRank(player, 'vampiric_edge');
    if (vampRank > 0 && totalDealt > 0 && player.hp < player.maxHp) {
      const healAmt = Math.max(1, Math.round(totalDealt * 0.12 * vampRank));
      player.hp = Math.min(player.maxHp, player.hp + healAmt);
      this.world.emitRoomEvent('vfx:heal', { x: player.x, y: player.y, amount: healAmt });
    }

    return { ok: true, hits: hitMonsters.length, totalDealt };
  }

  /**
   * Active Class Skills (Space / F): distinct signature move for Ranger, Knight, Arcanist, Engineer.
   */
  useClassSkill(player, { targetX, targetY } = {}, now = Date.now()) {
    if (!player.alive) return { ok: false, error: 'Cannot use skill while defeated.' };
    const skillDef = CLASS_SKILLS[player.characterClass] || CLASS_SKILLS.ranger;
    if (!player.gm?.noCooldown && player.skillCooldownUntil && now < player.skillCooldownUntil) {
      const waitSec = ((player.skillCooldownUntil - now) / 1000).toFixed(1);
      return { ok: false, error: `${skillDef.name} ready in ${waitSec}s` };
    }

    const cdPerk = this.getPerkRank(player, 'arcane_battery');
    const finalCooldown = player.gm?.noCooldown
      ? 0
      : Math.max(3000, Math.round(skillDef.cooldownMs * Math.pow(0.85, cdPerk)));
    player.skillCooldownUntil = now + finalCooldown;
    player.actionAnim = 'attack';
    player.actionAnimUntil = now + 380;

    const weapon = player.equipment?.weapon ? ITEMS[player.equipment.weapon] : null;
    const cls = CHARACTER_CLASSES[player.characterClass] || CHARACTER_CLASSES.ranger;
    const keenRank = this.getPerkRank(player, 'keen_blade');
    const baseDmg = Math.round(
      ((weapon?.damage || PLAYER_DEFAULTS.BASE_ATTACK_DAMAGE) + (cls.attackBonus || 0) + (player.level - 1) * 2) *
      (1 + keenRank * 0.18)
    );

    const aimX = Number.isFinite(targetX) ? targetX : player.x + 64;
    const aimY = Number.isFinite(targetY) ? targetY : player.y;
    const aimAngle = Math.atan2(aimY - player.y, aimX - player.x);

    // 1. RANGER — Arrow Volley (5 piercing arrows fan + slow)
    if (player.characterClass === 'ranger') {
      const offsets = [-0.32, -0.16, 0, 0.16, 0.32];
      const range = 320;
      const arrows = [];
      let hits = 0;

      for (const off of offsets) {
        const ang = aimAngle + off;
        const endX = player.x + Math.cos(ang) * range;
        const endY = player.y + Math.sin(ang) * range;
        arrows.push({ toX: Math.round(endX), toY: Math.round(endY) });

        for (const m of Array.from(this.world.monsterSystem.monsters.values())) {
          if (m.hp <= 0) continue;
          const dist = Math.hypot(m.x - player.x, m.y - player.y);
          if (dist > range + 20) continue;
          const mAng = Math.atan2(m.y - player.y, m.x - player.x);
          const diff = Math.abs(Math.atan2(Math.sin(mAng - ang), Math.cos(mAng - ang)));
          if (diff < 0.14) {
            m.slowFactor = Math.max(m.slowFactor || 0, 0.35);
            m.slowUntil = Math.max(m.slowUntil || 0, now + 2500);
            this.world.monsterSystem.damageMonster(m, Math.round(baseDmg * 1.25), player, now, 'crit');
            hits++;
          }
        }
      }

      this.world.emitRoomEvent('vfx:skill', {
        kind: 'ranger_volley',
        playerId: player.id,
        x: player.x,
        y: player.y,
        arrows
      });
      return { ok: true, skill: skillDef.id, hits, cooldownMs: finalCooldown, message: `${skillDef.name}!` };
    }

    // 2. KNIGHT — Aegis Slam (135px AoE knockback + slow + heal + 4s damage-halving shield)
    if (player.characterClass === 'knight') {
      const radius = 140;
      let hits = 0;
      for (const m of Array.from(this.world.monsterSystem.monsters.values())) {
        if (m.hp <= 0) continue;
        const dist = Math.hypot(m.x - player.x, m.y - player.y);
        if (dist <= radius) {
          const kbAng = Math.atan2(m.y - player.y, m.x - player.x);
          const kb = m.isBoss ? 14 : 46;
          this.world.monsterSystem._moveMonster(m, Math.cos(kbAng) * kb, Math.sin(kbAng) * kb);
          m.slowFactor = Math.max(m.slowFactor || 0, 0.5);
          m.slowUntil = Math.max(m.slowUntil || 0, now + 2600);
          this.world.monsterSystem.damageMonster(m, Math.round(baseDmg * 2.1), player, now, 'crit');
          hits++;
        }
      }
      player.shieldUntil = now + 4000;
      const healAmt = 25;
      player.hp = Math.min(player.maxHp, player.hp + healAmt);
      this.world.emitRoomEvent('vfx:heal', { x: player.x, y: player.y, amount: healAmt });
      this.world.emitRoomEvent('vfx:skill', {
        kind: 'knight_slam',
        playerId: player.id,
        x: player.x,
        y: player.y,
        radius
      });
      return { ok: true, skill: skillDef.id, hits, cooldownMs: finalCooldown, message: `${skillDef.name}! Shield active (4s)` };
    }

    // 3. ARCANIST — Arcane Blink Nova (safe blink + 150px AoE blast + burn)
    if (player.characterClass === 'mage') {
      const originX = player.x;
      const originY = player.y;
      const maxBlink = 130;
      let bx = player.x;
      let by = player.y;
      for (let step = 16; step <= maxBlink; step += 16) {
        const tx = Math.max(48, Math.min(WORLD_PIXEL_SIZE - 48, originX + Math.cos(aimAngle) * step));
        const ty = Math.max(48, Math.min(WORLD_PIXEL_SIZE - 48, originY + Math.sin(aimAngle) * step));
        if (this.world._isBlockedForPlayer(tx, ty)) break;
        bx = tx;
        by = ty;
      }
      player.x = bx;
      player.y = by;

      const radius = 150;
      let hits = 0;
      for (const m of Array.from(this.world.monsterSystem.monsters.values())) {
        if (m.hp <= 0) continue;
        if (Math.hypot(m.x - player.x, m.y - player.y) <= radius) {
          m.burnDps = Math.max(m.burnDps || 0, 10);
          m.burnUntil = Math.max(m.burnUntil || 0, now + 3200);
          this.world.monsterSystem.damageMonster(m, Math.round(baseDmg * 2.2), player, now, 'magic_tower');
          hits++;
        }
      }
      this.world.emitRoomEvent('vfx:skill', {
        kind: 'mage_nova',
        playerId: player.id,
        fromX: originX,
        fromY: originY,
        x: player.x,
        y: player.y,
        radius
      });
      return { ok: true, skill: skillDef.id, hits, cooldownMs: finalCooldown, message: `${skillDef.name}!` };
    }

    // 4. WARRIOR — Whirlwind Cleave (360° blazing spin + knockback + 15% lifesteal!)
    if (player.characterClass === 'warrior') {
      const radius = 128;
      let hits = 0;
      let totalDmg = 0;
      for (const m of Array.from(this.world.monsterSystem.monsters.values())) {
        if (m.hp <= 0) continue;
        if (Math.hypot(m.x - player.x, m.y - player.y) <= radius) {
          const kbAng = Math.atan2(m.y - player.y, m.x - player.x);
          const kb = m.isBoss ? 12 : 38;
          this.world.monsterSystem._moveMonster(m, Math.cos(kbAng) * kb, Math.sin(kbAng) * kb);
          const dmg = Math.round(baseDmg * 2.25);
          totalDmg += dmg;
          this.world.monsterSystem.damageMonster(m, dmg, player, now, 'crit');
          hits++;
        }
      }
      if (totalDmg > 0 && player.hp < player.maxHp) {
        const healAmt = Math.max(8, Math.round(totalDmg * 0.15));
        player.hp = Math.min(player.maxHp, player.hp + healAmt);
        this.world.emitRoomEvent('vfx:heal', { x: player.x, y: player.y, amount: healAmt });
      }
      this.world.emitRoomEvent('vfx:skill', {
        kind: 'warrior_cleave',
        playerId: player.id,
        x: player.x,
        y: player.y,
        radius
      });
      return { ok: true, skill: skillDef.id, hits, cooldownMs: finalCooldown, message: `${skillDef.name}!` };
    }

    // 5. ROGUE — Shadow Dash (150px swift dash slicing every foe in path with guaranteed Crit + Venom!)
    if (player.characterClass === 'rogue') {
      const originX = player.x;
      const originY = player.y;
      const maxDash = 152;
      let dx = originX;
      let dy = originY;
      const hitSet = new Set();
      let hits = 0;

      for (let step = 16; step <= maxDash; step += 16) {
        const tx = Math.max(48, Math.min(WORLD_PIXEL_SIZE - 48, originX + Math.cos(aimAngle) * step));
        const ty = Math.max(48, Math.min(WORLD_PIXEL_SIZE - 48, originY + Math.sin(aimAngle) * step));
        if (this.world._isBlockedForPlayer(tx, ty)) break;
        dx = tx;
        dy = ty;
        for (const m of Array.from(this.world.monsterSystem.monsters.values())) {
          if (m.hp <= 0 || hitSet.has(m.uid)) continue;
          if (Math.hypot(m.x - dx, m.y - dy) <= 56) {
            hitSet.add(m.uid);
            m.burnDps = Math.max(m.burnDps || 0, 9);
            m.burnUntil = Math.max(m.burnUntil || 0, now + 4000);
            this.world.monsterSystem.damageMonster(m, Math.round(baseDmg * 2.1), player, now, 'crit');
            hits++;
          }
        }
      }
      player.x = dx;
      player.y = dy;

      this.world.emitRoomEvent('vfx:skill', {
        kind: 'rogue_dash',
        playerId: player.id,
        fromX: originX,
        fromY: originY,
        x: player.x,
        y: player.y
      });
      return { ok: true, skill: skillDef.id, hits, cooldownMs: finalCooldown, message: `${skillDef.name}!` };
    }

    // 6. BLACKSMITH/ENGINEER — Turret Overdrive (Repairs nearby structures +35% HP & overclocks towers +60% speed for 7s)
    const radius = 250;
    let repaired = 0;
    let overclocked = 0;
    for (const b of this.world.buildingSystem.buildings.values()) {
      if (b.hp <= 0) continue;
      if (Math.hypot(b.x - player.x, b.y - player.y) > radius) continue;
      let changed = false;
      if (b.hp < b.maxHp) {
        const healAmt = Math.ceil(b.maxHp * 0.35);
        b.hp = Math.min(b.maxHp, b.hp + healAmt);
        repaired++;
        changed = true;
      }
      if (b.isTower) {
        b.overdriveUntil = Math.max(b.overdriveUntil || 0, now + 7000);
        overclocked++;
        changed = true;
      }
      if (changed) {
        this.world.repo.saveBuilding(this.world.worldId, b);
        this.world.emitRoomEvent('building:updated', this.world.buildingSystem.serialize(b));
      }
    }

    this.world.emitRoomEvent('vfx:skill', {
      kind: 'builder_overdrive',
      playerId: player.id,
      x: player.x,
      y: player.y,
      radius
    });
    return {
      ok: true,
      skill: skillDef.id,
      repaired,
      overclocked,
      cooldownMs: finalCooldown,
      message: `${skillDef.name}! Repaired ${repaired} & Overclocked ${overclocked} towers!`
    };
  }

  damagePlayer(player, rawDamage, attackerMonster, now) {
    if (!player.alive || player.gm?.godMode) return;
    const defense = player.defense || 0;
    let mitigated = Math.max(2, Math.round(rawDamage - defense * 0.6));
    if (player.shieldUntil && player.shieldUntil > now) {
      mitigated = Math.max(1, Math.round(mitigated * 0.5));
    }
    player.hp = Math.max(0, player.hp - mitigated);
    player.actionAnim = 'hurt';
    player.actionAnimUntil = now + 260;

    this.world.emitRoomEvent('vfx:hit', {
      x: player.x,
      y: player.y,
      amount: mitigated,
      kind: 'player_hurt'
    });

    // Bramble Thorns perk reflects melee damage back to attacker!
    const thornsRank = this.getPerkRank(player, 'thorns_aura');
    if (thornsRank > 0 && attackerMonster && attackerMonster.hp > 0) {
      const reflected = Math.max(3, Math.round(rawDamage * 0.25 * thornsRank));
      this.world.monsterSystem.damageMonster(attackerMonster, reflected, player, now, 'trap');
    }

    if (player.hp <= 0) {
      this._handlePlayerDeath(player, attackerMonster?.name || 'Wilderness', now);
    }
  }

  applyEnvironmentDamage(player, amount, kind, now, showNumber = false) {
    if (!player.alive || player.gm?.godMode || amount <= 0) return;
    player.hp = Math.max(0, player.hp - amount);
    if (showNumber) {
      this.world.emitRoomEvent('vfx:hit', {
        x: player.x,
        y: player.y,
        amount: Math.round(amount),
        kind
      });
    }
    if (player.hp <= 0) {
      this._handlePlayerDeath(player, kind, now);
    }
  }

  _handlePlayerDeath(player, cause, now) {
    player.alive = false;
    player.hp = 0;
    player.actionAnim = 'death';
    player.actionAnimUntil = now + PLAYER_DEFAULTS.RESPAWN_DELAY_MS;
    player.respawnAt = now + PLAYER_DEFAULTS.RESPAWN_DELAY_MS;
    player.poisonUntil = 0;

    this.world.emitRoomEvent('player:died', {
      playerId: player.id,
      name: player.name,
      cause,
      respawnMs: PLAYER_DEFAULTS.RESPAWN_DELAY_MS
    });
  }

  respawnPlayer(player) {
    // Respawn near Sanctuary Core first, else player's Campfire, else safe Green Forest plaza
    let rx = WORLD_PIXEL_SIZE / 2;
    let ry = WORLD_PIXEL_SIZE / 2;
    const core = this.world.buildingSystem.getBaseCore();
    if (core) {
      rx = core.x;
      ry = core.y + 44;
    } else {
      for (const b of this.world.buildingSystem.buildings.values()) {
        if (b.type === 'campfire' && b.ownerPlayerId === player.id) {
          rx = b.x;
          ry = b.y + 40;
          break;
        }
      }
    }

    player.alive = true;
    player.respawnAt = 0;
    player.x = rx;
    player.y = ry;
    player.hp = player.maxHp;
    player.stamina = player.maxStamina;
    player.hunger = Math.max(60, player.hunger);
    player.thirst = Math.max(60, player.thirst);
    player.temperature = 21;
    player.actionAnim = 'idle';

    this.world.emitRoomEvent('player:respawned', {
      playerId: player.id,
      x: player.x,
      y: player.y
    });
    this.world.savePlayerAsync(player);
  }

  xpNeededForLevel(level) {
    return Math.round(100 * Math.pow(1.28, level - 1));
  }

  awardXp(player, baseAmount) {
    if (!player || baseAmount <= 0) return;
    const cls = CHARACTER_CLASSES[player.characterClass] || CHARACTER_CLASSES.ranger;
    const serverXpMult = this.world.adminService?.modifiers?.xpMult || 1.0;
    const gained = Math.round(baseAmount * (cls.xpMult || 1.0) * serverXpMult);
    player.xp += gained;

    let levelsGained = 0;
    while (player.xp >= this.xpNeededForLevel(player.level)) {
      player.xp -= this.xpNeededForLevel(player.level);
      player.level += 1;
      levelsGained += 1;
    }

    if (levelsGained > 0) {
      this.world.inventorySystem.recalculatePlayerDerivedStats(player);
      player.hp = player.maxHp;
      player.stamina = player.maxStamina;
      this.world.emitRoomEvent('vfx:levelup', {
        playerId: player.id,
        name: player.name,
        level: player.level,
        x: player.x,
        y: player.y
      });

      // Queue Roguelite 3-Card Perk Selection for each level gained
      if (!Array.isArray(player.pendingPerkQueue)) player.pendingPerkQueue = [];
      for (let i = 0; i < levelsGained; i++) {
        const offer = this._rollPerkOffer(player);
        if (offer.length > 0) {
          player.pendingPerkQueue.push(offer);
        }
      }
      this.emitCurrentPerkOffer(player);
      this.world.savePlayerAsync(player);
    }
  }

  _rollPerkOffer(player) {
    const owned = player.stats?.perks || {};
    const eligible = Object.values(PERKS).filter((p) => (Number(owned[p.id]) || 0) < p.maxRank);
    // Shuffle copy
    for (let i = eligible.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [eligible[i], eligible[j]] = [eligible[j], eligible[i]];
    }
    return eligible.slice(0, 3).map((p) => ({
      id: p.id,
      name: p.name,
      tag: p.tag,
      color: p.color,
      description: p.description,
      nextRank: (Number(owned[p.id]) || 0) + 1,
      maxRank: p.maxRank
    }));
  }

  emitCurrentPerkOffer(player) {
    if (!Array.isArray(player.pendingPerkQueue) || player.pendingPerkQueue.length === 0) return;
    this.world.emitToPlayer(player, 'player:perk_offer', {
      choices: player.pendingPerkQueue[0],
      pendingCount: player.pendingPerkQueue.length
    });
  }

  choosePerk(player, perkId) {
    if (!Array.isArray(player.pendingPerkQueue) || player.pendingPerkQueue.length === 0) {
      return { ok: false, error: 'No pending level-up perk choice.' };
    }
    const currentOffer = player.pendingPerkQueue[0];
    const picked = currentOffer.find((c) => c.id === perkId);
    if (!picked) {
      return { ok: false, error: 'Invalid perk selection.' };
    }
    const def = PERKS[perkId];
    if (!def) return { ok: false, error: 'Unknown perk.' };

    if (!player.stats.perks || typeof player.stats.perks !== 'object') {
      player.stats.perks = {};
    }
    const nextRank = Math.min(def.maxRank, (Number(player.stats.perks[perkId]) || 0) + 1);
    player.stats.perks[perkId] = nextRank;
    player.pendingPerkQueue.shift();

    this.world.inventorySystem.recalculatePlayerDerivedStats(player);
    if (perkId === 'vital_heart') {
      player.hp = Math.min(player.maxHp, player.hp + 30);
      this.world.emitRoomEvent('vfx:heal', { x: player.x, y: player.y, amount: 30 });
    }

    const totalRanks = Object.values(player.stats.perks).reduce((a, b) => a + Number(b || 0), 0);
    if (totalRanks >= 3) {
      this.world.questSystem.unlockAchievement(player, 'skill_master');
    }

    this.world.savePlayerAsync(player);
    if (player.pendingPerkQueue.length > 0) {
      this.emitCurrentPerkOffer(player);
    }

    return {
      ok: true,
      perkId,
      rank: nextRank,
      pendingCount: player.pendingPerkQueue.length,
      message: `Unlocked ${def.name} (Rank ${nextRank}/${def.maxRank})!`
    };
  }
}

module.exports = CombatSystem;
