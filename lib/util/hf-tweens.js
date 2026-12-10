#!/usr/bin/env node
/**
 * A HyperFrames beat read in its page: `node hf-tweens.js <staged beat folder> <chrome> <W>x<H> <x0,y0,x1,y1> [--words=<its spoken words>]`
 * serves the folder (hfguard's staged copy: the page, vendor/, fonts/, media/) from a local port, opens its index.html at the
 * frame's size in the same Chrome HyperFrames renders with, waits for window.__timelines.main and prints one line of JSON:
 *  - tweens: [{start, end, what, how}] for the film's sound spotting: film-relative seconds from the beat's own zero,
 *    `how` the engine's motion-log word for it (move, scale, fade, draw, type or build);
 *  - cues: the page's CUES ({name: seconds from its zero}), or null for a page with none;
 *  - filmCues: the page's window.__cues ([{t, kind, ...}] from its zero: film render's pages), or null; caps: hf-kit's caption pages (window.__caps), or null;
 *  - texts: its readable texts, each run of 0.3 s or more ({text, from, to}: textsOf);
 *  - crops and overs: each capture's part on screen in its own px, and the texts lying on it (oversOf), for hfguard to read
 *    against the capture's map of its words;
 *  - warnings: lines naming their time span, the element (#id or tag.class) and its words, the measure and the limit it was
 *    held to, each a legibility or loading fault (a warning, never a stop), measured every half second of the beat: TEXT-CLIP (text outside the film's safe area x0,y0,x1,y1: hfguard.js safeOf), TEXT-CUT
 *    (words cut short by a box that clips them, an ellipsis or a line clamp, two samples running), TEXT-SMALL (text under
 *    14 phone points on screen, the engine's MIN_LABEL), HAIRLINE (a weight of 300 or less under twice that), UI-SMALL (a big capture shown
 *    too small to read its ~15-px UI text, as an img or cropped as a CSS background), FONT-FAILED (a face that did not load), FONT-FALLBACK (text asking first for a
 *    face no @font-face loaded), REFUSED (a request the page's policy or its copy refused), ERRORS (the page's own),
 *    TEXT-OVER (two readable texts lying on each other), TILT (a readable text resting turned), TEXT-PIECES (text set a character an element, read as none),
 *    GLYPH-SIZE (the largest words under 7% of the short side) and, on every 0.1 s, DWELL (a text readable for less than
 *    max(0.4 s, 1 s per 20 characters)) and FAST-MOVE (a text travelling over half its size a page frame). An element (or an ancestor) marked
 *    data-clip-ok / data-small-ok / data-over-ok / data-dwell-ok / data-said-ok / data-tilt-ok (hfguard's TEXT-SAID) is skipped where that is the point; each small text
 *    data-small-ok skips is still listed (SMALL-OK), and one holding a word the voice says (--words) is TEXT-SMALL whatever
 *    it is marked. A line HF.split took apart is read as the one text its glyphs make; an element's aria-label as the one
 *    text its pieces make.
 * Nothing else leaves the process; no network is reached beyond that one local port.
 */
const fs = require("fs");
const path = require("path");

// What a tween's properties say it does: the first of these that its vars hold.
const HOW = [
  ["type", /^(text|typewriter)$/i],
  ["draw", /^(strokeDashoffset|strokeDasharray|drawSVG|stroke-dashoffset|stroke-dasharray)$/],
  ["build", /^(clipPath|clip-path|width|height|maxHeight|maxWidth|scaleY)$/],
  ["scale", /^(scale|scaleX|zoom)$/],
  ["move", /^(x|y|xPercent|yPercent|left|top|right|bottom|rotation|rotate|rotationX|rotationY|skewX|skewY|motionPath)$/],
  ["fade", /^(opacity|autoAlpha|filter|backgroundColor|color)$/],
];
/** The motion-log word for a tween's property names: scale before move so a grow-and-slide reads as the bigger change. */
const howOf = (props) => HOW.find(([, re]) => props.some((p) => re.test(p)))?.[0] || "move";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf" };

// The readable minimum is the engine's label floor (engine/src/engine/legible.ts MIN_LABEL, PT(14): 14 phone points, n x W / 390,
// as a feed fits the frame's width to the phone): 39 px on 9:16, 69 on 16:9.
const MIN_PT = 14, SMALL_LINES = 12;
// The page's frame rate as hfguard renders it, and the share of its type a text may travel in one such frame before the film's
// motion blur, sampling those frames, shows it as stepped copies.
const HF_FPS = 120, FAST_SHARE = 0.5;
// A thin weight (this or less) under twice the minimum; two texts overlapping over this share of the smaller's box; this many
// readable characters each an element of its own; a capture's UI text, px at its own scale; the largest words' floor, a share
// of the short side; a text's dwell, characters a second and its floor in s.
const HAIR_W = 300, OVER = 0.25, PIECES = 4, UI_PX = 15, GLYPH = 0.07, DWELL_CPS = 20, DWELL_MIN = 0.4;
// A crop edge this far inside a part (picture px) runs through it; a part this tall or less is one line (hfguard cropNotes).
const CROP_SLACK = 4, CROP_LINE = 90;
// A text turned more than this many degrees on screen is tilted (filmCheck's UI marks read the same limit).
const TILT_DEG = 0.5;
// The picture tells (PICTURE-CARD, PICTURE-GLOW, BLUR-GROUND), report-only until calibrated (plan-visual 3): a rim of RING px or
// more, a glow blurred GLOW px or more, in a colour of OKLCH chroma CHROMA or more (a neutral hairline or grey cast is neither);
// a card under CARD_WIDE of the width, centre within CARD_MID of the middle, CARD_CLEAR of the short side off every edge,
// CARD_RADIUS px corners; a blurred copy BLUR_COPY px, a blurred wall BLUR_WALL px over WALL_SHARE of the frame under words
// past WALL_S (Orion's counter on the speaker's frame blurred holds 0.5-1.1 s); a card or glow PIC_S at rest (two half seconds).
const RING_PX = 3, GLOW_PX = 12, CHROMA = 0.06, CARD_WIDE = 0.85, CARD_MID = 0.08, CARD_CLEAR = 0.02, CARD_RADIUS = 8;
const BLUR_COPY = 6, BLUR_WALL = 8, WALL_SHARE = 0.3, WALL_S = 1.5, PIC_S = 0.5;
// TYPE-ALONE (report-only, plan-picture-art 2): words at a statement's size (GLYPH), never the caption, on no picture for over
// ALONE_S (type.md's turn). Rated 9:16 gold at 2 fps: countup (7) and in-world (6.5) hold no such type off a picture. A canvas
// of CANVAS_SHARE of the frame or more counts as a picture.
const ALONE_S = 2, CANVAS_SHARE = 0.1, MAT_TEXT = ".hf-rk, .hf-mat, [class^='post-'], [class*=' post-']";
// Short words every line says: a voiced word that makes a small text read is one of four letters or more, and not one of these.
const STOP = new Set("this that with from have what when your they then them their there into just only also more most been were will each than over like does here about which these those".split(" "));
/** The beat's spoken words as measureAt matches them: lower case, four letters or more, no stop word. */
const voicedOf = (text) => [...new Set((String(text || "").toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length >= 4 && !STOP.has(w)))];
const minPxOf = (W) => Math.round((MIN_PT * W) / 390);

/**
 * What the page shows at one time (runs in the page): text outside the safe area `safe` ([x0, y0, x1, y1]), text under `minPx`, captures too small to read;
 * and the type itself: text set in a face the page never loaded (`faces`), a thin weight at a small size (`hair`), two
 * readable texts lying on each other (`over`), the readable texts by element (`shown`, for their dwell) and the largest (`top`).
 * `g`: the limits (HAIR_W, OVER, PIECES, UI_PX), passed in as the page cannot read this file's constants.
 */
