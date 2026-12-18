import { createGLRenderer, RenderState, resizeCanvasToDisplaySize } from './glRenderer';
import { shouldRenderFrame } from '../shared/adaptiveFps';
import type { AssetItem, OverlayConfig } from '../shared/project';
import { createSafeModeRenderer } from './safeModeRenderer';
import { createOverlayRenderer } from './overlayRenderer';
import { syncRenderState } from './render/autoSync';
import type {
  AssetLayerId,
  OutputShaderVariantPayload,
  OutputTransitionPayload,
  SerializedOutputAsset
} from './render/outputPayload';
import { OutputDiagnostics } from './outputDiagnostics';
import { sessionLog, initSessionLog } from './sessionLog';
import { rebindLayerAssets } from './outputRuntime';

const canvas = document.getElementById('output-canvas') as HTMLCanvasElement;
const outputOverlayCanvas = document.getElementById('output-overlay-canvas') as HTMLCanvasElement;
const debugOverlay = document.getElementById('output-debug') as HTMLDivElement | null;
let debugVisible = false;
let renderer: ReturnType<typeof createGLRenderer>;
const layerAssetIds: Partial<Record<AssetLayerId, string | null>> = {};
const layerAssetKeys: Partial<Record<AssetLayerId, string | null>> = {};
const layerVideoElements: Partial<Record<AssetLayerId, HTMLVideoElement>> = {};
// Monotonic per-layer binding generation. Incremented on every binding change
// so an in-flight async live-video bind (awaiting getUserMedia/getDisplayMedia
// permission) can detect that it has been superseded — including the A→B→A
// case, where id+key match again but a newer request owns the layer.
const layerAssetGen: Partial<Record<AssetLayerId, number>> = {};
// Last full asset received per layer. Kept so a WebGL context restore — which
// clears the GL renderer's own assetCache + layerBindings — can re-bind the
// currently-displayed assets without waiting for (and being skipped by) the
// next periodic broadcast. See the contextrestored listener below.
const lastLayerAssets: Partial<Record<AssetLayerId, SerializedOutputAsset | null>> = {};

const diag = new OutputDiagnostics();
const recentTransitions: OutputTransitionPayload[] = [];
const MAX_RECENT_TRANSITIONS = 20;
let lastTransition: OutputTransitionPayload | null = null;
let lastShaderVariant: OutputShaderVariantPayload | null = null;

// Initialize session log for the output window
void (async () => {
  try {
    const sessionId = await (window as any).visualSynth?.getSessionId?.() ?? 'output-unknown';
    initSessionLog(sessionId);
  } catch {
    initSessionLog('output-unknown');
  }
})();

// Expose diagnostics globally for DevTools inspection
(window as any).__outputDiagnostics = diag;
(window as any).__outputDump = () => {
  const snap = diag.captureForensicSnapshot({
    activeGenerators: lastActiveGeneratorIds,
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    lastMessageAgeMs: lastMessageAt ? performance.now() - lastMessageAt : -1,
    messageCount: diag.messageCount,
    lastShaderError: renderer?.getLastShaderError?.() ?? null,
    contextLost: renderer?.isContextLost?.() ?? false,
    programCacheSize: renderer?.getProgramCacheSize?.() ?? -1,
  });
  const result = {
    snapshot: snap,
    recentTransitions: [...recentTransitions],
    lastTransition,
    shaderVariant: lastShaderVariant,
    renderSnapshot: renderer?.getLastRenderSnapshot?.() ?? null,
    firstBlackPass: recentTransitions.find((transition) => transition.flaggedBlack)?.seq ?? null,
    lastNonBlackPass: [...recentTransitions].reverse().find((transition) => !transition.flaggedBlack)?.seq ?? null
  };
  console.log('[OutputDiag] Manual dump:', result);
  console.table(snap?.recentEvents ?? []);
  console.table(snap?.recentMetrics ?? []);
  return result;
};

