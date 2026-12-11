import type * as THREE from 'three';

/**
 * The loading bar, and sending textures up before the first frame.
 *
 * A club is built on the visitor's device in stages. The engine lists the stages with what each one
 * costs, in milliseconds on a recent laptop at Balanced, and the bar gives every stage its share of
 * the whole: a stage that takes half the wait takes half the bar. Within a stage the bar glides most
 * of the way to the stage's end over the time it should take, as a CSS transition, which runs on the
 * compositor and so keeps moving while the stage keeps the page busy. The expected times stretch to
 * the device's pace, learnt from the stages already done. A venue can give its own costs
 * (`plan.loadCosts`), since the clubs differ.
 *
 * The numbers come from `tools/test/load.mjs`, which times a cold load stage by stage, and from
 * `window.__cwSteps` in the dev server.
 */
export type Stage = [name: string, ms: number];

export interface LoaderOptions {
  /** Every stage in order, with its cost in milliseconds. */
  stages: Stage[];
  /** The bar, scaled along x from its left edge. */
  bar: HTMLElement | null;
  /** Where the stage's words go. */
  label: HTMLElement | null;
  /** Where the percentage goes, if the page shows one. */
  pct?: HTMLElement | null;
  /** The element with role="progressbar", for aria-valuenow. */
  progress?: HTMLElement | null;
  /** The venue's name, for the warning about a stage missing from the table. */
  name: string;
  /** Under which window property the dev server lists the measured stages, e.g. '__bxSteps'. */
  devKey?: string;
  /**
   * The share of the bar the page's CSS creeps through while the script downloads, before this runs
   * (`cw-fetch` in style.css). 0 when the page has no such animation.
   */
  fetched?: number;
}

export interface Loader {
  /**
   * Start a stage: show its words and set the bar gliding through it. Resolves once the change is on
   * screen (two frames, or 120 ms in a hidden tab), so the stage's heavy work runs after it.
   * `text` is what the visitor reads, when that is not the stage's name (the venue's own words).
   */
  step(name: string, text?: string): Promise<void>;
  /** Fill the bar and show 100%. */
  done(): void;
  /** Back to the start, for a page that loads again. */
  reset(): void;
}

const frames = () =>
  new Promise<void>((resolve) => {
    const t = window.setTimeout(resolve, 120);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        window.clearTimeout(t);
        resolve();
      }),
    );
  });

export function createLoader(o: LoaderOptions): Loader {
  const { stages, bar, label, pct, progress } = o;
  const fetched = o.fetched ?? 0;
  const total = stages.reduce((t, s) => t + s[1], 0);
  const startOf: number[] = [];
  stages.reduce((t, s, i) => ((startOf[i] = t), t + s[1]), 0);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const at = (k: number) => fetched + (1 - fetched) * (k / total);

  let stepLog: [string, number][] = [];
  let stepAt = performance.now();
  let stageIdx = -1;
  // how much slower (or faster) this device is than the table, learnt from the stages done so far
  let spent = 0;
  let expected = 0;

  const show = (from: number, to: number, ms: number) => {
    if (pct) pct.textContent = `${Math.round(from * 100)}%`;
    progress?.setAttribute('aria-valuenow', String(Math.round(from * 100)));
    if (!bar) return;
    // jump to where this stage starts, then glide most of the way to where it ends over the time it
    // should take. The glide runs on the compositor, so it keeps moving while the stage keeps the page busy.
    bar.style.animation = 'none';
    bar.style.transition = 'none';
    bar.style.transform = `scaleX(${from})`;
    void bar.offsetWidth;
    if (!reduced && to > from) {
      bar.style.transition = `transform ${Math.round(ms)}ms cubic-bezier(0.25, 0.6, 0.4, 1)`;
      bar.style.transform = `scaleX(${from + (to - from) * 0.92})`;
    }
  };

  return {
    step(name, text = name) {
      const now = performance.now();
      if (stageIdx >= 0) {
        spent += now - stepAt;
        expected += stages[stageIdx][1];
        // in development: how long each stage really took, under its own name, to keep the table honest
        if (import.meta.env.DEV && o.devKey) {
          stepLog.push([stages[stageIdx][0], Math.round(now - stepAt)]);
          (window as unknown as Record<string, unknown>)[o.devKey] = stepLog;
        }
      }
      stepAt = now;
      const i = stages.findIndex((s) => s[0] === name);
      if (i < 0) console.warn(`${o.name}: no loading stage called "${name}"`);
      stageIdx = i < 0 ? stageIdx : i;
      if (label) label.textContent = text;
      if (stageIdx >= 0) {
        const pace = expected > 300 ? Math.min(6, Math.max(0.4, spent / expected)) : 1;
        show(at(startOf[stageIdx]), at(startOf[stageIdx] + stages[stageIdx][1]), stages[stageIdx][1] * pace);
      }
      return frames();
    },
    done() {
      if (bar) {
        bar.style.animation = 'none';
        bar.style.transition = 'transform 0.2s ease-out';
        bar.style.transform = 'scaleX(1)';
      }
      if (pct) pct.textContent = '100%';
      progress?.setAttribute('aria-valuenow', '100');
    },
    reset() {
      stageIdx = -1;
      stepAt = performance.now();
      if (import.meta.env.DEV) stepLog = [];
      show(0, 0, 0);
    },
  };
}

/**
 * Send every texture in the scene to the graphics chip before the first frame, a few at a time with a
 * frame between, instead of all of them inside the first frame drawn (a frozen frame of a third of a
 * second on a large model). `after` runs for each texture once it is up.
 */
export async function uploadTextures(renderer: THREE.WebGLRenderer, scene: THREE.Object3D, after?: (tex: THREE.Texture) => void, budget = 40) {
  const texs = new Set<THREE.Texture>();
  scene.traverse((obj) => {
    const mats = (obj as THREE.Mesh).material;
    if (!mats) return;
    for (const m of Array.isArray(mats) ? mats : [mats]) {
      for (const v of Object.values(m)) {
        const t = v as (THREE.Texture & { isRenderTargetTexture?: boolean }) | null;
        if (t?.isTexture && t.image && !t.isRenderTargetTexture) texs.add(t);
      }
    }
  });
  let t0 = performance.now();
  for (const t of texs) {
    renderer.initTexture(t);
    after?.(t);
    if (performance.now() - t0 > budget) {
      await new Promise((r) => requestAnimationFrame(r));
      t0 = performance.now();
    }
  }
}
