# Asset Licensing & Audit Report — SKY DOMINANCE

## 1. CC0 Public Domain PBR Textures, HDRIs & 3D Vegetation/Rocks (Poly Haven)
All downloaded terrain, airport, hangar, vegetation, and sky HDR assets below are sourced directly from **Poly Haven** (`https://polyhaven.com`) under the **CC0 1.0 Universal (Public Domain)** license:
- **PBR Texture Sets (2048×2048 & 1024×1024 Albedo, Normal GL, Roughness, AO)**:
  - Mountain Rock: `aerial_rocks_02` -> `public/assets/textures/pbr/rock/`
  - Alpine Snow: `snow_02` -> `public/assets/textures/pbr/snow/`
  - Alpine Grass & Rock: `aerial_grass_rock` -> `public/assets/textures/pbr/grass/`
  - Forest Floor: `forrest_ground_01` -> `public/assets/textures/pbr/forest_floor/`
  - Runway Asphalt: `asphalt_02` -> `public/assets/textures/pbr/runway_asphalt/`
  - Hangar Concrete: `concrete_floor_02` -> `public/assets/textures/pbr/hangar_concrete/`
  - Pine Bark: `pine_bark` -> `public/assets/textures/pbr/pine_bark/`
  - Industrial Steel: `metal_plate_02` -> `public/assets/textures/pbr/industrial_steel/`
  - Desert Sand: `coast_sand_01` -> `public/assets/textures/pbr/desert_sand/`
- **2K HDR Environment Maps (`.hdr`)**:
  - Clear Sky: `kloofendal_48d_partly_cloudy_puresky` -> `public/assets/hdri/clear_sky.hdr`
  - Sunrise / Fog Sky: `kloofendal_misty_morning_puresky` -> `public/assets/hdri/sunrise_sky.hdr`
  - Sunset Sky: `belfast_sunset_puresky` -> `public/assets/hdri/sunset_sky.hdr`
  - Storm / Overcast Sky: `kloofendal_overcast_puresky` -> `public/assets/hdri/storm_sky.hdr`
  - Night Sky: `kloppenheim_02_puresky` -> `public/assets/hdri/night_sky.hdr`
  - Aircraft Hangar Interior: `hangar_interior` -> `public/assets/hdri/hangar_interior.hdr`
- **3D Vegetation & Boulder Models (GLB / glTF)**:
  - Pine Tree: `pine_tree_01` (CC0 bark/twig textures packaged in game-ready `.glb`) -> `public/assets/models/props/pine_tree_01/pine_tree_01.glb`
  - Alpine Fir Tree: `fir_tree_01` (CC0 bark/twig textures packaged in game-ready `.glb`) -> `public/assets/models/props/fir_tree_01/fir_tree_01.glb`
  - Alpine Boulder (Raw & Game-Ready LOD): `boulder_01` -> `public/assets/models/props/boulder_01/boulder_01.gltf` and `boulder_lod.glb` (1,280 tris using CC0 `boulder_01` 1K textures)

## 1B. Real-World Elevation DEMs & Satellite Orthos (`public/assets/terrain/`)
- **Elevation Heightmaps (`*_dem.png`, 1024×1024 RG-packed 16-bit)**: Sourced from **AWS Mapzen Terrarium Open Data** (Public Domain / Open Data).
- **Satellite Aerial Ortho Maps (`*_ortho.jpg`, 2048×2048)**:
  - `himalayan_skies` (Karakoram/Skardu), `pacific_horizon` (Bora Bora), `emerald_valley` (Dolomites), `thunder_skies` (Aurlandsfjord), `midnight_city` (San Francisco Bay): **Sentinel-2 cloudless** (`https://s2maps.eu`) by EOX IT Services GmbH (**CC BY 4.0**, contains modified Copernicus Sentinel data).
  - `desert_storm` (Grand Canyon / Marble Canyon): **USGS The National Map Imagery** (**Public Domain**).

