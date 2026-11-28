import * as THREE from 'three';

/**
 * Relief (normal maps) worked out from a material's own colour map, as `relief()` in materials.ts
 * does, but after the club has opened instead of while it loads: on Berghain that was about two
 * thirds of a second of the start. Each material gets a flat normal map straight away, so its shader
 * is compiled with normal mapping once; the real relief is drawn into that same texture later, one
 * map at a time while the browser is idle, with the arithmetic in a worker so the first seconds of
 * walking stay smooth. The result is the same picture `relief()` gives.
 *
 * Use `reliefLater` where `relief` was called while building, and call `runReliefQueue` once the
 * club is open (app.ts does). A material whose normal map is handed on by cloning the texture should
 * keep calling `relief`: a clone would not see the late update.
 */

interface Job {
  source: CanvasImageSource;
  strength: number;
  size: number;
  normal: THREE.Texture;
}
const queue: Job[] = [];

export function reliefLater(material: THREE.MeshStandardMaterial, strength = 1, size = 512) {
  const map = material.map;
  const source = map?.image as HTMLCanvasElement | undefined;
  if (!map || !source || typeof source.getContext !== 'function') return;
  const flat = document.createElement('canvas');
  flat.width = flat.height = 4;
  const fc = flat.getContext('2d')!;
  fc.fillStyle = 'rgb(128,128,255)';
  fc.fillRect(0, 0, 4, 4);
  // a plain texture, so the canvas can later give way to the worker's pixels
  const normal = new THREE.Texture(flat as unknown as HTMLImageElement);
  normal.needsUpdate = true;
  normal.colorSpace = THREE.NoColorSpace;
  normal.wrapS = map.wrapS;
  normal.wrapT = map.wrapT;
  normal.repeat.copy(map.repeat);
  normal.offset.copy(map.offset);
  normal.anisotropy = map.anisotropy;
  material.normalMap = normal;
  material.normalScale = new THREE.Vector2(1, 1);
  material.needsUpdate = true;
  // the picture is kept here, so a material may drop its colour map afterwards (Flex's water does)
  queue.push({ source, strength, size, normal });
}

// The same steps as relief() in materials.ts: height from brightness, one 3x3 softening pass so
// narrow joints do not sparkle into black under many spotlights, then the slope as a normal.
const WORKER = `onmessage = (e) => {
  const { id, src, size, strength } = e.data;
  const n = size * size;
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = (src[i * 4] * 0.3 + src[i * 4 + 1] * 0.59 + src[i * 4 + 2] * 0.11) / 255;
  const w = (v) => (v + size) % size;
  const h = new Float32Array(n);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += raw[w(y + dy) * size + w(x + dx)];
      h[y * size + x] = s / 9;
    }
  }
  const d = new Uint8ClampedArray(n * 4);
  const k = strength * 2.2;
  for (let y = 0; y < size; y++) {
    const up = w(y + 1) * size;
    const dn = w(y - 1) * size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const dx = (h[row + w(x + 1)] - h[row + w(x - 1)]) * k;
      const dy = (h[up + x] - h[dn + x]) * k;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const o = (row + x) * 4;
      d[o] = (-dx * inv * 0.5 + 0.5) * 255;
      d[o + 1] = (dy * inv * 0.5 + 0.5) * 255;
      d[o + 2] = (inv * 0.5 + 0.5) * 255;
      d[o + 3] = 255;
    }
  }
  postMessage({ id, d }, [d.buffer]);
};`;

let worker: Worker | null = null;
const pending = new Map<number, (d: Uint8ClampedArray) => void>();
let nextId = 0;
function compute(src: Uint8ClampedArray, size: number, strength: number) {
  if (!worker) {
    worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })));
    worker.onmessage = (e) => {
      pending.get(e.data.id)?.(e.data.d);
      pending.delete(e.data.id);
    };
  }
  const id = nextId++;
  return new Promise<Uint8ClampedArray>((resolve) => {
    pending.set(id, resolve);
    worker!.postMessage({ id, src, size, strength }, [src.buffer]);
  });
}

/** The colour map read back at the relief's size: the one step that has to happen on the page. */
function pixels(source: CanvasImageSource, size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
}

/** Draw the queued relief maps, reading one colour map per idle moment. */
export function runReliefQueue() {
  const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 16));
  // materials that share a colour map at the same size and depth share its relief
  const made = new Map<CanvasImageSource, Map<string, Promise<ImageData>>>();
  // finished maps go up to the graphics card one a frame, so no frame carries several uploads
  const upload: (() => void)[] = [];
  let left = queue.length;
  const tick = () => {
    const f = upload.shift();
    if (f) {
      f();
      left--;
    }
    if (left > 0) requestAnimationFrame(tick);
  };
  if (left > 0) requestAnimationFrame(tick);
  const next = () => {
    const job = queue.shift();
    if (!job) return;
    let bySource = made.get(job.source);
    if (!bySource) made.set(job.source, (bySource = new Map()));
    const key = `${job.size}|${job.strength}`;
    let p = bySource.get(key);
    if (!p) {
      p = compute(pixels(job.source, job.size), job.size, job.strength).then((d) => new ImageData(d as unknown as ConstructorParameters<typeof ImageData>[0] & Uint8ClampedArray, job.size, job.size));
      bySource.set(key, p);
    }
    p.then((data) =>
      upload.push(() => {
        // the graphics card holds the flat map at its own size and a texture's storage cannot grow:
        // let it go, so the next frame makes it again at the relief's size
        job.normal.dispose();
        job.normal.image = data as unknown as HTMLImageElement;
        job.normal.needsUpdate = true;
      }),
    );
    idle(next, { timeout: 200 });
  };
  idle(next, { timeout: 200 });
}
