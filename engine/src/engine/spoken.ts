// The narration, timed: the voice's words (data/lyrics.json: every word timed from the recording). The
// factory burns the narration in as captions (CAPTIONS: y 1366..1496 on 9:16), so a film does not set it: its own type is
// key words (drawStatement, graphics/statement.ts). phrases() cuts the narration into 1-4 word groups that
// fit a phone and phraseAt() says which one is being said, for a graphic that follows the voice; SAFE is where
// anything to read may sit, CAPTIONS the captions' own band (a picture runs under it to every edge, and
// captionShade keeps the captions off a page whose ground runs on under it). drawPhrase() sets a phrase glyph by glyph as it
// is said, P(doom)'s lyric style: a fallback, not the look, and never the narration spelled out in a reel.
import { Lyrics, norm, type Word } from './lyrics';
import { layout, font } from './type';
import { clamp, ease } from './util';
import { markType, cssLinear } from './legible';
import { W, K, SAFE, CAPTIONS, READ_FOOT } from '../format';

export interface Phrase {
  words: Word[];
  text: string;
  start: number;
  end: number;
  /** Index of the narration line (sentence) it belongs to. */
  line: number;
}

/** Breaks every line into phrases of at most `maxWords` words / `maxChars` characters, and at punctuation. */
export function phrases(ly: Lyrics, maxWords = 4, maxChars = 22): Phrase[] {
  const out: Phrase[] = [];
  for (const l of ly.lines) {
    let cur: Word[] = [];
    const flush = () => {
      if (!cur.length) return;
      out.push({ words: cur, text: cur.map((w) => w.w).join(' '), start: cur[0]!.start, end: cur[cur.length - 1]!.end, line: l.i });
      cur = [];
    };
    for (const w of l.words) {
      const chars = cur.reduce((a, x) => a + x.w.length + 1, 0) + w.w.length;
      // a number keeps the word after it ("1 km", "50 metres", "293,800 people"): never split between them
      const afterNumber = cur.length > 0 && /^[$€£]?\d[\d,.]*%?$/.test(cur[cur.length - 1]!.w);
      if (cur.length && !afterNumber && (cur.length >= maxWords || chars > maxChars)) flush();
      cur.push(w);
      if (/[,;:.!?…—]["”’)\]]*$/.test(w.w)) flush();
    }
    flush();
  }
  return out;
}

/**
 * The phrase on screen at t: it may appear `lead` s before its first word (dim, nothing lit yet) and
 * stays until the next phrase takes over, or `hold` s after its last word.
 */
export function phraseAt(list: Phrase[], t: number, lead = 0.12, hold = 0.5): Phrase | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]!, next = list[i + 1];
    const until = Math.min(next ? next.start - lead : Infinity, p.end + hold);
    if (t >= p.start - lead && t < until) return p;
  }
  return null;
}

export interface SpokenStyle {
  family: string;
  size: number;
  /** Top-left of the block (align 'left'), its centre x (align 'center') or right edge (align 'right'). */
  x: number;
  y: number;
  maxWidth?: number;
  align?: 'left' | 'center' | 'right';
  tracking?: number;
  /** Line advance as a multiple of size. */
  leading?: number;
  upper?: boolean;
  /** Colours (CSS): said, not yet said ('' hides it), and the accent for `emphasis` words. */
  lit: string;
  ghost?: string;
  accent?: string;
  /** Words (any case, punctuation ignored) drawn in the accent once said. */
  emphasis?: string[];
  /** 0..1: a soft dark shadow so the type reads over footage. */
  shadow?: number;
  /** px a word rises from as it is said (0 = none). */
  rise?: number;
}

export interface Box { x: number; y: number; w: number; h: number }

// Where narration reads (SAFE, its foot above the band READ_FOOT) and the caption band (CAPTIONS): the frame's own (src/format.ts). drawPhrase warns once per placement outside SAFE or under MIN_SIZE.
export { SAFE, CAPTIONS, READ_FOOT };

/**
 * A soft dark band behind the factory's captions (0 at y 1336, 60% black over 1386..1486, 0 at 1536 on 9:16), laid
 * over a page, a post or any text-heavy picture that runs through it, so the captions never sit on other
 * words. Draw it over the picture, under any marks; `x0`..`x1` is the picture's own width, `a` fades it.
 */
