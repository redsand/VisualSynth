import { toFileUrl, toMediaUrl } from '../shared/fileUrl';
import type { AssetItem, MilkDropShaderData } from '../shared/project';
import type { AssetTextureSampling } from '../shared/assets';
import { buildSdfShader } from './sdf/compile/glslBuilder';
import { buildFragmentShader, shaderCacheKey, mergeShaderBlocks } from './render/shaderBuilder';
import type { CustomShaderBlock } from '../shared/customShaderBlock';
import { GENERATOR_SHADER_BLOCKS } from '../shared/generatorShaderBlocks';
import SHADER_PREAMBLE from './shaders/preamble.glsl';
import SHADER_MAIN_TEMPLATE from './shaders/mainTemplate.glsl';
import type { RenderState } from './renderState';
import { collectActiveUniformLookup, hasUniform } from './uniformIntrospection';
import {
  createMilkDropRenderer,
  type MilkDropRenderer,
  type MilkDropNativeRuntimeReport
} from './milkdropRenderer';
import { type MilkDropCompileReport, type MilkwaveRuntimeStatus } from '../shared/milkwaveStatus';
export type {
  RenderTelemetryState,
  RenderLayerEnabledState,
  RenderColorPipelineState,
  RenderTransitionState,
  RenderPostFxState,
  RenderSdfState,
  RenderState,
} from './renderState';

/**
 * Size the drawing buffer to the element's on-screen size times `renderScale`:
 * < 1 renders fewer pixels than displayed (the output window's 1080p cap);
 * > 1 renders more (the preview rendering at the mirrored output's resolution).
 */
/**
 * Global beat punch on milkwave scenes. Audits disable it
 * (window.__vsDisableBeatPulse) so a frozen scene can't pass the motion
 * check on beat pulses alone.
 */
let beatPulseEnabled = true;
export const setBeatPulseEnabled = (enabled: boolean) => { beatPulseEnabled = enabled; };

export const resizeCanvasToDisplaySize = (canvas: HTMLCanvasElement, renderScale = 1) => {
  const dpr = (window.devicePixelRatio || 1) * Math.min(4, Math.max(0.25, renderScale));
  const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    return true;
  }
  return false;
};

export interface RendererOptions {
  onError?: (error: string, type: 'vertex' | 'fragment' | 'link' | 'shapes' | 'waves') => void;
  /** A MilkDrop preset's own shaders could not be used; the built-in renderer draws it instead. */
  onMilkDropUnusable?: (info: { warpStatus?: string; compStatus?: string }) => void;
}

export interface RenderDebugSnapshot {
  timestampMs: number;
  drawCallCount: number;
  currentProgramKind: 'standard' | 'advanced-sdf' | 'none';
  passNames: string[];
  framebufferAllocated: boolean;
  framebufferRebound: boolean;
  uniformsApplied: boolean;
  finalCompositeAttached: boolean;
  shaderVariantKey: string | null;
  pendingShaderVariantKey: string | null;
  currentProgramGenerators: string[];
  pendingProgramGenerators: string[] | null;
}

