/**
 * Motion read off a clip's own frames, in plain JS (nothing to install): pyramidal Lucas-Kanade point tracking
 * (Bouguet's), Shi-Tomasi corners, a RANSAC homography, a flat surface's four corners tracked through a clip
 * (planeTrack), a point followed through it (trackBox), a turning camera solved from it (nodalSolve), a coarse dense flow to carry a matte from frame to frame (denseFlow) and the
 * picture's motion through a whole clip (flowField). Images are
 * { w, h, d: Float32Array } of grey 0..1.
 */

/** Half size, each pixel the mean of its 2x2. */
function down(im) {
  const w = Math.max(1, im.w >> 1), h = Math.max(1, im.h >> 1), d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.min(im.w - 1, 2 * x), y0 = Math.min(im.h - 1, 2 * y), x1 = Math.min(im.w - 1, x0 + 1), y1 = Math.min(im.h - 1, y0 + 1);
    d[y * w + x] = (im.d[y0 * im.w + x0] + im.d[y0 * im.w + x1] + im.d[y1 * im.w + x0] + im.d[y1 * im.w + x1]) / 4;
  }
  return { w, h, d };
}

/** Central-difference gradients. */
function grads(im) {
  const { w, h, d } = im, gx = new Float32Array(w * h), gy = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    gx[i] = (d[y * w + Math.min(w - 1, x + 1)] - d[y * w + Math.max(0, x - 1)]) / 2;
    gy[i] = (d[Math.min(h - 1, y + 1) * w + x] - d[Math.max(0, y - 1) * w + x]) / 2;
  }
  return { gx, gy };
}

/** A pyramid of `levels` (finest first), each level with its gradients. */
function pyramid(im, levels = 3) {
  const out = [{ ...im, ...grads(im) }];
  for (let l = 1; l < levels && out[l - 1].w >= 32 && out[l - 1].h >= 32; l++) { const s = down(out[l - 1]); out.push({ ...s, ...grads(s) }); }
  return out;
}

/** Bilinear sample of a w x h array at (x, y), clamped to the edge. */
function at(a, w, h, x, y) {
  x = Math.min(w - 1.001, Math.max(0, x)); y = Math.min(h - 1.001, Math.max(0, y));
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0;
  return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy;
}

/**
 * Each point of `pts` ([[x, y]], finest-level px) tracked from pyramid A to pyramid B: [{ p: [x, y], ok }]. A point
 * fails where its window has no texture (a flat sky, a blank wall) or it leaves the frame.
 */
function lk(A, B, pts, { half = 6, iters = 12 } = {}) {
  const top = Math.min(A.length, B.length) - 1;
  return pts.map(([px, py]) => {
    let gx = 0, gy = 0, ok = true;
    for (let L = top; L >= 0; L--) {
      const a = A[L], b = B[L], s = 2 ** L, x = px / s, y = py / s;
      let g11 = 0, g12 = 0, g22 = 0;
      const win = [];
      for (let dy = -half; dy <= half; dy++) for (let dx = -half; dx <= half; dx++) {
        const ix = at(a.gx, a.w, a.h, x + dx, y + dy), iy = at(a.gy, a.w, a.h, x + dx, y + dy);
        g11 += ix * ix; g12 += ix * iy; g22 += iy * iy;
        win.push(dx, dy, ix, iy, at(a.d, a.w, a.h, x + dx, y + dy));
      }
      const det = g11 * g22 - g12 * g12, n = (2 * half + 1) ** 2;
      // (the smaller eigenvalue per pixel: under it the window is a flat patch or a straight edge)
      const minEig = (g11 + g22) / 2 - Math.sqrt(((g11 - g22) / 2) ** 2 + g12 * g12);
      if (minEig / n < 1e-6 || Math.abs(det) < 1e-12) { ok = false; break; }
      let vx = 0, vy = 0;
      for (let k = 0; k < iters; k++) {
        let b1 = 0, b2 = 0;
        for (let j = 0; j < win.length; j += 5) {
          const e = win[j + 4] - at(b.d, b.w, b.h, x + win[j] + gx + vx, y + win[j + 1] + gy + vy);
          b1 += e * win[j + 2]; b2 += e * win[j + 3];
        }
        const ex = (g22 * b1 - g12 * b2) / det, ey = (g11 * b2 - g12 * b1) / det;
        vx += ex; vy += ey;
        if (ex * ex + ey * ey < 1e-4) break;
      }
      if (L > 0) { gx = 2 * (gx + vx); gy = 2 * (gy + vy); } else { gx += vx; gy += vy; }
    }
    const p = [px + gx, py + gy];
    if (!(Number.isFinite(p[0]) && Number.isFinite(p[1])) || p[0] < 0 || p[1] < 0 || p[0] > A[0].w - 1 || p[1] > A[0].h - 1) ok = false;
    return { p, ok };
  });
}

