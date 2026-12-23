# Asset & Rendering Audit Report — SKY DOMINANCE

Generated from direct filesystem inspection (`public/assets/`) and source review.

## 1. Integrated Full 6-Jet Fleet (`public/assets/models/aircraft/`)
| Asset ID | File Path | Status | Integration Details |
| :--- | :--- | :--- | :--- |
| `f22` | `public/assets/models/aircraft/f22-raptor.glb` | **LOADED & INTEGRATED** | 26.6 MB glTF 2.0 (`41,072` tris, `8` meshes, `3×4K` PNG PBR, `+90°` yaw -> `18.9m`, `F-22-landingOn/Off` gear toggle). |
| `rafale` | `public/assets/models/aircraft/rafale.glb` | **LOADED & INTEGRATED** | 38.1 MB glTF 2.0 (`395,350` tris, `44` meshes, `17` PBR materials converted from SpecGloss -> `pbrMetallicRoughness`, `180°` yaw -> `15.27m`). |
| `su57` | `public/assets/models/aircraft/su57.glb` | **LOADED & INTEGRATED** | 10.7 MB glTF 2.0 (`94,022` tris, `18` meshes, `2K/1K` PBR, `-90°` yaw -> `20.1m`, `Object_18` twin nozzle alignment). |
| `f35` | `public/assets/models/aircraft/f35.glb` | **LOADED & INTEGRATED** | 21.3 MB glTF 2.0 (`36,821` tris, `8` meshes, `3×4K` PNG PBR, `+90°` yaw -> `15.67m`, `F-35-landingOn/Off` gear toggle). |
| `tejas` | `public/assets/models/aircraft/tejas.glb` | **LOADED & INTEGRATED** | 15.6 MB glTF 2.0 (`10,594` tris, `2` meshes, `3×4K` PNG PBR, `180°` yaw -> `13.2m`). |
| `su30mki` | `public/assets/models/aircraft/su30mki.glb` | **LOADED & INTEGRATED** | 2.2 MB glTF 2.0 (`21,585` tris, `22` meshes, `1K` PBR, `+90°` yaw -> `21.9m`). |

---

## 2. Full Asset Audit Table (`public/assets/`)

### Aircraft 3D Models
| File Path | Format | Triangle Count | Materials & Textures | Status & Placeholder Assessment | Licensing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `public/assets/models/aircraft/f22-raptor.glb` | `.glb` (26.6 MB) | 41,072 tris (8 meshes) | `F-22-airframe`, `Glass`, `F-22-hud`, `F-22-landingLights` (`3×4K` PNG) | Active F-22 (`F-22 Raptor - Fighter Jet - Free` by `bohmerang`) | CC BY-NC-SA 4.0 (Non-Commercial) |
| `public/assets/models/aircraft/rafale.glb` | `.glb` (38.1 MB) | 395,350 tris (44 meshes) | `17` PBR materials (`pbrMetallicRoughness`, `28` embedded images up to `1024×1024` + converted roughness/metallic) | Active Rafale (`Dassault Rafale C F3` by `OUTPISTON`) | CC BY-NC-SA 4.0 (Non-Commercial) |
| `public/assets/models/aircraft/su57.glb` | `.glb` (10.7 MB) | 94,022 tris (18 meshes) | `18` PBR materials (`8` embedded images up to `2048×2048`) | Active Su-57 (`Sukhoi Su-57 "Felon"` by `andertan`) | CC BY 4.0 |
| `public/assets/models/aircraft/f35.glb` | `.glb` (21.3 MB) | 36,821 tris (8 meshes) | `F-35-airframe`, `glass`, `inst-glass`, `F-35-landingLights` (`3×4K` PNG) | Active F-35 (`F-35 Lightning II - Fighter Jet - Free` by `bohmerang`) | CC BY-NC-SA 4.0 (Non-Commercial) |
| `public/assets/models/aircraft/tejas.glb` | `.glb` (15.6 MB) | 10,594 tris (2 meshes) | `HAL_Tejas`, `HAL_Tejas_glass` (`3×4K` PNG) | Active Tejas (`HAL Tejas` by `dimal965`) | CC BY 4.0 |
| `public/assets/models/aircraft/su30mki.glb` | `.glb` (2.2 MB) | 21,585 tris (22 meshes) | `22` PBR materials (`6` embedded images up to `1024×1024`) | Active Su-30 (`Sukhoi Su-30 flanker c` by `andertan`) | CC BY 4.0 |

