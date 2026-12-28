import * as THREE from 'three';
import { toWorldX, toWorldZ } from '../core/constants.ts';
import type { BuildingState } from '../core/types.ts';
import type { VisualThemeMode } from '../world/LightingController.ts';
import type { VoxelModels } from '../world/VoxelModels.ts';

/** Elemental / Tier ground accent colors for all 6 Hybrid Wilderness -> Medieval Arcane Towers. */
export const TOWER_THEME_COLORS: Record<string, number> = {
  archer_tower: 0x4ade80, // Tier 1 Wilderness Emerald-Gold
  cannon_tower: 0xf59e0b, // Tier 2 Medieval Bronze-Amber
  fire_tower: 0xf97316,   // Tier 2 Forged Flame Orange
  magic_tower: 0xc084fc,  // Tier 3 Arcane Amethyst Violet
  ice_tower: 0x38bdf8,    // Tier 3 Glacial Frost Sky
  tesla_tower: 0x22d3ee   // Tier 3 Aether-Copper Cyan
};

// Shared static base geometries + lazy Lv.2-10 evolution geometries (zero cold-start & zero leak!)
const SHARED_TIER_RING_GEO = new THREE.RingGeometry(0.54, 0.65, 16);
const SHARED_LEVEL_RING_GEO = new THREE.RingGeometry(0.68, 0.76, 16);
const SHARED_OVERCHARGE_RING_GEO = new THREE.RingGeometry(0.79, 0.85, 8);

interface EvoGeoSet {
  plate: THREE.BoxGeometry;
  pillar: THREE.BoxGeometry;
  banner: THREE.BoxGeometry;
  collar: THREE.BoxGeometry;
  plinth: THREE.BoxGeometry;
  wing: THREE.BoxGeometry;
  mantlet: THREE.BoxGeometry;
  mortar: THREE.CylinderGeometry;
  spike: THREE.ConeGeometry;
  orb: THREE.OctahedronGeometry;
  gem: THREE.OctahedronGeometry;
  halo: THREE.TorusGeometry;
  crown: THREE.TorusGeometry;
  apex: THREE.TorusGeometry;
}
let _evoGeos: EvoGeoSet | null = null;
function getEvoGeos(): EvoGeoSet {
  if (!_evoGeos) {
    _evoGeos = {
      plate: new THREE.BoxGeometry(0.24, 0.30, 0.24),
      pillar: new THREE.BoxGeometry(0.16, 1.42, 0.16),
      banner: new THREE.BoxGeometry(0.05, 0.50, 0.28),
      collar: new THREE.BoxGeometry(0.92, 0.12, 0.92),
      plinth: new THREE.BoxGeometry(1.18, 0.12, 1.18),
      wing: new THREE.BoxGeometry(0.32, 0.12, 0.56),
      mantlet: new THREE.BoxGeometry(0.58, 0.32, 0.12),
      mortar: new THREE.CylinderGeometry(0.10, 0.13, 0.54, 6),
      spike: new THREE.ConeGeometry(0.11, 0.42, 5),
      orb: new THREE.OctahedronGeometry(0.14, 0),
      gem: new THREE.OctahedronGeometry(0.11, 0),
      halo: new THREE.TorusGeometry(0.46, 0.045, 6, 14),
      crown: new THREE.TorusGeometry(0.30, 0.055, 6, 10),
      apex: new THREE.TorusGeometry(0.54, 0.042, 6, 16)
    };
  }
  return _evoGeos;
}

/** Returns visual evolution tier (1..5) for Tower levels 1..10. */
export function getTowerVisualTier(level: number): number {
  if (level >= 9) return 5; // Tier V: Mythic Apex
  if (level >= 7) return 4; // Tier IV: Masterwork
  if (level >= 5) return 3; // Tier III: Citadel (Evolution #1)
  if (level >= 3) return 2; // Tier II: Bastion
  return 1;                 // Tier I: Frontier
}

/**
 * 3D Voxel Building & Defensive Tower entity with live turret rotation,
 * modular 5-tier Lv.1-10 visual evolution attachments, barrel recoil + muzzle pulse,
 * orbiting rune orbs, Sovereign Crown & Apex Starlight Halo, and Classic/Neon/Obsidian auras.
 */
