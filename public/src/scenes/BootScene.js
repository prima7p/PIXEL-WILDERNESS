import { AssetGenerator } from '../managers/AssetGenerator.js';

/**
 * BootScene:
 * 1) Reads public/assets/manifest.json for optional custom Aseprite, Spritesheet, PNG, or Audio overrides.
 * 2) Generates crisp HD 64x64 procedural pixel-art tiles, 30-frame class heroes, 4-frame animated monsters/bosses,
 *    and animated towers/core for any keys not overridden by external assets.
 * 3) Exposes HD item icon data URLs to HTML UI and enters WorldScene.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
    this.loadedAsepriteKeys = [];
    this.loadedSheetDefs = [];
  }

  preload() {
    this.load.json('pw_asset_manifest', '/assets/manifest.json');
  }

  create() {
    const manifest = this.cache.json.get('pw_asset_manifest') || {};
    const queued = this._queueManifestOverrides(manifest);

    if (queued > 0) {
      this.load.once('complete', () => this._finalizeBoot());
      this.load.start();
    } else {
      this._finalizeBoot();
    }
  }

  _queueManifestOverrides(manifest) {
    let count = 0;

    // 1. Aseprite sheets: { key: { png: "/assets/...", json: "/assets/..." } }
    for (const [key, spec] of Object.entries(manifest.aseprite || {})) {
      if (spec?.png && spec?.json) {
        this.load.aseprite(key, spec.png, spec.json);
        this.loadedAsepriteKeys.push(key);
        count++;
      }
    }

    // 2. Custom Spritesheets: { key: { path, frameWidth, frameHeight, anims? } }
    for (const [key, spec] of Object.entries(manifest.spritesheets || {})) {
      if (spec?.path && spec?.frameWidth && spec?.frameHeight) {
        this.load.spritesheet(key, spec.path, {
          frameWidth: Number(spec.frameWidth),
          frameHeight: Number(spec.frameHeight)
        });
        this.loadedSheetDefs.push({ key, anims: spec.anims || [] });
        count++;
      }
    }

    // 3. Static single-image overrides across categorized or flat buckets
    const imageBuckets = [
      manifest.images,
      manifest.sprites,
      manifest.tiles,
      manifest.monsters,
      manifest.towers,
      manifest.buildings,
      manifest.ui
    ];
    for (const bucket of imageBuckets) {
      if (!bucket || typeof bucket !== 'object') continue;
      for (const [key, url] of Object.entries(bucket)) {
        if (typeof url === 'string' && url.length > 0) {
          this.load.image(key, url);
          count++;
        }
      }
    }

    // 4. Optional custom audio files
    for (const [key, url] of Object.entries(manifest.audio || {})) {
      if (typeof url === 'string' && url.length > 0) {
        this.load.audio(key, url);
        count++;
      }
    }

    return count;
  }

  _finalizeBoot() {
    // Auto-create animations from any custom Aseprite files
    for (const key of this.loadedAsepriteKeys) {
      if (this.textures.exists(key)) {
        try {
          this.anims.createFromAseprite(key);
        } catch {}
      }
    }

    // Auto-create animations defined for custom spritesheets
    for (const sheet of this.loadedSheetDefs) {
      if (!this.textures.exists(sheet.key)) continue;
      for (const a of sheet.anims) {
        if (!a?.key || this.anims.exists(a.key)) continue;
        this.anims.create({
          key: a.key,
          frames: this.anims.generateFrameNumbers(sheet.key, { start: a.start || 0, end: a.end || 0 }),
          frameRate: a.frameRate || 8,
          repeat: a.repeat ?? -1
        });
      }
    }

    // Generate HD 64x64 procedural textures & animations for all non-overridden keys
    const generator = new AssetGenerator(this);
    generator.generateAll();

    // Share generated pixel-art item icons and HD metadata with HTML UI overlay
    window.PW_ITEM_ICONS = generator.itemIconDataUrls;
    window.PW_HD_SPRITES = {
      resolution: 64,
      playerFrameSize: generator.playerFrameSize,
      playerAnimRanges: generator.playerAnimRanges
    };
    window.dispatchEvent(new CustomEvent('pw:assets-ready'));

    this.scene.start('WorldScene');
  }
}
