#!/usr/bin/env python3
"""
SKY DOMINANCE - High-Detail Blueprint-UV Parametric Aircraft GLB Builder
Generates sculpted, smooth-shaded, blueprint UV-mapped, multi-LOD, animated GLB assets:
  1. f22     (F-22 Raptor)
  2. rafale  (Dassault Rafale)
  3. su57    (Sukhoi Su-57)
  4. f35     (F-35 Lightning II)
  5. tejas   (HAL Tejas)
  6. su30mki (Sukhoi Su-30 MKI)
"""

import argparse
import json
import math
import os
import struct
from typing import Dict, List, Tuple

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT_DIR, "public", "assets", "models", "aircraft")

Vec3 = Tuple[float, float, float]
Vec2 = Tuple[float, float]


def v_sub(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def v_cross(a: Vec3, b: Vec3) -> Vec3:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def v_norm(v: Vec3) -> Vec3:
    l = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if l < 1e-9:
        return (0.0, 1.0, 0.0)
    return (v[0] / l, v[1] / l, v[2] / l)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / max(edge1 - edge0, 1e-6)))
    return t * t * (3.0 - 2.0 * t)


def blueprint_uv(pt: Vec3, half_span: float, nose_z: float, tail_z: float) -> Vec2:
    """Projects 3D airframe coordinates seamlessly onto the 2D painted aircraft texture atlas."""
    u = max(0.01, min(0.99, (pt[0] / max(half_span, 1.0)) * 0.48 + 0.50))
    v = max(0.01, min(0.99, (pt[2] - nose_z) / max(tail_z - nose_z, 1.0)))
    return (u, v)


class MeshBuffer:
    def __init__(self, material_index: int = 0) -> None:
        self.material_index = material_index
        self.positions: List[Vec3] = []
        self.normals: List[Vec3] = []
        self.uvs: List[Vec2] = []
        self.indices: List[int] = []

    def add_quad(
        self,
        p0: Vec3,
        p1: Vec3,
        p2: Vec3,
        p3: Vec3,
        uv0: Vec2 = (0.0, 0.0),
        uv1: Vec2 = (1.0, 0.0),
        uv2: Vec2 = (1.0, 1.0),
        uv3: Vec2 = (0.0, 1.0),
        flip: bool = False,
    ) -> None:
        base = len(self.positions)
        n = v_norm(v_cross(v_sub(p1, p0), v_sub(p2, p0)))
        if flip:
            n = (-n[0], -n[1], -n[2])
        self.positions.extend([p0, p1, p2, p3])
        self.normals.extend([n, n, n, n])
        self.uvs.extend([uv0, uv1, uv2, uv3])
        if flip:
            self.indices.extend([base, base + 2, base + 1, base, base + 3, base + 2])
        else:
            self.indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    def add_lofted_rings(
        self,
        rings: List[List[Vec3]],
        closed_caps: bool = True,
        smooth: bool = True,
        uv_proj: Tuple[float, float, float] | None = None,
    ) -> None:
        if len(rings) < 2:
            return
        n_rings = len(rings)
        n_seg = len(rings[0])
        base = len(self.positions)

        for r_i, ring in enumerate(rings):
            v_coord = r_i / max(1, n_rings - 1)
            for s_i, pt in enumerate(ring):
                if uv_proj:
                    uv = blueprint_uv(pt, uv_proj[0], uv_proj[1], uv_proj[2])
                else:
                    uv = (s_i / max(1, n_seg), v_coord)
                self.positions.append(pt)
                self.normals.append((0.0, 1.0, 0.0))
                self.uvs.append(uv)

        for r_i in range(n_rings - 1):
            row0 = base + r_i * n_seg
            row1 = base + (r_i + 1) * n_seg
            for s_i in range(n_seg):
                sn = (s_i + 1) % n_seg
                a = row0 + s_i
                b = row0 + sn
                c = row1 + sn
                d = row1 + s_i
                self.indices.extend([a, d, c, a, c, b])

        if closed_caps:
            c0 = (
                sum(p[0] for p in rings[0]) / n_seg,
                sum(p[1] for p in rings[0]) / n_seg,
                sum(p[2] for p in rings[0]) / n_seg,
            )
            c0_idx = len(self.positions)
            self.positions.append(c0)
            self.normals.append((0.0, 0.0, -1.0))
            self.uvs.append(blueprint_uv(c0, uv_proj[0], uv_proj[1], uv_proj[2]) if uv_proj else (0.5, 0.0))
            for s_i in range(n_seg):
                sn = (s_i + 1) % n_seg
                self.indices.extend([c0_idx, base + s_i, base + sn])

            last_row = base + (n_rings - 1) * n_seg
            c1 = (
                sum(p[0] for p in rings[-1]) / n_seg,
                sum(p[1] for p in rings[-1]) / n_seg,
                sum(p[2] for p in rings[-1]) / n_seg,
            )
            c1_idx = len(self.positions)
            self.positions.append(c1)
            self.normals.append((0.0, 0.0, 1.0))
            self.uvs.append(blueprint_uv(c1, uv_proj[0], uv_proj[1], uv_proj[2]) if uv_proj else (0.5, 1.0))
            for s_i in range(n_seg):
                sn = (s_i + 1) % n_seg
                self.indices.extend([c1_idx, last_row + sn, last_row + s_i])

        if smooth:
            self.recompute_smooth_normals()

    def recompute_smooth_normals(self) -> None:
        acc = [[0.0, 0.0, 0.0] for _ in range(len(self.positions))]
        buckets: Dict[Tuple[int, int, int], List[int]] = {}
        for idx, p in enumerate(self.positions):
            key = (int(round(p[0] * 1800)), int(round(p[1] * 1800)), int(round(p[2] * 1800)))
            buckets.setdefault(key, []).append(idx)

        for i in range(0, len(self.indices), 3):
            ia, ib, ic = self.indices[i], self.indices[i + 1], self.indices[i + 2]
            pa, pb, pc = self.positions[ia], self.positions[ib], self.positions[ic]
            fn = v_cross(v_sub(pb, pa), v_sub(pc, pa))
            for idx in (ia, ib, ic):
                acc[idx][0] += fn[0]
                acc[idx][1] += fn[1]
                acc[idx][2] += fn[2]

        for idxs in buckets.values():
            sx = sum(acc[i][0] for i in idxs)
            sy = sum(acc[i][1] for i in idxs)
            sz = sum(acc[i][2] for i in idxs)
            n = v_norm((sx, sy, sz))
            for i in idxs:
                self.normals[i] = n


