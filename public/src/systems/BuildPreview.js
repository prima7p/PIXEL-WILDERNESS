import { TILE_SIZE } from '../config/clientConfig.js';

/**
 * Grid-snapped Building & Tower ghost placement preview with
 * rotation (R key) and live tower range indicator circle.
 */
export class BuildPreview {
  constructor(scene) {
    this.scene = scene;
    this.activeType = null;
    this.rotation = 0;
    this.gridX = 0;
    this.gridY = 0;

    this.container = scene.add.container(0, 0).setDepth(420).setVisible(false);
    this.rangeCircle = scene.add.circle(0, 0, 200, 0x38bdf8, 0.08).setStrokeStyle(1.5, 0x38bdf8, 0.55);
    this.gridBox = scene.add.rectangle(0, 0, TILE_SIZE, TILE_SIZE, 0x4ade80, 0.2).setStrokeStyle(2, 0x4ade80, 0.9);
    this.ghostSprite = scene.add.image(0, 0, 'bld_wooden_wall').setScale(0.5).setAlpha(0.7);
    this.container.add([this.rangeCircle, this.gridBox, this.ghostSprite]);
  }

  enter(buildingType, buildingDef) {
    this.activeType = buildingType;
    this.rotation = 0;
    const texKey = this.scene.textures.exists(`bld_${buildingType}`) ? `bld_${buildingType}` : 'bld_wooden_wall';
    this.ghostSprite.setTexture(texKey, 0);
    const fw = this.scene.textures.get(texKey)?.get(0)?.width || 64;
    this.ghostSprite.setScale(fw >= 120 ? 0.28 : fw >= 60 ? 0.5 : 1.0);
    this.ghostSprite.setAngle(0);
    this.ghostSprite.setY(buildingDef?.isTower || buildingType === 'base_core' ? -6 : 0);

    if (buildingDef?.isTower && buildingDef.range) {
      this.rangeCircle.setRadius(buildingDef.range).setVisible(true);
    } else {
      this.rangeCircle.setVisible(false);
    }
    this.container.setVisible(true);
  }

  rotate() {
    if (!this.activeType) return;
    this.rotation = (this.rotation + 90) % 360;
    this.ghostSprite.setAngle(this.rotation);
  }

  cancel() {
    this.activeType = null;
    this.container.setVisible(false);
  }

  update(worldX, worldY, playerX, playerY) {
    if (!this.activeType) return;
    this.gridX = Math.floor(worldX / TILE_SIZE);
    this.gridY = Math.floor(worldY / TILE_SIZE);

    const cx = this.gridX * TILE_SIZE + TILE_SIZE / 2;
    const cy = this.gridY * TILE_SIZE + TILE_SIZE / 2;
    this.container.setPosition(cx, cy);

    const inRange = Math.hypot(cx - playerX, cy - playerY) <= 220;
    this.gridBox.setFillStyle(inRange ? 0x4ade80 : 0xef4444, 0.22);
    this.gridBox.setStrokeStyle(2, inRange ? 0x4ade80 : 0xef4444, 0.9);
  }
}
