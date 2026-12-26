# Rencana Terbaik Pixel Art 64-Bit (HD Pixel Art) dengan AI Nano Banana

Panduan lengkap membuat aset **Pixel Art 64-Bit** (*64×64 HD Pixel Art* bergaya *Sea of Stars*, *Owlboy*, *Metal Slug*, dan selaras dengan standar `64×64` di [TextureFactory.ts](./client/src/core/TextureFactory.ts)) menggunakan **AI Nano Banana** secara konsisten dari nol sampai siap masuk ke game **PIXEL WILDERNESS**.

---

## Apa Ciri Khas "Pixel Art 64-Bit"?

Berbeda dari 8-bit/16-bit yang sangat minimalis (`16×16` piksel, 4–16 warna), gaya **64-Bit HD Pixel Art** memiliki standar berikut:
- **Kanvas Dasar:** `64×64` piksel per tile lingkungan / karakter / prop detail *(dan `32×32`–`64×64` untuk ikon UI)*.
- **Palet Warna Kaya:** **32–64 warna** dalam 1 palet harmonis dengan teknik **Hue Shifting** (bayangan bergeser lebih dingin ke biru/ungu, cahaya bergeser lebih hangat ke kuning/krem).
- **Detail Material Terbaca:** Serat kayu, kilau kaca botol, sambungan baju zirah, lipatan jubah, dan lumut batu tampak jelas tanpa blur.
- **Anti-Blur Mutlak:** Wajib tetap memakai **Nearest Neighbor (`THREE.NearestFilter`)** dan *selective colored outlines* (garis tepi gelap mengikuti warna objek, bukan hitam polos semua).

---

## Rencana 5 Pilar + Contoh Hasil & Prompt Master Nano Banana

### 1. Dasar Piksel (64-Bit · Item, Prop, Siluet & Shading)

![Dasar Piksel 64-Bit: 10 Item dan Prop Survival](./docs/pixel-art-64bit/01-dasar-piksel-64bit.jpg)

