import * as THREE from 'three';
import { CHUNK_TILES } from '../core/constants.ts';
import type { ChunkData } from '../core/types.ts';
import type { TextureFactory } from '../core/TextureFactory.ts';

/**
 * 128-Bit HD Voxel Chunk Manager using THREE.InstancedMesh per tile & prop type.
 * Renders:
 * - 128x128 PBR relief terrain with anti-repetition organic tint & rotation variance
 * - 3-Layer Shoreline Foam strips automatically hugging water-to-land borders
 * - Environmental storytelling landmarks: glowing roadside wooden lanterns along stone roads,
 *   bioluminescent swamp mushrooms, glacial frost crystals, and multi-tone grass & wildflowers.
 */
export class ChunkManager {
  private readonly scene: THREE.Scene;
  private readonly textures: TextureFactory;
  private readonly chunks = new Map<string, THREE.Group>();
  private readonly chunkTiles = new Map<string, number[]>();
  private clock = 0;

  private readonly unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly wallBoxGeo = new THREE.BoxGeometry(1, 2.2, 1);
  private readonly tuftGeo = new THREE.BoxGeometry(0.15, 0.24, 0.15);
  private readonly foamStripGeo = new THREE.BoxGeometry(0.98, 0.04, 0.14);
  private readonly postGeo = new THREE.BoxGeometry(0.14, 1.35, 0.14);
  private readonly lampGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  private readonly crystalGeo = new THREE.OctahedronGeometry(0.18, 0);

