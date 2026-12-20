const { ACHIEVEMENTS } = require('../config/quests');

/**
 * Quest & Achievement progression, DB persistence, and reward claiming.
 */
class QuestSystem {
  constructor(worldManager) {
    this.world = worldManager;
    this.achievementMap = new Map(ACHIEVEMENTS.map((a) => [a.code, a]));
  }

  loadForPlayer(player) {
    player.quests = this.world.repo.loadPlayerQuests(player.id);
    player.achievements = this.world.repo.loadPlayerAchievements(player.id);
  }

  recordGather(player, itemId, qty) {
    this._advance(player, (q) => q.targetType === 'gather' && q.targetKey === itemId, qty);
  }

  recordCraft(player, itemDef) {
    this._advance(player, (q) => q.targetType === 'craft_category' && q.targetKey === itemDef.category, 1);
  }

  recordBuild(player, buildingDef) {
    if (buildingDef.isTower) {
      this._advance(player, (q) => q.targetType === 'build' && (q.targetKey === 'any_tower' || q.targetKey === buildingDef.id), 1);
    } else {
      this._advance(player, (q) => q.targetType === 'build' && (q.targetKey === 'any_base' || q.targetKey === buildingDef.id), 1);
    }
    if ((player.stats.built || 0) >= 10) {
      this.unlockAchievement(player, 'master_builder');
    }
  }

  recordKill(player, monster) {
    player.stats.kills = (player.stats.kills || 0) + 1;
    this.unlockAchievement(player, 'first_blood');
    this._advance(player, (q) => q.targetType === 'kill' && q.targetKey === 'any_monster', 1);

    if (monster.isBoss) {
      player.stats.bossesKilled = (player.stats.bossesKilled || 0) + 1;
      this._advance(player, (q) => q.targetType === 'kill_boss' && q.targetKey === 'any_boss', 1);
      if (monster.type === 'ancient_dragon') {
        this.unlockAchievement(player, 'dragon_slayer');
      }
    }
  }

  recordBiomeVisit(player, biomeId) {
    if (!Array.isArray(player.stats.visitedBiomes)) {
      player.stats.visitedBiomes = ['green_forest'];
    }
    if (!player.stats.visitedBiomes.includes(biomeId)) {
      player.stats.visitedBiomes.push(biomeId);
      const count = player.stats.visitedBiomes.length;
      for (const q of player.quests || []) {
        if (!q.completed && q.targetType === 'explore_biome') {
          q.progress = Math.min(q.targetCount, count);
          if (q.progress >= q.targetCount) q.completed = true;
          this.world.repo.savePlayerQuest(player.id, q.questId, q);
          this.world.emitPlayerQuests(player);
        }
      }
      if (count >= 5) {
        this.unlockAchievement(player, 'world_traveler');
      }
      this.world.savePlayerAsync(player);
    }
  }

  recordLandmarkDiscovery(player, landmarkId) {
    if (!Array.isArray(player.stats.discoveredLandmarks)) {
      player.stats.discoveredLandmarks = [];
    }
    if (!player.stats.discoveredLandmarks.includes(landmarkId)) {
      player.stats.discoveredLandmarks.push(landmarkId);
      const count = player.stats.discoveredLandmarks.length;
      for (const q of player.quests || []) {
        if (!q.completed && q.targetType === 'landmark') {
          q.progress = Math.min(q.targetCount, count);
          if (q.progress >= q.targetCount) {
            q.completed = true;
            this.world.emitToPlayer(player, 'quest:completed', { code: q.code, title: q.title });
          }
          this.world.repo.savePlayerQuest(player.id, q.questId, q);
          this.world.emitPlayerQuests(player);
        }
      }
      if (count >= 5) {
        this.unlockAchievement(player, 'titan_seeker');
      }
      this.world.savePlayerAsync(player);
    }
  }

  claimReward(player, questCode) {
    const q = (player.quests || []).find((item) => item.code === questCode);
    if (!q) return { ok: false, error: 'Quest not found.' };
    if (!q.completed) return { ok: false, error: 'Quest is not completed yet.' };
    if (q.claimed) return { ok: false, error: 'Quest reward already claimed.' };

    q.claimed = true;
    this.world.repo.savePlayerQuest(player.id, q.questId, q);

    if (q.rewardXp > 0) {
      this.world.combatSystem.awardXp(player, q.rewardXp);
    }
    for (const [itemId, qty] of Object.entries(q.rewardItems || {})) {
      this.world.inventorySystem.addItem(player, itemId, qty);
    }

    this.world.emitPlayerInventory(player);
    this.world.emitPlayerQuests(player);
    this.world.savePlayerAsync(player);
    return { ok: true, message: `Claimed reward for "${q.title}"!` };
  }

  unlockAchievement(player, code) {
    if (!this.achievementMap.has(code)) return;
    const inserted = this.world.repo.unlockAchievement(player.id, code);
    if (inserted) {
      const def = this.achievementMap.get(code);
      player.achievements = this.world.repo.loadPlayerAchievements(player.id);
      this.world.emitToPlayer(player, 'achievement:unlocked', def);
      this.world.emitPlayerQuests(player);
    }
  }

  _advance(player, predicate, delta) {
    let changed = false;
    for (const q of player.quests || []) {
      if (q.completed) continue;
      if (predicate(q)) {
        q.progress = Math.min(q.targetCount, q.progress + delta);
        if (q.progress >= q.targetCount) {
          q.completed = true;
          this.world.emitToPlayer(player, 'quest:completed', {
            code: q.code,
            title: q.title
          });
        }
        this.world.repo.savePlayerQuest(player.id, q.questId, q);
        changed = true;
      }
    }
    if (changed) {
      this.world.emitPlayerQuests(player);
    }
  }
}

module.exports = QuestSystem;
