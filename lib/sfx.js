/**
 * Sound effects for reels: one WAV the length of the film with every effect placed where the film's motion lands. Code spots
 * the motion (spot: out/spotting.json lists every event the film made, its class, size and time, each with an id) and the
 * director casts it (out/cues.json "sfx": which events sound, with what recording, and which stay silent: a hole is a sound
 * too), a cue anchored to its event so a new voice take, track or length moves it with the picture. The effects are
 * recordings in library/sfx/ (where each came from: its README), listed in its catalog.json, and the asset vault's single
 * sounds (vault.json): each file's kind (a job: transitions, hits, UI, foley, tonal, beds), its hit (the second of the file
 * that lands on the cue: a whoosh's peak, a riser's end, typing's first key), its length, its loudness at the hit and, when
 * it rings on a pitch, its note.
 *
 * A kind with several files plays them in turn, so a reel never repeats a whoosh back to back; an event
 * may name its file ("sample"), or a sound the agent took off the web into its workspace (grab.js: "file",
 * measured here as the catalogue is, its "hit" the agent's when it gives one). One level model sets them all (renderSfx):
 * each sound's gain puts its hit at its role's target against the louder of the voice and the music at that moment
 * (the 50 ms level envelopes of the two, as the mix plays them), and where it plays over words its 1-4 kHz is cut 6 dB
 * so the recording stays whole and the words stay clear. The mix puts no further cut on the effects. A cue may be layered
 * ("layers": a build ending on its t, a body and a tail starting on it), panned ("pan", or "with" a move's way) and
 * given a hole ("hole": lib/mix.js dips the bed and the effects before it, never the voice).
 *
 * A recording with a note plays in the film's key (lib/key.js: the music's notes, read from its spectrum): tuned to the
 * nearest of them by pitched(), and the kinds "body" (a sine and its octave dying away, under a recorded click) and
 * "thump" (a sub falling onto its note) are made on them, so many sources sound like one instrument.
 *
 * Nothing is rationed: every cue listed plays, none closer than GAP to another unless they are layers of
 * one cue. plan() gives each event the sound it plays ("sound": a catalogue file name), never the same one at the same pitch
 * ("pitch", semitones) within REPEAT_S, a tonal file (the catalogue's "tonal") never twice running and at most TONAL_MAX times a
 * reel. designRead() is the sound's design read, for the cue sheet's head (lib/breakdown.js cueSheet) and the self-check's
 * notes (designNotes): how many sounds, how many hits sit on the beat, the hero hierarchy.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { logger } = require("./util/log");
const store = require("./store");
const notes = require("./key");
const { FAMILY, TEXTURE } = require("./hearing");

const SFX_DIR = path.join(require("./util/paths").LIBRARY_DIR, "sfx");
// {file: {kind, hit, seconds, loudness, its tags}} (every one CC0 or our own: no credit owed): the ones this machine has or can have (lib/store.js: a free file, or a recipe
// whose source is not gone)
const CATALOG = Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(path.join(SFX_DIR, "catalog.json"), "utf8"))).filter(([file]) => store.has(`sfx/${file}`)));
const FILES = {};
for (const [file, s] of Object.entries(CATALOG)) (FILES[s.kind] ||= []).push(file);
/**
 * The asset vault's single sounds (written by scripts/sfx-tags.js --vault: library/sfx/vault.json, the packs a copy may
 * have, read alike by every copy): {"<id>@<at>": {id, at (its second in the vault's file), seconds, hit, loudness, kind,
 * label, tonal, pack, buyers}}, when the vault is set up.
 * They join their kind's files after the library's (a kind the library has no file of, a downlifter or a drone, is a kind
 * from them); fetchSounds fetches the ones a mix plays.
 */
const VAULT = (() => {
  const vault = require("./vault");
  if (!vault.base() || !vault.key()) return {};
  let all = {};
  try { all = JSON.parse(fs.readFileSync(path.join(SFX_DIR, "vault.json"), "utf8")); } catch { /* none */ }
  return Object.fromEntries(Object.entries(all).filter(([, s]) => FAMILY[s.kind] && s.buyers === true));
})();
for (const [key, s] of Object.entries(VAULT)) (FILES[s.kind] ||= []).push(key);
/** A sound's catalogue row (library) or vault row: its kind, hit, seconds, loudness, label, tonal and note; {} for none. */
const tagsOf = (name) => CATALOG[name] || VAULT[name] || {};

const SR = 48000;
const TAU = Math.PI * 2;

// The kinds made here, on a note of the film's key, not recorded: `register` is the lowest MIDI note each plays in (the key's
// tonic is folded into the octave from it), `make` its sample at t s from its note's hz, `seconds` its length. A body is a
// sine and its octave dying away, the pitch a recorded click lacks (a UI sound stays a recording: the body sits under it);
// a thump is a sub falling onto its note over a body two octaves up, as the reference reel's thumps sit (a phone plays the body).
const SYNTH = {
  body: { register: 69, seconds: 0.4, make: (hz, t) => 0.5 * Math.sin(TAU * hz * t) * Math.exp(-28 * t) + 0.12 * Math.sin(TAU * 2 * hz * t) * Math.exp(-45 * t) },
  thump: { register: 33, seconds: 0.6, make: (hz, t) => (Math.sin(TAU * hz * (t + 0.045 * (1 - Math.exp(-t / 0.03)))) * Math.exp(-9 * t) + 0.5 * Math.sin(TAU * 4 * hz * t) * Math.exp(-30 * t)) * Math.min(1, t / 0.003) },
};
const KINDS = [...Object.keys(FILES), ...Object.keys(SYNTH)];

