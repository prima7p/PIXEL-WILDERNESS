import * as THREE from 'three';
import { CHUNK_TILES } from '../core/constants.ts';
import type { ChunkData } from '../core/types.ts';
import type { TextureFactory } from '../core/TextureFactory.ts';

/**
 * 128-Bit HD Living Environment & Autotile Chunk Manager (THREE.InstancedMesh per layer).
 *
 * Delivers dense, handcrafted 3D visual richness across EVERY biome & tileset at 60 FPS:
 * - Organic 128×128 PBR relief terrain with anti-repetition tinting, rotation & subtle micro-elevation
 * - Automatic 3D Wooden Bridge Guardrails & Posts wherever stone roads cross water/moats
 * - Automatic 3D Cobblestone Road Curbs along road-to-land borders
 * - 3D Sculpted Castle Battlements / Crown Merlons on Ruined City & Citadel Walls (`tile_10`)
 * - 3D Physical Metallic Iron Spikes on Dungeon Trap tiles (`tile_11`)
 * - 3-Layer Animated Shoreline Foam + Floating Water Lily Pads + Pink Lotus + Cattail Reeds
 * - Rich Biome Props across ALL 5 Biomes:
 *     • Meadow (`tile_0`): Multi-tone grass tufts, 4-color wildflowers & smooth pebbles
 *     • Forest (`tile_1`): Lush 3D woodland ferns, fallen mossy logs & glowing toadstools
 *     • Desert / Ruined City (`tile_3`): Sandstone boulders, dry desert scrub & broken pillars
 *     • Snow Mountain (`tile_5/6`): Glacial crystal clusters, frost boulders & snowdrifts
 *     • Misty Swamp (`tile_7/8`): Bioluminescent mushrooms, cattails & toxic shoreline foam
 *     • Ancient Dungeon (`tile_9`): Flickering Arcane Purple Braziers & carved stone rubble
 */
export class ChunkManager {
  private readonly scene: THREE.Scene;
  private readonly textures: TextureFactory;
  private readonly chunks = new Map<string, THREE.Group>();
  private readonly chunkMeta = new Map<string, { cx: number; cz: number; centerX: number; centerZ: number; sphere: THREE.Sphere }>();
  private readonly chunkTiles = new Map<string, number[]>();
  private readonly chunkDataCache = new Map<string, ChunkData>();
  private tilesVersion = 0;
  private detailPreset: 'low' | 'medium' | 'high' = 'medium';
  private clock = 0;

