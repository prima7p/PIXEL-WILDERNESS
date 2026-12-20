import * as THREE from 'three';
import { CHUNK_TILES } from '../core/constants.ts';
import type { ChunkData } from '../core/types.ts';
import type { TextureFactory } from '../core/TextureFactory.ts';

/**
 * 3D Voxel Chunk Manager using THREE.InstancedMesh per tile type per chunk.
 * Renders 16x16 voxel blocks + elevated Dungeon Walls + recessed lakes/swamps +
 * instanced voxel grass/flower tufts with frustum culling and clean memory disposal.
 */
export class ChunkManager {
  private readonly scene: THREE.Scene;
  private readonly textures: TextureFactory;
  private readonly chunks = new Map<string, THREE.Group>();
  private readonly unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly wallBoxGeo = new THREE.BoxGeometry(1, 2.2, 1);
  private readonly tuftGeo = new THREE.BoxGeometry(0.16, 0.22, 0.16);
  private readonly flowerMat = new THREE.MeshLambertMaterial({ color: 0xfde047 });
  private readonly grassTuftMat = new THREE.MeshLambertMaterial({ color: 0x3b8c3c });

  constructor(scene: THREE.Scene, textures: TextureFactory) {
    this.scene = scene;
    this.textures = textures;
  }

  addChunk(chunk: ChunkData): void {
    const key = `${chunk.chunkX},${chunk.chunkY}`;
    if (this.chunks.has(key)) return;

    const group = new THREE.Group();
    group.name = `chunk_${key}`;

    // Bucket tiles by tileId for ultra-fast InstancedMesh rendering!
    const buckets = new Map<number, Array<{ x: number; z: number }>>();
    const tufts: Array<{ x: number; z: number }> = [];
    const flowers: Array<{ x: number; z: number }> = [];

    const startX = chunk.chunkX * CHUNK_TILES;
    const startZ = chunk.chunkY * CHUNK_TILES;

    for (let lz = 0; lz < CHUNK_TILES; lz++) {
      for (let lx = 0; lx < CHUNK_TILES; lx++) {
        const tileId = chunk.tiles[lz * CHUNK_TILES + lx] ?? 0;
        const wx = startX + lx + 0.5;
        const wz = startZ + lz + 0.5;

        let arr = buckets.get(tileId);
        if (!arr) {
          arr = [];
          buckets.set(tileId, arr);
        }
        arr.push({ x: wx, z: wz });

        // Deterministic decorative voxel grass tufts & tiny yellow flowers on Green Forest grass
        if (tileId === 0) {
          const h = Math.abs(Math.imul(startX + lx, 374761393) ^ Math.imul(startZ + lz, 668265263)) % 20;
          if (h === 1 || h === 2) tufts.push({ x: wx + 0.18, z: wz - 0.16 });
          if (h === 3) flowers.push({ x: wx - 0.2, z: wz + 0.15 });
        }
      }
    }

    const dummy = new THREE.Object3D();

    for (const [tileId, positions] of buckets.entries()) {
      const isWall = tileId === 10;
      const isWater = tileId === 2 || tileId === 4 || tileId === 8;
      const geo = isWall ? this.wallBoxGeo : this.unitBoxGeo;
      const mat = this.textures.getVoxelMaterial(`tile_${tileId}`);

      const inst = new THREE.InstancedMesh(geo, mat, positions.length);
      inst.receiveShadow = true;
      inst.castShadow = isWall;
      inst.frustumCulled = true;

      for (let i = 0; i < positions.length; i++) {
        const { x, z } = positions[i];
        const y = isWall ? 0.6 : isWater ? -0.68 : -0.5;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }

    // Instanced 3D voxel grass tufts
    if (tufts.length > 0) {
      const tuftMesh = new THREE.InstancedMesh(this.tuftGeo, this.grassTuftMat, tufts.length);
      for (let i = 0; i < tufts.length; i++) {
        dummy.position.set(tufts[i].x, 0.1, tufts[i].z);
        dummy.rotation.set(0, (i % 4) * 0.4, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tuftMesh.setMatrixAt(i, dummy.matrix);
      }
      tuftMesh.instanceMatrix.needsUpdate = true;
      tuftMesh.computeBoundingSphere();
      group.add(tuftMesh);
    }

    // Instanced tiny 3D voxel wildflowers
    if (flowers.length > 0) {
      const flowerMesh = new THREE.InstancedMesh(this.tuftGeo, this.flowerMat, flowers.length);
      for (let i = 0; i < flowers.length; i++) {
        dummy.position.set(flowers[i].x, 0.12, flowers[i].z);
        dummy.rotation.set(0, 0.3, 0);
        dummy.scale.set(0.9, 0.9, 0.9);
        dummy.updateMatrix();
        flowerMesh.setMatrixAt(i, dummy.matrix);
      }
      flowerMesh.instanceMatrix.needsUpdate = true;
      flowerMesh.computeBoundingSphere();
      group.add(flowerMesh);
    }

    this.scene.add(group);
    this.chunks.set(key, group);
  }

  clearAll(): void {
    for (const group of this.chunks.values()) {
      this.scene.remove(group);
      group.traverse((obj) => {
        if ((obj as THREE.InstancedMesh).isInstancedMesh) {
          (obj as THREE.InstancedMesh).dispose();
        }
      });
    }
    this.chunks.clear();
  }
}
