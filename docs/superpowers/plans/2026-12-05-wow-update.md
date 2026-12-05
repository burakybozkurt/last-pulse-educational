# Last Pulse "Wow" Update Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix bugs, raise performance headroom and add the 22 spec features so the game demos impressively on any laptop.

**Architecture:** Each feature lives in a focused new module under `src/systems/` or `src/world/`, constructed in `VadiKacisiGame` (src/main.js) and ticked from `_step(dt)`; `main.js` only wires. Rendering goes through a new `PostFX` wrapper instead of `renderer.render`.

**Tech Stack:** Three.js 0.172 (+ `three/examples/jsm` addons), Vite 6, Electron 45, WebAudio, Gamepad API.

**Spec:** docs/superpowers/specs/2026-12-05-wow-update-design.md

## Global Constraints
- No new npm dependencies.
- Branch `feat/wow-update`; one commit per task; `main` untouched.
- Low-poly look kept; every feature must keep ≥50 FPS on mid laptop (verified by `renderer.info.render.calls` not exceeding the Task 1 baseline by >25%).
- Every effect respects the graphics quality setting (`low` disables post-fx / weather particles / real lamp lights).
- All UI text in Turkish.
- Verification (no test infra by spec non-goal): `npm run build` passes, game runs in playwright with zero new console errors, screenshot reviewed for visual quality.

## Review Focus
- Level restart / respawn from checkpoint / return to base: every new system must reset or dispose (no duplicated horde, lamps, rain after restart). Check by restarting 3× and comparing `renderer.info.memory.geometries`.
- Window resize while post-fx active: composer and bloom must resize (test: resize 1600→1000 px, screenshot not stretched).
- Pause / modal open (garage, dialogue, tutorial): slow-mo, finale timer, weather and horde must freeze.
- Low quality preset: no composer, no real lamp lights, rain count reduced.
- Leaper latched while player exits vehicle or vehicle breaks down: leaper must detach cleanly.

---

### Task 1: Bug sweep + performance baseline
**Files:** Modify as found (`src/world/terrain.js`/`worldBuilder.js` for river banks, `index.html`/`src/styles.css`/`public/ui/lp-ui.css` for HUD overlap), Create `public/favicon.png` (+ link in index.html, lab.html).
- [ ] Play every mode in playwright (level 1 drive, on foot, checkpoint, base, cabin, garage, dialogue, death, restart); log bugs + console errors.
- [ ] Record baseline `renderer.info` (calls/tris/geometries) at start and mid-level.
- [ ] Fix each bug; re-screenshot.
- [ ] Commit `fix: bug sweep`.

### Task 2: Performance + adaptive quality
**Files:** Create `src/systems/adaptiveQuality.js`; Modify `src/main.js` (renderer setup, `_applyGraphicsQuality`, `_loop`), `src/world/worldBuilder.js`.
**Interfaces:** Produces `class AdaptiveQuality { constructor({onChange}); sample(dtSec): void; get level(): 'high'|'medium'|'low' }` — downgrades after 2 s average frame > 22 ms, upgrades never automatically above user setting.
- [ ] Merge/instance repeated static props, tighten shadow camera to follow player.
- [ ] Wire AdaptiveQuality → `_applyGraphicsQuality`.
- [ ] Verify draw calls dropped vs baseline; commit.

### Task 3: PostFX
**Files:** Create `src/systems/postFX.js`; Modify `src/main.js` (replace `renderer.render(scene,camera)` in loop and resize handler).
**Interfaces:** `class PostFX { constructor(renderer, scene, camera); setSize(w,h); setEnabled(bool); setBloom(strength); setGrade(id:'level_1'|'level_2'|'level_3'|'demo'); setDamage(0..1); setPulse(0..1); setFlash(0..1); render(dt) }`.
- [ ] RenderPass → UnrealBloomPass (half res) → one ShaderPass (grade/vignette/grain/chromatic/damage/pulse/flash) → OutputPass.
- [ ] Emissive materials (headlights, fire, lamps) above bloom threshold.
- [ ] Screenshot day + night; commit.

