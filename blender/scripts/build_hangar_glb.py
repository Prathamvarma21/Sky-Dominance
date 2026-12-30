#!/usr/bin/env python3
"""
SKY DOMINANCE - High-Detail Modular Hangar & Ground Props glTF 2.0 (.glb) Generator
Builds a richly detailed military aviation hangar GLB with:
  - World-scale UV mapping (no stretched textures across large bays)
  - Segmented concrete bay floor, recessed drainage grates & tie-down rings
  - I-beam structural columns, arched Warren-truss roof girders with diagonal cross-bracing
  - Corrugated exterior wall cladding ribs, mezzanine catwalks & safety railings
  - Overhead yellow bridge crane gantry with trolley carriage & hoist assembly
  - Ribbed armored sliding blast doors with overhead guide tracks & rollers
  - Suspended high-bay floodlight housings, emissive LED light banks & bay uplights
  - Detailed GPU cart (spoked wheels, tow bar, louvers, control panel, exhaust stack),
    stepped boarding maintenance stairs with handrails, nitrogen cart, multi-drawer
    tool cabinets, ribbed cargo crates, and triangular rubber wheel chocks.
"""

import math
import os
import struct
from typing import List, Tuple
from build_aircraft_glb import MeshBuffer, build_cylinder_or_cone, merge_buffers, pack_glb

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
HANGAR_OUT = os.path.join(ROOT_DIR, "public", "assets", "models", "hangar", "hangar.glb")

Vec3 = Tuple[float, float, float]


def add_box(
    buf: MeshBuffer,
    cx: float,
    cy: float,
    cz: float,
    wx: float,
    wy: float,
    wz: float,
    uv_scale: float = 0.25,
) -> None:
    hx, hy, hz = wx * 0.5, wy * 0.5, wz * 0.5
    x0, x1 = cx - hx, cx + hx
    y0, y1 = cy - hy, cy + hy
    z0, z1 = cz - hz, cz + hz

    uw = max(0.25, wx * uv_scale)
    uh = max(0.25, wy * uv_scale)
    ud = max(0.25, wz * uv_scale)

    # Front (+Z), Back (-Z), Left (-X), Right (+X), Top (+Y), Bottom (-Y)
    buf.add_quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), (0, 0), (uw, 0), (uw, uh), (0, uh))
    buf.add_quad((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (0, 0), (uw, 0), (uw, uh), (0, uh))
    buf.add_quad((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), (0, 0), (ud, 0), (ud, uh), (0, uh))
    buf.add_quad((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (0, 0), (ud, 0), (ud, uh), (0, uh))
    buf.add_quad((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0), (0, 0), (uw, 0), (uw, ud), (0, ud))
    buf.add_quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), (0, 0), (uw, 0), (uw, ud), (0, ud))


def add_beam_between(
    buf: MeshBuffer, p0: Vec3, p1: Vec3, width: float, height: float, uv_scale: float = 0.25
) -> None:
    """Adds a rectangular steel strut between two arbitrary 3D points."""
    dx, dy, dz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
    length = math.sqrt(dx * dx + dy * dy + dz * dz)
    if length < 1e-4:
        return
    ax = (dx / length, dy / length, dz / length)
    ref = (0.0, 1.0, 0.0) if abs(ax[1]) < 0.92 else (0.0, 0.0, 1.0)
    # Cross product for orthonormal basis
    tx = ax[1] * ref[2] - ax[2] * ref[1]
    ty = ax[2] * ref[0] - ax[0] * ref[2]
    tz = ax[0] * ref[1] - ax[1] * ref[0]
    tl = math.sqrt(tx * tx + ty * ty + tz * tz)
    t = (tx / tl, ty / tl, tz / tl)
    b = (
        ax[1] * t[2] - ax[2] * t[1],
        ax[2] * t[0] - ax[0] * t[2],
        ax[0] * t[1] - ax[1] * t[0],
    )
    hw, hh = width * 0.5, height * 0.5

    def _pt(base: Vec3, u: float, v: float) -> Vec3:
        return (
            base[0] + t[0] * u + b[0] * v,
            base[1] + t[1] * u + b[1] * v,
            base[2] + t[2] * u + b[2] * v,
        )

    a0, a1, a2, a3 = _pt(p0, -hw, -hh), _pt(p0, hw, -hh), _pt(p0, hw, hh), _pt(p0, -hw, hh)
    b0, b1, b2, b3 = _pt(p1, -hw, -hh), _pt(p1, hw, -hh), _pt(p1, hw, hh), _pt(p1, -hw, hh)
    ul = max(0.2, length * uv_scale)
    uw = max(0.15, width * uv_scale)
    buf.add_quad(a0, a1, b1, b0, (0, 0), (uw, 0), (uw, ul), (0, ul))
    buf.add_quad(a1, a2, b2, b1, (0, 0), (uw, 0), (uw, ul), (0, ul))
    buf.add_quad(a2, a3, b3, b2, (0, 0), (uw, 0), (uw, ul), (0, ul))
    buf.add_quad(a3, a0, b0, b3, (0, 0), (uw, 0), (uw, ul), (0, ul))


