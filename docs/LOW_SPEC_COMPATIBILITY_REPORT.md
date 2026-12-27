# Low-Spec Performance & Compatibility Report — Inventory & Equipment

Dokumen ini mencatat arsitektur cabang **Low-Spec Performance & Compatibility** pada area **Inventory & Equipment**, hasil uji nyata perbandingan preset **Low**, **Medium**, dan **High**, revisi bottleneck penyebab lonjakan waktu per frame, serta **Gerbang Prasyarat Sebelum Demo Akhir (Pre-Demo Low Gate)**.

---

## 1. Spesifikasi Cabang Low-Spec Performance & Compatibility

Pemain dapat memilih preset **Low**, **Medium**, atau **High** langsung dari bar **⚙ LOW-SPEC PERFORMANCE & COMPATIBILITY** di dalam modal **Inventory & Equipment (`[I]`)** (juga tersinkronisasi dengan **Settings** dan tersimpan otomatis di `localStorage`) **tanpa mengubah satu pun fungsi inventaris** (drag-and-drop antar slot, drag-drop equip ke Weapon/Armor/Tool, double-click equip/unequip, tombol action, sort, filter kategori/rarity, hotbar 1–8, dan penyimpanan server).

| Aspek | Preset `LOW` | Preset `MEDIUM` | Preset `HIGH` |
|---|---|---|---|
| **Umpan Balik Slot & Equip** | Crisp **outline** (`2px`), simbol **`✓` valid / `✖` invalid**, dan **perubahan stat langsung** (`ATK/DEF/HP` delta + banner) | Outline + simbol `✓`/`✖` + stat delta + micro-burst terbatas | Penuh (outline, simbol, stat delta, shimmer & burst) |
| **Partikel (DOM & 3D)** | **NONAKTIF (`0`)** | Pooled & dibatasi (maks `2` burst UI, `48` partikel 3D, `12` sprite 3D) | Pooled & dibatasi (maks `4` burst UI, `120` partikel 3D, `28` sprite 3D) |
| **Glow & Backdrop Blur** | **NONAKTIF** (`box-shadow: none`, `backdrop-filter: none`, `border-image: none`, tanpa `rare-glint` / `equip-flash` / `shieldBubble` / `godrays`) | Blur HUD dock dinonaktifkan; shimmer melambat (`5s`) | Penuh |
| **Screen Shake & Invalid Shake** | **NONAKTIF** (`camera.disableShake = true`, tanpa `shake-invalid` / hitstop) | Aktif | Aktif |
| **Sprite & DOM Reuse** | **100% Reuse** (3 slot equipment + 24 slot tas + 8 hotbar + 5 resource chips dipatch in-place tanpa `innerHTML = ''`; sprite VFX 3D pooled) | **100% Reuse** + DOM spark pool | **100% Reuse** + DOM spark pool |
| **Animasi Panel Tersembunyi** | **DIJEDA OTOMATIS** (`.panel-anim-paused`, `.game-modal.hidden *`, `.screen-overlay:not(.active) *`, menu rAF dibatalkan, render 3D dijeda saat modal terbuka) | Dijeda pada panel tersembunyi; 3D modal dithrottle `260ms` | Dijeda pada panel tersembunyi; 3D modal dithrottle `60ms` |

---

## 2. Perangkat & Resolusi Pengujian

| Parameter | Nilai Pengujian |
|---|---|
| **Perangkat** | Lenovo ThinkPad X280 (`20KES0SY00`) |
| **CPU** | Intel® Core™ i5-8350U @ 1.70 GHz (4 Core / 8 Thread, ultra-low-voltage laptop) |
| **RAM Sistem** | 7.88 GB RAM (dengan batas Chrome JS Heap **`--max-old-space-size=512`** MB) |
| **GPU / WebGL** | Intel® UHD Graphics 620 (Integrated GPU, ANGLE Direct3D11) |
| **OS & Browser** | Windows 11 x64 (`10.0.22621`) • Google Chrome (`chrome.exe`, `--enable-precise-memory-info`) |
| **Resolusi Pengujian** | **`1280×720`** (resolusi desain game) & **`1366×768`** (resolusi laptop low-spec umum) |
| **Profil Stress** | Native low-spec (`1×` CPU, `512 MB` heap cap) + simulasi CPU ekstrem (`2×` & `4×` CDP CPU throttle) |
| **Skenario Uji Berulang** | 14× buka-tutup inventaris (`28` op) + 8× drag-and-drop tukar slot + 4× invalid drop (`wood → Weapon`) + 6× equip/unequip penuh (`12` op) = **52 operasi per preset** |

