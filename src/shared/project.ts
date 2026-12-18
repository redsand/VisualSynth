import type { CustomShaderBlock } from './customShaderBlock';
import type { MilkShapeConfig, MilkWaveConfig } from './milkwaveParser';
import type { MilkwaveOfflineTranslationReport } from './milkwaveOfflineTranslation';
import type { PerformanceModeConfig } from './performanceGuardrails';
import { DEFAULT_PERFORMANCE_MODE_CONFIG } from './performanceGuardrails';

export { DEFAULT_DETERMINISTIC_SEED } from './deterministicPrng';

export interface MilkDropShaderData {
  warp: string;
  comp: string;
  perFrameCode: string[];
  perFrameInitCode: string[];
  perPixelCode?: string[];
  waves?: MilkWaveConfig[];
  shapes?: MilkShapeConfig[];
  textures?: string[];
  originalParameters: Record<string, number | boolean>;
  translation?: MilkwaveOfflineTranslationReport;
}

export type LayerBlendMode = 'normal' | 'add' | 'multiply' | 'screen' | 'overlay' | 'difference';

export const OUTPUT_BASE_WIDTH = 1280;
export const OUTPUT_BASE_HEIGHT = 720;

export interface OutputConfig {
  enabled: boolean;
  fullscreen: boolean;
  scale: number;
}

export const DEFAULT_OUTPUT_CONFIG: OutputConfig = {
  enabled: false,
  fullscreen: false,
  scale: 1
};

export interface LayerConfig {
  id: string;
  name: string;
  role: LayerRole;
  enabled: boolean;
  opacity: number;
  blendMode: LayerBlendMode;
  transform: {
    x: number;
    y: number;
    scale: number;
    rotation: number;
  };
  assetId?: string;
  generatorId?: string;
  inputRequired?: boolean;
  params?: Record<string, any>;
  effects?: EffectConfig[]; // Chain of local effects
  sdfScene?: any;
}

export interface ModConnection {
  id?: string;
  source: string;
  target: string;
  amount: number;
  curve: 'linear' | 'exp' | 'log';
  smoothing: number;
  bipolar: boolean;
  min: number;
  max: number;
  enabled?: boolean;
}

export interface MidiMapping {
  id?: string;
  message: 'note' | 'cc' | 'aftertouch' | 'pitchbend';
  channel: number;
  control: number;
  target: string;
  mode: 'toggle' | 'momentary' | 'trigger';
}

export type LayerRole = 'core' | 'support' | 'atmosphere';

export type SceneIntent = 'calm' | 'pulse' | 'build' | 'chaos' | 'ambient';

export type PresetCertification = 'safe' | 'degraded' | 'unstable' | 'archived';

export interface SceneTransition {
  durationMs: number;
  curve: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';
  type?: 'fade' | 'crossfade' | 'warp' | 'glitch' | 'dissolve';
}

export interface SceneTrigger {
  type: 'manual' | 'time' | 'audio';
  threshold?: number;
  minIntervalMs?: number;
}

export interface SceneLayerRoles {
  core: string[];
  support: string[];
  atmosphere: string[];
}

export interface ExpressiveFxIntentBinding {
  enabled: boolean;
  intent: SceneIntent;
  amount: number;
}

export interface EnergyBloomFx {
  enabled: boolean;
  macro: number;
  intentBinding: ExpressiveFxIntentBinding;
  expert: {
    threshold: number;
    accumulation: number;
  };
}

export interface MotionEchoFx {
  enabled: boolean;
  macro: number;
  intentBinding: ExpressiveFxIntentBinding;
  expert: {
    decay: number;
    warp: number;
  };
}

export interface RadialGravityFx {
  enabled: boolean;
  macro: number;
  intentBinding: ExpressiveFxIntentBinding;
  expert: {
    strength: number;
    radius: number;
    focusX: number;
    focusY: number;
  };
}

