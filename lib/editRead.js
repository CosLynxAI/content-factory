/**
 * The edit read: the film as an editor watches it, beside THE TARGET's references read the same way.
 *   readPrint(print, { cuts })  -> what any film's motion print shows of its edit: the shot lengths, cut and landing rates per
 *                                  sixth, holds and flurries, the first change, the peak, the spread of its shot lengths,
 *                                  its last third against its first (a reference's read is this, cached: refRead)
 *   tempoOf(breakdown)           -> the tempo spread of its designed moves (p90/p10 of their peak speeds, lib/breakdown.js
 *                                  per_frame) and its hold-then-burst landings
 *   readFilm(film, {...})        -> ours: the print's read, the tempo, each cut's focal jump (A's last frame and B's first,
 *                                  the pinned chrome left out: lib/focal.js focusOf, lib/pinned.js), the end hold and the
 *                                  voice-free tail, the changes, kits, designed moves and sound events per third, the
 *                                  repeats' speed-up
 *   notesOf(read, target)        -> its notes, advice and never bans ({ seconds?, kind: "edit", change }): the last third
 *                                  under SAG of the first (unless the target closes held too), three neighbouring shots
 *                                  within NEIGHBOUR, the peak away from the plan's, type leaving on its own instead of with
 *                                  a cut, a push that cuts away to something unrelated, and a tempo spread under the
 *                                  target's lowest (the film segment's exit criterion)
 *   facts(read)                  -> the cuts the eye-trace lists as facts, never rules (a deliberate jump is the director's)
 *   write(workDir, read, target) -> out/edit.jpg (the bars and rates, ours over the target's), out/edit-cuts.jpg (each cut's
 *                                  two frames with their focal boxes) and out/edit.txt (the table): the edit milestone's
 *                                  and the final judge's (node run.js edit read)
 * Measures, never thresholds a reference does not set: the target's numbers are printed beside ours.
 */
const fs = require("fs");
const path = require("path");
const { ffmpeg, ffmpegBytes, probe } = require("./util/media");
const { STATE_DIR } = require("./util/paths");

const PARTS = 6, FPS = 30;
// The film's last third sags when its changes (cuts and landings) run under SAG of its first's (the edits sag after the first ~20%: y1-report V1).
const SAG = 0.6;
// Three neighbouring beats (the spans between landings) whose lengths lie within NEIGHBOUR of each other read as a
// metronome.
const NEIGHBOUR = 0.1;
// A flurry: FLURRY cuts or more each within FLURRY_GAP s of the one before. A hold: HOLD_S or more with nothing moving.
const FLURRY = 3, FLURRY_GAP = 0.5, HOLD_S = 1;
// The eye jumps when the focal centre moves more than JUMP of the frame's diagonal across a cut; a frame whose strongest
// region carries under DOMINANT of its regions' weight has no focal point (lib/focal.js).
const JUMP = 0.35, DOMINANT = 0.6;
// A focal box a sample of the film's focal read (a person's head) lends a cut within NEAR_S of it.
const NEAR_S = 0.3;
// The peak misses the plan's when it sits more than a PARTS-th of the film away from it.
const r2 = (x) => Math.round(x * 100) / 100;
const num = (x) => typeof x === "number" && Number.isFinite(x);
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const pct = (xs, p) => { const s = xs.filter(num).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))] : null; };

/** Per-part rates (a second) of `times` over `seconds`, in `n` equal parts. */
function rates(times, seconds, n = PARTS) {
  const out = Array(n).fill(0);
  if (!(seconds > 0)) return out;
  for (const t of times) if (t >= 0 && t < seconds) out[Math.min(n - 1, Math.floor((t / seconds) * n))]++;
  return out.map((c) => r2(c / (seconds / n)));
}

/** Runs of FLURRY cuts or more, each within FLURRY_GAP s of the one before: [{ from, to, cuts }]. */
function flurriesOf(cuts) {
  const out = [];
  let run = [];
  for (const t of [...cuts, Infinity]) {
    if (run.length && t - run[run.length - 1] <= FLURRY_GAP) { run.push(t); continue; }
    if (run.length >= FLURRY) out.push({ from: run[0], to: run[run.length - 1], cuts: run.length });
    run = [t];
  }
  return out;
}