export function captionShade(c: CanvasRenderingContext2D, x0 = 0, x1 = W, a = 1) {
  const y0 = CAPTIONS.top - 30, y1 = CAPTIONS.bottom + 40, at = (y: number) => (y - y0) / (y1 - y0);
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(at(CAPTIONS.top + 20), `rgba(0,0,0,${0.6 * a})`);
  g.addColorStop(at(CAPTIONS.bottom - 10), `rgba(0,0,0,${0.6 * a})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.save();
  c.fillStyle = g;
  c.fillRect(x0, y0, x1 - x0, y1 - y0);
  c.restore();
}

// (64 px at a 1080 px short side: type scales with K on the wider frames)
/** @internal */
export const MIN_SIZE = Math.round(64 * K);
const warned = new Set<string>();
function checkPlacement(s: SpokenStyle, box: Box) {
  const issues: string[] = [];
  if (s.size < MIN_SIZE) issues.push(`set at ${s.size} px (type that follows the voice needs ${MIN_SIZE} px at least; key words ${Math.round(96 * K)}-${Math.round(140 * K)} px)`);
  if (box.x < SAFE.left - 0.5 || box.x + box.w > SAFE.right + 0.5 || box.y < SAFE.top - 0.5 || box.y + box.h > SAFE.bottom + 0.5) {
    issues.push(`its box x ${Math.round(box.x)}..${Math.round(box.x + box.w)}, y ${Math.round(box.y)}..${Math.round(box.y + box.h)} leaves the safe area (x ${SAFE.left}..${SAFE.right}, y ${SAFE.top}..${SAFE.bottom})`);
  }
  if (!issues.length) return;
  const key = `${s.family}|${s.size}|${issues.map((i) => i.slice(0, 12)).join('|')}`;
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`spoken type at (${Math.round(s.x)}, ${Math.round(s.y)}): ${issues.join('; ')}`);
}

function wrapPhrase(p: Phrase, s: SpokenStyle) {
  const size = s.size, lead = (s.leading ?? 1.02) * size, maxW = s.maxWidth ?? Infinity;
  const show = (w: Word) => (s.upper ? w.w.toUpperCase() : w.w);
  const space = layout(' ', s.family, size, s.tracking ?? 0).width;
  const lines: { words: Word[]; width: number }[] = [];
  let cur: Word[] = [], curW = 0;
  for (const w of p.words) {
    const ww = layout(show(w), s.family, size, s.tracking ?? 0).width;
    if (cur.length && curW + space + ww > maxW) { lines.push({ words: cur, width: curW }); cur = []; curW = 0; }
    curW += (cur.length ? space : 0) + ww;
    cur.push(w);
  }
  if (cur.length) lines.push({ words: cur, width: curW });
  const blockW = Math.max(0, ...lines.map((l) => l.width));
  const align = s.align ?? 'left';
  const left = align === 'center' ? s.x - blockW / 2 : align === 'right' ? s.x - blockW : s.x;
  return { lines, space, show, lead, box: { x: left, y: s.y, w: blockW, h: size * 0.82 + Math.max(0, lines.length - 1) * lead + size * 0.25 } };
}

/** Draws phrase `p` at time t into a Canvas2D context; returns the block's box. */
export function drawPhrase(c: CanvasRenderingContext2D, p: Phrase, t: number, s: SpokenStyle): Box {
  const size = s.size;
  const { lines, space, show, lead, box } = wrapPhrase(p, s);
  checkPlacement(s, box);
  const emph = new Set((s.emphasis ?? []).map(norm));
  c.save();
  // every glyph is placed here: the canvas must not shift them (a textAlign or letterSpacing left set
  // by other drawing on the same layer would)
  c.font = font(s.family, size);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.direction = 'ltr';
  c.letterSpacing = '0px';
  if (s.shadow) { c.shadowColor = `rgba(0,0,0,${0.75 * s.shadow})`; c.shadowBlur = size * 0.35; c.shadowOffsetY = size * 0.04; }
  lines.forEach((ln, li) => {
    const align = s.align ?? 'left';
    let x = align === 'center' ? s.x - ln.width / 2 : align === 'right' ? s.x - ln.width : s.x;
    const y = s.y + size * 0.82 + li * lead;
    for (const w of ln.words) {
      const txt = show(w);
      const L = layout(txt, s.family, size, s.tracking ?? 0);
      const pr = Lyrics.wordProgress(w, t);
      const said = pr * L.glyphs.length;
      const rise = s.rise ? (1 - ease.outCubic(clamp(pr * 2.5))) * s.rise : 0;
      const litColor = emph.has(norm(w.w)) && s.accent ? s.accent : s.lit;
      // a said word is checked against what ends up behind it (legible.ts)
      if (pr >= 0.999) markType({ text: txt, box: [x, y - size * 0.8, x + L.width, y + size * 0.12], color: cssLinear(litColor) ?? [1, 1, 1], family: s.family });
      for (const g of L.glyphs) {
        const k = clamp(said - g.i); // 0 = not said, 1 = said, between = this glyph is being said
        if (k < 1 && s.ghost) { c.globalAlpha = 1; c.fillStyle = s.ghost; c.fillText(g.ch, x + g.x, y); }
        if (k > 0) { c.globalAlpha = k; c.fillStyle = litColor; c.fillText(g.ch, x + g.x, y + rise); }
      }
      c.globalAlpha = 1;
      x += L.width + space;
    }
  });
  c.restore();
  return box;
}
