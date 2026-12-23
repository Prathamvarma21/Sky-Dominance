#!/usr/bin/env python3
"""
SKY DOMINANCE - Real-World DEM Elevation & Satellite Aerial Ortho Baker
Builds offline-bundled, zero-auth open-data 3D terrain packs in public/assets/terrain/:
  - Elevation DEM: AWS Mapzen Terrarium Open Data (Public Domain / CC0) -> 16-bit RG-packed 1024x1024 PNG
  - Satellite Ortho: EOX Sentinel-2 Cloudless (CC BY 4.0) & USGS National Map Imagery (Public Domain) -> 2048x2048 JPG
  - Game-ready Boulder LOD GLB: Displaced icosphere (~960 tris) using Poly Haven CC0 boulder_01 1K PBR textures
"""

from concurrent.futures import ThreadPoolExecutor
import io
import json
import math
import os
import struct
import time
import urllib.request
from PIL import Image

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TERRAIN_DIR = os.path.join(ROOT_DIR, "public", "assets", "terrain")
PROPS_DIR = os.path.join(ROOT_DIR, "public", "assets", "models", "props")
UA = {"User-Agent": "SKY-DOMINANCE-TerrainPipeline/1.0"}

# Curated real-world locations covering a 15,400m x 15,400m terrain block
# centered around iconic valleys / canyons / coastlines / fjords / cities.
ENVIRONMENTS = {
    "himalayan_skies": {
        "lat": 35.335,
        "lon": 75.565,  # Skardu / Indus-Karakoram glacial valley flanked by 5000m+ jagged massifs
        "spanM": 15400.0,
        "targetReliefM": 1480.0,
        "airfieldBaseM": 48.0,
        "seaLevelOffset": 0.0,
        "orthoSource": "eox",
        "attribution": "AWS Mapzen Terrarium DEM + Sentinel-2 Cloudless (CC BY 4.0 by EOX IT Services GmbH)",
    },
    "desert_storm": {
        "lat": 36.125,
        "lon": -112.020,  # Grand Canyon / Marble Canyon sandstone mesas & river gorge
        "spanM": 15400.0,
        "targetReliefM": 880.0,
        "airfieldBaseM": 32.0,
        "seaLevelOffset": 0.0,
        "orthoSource": "usgs",
        "attribution": "AWS Mapzen Terrarium DEM + USGS National Map Imagery (Public Domain)",
    },
    "pacific_horizon": {
        "lat": -16.500,
        "lon": -151.741,  # Bora Bora volcanic spires, coral lagoon & open Pacific waters
        "spanM": 15400.0,
        "targetReliefM": 640.0,
        "airfieldBaseM": 14.0,
        "seaLevelOffset": 0.0,
        "orthoSource": "eox",
        "attribution": "AWS Mapzen Terrarium DEM + Sentinel-2 Cloudless (CC BY 4.0 by EOX IT Services GmbH)",
    },
    "emerald_valley": {
        "lat": 46.548,
        "lon": 11.785,  # Passo Sella / Italian Dolomites (Strada alpine benchmark)
        "spanM": 15400.0,
        "targetReliefM": 1120.0,
        "airfieldBaseM": 34.0,
        "seaLevelOffset": 0.0,
        "orthoSource": "eox",
        "attribution": "AWS Mapzen Terrarium DEM + Sentinel-2 Cloudless (CC BY 4.0 by EOX IT Services GmbH)",
    },
    "thunder_skies": {
        "lat": 60.905,
        "lon": 7.185,  # Aurlandsfjord, Norway dark fjord cliffs & storm valleys
        "spanM": 15400.0,
        "targetReliefM": 1080.0,
        "airfieldBaseM": 44.0,
        "seaLevelOffset": -2.0,
        "orthoSource": "eox",
        "attribution": "AWS Mapzen Terrarium DEM + Sentinel-2 Cloudless (CC BY 4.0 by EOX IT Services GmbH)",
    },
    "midnight_city": {
        "lat": 37.795,
        "lon": -122.405,  # San Francisco Bay peninsula & coastal hills
        "spanM": 15400.0,
        "targetReliefM": 260.0,
        "airfieldBaseM": 12.0,
        "seaLevelOffset": -2.0,
        "orthoSource": "eox",
        "attribution": "AWS Mapzen Terrarium DEM + Sentinel-2 Cloudless (CC BY 4.0 by EOX IT Services GmbH)",
    },
}

EARTH_CIRC = 40075016.68557849


def latlon_to_mercator(lat: float, lon: float) -> tuple[float, float]:
    mx = lon * EARTH_CIRC / 360.0
    my = math.log(math.tan((90.0 + lat) * math.pi / 360.0)) / (math.pi / 180.0)
    my = my * EARTH_CIRC / 360.0
    return mx, my