def airfoil_section(
    root_x: float,
    root_y: float,
    root_z: float,
    chord: float,
    thickness: float,
    chord_pts: int,
    mirror_sign: float = 1.0,
    cant_angle_rad: float = 0.0,
    vertical: bool = False,
) -> List[Vec3]:
    ring: List[Vec3] = []
    for i in range(chord_pts):
        ang = (i / float(chord_pts)) * math.tau
        s = 0.5 * (1.0 - math.cos(ang))
        half_t = thickness * 0.5 * math.sin(math.pi * math.pow(s, 0.68))
        if ang > math.pi:
            half_t = -half_t * 0.72
        dz = (s - 0.35) * chord

        if vertical:
            lx = half_t * math.cos(cant_angle_rad) * mirror_sign
            ly = abs(half_t) * math.sin(cant_angle_rad) * 0.25
            ring.append((root_x + lx, root_y + ly, root_z + dz))
        else:
            ring.append((root_x, root_y + half_t, root_z + dz))
    return ring


def build_lofted_wing(
    side: float,
    stations: List[Tuple[float, float, float, float, float]],
    span_subdiv: int,
    chord_pts: int,
    uv_proj: Tuple[float, float, float],
    vertical: bool = False,
    cant_rad: float = 0.0,
    mat_idx: int = 0,
) -> MeshBuffer:
    buf = MeshBuffer(material_index=mat_idx)
    rings: List[List[Vec3]] = []

    for i in range(len(stations) - 1):
        s0 = stations[i]
        s1 = stations[i + 1]
        steps = max(1, span_subdiv)
        start_step = 0 if i == 0 else 1
        for k in range(start_step, steps + 1):
            t = k / float(steps)
            sx = lerp(s0[0], s1[0], t)
            sy = lerp(s0[1], s1[1], t)
            sz = lerp(s0[2], s1[2], t)
            ch = lerp(s0[3], s1[3], t)
            th = lerp(s0[4], s1[4], t)
            ring = airfoil_section(
                sx * side, sy, sz, ch, th, chord_pts, mirror_sign=side, cant_angle_rad=cant_rad, vertical=vertical
            )
            rings.append(ring)

    buf.add_lofted_rings(rings, closed_caps=True, smooth=True, uv_proj=uv_proj)
    if (side < 0 and not vertical) or (vertical and side > 0):
        for i in range(0, len(buf.indices), 3):
            buf.indices[i + 1], buf.indices[i + 2] = buf.indices[i + 2], buf.indices[i + 1]
        buf.recompute_smooth_normals()
    return buf


def build_cylinder_or_cone(
    p0: Vec3, p1: Vec3, r0: float, r1: float, segs: int, mat_idx: int, rings_count: int = 3
) -> MeshBuffer:
    buf = MeshBuffer(material_index=mat_idx)
    axis = v_sub(p1, p0)
    up = (0.0, 1.0, 0.0) if abs(v_norm(axis)[1]) < 0.92 else (1.0, 0.0, 0.0)
    tangent = v_norm(v_cross(axis, up))
    bitangent = v_norm(v_cross(axis, tangent))
    rings: List[List[Vec3]] = []
    for k in range(rings_count):
        t = k / max(1, rings_count - 1)
        cx = lerp(p0[0], p1[0], t)
        cy = lerp(p0[1], p1[1], t)
        cz = lerp(p0[2], p1[2], t)
        r = lerp(r0, r1, t)
        ring: List[Vec3] = []
        for s in range(segs):
            a = (s / float(segs)) * math.tau
            ca, sa = math.cos(a) * r, math.sin(a) * r
            ring.append((
                cx + tangent[0] * ca + bitangent[0] * sa,
                cy + tangent[1] * ca + bitangent[1] * sa,
                cz + tangent[2] * ca + bitangent[2] * sa,
            ))
        rings.append(ring)
    buf.add_lofted_rings(rings, closed_caps=True, smooth=True)
    return buf


def merge_buffers(bufs: List[MeshBuffer]) -> List[MeshBuffer]:
    by_mat: Dict[int, MeshBuffer] = {}
    for b in bufs:
        if not b.positions or not b.indices:
            continue
        dst = by_mat.get(b.material_index)
        if dst is None:
            dst = MeshBuffer(material_index=b.material_index)
            by_mat[b.material_index] = dst
        offset = len(dst.positions)
        dst.positions.extend(b.positions)
        dst.normals.extend(b.normals)
        dst.uvs.extend(b.uvs)
        dst.indices.extend(idx + offset for idx in b.indices)
    return list(by_mat.values())