function measureAt([W, H, [x0, y0, x1, y1], minPx, bg = {}, voiced = [], g = {}]) {
  const clip = [], small = [], quiet = [], ui = [], faces = [], hair = [], over = [], shown = [], read = [], pos = [], texts = [], crops = [], tilt = [], cutShort = [];
  let top = null, pieceAt = null;
  // (words the voice says: a text that holds one is read, so data-small-ok never covers it)
  const said = (s) => voiced.length > 0 && (s.toLowerCase().match(/[a-z0-9]+/g) || []).some((w) => voiced.includes(w));
  // (an element as a warning names it: its #id, else its tag and first class under the nearest #id)
  const sel = (el) => { if (el.id) return `#${el.id}`; const own = [el.tagName.toLowerCase(), ...[...el.classList].slice(0, 1)].join("."), up = el.parentElement?.closest("[id]"); return (up && up !== document.body ? `#${up.id} ${own}` : own).slice(0, 40); };
  // (a capture's UI text, ~g.ui px in it, at its scale k, screen px per source px, judged as an img's or a CSS background's)
  const capture = (el, nw, nh, k, b, s, drawn) => {
    // (the part of the picture on screen, in its own px: its drawn rect cut by its box, each clipping ancestor and the frame)
    if (drawn && drawn.w > 0 && drawn.h > 0 && alpha(el) > 0.25) {
      let v = [Math.max(drawn.x, b.left, 0), Math.max(drawn.y, b.top, 0), Math.min(drawn.x + drawn.w, b.right, W), Math.min(drawn.y + drawn.h, b.bottom, H)];
      for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) {
        const cs = getComputedStyle(x);
        if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
        const r = x.getBoundingClientRect();
        v = [Math.max(v[0], r.left), Math.max(v[1], r.top), Math.min(v[2], r.right), Math.min(v[3], r.bottom)];
      }
      const fx = nw / drawn.w, fy = nh / drawn.h;
      if (v[2] - v[0] >= 2 && v[3] - v[1] >= 2) crops.push([s, [(v[0] - drawn.x) * fx, (v[1] - drawn.y) * fy, (v[2] - drawn.x) * fx, (v[3] - drawn.y) * fy].map(Math.round), sel(el), v.map(Math.round)]);
    }
    if (!(nw >= 1200 || (nw >= 700 && nh > nw * 1.3))) return; // a desktop capture, or a phone's (tall, ~400 CSS px wide)
    const dpr = nh > nw * 1.3 ? nw / 400 : nw >= 2400 ? 2 : 1; // guessed capture density: phone ~400 CSS px wide, desktop 1200-1920
    const share = (Math.min(b.right, W) - Math.max(b.left, 0)) * (Math.min(b.bottom, H) - Math.max(b.top, 0)) / (W * H);
    if (g.ui * dpr * k < minPx) ui.push([idOf(el), { k: +k.toFixed(2), s: `${sel(el)} ${s.split("/").pop().slice(0, 50)}`, share: Math.round(share * 100), px: Math.round(g.ui * dpr * k), need: +(minPx / (g.ui * dpr)).toFixed(2) }]);
  };
  const seen = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }); // ancestors' opacity 0 too
  const onFrame = (b) => b.width >= 2 && b.height >= 2 && b.right > 0 && b.left < W && b.bottom > 0 && b.top < H;
  const ids = (window.__hfIds ??= new WeakMap()), idOf = (el) => ids.get(el) ?? (ids.set(el, (ids.n = (ids.n || 0) + 1)), ids.n); // typing/scramble keep one key
  // (its turn on screen in degrees: SVG by its screen matrix, else every 2D transform and rotate above it; null under a real 3D turn, a card in perspective)
  const rollOf = (el) => {
    if (el instanceof SVGElement && el.getScreenCTM) { const m = el.getScreenCTM(); return m ? (Math.atan2(m.b, m.a) * 180) / Math.PI : 0; }
    let deg = 0;
    for (let x = el; x && x !== document.documentElement; x = x.parentElement) {
      const cs = getComputedStyle(x), m = /^matrix(3d)?\((.*)\)$/.exec(cs.transform), r = /^(-?[\d.]+)deg$/.exec(cs.rotate);
      if (m) { const v = m[2].split(",").map(Number); if (m[1] && [2, 3, 6, 7, 8, 9, 11].some((i) => Math.abs(v[i]) > 1e-6)) return null; deg += (Math.atan2(v[1], v[0]) * 180) / Math.PI; }
      if (r) deg += Number(r[1]);
    }
    return ((deg + 540) % 360) - 180;
  };
  const alpha = (el) => { let a = 1; for (let x = el; x && x !== document.body; x = x.parentElement) a *= +getComputedStyle(x).opacity; return a; };
  const unq = (f) => f.trim().replace(/^["']|["']$/g, "").toLowerCase();
  const loaded = new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => unq(f.family)));
  // (the texts: a line HF.split took apart, its glyphs a character each, as the line its shown glyphs make (`el` a glyph,
  // for its style; `key` the line); any other text node as itself; what a move laid in a split line is the line's own)
  const items = [], pieces = [];
  for (const line of document.querySelectorAll("[data-hf-split]")) {
    const gs = [...line.querySelectorAll(":scope > .hf-g")].filter(seen);
    const s = gs.map((g) => g.textContent).join("").replace(/\s+/g, " ").trim();
    if (s) items.push({ el: gs[0], key: line, s, boxes: gs.map((g) => g.getBoundingClientRect()).filter(onFrame) });
  }
  // (a text drawn in pieces (an odometer's digit columns, every text in it one character) names its whole in aria-label:
  // read as that one text; an aria-label over whole words is the words' own)
  const named = new Set();
  for (const el of document.querySelectorAll("[aria-label]")) {
    const s = el.getAttribute("aria-label").replace(/\s+/g, " ").trim(), parts = [];
    for (const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); w.nextNode();) { const t = w.currentNode.textContent.trim(); if (t) parts.push(t); }
    if (!s || !parts.length || parts.some((t) => t.length > 1) || el.closest("script,style,[data-hf-split]") || !seen(el)) continue;
    named.add(el);
    items.push({ el, key: el, s, boxes: [el.getBoundingClientRect()].filter(onFrame) });
  }
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const s = n.textContent.replace(/\s+/g, " ").trim();
    const el = n.parentElement;
    if (!el || el.closest("script,style,[data-hf-split]") || [...named].some((x) => x.contains(el)) || !seen(el)) continue;
    // (a readable letter or digit standing alone in its element: a piece of a text the guard cannot read whole)
    if (s.length === 1 && /[\p{L}\p{N}]/u.test(s) && !el.closest("[data-small-ok]") && alpha(el) > 0.25 && onFrame(el.getBoundingClientRect()) && parseFloat(getComputedStyle(el).fontSize) >= minPx) { pieces.push(s); pieceAt ??= el.parentElement || el; }
    if (s.length < 2) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    items.push({ el, key: el, s, boxes: [...r.getClientRects()].filter(onFrame) });
  }
  for (const { el, key, s, boxes } of items) {
    if (!boxes.length) continue;
    const e = sel(key);
    // (how far its farthest box reaches past the safe area's nearest edge, px)
    const past = Math.max(...boxes.map((b) => Math.max(x0 - b.left, b.right - x1, y0 - b.top, b.bottom - y1)));
    if (!el.closest("[data-clip-ok]") && past > 0) clip.push([idOf(key), { k: Math.ceil(past), s: s.slice(0, 40), e }]);
    // font size on screen: CSS size x every transform scale above it (SVG text: its screen matrix)
    const cs = getComputedStyle(el), ctm = el.getScreenCTM?.(), k = el.offsetHeight ? el.getBoundingClientRect().height / el.offsetHeight : ctm ? Math.hypot(ctm.a, ctm.b) : 1;
    const px = parseFloat(cs.fontSize) * k;
    if (px < minPx) (el.closest("[data-small-ok]") && !said(s) ? quiet : small).push([idOf(key), { k: Math.round(px), s: s.slice(0, 40), e }]);
    // (the face it asks for first: one no @font-face of the page loaded is a system face standing in)
    const first = unq(cs.fontFamily.split(",")[0] || "");
    if (!loaded.has(first) && !el.closest("[data-small-ok]")) faces.push([first, s.slice(0, 40), e]);
    // (its weight: a variable face's wght axis where the element sets one, as HF.axis does, else its font-weight)
    const w = +(/["']wght["']\s+([\d.]+)/.exec(cs.fontVariationSettings)?.[1] ?? cs.fontWeight);
    if (w <= g.hair && px < 2 * minPx && !el.closest("[data-small-ok]")) hair.push([idOf(key), { k: Math.round(px), w: Math.round(w), s: s.slice(0, 40), e }]);
    if (alpha(el) <= 0.25) continue;
    // (words cut by a box: a rect of it short of its size inside the boxes that clip it, or an ellipsis or line clamp hiding the rest)
    if (px >= minPx && !el.closest("[data-clip-ok]")) {
      let gone = 0, seenAny = false, lost = 0;
      for (const b of boxes) {
        let v = [b.left, b.top, b.right, b.bottom];
        for (let x = el; x && x !== document.body; x = x.parentElement) {
          const c = getComputedStyle(x);
          if (c.overflowX === "visible" && c.overflowY === "visible") continue;
          const r = x.getBoundingClientRect();
          // (the frame's own box: words off the frame are TEXT-CLIP's and EDGE-WORDS')
          if (r.left <= 0 && r.top <= 0 && r.right >= W && r.bottom >= H) continue;
          v = [Math.max(v[0], r.left), Math.max(v[1], r.top), Math.min(v[2], r.right), Math.min(v[3], r.bottom)];
        }
        // (a line clipped whole beside one shown is cut too: a box shorter than its paragraph)
        if (v[2] > v[0] && v[3] > v[1]) { seenAny = true; gone = Math.max(gone, b.width - (v[2] - v[0]), b.height - (v[3] - v[1])); } else lost = Math.max(lost, b.height);
      }
      if (seenAny) gone = Math.max(gone, lost);
      const hid = [el, el.parentElement].filter((x) => x && x !== document.body).map((x) => [x, getComputedStyle(x)])
        .find(([x, c]) => (c.textOverflow === "ellipsis" && x.scrollWidth > x.clientWidth) || (/^\d/.test(c.webkitLineClamp) && x.scrollHeight > x.clientHeight))?.[1];
      if (gone > g.slack || hid) cutShort.push([idOf(key), { k: Math.round(gone), how: hid ? (hid.textOverflow === "ellipsis" ? "an ellipsis" : "a line clamp") : "", s: s.slice(0, 40), e }]);
    }
    const deg = el.closest("[data-tilt-ok]") || px < minPx ? null : rollOf(el);
    if (deg !== null && Math.abs(deg) > g.tilt) tilt.push([idOf(key), { k: Math.round(Math.abs(deg) * 10) / 10, d: Math.round(deg * 10) / 10, s: s.slice(0, 40), e }]);
    pos.push([idOf(key), boxes[0].left + boxes[0].width / 2, boxes[0].top + boxes[0].height / 2, Math.round(px), s.slice(0, 40), e]);
    if (px >= minPx) texts.push([idOf(key), s.slice(0, 300), el.closest("[data-said-ok]") ? 1 : 0, [Math.min(...boxes.map((x) => x.left)), Math.min(...boxes.map((x) => x.top)), Math.max(...boxes.map((x) => x.right)), Math.max(...boxes.map((x) => x.bottom))].map(Math.round), Math.round(px), e, el.closest("[data-over-ok]") ? 1 : 0, el.closest(g.mat) ? 1 : 0]);
    if (!el.closest("[data-dwell-ok]")) shown.push([idOf(key), s.length, s.slice(0, 40), e]);
    if (!top || px > top.k) top = { k: Math.round(px), s: s.slice(0, 40), e };
    if (!el.closest("[data-over-ok]")) read.push({ el: key, s: s.slice(0, 40), boxes, e });
  }
  // (two readable texts on each other: a crossfade's two words read as one; an element's own echo, contour or sheen is inside it)
  const area = (b) => b.width * b.height, cut = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  for (let i = 0; i < read.length; i++) for (let j = i + 1; j < read.length; j++) {
    const a = read[i], b = read[j];
    if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    // (the most of the smaller box any two of their boxes share)
    const share = Math.max(...a.boxes.flatMap((x) => b.boxes.map((y) => cut(x, y) / Math.min(area(x), area(y)))));
    if (share > g.over) over.push([`${a.e} ${a.s}|${b.e} ${b.s}`, { k: Math.round(share * 100), s: `${a.e} "${a.s}" and ${b.e} "${b.s}"` }]);
  }
  // (each picture as staged, data-small-ok or not (that mark is about text size): its part on screen, its edge, rim, glow
  // and blur, read on it and its nearest clipping box; PICTURE-CARD, PICTURE-GLOW and BLUR-GROUND read them)
  const pics = [], cover = [], tone =(window.__hfTone ??= { c: Object.assign(document.createElement("canvas"), { width: 1, height: 1 }), m: new Map() });
  const chroma = (c) => {
    if (!tone.m.has(c)) {
      const x = tone.c.getContext("2d", { willReadFrequently: true });
      x.clearRect(0, 0, 1, 1); x.fillStyle = "#000"; x.fillStyle = c; x.fillRect(0, 0, 1, 1);
      const [r, gr, bl, a] = x.getImageData(0, 0, 1, 1).data, lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), [R, G, B] = [r, gr, bl].map(lin);
      const [l, m, s] = [0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B, 0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B, 0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B].map(Math.cbrt);
      tone.m.set(c, { k: a < 64 ? 0 : Math.hypot(1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s), hex: `#${[r, gr, bl].map((v) => v.toString(16).padStart(2, "0")).join("")}` });
    }
    return tone.m.get(c);
  };
  // (a shadow list, box-shadow's or a drop-shadow's inside: each its colour and its lengths [x, y, blur, spread])
  const shadows = (v) => (v && v !== "none" ? v.split(/,(?![^(]*\))/) : []).map((p) => { p = p.trim(); const c = /^(?:[a-z-]+\([^)]*\)|#\w+|[a-z]+)/i.exec(p)?.[0] || ""; return { c, n: (p.slice(c.length).match(/-?[\d.]+px/g) || []).map(parseFloat), inset: /\binset\b/.test(p) }; });
  const picOf = (el, s, b) => {
    let v = [b.left, b.top, b.right, b.bottom], box = null;
    for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) {
      const cs = getComputedStyle(x);
      if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
      const r = x.getBoundingClientRect();
      if (r.left <= 0 && r.top <= 0 && r.right >= W && r.bottom >= H) continue;
      box ??= x;
      v = [Math.max(v[0], r.left), Math.max(v[1], r.top), Math.min(v[2], r.right), Math.min(v[3], r.bottom)];
    }
    v = [Math.max(v[0], 0), Math.max(v[1], 0), Math.min(v[2], W), Math.min(v[3], H)];
    if (v[2] - v[0] < 2 || v[3] - v[1] < 2 || alpha(el) <= 0.25) return;
    cover.push(v);
    let radius = 0, ring = false, glow = null, blur = 0;
    for (const x of box ? [el, box] : [el]) {
      const cs = getComputedStyle(x), r = x.getBoundingClientRect();
      for (const k of ["borderTopLeftRadius", "borderTopRightRadius", "borderBottomLeftRadius", "borderBottomRightRadius"]) { const q = cs[k].split(" ")[0]; radius = Math.max(radius, /%$/.test(q) ? (parseFloat(q) / 100) * Math.min(r.width, r.height) : parseFloat(q) || 0); }
      for (const sh of [...shadows(cs.boxShadow), ...[...cs.filter.matchAll(/drop-shadow\(((?:[^()]|\([^()]*\))*)\)/g)].map((m) => ({ ...shadows(m[1])[0], drop: true }))]) {
        const k = chroma(sh.c), [x = 0, y = 0, bl = 0, spread = 0] = sh.n;
        if (k.k < g.chroma) continue;
        if (!sh.drop && spread >= g.ring) ring = true;
        // (a drop-shadow thrown off by half its blur or more is a cast one, a cut-out's on its set (hf-cut), never a glow)
        if (!sh.inset && bl >= g.glow && !(sh.drop && Math.hypot(x, y) >= bl / 2) && (!glow || bl > glow.px)) glow = { px: Math.round(bl), c: k.hex };
      }
      if (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= g.ring && chroma(cs.outlineColor).k >= g.chroma) ring = true;
      if (cs.borderTopStyle !== "none" && parseFloat(cs.borderTopWidth) >= g.ring && chroma(cs.borderTopColor).k >= g.chroma) ring = true;
    }
    for (let x = el; x && x !== document.documentElement; x = x.parentElement) for (const m of getComputedStyle(x).filter.matchAll(/blur\(([\d.]+)px\)/g)) blur += +m[1];
    const under = texts.some(([, , , t]) => t[0] < v[2] && t[2] > v[0] && t[1] < v[3] && t[3] > v[1]);
    pics.push({ s, e: sel(el), moving: el.tagName === "VIDEO", share: +(((v[2] - v[0]) * (v[3] - v[1])) / (W * H)).toFixed(3), cx: +((v[0] + v[2]) / 2 / W).toFixed(3), wide: +((v[2] - v[0]) / W).toFixed(3), clear: +(Math.min(v[0], v[1], W - v[2], H - v[3]) / Math.min(W, H)).toFixed(3), radius: Math.round(radius), ring, glow, blur: Math.round(blur * 10) / 10, under });
  };
  for (const el of document.querySelectorAll("img,video")) {
    const nw = el.naturalWidth || el.videoWidth, nh = el.naturalHeight || el.videoHeight, b = el.getBoundingClientRect();
    if (!nw || !seen(el) || !onFrame(b)) continue;
    picOf(el, el.currentSrc || el.src || "", b);
    if (el.closest("[data-small-ok]")) continue;
    const sx = b.width / nw, sy = b.height / nh;
    const cs = getComputedStyle(el), fit = cs.objectFit, k = fit === "cover" ? Math.max(sx, sy) : Math.min(sx, sy);
    const at = (v, free) => (/%$/.test(v) ? (parseFloat(v) / 100) * free : parseFloat(v) || 0), [px = "50%", py = "50%"] = cs.objectPosition.split(/\s+/);
    const dw = fit === "fill" ? b.width : nw * k, dh = fit === "fill" ? b.height : nh * k;
    capture(el, nw, nh, k, b, el.currentSrc || el.src || "", { x: b.left + at(px, b.width - dw), y: b.top + at(py, b.height - dh), w: dw, h: dh });
  }
  // (a capture cropped as a CSS background: its scale is its background-size against the picture, times the box's own transform)
  for (const el of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(el), url = /url\(["']?([^"')]+)["']?\)/.exec(cs.backgroundImage)?.[1], nat = url && bg[url];
    if (!nat || !(el.offsetWidth > 0) || !seen(el)) continue;
    const b = el.getBoundingClientRect();
    if (!onFrame(b)) continue;
    picOf(el, url, b);
    if (el.closest("[data-small-ok]")) continue;
    const [nw, nh] = nat, [sw, sh = "auto"] = cs.backgroundSize.split(/\s+/), ow = el.offsetWidth, oh = el.offsetHeight;
    const len = (v, box, n) => (/px$/.test(v) ? parseFloat(v) / n : /%$/.test(v) ? (parseFloat(v) / 100) * box / n : null);
    const css = sw === "cover" ? Math.max(ow / nw, oh / nh) : sw === "contain" ? Math.min(ow / nw, oh / nh) : len(sw, ow, nw) ?? len(sh, oh, nh) ?? 1;
    const z = b.width / ow, at = (v, free) => (/%$/.test(v) ? (parseFloat(v) / 100) * free : parseFloat(v) || 0), [px = "0%", py = "0%"] = cs.backgroundPosition.split(/\s+/);
    capture(el, nw, nh, css * z, b, url, { x: b.left + z * at(px, ow - nw * css), y: b.top + z * at(py, oh - nh * css), w: nw * css * z, h: nh * css * z });
  }
  // (alone: no other sharp picture of 2% of the frame or more beside it; a row's centre tile is not alone)
  for (const p of pics) p.alone = !pics.some((q) => q !== p && q.blur < 1 && q.share >= 0.02);
  // (a scene of one still picture: nothing else drawn beside it, no inline SVG or canvas of 2% of the frame; footage holds alone)
  const drawn = [...document.querySelectorAll("svg, canvas")].some((x) => { const b = x.getBoundingClientRect(); return seen(x) && onFrame(b) && b.width * b.height >= 0.02 * W * H; });
  for (const p of pics) p.solo = p.alone && !drawn && p.blur < 1 && !p.moving;
  // (type alone: a statement-size text, not the caption, whose box's middle lies on no picture, sharp or soft, nor a canvas
  // drawing a scene, nor material's own words (a racked page, a post from its markup); marks drawn in the DOM or an inline SVG
  // are no picture. A video's box is one, decoded or not (footage not yet loaded in the gate's Chrome). TYPE-ALONE reads its run)
  // shortcut: a Lottie scene drawn as inline SVG reads as no picture; give it a canvas renderer or keep the line if one fires.
  for (const c of document.querySelectorAll("canvas")) { const b = c.getBoundingClientRect(); if (seen(c) && onFrame(b) && b.width * b.height >= g.canvas * W * H) cover.push([b.left, b.top, b.right, b.bottom]); }
  for (const v of document.querySelectorAll("video")) { const b = v.getBoundingClientRect(); if (seen(v) && onFrame(b)) cover.push([b.left, b.top, b.right, b.bottom]); }
  const on = (t, v) => (t[0] + t[2]) / 2 >= v[0] && (t[0] + t[2]) / 2 <= v[2] && (t[1] + t[3]) / 2 >= v[1] && (t[1] + t[3]) / 2 <= v[3];
  const bare = texts.filter(([, , , t, px, e, , mat]) => !mat && px >= g.glyph * Math.min(W, H) && !String(e).startsWith(g.cap) && !cover.some((v) => on(t, v))).map(([, s, , , px, e]) => ({ s: s.slice(0, 40), e, px }));
  return { clip, small, quiet, ui, faces, hair, over, shown, top, pos, texts, crops, tilt, cut: cutShort, pics, bare, pieces: pieces.length >= g.pieces ? { s: pieces.join("").slice(0, 24), e: sel(pieceAt) } : null };
}

/**
 * The page's readable texts lying on a capture it shows, sample by sample (`found`: [[t, measureAt's]]): each text's box
 * (not marked data-over-ok) cut to the capture's part on screen and mapped into the picture's own px, where hfguard reads
 * it against the capture's map of its words (overNotes). [{src, t, e, s, box: [x0, y0, x1, y1]}], each once at its first time.
 * shortcut: a text drawn under the capture, or over one blurred or dimmed past reading as a ground, is read as on its words
 * too (data-over-ok marks it); read the stacking order and the capture's filter if builders mark many.
 */
function oversOf(found, local = "") {
  const out = new Map();
  for (const [t, bad] of found) for (const [src, r, , v] of bad.crops || []) {
    if (!Array.isArray(v) || !(v[2] > v[0]) || !(v[3] > v[1])) continue;
    const fx = (r[2] - r[0]) / (v[2] - v[0]), fy = (r[3] - r[1]) / (v[3] - v[1]);
    for (const [, s, , b, , e, ok] of bad.texts || []) {
      const c = [Math.max(b[0], v[0]), Math.max(b[1], v[1]), Math.min(b[2], v[2]), Math.min(b[3], v[3])];
      if (ok || c[2] <= c[0] || c[3] <= c[1]) continue;
      const box = [r[0] + (c[0] - v[0]) * fx, r[1] + (c[1] - v[1]) * fy, r[0] + (c[2] - v[0]) * fx, r[1] + (c[3] - v[1]) * fy].map(Math.round);
      const k = `${src}|${e}|${s}|${box.map((x) => Math.round(x / 8)).join(",")}`;
      if (!out.has(k)) out.set(k, { src: src.replace(local, ""), t, e, s: s.slice(0, 60), box });
    }
  }
  return [...out.values()];
}

// The engine logs a text as type once it stands this long (its sidecar's typeCells): a page's texts are kept to the same.
const TEXT_HOLD = 0.3;
/**
 * The readable texts of a sweep (`found`: [[t, measureAt's]]), as the engine's typeCells are: [{text, from, to}] for each
 * element's run of TEXT_HOLD s or more at the readable size, its whole text (a line typed on is kept at its longest; a text
 * that turns into another starts a run of its own). hfguard writes them as texts.json, where the must-show check reads a page's words.
 */
function textsOf(found) {
  const runs = new Map(), out = [];
  const close = (o, to) => { if (to - o.from >= TEXT_HOLD - 1e-6) out.push({ text: o.text, from: o.from, to, ...(o.box ? { box: o.box, px: o.px } : {}), ...(o.e ? { el: o.e } : {}), ...(o.ok ? { saidOk: true } : {}) }); };
  for (const [t, bad] of found) {
    const now = new Map((bad.texts || []).map((x) => [x[0], x]));
    for (const [id, o] of runs) {
      const s = now.get(id)?.[1];
      if (s === undefined || (!s.startsWith(o.text) && !o.text.startsWith(s))) { close(o, t); runs.delete(id); }
    }
    // (a run keeps the box and size it had at its longest)
    for (const [id, [, s, ok, box, px, e]] of now) { const o = runs.get(id); if (!o) runs.set(id, { from: t, text: s, ok: !!ok, box, px, e }); else if (s.length >= o.text.length) Object.assign(o, { text: s, ...(box ? { box, px } : {}) }); }
  }
  const end = found.length ? found[found.length - 1][0] : 0;
  for (const o of runs.values()) close(o, end);
  return out.sort((a, b) => a.from - b.from);
}

/**
 * The rows that read as one text (`rows`: textsOf's, with their boxes): standing together (each over half the shorter's
 * span) at a like size (within 1.5x), on one line a word space apart or stacked a line apart and overlapping across. A typed
 * line a word an element, a quote set as line strips, are one sentence. Each: {text in reading order, from, to, saidOk, box
 * (its rows' union, when each has one), built (when its last row is up: whole from then), left (when its first row goes)}.
 */
function blocksOf(list) {
  // (one text seen at several times (gone and back) is one row over them all)
  const rows = [];
  const same = (a, b) => a.text === b.text && Math.min(a.to, b.to) >= Math.max(a.from, b.from) && (!a.box || !b.box || (Math.min(a.box[2], b.box[2]) > Math.max(a.box[0], b.box[0]) && Math.min(a.box[3], b.box[3]) > Math.max(a.box[1], b.box[1])));
  for (const r of list) { const o = rows.find((x) => same(x, r)); if (o) Object.assign(o, { from: Math.min(o.from, r.from), to: Math.max(o.to, r.to), saidOk: o.saidOk || r.saidOk }); else rows.push({ ...r }); }
  const up = rows.map((_, i) => i), find = (i) => (up[i] === i ? i : (up[i] = find(up[i])));
  const near = (a, b) => {
    if (!a.box || !b.box || !(a.px > 0) || !(b.px > 0) || Math.max(a.px, b.px) > 1.5 * Math.min(a.px, b.px)) return false;
    if (Math.min(a.to, b.to) - Math.max(a.from, b.from) < 0.5 * Math.min(a.to - a.from, b.to - b.from)) return false;
    const k = Math.min(a.px, b.px), gx = Math.max(a.box[0], b.box[0]) - Math.min(a.box[2], b.box[2]), gy = Math.max(a.box[1], b.box[1]) - Math.min(a.box[3], b.box[3]);
    return (gy < 0 && gx <= k) || (gx < 0 && gy <= 0.6 * k);
  };
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) if (near(rows[i], rows[j])) up[find(i)] = find(j);
  const groups = new Map();
  rows.forEach((r, i) => (groups.get(find(i)) || groups.set(find(i), []).get(find(i))).push(r));
  return [...groups.values()].map((g) => {
    const line = (r) => (r.box ? Math.round(r.box[1] / (0.6 * r.px)) : 0);
    const sorted = [...g].sort((a, b) => line(a) - line(b) || (a.box?.[0] ?? 0) - (b.box?.[0] ?? 0));
    const box = g.every((r) => Array.isArray(r.box) && r.box.length === 4) ? [0, 1].map((k) => Math.min(...g.map((r) => r.box[k]))).concat([2, 3].map((k) => Math.max(...g.map((r) => r.box[k])))) : undefined;
    return { text: sorted.map((r) => r.text).join(" "), from: Math.min(...g.map((r) => r.from)), to: Math.max(...g.map((r) => r.to)), saidOk: g.some((r) => r.saidOk), el: sorted.find((r) => r.el)?.el, ...(box ? { box } : {}), built: Math.max(...g.map((r) => r.from)), left: Math.min(...g.map((r) => r.to)) };
  });
}

