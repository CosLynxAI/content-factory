// EXAMPLE (a starting point, not a look): CEL: THE STORY'S ONE ACTION AS AN ANIME SHOT. The story's one action played as an anime shot (graphics/cel.ts,
// its stage, and celFigure.ts): a hero (an object built from parts, an everyday object from the objects kit turned to
// cel, a figure acting, or a figure with parts) staged in a place in three planes (its light behind the hero, the
// far silhouettes hazed toward it, the mid props on stepped ground with the hero's shadow and reflection, near-black
// framing of the place's own things, its weather), the whole frame filled. On `hitWord` the action lands as a
// sakuga hit: the moving part travels in on twos, smeared along its own path, the impact frames drawn from the staged
// planes (ink and paper flipping on ones), a colour frame in bloom, the cut back to colour, the crack spreading; then,
// 0.6 s on, the break: the cut in, the part it breaks framed whole and as large as the frame holds it (else 1.7x on
// where it struck), rolled, its one drawing held through two thirds of a second of impact frames on twos (positive,
// negative: Kokuyō 56-57 s), the script turning, its shards thrown out and left hanging in the air, still turning,
// the debris drifting, its chips hanging pale in the air, the lens fringing, pushing slowly; a cracked part splits
// along the blow and falls open; then, 2 s on (a shot 3.2 s or more past the hit), the cut back out to the whole
// thing broken in its place, rolled the other way. The crack runs from where the moving part met it, along the blow.
// The place is a painted background (the brush's tooth in its planes, mist between them); the hero and its parts are
// flat cels. Params only: a builder who writes these gets a staged, moving shot.
// THE HERO IS THE SUBJECT'S OWN THING, drawn close and as it really looks: the box is the one part where the action
// happens, not the whole place (a mousetrap's bar on its coiled spring over the catch and the bait; a match head on
// the striker's grit; a bell's clapper in its mouth), filling the box, every part it has
// at its real proportions in 8-20 parts (polys traced from its true silhouette, never discs and bars standing in),
// named where the hit acts on it; never a symbol, an icon, a diagram, a chart, an arrow or a target standing for it.
// A part that drives another is drawn meshing with it (a gear's teeth profiled as a poly and in the chain or gear it
// turns, a valve's stem in its body), and the hit lands where the load breaks it.
// The hit is the mechanism mid-action: the one physical thing that happens (the bar snaps down, the head flares, the
// clapper strikes), `move` on the part that travels into it and `hit.part` on the part it breaks. A subject that is
// a place or a force (wind, a flood, a crowd) is that place with the thing it acts on as the hero (a sail, a tree, a
// door), the hit what the force does to it. An action that breaks nothing (a shot pouring, a lid blown off, a body
// swinging round its orbit) is drawn as that action, never a forced crack: `move` it ('pour', or 'fly' or 'swing'
// with `after` to carry it on past the hit) and set `hit.effect` 'none'; the hit is then the moment it lands or lets go.
// also: `Drawings` (a shot's limited animation: which drawing shows at t, changed on frame boundaries, each held at least
//   `hold` frames) and `DRAWING_BUDGET` ({shot: 3, sakuga: 8}: the distinct drawings a shot may hold; a fourth is refused in
//   the browser log)
// with: a real photo's subject or the brand's logo as the hero: `celObject(c, s, key, (g) =>
//   g.drawImage(mediaCanvas(cut), ...))` (a lift-gate cut-out; any kit's drawing too: a chart, a rig, a sticker); the
//   colour script from the channel: `colorScript(id, colors)` with its roles, the accent on the practicals; depth
//   parallax: `cam.apply(c, t, CEL_DEPTH.far)` per plane under one `Cam2D`, or the stage's `holdPush`; the hero on a
//   path: drawn at `pointAtLength(...)` in its hero callback; the impact frame as the cut: `flashAt(t, cut)` or
//   `negativeHit()` (seams.ts), a `smear` carrying into the next beat; the hero thrown past the lens: its layer into
//   `pass`; what emits (`practical`, `glow`, `lightCone`, `corona`) writes the glow pass, so a `Flare` at a practical's
//   place (`new Flare().render(r, out, {at, t})`) burns as one light.
// options: celStage {place, t, cam (each plane parallaxes at its CEL_DEPTH), seed, side, dim (lights out before a hit),
//   pan (px panned past a hero running on the spot), hero, ink (the impact frame's picture)}; sakuga {pause, black,
//   action, on, smears (0-2 smear frames), hold}; impact {pattern (letters P N C G A in order), on, veil (the colour's
//   surge back), bloom, dim (anticipation frames darker), threshold (the two-tone's), shake (px)}.
// params: {
//   place?: 'city' | 'industry' | 'harbour' | 'hall' | 'room' | 'kitchen' | 'forest' | 'mountain' | 'desert' | 'field' |
//     'space' | 'sea' | 'close' (default 'city'; 'close' is an object close up on a bokeh of far lights),
//   script?: 'indigo' | 'eclipse' | 'noon' | 'festival' (the colour script it opens in; default 'indigo'; 'eclipse'
//     puts a black eclipse with its corona behind the hero), flip?: the script the hit turns it to (default 'none':
//     one palette the whole shot), side?: 'left' | 'right' (the light's side of the hero; default 'right'),
//   beat?: 'establish' | 'sakuga' | 'aftermath' (default 'sakuga': the hit; 'establish' holds the place before it,
//     'aftermath' after it),
//   hero: { parts?: Part[], object?: { kind: 'doorKey' | 'battery' | 'bankCard' | 'phone' | 'laptop' |
//     'wifiRouter' | 'envelope' | 'mug' | 'deskLamp' | 'parcelBox' | 'bottle' | 'smartwatch' | 'charger' | 'receipt' |
//     'earbudsCase', size?: number (share of the hero box, 0.7), name?: string, ...that object's own options },
//     figure?: Figure }: at least one; the hero's box is a square 760 px standing on y 1400 in the middle of the stage's sheet (CEL_SHEET: 1920 tall, as wide as the frame's shape; the camera sets it under the words down to SAFE.bottom (the safe area's foot, under the captions), the place running on under the band),
//     its units 0..1 across and 0 (top) .. 1 (foot) down,
//   Part: { name?: string, shape: 'box' | 'disc' | 'ring' | 'tri' | 'dome' | 'bar' | 'cyl' | 'poly', at?: [u, v] (its
//     centre), size?: [w, h] (a bar's thickness first), from?/to?: [u, v] (a bar's ends), pts?: [u, v][] (a poly),
//     angle?: degrees, tone?: 'body' | 'dark' | 'light' | 'metal' | 'accent' | 'glow' (glow is the one light and
//     blooms), detail?: 'panels' | 'ribs' | 'grille' | 'rivets' | 'bands' | 'glass' | 'lights', repeat?: { n,
//     around?: [u, v] (radial copies: bolts, spokes, blades) | step?: [du, dv] (a row) }, hole?: a ring's hole share,
//     text?: its lettering, set on its face (a keycap's, a type slug's, a sign's: with copies, one character each when
//     it has as many; a letter is drawn as text, never traced as polys) }:
//     back to front, every part the thing really has (a dish's feed and struts, a dam's gate and its water), named
//     when it moves or breaks,
//   Figure: { action?: 'swing' | 'flip' | 'leap' | 'reach' | 'throw' | 'push' | 'lift' | 'stand' (its key drawings
//     round the hit: ready, 4 frames of anticipation the other way, the action on twos smeared, the contact on the
//     hit's word, the follow-through, the hold; 'leap' runs in on a panning place first), outfit?: 'coat' | 'jacket' |
//     'apron' | 'suit' | 'hoodie', hair?: 'short' | 'long' | 'tied' | 'cap' | 'helmet' | 'chef', prop?: 'none' |
//     'pan' | 'sword' | 'hammer' | 'bag' | 'parcel' | 'phone' | 'torch', scarf?: boolean, tone?/trim?: a Part tone,
//     facing?: 'left' | 'right' (default toward the light), at?: [u, v] (its foot, default [0.5, 1]; with hang, its
//     near hand), height?: share of the box (0.95), hang?: boolean (a climber hanging by the hand), run?: boolean (it
//     runs on the spot under a panning place the whole shot), toss?: boolean (what its pan holds flips up on the
//     hit and is caught) },
//   move?: { part: string (a named Part), kind: 'swing' | 'spin' | 'slide' | 'drop' | 'fly' | 'pour', by?: degrees
//     (swing, spin: how far it turns into the hit) or [du, dv] (slide; pour: the way it runs, default down), or a
//     drop's height, pivot?: [u, v] (swing, spin), from?: [u, v] (fly: where it comes from, off the frame by
//     default), after?: how much further it carries on past the hit, a share of its travel (0; a lid blown off its
//     clamp 2, a body carried on along its orbit 1) }: the part as drawn is where it is on the hit; it backs off
//     the other way first (the anticipation), travels there over the last 6 frames before it, on twos, its smear its
//     own swept outline, then carries on `after`, smeared, slowing. 'pour' draws the part out from its back end
//     along `by` (a stream, a jet, a beam of light) until it is whole on the hit; with `after` (any), it runs 2.5 s
//     and then lets go, draining from its back end,
//   hit?: { at?: [u, v] (where it lands; default the moving part's leading edge, or the figure's blade, hand or
//     foot), part?: string (the named Part it breaks), effect?: 'crack' | 'glow' | 'shatter' | 'burst' | 'none', or
//     a list of them ('crack' a fissure in the part, 'glow' that fissure with the light behind showing through it,
//     'shatter' the part breaking into thrown shards, 'burst' debris and sparks; default 'burst') },
//   hitWord?: string (the hit lands on it; else 1.2 s in: give the shot 2-3 s of its held place before it),
//   breakWord?: string (the break lands on it; best left out: it then follows the hit by 0.6 s, the crack's own time),
//   text?: string (the key words, set at the top as they are said, else just before the hit),
//   after?: string (a second line landing with the hit, in the practical), seam?: 'dip' (the beat before dips into this) }
// Its words stand above the hero at the top of the safe area on the side away from the light (the factory captions the
// narration in its band under the picture's middle); the picture fills the frame, framed on what the hero's parts draw. The beat as it is seen: every
// action, breaking or not, lands on a flash of two-tone impact frames at the hit, over within about a second; then the
// cut-in, in colour, close on what it acted on, the shards or the stream still in flight; then the aftermath, cut back
// out wider and rolled the other way, the part split open or in shards, the script turned, the blow's path still hanging
// in the air as a slash of light (a pour or a hit with effect 'none' leaves none). Give the shot 3.6 s or more
// after the hit, so the aftermath is held long enough to read.
// The parts are the device's real working parts, as it is built: where the work happens (a card on the reader's face,
// a beam through the fingertip, a key in its lock) is in plain view, nothing drawn over it.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { seamInto, dip } from '../engine/seams';
import { clamp, lerp, frameIdx, smootherstep, TAU } from '../engine/util';
import { FPS, W, H, K, TK } from '../format';
import { SAFE } from '../engine/spoken';
import { readNeed } from '../engine/legible';
import {
  Cam2D, SCRIPTS, IMPACT, holdPush, scriptAt, impactAt, impactFrame, speedLines, motionSmear, arcSmear, strikeArc, crackWeb, shards, debris, sparkField, shockRing, celType, celPaint,
  celStage, celParts, celObject, heroBox, CEL_SHEET, partOutline, copiesOf, heroTone, CEL_PLACES, PART_SHAPES, HERO_TONES,
  celFigure, skeleton, poseAt, figureAction, ACTIONS, leadShape, leadTip, blinkAt, smearing, OUTFITS, HAIRS, PROPS,
  boolParam, isNum,
  doorKey, battery, bankCard, phone, laptop, wifiRouter, envelope, mug, deskLamp, parcelBox, bottle, smartwatch, charger, receipt, earbudsCase,
  type ColorScript, type ImpactOpts, type CelPlace, type CelPart, type PartPose, type StageLight, type FigureSpec, type FigureAction, type FigureKey, type FigureLead,
} from '../engine/graphics';

