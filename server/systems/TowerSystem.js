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
    const lv = tower.level || 1;
    return {
      damage: Math.round(def.damage * (1 + (lv - 1) * 0.35)),
      range: Math.round(def.range * (1 + (lv - 1) * 0.08)),
      fireRateMs: Math.max(280, Math.round(def.fireRateMs * Math.pow(0.92, lv - 1))),
      splashRadius: def.splashRadius ? Math.round(def.splashRadius * (1 + (lv - 1) * 0.1)) : 0,
      slowFactor: def.slowFactor || 0,
      slowDurationMs: def.slowDurationMs || 0,
      burnDps: def.burnDps ? Math.round(def.burnDps * (1 + (lv - 1) * 0.3)) : 0,
      burnDurationMs: def.burnDurationMs || 0,
      chainCount: def.chainCount ? def.chainCount + Math.floor((lv - 1) / 2) : 1,
      chainRadius: def.chainRadius || 0,
      projectileType: def.projectileType || 'arrow'
    };
  }

  update(now) {
    const monsters = this.world.monsterSystem.monsters;
    if (monsters.size === 0) return;

    for (const b of this.world.buildingSystem.buildings.values()) {
      if (!b.isTower || b.hp <= 0) continue;
      const stats = this.getEffectiveStats(b);
      if (b.lastFireAt && now - b.lastFireAt < stats.fireRateMs) continue;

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
        projectileType: stats.projectileType,
        fromX: tower.x,
        fromY: tower.y,
        toX: primaryTarget.x,
        toY: primaryTarget.y,
        chainPoints
      });
      return;
    }

    if (stats.splashRadius > 0) {
      // Cannon Tower or Fire Tower AoE splash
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
      // Archer, Magic, Ice single-target projectile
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
    if (stats.slowFactor > 0) {
      monster.slowFactor = Math.max(monster.slowFactor || 0, stats.slowFactor);
      monster.slowUntil = Math.max(monster.slowUntil || 0, now + stats.slowDurationMs);
    }
    if (stats.burnDps > 0) {
      monster.burnDps = Math.max(monster.burnDps || 0, stats.burnDps);
      monster.burnUntil = Math.max(monster.burnUntil || 0, now + stats.burnDurationMs);
    }

    tower.totalDamage = (tower.totalDamage || 0) + dmg;
    const killed = this.world.monsterSystem.damageMonster(monster, dmg, ownerPlayer, now, tower.type);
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
