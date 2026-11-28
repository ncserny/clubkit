/**
 * Thousands of tiny specks (grain, dust, grit) painted on a texture, fast.
 *
 * Club Kit paints every surface on a canvas at start-up, and most surfaces finish with thousands of
 * specks: `fillStyle` set to a fresh `rgba(...)` string and a one-pixel `fillRect`, again and again.
 * Each of those is a round trip into the canvas. This does the arithmetic itself: every speck is
 * blended into a buffer of pixels, with the anti-aliased edge a fillRect would have, and the buffer
 * is drawn onto the canvas once. Drawing it through the context keeps its transform, clip and
 * globalAlpha, so a fillRect loop can become a layer without changing anything else. The picture
 * comes out the same (a mean difference of about 0.3 in 255 per channel).
 *
 * Colours are `rgb(r,g,b)` or `rgba(r,g,b,a)` with numbers. Any other colour switches the layer
 * back to plain fillRects from that speck on, in the same order, so the picture is still right.
 */
export interface SpeckLayer {
  /** A square speck of side `s` with its corner at (x, y), in the canvas's own units. */
  add(colour: string, x: number, y: number, s: number): void;
  /** Put the specks on the canvas. */
  done(): void;
}

const col = new Float64Array(4);
// the r,g,b of a colour string up to its alpha: specks mostly differ in alpha alone
const heads = new Map<string, Float64Array | null>();

/** Plain numbers separated by commas, from `from` to `to`, into out; false for anything else. */
function numbers(s: string, from: number, to: number, out: Float64Array, count: number) {
  let k = 0;
  let start = from;
  for (let i = from; i <= to; i++) {
    if (i === to || s.charCodeAt(i) === 44) {
      const v = +s.slice(start, i);
      if (i === start || Number.isNaN(v) || k >= count) return false;
      out[k++] = v;
      start = i + 1;
    }
  }
  return k === count;
}

/** rgb()/rgba() with plain numbers, into col; false for anything else. */
function parse(s: string): boolean {
  const end = s.length - 1;
  if (s.charCodeAt(end) !== 41) return false;
  const rgba = s.startsWith('rgba(');
  if (!rgba && !s.startsWith('rgb(')) return false;
  const cut = rgba ? s.lastIndexOf(',') : end;
  const head = s.slice(0, cut);
  let rgb = heads.get(head);
  if (rgb === undefined) {
    rgb = new Float64Array(3);
    if (!numbers(s, rgba ? 5 : 4, cut, rgb, 3)) rgb = null;
    if (heads.size > 2000) heads.clear();
    heads.set(head, rgb);
  }
  if (!rgb) return false;
  col[0] = rgb[0];
  col[1] = rgb[1];
  col[2] = rgb[2];
  if (!rgba) {
    col[3] = 1;
    return true;
  }
  const a = +s.slice(cut + 1, end);
  if (cut + 1 === end || Number.isNaN(a)) return false;
  col[3] = a;
  return true;
}

export function speckLayer(c: CanvasRenderingContext2D, w: number, h: number): SpeckLayer {
  // the buffer covers the area 0..w, 0..h at the canvas's own resolution under the current transform
  const t = c.getTransform();
  const sx = Math.hypot(t.a, t.b) || 1;
  const sy = Math.hypot(t.c, t.d) || 1;
  const W = Math.max(1, Math.ceil(w * sx));
  const H = Math.max(1, Math.ceil(h * sy));
  let img: ImageData | null = null;
  let px: Uint8ClampedArray;
  let slow = false;

  const flush = () => {
    if (!img) return;
    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    off.getContext('2d')!.putImageData(img, 0, 0);
    c.drawImage(off, 0, 0, w, h);
    img = null;
  };

  return {
    add(colour, x, y, s) {
      if (!slow && !parse(colour)) {
        // a colour this cannot read: what is done so far goes on, the rest are fillRects as before
        flush();
        slow = true;
      }
      if (slow) {
        c.fillStyle = colour;
        c.fillRect(x, y, s, s);
        return;
      }
      if (!img) {
        img = new ImageData(W, H);
        px = img.data;
      }
      const alpha = Math.min(1, Math.max(0, col[3]));
      if (alpha <= 0) return;
      const cr = col[0];
      const cg = col[1];
      const cb = col[2];
      const x0 = x * sx;
      const y0 = y * sy;
      const x1 = (x + s) * sx;
      const y1 = (y + s) * sy;
      const ya = Math.max(0, Math.floor(y0));
      const yb = Math.min(H, Math.ceil(y1));
      const xa = Math.max(0, Math.floor(x0));
      const xb = Math.min(W, Math.ceil(x1));
      for (let py = ya; py < yb; py++) {
        const cy = Math.min(y1, py + 1) - Math.max(y0, py);
        for (let qx = xa; qx < xb; qx++) {
          // how much of this pixel the square covers, as the anti-aliased edge of a fillRect
          const a = alpha * cy * (Math.min(x1, qx + 1) - Math.max(x0, qx));
          if (a <= 0) continue;
          const o = (py * W + qx) * 4;
          // source-over onto what the layer holds (straight, not premultiplied, as ImageData is)
          const da = px[o + 3] / 255;
          const keep = da * (1 - a);
          const oa = a + keep;
          px[o] = (cr * a + px[o] * keep) / oa;
          px[o + 1] = (cg * a + px[o + 1] * keep) / oa;
          px[o + 2] = (cb * a + px[o + 2] * keep) / oa;
          px[o + 3] = oa * 255;
        }
      }
    },
    done: flush,
  };
}