// What each kind is for, as the level model places it: a hit, a move (a whoosh or a build), a UI sound or foley, a bed (a kind not here is UI).
const ROLE = {
  impact: "hit", thump: "hit", stamp: "hit", boom: "hit", scratch: "hit", meme: "hit", braam: "hit", stinger: "hit",
  whoosh: "move", swipe: "move", riser: "move", reverse: "move", tapestop: "move", glitch: "move", whip: "move", suck: "move", downlifter: "move", logo: "move",
  clock: "foley", heartbeat: "foley", paper: "foley", pen: "foley", hand: "foley", cloth: "foley",
  room: "bed", drone: "bed", air: "bed",
};
// Where a role's hit lands, in dB over the louder of the voice and the music at its moment ([at weight 0, at weight 1]): the
// references put their hits level with or over the music; under words a sound steps down, never out (a sound 20-33 dB under
// the voice is a failed mix). A bed sits under both: it is the room, never the event.
const OVER = { hit: [0, 3], move: [-3, 0], ui: [-8, -4], foley: [-10, -6], bed: [-16, -12] };

const GAP = 0.06;
const ROLES = Object.keys(OVER);
const roleOf = (e) => e.role || ROLE[e.kind] || "ui";
// A build, a body, a tail and a sweetener.
const LAYERS_MAX = 4;
// The same sound at the same pitch never twice within REPEAT_S; a tonal file (a held pitch: a beep, a bell) never twice
// running and at most TONAL_MAX times a reel: identical repeats with no arc are what sounds synthesized.
const REPEAT_S = 4, TONAL_MAX = 3;
const peakOf = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-6);

/** A sound's loudest point: its first sample within 1 dB of its peak. */
function hitOf(x) {
  const peak = peakOf(x);
  let hit = 0;
  while (hit < x.length - 1 && Math.abs(x[hit]) < peak * 0.89) hit++;
  return hit;
}

/**
 * dB RMS over the 130 ms around a sound's loudest point (hitOf, from 10 ms before it), silence past its ends: how
 * loud it lands.
 */
function loudnessOf(x) {
  const hit = hitOf(x);
  const a = Math.max(0, hit - Math.round(0.01 * SR));
  const b = Math.min(x.length, hit + Math.round(0.12 * SR));
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return 10 * Math.log10(1e-12 + s / Math.round(0.13 * SR));
}

const dB = (v) => Math.round(200 * Math.log10(Math.max(v, 1e-6))) / 10;
const sec = (i) => Math.round((i / SR) * 1000) / 1000;

/**
 * What a sound is, measured as the catalogue is (48 kHz mono): its length; where it starts and ends (its first and
 * last sample within 40 dB of its peak) and where it lands (hitOf), in seconds; its loudness (loudnessOf) and peak in
 * dB; its floor, its quietest 50 ms (dB: the silence round a clean sound sits far under its loudness, a clip off a
 * video keeps its room, its music or its talk there); and its clipped samples.
 */
function study(x) {
  const quiet = peakOf(x) * 0.01;
  let onset = 0, end = x.length - 1;
  while (onset < end && Math.abs(x[onset]) < quiet) onset++;
  while (end > onset && Math.abs(x[end]) < quiet) end--;
  const w = Math.round(0.05 * SR);
  let floor = null;
  for (let a = 0; a + w <= x.length; a += w / 2) {
    let s = 0;
    for (let i = a; i < a + w; i++) s += x[i] * x[i];
    floor = Math.min(floor ?? Infinity, Math.sqrt(s / w));
  }
  return { seconds: sec(x.length), onset: sec(onset), hit: sec(hitOf(x)), end: sec(end), loudness: Math.round(loudnessOf(x) * 10) / 10, peak: dB(peakOf(x)), floor: floor === null ? null : dB(floor), clipped: x.reduce((n, v) => n + (Math.abs(v) >= 0.999), 0) };
}

/** `rel` (a path the agent wrote) as the real absolute path of a file inside its workspace `root`, else null. */
function ownFile(root, rel) {
  try {
    const f = fs.realpathSync.native(path.resolve(root, rel));
    return require("./util/paths").within(fs.realpathSync.native(root), f) && fs.statSync(f).isFile() ? f : null;
  } catch { return null; }
}

/**
 * Clean list of events from the cues: known kinds, inside the film, spaced and capped as above (the heavier kept);
 * "sample" stays when it names a file of the event's kind, "file" (with its "hit", seconds into it) when it names a file
 * inside the workspace `root` (as its absolute path), "pitch" (semitones, whole, -12..12) when it is not 0, "note" (a made
 * kind's: a name with its octave) when it parses, "pan" (-1..1, or
 * "with" and its "way" 1 or -1) and what plan() matches a file to: "seconds" (the move it covers, up to 10), "dir" (in,
 * out, up, down) and "texture" (one of hearing.TEXTURE's words). A cue with "layers" ([{kind, seconds?, weight?, dir?}]:
 * up to LAYERS_MAX) is one event a layer, all on its t: a build ends there, a body and a tail start there; the layers of
 * one cue are never thinned against each other, and each is marked `hero` when its cue is. No "sfx" list in the cues: no
 * sound. Each kept event is given its sound (plan, the kind's files taking turns from `seed`). A cue that plays nothing or not
 * as asked is said: a line each into `said` (the mix's report), else the log; a cue is named by its "of" (its place in
 * out/cues.json), else its place in the list.
 */
