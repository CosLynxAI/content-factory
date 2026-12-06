// EXAMPLE (a starting point, not a look): ANY CAPTURE, PHOTO, RECORDING OR PAGE AS PLANES IN A LIT 3D SPACE (at
// depth, a camera that flies from plane to plane and rests square on each, a pointer that clicks, a field typed into: the launch films' grammar). The product's own
// captures, recordings or a HyperFrames beat's frames of its own DOM (the plan's product lines) stand as planes in a 3D space
// (graphics/uispace.ts UiSpace): turned, at depths; the camera holds the plane it is on and flies to
// the next on its word, the plane it looks at sharp (DepthOfField) and the others softly out of focus; the pointer glides to a
// point of a plane and clicks (it rides the plane as the camera moves), and the field it opens is typed into at a person's pace,
// the text in the plane's own pixels so it turns and blurs with it. The pixels are the product's: a plane is placed and lit,
// never redrawn. A plane's `crop` and the tour's `span` take any part of a
// recording, from its whole screen to one component. Enter and leave it by a seam (`move`: a dolly through the
// screen, a swoop).
// params: { planes: { image?: 'media/<a capture>', lottie?: 'media/<a Lottie .json: the brand's own animation, played from the entry's start, looped when `loop`>', clip?: 'media/<a frames dir: a recording, a HyperFrames beat hf-<beat>>',
//     width?: number (world units, default 1.7), crop?: [x, y, w, h] (source px: the part shown: a component isolated),
//     from?: number (a clip's start, s), glow?: number (1.1-1.4 reads as a lit screen) }[] (1-6),
//   layout?: 'fan' (the planes on an arc, all turned to its middle: default) | 'stack' (a deck, each behind the last) | 'wall' (a grid at slightly different depths),
//   tour?: { plane: number, word?: string (the camera leaves for it on its word), at?: [x, y] (source px held on the middle of the frame),
//     span?: number (source px across the frame: a push into part of it), fill?: number (the plane's whole width over this share of the frame's: 0.86 default; 0.9-0.96 one component as the hero, filling the frame), yaw?: number, pitch?: number (degrees off square-on held at the visit: default 0, the camera turning only while it flies; a plane resting at a slant reads as made),
//     move?: number (the flight, s: 0.9) }[] (the camera's visits in order; none: each plane once, evenly), overview?: false (no establishing shot first),
//   pointer?: { plane: number, at: [x, y] (source px), word: string, click?: boolean }[] (the pointer's stops: it glides from stop to stop),
//   type?: { plane: number, box: [x, y, w, h] (the field, source px), text: string, word: string (it starts), until?: string (it ends: default 1.6 s on),
//     knock?: string (the field's colour: the placeholder goes), on?: 'bone' | 'ink' },
//   dof?: number (the blur of what is off the lens, px; default 10, 0 none), glow?: number (edge glow 0..1, default 0),
//   shadow?: number (the soft shadow each plane casts, 0..1, default 0: 0.5-0.8 on a light ground),
//   ground?: string ('#rrggbb' behind the planes: default the film's ink; on a daylight or studio set, the set's colour),
//   set?, colours?, key?, gobo?, glass? (the lit set: OPTIONS) }
// Its stills: one on a flight (planes in perspective, one sharp), one at the typing. A set with one plane, a component's crop and a
// tour visit with `fill` 0.9+ is the launch-film hero: one piece of the real UI huge and lit in a room.
// options: the lit set (UiSpace.make's UiSetOpts; none: the flat `ground`). set: 'wallpaper' (a soft blurred
// gradient of large drifting colour blobs lit from the key's corner: the planes' own grounds unless `colours` names the brand's) | 'daylight' (a warm near-white set, a window
// key whose gobo shadows drift across the set and the planes alike) | 'studio' (a pale cove lightening to its horizon).
// On a set every plane is lit by one key: a highlight rim on the side facing it, a soft cast shadow set back behind
// it and falling away from it (longer through a window), a contact shadow (`shadow` defaults to 0.5).
// colours: 2-6 wallpaper blob colours, roles or '#rrggbb' (default each plane's own ground, its picture's border: a page on its own paper). key: 'tl' | 'tr' (the key's
// corner, default 'tr': shadows fall down to the left). gobo: 'blinds' | 'leaves' (daylight: what the window throws). glass: true (each
// plane on a frosted translucent pane with a reflection across its face; reads best on daylight). ground: a daylight or studio set's colour.
// The hero: a tour visit's `fill` (the plane's width over that share of the frame's, default 0.86; 0.9-0.96 for one component crop filling
// a 9:16 frame, 0.7-0.8 at 16:9) with `overview: false` and one plane, or a second plane behind it (`layout: 'stack'`) soft in the lens.
// It composes with every pointer, typing, footage and Lottie plane, the DepthOfField, and `ground: 'none'` (no set drawn: it lays over another kit).
import type * as THREE from 'three';
import { Scene, type Frame, type PostOverrides } from '../engine/scene';
import { Layer2D, clearRT, W, H } from '../engine/gl';
import { Stage, DepthOfField } from '../engine/stage';
import { Shots, type Shot } from '../engine/shots';
import { Footage, loadImage, type Media } from '../engine/media';
import { LIN } from '../engine/palette';
import { hexToLinear } from '../engine/util';
import { logEnter } from '../engine/motionlog';
import { UiSpace, uiLayout, plays, type UiLayout, type UiPlaneSpec, type Playing } from '../engine/graphics/uispace';
import { LottieLayer } from '../engine/lottie';
import { cursor, cursorAt, type CursorStop } from '../engine/graphics';