---

## 3. Hasil Perbandingan Preset (Final Terverifikasi)

### A. Resolusi Desain **`1280×720`** (`512 MB` JS Heap Cap — Pasca Optimasi RAM 8 GB & Perbaikan Bug Visual)

| Preset | Avg Frame Time | P95 Frame | Avg FPS | Avg Input | Open/Close | Drag-Drop | Equip/Unequip | Peak RAM (Δ RAM) | GPU (Calls / Tris / Tex / Geo) | Sprite Reuse |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|:---:|
| **LOW** | **22.09 ms** | **50.0 ms** | **45.3** | **25.08 ms** | **26.46 ms** | **19.76 ms** | **27.19 ms** | **16.42 MB (+0.42 MB)** | **79 / 30,162 / 44 tex / 92 geo** | **YES** |
| **MEDIUM** | 33.01 ms | 99.9 ms | 30.3 | 35.40 ms | 21.62 ms | 29.80 ms | 73.14 ms | 18.20 MB (+0.83 MB) | 131 / 41,588 / 44 tex / 99 geo | YES |
| **HIGH** | 30.15 ms | 50.1 ms | 33.2 | 30.07 ms | 26.39 ms | 27.97 ms | 40.77 ms | 17.97 MB (+1.20 MB) | 139 / 42,094 / 44 tex / 103 geo | YES |

- **Optimasi RAM 8 GB + Anti-Stutter & QA Fix**: Peak JS Heap turun ke **16.42 MB** (`Δ +0.42 MB`), total tekstur GPU hanya **44 tekstur** (berkat Lazy HP Bar pada resource node), geometri ter-cache di **92 buffer**, streaming chunk 3×3 langsung di Spawn + antrean bertahap untuk chunk luar (tanpa void langit biru & tanpa chunk/pohon hilang saat kembali ke spawn), DPR minimum `1.0` agar teks & name tag tetap tajam, serta deteksi otomatis perangkat **RAM ≤ 8 GB / Intel UHD GPU** ke preset **LOW**.

### B. Resolusi Laptop Low-Spec **`1366×768`** (`512 MB` JS Heap Cap)

| Preset | Avg Frame Time | P95 Frame | Avg FPS | Avg Input | Open/Close | Drag-Drop | Equip/Unequip | Peak RAM (Δ RAM) | Draw Calls / Tris | Sprite Reuse |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|:---:|
| **LOW** | **22.71 ms** | **33.5 ms** | **44.0** | **23.25 ms** | **24.69 ms** | **20.70 ms** | **22.44 ms** | **24.75 MB (+0.83 MB)** | **57 / 24,358** | **YES** |
| **MEDIUM** | 41.07 ms | 83.8 ms | 24.3 | 42.61 ms | 35.77 ms | 34.63 ms | 66.57 ms | 24.72 MB (+0.16 MB) | 118 / 38,174 | YES |
| **HIGH** | 64.18 ms | 100.1 ms | 15.6 | 65.85 ms | 51.61 ms | 77.43 ms | 87.48 ms | 25.01 MB (+0.52 MB) | 133 / 38,900 | YES |

- **LOW vs HIGH (`1366×768`)**: waktu frame rata-rata **64.6% lebih cepat** (`2.82×` FPS), P95 **66.5% lebih rendah** (`33.5 ms` vs `100.1 ms`), Drag-Drop **73.3% lebih cepat**, dan Draw Calls turun **57.1%** (`133 → 57`).

---

## 4. Temuan Lonjakan Frame-Time & Revisi yang Dilakukan

Selama pengujian profil awal (Pass 1 di CPU Throttle `4×`, preset Low mencatat `90.29 ms` avg frame & lonjakan `1016.7 ms`), ditemukan **6 sumber lonjakan nyata** yang kemudian direvisi secara bertahap:

1. **Rekompilasi GLSL Shader saat mematikan bayangan (`1016.7 ms` spike)**
   - *Penyebab*: mengubah `renderer.shadowMap.enabled = false` memaksa Three.js mengompilasi ulang seluruh shader PBR di tengah permainan.
   - *Revisi*: pertahankan `shadowMap.enabled = true`, gunakan `sun.castShadow = false` + `shadowMap.autoUpdate = false` + turunkan resolusi peta bayangan dasar ke `1024×1024` (`Renderer.ts`, `LightingController.ts`).