export interface SpectralSmearFx {
  enabled: boolean;
  macro: number;
  intentBinding: ExpressiveFxIntentBinding;
  expert: {
    offset: number;
    mix: number;
  };
}

export interface ExpressiveFxConfig {
  enabled: boolean;
  energyBloom: EnergyBloomFx;
  radialGravity: RadialGravityFx;
  motionEcho: MotionEchoFx;
  spectralSmear: SpectralSmearFx;
}

export const DEFAULT_EXPRESSIVE_INTENT_BINDING: ExpressiveFxIntentBinding = {
  enabled: false,
  intent: 'ambient',
  amount: 0.35
};

export const DEFAULT_EXPRESSIVE_FX: ExpressiveFxConfig = {
  enabled: true,
  energyBloom: {
    enabled: false,
    macro: 0.35,
    intentBinding: { ...DEFAULT_EXPRESSIVE_INTENT_BINDING },
    expert: {
      threshold: 0.55,
      accumulation: 0.65
    }
  },
  radialGravity: {
    enabled: false,
    macro: 0.3,
    intentBinding: { ...DEFAULT_EXPRESSIVE_INTENT_BINDING },
    expert: {
      strength: 0.6,
      radius: 0.65,
      focusX: 0.5,
      focusY: 0.5
    }
  },
  motionEcho: {
    enabled: false,
    macro: 0.3,
    intentBinding: { ...DEFAULT_EXPRESSIVE_INTENT_BINDING },
    expert: {
      decay: 0.6,
      warp: 0.35
    }
  },
  spectralSmear: {
    enabled: false,
    macro: 0.3,
    intentBinding: { ...DEFAULT_EXPRESSIVE_INTENT_BINDING },
    expert: {
      offset: 0.4,
      mix: 0.6
    }
  }
};

export const DEFAULT_SCENE_TRANSITION: SceneTransition = {
  durationMs: 600,
  curve: 'easeInOut'
};

export const DEFAULT_SCENE_TRIGGER: SceneTrigger = {
  type: 'manual'
};

export const DEFAULT_SCENE_ROLES: SceneLayerRoles = {
  core: [],
  support: [],
  atmosphere: []
};

export interface SceneConfig {
  id: string;
  scene_id?: string;
  name: string;
  intent?: SceneIntent;
  duration?: number;
  transition_in?: SceneTransition;
  transition_out?: SceneTransition;
  trigger?: SceneTrigger;
  assigned_layers?: SceneLayerRoles;
  layers: LayerConfig[];
  look?: SceneLook;
  _shaderData?: MilkDropShaderData;
  presetPath?: string;
  certification?: PresetCertification;
  depthScore?: number;
  complexity?: number;
  tags?: string[];
}

export interface MacroTarget {
  target: string;
  amount: number;
}

export interface MacroConfig {
  id: string;
  name: string;
  value: number;
  targets: MacroTarget[];
}

export interface StylePreset {
  id: string;
  name: string;
  settings: {
    contrast: number;
    saturation: number;
    paletteShift: number;
  };
}

export type OverlayType = 'image' | 'text';

export interface OverlayConfig {
  id: string;
  name: string;
  type: OverlayType;
  enabled: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  rotation: number;
  includeInFx: boolean;
  assetId?: string;
  assetPath?: string;
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontColor?: string;
  fontWeight?: 'normal' | 'bold';
  textShadow?: boolean;
  targetSceneId?: string;
}

export interface ColorPalette {
  id: string;
  name: string;
  colors: [string, string, string, string, string];
}