def add_wedge(buf: MeshBuffer, cx: float, cy: float, cz: float, wx: float, wy: float, wz: float) -> None:
    """Triangular prism wheel chock oriented along Z."""
    hx, hz = wx * 0.5, wz * 0.5
    x0, x1 = cx - hx, cx + hx
    y0, y1 = cy, cy + wy
    z0, z1 = cz - hz, cz + hz
    # Bottom
    buf.add_quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1))
    # Sloped faces
    buf.add_quad((x0, y0, z1), (x1, y0, z1), (x1, y1, cz), (x0, y1, cz))
    buf.add_quad((x1, y0, z0), (x0, y0, z0), (x0, y1, cz), (x1, y1, cz))
    # End triangles as degenerate quads
    buf.add_quad((x0, y0, z0), (x0, y0, z1), (x0, y1, cz), (x0, y1, cz))
    buf.add_quad((x1, y0, z1), (x1, y0, z0), (x1, y1, cz), (x1, y1, cz))


def add_i_column(buf: MeshBuffer, x: float, z: float, height: float, w: float = 1.15, d: float = 1.25) -> None:
    # Concrete plinth base
    add_box(buf, x, 0.35, z, w * 1.45, 0.7, d * 1.45)
    # Web + two flanges
    add_box(buf, x, height * 0.5, z, w * 0.24, height, d * 0.85)
    add_box(buf, x - w * 0.42, height * 0.5, z, w * 0.18, height, d)
    add_box(buf, x + w * 0.42, height * 0.5, z, w * 0.18, height, d)