const TILE = 256;

interface Visit { plane: number; word?: string; at?: [number, number]; span?: number; fill?: number; yaw?: number; pitch?: number; move?: number }
interface Stop { plane: number; at: [number, number]; word: string; click?: boolean }

export default class ExampleUiSpace extends Scene {
  private P = this.ctx.params;
  private st = new Stage({ fov: 35 });
  private space!: UiSpace;
  private lotties: LottieLayer[] = [];
  private cam!: Shots;
  /** The pointer's own small tile (a full-frame layer redrawn every sub-frame costs most of the frame), laid on the frame where the pointer is. */
  private tile = new Layer2D(TILE, TILE, 1);
  private dof = (this.P.dof ?? 10) > 0 ? new DepthOfField() : null;

  override async init() {
    const P = this.P, list = (P.planes ?? []) as { image?: string; lottie?: string; loop?: boolean; clip?: string; width?: number; crop?: [number, number, number, number]; from?: number; glow?: number }[];
    if (!list.length) throw new Error('example-uispace: params.planes needs at least one plane ({ image } or { clip })');
    // (plane selectors are zero-based indices into planes[]: an out-of-range one crashes the frame or loses the action)
    const planeAt = (path: string, v: unknown): void => {
      if (v === undefined) return;
      if (!Number.isInteger(v) || (v as number) < 0 || (v as number) >= list.length) throw new Error(`example-uispace: ${path} must be a plane index 0-${list.length - 1}, got ${String(v).slice(0, 20)}`);
    };
    planeAt('type.plane', (P.type as { plane?: unknown } | undefined)?.plane);
    ((P.tour ?? []) as { plane?: unknown }[]).forEach((v, i) => planeAt(`tour[${i}].plane`, v?.plane));
    ((P.pointer ?? []) as { plane?: unknown }[]).forEach((s, i) => planeAt(`pointer[${i}].plane`, s?.plane));
    const typed = P.type?.plane as number | undefined, own = P.set === 'wallpaper' && !P.colours;
    // (a plane typed into is loaded with its canvas, the pixels the text is drawn over)
    const srcs: (Media | Playing)[] = await Promise.all(list.map(async (p, i): Promise<Media | Playing> => {
      if (p.lottie) { const l = await LottieLayer.load(this.ctx.renderer, p.lottie, { width: 1024 }); this.lotties.push(l); return { at: (ct) => l.at(ct, !!p.loop) }; }
      // (a picture whose border the wallpaper reads is loaded with its canvas too)
      return p.clip ? Footage.load(p.clip, { canvas: typed === i }) : loadImage(String(p.image), { canvas: typed === i || own });
    }));
    const widths = list.map((p) => p.width ?? 1.7);
    // (each plane's height, from its crop or its picture: the fan's steps follow the tallest)
    const heights = list.map((p, i) => { const s = srcs[i]!, m = plays(s) ? s.at(p.from ?? 0) : s, c = p.crop ?? [0, 0, m.w, m.h]; return (widths[i]! * c[3]) / c[2]; });
    const pose = uiLayout((P.layout ?? 'fan') as UiLayout, list.length, { width: Math.max(...widths), height: Math.max(...heights) });
    const t0 = this.said(P.type?.word) ?? this.ctx.start + 1.2;
    // (a type or pointer word that resolves nowhere retimes the action to a fixed offset or drops the stop)
    if (P.type && typeof P.type.word === 'string' && P.type.word && this.said(P.type.word) === undefined) console.warn(`example-uispace: type.word '${String(P.type.word).slice(0, 40)}' is not said: typing starts 1.2 s in instead`);
    ((P.pointer ?? []) as Stop[]).forEach((s, i) => { if (typeof s.word === 'string' && s.word && this.said(s.word) === undefined) console.warn(`example-uispace: pointer[${i}].word '${String(s.word).slice(0, 40)}' is not said: the stop is skipped`); });
    // (the type's end and the pointer's stops are read by the clock: an unsaid until, or stops said out of order, give no error)
    if (P.type && typeof P.type.until === 'string' && P.type.until) {
      const u = this.said(P.type.until);
      if (u === undefined) console.warn(`example-uispace: type.until '${P.type.until.slice(0, 40)}' is not said: the typing ends 1.6 s after it starts instead`);
      else if (u <= t0) console.warn(`example-uispace: type.until is said at ${u.toFixed(2)} s, not after typing starts (${t0.toFixed(2)} s): the text is typed at once`);
    }
    const stopAt = ((P.pointer ?? []) as Stop[]).map((s) => this.said(s.word));
    stopAt.forEach((t, i) => { const prev = stopAt.slice(0, i).reverse().find((x) => x !== undefined); if (t !== undefined && prev !== undefined && t <= prev) console.warn(`example-uispace: pointer[${i}].word is said at ${t.toFixed(2)} s, not after the stop before it (${prev.toFixed(2)} s): the pointer's stops are out of order`); });
    const specs: UiPlaneSpec[] = list.map((p, i) => ({ ...pose[i]!, src: srcs[i]!, width: widths[i]!, ...(p.crop ? { crop: p.crop } : {}), ...(p.from !== undefined ? { from: p.from } : {}), ...(p.glow !== undefined ? { glow: p.glow } : {}),
      ...(typed === i ? { type: { box: P.type.box, text: String(P.type.text), t0, t1: this.said(P.type.until) ?? t0 + 1.6, knock: P.type.knock, on: P.type.on } } : {}) }));
    this.space = await UiSpace.make(this.st, this.ctx.renderer, specs, { glow: P.glow, shadow: P.shadow, set: P.set, colours: P.colours, key: P.key, gobo: P.gobo, glass: P.glass, ground: P.set ? P.ground : undefined });
    // the camera: the establishing shot, then each visit, its flight starting on its word (default: each plane once, evenly spread)
    const start = this.ctx.start, end = this.ctx.end, visits: Visit[] = (P.tour as Visit[] | undefined) ?? list.map((_, plane) => ({ plane }));
    const first = P.overview === false ? [] : [this.space.overview(start)];
    const shots: Shot[] = [...first];
    let prevLeave = -Infinity;
    visits.forEach((v, k) => {
      const move = v.move ?? 0.9, said = this.said(v.word), leave = said ?? start + 0.9 + (k * (end - start - 1.6)) / Math.max(1, visits.length);
      if (P.tour && typeof v.word === 'string' && v.word && said === undefined) console.warn(`example-uispace: tour[${k}].word '${v.word.slice(0, 40)}' is not said: the flight starts at ${leave.toFixed(2)} s instead`);
      // (the shots are sorted by time: a visit said before the one above it would swap the order of the tour)
      if (leave <= prevLeave) console.warn(`example-uispace: tour[${k}] flies at ${leave.toFixed(2)} s, not after tour[${k - 1}] (${prevLeave.toFixed(2)} s): the tour is shown in time order, not list order`);
      prevLeave = leave;
      const shot = this.space.frame(v.plane, leave + move, { at: v.at, span: v.span, fill: v.fill, yaw: v.yaw ?? 0, pitch: v.pitch ?? 0, move });
      shots.push(shot);
      logEnter('camera', 'move', leave, leave + move, { via: 'uiSpace' });
    });
    if (!shots.length) throw new Error('example-uispace: no camera shot');
    // (a hold before the first shot when there is no overview: the camera is already there)
    if (!first.length) shots.unshift({ ...shots[0]!, t: start - 1 });
    this.cam = new Shots(shots, { drift: 0.015 });
    // (the pointer's glides, for the motion log: each stop after the first, which it waits at)
    ((P.pointer ?? []) as Stop[]).forEach((s, i) => { const t = this.said(s.word); if (i > 0 && t !== undefined) logEnter('pointer', 'move', t - 0.45, t, { click: !!s.click }); });
  }