def fetch_bytes(url: str) -> bytes:
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.read()
        except Exception:
            if attempt == 3:
                raise
            time.sleep(1.2)
    return b""


def fetch_tile_mosaic(
    lat: float,
    lon: float,
    span_m: float,
    zoom: int,
    url_fn,
    out_px: int,
    resample=Image.Resampling.BILINEAR,
) -> Image.Image:
    mx, my = latlon_to_mercator(lat, lon)
    half_ground = span_m * 0.5
    # Web Mercator scale correction 1/cos(lat)
    merc_half = half_ground / math.cos(math.radians(lat))

    min_mx, max_mx = mx - merc_half, mx + merc_half
    min_my, max_my = my - merc_half, my + merc_half

    n_tiles = 1 << zoom
    world_half = EARTH_CIRC * 0.5
    tile_merc = EARTH_CIRC / n_tiles

    tx0 = max(0, int(math.floor((min_mx + world_half) / tile_merc)))
    tx1 = min(n_tiles - 1, int(math.floor((max_mx + world_half) / tile_merc)))
    ty0 = max(0, int(math.floor((world_half - max_my) / tile_merc)))
    ty1 = min(n_tiles - 1, int(math.floor((world_half - min_my) / tile_merc)))

    cols = tx1 - tx0 + 1
    rows = ty1 - ty0 + 1
    mosaic = Image.new("RGB", (cols * 256, rows * 256))

    tasks = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        for ty in range(ty0, ty1 + 1):
            for tx in range(tx0, tx1 + 1):
                u = url_fn(zoom, tx, ty)
                tasks.append((tx - tx0, ty - ty0, pool.submit(fetch_bytes, u)))
        for gx, gy, fut in tasks:
            raw = fut.result()
            with Image.open(io.BytesIO(raw)) as tile_im:
                mosaic.paste(tile_im.convert("RGB"), (gx * 256, gy * 256))

    mosaic_left_mx = -world_half + tx0 * tile_merc
    mosaic_top_my = world_half - ty0 * tile_merc
    mosaic_span_mx = cols * tile_merc
    mosaic_span_my = rows * tile_merc

    left_px = ((min_mx - mosaic_left_mx) / mosaic_span_mx) * (cols * 256)
    right_px = ((max_mx - mosaic_left_mx) / mosaic_span_mx) * (cols * 256)
    top_px = ((mosaic_top_my - max_my) / mosaic_span_my) * (rows * 256)
    bot_px = ((mosaic_top_my - min_my) / mosaic_span_my) * (rows * 256)

    cropped = mosaic.crop((left_px, top_px, right_px, bot_px))
    return cropped.resize((out_px, out_px), resample)


def decode_terrarium_to_rg16(dem_rgb: Image.Image) -> tuple[Image.Image, float, float]:
    w, h = dem_rgb.size
    raw = dem_rgb.tobytes()
    elevs = [0.0] * (w * h)
    min_e = 1e9
    max_e = -1e9
    for i in range(w * h):
        r = raw[i * 3]
        g = raw[i * 3 + 1]
        b = raw[i * 3 + 2]
        e = (r * 256.0 + g + b / 256.0) - 32768.0
        elevs[i] = e
        if e < min_e:
            min_e = e
        if e > max_e:
            max_e = e

    span = max(max_e - min_e, 1.0)
    out = bytearray(w * h * 3)
    for i, e in enumerate(elevs):
        q = int(round(((e - min_e) / span) * 65535.0))
        q = max(0, min(65535, q))
        out[i * 3] = (q >> 8) & 0xFF
        out[i * 3 + 1] = q & 0xFF
        out[i * 3 + 2] = 0
    return Image.frombytes("RGB", (w, h), bytes(out)), min_e, max_e


