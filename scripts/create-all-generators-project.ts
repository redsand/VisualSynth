// Build a project with ONE SCENE PER GENERATOR from the live registry
// (src/shared/generatorLibrary.ts), so the whole catalog can be inspected
// manually in the app. Asset-driven generators are included but marked.
// Usage: npx ts-node --transpile-only scripts/create-all-generators-project.ts
// Validate with: npx ts-node --transpile-only scripts/validate-project.ts all-generators.project.json
import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_PROJECT } from '../src/shared/project';
import { getVisibleGenerators, GENERATORS, GeneratorEntry } from '../src/shared/generatorLibrary';
import { getLayerType } from '../src/shared/parameterRegistry';

const repoRoot = path.resolve(__dirname, '..');
const outputPath = path.join(repoRoot, 'all-generators.project.json');

// Strobe-class generators are excluded from the inspection project entirely
// (user policy, medical: no strobing scenes). gen-strobe-curtain is
// additionally hidden from the UI picker in generatorLibrary.ts.
const STROBE_CLASS = new Set(['gen-strobe', 'gen-strobe-curtain']);

// Variant picker entries are RECIPES, not standalone generators: the app's
// quick-add (index.ts) instantiates BASE layers with tuned params (some stack
// two layers, some tweak the global FX). A layer carrying the variant id
// itself gets its Enabled flag but no param uniforms (no registry entry) and
// renders black. These recipes mirror the quick-add handlers exactly.
interface RecipeLayer {
  base: string;
  name: string;
  params: Record<string, any>;
  opacity: number;
  blend: string;
}
const VARIANT_RECIPES: Record<string, { layers: RecipeLayer[]; effects?: Record<string, number | boolean> }> = {
  'variant-plasma-vortex': { layers: [{ base: 'layer-plasma', name: 'Shader Plasma', params: { speed: 1.6, scale: 1.4, complexity: 0.75 }, opacity: 0.9, blend: 'screen' }] },
  'variant-plasma-liquid': { layers: [{ base: 'layer-plasma', name: 'Shader Plasma', params: { speed: 0.7, scale: 2.2, complexity: 0.4 }, opacity: 0.85, blend: 'screen' }] },
  'variant-spectrum-neon': { layers: [{ base: 'layer-spectrum', name: 'Spectrum Bars', params: {}, opacity: 0.95, blend: 'add' }] },
  'variant-origami-canyon': { layers: [{ base: 'layer-origami', name: 'Origami Fold', params: { speed: 0.8 }, opacity: 0.8, blend: 'screen' }] },
  'variant-glyph-orbit': { layers: [{ base: 'layer-glyph', name: 'Glyph Language', params: { speed: 1.4 }, opacity: 0.7, blend: 'screen' }] },
  'variant-crystal-fracture': { layers: [{ base: 'layer-crystal', name: 'Crystal Harmonics', params: { speed: 1.3, scale: 1.6 }, opacity: 0.75, blend: 'screen' }] },
  'variant-ink-neon': { layers: [{ base: 'layer-inkflow', name: 'Ink Flow', params: { speed: 1.1, scale: 1.8 }, opacity: 0.8, blend: 'screen' }] },
  'variant-topo-rift': { layers: [{ base: 'layer-topo', name: 'Topo Terrain', params: { scale: 1.6, elevation: 0.75 }, opacity: 0.8, blend: 'screen' }] },
  'variant-weather-stormcells': { layers: [{ base: 'layer-weather', name: 'Audio Weather', params: { speed: 1.5 }, opacity: 0.7, blend: 'screen' }] },
  'variant-portal-echo': { layers: [{ base: 'layer-portal', name: 'Wormhole Portal', params: { style: 1 }, opacity: 0.65, blend: 'screen' }] },
  // FX-stack recipes: the two real variant shader blocks + their global
  // effect tweaks from quick-add
  'variant-glitch-datamosh-hard': {
    layers: [{ base: 'variant-glitch-datamosh-hard', name: 'Glitch Datamosh (Hard)', params: {}, opacity: 0.9, blend: 'screen' }],
    effects: { enabled: true, feedback: 0.7, chroma: 0.35, posterize: 0.45, blur: 0.2 }
  },
  'variant-vhs-scanline-warp': {
    layers: [{ base: 'variant-vhs-scanline-warp', name: 'VHS Scanline (Warp)', params: {}, opacity: 0.9, blend: 'screen' }],
    effects: { enabled: true, chroma: 0.3, blur: 0.25, posterize: 0.25, feedback: 0.12 }
  }
};