export const COLOR_PALETTES: ColorPalette[] = [
  {
    id: 'heat',
    name: 'Heat',
    colors: ['#000000', '#ff0000', '#ff7f00', '#ffff00', '#ffffff']
  },
  {
    id: 'ocean',
    name: 'Ocean',
    colors: ['#000000', '#0000ff', '#007fff', '#00ffff', '#ffffff']
  },
  {
    id: 'forest',
    name: 'Forest',
    colors: ['#000000', '#004000', '#008000', '#00c000', '#ffffff']
  },
  {
    id: 'synthwave',
    name: 'Synthwave',
    colors: ['#000000', '#ff00ff', '#7f00ff', '#00ffff', '#ffffff']
  },
  {
    id: 'industrial',
    name: 'Industrial',
    colors: ['#000000', '#808080', '#c0c0c0', '#ffffff', '#ff0000']
  },
  {
    id: 'grayscale',
    name: 'Grayscale',
    colors: ['#000000', '#404040', '#808080', '#c0c0c0', '#ffffff']
  },
  {
    id: 'citrus-pop',
    name: 'Citrus Pop',
    colors: ['#ff6b00', '#ffb100', '#ffe100', '#a6ff00', '#2aff8a']
  },
  {
    id: 'aurora',
    name: 'Aurora',
    colors: ['#2a00ff', '#00b3ff', '#00ff9d', '#a6ff00', '#ff4fd8']
  },
  {
    id: 'lagoon',
    name: 'Lagoon',
    colors: ['#0057ff', '#00b3ff', '#00f5d4', '#7cff6b', '#ffd166']
  },
  {
    id: 'ember',
    name: 'Ember',
    colors: ['#7a0011', '#ff2d00', '#ff6a00', '#ff9f1c', '#ffd000']
  },
  {
    id: 'prism',
    name: 'Prism',
    colors: ['#ff2a6d', '#ff8c42', '#f6e05e', '#5ef38c', '#3a86ff']
  },
  {
    id: 'tropical',
    name: 'Tropical',
    colors: ['#ff4d6d', '#f8c046', '#2ec4b6', '#00a6fb', '#6a4c93']
  },
  {
    id: 'velvet',
    name: 'Velvet',
    colors: ['#3a0ca3', '#7209b7', '#b5179e', '#f72585', '#4cc9f0']
  },
  {
    id: 'voltage',
    name: 'Voltage',
    colors: ['#fb5607', '#ffbe0b', '#3a86ff', '#8338ec', '#ff006e']
  },
  {
    id: 'desert-bloom',
    name: 'Desert Bloom',
    colors: ['#ff9f1c', '#ff6b6b', '#f9844a', '#90be6d', '#43aa8b']
  },
  {
    id: 'christmas',
    name: 'Christmas',
    colors: ['#0a1a0a', '#0f5132', '#d90429', '#ffd700', '#ffffff']
  }
];

export interface ParticleConfig {
  enabled: boolean;
  density: number;
  speed: number;
  size: number;
  glow: number;
  turbulence?: number;
  audioLift?: number;
}

export interface SdfConfig {
  enabled: boolean;
  shape: 'circle' | 'box' | 'triangle' | 'hexagon' | 'star' | 'ring';
  scale: number;
  edge: number;
  glow: number;
  rotation: number;
  fill: number;
  color?: [number, number, number];
}

export interface LfoConfig {
  id: string;
  name: string;
  shape: 'sine' | 'triangle' | 'saw' | 'square';
  rate: number;
  sync: boolean;
  syncDivision?: string;
  phase: number;
}

export interface EnvelopeConfig {
  id: string;
  name: string;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  hold: number;
  trigger: 'audio.peak' | 'engine.low' | 'strobe' | 'manual';
  threshold: number;
}

export interface SampleHoldConfig {
  id: string;
  name: string;
  rate: number;
  sync: boolean;
  smooth: number;
}

export interface VisualizerConfig {
  enabled: boolean;
  mode: 'off' | 'spectrum' | 'waveform' | 'oscilloscope';
  opacity: number;
  macroEnabled: boolean;
  macroId: number;
}

export interface TimelineMarker {
  id: string;
  timeMs: number;
  label: string;
}

export type AssetKind = 'texture' | 'shader' | 'video' | 'live' | 'text' | 'internal';
export type AssetColorSpace = 'srgb' | 'linear';

