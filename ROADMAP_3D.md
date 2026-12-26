# Roadmap 3D Pixel Art & Voxel — 12 Bulan (PIXEL WILDERNESS)

Panduan belajar **12 bulan** untuk menguasai gaya **Low-Poly Voxel + Tekstur Pixel Art** (*Blockbench / Minecraft / Valheim / A Short Hike style*), lengkap dengan alur kerja **AI Nano Banana** dan integrasi langsung ke proyek **PIXEL WILDERNESS 3D** (`Three.js + TypeScript`).

> [!TIP]
> **Alur Kerja Cepat dengan AI Nano Banana**
> Nano Banana menghasilkan gambar 2D (konsep, *turnaround sheet* depan–samping–belakang, tekstur datar, dan sheet ikon). Untuk menjadikannya aset 3D `.glb` siap pakai di game:
> 1. **Jalur Rapi & Ringan (Disarankan untuk Web):** Jadikan *turnaround sheet* sebagai gambar latar referensi di **Blockbench / Blender**, lalu bangun blok 3D & animasikan sendiri.
> 2. **Jalur Cepat (Image-to-3D):** Masukkan gambar objek voxel berlatar polos ke **Tripo3D / Meshy / Hunyuan3D**, ekspor `.glb`, lalu rapikan *polycount* di Blender.

---

## Stack Software Gratis yang Disarankan

| Tahap | Tool Utama | Peran |
| :--- | :--- | :--- |
| Konsep & Referensi | **AI Nano Banana** | Generate moodboard, *turnaround sheet*, tekstur tileable, dan ikon pixel art |
| Bulan 1–6 | **Blockbench** | Modeling voxel/low-poly, UV mapping, lukis tekstur piksel langsung, rigging & animasi `.glb` |
| Bulan 7–12 | **Blender** | Optimasi *polycount*, *texture atlas*, modular kit besar, pencahayaan & render portofolio |
| Tekstur & Ikon | **LibreSprite / Aseprite** | Memotong *icon sheet*, merapikan *mixels*, resize *Nearest Neighbor* ke `16×16`/`32×32`/`64×64` |
| Uji Game Real-Time | **Three.js (`PIXEL-WILDERNESS`)** | Memasukkan aset ke `client/public/assets/` dan mencocokkan tampilannya dari kamera top-down |

---

## Roadmap 12 Bulan (Checklist Progres)

### Bulan 1–2 · Dasar 3D, Blok & Tekstur Piksel (*Texel Density*)

![Fase 1-2: Dasar 3D Voxel Item dan Prop](./docs/roadmap-3d/01-dasar-3d-voxel-items.jpg)

- **Fokus Materi:** Navigasi ruang 3D (`X, Y, Z`), membangun bentuk dasar dari kubus/prisma di **Blockbench**, UV mapping sederhana, dan menjaga **Texel Density** yang konsisten (contoh: 16 piksel = 1 unit blok).
- **Peran AI Nano Banana:** Membuat referensi set item survival, palet warna retro, dan tekstur datar *tileable* (kayu, batu, logam, tanah).
- **Latihan:** Buat item genggam & prop kecil alam: pedang kayu, kapak batu, beliung besi, kristal biru, ramuan merah, peti kayu, obor, api unggun, batu berlumut, dan batang kayu ek.
- **Target Checklist:**
  - [ ] Pahami orientasi sumbu & ukuran grid `1×1×1` di Blockbench
  - [ ] Buat **15 item / senjata 3D** dengan tekstur `16×16` atau `32×32`
  - [ ] Buat **5 prop lingkungan kecil** (batu, kayu, peti, obor, api unggun)
  - [ ] Ekspor semua model ke format `.glb`
- **Integrasi `PIXEL-WILDERNESS`:** Simpan tekstur di `client/public/assets/textures/`, ikon di `client/public/assets/icons/`, dan model prop di `client/public/assets/models/`.

---

### Bulan 3–4 · Karakter 3D, Proporsi & Gear Modular

