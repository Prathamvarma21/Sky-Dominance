#!/usr/bin/env python3
"""
SKY DOMINANCE - Game-Ready 3D Pine & Fir Tree GLB Builder
Uses genuine CC0 Poly Haven pine twig photography (pine_tree_01_twig_diff_1k.jpg)
and Poly Haven pine bark photography (pine_tree_01_bark_diff_1k.jpg) to assemble
lightweight (~400 KB), realistic, branching 3D alpine conifer GLB models ready
for GPU instancing across thousands of mountain slopes.
"""

import json
import math
import os
import random
import struct
from typing import List, Tuple
from PIL import Image, ImageEnhance, ImageFilter

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PROPS_DIR = os.path.join(ROOT_DIR, "public", "assets", "models", "props")
PINE_TEX_DIR = os.path.join(PROPS_DIR, "pine_tree_01", "textures")


def build_bough_rgba(tint_cool: bool = False) -> bytes:
    src_path = os.path.join(PINE_TEX_DIR, "pine_tree_01_twig_diff_1k.jpg")
    with Image.open(src_path).convert("RGB") as im:
        w, h = im.size
        # Extract the crisp isolated upright pine sprig on pure black background (top-left)
        sprig = im.crop((int(w * 0.03), int(h * 0.02), int(w * 0.28), int(h * 0.36)))
        if tint_cool:
            # Slightly deeper cool alpine spruce/fir hue
            r, g, b = sprig.split()
            r = r.point(lambda v: int(v * 0.84))
            g = g.point(lambda v: int(min(255, v * 0.96)))
            b = b.point(lambda v: int(min(255, v * 1.12)))
            sprig = Image.merge("RGB", (r, g, b))

    # Build clean RGBA cutout from pure black backdrop
    rgba = sprig.convert("RGBA")
    px = rgba.load()
    sw, sh = rgba.size
    for y in range(sh):
        for x in range(sw):
            r, g, b, _ = px[x, y]
            lum = max(r, g, b)
            alpha = 0 if lum < 20 else min(255, int((lum - 20) * 6.5))
            # Boost slightly against dark edge bleed
            if alpha > 0:
                px[x, y] = (min(255, int(r * 1.15)), min(255, int(g * 1.15)), min(255, int(b * 1.15)), alpha)

    # Compose a full multi-twig branching bough cluster (512x512 RGBA PNG)
    canvas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    placements = [
        (256, 300, 0, 0.92),
        (195, 290, 36, 0.78),
        (317, 290, -36, 0.78),
        (150, 235, 58, 0.68),
        (362, 235, -58, 0.68),
        (225, 190, 20, 0.72),
        (287, 190, -20, 0.72),
        (256, 130, 4, 0.64),
    ]
    for cx, cy, ang, sc in placements:
        nw = max(32, int(sw * sc * 0.95))
        nh = max(32, int(sh * sc * 0.95))
        rot = rgba.resize((nw, nh), Image.Resampling.LANCZOS).rotate(ang, expand=True, resample=Image.Resampling.BICUBIC)
        canvas.alpha_composite(rot, (cx - rot.width // 2, cy - rot.height // 2))

    # Central woody twig spine
    from io import BytesIO
    buf = BytesIO()
    canvas.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def build_bark_jpg() -> bytes:
    src_path = os.path.join(PINE_TEX_DIR, "pine_tree_01_bark_diff_1k.jpg")
    from io import BytesIO
    with Image.open(src_path).convert("RGB") as im:
        im_r = im.resize((512, 512), Image.Resampling.LANCZOS)
        buf = BytesIO()
        im_r.save(buf, format="JPEG", quality=86, optimize=True)
        return buf.getvalue()


def build_tree_glb(out_path: str, is_fir: bool = False) -> None:
    rng = random.Random(707 if is_fir else 303)
    bough_png = build_bough_rgba(tint_cool=is_fir)
    bark_jpg = build_bark_jpg()

    # 1. Tapered bark trunk (16 rings x 8 radial segments = ~256 tris)
    t_pos: List[Tuple[float, float, float]] = []
    t_norm: List[Tuple[float, float, float]] = []
    t_uv: List[Tuple[float, float]] = []
    t_idx: List[int] = []

    height = 16.0
    rings = 8
    segs = 7
    for r in range(rings):
        t = r / float(rings - 1)
        y = t * height * 0.94
        rad = (0.44 if r == 0 else 0.34) * (1.0 - t * 0.86)
        sway_x = math.sin(t * 2.2) * 0.14
        for s in range(segs):
            a = (s / float(segs)) * math.tau
            nx, nz = math.cos(a), math.sin(a)
            t_pos.append((sway_x + nx * rad, y, nz * rad))
            t_norm.append((nx, 0.15, nz))
            t_uv.append((s / float(segs), t * 4.0))

    for r in range(rings - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            a = r * segs + s
            b = r * segs + sn
            c = (r + 1) * segs + sn
            d = (r + 1) * segs + s
            t_idx.extend([a, c, b, a, d, c])

    # 2. Angled 3D radiating foliage bough cards arranged spirally up the tree
    f_pos: List[Tuple[float, float, float]] = []
    f_norm: List[Tuple[float, float, float]] = []
    f_uv: List[Tuple[float, float]] = []
    f_idx: List[int] = []

    # Lower skirt height depends on species (fir fuller down low, alpine pine higher canopy)
    start_frac = 0.18 if is_fir else 0.28
    tiers = 11
    for ti in range(tiers):
        frac = start_frac + (ti / float(tiers - 1)) * (0.94 - start_frac)
        cy = frac * height
        tier_radius = (1.0 - (frac - start_frac) / (1.05 - start_frac)) * (3.6 if is_fir else 3.2) + 0.65
        branches = 5 if ti < tiers - 2 else 3
        for bi in range(branches):
            azim = ti * 1.15 + (bi / float(branches)) * math.tau + rng.uniform(-0.25, 0.25)
            droop = -0.35 + frac * 0.48
            b_len = tier_radius * rng.uniform(0.88, 1.14)
            b_wid = b_len * 0.92
            ca, sa = math.cos(azim), math.sin(azim)
            # Two crossed angled quads per bough so branch has real 3D fullness from above & side!
            for roll in (-0.38, 0.42):
                base = len(f_pos)
                rx, rz = -sa, ca
                ux, uy, uz = rx * math.sin(roll), math.cos(roll), rz * math.sin(roll)
                dx, dy, dz = ca, droop, sa
                dl = math.sqrt(dx * dx + dy * dy + dz * dz)
                dx, dy, dz = dx / dl, dy / dl, dz / dl

                hw = b_wid * 0.5
                p0 = (-rx * hw * 0.35, cy, -rz * hw * 0.35)
                p1 = (rx * hw * 0.35, cy, rz * hw * 0.35)
                tip_c = (dx * b_len, cy + dy * b_len, dz * b_len)
                p2 = (tip_c[0] + rx * hw, tip_c[1] + uy * 0.25, tip_c[2] + rz * hw)
                p3 = (tip_c[0] - rx * hw, tip_c[1] - uy * 0.25, tip_c[2] - rz * hw)

                f_pos.extend([p0, p1, p2, p3])
                # Upward-tilted normals for soft dappled forest shading
                nrm = (ux * 0.4, 0.92, uz * 0.4)
                f_norm.extend([nrm, nrm, nrm, nrm])
                f_uv.extend([(0.2, 1.0), (0.8, 1.0), (1.0, 0.0), (0.0, 0.0)])
                f_idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    # Pack into single binary GLB with embedded textures
    bin_bytes = bytearray()
    buffer_views = []
    accessors = []

    def add_bytes(raw: bytes, target: int | None = None) -> int:
        while len(bin_bytes) % 4 != 0:
            bin_bytes.append(0)
        off = len(bin_bytes)
        bin_bytes.extend(raw)
        bv = {"buffer": 0, "byteOffset": off, "byteLength": len(raw)}
        if target:
            bv["target"] = target
        buffer_views.append(bv)
        return len(buffer_views) - 1

    bv_bark_img = add_bytes(bark_jpg)
    bv_bough_img = add_bytes(bough_png)

    def pack_mesh_attrs(pos, norm, uv, idx):
        pb = b"".join(struct.pack("<fff", *p) for p in pos)
        nb = b"".join(struct.pack("<fff", *n) for n in norm)
        ub = b"".join(struct.pack("<ff", *u) for u in uv)
        ib = b"".join(struct.pack("<I", i) for i in idx)
        min_v = [min(p[k] for p in pos) for k in range(3)]
        max_v = [max(p[k] for p in pos) for k in range(3)]
        bv_p = add_bytes(pb, 34962)
        bv_n = add_bytes(nb, 34962)
        bv_u = add_bytes(ub, 34962)
        bv_i = add_bytes(ib, 34963)
        ap = len(accessors)
        accessors.append({"bufferView": bv_p, "componentType": 5126, "count": len(pos), "type": "VEC3", "min": min_v, "max": max_v})
        an = len(accessors)
        accessors.append({"bufferView": bv_n, "componentType": 5126, "count": len(norm), "type": "VEC3"})
        au = len(accessors)
        accessors.append({"bufferView": bv_u, "componentType": 5126, "count": len(uv), "type": "VEC2"})
        ai = len(accessors)
        accessors.append({"bufferView": bv_i, "componentType": 5125, "count": len(idx), "type": "SCALAR"})
        return {"POSITION": ap, "NORMAL": an, "TEXCOORD_0": au}, ai

    t_attrs, t_acc_idx = pack_mesh_attrs(t_pos, t_norm, t_uv, t_idx)
    f_attrs, f_acc_idx = pack_mesh_attrs(f_pos, f_norm, f_uv, f_idx)

    while len(bin_bytes) % 4 != 0:
        bin_bytes.append(0)

    gltf_json = {
        "asset": {"version": "2.0", "generator": "SKY DOMINANCE CC0 Conifer GLB Builder"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "tree_root", "children": [1, 2]}, {"name": "trunk", "mesh": 0}, {"name": "foliage", "mesh": 1}],
        "meshes": [
            {"name": "trunk_mesh", "primitives": [{"attributes": t_attrs, "indices": t_acc_idx, "material": 0}]},
            {"name": "foliage_mesh", "primitives": [{"attributes": f_attrs, "indices": f_acc_idx, "material": 1}]},
        ],
        "images": [
            {"bufferView": bv_bark_img, "mimeType": "image/jpeg"},
            {"bufferView": bv_bough_img, "mimeType": "image/png"},
        ],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "textures": [{"sampler": 0, "source": 0}, {"sampler": 0, "source": 1}],
        "materials": [
            {"name": "pine_bark", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.0, "roughnessFactor": 0.92}},
            {"name": "pine_foliage", "alphaMode": "MASK", "alphaCutoff": 0.35, "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": 1}, "metallicFactor": 0.0, "roughnessFactor": 0.78}},
        ],
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_bytes)}],
    }

    j_bytes = bytearray(json.dumps(gltf_json, separators=(",", ":")).encode("utf-8"))
    while len(j_bytes) % 4 != 0:
        j_bytes.append(0x20)
    total = 12 + 8 + len(j_bytes) + 8 + len(bin_bytes)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(j_bytes), 0x4E4F534A))
        f.write(j_bytes)
        f.write(struct.pack("<II", len(bin_bytes), 0x004E4942))
        f.write(bin_bytes)
    print(f"[TREE GLB] {out_path} ({os.path.getsize(out_path)//1024} KB, trunk={len(t_idx)//3} tris, foliage={len(f_idx)//3} tris)")


if __name__ == "__main__":
    build_tree_glb(os.path.join(PROPS_DIR, "pine_tree_01", "pine_tree_01.glb"), is_fir=False)
    build_tree_glb(os.path.join(PROPS_DIR, "fir_tree_01", "fir_tree_01.glb"), is_fir=True)