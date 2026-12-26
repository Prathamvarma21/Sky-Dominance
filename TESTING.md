# Testing & Quality Verification — SKY DOMINANCE

## 1. Automated Unit Tests
Run the core domain, heightmap, physics, and campaign tests:
```bash
npm run test:unit
```

## 2. TypeScript & Production Bundle Verification
```bash
npm run build
npm run preview
```
Open `http://localhost:4173` in Chrome/Safari/Edge. Verify:
1. Cinematic intro video (`intro.mp4`) plays cleanly while essential assets preload (`100%`).
2. Click/tap anywhere (or press `Space`/`Enter`) to transition smoothly into the live 3D Hangar scene with the starter aircraft rendered under industrial lighting.
3. All Main Menu actions (`Play`, `Campaign`, `Game Modes`, `World Map`, `Aircraft Hangar`, `Challenges`, `Settings`) navigate cleanly, and mobile browsers switch into horizontal-friendly layout (`Switch to Horizontal` prompt when opened in portrait).
4. In **Aircraft Hangar**, drag to orbit, pinch/scroll to zoom, toggle **DEV TESTING MODE (UNLOCK ALL)** or progress through **Operation Broken Horizon (30 Missions)**, switch across all 6 aircraft models, **10 liveries per jet**, and cosmetic wingtip trails/badges.
5. In **Campaign Briefing / Free Flight / 7 Game Modes / 15 Challenges**:
   - Inspect Mission Briefing cards, radio dispatch, rewards (`100/200/350 CR` + `+150 CR` first-clear + `+500 CR` boss bonus), and deploy.
   - Press `W/S` (pitch), `A/D` (roll), `Q/E` (yaw), `Shift/Ctrl` (throttle), `B` (boost), `Space` (pulse), `G` (landing gear), `C` (cycle all 5 camera modes), `R` (reset aircraft), `Esc` (pause).
   - Test **Photo Mode Studio** (`Game Modes -> Photo Mode`): freeze flight, adjust FOV/Exposure, switch unlocked CSS photo filters, hide UI, and capture real HD PNG screenshots.
   - Enable **Developer Perf Overlay** in Settings to verify real-time FPS, frame time, draw calls, triangle counts, and render scale.

## 3. Physical Android Device Testing
1. Ensure Android Studio / Android SDK (API 35) and JDK 21 are installed.
2. Build and deploy over USB debugging (`adb devices`):
   ```bash
   npm run build
   npx cap sync android
   cd android && ./gradlew installDebug
   ```
3. Verify on-device:
   - App locks to landscape orientation and enters full-screen immersive mode with zero address bar.
   - Multi-touch test: steer with the left virtual joystick while simultaneously sliding the right throttle or pressing `BOOST` / `PULSE`.
   - Test hardware Android **Back** button during gameplay (opens Pause), in Pause (resumes), and in submenus (returns to Main Menu).
   - Background the app (Home button) and resume to confirm Web Audio pauses cleanly and flight state pauses safely.
   - Force-close and reopen the app to verify IndexedDB + Capacitor Preferences save persistence.
