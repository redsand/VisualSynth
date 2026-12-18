# Generator Health Baseline — 2026-12-03

One-time health audit of the native (non-milkwave) generator catalog, recorded
once and to be fixed piecemeal (no repeat full-suite audits). Companion to
`docs/GENERATOR_EXPANSION_PLAN.md`.

## Compile health: 196/196 clean

`scripts/check-generators-compile.ts` (each generator compiled solo through the
real pipeline — one layer, DEFAULT_PROJECT base, 1.2s dwell):

> **196 generators, 0 failed to compile.**

No shader compile errors, no apply-time throws across the whole catalog.

## Registry parity: clean

- 196 shader blocks ↔ 196 registry entries; no dead blocks (a block whose id is
  absent from `GENERATORS` can never be activated), no duplicate ids.
- Locked in both directions by `tests/generatorShaderBlocks.test.ts` (the
  inverse no-dead-blocks test was added 2026-12-03).

## Known data-level findings (fixed 2026-12-03)

1. **Asset-driven generators render black when the asset is a file path on a
   `file://` page.** `loadImageAsset` sets `image.src = toFileUrl(asset.path)`
   with `crossOrigin='anonymous'`; a `file://` image fails to load and
   `onerror` silently substitutes a 1×1 empty texture → black output, while
   diagnostics report the generator as enabled + uniforms bound. The live
   projects avoid this by storing the data URL in BOTH `asset.path` and
   `asset.embeddedData`. Rule for any generated/test project: use data URLs,
   not file paths.
2. **`gen-signal-noise` was missing from `ASSET_LAYER_IDS`** (renderer
   index.ts): glRenderer's texture-unit map and `AssetLayerId` support it, but
   the per-frame scene-sync only binds ids in that list, so Signal Noise could
   never receive its asset on the preview canvas. Fixed by adding it (plus its
   blend-mode/audio-react default entries).
3. **Zero-macro engines hide the Scene Macros hero.** A project with
   `activeEngineId: 'engine-radial-core'` (DEFAULT_PROJECT) has no engine
   macros, so the Performance tab hides all macro knobs. The live show uses
   `engine-none` (falls back to the full 8-knob set). Generated/test projects
   should use `engine-none`.

## Ground-truth audit (2026-12-03, fake audio, preview canvas, 2/8/30s windows)

206 scenes, 2 shards. **170 clean, 36 flagged.** Raw JSON:
`generator-audit-results/shard{0,1}/results-shard{0,1}of2.json`.

**Wave 1 findings (mine — fixed same day):**
- `gen-laser-fan` (195) + `gen-searchlight` (198): BLACK — both pivots sit
  below the frame, but the angle reference was `atan(p.x, -p.y)` (the
  above-frame form), pointing every beam ~π rad off-screen. Fixed to
  `atan(p.x, p.y)`; verified below.
- `gen-blinder-wash` (205): too dim at defaults (yMax 16–46 vs bar 48) —
  the flash-safe redesign overcorrected. Brightness raised; flash re-audit
  required.

**Inspection-project data issues (fix in create-all-generators-project.ts):**
- `viz-*` scenes (105/106/107): BLACK — the visualizer overlays are gated by
  `project.visualizer.enabled`; scenes must enable it in their look.
- Variant recipes binding the test asset to `layer-plasma` bases (013 Liquid
  Metal, 043 Tunnel Warp Spiral): BLOWN (avg 187–222) — plasma + asset in
  screen blend saturates. Variant scenes should not bind the asset to
  plasma/spectrum bases (procedural output, matching quick-add behavior).

**Legacy transient/sparse (verify, likely event-driven):** Firework (192),
Electric Arc (57), Shape Burst (102), Metaball (159), Pixel Rain (136),
Wormhole Portal (9 — portals are interactive/spawned).

**Legacy true BLACK (real defects, fix piecemeal):** Ink Flow (6), Ink: Neon
Flow (18), Particle Swarm (30), Radar HUD (36), Wormhole Core (44), SDF Scene
(50), Morphing Geometry (116), Spectral Apparition (120), Bio-Luminescent
Forest (109), Neon Cityscape (113), Mycelium Growth (100 — decays to black
over dwell: 148→86→16).