function normalizeEvents(cues, seconds, { root = null, seed = 11, said = null } = {}) {
  const list = Array.isArray(cues?.sfx) ? cues.sfx : [];
  const tell = (line) => (said ? said.push(line) : logger.warn(`Factory: ${line}`));
  // (in-range first, so invalid or out-of-range entries never consume the 400-entry allowance)
  const skipped = [];
  const playable = list.filter((e, i) => { const t = Number(e?.t); const ok = Number.isFinite(t) && t >= 0 && t <= seconds; if (!ok) skipped.push(`${e?.of ?? i} (${e?.t === undefined ? "no t" : JSON.stringify(e.t)})`); return ok; });
  if (skipped.length) tell(`${skipped.length} cue(s) of the plan have no time inside the film (0-${Number(seconds).toFixed(1)} s) and play nothing: cue ${skipped.slice(0, 5).join(", ")}${skipped.length > 5 ? ", ..." : ""}.`);
  if (playable.length > 400) tell(`the cue plan holds ${playable.length} in-range cues; the mix plays the first 400 (omitted from ${Number(playable[400]?.t).toFixed(1)} s: ${playable.slice(400, 403).map((e) => Number(e.t).toFixed(1)).join(", ")}${playable.length > 403 ? ", ..." : ""})`);
  const out = [];
  const one = (e, cue, extra = {}) => {
    const kind = String(e?.kind || "").toLowerCase().trim();
    const own = root && typeof e?.file === "string" ? ownFile(root, e.file) : null;
    // (a sound of its own plays under any kind word it names; a catalogue sound only under a kind the catalogue has)
    if (!(KINDS.includes(kind) || (own && /^[a-z][a-z -]{0,30}$/.test(kind)))) {
      tell(`cue ${cue} ${kind ? `names kind "${String(e?.kind).slice(0, 30)}", which the catalogue has not` : "names no kind"}: the cue plays nothing (kinds: ${KINDS.slice(0, 8).join(", ")}...)`);
      return;
    }
    const role = ROLES.includes(e.role) ? { role: e.role } : {};
    const t = Number(extra.t ?? e?.t);
    // (an explicit file or sample the factory cannot honor is a loud diagnostic, never a silent substitution)
    if (root && typeof e?.file === "string" && !own) tell(`cue ${cue} at ${Number.isFinite(t) ? t.toFixed(2) : e?.t} s names file "${e.file}" which cannot be read (missing, unreadable or outside the workspace): ${KINDS.includes(kind) ? `the ${kind} catalogue sound plays instead` : "the cue plays nothing"}.`);
    else if (e?.sample !== undefined && !(FILES[kind] || []).includes(`${e.sample}.mp3`)) tell(`cue ${cue} at ${Number.isFinite(t) ? t.toFixed(2) : e?.t} s names sample "${e.sample}" which the catalogue has not for kind "${kind || "?"}": automatic selection instead.`);
    const w = Number.isFinite(Number(e.weight)) ? Math.max(0, Math.min(1, Number(e.weight))) : 0.6;
    const hit = Number.isFinite(e.hit) && e.hit >= 0 ? { hit: e.hit } : {};
    const p = Math.round(Math.max(-12, Math.min(12, Number(e.pitch) || 0)));
    const sec = Number(e.seconds), dir = String(e.dir || "").toLowerCase(), tex = String(e.texture || "").toLowerCase();
    const move = { ...(sec > 0 && sec <= 10 ? { seconds: Math.round(sec * 100) / 100 } : {}), ...(["in", "out", "up", "down"].includes(dir) ? { dir } : {}), ...(TEXTURE[tex] ? { texture: tex } : {}) };
    const pan = e.pan === "with" ? { pan: "with", way: Number(e.way) < 0 ? -1 : 1 } : Number.isFinite(Number(e.pan)) && e.pan !== null && e.pan !== "" && Number(e.pan) !== 0 ? { pan: Math.max(-1, Math.min(1, Number(e.pan))) } : {};
    out.push({ t, kind, weight: w, cue, ...role, ...(extra.hero ? { hero: true } : {}), ...(p ? { pitch: p } : {}), ...move, ...pan, ...(own ? { file: own, ...hit } : SYNTH[kind] ? { synth: kind, ...(Number.isFinite(notes.parseNote(e.note)) ? { note: String(e.note) } : {}) } : (FILES[kind] || []).includes(`${e.sample}.mp3`) ? { sample: String(e.sample) } : {}) });
  };
  for (const e of playable.slice(0, 400)) {
    const i = e.of ?? list.indexOf(e), t = Number(e?.t);
    if (Array.isArray(e.layers) && e.layers.length > LAYERS_MAX) tell(`cue ${i} at ${t.toFixed(2)} s lists ${e.layers.length} layers; the mix plays the first ${LAYERS_MAX}.`);
    if (Array.isArray(e.layers)) for (const l of e.layers.slice(0, LAYERS_MAX)) one({ ...l, weight: l?.weight ?? e.weight, pan: l?.pan ?? e.pan, way: l?.way ?? e.way }, i, { t, hero: e.hero === true });
    else one(e, i, { hero: e.hero === true });
  }
  const spaced = [], thinned = [];
  for (const e of [...out].sort((a, b) => b.weight - a.weight || a.t - b.t)) {
    if (spaced.some((x) => Math.abs(x.t - e.t) < GAP && x.cue !== e.cue)) { thinned.push(`cue ${e.cue} at ${e.t.toFixed(2)} s`); continue; }
    spaced.push(e);
  }
  if (thinned.length) tell(`${thinned.length} cue(s) lay within ${GAP} s of a heavier one and were left out: ${thinned.slice(0, 5).join(", ")}${thinned.length > 5 ? ", ..." : ""}.`);
  return plan(spaced.sort((a, b) => a.t - b.t).map(({ cue, ...e }) => e), seed, undefined, said);
}

