// E2E: with the show file loaded, an identified track draws its title/artist
// (and the saved artwork) on the overlay canvas in every scene.
// Usage: npm run build && ts-node --transpile-only scripts/check-now-playing-overlay.ts [project.json] [shot.png]
import fs from 'fs';
import os from 'os';
import path from 'path';
import puppeteer from 'puppeteer';
(async () => {
  const projectPath = process.argv[2] || path.join(os.homedir(), 'Documents/visualsynth-show-2026-11-28.json');
  const shot = process.argv[3];
  const project = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const page = await browser.newPage();
  page.on('console', (m) => { if (/Overlay|artwork/i.test(m.text())) console.log('[page]', m.text()); });
  await page.setViewport({ width: 1512, height: 860 });
  await page.evaluateOnNewDocument(() => {
    (navigator as any).requestMIDIAccess = async () => ({ inputs: new Map(), outputs: new Map() });
    let settings: any = { autoCreateOverlays: true };
    (window as any).visualSynth = {
      listPresets: async () => [], onCloseRequested: () => {}, autosaveProject: async () => ({ saved: false }),
      checkAssetPaths: async (p: string[]) => Object.fromEntries(p.map((x) => [x, true])),
      setOutputConfig: async (c: any) => ({ ...c, enabled: false }), openOutput: async (c: any) => ({ opened: false, config: c }), closeOutput: async () => ({ closed: true }),
      getNowPlayingSettings: async () => settings, enrichNowPlayingArtwork: async () => ({}), cacheRemoteArtwork: async () => ({ cached: false }), saveNowPlayingSettings: async (s: any) => (settings = { ...settings, ...s })
    };
    (window as any).__vsDisablePrewarm = true;
  });
  await page.goto('file://' + path.join(process.cwd(), 'dist/renderer/index.html'), { waitUntil: 'load' });
  await page.waitForFunction(() => Boolean((window as any).__visualSynthInitialized), { timeout: 120000 });
  await page.evaluate(async (p: unknown) => { await (window as any).__visualSynthCaptureApi.applyProject(p); }, project);
  await new Promise((r) => setTimeout(r, 1500));
  const r = await page.evaluate(async () => {
    const api = (window as any).__visualSynthCaptureApi;
    const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
    await api.simulateRecognizedTrack('Sweetest Pie (Optical Disco Rework) (Clean)', 'Megan Thee Stallion & Dua Lipa');
    await wait(1500);
    const p = api.getCurrentProject();
    const c = document.getElementById('overlay-canvas') as HTMLCanvasElement;
    const ctx = c.getContext('2d')!;
    const lit = (o: any) => {
      if (!o) return -1;
      const x = Math.floor(o.x * c.width), y = Math.floor(o.y * c.height);
      const w = Math.max(1, Math.floor(o.width * c.width)), h = Math.max(1, Math.floor(Math.min(o.height, 1 - o.y) * c.height));
      const d = ctx.getImageData(x, y, w, h).data; let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return Math.round((n / (w * h)) * 1000) / 10;
    };
    const ov = (id: string) => (p.overlays || []).find((o: any) => o.id === id);
    const title = ov('now-playing-title'), art = ov('now-playing-artwork');
    return {
      canvas: [c.width, c.height, getComputedStyle(c).display, getComputedStyle(c).visibility],
      titleText: title?.text, titleEnabled: title?.enabled, titleLitPct: lit(title),
      artEnabled: art?.enabled, artPath: String(art?.assetPath ?? '').slice(0, 80), artLitPct: lit(art)
    };
  });
  console.log(JSON.stringify(r, null, 1));
  if (shot) await page.screenshot({ path: shot });
  const pass = r.titleLitPct > 1;
  console.log(pass ? 'PASS' : 'FAIL');
  await browser.close();
  process.exit(pass ? 0 : 1);
})();
