// Where an icon comes from: one source order for every screen and diagram, so a product film carries its brand's own
// glyphs, or a set chosen for the film, and never the same stock stroke icons on every product:
//   1. the brand's own icons: public/media/brand/icons.json, captured from its site with the brand kit (lib/brandKit.js iconsOf), each the
//      path data of its own grid with its own stroke, caps and joins. A name the film asks for that the brand drew ('search', 'menu',
//      'arrow-right', or the brand's own word for it, which icon() takes too) draws the brand's glyph.
//   2. a set chosen for the film, useIcons({ weight, radius, set }): Lucide (ISC, strokes on 24, any width) or Phosphor (MIT, filled outlines
//      in light, regular and bold). The film's UI type weight sets the icon's stroke to its stem (the measure: icon stroke over type stem,
//      0.8 to 1.25, is logged with every icon), and its UI radius the caps and joins (a square UI gets butt caps and mitred joins, a round
//      one round) and, when `set` is not named, the set (a soft, round UI takes Phosphor, a square one Lucide).
//   3. glyphs drawn in the kit (ink, iso, a mark's own drawing) when the world is drawn: those calls draw the shape and name no icon.
// Every icon drawn is logged once per source, name and stem (motion log `icon`), so the factory counts how many a brand's own glyphs
// were and how many a set's (lib/filmCheck.js iconNotes).
import { LUCIDE } from './lucide';
import { PHOSPHOR } from './phosphor';
import { scalePath } from './ink';
import { logMotion, motionSpan } from '../motionlog';

/** One of the brand's own icons as the capture wrote it (lib/captureBrowser.js uiIcons, lib/brandKit.js iconsOf). */
export interface BrandIcon { name: string; viewBox: [number, number, number, number]; paths: string[]; stroke: number | null; fill: boolean; cap?: string; join?: string }

const BRAND = new Map<string, { icon: BrandIcon; ps: Path2D[] }>();
const PATHS = new Map<string, Path2D[]>();
let style: { set: 'lucide' | 'phosphor'; weight: number | null; radius: number | null } = { set: 'lucide', weight: null, radius: null };

/** The stroke of a typeface as a share of its em, from its CSS weight (a stem is about 0.09 em at 400 and 0.13 at 700). @internal useIcons' stem match */
export const stemEm = (weight: number) => 0.04 + weight * 0.00013;
// (an icon sits at about 1.45 times the size of the text beside it, so its stroke at `size` matches the stem of text of size / 1.45)
const TEXT_PER_ICON = 1 / 1.45;
// the stroke on a 24 grid that matches the stem of the text beside the icon
const w24 = (weight: number) => stemEm(weight) * TEXT_PER_ICON * 24;
// Phosphor's three weights as a stroke on its 256 grid, in 24-grid units (light 12, regular 16, bold 24 of 256)
const PH_STROKE: Record<'light' | 'regular' | 'bold', number> = { light: (12 / 256) * 24, regular: (16 / 256) * 24, bold: (24 / 256) * 24 };