def get_aircraft_blueprint(ac_id: str) -> dict:
    if ac_id == "f22":
        return {
            "length": 18.9, "nose_z": -9.4, "tail_z": 7.7, "half_span": 6.85,
            "chine": 0.85, "width_scale": 1.0, "height_scale": 1.0,
            "twin_engine": True, "engine_sep": 0.68, "rect_nozzle": True,
            "canard": False, "twin_tail": True, "tail_cant": 0.48, "tandem_seat": False,
            "refuel_probe": False, "underwing_pods": False, "dual_nose_wheel": False,
            "wing_stations": [
                (0.95, 0.05, -0.75, 6.45, 0.36),
                (2.45, 0.01, 0.55, 5.15, 0.27),
                (5.25, -0.05, 2.1, 2.65, 0.16),
                (6.78, -0.08, 2.75, 1.35, 0.08),
            ],
            "tail_stations": [
                (0.95, 0.28, 4.9, 3.1, 0.16),
                (1.65, 1.85, 6.1, 1.95, 0.11),
                (2.25, 3.15, 7.1, 1.15, 0.07),
            ],
            "htail_stations": [
                (1.02, -0.02, 5.85, 2.45, 0.14),
                (2.75, -0.06, 6.8, 1.55, 0.09),
                (4.05, -0.10, 7.55, 0.85, 0.05),
            ],
            "canopy_z": (-5.7, -1.7), "canopy_y": 0.58, "canopy_h": 0.62, "gear_y": -1.38,
            "tint": (0.85, 0.68, 0.28, 0.46),
        }
    if ac_id == "rafale":
        return {
            "length": 15.3, "nose_z": -7.8, "tail_z": 7.1, "half_span": 5.5,
            "chine": 0.22, "width_scale": 0.82, "height_scale": 0.94,
            "twin_engine": True, "engine_sep": 0.54, "rect_nozzle": False,
            "canard": True, "twin_tail": False, "tail_cant": 0.0, "tandem_seat": False,
            "refuel_probe": True, "underwing_pods": True, "dual_nose_wheel": True,
            "canard_stations": [(0.66, 0.24, -2.9, 1.75, 0.11), (2.20, 0.36, -1.85, 0.72, 0.05)],
            "wing_stations": [
                (0.72, -0.03, 0.25, 6.6, 0.30),
                (2.65, -0.08, 1.7, 4.4, 0.21),
                (4.65, -0.12, 2.85, 2.15, 0.12),
                (5.45, -0.14, 3.35, 1.25, 0.07),
            ],
            "tail_stations": [
                (0.0, 0.45, 3.9, 3.4, 0.16),
                (0.0, 2.15, 5.4, 2.05, 0.11),
                (0.0, 3.35, 6.5, 1.15, 0.07),
            ],
            "htail_stations": None,
            "canopy_z": (-4.8, -1.2), "canopy_y": 0.52, "canopy_h": 0.58, "gear_y": -1.32,
            "tint": (0.38, 0.48, 0.58, 0.40),
        }
    if ac_id == "su57":
        return {
            "length": 19.8, "nose_z": -9.9, "tail_z": 8.2, "half_span": 7.1,
            "chine": 0.80, "width_scale": 1.24, "height_scale": 0.90,
            "twin_engine": True, "engine_sep": 1.08, "rect_nozzle": False,
            "canard": False, "twin_tail": True, "tail_cant": 0.42, "tandem_seat": False,
            "refuel_probe": False, "underwing_pods": False, "dual_nose_wheel": True,
            "wing_stations": [
                (1.30, 0.03, -1.35, 7.1, 0.34),
                (3.15, -0.01, 0.5, 5.3, 0.25),
                (5.65, -0.05, 2.35, 2.7, 0.15),
                (7.05, -0.07, 3.15, 1.3, 0.08),
            ],
            "tail_stations": [
                (1.32, 0.25, 5.2, 2.6, 0.14),
                (1.95, 1.65, 6.3, 1.75, 0.09),
                (2.45, 2.75, 7.2, 1.05, 0.06),
            ],
            "htail_stations": [
                (1.48, -0.02, 5.8, 2.5, 0.13),
                (3.15, -0.06, 6.9, 1.55, 0.09),
                (4.35, -0.10, 7.7, 0.85, 0.05),
            ],
            "canopy_z": (-6.0, -2.0), "canopy_y": 0.58, "canopy_h": 0.60, "gear_y": -1.42,
            "tint": (0.60, 0.72, 0.84, 0.40),
        }
    if ac_id == "f35":
        return {
            "length": 15.7, "nose_z": -7.9, "tail_z": 7.15, "half_span": 5.7,
            "chine": 0.76, "width_scale": 0.96, "height_scale": 1.06,
            "twin_engine": False, "engine_sep": 0.0, "rect_nozzle": False,
            "canard": False, "twin_tail": True, "tail_cant": 0.36, "tandem_seat": False,
            "refuel_probe": False, "underwing_pods": False, "dual_nose_wheel": False,
            "wing_stations": [
                (0.95, 0.03, -0.45, 5.3, 0.34),
                (2.65, -0.02, 0.75, 4.1, 0.25),
                (4.65, -0.05, 1.85, 2.25, 0.14),
                (5.65, -0.06, 2.35, 1.35, 0.08),
            ],
            "tail_stations": [
                (0.75, 0.35, 4.4, 2.75, 0.15),
                (1.35, 1.75, 5.6, 1.8, 0.10),
                (1.75, 2.85, 6.5, 1.1, 0.06),
            ],
            "htail_stations": [
                (0.85, -0.02, 5.3, 2.1, 0.13),
                (2.35, -0.06, 6.2, 1.35, 0.08),
                (3.35, -0.09, 6.8, 0.8, 0.05),
            ],
            "canopy_z": (-4.9, -1.5), "canopy_y": 0.58, "canopy_h": 0.62, "gear_y": -1.36,
            "tint": (0.72, 0.58, 0.28, 0.44),
        }
    if ac_id == "tejas":
        return {
            "length": 13.2, "nose_z": -6.7, "tail_z": 6.2, "half_span": 4.25,
            "chine": 0.18, "width_scale": 0.72, "height_scale": 0.88,
            "twin_engine": False, "engine_sep": 0.0, "rect_nozzle": False,
            "canard": False, "twin_tail": False, "tail_cant": 0.0, "tandem_seat": False,
            "refuel_probe": True, "underwing_pods": True, "dual_nose_wheel": True,
            "wing_stations": [
                (0.62, -0.06, -0.65, 6.0, 0.26),
                (1.85, -0.10, 1.25, 4.2, 0.20),
                (3.45, -0.13, 2.35, 2.1, 0.12),
                (4.20, -0.15, 2.95, 1.1, 0.07),
            ],
            "tail_stations": [
                (0.0, 0.38, 3.1, 3.2, 0.15),
                (0.0, 1.95, 4.7, 1.9, 0.10),
                (0.0, 3.05, 5.7, 1.05, 0.06),
            ],
            "htail_stations": None,
            "canopy_z": (-4.1, -0.8), "canopy_y": 0.46, "canopy_h": 0.55, "gear_y": -1.24,
            "tint": (0.42, 0.50, 0.56, 0.38),
        }
    # su30mki (tandem 2-seat long canopy + twin tall fins + stinger boom)
    return {
        "length": 21.9, "nose_z": -10.8, "tail_z": 8.6, "half_span": 7.4,
        "chine": 0.25, "width_scale": 1.16, "height_scale": 1.04,
        "twin_engine": True, "engine_sep": 1.05, "rect_nozzle": False,
        "canard": True, "twin_tail": True, "tail_cant": 0.04, "tandem_seat": True,
        "refuel_probe": False, "underwing_pods": True, "dual_nose_wheel": True,
        "canard_stations": [(0.92, 0.20, -3.6, 1.85, 0.11), (2.88, 0.24, -2.1, 0.78, 0.05)],
        "wing_stations": [
            (1.22, 0.04, -1.65, 7.2, 0.34),
            (2.95, 0.00, 0.55, 5.1, 0.24),
            (5.75, -0.06, 2.25, 2.55, 0.14),
            (7.35, -0.09, 3.05, 1.25, 0.08),
        ],
        "tail_stations": [
            (1.28, 0.35, 4.9, 3.0, 0.15),
            (1.35, 2.15, 6.2, 2.0, 0.10),
            (1.42, 3.55, 7.3, 1.2, 0.06),
        ],
        "htail_stations": [
            (1.45, -0.04, 6.0, 2.6, 0.14),
            (3.25, -0.08, 7.1, 1.65, 0.09),
            (4.55, -0.12, 7.9, 0.9, 0.05),
        ],
        "canopy_z": (-7.3, -1.8), "canopy_y": 0.64, "canopy_h": 0.72, "gear_y": -1.48,
        "tint": (0.42, 0.50, 0.58, 0.40),
    }


