#!/usr/bin/env python3
"""
SKY DOMINANCE - Modular Hangar & Ground Props glTF 2.0 (.glb) Generator
Builds a detailed military aviation hangar GLB with architectural steel arches,
bay walls, sliding blast doors, overhead light banks, concrete floor markings,
ground service cart, boarding ladder, tool cabinets, and cargo crates.
"""

import os
import struct
from typing import List, Tuple
from build_aircraft_glb import MeshBuffer, build_cylinder_or_cone, merge_buffers, pack_glb

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
HANGAR_OUT = os.path.join(ROOT_DIR, "public", "assets", "models", "hangar", "hangar.glb")


def add_box(
    buf: MeshBuffer, cx: float, cy: float, cz: float, wx: float, wy: float, wz: float
) -> None:
    hx, hy, hz = wx * 0.5, wy * 0.5, wz * 0.5
    x0, x1 = cx - hx, cx + hx
    y0, y1 = cy - hy, cy + hy
    z0, z1 = cz - hz, cz + hz
    # Front (+Z), Back (-Z), Left (-X), Right (+X), Top (+Y), Bottom (-Y)
    buf.add_quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))
    buf.add_quad((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0))
    buf.add_quad((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0))
    buf.add_quad((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1))
    buf.add_quad((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0))
    buf.add_quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1))


def build_hangar_glb() -> None:
    materials = [
        {
            "name": "hangar_concrete_floor",
            "pbrMetallicRoughness": {"baseColorFactor": [0.16, 0.18, 0.21, 1.0], "metallicFactor": 0.12, "roughnessFactor": 0.42},
        },
        {
            "name": "hangar_steel_wall",
            "pbrMetallicRoughness": {"baseColorFactor": [0.14, 0.17, 0.22, 1.0], "metallicFactor": 0.65, "roughnessFactor": 0.52},
        },
        {
            "name": "hangar_truss_beam",
            "pbrMetallicRoughness": {"baseColorFactor": [0.22, 0.26, 0.31, 1.0], "metallicFactor": 0.78, "roughnessFactor": 0.38},
        },
        {
            "name": "hangar_light_emissive",
            "emissiveFactor": [2.2, 2.5, 2.9],
            "pbrMetallicRoughness": {"baseColorFactor": [0.95, 0.98, 1.0, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.1},
        },
        {
            "name": "hangar_safety_yellow",
            "pbrMetallicRoughness": {"baseColorFactor": [0.85, 0.62, 0.12, 1.0], "metallicFactor": 0.15, "roughnessFactor": 0.48},
        },
        {
            "name": "equipment_blue_steel",
            "pbrMetallicRoughness": {"baseColorFactor": [0.16, 0.28, 0.44, 1.0], "metallicFactor": 0.55, "roughnessFactor": 0.42},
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

    def add_node_mesh(name: str, bufs: List[MeshBuffer]) -> None:
        merged = merge_buffers(bufs)
        prims = []
        for b in merged:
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

    # 1. Floor + Taxiway Markings
    floor = MeshBuffer(0)
    add_box(floor, 0.0, -0.25, 0.0, 56.0, 0.5, 64.0)
    markings = MeshBuffer(4)
    add_box(markings, 0.0, 0.015, 0.0, 0.35, 0.02, 54.0)
    add_box(markings, -11.5, 0.015, 0.0, 0.18, 0.02, 30.0)
    add_box(markings, 11.5, 0.015, 0.0, 0.18, 0.02, 30.0)
    add_node_mesh("hangar_floor", [floor, markings])

    # 2. Walls, Ceiling & Ribbed Industrial Structural Beams
    walls = MeshBuffer(1)
    add_box(walls, -27.5, 9.0, 0.0, 1.0, 18.0, 64.0)
    add_box(walls, 27.5, 9.0, 0.0, 1.0, 18.0, 64.0)
    add_box(walls, 0.0, 9.0, 31.5, 56.0, 18.0, 1.0)
    add_box(walls, 0.0, 18.2, 0.0, 56.0, 0.8, 64.0)

    trusses = MeshBuffer(2)
    lights = MeshBuffer(3)
    for z in (-24.0, -14.4, -4.8, 4.8, 14.4, 24.0):
        # Vertical columns
        add_box(trusses, -26.2, 9.0, z, 1.1, 18.0, 1.1)
        add_box(trusses, 26.2, 9.0, z, 1.1, 18.0, 1.1)
        # Ceiling girder
        add_box(trusses, 0.0, 17.1, z, 52.0, 1.2, 0.9)
        # Ventilation duct run
        add_box(trusses, -18.0, 15.8, z, 1.4, 0.8, 9.6)
        add_box(trusses, 18.0, 15.8, z, 1.4, 0.8, 9.6)
        # Overhead LED strip fixture
        add_box(lights, -6.5, 16.3, z, 4.8, 0.16, 0.45)
        add_box(lights, 6.5, 16.3, z, 4.8, 0.16, 0.45)

    add_node_mesh("hangar_structure", [walls, trusses, lights])

    # 3. Massive Partially Open Front Hangar Blast Doors (revealing night/twilight outside)
    doors = MeshBuffer(1)
    add_box(doors, -18.5, 8.8, -31.2, 18.0, 17.6, 1.1)
    add_box(doors, 18.5, 8.8, -31.2, 18.0, 17.6, 1.1)
    add_node_mesh("hangar_doors", [doors])

    # 4. Ground Support Props (GPU Power Unit, Maintenance Ladder, Tool Cabinets, Crates, Wheel Chocks)
    props_list: List[MeshBuffer] = []
    equip = MeshBuffer(5)
    yellow = MeshBuffer(4)
    steel = MeshBuffer(2)
    # GPU Power Cart (port side)
    add_box(equip, -11.8, 0.72, -5.5, 1.35, 1.05, 2.4)
    add_box(yellow, -11.8, 1.28, -5.5, 1.38, 0.12, 2.42)
    # Boarding Ladder (starboard cockpit access)
    add_box(yellow, 6.2, 1.0, -3.5, 0.9, 2.0, 2.1)
    # Tool Cabinets & Storage Crates along back bays
    add_box(equip, -17.5, 0.85, 10.5, 2.6, 1.7, 1.1)
    add_box(steel, -13.2, 0.7, 11.8, 1.8, 1.4, 1.4)
    add_box(equip, 16.5, 0.85, 9.5, 2.8, 1.7, 1.2)
    add_box(yellow, 12.4, 0.55, 11.5, 1.6, 1.1, 1.6)
    # Wheel Chocks near landing gear tracks
    add_box(yellow, 0.0, 0.12, -5.5, 0.55, 0.24, 0.35)
    props_list.extend([equip, yellow, steel])
    # Cart wheels
    for wz in (-6.3, -4.7):
        props_list.append(build_cylinder_or_cone((-12.55, 0.28, wz), (-12.4, 0.28, wz), 0.28, 0.28, 12, 2))
        props_list.append(build_cylinder_or_cone((-11.2, 0.28, wz), (-11.05, 0.28, wz), 0.28, 0.28, 12, 2))
    add_node_mesh("hangar_equipment", props_list)

    pack_glb(nodes, meshes, materials, accessors, buffer_views, [], bin_bytes, HANGAR_OUT)
    print(f"[GLB] hangar   -> {HANGAR_OUT} ({os.path.getsize(HANGAR_OUT)//1024} KB)")


if __name__ == "__main__":
    build_hangar_glb()