const hiddenVideoContainer = document.createElement('div');
hiddenVideoContainer.style.position = 'absolute';
hiddenVideoContainer.style.width = '1px';
hiddenVideoContainer.style.height = '1px';
hiddenVideoContainer.style.opacity = '0';
hiddenVideoContainer.style.pointerEvents = 'none';
hiddenVideoContainer.style.overflow = 'hidden';
document.body.appendChild(hiddenVideoContainer);

const toFileUrl = (filePath: string) => {
  if (filePath.startsWith('file://')) return filePath;
  if (/^[A-Za-z]:/.test(filePath)) return `file:///${filePath.replace(/\\/g, '/')}`;
  return `file://${filePath}`;
};

// Video textures need the CORS-clean vsasset:// scheme (see src/main/assetProtocol.ts):
// a file:// video is either tainted for texImage2D or fails to load with
// crossOrigin='anonymous'. Data/blob/http sources pass through unchanged.
const toMediaUrl = (filePath: string) => {
  if (filePath.startsWith('data:') || filePath.startsWith('blob:') || filePath.startsWith('http') || filePath.startsWith('vsasset://')) {
    return filePath;
  }
  return `vsasset://media/${encodeURIComponent(filePath.replace(/\\/g, '/'))}`;
};

const createVideoElement = (asset: SerializedOutputAsset): HTMLVideoElement => {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.loop = asset.options?.loop ?? true;
  video.playsInline = true;
  video.preload = 'auto';
  video.autoplay = true;
  video.playbackRate = asset.options?.playbackRate ?? 1;
  if (asset.path) {
    video.src = toMediaUrl(asset.path);
  }
  video.addEventListener('error', () => {
    diag.logEvent('video-error', `asset=${asset.id} src=${asset.path}`);
  });
  hiddenVideoContainer.appendChild(video);
  return video;
};

const createLiveVideoElement = async (asset: SerializedOutputAsset): Promise<HTMLVideoElement> => {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;

  const liveSource = asset.options?.liveSource;
  try {
    let stream: MediaStream;
    if (liveSource === 'screen') {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    } else {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false });
    }
    video.srcObject = stream;
    const track = stream.getVideoTracks()[0];
    track.addEventListener('ended', () => {
      video.srcObject = null;
    });
  } catch (err) {
    console.warn('[Output] Failed to create live stream:', err);
    diag.logEvent('video-error', `live stream failed: ${err}`);
  }
  hiddenVideoContainer.appendChild(video);
  return video;
};

const cleanupLayerVideo = (layerId: AssetLayerId) => {
  const existing = layerVideoElements[layerId];
  if (existing) {
    existing.pause();
    if (existing.srcObject) {
      (existing.srcObject as MediaStream).getTracks().forEach(t => t.stop());
      existing.srcObject = null;
    }
    existing.src = '';
    existing.load();
    existing.remove();
    delete layerVideoElements[layerId];
    diag.logEvent('asset-unbound', layerId);
  }
};

let outputOverlays: OverlayConfig[] = [];
const outputOverlayRenderer = createOverlayRenderer({
  canvas: outputOverlayCanvas,
  getOverlays: () => outputOverlays,
  onOverlayUpdate: () => {},
  onSelect: () => {},
  isDesignMode: () => false
});

const renderTextToCanvas = (
  text: string,
  font: string,
  color: string,
  width = 512,
  height = 128
): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = 'transparent';
  ctx.fillRect(0, 0, width, height);

  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const metrics = ctx.measureText(text);
  const textWidth = metrics.width;
  const neededWidth = Math.max(width, Math.ceil(textWidth * 1.2));
  if (neededWidth > width) {
    canvas.width = neededWidth;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  }

  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 2;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeText(text, canvas.width / 2, canvas.height / 2);

  return canvas;
};

const textCanvasCache = new Map<string, HTMLCanvasElement>();

const getTextCanvas = (asset: SerializedOutputAsset): HTMLCanvasElement | null => {
  if (asset.kind !== 'text' || !asset.options?.text) return null;
  const font = asset.options.font || '48px Arial';
  const color = asset.options.fontColor || '#ffffff';
  const cacheKey = `${asset.id}-${asset.options.text}-${font}-${color}`;
  if (textCanvasCache.has(cacheKey)) {
    return textCanvasCache.get(cacheKey)!;
  }
  const canvas = renderTextToCanvas(asset.options.text, font, color);
  textCanvasCache.set(cacheKey, canvas);
  return canvas;
};

