/**
 * Client-side Monster & Boss sprite with smooth movement interpolation,
 * AI state animation bobbing, elemental status tints (slow/burn), and HP bar.
 */
export class MonsterSprite {
  constructor(scene, data) {
    this.scene = scene;
    this.uid = data.uid;
    this.type = data.type;
    this.isBoss = Boolean(data.isBoss);
    this.targetX = data.x;
    this.targetY = data.y;
    this.bobPhase = Math.random() * Math.PI * 2;
    this.state = data.state || 'idle';

    this.container = scene.add.container(data.x, data.y);

    const texKey = scene.textures.exists(`mon_${data.type}`) ? `mon_${data.type}` : 'mon_slime';
    this.sprite = scene.add.sprite(0, 0, texKey, 0);
    this.sprite.setOrigin(0.5, 0.55);
    const fw = scene.textures.get(texKey)?.get(0)?.width || 64;
    this.sprite.setScale(fw >= 150 ? 0.42 : 0.5); // 160x160 towering Bosses & 64x64 monsters!
    this.sprite.setInteractive({ useHandCursor: true });
    this.sprite.setData('monsterUid', data.uid);

    // Play 4-frame animated monster/boss spritesheet!
    const animKey = `${texKey}_anim`;
    if (scene.anims.exists(animKey)) {
      this.sprite.play(animKey);
    }

    const barW = this.isBoss ? 54 : 30;
    const yOff = this.isBoss ? -38 : -22;

    if (this.isBoss) {
      this.aura = scene.add.circle(0, 2, 34, 0xfbbf24, 0.14);
      this.container.add(this.aura);
    }

    this.hpBg = scene.add.rectangle(0, yOff, barW, 5, 0x0f172a, 0.9);
    this.hpFill = scene.add.rectangle(-barW / 2 + 1, yOff, barW - 2, 3, this.isBoss ? 0xf59e0b : 0xef4444, 1).setOrigin(0, 0.5);
    this.barInnerW = barW - 2;

    this.label = scene.add.text(0, yOff - 5, data.name || data.type, {
      fontFamily: '"Courier New", monospace',
      fontSize: this.isBoss ? '12px' : '10px',
      fontStyle: 'bold',
      color: this.isBoss ? '#fde047' : '#fca5a5',
      stroke: '#090b10',
      strokeThickness: 3
    }).setOrigin(0.5, 1);

    this.container.add([this.sprite, this.hpBg, this.hpFill, this.label]);
    this.sync(data, true);
  }

  sync(data, snap = false) {
    if (data.x < this.targetX - 1) this.sprite.setFlipX(true);
    else if (data.x > this.targetX + 1) this.sprite.setFlipX(false);

    this.targetX = data.x;
    this.targetY = data.y;
    this.state = data.state || 'idle';

    if (snap) {
      this.container.setPosition(data.x, data.y);
    }

    const ratio = Math.max(0, Math.min(1, (data.hp || 0) / Math.max(1, data.maxHp || 1)));
    this.hpFill.width = Math.max(1, Math.round(this.barInnerW * ratio));

    if (data.state === 'take_damage') {
      this.sprite.setTint(0xffffff);
    } else if (data.burning) {
      this.sprite.setTint(0xfb923c);
    } else if (data.slowed) {
      this.sprite.setTint(0x7dd3fc);
    } else {
      this.sprite.clearTint();
    }
  }

  update(dtSec) {
    const t = Math.min(1, dtSec * 12);
    this.container.x += (this.targetX - this.container.x) * t;
    this.container.y += (this.targetY - this.container.y) * t;

    const speed = this.state === 'chase' || this.state === 'attack' ? 10 : 4;
    this.bobPhase += dtSec * speed;
    this.sprite.y = Math.sin(this.bobPhase) * (this.state === 'idle' ? 1.2 : 2.5);

    this.container.setDepth(15 + Math.floor(this.container.y * 0.01));
  }

  destroy() {
    this.container.destroy();
  }
}
