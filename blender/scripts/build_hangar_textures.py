#!/usr/bin/env python3
"""
SKY DOMINANCE - Hangar Concrete & Industrial PBR Texture Generator
Generates weathered wet-sheen concrete apron textures with yellow tactical taxi lines
and industrial ribbed metal wall textures for the 3D Hangar scene.
"""

import os
import random
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from build_aircraft_textures import height_to_sobel_normal, make_noise_layer

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
HANGAR_TEX_DIR = os.path.join(ROOT_DIR, "public", "assets", "textures", "hangar")


def build_hangar_textures(size: int = 1024) -> None:
    os.makedirs(HANGAR_TEX_DIR, exist_ok=True)
    rng = random.Random(404)

    # 1. Concrete Apron Floor (with slab joints, oil patina & crisp yellow bay markings)
    n1 = make_noise_layer(size, 48, 101, 0.45)
    n2 = make_noise_layer(size, 8, 202, 0.25)
    concrete = Image.blend(n1, n2, 0.35)
    alb = Image.merge("RGB", (
        concrete.point(lambda p: int(p * 0.26 + 22)),
        concrete.point(lambda p: int(p * 0.28 + 24)),
        concrete.point(lambda p: int(p * 0.32 + 28)),
    ))
    draw = ImageDraw.Draw(alb)
    h_img = concrete.copy()
    hdraw = ImageDraw.Draw(h_img)
    r_img = concrete.point(lambda p: int(75 + (p / 255.0) * 110))  # polished damp concrete sheen
    rdraw = ImageDraw.Draw(r_img)

    # Concrete expansion slab lines (subtle hairline seams)
    seam_overlay = alb.copy()
    sdraw = ImageDraw.Draw(seam_overlay)
    step = size // 8
    for i in range(1, 8):
        pos = i * step
        sdraw.line([(0, pos), (size, pos)], fill=(24, 28, 34), width=2)
        sdraw.line([(pos, 0), (pos, size)], fill=(24, 28, 34), width=2)
        hdraw.line([(0, pos), (size, pos)], fill=90, width=2)
        hdraw.line([(pos, 0), (pos, size)], fill=90, width=2)
    alb = ImageChops.blend(alb, seam_overlay, 0.45)

    # Soft feathered damp sheen / oil patina patches (blurred organically so zero hard ovals)
    patina = alb.copy()
    pdraw = ImageDraw.Draw(patina)
    for _ in range(8):
        px = rng.randint(size // 4, size * 3 // 4)
        py = rng.randint(size // 4, size * 3 // 4)
        rx = rng.randint(size // 16, size // 8)
        ry = rng.randint(size // 16, size // 8)
        pdraw.ellipse((px - rx, py - ry, px + rx, py + ry), fill=(30, 35, 42))
        rdraw.ellipse((px - rx, py - ry, px + rx, py + ry), fill=38)
    patina = patina.filter(ImageFilter.GaussianBlur(radius=18))
    alb = ImageChops.blend(alb, patina, 0.55)
    draw = ImageDraw.Draw(alb)

    # Central yellow taxiway line & subtle weathered bay border
    cx = size // 2
    draw.rectangle((cx - 3, 0, cx + 3, size), fill=(192, 144, 38))
    draw.rectangle((int(size * 0.28), int(size * 0.28), int(size * 0.72), int(size * 0.72)), outline=(176, 132, 36), width=3)

    r_img = r_img.filter(ImageFilter.GaussianBlur(radius=1.5))
    norm = height_to_sobel_normal(h_img, strength=2.2)

    alb.save(os.path.join(HANGAR_TEX_DIR, "floor_albedo.jpg"), format="JPEG", quality=92, optimize=True)
    norm.save(os.path.join(HANGAR_TEX_DIR, "floor_normal.png"), format="PNG", optimize=True)
    r_img.save(os.path.join(HANGAR_TEX_DIR, "floor_roughness.png"), format="PNG", optimize=True)

    # 2. Corrugated Industrial Hangar Steel Wall Texture
    wall_alb = Image.new("RGB", (size, size), (34, 42, 52))
    wdraw = ImageDraw.Draw(wall_alb)
    wall_h = Image.new("L", (size, size), 128)
    whdraw = ImageDraw.Draw(wall_h)
    rib_w = max(8, size // 48)
    for x in range(0, size, rib_w):
        shade = 44 if (x // rib_w) % 2 == 0 else 28
        wdraw.rectangle((x, 0, x + rib_w - 1, size), fill=(shade, shade + 6, shade + 14))
        whdraw.rectangle((x, 0, x + rib_w - 1, size), fill=175 if (x // rib_w) % 2 == 0 else 80)
    wall_norm = height_to_sobel_normal(wall_h, strength=2.8)
    wall_alb.save(os.path.join(HANGAR_TEX_DIR, "wall_albedo.jpg"), format="JPEG", quality=90, optimize=True)
    wall_norm.save(os.path.join(HANGAR_TEX_DIR, "wall_normal.png"), format="PNG", optimize=True)
    print(f"[HANGAR PBR] Textures generated -> {HANGAR_TEX_DIR}")


if __name__ == "__main__":
    build_hangar_textures(1024)
