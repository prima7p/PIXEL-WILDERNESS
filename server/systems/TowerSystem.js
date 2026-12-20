const BUILDINGS = require('../config/buildings');

/**
 * Server-authoritative Tower Defense System supporting all 10 tower archetypes:
 * Archer, Cannon (AoE splash), Magic (long range), Ice (slow),
 * Fire (AoE + burn DoT), Tesla (chain lightning), Venom Spire (acid DoT + armor shred),
 * Heavy Ballista (line pierce + boss bonus), Warhorn Beacon (support aura),
 * and Solar Prism (ramping continuous laser beam).
 */
class TowerSystem {
  constructor(worldManager) {
    this.world = worldManager;
  }

  _getNearbyAuraBonuses(tower) {
    if (!tower || tower.type === 'aura_tower') return { speedBonus: 0, rangeBonus: 0, auraCount: 0 };
    let bestSpeed = 0;
    let bestRange = 0;
    let auraCount = 0;
    for (const b of this.world.buildingSystem.buildings.values()) {
      if (b.type !== 'aura_tower' || b.hp <= 0) continue;
      const aDef = BUILDINGS.aura_tower;
      const aLv = b.level || 1;
      const auraRadius = Math.round(aDef.range * (1 + (aLv - 1) * 0.08));
      if (Math.hypot(b.x - tower.x, b.y - tower.y) <= auraRadius) {
        auraCount++;
        bestSpeed = Math.max(bestSpeed, (aDef.auraSpeedBonus || 0.22) + (aLv - 1) * 0.05);
        bestRange = Math.max(bestRange, (aDef.auraRangeBonus || 0.15) + (aLv - 1) * 0.03);
      }
    }
    return { speedBonus: bestSpeed, rangeBonus: bestRange, auraCount };
  }

  getEffectiveStats(tower, now = Date.now()) {
    const def = BUILDINGS[tower.type];
    const lv = tower.level || 1;
    const owner = this._findOwnerPlayer(tower.ownerPlayerId);
    const overclockPerk = Number(owner?.stats?.perks?.tower_overclock) || 0;
    const coreMult = this.world.buildingSystem?.getCoreTowerDamageMultiplier?.() || 1.0;
    const overdriveActive = Boolean(tower.overdriveUntil && tower.overdriveUntil > now);
    const rainStormBoost = tower.type === 'tesla_tower' && this.world.survivalSystem?.weather === 'rain';
    const aura = this._getNearbyAuraBonuses(tower);

    const dmgMult =
      (1 + (lv - 1) * 0.35) *
      coreMult *
      (1 + overclockPerk * 0.1) *
      (overdriveActive ? 1.15 : 1.0) *
      (rainStormBoost ? 1.2 : 1.0);

    const rateMult =
      Math.pow(0.92, lv - 1) *
      Math.pow(0.86, overclockPerk) *
      (overdriveActive ? 0.62 : 1.0) *
      (1 / (1 + aura.speedBonus));

    return {
      damage: Math.round((def.damage || 0) * dmgMult),
      range: Math.round((def.range || 0) * (1 + (lv - 1) * 0.08) * (1 + aura.rangeBonus)),
      fireRateMs: def.fireRateMs ? Math.max(180, Math.round(def.fireRateMs * rateMult)) : 0,
      splashRadius: def.splashRadius ? Math.round(def.splashRadius * (1 + (lv - 1) * 0.1)) : 0,
      slowFactor: def.slowFactor || 0,
      slowDurationMs: def.slowDurationMs || 0,
      burnDps: def.burnDps ? Math.round(def.burnDps * (1 + (lv - 1) * 0.3)) : 0,
      burnDurationMs: def.burnDurationMs || 0,
      poisonDps: def.poisonDps ? Math.round(def.poisonDps * (1 + (lv - 1) * 0.3)) : 0,
      poisonDurationMs: def.poisonDurationMs || 0,
      armorShredMult: def.armorShredMult || 0,
      pierceCount: def.pierceCount ? def.pierceCount + (lv >= 4 ? 1 : 0) : 0,
      bossBonusMult: def.bossBonusMult || 1.0,
      beamMaxMult: def.beamMaxMult ? def.beamMaxMult + (lv - 1) * 0.15 : 1.0,
      auraSpeedBonus: def.auraSpeedBonus ? def.auraSpeedBonus + (lv - 1) * 0.05 : 0,
      auraRangeBonus: def.auraRangeBonus ? def.auraRangeBonus + (lv - 1) * 0.03 : 0,
      auraBuffed: aura.auraCount > 0,
      chainCount: def.chainCount ? def.chainCount + Math.floor((lv - 1) / 2) + (rainStormBoost ? 2 : 0) : 1,
      chainRadius: def.chainRadius || 0,
      projectileType: def.projectileType || 'arrow',
      rainStormBoost,
      overdriveActive
    };
  }

