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

    for (let ly = 0; ly < CHUNK_TILES; ly++) {
      for (let lx = 0; lx < CHUNK_TILES; lx++) {
        const tileId = chunk.tiles[ly * CHUNK_TILES + lx] ?? 0;
        const tileTex = this.scene.textures.get(`tile_${tileId}`);
        const sourceImg = tileTex?.getSourceImage();
        if (sourceImg) {
          ctx.drawImage(sourceImg, lx * TILE_SIZE, ly * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    this.scene.textures.addCanvas(texKey, canvas);
    const img = this.scene.add.image(chunk.chunkX * sizePx, chunk.chunkY * sizePx, texKey);
    img.setOrigin(0, 0);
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