/**
 * Gives each event (in time order) the catalogue file it plays as its "sound", unless it plays its own "file", is made
 * ("synth") or already has one: the one it names ("sample"), else the file of its kind that fits it best (fitOf), its kind's files
 * taking turns from `seed` among equals. Never the same sound at the same pitch within REPEAT_S of itself, a tonal file
 * never right after itself nor over TONAL_MAX times (an event that already has its sound counts too): an event with no
 * file left that keeps those, of the files `can` allows, is dropped (a named one included), said into `said`, else the log.
 * Returns the events kept.
 */
function plan(events, seed = 11, can = () => true, said = null) {
  const tell = (line) => (said ? said.push(line) : logger.warn(`Factory: ${line}`));
  const turn = {}, plays = {}, last = {}, lastDirected = {};
  let prev = null;
  const out = [];
  for (const e of events) {
    const key = (f) => `${f}@${e.pitch || 0}`;
    if (e.file || e.sound || e.synth) {
      // (a directed sound counts against the repeat rules like a library pick: an identical repeat of the same
      // recording or generated voice at the same pitch inside four seconds is one hit played once; a variation
      // the director shaped (its hit, sample or seconds) is deliberate and plays. A tonal catalogue file never stacks.)
      const id = e.file || e.sound || `synth:${e.synth}`;
      const tonal = tagsOf(e.sound || "").tonal;
      const was = lastDirected[id];
      const same = was && was.pitch === (e.pitch || 0) && (was.hit ?? null) === (e.hit ?? null) && (was.sample ?? null) === (e.sample ?? null) && (was.seconds ?? null) === (e.seconds ?? null);
      if ((same && e.t - was.t < REPEAT_S) || (tonal && (prev === id || (plays[id] || 0) >= TONAL_MAX))) { tell(`the ${e.kind} at ${e.t.toFixed(2)} s plays nothing: ${same && e.t - was.t < REPEAT_S ? `the same sound at the same pitch played ${(e.t - was.t).toFixed(2)} s before (${REPEAT_S} s apart at least)` : `a tonal sound never plays twice running nor over ${TONAL_MAX} times`}`); continue; }
      last[key(id)] = e.t; lastDirected[id] = { t: e.t, pitch: e.pitch || 0, hit: e.hit, sample: e.sample, seconds: e.seconds }; plays[id] = (plays[id] || 0) + 1; prev = id;
      out.push(e); continue;
    }
    const files = (e.sample ? [`${e.sample}.mp3`] : FILES[e.kind] || []).filter(can);
    turn[e.kind] = (turn[e.kind] ?? seed) + 1;
    const ok = (f) => !(e.t - (last[key(f)] ?? -Infinity) < REPEAT_S) && !(tagsOf(f).tonal && (prev === f || (plays[f] || 0) >= TONAL_MAX));
    const pick = files.map((_, i) => files[(turn[e.kind] + i) % files.length]).filter(ok).reduce((a, f) => (a === undefined || fitOf(f, e, plays) > fitOf(a, e, plays) ? f : a), undefined);
    if (!pick) { tell(`the ${e.kind} at ${e.t.toFixed(2)} s plays nothing: no ${e.sample ? `"${e.sample}"` : `${e.kind} file`} left that keeps the repeat rules (the same sound at the same pitch ${REPEAT_S} s apart at least, a tonal one never twice running nor over ${TONAL_MAX} times)`); continue; }
    last[key(pick)] = e.t;
    plays[pick] = (plays[pick] || 0) + 1;
    prev = pick;
    out.push({ ...e, sound: pick });
  }
  return out;
}

// how much a file's fit loses for each time it already played in the reel (a kind's best file still takes turns)
const REPLAY = 0.5;
/**
 * How well catalogue sound `f` fits cue `e` (the taxonomy's matching rule, on the sound's measured tags; higher is
 * better): its length against the move it covers (e.seconds: a whoosh or a swipe as long as the move, a riser or a
 * reverse swell building that long, within 30% fits), its pitch against the move's direction (e.dir: "in" or "up" a
 * rising sound, "out" or "down" a falling one), its weight among its kind's files against the cue's weight (the heavy
 * cue gets the kind's heaviest file), its texture against the one the cue names (e.texture), less REPLAY a play.
 */
function fitOf(f, e, plays) {
  const g = tagsOf(f);
  let fit = -REPLAY * (plays[f] || 0);
  const span = FAMILY[e.kind] === "build" ? g.hit : g.length;
  if (e.seconds > 0 && span > 0) fit -= Math.min(2, Math.abs(Math.log(span / e.seconds)) / Math.log(1.3)) / 2;
  if (e.dir && g.pitchMove) fit += g.pitchMove === (/^(in|up)$/.test(e.dir) ? "rising" : "falling") ? 1 : g.pitchMove === "flat" ? 0 : -1;
  const ws = (FILES[e.kind] || []).map((x) => tagsOf(x).weight).filter(Number.isFinite);
  if (Number.isFinite(g.weight) && ws.length > 1 && Math.max(...ws) > Math.min(...ws)) fit -= Math.abs((g.weight - Math.min(...ws)) / (Math.max(...ws) - Math.min(...ws)) - (e.weight ?? 0.6));
  if (e.texture && g.texture?.includes(e.texture)) fit += 1;
  return fit;
}

/** A stable seed for the turns of a reel's sounds from its workspace, so its review and its mix pick the same files. */
const seedOf = (dir) => [...path.resolve(String(dir || ""))].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 100000;

/**
 * The sound's design read of `events` (as normalizeEvents gives them) in a film of `seconds`, with `edits` (the
 * music edits that change its section: editsOf): { seconds, sounds (the events), perTen (sounds a 10 s), tonal (the plays
 * of tonal files), repeats (the most times one sound plays), bare (the longest stretch with no sound, s), edits }, and
 * with `beats` (the music grid) also onBeat (onBeatShare's) and the hero hierarchy (`crowded`: hits within one weight step
 * of a hero's, STEP), and `stacks` ([{from, to, kinds}]: three or more separate moments, a cue's layers one moment, each
 * within RUN_WITHIN of the one before: a pile of small sounds no ear parses). A report, never a target: how many sounds
 * a film wants is its director's cast.
 */
