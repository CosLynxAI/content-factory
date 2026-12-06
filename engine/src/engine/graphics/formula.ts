// A formula set as TeX sets it, written on as it is said, and one formula turning into the next: a tiny TeX
// ported from animate's styles/math/kit.js (texLayout, writeTex, texBox, transformTex; MIT, (c) 2026 cth9191) into
// the house's colours, in TeX's own face (CMU Serif: Computer Modern): italic for a variable, roman for a number, a
// function's name, a bracket and an operator; TeX's medium space round a binary operator and thick space round a
// relation (none round a sign: a minus that opens a group); a superscript and a subscript at 0.6 of the size, a fraction's terms at 0.8
// over and under its bar on the maths axis. Colour codes the quantities as animate's math style does (manim's
// constants, QUANTITY): each quantity one colour, kept in the formula, on the figure, in its labels and readouts
// (`color`); or one quantity in the accent (the one the line is about) and the rest in the type's colour. Every token has an id (its text and which one of that text it is, or the id
// it is given), so formulaMorph glides each token to the token of the same id in the next formula: a term that
// stays is carried to its new place, one whose text changes crossfades as it travels, the rest fade.
//
//   const A = [mathVar('A'), '=', mathVar('P'), '(', mathNum('1'), '+', mathVar('r', { accent: true }), ')', mathVar('', { sup: 't' })];
//   const lay = drawFormula(c, A, { x: SAFE.left, y: 700, size: 112, t: tf, t0: this.said('grows'), on: 'ink' });
//   formulaMorph(c, A, B, { x: SAFE.left, y: 700, size: 112, t: tf, t0: this.said('doubles'), on: 'ink' });
import { F, font, layout, missingGlyphs } from '../type';
import { markCanvas } from '../legible';
import { clamp, lerp, EASE, DUR, STAGGER } from '../util';
import { logEnter } from '../motionlog';
import { swatch, typeColor, type Surface } from './swatch';

/** A variable (italic) or an upright term: a number, a function's name (ln, sin), a symbol; with its scripts. */
export interface MathTerm { s: string; it?: boolean; sup?: string; sub?: string; accent?: boolean; id?: string; color?: string }
/** A formula's token: an operator or a bracket as a string ('+', '=', '−', '×', '≈', '('), a term, a fraction, or extra space (em). */
export type MathToken = string | MathTerm | { frac: [MathToken[], MathToken[]]; accent?: boolean; id?: string; color?: string } | { sp: number };

/** Manim's colour constants for quantities (animate's styles/math: red, green, yellow, blue first), on a near-black stage. */
export const QUANTITY = { red: '#FC6255', green: '#83C167', yellow: '#F7D96F', blue: '#58C4DD', teal: '#5CD0B3', gold: '#F0AC5F', purple: '#9A72AC', pink: '#D147BD', orange: '#FF862F', maroon: '#C55F73' } as const;
export type QuantityColor = keyof typeof QUANTITY;

/** A formula token as params write it: an operator string, { v } a variable (italic), { n } an upright term, { frac: [num, den] }, each with sup, sub, q (its quantity: coloured by `colors`) and id. */
export type MathParam = string | { v?: string; n?: string; sup?: string; sub?: string; q?: string; id?: string; frac?: [MathParam[], MathParam[]] };