/** Is (x, y) inside the polygon? */
function inPoly([x, y], poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Up to `max` Shi-Tomasi corners of a pyramid's finest level inside `poly` (or anywhere), at least `gap` px apart, strongest first. */
function corners(P, poly = null, { max = 200, gap = 7 } = {}) {
  const { w, h, gx, gy } = P[0], r = 2, cand = [];
  let top = 0;
  for (let y = r + 2; y < h - r - 2; y += 2) for (let x = r + 2; x < w - r - 2; x += 2) {
    if (poly && !inPoly([x, y], poly)) continue;
    let a = 0, b = 0, c = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const i = (y + dy) * w + x + dx; a += gx[i] * gx[i]; b += gx[i] * gy[i]; c += gy[i] * gy[i]; }
    const e = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b);
    if (e > top) top = e;
    cand.push([e, x, y]);
  }
  cand.sort((p, q) => q[0] - p[0]);
  const out = [], cell = new Map(), key = (x, y) => `${Math.floor(x / gap)},${Math.floor(y / gap)}`;
  for (const [e, x, y] of cand) {
    if (e < 0.02 * top || e < 1e-5 || out.length >= max) break;
    const cx = Math.floor(x / gap), cy = Math.floor(y / gap);
    let near = false;
    for (let j = -1; j <= 1 && !near; j++) for (let i = -1; i <= 1 && !near; i++) for (const [qx, qy] of cell.get(`${cx + i},${cy + j}`) || []) if ((qx - x) ** 2 + (qy - y) ** 2 < gap * gap) { near = true; break; }
    if (near) continue;
    out.push([x, y]);
    (cell.get(key(x, y)) || cell.set(key(x, y), []).get(key(x, y))).push([x, y]);
  }
  return out;
}

/** Solves the n x n system M v = r (partial pivoting); null when singular. */
function solve(M, r) {
  const n = r.length, A = M.map((row, i) => [...row, r[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let q = c + 1; q < n; q++) if (Math.abs(A[q][c]) > Math.abs(A[p][c])) p = q;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let q = 0; q < n; q++) {
      if (q === c) continue;
      const k = A[q][c] / A[c][c];
      for (let j = c; j <= n; j++) A[q][j] -= k * A[c][j];
    }
  }
  return A.map((row, i) => row[n] / row[i]);
}

/** Where homography H (9 numbers, row-major) takes (x, y). */
const apply = (H, [x, y]) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };

/** The least-squares homography taking `a` onto `b` (4 points or more; Hartley-normalised); null when degenerate. */
function fitHomography(a, b) {
  const norm = (pts) => {
    const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const md = pts.reduce((s, p) => s + Math.hypot(p[0] - mx, p[1] - my), 0) / pts.length || 1, k = Math.SQRT2 / md;
    return { k, mx, my, p: pts.map(([x, y]) => [(x - mx) * k, (y - my) * k]) };
  };
  const A = norm(a), B = norm(b), M = Array.from({ length: 8 }, () => new Array(8).fill(0)), r = new Array(8).fill(0);
  for (let i = 0; i < a.length; i++) {
    const [x, y] = A.p[i], [u, v] = B.p[i];
    for (const [row, rhs] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]]) {
      for (let j = 0; j < 8; j++) { r[j] += row[j] * rhs; for (let k = 0; k < 8; k++) M[j][k] += row[j] * row[k]; }
    }
  }
  const h = solve(M, r);
  if (!h) return null;
  // H = Tb^-1 Hn Ta
  const Hn = [...h, 1], Ta = [A.k, 0, -A.k * A.mx, 0, A.k, -A.k * A.my, 0, 0, 1], Tbi = [1 / B.k, 0, B.mx, 0, 1 / B.k, B.my, 0, 0, 1];
  const mul = (P, Q) => Array.from({ length: 9 }, (_, i) => P[(i / 3 | 0) * 3] * Q[i % 3] + P[(i / 3 | 0) * 3 + 1] * Q[3 + (i % 3)] + P[(i / 3 | 0) * 3 + 2] * Q[6 + (i % 3)]);
  const H = mul(Tbi, mul(Hn, Ta));
  return H.every(Number.isFinite) && Math.abs(H[8]) > 1e-12 ? H.map((v) => v / H[8]) : null;
}

/** A seeded generator (deterministic: the same clip tracks the same way every run). */
const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