// A text of this many content words or more is a sentence, not a key word: it is read against the voice said while it stands
// (SAID_HOLD s or more), and is the voice's own when SAID_SHARE of its words were said then or SAID_BACK s before.
const SAID_WORDS = 4, SAID_HOLD = 1, SAID_BACK = 1.5, SAID_HEARD = 3, SAID_SHARE = 0.8;
/**
 * The texts a beat shows (`texts`: textsOf's rows; rows that read as one text read as one: blocksOf)
 * against its voice (`words`: [{w, start, end}] from the beat's zero), as TEXT-SAID warnings: a text that is the voice's
 * own sentence while it is said (the eye reads what the ear hears, and the captions carry it), or a longer one standing
 * while the voice says a sentence it is not. `plain(text)`: its content words. A text marked data-said-ok is skipped.
 */
function saidNotes(texts, words, plain) {
  const out = [], said = new Set();
  for (const r of blocksOf(texts || [])) {
    if (r.saidOk || r.to - r.from < SAID_HOLD - 1e-6) continue;
    const mine = [...new Set(plain(r.text))];
    if (mine.length < SAID_WORDS) continue;
    // (a line set just after its words were said repeats them too)
    const spoken = (words || []).filter((w) => w.end > r.from && w.start < r.to), recent = (words || []).filter((w) => w.end > r.from - SAID_BACK && w.start < r.to);
    const heard = new Set(plain(spoken.map((w) => w.w).join(" "))), echo = new Set(plain(recent.map((w) => w.w).join(" ")));
    const hits = mine.filter((x) => heard.has(x)).length, echoed = mine.filter((x) => echo.has(x)).length;
    const when = `${Math.max(0, r.from).toFixed(2)}-${r.to.toFixed(2)} s`, line = `${r.el ? `${r.el} ` : ""}"${r.text.slice(0, 60)}"`;
    // (a text seen in two runs is said once)
    if (said.has(r.text)) continue;
    const before = out.length, limit = `${Math.round(SAID_SHARE * 100)}%`;
    if (echoed >= SAID_SHARE * mine.length) out.push(`TEXT-SAID ${when}: ${line} is the voice's own sentence: ${echoed} of its ${mine.length} content words said while it stands or ${SAID_BACK} s before (${limit} or more is the voice's own); the captions say it again. Keep the one word or figure the beat turns on (data-said-ok where the line itself is the point)`);
    else if (mine.length > SAID_WORDS && heard.size >= SAID_HEARD && hits < SAID_SHARE * mine.length) out.push(`TEXT-SAID ${when}: ${line} stands while the voice says another sentence ("${spoken.map((w) => w.w).join(" ").slice(0, 60)}"): ${hits} of its ${mine.length} content words said (a line over ${SAID_WORDS} words needs ${limit}). Cut it to the words the voice leans on, or hold it in a pause (data-said-ok where it is read in a pause)`);
    if (out.length > before) said.add(r.text);
  }
  return out;
}
// A text this long or more (two words at least) is a line a viewer reads again; a gap this long (s) is it leaving and coming back.
const REPEAT_CHARS = 8, REPEAT_GAP = 0.5;
/**
 * REPEAT-TEXT lines: a readable text of the beat (`texts`: textsOf's rows) that leaves and comes back, or that another page
 * beat shows too (`others`: [{beat, texts}], their texts.json): the same chip or label on every beat reads as a template.
 */
