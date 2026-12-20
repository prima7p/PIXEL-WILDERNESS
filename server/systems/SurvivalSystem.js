const { BIOMES, TILES, TILE_SIZE, WEATHER_TYPES } = require('../config/gameConfig');
const ITEMS = require('../config/items');
const BUILDINGS = require('../config/buildings');

/**
 * Manages server-synced Day/Night cycle, dynamic weather, player vitals
 * (Hunger, Thirst, Stamina, Temperature, Health), environmental hazards,
 * and campfire warmth/healing.
 */
class SurvivalSystem {
  constructor(worldManager) {
    this.world = worldManager;
    this.dayNumber = worldManager.worldRow?.day_number || 1;
    this.timeOfDay = worldManager.worldRow?.time_of_day ?? 0.28; // start in bright morning
    this.weather = worldManager.worldRow?.weather || 'clear';
    this.weatherTimerSec = 90;
    this.dayLengthSec = worldManager.settings?.dayLengthSec || 240;
    this.bloodMoonOverride = false;
    this.waveNumber = 0;
    this.wasNight = this.isNight();
  }

  isNight() {
    return this.timeOfDay >= 0.72 || this.timeOfDay < 0.20;
  }

  isBloodMoon() {
    const interval = this.world.adminService?.modifiers?.bloodMoonIntervalDays || 3;
    return this.isNight() && (this.bloodMoonOverride || this.dayNumber % interval === 0);
  }

  triggerBloodMoon() {
    this.timeOfDay = 0.74;
    this.bloodMoonOverride = true;
    this.world.emitRoomEvent('world:announcement', {
      text: `BLOOD MOON RISES! Siege Demolishers march toward your Sanctuary Core!`,
      type: 'danger'
    });
  }

  getPhaseName() {
    if (this.timeOfDay >= 0.20 && this.timeOfDay < 0.30) return 'Dawn';
    if (this.timeOfDay >= 0.30 && this.timeOfDay < 0.65) return 'Day';
    if (this.timeOfDay >= 0.65 && this.timeOfDay < 0.75) return 'Dusk';
    return 'Night';
  }

  getTimeLabel() {
    const totalMinutes = Math.floor(this.timeOfDay * 24 * 60);
    const hours = Math.floor(totalMinutes / 60) % 24;
    const mins = totalMinutes % 60;
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }

  update(dtSec, now) {
    // Advance Day/Night clock
    const prevNight = this.isNight();
    const prevBloodMoon = this.isBloodMoon();
    this.timeOfDay += dtSec / this.dayLengthSec;
    if (this.timeOfDay >= 1.0) {
      this.timeOfDay -= 1.0;
      this.dayNumber += 1;
    }

    const currNight = this.isNight();
    const currBloodMoon = this.isBloodMoon();
    if (!prevNight && currNight) {
      if (currBloodMoon) {
        this.world.emitRoomEvent('world:announcement', {
          text: `BLOOD MOON (Night ${this.dayNumber})! Siege Demolishers & hordes surge toward your base!`,
          type: 'danger'
        });
      } else {
        this.world.emitRoomEvent('world:announcement', {
          text: `Night ${this.dayNumber} has fallen! Monsters grow fierce and march toward your base!`,
          type: 'warning'
        });
      }
    } else if (prevNight && !currNight) {
      if (prevBloodMoon) {
        this.bloodMoonOverride = false;
        this.world.emitRoomEvent('world:announcement', {
          text: `DAWN OF DAY ${this.dayNumber}! You survived the Blood Moon (+150 Bonus XP)!`,
          type: 'success'
        });
        for (const player of this.world.players.values()) {
          if (player.alive) {
            this.world.combatSystem.awardXp(player, 150);
            this.world.questSystem.unlockAchievement(player, 'blood_moon_survivor');
            this.world.questSystem.unlockAchievement(player, 'night_survivor');
          }
        }
      } else {
        this.world.emitRoomEvent('world:announcement', {
          text: `Dawn of Day ${this.dayNumber}! You survived the night.`,
          type: 'success'
        });
        for (const player of this.world.players.values()) {
          if (player.alive) {
            this.world.questSystem.unlockAchievement(player, 'night_survivor');
          }
        }
      }
    }

    // Weather transitions
    this.weatherTimerSec -= dtSec;
    if (this.weatherTimerSec <= 0) {
      this.weatherTimerSec = 75 + Math.random() * 85;
      const roll = Math.random();
      if (roll < 0.52) this.weather = 'clear';
      else if (roll < 0.75) this.weather = 'rain';
      else if (roll < 0.85) this.weather = 'fog';
      else if (roll < 0.93) this.weather = 'snow';
      else this.weather = 'sandstorm';
      this.world.emitRoomEvent('world:weather', { weather: this.weather });
    }

    // Update each active player's vitals
    for (const player of this.world.players.values()) {
      if (!player.alive) {
        if (player.respawnAt && now >= player.respawnAt) {
          this.world.combatSystem.respawnPlayer(player);
        }
        continue;
      }
      this._updatePlayerVitals(player, dtSec, now);
    }
  }