2. **20+ layer `backdrop-filter: blur()` & animasi tersembunyi di CSS**
   - *Penyebab*: 14 tombol dock HUD (`.px-btn-dock`), `.controls-hint`, kompas, prompt interaksi, animasi `xpShimmer`, `modalPopIn`, dan animasi layar menu tersembunyi membebani GPU compositor Intel UHD 620 ~25–45 ms setiap frame.
   - *Revisi*: nonaktifkan total `backdrop-filter`, `border-image` 9-slice, `box-shadow` glow, dan seluruh animasi non-esensial pada `body.perf-low`, serta jeda penuh animasi pada `.game-modal.hidden` & `.screen-overlay:not(.active)` (`client/src/styles/main.css`).
3. **Render 3D latar belakang & 80+ `AnimationMixer` tetap berjalan saat Inventory terbuka**
   - *Penyebab*: `GameWorld3D._loop()` tetap memanggil `renderer.render()` penuh, meng-update `AnimationMixer` monster & pohon yang tersembunyi, serta menjalankan raycast hover tiap frame.
   - *Revisi*: jeda render 3D latar belakang saat modal terbuka pada `Low`, lewati `AnimationMixer` entitas/resource yang di-cull, tambahkan distance culling untuk chunk, resource, monster, bangunan, waystone & portal (`ChunkManager.ts`, `GameWorld3D.ts`).
4. **Teardown DOM (`innerHTML = ''`) & alokasi sprite berulang pada Inventory & Hotbar**
   - *Penyebab*: `renderInventory()` dan `HUD3D.updateInventoryHUD()` menghancurkan lalu membangun ulang seluruh 24 slot tas, 3 slot equipment, 8 slot hotbar, 5 chip resource, serta membuat/menghapus elemen spark tiap aksi.
   - *Revisi*: buat node DOM & `<img>` sprite sekali lalu patch in-place dengan diffing class/border/stat; tambahkan pool spark DOM dan pool partikel/sprite/mesh 3D (`Panels3D.ts`, `HUD3D.ts`, `VFXManager.ts`, `public/src/ui/InventoryUI.js`).
5. **Loop `requestAnimationFrame` latar belakang Main Menu tidak pernah berhenti**
   - *Penyebab*: `animateMenuVfx` terus menjadwalkan `rAF` setiap frame walau pemain sudah masuk dunia game.
   - *Revisi*: batalkan `cancelAnimationFrame` saat keluar menu atau saat preset `Low` aktif (`MenuController3D.ts`).
6. **Minimap & forced layout reflow (`offsetWidth`) pada snapshot 15 Hz**
   - *Penyebab*: `HUD3D.updateSnapshot()` memicu `offsetWidth` dan menggambar ulang minimap di balik modal Inventory.
   - *Revisi*: lewati reflow ghost-bar dan jeda redraw minimap/kompas saat Inventory terbuka pada preset `Low` (`HUD3D.ts`).

---

## 5. Prasyarat Sebelum Demo Akhir (Pre-Demo Low Gate)

Pengujian preset **Low** dijadikan **prasyarat wajib** sebelum demo akhir melalui perintah:

```powershell
npm run predemo
```

Perintah ini menjalankan secara berurutan:
1. `npm run build` (`tsc --noEmit && vite build`) — 0 error TypeScript & bundle produksi valid.
2. `npm test` — 7/7 uji integrasi (validasi DOM ID 2D & 3D, World Gen, Auth, 4-Player Multiplayer, Inventory/Crafting/Towers/Bosses, SQLite Save/Load).
3. `npm run test:lowspec` (`tests/lowspec-benchmark.js`) — menguji langsung 12 kriteria **Pre-Demo Low Gate** di Chrome (`512 MB` JS Heap Cap):
   - `lowFrameAvgOk` (`≤ 33.4 ms` / ≥ 30 FPS)
   - `lowFrameP95Ok` (`≤ 67.0 ms`)
   - `lowInputAvgOk` (`≤ 45.0 ms`)
   - `lowRamDeltaOk` (`Δ RAM ≤ 15 MB`)
   - `lowFasterThanHigh` (`Avg Frame Low < Avg Frame High`)
   - `lowNoParticles`, `lowNoGlow`, `lowNoShake`
   - `lowDirectFeedback` (simbol `✖` invalid + perubahan stat langsung tampil)
   - `lowSpriteReuse` (100% node sprite `<img>` dipakai ulang in-place)
   - `lowHiddenPaused` (animasi panel tersembunyi berstatus paused/none)
   - `allPresetsFunctional` (drag-and-drop, equip, unequip, & buka-tutup inventaris berfungsi identik di Low, Medium, dan High)

Demo akhir **hanya dinyatakan siap** apabila `OVERALL PRE-DEMO LOW GATE: PASS ✓` (exit code `0`).
