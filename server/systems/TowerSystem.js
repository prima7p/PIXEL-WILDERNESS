const BUILDINGS = require('../config/buildings');

/**
 * Server-authoritative Tower Defense System supporting all 6 tower archetypes:
 * Archer, Cannon (AoE splash), Magic (long range), Ice (slow),
 * Fire (AoE + burn DoT), and Tesla (chain lightning).
 */
class TowerSystem {
  constructor(worldManager) {
    this.world = worldManager;
  }

  getEffectiveStats(tower) {
    const def = BUILDINGS[tower.type];
    const lv = Math.max(1, tower.level || 1);
    const isEvo = lv >= 5;
    const isApex = lv >= 10;

    let damage = Math.round(def.damage * (1 + (lv - 1) * 0.30));
    const range = Math.round(def.range * (1 + (lv - 1) * 0.06));
    let fireRateMs = Math.max(240, Math.round(def.fireRateMs * Math.pow(0.93, lv - 1)));
    let splashRadius = def.splashRadius ? Math.round(def.splashRadius * (1 + (lv - 1) * 0.06)) : 0;
    let slowFactor = def.slowFactor || 0;
    let slowDurationMs = def.slowDurationMs || 0;
    let burnDps = def.burnDps ? Math.round(def.burnDps * (1 + (lv - 1) * 0.25)) : 0;
    let burnDurationMs = def.burnDurationMs || 0;
    let chainCount = def.chainCount ? def.chainCount + Math.floor((lv - 1) / 3) : 1;
    let chainRadius = def.chainRadius || 0;
    let critChance = 0;
    let critMult = 1.5;
    let multiShot = 1;

    // Lv.5 Mid-Game Evolution Milestone bonuses
    if (isEvo) {
      if (tower.type === 'archer_tower') fireRateMs = Math.max(220, Math.round(fireRateMs * 0.88));
      else if (tower.type === 'cannon_tower' || tower.type === 'fire_tower') splashRadius = Math.round(splashRadius * 1.15);
      else if (tower.type === 'magic_tower') critChance = 0.15;
      else if (tower.type === 'ice_tower') { slowFactor = Math.max(slowFactor, 0.55); slowDurationMs = 3800; }
      else if (tower.type === 'tesla_tower') chainCount += 1;
    }

    // Lv.10 Apex Paragon Signature Skills!
    if (isApex) {
      if (tower.type === 'archer_tower') {
        multiShot = 2;
      } else if (tower.type === 'cannon_tower') {
        damage = Math.round(damage * 1.2);
        splashRadius = Math.round(splashRadius * 1.35);
      } else if (tower.type === 'magic_tower') {
        critChance = 0.35;
        critMult = 1.8;
      } else if (tower.type === 'ice_tower') {
        slowFactor = 0.65;
        slowDurationMs = 4800;
        splashRadius = 56;
      } else if (tower.type === 'fire_tower') {
        burnDps = Math.round(burnDps * 2.0);
        burnDurationMs = 5000;
        splashRadius = Math.round(splashRadius * 1.25);
      } else if (tower.type === 'tesla_tower') {
        chainCount = Math.max(chainCount, 6);
        chainRadius = Math.round(chainRadius * 1.3);
      }
    }

    return {
      damage,
      range,
      fireRateMs,
      splashRadius,
      slowFactor,
      slowDurationMs,
      burnDps,
      burnDurationMs,
      chainCount,
      chainRadius,
      critChance,
      critMult,
      multiShot,
      projectileType: def.projectileType || 'arrow'
    };
  }

  update(now) {
    const monsters = this.world.monsterSystem.monsters;
    if (monsters.size === 0) return;

    for (const b of this.world.buildingSystem.buildings.values()) {
      if (!b.isTower || b.hp <= 0) continue;
      const stats = this.getEffectiveStats(b);

      // Dwarven Engineer passive: Overclock Aura (+20% faster tower fire rate within 7.5 tiles!)
      let effFireRateMs = stats.fireRateMs;
      for (const p of this.world.players.values()) {
        if (p.alive && p.characterClass === 'engineer' && Math.hypot(p.x - b.x, p.y - b.y) <= 240) {
          effFireRateMs = Math.max(190, Math.round(effFireRateMs * 0.8));
          break;
        }
      }
      if (b.lastFireAt && now - b.lastFireAt < effFireRateMs) continue;

      const target = this._selectTarget(b, stats.range, monsters);
      if (!target) continue;

      b.lastFireAt = now;
      this._fireTower(b, target, stats, now);
    }
  }

  _isHostileToTowers(m, now = Date.now()) {
    if (!m || m.hp <= 0) return false;
    if (m.disposition === 'passive' || m.disposition === 'tamed') return false;
    if (m.disposition === 'neutral' && (!m.provokedUntil || now > m.provokedUntil)) return false;
    return true;
  }

