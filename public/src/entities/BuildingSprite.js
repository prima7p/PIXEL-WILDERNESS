/**
 * 32-Bit Building & Animated Defensive Tower Sprite.
 * Plays 4-frame animations for all 6 Defensive Towers, Campfire, and Base Torch.
 */
export class BuildingSprite {
  constructor(scene, data) {
    this.scene = scene;
    this.uid = data.uid;
    this.data = data;

    this.container = scene.add.container(data.x, data.y);

    const texKey = scene.textures.exists(`bld_${data.type}`) ? `bld_${data.type}` : 'bld_wooden_wall';
    this.sprite = scene.add.sprite(0, data.isTower ? -9 : 0, texKey, 0);
    this.sprite.setOrigin(0.5, 0.5);
    if (data.isTower) {
      this.sprite.setScale(0.84);
    } else if (data.type !== 'floor' && data.type !== 'roof') {
      this.sprite.setScale(0.92);
    }
    this.sprite.setAngle(data.rotation || 0);
    this.sprite.setInteractive({ useHandCursor: true });
    this.sprite.setData('buildingUid', data.uid);

    // Play lively 4-frame 32-bit animations for Campfires, Torches, and all 6 Towers
    const animKey = `anim_${data.type}`;
    if (scene.anims.exists(animKey)) {
      this.sprite.play(animKey);
    }

    this.container.add(this.sprite);

    this.levelBadge = scene.add.text(12, data.isTower ? -22 : -15, `L${data.level || 1}`, {
      fontFamily: '"Courier New", monospace',
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#fef08a',
      backgroundColor: '#1e293b',
      padding: { x: 2, y: 1 }
    }).setOrigin(0.5);
    this.container.add(this.levelBadge);

    this.hpBg = scene.add.rectangle(0, 17, 28, 4, 0x0f172a, 0.9);
    this.hpFill = scene.add.rectangle(-13, 17, 26, 2, 0x38bdf8, 1).setOrigin(0, 0.5);
    this.container.add([this.hpBg, this.hpFill]);

    this.readyDot = scene.add.circle(0, -14, 4, 0xef4444, 1).setVisible(false);
    this.container.add(this.readyDot);

    this.updateData(data);
  }

  updateData(data) {
    this.data = data;
    this.sprite.setAngle(data.rotation || 0);
    this.levelBadge.setText(`L${data.level || 1}`);
    this.levelBadge.setVisible(data.isTower || data.level > 1);

    const ratio = Math.max(0, Math.min(1, data.hp / Math.max(1, data.maxHp)));
    const damaged = ratio < 0.99;
    this.hpBg.setVisible(damaged);
    this.hpFill.setVisible(damaged);
    this.hpFill.width = Math.max(1, Math.round(26 * ratio));
    this.hpFill.setFillStyle(ratio < 0.35 ? 0xef4444 : 0x38bdf8);

    this.readyDot.setVisible(Boolean(data.type === 'farm_plot' && data.state?.ready));

    if (data.type === 'floor' || data.type === 'farm_plot') {
      this.container.setDepth(5);
    } else if (data.type === 'roof') {
      this.container.setDepth(200);
      this.sprite.setAlpha(0.72);
    } else {
      this.container.setDepth(15 + Math.floor(data.y * 0.01));
    }
  }

  pulseFire() {
    const baseScale = this.data.isTower ? 0.84 : 0.92;
    this.scene.tweens.add({
      targets: this.sprite,
      scaleX: baseScale * 1.18,
      scaleY: baseScale * 0.9,
      duration: 75,
      yoyo: true
    });
  }

  destroy() {
    this.container.destroy();
  }
}
