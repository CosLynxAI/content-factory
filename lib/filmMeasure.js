/**
 * What the factory measures on a rendered film (measureFilm), read back by the toolbox (node run.js check, edit read,
 * watch): a copied engine example, dead, sparse or flashing seconds, a camera that never travels among references
 * that do, one or two looks from end to end by its pixels, most of its moves on one ease, a
 * hook measured still, a film that reads as a slide deck, and the sound against its motion. selfCheck prints them as the
 * notes to fix.
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const { logger } = require("./util/log");
const novelty = require("./novelty");
const filmCheck = require("./filmCheck");
const pinned = require("./pinned");
const captions = require("./captions");
const motionPrint = require("./motionPrint");
const { journeyNotes, deadStills, recordedKits } = require("./journey");
const materialLedger = require("./materialLedger");
const { standInsOf, standInNotes } = require("./standIn");
const { bandingOf, bandingNotes } = require("./smooth");
const { focalOf, safeNotes } = require("./focal");
const editRead = require("./editRead");
const liftguard = require("./util/liftguard");
const { ownMaterial, modelAt, productDoms } = require("./director");
const looks = require("./looks");
const brand = require("./brand");
const breakdown = require("./breakdown");
const perception = require("./perception");
const sfx = require("./sfx");
const { howItDid } = require("./insights");
const { lookPrint, copyNotes, entryScenes, filmScenes, swapsOf, handoffNotes, nearLookNotes, typeNotes, SEED_LOOK } = require("./lookprint");
const { soundPlan } = require("./agentFinish");
const { probe } = require("./util/media");
const events = require("./events");
const mandatory = require("./mandatory");

/** The seconds of a measurement note ("14-15 s: ...") as [from, to]. */
const secondsOf = (note) => { const m = /^(\d+)(?:-(\d+))? s:/.exec(note); return m ? [Number(m[1]), Number(m[2] ?? m[1])] : null; };

/**
 * The renderer's legibility reports, as notes for the ledger and the judges: up to 6, labelled as found in the film.
 * They go with a pass, never force one.
 */
function legibilityNotes(reports) {
  return (reports || []).filter((l) => typeof l === "string" && l.trim())
    .map((l) => `legibility (in the film): ${l.replace(/^\s*legibility:\s*/, "").slice(0, 400)}`);
}

/** Line 1's spoken words [{w, start, end}], from a workspace's public/data/lyrics.json ([] without one). */
function hookWordsOf(workDir) {
  try {
    const lines = JSON.parse(fs.readFileSync(path.join(workDir, "public/data/lyrics.json"), "utf8")).lines;
    return (Array.isArray(lines) ? lines : []).filter((l) => l?.scene === 1).flatMap((l) => (Array.isArray(l.words) ? l.words : []));
  } catch { return []; }
}

/** Each script line's seconds in order ([{start, end}]: the sections s1..sN of a workspace's public/data/audio.json), or null. */
function linesOf(workDir) {
  try {
    const sections = JSON.parse(fs.readFileSync(path.join(workDir, "public/data/audio.json"), "utf8")).sections;
    const lines = (Array.isArray(sections) ? sections : []).filter((x) => /^s\d+$/.test(x?.name)).sort((a, b) => a.name.slice(1) - b.name.slice(1));
    return lines.length ? lines : null;
  } catch { return null; }
}

/** The music's beats in film seconds, from a workspace's public/data/audio.json ([] without one). */
function beatsOf(workDir) {
  try {
    const beats = JSON.parse(fs.readFileSync(path.join(workDir, "public/data/audio.json"), "utf8")).beats;
    return Array.isArray(beats) ? beats.filter(Number.isFinite) : [];
  } catch { return []; }
}

const median = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const pct = (x) => `${Math.round(x * 100)}%`;
// Measured with motionPrint (print v2) on the shelf's 54 films with a video: 0.25-1.70 landings
// a second (median 1.21), the camera travelling or drifting 0-94% of the time (median 34%) and standing 3-100%
// (median 38%), nothing moving 0-33% of it (median 1%), and 0-8 build-then-sit holds filling 0-33% of a film
// (median none; a third only in one 18 s diagram). A finished reel that reads as slides: 0.85 a
// second, the camera standing 83% of the time, nothing moving 16% of it, and five sits, four of them before
// its closing hold, filling 15% of it.
// Against the references (the shelf's medians when none has a print), a film is pointed out when it lands
// under PACE of their pace, when its camera's still, drift or travel share or its cut rate sits outside theirs (MOTION-OFF,
// motionPrint.offGold, against their medians), or holds still past HOLDS (and twice their median). A deck is named to the pass and the judge: DECK_SITS sits or more
// before its closing CLOSING_S (a closing hold is the payoff's), all its sits filling DECK_SIT_SHARE of it,
// or under DECK_PACE of the references' pace with the camera standing DECK_STANDS of the time. No shelf
// film is either, against the shelf's medians or any three of its films; that slide-deck reel is the first.
const PACE = 0.75, CAMERA = 0.5, HOLDS = 0.15;
const DECK_SITS = 3, CLOSING_S = 2, DECK_SIT_SHARE = 0.1, DECK_PACE = 0.6, DECK_STANDS = 0.75;
const MAX_SIT_NOTES = 4;
// A camera that never travels sends the film back once (`standing`): a film of STAND_S or more that makes no camera
// move to a new place, among references that each make one at least every TRAVEL_EVERY s, its camera standing more
// than theirs (their median) by STAND_MARGIN. Calibrated on the shelf's 55 committed prints
// (library/videos/*/motion.json), each film against every three-film set of the others (24,804 a film): no bound of
// the film's own holds, since 21 shelf films of 20 s or more never move the camera to a new place (recipe animations,
// promos, the flat 2D code reel), standing 19-93% of the time, and the battery reel's first film (74%, no move in 39.7 s) stands
// less than pm-celld-job-ownership-explainer (88%). Measured against its references instead: none of the 15 shelf
// films that travel trips it against any set; the 20 that never travel trip only against sets of three that all do
// (at most 455 of the 24,804); the battery reel's first film and its final film (52%) trip against its four
// references (1.0-5.3 moves every 20 s, standing 12-55%, median 31%), and the flat 2D code reel (38%, drifting 58%) does not.
const STAND_S = 20, TRAVEL_EVERY = 20, STAND_MARGIN = 0.15;

/**
 * What the film's motion print `p` says against its references' prints (`refs`: prints): {notes, deck,
 * standing}. One note per build-then-sit hold (its seconds first), and whole-film notes for a pace, a camera
 * or a stillness far from the references' (from the shelf's own medians when no reference has a print).
 * `deck`: the film reads as a slide deck (evidence for the pass and the judge); `standing`: its camera never travels
 * while its references' do, which sends it back once.
 */
function motionNotes(p, refs = []) {
  if (!p?.stats) return { notes: [], deck: false, standing: false };
  const s = p.stats;
  const known = refs.filter((r) => r?.stats);
  const theirs = (f) => median(known.map((r) => f(r.stats)));
  const pace = theirs((x) => x.perSecond) ?? 1.21, gap = theirs((x) => x.gapMedian);
  const holds = theirs((x) => x.holdShare) ?? 0.01;
  const notes = p.sits.slice(0, MAX_SIT_NOTES).map((x) => `${Math.floor(x.from)}-${Math.max(Math.floor(x.from) + 1, Math.ceil(x.to))} s: a build lands, then nothing moves for ${(x.to - x.from).toFixed(1)} s and the camera stands (a slide): carry the eye on (the camera travels on toward the next station, the next thing arrives as this one settles, or the hold creeps)`);
  const every = (r) => (r.seconds > 0 ? Math.round(((r.stats.moves || 0) * TRAVEL_EVERY * 10) / r.seconds) / 10 : 0);
  const stands = theirs((x) => x.cameraStill);
  // (the target's travel rate, the chosen reference's: the film travels under half of it while standing well over its camera)
  const rate = every({ seconds: p.seconds, stats: s }), bar = median(known.map(every));
  const standing = known.length >= 1 && bar >= 1 && p.seconds >= STAND_S && rate < CAMERA * bar && s.cameraStill > stands + STAND_MARGIN;
  if (standing) notes.push(`the film: in ${p.seconds} s its camera makes ${rate} moves to a new place every ${TRAVEL_EVERY} s and stands ${pct(s.cameraStill)} of the time, while the target's makes ${bar} (standing ${pct(stands)}): give each medium a camera that travels (its beats as stations on one sheet the camera moves between, a push through the subject into the next level, a follow with the carried object), never a new still frame for each line`);
  if (s.perSecond < PACE * pace) notes.push(`the film: something new lands ${s.perSecond} times a second (median gap ${s.gapMedian} s); the references land ${Math.round(pace * 100) / 100} a second${gap ? ` (median gap ${gap} s)` : ""}: land more inside each line, on the reference's rhythm (au.landings)`);
  // (the camera's still, drift and travel shares and the cut rate against the references' medians: MOTION-OFF, motionPrint.offGold)
  if (known.length) {
    const cpm = median(known.filter((r) => r.seconds > 0).map((r) => r.stats.cuts / (r.seconds / 60)));
    const gold = { seconds: cpm === null ? 0 : 60, stats: { cameraStill: stands, cameraDrift: theirs((x) => x.cameraDrift), cameraMove: theirs((x) => x.cameraMove), cuts: cpm ?? 0 } };
    for (const x of motionPrint.offGold(p, gold)) notes.push(`the film: MOTION-OFF ${x.note.replace("the gold's", "the references'")}: cut or hold still as the references do, never float the camera to fill`);
  }
  if (s.holdShare >= Math.max(HOLDS, 2 * holds)) notes.push(`the film: nothing moves at all ${pct(s.holdShare)} of the time (the references: ${pct(holds)})`);
  const before = p.sits.filter((x) => x.to < p.seconds - CLOSING_S).length;
  const deck = (before >= DECK_SITS && s.sitSeconds >= DECK_SIT_SHARE * p.seconds) || (s.perSecond < DECK_PACE * pace && s.cameraStill >= DECK_STANDS);
  return { notes, deck, standing };
}