function designRead(events, seconds, edits = 0, { beats = [] } = {}) {
  const ts = [0, ...events.map((e) => e.t).sort((a, b) => a - b), seconds];
  const times = {};
  for (const e of events) { const k = e.file || e.sound || e.kind; times[k] = (times[k] || 0) + 1; }
  const heroes = events.filter((e) => e.hero);
  const top = Math.max(0, ...heroes.map((e) => e.weight));
  const crowded = heroes.length ? events.filter((e) => !e.hero && ["hit", "move"].includes(roleOf(e)) && e.weight > top - STEP && !heroes.some((h) => Math.abs(h.t - e.t) < 0.4)) : [];
  const stacks = [];
  let run = [];
  const close = () => { if (new Set(run.map((e) => e.t)).size >= 3) stacks.push({ from: run[0].t, to: run[run.length - 1].t, kinds: run.map((e) => e.kind) }); };
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    if (run.length && e.t - run[run.length - 1].t > RUN_WITHIN) { close(); run = []; }
    run.push(e);
  }
  close();
  return {
    seconds: Math.round(seconds * 10) / 10,
    sounds: events.length,
    perTen: Math.round((events.length / Math.max(seconds, 1)) * 100) / 10,
    tonal: events.filter((e) => tagsOf(e.sound).tonal).length,
    repeats: Math.max(0, ...Object.values(times)),
    bare: Math.round(Math.max(...ts.slice(1).map((t, i) => t - ts[i])) * 10) / 10,
    edits,
    onBeat: onBeatShare(events, beats),
    heroes: new Set(heroes.map((e) => e.t)).size,
    crowded: crowded.map((e) => ({ t: e.t, kind: e.kind, weight: e.weight })),
    stacks,
  };
}

/** How many edits of the music's edit list `music` change its section in a film of `seconds` (lib/mix.js changesOf: a switch, a level move, a stem strip, a hard entry or stop, a drop-out of a second or more; a silence, a hole or a short drop is a breath in the same bed). */
const editsOf = (music = [], seconds = Infinity) => { const m = require("./mix"); return m.changesOf(m.soundEdits({}, seconds || Infinity, music)); };

/**
 * designRead as the cue sheet's one line: what code measured of this film's sound, beside `ref` (the references' measured
 * numbers, {perSecond, onBeat}, when a sound read of them is at hand: never a hard-coded range).
 */
