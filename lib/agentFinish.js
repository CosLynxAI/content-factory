/**
 * The film's sound plan as the self-check, the breakdown and the edit read it (soundPlan: the director's cues on their
 * anchors, its spotting's heroes), the music as a piece records it (musicRecord), and the twin's name posting reads (TWIN).
 */
const fs = require("fs");
const path = require("path");
const { logger } = require("./util/log");
const { normalizeEvents, seedOf, spot } = require("./sfx");
const motionPrint = require("./motionPrint");
// (the engine's own word match, so a cue's anchor finds the word the film says in any script)
const { norm } = require("../engine/src/engine/wordNorm.js");

const r3 = (x) => Math.round(x * 1000) / 1000;
const num = (x) => typeof x === "number" && Number.isFinite(x);
/** The starts of each saying of `q` in `lyrics` (a phrase: its words said in a row, punctuation-only tokens skipped); [] for a query of no word. */
function saidAt(lyrics, q) {
  const words = (lyrics?.lines || []).flatMap((l) => l.words || []).filter((w) => norm(w.w));
  const qs = String(q).split(/\s+/).map(norm).filter(Boolean);
  const hits = [];
  if (qs.length) for (let i = 0; i + qs.length <= words.length; i++) if (qs.every((x, k) => norm(words[i + k].w) === x)) hits.push(words[i].start);
  return hits;
}

/**
 * A cue's anchor in seconds (cues.json: an sfx event's or a silence's `anchor`): {word, nth?} its first word, {line} a
 * script line's start, {beat} a music beat, {cue} a moment of the film as rendered by its id (sfx.spot's: a page's CUES
 * name or another event's, `cues` {id: second}), each plus `by` seconds. null when it cannot be placed.
 */
function anchorTime(a, { lyrics, audio, cues = {} }) {
  if (!a || typeof a !== "object") return null;
  const by = num(a.by) ? a.by : 0;
  if (a.word !== undefined) {
    const at = saidAt(lyrics, a.word)[a.nth || 0];
    return num(at) ? r3(at + by) : null;
  }
  if (a.line !== undefined) { const sec = a.line <= 1 ? { start: 0 } : (audio?.sections || []).find((x) => x.name === `s${a.line}`); return sec ? r3(sec.start + by) : null; }
  if (a.beat !== undefined) { const b = (audio?.beats || [])[a.beat]; return num(b) ? r3(b + by) : null; }
  if (a.cue !== undefined) return num(cues[a.cue]) ? r3(cues[a.cue] + by) : null;
  return null;
}

const ANCHORS = ["word", "line", "beat", "cue"];

/**
 * out/cues.json with every anchored cue placed again (anchorTime; one anchored to a film's moment waits for `ctx.cues`): an sfx event's or a music edit's t, a silence's from
 * (its length kept). Returns { cues, moved, lost, unknown } (`lost`: anchors no longer said, a dropped line's words: those
 * cues go, as a cut-down drops them; `unknown`: the cues whose anchor is of no kind in ANCHORS, kept as written, unplaced).
 */
function placeCues(cues, ctx) {
  let moved = 0;
  const lost = [], unknown = [];
  const one = (x, key) => {
    if (!x?.anchor) return x;
    // (a moment's second is the film's as rendered: placed when the mix plans its sounds, agentFinish.soundPlan, never here)
    if (x.anchor.cue !== undefined && !ctx.cues) return x;
    // (an anchor this copy cannot read, an older job's: the director's cue is never deleted for it)
    if (!ANCHORS.some((k) => x.anchor[k] !== undefined)) { unknown.push(x); return x; }
    const t = anchorTime(x.anchor, ctx);
    if (t === null) { lost.push(JSON.stringify(x.anchor)); return null; }
    if (key === "from") { const len = num(x.to) && num(x.from) ? x.to - x.from : 0; if (Math.abs(t - x.from) > 1e-3) moved++; return { ...x, from: t, to: r3(t + len) }; }
    if (Math.abs(t - x.t) > 1e-3) moved++;
    return { ...x, t };
  };
  const out = { ...cues };
  for (const [k, key] of [["sfx", "t"], ["music", "t"], ["silence", "from"]]) if (Array.isArray(cues?.[k])) out[k] = cues[k].map((x) => one(x, key)).filter(Boolean);
  return { cues: out, moved, lost, unknown };
}