// ----- Generator deduplication: only call recompileForGenerators when the
//       active set actually changes.  Calling it 30×/sec with the same set
//       is wasteful and shadows the cache-hit log spam.
let lastActiveGeneratorsKey = '';
let lastActiveGeneratorIds: string[] = [];

const applyGeneratorIds = (ids: string[], shaderVariant?: OutputShaderVariantPayload | null) => {
  const key = shaderVariant?.key ?? [...ids].sort().join(',');
  if (key === lastActiveGeneratorsKey) return;
  lastActiveGeneratorsKey = key;
  lastActiveGeneratorIds = ids;
  lastShaderVariant = shaderVariant ?? null;
  diag.logEvent('generators-changed', `ids=[${[...ids].sort().join(',')}] variant=${shaderVariant?.sceneId ?? 'none'}`);

  if (renderer?.recompileForGenerators) {
    renderer.recompileForGenerators(
      new Set(ids),
      shaderVariant?.customBlocks ?? [],
      false,
      shaderVariant?.fxUniforms ?? ''
    );
  }

  // Cap the output renderer's program cache to prevent GPU resource exhaustion
  // over long slideshows.  Keep 4 programs: the active one plus a buffer for
  // scenes that cycle back to earlier generator sets.
  if ((renderer as any).trimProgramCache) {
    const evicted = (renderer as any).trimProgramCache(4) as number;
    if (evicted > 0) {
      diag.logEvent('program-cache-pruned', `evicted ${evicted} programs`);
    }
  }
};

// ----- Canvas resize heartbeat
canvas.addEventListener('visualsynth-contextlost', () => {
  diag.logEvent('context-lost');
  sessionLog.log('error', 'output.context_lost', { frameCount });
});
canvas.addEventListener('visualsynth-contextrestored', () => {
  diag.logEvent('context-restored');
  // The GL renderer registers its own webglcontextrestored listener at
  // construction (after this listener), and that listener resets
  // contextLost/contextRestoring and rebuilds GL resources. This listener
  // fires first, so defer the rebind to the next macrotask — by then the
  // renderer's restore has completed and setLayerAsset's context-loss guard
  // won't reject the rebind. On context loss the renderer invalidated its
  // assetCache + layerBindings; output.ts's layerAssetIds/Keys still match, so
  // the next periodic broadcast would be skipped and the bound assets would
  // never come back. Re-bind the last-known assets here, reusing the existing
  // HTMLVideoElements so a restore doesn't tear down / re-prompt live
  // camera/screen streams.
  setTimeout(() => {
    rebindLayerAssets({
      layerAssets: lastLayerAssets,
      videoElements: layerVideoElements,
      setLayerAsset: (layerId, asset, videoOverride, textCanvas) =>
        renderer.setLayerAsset(layerId, asset as any, videoOverride, textCanvas),
      getTextCanvas,
      onRebind: (layerId, kind) =>
        diag.logEvent('asset-rebound', `${layerId} ${kind} (context restored)`)
    });
  }, 0);
});

// Track last known canvas dimensions to detect resize events
let lastCanvasWidth = 0;
let lastCanvasHeight = 0;

try {
  renderer = createGLRenderer(canvas, {
    onError: (msg, type) => {
      diag.logEvent('shader-compile-failed', `${type}: ${msg.slice(0, 120)}`);
      console.error(`[Output] Shader ${type} error:`, msg);
      sessionLog.log('error', 'output.shader_compile_failed', { detail: msg.slice(0, 256) });
    }
  });
} catch (error) {
  if (debugOverlay) {
    debugOverlay.textContent = error instanceof Error ? error.message : 'WebGL2 not supported.';
    debugOverlay.classList.remove('hidden');
  }
  renderer = createSafeModeRenderer(canvas, 'Safe mode: Output WebGL2 unavailable');
}

// Grab the GL context for pixel sampling (preserveDrawingBuffer:true was set by createGLRenderer)
const gl = canvas.getContext('webgl2');