  update(now) {
    const monsters = this.world.monsterSystem.monsters;
    if (monsters.size === 0) return;

    for (const b of this.world.buildingSystem.buildings.values()) {
      if (!b.isTower || b.hp <= 0) continue;
      if (BUILDINGS[b.type]?.isSupportTower) continue;
      const stats = this.getEffectiveStats(b, now);
      if (b.lastFireAt && now - b.lastFireAt < stats.fireRateMs) continue;

      const target = this._selectTarget(b, stats.range, monsters);
      if (!target) {
        if (b.type === 'solar_tower') {
          b.beamTargetUid = null;
          b.beamStacks = 0;
        }
        continue;
      }

      b.lastFireAt = now;
      this._fireTower(b, target, stats, now);
    }
  }

  _selectTarget(tower, range, monsters) {
    let best = null;
    let bestScore = Infinity;

    for (const m of monsters.values()) {
      if (m.hp <= 0) continue;
      const dist = Math.hypot(m.x - tower.x, m.y - tower.y);
      if (dist > range) continue;

      let score = dist;
      if (tower.targetMode === 'lowest_hp') {
        score = m.hp;
      } else if (tower.targetMode === 'strongest') {
        score = -m.maxHp * (m.isBoss ? 2 : 1);
      }

      if (score < bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  _fireTower(tower, primaryTarget, stats, now) {
    const ownerPlayer = this._findOwnerPlayer(tower.ownerPlayerId);
    const hitTargets = [];

    // 1. TESLA TOWER — Chain Lightning
    if (tower.type === 'tesla_tower') {
      const visited = new Set([primaryTarget.uid]);
      const chainPoints = [{ x: tower.x, y: tower.y }, { x: primaryTarget.x, y: primaryTarget.y }];
      this._applyTowerHit(tower, primaryTarget, stats.damage, stats, ownerPlayer, now);
      hitTargets.push(primaryTarget.uid);

      let curr = primaryTarget;
      for (let hop = 1; hop < stats.chainCount; hop++) {
        let nextMonster = null;
        let minDist = stats.chainRadius;
        for (const m of this.world.monsterSystem.monsters.values()) {
          if (m.hp <= 0 || visited.has(m.uid)) continue;
          const d = Math.hypot(m.x - curr.x, m.y - curr.y);
          if (d <= minDist) {
            minDist = d;
            nextMonster = m;
          }
        }
        if (!nextMonster) break;
        visited.add(nextMonster.uid);
        chainPoints.push({ x: nextMonster.x, y: nextMonster.y });
        const hopDmg = Math.round(stats.damage * Math.pow(0.85, hop));
        this._applyTowerHit(tower, nextMonster, hopDmg, stats, ownerPlayer, now);
        hitTargets.push(nextMonster.uid);
        curr = nextMonster;
      }

      this.world.emitRoomEvent('tower:fired', {
        towerUid: tower.uid,
        towerType: tower.type,
        projectileType: stats.projectileType,
        fromX: tower.x,
        fromY: tower.y,
        toX: primaryTarget.x,
        toY: primaryTarget.y,
        chainPoints,
        synergy: stats.rainStormBoost ? 'storm' : null
      });
      if (stats.rainStormBoost) {
        this.world.emitRoomEvent('vfx:synergy', {
          kind: 'storm',
          label: 'STORM SURGE!',
          x: primaryTarget.x,
          y: primaryTarget.y
        });
      }
      return;
    }

    // 2. HEAVY BALLISTA — Piercing Siege Bolt through up to 4 foes in a line (+30% Boss/Siege!)
    if (tower.type === 'ballista_tower') {
      const ang = Math.atan2(primaryTarget.y - tower.y, primaryTarget.x - tower.x);
      const dirX = Math.cos(ang);
      const dirY = Math.sin(ang);
      const endX = tower.x + dirX * stats.range;
      const endY = tower.y + dirY * stats.range;

      const candidates = [];
      for (const m of this.world.monsterSystem.monsters.values()) {
        if (m.hp <= 0) continue;
        const rx = m.x - tower.x;
        const ry = m.y - tower.y;
        const proj = rx * dirX + ry * dirY;
        if (proj < 0 || proj > stats.range + 16) continue;
        const perp = Math.abs(rx * -dirY + ry * dirX);
        if (perp <= 34 || m.uid === primaryTarget.uid) {
          candidates.push({ m, proj });
        }
      }
      candidates.sort((a, b) => a.proj - b.proj);
      const maxHits = stats.pierceCount || 4;
      for (let i = 0; i < Math.min(maxHits, candidates.length); i++) {
        const targetM = candidates[i].m;
        const bossMult = (targetM.isBoss || targetM.type === 'siege_golem') ? stats.bossBonusMult : 1.0;
        const dmg = Math.round(stats.damage * Math.pow(0.92, i) * bossMult);
        this._applyTowerHit(tower, targetM, dmg, stats, ownerPlayer, now);
        hitTargets.push(targetM.uid);
      }

      this.world.emitRoomEvent('tower:fired', {
        towerUid: tower.uid,
        towerType: tower.type,
        projectileType: 'bolt',
        fromX: tower.x,
        fromY: tower.y,
        toX: endX,
        toY: endY,
        pierceCount: hitTargets.length
      });
      return;
    }

    // 3. SOLAR PRISM — Continuous Laser Beam ramping up to 2.5x DMG on locked target!
    if (tower.type === 'solar_tower') {
      if (tower.beamTargetUid === primaryTarget.uid) {
        tower.beamStacks = Math.min(6, (tower.beamStacks || 0) + 1);
      } else {
        tower.beamTargetUid = primaryTarget.uid;
        tower.beamStacks = 0;
      }
      const rampMult = Math.min(stats.beamMaxMult, 1 + (tower.beamStacks || 0) * 0.25);
      const dmg = Math.round(stats.damage * rampMult);
      this._applyTowerHit(tower, primaryTarget, dmg, stats, ownerPlayer, now);

      this.world.emitRoomEvent('tower:fired', {
        towerUid: tower.uid,
        towerType: tower.type,
        projectileType: 'solar_beam',
        fromX: tower.x,
        fromY: tower.y,
        toX: primaryTarget.x,
        toY: primaryTarget.y,
        beamTier: tower.beamStacks || 0
      });
      return;
    }

    // 4. SPLASH TOWERS (Cannon, Fire, Venom Spire)
    if (stats.splashRadius > 0) {
      for (const m of this.world.monsterSystem.monsters.values()) {
        if (m.hp <= 0) continue;
        const d = Math.hypot(m.x - primaryTarget.x, m.y - primaryTarget.y);
        if (d <= stats.splashRadius) {
          const falloff = d < 20 ? 1.0 : 0.78;
          this._applyTowerHit(tower, m, Math.round(stats.damage * falloff), stats, ownerPlayer, now);
          hitTargets.push(m.uid);
        }
      }
    } else {
      // 5. SINGLE-TARGET TOWERS (Archer, Magic, Ice)
      this._applyTowerHit(tower, primaryTarget, stats.damage, stats, ownerPlayer, now);
      hitTargets.push(primaryTarget.uid);
    }

    this.world.emitRoomEvent('tower:fired', {
      towerUid: tower.uid,
      towerType: tower.type,
      projectileType: stats.projectileType,
      fromX: tower.x,
      fromY: tower.y,
      toX: primaryTarget.x,
      toY: primaryTarget.y,
      splashRadius: stats.splashRadius
    });
  }

  _applyTowerHit(tower, monster, dmg, stats, ownerPlayer, now) {
    let finalDmg = dmg;

    // Elemental Tower Synergies!
    const isSlowed = monster.slowUntil > now;
    const isBurning = monster.burnUntil > now;
    const isPoisoned = monster.poisonUntil > now;

    if (tower.type === 'cannon_tower' && isSlowed) {
      finalDmg = Math.round(finalDmg * 1.4);
      this.world.emitRoomEvent('vfx:synergy', {
        kind: 'shatter',
        label: 'SHATTER +40%!',
        x: monster.x,
        y: monster.y
      });
    } else if ((tower.type === 'fire_tower' && isPoisoned) || (tower.type === 'venom_tower' && isBurning)) {
      finalDmg = Math.round(finalDmg * 1.45);
      this.world.emitRoomEvent('vfx:synergy', {
        kind: 'toxic_blast',
        label: 'TOXIC BLAST +45%!',
        x: monster.x,
        y: monster.y
      });
    } else if ((tower.type === 'fire_tower' && isSlowed) || (tower.type === 'ice_tower' && isBurning)) {
      finalDmg = Math.round(finalDmg * 1.35);
      this.world.emitRoomEvent('vfx:synergy', {
        kind: 'thermal',
        label: 'THERMAL +35%!',
        x: monster.x,
        y: monster.y
      });
    }

    if (stats.slowFactor > 0) {
      monster.slowFactor = Math.max(monster.slowFactor || 0, stats.slowFactor);
      monster.slowUntil = Math.max(monster.slowUntil || 0, now + stats.slowDurationMs);
    }
    if (stats.burnDps > 0) {
      monster.burnDps = Math.max(monster.burnDps || 0, stats.burnDps);
      monster.burnUntil = Math.max(monster.burnUntil || 0, now + stats.burnDurationMs);
    }
    if (stats.poisonDps > 0) {
      monster.poisonDps = Math.max(monster.poisonDps || 0, stats.poisonDps);
      monster.poisonUntil = Math.max(monster.poisonUntil || 0, now + stats.poisonDurationMs);
    }
    if (stats.armorShredMult > 1) {
      monster.armorShredUntil = Math.max(monster.armorShredUntil || 0, now + (stats.poisonDurationMs || 4200));
    }

    tower.totalDamage = (tower.totalDamage || 0) + finalDmg;
    const killed = this.world.monsterSystem.damageMonster(monster, finalDmg, ownerPlayer, now, tower.type);
    if (killed) {
      tower.kills = (tower.kills || 0) + 1;
      this.world.repo.saveBuilding(this.world.worldId, tower);
    }
  }

  _findOwnerPlayer(ownerPlayerId) {
    if (!ownerPlayerId) return null;
    for (const p of this.world.players.values()) {
      if (p.id === ownerPlayerId) return p;
    }
    return null;
  }
}

module.exports = TowerSystem;
