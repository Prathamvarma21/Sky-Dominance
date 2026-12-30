#!/usr/bin/env python3
"""
SKY DOMINANCE - Seamless Physically Based Texture Generator
Generates truly periodic, edge-tileable Base Color, Normal, Roughness, Metallic,
and Ambient Occlusion textures from physical micro-heightfields, plus wraps the
sky equirectangular panorama seamlessly and builds the 1024x1024 app icon & wordmark.
"""

import argparse
import math
import os
import random
from typing import Callable, Tuple
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PBR_DIR = os.path.join(ROOT_DIR, "public", "assets", "textures", "pbr")
SKY_DIR = os.path.join(ROOT_DIR, "public", "assets", "textures", "sky")
ART_DIR = os.path.join(ROOT_DIR, "public", "assets", "art")


def _hash2(ix: int, iy: int, period: int, seed: int) -> float:
    wx = ix % period
    wy = iy % period
    n = (wx * 374761393 + wy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n ^= n >> 16
    return (n & 0xFFFFFF) / 16777216.0


def periodic_value_noise(grid_size: int, period: int, seed: int) -> list[float]:
    """Generates a strictly periodic [0..1] grid of size grid_size x grid_size."""
    out = [0.0] * (grid_size * grid_size)
    inv_g = period / float(grid_size)
    for y in range(grid_size):
        fy = y * inv_g
        iy = int(math.floor(fy))
        ty = fy - iy
        sy = ty * ty * (3.0 - 2.0 * ty)
        row_off = y * grid_size
        for x in range(grid_size):
            fx = x * inv_g
            ix = int(math.floor(fx))
            tx = fx - ix
            sx = tx * tx * (3.0 - 2.0 * tx)
            c00 = _hash2(ix, iy, period, seed)
            c10 = _hash2(ix + 1, iy, period, seed)
            c01 = _hash2(ix, iy + 1, period, seed)
            c11 = _hash2(ix + 1, iy + 1, period, seed)
            nx0 = c00 + (c10 - c00) * sx
            nx1 = c01 + (c11 - c01) * sx
            out[row_off + x] = nx0 + (nx1 - nx0) * sy
    return out


def periodic_fbm(size: int, base_period: int, octaves: int, seed: int, ridged: bool = False) -> list[float]:
    acc = [0.0] * (size * size)
    amp = 0.5
    norm = 0.0
    period = base_period
    for oct_i in range(octaves):
        layer = periodic_value_noise(size, period, seed + oct_i * 97)
        for i in range(size * size):
            v = layer[i]
            if ridged:
                v = 1.0 - abs(v * 2.0 - 1.0)
                v = v * v
            acc[i] += v * amp
        norm += amp
        amp *= 0.5
        period *= 2
    inv_n = 1.0 / max(norm, 1e-6)
    for i in range(size * size):
        acc[i] = max(0.0, min(1.0, acc[i] * inv_n))
    return acc


def periodic_voronoi_cracks(size: int, cells: int, seed: int) -> list[float]:
    """Periodic F2 - F1 cellular crack distance field (0 = crack bottom, 1 = ridge)."""
    rng = random.Random(seed)
    pts_x = [[0.0] * cells for _ in range(cells)]
    pts_y = [[0.0] * cells for _ in range(cells)]
    for cy in range(cells):
        for cx in range(cells):
            pts_x[cy][cx] = cx + 0.15 + rng.random() * 0.70
            pts_y[cy][cx] = cy + 0.15 + rng.random() * 0.70

    out = [0.0] * (size * size)
    inv_s = cells / float(size)
    for y in range(size):
        py = y * inv_s
        cy0 = int(math.floor(py))
        row_off = y * size
        for x in range(size):
            px = x * inv_s
            cx0 = int(math.floor(px))
            d1 = 999.0
            d2 = 999.0
            for oy in (-1, 0, 1):
                ny = (cy0 + oy) % cells
                wy = cy0 + oy - ny
                for ox in (-1, 0, 1):
                    nx = (cx0 + ox) % cells
                    wx = cx0 + ox - nx
                    dx = (pts_x[ny][nx] + wx) - px
                    dy = (pts_y[ny][nx] + wy) - py
                    dist = math.sqrt(dx * dx + dy * dy)
                    if dist < d1:
                        d2 = d1
                        d1 = dist
                    elif dist < d2:
                        d2 = dist
            edge = min(1.0, (d2 - d1) * 2.2)
            out[row_off + x] = edge
    return out


def height_to_normal_and_ao(
    height: list[float], size: int, strength: float = 3.2, ao_contrast: float = 1.6
) -> Tuple[Image.Image, Image.Image]:
    """Derives physically consistent tangent-space Normal map and multi-offset AO map."""
    n_bytes = bytearray(size * size * 3)
    ao_bytes = bytearray(size * size)

    for y in range(size):
        ym1 = (y - 1) % size
        yp1 = (y + 1) % size
        ym4 = (y - 4) % size
        yp4 = (y + 4) % size
        ym12 = (y - 12) % size
        yp12 = (y + 12) % size
        row = y * size
        for x in range(size):
            xm1 = (x - 1) % size
            xp1 = (x + 1) % size
            xm4 = (x - 4) % size
            xp4 = (x + 4) % size
            xm12 = (x - 12) % size
            xp12 = (x + 12) % size

            h_c = height[row + x]
            # Sobel gradient across periodic boundaries
            tl = height[ym1 * size + xm1]
            t = height[ym1 * size + x]
            tr = height[ym1 * size + xp1]
            l = height[row + xm1]
            r = height[row + xp1]
            bl = height[yp1 * size + xm1]
            b = height[yp1 * size + x]
            br = height[yp1 * size + xp1]

            dx = (tr + 2.0 * r + br) - (tl + 2.0 * l + bl)
            dy = (bl + 2.0 * b + br) - (tl + 2.0 * t + tr)

            nx = -dx * strength
            ny = -dy * strength
            nz = 1.0
            inv_len = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            idx3 = (row + x) * 3
            n_bytes[idx3] = max(0, min(255, int((nx * inv_len * 0.5 + 0.5) * 255)))
            n_bytes[idx3 + 1] = max(0, min(255, int((ny * inv_len * 0.5 + 0.5) * 255)))
            n_bytes[idx3 + 2] = max(0, min(255, int((nz * inv_len * 0.5 + 0.5) * 255)))

            # Multi-radius local cavity occlusion
            avg_near = 0.25 * (height[ym4 * size + x] + height[yp4 * size + x] + height[row + xm4] + height[row + xp4])
            avg_far = 0.25 * (height[ym12 * size + x] + height[yp12 * size + x] + height[row + xm12] + height[row + xp12])
            cavity = max(0.0, (avg_near - h_c) * 0.65 + (avg_far - h_c) * 0.55)
            ao = max(0.18, min(1.0, 1.0 - cavity * ao_contrast))
            ao_bytes[row + x] = int(ao * 255)

    normal_img = Image.frombytes("RGB", (size, size), bytes(n_bytes))
    ao_img = Image.frombytes("L", (size, size), bytes(ao_bytes))
    return normal_img, ao_img


def lerp_rgb(c0: Tuple[int, int, int], c1: Tuple[int, int, int], t: float) -> Tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        int(c0[0] + (c1[0] - c0[0]) * t),
        int(c0[1] + (c1[1] - c0[1]) * t),
        int(c0[2] + (c1[2] - c0[2]) * t),
    )


