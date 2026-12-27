# PIXEL WILDERNESS 3D
**3D Voxel Open World Survival + Tower Defense + Multiplayer Online**
*(Three.js + TypeScript + Vite + Node.js + Express + Socket.IO + SQLite — termasuk versi klasik 2D Phaser 3 di `/2d`)*

---

## Teknologi yang Digunakan

- **Frontend 3D**: **Three.js**, **TypeScript**, **Vite**, HTML5, CSS3 (WebGL baseline + fallback otomatis jika WebGL tidak tersedia)
- **Visual Voxel**: Tekstur pixel art dengan `THREE.NearestFilter` (tajam tanpa blur), kamera **Orthographic Top-Down 3D**, shadow ringan, fog biome, `InstancedMesh` chunk terrain, dan folder aset siap pakai untuk model **Blender / Blockbench** (`client/public/assets/models/`).
- **Backend & Multiplayer**: **Node.js**, **Express.js**, **Socket.IO** (Server-Authoritative, Room-based 2–10 pemain, anti-cheat validasi kecepatan/jarak/damage/crafting/building).
- **Database**: **SQLite** (12 tabel + achievements, prepared statements, password hashing `scrypt` + random salt, siap dikembangkan ke PostgreSQL).

---

## Fitur Utama

1. **Dunia 3D Voxel 5 Biome (Seeded Chunk Streaming)**: *Green Forest*, *Snow Mountain*, *Desert (+ Oasis)*, *Dark Swamp*, dan *Ancient Dungeon (+ Jebakan & Peti)*.
2. **Karakter 3D Voxel (8 Animasi & Gear Terlihat)**: 4 kelas (*Ranger, Knight, Arcanist, Engineer*), 6 warna skin, animasi `Idle`, `Walk`, `Run`, `Attack`, `Gather`, `Build`, `Hurt`, `Death`, Name Tag 3D, serta senjata & armor 3D yang langsung terlihat saat di-equip.
3. **Survival Server-Synced**: Siklus Siang/Malam + pencahayaan matahari/bulan + lentera malam, Cuaca 3D (*Clear, Rain, Snow, Sandstorm, Fog*), `Health`, `Stamina`, `Hunger`, `Thirst`, `Temperature`.
4. **Gathering, Inventory Drag-Drop & Crafting**: 10+ jenis resource, 24 slot tas, 8 slot hotbar (`1–8`), 3 slot equipment, 25+ resep crafting tervalidasi server.
5. **Base Building 3D & 6 Tower Pertahanan Otomatis**: 10 bangunan (*Wooden/Stone Wall, Gate, Floor, Roof, Storage Chest, Workbench, Campfire, Base Torch, Farm Plot*) + 6 Tower beranimasi (*Archer, Cannon AoE, Magic, Ice Slow, Fire Burn, Tesla Chain Lightning*) dengan upgrade Lv.1–5 & pilihan target.
6. **Monster AI 3D & 5 Boss Kolosal**: 16 monster biome (7-state AI + night raid) + 5 Boss (*Forest Guardian, Frost King, Desert Colossus, Swamp Abomination, Ancient Dragon* bersayap 3D) dengan Boss Health Bar & skill khusus.
7. **Multiplayer Online, Quest & Save/Load SQLite**: Register/Login aman, Create/Join Room, Room Lobby + Host Controls (Start/Settings/Kick), Chat + `/help`, Quests & Achievements, dan auto-save saat bermain atau disconnect.

---

## Panduan Lengkap Menjalankan Game (Untuk Pemula)

### 1. Memasang Node.js
- Unduh dan pasang **Node.js v22 atau v24 LTS** dari https://nodejs.org.
- Pastikan berhasil dengan membuka terminal:
  ```powershell
  node -v
  npm -v
  ```

### 2. Membuka Proyek di Visual Studio Code
- Buka **VS Code** → **File → Open Folder** → pilih folder `PIXEL-WILDERNESS`.
- Buka terminal terpadu di VS Code dengan menekan **`Ctrl + ` `** (atau menu **Terminal → New Terminal**).

### 3. Menginstal Dependency
```powershell
npm install
```

### 4. Mengatur File Environment (`.env`)
- Salin file contoh `.env.example` menjadi `.env`:
  ```powershell
  Copy-Item .env.example .env
  ```
- Anda bisa mengubah `PORT` (default `3000`) atau `SESSION_SECRET` di dalam `.env`.

### 5. Menjalankan Frontend & Backend
Ada dua cara yang sama-sama mudah:

- **Cara A — Mode Development (Live Reload otomatis untuk 3D TypeScript + Server bersamaan)**:
  ```powershell
  npm run dev
  ```
  Lalu buka **`http://localhost:5173`** di browser! *(Vite otomatis menyambungkan `/api` dan `/socket.io` ke backend `localhost:3000`).*