/** RANSAC over point pairs: { H, inliers } (the inliers' indices), or null with fewer than 4 pairs or no model. */
function ransac(a, b, { iters = 300, tol = 1.5, seed = 7 } = {}) {
  if (a.length < 4) return null;
  const rand = rng(seed);
  let best = [];
  const inl = (H) => a.reduce((s, p, i) => { const q = apply(H, p); if (Math.hypot(q[0] - b[i][0], q[1] - b[i][1]) < tol) s.push(i); return s; }, []);
  for (let k = 0; k < iters; k++) {
    const pick = new Set();
    while (pick.size < 4) pick.add(Math.floor(rand() * a.length));
    const ix = [...pick], H = fitHomography(ix.map((i) => a[i]), ix.map((i) => b[i]));
    if (!H) continue;
    const s = inl(H);
    if (s.length > best.length) best = s;
    if (best.length > 0.9 * a.length) break;
  }
  if (best.length < 4) return null;
  const H = fitHomography(best.map((i) => a[i]), best.map((i) => b[i]));
  return H ? { H, inliers: inl(H) } : null;
}

/** A quad's area (shoelace) and whether it is convex with its corners in one turning order. */
function quadShape(q) {
  let area = 0, sign = 0, convex = true;
  for (let i = 0; i < 4; i++) {
    const [x0, y0] = q[i], [x1, y1] = q[(i + 1) % 4], [x2, y2] = q[(i + 2) % 4];
    area += x0 * y1 - x1 * y0;
    const cr = (x1 - x0) * (y2 - y1) - (y1 - y0) * (x2 - x1), s = Math.sign(cr);
    if (s && sign && s !== sign) convex = false;
    if (s) sign = s;
  }
  return { area: Math.abs(area) / 2, convex };
}

/** The quad pulled toward its centre by `k` of itself (corners on a surface's rim track its border's other side badly). */
const shrink = (q, k) => { const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4; return q.map(([x, y]) => [cx + (x - cx) * (1 - k), cy + (y - cy) * (1 - k)]); };

// A pose holds when the surface's region, warped onto the frame, matches it at under MIN_NCC (normalised
// cross-correlation), or the surface folds or jumps in size by more than MAX_GROW in a frame: then the last good pose is
// held, and the next frame is tracked from it. Corner points seed the pose when MIN_INLIERS of them agree.
const MIN_INLIERS = 8, MIN_SHARE = 0.4, MAX_GROW = 1.6, MIN_NCC = 0.8;
/** How far past its corners a surface's region reaches: its rim (a screen's bezel, a sign's frame) holds a blank face. */
const RIM = 0.05;

const mul3 = (P, Q) => Array.from({ length: 9 }, (_, i) => P[(i / 3 | 0) * 3] * Q[i % 3] + P[(i / 3 | 0) * 3 + 1] * Q[3 + (i % 3)] + P[(i / 3 | 0) * 3 + 2] * Q[6 + (i % 3)]);

/**
 * The homography taking the region `poly` of pyramid A (level-0 px) onto pyramid B, refined from `H0` by Gauss-Newton
 * on the pixels themselves (Lucas-Kanade for a plane: the region's edges hold it where its face is blank), coarse to
 * fine, a residual's bias removed and large residuals (a reflection crossing, a hand) weighed down. { H, ncc }, or null.
 */
