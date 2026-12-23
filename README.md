# SKY DOMINANCE — RULE THE SKIES

A photorealistic 3D tactical fighter jet game built with **Three.js**, **TypeScript**, **WebGL 2 / GLSL shaders**, **Web Workers**, **Web Audio API**, **GSAP**, **IndexedDB**, and **Capacitor** for Android.

---

## Core Architecture (`src/`)

1. **Rendering Engine** (`src/core/RenderingEngine.ts`): WebGL 2 + WebGPU capability probe, ACES Filmic tone mapping, PMREM HDR image-based lighting, `HalfFloatType` `EffectComposer` selective bloom, and dynamic resolution scaling.
2. **Aircraft Asset Manager** (`src/aircraft/AircraftAssetManager.ts`): Lazy-loads glTF 2.0 binary `.glb` aircraft models (6 aircraft with LOD0–LOD3 + collision meshes), binds PBR metallic/normal/AO maps, applies custom liveries, and attaches Mach shock-diamond afterburner shaders.
3. **Arcade Flight Physics** (`src/aircraft/ArcadeFlightPhysics.ts`): Smooth-interpolated aerodynamic flight model with bank-to-turn yaw coupling, AoA velocity lag, energy-altitude exchange, runway takeoff/landing gear mechanics, turbulence, and terrain collision.
4. **Aircraft Controller** (`src/aircraft/AircraftController.ts`): Drives animated control surfaces, glTF landing gear clips, wingtip condensation vapor trails, and distance-based LOD switching.
5. **Camera Controller** (`src/camera/CameraController.ts`): 5 damped camera modes (`Chase`, `Cockpit`, `Cinematic`, `Wing`, `Free Orbit`) with velocity FOV expansion and restrained turbulence shake.
6. **Terrain Streaming System** (`src/world/TerrainStreamingSystem.ts` + `TerrainWorker.ts`): Web Worker chunk heightmap generation, distance-based terrain LODs, triplanar PBR rock/snow/grass/sand/urban shader blending, cloud shadow projection, and floating-origin world rebasing.
7. **Environment Manager** (`src/world/EnvironmentManager.ts`): 6 distinct 3D theaters (`Himalayan Skies`, `Desert Storm`, `Pacific Horizon`, `Midnight City`, `Emerald Valley`, `Thunder Skies`) with airfields, GPU-instanced pine forests, illuminated city skyscrapers, Gerstner/Fresnel oceans, and an offshore aircraft carrier.
8. **Weather & Volumetric Clouds** (`src/world/WeatherSystem.ts`, `src/world/CloudRenderingSystem.ts`): Gradual transitions across 8 weather profiles with 3D raymarched volumetric clouds (High/Ultra) and instanced layered billboard clouds (Low/Medium/Mobile).
9. **20-Mission Campaign & 8 Game Modes** (`src/config/campaignMissions.ts`, `src/gameplay/`): Free Flight, Campaign, Arcade Dogfight, Air Racing, Flight Training, Survival, Landing Challenges, and Photo Mode with fictional arcade combat pulses and AI drones.
10. **Audio, Input, Persistence & UI** (`src/audio/`, `src/input/`, `src/persistence/`, `src/ui/`): 4-bus Web Audio mixer + original 60s orchestral theme, remappable keyboard + multi-touch landscape mobile controls + gyroscope, IndexedDB + Capacitor Preferences save persistence, and military aviation HUD.

---

## Quick Start (Web)

```bash
npm install
npm run dev
```

Build production web bundle:
```bash
npm run build
npm run preview
```

Regenerate procedural PBR textures, GLB aircraft/hangar models, or orchestral audio:
```bash
npm run assets:all
```

---

## Desktop Controls (Default — Fully Remappable in Settings)

| Key | Action |
| :--- | :--- |
| `W / S` | Pitch Down / Up |
| `A / D` | Roll Left / Right |
| `Q / E` | Yaw Left / Right |
| `Shift / Ctrl` | Increase / Decrease Throttle |
| `B` | Afterburner Boost |
| `Space` | Fictional Arcade Pulse |
| `C` | Cycle 5 Camera Modes |
| `G` | Extend / Retract Landing Gear |
| `R` | Reset Aircraft |
| `Esc` | Pause / Resume |

---

## Android Build Workflow (Capacitor + Gradle)

> **Prerequisites:** JDK 21 (Temurin), Android Studio / Android SDK Platform 35, Gradle.

```bash
npm install
npm run build
npx cap add android   # only run if android/ directory does not yet exist
npx cap sync android
npx cap open android
```

### Generating Debug APK (CLI)
```bash
npm run android:debug
# Output: android/app/build/outputs/apk/debug/app-debug.apk
```

### Generating Signed Release AAB (Google Play)
Create an upload keystore outside the repository:
```bash
keytool -genkey -v -keystore ~/sky-dominance-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias skydominance
```
Build the signed `.aab` passing signing arguments or GitHub Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`):
```bash
cd android
./gradlew bundleRelease \
  -Pandroid.injected.signing.store.file="$HOME/sky-dominance-release.jks" \
  -Pandroid.injected.signing.store.password="YOUR_STORE_PASS" \
  -Pandroid.injected.signing.key.alias="skydominance" \
  -Pandroid.injected.signing.key.password="YOUR_KEY_PASS"
```
Output: `android/app/build/outputs/bundle/release/app-release.aab`.