def build_boulder_lod_glb() -> None:
    tex_dir = os.path.join(PROPS_DIR, "boulder_01", "textures")
    diff_path = os.path.join(tex_dir, "boulder_01_diff_1k.jpg")
    norm_path = os.path.join(tex_dir, "boulder_01_nor_gl_1k.jpg")
    arm_path = os.path.join(tex_dir, "boulder_01_arm_1k.jpg")
    if not os.path.exists(diff_path):
        print("[BOULDER LOD] boulder_01 textures missing, skipping.")
        return

    out_glb = os.path.join(PROPS_DIR, "boulder_01", "boulder_lod.glb")
    # Build subdivided icosphere (~1280 tris -> clean sculpted granite boulder)
    phi = (1.0 + math.sqrt(5.0)) / 2.0
    verts = [
        (-1, phi, 0), (1, phi, 0), (-1, -phi, 0), (1, -phi, 0),
        (0, -1, phi), (0, 1, phi), (0, -1, -phi), (0, 1, -phi),
        (phi, 0, -1), (phi, 0, 1), (-phi, 0, -1), (-phi, 0, 1),
    ]
    def norm3(v):
        l = math.sqrt(v[0]*v[0] + v[1]*v[1] + v[2]*v[2]) or 1.0
        return (v[0]/l, v[1]/l, v[2]/l)
    verts = [norm3(v) for v in verts]
    faces = [
        (0,11,5),(0,5,1),(0,1,7),(0,7,10),(0,10,11),
        (1,5,9),(5,11,4),(11,10,2),(10,7,6),(7,1,8),
        (3,9,4),(3,4,2),(3,2,6),(3,6,8),(3,8,9),
        (4,9,5),(2,4,11),(6,2,10),(8,6,7),(9,8,1),
    ]
    for _ in range(3):  # 20 * 64 = 1,280 tris
        mid_cache = {}
        def get_mid(a, b):
            key = (a, b) if a < b else (b, a)
            if key in mid_cache:
                return mid_cache[key]
            va, vb = verts[a], verts[b]
            m = norm3(((va[0]+vb[0])*0.5, (va[1]+vb[1])*0.5, (va[2]+vb[2])*0.5))
            idx = len(verts)
            verts.append(m)
            mid_cache[key] = idx
            return idx
        new_faces = []
        for a, b, c in faces:
            ab = get_mid(a, b)
            bc = get_mid(b, c)
            ca = get_mid(c, a)
            new_faces.extend([(a,ab,ca),(b,bc,ab),(c,ca,bc),(ab,bc,ca)])
        faces = new_faces

    # Sculpt rocky facets organically
    displaced = []
    uvs = []
    for x, y, z in verts:
        n = (
            math.sin(x * 3.1 + y * 2.3) * 0.14
            + math.cos(y * 4.7 - z * 3.9) * 0.09
            + math.sin(z * 7.1 + x * 5.2) * 0.05
        )
        r = 1.0 + n
        px = x * r * 1.18
        py = max(-0.72, y * r * 0.85)
        pz = z * r * 1.04
        displaced.append((px, py, pz))
        u = 0.5 + math.atan2(z, x) / (2.0 * math.pi)
        v = 0.5 - math.asin(max(-1.0, min(1.0, y))) / math.pi
        uvs.append((u, v))

    # Compute smooth normals
    norms = [[0.0, 0.0, 0.0] for _ in displaced]
    for a, b, c in faces:
        pa, pb, pc = displaced[a], displaced[b], displaced[c]
        ux, uy, uz = pb[0]-pa[0], pb[1]-pa[1], pb[2]-pa[2]
        vx, vy, vz = pc[0]-pa[0], pc[1]-pa[1], pc[2]-pa[2]
        nx, ny, nz = uy*vz - uz*vy, uz*vx - ux*vz, ux*vy - uy*vx
        for idx in (a, b, c):
            norms[idx][0] += nx; norms[idx][1] += ny; norms[idx][2] += nz
    norms = [norm3(tuple(n)) for n in norms]

    pos_b = b"".join(struct.pack("<fff", *p) for p in displaced)
    nrm_b = b"".join(struct.pack("<fff", *n) for n in norms)
    uv_b = b"".join(struct.pack("<ff", *uv) for uv in uvs)
    idx_b = b"".join(struct.pack("<HHH", a, b, c) for a, b, c in faces)

    with open(diff_path, "rb") as f: diff_raw = f.read()
    with open(norm_path, "rb") as f: norm_raw = f.read()
    with open(arm_path, "rb") as f: arm_raw = f.read()

    def pad4(b: bytes) -> bytes:
        rem = len(b) % 4
        return b + (b"\x00" * (4 - rem) if rem else b"")

    bin_parts = []
    views = []
    cur = 0
    for chunk in [pos_b, nrm_b, uv_b, idx_b, diff_raw, norm_raw, arm_raw]:
        views.append({"buffer": 0, "byteOffset": cur, "byteLength": len(chunk)})
        p = pad4(chunk)
        bin_parts.append(p)
        cur += len(p)
    views[0]["target"] = 34962
    views[1]["target"] = 34962
    views[2]["target"] = 34962
    views[3]["target"] = 34963
    bin_blob = b"".join(bin_parts)

    pmin = [min(p[k] for p in displaced) for k in range(3)]
    pmax = [max(p[k] for p in displaced) for k in range(3)]

    gltf = {
        "asset": {"version": "2.0", "generator": "SKY DOMINANCE Boulder LOD Builder"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "boulder_lod", "mesh": 0}],
        "meshes": [{
            "name": "boulder_lod",
            "primitives": [{
                "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                "indices": 3,
                "material": 0,
            }],
        }],
        "materials": [{
            "name": "boulder_01",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 0},
                "metallicRoughnessTexture": {"index": 2},
                "metallicFactor": 0.0,
                "roughnessFactor": 1.0,
            },
            "normalTexture": {"index": 1},
            "occlusionTexture": {"index": 2},
        }],
        "textures": [{"source": 0}, {"source": 1}, {"source": 2}],
        "images": [
            {"mimeType": "image/jpeg", "bufferView": 4},
            {"mimeType": "image/jpeg", "bufferView": 5},
            {"mimeType": "image/jpeg", "bufferView": 6},
        ],
        "buffers": [{"byteLength": len(bin_blob)}],
        "bufferViews": views,
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(displaced), "type": "VEC3", "min": pmin, "max": pmax},
            {"bufferView": 1, "componentType": 5126, "count": len(norms), "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": len(uvs), "type": "VEC2"},
            {"bufferView": 3, "componentType": 5123, "count": len(faces) * 3, "type": "SCALAR"},
        ],
    }
    json_b = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_b) % 4 != 0:
        json_b += b" "
    total_len = 12 + 8 + len(json_b) + 8 + len(bin_blob)
    with open(out_glb, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_b), 0x4E4F534A))
        f.write(json_b)
        f.write(struct.pack("<II", len(bin_blob), 0x004E4942))
        f.write(bin_blob)
    print(f"[BOULDER LOD] Built {out_glb} ({os.path.getsize(out_glb)//1024} KB, {len(faces)} tris)")


