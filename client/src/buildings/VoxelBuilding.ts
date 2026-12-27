import * as THREE from 'three';
import { toWorldX, toWorldZ } from '../core/constants.ts';
import type { BuildingState } from '../core/types.ts';
import type { VoxelModels } from '../world/VoxelModels.ts';

/**
 * 3D Voxel Building & Defensive Tower entity with live turret rotation,
 * spinning crystals, flickering campfire/torch PointLights, and upgrade badge.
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
  private readonly mixer?: THREE.AnimationMixer;
  private readonly light?: THREE.PointLight;
  private readonly hpBar: THREE.Sprite;
  private readonly readyMarker: THREE.Mesh;
  private lastHpPct = -1;
  private lastHp: number;
  private phase = Math.random() * Math.PI * 2;
  private recoil = 0;
  private targetTurretYaw: number | null = null;
  private spawnProgress = 0;
  private hitShake = 0;

  constructor(models: VoxelModels, data: BuildingState) {
    this.models = models;
    this.uid = data.uid;
    this.data = data;
    this.lastHp = data.hp;

    const built = models.createBuildingMesh(data.type);
    this.visualRoot = built.root;
    this.animPart = built.animPart;
    this.animBaseY = built.animPart ? built.animPart.position.y : 0.42;
    this.turretHead = built.turretHead;
    this.mixer = built.mixer;
    this.root.add(this.visualRoot);
    this.root.add(models.createBlobShadow(data.isTower ? 1.65 : 1.32, data.isTower ? 1.65 : 1.32, 0.028));
    this.root.position.set(toWorldX(data.x), 0, toWorldZ(data.y));
    this.root.rotation.y = -((data.rotation || 0) * Math.PI) / 180;
    this.root.userData.buildingUid = data.uid;

    // Warm glowing PointLights for Campfire, Torch & Elemental Towers
    const lightSpecs: Record<string, [number, number, number]> = {
      campfire: [0xff9438, 2.2, 8.5],
      torch: [0xffb44c, 1.7, 6.8],
      fire_tower: [0xf97316, 1.4, 5.5],
      magic_tower: [0xa855f7, 1.4, 5.5],
      ice_tower: [0x38bdf8, 1.3, 5.0],
      tesla_tower: [0x60d2ff, 1.6, 5.8]
    };
    if (lightSpecs[data.type]) {
      const [col, intensity, dist] = lightSpecs[data.type];
      this.light = new THREE.PointLight(col, intensity, dist, 1.6);
      this.light.position.set(0, data.isTower ? 2.2 : 1.0, 0);
      this.root.add(this.light);
    }

    const barY = data.isTower ? 2.95 : 1.55;
    this.hpBar = models.createHpBarSprite('#38bdf8', 1);
    this.hpBar.position.set(0, barY, 0);
    this.root.add(this.hpBar);

    this.readyMarker = models.box(0.24, 0.24, 0.24, models.mat(0xef4444, 0x991b1b), 0, 0.65, 0, false);
    this.root.add(this.readyMarker);

    this.updateData(data);
  }

  updateData(data: BuildingState): void {
    if (data.hp < this.lastHp) {
      this.hitShake = 1.0;
    }
    this.lastHp = data.hp;
    this.data = data;
    this.root.rotation.y = -((data.rotation || 0) * Math.PI) / 180;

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
    if (this.turretHead) {
      const tx = toWorldX(targetServerX) - this.root.position.x;
      const tz = toWorldZ(targetServerY) - this.root.position.z;
      this.targetTurretYaw = Math.atan2(tx, tz) - this.root.rotation.y;
    }
  }

  update(dtSec: number): void {
    this.phase += dtSec * 4.5;

    // Elastic spring pop-in animation when placed/spawned
    if (this.spawnProgress < 1) {
      this.spawnProgress = Math.min(1, this.spawnProgress + dtSec * 3.8);
      const t = this.spawnProgress;
      const overshoot = 1 + Math.sin(t * Math.PI) * 0.16 * (1 - t * 0.4);
      const s = t < 1 ? Math.max(0.05, t * overshoot) : 1;
      this.visualRoot.scale.set(s, s, s);
    } else if (this.hitShake > 0) {
      // Damped impact wobble when monsters hit this building
      this.hitShake = Math.max(0, this.hitShake - dtSec * 4.5);
      const w = Math.sin(this.hitShake * Math.PI * 5) * this.hitShake;
      this.visualRoot.rotation.z = w * 0.14;
      this.visualRoot.scale.set(1 + Math.abs(w) * 0.08, 1 - Math.abs(w) * 0.08, 1 + Math.abs(w) * 0.08);
    } else if (this.visualRoot.rotation.z !== 0) {
      this.visualRoot.rotation.z = 0;
      this.visualRoot.scale.set(1, 1, 1);
    }

    // Play embedded glTF 2.0 smooth animations (flames, crystals, turret scan, crops, chest lid)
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

    // Smoothly track enemy target angle on rotating tower turrets
    if (this.turretHead && this.targetTurretYaw !== null) {
      const diff = Math.atan2(
        Math.sin(this.targetTurretYaw - this.turretHead.rotation.y),
        Math.cos(this.targetTurretYaw - this.turretHead.rotation.y)
      );
      this.turretHead.rotation.y += diff * Math.min(1, dtSec * 15);
    }

    if (this.light && (this.data.type === 'campfire' || this.data.type === 'torch' || this.data.type === 'fire_tower')) {
      const base = this.data.type === 'campfire' ? 2.2 : 1.65;
      this.light.intensity = base + Math.sin(this.phase * 3.5) * 0.35;
    }

    if (this.recoil > 0 && this.turretHead) {
      this.recoil = Math.max(0, this.recoil - dtSec * 5.5);
      const kick = Math.sin(this.recoil * Math.PI);
      this.turretHead.scale.set(1 + kick * 0.16, 1 - kick * 0.12, 1 - kick * 0.22);
    } else if (this.turretHead && this.turretHead.scale.x !== 1) {
      this.turretHead.scale.set(1, 1, 1);
    }
  }

  dispose(): void {
    const mat = this.hpBar.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.dispose();
  }
}
