/**
 * Whether a ground's texture shows its tile: the autocorrelation of a high-passed luma region along x and along y at
 * every shift from `min` to `max` px. A repeating 512 px tile peaks near 1 at 512 (slop: the eye finds the repeat);
 * a scan whose cells are turned and shifted at random (graphics/grounds.ts 'texture') stays under 0.3 at every shift.
 * The high pass (the region minus its `blur` px box mean) takes out the light falloff and the vignette, which correlate
 * at every shift and say nothing about a repeat.
 *
 *   const { peak, at, axis } = periodPeak(luma, w, h);   // luma: one byte or float per px, row-major
 *   peak > PERIOD_MAX  -> the tile shows
 */
const PERIOD_MAX = 0.3;

function highPass(luma, w, h, r) {
  // (an integral image: each px's box mean in O(1))
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += luma[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const s = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
      out[y * w + x] = luma[y * w + x] - s / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/**
 * The highest normalised autocorrelation of the region at a shift of `min`-`max` px along x or y, with the shift and
 * axis it was found at. Shifts leave at least `overlap` px compared; `stride` samples every n-th row (x shifts) or
 * column (y shifts), and every n-th shift past `min`, to keep a 1080x1920 frame near a second.
 */
function periodPeak(luma, w, h, { min = 64, max = 1024, blur = 12, overlap = 256, stride = 2 } = {}) {
  if (luma.length < w * h) throw new Error(`periodPeak: ${luma.length} values for ${w}x${h}`);
  const a = highPass(luma, w, h, blur);
  let best = { peak: 0, at: 0, axis: "x" };
  for (const axis of ["x", "y"]) {
    const len = axis === "x" ? w : h, lines = axis === "x" ? h : w, top = Math.min(max, len - overlap);
    for (let s = min; s <= top; s += stride) {
      let ab = 0, aa = 0, bb = 0;
      for (let l = 0; l < lines; l += stride) {
        for (let i = 0; i + s < len; i++) {
          const p = axis === "x" ? a[l * w + i] : a[i * w + l], q = axis === "x" ? a[l * w + i + s] : a[(i + s) * w + l];
          ab += p * q; aa += p * p; bb += q * q;
        }
      }
      const r = aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
      if (r > best.peak) best = { peak: r, at: s, axis };
    }
  }
  return { ...best, peak: Math.round(best.peak * 1000) / 1000 };
}

module.exports = { periodPeak, PERIOD_MAX };