def build_hangar_glb() -> None:
    # Material indices:
    # 0: hangar_concrete_floor
    # 1: hangar_steel_wall
    # 2: hangar_truss_beam
    # 3: hangar_light_emissive
    # 4: hangar_safety_yellow
    # 5: equipment_blue_steel
    # 6: hangar_dark_rubber
    # 7: hangar_amber_beacon
    materials = [
        {
            "name": "hangar_concrete_floor",
            "pbrMetallicRoughness": {"baseColorFactor": [0.76, 0.78, 0.80, 1.0], "metallicFactor": 0.04, "roughnessFactor": 0.68},
        },
        {
            "name": "hangar_steel_wall",
            "pbrMetallicRoughness": {"baseColorFactor": [0.68, 0.72, 0.76, 1.0], "metallicFactor": 0.68, "roughnessFactor": 0.52},
        },
        {
            "name": "hangar_truss_beam",
            "pbrMetallicRoughness": {"baseColorFactor": [0.58, 0.62, 0.68, 1.0], "metallicFactor": 0.78, "roughnessFactor": 0.40},
        },
        {
            "name": "hangar_light_emissive",
            "emissiveFactor": [1.0, 0.98, 0.94],
            "extensions": {"KHR_materials_emissive_strength": {"emissiveStrength": 3.4}},
            "pbrMetallicRoughness": {"baseColorFactor": [0.98, 0.99, 1.0, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.12},
        },
        {
            "name": "hangar_safety_yellow",
            "pbrMetallicRoughness": {"baseColorFactor": [0.88, 0.64, 0.14, 1.0], "metallicFactor": 0.22, "roughnessFactor": 0.46},
        },
        {
            "name": "equipment_blue_steel",
            "pbrMetallicRoughness": {"baseColorFactor": [0.22, 0.34, 0.48, 1.0], "metallicFactor": 0.62, "roughnessFactor": 0.40},
        },
        {
            "name": "hangar_dark_rubber",
            "pbrMetallicRoughness": {"baseColorFactor": [0.10, 0.11, 0.12, 1.0], "metallicFactor": 0.05, "roughnessFactor": 0.86},
        },
        {
            "name": "hangar_amber_beacon",
            "emissiveFactor": [1.0, 0.62, 0.16],
            "extensions": {"KHR_materials_emissive_strength": {"emissiveStrength": 2.8}},
            "pbrMetallicRoughness": {"baseColorFactor": [0.96, 0.62, 0.18, 1.0], "metallicFactor": 0.1, "roughnessFactor": 0.2},
        },
    ]

    bin_bytes = bytearray()
    buffer_views: List[dict] = []
    accessors: List[dict] = []
    meshes: List[dict] = []
    nodes: List[dict] = [{"name": "hangar_root", "children": []}]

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

    def add_node_mesh(name: str, bufs: List[MeshBuffer]) -> int:
        merged = merge_buffers(bufs)
        prims = []
        tri_total = 0
        for b in merged:
            tri_total += len(b.indices) // 3
            pos_flat = bytearray()
            min_v = [1e9, 1e9, 1e9]
            max_v = [-1e9, -1e9, -1e9]
            for p in b.positions:
                pos_flat.extend(struct.pack("<fff", p[0], p[1], p[2]))
                for k in range(3):
                    min_v[k] = min(min_v[k], p[k])
                    max_v[k] = max(max_v[k], p[k])
            norm_flat = bytearray()
            for n in b.normals:
                norm_flat.extend(struct.pack("<fff", n[0], n[1], n[2]))
            uv_flat = bytearray()
            for uv in b.uvs:
                uv_flat.extend(struct.pack("<ff", uv[0], uv[1]))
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
        m_idx = len(meshes) - 1
        n_idx = len(nodes)
        nodes.append({"name": name, "mesh": m_idx})
        nodes[0]["children"].append(n_idx)
        return tri_total

    total_tris = 0

    # 1. Segmented Concrete Floor + Drainage Grates + Tie-Down Plates + Safety Striping
    floor = MeshBuffer(0)
    add_box(floor, 0.0, -0.30, 0.0, 62.0, 0.60, 68.0, uv_scale=0.14)
    # Apron ramp threshold outside blast doors
    add_box(floor, 0.0, -0.30, -48.0, 62.0, 0.60, 32.0, uv_scale=0.14)

    grates = MeshBuffer(2)
    # Transverse drainage grate troughs + longitudinal tie-down plates
    for gz in (-29.5, -14.0, 14.0):
        add_box(grates, 0.0, 0.008, gz, 38.0, 0.02, 0.55, uv_scale=0.5)
        for gx in range(-18, 19, 2):
            add_box(grates, float(gx), 0.02, gz, 0.14, 0.015, 0.54, uv_scale=1.0)
    for tx in (-7.5, 7.5):
        for tz in (-10.0, 0.0, 10.0):
            add_box(grates, tx, 0.012, tz, 0.42, 0.02, 0.42, uv_scale=1.0)

    markings = MeshBuffer(4)
    # Centerline taxi stripe & side safety boundaries
    add_box(markings, 0.0, 0.012, -8.0, 0.32, 0.018, 72.0, uv_scale=0.5)
    add_box(markings, -11.5, 0.012, 0.0, 0.20, 0.018, 44.0, uv_scale=0.5)
    add_box(markings, 11.5, 0.012, 0.0, 0.20, 0.018, 44.0, uv_scale=0.5)
    # Nose gear stop bar + hash ticks
    add_box(markings, 0.0, 0.012, -7.8, 3.8, 0.018, 0.22, uv_scale=0.5)
    for sx in (-12.5, 12.5):
        for sz in range(-22, 24, 4):
            add_box(markings, sx, 0.012, float(sz), 0.7, 0.018, 0.25, uv_scale=0.5)
    total_tris += add_node_mesh("hangar_floor", [floor, grates, markings])

    # 2. Corrugated Walls, Pitched Roof, Arched Warren Trusses, Catwalks, Bridge Crane & Floodlights
    walls = MeshBuffer(1)
    # Main side walls & rear bulkhead
    add_box(walls, -28.0, 9.5, 0.0, 1.0, 19.0, 66.0, uv_scale=0.18)
    add_box(walls, 28.0, 9.5, 0.0, 1.0, 19.0, 66.0, uv_scale=0.18)
    add_box(walls, 0.0, 9.5, 32.5, 57.0, 19.0, 1.0, uv_scale=0.18)
    # Pitched angled roof panels
    add_beam_between(walls, (-29.0, 18.6, 0.0), (0.0, 22.8, 0.0), 66.0, 0.6, uv_scale=0.16)
    add_beam_between(walls, (29.0, 18.6, 0.0), (0.0, 22.8, 0.0), 66.0, 0.6, uv_scale=0.16)

    # Interior corrugated acoustic cladding ribs along walls
    for z in range(-28, 30, 3):
        add_box(walls, -27.25, 9.0, float(z), 0.35, 17.5, 0.45, uv_scale=0.3)
        add_box(walls, 27.25, 9.0, float(z), 0.35, 17.5, 0.45, uv_scale=0.3)
    for x in range(-24, 26, 4):
        add_box(walls, float(x), 9.0, 31.75, 0.45, 17.5, 0.35, uv_scale=0.3)

    trusses = MeshBuffer(2)
    lights = MeshBuffer(3)
    crane_yellow = MeshBuffer(4)
    beacons = MeshBuffer(7)

    # Longitudinal crane runway rails & mezzanine catwalks along both walls
    for side in (-1.0, 1.0):
        # Crane rail I-beam at y=14.4
        add_box(trusses, side * 24.6, 14.4, 0.0, 0.75, 0.9, 62.0, uv_scale=0.25)
        add_box(trusses, side * 24.6, 14.9, 0.0, 0.35, 0.18, 62.0, uv_scale=0.25)
        # Side mezzanine catwalk deck + handrail at y=6.8
        add_box(trusses, side * 25.0, 6.8, 2.0, 3.2, 0.24, 52.0, uv_scale=0.3)
        add_box(crane_yellow, side * 23.45, 7.9, 2.0, 0.08, 0.08, 52.0, uv_scale=0.5)
        add_box(crane_yellow, side * 23.45, 7.35, 2.0, 0.06, 0.06, 52.0, uv_scale=0.5)
        for pz in range(-24, 29, 4):
            add_box(crane_yellow, side * 23.45, 7.4, float(pz), 0.08, 1.1, 0.08, uv_scale=0.5)
            # Bracket supporting catwalk
            add_beam_between(trusses, (side * 26.8, 5.2, float(pz)), (side * 23.6, 6.7, float(pz)), 0.18, 0.22)

    bay_zs = [-24.0, -14.4, -4.8, 4.8, 14.4, 24.0]
    for idx, z in enumerate(bay_zs):
        # Heavy I-beam columns
        add_i_column(trusses, -26.4, z, 18.2)
        add_i_column(trusses, 26.4, z, 18.2)

        # Arched Warren roof truss: bottom chord (y=16.6) & pitched top chord (18.6 -> 22.0)
        add_box(trusses, 0.0, 16.6, z, 52.4, 0.55, 0.45, uv_scale=0.3)
        add_beam_between(trusses, (-26.4, 18.3, z), (0.0, 21.8, z), 0.48, 0.55)
        add_beam_between(trusses, (26.4, 18.3, z), (0.0, 21.8, z), 0.48, 0.55)

        # Diagonal Warren web members across span
        xs = [-26.0, -20.8, -15.6, -10.4, -5.2, 0.0, 5.2, 10.4, 15.6, 20.8, 26.0]
        for k in range(len(xs) - 1):
            x_a, x_b = xs[k], xs[k + 1]
            y_top_a = 21.8 - abs(x_a) / 26.4 * 3.5
            y_top_b = 21.8 - abs(x_b) / 26.4 * 3.5
            add_beam_between(trusses, (x_a, 16.6, z), (x_a, y_top_a, z), 0.22, 0.22)
            if k % 2 == 0:
                add_beam_between(trusses, (x_a, 16.6, z), (x_b, y_top_b, z), 0.20, 0.20)
            else:
                add_beam_between(trusses, (x_a, y_top_a, z), (x_b, 16.6, z), 0.20, 0.20)

        # Overhead ventilation duct runs & longitudinal purlins
        add_box(trusses, -16.5, 15.4, z, 1.35, 0.85, 9.6, uv_scale=0.35)
        add_box(trusses, 16.5, 15.4, z, 1.35, 0.85, 9.6, uv_scale=0.35)
        for px in (-18.0, -9.0, 0.0, 9.0, 18.0):
            if idx < len(bay_zs) - 1:
                y_p = 21.4 - abs(px) / 26.4 * 3.4
                add_box(trusses, px, y_p, z + 4.8, 0.22, 0.30, 9.6, uv_scale=0.35)

        # Suspended high-bay floodlight housings + glowing LED strips
        for lx in (-9.5, 0.0, 9.5):
            # Suspension rods + reflector shroud
            add_box(trusses, lx - 1.8, 16.25, z, 0.08, 0.7, 0.08)
            add_box(trusses, lx + 1.8, 16.25, z, 0.08, 0.7, 0.08)
            add_box(trusses, lx, 15.90, z, 4.6, 0.22, 0.72, uv_scale=0.5)
            add_box(lights, lx, 15.75, z, 4.3, 0.08, 0.46, uv_scale=0.5)

        # Wall-mounted bay uplight sconces & amber safety beacons near bay doors
        for side in (-1.0, 1.0):
            add_box(trusses, side * 26.9, 3.8, z, 0.32, 0.55, 0.45)
            add_box(lights, side * 26.7, 3.9, z, 0.12, 0.42, 0.34)
        if z < 0:
            add_box(beacons, -26.4, 4.6, z, 0.28, 0.32, 0.28)
            add_box(beacons, 26.4, 4.6, z, 0.28, 0.32, 0.28)

    # Overhead Yellow Bridge Crane spanning bay at z = 9.2
    add_box(crane_yellow, 0.0, 15.35, 8.7, 49.0, 0.85, 0.55, uv_scale=0.25)
    add_box(crane_yellow, 0.0, 15.35, 9.7, 49.0, 0.85, 0.55, uv_scale=0.25)
    add_box(trusses, -24.3, 15.2, 9.2, 0.9, 0.95, 3.2)
    add_box(trusses, 24.3, 15.2, 9.2, 0.9, 0.95, 3.2)
    # Trolley carriage + hoist cables + hook block
    add_box(crane_yellow, -5.5, 15.95, 9.2, 2.2, 0.55, 1.7)
    add_box(trusses, -5.5, 14.3, 9.2, 0.10, 2.9, 0.10)
    add_box(crane_yellow, -5.5, 12.6, 9.2, 0.58, 0.65, 0.48)

    total_tris += add_node_mesh("hangar_structure", [walls, trusses, lights, crane_yellow, beacons])

    # 3. Massive Ribbed Sliding Blast Doors (Partially Open) + Overhead Track Header
    door_steel = MeshBuffer(1)
    door_rib = MeshBuffer(2)
    door_warn = MeshBuffer(4)
    # Overhead structural door header & track beam
    add_box(door_rib, 0.0, 18.8, -31.8, 57.0, 2.6, 1.8, uv_scale=0.2)
    add_box(door_warn, 0.0, 17.45, -31.6, 56.0, 0.24, 1.9, uv_scale=0.4)
    for side in (-1.0, 1.0):
        cx = side * 20.5
        add_box(door_steel, cx, 8.75, -31.6, 15.5, 17.5, 0.95, uv_scale=0.2)
        # Vertical armored structural ribs
        for rx in (-6.4, -3.2, 0.0, 3.2, 6.4):
            add_box(door_rib, cx + rx, 8.75, -31.05, 0.42, 17.4, 0.35, uv_scale=0.35)
        # Horizontal stiffeners & warning edge stripe
        for ry in (3.0, 8.5, 14.0):
            add_box(door_rib, cx, ry, -31.05, 15.5, 0.38, 0.30, uv_scale=0.35)
        inner_edge_x = cx - side * 7.65
        add_box(door_warn, inner_edge_x, 8.75, -31.55, 0.34, 17.3, 1.05, uv_scale=0.5)
    total_tris += add_node_mesh("hangar_doors", [door_steel, door_rib, door_warn])

    # 4. Detailed Ground Support Equipment (GPU Cart, Boarding Stairs, N2 Cart, Tool Chests, Chocks)
    equip = MeshBuffer(5)
    yellow = MeshBuffer(4)
    steel = MeshBuffer(2)
    rubber = MeshBuffer(6)
    gse_glow = MeshBuffer(3)
    gse_amber = MeshBuffer(7)
    gse_cyls: List[MeshBuffer] = []

    # A. GPU (Ground Power Unit) Cart at port bow (-10.8, -5.8)
    gx, gz = -10.8, -5.8
    add_box(steel, gx, 0.40, gz, 1.45, 0.14, 2.75, uv_scale=0.5)  # Chassis frame
    add_box(equip, gx, 0.94, gz, 1.38, 0.94, 2.45, uv_scale=0.5)  # Generator body
    add_box(yellow, gx, 1.44, gz, 1.42, 0.10, 2.48, uv_scale=0.5)  # Top safety hood
    # Side cooling louver ribs
    for lz in (-0.8, -0.4, 0.0, 0.4, 0.8):
        add_box(steel, gx + 0.71, 0.96, gz + lz, 0.05, 0.56, 0.16)
        add_box(steel, gx - 0.71, 0.96, gz + lz, 0.05, 0.56, 0.16)
    # Control display screen + amber beacon on top
    add_box(gse_glow, gx + 0.70, 1.05, gz - 0.95, 0.05, 0.24, 0.36)
    add_box(gse_amber, gx, 1.56, gz + 0.95, 0.16, 0.16, 0.16)
    # Exhaust pipe + tow bar
    gse_cyls.append(build_cylinder_or_cone((gx - 0.45, 1.46, gz + 0.7), (gx - 0.45, 1.88, gz + 0.75), 0.065, 0.055, 10, 2))
    add_beam_between(steel, (gx - 0.35, 0.38, gz - 1.35), (gx, 0.32, gz - 2.35), 0.07, 0.07)
    add_beam_between(steel, (gx + 0.35, 0.38, gz - 1.35), (gx, 0.32, gz - 2.35), 0.07, 0.07)
    # 4 Rubber tires + steel rims
    for wx in (gx - 0.76, gx + 0.76):
        for wz in (gz - 0.88, gz + 0.88):
            gse_cyls.append(build_cylinder_or_cone((wx - 0.09, 0.28, wz), (wx + 0.09, 0.28, wz), 0.28, 0.28, 14, 6))
            gse_cyls.append(build_cylinder_or_cone((wx - 0.10, 0.28, wz), (wx + 0.10, 0.28, wz), 0.15, 0.15, 10, 2))

    # B. Stepped Aircraft Boarding Maintenance Stairs (starboard cockpit access at x=6.8, z=-3.6)
    sx, sz = 6.8, -3.6
    # Base wheeled frame
    add_box(steel, sx, 0.22, sz, 1.05, 0.10, 2.55, uv_scale=0.5)
    for cx_w in (sx - 0.48, sx + 0.48):
        for cz_w in (sz - 1.1, sz + 1.1):
            gse_cyls.append(build_cylinder_or_cone((cx_w - 0.05, 0.12, cz_w), (cx_w + 0.05, 0.12, cz_w), 0.12, 0.12, 10, 6))
    # 8 Stepped treads + angled side stringers + safety yellow handrails
    n_steps = 8
    for st in range(n_steps):
        frac = st / float(n_steps - 1)
        step_y = 0.38 + frac * 1.92
        step_z = sz + 1.05 - frac * 1.65
        add_box(steel, sx, step_y, step_z, 0.92, 0.06, 0.28, uv_scale=0.6)
    # Top cockpit entry platform with rubber bumper pad
    add_box(steel, sx, 2.34, sz - 0.95, 1.02, 0.08, 0.78, uv_scale=0.6)
    add_box(rubber, sx, 2.38, sz - 1.36, 1.04, 0.14, 0.12)
    # Angled side stringers & yellow handrails
    for side_x in (sx - 0.49, sx + 0.49):
        add_beam_between(yellow, (side_x, 0.38, sz + 1.15), (side_x, 2.34, sz - 0.65), 0.08, 0.14)
        add_beam_between(yellow, (side_x, 1.25, sz + 1.15), (side_x, 3.22, sz - 0.65), 0.05, 0.05)
        add_beam_between(yellow, (side_x, 3.22, sz - 0.65), (side_x, 3.22, sz - 1.32), 0.05, 0.05)
        add_box(yellow, side_x, 0.82, sz + 1.15, 0.05, 0.90, 0.05)
        add_box(yellow, side_x, 2.78, sz - 0.65, 0.05, 0.90, 0.05)
        add_box(yellow, side_x, 2.78, sz - 1.32, 0.05, 0.90, 0.05)

    # C. Nitrogen Bottle Servicing Cart (starboard rear at x=10.5, z=3.5)
    nx, nz = 10.5, 3.5
    add_box(steel, nx, 0.24, nz, 0.95, 0.08, 1.9, uv_scale=0.5)
    for b_off in (-0.42, 0.42):
        gse_cyls.append(build_cylinder_or_cone((nx - 0.22, 0.56, nz + b_off), (nx + 0.22, 0.56, nz + b_off), 0.21, 0.21, 12, 5))
        gse_cyls.append(build_cylinder_or_cone((nx + 0.22, 0.56, nz + b_off), (nx + 0.36, 0.56, nz + b_off), 0.21, 0.06, 12, 4))
    for wz in (nz - 0.72, nz + 0.72):
        gse_cyls.append(build_cylinder_or_cone((nx - 0.54, 0.20, wz), (nx - 0.46, 0.20, wz), 0.20, 0.20, 12, 6))
        gse_cyls.append(build_cylinder_or_cone((nx + 0.46, 0.20, wz), (nx + 0.54, 0.20, wz), 0.20, 0.20, 12, 6))

    # D. Multi-drawer Tool Cabinets & Ribbed Ordnance/Supply Crates along back bays
    for tx, tz in ((-17.5, 11.2), (17.2, 10.5)):
        add_box(equip, tx, 0.85, tz, 2.7, 1.65, 1.05, uv_scale=0.5)
        add_box(steel, tx, 1.71, tz, 2.76, 0.08, 1.10, uv_scale=0.5)
        for dy in (0.35, 0.65, 0.95, 1.25):
            add_box(steel, tx, dy, tz - 0.54, 2.3, 0.18, 0.05)
            add_box(yellow, tx, dy + 0.03, tz - 0.58, 0.9, 0.04, 0.03)

    # Ribbed cargo crates
    for cx_c, cz_c, sz_c in ((-13.6, 12.6, 1.45), (-11.8, 13.8, 1.15), (13.4, 12.4, 1.40)):
        add_box(steel, cx_c, sz_c * 0.5, cz_c, sz_c, sz_c, sz_c, uv_scale=0.45)
        add_box(yellow, cx_c, sz_c * 0.5, cz_c, sz_c + 0.04, 0.14, sz_c + 0.04, uv_scale=0.5)

    # E. Angled Rubber Wheel Chocks near nose & main landing gear tracks
    for ch_x, ch_z in ((0.0, -5.9), (0.0, -4.7), (-2.3, 2.1), (2.3, 2.1)):
        add_wedge(rubber, ch_x, 0.0, ch_z, 0.48, 0.22, 0.34)
        add_box(yellow, ch_x, 0.11, ch_z, 0.50, 0.04, 0.06)

    gse_bufs = [equip, yellow, steel, rubber, gse_glow, gse_amber] + gse_cyls
    total_tris += add_node_mesh("hangar_equipment", gse_bufs)

    pack_glb(nodes, meshes, materials, accessors, buffer_views, [], bin_bytes, HANGAR_OUT)
    print(f"[GLB] hangar   -> {HANGAR_OUT} ({total_tris:,} tris, {os.path.getsize(HANGAR_OUT)//1024} KB)")


if __name__ == "__main__":
    build_hangar_glb()
