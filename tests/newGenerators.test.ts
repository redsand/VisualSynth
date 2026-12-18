import { describe, expect, it } from 'vitest';
import { RenderGraph } from '../src/renderer/render/RenderGraph';
import { createStore, createInitialState } from '../src/renderer/state/store';
import { DEFAULT_PROJECT } from '../src/shared/project';

const buildProjectWithGenerator = (generatorId: string, params: any = {}) => {
  const project = JSON.parse(JSON.stringify(DEFAULT_PROJECT));
  project.activeSceneId = 'scene-1';
  const scene = project.scenes[0];
  scene.layers = [
    {
      id: 'layer-test-1',
      name: 'Test Generator',
      role: 'core',
      enabled: true,
      opacity: 1,
      blendMode: 'screen',
      transform: { x: 0, y: 0, scale: 1, rotation: 0 },
      generatorId,
      params
    }
  ];
  return project;
};

describe('New Visual Generators (Rock & Tunnel Suite)', () => {
  it('correctly maps gen-lightning parameters', () => {
    const store = createStore(createInitialState());
    const renderGraph = new RenderGraph(store);
    const project = buildProjectWithGenerator('gen-lightning', {
      speed: 2.5,
      branches: 4,
      thickness: 0.05,
      color: 1
    });
    store.update((state: any) => { state.project = project; });

    const renderState = renderGraph.buildRenderState(0, 16, { width: 800, height: 600 });
    expect(renderState.genUniforms.LightningEnabled).toBe(1);
    expect(renderState.genUniforms.LightningSpeed).toBe(2.5);
    expect(renderState.genUniforms.LightningBranches).toBe(4);
    expect(renderState.genUniforms.LightningThickness).toBe(0.05);
    expect(renderState.genUniforms.LightningColor).toBe(1);
  });

  it('correctly maps gen-analog-oscillo parameters', () => {
    const store = createStore(createInitialState());
    const renderGraph = new RenderGraph(store);
    const project = buildProjectWithGenerator('gen-analog-oscillo', {
      thickness: 0.02,
      glow: 0.8,
      color: 2
    });
    store.update((state: any) => { state.project = project; });

    const renderState = renderGraph.buildRenderState(0, 16, { width: 800, height: 600 });
    expect(renderState.genUniforms.AnalogOscilloEnabled).toBe(1);
    expect(renderState.genUniforms.AnalogOscilloThickness).toBe(0.02);
    expect(renderState.genUniforms.AnalogOscilloGlow).toBe(0.8);
    expect(renderState.genUniforms.AnalogOscilloColor).toBe(2);
  });

  it('feeds live waveform data into oscillo render state when audio input is present', () => {
    const store = createStore(createInitialState());
    const renderGraph = new RenderGraph(store);
    const project = buildProjectWithGenerator('gen-analog-oscillo', {
      thickness: 0.02,
      glow: 0.8,
      color: 2
    });

    store.update((state: any) => {
      state.project = project;
      state.audio.waveform = Float32Array.from({ length: 256 }, (_, index) => Math.sin(index / 12));
      state.audio.rms = 0.42;
      state.audio.peak = 0.73;
    });

    const renderState = renderGraph.buildRenderState(0, 16, { width: 800, height: 600 });
    expect(renderState.oscilloData[1]).not.toBe(0);
    expect(renderState.oscilloData[32]).not.toBe(0);
  });

  it('correctly maps gen-infinite-wormhole parameters', () => {
    const store = createStore(createInitialState());
    const renderGraph = new RenderGraph(store);
    const project = buildProjectWithGenerator('gen-infinite-wormhole', {
      speed: 1.5,
      weave: 0.6,
      iter: 5
    });
    store.update((state: any) => { state.project = project; });

    const renderState = renderGraph.buildRenderState(0, 16, { width: 800, height: 600 });
    expect(renderState.genUniforms.WormholeEnabled).toBe(1);
    expect(renderState.genUniforms.WormholeSpeed).toBe(1.5);
    expect(renderState.genUniforms.WormholeWeave).toBe(0.6);
    expect(renderState.genUniforms.WormholeIter).toBe(5);
  });

  it('correctly maps gen-data-stream parameters', () => {
    const store = createStore(createInitialState());
    const renderGraph = new RenderGraph(store);
    const project = buildProjectWithGenerator('gen-data-stream', {
      speed: 2.0,
      opacity: 0.9
    });
    store.update((state: any) => { state.project = project; });

    const renderState = renderGraph.buildRenderState(0, 16, { width: 800, height: 600 });
    expect(renderState.genUniforms.DataStreamEnabled).toBe(1);
    expect(renderState.genUniforms.DataStreamSpeed).toBe(2.0);
    expect(renderState.genUniforms.DataStreamOpacity).toBe(0.9);
  });

  it('correctly maps gen-caustic-liquid parameters', () => {
    const store = createStore(createInitialState());
    const renderGraph = new RenderGraph(store);
    const project = buildProjectWithGenerator('gen-caustic-liquid', {
      speed: 1.2
    });
    store.update((state: any) => { state.project = project; });

    const renderState = renderGraph.buildRenderState(0, 16, { width: 800, height: 600 });
    expect(renderState.genUniforms.CausticLiquidEnabled).toBe(1);
    expect(renderState.genUniforms.CausticLiquidSpeed).toBe(1.2);
  });

  it('correctly maps gen-shimmer-veil parameters', () => {
    const store = createStore(createInitialState());
    const renderGraph = new RenderGraph(store);
    const project = buildProjectWithGenerator('gen-shimmer-veil', {
      complexity: 12.0
    });
    store.update((state: any) => { state.project = project; });

    const renderState = renderGraph.buildRenderState(0, 16, { width: 800, height: 600 });
    expect(renderState.genUniforms.ShimmerVeilEnabled).toBe(1);
    expect(renderState.genUniforms.ShimmerVeilComplexity).toBe(12.0);
  });

  it('maps imported Milkwave layers into render state', () => {
    const store = createStore(createInitialState());
    const renderGraph = new RenderGraph(store);
    const project = JSON.parse(JSON.stringify(DEFAULT_PROJECT));
    project.activeSceneId = 'scene-1';
    project.scenes[0].layers = [
      {
        id: 'layer-milkwave',
        name: 'Milkwave',
        role: 'atmosphere',
        enabled: true,
        opacity: 0.85,
        blendMode: 'screen',
        transform: { x: 0, y: 0, scale: 1, rotation: 0 },
        params: { opacity: 0.85, enabled: true }
      }
    ];
    store.update((state: any) => { state.project = project; });

    const renderState = renderGraph.buildRenderState(0, 16, { width: 800, height: 600 });
    expect(renderState.genUniforms.MilkwaveEnabled).toBe(1);
    expect(renderState.genUniforms.MilkwaveOpacity).toBe(0.85);
  });

  it('applies MIDI CC overlays to dynamic generator uniforms in RenderGraph', () => {
    const store = createStore(createInitialState());
    const renderGraph = new RenderGraph(store);
    const project = buildProjectWithGenerator('gen-lightning', {
      speed: 1.0,
      color: 0
    });
    project.midiMappings = [
      {
        id: 'midi-lightning-color',
        message: 'cc',
        channel: 1,
        control: 7,
        target: 'gen-lightning.color',
        mode: 'trigger'
      }
    ];
    store.update((state: any) => { state.project = project; });

    expect(renderGraph.handleMidiCC(1, 7, 127)).toBe(true);

    const renderState = renderGraph.buildRenderState(0, 16, { width: 800, height: 600 });
    expect(renderState.genUniforms.LightningColor).toBe(2);
  });

  it('treats imported Milkwave layers as support-role content', async () => {
    const { GENERATOR_SHADER_BLOCKS } = await import('../src/shared/generatorShaderBlocks');
    const block = GENERATOR_SHADER_BLOCKS.find((entry) => entry.id === 'gen-milkwave');
    expect(block?.mainCall).toContain('uRoleWeights.y');
  });
});