function readLine(r, ref = null) {
  const parts = [
    `${r.sounds} sounds in ${r.seconds} s (${r.perTen} a 10 s${ref?.perSecond ? `; the references' ${Math.round(ref.perSecond * 100) / 10}` : ""})`,
    ...(r.onBeat ? [`${Math.round(r.onBeat.share * 100)}% of ${r.onBeat.hits} hits on the beat (chance ${r.onBeat.chance === null ? "?" : `${Math.round(r.onBeat.chance * 100)}%`}${ref?.onBeat ? `, the references' ${Math.round(ref.onBeat * 100)}%` : ""})`] : []),
    `${r.heroes} hero${r.heroes === 1 ? "" : "es"} built in layers`,
    `${r.tonal} tonal plays, one sound at most ${r.repeats} times, the longest bare stretch ${r.bare} s, ${r.edits} music edits that change the section`,
  ];
  return `sound design: ${parts.join("; ")}`;
}

/**
 * The self-check's notes on the sound's design, from `read` (designRead's): a hit within one weight step of a hero's (the
 * biggest moment gets the heaviest sound and nothing else comes within one step of it). Hints for the film agent, never a gate.
 */
function designNotes(read) {
  return [
    ...(read.crowded.length ? [`sound: ${read.crowded.length} other hit${read.crowded.length === 1 ? "" : "s"} within one weight step of a hero's (${read.crowded.slice(0, 3).map((c) => `${c.t.toFixed(1)} s ${c.kind} ${c.weight}`).join(", ")}): the biggest moment gets the heaviest, widest sound and nothing else comes within one step of it`] : []),
    ...(read.stacks || []).map((k) => `sound: ${k.from.toFixed(2)}-${k.to.toFixed(2)} s stacks ${k.kinds.join(", ")}, each within ${RUN_WITHIN} s of the one before: unless it is a run on purpose (a typed line, a count), keep the sound that carries the moment and cut the rest (out/cues.json)`),
  ];
}

// ---------------------------------------------------------------- spotting

const FPS = 30;
// One weight step (the catalogue's five weights over weight 0..1): no other hit sits this close under a hero.
const STEP = 0.2;
// A repeated landing is a run: two within RUN_WITHIN s of the last are one run (its events numbered `run`), and two within RUN_GAP s are one.
const RUN_WITHIN = 0.6, RUN_GAP = 0.12;
// A hero's hit lands this far before its line's first word (the breath before it: lib/agentFinish.js HERO_LEAD) and is built over BUILD_S;
// the music is out for HOLE_S before it.
const HIT_LEAD = 0.15, BUILD_S = 1.6, HOLE_S = 0.3;

// How big each seam card's change is (a whip the biggest, a defocus the least): the size of its event. What sound it takes, if any, is the director's.
const SEAM = {
  whip: 0.75, spin: 0.7, slide: 0.55, panels: 0.5, defocus: 0.35, station: 0.5, dolly: 0.6, swoop: 0.6, move: 0.55, pull: 0.45, iris: 0.5, into: 0.5,
  relook: 0.7, implode: 0.75, flash: 0.7, leak: 0.5, dip: 0.3, peel: 0.45, tear: 0.5, glitch: 0.45,
};
// How big each kind of thing arriving is (what arrives), and how a way of arriving scales it; a fade is no sound.
const WHAT = { stamp: 0.7, figure: 0.5, card: 0.5, page: 0.5, chip: 0.3, label: 0.25, mark: 0.3, item: 0.25, word: 0.2, text: 0.2, pointer: 0.25 };
const HOW = { pop: 1, scale: 0.9, move: 0.7, draw: 0.6, type: 0.6, build: 0.6 };

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const r3 = (v) => Math.round(v * 1000) / 1000;
const pick = (...kinds) => kinds.flat().find((k) => KINDS.includes(k)) || null;

/**
 * The classes a motion event has: [{class, t, size, ...}] (class a SEAM key, "camera", "slam", "stamp", "type",
 * "draw", "swipe", "cut", "freeze", "ramp", "reverse", "burst", "stutter", "landing", or "cue": a HyperFrames page's CUES
 * moment, with its `name`); time `t` is where a sound lands. `log` is the render's on-screen motion events
 * (agentFinish.filmMoments' `log`).
 */
function classify(e) {
  const out = [];
  const span = Number.isFinite(e.t0) && Number.isFinite(e.t1) ? Math.max(0, e.t1 - e.t0) : 0;
  if (e.k === "cue" && e.name) out.push({ class: "cue", t: e.t, size: 0.5, name: String(e.name) });
  else if (e.k === "cam" && Number.isFinite(e.t0) && e.t > e.t0) {
    const speed = Number(e.vmax) > 0 ? Number(e.vmax) : Number(e.dist) > 0 ? Number(e.dist) / (e.t - e.t0) : 0;
    out.push({ class: "camera", t: Number.isFinite(e.peak) ? e.peak : (e.t0 + e.t) / 2, size: clamp01(speed / 2500), seconds: r3(e.t - e.t0), speed: Math.round(speed) });
  } else if (e.k === "seam") {
    const key = Object.keys(SEAM).find((k) => String(e.kind || "").toLowerCase().includes(k)) || "move";
    out.push({ class: `seam:${key}`, t: e.t, size: clamp01(0.3 + SEAM[key] * 0.7), seconds: r3(span || 0.4), t0: e.t0, t1: e.t1, edge: key });
  } else if (e.k === "hit") out.push({ class: "slam", t: e.t, size: clamp01(0.4 + (Number(e.px) || 10) / 60) });
  else if (e.k === "impact") out.push({ class: "slam", t: e.t, size: 0.9 });
  else if (e.k === "freeze" && Number(e.hold) >= 0.4) out.push({ class: "freeze", t: e.t, size: clamp01(0.3 + e.hold / 2) });
  else if (e.k === "ramp" && Number(e.speed) < 0.5) out.push({ class: "ramp", t: e.t, size: 0.45 });
  else if (e.k === "tempo") {
    const kind = e.kind === "reverse" ? "reverse" : e.kind === "burst" ? "burst" : e.kind === "stutter" ? "stutter" : null;
    if (kind) out.push({ class: kind, t: kind === "reverse" ? e.t1 ?? e.t : e.t, size: 0.45, seconds: r3(span || 0.4) });
  } else if (e.k === "match") out.push({ class: "seam:move", t: e.t, size: 0.4, seconds: 0.3, edge: "match" });
  else if (e.k === "enter" && !e.said && e.how !== "fade") {
    const how = HOW[e.how];
    if (!how) return out;
    const size = clamp01((WHAT[e.what] ?? 0.3) * how + (e.what === "stamp" ? 0.1 : 0));
    const cls = e.what === "stamp" ? "stamp" : { type: "type", draw: "draw", move: "swipe" }[e.how];
    // (an entry that names no sound of its own, a pop, a scale or a build, is spotted for none: a material explainer in gold has no click or pop)
    if (!cls) return out;
    out.push({ class: cls, t: cls === "type" || cls === "draw" ? (Number.isFinite(e.t0) ? e.t0 : e.t) : e.t, size, ...(span > 0 && (cls === "type" || cls === "draw") ? { seconds: r3(span) } : {}), what: e.via || e.what });
  }
  return out;
}

/**
 * Every motion event of a film, classed, sized and timed: the render's own log (`moments.log`: the events on
 * screen, exact in time, a HyperFrames beat's tweens too), the timeline's cuts where no seam draws one, and the
 * measured landings (`moments.print`) where nothing was logged, for a hand-drawn scene. Each is snapped to the music grid
 * (`beats`) when a beat lies within a frame of it: never further, a hit never leaves its changing frame, and gets
 * an id by name, what a sound's {"cue"} anchor names: `<entry>.<name>`, a page's CUES name, else `<entry>:` its class and
 * what moved (`b2:camera`, `b3:pop-#card`); `#<n>` tells apart only events of one name in one entry, in time order.
 * Returns [{id, t, class, size, scene, beat?, ...what the cue needs}] by time.
 */
function motionEvents(moments = {}, { beats = [], fps = FPS } = {}) {
  const frame = 1 / fps;
  const timeline = (Array.isArray(moments.timeline) ? moments.timeline : []).filter((e) => !e?.layer && Number.isFinite(e?.start) && Number.isFinite(e?.end));
  const entryAt = (t) => timeline.filter((e) => t >= e.start - 0.05 && t <= e.end + 0.05).sort((a, b) => b.start - a.start)[0]?.id || "";
  const list = [];
  for (const e of Array.isArray(moments.log) ? moments.log : []) for (const c of classify(e)) list.push({ ...c, scene: e.scene || entryAt(c.t) });
  const seamAt = (t) => list.some((x) => x.class.startsWith("seam:") && Math.abs(x.t - t) <= 0.4);
  for (const e of timeline.slice(1)) if (!seamAt(e.start)) list.push({ class: "cut", t: e.start, size: 0.35, scene: e.id });
  const near = (t) => list.some((x) => Math.abs(x.t - t) <= 0.15);
  for (const l of Array.isArray(moments.print) ? moments.print : []) if (Number.isFinite(l?.t) && !near(l.t)) list.push({ class: l.kind === "cut" ? "cut" : "landing", t: l.t, size: l.kind === "cut" ? 0.35 : l.kind === "move" ? 0.4 : 0.25, scene: entryAt(l.t) });
  // (one thing seen twice, a seam and the cut it carries: the bigger stays; a page's named cue is always its own)
  list.sort((a, b) => a.t - b.t || b.size - a.size);
  const kept = [];
  for (const e of list) {
    const prev = kept.findLast((x) => x.class !== "cue");
    if (e.class !== "cue" && prev && Math.abs(e.t - prev.t) < GAP && (e.class === prev.class || e.class === "cut" || e.class === "landing" || prev.class === "cut")) { if (e.size > prev.size) kept[kept.indexOf(prev)] = e; continue; }
    kept.push(e);
  }
  const grid = (Array.isArray(beats) ? beats : []).filter(Number.isFinite);
  const place = new Map(), runs = new Map();
  const out = [];
  for (const e of kept) {
    const b = grid.length ? grid.reduce((best, x) => (Math.abs(x - e.t) < Math.abs(best - e.t) ? x : best), grid[0]) : null;
    const snapped = b !== null && Math.abs(b - e.t) <= frame + 1e-6;
    const t = r3(snapped ? b : e.t);
    // (a run of one small landing climbs; two within RUN_GAP are one)
    let n = 0;
    if (e.class === "swipe") {
      const last = runs.get(e.class);
      if (last && last.scene === e.scene && t - last.t < RUN_GAP) continue;
      n = last && last.scene === e.scene && t - last.t <= RUN_WITHIN ? last.n + 1 : 0;
      runs.set(e.class, { t, n, scene: e.scene });
    }
    // (a page's CUES name after ".", any other event's class after ":": a page's "cut" is never the timeline's)
    const key = e.class === "cue" ? `${e.scene || "film"}.${e.name}` : `${e.scene || "film"}:${[e.class.replace(":", "-"), e.what].filter(Boolean).join("-")}`;
    place.set(key, (place.get(key) || 0) + 1);
    out.push({ ...e, id: place.get(key) > 1 ? `${key}#${place.get(key)}` : key, t, ...(snapped ? { beat: grid.indexOf(b) } : {}), ...(n ? { run: n } : {}) });
  }
  return out;
}

/**
 * A hero's layered cue: a build ending on the hit, the hit (an impact) and its low body (a boom), the music out
 * HOLE_S before the hit (the second returned in `hole`). `line` the sound plan's script line, `hit` its second.
 */
function heroCue({ line, hit, narrated = true }) {
  const layers = [
    ...(hit - BUILD_S > 0.2 ? [{ kind: pick("riser", "reverse", "suck"), seconds: BUILD_S, dir: "up" }] : []),
    { kind: pick("impact", "stinger", "boom") },
    ...(pick("boom") && pick("impact") ? [{ kind: "boom" }] : []),
  ].filter((l) => l.kind);
  if (!layers.length) return null;
  return { cue: { t: r3(hit), weight: 1, hero: true, layers, anchor: { line, by: narrated ? -HIT_LEAD : 0 } }, hole: { t: r3(hit), edit: "drop", seconds: HOLE_S, anchor: { line, by: narrated ? -HIT_LEAD : 0 } } };
}

/**
 * Spots a film: its motion events (motionEvents: out/spotting.json's list, each with its class, size, second and an
 * id a cue anchors to, so a new take, track or length moves it with its picture), and the sound plan's heroes built in layers
 * with the music out before each (the events a hero's hit lands on are marked `hero`). Code writes no sound for the rest: which
 * events sound, with what, and which stay silent is the director's cast. `heroes` [{line, hit}].
 * Returns { events, cues: {sfx, music} }.
 */
function spot({ moments = {}, beats = [], seconds = 0, heroes = [], narrated = true, fps = FPS } = {}) {
  const events = motionEvents(moments, { beats, fps });
  const hero = heroes.filter((h) => Number.isFinite(h?.hit) && h.hit > 0 && h.hit < seconds).map((h) => heroCue({ ...h, narrated })).filter(Boolean);
  for (const e of events) if (hero.some((h) => Math.abs(h.cue.t - e.t) < 0.25)) e.hero = true;
  return { events, cues: { sfx: hero.map((h) => h.cue).sort((a, b) => a.t - b.t), music: hero.map((h) => h.hole) } };
}

// Designed sound against chance: the same sounds shifted round the film SHIFTS times (their density and rhythm kept, their
// place on the picture lost) give chance. A sound sits on an event within WITHIN frames (a measured onset and a key frame
// each land a frame either way). A film's effects are designed when they beat chance by LIFT_MIN, however many there are
// (a quiet film's few sounds sit where they land); p is reported, never a gate (a 20 s gold film has too few events to
// reach 0.05). Calibrated on the 8 proof gold films named by Claude listening: 18-31% at a lift of 1.13-2.62.
// (Stem onsets alone are chance: their 3.5-15 a second covered 40-87% of the gold films' landings against 37-83% shifted.)
const SHIFTS = 400, WITHIN = 2, LIFT_MIN = 1.1;
// A landing's weight: the hero events (a cut, a swap, a flash: the whole picture turns) count twice an appearance.
const HERO = { cut: 2, swap: 2, flash: 2, appear: 1 };

/**
 * How the sounds at `times` (s) sit on the picture's `events` ([{t, w}]: w the event's weight, a hero's the most) in a film
 * `seconds` long: { events, share (the weighted share with a sound within WITHIN frames), chance (the mean share with the
 * sounds shifted), lift (share / chance), p (the share of shifts that match or beat it), designed }, or null with nothing to weigh.
 */
function alignment(events, times, { seconds, fps = FPS } = {}) {
  const frame = WITHIN / fps + 1e-6;
  const ts = (times || []).filter(Number.isFinite).sort((a, b) => a - b);
  const ev = (events || []).filter((e) => Number.isFinite(e?.t) && e.w > 0);
  const total = ev.reduce((a, e) => a + e.w, 0);
  if (!total || !ts.length || !(seconds > 2)) return null;
  const near = (t) => {
    let lo = 0, hi = ts.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ts[m] < t - frame) lo = m + 1; else hi = m; }
    return lo < ts.length && ts[lo] <= t + frame;
  };
  const shareAt = (d) => ev.reduce((a, e) => a + (near((((e.t - d) % seconds) + seconds) % seconds) ? e.w : 0), 0) / total;
  const share = shareAt(0);
  const shifted = Array.from({ length: SHIFTS }, (_, i) => shareAt(0.5 + (i / SHIFTS) * (seconds - 1)));
  const chance = shifted.reduce((a, x) => a + x, 0) / SHIFTS;
  const p = (shifted.filter((x) => x >= share).length + 1) / (SHIFTS + 1);
  const lift = chance > 0 ? share / chance : share > 0 ? Infinity : 0;
  return { events: ev.length, share: r3(share), chance: r3(chance), lift: Math.round(lift * 100) / 100, p: r3(p), designed: lift >= LIFT_MIN };
}

