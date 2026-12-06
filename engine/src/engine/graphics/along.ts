// Type set along a path: a river's name following its course, a route's label riding its arc, the figures
// round a dial, a seal's words round its rim. Each glyph sits on the path at its kerned advance, turned to
// the path's direction there (taken across the glyph's own width, so a coarse polyline still turns smoothly),
// and lands letter by letter from its word. A run whose path goes right to left is set the other way, so it
// never reads upside down; a run longer than its path is reported once in the BROWSER LOG.
//
//   textAlong(ctx, 'River Thames', river, tf, said('Thames'), { size: 44, align: 'center', shift: 30 });
//   textAlong(ctx, '0   40   80   120', arcPoints(540, 900, 320, -160, -20), tf, undefined, { family: TYPE.label });
import { F, font, layout } from '../type';
import { markCanvas } from '../legible';
import { clamp, polylineLengths, pointAtLength, EASE, DUR, STAGGER, type V2 } from '../util';
import { swatch, typeColor, type Surface } from './swatch';
import { logEnter } from '../motionlog';

type P = [number, number];

export interface AlongOpts {
  /** What it is set on (picks its colours and halo): 'ink' (default), 'bone' or 'print'. */
  on?: Surface;
  /** Font family key (default Anybody 87.5 wide, 700) and size in px (default 40). */
  family?: string;
  size?: number;
  /** Extra letter spacing, px (map labels breathe at 0.1-0.25 of the size). */
  tracking?: number;
  /** Where the run sits on the path: from its start, its middle (default) or its end. */
  align?: 'start' | 'center' | 'end';
  /** px along the path before the run's anchor (from the start, or back from the end with align 'end'). */
  offset?: number;
  /** How far the run's middle sits off the path, px: positive above it (left of the direction of travel), negative below. */
  shift?: number;
  /** Set in the accent (as type: legible on its surface). */
  accent?: boolean;
  /** A CSS colour instead of the swatch's type colour. */
  color?: string;
  /** A halo in the ground's colour round each glyph, as a map sets names over its lines (default true; never on 'print'). */
  halo?: boolean;
  /** 0..1: the run, halo and all, at that opacity (giving way; under 1 it is not measured). */
  alpha?: number;
}

/** Points along a circular arc (screen degrees: 0 is +x, 90 is down), from a0 to a1, in `n` steps. */
export function arcPoints(cx: number, cy: number, r: number, a0: number, a1: number, n = 72): P[] {
  const pts: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

const warned = new Set<string>();

/**
 * Sets `text` along `path` (screen or sheet px, drawn through the context's transform) at t, each glyph
 * landing from t0 + i * STAGGER.letter over DUR.feedback on EASE.enter, rising onto the path; with t0
 * undefined the run stands from the first frame. Returns the run's box in the context's coordinates, or
 * null before it starts.
 */
export function textAlong(c: CanvasRenderingContext2D, text: string, path: P[], t: number, t0: number | undefined, o: AlongOpts = {}) {
  const chars = Array.from(text);
  if (!chars.length || path.length < 2) return null;
  const done = (t0 ?? 0) + (chars.length - 1) * STAGGER.letter + DUR.feedback;
  logEnter('text', 'type', t0, done, { via: 'textAlong', text });
  if (t0 !== undefined && t < t0) return null;
  const size = o.size ?? 40, fam = o.family ?? F.grotesk(87.5, 700), sw = swatch(o.on ?? 'ink'), alpha = clamp(o.alpha ?? 1);
  let pts: V2[] = path.map(([x, y]) => ({ x, y }));
  // a path running right to left would set its type upside down: set it from the other end
  const dx = pts[pts.length - 1]!.x - pts[0]!.x;
  if (dx < 0) pts = pts.reverse();
  const L = polylineLengths(pts), total = L[L.length - 1]!;
  const lay = layout(text, fam, size, o.tracking ?? 0);
  if (lay.width > total && !warned.has(text)) {
    warned.add(text);
    console.warn(`textAlong: "${text}" is ${Math.round(lay.width)} px long on a path of ${Math.round(total)} px: it runs off its path (shorten it, set it smaller or lengthen the path)`);
  }
  const off = o.offset ?? 0;
  const start = o.align === 'start' ? off : o.align === 'end' ? total - off - lay.width : (total - lay.width) / 2 + off;
  const shift = o.shift ?? 0;
  const css = o.color ?? (o.accent ? sw.accentType(1) : sw.type(1));
  const halo = (o.halo ?? true) && o.on !== 'print';
  const corners: P[] = [];
  c.save();
  c.globalAlpha *= alpha;
  c.font = font(fam, size);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.lineJoin = 'round';
  for (const g of lay.glyphs) {
    if (g.ch === ' ') continue;
    const k = t0 === undefined ? 1 : EASE.enter(clamp((t - t0 - g.i * STAGGER.letter) / DUR.feedback));
    if (k <= 0) continue;
    const mid = start + g.x + g.w / 2;
    // the direction across the glyph's own width (a chord), so a coarse path turns its letters smoothly
    const a = pointAtLength(pts, L, mid - g.w / 2), b = pointAtLength(pts, L, mid + g.w / 2), p = pointAtLength(pts, L, mid);
    const ang = Math.hypot(b.x - a.x, b.y - a.y) > 1e-6 ? Math.atan2(b.y - a.y, b.x - a.x) : p.angle;
    // (a path that doubles back sets its letters upside down there: said once, the place to move the label from)
    if (Math.cos(ang) < 0 && !warned.has(`up:${text}`)) { warned.add(`up:${text}`); console.warn(`textAlong: "${text}" runs against the path's overall direction at x ${Math.round(p.x)}, y ${Math.round(p.y)}, so its letters turn upside down there (a curve that doubles back: set it on a calmer stretch of the path)`); }
    // the run's middle (0.35 of the size above the baseline: the middle of its capitals) sits `shift` above the path
    const base = size * 0.35 - shift + (1 - k) * size * 0.25;
    c.save();
    c.translate(p.x, p.y);
    c.rotate(ang);
    c.globalAlpha *= k;
    if (halo) { c.strokeStyle = sw.ground(0.9); c.lineWidth = Math.max(3, size * 0.16); c.strokeText(g.ch, -g.w / 2, base); }
    c.fillStyle = css;
    c.fillText(g.ch, -g.w / 2, base);
    c.restore();
    const cos = Math.cos(ang), sin = Math.sin(ang);
    for (const [u, v] of [[-g.w / 2, base - size * 0.75], [g.w / 2, base - size * 0.75], [-g.w / 2, base + size * 0.2], [g.w / 2, base + size * 0.2]] as P[])
      corners.push([p.x + u * cos - v * sin, p.y + u * sin + v * cos]);
  }
  c.restore();
  if (!corners.length) return null;
  const xs = corners.map((q) => q[0]), ys = corners.map((q) => q[1]);
  const box: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  // measured once it is up in full and at full strength, as a label is
  if ((t0 === undefined || t >= done) && alpha >= 1) markCanvas(c, { text, box, color: typeColor(o.on, css), family: fam, kind: 'label' });
  return box;
}