function repeatNotes(texts, others = []) {
  const key = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim(), runs = new Map(), out = [];
  for (const r of texts || []) if (key(r.text).length >= REPEAT_CHARS && /\S\s+\S/.test(key(r.text))) (runs.get(key(r.text)) || runs.set(key(r.text), []).get(key(r.text))).push(r);
  const span = (r) => `${r.from.toFixed(2)}-${r.to.toFixed(2)} s`;
  for (const [k, rs] of runs) {
    rs.sort((a, b) => a.from - b.from);
    const back = rs.filter((r, i) => i && r.from - rs[i - 1].to >= REPEAT_GAP);
    const elsewhere = others.map((o) => ({ beat: o.beat, at: (o.texts || []).filter((r) => key(r.text) === k) })).filter((o) => o.at.length);
    if (!back.length && !elsewhere.length) continue;
    out.push(`REPEAT-TEXT ${span(rs[0])}: "${rs[0].text.slice(0, 60)}" ${[back.length ? `comes back at ${back.map(span).join(", ")}` : "", elsewhere.length ? `also stands on ${elsewhere.map((o) => `${o.beat} (${span(o.at[0])})`).join(", ")}` : ""].filter(Boolean).join(" and ")}: the same words on screen again read as a template (a source chip on every beat); show them once, where they matter`);
  }
  return out;
}