describe('Wave 1 — Lights, Beams & Lasers', () => {
  const mapParams = (generatorId: string, params: any) => {
    const store = createStore(createInitialState());
    const renderGraph = new RenderGraph(store);
    const project = buildProjectWithGenerator(generatorId, params);
    store.update((state: any) => { state.project = project; });
    return renderGraph.buildRenderState(0, 16, { width: 800, height: 600 }).genUniforms;
  };

  it('correctly maps gen-laser-fan parameters', () => {
    const u = mapParams('gen-laser-fan', { speed: 2.0, beams: 20, spread: 1.8, intensity: 1.5 });
    expect(u.LaserFanEnabled).toBe(1);
    expect(u.LaserFanSpeed).toBe(2.0);
    expect(u.LaserFanBeams).toBe(20);
    expect(u.LaserFanSpread).toBe(1.8);
    expect(u.LaserFanIntensity).toBe(1.5);
  });

  it('correctly maps gen-beam-array parameters', () => {
    const u = mapParams('gen-beam-array', { heads: 12, sweep: 1.4, speed: 0.6, intensity: 1.2 });
    expect(u.BeamArrayEnabled).toBe(1);
    expect(u.BeamArrayHeads).toBe(12);
    expect(u.BeamArraySweep).toBe(1.4);
    expect(u.BeamArraySpeed).toBe(0.6);
    expect(u.BeamArrayIntensity).toBe(1.2);
  });

  it('correctly maps gen-mirrorball parameters', () => {
    const u = mapParams('gen-mirrorball', { speed: 1.5, facets: 32, glint: 2.0, intensity: 0.9 });
    expect(u.MirrorballEnabled).toBe(1);
    expect(u.MirrorballSpeed).toBe(1.5);
    expect(u.MirrorballFacets).toBe(32);
    expect(u.MirrorballGlint).toBe(2.0);
    expect(u.MirrorballIntensity).toBe(0.9);
  });

  it('correctly maps gen-searchlight parameters', () => {
    const u = mapParams('gen-searchlight', { beams: 6, spread: 1.5, speed: 0.8, intensity: 1.1 });
    expect(u.SearchlightEnabled).toBe(1);
    expect(u.SearchlightBeams).toBe(6);
    expect(u.SearchlightSpread).toBe(1.5);
    expect(u.SearchlightSpeed).toBe(0.8);
    expect(u.SearchlightIntensity).toBe(1.1);
  });

  it('correctly maps gen-gobo-projector parameters', () => {
    const u = mapParams('gen-gobo-projector', { speed: 1.2, pattern: 3, spread: 1.4, intensity: 0.8 });
    expect(u.GoboProjectorEnabled).toBe(1);
    expect(u.GoboProjectorSpeed).toBe(1.2);
    expect(u.GoboProjectorPattern).toBe(3);
    expect(u.GoboProjectorSpread).toBe(1.4);
    expect(u.GoboProjectorIntensity).toBe(0.8);
  });

  it('correctly maps gen-scanner-sweep parameters', () => {
    const u = mapParams('gen-scanner-sweep', { scanners: 5, speed: 1.6, intensity: 1.3 });
    expect(u.ScannerSweepEnabled).toBe(1);
    expect(u.ScannerSweepScanners).toBe(5);
    expect(u.ScannerSweepSpeed).toBe(1.6);
    expect(u.ScannerSweepIntensity).toBe(1.3);
  });

  it('correctly maps gen-led-chase parameters', () => {
    const u = mapParams('gen-led-chase', { speed: 2.5, columns: 32, rows: 16, intensity: 1.0 });
    expect(u.LedChaseEnabled).toBe(1);
    expect(u.LedChaseSpeed).toBe(2.5);
    expect(u.LedChaseColumns).toBe(32);
    expect(u.LedChaseRows).toBe(16);
    expect(u.LedChaseIntensity).toBe(1.0);
  });

  it('correctly maps gen-led-strip parameters', () => {
    const u = mapParams('gen-led-strip', { strips: 8, speed: 2.0, intensity: 1.2 });
    expect(u.LedStripEnabled).toBe(1);
    expect(u.LedStripStrips).toBe(8);
    expect(u.LedStripSpeed).toBe(2.0);
    expect(u.LedStripIntensity).toBe(1.2);
  });

  it('correctly maps gen-led-matrix parameters', () => {
    const u = mapParams('gen-led-matrix', { speed: 1.5, density: 36, intensity: 0.9 });
    expect(u.LedMatrixEnabled).toBe(1);
    expect(u.LedMatrixSpeed).toBe(1.5);
    expect(u.LedMatrixDensity).toBe(36);
    expect(u.LedMatrixIntensity).toBe(0.9);
  });

  it('correctly maps gen-spotlight-circle parameters', () => {
    const u = mapParams('gen-spotlight-circle', { size: 0.6, focus: 1.4, speed: 0.9, intensity: 1.2 });
    expect(u.SpotlightCircleEnabled).toBe(1);
    expect(u.SpotlightCircleSize).toBe(0.6);
    expect(u.SpotlightCircleFocus).toBe(1.4);
    expect(u.SpotlightCircleSpeed).toBe(0.9);
    expect(u.SpotlightCircleIntensity).toBe(1.2);
  });

  it('correctly maps gen-blinder-wash parameters', () => {
    const u = mapParams('gen-blinder-wash', { banks: 6, sensitivity: 1.5, intensity: 0.9 });
    expect(u.BlinderWashEnabled).toBe(1);
    expect(u.BlinderWashBanks).toBe(6);
    expect(u.BlinderWashSensitivity).toBe(1.5);
    expect(u.BlinderWashIntensity).toBe(0.9);
  });

  it('correctly maps gen-strobe-curtain parameters', () => {
    const u = mapParams('gen-strobe-curtain', { rate: 2.2, width: 0.2, intensity: 0.6 });
    expect(u.StrobeCurtainEnabled).toBe(1);
    expect(u.StrobeCurtainRate).toBe(2.2);
    expect(u.StrobeCurtainWidth).toBe(0.2);
    expect(u.StrobeCurtainIntensity).toBe(0.6);
  });

  it('correctly maps gen-laser-tunnel parameters', () => {
    const u = mapParams('gen-laser-tunnel', { speed: 1.4, rings: 14, sectors: 8, intensity: 1.1 });
    expect(u.LaserTunnelEnabled).toBe(1);
    expect(u.LaserTunnelSpeed).toBe(1.4);
    expect(u.LaserTunnelRings).toBe(14);
    expect(u.LaserTunnelSectors).toBe(8);
    expect(u.LaserTunnelIntensity).toBe(1.1);
  });

  it('correctly maps gen-drop-shockwave parameters', () => {
    const u = mapParams('gen-drop-shockwave', { rate: 2.0, rings: 4, debris: 1.5, intensity: 1.2 });
    expect(u.DropShockwaveEnabled).toBe(1);
    expect(u.DropShockwaveRate).toBe(2.0);
    expect(u.DropShockwaveRings).toBe(4);
    expect(u.DropShockwaveDebris).toBe(1.5);
    expect(u.DropShockwaveIntensity).toBe(1.2);
  });

  it('correctly maps gen-beat-ring parameters', () => {
    const u = mapParams('gen-beat-ring', { rings: 5, speed: 1.8, intensity: 0.9 });
    expect(u.BeatRingEnabled).toBe(1);
    expect(u.BeatRingRings).toBe(5);
    expect(u.BeatRingSpeed).toBe(1.8);
    expect(u.BeatRingIntensity).toBe(0.9);
  });

  it('correctly maps gen-riser parameters', () => {
    const u = mapParams('gen-riser', { cycle: 12, streaks: 48, intensity: 1.0 });
    expect(u.RiserEnabled).toBe(1);
    expect(u.RiserCycle).toBe(12);
    expect(u.RiserStreaks).toBe(48);
    expect(u.RiserIntensity).toBe(1.0);
  });

  it('correctly maps gen-confetti-cannon parameters', () => {
    const u = mapParams('gen-confetti-cannon', { bursts: 1.5, pieces: 64, spread: 1.2, intensity: 1.1 });
    expect(u.ConfettiCannonEnabled).toBe(1);
    expect(u.ConfettiCannonBursts).toBe(1.5);
    expect(u.ConfettiCannonPieces).toBe(64);
    expect(u.ConfettiCannonSpread).toBe(1.2);
    expect(u.ConfettiCannonIntensity).toBe(1.1);
  });

  it('correctly maps gen-pyro-finale parameters', () => {
    const u = mapParams('gen-pyro-finale', { rate: 3, height: 1.2, intensity: 1.3 });
    expect(u.PyroFinaleEnabled).toBe(1);
    expect(u.PyroFinaleRate).toBe(3);
    expect(u.PyroFinaleHeight).toBe(1.2);
    expect(u.PyroFinaleIntensity).toBe(1.3);
  });

  it('correctly maps gen-countdown parameters', () => {
    const u = mapParams('gen-countdown', { rate: 1, size: 0.7, intensity: 1.1 });
    expect(u.CountdownEnabled).toBe(1);
    expect(u.CountdownRate).toBe(1);
    expect(u.CountdownSize).toBe(0.7);
    expect(u.CountdownIntensity).toBe(1.1);
  });

  it('correctly maps gen-co2-jet parameters', () => {
    const u = mapParams('gen-co2-jet', { jets: 4, wind: 1.2, intensity: 0.9 });
    expect(u.Co2JetEnabled).toBe(1);
    expect(u.Co2JetJets).toBe(4);
    expect(u.Co2JetWind).toBe(1.2);
    expect(u.Co2JetIntensity).toBe(0.9);
  });

  it('correctly maps gen-hands-up parameters', () => {
    const u = mapParams('gen-hands-up', { density: 32, sway: 0.7, intensity: 1.0 });
    expect(u.HandsUpEnabled).toBe(1);
    expect(u.HandsUpDensity).toBe(32);
    expect(u.HandsUpSway).toBe(0.7);
    expect(u.HandsUpIntensity).toBe(1.0);
  });

  it('correctly maps gen-crowd-wave parameters', () => {
    const u = mapParams('gen-crowd-wave', { rows: 6, speed: 1.5, intensity: 0.8 });
    expect(u.CrowdWaveEnabled).toBe(1);
    expect(u.CrowdWaveRows).toBe(6);
    expect(u.CrowdWaveSpeed).toBe(1.5);
    expect(u.CrowdWaveIntensity).toBe(0.8);
  });

  it('correctly maps gen-singalong parameters', () => {
    const u = mapParams('gen-singalong', { bars: 4, rate: 2, intensity: 1.2 });
    expect(u.SingalongEnabled).toBe(1);
    expect(u.SingalongBars).toBe(4);
    expect(u.SingalongRate).toBe(2);
    expect(u.SingalongIntensity).toBe(1.2);
  });

  it('correctly maps gen-flame-wall parameters', () => {
    const u = mapParams('gen-flame-wall', { height: 0.7, turbulence: 1.5, intensity: 1.1 });
    expect(u.FlameWallEnabled).toBe(1);
    expect(u.FlameWallHeight).toBe(0.7);
    expect(u.FlameWallTurbulence).toBe(1.5);
    expect(u.FlameWallIntensity).toBe(1.1);
  });

  it('correctly maps gen-ember-storm parameters', () => {
    const u = mapParams('gen-ember-storm', { density: 96, speed: 1.6, intensity: 0.9 });
    expect(u.EmberStormEnabled).toBe(1);
    expect(u.EmberStormDensity).toBe(96);
    expect(u.EmberStormSpeed).toBe(1.6);
    expect(u.EmberStormIntensity).toBe(0.9);
  });

  it('correctly maps gen-fire-rain parameters', () => {
    const u = mapParams('gen-fire-rain', { density: 64, speed: 1.8, intensity: 1.0 });
    expect(u.FireRainEnabled).toBe(1);
    expect(u.FireRainDensity).toBe(64);
    expect(u.FireRainSpeed).toBe(1.8);
    expect(u.FireRainIntensity).toBe(1.0);
  });

  it('correctly maps gen-ash-fall parameters', () => {
    const u = mapParams('gen-ash-fall', { density: 64, wind: 0.8, intensity: 1.0 });
    expect(u.AshFallEnabled).toBe(1);
    expect(u.AshFallDensity).toBe(64);
    expect(u.AshFallWind).toBe(0.8);
    expect(u.AshFallIntensity).toBe(1.0);
  });

  it('correctly maps gen-fog-bank parameters', () => {
    const u = mapParams('gen-fog-bank', { layers: 5, speed: 0.4, density: 1.4 });
    expect(u.FogBankEnabled).toBe(1);
    expect(u.FogBankLayers).toBe(5);
    expect(u.FogBankSpeed).toBe(0.4);
    expect(u.FogBankDensity).toBe(1.4);
  });

  it('correctly maps gen-smoke-beams parameters', () => {
    const u = mapParams('gen-smoke-beams', { beams: 8, haze: 1.3, intensity: 1.0 });
    expect(u.SmokeBeamsEnabled).toBe(1);
    expect(u.SmokeBeamsBeams).toBe(8);
    expect(u.SmokeBeamsHaze).toBe(1.3);
    expect(u.SmokeBeamsIntensity).toBe(1.0);
  });

  it('correctly maps gen-rain-storm parameters', () => {
    const u = mapParams('gen-rain-storm', { density: 80, wind: 1.0, lightning: 1.2, intensity: 0.9 });
    expect(u.RainStormEnabled).toBe(1);
    expect(u.RainStormDensity).toBe(80);
    expect(u.RainStormWind).toBe(1.0);
    expect(u.RainStormLightning).toBe(1.2);
    expect(u.RainStormIntensity).toBe(0.9);
  });

  it('correctly maps gen-truss-lights parameters', () => {
    const u = mapParams('gen-truss-lights', { trusses: 3, fixtures: 12, intensity: 1.1 });
    expect(u.TrussLightsEnabled).toBe(1);
    expect(u.TrussLightsTrusses).toBe(3);
    expect(u.TrussLightsFixtures).toBe(12);
    expect(u.TrussLightsIntensity).toBe(1.1);
  });

  it('correctly maps gen-amp-stack parameters', () => {
    const u = mapParams('gen-amp-stack', { stacks: 6, glow: 1.4, intensity: 1.0 });
    expect(u.AmpStackEnabled).toBe(1);
    expect(u.AmpStackStacks).toBe(6);
    expect(u.AmpStackGlow).toBe(1.4);
    expect(u.AmpStackIntensity).toBe(1.0);
  });

  it('correctly maps gen-color-wash parameters', () => {
    const u = mapParams('gen-color-wash', { hue: 0.3, breathe: 1.0, intensity: 0.8 });
    expect(u.ColorWashEnabled).toBe(1);
    expect(u.ColorWashHue).toBe(0.3);
    expect(u.ColorWashBreathe).toBe(1.0);
    expect(u.ColorWashIntensity).toBe(0.8);
  });

  it('correctly maps gen-burning-skull parameters', () => {
    const u = mapParams('gen-burning-skull', { scale: 0.75, fire: 1.5, intensity: 1.1 });
    expect(u.BurningSkullEnabled).toBe(1);
    expect(u.BurningSkullScale).toBe(0.75);
    expect(u.BurningSkullFire).toBe(1.5);
    expect(u.BurningSkullIntensity).toBe(1.1);
  });

  it('correctly maps gen-lightning-storm parameters', () => {
    const u = mapParams('gen-lightning-storm', { rate: 1.2, bolts: 4, intensity: 1.0 });
    expect(u.LightningStormEnabled).toBe(1);
    expect(u.LightningStormRate).toBe(1.2);
    expect(u.LightningStormBolts).toBe(4);
    expect(u.LightningStormIntensity).toBe(1.0);
  });
});
