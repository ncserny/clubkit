// The dancers on their own, frame by frame over a few beats, as one contact sheet per run.
// It opens tools/test/dance.html, freezes the beat and steps it, so two runs can be compared.
// env: BASE, OUT (dir), QUERY (extra query for dance.html, e.g. "n=8&side=1"), BEATS, PER_BEAT, FROM (first beat)
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5174/';
const OUT = process.env.OUT ?? 'out/dance';
const QUERY = process.env.QUERY ?? '';
const BEATS = Number(process.env.BEATS ?? 2);
const PER_BEAT = Number(process.env.PER_BEAT ?? 8);
const FROM = Number(process.env.FROM ?? 16);

export default async (page) => {
  mkdirSync(OUT, { recursive: true });
  await page.goto(`${BASE}tools/test/dance.html?still=1${QUERY ? `&${QUERY}` : ''}`);
  await page.waitFor(`!!window.__dance`, 60000);
  for (let f = 0; f < BEATS * PER_BEAT; f++) {
    const data = await page.eval(`(() => { __dance(${FROM + f / PER_BEAT}); return document.querySelector('canvas').toDataURL('image/jpeg', 0.92); })()`);
    writeFileSync(`${OUT}/f${String(f).padStart(2, '0')}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
  }
  const errs = page.console.filter((c) => c.type === 'exception' || c.type === 'error');
  if (errs.length) console.log('console errors:', JSON.stringify(errs.slice(0, 5)));
  console.log(`${BEATS * PER_BEAT} frames in ${OUT}`);
};