/** Runs of three or more neighbouring inner spans of `bounds` (shots, or beats) whose lengths lie within NEIGHBOUR of each other: [{ from, to, lens }]. */
function neighboursOf(bounds) {
  const lens = bounds.slice(1).map((t, i) => t - bounds[i]);
  const out = [];
  // (the hook's shot and the last one are cut to the hook and the close, not to the rhythm)
  for (let i = 1; i + 2 < lens.length - 1; i++) {
    const three = lens.slice(i, i + 3);
    if (Math.max(...three) <= Math.min(...three) * (1 + NEIGHBOUR)) {
      const last = out[out.length - 1];
      if (last && last.i + last.lens.length >= i + 2) { last.lens = lens.slice(last.i, i + 3); last.to = bounds[i + 3]; }
      else out.push({ i, from: bounds[i], to: bounds[i + 3], lens: three });
    }
  }
  return out.map(({ i, ...x }) => ({ ...x, lens: x.lens.map(r2) }));
}

/**
 * What a film's motion print (lib/motionPrint.js) shows of its edit; `cuts` the film's own cut list where it has one (our
 * out/cues.json), else the print's transitions that change the picture. { seconds, cuts, bounds, shots, cutRate, landRate,
 * holds, flurries, holdShare, firstChange, peakAt (0-1 of the film), thirds (the last third's changes, cuts and landings, over the first's), spread
 * ({ cv, ratio: p90/p10 } of the shot lengths), neighbours (runs of beats within NEIGHBOUR) }; null without a print.
 */
function readPrint(print, { cuts = null } = {}) {
  if (!print || !(print.seconds > 0)) return null;
  const seconds = print.seconds;
  const at = (Array.isArray(cuts) && cuts.length ? cuts.map(Number) : (print.transitions || []).filter((x) => x.kind !== "move").map((x) => x.t))
    .filter((t) => num(t) && t > 0.05 && t < seconds - 0.05).sort((a, b) => a - b);
  const bounds = [0, ...at, seconds];
  const shots = bounds.slice(1).map((t, i) => r2(t - bounds[i]));
  const landings = (print.landings || []).map((l) => l.t);
  const cutRate = rates(at, seconds), landRate = rates(landings, seconds);
  // (the changes: the cuts and the landings, each moment once)
  const changes = [...new Set([...at, ...landings].map((t) => Math.round(t * 10)))].map((t) => t / 10);
  const third = (k) => changes.filter((t) => t >= (k * seconds) / 3 && t < ((k + 1) * seconds) / 3).length;
  const inner = shots.slice(1, -1);
  const mean = inner.length ? inner.reduce((a, b) => a + b, 0) / inner.length : 0;
  const sd = inner.length ? Math.sqrt(inner.reduce((a, b) => a + (b - mean) ** 2, 0) / inner.length) : 0;
  const both = cutRate.map((c, i) => c + landRate[i]);
  const peak = both.indexOf(Math.max(...both));
  return {
    seconds: r2(seconds), cuts: at.map(r2), bounds, shots, cutRate, landRate,
    holds: (print.holds || []).filter((x) => x.to - x.from >= HOLD_S),
    flurries: flurriesOf(at),
    holdShare: print.stats?.holdShare ?? null,
    firstChange: [...landings, ...at].filter((t) => t <= 1).sort((a, b) => a - b)[0] ?? null,
    peakAt: r2((peak + 0.5) / PARTS),
    thirds: third(0) ? r2(third(2) / third(0)) : null,
    spread: { cv: mean > 0 ? r2(sd / mean) : null, ratio: pct(shots, 0.1) > 0 ? r2(pct(shots, 0.9) / pct(shots, 0.1)) : null },
    // (the beats: the spans between landings, a shot's inner rhythm)
    neighbours: neighboursOf([0, ...landings.filter((t) => t > 0.05 && t < seconds - 0.05).sort((a, b) => a - b), seconds]),
  };
}

/**
 * The tempo of a film's designed moves from its breakdown (lib/breakdown.js measure, or a gold film's breakdown.json): the
 * spread of their peak speeds (p90 over p10, each in hundredths of the frame's width a frame, or degrees), and how many of
 * them burst out of a hold (a move in the top quarter of speeds starting within 0.2 s of a hold's end). { spread, bursts,
 * moves }; null with no moves.
 */
