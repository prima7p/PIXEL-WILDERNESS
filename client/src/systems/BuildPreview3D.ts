import * as THREE from 'three';
import { SERVER_TILE_PX } from '../core/constants.ts';
import type { BuildingDef } from '../core/types.ts';
import type { VoxelModels } from '../world/VoxelModels.ts';

/**
 * Translucent 3D Voxel Building Ghost Preview snapped to the integer voxel grid,
 * with R-key rotation, valid/invalid highlight tile, and 3D Tower Range circle.
 */
export class BuildPreview3D {
  public activeType: string | null = null;
  public rotation = 0;
  public gridX = 0;
  public gridZ = 0;

  public readonly root = new THREE.Group();
  private readonly models: VoxelModels;
  private ghostGroup: THREE.Group | null = null;
  private readonly tileHighlight: THREE.Mesh;
  private readonly highlightMat: THREE.MeshBasicMaterial;
  private readonly rangeRing: THREE.Mesh;

  constructor(scene: THREE.Scene, models: VoxelModels) {
    this.models = models;
    this.root.visible = false;

    this.highlightMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide
    });
    this.tileHighlight = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), this.highlightMat);
    this.tileHighlight.rotation.x = -Math.PI / 2;
    this.tileHighlight.position.y = 0.04;
    this.root.add(this.tileHighlight);

    this.rangeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.0, 48),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.position.y = 0.06;
    this.rangeRing.visible = false;
    this.root.add(this.rangeRing);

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
        mesh.material = new THREE.MeshLambertMaterial({
          color: 0x86efac,
          transparent: true,
          opacity: 0.55
        });
      }
    });
    this.ghostGroup = built.root;
    this.root.add(this.ghostGroup);

    if (def?.isTower && def.range) {
      const worldRadius = def.range / SERVER_TILE_PX;
      this.rangeRing.scale.set(worldRadius, worldRadius, 1);
      this.rangeRing.visible = true;
    } else {
      this.rangeRing.visible = false;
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
  }
}
