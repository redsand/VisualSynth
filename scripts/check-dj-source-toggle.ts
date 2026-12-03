// E2E: the transport "Serato / Mic" button for back-to-back sets. Mic = stop
// reading Serato (no song, no tempo from it) and identify from the microphone;
// Serato = take the loaded track again at once. The choice is saved.
// Usage: npm run build && ts-node --transpile-only scripts/check-dj-source-toggle.ts
import path from 'path';
import puppeteer from 'puppeteer';
(async () => {
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    const w = window as any;
    w.__serato = 0; w.__saved = [];
    let settings: any = { enabled: true, freeShazamFirst: true };
    (navigator as any).requestMIDIAccess = async () => ({ inputs: new Map(), outputs: new Map() });
    w.visualSynth = {
      listPresets: async () => [], onCloseRequested: () => {}, autosaveProject: async () => ({ saved: false }),
      checkAssetPaths: async (p: string[]) => Object.fromEntries(p.map((x) => [x, true])),
      setOutputConfig: async (c: any) => ({ ...c, enabled: false }), openOutput: async (c: any) => ({ opened: false, config: c }),
      closeOutput: async () => ({ closed: true }), getSessionId: async () => 'e2e',
      writeSessionLog: (e: unknown) => { (w.__logs ??= []).push(e); },
      getNowPlayingSettings: async () => settings,
      saveNowPlayingSettings: async (s: any) => { settings = { ...settings, ...s }; w.__saved.push(s.djSoftwareEnabled); return settings; },
      readSeratoNowPlaying: async () => { w.__serato++; return { matched: true, live: true, title: 'My Track', artist: 'Me', provider: 'Serato', bpm: 128 }; },
      identifyNowPlaying: async () => { w.__identify = (w.__identify ?? 0) + 1; return { matched: false }; },
      enrichNowPlayingArtwork: async () => ({}), cacheRemoteArtwork: async () => null, extractEmbeddedArtwork: async () => null
    };
    w.__vsDisablePrewarm = true;
  });
  await page.goto('file://' + path.join(process.cwd(), 'dist/renderer/index.html'), { waitUntil: 'load' });
  await page.waitForFunction(() => Boolean((window as any).__visualSynthInitialized), { timeout: 120000 });
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const state = () => page.evaluate(() => {
    const w = window as any;
    const ev = (n: string) => (w.__logs as any[]).filter((e) => e.event === n);
    return {
      button: document.getElementById('transport-dj-source')?.textContent,
      bpmState: document.getElementById('transport-bpm-state')?.textContent,
      serato: w.__serato, saved: [...w.__saved],
      tracks: ev('song.serato_track').length, toMic: ev('song.source_microphone').map((e) => e.data.reason),
      toggles: ev('song.dj_source_toggled').map((e) => e.data.djSoftware)
    };
  });
  await wait(4000);
  const a = await state();
  await page.click('#transport-dj-source');
  await wait(1000);
  const b = await state();
  await wait(4000);
  const c = await state();
  await page.click('#transport-dj-source');
  await wait(2000);
  const d = await state();
  for (const [k, v] of Object.entries({ start: a, mic: b, micLater: c, back: d })) console.log(k, JSON.stringify(v));
  const checks: [string, boolean][] = [
    ['starts on Serato, track + tempo taken', a.button === 'Serato' && a.tracks === 1 && a.bpmState === 'Serato'],
    ['Mic: button, saved, released to microphone', b.button === 'Mic' && b.saved.at(-1) === false && b.toMic.includes('dj-software-off') && b.bpmState !== 'Serato'],
    ['Mic: Serato no longer read', c.serato === b.serato && c.tracks === 1],
    ['back to Serato: same track taken again at once', d.button === 'Serato' && d.saved.at(-1) === true && d.tracks === 2 && d.bpmState === 'Serato'],
    ['toggles logged', JSON.stringify(d.toggles) === '[false,true]']
  ];
  for (const [n, ok] of checks) console.log(ok ? 'ok  ' : 'FAIL', n);
  const pass = checks.every(([, ok]) => ok);
  console.log(pass ? 'PASS' : 'FAIL');
  await browser.close();
  process.exit(pass ? 0 : 1);
})();