function tempoOf(bd, holds = []) {
  const size = bd?.size || [1080, 1920];
  const moves = (bd?.moments || []).flatMap((m) => (m.motion || []).filter((x) => x.part !== "subject" && Array.isArray(x.per_frame) && x.per_frame.length)
    .map((x) => ({ t: x.at?.[0] ?? m.at?.[0] ?? 0, peak: Math.max(...x.per_frame.map(Math.abs)) / (x.unit === "px/frame" ? size[0] / 100 : 1) })));
  if (moves.length < 4) return null;
  const peaks = moves.map((m) => m.peak), hi = pct(peaks, 0.75), p10 = pct(peaks, 0.1);
  return { spread: p10 > 0 ? r2(pct(peaks, 0.9) / p10) : null, bursts: moves.filter((m) => m.peak >= hi && holds.some((h) => Math.abs(m.t - h.to) <= 0.2)).length, moves: moves.length };
}

/**
 * A reference's edit read (readPrint and tempoOf on its shelf print and breakdown), cached in state/edit-read/<slug>.json so
 * target and ours are read alike at every make (the first make that uses it reads it). null without a print.
 */
function refRead(slug, { motionOf = (s) => require("./shelf").motionOf(s), breakdownOf = (s) => readJson(path.join(require("./library").LIB, "videos", s, "breakdown.json")), dir = path.join(STATE_DIR, "edit-read") } = {}) {
  const file = path.join(dir, `${String(slug).replace(/[^a-z0-9-]/gi, "")}.json`);
  const had = readJson(file);
  if (had) return had;
  const print = motionOf(slug);
  const read = readPrint(print);
  if (!read) return null;
  const out = { slug, ...read, tempo: tempoOf(breakdownOf(slug), read.holds) };
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(out)); } catch { /* read again next time */ }
  return out;
}

/** The target's numbers the notes hold ours beside, from the references' reads: the lowest tempo spread, the lowest sag. */
function targetOf(reads) {
  const r = reads.filter(Boolean);
  if (!r.length) return null;
  const min = (xs) => (xs.filter(num).length ? Math.min(...xs.filter(num)) : null);
  return { slugs: r.map((x) => x.slug), spread: min(r.map((x) => x.tempo?.spread)), thirds: min(r.map((x) => x.thirds)), cutRate: r[0].cutRate, landRate: r[0].landRate, shots: r[0].shots, seconds: r[0].seconds };
}