- **Cara B — Mode Build & Produksi (1 Server di port 3000)**:
  ```powershell
  npm run build
  npm start
  ```
  Lalu buka **`http://localhost:3000`** di browser! *(Versi 2D klasik tetap dapat dibuka di `http://localhost:3000/2d`).*

### 6. Membuka Game di Browser
- Gunakan **Google Chrome**, **Microsoft Edge**, atau **Firefox** versi terbaru pada PC/Laptop.
- Pastikan WebGL / Hardware Acceleration aktif (jika tidak tersedia, halaman fallback otomatis menawarkan versi 2D).

### 7. Membuat Room
1. Di **Main Menu**, masukkan nama di panel **Survivor Profile** (Guest, Login, atau Register).
2. Klik **▶ PLAY (QUICK START)** untuk langsung masuk dunia 3D, **ATAU** klik **🌍 CREATE ROOM / WORLD** → atur Seed, Max Players (2–10), Difficulty → klik **OPEN ROOM LOBBY**.

### 8. Menguji Multiplayer dengan Dua Browser
1. Di **Browser 1 (Host)**: buat room lewat **CREATE ROOM / WORLD → OPEN ROOM LOBBY**, lalu salin **Room Code (6 huruf)**.
2. Buka **Browser 2 / Jendela Incognito** ke URL yang sama (`http://localhost:5173` saat `npm run dev`, atau `http://localhost:3000` saat `npm start`).
3. Di **Browser 2**: isi nama berbeda, klik **ENTER AS GUEST**, lalu klik **🔗 JOIN ROOM BY CODE**, tempel kode room, dan klik **JOIN CODE**.
4. Di **Browser 1 (Host)**: klik **▶ START 3D ADVENTURE** — kedua pemain akan langsung muncul dan bergerak secara real-time di dunia 3D yang sama!

### 9. Menghentikan Server
- Klik jendela terminal VS Code tempat server berjalan, lalu tekan **`Ctrl + C`** (tekan `Y` lalu `Enter` jika diminta konfirmasi).

---

## Kontrol Permainan 3D

| Tombol | Fungsi |
| :--- | :--- |
| `W A S D` / `Arrow Keys` | Bergerak searah kamera 3D |
| `Shift` | Berlari (Sprint — memakai Stamina) |
| `Scroll Mouse` | Zoom kamera masuk / keluar |
| `Klik Kiri` (atau tahan) | Menyerang / Menebang / Menambang / Memilih bangunan / Menempatkan bangunan |
| `Klik Kanan` / `Esc` | Keluar Build Mode / Pause Menu |
| `R` | Putar bangunan saat Build Mode |
| `E` | Interaksi cepat (tebang/panen/ambil air di dekat danau atau oasis) |
| `F` / `H` | Makan cepat / Minum Healing Potion cepat |
| `1` – `8` | Gunakan / pasang item dari Hotbar |
| `I` / `C` / `B` / `Q` / `M` / `P` | Buka **Inventory**, **Crafting**, **Build & Towers**, **Quests**, **World Map**, **Stats** |
| `Enter` | Chat Multiplayer (`/help`, `/unstuck`, `/save`, `/time night`, `/boss`) |

---

## Menjalankan Pengujian Otomatis & Prasyarat Demo Akhir

```powershell
npm run typecheck
npm run build
npm test
npm run test:lowspec   # Uji perbandingan Low / Medium / High (Pre-Demo Low Gate)
npm run predemo        # Prasyarat wajib sebelum demo akhir (build + test + low-spec gate)
```

Lihat hasil lengkap pengukuran frame time, RAM, respons input, dan revisi bottleneck pada [docs/LOW_SPEC_COMPATIBILITY_REPORT.md](docs/LOW_SPEC_COMPATIBILITY_REPORT.md).