## 2. Aircraft 3D Models & Attribution Notice
All 6 tactical aircraft use Sketchfab glTF 2.0 `.glb` exterior assets with full author attribution:
- **`f22` (F-22 Raptor)**: `"F-22 Raptor - Fighter Jet - Free"` by **bohmerang** (`https://sketchfab.com/3d-models/f-22-raptor-fighter-jet-free-508de5c48845456bb033fb267ebe1d1e`) -> `public/assets/models/aircraft/f22-raptor.glb` (`41,072` tris, `4096×4096` PBR). License: **CC BY-NC-SA 4.0** (Non-Commercial / ShareAlike).
- **`f35` (F-35 Lightning II)**: `"F-35 Lightning II - Fighter Jet - Free"` by **bohmerang** (`https://sketchfab.com/3d-models/f-35-lightning-ii-fighter-jet-free-b1ab1c0090e34b0fbfe667e706023e6d`) -> `public/assets/models/aircraft/f35.glb` (`36,821` tris, `4096×4096` PBR). License: **CC BY-NC-SA 4.0** (Non-Commercial / ShareAlike).
- **`rafale` (Dassault Rafale)**: `"Dassault Rafale C F3"` by **OUTPISTON** (`https://sketchfab.com/3d-models/dassault-rafale-c-f3-5b40e8b688a2463da6cf36195e2f80c7`) -> `public/assets/models/aircraft/rafale.glb` (`395,350` tris, converted from SpecGloss to `pbrMetallicRoughness` via `blender/scripts/convert_rafale_pbr.py`). License: **CC BY-NC-SA 4.0** (Non-Commercial / ShareAlike).
- **`su57` (Sukhoi Su-57)**: `"Sukhoi Su-57 \"Felon\""` by **andertan** (`https://sketchfab.com/3d-models/sukhoi-su-57-felon-09d546b4355c4fa6882ca46e05069bee`) -> `public/assets/models/aircraft/su57.glb` (`94,022` tris, `2K/1K` PBR). License: **CC BY 4.0** (Attribution).
- **`tejas` (HAL Tejas)**: `"HAL Tejas"` by **dimal965** (`https://sketchfab.com/3d-models/hal-tejas-fd95c85e2452490cbe32f80175498441`) -> `public/assets/models/aircraft/tejas.glb` (`10,594` tris, `4096×4096` PBR). License: **CC BY 4.0** (Attribution).
- **`su30mki` (Sukhoi Su-30 MKI)**: `"Sukhoi Su-30 flanker c"` by **andertan** (`https://sketchfab.com/3d-models/sukhoi-su-30-flanker-c-92ca062c90fd45ffb6ce8144dc46004a`) -> `public/assets/models/aircraft/su30mki.glb` (`21,585` tris, `1K` PBR). License: **CC BY 4.0** (Attribution).

*(Important Notice: Because `f22-raptor.glb`, `f35.glb`, and `rafale.glb` carry **CC BY-NC-SA 4.0** licenses, they are restricted to personal / non-commercial use unless replaced with CC-BY or original assets before commercial distribution.)*

## 2B. User-Supplied 3D World, Infrastructure, Vessel & Boss GLBs (23 Assets)
The 23 standardized `.glb` files below were supplied manually by the user into the workspace and processed cleanly via `blender/scripts/prepare_world_glbs.py` into `public/assets/models/{aircraft,airports,hangars,vehicles,ships,buildings,bosses}/`:
- **Aircraft / Helicopters / Drones**: `aeroplane.glb`, `atlas_h400_loadmaster.glb`, `c18a_skylord_transport.glb`, `seahawk_helicopter.glb`, `ucav_drone.glb`
- **Airports & Hangars**: `airport_terminal.glb`, `control_tower.glb`, `runway_light.glb`, `military_hangar.glb`
- **Ships**: `aircraft_carrier.glb`, `cargo_ship.glb`, `coast_guard_vessel.glb`
- **Vehicles & Street Furniture**: `service_vehicles_pack.glb`, `street_lights.glb`
- **Buildings & Industrial Landmarks**: `bridge.glb`, `industrial_factory.glb`, `lighthouse.glb`, `oil_rig.glb`, `radar_dish.glb`, `residential_block.glb`, `skyscraper_pack.glb`, `telecom_tower.glb`
- **Bosses**: `boeing_b17g_flying_fortress.glb` (converted from `KHR_materials_pbrSpecularGlossiness` to standard `metallicRoughness` PBR)

*(Attribution / Commercial Review Note: Because these 23 files were imported as standalone `.glb` binaries without bundled Sketchfab author/license metadata text, verify each original Sketchfab author license before publishing commercially.)*

## 3. Artwork, Video, Audio & Dependencies
- Key art, loading backdrop, splash backdrop, app icon, 6 environment concept thumbnails, and `intro.mp4`: Project-specific generated and user-supplied assets.
- `sky_dominance_theme.wav` and `thunder_crack.wav`: Original synthesized audio (`blender/scripts/build_orchestral_audio.py`), alongside real-time Web Audio API synthesis (`src/audio/AudioManager.ts`).
- Open-source packages: **Three.js** (`MIT`), **GSAP** (`Standard No Charge`), **TypeScript** (`Apache-2.0`), **Vite** (`MIT`), **Capacitor** (`MIT`), **Vitest** (`MIT`).