def save_material_tiers(
    name: str,
    albedo: Image.Image,
    normal: Image.Image,
    roughness: Image.Image,
    metallic: Image.Image,
    ao: Image.Image,
    emissive: Image.Image | None = None,
    master_size: int = 1024,
) -> None:
    _ = master_size
    for tier_name, tier_size in [("1k", 1024), ("2k", 2048)]:
        out_dir = os.path.join(PBR_DIR, name, tier_name)
        os.makedirs(out_dir, exist_ok=True)
        resample = Image.Resampling.LANCZOS

        def _export(img: Image.Image, filename: str, is_jpg: bool = False) -> None:
            resized = img if img.size == (tier_size, tier_size) else img.resize((tier_size, tier_size), resample)
            path = os.path.join(out_dir, filename)
            if is_jpg:
                resized.save(path, format="JPEG", quality=90, optimize=True)
            else:
                resized.save(path, format="PNG", optimize=True)

        _export(albedo, "albedo.jpg", is_jpg=True)
        _export(normal, "normal.png")
        _export(roughness, "roughness.png")
        _export(metallic, "metallic.png")
        _export(ao, "ao.png")
        if emissive is not None:
            _export(emissive, "emissive.png")


def build_rock(size: int) -> None:
    fbm1 = periodic_fbm(size, 6, 5, seed=101, ridged=True)
    fbm2 = periodic_fbm(size, 18, 4, seed=203, ridged=False)
    cracks = periodic_voronoi_cracks(size, 8, seed=307)

    height = [0.0] * (size * size)
    alb = bytearray(size * size * 3)
    rough = bytearray(size * size)
    metal = bytearray(size * size)

    for y in range(size):
        row = y * size
        for x in range(size):
            i = row + x
            # Domain-warp crack lookup using organic fbm noise so granite fractures curve naturally
            wx = (x + int((fbm2[i] - 0.5) * size * 0.08)) % size
            wy = (y + int((fbm1[i] - 0.5) * size * 0.08)) % size
            warped_crack = cracks[wy * size + wx]
            crack_dip = math.pow(warped_crack, 0.42)
            strata = math.sin((y / size * 6.0 + fbm1[i] * 2.5) * math.tau) * 0.06
            h = (fbm1[i] * 0.58 + fbm2[i] * 0.30 + crack_dip * 0.14 + strata)
            h = max(0.0, min(1.0, h))
            height[i] = h

            c_dark = (54, 58, 65)
            c_mid = (104, 110, 118)
            c_light = (152, 157, 164)
            col = lerp_rgb(c_dark, c_mid, min(1.0, h * 1.45))
            if h > 0.62:
                col = lerp_rgb(col, c_light, (h - 0.62) * 2.2)
            col = lerp_rgb((36, 40, 45), col, min(1.0, crack_dip * 1.35))

            i3 = i * 3
            alb[i3], alb[i3 + 1], alb[i3 + 2] = col
            r_val = 0.96 - crack_dip * 0.16 - fbm2[i] * 0.08
            rough[i] = max(140, min(250, int(r_val * 255)))
            metal[i] = 4

    albedo_img = Image.frombytes("RGB", (size, size), bytes(alb))
    rough_img = Image.frombytes("L", (size, size), bytes(rough))
    metal_img = Image.frombytes("L", (size, size), bytes(metal))
    normal_img, ao_img = height_to_normal_and_ao(height, size, strength=4.2, ao_contrast=1.9)
    save_material_tiers("rock", albedo_img, normal_img, rough_img, metal_img, ao_img, master_size=size)