**Legacy BLOWN (real defects):** Fractal Bloom (38), Aurora Chord (82),
Glow Worms (92), Reaction Diffusion (150 — 229/235 flat), Raymarch Terrain
(154 — 235 flat white), Fractal Tunnel (63), Pixel Sort (180 — plus
safe-mode).

**Dark-by-design (flagged for the USER to judge, not auto-dropped):**
Victorian Crypt (119), Candlelight Vigil (123), Eternal Darkness (127) — the
gothic set is authored dark; Eternal Darkness is near-black on purpose.

**Safe-mode latched (solo re-audit before retiring, per the cluster
pattern):** Pixel Sort (180), Firework (192), Searchlight (198 — was the
atan black; re-verify after fix).

**Expected non-issues:** Visualizer: Off (104) — black is the product.

## User inspection round 2 (2026-12-03) — findings & fixes

11. **Variants were fake variety.** The quick-add for most `variant-*` picker
    entries spawned retuned BASE layers — ten of them retuned plasma — so
    "Kaleido Shards (Iris)", "Fractal Bloom (Ember)", "Tunnel Warp (Spiral)",
    "Nebula Drift (Cold)" etc. all rendered as near-identical plasma (user:
    "scene 43 same as 35"). Meanwhile 13 variant shader blocks with genuinely
    distinct looks (kaleido iris segments, spiral tunnel, ember fractal…)
    sat unwired in the registry — same defect class as particle-swarm-bloom.
    Fixed: 13 blocks wired with registry entries (opacity + speed params,
    speed uniform + `t *= max(uSpeed, 0.1)` injected), quick-add converted to
    direct variant layers (`applyVariantLayerById`), FX-stack variants keep
    their effect tweaks. The other 10 variant blocks are `return vec3(0.0)`
    stubs — their recipe presets ARE the design (Vortex vs Liquid Metal are
    legitimately different plasma tunings) and stay recipe-based. Wiring the
    10 stubs with real distinct shaders is future wave work.
12. **Speed controls (user: "control the speed of movement, not just
    opacity").** `speed` params added to: all 13 wired variants, neon
    wireframe, particle swarm, glitch datamosh (default slowed to 0.6 per
    user "moves too fast"). **Beat sync:** `uBeatPulse` (the beat envelope)
    is now declared in the shared preamble and uploaded every frame — any
    generator can beat-sync. Datamosh exposes `beatSync` (glitches fire only
    on beat pulses when on).
13. **Global Audio Reaction control** (user request): project-level
    `audioReaction` (0.15–1, default 1 = instant). EMA-smooths the audio
    envelope that feeds VISUALS only (rms/peak/bass/mid/treb/…Att/spectrum)
    with tau = 0.5·(1/reaction − 1) seconds (~2.8s glide at minimum). UI
    meters and audio-triggered scene switching stay on raw audio. Slider in
    the Performance tab (Macros → Audio Reaction, label shows glide seconds).
14. **Fire Rain failed its flash audit** (5 flashes/sec — dense fast ember
    heads crossing regions). Defaults retuned (density 48→32, speed 1→0.6,
    softer heads). Re-audit pending in the verification chain.
15. **SDF scenes were config-gated** (scene 050 black, user-confirmed): the
    SDF generators need `sdf.enabled` — inspection scenes now enable it,
    same class as the viz-* fix.
16. **User-confirmed blacks converging with the audit:** 36 Radar HUD, 44
    Wormhole Core, 48 Particle Field, 50 SDF Scene, 57 Electric Arc (sparse
    transient) — all on the triage list above. 48 Particle Field passed the
    fake-audio audit but is black under the user's real audio — real-audio
    inspection catches what the harness misses.
17. **Ops:** four zombie puppeteer browsers (~88% CPU each) from completed
    audit runs starved the machine mid-session; killed by PID. One of my
    transform scripts hung on catastrophic regex backtracking — killed by
    PID, redone line-wise.

## Bugs found during user inspection (2026-12-03, fixed same day)

4. **Macro rows/hero gated on engine slot count, not project macros.**
   `initMacros` marked every project macro beyond the active engine's slot
   count as inactive — but no engine defines more than 5 slots and
   `engine-none` defines 0, so project macros with real targets
   (effects.bloom, particles.glow, …) were grayed out under engine-none and
   3+ were grayed under every engine. Fixed: a row is active if it is an
   engine slot OR has targets; the Energy/Motion/Color/Density hero is now
   governed by the project's macro list (it mirrors project macros 1–4).
5. **Plasma rendered flat/static for any layer relying on default params.**
   Two `complexity` conventions coexist in saved projects (normalized 0..1
   and legacy octave counts 1..9), and the shader's octave loop
   (`if (i > uPlasmaComplexity) break`) broke on the first iteration for any
   value < 1 — a constant `getPaletteColor(0.5)`, solid color, no movement.
   Registry default 0.5 + the 0..1 range meant every default-relying layer was
   broken (some live-show scenes carry 0.48–0.8 values and were silently
   flat). Fixed in the shader: values ≤1 scale to 1..9 octaves, legacy values
   clamp to 1..9. Verified: scene 001 spread 129, motion 76–104 luma/sec.
6. **Strobe policy:** `gen-strobe` and `gen-strobe-curtain` are hidden from
   the picker and excluded from the inspection project (user policy — no
   strobing scenes, medical; see memory). Strobe-curtain is withdrawn from
   the Wave 1 roster (12 shipped).
7. **Variant-* picker entries are recipes, not generators.** The quick-add
   instantiates BASE layers with tuned params (some stack two layers; two are
   global-FX tweaks). A layer carrying the variant id itself gets its Enabled
   flag but no param uniforms — Opacity stays at the GL default 0 → **black**.
   The inspection project now models the recipes exactly (mirroring the
   quick-add handlers in index.ts). Verified: Liquid Metal avg 147, Neon Bars
   47, Canyon Fold max 115, all previously black.
8. **`variant-particle-swarm-bloom` had no registry entry at all** — the
   app's own quick-add created a permanently-black layer (same mechanism as
   #7). Added the `particle-swarm-bloom-variant` registry type (opacity
   default 0.9) + id/reverse mappings; now renders (max 251).
