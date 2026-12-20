import { TILE_SIZE, CHUNK_TILES } from '../config/clientConfig.js';

/**
 * Renders server-streamed 16x16 terrain chunks into single cached 512x512 canvas images
 * for ultra-fast 60 FPS open-world rendering.
 */
export class ChunkRenderer {
  constructor(scene) {
    this.scene = scene;
    this.chunkImages = new Map(); // "cx,cy" -> Phaser.GameObjects.Image
  }

  renderChunk(chunk) {
    const key = `${chunk.chunkX},${chunk.chunkY}`;
    if (this.chunkImages.has(key)) return;

    const worldSizePx = CHUNK_TILES * TILE_SIZE; // 512 world px
    const hdTilePx = TILE_SIZE; // Native 32x32 tile density (4x lighter VRAM & zero chunk-stream stutter!)
    const canvasPx = CHUNK_TILES * hdTilePx; // 512px cached chunk
    const texKey = `chunk_${chunk.chunkX}_${chunk.chunkY}`;

    if (this.scene.textures.exists(texKey)) {
      this.scene.textures.remove(texKey);
    }

    const canvas = document.createElement('canvas');
    canvas.width = canvasPx;
    canvas.height = canvasPx;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    for (let ly = 0; ly < CHUNK_TILES; ly++) {
      for (let lx = 0; lx < CHUNK_TILES; lx++) {
        const tileId = chunk.tiles[ly * CHUNK_TILES + lx] ?? 0;
        const tileTex = this.scene.textures.get(`tile_${tileId}`);
        const sourceImg = tileTex?.getSourceImage();
        const px = lx * hdTilePx;
        const py = ly * hdTilePx;
        if (sourceImg) {
          ctx.drawImage(sourceImg, px, py, hdTilePx, hdTilePx);
        }

        // Crisp Pixel Shoreline Foam & 2.5D Wall Drop Shadows
        const up = ly > 0 ? chunk.tiles[(ly - 1) * CHUNK_TILES + lx] : tileId;
        const down = ly < CHUNK_TILES - 1 ? chunk.tiles[(ly + 1) * CHUNK_TILES + lx] : tileId;
        const left = lx > 0 ? chunk.tiles[ly * CHUNK_TILES + (lx - 1)] : tileId;
        const right = lx < CHUNK_TILES - 1 ? chunk.tiles[ly * CHUNK_TILES + (lx + 1)] : tileId;

        const isWater = tileId === 2 || tileId === 4;
        if (isWater) {
          ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
          if (up !== 2 && up !== 4) ctx.fillRect(px, py, hdTilePx, 3);
          if (down !== 2 && down !== 4) ctx.fillRect(px, py + hdTilePx - 3, hdTilePx, 3);
          if (left !== 2 && left !== 4) ctx.fillRect(px, py, 3, hdTilePx);
          if (right !== 2 && right !== 4) ctx.fillRect(px + hdTilePx - 3, py, 3, hdTilePx);
        }

        // Stepped 2.5D South Drop-Shadow below Dungeon Walls (zero gradient creation per tile!)
        if (up === 10 && tileId !== 10) {
          ctx.fillStyle = 'rgba(6, 5, 14, 0.48)';
          ctx.fillRect(px, py, hdTilePx, 6);
          ctx.fillStyle = 'rgba(6, 5, 14, 0.22)';
          ctx.fillRect(px, py + 6, hdTilePx, 5);
        }

        // Subtle Poison Pool glowing rim
        if (tileId === 8 && (up !== 8 || down !== 8 || left !== 8 || right !== 8)) {
          ctx.fillStyle = 'rgba(163, 230, 53, 0.25)';
          ctx.fillRect(px, py, hdTilePx, 2);
        }
      }
    }

    this.scene.textures.addCanvas(texKey, canvas);
    const img = this.scene.add.image(chunk.chunkX * worldSizePx, chunk.chunkY * worldSizePx, texKey);
    img.setOrigin(0, 0);
    img.setDisplaySize(worldSizePx, worldSizePx);
    img.setDepth(0);
    this.chunkImages.set(key, img);
  }

  clearAll() {
    for (const img of this.chunkImages.values()) {
      const texKey = img.texture?.key;
      img.destroy();
      if (texKey && this.scene.textures.exists(texKey)) {
        this.scene.textures.remove(texKey);
      }
    }
    this.chunkImages.clear();
  }
}