export interface AssetItem {
  id: string;
  name: string;
  kind: 'texture' | 'video' | 'shader' | 'live' | 'text' | 'internal';
  path?: string;
  embeddedData?: string;
  tags: string[];
  addedAt: string;
  missing?: boolean;
  hash?: string;
  mime?: string;
  width?: number;
  height?: number;
  colorSpace?: AssetColorSpace;
  thumbnail?: string;
  internalSource?: 'audio-waveform' | 'audio-spectrum' | 'modulators' | 'midi-history';
  options?: {
    loop?: boolean;
    playbackRate?: number;
    reverse?: boolean;
    frameBlend?: number;
    textureSampling?: 'linear' | 'nearest';
    generateMipmaps?: boolean;
    duration?: number;
    liveSource?: 'webcam' | 'screen' | 'ndi' | 'spout';
    text?: string;
    font?: string;
    fontSize?: number;
    fontColor?: string;
    shaderSource?: string;
  };
}

export interface PluginEntry {
  id: string;
  name: string;
  version: string;
  author: string;
  kind: 'generator' | 'effect';
  entry: string;
  enabled: boolean;
  addedAt: string;
}

export type PadAction =
  | 'none'
  | 'toggle-plasma'
  | 'toggle-spectrum'
  | 'origami-mountain'
  | 'origami-valley'
  | 'origami-collapse'
  | 'origami-explode'
  | 'gravity-spawn-fixed'
  | 'gravity-spawn-audio'
  | 'gravity-destroy'
  | 'gravity-toggle-polarity'
  | 'gravity-flip-last'
  | 'gravity-collapse'
  | 'glyph-stack'
  | 'glyph-orbit'
  | 'glyph-explode'
  | 'glyph-sentence'
  | 'crystal-seed'
  | 'crystal-grow'
  | 'crystal-fracture'
  | 'crystal-melt'
  | 'ink-fine'
  | 'ink-dry'
  | 'ink-neon'
  | 'ink-lifespan'
  | 'ink-pressure'
  | 'topo-quake'
  | 'topo-landslide'
  | 'topo-plate'
  | 'weather-storm'
  | 'weather-fog'
  | 'weather-calm'
  | 'weather-hurricane'
  | 'portal-spawn'
  | 'portal-collapse'
  | 'portal-transition'
  | 'oscillo-capture'
  | 'oscillo-freeze'
  | 'oscillo-rotate'
  | 'strobe'
  | 'scene-next'
  | 'scene-prev'
  | 'macro-1'
  | 'macro-2'
  | 'macro-3'
  | 'macro-4'
  | 'macro-5'
  | 'macro-6'
  | 'macro-7'
  | 'macro-8'
  | 'toggle-lightning'
  | 'toggle-analog-oscillo'
  | 'toggle-speaker-cone'
  | 'toggle-glitch-scanline'
  | 'toggle-laser-starfield'
  | 'toggle-pulsing-ribbons'
  | 'toggle-electric-arc'
  | 'toggle-pyro-burst'
  | 'toggle-geo-wireframe'
  | 'toggle-signal-noise'
  | 'toggle-infinite-wormhole'
  | 'toggle-ribbon-tunnel'
  | 'toggle-fractal-tunnel'
  | 'toggle-circuit-conduit'
  | 'toggle-aura-portal'
  | 'toggle-freq-terrain'
  | 'toggle-data-stream'
  | 'toggle-caustic-liquid'
  | 'toggle-shimmer-veil';