export const createGLRenderer = (canvas: HTMLCanvasElement, options: RendererOptions = {}) => {
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
  if (!gl) {
    throw new Error('WebGL2 required');
  }

  const extParallel = gl.getExtension('KHR_parallel_shader_compile');
  let pendingProgram: { program: WebGLProgram, activeIds: Set<string>, cacheKey: string } | null = null;
  const pendingPrecompiles: { program: WebGLProgram, cacheKey: string }[] = [];

  let lastShaderError: string | null = null;
  let customPlasmaSource: string | null = null;
  let contextLost = false;
  let contextRestoring = false;
  // Monotonic generation bumped on every context loss. Asset loads tag
  // themselves with the generation at start; if the context is lost while a
  // (necessarily async) load is in flight, the generation differs on
  // completion and the now-invalid texture is discarded instead of being
  // cached/bound. Without this, a load started before loss resolves after
  // the context-restore handler has already cleared assetCache, re-polluting
  // it with a null/invalid texture that the renderer would try to sample.
  let contextGeneration = 0;

  // Handle WebGL context loss / restore
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    contextRestoring = false;
    contextGeneration += 1;
    console.warn('[GLRenderer] WebGL context lost — marking all resources invalid');
    // Clear all caches immediately to prevent use of invalid resources
    programCache.clear();
    activeUniformLookupCache.clear();
    uniformLocationCache.clear();
    missingUniforms.clear();
    uniformWarningsLogged = false;
    // Mark programs as null since they're now invalid
    standardProgram = null;
    advancedSdfProgram = null;
    currentProgram = null;
    currentShaderVariantKey = null;
    // Clear pending compiles - they're now invalid
    if (pendingProgram) {
      untrackProgram(pendingProgram.program);
      pendingProgram = null;
    }
    pendingPrecompiles.forEach(p => {
      untrackProgram(p.program);
    });
    pendingPrecompiles.length = 0;
    // Untrack internal textures — they're invalid after context loss
    untrackTexture(waveformTexture);
    untrackTexture(spectrumTexture);
    untrackTexture(modulatorTexture);
    untrackTexture(midiTexture);
    untrackTexture(previousFrameTexture);
    untrackBuffer(positionBuffer);
    canvas.dispatchEvent(new CustomEvent('visualsynth-contextlost'));
  });
  canvas.addEventListener('webglcontextrestored', () => {
    console.log('[GLRenderer] WebGL context restored — deferring all GL rebuild');
    contextLost = false;
    contextRestoring = true;

    // --- Zero GL calls here — the D3D11 device may still be unstable immediately
    // after the restored event fires (DXGI TDR recovery). Any GL call in this
    // handler can trigger a second CONTEXT_LOST before the driver finishes reset.
    // Only clear CPU-side caches; push every GL operation into the setTimeout. ---
    programCache.clear();
    activeUniformLookupCache.clear();
    uniformLocationCache.clear();
    currentCustomBlocksHash = '';
    missingUniforms.clear();
    uniformWarningsLogged = false;
    advancedSdfProgram = null;
    advancedSdfUniforms = [];
    advancedSdfUniformLocations.clear();
    milkDropCompositeProgram = null;
    milkDropEnabled = false;
    milkDropRenderer = null;
    lastMilkDropWarp = '';
    lastMilkDropComp = '';
    previousFrameWidth = 0;
    previousFrameHeight = 0;
    pendingPrecompiles.length = 0;

    // Clear CPU-side asset references (no gl.deleteTexture — context is gone)
    assetCache.forEach(entry => { if (entry.texture) untrackTexture(entry.texture); });
    assetCache.clear();
    pendingAssetLoads.clear();
    Object.keys(layerBindings).forEach(key => { delete layerBindings[key as AssetLayerId]; });

    // Give the GPU driver 500 ms to fully stabilize before issuing any GL work.
    // A second context loss arriving within this window is handled by the contextlost
    // listener resetting contextLost = true, which the guard below will catch.
    let attempt = 0;
    const tryRebuild = () => {
      attempt++;
      if (contextLost) {
        console.warn(`[GLRenderer] Context re-lost before rebuild attempt ${attempt}; aborting`);
        return;
      }
      console.log(`[GLRenderer] WebGL rebuild attempt ${attempt}`);
      try {
        // initInternalTextures() untracks the (now-dead) old handles and
        // creates fresh, parameterized ones. The previous createInternalTextures()
        // call here created an extra set of 5 textures that were never
        // parameterized or referenced — leaked on every context restore.
        initInternalTextures();

        positionBuffer = trackBuffer(gl.createBuffer());
        if (positionBuffer) {
          gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
        }

        standardProgram = getOrCompileProgram(
          currentActiveIds,
          currentSdfUniforms,
          currentSdfFunctions,
          currentSdfMapBody,
          currentPlasmaSource,
          currentCustomBlocks,
          false,
          currentFxUniforms,
          currentSdfColorBody
        );
        currentProgram = standardProgram;
        currentShaderVariantKey = standardProgram
          ? shaderCacheKey(currentActiveIds, currentSdfMapBody, currentPlasmaSource ?? '', currentCustomBlocksHash + currentFxUniforms)
          : null;

        if (gl.getError() !== gl.NO_ERROR && attempt < 3) {
          // GL error during rebuild — driver still unstable, retry with backoff
          console.warn(`[GLRenderer] GL error after rebuild attempt ${attempt}; retrying in ${attempt * 500}ms`);
          setTimeout(tryRebuild, attempt * 500);
          return;
        }

        contextRestoring = false;
        console.log('[GLRenderer] WebGL context restore complete');
        canvas.dispatchEvent(new CustomEvent('visualsynth-contextrestored'));
      } catch (err) {
        if (attempt < 3) {
          console.warn(`[GLRenderer] Rebuild attempt ${attempt} threw; retrying in ${attempt * 500}ms`, err);
          setTimeout(tryRebuild, attempt * 500);
        } else {
          console.error('[GLRenderer] WebGL context restore failed after 3 attempts:', err);
          contextRestoring = false;
        }
      }
    };
    setTimeout(tryRebuild, 500);
  });

  // --- Generator Diagnostics ---
  const missingUniforms = new Set<string>();
  let uniformWarningsLogged = false;
  const generatorDiagnostics: Map<string, { enabled: boolean; opacity: number; uniformsBound: boolean }> = new Map();

  // --- Resource Tracking ---
  let textureCount = 0;
  let framebufferCount = 0;
  let bufferCount = 0;
  let programCount = 0;
  let shaderCount = 0;

  const trackTexture = (tex: WebGLTexture | null) => { if (tex) textureCount++; return tex; };
  const untrackTexture = (tex: WebGLTexture | null) => { if (tex) textureCount--; };
  const trackFramebuffer = (fbo: WebGLFramebuffer | null) => { if (fbo) framebufferCount++; return fbo; };
  const untrackFramebuffer = (fbo: WebGLFramebuffer | null) => { if (fbo) framebufferCount--; };
  const trackBuffer = (buf: WebGLBuffer | null) => { if (buf) bufferCount++; return buf; };
  const untrackBuffer = (buf: WebGLBuffer | null) => { if (buf) bufferCount--; };
  const trackProgram = (prog: WebGLProgram | null) => { if (prog) programCount++; return prog; };
  const untrackProgram = (prog: WebGLProgram | null) => { if (prog) programCount--; };
  const trackShader = (shader: WebGLShader | null) => { if (shader) shaderCount++; return shader; };
  const untrackShader = (shader: WebGLShader | null) => { if (shader) shaderCount--; };

  const vertexShaderSrc = `#version 300 es
in vec2 position;
out vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

  let currentPalette: [number, number, number][] = [
    [0.0, 0.0, 0.0],
    [0.0, 0.0, 0.0],
    [0.0, 0.0, 0.0],
    [0.0, 0.0, 0.0],
    [0.0, 0.0, 0.0]
  ];
  let advancedSdfProgram: WebGLProgram | null = null;
  let advancedSdfUniforms: any[] = [];
  let advancedSdfUniformLocations: Map<string, WebGLUniformLocation | null> = new Map();
  let milkDropRenderer: MilkDropRenderer | null = null;
  let currentMilkDropShaderData: MilkDropShaderData | null = null;
  let milkDropEnabled = false;
  let milkDropTexture: WebGLTexture | null = null;

  // Mutable so they can be recreated after a WebGL context loss+restore:
  // the old WebGLTexture handles are invalidated by the restore and must be
  // replaced with fresh createTexture() objects, not just re-parameterised.
  let waveformTexture: WebGLTexture | null = null;
  let spectrumTexture: WebGLTexture | null = null;
  let modulatorTexture: WebGLTexture | null = null;
  let midiTexture: WebGLTexture | null = null;
  let previousFrameTexture: WebGLTexture | null = null;
  let previousFrameWidth = 0;
  let previousFrameHeight = 0;

  const initInternalTextures = () => {
    // Drop any previous handles (no-op on first init; after a context restore
    // the old names are already dead so we only need to untrack our counter,
    // not call deleteTexture which would touch the lost context).
    if (waveformTexture) untrackTexture(waveformTexture);
    if (spectrumTexture) untrackTexture(spectrumTexture);
    if (modulatorTexture) untrackTexture(modulatorTexture);
    if (midiTexture) untrackTexture(midiTexture);
    if (previousFrameTexture) untrackTexture(previousFrameTexture);
    waveformTexture = trackTexture(gl.createTexture());
    spectrumTexture = trackTexture(gl.createTexture());
    modulatorTexture = trackTexture(gl.createTexture());
    midiTexture = trackTexture(gl.createTexture());
    previousFrameTexture = trackTexture(gl.createTexture());
    // Force the previous-frame backing store to reallocate against the new
    // texture on the next render (size check uses these cached dims).
    previousFrameWidth = 0;
    previousFrameHeight = 0;

    // R32F textures (waveform, spectrum, modulators, midi) are not linearly filterable in WebGL2
    // without OES_texture_float_linear — use NEAREST to avoid silent zeros.
    [waveformTexture, spectrumTexture, modulatorTexture, midiTexture].forEach(tex => {
        if (!tex) return;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    });
    // previousFrame is RGBA UNSIGNED_BYTE — linear filtering is fine
    if (previousFrameTexture) {
      gl.bindTexture(gl.TEXTURE_2D, previousFrameTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
  };
  initInternalTextures();

  const ensurePreviousFrameTextureSize = () => {
    // Cache the ALLOCATED size (>=1), not the raw canvas size: a zero-sized
    // canvas (hidden pane, pre-layout output window) used to compare 0 === 0,
    // skip allocation, and leave the texture with NO storage — every
    // clearHistory texSubImage2D then failed with
    // "GL_INVALID_VALUE: Offset overflows texture dimensions" each frame.
    const w = Math.max(1, canvas.width);
    const h = Math.max(1, canvas.height);
    if (previousFrameWidth === w && previousFrameHeight === h) {
      return false;
    }
    gl.bindTexture(gl.TEXTURE_2D, previousFrameTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    previousFrameWidth = w;
    previousFrameHeight = h;
    return true;
  };

  const clearHistory = () => {
    ensurePreviousFrameTextureSize();
    gl.bindTexture(gl.TEXTURE_2D, previousFrameTexture);
    const w = Math.max(1, canvas.width);
    const h = Math.max(1, canvas.height);
    const emptyFrame = new Uint8Array(w * h * 4);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      w,
      h,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      emptyFrame
    );
  };

  const compileShader = (type: number, source: string) => {
    const shader = trackShader(gl.createShader(type));
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) || 'Unknown error';
      lastShaderError = log;
      console.error('Shader compile error:', log);
      
      if (options.onError) {
        options.onError(log, type === gl.VERTEX_SHADER ? 'vertex' : 'fragment');
      }

      const hasCustom = source.includes('customPlasma');
      if (hasCustom || source.length < 4000) {
        const numbered = source
          .split('\n')
          .map((line, i) => `${String(i + 1).padStart(4, '0')}: ${line}`)
          .join('\n');
        console.error('Shader source (numbered):\n', numbered);
      } else {
        console.error('Shader source omitted (too large).');
      }
      untrackShader(shader);
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const createProgram = (vSource: string, fSource: string, deferLinkCheck = false) => {
    const vs = compileShader(gl.VERTEX_SHADER, vSource);
    const fs = compileShader(gl.FRAGMENT_SHADER, fSource);
    if (!vs || !fs) {
      if (vs) { untrackShader(vs); gl.deleteShader(vs); }
      if (fs) { untrackShader(fs); gl.deleteShader(fs); }
      return null;
    }
    const prog = trackProgram(gl.createProgram());
    if (!prog) {
      untrackShader(vs); gl.deleteShader(vs);
      untrackShader(fs); gl.deleteShader(fs);
      return null;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);

    if (!deferLinkCheck) {
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(prog) || 'Unknown link error';
        lastShaderError = log;
        console.error('Program link error:', log);

        if (options.onError) {
          options.onError(log, 'link');
        }

        untrackProgram(prog);
        gl.deleteProgram(prog);
        untrackShader(vs); gl.deleteShader(vs);
        untrackShader(fs); gl.deleteShader(fs);
        return null;
      }
    }
    // Detach and delete shaders after successful link to prevent resource leaks.
    // WebGL keeps them alive as long as they're attached to a program.
    gl.detachShader(prog, vs);
    gl.detachShader(prog, fs);
    untrackShader(vs); gl.deleteShader(vs);
    untrackShader(fs); gl.deleteShader(fs);

    return prog;
  };
  // Shader program cache to avoid recompiling the same shader variants
  const programCache = new Map<string, WebGLProgram>();
  const activeUniformLookupCache = new Map<WebGLProgram, Set<string>>();
  const uniformLocationCache = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();

  // Cache current SDF parameters for recompilation
  let currentSdfUniforms = '';
  let currentSdfFunctions = '';
  let currentSdfMapBody = 'return vec2(10.0, 0.0);';
  let currentSdfColorBody = 'return vec3(1.0);';
  let currentPlasmaSource: string | null = null;
  let currentFxUniforms = '';
  let currentActiveIds = new Set<string>();
  let currentCustomBlocks: CustomShaderBlock[] = [];
  let currentCustomBlocksHash = '';
  let currentShaderVariantKey: string | null = null;
  let lastRenderSnapshot: RenderDebugSnapshot = {
    timestampMs: 0,
    drawCallCount: 0,
    currentProgramKind: 'none',
    passNames: [],
    framebufferAllocated: false,
    framebufferRebound: false,
    uniformsApplied: false,
    finalCompositeAttached: false,
    shaderVariantKey: null,
    pendingShaderVariantKey: null,
    currentProgramGenerators: [],
    pendingProgramGenerators: null
  };

  const getOrCompileProgram = (
    activeIds: Set<string>,
    sdfUniforms = '',
    sdfFunctions = '',
    sdfMapBody = 'return vec2(10.0, 0.0);',
    plasmaSource: string | null = null,
    customBlocks: CustomShaderBlock[] = [],
    deferLinkCheck = false,
    fxUniforms = '',
    sdfColorBody = 'return vec3(1.0);'
  ): WebGLProgram | null => {
    const customHash = [...customBlocks]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(b => b.id + ':' + (b.uniforms ?? '').replace(/\s+/g, '') + (b.functions ?? '').replace(/\s+/g, '') + (b.mainCall ?? '').replace(/\s+/g, ''))
      .join('|');
    const key = shaderCacheKey(activeIds, sdfMapBody, plasmaSource ?? '', customHash + fxUniforms);

    // Check cache first
    if (programCache.has(key)) {
      return programCache.get(key)!;
    }

    // Compile new shader
    const effectiveBlocks = mergeShaderBlocks(GENERATOR_SHADER_BLOCKS, customBlocks);
    const fSrc = buildFragmentShader(
      { preamble: SHADER_PREAMBLE, mainTemplate: SHADER_MAIN_TEMPLATE },
      effectiveBlocks,
      activeIds,
      sdfUniforms, sdfFunctions, sdfMapBody, plasmaSource,
      fxUniforms,
      sdfColorBody
    );

    const prog = createProgram(vertexShaderSrc, fSrc, deferLinkCheck);
    if (prog && !deferLinkCheck) {
      if (programCache.has(key)) {
        const oldProg = programCache.get(key);
        if (oldProg) {
          untrackProgram(oldProg);
          gl.deleteProgram(oldProg);
        }
      }
      programCache.set(key, prog);
    }
    return prog ?? null;
  };

  const EMPTY_GENERATOR_SET = new Set<string>();

  // Start from a minimal shader and switch to scene/project-specific variants once loaded.
  // initialFx provides uscene_scene_0_* uniform declarations for the boot shader before any project
  // is loaded, keeping getFxUniformsDeclarations cache keys consistent.  mainTemplate itself uses
  // the global uBloom/uChroma/uBlur/uPosterize uniforms (declared in preamble.glsl).
  const initialFx = 'uniform float uscene_scene_0_bloom;\nuniform float uscene_scene_0_chroma;\nuniform float uscene_scene_0_blur;\nuniform float uscene_scene_0_posterize;\n';
  let standardProgram = getOrCompileProgram(
    EMPTY_GENERATOR_SET,
    '', '', 'return vec2(10.0, 0.0);', null, [], false, initialFx
  );
  if (!standardProgram) {
    throw new Error('Failed to compile standard shader program.');
  }
  currentShaderVariantKey = shaderCacheKey(EMPTY_GENERATOR_SET, 'return vec2(10.0, 0.0);', '', initialFx);
  let currentProgram: WebGLProgram | null = standardProgram;
  let lastSdfSceneJson = '';

  const updateAdvancedSdfProgram = (scene: any) => {
    const sceneJson = JSON.stringify(scene || {});
    if (sceneJson === lastSdfSceneJson) return;
    lastSdfSceneJson = sceneJson;
    if (!scene || !scene.nodes || scene.nodes.length === 0) {
      advancedSdfProgram = null; return;
    }
    try {
      const compiled = buildSdfShader(scene.nodes, scene.connections || [], scene.mode || '2d');
      const uniformsCode = compiled.uniforms.map(u => `uniform ${u.type} ${u.name};`).join('\n');

      // Update current SDF parameters
      currentSdfUniforms = uniformsCode;
      currentSdfFunctions = compiled.functionsCode;
      currentSdfMapBody = compiled.mapBody;
      currentSdfColorBody = compiled.colorBody;

      const newProg = getOrCompileProgram(
        currentActiveIds,
        uniformsCode,
        compiled.functionsCode,
        compiled.mapBody,
        customPlasmaSource,
        currentCustomBlocks,
        false,
        currentFxUniforms,
        compiled.colorBody
      );
      if (newProg) {
        advancedSdfProgram = newProg;
        advancedSdfUniforms = compiled.uniforms;
        advancedSdfUniformLocations.clear();
        advancedSdfUniforms.forEach(u => advancedSdfUniformLocations.set(u.name, gl.getUniformLocation(newProg, u.name)));
      }
    } catch (err) {
      console.error('Failed to build advanced SDF shader:', err);
      advancedSdfProgram = null;
    }
  };

  let lastMilkDropWarp = '';
  let lastMilkDropComp = '';
  let milkDropCompositeProgram: WebGLProgram | null = null;

  /** Pre-compile a scene's MilkDrop programs (cache) without switching to it. */
  const warmMilkDropShaders = (shaderData: MilkDropShaderData | null): number => {
    if (!shaderData || gl.isContextLost()) return 0;
    if (!milkDropRenderer) {
      milkDropRenderer = createMilkDropRenderer({ canvas, onError: options.onError });
    }
    try { return milkDropRenderer.warmShaders(shaderData); } catch { return 0; }
  };

  const updateMilkDropShaders = (shaderData: MilkDropShaderData | null) => {
    if (!shaderData) {
      if (milkDropEnabled) {
        console.log('[GLRenderer] No MilkDrop shader data, disabling MilkDrop');
      }
      currentMilkDropShaderData = null;
      milkDropEnabled = false;
      lastMilkDropWarp = '';
      lastMilkDropComp = '';
      return;
    }

    // Skip recompilation if shader source hasn't changed
    if (shaderData.warp === lastMilkDropWarp && shaderData.comp === lastMilkDropComp) {
      return;
    }

    currentMilkDropShaderData = shaderData;
    milkDropEnabled = true;
    lastMilkDropWarp = shaderData.warp;
    lastMilkDropComp = shaderData.comp;

    if (!milkDropRenderer) {
      milkDropRenderer = createMilkDropRenderer({ canvas, onError: options.onError });
    }

    const success = milkDropRenderer.compileShaders(shaderData);
    if (!success) {
      console.warn('[GLRenderer] MilkDrop shaders failed to compile even with fallbacks, disabling custom MilkDrop path');
      currentMilkDropShaderData = null;
      milkDropEnabled = false;
      lastMilkDropWarp = '';
      lastMilkDropComp = '';
    } else {
      const report = milkDropRenderer.getLastCompileReport();
      const warpStatus = report?.warp.status;
      const compStatus = report?.comp.status;
      
      if (warpStatus === 'failed' || compStatus === 'failed') {
        console.warn('[GLRenderer] MilkDrop shaders have failures:', { warpStatus, compStatus });
      } else if (warpStatus === 'fallback' || compStatus === 'fallback' || warpStatus === 'degraded') {
        console.warn('[GLRenderer] MilkDrop shaders are degraded/fallback:', { warpStatus, compStatus, warpReport: report?.warp, compReport: report?.comp });
      } else {
        console.log('[GLRenderer] MilkDrop shaders compiled successfully');
      }

      lastMilkDropWarp = shaderData.warp;
      lastMilkDropComp = shaderData.comp;
      // Nothing of the preset's own shaders survived (a stage failed, or both
      // fell back to defaults): those defaults render near-black. Draw the
      // preset with the built-in renderer instead. lastMilkDrop* stay set, so
      // this is decided once per preset, not retried every frame.
      const unusable = warpStatus === 'failed' || compStatus === 'failed' || (warpStatus === 'fallback' && compStatus === 'fallback');
      if (unusable) {
        options.onMilkDropUnusable?.({ warpStatus, compStatus });
        currentMilkDropShaderData = null;
        milkDropEnabled = false;
        return;
      }
      currentMilkDropShaderData = shaderData;
      milkDropEnabled = true;
    }
  };

  let positionBuffer = trackBuffer(gl.createBuffer());
  if (!positionBuffer) throw new Error('Buffer creation failed');
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

  const getActiveUniformLookup = (prog: WebGLProgram) => {
    let lookup = activeUniformLookupCache.get(prog);
    if (!lookup) {
      lookup = collectActiveUniformLookup(gl, prog);
      activeUniformLookupCache.set(prog, lookup);
    }
    return lookup;
  };

  const updateStandardUniforms = (prog: WebGLProgram, state: RenderState) => {
    gl.useProgram(prog);
    lastRenderSnapshot.uniformsApplied = true;
    const activeUniformLookup = getActiveUniformLookup(prog);
    let programUniformLocations = uniformLocationCache.get(prog);
    if (!programUniformLocations) {
      programUniformLocations = new Map<string, WebGLUniformLocation | null>();
      uniformLocationCache.set(prog, programUniformLocations);
    }
    const getLocation = (name: string) => {
      if (!hasUniform(activeUniformLookup, name)) {
        return null;
      }
      if (programUniformLocations!.has(name)) {
        return programUniformLocations!.get(name)!;
      }
      const loc = gl.getUniformLocation(prog, name);
      programUniformLocations!.set(name, loc);
      if (loc === null && !missingUniforms.has(name)) {
        missingUniforms.add(name);
        console.warn(`[VisualSynth] Uniform not found in shader: "${name}"`);
      }
      return loc;
    };

    // Performance-safe feature toggling
    const getSafeEnabled = (enabled: boolean, cost: 'low' | 'medium' | 'high' = 'low') => {
      if (!enabled) return 0;
      if (state.sessionHealth?.status === 'critical') return 0;
      // In performance mode, we drop 'high' cost features if we are even slightly degraded
      if (state.performanceMode && state.sessionHealth?.status === 'degraded' && cost === 'high') return 0;
      return 1;
    };

    gl.uniform1f(getLocation('uTime'), state.timeMs / 1000);
    gl.uniform1f(getLocation('uRms'), state.rms);
    gl.uniform1f(getLocation('uPeak'), state.peak);
    gl.uniform1f(getLocation('uStrobe'), state.strobe);
    gl.uniform1f(getLocation('uAspect'), canvas.width / canvas.height);
    gl.uniform2f(getLocation('uResolution'), canvas.width, canvas.height);
    gl.uniform1f(getLocation('uPlasmaEnabled'), getSafeEnabled(state.plasmaEnabled, 'low'));
    gl.uniform1f(getLocation('uPlasmaOpacity'), state.plasmaOpacity);
    gl.uniform1f(getLocation('uPlasmaSpeed'), state.plasmaSpeed || 1.0);
    gl.uniform1f(getLocation('uPlasmaScale'), state.plasmaScale || 1.0);
    gl.uniform1f(getLocation('uPlasmaComplexity'), state.plasmaComplexity || 3.0);
    gl.uniform1f(getLocation('uPlasmaAudioReact'), state.plasmaAudioReact || 0.5);
    // Plasma asset blend/audio-react were declared & sampled by the layer-plasma
    // shader block (generatorShaderBlocks.ts) but never uploaded here, so they
    // stayed at the GL default 0.0 — the user's blend-mode and audio-react slider
    // choices for the plasma layer's bound image had no effect. Mirror the media
    // path (uMediaAssetBlend/uMediaAssetAudioReact at the uploads below).
    gl.uniform1f(getLocation('uPlasmaAssetBlend'), state.plasmaAssetBlendMode);
    gl.uniform1f(getLocation('uPlasmaAssetAudioReact'), state.plasmaAssetAudioReact);
    gl.uniform1f(getLocation('uSpectrumEnabled'), getSafeEnabled(state.spectrumEnabled, 'low'));
    gl.uniform1f(getLocation('uSpectrumOpacity'), state.spectrumOpacity);
    gl.uniform1fv(getLocation('uSpectrum[0]'), state.spectrum);
    // Same gap as plasma above: the layer-spectrum block samples
    // uSpectrumAssetBlend/uSpectrumAssetAudioReact but they were never uploaded.
    gl.uniform1f(getLocation('uSpectrumAssetBlend'), state.spectrumAssetBlendMode);
    gl.uniform1f(getLocation('uSpectrumAssetAudioReact'), state.spectrumAssetAudioReact);
    gl.uniform1f(getLocation('uOrigamiEnabled'), getSafeEnabled(state.origamiEnabled, 'medium'));
    gl.uniform1f(getLocation('uOrigamiOpacity'), state.origamiOpacity);
    gl.uniform1f(getLocation('uOrigamiFoldState'), state.origamiFoldState);
    gl.uniform1f(getLocation('uOrigamiFoldSharpness'), state.origamiFoldSharpness);
    gl.uniform1f(getLocation('uOrigamiSpeed'), state.origamiSpeed || 1.0);
    gl.uniform1f(getLocation('uGlyphEnabled'), getSafeEnabled(state.glyphEnabled, 'medium'));
    gl.uniform1f(getLocation('uGlyphOpacity'), state.glyphOpacity);
    gl.uniform1f(getLocation('uGlyphMode'), state.glyphMode);
    gl.uniform1f(getLocation('uGlyphSeed'), state.glyphSeed);
    gl.uniform1f(getLocation('uGlyphBeat'), state.glyphBeat);
    // Shared beat-pulse envelope for generator blocks (preamble-declared)
    gl.uniform1f(getLocation('uBeatPulse'), state.glyphBeat ?? 0);
    gl.uniform1f(getLocation('uGlyphSpeed'), state.glyphSpeed || 1.0);
    gl.uniform1f(getLocation('uCrystalEnabled'), getSafeEnabled(state.crystalEnabled, 'medium'));
    gl.uniform1f(getLocation('uCrystalOpacity'), state.crystalOpacity);
    gl.uniform1f(getLocation('uCrystalMode'), state.crystalMode);
    gl.uniform1f(getLocation('uCrystalBrittleness'), state.crystalBrittleness);
    gl.uniform1f(getLocation('uCrystalScale'), state.crystalScale || 1.0);
    gl.uniform1f(getLocation('uCrystalSpeed'), state.crystalSpeed || 1.0);
    gl.uniform1f(getLocation('uInkEnabled'), getSafeEnabled(state.inkEnabled, 'high'));
    gl.uniform1f(getLocation('uInkOpacity'), state.inkOpacity);
    gl.uniform1f(getLocation('uInkBrush'), state.inkBrush);
    gl.uniform1f(getLocation('uInkPressure'), state.inkPressure);
    gl.uniform1f(getLocation('uInkLifespan'), state.inkLifespan);
    gl.uniform1f(getLocation('uInkSpeed'), state.inkSpeed || 1.0);
    gl.uniform1f(getLocation('uInkScale'), state.inkScale || 1.0);
    gl.uniform1f(getLocation('uTopoEnabled'), getSafeEnabled(state.topoEnabled, 'high'));
    gl.uniform1f(getLocation('uTopoOpacity'), state.topoOpacity);
    gl.uniform1f(getLocation('uTopoQuake'), state.topoQuake);
    gl.uniform1f(getLocation('uTopoSlide'), state.topoSlide);
    gl.uniform1f(getLocation('uTopoPlate'), state.topoPlate);
    gl.uniform1f(getLocation('uTopoTravel'), state.topoTravel);
    gl.uniform1f(getLocation('uTopoScale'), state.topoScale || 1.0);
    gl.uniform1f(getLocation('uTopoElevation'), state.topoElevation || 1.0);
    gl.uniform1f(getLocation('uWeatherEnabled'), getSafeEnabled(state.weatherEnabled, 'medium'));
    gl.uniform1f(getLocation('uWeatherOpacity'), state.weatherOpacity);
    gl.uniform1f(getLocation('uWeatherMode'), state.weatherMode);
    gl.uniform1f(getLocation('uWeatherIntensity'), state.weatherIntensity);
    gl.uniform1f(getLocation('uWeatherSpeed'), state.weatherSpeed || 1.0);
    gl.uniform1f(getLocation('uPortalEnabled'), getSafeEnabled(state.portalEnabled, 'medium'));
    gl.uniform1f(getLocation('uPortalOpacity'), state.portalOpacity);
    gl.uniform1f(getLocation('uPortalShift'), state.portalShift);
    gl.uniform1f(getLocation('uPortalStyle'), state.portalStyle);
    gl.uniform2fv(getLocation('uPortalPos[0]'), state.portalPositions);
    gl.uniform1fv(getLocation('uPortalRadius[0]'), state.portalRadii);
    gl.uniform1fv(getLocation('uPortalActive[0]'), state.portalActives);
    gl.uniform1f(getLocation('uMediaEnabled'), getSafeEnabled(state.mediaEnabled, 'low'));
    gl.uniform1f(getLocation('uMediaOpacity'), state.mediaOpacity);
    gl.uniform1f(getLocation('uMediaAssetBlend'), state.mediaAssetBlendMode);
    gl.uniform1f(getLocation('uMediaAssetAudioReact'), state.mediaAssetAudioReact);
    gl.uniform2fv(getLocation('uMediaBurstPos[0]'), state.mediaBurstPositions);
    gl.uniform1fv(getLocation('uMediaBurstRadius[0]'), state.mediaBurstRadii);
    gl.uniform1fv(getLocation('uMediaBurstType[0]'), state.mediaBurstTypes);
    gl.uniform1fv(getLocation('uMediaBurstActive[0]'), state.mediaBurstActives);
    gl.uniform1f(getLocation('uOscilloEnabled'), getSafeEnabled(state.oscilloEnabled, 'low'));
    gl.uniform1f(getLocation('uOscilloOpacity'), state.oscilloOpacity);
    gl.uniform1f(getLocation('uOscilloMode'), state.oscilloMode);
    gl.uniform1f(getLocation('uOscilloFreeze'), state.oscilloFreeze);
    gl.uniform1f(getLocation('uOscilloRotate'), state.oscilloRotate);
    gl.uniform1fv(getLocation('uOscillo[0]'), state.oscilloData);
    gl.uniform2fv(getLocation('uGravityPos[0]'), state.gravityPositions);
    gl.uniform1fv(getLocation('uGravityStrength[0]'), state.gravityStrengths);
    gl.uniform1fv(getLocation('uGravityPolarity[0]'), state.gravityPolarities);
    gl.uniform1fv(getLocation('uGravityActive[0]'), state.gravityActives);
    gl.uniform1f(getLocation('uGravityCollapse'), state.gravityCollapse);
    gl.uniform1f(getLocation('uContrast'), state.contrast);
    gl.uniform1f(getLocation('uSaturation'), state.saturation);
    gl.uniform1f(getLocation('uPaletteShift'), state.paletteShift);
    gl.uniform1f(getLocation('uEffectsEnabled'), getSafeEnabled(state.effectsEnabled, 'medium'));
    gl.uniform1f(getLocation('uBloom'), state.bloom);
    gl.uniform1f(getLocation('uBlur'), state.blur);
    gl.uniform1f(getLocation('uChroma'), state.chroma);
    gl.uniform1f(getLocation('uPosterize'), state.posterize);
    gl.uniform1f(getLocation('uKaleidoscope'), state.kaleidoscope);
    gl.uniform1f(getLocation('uKaleidoscopeRotation'), state.kaleidoscopeRotation || 0.0);
    gl.uniform1f(getLocation('uFeedback'), state.feedback);
    gl.uniform1f(getLocation('uFeedbackZoom'), state.feedbackZoom || 0.0);
    gl.uniform1f(getLocation('uFeedbackRotation'), state.feedbackRotation || 0.0);
    gl.uniform1f(getLocation('uPersistence'), state.persistence);
    gl.uniform1fv(getLocation('uTrailSpectrum[0]'), state.trailSpectrum);
    gl.uniform1f(getLocation('uExpressiveEnergyBloom'), state.expressiveEnergyBloom);
    gl.uniform1f(getLocation('uExpressiveEnergyThreshold'), state.expressiveEnergyThreshold);
    gl.uniform1f(getLocation('uExpressiveEnergyAccumulation'), state.expressiveEnergyAccumulation);
    gl.uniform1f(getLocation('uExpressiveRadialGravity'), state.expressiveRadialGravity);
    gl.uniform1f(getLocation('uExpressiveRadialStrength'), state.expressiveRadialStrength);
    gl.uniform1f(getLocation('uExpressiveRadialRadius'), state.expressiveRadialRadius);
    gl.uniform1f(getLocation('uExpressiveRadialFocusX'), state.expressiveRadialFocusX);
    gl.uniform1f(getLocation('uExpressiveRadialFocusY'), state.expressiveRadialFocusY);
    gl.uniform1f(getLocation('uExpressiveMotionEcho'), state.expressiveMotionEcho);
    gl.uniform1f(getLocation('uExpressiveMotionEchoDecay'), state.expressiveMotionEchoDecay);
    gl.uniform1f(getLocation('uExpressiveMotionEchoWarp'), state.expressiveMotionEchoWarp);
    gl.uniform1f(getLocation('uExpressiveSpectralSmear'), state.expressiveSpectralSmear);
    gl.uniform1f(getLocation('uExpressiveSpectralOffset'), state.expressiveSpectralOffset);
    gl.uniform1f(getLocation('uExpressiveSpectralMix'), state.expressiveSpectralMix);
    gl.uniform1f(getLocation('uParticlesEnabled'), getSafeEnabled(state.particlesEnabled, 'high'));
    gl.uniform1f(getLocation('uParticleDensity'), state.particleDensity);
    gl.uniform1f(getLocation('uParticleSpeed'), state.particleSpeed);
    gl.uniform1f(getLocation('uParticleSize'), state.particleSize);
    gl.uniform1f(getLocation('uParticleGlow'), state.particleGlow);
    gl.uniform1f(getLocation('uParticleTurbulence'), state.particleTurbulence || 0.3);
    gl.uniform1f(getLocation('uParticleAudioLift'), state.particleAudioLift || 0.5);
    gl.uniform1f(getLocation('uSdfEnabled'), getSafeEnabled(state.sdfEnabled, 'medium'));
    gl.uniform1f(getLocation('uSdfShape'), state.sdfShape);
    gl.uniform1f(getLocation('uSdfScale'), state.sdfScale);
    gl.uniform1f(getLocation('uSdfEdge'), state.sdfEdge);
    gl.uniform1f(getLocation('uSdfGlow'), state.sdfGlow);
    gl.uniform1f(getLocation('uSdfRotation'), state.sdfRotation);
    gl.uniform1f(getLocation('uSdfFill'), state.sdfFill);
    gl.uniform3fv(getLocation('uSdfColor'), state.sdfColor || [1.0, 0.6, 0.25]);
    gl.uniform1f(getLocation('uInternalSource'), state.hasInternalAsset ? 1 : 0);
    gl.uniform3fv(getLocation('uGlobalColor'), state.globalColor || [1.0, 1.0, 1.0]);
    gl.uniform1f(getLocation('uDebugTint'), state.debugTint ?? 0);
    gl.uniform3f(getLocation('uRoleWeights'), state.roleWeights.core, state.roleWeights.support, state.roleWeights.atmosphere);
    gl.uniform1f(getLocation('uTransitionAmount'), state.transitionAmount);
    gl.uniform1f(getLocation('uTransitionType'), state.transitionType);
    gl.uniform1f(getLocation('uChemistryMode'), state.chemistryMode);
    gl.uniform1f(getLocation('uMotionTemplate'), state.motionTemplate);
    gl.uniform1f(getLocation('uMaxBloom'), state.maxBloom);
    gl.uniform1f(getLocation('uForceFeedback'), state.forceFeedback ? 1.0 : 0.0);
    gl.uniform1f(getLocation('uEngineGrain'), state.engineGrain);
    gl.uniform1f(getLocation('uEngineVignette'), state.engineVignette);
    gl.uniform1f(getLocation('uEngineCA'), state.engineCA);
    // Gen-* uniforms: all handled dynamically via state.genUniforms below.
    // Only special-case array uniforms remain explicit:
    gl.uniform1fv(getLocation('uBurstSpawnTimes[0]'), state.shapeBurstSpawnTimes ?? new Float32Array(8));
    gl.uniform1fv(getLocation('uBurstActives[0]'), state.shapeBurstActives ?? new Float32Array(8));
    gl.uniform1f(getLocation('uAdvancedSdfEnabled'), (state.sdfScene && prog === advancedSdfProgram) ? 1 : 0);
    if (currentPalette.length >= 5) {
      // Set each palette element individually for maximum driver compatibility
      for (let pi = 0; pi < 5; pi++) {
        const loc = gl.getUniformLocation(prog, `uPalette[${pi}]`);
        if (loc !== null) {
          gl.uniform3fv(loc, currentPalette[pi]);
        } else if (pi === 0 && !missingUniforms.has('uPalette[0]')) {
          missingUniforms.add('uPalette[0]');
          console.warn('[GLRenderer] uPalette[0] not in active uniforms — palette() will return black.');
        }
      }
    }
    const pLoc = gl.getAttribLocation(prog, 'position');
    gl.enableVertexAttribArray(pLoc);
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.vertexAttribPointer(pLoc, 2, gl.FLOAT, false, 0, 0);

    // --- Dynamic gen-* uniforms from resolveGenUniforms() ---
    if (state.genUniforms) {
      // When the REAL MilkDrop render is active it is composited on top; the
      // base pass must not also draw the approximate gen-milkwave fallback.
      // Both used to run: at full strength the real one hid it, but lowering
      // the Milkwave strength or the Performance Mixer's Core weight revealed
      // the fallback as a "backup / safe-mode look" (2026-11-24).
      const realMilkDrop = Boolean(milkDropEnabled && milkDropRenderer && currentMilkDropShaderData);
      for (const key in state.genUniforms) {
        const loc = getLocation(`u${key}`);
        if (loc) {
          gl.uniform1f(loc, realMilkDrop && key === 'MilkwaveEnabled' ? 0 : state.genUniforms[key]);
        }
      }
    }

    // --- Generator Diagnostics: track enable/opacity state ---
    // Legacy layers use explicit state properties
    const legacyEntries: [string, boolean, number][] = [
      ['plasma', state.plasmaEnabled, state.plasmaOpacity],
      ['spectrum', state.spectrumEnabled, state.spectrumOpacity],
      ['origami', state.origamiEnabled, state.origamiOpacity],
      ['glyph', state.glyphEnabled, state.glyphOpacity],
      ['crystal', state.crystalEnabled, state.crystalOpacity],
      ['ink', state.inkEnabled, state.inkOpacity],
      ['topo', state.topoEnabled, state.topoOpacity],
      ['weather', state.weatherEnabled, state.weatherOpacity],
      ['portal', state.portalEnabled, state.portalOpacity],
      ['media', state.mediaEnabled, state.mediaOpacity],
      ['oscillo', state.oscilloEnabled, state.oscilloOpacity],
    ];
    generatorDiagnostics.clear();
    for (const [name, enabled, opacity] of legacyEntries) {
      const enabledUniformName = `u${name.charAt(0).toUpperCase() + name.slice(1)}Enabled`;
      generatorDiagnostics.set(name, {
        enabled,
        opacity,
        uniformsBound: hasUniform(activeUniformLookup, enabledUniformName) && !missingUniforms.has(enabledUniformName)
      });
    }
    // Gen-* layers: derive diagnostics from genUniforms dictionary
    if (state.genUniforms) {
      const seen = new Set<string>();
      for (const key in state.genUniforms) {
        if (!key.endsWith('Enabled')) continue;
        const prefix = key.slice(0, -'Enabled'.length);
        if (seen.has(prefix)) continue;
        seen.add(prefix);
        const enabled = state.genUniforms[key] > 0;
        const opacity = state.genUniforms[`${prefix}Opacity`] ?? 0;
        const uniformName = `u${prefix}Enabled`;
        generatorDiagnostics.set(prefix, {
          enabled,
          opacity,
          uniformsBound: hasUniform(activeUniformLookup, uniformName) && !missingUniforms.has(uniformName)
        });
      }
    }

    // Log uniform binding summary once
    if (!uniformWarningsLogged && missingUniforms.size > 0) {
      uniformWarningsLogged = true;
      console.warn(`[VisualSynth] ${missingUniforms.size} uniforms not found in shader:`, Array.from(missingUniforms));
    }
  };

  type AssetLayerId =
    | 'layer-plasma'
    | 'layer-spectrum'
    | 'layer-media'
    | 'gen-asset-vortex'
    | 'gen-asset-slices'
    | 'gen-asset-polar'
    | 'gen-asset-mosaic'
    | 'gen-asset-ripple'
    | 'gen-asset-scatter'
    | 'gen-asset-echo'
    | 'gen-video-loop'
    | 'gen-signal-noise';

  const ASSET_LAYER_UNITS: Record<AssetLayerId, number> = {
    'layer-plasma': 1,
    'layer-spectrum': 2,
    'layer-media': 3,
    'gen-asset-vortex': 4,
    'gen-asset-slices': 5,
    'gen-asset-polar': 6,
    'gen-asset-mosaic': 7,
    'gen-asset-ripple': 8,
    'gen-asset-scatter': 9,
    // Units 10-18 are reserved for internal textures (waveform/spectrum/
    // modulators/midi/previousFrame at 10-14) and internal-source bindings
    // (15-18). echo previously used 10 (colliding with the waveform texture)
    // and signal-noise used 14 (colliding with previousFrame), so activating
    // those layers silently overwrote the internal textures they shared a
    // unit with. Move them above the internal range.
    'gen-asset-echo': 19,
    'gen-signal-noise': 20,
    'gen-video-loop': 21
  };

  interface AssetCacheEntry {
    assetId: string;
    texture: WebGLTexture;
    internalSourceId?: string;
    video?: HTMLVideoElement;
    width?: number;
    height?: number;
    options?: AssetItem['options'];
    frameBlendCanvas?: HTMLCanvasElement;
    frameBlendBackCanvas?: HTMLCanvasElement;
  }

  const assetCache = new Map<string, AssetCacheEntry>();
  const pendingAssetLoads = new Map<string, Promise<AssetCacheEntry>>();
  const layerBindings: Partial<Record<AssetLayerId, AssetCacheEntry>> = {};

  // Release the GL texture + video element owned by a cache entry. Used both
  // when an asset's options change (the old entry is replaced) and when
  // pruning unused entries — previously the old texture was orphaned (the map
  // entry was deleted but gl.deleteTexture was never called and the video kept
  // playing), leaking GPU textures and decode resources across an edit session.
  const disposeAssetCacheEntry = (entry: AssetCacheEntry) => {
    if (entry.texture) {
      untrackTexture(entry.texture);
      gl.deleteTexture(entry.texture);
    }
    if (entry.video) {
      entry.video.pause();
      entry.video.src = '';
      entry.video.load();
      entry.video.remove();
    }
  };

  const isPowerOf2 = (value: number) => (value & (value - 1)) === 0;
  const getSamplingFilter = (sampling: AssetTextureSampling | undefined) =>
    sampling === 'nearest' ? gl.NEAREST : gl.LINEAR;

  const applyTextureSampling = (
    sampling: AssetTextureSampling | undefined,
    generateMipmaps: boolean,
    width?: number,
    height?: number
  ) => {
    const filter = getSamplingFilter(sampling);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    if (generateMipmaps && width && height && isPowerOf2(width) && isPowerOf2(height)) {
      gl.generateMipmap(gl.TEXTURE_2D);
    }
  };

  const loadImageAsset = (asset: AssetItem): Promise<AssetCacheEntry> =>
    new Promise((resolve) => {
      const texture = trackTexture(gl.createTexture());
      if (!texture) { resolve({ assetId: asset.id, texture: trackTexture(gl.createTexture())! }); return; }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (!asset.path) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        resolve({ assetId: asset.id, texture, width: asset.width, height: asset.height });
        return;
      }
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        applyTextureSampling(asset.options?.textureSampling, Boolean(asset.options?.generateMipmaps), image.width, image.height);
        resolve({ assetId: asset.id, texture, width: image.width, height: image.height });
      };
      image.onerror = () => {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        resolve({ assetId: asset.id, texture, width: asset.width, height: asset.height });
      };
      image.src = toFileUrl(asset.path);
    });

  const loadVideoAsset = (asset: AssetItem, videoOverride?: HTMLVideoElement): Promise<AssetCacheEntry> =>
    new Promise((resolve) => {
      const texture = trackTexture(gl.createTexture());
      if (!texture) { resolve({ assetId: asset.id, texture: trackTexture(gl.createTexture())! }); return; }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const video = videoOverride ?? document.createElement('video');
      if (!videoOverride) { 
        video.crossOrigin = 'anonymous'; video.muted = true; video.loop = asset.options?.loop ?? true;
        video.playsInline = true; video.preload = 'auto'; video.autoplay = true;
        video.playbackRate = asset.options?.playbackRate ?? 1;
      }
      const finalize = () => {
        const baseRate = asset.options?.playbackRate ?? 1;
        video.playbackRate = asset.options?.reverse ? -Math.max(0.01, Math.abs(baseRate)) : baseRate;
        if (asset.options?.reverse && video.duration) video.currentTime = video.duration;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        applyTextureSampling(asset.options?.textureSampling, false, video.videoWidth, video.videoHeight);
        resolve({ assetId: asset.id, texture, video, width: video.videoWidth || asset.width, height: video.videoHeight || asset.height, options: asset.options });
      };
      if (!videoOverride) {
        video.addEventListener('error', () => resolve({ assetId: asset.id, texture, video }), { once: true });
        if (asset.path) { video.src = toMediaUrl(asset.path); void video.play().catch(() => undefined); }
        else { resolve({ assetId: asset.id, texture, video }); return; }
      }
      if (video.readyState >= video.HAVE_CURRENT_DATA) finalize();
      else video.addEventListener('loadeddata', finalize, { once: true });
    });

  const loadTextAsset = (asset: AssetItem, canvas: HTMLCanvasElement): Promise<AssetCacheEntry> =>
    new Promise((resolve) => {
      const texture = trackTexture(gl.createTexture());
      if (!texture) { resolve({ assetId: asset.id, texture: trackTexture(gl.createTexture())! }); return; }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      resolve({ assetId: asset.id, texture, width: canvas.width, height: canvas.height, options: asset.options });
    });

  const loadInternalAsset = (asset: AssetItem): Promise<AssetCacheEntry> => {
    let texture = waveformTexture!;
    if (asset.internalSource === 'audio-spectrum') texture = spectrumTexture!;
    if (asset.internalSource === 'modulators') texture = modulatorTexture!;
    
    return Promise.resolve({
        assetId: asset.id,
        texture,
        internalSourceId: asset.internalSource,
        width: 256,
        height: 1
    });
  };

  const ensureAssetEntry = (asset: AssetItem, videoOverride?: HTMLVideoElement, textCanvas?: HTMLCanvasElement) => {
    if (assetCache.has(asset.id)) {
      const cached = assetCache.get(asset.id)!;
      if (JSON.stringify(cached.options ?? {}) === JSON.stringify(asset.options ?? {})) return Promise.resolve(cached);
      // Options changed (loop, playbackRate, textureSampling, text content) →
      // the asset must reload. Dispose the old GL texture + video before
      // dropping the map entry, otherwise each edit leaks one texture (and
      // orphans the video element) that nothing else references.
      disposeAssetCacheEntry(cached);
      assetCache.delete(asset.id);
    }
    if (pendingAssetLoads.has(asset.id)) return pendingAssetLoads.get(asset.id)!;
    let loader: Promise<AssetCacheEntry>;
    if (asset.kind === 'internal') loader = loadInternalAsset(asset);
    else if (asset.kind === 'video' || asset.kind === 'live') loader = loadVideoAsset(asset, videoOverride);
    else if (asset.kind === 'text' && textCanvas) loader = loadTextAsset(asset, textCanvas);
    else loader = loadImageAsset(asset);
    pendingAssetLoads.set(asset.id, loader);
    const startGen = contextGeneration;
    // A rejection handler is required: without one, a failed load (image 404,
    // video error, internal-asset fetch failure) leaves the rejected promise
    // pinned in pendingAssetLoads, so every later setLayerAsset for this asset
    // returns it (the `pendingAssetLoads.has` short-circuit above) and the
    // asset can never be retried — one failed load permanently blocks it.
    loader.then(
      (entry) => {
        // If the GL context was lost while this (async) load was in flight, the
        // resulting texture is invalid. The context-restore handler clears
        // assetCache; don't let this stale loader re-pollute it after restore.
        if (contextGeneration === startGen) assetCache.set(asset.id, entry);
        pendingAssetLoads.delete(asset.id);
      },
      (err) => {
        pendingAssetLoads.delete(asset.id);
        console.error(`[GLRenderer] Asset load failed for ${asset.id}:`, err);
      }
    );
    return loader;
  };

  const updateVideoTextures = () => {
    (Object.keys(ASSET_LAYER_UNITS) as AssetLayerId[]).forEach((layerId) => {
      const entry = layerBindings[layerId];
      if (entry?.video && entry.texture) {
        if (entry.video.readyState >= entry.video.HAVE_CURRENT_DATA) {
          gl.activeTexture(gl.TEXTURE0 + ASSET_LAYER_UNITS[layerId]);
          gl.bindTexture(gl.TEXTURE_2D, entry.texture);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, entry.video);
        }
      }
    });
  };

  const updateInternalTextures = (state: RenderState) => {
    // 1. Waveform (256x1)
    gl.bindTexture(gl.TEXTURE_2D, waveformTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 256, 1, 0, gl.RED, gl.FLOAT, state.oscilloData);

    // 2. Spectrum (64x1)
    gl.bindTexture(gl.TEXTURE_2D, spectrumTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 64, 1, 0, gl.RED, gl.FLOAT, state.spectrum);

    // 3. Modulators
    gl.bindTexture(gl.TEXTURE_2D, modulatorTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, state.modulatorValues.length, 1, 0, gl.RED, gl.FLOAT, state.modulatorValues);

    // 4. MIDI History
    gl.bindTexture(gl.TEXTURE_2D, midiTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, 128, 1, 0, gl.RG, gl.FLOAT, state.midiData);
  };

  const applyInternalTextures = (prog: WebGLProgram) => {
    const units = { waveform: 10, spectrum: 11, modulators: 12, midi: 13, previousFrame: 14 };
    
    gl.activeTexture(gl.TEXTURE0 + units.waveform);
    gl.bindTexture(gl.TEXTURE_2D, waveformTexture);
    gl.uniform1i(gl.getUniformLocation(prog, 'uWaveformTex'), units.waveform);

    gl.activeTexture(gl.TEXTURE0 + units.spectrum);
    gl.bindTexture(gl.TEXTURE_2D, spectrumTexture);
    gl.uniform1i(gl.getUniformLocation(prog, 'uSpectrumTex'), units.spectrum);

    gl.activeTexture(gl.TEXTURE0 + units.modulators);
    gl.bindTexture(gl.TEXTURE_2D, modulatorTexture);
    gl.uniform1i(gl.getUniformLocation(prog, 'uModulatorTex'), units.modulators);

    gl.activeTexture(gl.TEXTURE0 + units.midi);
    gl.bindTexture(gl.TEXTURE_2D, midiTexture);
    gl.uniform1i(gl.getUniformLocation(prog, 'uMidiTex'), units.midi);

    // Set the previousFrame unit active BEFORE ensurePreviousFrameTextureSize,
    // which binds previousFrameTexture on resize — otherwise it binds to the
    // still-active midi unit (13), corrupting uMidiTex. (Dormant today: no
    // shader samples uMidiTex, but would break midi-driven rendering once one does.)
    gl.activeTexture(gl.TEXTURE0 + units.previousFrame);
    ensurePreviousFrameTextureSize();
    gl.bindTexture(gl.TEXTURE_2D, previousFrameTexture);
    gl.uniform1i(gl.getUniformLocation(prog, 'uPreviousFrame'), units.previousFrame);
  };

  const applyLayerBinding = (prog: WebGLProgram, layerId: AssetLayerId) => {
    const entry = layerBindings[layerId];
    const unitIndex = ASSET_LAYER_UNITS[layerId];
    
    const uniformNames: Record<AssetLayerId, { enabled: string; sampler: string }> = {
      'layer-plasma': { enabled: 'uPlasmaAssetEnabled', sampler: 'uPlasmaAsset' },
      'layer-spectrum': { enabled: 'uSpectrumAssetEnabled', sampler: 'uSpectrumAsset' },
      'layer-media': { enabled: 'uMediaAssetEnabled', sampler: 'uMediaAsset' },
      'gen-asset-vortex': { enabled: 'uAssetVortexEnabled', sampler: 'uAssetVortexAsset' },
      'gen-asset-slices': { enabled: 'uAssetSlicesEnabled', sampler: 'uAssetSlicesAsset' },
      'gen-asset-polar': { enabled: 'uAssetPolarEnabled', sampler: 'uAssetPolarAsset' },
      'gen-asset-mosaic': { enabled: 'uAssetMosaicEnabled', sampler: 'uAssetMosaicAsset' },
      'gen-asset-ripple': { enabled: 'uAssetRippleEnabled', sampler: 'uAssetRippleAsset' },
      'gen-asset-scatter': { enabled: 'uAssetScatterEnabled', sampler: 'uAssetScatterAsset' },
      'gen-asset-echo': { enabled: 'uAssetEchoEnabled', sampler: 'uAssetEchoAsset' },
      'gen-video-loop': { enabled: 'uVideoLoopAssetEnabled', sampler: 'uVideoLoopAsset' },
      'gen-signal-noise': { enabled: 'uSignalNoiseAssetEnabled', sampler: 'uSignalNoiseAsset' }
    };

    const names = uniformNames[layerId];
    const enabledLoc = gl.getUniformLocation(prog, names.enabled);
    const samplerLoc = gl.getUniformLocation(prog, names.sampler);

    // The Video Loop shader aspect-corrects the video against the canvas and
    // needs the media's width/height ratio; upload it from the cache entry
    // alongside the binding (16:9 fallback before metadata lands).
    if (layerId === 'gen-video-loop') {
      const aspectLoc = gl.getUniformLocation(prog, 'uVideoLoopAspect');
      if (aspectLoc) {
        const w = entry?.width || 16;
        const h = entry?.height || 9;
        gl.uniform1f(aspectLoc, w / h);
      }
    }
    
    if (enabledLoc) gl.uniform1f(enabledLoc, entry ? 1 : 0);
    
    if (entry?.internalSourceId) {
        // Internal-source asset layers sample the engine's own data textures.
        // Reuse the units already bound by applyInternalTextures (10-14)
        // rather than separate 15-18 units that were never bound — the
        // previous code pointed samplers at unbound units, so these layers
        // sampled garbage instead of the waveform/spectrum/etc. Also add the
        // missing 'audio-waveform' source.
        let internalUnit: number | null = null;
        if (entry.internalSourceId === 'audio-waveform') internalUnit = 10;
        else if (entry.internalSourceId === 'audio-spectrum') internalUnit = 11;
        else if (entry.internalSourceId === 'modulators') internalUnit = 12;
        else if (entry.internalSourceId === 'midi-history') internalUnit = 13;

        if (internalUnit !== null) {
            if (samplerLoc) gl.uniform1i(samplerLoc, internalUnit);
        } else if (samplerLoc) {
            // Unknown internal source: fall through to the normal binding path
            gl.uniform1i(samplerLoc, unitIndex);
            gl.activeTexture(gl.TEXTURE0 + unitIndex);
            gl.bindTexture(gl.TEXTURE_2D, entry?.texture ?? null);
        }
    } else {
        if (samplerLoc) gl.uniform1i(samplerLoc, unitIndex);
        gl.activeTexture(gl.TEXTURE0 + unitIndex);
        gl.bindTexture(gl.TEXTURE_2D, entry?.texture ?? null);
    }
  };

  const setLayerAsset = async (layerId: string, asset: AssetItem | null, videoOverride?: HTMLVideoElement, textCanvas?: HTMLCanvasElement) => {
    if (!asset) {
      delete layerBindings[layerId as AssetLayerId];
      // Evict now-unreferenced cache entries so unbinding an asset releases its
      // GL texture + video instead of pinning them for the whole session.
      pruneUnusedAssets(new Set(Object.values(layerBindings).map((e) => e.assetId)));
      return;
    }
    // setLayerAsset fires from the output window's BroadcastChannel onmessage,
    // which is independent of the render loop. Guard it the same way render()
    // does: during context loss/restoration all GL resources are invalid, so
    // starting an asset load (createTexture/bindTexture/texImage2D) here would
    // be a stream of no-ops producing a null texture.
    if (contextLost || contextRestoring) return;
    const loadGen = contextGeneration;
    const entry = await ensureAssetEntry(asset, videoOverride, textCanvas);
    // The context may have been lost while awaiting the (async) load — the
    // loader's own .then already refused to cache an invalid entry, so make
    // sure we don't bind one either.
    if (contextLost || contextRestoring || contextGeneration !== loadGen) return;
    layerBindings[layerId as AssetLayerId] = entry;
    // Bound the cache to what's actually in use: a long slideshow cycling many
    // unique asset IDs would otherwise accumulate every asset's texture + video
    // for the whole session. Prune to the currently-bound set after each rebind.
    pruneUnusedAssets(new Set(Object.values(layerBindings).map((e) => e.assetId)));
  };

  const setPalette = (colors: [string, string, string, string, string]) => {
    currentPalette = colors.map(hex => {
      const r = parseInt(hex.slice(1, 3), 16) / 255;
      const g = parseInt(hex.slice(3, 5), 16) / 255;
      const b = parseInt(hex.slice(5, 7), 16) / 255;
      return [r, g, b];
    }) as [number, number, number][];
    clearHistory();
  };

  const setPlasmaShaderSource = (source: string | null, fxUniformsOverride?: string) => {
    const trimmed = source?.trim();
    const nextSource = trimmed ? trimmed : null;
    const activeIds = currentActiveIds;
    const effectiveFxUniforms = fxUniformsOverride ?? currentFxUniforms;
    const nextProgram = getOrCompileProgram(
      activeIds,
      currentSdfUniforms,
      currentSdfFunctions,
      currentSdfMapBody,
      nextSource,
      currentCustomBlocks,
      false,
      effectiveFxUniforms,
      currentSdfColorBody
    );
    if (!nextProgram) {
      return { ok: false };
    }
    standardProgram = nextProgram;
    customPlasmaSource = nextSource;
    currentPlasmaSource = nextSource;
    currentFxUniforms = effectiveFxUniforms;
    uniformLocationCache.clear();
    return { ok: true };
  };

  const render = (state: RenderState) => {
    // Block rendering when context is lost or during restore
    if (contextLost || contextRestoring) {
      return;
    }

    lastRenderSnapshot = {
      timestampMs: performance.now(),
      drawCallCount: 0,
      currentProgramKind: 'none',
      passNames: [],
      framebufferAllocated: false,
      framebufferRebound: false,
      uniformsApplied: false,
      finalCompositeAttached: false,
      shaderVariantKey: currentShaderVariantKey,
      pendingShaderVariantKey: pendingProgram?.cacheKey ?? null,
      currentProgramGenerators: [...currentActiveIds],
      pendingProgramGenerators: pendingProgram ? [...pendingProgram.activeIds] : null
    };

    if (extParallel) {
      if (pendingProgram && gl.getProgramParameter(pendingProgram.program, extParallel.COMPLETION_STATUS_KHR)) {
        finalizeProgramSwap(pendingProgram);
        pendingProgram = null;
      }

      // Check up to 2 precompiles per frame to avoid spiking the main thread with too many link checks
      let checked = 0;
      while (pendingPrecompiles.length > 0 && checked < 2) {
        const pending = pendingPrecompiles[0];
        if (gl.getProgramParameter(pending.program, extParallel.COMPLETION_STATUS_KHR)) {
          pendingPrecompiles.shift(); // remove from queue
          if (gl.getProgramParameter(pending.program, gl.LINK_STATUS)) {
            programCache.set(pending.cacheKey, pending.program);
            uniformLocationCache.set(pending.program, new Map());
            console.log(`[Shader] Async precompile finished successfully`);
          } else {
            console.error('Async precompile failed:', gl.getProgramInfoLog(pending.program));
            untrackProgram(pending.program);
            gl.deleteProgram(pending.program);
          }
        } else {
          break; // still compiling, stop checking
        }
        checked++;
      }
    }

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    updateInternalTextures(state);
    updateAdvancedSdfProgram(state.sdfScene);
    currentProgram = (state.sdfScene && advancedSdfProgram) ? advancedSdfProgram! : standardProgram;
    if (!currentProgram) {
      console.error('Render program unavailable; skipping frame.');
      return;
    }
    lastRenderSnapshot.currentProgramKind = currentProgram === advancedSdfProgram ? 'advanced-sdf' : 'standard';
    updateStandardUniforms(currentProgram, state);
    applyInternalTextures(currentProgram);
    updateVideoTextures();
    applyLayerBinding(currentProgram, 'layer-plasma');
    applyLayerBinding(currentProgram, 'layer-spectrum');
    applyLayerBinding(currentProgram, 'layer-media');
    applyLayerBinding(currentProgram, 'gen-asset-vortex');
    applyLayerBinding(currentProgram, 'gen-asset-slices');
    applyLayerBinding(currentProgram, 'gen-asset-polar');
    applyLayerBinding(currentProgram, 'gen-asset-mosaic');
    applyLayerBinding(currentProgram, 'gen-asset-ripple');
    applyLayerBinding(currentProgram, 'gen-asset-scatter');
    applyLayerBinding(currentProgram, 'gen-asset-echo');
    applyLayerBinding(currentProgram, 'gen-video-loop');
    applyLayerBinding(currentProgram, 'gen-signal-noise');
    
    if (currentProgram === advancedSdfProgram && state.sdfScene) {
      const s = state.sdfScene;
      if (s.mode === '3d' && s.render3d) {
          const l = s.render3d.lighting;
          gl.uniform3fv(gl.getUniformLocation(currentProgram, 'uSdfLightDir'), l.direction);
          gl.uniform3fv(gl.getUniformLocation(currentProgram, 'uSdfLightColor'), l.color);
          gl.uniform1f(gl.getUniformLocation(currentProgram, 'uSdfLightIntensity'), l.intensity);
          gl.uniform1f(gl.getUniformLocation(currentProgram, 'uSdfAoEnabled'), s.render3d.aoEnabled ?1 : 0);
          gl.uniform1f(gl.getUniformLocation(currentProgram, 'uSdfShadowsEnabled'), s.render3d.softShadowsEnabled ? 1 : 0);
          
          // Camera defaults if not in config
          const camPos = s.render3d.cameraPosition || [0, 0, 2];
          const camTarget = s.render3d.cameraTarget || [0, 0, 0];
          const camFov = s.render3d.cameraFov || 1.0;
          gl.uniform3fv(gl.getUniformLocation(currentProgram, 'uCameraPos'), camPos);
          gl.uniform3fv(gl.getUniformLocation(currentProgram, 'uCameraTarget'), camTarget);
          gl.uniform1f(gl.getUniformLocation(currentProgram, 'uCameraFov'), camFov);
      }

      advancedSdfUniforms.forEach(u => {
        const loc = advancedSdfUniformLocations.get(u.name);
        if (!loc) return;
        const node = state.sdfScene.nodes.find((n: any) => n.instanceId === u.instanceId);
        if (!node) return;
        // Per-node color uniforms (parameterId === 'color') are sourced from
        // node.color, NOT node.params['color'] — color lives on the instance
        // directly (sdf/api.ts). Without this, scene-graph node colors never
        // reached the shader and everything rendered the default color.
        if (u.parameterId === 'color') {
          const c = node.color;
          if (Array.isArray(c) && c.length >= 3) {
            gl.uniform3fv(loc, [c[0], c[1], c[2]]);
          }
          return;
        }
        const val = node?.params[u.parameterId];
        if (typeof val === 'number') gl.uniform1f(loc, val);
        else if (Array.isArray(val)) {
          if (val.length === 2) gl.uniform2fv(loc, val);
          else if (val.length === 3) gl.uniform3fv(loc, val);
        }
      });
    }
    
    // Main shader draw — must happen BEFORE the MilkDrop composite so the composite
    // renders on top rather than being overwritten by the main pass.
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    lastRenderSnapshot.drawCallCount += 1;
    lastRenderSnapshot.passNames.push('main');

    // Render MilkDrop if enabled and composite its output over the main render
    const milwaveEnabledUniform = state.genUniforms?.MilkwaveEnabled ?? 0;
    if (milkDropEnabled && milkDropRenderer && currentMilkDropShaderData && milwaveEnabledUniform > 0) {
      const milkDropSuccess = milkDropRenderer.render(state, currentMilkDropShaderData, false);
      if (milkDropSuccess) {
        const mdTexture = milkDropRenderer.getMainTexture();
        if (mdTexture) {
          // Lazily create the composite program (reused across frames).
          // This is the single point where the milkwave output reaches the
          // canvas — the right place to give milkwave scenes the same
          // finishing the generator pipeline applies (measured 2026-11-06:
          // engines and palettes had ZERO effect on milkwave scenes):
          //   - MilkDrop's comp-stage gamma (fGammaAdj) — never applied
          //     before, so bright presets (fGammaAdj ~1.9-2.0) rendered
          //     searing white and drift toward blowout over long dwells
          //   - palette grade (the active palette ramp, by luminance)
          //   - engine finish: grain / vignette / chromatic aberration,
          //     mirroring mainTemplate.glsl's formulas exactly
          if (!milkDropCompositeProgram) {
            milkDropCompositeProgram = createProgram(
              `#version 300 es