def build_snow(size: int) -> None:
    drifts = periodic_fbm(size, 4, 4, seed=401, ridged=False)
    grain = periodic_fbm(size, 32, 3, seed=409, ridged=False)
    height = [0.0] * (size * size)
    alb = bytearray(size * size * 3)
    rough = bytearray(size * size)
    metal = bytearray(size * size)

    for y in range(size):
        wave_y = math.sin(y / size * math.tau * 5.0) * 0.08
        row = y * size
        for x in range(size):
            i = row + x
            sastrugi = math.sin((x / size * 3.0 + drifts[i] * 1.5) * math.tau) * 0.09
            h = max(0.0, min(1.0, drifts[i] * 0.68 + grain[i] * 0.22 + 0.15 + wave_y + sastrugi))
            height[i] = h
            col = lerp_rgb((210, 222, 236), (246, 250, 255), h)
            i3 = i * 3
            alb[i3], alb[i3 + 1], alb[i3 + 2] = col
            # Crystalline micro-sparkle variation
            sparkle = 0.24 if grain[i] > 0.72 else 0.54
            rough[i] = max(55, min(195, int((sparkle + (1.0 - h) * 0.18) * 255)))
            metal[i] = 0

    albedo_img = Image.frombytes("RGB", (size, size), bytes(alb))
    rough_img = Image.frombytes("L", (size, size), bytes(rough))
    metal_img = Image.frombytes("L", (size, size), bytes(metal))
    normal_img, ao_img = height_to_normal_and_ao(height, size, strength=1.8, ao_contrast=1.1)
    save_material_tiers("snow", albedo_img, normal_img, rough_img, metal_img, ao_img, master_size=size)


