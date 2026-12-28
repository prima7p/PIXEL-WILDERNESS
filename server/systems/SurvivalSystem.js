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
    this.timeOfDay = worldManager.worldRow?.time_of_day ?? 0.25; // start at 06:00 crisp morning (Pagi)
    this.weather = worldManager.worldRow?.weather || 'clear';
    this.weatherTimerSec = 180;
    this.dayLengthSec = worldManager.settings?.dayLengthSec || 1440; // 24 min/day = 1 real sec per in-game min!
  }

  isNight() {
    return this.timeOfDay >= 0.78 || this.timeOfDay < 0.21;
  }

  getPhaseName() {
    if (this.timeOfDay >= 0.21 && this.timeOfDay < 0.34) return 'Dawn · Pagi';
    if (this.timeOfDay >= 0.34 && this.timeOfDay < 0.69) return 'Day · Siang';
    if (this.timeOfDay >= 0.69 && this.timeOfDay < 0.78) return 'Dusk · Sore';
    return 'Night · Malam';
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
    this.timeOfDay += dtSec / this.dayLengthSec;
    if (this.timeOfDay >= 1.0) {
      this.timeOfDay -= 1.0;
      this.dayNumber += 1;
    }

    const currNight = this.isNight();
    if (!prevNight && currNight) {
      this.world.emitRoomEvent('world:announcement', {
        text: `Night ${this.dayNumber} has fallen! Monsters grow fierce and march toward your base!`,
        type: 'warning'
      });
    } else if (prevNight && !currNight) {
      this.world.emitRoomEvent('world:announcement', {
        text: `Dawn of Day ${this.dayNumber}! You survived the night.`,
        type: 'success'
      });
      // Grant night_survivor achievement to alive players
      for (const player of this.world.players.values()) {
        if (player.alive) {
          this.world.questSystem.unlockAchievement(player, 'night_survivor');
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
    const biomeId = this.world.generator.getBiomeAtPixel(player.x, player.y);
    if (player.currentBiome !== biomeId) {
      player.currentBiome = biomeId;
      this.world.questSystem.recordBiomeVisit(player, biomeId);
    }

    const biome = BIOMES[biomeId] || BIOMES.green_forest;
    const armorItem = player.equipment?.armor ? ITEMS[player.equipment.armor] : null;
    const tempResist = armorItem?.tempResist || 0;

    // Check nearby campfires, torches (warmth only), and roof shelter
    let nearWarmth = false;
    let nearCampfire = false;
    let underRoof = false;
    for (const b of this.world.buildingSystem.buildings.values()) {
      const def = Object.hasOwn(BUILDINGS, b.type) ? BUILDINGS[b.type] : null;
      if (!def) continue;
      const bx = b.gridX * TILE_SIZE + TILE_SIZE / 2;
      const by = b.gridY * TILE_SIZE + TILE_SIZE / 2;
      const dist = Math.hypot(player.x - bx, player.y - by);
      if ((b.type === 'campfire' || b.type === 'torch') && dist <= (def.warmthRadius || 150)) {
        nearWarmth = true;
        if (b.type === 'campfire') nearCampfire = true;
      }
      if (def.providesShelter && dist <= TILE_SIZE * 1.4) {
        underRoof = true;
      }
    }

    // Stamina drain & regen (Cruising on Mount preserves stamina for 1 km expeditions!)
    if (player.isSprinting && player.isMoving && player.stamina > 0) {
      player.stamina = Math.max(0, player.stamina - 16 * dtSec);
      if (player.stamina <= 0.5) player.isSprinting = false;
    } else {
      const baseRegen = player.hunger > 20 && player.thirst > 20 ? 14 : 6;
      const regenRate = player.mounted && player.isMoving ? baseRegen * 0.5 : baseRegen;
      player.stamina = Math.min(player.maxStamina, player.stamina + regenRate * dtSec);
    }

    // Hunger & Thirst gradual decay scaled by Difficulty (Easy / Normal / Hard / Extreme!)
    const diff = this.world.settings?.difficulty || 'normal';
    const diffMult = diff === 'easy' ? 0.72 : diff === 'hard' ? 1.32 : diff === 'extreme' ? 1.68 : 1.0;
    const exertion = player.isSprinting && player.isMoving ? 1.65 : 1.0;
    const heatThirstMult = biomeId === 'desert' ? 1.55 : 1.0;
    player.hunger = Math.max(0, player.hunger - 0.14 * exertion * diffMult * dtSec);
    player.thirst = Math.max(0, player.thirst - 0.18 * exertion * heatThirstMult * diffMult * dtSec);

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

    // Campfire gentle healing (campfires ONLY — torches grant warmth/light without free healing!)
    const campfireHeal = BUILDINGS.campfire?.healPerSec || 2.5;
    if (nearCampfire && player.hp < player.maxHp && player.hunger > 15) {
      player.hp = Math.min(player.maxHp, player.hp + campfireHeal * dtSec);
    }

    // Starvation / Dehydration damage
    if (player.hunger <= 0.1 || player.thirst <= 0.1) {
      this.world.combatSystem.applyEnvironmentDamage(player, 2.2 * dtSec, 'survival', now);
    }

    // Extreme temperature stress: warmth/roof prevents freezing; ONLY roof/armor mitigates extreme desert heat!
    if (!nearWarmth && !underRoof && player.temperature < -2) {
      const chillDmg = (Math.abs(player.temperature + 2) * 0.18) * (1 - tempResist);
      this.world.combatSystem.applyEnvironmentDamage(player, chillDmg * dtSec, 'cold', now);
    } else if (!underRoof && player.temperature > 42) {
      const heatDmg = ((player.temperature - 42) * 0.2) * (1 - tempResist);
      this.world.combatSystem.applyEnvironmentDamage(player, heatDmg * dtSec, 'heat', now);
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
      weather: this.weather
    };
  }
}

module.exports = SurvivalSystem;