![Fase 3-4: Karakter 3D Voxel dan Gear Modular](./docs/roadmap-3d/02-karakter-3d-modular.jpg)

- **Fokus Materi:** Proporsi karakter *chibi/blocky* agar tetap terbaca dari kamera *top-down* (`TopDownCamera.ts`), pemisahan anggota tubuh (kepala, torso, lengan, kaki), penempatan **Pivot Point** di sendi, serta gear lepas-pasang (helm, jubah, senjata, perisai).
- **Peran AI Nano Banana:** Generate **Turnaround Sheet** (depan, samping, belakang dalam *A-pose / T-pose*) dan eksplorasi 4 kelas hero (*Ranger, Knight, Arcanist, Engineer*).
- **Latihan:** Buat 1 *base model* karakter manusia, lalu variasikan menjadi 4 kelas dengan aksesori modular + 3 monster dasar (*Slime, Goblin, Skeleton*).
- **Target Checklist:**
  - [ ] 1 *base model* karakter modular dengan proporsi seragam
  - [ ] Variasi perlengkapan lepas-pasang (helm/topi, senjata, perisai/tas)
  - [ ] 3 model monster 3D dengan siluet mudah dibedakan dari atas
  - [ ] Semua model berorientasi hadap depan yang konsisten (`+Z` / sesuai konvensi game)
- **Integrasi `PIXEL-WILDERNESS`:** Menggantikan atau memperkaya model prosedural di `client/src/player/VoxelPlayer.ts` dan `client/src/monsters/VoxelMonster.ts`.

---

### Bulan 5–6 · Rigging & Animasi 3D (*Keyframe*)

![Fase 5-6: Urutan Pose dan Animasi 3D](./docs/roadmap-3d/03-rigging-animasi-3d.jpg)

- **Fokus Materi:** Hierarki *bone/group* (parent–child), prinsip animasi (*anticipation*, *follow-through*, *squash & stretch* halus), *looping* mulus, dan ekspor beberapa *animation clip* dalam satu file `.glb`.
- **Peran AI Nano Banana:** Membuat *pose sequence sheet* sebagai referensi siluet gerakan (idle, langkah jalan, lari condong ke depan, ayunan pedang, ayunan kapak).
- **Latihan:** Animasikan 1 karakter utama untuk semua aksi gameplay inti dan 1 monster dengan gerakan jalan & serang.
- **Target Checklist:**
  - [ ] Klip `Idle` & `Walk` (*seamless loop*)
  - [ ] Klip `Run` / Sprint dengan kemiringan tubuh terbaca
  - [ ] Klip `Attack` (tebasan/tembakan) & `Gather` (menebang/menambang)
  - [ ] Klip `Hurt` & `Death`
  - [ ] 1 monster dengan minimal 3 klip animasi (`Idle`, `Chase`, `Attack`)
- **Integrasi `PIXEL-WILDERNESS`:** Nama klip animasi selaras dengan state game (`Idle`, `Walk`, `Run`, `Attack`, `Gather`, `Build`, `Hurt`, `Death`).

---

### Bulan 7–8 · Lingkungan Modular, Tileset 3D & Biome

![Fase 7-8: Lingkungan Modular dan Tileset 4 Biome](./docs/roadmap-3d/04-lingkungan-modular-tileset-3d.jpg)

- **Fokus Materi:** Membuat **Modular Kit 3D** berbasis grid `1×1×1` unit yang saling menempel rapi (*snap-to-grid*), tekstur permukaan *seamless/tileable*, dan diferensiasi palet warna tiap biome (Hutan, Gunung Salju, Gurun/Oasis, Rawa, Dungeon).
- **Peran AI Nano Banana:** Generate diorama konsep tiap biome, pola transisi lantai/tebing, serta referensi tekstur dinding batu berlumut, papan kayu, pasir, dan salju.
- **Latihan:** Rakit 1 diorama mini yang menggabungkan 4 biome, lengkap dengan dinding kayu modular, gerbang batu, kabin beratap merah, jembatan kayu, pohon oak, pohon pinus, dan kaktus.
- **Target Checklist:**
  - [ ] Ubin tanah & air *seamless* untuk minimal 4 biome
  - [ ] Set dinding, gerbang, lantai, tangga, dan atap modular
  - [ ] 3–4 jenis pohon/vegetasi & batu sesuai biome
  - [ ] 1 diorama map 3D utuh yang dirakit hanya dari kit modular