### Hangar & Environment 3D Props
| File Path | Format | Triangle Count | Materials & Textures | Status & Assessment | Licensing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `public/assets/models/hangar/hangar.glb` | `.glb` (69 KB) | 1,008 tris (4 meshes) | 6 material slots, 0 embedded images | Replaced in active `HangarScene` with modular PBR structural hangar (`hangar_interior.hdr`, `hangar_concrete`, `industrial_steel`, neutral lighting; removed mirror `Reflector` & neon `#43B8FF` tint) | Project procedural (legacy) |
| `public/assets/models/props/pine_tree_01/pine_tree_01.glb` | `.glb` (258 KB) | 302 tris (trunk=98, foliage=204) | `pine_bark`, `pine_foliage` (2 embedded real photos from `pine_tree_01`) | Active instanced vegetation asset built around real Poly Haven CC0 bark/twig textures | Poly Haven CC0 textures |
| `public/assets/models/props/fir_tree_01/fir_tree_01.glb` | `.glb` (256 KB) | 302 tris (trunk=98, foliage=204) | `pine_bark`, `pine_foliage` (2 embedded real photos from `fir_tree_01`) | Active instanced vegetation asset built around real Poly Haven CC0 bark/twig textures | Poly Haven CC0 textures |
| `public/assets/models/props/boulder_01/boulder_lod.glb` | `.glb` (2.7 MB) | 1,280 tris (1 mesh) | `boulder_01` (embedded CC0 1K `diff`, `nor_gl`, `arm`) | Active instanced alpine boulder LOD (replaces 66,122-tri raw mesh in flight) | Poly Haven CC0 |

### HDR Sky & Interior Environment Maps
| File Path | Format | Size | Status | Source / License |
| :--- | :--- | :--- | :--- | :--- |
| `public/assets/hdri/clear_sky.hdr` | `.hdr` (2K equirect) | 5.2 MB | Active (`RGBELoader` IBL) | Poly Haven CC0 (`kloofendal_48d_partly_cloudy_puresky`) |
| `public/assets/hdri/sunrise_sky.hdr` | `.hdr` (2K equirect) | 2.8 MB | Active (`RGBELoader` IBL) | Poly Haven CC0 (`kloofendal_misty_morning_puresky`) |
| `public/assets/hdri/sunset_sky.hdr` | `.hdr` (2K equirect) | 4.4 MB | Active (`RGBELoader` IBL) | Poly Haven CC0 (`belfast_sunset_puresky`) |
| `public/assets/hdri/storm_sky.hdr` | `.hdr` (2K equirect) | 4.1 MB | Active (`RGBELoader` IBL) | Poly Haven CC0 (`kloofendal_overcast_puresky`) |
| `public/assets/hdri/night_sky.hdr` | `.hdr` (2K equirect) | 5.3 MB | Active (`RGBELoader` IBL) | Poly Haven CC0 (`kloppenheim_02_puresky`) |
| `public/assets/hdri/hangar_interior.hdr` | `.hdr` (2K equirect) | 6.6 MB | Active (`HangarScene` IBL) | Poly Haven CC0 (`hangar_interior`) |

