#!/usr/bin/env python3
"""
SKY DOMINANCE — Standardized World & Boss GLB Pipeline (Phase 1)
1. Organizes flat Sketchfab GLBs into standardized folders:
   aircraft/, airports/, hangars/, vehicles/, ships/, buildings/, bosses/
2. Converts legacy KHR_materials_pbrSpecularGlossiness (B-17G Flying Fortress)
   to standard glTF 2.0 pbrMetallicRoughness.
3. Optimizes oversized embedded textures (max 1024px) & high-poly background
   meshes (>220K tris) via UV/normal-aware spatial vertex clustering while
   preserving multi-material groups and silhouettes, and repacks dense BIN chunks.
"""

import io
import json
import math
import os
import shutil
import struct
from typing import Any, Dict, List, Optional, Set, Tuple
from PIL import Image

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS_DIR = os.path.join(ROOT_DIR, "public", "assets", "models")

CATEGORY_MAP: Dict[str, Tuple[str, str]] = {
    "aeroplane.glb": ("aircraft", "aeroplane.glb"),
    "atlas_h-400_loadmaster.glb": ("aircraft", "atlas_h400_loadmaster.glb"),
    "c-18a_skylord_military_transport_aircraft.glb": ("aircraft", "c18a_skylord_transport.glb"),
    "sh-60b_seahawk_helicopter.glb": ("aircraft", "seahawk_helicopter.glb"),
    "unmanned_combat_aerial_vehicle.glb": ("aircraft", "ucav_drone.glb"),
    "airport_terminal_1_south_concourse.glb": ("airports", "airport_terminal.glb"),
    "control_tower_san_francisco.glb": ("airports", "control_tower.glb"),
    "runway_centreline_light.glb": ("airports", "runway_light.glb"),
    "military_aircraft_hangar_from_vrlse_afb_-_dk.glb": ("hangars", "military_hangar.glb"),
    "generic_civil_service_vehicles_pack.glb": ("vehicles", "service_vehicles_pack.glb"),
    "various_low-poly_street_lights.glb": ("vehicles", "street_lights.glb"),
    "soviet_aircraft_carrier.glb": ("ships", "aircraft_carrier.glb"),
    "cargo_ship_09.glb": ("ships", "cargo_ship.glb"),
    "coast_guard_03_v2.glb": ("ships", "coast_guard_vessel.glb"),
    "skyscraper_pack.glb": ("buildings", "skyscraper_pack.glb"),
    "residential_buildings_domestic_block.glb": ("buildings", "residential_block.glb"),
    "factory_industrial_installation.glb": ("buildings", "industrial_factory.glb"),
    "bridge.glb": ("buildings", "bridge.glb"),
    "industrial_oil_rig.glb": ("buildings", "oil_rig.glb"),
    "reykjanes_lighthouse.glb": ("buildings", "lighthouse.glb"),
    "telecommunication_tower_low-poly_free.glb": ("buildings", "telecom_tower.glb"),
    "freya.glb": ("buildings", "radar_dish.glb"),
    "1943_boeing_b-17g-60-ve_flying_fortress.glb": ("bosses", "boeing_b17g_flying_fortress.glb"),
}

TARGET_TRIS_CAPS: Dict[str, int] = {
    "cargo_ship.glb": 95000,
    "industrial_factory.glb": 110000,
    "coast_guard_vessel.glb": 110000,
    "atlas_h400_loadmaster.glb": 115000,
    "military_hangar.glb": 120000,
    "residential_block.glb": 110000,
    "aircraft_carrier.glb": 135000,
    "aeroplane.glb": 115000,
}


def pad4(b: bytes) -> bytes:
    rem = len(b) % 4
    return b + (b"\x00" * (4 - rem) if rem else b"")


