/**
 * Client-side Building and Defensive Tower sprite with rotation,
 * upgrade level badge, damage HP bar, and farm ready indicator.
 */
export class BuildingSprite {
  constructor(scene, data) {
    this.scene = scene;
    this.uid = data.uid;
    this.data = data;

    this.container = scene.add.container(data.x, data.y);

    const texKey = scene.textures.exists(`bld_${data.type}`) ? `bld_${data.type}` : 'bld_wooden_wall';
    this.sprite = scene.add.sprite(0, data.isTower || data.type === 'base_core' ? -6 : 0, texKey, 0);
    this.sprite.setOrigin(0.5, 0.5);
    const frameW = scene.textures.get(texKey)?.get(0)?.width || 64;
    this.baseScale = frameW >= 120 ? 0.28 : frameW >= 60 ? 0.5 : 1.0;
    this.sprite.setScale(this.baseScale); // Adaptive crisp scaling for 128x160 towers/core & 64x64 buildings
    this.sprite.setAngle(data.rotation || 0);
    this.sprite.setInteractive({ useHandCursor: true });
    this.sprite.setData('buildingUid', data.uid);

    // Play 4-frame looping animation for Sanctuary Core, Campfire, Torch & Elemental Towers
    const animKey = `${texKey}_anim`;
    if (scene.anims.exists(animKey)) {
      this.sprite.play(animKey);
    }

    // Aura ring for Sanctuary Core, Warhorn Beacon & Engineer Overdrive Towers (zero-cost vector vs heavy GPU glow FBO!)
    this.auraRing = scene.add.circle(0, 0, data.type === 'base_core' ? 24 : 20, data.type === 'base_core' ? 0x38bdf8 : 0xfacc15, 0.14)
      .setStrokeStyle(1.5, data.type === 'base_core' ? 0x38bdf8 : 0xfacc15, 0.75)
      .setVisible(data.type === 'base_core');

    this.container.add([this.auraRing, this.sprite]);

    // Upgrade level badge
    this.levelBadge = scene.add.text(11, -15, `L${data.level || 1}`, {
      fontFamily: '"Courier New", monospace',
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#fef08a',
      backgroundColor: '#1e293b',
      padding: { x: 2, y: 1 }
    }).setOrigin(0.5);
    this.container.add(this.levelBadge);

    // Health bar (shown when damaged)
    this.hpBg = scene.add.rectangle(0, 17, 28, 4, 0x0f172a, 0.9);
    this.hpFill = scene.add.rectangle(-13, 17, 26, 2, 0x38bdf8, 1).setOrigin(0, 0.5);
    this.container.add([this.hpBg, this.hpFill]);

    // Ready harvest indicator for Farm Plots
    this.readyDot = scene.add.circle(0, -14, 4, 0xef4444, 1).setVisible(false);
    this.container.add(this.readyDot);

    this.updateData(data);
  }

  updateData(data) {
    this.data = data;
    this.sprite.setAngle(data.rotation || 0);
    const nextLvText = `L${data.level || 1}`;
    if (this._lastLvText !== nextLvText) {
      this._lastLvText = nextLvText;
      this.levelBadge.setText(nextLvText);
    }
    this.levelBadge.setVisible(data.isTower || data.level > 1);

    const ratio = Math.max(0, Math.min(1, data.hp / Math.max(1, data.maxHp)));
    const damaged = ratio < 0.99;
    this.hpBg.setVisible(damaged);
    this.hpFill.setVisible(damaged);
    this.hpFill.width = Math.max(1, Math.round(26 * ratio));
    this.hpFill.setFillStyle(ratio < 0.35 ? 0xef4444 : 0x38bdf8);

    this.readyDot.setVisible(Boolean(data.type === 'farm_plot' && data.state?.ready));
    this.auraRing.setVisible(Boolean(data.type === 'base_core' || data.type === 'aura_tower' || data.overdriveActive));
    if (data.overdriveActive || data.type === 'aura_tower') {
      this.auraRing.setFillStyle(0xfacc15, 0.16).setStrokeStyle(2, 0xfde047, 0.9);
    } else if (data.type === 'base_core') {
      this.auraRing.setFillStyle(0x38bdf8, 0.14).setStrokeStyle(1.5, 0x7dd3fc, 0.8);
    }

    // Depth layering: floors & traps below players/monsters, roofs above players, walls/towers Y-sorted
    if (data.type === 'floor' || data.type === 'farm_plot') {
      this.container.setDepth(5);
    } else if (data.type === 'spike_trap' || data.type === 'slime_trap') {
      this.container.setDepth(6);
    } else if (data.type === 'roof') {
      this.container.setDepth(200);
      this.sprite.setAlpha(0.72);
    } else {
      this.container.setDepth(15 + Math.floor(data.y * 0.01));
    }
  }

  pulseFire() {
    this.scene.tweens.add({
      targets: this.sprite,
      scaleX: this.baseScale * 1.18,
      scaleY: this.baseScale * 0.9,
      duration: 75,
      yoyo: true
    });
  }

  destroy() {
    this.container.destroy();
  }
}