type P = [number, number];
type Rect = [number, number, number, number];
type Effect = 'crack' | 'glow' | 'shatter' | 'burst' | 'none';
const F = 1 / FPS;
/** How long the moving part travels into the hit (frames, on twos). */
const TRAVEL = 6;
/**
 * The break after the hit (s): the crack spreads, then the thing gives way. Kept short so the impact's flash stays a
 * flash: its frames are over by the hit + 1.3 s, the colour cut-in carries the flight, the cut back out follows it.
 */
const BREAK = 0.6;
/** The break's strobe: Kokuyō's second of impact frames on threes, its drained grey frames played as two-tone (a grey frame stills as a flat poster). */
const STROBE: ImpactOpts = { ...IMPACT.strobe, pattern: 'PPNPNPNPNP', on: 2 };
/** A running figure's pan, px a second. */
const RUN = 950;
/** The stage's sheet (1920 tall, as wide as the frame's shape) and the zoom that fits it to the frame: the camera frames the sheet, its zoom times Z. */
const SW = CEL_SHEET.w, SH = CEL_SHEET.h, Z = CEL_SHEET.z;
/** The top of the hero's room on screen: under the words (`text` and `after`). */
const ROOM_TOP = SAFE.top + 240 * K;

// the objects kit's drawings a hero may be (each drawn at its size and turned to cel)
type ObjectFn = (c: CanvasRenderingContext2D, x: number, y: number, size: number, o?: Record<string, unknown>) => unknown;
const OBJECTS: Record<string, ObjectFn> = { doorKey, battery, bankCard, phone, laptop, wifiRouter, envelope, mug, deskLamp, parcelBox, bottle, smartwatch, charger, receipt, earbudsCase } as unknown as Record<string, ObjectFn>;

const oneOf = <T extends string>(v: unknown, list: readonly T[], what: string, fallback: T): T => {
  if (v === undefined || v === null || v === '') return fallback;
  if (!list.includes(v as T)) throw new Error(`example-cel: ${what} "${String(v)}" is not one of ${list.join(', ')}`);
  return v as T;
};
const uv = (v: unknown, fallback: [number, number]): [number, number] => (Array.isArray(v) && v.length >= 2 && v.every(isNum) ? [Number(v[0]), Number(v[1])] : fallback);
const scriptOf = (id: unknown, fallback: ColorScript): ColorScript => (id === undefined ? fallback : (SCRIPTS as Record<string, ColorScript>)[String(id)] ?? (() => { throw new Error(`example-cel: script "${String(id)}" is not one of ${Object.keys(SCRIPTS).join(', ')}`); })());

