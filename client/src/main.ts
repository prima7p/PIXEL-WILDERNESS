import './styles/main.css';
import { DEFAULT_SETTINGS } from './core/constants.ts';
import type {
  BuildingState,
  EquipmentState,
  GameSettings,
  InventoryData,
  QuestProgress,
  RoomState,
  WorldInitPayload,
  WorldSnapshotPayload
} from './core/types.ts';
import { isWebGLAvailable } from './core/Renderer.ts';
import { NetworkClient } from './network/NetworkClient.ts';
import { AudioEngine } from './systems/AudioEngine.ts';
import { GameWorld3D } from './scenes/GameWorld3D.ts';
import { HUD3D } from './ui/HUD3D.ts';
import { Panels3D } from './ui/Panels3D.ts';
import { MenuController3D } from './ui/MenuController3D.ts';

/**
 * Pixel Wilderness 3D — Application Bootstrap (Three.js + TypeScript + Vite).
 */
class PixelWilderness3DApp {
  private readonly settings: GameSettings = { ...DEFAULT_SETTINGS };
  private readonly network = new NetworkClient();
  private readonly audio = new AudioEngine();
  private world: GameWorld3D | null = null;
  private hud!: HUD3D;
  private panels!: Panels3D;
  private menu!: MenuController3D;

  private state: {
    selfPlayerId: number | null;
    inventory: InventoryData | null;
    equipment: EquipmentState;
    resources: Record<string, number>;
    quests: QuestProgress[];
    achievements: Array<{ code: string }>;
  } = {
    selfPlayerId: null,
    inventory: null,
    equipment: {},
    resources: {},
    quests: [],
    achievements: []
  };