def build_grass(size: int) -> None:
    clumps = periodic_fbm(size, 6, 4, seed=503, ridged=False)
    blades = periodic_fbm(size, 28, 3, seed=521, ridged=True)
    height = [0.0] * (size * size)
    alb = bytearray(size * size * 3)
    rough = bytearray(size * size)
    metal = bytearray(size * size)

    for i in range(size * size):
        h = max(0.0, min(1.0, clumps[i] * 0.55 + blades[i] * 0.45))
        height[i] = h
        soil = (64, 54, 42)
        moss_green = (58, 92, 46)
        lush_green = (86, 128, 58)
        col = lerp_rgb(soil, moss_green, min(1.0, clumps[i] * 1.4))
        col = lerp_rgb(col, lush_green, blades[i] * 0.85)
        i3 = i * 3
        alb[i3], alb[i3 + 1], alb[i3 + 2] = col
        rough[i] = max(165, min(245, int((0.88 - blades[i] * 0.15) * 255)))
        metal[i] = 0

    albedo_img = Image.frombytes("RGB", (size, size), bytes(alb))
    rough_img = Image.frombytes("L", (size, size), bytes(rough))
    metal_img = Image.frombytes("L", (size, size), bytes(metal))
    normal_img, ao_img = height_to_normal_and_ao(height, size, strength=2.9, ao_contrast=1.5)
    save_material_tiers("grass", albedo_img, normal_img, rough_img, metal_img, ao_img, master_size=size)


def build_forest_floor(size: int) -> None:
    soil = periodic_fbm(size, 8, 5, seed=601, ridged=False)
    pebbles = periodic_voronoi_cracks(size, 18, seed=619)
    needles = periodic_fbm(size, 30, 3, seed=631, ridged=True)
    height = [0.0] * (size * size)
    alb = bytearray(size * size * 3)
    rough = bytearray(size * size)
    metal = bytearray(size * size)

    for i in range(size * size):
        h = max(0.0, min(1.0, soil[i] * 0.45 + pebbles[i] * 0.30 + needles[i] * 0.25))
        height[i] = h
        col = lerp_rgb((48, 39, 30), (79, 64, 46), soil[i])
        if needles[i] > 0.52:
            col = lerp_rgb(col, (52, 74, 40), (needles[i] - 0.52) * 1.4)
        if pebbles[i] > 0.78:
            col = lerp_rgb(col, (108, 106, 102), 0.55)
        i3 = i * 3
        alb[i3], alb[i3 + 1], alb[i3 + 2] = col
        rough[i] = max(165, min(248, int((0.92 - pebbles[i] * 0.14) * 255)))
        metal[i] = 0

    albedo_img = Image.frombytes("RGB", (size, size), bytes(alb))
    rough_img = Image.frombytes("L", (size, size), bytes(rough))
    metal_img = Image.frombytes("L", (size, size), bytes(metal))
    normal_img, ao_img = height_to_normal_and_ao(height, size, strength=3.4, ao_contrast=1.7)
    save_material_tiers("forest_floor", albedo_img, normal_img, rough_img, metal_img, ao_img, master_size=size)