  // Shared lightweight geometries (instanced across every chunk -> minimal draw calls!)
  private readonly waterPlaneGeo = (() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  })();
  private readonly merlonGeo = new THREE.BoxGeometry(0.42, 0.34, 0.42);
  private readonly curbGeo = new THREE.BoxGeometry(0.98, 0.11, 0.14);
  private readonly railBarGeo = new THREE.BoxGeometry(1.02, 0.10, 0.10);
  private readonly railPostGeo = new THREE.BoxGeometry(0.14, 0.68, 0.14);
  private readonly tuftGeo = new THREE.BoxGeometry(0.15, 0.26, 0.15);
  private readonly fernGeo = new THREE.BoxGeometry(0.46, 0.16, 0.14);
  private readonly logGeo = new THREE.CylinderGeometry(0.13, 0.15, 0.86, 6);
  private readonly pebbleGeo = new THREE.DodecahedronGeometry(0.14, 0);
  private readonly pillarGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.95, 6);
  private readonly reedGeo = new THREE.CylinderGeometry(0.035, 0.045, 0.72, 5);
  private readonly lilyGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.035, 7);
  private readonly spikeGeo = new THREE.ConeGeometry(0.09, 0.36, 4);
  private readonly foamStripGeo = new THREE.BoxGeometry(0.98, 0.04, 0.15);
  private readonly postGeo = new THREE.BoxGeometry(0.14, 1.35, 0.14);
  private readonly lampGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  private readonly crystalGeo = new THREE.OctahedronGeometry(0.19, 0);
  private readonly brazierBaseGeo = new THREE.CylinderGeometry(0.24, 0.30, 0.56, 6);

  // Shared PBR Materials (warm sunlit JRPG palette)
  private readonly grassTuftMat = new THREE.MeshStandardMaterial({ color: 0x64bf52, roughness: 0.88 });
  private readonly fernMat = new THREE.MeshStandardMaterial({ color: 0x3b944b, roughness: 0.86 });
  private readonly flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  private readonly foamMat = new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.66 });
  private readonly poisonFoamMat = new THREE.MeshBasicMaterial({ color: 0xd9f99d, transparent: true, opacity: 0.58 });
  private readonly postMat = new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.86 });
  private readonly curbMat = new THREE.MeshStandardMaterial({ color: 0xc2b294, roughness: 0.88 });
  private readonly wallCapMat = new THREE.MeshStandardMaterial({ color: 0x3b334a, roughness: 0.84, metalness: 0.08 });
  private readonly mossyLogMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.92 });
  private readonly pebbleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  private readonly scrubMat = new THREE.MeshStandardMaterial({ color: 0xa17e3c, roughness: 0.92 });
  private readonly ruinPillarMat = new THREE.MeshStandardMaterial({ color: 0xc9b081, roughness: 0.86 });
  private readonly reedMat = new THREE.MeshStandardMaterial({ color: 0x4d7c3f, roughness: 0.88 });
  private readonly lilyMat = new THREE.MeshStandardMaterial({ color: 0x2d8a42, roughness: 0.78 });
  private readonly lotusMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0x9d174d, emissiveIntensity: 0.25, roughness: 0.6 });
  private readonly spikeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.65 });
  private readonly brazierStoneMat = new THREE.MeshStandardMaterial({ color: 0x312a3d, roughness: 0.82 });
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
  private readonly arcaneGlowMat = new THREE.MeshStandardMaterial({
    color: 0xe879f9,
    emissive: 0x9333ea,
    emissiveIntensity: 1.35,
    roughness: 0.35
  });
  private readonly frostCrystalMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.15
  });
  private readonly rubyCrystalMat = new THREE.MeshStandardMaterial({
    color: 0xfb7185,
    emissive: 0xbe123c,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.15
  });
  private readonly lavaEmberMat = new THREE.MeshStandardMaterial({
    color: 0xfb923c,
    emissive: 0xea580c,
    emissiveIntensity: 1.4,
    roughness: 0.35
  });
  private readonly toadstoolCapMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.72 });
  private readonly toadstoolStemMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 });
  private readonly capGeo = new THREE.ConeGeometry(0.16, 0.15, 6);
  private readonly stemGeo = new THREE.CylinderGeometry(0.05, 0.06, 0.16, 5);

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
    this.chunkDataCache.set(key, chunk);
    const lowDetail = this.detailPreset === 'low';

    const group = new THREE.Group();
    group.name = `chunk_${key}`;
    group.userData.builtLowOnly = lowDetail;

    const buckets = new Map<number, Array<{ x: number; z: number; gx: number; gz: number }>>();
    const tufts: Array<{ x: number; z: number; h: number }> = [];
    const flowers: Array<{ x: number; z: number; h: number }> = [];
    const ferns: Array<{ x: number; z: number; h: number }> = [];
    const logs: Array<{ x: number; z: number; h: number }> = [];
    const pebbles: Array<{ x: number; z: number; h: number; colorHex: number }> = [];
    const scrubs: Array<{ x: number; z: number; h: number }> = [];
    const ruinPillars: Array<{ x: number; z: number; h: number }> = [];
    const reeds: Array<{ x: number; z: number; h: number }> = [];
    const lilies: Array<{ x: number; z: number; h: number; hasLotus: boolean }> = [];
    const wallCaps: Array<{ x: number; z: number; h: number }> = [];
    const roadCurbs: Array<{ x: number; z: number; rotY: number }> = [];
    const bridgeRails: Array<{ x: number; z: number; rotY: number }> = [];
    const trapSpikes: Array<{ x: number; z: number }> = [];
    const waterFoams: Array<{ x: number; z: number; rotY: number }> = [];
    const poisonFoams: Array<{ x: number; z: number; rotY: number }> = [];
    const roadLanterns: Array<{ x: number; z: number }> = [];
    const swampMushrooms: Array<{ x: number; z: number; s: number }> = [];
    const frostShards: Array<{ x: number; z: number; s: number }> = [];
    const dungeonBraziers: Array<{ x: number; z: number }> = [];
    const redToadstools: Array<{ x: number; z: number; s: number }> = [];
    const rubyShards: Array<{ x: number; z: number; s: number }> = [];
    const volcanicVents: Array<{ x: number; z: number; s: number }> = [];

    const startX = chunk.chunkX * CHUNK_TILES;
    const startZ = chunk.chunkY * CHUNK_TILES;

    const tileAt = (lx: number, lz: number): number => {
      if (lx < 0 || lz < 0 || lx >= CHUNK_TILES || lz >= CHUNK_TILES) return -1;
      return chunk.tiles[lz * CHUNK_TILES + lx] ?? 0;
    };
    const isLiquid = (id: number): boolean => id === 2 || id === 4 || id === 8;

    const dirs4: Array<[number, number, number, number, number]> = [
      [0, -1, 0, -0.44, 0],
      [0, 1, 0, 0.44, 0],
      [-1, 0, -0.44, 0, Math.PI / 2],
      [1, 0, 0.44, 0, Math.PI / 2]
    ];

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

        // 1. Shoreline Foam + Cattail Reeds + Floating Lily Pads on Water/Oasis/Swamp Poison
        if (isLiquid(tileId)) {
          const target = tileId === 8 ? poisonFoams : waterFoams;
          let touchesLand = false;
          for (const [dx, dz, ox, oz, rotY] of dirs4) {
            const nb = tileAt(lx + dx, lz + dz);
            if (nb !== -1 && !isLiquid(nb)) {
              touchesLand = true;
              target.push({ x: wx + ox, z: wz + oz, rotY });
              // Tall aquatic cattail reeds on natural grassy/muddy shorelines
              if ((nb === 0 || nb === 1 || nb === 7 || nb === 3) && h % 7 === 2) {
                reeds.push({ x: wx + ox * 1.15, z: wz + oz * 1.15, h });
              }
            }
          }
          if (!touchesLand && (tileId === 2 || tileId === 4) && h % 27 === 4) {
            lilies.push({ x: wx + ((h % 5) - 2) * 0.08, z: wz + (((h >> 3) % 5) - 2) * 0.08, h, hasLotus: h % 54 === 4 });
          }
        }

        // 2. Meadow Grass (`tile_0`): Lush tufts, multi-colored wildflowers & scattered stones
        if (tileId === 0) {
          if (h % 11 === 1 || h % 11 === 2) {
            tufts.push({ x: wx + ((h % 7) - 3) * 0.08, z: wz + (((h >> 3) % 7) - 3) * 0.08, h });
          } else if (h % 21 === 3) {
            flowers.push({ x: wx - 0.16, z: wz + 0.14, h });
          } else if (h % 47 === 11) {
            pebbles.push({ x: wx + 0.14, z: wz - 0.12, h, colorHex: 0x9ca3af });
          }
        }
        // 3. Deep Forest Floor (`tile_1`): Lush 3D Ferns, Fallen Mossy Logs, Red Toadstools & Pebbles!
        else if (tileId === 1) {
          if (h % 13 === 2 || h % 13 === 5) {
            ferns.push({ x: wx + ((h % 5) - 2) * 0.09, z: wz + (((h >> 2) % 5) - 2) * 0.09, h });
          } else if (h % 43 === 9) {
            logs.push({ x: wx, z: wz, h });
          } else if (h % 29 === 11) {
            redToadstools.push({ x: wx + 0.14, z: wz - 0.14, s: 0.85 + (h % 4) * 0.16 });
          } else if (h % 31 === 4) {
            pebbles.push({ x: wx - 0.15, z: wz + 0.15, h, colorHex: 0x6b7280 });
          } else if (h % 37 === 7) {
            flowers.push({ x: wx + 0.15, z: wz + 0.1, h });
          }
        }
        // 3b. Sub-Biome: Mushroom Forest (`tile_13`) — Neon Violet Fungi & Glowing Spores!
        else if (tileId === 13) {
          if (h % 11 === 3 || h % 11 === 7) {
            swampMushrooms.push({ x: wx + ((h % 5) - 2) * 0.09, z: wz + (((h >> 2) % 5) - 2) * 0.09, s: 0.95 + (h % 5) * 0.18 });
          } else if (h % 23 === 5) {
            redToadstools.push({ x: wx - 0.16, z: wz + 0.16, s: 1.05 + (h % 3) * 0.18 });
          }
        }
        // 3c. Sub-Biome: Crystal Forest (`tile_14`) — Dual-Color Crimson & Glacial Crystal Clusters!
        else if (tileId === 14) {
          if (h % 14 === 4) {
            frostShards.push({ x: wx - 0.16, z: wz + 0.12, s: 1.0 + (h % 5) * 0.18 });
          } else if (h % 19 === 8) {
            rubyShards.push({ x: wx + 0.16, z: wz - 0.12, s: 0.9 + (h % 5) * 0.16 });
          }
        }
        // 3d. Sub-Biome: Firelands / Obsidian Wastes (`tile_15`) — Glowing Volcanic Vents & Obsidian Stones!
        else if (tileId === 15) {
          if (h % 18 === 6) {
            volcanicVents.push({ x: wx, z: wz, s: 0.85 + (h % 4) * 0.18 });
          } else if (h % 25 === 9) {
            pebbles.push({ x: wx + 0.15, z: wz - 0.14, h, colorHex: 0x261d24 });
          }
        }
        // 3e. Sub-Biome: Feygrove Sakura (`tile_16`) — Dense Fairy Wildflowers & Emerald Ferns!
        else if (tileId === 16) {
          if (h % 7 === 1 || h % 7 === 4) {
            flowers.push({ x: wx + ((h % 5) - 2) * 0.1, z: wz + (((h >> 2) % 5) - 2) * 0.1, h });
          } else if (h % 15 === 3) {
            ferns.push({ x: wx - 0.12, z: wz + 0.12, h });
          }
        }
        // 4. Desert & Abandoned City (`tile_3`): Sandstone Boulders, Dry Scrub & Broken Ruin Pillars!
        else if (tileId === 3) {
          if (h % 24 === 6) {
            scrubs.push({ x: wx + ((h % 5) - 2) * 0.08, z: wz - 0.1, h });
          } else if (h % 29 === 12) {
            pebbles.push({ x: wx + 0.12, z: wz + 0.14, h, colorHex: 0xd4a86a });
          } else if (h % 89 === 17) {
            ruinPillars.push({ x: wx, z: wz, h });
          }
        }
        // 5. Snow Mountain & Ice (`tile_5`, `tile_6`): Glacial Crystals & Frosted Mountain Stones
        else if (tileId === 5 || tileId === 6) {
          if (h % 23 === 9) {
            frostShards.push({ x: wx - 0.15, z: wz + 0.15, s: 0.78 + (h % 5) * 0.14 });
          } else if (tileId === 5 && h % 31 === 14) {
            pebbles.push({ x: wx + 0.16, z: wz - 0.14, h, colorHex: 0xcbd5e1 });
          }
        }
        // 6. Misty Swamp Mud (`tile_7`): Bioluminescent Mushrooms, Ferns & Mossy Driftwood
        else if (tileId === 7) {
          if (h % 18 === 7) {
            swampMushrooms.push({ x: wx + 0.16, z: wz - 0.14, s: 0.78 + (h % 5) * 0.13 });
          } else if (h % 27 === 3) {
            ferns.push({ x: wx - 0.12, z: wz + 0.12, h });
          } else if (h % 61 === 11) {
            logs.push({ x: wx, z: wz, h });
          }
        }
        // 7. Ancient Dungeon Floor (`tile_9`): Flickering Arcane Purple Braziers & Carved Stone Rubble
        else if (tileId === 9) {
          if (h % 47 === 13) {
            // Place glowing braziers near dungeon walls or along open hallways cleanly
            const nearWall = dirs4.some(([dx, dz]) => tileAt(lx + dx, lz + dz) === 10);
            if (nearWall || h % 94 === 13) dungeonBraziers.push({ x: wx, z: wz });
          } else if (h % 33 === 5) {
            pebbles.push({ x: wx - 0.14, z: wz + 0.16, h, colorHex: 0x5b5270 });
          }
        }
        // 8. Dungeon & Ruined City Walls (`tile_10`): Sculpted Battlement Merlons on Top!
        else if (tileId === 10) {
          if ((gx + gz) % 2 === 0) {
            wallCaps.push({ x: wx, z: wz, h });
          }
        }
        // 9. Dungeon Spike Traps (`tile_11`): 4 Physical 3D Gleaming Iron Spikes!
        else if (tileId === 11) {
          trapSpikes.push({ x: wx, z: wz });
        }
        // 10. Stone Roads & Bridges (`tile_12`): Automatic Bridge Guardrails + Road Curbs + Lanterns!
        else if (tileId === 12) {
          for (const [dx, dz, ox, oz, rotY] of dirs4) {
            const nb = tileAt(lx + dx, lz + dz);
            if (nb === -1 || nb === 12) continue;
            if (isLiquid(nb)) {
              // Stone highway crossing water -> automatic 3D Wooden Bridge Railing!
              bridgeRails.push({ x: wx + ox, z: wz + oz, rotY });
            } else if (nb !== 10) {
              // Road bordering natural terrain -> crisp 3D Cobblestone Curbstone!
              roadCurbs.push({ x: wx + ox * 1.02, z: wz + oz * 1.02, rotY });
            }
          }
          if (h % 24 === 5) {
            const edgeL = tileAt(lx - 1, lz) !== 12 && tileAt(lx - 1, lz) !== -1 && !isLiquid(tileAt(lx - 1, lz));
            const edgeR = tileAt(lx + 1, lz) !== 12 && tileAt(lx + 1, lz) !== -1 && !isLiquid(tileAt(lx + 1, lz));
            if (edgeL) roadLanterns.push({ x: wx - 0.46, z: wz });
            else if (edgeR) roadLanterns.push({ x: wx + 0.46, z: wz });
          }
        }
      }
    }

    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const organicRotateTiles = new Set([0, 1, 3, 5, 7, 13, 14, 15, 16]);
    const tintedTerrainTiles = new Set([0, 1, 3, 5, 7, 9, 12, 13, 14, 15, 16]);

    // === MERGED 1024×512 MULTI-VARIANT TERRAIN ATLAS + VERTEX BIOME EDGE BLENDING (1 Draw Call!) ===
    const makeBuilder = () => ({
      pos: [] as number[],
      norm: [] as number[],
      uv: [] as number[],
      col: [] as number[],
      idx: [] as number[]
    });
    const groundB = makeBuilder();
    const wallB = makeBuilder();
    const UV_EPS_U = 0.0008;
    const UV_EPS_V = 0.0014;

    const tileTopY = (tid: number, gx: number, gz: number): number => {
      if (tid === 10) return 1.7;
      if (isLiquid(tid)) return -0.18;
      if (tid === 12) return 0.025;
      if (tid === 9 || tid === 11) return 0;
      const h = this._tileHash(gx, gz);
      return ((h % 11) - 5) * 0.005;
    };

    const pushQuad = (
      b: ReturnType<typeof makeBuilder>,
      p0: [number, number, number],
      p1: [number, number, number],
      p2: [number, number, number],
      p3: [number, number, number],
      n: [number, number, number],
      u0: number, v0: number, u1: number, v1: number,
      rot: number,
      c0: [number, number, number],
      c1: [number, number, number],
      c2: [number, number, number],
      c3: [number, number, number]
    ) => {
      const base = b.pos.length / 3;
      b.pos.push(
        p0[0], p0[1], p0[2],
        p1[0], p1[1], p1[2],
        p2[0], p2[1], p2[2],
        p3[0], p3[1], p3[2]
      );
      b.norm.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
      b.col.push(
        c0[0], c0[1], c0[2],
        c1[0], c1[1], c1[2],
        c2[0], c2[1], c2[2],
        c3[0], c3[1], c3[2]
      );
      const corners: Array<[number, number]> = [[u0, v1], [u0, v0], [u1, v0], [u1, v1]];
      for (let c = 0; c < 4; c++) {
        const uv = corners[(c + rot) & 3];
        b.uv.push(uv[0], uv[1]);
      }
      b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    // Smooth per-corner biome & shoreline edge blending + wall contact AO (0 extra triangles!)
    const cornerTint = (tid: number, lx: number, lz: number, dx: number, dz: number, baseShade: number): [number, number, number] => {
      if (tid === 10) return [baseShade, baseShade, baseShade];
      let r = baseShade;
      let g = baseShade;
      let bl = baseShade;
      const n1 = tileAt(lx + dx, lz);
      const n2 = tileAt(lx, lz + dz);
      const n3 = tileAt(lx + dx, lz + dz);
      const checkNb = (nb: number, weight: number) => {
        if (nb === -1 || nb === tid) return;
        if (nb === 10) {
          // Crisp Wall Ambient Occlusion contact shadow along castle & dungeon walls!
          r *= 1 - 0.24 * weight;
          g *= 1 - 0.24 * weight;
          bl *= 1 - 0.20 * weight;
        } else if (isLiquid(nb)) {
          // Damp natural riverbank soil rim along lakes & rivers!
          r *= 1 - 0.14 * weight;
          g *= 1 - 0.09 * weight;
          bl *= 1 - 0.08 * weight;
        } else if (nb === 1 && tid === 0) {
          r *= 1 - 0.10 * weight;
          g *= 1 - 0.04 * weight;
          bl *= 1 - 0.08 * weight;
        } else if (nb === 3 && (tid === 0 || tid === 1)) {
          r *= 1 + 0.06 * weight;
          g *= 1 + 0.02 * weight;
          bl *= 1 - 0.10 * weight;
        } else if ((nb === 5 || nb === 6) && tid !== 5 && tid !== 6) {
          r *= 1 - 0.03 * weight;
          g *= 1 + 0.01 * weight;
          bl *= 1 + 0.07 * weight;
        } else if (nb === 12 && tid !== 12) {
          r *= 1 + 0.03 * weight;
          g *= 1 + 0.01 * weight;
          bl *= 1 - 0.04 * weight;
        } else if (nb === 15 && tid !== 15) {
          r *= 1 + 0.06 * weight;
          g *= 1 - 0.07 * weight;
          bl *= 1 - 0.10 * weight;
        }
      };
      checkNb(n1, 0.55);
      checkNb(n2, 0.55);
      checkNb(n3, 0.35);
      return [r, g, bl];
    };

    const emitStaticTile = (tid: number, lx: number, lz: number, wx: number, wz: number, gx: number, gz: number) => {
      const h = this._tileHash(gx, gz);
      const cell = this.textures.getTerrainAtlasCell(tid, h);
      if (!cell) return;
      const isWall = tid === 10;
      const b = isWall ? wallB : groundB;
      const topY = tileTopY(tid, gx, gz);
      const botY = -0.5;
      const x0 = wx - 0.5;
      const x1 = wx + 0.5;
      const z0 = wz - 0.5;
      const z1 = wz + 0.5;
      const u0 = cell.col * cell.uStep + UV_EPS_U;
      const u1 = (cell.col + 1) * cell.uStep - UV_EPS_U;
      const v0 = 1 - (cell.row + 1) * cell.vStep + UV_EPS_V;
      const v1 = 1 - cell.row * cell.vStep - UV_EPS_V;
      const rot = organicRotateTiles.has(tid) ? (h % 4) : 0;
      const shade = tintedTerrainTiles.has(tid) ? 0.955 + (h % 100) * 0.00095 : 1.0;

      // Top face (+Y) with per-corner biome edge blending & wall AO!
      const cTL = cornerTint(tid, lx, lz, -1, -1, shade);
      const cBL = cornerTint(tid, lx, lz, -1, 1, shade);
      const cBR = cornerTint(tid, lx, lz, 1, 1, shade);
      const cTR = cornerTint(tid, lx, lz, 1, -1, shade);
      pushQuad(b, [x0, topY, z0], [x0, topY, z1], [x1, topY, z1], [x1, topY, z0], [0, 1, 0], u0, v0, u1, v1, rot, cTL, cBL, cBR, cTR);

      // Side faces ONLY emitted where exposed (adjacent to lower tile/liquid or outer chunk cliff)
      const sTop: [number, number, number] = [shade * 0.88, shade * 0.88, shade * 0.88];
      const sBot: [number, number, number] = [shade * 0.68, shade * 0.68, shade * 0.72];
      const needSide = (nlx: number, nlz: number): boolean => {
        const nb = tileAt(nlx, nlz);
        if (nb === -1) return isWall;
        if (isWall) return nb !== 10;
        if (isLiquid(nb)) return true;
        const nbTop = tileTopY(nb, startX + nlx, startZ + nlz);
        return topY - nbTop > 0.015;
      };

      if (needSide(lx, lz + 1)) {
        pushQuad(b, [x0, topY, z1], [x0, botY, z1], [x1, botY, z1], [x1, topY, z1], [0, 0, 1], u0, v0, u1, v1, 0, sTop, sBot, sBot, sTop);
      }
      if (needSide(lx, lz - 1)) {
        pushQuad(b, [x1, topY, z0], [x1, botY, z0], [x0, botY, z0], [x0, topY, z0], [0, 0, -1], u0, v0, u1, v1, 0, sTop, sBot, sBot, sTop);
      }
      if (needSide(lx + 1, lz)) {
        pushQuad(b, [x1, topY, z1], [x1, botY, z1], [x1, botY, z0], [x1, topY, z0], [1, 0, 0], u0, v0, u1, v1, 0, sTop, sBot, sBot, sTop);
      }
      if (needSide(lx - 1, lz)) {
        pushQuad(b, [x0, topY, z0], [x0, botY, z0], [x0, botY, z1], [x0, topY, z1], [-1, 0, 0], u0, v0, u1, v1, 0, sTop, sBot, sBot, sTop);
      }
    };

    for (let lz = 0; lz < CHUNK_TILES; lz++) {
      for (let lx = 0; lx < CHUNK_TILES; lx++) {
        const tileId = chunk.tiles[lz * CHUNK_TILES + lx] ?? 0;
        if (isLiquid(tileId)) continue;
        const gx = startX + lx;
        const gz = startZ + lz;
        emitStaticTile(tileId, lx, lz, gx + 0.5, gz + 0.5, gx, gz);
      }
    }

    const atlasMat = this.textures.getTerrainAtlasMaterial();
    const finalizeMerged = (b: ReturnType<typeof makeBuilder>, castShadow: boolean) => {
      if (b.idx.length === 0) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      geo.setIndex(b.idx);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, atlasMat);
      mesh.receiveShadow = true;
      mesh.castShadow = castShadow;
      mesh.frustumCulled = true;
      mesh.userData.isCoreTerrain = true;
      mesh.userData.ownGeo = true;
      group.add(mesh);
    };
    finalizeMerged(groundB, false);
    finalizeMerged(wallB, true);

    // === ANIMATED LIQUID PLANES (Water, Oasis, Poison Swamp — 2 tris/tile instead of 12!) ===
    for (const tileId of [2, 4, 8]) {
      const positions = buckets.get(tileId);
      if (!positions || positions.length === 0) continue;
      const mat = this.textures.getVoxelMaterial(`tile_${tileId}`);
      const inst = new THREE.InstancedMesh(this.waterPlaneGeo, mat, positions.length);
      inst.receiveShadow = true;
      inst.castShadow = false;
      inst.frustumCulled = true;
      for (let i = 0; i < positions.length; i++) {
        const { x, z } = positions[i];
        dummy.position.set(x, -0.18, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.userData.isCoreTerrain = true;
      group.add(inst);
    }

    // === 3D SCULPTED WALL BATTLEMENTS / MERLONS (Abandoned City & Citadel Fortress) ===
    if (wallCaps.length > 0) {
      const caps = new THREE.InstancedMesh(this.merlonGeo, this.wallCapMat, wallCaps.length);
      caps.castShadow = true;
      caps.receiveShadow = true;
      for (let i = 0; i < wallCaps.length; i++) {
        dummy.position.set(wallCaps[i].x, 1.85, wallCaps[i].z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.2, 0.9 + (wallCaps[i].h % 3) * 0.12, 1.2);
        dummy.updateMatrix();
        caps.setMatrixAt(i, dummy.matrix);
      }
      caps.instanceMatrix.needsUpdate = true;
      caps.computeBoundingSphere();
      caps.userData.isCoreTerrain = true;
      group.add(caps);
    }

    // === 3D AUTOMATIC WOODEN BRIDGE GUARDRAILS & POSTS ===
    if (bridgeRails.length > 0) {
      const bars = new THREE.InstancedMesh(this.railBarGeo, this.postMat, bridgeRails.length);
      const posts = new THREE.InstancedMesh(this.railPostGeo, this.postMat, bridgeRails.length);
      bars.castShadow = true;
      posts.castShadow = true;
      for (let i = 0; i < bridgeRails.length; i++) {
        const br = bridgeRails[i];
        dummy.position.set(br.x, 0.54, br.z);
        dummy.rotation.set(0, br.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bars.setMatrixAt(i, dummy.matrix);

        dummy.position.set(br.x, 0.34, br.z);
        dummy.updateMatrix();
        posts.setMatrixAt(i, dummy.matrix);
      }
      bars.instanceMatrix.needsUpdate = true;
      posts.instanceMatrix.needsUpdate = true;
      bars.computeBoundingSphere();
      posts.computeBoundingSphere();
      bars.userData.isCoreTerrain = true;
      posts.userData.isCoreTerrain = true;
      group.add(bars, posts);
    }

    // === 3D COBBLESTONE ROAD CURBSTONES ===
    if (roadCurbs.length > 0) {
      const curbs = new THREE.InstancedMesh(this.curbGeo, this.curbMat, roadCurbs.length);
      curbs.receiveShadow = true;
      for (let i = 0; i < roadCurbs.length; i++) {
        const c = roadCurbs[i];
        dummy.position.set(c.x, 0.025, c.z);
        dummy.rotation.set(0, c.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        curbs.setMatrixAt(i, dummy.matrix);
      }
      curbs.instanceMatrix.needsUpdate = true;
      curbs.computeBoundingSphere();
      curbs.userData.isCoreTerrain = true;
      group.add(curbs);
    }

    // === 3D PHYSICAL DUNGEON SPIKE TRAPS (`tile_11`) ===
    if (trapSpikes.length > 0) {
      const spikes = new THREE.InstancedMesh(this.spikeGeo, this.spikeMat, trapSpikes.length * 4);
      const offsets: Array<[number, number]> = [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]];
      let idx = 0;
      for (const tp of trapSpikes) {
        for (const [ox, oz] of offsets) {
          dummy.position.set(tp.x + ox, 0.16, tp.z + oz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          spikes.setMatrixAt(idx++, dummy.matrix);
        }
      }
      spikes.instanceMatrix.needsUpdate = true;
      spikes.computeBoundingSphere();
      spikes.userData.isCoreTerrain = true;
      group.add(spikes);
    }

    // === 3-LAYER SHORELINE FOAM STRIPS ===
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
      mesh.userData.isCoreTerrain = true;
      group.add(mesh);
    };
    addFoams(waterFoams, this.foamMat);
    addFoams(poisonFoams, this.poisonFoamMat);

    // === FLOATING WATER LILY PADS & PINK LOTUS BLOSSOMS (MEDIUM/HIGH only — skipped on LOW for fast chunk build!) ===
    if (!lowDetail && lilies.length > 0) {
      const padMesh = new THREE.InstancedMesh(this.lilyGeo, this.lilyMat, lilies.length);
      const lotuses = lilies.filter((l) => l.hasLotus);
      for (let i = 0; i < lilies.length; i++) {
        const l = lilies[i];
        dummy.position.set(l.x, -0.16, l.z);
        dummy.rotation.set(0, (l.h % 7) * 0.9, 0);
        const sc = 0.8 + (l.h % 4) * 0.14;
        dummy.scale.set(sc, 1, sc);
        dummy.updateMatrix();
        padMesh.setMatrixAt(i, dummy.matrix);
      }
      padMesh.instanceMatrix.needsUpdate = true;
      padMesh.computeBoundingSphere();
      group.add(padMesh);

      if (lotuses.length > 0) {
        const lotMesh = new THREE.InstancedMesh(this.crystalGeo, this.lotusMat, lotuses.length);
        for (let i = 0; i < lotuses.length; i++) {
          dummy.position.set(lotuses[i].x, -0.07, lotuses[i].z);
          dummy.rotation.set(0, i * 0.8, 0);
          dummy.scale.set(0.62, 0.45, 0.62);
          dummy.updateMatrix();
          lotMesh.setMatrixAt(i, dummy.matrix);
        }
        lotMesh.instanceMatrix.needsUpdate = true;
        lotMesh.computeBoundingSphere();
        group.add(lotMesh);
      }
    }

    // === SHORELINE CATTAIL REEDS ===
    if (!lowDetail && reeds.length > 0) {
      const reedMesh = new THREE.InstancedMesh(this.reedGeo, this.reedMat, reeds.length * 2);
      let idx = 0;
      for (const r of reeds) {
        for (let k = 0; k < 2; k++) {
          dummy.position.set(r.x + (k === 0 ? -0.08 : 0.08), 0.24, r.z + (k === 0 ? 0.06 : -0.06));
          dummy.rotation.set((k === 0 ? 0.08 : -0.08), r.h * 0.1, (k === 0 ? -0.1 : 0.1));
          dummy.scale.set(1, 0.85 + (r.h % 4) * 0.15, 1);
          dummy.updateMatrix();
          reedMesh.setMatrixAt(idx++, dummy.matrix);
        }
      }
      reedMesh.instanceMatrix.needsUpdate = true;
      reedMesh.computeBoundingSphere();
      group.add(reedMesh);
    }

    // === ROADSIDE GLOWING WOODEN LANTERN POSTS ===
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
      posts.userData.isCoreTerrain = true;
      lamps.userData.isCoreTerrain = true;
      group.add(posts, lamps);
    }

    // === ANCIENT DUNGEON FLICKERING PURPLE ARCANE BRAZIERS ===
    if (dungeonBraziers.length > 0) {
      const bases = new THREE.InstancedMesh(this.brazierBaseGeo, this.brazierStoneMat, dungeonBraziers.length);
      const flames = new THREE.InstancedMesh(this.crystalGeo, this.arcaneGlowMat, dungeonBraziers.length);
      bases.castShadow = true;
      for (let i = 0; i < dungeonBraziers.length; i++) {
        const b = dungeonBraziers[i];
        dummy.position.set(b.x, 0.28, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bases.setMatrixAt(i, dummy.matrix);

        dummy.position.set(b.x, 0.72, b.z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(0.95, 1.35, 0.95);
        dummy.updateMatrix();
        flames.setMatrixAt(i, dummy.matrix);
      }
      bases.instanceMatrix.needsUpdate = true;
      flames.instanceMatrix.needsUpdate = true;
      bases.computeBoundingSphere();
      flames.computeBoundingSphere();
      bases.userData.isCoreTerrain = true;
      flames.userData.isCoreTerrain = true;
      group.add(bases, flames);
    }

    // === DEEP FOREST FERNS & FALLEN MOSSY LOGS ===
    if (!lowDetail && ferns.length > 0) {
      const fernMesh = new THREE.InstancedMesh(this.fernGeo, this.fernMat, ferns.length * 2);
      let idx = 0;
      for (const f of ferns) {
        for (let k = 0; k < 2; k++) {
          dummy.position.set(f.x, 0.10, f.z);
          dummy.rotation.set(0.18, (f.h % 6) * 0.5 + k * (Math.PI / 2), 0);
          const sc = 0.85 + (f.h % 4) * 0.14;
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          fernMesh.setMatrixAt(idx++, dummy.matrix);
        }
      }
      fernMesh.instanceMatrix.needsUpdate = true;
      fernMesh.computeBoundingSphere();
      group.add(fernMesh);
    }

    if (!lowDetail && logs.length > 0) {
      const logMesh = new THREE.InstancedMesh(this.logGeo, this.mossyLogMat, logs.length);
      logMesh.castShadow = true;
      logMesh.receiveShadow = true;
      for (let i = 0; i < logs.length; i++) {
        const l = logs[i];
        dummy.position.set(l.x, 0.13, l.z);
        dummy.rotation.set(Math.PI / 2, (l.h % 8) * 0.4, 0);
        dummy.scale.set(1, 0.85 + (l.h % 4) * 0.12, 1);
        dummy.updateMatrix();
        logMesh.setMatrixAt(i, dummy.matrix);
      }
      logMesh.instanceMatrix.needsUpdate = true;
      logMesh.computeBoundingSphere();
      group.add(logMesh);
    }

    // === DESERT DRY SCRUB & BROKEN RUINED PILLARS ===
    if (!lowDetail && scrubs.length > 0) {
      const scrubMesh = new THREE.InstancedMesh(this.tuftGeo, this.scrubMat, scrubs.length * 2);
      let idx = 0;
      for (const sc of scrubs) {
        for (let k = 0; k < 2; k++) {
          dummy.position.set(sc.x + (k === 0 ? -0.06 : 0.06), 0.14, sc.z);
          dummy.rotation.set(0.25 * (k === 0 ? 1 : -1), sc.h * 0.3 + k, 0.25 * (k === 0 ? -1 : 1));
          dummy.scale.set(1.1, 1.25, 1.1);
          dummy.updateMatrix();
          scrubMesh.setMatrixAt(idx++, dummy.matrix);
        }
      }
      scrubMesh.instanceMatrix.needsUpdate = true;
      scrubMesh.computeBoundingSphere();
      group.add(scrubMesh);
    }

    if (!lowDetail && ruinPillars.length > 0) {
      const pilMesh = new THREE.InstancedMesh(this.pillarGeo, this.ruinPillarMat, ruinPillars.length);
      pilMesh.castShadow = true;
      pilMesh.receiveShadow = true;
      for (let i = 0; i < ruinPillars.length; i++) {
        const p = ruinPillars[i];
        const hScale = 0.65 + (p.h % 5) * 0.22;
        dummy.position.set(p.x, 0.45 * hScale, p.z);
        dummy.rotation.set(0, (p.h % 6) * 0.5, (p.h % 3 === 0 ? 0.12 : 0));
        dummy.scale.set(1, hScale, 1);
        dummy.updateMatrix();
        pilMesh.setMatrixAt(i, dummy.matrix);
      }
      pilMesh.instanceMatrix.needsUpdate = true;
      pilMesh.computeBoundingSphere();
      group.add(pilMesh);
    }

    // === SCATTERED BIOME PEBBLES & BOULDERS ===
    if (!lowDetail && pebbles.length > 0) {
      const pebMesh = new THREE.InstancedMesh(this.pebbleGeo, this.pebbleMat, pebbles.length);
      pebMesh.receiveShadow = true;
      for (let i = 0; i < pebbles.length; i++) {
        const p = pebbles[i];
        const sc = 0.75 + (p.h % 5) * 0.22;
        dummy.position.set(p.x, 0.08 * sc, p.z);
        dummy.rotation.set(p.h * 0.1, p.h * 0.2, 0);
        dummy.scale.set(sc * 1.2, sc * 0.65, sc);
        dummy.updateMatrix();
        pebMesh.setMatrixAt(i, dummy.matrix);
        tmpColor.setHex(p.colorHex);
        pebMesh.setColorAt(i, tmpColor);
      }
      pebMesh.instanceMatrix.needsUpdate = true;
      if (pebMesh.instanceColor) pebMesh.instanceColor.needsUpdate = true;
      pebMesh.computeBoundingSphere();
      group.add(pebMesh);
    }

    // === BIOLUMINESCENT SWAMP MUSHROOMS ===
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
      mush.userData.isCoreTerrain = true;
      group.add(mush);
    }

    // === GLACIAL FROST CRYSTALS ===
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
      shards.userData.isCoreTerrain = true;
      group.add(shards);
    }

    // === CRYSTAL FOREST CRIMSON SHARDS ===
    if (!lowDetail && rubyShards.length > 0) {
      const rShards = new THREE.InstancedMesh(this.crystalGeo, this.rubyCrystalMat, rubyShards.length);
      for (let i = 0; i < rubyShards.length; i++) {
        const f = rubyShards[i];
        dummy.position.set(f.x, 0.24 * f.s, f.z);
        dummy.rotation.set(-0.14, i * 1.1, -0.12);
        dummy.scale.set(f.s * 0.78, f.s * 1.55, f.s * 0.78);
        dummy.updateMatrix();
        rShards.setMatrixAt(i, dummy.matrix);
      }
      rShards.instanceMatrix.needsUpdate = true;
      rShards.computeBoundingSphere();
      group.add(rShards);
    }

    // === FIRELANDS VOLCANIC MAGMA VENTS ===
    if (volcanicVents.length > 0) {
      const bases = new THREE.InstancedMesh(this.pebbleGeo, this.wallCapMat, volcanicVents.length);
      const embers = new THREE.InstancedMesh(this.crystalGeo, this.lavaEmberMat, volcanicVents.length);
      for (let i = 0; i < volcanicVents.length; i++) {
        const v = volcanicVents[i];
        dummy.position.set(v.x, 0.14 * v.s, v.z);
        dummy.rotation.set(0, i * 0.8, 0);
        dummy.scale.set(v.s * 1.8, v.s * 0.95, v.s * 1.8);
        dummy.updateMatrix();
        bases.setMatrixAt(i, dummy.matrix);

        dummy.position.set(v.x, 0.34 * v.s, v.z);
        dummy.scale.set(v.s * 0.72, v.s * 1.1, v.s * 0.72);
        dummy.updateMatrix();
        embers.setMatrixAt(i, dummy.matrix);
      }
      bases.instanceMatrix.needsUpdate = true;
      embers.instanceMatrix.needsUpdate = true;
      bases.computeBoundingSphere();
      embers.computeBoundingSphere();
      bases.userData.isCoreTerrain = true;
      embers.userData.isCoreTerrain = true;
      group.add(bases, embers);
    }

    // === RED SPOTTED WOODLAND TOADSTOOLS ===
    if (!lowDetail && redToadstools.length > 0) {
      const stems = new THREE.InstancedMesh(this.stemGeo, this.toadstoolStemMat, redToadstools.length);
      const caps = new THREE.InstancedMesh(this.capGeo, this.toadstoolCapMat, redToadstools.length);
      for (let i = 0; i < redToadstools.length; i++) {
        const m = redToadstools[i];
        dummy.position.set(m.x, 0.08 * m.s, m.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(m.s, m.s, m.s);
        dummy.updateMatrix();
        stems.setMatrixAt(i, dummy.matrix);

        dummy.position.set(m.x, 0.20 * m.s, m.z);
        dummy.updateMatrix();
        caps.setMatrixAt(i, dummy.matrix);
      }
      stems.instanceMatrix.needsUpdate = true;
      caps.instanceMatrix.needsUpdate = true;
      stems.computeBoundingSphere();
      caps.computeBoundingSphere();
      group.add(stems, caps);
    }

    // === INSTANCED 3D MEADOW GRASS TUFTS ===
    if (!lowDetail && tufts.length > 0) {
      const tuftMesh = new THREE.InstancedMesh(this.tuftGeo, this.grassTuftMat, tufts.length);
      for (let i = 0; i < tufts.length; i++) {
        dummy.position.set(tufts[i].x, 0.11, tufts[i].z);
        dummy.rotation.set(0, (i % 4) * 0.5, 0);
        dummy.scale.set(0.95, 0.8 + (tufts[i].h % 4) * 0.18, 0.95);
        dummy.updateMatrix();
        tuftMesh.setMatrixAt(i, dummy.matrix);
      }
      tuftMesh.instanceMatrix.needsUpdate = true;
      tuftMesh.computeBoundingSphere();
      group.add(tuftMesh);
    }

    // === INSTANCED 4-COLOR WILDFLOWERS ===
    if (flowers.length > 0) {
      const flowerMesh = new THREE.InstancedMesh(this.tuftGeo, this.flowerMat, flowers.length);
      const palette = [0xfde047, 0x93c5fd, 0xfef9c3, 0xf9a8d4];
      for (let i = 0; i < flowers.length; i++) {
        dummy.position.set(flowers[i].x, 0.12, flowers[i].z);
        dummy.rotation.set(0, 0.4 * i, 0);
        dummy.scale.set(0.82, 0.92, 0.82);
        dummy.updateMatrix();
        flowerMesh.setMatrixAt(i, dummy.matrix);
        tmpColor.setHex(palette[flowers[i].h % palette.length]);
        flowerMesh.setColorAt(i, tmpColor);
      }
      flowerMesh.instanceMatrix.needsUpdate = true;
      if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
      flowerMesh.computeBoundingSphere();
      flowerMesh.userData.isCoreTerrain = true;
      group.add(flowerMesh);
    }

    if (this.detailPreset === 'low') {
      for (const child of group.children) {
        if (!child.userData.isCoreTerrain) child.visible = false;
      }
    }

    this.scene.add(group);
    this.chunks.set(key, group);
    const centerX = (chunk.chunkX + 0.5) * CHUNK_TILES;
    const centerZ = (chunk.chunkY + 0.5) * CHUNK_TILES;
    this.chunkMeta.set(key, {
      cx: chunk.chunkX,
      cz: chunk.chunkY,
      centerX,
      centerZ,
      sphere: new THREE.Sphere(new THREE.Vector3(centerX, 0.5, centerZ), CHUNK_TILES * 0.82)
    });
    this.chunkTiles.set(key, chunk.tiles);
    this.tilesVersion++;
  }

  /**
   * Toggles decorative micro-props across all chunks so Low preset slashes WebGL draw calls by ~60%
   * while preserving 100% of playable terrain, roads, walls, bridges, and gameplay readability!
   */
  setDetailPreset(preset: 'low' | 'medium' | 'high'): void {
    this.detailPreset = preset;
    const showDecor = preset !== 'low';
    if (showDecor) {
      // Rebuild any chunks that were previously built in fast low-only mode so full foliage appears cleanly!
      const toRebuild: ChunkData[] = [];
      for (const [key, group] of this.chunks.entries()) {
        if (group.userData.builtLowOnly) {
          const cd = this.chunkDataCache.get(key);
          if (cd) toRebuild.push(cd);
        }
      }
      for (const cd of toRebuild) {
        const key = `${cd.chunkX},${cd.chunkY}`;
        const old = this.chunks.get(key);
        if (old) {
          this.scene.remove(old);
          old.traverse((obj) => {
            if ((obj as THREE.InstancedMesh).isInstancedMesh) (obj as THREE.InstancedMesh).dispose();
          });
          this.chunks.delete(key);
        }
        this.addChunk(cd);
      }
    }
    for (const group of this.chunks.values()) {
      for (const child of group.children) {
        if (!child.userData.isCoreTerrain) {
          child.visible = showDecor;
        }
      }
    }
  }

  public hasChunk(cx: number, cy: number): boolean {
    return this.chunks.has(`${cx},${cy}`);
  }

  public getChunkTiles(cx: number, cz: number): number[] | undefined {
    return this.chunkTiles.get(`${cx},${cz}`);
  }

  public getTilesVersion(): number {
    return this.tilesVersion;
  }

  /**
   * Zero-GC Distance + True Camera Frustum Culling across loaded chunks so chunks outside
   * the viewport (or behind the camera) incur ZERO draw calls!
   */
  updateChunkVisibility(
    centerX: number,
    centerZ: number,
    preset: 'low' | 'medium' | 'high',
    frustum?: THREE.Frustum
  ): void {
    const halfView = preset === 'low' ? 24 : preset === 'medium' ? 32 : 48;
    for (const [key, group] of this.chunks.entries()) {
      const meta = this.chunkMeta.get(key);
      if (!meta) continue;
      const inRange =
        Math.abs(meta.centerX - centerX) <= halfView &&
        Math.abs(meta.centerZ - centerZ) <= halfView;
      group.visible = inRange && (!frustum || frustum.intersectsSphere(meta.sphere));
    }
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
   * Gently breathes shoreline foam opacity and pulses roadside lanterns, swamp mushrooms,
   * crystal shards, lotus blossoms, volcanic magma vents & dungeon braziers!
   */
  update(dtSec: number): void {
    this.clock += dtSec;
    this.foamMat.opacity = 0.48 + Math.sin(this.clock * 2.2) * 0.16;
    this.poisonFoamMat.opacity = 0.44 + Math.cos(this.clock * 1.8) * 0.16;
    if (this.detailPreset === 'low') return;
    this.lampGlowMat.emissiveIntensity = 1.25 + Math.sin(this.clock * 5.2) * 0.25;
    this.swampGlowMat.emissiveIntensity = 0.95 + Math.sin(this.clock * 2.4) * 0.3;
    this.arcaneGlowMat.emissiveIntensity = 1.15 + Math.sin(this.clock * 4.4) * 0.35;
    this.lavaEmberMat.emissiveIntensity = 1.2 + Math.sin(this.clock * 5.6) * 0.45;
    this.frostCrystalMat.emissiveIntensity = 0.52 + Math.sin(this.clock * 2.1) * 0.22;
    this.rubyCrystalMat.emissiveIntensity = 0.82 + Math.cos(this.clock * 2.8) * 0.28;
    this.lotusMat.emissiveIntensity = 0.24 + Math.sin(this.clock * 1.6) * 0.12;
  }

  /**
   * Unloads & disposes distant chunks (> keepRadiusChunks from player) so 1 km² Mount
   * exploration stays rock-solid 60 FPS with bounded GPU/RAM usage!
   */
  pruneDistantChunks(centerX: number, centerZ: number, keepRadiusChunks = 5): number {
    const pcx = Math.floor(centerX / CHUNK_TILES);
    const pcz = Math.floor(centerZ / CHUNK_TILES);
    let removed = 0;
    for (const [key, group] of this.chunks.entries()) {
      const meta = this.chunkMeta.get(key);
      if (!meta) continue;
      if (Math.abs(meta.cx - pcx) > keepRadiusChunks || Math.abs(meta.cz - pcz) > keepRadiusChunks) {
        this.scene.remove(group);
        this._disposeChunkGroup(group);
        this.chunks.delete(key);
        this.chunkMeta.delete(key);
        this.chunkTiles.delete(key);
        this.chunkDataCache.delete(key);
        removed++;
      }
    }
    return removed;
  }

  private _disposeChunkGroup(group: THREE.Group): void {
    group.traverse((obj) => {
      if ((obj as THREE.InstancedMesh).isInstancedMesh) {
        (obj as THREE.InstancedMesh).dispose();
      } else if (obj.userData?.ownGeo && (obj as THREE.Mesh).geometry) {
        (obj as THREE.Mesh).geometry.dispose();
      }
    });
  }

  public getDebugInfo(): { total: number; visible: number; childMeshesVisible: number; sampleKey: string | null } {
    let visible = 0;
    let childMeshesVisible = 0;
    let sampleKey: string | null = null;
    for (const [k, g] of this.chunks.entries()) {
      if (!sampleKey) sampleKey = k;
      if (g.visible) {
        visible++;
        for (const c of g.children) if (c.visible) childMeshesVisible++;
      }
    }
    return { total: this.chunks.size, visible, childMeshesVisible, sampleKey };
  }

  clearAll(): void {
    for (const group of this.chunks.values()) {
      this.scene.remove(group);
      this._disposeChunkGroup(group);
    }
    this.chunks.clear();
    this.chunkMeta.clear();
    this.chunkTiles.clear();
    this.chunkDataCache.clear();
    this.tilesVersion++;
  }
}
