# PIXEL WILDERNESS 3D — Survival Protocol UI & System Flowchart

Dokumen arsitektur navigasi & alur sistem lengkap hasil integrasi **Survival Protocol UI** ke dalam **PIXEL WILDERNESS 3D** (Three.js 3D + Phaser 3 `/2d` + Node.js/Socket.IO + SQLite).

## 1. Alur Navigasi Global (Main Menu → Gameplay → Ending)

```mermaid
flowchart TD
    Boot["Splash & Asset Loader (62 GLB + 138 128-Bit Assets)"] --> MainMenu["Main Menu + Live 3D Hero Island"]
    MainMenu -->|Quick Start| Play["3D Open-World Gameplay"]
    MainMenu -->|Continue| Play
    MainMenu -->|New World & Setup| Setup["Character & World Setup (12 Classes, Randomize, Difficulty, Start Location)"]
    MainMenu -->|Save Slots| Saves["Save Slots Manager (3 Quick Slots + SQLite Worlds)"]
    MainMenu -->|Multiplayer / Join| Lobby["Multiplayer Room Lobby (2-10 Players)"]
    MainMenu -->|How to Play| HowTo["Interactive Tutorial Modal"]
    MainMenu -->|Settings| Settings["Settings (Audio, Theme x4, ID/EN, Fullscreen, Touch, Perf)"]
    MainMenu -->|Credits| Credits["Credits Modal"]

    Setup -->|Launch Instant| Play
    Setup -->|Open Lobby| Lobby
    Lobby -->|Host Start| Play
    Saves -->|Load World| Play

    Play -->|"I"| Inv["Inventory & Gear Studio (24 Slots, Equip, Split, Drop, Sort, Lock)"]
    Play -->|"C"| Craft["Crafting Menu (6+ Categories + Stepper)"]
    Play -->|"B"| Build["Building & 6 Towers (Lv.1-10 Evolution + Range Ring)"]
    Play -->|"M"| Map["World Atlas 1 km² (9 Regions, Waystones, Custom Pin)"]
    Play -->|"J"| Journal["Survival Journal (Daily Log, Areas, 31 Bestiary, Recipes)"]
    Play -->|"K"| Codex["60-Item Compendium / Codex"]
    Play -->|"Q"| Quest["Quests & Achievements"]
    Play -->|"P"| Char["Character Stats, Skill Tree & Hero Lv.5/10 Evolution"]
    Play -->|"T"| Shop["Merchant Shop (Buy/Sell + Rolling Gold FX)"]
    Play -->|"L"| Rank["Live Survival Leaderboard"]
    Play -->|"Esc"| Pause["Pause Menu (Resume, Save, Load Slots, Respawn, Settings, Main Menu)"]

    Pause --> Settings
    Pause --> Saves
    Pause --> MainMenu

    Play -->|HP = 0| GameOver["Game Over & Respawn Summary (Duration, Days, Cause, Score)"]
    GameOver -->|Respawn Now| Play
    GameOver -->|Save Slots| Saves
    GameOver -->|Main Menu| MainMenu

    Play -->|Colossal Boss Slain| Victory["Victory Celebration (Stars, Score, Stats)"]
    Victory -->|Continue Exploring| Play
    Victory -->|Main Menu| MainMenu
```

## 2. Daftar Kontrol Keyboard & Mobile Touch

| Aksi | Keyboard | Mobile / Tablet Touch |
| :--- | :--- | :--- |
| Gerak | `W`, `A`, `S`, `D` / Arrow | Virtual D-Pad (Kiri Bawah) |
| Lari Cepat | `Shift` | Tombol `💨 RUN` |
| Serang / Kumpul | Klik Kiri (`LMB`) | Tombol `⚔ ATK` |
| Interaksi / Panen / Jinakkan | `E` | Tombol `✋ USE` |
| Signature Class Skill (12 Hero) | `Space` | Tombol `⚡ SKILL` |
| Mount / Turun | `H` | Tombol Dock `Mount` |
| Ganti Tema (`Classic / Neon / Obsidian / Protocol`) | `N` | Tombol Dock `Theme` / Settings |
| Inventory / Crafting / Building / Map | `I` / `C` / `B` / `M` | Dock Bawah |
| Journal / Codex / Quest / Character / Rank / Shop | `J` / `K` / `Q` / `P` / `L` / `T` | Dock Bawah |
| Pause / Cancel | `Esc` | Tombol Dock `Pause` |