9. **GL spam: "Offset overflows texture dimensions" (user-reported).**
   `ensurePreviousFrameTextureSize` compared raw `canvas.width/height` against
   the cache, so a zero-sized canvas (hidden pane / pre-layout window) hit
   `0 === 0`, skipped allocation, and every `clearHistory` texSubImage2D wrote
   into a texture with no storage — errors every frame until the "too many
   errors" suppression kicked in. Fixed by caching the ALLOCATED size
   (≥1) instead of the raw canvas size.
10. **Mixer tab had no palette panel.** Performance carries a right-side
   Color Palette grid; the Mixer's right pane had only Scene FX. The same
   grid now renders in both panes (one renderer paints both, kept in sync on
   every palette change).

## Wave 1 gate results (2026-12-03)

- **Compile: 209/209 clean** through the real pipeline (196 baseline + 13
  Wave 1 lighting generators).
- **Flash audit (`audit-flashing-v2`, 9s/scene, fake audio, bass verified
  0.169..0.762):**
  - `gen-strobe-curtain` — PASS first try, 3/s (designed rate cap 2.7/s held).
  - `gen-blinder-wash` — **FAILED v1 design at 7 red flashes/sec**: the RMS
    uniform itself ripples at audio rate, so "smoothed RMS" brightness
    modulation still swings a whole-frame wash ~0.27 relative luma. Fixed by
    removing instantaneous-audio brightness modulation entirely: a slow swell
    oscillator carries the look, audio only trims amplitude (≤5% at default
    sensitivity). **Re-audited: PASS, 2/s.** Lesson for flash-class
    generators: never brightness-modulate large screen areas from raw
    `uRms`/`uPeak`; audio may only trim amplitude below the transition-depth
    threshold.

## Inspection project

`all-generators.project.json` (repo root) — 195 scenes, one per visible
generator, manual triggers, particles off, 11 asset-driven scenes bound to a
bundled test image (data URL), per-scene `look` so palette/macro panels stay
live. Rebuild any time:

```bash
./node_modules/.bin/ts-node --transpile-only scripts/create-all-generators-project.ts
./node_modules/.bin/ts-node --transpile-only scripts/validate-project.ts all-generators.project.json
```
