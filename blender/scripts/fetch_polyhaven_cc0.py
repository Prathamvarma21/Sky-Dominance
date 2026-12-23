#!/usr/bin/env python3
"""
SKY DOMINANCE - CC0 Real PBR Texture, HDRI & 3D Vegetation/Rock Asset Downloader
Fetches genuine CC0 (Public Domain) assets from Poly Haven (https://polyhaven.com):
  - PBR Textures (Diffuse/Albedo, Normal GL, Roughness, AO) at 2K + 1K mobile variants
  - 2K .hdr Sky & Hangar Environment Maps for genuine Three.js RGBELoader HDR IBL
  - Real 3D Pine Tree, Fir Tree, and Boulder glTF assets + their textures
"""

from concurrent.futures import ThreadPoolExecutor
import json
import os
import time
import urllib.request
from PIL import Image

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PBR_DIR = os.path.join(ROOT_DIR, "public", "assets", "textures", "pbr")
HDRI_DIR = os.path.join(ROOT_DIR, "public", "assets", "hdri")
PROPS_DIR = os.path.join(ROOT_DIR, "public", "assets", "models", "props")
MARKER_DIR = os.path.join(ROOT_DIR, "public", "assets", ".ph_done")

UA = {"User-Agent": "SKY-DOMINANCE-AssetPipeline/1.0"}


def fetch_json(url: str) -> dict:
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception:
            if attempt == 2:
                raise
            time.sleep(1.5)
    return {}


def download_file(url: str, dst: str, min_bytes: int = 256) -> None:
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if os.path.exists(dst) and os.path.getsize(dst) > min_bytes:
        return
    for attempt in range(3):
        tmp = dst + ".part"
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=25) as r, open(tmp, "wb") as f:
                while True:
                    chunk = r.read(65536)
                    if not chunk:
                        break
                    f.write(chunk)
            os.replace(tmp, dst)
            return
        except Exception:
            if os.path.exists(tmp):
                os.remove(tmp)
            if attempt == 2:
                raise
            time.sleep(1.5)


def sync_pbr_texture(ph_id: str, local_name: str, res_master: str = "2k") -> None:
    os.makedirs(MARKER_DIR, exist_ok=True)
    marker = os.path.join(MARKER_DIR, f"tex_{local_name}.ok")
    if os.path.exists(marker):
        print(f"[PH TEX] {local_name} already synced.")
        return

    print(f"[PH TEX] Downloading {ph_id} -> {local_name} ({res_master})...", flush=True)
    files = fetch_json(f"https://api.polyhaven.com/files/{ph_id}")
    dir_2k = os.path.join(PBR_DIR, local_name, "2k")
    dir_1k = os.path.join(PBR_DIR, local_name, "1k")
    os.makedirs(dir_2k, exist_ok=True)
    os.makedirs(dir_1k, exist_ok=True)

    # Clean leftover temp files if interrupted earlier
    for f in os.listdir(dir_2k):
        if f.startswith("tmp_") or f.endswith(".part"):
            os.remove(os.path.join(dir_2k, f))

    map_specs = [
        ("Diffuse", "albedo.jpg"),
        ("nor_gl", "normal.png"),
        ("Rough", "roughness.png"),
        ("AO", "ao.png"),
    ]

    for ph_key, out_name in map_specs:
        entry = files.get(ph_key, {}).get(res_master, {})
        # Prefer lightweight fast JPG download, then convert to clean format locally
        fmt_info = entry.get("jpg") or entry.get("png")
        if not fmt_info:
            continue
        url = fmt_info["url"]
        ext = os.path.splitext(url)[1].lower()
        tmp_path = os.path.join(dir_2k, f"tmp_{out_name}{ext}")
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        download_file(url, tmp_path)

        out_2k = os.path.join(dir_2k, out_name)
        out_1k = os.path.join(dir_1k, out_name)
        with Image.open(tmp_path) as im:
            mode = "RGB" if out_name in ("albedo.jpg", "normal.png") else "L"
            conv = im.convert(mode)
            im_2k = conv if conv.size == (2048, 2048) else conv.resize((2048, 2048), Image.Resampling.LANCZOS)
            if out_name.endswith(".jpg"):
                im_2k.save(out_2k, format="JPEG", quality=92, optimize=True)
                im_2k.resize((1024, 1024), Image.Resampling.LANCZOS).save(out_1k, format="JPEG", quality=88, optimize=True)
            else:
                im_2k.save(out_2k, format="PNG", optimize=True)
                im_2k.resize((1024, 1024), Image.Resampling.LANCZOS).save(out_1k, format="PNG", optimize=True)
        os.remove(tmp_path)

    metal_val = 210 if local_name == "industrial_steel" else 0
    Image.new("L", (512, 512), metal_val).save(os.path.join(dir_2k, "metallic.png"))
    Image.new("L", (256, 256), metal_val).save(os.path.join(dir_1k, "metallic.png"))
    with open(marker, "w") as mf:
        mf.write(ph_id)
    print(f"  -> {local_name} OK", flush=True)


