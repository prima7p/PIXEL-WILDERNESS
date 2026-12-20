/**
 * Client-side synchronized multiplayer Player entity with smooth interpolation,
 * all 8 pixel-art animations, name tag, level, and health bar.
 */
export class PlayerSprite {
  constructor(scene, data, isLocal = false) {
    this.scene = scene;
    this.id = data.id;
    this.isLocal = isLocal;
    this.characterClass = data.characterClass || 'ranger';
    this.skinColor = data.skinColor || 'emerald';
    this.textureKey = `player_${this.characterClass}_${this.skinColor}`;

    this.targetX = data.x;
    this.targetY = data.y;
    this.currentAnim = 'idle';

    this.container = scene.add.container(data.x, data.y);
    this.container.setDepth(20);

    this.sprite = scene.add.sprite(0, 0, this.textureKey, 0);
    this.sprite.setOrigin(0.5, 0.55);
    this.sprite.setScale(0.5); // HD 64x64 crisp 2x density in 32px world grid

    // Name tag + Level
    const labelColor = isLocal ? '#fde047' : '#e2e8f0';
    this.nameTag = scene.add.text(0, -28, `${data.name} Lv.${data.level || 1}`, {
      fontFamily: '"Courier New", monospace',
      fontSize: '11px',
      fontStyle: 'bold',
      color: labelColor,
      stroke: '#0b0e14',
      strokeThickness: 3
    }).setOrigin(0.5, 1);

    // Shield aura (Knight Aegis Slam)
    this.shieldRing = scene.add.circle(0, 0, 20, 0xfacc15, 0.12)
      .setStrokeStyle(2, 0xfde047, 0.85)
      .setVisible(false);

    // Compact health bar above head
    this.hpBg = scene.add.rectangle(0, -22, 30, 4, 0x111827, 0.85);
    this.hpFill = scene.add.rectangle(-14, -22, 28, 2, isLocal ? 0x4ade80 : 0x60a5fa, 1).setOrigin(0, 0.5);

    this.container.add([this.shieldRing, this.sprite, this.hpBg, this.hpFill, this.nameTag]);
    this.sync(data, true);
  }

  sync(data, snap = false) {
    this.targetX = data.x;
    this.targetY = data.y;
    if (snap) {
      this.container.setPosition(data.x, data.y);
    }

    // Update sprite sheet if class/skin changed
    const nextKey = `player_${data.characterClass || 'ranger'}_${data.skinColor || 'emerald'}`;
    if (nextKey !== this.textureKey && this.scene.textures.exists(nextKey)) {
      this.textureKey = nextKey;
      this.sprite.setTexture(nextKey);
    }

    this.sprite.setFlipX(data.facing === 'left');
    const nextTag = `${data.name} Lv.${data.level || 1}`;
    if (this._lastNameTag !== nextTag) {
      this._lastNameTag = nextTag;
      this.nameTag.setText(nextTag);
    }

    const ratio = Math.max(0, Math.min(1, (data.hp || 0) / Math.max(1, data.maxHp || 100)));
    this.hpFill.width = Math.round(28 * ratio);
    this.hpFill.setFillStyle(ratio < 0.3 ? 0xef4444 : this.isLocal ? 0x4ade80 : 0x60a5fa);

    // Poison tint & Knight Shield ring visual feedback
    if (data.poisoned) {
      this.sprite.setTint(0xa3e635);
    } else {
      this.sprite.clearTint();
    }
    this.shieldRing.setVisible(Boolean(data.shielded));

    // Play synchronized 8-state animation
    const animName = data.anim || 'idle';
    const animKey = `${this.textureKey}_${animName}`;
    if (this.currentAnim !== animName || (!this.sprite.anims.isPlaying && ['idle', 'walk', 'run'].includes(animName))) {
      this.currentAnim = animName;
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
  }

  destroy() {
    this.container.destroy();
  }
}
