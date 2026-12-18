import { describe, expect, it } from 'vitest';
import { GENERATOR_SHADER_BLOCKS, findGeneratorShaderBlock } from '../src/shared/generatorShaderBlocks';
import { GENERATORS } from '../src/shared/generatorLibrary';

describe('GeneratorShaderBlocks registry', () => {
  it('has an entry for every GeneratorId in GENERATORS array', () => {
    const generatorIds = new Set(GENERATORS.map(g => g.id));
    const blockIds = new Set(GENERATOR_SHADER_BLOCKS.map(b => b.id));

    // Find missing generators
    const missing = [...generatorIds].filter(id => !blockIds.has(id));

    if (missing.length > 0) {
      console.warn('Missing generator shader blocks for:', missing);
    }

    expect(missing.length).toBe(0);
  });

  // Inverse of the test above: a block whose id is not in GENERATORS can never
  // be activated (resolveGeneratorId refuses unknown ids), so it is dead code
  // that still bloats every compiled shader that requests it.
  it('has a GENERATORS entry for every shader block id (no dead blocks)', () => {
    const generatorIds = new Set(GENERATORS.map(g => g.id));
    const dead = GENERATOR_SHADER_BLOCKS.map(b => b.id).filter(id => !generatorIds.has(id));
    expect(dead, `Shader blocks with no GENERATORS entry: ${dead.join(', ')}`).toEqual([]);
  });

  // A block that declares an Opacity uniform but whose id resolves to no
  // registry type (or a type without an opacity param) gets ONLY its Enabled
  // flag uploaded — Opacity stays at the GL default 0 and the generator
  // renders pure black in every project (radar-hud and wormhole-core shipped
  // this way; found 2026-12-03).
  it('every block with an Opacity uniform has a registry type with an opacity param', async () => {
    const { getLayerType } = await import('../src/shared/parameterRegistry');
    for (const block of GENERATOR_SHADER_BLOCKS) {
      // Known stubs (return vec3(0.0) placeholder bodies) are skipped: they
      // have no activation path (their quick-adds create base layers), and
      // implementing them as real shaders is tracked wave work. Everything
      // else that declares Opacity MUST resolve — radar-hud and wormhole-core
      // shipped black for this reason (found 2026-12-03).
      if (block.functions.includes('return vec3(0.0); }')) continue;
      if (!/uniform float u\w+Opacity;/.test(block.uniforms)) continue;
      const type = getLayerType(block.id);
      expect(type, `${block.id} declares an Opacity uniform but has no registry type — resolver skips params, opacity stays 0, generator renders black`).toBeTruthy();
      expect(type?.params.some(p => p.id === 'opacity'), `${block.id} registry type lacks an opacity param`).toBe(true);
    }
  });

  it('every block has a mainCall', () => {
    for (const block of GENERATOR_SHADER_BLOCKS) {
      expect(block.mainCall, `Block ${block.id} has mainCall`).toBeTruthy();

      // Functions are optional (some generators like spectrum don't need them)
      // If functions exist, they should contain a function definition. vec2 is
      // included because some blocks ship UV-warp helpers (e.g. vortexWarp)
      // alongside their color-generating mainCall.
      if (block.functions) {
        expect(block.functions).toMatch(/(vec3|vec2|float|void)\s+\w+\(/);
      }

      // Main call should gate on the enabled uniform and modify color — either
      // additively (color +=) or via a blend-mode assignment
      // (color = applyBlendMode(color, ...)), as asset-backed blocks do.
      expect(block.mainCall).toContain('if (u');
      expect(block.mainCall).toContain('Enabled > 0.5');
      expect(block.mainCall).toMatch(/color\s*(\+?=)/);
    }
  });

  it('every uniforms block that is non-empty declares at least one uXxxEnabled uniform', () => {
    // Some blocks (e.g. gen-strobe) have empty uniforms because their uniforms
    // are declared globally in the preamble. Only check blocks with non-empty uniforms.
    for (const block of GENERATOR_SHADER_BLOCKS) {
      if (!block.uniforms.trim()) continue;
      const enabledMatches = block.uniforms.match(/uniform float u\w+Enabled;/g);
      expect(enabledMatches, `Block ${block.id} has at least one enabled uniform`).toBeTruthy();
      expect(enabledMatches!.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('every mainCall references the enabled uniform', () => {
    for (const block of GENERATOR_SHADER_BLOCKS) {
      // Check mainCall references the enabled uniform
      expect(block.mainCall).toMatch(/if \(u\w+Enabled > 0\.5\)/);

      // If block has functions, check that mainCall uses them (directly or indirectly)
      if (block.functions) {
        const allFuncs = [...block.functions.matchAll(/(?:vec3|float|void)\s+(\w+)\(/g)].map(m => m[1]);
        if (allFuncs.length > 0) {
          // The mainCall must invoke the block's entry-point function. A block may
          // declare helper functions first (e.g. gen-raymarch-terrain defines
          // `terrainHeight` before `raymarchTerrain`, and gen-hillshade defines
          // `terrainElev` before `hillshade`); the entry point is the function the
          // mainCall calls, and the helper is called internally by it. So check
          // that the mainCall calls ANY of the block's functions, not just the
          // first one. (The function might also be reached through a wrapper like
          // samplePlasma/plasmaColor.)
          const isCalledDirectly = allFuncs.some((fn) => block.mainCall.includes(`${fn}(`));
          const isCalledIndirectly = block.mainCall.includes('samplePlasma(') || block.mainCall.includes('plasmaColor');
          expect(isCalledDirectly || isCalledIndirectly, `Block ${block.id} mainCall does not call any of its functions: ${allFuncs.join(', ')}`).toBe(true);
        }
      }
    }
  });

  it('findGeneratorShaderBlock returns null for unknown id', () => {
    expect(findGeneratorShaderBlock('non-existent-generator')).toBeNull();
  });

  it('findGeneratorShaderBlock returns correct block for known id', () => {
    const block = GENERATOR_SHADER_BLOCKS[0];
    if (block) {
      const found = findGeneratorShaderBlock(block.id);
      expect(found).toBeTruthy();
      expect(found?.id).toBe(block.id);
      expect(found?.uniforms).toBe(block.uniforms);
      expect(found?.functions).toBe(block.functions);
      expect(found?.mainCall).toBe(block.mainCall);
    }
  });
});
