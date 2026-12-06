// The motion log: what moves in the film and when, one BROWSER LOG line per distinct event, for the factory to
// read after a render (`motion: {...}`, a single line of JSON each). The factory names the reel's sound moments
// from it (lib/sfx.js motionEvents: a sound anchors to `<scene>.<name>`); how the film moves as a whole, its
// pace and the builds that sit, it measures from the pixels (lib/motionPrint.js), never from this log.
// The kit logs itself: every Cam2D logs its moves, its creep, its hits and the match cut it opens on, a MapCam
// its moves and creep; every seam it draws; each side of a carried cut (handoff.ts); a cel shot's
// drawings and its impact frames (graphics/cel.ts); and the
// kit calls that know their arrival time from their own arguments log each element's entrance (grep logEnter for
// them). A scene drawing an element of its own may log it the same way:
//
//   logMotion({ k: 'enter', what: 'ring', how: 'draw', t0: said, t1: said + 0.45, t: said + 0.45 });
//
// The events (extra fields are details):
//   cam    a camera key's move: t0 (its start) .. t1 (the key's t), t = t1; ease ('smooth' | 'snap' | 'push' |
//          'custom'); dist (how far the frame's centre travels, screen px at the arriving zoom); dz (|log(z1/z0)|);
//          dr (|roll change|, rad); peak (when it moves fastest: its ease's steepest point) and vmax (how fast
//          then, screen px a second). A first key, a cut (no move) or a key that changes nothing is not a move.
//          A MapCam's move is one too (via 'MapCam', dr 0).
//   creep  a camera's hold creep (a Cam2D's or a MapCam's): t (its first key), rate (zoom gained per second while
//          a key holds).
//   hit    Cam2D.shake(t0, {px}): t, px.
//   stop   a Cam2D key the plan did not mark (no `still`, no `hold`, not a match cut) where one move comes to rest and the next
//          starts from rest with no hold between: a stop-go-stop path: t. A path that passes its keys at speed (the
//          default) logs none; the factory measures the same from the pixels (breakdown.stopsOf).
//   freeze the picture frozen on a moment (motion.ts freezeTime): t = t0 (the moment), t1 (back on real time,
//          after its thaw), hold (the seconds it stands still): a still the film means.
//   ramp   the picture slowed on a moment (motion.ts rampTime): t = t0 (the moment), t1 (back on real time, after
//          its thaw), span (the seconds it runs slow), speed (0..1 of real time).
//   tempo  a piece of an entry's picture time (motion.ts tempo; its holds log as freeze): kind (ramp, burst, reverse,
//          stutter), t = t0 .. t1 (its span), speed (the picture's speed in it, negative backwards).
//   cadence a clip that plays under 24 fps (media.ts Footage.load, unless its scene asked for that cadence): t (its
//          entry's start), fps, dir.
//   field  a lit gradient's facts on its first frame (graphics/lightField.ts): t, hueFamilies, hueSpan, centred, spill,
//          ditheredStep (filmCheck.fieldNotes states them to the judges).
//   match  a camera opening on matchKey(t, ...): t.
//   pen    an ink drawing going on (graphics/ink.ts drawInk): t (its start), pen, wobble (the px, RMS, its lines wander off the
//          geometry they planned, the hand's and the pen's own together), chosen (true when the film asked for that wobble: a
//          hand over 0, or a pen that wanders by design). The default is the exact shape; lib/filmCheck.js penNotes flags a
//          film whose unchosen wobble averages over 1.5 px.
//   seam   a seam drawn (seams.ts): kind (into, with how: iris, hold, camera, fill or wake, and shape; move's
//          dolly, spin or swoop; pull; relook; implode; travelCut's whip, slide, panels or defocus; peel, with mode:
//          curl, rip or rip split; dip; station, the timeline camera's move between two stations, engine.ts), t0 .. t1 (the overlap), t (its moment, where a sound lands: the middle by
//          default; a lens at 0.85 of the overlap as it grows to cover, a window at 0.4, a pull at 0.25, a relook's
//          drain at 0.6 and its flood at 0.4, a whip at WHIP_CUT (0.65) and a defocus at 0.17 (their swap), an implode as its
//          crush ends, a dip at the cut under its full
//          cover). A relook adds mode and handoff
//          (the hand-off's id), and travelCut's and move's kinds add via: 'travelCut' or 'move'. A relook without a hand-off is drawn as
//          a hard cut and logs no seam.
//   handoff one side of a carried cut (handoff.ts logHandoff, measureHandoff): id, side ('out' | 'in'), t (the
//          cut), x, y and size (the carrier on screen at the cut, px), vx, vy (px/s) and zv (1/s, its growth),
//          ratio (as declared); a carrier not on screen is `lost` with its `why`. The render pairs the two sides
//          (handoffCheck.ts checkHandoffs) and writes the verdicts in the sidecar (`handoffs`).
//   drawing a cel shot's drawing going up (graphics/cel.ts Drawings): id, i (its place among the shot's swaps),
//          t (its first frame): limited animation's swaps, each a landing.
//   impact a cel hit's impact frames (graphics/cel.ts impactAt): t = t0 (the hit's first frame), t1 (the last
//          two-tone frame's end, where the white veil opens), pattern (P, N, G, A letters) and on (frames a letter).
//   enter  an element arriving: what (word, figure, chip, bar, axis, line, ref, band, rows, rescale, label, mark,
//          scrim, item, stamp, unit, share, card, page, pointer, text, code, section, level, flow, pulse, part,
//          carried; the collage kit's tape, cut type, tiles, brush, string, plate and the piece `lay` names; the
//          map's map, region, outline, route, packet and ring; Network's network; ContourField's field; ChipDie's die, block and loupe, Pcb's board;
//          a Morph's shape; the Cutaway's section and ghost; said: the narration's own words set on screen as they are
//          said, t0 .. t1 their span, which the factory's captions leave out), how ('move' | 'fade' | 'scale' |
//          'draw' | 'type' | 'build' | 'pop': its motion as the kit draws it; a Morph
//          'move'), t0 .. t1 (its entrance), t = t1 (a stamp: its strike); `via` names the kit call where `what`
//          alone does not (a Morph's 'morph', 'multiply', 'sankey', 'network route', 'circuitSignal'...).
//          A HyperFrames beat's GSAP tweens are `what: 'beat'` entrances (Footage.load reads the tweens.json hfguard writes beside
//          the beat's frames; `via` is the tweened element, t0 the entry's start plus the tween's own).
//   cue    a HyperFrames page's named moment (its CUES, cues.json beside its frames): name, t (the entry's start plus its page second).
// Every line carries `scene`, the timeline entry it came from ('' outside one). An event of an entry that falls
// outside the entry's own span (a camera key after the entry ends, a word found elsewhere in the film) is never
// on screen and is not logged. Times are rounded to 3 decimals, `rate` to 4 and every other number to 2, so
// float noise never makes a second line of one event: render() runs on every sub-frame and every call site is
// hit again and again with the same event, logged once. At most MAX lines a page load, then one
// `motion: {"k":"capped"}` (the sidecar then says motionCapped). Logging never throws and never changes a pixel.

