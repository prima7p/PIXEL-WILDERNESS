# PIXEL WILDERNESS
**Complete 2D Open World Survival + Tower Defense + Multiplayer Online Game (16-Bit Pixel Art)**

---

## Ringkasan Teknologi (Framework Terbaik yang Digunakan)

| Lapisan | Teknologi | Alasan Dipilih |
| :--- | :--- | :--- |
| **Frontend Game Engine** | **Phaser 3** + HTML5 Canvas (`1280×720`, `pixelArt: true`) | Standar terbaik untuk game 2D browser; mendukung kamera top-down, animasi sprite, input keyboard/mouse, partikel, dan performa 60 FPS tanpa build step rumit. |
| **UI & HUD** | **HTML5 + CSS3 Pixel Art Overlay** | Jauh lebih rapi, responsif, dan mudah dipelihara untuk Inventory Drag & Drop, Crafting, Chat, Room Lobby, dan Form Login/Register. |
| **Backend & Multiplayer** | **Node.js + Express.js + Socket.IO** | Satu bahasa (JavaScript) untuk client & server, sinkronisasi real-time antar 2–10 pemain per room, reconnection otomatis, dan validasi server penuh. |
| **Database** | **SQLite (`node:sqlite`, 12 tabel + siap migrasi PostgreSQL)** | Zero setup di Windows, menggunakan prepared statements aman, password di-hash dengan `scrypt` + random salt, mudah dipindah ke PostgreSQL cukup dengan mengganti `server/database/db.js`. |
| **Audio & Pixel Art** | **Procedural 16-bit Pixel Art Generator + Web Audio Synth** | Langsung dapat dimainkan dengan grafis 16-bit konsisten & musik per-biome tanpa aset ilegal; mendukung drop-in sprite sheet PNG asli di `public/assets/`. |

---

## Fitur Utama yang Sudah Diimplementasikan

1. **Karakter & Kontrol**: 8 animasi pixel-art (`Idle`, `Walk`, `Run`, `Attack`, `Gather`, `Build`, `Hurt`, `Death`), 4 kelas karakter (`Ranger`, `Knight`, `Arcanist`, `Engineer`), 6 warna skin, Name Tag, Level & XP, Respawn otomatis.
2. **Open World 5 Biome (Seeded Chunk Streaming)**:
   - **Green Forest** (Spawn aman, pohon, batu, danau, beri, rusa, Slime, Goblin, Wolf, Boss *Forest Guardian*)
   - **Snow Mountain** (Salju, es, pinus, kristal, Ice Slime, Frost Wolf, Snow Golem, Boss *Frost King*)
   - **Desert** (Pasir, kaktus, oasis air minum, bijih emas, Scorpion, Sand Worm, Desert Raider, Boss *Desert Colossus*)
   - **Dark Swamp** (Lumpur, kolam racun, pohon mati, kabut, Poison Slime, Swamp Zombie, Shadow Creature, Boss *Swamp Abomination*)
   - **Ancient Dungeon** (Ruangan & lorong batu, jebakan duri, peti harta, Skeleton, Dark Knight, Ancient Guardian, Boss *Ancient Dragon*)
3. **Sistem Survival Server-Synced**: Day/Night cycle, cuaca dinamis (`Clear`, `Rain`, `Snow`, `Sandstorm`, `Fog`), `Health`, `Stamina`, `Hunger`, `Thirst`, `Temperature`, efek racun & kehangatan Campfire.
4. **Resource Gathering & Inventory Drag-and-Drop**: 24 slot tas, 8 slot hotbar (`1–8`), 3 slot equipment (`Weapon`, `Armor`, `Tool`), tooltip rarity, dan penyimpanan otomatis ke SQLite.
5. **Crafting & Base Building**: 25+ resep crafting, Grid Build Mode dengan ghost preview + rotasi (`R`), 9 bangunan markas (`Wooden Wall`, `Stone Wall`, `Gate`, `Floor`, `Roof`, `Storage Chest`, `Workbench`, `Campfire`, `Farm Plot`), upgrade, repair, dan hak akses pemilik.
6. **Tower Defense (6 Tower Otomatis)**: `Archer Tower`, `Cannon Tower` (AoE), `Magic Tower` (jarak jauh), `Ice Tower` (slow 45%), `Fire Tower` (AoE + burn), dan `Tesla Tower` (chain lightning 3 target), lengkap dengan upgrade Lv.1–5 dan mode target (`Nearest`, `Lowest HP`, `Strongest`).
7. **Multiplayer Online & Security**: Create/Join Room, Room Code, Lobby, Host controls (Start, Settings, Kick), Chat + slash commands (`/help`, `/unstuck`, `/save`, `/time`, `/weather`, `/boss`), validasi anti-cheat di server.
8. **Quests, Achievements & Save System**: 8 quest berhadiah + 6 achievement + SQLite 12 tabel + Register/Login aman.