  private readonly grassTuftMat = new THREE.MeshStandardMaterial({ color: 0x4ca647, roughness: 0.9 });
  private readonly flowerMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.85 });
  private readonly foamMat = new THREE.MeshBasicMaterial({ color: 0xdff8ff, transparent: true, opacity: 0.62 });
  private readonly poisonFoamMat = new THREE.MeshBasicMaterial({ color: 0xd9f99d, transparent: true, opacity: 0.58 });
  private readonly postMat = new THREE.MeshStandardMaterial({ color: 0x5c381c, roughness: 0.9 });
  private readonly lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.4
  });
  private readonly swampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xbef264,
    emissive: 0x84cc16,
    emissiveIntensity: 1.2,
    roughness: 0.5
  });
  private readonly frostCrystalMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.15
  });

  constructor(scene: THREE.Scene, textures: TextureFactory) {
    this.scene = scene;
    this.textures = textures;
  }

  private _tileHash(x: number, z: number): number {
    let n = Math.imul(x + 37, 374761393) ^ Math.imul(z + 17, 668265263);
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) % 1000;
  }

  addChunk(chunk: ChunkData): void {
    const key = `${chunk.chunkX},${chunk.chunkY}`;
    if (this.chunks.has(key)) return;

    const group = new THREE.Group();
    group.name = `chunk_${key}`;

    const buckets = new Map<number, Array<{ x: number; z: number; gx: number; gz: number }>>();
    const tufts: Array<{ x: number; z: number; h: number }> = [];
    const flowers: Array<{ x: number; z: number; h: number }> = [];
    const waterFoams: Array<{ x: number; z: number; rotY: number }> = [];
    const poisonFoams: Array<{ x: number; z: number; rotY: number }> = [];
    const roadLanterns: Array<{ x: number; z: number }> = [];
    const swampMushrooms: Array<{ x: number; z: number; s: number }> = [];
    const frostShards: Array<{ x: number; z: number; s: number }> = [];

    const startX = chunk.chunkX * CHUNK_TILES;
    const startZ = chunk.chunkY * CHUNK_TILES;

    const tileAt = (lx: number, lz: number): number => {
      if (lx < 0 || lz < 0 || lx >= CHUNK_TILES || lz >= CHUNK_TILES) return -1;
      return chunk.tiles[lz * CHUNK_TILES + lx] ?? 0;
    };
    const isLiquid = (id: number): boolean => id === 2 || id === 4 || id === 8;

    for (let lz = 0; lz < CHUNK_TILES; lz++) {
      for (let lx = 0; lx < CHUNK_TILES; lx++) {
        const tileId = chunk.tiles[lz * CHUNK_TILES + lx] ?? 0;
        const gx = startX + lx;
        const gz = startZ + lz;
        const wx = gx + 0.5;
        const wz = gz + 0.5;
        const h = this._tileHash(gx, gz);

        let arr = buckets.get(tileId);
        if (!arr) {
          arr = [];
          buckets.set(tileId, arr);
        }
        arr.push({ x: wx, z: wz, gx, gz });

        // 3-Layer Shoreline Foam detection where water meets solid land
        if (isLiquid(tileId)) {
          const target = tileId === 8 ? poisonFoams : waterFoams;
          const dirs: Array<[number, number, number, number, number]> = [
            [0, -1, 0, -0.43, 0],
            [0, 1, 0, 0.43, 0],
            [-1, 0, -0.43, 0, Math.PI / 2],
            [1, 0, 0.43, 0, Math.PI / 2]
          ];
          for (const [dx, dz, ox, oz, rotY] of dirs) {
            const nb = tileAt(lx + dx, lz + dz);
            if (nb !== -1 && !isLiquid(nb)) {
              target.push({ x: wx + ox, z: wz + oz, rotY });
            }
          }
        }

        // Lush Meadow Grass tufts & multi-colored tiny wildflowers
        if (tileId === 0) {
          if (h % 14 === 1 || h % 14 === 2) tufts.push({ x: wx + ((h % 7) - 3) * 0.08, z: wz + (((h >> 3) % 7) - 3) * 0.08, h });
          else if (h % 26 === 3) flowers.push({ x: wx - 0.18, z: wz + 0.14, h });
        }
        // Roadside Warm Wooden Lanterns along Flagstone Roads (only on road edges!)
        else if (tileId === 12 && h % 29 === 5) {
          const edgeL = tileAt(lx - 1, lz) !== 12 && tileAt(lx - 1, lz) !== -1 && !isLiquid(tileAt(lx - 1, lz));
          const edgeR = tileAt(lx + 1, lz) !== 12 && tileAt(lx + 1, lz) !== -1 && !isLiquid(tileAt(lx + 1, lz));
          if (edgeL) roadLanterns.push({ x: wx - 0.46, z: wz });
          else if (edgeR) roadLanterns.push({ x: wx + 0.46, z: wz });
        }
        // Bioluminescent Swamp Mushrooms
        else if (tileId === 7 && h % 22 === 7) {
          swampMushrooms.push({ x: wx + 0.16, z: wz - 0.14, s: 0.75 + (h % 5) * 0.12 });
        }
        // Glacial Snow & Ice Shards
        else if ((tileId === 5 || tileId === 6) && h % 28 === 9) {
          frostShards.push({ x: wx - 0.15, z: wz + 0.15, s: 0.75 + (h % 5) * 0.14 });
        }
      }
    }

    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const organicRotateTiles = new Set([0, 1, 3, 5, 7]);
    const tintedTerrainTiles = new Set([0, 1, 3, 5, 7, 9, 12]);

    for (const [tileId, positions] of buckets.entries()) {
      const isWall = tileId === 10;
      const isWater = isLiquid(tileId);
      const geo = isWall ? this.wallBoxGeo : this.unitBoxGeo;
      const mat = this.textures.getVoxelMaterial(`tile_${tileId}`);

      const inst = new THREE.InstancedMesh(geo, mat, positions.length);
      inst.receiveShadow = true;
      inst.castShadow = isWall;
      inst.frustumCulled = true;

      const doTint = tintedTerrainTiles.has(tileId);
      const doRot = organicRotateTiles.has(tileId);

      for (let i = 0; i < positions.length; i++) {
        const { x, z, gx, gz } = positions[i];
        const h = this._tileHash(gx, gz);
        const y = isWall ? 0.6 : isWater ? -0.68 : -0.5;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, doRot ? (h % 4) * (Math.PI / 2) : 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);

        if (doTint) {
          // Subtle anti-repetition organic value variation (±4.5%) so large meadows look handcrafted!
          const shade = 0.955 + (h % 100) * 0.0009;
          tmpColor.setRGB(shade, shade, shade);
          inst.setColorAt(i, tmpColor);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      if (doTint && inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }

    // 3-Layer Shoreline Foam Strips
    const addFoams = (list: Array<{ x: number; z: number; rotY: number }>, mat: THREE.Material) => {
      if (list.length === 0) return;
      const mesh = new THREE.InstancedMesh(this.foamStripGeo, mat, list.length);
      for (let i = 0; i < list.length; i++) {
        dummy.position.set(list[i].x, -0.17, list[i].z);
        dummy.rotation.set(0, list[i].rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    };
    addFoams(waterFoams, this.foamMat);
    addFoams(poisonFoams, this.poisonFoamMat);

    // Roadside Glowing Wooden Lantern Posts
    if (roadLanterns.length > 0) {
      const posts = new THREE.InstancedMesh(this.postGeo, this.postMat, roadLanterns.length);
      const lamps = new THREE.InstancedMesh(this.lampGeo, this.lampGlowMat, roadLanterns.length);
      posts.castShadow = true;
      for (let i = 0; i < roadLanterns.length; i++) {
        const { x, z } = roadLanterns[i];
        dummy.position.set(x, 0.67, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        posts.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, 1.38, z);
        dummy.updateMatrix();
        lamps.setMatrixAt(i, dummy.matrix);
      }
      posts.instanceMatrix.needsUpdate = true;
      lamps.instanceMatrix.needsUpdate = true;
      posts.computeBoundingSphere();
      lamps.computeBoundingSphere();
      group.add(posts, lamps);
    }

    // Bioluminescent Swamp Mushrooms
    if (swampMushrooms.length > 0) {
      const mush = new THREE.InstancedMesh(this.crystalGeo, this.swampGlowMat, swampMushrooms.length);
      for (let i = 0; i < swampMushrooms.length; i++) {
        const m = swampMushrooms[i];
        dummy.position.set(m.x, 0.14 * m.s, m.z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(m.s, m.s * 0.85, m.s);
        dummy.updateMatrix();
        mush.setMatrixAt(i, dummy.matrix);
      }
      mush.instanceMatrix.needsUpdate = true;
      mush.computeBoundingSphere();
      group.add(mush);
    }

    // Glacial Frost Crystals
    if (frostShards.length > 0) {
      const shards = new THREE.InstancedMesh(this.crystalGeo, this.frostCrystalMat, frostShards.length);
      for (let i = 0; i < frostShards.length; i++) {
        const f = frostShards[i];
        dummy.position.set(f.x, 0.22 * f.s, f.z);
        dummy.rotation.set(0.15, i * 0.9, 0.1);
        dummy.scale.set(f.s * 0.75, f.s * 1.45, f.s * 0.75);
        dummy.updateMatrix();
        shards.setMatrixAt(i, dummy.matrix);
      }
      shards.instanceMatrix.needsUpdate = true;
      shards.computeBoundingSphere();
      group.add(shards);
    }

    // Instanced 3D voxel grass tufts
    if (tufts.length > 0) {
      const tuftMesh = new THREE.InstancedMesh(this.tuftGeo, this.grassTuftMat, tufts.length);
      for (let i = 0; i < tufts.length; i++) {
        dummy.position.set(tufts[i].x, 0.1, tufts[i].z);
        dummy.rotation.set(0, (i % 4) * 0.5, 0);
        dummy.scale.set(0.9, 0.8 + (tufts[i].h % 4) * 0.15, 0.9);
        dummy.updateMatrix();
        tuftMesh.setMatrixAt(i, dummy.matrix);
      }
      tuftMesh.instanceMatrix.needsUpdate = true;
      tuftMesh.computeBoundingSphere();
      group.add(tuftMesh);
    }

    // Instanced multi-colored tiny wildflowers
    if (flowers.length > 0) {
      const flowerMesh = new THREE.InstancedMesh(this.tuftGeo, this.flowerMat, flowers.length);
      const palette = [0xfde047, 0x93c5fd, 0xfef9c3, 0xf9a8d4];
      for (let i = 0; i < flowers.length; i++) {
        dummy.position.set(flowers[i].x, 0.11, flowers[i].z);
        dummy.rotation.set(0, 0.4 * i, 0);
        dummy.scale.set(0.75, 0.85, 0.75);
        dummy.updateMatrix();
        flowerMesh.setMatrixAt(i, dummy.matrix);
        tmpColor.setHex(palette[flowers[i].h % palette.length]);
        flowerMesh.setColorAt(i, tmpColor);
      }
      flowerMesh.instanceMatrix.needsUpdate = true;
      if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
      flowerMesh.computeBoundingSphere();
      group.add(flowerMesh);
    }

    this.scene.add(group);
    this.chunks.set(key, group);
    this.chunkTiles.set(key, chunk.tiles);
  }

  /**
   * Fast O(1) lookup of server tileId at world position `(wx, wz)` for Water Splash & Poison VFX!
   */
  getTileAt(wx: number, wz: number): number {
    const gx = Math.floor(wx);
    const gz = Math.floor(wz);
    const cx = Math.floor(gx / CHUNK_TILES);
    const cz = Math.floor(gz / CHUNK_TILES);
    const tiles = this.chunkTiles.get(`${cx},${cz}`);
    if (!tiles) return 0;
    const lx = ((gx % CHUNK_TILES) + CHUNK_TILES) % CHUNK_TILES;
    const lz = ((gz % CHUNK_TILES) + CHUNK_TILES) % CHUNK_TILES;
    return tiles[lz * CHUNK_TILES + lx] ?? 0;
  }

  /**
   * Gently breathes shoreline foam opacity and pulses roadside lantern & swamp mushroom glow!
   */
  update(dtSec: number): void {
    this.clock += dtSec;
    this.foamMat.opacity = 0.48 + Math.sin(this.clock * 2.2) * 0.16;
    this.poisonFoamMat.opacity = 0.44 + Math.cos(this.clock * 1.8) * 0.16;
    this.lampGlowMat.emissiveIntensity = 1.25 + Math.sin(this.clock * 5.2) * 0.25;
    this.swampGlowMat.emissiveIntensity = 0.95 + Math.sin(this.clock * 2.4) * 0.3;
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
    this.chunkTiles.clear();
  }
}