in vec2 position;
out vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`,
              `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTexture;
uniform float uOpacity;
// MilkDrop comp-stage gamma (fGammaAdj): 1.0 = unchanged, >1 darkens.
uniform float uGammaAdj;
// Active palette ramp — recolors the milkwave output by luminance.
uniform vec3 uPalette[5];
uniform float uPaletteMix;
// Engine finish — same values/formulas as the generator pipeline.
uniform float uEngineGrain;
uniform float uEngineVignette;
uniform float uEngineCA;
uniform float uTime;
uniform vec2 uResolution;
// Beat punch (0..1, jumps to 1 on each detected beat, decays in ~170ms).
// Every milkwave scene pulses in time with the music regardless of how
// reactive the preset's own code is. Kept well under the photosensitivity
// line: <=2% zoom and <=8% brightness lift.
uniform float uBeatPulse;
// Performance FX on milkwave scenes (the generator pipeline's post-FX are drawn
// UNDER the milkwave composite, so they never showed on milkwave scenes).
// Driven by the same per-scene effect values as the FX panel / 8 MIDI dials.
uniform float uFxKaleido;   // effects.kaleidoscope
uniform float uFxTwist;     // effects.feedback
uniform float uFxZoom;      // effects.persistence
uniform float uFxChroma;    // effects.chroma (0..0.5)
uniform float uFxBloom;     // effects.bloom
uniform float uFxBlur;      // effects.blur
uniform float uFxPosterize; // effects.posterize
uniform float uFxHue;       // style.paletteShift (0..1 = full turn)
out vec4 fragColor;