// A look whose ground and hues the brand owns: sameLooks compares two of them on their rendering alone.
const brandOwnsLook = (sig) => {
  const k = brand.kit(), held = require("./seriesFormat").get().signature;
  const hexes = [...k.palette.map((p) => p.hex), held.accent, ...held.neutrals].filter(Boolean);
  const ground = looks.groundHex(sig);
  return hexes.length > 0 && (brand.owns({ hex: ground }, k) || require("./seriesFormat").owns({ hex: ground })) && looks.huesIn(sig, hexes);
};

/** The newest other reel's looks as the ledger keeps them (its final film's, else its first's) with its title; null for none. */
function lastLooks(id = null) {
  try {
    const it = novelty.recent().find((x) => x && x.id !== id && (x.craft?.final?.looks || x.craft?.first?.looks));
    return it ? { title: String(it.title || it.id), looks: it.craft.final?.looks || it.craft.first.looks, stats: it.stats } : null;
  } catch { return null; }
}

// The recent reels' looks a film's look is held beside (nearLookNotes), newest first.
const RECENT_LOOKS = 5;

/** The newest RECENT_LOOKS other reels' looks as the ledger keeps them: [{title, palette, fonts, type}] ([] when it cannot be read). */
function recentLooks(id = null) {
  try {
    return novelty.recent().filter((x) => x && x.id !== id && x.look?.measured?.palette).slice(0, RECENT_LOOKS).map((x) => ({ title: String(x.title || x.id), palette: x.look.measured.palette, fonts: x.look.fonts, type: x.look.measured.type }));
  } catch { return []; }
}

// The engine's seed look, read once.
let seedSrc = null;
const SEED_LOOK_SRC = () => { if (seedSrc === null) try { seedSrc = fs.readFileSync(SEED_LOOK, "utf8"); } catch { seedSrc = ""; } return seedSrc; };

// One ease on most moves is the generated-motion tell (the owner's Tallyline video: 369 of 400 eases one family). The film's mix of
// designed moves is held to the TARGET's (target.json's `motion`: the brand's own curves, which count as its language, and
// the mix of the target film's moves; else the target film's own measured moves from the shelf), and to these floors with no target.
const EASE_TOP = 0.4, EASE_FADE = 0.5, EASE_UP = 0.6, EASE_ONE_DIR = 0.8, EASE_MIN = 8, DIRECTED_MIN = 6;
// Over the target's own value by this much is a tell (the share of the most used curve, of opacity-only entrances, of rises, of one direction).
// (stops: a move that stops dead part-way. Measured: the 8 calibration gold films read 0.04-0.15 a move and
// a film whose every three-key path stops at its middle key reads 1.0, its pass-through twin 0. Gold differs from gold by up to
// 0.11, so ours is held to the target's rate by 0.15, or to 0.30 with none: twice the gold's worst, a third of the known-bad)
const EASE_MARGIN = { top: 0.05, family: 0.15, fade: 0.2, up: 0.2, dir: 0.2, stops: 0.15, same: 0.1, stagger: 0.1 }, EASE_STOPS = 0.15;
// One move copied everywhere: the share of the moves on the same curve for the same length (within 2 frames), and of the gaps between
// moves starting within 0.5 s of each other that are one stagger (within a frame). Calibrated on the 97 gold films with
// 8 moves or more: the same move median 0.11, p90 0.18, worst 0.32; one stagger median 0.47, p90 0.60, worst 0.74.
const EASE_SAME = 0.4, EASE_STAGGER = 0.8;
// The pixel fit splits one curve between its neighbours (a film whose every move is out-cubic measures 38% out-quad, 30% out-cubic:
// the proof render, tests/exitRender.test.js), so the family is held too: one family (all decelerating, all accelerating, all in-out)
// over EASE_FAMILY of the moves. Calibrated on the 97 gold films with 8 moves or more: median 0.48, p90 0.61, two
// short films (21 and 38 moves) over 0.7; the one-curve proof film 0.78.
const EASE_FAMILY = 0.7;
const familyOf = (e) => (/^in-out-/.test(e) ? "in-out" : /^out-/.test(e) ? "out" : /^in-/.test(e) ? "in" : e);
// (no overshoot note: gold measured "no overshoot anywhere" by eye, but the pixel fit reads spring or back on a median 15%,
// p90 25% of the eased moves of the 97 gold films with 8 or more, and 60% of their element moves run past frame 7: neither is
// near 0, so an overshoot or slow-entrance note stays off until a measure tells a thrown thing from a card)

/** The mix of a film's designed moves (`events`: measure's, or a shelf film's moments' motion): { n, top, topEase, ease, fade, up, dir, directed, long (the moves of 6 frames or more), stops (their unplanned stops a move: breakdown.stopsOf), same (the share on one curve for one length) and sameAs, stagger (the share of close gaps that are one stagger), gaps and gap (frames) }. */
function mixOf(events) {
  const moves = (events || []).filter((e) => e && e.part !== "subject");
  // (a linear move is no ease: a drift at constant speed is not the one-curve tell)
  const eases = moves.filter((e) => e.ease && e.ease !== "linear" && e.kind !== "reveal"), counts = {};
  for (const e of eases) counts[e.ease] = (counts[e.ease] || 0) + 1;
  const [topEase, top] = Object.entries(counts).sort((x, y) => y[1] - x[1])[0] || ["", 0];
  const families = {};
  for (const [k, n] of Object.entries(counts)) families[familyOf(k)] = (families[familyOf(k)] || 0) + n;
  const [topFamily, inFamily] = Object.entries(families).sort((x, y) => y[1] - x[1])[0] || ["", 0];
  const long = moves.filter((e) => e.frames >= 6), stopped = long.reduce((n, e) => n + (Number.isFinite(e.stops) ? e.stops : e.per_frame ? breakdown.stopsOf(e.per_frame) : 0), 0);
  const directed = moves.filter((e) => (e.kind === "pan" || e.kind === "travel") && Number.isFinite(e.dir));
  const sector = (d) => (d <= -45 && d >= -135 ? "up" : d >= 45 && d <= 135 ? "down" : Math.abs(d) < 45 ? "right" : "left");
  const dirs = {};
  for (const e of directed) dirs[sector(e.dir)] = (dirs[sector(e.dir)] || 0) + 1;
  // (the histograms of length and stagger: the most common signature within 2 frames, the most common gap within one, at 30 fps)
  const modal = (xs, key, near) => xs.reduce((b, x) => { const n = xs.filter((y) => near(key(x), key(y))).length; return n > b.n ? { n, x } : b; }, { n: 0, x: null });
  const timed = eases.filter((e) => Number.isFinite(e.frames));
  const sig = modal(timed, (e) => e, (a, b) => a.ease === b.ease && Math.abs(a.frames - b.frames) <= 2);
  const starts = moves.map((e) => e.t0 ?? e.at?.[0]).filter(Number.isFinite).sort((a, b) => a - b);
  const gaps = starts.slice(1).map((t, i) => Math.round((t - starts[i]) * 30)).filter((g) => g > 0 && g <= 15);
  const gap = modal(gaps, (g) => g, (a, b) => Math.abs(a - b) <= 1);
  return {
    same: timed.length ? sig.n / timed.length : 0, sameAs: sig.x ? { ease: sig.x.ease, frames: sig.x.frames } : null,
    gaps: gaps.length, stagger: gaps.length ? gap.n / gaps.length : 0, gap: gap.x,
    n: eases.length, topEase, top: eases.length ? top / eases.length : 0, ease: counts, topFamily, family: eases.length ? inFamily / eases.length : 0,
    fade: moves.length ? moves.filter((e) => e.kind === "reveal").length / moves.length : 0,
    directed: directed.length, up: directed.length ? (dirs.up || 0) / directed.length : 0, dir: directed.length ? Math.max(0, ...Object.values(dirs)) / directed.length : 0,
    long: long.length, stops: long.length ? stopped / long.length : 0,
  };
}