def build_fuselage_part(bp: dict, n_stations: int, n_radial: int) -> List[MeshBuffer]:
    nose_z = bp["nose_z"]
    tail_z = bp["tail_z"]
    chine = bp["chine"]
    ws = bp["width_scale"]
    hs = bp["height_scale"]
    can_z0, can_z1 = bp["canopy_z"]
    sep = bp["engine_sep"]
    uv_proj = (bp["half_span"], nose_z, tail_z)

    rings: List[List[Vec3]] = []
    for i in range(n_stations):
        t = i / max(1, n_stations - 1)
        z = lerp(nose_z, tail_z, t)
        ogive = math.pow(smoothstep(0.0, 0.28, t), 0.72)
        aft_taper = 1.0 - smoothstep(0.76, 1.0, t) * 0.20
        body_w = (0.015 + 1.28 * ogive * aft_taper) * ws
        body_h_top = (0.015 + 0.56 * ogive * (1.0 - smoothstep(0.68, 1.0, t) * 0.28)) * hs
        body_h_bot = (0.015 + 0.48 * ogive * (1.0 - smoothstep(0.75, 1.0, t) * 0.24)) * hs

        lerx = math.sin(smoothstep(0.22, 0.70, t) * math.pi) * 0.64 * ws
        body_w += lerx
        nacelle_bulge = smoothstep(0.46, 0.72, t) * (0.24 if bp["twin_engine"] else 0.14)
        dorsal_spine = smoothstep(0.32, 0.48, t) * (1.0 - smoothstep(0.62, 0.94, t)) * 0.34

        ring: List[Vec3] = []
        for s in range(n_radial):
            ang = (s / float(n_radial)) * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            chine_flat = math.pow(abs(sa), 1.0 + chine * 0.85)
            x = math.copysign(math.pow(abs(ca), 1.0 - chine * 0.28), ca) * body_w
            y = chine_flat * body_h_top + dorsal_spine * math.pow(sa, 2.2) if sa >= 0 else -chine_flat * body_h_bot

            if can_z0 < z < can_z1 and sa > 0.25 and abs(x) < 0.45:
                cockpit_dip = math.sin(((z - can_z0) / max(can_z1 - can_z0, 0.1)) * math.pi)
                y -= cockpit_dip * 0.24

            if bp["twin_engine"] and t > 0.46:
                lobe = math.exp(-((abs(x) - sep) ** 2) * 2.1) * nacelle_bulge
                y += lobe * (0.9 if sa >= 0 else -0.65)
            ring.append((x, y, z))
        rings.append(ring)

    main_buf = MeshBuffer(material_index=0)
    main_buf.add_lofted_rings(rings, closed_caps=True, smooth=True, uv_proj=uv_proj)
    parts = [main_buf]

    # Sculpted caret / diverterless side intake tunnels with compressor spinner face
    intake_z0 = lerp(nose_z, tail_z, 0.30)
    intake_z1 = lerp(nose_z, tail_z, 0.56)
    in_x = max(0.58, sep * 0.95 + 0.50 * ws)
    for side in (-1.0, 1.0):
        ix = in_x * side
        outer_r = [
            [
                (ix - 0.32 * side, -0.28, intake_z0),
                (ix + 0.28 * side, -0.22, intake_z0 + 0.38),
                (ix + 0.30 * side, 0.26, intake_z0 + 0.38),
                (ix - 0.30 * side, 0.28, intake_z0),
            ],
            [
                (ix - 0.38 * side, -0.32, intake_z1),
                (ix + 0.24 * side, -0.28, intake_z1),
                (ix + 0.24 * side, 0.32, intake_z1),
                (ix - 0.38 * side, 0.34, intake_z1),
            ],
        ]
        ibuf = MeshBuffer(material_index=1)
        ibuf.add_lofted_rings(outer_r, closed_caps=True, smooth=False, uv_proj=uv_proj)
        parts.append(ibuf)
        parts.append(build_cylinder_or_cone((ix, 0.0, intake_z0 + 0.14), (ix * 0.88, 0.0, intake_z0 + 1.5), 0.22, 0.20, 10, mat_idx=3))

    # Central tail radar stinger boom for Su-30MKI / Su-57
    if bp["twin_engine"] and not bp["rect_nozzle"] and bp["engine_sep"] > 0.9:
        parts.append(build_cylinder_or_cone((0.0, 0.05, tail_z - 1.2), (0.0, 0.0, tail_z + 1.65), 0.34, 0.08, 12, mat_idx=1))

    # Forward refueling probe (Rafale / Tejas)
    if bp["refuel_probe"]:
        parts.append(build_cylinder_or_cone((0.28, 0.22, nose_z + 2.1), (0.36, 0.38, nose_z + 1.15), 0.04, 0.03, 8, mat_idx=2))

    # Underwing streamlined pylon tanks / stores pods matching ref_rafale & ref_tejas
    if bp["underwing_pods"]:
        for side in (-1.0, 1.0):
            px = side * bp["half_span"] * 0.44
            pz = lerp(nose_z, tail_z, 0.54)
            parts.append(build_cylinder_or_cone((px, -0.14, pz), (px, -0.40, pz + 0.2), 0.06, 0.06, 6, mat_idx=1))
            parts.append(build_cylinder_or_cone((px, -0.44, pz - 1.5), (px, -0.44, pz + 1.8), 0.12, 0.22, 10, mat_idx=1, rings_count=4))

    # Nose pitot tube
    parts.append(build_cylinder_or_cone((0.0, 0.0, nose_z + 0.15), (0.0, 0.0, nose_z - 0.72), 0.034, 0.005, 8, mat_idx=2))
    return merge_buffers(parts)