### Task 4: Weather
**Files:** Create `src/systems/weather.js`; Modify `src/main.js`, `src/audio.js` (thunder synth `playThunder(distance)`).
**Interfaces:** `class WeatherSystem { constructor(scene, camera); setMode('clear'|'rain'|'storm'); update(dt, focusPos, paused); onLightning: (intensity)=>void; dispose() }`.
- [ ] Instanced rain streaks around camera, splash-free; storm adds lightning (PostFX.setFlash + light boost) and thunder after 0.4–2 s.
- [ ] Level 2/3 and night random rain; commit.

### Task 5: Street lamps
**Files:** Create `src/world/streetLamps.js`; Modify `src/world/worldBuilder.js`, `src/main.js`.
**Interfaces:** `buildStreetLamps(group, rand, getRoadCenterX, getTerrainHeight, startZ, goalZ) → { update(dt, focusPos, darkness), dispose() }`.
- [ ] 55% on / 25% flicker / 20% broken; InstancedMesh poles; emissive bulbs; cone + ground glow; 5 pooled PointLights to nearest lit lamps.
- [ ] Night screenshot; commit.

### Task 6: Visible horde
**Files:** Create `src/systems/hordeWall.js`; Modify `src/main.js`, `src/audio.js` (`setHordeProximity(0..1)`), `src/systems/minimap.js`.
**Interfaces:** `class HordeWall { constructor(scene, getTerrainHeight, getRoadCenterX, quality); update(dt, hordeZ, focusPos); dispose() }`.
- [ ] 320 instanced zombies, shader walk cycle, dust particles; roar volume by gap; commit.

### Task 7: Impact juice + heartbeat
**Files:** Create `src/systems/impactFX.js`; Modify `src/main.js` (ram hit handler, `_step` timescale), `src/audio.js` (`playHeartbeat`, `setTension(0..1)`).
**Interfaces:** `class ImpactFX { constructor(scene, ui); launchBody(zombieMesh, velocity); splat(intensity); requestSlowMo(duration, scale); get timeScale(); update(realDt) }`.
- [ ] Ragdoll-like flight + spin + bounce; slow-mo on combo ≥3; windshield splat overlay; heartbeat + pulse at low health; tension music; commit.

### Task 8: World dressing + model quality
**Files:** Create `src/world/ruins.js`; Modify `src/world/worldBuilder.js`, `src/world/props.js`.
**Interfaces:** `buildRuins(group, rand, ctx) → { colliders: Array, dispose() }`.
- [ ] Ruined cabins + abandoned cars along road; vertex-colour variation on trees/rocks; commit.

### Task 9: Zombie variety
**Files:** Modify `src/entities/enemyClasses.js`, `src/entities/zombie.js`, `src/entities/characterMeshes.js`, `src/config.js`, `src/main.js`.
**Interfaces:** `class LeaperZombie extends BaseZombie` (states stalk→crouch→leap→latched), `class ArmoredZombie extends BaseZombie`; main gets `onLeaperLatch(leaper)` / shake-off by steering reversals.
- [ ] Appearance variation (palette, scale, accessories); commit.

### Task 10: Tutorial
**Files:** Create `src/systems/tutorial.js`; Modify `index.html`, `src/styles.css`, `src/main.js`, `src/systems/saveManager.js` (`tutorialDone`).
- [ ] Steps: drive → nitro → drift → horn → exit/enter → loot → rescue → escape; skip button; menu replay; commit.

### Task 11: Checkpoint garages
**Files:** Modify `src/world/checkpoints.js` (garage structure + interaction zone), `src/main.js` (`openGarage('checkpoint')` field mode, pause horde).
- [ ] Swap among unlocked vehicles keeping position; buy upgrades from bank + run loot; commit.

### Task 12: Finale + stats + achievements
**Files:** Create `src/systems/finale.js`, `src/systems/achievements.js`; Modify `src/main.js` (`endGame`), `index.html`.
- [ ] 45/60/75 s hold-out, helicopter, then endGame; run stats panel; achievements toast + persist; commit.

### Task 13: Quick demo + gamepad
**Files:** Create `src/systems/gamepad.js`; Modify `index.html`, `src/main.js`.
- [ ] "HIZLI DEMO" menu button: night + storm + level 1 mid; Gamepad mapping + vibration; commit.

### Task 14: Final audit
- [ ] Full playthrough, restart ×3 leak check, low-quality check, build, update teacher doc statuses.
