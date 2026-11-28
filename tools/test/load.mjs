/**
 * How long a venue takes to open on a first visit, stage by stage.
 *
 * Starts a fresh headless Chrome (an empty profile each run, so nothing is
 * cached), opens the venue and times every change of the loading label, the
 * moment the club is ready and every frame the page could not draw. It needs
 * no development hooks, so it measures the production build as well as the dev
 * server. Unlike the other scripts here it draws with the graphics card, since
 * the point is real timings.
 *
 *   npm run build && npx vite preview                (in another terminal)
 *   node tools/test/load.mjs berghain                three cold loads at Balanced
 *   node tools/test/load.mjs mos --runs 5 --detail ultra
 *   node tools/test/load.mjs flex --slow             CPU slowed 4x, phone screen, Lite
 *   node tools/test/load.mjs berghain --profile      (dev server) the slowest functions
 *
 * BASE is the server (default http://localhost:4173/, vite preview). CHROME is
 * the browser to start (default: Google Chrome on a Mac).
 */
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const TOURS = {
  berghain: { path: 'berghain/', prefix: 'cw' },
  mos: { path: 'mos/', prefix: 'cw' },
  flex: { path: 'flex/', prefix: 'cw' },
};

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const tour = TOURS[args[0]];
if (!tour) {
  console.error(`Which venue? ${Object.keys(TOURS).join(', ')}`);
  process.exit(1);
}
const slow = args.includes('--slow');
// --profile: also sample the main thread and list the functions that took longest (use the dev server, whose code is not minified)
const profiling = args.includes('--profile');
const runs = Number(opt('runs', 3));
const detail = opt('detail', slow ? 'lite' : 'balanced');
const BASE = (process.env.BASE || 'http://localhost:4173/').replace(/\/$/, '');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9336;
const [W, H] = slow ? [390, 844] : [1280, 800];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const P = tour.prefix;

// runs in the page before anything else: label changes, the ready moment, frame gaps
const probe = `(() => {
  const m = (window.__tl = { stages: [], gaps: [], ready: 0 });
  let last = performance.now();
  const f = () => { const n = performance.now(); if (n - last > 50) m.gaps.push([Math.round(last), Math.round(n - last)]); last = n; requestAnimationFrame(f); };
  requestAnimationFrame(f);
  // interactive: the page is parsed and its module scripts have not run yet
  document.addEventListener('readystatechange', () => {
    if (document.readyState !== 'interactive') return;
    new MutationObserver(() => {
      if (!m.ready && document.documentElement.dataset.${P}State === 'ready') m.ready = performance.now();
    }).observe(document.documentElement, { attributes: true });
    const el = document.getElementById('${P}-load-label');
    if (!el) return;
    let prev = el.textContent;
    m.stages.push([prev, performance.now()]);
    new MutationObserver(() => {
      if (el.textContent !== prev) { prev = el.textContent; m.stages.push([prev, performance.now()]); }
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });
})();`;

async function once() {
  const dir = await mkdtemp(path.join(tmpdir(), 'tour-load-'));
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, `--window-size=${W},${H}`, '--hide-scrollbars', '--mute-audio', '--no-first-run', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });
  try {
    let wsUrl;
    for (let i = 0; i < 50 && !wsUrl; i++) {
      try { wsUrl = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page')?.webSocketDebuggerUrl; } catch { /* not up yet */ }
      if (!wsUrl) await sleep(200);
    }
    if (!wsUrl) throw new Error('Chrome did not start');
    const ws = new WebSocket(wsUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0;
    const waiting = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { const [res, rej] = waiting.get(m.id); waiting.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } };
    const cdp = (method, params = {}) => new Promise((res, rej) => { waiting.set(++id, [res, rej]); ws.send(JSON.stringify({ id, method, params })); });
    const evaluate = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await cdp('Page.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: slow ? 3 : 1, mobile: slow });
    if (slow) await cdp('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: probe });
    if (profiling) {
      await cdp('Profiler.enable');
      await cdp('Profiler.setSamplingInterval', { interval: 250 });
      await cdp('Profiler.start');
    }
    await cdp('Page.navigate', { url: `${BASE}/${tour.path}?ui=0&detail=${detail}` });
    for (let i = 0; i < 600; i++) {
      await sleep(250);
      if (await evaluate('!!(window.__tl && window.__tl.ready)').catch(() => false)) break;
    }
    // two seconds of the open model, to catch a first-frame freeze after the loader goes
    await sleep(2000);
    const m = await evaluate('window.__tl');
    if (!m?.ready) {
      const state = await evaluate(`document.documentElement.dataset.${P}State`).catch((e) => e.message);
      throw new Error(`the venue did not open (state ${state}): ${JSON.stringify(m)}`);
    }
    if (profiling) {
      const { profile: prof } = await cdp('Profiler.stop');
      const self = new Map();
      const dt = prof.timeDeltas;
      const byId = new Map(prof.nodes.map((n) => [n.id, n]));
      prof.samples.forEach((sid, i) => {
        const f = byId.get(sid).callFrame;
        const key = `${f.functionName || '(anonymous)'}  ${f.url.replace(/^.*\/src\//, 'src/').replace(/\?.*$/, '')}:${f.lineNumber + 1}`;
        self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0) / 1000);
      });
      console.log('  self time, top 30:');
      for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(`    ${String(Math.round(v)).padStart(6)} ms  ${k}`);
    }
    const stages = m.stages.map(([label, t], i) => [label, Math.round((m.stages[i + 1]?.[1] ?? m.ready) - t)]);
    const before = m.gaps.filter(([t]) => t < m.ready);
    const after = m.gaps.filter(([t]) => t >= m.ready);
    return {
      ready: Math.round(m.ready),
      freeze: Math.max(0, ...before.map((g) => g[1])),
      after: Math.max(0, ...after.map((g) => g[1])),
      stages,
    };
  } finally {
    chrome.kill();
    await sleep(400);
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const results = [];
for (let i = 0; i < runs; i++) {
  const r = await once();
  results.push(r);
  console.log(`run ${i + 1}: ready ${(r.ready / 1000).toFixed(2)} s, longest freeze while loading ${r.freeze} ms, after ${r.after} ms`);
}
const med = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
console.log(`\n${args[0]} at ${detail}${slow ? ', CPU 4x slower, phone screen' : ''}: median of ${runs}`);
console.log(`  ready            ${(med(results.map((r) => r.ready)) / 1000).toFixed(2)} s`);
console.log(`  longest freeze   ${med(results.map((r) => r.freeze))} ms while loading, ${med(results.map((r) => r.after))} ms in the first 2 s after`);
const labels = results[0].stages.map((s) => s[0]);
for (const label of labels) {
  const ms = results.map((r) => r.stages.find((s) => s[0] === label)?.[1]).filter((x) => x !== undefined);
  console.log(`  ${String(med(ms)).padStart(6)} ms  ${label}`);
}