export interface VisualSynthProject {
  version: number;
  name: string;
  category?: string;
  intendedMusicStyle?: string;
  visualIntentTags?: string[];
  createdAt: string;
  updatedAt?: string;
  // Required: the zod schema (outputConfigSchema.default(DEFAULT_OUTPUT_CONFIG))
  // and DEFAULT_PROJECT always populate this. Was `output?` previously, which
  // drifted from the schema and forced every `project.output` read to be
  // `OutputConfig | undefined`.
  output: OutputConfig;
  stylePresets: StylePreset[];
  activeStylePresetId: string;
  palettes: ColorPalette[];
  activePaletteId: string;
  macros: MacroConfig[];
  effects: EffectConfig;
  expressiveFx: ExpressiveFxConfig;
  particles: ParticleConfig;
  sdf: SdfConfig;
  visualizer: VisualizerConfig;
  lfos: LfoConfig[];
  envelopes: EnvelopeConfig[];
  sampleHold: SampleHoldConfig[];
  padMappings: PadAction[];
  timelineMarkers: TimelineMarker[];
  assets: AssetItem[];
  plugins: PluginEntry[];
  scenes: SceneConfig[];
  modMatrix: ModConnection[];
  midiMappings: MidiMapping[];
  /** Live-mode scene pads (scene ids, null = empty). See projectSchema. */
  livePads?: Array<string | null>;
  activeSceneId: string;
  activeModeId: string;
  activeEngineId: string;
  colorChemistry?: string[];
  roleWeights?: {
    core: number;
    support: number;
    atmosphere: number;
  };
  tempoSync?: {
    bpm: number;
    source: 'manual' | 'auto' | 'network';
  };
  /** Global audio-reaction smoothing for visuals (1 = instant, <1 lazier). */
  audioReaction?: number;
  overlays?: OverlayConfig[];
  customShaderBlocks?: CustomShaderBlock[];
  performanceMode?: PerformanceModeConfig;
  // Per-asset-layer blend mode + audio-react overrides persisted on save.
  // Optional; absent/{} falls back to the renderer's built-in per-layer
  // defaults. Only entries the user edited are stored.
  assetLayerBlendModes?: Record<string, number>;
  assetLayerAudioReact?: Record<string, number>;
  _shaderData?: MilkDropShaderData;
}

export type FxScope = 'global' | 'scene' | 'layer';

export interface EffectConfig {
  id?: string;
  name?: string;
  scope?: FxScope;
  enabled: boolean;
  bloom: number;
  blur: number;
  chroma: number;
  posterize: number;
  kaleidoscope: number;
  feedback: number;
  persistence: number;
}

export interface SceneLook {
  // Schema (projectSchema `effectsSchema`) normalizes this to a single
  // EffectConfig: it accepts a bare object or a 1-element array and unwraps
  // the array via .transform. Both the index.ts render loop (reads .enabled /
  // .bloom directly) and sceneRuntime consume it as a single object; the FX
  // graph builder (RenderGraph) still coerces with Array.isArray for any
  // pre-parse legacy data. The old `EffectConfig[]` here was stale and caused
  // the render path's single-object access to fail type-checking.
  effects?: EffectConfig;
  particles?: ParticleConfig;
  sdf?: SdfConfig;
  visualizer?: {
    enabled: boolean;
    mode: 'off' | 'spectrum' | 'waveform' | 'oscilloscope';
    opacity: number;
    macroEnabled: boolean;
    macroId: number;
  };
  stylePresets?: StylePreset[];
  activeStylePresetId?: string;
  palettes?: ColorPalette[];
  activePaletteId?: string;
  macros?: MacroConfig[];
  modMatrix?: ModConnection[];
}