def build_canopy_part(bp: dict, segs_z: int, segs_r: int) -> List[MeshBuffer]:
    cz0, cz1 = bp["canopy_z"]
    cy = bp["canopy_y"]
    ch = bp["canopy_h"]
    rings: List[List[Vec3]] = []

    for i in range(segs_z):
        t = i / max(1, segs_z - 1)
        z = lerp(cz0, cz1, t)
        arch = math.sin(math.pow(t, 0.76) * math.pi)
        w = 0.44 * math.sin(t * math.pi) + 0.04
        h = ch * arch + 0.04
        ring: List[Vec3] = []
        for s in range(segs_r):
            a = (s / float(segs_r)) * math.pi
            ring.append((math.cos(a) * w, cy + math.sin(a) * h - 0.06, z))
        for s in range(segs_r):
            u = 1.0 - s / float(segs_r)
            ring.append((lerp(-w, w, u), cy - 0.08, z))
        rings.append(ring)

    glass = MeshBuffer(material_index=4)
    glass.add_lofted_rings(rings, closed_caps=True, smooth=True)
    # Canopy structural bow arch frame
    mid_z = lerp(cz0, cz1, 0.24)
    bow = build_cylinder_or_cone((-0.36, cy - 0.02, mid_z), (0.36, cy - 0.02, mid_z), 0.032, 0.032, 8, mat_idx=3)
    return merge_buffers([glass, bow])


def build_cockpit_part(bp: dict) -> List[MeshBuffer]:
    cz0, cz1 = bp["canopy_z"]
    cy = bp["canopy_y"]
    mid_z = lerp(cz0, cz1, 0.42)
    parts: List[MeshBuffer] = [
        build_cylinder_or_cone((0.0, cy - 0.26, mid_z + 0.35), (0.0, cy + 0.24, mid_z + 0.55), 0.22, 0.17, 10, mat_idx=3),
        build_cylinder_or_cone((0.0, cy + 0.14, mid_z + 0.22), (0.0, cy + 0.36, mid_z + 0.24), 0.14, 0.11, 10, mat_idx=1),
        build_cylinder_or_cone((0.0, cy - 0.12, cz0 + 0.45), (0.0, cy + 0.05, cz0 + 0.85), 0.26, 0.22, 8, mat_idx=3),
    ]
    if bp.get("tandem_seat"):
        rear_z = lerp(cz0, cz1, 0.72)
        parts.append(build_cylinder_or_cone((0.0, cy - 0.16, rear_z + 0.2), (0.0, cy + 0.32, rear_z + 0.4), 0.21, 0.16, 10, mat_idx=3))
        parts.append(build_cylinder_or_cone((0.0, cy + 0.22, rear_z + 0.1), (0.0, cy + 0.44, rear_z + 0.12), 0.13, 0.10, 10, mat_idx=1))

    hud = MeshBuffer(material_index=6)
    hx = 0.16
    hud.add_quad((-hx, cy + 0.04, cz0 + 0.72), (hx, cy + 0.04, cz0 + 0.72), (hx, cy + 0.26, cz0 + 0.88), (-hx, cy + 0.26, cz0 + 0.88))
    parts.append(hud)
    return merge_buffers(parts)


def build_landing_gear_part(gy: float, is_nose: bool, dual_nose: bool, segs: int) -> List[MeshBuffer]:
    strut = build_cylinder_or_cone((0.0, 0.0, 0.0), (0.0, gy + 0.32, 0.0), 0.075, 0.055, segs, mat_idx=2)
    brace = build_cylinder_or_cone((0.0, -0.22, 0.28), (0.0, gy + 0.48, 0.0), 0.04, 0.04, max(6, segs - 2), mat_idx=2)
    wheel_r = 0.25 if is_nose else 0.37
    wheel_w = 0.16 if is_nose else 0.26
    wheel_y = gy + 0.32
    parts = [strut, brace]
    offsets = [-0.14, 0.14] if (is_nose and dual_nose) else [0.0]
    for wx in offsets:
        parts.append(build_cylinder_or_cone((wx - wheel_w * 0.5, wheel_y, 0.0), (wx + wheel_w * 0.5, wheel_y, 0.0), wheel_r, wheel_r, segs + 4, mat_idx=5, rings_count=3))
        parts.append(build_cylinder_or_cone((wx - wheel_w * 0.55, wheel_y, 0.0), (wx + wheel_w * 0.55, wheel_y, 0.0), wheel_r * 0.55, wheel_r * 0.55, segs, mat_idx=2, rings_count=2))
    return merge_buffers(parts)


def build_engine_nozzle_part(bp: dict, segs: int) -> List[MeshBuffer]:
    tz = bp["tail_z"]
    if bp["rect_nozzle"]:
        shroud = MeshBuffer(material_index=2)
        w0, h0 = 0.54, 0.33
        w1, h1 = 0.44, 0.19
        rings = [
            [(-w0, -h0, tz - 0.55), (w0, -h0, tz - 0.55), (w0, h0, tz - 0.55), (-w0, h0, tz - 0.55)],
            [(-w1, -h1, tz + 0.58), (w1, -h1, tz + 0.58), (w1, h1, tz + 0.58), (-w1, h1, tz + 0.58)],
        ]
        shroud.add_lofted_rings(rings, closed_caps=True, smooth=False)
        core = build_cylinder_or_cone((0.0, 0.0, tz - 0.15), (0.0, 0.0, tz + 0.48), 0.26, 0.20, segs, mat_idx=7)
        return merge_buffers([shroud, core])

    # Serrated 14-petal exhaust shroud + burnt collar + glowing afterburner ring
    collar = build_cylinder_or_cone((0.0, 0.0, tz - 0.65), (0.0, 0.0, tz - 0.05), 0.58, 0.56, segs, mat_idx=2, rings_count=2)
    outer = build_cylinder_or_cone((0.0, 0.0, tz - 0.05), (0.0, 0.0, tz + 0.62), 0.56, 0.44, segs, mat_idx=2, rings_count=4)
    core = build_cylinder_or_cone((0.0, 0.0, tz - 0.2), (0.0, 0.0, tz + 0.50), 0.35, 0.26, segs, mat_idx=7)
    return merge_buffers([collar, outer, core])


