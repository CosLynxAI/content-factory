/*
 * hfkit.js: the HyperFrames kit's moves (the gate copies it in as vendor/hfkit.js; load it after vendor/gsap.min.js).
 * Every move is put on the one paused timeline (HF.timeline), so a frame is the same however it is reached.
 *   HF.timeline()                   the beat's timeline, its shot's length (HF.seconds; the page still says window.__timelines["main"] = tl itself)
 *   HF.every(fn)                    fn(t) redrawn every frame, after every tween has set its values
 *   HF.data(file)                   a data file of the beat (a Lottie's json, a Rive file) from its script twin
 *   HF.lottie(host, file, o)        a Lottie animation played by the beat's clock (lottie-web), from `at`
 *   HF.rive(canvas, file, o)        a Rive file drawn on the beat's clock (an animation or a state machine, replayed deterministically)
 *   HF.EASE                         the motion system's curves by role (engine/src/engine/motion.ts EASE): enter, enterSoft, move, snap, exit, anticipate, pop, whip, cam, spring, act (a wind-up, an overshoot, a settle: weight)
 *   HF.three(THREE, canvas, o)      a three.js scene drawn each frame from fn(t); HF.building() / HF.built() hold the render for a module or a wasm load
 *   HF.world(THREE, canvas, o)      a lit three.js world on its picture's own ground (HF.edge): a camera on chained keys, the subject's own key light and its soft shadow, a placed reflection, a film finish when chosen; o.model a real object's .glb standing in it
 *   HF.plane(el, clip, o)           el riding a surface tracked in a clip (lift --track): its box on the four corners every frame (HF.quad: the matrix3d)
 *   HF.cutout(host, cut)            a person of footage in front of the page's layers: a second copy of the clip masked each frame by its lift matte
 *   HF.count(el, to, o)             a figure counting while it grows, with the thing it counts (counting-dynamic-scale)
 *   HF.draw(els, o)                 strokes drawn on, measured (svg-path-draw)
 *   HF.fit(g, o)                    a drawing scaled and centred into its card's free space (HF.done fits #hero)
 *   HF.labels(svg, items, o)        each part's name level with it in a column, a leader landing on its outline
 *   HF.flow(path, o)                dots riding a path for the whole beat (what moves through the mechanism)
 *   HF.swarm(shape, o)              particles filling a part and drifting in it (what it holds, as a texture)
 *   HF.dots(el, o)                  a grid of a count, each unit the counted thing's own picture (o.unit) or a dot, the share lit
 *   HF.stipple(el, text, o)         a figure assembled from dots flying in from a cloud (depth-scatter-assemble)
 *   HF.ring(el, parts, o)           a stippled ring of shares drawn round from twelve o'clock (stat ring fill)
 *   HF.bars(el, items, o)           bars growing with their values counting (stat-bars-and-fills)
 *   HF.push(el, o)                  a slow push for the whole beat, so no frame is a settled slide
 *   HF.wipe(el, o)                  a card wiped in over the one before (a ground flip)
 *   HF.arc(el, o)                   a thing thrown or carried on a curve, stretched by its speed and squashed where it lands at speed
 *   HF.keys(el, props)              a chain of key poses passing through each at speed (acting), never stopping at every pose
 *   HF.split(el)                    a line as one span a glyph, for the type moves below
 *   HF.reveal(el, o)                glyphs rising out of their line's mask (or whipping in across), blurred by their own speed, a light sweep, an exit
 *   HF.decode(el, o)                a seeded scramble settling left to right (HF.decodeAt: the same, pure)
 *   HF.ghost(el, o)                 words sharpening in one by one from a blurred ghost
 *   HF.axis(el, o)                  glyphs moving along a variable face's axes (squeezed, growing heavy)
 *   HF.lit(el, o)                   lit type: a vertical fill from the film's roles, a same-tint bloom, a soft drop (a dark halo over footage)
 *   HF.contour(el, o)               the glyphs' own contour, dashed and crawling or solid; the fill going (solid to outline)
 *   HF.track(el, o)                 tracking collapsing as the line scales down, darkening into a colour
 *   HF.swap(el, o)                  a weight swap in one frame, a 2-frame inversion flash, a punch-in
 *   HF.echo(el, o)                  tiny copies of a word drifting out round it and fading
 *   HF.follow(el, o)                words carried by a tracked point or a moving part of the picture
 *   HF.roulette(el, o)              a word wearing many faces or looks on twos before it settles (face roulette, restyle strobe)
 *   HF.highlight(el, o)             a selection, a marker or a box laid behind the words before they are read, the words inked over it
 *   HF.strike(el, o)                a bar struck through words as they are named, a label riding it, the replacement swelling after
 *   HF.handoff(from, to, o)         one letter carried from a word into the next, the next word growing out of it
 *   HF.roll(slot, words, o)         a slot under a fixed lead ticking through words, the queue dim under it (a picker)
 *   HF.unwrite(el, o)               a line deleted glyph by glyph behind a caret, or dissolving into grain
 *   HF.boil(el, o)                  hand lettering thrown up from a flat line, boiling on twos, pushing past its place
 *   HF.halftone(el, o)              glyphs seen through a dot screen, solid to dots or back, part of a word only
 *   HF.select(el, o)                a design tool's selection round words: a box, handles, guides to the frame's edges
 *   HF.slice(el, o)                 a word cut on guides, its bands parting round what shows between, or rebuilt from them
 *   HF.flood(el, o)                 text as a rising mass: rows of lines at two depths under a wave of a surface
 *   HF.digits(el, o)                a figure built digit by digit through slits or pops, one digit hopping to a new value
 *   HF.window(el, o)                a picture seen through huge letters, the camera flying into one
 *   HF.counter(el, value, o)        a plate, steps on twos, the near miss, the value (HF.steps: the schedule, pure)
 *   HF.callout(img, stops, o)       a real capture marked: camera in its px, spotlight, box, leader, label, cursor, click
 *   HF.lockup(line, key, o)         a small line over a key word landing on a bar of light
 *   HF.closeLockup(root, o)         the close as a studio sets it: the line large, signature and footer small, the motif in on the hit, a button, the seam
 *   HF.becomes(prod, pieces, o)     a mark's pieces grow into regions of the product and open it like windows (the logo becomes the product)
 *   HF.type(el, text, o)            characters typed behind a caret, the newest in the accent, a [word] becoming a chip, a cut to the big word
 *   HF.press(el, o)                 a control dipping and springing back
 *   HF.theater(el, phrases, o)      status phrases cross-dissolving in one place, a light sweeping each
 *   HF.stream(el, o)                an answer arriving block by block, pushing the rest down, the box following the newest
 *   HF.pointer(path, o)             a pointer gliding on gentle arcs, pressing with a ripple
 *   HF.scrub(field, steps, o)       a number field scrubbed while the surface it is bound to answers in the same frame
 *   HF.pullBack(world, detail, o)   one decelerating zoom-out from a close-up to the whole it was a corner of, then locked
 *   HF.depth(stage, keys, o)        a camera through flat layers at their depths (data-z): the near travel farther, the edges never bared (2.5D, one photo's plate and cut)
 *   HF.defocus(el, o)               an element going soft without Chromium's stepped blur ramp (a blurred copy cross-faded)
 *   HF.done()                       the drawings fitted and named, every word inside the safe area and off the others; the film's captions and cues
 *
 * THE FILM'S LOOK (the look starter: what every factory film starts from; one beat page is one beat of the film's timeline)
 *   Copy look.css (beside this file) to out/beats/shared/look.css and beat.html to hf/<beat>/index.html, then run
 *   node run.js brand tokens --out out/beats/shared and node run.js film bake (out/beats/shared/data.js: the timeline and the
 *   captured posts; film render bakes it again). The page loads vendor/hfkit.css, shared/tokens.css, shared/look.css, then
 *   vendor/gsap.min.js, shared/data.js and vendor/hfkit.js; #root's data-duration is the beat's exact length (frames / fps).
 *   Roles (tokens.css from the brand, any palette; hfkit.css's defaults follow the palette): --ground the home ground (the
 *   brand's own tone), --page the other tone, --deep the accent near black (staged scenes), --tint-1..3 the accent toward
 *   white (drawn fills, the marker), --accent the one stressed thing a beat, --ink and --bone the dark and light tones,
 *   --grade the one grade. Real material keeps its own colour under the grade: class hf-mat on every real picture and video.
 *   Grounds are classes on a shot: ink, paper, deep, accent (HF.shot picks ink or paper for 'ground' and 'page'); type on
 *   them is var(--fg). Staging: class hf-on lays a capture on its ground (a hairline on dark, a contact and cast shadow on
 *   paper), corners square: a screen's own corner is in its pixels; a picture alone, centred and framed, is the card tell.
 *   Making the look (the look builder): first name the subject's own tension in one line (precise and warm, calm and
 *   alarming). Write the film's one rule with its reason and its exception. The channel's house rules (brief.md) bind
 *   first and are never remixed. A kit's part (node run.js kits parts) is optional, a part when it wins the shot; a
 *   plate with new colours is the reskin.
 *   A cut-out (lift's .cut.png, a vault cut-out) rests on its set with class hf-cut: contact and cast shadow following its
 *   alpha, falling by the film's --cast-x / --cast-y (set once in look.css: one light for every beat).
 *   HF.film(id, o)                  the beat `id` of the timeline (window.FILMDATA, o.timeline to pass one): its timeline at
 *                                   the beat's exact length, its spoken words (HF.words, beat seconds). { tl, T, words }
 *   HF.post(key, o)                 a captured post (FILMDATA.posts) as an element o.w px wide at o.zoom, its own markup and CSS: HF.rack's el
 *   HF.at(word, n)                  beat-local start of the n-th (0-based) spoken `word`: time every change from it
 *   HF.shot(el, a, b, o)            a shot shown from a to b (beat seconds) on o.ground 'ground' | 'page' | 'deep' (or a tone);
 *                                   o.cap false: no captions under it (lifted words or type are the caption there)
 *   HF.rack(host, a, b, o)          rack focus, the one way to stage a post or page: the page sits behind, soft, dim and slow, its
 *                                   source (avatar and name, masthead) small and sharp; on each phrase the focus racks to its
 *                                   words, lifted near: large, sharp, lit, their own shadow, leaving their place in the page
 *                                   empty (text is on screen once). No card, tilt or time row. o: { el (the page's DOM: a post,
 *                                   a component of dom/<id>/), soft (the part of el that goes soft: its text; the rest, the
 *                                   source, stays sharp), hide: [selectors] (its chrome left out: a time row, counts, a
 *                                   footer), x, y } (its card's fill, border and shadow go; a page in a face with no file is
 *                                   set in the cast's text face) | { img, W (its width in px), crop: [x, y, w, h], source:
 *                                   [x, y, w, h], scale, x, y, paper (its paper colour) }; shade true over footage (a dark
 *                                   halo); start 'sharp' (default) | 'pass' | 'soft' (the back before the first focus); under
 *                                   true: a person at z 2 covers the lifted words (else back z 1, front z 3, a person at z 2)
 *   r.focus(said, t, f)             racks to `said` at t (in focus by t + 0.15; t <= a: in focus on frame 1): a phrase of the
 *                                   page's own text, or [[x, y, w, h], ...] line boxes in the image's px cut at word gaps.
 *                                   f: { x, y, w (960), size (110) | scale (2), tone: true (unsaid words at 42%, each full as
 *                                   the voice says it) | [a, b], mark: [a, b] (the marker; on an image [a, b, boxes]: only
 *                                   those words) }. Racks 0.6 s apart or more. Returns the lifted item
 *   HF.mark(span, a, b)             the marker wiped under a real page's own words while they are said (in a rack, or in an
 *                                   element marked data-page): at most once a beat, never on the film's own type
 *   HF.cue(t, kind, label, extra)   a sound cue at t (beat seconds): whoosh (camera moves), impact (landings), tick (counted
 *                                   days), thump (pushes), pen (the marker), shutter (a screenshot); extra: { weight, seconds }.
 *                                   HF.done sorts them onto window.__cues as [{ t, kind, beat, label }] (film join adds the
 *                                   beat's start) and logs them as one CUES line
 *   Captions: HF.done builds them from the beat's spoken words: each word on as it is said, phrases broken at . ? ! (a comma
 *   after three words), six words, and every cut, cleared on every cut, in the one band (HF.BAND: y 1366..1496 on 9:16, set
 *   by the gate from the frame), small, in the label face, ink on the shot's ground. Keep the picture's words out of the band.
 *   The caption's stressed words (the voice's `stress`) are `.hf-cw.key`: set them in look.css by `--cap-key-face`,
 *   `--cap-key-weight`, `--cap-key` or `--cap-key-size`, or leave them; `--cap-top` moves the one caption band for the film.
 *
 * Adapted from HyperFrames' animation rules (skills/hyperframes-animation/rules: counting-dynamic-scale.md,
 * stat-bars-and-fills.md, svg-path-draw.md, depth-scatter-assemble.md, sine-wave-loop.md) by HeyGen, Inc.
 * Copyright 2026 HeyGen, Inc.; modifications copyright 2026 the factory's authors.
 * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with
 * the License. You may obtain a copy of the License in library/licences/Apache-2.0.txt. Unless required by
 * applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */
(function () {
  // the composition's frame (the gate writes the workspace's own over these two: hfguard.js kitFor)
  const FW = 1080, FH = 1920;
  // (where its words may sit: the film's src/format.ts SAFE above its CAPTIONS band, 9:16's here; the gate writes the film's)
  const SAFE = { x0: 90, x1: 930, y0: 250, y1: 1340 };
  // (the one caption band, the film's src/format.ts CAPTIONS (lib/frame.js: take 6's, low under the picture's hero), 9:16's here; the gate writes the film's)
  const BAND = { y0: 1366, y1: 1496 };
  const GOLDEN = Math.PI * (3 - Math.sqrt(5));
  const NS = 'http://www.w3.org/2000/svg';
  const one = (s) => (typeof s === 'string' ? document.querySelector(s) : s);
  const all = (s) => (typeof s === 'string' ? [...document.querySelectorAll(s)] : s && s.length !== undefined ? [...s] : s ? [s] : []);
  // seeded: the same dot lands in the same place every render (never Math.random)
  const rand = (i, k = 0) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const css = (name, el = document.getElementById('root')) => getComputedStyle(el || document.documentElement).getPropertyValue(name).trim() || null;
  // a colour as a canvas takes it: 'var(--accent)' resolved where `el` stands (a canvas cannot read a variable)
  const paint = (c, el) => { const m = /^var\((--[\w-]+)\)$/.exec(String(c || '').trim()); return m ? css(m[1], el) || c : c; };
  const ease = (p) => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);
  const fmt = (v, d, sep) => { const s = Math.abs(v).toFixed(d).split('.'); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, sep); return (v < 0 ? '−' : '') + s.join(sep === '.' ? ',' : '.'); };
  const svgOf = (el) => (el instanceof SVGSVGElement ? el : el.ownerSVGElement);
  const make = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  // (FW, FH: the frame, for a page that lays itself out on it; SAFE: where its words may sit)
  const HF = { tl: null, seconds: 0, FW, FH, SAFE, BAND, rand, fmt };

  // cubic-bezier(x1, y1, x2, y2) as a curve of t (x solved by Newton's steps, then by halving)
  const bezier = (x1, y1, x2, y2) => {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const X = (u) => ((ax * u + bx) * u + cx) * u, Y = (u) => ((ay * u + by) * u + cy) * u;
    return (t) => {
      const x = Math.min(1, Math.max(0, t));
      let u = x;
      for (let i = 0; i < 8; i++) { const e = X(u) - x, d = (3 * ax * u + 2 * bx) * u + cx; if (Math.abs(e) < 1e-7) return Y(u); if (Math.abs(d) < 1e-6) break; u -= e / d; }
      let lo = 0, hi = 1;
      for (let i = 0; i < 40 && Math.abs(X(u) - x) >= 1e-7; i++) { if (X(u) < x) lo = u; else hi = u; u = (lo + hi) / 2; }
      return Y(u);
    };
  };
  // (engine/src/engine/motion.ts WHIP_CUT: 15 of the whip's 23 frames, and its travel there, so the ramp's speed meets the settle's)
  const WHIP_CUT = 15 / 23, WHIP_SHARE = (4 * WHIP_CUT) / (3 * (1 - WHIP_CUT) + 4 * WHIP_CUT);
  /** The motion system's curves by role, the engine's EASE (engine/src/engine/motion.ts says why each is shaped so), as GSAP
   *  names where GSAP has the curve: enter (out-cubic: over 0.7 s the measured pro entrance, 47% of the travel in 4 frames,
   *  settled by 17), enterSoft (out-quint, large or slow things), move (in-out-quart, rest to rest), snap (out-expo), exit
   *  (in-expo), anticipate (dips 4.5% back first), pop (6% past the mark and back), whip (a cubic ramp to its fastest at
   *  WHIP_CUT, 65% of the time, then a short quart settle: swap the picture there), cam (a hand's camera or cursor: off its
   *  rest, most of the way early, a long settle), spring(dur, zeta, freq) (a damped spring over a tween of `dur` s:
   *  overshoot with mass, settled within 2% by about 0.4 s at the default 0.75, 2.2 Hz) and act(dur, o) (a move with
   *  weight over a tween of `dur` s: it winds up o.antic (0.05) of its travel back over o.wind (4 frames), runs on o.ease
   *  (in-out cubic) to o.over (0.08) past its mark and springs back onto it over o.settle (0.25 s); the material sets
   *  over: metal 0, card 0.03-0.05, rubber 0.15-0.25. Its followers (a tag, a shadow, a part hung on it) take the same move
   *  1-2 frames later on act(dur, { antic: 0, over: 0.12 }), travelling 0.5-0.7 as far: follow-through, overlapping
   *  action). Anticipate, pop, spring and act leave the span: position, scale, rotation only, never opacity or colour.
   *  Where the film cast its brand's curves (src/look.ts MOTION) the gate writes them over enter, move and exit. */
  HF.EASE = {
    enter: 'power2.out', enterSoft: 'power4.out', move: 'power3.inOut', snap: 'expo.out', exit: 'expo.in', anticipate: 'back.in(1.1)', pop: 'back.out(1.2825)', WHIP_CUT,
    whip: (t) => { const x = Math.min(1, Math.max(0, t)); return x < WHIP_CUT ? WHIP_SHARE * (x / WHIP_CUT) ** 3 : WHIP_SHARE + (1 - WHIP_SHARE) * (1 - (1 - (x - WHIP_CUT) / (1 - WHIP_CUT)) ** 4); },
    cam: bezier(0.48, 0.1, 0, 0.9),
    spring: (dur, zeta = 0.75, freq = 2.2) => (k) => {
      if (k >= 1) return 1;
      const t = Math.max(0, k) * dur, w = 2 * Math.PI * freq, wd = w * Math.sqrt(1 - Math.min(0.999, zeta) ** 2);
      return 1 - Math.exp(-zeta * w * t) * (Math.cos(wd * t) + ((zeta * w) / wd) * Math.sin(wd * t));
    },
    act: (dur, o = {}) => {
      const antic = o.antic ?? 0.05, over = o.over ?? 0.08, settle = Math.min(o.settle ?? 0.25, dur / 2), run = dur - settle;
      const wind = antic > 0 ? Math.min(o.wind ?? 4 / 30, run * 0.4) : 0, go = o.ease ? parseEase(o.ease) : (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
      // (the settle a spring released at rest on the overshoot's peak, inside the 2% band by `settle`: no jolt at the hand-over)
      const back = HF.EASE.spring(settle, 0.7, 4 / (0.7 * 2 * Math.PI * settle));
      return (k) => {
        const t = Math.max(0, k) * dur;
        if (k >= 1) return 1;
        if (t < wind) return -antic * (1 - (1 - t / wind) ** 2);
        if (t < run) return -antic + (1 + over + antic) * go((t - wind) / (run - wind));
        return 1 + over * (1 - back((t - run) / settle));
      };
    },
  };

  /** The beat's one paused timeline, as long as its root composition's data-duration (the gate sets it to its shot's; `seconds` only for a page with none). */
  HF.timeline = (seconds) => {
    HF.seconds = Number(document.querySelector('[data-composition-id="main"]')?.getAttribute('data-duration')) || seconds;
    HF.tl = gsap.timeline({ paused: true });
    window.__timelines = window.__timelines || {};
    window.__timelines.main = HF.tl;
    return HF.tl;
  };
  const T = () => HF.tl || HF.timeline(6);

  /** A data file of the beat (a Lottie's json, a Rive file as base64), read from its script twin: the gate writes <file>.js
   *  beside it (`<script src="anim.json.js">` before the kit's), since a page that may not fetch reads data from a script. */
  HF.data = (file) => {
    const d = (window.__hfData || {})[file];
    if (d === undefined) throw new Error('HF.data: no ' + file + ' (add <script src="' + file + '.js"></script> before the kit)');
    return d;
  };

  /** `fn(t)` run on every frame after all the timeline's tweens have rendered (t: seconds into the beat): a drawing
   *  that reads several tweened values (a wave's phase and its amplitude) is redrawn here, never in one tween's onUpdate,
   *  which runs before the tweens after it have set theirs. */
  const every = [];
  HF.every = (fn) => {
    if (!every.length) T().eventCallback('onUpdate', () => every.forEach((f) => f(T().time())));
    every.push(fn);
    fn(0);
  };
  // A seek to the time the timeline already holds fires no onUpdate, so the renderer's seek to frame 0 would leave the
  // drawings as they were at registration, before the later tweens set their values: once the page is built the timeline is
  // parked a hair past 0, and the seek to 0 redraws them.
  const park = () => { if (every.length && HF.tl && HF.tl.time() === 0) HF.tl.seek(0.001, false); };
  if (window.addEventListener) window.addEventListener('load', park);

  /** A page whose timeline is built after the first paint (a module script, a wasm runtime's load) holds the render until it
   *  is ready: HF.building() first, then HF.built() once `window.__timelines["main"]` is set and the first frame drawn. */
  // (a move's own loads, `hold`: the render waits for every one of them as well as the page's building/built pair)
  let manual = false, pending = 0;
  const settle = () => { if (manual || pending) return; park(); window.__hfTimelinesBuilding = false; window.dispatchEvent(new Event('hf-timelines-built')); };
  HF.building = () => { manual = true; window.__hfTimelinesBuilding = true; };
  HF.built = () => { manual = false; settle(); };
  const hold = (p) => { pending++; window.__hfTimelinesBuilding = true; Promise.resolve(p).finally(() => { pending--; settle(); }); };

  /** A Lottie animation (lottie-web, vendor/lottie.min.js; the json from HF.data, <script src="anim.json.js">) in `host`, played
   *  by the beat's clock: the runtime seeks it each frame by the time since its composition began, so `at` makes the host a
   *  composition of its own that starts then (zero until `at`). o: { at (s), dur (s), loop, renderer ('svg' | 'canvas'), fit ('contain' | 'cover') }.
   *  Returns the lottie-web animation (its markers and layers are yours to read). Needs lottie.min.js loaded before. */
  let lotties = 0;
  HF.lottie = (hostSel, file, o = {}) => {
    if (typeof lottie === 'undefined') throw new Error('HF.lottie: load <script src="vendor/lottie.min.js"> before the kit');
    const host = one(hostSel), at = o.at || 0, n = ++lotties, box = document.createElement('div');
    box.style.cssText = 'width:100%;height:100%';
    host.appendChild(box);
    if (at > 0 || o.dur) {
      host.setAttribute('data-composition-id', 'lottie-' + n);
      host.setAttribute('data-start', String(at));
      host.setAttribute('data-duration', String(o.dur || Math.max(0.1, HF.seconds - at)));
      (window.__timelines = window.__timelines || {})['lottie-' + n] = gsap.timeline({ paused: true });
    }
    return lottie.loadAnimation({ container: box, renderer: o.renderer || 'svg', loop: !!o.loop, autoplay: false, animationData: HF.data(file),
      rendererSettings: { preserveAspectRatio: o.fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet' } });
  };

  /** A Rive file (@rive-app/canvas-advanced: vendor/canvas_advanced.mjs and its wasm as vendor/rive-wasm.js, the file from HF.data,
   *  <script src="art.riv.js">) drawn into `canvas` on the beat's clock, the same frame whichever way the render reaches it.
   *  A linear animation is set to its time and applied; a state machine is replayed from zero in steps of 1/60 s (a seek back
   *  starts it again), its inputs set at their times. o: { at (s), speed, loop, artboard, animation (name), stateMachine (name),
   *  inputs: [{ at (s), name, value (a number, a boolean, or true to fire a trigger) }], fit ('contain' | 'cover' | 'fill') }.
   *  Holds the render until the runtime has loaded (HF.building / HF.built). Returns { ready: Promise, draw(t), has: { animations, stateMachines, inputs } } (a wrong name throws, naming what the file has). */
  HF.rive = (canvasSel, file, o = {}) => {
    const canvas = one(canvasSel), at = o.at || 0, bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const ctl = { artboard: null, has: null, draw: () => {}, ready: null };
    HF.building();
    ctl.ready = (async () => {
      const Rive = (await window.__riveLoad()).default;
      const rive = await Rive({ wasmBinary: bytes(window.__riveWasm).buffer });
      const rfile = await rive.load(bytes(HF.data(file)));
      const renderer = rive.makeRenderer(canvas);
      const fit = { contain: rive.Fit.contain, cover: rive.Fit.cover, fill: rive.Fit.fill }[o.fit || 'contain'];
      const names = (n, at) => Array.from({ length: n }, (_, i) => at(i).name);
      const make = () => {
        const artboard = o.artboard ? rfile.artboardByName(o.artboard) : rfile.defaultArtboard();
        const has = { animations: names(artboard.animationCount(), (i) => artboard.animationByIndex(i)), stateMachines: names(artboard.stateMachineCount(), (i) => artboard.stateMachineByIndex(i)) };
        ctl.has = has;
        if (o.stateMachine && !has.stateMachines.includes(o.stateMachine)) throw new Error('HF.rive: no state machine "' + o.stateMachine + '" in ' + file + ' (it has: ' + (has.stateMachines.join(', ') || 'none') + '; animations: ' + (has.animations.join(', ') || 'none') + ')');
        if (o.animation && !has.animations.includes(o.animation)) throw new Error('HF.rive: no animation "' + o.animation + '" in ' + file + ' (it has: ' + (has.animations.join(', ') || 'none') + ')');
        const sm = o.stateMachine ? new rive.StateMachineInstance(artboard.stateMachineByName(o.stateMachine), artboard) : null;
        const clip = !sm && has.animations.length ? (o.animation ? artboard.animationByName(o.animation) : artboard.animationByIndex(0)) : null;
        const lin = clip ? new rive.LinearAnimationInstance(clip, artboard) : null;
        if (sm) {
          has.inputs = names(sm.inputCount(), (i) => sm.input(i));
          for (const inp of o.inputs || []) if (!has.inputs.includes(inp.name)) throw new Error('HF.rive: no input "' + inp.name + '" on ' + o.stateMachine + ' (it has: ' + (has.inputs.join(', ') || 'none') + ')');
        }
        return { artboard, sm, lin, clip, t: 0, fired: new Set() };
      };
      let cur = make();
      const paint = () => {
        renderer.beginFrame(true);
        renderer.save();
        renderer.align(fit, rive.Alignment.center, { minX: 0, minY: 0, maxX: canvas.width, maxY: canvas.height }, cur.artboard.bounds);
        cur.artboard.draw(renderer);
        renderer.restore();
        rive.resolveAnimationFrame();
      };
      ctl.draw = (t) => {
        const local = Math.max(0, (t - at) * (o.speed || 1));
        if (cur.lin) {
          const d = cur.clip.duration / cur.clip.fps;
          cur.lin.time = o.loop ? (d ? local % d : 0) : Math.min(local, d);
          cur.lin.apply(1);
          cur.artboard.advance(0);
        } else if (cur.sm) {
          if (local < cur.t - 1e-6) cur = make();
          const inputs = (o.inputs || []).slice().sort((a, b) => a.at - b.at);
          while (cur.t < local - 1e-9) {
            const step = Math.min(1 / 60, local - cur.t);
            for (const [i, inp] of inputs.entries()) {
              if (cur.fired.has(i) || inp.at > cur.t + step) continue;
              cur.fired.add(i);
              for (let k = 0; k < cur.sm.inputCount(); k++) {
                const x = cur.sm.input(k);
                if (x.name !== inp.name) continue;
                if (typeof inp.value === 'number') x.asNumber().value = inp.value;
                else if (typeof inp.value === 'boolean') x.asBool().value = inp.value;
                else x.asTrigger().fire();
              }
            }
            cur.sm.advance(step);
            cur.artboard.advance(step);
            cur.t += step;
          }
        }
        paint();
      };
      ctl.artboard = cur.artboard;
      ctl.draw(0);
      HF.every((t) => ctl.draw(t));
      HF.built();
    })().catch((e) => { HF.built(); throw e; });
    return ctl;
  };

  /** A three.js scene (vendor/three.module.js, imported by the beat's module script) drawn into `canvas` each frame of the beat
   *  from `fn(t)`: HF.three(THREE, canvas, { fov, pos, setup(scene, camera, renderer) (what stands there), fn }) returns { renderer, scene, camera }; fn(t, scene, camera) places what moves
   *  by the beat's time (never a clock or Math.random). The renderer is transparent and sized to the canvas. Call HF.building()
   *  first in a classic script and HF.built() last in the module (the module runs after the page's classic scripts). */
  HF.three = (THREE, canvas, o = {}) => {
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(canvas.width, canvas.height, false);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(o.fov || 35, canvas.width / canvas.height, 0.1, 200);
    camera.position.set(...(o.pos || [0, 0, 8]));
    if (o.setup) o.setup(scene, camera, renderer);
    HF.every((t) => { if (o.fn) o.fn(t, scene, camera); renderer.render(scene, camera); });
    return { renderer, scene, camera };
  };

  /** A lit world (vendor/three.module.js, from the beat's module script, as HF.three): what makes a 3D frame read as filmed,
   *  not as a web page's 3D. Its parts, each a cinematographer's choice:
   *  - the camera on chained keys `keys` [{ t, pos: [x, y, z], at: [x, y, z], fov (35) }]: a Catmull-Rom path through every
   *    key, timed so it passes each inner key at speed (a camera keyed rest to rest stops at every key and reads as a
   *    slideshow); it eases off the first and settles on the last (two keys: on HF.EASE.cam), then creeps on (`creep`, a
   *    share of the way to its target a second, 0.015): no frame of it is locked;
   *  - one key light `key` { pos, at, color, power (3), angle (deg, 35), soft (shadow blur px, 6), flags: [{ pos, size: [w, h], at }] }:
   *    the subject's own light (the window, the screen, the room it lives in), from its side, casting one soft shadow on
   *    the ground; the dim fill is the reflection's room (`fill`, 0.25), never a second key. A narrow cone and black
   *    flags pooling it on a dark ground are a night scene's, chosen only where the subject lives at night;
   *  - a placed reflection `reflection` { pos, size: [w, h], power (6), at }: the softbox every glossy surface shows,
   *    brighter at its edges as a real diffuser is (a clean white rectangle reads as CG): light where the highlight lands;
   *  - the finish `finish` { halation (0), tint ('#ff5a2a'), grain (0), soft (0), vignette (0), exposure (1) }: Khronos PBR Neutral tone
   *    mapping (the engine's toneCurve) keeps a capture's ink and colours as they are and rolls only its highlights off
   *    (AgX greys black ink and desaturates a page); the rest is off until the beat chooses it (halation 0.5: bright areas
   *    bleed a warm halo; grain 0.035: a fine grain moves every frame; soft 0.6: the lens softens toward its edges;
   *    vignette 0.35: the corners fall off). The film's post chain (grade, grain) still runs over the beat.
   *  `ground` { y (0), color, rough (0.85) } takes the shadow (false: none); it, `background` and the room take the first
   *  picture's own ground (HF.edge: its border's colour, so a page rests on its own paper, never a dark desk), '#16161a'
   *  with no picture. setup(scene, w) builds the set:
   *  w.texture(img) is a real picture (an <img> in the page: a capture, a photo) and w.plane(img, { w, at, rot, depth, gloss, crop: [x, y, w, h] })
   *  stands it in the set as a slab with an edge (its face matte as paper unless `gloss`: a sheen lifts its ink to grey) (a capture, or crops of it as its layers at their own depths; the <img> carries
   *  its width and height); fn(t, scene, camera)
   *  moves what moves. o.model 'media/<file>.glb' (a real object, `models3d`; its twin <script src="media/<file>.glb.js">
   *  before the kit, THREE from ./vendor/three.module.js) stands in the set as scene's 'model', o.modelSize (1.2) tall, its
   *  foot on the ground at o.modelAt ([0, 0, 0]), lit by the key and casting its shadow. Returns { renderer, scene, camera, key, plane }. It calls HF.building() and HF.built() round its
   *  pictures' decoding; the page's classic script calls HF.building() first, as for HF.three. Its cost: ENGINE.md section 13. */
  /** A picture's own ground: the per-channel median of its border pixels (RGBA `data`, w x h) as '#rrggbb'. */
  HF.edge = (data, w, h) => {
    const ch = [[], [], []];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (y && y < h - 1 && x && x < w - 1) continue;
      for (let c = 0; c < 3; c++) ch[c].push(data[(y * w + x) * 4 + c]);
    }
    return '#' + ch.map((v) => v.sort((a, b) => a - b)[v.length >> 1].toString(16).padStart(2, '0')).join('');
  };

  HF.world = (THREE, canvas, o = {}) => {
    HF.building();
    const W = canvas.width, H = canvas.height, V = (a, d) => new THREE.Vector3(...(a || d));
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = o.finish?.exposure ?? 1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const scene = new THREE.Scene(), keys = o.keys?.length ? o.keys : [{ t: 0, pos: [0, 1.2, 6], at: [0, 0.6, 0] }];
    const camera = new THREE.PerspectiveCamera(keys[0].fov ?? 35, W / H, 0.05, 400);
    // the room the reflections and the fill come from: walls in the world's ground, one softbox with hot edges where it is placed
    const r = o.reflection || {}, room = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(60, 60, 60), new THREE.MeshBasicMaterial({ side: THREE.BackSide }));
    room.add(walls);
    const sb = document.createElement('canvas');
    sb.width = sb.height = 128;
    const g2 = sb.getContext('2d'), rg = g2.createRadialGradient(64, 64, 10, 64, 64, 90);
    rg.addColorStop(0, '#9a9a9a');
    rg.addColorStop(0.7, '#ffffff');
    g2.fillStyle = rg;
    g2.fillRect(0, 0, 128, 128);
    const box = new THREE.Mesh(new THREE.PlaneGeometry(...(r.size || [6, 3])), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sb), color: new THREE.Color(1, 1, 1).multiplyScalar(r.power ?? 6) }));
    box.position.copy(V(r.pos, [-4, 6, 5]));
    box.lookAt(V(r.at, [0, 0.5, 0]));
    room.add(box);
    scene.environmentIntensity = o.fill ?? 0.25;
    // the key: a spot with a soft edge; its flags cast shadow only, never seen by the camera
    const k = o.key || {}, key = new THREE.SpotLight(k.color ?? '#fff4e6', k.power ?? 3, 0, ((k.angle ?? 35) * Math.PI) / 180, 0.65, 0);
    key.position.copy(V(k.pos, [-3, 6, 4]));
    key.target.position.copy(V(k.at, [0, 0.5, 0]));
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = k.soft ?? 6;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    scene.add(key, key.target);
    for (const f of k.flags || []) {
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(...f.size), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
      flag.position.copy(V(f.pos));
      flag.lookAt(V(f.at, k.pos || [-3, 6, 4]));
      flag.castShadow = true;
      scene.add(flag);
    }
    const gd = o.ground || {}, ground = o.ground === false ? null : new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ roughness: gd.rough ?? 0.85 }));
    if (ground) {
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = gd.y ?? 0;
      ground.receiveShadow = true;
      scene.add(ground);
    }
    // the page's pictures as textures, decoded before the first frame; a picture's own ground read from its border once decoded
    const waits = [], owns = [];
    let first = null;
    const ownGround = (img, [cx, cy, cw, ch]) => {
      const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
      c.width = c.height = 48;
      x.drawImage(img, cx, cy, cw, ch, 0, 0, 48, 48);
      return HF.edge(x.getImageData(0, 0, 48, 48).data, 48, 48);
    };
    const texture = (sel) => {
      const img = one(sel), tex = new THREE.Texture(img);
      first = first || img;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      waits.push((img.decode ? img.decode() : Promise.resolve()).then(() => { tex.needsUpdate = true; }));
      return tex;
    };
    const plane = (sel, p = {}) => {
      const img = one(sel), tex = texture(img), iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
      const [cx, cy, cw, ch] = p.crop || [0, 0, iw, ih], w = p.w ?? 2, h = p.h ?? (w * ch) / cw;
      tex.repeat.set(cw / iw, ch / ih);
      tex.offset.set(cx / iw, 1 - (cy + ch) / ih);
      // (with no `edge` given, the slab's edge is the picture's own stock, never a dark metal rim round it)
      const edge = p.edge ? new THREE.MeshPhysicalMaterial({ color: p.edge, roughness: 0.35, metalness: 0.6 }) : new THREE.MeshStandardMaterial({ roughness: 0.8 });
      if (!p.edge) owns.push(() => edge.color.set(ownGround(img, [cx, cy, cw, ch])));
      const face = new THREE.MeshPhysicalMaterial({ map: tex, roughness: p.gloss ? 0.2 : 0.92, clearcoat: p.gloss ? 1 : 0, clearcoatRoughness: 0.08 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, p.depth ?? 0.04), [edge, edge, edge, edge, face, edge]);
      m.position.copy(V(p.at, [0, h / 2, 0]));
      m.rotation.set(...(p.rot || [0, 0, 0]));
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      return m;
    };
    if (o.setup) o.setup(scene, { texture, plane, key, camera, renderer });
    // (the model from its twin's bytes: a page may not fetch, so the loader parses them, its textures through <img>)
    if (o.model) waits.push(import('./GLTFLoader.js').then(({ GLTFLoader }) => new Promise((ok, no) => {
      const l = new GLTFLoader(), bytes = Uint8Array.from(atob(HF.data(o.model)), (c) => c.charCodeAt(0));
      l.register((p) => { p.textureLoader = new THREE.TextureLoader(p.options.manager); return { name: 'hf-img' }; });
      l.parse(bytes.buffer, '', ok, no);
    })).then((g) => {
      const m = g.scene, box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3()), k = (o.modelSize ?? 1.2) / (size.y || 1), [x, y, z] = o.modelAt || [0, gd.y ?? 0, 0];
      m.traverse((q) => { if (q.isMesh) q.castShadow = q.receiveShadow = true; });
      m.scale.setScalar(k);
      m.position.set(x - ((box.min.x + box.max.x) / 2) * k, y - box.min.y * k, z - ((box.min.z + box.max.z) / 2) * k);
      m.name = 'model';
      scene.add(m);
    }));
    // the path: Catmull-Rom through the keys, its parameter a monotone cubic of time (Fritsch-Carlson): level only at the ends
    const n = keys.length, T0 = keys.map((q) => q.t), curve = (f) => n > 1 && new THREE.CatmullRomCurve3(keys.map(f), false, 'centripetal');
    const posC = curve((q) => V(q.pos)), atC = curve((q) => V(q.at, [0, 0, 0]));
    const d = T0.slice(1).map((t, i) => 1 / (n - 1) / Math.max(1e-6, t - T0[i])), m = T0.map(() => 0);
    for (let i = 1; i < n - 1; i++) m[i] = (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
    const uAt = (t) => {
      if (n < 2 || t <= T0[0]) return 0;
      if (t >= T0[n - 1]) return 1;
      if (n === 2) return HF.EASE.cam((t - T0[0]) / (T0[1] - T0[0]));
      let i = 0;
      while (t > T0[i + 1]) i++;
      const h = T0[i + 1] - T0[i], x = (t - T0[i]) / h, u0 = i / (n - 1), u1 = (i + 1) / (n - 1);
      return (2 * x ** 3 - 3 * x ** 2 + 1) * u0 + (x ** 3 - 2 * x ** 2 + x) * h * m[i] + (3 * x ** 2 - 2 * x ** 3) * u1 + (x ** 3 - x ** 2) * h * m[i + 1];
    };
    const fovOf = (q) => q.fov ?? 35;
    const place = (t) => {
      const u = uAt(t), p = posC ? posC.getPoint(u) : V(keys[0].pos), a = atC ? atC.getPoint(u) : V(keys[0].at, [0, 0, 0]);
      const fi = u * (n - 1), j = Math.max(0, Math.min(n - 2, Math.floor(fi)));
      camera.fov = n > 1 ? fovOf(keys[j]) + (fovOf(keys[j + 1]) - fovOf(keys[j])) * (fi - j) : fovOf(keys[0]);
      camera.position.copy(p.lerp(a, Math.min(0.5, Math.max(0, t - T0[n - 1]) * (o.creep ?? 0.015))));
      camera.lookAt(a);
      camera.updateProjectionMatrix();
    };
    // the finish: the scene in linear light, its bright part at a quarter size, then the soft lens, halation, vignette, grain and the tone curve
    const fin = { halation: 0, tint: '#ff5a2a', grain: 0, soft: 0, vignette: 0, ...(o.finish || {}) };
    const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 2 }), rq = new THREE.WebGLRenderTarget(W >> 2, H >> 2, { type: THREE.HalfFloatType });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.Scene(), ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    flat.add(quad);
    const vert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const px = new THREE.Vector2(1 / W, 1 / H);
    const bright = new THREE.ShaderMaterial({
      uniforms: { src: { value: rt.texture }, px: { value: px } }, vertexShader: vert, toneMapped: false,
      fragmentShader: `uniform sampler2D src; uniform vec2 px; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(src, vUv + vec2(-px.x, -px.y)).rgb + texture2D(src, vUv + vec2(px.x, -px.y)).rgb + texture2D(src, vUv + vec2(-px.x, px.y)).rgb + texture2D(src, vUv + px).rgb;
          gl_FragColor = vec4(max(c * 0.25 - vec3(0.9), 0.0), 1.0);
        }` });
    const post = new THREE.ShaderMaterial({
      uniforms: { src: { value: rt.texture }, glow: { value: rq.texture }, px: { value: px }, tint: { value: new THREE.Color(fin.tint) }, k: { value: new THREE.Vector4(fin.halation, fin.grain, fin.soft, fin.vignette) }, seed: { value: 0 } },
      vertexShader: vert,
      fragmentShader: `uniform sampler2D src; uniform sampler2D glow; uniform vec2 px; uniform vec3 tint; uniform vec4 k; uniform float seed; varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
        void main() {
          float asp = px.y / px.x; vec2 q = (vUv - 0.5) * vec2(asp, 1.0); float r = length(q) / length(vec2(0.5 * asp, 0.5));
          vec3 c = texture2D(src, vUv).rgb, b = vec3(0.0);
          // the soft lens: a ring blur growing with the square of the distance from the centre
          for (int i = 0; i < 4; i++) { float a = float(i) * 1.5708 + 0.785398; b += texture2D(src, vUv + vec2(cos(a), sin(a)) * px * 12.0 * r * r * k.z).rgb; }
          c = mix(c, b / 4.0, clamp(r * r * k.z, 0.0, 1.0));
          // halation: the bright part, blurred wide on two rings, tinted and added back
          vec3 h = vec3(0.0); vec2 s = vec2(1.0 / asp, 1.0);
          for (int i = 0; i < 8; i++) { float a = float(i) * 0.785398; h += texture2D(glow, vUv + vec2(cos(a), sin(a)) * s * 0.011).rgb + texture2D(glow, vUv + vec2(cos(a + 0.39), sin(a + 0.39)) * s * 0.005).rgb; }
          c += h / 16.0 * tint * k.x * 3.0;
          c *= 1.0 - k.w * smoothstep(0.35, 1.05, r);
          // grain: a new seed each frame, strongest in the mid-tones
          c *= 1.0 + (hash(gl_FragCoord.xy) - 0.5) * 2.0 * k.y * (1.0 - 0.6 * smoothstep(0.0, 0.8, dot(c, vec3(0.2126, 0.7152, 0.0722))));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const draw = (t) => {
      place(t);
      if (o.fn) o.fn(t, scene, camera);
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      quad.material = bright;
      renderer.setRenderTarget(rq);
      renderer.render(flat, ortho);
      quad.material = post;
      post.uniforms.seed.value = (Math.round(t * 120) % 997) * 0.618;
      renderer.setRenderTarget(null);
      renderer.render(flat, ortho);
    };
    Promise.all(waits).then(() => {
      const own = first && ownGround(first, [0, 0, first.naturalWidth || first.width, first.naturalHeight || first.height]), bg = o.background ?? own ?? '#0c0c0e';
      scene.background = new THREE.Color(bg);
      walls.material.color.set(bg);
      if (ground) ground.material.color.set(gd.color ?? own ?? '#16161a');
      owns.forEach((f) => f());
      scene.environment = pm.fromScene(room, 0.02).texture;
      HF.every(draw);
      HF.built();
    }, (e) => { HF.built(); throw e; });
    return { renderer, scene, camera, key, plane };
  };

  /** The CSS matrix3d (16 numbers, transform-origin 0 0) that lays a w x h box on `quad` (its corners top-left first,
   *  clockwise): the square-to-quad homography (Heckbert), so the box's corners land on the quad's. */
  HF.quad = (quad, w, h) => {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = quad, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den;
    const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
    return [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
  };

  /** `el` riding a flat surface tracked in a clip (`node run.js lift public/media/<clip>/ --track ...`, its twin
   *  <script src="media/<clip>.track.json.js"> before the kit): each frame its box laid on the surface's four corners, from
   *  the clip `o.on` (its <video class="clip">, object-fit cover or contain, in el's own parent) at the clip's time
   *  (its data-start and data-media-start); a held frame keeps the last good pose. A word on a laptop's screen, a ruler on
   *  the road. Seek-safe (HF.every). */
  HF.plane = (sel, clip, o = {}) => {
    const el = one(sel), on = one(o.on), tr = HF.data(`${clip}.track.json`), n = tr.frames.length;
    el.style.transformOrigin = '0 0';
    HF.every((t) => {
      const ct = t - (+on.dataset.start || 0) + (+on.dataset.mediaStart || 0), f = Math.max(0, Math.min(n - 1, ct * tr.fps)), i = Math.floor(f), j = Math.min(n - 1, i + 1), u = f - i;
      const A = tr.frames[i].quad, B = tr.frames[j].quad, W = on.offsetWidth, H = on.offsetHeight;
      const fit = getComputedStyle(on).objectFit, s = (fit === 'contain' ? Math.min : Math.max)(W / tr.width, H / tr.height), ox = on.offsetLeft + (W - tr.width * s) / 2, oy = on.offsetTop + (H - tr.height * s) / 2;
      const q = A.map((p, c) => [ox + s * (p[0] + u * (B[c][0] - p[0])) - el.offsetLeft, oy + s * (p[1] + u * (B[c][1] - p[1])) - el.offsetTop]);
      el.style.transform = `matrix3d(${HF.quad(q, el.offsetWidth, el.offsetHeight).join(',')})`;
    });
    return el;
  };

  /** A person (any subject) of footage in front of the page's layers, words between standing behind them: `host` is a box
   *  holding a second <video class="clip"> (its own id) of the clip playing behind, the same box, fit and data-start /
   *  data-media-start, filling the host; each frame the host is masked by the clip's lift matte, `cut` 'media/<clip>-<f>'
   *  (`node run.js lift public/media/<clip>.mp4 --at <s> --seconds <n>`; its twin <script src="media/<clip>-<f>.matte.json.js">
   *  before the kit). Outside the matte's stretch the host hides. Seek-safe (HF.every); the mattes load before frame 0. To
   *  shrink or move the person, transform the box holding both copies. The edge keeps the footage's own pixels: a soft
   *  edge (hair) carries a thin band of the room's colour, seen on a word far from the room's tones. */
  HF.cutout = (hostSel, cut, o = {}) => {
    const host = one(hostSel), v = host.querySelector('video'), m = HF.data(`${cut}.matte.json`);
    if (!v) throw new Error('HF.cutout: the host holds a second <video class="clip"> of the clip');
    const url = (i) => `${cut}.matte/${String(i + 1).padStart(4, '0')}.png`;
    hold(Promise.all(Array.from({ length: m.frames }, (_, i) => { const im = new Image(); im.src = url(i); return im.decode().catch(() => {}); })));
    const cs = getComputedStyle(v);
    for (const k of ['maskSize', 'webkitMaskSize']) host.style[k] = cs.objectFit === 'contain' ? 'contain' : 'cover';
    for (const k of ['maskPosition', 'webkitMaskPosition']) host.style[k] = cs.objectPosition;
    for (const k of ['maskRepeat', 'webkitMaskRepeat']) host.style[k] = 'no-repeat';
    HF.every((t) => {
      const i = Math.round((t - (+v.dataset.start || 0) + (+v.dataset.mediaStart || 0) - (m.from || 0)) * m.fps), on = i >= 0 && i < m.frames;
      host.style.visibility = on ? '' : 'hidden';
      if (on) host.style.maskImage = host.style.webkitMaskImage = `url(${url(i)})`;
    });
    return host;
  };

  /** A figure counting from `from` to `to` while it grows to its size; it decelerates to the end of `dur` (by default
   *  a quarter second before the beat's end), so a still anywhere after `at` catches its last digits rolling.
   *  o: { at, dur, from, decimals, sep ('.' or ','), grow (start scale, 0.55) } */
  HF.count = (sel, to, o = {}) => {
    const el = one(sel), st = { v: o.from ?? 0 }, d = o.decimals ?? 0, sep = o.sep ?? ',', at = o.at ?? 0.3;
    const dur = o.dur ?? Math.max(1.6, (HF.seconds || 6) - at - 0.25);
    el.style.fontVariantNumeric = 'tabular-nums';
    const show = () => { el.textContent = fmt(st.v, d, sep); };
    show();
    T().to(st, { v: to, duration: dur, ease: o.ease ?? 'power2.out', onUpdate: show }, at);
    if (o.grow !== false) T().fromTo(el, { scale: o.grow ?? 0.55 }, { scale: 1, duration: Math.min(dur, 2.4), ease: o.ease ?? 'power2.out' }, at);
    return el;
  };

  /** Strokes drawn on in order, each by its own measured length; a dashed stroke fades in instead. o: { at, dur, stagger, ease } */
  HF.draw = (sel, o = {}) => {
    const els = all(sel);
    els.forEach((el, i) => {
      const at = (o.at ?? 0) + i * (o.stagger ?? 0.06);
      if (el.getAttribute('stroke-dasharray') || !el.getTotalLength) { T().from(el, { opacity: 0, duration: 0.4 }, at); return; }
      const len = el.getTotalLength() + 2;
      el.style.strokeDasharray = `${len} ${len}`;
      T().fromTo(el, { strokeDashoffset: len }, { strokeDashoffset: 0, duration: o.dur ?? 0.8, ease: o.ease ?? 'power2.inOut' }, at);
      // a filled shape is drawn as its outline first, its fill landing after it
      const fill = getComputedStyle(el).fill;
      if (fill && fill !== 'none' && !/rgba\(0, 0, 0, 0\)/.test(fill)) T().from(el, { fillOpacity: 0, duration: 0.4 }, at + (o.dur ?? 0.8) * 0.7);
    });
    return els;
  };

  // A point of `el`'s outline (in the svg's own units) that faces `side` ('left', 'right', 'top' or 'bottom'); or its
  // box's middle on that side.
  // A point inside one of `boxes` ({x0, y0, x1, y1} in the svg's units: the other named parts) is a poor anchor: a
  // dot there reads as naming that part.
  const anchorOf = (el, side, boxes = []) => {
    const svg = svgOf(el), m = svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
    const at = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(m); };
    const b = el.getBBox(), c = at(b.x + b.width / 2, b.y + b.height / 2);
    const covered = (p) => boxes.some((q) => p.x > q.x0 + 3 && p.x < q.x1 - 3 && p.y > q.y0 + 3 && p.y < q.y1 - 3);
    const facing = (p) => ({ left: c.x - p.x, right: p.x - c.x, top: c.y - p.y, bottom: p.y - c.y }[side]) - 0.6 * (side === 'top' || side === 'bottom' ? Math.abs(p.x - c.x) : Math.abs(p.y - c.y)) - (covered(p) ? 1e4 : 0);
    if (el.getTotalLength && el.tagName !== 'g') {
      const len = el.getTotalLength(); let best = null, score = -Infinity;
      for (let k = 0; k < 96; k++) {
        const q = el.getPointAtLength((k / 96) * len), p = at(q.x, q.y), s = facing(p);
        if (s > score) { score = s; best = p; }
      }
      if (best) return best;
    }
    if (side === 'top' || side === 'bottom') return at(b.x + b.width / 2, side === 'top' ? b.y : b.y + b.height);
    return at(side === 'left' ? b.x : b.x + b.width, b.y + b.height / 2);
  };
  // The point of `el`'s outline (svg units) nearest to (px, py); or its box's nearest point.
  const nearest = (el, px, py) => {
    const svg = svgOf(el), m = svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
    const at = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(m); };
    const d2 = (p) => (p.x - px) ** 2 + (p.y - py) ** 2;
    let best = null;
    if (el.getTotalLength && el.tagName !== 'g') {
      const len = el.getTotalLength();
      for (let k = 0; k < 160; k++) { const q = el.getPointAtLength((k / 160) * len), p = at(q.x, q.y); if (!best || d2(p) < d2(best)) best = p; }
      return best;
    }
    const b = el.getBBox(), c = at(Math.min(Math.max(px, b.x), b.x + b.width), Math.min(Math.max(py, b.y), b.y + b.height));
    return c;
  };

  // The layouts that measure the page (HF.fit, HF.labels): run by HF.done, and again once the web fonts have loaded,
  // so nothing is placed by a fallback font's widths. Each one sets its positions afresh every run.
  const layouts = [];
  const fitted = new Set(), labelled = new Map(), wipes = [];
  // The moment a drawing stands whole: just before the next card wipes over it, else three fifths into the beat.
  const landed = () => (wipes.length ? Math.max(0.5, Math.min(...wipes) - 0.15) : (HF.seconds || 6) * 0.6);

  /** The drawing `el` (an svg <g>) scaled and centred to fill its card's free space: from under the words above it
   *  to above whatever is under it (or the safe area's foot), the label column kept clear when HF.labels names its
   *  parts in one, its line weights kept. o: { box: [x0, y0, x1, y1] to give the box yourself, max (largest scale, 4) }. HF.done fits '#hero'
   *  this way when no HF.fit was called. */
  HF.fit = (sel, o = {}) => {
    const el = one(sel);
    if (!el || !(el instanceof SVGGElement) || fitted.has(el)) return null;
    fitted.add(el);
    // the drawing's own parts go in a wrapper of their own, so a push or a carry on `el` keeps working
    const inner = make('g', { class: 'hf-fit' });
    [...el.childNodes].filter((c) => !(c.classList && c.classList.contains('hf-labels'))).forEach((c) => inner.appendChild(c));
    el.insertBefore(inner, el.firstChild);
    layouts.unshift(() => {
      inner.removeAttribute('transform');
      const was = T().time();
      T().time(landed());
      // measured in the drawing's own units, so a push, a carry or a wipe running on `el` never moves the fit
      const mp = el.parentNode.getScreenCTM(), bb = inner.getBBox();
      const pt = (x, y, m) => { const q = svgOf(el).createSVGPoint(); q.x = x; q.y = y; return q.matrixTransform(m); };
      const S = scaleOf(), loc = (q) => ({ x: (q.x - S.x) / S.k, y: (q.y - S.y) / S.k });
      const c0 = loc(pt(bb.x, bb.y, mp)), c1 = loc(pt(bb.x + bb.width, bb.y + bb.height, mp));
      const r = { left: Math.min(c0.x, c1.x), right: Math.max(c0.x, c1.x), top: Math.min(c0.y, c1.y), bottom: Math.max(c0.y, c1.y) };
      r.width = r.right - r.left; r.height = r.bottom - r.top;
      let box = o.box;
      if (!box) {
        const root = document.getElementById('root'), card = el.closest('.hf-card') || root;
        const mine = (x) => (x.closest('.hf-card') || root) === card;
        let top = SAFE.y0 + 140, bot = SAFE.y1 - 20;
        for (const x of texts()) {
          if (!mine(x) || el.contains(x) || !visible(x)) continue;
          const q = rect(x);
          if (!q.width) continue;
          // a word over the drawing's middle (as it was drawn) is above it, else under it
          if (q.top + q.bottom < r.top + r.bottom) top = Math.max(top, q.bottom + 36);
          else bot = Math.min(bot, q.top - 36);
        }
        for (const x of card.querySelectorAll('canvas, svg > *')) {
          if (!mine(x) || el.contains(x) || x.contains(el) || x.tagName === 'defs' || !visible(x)) continue;
          const q = rect(x);
          if (q.width > 40 && q.top + q.bottom > r.top + r.bottom) bot = Math.min(bot, q.top - 36);
        }
        const lab = labelled.get(el), col = lab ? lab.width + 100 : 0;
        box = [SAFE.x0 + (lab && lab.side === 'left' ? col : 0), top, SAFE.x1 - (lab && lab.side === 'right' ? col : 0), bot];
        if (lab) {
          // the names in a column beside the drawing when that costs it little; else the drawing takes the whole card,
          // a margin round it, and each name stands beside its own part in the free ground (HF.labels)
          const W = SAFE.x1 - SAFE.x0, H = bot - top;
          const sCol = Math.min((box[2] - box[0]) / r.width, H / r.height), sFree = Math.min(W / r.width, H / r.height) * 0.84;
          lab.mode = sCol >= sFree * 0.9 ? 'column' : 'free';
          lab.area = [SAFE.x0, top, SAFE.x1, bot];
          if (lab.mode === 'free') box = [SAFE.x0 + W * 0.08, top + H * 0.08, SAFE.x1 - W * 0.08, bot - H * 0.08];
        }
      }
      const [x0, y0, x1, y1] = box, s = Math.min((x1 - x0) / r.width, (y1 - y0) / r.height, o.max ?? 4);
      const t = pt(S.x + S.k * (x0 + x1) / 2, S.y + S.k * (y0 + y1) / 2, mp.inverse()), cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
      if (s > 0.2 && isFinite(s)) inner.setAttribute('transform', `translate(${t.x} ${t.y}) scale(${s}) translate(${-cx} ${-cy})`);
      // the line weights stay 7, 3.5 and 2.2 px at any scale (the sheet multiplies them by --k)
      inner.style.setProperty('--k', String(s > 0.2 && isFinite(s) ? 1 / s : 1));
      T().time(was);
    });
    return inner;
  };

  /** Each part named beside the drawing: items are [part selector, name, 'hot'?]. In a column, each name sits level
   *  with its own part, a dot on the part's outline facing the column and a leader running straight across to it;
   *  names too close to share a level are spread round their parts' heights in the parts' order, so no two leaders
   *  cross. When a column would shrink the drawing (a wide one in the tall frame), the drawing takes the whole card
   *  and each name stands beside its own part in the free ground, its leader short and crossing no other (HF.fit
   *  picks). A name of more than
   *  fourteen letters breaks onto two lines, so the names never outweigh the drawing. A drawing filling the frame's
   *  width with no room for either leaves its names as tags on plates beside their dots. The parts are measured as
   *  they stand when the drawing is whole. o: { at, side ('right' (default) | 'left'), size (30 px; 26 for 8 names or more),
   *  into ('#hero') } */
  HF.labels = (svgSel, items, o = {}) => {
    const svg = one(svgSel), into = one(o.into) || svg, size = o.size ?? (items.length >= 8 ? 26 : 30), lh = size * 1.1, pad = size * 0.5, at0 = o.at ?? 1, side0 = o.side === 'left' ? 'left' : 'right';
    const g = make('g', { class: 'hf-labels' }, into);
    // (the size as a style: the house sheet's svg text size would beat a font-size attribute)
    const probe = make('text', { class: 'hf-label', style: `font-size:${size}px` });
    // a long name broken at the space nearest its middle
    const lines = (text) => {
      const sp = [...text.matchAll(/ /g)].map((m) => m.index);
      if (text.length <= 14 || !sp.length) return [text];
      const k = sp.reduce((b, i) => (Math.abs(i - text.length / 2) < Math.abs(b - text.length / 2) ? i : b));
      return [text.slice(0, k), text.slice(k + 1)];
    };
    const measure = (r) => { svg.appendChild(probe); r.w = Math.max(...r.lines.map((l) => { probe.textContent = l; return probe.getComputedTextLength(); })); probe.remove(); };
    const rows = items.map(([sel, text, hot], i) => {
      const part = one(sel);
      if (!part) throw new Error(`HF.labels: no part ${sel}`);
      const lead = make('path', { class: 'hf-label-leader', pathLength: 1, 'stroke-dasharray': '1 1' }, g);
      const plate = make('rect', { class: 'hf-label-plate', rx: 8 }, g);
      const dot = make('circle', { class: 'hf-label-dot', r: 7 }, g);
      const t = make('text', { class: `hf-label${hot ? ' hot' : ''}` }, g);
      const r = { part, text, lead, plate, dot, t, lines: lines(text) };
      r.h = r.lines.length * lh;
      r.lines.forEach((l, k) => { make('tspan', { dy: k ? lh : 0 }, t).textContent = l; });
      const at = at0 + i * (o.stagger ?? 0.12);
      T().fromTo(lead, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.35, ease: HF.EASE.enter }, at);
      T().from(dot, { scale: 0, transformOrigin: '50% 50%', duration: 0.3, ease: 'back.out(2.5)' }, at);
      T().from([plate, t], { opacity: 0, duration: 0.35, ease: 'power3.out' }, at + 0.15);
      return r;
    });
    rows.forEach(measure);
    const lab = into !== svg ? { side: side0, width: Math.max(...rows.map((r) => r.w)), rows, size, mode: 'column' } : null;
    if (lab) labelled.set(into, lab);
    layouts.push(() => {
      const was = T().time();
      T().time(Math.max(at0 + 0.5, landed()));
      g.removeAttribute('transform');
      const toInto = g.getScreenCTM().inverse().multiply(svg.getScreenCTM());
      rows.forEach(measure);
      const wide = Math.max(...rows.map((r) => r.w));
      if (lab) lab.width = wide;
      const free = lab && lab.mode === 'free' && into.querySelector(':scope > .hf-fit');
      const boxOf = (el) => {
        const m = svg.getScreenCTM().inverse().multiply(el.getScreenCTM()), b = el.getBBox(), p = svg.createSVGPoint(), xs = [], ys = [];
        for (const [px, py] of [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]) { p.x = px; p.y = py; const q = p.matrixTransform(m); xs.push(q.x); ys.push(q.y); }
        return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
      };
      const boxes = new Map(rows.map((r) => [r, boxOf(r.part)]));
      // a part's own outline that is not under another named part (a smaller part on it, a pipe running into it)
      const others = (r) => rows.filter((q) => q !== r && !(r.part.contains(q.part))).map((q) => boxes.get(q)).filter((q) => {
        const o = boxes.get(r); return !(q.x0 <= o.x0 && q.y0 <= o.y0 && q.x1 >= o.x1 && q.y1 >= o.y1);
      });
      for (const r of rows) { r.a = anchorOf(r.part, side0, others(r)); r.d = null; }
      const right = side0 === 'right';
      // the drawing's own box in the svg's units: the column starts past it (a part's dot may sit well inside it)
      const body = into.querySelector(':scope > .hf-fit'), corners = [];
      if (body) {
        const mm = svg.getScreenCTM().inverse().multiply(body.getScreenCTM()), b = body.getBBox(), p = svg.createSVGPoint();
        for (const [px, py] of [[b.x, b.y], [b.x + b.width, b.y + b.height]]) { p.x = px; p.y = py; corners.push(p.matrixTransform(mm)); }
      }
      let edge = right ? Math.max(...rows.map((r) => r.a.x)) + 56 : Math.min(...rows.map((r) => r.a.x)) - 56;
      if (corners.length) edge = right ? Math.max(edge, Math.max(...corners.map((c) => c.x)) + 32) : Math.min(edge, Math.min(...corners.map((c) => c.x)) - 32);
      const x = right ? Math.min(edge, SAFE.x1 - wide) : Math.max(edge, SAFE.x0 + wide);
      const tag = !free && (right ? SAFE.x1 - edge < wide * 0.8 : edge - SAFE.x0 < wide * 0.8);
      // each name is a block of its lines, placed by its middle (r.cy), where its leader lands
      if (free) {
        // each name beside its own part in the free ground: the drawing, the words and each name placed before it
        // are marked on a coarse grid, and each name takes the nearest spot round its part that covers none of them,
        // its leader short and crossing no other
        const C = 12, GW = Math.ceil(FW / C), GH = Math.ceil(FH / C), busy = new Uint8Array(GW * GH);
        const cells = (x0, y0, x1, y1, f) => {
          for (let j = Math.max(0, Math.floor(y0 / C)); j <= Math.min(GH - 1, Math.floor(y1 / C)); j++) for (let i = Math.max(0, Math.floor(x0 / C)); i <= Math.min(GW - 1, Math.floor(x1 / C)); i++) f(j * GW + i);
        };
        const mark = (x0, y0, x1, y1) => cells(x0, y0, x1, y1, (k) => { busy[k] = 1; });
        const cost = (x0, y0, x1, y1) => { let n = 0; cells(x0, y0, x1, y1, (k) => { n += busy[k]; }); return n; };
        const seg = (a, b, f) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8); for (let k = 0; k <= n; k++) f(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n, k / n); };
        const toSvg = svg.getScreenCTM().inverse(), p = svg.createSVGPoint();
        for (const e of body.querySelectorAll('path, line, polyline, polygon, rect, circle, ellipse')) {
          if (!e.getTotalLength || !visible(e)) continue;
          const m = toSvg.multiply(e.getScreenCTM()), k = Math.hypot(m.a, m.b), st = getComputedStyle(e);
          if (st.stroke !== 'none') {
            const len = e.getTotalLength(), sw = ((parseFloat(st.strokeWidth) || 0) * k) / 2 + 4;
            for (let d = 0; d <= len; d += Math.max(0.5, 6 / k)) { const q = e.getPointAtLength(d); p.x = q.x; p.y = q.y; const c = p.matrixTransform(m); mark(c.x - sw, c.y - sw, c.x + sw, c.y + sw); }
          }
          if (st.fill !== 'none' && !/rgba\(0, 0, 0, 0\)/.test(st.fill)) {
            const b = boxOf(e), mi = m.inverse();
            for (let y = b.y0; y <= b.y1; y += C / 2) for (let x = b.x0; x <= b.x1; x += C / 2) { p.x = x; p.y = y; if (e.isPointInFill(p.matrixTransform(mi))) mark(x, y, x, y); }
          }
        }
        for (const t of texts()) if (!g.contains(t) && visible(t) && (t.closest('.hf-card') || null) === (into.closest('.hf-card') || null)) { const q = rect(t); if (q.width) mark(q.left - 8, q.top - 8, q.right + 8, q.bottom + 8); }
        // the svg's other drawings (a wave read under the hero, a second figure)
        for (const e of svg.children) if (!e.contains(into) && !into.contains(e) && e.getBBox && e.tagName !== 'defs' && visible(e)) { const b = boxOf(e); mark(b.x0, b.y0, b.x1, b.y1); }
        // names stay in the drawing's own room (between the words above it and whatever is under it)
        const [ax0, ay0, ax1, ay1] = lab.area || [SAFE.x0, SAFE.y0, SAFE.x1, SAFE.y1];
        const leads = [];
        const cross = (a, b) => leads.some(([c, d]) => {
          const o = (p1, p2, p3) => Math.sign((p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x));
          return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
        });
        for (const r of rows) {
          const B = boxes.get(r), w = r.w + 20, h = r.h + 12, cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2;
          let best = null;
          for (const gap of [16, 36, 64, 100, 150, 220, 320]) for (const k of [0, 1, -1, 2, -2]) {
            for (const [side, x0, y0] of [['right', B.x1 + gap, cy + k * h * 0.7 - h / 2], ['left', B.x0 - gap - w, cy + k * h * 0.7 - h / 2],
              ['up', cx + k * w * 0.3 - w / 2, B.y0 - gap - h], ['down', cx + k * w * 0.3 - w / 2, B.y1 + gap]]) {
              if (x0 < ax0 - 10 || x0 + w > ax1 + 10 || y0 < ay0 || y0 + h > ay1) continue;
              // the leader from the part's box to the name's near edge
              const end = side === 'right' ? { x: x0, y: y0 + h / 2 } : side === 'left' ? { x: x0 + w, y: y0 + h / 2 } : side === 'up' ? { x: x0 + w / 2, y: y0 + h } : { x: x0 + w / 2, y: y0 };
              const start = { x: Math.min(Math.max(end.x, B.x0), B.x1), y: Math.min(Math.max(end.y, B.y0), B.y1) };
              let over = 0;
              seg(start, end, (x, y, f) => { if (f > 0.15) cells(x, y, x, y, (q) => { over += busy[q]; }); });
              const c = cost(x0, y0, x0 + w, y0 + h) * 1000 + over * 40 + (cross(start, end) ? 5000 : 0) + gap + Math.abs(k) * 24;
              if (!best || c < best.c) best = { c, side, x0, y0, end };
            }
          }
          // nothing clear round the part (a dense drawing): the nearest clear spot anywhere in the room, a longer leader
          if (!best || best.c >= 1000) {
            for (let y0 = ay0; y0 + h <= ay1; y0 += 24) for (let x0 = ax0; x0 + w <= ax1; x0 += 24) {
              const side = x0 >= B.x1 ? 'right' : x0 + w <= B.x0 ? 'left' : y0 + h <= B.y0 ? 'up' : y0 >= B.y1 ? 'down' : null;
              if (!side) continue;
              const end = side === 'right' ? { x: x0, y: y0 + h / 2 } : side === 'left' ? { x: x0 + w, y: y0 + h / 2 } : side === 'up' ? { x: x0 + w / 2, y: y0 + h } : { x: x0 + w / 2, y: y0 };
              const start = { x: Math.min(Math.max(end.x, B.x0), B.x1), y: Math.min(Math.max(end.y, B.y0), B.y1) };
              const c = cost(x0, y0, x0 + w, y0 + h) * 1000 + (cross(start, end) ? 5000 : 0) + Math.hypot(end.x - start.x, end.y - start.y) * 1.5;
              if (!best || c < best.c) best = { c, side, x0, y0, end };
            }
          }
          if (!best) best = { side: 'right', x0: Math.min(B.x1 + 16, SAFE.x1 - w), y0: cy - h / 2 };
          best.end = best.end || { x: best.x0, y: best.y0 + h / 2 };
          r.side = best.side === 'right' ? 'right' : best.side === 'left' ? 'left' : 'mid';
          r.x = r.side === 'right' ? best.x0 + 10 : r.side === 'left' ? best.x0 + w - 10 : best.x0 + w / 2;
          r.cy = best.y0 + h / 2;
          r.a = nearest(r.part, best.end.x, best.end.y);
          r.d = `M${r.a.x} ${r.a.y} L${best.end.x} ${best.end.y}`;
          mark(best.x0, best.y0, best.x0 + w, best.y0 + h);
          seg(r.a, best.end, (x, y) => mark(x - 3, y - 3, x + 3, y + 3));
          leads.push([r.a, best.end]);
        }
      } else if (tag) {
        // no room for a column: each name on a plate beside its dot, the dots spread down the parts' outer edges
        const bs = rows.map((r) => rect(r.part)), top = Math.min(...bs.map((b) => b.top)), bot = Math.max(...bs.map((b) => b.bottom));
        const order = rows.map((r, i) => [r, bs[i].top]).sort((p, q) => p[1] - q[1]).map(([r]) => r);
        order.forEach((r, i) => { r.a = nearest(r.part, right ? SAFE.x1 : SAFE.x0, top + ((i + 0.5) / order.length) * (bot - top)); r.cy = r.a.y; });
        order.forEach((r, i) => {
          r.side = r.a.x + 22 + r.w <= SAFE.x1 ? 'right' : 'left';
          r.x = r.side === 'right' ? r.a.x + 22 : Math.max(r.a.x - 22, SAFE.x0 + r.w);
          if (i) r.cy = Math.max(r.cy, order[i - 1].cy + (order[i - 1].h + r.h) / 2 + pad);
        });
      } else {
        // level with each part; a run of names too close for one each is centred on its parts and spread
        const col = rows.slice().sort((p, q) => p.a.y - q.a.y);
        const groups = col.map((r) => ({ rows: [r], want: r.a.y }));
        const span = (gr) => gr.rows.reduce((s, r) => s + r.h, 0) + pad * (gr.rows.length - 1);
        const lo = (gr) => Math.min(Math.max(gr.want - span(gr) / 2, SAFE.y0), SAFE.y1 - span(gr));
        for (let merged = true; merged;) {
          merged = false;
          for (let i = 1; i < groups.length; i++) {
            if (lo(groups[i]) < lo(groups[i - 1]) + span(groups[i - 1]) + pad) {
              const a = groups[i - 1], b = groups[i], n = a.rows.length + b.rows.length;
              groups.splice(i - 1, 2, { rows: [...a.rows, ...b.rows], want: (a.want * a.rows.length + b.want * b.rows.length) / n });
              merged = true;
              break;
            }
          }
        }
        for (const gr of groups) { let y = lo(gr); for (const r of gr.rows) { r.cy = y + r.h / 2; y += r.h + pad; } }
        rows.forEach((r) => { r.side = side0; r.x = x; });
        // a spread name's dot slides along its part to the name's level, so parts side by side never share a leader
        for (const r of rows) {
          if (Math.abs(r.cy - r.a.y) > 2) { const q = nearest(r.part, r.a.x, r.cy); if (Math.abs(q.y - r.cy) < Math.abs(r.a.y - r.cy)) r.a = q; }
        }
      }
      g.setAttribute('transform', `matrix(${toInto.a} ${toInto.b} ${toInto.c} ${toInto.d} ${toInto.e} ${toInto.f})`);
      for (const r of rows) {
        const mid = r.side === 'mid', rt = r.side === 'right', end = r.x - (rt ? 8 : -8);
        // straight across at the part's height, then a short jog to the name at the column's edge (a free name's
        // leader is set where it was placed)
        const jog = rt ? Math.max(r.a.x + 12, end - 26) : Math.min(r.a.x - 12, end + 26);
        r.lead.setAttribute('d', r.d || (tag ? `M${r.a.x} ${r.a.y} L${end} ${r.cy}` : `M${r.a.x} ${r.a.y} L${jog} ${r.a.y} L${end} ${r.cy}`));
        r.dot.setAttribute('cx', r.a.x);
        r.dot.setAttribute('cy', r.a.y);
        // a name too wide for its room is set smaller, never cut
        const room = mid ? r.w : rt ? SAFE.x1 - r.x : r.x - SAFE.x0, fs = r.w > room ? Math.max(20, Math.floor((size * room) / r.w)) : size;
        // the first line's baseline: the block's top plus a cap height
        for (const [k, v] of Object.entries({ x: r.x, y: r.cy - r.h / 2 + fs * 0.8, 'text-anchor': mid ? 'middle' : rt ? 'start' : 'end' })) r.t.setAttribute(k, v);
        r.t.style.fontSize = `${fs}px`;
        for (const ts of r.t.children) ts.setAttribute('x', r.x);
        const bb = r.t.getBBox();
        for (const [k, v] of Object.entries({ x: bb.x - 12, y: bb.y - 4, width: bb.width + 24, height: bb.height + 8 })) r.plate.setAttribute(k, v);
        r.plate.style.display = tag ? '' : 'none';
      }
      T().time(was);
    });
    return g;
  };

  /** Dots riding the path `sel` for the whole beat (what flows through the mechanism: water, current, a signal...).
   *  o: { n (12), r (8), color, speed (laps a beat, 1.5), at (0), tail (its streak, a share of the path) } */
  HF.flow = (sel, o = {}) => {
    const path = one(sel), len = path.getTotalLength(), n = o.n ?? 12, par = path.parentNode, color = paint(o.color, path) || css('--hot', path) || '#FF4D12';
    // each dot drags a fading streak along the path behind it (motion-blur-streak's echo trail), so a still reads its run
    const tail = (o.tail ?? Math.min(0.07, 0.6 / n)) * len;
    const trails = Array.from({ length: n }, (_, i) => make('path', { fill: 'none', stroke: color, 'stroke-linecap': 'round', 'stroke-width': (o.r ?? 8) * 1.1, opacity: 0.35 }, par));
    const dots = Array.from({ length: n }, (_, i) => make('circle', { r: (o.r ?? 8) * (0.75 + 0.5 * rand(i, 3)), fill: color }, par));
    const st = { p: 0 };
    const place = () => dots.forEach((d, i) => {
      const s = ((i / n + st.p * (o.speed ?? 1.5)) % 1) * len, q = path.getPointAtLength(s);
      d.setAttribute('cx', q.x); d.setAttribute('cy', q.y);
      let pts = '';
      for (let k = 0; k <= 6; k++) { const b = path.getPointAtLength(Math.max(0, s - (tail * k) / 6)); pts += `${k ? 'L' : 'M'}${b.x.toFixed(1)} ${b.y.toFixed(1)} `; }
      trails[i].setAttribute('d', pts);
    });
    place();
    T().to(st, { p: 1, duration: HF.seconds || 6, ease: 'none', onUpdate: place }, 0);
    if (o.at) T().from([...trails, ...dots], { opacity: 0, duration: 0.4, stagger: 0.015 }, o.at);
    return dots;
  };

  /** A swarm: `n` particles filling the shape `sel` (a closed svg shape: a chamber, a pipe's bore, a region of a map,
   *  a reservoir), each drifting inside it all beat, the share o.hot of them in the accent: what the part holds made
   *  a texture (charge, gas, grains, people, money). o: { n (260), r (4), at, hot (0.15), speed (1) } */
  HF.swarm = (sel, o = {}) => {
    const shape = one(sel), par = shape.parentNode, n = o.n ?? 260, b = shape.getBBox(), out = [];
    const fg = css('--fg', shape) || '#D8DCD3', ac = css('--hot', shape) || '#FF4D12';
    const p = svgOf(shape).createSVGPoint();
    const inside = (x, y) => { p.x = x; p.y = y; return shape.isPointInFill(p); };
    for (let i = 0; out.length < n && i < n * 40; i++) {
      const x = b.x + rand(i, 21) * b.width, y = b.y + rand(i, 22) * b.height;
      if (inside(x, y)) out.push({ x, y, r: (o.r ?? 4) * (0.6 + 0.8 * rand(i, 23)), a: rand(i, 24) * 6.28, hot: rand(i, 25) < (o.hot ?? 0.15) });
    }
    const g = make('g', { class: 'hf-swarm' }, par);
    // the particles sit in the shape's own units, under its own transform
    if (shape.getAttribute('transform')) g.setAttribute('transform', shape.getAttribute('transform'));
    const dots = out.map((q) => make('circle', { r: q.r, fill: q.hot ? ac : fg }, g));
    HF.every((t) => out.forEach((q, i) => {
      // a slow wander round its seat, kept inside the shape
      const v = (o.speed ?? 1) * 0.9, x = q.x + 9 * Math.sin(t * v + q.a) + 5 * Math.sin(t * v * 2.3 + i), y = q.y + 9 * Math.cos(t * v * 0.8 + q.a * 1.7);
      const ok = inside(x, y);
      dots[i].setAttribute('cx', ok ? x : q.x); dots[i].setAttribute('cy', ok ? y : q.y);
    }));
    T().from(dots, { opacity: 0, scale: 0, transformOrigin: '50% 50%', duration: 0.4, stagger: { each: 0.6 / Math.max(1, dots.length), from: 'random' } }, o.at ?? 0.4);
    return g;
  };

  // A canvas filling `el`, redrawn by `paint(ctx, t)` from the timeline (t: seconds into the beat).
  const canvasIn = (el, paint) => {
    const w = el.clientWidth, h = el.clientHeight, c = document.createElement('canvas');
    c.width = w; c.height = h; c.style.cssText = 'position:absolute;left:0;top:0;';
    el.appendChild(c);
    const ctx = c.getContext('2d'), st = { t: 0 };
    const draw = () => { ctx.clearRect(0, 0, w, h); paint(ctx, st.t, w, h); };
    T().to(st, { t: HF.seconds || 6, duration: HF.seconds || 6, ease: 'none', onUpdate: draw }, 0);
    draw();
    return c;
  };

  /** A dot grid of a count: `n` fine dots filling `el` (columns from its shape unless o.cols), laid in at `at`, then
   *  the last `lit` of them turning the accent column by column, a bright front sweeping through them until a
   *  quarter second before the beat's end (o.litDur), so a still catches the share filling. o.unit ('media/<picture>', or
   *  an <img> or <video> of the page): each unit is the counted thing's own picture, cropped square, the lit share in its
   *  own colour and the rest dimmed toward the ground, so the grid could carry no other company's number.
   *  o: { n, cols, lit, at, dur, litAt, litDur, color, accent, unit } */
  HF.dots = (sel, o = {}) => {
    const el = one(sel), n = o.n ?? 400, at = o.at ?? 0.5, dur = o.dur ?? 1.2, lit = o.lit ?? 0;
    const litAt = o.litAt ?? at + dur, litDur = o.litDur ?? Math.max(0.9, (HF.seconds || 6) - litAt - 0.25);
    const fg = paint(o.color, el) || css('--fg', el) || '#D8DCD3', ac = paint(o.accent, el) || css('--hot', el) || '#FF4D12';
    // (a unit named by its file is a hidden <img> in the page, so the page's load waits for it: no hold of its own)
    const unit = typeof o.unit === 'string' ? el.appendChild(Object.assign(document.createElement('img'), { src: o.unit, alt: '', style: 'display:none' })) : o.unit ? one(o.unit) : null;
    return canvasIn(el, (ctx, t, w, h) => {
      const cols = o.cols ?? Math.max(1, Math.round(Math.sqrt((n * w) / h))), rows = Math.ceil(n / cols);
      // the grid fills the box; a grid of few dots keeps them fine and centred, never swollen to fill it (a picture unit may be larger)
      const cap = unit ? 200 : 40, px = Math.min(w / cols, cap), py = Math.min(h / rows, cap), r = Math.min(px, py) * 0.32, x0 = (w - px * cols) / 2, y0 = (h - py * rows) / 2;
      const iw = unit && (unit.naturalWidth || unit.videoWidth), ih = unit && (unit.naturalHeight || unit.videoHeight), sq = Math.min(iw, ih);
      const front = Math.min(1, Math.max(0, (t - litAt) / litDur));
      for (let k = 0; k < n; k++) {
        const c = Math.floor(k / rows), row = k % rows;
        const p = ease((t - at - (c / cols) * dur * 0.7 - rand(k) * 0.12) / 0.35);
        if (p <= 0) continue;
        // the lit share fills in the order its dots come, its front a column wide and brightest
        const q = k >= n - lit ? (k - (n - lit) + 0.5) / Math.max(1, lit) : 2, edge = front * 1.04 - q;
        const on = edge > 0, rim = on && edge < 0.04;
        const scan = 0.5 + 0.5 * Math.sin(t * 3 - c * 0.45);
        if (unit) {
          if (!iw) continue;
          const s = Math.min(px, py) * 0.86 * (0.6 + 0.4 * p) * (rim ? 1.15 : 1);
          ctx.globalAlpha = (on ? 1 : 0.22 + 0.1 * scan) * p;
          ctx.drawImage(unit, (iw - sq) / 2, (ih - sq) / 2, sq, sq, x0 + px * (c + 0.5) - s / 2, y0 + py * (row + 0.5) - s / 2, s, s);
          continue;
        }
        ctx.globalAlpha = (on ? 1 : 0.5 + 0.35 * scan) * p;
        ctx.fillStyle = on ? ac : fg;
        ctx.beginPath(); ctx.arc(x0 + px * (c + 0.5), y0 + py * (row + 0.5), r * (0.6 + 0.4 * p) * (rim ? 1.5 : 1), 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  };

  /** `text` (a figure) assembled from dots flying in from a golden-angle cloud and settling into its glyphs, a few
   *  strays still drifting round it. o: { at, dur, font ('900 300px "HF Cond"'), step (7), r, color, accent, share (0.12 accent) } */
  HF.stipple = (sel, text, o = {}) => {
    const el = one(sel), at = o.at ?? 0.4, dur = o.dur ?? 1.6, step = o.step ?? 7;
    const fg = paint(o.color, el) || css('--fg', el) || '#D8DCD3', ac = paint(o.accent, el) || css('--hot', el) || '#FF4D12';
    let pts = null, ready = false;
    const sample = (w, h) => {
      // the figure's digits fill the box's height from its left edge, as a .hf-figure stands (narrowed to its width)
      const font = o.font || `900 ${Math.round(h * 1.3)}px "HF Cond"`;
      ready = document.fonts ? document.fonts.check(font) : true;
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.font = font; x.textBaseline = 'alphabetic'; x.textAlign = 'left'; x.fillStyle = '#000';
      const m = x.measureText(text).width; if (m > w * 0.98) { x.font = font.replace(/(\d+)px/, (_, s) => `${Math.floor((s * w * 0.98) / m)}px`); }
      x.fillText(text, 2, h * 0.97);
      const d = x.getImageData(0, 0, w, h).data, out = [];
      for (let yy = 0; yy < h; yy += step) for (let xx = (yy / step) % 2 ? step / 2 : 0; xx < w; xx += step) if (d[(Math.floor(yy) * w + Math.floor(xx)) * 4 + 3] > 140) out.push([xx + (rand(out.length, 1) - 0.5) * step * 0.5, yy + (rand(out.length, 2) - 0.5) * step * 0.5]);
      pts = out;
    };
    return canvasIn(el, (ctx, t, w, h) => {
      if (!pts || !ready) sample(w, h);
      const n = pts.length, R = Math.max(w, h) * 0.75, r = o.r ?? step * 0.42;
      for (let i = 0; i < n; i++) {
        const a = i * GOLDEN, sxp = w / 2 + Math.cos(a) * R * (0.4 + 0.6 * rand(i, 4)), syp = h / 2 + Math.sin(a) * R * (0.4 + 0.6 * rand(i, 5));
        const p = ease((t - at - rand(i, 6) * dur * 0.45) / (dur * 0.55)), [tx, ty] = pts[i];
        const wob = 1.2 * Math.sin(t * 2.2 + i);
        ctx.fillStyle = rand(i, 7) < (o.share ?? 0.12) ? ac : fg;
        ctx.globalAlpha = Math.min(1, p * 3);
        ctx.beginPath(); ctx.arc(sxp + (tx - sxp) * p + wob, syp + (ty - syp) * p + wob * 0.6, r * (0.7 + 0.5 * rand(i, 8)), 0, 7); ctx.fill();
      }
      // strays: a halo of dots still drifting at the figure's edge
      for (let i = 0; i < Math.round(n * 0.05); i++) {
        const a = i * GOLDEN * 3 + t * 0.2, q = pts[(i * 37) % n];
        ctx.globalAlpha = 0.85 * ease((t - at - dur) / 0.5);
        ctx.fillStyle = rand(i, 9) < 0.3 ? ac : fg;
        ctx.beginPath(); ctx.arc(q[0] + Math.cos(a) * (14 + 26 * rand(i, 10)), q[1] + Math.sin(a) * (14 + 26 * rand(i, 11)), r * 0.7, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  };

  /** A stippled ring of shares (parts: [{ v, color }]) drawn round from twelve o'clock, then breathing; o.middle
   *  puts the share that matters in its hole, counting, over a note (the source's ring holds its percentage).
   *  o: { at, dur, width (ring band, 70), dots (1600), middle: { v, decimals, sep, unit, note } } */
  HF.ring = (sel, parts, o = {}) => {
    const el = one(sel), at = o.at ?? 0.5, dur = o.dur ?? 1.6, n = o.dots ?? 1600, band = o.width ?? 70;
    const total = parts.reduce((s, p) => s + p.v, 0), fg = css('--fg', el) || '#D8DCD3', colors = parts.map((p) => paint(p.color, el) || fg);
    if (o.middle) {
      const m = document.createElement('div'), mid = o.middle;
      m.className = 'hf-ring-mid';
      m.innerHTML = '<b><i></i><span class="unit"></span></b><small></small>';
      m.querySelector('b').style.fontSize = `${Math.round(Math.min(el.clientWidth, el.clientHeight) * 0.22)}px`;
      m.querySelector('.unit').textContent = mid.unit || '';
      m.querySelector('small').textContent = mid.note || '';
      el.appendChild(m);
      HF.count(m.querySelector('i'), mid.v, { at, decimals: mid.decimals, sep: mid.sep, grow: false });
      T().from(m, { opacity: 0, scale: 0.8, duration: 0.6, ease: 'power3.out' }, at + 0.2);
    }
    const edges = []; let acc = 0; for (const p of parts) { acc += p.v / total; edges.push(acc); }
    return canvasIn(el, (ctx, t, w, h) => {
      const R = Math.min(w, h) / 2 - band / 2 - 6;
      for (let i = 0; i < n; i++) {
        const f = i / n, k = edges.findIndex((e) => f <= e), a = f * Math.PI * 2 - Math.PI / 2;
        const p = ease((t - at - f * dur) / 0.4);
        if (p <= 0) continue;
        const rr = R + (rand(i, 1) - 0.5) * band + Math.sin(t * 2 + i) * 1.5;
        ctx.globalAlpha = p; ctx.fillStyle = colors[k] || fg;
        ctx.beginPath(); ctx.arc(w / 2 + Math.cos(a) * rr, h / 2 + Math.sin(a) * rr, 3.4 + 1.6 * rand(i, 2), 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  };

  /** Bars in `el` (items: [{ label, v, tag, hot }]) growing from the baseline as their values count, each bar's height
   *  its value (no ordinal in a bar: it would read as a value it is not); they creep up to the beat's end under a
   *  pulsing lit edge. o: { at, dur, decimals, sep, max } */
  HF.bars = (sel, items, o = {}) => {
    const el = one(sel), max = o.max ?? Math.max(...items.map((i) => i.v)), at = o.at ?? 0.5, dur = o.dur ?? Math.max(1.4, (HF.seconds || 6) - at - 0.6);
    el.classList.add('hf-bars');
    const gap = o.gap ?? 22, w = (el.clientWidth - gap * (items.length - 1)) / items.length, room = el.clientHeight - 230;
    items.forEach((it, i) => {
      const col = document.createElement('div'); col.className = `col${it.hot ? ' hot' : ''}`; col.style.width = `${w}px`; col.style.marginLeft = i ? `${gap}px` : '0';
      col.innerHTML = `<div class="val">0</div><div class="tag"></div><div class="bar"><i class="edge"></i></div><div class="lab"></div>`;
      const digits = (x) => String(x ?? '').replace(/[^0-9.]/g, '');
      col.querySelector('.tag').textContent = it.tag && digits(it.tag) !== digits(fmt(it.v, o.decimals ?? 0, '')) ? it.tag : '';
      col.querySelector('.lab').textContent = it.label || '';
      // a narrow column sets its figure and name smaller
      col.querySelector('.val').style.fontSize = `${Math.min(92, w * 0.6)}px`;
      col.querySelector('.lab').style.fontSize = `${Math.min(38, Math.max(26, w * 0.32))}px`;
      const bar = col.querySelector('.bar'), tall = Math.max(8, (it.v / max) * room);
      bar.style.height = `${tall}px`;
      el.appendChild(col);
      const t0 = at + i * Math.min(0.12, 0.8 / items.length);
      // the bar keeps creeping up to the end, its lit top edge pulsing, so no still holds it settled
      T().from(bar, { scaleY: 0, duration: dur, ease: 'power3.out' }, t0);
      T().fromTo(col.querySelector('.edge'), { opacity: 1 }, { opacity: 0.35, duration: 0.45, repeat: Math.ceil(((HF.seconds || 6) - t0) / 0.45), yoyo: true, ease: 'sine.inOut' }, t0);
      HF.count(col.querySelector('.val'), it.v, { at: t0, decimals: o.decimals ?? 0, sep: o.sep, grow: false });
      T().from(col.querySelectorAll('.tag,.lab'), { opacity: 0, y: 14, duration: 0.4, stagger: 0.08 }, t0 + dur * 0.5);
    });
    return el;
  };

  /** A slow push on `el` for the whole beat (1.0 -> o.to, 1.07), from o.origin, so every frame moves. */
  HF.push = (sel, o = {}) => T().fromTo(one(sel), { scale: o.from ?? 1, x: 0, y: 0 }, { scale: o.to ?? 1.07, x: o.x ?? 0, y: o.y ?? 0, transformOrigin: o.origin ?? '50% 50%', duration: HF.seconds || 6, ease: 'none' }, 0);

  /** The card `el` wiped in over what is under it at `at` (o.from: 'bottom' | 'top' | 'left' | 'right' | 'iris'),
   *  the card before it (o.out) carried off the other way. o: { at, dur (0.7), from, out } */
  HF.wipe = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 3, dur = o.dur ?? 0.7, from = o.from ?? 'bottom';
    wipes.push(at);
    const shut = { bottom: 'inset(100% 0% 0% 0%)', top: 'inset(0% 0% 100% 0%)', left: 'inset(0% 100% 0% 0%)', right: 'inset(0% 0% 0% 100%)' }[from];
    if (from === 'iris') T().fromTo(el, { clipPath: `circle(0% at ${o.cx ?? FW / 2}px ${o.cy ?? FH / 2}px)` }, { clipPath: `circle(150% at ${o.cx ?? FW / 2}px ${o.cy ?? FH / 2}px)`, duration: dur, ease: 'power3.in' }, at);
    else T().fromTo(el, { clipPath: shut }, { clipPath: 'inset(0% 0% 0% 0%)', duration: dur, ease: HF.EASE.move }, at);
    const away = { bottom: { y: -260 }, top: { y: 260 }, left: { x: 260 }, right: { x: -260 }, iris: { scale: 1.25 } }[from];
    if (o.out) T().to(one(o.out), { ...away, duration: dur, ease: HF.EASE.move }, at);
    return el;
  };

  /** A thing carried on an arc from o.from to o.to (px offsets from where it is laid out, [0, 0] its own place), bowing
   *  sideways by o.bend of its travel (0.25; negative the other way, 0 straight): what a hand throws or gravity carries
   *  travels on a curve, where a straight slide reads as a web page's. o.ease is its time on the curve (HF.EASE.enter;
   *  HF.EASE.act(dur) winds it up and carries it past its mark along the same curve; 'power2.in' falls onto the mark at
   *  speed). o.orient turns it to face its way. o.stretch (0; 0.1-0.35) stretches it along its way by its speed, its volume
   *  kept, and where it lands at speed squashes it flat against its way and springs it back: squash and stretch belong to physical
   *  marks (a ball, a sticker, a stamp, a drop), never to type or a chart. It writes the element's transform each frame:
   *  scale or turn it on a wrapper. o: { at (0), dur (0.7), from, to, bend, ease, orient, stretch }. Returns the time it lands. */
  HF.arc = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0, dur = o.dur ?? 0.7, end = at + dur, e = parseEase(o.ease ?? HF.EASE.enter), st = o.stretch ?? 0;
    const [ax, ay] = o.from || [0, 0], [bx, by] = o.to || [0, 0], bend = o.bend ?? 0.25;
    const cx = (ax + bx) / 2 + (by - ay) * bend, cy = (ay + by) / 2 - (bx - ax) * bend;
    // (the quadratic unclamped, so a wind-up and an overshoot run on along its own curve; `a` its heading there)
    const pos = (t) => {
      const u = e(clamp01((t - at) / dur)), v = 1 - u;
      return { x: v * v * ax + 2 * v * u * cx + u * u * bx, y: v * v * ay + 2 * v * u * cy + u * u * by, a: Math.atan2(v * (cy - ay) + u * (by - cy), v * (cx - ax) + u * (bx - cx)) };
    };
    // (its speed over one 120 fps frame, as a share of the speed that stretches it fully: the frame's width in a third of a second)
    const speed = (t) => { const p = pos(t), q = pos(t - 1 / 120); return Math.min(1, (Math.hypot(p.x - q.x, p.y - q.y) * 120) / (3 * FW)); };
    const hit = st * speed(end), back = HF.EASE.spring(0.3, 0.5, 5);
    if (el.ownerSVGElement) Object.assign(el.style, { transformBox: 'fill-box', transformOrigin: '50% 50%' });
    until(end + (hit ? 0.3 : 0));
    HF.every((t) => {
      const p = pos(t), s = Math.max(0.25, t <= end ? 1 + st * speed(t) : 1 - hit * (1 - back((t - end) / 0.3)));
      el.style.transform = `translate(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px) rotate(${p.a.toFixed(4)}rad) scale(${s.toFixed(4)}, ${(1 / s).toFixed(4)}) rotate(${o.orient ? 0 : (-p.a).toFixed(4)}rad)`;
    });
    return end;
  };

  /** A chain of key poses moving as one, never stop and go. `props` names each value's keys in beat seconds, sorted:
   *  { x: [[t, v], ...], rotation: [[t, v], [t, v, ease], ...] }. A segment whose closing key names an ease (GSAP's or
   *  HF.EASE's) is that curve, rest to rest; one with none passes through its keys at the speed of the segments either
   *  side (a monotone Hermite, the engine's keys(): it never overshoots a key; a reversal, a repeated value, the first
   *  and the last key are rest), where one eased tween a pose stops dead at every pose (watch's `stops`: the robot).
   *  Repeat a value to hold, and keep a moving hold's drift or breath on a wrapper. Each segment is a tween on the
   *  timeline, so the gate's read and the sound spotting see it. Returns the time of the last key. */
  HF.keys = (sel, props) => {
    const els = all(sel);
    let end = 0;
    for (const [prop, ks] of Object.entries(props)) {
      // (engine/src/engine/util.ts keySlope: a key's speed, the weighted harmonic mean of the slopes either side, or rest)
      const slope = (i) => {
        const k = ks[i], a = ks[i - 1], b = ks[i + 1];
        if (!a || !b || k[2] || b[2]) return 0;
        const h1 = k[0] - a[0], h2 = b[0] - k[0], d1 = (k[1] - a[1]) / h1, d2 = (b[1] - k[1]) / h2;
        if (!(d1 * d2 > 0)) return 0;
        const w1 = 2 * h2 + h1, w2 = h2 + 2 * h1;
        return (w1 + w2) / (w1 / d1 + w2 / d2);
      };
      if (ks.length === 1) gsap.set(els, { [prop]: ks[0][1] });
      for (let i = 1; i < ks.length; i++) {
        const [t0, v0] = ks[i - 1], [t1, v1, e] = ks[i], h = t1 - t0, d = v1 - v0;
        // (the segment's Hermite as a share of its change: its end speeds in changes a segment)
        const m0 = d ? (slope(i - 1) * h) / d : 0, m1 = d ? (slope(i) * h) / d : 0;
        const ease = e ? parseEase(e) : (u) => { const u2 = u * u, u3 = u2 * u; return -2 * u3 + 3 * u2 + (u3 - 2 * u2 + u) * m0 + (u3 - u2) * m1; };
        T().fromTo(els, { [prop]: v0 }, { [prop]: v1, duration: h, ease, immediateRender: i === 1 }, t0);
      }
      end = Math.max(end, ks[ks.length - 1][0]);
    }
    return end;
  };

  // A box in the composition's own px (FW x FH), whatever scale the page is shown at.
  const scaleOf = () => { const R = document.getElementById('root').getBoundingClientRect(); return { x: R.left, y: R.top, k: R.width / FW || 1 }; };
  const rect = (e) => {
    const S = scaleOf(), q = e.getBoundingClientRect(), left = (q.left - S.x) / S.k, top = (q.top - S.y) / S.k;
    return { left, top, right: left + q.width / S.k, bottom: top + q.height / S.k, width: q.width / S.k, height: q.height / S.k };
  };
  // The words on the page: a leaf element with its own text, or an svg text; a line HF.split took apart is one word
  // (its glyphs and its light sweep are never judged apart from it).
  const texts = () => [...document.querySelectorAll('#root *')].filter((e) => !e.closest('.hf-bleed') && (e.hasAttribute('data-hf-split') || (!e.parentElement.closest('[data-hf-split]') && (e.tagName === 'text' || [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())))));
  // (visibility is inherited, and the renderer hides the whole page until it is ready: only opacity and display count)
  const visible = (e) => { for (let x = e; x && x.id !== 'root'; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === 'none' || +s.opacity < 0.05) return false; } return true; };
  // The page's own words in HTML (not a label, a bar's or a figure's digits), which may wrap, move or shrink.
  const free = (e) => e.tagName !== 'text' && !e.closest('.hf-bars') && !e.closest('svg');
  const SAMPLES = () => { const out = []; for (let t = 0.25; t <= T().duration() + 1e-6; t += 0.25) out.push(t); return out; };
  const hit = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

  // Every word inside the safe area and off every other word (see HF.done); its own changes undone first, so it can run again.
  const fitWords = () => {
    const tl = T(), els = texts();
    for (const e of els) {
      if (e.dataset && 'hfFont' in e.dataset) { e.style.fontSize = e.dataset.hfFont; e.style.margin = e.dataset.hfMove; e.style.maxWidth = e.dataset.hfMax; }
    }
    const room = SAFE.x1 - SAFE.x0, best = new Map();
    const miss = (r) => (r.width > room ? 1000 * (1 - room / r.width) : 0) + Math.max(0, SAFE.x0 - r.left) + Math.max(0, r.right - SAFE.x1) + Math.max(0, SAFE.y0 - r.top) + Math.max(0, r.bottom - SAFE.y1);
    const keep = (e) => { if (e.dataset && !('hfFont' in e.dataset)) { e.dataset.hfFont = e.style.fontSize; e.dataset.hfMove = e.style.margin; e.dataset.hfMax = e.style.maxWidth; } };
    // a word is moved by its margins: GSAP owns its transform and clears a CSS translate whenever it tweens one
    const move = (e, dx, dy) => { e.style.marginLeft = `${(parseFloat(e.style.marginLeft) || 0) + dx}px`; e.style.marginTop = `${(parseFloat(e.style.marginTop) || 0) + dy}px`; };
    // a block of words wraps at the safe area's right edge, never at the frame's
    tl.time(landed());
    for (const e of els) {
      if (!free(e)) continue;
      const s = getComputedStyle(e), r = rect(e);
      if (s.position === 'absolute' && s.whiteSpace !== 'nowrap' && r.width && r.left >= SAFE.x0 - 1 && r.left < SAFE.x1 - 200) { keep(e); e.style.maxWidth = `${SAFE.x1 - r.left}px`; }
    }
    for (const t of SAMPLES()) {
      tl.time(t);
      for (const e of els) {
        if (!visible(e)) continue;
        const r = rect(e);
        if (!r.width) continue;
        const m = miss(r), b = best.get(e);
        if (!b || m < b.m) best.set(e, { m, t });
      }
    }
    for (const [e, b] of best) {
      if (b.m < 1) continue;
      tl.time(b.t);
      keep(e);
      let r = rect(e);
      const fits = SAFE.x1 - Math.max(SAFE.x0, r.left);
      // a word that would fit where it stands, set a little smaller, is set smaller; else it moves, shrinking only if it must
      const k = r.width > room ? room / r.width : r.width > fits && fits / r.width > 0.82 ? fits / r.width : 1;
      if (k < 1) {
        const fs = parseFloat(getComputedStyle(e).fontSize) * k * 0.98;
        e.style.fontSize = `${fs}px`;
        if (e.tagName === 'text') e.setAttribute('font-size', fs);
        r = rect(e);
      }
      const dx = r.left < SAFE.x0 ? SAFE.x0 - r.left : r.right > SAFE.x1 ? SAFE.x1 - r.right : 0;
      const dy = r.top < SAFE.y0 ? SAFE.y0 - r.top : r.bottom > SAFE.y1 ? SAFE.y1 - r.bottom : 0;
      if (e.tagName === 'text') {
        const s = (e.getScreenCTM().a || 1) / scaleOf().k;
        e.setAttribute('x', (+e.getAttribute('x') || 0) + dx / s);
        e.setAttribute('y', (+e.getAttribute('y') || 0) + dy / s);
      } else {
        move(e, dx, dy);
      }
    }
    // words over words: the later on the page moves down past the earlier (or up, at the safe area's foot)
    const blocks = els.filter(free);
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const t of SAMPLES()) {
        tl.time(t);
        const on = blocks.filter((e) => visible(e) && rect(e).width);
        for (let i = 0; i < on.length; i++) {
          for (let j = i + 1; j < on.length; j++) {
            const a = on[i], b = on[j];
            // (cards follow one another: only words of one card can lie on each other; data-over-ok where that is the point)
            if (a.contains(b) || b.contains(a) || a.closest('.hf-card') !== b.closest('.hf-card') || a.closest('[data-over-ok]') || b.closest('[data-over-ok]')) continue;
            const ra = rect(a), rb = rect(b);
            if (hit(ra, rb) < 0.1 * Math.min(ra.width * ra.height, rb.width * rb.height)) continue;
            const [up, low] = ra.top <= rb.top ? [ra, b] : [rb, a], rl = rect(low);
            let dy = up.bottom + 14 - rl.top;
            if (rl.bottom + dy > SAFE.y1) dy = Math.min(dy, SAFE.y1 - rl.bottom);
            if (dy <= 0) continue;
            keep(low);
            move(low, 0, dy);
            moved = true;
          }
        }
      }
      if (!moved) break;
    }
  };

  // ---- Type craft (ported from the type prototypes: per-glyph masks, shutter blur, decode, axes, windows, counters,
  // callouts, the lockup) ----
  // Every glyph-level move is drawn from HF.every, a pure function of the beat's time: never from a child tween's
  // onUpdate (it runs before the tweens after it have set theirs, so it reads the frame before), and never through the
  // registry's motion-blur component (its copies leak out of an overflow mask): the shutter blur here is an SVG blur on
  // the glyph itself, inside its mask. Colours come from the film (the palette's variables, --hot) or from the call.
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const parseEase = (e) => (typeof e === 'function' ? e : gsap.parseEase(e));
  // (the timeline runs at least to `end`, so a move's last frame is reached)
  const until = (end) => { if (end > T().duration()) T().set({}, {}, end); };
  const relative = (el) => { if (getComputedStyle(el).position === 'static') el.style.position = 'relative'; };

  /** `el`'s text as one inline-block span a glyph (class hf-g, its character in data-ch), on one line; HF.done judges the
   *  line as one word. Split again, it returns the same spans, so moves combine (a decode on a reveal). */
  HF.split = (sel) => {
    const el = one(sel);
    if (el.hasAttribute('data-hf-split')) return [...el.querySelectorAll(':scope > .hf-g')];
    const text = el.textContent;
    el.textContent = '';
    el.setAttribute('data-hf-split', '');
    return [...text].map((ch) => {
      const g = document.createElement('span');
      g.className = 'hf-g';
      g.textContent = g.dataset.ch = /\s/.test(ch) ? ' ' : ch;
      el.appendChild(g);
      return g;
    });
  };

  // One SVG blur a glyph, made once and set every frame: its directional shutter blur.
  let blurSvg = null, blurN = 0;
  const shutter = (g, dx, dy, k = 0.45, cap = 48) => {
    const bx = Math.min(cap, Math.abs(dx) * k), by = Math.min(cap, Math.abs(dy) * k);
    if (bx < 0.35 && by < 0.35) { g.style.filter = 'none'; return; }
    if (!g.hfBlur) {
      blurSvg = blurSvg || make('svg', { width: 0, height: 0, style: 'position:absolute;left:0;top:0' }, document.getElementById('root'));
      const id = `hf-blur-${blurN++}`, f = make('filter', { id, x: '-50%', y: '-100%', width: '200%', height: '300%' }, blurSvg);
      g.hfBlur = { id, fe: make('feGaussianBlur', { stdDeviation: 0 }, f) };
    }
    g.hfBlur.fe.setAttribute('stdDeviation', `${bx.toFixed(2)} ${by.toFixed(2)}`);
    g.style.filter = `url(#${g.hfBlur.id})`;
  };

  /** Each glyph of the line `el` rising into place from behind the line's own mask (one line a call: a second line is
   *  its own element), a quick stagger on an expo ease, blurred along its travel by its own speed in one shutter (a pure
   *  function of time, so any frame renders the same); a light sweeps across the landed line once (o.sheen: its time);
   *  it leaves the way it was going, through the same mask, faster than it came (o.out: its time). From 'left' or
   *  'right' it is the directional-blur resolve: the glyphs whip in across, unmasked, o.travel px (half the frame's
   *  width), on a quicker stagger, streaked along the travel until they sharpen where they land.
   *  o: { at (0.3), dur (0.9; 0.4 across), stagger (0.028; 0.012 across), from ('below' | 'above' | 'left' | 'right'),
   *  travel, ease ('expo.out'), out, outDur (0.42), sheen, sheenColor (the line's own colour lifted toward white), shutter
   *  (1/120 s: one frame of the film's beat render, whose sub-frames blur the rest) } */
  HF.reveal = (sel, o = {}) => {
    const el = one(sel), gs = HF.split(el), across = o.from === 'left' || o.from === 'right', at = o.at ?? 0.3, dur = o.dur ?? (across ? 0.4 : 0.9), each = o.stagger ?? (across ? 0.012 : 0.028);
    const sign = o.from === 'above' || o.from === 'left' ? -1 : 1, inE = parseEase(o.ease ?? 'expo.out'), outE = parseEase('expo.in'), outDur = o.outDur ?? 0.42, sh = o.shutter ?? 1 / 120;
    // (the mask is the line's box, open at the sides and a little under it for overhangs and descenders)
    if (!across) el.style.clipPath = 'inset(-0.12em -0.6em -0.22em -0.6em)';
    const off = (i, t, h) => sign * h * (1 - inE(clamp01((t - at - i * each) / dur))) - (o.out === undefined ? 0 : sign * h * outE(clamp01((t - o.out - i * 0.012) / outDur)));
    until(Math.max(at + dur + each * gs.length, o.out === undefined ? 0 : o.out + outDur + 0.012 * gs.length));
    HF.every((t) => gs.forEach((g, i) => {
      const h = across ? o.travel ?? FW / 2 : g.offsetHeight * 1.5, d = off(i, t, h), v = d - off(i, t - sh, h);
      g.style.transform = across ? `translate3d(${d.toFixed(2)}px, 0, 0)` : `translate3d(0, ${d.toFixed(2)}px, 0)`;
      if (across) shutter(g, v, 0); else shutter(g, 0, v);
    }));
    if (o.sheen !== undefined) {
      relative(el);
      const s = document.createElement('span');
      s.className = 'hf-sheen';
      s.textContent = gs.map((g) => g.dataset.ch).join('');
      s.style.backgroundImage = `linear-gradient(100deg, transparent 42%, ${o.sheenColor ?? 'color-mix(in srgb, currentColor 35%, white)'} 50%, transparent 58%)`;
      el.appendChild(s);
      T().fromTo(s, { backgroundPosition: '100% 0' }, { backgroundPosition: '0% 0', duration: 1.1, ease: 'power2.inOut' }, o.sheen);
    }
    return gs;
  };

  // A glyph's random stand-in pool: its own kind (a capital for a capital, a digit for a digit), else signs.
  const POOLS = [[/[A-Z]/, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'], [/[a-z]/, 'abcdefghijklmnopqrstuvwxyz'], [/[0-9]/, '0123456789']];
  /** What a decode shows `t` seconds into it, glyph by glyph: '' (hidden) before glyph i's turn (i x per), then random
   *  glyphs of its own kind changing every frame for `flicker` s, then itself; spaces stay. Seeded: every render the same.
   *  o: { per (0.028), flicker (0.1), fps (30), seed (7), pool (a string of stand-ins for every glyph) } */
  HF.decodeAt = (chars, t, o = {}) => {
    const per = o.per ?? 0.028, fl = o.flicker ?? 0.1, fps = o.fps ?? 30, seed = o.seed ?? 7;
    return chars.map((ch, i) => {
      if (/\s| /.test(ch)) return ch;
      const a = i * per;
      if (t < a) return '';
      if (t >= a + fl) return ch;
      const pool = o.pool ?? (POOLS.find(([re]) => re.test(ch)) || [null, '#%&*+=/<>'])[1];
      return pool[Math.floor(rand(i, seed * 977 + Math.floor((t - a) * fps)) * pool.length)];
    });
  };
  /** The line `el` decoding into place, left to right (HF.decodeAt): the gold's scramble. o: as decodeAt, and at (0.3).
   *  Returns the glyphs. */
  HF.decode = (sel, o = {}) => {
    const gs = HF.split(sel), chars = gs.map((g) => g.dataset.ch), at = o.at ?? 0.3;
    until(at + chars.length * (o.per ?? 0.028) + (o.flicker ?? 0.1));
    // (a scrambling glyph keeps its own letter's width, centred in it, so the line never jitters; released as it lands)
    const per = o.per ?? 0.028, fl = o.flicker ?? 0.1;
    HF.every((t) => HF.decodeAt(chars, t - at, o).forEach((c, i) => {
      const g = gs[i], busy = c !== '' && c !== chars[i];
      if (busy && !g.style.width) { g.textContent = chars[i]; g.style.width = `${g.offsetWidth}px`; g.style.textAlign = 'center'; }
      if (!busy && t - at >= i * per + fl) g.style.width = '';
      g.style.opacity = c === '' ? 0 : 1;
      g.textContent = c || chars[i];
    }));
    return gs;
  };

  /** `el`'s words as one inline-block span a word (class hf-w), the spaces kept between them; again, the same spans. */
  const wordsOf = (el) => (el.querySelector(':scope > .hf-w') ? [...el.querySelectorAll(':scope > .hf-w')] : el.textContent.trim().split(/\s+/).map((w, i, a) => {
    if (i === 0) el.textContent = '';
    const s = document.createElement('span');
    s.className = 'hf-w';
    s.textContent = w;
    el.appendChild(s);
    if (i < a.length - 1) el.appendChild(document.createTextNode(' '));
    return s;
  }));

  /** The words of the line `el` ghosting in one after another: each from a blurred ghost at 40% to sharp in 3 frames, one
   *  every o.each s (the gold's small lines). o.hot: each word lands in that colour (var(--hot), or one from the picture)
   *  and settles to its ink over 0.3 s, so the newest word is the lit one while the ones before stay (words strewn as a
   *  stair or round a speaker and kept, the latest always the bright one: a talk clip set as design, not subtitles);
   *  o.from [dx, dy]: each slides in from that offset (px) over 0.3 s on out-cubic, its blur riding the slide.
   *  Returns the word spans. o: { at (0.3), each (0.12), hot, from } */
  HF.ghost = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, each = o.each ?? 0.12, words = wordsOf(el);
    const [dx, dy] = o.from ?? [0, 0];
    words.forEach((w, i) => {
      const s = at + i * each;
      T().set(w, { opacity: 0 }, 0);
      T().fromTo(w, { opacity: 0.4, filter: 'blur(7px)' }, { opacity: 1, filter: 'blur(0px)', duration: o.from ? 0.3 : 0.1, ease: o.from ? 'power3.out' : 'power2.out', immediateRender: false }, s);
      if (o.from) T().fromTo(w, { x: dx, y: dy }, { x: 0, y: 0, duration: 0.3, ease: 'power3.out', immediateRender: false }, s);
      // (both ends as rgba: a tween reads no var(), color-mix or color(srgb ...) the page computes)
      if (o.hot) T().fromTo(w, { color: rgba(o.hot, w) }, { color: rgba(getComputedStyle(w).color, w), duration: 0.3, ease: 'power1.in', immediateRender: false }, s + 0.08);
    });
    return words;
  };

  /** Each glyph of the line `el` moving along its variable font's axes, staggered, so the word does what it says:
   *  squeezed (from { wdth: 125 } to { wdth: 75 }), growing heavy (wght 200 -> 900), a heavy flash settling to its rest
   *  weight as it is said. The face must be a variable one with those axes (the library's MonaSans, Anybody,
   *  NotoSerifDisplay, SourceSerif4, SchibstedGrotesk...). o: { at (0.3), dur (0.6), stagger (0.03), from, to
   *  ({ axis: value }), ease ('expo.out') } */
  HF.axis = (sel, o = {}) => {
    const gs = HF.split(sel), at = o.at ?? 0.3, dur = o.dur ?? 0.6, each = o.stagger ?? 0.03, e = parseEase(o.ease ?? 'expo.out');
    const from = o.from ?? {}, to = o.to ?? {}, axes = Object.keys({ ...from, ...to });
    until(at + dur + each * gs.length);
    HF.every((t) => gs.forEach((g, i) => {
      const k = e(clamp01((t - at - i * each) / dur));
      g.style.fontVariationSettings = axes.map((a) => { const f = from[a] ?? to[a], v = to[a] ?? from[a]; return `"${a}" ${(f + (v - f) * k).toFixed(1)}`; }).join(', ');
    }));
    return gs;
  };

  // A line's own words, without what a move laid in it (a contour, echoes: .hf-bleed), so moves stack in any order.
  const ownText = (el) => { const c = el.cloneNode(true); c.querySelectorAll('.hf-bleed').forEach((x) => x.remove()); return c.textContent; };
  // A CSS colour as [r, g, b] 0-255 and its alpha 0-1, resolved where `el` stands (a variable, a color-mix, oklch): a canvas
  // pixel reads every form a computed colour takes (color(srgb ...) included), which a tween or a regex never does.
  let pixel = null;
  const rgbOf = (c, el) => {
    const p = document.createElement('i');
    p.style.color = c;
    el.appendChild(p);
    const v = getComputedStyle(p).color;
    p.remove();
    pixel = pixel || document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    pixel.clearRect(0, 0, 1, 1);
    pixel.fillStyle = '#000';
    pixel.fillStyle = v;
    pixel.fillRect(0, 0, 1, 1);
    const d = pixel.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], +(d[3] / 255).toFixed(3)];
  };
  const rgba = (c, el) => { const [r, g, b, a] = rgbOf(c, el); return `rgba(${r}, ${g}, ${b}, ${a})`; };
  /** Lit type (the gold's lit heroes, the film's lifted words): each word of `el` filled with a vertical ramp from the film's
   *  roles, a soft bloom of the same tint and a soft dark drop outside it. The ramp follows the ground the words stand on
   *  (hfkit.css --lit): on a dark ground (ink, deep) the ink falls into the pale tints, on paper the ink falls into deep, on
   *  the accent a flat fill. o.shade: over footage the bloom becomes a dark halo, so the fill holds against a bright picture.
   *  No stroke, 3D or slant. Its words are spans (.hf-lw), each lit on its own line. A marker laid over lit words (HF.mark)
   *  sets them in flat ink once it is down. o: { shade } Returns the word spans. */
  HF.lit = (sel, o = {}) => {
    const el = one(sel), nodes = [], words = [];
    el.classList.add('hf-lit');
    if (o.shade) el.classList.add('hf-shade');
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) if (n.data.trim() && !n.parentElement.closest('.hf-lw')) nodes.push(n);
    for (const n of nodes) {
      const frag = document.createDocumentFragment();
      for (const p of n.data.split(/(\s+)/)) {
        if (!p) continue;
        if (/^\s+$/.test(p)) { frag.append(p); continue; }
        const s = document.createElement('span');
        s.className = 'hf-lw';
        s.textContent = p;
        frag.append(s);
        words.push(s);
      }
      n.parentNode.replaceChild(frag, n);
    }
    return words;
  };

  /** A contour of the line `el` drawn from its own glyphs (an SVG text over it in the same face, size, tracking and axes):
   *  dashed, the gold's selection ants (dash 0.075, gap 0.045 and width 0.022 of the size, floored at 6, 4 and 2 px so they
   *  survive a phone and the encode), crawling o.crawl em a second; or solid (o.dash false). o.outline: the time the fill
   *  goes, in o.outlineDur (0.24 s, 7 frames), leaving the contour alone: solid to outline. A contour under 2 px, or one in
   *  a colour near the ground's, is lost on a phone. It is measured every frame (a late face, a refit, a weight swap are
   *  followed) and moves with the line as a whole; a split line's own glyph moves are not followed. o.fill, the other way
   *  (a wordmark assembled as an outline, then made solid): the line shows only its contour until o.fill, when its fill
   *  lands in one frame and a bloom in its colour ramps over 5 frames and breathes back; take outline or fill, not both.
   *  o: { at (0.3), fade (0.2), dash (true), crawl (0.6), width, color (the line's), outline, outlineDur, fill } Returns the svg. */
  HF.contour = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, text = ownText(el), probe = document.createElement('span');
    relative(el);
    probe.style.cssText = 'display:inline-block;width:0;height:0';
    const svg = make('svg', { class: 'hf-contour hf-bleed' }, el), t = make('text', {}, svg);
    t.textContent = text;
    T().fromTo(svg, { opacity: 0 }, { opacity: 1, duration: o.fade ?? 0.2, ease: HF.EASE.enter }, at);
    const outDur = o.outlineDur ?? 0.24, color = o.color ?? getComputedStyle(el).color;
    until(o.outline === undefined ? at + 1 : o.outline + outDur);
    HF.every((now) => {
      const cs = getComputedStyle(el), px = parseFloat(cs.fontSize);
      el.prepend(probe);
      const x = probe.offsetLeft, y = probe.offsetTop;
      probe.remove();
      svg.setAttribute('width', el.offsetWidth);
      svg.setAttribute('height', el.offsetHeight);
      t.setAttribute('x', x);
      t.setAttribute('y', y);
      const dash = o.dash === false ? 'none' : `${Math.max(6, 0.075 * px).toFixed(1)} ${Math.max(4, 0.045 * px).toFixed(1)}`;
      t.style.cssText = `font:${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily};font-stretch:${cs.fontStretch};font-variation-settings:${cs.fontVariationSettings};letter-spacing:${cs.letterSpacing};text-transform:${cs.textTransform};stroke:${color};stroke-width:${o.width ?? Math.max(2, 0.022 * px).toFixed(2)}px;stroke-dasharray:${dash};stroke-dashoffset:${(-Math.max(0, now - at) * (o.crawl ?? 0.6) * px).toFixed(1)}`;
      if (o.outline !== undefined) el.style.webkitTextFillColor = `color-mix(in srgb, currentColor ${(100 * (1 - clamp01((now - o.outline) / outDur))).toFixed(1)}%, transparent)`;
      if (o.fill !== undefined) {
        // (outline only until the fill lands in one frame; its bloom ramps over 5 frames, then breathes back to half)
        const b = now < o.fill ? 0 : Math.min(clamp01((now - o.fill) / (5 / 30)), 1 - 0.5 * clamp01((now - o.fill - 5 / 30) / 0.8));
        el.style.webkitTextFillColor = now < o.fill ? 'transparent' : '';
        el.style.textShadow = b ? `0 0 ${(0.08 * b).toFixed(3)}em ${color}, 0 0 ${(0.3 * b).toFixed(3)}em ${color}` : '';
      }
    });
    return svg;
  };

  /** The line `el` collapsing its tracking as it scales (the gold's settle): each glyph's own offset from o.from to o.to em of
   *  tracking (+0.06 to -0.03), spread from the line's middle so it stays centred and never reflows, the line scaling o.scale
   *  ([1, 0.55]) about its middle and, with o.dim (a colour), darkening into it rather than fading. Tracking under -0.05 em
   *  makes glyphs touch; a collapse under 0.5 s reads as a glitch. o: { at (0.3), dur (0.9), from, to, scale, dim, shutter (1/120 s), ease
   *  (HF.EASE.move) } Returns the glyphs. */
  HF.track = (sel, o = {}) => {
    const el = one(sel), gs = HF.split(el), at = o.at ?? 0.3, dur = o.dur ?? 0.9, e = parseEase(o.ease ?? HF.EASE.move);
    const from = o.from ?? 0.06, to = o.to ?? -0.03, [s0, s1] = o.scale ?? [1, 0.55], mid = (gs.length - 1) / 2;
    const ink = o.dim ? getComputedStyle(el).color : null;
    until(at + dur);
    // (the CSS translate and scale properties, so the glyphs' own transforms from a reveal still apply; each glyph blurred
    // along its own travel in one shutter, so the page's sub-frames read as a streak, never as stepped copies)
    const state = (t) => { const k = e(clamp01((t - at) / dur)); return { k, tr: (from + (to - from) * k) * parseFloat(getComputedStyle(el).fontSize), s: s0 + (s1 - s0) * k }; };
    HF.every((t) => {
      const { k, tr, s } = state(t), was = state(t - (o.shutter ?? 1 / 120)), half = el.offsetWidth / 2;
      gs.forEach((g, i) => {
        const c = g.offsetLeft + g.offsetWidth / 2 - half;
        g.style.translate = `${((i - mid) * tr).toFixed(2)}px 0`;
        shutter(g, s * (c + (i - mid) * tr) - was.s * (c + (i - mid) * was.tr), 0);
      });
      el.style.scale = s.toFixed(4);
      if (ink) el.style.color = `color-mix(in oklab, ${ink} ${(100 * (1 - k)).toFixed(1)}%, ${o.dim})`;
    });
    return gs;
  };

  /** A cut inside a word (the gold's plain, flash, punch-in): at o.at the word `el` swaps weight in one frame (o.weight 800,
   *  o.tracking 0.04 em), the whole frame inverts for o.flash frames (2: a hit; 4 is the most before it reads as a strobe),
   *  and the word punches in from o.punch (1.35) to its size over 0.55 s on HF.EASE.snap. Set it on the word alone: the swap
   *  re-sets its line. o: { at (0.5), weight, tracking, flash (0 for none), punch, fps (30) } Returns the time it lands. */
  HF.swap = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.5, hit = at + (o.flash ?? 2) / (o.fps ?? 30);
    T().set(el, { fontWeight: o.weight ?? 800, letterSpacing: `${o.tracking ?? 0.04}em` }, at);
    if (hit > at) {
      const f = document.createElement('div');
      f.className = 'hf-invert';
      document.getElementById('root').appendChild(f);
      T().set(f, { display: 'block' }, at).set(f, { display: 'none' }, hit);
    }
    T().fromTo(el, { scale: o.punch ?? 1.35 }, { scale: 1, duration: 0.55, ease: HF.EASE.snap, immediateRender: false }, hit);
    until(hit + 0.55);
    return hit + 0.55;
  };

  /** Echoes of the word `el` (the gold's text echo): o.n (3) tiny copies of it (scale 0.3-0.5, seeded) drifting out round it
   *  on slow orbits and fading, for o.dur (1.4 s) from o.at, in its own glyphs and colour at o.alpha (0.55). More than 5, or
   *  copies over a third of its size, read as clutter, not an echo. Call it after the word's other moves (a split remakes
   *  the word). o: { at (0.3), dur, n, reach (0.9: the orbit as a share of the word's width), seed (3), alpha } Returns the copies. */
  HF.echo = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, dur = o.dur ?? 1.4, n = o.n ?? 3, seed = o.seed ?? 3, reach = o.reach ?? 0.9, text = ownText(el);
    relative(el);
    const copies = Array.from({ length: n }, () => {
      const c = document.createElement('span');
      c.className = 'hf-echo hf-bleed';
      // (tiny copies by design, on the word itself: texture to the page's checks)
      Object.assign(c.dataset, { smallOk: '', overOk: '' });
      c.textContent = text;
      el.appendChild(c);
      return c;
    });
    until(at + dur);
    HF.every((t) => copies.forEach((c, i) => {
      const k = clamp01((t - at) / dur), a = ((i + rand(i, seed) * 0.7) / n) * 2 * Math.PI + (rand(i, seed + 1) - 0.5) * 1.2 * k;
      const r = el.offsetWidth * reach * (0.55 + 0.45 * ease(k)), s = 0.3 + 0.2 * rand(i, seed + 2);
      c.style.transform = `translate(-50%, -50%) translate(${(Math.cos(a) * r).toFixed(1)}px, ${(Math.sin(a) * r * 0.6).toFixed(1)}px) scale(${s.toFixed(3)})`;
      c.style.opacity = (k <= 0 || k >= 1 ? 0 : Math.min(1, k * 6, (1 - k) * 4) * (o.alpha ?? 0.55)).toFixed(3);
    }));
    return copies;
  };

  /** Words living in the picture: `el` (placed in #root) carried by a point that moves with the picture, as tracked
   *  (o.path: [[t, x, y], ...] in frame px, from the material's tracker or the camera's own move, held at its ends) or as
   *  an element of the scene moves (o.on: its centre read every frame, so a word rides a pushed or panned picture), its
   *  centre on the point plus o.offset ([0, 0] px). A word that lags its point by a frame reads as stuck on, not in.
   *  o: { path, on, offset } */
  HF.follow = (sel, o = {}) => {
    const el = one(sel), on = o.on ? one(o.on) : null, [ox, oy] = o.offset ?? [0, 0], keys = o.path ?? [];
    const point = (t) => {
      if (on) { const S = scaleOf(), r = on.getBoundingClientRect(); return [(r.left + r.width / 2 - S.x) / S.k, (r.top + r.height / 2 - S.y) / S.k]; }
      const i = keys.findIndex((k) => k[0] > t);
      if (i <= 0) return (i < 0 ? keys[keys.length - 1] : keys[0]).slice(1);
      const [a, b] = [keys[i - 1], keys[i]], f = (t - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    };
    if (!on && !keys.length) throw new Error('HF.follow: no path and no `on` (what does the word ride?)');
    if (keys.length) until(keys[keys.length - 1][0]);
    HF.every((t) => {
      const [x, y] = point(t);
      el.style.translate = `${(x + ox - el.offsetLeft - el.offsetWidth / 2).toFixed(1)}px ${(y + oy - el.offsetTop - el.offsetHeight / 2).toFixed(1)}px`;
    });
  };

  // ---- Type from the gold shelf (the moves many gold reels share: a word wearing many faces, a highlight before the key
  // word, a strike, a letter handed on, a slot ticking through words, unwriting, boiled lettering, a dot screen, a
  // design tool's selection, a word sliced on guides, text as a flood, a figure built digit by digit) ----

  // A one-line text's run in its own box (`el` positioned): x0..x1 along the line, its baseline, its size; two empty probes
  // at its ends, so a centred line, a split one and one with a move's parts laid in (.hf-bleed) all measure the same.
  const lineOf = (el) => {
    const a = document.createElement('span'), b = document.createElement('span');
    a.style.cssText = b.style.cssText = 'display:inline-block;width:0;height:0';
    el.prepend(a);
    const last = [...el.childNodes].filter((n) => !(n.classList && n.classList.contains('hf-bleed'))).pop();
    el.insertBefore(b, last ? last.nextSibling : null);
    const r = { x0: a.offsetLeft, x1: b.offsetLeft, base: a.offsetTop, fs: parseFloat(getComputedStyle(el).fontSize) };
    a.remove();
    b.remove();
    return r;
  };
  // One SVG filter an element, made once in a hidden svg: the noise moves (boil, dissolve) set their values every frame.
  let fxSvg = null, fxN = 0;
  const noiseFilter = (blur) => {
    fxSvg = fxSvg || make('svg', { width: 0, height: 0, style: 'position:absolute;left:0;top:0' }, document.getElementById('root'));
    const id = `hf-fx-${fxN++}`, f = make('filter', { id, x: '-50%', y: '-50%', width: '200%', height: '200%' }, fxSvg);
    const noise = make('feTurbulence', { type: 'fractalNoise', baseFrequency: 0.05, numOctaves: 2, seed: 1, result: 'n' }, f);
    const disp = make('feDisplacementMap', { in: 'SourceGraphic', in2: 'n', scale: 0, xChannelSelector: 'R', yChannelSelector: 'G', result: 'd' }, f);
    const soft = blur ? make('feGaussianBlur', { in: 'd', stdDeviation: 0 }, f) : null;
    return { url: `url(#${id})`, noise, disp, soft };
  };

  /** A word wearing many looks before it settles (the gold's face roulette, and its restyle strobe): `looks` are the
   *  beat's own classes ('.serif', '.marker') or style objects ({ fontFamily, fontWeight, fontStyle, color, background,
   *  letterSpacing, textTransform }), worn one after another o.every frames each (2 at 30 fps: about 12 swaps in 0.8 s
   *  reads as many hands behind one line; 1 a frame as a glitch, 4 as a slideshow) in a seeded order that never wears one
   *  twice running, then the word as it is set: the look it settles on is the verdict. Hidden before o.at (it is the
   *  word's entrance) unless o.enter is false (a word restyling mid-hold: the chaos it names). Faces from the film's cast
   *  only, at least two families apart (a serif, a mono, a script, a heavy condensed): one family at four weights reads as
   *  a flicker, not a roulette. Set the word on a line of its own, anchored where it stays: each look re-measures it.
   *  o: { at (0.3), dur (0.8), every (2), fps (30), seed (5), looks, enter (true) } Returns the time it settles. */
  HF.roulette = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, step = (o.every ?? 2) / (o.fps ?? 30), looks = o.looks || [];
    if (!looks.length) throw new Error('HF.roulette: no looks (the classes or styles the word wears before it settles)');
    const n = Math.max(1, Math.round((o.dur ?? 0.8) / step)), seq = [];
    for (let i = 0; i < n; i++) { let k = Math.floor(rand(i, o.seed ?? 5) * looks.length); if (looks.length > 1 && k === seq[i - 1]) k = (k + 1) % looks.length; seq.push(k); }
    const classes = looks.filter((l) => typeof l === 'string').map((l) => l.replace(/^\./, '')), base = classes.filter((c) => el.classList.contains(c));
    const keys = [...new Set(looks.filter((l) => typeof l === 'object').flatMap((l) => Object.keys(l)))], own = Object.fromEntries(keys.map((k) => [k, el.style[k]]));
    // (an unseen twin wears each look from the start: a face first used mid-beat would show its fallback while it loads)
    for (const l of looks) {
      const twin = el.cloneNode(true);
      twin.removeAttribute('id');
      twin.classList.add('hf-bleed');
      if (typeof l === 'string') twin.classList.add(l.replace(/^\./, '')); else Object.assign(twin.style, l);
      Object.assign(twin.style, { position: 'absolute', left: '0', top: '0', opacity: '0', pointerEvents: 'none' });
      Object.assign(twin.dataset, { overOk: '1', smallOk: '1', clipOk: '1' });
      twin.setAttribute('aria-hidden', 'true');
      el.parentNode.appendChild(twin);
    }
    until(at + n * step);
    HF.every((t) => {
      const i = Math.floor((t - at) / step + 1e-6), look = t >= at && i < n ? looks[seq[i]] : null;
      el.classList.remove(...classes);
      for (const k of keys) el.style[k] = own[k];
      // (a look that is the word's own class is given back as it settles)
      if (typeof look === 'string') el.classList.add(look.replace(/^\./, '')); else if (base.length) el.classList.add(...base);
      else if (look) Object.assign(el.style, look);
      el.style.visibility = t < at && o.enter !== false ? 'hidden' : '';
    });
    return at + n * step;
  };

  // (where a highlight's block sits: its top above the baseline and its height, in em, and its reach past the words)
  const HL = { select: { top: 0.98, h: 1.24, pad: 0.06 }, marker: { top: 0.42, h: 0.52, pad: 0.1 }, box: { top: 1.06, h: 1.4, pad: 0.24 } };
  /** A block of colour laid behind words before they are read (the gold's highlight: a selection, a marker, a red box):
   *  o.kind 'select' (the line's full height, an OS text selection: the words turn o.ink where it has passed, so it reads
   *  as editing; swept linearly with a typed line it is typing inside a selection), 'marker' (the lower half, a
   *  highlighter stroke: the words keep their ink) or 'box' (a padded solid block, the words in it in o.ink: the one
   *  phrase to remember). It wipes in from the left over o.dur (0.12 s, 3-4 frames: it says "this word" before the word
   *  is read), o.by 'line' (one block) or 'word' (a cell a word, each o.each after the last: a bar splitting into the
   *  words as they land). Its colour is the situation's (o.color: var(--hot), or one sampled from the footage or the
   *  brand); o.out wipes it off to the right. Set it on a line before any HF.split move on it.
   *  o: { at (0.3), dur, kind ('select'), by ('line'), each (0.1), color, ink (var(--bg)), ease ('expo.out'; 'none' for a
   *  sweep), out, outDur (0.16) } Returns the time the last cell lands. */
  HF.highlight = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, kind = HL[o.kind] ? o.kind : 'select', g = HL[kind], dur = o.dur ?? 0.12, each = o.each ?? 0.1;
    const e = parseEase(o.ease ?? 'expo.out'), outE = parseEase('expo.in'), outDur = o.outDur ?? 0.16, ink = o.ink ?? 'var(--bg)';
    const cells = (o.by === 'word' ? wordsOf(el) : [el]).map((u) => {
      relative(u);
      // (the block lies over the words with their copy in it, in o.ink (a marker: in their own ink), clipped with it: so
      // the words read over it in its colour wherever it has passed, and no stacking order can hide it behind a ground)
      const b = document.createElement('span'), copy = document.createElement('span');
      b.className = 'hf-hl hf-bleed';
      b.dataset.overOk = '';
      b.style.background = o.color ?? 'var(--hot)';
      copy.className = 'hf-hl-ink';
      copy.textContent = ownText(u);
      copy.style.color = kind === 'marker' ? getComputedStyle(u).color : ink;
      b.appendChild(copy);
      u.appendChild(b);
      return { u, b, copy };
    });
    const last = at + (cells.length - 1) * each + dur;
    until(o.out === undefined ? last : Math.max(last, o.out + outDur + 0.04 * cells.length));
    HF.every((t) => cells.forEach((c, i) => {
      const L = lineOf(c.u), fs = L.fs, x = L.x0 - g.pad * fs, w = L.x1 - L.x0 + 2 * g.pad * fs, top = L.base - g.top * fs;
      const k = e(clamp01((t - at - i * each) / dur)), q = o.out === undefined ? 0 : outE(clamp01((t - o.out - i * 0.04) / outDur));
      Object.assign(c.b.style, { left: `${x.toFixed(1)}px`, width: `${w.toFixed(1)}px`, top: `${top.toFixed(1)}px`, height: `${(g.h * fs).toFixed(1)}px`, clipPath: `inset(0 ${(100 * (1 - k)).toFixed(2)}% 0 ${(100 * q).toFixed(2)}%)` });
      const probe = document.createElement('span');
      probe.style.cssText = 'display:inline-block;width:0;height:0';
      c.copy.prepend(probe);
      Object.assign(c.copy.style, { left: `${(L.x0 - x).toFixed(1)}px`, top: `${(L.base - top - probe.offsetTop).toFixed(1)}px` });
      probe.remove();
    }));
    return last;
  };

  /** Words struck out as they are named (the gold's strike bars): a bar drawn across the line through its x-height's
   *  middle from the left in o.dur (0.2 s, 6 frames, out-expo), o.width (0.09 em) thick in o.color (var(--hot)); the
   *  struck words step back to o.dim (0.45) of their ink. o.label: a small word riding on the bar's end (what the strike
   *  says instead: BASICALLY, a price, a year). o.swell (an element): the replacement, hidden until the bar lands, then
   *  growing from o.from (0.35) of its size on a spring, so the strike turns the word into the argument (PRIVACY struck,
   *  FREEDOM huge). Several words struck in turn as they are said read as the list of what the old way costs.
   *  o: { at (0.3), dur, width, y (0.33 em over the baseline), color, dim, label, labelSize (0.2 em), swell, from }
   *  Returns the time the swell lands (or the bar). */
  HF.strike = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, dur = o.dur ?? 0.2, land = at + dur, e = parseEase('expo.out'), y = o.y ?? 0.33;
    relative(el);
    const bar = document.createElement('span');
    bar.className = 'hf-strike hf-bleed';
    bar.style.background = o.color ?? 'var(--hot)';
    el.appendChild(bar);
    const tag = o.label ? document.createElement('span') : null;
    if (tag) { tag.className = 'hf-strike-label hf-bleed'; tag.dataset.overOk = ''; tag.textContent = o.label; tag.style.color = o.color ?? 'var(--hot)'; tag.style.fontSize = `${o.labelSize ?? 0.2}em`; el.appendChild(tag); }
    const [r, g, b, a] = rgbOf(getComputedStyle(el).color, el);
    T().fromTo(el, { color: `rgba(${r}, ${g}, ${b}, ${a})` }, { color: `rgba(${r}, ${g}, ${b}, ${a * (o.dim ?? 0.45)})`, duration: 0.25, ease: 'power1.out', immediateRender: false }, land);
    HF.every((t) => {
      const L = lineOf(el), fs = L.fs, th = (o.width ?? 0.09) * fs, top = L.base - y * fs - th / 2;
      Object.assign(bar.style, { left: `${(L.x0 - 0.05 * fs).toFixed(1)}px`, width: `${(L.x1 - L.x0 + 0.1 * fs).toFixed(1)}px`, top: `${top.toFixed(1)}px`, height: `${th.toFixed(1)}px`, transform: `scaleX(${e(clamp01((t - at) / dur)).toFixed(4)})` });
      if (!tag) return;
      const q = clamp01((t - land) / 0.12);
      Object.assign(tag.style, { left: `${(L.x1 + 0.05 * fs - tag.offsetWidth).toFixed(1)}px`, top: `${(top - tag.offsetHeight * 1.05).toFixed(1)}px`, opacity: q.toFixed(3), transform: `translateY(${((1 - q) * 0.3 * tag.offsetHeight).toFixed(1)}px)` });
    });
    if (!o.swell) { until(land + 0.3); return land; }
    const sw = one(o.swell), go = land + 0.08;
    T().set(sw, { autoAlpha: 0 }, 0).set(sw, { autoAlpha: 1 }, go);
    T().fromTo(sw, { scale: o.from ?? 0.35 }, { scale: 1, duration: 0.6, ease: HF.EASE.spring(0.6), immediateRender: false }, go);
    until(go + 0.6);
    return go + 0.6;
  };

  /** One letter carried from a word into the next (the gold's kept-letter handoff: three scenes read as one gesture): at
   *  o.at the other glyphs of `from` grey out and go in 0.2 s while its glyph o.keep travels, scaling, to where the same
   *  letter stands in `to` over o.dur (0.5 s, HF.EASE.move, streaked by its own speed), and `to`'s other glyphs grow out
   *  of it, each sliding from the kept letter's place to its own, nearest first. o.keep and o.into default to the first
   *  letter the two words share; both lines rest in #root where they end, apart or in one place (`to` is marked
   *  data-over-ok: the word becoming the next where it stands; the kept letter may change size and face between them: the
   *  cut is at its landing). A word becoming the next word, a name built from the last scene's letter, a
   *  chapter word turning into its answer. o: { at (0.3), dur, keep, into, grey (var(--muted)), stagger (0.03) }
   *  Returns the time `to` has landed. */
  HF.handoff = (fromSel, toSel, o = {}) => {
    one(toSel).dataset.overOk = '';
    const A = HF.split(fromSel), B = HF.split(toSel), at = o.at ?? 0.3, dur = o.dur ?? 0.5, each = o.stagger ?? 0.03, mv = parseEase(HF.EASE.move), oe = parseEase('expo.out');
    const low = (g) => g.dataset.ch.toLowerCase();
    const ka = o.keep ?? A.findIndex((g) => g.dataset.ch.trim() && B.some((h) => low(h) === low(g)));
    const kb = o.into ?? (ka < 0 ? -1 : B.findIndex((h) => low(h) === low(A[ka])));
    if (!A[ka] || !B[kb]) throw new Error('HF.handoff: the two words share no letter (set o.keep and o.into)');
    const kept = A[ka], dest = B[kb], rank = new Map(B.map((_, i) => i).filter((i) => i !== kb).sort((i, j) => Math.abs(i - kb) - Math.abs(j - kb)).map((i, r) => [i, r]));
    const land = at + dur * 0.7 + each * rank.size + 0.4;
    until(land);
    A.forEach((g, i) => { if (i !== ka) { T().set(g, { color: o.grey ?? 'var(--muted)' }, at); T().fromTo(g, { opacity: 1 }, { opacity: 0, duration: 0.2, ease: 'power2.in', immediateRender: false }, at + 0.06); } });
    const mid = (g) => { const r = rect(g); return [r.left + r.width / 2, r.top + r.height / 2, r.height]; };
    HF.every((t) => {
      kept.style.transform = '';
      B.forEach((g) => { g.style.transform = ''; });
      const [ax, ay, ah] = mid(kept), [bx, by, bh] = mid(dest), k = mv(clamp01((t - at) / dur)), k0 = mv(clamp01((t - 1 / 120 - at) / dur));
      kept.style.transform = `translate(${((bx - ax) * k).toFixed(2)}px, ${((by - ay) * k).toFixed(2)}px) scale(${(1 + (bh / ah - 1) * k).toFixed(4)})`;
      shutter(kept, (bx - ax) * (k - k0), (by - ay) * (k - k0));
      kept.style.opacity = t >= at + dur ? 0 : 1;
      dest.style.opacity = t >= at + dur ? 1 : 0;
      B.forEach((g, i) => {
        if (i === kb) return;
        const s = at + dur * 0.7 + rank.get(i) * each, q = oe(clamp01((t - s) / 0.4)), q0 = oe(clamp01((t - 1 / 120 - s) / 0.4)), [gx, gy] = mid(g);
        g.style.transform = `translate(${((bx - gx) * (1 - q)).toFixed(2)}px, ${((by - gy) * (1 - q)).toFixed(2)}px)`;
        g.style.opacity = t < s ? 0 : Math.min(1, (t - s) / 0.08).toFixed(3);
        shutter(g, (bx - gx) * (q0 - q), 0);
      });
    });
    return land;
  };

  /** A slot ticking through words under a fixed lead (the gold's capability queue: "can do" stays while the word after it
   *  steps sign in, payments, documents... on twos): `el` is the slot (a span after the lead, on the lead's line, which
   *  sets a line-height), `words` the words it shows in turn, one every o.each s (0.2: on twos it reads as a machine
   *  ticking through; 0.5 as a list read out), each step a slide up one row over o.slide (0.12 s, out-cubic, blurred by its
   *  speed); the next o.queue (3) wait under it at o.dim (0.14) and o.above (0) spent ones stay over it (a picker: the
   *  current row between its neighbours), cropped by the slot's mask. The last word stays. The rows are texture to the
   *  page's fit: keep the slot and its queue inside the safe area yourself.
   *  o: { at (0.3), each, slide, queue, above, dim } Returns each step's time (a tick each for the sound). */
  HF.roll = (sel, words, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, each = o.each ?? 0.2, slide = o.slide ?? 0.12, queue = o.queue ?? 3, above = o.above ?? 0, dim = o.dim ?? 0.14, e = parseEase('power3.out');
    el.textContent = '';
    el.classList.add('hf-roll');
    const col = document.createElement('span');
    col.className = 'hf-roll-col hf-bleed';
    // (a word a tick, never held to be read: the page's dwell check passes it)
    col.dataset.dwellOk = '';
    const rows = words.map((w) => { const r = document.createElement('span'); r.textContent = w; col.appendChild(r); return r; });
    el.appendChild(col);
    const steps = words.map((_, i) => at + i * each);
    until(steps[steps.length - 1] + slide);
    const pos = (t) => steps.slice(1).reduce((p, s) => p + e(clamp01((t - s) / slide)), 0);
    HF.every((t) => {
      const cs = getComputedStyle(el), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.15, p = pos(t);
      rows.forEach((r, j) => {
        const d = j - p, a = Math.abs(d);
        r.style.lineHeight = `${lh}px`;
        r.style.opacity = (a <= 1 ? 1 - (1 - dim) * a : (d > 0 ? d <= queue : -d <= above) ? dim : 0).toFixed(3);
      });
      el.style.width = `${col.offsetWidth}px`;
      el.style.height = `${lh}px`;
      el.style.clipPath = `inset(${(-above * lh).toFixed(1)}px -0.4em ${(-queue * lh).toFixed(1)}px -0.4em)`;
      col.style.transform = `translate3d(0, ${(-p * lh).toFixed(2)}px, 0)`;
      shutter(col, 0, (p - pos(t - 1 / 120)) * lh);
    });
    return steps.slice(1);
  };

  /** The line `el` unwritten glyph by glyph (the gold's caption edited live, and the caption that forgets): o.how 'delete'
   *  takes each glyph out as a text field does, o.per (0.06 s) apart from o.from ('left', the gold's unexpected side, or
   *  'right', a backspace), the rest closing up behind a caret (o.caret); 'dissolve' breaks each glyph into the scene's
   *  grain, its strokes displaced by a seeded noise and blurred as it drifts o.drift (0.3 em) up and fades over 0.45 s,
   *  its place kept, in a seeded order ('random', a dissolve's default) or from a side. A delete reads as an edit or an
   *  agent at work (then type the new line where the old one stood); a dissolve as memory going or noise winning.
   *  o: { at (0.3), how ('delete'), from, per, caret (true), drift } Returns the time the last glyph is gone. */
  HF.unwrite = (sel, o = {}) => {
    const el = one(sel), gs = HF.split(el), at = o.at ?? 0.3, how = o.how === 'dissolve' ? 'dissolve' : 'delete', per = o.per ?? 0.06;
    const from = o.from ?? (how === 'dissolve' ? 'random' : 'left');
    const idx = gs.map((_, i) => i).filter((i) => how === 'delete' || gs[i].dataset.ch.trim());
    const order = from === 'right' ? idx.slice().reverse() : from === 'random' ? idx.slice().sort((a, b) => rand(a, 11) - rand(b, 11)) : idx;
    const when = new Map(order.map((i, r) => [i, at + r * per])), gone = at + order.length * per + (how === 'dissolve' ? 0.45 : 0);
    until(gone + 0.3);
    const fx = how === 'dissolve' ? new Map(idx.map((i) => [i, noiseFilter(true)])) : null;
    const caret = how === 'delete' && o.caret !== false ? document.createElement('i') : null;
    if (caret) { caret.className = 'hf-caret'; el.appendChild(caret); }
    HF.every((t) => {
      if (fx) {
        for (const [i, f] of fx) {
          const g = gs[i], fs = parseFloat(getComputedStyle(g).fontSize), k = parseEase('power1.in')(clamp01((t - when.get(i)) / 0.45));
          g.style.filter = k > 0 ? f.url : 'none';
          f.noise.setAttribute('baseFrequency', (1 / (0.09 * fs)).toFixed(4));
          f.noise.setAttribute('seed', String(3 + i));
          f.disp.setAttribute('scale', (k * 0.55 * fs).toFixed(2));
          f.soft.setAttribute('stdDeviation', (k * 0.07 * fs).toFixed(2));
          g.style.opacity = (1 - k).toFixed(3);
          g.style.transform = `translateY(${(-(o.drift ?? 0.3) * fs * ease(k)).toFixed(2)}px)`;
        }
        return;
      }
      gs.forEach((g, i) => { g.style.display = t >= when.get(i) ? 'none' : ''; });
      if (!caret) return;
      const left = gs.filter((g) => g.style.display !== 'none');
      if (from === 'right') el.insertBefore(caret, left.length ? left[left.length - 1].nextSibling : el.firstChild);
      else el.insertBefore(caret, left[0] || null);
      caret.style.visibility = t >= at - 0.3 && t < gone + 0.3 ? 'visible' : 'hidden';
    });
    return gone;
  };

  /** Hand lettering, boiled (the gold's words thrown from a scribble line): each word of `el` arrives as a flat line at its
   *  baseline for o.line (2) frames, stretches past its height in 2 frames and settles, then holds boiling, its strokes
   *  redrawn o.fps (12) times a second (on twos at 24: each drawing a new seeded wobble of o.jitter, 0.03 em, so it lives
   *  without crawling) while it pushes from 1 to o.push (1.25) over o.hold (1.2 s), growing past its place; at o.out it
   *  squashes back to a line for one frame and is gone. Under 8 drawings a second it stutters, over 15 it swims. o.each
   *  sends the words in turn (none: the line at once). A hand-made face (Caveat, Permanent Marker, Gaegu) for a note, a
   *  heavy face for a painted sign; a film about making by hand acts its claim with it.
   *  o: { at (0.3), each, line, fps, jitter, push, hold, out } Returns the time the last word stands. */
  HF.boil = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, ws = wordsOf(el), f = 1 / 30, line = (o.line ?? 2) * f, fps = o.fps ?? 12, out = o.out;
    const fx = ws.map(() => noiseFilter(false)), settle = parseEase('power2.out'), grow = parseEase('power1.out');
    ws.forEach((w) => { w.style.transformOrigin = '50% 78%'; });
    const last = at + (o.each ?? 0) * (ws.length - 1) + line + 6 * f;
    until(Math.max(last, out === undefined ? 0 : out + 2 * f));
    HF.every((t) => ws.forEach((w, i) => {
      const s = at + (o.each ?? 0) * i, fs = parseFloat(getComputedStyle(w).fontSize), u = t - s;
      let sx = 1, sy = 1;
      if (u < line) { sx = 1.08; sy = 0.06; } else if (u < line + 2 * f) { const k = (u - line) / (2 * f); sx = 1.08 - 0.12 * k; sy = 0.06 + 1.08 * k; } else { const k = settle(clamp01((u - line - 2 * f) / (4 * f))); sx = 0.96 + 0.04 * k; sy = 1.14 - 0.14 * k; }
      const goneNow = out !== undefined && t >= out + f;
      if (out !== undefined && t >= out && !goneNow) { sx = 1.1; sy = 0.06; }
      const push = 1 + ((o.push ?? 1.25) - 1) * grow(clamp01(u / (o.hold ?? 1.2)));
      w.style.opacity = u < 0 || goneNow ? 0 : 1;
      w.style.transform = `scale(${(sx * push).toFixed(4)}, ${(sy * push).toFixed(4)})`;
      fx[i].noise.setAttribute('baseFrequency', (1 / (0.14 * fs)).toFixed(4));
      fx[i].noise.setAttribute('seed', String(1 + ((Math.floor(t * fps) * 7 + i * 31) % 997)));
      fx[i].disp.setAttribute('scale', ((o.jitter ?? 0.03) * fs).toFixed(2));
      w.style.filter = fx[i].url;
    }));
    return last;
  };

  /** The line `el` printed as a dot screen (the gold's dot-matrix glyphs): its glyphs seen through a grid of round dots
   *  o.cell (0.07 em, floored at 6 px so the dots survive a phone and the encode) apart, the dot's diameter going from
   *  o.dot[0] to o.dot[1] of the cell (1.45 and over is solid, the dots merged; 0.6 a clear screen) over o.dur from o.at:
   *  solid to dots, or the reverse (a figure returning as a sign's dots). o.glyphs [from, to] screens part of the line
   *  only (NOI in dots, SE solid: one word, two states). A diameter under 0.4 reads as noise, a cell over 0.12 em breaks a
   *  lowercase letter apart. o: { at (0.3), dur (0.5), cell, dot ([1.45, 0.62]), glyphs, ease ('power2.inOut') }
   *  Returns what it screens. */
  HF.halftone = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, dur = o.dur ?? 0.5, [d0, d1] = o.dot ?? [1.45, 0.62], e = parseEase(o.ease ?? 'power2.inOut');
    const targets = o.glyphs ? HF.split(el).slice(o.glyphs[0], o.glyphs[1]) : [el];
    until(at + dur);
    HF.every((t) => {
      const fs = parseFloat(getComputedStyle(el).fontSize), c = Math.max(6, (o.cell ?? 0.07) * fs), d = d0 + (d1 - d0) * e(clamp01((t - at) / dur)), r = (d * c) / 2;
      const m = d >= 1.42 ? 'none' : `radial-gradient(circle, #000 ${r.toFixed(2)}px, transparent ${(r + 0.9).toFixed(2)}px)`;
      // (each glyph's screen starts where the line's would, so the dots run on across glyph edges)
      for (const g of targets) Object.assign(g.style, { webkitMaskImage: m, maskImage: m, webkitMaskSize: `${c.toFixed(2)}px ${c.toFixed(2)}px`, maskSize: `${c.toFixed(2)}px ${c.toFixed(2)}px`, webkitMaskPosition: `${(-(g.offsetLeft % c)).toFixed(2)}px 0`, maskPosition: `${(-(g.offsetLeft % c)).toFixed(2)}px 0` });
    });
    return targets;
  };

  /** The words selected in a design tool (the gold's editable type: "this is a layer you could change"): a box round `el`
   *  o.pad (0.12 em) out, growing from its top-left corner in o.dur (0.3 s, out-expo), a hairline (max(2 px, 0.02 em))
   *  dashed (o.dash) or solid, with square handles at its corners (o.handles 4; 8 with the mid-edges) in the ground's
   *  colour ringed in o.color; o.guides first draws hairlines through the box's top and bottom out to the frame's edges
   *  (a canvas's alignment guides). It follows `el` every frame, so a line typed into it grows its box. For a film about
   *  making, laying out or editing; on any other subject it is a design tool's chrome. Set `el` as a span hugging its words.
   *  o: { at (0.3), dur, pad, color (var(--hot)), dash (false), handles (4), guides (false), out } Returns the svg. */
  HF.select = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, dur = o.dur ?? 0.3, e = parseEase('expo.out'), gAt = o.guides ? at - 0.25 : at;
    const svg = make('svg', { class: 'hf-select hf-bleed', width: FW, height: FH, viewBox: `0 0 ${FW} ${FH}` }, document.getElementById('root'));
    svg.style.color = o.color ?? 'var(--hot)';
    // (the handles in the ground `el` stands on, which the svg, laid on #root, would not see)
    const bg = css('--bg', el);
    if (bg) svg.style.setProperty('--bg', bg);
    const guides = o.guides ? [0, 1].map(() => make('line', { class: 'g' }, svg)) : [];
    const box = make('rect', { class: 'b' }, svg), hs = Array.from({ length: o.handles === 8 ? 8 : 4 }, () => make('rect', { class: 'h' }, svg));
    until(at + dur + 0.1);
    HF.every((t) => {
      const r = rect(el), fs = parseFloat(getComputedStyle(el).fontSize), pad = (o.pad ?? 0.12) * fs, sw = Math.max(2, 0.02 * fs);
      const x = r.left - pad, y = r.top - pad, w = r.width + 2 * pad, h = r.height + 2 * pad, k = t < at ? 0 : e(clamp01((t - at) / dur));
      const fade = o.out === undefined ? 1 : 1 - clamp01((t - o.out) / 0.2);
      svg.style.opacity = fade.toFixed(3);
      for (const [a, v] of [['x', x], ['y', y], ['width', Math.max(0, w * k)], ['height', Math.max(0, h * k)]]) box.setAttribute(a, v.toFixed(1));
      box.style.strokeWidth = `${sw}px`;
      box.style.strokeDasharray = o.dash ? `${(4 * sw).toFixed(1)} ${(2.5 * sw).toFixed(1)}` : 'none';
      box.style.opacity = k > 0 ? 1 : 0;
      const hz = Math.max(10, 0.08 * fs), pts = [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
      hs.forEach((q, i) => {
        const [px, py] = pts[i];
        for (const [a, v] of [['x', x + w * px - hz / 2], ['y', y + h * py - hz / 2], ['width', hz], ['height', hz]]) q.setAttribute(a, v.toFixed(1));
        q.style.strokeWidth = `${sw}px`;
        q.style.opacity = clamp01((k - 0.85) / 0.15).toFixed(3);
      });
      const gk = parseEase('power3.out')(clamp01((t - gAt) / 0.25)), cx = x + w / 2;
      guides.forEach((l, i) => {
        const gy = i ? y + h : y;
        for (const [a, v] of [['x1', cx - FW * gk], ['x2', cx + FW * gk], ['y1', gy], ['y2', gy]]) l.setAttribute(a, v.toFixed(1));
        l.style.strokeWidth = `${Math.max(1.5, 0.008 * fs)}px`;
      });
    });
    return svg;
  };

  /** The word `el` cut on guides (the gold's EDIT sliced on its red rules, HUMANITY rebuilt from bands): hairline guides
   *  run across the frame at o.cuts (shares of the line's box, [0.5]) in 0.2 s, then the bands between them part: o.dir
   *  'y', each band away from the middle (top up, bottom down, o.gap 0.35 em in all, in-out over o.dur 0.45 s, blurred by
   *  its speed), opening a gap where o.between (an element: the wordmark, the answer) grows in; 'x', alternate bands
   *  sliding left and right (a tear, o.gap 0.12 of the width). o.rebuild runs it as an entrance: the bands arrive apart
   *  and snap together on a spring past their place, the guides fading after. A word about cutting, editing or breaking
   *  acts it; on any other it is a transition gimmick. Set `el`'s line-height near 1, so its box is its line.
   *  o: { at (0.3), cuts, dir ('y'), gap, dur, guides (var(--hot); false for none), between, rebuild } Returns the time the bands rest. */
  HF.slice = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, cuts = (o.cuts ?? [0.5]).slice().sort((a, b) => a - b), dur = o.dur ?? 0.45, dir = o.dir === 'x' ? 'x' : 'y';
    const gap = o.gap ?? (dir === 'x' ? 0.12 : 0.35), edges = [0, ...cuts, 1], N = edges.length - 1, part = at + (o.guides === false ? 0 : 0.2);
    const inOut = parseEase('power2.inOut'), sp = HF.EASE.spring(dur), text = ownText(el), ink = getComputedStyle(el).color;
    relative(el);
    el.style.color = 'transparent';
    const bands = edges.slice(0, -1).map((a, b) => {
      const s = document.createElement('span');
      s.className = 'hf-band hf-bleed';
      s.dataset.overOk = '';
      s.textContent = text;
      s.style.color = ink;
      s.style.clipPath = `inset(${(100 * a).toFixed(2)}% -1em ${(100 * (1 - edges[b + 1])).toFixed(2)}% -1em)`;
      el.appendChild(s);
      return s;
    });
    const svg = o.guides === false ? null : make('svg', { class: 'hf-select hf-bleed', width: FW, height: FH, viewBox: `0 0 ${FW} ${FH}` }, document.getElementById('root'));
    if (svg) svg.style.color = o.guides ?? 'var(--hot)';
    const lines = svg ? cuts.map(() => make('line', { class: 'g' }, svg)) : [];
    // (what shows between lives in the word's gap: the page's fit leaves it where it is set)
    if (o.between) { const bw = one(o.between); bw.dataset.overOk = ''; bw.classList.add('hf-bleed'); T().set(bw, { autoAlpha: 0 }, 0); if (!o.rebuild) T().fromTo(bw, { autoAlpha: 0, scale: 0.85 }, { autoAlpha: 1, scale: 1, duration: 0.4, ease: 'expo.out', immediateRender: false }, part + dur * 0.35); }
    const apart = (t) => (o.rebuild ? 1 - sp(clamp01((t - part) / dur)) : inOut(clamp01((t - part) / dur)));
    until(part + dur + (o.rebuild ? 0.35 : 0));
    HF.every((t) => {
      const r = rect(el), fs = parseFloat(getComputedStyle(el).fontSize), k = apart(t), v = k - apart(t - 1 / 120);
      bands.forEach((s, b) => {
        const off = dir === 'y' ? (N > 1 ? (b / (N - 1) - 0.5) : 0) * gap * fs : (b % 2 ? 1 : -1) * gap * r.width / 2;
        s.style.transform = dir === 'y' ? `translate3d(0, ${(off * k).toFixed(2)}px, 0)` : `translate3d(${(off * k).toFixed(2)}px, 0, 0)`;
        s.style.opacity = o.rebuild && t < at ? 0 : 1;
        if (dir === 'y') shutter(s, 0, off * v); else shutter(s, off * v, 0);
      });
      if (!svg) return;
      const gk = parseEase('power3.out')(clamp01((t - at) / 0.2)), cx = r.left + r.width / 2;
      svg.style.opacity = (o.rebuild ? 1 - clamp01((t - part - dur) / 0.3) : 1).toFixed(3);
      lines.forEach((l, i) => {
        const gy = r.top + cuts[i] * r.height;
        for (const [a, val] of [['x1', cx - FW * gk], ['x2', cx + FW * gk], ['y1', gy], ['y2', gy]]) l.setAttribute(a, val.toFixed(1));
        l.style.strokeWidth = `${Math.max(1.5, 0.01 * fs)}px`;
      });
    });
    return part + dur;
  };

  /** Text as a rising mass (the gold's log flood: "we will drown in text" acted by the type): `el` (a positioned box, the
   *  frame or a screen) fills from its foot with rows of o.lines (strings, cycled in a seeded order: a log, chat lines,
   *  code) at two depths, rear rows small (o.size 30 px) and sharp at o.rear (0.45) of the ink, front rows o.scale (1.8x)
   *  larger, blurred (o.blur 0.06 em) and sparse, all scrolling up o.speed (90 px/s) as a log streams, under a seeded wave
   *  of a surface rising from o.from (1, the foot) to o.to (0, the top) over o.dur (2.1 s, in-quad: slow, then a surge).
   *  The mass is texture, never read line by line: the claim stays a word over it or in the voice. Set `el` in the cast's
   *  mono. o: { at (0.3), dur, lines, size, from, to, speed, rear, scale, blur, wave (0.025 of the height), seed (4) }
   *  Returns the time it fills to o.to. */
  HF.flood = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, dur = o.dur ?? 2.1, lines = o.lines || [], size = o.size ?? 30, speed = o.speed ?? 90, seed = o.seed ?? 4;
    if (!lines.length) throw new Error('HF.flood: no lines (the text the mass is made of)');
    el.classList.add('hf-flood');
    const H = el.offsetHeight || FH, rise = parseEase('power2.in'), from = o.from ?? 1, to = o.to ?? 0, wave = o.wave ?? 0.025;
    const layer = (k, px, sparse) => {
      const d = document.createElement('div');
      d.className = 'hf-flood-layer hf-bleed';
      // (texture: the page read neither sizes, clips nor overlaps its rows)
      d.dataset.smallOk = d.dataset.clipOk = d.dataset.overOk = '';
      d.style.fontSize = `${px}px`;
      const n = Math.ceil((H + 1.35 * speed * (HF.seconds || 8)) / (px * 1.3)) + 2;
      for (let i = 0; i < n; i++) {
        const r = document.createElement('div');
        r.textContent = sparse && rand(i, seed + k + 5) < 0.55 ? ' ' : ' '.repeat(2 * Math.floor(rand(i, seed + k) * 5)) + lines[Math.floor(rand(i, seed + k + 9) * lines.length)];
        d.appendChild(r);
      }
      el.appendChild(d);
      return d;
    };
    const rear = layer(0, size, false), front = layer(1, size * (o.scale ?? 1.8), true);
    rear.style.opacity = o.rear ?? 0.45;
    until(at + dur);
    HF.every((t) => {
      const level = from + (to - from) * rise(clamp01((t - at) / dur)), scroll = speed * Math.max(0, t);
      [[rear, 0, 0, 1], [front, 1.3, 0.035, 1.35]].forEach(([d, ph, lag, k]) => {
        // (the surface is the box's, in px: the rows scroll up under it, so it is set back down by their scroll)
        const pts = [];
        for (let x = 0; x <= 100; x += 4) pts.push(`${x}% ${(scroll * k + H * Math.max(-0.05, level + lag + wave * Math.sin((x / 100) * 9.4 + t * 1.7 + ph + seed))).toFixed(1)}px`);
        d.style.clipPath = `polygon(${pts.join(', ')}, 100% 100%, 0% 100%)`;
        d.style.transform = `translate3d(0, ${(-scroll * k).toFixed(1)}px, 0)`;
      });
      front.style.filter = `blur(${((o.blur ?? 0.06) * size * (o.scale ?? 1.8)).toFixed(2)}px)`;
    });
    return at + dur;
  };

  /** A figure built digit by digit (the gold's appended count: 2, 20, 202, 2026): `el`'s text is the figure as it ends;
   *  its characters arrive in turn, o.each (0.12 s) apart, the figure growing from its anchor (centred, it re-centres as
   *  it grows), each opening through a thin vertical slit (o.open 'slit', 6 frames: printed into existence, calm) or
   *  popping from 1.3 on a spring ('pop': a count with energy). o.hop { at, index, to }: one digit hops up 0.35 em over 4
   *  frames, turns into `to` at the top and drops back on a spring (200 becoming 230: the change felt as a move). A unit
   *  after the digits arrives last. o: { at (0.3), each, open, hop } Returns each character's time (a tick each). */
  HF.digits = (sel, o = {}) => {
    const el = one(sel), gs = HF.split(el), at = o.at ?? 0.3, each = o.each ?? 0.12, pop = o.open === 'pop', hop = o.hop, sp = HF.EASE.spring(0.45), oe = parseEase('expo.out');
    const when = gs.map((_, i) => at + i * each), own = gs.map((g) => g.dataset.ch), up = 4 / 30;
    gs.forEach((g) => { g.style.transformOrigin = '50% 100%'; });
    until(Math.max(when[when.length - 1] + 0.45, hop ? hop.at + up + 0.45 : 0));
    HF.every((t) => gs.forEach((g, i) => {
      const k = t - when[i], slit = 50 * (1 - oe(clamp01(k / 0.2)));
      g.style.display = k < 0 ? 'none' : '';
      g.style.clipPath = !pop && slit > 0.01 ? `inset(-0.3em ${slit.toFixed(2)}% -0.3em ${slit.toFixed(2)}%)` : 'none';
      let y = 0;
      if (hop && i === hop.index) {
        const u = t - hop.at;
        y = u < 0 ? 0 : u < up ? -0.35 * parseEase('power2.out')(u / up) : -0.35 * (1 - sp(clamp01((u - up) / 0.45)));
        g.textContent = u >= up ? String(hop.to) : own[i];
      }
      g.style.transform = `translateY(${y.toFixed(3)}em) scale(${(pop ? 1 + 0.3 * (1 - sp(clamp01(k / 0.45))) : 1).toFixed(4)})`;
    }));
    return when;
  };

  /** Type as a window: the words of `el` cut out of the film's ink with a picture behind them, seen only through the
   *  letters; then (o.fly) the camera flies into one letter until the picture fills the frame and the ink is gone.
   *  HF.window builds the layers round `el` (its place on the frame kept): the picture (o.src: 'media/<file>', or a
   *  sequence's first frame 'media/<dir>/0001.jpg' with o.frames, played at o.fps from o.at and looped) under a
   *  full-frame ink, multiplied, in which `el` is set white. Set `el` huge (a word or two spanning the frame).
   *  o: { src, frames, fps (30), at (0), fly: { at, dur (0.75), glyph (the index of the letter flown into: one whose
   *  middle is ink, a stem, never a counter), to (60: the scale it ends at) } } Returns the picture. */
  HF.window = (sel, o = {}) => {
    const el = one(sel), wrap = document.createElement('div');
    wrap.className = 'hf-window hf-bleed';
    wrap.innerHTML = '<img alt=""><div class="hf-window-ink"><div></div></div>';
    el.replaceWith(wrap);
    const img = wrap.firstChild, lines = wrap.querySelector('.hf-window-ink > div');
    lines.appendChild(el);
    el.style.color = '#fff';
    img.src = o.src;
    const seq = o.frames ? /(\d+)(\.\w+)$/.exec(o.src) : null, fly = o.fly;
    if (fly) until(fly.at + (fly.dur ?? 0.75) + 0.05);
    HF.every((t) => {
      if (seq) {
        const n = Number(seq[1]) + (Math.floor(Math.max(0, t - (o.at ?? 0)) * (o.fps ?? 30)) % o.frames);
        const src = o.src.slice(0, seq.index) + String(n).padStart(seq[1].length, '0') + seq[2];
        if (img.getAttribute('src') !== src) img.src = src;
      }
      if (!fly) return;
      // (the letter's middle, measured with no zoom on, in the frame's px)
      lines.style.transform = 'none';
      const gs = el.querySelectorAll(':scope > .hf-g'), i = fly.glyph ?? 0, S = scaleOf();
      const q = gs.length ? gs[Math.min(i, gs.length - 1)].getBoundingClientRect() : (() => { const r = document.createRange(), node = el.firstChild; r.setStart(node, Math.min(i, node.length - 1)); r.setEnd(node, Math.min(i, node.length - 1) + 1); return r.getBoundingClientRect(); })();
      const x = (q.left + q.width / 2 - S.x) / S.k, y = (q.top + q.height * 0.55 - S.y) / S.k;
      const s = 1 + ((fly.to ?? 60) - 1) * parseEase('expo.in')(clamp01((t - fly.at) / (fly.dur ?? 0.75)));
      lines.style.transform = `translate(${x}px, ${y}px) scale(${s}) translate(${-x}px, ${-y}px)`;
      wrap.querySelector('.hf-window-ink').style.opacity = t >= fly.at + (fly.dur ?? 0.75) ? 0 : 1;
    });
    return img;
  };

  /** The values a counter shows and when (pure, the same in a page and in Node): from o.from (0) to `value` in steps on
   *  twos (o.rate 12 a second over o.dur 1.1 s, eased out), then the near miss, one unit short (399 before 400), held
   *  o.miss frames (2 at 30 fps; 0 for none), then the value. Returns [{ t, v }], t seconds after the counting starts,
   *  one entry a change of the figure (each a tick for the sound). o: { from, dur, rate, decimals, miss } */
  HF.steps = (value, o = {}) => {
    const from = o.from ?? 0, rate = o.rate ?? 12, unit = Math.pow(10, -(o.decimals ?? 0)), miss = o.miss ?? 2;
    const dir = Math.sign(value - from) || 1, n = Math.max(1, Math.round((o.dur ?? 1.1) * rate)), out = [];
    const snap = (v) => Math.round(v / unit) * unit;
    for (let i = 0; i < n; i++) {
      const v = snap(from + (value - from) * (1 - Math.pow(1 - i / n, 3)));
      // (a step at or past the near miss would spoil it: the near miss is the last step before the value)
      if ((value - v) * dir < unit * (miss ? 1.5 : 0.5) && i > 0) break;
      if (!out.length || out[out.length - 1].v !== v) out.push({ t: i / rate, v });
    }
    const end = n / rate;
    if (miss && snap(value - dir * unit) !== out[out.length - 1].v) out.push({ t: end, v: snap(value - dir * unit) });
    out.push({ t: end + (miss ? miss / 30 : 0), v: value });
    return out;
  };
  /** A figure revealed the way the gold reels reveal one: a plate wipes over its slot (o.plate: its colour, the film's
   *  --hot by default; false for none), the figure shows under it and steps on twos as the plate leaves (HF.steps: the
   *  near miss, then the value). The text is set from the beat's time every frame (a tween of the text would read
   *  "2.0" as 2); `el`'s first text is the digits (a unit span after them stays). Returns the steps' times in the beat
   *  (seconds): a tick each for the film's sound. o: { at (0.3), plate, decimals, sep (','), and HF.steps' } */
  HF.counter = (sel, value, o = {}) => {
    const el = one(sel), at = o.at ?? 0.3, d = o.decimals ?? 0, sep = o.sep ?? ',', steps = HF.steps(value, o);
    const covered = o.plate === false ? at : at + 0.12, t0 = covered + (o.plate === false ? 0 : 2 / 30);
    relative(el);
    const v = document.createElement('span'), first = [...el.childNodes].find((c) => c.nodeType === 3 && c.textContent.trim());
    if (first) first.replaceWith(v); else el.prepend(v);
    if (o.plate !== false) {
      const p = document.createElement('span');
      p.className = 'hf-count-plate';
      p.style.background = o.plate ?? 'var(--hot)';
      el.appendChild(p);
      T().fromTo(p, { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: 0.12, ease: 'expo.out', immediateRender: false }, at);
      T().to(p, { scaleX: 0, transformOrigin: '100% 50%', duration: 0.16, ease: 'expo.in' }, t0);
      T().set(p, { scaleX: 0 }, 0);
    }
    until(t0 + steps[steps.length - 1].t + 0.1);
    HF.every((t) => {
      v.style.visibility = t < covered ? 'hidden' : 'visible';
      let s = steps[0];
      for (const x of steps) if (x.t <= t - t0) s = x;
      v.textContent = fmt(s.v, d, sep);
    });
    return steps.map((s) => +(t0 + s.t).toFixed(3));
  };

  /** A product callout on a real capture, marked as its designers would: `img` (the capture as an <img>, its own px) is
   *  put under a camera that moves in the capture's pixel coordinates; at each stop the element's exact rect lands on
   *  (o.fx, o.fy) at zoom s, the rest dims (a spotlight), a crisp box is drawn on round the rect at its own corner radius
   *  (never turned) with corner ticks, a straight leader runs to a label that ghosts in, its note ghosting in after it; where a stop
   *  says click, a cursor glides on a smoothed path to the element first and clicks (a quiet ripple, 0.25 s). One
   *  element at a time: the box travels from stop to stop with the page.
   *  stops: [{ at, rect: [x, y, w, h] (capture px), r (its corner radius in px), s (zoom, 1), label, note, click }]
   *  o: { fx (FW / 2), fy (0.4 FH), dim (0.72), color (the box, leader and ripple: var(--fg)), side ('below' | 'above'),
   *  lead (150 px), cursorFrom ([x, y] capture px: where the cursor starts) } Returns { clicks: [times] } for the sound. */
  HF.callout = (imgSel, stops, o = {}) => {
    const img = one(imgSel), root = document.getElementById('root'), fx = o.fx ?? FW / 2, fy = o.fy ?? FH * 0.4, color = o.color ?? 'var(--fg)';
    const cam = document.createElement('div');
    cam.className = 'hf-callout-cam hf-bleed';
    img.replaceWith(cam);
    cam.appendChild(img);
    const layer = document.createElement('div');
    layer.className = 'hf-callout';
    layer.style.setProperty('--mark', color);
    layer.innerHTML = '<div class="spot"></div><svg class="box"><rect fill="none"/><path fill="none"/></svg><div class="lead"></div>'
      + '<svg class="cursor" width="30" height="40" viewBox="-2 -2 30 40"><circle class="ripple" cx="0" cy="0" r="1"/><path d="M0 0 L0 28 L7 21.5 L11.5 32 L16 30 L11.5 19.5 L21 19.5 Z"/></svg>';
    root.appendChild(layer);
    const [spot, box, lead, cursor] = [...layer.children], rr = box.firstChild, ticks = box.lastChild, ripple = cursor.firstChild;
    const labels = stops.map((st) => {
      const l = document.createElement('div');
      l.className = 'hf-callout-label';
      l.innerHTML = '<div class="t"></div><div class="m"></div>';
      l.firstChild.textContent = st.label || '';
      l.lastChild.textContent = st.note || '';
      layer.appendChild(l);
      return l;
    });
    const c0 = stops[0], st = { cx: c0.rect[0] + c0.rect[2] / 2, cy: c0.rect[1] + c0.rect[3] / 2, s: (c0.s ?? 1) * 0.92, x: c0.rect[0], y: c0.rect[1], w: c0.rect[2], h: c0.rect[3], r: c0.r ?? 0, a: 0, ring: 0, lead: 0 };
    const clicks = [], moveIn = 0.9;
    stops.forEach((s, i) => {
      const [x, y, w, h] = s.rect, at = s.at;
      T().to(st, { cx: x + w / 2, cy: y + h / 2, s: s.s ?? 1, duration: moveIn, ease: 'power3.inOut' }, at);
      if (i === 0) T().to(st, { a: 1, duration: 0.35, ease: 'power2.out' }, at + 0.75);
      else T().to(st, { lead: 0, duration: 0.18, ease: 'expo.in' }, at - 0.05);
      T().to(st, { x, y, w, h, r: s.r ?? 0, duration: i ? moveIn : 0.01, ease: 'power3.inOut' }, at);
      T().to(st, { ring: 1, duration: 0.38, ease: 'expo.out' }, at + 0.85);
      T().to(st, { lead: 1, duration: 0.3, ease: 'expo.out' }, at + 1.05);
      if (i) T().to(labels[i - 1], { opacity: 0, duration: 0.12 }, at - 0.05);
      if (s.label) HF.ghost(labels[i].firstChild, { at: at + 1.2, each: 0.06 });
      if (s.note) HF.ghost(labels[i].lastChild, { at: at + 1.3, each: 0.05 });
      if (s.click) clicks.push(+(at + 0.8).toFixed(3));
    });
    until(stops[stops.length - 1].at + 1.6);
    // the cursor: a hand's glide (a gentle arc, off its rest, most of the way early, a long settle) to each clicked element, landing 0.8 s into its stop
    const path = [];
    let from = o.cursorFrom ?? [stops[0].rect[0] + stops[0].rect[2] * 2, stops[0].rect[1] + stops[0].rect[3] * 3];
    stops.forEach((s) => { if (!s.click) return; const to = [s.rect[0] + s.rect[2] * 0.62, s.rect[1] + s.rect[3] * 0.6]; path.push({ t0: s.at + 0.2, t1: s.at + 0.8, from, to }); from = to; });
    const glide = HF.EASE.cam;
    const cursorAt = (t) => {
      let p = path.length ? path[0].from : null;
      for (const g of path) {
        if (t < g.t0) break;
        const k = glide(clamp01((t - g.t0) / (g.t1 - g.t0))), dx = g.to[0] - g.from[0], dy = g.to[1] - g.from[1];
        // (the arc bows 12% of the way to one side, as a hand's move does)
        const bow = 0.12 * 4 * k * (1 - k);
        p = [g.from[0] + dx * k - dy * bow, g.from[1] + dy * k + dx * bow];
      }
      return p;
    };
    const side = o.side === 'above' ? -1 : 1, len = o.lead ?? 150, pad = 12, tick = 10;
    HF.every((t) => {
      const sx = fx - st.cx * st.s, sy = fy - st.cy * st.s, toF = (x, y) => [sx + x * st.s, sy + y * st.s];
      cam.style.transform = `translate(${sx}px, ${sy}px) scale(${st.s})`;
      const [x, y] = toF(st.x, st.y), w = st.w * st.s + 2 * pad, h = st.h * st.s + 2 * pad, L = x - pad, Tp = y - pad;
      spot.style.cssText = `left:${L}px;top:${Tp}px;width:${w}px;height:${h}px;border-radius:${st.r * st.s + pad}px;box-shadow:0 0 0 4000px rgba(0,0,0,${((o.dim ?? 0.72) * st.a).toFixed(3)})`;
      box.style.cssText = `left:${L - tick}px;top:${Tp - tick}px`;
      box.setAttribute('width', w + 2 * tick);
      box.setAttribute('height', h + 2 * tick);
      Object.entries({ x: tick, y: tick, width: w, height: h, rx: st.r * st.s + pad }).forEach(([k, v]) => rr.setAttribute(k, v));
      const per = 2 * (w + h);
      rr.style.strokeDasharray = per;
      rr.style.strokeDashoffset = per * (1 - st.ring);
      const W2 = w + 2 * tick, H2 = h + 2 * tick, k = 18 * st.ring;
      ticks.setAttribute('d', st.ring > 0 ? `M0 ${k}V0H${k}M${W2 - k} 0H${W2}V${k}M${W2} ${H2 - k}V${H2}H${W2 - k}M${k} ${H2}H0V${H2 - k}` : '');
      const top = side > 0 ? Tp + h + tick + 8 : Tp - tick - 8 - len;
      lead.style.cssText = `left:${L}px;top:${top}px;height:${len}px;transform:scaleY(${st.lead});transform-origin:${side > 0 ? 'top' : 'bottom'} center`;
      labels.forEach((l) => { l.style.left = `${L}px`; l.style.top = side > 0 ? `${top + len + 20}px` : `${top - 20 - l.offsetHeight}px`; });
      const p = cursorAt(t);
      cursor.style.display = p ? 'block' : 'none';
      if (p) {
        const [cx, cy] = toF(p[0], p[1]), c = clicks.filter((ct) => t >= ct && t < ct + 0.3).pop(), k2 = c === undefined ? 1 : clamp01((t - c) / 0.25);
        cursor.style.transform = `translate(${cx - 2}px, ${cy - 2}px) scale(${c === undefined ? 1 : 0.88 + 0.12 * k2})`;
        ripple.setAttribute('r', c === undefined ? 0 : 4 + 26 * parseEase('power2.out')(k2));
        ripple.style.opacity = c === undefined ? 0 : (0.35 * (1 - k2)).toFixed(3);
      }
    });
    return { clicks };
  };

  /** The lockup the owner's typography gold sets (gold-glow-bar-type-stat-breakouts): a small line of words (`line`)
   *  over a key word or phrase locked under it with almost no leading (`key`, one line); the line's words ghost in one
   *  by one (HF.ghost), then a bar of light wipes in behind the key's lower half (mid x-height to past the baseline) in
   *  3-4 frames, and the key lands on it 3 frames later: rising ('reveal', the default), ghosting ('ghost') or decoding
   *  ('decode': only for a key that is really decoded or computed, a code or a model's output). The bar's colour is the situation's (o.bar: one sampled from the footage, the brand's, or the film's
   *  accent, var(--hot) by default), glowing in its own colour; the faces are the beat's (the gold's pair, a light
   *  condensed serif under a plain grotesk, is one pairing among many). o: { at (0.3), each (0.12), bar, key }
   *  Returns the time the key lands. */
  HF.lockup = (lineSel, keySel, o = {}) => {
    const K = one(keySel), at = o.at ?? 0.3, each = o.each ?? 0.12, n = lineSel ? HF.ghost(lineSel, { at, each }).length : 0;
    const barAt = at + n * each + 0.04, keyAt = barAt + 0.1, how = o.key ?? 'reveal';
    if (how === 'decode') HF.decode(K, { at: keyAt, per: 0.026 });
    else if (how === 'ghost') HF.ghost(K, { at: keyAt, each: 0.08 });
    else HF.reveal(K, { at: keyAt, dur: 0.7 });
    relative(K);
    K.style.isolation = 'isolate';
    const bar = document.createElement('span');
    bar.className = 'hf-lock-bar';
    bar.style.setProperty('--bar', o.bar ?? 'var(--hot)');
    K.prepend(bar);
    T().set(bar, { scaleX: 0 }, 0);
    T().to(bar, { scaleX: 1, duration: 0.12, ease: 'expo.out' }, barAt);
    return keyAt;
  };

  /** The close lockup (TYP-10), the film's last frame as a studio designs it, the engine's closeLockup in HTML: an editorial block
   *  on the safe area's left edge in the beat's own faces and palette, the close's line large and the brand's signature and
   *  footer small (scale contrast), the film's motif carried in, a build on the music's last hit, a button, and the seam.
   *  `root` is the close's container; its children are the parts that exist, each marked by its class: .hf-close-motif (the
   *  film's recurring object or ground, a picture: it converges from t0 and lands on the hit, cropped by the frame, its inner
   *  edge fading into the ground), .hf-close-symbol (the brand's mark: it pops on the hit), .hf-close-word (the wordmark: a
   *  logo picture, or the name as text; it fades in),.hf-close-tag (the close's line, set large, rising through its mask; its stressed word in a .hf-close-key span, set in the accent), .hf-close-foot (its .hf-close-addr
   *  left and .hf-close-cta right, in the accent, under a rule that draws on the hit; it lands a beat later). An accent full
   *  stop after the line pops on `button`, its own sound. Nothing else belongs on the close, and the film's last ground keeps
   *  moving under it. o: { t0 (the motif starts, 0.2), hit (the music's last hit, default the first beat 0.5 s after t0, else
   *  t0 + 0.7), beats (film times: the footer lands on the next one after the hit), button (default 1.4 s after the footer),
   *  end (the film's end: everything leaves in its last 0.45 s, back to the ground frame 0 follows), inset }. Returns the hit. */
  HF.closeLockup = (rootSel, o = {}) => {
    const root = one(rootSel), t0 = o.t0 ?? 0.2, beats = (o.beats || []).filter(Number.isFinite).sort((a, b) => a - b);
    const hit = o.hit ?? beats.find((b) => b >= t0 + 0.5) ?? t0 + 0.7, footAt = beats.find((b) => b >= hit + 0.3) ?? hit + 0.45;
    const seam = o.end === undefined ? null : o.end - 1 / 30 - 0.45, button = o.button ?? footAt + 1;
    const part = (c) => root.querySelector('.hf-close-' + c);
    const wide = FW > FH, L = Math.max(SAFE.x0, FW * (o.inset ?? 0)), R = Math.min(SAFE.x1, FW * (1 - (o.inset ?? 0)));
    const room = wide ? (R - L) * 0.5 : R - L;
    Object.assign(root.style, { position: 'absolute', inset: 0 });
    const block = document.createElement('div');
    // (the lockup lays itself out inside the safe area: HF.done's word fitting leaves it as it is)
    block.className = 'hf-bleed';
    // (tall: the upper part of the safe area, inside the grid's 3:4 crop; wide: the left half, centred)
    Object.assign(block.style, { position: 'absolute', left: `${L}px`, width: `${room}px`, top: wide ? '50%' : `${SAFE.y0 + (SAFE.y1 - SAFE.y0) * 0.16}px`, transform: wide ? 'translateY(-50%)' : 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left' });
    const motif = part('motif'), sym = part('symbol'), word = part('word'), tag = part('tag'), foot = part('foot');
    if (sym || word) {
      const row = document.createElement('div');
      Object.assign(row.style, { display: 'flex', alignItems: 'center', gap: '0.45em', fontSize: `${(wide ? 13 : 16) * FW / 390}px`, marginBottom: `${(wide ? 10 : 16) * FW / 390}px` });
      if (sym) { Object.assign(sym.style, { height: '1.2em', width: 'auto' }); row.append(sym); }
      if (word) row.append(word);
      block.append(row);
    }
    if (tag) {
      Object.assign(tag.style, { fontSize: `${(wide ? 26 : 50) * FW / 390}px`, lineHeight: 1.02, maxWidth: `${room}px` });
      tag.querySelectorAll('.hf-close-key').forEach((k) => { k.style.color = 'var(--accent)'; });
      const dot = document.createElement('span');
      Object.assign(dot.style, { display: 'inline-block', width: '0.17em', height: '0.17em', marginLeft: '0.08em', background: 'var(--accent)', transform: 'scale(0)' });
      if (!/[.!?]\s*$/.test(tag.textContent)) {
        // (the stop rides on the line's last word: a nowrap span round its last letters, so it never wraps alone)
        const walk = document.createTreeWalker(tag, NodeFilter.SHOW_TEXT);
        let last = null;
        for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.textContent.trim()) last = n;
        const end = document.createElement('span');
        end.style.whiteSpace = 'nowrap';
        const txt = last.textContent.replace(/\s+$/, ''), cut = Math.max(0, txt.length - 2);
        last.textContent = txt.slice(0, cut);
        end.append(txt.slice(cut), dot);
        last.after(end);
        T().to(dot, { scale: 1, duration: 0.24, ease: 'back.out(2.2)' }, button);
      }
      block.append(tag);
    }
    if (foot) {
      Object.assign(foot.style, { width: '100%', display: 'flex', justifyContent: 'space-between', marginTop: '0.9em', paddingTop: '0.6em', fontSize: `${14 * FW / 390}px`, position: 'relative' });
      const rule = document.createElement('span');
      Object.assign(rule.style, { position: 'absolute', left: 0, top: 0, width: '100%', height: '1px', background: 'color-mix(in srgb, currentColor 45%, transparent)', transformOrigin: 'left', transform: 'scaleX(0)' });
      foot.prepend(rule);
      const cta = foot.querySelector('.hf-close-cta');
      if (cta) { cta.style.color = 'var(--accent)'; cta.textContent = `${cta.textContent.trim()} →`; }
      T().to(rule, { scaleX: 1, duration: 0.5, ease: 'power3.inOut' }, hit);
      T().fromTo([...foot.children].filter((c) => c !== rule), { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power3.out' }, footAt);
      block.append(foot);
    }
    root.append(block);
    if (motif) {
      // the film carried in: the lower part of a tall frame, the right half of a wide one, bleeding off its edges
      Object.assign(motif.style, wide ? { position: 'absolute', left: `${L + room}px`, top: 0, width: `${FW - L - room}px`, height: `${FH}px`, objectFit: 'cover', maskImage: 'linear-gradient(90deg, transparent, #000 35%)' }
        : { position: 'absolute', left: 0, top: `${SAFE.y0 + (SAFE.y1 - SAFE.y0) * 0.62}px`, width: `${FW}px`, height: `${FH - SAFE.y0 - (SAFE.y1 - SAFE.y0) * 0.62}px`, objectFit: 'cover', objectPosition: '50% 35%', maskImage: 'linear-gradient(180deg, transparent, #000 30%)' });
      root.prepend(motif);
      T().fromTo(motif, { scale: 1.2, opacity: 0 }, { scale: 1, opacity: 1, duration: Math.max(0.1, hit - t0), ease: 'power3.inOut' }, t0);
      T().to(motif, { scale: 1.02, duration: 4, ease: 'none' }, hit);
    }
    if (sym) T().fromTo(sym, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(1.8)' }, hit);
    if (word) T().fromTo(word, { opacity: 0 }, { opacity: 1, duration: 0.3 }, hit + 0.08);
    if (tag) {
      // (the line rises through its own mask as one block, so its key word's span and the button keep their own styles)
      const inner = document.createElement('span');
      inner.style.display = 'inline-block';
      inner.append(...tag.childNodes);
      tag.append(inner);
      tag.style.clipPath = 'inset(-0.12em -0.6em -0.25em -0.6em)';
      T().fromTo(inner, { yPercent: 110 }, { yPercent: 0, duration: 0.75, ease: 'expo.out' }, hit + 0.06);
      if (seam !== null) T().to(inner, { yPercent: -110, duration: 0.45, ease: 'expo.in' }, seam);
    }
    if (seam !== null) T().to([block, motif].filter(Boolean), { opacity: 0, y: -24, duration: 0.45, ease: 'expo.in' }, seam);
    return hit;
  };

  // ---- The launch grammar (HyperFrames' blueprints logo-assemble-lockup, prompt-type-submit-generate, panel-edit-live-sync and
  // zoom-out-workspace-reveal, with the typing, the mark that opens into the product and the pointer of claude-launchvideo's
  // Act2Mark, Act3Prompt and Cursor, MIT, Copyright (c) 2026 Leonxlnx). Each is a pure function of the beat's time. The product
  // under them is a page's own (its DOM snapshot, dom/<id>/) or a real capture; they put the motion on it, never a UI of their own.
  const roundPath = (x, y, w, h, r) => {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
  };

  /** The mark becomes the product: each piece of a mark (a block in the brand's colour) grows into a region of the product's
   *  screen and opens it like a window, the pieces joining as they land (the tall block becomes the sidebar, the square the
   *  main pane). `product` is the whole screen at page px (an element at left 0, top 0, the page's size), shown only through
   *  the pieces, so it is never drawn twice. pieces: [{ el, from: [x, y, w, h], to: [x, y, w, h], r: [from, to] }] in page px.
   *  o: { at (0.4), dur (1.1), stagger (0.07), ease ('expo.inOut') }. Returns the time the last piece lands. */
  HF.becomes = (productSel, pieces, o = {}) => {
    const prod = one(productSel), at = o.at ?? 0.4, dur = o.dur ?? 1.1, gap = o.stagger ?? 0.07, show = { k: 0 };
    const st = pieces.map((p, i) => {
      const s = { x: p.from[0], y: p.from[1], w: p.from[2], h: p.from[3], r: p.r?.[0] ?? 0 };
      T().to(s, { x: p.to[0], y: p.to[1], w: p.to[2], h: p.to[3], r: p.r?.[1] ?? 0, duration: dur, ease: o.ease ?? 'expo.inOut' }, at + i * gap);
      return { el: one(p.el), s };
    });
    const end = at + dur + gap * (pieces.length - 1);
    T().to(show, { k: 1, duration: dur * 0.5, ease: 'power2.out' }, at + dur * 0.45);
    until(end);
    HF.every(() => {
      for (const { el, s } of st) Object.assign(el.style, { left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px`, borderRadius: `${Math.min(s.r, s.w / 2, s.h / 2)}px` });
      // (one px over on every side, so two pieces that meet leave no hairline between them)
      prod.style.clipPath = `path('${st.map(({ s }) => roundPath(s.x - 1, s.y - 1, s.w + 2, s.h + 2, s.r)).join('')}')`;
      prod.style.opacity = show.k;
    });
    return end;
  };

  /** Characters typed into a field, behind a caret: seeded keystroke rhythm (quicker on a space, a breath after a full stop),
   *  the newest letters in the accent relaxing to the field's ink, a [word] in brackets becoming a chip as it is typed, the
   *  caret blinking on through the hold. `el` holds the typed text; a `placeholder` element hides at the first key. o.then:
   *  a small typed setup paying off: the caret held o.hold (0.4 s, 12 frames), then a hard cut to that element (the big
   *  word, hidden until then), which settles from o.settle (1.15) to its size over 0.67 s.
   *  o: { at, dur (0.055 s a character), placeholder, caret (true), then, hold, settle }. Returns { end, when, cut } (when[i]:
   *  the time character i lands; cut, with then). */
  HF.type = (sel, text, o = {}) => {
    const el = one(sel), at = o.at ?? 0, ph = o.placeholder ? one(o.placeholder) : null;
    const segs = [];
    text.replace(/\[([^\]]+)\]|([^[]+)/g, (m, c, p) => { segs.push({ chip: c !== undefined, t: c ?? p }); return m; });
    const chars = segs.flatMap((s, si) => [...s.t].map((ch) => ({ ch, si })));
    const dur = o.dur ?? Math.max(0.8, chars.length * 0.055);
    const w = chars.map((c, i) => (0.75 + rand(i, 7) * 0.6) * (c.ch === ' ' ? 0.7 : 1) + (chars[i - 1]?.ch === '.' ? 2.2 : 0));
    const sum = w.reduce((a, b) => a + b, 0);
    let acc = 0;
    const when = w.map((x) => at + ((acc += x) / sum) * dur);
    const end = at + dur;
    until(end + 0.3);
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    HF.every((t) => {
      const n = when.filter((x) => x <= t).length;
      let i = 0, html = '';
      segs.forEach((s) => {
        const have = Math.max(0, Math.min(s.t.length, n - i));
        let part = '';
        for (let c = 0; c < have; c++) {
          const age = (t - when[i + c]) / 0.18;
          part += age < 1 ? `<span style="color:color-mix(in srgb, var(--hot) ${Math.round(100 * (1 - age))}%, currentColor)">${esc(s.t[c])}</span>` : esc(s.t[c]);
        }
        html += s.chip && have ? `<b class="hf-chip">${part}</b>` : part;
        i += s.t.length;
      });
      const blink = Math.floor((t - at) * 2.2) % 2 === 0 || t < end;
      el.innerHTML = html + (o.caret !== false && t >= at - 0.4 && blink ? '<i class="hf-caret"></i>' : '');
      if (ph) ph.style.opacity = n ? 0 : 1;
    });
    if (!o.then) return { end, when };
    // (the gold's small typed line, the caret held 12 frames, then a hard cut to the big word, which settles)
    const big = one(o.then), cut = end + (o.hold ?? 0.4);
    T().set(big, { autoAlpha: 0 }, 0).set(el, { autoAlpha: 0 }, cut).set(big, { autoAlpha: 1 }, cut);
    T().fromTo(big, { scale: o.settle ?? 1.15 }, { scale: 1, duration: 0.67, ease: HF.EASE.enter, immediateRender: false }, cut);
    until(cut + 0.67);
    return { end, when, cut };
  };

  /** A control pressed: it dips and springs back. o: { at, dip (0.88) }. Returns the time it has settled. */
  HF.press = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0;
    T().to(el, { scale: o.dip ?? 0.88, duration: 0.09, ease: 'power2.in' }, at).to(el, { scale: 1, duration: 0.4, ease: 'back.out(3)' }, at + 0.09);
    return at + 0.5;
  };

  /** What the machine says while it works: phrases cross-dissolve in one place, a light sweeping each (Thinking, Planning, Writing).
   *  o: { at, each (0.9), out (a time to fade the last away) }. Returns the time the last phrase lands. */
  HF.theater = (sel, phrases, o = {}) => {
    const box = one(sel), at = o.at ?? 0, each = o.each ?? 0.9;
    box.style.display = 'grid';
    const els = phrases.map((p) => { const s = document.createElement('span'); s.textContent = p; s.className = 'hf-shimmer'; s.style.gridArea = '1 / 1'; box.appendChild(s); return s; });
    until(at + each * phrases.length);
    HF.every((t) => {
      els.forEach((s, i) => {
        const a = at + i * each, p = clamp01((t - a) / each), inK = clamp01((t - a) / 0.18);
        const outK = i < els.length - 1 ? clamp01((t - (a + each - 0.18)) / 0.18) : o.out ? clamp01((t - o.out) / 0.2) : 0;
        s.style.opacity = (inK * (1 - outK)).toFixed(3);
        s.style.transform = `translateY(${(6 * (1 - inK) - 6 * outK).toFixed(2)}px)`;
        s.style.filter = `blur(${(3 * (1 - inK) + 3 * outK).toFixed(2)}px)`;
        s.style.backgroundPosition = `${(100 - 100 * p).toFixed(1)}% 0`;
      });
    });
    return at + each * (phrases.length - 1);
  };

  /** An answer that arrives block by block: the children of `sel` appear one after another, each rising in with a small spring and
   *  pushing the rest down; with `follow` the box scrolls to keep the newest in view. o: { at, each (0.5), rise (22), follow }.
   *  Returns the time the last one lands. */
  HF.stream = (sel, o = {}) => {
    const box = one(sel), kids = [...box.children], at = o.at ?? 0, each = o.each ?? 0.5, rise = o.rise ?? 22, bump = parseEase('back.out(2)');
    let inner = box;
    if (o.follow) { inner = document.createElement('div'); inner.append(...kids); box.append(inner); box.style.overflow = 'hidden'; }
    until(at + each * kids.length);
    HF.every((t) => {
      kids.forEach((k, i) => {
        const p = clamp01((t - (at + i * each)) / 0.45);
        k.style.display = t >= at + i * each ? '' : 'none';
        k.style.opacity = clamp01(p * 2).toFixed(3);
        k.style.transform = `translateY(${(rise * (1 - bump(p))).toFixed(2)}px)`;
      });
      if (o.follow) inner.style.transform = `translateY(${Math.min(0, box.clientHeight - inner.offsetHeight - 8)}px)`;
    });
    return at + each * (kids.length - 1);
  };

  /** A pointer that glides between places on a gentle arc, pressing where `click` is set (a ripple). path: [{ at, to: [x, y], dur (0.7), click, drag }]
   *  in page px (the first stop only places it; a `drag` stop goes straight). o: { color }. Returns the times of the clicks. */
  HF.pointer = (path, o = {}) => {
    const root = document.getElementById('root'), cur = document.createElement('div'), ease = HF.EASE.cam, out = parseEase('power2.out');
    cur.className = 'hf-pointer hf-bleed';
    cur.innerHTML = '<svg width="34" height="44" viewBox="-6 -6 40 50"><circle class="ripple" cx="0" cy="0" r="1"/><path d="M0 0 L0 28 L7 21.5 L11.5 32 L16 30 L11.5 19.5 L21 19.5 Z"/></svg>';
    if (o.color) cur.style.setProperty('--ring', o.color);
    root.appendChild(cur);
    const ripple = cur.querySelector('.ripple'), clicks = [];
    path.forEach((s) => { if (s.click) clicks.push(+(s.at + (s.dur ?? 0.7)).toFixed(3)); });
    const last = path[path.length - 1];
    until(last.at + (last.dur ?? 0.7) + 0.4);
    HF.every((t) => {
      let p = path[0].to;
      for (let i = 1; i < path.length; i++) {
        const s = path[i];
        if (t < s.at) break;
        const k = ease(clamp01((t - s.at) / (s.dur ?? 0.7))), a = path[i - 1].to, dx = s.to[0] - a[0], dy = s.to[1] - a[1], bow = s.drag ? 0 : 0.1 * 4 * k * (1 - k);
        p = [a[0] + dx * k - dy * bow, a[1] + dy * k + dx * bow];
      }
      const c = clicks.filter((ct) => t >= ct && t < ct + 0.3).pop(), k2 = c === undefined ? 1 : clamp01((t - c) / 0.25);
      cur.style.opacity = t >= path[0].at ? 1 : 0;
      cur.style.transform = `translate(${p[0]}px, ${p[1]}px) scale(${c === undefined ? 1 : 0.88 + 0.12 * k2})`;
      ripple.setAttribute('r', c === undefined ? 0 : 4 + 26 * out(k2));
      ripple.style.opacity = c === undefined ? 0 : (0.4 * (1 - k2)).toFixed(3);
    });
    return clicks;
  };

  /** A number field scrubbed while the surface it is bound to answers in the same frame (panel-edit-live-sync). `field` shows the
   *  value; `steps` [{ at, dur (0.8), to, ease (HF.EASE.cam) }] move it from `from` through each `to`; `drive(v, t)` is called every frame with
   *  the value, and is where the bound surface is set (a rotation, a margin, a size): one gesture, two surfaces, one beat.
   *  o: { from (0), unit, decimals (0), drive }. Returns the value as a function of time. */
  HF.scrub = (fieldSel, steps, o = {}) => {
    const f = one(fieldSel), unit = o.unit ?? '', d = o.decimals ?? 0;
    const valueAt = (t) => {
      let v = o.from ?? 0;
      for (const s of steps) { const k = parseEase(s.ease ?? HF.EASE.cam)(clamp01((t - s.at) / (s.dur ?? 0.8))); if (k <= 0) break; v += (s.to - v) * k; if (k < 1) break; }
      return v;
    };
    const last = steps[steps.length - 1];
    until(last.at + (last.dur ?? 0.8) + 0.3);
    HF.every((t) => { const v = valueAt(t); f.textContent = (v < -0.5 * Math.pow(10, -d) ? '−' : '') + Math.abs(v).toFixed(d) + unit; if (o.drive) o.drive(v, t); });
    return valueAt;
  };

  /** An element going soft without Chromium's stepped blur ramp (claude-launchvideo's RackFocus, MIT): `el` is held sharp and a copy of it, blurred
   *  by a constant `blur`, is cross-faded over it, so the defocus is smooth at every frame; the copy shows only while it
   *  is visible (an element that fills the frame blurs its own edge to transparent: make it larger than the frame, inset -40px, when it
   *  should defocus out to the frame's edge). The copy is a clone made now (it keeps the
   *  ids and classes, so the page's rules style it): build the element fully first (its text and its pictures); `el`'s transform and opacity are followed
   *  by the copy, its visibility is the kit's. o: { at (0), dur (0.8), to (1: 0 sharp, 1 fully
   *  defocused), from (0), blur (px at 1: 18), ease (HF.EASE.move) }. Returns the time it is done. */
  HF.defocus = (sel, o = {}) => {
    const el = one(sel), at = o.at ?? 0, dur = o.dur ?? 0.8, from = o.from ?? 0, to = o.to ?? 1, blur = o.blur ?? 18, ez = parseEase(o.ease ?? HF.EASE.move);
    const copy = el.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    copy.style.filter = `blur(${blur}px)`;
    copy.style.pointerEvents = 'none';
    el.after(copy);
    until(at + dur);
    HF.every((t) => {
      const k = from + (to - from) * ez(clamp01((t - at) / dur));
      el.style.visibility = k < 0.999 ? '' : 'hidden';
      copy.style.display = k > 0.001 ? '' : 'none';
      copy.style.transform = el.style.transform;
      copy.style.opacity = (Math.min(1, k * 1.8) * (el.style.opacity === '' ? 1 : +el.style.opacity)).toFixed(3);
    });
    return at + dur;
  };

  /** One decelerating zoom-out that reveals the close-up was a corner of a whole (zoom-out-workspace-reveal). `world` is the
   *  whole, laid out at its final size from frame 0; the camera starts filling the frame with `detail` [x, y, w, h] (world px),
   *  holds there (drifting `drift` px a second, if given) and at `at` pulls back over `dur` to the whole in frame, then locks.
   *  The camera only ever moves outward: an `end` closer than the detail is refused. o: { at (1.5), dur (0.9), ease ('expo.out'),
   *  drift: [dx, dy], end: the scale at the end (the world fitted to the frame), center: [x, y] the world point the end is centred on }.
   *  Returns the lock time. */
  HF.pullBack = (worldSel, detail, o = {}) => {
    const w = one(worldSel), W = [w.offsetWidth, w.offsetHeight], at = o.at ?? 1.5, dur = o.dur ?? 0.9, ez = parseEase(o.ease ?? 'expo.out');
    const s0 = Math.max(FW / detail[2], FH / detail[3]), s1 = o.end ?? Math.min(FW / W[0], FH / W[1]);
    if (s1 > s0) throw new Error('HF.pullBack: the camera only moves outward (the end frame is closer than the detail)');
    const c0 = [detail[0] + detail[2] / 2, detail[1] + detail[3] / 2], c1 = o.center ?? [W[0] / 2, W[1] / 2], dr = o.drift ?? [0, 0];
    w.style.transformOrigin = '0 0';
    w.classList.add('hf-bleed');
    until(at + dur + 0.2);
    HF.every((t) => {
      const p = ez(clamp01((t - at) / dur)), s = Math.exp(Math.log(s0) + (Math.log(s1) - Math.log(s0)) * p), h = Math.min(t, at);
      const cx = c0[0] + dr[0] * h + (c1[0] - c0[0] - dr[0] * at) * p, cy = c0[1] + dr[1] * h + (c1[1] - c0[1] - dr[1] * at) * p;
      w.style.transform = `translate(${FW / 2 - cx * s}px, ${FH / 2 - cy * s}px) scale(${s})`;
    });
    return at + dur;
  };

  /** A layer `z` px behind the focal plane (negative: in front of it) as the camera at { x, y, z } (px; z toward the
   *  picture) sees it from `lens` px before that plane: { s, x, y }, its scale and shift about the frame's centre. A layer
   *  is laid out as the camera at rest sees it (the farther, the larger it stands in the world), so at rest each is where
   *  it was put, and the nearer a layer the farther it travels. Pure. */
  HF.depthAt = (z, cam, lens = 2000) => {
    const d = lens + z - (cam.z || 0);
    if (!(d > 0)) throw new Error(`HF.depth: the camera passed the layer at z ${z}`);
    return { s: (lens + z) / d, x: (-(cam.x || 0) * lens) / d, y: (-(cam.y || 0) * lens) / d };
  };

  /** The least zoom (>= 1) of the whole picture that keeps every box ({ x0, y0, x1, y1 } in frame px, z its depth) covering
   *  the frame from every camera in `cams`: the edges a pan or a push would bare stay out, the layers registered. Pure. */
  HF.depthCover = (boxes, cams, lens = 2000) => {
    let k = 1;
    for (const b of boxes) for (const c of cams) {
      const p = HF.depthAt(b.z, c, lens), h = [FW / 2, FH / 2];
      for (const [e, sh, lim] of [[b.x0 - h[0], p.x, -h[0]], [b.x1 - h[0], p.x, h[0]], [b.y0 - h[1], p.y, -h[1]], [b.y1 - h[1], p.y, h[1]]]) {
        const at = e * p.s + sh;
        if (Math.sign(at) === Math.sign(lim)) k = Math.max(k, lim / at);
      }
    }
    return k;
  };

  /** A camera moving through flat layers at their depths (2.5D): each child of `stage` (a box filling the frame) with
   *  data-z, px behind the focal plane (0 by default: on it; negative: in front), drawn every frame as the camera on
   *  `keys` [{ t, x, y, z }] (beat seconds; px, z toward the picture) sees it (HF.depthAt): near layers travel farther
   *  than far ones, so a pan finds a place where a flat picture only slides. The keys are passed at speed, eased only off
   *  the first and onto the last (o.ease, HF.EASE.cam). The backmost layer covering the frame at rest covers it all the
   *  way: the whole picture takes the least zoom that keeps its edges out (HF.depthCover). One photo: its lift gate plate
   *  (.plate.png) far, its cut (.cut.png) on the plane, both at the photo's box, words between; the plate's hole is a
   *  smooth fill, so the cut's travel over it stays small. Each frame sets a layer's own transform: its own move goes on
   *  an element inside it. o: { lens (2000 px), ease }. Returns the stage. */
  HF.depth = (stageSel, keys, o = {}) => {
    const st = one(stageSel), lens = o.lens ?? 2000, ez = parseEase(o.ease ?? HF.EASE.cam), ks = [...keys].sort((a, b) => a.t - b.t);
    if (!ks.length) throw new Error('HF.depth: the camera needs a key');
    const t0 = ks[0].t, t1 = ks[ks.length - 1].t, lerp = (a, b, u) => (a || 0) + ((b || 0) - (a || 0)) * u;
    const camAt = (t) => {
      if (t1 === t0) return ks[ks.length - 1];
      const tau = t0 + (t1 - t0) * ez(clamp01((t - t0) / (t1 - t0)));
      let i = 0;
      while (i < ks.length - 2 && tau > ks[i + 1].t) i++;
      const a = ks[i], b = ks[i + 1], u = clamp01((tau - a.t) / (b.t - a.t || 1));
      return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u) };
    };
    const layers = [...st.children].map((el) => ({ el, z: +el.dataset.z || 0, x0: el.offsetLeft, y0: el.offsetTop, x1: el.offsetLeft + el.offsetWidth, y1: el.offsetTop + el.offsetHeight }));
    // (only the backmost full-frame layer must cover: a nearer one, a lifted cut, is clear round its subject)
    const full = layers.filter((l) => l.x0 <= 0 && l.y0 <= 0 && l.x1 >= FW && l.y1 >= FH), back = Math.max(...full.map((l) => l.z));
    const k = HF.depthCover(full.filter((l) => l.z === back), Array.from({ length: 41 }, (_, i) => camAt(t0 + ((t1 - t0) * i) / 40)), lens);
    for (const l of layers) l.el.style.transformOrigin = `${FW / 2 - l.x0}px ${FH / 2 - l.y0}px`;
    until(t1);
    HF.every((t) => {
      const c = camAt(t);
      for (const l of layers) { const p = HF.depthAt(l.z, c, lens); l.el.style.transform = `translate(${p.x * k}px, ${p.y * k}px) scale(${p.s * k})`; }
    });
    return st;
  };

  // ---- The film's look (the header's THE FILM'S LOOK): a beat of the film's timeline, its shots on the film's grounds, a post
  // or a page staged by rack focus, the marker, the sound cues; HF.done adds the captions and the cue list.
  const film = { beat: null, T: 0, words: [], shots: [], cues: [], marks: 0 };
  const CUE_KINDS = ['whoosh', 'impact', 'tick', 'thump', 'pen', 'shutter'];
  const said = (w) => String(w).replace(/[^\w']/g, '').toLowerCase();

  /** A beat of the film: beat `id` of the timeline (window.FILMDATA from shared/data.js, or o.timeline), its timeline at the
   *  beat's exact length (#root's data-duration must say it), its spoken words in beat seconds (HF.words). Returns { tl, T, words }. */
  HF.film = (id, o = {}) => {
    const D = o.timeline || window.FILMDATA;
    if (!D) throw new Error('HF.film: no window.FILMDATA: load <script src="shared/data.js"> (node run.js film bake writes it) before the kit');
    const b = (D.beats || []).find((x) => String(x.id).toLowerCase() === String(id).toLowerCase());
    if (!b) throw new Error(`HF.film: no beat "${id}" in the timeline (it has ${(D.beats || []).map((x) => x.id).join(', ') || 'none'})`);
    const fps = D.fps || 30, T0 = +(b.frames / fps).toFixed(4);
    const d = Number(document.querySelector('[data-composition-id="main"]')?.getAttribute('data-duration'));
    if (!(Math.abs(d - T0) <= 0.5 / fps)) throw new Error(`HF.film: #root's data-duration is ${d}; beat ${id} is ${T0} s (${b.frames} frames at ${fps} fps): set data-duration="${T0}"`);
    HF.timeline(T0);
    Object.assign(film, { beat: b, T: T0, words: (D.words || []).filter((w) => w.start >= b.start - 0.05 && w.start < b.end - 0.03)
      .map((w) => ({ w: w.w, a: Math.max(0, +(w.start - b.start).toFixed(3)), b: +(w.end - b.start).toFixed(3), line: w.line, cap: w.cap, key: w.key })) });
    HF.words = film.words;
    return { tl: HF.tl, T: T0, words: film.words };
  };

  /** A captured post (window.FILMDATA.posts[key]: its own card's markup, its CSS scoped to it) as an element, at `o.w` px
   *  wide (its text rewraps) and `o.zoom` times its size, for HF.rack's `el`. */
  HF.post = (key, o = {}) => {
    const p = (window.FILMDATA && window.FILMDATA.posts || {})[key];
    if (!p) throw new Error(`HF.post: no post "${key}" (node run.js film bake: ${Object.keys(window.FILMDATA && window.FILMDATA.posts || {}).join(', ') || 'none baked'})`);
    if (!document.getElementById('css-' + key)) { const st = document.createElement('style'); st.id = 'css-' + key; st.textContent = p.css; document.head.appendChild(st); }
    const el = document.createElement('div');
    el.className = 'post-' + key;
    el.innerHTML = p.html;
    // (its captured boxes keep their captured widths: the card takes the width, and nothing in it is wider)
    if (o.w) { el.style.width = o.w + 'px'; const st = document.getElementById('w-' + key) || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'w-' + key })); st.textContent = `.post-${key} > *{width:${o.w}px !important}.post-${key} > * *{max-width:${o.w - 32}px}`; }
    if (o.zoom) el.style.zoom = o.zoom;   // zoom, not a transform: the card's box grows with it, so its words reflow at size
    return el;
  };

  /** The beat-local start of the n-th (0-based) spoken `word`: every change is timed from it. */
  HF.at = (word, n = 0) => {
    const hits = film.words.filter((w) => said(w.w) === said(word));
    if (!hits[n]) throw new Error(`HF.at: "${word}" #${n} is not spoken in beat ${film.beat ? film.beat.id : '(no HF.film)'}`);
    return hits[n].a;
  };

  /** A sound cue at t (beat seconds) of a factory sfx kind (whoosh, impact, tick, thump, pen, shutter), for the film's sound:
   *  HF.done puts the beat's cues on window.__cues as [{ t, kind, beat, label, ...extra }]. */
  HF.cue = (t, kind, label, extra = {}) => {
    if (!CUE_KINDS.includes(kind)) throw new Error(`HF.cue: "${kind}" is no sound kind (${CUE_KINDS.join(', ')})`);
    film.cues.push({ t: +(+t).toFixed(3), kind, beat: film.beat ? film.beat.id : null, label: String(label), ...extra });
  };

  // A film role as the tone class that wears it: 'ground' the home tone (dark or light, as --ground is), 'page' the other.
  const TONES = ['ink', 'paper', 'deep', 'accent'];
  const toneOf = (g = 'ground') => {
    if (TONES.includes(g)) return g;
    if (g !== 'ground' && g !== 'page') throw new Error(`a shot's ground is ground, page or deep (or a tone: ${TONES.join(', ')}), not "${g}"`);
    const [r, gr, b] = rgbOf('var(--ground)', document.getElementById('root') || document.body), lightHome = 0.2126 * r + 0.7152 * gr + 0.0722 * b > 128;
    return (g === 'ground') === lightHome ? 'paper' : 'ink';
  };

  /** A shot: `el` shown from a to b (beat seconds) on a film ground (o.ground 'ground' | 'page' | 'deep', or a tone); o.cap false
   *  keeps the captions off it (lifted words or type are the caption there). */
  HF.shot = (sel, a, b, o = {}) => {
    const el = one(sel), tone = toneOf(o.ground);
    el.classList.add('hf-shot', tone);
    T().set(el, { visibility: 'visible' }, a);
    if (b < (film.T || HF.seconds) - 1e-3) T().set(el, { visibility: 'hidden' }, b);
    film.shots.push({ a, b, tone, cap: o.cap !== false });
    return el;
  };

  // the marker: once a beat, on a real page's own words (a rack's, or an element marked data-page), while they are said
  const oneMark = (what) => { if (film.marks++) throw new Error(`${what}: the marker is laid once a beat at most`); };
  const wipe = (s, a, b) => T().fromTo(s, { backgroundSize: '0% 78%' }, { backgroundSize: '100% 78%', duration: Math.max(4 / 30, b - a), ease: 'none' }, a);
  /** The marker: a pale tint wiped under a real page's own words from a to b while the voice says them (in a rack, or an element
   *  marked data-page), at most once a beat, never on the film's own type. Returns the span. */
  HF.mark = (sel, a, b) => {
    const s = one(sel);
    if (!s.closest('.hf-rk, [data-page]')) throw new Error("HF.mark: a marker goes only on a real page's own words (in a rack, or in an element marked data-page), never on the film's own type");
    const own = new Set(s.textContent.split(/\s+/).map(said).filter(Boolean));
    if (film.words.length && !film.words.some((w) => own.has(said(w.w)) && w.b >= a - 0.3 && w.a <= b + 0.3)) throw new Error(`HF.mark: "${s.textContent.slice(0, 40)}" is not said between ${a} and ${b} s: mark words while the voice says them`);
    oneMark('HF.mark');
    s.classList.add('hf-mk');
    wipe(s, a, b);
    HF.cue(a, 'pen', 'marker: ' + s.textContent.slice(0, 60), { seconds: +(b - a).toFixed(2) });
    return s;
  };

  // A phrase of a page's own text wrapped in a span (one run of text, as the page has it), or a throw naming it.
  const wrapPhrase = (host, phrase) => {
    const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      const i = n.data.indexOf(phrase);
      if (i < 0) continue;
      const mid = n.splitText(i);
      mid.splitText(phrase.length);
      const s = document.createElement('span');
      s.className = 'hf-mk';
      mid.parentNode.replaceChild(s, mid);
      s.appendChild(mid);
      return s;
    }
    throw new Error(`HF.rack: "${phrase}" is not one run of the page's own text`);
  };

  const RACK = 0.45, AWAY = { opacity: 0, scale: 0.84, y: 36, filter: 'blur(16px)' };
  /** A rack focus, the one way to stage a post or a page: the said words lifted near (large, sharp, lit, their own shadow, a
   *  faster drift), the page behind (smaller, soft, dim, slower), its source sharp; on each phrase the focus racks. A lifted
   *  phrase leaves its place in the page empty, so text is on screen once. No card, tilt or time row. The header's THE FILM'S
   *  LOOK has every option. Returns { el, focus(said, t, f) }. */
  HF.rack = (hostSel, a, b, o = {}) => {
    const host = one(hostSel), tl = T(), mk = (tag, cls, parent) => { const e = document.createElement(tag); e.className = cls; if (parent) parent.appendChild(e); return e; };
    const root = mk('div', 'hf-rk hf-bleed' + (o.shade ? ' hf-shade' : '') + (o.under ? ' hf-rk-under' : ''), host);
    // (the lifted words lie over the page and are the said ones; the page behind may run off the frame and be small. The
    // lifted words are read for their face, size and the frame's edge like any)
    Object.assign(root.dataset, { saidOk: '', overOk: '' });
    const back = mk('div', 'hf-rk-back', root), front = mk('div', 'hf-rk-front', root), at = mk('div', 'hf-rk-at', back);
    Object.assign(back.dataset, { clipOk: '', smallOk: '' });
    const px = (d, l, t, w, h) => Object.assign(d.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' });
    at.style.left = (o.x || 0) + 'px';
    at.style.top = (o.y || 0) + 'px';
    // a box of the image at scale s: a div showing the image's px [x, y, w, h]
    const cut = (parent, [x, y, w, h], s, cls) => {
      const d = mk('div', cls, parent), im = mk('img', 'hf-mat', d);
      px(d, 0, 0, w * s, h * s);
      im.src = o.img;
      Object.assign(im.style, { width: o.W * s + 'px', left: -x * s + 'px', top: -y * s + 'px' });
      return d;
    };
    const paper = o.paper || '#ffffff', hex = paper.replace('#', '').replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3');
    const darkPage = [0, 2, 4].reduce((s, i, k) => s + [0.2126, 0.7152, 0.0722][k] * parseInt(hex.substr(i, 2), 16), 0) < 100;
    // how present the said words are in the back: a page's own words fade; an image's paper patch covers them (inverted)
    const shown = (v) => ({ opacity: o.el ? v : 1 - v });
    let soft, holes;
    if (o.el) {
      const page = one(o.el), q = (x) => (typeof x === 'string' ? page.querySelector(x) : x);
      at.appendChild(page);
      // (no card: the page's own box, and its one child's, lose their fill, border and shadow; o.hide its chrome: a time row, a footer)
      page.classList.add('hf-rk-page');
      if (page.children.length === 1) page.firstElementChild.classList.add('hf-rk-page');
      for (const sel of o.hide || []) page.querySelectorAll(sel).forEach((e) => { e.style.display = 'none'; });
      soft = o.soft ? q(o.soft) : page;
      if (!soft) throw new Error(`HF.rack: no ${o.soft} in the page`);
      // (a page set in a face the film has no file for, a system face, is set in the cast's text face, lifted words and all)
      const fam = (getComputedStyle(soft).fontFamily.split(',')[0] || '').trim().replace(/^["']|["']$/g, '').toLowerCase();
      if (![...document.fonts].some((f) => f.family.replace(/^["']|["']$/g, '').toLowerCase() === fam)) page.classList.add('hf-rk-face');
      // (a captured page's layout let out where its capture or a new face froze it: a box cut to an ellipsis is widened, a
      // translate frozen at minus half its own width (a centring done in %) is undone)
      page.querySelectorAll('*').forEach((e) => {
        const cs = getComputedStyle(e), m = /^matrix\(1, 0, 0, 1, (-?[\d.]+), (-?[\d.]+)\)$/.exec(cs.transform);
        if (m && Math.abs(+m[1] + parseFloat(cs.width) / 2) < 1) e.style.transform = 'none';
        if (cs.whiteSpace === 'nowrap' || cs.textOverflow === 'ellipsis')
          for (let x = e, k = 0; x && x !== page && k < 3 && parseFloat(getComputedStyle(x).width) < 300; x = x.parentElement, k++)
            [['width', 'auto'], ['max-width', 'none'], ['overflow-x', 'visible'], ['overflow-y', 'visible']].forEach(([p, v]) => x.style.setProperty(p, v, 'important'));
      });
      holes = (phrase) => [wrapPhrase(page, phrase)];
    } else {
      if (!o.img || !o.W || !o.crop) throw new Error('HF.rack: give { el } (a page\'s DOM) or { img, W, crop }');
      const s = o.scale || 1, [cx, cy, cw, ch] = o.crop, sheet = mk('div', 'hf-rk-sheet hf-on', at);
      px(sheet, 0, 0, cw * s, ch * s);
      soft = cut(sheet, o.crop, s, 'hf-rk-soft');
      if (o.source) { const src = cut(sheet, o.source, s, 'hf-rk-src'); src.style.left = (o.source[0] - cx) * s + 'px'; src.style.top = (o.source[1] - cy) * s + 'px'; }
      holes = (boxes) => boxes.map(([x, y, w, h]) => { const d = mk('div', 'hf-rk-hole', soft); px(d, (x - cx) * s, (y - cy) * s, w * s, h * s); d.style.background = paper; return d; });
    }
    const blur = o.shade ? 'blur(3px)' : 'blur(5px)', dim = o.shade ? 0.78 : 0.5;   // over footage the back must still read as a page
    const START = { sharp: { filter: 'blur(0px)', opacity: 1 }, pass: { filter: 'blur(2px)', opacity: 0.75 }, soft: { filter: blur, opacity: dim } }[o.start || 'sharp'];
    gsap.set(soft, START);
    tl.fromTo(back, { y: 0, scale: 1 }, { y: -18, scale: 1.015, duration: b - a, ease: 'none' }, a);
    // (grown from the safe box's left edge, where lifted words are set: the drift never carries them out of it)
    tl.fromTo(front, { y: 0, scale: 1 }, { y: -60, scale: 1.035, transformOrigin: `${SAFE.x0}px 40%`, duration: b - a, ease: 'none' }, a);
    let cur = null;
    return {
      el: root,
      focus(phrase, t, f = {}) {
        const item = mk('div', 'hf-rk-item', front);
        item.style.left = (f.x || 0) + 'px';
        item.style.top = (f.y || 0) + 'px';
        const gone = holes(phrase);
        let marks, units, lens;   // units: what comes to full as it is said (a page's words, an image's slips)
        if (typeof phrase === 'string') {   // a page: its own words in its own face, re-flowed large, lit
          const say = mk('div', 'hf-say', item), cs = getComputedStyle(gone[0]), span = mk('span', 'hf-mk', say);
          Object.assign(say.style, { width: (f.w || 960) + 'px', fontSize: (f.size || 110) + 'px', fontFamily: cs.fontFamily, fontWeight: cs.fontWeight, fontStretch: cs.fontStretch, fontStyle: cs.fontStyle });
          span.textContent = phrase;
          units = HF.lit(say, { shade: o.shade });
          lens = units.map((u) => u.textContent.length);
          marks = [span];
        } else {                            // an image: each line box lifted as a slip of the page itself
          const k = f.scale || 2;
          units = phrase.map((bx) => {
            const strip = cut(item, bx, k, 'hf-rk-strip' + (darkPage ? ' hf-rk-dark' : ''));
            strip.style.background = paper;
            const m = mk('div', 'hf-rk-mark');
            strip.insertBefore(m, strip.firstChild);
            gsap.set(m, { scaleX: 0 });
            return strip;
          });
          lens = phrase.map((bx) => bx[2]);
          marks = units.map((u) => u.querySelector('.hf-rk-mark'));
          if (f.mark && f.mark[2]) {   // box only the said words: each box sits in the slip that holds it
            const used = new Set();
            marks = f.mark[2].map(([x, y, w]) => {
              const i = phrase.findIndex(([sx, sy, sw, sh]) => x >= sx - 2 && x + w <= sx + sw + 2 && y >= sy - 8 && y <= sy + sh);
              if (i < 0) throw new Error(`HF.rack: mark box ${x},${y} is in no lifted slip`);
              const m = used.has(i) ? units[i].insertBefore(mk('div', 'hf-rk-mark'), units[i].firstChild) : marks[i];
              used.add(i);
              Object.assign(m.style, { left: (x - phrase[i][0]) * k + 'px', width: w * k + 'px' });
              gsap.set(m, { scaleX: 0 });
              return m;
            });
          }
        }
        // two tones: the words not yet said at 42%, each coming to full as it is said
        if (f.tone) {
          let times;
          if (f.tone === true) {   // the voice's own word times: the run of spoken words that matches the phrase, nearest t
            const ws = units.map((u) => said(u.textContent));
            const runs = film.words.map((_, i) => i).filter((i) => ws.every((w, k) => film.words[i + k] && said(film.words[i + k].w) === w));
            if (!runs.length) throw new Error(`HF.rack: "${phrase}" is not spoken as one run in this beat: pass tone: [a, b]`);
            const i = runs.sort((p, q) => Math.abs(film.words[p].a - t) - Math.abs(film.words[q].a - t))[0];
            times = ws.map((_, k) => film.words[i + k].a);
          } else {
            const sum = lens.reduce((p, q) => p + q, 0);
            let s0 = f.tone[0];
            times = lens.map((l) => { const s = s0; s0 += ((f.tone[1] - f.tone[0]) * l) / sum; return s; });
          }
          const ink = (u) => (u.classList.contains('hf-rk-strip') ? u.querySelector('img') : u);   // a slip: its ink, never its paper
          units.forEach((u, k) => { gsap.set(ink(u), { opacity: 0.42 }); tl.fromTo(ink(u), { opacity: 0.42 }, { opacity: 1, duration: 0.12, ease: 'power1.out', immediateRender: false }, times[k]); });
        }
        // every focus lands at t + 0.15; after a rack the old words are mostly gone before the new arrive
        const lag = cur ? RACK * 0.35 : 0, t0 = Math.max(a, t - 0.3 - lag), tin = t0 + lag;
        if (t <= a + 1e-3) { gsap.set(soft, { filter: blur, opacity: dim }); gsap.set(gone, shown(0)); }
        else {
          gsap.set(item, { opacity: 0 });
          gsap.set(gone, shown(1));
          tl.fromTo(item, AWAY, { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)', duration: RACK, ease: 'power3.out', immediateRender: false }, tin);
          // the words leave the page as the focus leaves it: gone before the back is at its sharpest, never two copies
          tl.fromTo(gone, shown(1), { ...shown(0), duration: RACK / 2, ease: 'power1.in', immediateRender: false }, t0);
          if (!cur) { if (o.start !== 'soft') tl.fromTo(soft, START, { filter: blur, opacity: dim, duration: RACK, ease: 'power2.inOut', immediateRender: false }, t0); }
          else {   // the focus passes through the back on its way: the page sharpens for a moment
            tl.fromTo(cur.item, { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }, { ...AWAY, duration: RACK * 0.5, ease: 'power2.in', immediateRender: false }, t0);
            tl.fromTo(cur.gone, shown(0), { ...shown(1), duration: RACK * 0.6, ease: 'power1.out', immediateRender: false }, t0 + RACK * 0.4);
            tl.fromTo(soft, { filter: blur, opacity: dim }, { filter: 'blur(2px)', opacity: 0.75, duration: RACK / 2, ease: 'sine.inOut', immediateRender: false }, t0);
            tl.fromTo(soft, { filter: 'blur(2px)', opacity: 0.75 }, { filter: blur, opacity: dim, duration: RACK / 2, ease: 'sine.inOut', immediateRender: false }, t0 + RACK / 2);
          }
          HF.cue(t0, 'whoosh', 'rack focus', { weight: 0.3, seconds: RACK });
        }
        if (f.mark) {
          const [ma, mb] = f.mark;
          if (typeof phrase === 'string') {
            oneMark('HF.rack mark');
            wipe(marks[0], ma, mb);
            tl.set(marks[0], { className: 'hf-mk on' }, Math.max(mb, ma + 4 / 30));
          } else {   // the marks wiped one after another, each for its share of the words' time
            oneMark('HF.rack mark');
            const ws = (f.mark[2] || phrase).map((bx) => bx[2]), sum = ws.reduce((p, q) => p + q, 0);
            let s0 = ma;
            marks.forEach((m, i) => { const d = Math.max(3 / 30, ((mb - ma) * ws[i]) / sum); tl.fromTo(m, { scaleX: 0 }, { scaleX: 1, duration: d, ease: 'none', immediateRender: false }, s0); s0 += d; });
          }
          HF.cue(ma, 'pen', 'marker on the lifted words', { seconds: +(mb - ma).toFixed(2) });
        }
        cur = { item, gone };
        return item;
      },
    };
  };

  // The film's captions: the beat's spoken words in the one band, a page at a time (each word's `cap`, its page by the
  // subtitler's rules: film bake, captions.js pagesOf), each word on as it is said, cleared at every cut and every page's
  // end; a shot with cap false has none. The pages shown go on window.__caps for the gate's CAPTION-BREAK report.
  const captions = () => {
    const shots = film.shots.slice().sort((x, y) => x.a - y.a);
    if (!shots.length) shots.push({ a: 0, b: film.T, tone: toneOf('ground'), cap: true });
    const shotAt = (t) => shots.filter((s) => s.a <= t + 1e-3).pop() || shots[0];
    const groups = [];
    let g = null;
    for (const w of film.words) {
      const s = shotAt(w.a);
      if (!g || g.shot !== s || g.line !== w.line || g.cap !== w.cap) groups.push((g = { shot: s, line: w.line, cap: w.cap, ws: [] }));
      g.ws.push(w);
    }
    window.__caps = [];
    const cap = document.createElement('div'), h = BAND.y1 - BAND.y0, root = document.getElementById('root');
    // (look.css's --cap-top moves the one band for the whole film)
    const top = parseFloat(getComputedStyle(root).getPropertyValue('--cap-top'));
    cap.id = 'hf-cap';
    cap.className = 'hf-bleed';
    // (the narration's own words, in the band below the safe area by design, each shown as long as the voice says it)
    Object.assign(cap.dataset, { clipOk: '', saidOk: '', dwellOk: '' });
    Object.assign(cap.style, { left: SAFE.x0 + 'px', width: SAFE.x1 - SAFE.x0 + 'px', top: (Number.isFinite(top) ? top : BAND.y0) + 'px', height: h + 'px', fontSize: (h / 2 / 1.12).toFixed(1) + 'px' });
    root.appendChild(cap);
    groups.forEach((gr, i) => {
      if (!gr.shot.cap) return;
      const box = document.createElement('div'), next = groups[i + 1];
      box.className = 'hf-capline ' + gr.shot.tone;
      cap.appendChild(box);
      const end = Math.min(gr.shot.b, next ? next.ws[0].a : film.T, gr.ws[gr.ws.length - 1].b + 0.6);
      gr.ws.forEach((w, k) => {
        const s = document.createElement('span');
        s.className = w.key ? 'hf-cw key' : 'hf-cw';
        s.textContent = w.w;
        box.appendChild(s);
        if (k < gr.ws.length - 1) box.append(' ');
        T().set(s, { visibility: 'visible' }, w.a);
      });
      box.style.display = 'none';
      T().set(box, { display: 'block' }, gr.ws[0].a).set(box, { display: 'none' }, end);
      window.__caps.push({ words: gr.ws.map((w) => ({ w: w.w, a: w.a, b: w.b })), end: +end.toFixed(3), cut: end === gr.shot.b && !!next && next.shot !== gr.shot });
    });
  };

  /** Call it last. The timeline is made the beat's length; '#hero' is fitted to its card's free space (HF.fit) when
   *  no HF.fit was called; the drawings are fitted and their parts named (HF.fit, HF.labels); then every word is put
   *  inside HF.SAFE (x 90..930, y 250..1340 on 9:16): the timeline is sampled every 0.25 s and each word judged where it
   *  stands best while it shows (a word carried off by a wipe, or flying in, is judged where it rests), a block of
   *  words wraps at the safe edge, a line that is never wholly inside is set smaller or moved inside, and a block of
   *  words lying on another moves down past it (unless one is marked data-over-ok: the overlap is the point). An element
   *  in .hf-bleed (a huge background glyph, a rack, the captions) is left as it is.
   *  All of it runs again once the web fonts have loaded, before the frames are taken. A beat of the film (HF.film) gets
   *  its captions in the band, and its cues on window.__cues (logged as one CUES line). */
  HF.done = () => {
    const tl = T();
    if (HF.seconds) tl.set({}, {}, HF.seconds);
    if (film.beat) captions();
    window.__cues = film.cues.sort((x, y) => x.t - y.t);
    if (film.cues.length) console.log('CUES ' + JSON.stringify(window.__cues));
    const hero = document.getElementById('hero');
    if (hero && !fitted.size) HF.fit(hero);
    const run = () => {
      for (let i = 0; i < 2; i++) layouts.forEach((f) => f());
      fitWords();
      tl.time(0);
    };
    run();
    if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(run);
    return tl;
  };

  window.HF = HF;
})();
