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
      weaponId: weapon?.id || null,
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
      const crit = Math.random() < (player.characterClass === 'samurai' ? 0.24 : 0.14);
      let dmg = crit ? Math.round(baseDamage * 1.45) : baseDamage;
      // Dragon Knight passive: +25% Boss Slayer bonus!
      if (m.isBoss && cls.bossDmgMult) {
        dmg = Math.round(dmg * cls.bossDmgMult);
      }
      totalDealt += dmg;

      // Frost Valkyrie passive: 35% chill slow on every attack!
      if (cls.frostSlow) {
        m.slowFactor = Math.max(m.slowFactor || 0, cls.frostSlow);
        m.slowUntil = Math.max(m.slowUntil || 0, now + 2600);
      }

      // Apply light knockback (reduced for bosses)
      const kb = m.isBoss ? 5 : 18;
      const kAngle = Math.atan2(m.y - player.y, m.x - player.x);
      this.world.monsterSystem._moveMonster(m, Math.cos(kAngle) * kb, Math.sin(kAngle) * kb);

      this.world.monsterSystem.damageMonster(m, dmg, player, now, crit ? 'crit' : 'player');
    }

    // Soul Necromancer passive: 22% Lifesteal!
    if (totalDealt > 0 && cls.lifestealPct && player.hp < player.maxHp) {
      const heal = Math.max(1, Math.round(totalDealt * cls.lifestealPct));
      player.hp = Math.min(player.maxHp, player.hp + heal);
      if (heal >= 3) {
        this.world.emitRoomEvent('vfx:heal', { x: player.x, y: player.y, amount: heal });
      }
    }

    return { ok: true, hits: hitMonsters.length, totalDealt };
  }

  /**
   * Signature Active Class Skill ([Space]) for ALL 12 Hero Classes!
   */
  useClassSkill(player, now) {
    if (!player.alive) return { ok: false, error: 'Cannot use skill while defeated.' };
    const cls = CHARACTER_CLASSES[player.characterClass] || CHARACTER_CLASSES.ranger;
    const cdMs = cls.skillCdMs || 11000;
    if (player.lastSkillAt && now - player.lastSkillAt < cdMs) {
      const rem = ((cdMs - (now - player.lastSkillAt)) / 1000).toFixed(1);
      return { ok: false, error: `${cls.skillName || 'Skill'} cooldown (${rem}s)`, remainingMs: cdMs - (now - player.lastSkillAt) };
    }
    if (player.stamina < 12) {
      return { ok: false, error: 'Need at least 12 Stamina to cast Signature Skill.' };
    }

    player.lastSkillAt = now;
    player.stamina = Math.max(0, player.stamina - 12);
    player.actionAnim = 'attack';
    player.actionAnimUntil = now + 420;

    const weapon = player.equipment?.weapon ? ITEMS[player.equipment.weapon] : null;
    const power = (weapon?.damage || PLAYER_DEFAULTS.BASE_ATTACK_DAMAGE) + (cls.attackBonus || 0) + (player.level - 1) * 3;
    const kind = player.characterClass || 'ranger';
    let radiusPx = 155;
    let totalDamage = 0;
    let hits = 0;
    let summary = `${cls.skillName || 'Hero Skill'}!`;

    const hostileTargets = (maxDist) => {
      const list = [];
      for (const m of this.world.monsterSystem.monsters.values()) {
        if (m.hp <= 0 || m.disposition === 'tamed' || m.disposition === 'passive') continue;
        if (m.disposition === 'neutral' && (!m.provokedUntil || now > m.provokedUntil)) continue;
        const d = Math.hypot(m.x - player.x, m.y - player.y);
        if (d <= maxDist) list.push({ m, d });
      }
      list.sort((a, b) => a.d - b.d);
      return list;
    };

    if (kind === 'ranger') {
      radiusPx = 260;
      const targets = hostileTargets(radiusPx).slice(0, 3);
      for (const { m } of targets) {
        const dmg = Math.round(power * 1.45);
        totalDamage += dmg;
        hits++;
        this.world.emitRoomEvent('player:attacked', {
          playerId: player.id, x: player.x, y: player.y, toX: m.x, toY: m.y, ranged: true, weaponId: 'bow'
        });
        this.world.monsterSystem.damageMonster(m, dmg, player, now, 'crit');
      }
      summary = hits > 0 ? `🏹 Volley Rain struck ${hits} foes!` : '🏹 Volley Rain unleashed!';
    } else if (kind === 'builder' || kind === 'engineer') {
      radiusPx = 195;
      const repairAmt = kind === 'builder' ? 125 : 90;
      let repaired = 0;
      for (const b of this.world.buildingSystem.buildings.values()) {
        if (b.hp < b.maxHp && Math.hypot(b.x - player.x, b.y - player.y) <= radiusPx) {
          b.hp = Math.min(b.maxHp, b.hp + repairAmt);
          repaired++;
          this.world.repo.saveBuilding(this.world.worldId, b);
          this.world.emitRoomEvent('building:updated', this.world.buildingSystem.serialize(b));
        }
      }
      if (kind === 'engineer') {
        for (const { m } of hostileTargets(175)) {
          const dmg = Math.round(power * 1.65);
          totalDamage += dmg;
          hits++;
          this.world.monsterSystem.damageMonster(m, dmg, player, now, 'crit');
        }
        summary = `⚙ Overclock Surge! ${hits} hit${repaired ? `, ${repaired} structures repaired` : ''}!`;
      } else {
        const heal = 32;
        player.hp = Math.min(player.maxHp, player.hp + heal);
        this.world.emitRoomEvent('vfx:heal', { x: player.x, y: player.y, amount: heal });
        summary = `🏰 Fortress Repair! +${heal} HP & ${repaired} structures reinforced!`;
      }
    } else if (kind === 'paladin') {
      radiusPx = 185;
      const heal = 45 + player.level * 2;
      for (const ally of this.world.players.values()) {
        if (ally.alive && Math.hypot(ally.x - player.x, ally.y - player.y) <= radiusPx) {
          ally.hp = Math.min(ally.maxHp, ally.hp + heal);
          this.world.emitRoomEvent('vfx:heal', { x: ally.x, y: ally.y, amount: heal });
        }
      }
      for (const { m } of hostileTargets(150)) {
        const dmg = Math.round(power * 1.35);
        totalDamage += dmg;
        hits++;
        this.world.monsterSystem.damageMonster(m, dmg, player, now, 'player');
      }
      summary = `🛡 Holy Sanctuary! +${heal} HP & ${hits} foes smited!`;
    } else if (kind === 'alchemist') {
      radiusPx = 165;
      player.poisonUntil = 0;
      const heal = 40;
      player.hp = Math.min(player.maxHp, player.hp + heal);
      player.stamina = Math.min(player.maxStamina, player.stamina + 35);
      this.world.emitRoomEvent('vfx:heal', { x: player.x, y: player.y, amount: heal });
      for (const { m } of hostileTargets(radiusPx)) {
        const dmg = Math.round(power * 1.25);
        m.burnDps = Math.max(m.burnDps || 0, 10);
        m.burnUntil = Math.max(m.burnUntil || 0, now + 4000);
        totalDamage += dmg;
        hits++;
        this.world.monsterSystem.damageMonster(m, dmg, player, now, 'player');
      }
      summary = `⚗ Elixir Splash! Cured poison, +${heal} HP & seared ${hits} foes!`;
    } else if (kind === 'tamer') {
      radiusPx = 200;
      let petsHealed = 0;
      for (const m of this.world.monsterSystem.monsters.values()) {
        if (m.disposition === 'tamed' && m.ownerPlayerId === player.id) {
          m.hp = Math.min(m.maxHp, m.hp + Math.round(m.maxHp * 0.5));
          petsHealed++;
        }
      }
      for (const { m } of hostileTargets(160)) {
        const dmg = Math.round(power * 1.45);
        totalDamage += dmg;
        hits++;
        this.world.monsterSystem.damageMonster(m, dmg, player, now, 'crit');
      }
      summary = `🦊 Wild Roar! ${hits} foes struck${petsHealed ? ` & ${petsHealed} pet healed` : ''}!`;
    } else if (kind === 'necromancer') {
      radiusPx = 190;
      for (const { m } of hostileTargets(radiusPx)) {
        const dmg = Math.round(power * 1.65);
        totalDamage += dmg;
        hits++;
        this.world.monsterSystem.damageMonster(m, dmg, player, now, 'crit');
      }
      if (hits > 0) {
        const drainHeal = Math.max(12, Math.round(totalDamage * 0.35));
        player.hp = Math.min(player.maxHp, player.hp + drainHeal);
        this.world.emitRoomEvent('vfx:heal', { x: player.x, y: player.y, amount: drainHeal });
        summary = `💀 Soul Harvest! Drained ${hits} foes for +${drainHeal} HP!`;
      } else {
        summary = `💀 Soul Harvest unleashed (no enemies in range).`;
      }
    } else if (kind === 'dragoon') {
      radiusPx = 180;
      for (const { m } of hostileTargets(radiusPx)) {
        const mult = m.isBoss ? 2.25 : 1.75;
        const dmg = Math.round(power * mult);
        m.burnDps = Math.max(m.burnDps || 0, 14);
        m.burnUntil = Math.max(m.burnUntil || 0, now + 4500);
        totalDamage += dmg;
        hits++;
        this.world.monsterSystem.damageMonster(m, dmg, player, now, 'crit');
      }
      summary = `🐉 Dragon Dive! Scorched ${hits} foes in crimson flame!`;
    } else if (kind === 'valkyrie') {
      radiusPx = 190;
      for (const { m } of hostileTargets(radiusPx)) {
        const dmg = Math.round(power * 1.55);
        m.slowFactor = Math.max(m.slowFactor || 0, 0.6);
        m.slowUntil = Math.max(m.slowUntil || 0, now + 4500);
        totalDamage += dmg;
        hits++;
        this.world.monsterSystem.damageMonster(m, dmg, player, now, 'crit');
      }
      summary = `❄ Glacial Tempest! Chilled ${hits} foes (60% Deep Slow)!`;
    } else if (kind === 'samurai') {
      radiusPx = 165;
      for (const { m } of hostileTargets(radiusPx)) {
        const dmg = Math.round(power * 2.2);
        totalDamage += dmg;
        hits++;
        this.world.monsterSystem.damageMonster(m, dmg, player, now, 'crit');
      }
      summary = `⚔ Shadow Slash! Critical cross-cut hit ${hits} foes!`;
    } else if (kind === 'mage') {
      radiusPx = 205;
      player.stamina = Math.min(player.maxStamina, player.stamina + 30);
      for (const { m } of hostileTargets(radiusPx)) {
        const dmg = Math.round(power * 1.7);
        totalDamage += dmg;
        hits++;
        this.world.monsterSystem.damageMonster(m, dmg, player, now, 'crit');
      }
      summary = `✨ Arcane Nova! Blasted ${hits} foes & surged Stamina!`;
    } else {
      // Knight: Whirlwind Cleave
      radiusPx = 165;
      for (const { m } of hostileTargets(radiusPx)) {
        const dmg = Math.round(power * 1.85);
        totalDamage += dmg;
        hits++;
        this.world.monsterSystem.damageMonster(m, dmg, player, now, 'crit');
      }
      summary = `🗡 Whirlwind Cleave! Swept ${hits} nearby enemies!`;
    }

    this.world.emitRoomEvent('vfx:skill', {
      playerId: player.id,
      characterClass: kind,
      skillName: cls.skillName || 'Hero Skill',
      color: cls.skillColor || 0xfde047,
      x: player.x,
      y: player.y,
      radius: radiusPx
    });

    return { ok: true, skillName: cls.skillName, cooldownMs: cdMs, hits, totalDamage, message: summary };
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