const needsAsset = (generatorId: string): boolean => {
  const entry = (GENERATORS as any[]).find((g) => g.id === generatorId);
  return entry?.inputRequired === true;
};

// Bases with procedural output that should NOT get the test asset when used
// inside variant recipes: plasma + asset in screen blend saturates (audit:
// Liquid Metal / Tunnel Warp Spiral BLOWN at avg 187-222), and quick-add
// never binds an asset for these anyway.
const RECIPE_NO_ASSET = new Set(['layer-plasma', 'layer-spectrum']);

// Every plain-generator scene carries the generator's full registry-default
// params so the inspection is faithful to what the app ships (a bare
// {opacity:1} let broken defaults hide — that's how the flat-plasma bug went
// unnoticed).
const defaultParams = (generatorId: string) => {
  const type = getLayerType(generatorId);
  const params: Record<string, any> = {};
  if (type) {
    for (const p of type.params as any[]) {
      if (p.type === 'number' || p.type === 'boolean') params[p.id] = p.default ?? 0;
    }
  }
  if (!('opacity' in params)) params.opacity = 1;
  return params;
};

// Bundled image bound to every asset-driven (inputRequired) generator so it
// renders actual content during inspection instead of black. Stored as a
// data URL in BOTH path and embeddedData — the pattern the live show uses:
// a file:// page loading a file:// image into WebGL fails (image.onerror
// silently yields a 1x1 empty texture → black), while data: URLs pass
// through toFileUrl untouched and load cleanly. The image is one of the
// actual live-show assets (assets/be5a041d….png).
const INSPECTION_ASSET_ID = 'inspection-test-image';
const buildInspectionAsset = () => {
  const imgPath = path.join(repoRoot, 'assets', 'be5a041d5bd90aba7f1b190da0cab21c41920bbed0cd72587340e5d868c2f53a.png');
  const dataUrl = 'data:image/png;base64,' + fs.readFileSync(imgPath).toString('base64');
  return {
    id: INSPECTION_ASSET_ID,
    name: 'Inspection Test Image',
    kind: 'texture' as const,
    path: dataUrl,
    embeddedData: dataUrl,
    tags: ['inspection'],
    addedAt: new Date().toISOString(),
    colorSpace: 'srgb'
  };
};

// Per-scene "look" — this is what the palette/macro UI syncs against when a
// scene activates (applyScene only runs initPalettes/initMacros/etc. when
// scene.look exists). Cloned from DEFAULT_PROJECT's global sections so every
// scene behaves like a performance-project scene: palette changes reflect,
// and the right-hand panels stay live.
function createLook() {
  const base: any = DEFAULT_PROJECT;
  const look = JSON.parse(JSON.stringify({
    activePaletteId: base.activePaletteId,
    activeStylePresetId: base.activeStylePresetId,
    effects: base.effects,
    macros: [],
    modMatrix: base.modMatrix,
    palettes: base.palettes,
    particles: base.particles,
    sdf: base.sdf,
    stylePresets: base.stylePresets,
    visualizer: base.visualizer
  }));
  // Keep the solo-inspection rule even if a scene's look re-applies particles.
  look.particles.enabled = false;
  return look;
}