  async start(): Promise<void> {
    if (!isWebGLAvailable()) {
      document.getElementById('splash-loader')?.classList.add('fade-out');
      document.getElementById('screen-main-menu')?.classList.remove('active');
      document.getElementById('webgl-fallback')?.classList.add('active');
      return;
    }

    this.hud = new HUD3D(
      () => this.world?.textures.itemIcons || {},
      () => this.world,
      (slotIdx) => {
        if (this.state.inventory?.slots?.[slotIdx]) {
          this.panels.useSlot(slotIdx);
        }
        this.hud.updateInventoryHUD(this.state.inventory, this.state.resources, this.network.catalog?.items || {});
      },
      () => this.menu.openModal('panel-quests'),
      () => this.menu.openModal('panel-map')
    );

    this.panels = new Panels3D(
      this.network,
      this.audio,
      this.hud,
      () => this.world,
      () => this.state,
      (msg, type) => this.menu.toast(msg, type),
      () => this.menu.closeAllModals(),
      (id) => this.menu.openModal(id)
    );

    this.menu = new MenuController3D(
      this.network,
      this.audio,
      this.hud,
      this.panels,
      this.settings,
      () => this.world,
      (ids, emptyMsg) => {
        const slots = this.state.inventory?.slots || [];
        for (const id of ids) {
          const idx = slots.findIndex((s) => s && s.itemId === id && s.quantity > 0);
          if (idx !== -1) { this.panels.useSlot(idx); return; }
        }
        this.menu.toast(emptyMsg, 'info');
      }
    );

    // Mount live Three.js 3D Voxel Engine immediately (with rotating forest island diorama behind Main Menu!)
    this.world = new GameWorld3D({
      container: document.getElementById('canvas-3d')!,
      dmgOverlay: document.getElementById('dmg-overlay')!,
      hoverTooltipEl: document.getElementById('hover-tooltip')!,
      network: this.network,
      audio: this.audio,
      isBlocked: () => this.menu.activeScreen !== 'playing' || this.menu.hasOpenModal(),
      onInspectBuilding: (b) => this.panels.openInspect(b),
      onBuildChanged: (name) => this.hud.setBuildHint(name),
      onToast: (msg, type) => this.menu.toast(msg, type)
    });
    const initCls = (document.getElementById('select-hero-class') as HTMLSelectElement | null)?.value || 'ranger';
    this.world.setMenuPreviewHero(initCls, this.menu.selectedSkin);

    // Auto-detect low-spec hardware (<= 8 GB RAM or Integrated Intel UHD/HD/SwiftShader GPU)
    // so 8 GB laptops immediately boot into silky-smooth LOW mode without stuttering!
    let autoDetectedLow = false;
    try {
      const manual = localStorage.getItem('pw_perf_preset_manual') === '1';
      const savedPreset = localStorage.getItem('pw_perf_preset');
      if (manual && (savedPreset === 'low' || savedPreset === 'medium' || savedPreset === 'high')) {
        this.settings.vfxIntensity = savedPreset;
      } else {
        const nav = navigator as Navigator & { deviceMemory?: number };
        const lowRam = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 8;
        const lowCores = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 8;
        let integratedGpu = false;
        try {
          const gl = this.world.renderer.renderer.getContext();
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          const gpuName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
          integratedGpu = /intel|uhd|hd graphics|iris|swiftshader|llvmpipe|basic render|vega/i.test(gpuName);
        } catch {}
        if (lowRam || integratedGpu || lowCores) {
          this.settings.vfxIntensity = 'low';
          this.settings.shadowsEnabled = false;
          autoDetectedLow = true;
        } else if (savedPreset === 'low' || savedPreset === 'medium' || savedPreset === 'high') {
          this.settings.vfxIntensity = savedPreset;
        }
      }
    } catch {}
    this.menu.setPerformancePreset(this.settings.vfxIntensity, false);
    if (autoDetectedLow) {
      const shadowsChk = document.getElementById('set-shadows') as HTMLInputElement | null;
      if (shadowsChk) shadowsChk.checked = false;
    }

    // Expose live performance & preset diagnostic hook for automated low-spec verification
    (window as unknown as Record<string, unknown>).__PW_PERF__ = {
      getPreset: () => this.settings.vfxIntensity,
      setPreset: (preset: 'low' | 'medium' | 'high') => this.menu.setPerformancePreset(preset),
      openInventory: () => this.menu.openModal('panel-inventory'),
      closeAllModals: () => this.menu.closeAllModals(),
      runInventoryBenchmark: (preset?: 'low' | 'medium' | 'high') =>
        this.panels.runInventoryPresetBenchmark(preset || this.settings.vfxIntensity),
      getVfxStats: () => this.world?.vfx.getStats() || null,
      getRenderStats: () => this.world?.getRenderStats() || null,
      getWorldDebug: () => this.world?.getDebugCounts() || null,
      getInventoryState: () => ({
        slots: this.state.inventory?.slots || [],
        equipment: this.state.equipment
      })
    };

    // Update animated Splash Loader progress while catalog & 127 custom assets load!
    const splashEl = document.getElementById('splash-loader');
    const splashBar = document.getElementById('splash-bar-fill');
    const splashStatus = document.getElementById('splash-status');
    const setSplash = (pct: number, text: string) => {
      if (splashBar) splashBar.style.width = `${pct}%`;
      if (splashStatus) splashStatus.textContent = text;
    };
    setSplash(32, 'Memuat katalog dunia & 127 aset 3D / 128-Bit...');

    try {
      await Promise.all([
        this.network.loadCatalog(),
        this.world.loadCustomAssets()
      ]);
    } catch (err) {
      setSplash(100, `Gagal terhubung ke server (${(err as Error)?.message || 'Network error'}). Muat ulang halaman untuk mencoba lagi.`);
      if (splashStatus) {
        const retryBtn = document.createElement('button');
        retryBtn.className = 'px-btn px-btn-primary px-btn-sm';
        retryBtn.style.marginTop = '10px';
        retryBtn.textContent = '↻ COBA LAGI';
        retryBtn.addEventListener('click', () => window.location.reload());
        splashStatus.appendChild(document.createElement('br'));
        splashStatus.appendChild(retryBtn);
      }
      return;
    }
    setSplash(78, 'Memulihkan profil survivor & koneksi multiplayer...');
    if (await this.network.restoreSession()) {
      try { await this.network.connectSocket(); } catch {}
    }
    this.menu.syncAuthStatus();
    this._bindNetworkToUI();
    setSplash(100, 'Siap berpetualang!');
    window.setTimeout(() => splashEl?.classList.add('fade-out'), 240);
  }

