import { TILE_SIZE, CHUNK_TILES } from '../config/clientConfig.js';

/**
 * Renders server-streamed 16x16 terrain chunks into cached 512x512 canvases
 * using multi-variant 16-bit tiles + organic shoreline foam & dungeon wall shadows!
 */
export class ChunkRenderer {
  constructor(scene) {
    this.scene = scene;
    this.chunkImages = new Map();
  }

  _tileVariant(gx, gy) {
    const h = Math.abs(Math.imul(gx, 374761393) ^ Math.imul(gy, 668265263));
    const r = h % 12;
    if (r < 5) return 0;
    if (r < 8) return 1;
    if (r < 10) return 2;
    return 3;
  }

  renderChunk(chunk) {
    const key = `${chunk.chunkX},${chunk.chunkY}`;
    if (this.chunkImages.has(key)) return;

    const sizePx = CHUNK_TILES * TILE_SIZE;
    const texKey = `chunk_${chunk.chunkX}_${chunk.chunkY}`;

    if (this.scene.textures.exists(texKey)) {
      this.scene.textures.remove(texKey);
    }

    const canvas = document.createElement('canvas');
    canvas.width = sizePx;
    canvas.height = sizePx;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    const baseTx = chunk.chunkX * CHUNK_TILES;
    const baseTy = chunk.chunkY * CHUNK_TILES;

    const tileAt = (lx, ly) => {
      if (lx < 0 || ly < 0 || lx >= CHUNK_TILES || ly >= CHUNK_TILES) return null;
      return chunk.tiles[ly * CHUNK_TILES + lx];
    };

    for (let ly = 0; ly < CHUNK_TILES; ly++) {
      for (let lx = 0; lx < CHUNK_TILES; lx++) {
        const tileId = chunk.tiles[ly * CHUNK_TILES + lx] ?? 0;
        const variant = this._tileVariant(baseTx + lx, baseTy + ly);
        const variantKey = `tile_${tileId}_${variant}`;
        const tex = this.scene.textures.exists(variantKey)
          ? this.scene.textures.get(variantKey)
          : this.scene.textures.get(`tile_${tileId}`);
        const sourceImg = tex?.getSourceImage();
        const px = lx * TILE_SIZE;
        const py = ly * TILE_SIZE;
        if (sourceImg) {
          ctx.drawImage(sourceImg, px, py, TILE_SIZE, TILE_SIZE);
        }

        // Crisp 16-bit shoreline foam where water meets land
        if (tileId === 2 || tileId === 4) {
          const isWater = (t) => t === null || t === 2 || t === 4;
          ctx.fillStyle = 'rgba(219, 244, 255, 0.55)';
          if (!isWater(tileAt(lx, ly - 1))) ctx.fillRect(px, py, TILE_SIZE, 3);
          if (!isWater(tileAt(lx, ly + 1))) ctx.fillRect(px, py + TILE_SIZE - 2, TILE_SIZE, 2);
          if (!isWater(tileAt(lx - 1, ly))) ctx.fillRect(px, py, 3, TILE_SIZE);
          if (!isWater(tileAt(lx + 1, ly))) ctx.fillRect(px + TILE_SIZE - 2, py, 2, TILE_SIZE);
        }

        // Subtle drop-shadow under Dungeon Walls onto Dungeon Floor
        if (tileId !== 10 && tileAt(lx, ly - 1) === 10) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
          ctx.fillRect(px, py, TILE_SIZE, 7);
        }
      }
    }

    this.scene.textures.addCanvas(texKey, canvas);
    const img = this.scene.add.image(chunk.chunkX * sizePx, chunk.chunkY * sizePx, texKey);
    img.setOrigin(0, 0);
    img.setDepth(0);
    this.chunkImages.set(key, { img, cx: chunk.chunkX, cy: chunk.chunkY, texKey });

    // Prevent unbounded 512x512 CanvasTexture GPU/RAM OOM on the 64x64 world map!
    if (this.chunkImages.size > 42) {
      this.pruneDistantChunks(chunk.chunkX, chunk.chunkY, 5);
    }
  }

  pruneDistantChunks(centerCx, centerCy, maxRadius = 5) {
    for (const [key, entry] of this.chunkImages.entries()) {
      if (Math.abs(entry.cx - centerCx) > maxRadius || Math.abs(entry.cy - centerCy) > maxRadius) {
        entry.img.destroy();
        if (entry.texKey && this.scene.textures.exists(entry.texKey)) {
          this.scene.textures.remove(entry.texKey);
        }
        this.chunkImages.delete(key);
      }
    }
  }

  clearAll() {
    for (const entry of this.chunkImages.values()) {
      entry.img.destroy();
      if (entry.texKey && this.scene.textures.exists(entry.texKey)) {
        this.scene.textures.remove(entry.texKey);
      }
    }
    this.chunkImages.clear();
  }
}