export class VoxelBuilding {
  public readonly uid: string;
  public data: BuildingState;
  public readonly root = new THREE.Group();
  private readonly visualRoot: THREE.Group;
  private readonly models: VoxelModels;
  private readonly animPart?: THREE.Object3D;
  private readonly animBaseY: number;
  private readonly turretHead?: THREE.Object3D;
  private readonly turretBaseY: number;
  private readonly mixer?: THREE.AnimationMixer;
  private readonly light?: THREE.PointLight;
  private readonly baseLightColor: number = 0xff9438;
  private readonly baseLightIntensity: number = 1.5;
  private readonly tierRing?: THREE.Mesh;
  private readonly tierRingMat?: THREE.MeshBasicMaterial;
  private readonly levelRing?: THREE.Mesh;
  private readonly levelRingMat?: THREE.MeshBasicMaterial;
  private readonly overchargeRing?: THREE.Mesh;
  private readonly overchargeRingMat?: THREE.MeshBasicMaterial;
  private readonly evoGroup = new THREE.Group();
  private evoOrbitGroup: THREE.Group | null = null;
  private evoCrownGroup: THREE.Group | null = null;
  private builtEvoLevel = -1;
  private readonly hpBar: THREE.Sprite;
  private readonly readyMarker: THREE.Mesh;
  private lastHpPct = -1;
  private lastHp: number;
  private baseScale = 1.0;
  private phase = Math.random() * Math.PI * 2;
  private recoil = 0;
  private fireFlash = 0;
  private targetTurretYaw: number | null = null;
  private spawnProgress = 0;
  private hitShake = 0;
  private themeMode: VisualThemeMode = 'classic';

  constructor(models: VoxelModels, data: BuildingState, theme: VisualThemeMode = 'classic') {
    this.models = models;
    this.uid = data.uid;
    this.data = data;
    this.lastHp = data.hp;
    this.themeMode = theme;

    const built = models.createBuildingMesh(data.type);
    this.visualRoot = built.root;
    this.animPart = built.animPart;
    this.animBaseY = built.animPart ? built.animPart.position.y : 0.42;
    this.turretHead = built.turretHead;
    this.turretBaseY = built.turretHead ? built.turretHead.position.y : 1.76;
    this.mixer = built.mixer;
    this.visualRoot.add(this.evoGroup);
    this.root.add(this.visualRoot);
    this.root.add(models.createBlobShadow(data.isTower ? 1.65 : 1.32, data.isTower ? 1.65 : 1.32, 0.028));
    this.root.position.set(toWorldX(data.x), 0, toWorldZ(data.y));
    this.root.rotation.y = -((data.rotation || 0) * Math.PI) / 180;
    this.root.userData.buildingUid = data.uid;

    // Warm glowing PointLights for Campfire, Torch & all 6 Defensive Towers
    const lightSpecs: Record<string, [number, number, number]> = {
      campfire: [0xff9438, 2.2, 8.5],
      torch: [0xffb44c, 1.7, 6.8],
      archer_tower: [0xfde047, 0.85, 4.4],
      cannon_tower: [0xf59e0b, 1.0, 4.8],
      fire_tower: [0xf97316, 1.55, 6.0],
      magic_tower: [0xa855f7, 1.45, 5.8],
      ice_tower: [0x38bdf8, 1.35, 5.4],
      tesla_tower: [0x22d3ee, 1.65, 6.2]
    };
    if (lightSpecs[data.type]) {
      const [col, intensity, dist] = lightSpecs[data.type];
      this.baseLightColor = col;
      this.baseLightIntensity = intensity;
      this.light = new THREE.PointLight(col, intensity, dist, 1.6);
      this.light.position.set(0, data.isTower ? 2.35 : 1.0, 0);
      this.root.add(this.light);
    }

    // Crisp Elemental Pedestal Ring + Tier Level Ring + Lv.8+ Overcharged Octagon Ring
    if (data.isTower) {
      const accentHex = TOWER_THEME_COLORS[data.type] ?? 0xfbbf24;
      this.tierRingMat = new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      this.tierRing = new THREE.Mesh(SHARED_TIER_RING_GEO, this.tierRingMat);
      this.tierRing.rotation.x = -Math.PI / 2;
      this.tierRing.position.y = 0.04;
      this.root.add(this.tierRing);

      this.levelRingMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      this.levelRing = new THREE.Mesh(SHARED_LEVEL_RING_GEO, this.levelRingMat);
      this.levelRing.rotation.x = -Math.PI / 2;
      this.levelRing.position.y = 0.045;
      this.levelRing.visible = false;
      this.root.add(this.levelRing);

      this.overchargeRingMat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.76,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      this.overchargeRing = new THREE.Mesh(SHARED_OVERCHARGE_RING_GEO, this.overchargeRingMat);
      this.overchargeRing.rotation.x = -Math.PI / 2;
      this.overchargeRing.position.y = 0.05;
      this.overchargeRing.visible = false;
      this.root.add(this.overchargeRing);
    }

    const barY = data.isTower ? 3.35 : 1.58;
    this.hpBar = models.createHpBarSprite('#38bdf8', 1);
    this.hpBar.position.set(0, barY, 0);
    this.root.add(this.hpBar);

    this.readyMarker = models.box(0.24, 0.24, 0.24, models.mat(0xef4444, 0x991b1b), 0, 0.65, 0, false);
    this.root.add(this.readyMarker);

    this.updateData(data);
    this.setThemeMode(theme);
  }