  private _bindNetworkToUI(): void {
    const net = this.network;

    net.on('room:updated', (room: RoomState) => {
      if (this.menu.activeScreen === 'screen-lobby') this.menu.renderLobby(room);
    });
    net.on('room:started', () => {
      this.menu.showScreen('playing');
      this.panels.addChatMessage({
        system: true,
        text: 'Welcome to Pixel Wilderness 3D! Gather resources, build walls & 6 towers before nightfall. Type /help for commands.'
      });
    });
    net.on('room:kicked', (ev: { reason?: string }) => {
      this.audio.stopBgm();
      this.world?.resetWorld();
      this.menu.showScreen('screen-main-menu');
      this.menu.toast(ev.reason || 'Removed from room.', 'error');
    });

    net.on('world:init', (data: WorldInitPayload) => {
      this.state.selfPlayerId = data.selfPlayerId;
      this.hud.setOverviewMap(data.overviewMap);
      this.panels.resetExploration();
      this.panels.resetSessionClock();
      try {
        localStorage.setItem('pw_last_world', JSON.stringify({ worldId: data.worldId, name: data.worldName, seed: data.seed }));
        document.getElementById('btn-menu-continue')?.classList.remove('hidden');
      } catch {}
      this.menu.showScreen('playing');
    });

    net.on('world:snapshot', (snap: WorldSnapshotPayload) => {
      this.hud.updateSnapshot(
        snap,
        this.state.selfPlayerId,
        net.currentRoom?.code || null,
        this.settings,
        net.catalog?.biomes || {}
      );
      const selfSnap = snap.players.find((p) => p.id === this.state.selfPlayerId);
      if (selfSnap) this.panels.recordExploration(selfSnap.x, selfSnap.y);
      if (!document.getElementById('panel-map')!.classList.contains('hidden')) this.panels.renderWorldMapThrottled();
      if (!document.getElementById('panel-character')!.classList.contains('hidden')) this.panels.renderCharacterStats();
    });

    net.on('inventory:update', (ev: { inventory: InventoryData; equipment: EquipmentState; resources: Record<string, number> }) => {
      this.state.inventory = ev.inventory;
      this.state.equipment = ev.equipment || {};
      this.state.resources = ev.resources || {};
      this.hud.updateInventoryHUD(ev.inventory, this.state.resources, net.catalog?.items || {});
      this.panels.recordDiscoveredInventory(ev.inventory);
      if (!document.getElementById('panel-inventory')!.classList.contains('hidden')) this.panels.renderInventory();
      if (!document.getElementById('panel-crafting')!.classList.contains('hidden')) this.panels.renderCrafting();
      if (!document.getElementById('panel-shop')!.classList.contains('hidden')) this.panels.renderShop();
      if (!document.getElementById('panel-compendium')!.classList.contains('hidden')) this.panels.renderCompendium();
    });

    net.on('building:updated', (b: BuildingState) => {
      if (!document.getElementById('panel-inspect')!.classList.contains('hidden') && this.panels.inspectingUid === b.uid) {
        this.panels.renderInspect(b);
      }
      if (!document.getElementById('panel-building')!.classList.contains('hidden')) {
        this.panels.renderBaseCommand();
      }
    });
    net.on('building:placed', () => {
      if (!document.getElementById('panel-building')!.classList.contains('hidden')) {
        this.panels.renderBaseCommand();
      }
    });
    net.on('building:removed', () => {
      if (!document.getElementById('panel-building')!.classList.contains('hidden')) {
        this.panels.renderBaseCommand();
      }
    });

    net.on('quests:update', (ev: { quests: QuestProgress[]; achievements: Array<{ code: string }> }) => {
      this.state.quests = ev.quests || [];
      this.state.achievements = ev.achievements || [];
      this.hud.updateQuestTracker(this.state.quests);
      if (!document.getElementById('panel-quests')!.classList.contains('hidden')) this.panels.renderQuests();
    });

    net.on('quest:completed', (q: { title: string }) => {
      this.audio.playSfx('levelup');
      this.panels.logJournalEvent('QUEST', `Completed: ${q.title}`);
      this.menu.toast(`Quest Completed: ${q.title}! Open [Q] to claim!`, 'success');
    });
    net.on('achievement:unlocked', (a: { title: string }) => {
      this.audio.playSfx('levelup');
      this.panels.logJournalEvent('ACHIEVEMENT', `Unlocked: ${a.title}`);
      this.menu.toast(`🏆 Achievement Unlocked: ${a.title}!`, 'success');
    });
    net.on('world:announcement', (ev: { text: string; type?: string }) => {
      this.hud.showAnnouncement(ev.text, ev.type);
      this.panels.logJournalEvent('EVENT', ev.text);
      this.panels.addChatMessage({ system: true, text: ev.text });
    });
    net.on('player:died', (ev: { playerId: number; cause: string }) => {
      if (ev.playerId === this.state.selfPlayerId) {
        this.hud.showAnnouncement(`You were defeated by ${ev.cause}! Respawning...`, 'danger');
        this.panels.showDeathScreen(ev.cause || 'Wilderness Hazard');
      }
    });
    net.on('player:respawned', (ev: { playerId: number; x?: number; y?: number }) => {
      if (ev.playerId === this.state.selfPlayerId) {
        this.panels.hideDeathScreen();
        // Auto-dismiss the match result modal when respawn completes.
        const resModal = document.getElementById('panel-result');
        if (resModal && !resModal.classList.contains('hidden')) {
          this.menu.closeAllModals();
        }
        this.menu.toast('Respawned safely at your base!', 'info');
        if (this.world && typeof ev.x === 'number' && typeof ev.y === 'number') {
          const wx = ev.x / 32;
          const wz = ev.y / 32;
          this.world.snapSelfTo(wx, wz);
          this.world.vfx.spawnTeleportBeam(wx, wz);
        } else {
          const selfPos = this.world?.players.get(ev.playerId)?.root.position;
          if (selfPos) this.world?.vfx.spawnTeleportBeam(selfPos.x, selfPos.z);
        }
      }
    });
    net.on('monster:died', (ev: { isBoss?: boolean; name?: string }) => {
      if (ev.isBoss) {
        this.panels.showMatchResult('victory', `${ev.name || 'Colossal Boss'} Slain!`);
      }
    });
    net.on('loot:collected', (ev: { playerId?: number; itemId: string; quantity: number }) => {
      if (ev.playerId === this.state.selfPlayerId) {
        this.hud.pushLootFeed(ev.itemId, ev.quantity, net.catalog?.items?.[ev.itemId]);
      }
    });
    net.on('resource:depleted', (ev: { playerId?: number; gained?: Array<{ itemId: string; quantity: number }> }) => {
      if (ev.playerId === this.state.selfPlayerId && Array.isArray(ev.gained)) {
        for (const g of ev.gained) {
          this.hud.pushLootFeed(g.itemId, g.quantity, net.catalog?.items?.[g.itemId]);
        }
      }
    });
    net.on('chat:message', (msg: { sender?: string; text: string; system?: boolean }) => this.panels.addChatMessage(msg));
    net.on('socket:disconnected', () => {
      if (this.menu.activeScreen === 'playing') this.menu.toast('Connection lost — reconnecting...', 'warning');
    });
    net.on('socket:connected', () => {
      if (this.menu.activeScreen === 'playing') this.menu.toast('Reconnected to server!', 'success');
    });
  }
}

new PixelWilderness3DApp().start().catch((err) => {
  console.error('Failed to boot Pixel Wilderness 3D:', err);
});
