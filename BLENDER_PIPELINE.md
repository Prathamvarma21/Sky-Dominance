# Blender & 3D Asset Preparation Pipeline

## Current Generated Assets
All six aircraft (`f22.glb`, `rafale.glb`, `su57.glb`, `f35.glb`, `tejas.glb`, `su30mki.glb`) and `hangar.glb` are already exported into `public/assets/models/` as glTF 2.0 binary `.glb` files with:
- Named hierarchical nodes (`LOD0`, `LOD1`, `LOD2`, `LOD3`, `collision_mesh`)
- Separate animated aircraft components (`fuselage`, `wing_left`, `wing_right`, `tail_left`, `tail_right`, `canopy`, `cockpit`, `landing_gear_front`, `landing_gear_left`, `landing_gear_right`, `control_surface_left`, `control_surface_right`, `engine_left`, `engine_right`, `navigation_lights`)
- Embedded animation clips (`landing_gear_extend`, `landing_gear_retract`, `canopy_open`, `canopy_close`, `control_surface_animation`)

## Regenerating Higher Subdivision / 4K Textures
1. Increase aircraft LOD0 subdivision density (80k–140k triangles):
   ```bash
   python3 blender/scripts/build_aircraft_glb.py --scale 2.2
   ```
2. Generate 4K master textures (4096×4096):
   ```bash
   python3 blender/scripts/build_pbr_textures.py --size 4096
   ```

## Importing & Polishing Inside Blender 4.x
1. Open Blender 4.x -> **File -> Import -> glTF 2.0 (.glb/.gltf)** and select any file from `public/assets/models/aircraft/`.
2. Reference aircraft orthographic & studio sheets in `public/assets/references/ref_*.jpg`.
3. Keep the exact node names listed above so `src/aircraft/AircraftAssetManager.ts` and `src/aircraft/AircraftController.ts` bind control surfaces, landing gear pivots, canopy glass, and livery materials automatically.
4. Preserve orientation:
   - Forward nose pointing `-Z`
   - Up `+Y`
   - Starboard wing `+X`
   - Scale: `1 unit = 1 meter`
5. Export via **File -> Export -> glTF 2.0 (.glb)**:
   - Format: `glTF Binary (.glb)`
   - Include: `Selected Objects` / `Visible Objects`, `Custom Properties`
   - Mesh: `Apply Modifiers`, `UVs`, `Normals`, `Tangents`
   - Animation: `Animation`, `Bake All Objects Animations`
   - Compression (optional): Enable **Draco** compression and copy `node_modules/three/examples/jsm/libs/draco/` into `public/assets/decoders/draco/`.

## Optional KTX2 Basis Universal Texture Packing
When `KTX-Software` (`toktx`) is installed on your workstation:
```bash
toktx --t2 --bcmp --genmipmap public/assets/textures/pbr/rock/2k/albedo.ktx2 public/assets/textures/pbr/rock/2k/albedo.jpg
```
Copy `node_modules/three/examples/jsm/libs/basis/` to `public/assets/decoders/basis/` so `src/core/AssetManager.ts` transcodes KTX2 automatically.