function alignPlane(A, B, poly, H0, { iters = 20 } = {}) {
  const cx = poly.reduce((t, p) => t + p[0], 0) / poly.length, cy = poly.reduce((t, p) => t + p[1], 0) / poly.length;
  const sc = poly.reduce((t, p) => t + Math.hypot(p[0] - cx, p[1] - cy), 0) / poly.length || 1;
  const N = [1 / sc, 0, -cx / sc, 0, 1 / sc, -cy / sc, 0, 0, 1], Ni = [sc, 0, cx, 0, sc, cy, 0, 0, 1];
  let Hn = mul3(N, mul3(H0, Ni));
  Hn = Hn.map((v) => v / Hn[8]);
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const x0 = Math.max(0, Math.min(...xs)), x1 = Math.min(A[0].w - 1, Math.max(...xs)), y0 = Math.max(0, Math.min(...ys)), y1 = Math.min(A[0].h - 1, Math.max(...ys));
  const g0 = Math.max(1, Math.round(Math.sqrt((x1 - x0) * (y1 - y0)) / 110));
  const top = Math.min(A.length, B.length) - 1;
  let ncc = 0;
  for (let L = top; L >= 0; L--) {
    const a = A[L], b = B[L], k = 2 ** L, g = g0 * Math.max(1, k >> 1), S = [];
    for (let y = y0; y <= y1; y += g) for (let x = x0; x <= x1; x += g) if (inPoly([x, y], poly)) S.push((x - cx) / sc, (y - cy) / sc, at(a.d, a.w, a.h, x / k, y / k));
    if (S.length < 3 * 24) return null;
    const n = S.length / 3;
    for (let it = 0; it < iters; it++) {
      const JTJ = Array.from({ length: 8 }, () => new Array(8).fill(0)), JTr = new Array(8).fill(0), rs = new Float32Array(n), Js = new Float32Array(n * 8);
      let mean = 0;
      for (let i = 0; i < n; i++) {
        const xn = S[3 * i], yn = S[3 * i + 1], w = Hn[6] * xn + Hn[7] * yn + 1;
        const u = (Hn[0] * xn + Hn[1] * yn + Hn[2]) / w, v = (Hn[3] * xn + Hn[4] * yn + Hn[5]) / w;
        const px = (u * sc + cx) / k, py = (v * sc + cy) / k;
        const ix = (at(b.gx, b.w, b.h, px, py) * sc) / k, iy = (at(b.gy, b.w, b.h, px, py) * sc) / k;
        rs[i] = at(b.d, b.w, b.h, px, py) - S[3 * i + 2];
        mean += rs[i];
        const J = [ix * xn / w, ix * yn / w, ix / w, iy * xn / w, iy * yn / w, iy / w, -(ix * u + iy * v) * xn / w, -(ix * u + iy * v) * yn / w];
        Js.set(J, i * 8);
      }
      mean /= n;
      for (let i = 0; i < n; i++) {
        const r = rs[i] - mean, wt = Math.abs(r) < 0.06 ? 1 : 0.06 / Math.abs(r);
        for (let j = 0; j < 8; j++) { const Jj = Js[i * 8 + j]; JTr[j] += wt * Jj * r; for (let q = j; q < 8; q++) JTJ[j][q] += wt * Jj * Js[i * 8 + q]; }
      }
      for (let j = 0; j < 8; j++) for (let q = 0; q < j; q++) JTJ[j][q] = JTJ[q][j];
      const d = solve(JTJ, JTr.map((v) => -v));
      if (!d) return null;
      for (let j = 0; j < 8; j++) Hn[j] += d[j];
      if (Math.hypot(...d) < 1e-5) break;
    }
    if (L === 0) {
      let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      for (let i = 0; i < n; i++) {
        const xn = S[3 * i], yn = S[3 * i + 1], w = Hn[6] * xn + Hn[7] * yn + 1;
        const vb = at(b.d, b.w, b.h, ((Hn[0] * xn + Hn[1] * yn + Hn[2]) / w) * sc + cx, ((Hn[3] * xn + Hn[4] * yn + Hn[5]) / w) * sc + cy), va = S[3 * i + 2];
        sa += va; sb += vb; saa += va * va; sbb += vb * vb; sab += va * vb;
      }
      const cov = sab / n - (sa / n) * (sb / n), va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb / n) ** 2;
      ncc = va > 1e-8 && vb > 1e-8 ? cov / Math.sqrt(va * vb) : 0;
    }
  }
  const H = mul3(Ni, mul3(Hn, N));
  return H.every(Number.isFinite) ? { H: H.map((v) => v / H[8]), ncc } : null;
}

/**
 * A flat surface's four corners (`quad`, in `frames[start]`'s px, its top-left first) through every frame, from the
 * last frame it held in: its corner points (Shi-Tomasi, tracked by Lucas-Kanade and checked back, a RANSAC homography)
 * seed the pose where it has them, and the surface's whole region with its rim then aligns it to the pixel (a blank
 * screen is held by its bezel's edges). Returns [{ quad, held, ncc }] per frame (`held`: no confident pose, the last
 * good one kept). `frames` are grey images; `pyr(i)` may supply cached pyramids.
 */
function planeTrack(frames, quad, start = 0, { pyr = null } = {}) {
  const P = pyramids(frames, pyr);
  const out = new Array(frames.length);
  out[start] = { quad: quad.map((p) => [...p]), held: false, ncc: 1 };
  const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (const dir of [1, -1]) {
    let ref = start, refQuad = out[start].quad, last = refQuad;
    for (let k = start + dir; k >= 0 && k < frames.length; k += dir) {
      let H0 = I3;
      const pts = corners(P(ref), shrink(refQuad, 0.04));
      if (pts.length >= MIN_INLIERS) {
        const fw = lk(P(ref), P(k), pts), bw = lk(P(k), P(ref), fw.map((f) => f.p));
        const keep = pts.map((_, i) => i).filter((i) => fw[i].ok && bw[i].ok && Math.hypot(bw[i].p[0] - pts[i][0], bw[i].p[1] - pts[i][1]) < 1);
        const fit = ransac(keep.map((i) => pts[i]), keep.map((i) => fw[i].p));
        if (fit && fit.inliers.length >= MIN_INLIERS && fit.inliers.length >= MIN_SHARE * keep.length) H0 = fit.H;
      }
      const al = alignPlane(P(ref), P(k), shrink(refQuad, -RIM), H0);
      let pose = null;
      if (al && al.ncc >= MIN_NCC) {
        const q = refQuad.map((p) => apply(al.H, p)), s = quadShape(q), s0 = quadShape(last);
        if (s.convex && s.area > 0 && s.area / s0.area < MAX_GROW && s0.area / s.area < MAX_GROW) pose = { quad: q, ncc: al.ncc };
      }
      if (pose) {
        out[k] = { quad: pose.quad, held: false, ncc: Math.round(pose.ncc * 1000) / 1000 };
        ref = k; refQuad = last = pose.quad;
      } else out[k] = { quad: last.map((p) => [...p]), held: true, ncc: al ? Math.round(al.ncc * 1000) / 1000 : 0 };
    }
  }
  return out;
}

