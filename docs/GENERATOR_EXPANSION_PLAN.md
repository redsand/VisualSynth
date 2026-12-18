# Generator Expansion Plan — High-Volume Live-Show Layer Library

**Goal:** grow the native (non-milkwave) generator catalog with a large volume of
show-grade layers inspired by EDM mainstages, rock events, and live venue
production — with every addition passing the same quality gates as the live show.

**Scope:** `gen-*` / `layer-*` shader-block generators only. Milkwave presets are
out of scope (separate track). The fx-* post stack and Expressive FX are
consumers/companions of this work, not targets.

---

## 1. Current inventory review (195 visible generators)

Grouped by visual family (counts approximate, from `GENERATORS` in
`src/shared/generatorLibrary.ts`):

| # | Family | ~Count | Examples |
|---|--------|--------|----------|
| 1 | Legacy layers + variants | 21 | plasma, spectrum, origami, glyph, inkflow, topo, portal, weather |
| 2 | Geometric / pattern | ~30 | kaleido-shard, mandala, truchet, penrose, voronoi, moire, spirograph, phyllotaxis, stained-glass, droste, hypercube |
| 3 | Space / tunnels | ~20 | tunnel-warp, wormhole-core, infinite-wormhole, warp-drive, nebula-drift, starburst-galaxy, orbital, constellation |
| 4 | Particles / swarms | ~11 | particle-swarm, particle-vortex, boids, flow-field, glow-worms, pixel-dust |
| 5 | Fluid / organic | ~17 | organic-fluid, caustic-liquid, lava-flow, ferrofluid, mycelium, metaball, deep-ocean, ripple-pond |
| 6 | Glitch / analog | ~14 | vhs-scanline, glitch-datamosh, pixel-sort, ascii-stream, digital-rain-v2, halftone, barcode, chromatic-aberr |
| 7 | Audio viz | ~12 | analog-oscillo, speaker-cone, equalizer-matrix, spectrogram, audio-geometry, audio-dna, viz-* |
| 8 | Stage energy | ~12 | laser-beam, strobe, pyro-burst, firework, lightning, electric-arc, god-rays, volcano |
| 9 | Gothic / rock set | 10 | crimson-veil, blood-moon-rise, gargoyles-awake, victorian-crypt, eternal-darkness |
| 10 | Arcade / retro set | 10 | 8bit-grid, arcade-invaders, chiptune-wave, boss-health, dungeon-tiles |
| 11 | Dataviz set | 6 | choropleth-wave, sankey-flow, radial-bar, hillshade, terrain-hypsometric |
| 12 | Asset-driven | 11 | media overlay, signal-noise, asset-vortex/slices/polar/mosaic/ripple/scatter/echo |
| 13 | Terrain / city | ~7 | topo, freq-terrain, raymarch-terrain, neon-cityscape, urban-rhythm |
| 14 | Utility | 4 | viz-off, SDF simple/scene, typography-reveal |

**Strengths:** strong abstract/procedural depth (families 2–7), two themed
campaign sets (gothic, arcade), proven asset-driven family.

**Gaps vs live-show vocabulary:** the catalog is rich in *abstract screensaver*
imagery but thin on *stage vocabulary* — the things an audience at a real show
recognizes. Missing or underweight: lighting-rig emulation (moving-head beams,
laser fans/sheets, gobos, blinders, mirrorball), LED-wall content (chases,
strips, running text), moment design (drops, risers, countdowns, confetti/CO2),
fire/atmosphere drama for rock (flame walls, ember storms, fog + beams), trance
conventions (gated color blocks, sequencer grids, sidechain pump, eclipse/sun
imagery), and venue utility (curtains, marquee, dance-floor tiles, lyric/credit
text). Section 3 turns this into concrete wave lists.

**Health check (done, 2026-12-03):** `scripts/check-generators-compile.ts` ran
over all blocks — **196/196 compile clean**; registry parity clean (no dead
blocks, no dupes; inverse parity test added). Findings and the pending visual
audit live in `docs/generator-health.md`. An inspection project with one scene
per generator is available at `all-generators.project.json` (open in the app;
manual triggers, particles off, asset-driven scenes bound to a bundled test
image, per-scene look so palette/macro panels stay live).

## 2. How a generator is implemented (the recipe)

Full detail lives in `docs/dynamic-shader-compilation.md`; the operational
checklist for adding `gen-x`:

1. **`src/shared/generatorShaderBlocks.ts`** — append one
   `GeneratorShaderBlock { id, uniforms, functions, mainCall }`.
   - First uniform must be `uniform float u<Prefix>Enabled;` (prefix parsed at
     runtime by `genUniformResolver`); always include `u<Prefix>Opacity`.
     Param uniforms are `u<Prefix><ParamId-capitalized>`.
   - `functions`: entry `vec3 fn(vec2 uv, float t)`, palette via
     `getPaletteColor(t)`, return `col * u<Prefix>Opacity`.
   - `mainCall`: `if (u<Prefix>Enabled > 0.5) color += fn(effectUv, uTime);`
   - Audio vocabulary: `uRms`, `uPeak`, `uSpectrum[64]`, `uTrailSpectrum[64]`,
     `uWaveformTex`; locals `low`/`mid`/`high` are in scope at the injection
     point (mainCall only). No uBass/uBeat uniforms exist.
2. **`src/shared/generatorLibrary.ts`** — add to the `GeneratorId` union AND the
   `GENERATORS` array (one entry, dedupe).
3. **`src/shared/parameterRegistry.ts`** — all three: `PARAMETER_REGISTRY`
   LayerTypeDef, `'gen-x': 'x'` in `getLayerType().idMapping`, `'x': 'gen-x'` in
   `buildLegacyTarget().reverseMapping` (else mod-matrix/MIDI targets break).
4. Optional: `getRecommendedRole()` in `RenderGraph.ts`, and a
   `tests/newGenerators.test.ts`-style param-mapping test.

**Gate that enforces it:** `tests/generatorShaderBlocks.test.ts` fails if a
`GENERATORS` entry has no block. (There is no inverse test — one should be
added, see §5.)

## 3. The build — five waves of show-grade generators

~59 new generators in 5 themed waves of 10–13, each wave ending with the full
gate suite (§5) before the next starts. Every wave also ships 3–5 parameter
variants of its best performers (the existing `variant-*` pattern) — cheap
multipliers that deepen the library without new shaders.

### Wave 1 — Lights, Beams & Lasers (EDM mainstage lighting rig)
The single biggest gap: the audience-facing vocabulary of a festival stage.
- `gen-laser-fan` — sweeping laser fan sheets, BPM-synced
- `gen-laser-tunnel` — concentric receding laser rings
- `gen-beam-array` — moving-head beam wall, sweeping in sync (Sharpy-wall look)
- `gen-gobo-projector` — rotating gobo patterns projected through haze
- `gen-mirrorball` — classic disco ball facet sparkle
- `gen-scanner-sweep` — crossing scanner sweeps
- `gen-searchlight` — sky-beam searchlights crossing
- `gen-blinder-wash` — white blinder hit wall ⚠ flash-capped, audit-gated
- `gen-spotlight-circle` — follow-spot pool with silhouette
- `gen-led-chase` — LED wall chase patterns, beat-synced
- `gen-led-strip` — pixel strip arrays running
- `gen-led-matrix` — pixel-mapped matrix pulse field
- `gen-strobe-curtain` — row-curtain strobe ⚠ flash-capped, audit-gated

### Wave 2 — Moment Design (drops, builds, payoff)
- `gen-drop-shockwave` — kick-impact ring + debris burst
- `gen-riser` — accelerating upward build visual
- `gen-countdown` — big beat-synced countdown numbers (MIDI-triggerable)
- `gen-confetti-cannon` — confetti burst barrage
- `gen-co2-jet` — CO2 blaster plume columns
- `gen-beat-ring` — pulse rings emitted on kick
- `gen-hands-up` — procedural crowd silhouettes, hands raised
- `gen-crowd-wave` — crowd wave motion field
- `gen-singalong` — giant hype/singalong words (typography family)
- `gen-blackout-slam` — blackout + re-entry slam ⚠ flash-gated
- `gen-pyro-finale` — end-of-set barrage
- `gen-mc-hype` — hype-text strobe bursts ⚠ flash-capped