def parse_glb(path: str) -> Tuple[Dict[str, Any], bytes]:
    with open(path, "rb") as f:
        data = f.read()
    magic, ver, _ = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67 or ver != 2:
        raise ValueError(f"Invalid GLB header in {path}")
    off = 12
    gltf: Optional[Dict[str, Any]] = None
    bin_chunk = b""
    while off < len(data):
        cl, ct = struct.unpack_from("<II", data, off)
        off += 8
        chunk = data[off : off + cl]
        off += cl
        if ct == 0x4E4F534A:
            gltf = json.loads(chunk.decode("utf-8"))
        elif ct == 0x004E4942:
            bin_chunk = chunk
    assert gltf is not None
    return gltf, bin_chunk


def write_glb(path: str, gltf: Dict[str, Any], bin_chunk: bytes) -> None:
    bin_padded = pad4(bin_chunk)
    gltf["buffers"][0]["byteLength"] = len(bin_padded)
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_padded)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_padded), 0x004E4942))
        f.write(bin_padded)


def extract_accessor_slice(gltf: Dict[str, Any], bin_chunk: bytes, acc_idx: int) -> bytes:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    comp_sizes = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
    type_counts = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}
    elem_size = comp_sizes[acc["componentType"]] * type_counts[acc["type"]]
    stride = bv.get("byteStride") or elem_size
    start = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    count = acc["count"]
    if stride == elem_size:
        return bin_chunk[start : start + count * elem_size]
    out = bytearray(count * elem_size)
    for i in range(count):
        s = start + i * stride
        out[i * elem_size : (i + 1) * elem_size] = bin_chunk[s : s + elem_size]
    return bytes(out)


