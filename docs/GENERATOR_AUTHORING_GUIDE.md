# Generator Authoring Guide

How to add a `gen-*` visual generator to VisualSynth. Companion to
`docs/dynamic-shader-compilation.md` (architecture) and
`docs/GENERATOR_EXPANSION_PLAN.md` (roadmap + quality bar).

## TL;DR

```bash
./node_modules/.bin/ts-node --transpile-only scripts/scaffold-generator.ts \
  --id gen-laser-fan --name "Laser Fan" --params speed=0.1-3-1,intensity=0-1-0.8
# implement the GLSL body it printed the location of, then run the gates below
```

The scaffold inserts a compiling skeleton into the three required files and
refuses to write if any anchor drifted. `--dry-run` previews. Flags:
`--invisible` (hide from UI picker), `--supports-asset` / `--input-required`
(asset-driven generators).

## The contract

A generator is **pure data** — one object in `GENERATOR_SHADER_BLOCKS`
(`src/shared/generatorShaderBlocks.ts`):

```ts
{
  id: 'gen-firework',
  uniforms: `uniform float uFireworkEnabled;
uniform float uFireworkOpacity;
uniform float uFireworkSpeed;`,
  functions: `vec3 firework(vec2 uv, float t) {
  ...
  return col * uFireworkOpacity;   // opacity ALWAYS applied last
}`,
  mainCall: `  if (uFireworkEnabled > 0.5) color += firework(effectUv, uTime);
`
}
```

**Naming rules (machine-enforced — the whole param pipeline is data-driven off
these):**

- First uniform must be `uniform float u<Prefix>Enabled;` — the prefix
  (e.g. `Firework`) is parsed at runtime by `genUniformResolver.extractPrefix()`.
  `u<Prefix>Opacity` is always expected (RenderGraph multiplies it by layer
  opacity + role weight).
- Each param in the parameter registry maps to `u<Prefix><ParamId-capitalized>`
  (param `burstCount` → `uFireworkBurstCount`).
- Entry function: `vec3 fn(vec2 uv, float t)`, lowerCamelCase of the id suffix.
  Sample the palette with `getPaletteColor(x)` (0..1), never hardcode show colors.
- `mainCall` must gate on `if (u<Prefix>Enabled > 0.5)` and write `color`
  (additive `color +=` or `applyBlendMode`), using the pre-warped `effectUv`.

**Shader vocabulary available** (declared in `src/renderer/shaders/preamble.glsl`):

- Core: `uTime`, `uAspect`, `uResolution`, `uPalette[5]`/`getPaletteColor`,
  `uPaletteShift`, `uContrast`, `uSaturation`, `uPreviousFrame` (feedback).
- Audio: `uRms`, `uPeak`, `uSpectrum[64]`, `uTrailSpectrum[64]`,
  `uWaveformTex`/`uSpectrumTex`. **There are no `uBass`/`uBeat` uniforms** —
  band locals `low`/`mid`/`high` are computed in `main()` scope and usable from
  `mainCall` lines only, not inside generator functions.
- Helpers: `hash21`, `fbm`, `applyBlendMode`, blend functions.
- UV warps must stay in the unit domain — unbounded drift blacks the canvas
  (see the Vapor Grid Shift incident; gate with `scripts/audit-engines.ts`).

## The three required registrations

1. **`src/shared/generatorShaderBlocks.ts`** — the block above (scaffolded).
2. **`src/shared/generatorLibrary.ts`** — add the id to the `GeneratorId` union
   AND one entry to the `GENERATORS` array (the parity test fails otherwise).
3. **`src/shared/parameterRegistry.ts`** — all THREE:
   - a `LayerTypeDef` in `PARAMETER_REGISTRY` (param ids must match the uniform
     suffixes after the prefix; `opacity` min 0 max 1 default 1),
   - `'gen-x': 'x'` in `getLayerType().idMapping`,
   - `'x': 'gen-x'` in `buildLegacyTarget().reverseMapping` — skip this and
     mod-matrix/MIDI targets for the generator silently resolve wrong.

Nothing else enumerates generators — dispatch, uniforms, UI picker, and shader
assembly are all data-driven. Optional: a role in `getRecommendedRole()`
(`src/renderer/render/RenderGraph.ts`) and a param-mapping test in
`tests/newGenerators.test.ts` (assert `renderState.genUniforms.XEnabled`).

## Asset-driven generators

If the generator samples a user asset (`supportsAsset` + `inputRequired`):
glRenderer needs a `{ enabled: 'uXAssetEnabled', sampler: 'uXAsset' }` entry in
`applyLayerBinding`'s `uniformNames` map plus a texture unit in
`ASSET_LAYER_UNITS`, and the renderer's `ASSET_LAYER_IDS` list
(`src/renderer/index.ts`) must include the id or the per-frame scene sync will
never bind the texture. Bind assets as **data URLs in both `path` and
`embeddedData`** — file paths silently render black on `file://` pages
(see `docs/generator-health.md`).

## Gates (definition of done)

```bash
# 1. Registry/parity/structure tests
./node_modules/.bin/vitest run tests/generatorShaderBlocks.test.ts tests/genUniformResolver.test.ts

# 2. Compiles solo through the real pipeline (build first)
npm run build && ./node_modules/.bin/ts-node --transpile-only scripts/check-generators-compile.ts

# 3. Inspect it: rebuild the one-scene-per-generator project and look
./node_modules/.bin/ts-node --transpile-only scripts/create-all-generators-project.ts
```

Then the full quality bar from `docs/GENERATOR_EXPANSION_PLAN.md` §4:
ground-truth visibility (YMAX ≥ 48, spread ≥ 16, not blown), 2/8/30s dwell
survival, motion, flash-clean (`audit-flashing-v2.ts` — strobe-class
generators must ship intensity caps), cost tier, distinctness, human approval.

**Flash-class rule (learned the hard way, 2026-12-03):** never
brightness-modulate large screen areas from raw `uRms`/`uPeak` — those
uniforms ripple at audio rate (≈7Hz), which is a flashing pattern even though
it "feels" smooth. A flash-audit pass requires either: hard rate caps below
3/sec (see `gen-strobe-curtain`), or slow oscillators that carry the look with
audio trimming amplitude only (≤~5% at defaults — see `gen-blinder-wash`,
which failed its first audit at 7 red flashes/sec before this rule).