### Wave 3 — Rock, Fire & Atmosphere
- `gen-flame-wall` — wall of fire behind the band
- `gen-ember-storm` — swirling embers
- `gen-fire-rain` — burning rain fall
- `gen-ash-fall` — slow ash fall (ballads)
- `gen-fog-bank` — rolling fog layers
- `gen-smoke-beams` — volumetric haze + light beams (god-rays family, beam-driven)
- `gen-rain-storm` — heavy rain with lightning flashes ⚠ flash-capped
- `gen-truss-lights` — stage rigging/truss with fixtures
- `gen-amp-stack` — amplifier wall silhouette
- `gen-color-wash` — single-hue lighting wash (red/blue/white via param)
- `gen-burning-skull` — skull engulfed in flame
- `gen-lightning-storm` — rolling cloud-to-cloud barrage

### Wave 4 — Trance, Techno & Progressive Depth
- `gen-supersaw` — stacked saw-waveform walls
- `gen-trance-gate` — audio-gated color blocks ⚠ flash-capped, safe defaults
- `gen-sequencer-16` — 16-step grid lighting, pattern-synced
- `gen-drum-pads` — pad grid hit lighting
- `gen-eclipse` — mainstage eclipse imagery
- `gen-horizon-sun` — big sun on the horizon
- `gen-julia-morph` — Julia-set morph (complements gen-mandelbrot)
- `gen-hypnotic-spiral` — rotating techno spiral
- `gen-sidechain-pump` — whole-frame breathing pump on kick
- `gen-tunnel-rings` — accelerating ring tunnel (build moments)
- `gen-psy-fractal` — psytrance fractal zoom

### Wave 4.5 / Wave 5 — Venue Polish & Utility
- `gen-stage-curtain` — curtain reveal
- `gen-marquee-bulbs` — bulb marquee framing
- `gen-disco-floor` — checkered dance-floor light tiles
- `gen-venue-haze` — haze gradients + beam accents
- `gen-lyric-scroll` — bottom-third scrolling lyric/text line
- `gen-credit-roll` — end-of-night credit roll
- `gen-logo-stinger` — asset-based logo burst (supportsAsset)
- `gen-photo-mosaic` — asset-based photo wall (crowd photos; supportsAsset)
- `gen-projector-reel` — film projector flicker/grain for interludes
- `gen-spotlight-duo` — two follow spots crossing

## 4. Quality bar — definition of done for every new generator

A generator is "done" when ALL of:
1. **Compiles solo** through the real pipeline
   (`check-generators-compile.ts`, zero errors, renders non-nothing).
2. **Visible & not blown** per ground truth: YMAX ≥ 48, YMAX-YMIN ≥ 16,
   YAVG < 200 — verified via screenshots/ffmpeg, not just readPixels 9-point
   sampling (known to under-detect).
3. **Survives dwell**: renders at 2s / 8s / 30s without decaying to black or
   white (`audit-engines.ts` shot cadence), and shows motion (frame-diff
   blend YAVG).
4. **Flash-clean** (`audit-flashing-v2.ts`, per-frame + regional + red flash).
   Strobe-class generators must ship with intensity caps and still pass.
5. **Cost-bounded**: fits its declared cost tier (single-pass low tier
   preferred; anything multi-sample labeled), no safe-mode fallbacks, no
   hang-class behavior (60s watchdog).
6. **Distinct**: not a near-duplicate of an existing generator (similarity
   check against the library before acceptance).
7. **Human-approved**: contact sheet + inspection-project scene reviewed;
   borderline cases flagged to the user, never silently dropped.
8. **Registered completely**: all three files of §2 + param-mapping test green.

## 5. Tooling & cadence (build once, reuse everywhere)

**New tooling (one-time, before Wave 1):**
- `scripts/scaffold-generator.ts --id gen-x --prefix X --params a,b,c` — emits
  the shader block skeleton, library entries, registry entries, and test stub,
  enforcing the naming rules mechanically instead of by hand.
- Inverse parity test: every `GENERATOR_SHADER_BLOCKS` id has a `GENERATORS`
  entry (the forward test exists; the inverse does not).
- `docs/generator-health.md` — the one-time health audit of all 195 current
  generators (compile check + inspection results), saved once and fixed
  piecemeal — no repeat full-suite audits.
- Per-wave contact sheets (`scripts/contact-sheet.ts`) for human review.

**Per-wave cadence (release-batched, no per-fix DMGs):**
1. Scaffold wave's generators; author shaders.
2. `vitest` block/parity/resolver tests + new param tests.
3. `check-generators-compile.ts` — all wave generators green.
4. Rebuild `all-generators.project.json` (or a wave project), audit with
   `audit-project.ts` (validate the project loads first), screenshots via
   `capture-screenshots.ts` → contact sheet → **user review pass**.