/**
 * THE TARGET's motion bar: { curves, mix }, or null with neither. `curves` are the brand's own (the named curves of target.json's
 * `motion` and of the brand kit's `motion`, measured from its own films or sent as an export: its language, never a tell); `mix` the
 * share of each curve, direction and entrance by target.json's `motion`, else the target film's measured moves on the shelf, else the
 * brand's own films' mix.
 */
function targetMotion(slug = require("./filmBar").target()?.slug) {
  const t = require("./filmBar").target();
  const kit = require("./brand").kit().motion;
  const curves = [...new Set([...(t?.motion?.curves || []), ...Object.values(kit?.curves || {}).map((c) => c?.ease).filter(Boolean)])];
  let mix = t?.motion?.mix || null;
  if (!mix && slug) {
    try {
      const bd = JSON.parse(fs.readFileSync(path.join(require("./library").LIB, "videos", slug, "breakdown.json"), "utf8"));
      const shelf = mixOf((bd.moments || []).flatMap((m) => m.motion || []));
      if (shelf.n) mix = shelf;
    } catch { /* no breakdown on the shelf */ }
  }
  mix ||= kit?.mix?.n ? kit.mix : null;
  return curves.length || mix ? { curves, mix } : null;
}

/**
 * What the film's code calls (the scene files it plays, lookprint.filmScenes: never the examples it leaves unplayed; EASE.x,
 * ease.x, GSAP `ease:` strings; spring(, act(, follow(): { text: "EASE.enter x45, spring( x2", top: [the most called curve,
 * its calls], total: the curve calls }, the most used first; no text with none.
 */
