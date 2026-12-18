import { z } from 'zod';
import { DEFAULT_OUTPUT_CONFIG } from './project';

const sdfParamValueSchema = z.union([
  z.number(),
  z.array(z.number()),
  z.boolean()
]);

const sdfNodeInstanceSchema = z.object({
  instanceId: z.string(),
  nodeId: z.string(),
  params: z.record(sdfParamValueSchema),
  enabled: z.boolean(),
  order: z.number(),
  label: z.string().optional()
});

const sdfConnectionSchema = z.object({
  from: z.string(),
  to: z.string(),
  slot: z.number()
});

const sdfRenderConfig2DSchema = z.object({
  antialiasing: z.boolean(),
  aaSmoothing: z.number(),
  strokeEnabled: z.boolean(),
  strokeWidth: z.number(),
  strokeColor: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  fillEnabled: z.boolean(),
  fillOpacity: z.number(),
  fillColor: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  glowEnabled: z.boolean(),
  glowIntensity: z.number(),
  glowRadius: z.number(),
  glowColor: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  gradientEnabled: z.boolean(),
  gradientMode: z.enum(['distance', 'normal', 'angle']),
  gradientColors: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()]))
});

const sdfLightingConfigSchema = z.object({
  direction: z.tuple([z.number(), z.number(), z.number()]),
  color: z.tuple([z.number(), z.number(), z.number()]),
  intensity: z.number(),
  ambient: z.number(),
  specularPower: z.number(),
  specularIntensity: z.number()
});

const sdfRenderConfig3DSchema = z.object({
  maxSteps: z.number(),
  maxDistance: z.number(),
  epsilon: z.number(),
  normalEpsilon: z.number(),
  lighting: sdfLightingConfigSchema,
  aoEnabled: z.boolean(),
  aoSteps: z.number(),
  aoIntensity: z.number(),
  aoRadius: z.number(),
  softShadowsEnabled: z.boolean(),
  shadowSoftness: z.number(),
  shadowSteps: z.number(),
  fogEnabled: z.boolean(),
  fogDensity: z.number(),
  fogColor: z.tuple([z.number(), z.number(), z.number()]),
  backgroundColor: z.array(z.number()).length(3),
  backgroundGradient: z.boolean(),
  adaptiveQuality: z.boolean(),
  qualityBias: z.number(),
  cameraPosition: z.array(z.number()).length(3).optional(),
  cameraTarget: z.array(z.number()).length(3).optional(),
  cameraFov: z.number().optional()
});

const sdfDebugConfigSchema = z.object({
  showDistance: z.boolean(),
  distanceScale: z.number(),
  showNormals: z.boolean(),
  showSteps: z.boolean(),
  stepsColorScale: z.number(),
  showCostTier: z.boolean(),
  showBounds: z.boolean(),
  wireframe: z.boolean()
});

const sdfSceneConfigSchema = z.object({
  version: z.number(),
  mode: z.enum(['2d', '3d']),
  nodes: z.array(sdfNodeInstanceSchema),
  connections: z.array(sdfConnectionSchema),
  render2d: sdfRenderConfig2DSchema,
  render3d: sdfRenderConfig3DSchema,
  debug: sdfDebugConfigSchema,
  camera: z.object({
    position: z.tuple([z.number(), z.number(), z.number()]),
    target: z.tuple([z.number(), z.number(), z.number()]),
    fov: z.number()
  }).optional()
});

const transformSchema = z.object({
  x: z.number(),
  y: z.number(),
  scale: z.number(),
  rotation: z.number()
});

const layerSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(['core', 'support', 'atmosphere']).default('support'),
  enabled: z.boolean().default(true),
  opacity: z.number().default(1),
  // 'additive' is accepted as a synonym for 'add' and normalized on parse:
  // the newer preset generator emits 'additive' (the common term for additive
  // blending) for layers, but the canonical layer blend-mode name and the GLSL
  // applyBlendMode numeric mapping use 'add'. Normalizing here lets those
  // presets validate and renders them with true additive blending instead of
  // falling back to 'normal'.
  blendMode: z.preprocess(
    (v) => (v === 'additive' ? 'add' : v),
    z.enum(['normal', 'add', 'multiply', 'screen', 'overlay', 'difference'])
  ).default('normal'),
  transform: transformSchema.default({ x: 0, y: 0, scale: 1, rotation: 0 }),
  assetId: z.string().optional(),
  generatorId: z.string().optional(),
  // Declared on LayerConfig; without it in the schema, zod strips the flag on
  // every save and layers that require a user-supplied input silently revert.
  inputRequired: z.boolean().optional(),
  params: z.record(z.any()).default({}),
  effects: z.array(z.any()).default([]),
  sdfScene: sdfSceneConfigSchema.optional()
});

const modConnectionSchema = z.object({
  id: z.string().optional(),
  source: z.string(),
  target: z.string(),
  amount: z.number().default(1),
  curve: z.enum(['linear', 'exp', 'log']).default('linear'),
  smoothing: z.number().default(0),
  bipolar: z.boolean().default(false),
  min: z.number().default(0),
  max: z.number().default(1),
  enabled: z.boolean().default(true)
});

const midiMappingSchema = z.object({
  id: z.string().optional(),
  message: z.enum(['note', 'cc', 'aftertouch', 'pitchbend']),
  channel: z.number(),
  control: z.number(),
  target: z.string(),
  mode: z.enum(['toggle', 'momentary', 'trigger'])
});

const macroSchema = z.object({
  id: z.string(),
  name: z.string(),
  value: z.number(),
  targets: z.array(
    z.object({
      target: z.string(),
      amount: z.number()
    })
  )
});

const stylePresetSchema = z.object({
  id: z.string(),
  name: z.string(),
  settings: z.object({
    contrast: z.number(),
    saturation: z.number(),
    paletteShift: z.number()
  })
});

const colorPaletteSchema = z.object({
  id: z.string(),
  name: z.string(),
  colors: z.tuple([z.string(), z.string(), z.string(), z.string(), z.string()])
});

const outputConfigSchema = z.object({
  enabled: z.boolean(),
  fullscreen: z.boolean(),
  scale: z.number().min(0.25).max(1)
});

const stylePresetDefaults = [
  {
    id: 'style-neutral',
    name: 'Neutral',
    settings: { contrast: 1, saturation: 1, paletteShift: 0 }
  },
  {
    id: 'style-surge',
    name: 'Surge',
    settings: { contrast: 1.2, saturation: 1.4, paletteShift: 0.08 }
  },
  {
    id: 'style-noir',
    name: 'Noir',
    settings: { contrast: 1.4, saturation: 0.7, paletteShift: -0.12 }
  }
];

const effectsObjectSchema = z.object({
  enabled: z.boolean(),
  bloom: z.number(),
  blur: z.number(),
  chroma: z.number(),
  posterize: z.number(),
  kaleidoscope: z.number(),
  feedback: z.number(),
  persistence: z.number()
});

const effectsSchema = z.union([
  effectsObjectSchema,
  // Some presets serialize effects as a single-element array and a few hand-edited
  // project files carry more than one entry. `.length(1)` rejected anything but a
  // one-element array, so the project failed to load entirely. Accept any
  // non-empty array and normalize to its first entry (the schema is a single
  // EffectConfig, not a list).
  z.array(effectsObjectSchema).min(1).transform((effects) => effects[0])
]);


const particlesSchema = z.object({
  enabled: z.boolean(),
  density: z.number(),
  speed: z.number(),
  size: z.number(),
  glow: z.number(),
  turbulence: z.number().optional(),
  audioLift: z.number().optional()
});

const sdfSchema = z.object({
  enabled: z.boolean(),
  shape: z.enum(['circle', 'box', 'triangle', 'hexagon', 'star', 'ring']),
  scale: z.number(),
  edge: z.number(),
  glow: z.number(),
  rotation: z.number(),
  fill: z.number(),
  color: z.tuple([z.number(), z.number(), z.number()]).optional()
});

const visualizerSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(['off', 'spectrum', 'waveform', 'oscilloscope']),
  opacity: z.number(),
  macroEnabled: z.boolean(),
  macroId: z.number()
});

// Mirrors PerformanceModeConfig from performanceGuardrails.ts. Kept inline (not
// imported) to avoid a schema module dependency on the guardrails module; the
// default below must stay in sync with DEFAULT_PERFORMANCE_MODE_CONFIG.
const performanceModeSchema = z.object({
  enabled: z.boolean(),
  restrictToSafePresets: z.boolean(),
  forceMinimalQualityOnStruggle: z.boolean(),
  disableExperimentalEngines: z.boolean(),
  autoRecoveryEnabled: z.boolean(),
  maxMemoryMB: z.number()
});

const sceneLookSchema = z
  .object({
    effects: effectsSchema,
    particles: particlesSchema,
    sdf: sdfSchema,
    visualizer: visualizerSchema,
    stylePresets: z.array(stylePresetSchema),
    activeStylePresetId: z.string(),
    palettes: z.array(colorPaletteSchema),
    activePaletteId: z.string(),
    macros: z.array(macroSchema),
    modMatrix: z.array(modConnectionSchema)
  })
  .partial();

const sceneIntentSchema = z.enum(['calm', 'pulse', 'build', 'chaos', 'ambient']);

const expressiveIntentBindingSchema = z.object({
  enabled: z.boolean(),
  intent: sceneIntentSchema,
  amount: z.number()
});

const energyBloomSchema = z.object({
  enabled: z.boolean(),
  macro: z.number(),
  intentBinding: expressiveIntentBindingSchema,
  expert: z.object({
    threshold: z.number(),
    accumulation: z.number()
  })
});

const motionEchoSchema = z.object({
  enabled: z.boolean(),
  macro: z.number(),
  intentBinding: expressiveIntentBindingSchema,
  expert: z.object({
    decay: z.number(),
    warp: z.number()
  })
});

const radialGravitySchema = z.object({
  enabled: z.boolean(),
  macro: z.number(),
  intentBinding: expressiveIntentBindingSchema,
  expert: z.object({
    strength: z.number(),
    radius: z.number(),
    focusX: z.number(),
    focusY: z.number()
  })
});

const spectralSmearSchema = z.object({
  enabled: z.boolean(),
  macro: z.number(),
  intentBinding: expressiveIntentBindingSchema,
  expert: z.object({
    offset: z.number(),
    mix: z.number()
  })
});

const expressiveFxSchema = z.object({
  enabled: z.boolean().default(true),
  energyBloom: energyBloomSchema,
  radialGravity: radialGravitySchema,
  motionEcho: motionEchoSchema,
  spectralSmear: spectralSmearSchema
});

const sceneTransitionSchema = z.object({
  durationMs: z.number(),
  curve: z.enum(['linear', 'easeIn', 'easeOut', 'easeInOut']),
  type: z.enum(['fade', 'crossfade', 'warp', 'glitch', 'dissolve']).default('fade')
});

const sceneTriggerSchema = z.object({
  type: z.enum(['manual', 'time', 'audio']),
  threshold: z.number().optional(),
  minIntervalMs: z.number().optional()
});

const sceneLayerRolesSchema = z.object({
  // Role buckets default to empty when absent. The runtime already treats a
  // missing bucket as empty everywhere (serialization/exchange/index/runtimeProject
  // all do `?.atmosphere ?? [...]`), and generator-emitted presets (preset-2623/2625)
  // declare only the buckets they use (e.g. {core, support} with no atmosphere).
  // Requiring all three keys rejected those partial-but-valid scenes on parse.
  core: z.array(z.string()).default([]),
  support: z.array(z.string()).default([]),
  atmosphere: z.array(z.string()).default([])
});

