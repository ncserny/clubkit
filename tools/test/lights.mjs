// The light show of a room, beat by beat: goes to a viewpoint and saves a frame every so many
// beats on a frozen clock, with no audio, so that two runs can be compared and a whole phrase
// of eight bars (the draw-in at its end, the hit as the next starts) can be looked at.
// env: BASE, VENUE, VIEW (viewpoint id), DETAIL, OUT (dir), BEATS (how many), PER_BEAT (frames a beat), BPM
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5174/';
const VENUE = process.env.VENUE ?? 'berghain';
const VIEW = process.env.VIEW ?? 'main';
const DETAIL = process.env.DETAIL ?? 'balanced';
const OUT = process.env.OUT ?? 'out/lights';
const BEATS = Number(process.env.BEATS ?? 36);
const PER_BEAT = Number(process.env.PER_BEAT ?? 1);
const BPM = Number(process.env.BPM ?? 134);

const inject = `(() => {
  let now = 0; let q = [];
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.__step = (n = 1, ms = 1000 / 60) => { for (let i = 0; i < n; i++) { now += ms; const cbs = q; q = []; for (const cb of cbs) cb(now); } return now; };
  window.AudioContext = function () { throw new Error('audio disabled for capture'); };
  let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
})();`;

export default async (page) => {
  mkdirSync(OUT, { recursive: true });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: inject });
  await page.goto(`${BASE}${VENUE}/?detail=${DETAIL}&ui=0`);
  await page.waitFor(`document.documentElement.dataset.cwState === 'ready'`, 600000);
  await page.waitFor(`!!window.__club`, 20000);
  await page.eval(`__step(1)`);
  const view = await page.eval(`__club.plan.viewpoints.findIndex((v) => v.id === ${JSON.stringify(VIEW)})`);
  if (view < 0) throw new Error(`no viewpoint "${VIEW}" in ${VENUE}`);
  // fly there and let the flight end
  await page.eval(`(() => { __club.go(${view}); __step(80, 50); })()`);
  const ms = 60000 / BPM / PER_BEAT;
  for (let f = 0; f < BEATS * PER_BEAT; f++) {
    // a frame is drawn a tenth of a beat after each step, in a few short steps so that the lights' motors keep up
    const data = await page.eval(`(() => { __step(6, ${ms / 6}); return document.querySelector('canvas').toDataURL('image/jpeg', 0.9); })()`);
    writeFileSync(`${OUT}/f${String(f).padStart(3, '0')}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
  }
  const errs = page.console.filter((c) => c.type === 'exception' || c.type === 'error');
  if (errs.length) console.log('console errors:', JSON.stringify(errs.slice(0, 5)));
  console.log(`${BEATS * PER_BEAT} frames in ${OUT}`);
};
