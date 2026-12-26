# SKY DOMINANCE — Current Game & Asset Audit (Phase 1)

**Audit Date:** 2026-12-26
**Scope:** Complete code, UI, physics, mission/campaign, audio, persistence, Android/Capacitor, and 3D GLB asset inspection across `/Users/mac/SKY DOMINANCE`.

---

## 1. Executive Summary

SKY DOMINANCE already has a strong visual and technical rendering foundation: 6 real high-detail fighter aircraft GLBs (`F-22`, `Rafale`, `Su-57`, `F-35`, `Tejas`, `Su-30 MKI`), real-world 16-bit DEM heightmaps + Sentinel-2/USGS satellite orthos across 6 theaters, volumetric/layered cloud shaders, ACES Filmic IBL lighting, responsive flight physics, and Capacitor Android horizontal support.

However, as a **game**, most progression, mode, AI, briefing, boss, open-world, economy, challenge, and customization layers are either minimal stubs, disconnected from the UI, or rely on legacy fallback primitives instead of the 23 newly supplied world/boss/civilian GLBs.

---

## 2. System-by-System Audit

| System | Status | Verified Behavior & Concrete Gaps |
| :--- | :--- | :--- |
| **Main Menu (`MainMenu.ts`)** | Working | Live 3D Hangar background, centered desktop vertical rail, horizontal mobile grid. **Gaps:** `Play` jumps straight to Himalayan Free Flight; no Story Campaign status/rank summary; no `Photo Mode` direct clarity; `Exit to Main Menu` button only resets Hangar orbit. |
| **Aircraft Selection (`HangarView.ts`, `aircraftCatalog.ts`)** | Partial | Switching & previewing all 6 real GLBs works cleanly (`Orbit` + pinch zoom). **Gaps:** All 6 aircraft currently have `starterUnlocked: true` (no campaign unlock curve `Tejas -> Rafale -> Su-30MKI -> F-35 -> Su-57 -> F-22`); earlier edits removed stat bars, airframe showcase toggles, and livery selector; catalog only defines 2–3 liveries per jet instead of 10 unlockable texture/material variants. |
| **6 Fighter Aircraft GLBs (`AircraftAssetManager.ts`)** | Working | All 6 GLBs (`f22-raptor.glb`, `rafale.glb`, `su57.glb`, `f35.glb`, `tejas.glb`, `su30mki.glb`) validate cleanly with `extensionsRequired=[]`, auto-yaw alignment to `-Z`, metric normalization, animated control surfaces, gear animations, wingtip trails, and afterburner shock-diamond shaders. **Missing:** No distinct cosmetic trail choices or credit-unlockable skin textures. |
| **Campaign Screen (`CampaignView.ts`, `campaignMissions.ts`)** | Partial | Renders a scrollable tile grid with lock states and star counts (`20` missions currently). **Gaps:** Missing the 6-chapter / 30-mission **OPERATION BROKEN HORIZON** narrative; clicking Deploy skips the missing `BriefingView` (`ScreenRoute` lists `'briefing'` but no view class exists!). |
| **Mission Manager (`MissionManager.ts`)** | Partial | Supports basic `checkpoints`, `dogfight`, `survival`, `landing`, `recon_altitude`, `rescue_beacon`, `canyon_run`. **Gaps:** No reusable **ObjectiveManager** supporting sequential + parallel objectives, speed/altitude band holding, airborne collectibles, signal locator pulsing, follow-AI, escort friendly aircraft, boss phases, limited HUD (`Blackout`), or no-restart flags (`No Second Chance`). |
| **Game Modes (`FlightModesView.ts`)** | Broken (Partial) | Launching `arcade_dogfight` builds a skirmish mission, while **`air_racing`, `flight_training`, `survival`, and `landing_challenges` pass `mission: null`** and silently behave like Free Flight with zero rules, timers, or completion scoring! |
| **Challenges (`ChallengesView.ts`)** | Missing Gameplay | Currently displays Pilot Stats + 8 static Achievement cards ONLY. Zero playable challenges, zero timed leaderboards, zero daily deterministic seed challenge (`15+` required). |
| **AI System (`AIOpponentController.ts`, `FictionalCombatSystem.ts`)** | Partial | Spawns basic orbiting adversary frames (`su30mki`/`tejas`) that fire slow pulses. **Gaps:** Single hardcoded circular orbit behavior; no AI personalities (`Rookie`, `Standard`, `Aggressive`, `Defensive`, `Elite`, `Wingman`, `Transport`, `Civilian`); no ambient world traffic (commercial jets, helicopters, cargo ships, carrier ops, vehicles); no collision avoidance. |
| **Boss Encounters** | Missing | `0` bosses implemented. Required: **IRON GUARDIAN**, **LEVIATHAN**, and **THE LAST ACE** with multi-phase mechanics, boss HUD health bar, and cinematic intros. |
| **Flight Controls & Physics (`ArcadeFlightPhysics.ts`, `InputManager.ts`)** | Working | Smooth pitch/roll/yaw interpolation, bank-to-turn yaw coupling, throttle spool, afterburner energy, gear toggle, runway takeoff/touchdown detection, keyboard remapping, multi-touch orbit/pinch zoom. |
| **Collision Detection** | Working (Terrain) | Accurate DEM + procedural height sampling (`getCollisionHeightAtScenePosition`), carrier deck surface check (`Pacific Horizon`), runway touchdown vs impact damage. **Missing:** Ring/obstacle/ship/boss collision envelopes and escort proximity checks. |
| **Camera System (`CameraController.ts`)** | Working (Photo Partial) | All 5 cameras (`Chase`, `Cockpit`, `Cinematic`, `Wing`, `Orbit`) smooth-damped without rubber-band shake. **Gaps:** Photo Mode currently lacks live FOV slider, exposure slider, cinematic filters, hide-HUD toggle, and high-res screenshot download. |
| **Weather & Clouds (`WeatherSystem.ts`, `CloudRenderingSystem.ts`)** | Working | 8 gradual weather presets (`Clear`, `Sunrise`, `Sunset`, `Overcast`, `Fog`, `Rain`, `Thunderstorm`, `Night`), windshield rain shader, raymarched/layered clouds, lightning flashes. |
| **Open World Environments (`EnvironmentManager.ts`)** | Partial | Real 16-bit DEMs + satellite orthos + Poly Haven pine/fir trees + boulders + PBR runway markings work well. **Gaps:** Control tower, hangar shelters, aircraft carrier, and city skyscrapers still use primitive `BoxGeometry`/`CylinderGeometry` placeholders instead of the 23 newly supplied Sketchfab GLBs; no rotating radar, windsocks, ships, helicopters, ground vehicles, hidden collectibles, or interactive world map. |
| **Audio & Radio (`AudioManager.ts`)** | Partial | Synthesized jet turbine + afterburner roar + wind + rain + runway rumble + SFX + 60s orchestral theme + thunder wav. **Gaps:** No `DialogueManager`, no radio subtitle bar, no radio beep/click synthesis, no victory/failure fanfare trigger differentiation. |
| **Progression, Economy & Save (`ProgressionSystem.ts`, `SaveSystem.ts`)** | Partial | Dual IndexedDB + Capacitor Preferences + localStorage mirror works reliably. **Gaps:** `version: 1` save lacks `credits`, 7 Pilot Ranks (`Cadet`..`Sky Legend`), 10 liveries/jet, badges, photo filters, trail colors, challenge records, daily challenge completion, discovered world landmarks, and `developerMode` unlock toggle. |
| **Gameplay HUD (`FlightHUD.ts`)** | Partial | Minimal HUD with speed/Mach, altitude/AGL, heading, pitch ladder, objective box, and mini-radar. **Gaps:** Need optional score/timer/health/energy indicators styled cleanly without opaque grey rectangles, opponent indicators, boss health bar, objective completion banner, reward popup, and Mission 23 Blackout limited HUD mode. |
| **Mobile & Android (`MobileControls.ts`, `android/`)** | Working | Horizontal-friendly responsive CSS, `sensorLandscape` `AndroidManifest.xml`, virtual stick, throttle slider, multi-touch hold buttons, Capacitor CI APK workflow passing. **Critical Risk:** Unoptimized newly added `cargo_ship_09.glb` (90.8 MB / 2.85M tris) & `factory_industrial_installation.glb` (52.6 MB / 977K tris) would overload Android RAM/APK size if not optimized and lazy-loaded! |