/**
 * The share of the designed hits (the cues of a hit kind: an impact, a boom, a stamp, a tick, a pop) within a frame of a
 * beat, and what chance would give (a hit anywhere in the film): the references lock their hits (47-63% on the beat, 2.5-3.5
 * times chance), a failing reel's sat at chance (19% against 18%). A number, never a rule.
 */
function onBeatShare(events, beats = [], { fps = FPS } = {}) {
  const frame = 1 / fps + 1e-6;
  const grid = (beats || []).filter(Number.isFinite);
  const hits = events.filter((e) => ["hit", "ui"].includes(roleOf(e)));
  if (!hits.length || grid.length < 2) return null;
  const on = hits.filter((e) => grid.some((b) => Math.abs(b - e.t) <= frame)).length;
  const span = grid[grid.length - 1] - grid[0];
  return { hits: hits.length, share: Math.round((on / hits.length) * 100) / 100, chance: span > 0 ? Math.round(Math.min(1, (grid.length * 2 * frame) / span) * 100) / 100 : null };
}

/**
 * The film segment's sound exit items: what the sound milestone must still answer, as ledger notes
 * { kind: "sound", change }: sounds that sit near the picture's landings no more than chance would put them; a hero of the
 * sound plan with no layered sound; and, in a film over 20 s, fewer music edits that change its section (editsOf) than act
 * turns. How many of the motion events sound is not asked: the director casts it. `events` the spotting
 * (motionEvents), `planned` the sounds the mix will play (normalizeEvents), `music` the music's edit list
 * (the track's planned, and the heroes' holes), `heroes` [{line, hit}] the sound plan's,
 * `acts` how many acts the plan's arc names.
 */