const milkWaveConfigSchema = z.object({
  enabled: z.boolean(),
  samples: z.number(),
  sep: z.number(),
  bSpectrum: z.boolean(),
  bUseDots: z.boolean(),
  bDrawThick: z.boolean(),
  bAdditive: z.boolean(),
  scaling: z.number(),
  smoothing: z.number(),
  r: z.number(),
  g: z.number(),
  b: z.number(),
  a: z.number(),
  initCode: z.array(z.string()).optional().default([]),
  perFrameCode: z.array(z.string()),
  perPointCode: z.array(z.string())
});

const milkShapeConfigSchema = z.object({
  enabled: z.boolean(),
  sides: z.number(),
  additive: z.boolean(),
  thickOutline: z.boolean(),
  textured: z.boolean(),
  numInst: z.number(),
  x: z.number(),
  y: z.number(),
  rad: z.number(),
  ang: z.number(),
  texAng: z.number(),
  texZoom: z.number(),
  r: z.number(),
  g: z.number(),
  b: z.number(),
  a: z.number(),
  r2: z.number(),
  g2: z.number(),
  b2: z.number(),
  a2: z.number(),
  borderR: z.number(),
  borderG: z.number(),
  borderB: z.number(),
  borderA: z.number(),
  initCode: z.array(z.string()).optional().default([]),
  perFrameCode: z.array(z.string()),
  perPointCode: z.array(z.string()).optional().default([])
});

const milkDropShaderDataSchema = z.object({
  warp: z.string(),
  comp: z.string(),
  perFrameCode: z.array(z.string()),
  perFrameInitCode: z.array(z.string()),
  perPixelCode: z.array(z.string()).optional(),
  waves: z.array(milkWaveConfigSchema).optional(),
  shapes: z.array(milkShapeConfigSchema).optional(),
  textures: z.array(z.string()).optional(),
  originalParameters: z.record(z.union([z.number(), z.boolean()])),
  translation: z.object({
    pipeline: z.literal('milkwave-offline-v1'),
    supportTier: z.enum(['native-supported', 'supported-with-degradation', 'fallback-only', 'unsupported']),
    featureSummary: z.array(z.string()),
    runtimePatchRecommended: z.boolean(),
    passes: z.object({
      warp: z.object({
        kind: z.enum(['warp', 'comp']),
        requested: z.boolean(),
        generated: z.boolean(),
        source: z.string(),
        backend: z.literal('milkwave-direct-v2'),
        normalized: z.object({
          preludeLineCount: z.number(),
          bodyLineCount: z.number(),
          helperLineCount: z.number(),
          hasShaderBodyBlock: z.boolean(),
          source: z.string(),
          dialectSource: z.string()
        }).nullable(),
        warnings: z.array(z.string()),
        errors: z.array(z.string()),
        diagnostics: z.object({
          lineCount: z.number(),
          sourceLength: z.number(),
          issueCount: z.number(),
          issues: z.array(z.object({
            severity: z.enum(['info', 'warning', 'error']),
            code: z.string(),
            message: z.string()
          }))
        }).nullable()
      }),
      comp: z.object({
        kind: z.enum(['warp', 'comp']),
        requested: z.boolean(),
        generated: z.boolean(),
        source: z.string(),
        backend: z.literal('milkwave-direct-v2'),
        normalized: z.object({
          preludeLineCount: z.number(),
          bodyLineCount: z.number(),
          helperLineCount: z.number(),
          hasShaderBodyBlock: z.boolean(),
          source: z.string(),
          dialectSource: z.string()
        }).nullable(),
        warnings: z.array(z.string()),
        errors: z.array(z.string()),
        diagnostics: z.object({
          lineCount: z.number(),
          sourceLength: z.number(),
          issueCount: z.number(),
          issues: z.array(z.object({
            severity: z.enum(['info', 'warning', 'error']),
            code: z.string(),
            message: z.string()
          }))
        }).nullable()
      })
    })
  }).optional()
});

