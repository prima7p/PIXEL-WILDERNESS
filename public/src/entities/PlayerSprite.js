/**
 * 32-Bit Synchronized Multiplayer Player Entity.
 * Renders 48x48 multi-tone pixel-art heroes with all 8 animations,
 * live visible equipped Armor & Weapons (synced across multiplayer!),
 * smooth movement interpolation, name tag, level, and health bar.
 */
export class PlayerSprite {
  constructor(scene, data, isLocal = false) {
    this.scene = scene;
    this.id = data.id;
    this.isLocal = isLocal;
    this.characterClass = data.characterClass || 'ranger';
    this.skinColor = data.skinColor || 'emerald';
    const preferredKey = `player_${this.characterClass}_${this.skinColor}`;
    const fallbackSkinKey = `player_ranger_${this.skinColor}`;
    this.textureKey = scene.textures.exists(preferredKey)
      ? preferredKey
      : scene.textures.exists(fallbackSkinKey)
      ? fallbackSkinKey
      : 'player_ranger_emerald';

    this.targetX = data.x;
    this.targetY = data.y;
    this.currentAnim = 'idle';
    this.facingLeft = false;
    this.swingPhase = 0;

    this.container = scene.add.container(data.x, data.y);
    this.container.setDepth(20);

    // 48x48 32-bit hero sprite scaled cleanly to 32px world grid
    this.sprite = scene.add.sprite(0, 0, this.textureKey, 0);
    this.sprite.setOrigin(0.5, 0.58);
    this.sprite.setScale(0.84);

    // Visible Equipped Armor Overlay (Leather / Iron Plate)
    this.armorOverlay = scene.add.image(0, 2, 'eq_leather_armor')
      .setOrigin(0.5, 0.5)
      .setScale(0.82)
      .setVisible(false);

    // Visible Equipped Weapon Overlay (Swords / Dragonfire Blade / Hunter Bow)
    this.weaponOverlay = scene.add.image(13, 0, 'eq_wooden_sword')
      .setOrigin(0.25, 0.75)
      .setScale(0.88)
      .setVisible(false);

    // Name tag + Level
    const labelColor = isLocal ? '#fde047' : '#e2e8f0';
    this.nameTag = scene.add.text(0, -33, `${data.name} Lv.${data.level || 1}`, {
      fontFamily: '"Courier New", monospace',
      fontSize: '11px',
      fontStyle: 'bold',
      color: labelColor,
      stroke: '#0b0e14',
      strokeThickness: 3
    }).setOrigin(0.5, 1);

    // Compact health bar above head
    this.hpBg = scene.add.rectangle(0, -27, 32, 4, 0x111827, 0.88);
    this.hpFill = scene.add.rectangle(-15, -27, 30, 2, isLocal ? 0x4ade80 : 0x60a5fa, 1).setOrigin(0, 0.5);

    this.container.add([this.sprite, this.armorOverlay, this.weaponOverlay, this.hpBg, this.hpFill, this.nameTag]);
    this.sync(data, true);
  }

  sync(data, snap = false) {
    this.targetX = data.x;
    this.targetY = data.y;
    if (snap) {
      this.container.setPosition(data.x, data.y);
    }

    const nextKey = `player_${data.characterClass || 'ranger'}_${data.skinColor || 'emerald'}`;
    if (nextKey !== this.textureKey && this.scene.textures.exists(nextKey)) {
      this.textureKey = nextKey;
      this.sprite.setTexture(nextKey);
    }

    this.facingLeft = data.facing === 'left';
    this.sprite.setFlipX(this.facingLeft);
    this.nameTag.setText(`${data.name} Lv.${data.level || 1}`);

    const ratio = Math.max(0, Math.min(1, (data.hp || 0) / Math.max(1, data.maxHp || 100)));
    this.hpFill.width = Math.round(30 * ratio);
    this.hpFill.setFillStyle(ratio < 0.3 ? 0xef4444 : this.isLocal ? 0x4ade80 : 0x60a5fa);

    // Sync visible 32-bit equipped Armor & Weapon
    const alive = data.alive !== false;
    const eq = data.equipment || {};

    if (alive && eq.armor && this.scene.textures.exists(`eq_${eq.armor}`)) {
      this.armorOverlay.setTexture(`eq_${eq.armor}`).setVisible(true);
    } else {
      this.armorOverlay.setVisible(false);
    }

    if (alive && eq.weapon && this.scene.textures.exists(`eq_${eq.weapon}`)) {
      this.weaponOverlay.setTexture(`eq_${eq.weapon}`).setVisible(true);
      this.weaponOverlay.setFlipX(this.facingLeft);
      this.weaponOverlay.setPosition(this.facingLeft ? -13 : 13, 3);
    } else {
      this.weaponOverlay.setVisible(false);
    }

    if (data.poisoned) {
      this.sprite.setTint(0xa3e635);
    } else {
      this.sprite.clearTint();
    }

    const animName = data.anim || 'idle';
    const animKey = `${this.textureKey}_${animName}`;
    if (this.currentAnim !== animName || (!this.sprite.anims.isPlaying && ['idle', 'walk', 'run'].includes(animName))) {
      this.currentAnim = animName;
      if (animName === 'attack') this.swingPhase = 1.0;
      if (this.scene.anims.exists(animKey)) {
        this.sprite.play(animKey, true);
      }
    }
  }

  update(dtSec) {
    const t = Math.min(1, dtSec * 14);
    this.container.x += (this.targetX - this.container.x) * t;
    this.container.y += (this.targetY - this.container.y) * t;
    this.container.setDepth(15 + Math.floor(this.container.y * 0.01));

    // Smooth weapon swing motion on attack
    if (this.weaponOverlay.visible) {
      if (this.swingPhase > 0) {
        this.swingPhase = Math.max(0, this.swingPhase - dtSec * 5.2);
        const dir = this.facingLeft ? -1 : 1;
        this.weaponOverlay.setAngle(dir * Math.sin(this.swingPhase * Math.PI) * 75);
      } else {
        this.weaponOverlay.setAngle(0);
      }
    }
  }

  destroy() {
    this.container.destroy();
  }
}