### PBR Material Texture Sets (`public/assets/textures/pbr/`)
| Directory | Resolution Tiers (`2k` / `1k`) | Maps | Origin & Status | Licensing |
| :--- | :--- | :--- | :--- | :--- |
| `rock/` | 2048×2048 / 1024×1024 | `albedo.jpg`, `normal.png`, `roughness.png`, `ao.png` (+512/256 `metallic.png`) | Real photogrammetry (`aerial_rocks_02`) | Poly Haven CC0 |
| `snow/` | 2048×2048 / 1024×1024 | `albedo.jpg`, `normal.png`, `roughness.png`, `ao.png` (+`metallic.png`) | Real photogrammetry (`snow_02`) | Poly Haven CC0 |
| `grass/` | 2048×2048 / 1024×1024 | `albedo.jpg`, `normal.png`, `roughness.png`, `ao.png` (+`metallic.png`) | Real photogrammetry (`aerial_grass_rock`) | Poly Haven CC0 |
| `forest_floor/` | 2048×2048 / 1024×1024 | `albedo.jpg`, `normal.png`, `roughness.png`, `ao.png` (+`metallic.png`) | Real photogrammetry (`forrest_ground_01`) | Poly Haven CC0 |
| `runway_asphalt/` | 2048×2048 / 1024×1024 | `albedo.jpg`, `normal.png`, `roughness.png`, `ao.png` (+`metallic.png`) | Real photogrammetry (`asphalt_02`) | Poly Haven CC0 |
| `hangar_concrete/` | 2048×2048 / 1024×1024 | `albedo.jpg`, `normal.png`, `roughness.png`, `ao.png` (+`metallic.png`) | Real photogrammetry (`concrete_floor_02`) | Poly Haven CC0 |
| `pine_bark/` | 2048×2048 / 1024×1024 | `albedo.jpg`, `normal.png`, `roughness.png`, `ao.png` (+`metallic.png`) | Real photogrammetry (`pine_bark`) | Poly Haven CC0 |
| `industrial_steel/` | 2048×2048 / 1024×1024 | `albedo.jpg`, `normal.png`, `roughness.png`, `ao.png` (+`metallic.png`) | Real photogrammetry (`metal_plate_02`) | Poly Haven CC0 |
| `desert_sand/` | 2048×2048 / 1024×1024 | `albedo.jpg`, `normal.png`, `roughness.png`, `ao.png` (+`metallic.png`) | Real photogrammetry (`coast_sand_01`) | Poly Haven CC0 |
| `ocean_wave/` | 1024×1024 (`2k` dir) / 512×512 (`1k` dir) | `albedo.jpg`, `normal.png`, `roughness.png`, `metallic.png`, `ao.png` | Procedural fallback texture set | Project generated |
| `water_droplets/` | 1024×1024 (`2k` dir) / 512×512 (`1k` dir) | `albedo.jpg`, `normal.png`, `roughness.png`, `metallic.png`, `ao.png` | Procedural fallback texture set | Project generated |
| `building_facade/` | 1024×1024 (`2k` dir) / 512×512 (`1k` dir) | `albedo.jpg`, `normal.png`, `roughness.png`, `metallic.png`, `ao.png`, `emissive.png` | Procedural fallback texture set | Project generated |
| `aerospace_metal/` | 1024×1024 (`2k` dir) / 512×512 (`1k` dir) | `albedo.jpg`, `normal.png`, `roughness.png`, `metallic.png`, `ao.png` | Procedural legacy texture set (not applied over real GLB textures) | Project generated |

### Real-World Elevation DEMs & Satellite Orthos (`public/assets/terrain/`)
- All 6 biomes (`himalayan_skies`, `desert_storm`, `pacific_horizon`, `emerald_valley`, `thunder_skies`, `midnight_city`) include baked 1024×1024 RG-packed 16-bit real DEM heightmaps (`*_dem.png`), 2048×2048 satellite aerial ortho textures (`*_ortho.jpg`), and `dem_manifest.json` (`AWS Mapzen Terrarium` + `EOX Sentinel-2 Cloudless CC BY 4.0` / `USGS Public Domain`).

### Legacy Texture Sets, Artwork, Video & Audio
- `public/assets/textures/aircraft/{f22,rafale,su57,f35,tejas,su30mki}/`: 1024×1024 procedural livery maps (`albedo.jpg`, `normal.png`, `roughness.png`, `metallic.png`, `emissive.png`).
- `public/assets/textures/hangar/`: 1024×1024 legacy procedural hangar floor/wall textures (`floor_*`, `wall_*`), superseded in `HangarScene` by `hangar_concrete` and `industrial_steel` 2K Poly Haven sets.
- `public/assets/textures/sky/`: `equirect_sky_4k.jpg` (4096×2048), `equirect_sky_2k.jpg` (2048×1024), `sky_raw.jpg` (1344×756), supplemented by real 2K `.hdr` sky maps in `public/assets/hdri/`.
- `public/assets/art/`: `key_art.jpg` (1344×756), `loading_bg.jpg` (1344×756), `splash_bg.jpg` (1344×756), `app_icon.png` (1024×1024 RGBA), `app_icon_src.jpg` (1024×1024), `wordmark.png` (3000×620 RGBA), `wordmark.svg`.
- `public/assets/environments/`: 6 × 1344×756 biome thumbnails (`himalayan_skies.jpg`, `desert_storm.jpg`, `pacific_horizon.jpg`, `midnight_city.jpg`, `emerald_valley.jpg`, `thunder_skies.jpg`).
- `public/assets/references/`: 6 reference images (`1920×1080`, except `ref_rafale.jpg` at `1280×720`).
- `public/assets/video/intro.mp4`: 4.79 MB MP4 cinematic opening.
- `public/assets/audio/`: `sky_dominance_theme.wav` (5.29 MB), `thunder_crack.wav` (282 KB).