vec2 fxWarpUv(vec2 uv) {
  if (uFxZoom > 0.01) uv = (uv - 0.5) * (1.0 - 0.45 * uFxZoom) + 0.5;
  if (uFxTwist > 0.01) {
    vec2 c = uv - 0.5;
    float r = length(c);
    float a = atan(c.y, c.x) + uFxTwist * 4.0 * max(0.0, 0.7 - r);
    uv = vec2(cos(a), sin(a)) * r + 0.5;
  }
  if (uFxKaleido > 0.01) {
    vec2 k = uv - 0.5;
    float r = length(k);
    float slices = floor(mix(2.0, 12.0, uFxKaleido));
    float seg = 6.2831853 / slices;
    float a = mod(atan(k.y, k.x), seg);
    a = abs(a - seg * 0.5);
    uv = vec2(cos(a), sin(a)) * r + 0.5;
  }
  return uv;
}

vec3 hueRotate(vec3 c, float turns) {
  float a = turns * 6.2831853;
  float cs = cos(a), sn = sin(a);
  vec3 k = vec3(0.57735);
  return c * cs + cross(k, c) * sn + k * dot(k, c) * (1.0 - cs);
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

vec3 paletteRamp(float t) {
  t = clamp(t, 0.0, 1.0) * 4.0;
  int i = int(floor(t));
  if (i >= 4) return uPalette[4];
  float f = t - float(i);
  return mix(uPalette[i], uPalette[i + 1], smoothstep(0.0, 1.0, f));
}

void main() {
  float beat = clamp(uBeatPulse, 0.0, 1.0);
  vec2 fxUv = fxWarpUv(vUv);
  vec2 uvBeat = (fxUv - 0.5) * (1.0 - 0.02 * beat) + 0.5;
  vec3 color = texture(uTexture, uvBeat).rgb;
  // Scene FX strengths were measured on real show scenes (2026-11-22): Blur
  // reached only 1.2% of the screen, Chroma ~2%, Glow had a brightness cutoff
  // that dark MilkDrop scenes never crossed, and Hue was undone by the palette
  // grade below. At 100% each must be obvious; low values stay gentle.
  if (uFxBlur > 0.01) {
    float d = uFxBlur * 0.035;
    vec3 acc = color * 2.0;
    acc += texture(uTexture, uvBeat + vec2(d, 0.0)).rgb + texture(uTexture, uvBeat - vec2(d, 0.0)).rgb;
    acc += texture(uTexture, uvBeat + vec2(0.0, d)).rgb + texture(uTexture, uvBeat - vec2(0.0, d)).rgb;
    acc += texture(uTexture, uvBeat + vec2(d, d) * 0.7).rgb + texture(uTexture, uvBeat - vec2(d, d) * 0.7).rgb;
    acc += texture(uTexture, uvBeat + vec2(d, -d) * 0.7).rgb + texture(uTexture, uvBeat - vec2(d, -d) * 0.7).rgb;
    color = acc / 10.0;
  }
  if (uFxChroma > 0.005) {
    vec2 dir = (uvBeat - 0.5) * uFxChroma * 0.3;
    color.r = texture(uTexture, uvBeat + dir).r;
    color.b = texture(uTexture, uvBeat - dir).b;
  }

  // MilkDrop comp gamma (fidelity: presets authored with fGammaAdj ~2 look
  // far brighter than intended when this is skipped).
  color = pow(color, vec3(uGammaAdj));

  // Palette grade: remap luminance through the active palette ramp,
  // preserving the image's structure. This is what makes the palette
  // selector affect milkwave scenes.
  // Luminance-PRESERVING palette tint: take the palette's hue for this
  // brightness but keep the pixel's own brightness. Mapping luminance straight
  // onto the ramp pushed bright scenes to the ramp's top colour (often white)
  // and dark areas to its bottom colour — scenes washed out to flat white or
  // lost their structure (2026-11-20 contact-sheet review). Structure stays;
  // the palette still visibly recolours.
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  vec3 ramp = paletteRamp(luma);
  float rampLuma = dot(ramp, vec3(0.2126, 0.7152, 0.0722));
  vec3 graded = clamp(ramp * (luma / max(rampLuma, 0.04)), 0.0, 1.0);
  color = mix(color, graded, uPaletteMix);
  // Hue goes AFTER the palette grade, which recolours by brightness and used
  // to erase the rotation entirely.
  if (abs(uFxHue) > 0.001) color = clamp(hueRotate(color, uFxHue), 0.0, 1.0); // slider below 50% = negative turn
  if (uFxBloom > 0.01) {
    // Wide halo: 8 fixed taps around the pixel.
    vec2 r1 = vec2(0.05, 0.05 * uResolution.x / max(uResolution.y, 1.0));
    vec2 r2 = r1 * 2.2;
    vec3 glow = texture(uTexture, uvBeat + vec2(r1.x, 0.0)).rgb + texture(uTexture, uvBeat - vec2(r1.x, 0.0)).rgb
      + texture(uTexture, uvBeat + vec2(0.0, r1.y)).rgb + texture(uTexture, uvBeat - vec2(0.0, r1.y)).rgb
      + texture(uTexture, uvBeat + r2 * 0.707).rgb + texture(uTexture, uvBeat - r2 * 0.707).rgb
      + texture(uTexture, uvBeat + vec2(r2.x, -r2.y) * 0.707).rgb + texture(uTexture, uvBeat + vec2(-r2.x, r2.y) * 0.707).rgb;
    glow = clamp(glow / 8.0, 0.0, 1.0);
    color = clamp(color, 0.0, 1.0);
    // Added AFTER the comp gamma and palette grade (a gamma of ~2.5 crushed
    // the faint halo to nothing). Screen blend, BOUNDED: the amount grows as
    // bloom^1.5 and never exceeds 55%. Unbounded (up to 95%), the show's
    // project Glow 0.63 turned bright scenes like "black holes" solid white
    // and frozen (2026-11-24).
    float amount = 0.55 * pow(clamp(uFxBloom, 0.0, 1.0), 1.5);
    color = 1.0 - (1.0 - color) * (1.0 - glow * amount);
  }

  // Engine finish — mirrors mainTemplate.glsl exactly.
  float energy = max(color.r, max(color.g, color.b));
  if (energy > 0.001 && uEngineGrain > 0.01) {
    float noise = hash21(vUv * uResolution + floor(uTime * 2.0));
    color += (noise - 0.5) * uEngineGrain * 0.1;
  }
  if (energy > 0.001 && uEngineVignette > 0.01) {
    vec2 centered = vUv * 2.0 - 1.0;
    float vignette = 1.0 - dot(centered, centered) * 0.3;
    color *= pow(vignette, 1.0 + uEngineVignette * 2.0);
  }
  if (energy > 0.001 && uEngineCA > 0.01) {
    vec2 centered = vUv * 2.0 - 1.0;
    float edge = length(centered);
    vec2 caOffset = normalize(centered + 1e-6) * uEngineCA * 0.01 * edge;
    float caBlend = clamp(uEngineCA, 0.0, 1.0);
    color.r = mix(color.r, texture(uTexture, vUv + caOffset).r, caBlend * 0.5);
    color.b = mix(color.b, texture(uTexture, vUv - caOffset).b, caBlend * 0.5);
  }

  if (uFxPosterize > 0.01) {
    float levels = mix(24.0, 2.0, uFxPosterize);
    color = floor(color * levels + 0.5) / levels;
  }
  color *= 1.0 + 0.08 * beat;
  // uOpacity = layer opacity x Performance Mixer role weight (0..2). Up to 1
  // it fades the scene over black; above 1 it brightens it instead of being
  // clipped (a Core weight of 1.55 used to change nothing).
  // The boost is capped at 1.5x: presets can store strengths near 2.0, which
  // were silently clipped before and must not suddenly double in brightness.
  fragColor = vec4(clamp(color * clamp(uOpacity, 1.0, 1.5), 0.0, 1.0), 1.0) * min(uOpacity, 1.0);
}`
            );
          }
          if (milkDropCompositeProgram) {
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            gl.useProgram(milkDropCompositeProgram);
            const mdUniform = (name: string) => gl.getUniformLocation(milkDropCompositeProgram!, name);
            gl.uniform1i(mdUniform('uTexture'), 0);
            gl.uniform1f(mdUniform('uOpacity'), state.genUniforms?.MilkwaveOpacity ?? 1.0);
            gl.uniform1f(mdUniform('uGammaAdj'),
              Number(currentMilkDropShaderData?.originalParameters?.fGammaAdj ?? 1.0));
            if (currentPalette.length >= 5) {
              for (let pi = 0; pi < 5; pi++) {
                const loc = mdUniform(`uPalette[${pi}]`);
                if (loc !== null) gl.uniform3fv(loc, currentPalette[pi]);
              }
            }
            // Strength of the palette recolor: strong enough that switching
            // palettes visibly changes milkwave scenes, gentle enough that
            // the preset's own shading shows through.
            gl.uniform1f(mdUniform('uPaletteMix'), 0.65);
            gl.uniform1f(mdUniform('uEngineGrain'), state.engineGrain ?? 0);
            gl.uniform1f(mdUniform('uEngineVignette'), state.engineVignette ?? 0);
            gl.uniform1f(mdUniform('uEngineCA'), state.engineCA ?? 0);
            gl.uniform1f(mdUniform('uTime'), (state.timeMs ?? 0) / 1000);
            gl.uniform2f(mdUniform('uResolution'), canvas.width, canvas.height);
            gl.uniform1f(mdUniform('uBeatPulse'), beatPulseEnabled ? (state.glyphBeat ?? 0) : 0);
            const fxOn = state.effectsEnabled !== false;
            gl.uniform1f(mdUniform('uFxKaleido'), fxOn ? state.kaleidoscope ?? 0 : 0);
            gl.uniform1f(mdUniform('uFxTwist'), fxOn ? state.feedback ?? 0 : 0);
            gl.uniform1f(mdUniform('uFxZoom'), fxOn ? state.persistence ?? 0 : 0);
            gl.uniform1f(mdUniform('uFxChroma'), fxOn ? state.chroma ?? 0 : 0);
            gl.uniform1f(mdUniform('uFxBloom'), fxOn ? state.bloom ?? 0 : 0);
            gl.uniform1f(mdUniform('uFxBlur'), fxOn ? state.blur ?? 0 : 0);
            gl.uniform1f(mdUniform('uFxPosterize'), fxOn ? state.posterize ?? 0 : 0);
            gl.uniform1f(mdUniform('uFxHue'), state.paletteShift ?? 0);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, mdTexture);
            gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
            const posLoc = gl.getAttribLocation(milkDropCompositeProgram, 'position');
            gl.enableVertexAttribArray(posLoc);
            gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
            lastRenderSnapshot.drawCallCount += 1;
            lastRenderSnapshot.finalCompositeAttached = true;
            lastRenderSnapshot.passNames.push('milkdrop-composite');
            gl.disable(gl.BLEND);
          }
        }
      }
    }

    lastRenderSnapshot.framebufferAllocated = ensurePreviousFrameTextureSize();
    gl.bindTexture(gl.TEXTURE_2D, previousFrameTexture);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, canvas.width, canvas.height);
    lastRenderSnapshot.framebufferRebound = true;
  };

  const getLastShaderError = () => lastShaderError;

  const getGeneratorDiagnostics = () => {
    const result: { name: string; enabled: boolean; opacity: number; uniformsBound: boolean }[] = [];
    generatorDiagnostics.forEach((diag, name) => {
      result.push({ name, ...diag });
    });
    return result;
  };

  const getMissingUniforms = () => Array.from(missingUniforms);

  const getMilkDropCompileReport = (): MilkDropCompileReport | null =>
    milkDropRenderer?.getLastCompileReport() ?? null;

  const getMilkDropNativeRuntimeReport = (): MilkDropNativeRuntimeReport | null =>
    milkDropRenderer?.getLastNativeRuntimeReport() ?? null;

  const finalizeProgramSwap = (pending: NonNullable<typeof pendingProgram>) => {
    const t0 = performance.now();
    if (!gl.getProgramParameter(pending.program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(pending.program) || 'Unknown link error';
      lastShaderError = log;
      console.error('Program async link error:', log);
      if (options.onError) {
        options.onError(log, 'link');
      }
      untrackProgram(pending.program);
      gl.deleteProgram(pending.program);
      return;
    }

    programCache.set(pending.cacheKey, pending.program);
    
    // Swap only if this pending program is still what the user wants
    const currentCustomHash = [...currentCustomBlocks].sort((a, b) => a.id.localeCompare(b.id)).map(b => b.id + ':' + (b.uniforms ?? '').replace(/\s+/g, '') + (b.functions ?? '').replace(/\s+/g, '') + (b.mainCall ?? '').replace(/\s+/g, '')).join('|');
    const currentCacheKey = shaderCacheKey(currentActiveIds, currentSdfMapBody, currentPlasmaSource ?? '', currentCustomHash + currentFxUniforms);

    if (pending.cacheKey === currentCacheKey) {
      standardProgram = pending.program;
      currentProgram = standardProgram;
      currentShaderVariantKey = pending.cacheKey;
      uniformLocationCache.set(pending.program, new Map());
      const elapsed = (performance.now() - t0).toFixed(1);
      console.log(`[Shader] Async compiled & swapped ${pending.activeIds.size} generators in ${elapsed}ms`);
    } else {
      console.log(`[Shader] Async compiled but skipped swap (obsolete variant)`);
    }
  };

  const recompileForGenerators = (activeIds: Set<string>, customBlocks: CustomShaderBlock[] = [], forceSync = false, fxUniforms = ''): boolean => {
    if (contextLost || contextRestoring) {
      // Context is gone — store the desired state so the restore handler can recompile when ready
      currentActiveIds = new Set(activeIds);
      currentCustomBlocks = customBlocks;
      currentFxUniforms = fxUniforms || initialFx;
      return false;
    }
    // Store the active IDs, custom blocks, and FX uniforms for future recompilations (e.g., when SDF changes)
    currentActiveIds = new Set(activeIds);
    currentCustomBlocks = customBlocks;
    const effectiveFx = fxUniforms || initialFx;
    currentFxUniforms = effectiveFx;

    const t0 = performance.now();
    const customHash = [...customBlocks]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(b => b.id + ':' + (b.uniforms ?? '').replace(/\s+/g, '') + (b.functions ?? '').replace(/\s+/g, '') + (b.mainCall ?? '').replace(/\s+/g, ''))
      .join('|');
    const key = shaderCacheKey(activeIds, currentSdfMapBody, currentPlasmaSource ?? '', customHash + effectiveFx);

    const wasCached = programCache.has(key);
    
    if (wasCached) {
      const prog = programCache.get(key)!;
      standardProgram = prog;
      currentProgram = standardProgram;
      currentShaderVariantKey = key;
      const elapsed = (performance.now() - t0).toFixed(1);
      console.log(`[Shader] Swapped to cached program for ${activeIds.size} generators in ${elapsed}ms`);
      return true;
    }

    if (pendingProgram && pendingProgram.cacheKey === key) {
      // Already compiling this exact variant
      return true;
    }

    // Trigger compile - use sync if forced or if async not available
    const useAsync = !forceSync && !!extParallel;
    const prog = getOrCompileProgram(
      activeIds,
      currentSdfUniforms,
      currentSdfFunctions,
      currentSdfMapBody,
      currentPlasmaSource,
      customBlocks,
      useAsync,
      effectiveFx,
      currentSdfColorBody
    );

    if (!prog) {
      console.error('Failed to begin recompiling shader for generators:', activeIds);
      return false;
    }

    if (useAsync) {
      // If there was a previous in-flight async compile for a DIFFERENT variant,
      // release its program object now.  The driver will finish the link internally
      // but deleteProgram is deferred until it's no longer in use, so this is safe.
      if (pendingProgram && pendingProgram.cacheKey !== key) {
        untrackProgram(pendingProgram.program);
        gl.deleteProgram(pendingProgram.program);
      }
      pendingProgram = { program: prog, activeIds, cacheKey: key };
      // Continue rendering old program while async compiling
    } else {
      programCache.set(key, prog);
      standardProgram = prog;
      currentProgram = standardProgram;
      currentShaderVariantKey = key;
      uniformLocationCache.set(prog, new Map());
      const elapsed = (performance.now() - t0).toFixed(1);
      console.log(`[Shader] Sync compiled ${activeIds.size} generators in ${elapsed}ms (cached: false)`);
    }

    return true;
  };

  const precompileVariant = (ids: Set<string>, fxUniforms = ''): void => {
    if (contextLost || contextRestoring) return;
    const t0 = performance.now();
    const customHash = [...currentCustomBlocks]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(b => b.id + ':' + (b.uniforms ?? '').replace(/\s+/g, '') + (b.functions ?? '').replace(/\s+/g, '') + (b.mainCall ?? '').replace(/\s+/g, ''))
      .join('|');
    const effectiveFx = fxUniforms || initialFx;
    const key = shaderCacheKey(ids, currentSdfMapBody, currentPlasmaSource ?? '', customHash + effectiveFx);

    if (programCache.has(key)) return;

    // Ensure we track these for future recompilations if needed
    currentFxUniforms = effectiveFx;

    const useAsync = !!extParallel;
    const prog = getOrCompileProgram(ids, currentSdfUniforms, currentSdfFunctions, currentSdfMapBody, currentPlasmaSource, currentCustomBlocks, useAsync, effectiveFx, currentSdfColorBody);
    
    if (prog) {
      if (useAsync) {
        pendingPrecompiles.push({ program: prog, cacheKey: key });
      } else {
        programCache.set(key, prog);
        uniformLocationCache.set(prog, new Map());
      }
    }
    
    const elapsed = (performance.now() - t0).toFixed(1);
    console.log(`[Shader] Precompile request for ${ids.size} generators handled in ${elapsed}ms (async: ${useAsync})`);
  };

  const computeCustomBlocksHash = (blocks: CustomShaderBlock[]): string =>
    [...blocks]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(b => b.id + ':' + (b.uniforms ?? '').replace(/\s+/g, '') + (b.functions ?? '').replace(/\s+/g, '') + (b.mainCall ?? '').replace(/\s+/g, ''))
      .join('|');

  const setCustomShaderBlocks = (blocks: CustomShaderBlock[]): void => {
    const newHash = computeCustomBlocksHash(blocks);
    if (newHash === currentCustomBlocksHash) {
      return;
    }
    currentCustomBlocksHash = newHash;
    currentCustomBlocks = blocks;
    programCache.forEach(prog => {
      untrackProgram(prog);
      gl.deleteProgram(prog);
    });
    programCache.clear();
    activeUniformLookupCache.clear();
    uniformLocationCache.clear();
    // Discard any in-flight async compile — its cache key is now stale.
    if (pendingProgram) {
      untrackProgram(pendingProgram.program);
      gl.deleteProgram(pendingProgram.program);
      pendingProgram = null;
    }
    // Discard queued precompiles too — they were compiled with the old blocks and
    // would re-populate the (now-cleared) cache with stale, never-freed programs.
    pendingPrecompiles.forEach(p => {
      untrackProgram(p.program);
      gl.deleteProgram(p.program);
    });
    pendingPrecompiles.length = 0;
    // Null out program references so the render loop skips frames gracefully
    // until recompileForGenerators provides a fresh program.
    standardProgram = null;
    advancedSdfProgram = null;
    currentProgram = null;
    currentShaderVariantKey = null;
  };

  const getResourceCounts = () => {
    const mdCounts = milkDropRenderer?.getResourceCounts() ?? { textures: 0, framebuffers: 0, programs: 0, shaders: 0 };
    return {
      textures: textureCount + mdCounts.textures,
      framebuffers: framebufferCount + mdCounts.framebuffers,
      buffers: bufferCount,
      programs: programCount + mdCounts.programs,
      shaders: shaderCount + mdCounts.shaders
    };
  };

  const getProgramCacheSize = (): number => programCache.size;

  /**
   * Evict cached programs (oldest first by insertion order) until at most
   * `maxSize` remain.  Programs that are currently active as standardProgram
   * or advancedSdfProgram are never evicted.  Returns the number evicted.
   *
   * Intended for the output renderer, which accumulates one program per unique
   * generator set across a long slideshow and never prunes the cache on its own.
   */
  const trimProgramCache = (maxSize: number): number => {
    if (programCache.size <= maxSize) return 0;
    let evicted = 0;
    for (const [key, prog] of programCache) {
      // programCache.size decreases as we delete entries, so compare it directly.
      if (programCache.size <= maxSize) break;
      if (prog === standardProgram || prog === advancedSdfProgram || prog === currentProgram) continue;
      untrackProgram(prog);
      gl.deleteProgram(prog);
      activeUniformLookupCache.delete(prog);
      uniformLocationCache.delete(prog);
      programCache.delete(key);
      evicted++;
    }
    return evicted;
  }


  const captureFrameBrightness = (): { avgBrightness: number; nonBlackRatio: number } => {
    if (contextLost || contextRestoring) return { avgBrightness: 0, nonBlackRatio: 0 };
    const sampleSize = 64;
    const pixels = new Uint8Array(sampleSize * sampleSize * 4);
    const x = Math.floor((canvas.width - sampleSize) / 2);
    const y = Math.floor((canvas.height - sampleSize) / 2);
    try {
      gl.readPixels(
        Math.max(0, x), Math.max(0, y),
        Math.min(sampleSize, canvas.width), Math.min(sampleSize, canvas.height),
        gl.RGBA, gl.UNSIGNED_BYTE, pixels
      );
    } catch {
      return { avgBrightness: 0, nonBlackRatio: 0 };
    }
    let total = 0;
    let nonBlack = 0;
    const count = pixels.length / 4;
    for (let i = 0; i < pixels.length; i += 4) {
      const luma = (pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114) / 255;
      total += luma;
      if (luma > 0.02) nonBlack++;
    }
    return { avgBrightness: total / count, nonBlackRatio: nonBlack / count };
  };

  const dispose = () => {
    programCache.forEach(prog => {
      untrackProgram(prog);
      gl.deleteProgram(prog);
    });
    programCache.clear();
    activeUniformLookupCache.clear();
    uniformLocationCache.clear();

    if (advancedSdfProgram) {
      untrackProgram(advancedSdfProgram);
      gl.deleteProgram(advancedSdfProgram);
      advancedSdfProgram = null;
    }

    if (milkDropCompositeProgram) {
      untrackProgram(milkDropCompositeProgram);
      gl.deleteProgram(milkDropCompositeProgram);
      milkDropCompositeProgram = null;
    }

    if (milkDropRenderer) {
      milkDropRenderer.clear();
      milkDropRenderer = null;
    }

    [waveformTexture, spectrumTexture, modulatorTexture, midiTexture, previousFrameTexture].forEach(tex => {
      if (tex) {
        untrackTexture(tex);
        gl.deleteTexture(tex);
      }
    });

    if (positionBuffer) {
      untrackBuffer(positionBuffer);
      gl.deleteBuffer(positionBuffer);
    }
    
    // Clear asset cache textures and stop videos
    assetCache.forEach(entry => {
      if (entry.texture) {
        untrackTexture(entry.texture);
        gl.deleteTexture(entry.texture);
      }
      if (entry.video) {
        entry.video.pause();
        entry.video.src = '';
        entry.video.load();
        entry.video.remove();
      }
    });
    assetCache.clear();
  };

  const pruneUnusedAssets = (activeAssetIds: Set<string>) => {
    assetCache.forEach((entry, id) => {
      if (!activeAssetIds.has(id)) {
        disposeAssetCacheEntry(entry);
        assetCache.delete(id);
      }
    });
  };

  return {
    render,
    clearHistory,
    setLayerAsset,
    setPalette,
    setPlasmaShaderSource,
    getLastShaderError,
    getGeneratorDiagnostics,
    getMissingUniforms,
    getMilkDropCompileReport,
    getMilkDropNativeRuntimeReport,
    recompileForGenerators,
    precompileVariant,
    setCustomShaderBlocks,
    updateMilkDropShaders,
    warmMilkDropShaders,
    getResourceCounts,
    getProgramCacheSize,
    trimProgramCache,
    captureFrameBrightness,
    pruneUnusedAssets,
    dispose,
    isContextLost: () => contextLost || contextRestoring,
    hasPendingProgram: () => pendingProgram !== null,
    asyncCompilationAvailable: () => !!extParallel,
    getCurrentProgramGenerators: () => [...currentActiveIds],
    getPendingProgramGenerators: () => pendingProgram ? [...pendingProgram.activeIds] : null,
    getCurrentShaderVariantKey: () => currentShaderVariantKey,
    getPendingShaderVariantKey: () => pendingProgram?.cacheKey ?? null,
    getLastRenderSnapshot: () => ({
      ...lastRenderSnapshot,
      passNames: [...lastRenderSnapshot.passNames],
      currentProgramGenerators: [...lastRenderSnapshot.currentProgramGenerators],
      pendingProgramGenerators: lastRenderSnapshot.pendingProgramGenerators
        ? [...lastRenderSnapshot.pendingProgramGenerators]
        : null
    })
  };
};