def build_control_surface_part(side: float, bp: dict, subdiv: int) -> List[MeshBuffer]:
    ws = bp["wing_stations"]
    inner, outer = ws[1], ws[2]
    uv_proj = (bp["half_span"], bp["nose_z"], bp["tail_z"])
    stations = [
        (inner[0] + 0.15, inner[1], inner[2] + inner[3] * 0.54, 0.65, 0.07),
        (outer[0] - 0.15, outer[1], outer[2] + outer[3] * 0.54, 0.46, 0.05),
    ]
    buf = build_lofted_wing(side, stations, max(2, subdiv), 14, uv_proj=uv_proj, vertical=False, mat_idx=0)
    return [buf]


def build_nav_lights_part(bp: dict) -> List[MeshBuffer]:
    wt = bp["wing_stations"][-1]
    tz = bp["tail_z"]
    return merge_buffers([
        build_cylinder_or_cone((-wt[0], wt[1], wt[2] - 0.1), (-wt[0], wt[1], wt[2] + 0.1), 0.065, 0.065, 8, mat_idx=8),
        build_cylinder_or_cone((wt[0], wt[1], wt[2] - 0.1), (wt[0], wt[1], wt[2] + 0.1), 0.065, 0.065, 8, mat_idx=9),
        build_cylinder_or_cone((0.0, 0.48, tz + 0.2), (0.0, 0.48, tz + 0.36), 0.06, 0.05, 8, mat_idx=10),
    ])


def build_collision_mesh(bp: dict) -> List[MeshBuffer]:
    wt = bp["wing_stations"][-1]
    hull = build_cylinder_or_cone((0.0, 0.0, bp["nose_z"]), (0.0, 0.0, bp["tail_z"]), 0.15, 1.1, 8, mat_idx=0, rings_count=4)
    span = build_cylinder_or_cone((-wt[0], 0.0, wt[2]), (wt[0], 0.0, wt[2]), 0.12, 0.12, 6, mat_idx=0, rings_count=3)
    return merge_buffers([hull, span])


def pack_glb(nodes, meshes, materials, accessors, buffer_views, animations, bin_bytes, out_path) -> None:
    while len(bin_bytes) % 4 != 0:
        bin_bytes.append(0)
    gltf_json = {
        "asset": {"version": "2.0", "generator": "SKY DOMINANCE Parametric Aeronautical GLB Pipeline v2.0"},
        "scene": 0,
        "scenes": [{"name": "AircraftScene", "nodes": [0]}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_bytes)}],
    }
    if animations:
        gltf_json["animations"] = animations
    json_bytes = bytearray(json.dumps(gltf_json, separators=(",", ":")).encode("utf-8"))
    while len(json_bytes) % 4 != 0:
        json_bytes.append(0x20)
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_bytes), 0x004E4942))
        f.write(bin_bytes)


