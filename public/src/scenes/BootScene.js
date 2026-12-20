import { AssetGenerator } from '../managers/AssetGenerator.js';

/**
 * BootScene: generates all crisp 16-bit pixel-art textures & animations
 * once on startup, exposes item icon URLs to HTML UI, and enters WorldScene.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  create() {
    const generator = new AssetGenerator(this);
    generator.generateAll();

    // Share generated 24x24 pixel-art item icons with the HTML UI overlay
    window.PW_ITEM_ICONS = generator.itemIconDataUrls;
    window.dispatchEvent(new CustomEvent('pw:assets-ready'));

    this.scene.start('WorldScene');
  }
}