const sceneSchema = z.object({
  id: z.string(),
  scene_id: z.string().optional(),
  name: z.string(),
  intent: sceneIntentSchema.default('ambient'),
  duration: z.number().default(0),
  transition_in: sceneTransitionSchema
    .default({ durationMs: 600, curve: 'easeInOut' }),
  transition_out: sceneTransitionSchema
    .default({ durationMs: 600, curve: 'easeInOut' }),
  trigger: sceneTriggerSchema.default({ type: 'manual' }),
  assigned_layers: sceneLayerRolesSchema.default({
    core: [],
    support: [],
    atmosphere: []
  }),
  layers: z.array(layerSchema).default([]),
  look: sceneLookSchema.optional(),
  _shaderData: milkDropShaderDataSchema.optional(),
  // presetPath is set when a scene is created from a preset file and read by the
  // "refresh preset" feature. It was previously absent from the schema, so zod
  // stripped it on parse and every save/reload lost it — breaking preset refresh
  // for all saved scenes. certification is declared on SceneConfig for preset
  // provenance; keep it round-tripping too.
  presetPath: z.string().optional(),
  certification: z.enum(['safe', 'degraded', 'unstable', 'archived']).optional(),
  depthScore: z.number().default(0),
  complexity: z.number().default(0),
  tags: z.array(z.string()).default([])
});

const lfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  shape: z.enum(['sine', 'triangle', 'saw', 'square']),
  rate: z.number(),
  sync: z.boolean(),
  syncDivision: z.string().optional(),
  phase: z.number()
});

const envelopeSchema = z.object({
  id: z.string(),
  name: z.string(),
  attack: z.number(),
  decay: z.number(),
  sustain: z.number(),
  release: z.number(),
  hold: z.number(),
  trigger: z.enum(['audio.peak', 'engine.low', 'strobe', 'manual']),
  threshold: z.number()
});

const sampleHoldSchema = z.object({
  id: z.string(),
  name: z.string(),
  rate: z.number(),
  sync: z.boolean(),
  smooth: z.number()
});

const padActionSchema = z.enum([
  'none',
  'toggle-plasma',
  'toggle-spectrum',
  'origami-mountain',
  'origami-valley',
  'origami-collapse',
  'origami-explode',
  'gravity-spawn-fixed',
  'gravity-spawn-audio',
  'gravity-destroy',
  'gravity-toggle-polarity',
  'gravity-flip-last',
  'gravity-collapse',
  'glyph-stack',
  'glyph-orbit',
  'glyph-explode',
  'glyph-sentence',
  'crystal-seed',
  'crystal-grow',
  'crystal-fracture',
  'crystal-melt',
  'ink-fine',
  'ink-dry',
  'ink-neon',
  'ink-lifespan',
  'ink-pressure',
  'topo-quake',
  'topo-landslide',
  'topo-plate',
  'weather-storm',
  'weather-fog',
  'weather-calm',
  'weather-hurricane',
  'portal-spawn',
  'portal-collapse',
  'portal-transition',
  'oscillo-capture',
  'oscillo-freeze',
  'oscillo-rotate',
  'strobe',
  'toggle-lightning',
  'toggle-analog-oscillo',
  'toggle-speaker-cone',
  'toggle-glitch-scanline',
  'toggle-laser-starfield',
  'toggle-pulsing-ribbons',
  'toggle-electric-arc',
  'toggle-pyro-burst',
  'toggle-geo-wireframe',
  'toggle-signal-noise',
  'toggle-infinite-wormhole',
  'toggle-ribbon-tunnel',
  'toggle-fractal-tunnel',
  'toggle-circuit-conduit',
  'toggle-aura-portal',
  'toggle-freq-terrain',
  'toggle-data-stream',
  'toggle-caustic-liquid',
  'toggle-shimmer-veil',
  'scene-next',
  'scene-prev',
  'macro-1',
  'macro-2',
  'macro-3',
  'macro-4',
  'macro-5',
  'macro-6',
  'macro-7',
  'macro-8'
]);

const timelineMarkerSchema = z.object({
  id: z.string(),
  timeMs: z.number(),
  label: z.string()
});

const assetItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['texture', 'shader', 'video', 'live', 'text', 'internal']),
  path: z.string().optional(),
  embeddedData: z.string().optional(),
  tags: z.array(z.string()),
  addedAt: z.string(),
  hash: z.string().optional(),
  mime: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  colorSpace: z.enum(['srgb', 'linear']).default('srgb'),
  thumbnail: z.string().optional(),
  missing: z.boolean().optional(),
  internalSource: z.enum(['audio-waveform', 'audio-spectrum', 'modulators', 'midi-history']).optional(),
  options: z
    .object({
      loop: z.boolean().optional(),
      playbackRate: z.number().optional(),
      reverse: z.boolean().optional(),
      frameBlend: z.number().optional(),
      textureSampling: z.enum(['linear', 'nearest']).optional(),
      generateMipmaps: z.boolean().optional(),
      duration: z.number().optional(),
      liveSource: z.enum(['webcam', 'screen', 'ndi', 'spout']).optional(),
      text: z.string().optional(),
      font: z.string().optional(),
      fontSize: z.number().optional(),
      fontColor: z.string().optional(),
      shaderSource: z.string().optional()
    })
    .optional()
});

const pluginEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  author: z.string(),
  kind: z.enum(['generator', 'effect']),
  entry: z.string(),
  enabled: z.boolean(),
  addedAt: z.string()
});

const defaultPadMappings = (() => {
  const mappings = new Array(256).fill('none');
  for (let i = 0; i < 32; i += 1) {
    mappings[i] = 'toggle-plasma';
  }
  for (let i = 32; i < 64; i += 1) {
    mappings[i] = 'strobe';
  }
  mappings[64] = 'origami-mountain';
  mappings[65] = 'origami-valley';
  mappings[66] = 'origami-collapse';
  mappings[67] = 'origami-explode';
  return mappings;
})();

const customShaderParamDefSchema = z.object({
  uniform: z.string(),
  type: z.enum(['float', 'vec2', 'vec3']),
  min: z.number().optional(),
  max: z.number().optional(),
  default: z.union([z.number(), z.array(z.number())]),
  label: z.string().optional(),
});

const customShaderBlockSchema = z.object({
  id: z.string(),
  label: z.string(),
  uniforms: z.string(),
  functions: z.string().optional(),
  mainCall: z.string(),
  params: z.record(customShaderParamDefSchema).default({}),
});