def sync_hdri(ph_id: str, local_name: str, res: str = "2k") -> None:
    dst = os.path.join(HDRI_DIR, f"{local_name}.hdr")
    if os.path.exists(dst) and os.path.getsize(dst) > 500_000:
        print(f"[PH HDRI] {local_name}.hdr already synced.")
        return
    print(f"[PH HDRI] Downloading {ph_id} -> {local_name}.hdr ({res})...", flush=True)
    files = fetch_json(f"https://api.polyhaven.com/files/{ph_id}")
    info = files.get("hdri", {}).get(res, {}).get("hdr")
    if not info:
        raise RuntimeError(f"No {res} .hdr found for {ph_id}")
    download_file(info["url"], dst, min_bytes=500_000)
    print(f"  -> {local_name}.hdr OK", flush=True)


def sync_gltf_model(ph_id: str, local_folder: str, res: str = "1k") -> None:
    os.makedirs(MARKER_DIR, exist_ok=True)
    marker = os.path.join(MARKER_DIR, f"mod_{local_folder}.ok")
    if os.path.exists(marker):
        print(f"[PH MODEL] {local_folder} already synced.")
        return
    print(f"[PH MODEL] Downloading {ph_id} -> props/{local_folder}/ ({res})...", flush=True)
    files = fetch_json(f"https://api.polyhaven.com/files/{ph_id}")
    gltf_info = files.get("gltf", {}).get(res, {}).get("gltf")
    if not gltf_info:
        raise RuntimeError(f"No {res} glTF found for {ph_id}")
    base_dir = os.path.join(PROPS_DIR, local_folder)
    os.makedirs(base_dir, exist_ok=True)
    main_name = f"{local_folder}.gltf"
    download_file(gltf_info["url"], os.path.join(base_dir, main_name))
    inc_items = list(gltf_info.get("include", {}).items())
    with ThreadPoolExecutor(max_workers=4) as pool:
        for rel_path, inc_info in inc_items:
            pool.submit(download_file, inc_info["url"], os.path.join(base_dir, rel_path))
    with open(marker, "w") as mf:
        mf.write(ph_id)
    print(f"  -> {local_folder} OK", flush=True)


def main() -> None:
    texture_map = [
        ("aerial_rocks_02", "rock", "2k"),
        ("snow_02", "snow", "2k"),
        ("aerial_grass_rock", "grass", "2k"),
        ("forrest_ground_01", "forest_floor", "2k"),
        ("asphalt_02", "runway_asphalt", "2k"),
        ("concrete_floor_02", "hangar_concrete", "2k"),
        ("pine_bark", "pine_bark", "2k"),
        ("metal_plate_02", "industrial_steel", "2k"),
        ("coast_sand_01", "desert_sand", "2k"),
    ]
    for ph_id, local_name, res in texture_map:
        sync_pbr_texture(ph_id, local_name, res)

    hdri_map = [
        ("kloofendal_48d_partly_cloudy_puresky", "clear_sky", "2k"),
        ("kloofendal_misty_morning_puresky", "sunrise_sky", "2k"),
        ("belfast_sunset_puresky", "sunset_sky", "2k"),
        ("kloofendal_overcast_puresky", "storm_sky", "2k"),
        ("kloppenheim_02_puresky", "night_sky", "2k"),
        ("hangar_interior", "hangar_interior", "2k"),
    ]
    for ph_id, local_name, res in hdri_map:
        sync_hdri(ph_id, local_name, res)

    # pine_tree_01 & fir_tree_01 use our game-ready GLBs (build_tree_glbs.py) with their 1K CC0 textures
    sync_gltf_model("boulder_01", "boulder_01", "1k")
    print("ALL POLYHAVEN CC0 ASSETS SYNCED SUCCESSFULLY!")


if __name__ == "__main__":
    main()