---

## Cara Menjalankan Secara Lokal

### Prasyarat
- **Node.js v22+** (disarankan v24, sudah terpasang di mesin Anda)

### Langkah Menjalankan
```powershell
# 1. Install dependensi (cukup sekali)
npm install

# 2. (Opsional) Salin .env.example menjadi .env untuk mengatur PORT atau SESSION_SECRET
Copy-Item .env.example .env

# 3. Jalankan server game
npm start
```
Buka browser modern (Chrome / Edge / Firefox) dan kunjungi:
**`http://localhost:3000`**

---

## Cara Menguji Multiplayer (2–4 Pemain)

1. Buka **`http://localhost:3000`** di browser utama Anda.
2. Masuk sebagai Guest atau Register akun baru, lalu klik **CREATE WORLD / ROOM** → **OPEN ROOM LOBBY**.
3. Salin **6-digit Room Code** yang tampil di Lobby.
4. Buka tab baru / jendela **Incognito** (atau komputer lain di Wi-Fi yang sama) ke `http://localhost:3000`.
5. Pilih nama/kelas berbeda, klik **JOIN ROOM BY CODE**, masukkan Room Code, lalu klik **JOIN CODE**.
6. Di browser Host, klik **START ADVENTURE** — kedua pemain langsung masuk ke dunia yang sama secara real-time!

---

## Kontrol Permainan

| Tombol | Fungsi |
| :--- | :--- |
| `W A S D` / `Arrow Keys` | Bergerak |
| `Shift` | Lari (Sprint — menggunakan Stamina) |
| `Klik Kiri` | Menyerang monster / Menebang-menambang resource / Memilih bangunan / Menempatkan bangunan (Build Mode) |
| `Klik Kanan` / `Esc` | Keluar dari Build Mode / Tutup menu |
| `E` | Quick Gather resource terdekat, panen Farm, atau ambil/minum air di dekat Danau/Oasis |
| `R` | Putar rotasi bangunan saat Build Mode |
| `1` – `8` | Gunakan / pasang item dari Hotbar |
| `I` / `C` / `B` | Buka **Inventory**, **Crafting**, **Building & Towers** |
| `Q` / `M` / `P` | Buka **Quests**, **World Map**, **Character Stats** |
| `Enter` | Buka Chat Multiplayer (ketik `/help` untuk daftar perintah) |
| `Scroll Mouse` | Zoom kamera masuk / keluar |

---

## Menjalankan Automated Tests

```powershell
npm test
```

---

## Panduan Deployment Produksi

1. Siapkan server VPS / Cloud (Railway, Render, Fly.io, atau Ubuntu VPS) dengan Node.js 24+.
2. Set environment variables:
   - `PORT=3000` (atau port platform)
   - `SESSION_SECRET=<string acak minimal 64 karakter>`
   - `DB_PATH=/var/data/pixel_wilderness.db` (volume persisten)
3. Gunakan reverse proxy **Nginx** atau **Caddy** dengan HTTPS (WSS WebSocket support untuk Socket.IO).
4. **Upgrade ke PostgreSQL**: ganti implementasi adapter query di `server/database/db.js` ke paket `pg` dengan menjaga metode `run/get/all/transaction`.
5. **Mengganti Sprite Pixel Art Kustom**: letakkan file PNG/audio Anda di `public/assets/{sprites,tiles,monsters,towers,buildings,audio,ui}` dan daftarkan di `public/assets/manifest.json`.
