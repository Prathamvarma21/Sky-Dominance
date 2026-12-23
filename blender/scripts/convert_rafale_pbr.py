#!/usr/bin/env python3
"""
Converts Dassault Rafale GLB from deprecated KHR_materials_pbrSpecularGlossiness
to standard glTF 2.0 pbrMetallicRoughness so Three.js GLTFLoader renders it cleanly.
"""

import io
import json
import os
import struct
from PIL import Image

AIRCRAFT_DIR = "/Users/mac/SKY DOMINANCE/public/assets/models/aircraft"
SRC = os.path.join(AIRCRAFT_DIR, "dassault_rafale_c_f3.glb")
DST = os.path.join(AIRCRAFT_DIR, "rafale.glb")

with open(SRC, "rb") as f:
    data = f.read()

magic, version, total_len = struct.unpack_from("<III", data, 0)
assert magic == 0x46546C67 and version == 2

off = 12
gltf = None
bin_chunk = b""
while off < len(data):
    cl, ct = struct.unpack_from("<II", data, off)
    off += 8
    ch = data[off:off + cl]
    off += cl
    if ct == 0x4E4F534A:
        gltf = json.loads(ch.decode("utf-8"))
    elif ct == 0x004E4942:
        bin_chunk = ch

assert gltf is not None
bvs = gltf["bufferViews"]
imgs = gltf.get("images", [])
texs = gltf.get("textures", [])

def pad4(b: bytes) -> bytes:
    rem = len(b) % 4
    return b + (b"\x00" * (4 - rem) if rem else b"")

extra_bin = bytearray(pad4(bin_chunk))
mr_tex_cache = {}

def get_mr_texture_for_sg(sg_tex_idx: int) -> int:
    if sg_tex_idx in mr_tex_cache:
        return mr_tex_cache[sg_tex_idx]
    img_idx = texs[sg_tex_idx]["source"]
    img_def = imgs[img_idx]
    bv = bvs[img_def["bufferView"]]
    raw = bin_chunk[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]]

    with Image.open(io.BytesIO(raw)) as im:
        if "A" in im.getbands():
            gloss = im.split()[-1].convert("L")
        else:
            gloss = im.convert("L")
        # Convert glossiness [0..255] -> calibrated aerospace roughness G=[55..228], metallic B=72
        rough = gloss.point(lambda p: max(55, min(228, 255 - p)))
        r_ch = Image.new("L", im.size, 255)
        b_ch = Image.new("L", im.size, 76)
        mr_img = Image.merge("RGB", (r_ch, rough, b_ch))
        buf = io.BytesIO()
        mr_img.save(buf, format="PNG", optimize=True)
        mr_bytes = buf.getvalue()

    new_bv_idx = len(bvs)
    bvs.append({"buffer": 0, "byteOffset": len(extra_bin), "byteLength": len(mr_bytes)})
    extra_bin.extend(pad4(mr_bytes))

    new_img_idx = len(imgs)
    imgs.append({"mimeType": "image/png", "bufferView": new_bv_idx})

    new_tex_idx = len(texs)
    src_sampler = texs[sg_tex_idx].get("sampler")
    tex_entry = {"source": new_img_idx}
    if src_sampler is not None:
        tex_entry["sampler"] = src_sampler
    texs.append(tex_entry)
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
    # Replace bare placeholder magenta if diffuseTexture is absent
    if "diffuseTexture" not in sg and abs(df[0] - 1.0) < 0.05 and df[1] < 0.05 and abs(df[2] - 1.0) < 0.05:
        df = [0.22, 0.25, 0.29, df[3]]

    gloss_f = sg.get("glossinessFactor", 0.35)
    rough_f = max(0.08, min(0.88, 1.0 - gloss_f))
    is_glass = m.get("alphaMode") == "BLEND" and "diffuseTexture" not in sg

    pbr = {"baseColorFactor": df}
    if "diffuseTexture" in sg:
        pbr["baseColorTexture"] = sg["diffuseTexture"]
    if "specularGlossinessTexture" in sg:
        sg_tex = sg["specularGlossinessTexture"]
        mr_tex_idx = get_mr_texture_for_sg(sg_tex["index"])
        pbr["metallicRoughnessTexture"] = {"index": mr_tex_idx}
        if "texCoord" in sg_tex:
            pbr["metallicRoughnessTexture"]["texCoord"] = sg_tex["texCoord"]
        pbr["metallicFactor"] = 1.0
        pbr["roughnessFactor"] = 1.0
    else:
        pbr["metallicFactor"] = 0.15 if is_glass else 0.38
        pbr["roughnessFactor"] = 0.08 if is_glass else rough_f

    m["pbrMetallicRoughness"] = pbr

gltf["extensionsUsed"] = [e for e in gltf.get("extensionsUsed", []) if e != "KHR_materials_pbrSpecularGlossiness"]
gltf["extensionsRequired"] = [e for e in gltf.get("extensionsRequired", []) if e != "KHR_materials_pbrSpecularGlossiness"]
if not gltf["extensionsUsed"]:
    gltf.pop("extensionsUsed", None)
if not gltf["extensionsRequired"]:
    gltf.pop("extensionsRequired", None)

gltf["buffers"][0]["byteLength"] = len(extra_bin)

json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
while len(json_bytes) % 4 != 0:
    json_bytes += b" "

out_len = 12 + 8 + len(json_bytes) + 8 + len(extra_bin)
with open(DST, "wb") as f:
    f.write(struct.pack("<III", 0x46546C67, 2, out_len))
    f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
    f.write(json_bytes)
    f.write(struct.pack("<II", len(extra_bin), 0x004E4942))
    f.write(extra_bin)

print(f"[RAFALE PBR] Converted -> {DST} ({os.path.getsize(DST) // 1024} KB)")