def convert_specgloss_to_mr(gltf: Dict[str, Any], bin_chunk: bytes) -> bytes:
    ext_used = gltf.get("extensionsUsed", [])
    if "KHR_materials_pbrSpecularGlossiness" not in ext_used:
        return bin_chunk

    bvs = gltf["bufferViews"]
    imgs = gltf.get("images", [])
    texs = gltf.get("textures", [])
    extra_bin = bytearray(pad4(bin_chunk))
    mr_tex_cache: Dict[int, int] = {}

    def get_mr_tex(sg_tex_idx: int) -> int:
        if sg_tex_idx in mr_tex_cache:
            return mr_tex_cache[sg_tex_idx]
        img_idx = texs[sg_tex_idx]["source"]
        img_def = imgs[img_idx]
        bv = bvs[img_def["bufferView"]]
        raw = bin_chunk[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
        with Image.open(io.BytesIO(raw)) as im:
            if max(im.size) > 1024:
                im.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
            gloss = im.split()[-1].convert("L") if "A" in im.getbands() else im.convert("L")
            rough = gloss.point(lambda p: max(55, min(228, 255 - p)))
            r_ch = Image.new("L", im.size, 255)
            b_ch = Image.new("L", im.size, 76)
            mr_img = Image.merge("RGB", (r_ch, rough, b_ch))
            buf = io.BytesIO()
            mr_img.save(buf, format="PNG", optimize=True)
            mr_bytes = buf.getvalue()
        bv_idx = len(bvs)
        bvs.append({"buffer": 0, "byteOffset": len(extra_bin), "byteLength": len(mr_bytes)})
        extra_bin.extend(pad4(mr_bytes))
        new_img_idx = len(imgs)
        imgs.append({"mimeType": "image/png", "bufferView": bv_idx})
        new_tex_idx = len(texs)
        entry: Dict[str, Any] = {"source": new_img_idx}
        if texs[sg_tex_idx].get("sampler") is not None:
            entry["sampler"] = texs[sg_tex_idx]["sampler"]
        texs.append(entry)
        mr_tex_cache[sg_tex_idx] = new_tex_idx
        return new_tex_idx

    for m in gltf.get("materials", []):
        ext = m.get("extensions", {})
        sg = ext.pop("KHR_materials_pbrSpecularGlossiness", None)
        if not ext and "extensions" in m:
            del m["extensions"]
        if not sg:
            continue
        df = sg.get("diffuseFactor", [1.0, 1.0, 1.0, 1.0])
        gloss_f = sg.get("glossinessFactor", 0.35)
        rough_f = max(0.08, min(0.88, 1.0 - gloss_f))
        is_glass = m.get("alphaMode") == "BLEND" and "diffuseTexture" not in sg
        pbr: Dict[str, Any] = {"baseColorFactor": df}
        if "diffuseTexture" in sg:
            pbr["baseColorTexture"] = sg["diffuseTexture"]
        if "specularGlossinessTexture" in sg:
            sg_tex = sg["specularGlossinessTexture"]
            mr_idx = get_mr_tex(sg_tex["index"])
            pbr["metallicRoughnessTexture"] = {"index": mr_idx}
            if "texCoord" in sg_tex:
                pbr["metallicRoughnessTexture"]["texCoord"] = sg_tex["texCoord"]
            pbr["metallicFactor"] = 1.0
            pbr["roughnessFactor"] = 1.0
        else:
            pbr["metallicFactor"] = 0.15 if is_glass else 0.42
            pbr["roughnessFactor"] = 0.08 if is_glass else rough_f
        m["pbrMetallicRoughness"] = pbr

    gltf["extensionsUsed"] = [e for e in gltf.get("extensionsUsed", []) if e != "KHR_materials_pbrSpecularGlossiness"]
    gltf["extensionsRequired"] = [e for e in gltf.get("extensionsRequired", []) if e != "KHR_materials_pbrSpecularGlossiness"]
    if not gltf["extensionsUsed"]:
        gltf.pop("extensionsUsed", None)
    if not gltf["extensionsRequired"]:
        gltf.pop("extensionsRequired", None)
    return bytes(extra_bin)


def collect_data_texture_indices(gltf: Dict[str, Any]) -> Set[int]:
    data_imgs: Set[int] = set()
    texs = gltf.get("textures", [])
    def mark(tex_ref: Optional[Dict[str, Any]]) -> None:
        if tex_ref and "index" in tex_ref and tex_ref["index"] < len(texs):
            data_imgs.add(texs[tex_ref["index"]]["source"])
    for m in gltf.get("materials", []):
        mark(m.get("normalTexture"))
        mark(m.get("occlusionTexture"))
        pbr = m.get("pbrMetallicRoughness", {})
        mark(pbr.get("metallicRoughnessTexture"))
    return data_imgs


def decimate_primitive_cluster(
    pos_bytes: bytes,
    norm_bytes: Optional[bytes],
    uv_bytes: Optional[bytes],
    idx_bytes: bytes,
    idx_comp_type: int,
    grid_res: int,
) -> Tuple[bytes, Optional[bytes], Optional[bytes], bytes, int, List[float], List[float]]:
    n_verts = len(pos_bytes) // 12
    pos_list = list(struct.iter_unpack("<fff", pos_bytes))
    norm_list = list(struct.iter_unpack("<fff", norm_bytes)) if norm_bytes else None
    uv_list = list(struct.iter_unpack("<ff", uv_bytes)) if uv_bytes else None

    if idx_comp_type == 5123:
        raw_indices = [x[0] for x in struct.iter_unpack("<H", idx_bytes)]
    elif idx_comp_type == 5121:
        raw_indices = list(idx_bytes)
    else:
        raw_indices = [x[0] for x in struct.iter_unpack("<I", idx_bytes)]

    bmin = [min(p[k] for p in pos_list) for k in range(3)]
    bmax = [max(p[k] for p in pos_list) for k in range(3)]
    span = max(bmax[0] - bmin[0], bmax[1] - bmin[1], bmax[2] - bmin[2], 1e-6)
    cell = span / max(8, grid_res)
    inv_cell = 1.0 / cell

    weld_map: Dict[Tuple[int, ...], int] = {}
    remap = [0] * n_verts
    out_pos: List[Tuple[float, float, float]] = []
    out_norm: List[Tuple[float, float, float]] = []
    out_uv: List[Tuple[float, float]] = []

    for vi, p in enumerate(pos_list):
        gx = int(math.floor((p[0] - bmin[0]) * inv_cell))
        gy = int(math.floor((p[1] - bmin[1]) * inv_cell))
        gz = int(math.floor((p[2] - bmin[2]) * inv_cell))
        if norm_list:
            nm = norm_list[vi]
            nxq = int(round(nm[0] * 2.0))
            nyq = int(round(nm[1] * 2.0))
            nzq = int(round(nm[2] * 2.0))
        else:
            nxq = nyq = nzq = 0
        if uv_list:
            uv = uv_list[vi]
            uq = int(round((uv[0] % 1.0) * 24.0))
            vq = int(round((uv[1] % 1.0) * 24.0))
        else:
            uq = vq = 0
        key = (gx, gy, gz, nxq, nyq, nzq, uq, vq)
        nid = weld_map.get(key)
        if nid is None:
            nid = len(out_pos)
            weld_map[key] = nid
            out_pos.append(p)
            if norm_list:
                out_norm.append(norm_list[vi])
            if uv_list:
                out_uv.append(uv_list[vi])
        remap[vi] = nid

    out_idx: List[int] = []
    for i in range(0, len(raw_indices) - 2, 3):
        a = remap[raw_indices[i]]
        b = remap[raw_indices[i + 1]]
        c = remap[raw_indices[i + 2]]
        if a != b and b != c and a != c:
            out_idx.extend((a, b, c))

    # Fallback cleanly to original if degenerate collapse removed all faces
    if not out_idx:
        out_pos = pos_list
        out_norm = norm_list or []
        out_uv = uv_list or []
        out_idx = raw_indices

    new_bmin = [min(p[k] for p in out_pos) for k in range(3)]
    new_bmax = [max(p[k] for p in out_pos) for k in range(3)]

    p_buf = b"".join(struct.pack("<fff", *p) for p in out_pos)
    n_buf = b"".join(struct.pack("<fff", *n) for n in out_norm) if norm_list else None
    u_buf = b"".join(struct.pack("<ff", *u) for u in out_uv) if uv_list else None
    if len(out_pos) < 65535:
        i_buf = struct.pack(f"<{len(out_idx)}H", *out_idx)
        new_comp = 5123
    else:
        i_buf = struct.pack(f"<{len(out_idx)}I", *out_idx)
        new_comp = 5125

    return p_buf, n_buf, u_buf, i_buf, new_comp, new_bmin, new_bmax


def optimize_and_repack_glb(gltf: Dict[str, Any], bin_chunk: bytes, dst_name: str, is_heavy_world_asset: bool) -> Tuple[Dict[str, Any], bytes]:
    accs = gltf.get("accessors", [])
    total_tris = 0
    for m in gltf.get("meshes", []):
        for pr in m.get("primitives", []):
            if pr.get("mode", 4) == 4 and "indices" in pr:
                total_tris += accs[pr["indices"]]["count"] // 3

    target_cap = TARGET_TRIS_CAPS.get(dst_name)
    should_decimate = target_cap is not None and total_tris > target_cap
    grid_res = 96
    if should_decimate and total_tris > 1500000:
        grid_res = 72
    elif should_decimate and total_tris > 600000:
        grid_res = 88

    # First, compress/resize embedded textures cleanly if world asset
    data_imgs = collect_data_texture_indices(gltf)
    new_img_bytes: Dict[int, Tuple[bytes, str]] = {}
    bvs = gltf.get("bufferViews", [])
    for ii, im_def in enumerate(gltf.get("images", [])):
        if "bufferView" not in im_def:
            continue
        bv = bvs[im_def["bufferView"]]
        raw = bin_chunk[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
        orig_mime = im_def.get("mimeType", "image/png")
        if not is_heavy_world_asset:
            new_img_bytes[ii] = (raw, orig_mime)
            continue
        try:
            with Image.open(io.BytesIO(raw)) as pil:
                changed = False
                if max(pil.size) > 1024:
                    pil.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
                    changed = True
                is_alpha = "A" in pil.getbands() and pil.getchannel("A").getextrema()[0] < 248
                convert_to_jpg = (
                    orig_mime == "image/png"
                    and ii not in data_imgs
                    and not is_alpha
                    and len(raw) > 350 * 1024
                )
                if changed or convert_to_jpg or len(raw) > 900 * 1024:
                    buf = io.BytesIO()
                    if convert_to_jpg or (orig_mime == "image/jpeg" and not is_alpha):
                        pil.convert("RGB").save(buf, format="JPEG", quality=86, optimize=True)
                        new_img_bytes[ii] = (buf.getvalue(), "image/jpeg")
                    else:
                        pil.save(buf, format="PNG", optimize=True)
                        out_b = buf.getvalue()
                        if len(out_b) < len(raw) or changed:
                            new_img_bytes[ii] = (out_b, "image/png")
                        else:
                            new_img_bytes[ii] = (raw, orig_mime)
                else:
                    new_img_bytes[ii] = (raw, orig_mime)
        except Exception:
            new_img_bytes[ii] = (raw, orig_mime)

    # Rebuild clean compact bufferViews + bin chunk cleanly when either decimated or compressed
    new_bin = bytearray()
    new_bvs: List[Dict[str, Any]] = []

    def push_bv(payload: bytes, target: Optional[int] = None) -> int:
        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        bv_obj: Dict[str, Any] = {"buffer": 0, "byteOffset": len(new_bin), "byteLength": len(payload)}
        if target is not None:
            bv_obj["target"] = target
        idx = len(new_bvs)
        new_bvs.append(bv_obj)
        new_bin.extend(payload)
        return idx

    # Copy images into new bufferViews
    for ii, im_def in enumerate(gltf.get("images", [])):
        if ii in new_img_bytes:
            payload, mime = new_img_bytes[ii]
            im_def["bufferView"] = push_bv(payload)
            im_def["mimeType"] = mime

    # Process meshes & rewrite dense accessors cleanly (dropping LINE mode primitives if decimated)
    new_accs: List[Dict[str, Any]] = []
    for m in gltf.get("meshes", []):
        kept_prims = []
        for pr in m.get("primitives", []):
            attrs = pr.get("attributes", {})
            mode = pr.get("mode", 4)
            # Drop stray wireframe edge overlays on dense CAD ships
            if should_decimate and mode != 4:
                continue

            can_decimate = (
                should_decimate
                and mode == 4
                and "indices" in pr
                and "POSITION" in attrs
                and "JOINTS_0" not in attrs
                and "TANGENT" not in attrs
                and "TEXCOORD_1" not in attrs
                and accs[attrs["POSITION"]]["componentType"] == 5126
            )
            if can_decimate:
                pos_b = extract_accessor_slice(gltf, bin_chunk, attrs["POSITION"])
                norm_b = extract_accessor_slice(gltf, bin_chunk, attrs["NORMAL"]) if "NORMAL" in attrs else None
                uv_b = extract_accessor_slice(gltf, bin_chunk, attrs["TEXCOORD_0"]) if "TEXCOORD_0" in attrs else None
                idx_acc = accs[pr["indices"]]
                idx_b = extract_accessor_slice(gltf, bin_chunk, pr["indices"])
                if len(idx_b) // (2 if idx_acc["componentType"] == 5123 else 4) > 3000:
                    p_b, n_b, u_b, i_b, icomp, bmin, bmax = decimate_primitive_cluster(
                        pos_b, norm_b, uv_b, idx_b, idx_acc["componentType"], grid_res
                    )
                    vcnt = len(p_b) // 12
                    icnt = len(i_b) // (2 if icomp == 5123 else 4)
                    new_attrs: Dict[str, int] = {}
                    new_attrs["POSITION"] = len(new_accs)
                    new_accs.append({
                        "bufferView": push_bv(p_b, 34962),
                        "componentType": 5126,
                        "count": vcnt,
                        "type": "VEC3",
                        "min": bmin,
                        "max": bmax,
                    })
                    if n_b is not None:
                        new_attrs["NORMAL"] = len(new_accs)
                        new_accs.append({
                            "bufferView": push_bv(n_b, 34962),
                            "componentType": 5126,
                            "count": vcnt,
                            "type": "VEC3",
                        })
                    if u_b is not None:
                        new_attrs["TEXCOORD_0"] = len(new_accs)
                        new_accs.append({
                            "bufferView": push_bv(u_b, 34962),
                            "componentType": 5126,
                            "count": vcnt,
                            "type": "VEC2",
                        })
                    new_idx_i = len(new_accs)
                    new_accs.append({
                        "bufferView": push_bv(i_b, 34963),
                        "componentType": icomp,
                        "count": icnt,
                        "type": "SCALAR",
                    })
                    pr["attributes"] = new_attrs
                    pr["indices"] = new_idx_i
                    kept_prims.append(pr)
                    continue

            # Preserve untouched primitive accessors densely into new_accs
            mapped_attrs: Dict[str, int] = {}
            for ak, ai in attrs.items():
                old_acc = dict(accs[ai])
                raw_slice = extract_accessor_slice(gltf, bin_chunk, ai)
                old_bv_target = bvs[old_acc["bufferView"]].get("target", 34962)
                old_acc["bufferView"] = push_bv(raw_slice, old_bv_target)
                old_acc.pop("byteOffset", None)
                mapped_attrs[ak] = len(new_accs)
                new_accs.append(old_acc)
            pr["attributes"] = mapped_attrs
            if "indices" in pr:
                old_idx_acc = dict(accs[pr["indices"]])
                raw_i_slice = extract_accessor_slice(gltf, bin_chunk, pr["indices"])
                old_idx_acc["bufferView"] = push_bv(raw_i_slice, 34963)
                old_idx_acc.pop("byteOffset", None)
                pr["indices"] = len(new_accs)
                new_accs.append(old_idx_acc)
            kept_prims.append(pr)
        m["primitives"] = kept_prims

    gltf["bufferViews"] = new_bvs
    gltf["accessors"] = new_accs
    return gltf, bytes(new_bin)


def main() -> None:
    for d in ["aircraft", "airports", "hangars", "vehicles", "ships", "buildings", "vegetation", "rocks", "bosses", "environment"]:
        os.makedirs(os.path.join(MODELS_DIR, d), exist_ok=True)

    for src_name, (sub_dir, dst_name) in CATEGORY_MAP.items():
        src_path = os.path.join(MODELS_DIR, src_name)
        dst_path = os.path.join(MODELS_DIR, sub_dir, dst_name)
        if not os.path.exists(src_path):
            if os.path.exists(dst_path):
                print(f"[SKIP] Already organized: {sub_dir}/{dst_name}")
            else:
                print(f"[MISS] Not found: {src_name}")
            continue

        orig_mb = os.path.getsize(src_path) / (1024 * 1024)
        gltf, bin_chunk = parse_glb(src_path)
        has_sg = "KHR_materials_pbrSpecularGlossiness" in gltf.get("extensionsUsed", [])
        if has_sg:
            bin_chunk = convert_specgloss_to_mr(gltf, bin_chunk)

        # Optimize heavy world assets (>4.5MB or in TARGET_TRIS_CAPS) without touching the 6 playable hero jets
        has_anims = len(gltf.get("animations", [])) > 0
        is_heavy = (orig_mb >= 4.5 or dst_name in TARGET_TRIS_CAPS) and not has_anims
        if is_heavy or has_sg:
            gltf, bin_chunk = optimize_and_repack_glb(gltf, bin_chunk, dst_name, is_heavy)
            write_glb(dst_path, gltf, bin_chunk)
            os.remove(src_path)
        else:
            shutil.move(src_path, dst_path)

        new_mb = os.path.getsize(dst_path) / (1024 * 1024)
        accs = gltf.get("accessors", [])
        tris = sum(
            accs[pr["indices"]]["count"] // 3
            for m in gltf.get("meshes", [])
            for pr in m.get("primitives", [])
            if "indices" in pr
        )
        print(f"[OK] {src_name} ({orig_mb:.1f}MB) -> {sub_dir}/{dst_name} ({new_mb:.1f}MB, {tris:,} tris)")


if __name__ == "__main__":
    main()
