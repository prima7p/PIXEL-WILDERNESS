import { GAME_WIDTH, GAME_HEIGHT, DEFAULT_SETTINGS } from './config/clientConfig.js';
import { NetworkManager } from './network/NetworkManager.js';
import { AudioManager } from './managers/AudioManager.js';
import { UIManager } from './ui/UIManager.js';
import { BootScene } from './scenes/BootScene.js';
import { WorldScene } from './scenes/WorldScene.js';

/**
 * Pixel Wilderness Frontend Application Entry Point.
 * Bootstraps Phaser 3 (1280x720 crisp pixel-art renderer), NetworkManager,
 * AudioManager, and UIManager.
 */
class PixelWildernessApp {
  constructor() {
    this.settings = { ...DEFAULT_SETTINGS };
    this.state = {
      selfPlayerId: null,
      inventory: null,
      equipment: {},
      resources: {},
      quests: [],
      achievements: [],
      perkOffer: null
    };

    this.network = new NetworkManager();
    this.audio = new AudioManager();
    this.ui = new UIManager(this);

    window.PW_APP = this;
  }

  isModalBlockingCanvas() {
    return this.ui.activeScreen !== 'playing' || this.ui.hasOpenModal();
  }

  async start() {
    await this.network.loadCatalog();
    const restored = await this.network.restoreSession();
    if (restored) {
      try {
        await this.network.connectSocket();
      } catch {}
    }
    this.ui.syncAuthStatus();
    this.ui.homeFX?.updateHeroCard();
    this._bindNetworkToUI();

    // Launch Phaser 3 game instance at 1280x720 with crisp pixel art
    const config = {
      type: Phaser.AUTO,
      parent: 'game-container',
      width: GAME_WIDTH,
      height: GAME_HEIGHT,
      pixelArt: true,
      antialias: false,
      roundPixels: true,
      render: {
        pixelArt: true,
        antialias: false,
        roundPixels: true,
        powerPreference: 'high-performance'
      },
      backgroundColor: '#101720',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
      },
      scene: [BootScene, WorldScene]
    };

    this.phaserGame = new Phaser.Game(config);
  }

  _bindNetworkToUI() {
    const net = this.network;

    net.on('room:updated', (room) => {
      if (this.ui.activeScreen === 'screen-lobby') {
        this.ui.renderLobby(room);
      }
      this.ui.adminGMUI?.syncVisibility();
    });

    net.on('room:started', () => {
      this.ui.showScreen('playing');
      this.ui.chatUI.addMessage({
        system: true,
        text: 'Adventure started! Build your Sanctuary Core [B], lay traps & towers, and press Space/F for your Class Skill! Type /help for commands.'
      });
    });

    net.on('room:kicked', (ev) => {
      this.audio.stopBgm();
      window.PW_WORLD_SCENE?.resetWorld();
      this.ui.showScreen('screen-main-menu');
      this.ui.toast(ev.reason || 'Removed from room.', 'error');
    });

    net.on('world:init', (data) => {
      this.state.selfPlayerId = data.selfPlayerId;
      this.ui.hud.setOverviewMap(data.overviewMap);
      this.ui.showScreen('playing');
    });

    net.on('world:snapshot', (snap) => {
      this.ui.hud.updateSnapshot(snap, this.state.selfPlayerId, net.currentRoom?.code);
      if (!document.getElementById('panel-map').classList.contains('hidden')) {
        this.ui.questMapUI.renderWorldMap();
      }
      if (!document.getElementById('panel-character').classList.contains('hidden')) {
        this.ui.questMapUI.renderCharacterStats();
      }
    });

    net.on('inventory:update', ({ inventory, equipment, resources }) => {
      this.state.inventory = inventory;
      this.state.equipment = equipment || {};
      this.state.resources = resources || {};
      this.ui.hud.updateInventoryHUD(inventory, resources);
      if (!document.getElementById('panel-inventory').classList.contains('hidden')) {
        this.ui.inventoryUI.render();
      }
      if (!document.getElementById('panel-crafting').classList.contains('hidden')) {
        this.ui.craftingUI.render();
      }
    });

    net.on('quests:update', ({ quests, achievements }) => {
      this.state.quests = quests || [];
      this.state.achievements = achievements || [];
      if (!document.getElementById('panel-quests').classList.contains('hidden')) {
        this.ui.questMapUI.renderQuests();
      }
    });

    net.on('quest:completed', (q) => {
      this.audio.playSfx('levelup');
      this.ui.toast(`Quest Completed: ${q.title}! Open [Q] to claim reward!`, 'success');
    });

    net.on('achievement:unlocked', (ach) => {
      this.audio.playSfx('levelup');
      this.ui.toast(`🏆 Achievement Unlocked: ${ach.title}!`, 'success');
    });

    net.on('player:perk_offer', (offer) => {
      this.state.perkOffer = offer;
      this.ui.showPerkOffer(offer);
    });

    net.on('world:announcement', (ev) => {
      this.ui.hud.showAnnouncement(ev.text, ev.type);
      this.ui.chatUI.addMessage({ system: true, text: ev.text });
    });

    net.on('player:died', (ev) => {
      if (ev.playerId === this.state.selfPlayerId) {
        this.ui.hud.showAnnouncement(`You were defeated by ${ev.cause}! Respawning shortly...`, 'danger');
      }
    });

    net.on('player:respawned', (ev) => {
      if (ev.playerId === this.state.selfPlayerId) {
        this.ui.toast('Respawned safely at your base!', 'info');
      }
    });

    net.on('chat:message', (msg) => {
      this.ui.chatUI.addMessage(msg);
    });

    net.on('socket:disconnected', () => {
      if (this.ui.activeScreen === 'playing') {
        this.ui.toast('Connection lost — reconnecting automatically...', 'warning');
      }
    });

    net.on('socket:connected', () => {
      if (this.ui.activeScreen === 'playing') {
        this.ui.toast('Reconnected to server!', 'success');
      }
    });

    // Refresh icons once BootScene finishes generating pixel-art item icons
    window.addEventListener('pw:assets-ready', () => {
      if (this.state.inventory) {
        this.ui.hud.updateInventoryHUD(this.state.inventory, this.state.resources);
      }
    });
  }
}

const app = new PixelWildernessApp();
app.start().catch((err) => {
  console.error('Failed to initialize Pixel Wilderness:', err);
});