interface Move { part: string; kind: 'swing' | 'spin' | 'slide' | 'drop' | 'fly' | 'pour'; by?: number | [number, number]; pivot?: [number, number]; from?: [number, number]; after: number }
interface Fig extends FigureSpec { action: FigureAction; facing: 1 | -1; at: [number, number]; height: number; hang: boolean; run: boolean; toss: boolean }

export default class ExampleCel extends Scene {
  override handlesTransition = true;
  private layer = new Layer2D();
  private place!: CelPlace;
  private beat!: 'establish' | 'sakuga' | 'aftermath';
  private hit = 0;
  private broke: number | undefined;
  private open!: ColorScript;
  private flip: ColorScript | null = null;
  private side: -1 | 1 = 1;
  private box: Rect = heroBox();
  private parts: CelPart[] = [];
  private object: { kind: string; size: number; name: string; opts: Record<string, unknown> } | null = null;
  private fig: Fig | null = null;
  private keys: FigureKey[] = [];
  private move: Move | null = null;
  private effects: Effect[] = ['burst'];
  private target: string | undefined;
  private hitAt: P | null = null;
  private wordsAt: number | undefined;
  /** The break's strobe, cut short when the quiet after it would be less than the words need to be read in. */
  private strobe: ImpactOpts = STROBE;
  /** When the camera cuts in on the hit (sakuga only). */
  private cutAt: number | undefined;
  private cam!: Cam2D;