/**
 * The motion from image B back to image A on a grid every `step` px (B's px): for each pixel of B, where its content
 * was in A. { step, gw, gh, fx, fy } (the grid's offsets); a grid point with no texture takes its neighbours' motion,
 * and none at all, zero. Read it with flowAt.
 */
function denseFlow(PB, PA, step = 6) {
  const { w, h } = PB[0], gw = Math.ceil(w / step) + 1, gh = Math.ceil(h / step) + 1, pts = [];
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) pts.push([Math.min(w - 1, i * step), Math.min(h - 1, j * step)]);
  const tr = lk(PB, PA, pts, { half: 5, iters: 8 });
  const fx = new Float32Array(gw * gh), fy = new Float32Array(gw * gh), ok = new Uint8Array(gw * gh);
  tr.forEach((t, i) => { if (t.ok) { fx[i] = t.p[0] - pts[i][0]; fy[i] = t.p[1] - pts[i][1]; ok[i] = 1; } });
  // (a 3x3 median of the good neighbours drops a lone wrong match; then the holes are filled from their neighbours)
  const med = (a) => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
  const mx = new Float32Array(fx), my = new Float32Array(fy);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    if (!ok[j * gw + i]) continue;
    const xs = [], ys = [];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const u = i + a, v = j + b; if (u >= 0 && v >= 0 && u < gw && v < gh && ok[v * gw + u]) { xs.push(fx[v * gw + u]); ys.push(fy[v * gw + u]); } }
    mx[j * gw + i] = med(xs); my[j * gw + i] = med(ys);
  }
  for (let pass = 0; pass < 8; pass++) {
    let left = 0;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      if (ok[j * gw + i]) continue;
      let sx = 0, sy = 0, n = 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b; if (u >= 0 && v >= 0 && u < gw && v < gh && ok[v * gw + u] === 1) { sx += mx[v * gw + u]; sy += my[v * gw + u]; n++; } }
      if (n) { mx[j * gw + i] = sx / n; my[j * gw + i] = sy / n; ok[j * gw + i] = 2; } else left++;
    }
    for (let i = 0; i < ok.length; i++) if (ok[i] === 2) ok[i] = 1;
    if (!left) break;
  }
  return { step, gw, gh, fx: mx, fy: my };
}

/** The flow at (x, y) of its image, bilinear between grid points. */
const flowAt = (f, x, y) => [at(f.fx, f.gw, f.gh, x / f.step, y / f.step), at(f.fy, f.gw, f.gh, x / f.step, y / f.step)];

/**
 * The picture's own motion through a clip from frame `start`: a grid every `step` px on that frame, each point carried
 * frame to frame both ways by denseFlow (its content, wherever it goes: a subject walking, the ground under a pan).
 * { step, gw, gh, frames: [Float32Array] }: per frame each grid point's offset from its place on `start` (x, y
 * interleaved, row by row); grid point (i, j) stands at (min(w - 1, i * step), min(h - 1, j * step)).
 */
function flowField(frames, start = 0, step = 24, { pyr = null } = {}) {
  const P = pyramids(frames, pyr), { w, h } = frames[0], gw = Math.ceil(w / step) + 1, gh = Math.ceil(h / step) + 1, home = [];
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) home.push([Math.min(w - 1, i * step), Math.min(h - 1, j * step)]);
  const out = new Array(frames.length);
  out[start] = new Float32Array(gw * gh * 2);
  for (const dir of [1, -1]) {
    let pts = home.map((p) => [...p]);
    for (let k = start + dir; k >= 0 && k < frames.length; k += dir) {
      // (where frame k - dir's content is in frame k: each point moved by it, kept on the picture)
      const f = denseFlow(P(k - dir), P(k), step);
      pts = pts.map(([x, y]) => { const [dx, dy] = flowAt(f, x, y); return [Math.min(w - 1, Math.max(0, x + dx)), Math.min(h - 1, Math.max(0, y + dy))]; });
      out[k] = Float32Array.from(pts.flatMap(([x, y], i) => [x - home[i][0], y - home[i][1]]));
    }
  }
  return { step, gw, gh, frames: out };
}

