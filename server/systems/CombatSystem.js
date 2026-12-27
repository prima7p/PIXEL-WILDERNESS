const ITEMS = require('../config/items');
const { PLAYER_DEFAULTS, CHARACTER_CLASSES, WORLD_PIXEL_SIZE } = require('../config/gameConfig');

/**
 * Server-authoritative Player Combat, Damage Validation, Knockback,
 * XP/Level-Up, and Death/Respawn System.
 */
class CombatSystem {
  constructor(worldManager) {
    this.world = worldManager;
  }

  playerAttack(player, { targetX, targetY, monsterUid }, now) {
    if (!player.alive) return { ok: false, error: 'Cannot attack while defeated.' };

    const weapon = player.equipment?.weapon ? ITEMS[player.equipment.weapon] : null;
    const cooldown = weapon?.attackSpeedMs || PLAYER_DEFAULTS.ATTACK_COOLDOWN_MS;
    if (player.lastAttackAt && now - player.lastAttackAt < cooldown - 35) {
      return { ok: false, error: 'Attack cooldown' };
    }

    player.lastAttackAt = now;
    player.actionAnim = 'attack';
    player.actionAnimUntil = now + 320;

    const cls = CHARACTER_CLASSES[player.characterClass] || CHARACTER_CLASSES.ranger;
    const isRanged = Boolean(weapon?.ranged);
    const range = weapon?.range || PLAYER_DEFAULTS.MELEE_RANGE;

    let baseDamage = (weapon?.damage || PLAYER_DEFAULTS.BASE_ATTACK_DAMAGE) + (cls.attackBonus || 0) + (player.level - 1) * 2;
    if (isRanged && player.characterClass === 'ranger') {
      baseDamage = Math.round(baseDamage * 1.15);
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
      if (direct.disposition !== 'tamed' && dist <= range + 28) {
        hitMonsters.push(direct);
      }
    }

    if (hitMonsters.length === 0) {
      for (const m of this.world.monsterSystem.monsters.values()) {
        if (m.hp <= 0 || m.disposition === 'tamed') continue;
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
    for (const m of hitMonsters) {
      const crit = Math.random() < 0.14;
      const dmg = crit ? Math.round(baseDamage * 1.45) : baseDamage;
      totalDealt += dmg;

      // Apply light knockback (reduced for bosses)
      const kb = m.isBoss ? 5 : 18;
      const kAngle = Math.atan2(m.y - player.y, m.x - player.x);
      this.world.monsterSystem._moveMonster(m, Math.cos(kAngle) * kb, Math.sin(kAngle) * kb);

      this.world.monsterSystem.damageMonster(m, dmg, player, now, crit ? 'crit' : 'player');
    }

    return { ok: true, hits: hitMonsters.length, totalDealt };
  }

  damagePlayer(player, rawDamage, attackerMonster, now) {
    if (!player.alive) return;
    const defense = player.defense || 0;
    const mitigated = Math.max(2, Math.round(rawDamage - defense * 0.6));
    player.hp = Math.max(0, player.hp - mitigated);
    player.actionAnim = 'hurt';
    player.actionAnimUntil = now + 260;

    this.world.emitRoomEvent('vfx:hit', {
      x: player.x,
      y: player.y,
      amount: mitigated,
      kind: 'player_hurt'
    });

    if (player.hp <= 0) {
      this._handlePlayerDeath(player, attackerMonster?.name || 'Wilderness', now);
    }
  }

  applyEnvironmentDamage(player, amount, kind, now, showNumber = false) {
    if (!player.alive || amount <= 0) return;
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
    // Respawn near player's own Campfire if one exists, otherwise safe Green Forest plaza
    let rx = WORLD_PIXEL_SIZE / 2;
    let ry = WORLD_PIXEL_SIZE / 2;
    for (const b of this.world.buildingSystem.buildings.values()) {
      if (b.type === 'campfire' && b.ownerPlayerId === player.id) {
        rx = b.x;
        ry = b.y + 40;
        break;
      }
    }

    player.alive = true;
    player.mounted = false;
    player.respawnAt = 0;
    player.x = rx;
    player.y = ry;
    player.hp = player.maxHp;
    player.stamina = player.maxStamina;
    player.hunger = Math.max(60, player.hunger);
    player.thirst = Math.max(60, player.thirst);
    player.temperature = 21;
    player.actionAnim = 'idle';
    player.currentBiome = this.world.generator.getBiomeAtPixel(rx, ry);
    this.world._streamNearbyChunksForPlayer(player);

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
    const gained = Math.round(baseAmount * (cls.xpMult || 1.0));
    player.xp += gained;

    let leveledUp = false;
    while (player.xp >= this.xpNeededForLevel(player.level)) {
      player.xp -= this.xpNeededForLevel(player.level);
      player.level += 1;
      leveledUp = true;
    }

    if (leveledUp) {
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
      this.world.savePlayerAsync(player);
    }
  }
}

module.exports = CombatSystem;