// The words a brand may call an icon, by the Lucide name the screens use (compared without a prefix such as `icon-` or `ic-`).
const ALIASES: Record<string, string[]> = {
  search: ['magnifying-glass', 'magnifier', 'find'], menu: ['hamburger', 'bars', 'burger'], x: ['close', 'cross', 'dismiss', 'times'], check: ['tick', 'checkmark'],
  'arrow-right': ['next', 'forward'], 'arrow-left': ['back', 'previous'], 'chevron-down': ['caret-down', 'expand'], 'chevron-up': ['caret-up', 'collapse'],
  'chevron-right': ['caret-right'], 'chevron-left': ['caret-left'], settings: ['gear', 'cog', 'preferences'], user: ['person', 'profile', 'account'], house: ['home'],
  mail: ['email', 'envelope'], bell: ['notification', 'notifications'], 'trash-2': ['trash', 'delete'], pencil: ['edit', 'pen'], plus: ['add'], send: ['paper-plane'],
  'message-circle': ['chat', 'comment', 'message'], 'map-pin': ['location', 'pin'], 'circle-check': ['check-circle', 'success'], 'triangle-alert': ['warning', 'alert'],
  info: ['information'], download: ['download-simple'], upload: ['upload-simple'], 'external-link': ['open', 'launch'], play: ['play-circle'], share: ['share-2'],
};
const slug = (s: string) => String(s).toLowerCase().replace(/^(?:icon|ic|i)[-_]/, '').replace(/[-_]?icon$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Loads the brand's own icons (public/media/brand/icons.json) when its kit holds them: the film's init does it once (the engine's init). @internal */
export async function loadIcons() {
  try {
    const r = await fetch('media/brand/icons.json');
    if (!r.ok) return;
    const j = JSON.parse(await r.text()) as { icons?: BrandIcon[] };
    for (const icon of Array.isArray(j.icons) ? j.icons : []) {
      if (!icon?.name || !Array.isArray(icon.paths) || icon.paths.length === 0 || !Array.isArray(icon.viewBox) || icon.viewBox.length !== 4) continue;
      BRAND.set(slug(icon.name), { icon, ps: icon.paths.map((d) => new Path2D(d)) });
    }
  } catch { /* a copy with no brand icons: the set draws them */ }
}

/** The names of the brand's own icons ([] when its kit holds none): the film may ask for any of them by name through icon(). */
export const brandIcons = () => [...BRAND.keys()];

/**
 * Sets the film's icon style once, in an init(): `weight` the CSS weight of its UI type (its stem sets the icons' stroke), `radius` its UI's
 * corner radius as a share of a control's height (0 square, 0.5 a pill: caps and joins follow, and the set when `set` is not named).
 */
export function useIcons(o: { weight?: number; radius?: number; set?: 'lucide' | 'phosphor' } = {}) {
  const radius = Number.isFinite(o.radius) ? o.radius! : null;
  style = { set: o.set ?? (radius !== null && radius >= 0.3 ? 'phosphor' : 'lucide'), weight: Number.isFinite(o.weight) ? o.weight! : null, radius };
}

/** The brand's glyph for `name` (the screens' Lucide name, an alias of it, or the brand's own word), or null. */
function brandFor(name: string) {
  const n = slug(name);
  return BRAND.get(n) ?? (ALIASES[n] ?? []).map((a) => BRAND.get(a)).find(Boolean) ?? null;
}

/** The stroke (px) and the type stem (px) an icon of `size` is drawn at, `stem` null when the film has not said its weight. */
const stemAt = (size: number) => (style.weight === null ? null : stemEm(style.weight) * size * TEXT_PER_ICON);

function note(from: string, name: string, size: number, stroke: number | null) {
  const stem = stemAt(size), span = motionSpan();
  logMotion({ k: 'icon', t: span ? span[0] : 0, from, name, held: BRAND.size > 0, ...(stem !== null && stroke !== null ? { ratio: stroke / stem } : {}) });
}

/**
 * An icon centred on (x, y), `size` px across: the brand's own glyph for the name when the brand drew one, else the film's set (useIcons) at the
 * weight its type asks, else Lucide at `o.width` (on its 24 grid, 2 by default). A name no source has draws a question mark.
 * @internal scenes call screens' icon(), which draws through this
 */
export function drawIcon(c: CanvasRenderingContext2D, name: string, x: number, y: number, size: number, o: { color?: string; width?: number } = {}) {
  const color = o.color ?? '#000';
  const own = brandFor(name);
  c.save();
  if (own) {
    const [vx, vy, vw, vh] = own.icon.viewBox, k = size / Math.max(vw, vh);
    c.translate(x - (vw * k) / 2 - vx * k, y - (vh * k) / 2 - vy * k); c.scale(k, k);
    c.strokeStyle = color; c.fillStyle = color;
    c.lineCap = (own.icon.cap as CanvasLineCap) || 'round'; c.lineJoin = (own.icon.join as CanvasLineJoin) || 'round';
    const w = own.icon.stroke ?? 0;
    c.lineWidth = w || 1;
    for (const p of own.ps) { if (own.icon.fill) c.fill(p); if (w > 0) c.stroke(p); }
    c.restore();
    note('brand', slug(name), size, w > 0 ? w * k : null);
    return;
  }
  const ph = style.set === 'phosphor' ? (PHOSPHOR as Record<string, { light: string; regular: string; bold: string }>)[name] : undefined;
  if (ph) {
    // (the weight whose stroke is nearest the film's stem; regular when the film has not said)
    const want = style.weight === null ? PH_STROKE.regular : w24(style.weight);
    const w = style.weight === null ? 'regular' : (['light', 'regular', 'bold'] as const).reduce((a, b) => (Math.abs(PH_STROKE[b] - want) < Math.abs(PH_STROKE[a] - want) ? b : a));
    PATHS.has(`ph:${name}:${w}`) || PATHS.set(`ph:${name}:${w}`, [new Path2D(ph[w])]);
    c.translate(x - size / 2, y - size / 2); c.scale(size / 256, size / 256);
    c.fillStyle = color;
    for (const p of PATHS.get(`ph:${name}:${w}`)!) c.fill(p);
    c.restore();
    note('phosphor', name, size, (PH_STROKE[w] * size) / 24);
    return;
  }
  let ps = PATHS.get(name);
  if (!ps) {
    const d: readonly string[] = (LUCIDE as Record<string, readonly string[]>)[name] ?? LUCIDE['circle-question-mark'];
    ps = d.map((s) => new Path2D(s)); PATHS.set(name, ps);
  }
  // (Lucide's stroke on its 24 grid: the film's stem when it has said its weight, else the call's width)
  const sq = style.radius !== null && style.radius < 0.12;
  const width = style.weight === null ? o.width ?? 2 : w24(style.weight);
  c.translate(x - size / 2, y - size / 2); c.scale(size / 24, size / 24);
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = sq ? 'butt' : 'round'; c.lineJoin = sq ? 'miter' : 'round';
  for (const p of ps) c.stroke(p);
  c.restore();
  note('lucide', name, size, (width * size) / 24);
}

/**
 * An icon as SVG path data `size` px across, origin at its top left, from the same sources in the same order as drawIcon (the brand's own
 * glyph, else the film's set, else Lucide): for the kits that take path data, `inkPath` (drawn by hand) and `svgPts` (a Morph's outline).
 * Null when no source has the name.
 */
export function iconPath(name: string, size: number): string | null {
  const own = brandFor(name);
  if (own) {
    const [vx, vy, vw, vh] = own.icon.viewBox;
    return own.icon.paths.map((d) => scalePath(d, size / Math.max(vw, vh), [vx, vy])).join(' ');
  }
  const ph = style.set === 'phosphor' ? (PHOSPHOR as Record<string, { regular: string }>)[name] : undefined;
  if (ph) return scalePath(ph.regular, size / 256);
  const d = (LUCIDE as Record<string, readonly string[]>)[name];
  return d ? scalePath(d.join(' '), size / 24) : null;
}