  /** Rebuilds lightweight modular Lv.1-10 3D evolution parts using shared geometries (0 memory leaks!). */
  private _rebuildEvolutionVisuals(lvl: number): void {
    this.builtEvoLevel = lvl;
    this.evoGroup.clear();
    this.evoOrbitGroup = null;
    this.evoCrownGroup = null;
    if (!this.data.isTower || lvl < 2) return;

    const G = getEvoGeos();
    const accentHex = TOWER_THEME_COLORS[this.data.type] ?? 0xfbbf24;
    const ironMat = this.models.mat(0x64748b);
    const bronzeMat = this.models.mat(0xb45309);
    const goldMat = this.models.mat(0xfbbf24, 0x78350f);
    const obsidianMat = this.models.mat(0x1f192b);
    const bannerMat = this.models.mat(accentHex, 0x111827);
    const glowMat = this.models.mat(accentHex, accentHex);
    const mythicMat = this.models.mat(0xfde047, 0xe879f9);

    const addPart = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, parent: THREE.Object3D = this.evoGroup) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      parent.add(m);
      return m;
    };

    // Lv.2+ (Tier I Reinforced): 4 corner pedestal iron/bronze brace plates
    const braceMat = lvl >= 4 ? bronzeMat : ironMat;
    for (const [cx, cz] of [[-0.48, -0.48], [0.48, -0.48], [-0.48, 0.48], [0.48, 0.48]]) {
      addPart(G.plate, braceMat, cx, 0.22, cz);
    }

    // Lv.3+ (Tier II Bastion): 4 vertical bastion pillars + twin side elemental banners
    if (lvl >= 3) {
      const pilMat = lvl >= 7 ? obsidianMat : ironMat;
      for (const [px, pz] of [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]]) {
        addPart(G.pillar, pilMat, px, 0.88, pz);
      }
      addPart(G.banner, bannerMat, -0.53, 1.32, 0);
      addPart(G.banner, bannerMat, 0.53, 1.32, 0);
    }

    // Lv.4+ (Tier II Gilded): Ornate golden collar trim band around tower waist
    if (lvl >= 4) {
      addPart(G.collar, goldMat, 0, 1.48, 0);
    }

    // Lv.5+ (Tier III Citadel — Evolution Milestone #1!): Distinct architectural evolution per tower!
    if (lvl >= 5) {
      if (this.data.type === 'archer_tower') {
        // Twin Repeater Watchtower: golden flared wing arms + sovereign roof crest
        addPart(G.wing, goldMat, -0.52, 1.88, 0, 0, 0, 0.28);
        addPart(G.wing, goldMat, 0.52, 1.88, 0, 0, 0, -0.28);
        addPart(G.spike, goldMat, 0, 3.08, 0);
      } else if (this.data.type === 'cannon_tower') {
        // Double-Barrel Siege Bastion: dual side bronze mortars + front armored mantlet
        addPart(G.mortar, bronzeMat, -0.44, 2.02, 0.14, 0.35, 0, 0.16);
        addPart(G.mortar, bronzeMat, 0.44, 2.02, 0.14, 0.35, 0, -0.16);
        addPart(G.mantlet, goldMat, 0, 1.92, 0.52);
      } else if (this.data.type === 'fire_tower') {
        // Inferno Twin-Brazier: 4 elevated corner glowing flame braziers
        for (const [fx, fz] of [[-0.50, -0.50], [0.50, -0.50], [-0.50, 0.50], [0.50, 0.50]]) {
          addPart(G.orb, glowMat, fx, 2.08, fz);
        }
      } else if (this.data.type === 'magic_tower') {
        // Twin-Halo Archspire: second angled golden arcane halo ring
        addPart(G.halo, goldMat, 0, 2.34, 0, Math.PI / 3, 0, Math.PI / 6);
      } else if (this.data.type === 'ice_tower') {
        // Frostcrown Citadel: outer ring of 6 sharp glacial spikes
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          addPart(G.spike, glowMat, Math.cos(a) * 0.52, 1.86, Math.sin(a) * 0.52, Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
        }
      } else if (this.data.type === 'tesla_tower') {
        // High-Voltage Aether Spire: 4th copper coil + twin outer arc collector spikes
        addPart(G.halo, bronzeMat, 0, 2.50, 0, Math.PI / 2, 0, 0);
        addPart(G.spike, glowMat, -0.46, 2.12, 0);
        addPart(G.spike, glowMat, 0.46, 2.12, 0);
      }
    }

    // Lv.6+ (Tier III Runic Citadel): 4 glowing elemental corner crystals on pedestal
    if (lvl >= 6) {
      for (const [gx, gz] of [[-0.48, -0.48], [0.48, -0.48], [-0.48, 0.48], [0.48, 0.48]]) {
        addPart(G.gem, glowMat, gx, 0.46, gz);
      }
    }

    // Lv.7+ (Tier IV Masterwork): Obsidian-gold master plinth + 3 orbiting elemental orbs!
    if (lvl >= 7) {
      addPart(G.plinth, obsidianMat, 0, 0.06, 0);
      const orbGrp = new THREE.Group();
      orbGrp.position.set(0, 2.66, 0);
      const orbCount = lvl >= 9 ? 4 : 3;
      const orbMat = lvl >= 10 ? mythicMat : glowMat;
      for (let i = 0; i < orbCount; i++) {
        const a = (i / orbCount) * Math.PI * 2;
        addPart(G.orb, orbMat, Math.cos(a) * 0.64, 0, Math.sin(a) * 0.64, 0, a, 0, orbGrp);
      }
      this.evoGroup.add(orbGrp);
      this.evoOrbitGroup = orbGrp;
    }

    // Lv.9+ (Tier V Royal Sovereign) & Lv.10 (MYTHIC APEX PARAGON!): Floating Sovereign Crown + Apex Halo!
    if (lvl >= 9) {
      const crownGrp = new THREE.Group();
      crownGrp.position.set(0, 3.22, 0);
      addPart(G.crown, goldMat, 0, 0, 0, Math.PI / 2, 0, 0, crownGrp);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        addPart(G.gem, lvl >= 10 ? mythicMat : glowMat, Math.cos(a) * 0.30, 0.14, Math.sin(a) * 0.30, 0, 0, 0, crownGrp);
      }
      if (lvl >= 10) {
        // Twin crossed Mythic Apex Starlight Halos!
        addPart(G.apex, mythicMat, 0, 0.06, 0, Math.PI / 3, 0, 0, crownGrp);
        addPart(G.apex, goldMat, 0, 0.06, 0, -Math.PI / 3, Math.PI / 2, 0, crownGrp);
      }
      this.evoGroup.add(crownGrp);
      this.evoCrownGroup = crownGrp;
    }
  }

  /** Shifts tower pedestal rings & arcane lights to match Classic Medieval / Neon Cyber-Arcane / Obsidian Raid! */
  setThemeMode(theme: VisualThemeMode): void {
    this.themeMode = theme;
    const classicAccent = TOWER_THEME_COLORS[this.data.type] ?? this.baseLightColor;

    if (this.tierRingMat) {
      if (theme === 'neon') {
        const isMagic = this.data.type === 'magic_tower' || this.data.type === 'fire_tower';
        this.tierRingMat.color.setHex(isMagic ? 0xe879f9 : 0x22d3ee);
        this.tierRingMat.opacity = 0.72;
      } else if (theme === 'obsidian') {
        const isCold = this.data.type === 'ice_tower' || this.data.type === 'tesla_tower';
        this.tierRingMat.color.setHex(isCold ? 0xa855f7 : 0xf97316);
        this.tierRingMat.opacity = 0.64;
      } else {
        this.tierRingMat.color.setHex(classicAccent);
        this.tierRingMat.opacity = 0.48;
      }
    }

    if (this.light) {
      if (theme === 'neon' && this.data.isTower) {
        const isMagic = this.data.type === 'magic_tower' || this.data.type === 'fire_tower';
        this.light.color.setHex(isMagic ? 0xe879f9 : 0x22d3ee);
      } else if (theme === 'obsidian' && this.data.isTower) {
        const isCold = this.data.type === 'ice_tower' || this.data.type === 'tesla_tower';
        this.light.color.setHex(isCold ? 0xc084fc : 0xfb923c);
      } else {
        this.light.color.setHex(this.baseLightColor);
      }
    }
  }

  updateData(data: BuildingState): void {
    if (data.hp < this.lastHp) {
      this.hitShake = 1.0;
    }
    this.lastHp = data.hp;
    this.data = data;
    this.root.rotation.y = -((data.rotation || 0) * Math.PI) / 180;

    // 5-Tier Lv.1-10 Visual Grandeur Scaling, Tier Crown Ring & Modular 3D Evolution Parts!
    const lvl = Math.max(1, data.level || 1);
    const tier = getTowerVisualTier(lvl);
    this.baseScale = data.isTower ? 1 + Math.min(0.22, (lvl - 1) * 0.024) : 1.0;

    if (lvl !== this.builtEvoLevel) {
      this._rebuildEvolutionVisuals(lvl);
      // Replay elastic pop-in celebration on live upgrade!
      if (this.spawnProgress >= 1 && lvl > 1) {
        this.spawnProgress = 0.55;
      }
    }
    if (this.spawnProgress >= 1 && this.hitShake <= 0) {
      this.visualRoot.scale.setScalar(this.baseScale);
    }

    if (this.levelRing && this.levelRingMat) {
      this.levelRing.visible = lvl >= 2;
      if (tier === 5) this.levelRingMat.color.setHex(lvl >= 10 ? 0xfde047 : 0xe879f9); // Tier V Mythic Apex
      else if (tier === 4) this.levelRingMat.color.setHex(0xa855f7);                  // Tier IV Masterwork
      else if (tier === 3) this.levelRingMat.color.setHex(0x34d399);                  // Tier III Citadel
      else if (tier === 2) this.levelRingMat.color.setHex(0xfbbf24);                  // Tier II Bastion
      else this.levelRingMat.color.setHex(0xd97706);                                  // Tier I Reinforced
    }
    if (this.overchargeRing && this.overchargeRingMat) {
      this.overchargeRing.visible = lvl >= 8;
      this.overchargeRingMat.color.setHex(lvl >= 10 ? 0xfde047 : lvl >= 9 ? 0xe879f9 : 0x38bdf8);
    }

    const ratio = Math.max(0, Math.min(1, data.hp / Math.max(1, data.maxHp)));
    const damaged = ratio < 0.99;
    this.hpBar.visible = damaged;
    const pct = Math.round(ratio * 100);
    if (damaged && pct !== this.lastHpPct) {
      this.lastHpPct = pct;
      this.models.updateHpBarSprite(this.hpBar, '#38bdf8', ratio);
    }

    this.readyMarker.visible = Boolean(data.type === 'farm_plot' && data.state?.ready);
  }

  aimAndFireAt(targetServerX: number, targetServerY: number): void {
    this.recoil = 1.0;
    this.fireFlash = 1.0;
    if (this.turretHead) {
      const tx = toWorldX(targetServerX) - this.root.position.x;
      const tz = toWorldZ(targetServerY) - this.root.position.z;
      this.targetTurretYaw = Math.atan2(tx, tz) - this.root.rotation.y;
    }
  }

  update(dtSec: number): void {
    this.phase += dtSec * 4.5;

    // Elastic spring pop-in animation when placed/upgraded
    if (this.spawnProgress < 1) {
      this.spawnProgress = Math.min(1, this.spawnProgress + dtSec * 3.8);
      const t = this.spawnProgress;
      const overshoot = 1 + Math.sin(t * Math.PI) * 0.16 * (1 - t * 0.4);
      const s = (t < 1 ? Math.max(0.05, t * overshoot) : 1) * this.baseScale;
      this.visualRoot.scale.set(s, s, s);
    } else if (this.hitShake > 0) {
      // Damped impact wobble when monsters hit this building
      this.hitShake = Math.max(0, this.hitShake - dtSec * 4.5);
      const w = Math.sin(this.hitShake * Math.PI * 5) * this.hitShake;
      this.visualRoot.rotation.z = w * 0.14;
      this.visualRoot.scale.set(
        this.baseScale * (1 + Math.abs(w) * 0.08),
        this.baseScale * (1 - Math.abs(w) * 0.08),
        this.baseScale * (1 + Math.abs(w) * 0.08)
      );
    } else if (this.visualRoot.rotation.z !== 0) {
      this.visualRoot.rotation.z = 0;
      this.visualRoot.scale.setScalar(this.baseScale);
    }

    // Play embedded glTF 2.0 smooth animations (flames, crystals, turret scan, banners, crops, chest lid)
    if (this.mixer) {
      this.mixer.update(dtSec);
    } else if (this.animPart) {
      if (this.data.type === 'magic_tower' || this.data.type === 'ice_tower') {
        this.animPart.rotation.y += dtSec * 2.2;
        this.animPart.position.y = this.animBaseY + Math.sin(this.phase) * 0.1;
      } else if (this.data.type === 'campfire' || this.data.type === 'torch' || this.data.type === 'fire_tower') {
        const s = 0.92 + Math.sin(this.phase * 3.1) * 0.14;
        this.animPart.scale.set(1, s, 1);
      } else if (this.data.type === 'tesla_tower') {
        const s = 0.9 + Math.abs(Math.sin(this.phase * 4)) * 0.22;
        this.animPart.scale.set(s, s, s);
      }
    }

    // Animate Lv.7+ Orbiting Elemental Orbs, Lv.8+ Overcharged Ring & Lv.9-10 Sovereign Crown/Apex Halo!
    if (this.evoOrbitGroup) {
      this.evoOrbitGroup.rotation.y += dtSec * (this.builtEvoLevel >= 10 ? 2.4 : 1.65);
      this.evoOrbitGroup.position.y = 2.66 + Math.sin(this.phase * 0.85) * 0.09;
    }
    if (this.evoCrownGroup) {
      this.evoCrownGroup.rotation.y -= dtSec * (this.builtEvoLevel >= 10 ? 1.8 : 1.15);
      this.evoCrownGroup.position.y = 3.22 + Math.sin(this.phase * 0.7) * 0.08;
    }
    if (this.overchargeRing && this.overchargeRing.visible) {
      this.overchargeRing.rotation.z += dtSec * 1.1;
    }

    // Smoothly track enemy target angle on rotating tower turrets (Ballista & Siege Cannon)
    if (this.turretHead && this.targetTurretYaw !== null) {
      const diff = Math.atan2(
        Math.sin(this.targetTurretYaw - this.turretHead.rotation.y),
        Math.cos(this.targetTurretYaw - this.turretHead.rotation.y)
      );
      this.turretHead.rotation.y += diff * Math.min(1, dtSec * 16);
    }

    // Muzzle flash light flare + tier brilliance + warm flickering flames
    if (this.fireFlash > 0) {
      this.fireFlash = Math.max(0, this.fireFlash - dtSec * 6.5);
    }
    if (this.light) {
      const lvlBoost = this.data.isTower ? 1 + Math.max(0, (this.data.level || 1) - 1) * 0.07 : 1.0;
      const themeBoost = this.themeMode === 'neon' && this.data.isTower ? 1.35 : 1.0;
      const flicker =
        this.data.type === 'campfire' || this.data.type === 'torch' || this.data.type === 'fire_tower'
          ? Math.sin(this.phase * 3.5) * 0.35
          : this.data.isTower
          ? Math.sin(this.phase * 1.8) * 0.15
          : 0;
      this.light.intensity = this.baseLightIntensity * lvlBoost * themeBoost + flicker + this.fireFlash * 2.4;
    }

    // Tactile tower turret recoil squash & vertical pop on shot fired!
    if (this.recoil > 0 && this.turretHead) {
      this.recoil = Math.max(0, this.recoil - dtSec * 5.8);
      const kick = Math.sin(this.recoil * Math.PI);
      this.turretHead.scale.set(1 + kick * 0.18, 1 - kick * 0.13, 1 - kick * 0.26);
      this.turretHead.position.y = this.turretBaseY + kick * 0.06;
    } else if (this.turretHead && (this.turretHead.scale.x !== 1 || this.turretHead.position.y !== this.turretBaseY)) {
      this.turretHead.scale.set(1, 1, 1);
      this.turretHead.position.y = this.turretBaseY;
    }

    // Gentle pedestal aura pulse when firing or in Neon mode
    if (this.tierRing) {
      const p = 1 + this.fireFlash * 0.18 + (this.themeMode === 'neon' ? Math.sin(this.phase * 1.5) * 0.04 : 0);
      this.tierRing.scale.set(p, p, 1);
    }
  }

  dispose(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.mixer.getRoot());
    }
    const mat = this.hpBar.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.dispose();
    this.tierRingMat?.dispose();
    this.levelRingMat?.dispose();
    this.overchargeRingMat?.dispose();
  }
}
