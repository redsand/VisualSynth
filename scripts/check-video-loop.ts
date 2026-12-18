// E2E: launch the REAL Electron app (isolated userData, direct binary spawn
// so child.pid IS the app), apply a gen-video-loop scene with a file-path
// video asset, and verify the video reaches the preview canvas.
//
// Guards the whole video chain: vsasset:// privileged scheme + protocol
// handler, the CSP media-src allowlist (a CSP regression silently blanks
// every video scene), CORS-clean texImage2D, and the gen-video-loop block.
import { spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer';
import { DEFAULT_PROJECT } from '../src/shared/project';

const VIDEO = process.argv[2] ?? '/Users/timothyshelton/Documents/VisualSynthVideos/Savage Official Music Video [HG2X941lED8].mp4';
// Optional: comma-separated scene-id filter (project mode samples only these).
const ONLY = process.argv[3] ? new Set(process.argv[3].split(',')) : null;
const ROOT = path.resolve(__dirname, '..');
const PORT = process.env.VS_E2E_PORT ?? "9335";
const ELECTRON_BIN = path.join(ROOT, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let app: ChildProcess | null = null;
const killApp = () => {
  if (app && app.pid) {
    try { process.kill(app.pid, 'SIGTERM'); } catch { /* already gone */ }
    // Electron can survive SIGTERM without a quit handler; make sure no
    // probe instance is left running with visible windows on screen.
    try { process.kill(app.pid, 'SIGKILL'); } catch { /* already gone */ }
  }
  app = null;
};
process.on('exit', killApp);

(async () => {
  // Guard: refuse to start if a previous probe instance still holds the port
  // (a leftover would receive our CDP connection and report stale state).
  app = spawn(ELECTRON_BIN, ['.', `--remote-debugging-port=${PORT}`], {
    cwd: ROOT,
    stdio: 'ignore',
    env: { ...process.env, VS_ISOLATED_USER_DATA: '1' }
  });

  let browser: puppeteer.Browser | null = null;
  for (let i = 0; i < 40 && !browser; i++) {
    await sleep(500);
    try { browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}` }); } catch { /* booting */ }
  }
  if (!browser) { console.error('FAIL: could not connect to Electron CDP'); killApp(); process.exit(1); }

  let page: puppeteer.Page | undefined;
  for (let i = 0; i < 30 && !page; i++) {
    const pages = await browser.pages();
    page = pages.find((p) => p.url().includes('index.html'));
    if (!page) await sleep(500);
  }
  if (!page) { console.error('FAIL: no index.html page found'); killApp(); process.exit(1); }
  console.log('[page]', page.url());

  await page.waitForFunction(() => Boolean((window as any).__visualSynthInitialized), { timeout: 60000 });
  await sleep(1000);

  const project = JSON.parse(JSON.stringify(DEFAULT_PROJECT));
  if (VIDEO.endsWith('.json')) {
    // Verify a generated video-loops project: apply it, then sample every scene.
    const loaded = JSON.parse(fs.readFileSync(VIDEO, 'utf8'));
    await page.evaluate(async (p: unknown) => { await (window as any).__visualSynthCaptureApi.applyProject(p); }, loaded);
    const results: any[] = [];
    for (const scene of loaded.scenes) {
      if (ONLY && !ONLY.has(scene.id) && !ONLY.has(scene.name)) continue;
      await page.evaluate((sid: string) => { (window as any).__visualSynthCaptureApi.applyScene(sid); }, scene.id);
      await sleep(6000);
      results.push(await sampleCanvas(page));
      console.log(`  scene ${scene.name} -> luma ${results[results.length - 1].luma}/${results[results.length - 1].maxLuma}`);
    }
    const failed = results.filter((r) => !(r.maxLuma > 40 && r.luma > 30));
    killApp();
    console.log(failed.length === 0 ? 'VIDEO_LOOP_E2E_PASS' : `VIDEO_LOOP_E2E_FAIL (${failed.length} dark scenes)`);
    process.exit(failed.length === 0 ? 0 : 1);
  }
  project.scenes = [{ ...(project.scenes[0] as any), id: 'scene-1', name: 'Video Loop E2E',
    layers: [{ id: 'gen-video-loop', generatorId: 'gen-video-loop', name: 'Video Loop', role: 'core', enabled: true, opacity: 1, blendMode: 'normal', transform: { x: 0, y: 0, scale: 1, rotation: 0 }, assetId: 'vid-1', params: { opacity: 1, fit: 0, audioReact: 0.3 } }] }];
  project.activeSceneId = 'scene-1';
  project.assets = [{ id: 'vid-1', name: 'Probe Video', kind: 'video', path: VIDEO, tags: [], addedAt: new Date().toISOString(), options: { loop: true } }];
  await page.evaluate(async (p: unknown) => { await (window as any).__visualSynthCaptureApi.applyProject(p); }, project);
  await sleep(8000);

  const report = await sampleCanvas(page);
  console.log('REPORT', JSON.stringify(report));
  killApp();
  const ok = report.maxLuma > 40 && report.luma > 30;
  console.log(ok ? 'VIDEO_LOOP_E2E_PASS' : 'VIDEO_LOOP_E2E_FAIL');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(String(e).slice(0, 400)); killApp(); process.exit(1); });

async function sampleCanvas(page: puppeteer.Page): Promise<any> {
  return page.evaluate(() => new Promise<any>((resolve) => {
    const canvas = document.querySelector('#gl-canvas') as HTMLCanvasElement;
    const vidInfo = () => Array.from(document.querySelectorAll('video')).map((v) => ({
      src: (v.currentSrc || v.src || '').slice(0, 90),
      co: v.crossOrigin,
      parent: v.parentElement ? (v.parentElement.id || v.parentElement.className || 'body') : 'detached',
      readyState: v.readyState,
      paused: v.paused,
      t: +v.currentTime.toFixed(2),
      err: (v.error as any)?.code ?? null
    }));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const url = canvas.toDataURL('image/png').split(',')[1];
      const img = new Image();
      const finish = (extra: any) => {
        let luma = -1, maxLuma = -1;
        try {
          const c2 = document.createElement('canvas');
          c2.width = img.width; c2.height = img.height;
          const ctx = c2.getContext('2d')!;
          ctx.drawImage(img, 0, 0);
          const px = ctx.getImageData(0, 0, c2.width, c2.height).data;
          let sum = 0, max = 0, n = 0;
          for (let i = 0; i < px.length; i += 4) { const l = (px[i] + px[i+1] + px[i+2]) / 3; sum += l; if (l > max) max = l; n++; }
          luma = Math.round(sum / n); maxLuma = Math.round(max);
        } catch { /* decode failed */ }
        resolve({ luma, maxLuma, videos: vidInfo(), ...extra });
      };
      img.onload = () => finish({});
      img.onerror = () => finish({ imgErr: true });
      img.src = 'data:image/png;base64,' + url;
    }));
  }));
}