/** The pyramid of frame i, at most a few kept (a clip's frames are visited in order). */
function pyramids(frames, pyr) {
  if (pyr) return pyr;
  const cache = new Map();
  return (i) => { if (!cache.has(i)) { if (cache.size > 4) cache.delete(cache.keys().next().value); cache.set(i, pyramid(frames[i])); } return cache.get(i); };
}
const median = (v) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// (a point followed by fewer features than this, or by fewer than this share of its own, is held on its last good place)
const BOX_MIN = 4, BOX_SHARE = 0.3;

/**
 * One step of a followed box: its corner features in pyramid A tracked into B and checked back (forward-backward error
 * under 1 px), the box's centre carried by their RANSAC homography, or with too few for one moved by their median shift
 * and scaled by the median change of their spread (a product turned nearer grows); { box, fb, turn } (fb: the kept
 * features' mean forward-backward error, px; turn: their least-squares similarity's rotation, radians, y down), or null
 * with too few.
 */
function boxStep(A, B, [x, y, w, h]) {
  const pts = corners(A, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { max: 80, gap: Math.max(3, Math.min(w, h) / 10) });
  if (pts.length < BOX_MIN) return null;
  const fw = lk(A, B, pts), bw = lk(B, A, fw.map((f) => f.p));
  const keep = [], errs = [];
  pts.forEach((p, i) => { const e = Math.hypot(bw[i].p[0] - p[0], bw[i].p[1] - p[1]); if (fw[i].ok && bw[i].ok && e < 1) { keep.push(i); errs.push(e); } });
  if (keep.length < BOX_MIN || keep.length < BOX_SHARE * pts.length) return null;
  const fb = errs.reduce((a, b) => a + b, 0) / errs.length;
  // (a part turning in depth: its features' homography carries the centre exactly, where their mean shift would slide off it)
  const fit = keep.length >= 8 ? ransac(keep.map((i) => pts[i]), keep.map((i) => fw[i].p), { tol: 1 }) : null;
  if (fit && fit.inliers.length >= Math.max(8, 0.6 * keep.length)) {
    const q = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map((p) => apply(fit.H, p)), c = apply(fit.H, [x + w / 2, y + h / 2]);
    // (the box keeps its shape, scaled as the area it covers grows or shrinks: a turning box's bounds would grow every step)
    const k = Math.min(1.25, Math.max(0.8, Math.sqrt(Math.abs(quadShape(q).area) / (w * h))));
    const turn = turnOf(fit.inliers.map((j) => pts[keep[j]]), fit.inliers.map((j) => fw[keep[j]].p));
    if (c.every(Number.isFinite) && Number.isFinite(k)) return { box: [c[0] - (w * k) / 2, c[1] - (h * k) / 2, w * k, h * k], fb, turn };
  }
  const dx = median(keep.map((i) => fw[i].p[0] - pts[i][0])), dy = median(keep.map((i) => fw[i].p[1] - pts[i][1]));
  const cx = median(keep.map((i) => pts[i][0])), cy = median(keep.map((i) => pts[i][1]));
  const cx2 = median(keep.map((i) => fw[i].p[0])), cy2 = median(keep.map((i) => fw[i].p[1]));
  const ratios = keep.map((i) => Math.hypot(fw[i].p[0] - cx2, fw[i].p[1] - cy2) / Math.max(1e-3, Math.hypot(pts[i][0] - cx, pts[i][1] - cy))).filter((r) => r > 0.5 && r < 2);
  const s = ratios.length >= BOX_MIN ? Math.min(1.25, Math.max(0.8, median(ratios))) : 1, mx = x + w / 2 + dx, my = y + h / 2 + dy;
  return { box: [mx - (w * s) / 2, my - (h * s) / 2, w * s, h * s], fb, turn: turnOf(keep.map((i) => pts[i]), keep.map((i) => fw[i].p)) };
}

/** The rotation (radians, y down) of the least-squares similarity carrying points `a` onto `b` (Umeyama in 2D). */
function turnOf(a, b) {
  const mean = (q) => [q.reduce((s, p) => s + p[0], 0) / q.length, q.reduce((s, p) => s + p[1], 0) / q.length], [ax, ay] = mean(a), [bx, by] = mean(b);
  let dot = 0, cross = 0;
  a.forEach(([x, y], i) => { const u = x - ax, v = y - ay, U = b[i][0] - bx, V = b[i][1] - by; dot += u * U + v * V; cross += u * V - v * U; });
  return Math.atan2(cross, dot);
}