  override init() {
    const P = this.ctx.params, s = this.ctx.start, e = this.ctx.end;
    this.place = oneOf(P.place, CEL_PLACES, 'place', 'city');
    this.beat = oneOf(P.beat, ['establish', 'sakuga', 'aftermath'] as const, 'beat', 'sakuga');
    this.side = P.side === 'left' ? -1 : 1;
    this.open = scriptOf(P.script, SCRIPTS.indigo);
    this.flip = P.flip === undefined || P.flip === 'none' ? null : scriptOf(P.flip, SCRIPTS.eclipse);
    // (said() finds a word up to 0.2 s before the entry: a hit there would come before the shot)
    this.hit = Math.max(s + 0.35, this.said(P.hitWord) ?? s + Math.min(1.2, 0.45 * (e - s)));
    // the break: the hit's crack gives way BREAK s on (or on its own word), its one drawing held through a strobe of impact frames
    this.broke = this.beat === 'sakuga' ? this.said(P.breakWord) ?? this.hit + BREAK : undefined;
    const hero = (P.hero ?? {}) as Record<string, unknown>;
    this.parts = (Array.isArray(hero.parts) ? hero.parts : []).map((p: CelPart, i: number) => {
      oneOf(p?.shape, PART_SHAPES, `hero.parts[${i}].shape`, 'box');
      oneOf(p?.tone, HERO_TONES, `hero.parts[${i}].tone`, 'body');
      return p;
    });
    if (hero.object && typeof hero.object === 'object') {
      const { kind, size, name, ...opts } = hero.object as Record<string, unknown>;
      if (!OBJECTS[String(kind)]) throw new Error(`example-cel: hero.object.kind "${String(kind)}" is not one of ${Object.keys(OBJECTS).join(', ')}`);
      this.object = { kind: String(kind), size: clamp(Number(size ?? 0.7), 0.2, 1.2), name: String(name ?? 'object'), opts };
    }
    if (hero.figure && typeof hero.figure === 'object') {
      const f = hero.figure as Record<string, unknown>;
      this.fig = {
        action: oneOf(f.action, Object.keys(ACTIONS) as FigureAction[], 'hero.figure.action', 'stand'),
        outfit: oneOf(f.outfit, OUTFITS, 'hero.figure.outfit', 'jacket'), hair: oneOf(f.hair, HAIRS, 'hero.figure.hair', 'short'), prop: oneOf(f.prop, PROPS, 'hero.figure.prop', 'none'),
        scarf: boolParam('example-cel', 'hero.figure.scarf', f.scarf) ?? false, tone: f.tone ? oneOf(f.tone, HERO_TONES, 'hero.figure.tone', 'body') : undefined, trim: f.trim ? oneOf(f.trim, HERO_TONES, 'hero.figure.trim', 'accent') : undefined,
        facing: f.facing === 'left' ? -1 : f.facing === 'right' ? 1 : this.side, at: uv(f.at, (boolParam('example-cel', 'hero.figure.hang', f.hang) ?? false) ? [0.5, 0.2] : [0.5, 1]), height: clamp(Number(f.height ?? 0.95), 0.2, 1.3),
        hang: boolParam('example-cel', 'hero.figure.hang', f.hang) ?? false, run: (boolParam('example-cel', 'hero.figure.run', f.run) ?? false) || f.action === 'leap', toss: boolParam('example-cel', 'hero.figure.toss', f.toss) ?? false,
      };
      const a = this.fig.action;
      this.keys = this.beat === 'sakuga' ? figureAction(a, this.hit, { from: s - 1 }) : this.beat === 'establish' ? figureAction(a, e + 10, { from: s - 1 }).slice(0, 1) : [{ at: s - 1, pose: ACTIONS[a].follow }];
    }
    if (!this.parts.length && !this.object && !this.fig) throw new Error('example-cel: hero needs parts, an object or a figure');
    if (P.move && typeof P.move === 'object') {
      const m = P.move as Record<string, unknown>;
      if (!this.parts.some((p) => p.name === m.part)) throw new Error(`example-cel: move.part "${String(m.part)}" names no part (${this.parts.map((p) => p.name).filter(Boolean).join(', ') || 'none named'})`);
      this.move = { part: String(m.part), kind: oneOf(m.kind, ['swing', 'spin', 'slide', 'drop', 'fly', 'pour'] as const, 'move.kind', 'fly'), after: clamp(Number(m.after ?? 0), 0, 6), by: Array.isArray(m.by) ? uv(m.by, [0, 0.3]) : m.by === undefined ? undefined : Number(m.by), pivot: m.pivot ? uv(m.pivot, [0.5, 0.5]) : undefined, from: m.from ? uv(m.from, [-0.6, 1.3]) : undefined };
    }
    const hit = (P.hit ?? {}) as Record<string, unknown>;
    const eff = Array.isArray(hit.effect) ? hit.effect : [hit.effect ?? 'burst'];
    this.effects = eff.map((x) => oneOf(x, ['crack', 'glow', 'shatter', 'burst', 'none'] as const, 'hit.effect', 'burst'));
    // (nothing to break: no strobe after the hit, so the hold stays in colour with its words up)
    if (this.effects.every((x) => x === 'none') && P.breakWord === undefined) this.broke = undefined;
    this.target = typeof hit.part === 'string' ? hit.part : undefined;
    // (an unmatched name leaves a generic impact while the narrated part stays whole)
    const named = [...this.parts.map((p) => p.name), this.object?.name].filter((n): n is string => !!n);
    if (this.target !== undefined && !named.includes(this.target)) throw new Error(`example-cel: hit.part "${this.target}" names no part (${named.join(', ') || 'none named'})`);
    if (hit.at) { const [u, v] = uv(hit.at, [0.5, 0.5]); this.hitAt = [this.box[0] + u * this.box[2], this.box[1] + v * this.box[3]]; }
    const text = P.text ? String(P.text) : '';
    this.wordsAt = text ? this.said(text) ?? (this.beat === 'sakuga' ? Math.max(s, this.hit - 0.9) : s + 0.3) : undefined;
    // (a word is up as long as it takes to read it: a strobe that leaves the shot's end less quiet than that loses its last letters, down to four)
    const need = Math.max(0, ...[P.text, P.after].filter(Boolean).map((w) => readNeed(String(w))));
    const calm = () => { let q = s; for (let t = this.hit; t < e; t += F) if (this.loud(t)) q = t + F; return q; };
    while (this.broke !== undefined && (this.strobe.pattern ?? '').length > 4 && e - calm() < need) this.strobe = { ...this.strobe, pattern: this.strobe.pattern!.slice(0, -1) };
    // the camera: the hold push on a calm beat; locked a little closer for the hit (the drawings do the moving)
    // (framed on what is drawn, not the nominal box: a flat or narrow thing still fills the frame's middle, its place round it)
    const pts = this.object || this.fig ? [] : this.parts.flatMap((p) => Array.from({ length: copiesOf(p) }, (_, i) => partOutline(p, this.box, i)).flat());
    const [x0, y0, x1, y1] = pts.length ? [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))] : [this.box[0], this.box[1], this.box[0] + this.box[2], this.box[1] + this.box[3]];
    // (the hero in its room, under the words down to SAFE.bottom (the safe area's foot, under the captions): the camera looks down the
    // sheet past its foot, where the place's ground and near plane run on)
    const z0 = clamp(Math.min((SW * 0.78) / Math.max(1, x1 - x0), (SH * 0.56) / Math.max(1, y1 - y0), (SAFE.bottom - ROOM_TOP) / Z / Math.max(1, y1 - y0)), 0.8, 1.6);
    const mid: P = [(x0 + x1) / 2, (y0 + y1) / 2], lift = ((ROOM_TOP + SAFE.bottom) / 2 - H / 2) / (z0 * Z);
    const start = { x: clamp(mid[0], SW / 2 / z0, SW - SW / 2 / z0), y: clamp(mid[1] - lift, SH / 2 / z0, SH + 300 - SH / 2 / z0), z: z0 };
    if (this.beat === 'sakuga') {
      // the hold pushing in to the hit, locked for it (the drawings do the moving), a slow push onto where it struck,
      // then the cut in on the break (html-anime-camera: closer by cutting), its impact frames already close, rolled on the part it breaks
      const [k0, k1] = holdPush(s, this.hit - TRAVEL * F, mid, { from: start, by: 1.04 }), held = { t: this.hit + 0.15, x: k1.x, y: k1.y, z: k1.z, move: 0.15 };
      const hp = this.hitPoint(), cutAt = this.cutAt = this.broke ?? this.hit + BREAK;
      // (a named struck part is framed whole, as large as the frame holds it: a letter fills it, a gear and its crank stay in it)
      const tp = this.parts.filter((p) => p.name === this.target).flatMap((p) => Array.from({ length: copiesOf(p) }, (_, i) => partOutline(p, this.box, i)).flat());
      let close;
      if (tp.length) {
        const [a0, b0, a1, b1] = [Math.min(...tp.map((q) => q[0])), Math.min(...tp.map((q) => q[1])), Math.max(...tp.map((q) => q[0])), Math.max(...tp.map((q) => q[1]))];
        // (never less than a quarter closer than the hold, aimed toward where it struck: a part as big as the hero still gets a cut-in)
        const zc = clamp(Math.min((SW * 0.6) / Math.max(1, a1 - a0), (SH * 0.4) / Math.max(1, b1 - b0)), z0 * 1.25, 3.2), m = clamp((zc / z0 - 1.25) / 0.5);
        close = this.closeKey(cutAt, [lerp(hp[0], (a0 + a1) / 2, m), lerp(hp[1], (b0 + b1) / 2, m)], zc, 140);
      } else {
        // (else aimed between where it struck and the hero's middle, never lower than two thirds down it: below that the near plane fills the close)
        const tc = this.object && this.target === this.object.name ? this.ux(0.5, 0.55) : hp, aim: P = [lerp((hp[0] + tc[0]) / 2, mid[0], 0.35), lerp((hp[1] + tc[1]) / 2, mid[1], 0.35)];
        close = this.closeKey(cutAt, [aim[0], Math.min(aim[1], this.box[1] + this.box[3] * 0.65)], Math.max(1.7, z0 * 1.3));
      }
      // (then, with the time for it, the cut back out: the whole thing broken in its place, rolled the other way, the
      // shards settling; the aftermath is another picture from the cut-in, never the same close held on)
      const wideAt = e - cutAt > 2.6 ? cutAt + 2 : undefined, closeEnd = wideAt === undefined ? Math.max(e, cutAt + 1) : wideAt - F;
      const out = { x: start.x, y: start.y, z: Math.max(1, z0 * 0.9) }, wide = wideAt === undefined ? [] : [{ ...out, t: wideAt, r: -0.1 * this.side, move: 1e-3 }, { ...holdPush(wideAt, e, mid, { from: out, by: 1.05 })[1]!, r: -0.1 * this.side }];
      this.cam = new Cam2D(onFrame([k0, k1, held, holdPush(held.t, cutAt - F, hp, { from: held, by: 1.04 })[1], close, { ...holdPush(cutAt, closeEnd, hp, { from: close, by: 1.06 })[1]!, r: close.r }, ...wide]), { creep: 0 });
    } else this.cam = new Cam2D(onFrame(holdPush(s, e, mid, { from: start })), { creep: 0 });
  }

  /** The cut-in at t: z on `hp`, rolled toward the light, `hp` `drop` px under the middle (80 screen px), the view kept on the sheet. */
  private closeKey(t: number, hp: P, z: number, drop = 80) {
    const r = 0.14 * this.side, c = Math.cos(r), sn = Math.sin(r), hw = SW / 2 / z, hh = SH / 2 / z;
    const ex = hw * c + hh * Math.abs(sn), ey = hw * Math.abs(sn) + hh * c;
    // (the sheet point at the screen's middle that puts the hit at screen (540, 1040): matchKey's sum)
    const dy = drop / z;
    return { t, x: clamp(hp[0] - dy * sn, ex, SW - ex), y: clamp(hp[1] - dy * c, ey, SH - ey), z, r, move: 1e-3 };
  }

  override dispose() { this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, tf = this.layer.at(f), P = this.ctx.params;
    if (this.layer.stale(tf)) {
      const c = this.layer.ctx;
      this.layer.clear();
      this.draw(c, tf);
      this.layer.upload();
    }
    const to = P.seam === 'dip' ? seamInto(f, out) : out;
    this.ctx.comp.draw(r, this.layer.texture, to);
    if (P.seam === 'dip') dip(r, f, out, { fill: this.open.colors.ink });
    return this.post(f.t);
  }

  // ---- time ----

  /** The impact frames and veils: the hit's flicker (a shake), a veil on the break. */
  private hits(): [number, ImpactOpts][] {
    if (this.beat !== 'sakuga') return [];
    const out: [number, ImpactOpts][] = [[this.hit, { ...IMPACT.flip, shake: 24 }]];
    if (this.broke !== undefined) out.push([this.broke, { ...this.strobe, shake: 14 }]);
    return out;
  }
  /** The impact frame up at t: the hit's flip, or the break's strobe (and whether it is the break's). */
  private letter(t: number) { const a = impactFrame(t, this.hit, IMPACT.flip).letter; return a ?? (this.broke !== undefined ? impactFrame(t, this.broke, this.strobe).letter : null); }
  private breaking(t: number) { return this.broke !== undefined && t >= this.broke; }
  /** True while an impact frame or the surge's first frames are up: the words wait (a two-tone frame leaves them under 3:1). */
  private loud(t: number) { return this.hits().some(([t0, o]) => { const p = impactAt(t, t0, o); return p.twoTone !== undefined || (p.exposure ?? 1) > 1.08; }); }
  private post(t: number) {
    // (after the break the lens fringes as Kokuyō's cracked moon does: the colour split wide at the frame's edge)
    const night = { bloom: 0.5, bloomThreshold: 0.8, bloomRadius: 0.7, halation: 0.06, vignette: 0.36, grain: 0.06, ca: this.breaking(t) ? 1.6 : 0.3 };
    const imp = Object.assign({}, ...this.hits().map(([t0, o]) => impactAt(t, t0, { bloom: night.bloom, ...o }))) as { bloom?: number };
    const reveal = this.broke !== undefined && t >= this.broke && this.effects.includes('shatter') ? 0.5 * Math.pow(0.5, (t - this.broke) / 0.5) : 0;
    return { ...night, ...imp, bloom: (imp.bloom ?? night.bloom) + reveal };
  }
  /** The script at t: the shot's own, turned on the break (over 0.6 s) or cut on the hit as its impact frames end. */
  private scriptAt(t: number) {
    if (!this.flip || this.beat === 'establish') return this.beat === 'aftermath' && this.flip ? this.flip : this.open;
    if (this.beat === 'aftermath') return this.flip;
    const at = this.broke ?? this.hit + impactFrame(t, this.hit, IMPACT.flip).frames * F;
    return scriptAt(t, [{ t: this.ctx.start, script: this.open }, { t: at, script: this.flip, turn: this.broke !== undefined ? 0.6 : 0 }]);
  }
  /**
   * How far the moving part has come, as a sakuga beat: 0 at rest, backing off the other way first (the anticipation,
   * -0.12 over the 0.4 s before it sets off), 1 on the hit after its 6 frames of travel, eased in, then on past it by
   * `move.after` of its travel over 1.8 s, slowing (the follow-through: a lid blown on up, a body carried on along its
   * arc; a pour runs 2.5 s and lets go in its last 40%); `stepped` on the drawing's twos.
   */
  private travel(t: number, stepped: boolean) {
    const after = this.move?.after ?? 0;
    if (this.beat === 'aftermath') return 1 + after;
    if (this.beat === 'establish') return 0;
    const t0 = this.hit - TRAVEL * F, tt = stepped ? t0 + Math.floor((frameIdx(t) - frameIdx(t0)) / 2) * 2 * F : t;
    if (tt < t0) { const a = clamp((tt - (t0 - 0.4)) / 0.4); return -0.12 * a * a * (3 - 2 * a); }
    if (tt < this.hit) { const u = clamp((tt - t0) / (TRAVEL * F)); return lerp(-0.12, 1, u * u); }
    // (a pour runs on 2.5 s, evenly, before it is spent)
    const pour = this.move?.kind === 'pour', v = clamp((tt - this.hit) / (pour ? 2.5 : 1.8));
    return 1 + after * (pour ? v : 1 - (1 - v) ** 2);
  }
  private shatterAt() { return this.effects.includes('shatter') && this.beat !== 'establish' ? (this.beat === 'aftermath' ? this.ctx.start - 1 : this.broke ?? this.hit + 4 * F) : undefined; }

  // ---- the hero ----

  private ux = (u: number, v: number): P => [this.box[0] + u * this.box[2], this.box[1] + v * this.box[3]];
  private moving() { return this.parts.find((p) => p.name === this.move?.part); }
  /** A part's pivot (px): the move's, its repeat's centre, or its own centre. */
  private pivot(p: CelPart): P { return this.ux(...(this.move?.pivot ?? p.repeat?.around ?? p.at ?? [0.5, 0.5])); }
  /** The moving part's pose at t (px): back along its travel by what is left of it. */
  private partPose(name: string, t: number, stepped: boolean): PartPose | undefined {
    const m = this.move, p = this.moving();
    if (!m || !p || m.part !== name) return undefined;
    const rem = 1 - this.travel(t, stepped), k = this.box[2], by = m.by;
    // (a spinning part idles on twos before its travel)
    const idle = m.kind === 'spin' ? (Math.floor((Math.min(t, this.hit - TRAVEL * F) - this.ctx.start) * FPS / 2) * 2 * F) * 0.9 : 0;
    switch (m.kind) {
      case 'spin': return { rot: idle - ((typeof by === 'number' ? by : 140) * Math.PI / 180) * rem, pivot: this.pivot(p) };
      case 'swing': return { rot: -((typeof by === 'number' ? by : 70) * Math.PI / 180) * rem, pivot: this.pivot(p) };
      case 'slide': { const [du, dv] = Array.isArray(by) ? by : [0, -0.3]; return { dx: -du * k * rem, dy: -dv * k * rem }; }
      case 'drop': return { dy: -(typeof by === 'number' ? by : 0.6) * k * rem };
      // (whole on the hit; with `after`, it lets go and drains on from its back end through the follow-through)
      case 'pour': { const [du, dv] = Array.isArray(by) ? by : [0, 1], l = Math.hypot(du, dv) || 1; return { grow: { u: 1 - rem, dir: [du / l, dv / l], back: m.after > 0 ? 0.95 * clamp((-rem / m.after - 0.6) / 0.4) : 0 } }; }
      default: { const at = p.at ?? [0.5, 0.5], [fu, fv] = m.from ?? [at[0] - 1.1 * this.side, at[1] + 0.9]; return { dx: (fu - at[0]) * k * rem, dy: (fv - at[1]) * k * rem }; }
    }
  }
  /** The moving part's outline at t (continuous), for its smear. */
  private movingAt = (t: number): P[] => { const p = this.moving()!; return partOutline(p, this.box, 0, this.partPose(p.name!, t, false)); };
  /** Where the hit lands (px): given, or the leading edge of what travels into it, or the figure's lead tip, or the hero's middle. */
  private hitPoint(): P {
    if (this.hitAt) return this.hitAt;
    if (this.move && this.moving()) {
      const now = this.movingAt(this.hit), before = this.movingAt(this.hit - F), c0 = centre(before), c1 = centre(now);
      let dx = c1[0] - c0[0], dy = c1[1] - c0[1];
      if (Math.hypot(dx, dy) < 1e-3) { dx = 0; dy = 1; }
      return now.reduce((a, q) => (q[0] * dx + q[1] * dy > a[0] * dx + a[1] * dy ? q : a), now[0]!);
    }
    if (this.fig) return leadTip(this.fig, this.figSkeleton(this.hit), this.lead());
    return this.ux(0.5, 0.5);
  }
  private lead(): FigureLead { return this.fig ? ACTIONS[this.fig.action].lead : 'handN'; }
  private figSkeleton(t: number, smooth = false) {
    const g = this.fig!, Hf = this.box[3] * g.height, pose = poseAt(this.keys, t, { smooth });
    return skeleton(pose, this.ux(...g.at), Hf, g.facing, { hang: g.hang });
  }
  /** How far (px) a cracked part's halves stand apart at t: on the break it splits along the blow and opens, so the aftermath is another state from the contact. */
  private splitBy(t: number) {
    if (this.broke === undefined || t < this.broke || this.shatterAt() !== undefined || !this.effects.some((e) => e === 'crack' || e === 'glow') || !this.parts.some((p) => p.name === this.target)) return 0;
    const u = clamp((t - this.broke) / 0.3);
    return this.box[2] * 0.08 * (1 - (1 - u) ** 3);
  }
  /** Draws `draw` twice, each time on one side of the line through the hit along the blow, the sides pushed `by` px apart (by 0: once, whole). */
  private halves(c: CanvasRenderingContext2D, by: number, draw: () => void) {
    if (!by) { draw(); return; }
    const [tx, ty] = this.travelDir(), [hx, hy] = this.hitPoint(), nx = -ty, ny = tx, L = 4000;
    for (const side of [-1, 1]) {
      c.save();
      c.beginPath(); c.moveTo(hx - tx * L, hy - ty * L); c.lineTo(hx + tx * L, hy + ty * L); c.lineTo(hx + tx * L + nx * side * L, hy + ty * L + ny * side * L); c.lineTo(hx - tx * L + nx * side * L, hy - ty * L + ny * side * L); c.closePath(); c.clip();
      // (pushed apart and tipped open from the far side of the blow, a V at the hit: the way a split thing falls open)
      const px = hx + tx * this.box[2] * 0.45, py = hy + ty * this.box[2] * 0.45, a = (side * by) / (this.box[2] * 0.9);
      c.translate(nx * side * by * 0.5 + px, ny * side * by * 0.5 + py); c.rotate(-a); c.translate(-px, -py);
      draw();
      c.restore();
    }
  }
  /** Whether a named part is gone (shattered) at t. */
  private gone(name: string, t: number) { const sa = this.shatterAt(); return sa !== undefined && name === (this.target ?? this.move?.part) && t >= sa; }

  /** The hero at t under the stage's light: its parts (the moving one over its smear), the object, the figure, then what the hit does. */
  private hero(c: CanvasRenderingContext2D, s: ColorScript, L: StageLight, tf: number) {
    const ink = !!L.ink, t = ink && !this.breaking(tf) ? this.hit : tf, mv = this.move?.part;
    const pose = (n: string) => this.partPose(n, t, true), hide = (n: string) => this.gone(n, t);
    const split = this.splitBy(t), tgt = split ? this.parts.filter((p) => p.name === this.target) : [];
    if (this.parts.length) celParts(c, s, this.parts, this.box, L, { t, pose, hide: (n) => hide(n) || n === mv || (split > 0 && n === this.target) });
    if (split) this.halves(c, split, () => celParts(c, s, tgt, this.box, L, { t, pose }));
    if (this.object) {
      const o = this.object, [cx, cy] = this.ux(0.5, 0.55), key = `${o.kind}|${JSON.stringify(o.opts)}|${this.box.join(',')}`;
      if (!hide(o.name)) celObject(c, s, key, (g) => OBJECTS[o.kind]!(g, cx, cy, this.box[2] * o.size, { ...o.opts, on: 'ink' }), { ink });
    }
    // the moving part's smear on its two travelling drawings, under the part itself
    if (mv && !hide(mv)) {
      const k = frameIdx(t) - frameIdx(this.hit);
      if (!ink && !L.reflection && this.beat === 'sakuga' && ((k >= -4 && k < 0) || (this.move!.after > 0 && k >= 0 && k < 10))) { const p = this.moving()!; motionSmear(c, s, this.movingAt, t, { span: 2 * F, seed: 6, glow: 26, echo: bulky(this.movingAt(t)) && this.move!.kind !== 'spin' && this.move!.kind !== 'swing' && p.tone !== 'glow' ? heroTone(s, p.tone ?? 'body') : undefined }); }
      celParts(c, s, this.parts.filter((p) => p.name === mv), this.box, L, { t, pose });
    }
    if (this.fig) this.figure(c, s, L, t);
    // (the break's impact frames draw what is flying too: its shards in the ink)
    if (!L.reflection && (!ink || this.breaking(tf))) this.aftermath(c, s, tf, ink);
  }

  private figure(c: CanvasRenderingContext2D, s: ColorScript, L: StageLight, t: number) {
    const g = this.fig!, sk = this.figSkeleton(t), lead = this.lead();
    // the lead's smear on the two fastest in-betweens, along its own path between the drawings
    if (!L.ink && !L.reflection && this.beat === 'sakuga' && smearing(this.hit, t)) { const at = (tt: number) => leadShape(g, this.figSkeleton(tt, true), lead); motionSmear(c, s, at, t, { span: 2 * F, seed: 9, glow: 22, echo: bulky(at(t)) ? heroTone(s, lead === 'prop' ? 'metal' : 'body') : undefined }); }
    const hold = this.beat !== 'sakuga' || t > this.hit + 0.4 || t < this.hit - 0.6;
    celFigure(c, s, g, sk, L, { t, speed: g.run ? RUN * g.facing : 0, blink: hold && blinkAt(t, 3) });
    if (g.toss && g.prop === 'pan') this.tossed(c, s, L, t, sk);
  }

  /** What the pan holds: on it until the hit, then flipped up over it, turning, and caught 0.9 s later. */
  private tossed(c: CanvasRenderingContext2D, s: ColorScript, L: StageLight, t: number, sk: ReturnType<ExampleCel['figSkeleton']>) {
    const Hf = sk.Hf, tau = this.beat === 'sakuga' ? t - this.hit : -1, air = 0.9;
    // (from the pan at the hit to the pan where it is caught, its apex a quarter of the figure over the higher of them)
    const pan = (tt: number) => leadTip(this.fig!, this.figSkeleton(tt, true), 'prop'), p0 = pan(this.hit), p1 = pan(this.hit + air);
    const at = (tt: number): { p: P; turn: number } => {
      if (tt <= this.hit) { const b = pan(tt); return { p: [b[0], b[1] - Hf * 0.02], turn: 0 }; }
      const u = clamp((tt - this.hit) / air), top = Math.min(p0[1], p1[1]) - Hf * 0.2;
      return { p: [lerp(p0[0], p1[0], u), (1 - u) * (1 - u) * p0[1] + 2 * u * (1 - u) * (2 * top - (p0[1] + p1[1]) / 2) + u * u * p1[1] - Hf * 0.02], turn: u * TAU };
    };
    const shape = (tt: number): P[] => { const { p, turn } = at(tt), rx = Hf * 0.075, ry = Hf * 0.022 + Hf * 0.03 * Math.abs(Math.sin(turn)); return Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * TAU; return [p[0] + Math.cos(a) * rx, p[1] + Math.sin(a) * ry] as P; }); };
    if (L.ink) { c.fillStyle = '#000'; c.beginPath(); shape(t).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); return; }
    if (tau > 0 && tau < 3 * F && !L.reflection) motionSmear(c, s, shape, t, { span: 2 * F, seed: 12, band: 'practical', core: 'line' });
    // (golden: the practical's colour, its browned middle the accent's)
    const sh = shape(t), [cx, cy] = centre(sh);
    celPaint(c, s, { shape: sh, fill: s.colors.practical, shadow: { dir: L.dir, depth: Hf * 0.015 }, outer: Math.max(2, Hf / 140), rim: 3 });
    if (!L.reflection) { c.save(); c.globalAlpha = 0.45; c.fillStyle = s.colors.accent; c.beginPath(); c.ellipse(cx, cy, Hf * 0.04, Hf * 0.011, 0, 0, TAU); c.fill(); c.restore(); }
  }

  /** What the hit leaves: the ring and the sparks, then the cracks, the shards and the debris it asks for. */
  private aftermath(c: CanvasRenderingContext2D, s: ColorScript, tf: number, ink = false) {
    if (this.beat === 'establish') return;
    const hp = this.hitPoint(), h = this.beat === 'aftermath' ? this.ctx.start - 2 : this.hit, k = this.box[2];
    const tgt = this.target ? this.parts.find((p) => p.name === this.target) : undefined;
    const tgtOutline = (): P[] => tgt ? partOutline(tgt, this.box, 0, this.partPose(tgt.name!, tf, true)) : this.objectBox();
    const size = (() => { const o = tgtOutline(); if (!o.length) return k * 0.4; const xs = o.map((q) => q[0]), ys = o.map((q) => q[1]); return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2; })();
    // (the ring kept inside the frame's width, so it is never cut by an edge)
    shockRing(c, s, hp, tf, h, { r0: k * 0.08, r1: clamp(Math.min(hp[0], SW - hp[0]) - 20, k * 0.25, k * 0.75), width: 14, squash: 0.85 });
    sparkField(c, s, hp, tf, h + F, { seed: 31, n: 22, speed: 1100, life: 0.5, gravity: 1100, width: 4 });
    for (const e of this.effects) {
      // (the cracks are the colour frames': on an impact frame they would break the hero's two-tone silhouette into mush)
      if ((e === 'crack' || e === 'glow') && !ink && !(this.shatterAt() !== undefined && tf >= this.shatterAt()!)) {
        const steps = Array.from({ length: 5 }, (_, i) => h + (4 + i * 3) * F), glowing = e === 'glow';
        c.save();
        // (a crack inside what it breaks, in the material itself, never lightning laid over it; a part too small to hold
        // one cracks the hero's body round it, so the hit reads)
        const rings = (size < k * 0.2 || (!tgt && !this.object)) && this.parts.length ? this.parts.filter((p) => !this.gone(p.name ?? '', tf)).flatMap((p) => Array.from({ length: copiesOf(p) }, (_, i) => partOutline(p, this.box, i, this.partPose(p.name ?? '', tf, true)))) : [tgtOutline()];
        if (rings.some((o) => o.length > 2)) { c.beginPath(); for (const o of rings) o.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.clip('nonzero'); }
        // (always a dark fissure split in the material; 'glow' lets the light behind show in a thin hot core down it)
        // (its own web per subject, driven along the blow from where the moving part met it: never one starburst stamped on every hit)
        const [tx, ty] = this.travelDir(), own = [...`${this.target ?? ''}|${this.parts.length}|${this.move?.part ?? ''}`].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 9973, 7);
        const web = { seed: own, dir: Math.atan2(ty, tx), branches: 5, lip: -Math.PI / 2, tendrils: 0, rim: hp, avoid: [[60, 200, SW - 120, 300]] as Rect[] }, R = Math.max(size * 1.1, k * 0.3), wd = Math.max(6, k / 80);
        this.halves(c, this.splitBy(tf), () => {
          crackWeb(c, s, hp, R, tf, steps, { ...web, width: wd, fissure: true });
          if (glowing) crackWeb(c, s, hp, R, tf, steps, { ...web, width: wd * 0.4, glow: 10 });
        });
        c.restore();
      } else if (e === 'shatter') {
        const sa = this.shatterAt(), o0 = tgtOutline(), oc = o0.length ? centre(o0) : hp, grow = clamp((k * 0.3) / Math.max(1, size), 1, 2);
        // (a small part breaks big: its shards cut from its outline grown toward a third of the hero (twice it at most), so they read)
        const o = o0.map(([x, y]): P => [oc[0] + (x - oc[0]) * grow, oc[1] + (y - oc[1]) * grow]);
        // (thrown out and hanging there, still turning, through the aftermath: the frame after the break is the shot's last word)
        // (pieces of the thing itself, in its own colour, thrown on the way the blow went)
        if (sa !== undefined && o.length > 2) shards(c, s, o, tf, sa, { seed: 5, n: 10, v: 700, drag: 2.4, spin: 1.6, fade: 4, role: 'line', rim: 3, gravity: 40, push: this.travelDir(), fill: tgt && !ink ? heroTone(s, tgt.tone ?? 'body') : undefined });
      } else if (e === 'burst') {
        debris(c, s, hp, tf, h + 2 * F, { seed: 19, n: 18, size: [k * 0.02, k * 0.08], speed: 1500, drag: 1.7, gravity: 120, life: 4, light: [this.box[0] + this.box[2] / 2 + this.side * 200, 700], rim: 2.5 });
      }
    }
    // every hit throws its chips on along its own travel, pale and hanging in the air to the end (Kokuyō's shards round the moon)
    if (!this.effects.every((e) => e === 'none')) {
      const [tx, ty] = this.travelDir(), a = Math.atan2(ty, tx);
      debris(c, s, hp, tf, h + F, { seed: 23, n: 12, size: [k * 0.03, k * 0.1], spread: [a - 0.7, a + 0.7], speed: 1300, drag: 2.4, life: 6, role: 'line', rim: 0 });
    }
    if (!ink) this.slash(c, s, tf, h, hp);
  }
  /**
   * The blow's afterimage (html-anime's slashes over the cracked moon and the eclipse): the path the strike took through
   * where it landed, a white-hot ribbon of light (on a paper noon, the accent's), cut on the hit and hanging in the air after it, fading
   * slowly, so a frame seconds on still shows the stroke that did it. A pour, or an action that breaks nothing (a pan's
   * flip), leaves none.
   */
  private slash(c: CanvasRenderingContext2D, s: ColorScript, tf: number, h: number, hp: P) {
    const kind = this.move?.kind;
    if (tf < h || kind === 'pour' || (!this.move && !this.fig) || this.effects.every((e) => e === 'none')) return;
    const k = this.box[2], [tx, ty] = this.travelDir(), u = tf - h;
    // (drawn on in 3 frames along the blow, then held, losing half its light over 3 s)
    const grow = clamp(u / (3 * F)), a = 1 - 0.5 * smootherstep(0.4, 3.4, u);
    let arc: { at: P; r: number; a0: number; a1: number };
    if ((kind === 'swing' || kind === 'spin') && this.moving()) {
      // a part turning into the hit leaves the trail of its far end round its pivot (a blade's, a hammer head's), at
      // least 35 degrees of it, a little past where it struck
      const pv = this.pivot(this.moving()!), far = this.movingAt(this.hit).reduce((m, q) => (Math.hypot(q[0] - pv[0], q[1] - pv[1]) > Math.hypot(m[0] - pv[0], m[1] - pv[1]) ? q : m));
      const by = ((typeof this.move!.by === 'number' ? this.move!.by : kind === 'spin' ? 140 : 70) * Math.PI) / 180, sg = by < 0 ? -1 : 1, aH = Math.atan2(far[1] - pv[1], far[0] - pv[0]);
      arc = { at: pv, r: Math.hypot(far[0] - pv[0], far[1] - pv[1]) * 0.94, a0: aH - sg * Math.max(Math.abs(by), 0.61), a1: aH + sg * 0.12 };
    } else arc = strikeArc([hp[0] - tx * k * 0.95, hp[1] - ty * k * 0.95], [hp[0] + tx * k * 0.45, hp[1] + ty * k * 0.45], 0.16 * this.side);
    c.save();
    c.globalAlpha = a;
    // (on a night sky a white-hot stroke of light added over it, as the source's slashes hang over its moon; on a paper
    // noon painted in the accent, or it would wash out)
    const sky = parseInt(s.colors.sky.slice(1), 16), night = 0.2126 * (sky >> 16) + 0.7152 * ((sky >> 8) & 255) + 0.0722 * (sky & 255) < 110;
    if (night) c.globalCompositeOperation = 'lighter';
    arcSmear(c, s, arc.at, arc.r, arc.a0, arc.a0 + (arc.a1 - arc.a0) * grow, { width: k / 13, echoes: 1, streaks: 5, seed: 41, glow: k / 16, ...(night ? { band: 'line', core: 'line' } : {}) });
    c.restore();
  }
  /** The object's box as an outline (its shards, its cracks' clip). */
  private objectBox(): P[] { const o = this.object; if (!o) return []; const w = this.box[2] * o.size, [cx, cy] = this.ux(0.5, 0.55); return [[cx - w / 2, cy - w / 2], [cx + w / 2, cy - w / 2], [cx + w / 2, cy + w / 2], [cx - w / 2, cy + w / 2]]; }

  // ---- the frame ----

  private draw(c: CanvasRenderingContext2D, tf: number) {
    const s = this.scriptAt(tf), letter = this.beat === 'sakuga' ? this.letter(tf) : null, P = this.ctx.params;
    const pan = this.fig?.run ? RUN * (tf - this.ctx.start) : 0;
    const stage = { place: this.place, t: tf, cam: this.cam, seed: 7, side: this.side, pan, hero: { x: this.box[0] + this.box[2] / 2, size: this.box[2] } };
    const hero = (g: CanvasRenderingContext2D, L: StageLight) => this.hero(g, s, L, tf);
    if (letter && 'PNA'.includes(letter)) {
      // the impact frame's own drawing: the staged planes in ink and paper, the strike along the travel
      const brk = this.breaking(tf), hp = this.cam.toScreen(brk ? tf : this.hit, this.hitPoint()), dir = this.travelDir(), far = 2200;
      const strike: [P, P] | undefined = brk ? undefined : [[hp[0] - dir[0] * far, hp[1] - dir[1] * far], [hp[0] + dir[0] * far * 0.4, hp[1] + dir[1] * far * 0.4]];
      celStage(c, this.open, this.opts('celStage', { ...stage, t: brk ? tf : this.hit, ink: { at: hp, strike, clear: this.box[2] * 0.16 * Z, seed: 17 + (brk ? 0 : frameIdx(tf)), splatter: 10 } }), (g, L) => this.hero(g, this.open, L, tf));
      return;
    }
    celStage(c, s, this.opts('celStage', stage), hero);
    // screen-fixed: the run's streaks, the anticipation's focus lines, the words
    if (this.fig?.run && !letter) speedLines(c, s, tf, { mode: 'parallel', angle: 0, n: 12, weight: [2, 6], on: 1, seed: 4, alpha: 0.3, rect: [0, 520 * Z, W, 1400 * Z] });
    const k = frameIdx(tf) - frameIdx(this.hit);
    // (a thing dropping or flying in: lines along its travel; a swing, a spin or a figure's blow: lines to where it lands)
    const along = this.move && (this.move.kind === 'drop' || this.move.kind === 'fly'), td = this.travelDir();
    if (this.beat === 'sakuga' && along && k >= -4 && k < 0) speedLines(c, s, tf, { mode: 'parallel', angle: Math.atan2(td[1], td[0]), n: 18, weight: [2, 7], on: 1, seed: 5, alpha: 0.45, rect: [(this.box[0] - 60) * Z, (this.box[1] - 300) * Z, (this.box[2] + 120) * Z, (this.box[3] + 300) * Z] });
    else if (this.beat === 'sakuga' && k >= -2 && k < 6) speedLines(c, s, tf, { mode: 'focus', at: this.cam.toScreen(tf, this.hitPoint()), clear: this.box[2] * 0.3 * Z, n: 56, weight: [2, 9], on: 1, seed: 5, alpha: 0.5 });
    // the cut-in's focus lines, aimed at where it struck, on twos, faint: the frame still points at the hit
    if (this.cutAt !== undefined && tf >= this.cutAt) speedLines(c, s, tf, { mode: 'focus', at: this.cam.toScreen(tf, this.hitPoint()), clear: this.box[2] * 0.5 * Z, n: 44, weight: [2, 7], on: 2, seed: 6, alpha: 0.26 });
    if (!this.loud(tf)) {
      // (the words on the side away from the light, in the sky's free space, not stamped in the middle)
      const tx = this.side > 0 ? 80 * K : W - 80 * K, align = this.side > 0 ? 'left' as const : 'right' as const;
      if (P.text) celType(c, s, String(P.text), tx, SAFE.top + 70 * K, tf, this.wordsAt, { size: 84 * K, max: 900 * K, align });
      if (P.after && this.beat !== 'establish') celType(c, s, String(P.after), tx, SAFE.top + 160 * K, tf, this.beat === 'aftermath' ? this.ctx.start : this.hit + 0.4, { face: 'serif', size: 64 * TK, max: 900 * K, align, role: 'practical' });
    }
  }
  /** The way the hit travels (a unit vector): the moving part's last frame, the figure's lead, or down-right. */
  private travelDir(): P {
    let a: P | null = null, b: P | null = null;
    if (this.move && this.moving()) { a = centre(this.movingAt(this.hit - 2 * F)); b = centre(this.movingAt(this.hit)); }
    else if (this.fig) { a = leadTip(this.fig, this.figSkeleton(this.hit - 2 * F, true), this.lead()); b = leadTip(this.fig, this.figSkeleton(this.hit), this.lead()); }
    const dx = a && b ? b[0] - a[0] : 0.6, dy = a && b ? b[1] - a[1] : 0.8, L = Math.hypot(dx, dy);
    return L < 1e-3 ? [0.6, 0.8] : [dx / L, dy / L];
  }
}

/** Whether an outline is bulky (its narrow side over a third of its long one): sliding, dropping or flying, it smears as a solid sweep of its own colour, not a ribbon. */
const bulky = (pts: P[]) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys); return Math.min(w, h) > Math.max(w, h) / 3; };
/** Camera keys framing the sheet, as the frame shows it (their zoom times Z). */
const onFrame = <T extends { z: number }>(keys: T[]): T[] => keys.map((k) => ({ ...k, z: k.z * Z }));
const centre = (pts: P[]): P => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