export const DEFAULT_PROJECT: VisualSynthProject = {
  version: 6,
  name: 'Performance Template',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  output: { ...DEFAULT_OUTPUT_CONFIG },
  stylePresets: [],
  activeStylePresetId: 'style-neutral',
  palettes: COLOR_PALETTES,
  activePaletteId: 'heat',
  macros: [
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
    {
      id: 'macro-5',
      name: 'Macro 5',
      value: 0.5,
      targets: []
    },
    {
      id: 'macro-6',
      name: 'Macro 6',
      value: 0.5,
      targets: []
    },
    {
      id: 'macro-7',
      name: 'Macro 7',
      value: 0.5,
      targets: []
    },
    {
      id: 'macro-8',
      name: 'Macro 8',
      value: 0.5,
      targets: []
    }
  ],
  effects: {
    enabled: true,
    bloom: 0.25,
    blur: 0.05,
    chroma: 0.15,
    posterize: 0.1,
    kaleidoscope: 0.2,
    feedback: 0.1,
    persistence: 0.25
  },
  expressiveFx: DEFAULT_EXPRESSIVE_FX,
  particles: {
    enabled: true,
    density: 0.55,
    speed: 0.35,
    size: 0.5,
    glow: 0.8
  },
  sdf: {
    enabled: false,
    shape: 'triangle',
    scale: 0.55,
    edge: 0.06,
    glow: 0.65,
    rotation: 0.2,
    fill: 0.4,
    color: [1.0, 0.6, 0.25]
  },
  visualizer: {
    enabled: false,
    mode: 'off',
    opacity: 0.8,
    macroEnabled: false,
    macroId: 8
  },
  lfos: [
    {
      id: 'lfo-1',
      name: 'LFO 1',
      shape: 'sine',
      rate: 0.5,
      sync: true,
      phase: 0
    },
    {
      id: 'lfo-2',
      name: 'LFO 2',
      shape: 'triangle',
      rate: 1,
      sync: true,
      phase: 0.25
    },
    {
      id: 'lfo-3',
      name: 'LFO 3',
      shape: 'saw',
      rate: 0.75,
      sync: true,
      phase: 0.5
    },
    {
      id: 'lfo-4',
      name: 'LFO 4',
      shape: 'square',
      rate: 0.35,
      sync: false,
      phase: 0.1
    }
  ],
  envelopes: [
    {
      id: 'env-1',
      name: 'Env 1',
      trigger: 'engine.low',
      threshold: 0.65,
      attack: 0.05,
      decay: 0.2,
      sustain: 0.4,
      hold: 0.1,
      release: 0.8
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
  ],
  sampleHold: [
    {
      id: 'sh-1',
      name: 'S&H 1',
      rate: 0.5,
      sync: true,
      smooth: 0.2
    },
    {
      id: 'sh-2',
      name: 'S&H 2',
      rate: 2,
      sync: false,
      smooth: 0.1
    }
  ],
  padMappings: (() => {
    const mappings: PadAction[] = new Array(256).fill('none');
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
  })(),
  timelineMarkers: [],
  assets: [
    {
      id: 'internal-waveform',
      name: 'Live Waveform',
      kind: 'internal',
      internalSource: 'audio-waveform',
      tags: ['internal', 'audio'],
      addedAt: new Date().toISOString()
    },
    {
      id: 'internal-spectrum',
      name: 'Audio Spectrum',
      kind: 'internal',
      internalSource: 'audio-spectrum',
      tags: ['internal', 'audio'],
      addedAt: new Date().toISOString()
    },
    {
      id: 'internal-modulators',
      name: 'Modulator Matrix',
      kind: 'internal',
      internalSource: 'modulators',
      tags: ['internal', 'mod'],
      addedAt: new Date().toISOString()
    },
    {
      id: 'internal-midi',
      name: 'MIDI History',
      kind: 'internal',
      internalSource: 'midi-history',
      tags: ['internal', 'midi'],
      addedAt: new Date().toISOString()
    }
  ],
  plugins: [],
  overlays: [],
  scenes: [
    {
      id: 'scene-1',
      scene_id: 'scene-1',
      name: 'Main Scene',
      intent: 'ambient',
      duration: 0,
      transition_in: { ...DEFAULT_SCENE_TRANSITION },
      transition_out: { ...DEFAULT_SCENE_TRANSITION },
      trigger: { ...DEFAULT_SCENE_TRIGGER },
      assigned_layers: {
        core: ['layer-plasma', 'layer-spectrum'],
        support: ['layer-origami', 'layer-glyph', 'layer-crystal'],
        atmosphere: ['layer-inkflow', 'layer-topo', 'layer-weather', 'layer-portal', 'layer-media', 'layer-oscillo']
      },
      layers: [
        {
          id: 'layer-plasma',
          name: 'Shader Plasma',
          role: 'core',
          enabled: true,
          opacity: 0.75,
          blendMode: 'screen',
          transform: { x: 0, y: 0, scale: 1.05, rotation: 0.05 }
        },
        {
          id: 'layer-spectrum',
          name: 'Spectrum Bars',
          role: 'support',
          enabled: true,
          opacity: 0.75,
          blendMode: 'add',
          transform: { x: 0, y: 0, scale: 1, rotation: 0 }
        },
        {
          id: 'layer-origami',
          name: 'Origami Fold',
          role: 'support',
          enabled: false,
          opacity: 0.85,
          blendMode: 'screen',
          transform: { x: 0, y: 0, scale: 1, rotation: 0 }
        },
        {
          id: 'layer-glyph',
          name: 'Glyph Language',
          role: 'support',
          enabled: false,
          opacity: 0.8,
          blendMode: 'screen',
          transform: { x: 0, y: 0, scale: 1, rotation: 0 }
        },
        {
          id: 'layer-crystal',
          name: 'Crystal Harmonics',
          role: 'support',
          enabled: false,
          opacity: 0.85,
          blendMode: 'screen',
          transform: { x: 0, y: 0, scale: 1, rotation: 0 }
        },
        {
          id: 'layer-inkflow',
          name: 'Ink Flow',
          role: 'atmosphere',
          enabled: false,
          opacity: 0.85,
          blendMode: 'screen',
          transform: { x: 0, y: 0, scale: 1, rotation: 0 }
        },
        {
          id: 'layer-topo',
          name: 'Topo Terrain',
          role: 'atmosphere',
          enabled: false,
          opacity: 0.85,
          blendMode: 'screen',
          transform: { x: 0, y: 0, scale: 1, rotation: 0 }
        },
        {
          id: 'layer-weather',
          name: 'Audio Weather',
          role: 'atmosphere',
          enabled: false,
          opacity: 0.85,
          blendMode: 'screen',
          transform: { x: 0, y: 0, scale: 1, rotation: 0 }
        },
        {
          id: 'layer-portal',
          name: 'Wormhole Portal',
          role: 'atmosphere',
          enabled: false,
          opacity: 0.85,
          blendMode: 'screen',
          transform: { x: 0, y: 0, scale: 1, rotation: 0 },
          params: {
            autoSpawn: 1,
            style: 0
          }
        },
        {
          id: 'layer-media',
          name: 'Media Overlay',
          role: 'support',
          enabled: false,
          opacity: 0.9,
          blendMode: 'screen',
          transform: { x: 0, y: 0, scale: 1, rotation: 0 }
        },
        {
          id: 'layer-oscillo',
          name: 'Sacred Oscilloscope',
          role: 'support',
          enabled: false,
          opacity: 0.85,
          blendMode: 'screen',
          transform: { x: 0, y: 0, scale: 1, rotation: 0 }
        }
      ]
    }
  ],
  modMatrix: [],
  midiMappings: [],
  activeSceneId: 'scene-1',
  activeModeId: '',
  activeEngineId: 'engine-radial-core',
  colorChemistry: ['analog', 'balanced'],
  roleWeights: { core: 1, support: 1, atmosphere: 1 },
  tempoSync: { bpm: 120, source: 'auto' },
  customShaderBlocks: [],
  performanceMode: { ...DEFAULT_PERFORMANCE_MODE_CONFIG }
};

export const reorderScenes = (project: VisualSynthProject, fromIndex: number, toIndex: number): VisualSynthProject => {
  const { scenes } = project;
  if (fromIndex < 0 || fromIndex >= scenes.length || toIndex < 0 || toIndex >= scenes.length) {
    return project;
  }
  const next = [...scenes];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return { ...project, scenes: next };
};