/**
 * A point followed through a clip (a label riding a UI element as the recording scrolls, a tag on a product
 * as the hand turns it): the corner features inside `box` ([x, y, w, h], frames[start]'s px) tracked frame to frame
 * by Lucas-Kanade both ways from `start`, checked back, the box carried by their homography (their median motion when
 * too few for one). Returns
 * { frames: [{ p: [x, y] (the box's centre), box, turn, held, fb }], drift: { fb, loop } }: `turn` the features' rotation
 * since `start` (radians, y down; with box[2] over the start box's width, a similarity: a sticker turns and grows with the
 * thing it rides), `held` where too few features
 * held (the last good place kept); drift.fb the mean forward-backward error a step (px), drift.loop how far the point
 * comes back from its start after following it out to the clip's far end and back (px): the error a whole track
 * gathers.
 */
function trackBox(frames, box, start = 0, { pyr = null } = {}) {
  const P = pyramids(frames, pyr), out = new Array(frames.length);
  const centre = (b) => [b[0] + b[2] / 2, b[1] + b[3] / 2];
  out[start] = { p: centre(box), box: [...box], turn: 0, held: false, fb: 0 };
  const follow = (from, to, b0) => {
    let ref = from, b = b0, r = 0;
    const got = [];
    for (let k = from + Math.sign(to - from); Math.sign(to - from) > 0 ? k <= to : k >= to; k += Math.sign(to - from)) {
      const st = boxStep(P(ref), P(k), b);
      if (st) { b = st.box; r += st.turn; ref = k; got.push({ k, p: centre(b), box: b, turn: r, held: false, fb: st.fb }); } else got.push({ k, p: centre(b), box: b, turn: r, held: true, fb: null });
    }
    return got;
  };
  for (const end of [frames.length - 1, 0]) if (end !== start) for (const g of follow(start, end, box)) out[g.k] = g;
  // the loop: out to the far end and back to the start
  const far = frames.length - 1 - start >= start ? frames.length - 1 : 0;
  const back = far === start ? [] : follow(far, start, out[far].box);
  const home = back.length ? back[back.length - 1].p : out[start].p;
  const fbs = out.filter((o) => o.fb !== null && o !== out[start]).map((o) => o.fb), r2 = (v) => Math.round(v * 100) / 100;
  return {
    frames: out.map(({ k, ...o }) => ({ ...o, p: o.p.map(r2), box: o.box.map(r2), turn: Math.round(o.turn * 1e4) / 1e4, fb: o.fb === null ? null : r2(o.fb) })),
    drift: { fb: fbs.length ? r2(fbs.reduce((a, b) => a + b, 0) / fbs.length) : null, loop: r2(Math.hypot(home[0] - out[start].p[0], home[1] - out[start].p[1])) },
  };
}

// ---- the nodal camera solve ----
const mul3x3 = (P, Q) => Array.from({ length: 9 }, (_, i) => P[(i / 3 | 0) * 3] * Q[i % 3] + P[(i / 3 | 0) * 3 + 1] * Q[3 + (i % 3)] + P[(i / 3 | 0) * 3 + 2] * Q[6 + (i % 3)]);
function inv3(m) {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
}
const det3 = ([a, b, c, d, e, f, g, h, i]) => a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
/** M scaled to determinant 1 and how far it is from a rotation (|M M^T - I|), for a homography read through two focal lengths. */
function asRotation(G, f0, f1) {
  const M0 = mul3x3([1 / f1, 0, 0, 0, 1 / f1, 0, 0, 0, 1], mul3x3(G, [f0, 0, 0, 0, f0, 0, 0, 0, 1])), d = det3(M0);
  if (!(Math.abs(d) > 1e-12)) return { R: null, err: Infinity };
  const s = Math.cbrt(d), M = M0.map((v) => v / s);
  let err = 0;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const v = M[r * 3] * M[c * 3] + M[r * 3 + 1] * M[c * 3 + 1] + M[r * 3 + 2] * M[c * 3 + 2] - (r === c ? 1 : 0); err += v * v; }
  return { R: M, err: Math.sqrt(err) };
}
/** The x minimising f over [lo, hi] (golden section; f is smooth and single-dipped there). */
function golden(f, lo, hi, n = 40) {
  const g = (Math.sqrt(5) - 1) / 2;
  let a = lo, b = hi, c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
  for (let i = 0; i < n; i++) { if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); } }
  return (a + b) / 2;
}
/** The long side's field of view (degrees) a clip is taken to have when its own motion cannot tell (a phone's main camera). */
const DEFAULT_FOV = 70;

/**
 * A nodal camera (a tripod or handheld pan: it turns and zooms, it does not travel) solved from a clip's own frames: the frame-to-frame homography of the whole picture (Shi-Tomasi corners tracked by Lucas-Kanade, checked
 * back, RANSAC) chained to each frame from `start`; each is K1 R K0^-1 for a rotation R, so the focal length (pixels)
 * is the one that makes the chain's matrices rotations, and a zoom the per-frame focal that keeps them so. Returns
 * { f, fovDefault, frames: [{ rx, ry, rz (radians: the camera's turn from the start frame's, three's YXZ Euler order: rx up,
 * ry left, rz anticlockwise), f, held, err }], rms }
 * (px from the frames' centre; `held`: too few features, the last pose kept; err how far its matrix is from a
 * rotation; rms the reprojection error of the kept features, px).
 */