// The reel without its music bed, beside it: what is uploaded under an Instagram track attached at posting (a business
// account's: a track of Instagram's commercial library, which the post pack suggests), bound to the reel by reel.nobed.json.
const TWIN = "reel.nobed.mp4";

// An engine event this far outside its timeline entry's span still counts as its (a seam's overlap, rounding).
const SPAN_MARGIN = 0.05;

/**
 * The moments of a film, for its spotting (sfx.spot):
 *  - print: every landing and transition its motion print measured (`print`, or measured now), {t, kind};
 *  - log: what the engine logged while rendering it (`notes`: the render's sidecar), on the film's own clock, each event on
 *    screen (one outside its entry's span never was), and timeline: its entries {id, start, end, layer?}.
 */
function filmMoments(film, notes, print = null) {
  const out = { print: [], log: [], timeline: [] };
  const p = print || motionPrint.printOf(film);
  if (p) for (const l of [...(p.landings || []), ...(p.transitions || [])]) if (Number.isFinite(l?.t)) out.print.push({ t: l.t, kind: l.kind });
  let side = {};
  try { side = JSON.parse(fs.readFileSync(notes, "utf8")) || {}; } catch { /* no log */ }
  const timeline = (Array.isArray(side.timeline) ? side.timeline : []).filter((e) => Number.isFinite(e?.start) && Number.isFinite(e?.end)).sort((a, b) => a.start - b.start);
  out.timeline = timeline.map(({ id, start, end, layer }) => ({ id, start, end, ...(layer ? { layer } : {}) }));
  const entry = new Map(timeline.map((e) => [e.id, e]));
  const onScreen = (e) => { const s = entry.get(e.scene); return !s || (e.t >= s.start - SPAN_MARGIN && e.t <= s.end + SPAN_MARGIN); };
  for (const e of Array.isArray(side.motionEvents) ? side.motionEvents : []) if (e && Number.isFinite(e.t) && onScreen(e)) out.log.push(e);
  out.print.sort((a, b) => a.t - b.t);
  return out;
}