const requestExitFullscreen = async () => {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch {
    // Ignore
  }
};

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) {
    canvas.style.width = '100%';
    canvas.style.height = '100%';
  }
});

const state: RenderState = {
  timeMs: 0,
  rms: 0,
  peak: 0,
  strobe: 0,
  spectrum: new Float32Array(64),
  plasmaEnabled: true,
  spectrumEnabled: true,
  origamiEnabled: true,
  glyphEnabled: true,
  crystalEnabled: true,
  inkEnabled: true,
  topoEnabled: true,
  weatherEnabled: true,
  portalEnabled: true,
  mediaEnabled: true,
  oscilloEnabled: true,
  contrast: 0.5,
  saturation: 1.0,
  paletteShift: 0,
  transitionAmount: 0,
  transitionType: 0,
  chemistryMode: 0,
  motionTemplate: 0,
  engineMass: 0.5,
  engineFriction: 0.95,
  engineElasticity: 1.0,
  maxBloom: 1,
  forceFeedback: false,
  engineGrain: 0,
  engineVignette: 0,
  engineCA: 0,
  engineSignature: 0,
  plasmaOpacity: 0.85,
  plasmaSpeed: 1.0,
  plasmaScale: 1.0,
  plasmaComplexity: 0.5,
  plasmaAudioReact: 0.6,
  spectrumOpacity: 0.85,
  origamiOpacity: 0.85,
  origamiFoldState: 0,
  origamiFoldSharpness: 0.5,
  origamiSpeed: 1.0,
  glyphOpacity: 0.85,
  glyphMode: 0,
  glyphSeed: 0,
  glyphBeat: 0,
  glyphSpeed: 1.0,
  crystalOpacity: 0.85,
  crystalMode: 0,
  crystalBrittleness: 0.5,
  crystalScale: 1.0,
  crystalSpeed: 1.0,
  inkOpacity: 0.85,
  inkBrush: 0,
  inkPressure: 0.5,
  inkLifespan: 1.0,
  inkSpeed: 1.0,
  inkScale: 1.0,
  topoOpacity: 0.85,
  topoQuake: 0,
  topoSlide: 0,
  topoPlate: 0,
  topoTravel: 0,
  topoScale: 1,
  topoElevation: 0.5,
  weatherOpacity: 0.85,
  weatherMode: 0,
  weatherIntensity: 0.6,
  weatherSpeed: 1,
  portalOpacity: 0.85,
  portalShift: 0,
  portalStyle: 0,
  portalPositions: new Float32Array(8),
  portalRadii: new Float32Array(4),
  portalActives: new Float32Array(4),
  mediaOpacity: 0.9,
  mediaBurstPositions: new Float32Array(16),
  mediaBurstRadii: new Float32Array(8),
  mediaBurstTypes: new Float32Array(8),
  mediaBurstActives: new Float32Array(8),
  oscilloOpacity: 0.85,
  oscilloMode: 0,
  oscilloFreeze: 0,
  oscilloRotate: 0,
  oscilloData: new Float32Array(256),
  modulatorValues: new Float32Array(16),
  midiData: new Float32Array(256),
  plasmaAssetBlendMode: 3,
  plasmaAssetAudioReact: 0.6,
  spectrumAssetBlendMode: 1,
  spectrumAssetAudioReact: 0.8,
  mediaAssetBlendMode: 3,
  mediaAssetAudioReact: 0.5,
  // Asset-generator uniforms (uAssetVortexOpacity/Strength/Speed, etc.) are
  // driven by genUniforms (resolveGenUniforms) + layerBindings (enabled/sampler
  // via applyLayerBinding in glRenderer), NOT by RenderState fields. The
  // assetVortex*/assetSlices*/... fields previously written here were never read
  // by any renderer and have been removed.
  effectsEnabled: true,
  bloom: 0.2,
  blur: 0,
  chroma: 0.1,
  posterize: 0,
  kaleidoscope: 0,
  kaleidoscopeRotation: 0,
  feedback: 0,
  feedbackZoom: 0,
  feedbackRotation: 0,
  persistence: 0,
  trailSpectrum: new Float32Array(64),
  expressiveEnergyBloom: 0,
  expressiveEnergyThreshold: 0.55,
  expressiveEnergyAccumulation: 0.65,
  expressiveRadialGravity: 0,
  expressiveRadialStrength: 0.6,
  expressiveRadialRadius: 0.65,
  expressiveRadialFocusX: 0.5,
  expressiveRadialFocusY: 0.5,
  expressiveMotionEcho: 0,
  expressiveMotionEchoDecay: 0.6,
  expressiveMotionEchoWarp: 0.35,
  expressiveSpectralSmear: 0,
  expressiveSpectralOffset: 0.4,
  expressiveSpectralMix: 0.6,
  particlesEnabled: true,
  particleDensity: 0.35,
  particleSpeed: 0.3,
  particleSize: 0.45,
  particleGlow: 0.6,
  particleTurbulence: 0.3,
  particleAudioLift: 0.5,
  sdfEnabled: false,
  sdfShape: 0,
  sdfScale: 0,
  sdfEdge: 0,
  sdfGlow: 0,
  sdfRotation: 0,
  sdfFill: 0,
  sdfColor: [1.0, 0.6, 0.25],
  gravityPositions: new Float32Array(16),
  gravityStrengths: new Float32Array(8),
  gravityPolarities: new Float32Array(8),
  gravityActives: new Float32Array(8),
  gravityCollapse: 0,
  roleWeights: {
    core: 1,
    support: 1,
    atmosphere: 1
  },
  shapeBurstSpawnTimes: new Float32Array(8),
  shapeBurstActives: new Float32Array(8),
  milkDropShaderData: null,
  genUniforms: {}
};

