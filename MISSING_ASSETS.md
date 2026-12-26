# Missing & Optional External Assets Report — SKY DOMINANCE

All core gameplay, environments, 6 playable fighter aircraft, and 23 world/prop GLBs operate cleanly using real local files verified in `public/assets/`. The items below document assets that are **not supplied separately** as standalone custom downloads and specify exact filenames, formats, and budgets if you supply custom replacements later:

---

## 1. Custom Fictional Boss Models (`public/assets/models/bosses/`)

During development, the supplied **`unmanned_combat_aerial_vehicle.glb`**, **`1943_boeing_b-17g-60-ve_flying_fortress.glb`** (PBR-converted), and **`su57.glb`** (custom Ace livery) serve as real, high-detail multi-material GLB stand-ins for the three boss encounters. Supply custom sci-fi/futuristic GLB models at the paths below to swap them in automatically:

| Boss ID | Target Filename | Format | Target Triangles | Textures | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Boss 01: IRON GUARDIAN** | `public/assets/models/bosses/iron_guardian.glb` | glTF 2.0 `.glb` (`metallicRoughness`, Y-up, `-Z` forward) | 30,000–80,000 | 2K PBR (`albedo`, `normal`, `roughness`, `metallic`, `emissive`) | Large futuristic twin-boom stealth gunship; currently maps cleanly to `public/assets/models/aircraft/ucav_drone.glb` (`48m` heavy scale) + multi-node phase shield emitters. |
| **Boss 02: LEVIATHAN** | `public/assets/models/bosses/leviathan_fortress.glb` | glTF 2.0 `.glb` (`metallicRoughness`, Y-up, `-Z` forward) | 60,000–140,000 | 2K–4K PBR + emissive engines | Massive fictional airborne command fortress; currently maps to PBR-converted `public/assets/models/bosses/boeing_b17g_flying_fortress.glb` (`145m` colossal fortress scale). |
| **Boss 03: THE LAST ACE** | `public/assets/models/bosses/the_last_ace.glb` | glTF 2.0 `.glb` (`metallicRoughness`) | 40,000–90,000 | 2K–4K PBR | Elite crimson/obsidian rival fighter; currently uses custom obsidian/crimson Ace variant of `su57.glb` / `f22-raptor.glb`. |

---

## 2. World Props Not Included in Supplied Pack (`public/assets/models/`)

| Asset Purpose | Expected Filename | Format & Specs | Current Mitigation |
| :--- | :--- | :--- | :--- |
| **Animated Windsock** | `public/assets/models/airports/windsock.glb` | `.glb`, ~1,500 tris, orange/white striped fabric cone rigged on mast (`4m` height) | Built cleanly using custom wind-animated 3D tapered cone + steel pole beside runway 09. |
| **Mountain / Alpine Bush Pack** | `public/assets/models/vegetation/bush_01.glb` | `.glb`, `< 1,500` tris with alpha cutout twigs | Combined with `pine_tree_01.glb`, `fir_tree_01.glb`, and `boulder_lod.glb` real Poly Haven assets. |
| **KTX2 Transcoder Binaries** | `public/assets/basis/basis_transcoder.{js,wasm}` | Official Khronos Basis Universal transcoder files | Standard PNG/JPG compressed mipmapped textures + 1K/2K runtime tiers active across Desktop & Android. |

---

## 3. Spoken Voiceover Audio (`public/assets/audio/dialogue/`)

| Asset Purpose | Expected Directory / Format | Current Implementation |
| :--- | :--- | :--- |
| **Pre-recorded Voice Actor Lines** | `public/assets/audio/dialogue/*.ogg` or `.mp3` (44.1 kHz mono radio EQ) | Clean tactical Web Audio radio squelch/chirp synthesis paired with full mission/event subtitles in `DialogueManager.ts` (zero silent/broken links). |

---

## 4. Campaign Mission Thumbnails

All 7 requested campaign hero thumbnails are verified on disk under `public/assets/campaign/`:
- `first_wings.jpg` (Mission 01 & airfield circuits)
- `valley_run.jpg` (Mission 03, Mission 16 & alpine courses)
- `steel_horizon.jpg` (Mission 10, Mission 29 & naval carrier ops)
- `midnight_run.jpg` (Mission 11, Mission 23 & night metropolis)
- `thunder_strike.jpg` (Mission 12, Mission 15, Mission 28 & storm fronts)
- `leviathan.jpg` (Mission 25 heavy fortress boss)
- `sky_dominance.jpg` (Mission 30 finale)

All remaining campaign missions reuse matching high-res `public/assets/environments/*.jpg` imagery.
