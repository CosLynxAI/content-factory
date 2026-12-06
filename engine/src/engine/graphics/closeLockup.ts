// The close lockup: the film's last frame as a studio designs it, in the film's own design system. Its faces are the
// film's type roles (look.ts TYPE: the claim face for the line and a text wordmark, the key face for the line's stressed word, the
// label face for the small print), its colours the brand's (look.ts PALETTE through the ground's swatch: the stressed word, the rule
// and the button in the accent), its motion the brand's (EASE and DUR: look.ts MOTION's curves and pace). What the gold closes do
// and a centred logo card does not (Pulse It: the mark, the wordmark decoding, the tagline, over the film's own blue horizon;
// Pluto: the planet the film is set on as the ground, the line large with its key word in the accent, a thin rule, a small footer
// row; PayBox and Spotify: the film's motif converging into the mark on the music's hit, then one last small sound):
//   - scale contrast: the close's line set large (the tagline, else the name), the brand's signature (symbol and wordmark) and the
//     footer small, an editorial block on the safe area's left edge, never everything centred at one size;
//   - the film carried in: `motif` (the film's recurring object or ground, a picture) settles into the lower part of the frame on
//     the hit, cropped by the frame's edges; with none, the brand's symbol as a monument, huge and cropped, over the accent's light;
//   - a motivated build: the motif converges from t0 and lands on the music's last hit (`hit`), and on it the symbol pops, the
//     wordmark fades in, the line rises word by word through its own mask, the rule draws; the footer lands a beat later;
//   - its own sound button: one small accent mark (a full stop after the line) pops on `button`, logged as its own sound;
//   - the seam: given the film's `end`, everything leaves in its last DUR.exit(DUR.hero) s (at most 0.5) back to the bare ground, so the replay
//     runs into frame 0 (filmCheck.loopNote reads the seam, closeNote counts the close up to it).
// Draw it over the film's last ground, which keeps moving (this draws no ground), and stop the captions at the close.
//
//   closeLockup(c, t, o)   draws the lockup at film time t; returns the boxes it drew [symbol, wordmark, line, footer] ([] before t0)
//
// Layout: on a tall frame (9:16, 4:5, 3:4) the block stands in the upper part of the safe area, inside the profile grid's 3:4 crop,
// and the motif fills the lower part; on a wide one (16:9) the block holds the left half, centred, and the motif the right. The
// footer stays above the captions' band; the small print is held to the read minimum (PT 14). The logo variant is the one that
// reads on the ground: a mark given as { onDark, onLight } picks by `on`.
import { TYPE, layout, font } from '../type';
import { clamp, EASE, DUR, STAGGER } from '../util';
import { W, H, PT, SAFE, READ_FOOT, FPS } from '../../format';
import { markCanvas } from '../legible';
import { logMotion, logEnter } from '../motionlog';
import { swatch, typeColor, type Surface } from './swatch';
import { mediaCanvas, type Media } from '../media';

type Box = [number, number, number, number];
/** A brand mark: one picture (loaded with loadImage(url, { canvas: true })), or its variants by the ground they read on. */
export type Mark = Media | { onDark?: Media; onLight?: Media };
export interface CloseOpts {
  /** The symbol (the brand's mark), or none. */
  symbol?: Mark;
  /** The wordmark: the brand's logo picture, or the name set in `family`, fading in. */
  wordmark: Mark | string;
  /** The close's line (the product's own words): set large, the lockup's hero. With none, the name is the hero. */
  tagline?: string;
  /** The line's stressed word, set in the key face in the accent (default its last word). */
  key?: string;
  /** The address as it is shown: host and path, no protocol (lib/brand.js displayAddress). */
  address?: string;
  /** The call to action's verb phrase ("get started"). */
  cta?: string;
  /** The film's recurring object or ground (a picture loaded with { canvas: true }): carried into the close, cropped by the frame. */
  motif?: Media;
  /** When the close starts: the motif begins to converge. */
  t0: number;
  /** The music's last hit, where the lockup lands (default the first beat at least 0.5 s after t0, else t0 + DUR.hero). */
  hit?: number;
  /** The music's beats (film times): the footer lands on the next one after the hit. */
  beats?: number[];
  /** The button: when the last small accent mark pops, its own sound (default the first beat 1.2 s after the hit, else 1.4 s after it). */
  button?: number;
  /** The film's end: the lockup leaves in its last DUR.exit(DUR.hero) s (at most 0.5), back to the ground frame 0 follows (the seam). */
  end?: number;
  /** The ground the lockup sits on: 'ink' (dark, the default) or 'bone' (light). */
  on?: Surface;
  /** The face of a text wordmark (default the claim face). */
  family?: string;
  /** A share of the frame's width (0..0.3) kept clear on each side, where a video platform's end screen sits (the room a wide film of 25 s or more leaves it). */
  inset?: number;
  /** The type colour, else the ground's. */
  color?: string;
}