const channel = new BroadcastChannel('visualsynth-output');
let lastMessageAt = 0;

channel.onmessage = (event) => {
  lastMessageAt = performance.now();
  diag.messageCount += 1;
  const data = event.data as Partial<RenderState> & {
    layerAssets?: Partial<Record<AssetLayerId, SerializedOutputAsset | null>>;
    shaderVariant?: OutputShaderVariantPayload;
    transition?: OutputTransitionPayload | null;
  };

  // Auto-sync all standard RenderState fields
  syncRenderState(data, state);
  // syncRenderState skips milkDropShaderData (IGNORED_FIELDS) — take it
  // explicitly, or the render loop's updateMilkDropShaders never sees it and
  // milkwave scenes render the generic pipeline only on the output window.
  if ('milkDropShaderData' in data) {
    state.milkDropShaderData = data.milkDropShaderData ?? null;
  }

  if (data.transition) {
    lastTransition = data.transition;
    recentTransitions.push(data.transition);
    if (recentTransitions.length > MAX_RECENT_TRANSITIONS) {
      recentTransitions.shift();
    }
  }
  if (data.shaderVariant) {
    lastShaderVariant = data.shaderVariant;
  }

  // Handle special broadcast-only fields (palette, generators, assets, overlays)
  if (typeof (data as any).fpsCap === 'number') {
    previewFpsCap = (data as any).fpsCap;
  }
  if (Array.isArray((data as any).paletteColors) && renderer?.setPalette) {
    const colors = (data as any).paletteColors as string[];
    if (colors.length >= 5) {
      renderer.setPalette(colors.slice(0, 5) as [string, string, string, string, string]);
    }
  }
  if (Array.isArray((data as any).activeGeneratorIds)) {
    applyGeneratorIds((data as any).activeGeneratorIds as string[], data.shaderVariant);
  }
  if (data.layerAssets) {
    (Object.keys(data.layerAssets) as AssetLayerId[]).forEach((layerId) => {
      const asset = data.layerAssets?.[layerId] ?? null;
      const nextId = asset?.id ?? null;
      // Cache the full asset for the context-restored rebind path.
      lastLayerAssets[layerId] = asset;
      // assetKey captures the asset id PLUS the render-affecting options so that
      // editing a bound asset's options (loop, playbackRate, textureSampling,
      // text content, ...) rebinds the layer. Previously only the text kind
      // hashed a few options; every other kind keyed on id alone, so option
      // edits on an already-bound image/video/live/shader asset were silently
      // ignored.
      const assetKey = asset ? `${asset.id}|${JSON.stringify(asset.options ?? {})}` : null;
      if (layerAssetIds[layerId] === nextId && layerAssetKeys[layerId] === assetKey) return;

      cleanupLayerVideo(layerId);
      layerAssetIds[layerId] = nextId;
      layerAssetKeys[layerId] = assetKey;
      const gen = (layerAssetGen[layerId] ?? 0) + 1;
      layerAssetGen[layerId] = gen;

      const textCanvas = asset?.kind === 'text' ? getTextCanvas(asset) ?? undefined : undefined;

      if (asset?.kind === 'live') {
        createLiveVideoElement(asset).then((videoElement) => {
          // The binding may have changed while we awaited getUserMedia /
          // getDisplayMedia permission (which can take seconds for the
          // camera/screen-share prompt). If superseded — including the
          // A→B→A case where id+key match again but a newer request owns the
          // layer — tear down this now-stale video element, stopping its
          // MediaStream tracks so the camera/screen capture actually
          // releases instead of leaking, and do NOT clobber the current
          // binding. Previously the .then() ran unconditionally, overwriting
          // layerVideoElements and re-issuing setLayerAsset with the stale
          // asset, so a quick rebind left the old live stream running and
          // stomped the new layer asset.
          if (layerAssetGen[layerId] !== gen) {
            videoElement.pause();
            const staleStream = videoElement.srcObject as MediaStream | null;
            if (staleStream) {
              staleStream.getTracks().forEach((t) => t.stop());
              videoElement.srcObject = null;
            }
            videoElement.remove();
            diag.logEvent('asset-unbound', `${layerId} live (superseded)`);
            return;
          }
          layerVideoElements[layerId] = videoElement;
          void videoElement.play().catch(() => undefined);
          renderer.setLayerAsset(layerId, asset as any, videoElement, textCanvas);
          diag.logEvent('asset-bound', `${layerId} live`);
          console.log(`[Output] Live video bound to ${layerId}, video element:`, {
            readyState: videoElement.readyState,
            duration: videoElement.duration,
            paused: videoElement.paused,
            currentTime: videoElement.currentTime
          });
        });
      } else if (asset?.kind === 'video') {
        const videoElement = createVideoElement(asset);
        layerVideoElements[layerId] = videoElement;
        void videoElement.play().catch(() => undefined);
        renderer.setLayerAsset(layerId, asset as any, videoElement, textCanvas);
        diag.logEvent('asset-bound', `${layerId} video`);
        console.log(`[Output] Video bound to ${layerId}, video element:`, {
          readyState: videoElement.readyState,
          duration: videoElement.duration,
          paused: videoElement.paused,
          currentTime: videoElement.currentTime,
          src: videoElement.src ? videoElement.src.substring(0, 100) : 'none'
        });
      } else {
        renderer.setLayerAsset(layerId, asset as any, undefined, textCanvas);
        if (asset) diag.logEvent('asset-bound', `${layerId} ${asset.kind}`);
      }
    });
  }
  if (Array.isArray((data as any).overlays)) {
    outputOverlays = (data as any).overlays as OverlayConfig[];
  }
};