function exitNotes({ events = [], planned = [], music = [], heroes = [], acts = 1, seconds = 0 } = {}) {
  const out = [];
  const times = planned.map((e) => e.t);
  // (the sounds against the same sounds shifted round the film: a bed that ignores the picture covers by chance alone)
  const a = alignment(events.map((e) => ({ t: e.t, w: e.class === "cut" || String(e.class).startsWith("seam:") ? HERO.cut : HERO[e.class] ?? HERO.appear })), times, { seconds });
  if (a && !a.designed) out.push({ kind: "sound", change: `sound: the effects sit on ${Math.round(a.share * 100)}% of the picture's weighted events against ${Math.round(a.chance * 100)}% by chance (lift ${a.lift}); the hand-made films measure a lift of 1.13-2.62. Put each hit on what lands (a cut, a swap, a slam), not near it` });
  for (const h of heroes) {
    const near = planned.filter((e) => Math.abs(e.t - h.hit) <= 0.4);
    if (new Set(near.map((e) => e.kind)).size < 2) out.push({ kind: "sound", change: `sound: the hero of line ${h.line} (at ${h.hit.toFixed(1)} s) has no built sound: layer a build ending on its hit, the hit and its low body ("layers": [{"kind": "riser", "seconds": 1.2}, {"kind": "impact"}, {"kind": "boom"}]) and drop the music just before it` });
  }
  const edits = editsOf(music, seconds);
  const turns = Math.max(1, acts - 1);
  if (seconds > 20 && edits < turns) out.push({ kind: "sound", change: `sound: ${edits ? `${edits} music edit${edits === 1 ? "" : "s"} that change${edits === 1 ? "s" : ""} the section` : "one track, no section change"} for ${turns} act turn${turns === 1 ? "" : "s"} (a silence, a hole or a short drop is a breath, not a change): give each act its music in sound/bed.json's parts: another section of the track, the music out for a stretch (a gap of a second or more), a level move, a hard entry or stop` });
  return out;
}

module.exports = { normalizeEvents, plan, tagsOf, seedOf, designRead, designNotes, readLine, editsOf, loudnessOf, study, spot, motionEvents, alignment, HERO, LIFT_MIN, exitNotes, STEP, KINDS, CATALOG, roleOf };