function sourceMix(workDir) {
  const counts = new Map();
  const add = (k, n = 1) => counts.set(k, (counts.get(k) || 0) + n);
  for (const { src } of filmScenes(workDir)) {
    for (const m of src.matchAll(/\b(EASE|ease)\.(\w+)/g)) add(`${m[1]}.${m[2]}`);
    for (const m of src.matchAll(/\bease\s*:\s*['"]([\w.-]+)['"]/g)) add(`ease: ${m[1]}`);
    for (const k of ["spring", "act", "follow"]) add(`${k}(`, (src.match(new RegExp(`(?<![\\w.])${k}\\(`, "g")) || []).length);
  }
  const all = [...counts].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]), curves = all.filter(([k]) => !/\($/.test(k));
  return { text: all.slice(0, 6).map(([k, n]) => `${k} x${n}`).join(", "), top: curves[0] || ["", 0], total: curves.reduce((n, [, c]) => n + c, 0) };
}

/**
 * The ease-variety notes from a film's measured breakdown (lib/breakdown.js measure: `events`, `ease` counts, `landings`) held to
 * the target's mix (`target`: targetMotion()): { one, notes }. A curve over the target's most used one by EASE_MARGIN.top (0.4 with no
 * target), one of the brand's own curves excepted, else one family of curves over EASE_FAMILY (or the target's by EASE_MARGIN.family); opacity-only entrances, rises from below and one direction of entry over the target's
 * share by their margins (0.5, 0.6 and 0.8 with no target).
 * `source` (sourceMix) sits beside them as what the code calls.
 */
function easeNotes(b, { target = null, source = null } = {}) {
  if (!b) return { one: false, notes: [] };
  const mix = mixOf(b.events || []), t = target?.mix || null, own = new Set(target?.curves || []);
  // (a target mix that lacks a share, a brand kit's written before it was measured, holds that share to the floor)
  const limit = (k, floor) => (Number.isFinite(t?.[k]) ? Math.max(t[k], 0) + EASE_MARGIN[k] : floor);
  const said = [];
  if (mix.n >= EASE_MIN && mix.top > limit("top", EASE_TOP) && !own.has(mix.topEase)) {
    const at = (b.landings || []).filter((l) => l.ease === mix.topEase).map((l) => l.t.toFixed(1));
    said.push(`${Math.round(mix.top * 100)}% of its ${mix.n} measured moves ease the same way (${mix.topEase}), landing at ${at.slice(0, 12).join(", ")}${at.length > 12 ? "..." : ""} s${t ? `, where the target's most used curve is ${Math.round(t.top * 100)}%` : ""}: one curve on everything is the generated-motion tell. Let what moves choose its curve: an entrance fast out and settled square or cut in with no tween, the camera's long in-out, a thing thrown or dropped meeting its mark at speed`);
  } else if (mix.n >= EASE_MIN && mix.family > (t ? Math.max(EASE_FAMILY, (t.family ?? t.top) + EASE_MARGIN.family) : EASE_FAMILY) && ![...own].some((c) => familyOf(c) === mix.topFamily)) {
    const of = Object.keys(mix.ease).filter((k) => familyOf(k) === mix.topFamily).join(", ");
    said.push(`${Math.round(mix.family * 100)}% of its ${mix.n} measured moves ease the same way (${mix.topFamily}: ${of})${t?.family >= 0 ? `, where the target's most used family is ${Math.round(t.family * 100)}%` : ""}: one curve on everything is the generated-motion tell. Let what moves choose its curve: an entrance fast out and settled square or cut in with no tween, the camera's long in-out, a thing thrown or dropped meeting its mark at speed`);
  }
  // (the code's own count: one curve on most of its easing calls, whatever the pixels fit)
  const [sTop, sN] = source?.top || ["", 0], sShare = source?.total ? sN / source.total : 0, sName = sTop.replace(/^(?:EASE|ease)\./, "");
  if (source?.total >= EASE_MIN && sShare > limit("top", EASE_TOP) && !own.has(sName) && !said.length) said.push(`${Math.round(sShare * 100)}% of its ${source.total} easing calls in the code are one curve (${sTop}): one curve on everything is the generated-motion tell. Let what moves choose its curve: an entrance fast out and settled square or cut in with no tween, the camera's long in-out, a thing thrown or dropped meeting its mark at speed`);
  if (mix.long >= EASE_MIN && mix.stops > (Number.isFinite(t?.stops) ? t.stops : EASE_STOPS) + EASE_MARGIN.stops) said.push(`${Math.round(mix.stops * mix.long)} stops in its ${mix.long} measured moves of 6 frames or more (${mix.stops.toFixed(2)} a move${Number.isFinite(t?.stops) ? `, the target's ${t.stops.toFixed(2)}` : ""}): a move stops dead part-way, at a key of a path (speed under a tenth of its mean for 2 frames or more, then it goes on the same way), which reads as made by a template. Pass the interior keys at speed (Cam2D and keys() do: a key stops only with "still" or "hold") and stop only where the beat asks for a hold`);
  if (mix.n >= EASE_MIN && mix.same > limit("same", EASE_SAME) && !own.has(mix.sameAs.ease)) said.push(`${Math.round(mix.same * 100)}% of its ${mix.n} measured moves are one move (${mix.sameAs.ease} over about ${mix.sameAs.frames} frames)${t?.same >= 0 ? `, the target's ${Math.round(t.same * 100)}%` : ""}: one curve for one length on everything is web animation. An entrance lands in a few frames and the camera takes the long ease; followers start a frame or two behind the hero`);
  if (mix.gaps >= EASE_MIN && mix.stagger > limit("stagger", EASE_STAGGER)) said.push(`${Math.round(mix.stagger * 100)}% of the ${mix.gaps} gaps between moves starting together are one stagger (${mix.gap} frames)${t?.stagger >= 0 ? `, the target's ${Math.round(t.stagger * 100)}%` : ""}: everything lands on one count. Stagger by where things are and what they weigh (motion.ts stagger), the hero first, and key the next move before the last one ends`);
  const moves = (b.events || []).filter((e) => e && e.part !== "subject").length;
  if (moves >= EASE_MIN && mix.fade > limit("fade", EASE_FADE)) said.push(`${Math.round(mix.fade * 100)}% of its ${moves} designed moves are opacity-only entrances (a fade, no motion vector)${t ? `, the target's ${Math.round(t.fade * 100)}%` : ""}: let things arrive with a direction and a weight`);
  if (mix.directed >= DIRECTED_MIN && mix.up > limit("up", EASE_UP)) said.push(`${Math.round(mix.up * 100)}% of its ${mix.directed} directed moves rise from below${t ? `, the target's ${Math.round(t.up * 100)}%` : ""}: vary where things come from`);
  else if (mix.directed >= DIRECTED_MIN && mix.dir > limit("dir", EASE_ONE_DIR)) said.push(`${Math.round(mix.dir * 100)}% of its ${mix.directed} directed moves go one way${t ? `, the target's ${Math.round(t.dir * 100)}%` : ""}: vary the direction things enter and leave by`);
  if (!said.length) return { one: false, notes: [] };
  return { one: true, notes: said.map((x) => `the film: ${x}${source?.text ? ` (the code calls ${source.text})` : ""}`) };
}

// The gold move a line says it takes (out/steal.md: the strip it watched, <slug>-<from>-<to>.jpg, else "<slug> <from>-<to> s")
// is held to the line's seconds only by its main move of GOLD_FRAMES or more: a short move's ease fit is noise, and on
// two past reels the whole compare flagged 13 of 14 lines (the fine compare is the agent's: watch.js --against).
const GOLD_FRAMES = 6;
const STRIP_CITED = /(gold-[a-z0-9-]+?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\.jpe?g/;
const SECONDS_CITED = /(gold-[a-z0-9-]*[a-z0-9])\s+(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*s\b/;

/** The gold moment each line of out/steal.md cites: Map(line -> { slug, from, to }). */
function stealMoments(text) {
  const out = new Map();
  for (const m of String(text || "").matchAll(/^\s*(\d+)\.\s(.*)$/gm)) {
    const c = STRIP_CITED.exec(m[2]) || SECONDS_CITED.exec(m[2]);
    if (c && !out.has(Number(m[1]))) out.set(Number(m[1]), { slug: c[1], from: Number(c[2]), to: Number(c[3]) });
  }
  return out;
}

/** A move's fastest frame, in shares of the frame for a travel (`size`: the film's [w, h]). */
const peakOf = (x, size) => Math.max(0, ...x.per_frame.map(Math.abs)) / (x.unit === "px/frame" ? size[0] / 100 : 1);
const moveWords = (x) => `${x.part} ${x.kind} ${x.ease} over ${x.frames} f${x.factor ? ` (x${x.factor}/f)` : ""}`;

/**
 * Each line whose chosen gold move is not in its seconds: the gold moment out/steal.md cites for it (`steal`, its text;
 * stealMoments), its main move from the gold film's breakdown.json (the fastest of GOLD_FRAMES or more), against the
 * moves `drawn` (breakdown.measure of the film) measured in the line's seconds (`lines`: linesOf, each to the next
 * line's start): no move of that part and kind there, or a spin the gold carries across its cut that no move here
 * carries. Notes for the pass and the judge, never a pass of their own; [] where nothing is cited or the gold has no
 * breakdown.
 */
function lineNotes(drawn, steal, lines, lib = require("./library").LIB) {
  if (!drawn?.moments || !lines?.length) return [];
  const out = [];
  for (const [n, g] of stealMoments(steal)) {
    const line = lines[n - 1];
    if (!line) continue;
    let gb = null;
    try { gb = JSON.parse(fs.readFileSync(path.join(lib, "videos", g.slug, "breakdown.json"), "utf8")); } catch { continue; }
    const size = gb.size || [1920, 1080];
    const main = (gb.moments || []).filter((m) => m.at[0] < g.to && m.at[1] > g.from).flatMap((m) => m.motion || [])
      // (a filmed person's own movement is nothing a line builds)
      .filter((x) => x.kind !== "reveal" && x.part !== "subject" && x.frames >= GOLD_FRAMES).sort((a, b) => peakOf(b, size) - peakOf(a, size))[0];
    if (!main) continue;
    const a = Number(line.start), b = Number(lines[n]?.start ?? drawn.seconds);
    const ours = drawn.moments.filter((m) => m.at[0] < b && m.at[1] > a).flatMap((m) => m.motion || []);
    const same = ours.filter((x) => x.part === main.part && x.kind === main.kind);
    const miss = !same.length ? `no ${main.part} ${main.kind} at all` : main.carried && !same.some((x) => x.carried) ? `its ${main.kind} stops at the cut, where the gold's carries across it` : "";
    if (!miss) continue;
    const here = ours.filter((x) => x.kind !== "reveal").sort((p, q) => peakOf(q, drawn.size) - peakOf(p, drawn.size)).slice(0, 3).map(moveWords);
    out.push(`${Math.floor(a)}-${Math.ceil(b)} s: line ${n} takes ${g.slug} ${g.from}-${g.to} s (out/steal.md), whose main move is a ${moveWords(main)}${main.carried ? ", carried across its cut" : ""}; measured in these seconds: ${miss}${here.length ? ` (the moves here: ${here.join("; ")})` : ""}: build the move it takes, or write in out/steal.md what this line takes instead (watch.js out/hero.muted.mp4 --at ${a.toFixed(1)}-${Math.min(b, a + require("./watch").MAX_WINDOW).toFixed(1)} --against ${g.slug}@${g.from}-${g.to})`);
  }
  return out;
}

/**
 * How the film builds and lands against the gold moments its lines take (lib/perception.js distance: each line's energy
 * and hit beside its gold moment's, and the whole film's cuts against the most-cited gold's), from the same measure
 * `drawn`: { notes (timed, for the pass and the judges: evidence, never a pass of their own), line (one for the cue
 * sheet: what was compared and the main finding) }. Empty where nothing is cited or the gold's breakdown has no tension yet.
 */
function goldDistance(drawn, steal, lines, lib = require("./library").LIB) {
  if (!drawn?.tension || !lines?.length) return { notes: [], line: "" };
  const bySlug = new Map();
  for (const [n, g] of stealMoments(steal)) {
    const line = lines[n - 1];
    if (!line) continue;
    const pair = { line: n, from: Number(line.start), to: Number(lines[n]?.start ?? drawn.seconds), gfrom: g.from, gto: g.to };
    bySlug.set(g.slug, [...(bySlug.get(g.slug) || []), pair]);
  }
  const findings = [], compared = [];
  [...bySlug].sort((a, b) => b[1].length - a[1].length).forEach(([slug, pairs], k) => {
    let bd = null;
    try { bd = JSON.parse(fs.readFileSync(path.join(lib, "videos", slug, "breakdown.json"), "utf8")); } catch { return; }
    if (!bd?.tension) return;
    compared.push(slug);
    findings.push(...perception.distance(drawn, { slug, bd }, pairs).filter((f) => k === 0 || f.component !== "rhythm"));
  });
  if (!compared.length) return { notes: [], line: "" };
  const major = findings.filter((f) => f.severity === "major");
  const notes = findings.map((f) => `${f.text} (measured: weigh it against the concept)`);
  const line = `Against its gold (${compared.join(", ")}): ${findings.length ? `${findings.length} difference${findings.length === 1 ? "" : "s"} in how lines build and land, ${major.length} major${major.length ? `; the first: ${major[0].text}` : ""}` : "each line builds and lands as the gold moment it takes"}.`;
  return { notes, line };
}

// A film that reads as a slide deck, as the pass and the judge are told it; and the deck's and the journey's notes the
// send judge is shown, at most.
const DECK_NOTE = "the film: it reads as a slide deck (a build lands, then the frame sits, line after line; its sits are named by their seconds): carry each line's motion into the next";
const MAX_EVIDENCE = 8;

// The measured classes that send a film back: a dead foot, and a read zone with almost
// nothing in it (the caption would be the only thing to look at). Every other measure is a warning.
const FORCING = ["dead", "sparse"];
const WARNING = ["blown"];
const bySecond = (x, y) => (secondsOf(x)?.[0] ?? 0) - (secondsOf(y)?.[0] ?? 0);

/**
 * One measure of the film in its own try (a measurement that fails to run is a note, and the run
 * goes on): one that throws or gives nothing (no ffmpeg, a film that will not decode, a file it reads malformed, a null it
 * did not expect) finds nothing (`none`), and its failure is a note on the run's record and report with its error
 * (events.unmeasured). The film and every file beside it stay.
 */
function safe(what, fn, none = []) {
  try { return fn() ?? none; } catch (e) {
    const events = require("./events");
    events.unmeasured(events.current() || "film", `the film's ${what} were not measured`, String(e?.message || e));
    return none;
  }
}

/**
 * The render's strobe runs (sidecar `strobe`, engine.ts strobeCheck): frames whose tiles jumped with no motion blur. A page
 * beat's are left out: its frames come rendered (filmCheck.pageSpans), so the engine's sub-frame fix cannot reach them, and its
 * gate warns of a fast move itself (hf-tweens FAST-MOVE).
 */
function strobeNotes(sidecar) {
  const pages = filmCheck.pageSpans(sidecar);
  return (Array.isArray(sidecar?.strobe) ? sidecar.strobe : []).filter((x) => x && Number.isFinite(x.t) && !pages.some(([a, b]) => x.t >= a && x.t < b)).map((x) => ({ kind: "finish", seconds: Math.floor(x.t), change: `${Math.floor(x.t)}-${Math.ceil(x.t + (x.frames || 1) / 30)} s: ${x.frames || 1} frame${x.frames > 1 ? "s" : ""} jump with no motion blur (${x.tiles} tiles move a long way between frames and their sub-frames agree): draw the mover at the sub-frame time (layer.subframe(f.t), stale() keyed on it), never once a frame` }));
}

// A lift whose edge band is the plate's colour on this share of it took its background with it (liftguard.leakOf).
const LEAK_SHARE = 0.6, LEAK_BAND = 200;

/** The lifted subjects on screen (public/media/<name>.cut.png drawn, with its plate) whose cut carries the background at its edge. */
function leakNotes(workDir, sidecar) {
  const drawn = sidecar?.media?.drawn || {}, out = [];
  let files = [];
  try { files = fs.readdirSync(path.join(workDir, "public/media")).filter((f) => /\.cut\.png$/.test(f)); } catch { return []; }
  for (const f of files) {
    const name = f.replace(/\.cut\.png$/, ""), plate = path.join(workDir, "public/media", `${name}.plate.png`);
    const secs = Object.entries(drawn).filter(([k]) => k === `media/${f}`).flatMap(([, v]) => v);
    if (!secs.length || !fs.existsSync(plate)) continue;
    const r = liftguard.leakOf(path.join(workDir, "public/media", f), plate);
    if (r && r.band >= LEAK_BAND && r.leak >= LEAK_SHARE) out.push({ kind: "material", seconds: Math.min(...secs), change: `${Math.min(...secs)}-${Math.max(...secs) + 1} s: the cut-out ${name} carries its background at its edge (${Math.round(r.leak * 100)}% of its edge is the plate's own colour): cut it again (node run.js lift ... --box or --poly round the subject) or place it as a card` });
  }
  return out;
}

/**
 * What a rendered film measures: its seconds in each class (filmCheck), its seconds of dead air, the
 * renderer's legibility reports (from the film's notes; null for a render that kept none), its sound
 * cues that land on nothing, its single-frame pops, its motion against the references' (`refs`: the reel's
 * references, with their motion prints), and the notes the agent is given: `notes` (dead and sparse
 * seconds, seconds that flash a seizure could follow)
 * force a pass; `cueNotes` (a film that builds and then sits like a slide deck, `deck`, the hook's
 * measurements, filmCheck.hookNotes, blown seconds, dead air, build-then-sit holds,
 * a pace, a camera or a stillness far from the references', sound cues on nothing, a metronome cut, a last
 * frame that does not loop, single-frame pops, the renderer's legibility reports) only go with one. The
 * film's motion print is written beside it (motion.json) and drawn as motion.png, which the judges look
 * at beside the references' strips; `print` is that print (null when the film cannot be read), and
 * `standing` says its camera never travels while its references' do (motionNotes), which forces a pass.
 * `journey` is the journey the render took against `treatment`'s plan (journey.js, each timeline entry's
 * medium checked against the kit its scene uses, lookprint.entryScenes, and each line's planned kit, else its medium,
 * against what draws in its seconds, with the kit out/steal.md says it was built in): its notes go with a pass, with `journey.short` (fewer kinds of picture than the plan needs),
 * and `journey.flat` (a picture that changes too seldom) kept for the record (the joins are the cut print's, lib/cuts.js). `evidence` (the deck's note and the journey's, at most MAX_EVIDENCE) is what the send
 * judge is shown of them: a hint, never a pass of its own. `looks` is what its pixels show of its looks (looks.js, as the ledger keeps it: the count
 * and the longest looks' signatures; null when it cannot be read); `oneEase` (over EASE_SHARE of its measured
 * moves on one curve: easeNotes, its note among the cueNotes) forces a pass; `sameLooks` (config.film.sameLooks of its seconds in the
 * looks of `last`, the newest other reel's: lastLooks(id), `id` this reel's ledger id; looks whose ground and hues the brand
 * owns compared on their rendering alone) is a note with how that reel did.
 * `handoff` counts the planned-vs-drawn notes the code gives (lookprint.handoffNotes: an engine import never drawn with, a
 * thing out/treatment.md calls gone still drawn; a line whose swap it declares gets no journey note), `nearLook` the notes
 * on a look kept at the engine's seed or beside `recents` (recentLooks): cue notes both, never a pass. `form` is the film's form by
 * name: one that ends has no loop (loopNote) and its close is held clear for 1.5 s to the last frame (closeNote, an exit note).
 */
function measureFilm(film, { refs = [], treatment = null, form: formName = null, id = null, last = lastLooks(id), recents = recentLooks(id) } = {}) {
  // (a Build film, `film join`'s: its log beside the silent cut, legibility read per beat at render, the mix checked by `sound`)
  const joined = path.join(path.dirname(film), "film-silent.mp4");
  const built = !fs.existsSync(`${film}.json`) && fs.existsSync(`${joined}.json`);
  const sidecar = sidecarOf(built ? joined : film);
  // (a form that ends holds its close to the last frame and never loops: lib/forms.js ends)
  const form = require("./forms").FORMS[formName] || null;
  const legibility = sidecar.legibility ?? null;
  const reports = Array.isArray(sidecar.legibilityNotes) ? sidecar.legibilityNotes : [];
  // (every measure below in its own try, safe: one that fails is a note, never the end of a finished film)
  const pin = safe("pinned chrome", () => pinnedOf(film, sidecar), null);
  const audit = safe("dead, sparse and blown seconds", () => auditOf(film, sidecar, pin));
  const steps = safe("still seconds", () => filmCheck.spareHolds(filmCheck.stillAudit(film), sidecar));
  const still = safe("holds", () => filmCheck.stillNotes(steps), { seconds: 0, notes: [] });
  let cues = null;
  try { cues = JSON.parse(fs.readFileSync(path.join(path.dirname(film), "cues.json"), "utf8")); } catch { /* no cues */ }
  const print = safe("motion print", () => motionPrint.printOf(film), null);
  // (what lands where nothing moves, each cue where the mix places it (an anchored one on its picture as rendered), how
  // the sound the mix will play sits on the beat and where its heroes stand: lib/sfx.js designRead of the mix's own plan,
  // soundPlan, the cue sheet's head; and the sound milestone's exit items)
  const seconds = cues && Number(cues.seconds) > 0 ? Number(cues.seconds) : steps.length ? steps[steps.length - 1].t : 0;
  const planned = cues && !built ? safe("sound plan", () => soundPlan({ film, cues, seconds, print }), null) : null;
  const spotted = planned?.spotting;
  const sound = cues ? [...safe("sound cues", () => filmCheck.cueNotes(film, planned?.cues || cues)), ...(planned ? safe("sound design", () => sfx.designNotes(sfx.designRead(planned.events, seconds, sfx.editsOf(planned.musicEdits, seconds), { beats: spotted.beats }))) : [])] : [];
  const soundExit = planned ? safe("sound's exit items", () => sfx.exitNotes({ events: spotted.events, planned: planned.events, cues, music: planned.musicEdits, heroes: spotted.heroes, acts: spotted.acts, seconds })) : [];
  const loop = safe("loop", () => filmCheck.loopNote(film, { form }));
  const scan = safe("flashes and pops", () => filmCheck.scanFrames(film), { pops: [], flashes: [] });
  const { pops, flashes } = scan;
  if (scan.unread) require("./events").unmeasured(require("./events").current() || "film", "the film's flashes and pops were not measured: its frames could not be decoded", scan.unread);
  // (the target's camera, the chosen reference's, never every reference's: and how the hook opens)
  const lead = refs.find((r) => r.slug === require("./filmBar").target()?.slug) || refs[0];
  const motion = safe("camera and pace", () => motionNotes(print, [lead?.motion].filter(Boolean)), { notes: [], deck: false, standing: false });
  // (the film is the workspace's out/hero.muted.mp4: its scenes and data are two folders up)
  const workDir = path.dirname(path.dirname(film));
  const lines = safe("lines", () => linesOf(workDir));
  const job = (f) => { try { return JSON.parse(fs.readFileSync(path.join(path.dirname(workDir), f), "utf8")); } catch { return null; } };
  const sb = job("storyboard.json");
  const assets = job("assets/assets.json");
  const material = sb && Array.isArray(assets) ? (n) => ownMaterial(sb, assets, n) : null;
  let steal = "";
  try { steal = fs.readFileSync(path.join(workDir, "out/steal.md"), "utf8"); } catch { /* none written */ }
  const read = (f) => { try { return fs.readFileSync(path.join(workDir, f), "utf8"); } catch { return ""; } };
  const said = read("out/treatment.md");
  const models = safe("3D models", () => (Array.isArray(assets) ? assets : []).filter((a) => Number.isInteger(a?.line) && modelAt(a)).map((a) => ({ line: a.line, file: path.basename(modelAt(a)) })));
  const doms = sb && Array.isArray(assets) ? safe("product pages", () => productDoms(sb, assets)) : [];
  const journey = safe("journey", () => journeyNotes(sidecar, treatment, { scenes: entryScenes(workDir, sidecar), print, lines, material, recorded: recordedKits(steal), swaps: swapsOf(said), models, doms }), { notes: [], exit: [], short: false, flat: false, stats: {} });
  // (what the code draws against the plan and the notes, and how near its look sits to the engine's seed and the last reels')
  const handoff = safe("plan against the code", () => handoffNotes(workDir, said));
  const near = safe("look against the seed and the last reels", () => nearLookNotes(read("src/look.ts"), { seed: SEED_LOOK_SRC(), recents, near: config.film.nearLook }));
  // (the type's variety and craft: what it repeats from the recent reels and across its own beats, italic as the default, flat hero words)
  const typed = safe("type", () => typeNotes(workDir, sidecar, recents));
  // (a film whose looks cannot be measured is reviewed without them)
  const exit = [];
  const lk = safe("looks", () => looks.looksOf(film), null);
  if (!lk) {
    try {
      if (Number(require("./filmEngine").probe(film).seconds) >= 2) {
        events.unmeasured(events.current() || "film", "the film's looks could not be measured: its frames did not decode or held fewer than two readable frames", "the repeat comparison is unmeasured, not passed");
        exit.push({ kind: "finish", change: "the film's looks could not be measured: the same-looks repeat comparison is unmeasured, not passed — render the film again before a verification-complete result" });
      }
    } catch { /* the probe's own failure is recorded where it is read */ }
  }
  const look = { notes: [] };
  // (the film's moves as they reach the screen, measured from its frames; a film that cannot be measured has no note)
  let eases = { one: false, notes: [] };
  // (no render log, no verification: the sidecar-driven checks would otherwise read as passed on empty evidence)
  if (sidecar.absent || sidecar.invalid) {
    events.unmeasured(events.current() || "film", `the render's sidecar (${film}.json) is ${sidecar.absent ? "missing" : "unreadable"}`, "the logo, type, media, motion and strobe checks are unmeasured, not passed");
    exit.push({ kind: "finish", change: `the render's sidecar (${path.basename(film)}.json) is ${sidecar.absent ? "missing" : "unreadable"}: the logo, type, media, motion and strobe checks are unmeasured, not passed — render the film again before a verification-complete result` });
  }
  // (a dense film's motion log keeps the earliest 3,000 events only: later motion evidence is unverified, not absent)
  if (sidecar.motionCapped) {
    events.unmeasured(events.current() || "film", "the render's motion log is capped (motionCapped)", "sound spotting, alignment, edit reads and film checks past the retained prefix are incomplete");
    exit.push({ kind: "finish", change: "the render's motion log is capped at its earliest events (motionCapped): sound spotting and motion checks on later motion are unmeasured, not passed" });
  }
  // (a text-heavy film's sidecar keeps the first 240 type rows only: later text is unverified, not absent)
  if (sidecar.typeCapped) {
    events.unmeasured(events.current() || "film", "the render's type evidence is capped at its first 240 rows", "text after the cap is unverified: mandatory lines, captions and type checks past it are incomplete");
    exit.push({ kind: "finish", change: "the render logged more type than its sidecar keeps (past row 240): mandatory, caption and type checks on later text are unmeasured, not passed" });
  }
  // (a params key its scene's header never names is never read: the scene plays its own sample content in its place)
  for (const p of (Array.isArray(sidecar.params) ? sidecar.params : []).slice(0, 8)) exit.push({ kind: "finish", change: `the render warned: ${String(p).replace(/^timeline: /, "").slice(0, 300)}` });
  // (an audio band that would not decode is flat zeros in audio.json, the look of silence: audio-reactive scenes ran on nothing)
  try {
    const failed = JSON.parse(fs.readFileSync(path.join(workDir, "public/data/audio.json"), "utf8")).decodeFailures;
    if (Array.isArray(failed) && failed.length) {
      events.unmeasured(events.current() || "film", `the audio data lost ${failed.length} analysis band(s) (${failed.join("; ").slice(0, 200)})`, "audio-reactive scenes read flat zeros there");
      exit.push({ kind: "finish", change: `the audio data's analysis failed for ${failed.map((f) => String(f).split(":")[0]).join(", ")}: audio-reactive scenes ran on flat zeros, not on the music — settle the sound again` });
    }
  } catch { /* no audio data: nothing to say */ }
  // (measured once: its eases here, and the judges' cue sheet below)
  let drawn = null;
  try { drawn = breakdown.measure(film, { beats: beatsOf(workDir), looks: lk }); eases = easeNotes(drawn, { target: targetMotion(), source: sourceMix(workDir) }); } catch (e) { exit.push({ kind: "speed", change: `the film's moves could not be measured (measure-failed: ${String(e.message).slice(0, 120)}): its ease mix, travel and landings are unchecked; render the film again, or check what the measure reads` }); }
  if (drawn?.capped?.length) {
    const ranges = drawn.capped.map((c) => `${c.from}-${c.to} s (${c.skipped} unread)`).join(", ");
    events.unmeasured(events.current() || "film", `the film's fine motion is capped in ${drawn.capped.length} range(s) (${ranges}): moves there are unmeasured, not absent`, "dense-motion");
    exit.push({ kind: "speed", change: `the film's fine motion is capped in ${drawn.capped.length} range(s) (${ranges}): the measured move list is partial there — dense kinetic passages may hold moves the review cannot see` });
  }
  // (every number the final narration states must trace to a checked fact or the owner's own brief;
  // a later-added "43%" with no span behind it is routed to review, never silently released)
  try {
    const facts = require("./facts");
    const v = job("voice.json");
    const saidWords = Array.isArray(v?.words) ? v.words.map((w) => String(w.w || "")).join(" ") : "";
    const narration = saidWords.trim() || (treatment?.script || []).map((l) => String(l?.say || "")).join(" ");
    if (narration.trim()) {
      // (the facts verb keeps its checked facts in the workspace)
      const checked = (() => { try { return JSON.parse(fs.readFileSync(path.join(workDir, "facts.checked.json"), "utf8")); } catch { return null; } })();
      const spans = [...((Array.isArray(checked) ? checked : []).map((f) => String(f?.source || ""))), JSON.stringify(job("brief.json") || {})].join("\n");
      const missing = facts.unstated(narration, facts.counted(spans));
      if (missing.length) exit.push({ kind: "facts", change: `the final narration states ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` and ${missing.length - 5} more` : ""} with no checked fact or brief span behind them: add the source to facts.json and re-check, or cut the claim` });
    }
  } catch { /* the lineage check stays a review note, never a crash */ }
  // (each line held to the gold move it says it takes, from the same measure)
  const gold = safe("gold moves", () => lineNotes(drawn, steal, lines));
  // (how its lines build and land beside those gold moments: a warning with its numbers, never a send-back)
  const against = safe("distance from the gold", () => goldDistance(drawn, steal, lines), { notes: [], line: "" });
  // (a film mostly in the newest reel's looks is told so, with how that reel did: the agent decides what returns)
  const same = lk && last && config.film.sameLooks > 0 ? safe("looks against the last reel", () => looks.sameLooks(lk, last.looks, { owned: brandOwnsLook }), 0) : 0;
  const repeats = same > 0 && same >= config.film.sameLooks;
  const did = safe("last reel's result", () => howItDid(last), "");
  if (repeats) look.notes.push(`the film: ${Math.round(same * 100)}% of its seconds are in the looks of the channel's newest reel ("${last.title.slice(0, 80)}"${did ? `, ${did}` : ""}): a feed that sees one reel twice scrolls on; cast this film's own, or write in out/chosen.md why these looks return (the judges read it under ai_look)`);
  if (print) {
    const dir = path.dirname(film);
    try {
      motionPrint.writePrint(path.join(dir, "motion.json"), print);
      motionPrint.strip(print, path.join(dir, "motion.png"), { beats: beatsOf(path.dirname(dir)) });
    } catch (e) { logger.warn(`Factory agent: the film's motion strip was not written (${e.message}).`); }
  }
  // (the type at 1:1, beside the motion strip: out/type-proof.jpg, for the agent's self-check.
  // The page beats' type and the mix's caption pages ride along, each block keyed to the voice's words while it stands;
  // whatever the proof could not fit is kept on the measures.)
  let proofOmitted = [], proofTiles = [];
  try {
    const tp = require("./typeProof");
    let pages = [], words = [];
    try { pages = JSON.parse(fs.readFileSync(path.join(path.dirname(film), "captions-pages.json"), "utf8")) || []; } catch { /* uncaptioned */ }
    try { words = (JSON.parse(fs.readFileSync(path.join(workDir, "public/data/lyrics.json"), "utf8")).lines || []).flatMap((l) => l.words || []); } catch { /* unnarrated */ }
    const rows = require("./util/hf-tweens").blocksOf(captions.typeRowsOf(`${film}.json`));
    const proof = tp.typeProof(film, { rows, pages, words, out: path.join(path.dirname(film), "type-proof.jpg") });
    proofOmitted = proof?.omitted || [];
    proofTiles = proof?.tiles || [];
    if (proofOmitted.length) logger.warn(`Factory agent: the film's type proof leaves out ${proofOmitted.length}: ${proofOmitted.slice(0, 3).join("; ")}${proofOmitted.length > 3 ? "; ..." : ""}.`);
  } catch (e) { logger.warn(`Factory agent: the film's type proof was not written (${e.message}).`); }
  // (the subject's layers only: the pinned chrome is no picture; and the hook is read beside how THE TARGET opens)
  const hook = safe("hook", () => filmCheck.hookNotes(film, { words: hookWordsOf(path.dirname(path.dirname(film))), claim: treatment?.script?.[0]?.keyWords, chrome: pin?.mask, opening: filmCheck.openingOf(lead?.motion) }));
  // The film segment's other exit measures, each a ledger note ({ kind, change }): what the render's own log says (strobing movers,
  // the material ledger, dead stills), what its pixels say (blank grey boxes, banded gradients) and what a lift leaked.
  const stills = safe("stills on screen", () => materialLedger.stillSpans(assets, sidecar));
  const focal = safe("focal points", () => focalOf(film, { chrome: pin }));
  // (the film as an editor watches it, beside THE TARGET's references read alike; its notes are the edit milestone's)
  const edit = safe("edit", () => editRead.forFilm({ film, workDir, print, cues, sidecar, pin, focal, breakdown: drawn, sb, refs, lead }), { notes: [], table: "", files: [] });
  exit.push(...edit.notes);
  // (every join measured and held to the plan's cards; THE TARGET's cut ratios beside it as information: lib/cuts.js)
  const cutPrint = safe("cuts", () => require("./cuts").cutsOf(film, { print, sidecar, pin }), null);
  const cutRatios = safe("cut ratios", () => require("./cuts").ratioLine(cutPrint, require("./filmBar").target()?.cuts), "");
  const lastWords = treatment?.script?.length ? treatment.script[treatment.script.length - 1].keyWords : "";
  const objects = safe("faces, logos and captures under the type", () => typeObjects({ focal, sidecar, assets, film }));
  const closing = form?.ends ? safe("close", () => filmCheck.closeNote(sidecar, { objects, names: [treatment?.close?.tagline, treatment?.close?.cta, lastWords] })) : [];
  const endScreen = safe("end screen", () => filmCheck.endScreenNote(sidecar));
  exit.push(
    ...soundExit,
    ...closing.map((change) => ({ seconds: secondsOf(change)?.[0] ?? undefined, kind: "finish", change })),
    ...endScreen.map((change) => ({ seconds: secondsOf(change)?.[0] ?? undefined, kind: "finish", change })),
    ...journey.exit,
    ...safe("cut notes", () => require("./cuts").notesOf(cutPrint)),
    ...eases.notes.map((change) => ({ kind: "speed", change })),
    ...safe("strobing movers", () => strobeNotes(sidecar)),
    ...safe("material ledger", () => materialLedger.notesOf({ assets, sidecar, workDir })),
    ...safe("dead stills", () => deadStills(stills, print)),
    ...safe("cut-outs' edges", () => leakNotes(workDir, sidecar)),
    // (what the creative brief says must be in the film, looked for in what the render drew)
    // (the channel's compliance lines due in this script, held to the same check)
    ...safe("mandatory lines", () => mandatory.notesOf({ creative: { mandatories: [...(require("./campaign").get().creative?.mandatories || []), ...mandatory.complianceDue(treatment?.script)] }, sidecar, assets, workDir })),
    ...safe("stand-ins", () => standInNotes(standInsOf(film))).map((change) => ({ ...(secondsOf(change) ? { seconds: secondsOf(change)[0] } : {}), kind: "finish", change })),
    ...safe("banding", () => bandingNotes(bandingOf(film))).map((change) => ({ ...(secondsOf(change) ? { seconds: secondsOf(change)[0] } : {}), kind: "finish", change })),
    // (where the eye goes, the person's head or the frame's dominant region, held outside the safe area a second or more)
    ...safe("safe area", () => safeNotes(focal, { film: [probe(film).width, probe(film).height] })).map((change) => ({ ...(secondsOf(change) ? { seconds: secondsOf(change)[0] } : {}), kind: "frame-fill", change })),
  );
  const notes = [...safe("dead and sparse seconds' notes", () => filmCheck.auditNotes(audit, undefined, { only: FORCING })), ...safe("flashes' notes", () => filmCheck.flashNotes(flashes))].sort(bySecond);
  const timed = (list) => list.filter((n) => secondsOf(n)), untimed = (list) => list.filter((n) => !secondsOf(n));
  const deck = motion.deck ? [DECK_NOTE] : [];
  // (the render's own reports, each read in its own try)
  const logged = (what, fn) => safe(what, () => fn(sidecar));
  const cueNotes = [...deck, ...untimed(journey.notes), ...handoff, ...look.notes, ...eases.notes, ...near, ...untimed(typed), ...[...hook, ...timed(typed), ...safe("blown seconds' notes", () => filmCheck.auditNotes(audit, undefined, { only: WARNING })), ...still.notes, ...logged("settles", filmCheck.settleNotes), ...logged("tilts", filmCheck.tiltNotes), ...logged("glyphs", filmCheck.glyphNotes), ...safe("type collisions", () => filmCheck.collisionNotes(sidecar, { bars: pin?.boxes, objects })), ...closing, ...endScreen, ...logged("cadence", filmCheck.cadenceNotes), ...logged("fields", filmCheck.fieldNotes), ...logged("pens", filmCheck.penNotes), ...logged("icons", filmCheck.iconNotes), ...safe("real material", () => filmCheck.realNotes(sidecar, { lines })), ...timed(motion.notes), ...timed(journey.notes), ...gold, ...against.notes].sort(bySecond), ...untimed(motion.notes), ...sound, ...loop, ...safe("frame scan's notes", () => filmCheck.scanNotes(scan)), ...safe("pops' notes", () => filmCheck.popNotes(pops)), ...safe("legibility", () => legibilityNotes(reports)), ...safe("captions", () => captions.notesFor(workDir, { film }))];
  return { ...safe("seconds' classes", () => filmCheck.auditClasses(audit), {}), cuts: cutPrint, pinned: safe("pinned chrome's notes", () => pinned.pinnedNotes(pin)), still: still.seconds, sits: print?.stats?.sits ?? 0, legibility, cues: sound.length, edit: { table: edit.table, notes: edit.notes.length, files: edit.files }, loop: loop.length, pops: pops.length, flashes: flashes.length, deck: motion.deck, standing: motion.standing, journey: { ...journey.stats, short: journey.short, flat: journey.flat }, motion: print?.stats ?? null, looks: safe("looks' record", () => looks.compact(lk), null), oneEase: eases.one, exit, realShare: safe("real material's share", () => materialLedger.realShare(assets, sidecar, seconds), null), sameLooks: repeats, handoff: handoff.length, nearLook: near.length, goldMisses: gold.length, print, notes, cueNotes, typeOmitted: proofOmitted, typeTiles: proofTiles, cueSheet: drawn ? safe("cue sheet", () => [breakdown.cueSheet(film, { measured: drawn, sound: planned, sources: require("./grab").grabbed(workDir) }), against.line].filter(Boolean).join("\n"), "") : "", evidence: [...deck, ...(cutRatios ? [cutRatios] : []), ...journey.notes, ...gold].slice(0, MAX_EVIDENCE) };
}

// A capture drawn over this share of the frame is the ground the type is set on, not an object it covers.
const INSET = 0.5;

/**
 * What type must not cover, in the frame's px for collisionNotes: each person's head the focal read found (lib/focal.js,
 * half a second each), and the logo and the app, page or post captures set as an inset, where the render logged their boxes
 * (the sidecar's media.boxes, a second each): [{ x0, y0, x1, y1, from, to, what }].
 */
function typeObjects({ focal = [], sidecar = {}, assets = [], film = null } = {}) {
  const F = require("./frame").frameOf(), { width = F.w, height = F.h } = film ? probe(film) : {};
  const sx = F.w / (width || F.w), sy = F.h / (height || F.h), out = [];
  for (const f of Array.isArray(focal) ? focal : []) if (f?.person) out.push({ x0: f.box[0] * sx, y0: f.box[1] * sy, x1: f.box[2] * sx, y1: f.box[3] * sy, from: f.t, to: f.t + 0.5, what: "a face" });
  const boxes = sidecar?.media?.boxes || {};
  for (const a of (Array.isArray(assets) ? assets : []).filter((x) => /^(?:logo|app|page|post)$/.test(x?.kind || ""))) {
    for (const [name, list] of Object.entries(boxes)) {
      if (!materialLedger.names(a, name)) continue;
      for (const [t, x, y, w, h] of list) {
        if (a.kind !== "logo" && w * h > INSET * F.w * F.h) continue;
        out.push({ x0: x, y0: y, x1: x + w, y1: y + h, from: t, to: t + 1, what: a.kind === "logo" ? "the logo" : `the ${a.kind} capture ${a.id}` });
      }
    }
  }
  // (one object held in place over consecutive samples is one span: its boxes joined)
  const runs = [];
  for (const o of out.sort((p, q) => (p.what < q.what ? -1 : p.what > q.what ? 1 : p.from - q.from))) {
    const last = runs[runs.length - 1];
    const near = last && last.what === o.what && o.from <= last.to + 1e-6 && o.x0 < last.x1 && o.x1 > last.x0 && o.y0 < last.y1 && o.y1 > last.y0;
    if (near) Object.assign(last, { x0: Math.min(last.x0, o.x0), y0: Math.min(last.y0, o.y0), x1: Math.max(last.x1, o.x1), y1: Math.max(last.y1, o.y1), to: o.to });
    else runs.push({ ...o });
  }
  return runs;
}

/** The renderer's notes beside a film (`<film>.json`: its legibility, typeOwned seconds, timeline, motion log), {} with none. */
function sidecarOf(film) {
  try {
    const side = JSON.parse(fs.readFileSync(`${film}.json`, "utf8"));
    // (an empty object or a bare value is no render log: the renderer always writes some field of one)
    return side && typeof side === "object" && !Array.isArray(side) && Object.keys(side).length ? side : { invalid: true };
  } catch (e) {
    // (an absent or unreadable render log is not empty evidence: its marker keeps every sidecar-driven
    // check below from reporting a clean pass on nothing)
    return { [e?.code === "ENOENT" ? "absent" : "invalid"]: true };
  }
}

// Big key-word type (the renderer's typeOwned seconds) is not an empty second, however flat the ground behind the
// type: every such second is spared, never frame 0 (spareOwned).
const auditOf = (film, sidecar, pin = pinnedOf(film, sidecar)) => filmCheck.spareOwned(filmCheck.auditFilm(film, { chrome: pin?.mask }), sidecar.typeOwned);

/** The film's pinned chrome (lib/pinned.js), its scene cuts the sidecar's timeline entries when it has them. */
const pinnedOf = (film, sidecar) => {
  const starts = (Array.isArray(sidecar.timeline) ? sidecar.timeline : []).filter((e) => !e?.layer && Number(e?.start) > 0.1).map((e) => Number(e.start));
  return pinned.pinnedMask(film, { cuts: starts.length >= 3 ? starts : null });
};

/**
 * The film's exit measures, as notes { kind, change, seconds }: the list the self-check prints. `m` is measureFilm's,
 * `print` the look print. A measure a later package adds goes here: dead and flashing seconds (m.notes), a camera that never travels,
 * one ease on most moves, a copied engine example.
 */
function exitNotes(m, print) {
  const first = (re) => m.cueNotes.filter((n) => re.test(n)).slice(0, 1);
  const of = (kind, list) => list.map((change) => ({ ...(secondsOf(change) ? { seconds: secondsOf(change)[0] } : {}), change, kind }));
  return [
    ...of("frame-fill", m.notes),
    ...of("template", m.pinned ?? []),
    ...of("camera", m.standing ? first(/camera/) : []),
    ...of("template", copyNotes(print)),
    ...(m.exit || []),
  ];
}

/** Where films break: the places to look at by eye after the numbers, out/beats.json's joins named in seconds. */
function breakLine(workDir) {
  let joins = [];
  try { joins = JSON.parse(fs.readFileSync(path.join(workDir, "out/beats.json"), "utf8")).slice(1).map((b) => Number(b.from)).filter(Number.isFinite); } catch { /* no beats.json: the joins unnamed */ }
  return `\nLOOK WHERE FILMS BREAK, by eye at full size: the first frame, the last frame, both sides of every join${joins.length ? ` (${joins.map((t) => t.toFixed(2)).join(", ")} s)` : ""}, the fastest move (a sharp still hides doubled edges), every small word. At each, name what a viewer would miss or misread, fix its cause, look at the same place again.`;
}

/**
 * The factory's own review of a render (node run.js check, watch --check): measureFilm with the copy check, against
 * the references in the workspace (refs/<slug>-sheet16.jpg, their prints from the shelf) and the job's storyboard beside
 * it, so a fault is fixed before the judge sees it. The film is <workspace>/out/<film>. Plain text.
 */
function selfCheck(film) {
  const workDir = path.dirname(path.dirname(film));
  let sb = null;
  try { sb = JSON.parse(fs.readFileSync(path.join(path.dirname(workDir), "storyboard.json"), "utf8")); } catch { /* measured without the plan */ }
  let slugs = [];
  try { slugs = fs.readdirSync(path.join(workDir, "refs")).map((f) => /^(.+)-sheet16\.jpe?g$/i.exec(f)?.[1]).filter(Boolean); } catch { /* no references here */ }
  const refs = slugs.map((slug) => ({ slug, motion: require("./shelf").motionOf(slug) }));
  const m = measureFilm(film, { refs, treatment: sb?.treatment || null, form: sb?.form, id: sb?.id || null });
  const print = lookPrint(workDir);
  // (the near-empty still holds lead: render film and judge film stop on them; a sparse second inside one is the same fault)
  const holds = safe("near-empty still holds", () => filmCheck.filmHolds(film));
  const inHold = (n) => { const s = /almost nothing on screen/.test(n) && secondsOf(n); return !!s && holds.some((h) => s[0] <= h.to && s[1] + 1 > h.from); };
  const back = exitNotes(m, print).map((n) => n.change).filter((n) => !inHold(n));
  const held = holds.map((h) => `${h.from.toFixed(1)}-${h.to.toFixed(1)} s: at most ${Math.round(h.ink * 100)}% of the read zone carries strong detail and nothing in it moves, for ${(h.to - h.from).toFixed(1)} s: fill it, or give its beat's notes.md an accepted reason (node run.js help render)`);
  const proof = path.join(path.dirname(film), "type-proof.jpg");
  const proofLine = fs.existsSync(proof)
    ? `\nTYPE PROOF (${path.basename(path.dirname(film))}/type-proof.jpg): open it and check every numbered tile at full size — the verdict above is not complete until the tiles read clean. Read each block against the voice beside it: a word wrong, missing or out of order, a fragment or label-speak is a note for its beat.${m.typeOmitted?.length ? ` Left out of the proof: ${m.typeOmitted.slice(0, 5).join("; ")}${m.typeOmitted.length > 5 ? "; ..." : ""}.` : ""}${(m.typeTiles || []).map((x) => `\n${require("./typeProof").keyLine(x)}`).join("")}`
    : "";
  return [
    held.length ? `NEAR-EMPTY STILL HOLDS (render film and judge film say these; the judges see them):\n- ${held.join("\n- ")}\n` : "",
    `TO FIX (what the factory measures as wrong):${back.length ? `\n- ${back.join("\n- ")}` : "nothing"}`,
    `\nWHAT IT MEASURED (weigh each against the concept, and say why you keep one):${m.cueNotes.length ? `\n- ${m.cueNotes.join("\n- ")}` : " nothing"}${Number.isFinite(m.legibility) ? `\n(legibility reports: ${m.legibility} distinct problem(s), all listed above)` : ""}`,
    m.cueSheet ? `\nTHE CUE SHEET (your code's log beside what the screen shows):\n${m.cueSheet}` : "",
    proofLine,
    breakLine(workDir),
  ].filter(Boolean).join("\n");
}
module.exports = { brandOwnsLook, typeObjects, exitNotes, linesOf, measureFilm, motionNotes, legibilityNotes, easeNotes, mixOf, targetMotion, sourceMix, strobeNotes, lineNotes, goldDistance, stealMoments, selfCheck, secondsOf };