// Stale-message watchdog: warn when no message received for 3+ seconds while
// rendering.  This disambiguates "render loop alive but channel died" from
// "render loop died".
const MESSAGE_STALE_THRESHOLD_MS = 3000;
let lastStaleWarningAt = 0;

const checkMessageStaleness = (now: number) => {
  if (lastMessageAt === 0) return; // never received any — not started yet
  if (now - lastMessageAt > MESSAGE_STALE_THRESHOLD_MS) {
    if (now - lastStaleWarningAt > MESSAGE_STALE_THRESHOLD_MS) {
      lastStaleWarningAt = now;
      diag.logEvent('message-stale', `${Math.round(now - lastMessageAt)}ms since last message`);
      sessionLog.log('warn', 'output.message_stale', { ageMs: Math.round(now - lastMessageAt) });
    }
  }
};

// Blank-for-too-long protective fallback: after 8 seconds of confirmed blank
// output, inform the main control program so it can show a visual indicator.
const BLANK_FALLBACK_THRESHOLD_MS = 8000;
let fallbackActive = false;
let lastFallbackBroadcastAt = 0;

const updateFallbackState = (now: number) => {
  const blankDuration = diag.isCurrentlyBlank && diag.lastGoodFrameMs > 0
    ? now - diag.lastGoodFrameMs
    : 0;

  const isDegraded = blankDuration > BLANK_FALLBACK_THRESHOLD_MS;

  // Broadcast whenever state changes, OR every second if degraded (to update timer)
  if (isDegraded !== fallbackActive || (isDegraded && now - lastFallbackBroadcastAt > 1000)) {
    if (isDegraded && !fallbackActive) {
      diag.logEvent('fallback-triggered', `blank for ${Math.round(blankDuration)}ms`);
      console.warn(`[Output] DEGRADED — blank output for ${Math.round(blankDuration / 1000)}s`);
      sessionLog.log('error', 'output.fallback_triggered', {
        blankDurationMs: Math.round(blankDuration),
        activeGenerators: lastActiveGeneratorIds,
      });
      sessionLog.captureFailureSnapshot({
        reason: 'output.fallback_triggered',
        blankDurationMs: Math.round(blankDuration),
        activeGenerators: lastActiveGeneratorIds,
      });
    }

    fallbackActive = isDegraded;
    lastFallbackBroadcastAt = now;

    channel.postMessage({
      type: 'output-health',
      isCurrentlyBlank: diag.isCurrentlyBlank,
      blankDurationMs: blankDuration,
      isDegraded: fallbackActive
    });
  }
};