const isMedia = (m: Mark): m is Media => 'tex' in m;
/** The picture of `mark` that reads on `on`.
 * @internal */
export const variantOf = (mark: Mark, on: Surface = 'ink'): Media | null => (isMedia(mark) ? mark : (on === 'bone' ? mark.onLight ?? mark.onDark : mark.onDark ?? mark.onLight) ?? null);

/** A word's face: the key face for the stressed word, else the line's. */
const bare = (w: string) => w.replace(/[.,!?;:]+$/, '').toLowerCase();
/** How wide `line` sets at `size`, each word in its own face. */
const widthOf = (line: string, size: number, face: (w: string) => string) => {
  const ws = line.split(' ');
  return ws.reduce((a, w) => a + layout(w, face(w), size).width, 0) + (ws.length - 1) * layout(' ', TYPE.claim, size).width;
};
/** The words of `text` in lines no wider than `room` at `size`, greedily. */
function wrap(text: string, size: number, room: number, face: (w: string) => string) {
  const lines: string[] = [];
  for (const w of text.trim().split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last && widthOf(`${last} ${w}`, size, face) <= room) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  return lines;
}

export function closeLockup(c: CanvasRenderingContext2D, t: number, o: CloseOpts): Box[] {
  if (t < o.t0) return [];
  const on = o.on ?? 'ink', sw = swatch(on), color = o.color ?? sw.type(1), accent = sw.accentType(1);
  const nameFace = o.family ?? TYPE.claim, lineFace = TYPE.claim, keyFace = TYPE.key, small = TYPE.label;
  const symbol = o.symbol ? variantOf(o.symbol, on) : null;
  const wordPic = typeof o.wordmark === 'string' ? null : variantOf(o.wordmark, on);
  const name = typeof o.wordmark === 'string' ? o.wordmark : '';

  // ---- time: converge from t0, land on the hit, the footer a beat later, the button, the seam ----
  const beats = (o.beats ?? []).filter(Number.isFinite).sort((a, b) => a - b);
  const hit = o.hit ?? beats.find((b) => b >= o.t0 + 0.5) ?? o.t0 + DUR.hero;
  const footAt = beats.find((b) => b >= hit + 0.3) ?? hit + 0.45;
  // (at most half a second: filmCheck.closeNote counts the close up to the seam)
  const SEAM = Math.min(0.5, DUR.exit(DUR.hero)), frame = 1 / FPS;
  const out = o.end !== undefined ? o.end - frame - SEAM : Infinity;
  const button0 = o.button ?? beats.find((b) => b >= footAt + 0.8) ?? footAt + 1;
  const button = button0 < out - 0.3 ? button0 : null;
  // (leaving: 0 at rest, 1 gone on the last frame; exits leave at speed, EASE.exit)
  const gone = EASE.exit(clamp((t - out) / SEAM));
  if (gone >= 1) return [];
  const k = (at: number, dur = DUR.move) => EASE.enter(clamp((t - at) / dur));
  logMotion({ k: 'hit', t: hit, px: 14 });
  if (button !== null) logEnter('mark', 'pop', button, button);

  // ---- layout ----
  const L = Math.max(SAFE.left, W * (o.inset ?? 0)), RT = Math.min(SAFE.right, W * (1 - (o.inset ?? 0)));
  const wide = W > H, room = wide ? (RT - L) * 0.5 : RT - L;
  const smallSize = PT(14), sigH = PT(wide ? 15 : 19);
  // the hero line: the tagline (else the name), as large as fits in at most three lines
  const hero = o.tagline?.trim() || name;
  const keyWord = bare(o.key ?? hero.split(/\s+/).pop() ?? ''), face = (w: string) => (bare(w) === keyWord ? keyFace : lineFace);
  // (room for the button's full stop after the last word)
  const fit = room - PT(wide ? 6 : 12);
  let size = PT(wide ? 26 : 50), lines = hero ? wrap(hero, size, fit, face) : [];
  while (hero && (lines.length > 3 || Math.max(...lines.map((l) => widthOf(l, size, face))) > fit) && size > PT(wide ? 14 : 24)) { size *= 0.94; lines = wrap(hero, size, fit, face); }
  const lh = size * 1.02, lineBlock = lines.length * lh;
  // the signature row over the line (the symbol and, when the line is the tagline, the wordmark) and the footer under its rule
  const sigRow = !!symbol || (!!o.tagline && (!!name || !!wordPic));
  const lo = o.address ? layout(o.address, small, smallSize) : null, ro = o.cta ? layout(o.cta, small, smallSize) : null;
  // (the call to action under the address when the two do not fit one row)
  const stack = !!lo && !!ro && lo.width + ro.width + smallSize * 2.5 > room;
  const gap = PT(wide ? 10 : 16), footH = o.address || o.cta ? gap + smallSize * (stack ? 3 : 1.5) : 0;
  const blockH = (sigRow ? sigH + gap : 0) + lineBlock + footH;
  const top = wide ? Math.max(SAFE.top, (SAFE.top + READ_FOOT) / 2 - blockH / 2)
    // (tall: in the upper part of the safe area, inside the grid's 3:4 crop, the footer clear of the captions' band)
    : Math.min(SAFE.top + (SAFE.bottom - SAFE.top) * 0.16, READ_FOOT - PT(8) - blockH);
  const boxes: Box[] = [];
  c.save();
  c.textBaseline = 'alphabetic';

  // ---- the motif (or the symbol as a super-graphic): converging from t0, landing on the hit, drifting after ----
  const conv = EASE.cam(clamp((t - o.t0) / Math.max(frame, hit - o.t0)));
  const settle = (1 + 0.2 * (1 - conv)) * (1 + 0.006 * Math.max(0, t - hit)) * (1 + 0.12 * gone);
  const fade = (1 - gone) * EASE.enter(clamp(conv * 1.6));
  if (o.motif && fade > 0) {
    const pic = mediaCanvas(o.motif), floor = top + blockH + PT(18);
    // (cover the motif's region: the lower part on a tall frame, the right half on a wide one, bleeding off the frame's edges)
    const rx = wide ? L + room + PT(8) : 0, ry = wide ? 0 : floor, rw = W - rx, rh = H - ry;
    const s = Math.max(rw / pic.width, rh / pic.height) * settle, dw = pic.width * s, dh = pic.height * s;
    const dx = rx + (rw - dw) / 2, dy = ry + (rh - dh) * (wide ? 0.5 : 0.35);
    // its inner edge fades into the ground, so it reads as the world the close stands in, never a pasted card
    const cv = document.createElement('canvas'), m = c.getTransform(), sc = Math.max(1, Math.hypot(m.a, m.b));
    cv.width = Math.ceil(W * sc); cv.height = Math.ceil(H * sc);
    const g = cv.getContext('2d')!;
    g.setTransform(sc, 0, 0, sc, 0, 0);
    g.drawImage(pic, dx, dy, dw, dh);
    const edge = wide ? g.createLinearGradient(rx, 0, rx + rw * 0.35, 0) : g.createLinearGradient(0, ry, 0, ry + rh * 0.3);
    edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-in'; g.fillStyle = edge; g.fillRect(0, 0, W, H);
    c.globalAlpha = fade; c.drawImage(cv, 0, 0, W, H); c.globalAlpha = 1;
  } else if (symbol && fade > 0) {
    // the brand's light: the accent rising from the frame's foot like a horizon (Pulse It's blue glow), under the mark
    const gx = wide ? W * 0.78 : W * 0.72, gy = H * 1.02, gr = (wide ? H : W) * (0.9 + 0.1 * conv);
    const glow = c.createRadialGradient(gx, gy, 0, gx, gy, gr);
    glow.addColorStop(0, sw.accent(0.55 * fade)); glow.addColorStop(0.45, sw.accent(0.18 * fade)); glow.addColorStop(1, sw.accent(0));
    c.fillStyle = glow; c.fillRect(0, 0, W, H);
    // the mark as a monument: its own picture, huge, cropped by the frame's foot and edge, melting into the ground at its top
    const s = (wide ? H * 1.05 : W * 0.95) * settle, sw0 = (symbol.w / symbol.h) * s;
    const x = W - sw0 * (wide ? 0.82 : 0.74) + (1 - conv) * PT(20), y = H - s * (wide ? 0.8 : 0.66);
    const cv = document.createElement('canvas'), m = c.getTransform(), sc = Math.max(1, Math.hypot(m.a, m.b));
    cv.width = Math.ceil(W * sc); cv.height = Math.ceil(H * sc);
    const g = cv.getContext('2d')!;
    g.setTransform(sc, 0, 0, sc, 0, 0);
    g.drawImage(mediaCanvas(symbol), x, y, sw0, s);
    const edge = g.createLinearGradient(0, y, 0, y + s * 0.45);
    edge.addColorStop(0, 'rgba(0,0,0,0.15)'); edge.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-in'; g.fillStyle = edge; g.fillRect(0, 0, W, H);
    c.globalAlpha = fade; c.drawImage(cv, 0, 0, W, H); c.globalAlpha = 1;
  }

  // ---- the signature row: the symbol pops on the hit, the wordmark fades in beside it ----
  const leave = (1 - gone), lift = gone * -PT(10);
  let y = top;
  if (sigRow) {
    let x = L;
    if (symbol) {
      const p = EASE.pop(clamp((t - hit) / DUR.move)), sw0 = (symbol.w / symbol.h) * sigH;
      if (p > 0) {
        c.save(); c.globalAlpha = clamp(p * 2) * leave; c.translate(x + sw0 / 2, y + sigH / 2 + lift); c.scale(p, p);
        c.drawImage(mediaCanvas(symbol), -sw0 / 2, -sigH / 2, sw0, sigH); c.restore();
        boxes.push([x, y, x + sw0, y + sigH]);
      }
      x += sw0 + sigH * 0.45;
    }
    if (o.tagline && wordPic) {
      const wh = sigH * 0.8, ww = (wordPic.w / wordPic.h) * wh, a = k(hit + STAGGER.word);
      if (a > 0) { c.globalAlpha = a * leave; c.drawImage(mediaCanvas(wordPic), x, y + (sigH - wh) / 2 + lift, ww, wh); c.globalAlpha = 1; boxes.push([x, y, x + ww, y + sigH]); }
    } else if (o.tagline && name) {
      const ns = PT(wide ? 13 : 16), NL = layout(name, nameFace, ns), by = y + sigH / 2 + (NL.ascent - NL.descent) / 2 + lift, a = k(hit + STAGGER.word);
      logEnter('word', 'fade', hit + STAGGER.word, hit + STAGGER.word + DUR.move, { via: 'closeLockup', text: name });
      if (a > 0) {
        const b: Box = [x, by - NL.ascent, x + NL.width, by + NL.descent];
        c.globalAlpha = a * leave; c.font = font(nameFace, ns); c.fillStyle = color; c.fillText(name, x, by); c.globalAlpha = 1;
        if (a >= 1) markCanvas(c, { text: name, box: b, color: typeColor(on, color), family: nameFace, kind: 'label', size: ns });
        boxes.push(b);
      }
    }
    y += sigH + gap;
  }

  // ---- the line: word by word up through its own mask, the stressed word in the key face and the accent ----
  if (lines.length) {
    const h0 = hit + 0.06, travel = size * 1.1, rise = DUR.hero;
    let n = 0, widest = 0;
    lines.forEach((line, li) => {
      const base = y + li * lh + size * 0.86, words = line.split(' ');
      c.save();
      c.beginPath(); c.rect(L - size * 0.2, base - size * 1.02, room + size * 0.4, size * 1.3); c.clip();
      let x = L;
      for (const w of words) {
        const isKey = bare(w) === keyWord, wf = face(w);
        const ww = layout(w, wf, size).width, sp = layout(' ', lineFace, size).width;
        const a = EASE.enter(clamp((t - h0 - n * STAGGER.word) / rise));
        // (in: from under the line; out, the seam: up and away, the way the replay's frame 0 picks the motion up)
        const dy = travel * (1 - a) - travel * gone;
        if (a > 0) {
          c.font = font(wf, size); c.fillStyle = isKey ? accent : color;
          // the shutter's streak: the word where it was a frame ago, faint, while it moves fast
          const prev = travel * (1 - EASE.enter(clamp((t - frame - h0 - n * STAGGER.word) / rise))) - travel * EASE.exit(clamp((t - frame - out) / SEAM));
          if (Math.abs(prev - dy) > 2) { c.globalAlpha = 0.35; c.fillText(w, x, base + (prev + dy) / 2); }
          c.globalAlpha = 1; c.fillText(w, x, base + dy);
        }
        x += ww + sp; n++;
      }
      c.restore();
      widest = Math.max(widest, x - L);
    });
    logEnter('text', 'move', h0, h0 + n * STAGGER.word + rise, { via: 'closeLockup', text: hero });
    const lb: Box = [L, y, L + widest, y + lineBlock];
    if (t >= h0 + n * STAGGER.word + rise && gone === 0) markCanvas(c, { text: hero, box: lb, color: typeColor(on, color), family: lineFace, kind: 'label', size });
    if (t >= h0) boxes.push(lb);
    // the button: an accent full stop after the line's last glyph, popping on its own beat with its own sound
    const lastLine = lines[lines.length - 1]!, lastW = widthOf(lastLine, size, face);
    if (button !== null && t >= button && !/[.!?]$/.test(lastLine)) {
      const p = EASE.pop(clamp((t - button) / DUR.feedback / 1.6)), d = size * 0.17, bx = L + lastW + d * 0.9, by = y + (lines.length - 1) * lh + size * 0.86 - d;
      c.save(); c.globalAlpha = leave; c.fillStyle = sw.accent(1); c.translate(bx + d / 2, by + d / 2 + lift); c.scale(p, p); c.fillRect(-d / 2, -d / 2, d, d); c.restore();
    }
    y += lineBlock;
  }

  // ---- the rule draws on the hit, the footer lands a beat later: the address left, the call to action right, in the accent ----
  if (o.address || o.cta) {
    const ry = y + gap * 0.6, rk = EASE.move(clamp((t - hit) / DUR.build)) * leave;
    c.strokeStyle = sw.rule(0.7); c.lineWidth = Math.max(1, PT(0.6));
    if (rk > 0) { c.beginPath(); c.moveTo(L, ry); c.lineTo(L + room * rk, ry); c.stroke(); }
    const fy = ry + smallSize * 1.4, cy = stack ? fy + smallSize * 1.5 : fy, a = k(footAt) * leave, rise = (1 - k(footAt)) * PT(6) + lift;
    if (a > 0) {
      c.globalAlpha = a; c.font = font(small, smallSize);
      if (lo) { c.fillStyle = sw.type(0.78); c.fillText(o.address!, L, fy + rise); }
      if (ro) {
        // (the call to action ends in an arrow drawn as strokes: no face is trusted with the glyph)
        const ax = L + room - smallSize * 0.9, cx = ax - smallSize * 0.45 - ro.width, mid = cy + rise - smallSize * 0.32;
        c.fillStyle = accent; c.fillText(o.cta!, cx, cy + rise);
        c.strokeStyle = accent; c.lineWidth = Math.max(1.5, smallSize * 0.08);
        c.beginPath(); c.moveTo(ax, mid); c.lineTo(ax + smallSize * 0.8, mid); c.moveTo(ax + smallSize * 0.5, mid - smallSize * 0.28); c.lineTo(ax + smallSize * 0.8, mid); c.lineTo(ax + smallSize * 0.5, mid + smallSize * 0.28); c.stroke();
      }
      c.globalAlpha = 1;
      if (a >= 1) {
        if (lo) markCanvas(c, { text: o.address!, box: [L, fy - lo.ascent, L + lo.width, fy + lo.descent], color: typeColor(on, sw.type(0.78)), family: small, kind: 'label', size: smallSize });
        if (ro) markCanvas(c, { text: o.cta!, box: [L + room - smallSize * 1.35 - ro.width, cy - ro.ascent, L + room - smallSize * 1.35, cy + ro.descent], color: typeColor(on, accent), family: small, kind: 'label', size: smallSize });
      }
      boxes.push([L, ry, L + room, cy + smallSize * 0.4]);
    }
  }
  c.restore();
  return boxes;
}