/** The job's music plan as the mix reads it ({plan: {bars, dropAt}}), from the job's music.json beside the workspace; null without one. */
function jobMusic(workDir) {
  try { return { plan: JSON.parse(fs.readFileSync(path.join(path.dirname(workDir), "music.json"), "utf8")) }; } catch { return null; }
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
// A hero's hit lands this far before its line's first word (in the breath before it).
const HERO_LEAD = 0.15;

/**
 * The sound plan's facts a film's spotting reads: each hero line's hit second (its section's first word
 * less HERO_LEAD when narrated, never before 0.5 s), how many acts the arc names, the music grid and whether a voice carries
 * the lines. From the job beside the workspace (storyboard.json's treatment.sound) and the workspace's public/data.
 */
function soundFacts(workDir) {
  const sb = readJson(path.join(path.dirname(workDir), "storyboard.json"));
  const audio = readJson(path.join(workDir, "public/data/audio.json"));
  const plan = sb?.treatment?.sound || {};
  const narrated = sb?.narrated !== false;
  const heroes = (Array.isArray(plan.heroes) ? plan.heroes : []).map((n) => {
    const w = (audio?.sections || []).find((x) => x.name === `s${n}`);
    if (!(w && Number.isFinite(w.start))) logger.warn(`Factory: sound hero line ${n} matches no section of the film: it gets no hero sound.`);
    return w && Number.isFinite(w.start) ? { line: n, hit: Math.round(Math.max(0.5, w.start - (narrated ? HERO_LEAD : 0)) * 1000) / 1000 } : null;
  }).filter(Boolean);
  const acts = String(plan.arc || "").split(/[\n;]+/).filter((x) => x.trim()).length || 1;
  return { heroes, acts, beats: audio?.beats || [], narrated };
}

/**
 * The film's spotting: sfx.spot of its render's moments (`moments`: filmMoments', read here when null) and its sound
 * plan (soundFacts): the motion events (out/spotting.json's list) and the heroes built in layers with the music out before
 * each; the rest of the film's sound is the director's cast. Returns sfx.spot's {events, cues: {sfx, music}} and the plan's facts.
 */
function spotFilm({ film, workDir = path.resolve(path.dirname(film), ".."), seconds, notes = `${film}.json`, print = null }) {
  const facts = soundFacts(workDir);
  const spotted = spot({ moments: filmMoments(film, notes, print), beats: facts.beats, seconds, heroes: facts.heroes, narrated: facts.narrated });
  return { ...spotted, ...facts };
}

/**
 * The sounds the mix plays, planned once for the mix and for everything that reads them before it (the judges'
 * cue sheet, the self-check): the cues the director left (out/cues.json), each placed on its anchor against the film as
 * rendered (placeCues: a page's CUES moment or another spotted event by its id, on the render's own clock; a word, a
 * line or a beat), then given their files (normalizeEvents, the turns seeded by the workspace). A film whose cues list
 * no "sfx" at all has not been through the sound milestone: the sound plan's heroes play. A cue with no anchor, one
 * whose anchor names nothing in this film or is of no kind it places, and one the mix leaves out is a line of `unplayed`: the mix says each.
 * `music` defaults to the job's plan (jobMusic). Returns {events, cues (as placed), unplayed, seed, spotting (spotFilm's),
 * musicEdits (the music's edit list the mix plays: the one planned with the track, music.json "edits", and the holes the
 * spotter cuts before the sound plan's heroes)}.
 */
function soundPlan({ film, cues, seconds, workDir = path.resolve(path.dirname(film), ".."), music = jobMusic(workDir), notes = `${film}.json`, print = null }) {
  const spotting = spotFilm({ film, workDir, seconds, notes, print });
  const given = cues || {}, unplayed = [];
  // (each cue named by its place in out/cues.json)
  const sfx = (Array.isArray(given.sfx) ? given.sfx : spotting.cues.sfx).map((c, of) => ({ ...c, of }));
  for (const c of sfx) if (!c.anchor) unplayed.push(`cue ${c.of} (${c.kind || "layers"}) has no anchor: it plays nothing (a sound lands on its picture's {"cue": "<shot>.<name>"}, a word, a line or a beat, never a bare second)`);
  const data = path.join(workDir, "public/data"), audio = readJson(path.join(data, "audio.json"));
  const placed = placeCues({ ...given, sfx: sfx.filter((c) => c.anchor) }, { lyrics: readJson(path.join(data, "lyrics.json")), audio, cues: Object.fromEntries(spotting.events.map((e) => [e.id, e.t])) });
  for (const a of placed.lost) unplayed.push(`the anchor ${a} names nothing in this film: its cue plays nothing (out/spotting.json lists the film's cues)`);
  for (const c of placed.unknown) unplayed.push(`the anchor ${JSON.stringify(c.anchor)} is of no kind the mix places: its cue plays nothing (anchor it to a {"cue"}, a word, a line or a beat)`);
  const played = Object.fromEntries(Object.entries(placed.cues).map(([k, v]) => [k, Array.isArray(v) ? v.filter((c) => !placed.unknown.includes(c)) : v]));
  const seed = seedOf(workDir);
  return { events: normalizeEvents(played, seconds, { root: workDir, seed, said: unplayed }), cues: played, unplayed, seed, spotting, musicEdits: [...(music?.plan?.edits || []), ...spotting.cues.music] };
}

/**
 * The music as a piece records it (sound.json, the ledger): one shape for every caller. `start` is the
 * second of the track the film really starts on, when the mix moved it from the plan's.
 */
function musicRecord(m, { start } = {}) {
  if (!m) return null;
  return { id: m.track.id, title: m.track.title, artist: m.track.artist, mood: m.track.mood, start: Number.isFinite(start) ? start : m.plan.start, bpm: m.plan.bpm, dropAt: m.plan.dropAt, ...(m.track.trending ? { trending: true } : {}) };
}

module.exports = { TWIN, filmMoments, soundFacts, soundPlan, musicRecord, anchorTime, placeCues };