  _updatePlayerVitals(player, dtSec, now) {
    if (player.gm?.godMode) {
      player.hp = player.maxHp;
      player.stamina = player.maxStamina;
      player.hunger = player.maxHunger;
      player.thirst = player.maxThirst;
      player.poisonUntil = 0;
      return;
    }
    const biomeId = this.world.generator.getBiomeAtPixel(player.x, player.y);
    if (player.currentBiome !== biomeId) {
      player.currentBiome = biomeId;
      this.world.questSystem.recordBiomeVisit(player, biomeId);
    }

    const biome = BIOMES[biomeId] || BIOMES.green_forest;
    const armorItem = player.equipment?.armor ? ITEMS[player.equipment.armor] : null;
    const tempResist = armorItem?.tempResist || 0;

    // Check nearby campfires, sanctuary core, torches, and roof shelter
    let nearWarmth = false;
    let healRate = 0;
    let underRoof = false;
    for (const b of this.world.buildingSystem.buildings.values()) {
      const def = BUILDINGS[b.type];
      if (!def || b.hp <= 0) continue;
      const bx = b.gridX * TILE_SIZE + TILE_SIZE / 2;
      const by = b.gridY * TILE_SIZE + TILE_SIZE / 2;
      const dist = Math.hypot(player.x - bx, player.y - by);
      if (def.warmthRadius && dist <= def.warmthRadius) {
        nearWarmth = true;
        if (def.healPerSec) {
          healRate = Math.max(healRate, def.healPerSec);
        }
      }
      if (def.providesShelter && dist <= TILE_SIZE * 1.4) {
        underRoof = true;
      }
    }

    // Stamina drain & regen
    if (player.isSprinting && player.isMoving && player.stamina > 0) {
      player.stamina = Math.max(0, player.stamina - 16 * dtSec);
      if (player.stamina <= 0.5) player.isSprinting = false;
    } else {
      const regenRate = player.hunger > 20 && player.thirst > 20 ? 14 : 6;
      player.stamina = Math.min(player.maxStamina, player.stamina + regenRate * dtSec);
    }

    // Hunger & Thirst gradual decay
    const exertion = player.isSprinting && player.isMoving ? 1.8 : 1.0;
    const heatThirstMult = biomeId === 'desert' ? 1.65 : 1.0;
    player.hunger = Math.max(0, player.hunger - 0.24 * exertion * dtSec);
    player.thirst = Math.max(0, player.thirst - 0.30 * exertion * heatThirstMult * dtSec);

    // Rain slightly refreshes thirst outdoors
    if (this.weather === 'rain' && !underRoof) {
      player.thirst = Math.min(player.maxThirst, player.thirst + 0.35 * dtSec);
    }

    // Ambient temperature calculation
    let targetTemp = biome.baseTemp;
    if (this.isNight()) targetTemp -= 8;
    if (!underRoof) {
      if (this.weather === 'rain') targetTemp -= 4;
      if (this.weather === 'snow') targetTemp -= 10;
      if (this.weather === 'sandstorm') targetTemp += 7;
    }
    if (nearWarmth) {
      targetTemp = Math.max(targetTemp + 16, 22);
    }
    // Smooth interpolation toward ambient temperature
    player.temperature += (targetTemp - player.temperature) * Math.min(1, dtSec * 0.4);

    // Campfire / Sanctuary Core gentle healing
    if (healRate > 0 && player.hp < player.maxHp && player.hunger > 15) {
      player.hp = Math.min(player.maxHp, player.hp + healRate * dtSec);
    }

    // Starvation / Dehydration damage
    if (player.hunger <= 0.1 || player.thirst <= 0.1) {
      this.world.combatSystem.applyEnvironmentDamage(player, 2.2 * dtSec, 'survival', now);
    }

    // Extreme temperature stress (mitigated by armor/roof/campfire)
    if (!nearWarmth && !underRoof) {
      if (player.temperature < -2) {
        const chillDmg = (Math.abs(player.temperature + 2) * 0.18) * (1 - tempResist);
        this.world.combatSystem.applyEnvironmentDamage(player, chillDmg * dtSec, 'cold', now);
      } else if (player.temperature > 42) {
        const heatDmg = ((player.temperature - 42) * 0.2) * (1 - tempResist);
        this.world.combatSystem.applyEnvironmentDamage(player, heatDmg * dtSec, 'heat', now);
      }
    }

    // Tile hazards: Swamp poison pools & Dungeon spike traps
    const tx = Math.floor(player.x / TILE_SIZE);
    const ty = Math.floor(player.y / TILE_SIZE);
    const tile = this.world.generator.getTileAt(tx, ty);
    if (tile === TILES.SWAMP_POISON) {
      player.poisonUntil = Math.max(player.poisonUntil || 0, now + 4000);
    }
    if (tile === TILES.DUNGEON_TRAP && (!player.lastTrapHit || now - player.lastTrapHit > 1200)) {
      player.lastTrapHit = now;
      this.world.combatSystem.applyEnvironmentDamage(player, 14, 'trap', now, true);
    }

    // Active poison DoT
    if (player.poisonUntil && now < player.poisonUntil) {
      this.world.combatSystem.applyEnvironmentDamage(player, 3.5 * dtSec, 'poison', now);
    }
  }

  getState() {
    return {
      dayNumber: this.dayNumber,
      timeOfDay: Number(this.timeOfDay.toFixed(4)),
      timeLabel: this.getTimeLabel(),
      phase: this.getPhaseName(),
      isNight: this.isNight(),
      isBloodMoon: this.isBloodMoon(),
      waveNumber: this.waveNumber,
      weather: this.weather
    };
  }
}

module.exports = SurvivalSystem;