---

## 3. Audit of Newly Supplied Models (`public/assets/models/*.glb`)

Inspecting all 23 newly added `.glb` files revealed exact technical specs & required fixes:

| Model File | Size | Triangles | `extensionsRequired` | Raw BBox | Critical Audit Note |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `1943_boeing_b-17g-60-ve_flying_fortress.glb` | 18.0 MB | 192,076 | `KHR_materials_pbrSpecularGlossiness` | `31.3 x 23.2 x 7.1` | **BLOCKER:** Three.js r175 removed SpecGloss extension; must convert to `metallicRoughness` GLB. |
| `cargo_ship_09.glb` | 90.8 MB | 2,853,144 | `[]` | `15.0 x 3.1 x 5.1` | **PERF BLOCKER:** 2.85M tris & >90 MB will crash mobile WebGL and bloat GitHub/APK; must optimize/decimate + scale to ~180m. |
| `factory_industrial_installation.glb` | 52.6 MB | 977,523 | `[]` | `388.6 x 380.4 x 125.9` | **PERF WARNING:** 52.6 MB / 977K tris (>50 MB GitHub warning); must compress embedded 16.6 MB textures + optimize mesh. |
| `industrial_oil_rig.glb` | 42.6 MB | 85,202 | `[]` | `106.3 x 95.8 x 53.7` | 29.9 MB embedded textures (`71` imgs); downscale oversized textures cleanly for faster web/mobile loading. |
| `soviet_aircraft_carrier.glb` | 32.2 MB | 373,037 | `[]` | `73955 x 573543 x 54546` | Huge unit scale (mm/cm); normalize to ~300m carrier length and optimize mesh/LOD. |
| `coast_guard_03_v2.glb` | 30.1 MB | 682,426 | `[]` | `11.9 x 3.1 x 4.8` | 682K tris (`43` imgs); normalize scale (~85m) & decimate background hull. |
| `atlas_h-400_loadmaster.glb` | 30.2 MB | 681,072 | `[]` | `1.0 x 1.0 x 0.3` | Normalized unit bbox `1.0`; scale to ~45m transport length & decimate for AI/escort FPS. |
| `residential_buildings_domestic_block.glb` | 25.0 MB | 472,418 | `[]` | `185.0 x 186.2 x 80.3` | 472K tris; optimize for instanced/district city placement. |
| `generic_civil_service_vehicles_pack.glb` | 21.6 MB | 92,707 | `[]` | `2736 x 10401 x 3070` | Split/normalized vehicle clusters (`ambulance`, `citybus`, service vehicles) for animated airfield traffic. |
| `military_aircraft_hangar_from_vrlse_afb_-_dk.glb` | 19.7 MB | 499,999 | `[]` | `31.1 x 7.5 x 46.6` | `KHR_materials_unlit`; normalize ground alignment & optimize for fast airfield streaming. |
| `airport_terminal_1_south_concourse.glb` | 13.0 MB | 7,678 | `[]` | `139.9 x 272.8 x 30.6` | Clean low polycount; scale & orient beside runway apron. |
| `skyscraper_pack.glb` | 11.8 MB | 111,934 | `[]` | `951524 x 968151 x 214252` | Huge CAD units; normalize to ~180m towers for Midnight City. |
| `aeroplane.glb` | 11.4 MB | 267,963 | `[]` | `1115.6 x 1115.9 x 244.5` | Ambient civilian airliner; scale to ~44m & optimize. |
| `sh-60b_seahawk_helicopter.glb` | 11.3 MB | 63,968 | `[]` | `1689.6 x 2196.3 x 647.2` | Ambient patrol helicopter; scale to ~19.7m. |
| `control_tower_san_francisco.glb` | 8.7 MB | 86,168 | `[]` | `25.1 x 23.9 x 57.0` | Clean meter-scale ATC tower! |
| `unmanned_combat_aerial_vehicle.glb` | 8.2 MB | 4,018 | `[]` | `305.0 x 48.5 x 198.5` | Ideal sleek UCAV for **Iron Guardian** boss wing/drone escort or stealth rival! |
| `reykjanes_lighthouse.glb` | 6.1 MB | 33,973 | `[]` | `46.5 x 53.1 x 25.8` | Coastal landmark for Pacific Horizon & Midnight City. |
| `telecommunication_tower_low-poly_free.glb` | 5.0 MB | 8,042 | `[]` | `4.1 x 20.6 x 4.5` | Ideal signal beacon tower for **Lost Signal** / **Sky Rescue** missions! |
| `bridge.glb` | 3.8 MB | 57,456 | `[]` | `790412 x 30636 x 42501` | Huge units; scale & align over canyon/river/harbor spans. |
| `c-18a_skylord_military_transport_aircraft.glb` | 1.6 MB | 29,719 | `[]` | `67.5 x 69.2 x 21.4` | Light, clean GLB — ideal for **Sky Escort** (`Mission 08`) & ambient airlift traffic! |
| `various_low-poly_street_lights.glb` | 0.6 MB | 10,931 | `[]` | `2.7 x 3.8 x 7.6` | Taxiway & city highway light props. |
| `freya.glb` | 0.2 MB | 2,700 | `[]` | `33.8 x 155.6 x 52.1` | Rotating airfield radar dish! |
| `runway_centreline_light.glb` | 0.2 MB | 3,360 | `[]` | `0.31 x 0.05 x 0.31` | Real 3D runway centerline/edge fixture (`KHR_materials_emissive_strength`). |

---

## 4. Phase 1 Priority Fix Queue

1. Organize all 23 new models into `public/assets/models/{aircraft,airports,hangars,vehicles,ships,buildings,vegetation,rocks,bosses}/`.
2. Convert `1943_boeing_b-17g-60-ve_flying_fortress.glb` from SpecGloss -> standard PBR `metallicRoughness` GLB.
3. Optimize oversized background meshes/textures (`cargo_ship_09`, `factory_industrial_installation`, `atlas_h-400_loadmaster`, `coast_guard_03_v2`, `industrial_oil_rig`, `soviet_aircraft_carrier`, `military_aircraft_hangar`, `residential_buildings_domestic_block`) via texture downscaling (preserving original fidelity at <=1024px for environment props) and spatial LOD decimation so every world model fits desktop & Android memory cleanly.
4. Fix broken `FlightModesView` non-campaign mode launches so `Air Racing`, `Flight Training`, `Survival`, and `Landing Challenges` launch genuine objectives instead of falling back to Free Flight.
5. Record all missing/optional custom assets explicitly in `MISSING_ASSETS.md`.