- **Fokus Kualitas 64-Bit:**
  - Gunakan 4–5 tingkat terang–gelap per material (*deep shadow → shadow → midtone → highlight → specular dot*).
  - Kelompokkan piksel menjadi **pixel cluster** yang bersih (hindari titik-titik acak/*pillow shading*).
  - Jaga arah datang cahaya konsisten (**atas-kiri 45°**) pada semua item & prop.
- **Target Produksi:** 15–20 item RPG & 8–10 prop alam (`64×64` per objek).
- **Prompt Master Nano Banana (Siap Salin):**
  ```text
  16:9 high-craft 64-bit HD pixel art RPG survival item & small prop showcase sheet (64x64 detailed pixel-art resolution per object, inspired by Sea of Stars, Owlboy, and Metal Slug): [DAFTAR 10 ITEM/PROP], arranged neatly in 2 rows of 5 on a clean dark slate background. Crisp pixel clusters, rich hue-shifted shading, selective dark colored outlines, top-left lighting, zero blur, no text or labels.
  ```

---

### 2. Karakter & Perspektif (64-Bit · Proporsi & 4 Arah Konsisten)

![Karakter dan Perspektif 64-Bit: Turnaround 4 Arah Ranger](./docs/pixel-art-64bit/02-karakter-perspektif-64bit.jpg)

- **Fokus Kualitas 64-Bit:**
  - **Proporsi ideal `64×64`:** Tinggi karakter 3–3,5× ukuran kepala agar ekspresi wajah, hood, tali kulit, senjata, dan sepatu tetap terbaca tajam.
  - **Sudut Kamera *Top-Down 3/4*:** Tampilkan 4 arah sejajar (**Depan, Kiri, Kanan, Belakang**) dalam satu sheet supaya tinggi mata, bahu, pinggang, dan kaki 100% konsisten.
  - Beri **bayangan elips piksel** di bawah kaki agar karakter terasa menapak di tanah.
- **Target Produksi:** 4 kelas hero (*Ranger, Knight, Arcanist, Engineer*) + 5 monster utama dalam turnaround 4 arah.
- **Prompt Master Nano Banana (Siap Salin):**
  ```text
  16:9 high-craft 64-bit HD pixel art RPG character turnaround sheet (64x64 style like Sea of Stars and Chrono Trigger HD): [DESKRIPSI KARAKTER & GEAR], shown cleanly from 4 consistent top-down 3/4 RPG directions side-by-side — Front view, Left side view, Right side view, and Back view — identical proportions across all views, crisp pixel clusters, hue-shifted shading, soft pixel ground shadow, flat neutral gray background, zero blur, no text or arrows.
  ```

---

### 3. Animasi (64-Bit · Sprite Sheet `Idle`, `Walk/Run`, `Attack`)

![Animasi 64-Bit: Sprite Sheet 3 Baris Ranger](./docs/pixel-art-64bit/03-animasi-64bit.jpg)

- **Fokus Kualitas 64-Bit:**
  - **Jumlah Frame Ideal:** `Idle` (4–6 frame, 6–8 FPS), `Walk/Run` (6–8 frame, 10–12 FPS), `Attack` (5–6 frame dengan 1–2 frame **motion smear arc** cerah agar tebasan/tembakan terasa bertenaga).
  - **Secondary Motion:** Pada 64-bit, biarkan jubah, ujung hood, dan bulu anak panah bergerak terlambat 1 frame (*follow-through*) untuk kesan hidup.
  - Selalu generate **1 karakter yang sama dalam 1 sheet 3 baris × 6 frame** agar warna & ukuran tidak melenceng antar pose.
- **Target Produksi:** 1 sprite sheet lengkap (`Idle`, `Walk/Run`, `Attack`) untuk hero & monster utama.
- **Prompt Master Nano Banana (Siap Salin):**
  ```text
  16:9 high-craft 64-bit HD pixel art RPG character animation sprite sheet (64x64 style like Sea of Stars and Metal Slug) organized into 3 clean horizontal rows of 6 frames each on a clean dark studio background: Row 1 = subtle breathing Idle cycle, Row 2 = fluid Walk/Run stride cycle with cloak secondary motion, Row 3 = dynamic Attack sequence with crisp bright pixel motion smear arc. Same [DESKRIPSI KARAKTER] across every frame, crisp pixel clusters, zero blur, no text, no numbers, no grid lines.
  ```

---

### 4. Lingkungan & Tileset (64-Bit · Modular `64×64` & Map Outpost)

![Lingkungan dan Tileset 64-Bit: Modular Kit dan Map Hutan](./docs/pixel-art-64bit/04-lingkungan-tileset-64bit.jpg)

- **Fokus Kualitas 64-Bit:**
  - **Grid Modular `64×64`:** Semua ubin tanah, jalan batu, tepi air, dinding kayu, dan lantai dungeon memakai kepadatan piksel seragam agar menyambung mulus tanpa garis potongan.
  - **Kontras Nilai (*Value Hierarchy*):** Buat warna lantai/tanah sedikit lebih lembut (*desaturated*), sedangkan karakter, dinding depan, dan api unggun lebih kontras agar gameplay langsung terbaca mata.
  - Gunakan layout **Split Showcase** (kiri: katalog tile modular, kanan: contoh map rakitan) saat konsep di Nano Banana supaya kamu langsung bisa memotong tile sekaligus melihat harmoni warnanya.
- **Integrasi Langsung ke `PIXEL-WILDERNESS`:** Potong ubin `64×64` (rumput `tile_0`, kayu `wood_plank`, batu `stone_block`, dll.) → simpan di `client/public/assets/textures/` → daftarkan di `"textures"` pada [manifest.json](./client/public/assets/manifest.json).
- **Prompt Master Nano Banana (Siap Salin):**
  ```text
  16:9 high-craft 64-bit HD pixel art top-down 3/4 RPG survival environment & modular tileset showcase (64x64 style like Sea of Stars and Octopath HD-2D): left side shows a clean modular tileset kit (grass tiles, cobblestone path, walls, gate, water edges, trees, cabin, props); right side shows a lush playable [NAMA BIOME] outpost map assembled seamlessly from those exact tiles with warm lantern glow. Rich hue-shifted palette, crisp sharp pixel edges, zero blur, no text or labels.
  ```

---

### 5. UI & Efek VFX (64-Bit · HUD, Hotbar & Partikel Sihir)

![Referensi Suasana HUD dan VFX Pixel](./docs/roadmap-3d/05-lighting-vfx-ui-pixel.jpg)

> [!NOTE]
> Gambar khusus sheet terpisah *UI Kit + VFX 64-Bit* tertunda sementara karena kuota generate model `gemini-nano-banana-3` baru saja habis (`HTTP 429 ResourceExhausted`, reset dalam ±4 jam). Gambar di atas adalah referensi HUD + efek VFX malam yang sudah berhasil kita buat sebelumnya; setelah kuota reset, jalankan prompt master di bawah untuk menghasilkan sheet UI & VFX 64-bit terpisah.

- **Fokus Kualitas 64-Bit:**
  - **UI RPG Berbingkai:** Bingkai kayu berukir + sudut emas (*bevel highlight* atas, *shadow* bawah), bar HP ruby & stamina zamrud, hotbar 8 slot, dan tombol dengan state `Normal / Hover / Pressed`.
  - **Prinsip VFX Pixel (3 Fase):** *Antisipasi kecil → Flash inti putih-cerah (1–2 frame) → Percikan / asap memudar*.
  - Simpan ikon item `32×32` atau `64×64` ke `client/public/assets/icons/` lalu daftarkan di `"icons"` pada [manifest.json](./client/public/assets/manifest.json).
- **Prompt Master Nano Banana (Siap Salin saat Kuota Reset):**
  ```text
  16:9 high-craft 64-bit HD pixel art RPG survival UI kit and VFX sprite showcase sheet on a clean deep charcoal studio background (Sea of Stars / Metal Slug style): left half displays ornate wooden-and-gold framed pixel HUD elements (ruby heart health bar, emerald stamina bar, hunger and thirst meters, 8-slot hotbar with crisp survival icons, minimap frame, bevel RPG buttons); right half displays crisp pixel art VFX sequences (campfire flame burst, cyan sword slash arc, chain lightning bolt, golden level-up aura, frost shatter crystals, dust puff). Razor-sharp pixel clusters, rich hue-shifted shading, zero blur, strictly no text or letters.
  ```

---

## Workflow Wajib: Mengubah Output Nano Banana Jadi Aset 64-Bit Siap Game

Gambar AI secara bawaan berukuran resolusi tinggi (misal `1408×768`), sehingga supaya menjadi **pixel art `64×64` murni tanpa piksel nyasar (*mixels*)**, lakukan 4 langkah cepat ini:

1. **Generate di Latar Polos** (abu-abu netral atau slate gelap) memakai prompt master di atas.
2. **Potong & Hapus Latar** tiap objek/tile/frame di **Aseprite / LibreSprite / Photopea**.
3. **Pixel-Snap ke Grid Asli (`64×64` / `32×32`)**:
   - Gunakan *Resize → Nearest Neighbor* (atau fitur *Pixelate / Downscale* di Aseprite/Pixelover).
   - Kunci palet ke **Indexed Color (32–64 warna)** agar warna menyatu dan tidak ada piksel buram di tepi.
4. **Pasang ke `PIXEL-WILDERNESS`**:
   - Tekstur blok `64×64` `.png` → `client/public/assets/textures/` → daftar di `"textures"` pada [manifest.json](./client/public/assets/manifest.json).
   - Ikon HUD `32×32`/`64×64` `.png` → `client/public/assets/icons/` → daftar di `"icons"` pada [manifest.json](./client/public/assets/manifest.json).
   - Refresh browser (`Ctrl + F5`) — [AssetLoader.ts](./client/src/core/AssetLoader.ts) otomatis memakainya dengan `THREE.NearestFilter` tajam!