def export_aircraft_glb(ac_id: str, quality_scale: float = 1.6) -> Tuple[str, int]:
    bp = get_aircraft_blueprint(ac_id)
    out_path = os.path.join(OUT_DIR, f"{ac_id}.glb")
    uv_proj = (bp["half_span"], bp["nose_z"], bp["tail_z"])
    tint = bp["tint"]

    materials = [
        {"name": "airframe_primary", "pbrMetallicRoughness": {"baseColorFactor": [0.95, 0.96, 0.98, 1.0], "metallicFactor": 0.62, "roughnessFactor": 0.40}},
        {"name": "airframe_secondary", "pbrMetallicRoughness": {"baseColorFactor": [0.42, 0.46, 0.52, 1.0], "metallicFactor": 0.60, "roughnessFactor": 0.44}},
        {"name": "engine_metal", "pbrMetallicRoughness": {"baseColorFactor": [0.24, 0.23, 0.25, 1.0], "metallicFactor": 0.92, "roughnessFactor": 0.28}},
        {"name": "dark_cavity", "pbrMetallicRoughness": {"baseColorFactor": [0.06, 0.07, 0.09, 1.0], "metallicFactor": 0.20, "roughnessFactor": 0.82}},
        {"name": "canopy_glass", "alphaMode": "BLEND", "pbrMetallicRoughness": {"baseColorFactor": list(tint), "metallicFactor": 0.28, "roughnessFactor": 0.05}},
        {"name": "tire_rubber", "pbrMetallicRoughness": {"baseColorFactor": [0.08, 0.09, 0.10, 1.0], "metallicFactor": 0.02, "roughnessFactor": 0.88}},
        {"name": "cockpit_hud", "alphaMode": "BLEND", "emissiveFactor": [0.15, 0.95, 0.48], "pbrMetallicRoughness": {"baseColorFactor": [0.20, 0.95, 0.55, 0.48], "metallicFactor": 0.1, "roughnessFactor": 0.1}},
        {"name": "engine_core_glow", "emissiveFactor": [1.9, 0.78, 0.24], "pbrMetallicRoughness": {"baseColorFactor": [0.95, 0.45, 0.15, 1.0], "metallicFactor": 0.3, "roughnessFactor": 0.4}},
        {"name": "nav_red", "emissiveFactor": [2.2, 0.15, 0.12], "pbrMetallicRoughness": {"baseColorFactor": [0.9, 0.1, 0.1, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.2}},
        {"name": "nav_green", "emissiveFactor": [0.15, 2.2, 0.35], "pbrMetallicRoughness": {"baseColorFactor": [0.1, 0.9, 0.25, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.2}},
        {"name": "nav_white", "emissiveFactor": [2.4, 2.4, 2.4], "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.2}},
    ]

    bin_bytes = bytearray()
    buffer_views: List[dict] = []
    accessors: List[dict] = []
    meshes: List[dict] = []
    nodes: List[dict] = [{"name": ac_id, "children": []}]

    def append_bytes(data: bytes, target: int | None = None) -> int:
        while len(bin_bytes) % 4 != 0:
            bin_bytes.append(0)
        offset = len(bin_bytes)
        bin_bytes.extend(data)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        buffer_views.append(bv)
        return len(buffer_views) - 1

    def add_mesh_primitives(name: str, bufs: List[MeshBuffer]) -> int:
        prims = []
        for b in bufs:
            if not b.positions or not b.indices:
                continue
            pos_flat = bytearray()
            min_v, max_v = [1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]
            for p in b.positions:
                pos_flat.extend(struct.pack("<fff", *p))
                for k in range(3):
                    min_v[k] = min(min_v[k], p[k])
                    max_v[k] = max(max_v[k], p[k])
            norm_flat = bytearray()
            for n in b.normals:
                norm_flat.extend(struct.pack("<fff", *n))
            uv_flat = bytearray()
            for uv in b.uvs:
                uv_flat.extend(struct.pack("<ff", *uv))
            idx_flat = bytearray()
            for idx in b.indices:
                idx_flat.extend(struct.pack("<I", idx))

            bv_pos = append_bytes(bytes(pos_flat), 34962)
            bv_norm = append_bytes(bytes(norm_flat), 34962)
            bv_uv = append_bytes(bytes(uv_flat), 34962)
            bv_idx = append_bytes(bytes(idx_flat), 34963)

            acc_pos = len(accessors)
            accessors.append({"bufferView": bv_pos, "componentType": 5126, "count": len(b.positions), "type": "VEC3", "min": min_v, "max": max_v})
            acc_norm = len(accessors)
            accessors.append({"bufferView": bv_norm, "componentType": 5126, "count": len(b.normals), "type": "VEC3"})
            acc_uv = len(accessors)
            accessors.append({"bufferView": bv_uv, "componentType": 5126, "count": len(b.uvs), "type": "VEC2"})
            acc_idx = len(accessors)
            accessors.append({"bufferView": bv_idx, "componentType": 5125, "count": len(b.indices), "type": "SCALAR"})
            prims.append({"attributes": {"POSITION": acc_pos, "NORMAL": acc_norm, "TEXCOORD_0": acc_uv}, "indices": acc_idx, "material": b.material_index})
        meshes.append({"name": name, "primitives": prims})
        return len(meshes) - 1

    def build_lod_parts(lod_name: str, f_st: int, f_rad: int, w_sub: int, w_ch: int, g_seg: int) -> Tuple[int, dict, int]:
        lod_node_idx = len(nodes)
        lod_children: List[int] = []
        nodes.append({"name": lod_name, "children": lod_children})
        node_map: Dict[str, int] = {}
        tri_total = 0

        def add_part(part_name: str, bufs: List[MeshBuffer], translation: Vec3 = (0.0, 0.0, 0.0)) -> int:
            nonlocal tri_total
            for b in bufs:
                tri_total += len(b.indices) // 3
            m_idx = add_mesh_primitives(f"{lod_name}_{part_name}", bufs)
            n_idx = len(nodes)
            node_dict: dict = {"name": part_name, "mesh": m_idx}
            if translation != (0.0, 0.0, 0.0):
                node_dict["translation"] = list(translation)
            nodes.append(node_dict)
            lod_children.append(n_idx)
            node_map[part_name] = n_idx
            return n_idx

        fuse_bufs = build_fuselage_part(bp, f_st, f_rad)
        if bp["htail_stations"]:
            fuse_bufs.append(build_lofted_wing(-1.0, bp["htail_stations"], max(2, w_sub // 2), max(12, w_ch // 2), uv_proj, mat_idx=0))
            fuse_bufs.append(build_lofted_wing(1.0, bp["htail_stations"], max(2, w_sub // 2), max(12, w_ch // 2), uv_proj, mat_idx=0))
        if bp.get("canard") and bp.get("canard_stations"):
            fuse_bufs.append(build_lofted_wing(-1.0, bp["canard_stations"], max(2, w_sub // 2), max(12, w_ch // 2), uv_proj, mat_idx=0))
            fuse_bufs.append(build_lofted_wing(1.0, bp["canard_stations"], max(2, w_sub // 2), max(12, w_ch // 2), uv_proj, mat_idx=0))
        add_part("fuselage", merge_buffers(fuse_bufs))

        add_part("wing_left", [build_lofted_wing(-1.0, bp["wing_stations"], w_sub, w_ch, uv_proj, mat_idx=0)])
        add_part("wing_right", [build_lofted_wing(1.0, bp["wing_stations"], w_sub, w_ch, uv_proj, mat_idx=0)])

        if bp["twin_tail"]:
            add_part("tail_left", [build_lofted_wing(-1.0, bp["tail_stations"], max(2, w_sub // 2), max(12, w_ch // 2), uv_proj, vertical=True, cant_rad=bp["tail_cant"], mat_idx=0)])
            add_part("tail_right", [build_lofted_wing(1.0, bp["tail_stations"], max(2, w_sub // 2), max(12, w_ch // 2), uv_proj, vertical=True, cant_rad=bp["tail_cant"], mat_idx=0)])
        else:
            add_part("tail_left", [build_lofted_wing(1.0, bp["tail_stations"], max(2, w_sub // 2), max(12, w_ch // 2), uv_proj, vertical=True, cant_rad=0.0, mat_idx=0)])
            ventral = [(-0.42, -0.35, bp["tail_z"] - 1.2, 1.35, 0.06), (-0.52, -0.68, bp["tail_z"] - 0.6, 0.85, 0.04)]
            add_part("tail_right", [build_lofted_wing(-1.0, ventral, 1, 10, uv_proj, vertical=True, cant_rad=0.2, mat_idx=0)])

        can_hinge_z = bp["canopy_z"][1]
        can_bufs = build_canopy_part(bp, max(8, f_st // 5), max(8, f_rad // 3))
        for b in can_bufs:
            b.positions = [(p[0], p[1] - bp["canopy_y"], p[2] - can_hinge_z) for p in b.positions]
        add_part("canopy", can_bufs, translation=(0.0, bp["canopy_y"], can_hinge_z))
        add_part("cockpit", build_cockpit_part(bp))

        gy = bp["gear_y"]
        nose_z = bp["nose_z"] * 0.62
        main_z = bp["tail_z"] * 0.16
        main_x = max(1.05, bp["width_scale"] * 1.35)
        add_part("landing_gear_front", build_landing_gear_part(gy, True, bp["dual_nose_wheel"], g_seg), translation=(0.0, -0.32, nose_z))
        add_part("landing_gear_left", build_landing_gear_part(gy, False, False, g_seg), translation=(-main_x, -0.28, main_z))
        add_part("landing_gear_right", build_landing_gear_part(gy, False, False, g_seg), translation=(main_x, -0.28, main_z))

        add_part("control_surface_left", build_control_surface_part(-1.0, bp, max(2, w_sub // 2)))
        add_part("control_surface_right", build_control_surface_part(1.0, bp, max(2, w_sub // 2)))

        sep = bp["engine_sep"]
        if bp["twin_engine"]:
            add_part("engine_left", build_engine_nozzle_part(bp, g_seg + 4), translation=(-sep, 0.0, 0.0))
            add_part("engine_right", build_engine_nozzle_part(bp, g_seg + 4), translation=(sep, 0.0, 0.0))
        else:
            add_part("engine_left", build_engine_nozzle_part(bp, g_seg + 6))
            add_part("engine_right", build_engine_nozzle_part(bp, g_seg + 6))

        add_part("navigation_lights", build_nav_lights_part(bp))
        return lod_node_idx, node_map, tri_total

    s_mul = quality_scale
    lod0_idx, lod0_map, lod0_tris = build_lod_parts("LOD0", int(84 * s_mul), int(48 * s_mul), int(14 * s_mul), int(38 * s_mul), 16)
    lod1_idx, _, _ = build_lod_parts("LOD1", 48, 28, 8, 24, 12)
    lod2_idx, _, _ = build_lod_parts("LOD2", 28, 16, 4, 14, 8)
    lod3_idx, _, _ = build_lod_parts("LOD3", 16, 10, 2, 10, 6)
    col_mesh_idx = add_mesh_primitives("collision_mesh", build_collision_mesh(bp))
    col_node_idx = len(nodes)
    nodes.append({"name": "collision_mesh", "mesh": col_mesh_idx})
    nodes[0]["children"] = [lod0_idx, lod1_idx, lod2_idx, lod3_idx, col_node_idx]

    def add_quat_track(times: List[float], quats: List[Tuple[float, float, float, float]]) -> Tuple[int, int]:
        t_bytes = struct.pack(f"<{len(times)}f", *times)
        q_bytes = bytearray()
        for q in quats:
            q_bytes.extend(struct.pack("<ffff", *q))
        bv_t = append_bytes(t_bytes)
        bv_q = append_bytes(bytes(q_bytes))
        acc_t = len(accessors)
        accessors.append({"bufferView": bv_t, "componentType": 5126, "count": len(times), "type": "SCALAR", "min": [min(times)], "max": [max(times)]})
        acc_q = len(accessors)
        accessors.append({"bufferView": bv_q, "componentType": 5126, "count": len(quats), "type": "VEC4"})
        return acc_t, acc_q

    def rx_quat(deg: float) -> Tuple[float, float, float, float]:
        rad = math.radians(deg) * 0.5
        return (math.sin(rad), 0.0, 0.0, math.cos(rad))

    t_ext, q_ext = add_quat_track([0.0, 1.2], [rx_quat(92.0), rx_quat(0.0)])
    t_ret, q_ret = add_quat_track([0.0, 1.2], [rx_quat(0.0), rx_quat(92.0)])
    t_can_o, q_can_o = add_quat_track([0.0, 1.4], [rx_quat(0.0), rx_quat(-36.0)])
    t_can_c, q_can_c = add_quat_track([0.0, 1.4], [rx_quat(-36.0), rx_quat(0.0)])
    t_cs, q_cs = add_quat_track([0.0, 0.5, 1.0], [rx_quat(-12.0), rx_quat(12.0), rx_quat(-12.0)])

    animations = [
        {"name": "landing_gear_extend", "samplers": [{"input": t_ext, "interpolation": "LINEAR", "output": q_ext}], "channels": [{"sampler": 0, "target": {"node": lod0_map["landing_gear_front"], "path": "rotation"}}, {"sampler": 0, "target": {"node": lod0_map["landing_gear_left"], "path": "rotation"}}, {"sampler": 0, "target": {"node": lod0_map["landing_gear_right"], "path": "rotation"}}]},
        {"name": "landing_gear_retract", "samplers": [{"input": t_ret, "interpolation": "LINEAR", "output": q_ret}], "channels": [{"sampler": 0, "target": {"node": lod0_map["landing_gear_front"], "path": "rotation"}}, {"sampler": 0, "target": {"node": lod0_map["landing_gear_left"], "path": "rotation"}}, {"sampler": 0, "target": {"node": lod0_map["landing_gear_right"], "path": "rotation"}}]},
        {"name": "canopy_open", "samplers": [{"input": t_can_o, "interpolation": "LINEAR", "output": q_can_o}], "channels": [{"sampler": 0, "target": {"node": lod0_map["canopy"], "path": "rotation"}}]},
        {"name": "canopy_close", "samplers": [{"input": t_can_c, "interpolation": "LINEAR", "output": q_can_c}], "channels": [{"sampler": 0, "target": {"node": lod0_map["canopy"], "path": "rotation"}}]},
        {"name": "control_surface_animation", "samplers": [{"input": t_cs, "interpolation": "LINEAR", "output": q_cs}], "channels": [{"sampler": 0, "target": {"node": lod0_map["control_surface_left"], "path": "rotation"}}, {"sampler": 0, "target": {"node": lod0_map["control_surface_right"], "path": "rotation"}}]},
    ]

    pack_glb(nodes, meshes, materials, accessors, buffer_views, animations, bin_bytes, out_path)
    return out_path, lod0_tris


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--scale", type=float, default=1.6)
    args = parser.parse_args()
    for ac_id in ["f22", "rafale", "su57", "f35", "tejas", "su30mki"]:
        path, tris = export_aircraft_glb(ac_id, args.scale)
        print(f"[GLB v2] {ac_id:8s} -> {path} (LOD0={tris:,} tris, {os.path.getsize(path)//1024} KB)")


if __name__ == "__main__":
    main()