/** A gray frame of `film` at `t` at the focal read's scale ({ g, w, h }), or null. */
function grayAt(film, t, { width, height }) {
  const k = 192 / Math.max(width, height), w = Math.round((width * k) / 2) * 2, h = Math.round((height * k) / 2) * 2;
  try {
    const g = ffmpegBytes(["-ss", Math.max(0, t).toFixed(3), "-i", film, "-frames:v", "1", "-an", "-vf", `scale=${w}:${h}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: 30000 });
    return g.length >= w * h ? { g: g.subarray(0, w * h), w, h, k } : null;
  } catch { return null; }
}

/**
 * Each cut's eye-trace: A's last frame and B's first, each one's focal box (lib/focal.js focusOf, the pinned chrome
 * `mask` left out, A's weighted by its motion over the 0.1 s before; a person's head from the film's focal read `focal`
 * within NEAR_S wins), and the jump between their centres over the frame's diagonal. [{ t, a, b, jump, none, moved }]:
 * `none` a side with no focal point, `moved` a camera move or a carried element across the cut (it motivates a jump).
 */
function cutTrace(film, cuts, { mask = null, focal = [], print = null, sidecar = null } = {}) {
  const { focusOf } = require("./focal");
  const size = probe(film);
  if (!size.width) return [];
  const diag = Math.hypot(size.width, size.height);
  const head = (t, side) => focal.find((f) => f.person && (side < 0 ? f.t <= t && t - f.t <= NEAR_S : f.t >= t && f.t - t <= NEAR_S));
  const handoffs = (sidecar?.motionEvents || []).filter((e) => e.k === "handoff" || e.k === "match" || e.k === "seam");
  const camAt = (t) => (print?.camera || []).some((c, i) => c === 2 && Math.abs((i + 1) / (print.fps || 10) - t) <= 0.2);
  const box = (t, prevT, side) => {
    const p = head(t, side);
    if (p) return { box: p.box, centre: p.centre, person: true };
    const a = grayAt(film, t, size);
    if (!a) return null;
    const prev = prevT !== null ? grayAt(film, prevT, size) : null;
    const m = mask && mask.tx === Math.floor(a.w / 6) ? mask.mask : null;
    const f = focusOf(a.g, prev?.g || null, a.w, a.h, m);
    if (!f || f.share < DOMINANT) return null;
    return { box: f.box.map((v) => Math.round(v / a.k)), centre: f.centre.map((v) => Math.round(v / a.k)) };
  };
  return cuts.map((t) => {
    const a = box(t - 1.5 / FPS, t - 1.5 / FPS - 0.1, -1), b = box(t + 1.5 / FPS, null, 1);
    const jump = a && b ? r2(Math.hypot(a.centre[0] - b.centre[0], a.centre[1] - b.centre[1]) / diag) : null;
    return { t: r2(t), a, b, jump, none: !a || !b, moved: camAt(t) || handoffs.some((e) => Math.abs(e.t - t) <= 0.1) };
  });
}

/**
 * Our film's edit read: readPrint on its print with the director's own cuts (`cues.cuts`), its tempo (`breakdown`, else none),
 * the eye-trace across its cuts (cutTrace), the end hold and the voice-free tail (`words`), per third the changes (cuts and
 * landings), kits (the sidecar's timeline scenes), designed moves (its logged motion) and sound events (`cues.sfx`) a second,
 * the repeats' speed-up (the same scene again: its later length over its first), type leaving without a cut (the sidecar's
 * typeOwned runs), the plan's peak (`plannedPeak`, seconds). null without a print.
 */
function readFilm(film, { print, cues = null, words = [], sidecar = {}, mask = null, focal = [], breakdown = null, plannedPeak = null, trace = true } = {}) {
  const read = readPrint(print, { cuts: cues?.cuts });
  if (!read) return null;
  const s = read.seconds, third = (k) => [(k * s) / 3, ((k + 1) * s) / 3];
  const inThird = (k, t) => t >= third(k)[0] && t < third(k)[1];
  const timeline = Array.isArray(sidecar?.timeline) ? sidecar.timeline.filter((e) => !e.layer) : [];
  const moves = (sidecar?.motionEvents || []).filter((e) => !["handoff", "creep", "drawing"].includes(e.k));
  const sfx = Array.isArray(cues?.sfx) ? cues.sfx.map((x) => x.t).filter(num) : [];
  const landings = (print.landings || []).map((l) => l.t);
  read.perThird = [0, 1, 2].map((k) => ({
    changes: r2(([...read.cuts, ...landings].filter((t) => inThird(k, t)).length) / (s / 3)),
    kits: new Set(timeline.filter((e) => e.start < third(k)[1] && e.end > third(k)[0]).map((e) => e.scene || e.id)).size,
    moves: r2(moves.filter((e) => inThird(k, e.t)).length / (s / 3)),
    sounds: r2(sfx.filter((t) => inThird(k, t)).length / (s / 3)),
  }));
  const lastWord = words.filter((w) => num(w.end)).map((w) => w.end).sort((a, b) => b - a)[0];
  read.endHold = read.shots[read.shots.length - 1];
  read.voiceFree = num(lastWord) ? r2(s - lastWord) : null;
  const seen = new Map();
  read.repeats = [];
  for (const e of timeline) {
    const k = e.scene || e.id, len = e.end - e.start;
    if (seen.has(k)) read.repeats.push({ scene: k, at: r2(e.start), ratio: r2(len / seen.get(k)) });
    else seen.set(k, len);
  }
  const owned = (sidecar?.typeOwned || []).filter(num).sort((a, b) => a - b);
  read.typeExits = owned.filter((x, i) => owned[i + 1] !== x + 1).filter((x) => !read.cuts.some((c) => c >= x && c <= x + 1.25)).map((x) => x + 1);
  read.tempo = breakdown ? tempoOf(breakdown, read.holds) : null;
  read.plannedPeak = num(plannedPeak) ? r2(plannedPeak / s) : null;
  read.trace = trace ? cutTrace(film, read.cuts, { mask, focal, print, sidecar }) : [];
  // (a camera move in at least half of the last 0.6 s of a shot, then a cut whose eye jumps: the push never pays off inside it)
  const fps = print.fps || 10;
  read.pushes = read.trace.filter((c) => c.jump !== null && c.jump > JUMP && (print.camera || []).filter((st, i) => st === 2 && (i + 1) / fps >= c.t - 0.6 && (i + 1) / fps < c.t).length >= 0.6 * fps * 0.5).map((c) => c.t);
  return read;
}

const span = (a, b) => `${Math.floor(a)}-${Math.ceil(b)} s`;

/**
 * The read's notes, advice and never bans ({ seconds?, kind: "edit", change }), `target` the references' numbers
 * (targetOf) or null. At most one note a class.
 */
function notesOf(read, target = null) {
  if (!read) return [];
  const out = [];
  const add = (seconds, change) => out.push({ ...(num(seconds) ? { seconds: Math.floor(seconds) } : {}), kind: "edit", change: `${num(seconds) ? `${Math.floor(seconds)} s: ` : ""}${change}` });
  const heldClose = target && num(target.thirds) && target.thirds < SAG;
  if (num(read.thirds) && read.thirds < SAG && !heldClose) add((read.seconds * 2) / 3, `the last third changes (cuts and landings) at ${Math.round(read.thirds * 100)}% of the first third's rate (under ${SAG * 100}%): the edit sags after the hook${target && num(target.thirds) ? ` (the target's last third runs at ${Math.round(target.thirds * 100)}% of its first)` : ""}; cut it as hard as the start, or plan a held close in the tempo`);
  if (read.neighbours.length) {
    const n = read.neighbours[0];
    add(n.from, `beats (the spans between landings) of ${n.lens.slice(0, 6).join(", ")}${n.lens.length > 6 ? ` and ${n.lens.length - 6} more` : ""} s side by side${read.neighbours.length > 1 ? ` (and ${read.neighbours.length - 1} more such run${read.neighbours.length > 2 ? "s" : ""}: ${read.neighbours.slice(1, 4).map((x) => span(x.from, x.to)).join(", ")})` : ""}: three neighbouring beats within ${NEIGHBOUR * 100}% of each other read as a metronome; vary them (long-tailed: core beats 0.75-1.33x the median, connective ones a quarter to a half, one or two hero beats 2.5-3x)`);
  }
  if (num(read.plannedPeak) && Math.abs(read.peakAt - read.plannedPeak) > 1 / PARTS) add(read.peakAt * read.seconds, `the cutting peaks at ${Math.round(read.peakAt * 100)}% of the film, but the story's peak (the payoff) is at ${Math.round(read.plannedPeak * 100)}%: build the cut rate into the payoff, release after it`);
  if (read.typeExits.length) add(read.typeExits[0] - 1, `type leaves on its own at ${read.typeExits.slice(0, 4).map((t) => `${t} s`).join(", ")}, not with a cut: text exits with the cut, never on a slow fade`);
  if (read.pushes.length) add(read.pushes[0], `a camera move into the picture cuts away at ${read.pushes.slice(0, 3).map((t) => `${t} s`).join(", ")} to a frame whose focal point is elsewhere: a push pays off inside its picture (a reveal at its end), or the cut carries the eye on`);
  if (target && num(target.spread) && num(read.tempo?.spread) && read.tempo.spread < target.spread) add(null, `the tempo spread of the designed moves (their fastest over their slowest, p90/p10) is ${read.tempo.spread}, under the target's lowest ${target.spread}: one flow speed; land a burst on a downbeat or a hit, sit a hold on a drop-out`);
  return out;
}

/** The eye-trace's facts for the edit milestone and the cut sheet (never rules: a deliberate punch is the director's call). */
function facts(read) {
  return (read?.trace || []).flatMap((c) => [
    c.none ? `${c.t} s: the cut lands ${!c.b ? "into a frame" : "out of a frame"} with no focal point (nothing in it the eye goes to first)` : null,
    !c.none && c.jump > JUMP && !c.moved ? `${c.t} s: the eye jumps ${Math.round(c.jump * 100)}% of the frame's diagonal across the cut (A's focus at ${c.a.centre.join(", ")}, B's at ${c.b.centre.join(", ")} px) with no move carrying it` : null,
  ].filter(Boolean));
}

/** The short table the edit milestone and the final judge read: ours, and the target's where it has one. */
function table(read, target = null) {
  if (!read) return "no edit read (the film's frames could not be read)";
  const t = target;
  const row = (name, ours, theirs = null) => `- ${name}: ${ours}${theirs !== null && theirs !== undefined ? ` (target: ${theirs})` : ""}`;
  return [
    `THE EDIT READ (${read.seconds} s, ${read.shots.length} shots${t ? `, against ${t.slugs.join(", ")}` : ""}; edit.jpg: our bars and rates over the target's):`,
    row("shot lengths", read.shots.join(" "), t?.shots ? t.shots.slice(0, 24).join(" ") : null),
    row("cuts a second, per sixth", read.cutRate.join(" "), t?.cutRate?.join(" ")),
    row("landings a second, per sixth", read.landRate.join(" "), t?.landRate?.join(" ")),
    row("spread of shot lengths (CV, p90/p10)", `${read.spread.cv ?? "-"}, ${read.spread.ratio ?? "-"}`),
    row("last third's changes over the first's", read.thirds ?? "-", t?.thirds),
    row("peak", `${Math.round(read.peakAt * 100)}% in${num(read.plannedPeak) ? ` (the story's at ${Math.round(read.plannedPeak * 100)}%)` : ""}`),
    row("first change", read.firstChange !== null ? `${read.firstChange} s` : "none in the first second"),
    row("holds", read.holds.length ? read.holds.map((h) => `${r2(h.from)}-${r2(h.to)} s`).join(", ") : "none"),
    row("flurries", read.flurries.length ? read.flurries.map((f) => `${r2(f.from)}-${r2(f.to)} s (${f.cuts} cuts)`).join(", ") : "none"),
    read.tempo ? row("tempo spread of the designed moves (p90/p10)", `${read.tempo.spread}, ${read.tempo.bursts} burst(s) out of a hold`, t?.spread) : null,
    read.perThird ? row("per third: changes / kits / designed moves / sound events a second", read.perThird.map((x) => `${x.changes} / ${x.kits} / ${x.moves} / ${x.sounds}`).join(" | ")) : null,
    row("end hold, voice-free tail", `${read.endHold} s, ${read.voiceFree ?? "-"} s`),
    read.repeats?.length ? row("repeats (later length over first)", read.repeats.map((x) => `${x.scene} x${x.ratio}`).join(", ")) : null,
    read.trace?.length ? row("eye across the cuts (jump, share of the diagonal)", read.trace.map((c) => `${c.t}s ${c.none ? "no focus" : c.jump}`).join(", ")) : null,
  ].filter(Boolean).join("\n");
}

/**
 * out/edit.jpg: per sixth our cut rate (solid) over the target's (outline), then our shot bars, then the target's, one
 * image the director and the final judge read beside the table; out/edit-cuts.jpg: each cut's A last frame beside its B
 * first, the focal boxes drawn (green; red where the eye jumps or finds nothing). Returns the files written.
 */
function write(workDir, read, target, film) {
  const out = path.join(workDir, "out");
  fs.mkdirSync(out, { recursive: true });
  const files = [];
  const W = 1080, H = 420, img = Buffer.alloc(W * H * 3, 18);
  const rect = (x0, y0, x1, y1, [r, g, b], fill = true) => {
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(H, Math.round(y1)); y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, Math.round(x1)); x++) {
      if (!fill && y > y0 + 1 && y < y1 - 2 && x > x0 + 1 && x < x1 - 2) continue;
      const k = (y * W + x) * 3; img[k] = r; img[k + 1] = g; img[k + 2] = b;
    }
  };
  const top = Math.max(...read.cutRate, ...(target?.cutRate || []), 0.5);
  read.cutRate.forEach((c, i) => rect(i * 180 + 20, 200 - (c / top) * 180, i * 180 + 160, 200, [168, 132, 255]));
  (target?.cutRate || []).forEach((c, i) => rect(i * 180 + 14, 200 - (c / top) * 180, i * 180 + 166, 200, [240, 240, 240], false));
  const bars = (shots, seconds, y, colours) => { let t = 0; shots.forEach((l, i) => { rect((t / seconds) * W, y, ((t + l) / seconds) * W - 2, y + 70, colours[i % 2]); t += l; }); };
  bars(read.shots, read.seconds, 230, [[168, 132, 255], [110, 80, 200]]);
  if (target?.shots?.length) bars(target.shots, target.seconds, 320, [[200, 200, 200], [120, 120, 120]]);
  // (a raw PPM, turned into the JPEG the judge reads)
  const ppm = path.join(out, ".edit.ppm");
  fs.writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), img]));
  try { ffmpeg(["-y", "-i", ppm, "-q:v", "3", path.join(out, "edit.jpg")]); files.push(path.join(out, "edit.jpg")); } catch { /* the table still reads */ }
  fs.rmSync(ppm, { force: true });
  const pairs = (read.trace || []).slice(0, 12);
  if (film && pairs.length) {
    const parts = [];
    try {
      for (const [k, c] of pairs.entries()) {
        const one = path.join(out, `.edit-cut-${k}.jpg`);
        const draw = (b, bad) => (b ? `,drawbox=x=${b.box[0]}:y=${b.box[1]}:w=${b.box[2] - b.box[0]}:h=${b.box[3] - b.box[1]}:color=${bad ? "red" : "lime"}@0.9:t=8` : "");
        const bad = c.none || (c.jump > JUMP && !c.moved);
        ffmpeg(["-y", "-ss", Math.max(0, c.t - 1.5 / FPS).toFixed(3), "-i", film, "-ss", (c.t + 1.5 / FPS).toFixed(3), "-i", film, "-filter_complex", `[0:v]trim=end_frame=1${draw(c.a, bad)},scale=270:-2[a];[1:v]trim=end_frame=1${draw(c.b, bad)},scale=270:-2[b];[a][b]hstack=inputs=2[v]`, "-map", "[v]", "-frames:v", "1", "-q:v", "4", one]);
        parts.push(one);
      }
      const sheet = path.join(out, "edit-cuts.jpg");
      const cols = 3;
      if (parts.length === 1) fs.copyFileSync(parts[0], sheet);
      else ffmpeg(["-y", ...parts.flatMap((p) => ["-i", p]), "-filter_complex", `${parts.map((_, i) => `[${i}:v]`).join("")}xstack=inputs=${parts.length}:layout=${parts.map((_, i) => `${(i % cols) ? Array.from({ length: i % cols }, () => "w0").join("+") : "0"}_${Math.floor(i / cols) ? Array.from({ length: Math.floor(i / cols) }, () => "h0").join("+") : "0"}`).join("|")}:fill=black[v]`, "-map", "[v]", "-frames:v", "1", "-q:v", "4", sheet]);
      files.push(sheet);
    } catch { /* the trace is in the table */ } finally { for (const p of parts) fs.rmSync(p, { force: true }); }
  }
  fs.writeFileSync(path.join(out, "edit.txt"), `${table(read, target)}\n${facts(read).map((f) => `- ${f}`).join("\n")}\n${notesOf(read, target).map((n) => `NOTE: ${n.change}`).join("\n")}\n`);
  files.push(path.join(out, "edit.txt"));
  return files;
}

