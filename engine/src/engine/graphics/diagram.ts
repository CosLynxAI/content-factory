// Diagrams: how something is built or how it works, drawn like an engineer's figure, not a 3D model.
//   drawSection   a cross-section: the ground's profile hatched, a level (water, a threshold) rising,
//                 pictograms standing on the profile, lit when the level reaches them
//   pictogram     a house, a person, a building, a server, a factory, a car, a tree: one weight, one family
//   flow          boxes and arrows with a pulse travelling the path as it is said
//
//   drawSection(ctx, profile, tf, { bottom: 1300, level: { from: 1260, to: 1100, t0: said('50') }, items: [{ x: 300, icon: 'house' }] });
import { F, font, layout } from '../type';
import { markCanvas } from '../legible';
import { clamp, EASE } from '../util';
import { logEnter } from '../motionlog';
import { swatch, typeColor, type Surface } from './swatch';

export type Icon = 'house' | 'person' | 'building' | 'server' | 'factory' | 'car' | 'tree';

export interface SectionOpts {
  /** The screen y the ground is filled down to. */
  bottom: number;
  on?: Surface;
  /** The profile draws on left to right from t0 over 0.6 s (default: drawn). */
  t0?: number;
  /** A level (water, a threshold) rising from `from` to `to` (screen y) on EASE.move over `dur` from t0 (default 1.2 s). */
  level?: { from: number; to: number; t0?: number; dur?: number; label?: string };
  /**
   * Things standing on the ground (their x; their base sits on the profile; default a 64 px house), lit in
   * the accent once the level covers 40% of their height.
   */
  items?: { x: number; icon?: Icon; size?: number }[];
}

/** A box centred at (x, y); w and h default to fit its label. */
export interface FlowNode { id: string; x: number; y: number; w?: number; h?: number; label: string }

/**
 * A flow: boxes (chamfered, labelled) and the arrows between them, drawn in from t0 (boxes 0.08 s apart,
 * arrows from 0.15 s; without t0, all drawn), and a pulse travelling `path` (node ids) from pulseAt over
 * `pulseDur` (default 1.2 s), lighting each node it reaches and the arrows between lit nodes.
 */
export function flow(c: CanvasRenderingContext2D, nodes: FlowNode[], edges: [string, string][], t: number, o: { t0?: number; path?: string[]; pulseAt?: number; pulseDur?: number; on?: Surface; size?: number } = {}) {
  const sw = swatch(o.on ?? 'ink'), size = o.size ?? 44, fam = F.grotesk(100, 750);
  // (the motion log: the boxes and arrows drawn in, the last 0.3 s after its stagger; the pulse along its path)
  logEnter('flow', 'build', o.t0, (o.t0 ?? 0) + Math.max(Math.max(0, nodes.length - 1) * 0.08, 0.15 + Math.max(0, edges.length - 1) * 0.08) + 0.3, { n: nodes.length });
  if (o.path && o.path.length > 1) logEnter('pulse', 'move', o.pulseAt, (o.pulseAt ?? 0) + (o.pulseDur ?? 1.2));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const box = (n: FlowNode) => { const w = n.w ?? layout(n.label, fam, size).width + size * 1.2, h = n.h ?? size * 2; return [n.x - w / 2, n.y - h / 2, w, h] as const; };
  // (the pulse runs at constant speed on purpose: a signal travelling a path neither eases in nor out)
  const pulse = o.path && o.pulseAt !== undefined ? clamp((t - o.pulseAt) / (o.pulseDur ?? 1.2)) * (o.path.length - 1) : -1;
  const reached = new Set(o.path && pulse >= 0 ? o.path.slice(0, Math.floor(pulse) + 1) : []);
  c.save();
  edges.forEach(([a, b], i) => {
    const A = byId.get(a), B = byId.get(b);
    if (!A || !B) return;
    const k = o.t0 === undefined ? 1 : EASE.enterSoft(clamp((t - o.t0 - 0.15 - i * 0.08) / 0.3));
    if (k <= 0) return;
    const hot = reached.has(a) && reached.has(b);
    c.strokeStyle = c.fillStyle = hot ? sw.accent(1) : sw.rule(0.9);
    c.lineWidth = hot ? 6 : 4;
    const [ax, ay] = [A.x, A.y], [bx, by] = [B.x, B.y], ang = Math.atan2(by - ay, bx - ax);
    const [, , bw, bh] = box(B), stop = Math.min(Math.abs(bw / 2 / Math.cos(ang) || Infinity), Math.abs(bh / 2 / Math.sin(ang) || Infinity)) + 8;
    const ex = bx - Math.cos(ang) * stop, ey = by - Math.sin(ang) * stop;
    c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax + (ex - ax) * k, ay + (ey - ay) * k); c.stroke();
    if (k >= 1) { c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex - Math.cos(ang - 0.5) * 18, ey - Math.sin(ang - 0.5) * 18); c.lineTo(ex - Math.cos(ang + 0.5) * 18, ey - Math.sin(ang + 0.5) * 18); c.closePath(); c.fill(); }
  });
  nodes.forEach((n, i) => {
    const k = o.t0 === undefined ? 1 : EASE.enter(clamp((t - o.t0 - i * 0.08) / 0.3));
    if (k <= 0) return;
    const [x, y, w, h] = box(n), lit = reached.has(n.id), ch = Math.min(18, h * 0.2);
    c.globalAlpha = k;
    c.beginPath();
    c.moveTo(x + ch, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h - ch); c.lineTo(x + w - ch, y + h); c.lineTo(x, y + h); c.lineTo(x, y + ch); c.closePath();
    c.fillStyle = lit ? sw.accent(1) : sw.ground(o.on === 'print' ? 1 : 0.9);
    c.fill();
    c.strokeStyle = lit ? sw.accent(1) : sw.type(0.9); c.lineWidth = 3; c.stroke();
    const ink = lit && o.on !== 'print' ? sw.ground(1) : sw.type(1);
    c.fillStyle = ink;
    c.font = font(fam, size); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(n.label, n.x, n.y + 2);
    if (k >= 1) { const lw = layout(n.label, fam, size).width; markCanvas(c, { text: n.label, box: [n.x - lw / 2, n.y + 2 - size * 0.38, n.x + lw / 2, n.y + 2 + size * 0.38], color: typeColor(o.on, ink), family: fam, kind: 'label' }); }
  });
  c.restore();
}
