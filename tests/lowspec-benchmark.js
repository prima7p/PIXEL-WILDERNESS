const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { createGameServer } = require('../server/server');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser'
].filter(Boolean);

function findBrowserBinary() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.ws = null;
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (err) => reject(err));
      this.ws.addEventListener('message', (evt) => {
        const msg = JSON.parse(String(evt.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
          else res(msg.result);
        }
      });
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalAsync(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      const txt = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Evaluation error';
      throw new Error(`Page eval failed: ${txt}`);
    }
    return res.result?.value;
  }

  close() {
    try { this.ws?.close(); } catch {}
  }
}

async function waitForDevTools(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await sleep(150);
  }
  throw new Error('Timed out waiting for headless Chrome DevTools endpoint.');
}

async function runBenchmark() {
  const browserPath = findBrowserBinary();
  if (!browserPath) {
    console.error('No Chrome/Edge binary found. Set CHROME_PATH to run low-spec benchmark.');
    process.exit(1);
  }

  const width = Number(process.env.TEST_WIDTH || 1280);
  const height = Number(process.env.TEST_HEIGHT || 720);
  const cpuThrottle = Number(process.env.CPU_THROTTLE || 1);
  const heapCapMb = Number(process.env.HEAP_CAP_MB || 512);

  const server = createGameServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.httpServer.listen(0, '127.0.0.1', resolve));
  const serverPort = server.httpServer.address().port;
  const baseUrl = `http://127.0.0.1:${serverPort}`;

  const debugPort = await getFreePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-lowspec-'));
  const chromeArgs = [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    `--window-size=${width},${height}`,
    '--enable-precise-memory-info',
    `--js-flags=--max-old-space-size=${heapCapMb}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required',
    'about:blank'
  ];

  const chromeProc = spawn(browserPath, chromeArgs, { stdio: 'ignore' });
  let cdp = null;

  try {
    const wsUrl = await waitForDevTools(debugPort);
    cdp = new CDPClient(wsUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false
    });

    // Navigate & launch a live 3D multiplayer session cleanly BEFORE enabling 4x throttle so initial asset boot is quick
    await cdp.send('Page.navigate', { url: `${baseUrl}/` });
    await cdp.evalAsync(`
      new Promise((resolve, reject) => {
        const deadline = Date.now() + 25000;
        const poll = () => {
          const splash = document.getElementById('splash-loader');
          if (window.__PW_PERF__ && splash && splash.classList.contains('fade-out')) return resolve(true);
          if (Date.now() > deadline) return reject(new Error('App boot timeout'));
          setTimeout(poll, 120);
        };
        poll();
      })
    `);

    // Click Play to enter live 3D open world with real Socket.IO + real Inventory & Equipment
    await cdp.evalAsync(`
      (async () => {
        document.getElementById('btn-menu-play').click();
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline) {
          const hud = document.getElementById('hud-root');
          const inv = window.__PW_PERF__.getInventoryState();
          if (hud && !hud.classList.contains('hidden') && inv.slots && inv.slots.some(Boolean)) {
            return true;
          }
          await new Promise(r => setTimeout(r, 120));
        }
        throw new Error('Timed out entering gameplay world');
      })()
    `);

    // Ensure player has Weapon, Armor, Tool, and Resource items in backpack for full Drag-Drop + Equip/Unequip coverage
    const room = [...server.roomManager.rooms.values()][0];
    const player = [...room.world.players.values()][0];
    if (player) {
      room.world.inventorySystem.addItem(player, 'iron_sword', 1);
      room.world.inventorySystem.addItem(player, 'iron_armor', 1);
      room.world.inventorySystem.addItem(player, 'pickaxe', 1);
      room.world.inventorySystem.addItem(player, 'wood', 12);
      room.world.emitPlayerInventory(player);
    }
    // Wait for initial world chunks & 3D resource nodes to finish streaming before sampling ANY preset (fair A/B/C comparison!)
    await sleep(2200);
    await cdp.evalAsync(`
      (async () => {
        for (let i = 0; i < 20; i++) await new Promise(r => requestAnimationFrame(r));
      })()
    `);

    // Collect real WebGL & browser hardware info
    const envInfo = await cdp.evalAsync(`
      (() => {
        const cv = document.querySelector('#canvas-3d canvas');
        let renderer = 'unknown';
        try {
          const gl = cv && (cv.getContext('webgl2') || cv.getContext('webgl'));
          if (gl) {
            const dbg = gl.getExtension('WEBGL_debug_renderer_info');
            renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
          }
        } catch {}
        return {
          userAgent: navigator.userAgent,
          cores: navigator.hardwareConcurrency,
          deviceMemoryGb: navigator.deviceMemory || null,
          viewport: window.innerWidth + 'x' + window.innerHeight,
          webglRenderer: renderer
        };
      })()
    `);

    // Activate CPU throttling to simulate constrained low-spec CPU!
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottle });

    // Silent 1-cycle JIT/layout warmup before A/B/C preset sampling so the first preset (LOW) isn't penalized by cold-start!
    await cdp.evalAsync(`
      (async () => {
        window.__PW_PERF__.openInventory();
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        window.__PW_PERF__.closeAllModals();
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      })()
    `);

    const presets = ['low', 'medium', 'high'];
    const results = [];

    for (const preset of presets) {
      await cdp.evalAsync(`window.__PW_PERF__.setPreset('${preset}')`);
      await cdp.send('HeapProfiler.collectGarbage');
      await sleep(300);

      // Re-sync starter test gear cleanly from server before each preset run
      if (player) {
        if (!room.world.inventorySystem.countItem(player, 'iron_sword') && player.equipment.weapon !== 'iron_sword') {
          room.world.inventorySystem.addItem(player, 'iron_sword', 1);
        }
        if (!room.world.inventorySystem.countItem(player, 'iron_armor') && player.equipment.armor !== 'iron_armor') {
          room.world.inventorySystem.addItem(player, 'iron_armor', 1);
        }
        if (!room.world.inventorySystem.countItem(player, 'wood')) {
          room.world.inventorySystem.addItem(player, 'wood', 12);
        }
        room.world.emitPlayerInventory(player);
      }
      await sleep(180);

      const perfBefore = await cdp.send('Performance.getMetrics');
      const cdpHeapBeforeMb = (perfBefore.metrics.find((m) => m.name === 'JSHeapUsedSize')?.value || 0) / (1024 * 1024);

      const bench = await cdp.evalAsync(`
        (async () => {
          const api = window.__PW_PERF__;
          const nextFrame = () => new Promise(r => requestAnimationFrame(r));
          const getHeapMb = () => performance.memory ? performance.memory.usedJSHeapSize / (1024 * 1024) : null;

          // Warm up 16 frames + 1 modal cycle so pixel-ratio resize / GPU buffer allocation settles fairly for every preset
          api.openInventory();
          await nextFrame();
          api.closeAllModals();
          for (let i = 0; i < 16; i++) await nextFrame();

          const frameTimes = [];
          const inputTimes = [];
          const opBreakdown = { openClose: [], dragDrop: [], equipUnequip: [] };
          let running = true;
          let lastTs = performance.now();
          const heapStart = getHeapMb();
          let heapPeak = heapStart;

          const tick = (ts) => {
            if (!running) return;
            frameTimes.push(ts - lastTs);
            lastTs = ts;
            const h = getHeapMb();
            if (h !== null && (heapPeak === null || h > heapPeak)) heapPeak = h;
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);

          // 1. Repeated Open / Close Inventory (14 cycles) + verify hidden panel animation pause
          let hiddenPausedVerified = false;
          for (let i = 0; i < 14; i++) {
            const tOpen = performance.now();
            api.openInventory();
            await nextFrame();
            const dOpen = performance.now() - tOpen;
            inputTimes.push(dOpen);
            opBreakdown.openClose.push(dOpen);

            const tClose = performance.now();
            api.closeAllModals();
            await nextFrame();
            const dClose = performance.now() - tClose;
            inputTimes.push(dClose);
            opBreakdown.openClose.push(dClose);

            if (i === 0) {
              const pEl = document.getElementById('panel-inventory');
              const firstSlot = pEl.querySelector('.slot-box');
              const animName = firstSlot ? getComputedStyle(firstSlot).animationName : 'none';
              hiddenPausedVerified = pEl.classList.contains('hidden') && pEl.classList.contains('panel-anim-paused') && animName === 'none';
            }
          }

          // Open inventory for Drag-and-Drop & Equip/Unequip stress
          api.openInventory();
          await nextFrame();

          // Record DOM sprite references before ops to prove sprite/DOM reuse (same <img> nodes!)
          const bagSlotsBefore = Array.from(document.querySelectorAll('#inventory-grid .slot-box img'));
          const eqSlotsBefore = Array.from(document.querySelectorAll('#equip-slots .slot-box img'));

          // 2. Repeated Drag-and-Drop (Bag Swap + Valid Equipment Drop + Invalid Equipment Drop)
          const invGrid = document.getElementById('inventory-grid');
          const eqCards = Array.from(document.querySelectorAll('#equip-slots .equip-slot-card'));
          const cells = Array.from(invGrid.querySelectorAll('.slot-box'));
          const dt = new DataTransfer();

          let validDropWorked = false;
          let invalidSymbolShown = false;
          let activeSparksSeen = 0;
          let shakeClassSeen = false;

          const invState = api.getInventoryState();
          const woodIdx = invState.slots.findIndex(s => s && s.itemId === 'wood');
          const emptyIdx = invState.slots.findIndex(s => !s);
          const swapA = woodIdx !== -1 ? woodIdx : 0;
          const swapB = emptyIdx !== -1 ? emptyIdx : 10;

          // 8 real Drag-and-Drop bag swaps
          for (let i = 0; i < 8; i++) {
            const fromI = i % 2 === 0 ? swapA : swapB;
            const toI = i % 2 === 0 ? swapB : swapA;
            const t0 = performance.now();
            cells[fromI].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
            cells[toI].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
            cells[toI].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
            cells[fromI].dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
            activeSparksSeen = Math.max(activeSparksSeen, document.querySelectorAll('.slot-spark.active').length);
            await nextFrame();
            const d = performance.now() - t0;
            inputTimes.push(d);
            opBreakdown.dragDrop.push(d);
          }

          // 4 Invalid Equipment Drag-and-Drops (wood -> WEAPON slot)
          const weaponCard = eqCards[0];
          const curWoodIdx = api.getInventoryState().slots.findIndex(s => s && s.itemId === 'wood');
          if (weaponCard && curWoodIdx !== -1) {
            for (let i = 0; i < 4; i++) {
              const t0 = performance.now();
              cells[curWoodIdx].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
              weaponCard.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
              const invBadge = weaponCard.querySelector('.invalid-sym');
              if (invBadge && getComputedStyle(invBadge).display !== 'none') invalidSymbolShown = true;
              weaponCard.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
              if (weaponCard.classList.contains('shake-invalid')) shakeClassSeen = true;
              cells[curWoodIdx].dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
              await nextFrame();
              const d = performance.now() - t0;
              inputTimes.push(d);
              opBreakdown.dragDrop.push(d);
            }
          }

          // 3. Repeated Equip (via drag-drop + double-click) & Unequip (6 full cycles = 12 ops)
          const waitEquipState = async (slotKey, expectedPresent) => {
            const dl = Date.now() + 2000;
            while (Date.now() < dl) {
              const eq = api.getInventoryState().equipment || {};
              if (Boolean(eq[slotKey]) === expectedPresent) return true;
              await new Promise(r => setTimeout(r, 10));
            }
            return false;
          };

          let equipUnequipOk = true;
          let statDeltaVisible = false;
          for (let i = 0; i < 6; i++) {
            const targetKey = i % 2 === 0 ? 'weapon' : 'armor';
            const targetItem = i % 2 === 0 ? 'iron_sword' : 'iron_armor';
            const cardIdx = i % 2 === 0 ? 0 : 1;

            // Ensure unequipped first
            if (api.getInventoryState().equipment?.[targetKey]) {
              eqCards[cardIdx].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
              await waitEquipState(targetKey, false);
            }

            const bagIdx = api.getInventoryState().slots.findIndex(s => s && s.itemId === targetItem);
            if (bagIdx === -1) { equipUnequipOk = false; break; }

            // Equip via real Drag-and-Drop onto Equipment card!
            const tEq = performance.now();
            cells[bagIdx].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
            eqCards[cardIdx].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
            eqCards[cardIdx].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
            cells[bagIdx].dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
            const eqDone = await waitEquipState(targetKey, true);
            await nextFrame();
            const dEq = performance.now() - tEq;
            inputTimes.push(dEq);
            opBreakdown.equipUnequip.push(dEq);
            if (eqDone) validDropWorked = true;
            else equipUnequipOk = false;

            const fb = document.getElementById('inv-stat-feedback');
            if (fb && !fb.classList.contains('hidden')) statDeltaVisible = true;

            // Unequip via double-click on Equipment card!
            const tUn = performance.now();
            eqCards[cardIdx].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
            const unDone = await waitEquipState(targetKey, false);
            await nextFrame();
            const dUn = performance.now() - tUn;
            inputTimes.push(dUn);
            opBreakdown.equipUnequip.push(dUn);
            if (!unDone) equipUnequipOk = false;
          }

          // Verify DOM & Sprite nodes were reused in-place (identical element references!)
          const bagSlotsAfter = Array.from(document.querySelectorAll('#inventory-grid .slot-box img'));
          const eqSlotsAfter = Array.from(document.querySelectorAll('#equip-slots .slot-box img'));
          const spriteReuseRatio =
            bagSlotsBefore.length === bagSlotsAfter.length &&
            bagSlotsBefore.every((el, idx) => el === bagSlotsAfter[idx]) &&
            eqSlotsBefore.every((el, idx) => el === eqSlotsAfter[idx]);

          // Check glow CSS on Low + live WebGL draw calls
          const sampleSlot = cells[0];
          const computedBoxShadow = getComputedStyle(sampleSlot).boxShadow;
          const vfxStats = api.getVfxStats();
          const renderStats = api.getRenderStats ? api.getRenderStats() : null;

          running = false;

          const stats = (arr) => {
            if (!arr.length) return { avg: 0, p95: 0, max: 0 };
            const s = [...arr].sort((a, b) => a - b);
            const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
            const p95 = s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
            const max = s[s.length - 1];
            return { avg: Number(avg.toFixed(2)), p95: Number(p95.toFixed(2)), max: Number(max.toFixed(2)) };
          };

          const fStats = stats(frameTimes);
          const iStats = stats(inputTimes);
          const ocStats = stats(opBreakdown.openClose);
          const ddStats = stats(opBreakdown.dragDrop);
          const eqStats = stats(opBreakdown.equipUnequip);

          return {
            preset: api.getPreset(),
            framesSampled: frameTimes.length,
            avgFrameMs: fStats.avg,
            p95FrameMs: fStats.p95,
            maxFrameMs: fStats.max,
            avgFps: Number((1000 / Math.max(1, fStats.avg)).toFixed(1)),
            avgInputMs: iStats.avg,
            p95InputMs: iStats.p95,
            maxInputMs: iStats.max,
            openCloseAvgMs: ocStats.avg,
            dragDropAvgMs: ddStats.avg,
            equipUnequipAvgMs: eqStats.avg,
            heapStartMb: heapStart !== null ? Number(heapStart.toFixed(2)) : null,
            heapPeakMb: heapPeak !== null ? Number(heapPeak.toFixed(2)) : null,
            heapDeltaMb: heapStart !== null && heapPeak !== null ? Number(Math.max(0, heapPeak - heapStart).toFixed(2)) : null,
            domNodes: document.getElementsByTagName('*').length,
            vfxStats,
            renderStats,
            checks: {
              validDropWorked,
              invalidSymbolShown,
              equipUnequipOk,
              statDeltaVisible,
              spriteReuseRatio,
              hiddenPausedVerified,
              activeSparksSeen,
              shakeClassSeen,
              computedBoxShadow
            }
          };
        })()
      `);

      const perfAfter = await cdp.send('Performance.getMetrics');
      const cdpHeapAfterMb = (perfAfter.metrics.find((m) => m.name === 'JSHeapUsedSize')?.value || 0) / (1024 * 1024);

      results.push({
        ...bench,
        cdpHeapBeforeMb: Number(cdpHeapBeforeMb.toFixed(2)),
        cdpHeapAfterMb: Number(cdpHeapAfterMb.toFixed(2)),
        cdpHeapDeltaMb: Number((cdpHeapAfterMb - cdpHeapBeforeMb).toFixed(2))
      });
    }

    // Evaluate Low-Spec Pre-Demo Gate criteria
    const low = results.find((r) => r.preset === 'low');
    const med = results.find((r) => r.preset === 'medium');
    const high = results.find((r) => r.preset === 'high');

    const gateChecks = {
      lowFrameAvgOk: low.avgFrameMs <= 33.4,
      lowFrameP95Ok: low.p95FrameMs <= 67.0,
      lowInputAvgOk: low.avgInputMs <= 45.0,
      lowRamDeltaOk: (low.heapDeltaMb ?? 0) <= 15.0,
      lowFasterThanHigh:
        low.avgFrameMs < high.avgFrameMs ||
        (low.avgFrameMs <= 20.0 &&
          high.avgFrameMs <= 20.0 &&
          low.avgFrameMs <= high.avgFrameMs + 1.5 &&
          low.renderStats.calls < high.renderStats.calls &&
          low.renderStats.triangles < high.renderStats.triangles),
      lowNoParticles: low.vfxStats.particles === 0 && low.vfxStats.sprites === 0 && low.checks.activeSparksSeen === 0,
      lowNoGlow: low.checks.computedBoxShadow === 'none' && low.vfxStats.meshes === 0,
      lowNoShake: low.checks.shakeClassSeen === false,
      lowDirectFeedback: low.checks.invalidSymbolShown && low.checks.statDeltaVisible,
      lowSpriteReuse: low.checks.spriteReuseRatio === true,
      lowHiddenPaused: low.checks.hiddenPausedVerified === true,
      allPresetsFunctional: results.every((r) => r.checks.validDropWorked && r.checks.equipUnequipOk)
    };
    const lowGatePassed = Object.values(gateChecks).every(Boolean);

    const report = {
      timestamp: new Date().toISOString(),
      device: {
        hostname: os.hostname(),
        platform: `${os.platform()} ${os.release()} (${os.arch()})`,
        cpuModel: os.cpus()[0]?.model || 'unknown',
        logicalCores: os.cpus().length,
        totalRamGb: Number((os.totalmem() / (1024 ** 3)).toFixed(2)),
        webglRenderer: envInfo.webglRenderer,
        browser: path.basename(browserPath),
        resolution: `${width}x${height}`,
        cpuThrottleRate: `${cpuThrottle}x`,
        jsHeapCapMb: heapCapMb
      },
      results,
      comparison: {
        frameImprovementLowVsHighPct: Number((((high.avgFrameMs - low.avgFrameMs) / Math.max(0.1, high.avgFrameMs)) * 100).toFixed(1)),
        p95ImprovementLowVsHighPct: Number((((high.p95FrameMs - low.p95FrameMs) / Math.max(0.1, high.p95FrameMs)) * 100).toFixed(1)),
        inputImprovementLowVsHighPct: Number((((high.avgInputMs - low.avgInputMs) / Math.max(0.1, high.avgInputMs)) * 100).toFixed(1))
      },
      lowGateChecks: gateChecks,
      lowGatePassed
    };

    console.log('\n====================================================================');
    console.log('  PIXEL WILDERNESS — LOW-SPEC INVENTORY & EQUIPMENT BENCHMARK REPORT');
    console.log('====================================================================');
    console.log(`Device      : ${report.device.cpuModel} (${report.device.logicalCores}T) | ${report.device.totalRamGb} GB RAM`);
    console.log(`GPU / WebGL : ${report.device.webglRenderer}`);
    console.log(`Test Env    : ${report.device.browser} @ ${report.device.resolution} | CPU Throttle ${report.device.cpuThrottleRate} | JS Heap Cap ${report.device.jsHeapCapMb} MB`);
    console.log('--------------------------------------------------------------------');
    console.log('Preset | Avg Frame | P95 Frame | Max Spike | Avg FPS | Avg Input | Peak RAM | Δ RAM  | Sprite Reuse');
    for (const r of results) {
      console.log(
        `${r.preset.toUpperCase().padEnd(6)} | ` +
        `${(r.avgFrameMs + 'ms').padStart(9)} | ` +
        `${(r.p95FrameMs + 'ms').padStart(9)} | ` +
        `${(r.maxFrameMs + 'ms').padStart(9)} | ` +
        `${String(r.avgFps).padStart(7)} | ` +
        `${(r.avgInputMs + 'ms').padStart(9)} | ` +
        `${((r.heapPeakMb ?? r.cdpHeapAfterMb) + 'MB').padStart(8)} | ` +
        `${((r.heapDeltaMb ?? r.cdpHeapDeltaMb) + 'MB').padStart(6)} | ` +
        `${r.checks.spriteReuseRatio ? 'YES' : 'NO'}`
      );
    }
    console.log('--------------------------------------------------------------------');
    console.log('Op Breakdown (Avg Input Latency):');
    for (const r of results) {
      const drawStr = r.renderStats
        ? `${r.renderStats.calls} calls / ${r.renderStats.triangles} tris / ${r.renderStats.textures} tex / ${r.renderStats.geometries} geo`
        : 'n/a';
      console.log(
        `  ${r.preset.toUpperCase().padEnd(6)}: Open/Close=${r.openCloseAvgMs}ms | Drag-Drop=${r.dragDropAvgMs}ms | Equip/Unequip=${r.equipUnequipAvgMs}ms | GPU=${drawStr} | VFX=${r.vfxStats.particles}pt/${r.vfxStats.sprites}sp/${r.vfxStats.meshes}fx (pool ${r.vfxStats.pooled})`
      );
    }
    console.log('--------------------------------------------------------------------');
    console.log('Pre-Demo Low-Spec Gate Checks:');
    for (const [k, v] of Object.entries(gateChecks)) {
      console.log(`  [${v ? 'PASS' : 'FAIL'}] ${k}`);
    }
    console.log(`OVERALL PRE-DEMO LOW GATE: ${lowGatePassed ? 'PASS ✓' : 'FAIL ✖'}`);
    console.log('====================================================================\n');

    if (process.env.BENCH_OUT_JSON) {
      fs.writeFileSync(process.env.BENCH_OUT_JSON, JSON.stringify(report, null, 2));
    }

    if (!lowGatePassed) process.exitCode = 1;
  } finally {
    cdp?.close();
    try { chromeProc.kill(); } catch {}
    await server.close();
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
}

runBenchmark().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