/**
 * The edit read of a film the factory measures (filmMeasure.measureFilm: the film's self-check and the judge's
 * evidence), from what that measure already holds (the print, the pinned mask, the focal read, the breakdown): THE
 * TARGET's references read alike (refRead; the lead reference first), the plan's peak (the payoff's hit, lib/music.js),
 * its files written (write). { notes (ledger notes), table, files, read }.
 */
function forFilm({ film, workDir, print, cues = null, sidecar = {}, pin = null, focal = [], breakdown = null, sb = null, refs = [], lead = null }) {
  const lyrics = readJson(path.join(workDir, "public/data/lyrics.json"));
  const words = (lyrics?.lines || []).flatMap((l) => l.words || []);
  const voice = readJson(path.join(workDir, "voice.json"));
  let peak = null;
  try { peak = sb ? require("./music").payoffOf(sb, voice)?.hit ?? null : null; } catch { /* no plan's peak */ }
  const slugs = [...new Set([lead?.slug, ...refs.map((r) => r?.slug)].filter(Boolean))];
  const target = targetOf(slugs.map((s) => { try { return refRead(s); } catch { return null; } }));
  const read = readFilm(film, { print, cues, words, sidecar, mask: pin, focal, breakdown, plannedPeak: peak });
  if (!read) return { notes: [], table: "", files: [], read: null };
  let files = [];
  try { files = write(workDir, read, target, film); } catch { /* the notes stand without the pictures */ }
  const said = facts(read);
  return { notes: notesOf(read, target), table: [table(read, target), ...said.map((f) => `- ${f}`)].join("\n"), files, read };
}

module.exports = { forFilm, readPrint, tempoOf, refRead, targetOf, notesOf, facts, table, write, flurriesOf, neighboursOf, rates };