def main() -> None:
    os.makedirs(TERRAIN_DIR, exist_ok=True)
    manifest = {}

    for env_id, cfg in ENVIRONMENTS.items():
        dem_path = os.path.join(TERRAIN_DIR, f"{env_id}_dem.png")
        ortho_path = os.path.join(TERRAIN_DIR, f"{env_id}_ortho.jpg")
        meta_path = os.path.join(TERRAIN_DIR, f"{env_id}_meta.json")

        if os.path.exists(dem_path) and os.path.exists(ortho_path) and os.path.exists(meta_path):
            with open(meta_path, "r") as mf:
                manifest[env_id] = json.load(mf)
            print(f"[TERRAIN] {env_id} already baked.")
            continue

        print(f"[TERRAIN] Fetching real DEM + {cfg['orthoSource'].upper()} ortho for {env_id}...", flush=True)
        # Zoom 12 gives ~4-8m/tile resolution cleanly without excessive tile count (~16-25 tiles per map)
        dem_zoom = 12
        ortho_zoom = 13 if cfg["orthoSource"] == "usgs" else 13

        dem_rgb = fetch_tile_mosaic(
            cfg["lat"],
            cfg["lon"],
            cfg["spanM"],
            dem_zoom,
            lambda z, tx, ty: f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx}/{ty}.png",
            out_px=1024,
            resample=Image.Resampling.BILINEAR,
        )
        rg16_img, min_e, max_e = decode_terrarium_to_rg16(dem_rgb)
        rg16_img.save(dem_path, format="PNG", optimize=True)

        if cfg["orthoSource"] == "usgs":
            ortho_url_fn = lambda z, tx, ty: f"https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{ty}/{tx}"
        else:
            ortho_url_fn = lambda z, tx, ty: f"https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/{z}/{ty}/{tx}.jpg"

        ortho_img = fetch_tile_mosaic(
            cfg["lat"],
            cfg["lon"],
            cfg["spanM"],
            ortho_zoom,
            ortho_url_fn,
            out_px=2048,
            resample=Image.Resampling.BICUBIC,
        )
        ortho_img.save(ortho_path, format="JPEG", quality=88, optimize=True)

        entry = {
            "width": 1024,
            "height": 1024,
            "worldSpanM": cfg["spanM"],
            "rawMinM": round(min_e, 2),
            "rawMaxM": round(max_e, 2),
            "targetReliefM": cfg["targetReliefM"],
            "airfieldBaseM": cfg["airfieldBaseM"],
            "seaLevelOffset": cfg["seaLevelOffset"],
            "attribution": cfg["attribution"],
        }
        with open(meta_path, "w") as mf:
            json.dump(entry, mf, indent=2)
        manifest[env_id] = entry
        print(
            f"  -> {env_id}: raw=[{min_e:.0f}m..{max_e:.0f}m], dem={os.path.getsize(dem_path)//1024}KB, ortho={os.path.getsize(ortho_path)//1024}KB",
            flush=True,
        )

    with open(os.path.join(TERRAIN_DIR, "dem_manifest.json"), "w") as f:
        json.dump(manifest, f, indent=2)

    build_boulder_lod_glb()
    print("REAL-WORLD TERRAIN PACKS COMPLETED!")


if __name__ == "__main__":
    main()