// Two texts standing together REPEAT_GAP s or more say one thing when their content words overlap this share of the smaller's,
// SAME_MIN words at least. The film's captions (hf-kit's #hf-cap, a row a word) are one text.
const SAME_SHARE = 0.8, SAME_MIN = 2, CAP = "#hf-cap";
// (a hero: a non-caption text in words, its type GLYPH of the short side or more, as GLYPH-SIZE measures; a figure is the reveal, never one)
const heroOf = (r, short) => !String(r.el || "").startsWith(CAP) && r.px >= GLYPH * short && /\p{L}/u.test(r.text);
/**
 * SAME-WORDS lines: the same line set twice in one frame (a title, its label, the caption box), read every 0.1 s on `texts`
 * (textsOf's rows) with `plain(text)` its content words. A caption beside a lone word or figure (SAME_MIN words or fewer:
 * the one the beat turns on) is no repeat, unless it is a hero in words (heroOf on a frame of short side `short`): then one
 * shared word that is SAME_SHARE of the hero's is the line twice. Nor is a text beside its own part (an element inside the
 * other) or its twin (their boxes overlapping over OVER). No data-*-ok passes it: those hid this.
 */
function sameNotes(texts, plain, short = 1080) {
  const rows = (texts || []).filter((r) => Number.isFinite(r.from) && Number.isFinite(r.to)), pairs = new Map();
  const area = (b) => (b[2] - b[0]) * (b[3] - b[1]), cut = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const end = Math.max(0, ...rows.map((r) => r.to));
  for (let i = 0; i * 0.1 <= end; i++) {
    const t = i * 0.1 + 1e-6, on = rows.filter((r) => r.from <= t && r.to > t), cap = on.filter((r) => String(r.el || "").startsWith(CAP));
    const shown = on.filter((r) => !cap.includes(r)).map((r) => ({ key: `${r.el}|${r.text}`, el: r.el, text: r.text, box: r.box, hero: heroOf(r, short) }));
    // (the caption's words in the order they came on)
    if (cap.length) shown.push({ key: CAP, el: CAP, cap: true, text: cap.sort((a, b) => a.from - b.from).map((r) => r.text).join(" ") });
    for (let a = 0; a < shown.length; a++) for (let b = a + 1; b < shown.length; b++) {
      const x = shown[a], y = shown[b];
      if (x.el && y.el && (x.el.startsWith(`${y.el} `) || y.el.startsWith(`${x.el} `))) continue;
      if (x.box && y.box && cut(x.box, y.box) > OVER * Math.min(area(x.box), area(y.box))) continue;
      const wx = new Set(plain(x.text)), wy = new Set(plain(y.text)), both = [...wx].filter((w) => wy.has(w)).length;
      const hero = (x.cap && y.hero) || (y.cap && x.hero);
      if (hero ? !both || both < SAME_SHARE * (x.cap ? wy : wx).size : both < SAME_MIN || both < SAME_SHARE * Math.min(wx.size, wy.size)) continue;
      if (!hero && ((x.cap && wy.size <= SAME_MIN) || (y.cap && wx.size <= SAME_MIN))) continue;
      const key = [x.key, y.key].sort().join("\n"), runs = pairs.get(key) || pairs.set(key, []).get(key), r = runs.at(-1);
      // (each its longest words while together: a caption comes on a word at a time)
      if (r && r.i === i - 1) Object.assign(r, { i, to: (i + 1) * 0.1, x: x.text.length > r.x.text.length ? x : r.x, y: y.text.length > r.y.text.length ? y : r.y, both: Math.max(r.both, both) });
      else runs.push({ i, from: i * 0.1, to: (i + 1) * 0.1, x, y, both, hero });
    }
  }
  const it = (o) => `${o.el ? `${o.el} ` : ""}"${o.text.slice(0, 60)}"`;
  return [...pairs.values()].flat().filter((r) => r.to - r.from >= REPEAT_GAP - 1e-6).sort((a, b) => a.from - b.from).slice(0, SMALL_LINES)
    .map((r) => `SAME-WORDS ${r.from.toFixed(2)}-${Math.min(r.to, end).toFixed(2)} s: ${it(r.x)} and ${it(r.y)} say one thing ${r.hero ? `(${r.both} of the hero's words in the caption): a hero over the caption saying it; turn the caption off under it (HF.shot's o.cap false), or drop the hero` : `(${r.both} content words shared, ${Math.round(SAME_SHARE * 100)}% of the smaller's is the limit): the same line twice in one frame; keep one, the caption carries what the voice says`}`);
}

/** Page beat `beat`'s texts (textsOf's rows, from the beat's own zero) in workspace `workDir`: its render's texts.json, else film render's out/film/<beat>.json; null when it has none. */
function pageTexts(workDir, beat) {
  for (const [f, k] of [[path.join(workDir, "public", "media", `hf-${beat}`, "texts.json"), null], [path.join(workDir, "out", "film", `${beat}.json`), "texts"]]) {
    try {
      const t = JSON.parse(fs.readFileSync(f, "utf8"));
      if (Array.isArray(k ? t[k] : t)) return k ? t[k] : t;
    } catch { /* none here */ }
  }
  return null;
}

/**
 * The picture tells from measureAt's `pics`, every sample (`found`: [[t, {pics}]]): a picture centred alone in rounded
 * corners or a rim (PICTURE-CARD), wearing a coloured glow (PICTURE-GLOW), each PIC_S at rest; a blurred copy of a picture
 * shown sharp beside it (PIC_S), or a blurred wall under words past WALL_S (BLUR-GROUND). Report-only (plan-visual 3). From
 * `bare`: a statement-size text on no picture past ALONE_S (TYPE-ALONE), unless the page draws in WebGL (`gl`), its picture unseen.
 */
function pictureNotes(found, gl = false) {
  const runs = new Map(), out = [];
  const file = (p) => `${p.e} ${String(p.s).split("/").pop().slice(0, 50)}`;
  const close = (o) => { if (o.to - o.from >= o.need - 1e-6) out.push(o); };
  const run = (key, code, need, i, t, p) => {
    const o = runs.get(key);
    if (o && o.i === i - 1) Object.assign(o, { i, to: t }, p.w?.length >= o.p.w?.length ? { p } : {});
    else { if (o) close(o); runs.set(key, { code, need, i, from: t, to: t, p }); }
  };
  found.forEach(([t, bad], i) => {
    const pics = bad.pics || [];
    for (const p of pics) {
      const hits = [];
      if (p.alone && p.wide < CARD_WIDE && Math.abs(p.cx - 0.5) <= CARD_MID && p.clear >= CARD_CLEAR && (p.radius >= CARD_RADIUS || p.ring)) hits.push(["PICTURE-CARD", PIC_S]);
      if (p.glow) hits.push(["PICTURE-GLOW", PIC_S]);
      if (p.solo && !gl) hits.push(["PICTURE-ALONE", ALONE_S + 0.1]);
      if (p.blur >= BLUR_COPY && pics.some((q) => q.s === p.s && q.blur < 1)) hits.push(["BLUR-GROUND copy", PIC_S]);
      else if (p.blur >= BLUR_WALL && p.share >= WALL_SHARE && p.under) hits.push(["BLUR-GROUND wall", WALL_S + 0.1]);
      for (const [code, need] of hits) run(`${code}|${p.e}|${p.s}`, code, need, i, t, p);
    }
    // (one element's words, a word a span, are one text: one run each element, its words as most of them stood)
    const by = new Map();
    for (const x of gl ? [] : bad.bare || []) { const y = by.get(x.e); if (!y) by.set(x.e, { e: x.e, w: [x.s], px: x.px }); else if (!y.w.includes(x.s)) { y.w.push(x.s); y.px = Math.max(y.px, x.px); } }
    for (const y of by.values()) run(`TYPE-ALONE|${y.e}`, "TYPE-ALONE", ALONE_S + 0.1, i, t, y);
  });
  for (const o of runs.values()) close(o);
  const when = (o) => `${o.from.toFixed(2)}-${o.to.toFixed(2)} s`;
  return out.sort((a, b) => a.from - b.from).slice(0, SMALL_LINES).map(({ code, p, ...o }) =>
    code === "PICTURE-CARD" ? `PICTURE-CARD ${when(o)}: ${file(p)} sits alone as a card: ${Math.round(p.wide * 100)}% of the width, centred (${p.cx}), clear of every edge, ${p.radius} px corners${p.ring ? ", a rim" : ""}: a picture centred, alone, framed is the card tell; run it to an edge, cut it to its subject (lift), or put it in a relation (a hand, a person, its place)`
      : code === "TYPE-ALONE" ? `TYPE-ALONE ${when(o)}: ${p.e} "${p.w.join(" ").slice(0, 60)}" (${p.px}px) stands on no picture for ${(o.to - o.from).toFixed(1)} s: type is the whole picture only on a turn, under ${ALONE_S} s; set it in the picture (over the thing the line is about, on its surface, behind its subject), or cut to the picture sooner`
      : code === "PICTURE-ALONE" ? `PICTURE-ALONE ${when(o)}: ${file(p)} is the frame's one picture for ${(o.to - o.from).toFixed(1)} s, nothing else drawn: one picture a frame is the owner's fail; build the scene (its subject cut out on a ground, a prop that acts, the words on a surface)`
      : code === "PICTURE-GLOW" ? `PICTURE-GLOW ${when(o)}: ${file(p)} wears a coloured glow (${p.glow.px} px, ${p.glow.c}): a picture glows only when it is a light`
        : `BLUR-GROUND ${when(o)}: ${file(p)} blurred ${p.blur} px ${code.endsWith("copy") ? "is a copy of a picture shown sharp beside it" : `fills ${Math.round(p.share * 100)}% of the frame under words for ${(o.to - o.from).toFixed(1)} s`}: a blurred copy is no depth and a blurred wall is no picture; show the thing itself, or a designed ground`);
}

/**
 * The warning lines from what measureAt found (`found`: [[t, {clip, small, ui, faces, hair, over, shown, top}, half]], the
 * whole beat at 10 Hz) and the page's loading faults, each naming its span, its element and words, its measure and its limit:
 * per element its first..last time at fault, at its worst while at fault (an entrance's first frames don't set it). The
 * legibility lines read the half-second samples (`half` not false); text over text, a word's dwell and travel and the
 * statement's size read every sample; a page drawing in WebGL (`gl`) holds its statement in the canvas, read from its stills, so
 * its DOM's largest words (a source chip) are no statement's size.
 */
function warningsOf(found, { W, H, safe, fonts = [], refused = [], errors = [], gl = false }) {
  const minPx = minPxOf(W), short = Math.min(W, H);
  const clips = new Map(), small = new Map(), quiet = new Map(), uis = new Map(), hairs = new Map(), faces = new Map(), overs = new Map(), tilts = new Map(), cuts = new Map(), runs = new Map(), done = [];
  let top = null, last = null, pieces = null, turned = new Map(), cutNow = new Map();
  const span = (map, [key, v], t) => { const o = map.get(key); if (!o) return map.set(key, { from: t, to: t, v }); o.to = t; if (v.k > o.v.k) o.v = v; };
  // (a text's travel between two samples, as px a 1/HF_FPS s page frame at least: over half its size, the film's blur stacks its frames as copies)
  const fast = [];
  for (const [t, bad, half] of found) {
    for (const x of bad.over || []) span(overs, x, t);
    if (last && t > last.t) {
      // (a run of text by its element and its place among that element's runs: one element split into runs, a phrase lifted
      // out of it, is several texts; a run whose words change as it moves, a counter, is still the one text)
      const keyed = (pos) => { const n = new Map(); return (pos || []).map((p) => { const i = n.get(p[0]) || 0; n.set(p[0], i + 1); return [`${p[0]}|${i}`, p]; }); };
      const was = new Map(keyed(last.pos).map(([key, [, x, y]]) => [key, [x, y]])), frames = (t - last.t) * HF_FPS;
      const movers = keyed(bad.pos).filter(([key, [, , , k]]) => was.has(key) && k > 0)
        .map(([key, [, x, y, k, s, e]]) => ({ s, e, k, px: Math.hypot(x - was.get(key)[0], y - was.get(key)[1]) / frames })).filter((m) => m.px > FAST_SHARE * m.k);
      if (movers.length) fast.push({ from: last.t, to: t, movers });
    }
    last = { t, pos: bad.pos };
    if (bad.top && (!top || bad.top.k > top.k)) top = { ...bad.top, t };
    if (bad.pieces && !pieces) pieces = { t, ...bad.pieces };
    // (a word's dwell: each run of samples it is readable in, closed when it is not)
    const now = new Map((bad.shown || []).map(([id, n, s, e]) => [id, { n, s, e }]));
    for (const [id, o] of runs) if (!now.has(id)) { done.push({ ...o, to: t }); runs.delete(id); }
    for (const [id, o] of now) if (!runs.has(id)) runs.set(id, { ...o, from: t, first: t === found[0][0] });
    if (half === false) continue;
    for (const x of bad.clip) span(clips, x, t);
    for (const x of bad.small) span(small, x, t);
    for (const x of bad.quiet || []) span(quiet, x, t);
    for (const x of bad.ui) span(uis, x, t);
    for (const x of bad.hair || []) span(hairs, x, t);
    for (const [f, s, e] of bad.faces || []) if (!faces.has(f)) faces.set(f, { t, s, e });
    // (at rest: the same turn two half-second samples running; a slam, a toss or a settling wobble turns between them)
    const was = turned;
    turned = new Map(bad.tilt || []);
    for (const [id, v] of turned) if (was.get(id)?.d === v.d) span(tilts, [id, v], t);
    // (cut at rest: two half-second samples running; a wipe or a mask reveals its words in less)
    const cutWas = cutNow;
    cutNow = new Map(bad.cut || []);
    for (const [id, v] of cutNow) if (cutWas.has(id)) span(cuts, [id, v], t);
  }
  const need = (n) => Math.max(DWELL_MIN, n / DWELL_CPS);
  // (a run open at either end of the beat may go on across its cut: only one wholly inside it is judged)
  const brief = done.filter((o) => !o.first && o.to - o.from < need(o.n) - 1e-6);
  const when = (o) => (o.from === o.to ? `${o.from.toFixed(2)} s` : `${o.from.toFixed(2)}-${o.to.toFixed(2)} s`);
  // (an element and its words, as a line names them)
  const it = (v) => `${v.e ? `${v.e} ` : ""}"${v.s}"`;
  // (consecutive fast steps are one move: its texts, its fastest)
  const moves = [];
  for (const f of fast) { const m = moves.at(-1); if (m && Math.abs(m.to - f.from) < 1e-6) { m.to = f.to; m.movers.push(...f.movers); } else moves.push({ ...f, movers: [...f.movers] }); }
  return [
    ...[...clips.values()].map((o) => `TEXT-CLIP ${when(o)}: ${it(o.v)} reaches ${o.v.k} px outside the safe area (x ${safe[0]}..${safe[2]}, y ${safe[1]}..${safe[3]}): the phone's edges and the captions cover it there; move it inside, or data-clip-ok where it bleeds off the frame on purpose`),
    ...[...small.values()].slice(0, SMALL_LINES).map((o) => `TEXT-SMALL ${when(o)}: ${it(o.v)} is at most ${o.v.k}px on screen (min ${minPx}px, ${MIN_PT} phone points): crop and push in, or set it larger`),
    ...(small.size > SMALL_LINES ? [`TEXT-SMALL and ${small.size - SMALL_LINES} more text elements below ${minPx}px`] : []),
    // (every silenced text, in one line: seen, never a list that buries the rest)
    ...(quiet.size ? [`SMALL-OK: ${quiet.size} text${quiet.size > 1 ? "s" : ""} marked data-small-ok under ${minPx}px, texture no one reads (never the words the voice says nor the brief's hero): ${[...quiet.values()].map((o) => `${it(o.v)} ${o.v.k}px ${when(o)}`).join("; ")}`] : []),
    ...moves.slice(0, SMALL_LINES).map((m) => { const top = m.movers.reduce((a, x) => (x.px / x.k > a.px / a.k ? x : a)); const n = new Set(m.movers.map((x) => x.s)).size; return `FAST-MOVE ${m.from.toFixed(2)}-${m.to.toFixed(2)} s: ${it(top)}${n > 1 ? ` and ${n - 1} more text(s) travel` : " travels"} at least ${Math.round(top.px)} px a page frame (1/${HF_FPS} s), over the ${Math.round(FAST_SHARE * top.k)} px limit (${Math.round(FAST_SHARE * 100)}% of its ${top.k}px type): the film's blur stacks its frames as stepped copies; ease the move, or shorten its travel`; }),
    ...[...cuts.values()].slice(0, SMALL_LINES).map((o) => `TEXT-CUT ${when(o)}: ${it(o.v)} is cut short ${o.v.how ? `by ${o.v.how}` : `by a box that clips it, ${o.v.k} px of it hidden (limit ${CROP_SLACK} px)`}: words cut mid-line read as a mistake; size the box to its words, or set fewer words`),
    ...[...tilts.values()].slice(0, SMALL_LINES).map((o) => `TILT ${when(o)}: ${it(o.v)} rests turned ${o.v.k} degrees (over ${TILT_DEG}): a label, slip, stamp or badge rests straight once it lands, and may turn only while it moves; set its rest to 0, or data-tilt-ok where it sits on something tilted in the shot`),
    ...[...hairs.values()].slice(0, SMALL_LINES).map((o) => `HAIRLINE ${when(o)}: ${it(o.v)} is weight ${o.v.w} at ${o.v.k}px (a weight of ${HAIR_W} or less needs ${2 * minPx}px): it breaks up on a phone and in the encode; set it heavier or larger`),
    ...[...faces].map(([f, o]) => `FONT-FALLBACK ${o.t.toFixed(2)} s: ${it(o)} asks first for ${f || "no face"}, which no @font-face of the page loaded: it shows in a system face; set it in the film's cast`),
    ...[...overs.values()].map((o) => `TEXT-OVER ${when(o)}: ${o.v.s} overlap ${o.v.k}% of the smaller's box (limit ${Math.round(OVER * 100)}%), both readable: they read as one word; cut from one to the other, or move one off (data-over-ok where the overlap is the point)`),
    ...brief.map((o) => `DWELL ${o.from.toFixed(2)}-${o.to.toFixed(2)} s: ${it(o)} is readable ${(o.to - o.from).toFixed(1)} s, under the ${need(o.n).toFixed(1)} s its ${o.n} characters need (1 s per ${DWELL_CPS} characters, at least ${DWELL_MIN} s; data-dwell-ok where a word ticks by on purpose)`),
    ...(pieces ? [`TEXT-PIECES ${pieces.t.toFixed(2)} s: ${it(pieces)} is set a character an element (${PIECES} or more readable ones; an odometer's columns, a hand-split line): the guard reads it as no text, so no size, overlap, dwell or texts.json sees it; split the line with HF.split, or name its whole in aria-label on the element that holds it`] : []),
    ...(top && top.k < GLYPH * short && !gl ? [`GLYPH-SIZE ${top.t.toFixed(2)} s: the largest words on the page, ${it(top)}, are at most ${top.k}px, ${((100 * top.k) / short).toFixed(1)}% of the frame's short side (floor ${Math.round(GLYPH * 100)}%, ${Math.round(GLYPH * short)}px): a statement holds 10-45% of it; set the words the beat turns on larger`] : []),
    ...pictureNotes(found, gl),
    ...[...uis.values()].map((o) => `UI-SMALL ${when(o)}: the capture ${o.v.s} is shown at most ${o.v.k}x its own pixels, filling ${o.v.share}% of the frame, so its ~${UI_PX}-px UI text lands at ${o.v.px}px (min ${minPx}px), unreadable on a phone: crop to the part the beat is about and show it at ${o.v.need}x or more (data-small-ok on a capture that is texture no one reads)`),
    ...(fonts.length ? [`FONT-FAILED at load: ${fonts.join(", ")}: an @font-face whose file did not load, so its text shows in a system face; point it at a face in fonts/ (the film's cast)`] : []),
    ...(refused.length ? [`REFUSED at load (outside the beat's copy): ${refused.slice(0, 5).join(" | ")}`] : []),
    ...(errors.length ? [`ERRORS at load: ${errors.slice(0, 5).join(" | ")}`] : []),
  ];
}

async function main() {
  // (--words=<the beat's spoken words>, anywhere: what data-small-ok may never cover)
  const argv = process.argv.slice(2), voiced = voicedOf(argv.find((a) => a.startsWith("--words="))?.slice(8));
  const [dir, chrome, size, box] = argv.filter((a) => !a.startsWith("--words="));
  const [W, H] = size.split("x").map(Number), safe = box.split(",").map(Number);
  const puppeteer = require("puppeteer-core"), http = require("http");
  const root = path.resolve(dir);
  const server = http.createServer((req, res) => {
    const f = path.resolve(root, `.${decodeURIComponent(new URL(req.url, "http://x").pathname)}`);
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(f).toLowerCase()] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const local = `http://127.0.0.1:${server.address().port}/`;
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox", "--disable-gpu", "--mute-audio"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    // (WebGL draws nothing here: in this Chrome's software GL an HF.world page's first draw held the page ~36 s, past the
    // wait below, and every seek redrew it; this read measures the DOM, and the stills show what a canvas draws)
    await page.evaluateOnNewDocument(() => {
      for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) for (const m of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements", "clear", "readPixels", "blitFramebuffer"]) if (C?.prototype[m]) C.prototype[m] = () => {};
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) { if (/^(webgl2?|experimental-webgl)$/.test(type)) window.__hfGl = true; return get.call(this, type, ...rest); };
    });
    const errors = [], refused = new Set();
    page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 160)));
    // (a refused or missing request is its own line, not an error twice)
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|Content Security Policy/.test(m.text())) errors.push(m.text().slice(0, 160)); });
    page.on("requestfailed", (r) => refused.add(r.url().replace(local, "").slice(0, 120)));
    page.on("response", (r) => { if (r.status() >= 400 && !r.url().endsWith("/favicon.ico")) refused.add(r.url().replace(local, "").slice(0, 120)); });
    await page.goto(`${local}index.html`, { waitUntil: "load", timeout: 30000 });
    await page.waitForFunction(() => window.__timelines && window.__timelines.main && typeof window.__timelines.main.getChildren === "function" && !window.__hfTimelinesBuilding, { timeout: 15000 });
    await page.evaluate(() => document.fonts.ready.then(() => null));
    const raw = await page.evaluate(() => {
      const tl = window.__timelines.main;
      const origin = tl.globalTime ? tl.globalTime(0) : 0;
      const label = (t) => (t instanceof Element ? (t.id ? `#${t.id}` : [t.tagName.toLowerCase(), ...t.classList].join(".")) : "an object");
      const skip = new Set(["duration", "delay", "ease", "stagger", "repeat", "yoyo", "overwrite", "immediateRender", "lazy", "paused", "reversed", "runBackwards", "startAt", "keyframes", "inherit", "data", "id", "callbackScope", "onStart", "onUpdate", "onComplete", "onRepeat", "onReverseComplete", "parent", "onInterrupt", "autoRevert", "smoothChildTiming", "transformOrigin", "force3D", "willChange"]);
      return tl.getChildren(true, true, false).flatMap((tw) => {
        const d = tw.totalDuration();
        const props = Object.keys(tw.vars || {}).filter((k) => !skip.has(k));
        if (!(d > 0) || !props.length || !tw.targets) return [];
        const start = tw.globalTime(0) - origin;
        return tw.targets().map((t) => ({ start, end: start + d, what: label(t), props }));
      });
    });
    const tweens = raw.filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start && w.start >= 0)
      .map((w) => ({ start: Math.round(w.start * 1000) / 1000, end: Math.round(w.end * 1000) / 1000, what: String(w.what).slice(0, 60), how: howOf(w.props) }))
      .sort((a, b) => a.start - b.start);
    // (a top-level const is no property of window: read by its bare name)
    const cues = await page.evaluate(() => (typeof CUES === "object" && CUES ? Object.fromEntries(Object.entries(CUES).filter(([, s]) => Number.isFinite(s) && s >= 0)) : null));
    // (film render's pages: window.__cues, [{t, kind, ...}] from the page's zero, set when its timeline is built)
    const filmCues = await page.evaluate(() => (Array.isArray(window.__cues) ? window.__cues : null));
    // (hf-kit's caption pages as the page shows them, for the gate's CAPTION-BREAK report)
    const caps = await page.evaluate(() => (Array.isArray(window.__caps) ? window.__caps : null));
    // (each page's line box in #root's px, its colour and shadow where it shows, for the gate's CAP-CONTRAST report)
    for (const c of caps || []) {
      if (!c.words?.length) continue;
      Object.assign(c, await page.evaluate((t) => {
        window.__timelines.main.seek(t, false);
        const root = document.getElementById("root"), box = [...document.querySelectorAll("#hf-cap .hf-capline")].find((b) => getComputedStyle(b).display !== "none");
        if (!root || !box) return {};
        const rg = document.createRange();
        rg.selectNodeContents(box);
        const r = rg.getBoundingClientRect(), R = root.getBoundingClientRect(), k = root.offsetWidth / R.width, cs = getComputedStyle(box);
        return { box: [r.left - R.left, r.top - R.top, r.width, r.height].map((v) => Math.round(v * k)), W: root.offsetWidth, fg: cs.color, shadow: cs.textShadow };
      }, (c.words[0].a + c.end) / 2));
    }
    const fonts = await page.evaluate(() => [...new Set([...document.fonts].filter((f) => f.status === "error").map((f) => f.family))]);
    const seconds = await page.evaluate(() => Math.max(window.__timelines.main.duration(), (window.HF && window.HF.seconds) || 0, Number(document.querySelector('[data-composition-id="main"]')?.getAttribute("data-duration")) || 0));
    // (a seek to the time the timeline already holds fires no onUpdate: parked a hair past 0, frame 0's per-frame hooks draw)
    await page.evaluate(() => { window.__timelines.main.seek(0.001, false); });
    // (a sweep of the whole beat at 10 Hz: its legibility read on the half seconds, a word's dwell and travel on all)
    const times = Array.from({ length: Math.floor(seconds * 10) + 1 }, (_, i) => i / 10);
    // (each CSS background picture's own size, read once: a crop of a capture is measured as the capture)
    const bg = await page.evaluate(async () => {
      const urls = new Set([...document.querySelectorAll("body *")].map((el) => /url\(["']?([^"')]+)["']?\)/.exec(getComputedStyle(el).backgroundImage)?.[1]).filter((u) => u && !u.startsWith("data:")));
      const out = {};
      await Promise.all([...urls].map((u) => new Promise((done) => { const im = new Image(); im.onload = () => { out[u] = [im.naturalWidth, im.naturalHeight]; done(); }; im.onerror = done; im.src = u; })));
      return out;
    });
    const minPx = minPxOf(W), found = [];
    for (const t of times) {
      await page.evaluate(async (t) => { window.__timelines.main.seek(t, false); await Promise.all([...document.images].filter((im) => !im.complete).map((im) => im.decode().catch(() => {}))); }, t);
      found.push([t, await page.evaluate(measureAt, [W, H, safe, minPx, bg, voiced, { hair: HAIR_W, over: OVER, pieces: PIECES, ui: UI_PX, tilt: TILT_DEG, slack: CROP_SLACK, ring: RING_PX, glow: GLOW_PX, chroma: CHROMA, glyph: GLYPH, cap: CAP, canvas: CANVAS_SHARE, mat: MAT_TEXT }]), Math.round(t * 10) % 5 === 0]);
    }
    // (each capture's crops on screen, once, with the first time seen: hfguard reads them against the capture's map of its words)
    const crops = new Map();
    for (const [t, bad] of found) for (const [src, r, e] of bad.crops || []) { const k = `${src} ${r.map((v) => Math.round(v / 8)).join(",")}`; if (!crops.has(k)) crops.set(k, { src: src.replace(local, ""), rect: r, t, e }); }
    console.log(JSON.stringify({ tweens, cues, filmCues, caps, texts: textsOf(found), crops: [...crops.values()], overs: oversOf(found, local), warnings: warningsOf(found, { W, H, safe, fonts, refused: [...refused], errors, gl: await page.evaluate(() => !!window.__hfGl) }) }));
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
}

if (require.main === module) main().catch((e) => { console.error(String(e.message || e).slice(0, 200)); process.exit(1); });

module.exports = { howOf, warningsOf, voicedOf, textsOf, oversOf, pageTexts, saidNotes, repeatNotes, sameNotes, blocksOf, OVER, CROP_SLACK, CROP_LINE, TILT_DEG };