export const projectSchema = z.object({
  version: z.number(),
  name: z.string(),
  category: z.string().optional(),
  intendedMusicStyle: z.string().optional(),
  visualIntentTags: z.array(z.string()).optional(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
  output: outputConfigSchema.default(DEFAULT_OUTPUT_CONFIG),
  performanceMode: performanceModeSchema.default({
    enabled: false,
    restrictToSafePresets: true,
    forceMinimalQualityOnStruggle: true,
    disableExperimentalEngines: true,
    autoRecoveryEnabled: true,
    maxMemoryMB: 2048
  }),
  stylePresets: z.array(stylePresetSchema).default([]),
  activeStylePresetId: z.string().default('style-neutral'),
  palettes: z.array(colorPaletteSchema).default([]),
  activePaletteId: z.string().default('heat'),
  macros: z
    .array(macroSchema)
    .default([
      {
        id: 'macro-1',
        name: 'Energy',
        value: 0.5,
        targets: [
          { target: 'effects.bloom', amount: 0.6 },
          { target: 'particles.glow', amount: 0.35 },
          { target: 'effects.feedback', amount: 0.2 }
        ]
      },
      {
        id: 'macro-2',
        name: 'Motion',
        value: 0.5,
        targets: [
          { target: 'particles.speed', amount: 0.4 },
          { target: 'layer-plasma.speed', amount: 0.35 },
          { target: 'layer-origami.speed', amount: 0.25 },
          { target: 'layer-glyph.speed', amount: 0.2 }
        ]
      },
      {
        id: 'macro-3',
        name: 'Color',
        value: 0.5,
        targets: [
          { target: 'style.saturation', amount: 0.35 },
          { target: 'style.paletteShift', amount: 0.25 },
          { target: 'effects.chroma', amount: 0.2 }
        ]
      },
      {
        id: 'macro-4',
        name: 'Density',
        value: 0.5,
        targets: [
          { target: 'particles.density', amount: 0.5 },
          { target: 'layer-spectrum.opacity', amount: 0.35 },
          { target: 'layer-plasma.opacity', amount: 0.2 }
        ]
      },
      { id: 'macro-5', name: 'Macro 5', value: 0.5, targets: [] },
      { id: 'macro-6', name: 'Macro 6', value: 0.5, targets: [] },
      { id: 'macro-7', name: 'Macro 7', value: 0.5, targets: [] },
      { id: 'macro-8', name: 'Macro 8', value: 0.5, targets: [] }
    ]),
  effects: effectsSchema.default({
    enabled: true,
    bloom: 0.25,
    blur: 0.05,
    chroma: 0.15,
    posterize: 0.1,
    kaleidoscope: 0.2,
    feedback: 0.1,
    persistence: 0.25
  }),
  expressiveFx: expressiveFxSchema.default({
    energyBloom: {
      enabled: false,
      macro: 0.35,
      intentBinding: { enabled: false, intent: 'ambient', amount: 0.35 },
      expert: { threshold: 0.55, accumulation: 0.65 }
    },
    radialGravity: {
      enabled: false,
      macro: 0.3,
      intentBinding: { enabled: false, intent: 'ambient', amount: 0.35 },
      expert: { strength: 0.6, radius: 0.65, focusX: 0.5, focusY: 0.5 }
    },
    motionEcho: {
      enabled: false,
      macro: 0.3,
      intentBinding: { enabled: false, intent: 'ambient', amount: 0.35 },
      expert: { decay: 0.6, warp: 0.35 }
    },
    spectralSmear: {
      enabled: false,
      macro: 0.3,
      intentBinding: { enabled: false, intent: 'ambient', amount: 0.35 },
      expert: { offset: 0.4, mix: 0.6 }
    }
  }),
  particles: particlesSchema.default({
    enabled: true,
    density: 0.55,
    speed: 0.35,
    size: 0.5,
    glow: 0.8
  }),
  sdf: sdfSchema.default({
    enabled: false,
    // Schema fallback used when a project arrives with no sdf block at all.
    // DEFAULT_PROJECT.sdf deliberately ships shape 'triangle'; the parse
    // fallback stays 'circle' (neutral) — see tests/effects.test.ts.
    shape: 'circle',
    scale: 0.55,
    edge: 0.06,
    glow: 0.65,
    rotation: 0.2,
    fill: 0.4,
    color: [1.0, 0.6, 0.25]
  }),
  visualizer: visualizerSchema.default({
    enabled: false,
    mode: 'off',
    opacity: 0.8,
    macroEnabled: false,
    macroId: 8
  }),
  lfos: z
    .array(lfoSchema)
    .default([
      { id: 'lfo-1', name: 'LFO 1', shape: 'sine', rate: 0.5, sync: true, phase: 0 },
      { id: 'lfo-2', name: 'LFO 2', shape: 'triangle', rate: 1, sync: true, phase: 0.25 },
      { id: 'lfo-3', name: 'LFO 3', shape: 'saw', rate: 0.75, sync: true, phase: 0.5 },
      { id: 'lfo-4', name: 'LFO 4', shape: 'square', rate: 0.35, sync: false, phase: 0.1 }
    ]),
  envelopes: z
    .array(envelopeSchema)
    .default([
      {
        id: 'env-1',
        name: 'Env 1',
        attack: 0.05,
        decay: 0.2,
        sustain: 0.4,
        release: 0.8,
        hold: 0.1,
        trigger: 'engine.low',
        threshold: 0.65
      },
      {
        id: 'env-2',
        name: 'Env 2',
        attack: 0.1,
        decay: 0.3,
        sustain: 0.5,
        release: 0.4,
        hold: 0.5,
        trigger: 'strobe',
        threshold: 0.4
      },
      {
        id: 'env-3',
        name: 'Env 3',
        attack: 0.08,
        decay: 0.25,
        sustain: 0.5,
        release: 0.35,
        hold: 0.3,
        trigger: 'audio.peak',
        threshold: 0.5
      },
      {
        id: 'env-4',
        name: 'Env 4',
        attack: 0.15,
        decay: 0.35,
        sustain: 0.45,
        release: 0.5,
        hold: 0.45,
        trigger: 'strobe',
        threshold: 0.35
      }
    ]),
  sampleHold: z
    .array(sampleHoldSchema)
    .default([
      { id: 'sh-1', name: 'S&H 1', rate: 0.5, sync: true, smooth: 0.2 },
      { id: 'sh-2', name: 'S&H 2', rate: 2, sync: false, smooth: 0.1 }
    ]),
  padMappings: z.array(padActionSchema).default(defaultPadMappings),
  timelineMarkers: z.array(timelineMarkerSchema).default([]),
  assets: z.array(assetItemSchema).default([]),
  plugins: z.array(pluginEntrySchema).default([]),
  scenes: z.array(sceneSchema).min(1),
  modMatrix: z.array(modConnectionSchema).default([]),
  midiMappings: z.array(midiMappingSchema).default([]),
  // Live-mode scene pads: up to 16 scene ids (null = empty pad). Pads CUT to
  // scenes already in the show — they never replace or clear the timeline.
  livePads: z.array(z.string().nullable()).max(16).default([]),
  activeSceneId: z.string().default(''),
  // Visual modes were removed from the UI (palette + engine styling replaced
  // them). The field is kept so older projects load unchanged; new projects
  // carry '' and nothing reads a value other than the legacy-neutral check.
  activeModeId: z.string().default(''),
  activeEngineId: z.string().default('engine-radial-core'),
  colorChemistry: z.array(z.string()).default(['analog', 'balanced']),
  roleWeights: z.object({
    core: z.number().default(1),
    support: z.number().default(1),
    atmosphere: z.number().default(1)
  }).default({ core: 1, support: 1, atmosphere: 1 }),
  tempoSync: z.object({
    bpm: z.number().default(120),
    source: z.enum(['manual', 'auto', 'network']).default('auto')
  }).default({ bpm: 120, source: 'auto' }),
  // Global audio-reaction smoothing for visuals: 1 = instant (legacy
  // behavior), <1 lazier glide (0.15 ~ 3s time constant), >1 clamps to
  // instant. UI meters and song detection stay on raw audio.
  audioReaction: z.number().min(0.15).max(2).default(1),
  customShaderBlocks: z.array(customShaderBlockSchema).default([]),
  overlays: z.array(z.object({
    id: z.string(),
    name: z.string(),
    type: z.enum(['image', 'text']),
    enabled: z.boolean().default(true),
    x: z.number().default(0),
    y: z.number().default(0),
    width: z.number().default(0.15),
    height: z.number().default(0.1),
    opacity: z.number().default(1),
    rotation: z.number().default(0),
    includeInFx: z.boolean().default(false),
    assetId: z.string().optional(),
    assetPath: z.string().optional(),
    text: z.string().optional(),
    fontFamily: z.string().optional(),
    fontSize: z.number().optional(),
    fontColor: z.string().optional(),
    fontWeight: z.enum(['normal', 'bold']).optional(),
    textShadow: z.boolean().optional(),
    targetSceneId: z.string().optional()
  })).default([]),
  // Per-asset-layer blend mode + audio-react overrides. Optional: absent
  // (or {}) means "use the renderer's built-in per-layer defaults". Only
  // entries the user actually edited are persisted, so a no-edit project
  // stays clean. Without these in the schema, zod's default strip behavior
  // would drop the field on load and the live path's save/load round-trip
  // (buildProjectSnapshotForSave -> applyProject) would silently lose edits.
  assetLayerBlendModes: z.record(z.string(), z.number()).optional(),
  assetLayerAudioReact: z.record(z.string(), z.number()).optional(),
  _shaderData: milkDropShaderDataSchema.optional()
});

export type ProjectSchema = z.infer<typeof projectSchema>;
