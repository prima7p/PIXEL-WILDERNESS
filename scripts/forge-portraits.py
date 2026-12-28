#!/usr/bin/env python3
"""PIXEL WILDERNESS — Agent Sprite Forge Portrait & FX Pipeline Bridge.

Usage:
  1) Pack codeart2d fx_build.py frames into 384x64 spritesheets in client/public/assets/sprites/:
     python scripts/forge-portraits.py --pack-fx <fx-build-output-dir>

  2) Process AI-generated Master Still portrait sheets (4x3 12 Heroes, 3x2 5 Bosses + Elder Guide)
     with Agent Sprite Forge chroma-key matte + palette quantization into 128x128 RGBA PNGs:
     python scripts/forge-portraits.py --heroes <heroes_4x3.png> --bosses <bosses_3x2.png>
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SPRITE_SKILLS = ROOT / ".agents" / "skills" / "generate2dsprite" / "scripts"
if SPRITE_SKILLS.is_dir():
    sys.path.insert(0, str(SPRITE_SKILLS))

HERO_ORDER = [
    "engineer", "necromancer", "dragoon", "valkyrie",
    "samurai", "paladin", "tamer", "alchemist",
    "ranger", "knight", "mage", "builder",
]

BOSS_ORDER = [
    "forest_guardian", "frost_king", "desert_colossus",
    "swamp_abomination", "ancient_dragon", "elder_guide",
]


def pack_fx_strips(fx_dir: Path, dest_dir: Path, target_frames: int = 6) -> list[dict]:
    report_path = fx_dir / "fx-report.json"
    if not report_path.is_file():
        raise SystemExit(f"Missing fx-report.json in {fx_dir}")
    report_doc = json.loads(report_path.read_text(encoding="utf-8"))
    dest_dir.mkdir(parents=True, exist_ok=True)
    packed = []

    for effect_id, info in (report_doc.get("effects") or {}).items():
        frame_entries = info.get("frames") or []
        imgs: list[Image.Image] = []
        for entry in frame_entries:
            rel = entry["file"] if isinstance(entry, dict) else str(entry)
            fp = fx_dir / rel
            if fp.is_file():
                imgs.append(Image.open(fp).convert("RGBA"))
        if not imgs:
            continue
        w, h = imgs[0].size
        if len(imgs) > target_frames:
            idxs = [round(i * (len(imgs) - 1) / (target_frames - 1)) for i in range(target_frames)]
            chosen = [imgs[i] for i in idxs]
        else:
            chosen = list(imgs)
            while len(chosen) < target_frames:
                chosen.append(Image.new("RGBA", (w, h), (0, 0, 0, 0)))

        strip = Image.new("RGBA", (w * target_frames, h), (0, 0, 0, 0))
        for i, fr in enumerate(chosen):
            strip.paste(fr, (i * w, 0))

        out_name = f"{effect_id}_{w * target_frames}x{h}.png"
        out_path = dest_dir / out_name
        strip.save(out_path, optimize=True)
        packed.append({
            "effect": effect_id,
            "file": out_name,
            "size": f"{w * target_frames}x{h}",
            "source_frames": len(imgs),
            "bytes": out_path.stat().st_size,
        })
    return packed


def _chroma_key_cell(img: Image.Image) -> Image.Image:
    """Flood-fill magenta chroma-key from cell borders so interior purple/violet clothing is 100% safe!"""
    from collections import deque

    arr = np.array(img.convert("RGBA"), dtype=np.int16)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Candidate background pixels: strong magenta hue (high R, high B, low G)
    is_mag = (r >= 150) & (b >= 150) & (g <= 125) & ((r - g) >= 60) & ((b - g) >= 60)
    bg = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        if is_mag[0, x] and not bg[0, x]:
            bg[0, x] = True; q.append((0, x))
        if is_mag[h - 1, x] and not bg[h - 1, x]:
            bg[h - 1, x] = True; q.append((h - 1, x))
    for y in range(h):
        if is_mag[y, 0] and not bg[y, 0]:
            bg[y, 0] = True; q.append((y, 0))
        if is_mag[y, w - 1] and not bg[y, w - 1]:
            bg[y, w - 1] = True; q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and is_mag[ny, nx]:
                bg[ny, nx] = True
                q.append((ny, nx))

    # Also remove enclosed interior magenta pockets (e.g. between antlers/wings) that are near-pure #FF00FF
    pure_mag = (r >= 205) & (b >= 205) & (g <= 70)
    bg |= pure_mag

    # Dilate 1px ring around bg to clean JPEG magenta fringe
    arr[bg, 3] = 0
    padded = np.pad(bg, 1, mode="constant", constant_values=True)
    near_bg = (~bg) & (padded[:-2, 1:-1] | padded[2:, 1:-1] | padded[1:-1, :-2] | padded[1:-1, 2:])
    fringe = near_bg & (r > g + 25) & (b > g + 25)
    # Remove very-magenta halo pixels, despill subtle border tint
    hard_halo = fringe & ((r - g) > 95) & ((b - g) > 95)
    arr[hard_halo, 3] = 0
    soft_halo = fringe & (~hard_halo)
    arr[soft_halo, 0] = np.minimum(arr[soft_halo, 0], g[soft_halo] + 18)
    arr[soft_halo, 2] = np.minimum(arr[soft_halo, 2], g[soft_halo] + 18)

    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")


def slice_portrait_sheet(
    sheet_path: Path,
    cols: int,
    rows: int,
    names: list[str],
    out_dir: Path,
    out_px: int = 128,
    max_colors: int = 64,
) -> list[dict]:
    sheet = Image.open(sheet_path).convert("RGBA")
    cw = sheet.width / cols
    ch = sheet.height / rows
    out_dir.mkdir(parents=True, exist_ok=True)
    results = []

    for idx, name in enumerate(names):
        if idx >= cols * rows:
            break
        r_idx, c_idx = divmod(idx, cols)
        cell = sheet.crop((
            int(round(c_idx * cw)),
            int(round(r_idx * ch)),
            int(round((c_idx + 1) * cw)),
            int(round((r_idx + 1) * ch)),
        ))
        keyed = _chroma_key_cell(cell)
        bbox = keyed.getbbox()
        if bbox:
            cropped = keyed.crop(bbox)
            inner = out_px - 8
            scale = min(inner / max(1, cropped.width), inner / max(1, cropped.height))
            nw = max(1, int(round(cropped.width * scale)))
            nh = max(1, int(round(cropped.height * scale)))
            resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
            alpha = resized.getchannel("A").point(lambda v: 255 if v >= 128 else 0)
            quant = resized.convert("RGB").quantize(
                colors=max_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE
            ).convert("RGBA")
            quant.putalpha(alpha)

            final_img = Image.new("RGBA", (out_px, out_px), (0, 0, 0, 0))
            ox = (out_px - nw) // 2
            oy = out_px - 2 - nh  # bottom-anchored bust framing
            final_img.paste(quant, (ox, max(2, oy)), quant)
        else:
            final_img = Image.new("RGBA", (out_px, out_px), (0, 0, 0, 0))

        out_path = out_dir / f"{name}.png"
        final_img.save(out_path, optimize=True)
        results.append({"id": name, "file": out_path.name, "size": f"{out_px}x{out_px}", "bytes": out_path.stat().st_size})
    return results


def main() -> None:
    ap = argparse.ArgumentParser(description="PIXEL WILDERNESS Agent Sprite Forge Asset Bridge")
    ap.add_argument("--pack-fx", type=Path, help="Pack codeart2d fx_build.py output dir into 384x64 spritesheets")
    ap.add_argument("--heroes", type=Path, help="4x3 Master Still PNG for 12 Hero Classes")
    ap.add_argument("--bosses", type=Path, help="3x2 Master Still PNG for 5 Bosses + Elder Guide")
    args = ap.parse_args()

    out: dict = {"ok": True}
    if args.pack_fx:
        out["packed_fx"] = pack_fx_strips(args.pack_fx, ROOT / "client" / "public" / "assets" / "sprites")
    if args.heroes:
        out["heroes"] = slice_portrait_sheet(args.heroes, 4, 3, HERO_ORDER, ROOT / "client" / "public" / "assets" / "portraits")
    if args.bosses:
        out["bosses"] = slice_portrait_sheet(args.bosses, 3, 2, BOSS_ORDER, ROOT / "client" / "public" / "assets" / "portraits")

    if args.heroes or args.bosses:
        manifest_path = ROOT / "client" / "public" / "assets" / "manifest.json"
        if manifest_path.is_file():
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            portraits = manifest.setdefault("portraits", {})
            for item in (out.get("heroes") or []) + (out.get("bosses") or []):
                portraits[item["id"]] = item["file"]
            manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