function createScene(entry: GeneratorEntry, index: number) {
  const sceneId = `gen-inspect-${String(index).padStart(3, '0')}`;
  const recipe = VARIANT_RECIPES[entry.id];
  const usesAsset = recipe
    ? recipe.layers.some((l) => needsAsset(l.base))
    : entry.inputRequired === true;
  const assetNote = usesAsset ? ' [test image]' : '';

  const layers = recipe
    ? recipe.layers.map((l) => ({
        id: l.base,
        generatorId: l.base,
        name: l.name,
        role: 'core',
        enabled: true,
        opacity: l.opacity,
        blendMode: l.blend,
        transform: { x: 0, y: 0, scale: 1, rotation: 0 },
        ...(needsAsset(l.base) && !RECIPE_NO_ASSET.has(l.base) ? { assetId: INSPECTION_ASSET_ID } : {}),
        params: { ...defaultParams(l.base), ...l.params }
      }))
    : [
        {
          id: entry.id,
          generatorId: entry.id,
          name: entry.name,
          role: 'core',
          enabled: true,
          opacity: 1,
          blendMode: 'normal',
          transform: { x: 0, y: 0, scale: 1, rotation: 0 },
          ...(entry.inputRequired ? { assetId: INSPECTION_ASSET_ID } : {}),
          params: defaultParams(entry.id)
        }
      ];

  const look = createLook();
  if (recipe?.effects) {
    look.effects = { ...look.effects, ...recipe.effects };
  }
  // The viz-* visualizers now render IN-CANVAS as real shader blocks (they
  // used to be no-op stubs whose look came from a DOM overlay that never
  // reached the output window — scenes 105/106/107 audited black on stage).
  // Keep the DOM overlay OFF for these scenes or the preview double-renders.
  // The SDF generators are gated by the sdf config — enable it or the SDF
  // scenes audit as pure black (050, user-confirmed).
  if (entry.id === 'gen-sdf' || entry.id === 'gen-sdf-scene') {
    look.sdf = { ...look.sdf, enabled: true };
  }

  return {
    id: sceneId,
    scene_id: sceneId,
    name: `${String(index).padStart(3, '0')}. ${entry.name}${assetNote}`,
    intent: 'pulse',
    duration: 0,
    complexity: 0,
    depthScore: 0,
    tags: [],
    look,
    transition_in: { durationMs: 250, curve: 'easeInOut' },
    transition_out: { durationMs: 250, curve: 'easeInOut' },
    trigger: { type: 'manual' },
    assigned_layers: { core: layers.map((l: any) => l.id), support: [], atmosphere: [] },
    layers
  };
}

function main() {
  const entries = getVisibleGenerators().filter(
    (entry, i, all) => all.findIndex((other) => other.id === entry.id) === i
  ).filter((entry) => !STROBE_CLASS.has(entry.id));

  const project: any = JSON.parse(JSON.stringify(DEFAULT_PROJECT));
  project.name = `All Generators Inspection (${entries.length})`;
  project.updatedAt = new Date().toISOString();
  // One generator per scene, judged solo: no particle system on top.
  if (project.particles) project.particles.enabled = false;
  project.assets = [buildInspectionAsset() as any];
  // Match the live performance project: 'engine-none' restores the full
  // 8-knob macro hero (a zero-macro engine like engine-radial-core hides it),
  // and mode-performance opens the tab the show runs from.
  project.activeEngineId = 'engine-none';
  project.activeModeId = 'mode-performance';
  project.scenes = entries.map((entry, i) => createScene(entry, i + 1));
  project.activeSceneId = project.scenes[0]?.id ?? null;

  fs.writeFileSync(outputPath, JSON.stringify(project, null, 2) + '\n', 'utf8');
  const assetCount = entries.filter((e) => e.inputRequired).length;
  console.log(
    `Created ${outputPath}: ${project.scenes.length} scenes (1 per generator; ${assetCount} have the bundled test image bound)`
  );
}

main();