function nodalSolve(frames, start = 0, { pyr = null } = {}) {
  const P = pyramids(frames, pyr), n = frames.length, { w, h } = frames[0], cx = w / 2, cy = h / 2;
  const C = [1, 0, cx, 0, 1, cy, 0, 0, 1], Ci = [1, 0, -cx, 0, 1, -cy, 0, 0, 1];
  const G = new Array(n), held = new Array(n).fill(false), res = [];
  G[start] = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (const dir of [1, -1]) {
    for (let k = start + dir; k >= 0 && k < n; k += dir) {
      const a = k - dir, pts = corners(P(a), null, { max: 300, gap: Math.max(8, Math.min(w, h) / 30) });
      let H = null;
      if (pts.length >= 12) {
        const fw = lk(P(a), P(k), pts), bw = lk(P(k), P(a), fw.map((f) => f.p));
        const keep = pts.map((_, i) => i).filter((i) => fw[i].ok && bw[i].ok && Math.hypot(bw[i].p[0] - pts[i][0], bw[i].p[1] - pts[i][1]) < 1);
        const fit = keep.length >= 12 ? ransac(keep.map((i) => pts[i]), keep.map((i) => fw[i].p), { tol: 1.5 }) : null;
        if (fit && fit.inliers.length >= Math.max(10, 0.4 * keep.length)) {
          H = mul3x3(Ci, mul3x3(fit.H, C));
          for (const j of fit.inliers) { const q = apply(fit.H, pts[keep[j]]), b = fw[keep[j]].p; res.push(Math.hypot(q[0] - b[0], q[1] - b[1])); }
        }
      }
      if (!H) held[k] = true;
      // (centred px: frame a to frame k, chained onto start to a)
      G[k] = H ? mul3x3(H, G[a]) : G[a];
      const s = G[k][8]; G[k] = G[k].map((v) => v / s);
    }
  }
  // the focal length that makes every chained matrix a rotation (a pan's perspective tells it; a small move cannot: the default)
  const long = Math.max(w, h), fDef = long / 2 / Math.tan((DEFAULT_FOV * Math.PI) / 360);
  const total = (f) => G.reduce((s, g, k) => s + (held[k] ? 0 : asRotation(g, f, f).err), 0);
  const fLo = long / 2 / Math.tan((120 * Math.PI) / 360), fHi = long / 2 / Math.tan((10 * Math.PI) / 360);
  const fBest = golden(total, fLo, fHi), told = total(fDef) - total(fBest) > 0.02 * Math.max(1e-9, total(fDef));
  const f0 = told ? fBest : fDef;
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  const out = G.map((g, k) => {
    // (a zoom: the focal at this frame that keeps its matrix a rotation, near the start's)
    const fk = golden((f) => asRotation(g, f0, f).err, f0 / 3, f0 * 3);
    const zoomed = Math.abs(fk / f0 - 1) > 0.01 ? fk : f0, { R: M, err } = asRotation(g, f0, zoomed);
    // (the nearest true rotation to the measured matrix, by the polar iteration R = (R + R^-T) / 2: noise never skews the angles)
    let R = M;
    for (let i = 0; i < 8; i++) { const Ri = inv3(R); R = R.map((v, j) => (v + Ri[(j % 3) * 3 + ((j / 3) | 0)]) / 2); }
    // R takes the start camera's rays to this frame's, so this camera's orientation in the start's is R^T (x right, y down,
    // z ahead); flipped into three's camera axes (y up, z back) and read as three's YXZ Euler angles (Matrix4's own formula)
    const Rt = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
    const rx = Math.asin(-Math.max(-1, Math.min(1, Rt[5]))), ry = Math.atan2(-Rt[2], Rt[8]), rz = Math.atan2(-Rt[3], Rt[4]);
    return { rx: r4(rx), ry: r4(ry), rz: r4(rz), f: Math.round(zoomed * 10) / 10, held: held[k], err: r4(err) };
  });
  return { f: Math.round(f0 * 10) / 10, fovDefault: !told, frames: out, rms: res.length ? Math.round(Math.sqrt(res.reduce((s, v) => s + v * v, 0) / res.length) * 100) / 100 : null };
}

module.exports = { down, pyramid, lk, corners, ransac, apply, planeTrack, trackBox, nodalSolve, DEFAULT_FOV, denseFlow, flowAt, flowField, quadShape, inPoly };