/** A quantity's colour: a QUANTITY name or a '#RRGGBB' (undefined for anything else). */
export const quantityColor = (c: unknown): string | undefined => (typeof c !== 'string' ? undefined : (Object.hasOwn(QUANTITY, c) ? QUANTITY[c as QuantityColor] : /^#[0-9a-f]{6}$/i.test(c) ? c : undefined));

/** Tokens from params (MathParam[]): a quantity's colour from `colors` (its key to a QUANTITY name or a '#RRGGBB'); anything else is left out. */
export function mathTokens(list: unknown, colors: Record<string, string> = {}): MathToken[] {
  const one = (t: unknown): MathToken | null => {
    if (typeof t === 'string') return t;
    if (!t || typeof t !== 'object') return null;
    const o = t as Exclude<MathParam, string>, color = o.q ? quantityColor(colors[o.q]) : undefined, id = o.id || undefined;
    if (Array.isArray(o.frac) && o.frac.length === 2) return { frac: [mathTokens(o.frac[0], colors), mathTokens(o.frac[1], colors)], ...(color ? { color } : {}), ...(id ? { id } : {}) };
    const s = typeof o.v === 'string' ? o.v : typeof o.n === 'string' ? o.n : null;
    if (s === null) return null;
    return { s, it: typeof o.v === 'string', ...(o.sup ? { sup: String(o.sup) } : {}), ...(o.sub ? { sub: String(o.sub) } : {}), ...(color ? { color } : {}), ...(id ? { id } : {}) };
  };
  return Array.isArray(list) ? list.map(one).filter((x): x is MathToken => x !== null) : [];
}

export const mathVar = (s: string, o: Omit<MathTerm, 's' | 'it'> = {}): MathTerm => ({ s, it: true, ...o });
export const mathNum = (s: string, o: Omit<MathTerm, 's' | 'it'> = {}): MathTerm => ({ s, it: false, ...o });

/**
 * The face of a run: TeX's own (CMU Serif), a variable in italic and everything else upright; a sign Computer Modern
 * never drew (≈, ∞) is set in Bodoni Moda, the nearest high-contrast serif, so it is never the browser's fallback. A
 * Greek letter is set in the roman, slanted as TeX's maths italic draws it when it is a variable (CMU's italic Greek is
 * the text Greek), its θ the closed one TeX draws (CMU's θ is the text Greek ϑ; its IPA θ, at U+F149, is TeX's).
 */
const GREEK = /^[α-ω]+$/, SLANT = 0.21;
const faceOf = (text: string, it: boolean) => { const f = F.tex(it && !GREEK.test(text)); return missingGlyphs(f, text).length ? F.serif(500, it) : f; };
/** Binary operators take a medium space either side, relations a thick one (TeX: 4/18 and 5/18 em). */
const BINARY = '+−-×·∓±', RELATION = '=≈<>≤≥∝≠→';
const SPACE = { binary: 4 / 18, relation: 5 / 18, thin: 3 / 18 }, PUNCT = ',;';
/** A script's size, and a fraction's terms', as a share of the formula's. */
const SCRIPT = 0.6, FRAC = 0.8;
/** The maths axis (a fraction's bar, a minus) above the baseline, in ems. */
const AXIS = 0.27;

/** One glyph run of a laid-out formula (x, y: from its origin on the baseline), or a fraction's bar. */
export interface MathItem { text: string; x: number; y: number; size: number; w: number; it: boolean; accent: boolean; id: string; bar?: boolean; color?: string }
export interface MathLayout { items: MathItem[]; w: number; top: number; bottom: number; text: string }

const isOp = (t: MathToken): t is string => typeof t === 'string';

/** The formula laid out at `size` px, its origin on the baseline at its left (ids: a token's own, else its text and which one of that text it is). */
export function formulaLayout(tokens: MathToken[], size: number): MathLayout {
  const items: MathItem[] = [], seen = new Map<string, number>(), text: string[] = [];
  const next = (base: string, own?: string) => {
    if (own) return own;
    const k = (seen.get(base) ?? -1) + 1;
    seen.set(base, k);
    return `${base}#${k}`;
  };
  const put = (s: string, x: number, y: number, sz: number, it: boolean, accent: boolean, id: string, color?: string) => {
    const w = layout(s, faceOf(s, it), sz).width;
    if (s) items.push({ text: s, x, y, size: sz, w, it, accent, id, ...(color ? { color } : {}) });
    return w;
  };
  let x = 0, top = -size * 0.75, bottom = size * 0.25, prev: MathToken | null = null;
  for (const tk of tokens) {
    if (typeof tk === 'object' && 'sp' in tk) { x += tk.sp * size; continue; }
    if (isOp(tk)) {
      // (a sign that opens the formula or a group, or follows an operator, takes no space: −x, (−1)
      const sign = prev === null || (isOp(prev) && (prev === '(' || BINARY.includes(prev) || RELATION.includes(prev)));
      const pad = BINARY.includes(tk) && !sign ? SPACE.binary * size : RELATION.includes(tk) ? SPACE.relation * size : 0;
      // (punctuation takes a thin space after it, as TeX sets a list: v = 40, d = 1600)
      const after = PUNCT.includes(tk) ? SPACE.thin * size : pad;
      x += pad + put(tk, x + pad, 0, size, false, false, next(tk)) + after;
      text.push(pad ? ` ${tk} ` : after ? `${tk} ` : tk);
    } else if ('frac' in tk) {
      const id = next('frac', tk.id), num = formulaLayout(tk.frac[0], size * FRAC), den = formulaLayout(tk.frac[1], size * FRAC);
      const bw = Math.max(num.w, den.w) + size * 0.24, axis = -size * AXIS, nb = axis - size * 0.2, db = axis + size * 0.2 - den.top;
      // (a term given its own id keeps it inside a fraction, so a morph carries it in or out of one)
      const inner = (g: MathItem) => (g.id.includes('#') ? `${id}:${g.id}` : g.id);
      x += size * 0.08;
      // (a fraction's colour is its terms' that have none of their own, and its bar's)
      const fc = (g: MathItem) => (g.color ?? tk.color ? { color: g.color ?? tk.color } : {});
      for (const g of num.items) items.push({ ...g, x: x + (bw - num.w) / 2 + g.x, y: nb + g.y, accent: g.accent || !!tk.accent, id: inner(g), ...fc(g) });
      items.push({ text: '/', x, y: axis, size, w: bw, it: false, accent: !!tk.accent, id, bar: true, ...(tk.color ? { color: tk.color } : {}) });
      for (const g of den.items) items.push({ ...g, x: x + (bw - den.w) / 2 + g.x, y: db + g.y, accent: g.accent || !!tk.accent, id: inner(g), ...fc(g) });
      top = Math.min(top, nb + num.top);
      bottom = Math.max(bottom, db + den.bottom);
      x += bw + size * 0.08;
      text.push(`(${num.text})/(${den.text})`);
    } else {
      const id = next(tk.s || tk.sup || tk.sub || 'term', tk.id), accent = !!tk.accent, it = tk.it ?? false;
      // (an upright unit after a figure is set off by a thin space: 900 m, 40 m/s)
      if (!it && /^[A-Za-zµΩ]/.test(tk.s) && prev && !isOp(prev) && !('frac' in prev) && !('sp' in prev) && /\d$/.test(prev.s + (prev.sup ?? ''))) x += SPACE.thin * size;
      // (an italic letter leans past its advance: a hair more room before its script or the next token)
      x += put(tk.s, x, 0, size, it, accent, id, tk.color) + (it && tk.s ? size * 0.04 : 0);
      let adv = 0;
      // (a variable's scripts are maths letters too, italic; a number's are upright)
      if (tk.sup) { adv = Math.max(adv, put(tk.sup, x, -size * 0.42, size * SCRIPT, it, accent, id, tk.color)); top = Math.min(top, -size * 1.05); }
      if (tk.sub) { adv = Math.max(adv, put(tk.sub, x, size * 0.2, size * SCRIPT, it, accent, id, tk.color)); bottom = Math.max(bottom, size * 0.4); }
      x += adv ? adv + size * 0.03 : 0;
      text.push(`${tk.s}${tk.sup ? `^${tk.sup}` : ''}${tk.sub ? `_${tk.sub}` : ''}`);
    }
    prev = tk;
  }
  return { items, w: x, top, bottom, text: text.join('').replace(/\s+/g, ' ').trim() };
}

export interface FormulaStyle {
  /** The formula's left (align 'left', the default), centre or right, and its baseline. */
  x: number;
  y: number;
  /** Its size (px): 72 and up, so its scripts stay over 40 px. */
  size: number;
  /** The frame's time, and when it is written on (its word; undefined: already up). */
  t: number;
  t0?: number;
  align?: 'left' | 'center' | 'right';
  on?: Surface;
  alpha?: number;
}

/** A laid-out formula placed on screen: its items at their own x, y, and its box. */
export interface FormulaPlaced extends MathLayout { x0: number; y: number; box: [number, number, number, number] }

const placed = (L: MathLayout, s: Pick<FormulaStyle, 'x' | 'y' | 'align'>): FormulaPlaced => {
  const x0 = s.align === 'center' ? s.x - L.w / 2 : s.align === 'right' ? s.x - L.w : s.x;
  return { ...L, x0, y: s.y, items: L.items.map((g) => ({ ...g, x: x0 + g.x, y: s.y + g.y })), box: [x0, s.y + L.top, x0 + L.w, s.y + L.bottom] };
};

/** An item's ink: its quantity's colour, else the accent or the type's. */
const inkOf = (g: MathItem, sw: ReturnType<typeof swatch>) => g.color ?? (g.accent ? sw.accentType(1) : sw.type(1));

/** Draws one item at (x, y) in `css`, `k` its arrival (0..1). */
function drawItem(c: CanvasRenderingContext2D, g: MathItem, x: number, y: number, size: number, css: string, k = 1) {
  if (k <= 0) return;
  if (g.bar) {
    c.strokeStyle = css; c.lineWidth = Math.max(2, size * 0.045); c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + g.w * k, y); c.stroke();
    return;
  }
  const face = faceOf(g.text, g.it);
  c.font = font(face, size); c.fillStyle = css;
  if (!GREEK.test(g.text)) { c.fillText(g.text, x, y); return; }
  // (in TeX's face, a variable slanted about its baseline, its foot where the roman's is, and its θ the closed one;
  // the fallback serif draws its own italic and has no glyph at U+F149)
  const tex = face === F.tex(false);
  c.save(); c.translate(x, y); if (g.it && tex) c.transform(1, 0, -SLANT, 1, 0, 0); c.fillText(tex ? g.text.replace(/θ/g, '\uF149') : g.text, 0, 0); c.restore();
}

/**
 * The formula written on from t0, in reading order: each glyph run (a term, an operator, a script, a fraction's bar)
 * rising into place over DUR.move on EASE.enter, the whole set landing within 0.5 s (STAGGER.set), a bar drawn
 * across; marked once the last has landed. Returns where it stands (formulaBox finds a term in it).
 */
export function drawFormula(c: CanvasRenderingContext2D, tokens: MathToken[], s: FormulaStyle): FormulaPlaced {
  const L = placed(formulaLayout(tokens, s.size), s), sw = swatch(s.on ?? 'ink'), n = L.items.length, gap = STAGGER.set(n);
  const done = s.t0 === undefined ? -Infinity : s.t0 + gap * Math.max(0, n - 1) + DUR.move;
  logEnter('formula', 'type', s.t0, done, { text: L.text });
  c.save();
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  L.items.forEach((g, i) => {
    const k = s.t0 === undefined ? 1 : EASE.enter(clamp((s.t - s.t0 - i * gap) / DUR.move));
    if (k <= 0) return;
    c.globalAlpha = (s.alpha ?? 1) * Math.min(1, k * 1.4);
    drawItem(c, g, g.x, g.y + (g.bar ? 0 : (1 - k) * s.size * 0.18), g.size, inkOf(g, sw), g.bar ? k : 1);
  });
  if (s.t >= done && (s.alpha ?? 1) >= 1) mark(c, L, s);
  c.restore();
  return L;
}

/**
 * Each term marked by its own ink, its line the formula (read as one): a box round the whole formula is mostly
 * paper between thin strokes, and its contrast would measure the paper. An operator or a bracket is not marked:
 * it is drawn in the terms' colour and reads with them. (Called inside the drawing's save: alphabetic, left.)
 */
function mark(c: CanvasRenderingContext2D, L: FormulaPlaced, s: FormulaStyle) {
  const sw = swatch(s.on ?? 'ink');
  for (const g of L.items) {
    if (g.bar || BINARY.includes(g.text) || RELATION.includes(g.text) || '()[]'.includes(g.text)) continue;
    c.font = font(faceOf(g.text, g.it), g.size);
    const m = c.measureText(g.text);
    markCanvas(c, { text: g.text, line: L.text, box: [g.x - m.actualBoundingBoxLeft, g.y - m.actualBoundingBoxAscent, g.x + m.actualBoundingBoxRight, g.y + m.actualBoundingBoxDescent], color: typeColor(s.on, inkOf(g, sw)), family: faceOf(g.text, g.it), kind: 'label', size: g.size });
  }
}

/** The screen box of the tokens with id `id` in a placed formula (for a brace, a ring, a callout on a term); null when it has none. */
export function formulaBox(L: FormulaPlaced, id: string): [number, number, number, number] | null {
  const its = L.items.filter((g) => g.id === id);
  if (!its.length) return null;
  return [Math.min(...its.map((g) => g.x)), Math.min(...its.map((g) => g.y - (g.bar ? 2 : g.size * 0.72))), Math.max(...its.map((g) => g.x + g.w)), Math.max(...its.map((g) => g.y + (g.bar ? 2 : g.size * 0.22)))];
}

/**
 * Formula `from` turning into `to` from t0 over `dur` (default DUR.hero) on EASE.move: each token travels to the
 * token of the same id (its size and colour with it); one whose text changes crossfades as it travels, from its old
 * place to its new; a token only `from` has fades over the first half, one only `to` has over the second. Before t0
 * it is `from` (drawn whole), after `to`, each marked while it stands. Returns `to` placed.
 */
export function formulaMorph(c: CanvasRenderingContext2D, from: MathToken[], to: MathToken[], s: Omit<FormulaStyle, 't0'> & { t0?: number; dur?: number }): FormulaPlaced {
  const dur = s.dur ?? DUR.hero, A = placed(formulaLayout(from, s.size), s), B = placed(formulaLayout(to, s.size), s), sw = swatch(s.on ?? 'ink');
  logEnter('formula', 'move', s.t0, (s.t0 ?? 0) + dur, { from: A.text, to: B.text });
  const u = s.t0 === undefined ? 1 : EASE.move(clamp((s.t - s.t0) / dur)), alpha = s.alpha ?? 1;
  const ink = (g: MathItem) => inkOf(g, sw);
  const groups = (L: FormulaPlaced) => { const m = new Map<string, MathItem[]>(); for (const g of L.items) m.set(g.id, [...(m.get(g.id) ?? []), g]); return m; };
  const mid = (gs: MathItem[]) => [(Math.min(...gs.map((g) => g.x)) + Math.max(...gs.map((g) => g.x + g.w))) / 2, gs.reduce((a, g) => a + g.y, 0) / gs.length];
  const GA = groups(A), GB = groups(B);
  c.save();
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  const draw = (g: MathItem, x: number, y: number, size: number, css: string, a: number) => {
    if (a <= 0.003) return;
    c.globalAlpha = alpha * a;
    drawItem(c, g, x, y, size, css);
  };
  for (const id of new Set([...GA.keys(), ...GB.keys()])) {
    const a = GA.get(id), b = GB.get(id);
    if (a && b && a.length === b.length && a.every((g, i) => g.text === b[i]!.text && !!g.bar === !!b[i]!.bar)) {
      // (carried: the same glyphs to their new place, a colour or a face that changes crossfading on the way)
      a.forEach((g, i) => {
        const h = b[i]!, x = lerp(g.x, h.x, u), y = lerp(g.y, h.y, u), size = lerp(g.size, h.size, u);
        // (a fraction's bar carried into a wider or narrower fraction takes its new length on the way)
        if (g.bar) draw({ ...g, w: lerp(g.w, h.w, u) }, x, y, size, ink(h), 1);
        else if (ink(g) === ink(h) && g.it === h.it) draw(g, x, y, size, ink(g), 1);
        else { draw(g, x, y, size, ink(g), 1 - u); draw(h, x, y, size, ink(h), u); }
      });
    } else if (a && b) {
      // (rewritten: the old glyphs travel toward the new ones' place and fade, the new arrive from the old place)
      const [ax, ay] = mid(a), [bx, by] = mid(b);
      for (const g of a) draw(g, g.x + (bx - ax) * u, g.y + (by - ay) * u, g.size, ink(g), 1 - clamp(u * 1.6));
      for (const g of b) draw(g, g.x + (ax - bx) * (1 - u), g.y + (ay - by) * (1 - u), g.size, ink(g), clamp(u * 1.6 - 0.6));
    } else if (a) for (const g of a) draw(g, g.x, g.y, g.size, ink(g), 1 - clamp(u * 2));
    else for (const g of b!) draw(g, g.x, g.y, g.size, ink(g), clamp(u * 2 - 1));
  }
  if (alpha >= 1 && (u <= 0 || u >= 1)) mark(c, u <= 0 ? A : B, s);
  c.restore();
  return B;
}

const FN: Record<string, (...a: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp,
  ln: Math.log, log: Math.log10, log10: Math.log10, log2: Math.log2, floor: Math.floor, ceil: Math.ceil, round: Math.round, min: Math.min, max: Math.max, pow: Math.pow,
};

/**
 * An expression as params write it ('P * (1 + r)^t', '0.5 * g * t^2', 'sin(x) + 2'), read once into a function of its
 * variables: numbers, names (a missing one reads 0; pi and e built in), + − * / ^ (right to left), a leading minus,
 * brackets and Math's functions (sin cos tan asin acos atan sqrt abs exp ln log log2 floor ceil round min max pow).
 * Nothing else: no property, call or assignment of JavaScript reaches it. Throws on what it cannot read.
 */
export function mathExpr(src: string): (vars: Record<string, number>) => number {
  const toks = String(src).replace(/−/g, '-').replace(/×|·/g, '*').match(/\d*\.?\d+(?:e[+-]?\d+)?|[A-Za-z_][A-Za-z_0-9]*|\*\*|[-+*/^(),]|\S/g) ?? [];
  let i = 0;
  type Fn = (v: Record<string, number>) => number;
  const fail = (why: string): never => { throw new Error(`mathExpr: ${why} in "${src}"`); };
  const peek = () => toks[i], take = (t?: string) => { const x = toks[i++]; if (t !== undefined && x !== t) fail(`expected "${t}"`); return x; };
  const atom = (): Fn => {
    const t = take();
    if (t === undefined) return fail('it ends early');
    if (t === '(') { const e = sum(); take(')'); return e; }
    if (t === '-') { const e = power(); return (v) => -e(v); }
    if (t === '+') return power();
    if (/^\d|^\./.test(t)) { const n = Number(t); return () => n; }
    if (/^[A-Za-z_]/.test(t)) {
      if (peek() === '(') {
        const f = Object.hasOwn(FN, t) ? FN[t]! : fail(`no function ${t}`);
        take('(');
        const args: Fn[] = [];
        if (peek() !== ')') { args.push(sum()); while (peek() === ',') { take(','); args.push(sum()); } }
        take(')');
        const variadic = t === 'min' || t === 'max';
        if (args.length < (variadic ? 1 : f.length) || (!variadic && args.length !== f.length)) fail(`wrong number of arguments to ${t}`);
        return (v) => f(...args.map((a) => a(v)));
      }
      const name = t;
      if (name === 'pi') return () => Math.PI;
      if (name === 'e') return () => Math.E;
      return (v) => (Object.hasOwn(v, name) ? Number(v[name]) : 0);
    }
    return fail(`"${t}"`);
  };
  const power = (): Fn => {
    const b = atom();
    if (peek() === '^' || peek() === '**') { take(); const x = unary(); return (v) => b(v) ** x(v); }
    return b;
  };
  const unary = (): Fn => (peek() === '-' ? (take(), ((e) => (v: Record<string, number>) => -e(v))(power())) : power());
  const product = (): Fn => {
    let a = unary();
    while (peek() === '*' || peek() === '/') { const op = take(), b = unary(), l = a; a = op === '*' ? (v) => l(v) * b(v) : (v) => l(v) / b(v); }
    return a;
  };
  const sum = (): Fn => {
    let a = product();
    while (peek() === '+' || peek() === '-') { const op = take(), b = product(), l = a; a = op === '+' ? (v) => l(v) + b(v) : (v) => l(v) - b(v); }
    return a;
  };
  const e = sum();
  if (i < toks.length) fail(`"${toks[i]}" left over`);
  return e;
}

/** A number as the style sets it: `digits` after the point (default: up to 2, none trailing), thousands grouped, a true minus. */
export function mathFmt(v: number, digits?: number): string {
  if (!Number.isFinite(v)) return '–';
  const magnitude = Math.abs(v), s = magnitude.toLocaleString('en-US', digits === undefined ? { maximumFractionDigits: 2 } : { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return Math.round(magnitude * 10 ** (digits ?? 2)) === 0 ? s : v < 0 ? `−${s}` : s;
}

/** manim's there_and_back: out on smooth and back again (a hop, a blink). */
const thereBack = (u: number) => { const x = clamp(u) < 0.5 ? clamp(u) * 2 : 2 - clamp(u) * 2; return x * x * (3 - 2 * x); };

/**
 * The pi hero that watches the math (ported from animate's styles/math/kit.js piHero, MIT, (c) 2026 cth9191): a
 * pi-shaped character in manim's blue, its feet at (x, y), `s` times its 130 px height, its pupils on `look` (screen
 * px), blinking on its own (by frame, deterministic), hopping by `hop` (0..1, there and back), mood 'calm' | 'wow' |
 * 'happy'. Drawn in the context's own px.
 */
export function piHero(c: CanvasRenderingContext2D, x: number, y: number, s: number, o: { look?: [number, number]; mood?: 'calm' | 'wow' | 'happy'; hop?: number; frame?: number; alpha?: number } = {}) {
  const al = clamp(o.alpha ?? 1);
  if (al <= 0 || s <= 0) return;
  const mood = o.mood ?? 'calm', body = '#2E86AB', edge = '#1C5A75', TAU = Math.PI * 2;
  y -= 34 * s * thereBack(o.hop ?? 0);
  const ph = ((o.frame ?? 0) + 23) % 66, blink = ph < 5 ? thereBack(ph / 5) : 0;
  c.save(); c.globalAlpha *= al; c.translate(x, y); c.scale(s, s);
  c.fillStyle = body; c.strokeStyle = edge; c.lineWidth = 3; c.lineJoin = 'round';
  // legs: the left one curls outward, the right one kicks
  c.beginPath(); c.moveTo(-46, -96); c.lineTo(-14, -96); c.quadraticCurveTo(-12, -40, -24, -8); c.quadraticCurveTo(-36, 6, -58, -2); c.quadraticCurveTo(-42, -40, -46, -96); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(12, -96); c.lineTo(42, -96); c.quadraticCurveTo(36, -40, 52, -12); c.quadraticCurveTo(58, 4, 32, 0); c.quadraticCurveTo(10, -30, 12, -96); c.fill(); c.stroke();
  // the bar
  c.beginPath(); c.moveTo(-66, -98); c.quadraticCurveTo(-68, -124, -44, -124); c.lineTo(52, -126); c.quadraticCurveTo(72, -126, 68, -108);
  c.quadraticCurveTo(64, -94, 48, -95); c.lineTo(-50, -92); c.quadraticCurveTo(-64, -90, -66, -98); c.fill(); c.stroke();
  // eyes on the bar, the pupils toward `look`
  const er = mood === 'wow' ? 18 : 15, ey = -136 - (er - 15);
  let lx = 0, ly = 0;
  if (o.look) { const dx = o.look[0] - x, dy = o.look[1] - (y - 136 * s), d = Math.hypot(dx, dy) || 1; lx = dx / d; ly = dy / d; }
  for (const ex of [-14, 18]) {
    c.fillStyle = '#FFFFFF'; c.strokeStyle = '#000000'; c.lineWidth = 2;
    c.beginPath(); c.ellipse(ex, ey, er, er * (1 - blink * 0.92), 0, 0, TAU); c.fill(); c.stroke();
    if (blink < 0.5) {
      const pr = mood === 'wow' ? 6.5 : 7.5, px = ex + lx * (er - pr - 2), py = ey + ly * (er - pr - 2);
      c.fillStyle = '#000000'; c.beginPath(); c.arc(px, py, pr, 0, TAU); c.fill();
      c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(px + 2.4, py - 2.4, 2.2, 0, TAU); c.fill();
    }
  }
  // the mouth, on the bar
  c.strokeStyle = '#0b2430'; c.fillStyle = '#0b2430'; c.lineWidth = 3.2; c.lineCap = 'round';
  if (mood === 'wow') { c.beginPath(); c.ellipse(4, -107, 6.5, 8, 0, 0, TAU); c.fill(); }
  else { const k = mood === 'happy' ? 7 : 3.5; c.beginPath(); c.moveTo(-8, -110); c.quadraticCurveTo(4, -110 + k * 1.6, 16, -110); c.stroke(); }
  c.restore();
}