let lastDebugUpdate = 0;
let frameCount = 0;
// Frame pacing shared with the preview window: the adaptive GPU governor
// (in the preview renderer) broadcasts its cap; the output paces to match
// so both windows yield the GPU together.
let previewFpsCap = 0;
const OUTPUT_MAX_RENDER_WIDTH = 1920;
let lastGovernoredRenderMs = 0;
let lastVariantMismatchKey = '';

const render = (time: number) => {
  if (!shouldRenderFrame(previewFpsCap, time, lastGovernoredRenderMs)) {
    requestAnimationFrame(render);
    return;
  }
  lastGovernoredRenderMs = time;
  const now = performance.now();
  // Cap the output's render resolution at 1080p width: a 1280x720 window on
  // a Retina display otherwise renders 2560x1440 (3.7 Mpx/frame), which with
  // Serato DJ sharing the GPU held the output at ~24 fps (2026-11-20). A
  // 1080p projector is unaffected (scale stays 1).
  const nativeWidth = canvas.clientWidth * (window.devicePixelRatio || 1);
  const outputRenderScale = nativeWidth > OUTPUT_MAX_RENDER_WIDTH ? OUTPUT_MAX_RENDER_WIDTH / nativeWidth : 1;
  const didResize = resizeCanvasToDisplaySize(canvas, outputRenderScale);
  if (didResize) {
    diag.logEvent('canvas-resize', `${canvas.width}x${canvas.height}`);
    lastCanvasWidth  = canvas.width;
    lastCanvasHeight = canvas.height;
  }

  // MilkDrop/milkwave scenes: feed the broadcast shader data to the renderer,
  // mirroring the main window (index.ts render loop). Without this the output
  // window renders the generic pipeline only — milkwave scenes visibly
  // diverged from the preview (milkdrop warp/comp passes never ran here).
  // updateMilkDropShaders compiles GL programs and has no internal
  // context-lost guard, so skip it while the context is lost or mid-restore.
  if (!renderer.isContextLost?.()) {
    // null clears a previous MilkDrop scene so it is not drawn over generators.
    renderer.updateMilkDropShaders?.(state.milkDropShaderData ?? null);
  }

  renderer.render({
    ...state,
    timeMs: Number.isFinite(state.timeMs) ? state.timeMs : time
  });
  diag.drawCallCount += 1;
  const renderSnapshot = renderer?.getLastRenderSnapshot?.() ?? null;
  if (
    lastShaderVariant?.key &&
    renderSnapshot?.shaderVariantKey &&
    lastShaderVariant.key !== renderSnapshot.shaderVariantKey
  ) {
    const mismatchKey = `${lastShaderVariant.key}=>${renderSnapshot.shaderVariantKey}`;
    if (mismatchKey !== lastVariantMismatchKey) {
      lastVariantMismatchKey = mismatchKey;
      diag.logEvent(
        'draw-call-skipped',
        `shader-variant-mismatch expected=${lastShaderVariant.key} actual=${renderSnapshot.shaderVariantKey}`
      );
    }
  } else {
    lastVariantMismatchKey = '';
  }

  outputOverlayRenderer.draw();
  frameCount += 1;
  diag.frameCount += 1;

  // --- Frame watchdog: periodically sample pixels ---
  if (gl && diag.shouldSample()) {
    const metrics = diag.sampleFrame(gl, canvas);

    // On blank detection, emit a forensic snapshot (throttled)
    if (diag.isCurrentlyBlank) {
      sessionLog.log('warn', 'output.blank_detected', {
        classification: metrics.classification,
        avgBrightness: metrics.avgBrightness,
        nonBlackPercent: metrics.nonBlackPercent,
        blankDurationMs: diag.lastGoodFrameMs > 0 ? Math.round(now - diag.lastGoodFrameMs) : 0,
      });
      const snap = diag.captureForensicSnapshot({
        activeGenerators: lastActiveGeneratorIds,
        canvasWidth: canvas.width,
        canvasHeight: canvas.height,
        lastMessageAgeMs: lastMessageAt ? now - lastMessageAt : -1,
        messageCount: diag.messageCount,
        lastShaderError: renderer?.getLastShaderError?.() ?? null,
        contextLost: renderer?.isContextLost?.() ?? false,
        programCacheSize: renderer?.getProgramCacheSize?.() ?? -1,
      });
      if (snap) {
        console.warn('[Output] Blank frame detected — forensic snapshot:', {
          ...snap,
          transition: lastTransition,
          shaderVariant: lastShaderVariant,
          renderSnapshot
        });
        console.table(snap.recentEvents);
      }
    }
  }

  // --- Stale message / fallback checks ---
  checkMessageStaleness(now);
  updateFallbackState(now);

  // --- Debug overlay update (every 500 ms) ---
  if (debugOverlay && now - lastDebugUpdate > 500) {
    lastDebugUpdate = now;
    const ageMs = lastMessageAt ? Math.round(now - lastMessageAt) : -1;
    const rect = canvas.getBoundingClientRect();
    if (debugVisible) {
      const cacheSize = renderer?.getProgramCacheSize?.() ?? '?';
      debugOverlay.textContent =
        `Output Debug\n` +
        `Canvas: ${canvas.width}x${canvas.height} (display ${Math.round(rect.width)}x${Math.round(rect.height)})\n` +
        `Frames: ${frameCount}  DrawCalls: ${diag.drawCallCount}\n` +
        `Messages: ${diag.messageCount}  Last: ${ageMs >= 0 ? ageMs + 'ms' : 'never'}\n` +
        `Generators (${lastActiveGeneratorIds.length}): ${lastActiveGeneratorIds.join(', ') || 'none'}\n` +
        `Transition: ${lastTransition ? `#${lastTransition.seq} ${lastTransition.prevSceneName ?? '—'} -> ${lastTransition.nextSceneName} (${lastTransition.source})` : 'none'}\n` +
        `Variant: ${lastShaderVariant?.sceneId ?? 'none'}\n` +
        `ProgramCache: ${cacheSize}\n` +
        `\n` +
        diag.getDebugText() +
        `\n\nPress D to hide  |  __outputDump() to dump forensics`;
    }
  }

  requestAnimationFrame(render);
};

requestAnimationFrame(render);

window.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() !== 'd') return;
  debugVisible = !debugVisible;
  if (debugOverlay) {
    debugOverlay.classList.toggle('hidden', !debugVisible);
  }
});