  _selectTarget(tower, range, monsters) {
    let best = null;
    let bestScore = Infinity;
    const now = Date.now();

    for (const m of monsters.values()) {
      if (!this._isHostileToTowers(m, now)) continue;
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

    if (tower.type === 'tesla_tower') {
      // Chain lightning jumps across nearby monsters
      const visited = new Set([primaryTarget.uid]);
      const chainPoints = [{ x: tower.x, y: tower.y }, { x: primaryTarget.x, y: primaryTarget.y }];
      this._applyTowerHit(tower, primaryTarget, stats.damage, stats, ownerPlayer, now);
      hitTargets.push(primaryTarget.uid);

      let curr = primaryTarget;
      for (let hop = 1; hop < stats.chainCount; hop++) {
        let nextMonster = null;
        let minDist = stats.chainRadius;
        for (const m of this.world.monsterSystem.monsters.values()) {
          if (!this._isHostileToTowers(m, now) || visited.has(m.uid)) continue;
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
        towerLevel: tower.level || 1,
        projectileType: stats.projectileType,
        fromX: tower.x,
        fromY: tower.y,
        toX: primaryTarget.x,
        toY: primaryTarget.y,
        chainPoints
      });
      return;
    }

    const rollDamage = (baseDmg) => {
      if (stats.critChance > 0 && Math.random() < stats.critChance) {
        return { amount: Math.round(baseDmg * stats.critMult), isCrit: true };
      }
      return { amount: baseDmg, isCrit: false };
    };

    if (stats.splashRadius > 0) {
      // Cannon Tower, Fire Tower, or Lv.10 Ice Deep-Freeze AoE splash
      for (const m of this.world.monsterSystem.monsters.values()) {
        if (!this._isHostileToTowers(m, now)) continue;
        const d = Math.hypot(m.x - primaryTarget.x, m.y - primaryTarget.y);
        if (d <= stats.splashRadius) {
          const falloff = d < 20 ? 1.0 : 0.78;
          this._applyTowerHit(tower, m, Math.round(stats.damage * falloff), stats, ownerPlayer, now);
          hitTargets.push(m.uid);
        }
      }
    } else {
      // Archer, Magic, Ice single-target projectile (+ Lv.10 Magic Arcane Crit)
      const hit = rollDamage(stats.damage);
      this._applyTowerHit(tower, primaryTarget, hit.amount, stats, ownerPlayer, now, hit.isCrit);
      hitTargets.push(primaryTarget.uid);
    }

    this.world.emitRoomEvent('tower:fired', {
      towerUid: tower.uid,
      towerType: tower.type,
      towerLevel: tower.level || 1,
      projectileType: stats.projectileType,
      fromX: tower.x,
      fromY: tower.y,
      toX: primaryTarget.x,
      toY: primaryTarget.y,
      splashRadius: stats.splashRadius
    });

    // Lv.10 Grand Sovereign Ballista Multi-Shot: fire a 2nd arrow at another hostile in range!
    if (stats.multiShot > 1) {
      let second = null;
      let bestDist = Infinity;
      for (const m of this.world.monsterSystem.monsters.values()) {
        if (m.uid === primaryTarget.uid || !this._isHostileToTowers(m, now)) continue;
        const d = Math.hypot(m.x - tower.x, m.y - tower.y);
        if (d <= stats.range && d < bestDist) {
          bestDist = d;
          second = m;
        }
      }
      if (second) {
        this._applyTowerHit(tower, second, Math.round(stats.damage * 0.9), stats, ownerPlayer, now);
        this.world.emitRoomEvent('tower:fired', {
          towerUid: tower.uid,
          towerType: tower.type,
          towerLevel: tower.level || 1,
          projectileType: stats.projectileType,
          fromX: tower.x,
          fromY: tower.y,
          toX: second.x,
          toY: second.y,
          splashRadius: 0
        });
      }
    }
  }

  _applyTowerHit(tower, monster, dmg, stats, ownerPlayer, now, isCrit = false) {
    if (stats.slowFactor > 0) {
      const activeSlow = (monster.slowUntil || 0) > now ? (monster.slowFactor || 0) : 0;
      monster.slowFactor = Math.max(activeSlow, stats.slowFactor);
      monster.slowUntil = Math.max(monster.slowUntil || 0, now + stats.slowDurationMs);
    }
    if (stats.burnDps > 0) {
      const activeBurn = (monster.burnUntil || 0) > now ? (monster.burnDps || 0) : 0;
      monster.burnDps = Math.max(activeBurn, stats.burnDps);
      monster.burnUntil = Math.max(monster.burnUntil || 0, now + stats.burnDurationMs);
    }

    tower.totalDamage = (tower.totalDamage || 0) + dmg;
    const killed = this.world.monsterSystem.damageMonster(monster, dmg, ownerPlayer, now, isCrit ? 'crit' : tower.type);
    if (killed) {
      tower.kills = (tower.kills || 0) + 1;
      this.world.repo.saveBuilding(this.world.worldId, tower);
      this.world.emitRoomEvent('building:updated', this.world.buildingSystem.serialize(tower));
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