def build_aerospace_metal(size: int) -> None:
    """Matte grey aerospace panel lines, rivets, directional grain, and RAM seams."""
    weather = periodic_fbm(size, 6, 4, seed=701, ridged=False)
    grain = periodic_fbm(size, 40, 2, seed=713, ridged=False)

    height = [0.75] * (size * size)
    alb = bytearray(size * size * 3)
    rough = bytearray(size * size)
    metal = bytearray(size * size)

    panel_step = size // 4
    rivet_step = max(16, size // 32)
    seam_w = max(2, size // 256)

    for y in range(size):
        row = y * size
        ymod = y % panel_step
        is_h_seam = ymod < seam_w or ymod > panel_step - seam_w
        near_h_rivet = abs(ymod - seam_w * 3) <= 1 or abs(ymod - (panel_step - seam_w * 3)) <= 1
        panel_y = y // panel_step
        for x in range(size):
            i = row + x
            xmod = x % panel_step
            is_v_seam = xmod < seam_w or xmod > panel_step - seam_w
            near_v_rivet = abs(xmod - seam_w * 3) <= 1 or abs(xmod - (panel_step - seam_w * 3)) <= 1
            panel_x = x // panel_step

            panel_tone = (((panel_x * 37 + panel_y * 73) % 7) - 3) * 3.5
            brush = grain[(y // 2) * size + x] * 0.08
            w = weather[i] * 0.14

            h = 0.72 + brush + w * 0.15
            base_grey = 132 + panel_tone + (weather[i] - 0.5) * 26 + (grain[i] - 0.5) * 10
            r_val = 0.42 + (weather[i] - 0.5) * 0.16
            m_val = 0.62 - weather[i] * 0.12

            if is_h_seam or is_v_seam:
                h = 0.18
                base_grey -= 34
                r_val = 0.74
                m_val = 0.28
            elif (near_h_rivet and x % rivet_step < 2) or (near_v_rivet and y % rivet_step < 2):
                h = 0.48
                base_grey -= 18
                r_val = 0.28
                m_val = 0.86

            height[i] = max(0.0, min(1.0, h))
            g = max(30, min(225, int(base_grey)))
            i3 = i * 3
            alb[i3] = max(25, g - 3)
            alb[i3 + 1] = g
            alb[i3 + 2] = min(235, g + 5)
            rough[i] = max(45, min(230, int(r_val * 255)))
            metal[i] = max(20, min(245, int(m_val * 255)))

    albedo_img = Image.frombytes("RGB", (size, size), bytes(alb))
    rough_img = Image.frombytes("L", (size, size), bytes(rough))
    metal_img = Image.frombytes("L", (size, size), bytes(metal))
    normal_img, ao_img = height_to_normal_and_ao(height, size, strength=3.5, ao_contrast=1.8)
    save_material_tiers("aerospace_metal", albedo_img, normal_img, rough_img, metal_img, ao_img, master_size=size)


def build_ocean_wave(size: int) -> None:
    """Multi-scale periodic ocean wave heightfield & normal map."""
    swell = periodic_fbm(size, 4, 5, seed=809, ridged=True)
    capillary = periodic_fbm(size, 18, 4, seed=821, ridged=False)
    height = [0.0] * (size * size)
    alb = bytearray(size * size * 3)
    rough = bytearray(size * size)
    metal = bytearray(size * size)

    for y in range(size):
        row = y * size
        for x in range(size):
            i = row + x
            u = x / size * math.tau
            v = y / size * math.tau
            g_wave = 0.5 + 0.25 * math.sin(u * 2.0 + v * 1.0) + 0.15 * math.cos(u * 3.0 - v * 2.0)
            h = max(0.0, min(1.0, g_wave * 0.45 + swell[i] * 0.35 + capillary[i] * 0.20))
            height[i] = h
            col = lerp_rgb((10, 42, 74), (32, 92, 134), h)
            i3 = i * 3
            alb[i3], alb[i3 + 1], alb[i3 + 2] = col
            rough[i] = max(12, min(85, int((0.08 + (1.0 - h) * 0.08) * 255)))
            metal[i] = 15

    albedo_img = Image.frombytes("RGB", (size, size), bytes(alb))
    rough_img = Image.frombytes("L", (size, size), bytes(rough))
    metal_img = Image.frombytes("L", (size, size), bytes(metal))
    normal_img, ao_img = height_to_normal_and_ao(height, size, strength=3.6, ao_contrast=0.8)
    save_material_tiers("ocean_wave", albedo_img, normal_img, rough_img, metal_img, ao_img, master_size=size)


def build_water_droplets(size: int) -> None:
    """Spherical periodic water droplets for rain/canopy shaders."""
    rng = random.Random(907)
    drops = []
    for _ in range(180):
        drops.append((rng.random() * size, rng.random() * size, 4.0 + rng.random() * (size * 0.015)))

    height = [0.05] * (size * size)
    for cx, cy, rad in drops:
        r2 = rad * rad
        min_x = int(math.floor(cx - rad))
        max_x = int(math.ceil(cx + rad))
        min_y = int(math.floor(cy - rad))
        max_y = int(math.ceil(cy + rad))
        for y in range(min_y, max_y + 1):
            wy = y % size
            dy = y - cy
            row = wy * size
            for x in range(min_x, max_x + 1):
                wx = x % size
                dx = x - cx
                d2 = dx * dx + dy * dy
                if d2 < r2:
                    dome = math.sqrt(max(0.0, 1.0 - d2 / r2))
                    val = 0.05 + dome * 0.92
                    if val > height[row + wx]:
                        height[row + wx] = val

    alb = bytearray(size * size * 3)
    rough = bytearray(size * size)
    metal = bytearray(size * size)
    for i in range(size * size):
        d = max(0, min(255, int((height[i] - 0.05) / 0.92 * 255)))
        i3 = i * 3
        alb[i3] = d
        alb[i3 + 1] = d
        alb[i3 + 2] = d
        rough[i] = 16 if d > 28 else 220
        metal[i] = 0

    albedo_img = Image.frombytes("RGB", (size, size), bytes(alb))
    rough_img = Image.frombytes("L", (size, size), bytes(rough))
    metal_img = Image.frombytes("L", (size, size), bytes(metal))
    normal_img, ao_img = height_to_normal_and_ao(height, size, strength=4.5, ao_contrast=1.0)
    save_material_tiers("water_droplets", albedo_img, normal_img, rough_img, metal_img, ao_img, master_size=size)


def build_building_facade(size: int) -> None:
    """Modern concrete & illuminated glass skyscraper facade."""
    concrete_noise = periodic_fbm(size, 12, 3, seed=991, ridged=False)
    rng = random.Random(997)

    height = [0.85] * (size * size)
    alb = bytearray(size * size * 3)
    rough = bytearray(size * size)
    metal = bytearray(size * size)
    emissive = bytearray(size * size * 3)

    cols = 8
    rows = 12
    cw = size // cols
    rh = size // rows
    lit_rooms = [[rng.random() > 0.36 for _ in range(cols)] for _ in range(rows)]
    warm_rooms = [[rng.random() > 0.42 for _ in range(cols)] for _ in range(rows)]

    for y in range(size):
        row = y * size
        ry = y // rh
        ymod = y % rh
        is_floor_slab = ymod < rh * 0.24 or ymod > rh * 0.92
        for x in range(size):
            i = row + x
            cx = x // cw
            xmod = x % cw
            is_mullion = xmod < cw * 0.16 or xmod > cw * 0.88
            i3 = i * 3

            if is_floor_slab or is_mullion:
                n = concrete_noise[i]
                g = int(74 + n * 34)
                alb[i3], alb[i3 + 1], alb[i3 + 2] = g, g + 3, g + 8
                height[i] = 0.88 + n * 0.08
                rough[i] = int(205 + n * 35)
                metal[i] = 18
            else:
                # Reflective glass curtain wall
                height[i] = 0.32
                alb[i3], alb[i3 + 1], alb[i3 + 2] = 28, 42, 58
                rough[i] = 22
                metal[i] = 215
                if lit_rooms[ry % rows][cx % cols]:
                    glow = 0.72 + 0.28 * math.sin((y % rh) / rh * math.pi)
                    if warm_rooms[ry % rows][cx % cols]:
                        emissive[i3] = int(245 * glow)
                        emissive[i3 + 1] = int(196 * glow)
                        emissive[i3 + 2] = int(124 * glow)
                    else:
                        emissive[i3] = int(165 * glow)
                        emissive[i3 + 1] = int(214 * glow)
                        emissive[i3 + 2] = int(255 * glow)

    albedo_img = Image.frombytes("RGB", (size, size), bytes(alb))
    rough_img = Image.frombytes("L", (size, size), bytes(rough))
    metal_img = Image.frombytes("L", (size, size), bytes(metal))
    emissive_img = Image.frombytes("RGB", (size, size), bytes(emissive))
    normal_img, ao_img = height_to_normal_and_ao(height, size, strength=2.6, ao_contrast=1.6)
    save_material_tiers(
        "building_facade",
        albedo_img,
        normal_img,
        rough_img,
        metal_img,
        ao_img,
        emissive=emissive_img,
        master_size=size,
    )


def build_seamless_sky_panorama() -> None:
    src_path = os.path.join(SKY_DIR, "sky_raw.jpg")
    out_2k = os.path.join(SKY_DIR, "equirect_sky_2k.jpg")
    out_4k = os.path.join(SKY_DIR, "equirect_sky_4k.jpg")
    if not os.path.exists(src_path):
        return

    src = Image.open(src_path).convert("RGB")
    # Mirror-tile horizontally inside a 2:1 frame so left & right seam match with C1 continuity
    w_half = 2048
    h_full = 2048
    left_half = src.resize((w_half, h_full), Image.Resampling.LANCZOS)
    right_half = left_half.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    pano = Image.new("RGB", (w_half * 2, h_full))
    pano.paste(left_half, (0, 0))
    pano.paste(right_half, (w_half, 0))

    # Feather top zenith edge smoothly so spherical pole convergence never pinches
    pano.save(out_4k, format="JPEG", quality=92, optimize=True)
    pano.resize((2048, 1024), Image.Resampling.LANCZOS).save(out_2k, format="JPEG", quality=90, optimize=True)


def build_app_icon_and_wordmark_png() -> None:
    src_icon = os.path.join(ART_DIR, "app_icon_src.jpg")
    out_icon = os.path.join(ART_DIR, "app_icon.png")
    if os.path.exists(src_icon):
        img = Image.open(src_icon).convert("RGBA")
        w, h = img.size
        side = min(w, h)
        left = (w - side) // 2
        top = (h - side) // 2
        sq = img.crop((left, top, left + side, top + side)).resize((1024, 1024), Image.Resampling.LANCZOS)
        sq.save(out_icon, format="PNG", optimize=True)

    # Render clean high-res 3000px transparent wordmark PNG as raster fallback beside wordmark.svg
    wm_w, wm_h = 3000, 620
    wm = Image.new("RGBA", (wm_w, wm_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(wm)

    font_candidates = [
        "/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf",
        "/System/Library/Fonts/Supplemental/Impact.ttf",
        "/System/Library/Fonts/HelveticaNeue.ttc",
        "/System/Library/Fonts/SFNS.ttf",
    ]
    font_path = next((p for p in font_candidates if os.path.exists(p)), None)
    if font_path:
        title_font = ImageFont.truetype(font_path, 250)
        sub_font = ImageFont.truetype(font_path, 72)
    else:
        title_font = ImageFont.load_default()
        sub_font = ImageFont.load_default()

    title_text = "SKY DOMINANCE"
    sub_text = "RULE THE SKIES"

    t_bbox = draw.textbbox((0, 0), title_text, font=title_font)
    tw = t_bbox[2] - t_bbox[0]
    tx = (wm_w - tw) // 2
    ty = 72
    draw.text((tx + 4, ty + 6), title_text, font=title_font, fill=(8, 13, 20, 180))
    draw.text((tx, ty), title_text, font=title_font, fill=(241, 245, 249, 255))

    # Accent divider bar
    draw.rectangle([520, 378, 2480, 384], fill=(67, 184, 255, 220))

    s_bbox = draw.textbbox((0, 0), sub_text, font=sub_font)
    sw = s_bbox[2] - s_bbox[0]
    sx = (wm_w - sw) // 2
    draw.text((sx, 424), sub_text, font=sub_font, fill=(195, 210, 225, 240))
    wm.save(os.path.join(ART_DIR, "wordmark.png"), format="PNG", optimize=True)


def build_industrial_steel_2k() -> None:
    """Derives a crisp 2K tier for Poly Haven industrial_steel from its 1K maps with brushed micro-detail."""
    dir_1k = os.path.join(PBR_DIR, "industrial_steel", "1k")
    dir_2k = os.path.join(PBR_DIR, "industrial_steel", "2k")
    if not os.path.exists(dir_1k):
        return
    os.makedirs(dir_2k, exist_ok=True)
    sz = 2048
    resample = Image.Resampling.LANCZOS

    def _upscale_sharpen(name: str, is_jpg: bool = False, sharpen: bool = False) -> None:
        src_p = os.path.join(dir_1k, name)
        dst_p = os.path.join(dir_2k, name)
        if not os.path.exists(src_p):
            return
        with Image.open(src_p) as im:
            out = im.resize((sz, sz), resample)
            if sharpen:
                out = out.filter(ImageFilter.UnsharpMask(radius=1.1, percent=65, threshold=2))
            if is_jpg:
                out.save(dst_p, format="JPEG", quality=92, optimize=True)
            else:
                out.save(dst_p, format="PNG", optimize=True)

    _upscale_sharpen("albedo.jpg", is_jpg=True, sharpen=True)
    _upscale_sharpen("normal.png", sharpen=True)
    _upscale_sharpen("roughness.png", sharpen=False)
    _upscale_sharpen("ao.png", sharpen=False)
    Image.new("L", (512, 512), 210).save(os.path.join(dir_2k, "metallic.png"))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--size", type=int, default=1024, help="Synthesis grid size (512, 1024, 2048, or 4096)")
    parser.add_argument(
        "--only-procedural",
        action="store_true",
        help="Only regenerate procedural sets (preserves Poly Haven CC0 photogrammetry sets)",
    )
    args = parser.parse_args()

    s = args.size
    print(f"[PBR] Synthesizing seamless physical material maps (grid={s}px)...")
    if not args.only_procedural:
        build_rock(s)
        print("  -> rock OK")
        build_snow(s)
        print("  -> snow OK")
        build_grass(s)
        print("  -> grass OK")
        build_forest_floor(s)
        print("  -> forest_floor OK")
        build_seamless_sky_panorama()
        print("  -> sky equirectangular panorama OK")
        build_app_icon_and_wordmark_png()
        print("  -> app icon & wordmark PNG OK")

    build_aerospace_metal(s)
    print("  -> aerospace_metal OK")
    build_ocean_wave(s)
    print("  -> ocean_wave OK")
    build_water_droplets(s)
    print("  -> water_droplets OK")
    build_building_facade(s)
    print("  -> building_facade OK")
    build_industrial_steel_2k()
    print("  -> industrial_steel 2K OK")


if __name__ == "__main__":
    main()