  override async prepare(t: number) { await this.space.prepare(t - this.ctx.start); }
  override release() { this.space.release(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget): PostOverrides {
    const r = this.ctx.renderer, P = this.P;
    if (!this.space.backdrop(r, out, this.ctx.comp, f.t)) clearRT(r, out, P.ground ? hexToLinear(String(P.ground)) : LIN.ink);
    this.space.set(f.lpt, f.t);
    const c = this.cam.apply(this.st, f);
    if (this.dof) this.dof.render(r, this.st, out, { at: this.space.focus(c.at), range: 1.6, maxBlur: P.dof ?? 10, blades: 6 });
    else this.st.render(r, out);
    this.space.overlay(r, out, this.ctx.comp, f.t);
    // the pointer, over the planes: it rides its point on the plane as the camera moves
    // (the stops are the plane's points now: the pointer glides between where they are at this frame; it shows from just before its first stop to a second after its last)
    const stops = ((P.pointer ?? []) as Stop[]).map((s): CursorStop => ({ at: this.space.project(s.plane, s.at[0], s.at[1]), t: this.said(s.word), click: s.click })), times = stops.map((s) => s.t).filter((x): x is number => x !== undefined);
    if (times.length && f.t >= Math.min(...times) - 0.65 && f.t <= Math.max(...times) + 1) {
      const p = cursorAt(stops, f.t), key = this.tile.at(f);
      if (this.tile.stale(key)) {
        this.tile.clear();
        // (drawn at the tile's middle, its ripple at the press's time)
        cursor(this.tile.ctx, [{ at: [TILE / 2, TILE / 2], t: p.click ?? 0, click: p.click !== undefined }], f.t, { size: 56 });
        this.tile.upload();
      }
      this.ctx.comp.draw(r, this.tile.texture, out, { scale: [W / TILE, H / TILE], offset: [(W / 2 - p.at[0]) / TILE, (p.at[1] - H / 2) / TILE] });
    }
    return { bloom: 0.25, bloomThreshold: 1.2 };
  }

  override dispose() { for (const l of this.lotties) l.dispose(); this.space.dispose(); this.st.dispose(); this.dof?.dispose(); this.tile.texture.dispose(); }
}