/** Lines a page load logs at most (then one `{"k":"capped"}`). */
const MAX = 3000;
/** Fields that are film times (3 decimals). */
const TIMES = new Set(['t', 't0', 't1', 'strike', 'peak']);
/** Fields kept finer than 2 decimals (a creep's rate is 0.004/s). */
const FINE = new Set(['rate']);
/** An event this far outside its entry's span still counts as its (a seam's overlap, rounding). */
const SPAN_MARGIN = 0.05;

let scene = '';
let lines = 0;
let capped = false;
const seen = new Set<string>();
/** Each entry's span as the engine set it: [start, end). */
const spans = new Map<string, [number, number]>();

/**
 * The timeline entry being loaded or drawn now (the engine sets it, beside legible.ts's setMarkScene; '' outside
 * one), with its span [start, end): its events outside the span are not logged.
 * @internal
 */
export function setMotionScene(id: string, start?: number, end?: number) {
  scene = id;
  if (id && Number.isFinite(start) && Number.isFinite(end)) spans.set(id, [start!, end!]);
}

/** The timeline entry being loaded or drawn now ('' outside one). @internal */
export function motionScene() { return scene; }

/** The span [start, end) of the entry being loaded or drawn now, or null outside one. @internal */
export function motionSpan(): [number, number] | null { return (scene && spans.get(scene)) || null; }

/** One motion event (see the header). `scene` is added unless the event names its own. */
export interface MotionEvent { k: string; t: number; t0?: number; t1?: number; [key: string]: unknown }

/**
 * Logs one motion event as `motion: {...}` (console.warn, one line), once per distinct event: numbers rounded
 * first (times to 3 decimals), so the same event from every sub-frame is one line. An event without a finite
 * `t` is dropped. Never throws.
 */
export function logMotion(ev: MotionEvent): void {
  try {
    if (capped || !ev || typeof ev.k !== 'string' || !Number.isFinite(ev.t)) return;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(ev)) {
      const v = ev[key];
      if (typeof v === 'number') {
        // (a non-finite detail is left out: JSON would make it null)
        if (!Number.isFinite(v)) continue;
        const p = TIMES.has(key) ? 1000 : FINE.has(key) ? 10000 : 100;
        // (+ 0 turns -0 into 0)
        out[key] = Math.round(v * p) / p + 0;
      } else if (typeof v === 'string') out[key] = v.length > 80 ? `${v.slice(0, 79)}…` : v;
      else if (typeof v === 'boolean') out[key] = v;
    }
    if (!('scene' in out)) out.scene = scene;
    // (an entry's event outside its span is never on screen)
    const span = spans.get(String(out.scene));
    if (span && (ev.t < span[0] - SPAN_MARGIN || ev.t > span[1] + SPAN_MARGIN)) return;
    const line = JSON.stringify(out);
    if (seen.has(line)) return;
    if (lines >= MAX) {
      capped = true;
      console.warn('motion: {"k":"capped"}');
      return;
    }
    seen.add(line);
    lines++;
    console.warn(`motion: ${line}`);
  } catch { /* the log never breaks a frame */ }
}

/** An element's entrance, as the kit logs it: `{ k: 'enter', what, how, t0, t1, t: t1, ...extra }` (nothing without a finite t0). */
export function logEnter(what: string, how: 'move' | 'fade' | 'scale' | 'draw' | 'type' | 'build' | 'pop', t0: number | undefined, t1: number, extra: Record<string, unknown> = {}) {
  if (t0 === undefined || !Number.isFinite(t0)) return;
  logMotion({ k: 'enter', what, how, t0, t1, t: t1, ...extra });
}
