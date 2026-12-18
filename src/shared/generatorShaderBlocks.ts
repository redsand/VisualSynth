export interface GeneratorShaderBlock {
  /** Generator ID matching an entry in GENERATORS from generatorLibrary.ts */
  id: string;
  /** GLSL uniform declarations for this generator */
  uniforms: string;
  /** Complete GLSL function definition(s) for this generator */
  functions: string;
  /** Single conditional call line for main(), e.g. "  if (uXxxEnabled > 0.5) color += generatorName(...);\\n" */
  mainCall: string;
}

/**
 * Registry of generator shader blocks extracted from glRenderer.ts
 * Each block contains the uniforms, functions, and main call for a single generator.
 */
export const GENERATOR_SHADER_BLOCKS: GeneratorShaderBlock[] = [
  // Layer Generators
  {
    id: 'layer-plasma',
    uniforms: `uniform float uPlasmaEnabled;
uniform float uPlasmaOpacity;
uniform float uPlasmaSpeed;
uniform float uPlasmaScale;
uniform float uPlasmaComplexity;
uniform float uPlasmaAudioReact;
uniform float uPlasmaAssetEnabled;
uniform sampler2D uPlasmaAsset;
uniform float uPlasmaAssetBlend;
uniform float uPlasmaAssetAudioReact;
`,
    functions: `float plasmaDefault(vec2 uv, float t) {
  float v = 0.0;
  vec2 p = uv * uPlasmaScale;
  float audio = (uRms * 0.5 + uPeak * 0.5) * uPlasmaAudioReact;

  // Two complexity conventions exist in saved projects: legacy octave counts
  // (1..9) and the normalized registry range (0..1). Values below 1 used to
  // break the first-octave guard immediately and render a flat color with no
  // movement — normalize both to an octave count of 1..9.
  float cx = uPlasmaComplexity;
  float octaves = (cx <= 1.0)
      ? (1.0 + clamp(cx, 0.0, 1.0) * 8.0)
      : clamp(cx, 1.0, 9.0);

  for (float i = 1.0; i < 9.0; i += 1.0) {
      if (i > octaves) break;
      v += sin(p.x * i + t * uPlasmaSpeed * (1.0 + i * 0.1) + audio * i);
      v += sin(p.y * i - t * uPlasmaSpeed * (1.1 + i * 0.15) + audio * 0.5);
      p += vec2(sin(t * 0.1), cos(t * 0.1)) * 0.5;
  }

  return v / octaves * 0.5 + 0.5;
}

vec3 samplePlasma(vec2 uv, float t) {
#ifdef HAS_CUSTOM_PLASMA
  return customPlasma(uv, t);
#else
  float p = plasmaDefault(uv, t);
  return getPaletteColor(p);
#endif
}
`,
    mainCall: `  if (uPlasmaEnabled > 0.5) {
    vec3 plasmaColor = samplePlasma(effectUv, uTime);
    applyScopedFx(plasmaColor, effectUv, ulayer_layer_plasma_0_bloom, ulayer_layer_plasma_0_chroma, ulayer_layer_plasma_0_blur, ulayer_layer_plasma_0_posterize);
    color += plasmaColor * uPlasmaOpacity;
  }
  if (uPlasmaAssetEnabled > 0.5) {
    vec2 assetUv = effectUv;
    float audioMod = 1.0 + (uRms * 0.3 + uPeak * 0.5) * uPlasmaAssetAudioReact;
    vec2 centeredAssetUv = (assetUv - 0.5) / audioMod + 0.5;
    centeredAssetUv = clamp(centeredAssetUv, 0.0, 1.0);
    vec4 assetSample = texture(uPlasmaAsset, centeredAssetUv);
    vec3 assetColor = assetSample.rgb * (0.85 + audioMod * 0.15);
    float alpha = assetSample.a * clamp(uPlasmaOpacity, 0.0, 1.0);
    color = applyBlendMode(color, assetColor, uPlasmaAssetBlend, alpha);
  }
`
  },

  {
    id: 'layer-spectrum',
    uniforms: `uniform float uSpectrumEnabled;
uniform float uSpectrumOpacity;
uniform float uSpectrumAssetEnabled;
uniform sampler2D uSpectrumAsset;
uniform float uSpectrumAssetBlend;
uniform float uSpectrumAssetAudioReact;
`,
    functions: ``, // Spectrum uses direct uniform array sampling, no functions needed
    mainCall: `  if (uSpectrumEnabled > 0.5) {
    float band = floor(effectUv.x * 64.0);
    int index = int(clamp(band, 0.0, 63.0));
    float amp = uSpectrum[index];
    float trail = uTrailSpectrum[index];
    float bar = step(effectUv.y, amp);
    float trailBar = step(effectUv.y, trail);
    vec3 specColor = getPaletteColor(amp) * bar * 0.8;
    applyScopedFx(specColor, effectUv, ulayer_layer_spectrum_0_bloom, ulayer_layer_spectrum_0_chroma, ulayer_layer_spectrum_0_blur, ulayer_layer_spectrum_0_posterize);
    color += specColor * uSpectrumOpacity;
    if (uPersistence > 0.01) { color += getPaletteColor(trail) * trailBar * 0.5 * uPersistence; }
  }
  if (uSpectrumAssetEnabled > 0.5) {
    vec2 assetUv = effectUv;
    float band = floor(assetUv.x * 64.0);
    int specIndex = int(clamp(band, 0.0, 63.0));
    float specVal = uSpectrum[specIndex];
    float audioMod = 1.0 + (specVal * 0.4 + uRms * 0.3) * uSpectrumAssetAudioReact;
    vec2 centeredAssetUv = (assetUv - 0.5) / audioMod + 0.5;
    centeredAssetUv = clamp(centeredAssetUv, 0.0, 1.0);
    vec4 assetSample = texture(uSpectrumAsset, centeredAssetUv);
    vec3 assetColor = assetSample.rgb * (0.8 + audioMod * 0.2);
    float alpha = assetSample.a * clamp(uSpectrumOpacity, 0.0, 1.0);
    color = applyBlendMode(color, assetColor, uSpectrumAssetBlend, alpha);
  }
`
  },

  // Additional Layer Generators
  {
    id: 'layer-origami',
    uniforms: `uniform float uOrigamiEnabled;
uniform float uOrigamiOpacity;
uniform float uOrigamiSpeed;
uniform float uOrigamiFoldState;
uniform float uOrigamiFoldSharpness;
`,
    functions: ``,
    mainCall: `  if (uOrigamiEnabled > 0.5) {
    vec2 centered = effectUv * 2.0 - 1.0;
    float sharp = mix(0.12, 0.02, clamp(uOrigamiFoldSharpness, 0.0, 1.0));
    float foldPhase = uOrigamiFoldState * 6.28318;
    float foldField = abs(sin((centered.x * 0.9 + centered.y * 0.4) * mix(2.5, 7.5, low) + uTime * 0.35 * uOrigamiSpeed + foldPhase));
    float crease = (1.0 - smoothstep(0.0, sharp, foldField));
    vec3 creaseCol = getPaletteColor(0.9) * (0.5 + high * 0.5);
    applyScopedFx(creaseCol, effectUv, ulayer_layer_origami_0_bloom, ulayer_layer_origami_0_chroma, ulayer_layer_origami_0_blur, ulayer_layer_origami_0_posterize);
    color += creaseCol * crease * uOrigamiOpacity;
  }
`,
  },

  {
    id: 'layer-glyph',
    uniforms: `uniform float uGlyphEnabled;
uniform float uGlyphOpacity;
uniform float uGlyphSpeed;
uniform float uGlyphMode;
uniform float uGlyphSeed;
`,
    functions: `float glyphShape(vec2 p, float seed, float band, float complexity) {
  float s = fract(seed * 0.1234);
  float t = floor(s * 6.0);
  float r = 0.3 * complexity;
  if (t < 1.0) return sdCircle(p, r);
  if (t < 2.0) return sdBox(p, vec2(r));
  if (t < 3.0) return sdEquilateralTriangle(p, r);
  if (t < 4.0) return sdRing(p, r, 0.06);
  if (t < 5.0) return sdStar(p, r, 5, 2.0);
  return sdHexagon(p, r * 0.8);
}`,
    mainCall: `  if (uGlyphEnabled > 0.5) {
    vec2 grid = vec2(18.0, 10.0);
    vec2 cell = floor(effectUv * grid);
    vec2 local = fract(effectUv * grid) - 0.5;
    float cellId = cell.x + cell.y * grid.x;
    float band = floor((cell.x / grid.x) * 8.0);
    int bandIndex = int(clamp(band, 0.0, 7.0));
    float bandVal = uSpectrum[bandIndex * 8];
    float complexity = clamp(0.3 + bandVal * 0.8 + uGlyphBeat * 0.4, 0.0, 1.0);
    float seed = uGlyphSeed + cellId * 0.37 + band * 2.1 + floor(uGlyphBeat * 4.0) * 7.0;
    if (uGlyphMode < 0.5) { local.y += (mod(cell.x, 3.0) - 1.0) * (0.08 + bandVal * 0.12); }
    else if (uGlyphMode < 1.5) { local = rotate2d(local, uTime * 0.15 * uGlyphSpeed + cellId * 0.12); }
    else if (uGlyphMode < 2.5) { local += normalize(local + 0.0001) * (uGlyphBeat * 0.35 + bandVal * 0.12); }
    else { local.x += sin(uTime * 0.2 * uGlyphSpeed + cell.y * 0.6) * 0.2; local.y += (cell.x / grid.x - 0.5) * 0.12; }
    if (uGlyphMode > 2.5) { local.y += (mod(cell.y, 4.0) - 1.5) * 0.06; local.x += sin(uTime * 0.2 * uGlyphSpeed + cell.y * 0.8) * 0.06; }
    float dist = glyphShape(local, seed, band, complexity);
    float stroke = (1.0 - smoothstep(0.0, 0.04, dist));
    vec3 glyphColor = getPaletteColor(fract(float(bandIndex) * 0.15 + uTime * 0.05));
    glyphColor *= 0.55 + complexity * 0.75;
    applyScopedFx(glyphColor, effectUv, ulayer_layer_glyph_0_bloom, ulayer_layer_glyph_0_chroma, ulayer_layer_glyph_0_blur, ulayer_layer_glyph_0_posterize);
    color += glyphColor * stroke * uGlyphOpacity;
  }
`,
  },

  {
    id: 'layer-crystal',
    uniforms: `uniform float uCrystalEnabled;
uniform float uCrystalOpacity;
uniform float uCrystalSpeed;
uniform float uCrystalScale;
uniform float uCrystalMode;
uniform float uCrystalBrittleness;
`,
    functions: `float crystalField(vec2 p, float t, float scale) {
  vec2 q = p * scale;
  vec2 cell = floor(q);
  vec2 f = fract(q);
  float minDist = 1.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 n = vec2(float(dx), float(dy));
      vec2 cellPos = n + hash22(cell + n + floor(vec2(t)));
      minDist = min(minDist, length(f - cellPos + n));
    }
  }
  return minDist;
}`,
    mainCall: `  if (uCrystalEnabled > 0.5) {
    vec2 centered = effectUv * 2.0 - 1.0;
    float alignment = smoothstep(0.2, 0.7, uRms);
    float bassStability = clamp(low * 1.4, 0.0, 1.0);
    float timeScale = uCrystalSpeed > 0.01 ? uCrystalSpeed : 1.0;
    float cell = crystalField(centered, uTime * 0.02 * timeScale + uCrystalMode * 2.0, mix(4.0, 10.0, bassStability) * (uCrystalScale > 0.01 ? uCrystalScale : 1.0));
    float shard = (1.0 - smoothstep(0.02, 0.22, cell));
    float growth = mix(0.35, 0.9, alignment) + mid * 0.2;
    vec3 base = getPaletteColor(0.1), core = getPaletteColor(0.5), caustic = getPaletteColor(0.9);
    vec3 crystal = mix(base, core, (1.0 - cell) * (0.6 + bassStability * 0.6));
    crystal += caustic * (1.0 - smoothstep(0.0, 0.1, cell - high * 0.05)) * clamp(uPeak - uRms, 0.0, 1.0) * (0.6 + high);
    crystal *= growth + (uCrystalMode < 0.5 ? 0.15 : uCrystalMode < 1.5 ? 0.35 : uCrystalMode < 2.5 ? 0.7 : 0.05);
    crystal *= 0.4 + (1.0 - clamp(uCrystalBrittleness, 0.0, 1.0)) * 0.6;
    applyScopedFx(crystal, effectUv, ulayer_layer_crystal_0_bloom, ulayer_layer_crystal_0_chroma, ulayer_layer_crystal_0_blur, ulayer_layer_crystal_0_posterize);
    color += crystal * shard * uCrystalOpacity;
  }
`,
  },

  {
    id: 'layer-inkflow',
    uniforms: `uniform float uInkEnabled;
uniform float uInkOpacity;
uniform float uInkSpeed;
uniform float uInkScale;
uniform float uInkPressure;
uniform float uInkLifespan;
uniform float uInkBrush;
`,
    functions: ``,
    mainCall: `  if (uInkEnabled > 0.5) {
    vec2 centered = effectUv * 2.0 - 1.0;
    float flowScale = mix(1.5, 4.0, uRms) * uInkScale;
    vec2 flow = vec2(sin(centered.y * flowScale + uTime * 0.4 * uInkSpeed + uPeak * 1.2), cos(centered.x * flowScale - uTime * 0.35 * uInkSpeed + uRms));
    flow += vec2(-centered.y, centered.x) * (0.25 + uPeak * 0.5);
    if (uGlyphBeat > 0.1) flow = vec2(flow.y, -flow.x);
    vec2 inkUv = effectUv + flow * 0.08;
    float stroke = (1.0 - smoothstep(0.0, 0.6, abs(sin((inkUv.x + inkUv.y) * 18.0 * uInkScale + uTime * 0.6 * uInkSpeed)))) * (0.4 + uInkPressure * 0.8);
    vec3 inkColor = getPaletteColor(uInkBrush < 0.5 ? 0.1 : uInkBrush < 1.5 ? 0.4 : 0.7);
    if (uInkBrush > 0.5 && uInkBrush < 1.5) stroke *= 0.6 + abs(sin(inkUv.x * 12.0 + uTime * 0.4 * uInkSpeed)) * 0.6;
    applyScopedFx(inkColor, effectUv, ulayer_layer_inkflow_0_bloom, ulayer_layer_inkflow_0_chroma, ulayer_layer_inkflow_0_blur, ulayer_layer_inkflow_0_posterize);
    color += inkColor * stroke * mix(0.3, 0.9, uInkLifespan) * uInkOpacity;
  }
`,
  },

  {
    id: 'layer-topo',
    uniforms: `uniform float uTopoEnabled;
uniform float uTopoOpacity;
uniform float uTopoScale;
uniform float uTopoElevation;
uniform float uTopoTravel;
uniform float uTopoPlate;
uniform float uTopoQuake;
uniform float uTopoSlide;
`,
    functions: ``,
    mainCall: `  if (uTopoEnabled > 0.5) {
    vec2 centered = (effectUv * 2.0 - 1.0) * (2.0 - clamp(uTopoScale, 0.1, 1.9));
    float travel = uTopoTravel + uTopoPlate * 0.4;
    vec2 flow = centered + vec2(travel * 0.4, travel * 0.2);
    float elevation = (low * 0.6 + mid * 0.3 + high * 0.1) * uTopoElevation;
    float terrain = (abs(sin(flow.x * 2.4 + travel) + cos(flow.y * 2.2 - travel)) * 0.35) * (0.6 + elevation) + elevation * 0.6;
    terrain += uTopoQuake * 0.6 * sin(flow.x * 6.0 + uTime * 1.4);
    terrain -= uTopoSlide * 0.5 * smoothstep(0.2, 0.9, terrain);
    float mask = (1.0 - smoothstep(0.02, 0.12, abs(sin(terrain * mix(6.0, 18.0, high))) * mix(0.2, 1.0, mid)));
    vec3 topoColor = getPaletteColor(mix(0.25, 0.6, clamp(terrain, 0.0, 1.0)));
    applyScopedFx(topoColor, effectUv, ulayer_layer_topo_0_bloom, ulayer_layer_topo_0_chroma, ulayer_layer_topo_0_blur, ulayer_layer_topo_0_posterize);
    color += topoColor * mask * uTopoOpacity;
  }
`,
  },

  {
    id: 'layer-weather',
    uniforms: `uniform float uWeatherEnabled;
uniform float uWeatherOpacity;
uniform float uWeatherSpeed;
uniform float uWeatherMode;
uniform float uWeatherIntensity;
`,
    functions: ``,
    mainCall: `  if (uWeatherEnabled > 0.5) {
    vec2 centered = effectUv * 2.0 - 1.0;
    float pressure = low * 1.2 + uWeatherIntensity * 0.4;
    vec2 flow = vec2(sin(centered.y * 1.6 + uTime * 0.2 * uWeatherSpeed), cos(centered.x * 1.4 - uTime * 0.18 * uWeatherSpeed));
    flow += vec2(-centered.y, centered.x) * (0.2 + (uWeatherMode > 2.5 ? 1.0 : 0.0) * 0.6) * (0.4 + pressure);
    vec2 wUv = effectUv + flow * (0.08 + mid * 1.1 * 0.15);
    float cloud = smoothstep(0.1, 0.7, (sin(wUv.x * 3.2 + uTime * 0.1 * uWeatherSpeed) + cos(wUv.y * 2.6 - uTime * 0.08 * uWeatherSpeed)) * 0.35 + pressure);
    vec3 cCol = getPaletteColor(mix(0.55, 0.75, cloud));
    if (uWeatherMode < 0.5) cCol = getPaletteColor(0.6);
    else if (uWeatherMode < 2.5) cCol = getPaletteColor(0.7);
    float pHigh = high * 1.2 + uWeatherIntensity * 0.2;
    float rain = (1.0 - smoothstep(0.0, 0.6, abs(sin((wUv.x + uTime * 0.4 * uWeatherSpeed) * 30.0)) * pHigh)) * (uWeatherMode < 0.5 || uWeatherMode > 2.5 ? 1.0 : 0.0);
    float snow = (1.0 - smoothstep(0.0, 0.65, abs(sin((wUv.y - uTime * 0.2 * uWeatherSpeed) * 18.0)) * pHigh)) * (uWeatherMode > 0.5 && uWeatherMode < 1.5 ? 1.0 : 0.0);
    vec3 weatherColor = (cCol * cloud + getPaletteColor(0.35) * rain + getPaletteColor(0.85) * snow + getPaletteColor(0.95) * 1.15 * smoothstep(0.9, 1.0, pHigh) * (uWeatherMode < 0.5 ? 1.0 : 0.0) * uGlyphBeat) * (0.5 + uWeatherIntensity * 0.6);
    applyScopedFx(weatherColor, effectUv, ulayer_layer_weather_0_bloom, ulayer_layer_weather_0_chroma, ulayer_layer_weather_0_blur, ulayer_layer_weather_0_posterize);
    color += weatherColor * uWeatherOpacity;
  }
`,
  },

  {
    id: 'layer-portal',
    uniforms: `uniform float uPortalEnabled;
uniform float uPortalOpacity;
uniform float uPortalStyle;
uniform float uPortalShift;
uniform vec2 uPortalPos[4];
uniform float uPortalRadius[4];
uniform float uPortalActive[4];
`,
    functions: ``,
    mainCall: `  if (uPortalEnabled > 0.5) {
    vec2 centered = effectUv * 2.0 - 1.0;
    vec2 warp = vec2(0.0); float ringGlow = 0.0;
    float style = clamp(uPortalStyle, 0.0, 2.0);
    float ringWidth = mix(0.02, 0.05, step(0.5, style));
    ringWidth = mix(ringWidth, 0.08, step(1.5, style));
    for (int i = 0; i < 4; i += 1) {
      if (uPortalActive[i] < 0.5) continue;
      vec2 delta = centered - uPortalPos[i]; float dist = length(delta), rad = uPortalRadius[i];
      ringGlow += smoothstep(rad + ringWidth, rad, dist) * smoothstep(rad - ringWidth, rad - ringWidth * 2.5, dist);
      warp += normalize(delta + 0.0001) * (rad - dist) * mix(0.06, 0.12, step(1.5, style));
    }
    effectUv = clamp(effectUv + warp * mix(0.45, 0.6, step(0.5, style)), 0.0, 1.0);
    vec3 baseCol = getPaletteColor(0.3);
    if (style > 0.5 && style < 1.5) baseCol = getPaletteColor(0.6);
    if (style >= 1.5) baseCol = getPaletteColor(0.85);
    vec3 portalColor = (baseCol + getPaletteColor(0.15) * 0.5 * uPortalShift) * ringGlow;
    applyScopedFx(portalColor, effectUv, ulayer_layer_portal_0_bloom, ulayer_layer_portal_0_chroma, ulayer_layer_portal_0_blur, ulayer_layer_portal_0_posterize);
    color += portalColor * uPortalOpacity;
  }
`,
  },

  {
    id: 'layer-media',
    uniforms: `uniform float uMediaEnabled;
uniform float uMediaOpacity;
uniform float uMediaAssetEnabled;
uniform sampler2D uMediaAsset;
uniform float uMediaAssetBlend;
uniform float uMediaAssetAudioReact;
uniform float uMediaBurstActive[8];
uniform vec2 uMediaBurstPos[8];
uniform float uMediaBurstRadius[8];
uniform float uMediaBurstType[8];
`,
    functions: ``,
    mainCall: `  if (uMediaEnabled > 0.5 && uMediaAssetEnabled > 0.5) {
    vec2 assetUv = effectUv;
    float audioMod = 1.0 + (uRms * 0.3 + uPeak * 0.5) * uMediaAssetAudioReact;
    vec2 centeredAssetUv = (assetUv - 0.5) / audioMod + 0.5;
    centeredAssetUv = clamp(centeredAssetUv, 0.0, 1.0);
    vec4 assetSample = texture(uMediaAsset, centeredAssetUv);
    vec3 assetColor = assetSample.rgb * (0.85 + audioMod * 0.15);
    applyScopedFx(assetColor, effectUv, ulayer_layer_media_0_bloom, ulayer_layer_media_0_chroma, ulayer_layer_media_0_blur, ulayer_layer_media_0_posterize);
    float alpha = assetSample.a * clamp(uMediaOpacity, 0.0, 1.0);
    color = applyBlendMode(color, assetColor, uMediaAssetBlend, alpha);
  }
  if (uMediaEnabled > 0.5) {
      for (float i = 0.0; i < 8.0; i += 1.0) {
        float activeAmt = uMediaBurstActive[int(i)];
        if (activeAmt <= 0.01) continue;
        vec2 delta = effectUv - uMediaBurstPos[int(i)];
        float r = uMediaBurstRadius[int(i)];
        float ring = smoothstep(r, r * 0.7, length(delta)) * smoothstep(r * 0.3, r * 0.6, length(delta));
        vec3 burstColor = vec3(1.0, 0.9, 0.8) * ring * activeAmt;
        applyScopedFx(burstColor, effectUv, ulayer_layer_media_0_bloom, ulayer_layer_media_0_chroma, ulayer_layer_media_0_blur, ulayer_layer_media_0_posterize);
        color += burstColor * uMediaOpacity;
      }
  }
`,
  },

  {
    id: 'gen-asset-vortex',
    uniforms: `uniform float uAssetVortexEnabled;
uniform float uAssetVortexOpacity;
uniform sampler2D uAssetVortexAsset;
uniform float uAssetVortexStrength;
uniform float uAssetVortexSpeed;
`,
    functions: `vec2 vortexWarp(vec2 uv, float t, float strength) {
  vec2 centered = uv - 0.5;
  float dist = length(centered);
  float angle = atan(centered.y, centered.x);
  float twist = strength * (1.0 - dist) * sin(t * 2.0 + dist * 10.0);
  angle += twist;
  float pull = 1.0 - dist * strength * 0.3;
  return 0.5 + vec2(cos(angle), sin(angle)) * dist * pull;
}`,
    mainCall: `  if (uAssetVortexEnabled > 0.5) {
    vec2 warpedUv = vortexWarp(effectUv, uTime * uAssetVortexSpeed, uAssetVortexStrength + uPeak * 2.0);
    warpedUv = clamp(warpedUv, 0.0, 1.0);
    vec4 tex = texture(uAssetVortexAsset, warpedUv);
    color = applyBlendMode(color, tex.rgb, 3.0, tex.a * uAssetVortexOpacity);
  }
`,
  },

  {
    id: 'gen-asset-slices',
    uniforms: `uniform float uAssetSlicesEnabled;
uniform float uAssetSlicesOpacity;
uniform sampler2D uAssetSlicesAsset;
uniform float uAssetSlicesCount;
uniform float uAssetSlicesShift;
`,
    functions: ``, 
    mainCall: `  if (uAssetSlicesEnabled > 0.5) {
    float slices = max(8.0, uAssetSlicesCount);
    float sliceY = floor(effectUv.y * slices) / slices;
    int band = int(sliceY * 64.0) % 64;
    float amp = uSpectrum[band];
    float shift = amp * uAssetSlicesShift;
    vec2 slicedUv = vec2(fract(effectUv.x + shift), effectUv.y);
    vec4 tex = texture(uAssetSlicesAsset, slicedUv);
    color = applyBlendMode(color, tex.rgb, 1.0, tex.a * uAssetSlicesOpacity);
  }
`,
  },

  {
    id: 'gen-asset-polar',
    uniforms: `uniform float uAssetPolarEnabled;
uniform float uAssetPolarOpacity;
uniform sampler2D uAssetPolarAsset;
uniform float uAssetPolarRadius;
uniform float uAssetPolarTwist;
`,
    functions: `vec2 polarCoords(vec2 uv, float radius, float twist) {
  vec2 centered = uv - 0.5;
  float r = length(centered) / radius;
  float theta = atan(centered.y, centered.x) + twist * r;
  return vec2(theta / 6.28318 + 0.5, r);
}`,
    mainCall: `  if (uAssetPolarEnabled > 0.5) {
    vec2 polarUv = polarCoords(effectUv, uAssetPolarRadius + uRms * 0.2, uAssetPolarTwist + uTime * 0.1);
    vec4 tex = texture(uAssetPolarAsset, clamp(polarUv, 0.0, 1.0));
    color = applyBlendMode(color, tex.rgb, 3.0, tex.a * uAssetPolarOpacity);
  }
`,
  },

  {
    id: 'gen-asset-mosaic',
    uniforms: `uniform float uAssetMosaicEnabled;
uniform float uAssetMosaicOpacity;
uniform sampler2D uAssetMosaicAsset;
uniform float uAssetMosaicTiles;
uniform float uAssetMosaicFlip;
`,
    functions: ``,
    mainCall: `  if (uAssetMosaicEnabled > 0.5) {
    float tiles = max(4.0, uAssetMosaicTiles);
    vec2 tileUv = fract(effectUv * tiles);
    vec2 tileId = floor(effectUv * tiles);
    float hash = fract(sin(dot(tileId, vec2(12.9898, 78.233))) * 43758.5453);
    float flip = step(0.5 + uPeak * uAssetMosaicFlip, hash);
    tileUv = mix(tileUv, 1.0 - tileUv, flip);
    vec4 tex = texture(uAssetMosaicAsset, tileUv);
    color = applyBlendMode(color, tex.rgb, 3.0, tex.a * uAssetMosaicOpacity);
  }
`,
  },

  {
    id: 'gen-asset-ripple',
    uniforms: `uniform float uAssetRippleEnabled;
uniform float uAssetRippleOpacity;
uniform sampler2D uAssetRippleAsset;
uniform float uAssetRippleAmplitude;
uniform float uAssetRippleFrequency;
`,
    functions: `vec2 rippleWarp(vec2 uv, float t, float amp, float freq) {
  vec2 centered = uv - 0.5;
  float dist = length(centered);
  float ripple = sin(dist * freq - t * 3.0) * amp;
  return uv + normalize(centered + 0.001) * ripple * (1.0 - dist);
}`,
    mainCall: `  if (uAssetRippleEnabled > 0.5) {
    float amp = uAssetRippleAmplitude + uPeak * 0.05;
    vec2 rippledUv = rippleWarp(effectUv, uTime, amp, uAssetRippleFrequency);
    rippledUv = clamp(rippledUv, 0.0, 1.0);
    vec4 tex = texture(uAssetRippleAsset, rippledUv);
    color = applyBlendMode(color, tex.rgb, 3.0, tex.a * uAssetRippleOpacity);
  }
`,
  },

  {
    id: 'gen-asset-scatter',
    uniforms: `uniform float uAssetScatterEnabled;
uniform float uAssetScatterOpacity;
uniform sampler2D uAssetScatterAsset;
uniform float uAssetScatterAmount;
uniform float uAssetScatterSeed;
`,
    functions: `vec2 scatterWarp(vec2 uv, float amount, float seed) {
  float n = fract(sin(dot(uv * 100.0 + seed, vec2(12.9898, 78.233))) * 43758.5453);
  vec2 offset = vec2(n - 0.5, fract(n * 17.0) - 0.5) * amount;
  return uv + offset;
}`,
    mainCall: `  if (uAssetScatterEnabled > 0.5) {
    float scatter = uAssetScatterAmount * (1.0 + uPeak * 5.0);
    vec2 scatteredUv = scatterWarp(effectUv, scatter, uAssetScatterSeed + uTime * 0.1);
    vec4 tex = texture(uAssetScatterAsset, clamp(scatteredUv, 0.0, 1.0));
    color = applyBlendMode(color, tex.rgb, 3.0, tex.a * uAssetScatterOpacity);
  }
`,
  },

  {
    id: 'gen-asset-echo',
    uniforms: `uniform float uAssetEchoEnabled;
uniform float uAssetEchoOpacity;
uniform sampler2D uAssetEchoAsset;
uniform float uAssetEchoCount;
uniform float uAssetEchoSpread;
uniform float uAssetEchoFade;
`,
    functions: ``,
    mainCall: `  if (uAssetEchoEnabled > 0.5) {
    float count = max(1.0, uAssetEchoCount);
    for (float i = 0.0; i < 5.0; i += 1.0) {
      if (i >= count) break;
      float offset = i / count * uAssetEchoSpread;
      vec2 echoUv = effectUv + vec2(offset * sin(uTime + i), offset * cos(uTime + i));
      echoUv = clamp(echoUv, 0.0, 1.0);
      vec4 tex = texture(uAssetEchoAsset, echoUv);
      float fade = pow(uAssetEchoFade, i);
      color = applyBlendMode(color, tex.rgb, 1.0, tex.a * uAssetEchoOpacity * fade);
    }
  }
`,
  },

  {
    id: 'layer-oscillo',
    uniforms: `uniform float uOscilloEnabled;
uniform float uOscilloOpacity;
uniform float uOscilloMode;
uniform float uOscilloRotate;
uniform float uOscilloFreeze;
uniform float uOscillo[64];
`,
    functions: `float oscilloSample(float t) {
  int idx = int(clamp(t * 63.0, 0.0, 63.0));
  return uOscillo[idx];
}`,
    mainCall: `  if (uOscilloEnabled > 0.5) {
    vec2 centered = effectUv * 2.0 - 1.0;
    float rot = uOscilloRotate * 0.6 + uTime * 0.12 * (1.0 - uOscilloFreeze), minDist = 10.0, arcGlow = 0.0;
    for (float i = 0.0; i < 64.0; i += 1.0) {
      float t = i / 63.0, rad = 0.28 + oscilloSample(t) * 0.22 + uRms * 0.12;
      vec2 p = rotate2d(vec2(cos(t * 6.28318 * (1.0 + floor(uOscilloMode) * 0.35)), sin(t * 6.28318 * (1.0 + floor(uOscilloMode) * 0.35))) * rad, rot);
      minDist = min(minDist, length(centered - p));
      arcGlow += (1.0 - smoothstep(0.0, 0.08, abs(length(centered) - (rad + 0.06 * sin(t * 12.0 + uTime * 0.3))))) * 0.2;
    }
    vec3 oscColor = (mix(getPaletteColor(0.85), getPaletteColor(0.35), uSpectrum[28]) * (0.6 + smoothstep(0.2, 0.7, uRms) * 0.5) + mix(getPaletteColor(0.95), getPaletteColor(0.45), uSpectrum[8]) * (0.2 + uPeak * 0.6) + getPaletteColor(0.2) * arcGlow) * ((1.0 - smoothstep(0.0, 0.07, minDist)) + (1.0 - smoothstep(0.0, 0.18, minDist)) * 0.35 + arcGlow);
    applyScopedFx(oscColor, effectUv, ulayer_layer_oscillo_0_bloom, ulayer_layer_oscillo_0_chroma, ulayer_layer_oscillo_0_blur, ulayer_layer_oscillo_0_posterize);
    color += oscColor * uOscilloOpacity;
  }
`,
  },

  // EDM Generators
  {
    id: 'gen-lightning',
    uniforms: `uniform float uLightningEnabled;
uniform float uLightningOpacity;
uniform float uLightningSpeed;
uniform float uLightningBranches;
uniform float uLightningThickness;
uniform float uLightningColor;
`,
    functions: `float lightningBolt(vec2 uv, float t, float audio) {
  vec2 p = (uv * 2.0 - 1.0);
  p.x *= uAspect;
  
  float v = 0.0;
  float intensity = uLightningOpacity;
  float branches = uLightningBranches; 
  float thickness = uLightningThickness; 
  
  for (float i = 0.0; i < 3.0; i += 1.0) {
    if (i >= uLightningBranches) break;
    float t2 = t * uLightningSpeed * (1.0 + i * 0.5) + i * 135.2;
    vec2 seed = vec2(t2 * 0.5, t2 * 0.2);
    
    float noiseVal = fbm(p * (2.0 + i) + seed);
    float bolt = 1.0 / (abs(p.y + (noiseVal - 0.5) * 1.5) + 0.05);
    
    // Masking to keep it somewhat central but wild
    bolt *= (1.0 - smoothstep(0.0, 1.5, abs(p.x)));
    
    v += bolt * thickness;
  }
  
  v *= (1.0 + audio * 2.0);
  return clamp(v, 0.0, 1.0) * intensity;
}`,
    mainCall: `  if (uLightningEnabled > 0.5) {
    float lightningVal = lightningBolt(effectUv, uTime, high);
    vec3 lightningCol = getPaletteColor(uLightningColor < 0.5 ? 0.2 : (uLightningColor < 1.5 ? 0.5 : 0.8));
    color += lightningCol * lightningVal;
  }
`,
  },

  {
    id: 'gen-analog-oscillo',
    uniforms: `uniform float uAnalogOscilloEnabled;
uniform float uAnalogOscilloOpacity;
uniform float uAnalogOscilloMode;
uniform float uAnalogOscilloThickness;
uniform float uAnalogOscilloGlow;
uniform float uAnalogOscilloColor;
`,
    functions: `float analogOscillo(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float v = 0.0;
  float mode = floor(uAnalogOscilloMode + 0.5);
  if (mode > 0.5 && mode < 1.5) {
    p = vec2(p.y, p.x);
  } else if (mode > 1.5 && mode < 2.5) {
    p = vec2(length(p - 0.5), p.x);
  } else if (mode > 2.5) {
    p.x = fract(p.x + sin(t * 0.2) * 0.2);
  }
  
  float wave = getWaveform(p.x);
  float jitter = (hash21(vec2(t * 100.0, p.y)) - 0.5) * 0.01;
  float dist = abs(p.y - 0.5 - wave * 0.5 + jitter);
  float thickness = uAnalogOscilloThickness; 
  float glow = uAnalogOscilloGlow;
  
  v = (1.0 - smoothstep(0.0, thickness, dist));
  v += exp(-dist * 20.0) * glow;
  
  return clamp(v, 0.0, 1.0) * uAnalogOscilloOpacity * (1.0 + audio * 0.5);
}`,
    mainCall: `  if (uAnalogOscilloEnabled > 0.5) {
    float oscVal = analogOscillo(effectUv, uTime, mid);
    vec3 oscCol = getPaletteColor(uAnalogOscilloColor < 0.5 ? 0.1 : (uAnalogOscilloColor < 1.5 ? 0.4 : 0.7));
    color += oscCol * oscVal;
  }
`,
  },

  {
    id: 'gen-speaker-cone',
    uniforms: `uniform float uSpeakerConeEnabled;
uniform float uSpeakerConeOpacity;
uniform float uSpeakerConeForce;
`,
    functions: `vec3 speakerPulse(vec2 uv, float bass) {
  vec2 centered = uv - 0.5;
  float dist = length(centered);
  // Add baseline visibility (0.3) plus audio reactivity
  float drive = clamp(0.3 + bass * uSpeakerConeForce * 1.5, 0.3, 2.0);
  float ringRadius = 0.28 + drive * 0.06;
  float ringWidth = 0.008 + drive * 0.005;
  float ring = smoothstep(ringRadius + ringWidth, ringRadius, dist) -
    smoothstep(ringRadius + ringWidth * 1.5, ringRadius + ringWidth, dist);
  float glow = exp(-abs(dist - ringRadius) * 40.0) * (0.3 + drive * 0.4);
  float cone = (1.0 - smoothstep(0.0, 0.55, dist)) * (0.25 + drive * 0.35);
  vec3 col = mix(getPaletteColor(0.25 + drive * 0.1), getPaletteColor(0.85), 0.35 + drive * 0.2);
  return col * (ring + glow + cone) * uSpeakerConeOpacity;
}`,
    mainCall: `  if (uSpeakerConeEnabled > 0.5) {
    color += speakerPulse(effectUv, low);
  }
`,
  },

  {
    id: 'gen-glitch-scanline',
    uniforms: `uniform float uGlitchScanlineEnabled;
uniform float uGlitchScanlineSpeed;
uniform float uGlitchScanlineCount;
uniform float uGlitchScanlineOpacity;
`,
    functions: `vec3 glitchScanline(vec2 uv, float t, float audio) {
  float speed = uGlitchScanlineSpeed;
  float scan = sin(uv.y * 100.0 * uGlitchScanlineCount + t * speed) * 0.5 + 0.5;

  float blockY = floor(uv.y * 20.0);
  float blockHash = hash21(vec2(floor(t * speed * 3.0), blockY));
  float hShift = 0.0;
  if (blockHash > 0.85) {
    hShift = (hash21(vec2(t * speed * 5.0, blockY)) - 0.5) * 0.2;
  }
  vec2 glitchUv = vec2(uv.x + hShift, uv.y);

  float tearLine = (1.0 - smoothstep(0.0, 0.01, abs(fract(uv.y * 15.0 + t * speed * 0.5) - 0.5))) * 0.6;
  float flicker = step(0.92, hash21(vec2(floor(t * 20.0), 0.0))) * 0.4;

  vec3 col = vec3(scan * 0.6);
  col += getPaletteColor(fract(blockY * 0.1 + t * 0.05)) * abs(hShift) * 5.0;
  col += vec3(tearLine);
  col *= (1.0 - flicker);

  if (blockHash > 0.93) {
    col = vec3(1.0, 0.1, 0.1) * (0.5 + audio);
  }

  return col * uGlitchScanlineOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uGlitchScanlineEnabled > 0.5) {
    color += glitchScanline(effectUv, uTime, low);
  }
`,
  },

  {
    id: 'gen-laser-starfield',
    uniforms: `uniform float uLaserStarfieldEnabled;
uniform float uLaserStarfieldSpeed;
uniform float uLaserStarfieldDensity;
uniform float uLaserStarfieldOpacity;
`,
    functions: `vec3 laserStarfield(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  vec3 col = vec3(0.0);
  float layers = 3.0;
  for (float i = 0.0; i < layers; i += 1.0) {
    float depth = fract(t * uLaserStarfieldSpeed * 0.1 + i/layers);
    float scale = mix(20.0, 0.1, depth);
    float fade = depth * (1.0 - smoothstep(0.8, 1.0, depth));
    vec2 gv = p * scale + i * 453.2;
    vec2 id = floor(gv);
    vec2 f = fract(gv) - 0.5;
    float rnd = hash21(id);
    if(rnd > 1.0 - uLaserStarfieldDensity * 0.2) {
      float star = (1.0 - smoothstep(0.0, 0.1, length(f)));
      col += getPaletteColor(rnd) * star * fade;
    }
  }
  return col * uLaserStarfieldOpacity * (1.0 + audio * 0.5);
}`,
    mainCall: `  if (uLaserStarfieldEnabled > 0.5) {
    color += laserStarfield(effectUv, uTime, high);
  }
`,
  },

  {
    id: 'gen-pulsing-ribbons',
    uniforms: `uniform float uPulsingRibbonsEnabled;
uniform float uPulsingRibbonsCount;
uniform float uPulsingRibbonsWidth;
uniform float uPulsingRibbonsOpacity;
`,
    functions: `vec3 pulsingRibbons(vec2 uv, float t, float audio) {
  vec3 col = vec3(0.0);
  for (float i = 0.0; i < uPulsingRibbonsCount; i += 1.0) {
    float offset = i * 0.2;
    float wave = sin(uv.x * 5.0 + t * 2.0 + offset) * 0.2;
    wave += sin(uv.x * 10.0 - t * 1.5) * 0.1;
    float d = abs(uv.y - 0.5 - wave);
    float ribbon = (1.0 - smoothstep(0.0, uPulsingRibbonsWidth, d));
    col += getPaletteColor(fract(i * 0.3 + t * 0.1)) * ribbon;
  }
  return col * uPulsingRibbonsOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uPulsingRibbonsEnabled > 0.5) {
    color += pulsingRibbons(effectUv, uTime, mid);
  }
`,
  },

  {
    id: 'gen-electric-arc',
    uniforms: `uniform float uElectricArcEnabled;
uniform float uElectricArcRadius;
uniform float uElectricArcChaos;
uniform float uElectricArcOpacity;
`,
    functions: `vec3 electricArc(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  float d = length(p);
  float arc = abs(d - uElectricArcRadius);
  float noise = fbm(p * uElectricArcChaos + t * 2.0);
  float val = (1.0 - smoothstep(0.0, 0.05, arc + noise * 0.1));
  return getPaletteColor(fract(t * 0.1 + noise)) * val * uElectricArcOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uElectricArcEnabled > 0.5) {
    color += electricArc(effectUv, uTime, mid);
  }
`,
  },

  {
    id: 'gen-pyro-burst',
    uniforms: `uniform float uPyroBurstEnabled;
uniform float uPyroBurstForce;
uniform float uPyroBurstOpacity;
`,
    functions: `vec3 pyroBurst(vec2 uv, float t, float peak) {
  vec2 p = uv - 0.5;
  p.x *= uAspect;
  float d = length(p);
  float angle = atan(p.y, p.x);
  float burst = (1.0 - smoothstep(0.0, 0.1, abs(sin(angle * 10.0 + t * 10.0)))) * smoothstep(uPyroBurstForce * peak, 0.0, d);
  return getPaletteColor(fract(t * 0.5 + d)) * burst * uPyroBurstOpacity;
}`,
    mainCall: `  if (uPyroBurstEnabled > 0.5) {
    color += pyroBurst(effectUv, uTime, uPeak);
  }
`,
  },

  {
    id: 'gen-geo-wireframe',
    uniforms: `uniform float uGeoWireframeEnabled;
uniform float uGeoWireframeShape;
uniform float uGeoWireframeScale;
uniform float uGeoWireframeOpacity;
`,
    functions: `vec3 geoWireframe(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p = rotate2d(p, t * 0.5);
  float shape = 0.0;
  if(uGeoWireframeShape < 0.5) shape = abs(sdBox(p, vec2(uGeoWireframeScale))) - 0.01;
  else shape = abs(sdEquilateralTriangle(p, uGeoWireframeScale)) - 0.01;
  float val = (1.0 - smoothstep(0.0, 0.02, shape));
  return getPaletteColor(fract(t * 0.1)) * val * uGeoWireframeOpacity * (1.0 + audio * 0.5);
}`,
    mainCall: `  if (uGeoWireframeEnabled > 0.5) {
    color += geoWireframe(effectUv, uTime, low);
  }
`,
  },

  {
    id: 'gen-signal-noise',
    uniforms: `uniform float uSignalNoiseEnabled;
uniform float uSignalNoiseOpacity;
uniform float uSignalNoiseAmount;
uniform float uSignalNoiseAssetEnabled;
uniform sampler2D uSignalNoiseAsset;
`,
    functions: `vec3 signalNoise(vec2 uv, float t, vec3 baseColor) {
  float n = hash21(uv * 200.0 + t * 10.0);
  float n2 = hash21(floor(uv * 80.0) + t * 5.0);

  float scanline = step(0.97, hash21(vec2(t * 7.0, floor(uv.y * 30.0))));
  float hShift = scanline * (hash21(vec2(t * 13.0, floor(uv.y * 30.0))) - 0.5) * 0.15;
  float staticGrain = n * 0.5 + n2 * 0.3;
  float burst = scanline * 1.5;

  vec3 noiseCol = getPaletteColor(fract(n + t * 0.1)) * (staticGrain + burst);
  noiseCol += vec3(scanline) * 0.4;

  return mix(baseColor, noiseCol, uSignalNoiseAmount) * uSignalNoiseOpacity;
}`,
    mainCall: `  if (uSignalNoiseEnabled > 0.5) {
    vec3 base = vec3(0.0);
    if (uSignalNoiseAssetEnabled > 0.5) {
      base = texture(uSignalNoiseAsset, effectUv).rgb;
    }
    color += signalNoise(effectUv, uTime, base);
  }
`,
  },

  {
    id: 'gen-ribbon-tunnel',
    uniforms: `uniform float uRibbonTunnelEnabled;
uniform float uRibbonTunnelTwist;
uniform float uRibbonTunnelSpeed;
uniform float uRibbonTunnelOpacity;
`,
    functions: `vec3 ribbonTunnel(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);

  float z = 1.0 / (r + 0.01);
  vec3 col = vec3(0.0);

  for (float i = 0.0; i < 3.0; i += 1.0) {
    float offset = i * 0.8;
    float twist = a + z * uRibbonTunnelTwist * (1.0 + i * 0.3) + t * uRibbonTunnelSpeed + offset;
    float ribbon = (1.0 - smoothstep(0.0, 0.15, abs(sin(twist * (4.0 + i)))));
    ribbon *= smoothstep(0.0, 0.4, r);
    float glow = exp(-abs(sin(twist * (4.0 + i))) * 6.0) * 0.4;
    glow *= smoothstep(0.0, 0.3, r);
    col += getPaletteColor(fract(z * 0.15 + i * 0.33 + t * 0.03)) * (ribbon + glow);
  }

  float depth = (1.0 - smoothstep(0.5, 2.0, z)) * 0.6;
  col += getPaletteColor(fract(z * 0.1 + 0.5)) * depth * smoothstep(0.0, 0.3, r);

  return col * uRibbonTunnelOpacity * (1.0 + audio * 0.8);
}`,
    mainCall: `  if (uRibbonTunnelEnabled > 0.5) {
    color += ribbonTunnel(effectUv, uTime, mid);
  }
`,
  },

  {
    id: 'gen-fractal-tunnel',
    uniforms: `uniform float uFractalTunnelEnabled;
uniform float uFractalTunnelSpeed;
uniform float uFractalTunnelComplexity;
uniform float uFractalTunnelOpacity;
`,
    functions: `vec3 fractalTunnel(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  p.x *= uAspect;

  float col = 0.0;
  float z = t * uFractalTunnelSpeed;
  float glow = 0.0;
  vec2 p0 = p;

  for (float i = 0.0; i < 8.0; i += 1.0) {
    p = abs(p) / dot(p, p) - (0.5 + audio * 0.1);
    p = rotate2d(p, z * 0.15 + i * 0.2);
    float d = length(p);
    float fade = exp(-d * max(0.5, 5.0 - uFractalTunnelComplexity));
    col += fade;
    glow += (1.0 - smoothstep(0.0, 0.3, d)) * (1.0 / (i + 1.0));
  }

  col *= 0.25;
  vec3 c = getPaletteColor(fract(col * 0.3 + z * 0.05)) * col;
  c += getPaletteColor(fract(col * 0.5 + 0.3)) * glow * 0.4;

  return c * uFractalTunnelOpacity * (1.0 + audio * 0.8);
}`,
    mainCall: `  if (uFractalTunnelEnabled > 0.5) {
    color += fractalTunnel(effectUv, uTime, low);
  }
`,
  },

  {
    id: 'gen-circuit-conduit',
    uniforms: `uniform float uCircuitConduitEnabled;
uniform float uCircuitConduitSpeed;
uniform float uCircuitConduitOpacity;
`,
    functions: `vec3 circuitConduit(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  float r = max(abs(p.x), abs(p.y)); // Square tunnel
  float z = 1.0 / (r + 0.01);
  vec2 tu = vec2(atan(p.y, p.x) / 1.57, z + t * uCircuitConduitSpeed);
  
  float grid = step(0.95, fract(tu.x * 4.0)) + step(0.95, fract(tu.y * 10.0));
  float pulses = step(0.98, fract(tu.y * 2.0 - t * 5.0));
  
  return getPaletteColor(fract(z * 0.1)) * (grid + pulses * 2.0) * uCircuitConduitOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uCircuitConduitEnabled > 0.5) {
    color += circuitConduit(effectUv, uTime, low);
  }
`,
  },

  {
    id: 'gen-aura-portal',
    uniforms: `uniform float uAuraPortalEnabled;
uniform float uAuraPortalColor;
uniform float uAuraPortalOpacity;
`,
    functions: `vec3 auraPortal(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float d = length(p);
  float a = atan(p.y, p.x);

  float core = exp(-d * 4.0) * (1.5 + audio);
  float ring1 = (1.0 - smoothstep(0.0, 0.03, abs(d - 0.3 - audio * 0.1))) * 0.8;
  float ring2 = (1.0 - smoothstep(0.0, 0.04, abs(d - 0.55 - audio * 0.05))) * 0.5;
  float ring3 = (1.0 - smoothstep(0.0, 0.05, abs(d - 0.8))) * 0.3;

  float pulse = sin(d * 12.0 - t * 2.0) * 0.5 + 0.5;
  pulse *= (1.0 - smoothstep(0.2, 1.0, d));

  float rays = (1.0 - smoothstep(0.0, 0.4, abs(sin(a * 6.0 + t * 0.5)))) * (1.0 - smoothstep(0.1, 1.0, d)) * 0.3;

  float baseHue = uAuraPortalColor < 0.5 ? 0.2 : 0.8;
  vec3 coreCol = getPaletteColor(baseHue) * core;
  vec3 ringCol = getPaletteColor(baseHue + 0.1) * (ring1 + ring2 + ring3);
  vec3 pulseCol = getPaletteColor(baseHue + 0.2) * pulse * 0.35;
  vec3 rayCol = getPaletteColor(baseHue + 0.3) * rays;

  return (coreCol + ringCol + pulseCol + rayCol) * uAuraPortalOpacity;
}`,
    mainCall: `  if (uAuraPortalEnabled > 0.5) {
    color += auraPortal(effectUv, uTime, low);
  }
`,
  },

  {
    id: 'gen-freq-terrain',
    uniforms: `uniform float uFreqTerrainEnabled;
uniform float uFreqTerrainScale;
uniform float uFreqTerrainOpacity;
`,
    functions: `vec3 frequencyTerrain(vec2 uv, float t, float audio) {
  vec3 col = vec3(0.0);
  float bandF = uv.x * 64.0;
  float bandFloor = floor(bandF);
  float amp = uSpectrum[int(clamp(bandFloor, 0.0, 63.0))];

  float bandNextF = min(bandFloor + 1.0, 63.0);
  float ampNext = uSpectrum[int(bandNextF)];
  float fr = fract(bandF);
  float smoothAmp = mix(amp, ampNext, fr);

  float barHeight = smoothAmp * uFreqTerrainScale;
  float barBase = 0.5 - barHeight * 0.5;
  float barTop = 0.5 + barHeight * 0.5;
  float inBar = step(barBase, uv.y) * step(uv.y, barTop);

  float edge = (1.0 - smoothstep(0.0, 0.02, abs(uv.y - barTop)));
  edge += (1.0 - smoothstep(0.0, 0.02, abs(uv.y - barBase)));

  float glow = exp(-abs(uv.y - barTop) * 15.0) * smoothAmp;
  glow += exp(-abs(uv.y - barBase) * 15.0) * smoothAmp;

  vec3 barCol = getPaletteColor(smoothAmp * 0.8 + 0.1) * inBar * (0.4 + smoothAmp * 0.6);
  vec3 edgeCol = getPaletteColor(smoothAmp * 0.6 + 0.3) * edge;
  vec3 glowCol = getPaletteColor(smoothAmp * 0.4 + 0.5) * glow * 0.5;

  col = barCol + edgeCol + glowCol;
  return col * uFreqTerrainOpacity;
}`,
    mainCall: `  if (uFreqTerrainEnabled > 0.5) {
    color += frequencyTerrain(effectUv, uTime, mid);
  }
`,
  },

  {
    id: 'gen-data-stream',
    uniforms: `uniform float uDataStreamEnabled;
uniform float uDataStreamSpeed;
uniform float uDataStreamOpacity;
`,
    functions: `vec3 dataStream(vec2 uv, float t, float audio) {
  vec2 gv = fract(uv * vec2(20.0, 1.0) + vec2(0.0, t * uDataStreamSpeed));
  float line = step(0.98, gv.x);
  float bits = step(0.9, hash21(floor(uv * vec2(20.0, 10.0) + vec2(0.0, t * 5.0))));
  return getPaletteColor(fract(uv.x * 0.1 + t * 0.05)) * (line + bits) * uDataStreamOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uDataStreamEnabled > 0.5) {
    color += dataStream(effectUv, uTime, low);
  }
`,
  },

  {
    id: 'gen-caustic-liquid',
    uniforms: `uniform float uCausticLiquidEnabled;
uniform float uCausticLiquidSpeed;
uniform float uCausticLiquidOpacity;
`,
    functions: `vec3 causticLiquid(vec2 uv, float t, float audio) {
  vec2 p = uv * 8.0;
  float swirl = 0.0;
  for (float i = 1.0; i < 5.0; i += 1.0) {
    p.x += 0.3 / i * sin(i * 3.0 * p.y + t * uCausticLiquidSpeed + 0.3 * i) + 0.5;
    p.y += 0.3 / i * sin(i * 3.0 * p.x + t * uCausticLiquidSpeed + 0.3 * i) + 0.5;
    swirl += length(p) * 0.05;
  }
  float c = sin(p.x + p.y + swirl) * 0.5 + 0.5;
  return getPaletteColor(c) * smoothstep(0.0, 1.0, c) * uCausticLiquidOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uCausticLiquidEnabled > 0.5) {
    color += causticLiquid(effectUv, uTime, mid);
  }
`,
  },

  {
    id: 'gen-shimmer-veil',
    uniforms: `uniform float uShimmerVeilEnabled;
uniform float uShimmerVeilComplexity;
uniform float uShimmerVeilOpacity;
`,
    functions: `vec3 shimmerVeil(vec2 uv, float t, float audio) {
  float v = sin(uv.x * 10.0 + t) * sin(uv.y * uShimmerVeilComplexity + t * 0.5);
  float pattern = (1.0 - smoothstep(0.0, 0.1, abs(v)));
  return getPaletteColor(fract(t * 0.1)) * pattern * uShimmerVeilOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uShimmerVeilEnabled > 0.5) {
    color += shimmerVeil(effectUv, uTime, high);
  }
`,
  },

  {
    id: 'gen-nebula-cloud',
    uniforms: `uniform float uNebulaCloudEnabled;
uniform float uNebulaCloudDensity;
uniform float uNebulaCloudSpeed;
uniform float uNebulaCloudOpacity;
`,
    functions: `vec3 nebulaCloud(vec2 uv, float t, float audio) {
  vec2 p = uv * uNebulaCloudDensity;
  float n = fbm(p + t * uNebulaCloudSpeed);
  float n2 = fbm(p * 2.0 - t * uNebulaCloudSpeed * 0.5);
  vec3 col = getPaletteColor(n + n2 + audio * 0.2);
  return col * pow(n, 3.0) * uNebulaCloudOpacity;
}`,
    mainCall: `  if (uNebulaCloudEnabled > 0.5) color += nebulaCloud(effectUv, uTime, high);
`
  },

  {
    id: 'gen-circuit-board',
    uniforms: `uniform float uCircuitBoardEnabled;
uniform float uCircuitBoardComplexity;
uniform float uCircuitBoardGrowth;
uniform float uCircuitBoardOpacity;
`,
    functions: `vec3 circuitBoard(vec2 uv, float t, float audio) {
  vec2 p = uv * uCircuitBoardComplexity;
  vec2 id = floor(p);
  vec2 f = fract(p);
  float h = hash21(id);
  float growth = fract(t * uCircuitBoardGrowth + h);
  float line = (1.0 - smoothstep(0.0, 0.1, abs(f.x - 0.5))) * step(f.y, growth);
  float node = (1.0 - smoothstep(0.0, 0.2, length(f - 0.5))) * step(0.9, h);
  return getPaletteColor(h) * (line + node * (1.0 + audio)) * uCircuitBoardOpacity;
}`,
    mainCall: `  if (uCircuitBoardEnabled > 0.5) color += circuitBoard(effectUv, uTime, mid);
`
  },

  {
id: 'gen-lorenz-attractor',
    uniforms: `uniform float uLorenzAttractorEnabled;
uniform float uLorenzAttractorSpeed;
uniform float uLorenzAttractorChaos;
uniform float uLorenzAttractorOpacity;
`,
    functions: `vec3 lorenzAttractor(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  float d = 10000000000.0;
  float dt = 0.01 * uLorenzAttractorSpeed;
  float trail = 50.0 + audio * 30.0;
  float start = mod(t * uLorenzAttractorSpeed * 5.0, 200.0);
  vec3 curr = vec3(0.1, 0.0, 0.0);
  for (float i = 0.0; i < 250.0; i += 1.0) {
    vec3 next;
    next.x = curr.x + dt * 10.0 * (curr.y - curr.x);
    next.y = curr.y + dt * (curr.x * (28.0 - curr.z) - curr.y);
    next.z = curr.z + dt * (curr.x * curr.y - (8.0/3.0) * curr.z);
    curr = next;
    if (i >= start && i < start + trail) {
      float fade = 1.0 - (i - start) / trail;
      float dist = length(p - curr.xy * 0.05 * uLorenzAttractorChaos);
      d = min(d, dist / fade);
    }
  }
  return getPaletteColor(t * 0.1) * (1.0 - smoothstep(0.0, 0.05, d)) * uLorenzAttractorOpacity;
}`,
    mainCall: `  if (uLorenzAttractorEnabled > 0.5) color += lorenzAttractor(effectUv, uTime, low);
`
  },

  {
    id: 'gen-mandala-spinner',
    uniforms: `uniform float uMandalaSpinnerEnabled;
uniform float uMandalaSpinnerSpeed;
uniform float uMandalaSpinnerSides;
uniform float uMandalaSpinnerOpacity;
`,
    functions: `vec3 mandalaSpinner(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x) + t * uMandalaSpinnerSpeed;
  float sides = uMandalaSpinnerSides;
  a = mod(a, 6.28/sides) - 3.14/sides;
  p = vec2(cos(a), sin(a)) * r;
  float mask = (1.0 - smoothstep(0.0, 0.02, abs(p.y - sin(p.x * 10.0 + t) * 0.1)));
  return getPaletteColor(r + audio) * mask * uMandalaSpinnerOpacity;
}`,
    mainCall: `  if (uMandalaSpinnerEnabled > 0.5) color += mandalaSpinner(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-starburst-galaxy',
    uniforms: `uniform float uStarburstGalaxyEnabled;
uniform float uStarburstGalaxyCount;
uniform float uStarburstGalaxyForce;
uniform float uStarburstGalaxyOpacity;
`,
    functions: `vec3 starburstGalaxy(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  p.x *= uAspect;
  vec3 col = vec3(0.0);
  float count = clamp(uStarburstGalaxyCount, 10.0, 200.0);
  for (float i = 0.0; i < 200.0; i += 1.0) {
    if (i >= count) break;
    float h = hash21(vec2(i, 123.4));
    float h2 = hash21(vec2(i, 456.7));
    float burst = fract(t * uStarburstGalaxyForce * (0.5 + h2 * 0.5) + h);
    float angle = h * 6.28 + h2 * 0.5;
    vec2 dir = vec2(cos(angle), sin(angle));
    vec2 pos = dir * burst * 1.5;
    float size = mix(0.06, 0.02, burst);
    float star = (1.0 - smoothstep(0.0, size, length(p - pos)));
    float trail = smoothstep(size * 3.0, 0.0, length(p - pos)) * 0.3;
    float fade = (1.0 - burst) * (1.0 - burst);
    col += getPaletteColor(fract(h + t * 0.05)) * (star + trail) * fade;
  }
  return col * uStarburstGalaxyOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uStarburstGalaxyEnabled > 0.5) color += starburstGalaxy(effectUv, uTime, high);
`
  },

  {
    id: 'gen-digital-rain-v2',
    uniforms: `uniform float uDigitalRainV2Enabled;
uniform float uDigitalRainV2Density;
uniform float uDigitalRainV2Speed;
uniform float uDigitalRainV2Opacity;
`,
    functions: `vec3 digitalRainV2(vec2 uv, float t, float audio) {
  float density = clamp(uDigitalRainV2Density, 0.0, 1.0);
  float columns = mix(10.0, 60.0, density);
  vec2 p = uv * vec2(columns, 1.0);
  float col_id = floor(p.x);
  float h = hash21(vec2(col_id, 456.7));
  float speed = uDigitalRainV2Speed * (0.5 + h);
  float drop = fract(uv.y + t * speed + h);
  float mask = step(0.9, fract(p.x)) * (1.0 - smoothstep(0.0, 0.2, abs(drop - 0.5)));
  mask *= mix(0.7, 1.2, density);
  return getPaletteColor(h) * mask * uDigitalRainV2Opacity * (1.0 + audio);
}`,
    mainCall: `  if (uDigitalRainV2Enabled > 0.5) color += digitalRainV2(effectUv, uTime, low);
`
  },

  {
    id: 'gen-lava-flow',
    uniforms: `uniform float uLavaFlowEnabled;
uniform float uLavaFlowViscosity;
uniform float uLavaFlowHeat;
uniform float uLavaFlowOpacity;
`,
    functions: `vec3 lavaFlow(vec2 uv, float t, float audio) {
  vec2 p = uv * 3.0;
  float n = fbm(p + vec2(t * 0.2 * uLavaFlowViscosity));
  float heat = clamp(n * uLavaFlowHeat + audio * 0.2, 0.0, 1.0);
  return getPaletteColor(heat) * heat * uLavaFlowOpacity;
}`,
    mainCall: `  if (uLavaFlowEnabled > 0.5) color += lavaFlow(effectUv, uTime, low);
`
  },

  {
    id: 'gen-crystal-growth',
    uniforms: `uniform float uCrystalGrowthEnabled;
uniform float uCrystalGrowthRate;
uniform float uCrystalGrowthSharpness;
uniform float uCrystalGrowthOpacity;
`,
    functions: `vec3 crystalGrowth(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  float d = 10000000000.0;
  for (float i = 0.0; i < 8.0; i += 1.0) {
    p = abs(p) - 0.3;
    p = rotate2d(p, t * uCrystalGrowthRate * 0.15);
    d = min(d, length(p) * 0.5);
  }
  // Make the edge much more visible with multiple glow layers
  float edge = smoothstep(0.05 * uCrystalGrowthSharpness, 0.0, d);
  float glow = smoothstep(0.15 * uCrystalGrowthSharpness, 0.0, d) * 0.5;
  return (getPaletteColor(audio) * edge + getPaletteColor(audio + 0.3) * glow) * uCrystalGrowthOpacity * (1.0 + audio * 0.5);
}`,
    mainCall: `  if (uCrystalGrowthEnabled > 0.5) color += crystalGrowth(effectUv, uTime, high);
`
  },

  {
    id: 'gen-techno-grid',
    uniforms: `uniform float uTechnoGridEnabled;
uniform float uTechnoGridSpeed;
uniform float uTechnoGridHeight;
uniform float uTechnoGridOpacity;
`,
    functions: `vec3 technoGrid3D(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  float z = 1.0 / (abs(p.y) + 0.01);
  vec2 grid_uv = vec2(p.x * z, z + t * uTechnoGridSpeed);
  float grid = step(0.95, fract(grid_uv.x * 5.0)) + step(0.95, fract(grid_uv.y * 5.0));
  float towers = step(0.98, hash21(floor(grid_uv * 5.0))) * z * uTechnoGridHeight * 0.1;
  return getPaletteColor(fract(z * 0.1 + t * 0.05)) * (grid + towers) * uTechnoGridOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uTechnoGridEnabled > 0.5) color += technoGrid3D(effectUv, uTime, low);
`
  },

  {
    id: 'gen-magnetic-field',
    uniforms: `uniform float uMagneticFieldEnabled;
uniform float uMagneticFieldDensity;
uniform float uMagneticFieldStrength;
uniform float uMagneticFieldOpacity;
`,
    functions: `vec3 magneticField(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  vec3 col = vec3(0.0);
  float lines = uMagneticFieldDensity;
  for (float i = 0.0; i < 20.0; i += 1.0) {
    if (i >= float(lines)) break;
    float h = i / lines;
    vec2 force = vec2(sin(t + h * 6.28), cos(t * 0.5 + h * 6.28)) * uMagneticFieldStrength;
    float d = abs(length(p - force) - 0.5);
    col += getPaletteColor(h) * (1.0 - smoothstep(0.0, 0.02, d));
  }
  return col * uMagneticFieldOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uMagneticFieldEnabled > 0.5) color += magneticField(effectUv, uTime, high);
`
  },

  {
    id: 'gen-prism-shards',
    uniforms: `uniform float uPrismShardsEnabled;
uniform float uPrismShardsCount;
uniform float uPrismShardsRefraction;
uniform float uPrismShardsOpacity;
`,
    functions: `vec3 prismShards(vec2 uv, float t, float audio) {
  vec2 p = uv;
  vec3 col = vec3(0.0);
  for (float i = 0.0; i < 8.0; i += 1.0) {
    if (i >= float(uPrismShardsCount)) break;
    // Position shards in a more visible pattern
    float angle = i * 6.28 / float(uPrismShardsCount);
    vec2 pos = 0.5 + vec2(cos(angle), sin(angle)) * 0.3 * (0.5 + 0.5 * sin(t * 0.3));
    float dist = length(p - pos);
    float refract_val = uPrismShardsRefraction * sin(t * 2.0 + i);
    float size = 0.15 + 0.1 * sin(t + i);
    float edge = (1.0 - smoothstep(0.0, size, dist));
    float glow = smoothstep(size * 2.5, 0.0, dist) * 0.4;
    col += (getPaletteColor(dist + refract_val) * edge + getPaletteColor(dist + refract_val + 0.2) * glow);
  }
  return col * uPrismShardsOpacity * (1.0 + audio * 0.5);
}`,
    mainCall: `  if (uPrismShardsEnabled > 0.5) color += prismShards(effectUv, uTime, high);
`
  },

  {
    id: 'gen-neural-net',
    uniforms: `uniform float uNeuralNetEnabled;
uniform float uNeuralNetDensity;
uniform float uNeuralNetActivity;
uniform float uNeuralNetOpacity;
`,
    functions: `vec3 neuralNet(vec2 uv, float t, float audio) {
  vec2 p = uv * 6.0 * uNeuralNetDensity;
  vec2 id = floor(p);
  vec2 f = fract(p);
  float node = (1.0 - smoothstep(0.0, 0.12, length(f - 0.5)));
  float connections = 0.0;
  for (float y = -1.0; y <= 1.0; y += 1.0) {
    for (float x = -1.0; x <= 1.0; x += 1.0) {
      if (x == 0.0 && y == 0.0) continue;
      vec2 neighbor = vec2(x, y);
      float h = hash21(id + neighbor);
      float pulse = 0.5 + 0.5 * sin(t * uNeuralNetActivity + h * 6.28);
      if (pulse > 0.25) {
        vec2 target = neighbor * 0.5;
        vec2 toTarget = target - f;
        float lineDist = abs(toTarget.x * 0.5 - toTarget.y) / length(toTarget);
        float lineFade = 1.0 - length(f - 0.5) * 2.0;
        connections += (1.0 - smoothstep(0.0, 0.03, lineDist)) * pulse * max(0.0, lineFade);
      }
    }
  }
  return getPaletteColor(audio + t * 0.05) * (node + connections * 0.8) * uNeuralNetOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uNeuralNetEnabled > 0.5) color += neuralNet(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-aurora-chord',
    uniforms: `uniform float uAuroraChordEnabled;
uniform float uAuroraChordColorRange;
uniform float uAuroraChordWaviness;
uniform float uAuroraChordOpacity;
`,
    functions: `vec3 auroraChord(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  p.x *= uAspect;
  float v = 0.0;
  float audioAmp = 1.0 + audio * 2.0;
  for (float i = 0.0; i < 3.0; i += 1.0) {
    float shift = i * uAuroraChordColorRange;
    float wave1 = sin(p.x * 3.0 + t + i * 0.5) * sin(p.y * 2.0 - t * 0.3 + i * 0.3);
    float wave2 = sin(p.x * 2.5 + t * 0.7 + i * 0.8) * sin(p.y * 1.5 + t * 0.4);
    v += (wave1 + wave2 * 0.5) * audioAmp * uAuroraChordWaviness;
  }
  v = v * 0.15 + 0.5;
  float glow = (1.0 - smoothstep(0.2, 0.8, length(p))) * 0.3;
  return getPaletteColor(v * 0.3 + t * 0.05 + audio * 0.2) * (abs(v - 0.5) * 2.0 + glow) * uAuroraChordOpacity;
}`,
    mainCall: `  if (uAuroraChordEnabled > 0.5) color += auroraChord(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-vhs-glitch',
    uniforms: `uniform float uVhsGlitchEnabled;
uniform float uVhsGlitchJitter;
uniform float uVhsGlitchNoise;
uniform float uVhsGlitchOpacity;
`,
    functions: `vec3 vhsGlitch(vec2 uv, float t, float audio) {
  vec2 p = uv;
  p.x += (hash21(vec2(t, floor(uv.y * 10.0))) - 0.5) * uVhsGlitchJitter * 0.1;
  float noise = hash21(uv + t) * uVhsGlitchNoise;
  vec3 col = vec3(noise);
  if (abs(uv.y - fract(t)) < 0.01) col.r = 1.0;
  return col * uVhsGlitchOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uVhsGlitchEnabled > 0.5) color += vhsGlitch(effectUv, uTime, low);
`
  },

  {
    id: 'gen-moire-pattern',
    uniforms: `uniform float uMoirePatternEnabled;
uniform float uMoirePatternScale;
uniform float uMoirePatternSpeed;
uniform float uMoirePatternOpacity;
`,
    functions: `vec3 moirePattern(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * uMoirePatternScale;

  // First grating - grid pattern
  float freq1 = 10.0;
  float v1 = sin(p.x * freq1 + t * uMoirePatternSpeed) * sin(p.y * freq1);

  // Second grating - rotated grid with slightly different frequency
  vec2 p2 = rotate2d(p, t * 0.3 * uMoirePatternSpeed);
  float freq2 = 10.5; // Slightly different frequency for more pronounced moire
  float v2 = sin(p2.x * freq2) * sin(p2.y * freq2);

  // Moire interference pattern
  float moire = v1 * v2;

  // Enhance contrast
  moire = moire * 0.5 + 0.5; // Map to 0-1
  moire = pow(moire, 0.7); // Increase contrast

  return getPaletteColor(moire) * uMoirePatternOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uMoirePatternEnabled > 0.5) color += moirePattern(effectUv, uTime, high);
`
  },

  {
    id: 'gen-hypercube',
    uniforms: `uniform float uHypercubeEnabled;
uniform float uHypercubeSpeed;
uniform float uHypercubeProjection;
uniform float uHypercubeOpacity;
`,
    functions: `vec3 hypercube(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  float rot = t * uHypercubeSpeed;
  p = rotate2d(p, rot);
  float box = max(abs(p.x), abs(p.y));
  float inner = max(abs(p.x), abs(p.y)) * uHypercubeProjection;
  // Make the outer box much more visible
  float mask = (1.0 - smoothstep(0.4, 0.6, box)) * smoothstep(0.3, 0.5, box);
  // Add inner box with glow
  float innerMask = (1.0 - smoothstep(0.2, 0.35, inner)) * smoothstep(0.1, 0.25, inner);
  mask += innerMask * 0.5;
  // Add glowing corners
  float cornerDist = max(abs(p.x) - 0.4, abs(p.y) - 0.4);
  float corners = (1.0 - smoothstep(0.0, 0.1, cornerDist));
  mask += corners * 0.3;
  return getPaletteColor(rot + audio * 0.2) * mask * uHypercubeOpacity * (1.0 + audio * 0.5);
}`,
    mainCall: `  if (uHypercubeEnabled > 0.5) color += hypercube(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-fluid-swirl',
    uniforms: `uniform float uFluidSwirlEnabled;
uniform float uFluidSwirlVorticity;
uniform float uFluidSwirlColorMix;
uniform float uFluidSwirlOpacity;
`,
    functions: `vec3 fluidSwirl(vec2 uv, float t, float audio) {
  vec2 p = uv;
  for (float i = 0.0; i < 3.0; i += 1.0) {
    p += sin(p.yx * 4.0 + t) * 0.1 * uFluidSwirlVorticity;
  }
  float swirl = length(p - uv);
  return getPaletteColor(swirl * uFluidSwirlColorMix) * swirl * 10.0 * uFluidSwirlOpacity;
}`,
    mainCall: `  if (uFluidSwirlEnabled > 0.5) color += fluidSwirl(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-ascii-stream',
    uniforms: `uniform float uAsciiStreamEnabled;
uniform float uAsciiStreamResolution;
uniform float uAsciiStreamContrast;
uniform float uAsciiStreamOpacity;
`,
    functions: `vec3 asciiStream(vec2 uv, float t, float audio) {
  vec2 p = floor(uv * uAsciiStreamResolution) / uAsciiStreamResolution;
  float h = hash21(p + floor(t * 10.0));
  float bright = (sin(uv.x * 10.0) + sin(uv.y * 10.0)) * 0.5 + 0.5;
  float mask = step(0.5, fract(h * 10.0));
  return getPaletteColor(h) * mask * bright * uAsciiStreamContrast * uAsciiStreamOpacity;
}`,
    mainCall: `  if (uAsciiStreamEnabled > 0.5) color += asciiStream(effectUv, uTime, high);
`
  },

  {
    id: 'gen-retro-wave',
    uniforms: `uniform float uRetroWaveEnabled;
uniform float uRetroWaveGridSpeed;
uniform float uRetroWaveSunSize;
uniform float uRetroWaveOpacity;
`,
    functions: `vec3 retroWave(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  
  // Custom standalone grid for retroWave
  float z = 1.0 / (abs(p.y + 0.1) + 0.01);
  vec2 grid_uv = vec2(p.x * z, z + t * uRetroWaveGridSpeed);
  float gridLine = step(0.95, fract(grid_uv.x * 5.0)) + step(0.95, fract(grid_uv.y * 5.0));
  float grid = gridLine * (1.0 - smoothstep(-0.5, 0.0, p.y)); // Only show grid on bottom half
  
  float sunDist = length(p - vec2(0.0, 0.3));
  float sun = (1.0 - smoothstep(uRetroWaveSunSize * 0.48, uRetroWaveSunSize * 0.5, sunDist));
  
  // Retro sun stripes
  if (p.y < 0.3 && fract(p.y * 15.0) < 0.25) sun = 0.0;
  
  vec3 sunCol = getPaletteColor(0.9); 
  vec3 gridCol = getPaletteColor(0.2); 
  
  return (sunCol * sun + gridCol * grid) * uRetroWaveOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uRetroWaveEnabled > 0.5) color += retroWave(effectUv, uTime, low);
`
  },

  {
    id: 'gen-bubble-pop',
    uniforms: `uniform float uBubblePopEnabled;
uniform float uBubblePopPopRate;
uniform float uBubblePopSize;
uniform float uBubblePopOpacity;
`,
    functions: `vec3 bubblePop(vec2 uv, float t, float audio) {
  vec2 p = uv * 5.0;
  vec2 id = floor(p);
  vec2 f = fract(p);
  float h = hash21(id);
  float size = fract(t * uBubblePopPopRate + h) * uBubblePopSize;
  float bubble = smoothstep(size, size - 0.02, length(f - 0.5));
  return getPaletteColor(h) * bubble * uBubblePopOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uBubblePopEnabled > 0.5) color += bubblePop(effectUv, uTime, uPeak);
`
  },

  {
    id: 'gen-sound-wave-3d',
    uniforms: `uniform float uSoundWave3DEnabled;
uniform float uSoundWave3DSmoothness;
uniform float uSoundWave3DAmplitude;
uniform float uSoundWave3DOpacity;
`,
    functions: `vec3 soundWave3D(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float depth = clamp(1.0 - uv.y, 0.0, 1.0);
  float z = mix(0.3, 2.5, depth);
  float smoothness = max(0.2, uSoundWave3DSmoothness);
  float phase = t * 0.15 + depth * 2.5;
  float sampleX = fract((p.x * 0.5 + 0.5) * smoothness + phase);
  float wave = getWaveform(sampleX) * uSoundWave3DAmplitude;
  float amp = (0.12 + audio * 0.5) * (0.6 + depth * 0.8);
  float y = wave * amp;
  float lineY = (p.y + (depth - 0.5) * 0.35) / z;
  float width = mix(0.03, 0.008, depth);
  float d = abs(lineY - y);
  float line = (1.0 - smoothstep(0.0, width, d));
  vec3 col = getPaletteColor(fract(depth + audio * 0.3 + t * 0.05));
  col *= (0.6 + depth * 0.7);
  return col * line * uSoundWave3DOpacity;
}`,
    mainCall: `  if (uSoundWave3DEnabled > 0.5) color += soundWave3D(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-particle-vortex',
    uniforms: `uniform float uParticleVortexEnabled;
uniform float uParticleVortexSpin;
uniform float uParticleVortexSuction;
uniform float uParticleVortexOpacity;
`,
    functions: `vec3 particleVortex(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  float r = length(p);
  float a = atan(p.y, p.x) + t * uParticleVortexSpin + r * uParticleVortexSuction;
  vec2 pv = vec2(cos(a), sin(a)) * r;

  // Create more visible particles with different sizes
  float particles = 0.0;
  for (float i = 0.0; i < 3.0; i += 1.0) {
    float scale = 15.0 + i * 5.0;
    float h = hash21(floor(pv * scale) + i * 10.0);
    float threshold = 0.92 + i * 0.02;
    if (h > threshold) {
      vec2 gridPos = floor(pv * scale);
      vec2 cellCenter = (gridPos + 0.5) / scale;
      float d = length(pv - cellCenter);
      float size = 0.08 + 0.05 * i;
      float glow = smoothstep(size * 1.5, 0.0, d) * 0.5;
      float core = (1.0 - smoothstep(0.0, size, d));
      particles += core + glow;
    }
  }

  // Add spiral trail effect
  float trail = 0.0;
  for (float i = 0.0; i < 5.0; i += 1.0) {
    float trailAngle = a - i * 0.3;
    vec2 trailPos = vec2(cos(trailAngle), sin(trailAngle)) * r * (1.0 - i * 0.1);
    float trailD = length(p - trailPos);
    trail += smoothstep(0.1 - i * 0.015, 0.0, trailD) * (0.3 - i * 0.05);
  }

  return (getPaletteColor(r + audio * 0.2) * particles + getPaletteColor(r + 0.3) * trail) * uParticleVortexOpacity * (1.0 + audio * 0.5);
}`,
    mainCall: `  if (uParticleVortexEnabled > 0.5) color += particleVortex(effectUv, uTime, low);
`
  },

  {
    id: 'gen-glow-worms',
    uniforms: `uniform float uGlowWormsEnabled;
uniform float uGlowWormsSpeed;
uniform float uGlowWormsLength;
uniform float uGlowWormsOpacity;
`,
    functions: `vec3 glowWorms(vec2 uv, float t, float audio) {
  vec2 p = uv;
  vec3 col = vec3(0.0);

  // Create more visible glow worms with trails
  for (float i = 0.0; i < 8.0; i += 1.0) {
    // Different movement patterns for each worm
    float speedMult = 0.5 + i * 0.15;
    float phase = i * 0.7;
    float radius = 0.25 + 0.15 * sin(t * 0.2 + i);

    vec2 center = vec2(0.5) + vec2(
      sin(t * uGlowWormsSpeed * speedMult + phase),
      cos(t * uGlowWormsSpeed * speedMult * 0.7 + phase)
    ) * radius;

    // Main glow - brighter and more visible
    float d = length(p - center);
    float glow = exp(-d * (15.0 / uGlowWormsLength));
    col += getPaletteColor(audio + i * 0.1) * glow * 1.5;

    // Trail effect - creates a glowing path
    for (float j = 1.0; j <= 10.0; j += 1.0) {
      float trailPhase = phase - j * 0.1;
      vec2 trailPos = vec2(0.5) + vec2(
        sin(t * uGlowWormsSpeed * speedMult + trailPhase),
        cos(t * uGlowWormsSpeed * speedMult * 0.7 + trailPhase)
      ) * radius;
      float trailD = length(p - trailPos);
      float trailGlow = exp(-trailD * (12.0 / uGlowWormsLength)) * (0.5 - j * 0.04);
      col += getPaletteColor(audio + i * 0.1 + j * 0.05) * trailGlow;
    }

    // Core bright spot
    float core = smoothstep(0.08 / uGlowWormsLength, 0.0, d);
    col += vec3(1.0, 0.9, 0.8) * core * 2.0;
  }

  return col * uGlowWormsOpacity * (1.0 + audio * 0.4);
}`,
    mainCall: `  if (uGlowWormsEnabled > 0.5) color += glowWorms(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-mirror-maze',
    uniforms: `uniform float uMirrorMazeEnabled;
uniform float uMirrorMazeRecursion;
uniform float uMirrorMazeAngle;
uniform float uMirrorMazeOpacity;
`,
    functions: `vec3 mirrorMaze(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  p.x *= uAspect;
  float col = 0.0;
  float edge = 0.0;
  for (float i = 0.0; i < 8.0; i += 1.0) {
    if (i >= float(uMirrorMazeRecursion)) break;
    vec2 prev = p;
    p = abs(p) - 0.2;
    p = rotate2d(p, uMirrorMazeAngle);
    // Detect edges from folding
    edge += (1.0 - smoothstep(0.0, 0.02, abs(prev.x - 0.2)));
    edge += (1.0 - smoothstep(0.0, 0.02, abs(prev.x + 0.2)));
    edge += (1.0 - smoothstep(0.0, 0.02, abs(prev.y - 0.2)));
    edge += (1.0 - smoothstep(0.0, 0.02, abs(prev.y + 0.2)));
  }
  // Draw maze edges
  col = edge * 0.3;
  // Add glow based on position
  float d = length(p);
  col += (1.0 - smoothstep(0.0, 0.5, d)) * 0.5;
  // Audio reactive pulse
  col *= 1.0 + audio * 0.5;
  return getPaletteColor(d + t + audio * 0.3) * col * uMirrorMazeOpacity;
}`,
    mainCall: `  if (uMirrorMazeEnabled > 0.5) color += mirrorMaze(effectUv, uTime, high);
`
  },

  {
    id: 'gen-pulse-heart',
    uniforms: `uniform float uPulseHeartEnabled;
uniform float uPulseHeartBeats;
uniform float uPulseHeartLayers;
uniform float uPulseHeartOpacity;
`,
    functions: `vec3 pulseHeart(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  float r = length(p);
  float pulse = sin(t * 5.0 * uPulseHeartBeats) * 0.1 + 0.5;
  float heart = 0.0;
  for (float i = 0.0; i < 10.0; i += 1.0) {
    if (i >= float(uPulseHeartLayers)) break;
    float radius = pulse * (i / uPulseHeartLayers);
    heart += smoothstep(radius, radius - 0.02, r) - smoothstep(radius - 0.04, radius - 0.06, r);
  }
  return getPaletteColor(fract(pulse * 0.2 + audio)) * heart * uPulseHeartOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uPulseHeartEnabled > 0.5) color += pulseHeart(effectUv, uTime, low);
`
  },

  {
    id: 'gen-data-shards',
    uniforms: `uniform float uDataShardsEnabled;
uniform float uDataShardsSpeed;
uniform float uDataShardsSharpness;
uniform float uDataShardsOpacity;
`,
    functions: `vec3 dataShards(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  vec3 col = vec3(0.0);
  for (float i = 0.0; i < 5.0; i += 1.0) {
    float h = hash21(vec2(i, 88.8));
    vec2 dir = vec2(cos(t * uDataShardsSpeed + h * 6.28), sin(t * uDataShardsSpeed + h * 6.28));
    float shard = smoothstep(0.1 * uDataShardsSharpness, 0.0, abs(dot(p, dir) - h));
    col += getPaletteColor(h) * shard;
  }
  return col * uDataShardsOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uDataShardsEnabled > 0.5) color += dataShards(effectUv, uTime, high);
`
  },

  {
    id: 'gen-hex-cell',
    uniforms: `uniform float uHexCellEnabled;
uniform float uHexCellScale;
uniform float uHexCellPulse;
uniform float uHexCellOpacity;
`,
    functions: `vec3 hexCell(vec2 uv, float t, float audio) {
  vec2 p = uv * 10.0 * uHexCellScale;
  vec2 r = vec2(1.0, 1.73);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float d = length(gv);
  float pulse = sin(t * uHexCellPulse) * 0.1 + 0.4;
  float hex = smoothstep(pulse, pulse - 0.05, d);
  return getPaletteColor(d) * hex * uHexCellOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uHexCellEnabled > 0.5) color += hexCell(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-plasma-ball',
    uniforms: `uniform float uPlasmaBallEnabled;
uniform float uPlasmaBallFilaments;
uniform float uPlasmaBallVoltage;
uniform float uPlasmaBallOpacity;
`,
    functions: `vec3 plasmaBall(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  float col = 0.0;
  for (float i = 0.0; i < 20.0; i += 1.0) {
    if (i >= float(uPlasmaBallFilaments)) break;
    float h = i * 123.4;
    vec2 target = vec2(sin(t + h), cos(t * 0.5 + h)) * 0.8;
    float line = (1.0 - smoothstep(0.0, 0.02, abs(length(p - target * sin(t)) - 0.1)));
    col += line;
  }
  return getPaletteColor(fract(t * 0.1 + audio)) * col * uPlasmaBallVoltage * uPlasmaBallOpacity;
}`,
    mainCall: `  if (uPlasmaBallEnabled > 0.5) color += plasmaBall(effectUv, uTime, uPeak);
`
  },

  {
    id: 'gen-warp-drive',
    uniforms: `uniform float uWarpDriveEnabled;
uniform float uWarpDriveWarp;
uniform float uWarpDriveGlow;
uniform float uWarpDriveOpacity;
`,
    functions: `vec3 warpDrive(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  float a = atan(p.y, p.x);
  float r = length(p);
  float streaks = step(0.95, hash21(vec2(floor(a * 20.0), 1.0)));
  float star = streaks * (1.0 - smoothstep(0.0, 1.0, fract(r - t * uWarpDriveWarp)));
  return getPaletteColor(fract(a * 0.1 + t * 0.05)) * star * uWarpDriveGlow * uWarpDriveOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uWarpDriveEnabled > 0.5) color += warpDrive(effectUv, uTime, high);
`
  },

  {
    id: 'gen-visual-feedback',
    uniforms: `uniform float uVisualFeedbackEnabled;
uniform float uVisualFeedbackZoom;
uniform float uVisualFeedbackRotation;
uniform float uVisualFeedbackOpacity;
`,
    functions: `vec3 visualFeedback(vec2 uv, float t, float audio) {
  // This is a pseudo-feedback since we can't easily sample the backbuffer here     
  // We simulate it with recursive coordinate warping
  vec2 p = uv;
  float f = 0.0;
  for (float i = 0.0; i < 4.0; i += 1.0) {
    p = (p - 0.5) * uVisualFeedbackZoom + 0.5;
    p = rotate2d(p - 0.5, uVisualFeedbackRotation) + 0.5;
    f += fbm(p * 5.0 + t);
  }  return getPaletteColor(f * 0.2) * f * 0.5 * uVisualFeedbackOpacity;
}`,
    mainCall: `  if (uVisualFeedbackEnabled > 0.5) color += visualFeedback(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-mycelium-growth',
    uniforms: `uniform float uMyceliumGrowthEnabled;
uniform float uMyceliumGrowthSpread;
uniform float uMyceliumGrowthDecay;
uniform float uMyceliumGrowthOpacity;
`,
    functions: `vec3 myceliumGrowth(vec2 uv, float t, float audio) {
  vec2 p = uv * mix(3.0, 8.0, clamp(uMyceliumGrowthSpread, 0.0, 1.0));
  float growthRate = mix(0.03, 0.18, clamp(uMyceliumGrowthDecay, 0.0, 1.0));
  float n = fbm(p + t * (0.08 + growthRate));
  float pattern = smoothstep(0.35, 0.55, n) - smoothstep(0.55, 0.75, n);
  float phase = fract(t * growthRate);
  float life = smoothstep(0.0, 0.2, phase) * (1.0 - smoothstep(0.6, 1.0, phase));
  float pulse = 0.6 + 0.4 * sin(t * (0.6 + growthRate * 2.0));
  float energy = mix(0.7, 1.3, clamp(audio, 0.0, 1.0));
  return getPaletteColor(n + audio) * pattern * life * pulse * energy * uMyceliumGrowthOpacity;
}`,
    mainCall: `  if (uMyceliumGrowthEnabled > 0.5) color += myceliumGrowth(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-laser-beam',
    uniforms: `uniform float uLaserEnabled;
uniform float uLaserOpacity;
uniform float uLaserMode;
uniform float uLaserBeamCount;
uniform float uLaserBeamLength;
uniform float uLaserBeamWidth;
uniform float uLaserRotation;
uniform float uLaserRotationSpeed;
uniform float uLaserSpread;
uniform float uLaserGlow;
uniform float uLaserColorShift;
uniform float uLaserAudioReact;
`,
    functions: `vec3 laserBeam(vec2 uv, float t, float audio) {
  vec2 centered = uv - 0.5;
  centered.x *= uAspect;
  vec3 color = vec3(0.0);
  float beamCount = (uLaserMode > 3.5) ? 1.0 : uLaserBeamCount;

  for (float i = 0.0; i < 16.0; i += 1.0) {
    if (i >= beamCount) break;

    float angle;
    vec2 beamOrigin = vec2(0.0);
    float beamLength = uLaserBeamLength;

    // Mode 0: Radial - beams emanate from center
    if (uLaserMode < 0.5) {
      angle = uLaserRotation + t * uLaserRotationSpeed + i * uLaserSpread / beamCount;
    }
    // Mode 1: Parallel - beams move horizontally
    else if (uLaserMode < 1.5) {
      angle = uLaserRotation;
      float yOffset = (i / beamCount - 0.5) * 0.8;
      beamOrigin = vec2(-0.5, yOffset);
    }
    // Mode 2: Crossing - beams cross in X pattern
    else if (uLaserMode < 2.5) {
      float side = mod(i, 2.0) < 0.5 ? 1.0 : -1.0;
      angle = uLaserRotation + t * uLaserRotationSpeed * side + (i * 0.2 - 0.5) * side;
      beamOrigin = vec2(-0.5 * side, -0.5);
    }
    // Mode 3: Scanning - single beam sweeps back and forth
    else {
      float sweep = sin(t * uLaserRotationSpeed + i * 0.5) * uLaserSpread * 0.5;
      angle = uLaserRotation + sweep;
    }
    // Mode 4: Distance Sweep - single beam across screen from far origin
    if (uLaserMode > 3.5) {
      float sweep = sin(t * uLaserRotationSpeed) * 0.6;
      angle = uLaserRotation;
      beamOrigin = vec2(-1.2, sweep);
      beamLength = 3.0;
    }

    vec2 dir = vec2(cos(angle), sin(angle));
    vec2 delta = centered - beamOrigin;

    // Distance to beam line
    float proj = dot(delta, dir);
    float perp = abs(dot(delta, vec2(-dir.y, dir.x)));

    // Beam visibility
    float inBeam = step(0.0, proj) * step(proj, beamLength);

    // Soft edge with audio-reactive width
    float width = uLaserBeamWidth * (1.0 + audio * uLaserAudioReact * 0.5);
    float beam = (1.0 - smoothstep(0.0, width, perp)) * inBeam;
    float glow = exp(-perp / (width * 4.0)) * uLaserGlow * inBeam * 0.5;

    // Color with optional shift
    vec3 beamColor = getPaletteColor(0.3 + i * 0.1);
    if (uLaserColorShift > 0.0) {
      float hueShift = (i / beamCount + audio * uLaserAudioReact) * uLaserColorShift;
      beamColor = hueRotate(beamColor, hueShift * 6.28);
    }

    color += beamColor * (beam + glow);
  }
  return color * uLaserOpacity;
}`,
    mainCall: `  if (uLaserEnabled > 0.5) {
    float audio = uRms * 0.5 + uPeak * 0.5;
    color += laserBeam(effectUv, uTime, audio);
  }
`,
  },

  {
    id: 'gen-strobe',
    uniforms: ``,
    functions: `vec3 strobeFlash(vec2 uv, float t, float audio, float peak) {
  float beatPhase = fract(t * uStrobeRate * 0.5);
  float flash = step(beatPhase, uStrobeDutyCycle);

  // Audio trigger override: Force flash to 1.0 immediately on peak
  bool isHit = uStrobeAudioTrigger > 0.5 && peak > uStrobeThreshold;
  if (isHit) {
    flash = 1.0;
  }

  // Fade decay: only apply decay to the beat-synced flash OR the audio hit
  float fadeT = isHit ? 0.0 : beatPhase / max(uStrobeDutyCycle, 0.01);
  flash *= exp(-fadeT * (1.0 / max(uStrobeFadeOut, 0.01)));

  vec3 color = getPaletteColor(1.0); // Use top of palette for white-ish flashes

  // Mode 0: White (mapped to palette peak)
  if (uStrobeMode < 0.5) {
    color = getPaletteColor(1.0);
  }
  // Mode 1: Color (use palette)
  else if (uStrobeMode < 1.5) {
    color = getPaletteColor(0.5);
  }
  // Mode 2: Rainbow
  else if (uStrobeMode < 2.5) {
    color = getPaletteColor(fract(t * 0.2));
  }
  // Mode 3: Invert (handled in main)
  else {
    color = vec3(1.0);
  }

  // Pattern variation
  // Pattern 0: Solid (no modification)
  // Pattern 1: Scanlines
  if (uStrobePattern > 0.5 && uStrobePattern < 1.5) {
    flash *= step(0.5, fract(uv.y * 100.0));
  }
  // Pattern 2: Radial
  else if (uStrobePattern > 1.5) {
    flash *= 1.0 - smoothstep(0.0, 0.7, length(uv - 0.5) * 2.0);
  }

  return color * flash * uStrobeOpacity;
}`,
    mainCall: `  if (uStrobeEnabled > 0.5) {
    color += strobeFlash(effectUv, uTime, uRms * 0.5 + uPeak * 0.5, uPeak);
  }
`,
  },

  {
    id: 'gen-shape-burst',
    uniforms: `uniform float uShapeBurstEnabled;
uniform float uShapeBurstOpacity;
uniform float uBurstActives[8];
uniform float uBurstSpawnTimes[8];
uniform float uShapeBurstStartSize;
uniform float uShapeBurstExpandSpeed;
uniform float uShapeBurstMaxSize;
uniform float uShapeBurstFadeMode;
uniform float uShapeBurstShape;
uniform float uShapeBurstThickness;
`,
    functions: `vec3 shapeBurst(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  centered.x *= uAspect;
  vec3 color = vec3(0.0);

  for (float i = 0.0; i < 8.0; i += 1.0) {
    if (uBurstActives[int(i)] < 0.5) continue;

    float age = t - uBurstSpawnTimes[int(i)];
    if (age < 0.0) continue;

    float size = uShapeBurstStartSize + age * uShapeBurstExpandSpeed;
    if (size > uShapeBurstMaxSize) continue;

    float fadeT = size / uShapeBurstMaxSize;
    float opacity = 1.0;

    // Fade mode: 0=size, 1=opacity, 2=both
    if (uShapeBurstFadeMode > 0.5) {
      opacity = 1.0 - fadeT;
    }

    float dist = length(centered);
    float shape = 0.0;

    // Shape 0: Ring
    if (uShapeBurstShape < 0.5) {
      shape = (1.0 - smoothstep(0.0, uShapeBurstThickness, abs(dist - size * 0.5)));
    }
    // Shape 1: Circle (filled)
    else if (uShapeBurstShape < 1.5) {
      shape = smoothstep(size * 0.5 + uShapeBurstThickness, size * 0.5, dist);
    }
    // Shape 2: Hexagon
    else if (uShapeBurstShape < 2.5) {
      float hex = sdHexagon(centered, size * 0.5);
      shape = (1.0 - smoothstep(0.0, uShapeBurstThickness, abs(hex)));
    }
    // Shape 3: Star
    else if (uShapeBurstShape < 3.5) {
      float star = sdStar(centered, size * 0.5, 5, 2.5);
      shape = (1.0 - smoothstep(0.0, uShapeBurstThickness, abs(star)));
    }
    // Shape 4: Triangle
    else {
      float tri = sdEquilateralTriangle(centered, size * 0.5);
      shape = (1.0 - smoothstep(0.0, uShapeBurstThickness, abs(tri)));
    }

    vec3 burstColor = getPaletteColor(fract(float(i) * 0.15 + age * 0.5));
    color += burstColor * shape * opacity;
  }

  return color * uShapeBurstOpacity;
}`,
    mainCall: `  if (uShapeBurstEnabled > 0.5) {
    color += shapeBurst(effectUv, uTime);
  }
`,
  },

  {
    id: 'gen-grid-tunnel',
    uniforms: `uniform float uGridTunnelEnabled;
uniform float uGridTunnelOpacity;
uniform float uGridTunnelSpeed;
uniform float uGridTunnelAudioReact;
uniform float uGridTunnelMode;
uniform float uGridTunnelHorizonY;
uniform float uGridTunnelPerspective;
uniform float uGridTunnelGridSize;
uniform float uGridTunnelLineWidth;
uniform float uGridTunnelGlow;
`,
    functions: `vec3 gridTunnel(vec2 uv, float t, float audio) {
  float speed = uGridTunnelSpeed * (1.0 + audio * uGridTunnelAudioReact);
  vec3 color = vec3(0.0);

  // Mode 0: Floor
  if (uGridTunnelMode < 0.5) {
    float y = uv.y - uGridTunnelHorizonY;
    if (abs(y) < 0.01) return color;

    float z = uGridTunnelPerspective / (abs(y) + 0.01);
    float x = (uv.x - 0.5) * z;

    float gridX = fract(x * uGridTunnelGridSize * 0.1);
    float gridZ = fract(z * uGridTunnelGridSize * 0.1 - t * speed);

    float lineX = (1.0 - smoothstep(0.0, uGridTunnelLineWidth, min(gridX, 1.0 - gridX)));
    float lineZ = (1.0 - smoothstep(0.0, uGridTunnelLineWidth, min(gridZ, 1.0 - gridZ)));
    float grid = max(lineX, lineZ);

    float fade = exp(-abs(y) * 3.0);
    float horizon = smoothstep(0.0, 0.1, abs(y));

    vec3 gridColor = getPaletteColor(0.6);
    color = gridColor * grid * fade * horizon * (1.0 + uGridTunnelGlow);
  }
  // Mode 1: Tunnel
  else if (uGridTunnelMode < 1.5) {
    vec2 centered = uv - 0.5;
    centered.x *= uAspect;

    float r = length(centered);
    float angle = atan(centered.y, centered.x);

    float z = uGridTunnelPerspective / (r + 0.01);
    z = fract(z * 0.2 - t * speed * 0.5);

    float angleGrid = fract(angle / 6.28318 * uGridTunnelGridSize);

    float lineR = smoothstep(uGridTunnelLineWidth * 2.0, 0.0, min(z, 1.0 - z));
    float lineA = (1.0 - smoothstep(0.0, uGridTunnelLineWidth, min(angleGrid, 1.0 - angleGrid)));
    float grid = max(lineR, lineA);

    float fade = 1.0 - smoothstep(0.0, 0.5, r);

    vec3 gridColor = getPaletteColor(0.7);
    color = gridColor * grid * fade * (1.0 + uGridTunnelGlow);
  }
  // Mode 2: Box
  else {
    vec2 centered = (uv - 0.5) * 2.0;
    centered.x *= uAspect;

    // Create a box perspective effect
    float z = fract(t * speed * 0.5);
    float scale = 1.0 + z * 2.0;
    vec2 scaled = centered * scale;

    // Box edges
    float boxDist = max(abs(scaled.x), abs(scaled.y));
    float boxLine = smoothstep(uGridTunnelLineWidth * scale, 0.0, abs(boxDist - 1.0));

    // Grid on surfaces
    float gridX = fract(scaled.x * uGridTunnelGridSize * 0.2);
    float gridY = fract(scaled.y * uGridTunnelGridSize * 0.2);
    float gridLine = (1.0 - smoothstep(0.0, uGridTunnelLineWidth, min(gridX, 1.0 - gridX)));
    gridLine = max(gridLine, (1.0 - smoothstep(0.0, uGridTunnelLineWidth, min(gridY, 1.0 - gridY))));

    float fade = 1.0 - z;

    vec3 gridColor = getPaletteColor(0.5 + z * 0.3);
    color = gridColor * (boxLine + gridLine * 0.5) * fade * (1.0 + uGridTunnelGlow);
  }

  return color * uGridTunnelOpacity;
}`,
    mainCall: `  if (uGridTunnelEnabled > 0.5) {
    float audio = low; // Bass drives grid
    color += gridTunnel(effectUv, uTime, audio);
  }
`,
  },

  {
    id: 'gen-cellular-growth',
    uniforms: `uniform float uCellularGrowthEnabled;
uniform float uCellularGrowthDensity;
uniform float uCellularGrowthRate;
uniform float uCellularGrowthOpacity;
`,
    functions: `vec3 cellularGrowth(vec2 uv, float t, float audio) {
  vec2 p = uv * uCellularGrowthDensity * 8.0;
  vec2 id = floor(p);
  vec2 f = fract(p);

  float col = 0.0;
  // Game of Life-like cellular pattern
  float h = hash21(id);
  float alive = h > 0.5 ? 1.0 : 0.0;

  // Check neighbors
  float neighbors = 0.0;
  for (float y = -1.0; y <= 1.0; y += 1.0) {
    for (float x = -1.0; x <= 1.0; x += 1.0) {
      if (x == 0.0 && y == 0.0) continue;
      float nh = hash21(id + vec2(x, y));
      neighbors += nh > 0.5 ? 1.0 : 0.0;
    }
  }

  // Cellular automaton rules
  float newState = (alive > 0.5 && (neighbors == 2.0 || neighbors == 3.0)) ? 1.0 : (alive <= 0.5 && neighbors == 3.0) ? 1.0 : 0.0;

  // Animate with audio
  float pulse = sin(t * uCellularGrowthRate + id.x * 0.5 + id.y * 0.5) * 0.5 + 0.5;
  newState = mix(newState, pulse, audio * 0.5);

  float d = (1.0 - smoothstep(0.0, 0.2, length(f - 0.5)));
  col += newState * d;
  col += d * 0.3 * (0.5 + 0.5 * sin(t * uCellularGrowthRate + neighbors));

  return getPaletteColor(fract(id.x * 0.1 + id.y * 0.1 + t * 0.1)) * col * uCellularGrowthOpacity * (1.0 + audio);
}`,
    mainCall: `  if (uCellularGrowthEnabled > 0.5) color += cellularGrowth(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-bio-luminescent-forest',
    uniforms: `uniform float uBioLuminescentForestEnabled;
uniform float uBioLuminescentForestDensity;
uniform float uBioLuminescentForestPulse;
uniform float uBioLuminescentForestOpacity;
`,
    functions: `vec3 bioLuminescentForest(vec2 uv, float t, float audio) {
  vec2 p = uv;
  vec3 col = vec3(0.0);

  // Create forest of glowing elements
  for (float i = 0.0; i < 15.0; i += 1.0) {
    float h = hash21(vec2(i, 0.0));
    vec2 treePos = vec2(h, hash21(vec2(0.0, i)));
    treePos = treePos * uBioLuminescentForestDensity * 0.8 + 0.1;

    float dist = length(p - treePos);
    float treeSize = 0.02 + h * 0.03;

    // Pulsing glow
    float pulse = sin(t * uBioLuminescentForestPulse + i * 0.5) * 0.5 + 0.5;
    pulse *= (1.0 + audio);

    // Main glow
    float glow = smoothstep(treeSize * (1.5 - pulse * 0.5), 0.0, dist);
    float core = smoothstep(treeSize * 0.5, 0.0, dist);

    // Color based on position and audio
    vec3 treeColor = getPaletteColor(h + audio * 0.3 + i * 0.1);

    col += treeColor * (core * 0.8 + glow * 0.4);
  }

  // Add ambient forest glow
  float forestGlow = fbm(p * 3.0 + t * 0.1) * 0.3;
  col += getPaletteColor(forestGlow) * forestGlow * 0.2;

  return col * uBioLuminescentForestOpacity * (1.0 + audio * 0.5);
}`,
    mainCall: `  if (uBioLuminescentForestEnabled > 0.5) color += bioLuminescentForest(effectUv, uTime, high);
`
  },

  {
    id: 'gen-crystalline',
    uniforms: `uniform float uCrystallineEnabled;
uniform float uCrystallineRotation;
uniform float uCrystallineRefraction;
uniform float uCrystallineOpacity;
`,
    functions: `vec3 crystalline(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  p = rotate2d(p, t * uCrystallineRotation);

  vec3 col = vec3(0.0);
  float facets = 0.0;

  // Crystal facets
  for (float i = 0.0; i < 8.0; i += 1.0) {
    float angle = i * 6.28 / 8.0;
    vec2 normal = vec2(cos(angle), sin(angle));
    float d = dot(p, normal);

    // Refraction effect
    float refract = d + uCrystallineRefraction * sin(t * 2.0 + i);
    float facet = (1.0 - smoothstep(0.0, 0.02, abs(refract)));

    facets += facet;

    // Add rainbow refraction
    vec3 refractColor = getPaletteColor(refract * 0.5 + t * 0.1 + i * 0.05);
    col += refractColor * facet * 0.3;
  }

  // Core glow
  float core = (1.0 - smoothstep(0.0, 0.1, length(p)));
  col += getPaletteColor(audio + t * 0.05) * core * 0.5;

  // Edge glow
  float edge = (1.0 - smoothstep(0.45, 0.5, max(abs(p.x), abs(p.y))));
  col += getPaletteColor(edge + t * 0.1) * edge * 0.4;

  return col * uCrystallineOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uCrystallineEnabled > 0.5) color += crystalline(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-audio-dna',
    uniforms: `uniform float uAudioDnaEnabled;
uniform float uAudioDnaRotation;
uniform float uAudioDnaSegments;
uniform float uAudioDnaOpacity;
`,
    functions: `vec3 audioDna(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  p = rotate2d(p, t * uAudioDnaRotation);

  vec3 col = vec3(0.0);

  // Double helix structure
  for (float helix = 0.0; helix < 2.0; helix += 1.0) {
    float phase = helix * 3.14159;
    float helixOffset = phase + t * 0.5;

    for (float i = 0.0; i < uAudioDnaSegments; i += 1.0) {
      float z = (i / uAudioDnaSegments) * 2.0 - 1.0;
      float radius = 0.2 + audio * 0.1;

      // Helical position
      float helixAngle = z * 5.0 + helixOffset;
      vec2 helixPos = vec2(cos(helixAngle), sin(helixAngle)) * radius;

      // Project to 2D
      vec2 projPos = helixPos;
      projPos.y += z * 0.5;

      float dist = length(p - projPos);

      // Audio-reactive base pairs
      float pairSize = 0.03 + audio * 0.02;
      if (helix > 0.5) {
        pairSize *= (0.5 + 0.5 * sin(z * 10.0 + t * 2.0));
      }

      float basePair = (1.0 - smoothstep(0.0, pairSize, dist));
      float glow = smoothstep(pairSize * 2.5, 0.0, dist) * 0.4;

      float hue = (i / uAudioDnaSegments) + helix * 0.5 + t * 0.05;
      vec3 bpColor = getPaletteColor(hue);

      col += bpColor * (basePair + glow);
    }
  }

  // Add connecting backbone
  float backbone = (1.0 - smoothstep(0.0, 0.02, abs(p.x))) * (1.0 - smoothstep(0.8, 1.0, abs(p.y)));
  col += getPaletteColor(audio + t * 0.1) * backbone * 0.3;

  return col * uAudioDnaOpacity * (1.0 + audio * 0.5);
}`,
    mainCall: `  if (uAudioDnaEnabled > 0.5) color += audioDna(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-liquid-metal',
    uniforms: `uniform float uLiquidMetalEnabled;
uniform float uLiquidMetalFlow;
uniform float uLiquidMetalShimmer;
uniform float uLiquidMetalOpacity;
`,
    functions: `vec3 liquidMetal(vec2 uv, float t, float audio) {
  vec2 p = uv;

  // Fluid distortion
  float flow = uLiquidMetalFlow;
  p.x += sin(p.y * 3.0 + t * flow) * 0.1;
  p.y += cos(p.x * 2.5 + t * flow * 0.7) * 0.1;

  // Metallic waves
  vec3 col = vec3(0.0);
  for (float i = 0.0; i < 3.0; i += 1.0) {
    float phase = i * 2.0;
    float wave = sin(p.x * 10.0 + phase + t * flow) * sin(p.y * 8.0 - t * flow * 0.5);
    wave += sin(p.x * 5.0 + phase * 1.5 - t * flow * 0.3) * sin(p.y * 6.0 + t * flow);

    // Metallic sheen
    // Fixed 2026-12-03: pow(|wave|, 3..5) on a wave that rarely exceeds 0.5
    // gave sheen ~1e-4 — pure black (user report 112). Normalize the wave
    // into 0..1 and use a gentler exponent so the ridges actually light up.
    float sheen = pow(clamp(abs(wave) * 0.6, 0.0, 1.0), 1.5 + uLiquidMetalShimmer);

    vec3 waveColor = getPaletteColor(sheen + audio * 0.2 + phase * 0.1);
    col += waveColor * sheen * (0.4 - i * 0.1);
  }

  // Add reflections
  // clamped >= 0: above the horizon both smoothsteps are 1, so the raw
  // expression evaluated to -1 and SUBTRACTED light from the upper half.
  float reflect = max(0.0, (1.0 - smoothstep(0.45, 0.5, p.y)) - smoothstep(0.5, 0.55, p.y));
  reflect *= (0.5 + 0.5 * sin(p.x * 20.0 + t * flow * 2.0));
  col += vec3(0.8, 0.9, 1.0) * reflect * 0.3;

  return col * uLiquidMetalOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uLiquidMetalEnabled > 0.5) color += liquidMetal(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-neon-cityscape',
    uniforms: `uniform float uNeonCityscapeEnabled;
uniform float uNeonCityscapeDensity;
uniform float uNeonCityscapeSpeed;
uniform float uNeonCityscapeOpacity;
`,
    functions: `vec3 neonCityscape(vec2 uv, float t, float audio) {
  // Rewritten 2026-12-03: the original had broken neon math
  // (1.0 - smoothstep*pulse washed the whole screen instead of lighting
  // dots) plus an expression-edge reversed smoothstep the spec sweep can't
  // normalize — audited pure black (16/16/16), user-confirmed scene 113.
  vec2 p = uv;
  vec3 col = vec3(0.0);
  // skyline: hashed building heights per column
  float cols = 24.0;
  float ci = floor(p.x * cols);
  float h = (0.15 + 0.55 * hash21(vec2(ci, 0.0))) * uNeonCityscapeDensity;
  float fx = fract(p.x * cols);
  float inBuilding = step(p.y, h) * step(0.06, fx) * step(fx, 0.94);
  col += vec3(0.02, 0.02, 0.04) * inBuilding; // dark facade
  // lit windows: hashed on/off with slow flicker
  vec2 wgrid = vec2(p.x * cols, p.y * 60.0);
  vec2 wcell = floor(wgrid);
  vec2 wf = fract(wgrid);
  float wHash = hash21(wcell + 5.0);
  float window = step(0.35, wHash) * step(wHash, 0.85)
    * step(0.25, wf.x) * step(wf.x, 0.75) * step(0.25, wf.y) * step(wf.y, 0.75);
  float flicker = 0.6 + 0.4 * sin(t * (0.5 + wHash * 2.0) + wHash * 6.0);
  col += getPaletteColor(0.15 + wHash * 0.5) * window * inBuilding * flicker * (0.7 + 0.5 * audio);
  // neon signs: animated glow dots riding the skyline
  for (float i = 0.0; i < 8.0; i += 1.0) {
    float hx = hash21(vec2(i, 3.0));
    float sx = (floor(hx * cols) + 0.5) / cols;
    float sy = 0.08 + hash21(vec2(i, 7.0)) * 0.3 * clamp(uNeonCityscapeDensity, 0.1, 1.5);
    vec2 lp = vec2(sx + sin(t * uNeonCityscapeSpeed + i) * 0.01, sy);
    float d = length((p - lp) * vec2(4.0, 1.0));
    float sz = 0.012 + 0.008 * sin(t * 2.0 + i * 1.7);
    float glow = ((1.0 - smoothstep(0.0, sz, d))) + ((1.0 - smoothstep(0.0, sz * 4.0, d))) * 0.35;
    float pulse = 0.65 + 0.35 * sin(t * 2.5 + i * 2.1);
    col += getPaletteColor(0.8 + hx * 0.15) * glow * pulse;
  }
  return col * uNeonCityscapeOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uNeonCityscapeEnabled > 0.5) color += neonCityscape(effectUv, uTime, low);
`
  },

  {
    id: 'gen-cosmic-nebula',
    uniforms: `uniform float uCosmicNebulaEnabled;
uniform float uCosmicNebulaExpansion;
uniform float uCosmicNebulaTurbulence;
uniform float uCosmicNebulaOpacity;
`,
    functions: `vec3 cosmicNebula(vec2 uv, float t, float audio) {
  vec2 p = uv;

  // Nebula clouds using FBM
  float expansion = uCosmicNebulaExpansion;
  float turbulence = uCosmicNebulaTurbulence;

  vec3 col = vec3(0.0);

  for (float i = 0.0; i < 4.0; i += 1.0) {
    vec2 offset = vec2(sin(i * 1.5 + t * 0.1), cos(i * 1.2 + t * 0.15)) * expansion * 0.2;
    float scale = 2.0 + i * 1.5;
    float noise = fbm((p + offset) * scale + t * 0.05 * (i + 1.0));

    // Add audio-reactive turbulence
    noise += fbm((p + offset) * scale * (1.0 + turbulence) + t * 0.1 + audio) * turbulence;

    float cloud = smoothstep(0.3, 0.5, noise) * (1.0 - smoothstep(0.5, 0.7, noise));

    vec3 cloudColor = getPaletteColor(noise * 0.3 + i * 0.15 + t * 0.02);
    col += cloudColor * cloud * (0.3 - i * 0.05);
  }

  // Stars
  float stars = 0.0;
  for (float i = 0.0; i < 50.0; i += 1.0) {
    vec2 starPos = vec2(hash21(vec2(i, 3.0)), hash21(vec2(4.0, i)));
    float starSize = hash21(vec2(5.0, i)) * 0.002 + 0.001;
    float dist = length(p - starPos);
    stars += (1.0 - smoothstep(0.0, starSize, dist)) * (0.5 + 0.5 * sin(t * 2.0 + i * 3.0));
  }

  col += vec3(1.0) * stars;

  return col * uCosmicNebulaOpacity * (1.0 + audio * 0.2);
}`,
    mainCall: `  if (uCosmicNebulaEnabled > 0.5) color += cosmicNebula(effectUv, uTime, high);
`
  },

  {
    id: 'gen-sonic-rain',
    uniforms: `uniform float uSonicRainEnabled;
uniform float uSonicRainSpeed;
uniform float uSonicRainDensity;
uniform float uSonicRainOpacity;
`,
    functions: `vec3 sonicRain(vec2 uv, float t, float audio) {
  vec2 p = uv;

  vec3 col = vec3(0.0);

  // Audio-reactive rain
  float speed = uSonicRainSpeed;
  float density = uSonicRainDensity;

  float rainCount = density * 20.0;
  for (float i = 0.0; i < 20.0; i += 1.0) {
    if (i >= rainCount) break;
    float x = (i + hash21(vec2(i, 0.0))) / 20.0;
    float phase = t * speed + i * 0.5;

    // Rain drop position with audio influence
    float y = fract(phase + hash21(vec2(i, 1.0)));
    y = pow(y, 1.0 + audio * 0.5);

    float dist = length(p - vec2(x, y));
    float dropSize = 0.005 + audio * 0.003;

    // Rain drop
    float drop = (1.0 - smoothstep(0.0, dropSize, dist));
    float trail = smoothstep(dropSize * 3.0, 0.0, dist) * 0.4 * (1.0 - y);

    // Color based on position and audio
    float hue = (i / 20.0) + audio * 0.3 + t * 0.05;
    vec3 dropColor = getPaletteColor(hue);

    col += dropColor * (drop + trail);
  }

  // Add sonic ripple effect on strong beats
  float ripple = 0.0;
  if (audio > 0.7) {
    float rippleStrength = (audio - 0.7) / 0.3;
    float ripplePhase = t * 2.0;
    float r = length(p - 0.5);
    ripple = (1.0 - smoothstep(0.25, 0.3, abs(r - fract(ripplePhase) * 0.4))) * rippleStrength;
    col += vec3(0.8, 0.9, 1.0) * ripple * 0.5;
  }

  return col * uSonicRainOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uSonicRainEnabled > 0.5) color += sonicRain(effectUv, uTime, high);
`
  },

  {
    id: 'gen-morphing-geometry',
    uniforms: `uniform float uMorphingGeometryEnabled;
uniform float uMorphingGeometrySpeed;
uniform float uMorphingGeometryComplexity;
uniform float uMorphingGeometryOpacity;
`,
    functions: `vec3 morphingGeometry(vec2 uv, float t, float audio) {
  vec2 p = (uv - 0.5) * 2.0;
  float speed = uMorphingGeometrySpeed;
  float complexity = uMorphingGeometryComplexity;

  vec3 col = vec3(0.0);

  // Morph between different geometric shapes
  float morphPhase = t * speed;
  int currentShape = int(mod(morphPhase, 4.0));
  float blend = fract(morphPhase);

  for (float i = 0.0; i < 4.0; i += 1.0) {
    float shapeDist = 100000.0;

    // Circle
    if (i == 0.0) {
      shapeDist = length(p);
    }
    // Square
    else if (i == 1.0) {
      shapeDist = max(abs(p.x), abs(p.y));
    }
    // Triangle
    else if (i == 2.0) {
      vec2 tp = p;
      tp.y += 0.2;
      float d1 = abs(-tp.x - tp.y * 0.577) / 1.155;
      float d2 = abs(tp.x - tp.y * 0.577) / 1.155;
      float d3 = abs(tp.y + 0.346);
      shapeDist = max(d1, max(d2, d3));
    }
    // Hexagon
    else {
      float angle = atan(p.y, p.x) + 3.14159 / 6.0;
      float r = length(p) * cos(fract(angle / 6.28318) * 6.28318 - 3.14159 / 6.0);
      shapeDist = r;
    }

    // Add complexity with audio
    shapeDist += sin(shapeDist * (10.0 + complexity * 5.0) + t * 2.0 + i) * audio * 0.05;

    // Edge glow
    float edge = (1.0 - smoothstep(0.0, 0.02, abs(shapeDist - 0.5 - complexity * 0.1)));
    float glow = (1.0 - smoothstep(0.0, 0.1, abs(shapeDist - 0.5 - complexity * 0.1))) * 0.3;

    // Weight based on morph position
    float weight = 1.0 - abs(i - morphPhase);
    weight = pow(clamp(weight, 0.0, 1.0), 2.0);

    vec3 shapeColor = getPaletteColor(i * 0.25 + t * 0.02);
    col += shapeColor * (edge + glow) * weight;
  }

  return col * uMorphingGeometryOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uMorphingGeometryEnabled > 0.5) color += morphingGeometry(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-urban-rhythm',
    uniforms: `uniform float uUrbanRhythmEnabled;
uniform float uUrbanRhythmBpm;
uniform float uUrbanRhythmIntensity;
uniform float uUrbanRhythmOpacity;
`,
    functions: `vec3 urbanRhythm(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float bpm = uUrbanRhythmBpm;
  float intensity = uUrbanRhythmIntensity;

  vec3 col = vec3(0.0);

  // Beat detection simulation
  float beat = sin(t * bpm * 0.5) * 0.5 + 0.5;
  beat = smoothstep(0.3, 0.7, beat) * intensity;

  // Urban elements - grid of lights
  float gridSize = 6.0;
  vec2 grid = floor(p * gridSize);
  vec2 cell = fract(p * gridSize);

  for (float i = 0.0; i < 4.0; i += 1.0) {
    float h = hash21(grid + i);
    float light = step(0.7, h);

    // Beat-reactive flickering
    float flicker = sin(t * bpm + grid.x * 2.0 + grid.y * 3.0 + i * 4.0);
    flicker = smoothstep(0.3, 0.7, flicker) * beat;

    float lightPos = h;
    vec2 lightCenter = vec2(0.5 + (lightPos - 0.5) * 0.6, 0.5 + (hash21(grid + vec2(0.0, i)) - 0.5) * 0.4);
    float dist = length(p - lightCenter);

    float lightSize = 0.03 + flicker * 0.02;
    float lightGlow = (1.0 - smoothstep(0.0, lightSize, dist));
    float lightHalo = smoothstep(lightSize * 3.0, 0.0, dist) * 0.3;

    vec3 lightColor = getPaletteColor(h + beat * 0.3 + i * 0.1);
    col += lightColor * (lightGlow + lightHalo);
  }

  // Add beat pulse circles
  for (float i = 0.0; i < 3.0; i += 1.0) {
    float pulsePhase = t * bpm * 0.3 + i * 2.0;
    float pulseRing = (1.0 - smoothstep(0.04, 0.05, abs(length(p - 0.5) - fract(pulsePhase) * 0.4)));
    col += getPaletteColor(audio + i * 0.2 + t * 0.05) * pulseRing * beat * 0.5;
  }

  return col * uUrbanRhythmOpacity * (1.0 + audio * 0.4);
}`,
    mainCall: `  if (uUrbanRhythmEnabled > 0.5) color += urbanRhythm(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-crimson-veil',
    uniforms: `uniform float uCrimsonVeilEnabled;
uniform float uCrimsonVeilFlow;
uniform float uCrimsonVeilDarkness;
uniform float uCrimsonVeilOpacity;
`,
    functions: `vec3 crimsonVeil(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float flow = uCrimsonVeilFlow;
  float darkness = uCrimsonVeilDarkness;

  vec3 col = vec3(0.0);

  // Flowing crimson fabric effect
  for (float i = 0.0; i < 4.0; i += 1.0) {
    float layerOffset = i * 0.25;
    float wavePhase = t * flow * 0.3 + layerOffset;

    // Fabric wave pattern
    float wave1 = sin(p.x * 8.0 + wavePhase) * 0.5 + 0.5;
    float wave2 = sin(p.y * 6.0 + wavePhase * 1.3) * 0.5 + 0.5;
    float fabric = wave1 * wave2;

    // Darken with audio
    float darkFactor = 1.0 - darkness * (0.5 + audio * 0.5);

    // Crimson color with variations
    vec3 crimson = getPaletteColor(0.8);
    crimson = mix(crimson, getPaletteColor(0.15), fabric * darkFactor);

    // Add blood-like dripping effect
    float drip = sin(p.y * 10.0 + t * flow * 0.5 + p.x * 5.0);
    drip = smoothstep(0.7, 0.9, drip) * (0.3 + audio * 0.2);

    // Layer with depth
    float alpha = smoothstep(0.3, 0.7, fabric) * (1.0 - i * 0.2);
    col += crimson * alpha + getPaletteColor(0.65) * drip * alpha;
  }

  // Add subtle texture
  float noise = hash21(floor(p * 50.0));
  col *= 0.9 + noise * 0.2;

  return col * uCrimsonVeilOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uCrimsonVeilEnabled > 0.5) color += crimsonVeil(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-victorian-crypt',
    uniforms: `uniform float uVictorianCryptEnabled;
uniform float uVictorianCryptComplexity;
uniform float uVictorianCryptDecay;
uniform float uVictorianCryptOpacity;
`,
    functions: `vec3 victorianCrypt(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float complexity = uVictorianCryptComplexity;
  float decay = uVictorianCryptDecay;

  vec3 col = vec3(0.0);

  // Gothic arch pattern
  float arches = 0.0;
  for (float i = 0.0; i < 5.0; i += 1.0) {
    if (i >= complexity) break;

    float archSize = 0.3 + i * 0.15;
    float archX = sin(t * 0.2 + i * 0.5) * 0.2;
    float archY = cos(t * 0.15 + i * 0.7) * 0.1;

    // Pointed gothic arch
    vec2 archCenter = vec2(archX, archY + 0.5);
    float dx = p.x - archCenter.x;
    float dy = p.y - archCenter.y;

    // Arch shape
    float arch = smoothstep(archSize, archSize - 0.02, abs(dx) + abs(dy) * 0.5);
    float archTop = smoothstep(archSize * 0.3, archSize * 0.3 - 0.01, length(p - archCenter));

    // Combine arch elements
    float archShape = min(arch, archTop);

    // Dark stone color with decay
    vec3 stone = getPaletteColor(0.25) * 0.6;
    stone = mix(stone, getPaletteColor(0.05) * 0.4, decay * 0.7);

    // Audio-reactive glow
    float glow = smoothstep(archSize * 0.8, 0.0, length(p - archCenter)) * audio * 0.3;
    col += stone * archShape + getPaletteColor(0.5) * glow * (1.0 - decay * 0.5);
  }

  // Add vaulted ceiling pattern
  float vault = 0.0;
  for (float i = 0.0; i < 3.0; i++) {
    float vaultAngle = t * 0.1 + i * 1.0;
    float vaultLine = (1.0 - smoothstep(0.0, 0.02, abs(p.y - 0.5 - sin(p.x * 3.0 + vaultAngle) * 0.1)));
    vault += vaultLine * (0.3 + i * 0.1);
  }
  col += getPaletteColor(0.3) * 0.5 * vault * (1.0 - decay * 0.3);

  return col * uVictorianCryptOpacity * (1.0 + audio * 0.2);
}`,
    mainCall: `  if (uVictorianCryptEnabled > 0.5) color += victorianCrypt(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-spectral-apparition',
    uniforms: `uniform float uSpectralApparitionEnabled;
uniform float uSpectralApparitionDensity;
uniform float uSpectralApparitionFade;
uniform float uSpectralApparitionOpacity;
`,
    functions: `vec3 spectralApparition(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float density = uSpectralApparitionDensity;
  float fade = uSpectralApparitionFade;

  vec3 col = vec3(0.0);

  // Ghostly figures
  for (float i = 0.0; i < density * 8.0; i++) {
    float ghostX = sin(t * 0.3 + i * 1.5) * 0.4 + hash21(vec2(i, 0.0)) * 0.2;
    float ghostY = 0.5 + cos(t * 0.2 + i * 1.3) * 0.3;

    // Drifting movement
    vec2 ghostPos = vec2(ghostX, ghostY);
    float drift = sin(t * 0.1 + i * 0.7) * 0.05;

    // Ghostly form - tall vertical gradient
    float ghostHeight = 0.4 + i * 0.05;
    float ghostWidth = 0.08 + sin(t + i) * 0.02;

    float distX = (1.0 - smoothstep(0.0, ghostWidth, abs(p.x - ghostPos.x - drift)));
    float distY = (1.0 - smoothstep(0.0, ghostHeight, abs(p.y - ghostPos.y)));

    // Fade at bottom
    float bottomFade = smoothstep(-ghostHeight * 0.5, 0.0, p.y - ghostPos.y);

    // Ethereal color
    vec3 ghostColor = getPaletteColor(0.8);
    ghostColor = mix(ghostColor, getPaletteColor(0.45), fade * 0.5);

    // Audio-reactive intensity
    float intensity = 1.0 + audio * 0.5;

    // Add flicker
    float flicker = 0.8 + sin(t * 5.0 + i * 2.0) * 0.2;

    col += ghostColor * distX * distY * bottomFade * flicker * intensity * 0.3;
  }

  // Add spectral mist
  float mist = 0.0;
  for (float i = 0.0; i < 3.0; i++) {
    float mistX = sin(t * 0.2 + i * 1.7) * 0.5;
    float mistY = 0.5 + cos(t * 0.15 + i * 1.9) * 0.4;
    mist += (1.0 - smoothstep(0.0, 0.3, length(p - vec2(mistX, mistY)))) * 0.2;
  }
  col += getPaletteColor(0.65) * mist * (1.0 - fade * 0.5);

  return col * uSpectralApparitionOpacity * (1.0 + audio * 0.4);
}`,
    mainCall: `  if (uSpectralApparitionEnabled > 0.5) color += spectralApparition(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-gothic-cobwebs',
    uniforms: `uniform float uGothicCobwebsEnabled;
uniform float uGothicCobwebsDensity;
uniform float uGothicCobwebsDecay;
uniform float uGothicCobwebsOpacity;
`,
    functions: `vec3 gothicCobwebs(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float density = uGothicCobwebsDensity;
  float decay = uGothicCobwebsDecay;

  vec3 col = vec3(0.0);

  // Radial cobweb pattern
  float webs = 0.0;
  vec2 center = vec2(0.5);
  float toCenter = length(p - center);
  float angle = atan(p.y - center.y, p.x - center.x);

  for (float i = 0.0; i < density * 6.0; i++) {
    float spokeAngle = (i / (density * 6.0)) * 6.28318 + t * 0.05;

    // Web spokes
    float spokeAngleDiff = mod(abs(angle - spokeAngle), 6.28318);
    float spokeAngleDiff2 = min(spokeAngleDiff, 6.28318 - spokeAngleDiff);
    float spoke = (1.0 - smoothstep(0.0, 0.03, spokeAngleDiff2)) * smoothstep(0.4, 0.45, toCenter) * smoothstep(0.0, 0.05, toCenter);

    // Web rings
    float ringPhase = (i + 1.0) * 0.07;
    float ring = (1.0 - smoothstep(0.0, 0.003, abs(toCenter - ringPhase - sin(t * 0.1 + i * 0.3) * 0.01)));

    // Dew drops on webs
    float dropX = cos(spokeAngle) * ringPhase;
    float dropY = sin(spokeAngle) * ringPhase;
    float drop = (1.0 - smoothstep(0.0, 0.015, length(p - center - vec2(dropX, dropY))));

    // Web color
    vec3 webColor = getPaletteColor(0.75);
    webColor = mix(webColor, getPaletteColor(0.3), decay * 0.6);

    // Dew drop glow
    vec3 dewColor = getPaletteColor(0.95);

    webs += spoke * 0.5 + ring * 0.5 + drop * 0.8;

    // Add to color
    col += webColor * (spoke + ring) * 0.2;
    col += dewColor * drop * 0.3;
  }

  // Add subtle dust particles
  float dust = 0.0;
  for (float i = 0.0; i < 20.0; i++) {
    float dustX = hash21(vec2(i, 0.0));
    float dustY = hash21(vec2(0.0, i));
    vec2 dustPos = vec2(dustX, dustY);
    dust += (1.0 - smoothstep(0.0, 0.005, length(p - dustPos)));
  }
  col += getPaletteColor(0.7) * dust * 0.1 * (1.0 - decay * 0.8);

  // Audio-reactive vibration
  float vibration = sin(angle * 20.0 + t * 10.0) * audio * 0.02;
  webs += (1.0 - smoothstep(0.0, 0.01, abs(vibration)));

  return col * uGothicCobwebsOpacity * (1.0 + audio * 0.2);
}`,
    mainCall: `  if (uGothicCobwebsEnabled > 0.5) color += gothicCobwebs(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-blood-moon-rise',
    uniforms: `uniform float uBloodMoonRiseEnabled;
uniform float uBloodMoonRiseEclipse;
uniform float uBloodMoonRiseGlow;
uniform float uBloodMoonRiseOpacity;
`,
    functions: `vec3 bloodMoonRise(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float eclipse = uBloodMoonRiseEclipse;
  float glow = uBloodMoonRiseGlow;

  vec3 col = vec3(0.0);

  // Moon position (rising)
  float moonY = 0.3 + sin(t * 0.1) * 0.1;
  vec2 moonCenter = vec2(0.5, moonY);
  float toMoon = length(p - moonCenter);

  // Blood moon
  float moon = (1.0 - smoothstep(0.11, 0.12, toMoon)) - smoothstep(0.12, 0.125, toMoon);

  // Eclipse effect
  vec2 moonDir = p - moonCenter;
  float eclipseShadow = smoothstep(0.12 - eclipse * 0.08, 0.13 - eclipse * 0.08, toMoon - sin(atan(moonDir.y, moonDir.x) * 3.0) * 0.02 * eclipse);

  // Blood color
  vec3 bloodMoon = getPaletteColor(0.85);
  bloodMoon = mix(bloodMoon, getPaletteColor(0.15), eclipse * 0.7);

  // Crater texture
  float craters = 0.0;
  for (float i = 0.0; i < 8.0; i++) {
    float craterX = cos(i * 0.785) * 0.05;
    float craterY = sin(i * 0.785) * 0.05;
    float crater = (1.0 - smoothstep(0.01, 0.015, length(p - moonCenter - vec2(craterX, craterY))));
    craters += crater * 0.3;
  }

  // Moon glow
  float moonGlow = (1.0 - smoothstep(0.0, 0.15, toMoon)) * glow;
  vec3 glowColor = getPaletteColor(0.7);

  // Audio-reactive pulse
  float pulse = 1.0 + audio * 0.3;
  float pulseGlow = smoothstep(0.15 + audio * 0.03, 0.0, toMoon) * 0.5;

  // Dark landscape silhouette
  float landscape = 0.0;
  for (float i = 0.0; i < 10.0; i++) {
    float spikeX = i * 0.1 + 0.05;
    float spikeHeight = 0.15 + hash21(vec2(i, 0.0)) * 0.1 + sin(t * 0.05 + i * 0.5) * 0.02;
    float spike = (1.0 - smoothstep(0.0, 0.02, abs(p.x - spikeX))) * smoothstep(0.0, 0.05, p.y - spikeHeight);
    landscape += spike;
  }

  col += bloodMoon * moon * (1.0 - craters * 0.5);
  col += glowColor * moonGlow * pulse;
  col += glowColor * pulseGlow;
  col += getPaletteColor(0.1) * 0.35 * landscape;

  return col * uBloodMoonRiseOpacity * (1.0 + audio * 0.2);
}`,
    mainCall: `  if (uBloodMoonRiseEnabled > 0.5) color += bloodMoonRise(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-candlelight-vigil',
    uniforms: `uniform float uCandlelightVigilEnabled;
uniform float uCandlelightVigilFlicker;
uniform float uCandlelightVigilDecay;
uniform float uCandlelightVigilOpacity;
`,
    functions: `vec3 candlelightVigil(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float flicker = uCandlelightVigilFlicker;
  float decay = uCandlelightVigilDecay;

  vec3 col = vec3(0.0);

  // Multiple candles
  for (float i = 0.0; i < 5.0; i++) {
    float candleX = -0.4 + i * 0.2;
    vec2 candlePos = vec2(candleX, 0.4 + sin(t * 0.05 + i * 0.5) * 0.05);

    // Flame flicker
    float flameFlicker = 1.0 + sin(t * (8.0 + i * 2.0) + i) * flicker * 0.3 + audio * 0.5;
    float flameX = candlePos.x + sin(t * 3.0 + i) * 0.01 * flicker;
    float flameY = candlePos.y + 0.05 + cos(t * 4.0 + i * 0.5) * 0.01 * flicker;

    // Flame shape
    vec2 toFlame = p - vec2(flameX, flameY);
    float flameDist = length(toFlame);
    float flame = smoothstep(0.04 * flameFlicker, 0.0, flameDist) * smoothstep(0.0, 0.02, toFlame.y + 0.02);

    // Flame color gradient
    vec3 flameBase = getPaletteColor(0.85);
    vec3 flameTip = getPaletteColor(1.0);
    vec3 flameColor = mix(flameBase, flameTip, smoothstep(0.0, 0.04, flameDist));

    // Flame glow
    float flameGlow = (1.0 - smoothstep(0.0, 0.08, flameDist)) * 0.5;

    // Candle body
    float candle = (1.0 - smoothstep(0.01, 0.015, abs(p.x - candlePos.x))) * smoothstep(candlePos.y + 0.15, candlePos.y, p.y);
    vec3 candleColor = getPaletteColor(0.65);
    candleColor = mix(candleColor, getPaletteColor(0.25), decay * 0.7);

    // Wax drip
    float dripX = candlePos.x + sin(t * 0.5 + i * 2.0) * 0.005;
    float drip = (1.0 - smoothstep(0.0, 0.005, abs(p.x - dripX))) * smoothstep(candlePos.y - 0.1, candlePos.y - 0.08, p.y);

    col += flameColor * flame;
    col += flameColor * flameGlow;
    col += candleColor * candle;
    col += candleColor * drip * 0.5;
  }

  // Dark atmosphere
  float darkness = 1.0 - decay * 0.8;
  col *= darkness;

  // Subtle smoke
  float smoke = 0.0;
  for (float i = 0.0; i < 3.0; i++) {
    float smokeX = -0.4 + i * 0.2 + sin(t * 0.3 + i * 0.7) * 0.05;
    float smokeY = 0.5 + t * 0.1 + i * 0.2;
    smoke += (1.0 - smoothstep(0.0, 0.1, length(p - vec2(smokeX, smokeY)))) * 0.1;
  }
  col += getPaletteColor(0.35) * 0.6 * smoke * (1.0 - decay * 0.6);

  return col * uCandlelightVigilOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uCandlelightVigilEnabled > 0.5) color += candlelightVigil(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-gargoyles-awake',
    uniforms: `uniform float uGargoylesAwakeEnabled;
uniform float uGargoylesAwakeAnimation;
uniform float uGargoylesAwakeShadow;
uniform float uGargoylesAwakeOpacity;
`,
    functions: `vec3 gargoylesAwake(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float animation = uGargoylesAwakeAnimation;
  float shadow = uGargoylesAwakeShadow;

  vec3 col = vec3(0.0);

  // Gargoyle silhouettes
  for (float i = 0.0; i < 4.0; i++) {
    float gargoyleX = -0.3 + i * 0.2;
    float gargoyleY = 0.6 + sin(t * 0.08 + i * 0.5) * 0.02 * animation;
    vec2 gargoylePos = vec2(gargoyleX, gargoyleY);

    // Gargoyle body - rough stone shape
    float body = 0.0;
    for (float j = 0.0; j < 6.0; j++) {
      float angle = j * 0.628 + sin(t * 0.1 * animation + i + j) * 0.1;
      float radius = 0.08 + sin(j * 0.8 + i) * 0.02;
      float offsetX = cos(angle) * radius;
      float offsetY = sin(angle) * radius * 0.6;
      body += (1.0 - smoothstep(0.01, 0.03, length(p - gargoylePos - vec2(offsetX, offsetY))));
    }

    // Wings
    float wingAngle = -0.5 + sin(t * 0.2 * animation + i) * 0.3;
    float wingL = (1.0 - smoothstep(0.01, 0.02, length(p - gargoylePos - vec2(cos(wingAngle) * 0.12, sin(wingAngle) * 0.05))));
    float wingR = (1.0 - smoothstep(0.01, 0.02, length(p - gargoylePos - vec2(cos(-wingAngle) * 0.12, sin(-wingAngle) * 0.05))));

    // Eyes
    float eyeX = gargoylePos.x + 0.02 * sin(t * 0.5 * animation);
    float eyeY = gargoylePos.y - 0.02;
    float eye = (1.0 - smoothstep(0.005, 0.008, length(p - vec2(eyeX, eyeY))));

    // Stone color
    vec3 stoneColor = getPaletteColor(0.2) * 0.6;
    vec3 eyeColor = getPaletteColor(0.9);

    // Shadow
    float shadowDist = (1.0 - smoothstep(0.0, 0.15, length(p - gargoylePos - vec2(0.0, 0.1))));
    vec3 shadowColor = vec3(0.0, 0.0, 0.0) * shadowDist * shadow;

    col += stoneColor * (body + wingL + wingR);
    col += eyeColor * eye * (0.3 + audio * 0.7) * animation;
    col += shadowColor;
  }

  // Background texture
  float texture = hash21(floor(p * 30.0)) * 0.05;
  col += getPaletteColor(0.1) * 0.4 + texture;

  return col * uGargoylesAwakeOpacity * (1.0 + audio * 0.4);
}`,
    mainCall: `  if (uGargoylesAwakeEnabled > 0.5) color += gargoylesAwake(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-crypt-shadows',
    uniforms: `uniform float uCryptShadowsEnabled;
uniform float uCryptShadowsDepth;
uniform float uCryptShadowsMovement;
uniform float uCryptShadowsOpacity;
`,
    functions: `vec3 cryptShadows(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float depth = uCryptShadowsDepth;
  float movement = uCryptShadowsMovement;

  vec3 col = vec3(0.0);

  // Deep darkness
  col += getPaletteColor(0.05) * 0.15;

  // Moving shadows
  for (float i = 0.0; i < depth * 5.0; i++) {
    float shadowX = hash21(vec2(i, 0.0));
    float shadowY = hash21(vec2(0.0, i));
    float shadowSpeed = 0.1 + i * 0.05;

    vec2 shadowPos = vec2(
      shadowX + sin(t * shadowSpeed * movement) * 0.2,
      shadowY + cos(t * shadowSpeed * movement * 0.7) * 0.15
    );

    // Shadow entity
    float shadowSize = 0.1 + i * 0.02;
    float shadowDist = length(p - shadowPos);

    // Shadow shape
    float shadowShape = (1.0 - smoothstep(0.0, shadowSize, shadowDist));

    // Shadow wisps
    float wisp = 0.0;
    for (float j = 0.0; j < 3.0; j++) {
      float wispAngle = j * 2.094 + t * 0.5;
      float wispX = cos(wispAngle) * shadowSize * 0.5;
      float wispY = sin(wispAngle) * shadowSize * 0.5;
      wisp += (1.0 - smoothstep(0.0, 0.03, length(p - shadowPos - vec2(wispX, wispY))));
    }

    // Dark shadow color
    vec3 shadowColor = vec3(0.0, 0.0, 0.0);

    // Audio-reactive shadow intensity
    float shadowIntensity = 0.5 + audio * 0.5;

    col += shadowColor * shadowShape * shadowIntensity * 0.3;
    col += shadowColor * wisp * shadowIntensity * 0.2;
  }

  // Crypt pillars
  for (float i = 0.0; i < 6.0; i++) {
    float pillarX = 0.1 + i * 0.15;
    float pillar = (1.0 - smoothstep(0.0, 0.03, abs(p.x - pillarX))) * smoothstep(0.0, 0.8, p.y);

    // Pillar texture
    float pillarTexture = sin(p.y * 20.0 + i) * 0.02;

    vec3 pillarColor = getPaletteColor(0.1) * 0.25 + pillarTexture;
    col += pillarColor * pillar;
  }

  // Subtle light beams
  for (float i = 0.0; i < 2.0; i++) {
    float beamAngle = 0.5 + sin(t * 0.1 + i * 1.5) * 0.3;
    float beamWidth = 0.05 + audio * 0.03;
    float beam = (1.0 - smoothstep(0.0, beamWidth, abs(p.x - 0.5 - sin(p.y * 0.5 + t * 0.05 + i) * 0.1)));

    vec3 beamColor = getPaletteColor(0.3) * 0.35 * (0.3 + audio * 0.3);
    col += beamColor * beam * (1.0 - depth * 0.5);
  }

  return col * uCryptShadowsOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uCryptShadowsEnabled > 0.5) color += cryptShadows(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-gothic-rose',
    uniforms: `uniform float uGothicRoseEnabled;
uniform float uGothicRoseDecay;
uniform float uGothicRoseThorns;
uniform float uGothicRoseOpacity;
`,
    functions: `vec3 gothicRose(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float decay = uGothicRoseDecay;
  float thorns = uGothicRoseThorns;

  vec3 col = vec3(0.0);

  // Multiple roses
  for (float i = 0.0; i < 4.0; i++) {
    float roseX = -0.3 + i * 0.2 + sin(t * 0.1 + i * 0.5) * 0.05;
    float roseY = 0.5 + cos(t * 0.08 + i * 0.7) * 0.05;
    vec2 rosePos = vec2(roseX, roseY);

    // Rose petals
    float rose = 0.0;
    for (float j = 0.0; j < 8.0; j++) {
      float petalAngle = (j / 8.0) * 6.28318 + t * 0.05 * (1.0 - decay);
      float petalSize = 0.05 + j * 0.005;
      float petalX = cos(petalAngle) * petalSize;
      float petalY = sin(petalAngle) * petalSize * 0.7;

      float petal = (1.0 - smoothstep(0.01, 0.02, length(p - rosePos - vec2(petalX, petalY))));
      rose += petal;
    }

    // Rose center
    float center = (1.0 - smoothstep(0.01, 0.015, length(p - rosePos)));

    // Dark rose color
    vec3 roseColor = getPaletteColor(0.55);
    roseColor = mix(roseColor, getPaletteColor(0.1), decay * 0.8);

    // Center color
    vec3 centerColor = getPaletteColor(0.75);

    // Thorns
    float thornCount = thorns * 3.0;
    for (float j = 0.0; j < thornCount; j++) {
      float thornAngle = (j / thornCount) * 6.28318 + t * 0.1;
      float thornDist = 0.08;
      float thornX = rosePos.x + cos(thornAngle) * thornDist;
      float thornY = rosePos.y + sin(thornAngle) * thornDist;
      float thorn = (1.0 - smoothstep(0.002, 0.005, length(p - vec2(thornX, thornY))));

      col += getPaletteColor(0.3) * 0.5 * thorn;
    }

    // Falling petals
    float fallingPetals = 0.0;
    for (float j = 0.0; j < decay * 5.0; j++) {
      float petalFallX = roseX + sin(t * 0.3 + j * 0.8) * 0.1;
      float petalFallY = roseY + 0.2 + fract(t * 0.2 + j * 0.5) * 0.5;
      float petalFall = (1.0 - smoothstep(0.01, 0.015, length(p - vec2(petalFallX, petalFallY))));
      fallingPetals += petalFall;
    }

    col += roseColor * rose;
    col += centerColor * center * 0.5;
    col += roseColor * fallingPetals * 0.3;
  }

  // Vine texture
  float vine = 0.0;
  for (float i = 0.0; i < 10.0; i++) {
    float vineY = i * 0.1;
    float vineX = sin(vineY * 10.0 + t * 0.05) * 0.1;
    vine += (1.0 - smoothstep(0.004, 0.008, abs(p.x - vineX - 0.5))) * (1.0 - smoothstep(0.0, 0.05, abs(p.y - vineY)));
  }
  col += getPaletteColor(0.2) * 0.5 * vine;

  return col * uGothicRoseOpacity * (1.0 + audio * 0.2);
}`,
    mainCall: `  if (uGothicRoseEnabled > 0.5) color += gothicRose(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-eternal-darkness',
    uniforms: `uniform float uEternalDarknessEnabled;
uniform float uEternalDarknessVoid;
uniform float uEternalDarknessTraces;
uniform float uEternalDarknessOpacity;
`,
    functions: `vec3 eternalDarkness(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float voidParam = uEternalDarknessVoid;
  float traces = uEternalDarknessTraces;

  vec3 col = vec3(0.0);

  // Pure black void
  col += vec3(0.0, 0.0, 0.0) * voidParam;

  // Subtle traces of gothic elements
  for (float i = 0.0; i < traces * 5.0; i++) {
    float traceX = hash21(vec2(i, 0.0));
    float traceY = hash21(vec2(0.0, i));
    vec2 tracePos = vec2(traceX, traceY);

    // Faint gothic symbols
    float symbolSize = 0.02 + i * 0.003;
    float symbol = (1.0 - smoothstep(0.0, symbolSize, length(p - tracePos)));

    // Very dark color
    vec3 traceColor = getPaletteColor(0.1) * 0.15;

    // Audio-reactive visibility
    float visibility = 0.1 + audio * 0.9;

    col += traceColor * symbol * visibility * 0.2;
  }

  // Subtle fog
  float fog = 0.0;
  for (float i = 0.0; i < 3.0; i++) {
    float fogX = sin(t * 0.05 + i * 1.3) * 0.5;
    float fogY = 0.5 + cos(t * 0.03 + i * 1.7) * 0.4;
    fog += (1.0 - smoothstep(0.0, 0.3, length(p - vec2(fogX, fogY)))) * 0.05;
  }
  col += getPaletteColor(0.05) * 0.2 * fog * (1.0 - voidParam * 0.8);

  // Occasional flash of gothic element
  float flash = smoothstep(0.995, 1.0, sin(t * 0.5 + audio * 2.0));
  vec2 flashPos = vec2(0.5, 0.5);
  float flashElement = (1.0 - smoothstep(0.0, 0.1, length(p - flashPos))) * flash;
  col += getPaletteColor(0.4) * 0.4 * flashElement * (1.0 - voidParam * 0.5);

  return col * uEternalDarknessOpacity * (1.0 + audio * 0.1);
}`,
    mainCall: `  if (uEternalDarknessEnabled > 0.5) color += eternalDarkness(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-pixel-dust',
    uniforms: `uniform float uPixelDustEnabled;
uniform float uPixelDustDensity;
uniform float uPixelDustPixelSize;
uniform float uPixelDustOpacity;
`,
    functions: `vec3 pixelDust(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float density = uPixelDustDensity;
  float pixelSize = uPixelDustPixelSize;

  vec3 col = vec3(0.0);

  // Pixel quantization
  vec2 pixelatedUV = floor(p / pixelSize) * pixelSize;

  // Floating pixel particles
  for (float i = 0.0; i < density * 30.0; i++) {
    float pixelX = hash21(vec2(i, 0.0));
    float pixelY = hash21(vec2(0.0, i));
    vec2 pixelPos = vec2(pixelX, pixelY);

    // Drifting movement
    float driftX = sin(t * 0.3 + i * 0.7) * 0.1;
    float driftY = cos(t * 0.2 + i * 0.9) * 0.08;
    pixelPos += vec2(driftX, driftY);

    // Pixelate position
    vec2 pixelatedPos = floor(pixelPos / pixelSize) * pixelSize;

    // Pixel brightness
    float brightness = hash21(vec2(i, t * 0.5));

    // 8-bit color palette
    float colorIndex = hash21(vec2(i, 0.0));
    vec3 pixelColor = getPaletteColor(colorIndex * 0.75 + 0.2);

    // Pixel shape
    float pixel = (1.0 - smoothstep(0.0, pixelSize, length(pixelatedUV - pixelatedPos)));

    // Audio-reactive intensity
    float intensity = 0.3 + audio * 0.7 + brightness * 0.2;

    col += pixelColor * pixel * intensity * 0.3;
  }

  // Add scanline effect
  float scanline = sin(p.y * 50.0) * 0.05;
  col *= 1.0 + scanline;

  return col * uPixelDustOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uPixelDustEnabled > 0.5) color += pixelDust(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-retro-starfield',
    uniforms: `uniform float uRetroStarfieldEnabled;
uniform float uRetroStarfieldSpeed;
uniform float uRetroStarfieldSize;
uniform float uRetroStarfieldOpacity;
`,
    functions: `vec3 retroStarfield(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float speed = uRetroStarfieldSpeed;
  float starSize = uRetroStarfieldSize;

  vec3 col = getPaletteColor(0.05) * 0.2;

  // Multiple layers of stars
  for (float layer = 0.0; layer < 3.0; layer++) {
    float layerSpeed = speed * (layer + 1.0) * 0.1;
    float layerDepth = 1.0 - layer * 0.3;

    for (float i = 0.0; i < 50.0; i++) {
      float starX = hash21(vec2(i, layer));
      float starY = hash21(vec2(layer, i));

      // Horizontal scrolling
      starX = fract(starX - t * layerSpeed * 0.5);

      vec2 starPos = vec2(starX, starY);

      // Pixelate star position
      vec2 pixelatedPos = floor(starPos / starSize) * starSize;

      // Star brightness
      float brightness = 0.5 + 0.5 * sin(t * 2.0 + i + layer);

      // Star color (retro palette)
      vec3 starColor = getPaletteColor(0.8 + hash21(vec2(i, layer)) * 0.2);

      // Star shape (pixel)
      float star = (1.0 - smoothstep(0.0, starSize, length(p - pixelatedPos)));

      // Audio-reactive brightness
      float audioBoost = audio * 0.5;

      col += starColor * star * brightness * layerDepth * (1.0 + audioBoost) * 0.3;
    }
  }

  // Add scanlines
  float scanline = sin(p.y * 40.0) * 0.03;
  col *= 1.0 - scanline;

  return col * uRetroStarfieldOpacity * (1.0 + audio * 0.2);
}`,
    mainCall: `  if (uRetroStarfieldEnabled > 0.5) color += retroStarfield(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-8bit-grid',
    uniforms: `uniform float u8BitGridEnabled;
uniform float u8BitGridOpacity;
uniform float u8BitGridSpeed;
uniform float u8BitGridPixelSize;
`,
    functions: `vec3 eightBitGrid(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float gridSpeed = u8BitGridSpeed;
  float pixelSize = u8BitGridPixelSize;

  vec3 col = vec3(0.0);

  // Pixelate UV
  vec2 pixelatedUV = floor(p / pixelSize) * pixelSize;

  // Grid pattern
  vec2 gridUV = pixelatedUV;
  float gridSize = 0.1;
  vec2 grid = floor(gridUV / gridSize);
  vec2 cell = fract(gridUV / gridSize);

  // Grid lines
  float gridLine = step(0.9, cell.x) + step(0.9, cell.y);

  // Animated grid cells
  float cellPattern = hash21(grid);
  float cellAnimation = sin(t * gridSpeed + grid.x + grid.y) * 0.5 + 0.5;

  // Retro color palette
  vec3 gridColor = getPaletteColor(hash21(grid));

  // Cell fill
  float cellFill = cellPattern * cellAnimation;

  // Audio-reactive intensity
  float audioIntensity = audio * 0.7;

  // Grid line color
  vec3 lineColor = getPaletteColor(0.5) * 0.4;

  col += gridColor * cellFill * 0.3;
  col += lineColor * gridLine * 0.5;
  col += gridColor * gridLine * (0.3 + audioIntensity);

  // Pixel effect
  col = floor(col * 4.0) / 4.0;

  return col * u8BitGridOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (u8BitGridEnabled > 0.5) color += eightBitGrid(effectUv, uTime, mid);
`,
  },

  {
    id: 'gen-arcade-invaders',
    uniforms: `uniform float uArcadeInvadersEnabled;
uniform float uArcadeInvadersDensity;
uniform float uArcadeInvadersAnimation;
uniform float uArcadeInvadersOpacity;
`,
    functions: `vec3 arcadeInvaders(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float density = uArcadeInvadersDensity;
  float animation = uArcadeInvadersAnimation;

  vec3 col = vec3(0.0);

  // Invader grid
  float gridSize = 0.15;
  vec2 grid = floor(p / gridSize);
  vec2 cell = fract(p / gridSize);

  // Invader movement
  float moveX = sin(t * 0.5 * animation) * 0.1;
  float moveY = floor(t * 0.3 * animation) * gridSize * 0.1;

  // Create invaders
  for (float i = 0.0; i < density * 10.0; i++) {
    float invaderX = fract(hash21(vec2(i, 0.0)) + moveX);
    float invaderY = fract(hash21(vec2(0.0, i)) - moveY);

    vec2 invaderPos = vec2(invaderX, invaderY);
    vec2 invaderGrid = floor(p / gridSize) - floor(invaderPos / gridSize);

    // Invader sprite (simple 5x5 pattern)
    float invader = 0.0;
    float invaderCenterX = 0.5;
    float invaderCenterY = 0.5;
    vec2 localUV = (cell - vec2(invaderCenterX, invaderCenterY)) * 10.0;

    // Simple invader shape
    float body = (1.0 - smoothstep(0.0, 0.3, abs(localUV.x))) * (1.0 - smoothstep(0.0, 0.4, abs(localUV.y)));
    float arms = (1.0 - smoothstep(0.0, 0.2, abs(abs(localUV.x) - 0.8))) * (1.0 - smoothstep(0.0, 0.2, abs(localUV.y - 0.6)));
    float legs = (1.0 - smoothstep(0.0, 0.15, abs(abs(localUV.x) - 0.5))) * (1.0 - smoothstep(0.0, 0.2, abs(localUV.y + 0.7)));

    float invaderShape = max(body, max(arms, legs));

    // Invader color
    float colorIndex = hash21(vec2(i, t));
    vec3 invaderColor = colorIndex < 0.5 ? getPaletteColor(0.35) : getPaletteColor(0.85);

    // Animation
    float wave = sin(t * 3.0 + i) * 0.1;

    // Audio-reactive intensity
    float audioBoost = audio * 0.5;

    col += invaderColor * invaderShape * (1.0 + wave + audioBoost) * 0.3;
  }

  // Background grid
  float bgGrid = step(0.95, fract(p.x / gridSize)) + step(0.95, fract(p.y / gridSize));
  col += getPaletteColor(0.15) * 0.6 * bgGrid;

  return col * uArcadeInvadersOpacity * (1.0 + audio * 0.4);
}`,
    mainCall: `  if (uArcadeInvadersEnabled > 0.5) color += arcadeInvaders(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-power-up-pulse',
    uniforms: `uniform float uPowerUpPulseEnabled;
uniform float uPowerUpPulseIntensity;
uniform float uPowerUpPulseSpeed;
uniform float uPowerUpPulseOpacity;
`,
    functions: `vec3 powerUpPulse(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float intensity = uPowerUpPulseIntensity;
  float speed = uPowerUpPulseSpeed;

  vec3 col = vec3(0.0);

  // Power-up orbs
  for (float i = 0.0; i < 5.0; i++) {
    float orbX = 0.2 + i * 0.15;
    float orbY = 0.5 + sin(t * speed + i * 0.8) * 0.2;

    vec2 orbPos = vec2(orbX, orbY);
    float toOrb = length(p - orbPos);

    // Orb size with pulse
    float orbSize = 0.05 + sin(t * 3.0 + i) * 0.01 * intensity;

    // Orb glow
    float orbGlow = smoothstep(orbSize * 2.0, 0.0, toOrb);
    float orbCore = (1.0 - smoothstep(0.0, orbSize, toOrb));

    // Power-up colors
    float colorIndex = i / 5.0;
    vec3 orbColor = getPaletteColor(colorIndex * 0.7 + 0.15);

    // Audio-reactive pulse
    float audioPulse = sin(t * 5.0 + i + audio * 3.0) * 0.5 + 0.5;

    col += orbColor * orbGlow * intensity * 0.3;
    col += orbColor * orbCore * (0.5 + audioPulse * 0.5);

    // Sparkle effect
    float sparkle = (1.0 - smoothstep(0.0, 0.005, length(p - orbPos - vec2(sin(t * 10.0 + i) * 0.02, cos(t * 10.0 + i * 1.5) * 0.02))));
    col += getPaletteColor(1.0) * sparkle * 0.5;
  }

  // Background gradient
  float bgGradient = smoothstep(0.0, 1.0, p.y);
  col += getPaletteColor(0.1) * 0.3 * bgGradient;

  return col * uPowerUpPulseOpacity * (1.0 + audio * 0.4);
}`,
    mainCall: `  if (uPowerUpPulseEnabled > 0.5) color += powerUpPulse(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-dungeon-tiles',
    uniforms: `uniform float uDungeonTilesEnabled;
uniform float uDungeonTilesPattern;
uniform float uDungeonTilesAnimation;
uniform float uDungeonTilesOpacity;
`,
    functions: `vec3 dungeonTiles(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float pattern = uDungeonTilesPattern;
  float animation = uDungeonTilesAnimation;

  vec3 col = vec3(0.0);

  // Tile grid
  float tileSize = 0.08;
  vec2 tile = floor(p / tileSize);
  vec2 cell = fract(p / tileSize);

  // Dungeon floor pattern
  float tileType = hash21(tile);
  float floorPattern = mod(tile.x + tile.y, 2.0);

  // Tile colors
  vec3 floorColor1 = getPaletteColor(0.15) * 0.5;
  vec3 floorColor2 = getPaletteColor(0.25) * 0.6;
  vec3 wallColor = getPaletteColor(0.1) * 0.4;

  // Tile texture
  float texture = hash21(floor(cell * 5.0)) * 0.1;

  // Animated tiles
  float tileAnim = sin(t * animation + tile.x + tile.y) * 0.5 + 0.5;

  // Floor tiles — tileAnim brightens the active cell slightly
  vec3 tileColor = mix(floorColor1, floorColor2, floorPattern);
  tileColor *= 0.9 + tileAnim * 0.1;

  // Wall tiles
  if (tileType > pattern) {
    tileColor = wallColor;
    // Wall texture
    tileColor += getPaletteColor(0.35) * 0.06 * texture;
  }

  // Torch effect (animated light)
  for (float i = 0.0; i < 3.0; i++) {
    float torchX = 0.2 + i * 0.3;
    float torchY = 0.5 + sin(t * 0.5 + i) * 0.1;
    vec2 torchPos = vec2(torchX, torchY);

    float torchDist = length(p - torchPos);
    float torchGlow = (1.0 - smoothstep(0.0, 0.15, torchDist));

    // Torch flicker
    float flicker = sin(t * 8.0 + i * 2.0) * 0.3 + 0.7;

    // Audio-reactive torch
    float audioBoost = audio * 0.5;

    vec3 torchColor = getPaletteColor(0.9) * flicker * (1.0 + audioBoost);
    tileColor += torchColor * torchGlow * 0.3;
  }

  col += tileColor;

  // Pixel effect
  col = floor(col * 8.0) / 8.0;

  return col * uDungeonTilesOpacity * (1.0 + audio * 0.2);
}`,
    mainCall: `  if (uDungeonTilesEnabled > 0.5) color += dungeonTiles(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-chiptune-wave',
    uniforms: `uniform float uChiptuneWaveEnabled;
uniform float uChiptuneWaveBits;
uniform float uChiptuneWaveSpeed;
uniform float uChiptuneWaveOpacity;
`,
    functions: `vec3 chiptuneWave(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float bits = uChiptuneWaveBits;
  float speed = uChiptuneWaveSpeed;

  vec3 col = vec3(0.0);

  // Multiple audio-reactive waves
  for (float i = 0.0; i < bits; i++) {
    float waveY = 0.5 + sin(p.x * (5.0 + i * 2.0) + t * speed * (1.0 + i * 0.2)) * 0.1;

    // Audio modulation
    float audioMod = audio * 0.2;
    waveY += sin(p.x * (3.0 + i) + t * speed * 0.5) * audioMod;

    // Wave thickness
    float waveThickness = 0.02 + sin(t * 2.0 + i) * 0.01;

    // Wave line
    float wave = (1.0 - smoothstep(0.0, waveThickness, abs(p.y - waveY)));

    // 8-bit color palette
    float colorIndex = i / bits;
    vec3 waveColor = getPaletteColor(colorIndex);

    // Wave intensity
    float intensity = 0.5 + audio * 0.5;

    col += waveColor * wave * intensity * 0.4;
  }

  // Background grid
  float bgGrid = step(0.95, fract(p.x * 10.0)) + step(0.95, fract(p.y * 10.0));
  col += getPaletteColor(0.1) * 0.4 * bgGrid;

  // Pixel effect
  col = floor(col * 4.0) / 4.0;

  return col * uChiptuneWaveOpacity * (1.0 + audio * 0.5);
}`,
    mainCall: `  if (uChiptuneWaveEnabled > 0.5) color += chiptuneWave(effectUv, uTime, high);
`
  },

  {
    id: 'gen-score-counter',
    uniforms: `uniform float uScoreCounterEnabled;
uniform float uScoreCounterDigits;
uniform float uScoreCounterAnimation;
uniform float uScoreCounterOpacity;
`,
    functions: `vec3 scoreCounter(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float digits = uScoreCounterDigits;
  float animation = uScoreCounterAnimation;

  vec3 col = getPaletteColor(0.05) * 0.15;

  // Score display
  float score = fract(t * animation * 0.1) * 1000000.0;

  // Digit positions
  float digitWidth = 0.05;
  float startX = 0.2;

  for (float i = 0.0; i < digits; i++) {
    float digitX = startX + i * digitWidth;
    float digitY = 0.5;

    vec2 digitPos = vec2(digitX, digitY);
    vec2 digitUV = (p - digitPos) / digitWidth;

    // Digit value
    float digitValue = mod(floor(score / pow(10.0, digits - 1.0 - i)), 10.0);

    // 7-segment display simulation
    float segments = 0.0;

    // Segments (simplified)
    if (digitValue != 1.0 && digitValue != 4.0) segments += (1.0 - smoothstep(0.0, 0.1, abs(digitUV.y - 0.3))) * (1.0 - smoothstep(0.0, 0.6, abs(digitUV.x)));
    if (digitValue != 5.0 && digitValue != 6.0) segments += (1.0 - smoothstep(0.0, 0.1, abs(digitUV.y - 0.3))) * (1.0 - smoothstep(0.0, 0.6, abs(digitUV.x - 1.0)));
    if (digitValue != 2.0) segments += (1.0 - smoothstep(0.0, 0.1, abs(digitUV.y))) * (1.0 - smoothstep(0.0, 0.6, abs(digitUV.x - 0.5)));
    if (digitValue != 1.0 && digitValue != 2.0 && digitValue != 3.0 && digitValue != 7.0) segments += (1.0 - smoothstep(0.0, 0.6, abs(digitUV.y - 0.15))) * (1.0 - smoothstep(0.0, 0.1, abs(digitUV.x - 0.5)));
    if (digitValue != 0.0 && digitValue != 6.0 && digitValue != 8.0) segments += (1.0 - smoothstep(0.0, 0.6, abs(digitUV.y - 0.45))) * (1.0 - smoothstep(0.0, 0.1, abs(digitUV.x - 0.5)));
    if (digitValue != 1.0 && digitValue != 3.0 && digitValue != 4.0 && digitValue != 5.0 && digitValue != 7.0 && digitValue != 9.0) segments += (1.0 - smoothstep(0.0, 0.6, abs(digitUV.y - 0.15))) * (1.0 - smoothstep(0.0, 0.1, abs(digitUV.x)));
    if (digitValue != 0.0 && digitValue != 2.0 && digitValue != 6.0 && digitValue != 8.0) segments += (1.0 - smoothstep(0.0, 0.6, abs(digitUV.y - 0.45))) * (1.0 - smoothstep(0.0, 0.1, abs(digitUV.x - 1.0)));

    // Digit color
    vec3 digitColor = getPaletteColor(0.95);

    // Audio-reactive glow
    float audioGlow = audio * 0.3;

    col += digitColor * segments * (1.0 + audioGlow) * 0.5;
  }

  // Score label
  float labelY = 0.6;
  vec3 labelColor = getPaletteColor(0.75);
  float label = (1.0 - smoothstep(0.0, 0.15, abs(p.y - labelY))) * (1.0 - smoothstep(0.0, 0.2, abs(p.x - 0.5)));
  col += labelColor * label * 0.3;

  return col * uScoreCounterOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uScoreCounterEnabled > 0.5) color += scoreCounter(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-pixel-rain',
    uniforms: `uniform float uPixelRainEnabled;
uniform float uPixelRainDensity;
uniform float uPixelRainSpeed;
uniform float uPixelRainOpacity;
`,
    functions: `vec3 pixelRain(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float density = uPixelRainDensity;
  float speed = uPixelRainSpeed;

  vec3 col = getPaletteColor(0.05) * 0.15;

  // Falling pixels
  for (float i = 0.0; i < density * 20.0; i++) {
    float pixelX = hash21(vec2(i, 0.0));
    float pixelY = fract(hash21(vec2(0.0, i)) + t * speed * (0.5 + hash21(vec2(i, t))));

    vec2 pixelPos = vec2(pixelX, pixelY);

    // Pixel size
    float pixelSize = 0.02;

    // Pixel quantization
    vec2 pixelatedPos = floor(pixelPos / pixelSize) * pixelSize;
    vec2 pixelatedUV = floor(p / pixelSize) * pixelSize;

    // Trail effect
    float trail = smoothstep(0.0, 0.2, pixelY) * (1.0 - smoothstep(0.2, 0.4, pixelY));

    // Pixel brightness
    float brightness = hash21(vec2(i, t * 0.5));

    // Pixel color (Matrix-style but game-colored)
    float colorIndex = hash21(vec2(i, 0.0));
    vec3 pixelColor = getPaletteColor(colorIndex * 0.6 + 0.15);

    // Audio-reactive intensity
    float audioIntensity = audio * 0.5;

    // Pixel shape
    float pixel = (1.0 - smoothstep(0.0, pixelSize, length(pixelatedUV - pixelatedPos)));

    col += pixelColor * pixel * brightness * trail * (1.0 + audioIntensity) * 0.3;
  }

  // Scanlines
  float scanline = sin(p.y * 30.0) * 0.03;
  col *= 1.0 - scanline;

  return col * uPixelRainOpacity * (1.0 + audio * 0.4);
}`,
    mainCall: `  if (uPixelRainEnabled > 0.5) color += pixelRain(effectUv, uTime, mid);
`
  },

  // ── Category 1: Generators with actual shader code in glRenderer.ts ──────────

  {
    id: 'gen-particles',
    uniforms: `uniform float uParticlesEnabled;
uniform float uParticleDensity;
uniform float uParticleSpeed;
uniform float uParticleSize;
uniform float uParticleGlow;
uniform float uParticleTurbulence;
uniform float uParticleAudioLift;
`,
    functions: `float particleField(vec2 uv, float t, float density, float speed, float size) {
  float grid = mix(18.0, 90.0, density);
  float audio = (uRms * 0.4 + uPeak * 0.6) * uParticleAudioLift;
  vec2 drift = vec2(t * 0.02 * (0.2 + speed), t * 0.015 * (0.2 + speed));
  vec2 turb = vec2(
      sin(uv.y * 4.0 + t * 0.5),
      cos(uv.x * 4.0 + t * 0.5)
  ) * uParticleTurbulence * 0.5;
  vec2 gv = uv * grid + drift + turb;
  vec2 cell = floor(gv);
  vec2 f = fract(gv);
  float rnd = hash21(cell);
  vec2 pos = vec2(hash21(cell + 1.3), hash21(cell + 9.1));
  pos = 0.2 + 0.6 * pos;
  // twinkle clamped >= 0: the raw 0.4 + 0.6*sin(...) + audio went NEGATIVE
  // half the cycle, and additive negative color subtracts light — the field
  // read as black under real audio (user report, scene 048).
  float twinkle = max(0.0, 0.45 + 0.55 * sin(t * (1.5 + rnd * 2.5) + rnd * 6.2831) + audio);
  float radius = mix(0.05, 0.015, density) * mix(1.4, 0.6, size);
  float d = distance(f, pos);
  float spark = (1.0 - smoothstep(0.0, radius, d));
  return spark * twinkle;
}
`,
    mainCall: `  if (uParticlesEnabled > 0.5) color += getPaletteColor(0.5) * particleField(effectUv, uTime, uParticleDensity, uParticleSpeed, uParticleSize) * uParticleGlow * (0.5 + uRms * 0.8);
`,
  },

  {
    id: 'gen-sdf',
    uniforms: `uniform float uSdfEnabled;
uniform float uSdfShape;
uniform float uSdfScale;
uniform float uSdfEdge;
uniform float uSdfGlow;
uniform float uSdfRotation;
uniform float uSdfFill;
uniform vec3 uSdfColor;
uniform float uInternalSource;
uniform float uAdvancedSdfEnabled;
uniform vec3 uCameraPos;
uniform vec3 uCameraTarget;
uniform float uCameraFov;
uniform vec3 uSdfLightDir;
uniform vec3 uSdfLightColor;
uniform float uSdfLightIntensity;
uniform float uSdfAoEnabled;
uniform float uSdfShadowsEnabled;
`,
    functions: ``,
    mainCall: `  if (uSdfEnabled > 0.5) {
    vec2 centered = effectUv * 2.0 - 1.0;
    if (uAdvancedSdfEnabled > 0.5) {
      vec2 uv = centered * vec2(uAspect, 1.0);
      vec3 ro = uCameraPos;
      vec3 rd = getRayDirection(uv, ro, uCameraTarget, uCameraFov);
      float t = 0.0; vec2 res = vec2(0.0); bool hit = false;
      for (float i = 0.0; i < 64.0; i += 1.0) {
        vec3 p = ro + rd * t; res = advancedSdfMap(p);
        if (res.x < 0.001) { hit = true; break; }
        if (t > 10.0) break;
        t += res.x;
      }
      if (hit) {
        vec3 p = ro + rd * t, n = calcSdfNormal(p), l = normalize(uSdfLightDir);
        float diff = max(dot(n, l), 0.0) * uSdfLightIntensity;
        float amb = 0.2;
        float shadow = uSdfShadowsEnabled > 0.5 ? calcSdfShadow(p, l, 8.0) : 1.0;
        float ao = uSdfAoEnabled > 0.5 ? calcSdfAO(p, n) : 1.0;
        vec3 lighting = uSdfLightColor * (diff * shadow + amb) * ao;
        float spec = pow(max(dot(reflect(-l, n), -rd), 0.0), 32.0) * 0.5 * shadow;
        vec3 baseCol = getSdfColor(res.y);
        if (uInternalSource > 0.5) {
            float sampleVal = getWaveform(fract(res.y * 0.123 + uTime * 0.1));
            baseCol = mix(baseCol, vec3(sampleVal), 0.5);
        }
        baseCol *= uSdfColor;
        color += (baseCol * lighting + spec + (1.0 - smoothstep(0.0, 0.1, res.x)) * uSdfGlow) * uSdfFill;
      }
    } else {
      centered = rotate2d(centered, uSdfRotation);
      float scale = mix(0.2, 0.9, uSdfScale);
      float sdfValue;
      if (uSdfShape < 0.5) sdfValue = sdCircle(centered, scale);
      else if (uSdfShape < 1.5) sdfValue = sdBox(centered, vec2(scale));
      else if (uSdfShape < 2.5) sdfValue = sdEquilateralTriangle(centered, scale);
      else if (uSdfShape < 3.5) sdfValue = sdHexagon(centered, scale);
      else if (uSdfShape < 4.5) sdfValue = sdStar(centered, scale, 5, 2.0);
      else sdfValue = sdRing(centered, scale, uSdfEdge * 0.5);
      color += uSdfColor * max((1.0 - smoothstep(-0.02, 0.02, sdfValue)) * uSdfFill, smoothstep(uSdfEdge + 0.02, 0.0, abs(sdfValue)) * uSdfGlow) * (0.85 + uPeak * 0.6);
    }
  }
`,
  },

  {
    id: 'gen-sdf-scene',
    uniforms: `uniform float uSdfSceneEnabled;
`,
    functions: ``,
    mainCall: `  if (uSdfSceneEnabled > 0.5) color += vec3(0.0); // Advanced SDF rendering handled by gen-sdf block
`,
  },

  {
    id: 'gen-infinite-wormhole',
    uniforms: `uniform float uWormholeEnabled;
uniform float uWormholeOpacity;
uniform float uWormholeSpeed;
uniform float uWormholeWeave;
uniform float uWormholeIter;
`,
    functions: `vec3 infiniteWormhole(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  float iter = max(2.0, uWormholeIter);
  float speed = uWormholeSpeed;
  float weave = uWormholeWeave;
  float depth = 1.0 / (r + 0.05);
  vec3 col = vec3(0.0);
  for (float i = 1.0; i <= 6.0; i += 1.0) {
    if (i > iter) break;
    float phase = depth * i * 0.4 - t * speed * (0.3 + i * 0.07);
    float twist = a + depth * weave * i * 0.3 + t * speed * 0.2;
    float ring = (1.0 - smoothstep(0.0, 0.04, abs(fract(phase) - 0.5) - 0.44));
    col += getPaletteColor(fract(i * 0.17 + twist * 0.1 + t * 0.05 + audio * 0.3)) * ring * (0.6 + audio * 0.6);
  }
  float vignette = (1.0 - smoothstep(0.1, 1.2, r));
  return col * vignette * uWormholeOpacity;
}
`,
    mainCall: `  if (uWormholeEnabled > 0.5) {
    color += infiniteWormhole(effectUv, uTime, low);
  }
`,
  },

  // ── Category 2: Variant generators (unique enabled uniform, no-op stub) ──────

  {
    id: 'variant-plasma-vortex',
    uniforms: `uniform float uVariantPlasmaVortexEnabled;
uniform float uVariantPlasmaVortexOpacity;
`,
    functions: `vec3 variantPlasmaVortex(vec2 uv, float t, float audio) { return vec3(0.0); }
`,
    mainCall: `  if (uVariantPlasmaVortexEnabled > 0.5) color += variantPlasmaVortex(effectUv, uTime, mid) * uVariantPlasmaVortexOpacity;
`,
  },

  {
    id: 'variant-plasma-liquid',
    uniforms: `uniform float uVariantPlasmaLiquidEnabled;
uniform float uVariantPlasmaLiquidOpacity;
`,
    functions: `vec3 variantPlasmaLiquid(vec2 uv, float t, float audio) { return vec3(0.0); }
`,
    mainCall: `  if (uVariantPlasmaLiquidEnabled > 0.5) color += variantPlasmaLiquid(effectUv, uTime, mid) * uVariantPlasmaLiquidOpacity;
`,
  },

  {
    id: 'variant-spectrum-neon',
    uniforms: `uniform float uVariantSpectrumNeonEnabled;
uniform float uVariantSpectrumNeonOpacity;
`,
    functions: `vec3 variantSpectrumNeon(vec2 uv, float t, float audio) { return vec3(0.0); }
`,
    mainCall: `  if (uVariantSpectrumNeonEnabled > 0.5) color += variantSpectrumNeon(effectUv, uTime, mid) * uVariantSpectrumNeonOpacity;
`,
  },

  {
    id: 'variant-origami-canyon',
    uniforms: `uniform float uVariantOrigamiCanyonEnabled;
uniform float uVariantOrigamiCanyonOpacity;
`,
    functions: `vec3 variantOrigamiCanyon(vec2 uv, float t, float audio) { return vec3(0.0); }
`,
    mainCall: `  if (uVariantOrigamiCanyonEnabled > 0.5) color += variantOrigamiCanyon(effectUv, uTime, mid) * uVariantOrigamiCanyonOpacity;
`,
  },

  {
    id: 'variant-glyph-orbit',
    uniforms: `uniform float uVariantGlyphOrbitEnabled;
uniform float uVariantGlyphOrbitOpacity;
`,
    functions: `vec3 variantGlyphOrbit(vec2 uv, float t, float audio) { return vec3(0.0); }
`,
    mainCall: `  if (uVariantGlyphOrbitEnabled > 0.5) color += variantGlyphOrbit(effectUv, uTime, mid) * uVariantGlyphOrbitOpacity;
`,
  },

  {
    id: 'variant-crystal-fracture',
    uniforms: `uniform float uVariantCrystalFractureEnabled;
uniform float uVariantCrystalFractureOpacity;
`,
    functions: `vec3 variantCrystalFracture(vec2 uv, float t, float audio) { return vec3(0.0); }
`,
    mainCall: `  if (uVariantCrystalFractureEnabled > 0.5) color += variantCrystalFracture(effectUv, uTime, mid) * uVariantCrystalFractureOpacity;
`,
  },

  {
    id: 'variant-ink-neon',
    uniforms: `uniform float uVariantInkNeonEnabled;
uniform float uVariantInkNeonOpacity;
`,
    functions: `vec3 variantInkNeon(vec2 uv, float t, float audio) { return vec3(0.0); }
`,
    mainCall: `  if (uVariantInkNeonEnabled > 0.5) color += variantInkNeon(effectUv, uTime, mid) * uVariantInkNeonOpacity;
`,
  },

  {
    id: 'variant-topo-rift',
    uniforms: `uniform float uVariantTopoRiftEnabled;
uniform float uVariantTopoRiftOpacity;
`,
    functions: `vec3 variantTopoRift(vec2 uv, float t, float audio) { return vec3(0.0); }
`,
    mainCall: `  if (uVariantTopoRiftEnabled > 0.5) color += variantTopoRift(effectUv, uTime, mid) * uVariantTopoRiftOpacity;
`,
  },

  {
    id: 'variant-weather-stormcells',
    uniforms: `uniform float uVariantWeatherStormcellsEnabled;
uniform float uVariantWeatherStormcellsOpacity;
`,
    functions: `vec3 variantWeatherStormcells(vec2 uv, float t, float audio) { return vec3(0.0); }
`,
    mainCall: `  if (uVariantWeatherStormcellsEnabled > 0.5) color += variantWeatherStormcells(effectUv, uTime, mid) * uVariantWeatherStormcellsOpacity;
`,
  },

  {
    id: 'variant-portal-echo',
    uniforms: `uniform float uVariantPortalEchoEnabled;
uniform float uVariantPortalEchoOpacity;
`,
    functions: `vec3 variantPortalEcho(vec2 uv, float t, float audio) { return vec3(0.0); }
`,
    mainCall: `  if (uVariantPortalEchoEnabled > 0.5) color += variantPortalEcho(effectUv, uTime, mid) * uVariantPortalEchoOpacity;
`,
  },

  // ── Category 3: New gen- generators + variants (stubs) ───────────────────────

  {
    id: 'gen-audio-geometry',
    uniforms: `uniform float uAudioGeometryEnabled;
uniform float uAudioGeometryOpacity;
`,
    functions: `vec3 audioGeometry(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  vec3 col = vec3(0.0);
  float r = length(p);
  float a = atan(p.y, p.x);
  for (float i = 1.0; i <= 4.0; i += 1.0) {
    float radius = 0.2 * i + audio * 0.12 * i;
    float sides = 3.0 + i;
    float angle = a + t * 0.3 * (i * 0.5 - 1.0);
    float sector = 6.28318 / sides;
    float sa = mod(angle, sector) - sector * 0.5;
    float d = cos(sa) * radius - r;
    float ring = (1.0 - smoothstep(0.0, 0.02, abs(d)));
    col += getPaletteColor(fract(i * 0.25 + t * 0.05)) * ring * (0.6 + audio * 0.8);
  }
  float core = smoothstep(0.05 + audio * 0.1, 0.0, r);
  col += getPaletteColor(0.1) * core * (1.0 + audio * 2.0);
  return col;
}
`,
    mainCall: `  if (uAudioGeometryEnabled > 0.5) color += audioGeometry(effectUv, uTime, mid) * uAudioGeometryOpacity;
`,
  },

  {
    id: 'variant-audio-geometry-prism',
    uniforms: `uniform float uVariantAudioGeometryPrismEnabled;
uniform float uVariantAudioGeometryPrismOpacity;
uniform float uVariantAudioGeometryPrismSpeed;
`,
    functions: `vec3 variantAudioGeometryPrism(vec2 uv, float t, float audio) {
  t *= max(uVariantAudioGeometryPrismSpeed, 0.1); // motion speed control
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  vec3 col = vec3(0.0);
  float r = length(p);
  float a = atan(p.y, p.x);
  for (float ch = 0.0; ch < 3.0; ch += 1.0) {
    float offset = ch * 0.015 * (1.0 + audio);
    for (float i = 1.0; i <= 5.0; i += 1.0) {
      float radius = 0.18 * i + audio * 0.1 * i + offset;
      float sides = 4.0 + i;
      float angle = a + t * 0.2 * i + ch * 0.4;
      float sector = 6.28318 / sides;
      float sa = mod(angle, sector) - sector * 0.5;
      float d = abs(cos(sa) * radius - r);
      float ring = (1.0 - smoothstep(0.0, 0.018, d));
      vec3 chCol = ch < 0.5 ? getPaletteColor(0.2) : ch < 1.5 ? getPaletteColor(0.5) : getPaletteColor(0.8);
      col += chCol * ring * 0.5 * (0.5 + audio);
    }
  }
  return col;
}
`,
    mainCall: `  if (uVariantAudioGeometryPrismEnabled > 0.5) color += variantAudioGeometryPrism(effectUv, uTime, mid) * uVariantAudioGeometryPrismOpacity;
`,
  },

  {
    id: 'gen-organic-fluid',
    uniforms: `uniform float uOrganicFluidEnabled;
uniform float uOrganicFluidOpacity;
`,
    functions: `vec3 organicFluid(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float speed = 0.25 + audio * 0.4;
  vec2 q = vec2(fbm(p + vec2(0.0, t * speed * 0.3)),
                fbm(p + vec2(5.2, t * speed * 0.3)));
  vec2 r = vec2(fbm(p + 4.0 * q + vec2(1.7, 9.2) + t * speed * 0.15),
                fbm(p + 4.0 * q + vec2(8.3, 2.8) + t * speed * 0.15));
  float f = fbm(p + 4.0 * r);
  vec3 col = mix(getPaletteColor(0.1), getPaletteColor(0.5), clamp(f * f * 4.0, 0.0, 1.0));
  col = mix(col, getPaletteColor(0.9), clamp(length(q), 0.0, 1.0));
  col = mix(col, getPaletteColor(0.6), clamp(r.x * r.x, 0.0, 1.0));
  f = pow(clamp(f, 0.0, 1.0), 0.5 + audio * 0.5);
  return col * f * (0.8 + audio * 0.4);
}
`,
    mainCall: `  if (uOrganicFluidEnabled > 0.5) color += organicFluid(effectUv, uTime, mid) * uOrganicFluidOpacity;
`,
  },

  {
    id: 'variant-organic-fluid-ink',
    uniforms: `uniform float uVariantOrganicFluidInkEnabled;
uniform float uVariantOrganicFluidInkOpacity;
uniform float uVariantOrganicFluidInkSpeed;
`,
    functions: `vec3 variantOrganicFluidInk(vec2 uv, float t, float audio) {
  t *= max(uVariantOrganicFluidInkSpeed, 0.1); // motion speed control
  vec2 p = uv;
  float speed = 0.15 + audio * 0.3;
  vec2 q = vec2(fbm(p * 1.5 + vec2(0.0, t * speed)),
                fbm(p * 1.5 + vec2(3.2, t * speed)));
  vec2 r = vec2(fbm(p * 2.0 + 4.0 * q + vec2(1.7, 9.2) + t * speed * 0.5),
                fbm(p * 2.0 + 4.0 * q + vec2(8.3, 2.8) + t * speed * 0.5));
  float f = fbm(p * 2.5 + 4.0 * r + t * speed * 0.2);
  float ink = pow(abs(sin(f * 8.0 + t * 0.2)), 2.0 + audio * 2.0);
  vec3 col = mix(vec3(0.0), getPaletteColor(f + uPaletteShift), ink * (0.5 + audio * 0.8));
  return col;
}
`,
    mainCall: `  if (uVariantOrganicFluidInkEnabled > 0.5) color += variantOrganicFluidInk(effectUv, uTime, mid) * uVariantOrganicFluidInkOpacity;
`,
  },

  {
    id: 'gen-neon-wireframe',
    uniforms: `uniform float uNeonWireframeEnabled;
uniform float uNeonWireframeOpacity;
uniform float uNeonWireframeSpeed;
uniform float uNeonWireframeAudioReact;
`,
    functions: `vec3 neonWireframe(vec2 uv, float t, float audio) {
  // Brightened 2026-12-03: the audit measured avg luma 16 / max 52-71 —
  // thin lines that read as "nothing" on a real screen (user report 026).
  float sp = max(uNeonWireframeSpeed, 0.1);
  float au = audio * uNeonWireframeAudioReact;
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float ca = cos(t * 0.4 * sp), sa = sin(t * 0.4 * sp);
  float cb = cos(t * 0.3 * sp + au * 1.5), sb = sin(t * 0.3 * sp + au * 1.5);
  vec2 verts[8];
  float s = 0.55 + au * 0.12;
  for (int i = 0; i < 8; i++) {
    float x = (float(i & 1) * 2.0 - 1.0) * s;
    float y = (float((i >> 1) & 1) * 2.0 - 1.0) * s;
    float z = (float((i >> 2) & 1) * 2.0 - 1.0) * s;
    float x2 = x * ca - z * sa; float z2 = x * sa + z * ca;
    float y2 = y * cb - z2 * sb;
    float z3 = y * sb + z2 * cb;
    float fov = 2.0 / (z3 + 3.0);
    verts[i] = vec2(x2, y2) * fov;
  }
  vec3 col = vec3(0.0);
  int edges[24] = int[24](0,1, 2,3, 4,5, 6,7, 0,2, 1,3, 4,6, 5,7, 0,4, 1,5, 2,6, 3,7);
  for (int e = 0; e < 12; e++) {
    vec2 a = verts[edges[e*2]], b = verts[edges[e*2+1]];
    float d = sdSegment(p, a, b);
    float glow = (0.006 + au * 0.004) / (d + 0.001);
    col += getPaletteColor(float(e) / 12.0 + t * 0.04) * glow * 0.06;
  }
  return col;
}
`,
    mainCall: `  if (uNeonWireframeEnabled > 0.5) color += neonWireframe(effectUv, uTime, mid) * uNeonWireframeOpacity;
`,
  },

  {
    id: 'variant-neon-wireframe-grid',
    uniforms: `uniform float uVariantNeonWireframeGridEnabled;
uniform float uVariantNeonWireframeGridOpacity;
uniform float uVariantNeonWireframeGridSpeed;
`,
    functions: `vec3 variantNeonWireframeGrid(vec2 uv, float t, float audio) {
  t *= max(uVariantNeonWireframeGridSpeed, 0.1); // motion speed control
  vec2 p = uv;
  float horizon = 0.5 + 0.05 * sin(t * 0.3);
  if (p.y < horizon) return vec3(0.0);
  float y = p.y - horizon;
  float z = 1.0 / (y + 0.01);
  float x = (p.x - 0.5) * z;
  float speed = t * 0.5 * (1.0 + audio * 0.8);
  vec2 grid = vec2(x, z + speed);
  float gx = (1.0 - smoothstep(0.0, 0.06, abs(fract(grid.x + 0.5) - 0.5)));
  float gz = (1.0 - smoothstep(0.0, 0.06, abs(fract(grid.y + 0.5) - 0.5)));
  float line = max(gx, gz) * min(1.0, z * 0.1);
  float fade = smoothstep(0.0, 0.3, y) * (1.0 - smoothstep(0.5, 2.0, y));
  vec3 col = getPaletteColor(fract(z * 0.05 + t * 0.03)) * line * fade;
  col *= (0.8 + audio * 0.6);
  return col;
}
`,
    mainCall: `  if (uVariantNeonWireframeGridEnabled > 0.5) color += variantNeonWireframeGrid(effectUv, uTime, mid) * uVariantNeonWireframeGridOpacity;
`,
  },

  {
    id: 'gen-glitch-datamosh',
    uniforms: `uniform float uGlitchDatamoshEnabled;
uniform float uGlitchDatamoshOpacity;
uniform float uGlitchDatamoshSpeed;
uniform float uGlitchDatamoshAmount;
uniform float uGlitchDatamoshBeatSync;
`,
    functions: `vec3 glitchDatamosh(vec2 uv, float t, float audio) {
  // Speed/amount/beat-sync params added 2026-12-03 (user report 029: "moves
  // too fast, no control"). The flicker clocks are all time-driven; speed
  // scales them, beatSync gates glitches to fire on beat pulses instead.
  vec2 p = uv;
  float sp = max(uGlitchDatamoshSpeed, 0.1);
  float ft = t * sp;
  float glitchIntensity = (audio * 0.6 + 0.1) * uGlitchDatamoshAmount;
  float blockY = floor(p.y * (8.0 + audio * 16.0)) / (8.0 + audio * 16.0);
  float glitchH = hash21(vec2(blockY, floor(ft * 4.0)));
  float doGlitch = step(0.65, glitchH);
  doGlitch *= mix(1.0, step(0.3, uBeatPulse), clamp(uGlitchDatamoshBeatSync, 0.0, 1.0));
  float offsetX = (hash21(vec2(blockY * 3.7, floor(ft * 6.0))) - 0.5) * 0.25 * glitchIntensity * doGlitch;
  vec2 displaced = vec2(fract(p.x + offsetX), p.y);
  float chromaX = 0.02 * glitchIntensity * doGlitch;
  float r = getPaletteColor(hash21(floor(displaced * vec2(80.0, 40.0)) + vec2(ft * 3.0, 0.0))).r;
  float g = getPaletteColor(hash21(floor(displaced * vec2(80.0, 40.0) + vec2(chromaX, 0.0) * 80.0) + vec2(ft * 3.0 + 0.5, 0.0))).g;
  float b = getPaletteColor(hash21(floor(displaced * vec2(80.0, 40.0) - vec2(chromaX, 0.0) * 80.0) + vec2(ft * 3.0 + 1.0, 0.0))).b;
  vec3 col = vec3(r, g, b);
  float scan = step(0.5, fract(p.y * 120.0)) * 0.15;
  col *= (1.0 - scan);
  return col * (0.5 + audio * 0.6);
}
`,
    mainCall: `  if (uGlitchDatamoshEnabled > 0.5) color += glitchDatamosh(effectUv, uTime, mid) * uGlitchDatamoshOpacity;
`,
  },

  {
    id: 'variant-glitch-datamosh-hard',
    uniforms: `uniform float uVariantGlitchDatamoshHardEnabled;
uniform float uVariantGlitchDatamoshHardOpacity;
uniform float uVariantGlitchDatamoshHardSpeed;
`,
    functions: `vec3 variantGlitchDatamoshHard(vec2 uv, float t, float audio) {
  t *= max(uVariantGlitchDatamoshHardSpeed, 0.1); // motion speed control
  vec2 p = uv;
  float beats = floor(t * 2.0);
  float blockY = floor(p.y * 4.0) / 4.0;
  float glitchH = hash21(vec2(blockY, beats));
  float offsetX = step(0.4, glitchH) * (hash21(vec2(blockY * 7.1, beats)) - 0.5) * 0.6;
  float offsetY = step(0.7, hash21(vec2(blockY * 2.3, beats))) * (hash21(vec2(blockY * 5.5, beats + 0.5)) - 0.5) * 0.1;
  vec2 g = fract(p + vec2(offsetX, offsetY));
  vec3 col = getPaletteColor(hash21(floor(g * vec2(16.0, 8.0)) + beats));
  float tear = step(0.8, hash21(vec2(floor(p.y * 8.0), beats * 0.5)));
  col *= (1.0 - tear * 0.9);
  col *= (0.7 + audio * 0.9);
  return col;
}
`,
    mainCall: `  if (uVariantGlitchDatamoshHardEnabled > 0.5) color += variantGlitchDatamoshHard(effectUv, uTime, mid) * uVariantGlitchDatamoshHardOpacity;
`,
  },

  {
    id: 'gen-particle-swarm',
    uniforms: `uniform float uParticleSwarmEnabled;
uniform float uParticleSwarmOpacity;
uniform float uParticleSwarmSpeed;
uniform float uParticleSwarmAudioReact;
`,
    functions: `vec3 particleSwarm(vec2 uv, float t, float audio) {
  // Brightened 2026-12-03: the final coefficient was so small the swarm
  // measured as pure black (audit 16/18/16, user report 030).
  float sp = max(uParticleSwarmSpeed, 0.1);
  float au = audio * uParticleSwarmAudioReact;
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  vec3 col = vec3(0.0);
  float count = 48.0;
  for (float i = 0.0; i < count; i += 1.0) {
    float fi = i / count;
    float phase = fi * 6.28318;
    float px = sin(phase * 3.0 + t * 0.7 * sp + au * 2.0) * (0.4 + au * 0.2);
    float py = sin(phase * 2.0 + t * 0.5 * sp) * 0.35;
    vec2 pp = vec2(px, py);
    float d = length(p - pp);
    float glow = (0.010 + au * 0.006) / (d * d + 0.001);
    col += getPaletteColor(fi + t * 0.05) * glow * 0.06;
  }
  return col;
}
`,
    mainCall: `  if (uParticleSwarmEnabled > 0.5) color += particleSwarm(effectUv, uTime, mid) * uParticleSwarmOpacity;
`,
  },

  {
    id: 'variant-particle-swarm-bloom',
    uniforms: `uniform float uVariantParticleSwarmBloomEnabled;
uniform float uVariantParticleSwarmBloomOpacity;
uniform float uVariantParticleSwarmBloomSpeed;
`,
    functions: `vec3 variantParticleSwarmBloom(vec2 uv, float t, float audio) {
  t *= max(uVariantParticleSwarmBloomSpeed, 0.1); // motion speed control
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  vec3 col = vec3(0.0);
  float count = 32.0;
  for (float i = 0.0; i < count; i += 1.0) {
    float fi = i / count;
    float phase = fi * 6.28318;
    float spd = 0.4 + fi * 0.6;
    float px = sin(phase * 2.0 + t * spd + audio * 3.0) * (0.5 + audio * 0.25);
    float py = cos(phase * 3.0 + t * spd * 0.7) * 0.4;
    vec2 pp = vec2(px, py);
    float d = length(p - pp);
    // Brightened 2026-12-03: 32 tiny dots measured avg 9 — "nothing" (user
    // report 031). Bigger dots, more of them, stronger bloom.
    float core = (1.0 - smoothstep(0.0, 0.045, d));
    float bloom = 0.02 / (d * d + 0.004);
    vec3 c = getPaletteColor(fi + t * 0.04 + audio * 0.2);
    col += c * (core * 2.2 + bloom * 0.06 * (0.5 + audio));
  }
  return col;
}
`,
    mainCall: `  if (uVariantParticleSwarmBloomEnabled > 0.5) color += variantParticleSwarmBloom(effectUv, uTime, mid) * uVariantParticleSwarmBloomOpacity;
`,
  },

  {
    id: 'gen-typography-reveal',
    uniforms: `uniform float uTypographyRevealEnabled;
uniform float uTypographyRevealOpacity;
`,
    functions: `vec3 typographyReveal(vec2 uv, float t, float audio) {
  vec2 p = uv;
  vec2 gridSize = vec2(14.0, 8.0);
  vec2 cell = floor(p * gridSize);
  vec2 local = fract(p * gridSize);
  float rnd = hash21(cell + floor(t * 0.5));
  float rnd2 = hash21(cell + 13.7);
  float activeVal = step(0.3, rnd);
  float charPhase = fract(t * 0.25 + rnd2);
  float charType = floor(hash21(cell + charPhase) * 6.0);
  float stroke = 0.0;
  vec2 lp = local - 0.5;
  if (charType < 1.0) stroke = max((1.0 - smoothstep(0.0, 0.04, abs(lp.x))), (1.0 - smoothstep(0.0, 0.04, abs(lp.y))));
  else if (charType < 2.0) stroke = (1.0 - smoothstep(0.0, 0.04, abs(length(lp) - 0.3)));
  else if (charType < 3.0) stroke = (1.0 - smoothstep(0.0, 0.04, abs(lp.x))) * step(-0.3, lp.y) * step(lp.y, 0.3);
  else if (charType < 4.0) stroke = (1.0 - smoothstep(0.0, 0.04, abs(lp.y))) * step(-0.3, lp.x) * step(lp.x, 0.3);
  else stroke = (1.0 - smoothstep(0.0, 0.06, sdBox(lp, vec2(0.28, 0.28))));
  stroke *= activeVal * (0.5 + audio * 0.7);
  float band = floor(cell.x / gridSize.x * 8.0);
  int bIdx = int(clamp(band, 0.0, 7.0));
  float amp = uSpectrum[bIdx * 8];
  vec3 col = getPaletteColor(fract(rnd2 + t * 0.04 + amp * 0.3)) * stroke;
  return col;
}
`,
    mainCall: `  if (uTypographyRevealEnabled > 0.5) color += typographyReveal(effectUv, uTime, mid) * uTypographyRevealOpacity;
`,
  },

  {
    id: 'variant-typography-reveal-glow',
    uniforms: `uniform float uVariantTypographyRevealGlowEnabled;
uniform float uVariantTypographyRevealGlowOpacity;
uniform float uVariantTypographyRevealGlowSpeed;
`,
    functions: `vec3 variantTypographyRevealGlow(vec2 uv, float t, float audio) {
  t *= max(uVariantTypographyRevealGlowSpeed, 0.1); // motion speed control
  vec2 p = uv;
  vec2 gridSize = vec2(10.0, 6.0);
  vec2 cell = floor(p * gridSize);
  vec2 local = fract(p * gridSize) - 0.5;
  float rnd = hash21(cell + floor(t * 0.3));
  float activeVal = step(0.25, rnd);
  float charType = floor(hash21(cell + 5.7) * 4.0);
  float d;
  if (charType < 1.0) d = sdCircle(local, 0.3);
  else if (charType < 2.0) d = sdBox(local, vec2(0.25));
  else if (charType < 3.0) d = sdEquilateralTriangle(local, 0.3);
  else d = sdHexagon(local, 0.28);
  float outline = (1.0 - smoothstep(0.0, 0.04, abs(d)));
  float glow = exp(-abs(d) * 8.0) * 0.3 * activeVal;
  float amp = uSpectrum[int(clamp(cell.x / gridSize.x * 64.0, 0.0, 63.0))];
  vec3 c = getPaletteColor(hash21(cell) + t * 0.03 + amp * 0.2);
  return c * (outline + glow) * activeVal * (0.5 + audio * 0.8);
}
`,
    mainCall: `  if (uVariantTypographyRevealGlowEnabled > 0.5) color += variantTypographyRevealGlow(effectUv, uTime, mid) * uVariantTypographyRevealGlowOpacity;
`,
  },

  {
    id: 'gen-kaleido-shard',
    uniforms: `uniform float uKaleidoShardEnabled;
uniform float uKaleidoShardOpacity;
`,
    functions: `vec3 kaleidoShard(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  float segments = 6.0 + floor(audio * 4.0);
  float seg = 6.28318 / segments;
  a = mod(a + t * 0.1, seg);
  if (a > seg * 0.5) a = seg - a;
  vec2 q = vec2(cos(a), sin(a)) * r;
  float minDist = 1.0;
  float minId = 0.0;
  for (float i = 0.0; i < 8.0; i += 1.0) {
    vec2 seed = hash22(vec2(i, floor(t * 0.5))) * 2.0 - 1.0;
    seed *= 0.6;
    float d = length(q - seed);
    if (d < minDist) { minDist = d; minId = i; }
  }
  float edge = 1.0 - smoothstep(0.0, 0.05, minDist);
  float cell = (1.0 - smoothstep(0.0, 0.3, minDist)) * 0.4;
  vec3 col = getPaletteColor(minId / 8.0 + t * 0.04) * (edge + cell) * (0.7 + audio * 0.8);
  col *= (1.0 - smoothstep(0.2, 1.4, r));
  return col;
}
`,
    mainCall: `  if (uKaleidoShardEnabled > 0.5) color += kaleidoShard(effectUv, uTime, mid) * uKaleidoShardOpacity;
`,
  },

  {
    id: 'variant-kaleido-shard-iris',
    uniforms: `uniform float uVariantKaleidoShardIrisEnabled;
uniform float uVariantKaleidoShardIrisOpacity;
uniform float uVariantKaleidoShardIrisSpeed;
`,
    functions: `vec3 variantKaleidoShardIris(vec2 uv, float t, float audio) {
  t *= max(uVariantKaleidoShardIrisSpeed, 0.1); // motion speed control
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  float segments = 12.0;
  float seg = 6.28318 / segments;
  a = mod(a + t * 0.08, seg);
  if (a > seg * 0.5) a = seg - a;
  float rings = 4.0;
  float ringD = abs(fract(r * rings - t * 0.2) - 0.5) * 2.0;
  float angularD = abs(a / (seg * 0.5) - 0.5) * 2.0;
  float shard = (1.0 - smoothstep(0.0, 0.1, ringD * angularD));
  float iris = (1.0 - smoothstep(0.0, 0.05, abs(r - 0.5 - audio * 0.15)));
  vec3 col = getPaletteColor(r * 0.4 + a / 6.28318 + t * 0.05) * (shard * 0.7 + iris * 0.5);
  col *= (0.6 + audio * 1.0) * (1.0 - smoothstep(0.1, 1.3, r));
  return col;
}
`,
    mainCall: `  if (uVariantKaleidoShardIrisEnabled > 0.5) color += variantKaleidoShardIris(effectUv, uTime, mid) * uVariantKaleidoShardIrisOpacity;
`,
  },

  {
    id: 'gen-radar-hud',
    uniforms: `uniform float uRadarHudEnabled;
uniform float uRadarHudOpacity;
`,
    functions: `vec3 radarHud(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  vec3 col = vec3(0.0);
  for (float i = 1.0; i <= 3.0; i += 1.0) {
    float ring = (1.0 - smoothstep(0.0, 0.025, abs(r - i * 0.35)));
    col += getPaletteColor(0.45) * ring * 0.4;
  }
  float sweepSpeed = 1.0 + audio * 0.8;
  float sweepAngle = mod(t * sweepSpeed, 6.28318) - 3.14159;
  float da = mod(a - sweepAngle + 3.14159, 6.28318) - 3.14159;
  float sweep = exp(-abs(da) * 3.0) * (1.0 - smoothstep(0.0, 1.1, r));
  col += getPaletteColor(0.7) * sweep * 0.8 * (0.5 + audio * 0.5);
  for (float i = 0.0; i < 8.0; i += 1.0) {
    float blipAngle = i / 8.0 * 6.28318;
    float blipR = 0.2 + uSpectrum[int(i * 8.0)] * 0.6;
    vec2 blipPos = vec2(cos(blipAngle), sin(blipAngle)) * blipR;
    float blipFade = mod(sweepAngle - blipAngle + 6.28318, 6.28318) / 6.28318;
    float blip = (1.0 - smoothstep(0.0, 0.05, length(p - blipPos))) * (1.0 - blipFade);
    col += getPaletteColor(0.9) * blip * 1.5;
  }
  float ch = (1.0 - smoothstep(0.0, 0.015, abs(p.x))) + (1.0 - smoothstep(0.0, 0.015, abs(p.y)));
  ch *= smoothstep(0.04, 0.06, r);
  col += getPaletteColor(0.45) * ch * 0.3;
  return col;
}
`,
    mainCall: `  if (uRadarHudEnabled > 0.5) color += radarHud(effectUv, uTime, mid) * uRadarHudOpacity;
`,
  },

  {
    id: 'variant-radar-hud-deep',
    uniforms: `uniform float uVariantRadarHudDeepEnabled;
uniform float uVariantRadarHudDeepOpacity;
uniform float uVariantRadarHudDeepSpeed;
`,
    functions: `vec3 variantRadarHudDeep(vec2 uv, float t, float audio) {
  t *= max(uVariantRadarHudDeepSpeed, 0.1); // motion speed control
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  vec3 col = vec3(0.0);
  for (float sweep = 0.0; sweep < 3.0; sweep += 1.0) {
    float sweepSpeed = 0.6 + sweep * 0.5 + audio * 0.4;
    float sweepA = mod(t * sweepSpeed + sweep * 2.09, 6.28318) - 3.14159;
    float da = mod(a - sweepA + 3.14159, 6.28318) - 3.14159;
    float arm = exp(-abs(da) * 4.0) * (1.0 - smoothstep(0.0, 1.2, r));
    col += getPaletteColor(sweep / 3.0 + t * 0.02) * arm * 0.5 * (0.4 + audio * 0.6);
  }
  for (float i = 0.5; i <= 4.0; i += 0.5) {
    float ring = (1.0 - smoothstep(0.0, 0.018, abs(r - i * 0.28)));
    col += getPaletteColor(i * 0.2) * ring * 0.5;
  }
  col *= (1.0 - smoothstep(0.05, 1.15, r));
  return col;
}
`,
    mainCall: `  if (uVariantRadarHudDeepEnabled > 0.5) color += variantRadarHudDeep(effectUv, uTime, mid) * uVariantRadarHudDeepOpacity;
`,
  },

  {
    id: 'gen-fractal-bloom',
    uniforms: `uniform float uFractalBloomEnabled;
uniform float uFractalBloomOpacity;
`,
    functions: `vec3 fractalBloom(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  vec2 c = vec2(0.355 + sin(t * 0.2) * 0.05, 0.355 + cos(t * 0.15) * 0.05 + audio * 0.08);
  vec2 z = p * (1.5 + audio * 0.3);
  float smooth_iter = 0.0;
  for (float i = 0.0; i < 64.0; i += 1.0) {
    if (dot(z, z) > 4.0) { smooth_iter = i - log2(log2(dot(z, z))); break; }
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
  }
  if (smooth_iter == 0.0) return getPaletteColor(0.0) * 0.05;
  float f = smooth_iter / 64.0;
  vec3 col = getPaletteColor(f + t * 0.03);
  col *= 1.0 - f * 0.5;
  col = col * col;
  return col * (0.8 + audio * 0.5);
}
`,
    mainCall: `  if (uFractalBloomEnabled > 0.5) color += fractalBloom(effectUv, uTime, mid) * uFractalBloomOpacity;
`,
  },

  {
    id: 'variant-fractal-bloom-ember',
    uniforms: `uniform float uVariantFractalBloomEmberEnabled;
uniform float uVariantFractalBloomEmberOpacity;
uniform float uVariantFractalBloomEmberSpeed;
`,
    functions: `vec3 variantFractalBloomEmber(vec2 uv, float t, float audio) {
  t *= max(uVariantFractalBloomEmberSpeed, 0.1); // motion speed control
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  vec2 c = vec2(-0.5 + sin(t * 0.12) * 0.1, -0.5 + audio * 0.1);
  vec2 z = p * (1.2 + audio * 0.25);
  float smooth_iter = 0.0;
  for (float i = 0.0; i < 48.0; i += 1.0) {
    z = vec2(abs(z.x), abs(z.y));
    if (dot(z, z) > 4.0) { smooth_iter = i - log2(log2(dot(z, z))); break; }
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
  }
  float f = smooth_iter / 48.0;
  // Ember ramp: dark coals -> hot flame, mapped onto the palette's low->high stops
  vec3 ember = getPaletteColor(f) * (0.3 + f * 0.7);
  return ember * (0.6 + audio * 0.8);
}
`,
    mainCall: `  if (uVariantFractalBloomEmberEnabled > 0.5) color += variantFractalBloomEmber(effectUv, uTime, mid) * uVariantFractalBloomEmberOpacity;
`,
  },

  {
    id: 'gen-vhs-scanline',
    uniforms: `uniform float uVhsScanlineGenEnabled;
uniform float uVhsScanlineGenOpacity;
`,
    functions: `vec3 vhsScanlineGen(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float scanSpeed = 0.4 + audio * 0.6;
  float bands = sin(p.y * 80.0 - t * scanSpeed * 10.0) * 0.5 + 0.5;
  float bands2 = sin(p.y * 160.0 + t * scanSpeed * 7.0) * 0.5 + 0.5;
  float barX = floor(p.x * 7.0) / 7.0;
  vec3 barCol = getPaletteColor(barX + t * 0.02);
  float noise = hash21(vec2(floor(p.x * 120.0), floor(p.y * 60.0 + t * 30.0)));
  float noiseStripe = step(0.92, noise);
  float dropY = floor(p.y * 50.0 + t * 8.0);
  float dropOut = step(0.96, hash21(vec2(dropY, floor(t * 3.0))));
  vec3 col = barCol * bands * (0.5 + audio * 0.6);
  col = mix(col, getPaletteColor(0.8), noiseStripe * 0.7);
  col *= (1.0 - dropOut * 0.8);
  col *= 0.7 + bands2 * 0.4;
  return col;
}
`,
    mainCall: `  if (uVhsScanlineGenEnabled > 0.5) color += vhsScanlineGen(effectUv, uTime, mid) * uVhsScanlineGenOpacity;
`,
  },

  {
    id: 'variant-vhs-scanline-warp',
    uniforms: `uniform float uVariantVhsScanlineWarpEnabled;
uniform float uVariantVhsScanlineWarpOpacity;
uniform float uVariantVhsScanlineWarpSpeed;
`,
    functions: `vec3 variantVhsScanlineWarp(vec2 uv, float t, float audio) {
  t *= max(uVariantVhsScanlineWarpSpeed, 0.1); // motion speed control
  vec2 p = uv;
  float warpAmt = (hash21(vec2(floor(p.y * 40.0), floor(t * 5.0))) - 0.5) * 0.04 * (0.5 + audio);
  p.x = fract(p.x + warpAmt);
  float ghost = hash21(vec2(floor(p.x * 80.0 + 3.0), floor(p.y * 40.0 + t * 20.0)));
  float ghost2 = hash21(vec2(floor(p.x * 80.0 - 5.0), floor(p.y * 40.0 + t * 20.0)));
  vec3 col = getPaletteColor(ghost + t * 0.03) * 0.6 + getPaletteColor(ghost2 + 0.5) * 0.3;
  float scan = step(0.4, fract(p.y * 60.0));
  col *= 0.5 + scan * 0.5;
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, 0.4 + audio * 0.4);
  return col;
}
`,
    mainCall: `  if (uVariantVhsScanlineWarpEnabled > 0.5) color += variantVhsScanlineWarp(effectUv, uTime, mid) * uVariantVhsScanlineWarpOpacity;
`,
  },

  {
    id: 'gen-tunnel-warp',
    uniforms: `uniform float uTunnelWarpEnabled;
uniform float uTunnelWarpOpacity;
`,
    functions: `vec3 tunnelWarp(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  float speed = 0.5 + audio * 0.8;
  float z = 1.0 / (r + 0.001);
  vec2 tuv = vec2(a / 6.28318 + t * 0.05, z - t * speed);
  float gridU = step(0.97, fract(tuv.x * 8.0));
  float gridV = step(0.93, fract(tuv.y * 6.0));
  float grid = max(gridU, gridV);
  float warp = sin(tuv.x * 12.0 + t * 2.0) * audio * 0.06;
  float d = abs(r - (0.3 + warp));
  float ring = (1.0 - smoothstep(0.0, 0.06, d)) * 0.5;
  vec3 col = getPaletteColor(fract(z * 0.08 + t * 0.04)) * (grid * 0.8 + ring);
  col *= smoothstep(0.0, 0.15, r) * (0.6 + audio * 0.7);
  return col;
}
`,
    mainCall: `  if (uTunnelWarpEnabled > 0.5) color += tunnelWarp(effectUv, uTime, mid) * uTunnelWarpOpacity;
`,
  },

  {
    id: 'variant-tunnel-warp-spiral',
    uniforms: `uniform float uVariantTunnelWarpSpiralEnabled;
uniform float uVariantTunnelWarpSpiralOpacity;
uniform float uVariantTunnelWarpSpiralSpeed;
`,
    functions: `vec3 variantTunnelWarpSpiral(vec2 uv, float t, float audio) {
  t *= max(uVariantTunnelWarpSpiralSpeed, 0.1); // motion speed control
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  float z = 1.0 / (r + 0.001);
  float spiralA = a + z * 2.5 + t * 0.3;
  float speed = 0.6 + audio * 1.0;
  float tuv_z = z - t * speed;
  float spiral = fract(spiralA / 6.28318 * 5.0 + tuv_z * 0.5);
  float stripes = smoothstep(0.4, 0.5, spiral) - smoothstep(0.5, 0.6, spiral);
  float depth = (1.0 - smoothstep(0.3, 3.0, z)) * smoothstep(0.0, 0.1, r);
  vec3 col = getPaletteColor(fract(z * 0.06 + a / 6.28318 + t * 0.05)) * stripes * depth;
  col *= (0.7 + audio * 0.8);
  return col;
}
`,
    mainCall: `  if (uVariantTunnelWarpSpiralEnabled > 0.5) color += variantTunnelWarpSpiral(effectUv, uTime, mid) * uVariantTunnelWarpSpiralOpacity;
`,
  },

  {
    id: 'gen-wormhole-core',
    uniforms: `uniform float uWormholeCoreEnabled;
uniform float uWormholeCoreOpacity;
`,
    functions: `vec3 wormholeCore(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  vec3 col = vec3(0.0);
  for (float i = 1.0; i <= 5.0; i += 1.0) {
    float radius = 0.15 * i + sin(t * 0.4 * i + audio * i) * 0.05;
    float ring = (1.0 - smoothstep(0.0, 0.04, abs(r - radius)));
    col += getPaletteColor(i / 5.0 + t * 0.06) * ring * (0.6 + audio * 0.6);
  }
  float disk = (1.0 - smoothstep(0.0, 0.1, abs(r - 0.45 - sin(a * 3.0 + t) * 0.06)));
  col += getPaletteColor(a / 6.28318 + t * 0.08) * disk * (0.8 + audio);
  float core = (1.0 - smoothstep(0.0, 0.12, r)) * 2.0;
  col = max(col - vec3(core), vec3(0.0));
  return col;
}
`,
    mainCall: `  if (uWormholeCoreEnabled > 0.5) color += wormholeCore(effectUv, uTime, mid) * uWormholeCoreOpacity;
`,
  },

  {
    id: 'variant-wormhole-core-echo',
    uniforms: `uniform float uVariantWormholeCoreEchoEnabled;
uniform float uVariantWormholeCoreEchoOpacity;
uniform float uVariantWormholeCoreEchoSpeed;
`,
    functions: `vec3 variantWormholeCoreEcho(vec2 uv, float t, float audio) {
  t *= max(uVariantWormholeCoreEchoSpeed, 0.1); // motion speed control
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  vec3 col = vec3(0.0);
  for (float i = 0.0; i < 6.0; i += 1.0) {
    float phase = fract(t * 0.4 + i / 6.0);
    float radius = phase * 0.9;
    float fade = (1.0 - phase) * (0.5 + audio * 0.5);
    float ring = (1.0 - smoothstep(0.0, 0.03, abs(r - radius)));
    col += getPaletteColor(i / 6.0 + t * 0.04) * ring * fade;
  }
  float twist = a + r * 4.0 * (1.0 + audio) - t * 0.6;
  float swirl = smoothstep(0.0, 0.3, r) * (1.0 - smoothstep(0.2, 0.5, r));
  col += getPaletteColor(twist / 6.28318 + t * 0.05) * swirl * 0.4;
  return col;
}
`,
    mainCall: `  if (uVariantWormholeCoreEchoEnabled > 0.5) color += variantWormholeCoreEcho(effectUv, uTime, mid) * uVariantWormholeCoreEchoOpacity;
`,
  },

  {
    id: 'gen-nebula-drift',
    uniforms: `uniform float uNebulaDriftEnabled;
uniform float uNebulaDriftOpacity;
`,
    functions: `vec3 nebulaDrift(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float speed = 0.06 + audio * 0.04;
  vec2 drift = vec2(t * speed, t * speed * 0.6);
  float n1 = fbm(p * 2.5 + drift);
  float n2 = fbm(p * 4.0 - drift * 0.5 + 3.2);
  float n3 = fbm(p * 8.0 + drift * 0.3 + 1.7);
  float nebula = n1 * 0.6 + n2 * 0.3 + n3 * 0.1;
  nebula = pow(nebula, 1.5 - audio * 0.4);
  vec3 col = mix(getPaletteColor(0.6), getPaletteColor(0.8), n2);
  col = mix(col, getPaletteColor(0.2), n3 * 0.5);
  col *= nebula;
  vec2 starGrid = floor(p * 80.0);
  float star = hash21(starGrid);
  float starBright = step(0.97, star);
  float twinkle = 0.5 + 0.5 * sin(t * (2.0 + star * 5.0));
  col += vec3(starBright * twinkle * (0.8 + audio * 0.4));
  return col;
}
`,
    mainCall: `  if (uNebulaDriftEnabled > 0.5) color += nebulaDrift(effectUv, uTime, mid) * uNebulaDriftOpacity;
`,
  },

  {
    id: 'variant-nebula-drift-cold',
    uniforms: `uniform float uVariantNebulaDriftColdEnabled;
uniform float uVariantNebulaDriftColdOpacity;
uniform float uVariantNebulaDriftColdSpeed;
`,
    functions: `vec3 variantNebulaDriftCold(vec2 uv, float t, float audio) {
  t *= max(uVariantNebulaDriftColdSpeed, 0.1); // motion speed control
  vec2 p = uv;
  float speed = 0.04 + audio * 0.03;
  vec2 drift = vec2(t * speed * 0.8, -t * speed * 0.5);
  float n1 = fbm(p * 3.0 + drift);
  float n2 = fbm(p * 6.0 - drift * 0.7 + 5.1);
  float cloud = pow(n1 * 0.7 + n2 * 0.3, 2.0 - audio * 0.5);
  // Cold ramp: deep cloud -> bright core, mapped onto the palette's low->high stops
  vec3 cold = getPaletteColor(cloud);
  vec2 sg = floor(p * 100.0);
  float s = step(0.975, hash21(sg));
  cold += s * getPaletteColor(0.95) * (0.5 + 0.5 * sin(t * hash21(sg + 1.0) * 8.0));
  return cold * (0.8 + audio * 0.4);
}
`,
    mainCall: `  if (uVariantNebulaDriftColdEnabled > 0.5) color += variantNebulaDriftCold(effectUv, uTime, mid) * uVariantNebulaDriftColdOpacity;
`,
  },

  // ── Category 4: Visualizer generators (stub) ─────────────────────────────────

  {
    id: 'viz-off',
    uniforms: `uniform float uVizOffEnabled;
`,
    functions: ``,
    mainCall: `  if (uVizOffEnabled > 0.5) color += vec3(0.0);
`,
  },

  {
    id: 'viz-spectrum',
    uniforms: `uniform float uVizSpectrumEnabled;
uniform float uVizSpectrumOpacity;
`,
    functions: `vec3 vizSpectrum(vec2 uv) {
  // Mirrored center-out analyzer: bass in the middle, treble at the edges.
  // Drawn in-canvas (the DOM overlay never reaches the output window).
  float d = abs(uv.x - 0.5) * 2.0;
  int band = int(clamp(floor(d * 32.0), 0.0, 31.0));
  float amp = clamp(uSpectrum[band * 2] * 0.6 + uSpectrum[band * 2 + 1] * 0.4, 0.0, 1.0);
  // Soft gaps between bars so individual bands read
  float bandFrac = fract(d * 32.0);
  float barMask = smoothstep(0.0, 0.1, bandFrac) * (1.0 - smoothstep(0.9, 1.0, bandFrac));
  // Bar rises from the bottom, eased so nothing strobes
  float h = 0.05 + amp * (0.7 + uPeak * 0.15);
  float body = 1.0 - smoothstep(h - 0.012, h + 0.012, uv.y);
  // Soft cap glow just past the bar tip
  float tip = smoothstep(h - 0.04, h, uv.y) * (1.0 - smoothstep(h, h + 0.06, uv.y));
  vec3 barCol = getPaletteColor(0.15 + amp * 0.8);
  vec3 res = barCol * body * barMask * 0.8 + barCol * tip * barMask * 0.5;
  // Faint baseline glow so the analyzer reads even in quiet passages
  res += barCol * (1.0 - smoothstep(0.0, 0.06, uv.y)) * 0.1;
  return res;
}
`,
    mainCall: `  if (uVizSpectrumEnabled > 0.5) color += vizSpectrum(effectUv) * uVizSpectrumOpacity;
`,
  },

  {
    id: 'viz-waveform',
    uniforms: `uniform float uVizWaveformEnabled;
uniform float uVizWaveformOpacity;
`,
    functions: `vec3 vizWaveform(vec2 uv) {
  // Horizontal oscillogram across the canvas center, drawn in-canvas from the
  // live waveform texture (the DOM overlay never reaches the output window).
  float wave = getWaveform(uv.x);
  float yc = 0.5 + wave * 0.35;
  float dist = abs(uv.y - yc);
  // Thickness/glow grow with level; smooth falloff keeps motion gentle
  float thickness = 0.006 + uRms * 0.02;
  float line = 1.0 - smoothstep(thickness * 0.5, thickness, dist);
  float glow = exp(-dist * (14.0 + uRms * 10.0)) * 0.45;
  vec3 col = getPaletteColor(0.35 + uRms * 0.5);
  vec3 res = col * (line + glow);
  // Faint baseline so silence still shows a trace
  res += col * (1.0 - smoothstep(0.0, 0.01, abs(uv.y - 0.5))) * 0.2;
  return res;
}
`,
    mainCall: `  if (uVizWaveformEnabled > 0.5) color += vizWaveform(effectUv) * uVizWaveformOpacity;
`,
  },

  {
    id: 'viz-oscilloscope',
    uniforms: `uniform float uVizOscilloscopeEnabled;
uniform float uVizOscilloscopeOpacity;
`,
    functions: `vec3 vizOscilloscope(vec2 uv, float t) {
  // Circular scope: the time-domain waveform wrapped around a slowly
  // precessing circle, sample value modulating the radius, phosphor-style
  // glow. Drawn in-canvas (the DOM overlay never reaches the output window).
  vec2 p = uv * 2.0 - 1.0;
  p.x *= uAspect;
  float phase = t * 0.4;
  float minDist = 10.0;
  for (int i = 0; i < 64; i += 1) {
    float tt = float(i) / 63.0;
    float w = getWaveform(tt);
    float ang = phase + tt * 6.28318;
    vec2 sp = vec2(cos(ang), sin(ang)) * (0.35 + w * 0.3);
    minDist = min(minDist, length(p - sp));
  }
  // Sharp beam plus soft phosphor bloom around it
  float beam = exp(-minDist * 40.0);
  float phosphor = exp(-minDist * 7.0) * 0.35;
  vec3 col = getPaletteColor(0.55 + uRms * 0.4);
  vec3 res = col * (beam + phosphor);
  // Faint graticule rings
  float r = length(p);
  float ring = (1.0 - smoothstep(0.004, 0.012, abs(r - 0.35))) + (1.0 - smoothstep(0.004, 0.012, abs(r - 0.7)));
  res += col * ring * 0.06;
  return res;
}
`,
    mainCall: `  if (uVizOscilloscopeEnabled > 0.5) color += vizOscilloscope(effectUv, uTime) * uVizOscilloscopeOpacity;
`,
  },

  // ── Category 5: Effect generators (stub) ─────────────────────────────────────

  // ── Category 6: Dynamic/special ──────────────────────────────────────────────

  {
    id: 'gen-milkwave',
    uniforms: `uniform float uMilkwaveEnabled;
uniform float uMilkwaveOpacity;
`,
    functions: `vec3 milkwave(vec2 uv, float t, float audio) {
  vec2 p = uv * 2.0 - 1.0;
  float radius = length(p);
  float angle = atan(p.y, p.x);
  float warp = fbm(p * 2.8 + vec2(t * 0.08, -t * 0.06));
  float tunnel = sin(angle * 6.0 + t * 0.7 + warp * 4.0);
  float ripples = sin(radius * 24.0 - t * (1.6 + audio * 2.0) + warp * 5.0);
  float glow = (1.0 - smoothstep(0.0, 0.45, abs(tunnel) * radius));
  float bands = smoothstep(-0.15, 0.95, ripples);
  float haze = fbm(p * 4.5 - vec2(t * 0.12, t * 0.09));
  vec3 col = mix(
    getPaletteColor(fract(warp * 0.35 + t * 0.02)),
    getPaletteColor(fract(0.35 + radius * 0.6 - t * 0.03)),
    0.5 + 0.5 * sin(angle + t * 0.2)
  );
  col += getPaletteColor(fract(0.7 + radius * 0.25 + audio * 0.2)) * glow * (0.5 + audio);
  col += getPaletteColor(fract(angle * 0.08 + t * 0.04)) * bands * 0.25;
  return col * (0.35 + haze * 0.85);
}
`,
    mainCall: `  if (uMilkwaveEnabled > 0.5) color += milkwave(effectUv, uTime, mid) * uMilkwaveOpacity * uRoleWeights.y;
`,
  },

  {
    id: 'gen-boss-health',
    uniforms: `uniform float uBossHealthEnabled;
uniform float uBossHealthValue;
uniform float uBossHealthBars;
uniform float uBossHealthOpacity;
`,
    functions: `vec3 bossHealth(vec2 uv, float t, float audio) {
  vec2 p = uv;
  float healthValue = uBossHealthValue;
  float bars = uBossHealthBars;

  vec3 col = getPaletteColor(0.05) * 0.15;

  // Boss name
  vec3 bossColor = getPaletteColor(0.9);
  float bossName = (1.0 - smoothstep(0.0, 0.1, abs(p.y - 0.8))) * (1.0 - smoothstep(0.0, 0.3, abs(p.x - 0.5)));
  col += bossColor * bossName * 0.5;

  // Health bars
  float barWidth = 0.6;
  float barHeight = 0.04;
  float barSpacing = 0.05;
  float startY = 0.65;

  for (float i = 0.0; i < bars; i++) {
    float barY = startY - i * barSpacing;

    // Background bar
    float bgBar = (1.0 - smoothstep(0.0, barHeight, abs(p.y - barY))) * smoothstep(barWidth / 2.0 + 0.02, 0.0, abs(p.x - 0.5));
    col += getPaletteColor(0.15) * 0.6 * bgBar;

    // Health bar fill
    float healthFill = healthValue * (1.0 - i * 0.1);
    float currentBarWidth = barWidth * healthFill;

    // Bar color based on health
    vec3 barColor = healthFill > 0.6 ? getPaletteColor(0.4) : healthFill > 0.3 ? getPaletteColor(0.65) : getPaletteColor(0.9);

    // Audio-reactive pulse
    float pulse = sin(t * 3.0 + i + audio * 2.0) * 0.5 + 0.5;

    // Health bar
    float healthBar = (1.0 - smoothstep(0.0, barHeight, abs(p.y - barY))) * smoothstep(currentBarWidth / 2.0 + 0.02, 0.0, abs(p.x - 0.5));
    col += barColor * healthBar * (1.0 + pulse * 0.2);

    // Health segments
    float segments = 10.0;
    for (float j = 0.0; j < segments; j++) {
      float segX = -currentBarWidth / 2.0 + j * (currentBarWidth / segments);
      float segWidth = currentBarWidth / segments - 0.01;

      if (j / segments < healthFill) {
        float segment = (1.0 - smoothstep(0.0, barHeight, abs(p.y - barY))) * (1.0 - smoothstep(0.0, segWidth, abs(p.x - 0.5 - segX)));
        col += barColor * segment * 0.5;
      }
    }
  }

  // HP label
  float hpY = startY + barSpacing;
  vec3 hpColor = getPaletteColor(0.95);
  float hpLabel = (1.0 - smoothstep(0.0, 0.02, abs(p.y - hpY))) * (1.0 - smoothstep(0.0, 0.2, abs(p.x - 0.35)));
  col += hpColor * hpLabel * 0.3;

  // Health number
  float healthNumberY = startY + barSpacing;
  vec3 numberColor = getPaletteColor(0.9);
  float number = (1.0 - smoothstep(0.0, 0.02, abs(p.y - healthNumberY))) * (1.0 - smoothstep(0.0, 0.15, abs(p.x - 0.65)));
  col += numberColor * number * 0.5;

  return col * uBossHealthOpacity * (1.0 + audio * 0.3);
}`,
    mainCall: `  if (uBossHealthEnabled > 0.5) color += bossHealth(effectUv, uTime, mid);
`
  },

  {
    id: 'gen-video-loop',
    uniforms: `uniform float uVideoLoopEnabled;
uniform float uVideoLoopOpacity;
uniform float uVideoLoopAssetEnabled;
uniform sampler2D uVideoLoopAsset;
uniform float uVideoLoopFit;
uniform float uVideoLoopAudioReact;
uniform float uVideoLoopAspect;
`,
    functions: ``,
    mainCall: `  if (uVideoLoopEnabled > 0.5) {
    if (uVideoLoopAssetEnabled > 0.5) {
    // A scene that IS the video: fullscreen looping playback (the asset
    // loader loops videos by default), aspect-corrected against the canvas.
    vec2 p = effectUv - 0.5;
    // Audio may only trim amplitude (flash-safety policy): a gentle spatial
    // breathing zoom, never raw-brightness modulation of a large area.
    p *= 1.0 / (1.0 + (uRms + uPeak * 0.5) * uVideoLoopAudioReact * 0.08);
    float arCanvas = uResolution.x / max(uResolution.y, 1.0);
    float arVideo = max(uVideoLoopAspect, 0.01);
    vec2 uvFit = p;
    float letterbox = 1.0;
    if (uVideoLoopFit > 1.5) {
      uvFit = p; // stretch
    } else if (uVideoLoopFit > 0.5) {
      // contain: whole video visible, letterbox outside
      if (arVideo > arCanvas) {
        uvFit = vec2(p.x, p.y * (arVideo / arCanvas));
        letterbox = step(0.5 * arCanvas / arVideo, abs(p.y));
      } else {
        uvFit = vec2(p.x * (arCanvas / arVideo), p.y);
        letterbox = step(0.5 * arVideo / arCanvas, abs(p.x));
      }
    } else {
      // cover (default): fill the canvas, crop overflow
      if (arVideo > arCanvas) {
        uvFit = vec2(p.x * (arCanvas / arVideo), p.y);
      } else {
        uvFit = vec2(p.x, p.y * (arVideo / arCanvas));
      }
    }
    uvFit += 0.5;
    vec4 tex = texture(uVideoLoopAsset, clamp(uvFit, 0.0, 1.0));
    vec3 videoColor = tex.rgb;
    applyScopedFx(videoColor, effectUv, ulayer_gen_video_loop_0_bloom, ulayer_gen_video_loop_0_chroma, ulayer_gen_video_loop_0_blur, ulayer_gen_video_loop_0_posterize);
    // Blend mode 0 replaces the base so the scene is entirely the video;
    // opacity fades it against anything stacked below the layer.
    color = applyBlendMode(color, videoColor, 0.0, tex.a * clamp(uVideoLoopOpacity, 0.0, 1.0) * letterbox);
    }
  }
`,
  },

  // Traditional Visualization Generators
  {
    id: 'gen-voronoi-tessellation',
    uniforms: `uniform float uVoronoiEnabled;
uniform float uVoronoiOpacity;
uniform float uVoronoiSpeed;
uniform float uVoronoiScale;
uniform float uVoronoiEdgeWidth;
uniform float uVoronoiColorMode;
`,
    functions: `vec2 voronoiPoint(vec2 uv, float t) {
  return vec2(fract(sin(dot(uv, vec2(127.1, 311.7))) * 43758.5453),
              fract(cos(dot(uv, vec2(269.5, 183.3))) * 43758.5453)) + sin(t * uVoronoiSpeed + uv * 6.28318) * 0.15;
}

vec3 voronoiTessellation(vec2 uv, float t) {
  vec2 p = uv * uVoronoiScale;
  vec2 ip = floor(p);
  vec2 fp = fract(p);
  float minDist = 8.0;
  float secondDist = 8.0;
  vec2 closestCell = ip;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 neighbor = vec2(float(x), float(y));
      vec2 cell = ip + neighbor;
      vec2 point = voronoiPoint(cell, t);
      float d = length(neighbor + point - fp);
      if (d < minDist) {
        secondDist = minDist;
        minDist = d;
        closestCell = cell;
      } else if (d < secondDist) {
        secondDist = d;
      }
    }
  }
  float edge = secondDist - minDist;
  float edgeLine = (1.0 - smoothstep(0.0, uVoronoiEdgeWidth, edge));
  float cellId = fract(sin(dot(closestCell, vec2(12.9898, 78.233))) * 43758.5453);
  float audioVal = uSpectrum[int(cellId * 64.0)] * 0.5 + uRms * 0.5;
  vec3 cellColor = getPaletteColor(cellId + audioVal * 0.3);
  vec3 edgeColor = getPaletteColor(0.8 + uPeak * 0.15);
  vec3 col = mix(cellColor * (0.4 + audioVal * 0.6), edgeColor, edgeLine);
  col *= (0.6 + (1.0 - smoothstep(0.0, 0.3, minDist)) * 0.4);
  return col * uVoronoiOpacity;
}`,
    mainCall: `  if (uVoronoiEnabled > 0.5) color += voronoiTessellation(effectUv, uTime);
`
  },

  {
    id: 'gen-choropleth-wave',
    uniforms: `uniform float uChoroplethEnabled;
uniform float uChoroplethOpacity;
uniform float uChoroplethSpeed;
uniform float uChoroplethGridSize;
uniform float uChoroplethHeatMode;
uniform float uChoroplethSmoothing;
`,
    functions: `vec3 choroplethWave(vec2 uv, float t) {
  float gridSize = uChoroplethGridSize;
  vec2 cell = floor(uv * gridSize);
  vec2 cellUv = fract(uv * gridSize);
  float cellHash = hash21(cell);
  float bandIdx = cell.x / gridSize;
  int specIdx = int(clamp(bandIdx * 63.0, 0.0, 63.0));
  float specVal = uSpectrum[specIdx];
  float heat = mix(cellHash * 0.3, specVal, 0.5 + uChoroplethHeatMode * 0.3);
  heat += sin(cell.y * 0.8 + t * uChoroplethSpeed) * 0.15;
  heat = clamp(heat, 0.0, 1.0);
  float smooth2 = uChoroplethSmoothing;
  vec3 cold = getPaletteColor(0.15);
  vec3 mid2 = getPaletteColor(0.5);
  vec3 hot = getPaletteColor(0.9);
  vec3 heatColor = heat < 0.5 ? mix(cold, mid2, heat * 2.0) : mix(mid2, hot, (heat - 0.5) * 2.0);
  float border = (1.0 - smoothstep(0.0, smooth2, min(cellUv.x, cellUv.y))) + smoothstep(1.0 - smooth2, 1.0, max(cellUv.x, cellUv.y));
  border = clamp(border, 0.0, 1.0);
  vec3 col = mix(heatColor, getPaletteColor(0.05) * 0.3, border * 0.6);
  col *= (0.5 + uPeak * 0.5);
  return col * uChoroplethOpacity;
}`,
    mainCall: `  if (uChoroplethEnabled > 0.5) color += choroplethWave(effectUv, uTime);
`
  },

  {
    id: 'gen-sankey-flow',
    uniforms: `uniform float uSankeyEnabled;
uniform float uSankeyOpacity;
uniform float uSankeySpeed;
uniform float uSankeyFlowCount;
uniform float uSankeySpread;
uniform float uSankeyColorSeed;
`,
    functions: `vec3 sankeyFlow(vec2 uv, float t) {
  float count = max(2.0, uSankeyFlowCount);
  vec3 col = vec3(0.0);
  for (float i = 0.0; i < 8.0; i++) {
    if (i >= count) break;
    float yBase = (i + 0.5) / count;
    float audio = uSpectrum[int(i * 8.0)];
    float flowWidth = (0.3 + audio * 0.5) / count * uSankeySpread;
    float drift = sin(t * uSankeySpeed * 0.5 + i * 2.1) * 0.08;
    float bend = sin(uv.x * 3.14159 + i * 1.7) * 0.06 * (1.0 + audio);
    float y = yBase + drift + bend * uv.x;
    float dist = abs(uv.y - y);
    float flow = smoothstep(flowWidth, flowWidth * 0.3, dist);
    float fade = smoothstep(0.0, 0.15, uv.x) * (1.0 - smoothstep(0.85, 1.0, uv.x));
    float seed = uSankeyColorSeed + i * 0.12;
    vec3 flowColor = getPaletteColor(seed + audio * 0.2);
    float pulse = sin(uv.x * 20.0 - t * uSankeySpeed * 2.0 + i) * 0.5 + 0.5;
    col += flowColor * flow * fade * (0.5 + pulse * 0.5 + audio * 0.3);
  }
  return col * uSankeyOpacity;
}`,
    mainCall: `  if (uSankeyEnabled > 0.5) color += sankeyFlow(effectUv, uTime);
`
  },

  {
    id: 'gen-scatter-plot',
    uniforms: `uniform float uScatterEnabled;
uniform float uScatterOpacity;
uniform float uScatterSpeed;
uniform float uScatterDensity;
uniform float uScatterPointSize;
uniform float uScatterTrail;
`,
    functions: `vec3 scatterPlot(vec2 uv, float t) {
  vec3 col = vec3(0.0);
  float count = uScatterDensity * 80.0;
  for (float i = 0.0; i < 80.0; i++) {
    if (i >= count) break;
    float hash1 = fract(sin(i * 127.1) * 43758.5453);
    float hash2 = fract(sin(i * 269.5) * 43758.5453);
    int specIdx = int(clamp(hash1 * 63.0, 0.0, 63.0));
    float spec = uSpectrum[specIdx];
    float x = hash1 + sin(t * uScatterSpeed * 0.3 + i * 0.7) * 0.08;
    float y = hash2 + cos(t * uScatterSpeed * 0.2 + i * 0.5) * 0.06 + spec * 0.15;
    vec2 point = vec2(x, y);
    float dist = length(uv - point);
    float size = uScatterPointSize * (1.0 + spec * 2.0);
    float dot = smoothstep(size, size * 0.3, dist);
    float glow = exp(-dist * 30.0) * 0.3;
    vec3 dotColor = getPaletteColor(hash1 + uPeak * 0.1);
    col += dotColor * (dot + glow);
    if (uScatterTrail > 0.01) {
      for (float j = 1.0; j < 4.0; j++) {
        float trailT = t - j * 0.05 * uScatterTrail;
        float tx = hash1 + sin(trailT * uScatterSpeed * 0.3 + i * 0.7) * 0.08;
        float ty = hash2 + cos(trailT * uScatterSpeed * 0.2 + i * 0.5) * 0.06;
        float trailDist = length(uv - vec2(tx, ty));
        col += dotColor * exp(-trailDist * 40.0) * 0.15 / j;
      }
    }
  }
  return col * uScatterOpacity;
}`,
    mainCall: `  if (uScatterEnabled > 0.5) color += scatterPlot(effectUv, uTime);
`
  },

  {
    id: 'gen-radial-bar',
    uniforms: `uniform float uRadialBarEnabled;
uniform float uRadialBarOpacity;
uniform float uRadialBarSpeed;
uniform float uRadialBarCount;
uniform float uRadialBarWidth;
uniform float uRadialBarInnerRadius;
`,
    functions: `vec3 radialBar(vec2 uv, float t) {
  vec2 centered = uv * 2.0 - 1.0;
  float dist = length(centered);
  float angle = atan(centered.y, centered.x);
  float normAngle = (angle + 3.14159) / 6.28318;
  float count = max(4.0, uRadialBarCount);
  float barIdx = floor(normAngle * count);
  float barFrac = fract(normAngle * count);
  float barCenter = abs(barFrac - 0.5) * 2.0;
  float inBar = (1.0 - smoothstep(0.85, 1.0, barCenter));
  int specIdx = int(clamp(barIdx / count * 63.0, 0.0, 63.0));
  float spec = uSpectrum[specIdx];
  float barLen = uRadialBarInnerRadius + (1.0 - uRadialBarInnerRadius) * spec;
  float barLenAnim = mix(barLen, 1.0 - uRadialBarInnerRadius, sin(t * uRadialBarSpeed + barIdx * 0.5) * 0.5 + 0.5);
  barLenAnim = max(barLenAnim, uRadialBarInnerRadius);
  float inRadius = smoothstep(uRadialBarInnerRadius - 0.01, uRadialBarInnerRadius + 0.01, dist);
  float inLength = smoothstep(barLenAnim + 0.01, barLenAnim - 0.01, dist);
  float bar = inBar * inRadius * inLength;
  float width = uRadialBarWidth;
  float edge = smoothstep(width, width * 0.5, abs(dist - barLenAnim));
  vec3 barColor = getPaletteColor(barIdx / count + spec * 0.15);
  barColor *= 0.5 + spec * 0.5 + edge * 0.3;
  float innerGlow = smoothstep(uRadialBarInnerRadius + 0.05, uRadialBarInnerRadius, dist) * smoothstep(uRadialBarInnerRadius - 0.05, uRadialBarInnerRadius, dist);
  vec3 col = barColor * bar + vec3(0.3, 0.4, 0.6) * innerGlow * 0.3;
  return col * uRadialBarOpacity;
}`,
    mainCall: `  if (uRadialBarEnabled > 0.5) color += radialBar(effectUv, uTime);
`
  },

  // Complex Visual Generators
  {
    id: 'gen-reaction-diffusion',
    uniforms: `uniform float uReactionDiffusionEnabled;
uniform float uReactionDiffusionOpacity;
uniform float uReactionDiffusionSpeed;
uniform float uReactionDiffusionFeed;
uniform float uReactionDiffusionKill;
uniform float uReactionDiffusionScale;
`,
    functions: `vec3 reactionDiffusion(vec2 uv, float t) {
  vec2 p = uv * uReactionDiffusionScale;
  float feed = uReactionDiffusionFeed;
  float kill = uReactionDiffusionKill;
  float a = 1.0;
  float b = 0.0;
  for (float i = 0.0; i < 20.0; i++) {
    float phase = i * 0.31415 + t * uReactionDiffusionSpeed;
    vec2 samplePt = p + vec2(cos(phase), sin(phase * 1.3)) * 0.1;
    float n = fbm(samplePt + i * 0.1);
    float audio = uSpectrum[int(clamp(abs(n) * 63.0, 0.0, 63.0))];
    float lapA = sin(p.x * 6.0 + phase) * cos(p.y * 6.0 - phase) * 0.5;
    float lapB = cos(p.x * 5.0 - phase * 0.7) * sin(p.y * 5.0 + phase * 0.7) * 0.5;
    lapA += audio * 0.2;
    float reaction = a * b * b;
    float dA = 1.0 * lapA - reaction + feed * (1.0 - a);
    float dB = 0.5 * lapB + reaction - (kill + feed) * b;
    a = clamp(a + dA * 0.03, 0.0, 1.0);
    b = clamp(b + dB * 0.03, 0.0, 1.0);
  }
  float pattern = a - b;
  vec3 col = getPaletteColor(pattern * 0.5 + 0.5);
  col *= (0.4 + abs(pattern) * 0.6) * (0.8 + uRms * 0.4);
  return col * uReactionDiffusionOpacity;
}`,
    mainCall: `  if (uReactionDiffusionEnabled > 0.5) color += reactionDiffusion(effectUv, uTime);
`
  },

  {
    id: 'gen-penrose-tiling',
    uniforms: `uniform float uPenroseEnabled;
uniform float uPenroseOpacity;
uniform float uPenroseSpeed;
uniform float uPenroseScale;
uniform float uPenroseRotation;
uniform float uPenroseHighlight;
`,
    functions: `vec3 penroseTiling(vec2 uv, float t) {
  vec2 p = (uv - 0.5) * uPenroseScale * 2.0;
  float rot = uPenroseRotation + t * uPenroseSpeed * 0.1;
  float c = cos(rot), s = sin(rot);
  p = mat2(c, -s, s, c) * p;
  float phi = 1.6180339887498;
  float golden = phi;
  float tileVal = 0.0;
  for (float i = 0.0; i < 6.0; i++) {
    float angle = i * 3.14159 / 5.0;
    vec2 axis = vec2(cos(angle), sin(angle));
    float proj = dot(p, axis);
    float stripe = abs(fract(proj * golden * 0.5 + t * uPenroseSpeed * 0.05) - 0.5) * 2.0;
    tileVal += stripe;
  }
  tileVal /= 6.0;
  float accent = smoothstep(uPenroseHighlight, uPenroseHighlight * 0.5, tileVal);
  float audio = uSpectrum[int(clamp(tileVal * 63.0, 0.0, 63.0))];
  vec3 col = getPaletteColor(tileVal + audio * 0.2);
  col = mix(col, col * 1.5 + vec3(0.2, 0.3, 0.5), accent * 0.3);
  col *= (0.5 + audio * 0.5);
  float edgeDetect = fwidth(tileVal);
  float edge = (1.0 - smoothstep(0.0, 0.02, abs(fract(tileVal * 5.0) - 0.5) - 0.45));
  col += vec3(0.3, 0.4, 0.6) * edge * 0.2;
  return col * uPenroseOpacity;
}`,
    mainCall: `  if (uPenroseEnabled > 0.5) color += penroseTiling(effectUv, uTime);
`
  },

  {
    id: 'gen-strange-attractor',
    uniforms: `uniform float uStrangeAttractorEnabled;
uniform float uStrangeAttractorOpacity;
uniform float uStrangeAttractorSpeed;
uniform float uStrangeAttractorType;
uniform float uStrangeAttractorTrail;
uniform float uStrangeAttractorColor;
`,
    functions: `vec3 strangeAttractor(vec2 uv, float t) {
  vec2 centered = uv * 2.0 - 1.0;
  centered.x *= uAspect;
  vec3 col = vec3(0.0);
  float trailLen = uStrangeAttractorTrail * 200.0;
  float atype = uStrangeAttractorType;
  for (float i = 0.0; i < 200.0; i++) {
    float tt = t * uStrangeAttractorSpeed - i * 0.005;
    float x = 0.1, y = 0.1;
    for (float j = 0.0; j < 50.0; j++) {
      float step2 = tt + j * 0.01;
      float xn, yn;
      if (atype < 0.5) {
        xn = sin(1.4 * y) - cos(1.4 * x) + step2 * 0.001;
        yn = sin(2.0 * x) - cos(2.0 * y);
      } else if (atype < 1.5) {
        float a2 = -2.24, b2 = 0.43, c2 = -0.65, d2 = -2.43;
        xn = sin(a2 * y) - cos(b2 * x);
        yn = sin(c2 * x) - cos(d2 * y);
      } else {
        float a2 = 1.7, b2 = 1.7;
        xn = sin(a2 * y) + cos(a2 * x);
        yn = sin(b2 * x) - cos(b2 * y);
      }
      x = xn; y = yn;
    }
    vec2 pt = vec2(x, y) * 0.35;
    float dist = length(centered - pt);
    float fade = 1.0 - i / trailLen;
    float glow = exp(-dist * 60.0) * fade;
    vec3 ptColor = getPaletteColor(uStrangeAttractorColor + i * 0.003);
    col += ptColor * glow;
  }
  col *= (0.5 + uRms * 0.5);
  return col * uStrangeAttractorOpacity;
}`,
    mainCall: `  if (uStrangeAttractorEnabled > 0.5) color += strangeAttractor(effectUv, uTime);
`
  },

  {
    id: 'gen-l-system',
    uniforms: `uniform float uLSystemEnabled;
uniform float uLSystemOpacity;
uniform float uLSystemSpeed;
uniform float uLSystemGenerations;
uniform float uLSystemAngle;
uniform float uLSystemBranchScale;
`,
    functions: `vec3 lSystem(vec2 uv, float t) {
  vec2 centered = uv * 2.0 - 1.0;
  centered.x *= uAspect;
  vec3 col = vec3(0.0);
  float gens = max(2.0, uLSystemGenerations);
  float angle = uLSystemAngle;
  float branchScale = uLSystemBranchScale;
  for (float branch = 0.0; branch < 6.0; branch++) {
    float bAngle = branch * 6.28318 / 6.0 + t * uLSystemSpeed * 0.1;
    vec2 pos = vec2(0.0);
    vec2 dir = vec2(cos(bAngle), sin(bAngle));
    float len = 0.4;
    float audio = uSpectrum[int(branch * 10.0)] * 0.5;
    for (float g = 0.0; g < 8.0; g++) {
      if (g >= gens) break;
      vec2 end = pos + dir * len;
      float dist = sdSegment(centered, pos, end);
      float width = 0.005 * (1.0 - g / gens) * (1.0 + audio * 0.5);
      float line = smoothstep(width, width * 0.3, dist);
      float glow = exp(-dist * 200.0) * 0.2;
      vec3 branchColor = getPaletteColor(branch / 6.0 + g * 0.05 + t * uLSystemSpeed * 0.02);
      col += branchColor * (line + glow) * (1.0 - g / gens * 0.5);
      pos = end;
      float twist = angle + sin(t * uLSystemSpeed + g * 1.5 + branch) * 0.2;
      float ca = cos(twist), sa = sin(twist);
      dir = vec2(dir.x * ca - dir.y * sa, dir.x * sa + dir.y * ca);
      len *= branchScale;
    }
  }
  col *= (0.5 + uPeak * 0.5);
  return col * uLSystemOpacity;
}`,
    mainCall: `  if (uLSystemEnabled > 0.5) color += lSystem(effectUv, uTime);
`
  },

  {
    id: 'gen-raymarch-terrain',
    uniforms: `uniform float uRaymarchTerrainEnabled;
uniform float uRaymarchTerrainOpacity;
uniform float uRaymarchTerrainSpeed;
uniform float uRaymarchTerrainHeight;
uniform float uRaymarchTerrainDetail;
uniform float uRaymarchTerrainFog;
`,
    functions: `float terrainHeight(vec2 p, float t) {
  float h = 0.0;
  float amp = 1.0;
  float freq = 1.0;
  for (float i = 0.0; i < 8.0; i++) {
    if (i >= uRaymarchTerrainDetail) break;
    h += fbm(p * freq + t * uRaymarchTerrainSpeed * 0.1) * amp;
    freq *= 2.0;
    amp *= 0.5;
  }
  return h * uRaymarchTerrainHeight;
}

vec3 raymarchTerrain(vec2 uv, float t) {
  vec2 centered = uv * 2.0 - 1.0;
  float camAngle = t * uRaymarchTerrainSpeed * 0.15;
  vec3 ro = vec3(sin(camAngle) * 2.0, 1.5, cos(camAngle) * 2.0 - 3.0);
  vec3 rd = normalize(vec3(centered.x * uAspect, centered.y - 0.3, 1.0));
  float totalDist = 0.0;
  vec3 col = vec3(0.0);
  for (float i = 0.0; i < 64.0; i++) {
    vec3 p = ro + rd * totalDist;
    float h = terrainHeight(p.xz, t);
    float audio = uSpectrum[int(clamp(abs(p.x) * 10.0, 0.0, 63.0))];
    h += audio * 0.3 * uRaymarchTerrainHeight;
    float surfaceY = h - p.y;
    if (surfaceY < 0.01) {
      vec3 normal = vec3(0.0, 1.0, 0.0);
      float slope = 1.0 - dot(normal, normalize(vec3(h - terrainHeight(p.xz + vec2(0.01, 0.0), t), 0.01, 0.0)));
      vec3 terrainCol = h < -0.2 ? getPaletteColor(0.2) : h < 0.3 ? getPaletteColor(0.45) : getPaletteColor(0.65);
      terrainCol = mix(terrainCol, getPaletteColor(0.95), smoothstep(0.6, 1.0, h));
      float fog = exp(-totalDist * uRaymarchTerrainFog);
      col = terrainCol * fog * (0.8 + uRms * 0.3);
      break;
    }
    totalDist += max(surfaceY * 0.5, 0.02);
  }
  if (totalDist > 30.0) col = mix(getPaletteColor(0.55), getPaletteColor(0.15), length(centered));
  return col * uRaymarchTerrainOpacity;
}`,
    mainCall: `  if (uRaymarchTerrainEnabled > 0.5) color += raymarchTerrain(effectUv, uTime);
`
  },

  {
    id: 'gen-spirograph',
    uniforms: `uniform float uSpirographEnabled;
uniform float uSpirographOpacity;
uniform float uSpirographSpeed;
uniform float uSpirographInnerRatio;
uniform float uSpirographPenOffset;
uniform float uSpirographRotations;
`,
    functions: `vec3 spirograph(vec2 uv, float t) {
  vec2 centered = uv * 2.0 - 1.0;
  centered.x *= uAspect;
  vec3 col = vec3(0.0);
  float R = 1.0;
  float r = R * uSpirographInnerRatio;
  float d = r * uSpirographPenOffset;
  float rotations = max(1.0, uSpirographRotations);
  float speed = uSpirographSpeed;
  float audio = uRms * 0.3 + uPeak * 0.2;
  float minDist = 10.0;
  for (float i = 0.0; i < 500.0; i++) {
    float theta = i / 500.0 * rotations * 6.28318 + t * speed * 0.2;
    float specIdx = i / 500.0;
    float spec = uSpectrum[int(specIdx * 63.0)];
    float angle = theta + audio * spec * 0.5;
    float x = (R - r) * cos(angle) + d * cos((R - r) / r * angle);
    float y = (R - r) * sin(angle) - d * sin((R - r) / r * angle);
    vec2 pt = vec2(x, y) * 0.4;
    float dist = length(centered - pt);
    minDist = min(minDist, dist);
    float glow = exp(-dist * 200.0) * (0.02 + spec * 0.03);
    col += getPaletteColor(i / 500.0 + t * 0.05) * glow;
  }
  float lineGlow = exp(-minDist * 400.0) * 0.8 + (1.0 - smoothstep(0.0, 0.005, minDist));
  vec3 lineColor = getPaletteColor(0.3 + audio * 0.3);
  col += lineColor * lineGlow;
  return col * uSpirographOpacity;
}`,
    mainCall: `  if (uSpirographEnabled > 0.5) color += spirograph(effectUv, uTime);
`
  },

  {
    id: 'gen-uv-feedback',
    uniforms: `uniform float uUvFeedbackEnabled;
uniform float uUvFeedbackOpacity;
uniform float uUvFeedbackSpeed;
uniform float uUvFeedbackIterations;
uniform float uUvFeedbackDistortion;
uniform float uUvFeedbackZoom;
`,
    functions: `vec3 uvFeedback(vec2 uv, float t) {
  vec2 p = uv;
  float iterations = max(2.0, uUvFeedbackIterations);
  float distortion = uUvFeedbackDistortion;
  float zoom = uUvFeedbackZoom;
  float speed = uUvFeedbackSpeed;
  vec3 col = vec3(0.0);
  for (float i = 0.0; i < 10.0; i++) {
    if (i >= iterations) break;
    float angle = i * 0.618033 * 6.28318 + t * speed * 0.1;
    float ca = cos(angle), sa = sin(angle);
    vec2 centered = p - 0.5;
    centered = vec2(centered.x * ca - centered.y * sa, centered.x * sa + centered.y * ca);
    float dist = length(centered);
    centered *= 1.0 + zoom * 0.02;
    centered += vec2(sin(t * speed * 0.3 + i * 1.7) * distortion * 0.02, cos(t * speed * 0.2 + i * 2.3) * distortion * 0.02);
    p = centered + 0.5;
    float audio = uSpectrum[int(clamp(dist * 63.0, 0.0, 63.0))];
    float warp = sin(p.x * 10.0 + t * speed) * cos(p.y * 10.0 - t * speed) * 0.02 * (1.0 + audio * distortion);
    p += vec2(warp, warp * 0.7);
    if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) break;
    float fade = 1.0 - i / iterations;
    float band = fract(i * 0.618033);
    col += getPaletteColor(band + t * speed * 0.02) * fade * 0.15 * (1.0 + audio * 0.5);
  }
  return col * uUvFeedbackOpacity;
}`,
    mainCall: `  if (uUvFeedbackEnabled > 0.5) color += uvFeedback(effectUv, uTime);
`
  },

  {
    id: 'gen-droste-effect',
    uniforms: `uniform float uDrosteEnabled;
uniform float uDrosteOpacity;
uniform float uDrosteSpeed;
uniform float uDrosteZoomRate;
uniform float uDrosteRotations;
uniform float uDrosteFrameCount;
`,
    functions: `vec3 drosteEffect(vec2 uv, float t) {
  vec2 p = uv - 0.5;
  float rot = uDrosteRotations;
  float zoomRate = uDrosteZoomRate;
  float count = max(2.0, uDrosteFrameCount);
  float speed = uDrosteSpeed;
  vec3 col = vec3(0.0);
  float angle = atan(p.y, p.x);
  float radius = length(p);
  for (float i = 0.0; i < 12.0; i++) {
    if (i >= count) break;
    float phase = (t * speed * 0.15 + i * zoomRate) * 6.28318;
    float frameRadius = fract(t * speed * 0.15 + i * zoomRate);
    float frameAngle = phase * rot;
    float ca = cos(frameAngle), sa = sin(frameAngle);
    vec2 rotated = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
    vec2 scaled = rotated / (0.5 + frameRadius * 1.5) + 0.5;
    if (scaled.x < 0.0 || scaled.x > 1.0 || scaled.y < 0.0 || scaled.y > 1.0) continue;
    int specIdx = int(clamp(scaled.x * 63.0, 0.0, 63.0));
    float audio = uSpectrum[specIdx];
    float fade = 1.0 - i / count;
    float innerMask = (1.0 - smoothstep(0.45, 0.5, radius));
    vec3 frameColor = getPaletteColor(i / count * 0.5 + angle / 6.28318 * 0.5 + audio * 0.15);
    float border = (1.0 - smoothstep(0.0, 0.02, abs(radius - (0.3 + frameRadius * 0.2))));
    col = mix(col, frameColor, innerMask * fade * 0.5);
    col += getPaletteColor(0.7) * border * fade * 0.3;
  }
  col *= (0.6 + uRms * 0.4);
  return col * uDrosteOpacity;
}`,
    mainCall: `  if (uDrosteEnabled > 0.5) color += drosteEffect(effectUv, uTime);
`
  },

  {
    id: 'gen-equalizer-matrix',
    uniforms: `uniform float uEqualizerMatrixEnabled;
uniform float uEqualizerMatrixOpacity;
uniform float uEqualizerMatrixSpeed;
uniform float uEqualizerMatrixRows;
uniform float uEqualizerMatrixGap;
uniform float uEqualizerMatrixDepth;
`,
    functions: `vec3 equalizerMatrix(vec2 uv, float t) {
  vec3 col = vec3(0.0);
  float rows = max(4.0, uEqualizerMatrixRows);
  float gap = uEqualizerMatrixGap;
  float depth = uEqualizerMatrixDepth;
  for (float row = 0.0; row < 16.0; row++) {
    if (row >= rows) break;
    float yBase = (row + 0.5) / rows;
    float rowDist = abs(uv.y - yBase) - gap * 0.5 / rows;
    if (rowDist > 0.02) continue;
    float timeOffset = row * 0.15 + t * uEqualizerMatrixSpeed;
    float perspectiveScale = 1.0 - row / rows * depth * 0.3;
    float xScale = (uv.x - 0.5) / perspectiveScale + 0.5;
    if (xScale < 0.0 || xScale > 1.0) continue;
    float bandIdx = floor(xScale * 32.0);
    int specIdx = int(clamp(bandIdx * 2.0, 0.0, 63.0));
    float amp = uSpectrum[specIdx];
    float trailAmp = uTrailSpectrum[specIdx];
    float barHeight = amp * 0.8 + trailAmp * 0.2;
    float barWidth = 1.0 / 32.0 * 0.85;
    float barX = (bandIdx + 0.5) / 32.0;
    float barDist = abs(xScale - barX);
    if (barDist > barWidth * 0.5) continue;
    float barTop = yBase - barHeight * 0.5 / rows;
    float inBar = smoothstep(yBase + gap * 0.5 / rows, yBase, uv.y) * smoothstep(barTop - 0.005, barTop + 0.005, uv.y);
    float fadeRow = 1.0 - row / rows * 0.5;
    vec3 barColor = getPaletteColor(bandIdx / 32.0 + amp * 0.2) * (0.5 + amp);
    float pulse = sin(t * uEqualizerMatrixSpeed * 2.0 + bandIdx * 0.5 + row) * 0.5 + 0.5;
    col += barColor * inBar * fadeRow * (0.7 + pulse * 0.3);
  }
  return col * uEqualizerMatrixOpacity;
}`,
    mainCall: `  if (uEqualizerMatrixEnabled > 0.5) color += equalizerMatrix(effectUv, uTime);
`
  },

  {
    id: 'gen-metaball',
    uniforms: `uniform float uMetaballEnabled;
uniform float uMetaballOpacity;
uniform float uMetaballSpeed;
uniform float uMetaballCount;
uniform float uMetaballThreshold;
uniform float uMetaballScale;
`,
    functions: `vec3 metaball(vec2 uv, float t) {
  vec2 p = uv * uMetaballScale;
  float threshold = uMetaballThreshold;
  float count = max(2.0, uMetaballCount);
  float field = 0.0;
  float closestDist = 10.0;
  vec2 closestId = vec2(0.0);
  for (float i = 0.0; i < 8.0; i++) {
    if (i >= count) break;
    float phase = i * 2.399 + t * uMetaballSpeed * 0.3;
    float radius = 0.15 + uSpectrum[int(i * 8.0)] * 0.15;
    vec2 center = vec2(0.5 + sin(phase) * 0.25, 0.5 + cos(phase * 1.3) * 0.25) * uMetaballScale;
    float dist = length(p - center);
    field += radius * radius / (dist * dist + 0.001);
    if (dist < closestDist) {
      closestDist = dist;
      closestId = center;
    }
  }
  float surface = smoothstep(threshold - 0.1, threshold + 0.1, field);
  float edge = smoothstep(threshold, threshold - 0.02, field) * smoothstep(threshold - 0.15, threshold - 0.1, field);
  float glow = exp(-abs(field - threshold) * 8.0) * 0.3;
  vec3 innerColor = getPaletteColor(hash21(closestId) + uRms * 0.2);
  vec3 edgeColor = getPaletteColor(0.8 + uPeak * 0.1);
  vec3 col = innerColor * surface + edgeColor * edge + edgeColor * glow;
  col *= (0.5 + uRms * 0.5);
  return col * uMetaballOpacity;
}`,
    mainCall: `  if (uMetaballEnabled > 0.5) color += metaball(effectUv, uTime);
`
  },

  {
    id: 'gen-interference-pattern',
    uniforms: `uniform float uInterferenceEnabled;
uniform float uInterferenceOpacity;
uniform float uInterferenceSpeed;
uniform float uInterferenceSourceCount;
uniform float uInterferenceWavelength;
uniform float uInterferenceMode;
`,
    functions: `vec3 interferencePattern(vec2 uv, float t) {
  vec2 centered = uv * 2.0 - 1.0;
  centered.x *= uAspect;
  float count = max(2.0, uInterferenceSourceCount);
  float wavelength = uInterferenceWavelength;
  float mode = uInterferenceMode;
  float wave = 0.0;
  for (float i = 0.0; i < 8.0; i++) {
    if (i >= count) break;
    float angle = i / count * 6.28318 + t * uInterferenceSpeed * 0.1;
    float radius = 0.3 + uSpectrum[int(i * 8.0)] * 0.2;
    vec2 source = vec2(cos(angle), sin(angle)) * radius;
    float dist = length(centered - source);
    float phase = dist / wavelength * 6.28318 - t * uInterferenceSpeed;
    if (mode < 0.5) {
      wave += sin(phase);
    } else if (mode < 1.5) {
      wave += cos(phase) * exp(-dist * 2.0);
    } else {
      wave += sin(phase) * (1.0 / (1.0 + dist * 3.0));
    }
  }
  wave /= count;
  float pattern = wave * 0.5 + 0.5;
  vec3 bright = getPaletteColor(pattern + uPeak * 0.1);
  vec3 dark = getPaletteColor(pattern * 0.3);
  vec3 col = mix(dark, bright, smoothstep(0.45, 0.55, pattern));
  float rings = abs(wave);
  col += getPaletteColor(0.9) * (1.0 - smoothstep(0.0, 0.03, rings)) * 0.5;
  return col * uInterferenceOpacity;
}`,
    mainCall: `  if (uInterferenceEnabled > 0.5) color += interferencePattern(effectUv, uTime);
`
  },

  {
    id: 'gen-terrain-hypsometric',
    uniforms: `uniform float uTerrainHypsometricEnabled;
uniform float uTerrainHypsometricOpacity;
uniform float uTerrainHypsometricSpeed;
uniform float uTerrainHypsometricScale;
uniform float uTerrainHypsometricContourInterval;
uniform float uTerrainHypsometricElevation;
`,
    functions: `vec3 terrainHypsometric(vec2 uv, float t) {
  vec2 p = (uv - 0.5) * uTerrainHypsometricScale * 2.0;
  float elevation = 0.0;
  float amp = 1.0;
  float freq = 1.0;
  for (float i = 0.0; i < 6.0; i++) {
    elevation += sin(p.x * freq * 2.0 + t * uTerrainHypsometricSpeed * 0.1 * (i + 1.0) * 0.3) * amp;
    elevation += cos(p.y * freq * 1.8 - t * uTerrainHypsometricSpeed * 0.08 * (i + 1.0) * 0.3) * amp;
    elevation += sin((p.x + p.y) * freq * 1.5 + t * uTerrainHypsometricSpeed * 0.05) * amp * 0.5;
    freq *= 2.0;
    amp *= 0.5;
  }
  float audio = uSpectrum[int(clamp(abs(elevation) * 30.0, 0.0, 63.0))];
  elevation = elevation * uTerrainHypsometricElevation + audio * 0.3;
  float norm = elevation * 0.5 + 0.5;
  norm = clamp(norm, 0.0, 1.0);
  float contour = uTerrainHypsometricContourInterval;
  float contourLine = 1.0 - smoothstep(0.0, 0.04, abs(fract(norm / contour) - 0.5) * contour * 2.0);
  vec3 deep = getPaletteColor(0.0);
  vec3 shallow = getPaletteColor(0.15);
  vec3 lowland = getPaletteColor(0.3);
  vec3 highland = getPaletteColor(0.55);
  vec3 mountain = getPaletteColor(0.7);
  vec3 snow = getPaletteColor(0.95);
  vec3 bandColor;
  if (norm < 0.2) bandColor = mix(deep, shallow, norm / 0.2);
  else if (norm < 0.4) bandColor = mix(shallow, lowland, (norm - 0.2) / 0.2);
  else if (norm < 0.6) bandColor = mix(lowland, highland, (norm - 0.4) / 0.2);
  else if (norm < 0.8) bandColor = mix(highland, mountain, (norm - 0.6) / 0.2);
  else bandColor = mix(mountain, snow, (norm - 0.8) / 0.2);
  vec3 col = bandColor + getPaletteColor(0.4) * 0.3 * contourLine;
  return col * uTerrainHypsometricOpacity;
}`,
    mainCall: `  if (uTerrainHypsometricEnabled > 0.5) color += terrainHypsometric(effectUv, uTime);
`
  },

  {
    id: 'gen-phyllotaxis',
    uniforms: `uniform float uPhyllotaxisEnabled;
uniform float uPhyllotaxisOpacity;
uniform float uPhyllotaxisSpeed;
uniform float uPhyllotaxisCount;
uniform float uPhyllotaxisPointSize;
uniform float uPhyllotaxisSpread;
`,
    functions: `vec3 phyllotaxis(vec2 uv, float t) {
  vec2 centered = uv * 2.0 - 1.0;
  centered.x *= uAspect;
  vec3 col = vec3(0.0);
  float goldenAngle = 2.39996323;
  float count = max(20.0, uPhyllotaxisCount);
  float spread = uPhyllotaxisSpread;
  for (float i = 0.0; i < 300.0; i++) {
    if (i >= count) break;
    float angle = i * goldenAngle + t * uPhyllotaxisSpeed * 0.1;
    float r = sqrt(i / count) * spread;
    int specIdx = int(clamp(i / count * 63.0, 0.0, 63.0));
    float audio = uSpectrum[specIdx];
    r *= (1.0 + audio * 0.15);
    vec2 pt = vec2(cos(angle), sin(angle)) * r;
    float dist = length(centered - pt);
    float size = uPhyllotaxisPointSize * (1.0 + audio * 1.5) * (1.0 - i / count * 0.3);
    float dot2 = smoothstep(size, size * 0.3, dist);
    float glow = exp(-dist * 80.0) * 0.2;
    vec3 petalColor = getPaletteColor(i / count + sin(t * 0.2) * 0.1);
    float ring = 1.0 + sin(i * 0.1 + t * uPhyllotaxisSpeed) * 0.15;
    col += petalColor * (dot2 + glow) * ring;
  }
  return col * uPhyllotaxisOpacity;
}`,
    mainCall: `  if (uPhyllotaxisEnabled > 0.5) color += phyllotaxis(effectUv, uTime);
`
  },

  {
    id: 'gen-deep-ocean',
    uniforms: `uniform float uDeepOceanEnabled;
uniform float uDeepOceanOpacity;
uniform float uDeepOceanSpeed;
uniform float uDeepOceanDepth;
uniform float uDeepOceanBiolum;
uniform float uDeepOceanCaustic;
`,
    functions: `vec3 deepOcean(vec2 uv, float t) {
  vec3 col = vec3(0.0);
  float speed = uDeepOceanSpeed;
  float depth = uDeepOceanDepth;
  vec2 p = uv;
  float causticStrength = uDeepOceanCaustic;
  float c1 = sin(p.x * 12.0 + t * speed * 0.5) * sin(p.y * 14.0 - t * speed * 0.4);
  float c2 = sin(p.x * 8.0 - t * speed * 0.3 + 1.5) * cos(p.y * 10.0 + t * speed * 0.35);
  float caustics = (c1 + c2) * 0.5 * causticStrength;
  caustics = max(caustics, 0.0);
  caustics *= smoothstep(0.6, 1.0, caustics + 0.5);
  vec3 deepBlue = getPaletteColor(0.05) * (1.0 - depth * 0.5);
  vec3 midWater = getPaletteColor(0.15);
  vec3 causticColor = getPaletteColor(0.35) * caustics;
  col = mix(deepBlue, midWater, uv.y) + causticColor;
  float biolum = uDeepOceanBiolum;
  for (float i = 0.0; i < 20.0; i++) {
    float hash = fract(sin(i * 127.1) * 43758.5453);
    int specIdx = int(hash * 63.0);
    float audio = uSpectrum[specIdx];
    float x = fract(sin(i * 269.5 + t * speed * 0.05) * 0.5 + 0.5);
    float y = fract(cos(i * 183.3 - t * speed * 0.03) * 0.5 + 0.5);
    vec2 pt = vec2(x, y);
    float dist = length(uv - pt);
    float glow = exp(-dist * 100.0) * biolum * (0.3 + audio * 0.7);
    float pulse = sin(t * 2.0 + i * 3.7) * 0.5 + 0.5;
    vec3 bioColor = mix(getPaletteColor(0.45), getPaletteColor(0.65), hash) * glow * pulse;
    col += bioColor;
  }
  float waveDistortion = sin(uv.y * 20.0 + t * speed) * 0.01;
  col += getPaletteColor(0.1) * 0.3 * (1.0 - smoothstep(0.0, 0.5, abs(sin(uv.x * 40.0 + t * speed + waveDistortion * 100.0))));
  col *= (0.8 + uRms * 0.2);
  return col * uDeepOceanOpacity;
}`,
    mainCall: `  if (uDeepOceanEnabled > 0.5) color += deepOcean(effectUv, uTime);
`
  },

  {
    id: 'gen-holographic-prism',
    uniforms: `uniform float uHolographicPrismEnabled;
uniform float uHolographicPrismOpacity;
uniform float uHolographicPrismSpeed;
uniform float uHolographicPrismDispersion;
uniform float uHolographicPrismAngle;
uniform float uHolographicPrismFacets;
`,
    functions: `vec3 holographicPrism(vec2 uv, float t) {
  vec2 centered = uv * 2.0 - 1.0;
  centered.x *= uAspect;
  float facets = max(3.0, uHolographicPrismFacets);
  float angle = atan(centered.y, centered.x);
  float dist = length(centered);
  float dispersion = uHolographicPrismDispersion;
  float prismAngle = uHolographicPrismAngle + t * uHolographicPrismSpeed * 0.05;
  float wedge = 6.28318 / facets;
  float sectorAngle = mod(angle - prismAngle, wedge);
  float halfWedge = wedge * 0.5;
  float fromCenter = abs(sectorAngle - halfWedge) / halfWedge;
  float prismShape = (1.0 - smoothstep(0.7, 1.0, dist)) * smoothstep(0.0, 0.05, dist);
  float r = prismShape * (0.5 + fromCenter * dispersion);
  float g = prismShape * (0.5 + fromCenter * dispersion * 0.7);
  float b = prismShape * (0.5 + fromCenter * dispersion * 0.4);
  r += sin(dist * 20.0 - t * uHolographicPrismSpeed * 2.0) * 0.15;
  g += sin(dist * 20.0 - t * uHolographicPrismSpeed * 2.0 + 2.094) * 0.15;
  b += sin(dist * 20.0 - t * uHolographicPrismSpeed * 2.0 + 4.189) * 0.15;
  int specIdx = int(clamp(abs(angle) * 10.0, 0.0, 63.0));
  float audio = uSpectrum[specIdx];
  vec3 rainbow = vec3(
    sin(fromCenter * 6.28318 + t * uHolographicPrismSpeed * 0.3) * 0.5 + 0.5,
    sin(fromCenter * 6.28318 + t * uHolographicPrismSpeed * 0.3 + 2.094) * 0.5 + 0.5,
    sin(fromCenter * 6.28318 + t * uHolographicPrismSpeed * 0.3 + 4.189) * 0.5 + 0.5
  );
  vec3 col = rainbow * prismShape * (0.5 + audio * 0.5);
  float edgeGlow = (1.0 - smoothstep(0.0, 0.05, abs(dist - 0.5))) * 2.0;
  col += getPaletteColor(0.85) * edgeGlow * (0.3 + audio * 0.5);
  float scanline = sin(uv.y * 200.0 + t * uHolographicPrismSpeed) * 0.5 + 0.5;
  col *= 0.9 + scanline * 0.1;
  col *= (0.6 + uRms * 0.4);
  return col * uHolographicPrismOpacity;
}`,
    mainCall: `  if (uHolographicPrismEnabled > 0.5) color += holographicPrism(effectUv, uTime);
`
  },

  {
    id: 'gen-boids',
    uniforms: `uniform float uBoidsEnabled;
uniform float uBoidsOpacity;
uniform float uBoidsSpeed;
uniform float uBoidsCount;
uniform float uBoidsCohesion;
uniform float uBoidsVisualRange;
`,
    functions: `vec3 boids(vec2 uv, float t) {
  vec2 centered = uv * 2.0 - 1.0;
  centered.x *= uAspect;
  vec3 col = vec3(0.0);
  float count = min(max(10.0, uBoidsCount), 30.0);
  float speed = uBoidsSpeed;
  float cohesion = uBoidsCohesion;
  float range = uBoidsVisualRange;
  for (float i = 0.0; i < 30.0; i++) {
    if (i >= count) break;
    float hash1 = fract(sin(i * 127.1) * 43758.5453);
    float hash2 = fract(sin(i * 269.5) * 43758.5453);
    float hash3 = fract(sin(i * 419.3) * 43758.5453);
    int specIdx = int(clamp(i * 1.0, 0.0, 63.0));
    float audio = uSpectrum[specIdx];
    float px = hash1 * 2.0 - 1.0 + sin(t * speed * 0.4 + i * 0.7) * 0.3;
    float py = hash2 * 2.0 - 1.0 + cos(t * speed * 0.35 + i * 0.5) * 0.3;
    float vx = cos(t * speed * 0.2 + i * 2.1 + hash3 * 6.28) * 0.3;
    float vy = sin(t * speed * 0.25 + i * 1.7 + hash3 * 3.14) * 0.3;
    for (float j = 0.0; j < 30.0; j++) {
      if (j >= count) break;
      if (i == j) continue;
      float h1 = fract(sin(j * 127.1) * 43758.5453);
      float h2 = fract(sin(j * 269.5) * 43758.5453);
      float ox = h1 * 2.0 - 1.0 + sin(t * speed * 0.4 + j * 0.7) * 0.3;
      float oy = h2 * 2.0 - 1.0 + cos(t * speed * 0.35 + j * 0.5) * 0.3;
      float dist = length(vec2(px - ox, py - oy));
      if (dist < range) {
        vx += (ox - px) * cohesion * 0.01;
        vy += (oy - py) * cohesion * 0.01;
        if (dist < range * 0.3) {
          vx -= (px - ox) * 0.02;
          vy -= (py - oy) * 0.02;
        }
        float avgVx = cos(t * speed * 0.2 + j * 2.1) * 0.3;
        float avgVy = sin(t * speed * 0.25 + j * 1.7) * 0.3;
        vx += (avgVx - vx) * 0.05;
        vy += (avgVy - vy) * 0.05;
      }
    }
    vx += sin(t * speed * 0.15 + i * 3.7) * audio * 0.2;
    vy += cos(t * speed * 0.12 + i * 2.9) * audio * 0.2;
    vec2 boidPos = vec2(px, py);
    vec2 boidDir = normalize(vec2(vx, vy));
    vec2 toPixel = centered - boidPos;
    float dist = length(toPixel);
    float headDist = length(centered - (boidPos + boidDir * 0.03));
    float tailDist = length(centered - (boidPos - boidDir * 0.02));
    float body = (1.0 - smoothstep(0.015, 0.04, dist)) * 0.5 + (1.0 - smoothstep(0.005, 0.02, headDist));
    // Soft halo so a flock of small boids still reads on a big screen
    // (pads with few boids measured near-black, 2026-11-21).
    float trail = exp(-dist * 50.0) * 0.15 + exp(-dist * 14.0) * 0.12;
    vec3 boidColor = getPaletteColor(i / count + audio * 0.15);
    col += boidColor * (body + trail) * (0.6 + audio * 0.4);
  }
  return col * uBoidsOpacity;
}`,
    mainCall: `  if (uBoidsEnabled > 0.5) color += boids(effectUv, uTime);
`
  },

  {
    id: 'gen-flow-field',
    uniforms: `uniform float uFlowFieldEnabled;
uniform float uFlowFieldOpacity;
uniform float uFlowFieldSpeed;
uniform float uFlowFieldScale;
uniform float uFlowFieldCurlIntensity;
uniform float uFlowFieldLineCount;
`,
    functions: `vec2 curlNoise(vec2 p, float t) {
  float e = 0.01;
  float n1 = sin(p.x * 3.0 + e + t) * cos(p.y * 2.7 + t * 0.7);
  float n2 = sin(p.x * 3.0 - e + t) * cos(p.y * 2.7 + t * 0.7);
  float n3 = sin(p.x * 3.0 + t) * cos(p.y * 2.7 + e + t * 0.7);
  float n4 = sin(p.x * 3.0 + t) * cos(p.y * 2.7 - e + t * 0.7);
  return vec2((n3 - n4) / (2.0 * e), -(n1 - n2) / (2.0 * e)) * uFlowFieldCurlIntensity;
}

vec3 flowField(vec2 uv, float t) {
  vec2 centered = uv * 2.0 - 1.0;
  centered.x *= uAspect;
  vec3 col = vec3(0.0);
  float scale = uFlowFieldScale;
  float speed = uFlowFieldSpeed;
  float count = min(max(15.0, uFlowFieldLineCount), 40.0);
  float audio = uRms;
  for (float i = 0.0; i < 40.0; i++) {
    if (i >= count) break;
    float hash1 = fract(sin(i * 127.1) * 43758.5453);
    float hash2 = fract(sin(i * 269.5) * 43758.5453);
    vec2 pos = vec2(hash1 * 2.0 - 1.0, hash2 * 2.0 - 1.0);
    vec2 prevPos = pos;
    int specIdx = int(clamp(i / count * 63.0, 0.0, 63.0));
    float bandAudio = uSpectrum[specIdx];
    vec2 field = curlNoise(pos * scale, t * speed * 0.2) * (1.0 + bandAudio * 0.5);
    vec2 dir = normalize(field + 0.0001);
    // 6 steps of 0.03 (was 3 x 0.02): strokes long enough to read as flow,
    // plus a soft glow around each — hairline strokes measured near-black.
    for (float s = 0.0; s < 6.0; s++) {
      prevPos = pos;
      pos += dir * 0.03 * (1.0 + audio * 0.3);
      dir = normalize(curlNoise(pos * scale, t * speed * 0.2) * (1.0 + bandAudio * 0.5) + 0.0001);
      float lineDist = sdSegment(centered, prevPos, pos);
      float line = (1.0 - smoothstep(0.001, 0.005, lineDist)) + exp(-lineDist * 60.0) * 0.35;
      float fade = 1.0 - s * 0.15;
      vec3 lineColor = getPaletteColor(i / count + s * 0.03);
      col += lineColor * line * fade * 0.4;
      if (pos.x < -1.5 || pos.x > 1.5 || pos.y < -1.5 || pos.y > 1.5) break;
    }
    float headDist = length(centered - pos);
    col += getPaletteColor(i / count) * exp(-headDist * 40.0) * 0.5 * (0.5 + bandAudio * 0.5);
  }
  return col * uFlowFieldOpacity;
}`,
    mainCall: `  if (uFlowFieldEnabled > 0.5) color += flowField(effectUv, uTime);
`
  },

  {
    id: 'gen-stained-glass',
    uniforms: `uniform float uStainedGlassEnabled;
uniform float uStainedGlassOpacity;
uniform float uStainedGlassSpeed;
uniform float uStainedGlassScale;
uniform float uStainedGlassLightAngle;
uniform float uStainedGlassLeadWidth;
`,
    functions: `vec3 stainedGlass(vec2 uv, float t) {
  vec2 p = uv * uStainedGlassScale;
  vec2 ip = floor(p);
  vec2 fp = fract(p);
  float audio = uRms;
  float peak = uPeak;
  float minDist = 8.0;
  vec2 closestCell = ip;
  float closestId = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 neighbor = vec2(float(x), float(y));
      vec2 cell = ip + neighbor;
      vec2 pt = vec2(fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453),
                     fract(cos(dot(cell, vec2(269.5, 183.3))) * 43758.5453));
      pt += sin(t * uStainedGlassSpeed * 0.8 + cell * 0.5) * (0.1 + audio * 0.15);
      pt += vec2(sin(t * uStainedGlassSpeed * 0.3 + cell.y * 2.0), cos(t * uStainedGlassSpeed * 0.25 + cell.x * 2.0)) * 0.06;
      float d = length(neighbor + pt - fp);
      if (d < minDist) {
        minDist = d;
        closestCell = cell;
        closestId = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
      }
    }
  }
  float lead = uStainedGlassLeadWidth * (0.8 + peak * 0.4);
  float edgeLine = smoothstep(lead, lead * 0.3, minDist);
  int specIdx = int(clamp(closestId * 63.0, 0.0, 63.0));
  float bandAudio = uSpectrum[specIdx];
  float lightAngle = uStainedGlassLightAngle + t * uStainedGlassSpeed * 0.4;
  vec2 lightDir = vec2(cos(lightAngle), sin(lightAngle));
  float lightIntensity = dot(normalize(closestCell), lightDir) * 0.5 + 0.5;
  float innerGlow = exp(-minDist * 6.0) * (0.3 + bandAudio * 0.5);
  vec3 glassColor = getPaletteColor(closestId + bandAudio * 0.2 + t * 0.01);
  float brightness = 0.3 + lightIntensity * 0.7;
  brightness += bandAudio * 0.4;
  float pulse = 1.0 + sin(t * uStainedGlassSpeed * 2.0 + closestId * 6.28) * 0.1 * peak;
  glassColor *= brightness * pulse;
  glassColor += getPaletteColor(closestId + 0.5) * innerGlow * lightIntensity;
  float shimmer = sin(closestId * 100.0 + t * uStainedGlassSpeed * 3.0) * 0.5 + 0.5;
  glassColor += getPaletteColor(closestId) * shimmer * bandAudio * 0.2;
  vec3 leadColor = getPaletteColor(0.05) * 0.3;
  vec3 col = mix(leadColor, glassColor, edgeLine);
  col *= 0.7 + audio * 0.3;
  return col * uStainedGlassOpacity;
}`,
    mainCall: `  if (uStainedGlassEnabled > 0.5) color += stainedGlass(effectUv, uTime);
`
  },

  {
    id: 'gen-hillshade',
    uniforms: `uniform float uHillshadeEnabled;
uniform float uHillshadeOpacity;
uniform float uHillshadeSpeed;
uniform float uHillshadeScale;
uniform float uHillshadeLightAzimuth;
uniform float uHillshadeVertical;
`,
    functions: `float terrainElev(vec2 p, float t) {
  float e = 0.0;
  float amp = 1.0;
  float freq = 1.0;
  for (float i = 0.0; i < 5.0; i++) {
    e += sin(p.x * freq * 2.0 + t * uHillshadeSpeed * 0.08) * amp;
    e += cos(p.y * freq * 1.7 - t * uHillshadeSpeed * 0.06) * amp;
    e += sin((p.x + p.y) * freq * 1.3) * amp * 0.5;
    freq *= 2.1;
    amp *= 0.45;
  }
  return e;
}

vec3 hillshade(vec2 uv, float t) {
  vec2 p = (uv - 0.5) * uHillshadeScale * 2.0;
  float e = 0.01;
  float h = terrainElev(p, t);
  float hx = terrainElev(p + vec2(e, 0.0), t);
  float hy = terrainElev(p + vec2(0.0, e), t);
  vec3 normal = normalize(vec3((h - hx) / e, (h - hy) / e, uHillshadeVertical));
  float azimuth = uHillshadeLightAzimuth + t * uHillshadeSpeed * 0.02;
  float altitude = 0.6;
  vec3 lightDir = normalize(vec3(cos(azimuth) * cos(altitude), sin(azimuth) * cos(altitude), sin(altitude)));
  float diffuse = max(dot(normal, lightDir), 0.0);
  int specIdx2 = int(clamp(abs(h) * 20.0, 0.0, 63.0));
  float audio = uSpectrum[specIdx2];
  float ambient = 0.25 + audio * 0.1;
  float shade = ambient + diffuse * 0.75;
  float normH = clamp(h * 0.3 + 0.5, 0.0, 1.0);
  vec3 low = getPaletteColor(0.25);
  vec3 mid2 = getPaletteColor(0.5);
  vec3 high = getPaletteColor(0.85);
  vec3 terrainCol = normH < 0.5 ? mix(low, mid2, normH * 2.0) : mix(mid2, high, (normH - 0.5) * 2.0);
  float contour = 1.0 - smoothstep(0.0, 0.06, abs(fract(normH / 0.1) - 0.5) * 0.2);
  vec3 col = terrainCol * shade + getPaletteColor(0.45) * contour * 0.2;
  col += getPaletteColor(0.9) * pow(max(dot(reflect(-lightDir, normal), vec3(0.0, 0.0, 1.0)), 0.0), 16.0) * 0.15;
  return col * uHillshadeOpacity;
}`,
    mainCall: `  if (uHillshadeEnabled > 0.5) color += hillshade(effectUv, uTime);
`
  },

  {
    id: 'gen-truchet-tiles',
    uniforms: `uniform float uTruchetEnabled;
uniform float uTruchetOpacity;
uniform float uTruchetSpeed;
uniform float uTruchetScale;
uniform float uTruchetArcWidth;
uniform float uTruchetStyle;
`,
    functions: `vec3 truchetTiles(vec2 uv, float t) {
  vec2 p = uv * uTruchetScale;
  vec2 ip = floor(p);
  vec2 fp = fract(p);
  float cellHash = hash21(ip + 0.5);
  float orient = step(0.5, fract(sin(dot(ip, vec2(7.23, 157.2))) * 43758.5453 + t * uTruchetSpeed * 0.05));
  vec2 q = orient > 0.5 ? fp : vec2(1.0 - fp.x, fp.y);
  int specIdx = int(clamp(cellHash * 63.0, 0.0, 63.0));
  float audio = uSpectrum[specIdx];
  float d1 = abs(q.x - q.y);
  float d2 = abs(q.x + q.y - 1.0);
  float arc1 = smoothstep(uTruchetArcWidth, uTruchetArcWidth * 0.3, d1);
  float arc2 = smoothstep(uTruchetArcWidth, uTruchetArcWidth * 0.3, d2);
  float style = uTruchetStyle;
  float pattern;
  if (style < 0.5) {
    pattern = arc1;
  } else if (style < 1.5) {
    pattern = max(arc1, arc2);
  } else {
    pattern = arc1 * 0.7 + arc2 * 0.3;
  }
  pattern *= (0.7 + audio * 0.3);
  vec3 tileColor = getPaletteColor(cellHash + audio * 0.15);
  vec3 arcColor = tileColor * pattern;
  float nodeCenter = length(fp - 0.5);
  float nodeGlow = exp(-nodeCenter * 20.0) * 0.2 * audio;
  arcColor += tileColor * nodeGlow;
  return arcColor * uTruchetOpacity;
}`,
    mainCall: `  if (uTruchetEnabled > 0.5) color += truchetTiles(effectUv, uTime);
`
  },

  {
    id: 'gen-spectrogram',
    uniforms: `uniform float uSpectrogramEnabled;
uniform float uSpectrogramOpacity;
uniform float uSpectrogramSpeed;
uniform float uSpectrogramFreqScale;
uniform float uSpectrogramHistory;
uniform float uSpectrogramColorMap;
`,
    functions: `vec3 spectrogram(vec2 uv, float t) {
  float history = max(2.0, uSpectrogramHistory);
  float freqScale = uSpectrogramFreqScale;
  float speed = uSpectrogramSpeed;
  float colorMap = uSpectrogramColorMap;
  float audio = uRms;
  float peak = uPeak;
  vec2 centered = uv - 0.5;
  float dist = length(centered);
  float angle = atan(centered.y, centered.x);
  vec3 col = vec3(0.0);

  int bandIdx = int(clamp(uv.y * freqScale * 63.0, 0.0, 63.0));
  float specVal = uSpectrum[bandIdx];
  float trailVal = uTrailSpectrum[bandIdx];

  for (float h = 0.0; h < 20.0; h++) {
    if (h >= history) break;
    float histTime = h / history;
    float histStart = 1.0 - histTime * 0.8;
    float histEnd = 1.0 - (histTime + 1.0 / history) * 0.8;
    if (uv.x >= histEnd && uv.x < histStart) {
      int bIdx = int(clamp(uv.y * freqScale * 63.0, 0.0, 63.0));
      float amp = mix(uTrailSpectrum[bIdx], uSpectrum[bIdx], 1.0 - histTime) * (1.0 - histTime * 0.7);
      amp = clamp(amp, 0.0, 1.0);
      if (colorMap < 0.5) {
        col = getPaletteColor(amp * 0.9);
      } else if (colorMap < 1.5) {
        col = getPaletteColor(amp * 0.7 + histTime * 0.3);
      } else {
        col = getPaletteColor(amp) * (0.5 + amp * 0.5);
      }
      col *= 0.6 + amp * 0.4;
      break;
    }
  }

  float barHeight = specVal * 0.3 + peak * 0.1;
  float barMask = (1.0 - smoothstep(0.0, 0.01, abs(uv.x - 0.02))) * step(uv.y, barHeight + 0.05);
  col += getPaletteColor(uv.y * 0.5 + t * 0.05) * barMask * 1.5;

  float radialBand = clamp((angle / 6.28318 + 0.5) * 63.0, 0.0, 63.0);
  int rIdx = int(radialBand);
  float radialAmp = uSpectrum[rIdx];
  float ring = (1.0 - smoothstep(0.002, 0.008, abs(dist - 0.15 - radialAmp * 0.25)));
  col += getPaletteColor(radialBand / 63.0) * ring * radialAmp * 2.0;

  float glow = exp(-dist * 3.0) * audio * 0.3;
  col += getPaletteColor(0.5 + sin(t * speed * 0.5) * 0.2) * glow;

  float peakFlash = smoothstep(0.8, 1.0, peak) * exp(-dist * 2.0);
  col += getPaletteColor(0.9) * peakFlash * 0.4;

  col *= 0.7 + audio * 0.3;
  return col * uSpectrogramOpacity;
}`,
    mainCall: `  if (uSpectrogramEnabled > 0.5) color += spectrogram(effectUv, uTime);
`
  },

  {
    id: 'gen-crosshatch',
    uniforms: `uniform float uCrosshatchEnabled;
uniform float uCrosshatchOpacity;
uniform float uCrosshatchSpeed;
uniform float uCrosshatchDensity;
uniform float uCrosshatchAngle1;
uniform float uCrosshatchAngle2;
 `,
    functions: `vec3 crosshatch(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float aspect = uResolution.x / uResolution.y;
  centered.x *= aspect;
  float density = uCrosshatchDensity;
  float speed = uCrosshatchSpeed;
  float audio = uRms;
  float peak = uPeak;
  float low = uSpectrum[2];
  float mid = uSpectrum[16];
  float high = uSpectrum[48];
  vec3 col = vec3(0.0);

  float slashCount = 3.0 + floor(density * 4.0);
  for (float i = 0.0; i < 7.0; i++) {
    if (i >= slashCount) break;
    float fi = i;
    float slashAngle = uCrosshatchAngle1 * 3.14159 + fi * 0.8 + sin(t * speed * 0.3 + fi * 2.1) * 0.4;
    vec2 slashDir = vec2(cos(slashAngle), sin(slashAngle));
    float slashOffset = sin(t * speed * 0.5 + fi * 1.7) * 0.3;
    float dist = dot(centered - slashDir * slashOffset, vec2(-slashDir.y, slashDir.x));
    float bandSpec = uSpectrum[int(clamp(fi * 9.0, 0.0, 63.0))];
    float slashWidth = 0.002 + bandSpec * 0.008;
    float slashBright = (1.0 - smoothstep(0.0, slashWidth, abs(dist)));
    float fade = exp(-length(centered - slashDir * slashOffset) * 1.5);
    float flicker = 0.7 + 0.3 * sin(t * speed * 2.0 + fi * 4.3);
    vec3 slashColor = getPaletteColor(fi / slashCount + t * 0.02);
    col += slashColor * slashBright * fade * flicker * (0.5 + peak * 1.5);
  }

  float a1 = uCrosshatchAngle1 * 3.14159;
  float a2 = uCrosshatchAngle2 * 3.14159;
  vec2 d1 = vec2(cos(a1), sin(a1));
  vec2 d2 = vec2(cos(a2), sin(a2));
  float line1 = abs(dot(centered, vec2(-d1.y, d1.x)));
  float line2 = abs(dot(centered, vec2(-d2.y, d2.x)));
  float hatchSpacing = 0.04 / density;
  float hatch1 = smoothstep(hatchSpacing, hatchSpacing * 0.3, abs(fract(line1 / hatchSpacing * 0.5) - 0.5));
  float hatch2 = smoothstep(hatchSpacing, hatchSpacing * 0.3, abs(fract(line2 / hatchSpacing * 0.5) - 0.5));
  float vignette = 1.0 - smoothstep(0.2, 0.5, length(centered));
  float hatchMask = vignette * (0.4 + mid * 0.6);
  vec3 hatchColor = getPaletteColor(0.3 + audio * 0.15);
  col += hatchColor * hatch1 * hatchMask * 0.3;
  col += hatchColor * 0.6 * hatch2 * hatchMask * (0.3 + high * 0.7);

  float grain = hash21(centered * 1000.0 + t * 100.0) * 0.08;
  col += grain * getPaletteColor(0.5);

  float spotRadius = 0.15 + audio * 0.1;
  float spot = exp(-length(centered) / spotRadius) * (0.3 + peak * 0.7);
  col += getPaletteColor(0.7) * spot * 0.3;

  col *= 0.7 + audio * 0.3;
  return col * uCrosshatchOpacity;
}`,
    mainCall: `  if (uCrosshatchEnabled > 0.5) color += crosshatch(effectUv, uTime);
`
  },

  {
    id: 'gen-shatter',
    uniforms: `uniform float uShatterEnabled;
uniform float uShatterOpacity;
uniform float uShatterSpeed;
uniform float uShatterSpread;
uniform float uShatterShardCount;
uniform float uShatterRotation;
`,
    functions: `vec3 shatter(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float aspect = uResolution.x / uResolution.y;
  centered.x *= aspect;
  vec3 col = vec3(0.0);
  float spread = uShatterSpread;
  float shardCount = max(5.0, uShatterShardCount);
  float speed = uShatterSpeed;
  float rot = uShatterRotation;
  float audio = uRms;
  float peak = uPeak;
  float cycleLen = 4.0 / speed;
  float cycleT = mod(t, cycleLen);
  float impact = cycleT * speed;
  // Cycle phases are per-frame, not per-shard — declared once here because the
  // crack loop below uses them too (declared inside the shard loop, the shader
  // failed to compile: "'shatterT' : undeclared identifier", 2026-11-21).
  float assembleT = smoothstep(cycleLen * 0.7, cycleLen, cycleT);
  float shatterT = smoothstep(0.0, 0.5, impact);

  for (float i = 0.0; i < 20.0; i++) {
    if (i >= shardCount) break;
    float hash1 = fract(sin(i * 127.1) * 43758.5453);
    float hash2 = fract(sin(i * 269.5) * 43758.5453);
    float hash3 = fract(sin(i * 419.3) * 43758.5453);
    vec2 origin = vec2(hash1 * 2.0 - 1.0, hash2 * 2.0 - 1.0) * 0.25;
    vec2 dir = normalize(origin + 0.0001);
    float progress = mix(shatterT * clamp(impact - i * 0.15, 0.0, 3.0), 0.0, assembleT);
    vec2 offset = dir * progress * spread;
    float shardRot = rot * progress * (hash3 - 0.5) * 2.0;
    float ca = cos(shardRot), sa = sin(shardRot);
    vec2 localUv = centered - origin - offset;
    localUv = vec2(localUv.x * ca - localUv.y * sa, localUv.x * sa + localUv.y * ca);
    int specIdx = int(clamp(hash1 * 63.0, 0.0, 63.0));
    float bandAudio = uSpectrum[specIdx];
    float size = 0.08 + hash3 * 0.12 + bandAudio * 0.04;
    float halfSize = size * 0.5;
    float inShard = step(-halfSize, localUv.x) * step(localUv.x, halfSize) * step(-halfSize, localUv.y) * step(localUv.y, halfSize);
    float edgeX = smoothstep(halfSize, halfSize - 0.01, abs(localUv.x));
    float edgeY = smoothstep(halfSize, halfSize - 0.01, abs(localUv.y));
    float edge = max(edgeX, edgeY);
    vec3 shardColor = getPaletteColor(hash1 + bandAudio * 0.15 + i / shardCount * 0.3);
    vec3 edgeColor = getPaletteColor(0.95);
    float fade = 1.0 - shatterT * 0.3 + assembleT * 0.3;
    col += mix(shardColor * (0.4 + bandAudio * 0.4), edgeColor, edge) * inShard * fade;
  }

  float crackCount = shardCount * 0.5;
  for (float c = 0.0; c < 10.0; c++) {
    if (c >= crackCount) break;
    float h = fract(sin(c * 57.3) * 43758.5453);
    float angle = h * 6.28318;
    vec2 crackDir = vec2(cos(angle), sin(angle));
    float crackLen = 0.5 + h * 0.5;
    vec2 crackStart = vec2(fract(sin(c * 127.1) * 43758.5453) * 2.0 - 1.0, fract(sin(c * 269.5) * 43758.5453) * 2.0 - 1.0) * 0.25;
    float crackDist = sdSegment(centered, crackStart, crackStart + crackDir * crackLen);
    float crackProgress = shatterT * (1.0 - assembleT);
    float crackLine = (1.0 - smoothstep(0.001, 0.005, crackDist)) * crackProgress;
    col += getPaletteColor(0.8) * crackLine * 0.4 * (0.5 + peak);
  }

  float flash = (1.0 - smoothstep(0.0, 0.1, cycleT)) * peak;
  col += getPaletteColor(0.5) * flash * 0.5;
  col *= 0.7 + audio * 0.3;
  return col * uShatterOpacity;
}`,
    mainCall: `  if (uShatterEnabled > 0.5) color += shatter(effectUv, uTime);
`
  },

  {
    id: 'gen-seigaiha',
    uniforms: `uniform float uSeigaihaEnabled;
uniform float uSeigaihaOpacity;
uniform float uSeigaihaSpeed;
uniform float uSeigaihaScale;
uniform float uSeigaihaWaveCount;
uniform float uSeigaihaLineWeight;
`,
    functions: `vec3 seigaiha(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float aspect = uResolution.x / uResolution.y;
  centered.x *= aspect;
  float speed = uSeigaihaSpeed;
  float waveCount = max(2.0, uSeigaihaWaveCount);
  float lineWeight = uSeigaihaLineWeight;
  float audio = uRms;
  float peak = uPeak;
  vec3 col = vec3(0.0);

  float gridY = centered.y * 2.0 + 0.5;
  float gridPersp = 0.5 / (gridY + 0.01);
  float gridX = centered.x * gridPersp * 2.0;
  float gridZ = fract(gridPersp + t * speed * 0.3);
  float gx = (1.0 - smoothstep(0.0, 0.02, abs(fract(gridX) - 0.5) - 0.48)) * step(0.0, gridY);
  float gz = (1.0 - smoothstep(0.0, 0.02, abs(gridZ - 0.5) - 0.48)) * step(0.0, gridY);
  float gridMask = max(gx, gz) * (1.0 - smoothstep(0.2, 1.0, gridPersp));
  vec3 gridColor = getPaletteColor(gridZ * 0.3 + 0.1);
  col += gridColor * gridMask * 0.6;

  float horizon = (1.0 - smoothstep(0.0, 0.01, abs(centered.y + 0.15)));
  col += getPaletteColor(0.5) * horizon * (0.5 + audio * 1.0);

  for (float i = 0.0; i < 8.0; i++) {
    if (i >= waveCount) break;
    float fi = i;
    float barY = -0.4 + fi * 0.08;
    int specIdx = int(clamp(fi * 8.0, 0.0, 63.0));
    float specVal = uSpectrum[specIdx];
    float barWidth = specVal * 0.3 * (0.5 + peak * 0.5);
    float barDist = abs(centered.y - barY - specVal * 0.04);
    float bar = (1.0 - smoothstep(0.002, 0.008, barDist)) * step(0.0, barWidth - abs(centered.x));
    float side = centered.x > 0.0 ? 1.0 : 0.0;
    vec3 barColor = getPaletteColor(fi / waveCount * 0.5 + side * 0.3);
    col += barColor * bar * (0.8 + specVal * 0.5);
    float mirrorBar = (1.0 - smoothstep(0.001, 0.004, barDist)) * step(0.0, barWidth * 0.5 - abs(centered.x)) * 0.3;
    col += barColor * mirrorBar;
  }

  float sunY = 0.12 + sin(t * speed * 0.2) * 0.05;
  float sunDist = length(centered - vec2(0.0, sunY));
  float sun = (1.0 - smoothstep(0.08, 0.12, sunDist));
  float sunLines = step(0.3, fract((centered.y - sunY) * 30.0));
  col += getPaletteColor(0.85) * sun * sunLines * (0.8 + audio * 0.5);
  float sunGlow = exp(-sunDist * 4.0) * 0.3;
  col += getPaletteColor(0.7) * sunGlow;

  float scanline = sin(uv.y * 400.0) * 0.04;
  col *= 1.0 - scanline;

  float glitchBar = step(0.97, fract(sin(floor(t * speed * 3.0) * 43.7) * 17.3));
  float glitchY = step(0.3, fract(sin(floor(centered.y * 20.0 + t * speed) * 43.7) * 17.3));
  col += getPaletteColor(0.3) * glitchBar * glitchY * 0.3 * peak;

  float vig = 1.0 - smoothstep(0.3, 0.7, length(centered));
  col *= 0.6 + vig * 0.4;
  col *= 0.7 + audio * 0.3;
  return col * uSeigaihaOpacity;
}`,
    mainCall: `  if (uSeigaihaEnabled > 0.5) color += seigaiha(effectUv, uTime);
`
  },

  {
    id: 'gen-sierpinski',
    uniforms: `uniform float uSierpinskiEnabled;
uniform float uSierpinskiOpacity;
uniform float uSierpinskiSpeed;
uniform float uSierpinskiDepth;
uniform float uSierpinskiRotation;
uniform float uSierpinskiVariant;
`,
    functions: `vec3 sierpinski(vec2 uv, float t) {
  vec2 centered = uv * 2.0 - 1.0;
  float rot = uSierpinskiRotation + t * uSierpinskiSpeed * 0.05;
  float ca = cos(rot), sa = sin(rot);
  centered = vec2(centered.x * ca - centered.y * sa, centered.x * sa + centered.y * ca);
  vec3 col = vec3(0.0);
  float depth = max(1.0, uSierpinskiDepth);
  float variant = uSierpinskiVariant;
  vec2 p = centered;
  float sierpinskiVal = 1.0;
  for (float i = 0.0; i < 8.0; i++) {
    if (i >= depth) break;
    if (variant < 0.5) {
      p = fract(p * 2.0) * 2.0 - 1.0;
      float mask = 1.0 - step(0.0, -p.x) * step(0.0, -p.y) * step(p.x + p.y, 0.0);
      sierpinskiVal *= mask;
    } else if (variant < 1.5) {
      p = fract(p * 3.0);
      float cx = step(1.0 / 3.0, p.x) * step(p.x, 2.0 / 3.0);
      float cy = step(1.0 / 3.0, p.y) * step(p.y, 2.0 / 3.0);
      sierpinskiVal *= 1.0 - cx * cy;
      p = p * 3.0 - 1.0;
    } else {
      vec2 cell = floor(p * 2.0);
      float cellId = hash21(cell);
      p = fract(p * 2.0) * 2.0 - 1.0;
      float mask = step(0.5, cellId + sin(t * uSierpinskiSpeed * 0.3 + cell.x + cell.y) * 0.3);
      sierpinskiVal *= mask;
    }
  }
  int specIdx = int(clamp(abs(centered.x + centered.y) * 30.0, 0.0, 63.0));
  float audio = uSpectrum[specIdx];
  vec3 fractalColor = getPaletteColor(length(centered) * 0.5 + t * uSierpinskiSpeed * 0.02);
  float edgeGlow = fwidth(sierpinskiVal) * 30.0;
  edgeGlow = clamp(edgeGlow, 0.0, 1.0);
  col = fractalColor * sierpinskiVal * (0.5 + audio * 0.5);
  col += getPaletteColor(0.8) * edgeGlow * 0.5;
  col *= (0.7 + uRms * 0.3);
  return col * uSierpinskiOpacity;
}`,
    mainCall: `  if (uSierpinskiEnabled > 0.5) color += sierpinski(effectUv, uTime);
`
  },

  {
    id: 'gen-orbital',
    uniforms: `uniform float uOrbitalEnabled;
uniform float uOrbitalOpacity;
uniform float uOrbitalSpeed;
uniform float uOrbitalCount;
uniform float uOrbitalTrailLen;
uniform float uOrbitalGravity;`,
    functions: `vec3 orbital(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float aspect = uResolution.x / uResolution.y;
  centered.x *= aspect;
  float audio = uRms;
  int count = int(uOrbitalCount + 2.0);
  float trailLen = uOrbitalTrailLen;
  vec3 col = vec3(0.0);
  float grav = uOrbitalGravity;
  for (int i = 0; i < 8; i++) {
    if (i >= count) break;
    float fi = float(i);
    float phase = fi * 2.094 + t * uOrbitalSpeed * (0.5 + fi * 0.15);
    float r = 0.08 + fi * 0.04 + audio * 0.02 * fi;
    float eccentricity = 0.3 + fi * 0.08;
    vec2 orbit = vec2(
      r * cos(phase) * (1.0 + eccentricity * sin(phase * 0.7)),
      r * sin(phase) * (1.0 - eccentricity * cos(phase * 1.3)) * 0.6
    );
    vec2 vel = vec2(-sin(phase), cos(phase)) * uOrbitalSpeed * 0.1;
    for (int j = 0; j < 12; j++) {
      float fj = float(j) / 12.0;
      float trailAlpha = 1.0 - fj * fj;
      vec2 trailPos = orbit - vel * fj * trailLen * 0.3;
      float d = length(centered - trailPos);
      float glow = 0.003 / (d * d + 0.0001);
      glow *= trailAlpha;
      float hue = fi / float(count) + fj * 0.05;
      vec3 orbColor = getPaletteColor(hue);
      col += orbColor * glow * 0.15;
    }
    float bodyDist = length(centered - orbit);
    float bodyGlow = 0.0015 / (bodyDist * bodyDist + 0.00005);
    col += getPaletteColor(fi / float(count)) * bodyGlow * 0.5;
    float gravPull = grav / (bodyDist * bodyDist + 0.001);
    float gravLine = (1.0 - smoothstep(0.0, 0.005, abs(length(centered) - length(orbit)) - 0.01));
  }
  float centerGlow = 0.008 / (dot(centered, centered) + 0.001);
  col += getPaletteColor(0.1) * centerGlow * (0.5 + audio * 0.5);
  return col * uOrbitalOpacity;
}`,
    mainCall: `  if (uOrbitalEnabled > 0.5) color += orbital(effectUv, uTime);
`
  },

  {
    id: 'gen-conic-gradient',
    uniforms: `uniform float uConicGradientEnabled;
uniform float uConicGradientOpacity;
uniform float uConicGradientSpeed;
uniform float uConicGradientSegments;
uniform float uConicGradientRotation;
uniform float uConicGradientSharpness;`,
    functions: `vec3 conicGradient(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float angle = atan(centered.y, centered.x) + uConicGradientRotation + t * uConicGradientSpeed * 0.5;
  float radius = length(centered);
  float segments = uConicGradientSegments;
  float audio = uRms;
  float segAngle = angle * segments / 6.2832;
  float sharpness = uConicGradientSharpness;
  float seg = fract(segAngle + t * uConicGradientSpeed * 0.1);
  float edge = abs(seg - 0.5) * 2.0;
  float gradVal = mix(seg, edge, sharpness);
  gradVal += sin(radius * 20.0 - t * uConicGradientSpeed * 2.0) * 0.15 * (1.0 - sharpness);
  gradVal = clamp(gradVal, 0.0, 1.0);
  float radialFade = (1.0 - smoothstep(0.15, 0.55, radius));
  float segIndex = floor(segAngle);
  float hue = segIndex / segments + t * 0.02;
  vec3 segColor1 = getPaletteColor(hue);
  vec3 segColor2 = getPaletteColor(hue + 0.5 / segments);
  vec3 col = mix(segColor1, segColor2, gradVal) * radialFade;
  col += getPaletteColor(0.3) * (1.0 - smoothstep(0.0, 0.03, radius)) * (0.8 + audio * 0.2);
  float ring = sin(radius * 40.0 - t * 3.0) * 0.5 + 0.5;
  col *= 0.85 + ring * 0.15 * (1.0 - sharpness);
  col *= 0.7 + audio * 0.3;
  return col * uConicGradientOpacity;
}`,
    mainCall: `  if (uConicGradientEnabled > 0.5) color += conicGradient(effectUv, uTime);
`
  },

  {
    id: 'gen-barcode',
    uniforms: `uniform float uBarcodeEnabled;
uniform float uBarcodeOpacity;
uniform float uBarcodeSpeed;
uniform float uBarcodeDensity;
uniform float uBarcodeThickness;
uniform float uBarcodeMirror;`,
    functions: `vec3 barcode(vec2 uv, float t) {
  float audio = uRms;
  float peak = uPeak;
  vec2 centered = uv - 0.5;
  float density = uBarcodeDensity;
  float thickness = uBarcodeThickness;
  float x = uv.x * density + t * uBarcodeSpeed * 0.5;
  float specIdx = uv.x * 63.0;
  int idx = int(clamp(specIdx, 0.0, 63.0));
  float specVal = uSpectrum[idx];
  float barHeight = specVal * (0.3 + peak * 0.4) + 0.05;
  float thinBar = step(0.5, fract(sin(floor(x * 8.0) * 43.7585) * 234.21));
  float medBar = step(0.5, fract(sin(floor(x * 4.0) * 17.31) * 98.47));
  float wideBar = step(0.5, fract(sin(floor(x * 2.0) * 7.93) * 42.13));
  float barMask = mix(thinBar * thickness, mix(medBar, wideBar, 0.5), 0.5);
  float yDist = abs(centered.y);
  float barRegion = smoothstep(barHeight, barHeight - 0.02, yDist);
  float guardBars = (1.0 - smoothstep(0.0, 0.01, abs(uv.x - 0.5))) * step(0.45, yDist);
  float quietZone = smoothstep(0.05, 0.1, uv.x) * (1.0 - smoothstep(0.9, 0.95, uv.x));
  vec3 barColor = getPaletteColor(uv.x * 0.3 + specVal * 0.2);
  vec3 bgColor = getPaletteColor(0.7) * 0.1;
  vec3 col = mix(bgColor, barColor, barMask * barRegion * quietZone);
  col += getPaletteColor(0.9) * guardBars * 0.3;
  float mirrorX = 1.0 - uv.x;
  float mirrorMask = uBarcodeMirror;
  if (mirrorMask > 0.5) {
    float mirrorSpec = mirrorX * 63.0;
    int mIdx = int(clamp(mirrorSpec, 0.0, 63.0));
    float mSpecVal = uSpectrum[mIdx];
    float mBarHeight = mSpecVal * (0.3 + peak * 0.4) + 0.05;
    float mBarRegion = smoothstep(mBarHeight, mBarHeight - 0.02, yDist);
    vec3 mirrorCol = getPaletteColor(mirrorX * 0.3 + mSpecVal * 0.2);
    col = mix(col, mirrorCol * barMask * mBarRegion, 0.5);
  }
  col *= 0.7 + audio * 0.3;
  float scanLine = (1.0 - smoothstep(0.0, 0.003, abs(uv.y - fract(t * 0.3)) - 0.001));
  col += getPaletteColor(0.1) * scanLine * 0.3;
  return col * uBarcodeOpacity;
}`,
    mainCall: `  if (uBarcodeEnabled > 0.5) color += barcode(effectUv, uTime);
`
  },

  {
    id: 'gen-ferrofluid',
    uniforms: `uniform float uFerrofluidEnabled;
uniform float uFerrofluidOpacity;
uniform float uFerrofluidSpeed;
uniform float uFerrofluidSpikes;
uniform float uFerrofluidMagnetism;
uniform float uFerrofluidSmooth;`,
    functions: `vec3 ferrofluid(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float spikeCount = uFerrofluidSpikes;
  float magnetism = uFerrofluidMagnetism;
  float smoothness = uFerrofluidSmooth;
  float r = length(centered);
  float angle = atan(centered.y, centered.x);
  float baseR = 0.15 + audio * 0.03;
  float spike = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= int(spikeCount)) break;
    float fi = float(i);
    float spikeAngle = fi * 6.2832 / spikeCount + t * uFerrofluidSpeed * 0.2 * (0.5 + fi * 0.1);
    float alignment = cos(angle - spikeAngle);
    float spikeMag = pow(max(alignment, 0.0), 3.0 + magnetism * 5.0);
    float audioSpike = uSpectrum[int(mod(fi * 8.0, 64.0))];
    spike += spikeMag * (0.04 + magnetism * 0.08 + audioSpike * 0.04);
  }
  float surface = baseR + spike;
  float smoothSurf = mix(surface, baseR + spike * 0.3, smoothness);
  float interior = smoothstep(smoothSurf + 0.005, smoothSurf - 0.005, r);
  float edgeGlow = smoothstep(smoothSurf + 0.02, smoothSurf, r) * smoothstep(smoothSurf - 0.01, smoothSurf, r);
  float reflect = pow(max(1.0 - abs(dot(normalize(centered), vec2(cos(angle), sin(angle)))), 0.0), 8.0);
  vec3 fluidColor = getPaletteColor(0.05 + reflect * 0.15);
  vec3 spikeColor = getPaletteColor(0.4 + audio * 0.2);
  vec3 col = mix(vec3(0.0), fluidColor, interior);
  col = mix(col, spikeColor, edgeGlow * (0.8 + magnetism * 0.2));
  col += getPaletteColor(0.9) * reflect * interior * 0.3;
  float highlight = (1.0 - smoothstep(0.02, 0.04, length(centered - vec2(-0.04, 0.04))));
  col += getPaletteColor(0.95) * highlight * interior * 0.6;
  float ripple = sin(r * 60.0 - t * 4.0) * 0.5 + 0.5;
  col *= 0.9 + ripple * 0.1 * interior;
  col *= (0.7 + audio * 0.3);
  return col * uFerrofluidOpacity;
}`,
    mainCall: `  if (uFerrofluidEnabled > 0.5) color += ferrofluid(effectUv, uTime);
`
  },

  {
    id: 'gen-halftone',
    uniforms: `uniform float uHalftoneEnabled;
uniform float uHalftoneOpacity;
uniform float uHalftoneSpeed;
uniform float uHalftoneScale;
uniform float uHalftoneAngle;
uniform float uHalftoneStyle;`,
    functions: `vec3 halftone(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float scale = uHalftoneScale;
  float angle = uHalftoneAngle;
  float styleVal = uHalftoneStyle;
  float ca = cos(angle);
  float sa = sin(angle);
  vec2 rotUv = vec2(centered.x * ca - centered.y * sa, centered.x * sa + centered.y * ca);
  vec2 gridUv = rotUv * scale;
  vec2 cellId = floor(gridUv);
  vec2 cellUv = fract(gridUv) - 0.5;
  float cellHash = hash21(cellId);
  float dist = length(centered);
  float brightness = (1.0 - smoothstep(0.1, 0.55, dist));
  float audioMod = uSpectrum[int(abs(cellHash) * 63.0)] * 0.3;
  brightness += audioMod;
  float dotSize = brightness * 0.45;
  if (styleVal < 0.33) {
    float d = length(cellUv);
    float dot = smoothstep(dotSize, dotSize - 0.02, d);
    vec3 inkColor = getPaletteColor(cellHash * 0.3 + dist * 0.5 + t * uHalftoneSpeed * 0.02);
    vec3 paperColor = getPaletteColor(0.9) * 0.15;
    vec3 col = mix(paperColor, inkColor, dot);
    return col * uHalftoneOpacity;
  } else if (styleVal < 0.66) {
    float d = abs(cellUv.x) + abs(cellUv.y);
    float diamond = smoothstep(dotSize, dotSize - 0.02, d * 0.7);
    vec3 inkColor = getPaletteColor(cellHash * 0.4 + t * uHalftoneSpeed * 0.01);
    vec3 paperColor = getPaletteColor(0.8) * 0.12;
    vec3 col = mix(paperColor, inkColor, diamond);
    return col * uHalftoneOpacity;
  } else {
    float lineW = brightness * 0.4;
    float line = smoothstep(lineW, lineW - 0.015, abs(cellUv.y));
    vec3 inkColor = getPaletteColor(cellHash * 0.2 + dist * 0.6);
    vec3 paperColor = getPaletteColor(0.85) * 0.1;
    vec3 col = mix(paperColor, inkColor, line);
    return col * uHalftoneOpacity;
  }
}`,
    mainCall: `  if (uHalftoneEnabled > 0.5) color += halftone(effectUv, uTime);
`
  },

  {
    id: 'gen-pixel-sort',
    uniforms: `uniform float uPixelSortEnabled;
uniform float uPixelSortOpacity;
uniform float uPixelSortSpeed;
uniform float uPixelSortThreshold;
uniform float uPixelSortDirection;
uniform float uPixelSortGlitch;`,
    functions: `vec3 pixelSort(vec2 uv, float t) {
  float audio = uRms;
  float peak = uPeak;
  float threshold = uPixelSortThreshold;
  float direction = uPixelSortDirection;
  float glitch = uPixelSortGlitch;
  float sortDir = direction < 0.5 ? uv.x : uv.y;
  float sortPerp = direction < 0.5 ? uv.y : uv.x;
  float sortLen = 0.02 + glitch * 0.15 + audio * 0.08;
  int triggerBandInt = int(sortPerp * 8.0 + t * uPixelSortSpeed * 2.0) % 8;
  float triggerBand = float(triggerBandInt);
  float trigger = step(threshold, sin(triggerBand * 3.14159 + t * uPixelSortSpeed));
  float sortOffset = trigger * sortLen * sin(sortPerp * 50.0 + t * 5.0);
  float glitchBand = step(0.95, fract(sin(floor(sortPerp * 20.0 + t * uPixelSortSpeed) * 43.7) * 17.3));
  sortOffset += glitchBand * glitch * 0.2;
  vec2 sortedUv = uv;
  if (direction < 0.5) {
    sortedUv.x = fract(uv.x + sortOffset);
  } else {
    sortedUv.y = fract(uv.y + sortOffset);
  }
  vec2 centered = sortedUv - 0.5;
  float dist = length(centered);
  float angle = atan(centered.y, centered.x);
  float brightness = sin(dist * 10.0 + t * uPixelSortSpeed) * 0.5 + 0.5;
  brightness += sin(angle * 3.0 + dist * 5.0 - t * 2.0) * 0.3;
  float audioBright = uSpectrum[int(abs(angle) * 10.0) % 64] * 0.2;
  brightness += audioBright;
  vec3 col = getPaletteColor(brightness * 0.5 + dist * 0.3 + t * uPixelSortSpeed * 0.01);
  float bandIntensity = sin(sortPerp * 40.0 + t * 3.0) * 0.5 + 0.5;
  col *= 0.6 + bandIntensity * 0.4;
  float shift = glitch * 0.01 * trigger;
  vec3 colShift;
  colShift.r = getPaletteColor(brightness * 0.5 + dist * 0.3 + shift).r;
  colShift.g = col.g;
  colShift.b = getPaletteColor(brightness * 0.5 + dist * 0.3 - shift).b;
  col = mix(col, colShift, trigger * glitch);
  col *= 0.7 + peak * 0.3;
  return col * uPixelSortOpacity;
}`,
    mainCall: `  if (uPixelSortEnabled > 0.5) color += pixelSort(effectUv, uTime);
`
  },

  {
    id: 'gen-ripple-pond',
    uniforms: `uniform float uRipplePondEnabled;
uniform float uRipplePondOpacity;
uniform float uRipplePondSpeed;
uniform float uRipplePondDrops;
uniform float uRipplePondDecay;
uniform float uRipplePondRefraction;`,
    functions: `vec3 ripplePond(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float peak = uPeak;
  int dropCount = int(uRipplePondDrops + 1.0);
  float decay = uRipplePondDecay;
  float refraction = uRipplePondRefraction;
  float height = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= dropCount) break;
    float fi = float(i);
    vec2 dropPos = vec2(
      sin(fi * 1.7 + t * uRipplePondSpeed * 0.3) * 0.3,
      cos(fi * 2.3 + t * uRipplePondSpeed * 0.4) * 0.3
    );
    float dropTime = mod(t * uRipplePondSpeed + fi * 1.5, 4.0);
    float dist = length(centered - dropPos);
    float waveAge = dropTime;
    float waveRadius = waveAge * 0.3;
    float waveFront = abs(dist - waveRadius);
    float amplitude = exp(-waveAge * decay) * exp(-dist * 2.0);
    float audioAmp = uSpectrum[int(fi * 8.0) % 64] * 0.5;
    height += sin(dist * 30.0 - waveAge * 8.0) * amplitude * (0.5 + audioAmp);
    height += (1.0 - smoothstep(0.0, 0.02, waveFront)) * amplitude * peak;
  }
  float eps = 0.002;
  vec2 gradX = uv - vec2(eps, 0.0);
  vec2 gradY = uv - vec2(0.0, eps);
  float hgx = 0.0;
  float hgy = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= dropCount) break;
    float fi = float(i);
    vec2 dp = vec2(
      sin(fi * 1.7 + t * uRipplePondSpeed * 0.3) * 0.3,
      cos(fi * 2.3 + t * uRipplePondSpeed * 0.4) * 0.3
    );
    float dt = mod(t * uRipplePondSpeed + fi * 1.5, 4.0);
    for (int k = 0; k < 2; k++) {
      vec2 sampleUv = k == 0 ? gradX : gradY;
      vec2 sc = sampleUv - 0.5;
      float sd = length(sc - dp);
      float swr = dt * 0.3;
      float sam = exp(-dt * decay) * exp(-sd * 2.0) * (0.5 + uSpectrum[int(fi * 8.0) % 64] * 0.5);
      float sh = sin(sd * 30.0 - dt * 8.0) * sam;
      if (k == 0) hgx += sh; else hgy += sh;
    }
  }
  float dhdx = height - hgx;
  float dhdy = height - hgy;
  vec2 refractedUv = uv + vec2(dhdx, dhdy) * refraction * 0.1;
  float depth = length(refractedUv - 0.5);
  vec3 deepColor = getPaletteColor(0.15 + audio * 0.1);
  vec3 shallowColor = getPaletteColor(0.6);
  vec3 col = mix(shallowColor, deepColor, smoothstep(0.0, 0.4, depth));
  float caustic = pow(max(sin(height * 8.0) * 0.5 + 0.5, 0.0), 3.0);
  col += getPaletteColor(0.3) * caustic * 0.3;
  float specHighlight = pow(max(height, 0.0), 2.0) * 0.5;
  col += getPaletteColor(0.9) * specHighlight * (0.3 + peak * 0.3);
  col *= 0.7 + audio * 0.3;
  return col * uRipplePondOpacity;
}`,
    mainCall: `  if (uRipplePondEnabled > 0.5) color += ripplePond(effectUv, uTime);
`
  },

  {
    id: 'gen-hex-grid',
    uniforms: `uniform float uHexGridEnabled;
uniform float uHexGridOpacity;
uniform float uHexGridSpeed;
uniform float uHexGridScale;
uniform float uHexGridPulse;
uniform float uHexGridBorder;`,
    functions: `vec3 hexGrid(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float scale = uHexGridScale;
  float pulse = uHexGridPulse;
  float border = uHexGridBorder;
  float sq3 = 1.7320508;
  vec2 hexUv = vec2(centered.x * sq3, centered.y * 2.0) * scale;
  vec2 hexId;
  float cellType;
  vec2 rUv = vec2(hexUv.x / sq3, hexUv.y);
  vec2 rUv2 = vec2(hexUv.x / sq3 + 0.5, hexUv.y + 0.5);
  if (fract(rUv.y) > fract(rUv2.y)) {
    hexId = floor(rUv);
    cellType = 0.0;
  } else {
    hexId = floor(rUv2);
    cellType = 1.0;
  }
  vec2 cellCenter;
  if (cellType < 0.5) {
    cellCenter = (hexId + 0.5) * vec2(sq3, 1.0);
  } else {
    cellCenter = (hexId + 0.5) * vec2(sq3, 1.0) + vec2(sq3 * 0.5, 0.5);
  }
  vec2 diff = hexUv - cellCenter;
  float hexDist = max(abs(diff.x), abs(diff.y) * 0.5 + abs(diff.x) * 0.577350269);
  float hexBorder = (1.0 - smoothstep(0.46, 0.48, hexDist));
  float hexFill = (1.0 - smoothstep(0.42, 0.44, hexDist));
  float cellHash = hash21(hexId + cellType * 100.0);
  float audioCell = uSpectrum[int(abs(cellHash) * 63.0)];
  float distFromCenter = length(cellCenter / scale);
  float pulseWave = sin(distFromCenter * 10.0 - t * uHexGridSpeed * 3.0) * 0.5 + 0.5;
  float fillVal = mix(cellHash, pulseWave, pulse);
  fillVal += audioCell * 0.4;
  fillVal = clamp(fillVal, 0.0, 1.0);
  float age = mod(t * uHexGridSpeed + cellHash * 6.28, 2.0);
  float birthFade = smoothstep(0.0, 0.3, age);
  fillVal *= birthFade;
  vec3 cellColor = getPaletteColor(fillVal * 0.4 + distFromCenter * 0.3);
  vec3 borderColor = getPaletteColor(0.7) * border;
  vec3 col = mix(vec3(0.0), cellColor * fillVal, hexFill);
  col += borderColor * hexBorder * (1.0 - hexFill);
  col *= 0.7 + audio * 0.3;
  return col * uHexGridOpacity;
}`,
    mainCall: `  if (uHexGridEnabled > 0.5) color += hexGrid(effectUv, uTime);
`
  },

  {
    id: 'gen-woven',
    uniforms: `uniform float uWovenEnabled;
uniform float uWovenOpacity;
uniform float uWovenSpeed;
uniform float uWovenScale;
uniform float uWovenThreadWidth;
uniform float uWovenPattern;`,
    functions: `vec3 woven(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float aspect = uResolution.x / uResolution.y;
  centered.x *= aspect;
  float audio = uRms;
  float peak = uPeak;
  float scale = uWovenScale;
  float threadWidth = uWovenThreadWidth;
  float pattern = uWovenPattern;
  float speed = uWovenSpeed;
  vec2 gridUv = centered * scale;
  gridUv += vec2(sin(t * speed * 0.3 + gridUv.y * 0.5), cos(t * speed * 0.25 + gridUv.x * 0.5)) * (0.1 + audio * 0.15);
  vec2 cellSize = vec2(1.0);
  vec2 cellId = floor(gridUv / cellSize);
  vec2 cellUv = fract(gridUv / cellSize);
  float warpCell = hash21(cellId);
  float weftCell = hash21(cellId + 100.0);
  int warpSpecIdx = int(clamp(abs(warpCell) * 63.0, 0.0, 63.0));
  int weftSpecIdx = int(clamp(abs(weftCell) * 63.0, 0.0, 63.0));
  float warpAudio = uSpectrum[warpSpecIdx];
  float weftAudio = uSpectrum[weftSpecIdx];
  float twillShift = 0.5 * step(0.5, pattern) * step(1.0, mod(cellId.x + cellId.y, 2.0));
  float satinShift = 0.5 * step(0.66, pattern) * step(3.0, mod(cellId.x * 3.0 + cellId.y, 4.0));
  float shift = mix(0.0, mix(twillShift, satinShift, pattern), min(pattern * 2.0, 1.0));
  float waveY = sin(cellUv.x * 6.2832 + t * speed * 2.0 + cellId.y * 1.5) * 0.02 * (1.0 + warpAudio);
  float waveX = cos(cellUv.y * 6.2832 + t * speed * 1.8 + cellId.x * 1.3) * 0.02 * (1.0 + weftAudio);
  float warp = smoothstep(threadWidth * 0.5, threadWidth * 0.5 - 0.01, abs(cellUv.y - 0.5 + shift + waveX));
  float weft = smoothstep(threadWidth * 0.5, threadWidth * 0.5 - 0.01, abs(cellUv.x - 0.5 + shift + waveY));
  float overUnder = step(0.5, hash21(cellId * 2.0 + floor(t * speed * 1.5)));
  float warpVisible = mix(warp * (1.0 - weft) + warp * weft * overUnder, warp, 0.3);
  float weftVisible = mix(weft * (1.0 - warp) + weft * warp * (1.0 - overUnder), weft, 0.3);
  float warpShade = 0.8 + warpAudio * 0.3 + sin(cellUv.x * 20.0 + t * speed * 2.0) * 0.08;
  float weftShade = 0.9 + weftAudio * 0.3 + cos(cellUv.y * 20.0 + t * speed * 2.6) * 0.08;
  float warpHue = warpCell * 0.4 + sin(t * speed * 0.5) * 0.15;
  float weftHue = weftCell * 0.4 + 0.5 + cos(t * speed * 0.4) * 0.15;
  vec3 warpColor = getPaletteColor(warpHue) * warpShade;
  vec3 weftColor = getPaletteColor(weftHue) * weftShade;
  vec3 bgColor = getPaletteColor(0.95) * 0.05;
  vec3 col = bgColor;
  col += warpColor * warpVisible;
  col += weftColor * weftVisible;
  float threadHighlight = sin(cellUv.x * 15.0) * 0.5 + 0.5;
  col += getPaletteColor(warpHue + 0.3) * threadHighlight * warpVisible * 0.08;
  float threadHighlight2 = cos(cellUv.y * 15.0) * 0.5 + 0.5;
  col += getPaletteColor(weftHue + 0.3) * threadHighlight2 * weftVisible * 0.08;
  float ripple = sin(length(centered) * 30.0 - t * speed * 3.0) * peak * 0.15;
  col += getPaletteColor(0.7) * ripple * ripple * (warpVisible + weftVisible);
  col *= 0.7 + audio * 0.3;
  return col * uWovenOpacity;
}`,
    mainCall: `  if (uWovenEnabled > 0.5) color += woven(effectUv, uTime);
`
  },

  {
    id: 'gen-chromatic-aberr',
    uniforms: `uniform float uChromaticAberrEnabled;
uniform float uChromaticAberrOpacity;
uniform float uChromaticAberrSpeed;
uniform float uChromaticAberrDispersion;
uniform float uChromaticAberrRings;
uniform float uChromaticAberrIntensity;`,
    functions: `vec3 chromaticAberr(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float peak = uPeak;
  float dispersion = uChromaticAberrDispersion;
  float rings = uChromaticAberrRings;
  float intensity = uChromaticAberrIntensity;
  float dist = length(centered);
  float angle = atan(centered.y, centered.x);
  float prismAngle = t * uChromaticAberrSpeed * 0.5;
  float chromaticShift = dispersion * dist * 0.1;
  float audioShift = audio * dispersion * 0.05;
  float rShift = chromaticShift + audioShift;
  float gShift = chromaticShift * 0.5;
  float bShift = -chromaticShift - audioShift;
  float rDist = dist + rShift;
  float gDist = dist + gShift;
  float bDist = dist + bShift;
  float rRing = sin(rDist * rings * 20.0 + t * uChromaticAberrSpeed * 2.0) * 0.5 + 0.5;
  float gRing = sin(gDist * rings * 20.0 + t * uChromaticAberrSpeed * 2.0 + 0.5) * 0.5 + 0.5;
  float bRing = sin(bDist * rings * 20.0 + t * uChromaticAberrSpeed * 2.0 + 1.0) * 0.5 + 0.5;
  float specR = uSpectrum[int(mod(abs(angle) * 10.0, 64.0))];
  float specG = uSpectrum[int(mod(abs(angle) * 10.0 + 21.0, 64.0))];
  float specB = uSpectrum[int(mod(abs(angle) * 10.0 + 42.0, 64.0))];
  float rVal = rRing * (0.5 + specR * 0.5);
  float gVal = gRing * (0.5 + specG * 0.5);
  float bVal = bRing * (0.5 + specB * 0.5);
  float radialFade = (1.0 - smoothstep(0.15, 0.55, dist));
  float centerGlow = (1.0 - smoothstep(0.0, 0.08, dist));
  vec3 col = vec3(rVal, gVal, bVal) * radialFade * intensity;
  col += getPaletteColor(0.1) * centerGlow * (0.5 + peak * 0.3);
  float flareAngle = prismAngle;
  float flare1 = (1.0 - smoothstep(0.0, 0.01, abs(angle - flareAngle) - 0.05 * dist));
  float flare2 = (1.0 - smoothstep(0.0, 0.01, abs(angle - flareAngle - 2.094) - 0.05 * dist));
  float flare3 = (1.0 - smoothstep(0.0, 0.01, abs(angle - flareAngle + 2.094) - 0.05 * dist));
  float flareMask = (flare1 + flare2 + flare3) * radialFade;
  col += getPaletteColor(0.3) * flareMask * 0.3 * intensity;
  col *= 0.7 + audio * 0.3;
  return col * uChromaticAberrOpacity;
}`,
    mainCall: `  if (uChromaticAberrEnabled > 0.5) color += chromaticAberr(effectUv, uTime);
`
  },

  {
    id: 'gen-solar-flare',
    uniforms: `uniform float uSolarFlareEnabled;
uniform float uSolarFlareOpacity;
uniform float uSolarFlareSpeed;
uniform float uSolarFlareIntensity;
uniform float uSolarFlareProminences;
uniform float uSolarFlareCoronaSize;`,
    functions: `vec3 solarFlare(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float dist = length(centered);
  float angle = atan(centered.y, centered.x);
  float corona = uSolarFlareCoronaSize;
  float prominences = uSolarFlareProminences;
  vec3 col = vec3(0.0);
  float coreRadius = 0.08 + audio * 0.02;
  float core = smoothstep(coreRadius + 0.01, coreRadius - 0.01, dist);
  vec3 coreColor = getPaletteColor(0.95) * core * 2.0;
  col += coreColor;
  float coronaFalloff = exp(-dist * (3.0 / corona));
  float coronaNoise = fbm(vec2(angle * 3.0 + t * uSolarFlareSpeed * 0.2, dist * 5.0));
  vec3 coronaColor = mix(getPaletteColor(0.1), getPaletteColor(0.25), coronaNoise);
  col += coronaColor * coronaFalloff * uSolarFlareIntensity * 0.8;
  for (int i = 0; i < 6; i++) {
    if (i >= int(prominences)) break;
    float fi = float(i);
    float promAngle = fi * 1.047 + t * uSolarFlareSpeed * 0.15 + sin(fi * 2.3) * 0.5;
    float promLen = 0.15 + 0.1 * sin(t * uSolarFlareSpeed * 0.5 + fi * 1.7) + audio * 0.08;
    vec2 promDir = vec2(cos(promAngle), sin(promAngle));
    float along = dot(centered, promDir);
    float perp = length(centered - promDir * along);
    float promShape = smoothstep(0.0, promLen, along) * smoothstep(promLen + 0.02, promLen, along);
    promShape *= smoothstep(0.02 + audio * 0.01, 0.0, perp);
    float loopBack = sin(along * 8.0 + t * uSolarFlareSpeed) * 0.01;
    promShape *= (1.0 - smoothstep(0.0, 0.02, abs(perp - loopBack)));
    col += getPaletteColor(0.08 + fi * 0.03) * promShape * uSolarFlareIntensity;
  }
  float rays = 0.0;
  for (int i = 0; i < 12; i++) {
    float rayAngle = float(i) * 0.5236 + t * uSolarFlareSpeed * 0.05;
    float alignment = pow(max(cos(angle - rayAngle), 0.0), 16.0);
    rays += alignment * exp(-dist * 4.0);
  }
  col += getPaletteColor(0.2) * rays * 0.15 * uSolarFlareIntensity;
  col *= 0.7 + audio * 0.3;
  return col * uSolarFlareOpacity;
}`,
    mainCall: `  if (uSolarFlareEnabled > 0.5) color += solarFlare(effectUv, uTime);
`
  },

  {
    id: 'gen-clockwork',
    uniforms: `uniform float uClockworkEnabled;
uniform float uClockworkOpacity;
uniform float uClockworkSpeed;
uniform float uClockworkGearCount;
uniform float uClockworkDetail;
uniform float uClockworkRust;`,
    functions: `vec3 clockwork(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float aspect = uResolution.x / uResolution.y;
  centered.x *= aspect;
  int gearCount = int(uClockworkGearCount + 1.0);
  float detail = uClockworkDetail;
  float rustLevel = uClockworkRust;
  vec3 col = getPaletteColor(0.0) * 0.08;
  for (int i = 0; i < 6; i++) {
    if (i >= gearCount) break;
    float fi = float(i);
    vec2 gearPos = vec2(
      sin(fi * 2.3 + 0.5) * 0.25,
      cos(fi * 1.7 + 0.3) * 0.25
    );
    float gearRadius = 0.08 + fi * 0.015;
    int teeth = int(8.0 + fi * 4.0);
    float speed = uClockworkSpeed * (mod(fi, 2.0) < 1.0 ? 1.0 : -1.0) * (0.5 + fi * 0.2);
    float rotation = t * speed + fi * 0.5;
    vec2 rel = centered - gearPos;
    float dist = length(rel);
    float angle = atan(rel.y, rel.x) - rotation;
    float toothAngle = 6.2832 / float(teeth);
    float toothPhase = mod(angle, toothAngle) / toothAngle;
    float toothProfile = step(0.35, toothPhase) * (1.0 - step(0.65, toothPhase));
    float gearMask = smoothstep(gearRadius + 0.008, gearRadius - 0.003, dist);
    float innerHole = smoothstep(gearRadius * 0.15, gearRadius * 0.2, dist);
    float spokeMask = 0.0;
    for (int s = 0; s < 4; s++) {
      float spokeAngle = float(s) * 1.5708 + rotation;
      float spokeDist = abs(sin(angle + rotation - spokeAngle)) * dist;
      spokeMask = max(spokeMask, (1.0 - smoothstep(0.0, 0.004, spokeDist - 0.001)) * step(gearRadius * 0.2, dist));
    }
    float audioPulse = 1.0 + audio * 0.05 * sin(fi * 2.0);
    vec3 gearBase = getPaletteColor(fi / float(gearCount) + audio * 0.1);
    vec3 brassColor = mix(gearBase, gearBase * 0.6, rustLevel * hash21(vec2(fi, fi * 3.0)));
    vec3 gearColor = brassColor * (0.8 + toothProfile * 0.2) * audioPulse;
    col = mix(col, gearColor, gearMask * innerHole);
    col += brassColor * spokeMask * 0.5;
    float hubMask = smoothstep(gearRadius * 0.2, gearRadius * 0.15, dist) * gearMask;
    col = mix(col, getPaletteColor(fi / float(gearCount) + 0.5) * 0.4, hubMask);
  }
  col *= 0.7 + audio * 0.3;
  return col * uClockworkOpacity;
}`,
    mainCall: `  if (uClockworkEnabled > 0.5) color += clockwork(effectUv, uTime);
`
  },

  {
    id: 'gen-god-rays',
    uniforms: `uniform float uGodRaysEnabled;
uniform float uGodRaysOpacity;
uniform float uGodRaysSpeed;
uniform float uGodRaysCount;
uniform float uGodRaysDensity;
uniform float uGodRaysSpread;`,
    functions: `vec3 godRays(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float count = uGodRaysCount;
  float density = uGodRaysDensity;
  float spread = uGodRaysSpread;
  vec3 col = vec3(0.0);
  vec2 lightSource = vec2(sin(t * uGodRaysSpeed * 0.1) * 0.2, 0.45);
  vec2 lightDir = lightSource - centered;
  float lightDist = length(lightDir);
  float lightAngle = atan(lightDir.y, lightDir.x);
  for (int i = 0; i < 16; i++) {
    if (i >= int(count)) break;
    float fi = float(i);
    float rayAngle = lightAngle + (hash21(vec2(fi, t * uGodRaysSpeed * 0.05)) - 0.5) * spread;
    float alignment = pow(max(dot(normalize(lightDir), vec2(cos(rayAngle), sin(rayAngle))), 0.0), 4.0 + density * 8.0);
    float rayLength = 0.3 + hash21(vec2(fi * 3.0, fi * 7.0)) * 0.5;
    float rayFade = (1.0 - smoothstep(0.0, rayLength, lightDist));
    float shimmer = 0.7 + 0.3 * sin(lightDist * 15.0 - t * uGodRaysSpeed * 2.0 + fi);
    float audioRay = uSpectrum[int(mod(fi * 4.0, 64.0))] * 0.3;
    float rayIntensity = alignment * rayFade * shimmer * (0.15 + audioRay);
    vec3 rayColor = getPaletteColor(fi / count * 0.3 + 0.1);
    col += rayColor * rayIntensity;
  }
  float sourceGlow = 0.01 / (dot(centered - lightSource, centered - lightSource) + 0.001);
  col += getPaletteColor(0.95) * sourceGlow * 0.2;
  float fogNoise = fbm(centered * 3.0 + t * uGodRaysSpeed * 0.05);
  col *= 0.8 + fogNoise * 0.2;
  col *= 0.6 + audio * 0.4;
  return col * uGodRaysOpacity;
}`,
    mainCall: `  if (uGodRaysEnabled > 0.5) color += godRays(effectUv, uTime);
`
  },

  {
    id: 'gen-dust-storm',
    uniforms: `uniform float uDustStormEnabled;
uniform float uDustStormOpacity;
uniform float uDustStormSpeed;
uniform float uDustStormDensity;
uniform float uDustStormWindAngle;
uniform float uDustStormVisibility;`,
    functions: `vec3 dustStorm(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float aspect = uResolution.x / uResolution.y;
  centered.x *= aspect;
  float audio = uRms;
  float peak = uPeak;
  float density = uDustStormDensity;
  float windAngle = uDustStormWindAngle;
  float visibility = uDustStormVisibility;
  vec2 windDir = vec2(cos(windAngle), sin(windAngle));
  vec3 col = vec3(0.0);

  for (int layer = 0; layer < 4; layer++) {
    float fl = float(layer);
    float layerSpeed = uDustStormSpeed * (0.5 + fl * 0.3);
    vec2 layerUv = centered + windDir * t * layerSpeed;
    layerUv *= 3.0 + fl * 2.0;
    float noise1 = fbm(layerUv + vec2(t * uDustStormSpeed * 0.1, 0.0));
    float noise2 = fbm(layerUv * 1.5 + vec2(0.0, t * uDustStormSpeed * 0.08));
    float dust = noise1 * noise2;
    dust = smoothstep(1.0 - density, 1.0, dust + 0.3);
    int specIdx = int(mod(fl * 16.0, 64.0));
    float audioDust = uSpectrum[specIdx] * 0.3;
    dust += audioDust;
    vec3 layerColor = getPaletteColor(fl * 0.2 + noise1 * 0.3 + t * 0.01);
    float depth = 1.0 - fl * 0.2;
    col += layerColor * dust * depth * 0.6;
  }

  for (float i = 0.0; i < 12.0; i++) {
    float fi = i;
    float hash1 = fract(sin(fi * 127.1) * 43758.5453);
    float hash2 = fract(sin(fi * 269.5) * 43758.5453);
    vec2 particlePos = vec2(
      fract(hash1 * 3.0 + t * uDustStormSpeed * (0.2 + hash2 * 0.3) + windDir.x * t * 0.1) * 2.0 - 1.0,
      fract(hash2 * 3.0 + t * uDustStormSpeed * (0.1 + hash1 * 0.2) + windDir.y * t * 0.1) * 2.0 - 1.0
    ) * aspect;
    float pDist = length(centered - particlePos);
    float pGlow = 0.001 / (pDist * pDist + 0.0005);
    float pSpec = uSpectrum[int(mod(fi * 5.0, 64.0))];
    col += getPaletteColor(hash1) * pGlow * (0.05 + pSpec * 0.1) * visibility;
  }

  float dustDevil = fbm(centered * 2.0 + vec2(sin(t * uDustStormSpeed * 0.3) * 0.5, t * uDustStormSpeed * 0.2));
  float devilMask = smoothstep(0.5, 0.7, dustDevil) * peak;
  col += getPaletteColor(0.7) * devilMask * 0.3;

  float fogDistance = length(centered);
  float fogDensity = (1.0 - smoothstep(0.0, visibility, fogDistance));
  col *= fogDensity;
  vec3 skyColor = getPaletteColor(0.9) * 0.15;
  col = mix(skyColor, col, fogDensity);

  float grain = hash21(centered * 100.0 + t) * 0.03;
  col += grain;
  col *= 0.7 + audio * 0.3;
  return col * uDustStormOpacity;
}`,
    mainCall: `  if (uDustStormEnabled > 0.5) color += dustStorm(effectUv, uTime);
`
  },

  {
    id: 'gen-constellation',
    uniforms: `uniform float uConstellationEnabled;
uniform float uConstellationOpacity;
uniform float uConstellationSpeed;
uniform float uConstellationStarCount;
uniform float uConstellationConnectDist;
uniform float uConstellationTwinkle;`,
    functions: `vec3 constellation(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  int starCount = int(uConstellationStarCount + 4.0);
  float connectDist = uConstellationConnectDist;
  float twinkle = uConstellationTwinkle;
  vec3 col = vec3(0.0);
  vec2 starPositions[32];
  float starBright[32];
  for (int i = 0; i < 32; i++) {
    if (i < starCount) {
      vec2 basePos = vec2(hash21(vec2(float(i), 1.0)) - 0.5, hash21(vec2(1.0, float(i))) - 0.5);
      starPositions[i] = basePos + vec2(sin(t * uConstellationSpeed * 0.1 + float(i) * 0.7), cos(t * uConstellationSpeed * 0.13 + float(i) * 1.1)) * 0.01;
      starBright[i] = 0.5 + 0.5 * sin(t * uConstellationSpeed * twinkle + float(i) * 2.3);
      starBright[i] += uSpectrum[int(mod(float(i) * 4.0, 64.0))] * 0.3;
    } else {
      starPositions[i] = vec2(99.0);
      starBright[i] = 0.0;
    }
  }
  for (int i = 0; i < 16; i++) {
    if (i >= starCount) break;
    float d = length(centered - starPositions[i]);
    float glow = 0.0003 / (d * d + 0.00001);
    float hue = hash21(vec2(float(i), float(i) * 2.0)) * 0.3 + 0.5;
    vec3 starColor = getPaletteColor(hue) * starBright[i];
    col += starColor * glow * 0.3;
  }
  for (int i = 0; i < 16; i++) {
    if (i >= starCount) break;
    for (int j = i + 1; j < 16; j++) {
      if (j >= starCount) break;
      float starDist = length(starPositions[i] - starPositions[j]);
      if (starDist < connectDist) {
        float lineAlpha = 1.0 - starDist / connectDist;
        vec2 toPixel = centered - starPositions[i];
        vec2 lineDir = starPositions[j] - starPositions[i];
        float lineLen = length(lineDir);
        vec2 lineNorm = lineDir / max(lineLen, 0.001);
        float proj = clamp(dot(toPixel, lineNorm), 0.0, lineLen);
        float perpDist = length(toPixel - lineNorm * proj);
        float line = (1.0 - smoothstep(0.0, 0.002, perpDist));
        float audioLine = uSpectrum[int(mod(float(i + j) * 2.0, 64.0))] * 0.5;
        col += getPaletteColor(0.6) * line * lineAlpha * (0.15 + audioLine) * min(starBright[i], starBright[j]);
      }
    }
  }
  float nebula = fbm(centered * 2.0 + t * uConstellationSpeed * 0.02) * 0.1;
  col += getPaletteColor(0.3) * nebula;
  col *= 0.7 + audio * 0.3;
  return col * uConstellationOpacity;
}`,
    mainCall: `  if (uConstellationEnabled > 0.5) color += constellation(effectUv, uTime);
`
  },

  {
    id: 'gen-mandelbrot',
    uniforms: `uniform float uMandelbrotEnabled;
uniform float uMandelbrotOpacity;
uniform float uMandelbrotSpeed;
uniform float uMandelbrotZoom;
uniform float uMandelbrotMaxIter;
uniform float uMandelbrotColorCycle;`,
    functions: `vec3 mandelbrot(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float zoom = uMandelbrotZoom;
  float maxIter = uMandelbrotMaxIter;
  float colorCycle = uMandelbrotColorCycle;
  float aspect = uResolution.x / uResolution.y;
  vec2 c = centered * vec2(aspect, 1.0) / zoom;
  c += vec2(-0.745, 0.186) + vec2(sin(t * uMandelbrotSpeed * 0.05) * 0.01, cos(t * uMandelbrotSpeed * 0.03) * 0.01);
  vec2 z = vec2(0.0);
  float iter = 0.0;
  for (int i = 0; i < 256; i++) {
    if (i >= int(maxIter)) break;
    if (dot(z, z) > 4.0) break;
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
    iter += 1.0;
  }
  vec3 col = vec3(0.0);
  if (dot(z, z) > 4.0) {
    float smoothIter = iter - log2(log2(dot(z, z)));
    float hue = smoothIter * colorCycle / maxIter + t * uMandelbrotSpeed * 0.02;
    col = getPaletteColor(hue);
    float banding = sin(smoothIter * 0.5) * 0.5 + 0.5;
    col *= 0.7 + banding * 0.3;
    col *= 0.6 + audio * 0.4;
  }
  return col * uMandelbrotOpacity;
}`,
    mainCall: `  if (uMandelbrotEnabled > 0.5) color += mandelbrot(effectUv, uTime);
`
  },

  {
    id: 'gen-whirlpool',
    uniforms: `uniform float uWhirlpoolEnabled;
uniform float uWhirlpoolOpacity;
uniform float uWhirlpoolSpeed;
uniform float uWhirlpoolArms;
uniform float uWhirlpoolPull;
uniform float uWhirlpoolFoam;`,
    functions: `vec3 whirlpool(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float arms = uWhirlpoolArms;
  float pull = uWhirlpoolPull;
  float foam = uWhirlpoolFoam;
  float dist = length(centered);
  float angle = atan(centered.y, centered.x);
  float spiralAngle = angle + dist * pull * 10.0 - t * uWhirlpoolSpeed;
  float spiralNoise = fbm(vec2(spiralAngle * arms / 6.2832, dist * 5.0));
  float armPattern = sin(spiralAngle * arms) * 0.5 + 0.5;
  armPattern = pow(armPattern, 1.5);
  float audioSpiral = uSpectrum[int(mod(abs(angle) * 10.0, 64.0))] * 0.3;
  armPattern += audioSpiral;
  vec3 deepColor = getPaletteColor(0.05);
  vec3 waterColor = getPaletteColor(0.25);
  vec3 foamColor = getPaletteColor(0.8);
  vec3 col = mix(deepColor, waterColor, armPattern);
  float foamLine = smoothstep(0.6, 0.7, armPattern + spiralNoise * foam);
  col = mix(col, foamColor, foamLine * 0.5);
  float centerPull = (1.0 - smoothstep(0.0, 0.15, dist));
  col = mix(col, vec3(0.0), centerPull * 0.8);
  float ringHighlight = sin(dist * 40.0 - t * uWhirlpoolSpeed * 3.0) * 0.5 + 0.5;
  col += getPaletteColor(0.4) * ringHighlight * 0.1 * armPattern;
  float edgeWaves = sin(angle * 8.0 + dist * 20.0 - t * uWhirlpoolSpeed * 2.0) * 0.02;
  col += getPaletteColor(0.9) * (1.0 - smoothstep(0.0, 0.01, abs(dist - 0.35 + edgeWaves) - 0.005)) * 0.3;
  col *= 0.7 + audio * 0.3;
  return col * uWhirlpoolOpacity;
}`,
    mainCall: `  if (uWhirlpoolEnabled > 0.5) color += whirlpool(effectUv, uTime);
`
  },

  {
    id: 'gen-firework',
    uniforms: `uniform float uFireworkEnabled;
uniform float uFireworkOpacity;
uniform float uFireworkSpeed;
uniform float uFireworkBurstCount;
uniform float uFireworkTrailLen;
uniform float uFireworkParticleSize;`,
    functions: `vec3 firework(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uPeak;
  int burstCount = int(uFireworkBurstCount + 1.0);
  float trailLen = uFireworkTrailLen;
  float particleSize = uFireworkParticleSize;
  vec3 col = vec3(0.0);
  for (int b = 0; b < 8; b++) {
    if (b >= burstCount) break;
    float fb = float(b);
    float burstTime = mod(t * uFireworkSpeed + fb * 2.5, 8.0);
    vec2 burstOrigin = vec2(
      hash21(vec2(fb, 1.0)) * 0.6 - 0.3,
      hash21(vec2(1.0, fb)) * 0.3 - 0.1
    );
    float launchPhase = smoothstep(0.0, 0.3, burstTime);
    vec2 launchPos = burstOrigin + vec2(0.0, launchPhase * 0.35);
    float launchGlow = (1.0 - smoothstep(0.0, 0.3, burstTime)) * 0.005 / (length(centered - launchPos) * length(centered - launchPos) + 0.0001);
    col += getPaletteColor(0.9) * launchGlow * 0.3;
    if (burstTime > 0.3) {
      float explodeAge = burstTime - 0.3;
      float fade = exp(-explodeAge * 1.5);
      int particles = 20 + int(fb * 3.0);
      for (int p = 0; p < 30; p++) {
        if (p >= particles) break;
        float fp = float(p);
        float pAngle = fp * 2.399 + fb * 0.7;
        float pSpeed = (0.15 + hash21(vec2(fb, fp)) * 0.15) * fade;
        vec2 pVel = vec2(cos(pAngle), sin(pAngle)) * pSpeed;
        pVel.y -= explodeAge * 0.08;
        vec2 pPos = launchPos + pVel * explodeAge;
        float pDist = length(centered - pPos);
        float pGlow = particleSize * 0.0003 / (pDist * pDist + 0.00001);
        pGlow *= fade;
        float audioBurst = uSpectrum[int(mod(fp * 2.0, 64.0))] * 0.3;
        pGlow *= 0.7 + audioBurst;
        float hue = fb * 0.12 + fp * 0.01;
        vec3 pColor = getPaletteColor(hue);
        col += pColor * pGlow;
        if (trailLen > 0.1) {
          vec2 trailPos = pPos - pVel * 0.03 * trailLen;
          float trailDist = length(centered - trailPos);
          float trailGlow = particleSize * 0.0001 / (trailDist * trailDist + 0.00005) * fade * trailLen;
          col += pColor * trailGlow * 0.5;
        }
      }
    }
  }
  col *= 0.8 + audio * 0.2;
  return col * uFireworkOpacity;
}`,
    mainCall: `  if (uFireworkEnabled > 0.5) color += firework(effectUv, uTime);
`
  },

  {
    id: 'gen-crystal-cave',
    uniforms: `uniform float uCrystalCaveEnabled;
uniform float uCrystalCaveOpacity;
uniform float uCrystalCaveSpeed;
uniform float uCrystalCaveDensity;
uniform float uCrystalCaveGlow;
uniform float uCrystalCaveRefract;`,
    functions: `vec3 crystalCave(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float density = uCrystalCaveDensity;
  float glow = uCrystalCaveGlow;
  float refract = uCrystalCaveRefract;
  float aspect = uResolution.x / uResolution.y;
  centered.x *= aspect;
  float dist = length(centered);
  float angle = atan(centered.y, centered.x);

  float outerRadius = 0.42;
  float innerRadius = 0.12 + density * 0.08;
  float shellMask = smoothstep(outerRadius + 0.01, outerRadius - 0.02, dist);
  float cavityMask = smoothstep(innerRadius - 0.01, innerRadius + 0.02, dist);

  vec3 col = vec3(0.0);

  float agateLayers = 0.0;
  for (float i = 0.0; i < 16.0; i++) {
    if (i >= density * 16.0) break;
    float r = mix(outerRadius, innerRadius, i / (density * 16.0));
    float wobble = fbm(vec2(angle * 2.0 + i * 0.4, i * 1.7)) * 0.04;
    float band = (1.0 - smoothstep(0.0, 0.012, abs(dist - r - wobble)));
    vec3 bandColor = getPaletteColor(i / 16.0 + fbm(vec2(i * 0.3, angle)) * 0.2);
    float bandBright = 0.4 + 0.3 * sin(i * 1.2 + angle * 3.0);
    col += bandColor * band * bandBright * cavityMask * shellMask;
  }

  float shellColor = fbm(centered * 3.0 + vec2(t * uCrystalCaveSpeed * 0.02, 0.0)) * 0.5 + 0.5;
  vec3 rockColor = getPaletteColor(0.1) * 0.15 * shellColor;
  col = mix(rockColor, col, cavityMask);

  float facetCount = 6.0 + floor(density * 6.0);
  float facetAngle = mod(angle + t * uCrystalCaveSpeed * 0.05, 6.2832 / facetCount);
  float facet = 6.2832 / facetCount;
  float facetLine = (1.0 - smoothstep(0.005, 0.02, abs(facetAngle - facet * 0.5)));
  float cavityBright = exp(-dist * 3.0 / innerRadius) * (1.0 - cavityMask);
  vec3 facetColor = getPaletteColor(0.4 + sin(angle * facetCount * 0.5 + t * uCrystalCaveSpeed * 0.2) * 0.15);
  float shimmer = sin(dist * 40.0 - t * uCrystalCaveSpeed * 2.0 + angle * facetCount) * 0.5 + 0.5;
  float refractShift = sin(angle * facetCount + dist * 20.0 + t * uCrystalCaveSpeed) * refract * 0.02;
  vec3 crystalInner = facetColor * (0.3 + shimmer * 0.7 + cavityBright * glow * 2.0);
  crystalInner += getPaletteColor(angle / 6.28318) * facetLine * 0.5 * glow;
  crystalInner *= (0.6 + audio * 0.4);
  float specBand = abs(angle + refractShift) / 6.28318 * 63.0;
  float audioCrystal = uSpectrum[int(clamp(specBand, 0.0, 63.0))];
  crystalInner += getPaletteColor(dist * 2.0 + angle / 6.28318) * audioCrystal * glow * 0.3;
  col = mix(col, crystalInner, 1.0 - cavityMask);

  col *= shellMask;
  float rimGlow = smoothstep(outerRadius - 0.03, outerRadius - 0.08, dist) * (1.0 - smoothstep(outerRadius - 0.08, outerRadius, dist));
  col += getPaletteColor(0.8) * rimGlow * glow * 0.3 * (0.8 + audio * 0.2);
  col *= 0.7 + audio * 0.3;
  return col * uCrystalCaveOpacity;
}`,
    mainCall: `  if (uCrystalCaveEnabled > 0.5) color += crystalCave(effectUv, uTime);
`
  },

  {
    id: 'gen-volcano',
    uniforms: `uniform float uVolcanoEnabled;
uniform float uVolcanoOpacity;
uniform float uVolcanoSpeed;
uniform float uVolcanoEruption;
uniform float uVolcanoSmoke;
uniform float uVolcanoLavaFlow;`,
    functions: `vec3 volcano(vec2 uv, float t) {
  vec2 centered = uv - 0.5;
  float audio = uRms;
  float peak = uPeak;
  float eruption = uVolcanoEruption;
  float smoke = uVolcanoSmoke;
  float lavaFlow = uVolcanoLavaFlow;
  vec3 col = vec3(0.0);
  float mountainWidth = 0.5;
  float mountainHeight = 0.3;
  float craterWidth = 0.06;
  float mountainSlope = mountainHeight / (mountainWidth * 0.5);
  float distFromCenter = abs(centered.x);
  float surfaceY = -0.3;
  if (distFromCenter < mountainWidth * 0.5) {
    float craterDist = abs(distFromCenter);
    if (craterDist > craterWidth) {
      surfaceY = -0.3 + (mountainWidth * 0.5 - craterDist) * mountainSlope;
    } else {
      surfaceY = -0.3 + (mountainWidth * 0.5 - craterWidth) * mountainSlope - (craterWidth - craterDist) * 0.5;
    }
  }
  float isMountain = step(centered.y, surfaceY);
  vec3 rockColor = getPaletteColor(0.15) * 0.4;
  col = rockColor * isMountain;
  if (lavaFlow > 0.1) {
    for (int l = 0; l < 6; l++) {
      float fl = float(l);
      float lavaAngle = fl * 1.047 + sin(fl * 3.0) * 0.3;
      vec2 lavaDir = vec2(cos(lavaAngle), -abs(sin(lavaAngle)));
      float lavaProgress = fract(t * uVolcanoSpeed * 0.1 + fl * 0.17) * lavaFlow;
      vec2 lavaPos = vec2(sin(fl * 2.3) * craterWidth * 0.5, -0.3 + (mountainWidth * 0.5 - craterWidth) * mountainSlope) + lavaDir * lavaProgress * 0.3;
      float lavaDist = length(centered - lavaPos);
      float lavaGlow = 0.003 / (lavaDist * lavaDist + 0.0001);
      float audioLava = uSpectrum[int(mod(fl * 10.0, 64.0))];
      col += getPaletteColor(0.05 + fl * 0.08) * lavaGlow * (0.3 + audioLava * 0.3) * isMountain;
    }
  }
  float eruptionHeight = eruption * (0.3 + peak * 0.2);
  for (int p = 0; p < 20; p++) {
    float fp = float(p);
    float pAngle = (hash21(vec2(fp, floor(t * uVolcanoSpeed * 2.0))) - 0.5) * 1.0;
    float pSpeed = hash21(vec2(floor(t * uVolcanoSpeed * 2.0), fp)) * eruptionHeight;
    float pAge = fract(t * uVolcanoSpeed * 2.0 + fp * 0.05);
    vec2 pPos = vec2(pAngle * pAge, -0.3 + (mountainWidth * 0.5 - craterWidth) * mountainSlope + pSpeed * pAge - pAge * pAge * 0.3);
    float pDist = length(centered - pPos);
    float pGlow = 0.0005 / (pDist * pDist + 0.00001) * (1.0 - pAge);
    col += getPaletteColor(pAge * 0.3 + 0.05) * pGlow * eruption;
  }
  if (smoke > 0.1) {
    vec2 smokeUv = vec2(centered.x, centered.y + 0.1) * vec2(1.0, 2.0);
    float smokeNoise = fbm(smokeUv * 2.0 + vec2(0.0, t * uVolcanoSpeed * 0.3));
    float smokeMask = smoothstep(-0.1, 0.15, centered.y + 0.1) * smoke * smokeNoise;
    col = mix(col, getPaletteColor(0.2) * 0.3, smokeMask * 0.6);
  }
  vec3 skyColor = getPaletteColor(0.0) * 0.15;
  col = mix(skyColor, col, step(0.01, isMountain + eruption * 0.5 + smoke * 0.3));
  col *= 0.7 + audio * 0.3;
  return col * uVolcanoOpacity;
}`,
    mainCall: `  if (uVolcanoEnabled > 0.5) color += volcano(effectUv, uTime);
`
  },


  {
  id: 'gen-laser-fan',
  uniforms: `uniform float uLaserFanEnabled;
uniform float uLaserFanOpacity;
uniform float uLaserFanSpeed;
uniform float uLaserFanBeams;
uniform float uLaserFanSpread;
uniform float uLaserFanIntensity;`,
  functions: `vec3 laserFan(vec2 uv, float t) {
  // Festival laser fan: thin beams from a pivot below the frame, slowly
  // swaying, each beam driven by its own spectrum band, beat-driven flash.
  vec2 p = uv - vec2(0.5, -0.35);
  p.x *= uAspect;
  float audio = clamp(uRms * 1.4, 0.0, 1.5);
  float beat = smoothstep(0.35, 0.9, uPeak);
  float r = length(p);
  float ang = atan(p.x, p.y); // pivot is BELOW the frame: 0 rad = straight up
  float beams = clamp(uLaserFanBeams, 3.0, 32.0);
  float spread = uLaserFanSpread * (0.75 + 0.25 * audio);
  float sway = sin(t * 0.4 * uLaserFanSpeed) * 0.35;
  vec3 col = vec3(0.0);
  for (int k = 0; k < 32; k++) {
    float fk = float(k);
    if (fk >= beams) break;
    float fr = fk / max(beams - 1.0, 1.0);
    float base = (fr - 0.5) * spread;
    float wobble = sin(t * uLaserFanSpeed * 2.2 + fk * 1.7) * 0.045 * (0.4 + beat);
    float a = base + sway * sin(fr * 3.14159) + wobble;
    float d = abs(ang - a);
    float core = exp(-d * d * 5200.0);      // razor-thin beam line
    float glow = exp(-d * d * 220.0) * 0.35; // soft halo around it
    float band = uSpectrum[int(mod(fk * 5.0, 64.0))] * 1.6;
    float energy = 0.55 + 0.45 * band + beat * 0.5;
    float reach = exp(-r * 0.35);
    col += getPaletteColor(fract(0.15 + fr * 0.7 + t * 0.01)) * (core + glow) * reach * energy;
    col += vec3(core * reach * 0.6);        // white-hot center line
  }
  // pivot flare brightens on hits
  col += getPaletteColor(0.85) * exp(-r * 9.0) * (0.4 + beat * 0.8);
  col *= uLaserFanIntensity;
  return col * uLaserFanOpacity;
}`,
  mainCall: `  if (uLaserFanEnabled > 0.5) color += laserFan(effectUv, uTime);
`
},

  {
  id: 'gen-beam-array',
  uniforms: `uniform float uBeamArrayEnabled;
uniform float uBeamArrayOpacity;
uniform float uBeamArrayHeads;
uniform float uBeamArraySweep;
uniform float uBeamArraySpeed;
uniform float uBeamArrayIntensity;`,
  functions: `vec3 beamArray(vec2 uv, float t) {
  // Wall of moving-head beams: a row of fixtures above the frame, each
  // sweeping at its own rate, heads mapped across spectrum bands.
  vec2 p = uv - vec2(0.5, 1.25);
  p.x *= uAspect;
  float heads = clamp(uBeamArrayHeads, 2.0, 24.0);
  float beat = smoothstep(0.4, 0.95, uPeak);
  vec3 col = vec3(0.0);
  for (int k = 0; k < 24; k++) {
    float fk = float(k);
    if (fk >= heads) break;
    float hx = (fk + 0.5) / heads - 0.5; // fixture x offset, -0.5..0.5
    vec2 hp = p - vec2(hx * uAspect, 0.0);
    float ha = atan(hp.x, -hp.y);        // 0 rad = straight down
    float phase = t * uBeamArraySpeed * (1.1 + 0.35 * sin(fk * 2.399));
    float sweepA = sin(phase + fk * 0.7) * uBeamArraySweep;
    float d = abs(ha - sweepA);
    float width = 0.012 + 0.02 * beat;   // beams thicken on hits
    float core = exp(-(d * d) / (width * width));
    float halo = exp(-(d * d) / (width * width * 9.0)) * 0.30;
    float band = uSpectrum[int(mod(fk * 7.0, 64.0))];
    float energy = 0.5 + 0.6 * band + beat * 0.4;
    float reach = exp(-length(hp) * 0.25);
    col += getPaletteColor(fract(fk / heads * 0.9 + t * 0.02)) * (core + halo) * reach * energy;
    col += vec3(core * reach * 0.5);
  }
  col *= uBeamArrayIntensity;
  return col * uBeamArrayOpacity;
}`,
  mainCall: `  if (uBeamArrayEnabled > 0.5) color += beamArray(effectUv, uTime);
`
},

  {
  id: 'gen-mirrorball',
  uniforms: `uniform float uMirrorballEnabled;
uniform float uMirrorballOpacity;
uniform float uMirrorballSpeed;
uniform float uMirrorballFacets;
uniform float uMirrorballGlint;
uniform float uMirrorballIntensity;`,
  functions: `vec3 mirrorball(vec2 uv, float t) {
  // Classic disco ball: a rotating latitude/longitude facet lattice with
  // per-facet specular glints, a traveling key-light highlight, and a soft
  // light spill glow around the ball.
  vec2 p = (uv - vec2(0.5, 0.55)) * vec2(uAspect, 1.0);
  float R = 0.34;
  float d = length(p);
  float ball = (1.0 - smoothstep(R - 0.01, R, d)); // 1 inside the ball
  float spin = t * uMirrorballSpeed;
  float c = cos(spin * 0.3), s = sin(spin * 0.3);
  vec2 q = mat2(c, -s, s, c) * p;
  float lat = asin(clamp(q.y / R, -1.0, 1.0));
  float lon = atan(q.x, sqrt(max(R * R - q.y * q.y, 0.0001)));
  float facets = clamp(uMirrorballFacets, 6.0, 48.0);
  vec2 grid = vec2(lon, lat) * facets * 0.32 + vec2(spin * facets * 0.05, 0.0);
  vec2 cell = floor(grid);
  vec2 f = fract(grid) - 0.5;
  float h = hash21(cell);
  float sparkle = pow(max(h - 0.35, 0.0) / 0.65, 3.0);
  float phase = fract(h * 7.0 + spin * (0.5 + h));
  float glint = smoothstep(0.92, 1.0, 1.0 - abs(phase - 0.5) * 2.0);
  float edge = (1.0 - smoothstep(0.42, 0.5, max(abs(f.x), abs(f.y)))); // tile mortar
  vec2 lightDir = normalize(vec2(cos(spin * 0.5), 0.6 + 0.3 * sin(spin * 0.23)));
  float lambert = clamp(dot(normalize(p), lightDir) * 0.5 + 0.5, 0.0, 1.0);
  vec3 base = mix(vec3(0.04, 0.05, 0.09), getPaletteColor(0.75), 0.35 + 0.4 * lambert);
  vec3 col = base * ball;
  col += getPaletteColor(fract(h)) * sparkle * glint * edge * ball * uMirrorballGlint * (1.2 + uRms * 1.5);
  float hl = exp(-pow(length(p - lightDir * R * 0.55), 2.0) * 60.0);
  col += vec3(hl) * ball * 0.8; // traveling specular highlight
  col += getPaletteColor(0.6) * exp(-max(d - R, 0.0) * 6.0) * 0.25 * (0.4 + uRms);
  col *= uMirrorballIntensity;
  return col * uMirrorballOpacity;
}`,
  mainCall: `  if (uMirrorballEnabled > 0.5) color += mirrorball(effectUv, uTime);
`
},

  {
  id: 'gen-searchlight',
  uniforms: `uniform float uSearchlightEnabled;
uniform float uSearchlightOpacity;
uniform float uSearchlightBeams;
uniform float uSearchlightSpread;
uniform float uSearchlightSpeed;
uniform float uSearchlightIntensity;`,
  functions: `vec3 searchlight(vec2 uv, float t) {
  // Venue searchlights: wide, soft sky beams from below the frame crossing
  // slowly — the pre-show / ballad look.
  vec2 p = uv - vec2(0.5, -0.3);
  p.x *= uAspect;
  float r = length(p);
  // pivot BELOW the frame: atan(p.x, p.y) so 0 rad = straight up. The
  // original atan(p.x, -p.y) pointed every beam ~pi rad away — pure black.
  float ang = atan(p.x, p.y);
  float beams = clamp(uSearchlightBeams, 2.0, 8.0);
  float beat = smoothstep(0.45, 0.95, uPeak);
  vec3 col = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    float fk = float(k);
    if (fk >= beams) break;
    float fr = (fk + 0.5) / beams;
    float base = (fr - 0.5) * uSearchlightSpread;
    float a = base + sin(t * uSearchlightSpeed * (0.6 + 0.3 * fk) + fk * 2.1) * 0.28;
    float d = abs(ang - a);
    float width = 0.028 + beat * 0.012;
    float core = exp(-(d * d) / (width * width));
    float halo = exp(-(d * d) / (width * width * 16.0)) * 0.35;
    float reach = exp(-r * 0.22) * (0.65 + 0.35 * uRms);
    col += getPaletteColor(fract(0.1 + fr * 0.8)) * (core * 0.7 + halo) * reach;
    col += vec3(core * reach * 0.35);
  }
  col *= uSearchlightIntensity;
  return col * uSearchlightOpacity;
}`,
  mainCall: `  if (uSearchlightEnabled > 0.5) color += searchlight(effectUv, uTime);
`
},

  {
  id: 'gen-gobo-projector',
  uniforms: `uniform float uGoboProjectorEnabled;
uniform float uGoboProjectorOpacity;
uniform float uGoboProjectorSpeed;
uniform float uGoboProjectorPattern;
uniform float uGoboProjectorSpread;
uniform float uGoboProjectorIntensity;`,
  functions: `vec3 goboProjector(vec2 uv, float t) {
  // Rotating gobo wheel projected through haze: a cone of light from a
  // fixture above the frame, patterned by a spinning gobo, textured with fbm
  // so the beam reads as volumetric.
  vec2 pivot = vec2(0.5, 1.45);
  vec2 p = (uv - pivot) * vec2(uAspect, 1.0);
  float r = length(p);
  float ang = atan(p.x, -p.y);
  float beat = smoothstep(0.4, 0.95, uPeak);
  float spin = t * uGoboProjectorSpeed;
  float coneHalf = uGoboProjectorSpread * 0.5;
  float cone = (1.0 - smoothstep(coneHalf * 0.55, coneHalf, abs(ang)));
  float a = ang * 57.2958 + spin * 40.0; // degrees, rotating with the wheel
  float pat;
  float sel = floor(uGoboProjectorPattern + 0.5);
  if (sel < 0.5) {
    pat = (1.0 - smoothstep(0.55, 0.62, fract(a / 60.0))); // six lit sectors
  } else if (sel < 1.5) {
    pat = 0.5 + 0.5 * sin(r * 60.0 - spin * 3.0); // concentric rings
  } else if (sel < 2.5) {
    pat = 0.5 + 0.5 * sin(a * 2.0 + r * 30.0 - spin * 2.0); // spiral
  } else if (sel < 3.5) {
    vec2 g = vec2(a / 90.0, r * 8.0); // dot lattice
    pat = (1.0 - smoothstep(0.12, 0.28, length(fract(g) - 0.5)));
  } else {
    pat = 0.5 + 0.5 * fbm(vec2(a / 180.0, r * 3.0 - spin)); // cloud gobo
  }
  float haze = 0.72 + 0.28 * fbm(uv * 3.0 + vec2(0.0, t * 0.1));
  float reach = exp(-r * 0.9);
  vec3 col = getPaletteColor(fract(r * 0.4 + t * 0.02)) * pat * cone * haze * reach;
  col += vec3(cone * reach * 0.08); // faint beam body between gobo slots
  col *= 0.75 + 0.5 * beat + uRms * 0.5;
  col *= uGoboProjectorIntensity;
  return col * uGoboProjectorOpacity;
}`,
  mainCall: `  if (uGoboProjectorEnabled > 0.5) color += goboProjector(effectUv, uTime);
`
},

  {
  id: 'gen-scanner-sweep',
  uniforms: `uniform float uScannerSweepEnabled;
uniform float uScannerSweepOpacity;
uniform float uScannerSweepScanners;
uniform float uScannerSweepSpeed;
uniform float uScannerSweepIntensity;`,
  functions: `vec3 scannerSweep(vec2 uv, float t) {
  // Club scanners: fixtures at the frame edges sweeping thin blades of light
  // across the room, each on its own rate and spectrum band.
  float scanners = clamp(uScannerSweepScanners, 2.0, 6.0);
  float beat = smoothstep(0.4, 0.95, uPeak);
  vec3 col = vec3(0.0);
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    if (fk >= scanners) break;
    float fromLeft = (mod(fk, 2.0) < 0.5) ? 1.0 : 0.0;
    vec2 pivot = vec2((fromLeft > 0.5 ? -0.15 : 1.15) * uAspect, 0.5 + 0.35 * sin(fk * 1.3));
    vec2 p = uv * vec2(uAspect, 1.0) - pivot;
    float ang = atan(p.y, p.x);
    float sweep = sin(t * uScannerSweepSpeed * (0.7 + 0.2 * fk) + fk * 2.4) * 0.85;
    float aim = (fromLeft > 0.5) ? 0.0 : 3.14159;
    float d = abs(atan(sin(ang - (aim + sweep)), cos(ang - (aim + sweep)))); // wrapped
    float core = exp(-d * d * 900.0);
    float halo = exp(-d * d * 150.0) * 0.35;
    float reach = exp(-length(p) * 0.5);
    float band = uSpectrum[int(mod(fk * 11.0, 64.0))];
    col += getPaletteColor(fract(fk * 0.23 + t * 0.01)) * (core + halo) * reach * (0.6 + 0.6 * band + beat * 0.3);
    col += vec3(core * reach * 0.4);
  }
  col *= uScannerSweepIntensity;
  return col * uScannerSweepOpacity;
}`,
  mainCall: `  if (uScannerSweepEnabled > 0.5) color += scannerSweep(effectUv, uTime);
`
},

  {
  id: 'gen-led-chase',
  uniforms: `uniform float uLedChaseEnabled;
uniform float uLedChaseOpacity;
uniform float uLedChaseSpeed;
uniform float uLedChaseColumns;
uniform float uLedChaseRows;
uniform float uLedChaseIntensity;`,
  functions: `vec3 ledChase(vec2 uv, float t) {
  // LED wall chase: a pixel grid of running lit blocks, rows alternating
  // direction, each row driven by its own spectrum band.
  float cols = clamp(uLedChaseColumns, 8.0, 64.0);
  float rows = clamp(uLedChaseRows, 4.0, 32.0);
  vec2 g = uv * vec2(cols, rows);
  vec2 cell = floor(g);
  vec2 f = fract(g);
  // square LED pixels with dark mortar between them
  float body = step(0.12, f.x) * step(f.x, 0.88) * step(0.15, f.y) * step(f.y, 0.85);
  float dir = (mod(cell.y, 2.0) < 0.5) ? 1.0 : -1.0;
  float head = (dir > 0.0) ? cell.x : (cols - 1.0 - cell.x);
  float phase = fract(head / cols - t * uLedChaseSpeed * 0.5);
  float chase = smoothstep(0.55, 0.8, phase) * ((1.0 - smoothstep(0.9, 1.0, phase)));
  float band = uSpectrum[int(mod(cell.y * 2.0, 64.0))] * 1.5;
  float energy = 0.35 + 0.65 * chase * (0.5 + band) + uRms * 0.35;
  vec3 col = getPaletteColor(fract(cell.y / rows * 0.85 + t * 0.03)) * body * energy;
  col += vec3(body * chase * 0.25 * (0.5 + uPeak)); // hot sheen on chase cells
  col *= uLedChaseIntensity;
  return col * uLedChaseOpacity;
}`,
  mainCall: `  if (uLedChaseEnabled > 0.5) color += ledChase(effectUv, uTime);
`
},

  {
  id: 'gen-led-strip',
  uniforms: `uniform float uLedStripEnabled;
uniform float uLedStripOpacity;
uniform float uLedStripStrips;
uniform float uLedStripSpeed;
uniform float uLedStripIntensity;`,
  functions: `vec3 ledStrip(vec2 uv, float t) {
  // Stacked pixel strips with comet chases running along each strip,
  // alternating direction, hue sliding along the strip over time.
  float strips = clamp(uLedStripStrips, 2.0, 16.0);
  float px = 24.0; // pixels per strip
  float row = floor(uv.y * strips);
  float fy = fract(uv.y * strips);
  float inStrip = (1.0 - smoothstep(0.15, 0.25, abs(fy - 0.5)));
  float x = uv.x * px;
  float cellx = floor(x);
  float fx = fract(x);
  float dotBody = step(0.15, fx) * step(fx, 0.85);
  float dir = (mod(row, 2.0) < 0.5) ? 1.0 : -1.0;
  float headPos = mod(t * uLedStripSpeed * 8.0 * (0.8 + 0.4 * uRms) + row * 3.0, px + 8.0) - 4.0;
  if (dir < 0.0) headPos = px - headPos;
  float d = headPos - cellx; // >0: cell is behind the head (tail)
  float comet = (d >= 0.0) ? exp(-d * 0.45) : exp(d * 6.0);
  float band = uSpectrum[int(mod(row * 4.0, 64.0))] * 1.4;
  float energy = comet * (0.55 + band) + uRms * 0.2;
  vec3 col = getPaletteColor(fract(cellx / px + t * 0.05 + row * 0.12)) * inStrip * dotBody * energy;
  col += vec3(inStrip * dotBody * comet * 0.2 * uPeak); // hot head sheen
  col *= uLedStripIntensity;
  return col * uLedStripOpacity;
}`,
  mainCall: `  if (uLedStripEnabled > 0.5) color += ledStrip(effectUv, uTime);
`
},

  {
  id: 'gen-led-matrix',
  uniforms: `uniform float uLedMatrixEnabled;
uniform float uLedMatrixOpacity;
uniform float uLedMatrixSpeed;
uniform float uLedMatrixDensity;
uniform float uLedMatrixIntensity;`,
  functions: `vec3 ledMatrix(vec2 uv, float t) {
  // Pixel-mapped matrix wall: a dot grid carrying a center-out ripple,
  // each dot shaded by its own spectrum slot, beat-punched sheen.
  float dens = clamp(uLedMatrixDensity, 8.0, 48.0);
  vec2 grid = uv * dens;
  vec2 cell = floor(grid);
  vec2 f = fract(grid) - 0.5;
  float dotBody = (1.0 - smoothstep(0.3, 0.38, length(f)));
  vec2 c = (cell + 0.5) / dens - 0.5;
  float dist = length(c) * 2.0;
  float ripple = 0.5 + 0.5 * sin(dist * 12.0 - t * uLedMatrixSpeed * 4.0);
  ripple *= exp(-dist * 1.2);
  float band = uSpectrum[int(mod((cell.x + cell.y) * 1.5, 64.0))];
  float energy = 0.3 + 0.7 * ripple * (0.4 + band * 1.6) + uRms * 0.4;
  vec3 col = getPaletteColor(fract(dist * 0.5 - t * 0.02)) * dotBody * energy;
  col += vec3(dotBody * ripple * uPeak * 0.3);
  col *= uLedMatrixIntensity;
  return col * uLedMatrixOpacity;
}`,
  mainCall: `  if (uLedMatrixEnabled > 0.5) color += ledMatrix(effectUv, uTime);
`
},

  {
  id: 'gen-spotlight-circle',
  uniforms: `uniform float uSpotlightCircleEnabled;
uniform float uSpotlightCircleOpacity;
uniform float uSpotlightCircleSize;
uniform float uSpotlightCircleFocus;
uniform float uSpotlightCircleSpeed;
uniform float uSpotlightCircleIntensity;`,
  functions: `vec3 spotlightCircle(vec2 uv, float t) {
  // Follow-spot pool with a silhouetted figure: a soft light circle drifting
  // on a dark stage, a head-and-shoulders silhouette standing in it, dust
  // motes catching the beam.
  vec2 p = uv - vec2(0.5, 0.52);
  p.x *= uAspect;
  vec2 c = vec2(sin(t * 0.23 * uSpotlightCircleSpeed), 0.5 * cos(t * 0.17 * uSpotlightCircleSpeed)) * 0.12;
  vec2 q = p - c;
  float rr = length(q) / max(uSpotlightCircleSize, 0.05);
  float pool = (1.0 - smoothstep(0.55, 1.0, rr));
  float hot = (1.0 - smoothstep(0.0, 0.5, rr));
  // abstract silhouette: head circle + rounded torso, clamped to the pool
  float head = length((q - vec2(0.0, 0.10)) / vec2(0.035, 0.045));
  float torso = length(max(abs(q - vec2(0.0, -0.03)) - vec2(0.030, 0.09), 0.0) / vec2(0.05, 0.07));
  float figure = ((1.0 - smoothstep(0.9, 1.1, min(head, torso)))) * step(q.y, 0.145) * pool;
  figure = clamp(figure, 0.0, 1.0);
  float shade = 1.0 - figure * clamp(0.9 * uSpotlightCircleFocus, 0.0, 0.95);
  vec3 col = mix(getPaletteColor(0.8), vec3(1.0), 0.55) * pool * shade * (0.55 + 0.45 * uRms);
  col += vec3(hot * shade * 0.25);
  // dust motes in the beam
  float mote = fbm(uv * 14.0 + vec2(0.0, t * 0.05));
  col += getPaletteColor(0.65) * pool * smoothstep(0.55, 0.85, mote) * 0.12;
  col *= uSpotlightCircleIntensity;
  return col * uSpotlightCircleOpacity;
}`,
  mainCall: `  if (uSpotlightCircleEnabled > 0.5) color += spotlightCircle(effectUv, uTime);
`
},

  {
  id: 'gen-blinder-wash',
  uniforms: `uniform float uBlinderWashEnabled;
uniform float uBlinderWashOpacity;
uniform float uBlinderWashBanks;
uniform float uBlinderWashSensitivity;
uniform float uBlinderWashIntensity;`,
  functions: `vec3 blinderWash(vec2 uv, float t) {
  // Wall of blinder fixtures washing the frame on slow swells. FLASH-SAFE BY
  // DESIGN (v2, after the v1 design failed audit-flashing-v2 at 7 red
  // flashes/sec): RMS itself ripples at audio rate, so instantaneous-audio
  // brightness modulation is gone. A slow swell oscillator carries the look;
  // audio only trims amplitude by <=15%, keeping frame-to-frame luma swing
  // below the WCAG transition depth at any RMS ripple rate.
  float banks = clamp(uBlinderWashBanks, 2.0, 8.0);
  float aud = smoothstep(0.15, 0.85, uRms);
  float osc = 0.5 + 0.5 * sin(t * 0.55 - 0.8 * sin(t * 0.13)); // slow swell
  float swell = osc * osc;
  // v3: the v2 design overcorrected into near-black (audit yMax 16-46 vs
  // bar 48). Flash safety lives in the RATE — the swell cycle is ~11s, so
  // ~2 luminance transitions per cycle, orders below the 3/s threshold —
  // so depth can carry the look.
  float wash = 0.18 + 0.50 * swell;
  // fixture housings along the top, banks lit by the same slow phase
  float bank = floor(uv.x * banks);
  float seg = step(0.15, fract(uv.x * banks)) * step(fract(uv.x * banks), 0.85);
  float housing = (1.0 - smoothstep(0.05, 0.09, uv.y));
  float lensBank = smoothstep(0.35, 0.65, 0.5 + 0.45 * sin(t * 0.35 + bank * 2.1));
  float lens = housing * seg * lensBank;
  vec3 col = mix(getPaletteColor(0.9), vec3(1.0), 0.75) * wash * exp(-uv.y * 1.6);
  col += vec3(lens * (0.3 + 0.35 * swell));
  float trimDepth = clamp(uBlinderWashSensitivity, 0.0, 3.0) * 0.05; // <=15%, 5% at default
  col *= (1.0 - trimDepth * aud) * uBlinderWashIntensity; // rate safety, no extra output cap
  return col * uBlinderWashOpacity;
}`,
  mainCall: `  if (uBlinderWashEnabled > 0.5) color += blinderWash(effectUv, uTime);
`
},

  {
  id: 'gen-strobe-curtain',
  uniforms: `uniform float uStrobeCurtainEnabled;
uniform float uStrobeCurtainOpacity;
uniform float uStrobeCurtainRate;
uniform float uStrobeCurtainWidth;
uniform float uStrobeCurtainIntensity;`,
  functions: `vec3 strobeCurtain(vec2 uv, float t) {
  // A curtain strobe line across mid-frame. FLASH-SAFE BY DESIGN: flash rate
  // is hard-clamped below 3/sec (WCAG general-flash threshold), the lit area
  // is a narrow band, and the brightness swing is capped. Must still pass
  // audit-flashing-v2 before live use.
  float rate = clamp(uStrobeCurtainRate, 0.5, 2.7); // flashes/sec, never above 2.7
  float period = 1.0 / rate;
  float ph = fract(t / period);
  // smooth pulse: fast attack, quick decay, dark rest of the cycle
  float pulse = smoothstep(0.0, 0.04, ph) * exp(-ph * 7.0);
  float y = abs(uv.y - 0.5);
  float row = (1.0 - smoothstep(uStrobeCurtainWidth, uStrobeCurtainWidth * 1.6, y));
  float swing = 0.02 + 0.5 * pulse * row; // capped: partial coverage, low peak
  vec3 col = mix(vec3(1.0), getPaletteColor(0.85), 0.35) * swing;
  // faint idle line so the curtain is locatable between flashes
  col += getPaletteColor(0.6) * row * 0.03;
  col *= uStrobeCurtainIntensity;
  return col * uStrobeCurtainOpacity;
}`,
  mainCall: `  if (uStrobeCurtainEnabled > 0.5) color += strobeCurtain(effectUv, uTime);
`
},

  {
  id: 'gen-laser-tunnel',
  uniforms: `uniform float uLaserTunnelEnabled;
uniform float uLaserTunnelOpacity;
uniform float uLaserTunnelSpeed;
uniform float uLaserTunnelRings;
uniform float uLaserTunnelSectors;
uniform float uLaserTunnelIntensity;`,
  functions: `vec3 laserTunnel(vec2 uv, float t) {
  // Laser tunnel: concentric rings receding from the center with depth
  // acceleration, angularly segmented and rotating — the trance tunnel look.
  vec2 p = uv - 0.5;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  float rings = clamp(uLaserTunnelRings, 3.0, 24.0);
  float spacing = 0.42 / rings;
  // accelerating depth: rings bunch up as they rush outward
  float depth = pow(max(r, 0.0001), 0.75) - t * uLaserTunnelSpeed * 0.22;
  float fr = fract(depth / spacing);
  float ring = (1.0 - smoothstep(0.04, 0.14, min(fr, 1.0 - fr)));
  // rotating angular segmentation
  float sectors = clamp(uLaserTunnelSectors, 2.0, 16.0);
  float seg = 0.7 + 0.3 * sin(a * sectors * 0.5 + t * 1.5);
  // per-ring spectrum energy: outer rings ride higher bands
  float ringIndex = mod(floor(depth / spacing), 64.0);
  float band = uSpectrum[int(ringIndex)] * 1.5;
  float beat = smoothstep(0.4, 0.95, uPeak);
  float energy = (0.45 + 0.55 * band + beat * 0.35) * seg;
  vec3 col = getPaletteColor(fract(depth * 0.6 + t * 0.02)) * ring * energy;
  col += vec3(ring * energy * 0.25); // hot ring core
  // center glare on hits
  col += getPaletteColor(0.9) * exp(-r * 14.0) * (0.15 + beat * 0.5);
  col *= uLaserTunnelIntensity;
  return col * uLaserTunnelOpacity;
}`,
  mainCall: `  if (uLaserTunnelEnabled > 0.5) color += laserTunnel(effectUv, uTime);
`
},

  {
  id: 'gen-drop-shockwave',
  uniforms: `uniform float uDropShockwaveEnabled;
uniform float uDropShockwaveOpacity;
uniform float uDropShockwaveRate;
uniform float uDropShockwaveRings;
uniform float uDropShockwaveDebris;
uniform float uDropShockwaveIntensity;`,
  functions: `vec3 dropShockwave(vec2 uv, float t) {
  // Drop impact: expanding shockwave rings with radial debris streaks.
  // Flash-safe: thin moving rings only — never large-area luma swings.
  vec2 p = uv - 0.5;
  p.x *= uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  float rate = max(uDropShockwaveRate, 0.05);
  float ringCount = clamp(uDropShockwaveRings, 1.0, 6.0);
  vec3 col = vec3(0.0);
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    if (fk >= ringCount) break;
    float birth = (floor(t * rate) - fk) / rate;
    float age = t - birth;
    if (age < 0.0 || age > 2.5) continue;
    float radius = age * 0.9;
    float w = 0.015 + age * 0.02;
    float ring = exp(-pow((r - radius) / w, 2.0)) * exp(-age * 1.8);
    float fresh = (1.0 - smoothstep(0.0, 0.35, age)); // hot flash of youth on the ring itself
    col += getPaletteColor(fract(0.2 + fk * 0.15 + t * 0.05)) * ring * (0.5 + 0.5 * fresh + uPeak * 0.4);
    col += vec3(ring * fresh * 0.4);
    // radial debris streaks ride just outside each ring
    float debris = pow(max(0.0, sin(a * 18.0 + birth * 7.0 + fk)), 6.0);
    float dZone = exp(-pow((r - radius - 0.05) / 0.09, 2.0)) * exp(-age * 2.2);
    col += getPaletteColor(fract(0.6 + fk * 0.1)) * debris * dZone * uDropShockwaveDebris * (0.4 + uRms);
  }
  col *= uDropShockwaveIntensity;
  return col * uDropShockwaveOpacity;
}`,
  mainCall: `  if (uDropShockwaveEnabled > 0.5) color += dropShockwave(effectUv, uTime);
`
},

  {
  id: 'gen-beat-ring',
  uniforms: `uniform float uBeatRingEnabled;
uniform float uBeatRingOpacity;
uniform float uBeatRingRings;
uniform float uBeatRingSpeed;
uniform float uBeatRingIntensity;`,
  functions: `vec3 beatRing(vec2 uv, float t) {
  // Concentric pulse rings: inner rings breathe hardest on the kick,
  // activation travels outward. Thin rings, small area — flash-safe.
  vec2 p = uv - 0.5;
  p.x *= uAspect;
  float r = length(p);
  float n = clamp(uBeatRingRings, 1.0, 8.0);
  float beat = smoothstep(0.35, 0.9, uPeak);
  vec3 col = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    float fk = float(k);
    if (fk >= n) break;
    float base = 0.12 + fk * 0.11;
    float radius = base + beat * 0.08 * (1.0 - fk / n);
    float w = 0.012 + 0.008 * beat;
    float ring = exp(-pow((r - radius) / w, 2.0));
    float phase = sin(t * uBeatRingSpeed * 2.0 - fk * 0.7);
    float gate = smoothstep(-0.2, 0.4, phase);
    col += getPaletteColor(fract(0.1 + fk / n * 0.8)) * ring * gate * (0.5 + 0.5 * beat);
    col += vec3(ring * gate * 0.15);
  }
  col *= uBeatRingIntensity;
  return col * uBeatRingOpacity;
}`,
  mainCall: `  if (uBeatRingEnabled > 0.5) color += beatRing(effectUv, uTime);
`
},

  {
  id: 'gen-riser',
  uniforms: `uniform float uRiserEnabled;
uniform float uRiserOpacity;
uniform float uRiserCycle;
uniform float uRiserStreaks;
uniform float uRiserIntensity;`,
  functions: `vec3 riser(vec2 uv, float t) {
  // Build-moment visual: comet streaks rising faster and faster across an
  // accelerating cycle, sky brightening toward the climax, then reset.
  // The 4-16s cycle makes luma change slowly — flash-safe by construction.
  float cycle = max(uRiserCycle, 1.0);
  float phase = fract(t / cycle);   // 0..1 across the build
  float accel = phase * phase;      // energy accelerates toward the drop
  float streaks = clamp(uRiserStreaks, 8.0, 64.0);
  vec3 col = vec3(0.0);
  float scroll = (t / cycle) * (1.0 + 3.0 * accel) * 4.0;
  // rising comet lanes, per-column hash speed and offset
  float laneId = floor(uv.x * streaks * 0.5);
  float h1 = hash21(vec2(laneId, 7.0));
  float y = fract(uv.y + scroll * (0.6 + 0.8 * h1) + h1 * 3.0);
  float tail = pow(y, 4.0);
  float lane = smoothstep(0.35, 0.65, hash21(vec2(laneId, 13.0)));
  col += getPaletteColor(fract(0.3 + h1 * 0.4)) * tail * lane * (0.15 + 0.85 * accel);
  // sky glow intensifies with the build, brightest at the top
  col += getPaletteColor(0.85) * pow(phase, 2.0) * smoothstep(0.2, 1.0, uv.y) * 0.35;
  // rising ember dots
  float dphase = floor(uv.x * streaks) * 0.618;
  float dy = fract(uv.y * 2.0 - scroll * 1.5 + dphase);
  col += vec3(smoothstep(0.97, 1.0, dy) * 0.3) * (0.3 + 0.7 * accel) * lane;
  col *= uRiserIntensity;
  return col * uRiserOpacity;
}`,
  mainCall: `  if (uRiserEnabled > 0.5) color += riser(effectUv, uTime);
`
},

  {
  id: 'gen-confetti-cannon',
  uniforms: `uniform float uConfettiCannonEnabled;
uniform float uConfettiCannonOpacity;
uniform float uConfettiCannonBursts;
uniform float uConfettiCannonPieces;
uniform float uConfettiCannonSpread;
uniform float uConfettiCannonIntensity;`,
  functions: `vec3 confettiCannon(vec2 uv, float t) {
  // Periodic confetti bursts from alternating corners: tumbling paper rects
  // on ballistic arcs. Small moving pieces — flash-safe.
  float burstRate = max(uConfettiCannonBursts, 0.05);
  float burstIdx = floor(t * burstRate);
  float age = fract(t * burstRate) / burstRate; // seconds since the burst
  float pieces = clamp(uConfettiCannonPieces, 16.0, 128.0);
  vec2 p = uv - 0.5;
  p.x *= uAspect;
  float side = mod(burstIdx, 3.0);
  vec2 origin = (side < 0.5) ? vec2(-0.55, -0.55) : ((side < 1.5) ? vec2(0.55, -0.55) : vec2(0.0, -0.6));
  float spread = uConfettiCannonSpread;
  vec3 col = vec3(0.0);
  float fade = exp(-age * 1.6);
  for (int k = 0; k < 128; k++) {
    float fk = float(k);
    if (fk >= pieces) break;
    vec2 seed = vec2(fk, burstIdx);
    float h1 = hash21(seed);
    float h2 = hash21(seed + 3.7);
    float h3 = hash21(seed + 11.1);
    float ang = 1.5708 + (h1 - 0.5) * spread;    // upward fan
    float spd = 0.9 + 0.8 * h2;
    float tt = age * (0.8 + 0.4 * h3);
    vec2 pos = origin + vec2(cos(ang), sin(ang)) * spd * tt;
    pos.y -= 0.45 * tt * tt;                     // gravity
    float rot = h1 * 6.28318 + tt * (4.0 * h2 - 2.0);
    float cr = cos(rot), sr = sin(rot);
    vec2 q = mat2(cr, -sr, sr, cr) * (p - pos);
    float rect = step(abs(q.x), 0.012) * step(abs(q.y), 0.008);
    col += mix(getPaletteColor(h3), vec3(1.0), 0.2) * rect * fade * (0.6 + uPeak * 0.6);
  }
  // muzzle glow at the active cannon
  col += getPaletteColor(0.95) * exp(-length(p - origin) * 10.0) * fade * 0.6;
  col *= uConfettiCannonIntensity;
  return col * uConfettiCannonOpacity;
}`,
  mainCall: `  if (uConfettiCannonEnabled > 0.5) color += confettiCannon(effectUv, uTime);
`
},

  {
  id: 'gen-pyro-finale',
  uniforms: `uniform float uPyroFinaleEnabled;
uniform float uPyroFinaleOpacity;
uniform float uPyroFinaleRate;
uniform float uPyroFinaleHeight;
uniform float uPyroFinaleIntensity;`,
  functions: `vec3 pyroFinale(vec2 uv, float t) {
  // End-of-set gerb fountains: stateless spark particles arcing up from a row
  // of nozzles, recycled by hashed life phases. Small bright points — safe.
  vec2 p = uv - vec2(0.5, 0.0);
  p.x *= uAspect;
  vec3 col = vec3(0.0);
  for (int k = 0; k < 96; k++) {
    float fk = float(k);
    float h1 = hash21(vec2(fk, 1.0));
    float h2 = hash21(vec2(fk, 2.0));
    float h3 = hash21(vec2(fk, 3.0));
    float nozzle = (mod(fk, 6.0) - 2.5) * 0.16;   // six nozzles across the stage
    float life = fract(t * (1.2 + 0.8 * h3) * uPyroFinaleRate * 0.5 + h1);
    float ang = 1.5708 + (h2 - 0.5) * 0.9;        // upward cone per nozzle
    float spd = 0.7 + 0.5 * h2;
    vec2 pos = vec2(nozzle, -0.02) + vec2(cos(ang), sin(ang)) * spd * life * uPyroFinaleHeight;
    pos.y -= 0.5 * life * life;                   // gravity
    float d = length(p - pos);
    float spark = exp(-d * d * 2500.0) * (1.0 - life);
    col += mix(getPaletteColor(0.9), vec3(1.0, 0.9, 0.6), 0.35) * spark;
  }
  // nozzle glow
  col += getPaletteColor(0.95) * exp(-length(p - vec2(0.0, -0.05)) * 6.0) * 0.15;
  col *= (0.7 + 0.6 * uRms) * uPyroFinaleIntensity;
  return col * uPyroFinaleOpacity;
}`,
  mainCall: `  if (uPyroFinaleEnabled > 0.5) color += pyroFinale(effectUv, uTime);
`
},

  {
  id: 'gen-countdown',
  uniforms: `uniform float uCountdownEnabled;
uniform float uCountdownOpacity;
uniform float uCountdownRate;
uniform float uCountdownSize;
uniform float uCountdownIntensity;`,
  functions: `float countdownSegMask(float d) {
  // seven-segment bitmask: a,b,c,d,e,f,g = bits 0..6
  return (d < 0.5) ? 126.0 : (d < 1.5) ? 6.0 : (d < 2.5) ? 91.0 : (d < 3.5) ? 79.0 :
         (d < 4.5) ? 102.0 : (d < 5.5) ? 109.0 : (d < 6.5) ? 125.0 :
         (d < 7.5) ? 7.0 : (d < 8.5) ? 127.0 : 111.0;
}
float countdownSegRect(vec2 q, float x0, float x1, float y0, float y1) {
  return step(x0, q.x) * step(q.x, x1) * step(y0, q.y) * step(q.y, y1);
}
vec3 countdown(vec2 uv, float t) {
  // Big seven-segment countdown (9..1, looping) — the drop cue. Brightness is
  // constant; only the digit changes and a slow scale pulse, so no luma swing.
  float digit = 9.0 - floor(mod(t * max(uCountdownRate, 0.05), 9.0));
  float pulse = 1.0 + 0.03 * sin(t * 3.0); // scale breathing only
  vec2 p = (uv - 0.5) * vec2(uAspect, 1.0) / (max(uCountdownSize, 0.1) * pulse);
  float inBox = step(abs(p.x), 0.30) * step(abs(p.y), 0.52);
  float m = countdownSegMask(digit);
  float lit = 0.0;
  float th = 0.09; // segment thickness
  // bit S of the mask, inlined (GLSL has no nested function definitions)
  float aSeg = mod(floor(m / 1.0), 2.0);
  float bSeg = mod(floor(m / 2.0), 2.0);
  float cSeg = mod(floor(m / 4.0), 2.0);
  float dSeg = mod(floor(m / 8.0), 2.0);
  float eSeg = mod(floor(m / 16.0), 2.0);
  float fSeg = mod(floor(m / 32.0), 2.0);
  float gSeg = mod(floor(m / 64.0), 2.0);
  lit += aSeg * countdownSegRect(p, -0.18, 0.18, 0.50 - th, 0.50);            // a top
  lit += bSeg * countdownSegRect(p, 0.18 - th, 0.18, 0.05, 0.50 - th + 0.04); // b top-right
  lit += cSeg * countdownSegRect(p, 0.18 - th, 0.18, -0.50 + th - 0.04, -0.05); // c bottom-right
  lit += dSeg * countdownSegRect(p, -0.18, 0.18, -0.50, -0.50 + th);          // d bottom
  lit += eSeg * countdownSegRect(p, -0.18, -0.18 + th, -0.50 + th - 0.04, -0.05); // e bottom-left
  lit += fSeg * countdownSegRect(p, -0.18, -0.18 + th, 0.05, 0.50 - th + 0.04); // f top-left
  lit += gSeg * countdownSegRect(p, -0.18, 0.18, -th * 0.5, th * 0.5);        // g middle
  lit *= inBox;
  vec3 col = mix(getPaletteColor(0.9), vec3(1.0), 0.5) * lit * 0.9;
  // soft glow around lit segments
  col += getPaletteColor(0.8) * lit * exp(-length(p) * 2.0) * 0.3;
  // faint progress ring around the countdown
  float r = length(p);
  float ring = exp(-pow((r - 0.85) / 0.012, 2.0));
  col += getPaletteColor(0.4) * ring * 0.3;
  col *= uCountdownIntensity;
  return col * uCountdownOpacity;
}`,
  mainCall: `  if (uCountdownEnabled > 0.5) color += countdown(effectUv, uTime);
`
},

  {
  id: 'gen-co2-jet',
  uniforms: `uniform float uCo2JetEnabled;
uniform float uCo2JetOpacity;
uniform float uCo2JetJets;
uniform float uCo2JetWind;
uniform float uCo2JetIntensity;`,
  functions: `vec3 co2Jet(vec2 uv, float t) {
  // CO2 jets: wide fog plumes billowing up from stage-front nozzles. Large
  // area, so flash-safety rides on slow gates + audio-as-trim only (never
  // raw RMS density modulation).
  float jets = clamp(uCo2JetJets, 1.0, 6.0);
  float wind = uCo2JetWind;
  vec3 col = vec3(0.0);
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    if (fk >= jets) break;
    float jx = (fk / max(jets - 1.0, 1.0) - 0.5) * 1.1;
    // plume widens and drifts with height
    float widen = 0.10 + uv.y * 0.35;
    float drift = wind * uv.y * 0.25 + sin(t * 0.4 + fk) * 0.05 * uv.y;
    float inPlume = (1.0 - smoothstep(widen, widen * 1.8, abs(uv.x - 0.5 - jx - drift)));
    inPlume *= (1.0 - smoothstep(0.9, 1.05, uv.y)) * step(0.02, uv.y);
    // billowing smoke texture scrolling upward
    float smoke = fbm(vec2(uv.x * 3.0 + fk * 7.0 - t * 0.1, uv.y * 2.5 - t * 0.7));
    smoke = smoothstep(0.25, 0.85, smoke);
    // slow jet gate (breathing on/off), audio trims density <=15%
    float gate = 0.55 + 0.45 * sin(t * 0.45 + fk * 1.9);
    gate = smoothstep(0.25, 0.75, gate);
    float aud = smoothstep(0.15, 0.85, uRms);
    col += mix(getPaletteColor(0.85), vec3(1.0), 0.7) * inPlume * smoke * gate * (1.0 - 0.15 * aud);
  }
  col *= uCo2JetIntensity * 0.75;
  return col * uCo2JetOpacity;
}`,
  mainCall: `  if (uCo2JetEnabled > 0.5) color += co2Jet(effectUv, uTime);
`
},

  {
  id: 'gen-hands-up',
  uniforms: `uniform float uHandsUpEnabled;
uniform float uHandsUpOpacity;
uniform float uHandsUpDensity;
uniform float uHandsUpSway;
uniform float uHandsUpIntensity;`,
  functions: `vec3 handsUp(vec2 uv, float t) {
  // Crowd silhouettes with raised hands against a stage backlight — the
  // singalong/anthem shot. Figures are subtracted from a warm backlight.
  float density = clamp(uHandsUpDensity, 8.0, 48.0);
  vec2 p = (uv - vec2(0.5, 0.28)) * vec2(uAspect, 1.0);
  // warm backlight pool behind the crowd, constant brightness
  float back = exp(-length(p * vec2(0.8, 1.6)) * 2.2);
  vec3 col = mix(getPaletteColor(0.9), getPaletteColor(0.65), uv.y) * back * (0.55 + 0.2 * sin(t * 0.3));
  // figures: per-column hash silhouette (head + torso + raised arms)
  float col1 = floor((p.x + 0.75) * density * 0.75);
  float h = hash21(vec2(col1, 5.0));
  float h2 = hash21(vec2(col1, 9.0));
  float fx = fract((p.x + 0.75) * density * 0.75) - 0.5;
  float baseY = -0.34 - h * 0.06;
  float sway = uHandsUpSway * 0.02 * sin(t * (0.8 + h2) + col1);
  vec2 f = vec2(fx + sway, p.y - baseY);
  // head + torso
  float figure = (1.0 - smoothstep(0.05, 0.06, length((f - vec2(0.0, 0.34)) / vec2(0.8, 1.0)) * 0.9));
  figure = max(figure, step(abs(f.x), 0.085) * step(f.y, 0.28) * step(-0.1, f.y));
  // raised arms: one or two thin lines up with hand blobs
  float armSide = (h2 < 0.5) ? -1.0 : 1.0;
  float armX = f.x - armSide * 0.07;
  float arm = step(abs(armX - armSide * 0.10 * f.y), 0.012) * step(0.25, f.y) * step(f.y, 0.75 + h * 0.2);
  arm = max(arm, (1.0 - smoothstep(0.018, 0.024, length(vec2(armX - armSide * 0.16, f.y - 0.78 + h * 0.1)))));
  if (h > 0.35) { // some fans raise both arms
    float arm2 = step(abs(f.x + armSide * (0.07 + 0.10 * f.y)), 0.012) * step(0.25, f.y) * step(f.y, 0.7 + h2 * 0.25);
    arm = max(arm, arm2);
  }
  figure = clamp(figure + arm, 0.0, 1.0);
  figure *= step(p.y, baseY + 0.62) * smoothstep(-0.42, -0.34, uv.y - 0.28 + 0.06);
  // subtract the crowd from the backlight
  col *= 1.0 - figure * 0.92;
  // rim light on the figures from the backlight
  col += getPaletteColor(0.95) * figure * back * 0.12;
  col *= uHandsUpIntensity;
  return col * uHandsUpOpacity;
}`,
  mainCall: `  if (uHandsUpEnabled > 0.5) color += handsUp(effectUv, uTime);
`
},

  {
  id: 'gen-crowd-wave',
  uniforms: `uniform float uCrowdWaveEnabled;
uniform float uCrowdWaveOpacity;
uniform float uCrowdWaveRows;
uniform float uCrowdWaveSpeed;
uniform float uCrowdWaveIntensity;`,
  functions: `vec3 crowdWave(vec2 uv, float t) {
  // Stadium wave: rows of heads bobbing in a traveling surge, hands flying up
  // as the wave crest passes. Small elements, slow travel — flash-safe.
  float rows = clamp(uCrowdWaveRows, 2.0, 8.0);
  vec3 col = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    float fk = float(k);
    if (fk >= rows) break;
    float rowY = 0.16 + fk * 0.1;                      // rows recede upward
    float scale = 1.0 - fk * 0.08;
    float n = floor(uv.x * 46.0 * scale);
    float h = hash21(vec2(n, fk * 3.0));
    // the wave: a traveling crest across x; hands rise with the crest
    float crest = sin(uv.x * 3.5 - t * uCrowdWaveSpeed * 2.0 - fk * 0.6);
    float lift = smoothstep(0.0, 1.0, crest) * (0.06 + 0.05 * h);
    float headY = rowY - lift;
    // head blob
    float d = length((uv - vec2((n + 0.5) / (46.0 * scale), headY)) / vec2(0.008, 0.011));
    float head = (1.0 - smoothstep(0.8, 1.3, d));
    // raised hand above the head when the crest is high
    float hand = (1.0 - smoothstep(0.006, 0.011, length(uv - vec2((n + 0.5) / (46.0 * scale), headY + 0.045 + lift * 1.4))));
    hand *= smoothstep(0.2, 0.9, crest);
    float depth = 0.35 + 0.65 * (1.0 - fk / rows);
    col += mix(getPaletteColor(0.15), getPaletteColor(0.75), 0.35 + 0.3 * h) * (head * 0.5 + hand * 0.9) * depth;
  }
  col *= uCrowdWaveIntensity;
  return col * uCrowdWaveOpacity;
}`,
  mainCall: `  if (uCrowdWaveEnabled > 0.5) color += crowdWave(effectUv, uTime);
`
},

  {
  id: 'gen-singalong',
  uniforms: `uniform float uSingalongEnabled;
uniform float uSingalongOpacity;
uniform float uSingalongBars;
uniform float uSingalongRate;
uniform float uSingalongIntensity;`,
  functions: `vec3 singalong(vec2 uv, float t) {
  // Karaoke lyric moment: giant word-blocks lighting in sequence with a
  // sweeping highlight bar, like a crowd singalong line. Brightness steps
  // are few per cycle (one block at a time) — flash-safe by construction.
  float bars = clamp(uSingalongBars, 2.0, 6.0);
  float rate = max(uSingalongRate, 0.05);
  float seq = mod(t * rate, bars);          // which block is active
  float activeIdx = floor(seq);
  float progress = fract(seq);             // sweep through the active block
  vec3 col = vec3(0.0);
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    if (fk >= bars) break;
    // block layout: a row of rounded slabs across the middle
    float w = 0.9 / bars;
    float bx = (fk + 0.5) * w - 0.45 + 0.05;
    vec2 q = vec2((uv.x - 0.5) * uAspect - bx, uv.y - 0.5);
    float inBar = step(abs(q.x), w * 0.38) * step(abs(q.y), 0.075);
    float isActive = (fk == activeIdx) ? 1.0 : 0.0;
    float lit = 0.18 + 0.72 * isActive * smoothstep(0.0, 0.25, progress);
    // sweeping highlight across the active block (the sung part)
    float sweep = smoothstep(q.x + w * 0.4, q.x + w * 0.4 - w * 0.8, (progress * 2.0 - 0.5) * 0.9 * w * 0.4);
    lit += isActive * 0.3 * sweep;
    col += mix(getPaletteColor(0.2), getPaletteColor(0.85), lit) * inBar;
  }
  // underline progress bar under the row
  float uy = uv.y - 0.36;
  float line = step(abs(uy), 0.006) * step(abs((uv.x - 0.5) * uAspect), 0.45);
  float fill = step((uv.x - 0.5) * uAspect + 0.45, 0.9 * ((activeIdx + progress) / bars));
  col += getPaletteColor(0.95) * line * fill * 0.8;
  col *= uSingalongIntensity;
  return col * uSingalongOpacity;
}`,
  mainCall: `  if (uSingalongEnabled > 0.5) color += singalong(effectUv, uTime);
`
},

  {
  id: 'gen-flame-wall',
  uniforms: `uniform float uFlameWallEnabled;
uniform float uFlameWallOpacity;
uniform float uFlameWallHeight;
uniform float uFlameWallTurbulence;
uniform float uFlameWallIntensity;`,
  functions: `vec3 flameWall(vec2 uv, float t) {
  // Wall of fire along the bottom: fbm flame tongues with a steady body heat
  // gradient. Flash safety: the fire reads through SHAPE (tongue silhouettes)
  // and color; fast flicker detail is capped at ~8% luma so red-flash and
  // luma-swing thresholds can't trip.
  float h = uFlameWallHeight;
  float turb = uFlameWallTurbulence;
  float n1 = fbm(vec2(uv.x * 4.0, t * 1.2 * turb));
  float n2 = fbm(vec2(uv.x * 9.0 + 3.0, t * 2.0 * turb));
  float top = h * (0.55 + 0.45 * n1) + 0.08 * n2 * h;
  float inFire = (1.0 - smoothstep(top - 0.06, top, uv.y));
  // hotter at the base, cooler at the tongue tips
  float heat = clamp(1.0 - uv.y / max(top, 0.001), 0.0, 1.0);
  heat = pow(heat, 0.6);
  // small fast flicker detail (<=8% luma swing)
  float flick = 0.92 + 0.08 * fbm(vec2(uv.x * 12.0, uv.y * 6.0 - t * 3.0 * turb));
  vec3 col = mix(getPaletteColor(0.05), getPaletteColor(0.55), heat);
  col = mix(col, vec3(1.0, 0.95, 0.75), heat * heat * 0.35); // white-hot base
  col *= inFire * flick * (0.9 + 0.1 * smoothstep(0.2, 0.9, uRms));
  // glow rising off the wall
  col += getPaletteColor(0.7) * exp(-max(uv.y - top, 0.0) * 8.0) * 0.25;
  col *= uFlameWallIntensity;
  return col * uFlameWallOpacity;
}`,
  mainCall: `  if (uFlameWallEnabled > 0.5) color += flameWall(effectUv, uTime);
`
},

  {
  id: 'gen-ember-storm',
  uniforms: `uniform float uEmberStormEnabled;
uniform float uEmberStormOpacity;
uniform float uEmberStormDensity;
uniform float uEmberStormSpeed;
uniform float uEmberStormIntensity;`,
  functions: `vec3 emberStorm(vec2 uv, float t) {
  // Swirling rising embers: stateless particles on hashed life phases with
  // turbulent curl. Small bright points — flash-safe by element size.
  float n = clamp(uEmberStormDensity, 16.0, 128.0);
  vec3 col = vec3(0.0);
  for (int k = 0; k < 128; k++) {
    float fk = float(k);
    if (fk >= n) break;
    float h1 = hash21(vec2(fk, 1.0));
    float h2 = hash21(vec2(fk, 2.0));
    float h3 = hash21(vec2(fk, 3.0));
    float life = fract(t * (0.15 + 0.25 * h2) * uEmberStormSpeed + h1);
    float x = h1 * 2.0 - 1.0 + sin(life * 6.28318 + h2 * 6.28318) * 0.12 * h3;
    float y = life * 1.3 - 0.15;
    vec2 d = (uv - vec2(0.5 + x * 0.5, y)) * vec2(uAspect, 1.0);
    float sz = 0.004 + 0.005 * h3;
    float spark = exp(-dot(d, d) / (sz * sz)) * (1.0 - life);
    float twinkle = 0.65 + 0.35 * sin(life * 40.0 + fk);
    col += mix(getPaletteColor(0.9), vec3(1.0, 0.8, 0.5), h3) * spark * twinkle;
  }
  col *= uEmberStormIntensity;
  return col * uEmberStormOpacity;
}`,
  mainCall: `  if (uEmberStormEnabled > 0.5) color += emberStorm(effectUv, uTime);
`
},

  {
  id: 'gen-fire-rain',
  uniforms: `uniform float uFireRainEnabled;
uniform float uFireRainOpacity;
uniform float uFireRainDensity;
uniform float uFireRainSpeed;
uniform float uFireRainIntensity;`,
  functions: `vec3 fireRain(vec2 uv, float t) {
  // Burning rain: falling ember heads with fiery tails streaking above.
  float n = clamp(uFireRainDensity, 16.0, 128.0);
  vec3 col = vec3(0.0);
  for (int k = 0; k < 128; k++) {
    float fk = float(k);
    if (fk >= n) break;
    float h1 = hash21(vec2(fk, 5.0));
    float h2 = hash21(vec2(fk, 7.0));
    float h3 = hash21(vec2(fk, 11.0));
    float x = (floor(h1 * 28.0) + 0.5) / 28.0 + sin(t * 0.5 + h3 * 6.0) * 0.006;
    float fall = fract(h2 + t * uFireRainSpeed * (0.6 + 0.6 * h3));
    float posy = 1.1 - fall * 1.3;
    vec2 d = (uv - vec2(x, posy)) * vec2(uAspect, 1.0);
    float head = 0.75 * exp(-dot(d, d) / (0.0022 + 0.0012 * h3)); // v3: still 4/s at v2 — dimmer, bigger, slower flux
    // tail streaks above the falling head
    float tail = exp(-max(d.y, 0.0) * 30.0) * exp(-d.x * d.x * 4000.0) * 0.35;
    col += mix(getPaletteColor(0.85), vec3(1.0, 0.85, 0.55), h3) * (head + tail);
  }
  col *= uFireRainIntensity;
  return col * uFireRainOpacity;
}`,
  mainCall: `  if (uFireRainEnabled > 0.5) color += fireRain(effectUv, uTime);
`
},

  {
  id: 'gen-ash-fall',
  uniforms: `uniform float uAshFallEnabled;
uniform float uAshFallOpacity;
uniform float uAshFallDensity;
uniform float uAshFallWind;
uniform float uAshFallIntensity;`,
  functions: `vec3 ashFall(vec2 uv, float t) {
  // Slow ash/snow fall for ballads: drifting grey flakes, wind sway, dim and
  // low-contrast by design.
  float n = clamp(uAshFallDensity, 16.0, 128.0);
  float wind = uAshFallWind;
  vec3 col = vec3(0.0);
  for (int k = 0; k < 128; k++) {
    float fk = float(k);
    if (fk >= n) break;
    float h1 = hash21(vec2(fk, 3.0));
    float h2 = hash21(vec2(fk, 6.0));
    float h3 = hash21(vec2(fk, 9.0));
    float fall = fract(h2 + t * (0.05 + 0.06 * h3));
    float x = h1 + sin(t * (0.3 + 0.4 * h3) + h1 * 6.0) * 0.04 + wind * fall * 0.3;
    float y = 1.05 - fall * 1.2;
    vec2 d = (uv - vec2(x, y)) * vec2(uAspect, 1.0);
    float sz = 0.003 + 0.004 * h3;
    float flake = exp(-dot(d, d) / (sz * sz)) * (0.35 + 0.4 * h3);
    col += mix(getPaletteColor(0.35), vec3(0.85), 0.5) * flake;
  }
  col *= uAshFallIntensity;
  return col * uAshFallOpacity;
}`,
  mainCall: `  if (uAshFallEnabled > 0.5) color += ashFall(effectUv, uTime);
`
},

  {
  id: 'gen-fog-bank',
  uniforms: `uniform float uFogBankEnabled;
uniform float uFogBankOpacity;
uniform float uFogBankLayers;
uniform float uFogBankSpeed;
uniform float uFogBankDensity;`,
  functions: `vec3 fogBank(vec2 uv, float t) {
  // Rolling fog layers at parallax depths, banks sitting lower for near
  // layers. Large area but slow-moving — flash-safe by change rate.
  float layers = clamp(uFogBankLayers, 2.0, 6.0);
  float speed = uFogBankSpeed;
  vec3 col = vec3(0.0);
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    if (fk >= layers) break;
    float depth = 1.0 - fk / layers;
    vec2 q = vec2(uv.x * (2.0 + fk) + fk * 13.0 + t * speed * (0.3 + 0.2 * fk),
                  uv.y * (2.0 - fk * 0.2));
    float f = fbm(q);
    float band = (1.0 - smoothstep(0.1, 0.75 - fk * 0.09, uv.y));
    float a = smoothstep(0.35, 0.75, f) * band * uFogBankDensity * (0.25 + 0.2 * depth);
    col += mix(getPaletteColor(0.45), getPaletteColor(0.7), f) * a;
  }
  col *= 0.5 * (0.9 + 0.1 * smoothstep(0.15, 0.85, uRms));
  return col * uFogBankOpacity;
}`,
  mainCall: `  if (uFogBankEnabled > 0.5) color += fogBank(effectUv, uTime);
`
},

  {
  id: 'gen-smoke-beams',
  uniforms: `uniform float uSmokeBeamsEnabled;
uniform float uSmokeBeamsOpacity;
uniform float uSmokeBeamsBeams;
uniform float uSmokeBeamsHaze;
uniform float uSmokeBeamsIntensity;`,
  functions: `vec3 smokeBeams(vec2 uv, float t) {
  // Volumetric light shafts falling through haze: beams fanning from above,
  // an fbm haze field breaking them up. Audio trims amplitude only.
  float beams = clamp(uSmokeBeamsBeams, 2.0, 12.0);
  float haze = 0.6 + 0.4 * fbm(vec2(uv.x * 2.0, uv.y * 2.5 - t * 0.15));
  haze *= uSmokeBeamsHaze;
  vec2 p = (uv - vec2(0.5, 1.6)) * vec2(uAspect, 1.0);
  float r = length(p);
  float a = atan(p.x, -p.y); // 0 = straight down from the pivot
  vec3 col = vec3(0.0);
  for (int k = 0; k < 12; k++) {
    float fk = float(k);
    if (fk >= beams) break;
    float offset = (fk / max(beams - 1.0, 1.0) - 0.5) * 1.1;
    float w = 0.03 + 0.02 * sin(fk * 2.3);
    float drift = 0.045 * sin(t * 0.35 + fk * 1.2); // slow sway
    float shaft = exp(-pow((a - offset - drift), 2.0) / (w * w)) * 0.7;
    col += getPaletteColor(fract(0.1 + fk / beams * 0.8)) * shaft;
    col += vec3(shaft * 0.25);
  }
  float aud = smoothstep(0.15, 0.85, uRms);
  col *= haze * exp(-r * 0.4) * (1.0 - 0.15 * aud) * uSmokeBeamsIntensity;
  return col * uSmokeBeamsOpacity;
}`,
  mainCall: `  if (uSmokeBeamsEnabled > 0.5) color += smokeBeams(effectUv, uTime);
`
},

  {
  id: 'gen-rain-storm',
  uniforms: `uniform float uRainStormEnabled;
uniform float uRainStormOpacity;
uniform float uRainStormDensity;
uniform float uRainStormWind;
uniform float uRainStormLightning;
uniform float uRainStormIntensity;`,
  functions: `vec3 rainStorm(vec2 uv, float t) {
  // Heavy rain with an occasional horizon lightning glow. Strike rate is
  // hard-capped by the cycle (default one pulse per ~1.25s, window 12%) and
  // the glow brightens only the upper sky band — flash-safe by rate/area.
  float n = clamp(uRainStormDensity, 16.0, 128.0);
  float wind = uRainStormWind;
  vec3 col = vec3(0.0);
  // rain: slanted streak lanes
  for (int k = 0; k < 128; k++) {
    float fk = float(k);
    if (fk >= n) break;
    float h1 = hash21(vec2(fk, 2.0));
    float h2 = hash21(vec2(fk, 4.0));
    float fall = fract(h2 + t * (1.2 + 0.8 * h1));
    float x = h1 + wind * 0.15 * (fall - 0.5);
    float y = 1.05 - fall * 1.3;
    vec2 d = uv - vec2(x, y);
    float streak = exp(-d.x * d.x * 22000.0) * exp(-abs(d.y - 0.02) * 28.0);
    col += mix(getPaletteColor(0.6), vec3(1.0), 0.35) * streak * 0.35;
  }
  // lightning: low-rate glow pulse in the sky band
  float strikeRate = 0.8; // pulses per second, fixed low
  float sw = fract(t * strikeRate);
  float pulse = smoothstep(0.0, 0.05, sw) * exp(-sw * 18.0);
  float sky = (1.0 - smoothstep(0.25, 0.75, uv.y)); // upper band
  col += getPaletteColor(0.8) * pulse * sky * uRainStormLightning * 0.35;
  col *= uRainStormIntensity;
  return col * uRainStormOpacity;
}`,
  mainCall: `  if (uRainStormEnabled > 0.5) color += rainStorm(effectUv, uTime);
`
},

  {
  id: 'gen-truss-lights',
  uniforms: `uniform float uTrussLightsEnabled;
uniform float uTrussLightsOpacity;
uniform float uTrussLightsTrusses;
uniform float uTrussLightsFixtures;
uniform float uTrussLightsIntensity;`,
  functions: `vec3 trussLights(vec2 uv, float t) {
  // Stage rigging: truss bars with an X-brace lattice along the top, fixtures
  // hanging from them, thin light cones falling into haze. Audio trims.
  float trusses = clamp(uTrussLightsTrusses, 1.0, 3.0);
  float fixtures = clamp(uTrussLightsFixtures, 4.0, 16.0);
  vec3 col = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    if (fk >= trusses) break;
    float trussY = 0.94 - fk * 0.06;
    // truss bar + diagonal bracing
    float bar = (1.0 - smoothstep(0.006, 0.012, abs(uv.y - trussY)));
    float brace = (1.0 - smoothstep(0.004, 0.008, abs(fract(uv.x * 14.0) - 0.5) - abs(uv.y - trussY) * 0.35));
    brace *= step(abs(uv.y - trussY), 0.03);
    col += mix(getPaletteColor(0.3), vec3(0.5), 0.4) * (bar * 0.35 + brace * 0.18);
    // fixtures and their downward cones
    for (int j = 0; j < 16; j++) {
      float fj = float(j);
      if (fj >= fixtures) break;
      float hx = (fj + 0.5) / fixtures;
      float x = (uv.x - hx) * uAspect;
      float dy = trussY - uv.y;
      // cone widens with depth
      float cone = (dy > 0.0) ? exp(-pow(x / (0.015 + dy * 0.06), 2.0)) * exp(-dy * 1.2) : 0.0;
      float lens = exp(-(pow(x / 0.006, 2.0) + pow((uv.y - (trussY + 0.012)) / 0.006, 2.0)));
      float band = uSpectrum[int(mod(fj * 4.0 + fk * 21.0, 64.0))] * 1.4;
      vec3 beamCol = getPaletteColor(fract(hx * 0.9 + t * 0.01 + fk * 0.3));
      col += beamCol * cone * (0.25 + 0.5 * band);
      col += vec3(lens * (0.4 + band * 0.4));
    }
  }
  float aud = smoothstep(0.15, 0.85, uRms);
  col *= (1.0 - 0.12 * aud) * uTrussLightsIntensity;
  return col * uTrussLightsOpacity;
}`,
  mainCall: `  if (uTrussLightsEnabled > 0.5) color += trussLights(effectUv, uTime);
`
},

  {
  id: 'gen-amp-stack',
  uniforms: `uniform float uAmpStackEnabled;
uniform float uAmpStackOpacity;
uniform float uAmpStackStacks;
uniform float uAmpStackGlow;
uniform float uAmpStackIntensity;`,
  functions: `vec3 ampStack(vec2 uv, float t) {
  // Amplifier wall silhouette: stacked cabinets with grille lines, backlit,
  // glowing power dots — the rock backline.
  float stacks = clamp(uAmpStackStacks, 2.0, 8.0);
  vec2 p = (uv - vec2(0.5, 0.3)) * vec2(uAspect, 1.0);
  // backlight pool behind the stacks, constant brightness
  float back = exp(-length(p * vec2(0.9, 1.4)) * 2.6);
  vec3 col = mix(getPaletteColor(0.85), getPaletteColor(0.55), uv.y) * back * 0.55;
  // cabinet wall: grid of stacked heads
  float cellW = 1.5 / stacks;
  float col1 = floor((p.x + 0.75) / cellW);
  float rows = floor((0.34 - p.y) / 0.14);
  vec2 cell = vec2(fract((p.x + 0.75) / cellW), fract((0.34 - p.y) / 0.14));
  float inCab = step(0.06, cell.x) * step(cell.x, 0.94) * step(0.1, cell.y) * step(cell.y, 0.92);
  inCab *= step(-0.36, p.y) * step(p.y, 0.34);
  // grille texture
  float grille = 0.85 + 0.15 * sin(cell.y * 90.0);
  vec3 cabCol = mix(vec3(0.03, 0.03, 0.04), getPaletteColor(0.15), 0.3) * grille;
  // power dots on each cabinet
  float dot = exp(-pow(length((cell - vec2(0.85, 0.2)) / vec2(0.03, 0.025)), 2.0));
  float glow = dot * (0.6 + 0.4 * sin(t * 2.0 + col1 * 2.0 + rows));
  vec3 stack = mix(cabCol, mix(getPaletteColor(0.9), vec3(1.0), 0.4), glow * uAmpStackGlow);
  col = mix(col, stack, inCab);
  // rim light on the stack edges from the backlight
  col += getPaletteColor(0.95) * inCab * back * 0.1;
  col *= uAmpStackIntensity;
  return col * uAmpStackOpacity;
}`,
  mainCall: `  if (uAmpStackEnabled > 0.5) color += ampStack(effectUv, uTime);
`
},

  {
  id: 'gen-color-wash',
  uniforms: `uniform float uColorWashEnabled;
uniform float uColorWashOpacity;
uniform float uColorWashHue;
uniform float uColorWashBreathe;
uniform float uColorWashIntensity;`,
  functions: `vec3 colorWash(vec2 uv, float t) {
  // Single-hue lighting wash: full-frame gradient in one palette hue with a
  // slow breathing cycle — the rock show's saturated color-look. Large area,
  // so breathing is slow (period >= 5s) and audio trims <=10%.
  float breathe = 0.35 + 0.25 * sin(t * uColorWashBreathe);
  vec3 hueCol = getPaletteColor(uColorWashHue);
  // radial gradient: bright center-bottom pool, darker edges
  vec2 p = (uv - vec2(0.5, 0.42)) * vec2(uAspect, 1.0);
  float pool = exp(-dot(p, p) * 2.2);
  float aud = smoothstep(0.15, 0.85, uRms);
  vec3 col = hueCol * mix(0.18, breathe, pool);
  // faint cloud texture so the wash isn't flat
  col *= 0.85 + 0.15 * fbm(uv * 2.5 + vec2(t * 0.02, 0.0));
  col *= (1.0 - 0.1 * aud) * uColorWashIntensity;
  return col * uColorWashOpacity;
}`,
  mainCall: `  if (uColorWashEnabled > 0.5) color += colorWash(effectUv, uTime);
`
},

  {
  id: 'gen-burning-skull',
  uniforms: `uniform float uBurningSkullEnabled;
uniform float uBurningSkullOpacity;
uniform float uBurningSkullScale;
uniform float uBurningSkullFire;
uniform float uBurningSkullIntensity;`,
  functions: `vec3 burningSkull(vec2 uv, float t) {
  // Metal staple: a skull silhouette engulfed in flame — cranium + jaw with
  // hollow sockets, fbm fire licking around it, ember glow in the eyes.
  vec2 p = (uv - vec2(0.5, 0.52)) * vec2(uAspect, 1.0) / max(uBurningSkullScale, 0.15);
  // skull body: cranium ellipse + jaw box
  float cranium = (1.0 - smoothstep(0.30, 0.33, length(p * vec2(1.0, 1.12))));
  float jaw = step(abs(p.x), 0.21) * step(-0.40, p.y) * step(p.y, -0.16);
  float skull = max(cranium, jaw);
  // hollow eye sockets
  float eyeL = (1.0 - smoothstep(0.055, 0.07, length(p - vec2(-0.12, 0.05))));
  float eyeR = (1.0 - smoothstep(0.055, 0.07, length(p - vec2(0.12, 0.05))));
  // nasal cavity + teeth gaps
  float nose = (1.0 - smoothstep(0.03, 0.045, length((p - vec2(0.0, -0.07)) * vec2(1.0, 1.5))));
  float teeth = step(abs(p.x), 0.19) * step(-0.24, p.y) * step(p.y, -0.16)
    * step(abs(mod(p.x * 30.0, 1.0) - 0.5), 0.35) * 0.6;
  float hollow = clamp(eyeL + eyeR + nose + teeth, 0.0, 1.0);
  skull = clamp(skull * (1.0 - hollow), 0.0, 1.0);
  // bone shading: top-lit
  vec3 bone = mix(getPaletteColor(0.72), vec3(0.95), clamp(0.4 - p.y, 0.0, 0.6));
  vec3 col = bone * skull;
  // ember glow in the sockets
  float ember = smoothstep(0.6, 1.0, 0.5 + 0.5 * sin(t * 3.0)) * hollow;
  col += mix(getPaletteColor(0.9), vec3(1.0, 0.6, 0.2), 0.5) * ember * (eyeL + eyeR) * 0.8;
  // fire licking around the silhouette (flame-wall style, capped flicker)
  float top = -0.33 + 0.10 * fbm(vec2(p.x * 5.0, t * 1.5)) - 0.06 * p.x * p.x * 4.0;
  float inFire = (1.0 - smoothstep(top, top + 0.08, p.y));
  inFire *= 1.0 - skull; // fire surrounds, skull blocks it
  float heat = clamp((p.y - top) * 3.0, 0.0, 1.0);
  float flick = 0.92 + 0.08 * fbm(vec2(p.x * 14.0, p.y * 8.0 - t * 3.5));
  col += mix(vec3(1.0, 0.9, 0.6), getPaletteColor(0.1), heat) * inFire * flick * uBurningSkullFire * 0.8;
  col *= uBurningSkullIntensity;
  return col * uBurningSkullOpacity;
}`,
  mainCall: `  if (uBurningSkullEnabled > 0.5) color += burningSkull(effectUv, uTime);
`
},

  {
  id: 'gen-lightning-storm',
  uniforms: `uniform float uLightningStormEnabled;
uniform float uLightningStormOpacity;
uniform float uLightningStormRate;
uniform float uLightningStormBolts;
uniform float uLightningStormIntensity;`,
  functions: `vec3 lightningStorm(vec2 uv, float t) {
  // Cloud-to-cloud barrage: fbm storm band on the horizon, forked bolts on
  // hashed strike paths, a low-rate sky glow. Strike rate is hard-clamped
  // <= 1.5/sec (below the 3/sec general-flash threshold by a wide margin)
  // and bolts are thin lines — flash-safe by rate/area.
  float rate = clamp(uLightningStormRate, 0.1, 1.5); // never above 1.5/s
  float bolts = clamp(uLightningStormBolts, 1.0, 6.0);
  float sw = fract(t * rate);
  float pulse = smoothstep(0.0, 0.04, sw) * exp(-sw * 14.0);
  float strikeId = floor(t * rate);
  vec3 col = vec3(0.0);
  // horizon storm band
  float band = (1.0 - smoothstep(0.35, 0.85, uv.y));
  float clouds = fbm(vec2(uv.x * 2.5 + strikeId * 0.37, uv.y * 4.0));
  col += mix(getPaletteColor(0.25), getPaletteColor(0.5), clouds) * band * (0.12 + 0.28 * pulse);
  // bolts: hashed zigzag paths down from the band
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    if (fk >= bolts) break;
    float h1 = hash21(vec2(strikeId, fk));
    float x0 = h1 * 1.4 - 0.7;
    // zigzag displacement along the fall
    float wob = (fbm(vec2(uv.y * 6.0, h1 * 40.0 + strikeId)) - 0.5) * 0.12 * (0.5 + 0.5 * fk / bolts);
    float d = abs((uv.x - 0.5) * uAspect - x0 - wob);
    float path = step(uv.y, 0.72) * step(0.12, uv.y);
    float bolt = exp(-d * d * 9000.0) * path * pulse;
    // fork: secondary branch for some strikes
    float fork = exp(-pow(((uv.x - 0.5) * uAspect - x0 - wob * 2.0 - 0.05), 2.0) * 9000.0)
      * path * step(uv.y, 0.45) * pulse * step(0.6, hash21(vec2(strikeId, fk + 7.0)));
    col += vec3(1.0) * (bolt + fork) * 0.9;
    col += getPaletteColor(0.8) * exp(-d * d * 300.0) * path * pulse * 0.25;
  }
  col *= uLightningStormIntensity;
  return col * uLightningStormOpacity;
}`,
  mainCall: `  if (uLightningStormEnabled > 0.5) color += lightningStorm(effectUv, uTime);
`
},
];

/** Returns the block for a given generator ID, or null if not found */
export const findGeneratorShaderBlock = (id: string): GeneratorShaderBlock | null =>
  GENERATOR_SHADER_BLOCKS.find(b => b.id === id) ?? null;

