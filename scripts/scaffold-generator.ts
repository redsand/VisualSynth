// Scaffold a new gen-* generator: inserts a compiling skeleton into the three
// required files (shader block, library entries, parameter registry) at stable
// anchors. Refuses to write if any anchor is missing or the id already exists.
//
// Usage:
//   ./node_modules/.bin/ts-node --transpile-only scripts/scaffold-generator.ts \
//     --id gen-laser-fan --name "Laser Fan" --params speed=0.1-3-1,intensity=0-1-0.8
//   --dry-run to preview without writing.
//   --invisible to register with visible:false (hidden from the UI picker).
//   --supports-asset / --input-required for asset-driven generators.
//
// Params syntax: key=min-max-default (all floats). Opacity (0-1, default 1)
// is always added automatically.
import * as fs from 'fs';
import * as path from 'path';

interface CliArgs {
  id: string;
  name: string;
  params: string[];
  dryRun: boolean;
  invisible: boolean;
  supportsAsset: boolean;
  inputRequired: boolean;
}

function parseArgs(): CliArgs | null {
  const argv = process.argv.slice(2);
  const get = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const id = get('--id') ?? '';
  const name = get('--name') ?? '';
  const params = get('--params') ? get('--params')!.split(',') : [];
  if (!/^gen-[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) {
    console.error(`--id must look like gen-laser-fan (kebab-case, gen- prefix); got "${id}"`);
    return null;
  }
  if (!name.trim()) {
    console.error('--name is required (display name, e.g. "Laser Fan")');
    return null;
  }
  return {
    id,
    name: name.trim(),
    params,
    dryRun: argv.includes('--dry-run'),
    invisible: argv.includes('--invisible'),
    supportsAsset: argv.includes('--supports-asset'),
    inputRequired: argv.includes('--input-required')
  };
}

interface ParamSpec { id: string; name: string; min: number; max: number; default: number }

function parseParams(raw: string[]): ParamSpec[] {
  const specs: ParamSpec[] = [];
  for (const item of raw) {
    const [id, range] = item.split('=');
    if (!id) throw new Error(`Bad param "${item}"`);
    let min = 0, max = 1, def = 0.5;
    if (range) {
      const parts = range.split('-');
      if (parts.length !== 3) throw new Error(`Bad range in "${item}" — expected key=min-max-default`);
      [min, max, def] = parts.map(Number);
    }
    specs.push({ id, name: id.replace(/-/g, ' ').replace(/(^|\s)\w/g, (c) => c.toUpperCase()), min, max, default: def });
  }
  return specs;
}

const pascal = (kebab: string) => kebab.split('-').map((s) => s[0].toUpperCase() + s.slice(1)).join('');
const lowerCamel = (kebab: string) => { const p = pascal(kebab); return p[0].toLowerCase() + p.slice(1); };

function replaceOnce(source: string, anchor: string, replacement: string, file: string): string {
  const count = source.split(anchor).length - 1;
  if (count !== 1) {
    throw new Error(`Anchor not found exactly once in ${file} (${count} matches) — refusing to write. Update this script's anchors.`);
  }
  return source.replace(anchor, replacement);
}

// Regex variant for anchors that must key on "the last entry so far" (which
// changes with every insertion): match the terminator, not the entry.
function replaceOnceRegex(source: string, pattern: RegExp, replacement: string, file: string): string {
  const occurrences = source.match(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g'));
  if (!occurrences || occurrences.length !== 1) {
    throw new Error(`Anchor not found exactly once in ${file} (${occurrences?.length ?? 0} matches) — refusing to write. Update this script's anchors.`);
  }
  return source.replace(pattern, replacement);
}

function main() {
  const args = parseArgs();
  if (!args) process.exit(1);
  const specs = parseParams(args.params);
  const root = path.resolve(__dirname, '..');
  const blockFile = path.join(root, 'src/shared/generatorShaderBlocks.ts');
  const libFile = path.join(root, 'src/shared/generatorLibrary.ts');
  const registryFile = path.join(root, 'src/shared/parameterRegistry.ts');

  const prefix = pascal(args.id.replace(/^gen-/, '')); // laser-fan -> LaserFan
  const typeId = args.id.replace(/^gen-/, '');         // laser-fan
  const entryFn = lowerCamel(typeId);                   // laserFan

  // --- 1. Shader block -----------------------------------------------------
  const blockSrc = fs.readFileSync(blockFile, 'utf8');
  if (blockSrc.includes(`id: '${args.id}'`)) { console.error(`${args.id} already has a shader block`); process.exit(1); }
  const uniforms = [
    `uniform float u${prefix}Enabled;`,
    `uniform float u${prefix}Opacity;`,
    ...specs.map((p) => `uniform float u${prefix}${pascal(p.id)};`)
  ].join('\n');
  const paramLines = specs.map((p) =>
    `// param ${p.id}: read uniform u${prefix}${pascal(p.id)} (${p.min}..${p.default}..${p.max})`).join('\n  ');
  const functions = `vec3 ${entryFn}(vec2 uv, float t) {
  // TODO: implement. Palette via getPaletteColor(x in 0..1). Audio vocabulary:
  // uRms, uPeak, uSpectrum[64] (band averages), uTrailSpectrum[64]; in main()
  // scope only: low / mid / high. Helpers: hash21, fbm, applyBlendMode.
  vec2 centered = uv - 0.5;
  float audio = uRms; // audio-reactive gain
  vec3 col = getPaletteColor(0.5);
  col *= 0.7 + audio * 0.3;
  ${paramLines || '// no extra params'}
  return col * u${prefix}Opacity; // opacity always applied last
}`;
  const blockText = `{
  id: '${args.id}',
  uniforms: \`${uniforms}\`,
  functions: \`${functions}\`,
  mainCall: \`  if (u${prefix}Enabled > 0.5) color += ${entryFn}(effectUv, uTime);
\`
},`;
  // The last existing block already ends with a trailing comma, so the new
  // block must NOT be preceded by another one (that would create an array
  // elision — an undefined entry that breaks every registry test).
  let nextBlock = replaceOnce(
    blockSrc,
    '];\n\n/** Returns the block for a given generator ID, or null if not found */',
    `\n  ${blockText}\n];\n\n/** Returns the block for a given generator ID, or null if not found */`,
    'generatorShaderBlocks.ts'
  );

  // --- 2. Library (union + GENERATORS array) --------------------------------
  // All anchors key on stable terminators (interface/const that follow the
  // arrays), never on "the last entry", so repeated runs keep working.
  const libSrc = fs.readFileSync(libFile, 'utf8');
  if (libSrc.includes(`'${args.id}'`)) { console.error(`${args.id} already referenced in generatorLibrary.ts`); process.exit(1); }
  // Union: "...  | 'gen-last'\n  | 'gen-last-2';\n\nexport interface GeneratorEntry"
  let nextLib = replaceOnceRegex(
    libSrc,
    /(  \| '[a-z0-9-]+')(;\n\nexport interface GeneratorEntry)/,
    `$1\n  | '${args.id}'$2`,
    'generatorLibrary.ts (union)'
  );
  const entryFlags = [
    args.invisible ? 'visible: false' : null,
    args.supportsAsset ? 'supportsAsset: true' : null,
    args.inputRequired ? 'inputRequired: true' : null
  ].filter(Boolean).join(', ');
  const arrayEntry = `{ id: '${args.id}', name: 'Generator: ${args.name}'${entryFlags ? `, ${entryFlags}` : ''} }`;
  nextLib = replaceOnce(
    nextLib,
    '\n];\n\nexport const isVisibleGeneratorEntry',
    `,\n  ${arrayEntry}\n];\n\nexport const isVisibleGeneratorEntry`,
    'generatorLibrary.ts (GENERATORS array)'
  );

  // --- 3. Parameter registry (3 anchors) ------------------------------------
  const regSrc = fs.readFileSync(registryFile, 'utf8');
  const typeKey = typeId; // LayerTypeDef id, e.g. 'laser-fan'
  if (regSrc.includes(`'${args.id}'`) || regSrc.includes(`id: '${typeKey}',`)) {
    console.error(`${args.id} or type id '${typeKey}' already referenced in parameterRegistry.ts`);
    process.exit(1);
  }
  const paramDefs = [
    `{ id: 'opacity', name: 'Opacity', type: 'number', min: 0, max: 1, default: 1, modulatable: true, midiMappable: true }`,
    ...specs.map((p) => `{ id: '${p.id}', name: '${p.name}', type: 'number', min: ${p.min}, max: ${p.max}, default: ${p.default}, modulatable: true, midiMappable: true }`)
  ].join(',\n      ');
  const typeDef = `{
    id: '${typeKey}',
    name: '${args.name}',
    description: 'TODO',
    sinceVersion: '2.0.0',
    params: [
      ${paramDefs}
    ]
  }`;
  let nextReg = replaceOnce(
    regSrc,
    '  }\n];\n\n/**\n * Get layer type definition by ID',
    `  },\n  ${typeDef}\n];\n\n/**\n * Get layer type definition by ID`,
    'parameterRegistry.ts (PARAMETER_REGISTRY)'
  );
  nextReg = replaceOnce(
    nextReg,
    '\n  };\n\n  const type = idMapping[layerId] || layerId;',
    `\n    '${args.id}': '${typeKey}',\n  };\n\n  const type = idMapping[layerId] || layerId;`,
    'parameterRegistry.ts (idMapping)'
  );
  // reverseMapping's last entry has no trailing comma, so the insertion adds it.
  nextReg = replaceOnce(
    nextReg,
    '\n  };\n\n  const layerId = reverseMapping[layerType] || `layer-${layerType}`;',
    `,\n    '${typeKey}': '${args.id}'\n  };\n\n  const layerId = reverseMapping[layerType] || \`layer-\${layerType}\`;`,
    'parameterRegistry.ts (reverseMapping)'
  );

  // --- Write ---------------------------------------------------------------
  const edits: [string, string][] = [
    ['src/shared/generatorShaderBlocks.ts', nextBlock],
    ['src/shared/generatorLibrary.ts', nextLib],
    ['src/shared/parameterRegistry.ts', nextReg]
  ];
  if (args.dryRun) {
    console.log(`DRY RUN — would insert ${args.id} (prefix u${prefix}, entry ${entryFn}()) into:`);
    edits.forEach(([f]) => console.log('  ', f));
    console.log('\nSkeleton functions GLSL:\n' + functions);
    return;
  }
  edits.forEach(([file, content]) => fs.writeFileSync(path.join(root, file), content, 'utf8'));
  console.log(`Scaffolded ${args.id} into 3 files. Next steps:`);
  console.log(`  1. Implement the GLSL body (entry ${entryFn}(vec2 uv, float t)) in generatorShaderBlocks.ts`);
  console.log(`  2. Fill description in parameterRegistry.ts type '${typeKey}'`);
  console.log(`  3. Add a param-mapping test in tests/newGenerators.test.ts (assert u${prefix}Enabled / u${prefix}Opacity resolve)`);
  console.log('  4. Gates: ./node_modules/.bin/vitest run tests/generatorShaderBlocks.test.ts tests/genUniformResolver.test.ts');
  console.log('  5. Gates: npm run build && ./node_modules/.bin/ts-node --transpile-only scripts/check-generators-compile.ts');
}

try {
  main();
} catch (e) {
  console.error(String(e));
  process.exit(1);
}