- **Integrasi `PIXEL-WILDERNESS`:** Selaras dengan palet dan daftar material di `client/src/core/TextureFactory.ts` dan model di `client/src/world/VoxelModels.ts` / `client/src/chunks/ChunkManager.ts`.

---

### Bulan 9–10 · Pencahayaan, Material, VFX 3D & UI Pixel

![Fase 9-10: Pencahayaan Malam, VFX Tower, dan HUD Pixel](./docs/roadmap-3d/05-lighting-vfx-ui-pixel.jpg)

- **Fokus Materi:** Siklus pencahayaan Siang/Malam (*Directional Light*, *Ambient/Hemisphere*, *Point Light* untuk api unggun & obor), *Fog* biome, material *emissive* (kristal, lava, sihir), partikel 3D (api, debu, petir, es), serta keselarasan ikon HUD `32×32` dengan dunia 3D.
- **Peran AI Nano Banana:** Mockup suasana senja/malam, efek sihir/petir, tata letak HUD (bar darah, stamina, minimap, hotbar 8 slot), dan sheet ikon inventaris.
- **Latihan:** Poles 1 scene markas kayu dengan suasana malam berkabut, kristal menyala, efek tower sihir/petir, dan *overlay* HUD pixel art yang bersih.
- **Target Checklist:**
  - [ ] Setup pencahayaan Siang, Senja, dan Malam yang terbaca jelas
  - [ ] Minimal 3 material *emissive* (obor, kristal, energi tower)
  - [ ] **5 efek VFX** (api, debu jalan, percikan tebasan, es, petir)
  - [ ] Set ikon inventaris `32×32` seragam + tampilan HUD lengkap
- **Integrasi `PIXEL-WILDERNESS`:** Terhubung dengan `client/src/world/LightingController.ts`, `client/src/systems/VFXManager.ts`, dan `client/src/ui/HUD3D.ts`.

---

### Bulan 11–12 · Optimasi Game & Proyek Akhir (*Playable Demo*)

![Fase 11-12: Demo Playable Survival Tower Defense 3D](./docs/roadmap-3d/06-proyek-akhir-playable-3d.jpg)

- **Fokus Materi:** Optimasi performa 3D web/browser (*polycount budget*, penggabungan tekstur ke *texture atlas*, *instancing* untuk ubin/pohon berulang, kompresi `.glb`), *playtesting* sudut pandang kamera, serta penyajian portofolio (turntable & video gameplay pendek).
- **Peran AI Nano Banana:** Key visual / thumbnail proyek akhir, referensi desain bos kolosal (*Ancient Dragon*), dan konsep komposisi *base defense*.
- **Latihan:** Gabungkan karakter, tower, monster, biome, VFX, dan HUD buatanmu ke satu skenario *survival tower defense* yang bisa dimainkan penuh (siang → senja → serbuan malam + boss).
- **Target Checklist:**
  - [ ] Ganti minimal 1 biome / 1 set karakter & tower di `PIXEL-WILDERNESS` dengan `.glb` buatanmu
  - [ ] Daftarkan aset di `client/public/assets/manifest.json`
  - [ ] Tes performa FPS stabil di browser (tanpa tekstur blur)
  - [ ] Rekam demo gameplay 30–60 detik & buat portofolio (Itch.io / Sketchfab / GitHub)

---

## Jadwal Praktik Mingguan — Bulan 1 (Mulai Blockbench Hari Ini)

Jadwal ini dirancang untuk **30–60 menit/hari** sehingga di akhir **Hari 1** kamu sudah bisa melihat model `.glb` buatanmu sendiri berputar secara langsung di game **PIXEL WILDERNESS 3D**.