5. Flash audit for any ⚠ generator; cap or exclude.
6. Compose wave winners into scene presets (below), run end-to-end audits,
   then batch-release: verify, bump version, build once.

**Live-test hygiene (hard rules from past incidents):** record PIDs and kill
by PID only; check power/battery + quit live app before GPU-heavy audits;
verify kill before relaunching batch testers.

## 6. Composition — generators are ingredients, scenes are the product

New generators earn their keep when stacked. After each wave:
- Build 3–5 **scene presets** per wave combining wave generators as
  core/support/atmosphere with existing library + fx stack (bloom, trails,
  kaleidoscope) and Expressive FX intent bindings (energy-bloom on `pulse`,
  motion-echo on `build`).
- Append to a dedicated `generator-expansion.project.json` show file with
  rotation + flash audits on the whole file before it's ever used live.
- MIDI-map moment generators (countdown, blackout-slam, pyro-finale) to pads
  for manual fire during shows.

## 7. Order of operations

1. **Done (2026-12-03):** health baseline — 196/196 compile clean, registry
   parity clean (`docs/generator-health.md`); inspection project shipped
   (`all-generators.project.json`, per-scene look, data-URL test asset); three
   data-level bugs fixed (file-path assets render black on `file://`,
   `gen-signal-noise` missing from `ASSET_LAYER_IDS`, zero-macro engine hides
   the macro hero). User inspection pass in progress.
2. **Done (2026-12-03):** tooling wave — `scripts/scaffold-generator.ts`
   (batch-safe, anchor-verified, smoke-tested), inverse parity test,
   `docs/GENERATOR_AUTHORING_GUIDE.md`.
3. **Wave 1 authored (2026-12-03): 12 shipped + 1 withdrawn.** Laser-fan,
   laser-tunnel, beam-array, gobo-projector, mirrorball, scanner-sweep,
   searchlight, spotlight-circle, led-chase, led-strip, led-matrix,
   blinder-wash (RMS→slow-swell redesign after its first flash-audit fail).
   `gen-strobe-curtain` passed its flash audit but was **withdrawn per user
   policy: no strobing scenes at all (medical)** — future waves deliver
   "moments" via swells/impacts, never strobing. Unit gates green
   (55/55 vitest; typecheck), full-pipeline compile 209/209, flash audit
   clean (audio-check verified). User inspection of scenes in
   `all-generators.project.json` in progress (206 scenes; strobe-class
   excluded; every scene now carries full registry-default params).
4. **Wave 2 authored (2026-12-03): 10 Moment-Design generators.** Impact
   family: drop-shockwave, beat-ring, riser (accelerating build cycle),
   confetti-cannon, pyro-finale. Crowd/text family: countdown (seven-segment
   drop cue), co2-jet, hands-up (silhouette crowd), crowd-wave (stadium
   wave), singalong (karaoke lyric blocks). All flash-safe by construction
   (thin moving elements / slow ramps / constant-brightness digit / audio as
   amplitude-trim). blackout-slam and mc-hype were dropped from the roster
   under the no-strobe policy (their moments are inherently luma swings).
   Unit gates green (65/65 incl. static GLSL validation — which caught a
   reserved-word `active` before it could hit a driver); compile check +
   flash audit + inspection-project regen queued behind the in-flight
   ground-truth audit (avoid swapping dist mid-audit).
5. **Wave 3 authored (2026-12-03): 12 Rock/Fire/Atmosphere generators.** Fire:
   flame-wall (flicker capped ≤8% luma), ember-storm, fire-rain. Atmosphere:
   ash-fall, fog-bank, smoke-beams, color-wash (slow breathing, audio-trim
   only). Storm: rain-storm + lightning-storm (strike rate hard-clamped
   ≤1.5/sec, thin bolts, horizon-band glow only). Stage: truss-lights
   (rigging lattice + fixture cones), amp-stack (backlit cabinet wall),
   burning-skull (sockets/jaw SDF + fbm fire, ember eyes). Unit gates green
   (77/77). Fire-class and storm-class flagged for the flash audit gate.
6. **Waves 4–5** in order, each gated per §5.
5. **Composition passes** after waves 2 and 4 (enough new material to make
   real scenes).
6. **Batch release** per the batching rule: comprehensive verify → version
   bump → single build → single DMG (no DMG per fix).
