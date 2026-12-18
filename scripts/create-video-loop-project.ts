// Build a project whose scenes are entirely looping videos: one Video Loop
// (gen-video-loop) scene per video file found in a directory (or passed
// explicitly). Videos are referenced by ABSOLUTE PATH and served through the
// vsasset:// scheme (see src/main/assetProtocol.ts) — a data-URL embed is not
// viable for multi-GB videos.
//
// Usage:
//   ts-node --transpile-only scripts/create-video-loop-project.ts [dirOrFiles...] [--out=<file>]
//   dirOrFiles defaults to ~/Documents/VisualSynthVideos; out defaults to
//   video-loops.project.json in the repo root.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DEFAULT_PROJECT } from '../src/shared/project';

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const outArg = args.find((a) => a.startsWith('--out='));
const inputs = args.filter((a) => !a.startsWith('--'));
const OUT = outArg ? outArg.slice(6) : path.join(ROOT, 'video-loops.project.json');
const targets = inputs.length
  ? inputs
  : [path.join(os.homedir(), 'Documents', 'VisualSynthVideos')];

const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogv']);
const collect = (target: string): string[] => {
  const stat = fs.statSync(target);
  if (stat.isFile()) return [target];
  return fs
    .readdirSync(target)
    .filter((f) => VIDEO_EXT.has(path.extname(f).toLowerCase()))
    .filter((f) => !f.startsWith('.'))
    .sort()
    .map((f) => path.join(target, f));
};

const files = targets.flatMap(collect);
if (files.length === 0) {
  console.error(`No video files found in: ${targets.join(', ')}`);
  process.exit(1);
}

const project = JSON.parse(JSON.stringify(DEFAULT_PROJECT));
project.name = `Video Loops (${files.length})`;
project.scenes = files.map((file, index) => {
  const base = path.basename(file).replace(/\.[^.]+$/, '');
  const sceneId = `video-loop-${String(index + 1).padStart(2, '0')}`;
  return {
    ...(project.scenes[0] as any),
    id: sceneId,
    scene_id: sceneId,
    name: `${String(index + 1).padStart(2, '0')}. ${base.slice(0, 60)}`,
    layers: [
      {
        id: 'gen-video-loop',
        generatorId: 'gen-video-loop',
        name: 'Video Loop',
        role: 'core',
        enabled: true,
        opacity: 1,
        blendMode: 'normal',
        transform: { x: 0, y: 0, scale: 1, rotation: 0 },
        assetId: `video-asset-${index + 1}`,
        params: { opacity: 1, fit: 0, audioReact: 0.3 }
      }
    ]
  };
});
project.assets = files.map((file, index) => ({
  id: `video-asset-${index + 1}`,
  name: path.basename(file),
  kind: 'video',
  path: file,
  tags: ['video-loop'],
  addedAt: new Date().toISOString(),
  options: { loop: true }
}));
project.activeSceneId = project.scenes[0].id;

fs.writeFileSync(OUT, JSON.stringify(project, null, 2));
console.log(`Wrote ${OUT}: ${project.scenes.length} video-loop scenes`);
project.scenes.forEach((s: any) => console.log(`  ${s.name}`));