### Hari 1 — Quickstart 30 Menit (Tes Pertama ke Game!)
- [ ] **Menit 0–5 (Buka Blockbench):** Buka [blockbench.net](https://web.blockbench.net/) (langsung di browser, gratis) atau install versi desktop → pilih **Generic Model** → isi **File Name:** `campfire` → **UV Mode:** `Per-face UV` → **Texture Size:** `16 × 16` (atau `32 × 32`).
- [ ] **Menit 5–15 (Buat Bentuk Pertama — Api Unggun / Peti Kayu):**
  - Tambahkan 2 batang kayu menyilang (`Add Cube`, ukuran `12 × 2 × 2`, putar `45°` & `-45°`), 6 batu kecil melingkar di dasar, dan 2 blok api di tengah.
  - Pastikan dasar model tepat menempel di lantai (`Y = 0`) dan berada di tengah grid (`X = 0, Z = 0`).
  - *(Opsional untuk animasi otomatis di game: beri nama grup api `flame` supaya api otomatis berkedip di `PIXEL-WILDERNESS`!)*
- [ ] **Menit 15–22 (Lukis Tekstur Piksel):** Klik tab **Paint** → buat tekstur `Create Texture` (`16×16` atau `32×32`, centang **Pixel Art**) → warnai dengan palet terbatas (cokelat gelap, cokelat hangat, abu batu, oranye & kuning api).
- [ ] **Menit 22–30 (Ekspor & Uji di Game!):**
  1. Di Blockbench: **File → Export → Export glTF Model** → pilih format **`.glb` (Binary)** + centang **Embed Textures** → simpan sebagai `client/public/assets/models/campfire.glb`.
  2. Buka `client/public/assets/manifest.json` lalu tambahkan 1 baris di dalam `"models"`:
     ```json
     "models": {
       "building_campfire": "campfire.glb"
     }
     ```
  3. Refresh **`http://localhost:5173/`** — api unggun buatanmu langsung muncul dan berputar di pulau Main Menu serta di dalam dunia game!

### Minggu 1 · Fondasi Grid, Axis & 5 Prop Alam (30–45 menit/hari)
- [ ] **Hari 1:** Quickstart `campfire.glb` & verifikasi live di `PIXEL-WILDERNESS`
- [ ] **Hari 2:** `rock.glb` (batu berlumut dari 3–4 kubus bertumpuk, latih komposisi siluet asimetris) → tes sebagai `"resource_rock"`
- [ ] **Hari 3:** `oak_log.glb` & `torch.glb` (obor dinding/tanah + grup bernama `flame`) → tes sebagai `"building_torch"`
- [ ] **Hari 4:** `storage_chest.glb` (peti kayu dengan sabuk besi & kunci emas) → tes sebagai `"building_storage_chest"`
- [ ] **Hari 5:** `tree.glb` (pohon ek voxel: batang + 3 blok kanopi daun bertingkat) → tes sebagai `"resource_tree"` (langsung tampil di pulau Main Menu!)
- [ ] **Hari 6–7 (Review):** Cek semua 5 prop di dalam game dari sudut *top-down*; samakan skala & terang-gelap warna agar seragam

### Minggu 2 · Item Genggam & Senjata Survival (5 Item 3D)
- [ ] **Hari 8–9:** `wooden_sword.glb` & `iron_sword.glb` (fokus siluet gagang, guard, dan bilah tajam)
- [ ] **Hari 10–11:** `stone_axe.glb` & `iron_pickaxe.glb` (latih keseimbangan proporsi kepala alat agar mudah dibedakan dari jauh)
- [ ] **Hari 12:** `wooden_bow.glb` (bentuk lengkung voxel + tali busur tipis)
- [ ] **Hari 13–14:** `healing_potion.glb` (botol kaca + cairan merah + tutup gabus) & evaluasi proporsi semua senjata berdampingan

### Minggu 3 · UV Mapping, *Texel Density* & Prop Crafting (5 Aset)
- [ ] **Hari 15–16:** `workbench.glb` (meja kerja + palu + paron mini di atas meja) → tes sebagai `"building_workbench"`
- [ ] **Hari 17–18:** `crystal_node.glb` & `iron_vein.glb` (latih tekstur kristal menyala & urat bijih) → tes `"resource_crystal_node"` & `"resource_iron_vein"`
- [ ] **Hari 19–20:** `wooden_wall.glb` & `stone_wall.glb` (pastikan lebar tepat `16 unit = 1 blok` agar saling menempel tanpa celah saat dibangun berjejer) → tes `"building_wooden_wall"`
- [ ] **Hari 21:** Audit *texel density* — pastikan ukuran 1 piksel di dinding, peti, dan batu terlihat sama besar

### Minggu 4 · Mini-Showcase Bulan 1 & Evaluasi
- [ ] **Hari 22–24:** Buat 4 item kecil tambahan (daging panggang, botol air, bijih emas, pelat pagar) hingga total **15 item/prop**
- [ ] **Hari 25–26:** Buat 2 tekstur blok datar `32×32` (`grass_32.png` & `wood_plank_32.png`) di LibreSprite/Aseprite → simpan di `client/public/assets/textures/` & daftarkan `"tile_0"` dan `"wood_plank"` di `manifest.json`
- [ ] **Hari 27–28:** Masuk game, bangun mini-camp berisi `campfire`, `torch`, `workbench`, `storage_chest`, dan `wooden_wall` buatanmu sendiri, lalu ambil screenshot progres Bulan 1!

---

## Panduan Teknis `GLTFLoader` di `PIXEL-WILDERNESS` (Sudah Terpasang!)

Sistem custom asset sudah terimplementasi di [AssetLoader.ts](./client/src/core/AssetLoader.ts) dan terhubung ke seluruh engine 3D (`GameWorld3D`, `VoxelModels`, `VoxelPlayer`, `VoxelMonster`, `VoxelBuilding`, `BuildPreview3D`, dan `TextureFactory`).

### Fitur Otomatis yang Sudah Aktif
1. **Pixel-Art Crisp Otomatis:** Semua tekstur di dalam `.glb` dan `.png` dipaksa memakai `THREE.NearestFilter` + `generateMipmaps = false` (anti-blur) serta *flat shading* matte agar menyatu dengan dunia voxel.
2. **Auto-Ground & Center:** Model otomatis disejajarkan ke tengah (`X=0, Z=0`) dan alasnya tepat menapak tanah (`Y=0`), plus bisa diatur `scale`, `rotationY` (derajat), dan `yOffset` di `manifest.json`.
3. **Animasi `.glb` Otomatis:** Jika model karakter/monster `.glb` memiliki *Animation Clips* (`Idle`, `Walk`, `Run`, `Attack`, `Gather`, `Hurt`, `Death`), `AnimationMixer` otomatis memutar dan melakukan *cross-fade* sesuai aksi gameplay.
4. **Hook Node Tower & Api:** Beri nama grup/objek di Blockbench:
   - `turret` / `turretHead` → otomatis berputar membidik musuh saat tower menembak!
   - `flame` / `crystal` / `anim` → otomatis berkedip (api) atau melayang berputar (kristal tower)!
5. **Fallback Aman:** Jika sebuah key tidak didaftarkan atau file belum ada, game otomatis memakai model bawaan tanpa error.
6. **Cek Status di Browser (DevTools `F12`):** Buka tab **Console** lalu ketik `pwAssets()` untuk melihat daftar model, tekstur, ikon yang berhasil dimuat, atau pesan error jika ada salah ketik nama file.

### Daftar Key yang Didukung di `client/public/assets/manifest.json`

| Kategori | Contoh Key di `manifest.json` | Folder File |
| :--- | :--- | :--- |
| **Player / Hero** | `player_ranger`, `player_knight`, `player_mage`, `player_engineer`, atau `player` (semua kelas) | `client/public/assets/models/` |
| **Monster & Boss** | `monster_slime`, `monster_goblin`, `monster_wolf`, `monster_skeleton`, `monster_ancient_dragon`, dll. | `client/public/assets/models/` |
| **Bangunan & Tower** | `building_campfire`, `building_torch`, `building_workbench`, `building_storage_chest`, `building_wooden_wall`, `building_stone_wall`, `building_gate`, `building_archer_tower`, `building_cannon_tower`, `building_magic_tower`, `building_ice_tower`, `building_fire_tower`, `building_tesla_tower` | `client/public/assets/models/` |
| **Resource Alam** | `resource_tree`, `resource_pine_tree`, `resource_dead_tree`, `resource_rock`, `resource_iron_vein`, `resource_gold_vein`, `resource_crystal_node`, `resource_berry_bush`, `resource_cactus`, `resource_dungeon_chest` | `client/public/assets/models/` |
| **Tekstur Blok 3D** | `tile_0` (rumput), `tile_1` (hutan), `tile_2` (air), `tile_3` (pasir), `tile_5` (salju), `wood_bark`, `wood_plank`, `stone_block`, `roof_red`, `crystal` | `client/public/assets/textures/` |
| **Ikon UI (`32×32`)** | `wooden_sword`, `iron_sword`, `axe`, `pickaxe`, `bow`, `healing_potion`, `wood`, `stone`, `campfire`, `archer_tower`, dll. | `client/public/assets/icons/` |

---

## Paket Aset Konsep Awal PIXEL WILDERNESS (Nano Banana)

### 1. Turnaround Sheet Karakter Ranger 3D (Siap Pakai Referensi)

![Turnaround Sheet Karakter Ranger 3D](./docs/concepts/character-turnaround-ranger.jpg)

**Cara mengubahnya menjadi model 3D `.glb`:**
1. **Via Blockbench (Paling Rapi & Ringan):** Potong gambar menjadi 3 file (*Depan*, *Samping*, *Belakang*) → masukkan sebagai *Reference Image* di viewport **Blockbench** → susun blok tubuh sesuai proporsi → lukis tekstur `64×64` → beri *pivot* di bahu, pinggul, dan leher → ekspor ke `client/public/assets/models/ranger.glb`.
2. **Via Image-to-3D (Cepat):** Unggah tampilan *Depan* (atau multi-view) ke **Tripo3D / Meshy / Hunyuan3D** → ekspor `.glb` → buka di **Blender** untuk *Decimate* (kurangi poligon agar ringan di browser) & pastikan tekstur memakai filter *Closest/Nearest* sebelum disimpan ke `client/public/assets/models/`.

### 2. Sheet 16 Ikon Item Survival Pixel Art *(Menunggu Kapasitas Server)*

> [!NOTE]
> Gambar sheet 16 ikon pixel art belum berhasil di-generate karena server `gemini-nano-banana-3` sementara terkena error kapasitas (`HTTP 503 UNAVAILABLE`). Kamu bisa jalankan ulang nanti dengan prompt siap pakai berikut:

```text
Generate a 1:1 clean 4x4 grid sprite sheet of 16 distinct 16-bit retro pixel art RPG survival item icons evenly spaced with generous margins on a pure solid flat white background: wooden sword, iron sword, stone axe, iron pickaxe, wooden bow, red healing potion, cooked meat, water canteen, oak wood log, stone brick, iron ore chunk, gold nugget, glowing blue crystal, wooden chest, flaming torch, and campfire. Crisp sharp pixel edges, dark outlines, cohesive vibrant retro RPG color palette, zero anti-aliasing blur, strictly no grid lines and no text labels.
```

**Langkah lanjut setelah gambar dibuat:** Hapus background putih → potong grid `4×4` di LibreSprite/Aseprite → resize ke `32×32` memakai metode **Nearest Neighbor** → rapikan piksel nyasar → simpan ke `client/public/assets/icons/` (menggantikan ikon prosedural di `TextureFactory.ts`).

### 3. Konsep Outpost Biome Hutan & 4 Tower Pertahanan *(Menunggu Kapasitas Server)*

> [!NOTE]
> Gambar konsep outpost & 4 tower juga tertunda sementara karena error kapasitas `HTTP 503 UNAVAILABLE`. Prompt siap pakai:

```text
Generate a 16:9 clean orthographic top-down 3D isometric voxel showcase of a Green Forest survivor base outpost featuring 4 distinct readable low-poly voxel defense towers arranged around a central cobblestone campfire courtyard: a Wooden Archer Watchtower, a Stone Iron Cannon Tower, a Glowing Blue Arcane Crystal Magic Tower, and a Copper Coil Tesla Lightning Tower, bordered by wooden palisade walls and blocky oak trees. Crisp retro pixel-art textures on blocky 3D models, bright crisp daylight, clean uncluttered presentation, strictly no text labels.
```

**Langkah lanjut:** Gunakan siluet 4 tower (*Archer, Cannon, Magic, Tesla*) sebagai acuan tinggi, warna aksen, dan keterbacaan di kamera *top-down* saat memodelkan di Blockbench untuk `client/src/buildings/VoxelBuilding.ts`.

---

## Cheatsheet Prompt AI Nano Banana

| Jenis Aset | Template Prompt Siap Salin |
| :--- | :--- |
| **Ikon Pixel Art** | `16-bit pixel art RPG survival item icons sheet (LIST ITEM), crisp pixels, limited retro color palette, clean dark outline, flat solid white background, no anti-aliasing, evenly spaced 4x4 grid, no text` |
| **Turnaround Karakter 3D** | `3D voxel low-poly (KELAS/KARAKTER) turnaround reference sheet, exact front view, side profile view, back view, symmetric A-pose, blocky Blockbench-ready chibi proportions, crisp pixel art textures, flat even studio lighting, plain light gray background, no text or arrows` |
| **Tekstur Blok Seamless** | `seamless tileable pixel art texture of (MATERIAL: mossy cobblestone / oak wood planks / desert sand / snow), flat top-down orthographic view, crisp 32x32 pixel art style, no perspective distortion, even lighting, retro RPG game texture` |
| **Monster / Boss 3D** | `3D voxel low-poly (NAMA MONSTER/BOSS) concept art, 3/4 orthographic view, dramatic readable silhouette for top-down game, crisp nearest-neighbor pixel textures, plain neutral studio background, soft shadow, no text` |
| **Diorama Biome** | `orthographic isometric 3D voxel diorama of (NAMA BIOME) survival area with modular 1x1 snap-together blocks, crisp retro pixel art textures, cohesive color palette, bright clear lighting, no text or logos` |

---

## Aturan Emas 3D Pixel Art & Optimasi Web

1. **Selalu pakai `NearestFilter` tanpa blur/mipmap** — Sama seperti standar di [TextureFactory.ts](./client/src/core/TextureFactory.ts) (`magFilter = THREE.NearestFilter`, `minFilter = THREE.NearestFilter`, `generateMipmaps = false`).
2. **Jaga konsistensi *Texel Density*** — Jangan mencampur tekstur `16×16` pada pedang dengan `512×512` pada dinding di dekatnya; pilih satu standar utama (`16 px/unit` atau `32 px/unit`).
3. **Batasi palet warna** — Gunakan palet harmonis (misal dari *Lospec*) agar karakter, tower, monster, dan terrain terasa satu dunia.
4. **Prioritaskan siluet *Top-Down*** — Tonjolkan bahu, topi/hood, senjata besar, dan mahkota tower karena bagian atas & tepi paling jelas terlihat dari kamera game.
5. **Anggaran *Polycount* & Ukuran File** — Untuk game web multiplayer: target prop kecil `< 300 tris`, karakter `< 800–1.500 tris`, tower `< 1.000 tris`, boss `< 3.000 tris`, dan gabungkan tekstur ke *texture atlas* agar *draw call* tetap rendah.
6. **Rutin kecil tapi konsisten** — Targetkan **30–60 menit/hari**: 1 aset kecil selesai tiap 2–3 hari jauh lebih efektif daripada 1 proyek besar yang mandek.
