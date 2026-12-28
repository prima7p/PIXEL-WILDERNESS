import * as THREE from 'three';
import { SERVER_TILE_PX } from '../core/constants.ts';
import type { BuildingDef } from '../core/types.ts';
import { TOWER_THEME_COLORS } from '../buildings/VoxelBuilding.ts';
import type { VoxelModels } from '../world/VoxelModels.ts';

/**
 * Translucent 3D Voxel Building Ghost Preview snapped to the integer voxel grid,
 * with R-key rotation, dynamic valid/invalid green/red ghost tinting,
 * and element color-coded 3D Tower Range coverage circle.
 */
export class BuildPreview3D {
  public activeType: string | null = null;
  public rotation = 0;
  public gridX = 0;
  public gridZ = 0;

  public readonly root = new THREE.Group();
  private readonly models: VoxelModels;
  private ghostGroup: THREE.Group | null = null;
  private readonly ghostMat: THREE.MeshLambertMaterial;
  private readonly tileHighlight: THREE.Mesh;
  private readonly highlightMat: THREE.MeshBasicMaterial;
  private readonly rangeRing: THREE.Mesh;
  private readonly rangeRingMat: THREE.MeshBasicMaterial;
  private readonly rangeFill: THREE.Mesh;
  private readonly rangeFillMat: THREE.MeshBasicMaterial;
  private activeAccentHex = 0x38bdf8;

  constructor(scene: THREE.Scene, models: VoxelModels) {
    this.models = models;
    this.root.visible = false;

    this.ghostMat = new THREE.MeshLambertMaterial({
      color: 0x86efac,
      emissive: 0x14532d,
      transparent: true,
      opacity: 0.58
    });

    this.highlightMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.tileHighlight = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), this.highlightMat);
    this.tileHighlight.rotation.x = -Math.PI / 2;
    this.tileHighlight.position.y = 0.04;
    this.root.add(this.tileHighlight);

    this.rangeRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.rangeRing = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.0, 48), this.rangeRingMat);
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.position.y = 0.065;
    this.rangeRing.visible = false;
    this.root.add(this.rangeRing);

    this.rangeFillMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.11,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.rangeFill = new THREE.Mesh(new THREE.CircleGeometry(0.94, 40), this.rangeFillMat);
    this.rangeFill.rotation.x = -Math.PI / 2;
    this.rangeFill.position.y = 0.055;
    this.rangeFill.visible = false;
    this.root.add(this.rangeFill);

    scene.add(this.root);
  }

  enter(buildingType: string, def?: BuildingDef): void {
    this.activeType = buildingType;
    this.rotation = 0;
    if (this.ghostGroup) {
      this.root.remove(this.ghostGroup);
    }

    const built = this.models.createBuildingMesh(buildingType);
    built.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = false;
        mesh.material = this.ghostMat;
      }
    });
    this.ghostGroup = built.root;
    this.root.add(this.ghostGroup);

    this.activeAccentHex = TOWER_THEME_COLORS[buildingType] ?? 0x38bdf8;
    if (def?.isTower && def.range) {
      const worldRadius = def.range / SERVER_TILE_PX;
      this.rangeRingMat.color.setHex(this.activeAccentHex);
      this.rangeFillMat.color.setHex(this.activeAccentHex);
      this.rangeRing.scale.set(worldRadius, worldRadius, 1);
      this.rangeFill.scale.set(worldRadius, worldRadius, 1);
      this.rangeRing.visible = true;
      this.rangeFill.visible = true;
    } else {
      this.rangeRing.visible = false;
      this.rangeFill.visible = false;
    }
    this.root.visible = true;
  }

  rotate(): void {
    if (!this.activeType || !this.ghostGroup) return;
    this.rotation = (this.rotation + 90) % 360;
    this.ghostGroup.rotation.y = -(this.rotation * Math.PI) / 180;
  }

  cancel(): void {
    this.activeType = null;
    this.root.visible = false;
  }

  update(worldX: number, worldZ: number, playerX: number, playerZ: number): void {
    if (!this.activeType) return;
    this.gridX = Math.floor(worldX);
    this.gridZ = Math.floor(worldZ);

    const cx = this.gridX + 0.5;
    const cz = this.gridZ + 0.5;
    this.root.position.set(cx, 0, cz);

    const inRange = Math.hypot(cx - playerX, cz - playerZ) <= 7.0;
    this.highlightMat.color.setHex(inRange ? 0x4ade80 : 0xef4444);
    this.ghostMat.color.setHex(inRange ? 0x86efac : 0xfca5a5);
    this.ghostMat.emissive.setHex(inRange ? 0x14532d : 0x7f1d1d);
    if (this.rangeRing.visible) {
      const col = inRange ? this.activeAccentHex : 0xef4444;
      this.rangeRingMat.color.setHex(col);
      this.rangeFillMat.color.setHex(col);
    }
  }
}
