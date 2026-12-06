/**
 * The film's sound (node run.js sound, lib/tools/verbs.js), in the workspace:
 *  - the voice: timeline/guide.wav, untouched in time, gently compressed (lib/mix.js VOICE_COMP);
 *  - the bed: the job's picked track (music.json, node run.js music pick) cut as the session's bed plan says
 *    (sound/bed.json: parts of the track placed on the film, each its level under the voice; a gap between parts is a
 *    drop-out, a smaller "under" a lift, the last part's end the stop), carved under the voice (only its 300 Hz-4 kHz band
 *    gives way while a word sounds), never ducked whole;
 *  - the effects: one on each moment of out/cues.json ({t, kind, beat, label, weight?, seconds?, sound?}), its hit on
 *    the cue's frame, kept under the words it overlaps;
 *  - a static gain and an oversampled limiter to -14 LUFS and -1.5 dBTP (no loudnorm, so the range stays), muxed onto
 *    out/film-silent.mp4 as out/reel.mp4 (copied to the job's reel.mp4) with the AI mark; the stems measured into sound/check.txt.
 * From owner/rework-2026-11-30/take6/sound/mix.cjs (take 6), with nothing of one film in it.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const config = require("../config");
const { removeTree } = require("./cleanup");

const SR = 48000;
const TP_MAX = -1.5;
const refuse = (msg) => Object.assign(new Error(msg), { refused: true });
const f3 = (x) => Number(x).toFixed(3);
const ff = (args) => spawnSync("ffmpeg", ["-hide_banner", "-nostdin", ...args], { encoding: "utf8", maxBuffer: 1 << 28, windowsHide: true });
const run = (args) => {
  const r = ff(["-y", "-v", "error", ...args]);
  if (r.error || r.status) throw new Error(`ffmpeg failed: ${String(r.error?.message || r.stderr).slice(-800)}`);
  return r;
};
const probe = (file, entries, sel = "v:0") => spawnSync("ffprobe", ["-v", "error", "-select_streams", sel, "-show_entries", entries, "-of", "default=nw=1", file], { encoding: "utf8", windowsHide: true }).stdout || "";
const readJson = (file, what) => {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { throw refuse(`${what} is not readable JSON (${e.message})`); }
};

// ---- measures (every one resampled to 48 kHz first: the window sizes are counted in its samples) ----
const lufs = (file, a, b, pre = "anull") => {
  const s = ff(["-i", file, "-af", `aresample=${SR},atrim=${f3(a)}:${f3(b)},${pre},ebur128`, "-f", "null", "-"]).stderr.split("Summary:")[1];
  return Number(/I:\s+(-?[\d.]+) LUFS/.exec(s || "")?.[1] ?? -70);
};
// loud-syllable level: the q quantile of 130 ms RMS windows (the sfx catalogue measures effects the same way)
const peakRms = (file, a = 0, b = 1e4, q = 0.9) => {
  const r = ff(["-i", file, "-af", `aresample=${SR},atrim=${f3(a)}:${f3(b)},pan=mono|c0=c0,asetnsamples=6240,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-`, "-f", "null", "-"]);
  const v = [...r.stdout.matchAll(/RMS_level=(-?[\d.]+)/g)].map((m) => Number(m[1])).filter((x) => x > -60).sort((x, y) => x - y);
  return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * q))] : -60;
};
// speech-band power in 25 ms windows
const power = (file) => {
  const s = ff(["-i", file, "-af", `aresample=${SR},pan=mono|c0=c0,highpass=f=300,lowpass=f=4000,asetnsamples=1200,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-`, "-f", "null", "-"]).stdout;
  return [...s.matchAll(/RMS_level=(-?[\d.inf]+)/g)].map((m) => Math.pow(10, (Number(m[1]) || -200) / 10));
};
const over = (p, a, b) => { let x = 0, n = 0; for (let i = Math.floor(a * 40); i < Math.ceil(b * 40); i++) { x += p[i] ?? 0; n++; } return 10 * Math.log10(x / Math.max(1, n) + 1e-20); };
const meter = (file) => {
  const s = ff(["-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"]).stderr.split("Summary:")[1] || "";
  return { I: Number(/I:\s+(-?[\d.]+) LUFS/.exec(s)?.[1]), LRA: Number(/LRA:\s+(-?[\d.]+) LU/.exec(s)?.[1]), TP: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(s)?.[1]) };
};
const samplesOf = (file) => Number(/Number of samples:\s+(\d+)/.exec(ff(["-i", file, "-af", "astats=metadata=0:measure_perchannel=none", "-f", "null", "-"]).stderr)?.[1] ?? 0);
// momentary loudness every 100 ms
const trace = (file) => {
  const s = ff(["-i", file, "-af", "ebur128=metadata=1,ametadata=print:key=lavfi.r128.M:file=-", "-f", "null", "-"]).stdout;
  const o = [];
  let t = 0;
  for (const line of s.split(/\r?\n/)) {
    const a = /pts_time:([\d.]+)/.exec(line); if (a) t = Number(a[1]);
    const b = /r128\.M=(-?[\d.inf]+)/.exec(line); if (b) o[Math.round(t * 10)] = Math.max(-70, Number(b[1]) || -70);
  }
  return o;
};

// ---- the effects ----
// made here, not recorded: a low body, a felt-tip stroke, a wooden bead, a card on a pile
const SYN = {
  thump: (o) => `aevalsrc='(sin(2*PI*${o.f}*(t+0.045*(1-exp(-t/0.03))))*exp(-9*t)+0.5*sin(2*PI*${o.f * 4}*t)*exp(-30*t))*min(1\\,t/0.003)':s=${SR}:d=0.6`,
  marker: (o) => `aevalsrc='(random(0)*2-1)*(0.6+0.4*sin(2*PI*${o.r}*t)*sin(2*PI*5.3*t))*min(1\\,t/0.015)*max(0\\,min(1\\,(${f3(o.d)}-t)/0.05))':s=${SR}:d=${f3(o.d)},highpass=f=2200,lowpass=f=7500,equalizer=f=${o.fc}:width_type=o:width=1:g=6`,
  wood: (o) => `aevalsrc='(sin(2*PI*${o.f}*t)*exp(-55*t)+0.4*sin(2*PI*${o.f * 2.7}*t)*exp(-90*t))*min(1\\,t/0.001)':s=${SR}:d=0.25`,
  slap: (o) => `aevalsrc='((random(0)*2-1)*exp(-55*t)+0.6*sin(2*PI*140*t)*exp(-40*t))*min(1\\,t/0.002)':s=${SR}:d=0.18,bandpass=f=${o.fc}:width_type=o:width=2`,
};
const SYN_MEASURE = { thump: { f: 55 }, marker: { d: 0.5, r: 19, fc: 3500 }, wood: { f: 780 }, slap: { fc: 1800 } };
const SYN_HIT = { thump: 0.004, marker: 0.015, wood: 0.001, slap: 0.002 };
// what a cue kind plays when its cue names no sound (take 6's cast, chosen by ear); any other kind plays the catalogue's files of that kind
const POOLS = { tick: ["tick-switch", "tick-pen", "click-mouse"], whoosh: ["whoosh-quick", "swipe"], thump: ["@thump"], impact: ["@thump"], pen: ["@marker"], shutter: ["shutter-camera"] };
const LONG_WHOOSH = "whoosh-airy", BIG_IMPACT = "impact-design";
// a sound's loud part against the voice's loud syllables (VREF), dB, in the clear: by synth, else by the catalogue kind
const BASE_SYN = { thump: -8, marker: -19, wood: -10, slap: -16 };
const BASE_KIND = { logo: -6, impact: -7, stamp: -10, tapestop: -10, shutter: -9, reverse: -12, type: -19, tick: -15, toggle: -15 };
// two cues within 150 ms are one moment, the strongest kind carrying it
const RANK = { impact: 5, thump: 4, shutter: 4, whoosh: 3, pen: 2, tick: 1 };
const THUMP_F = [55, 62, 49]; // the low body varies its pitch so no two cuts are the same sound

// the catalogue by name (lib/sfx.js CATALOG, its .mp3 dropped) and whether a name plays here: a catalogue file or a synth;
// with the channel's sonic logo (channel.brand.sonic, its file in brand/) as "sonic": the film places it where it has a job, at its own pitch
const catalogue = () => {
  const cat = Object.fromEntries(Object.entries(require("./sfx").CATALOG).map(([f, s]) => [f.replace(/\.mp3$/, ""), s]));
  const file = sonicFile();
  if (file) cat.sonic = { kind: "logo", label: "the channel's sonic logo", hit: 0, tonal: true, file, loudness: peakRms(file, 0, 8, 1), seconds: Number(/duration=([\d.]+)/.exec(probe(file, "format=duration", "a:0"))?.[1] ?? 0) };
  return cat;
};
const sonicFile = (rel = config.channel?.brand?.sonic) => { const f = typeof rel === "string" && rel ? require("./brand").fileOf(rel) : null; return f && fs.existsSync(f) ? f : null; };
const playable = (cat) => (name) => (name.startsWith("@") ? Boolean(SYN[name.slice(1)]) : Boolean(cat[name]));

/**
 * The bed plan (sound/bed.json): { parts: [{from, to, at, under, in, out}], sfx: {<kind>: [names]} (the film's own cast:
 * catalogue names or @thump, @wood, @slap, @marker), quiet: [[from, to]] (film s where no effect plays) }, checked; all
 * empty with no file.
 */
function planOf(file, seconds) {
  if (!fs.existsSync(file)) return { parts: [], sfx: {}, quiet: [] };
  const j = readJson(file, "sound/bed.json");
  if (!Array.isArray(j?.parts)) throw refuse("sound/bed.json has no \"parts\" list");
  const parts = j.parts.map((p, i) => {
    const n = (k, d) => (p?.[k] === undefined ? d : Number(p[k]));
    const s = { from: n("from"), to: n("to"), at: n("at"), under: n("under", 12), in: n("in", 0.01), out: n("out", 0.03) };
    if (!Object.values(s).every(Number.isFinite) || s.from < 0 || s.to <= s.from || s.at < 0 || s.under < 0 || s.in < 0 || s.out < 0 || s.in + s.out > s.to - s.from) {
      throw refuse(`sound/bed.json part ${i + 1}: needs from < to (film s), at >= 0 (track s), under >= 0 (dB under the voice), in and out >= 0 (fade s) inside the part: ${JSON.stringify(p)}`);
    }
    if (s.from >= seconds) throw refuse(`sound/bed.json part ${i + 1} starts at ${s.from} s, past the film's ${f3(seconds)} s`);
    s.to = Math.min(s.to, seconds);
    if (s.to >= seconds - 1e-3) s.out = Math.min(s.out, 0.03); // the ending at full level, never a long fade
    return s;
  });
  const cat = catalogue(), has = playable(cat), sfx = j.sfx ?? {};
  if (typeof sfx !== "object" || Array.isArray(sfx)) throw refuse("sound/bed.json sfx is {\"<kind>\": [names]}");
  for (const [kind, names] of Object.entries(sfx)) {
    const bad = Array.isArray(names) && names.length ? names.find((x) => typeof x !== "string" || !has(x)) : "(an empty list)";
    if (bad !== undefined) throw refuse(`sound/bed.json sfx.${kind}: no sound ${JSON.stringify(bad)} here; ${kind}'s are ${[...Object.keys(cat).filter((f) => cat[f].kind === kind), ...Object.keys(SYN).map((k) => `@${k}`)].join(", ")} (node run.js sound list)`);
  }
  const quiet = j.quiet ?? [];
  if (!Array.isArray(quiet)) throw refuse("sound/bed.json quiet is [[from, to], ...] in film seconds");
  for (const [i, q] of quiet.entries()) {
    if (!Array.isArray(q) || q.length !== 2 || !q.every((x) => Number.isFinite(x)) || q[0] < 0 || q[1] <= q[0] || q[1] > seconds + 1e-3) throw refuse(`sound/bed.json quiet ${i + 1}: needs [from, to] with 0 <= from < to <= the film's ${f3(seconds)} s: ${JSON.stringify(q)}`);
  }
  return { parts, sfx, quiet };
}
/** The bed plan's parts alone (planOf's). */
const bedOf = (file, seconds) => planOf(file, seconds).parts;

/**
 * A film's sound picker: pick(kind) plays the film's cast for the kind (`cast`, sound/bed.json sfx), else the house's (POOLS, else
 * the catalogue's files of that kind), in turn and never `prev` twice running; a house list starts where the film's `seed` (its
 * words) puts it, so two films open on different sounds. `house` collects the kinds that played the house's.
 */
function pickerOf(cast, seed, has, cat) {
  const turn = {}, house = new Set(), at = [...String(seed)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const pk = { prev: null, house };
  pk.pick = (kind) => {
    const own = cast[kind], list = (own || POOLS[kind] || Object.keys(cat).filter((f) => cat[f].kind === kind)).filter(has);
    if (!list.length) return null;
    if (!own) house.add(kind);
    turn[kind] ??= (own ? 0 : at % list.length) - 1;
    for (let k = 0; k < list.length; k++) {
      const f = list[(turn[kind] += 1) % list.length];
      if (f !== pk.prev || list.length === 1) return f;
    }
    return null;
  };
  return pk;
}

/** The moments (`moments`, [{t}]) outside the lead's quiet spans (`quiet`, [[from, to]] film s): { kept, dropped }. */
function quietOf(moments, quiet) {
  const hushed = (m) => quiet.some(([a, b]) => m.t >= a && m.t < b);
  return { kept: moments.filter((m) => !hushed(m)), dropped: moments.filter(hushed) };
}

/** out/cues.json, checked: [{t, kind, label, w, seconds?, sound?}] by time. */
function cuesOf(file, seconds) {
  if (!fs.existsSync(file)) return [];
  const j = readJson(file, "out/cues.json");
  if (!Array.isArray(j)) throw refuse("out/cues.json is not a list of cues");
  return j.map((c, i) => {
    if (!Number.isFinite(Number(c?.t)) || typeof c?.kind !== "string") throw refuse(`out/cues.json cue ${i + 1} needs a t (film s) and a kind: ${JSON.stringify(c)}`);
    return { t: Number(c.t), kind: c.kind, label: String(c.label ?? ""), beat: c.beat, w: Number.isFinite(Number(c.weight)) ? Math.min(1, Math.max(0, Number(c.weight))) : 0.5, seconds: Number(c.seconds) > 0 ? Number(c.seconds) : undefined, sound: typeof c.sound === "string" && c.sound ? c.sound : undefined };
  }).filter((c) => c.t >= 0 && c.t < seconds - 0.05).sort((x, y) => x.t - y.t);
}

/**
 * The ending, as gold ends (10 narrated gold reels' music stems: 6 let the track ring out, its own last note, under or
 * after the last word; 3 cut hot; 1 stings): how long the bed plays after the last word and at what level against its
 * body (`level(a, b)`: the bed stem's mean momentary loudness there), and the track second a last part starts from for the
 * track's own ending (track.ending, where its last loud bar ends) to land on the last word.
 */
function endLine({ words, DUR, bed, track, level }) {
  const W = words[words.length - 1].end, tail = DUR - W;
  const head = `end after the last word (${f3(W)} s): ${f3(tail)} s`;
  const last = bed.find((s) => s.from <= W && s.to > W);
  if (!last) return `${head}, the bed out (gold: 6 of 10 let the music ring out there, 3 cut hot, 1 stings)`;
  const body = level(bed[0].from + 0.4, W), after = level(W + 0.2, last.to - 0.05);
  const own = Number.isFinite(track?.ending) ? track.ending - (W - last.from) : NaN;
  // (the part must still fit the track: its ring-out after the ending as long as the film's run past the last word)
  const fits = own >= 0 && !(own + last.to - last.from > track.duration);
  const how = !(own >= 0) ? "" : fits ? `; the track lets go at its second ${f3(track.ending)}: the part from ${f3(last.from)} s played from track second ${f3(own)} ends it on the last word` : `; the track ends too soon after its own ending (${f3(track.ending)} of ${f3(track.duration)} s) to ring out over ${f3(last.to - W)} s`;
  return `${head}, the bed ${Number.isFinite(after) && Number.isFinite(body) ? `${(after - body).toFixed(1)} dB against its body` : "playing"}${how} (gold: 6 of 10 let the music ring out there, 3 cut hot, 1 stings)`;
}

/** The sound sheet, a beat a row: its words (the stressed ones in capitals), the bed under it (a part coming in or stopping inside a stressed word said), each sound placed by name, one whose hit lands in a stressed word said. */
function sheet(TL, words, bed, played) {
  const rows = (TL.beats || []).map((b) => {
    const said = words.filter((w) => w.start >= b.start && w.start < b.end).map((w) => (w.key ? w.w.toUpperCase() : w.w)).join(" ");
    // (a part's edge inside a stressed word: said, never moved; a drum entry on a word may be the film's choice)
    const edge = (t, how) => { const w = t >= b.start && t < b.end && words.find((x) => x.key && t >= x.start - 0.03 && t <= x.end); return w ? ` (${how} on "${w.w.toUpperCase()}")` : ""; };
    const under = bed.map((s, i) => (s.from < b.end && s.to > b.start ? `part ${i + 1} ${s.under} dB under${edge(s.from, "in")}${edge(s.to, "out")}` : null)).filter(Boolean);
    const fx = played.filter((u) => u.kind && u.at >= b.start && u.at < b.end).map((u) => {
      const on = words.find((w) => w.key && u.at >= w.start - 0.03 && u.at <= w.end);
      return `${f3(u.at)} ${u.name}${on ? ` on "${on.w.toUpperCase()}"` : ""}`;
    });
    return `${b.id} ${f3(b.start)}-${f3(b.end)} | ${under.join(", ") || "no bed"} | ${said} | ${fx.join(", ") || "no sound"}`;
  });
  return rows.length ? ["the sheet, a beat a row: beat, seconds | the bed | its words, the stressed in capitals | its sounds", ...rows] : [];
}

/** The job folder of workspace `ws` (its parent, the workspace being agent-pdoom), else `ws` itself. */
const jobOf = (ws) => (path.basename(ws) === "agent-pdoom" ? path.dirname(ws) : ws);
/** The job's picked track (its catalog entry: file, bpm, ending...) and its plan's `loose` (its music.json), or null with none. */
function trackOf(ws, seconds) {
  const m = require("./boardSound").musicOf(jobOf(ws), seconds);
  return m?.track?.file ? { ...m.track, loose: m.plan.loose } : null;
}

// a sound file's repeats play a semitone up, then down, in turn (never twice the same attack); a tonal one keeps its key
const ROUND = [1, 2 ** (1 / 12), 2 ** (-1 / 12)];

/**
 * Each part after the first (`bed`, planOf's, by `from`) against the beat the bed was keeping: where `track` would be had
 * the part before played on (its `at` + the film seconds since its `from`), on the track's own grid (music.gridNear), for a
 * part that comes back within a bar of the one before (a splice, a breath; a longer drop-out may start a new pulse). Off by
 * a tenth of a beat or more, it is said with the track second that keeps the beat; a downbeat landing elsewhere in the bar
 * too. Said, never moved: two grids fitted apart can disagree by a third of a beat where the pulse is soft (measured on
 * library tracks under a beat confidence of 0.7). Returns the lines said.
 */
function onTheBeat(bed, track, gridNear = require("./music").gridNear) {
  if (track.loose) return bed.length > 1 ? ["the track's beat is loose: its parts play where written"] : [];
  const said = [];
  const count = (x) => { const g = gridNear(track, x); return g ? { b: (x - g.phase) * g.bpm / 60, beat: 60 / g.bpm } : null; };
  const parts = [...bed].sort((x, y) => x.from - y.from);
  for (let i = 1; i < parts.length; i++) {
    const s = parts[i], p = parts[i - 1], n = bed.indexOf(s) + 1;
    const A = count(s.at), C = count(p.at + s.from - p.from);
    if (!A || !C || s.from - p.to > 4 * A.beat) continue;
    const off = (A.b - C.b) - Math.round(A.b - C.b), k = ((Math.round(A.b - C.b) % 4) + 4) % 4;
    if (Math.abs(off) >= 0.1) said.push(`part ${n} comes in ${Math.abs(Math.round(off * A.beat * 1000))} ms off the beat the bed was keeping; from track second ${f3(s.at - off * A.beat)} it keeps it`);
    if (k) said.push(`part ${n}'s downbeats land on beat ${k + 1} of the bar the bed was keeping`);
  }
  return said;
}

/**
 * Mixes the workspace `ws`'s film (the module header says what from), writes out/reel.mp4 (and the job's reel.mp4, the
 * one the judge, the caption, the finish and the post read: lib/directorSession.js complete) and sound/check.txt, and returns
 * { ok, report (lines), samples, NS, I, TP, LRA, reel: {I, TP, audio, video}, uses }. Refused (e.refused) for a missing or bad input.
 */
async function make(ws) {
  const at = (...p) => path.join(ws, ...p);
  const FILM = at("out", "film-silent.mp4"), GUIDE = at("timeline", "guide.wav"), REEL = at("out", "reel.mp4");
  for (const [f, how] of [[FILM, "node run.js film join"], [GUIDE, "Prep's node run.js timeline"], [at("timeline", "timeline.json"), "Prep's node run.js timeline"]]) if (!fs.existsSync(f)) throw refuse(`no ${path.relative(ws, f)}: ${how} writes it`);
  // (a beat rendered again after the join: the film and its cues are the old ones until it is joined again)
  const after = (() => { try { return fs.readdirSync(at("out", "film")).filter((f) => f.endsWith(".mp4") && fs.statSync(at("out", "film", f)).mtimeMs > fs.statSync(FILM).mtimeMs); } catch { return []; } })();
  if (after.length) throw refuse(`out/film/${after.join(", out/film/")} rendered after out/film-silent.mp4: node run.js film join first`);
  const TL = readJson(at("timeline", "timeline.json"), "timeline/timeline.json");
  const words = (TL.words || []).filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end));
  // shortcut: levels are set against the narration; a film with no words is refused until an unnarrated film needs this verb
  if (!words.length) throw refuse("timeline/timeline.json has no words: the sound is levelled against the narration");

  // the length comes from the picture
  const vinfo = probe(FILM, "stream=nb_frames,r_frame_rate");
  const frames = Number(/nb_frames=(\d+)/.exec(vinfo)?.[1]);
  const [fn, fd] = (/r_frame_rate=(\d+)\/(\d+)/.exec(vinfo) || []).slice(1).map(Number);
  if (!frames || !fn) throw refuse("out/film-silent.mp4 has no readable frames");
  const DUR = (frames * fd) / fn, NS = Math.round(DUR * SR);
  if (Number.isFinite(TL.seconds) && Math.abs(DUR - TL.seconds) > (0.5 * fd) / fn) throw refuse(`the picture is ${f3(DUR)} s, the timeline ${TL.seconds} s: render or re-time before the sound`);

  const STEMS = at("sound", "stems");
  removeTree(STEMS);
  fs.mkdirSync(STEMS, { recursive: true });
  try {
    const { parts: bed, sfx: cast, quiet: hush } = planOf(at("sound", "bed.json"), DUR);
    const cues = cuesOf(at("out", "cues.json"), DUR);
    const notes = [];

    // ---- the voice ----
    const { VOICE_COMP, AI_MARK } = require("./mix");
    const last = words[words.length - 1];
    const narrRaw = lufs(GUIDE, words[0].start, last.end);
    const narrI = lufs(GUIDE, words[0].start, last.end, VOICE_COMP);
    const VREF = peakRms(GUIDE, words[0].start, last.end) + narrI - narrRaw;
    const pg = power(GUIDE);
    for (const w of words) w.db = over(pg, w.start, w.end);
    const wordMid = words.map((w) => w.db).sort((x, y) => x - y)[Math.floor(words.length * 0.75)];
    // a sound's body [t, t+body] against the words it overlaps: null in the clear, else the quietest word's dB under the loud ones
    const inWord = (t, body = 0.3, pad = 0.03) => {
      const hit = words.filter((w) => t + body >= w.start - pad && t <= w.end + pad);
      return hit.length ? Math.min(0, ...hit.map((w) => w.db - wordMid)) : null;
    };

    // ---- the bed: each part levelled from the track's own loudness there ----
    let MUSIC = null, TRACK = null;
    if (bed.length) {
      TRACK = trackOf(ws, DUR);
      MUSIC = TRACK?.file;
      if (!MUSIC || !fs.existsSync(MUSIC)) throw refuse("sound/bed.json cuts a track, but the job has none picked here (Prep's node run.js music pick): leave bed.json out for a film with no music");
      notes.push(...onTheBeat(bed, TRACK));
      const len = Number(/duration=([\d.]+)/.exec(probe(MUSIC, "format=duration", "a:0"))?.[1] ?? Infinity);
      for (const [i, s] of bed.entries()) {
        if (s.at + s.to - s.from > len + 0.01) throw refuse(`sound/bed.json part ${i + 1} plays the track to ${f3(s.at + s.to - s.from)} s; it runs ${f3(len)} s`);
        s.I = lufs(MUSIC, s.at, Math.min(len, s.at + Math.max(s.to - s.from, 0.8)));
        if (s.I < -60) throw refuse(`sound/bed.json part ${i + 1}: the track is silent from ${s.at} s`);
        s.g = narrI - s.under - s.I;
      }
    }

    // ---- the moments: cues within 150 ms are one, a cue naming its own sound (the editor's pick), else the strongest kind, carrying it; a mark beside a cut is the mark with a low thump under ----
    // (a rack focus is an optical change, not a move, and a slow push over a second carries no whoosh either)
    const kept = cues.filter((c) => !(c.kind === "whoosh" && (/rack focus/i.test(c.label) || (c.seconds ?? 0) > 1)));
    const moments = [];
    for (const c of kept) {
      const m = moments[moments.length - 1];
      if (m && c.t - m.t <= 0.15) m.all.push(c); else moments.push({ t: c.t, all: [c] });
    }
    for (const m of moments) {
      const lead = [...m.all].sort((x, y) => Boolean(y.sound) - Boolean(x.sound) || (RANK[y.kind] ?? 2) - (RANK[x.kind] ?? 2) || y.w - x.w)[0];
      Object.assign(m, { t: lead.t, kind: lead.kind, seconds: lead.seconds, sound: lead.sound, w: Math.max(...m.all.map((c) => c.w)) });
      const pen = m.all.find((c) => c.kind === "pen");
      if (pen && (m.kind === "impact" || m.kind === "thump")) Object.assign(m, { kind: "pen", seconds: pen.seconds, sound: pen.sound, t: pen.t, layerThump: m.t });
    }
    // a light cut (under 0.45) right beside another moment is carried by it, unless it names its own sound
    const light = moments.filter((m, i) => !(m.kind === "impact" || m.kind === "thump") || m.w >= 0.45 || m.sound || !moments.some((o, j) => j !== i && Math.abs(o.t - m.t) < 0.4 && o.w >= m.w));
    // (the lead's quiet spans: a chosen silence that survives every re-join, as cues.json does not)
    const { kept: plan, dropped } = quietOf(light, hush);
    if (dropped.length) notes.push(`quiet (sound/bed.json): ${dropped.map((m) => `${f3(m.t)} s ${m.kind}`).join(", ")} dropped`);

    // ---- each moment's sound: the cue's own, else its kind's, never the same file twice running ----
    const CAT = catalogue(), has = playable(CAT);
    const synLevel = {};
    for (const [k, o] of Object.entries(SYN_MEASURE)) {
      const f = path.join(STEMS, `syn-${k}.wav`);
      run(["-f", "lavfi", "-i", SYN[k](o).replace(/\\,/g, ","), "-ac", "1", f]);
      synLevel[k] = peakRms(f, 0, 2, 1);
    }
    const kindOf = (name) => (name.startsWith("@") ? name.slice(1) : CAT[name].kind);
    const lvl = (name) => (name.startsWith("@") ? synLevel[name.slice(1)] : CAT[name].loudness);
    const hitOf = (name) => (name.startsWith("@") ? SYN_HIT[name.slice(1)] : CAT[name].hit);
    const pk = pickerOf(cast, words.map((w) => w.w).join(" "), has, CAT), pick = pk.pick;
    const choose = (m) => {
      if (m.sound) { if (has(m.sound)) return m.sound; notes.push(`${f3(m.t)} s: no sound "${m.sound}" here; the ${m.kind} plays its kind's`); }
      if (cast[m.kind]) return pick(m.kind);
      if (m.kind === "whoosh" && (m.seconds ?? 0.5) > 0.5 && has(LONG_WHOOSH)) return LONG_WHOOSH;
      if (m.kind === "impact" && m.w >= 0.8 && has(BIG_IMPACT)) return BIG_IMPACT;
      return pick(m.kind);
    };
    const uses = []; // {name, at (film s of its hit), gain dB, max, fade, syn}
    const place = (name, t, target, o = {}) => { uses.push({ name, at: t, gain: target - lvl(name), ...o }); pk.prev = name; };
    let thumps = 0;
    // the low body layered under a hit: the film's own thump when it casts one, else the made one
    const LAYER = cast.thump?.[0] || "@thump";
    const layer = (t, target, f) => place(LAYER, t, target, { syn: LAYER === "@thump" ? { f: f ?? THUMP_F[thumps++ % 3] } : LAYER.startsWith("@") ? SYN_MEASURE[LAYER.slice(1)] : undefined });
    for (const m of plan) {
      const name = choose(m);
      if (!name) { notes.push(`${f3(m.t)} s: no sound of kind "${m.kind}" here: none plays`); continue; }
      const kind = kindOf(name), secs = m.seconds ?? 0.5;
      let t = m.t, max, fade, syn;
      if (name === "@marker") syn = { d: Math.min(Math.max(secs, 0.14), 0.6), r: 15 + (uses.length % 4) * 3, fc: 3000 + (uses.length % 3) * 700 };
      else if (name === "@thump") syn = { f: THUMP_F[thumps++ % 3] };
      else if (name === "@wood") syn = { f: 780 };
      else if (name === "@slap") syn = { fc: 1500 + (uses.length % 4) * 250 };
      else if (kind === "reverse") { t = m.t + secs; const next = plan.find((o) => o !== m && Math.abs(o.t - t) <= 0.15); if (next) t = next.t; } // a swell ends on the move's landing, or on the cut beside it
      else if (kind === "whoosh" || kind === "swipe") { t = m.t + Math.min(secs, 0.6) * 0.4; max = hitOf(name) + secs + 0.3; fade = 0.2; } // its peak on the move's fastest part
      else if (kind === "type") { max = Math.max(secs, 0.3) + 0.15; fade = 0.08; }
      else if (kind === "impact") { max = 0.6; fade = 0.3; } // a trailer hit's long ring is epic; an explainer is dry
      const quiet = name === "@marker" || kind === "tick" || kind === "toggle";
      const base = name.startsWith("@") ? BASE_SYN[kind] : BASE_KIND[kind] ?? (quiet ? -15 : -14);
      let target = quiet ? base : base + 6 * (m.w - 0.6); // a mark or a click holds its level; a hit or a move follows its weight
      const under = inWord(t - 0.02, name === "@marker" ? Math.min(syn.d, 0.4) : 0.25);
      if (under !== null && name !== "@thump") target = Math.min(target, under + (name === "@marker" || kind === "type" ? -17 : -9)); // the low body masks no word
      if (target < -32) continue; // that far under the voice it is not heard: no sound beats a buried one
      place(name, t, VREF + target, { max, fade, syn, kind });
      if (m.layerThump != null) layer(m.layerThump, VREF - 11);
      if (kind === "impact" && !name.startsWith("@")) layer(t, VREF - 9 + 6 * (m.w - 0.6), 49);
    }
    const store = require("./store"), LIB = require("./util/paths").LIBRARY_DIR;
    const files = {};
    for (const name of new Set(uses.map((u) => u.name).filter((n) => !n.startsWith("@")))) {
      files[name] = CAT[name].file || (await store.ensure(`sfx/${name}.mp3`)) || null;
      if (!files[name] && fs.existsSync(path.join(LIB, "sfx", `${name}.mp3`))) files[name] = path.join(LIB, "sfx", `${name}.mp3`);
      if (!files[name]) notes.push(`${name}: not downloaded from the library: its moments play nothing`);
    }
    const played = uses.filter((u) => u.name.startsWith("@") || files[u.name]);
    const times = {};
    for (const u of played) {
      times[u.name] = (times[u.name] ?? 0) + 1;
      if (!u.name.startsWith("@") && !CAT[u.name].tonal) u.rate = ROUND[(times[u.name] - 1) % ROUND.length];
    }

    // ---- the graph: every bus exactly the film long (a bus that ends early stops the voice key, and with it the mix) ----
    const inputs = [], g = [];
    const add = (file) => { inputs.push("-i", file); return inputs.length / 2 - 1; };
    const ms = (t) => Math.max(0, Math.round(t * 1000));
    const pad = `,apad=whole_len=${NS},atrim=end_sample=${NS}`;
    const silence = (label) => `anullsrc=r=${SR}:cl=stereo,atrim=end_sample=${NS}[${label}]`;
    const fmt = `aformat=sample_fmts=fltp:sample_rates=${SR}:channel_layouts=stereo`;
    const V = add(GUIDE);
    // (the key runs on past the end: a sidechain stops at its shorter input)
    g.push(`[${V}:a]aresample=${SR},${fmt},${VOICE_COMP}${pad},asplit=2[voice][vk0]`, "[vk0]apad[vkey]");
    if (bed.length) {
      const M = add(MUSIC);
      // a static dip at 2 kHz clears the voice's presence band; the carve below does the rest while words sound
      g.push(`[${M}:a]aresample=${SR},${fmt},equalizer=f=2000:width_type=o:width=2:g=-3,asplit=${bed.length}${bed.map((_, i) => `[m${i}]`).join("")}`);
      bed.forEach((s, i) => {
        const d = s.to - s.from;
        g.push(`[m${i}]atrim=${f3(s.at)}:${f3(s.at + d)},asetpts=PTS-STARTPTS,volume=${s.g.toFixed(2)}dB,afade=t=in:d=${s.in},afade=t=out:st=${f3(d - s.out)}:d=${s.out},adelay=${ms(s.from)}:all=1[mb${i}]`);
      });
      g.push(`${bed.map((_, i) => `[mb${i}]`).join("")}amix=inputs=${bed.length}:normalize=0${pad}[bedraw]`);
    } else g.push(silence("bedraw"));
    const lab = {};
    const byFile = {};
    played.forEach((u, i) => { if (!u.name.startsWith("@")) (byFile[u.name] ||= []).push(i); });
    for (const [name, ids] of Object.entries(byFile)) { // a file used more than once is read once and split
      g.push(`[${add(files[name])}:a]aresample=${SR},${fmt},asplit=${ids.length}${ids.map((i) => `[u${i}]`).join("")}`);
      for (const i of ids) lab[i] = `[u${i}]${played[i].rate > 0 && played[i].rate !== 1 ? `asetrate=${Math.round(SR * played[i].rate)},aresample=${SR},` : ""}atrim`;
    }
    const fxl = played.map((u, i) => {
      const t0 = u.at - hitOf(u.name) / (u.rate || 1) - 0.017; // the hit lands on its frame or half a frame early (a repeat's pitch moves its hit)
      const lead = t0 < 0 ? -t0 : 0;
      const end = u.max ? lead + u.max : null;
      let c = lab[i] || `${SYN[u.name.slice(1)](u.syn)},${fmt},atrim`;
      c += `=start=${f3(lead)}${end ? `:end=${f3(end)}` : ""},asetpts=PTS-STARTPTS,volume=${u.gain.toFixed(2)}dB`;
      if (end && u.fade) c += `,afade=t=out:st=${f3(u.max - u.fade)}:d=${u.fade}`;
      g.push(`${c},adelay=${ms(Math.max(0, t0))}:all=1[x${i}]`);
      return `[x${i}]`;
    });
    g.push(fxl.length ? `${fxl.join("")}amix=inputs=${fxl.length}:normalize=0${pad}[fxraw]` : silence("fxraw"));
    // the voice keys the effects down a few dB while it speaks; the bed is carved, not ducked: only its 300 Hz-4 kHz band gives way
    g.push("[vkey]asplit=2[vk1][vk2]", "[fxraw][vk1]sidechaincompress=threshold=0.03:ratio=3:attack=3:release=140:makeup=1[fxd]");
    g.push("[bedraw]acrossover=split='300 4000':order=4th[bl][bm][bh]", "[bm][vk2]sidechaincompress=threshold=0.004:ratio=6:attack=8:release=250:makeup=1[bmd]", "[bl][bmd][bh]amix=inputs=3:normalize=0[bedd]");
    g.push("[voice]asplit=2[vo1][vo2]", "[bedd]asplit=2[b1][b2]", "[fxd]asplit=2[f1][f2]");
    g.push(`[vo1][b1][f1]amix=inputs=3:normalize=0,highpass=f=35${pad}[pre]`, `[vo2]anull${pad}[sv]`, `[b2]anull${pad}[sb]`, `[f2]anull${pad}[sf]`);
    const OUTS = { pre: path.join(STEMS, "pre.wav"), sv: path.join(STEMS, "voice.wav"), sb: path.join(STEMS, "bed.wav"), sf: path.join(STEMS, "fx.wav") };
    const script = path.join(STEMS, "graph.txt");
    fs.writeFileSync(script, g.join(";\n"));
    run([...inputs, "-filter_complex_script", script, ...Object.entries(OUTS).flatMap(([l, f]) => ["-map", `[${l}]`, "-c:a", "pcm_f32le", "-ar", String(SR), f])]);
    for (const f of Object.values(OUTS)) if (samplesOf(f) !== NS) throw new Error(`${path.basename(f)} has ${samplesOf(f)} of ${NS} samples: the graph ended early`);

    // ---- loudness: a static gain to -14 LUFS, then an oversampled limiter; the ceiling comes down until the delivered AAC holds -1.5 dBTP ----
    const MIX = path.join(STEMS, "mix.wav");
    const LUFS = config.music.loudnessLufs;
    const comment = AI_MARK;
    fs.mkdirSync(path.dirname(REEL), { recursive: true });
    let gain = LUFS - meter(OUTS.pre).I, ceiling = TP_MAX - 0.5, m, rm;
    for (let k = 0, LAST = 5; k <= LAST; k++) {
      run(["-i", OUTS.pre, "-af", `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=${Math.pow(10, ceiling / 20).toFixed(4)}:attack=1:release=60:level=disabled,aresample=${SR},atrim=end_sample=${NS},apad=whole_len=${NS}`, "-c:a", "pcm_s24le", "-ar", String(SR), "-ac", "2", MIX]);
      m = meter(MIX);
      gain += LUFS - m.I;
      if (Math.abs(m.I - LUFS) > 0.15 && k < LAST) continue;
      run(["-i", FILM, "-i", MIX, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-ar", String(SR), "-ac", "2", "-t", f3(DUR), "-metadata", `comment=${comment}`, "-movflags", "+faststart", REEL]);
      rm = meter(REEL);
      if (rm.TP <= TP_MAX) break;
      ceiling -= rm.TP - TP_MAX + 0.1;
    }
    // (a job's workspace: the reel lands in the job too, as the finished film every later step reads)
    if (jobOf(ws) !== ws) fs.copyFileSync(REEL, path.join(jobOf(ws), "reel.mp4"));
    const samples = samplesOf(MIX);
    const ad = Number(/duration=([\d.]+)/.exec(probe(REEL, "stream=duration", "a:0"))?.[1]);
    const vd = Number(/duration=([\d.]+)/.exec(probe(REEL, "stream=duration", "v:0"))?.[1]);

    // ---- the stem checks ----
    const tv = trace(OUTS.sv), tb = trace(OUTS.sb), tm = trace(MIX);
    const mAt = (tr, t) => tr[Math.round(t * 10)] ?? -70;
    const mean = (v) => v.reduce((x, y) => x + y, 0) / Math.max(1, v.length);
    const report = [
      `film ${frames} frames = ${f3(DUR)} s; narrator ${narrI.toFixed(1)} LUFS, loud syllables ${VREF.toFixed(1)} dB`,
      `mix  I ${m.I} LUFS  TP ${m.TP} dBTP  LRA ${m.LRA} LU  samples ${samples}/${NS}  (${played.length} sounds on ${plan.length} moments of ${cues.length} cues)`,
      `reel.mp4 after AAC: I ${rm.I} LUFS, TP ${rm.TP} dBTP; audio ${ad} s, video ${vd} s`,
    ];
    const all = [];
    for (const b of TL.beats || []) {
      const gaps = [];
      for (let t = b.start + 0.4; t < b.end; t += 0.1) if (words.some((w) => t >= w.start && t <= w.end) && mAt(tv, t) > -40 && mAt(tb, t) > -60) gaps.push(mAt(tv, t) - mAt(tb, t));
      all.push(...gaps);
      report.push(`${b.id}: voice over bed ${gaps.length ? `${mean(gaps).toFixed(1)} dB (min ${Math.min(...gaps).toFixed(1)})` : "no bed under words"}`);
    }
    if (all.length) report.push(`voice over bed during speech (momentary): mean ${mean(all).toFixed(1)} dB, min ${Math.min(...all).toFixed(1)} dB`);
    const pv = power(OUTS.sv), pf = power(OUTS.sf), pb = power(OUTS.sb);
    let maskedF = 0, maskedB = 0;
    for (const w of words) {
      const v = over(pv, w.start, w.end);
      if (over(pf, w.start, w.end) > v - 6) maskedF++;
      if (over(pb, w.start, w.end) > v - 8) maskedB++;
    }
    report.push(`words with the effects within 6 dB of the voice: ${maskedF}/${words.length}; with the bed within 8 dB: ${maskedB}/${words.length}`);
    // the drop-outs: the film's spans no part of the bed covers
    const cover = [...bed].sort((x, y) => x.from - y.from);
    let edge = 0;
    for (const s of [...cover, { from: DUR, to: DUR }]) {
      if (bed.length && s.from - edge >= 0.25) report.push(`bed out ${f3(edge)}-${f3(s.from)} s: its loudest 130 ms ${peakRms(OUTS.sb, edge + 0.05, s.from - 0.05, 1).toFixed(1)} dB (-60: silent)`);
      edge = Math.max(edge, s.to);
    }
    report.push(`loudest effect (130 ms RMS) ${(peakRms(OUTS.sf, 0, DUR, 1) - peakRms(OUTS.sv)).toFixed(1)} dB against the voice's loud syllables`);
    const again = Object.entries(times).filter(([n, k]) => k > 1 && !n.startsWith("@"));
    if (again.length) report.push(`repeats: ${again.map(([n, k]) => `${n} x${k}${CAT[n].tonal ? " (tonal: same pitch)" : ""}`).join(", ")} (each repeat a semitone up or down in turn)`);
    report.push(`end: last 0.5 s ${lufs(MIX, DUR - 0.5, DUR)} LUFS, first 0.5 s ${lufs(MIX, 0, 0.5)} LUFS, film ${m.I}`);
    report.push(endLine({ words, DUR, bed, track: TRACK, level: (a, b) => { const v = tb.slice(Math.round(a * 10), Math.round(b * 10)).filter((x) => x > -60); return v.length ? mean(v) : NaN; } }));
    report.push(`per second (mix M): ${tm.filter((_, i) => i % 10 === 0).map((v, i) => `${i}:${Math.round(v)}`).join(" ")}`);
    // the effects as gold counts them: moments a 10 s, the beat joins a hit lands on (within 2 frames), the clicks
    const moved = played.filter((u) => u.kind), joins = (TL.beats || []).slice(1).map((b) => b.start);
    report.push(`effects: ${moved.length} moments, ${(moved.length / DUR * 10).toFixed(1)} per 10 s (gold 4.3-13.9)`);
    report.push(`beat joins with a hit: ${joins.filter((t) => played.some((u) => Math.abs(u.at - t) <= 2 / 30)).length}/${joins.length}`);
    report.push(`clicks: ${moved.filter((u) => u.kind === "tick" || u.kind === "toggle").length} of ${moved.length}`);
    if (CAT.sonic) { const at = played.filter((u) => u.name === "sonic").map((u) => f3(u.at)); report.push(at.length ? `the channel's sonic logo at ${at.join(", ")} s` : "the channel's sonic logo: no cue placed it (a cue's \"sound\": \"sonic\" lays it where it has a job)"); }
    if (pk.house.size) report.push(`the house's sounds played for ${[...pk.house].join(", ")}: cast the film's own in sound/bed.json sfx (node run.js sound list)`);
    report.push(...notes, ...sheet(TL, words, bed, played));
    const ok = samples === NS && Math.abs(m.I - LUFS) <= 0.3 && m.TP <= TP_MAX && rm.TP <= TP_MAX && Math.abs(ad - vd) <= fd / fn;
    if (!ok) report.push("OUT OF SPEC: the mix must be the film's samples, -14 LUFS within 0.3 and at or under -1.5 dBTP, its audio the picture's length");
    // the reel's frames over its spectrogram, each placed sound a line in its role's colour: read beside check.txt
    try { require("./hearing").filmStrip(REEL, at("sound", "strip.jpg"), { cues: played.map((u) => ({ t: u.at, role: require("./sfx").roleOf({ kind: u.kind || "thump" }) })), seconds: DUR }); report.push("sound/strip.jpg: the reel's frames over its spectrogram, each placed sound a line"); } catch (e) { report.push(`no sound/strip.jpg: ${String(e?.message || e).split("\n")[0].slice(0, 160)}`); }
    fs.writeFileSync(at("sound", "check.txt"), `${report.join("\n")}\n${played.map((u) => `${f3(u.at)} ${u.name} ${u.gain.toFixed(1)}`).join("\n")}\n`);
    return { ok, report, samples, NS, I: m.I, TP: m.TP, LRA: m.LRA, reel: { I: rm.I, TP: rm.TP, audio: ad, video: vd }, uses: played.map((u) => ({ name: u.name, at: u.at })) };
  } finally {
    removeTree(STEMS); // made again every run
  }
}

// Its command line, as the toolbox's sound verb prints it (lib/tools/verbs.js reads it).
const USAGE = "[list]";

// the four sounds made here, for `sound list`
const SYN_SAYS = { thump: "a low body, its pitch varied hit to hit", marker: "a felt-tip stroke, as long as the move", wood: "a wooden bead, dry and short", slap: "a card slapped on a pile" };
/** `node run.js sound list`: the catalogue by kind (name, label, family, texture, seconds, intensity) and the made sounds. */
function listText() {
  const cat = catalogue(), kinds = [...new Set(Object.values(cat).map((s) => s.kind))].sort();
  return [
    ...kinds.flatMap((k) => [`${k}:`, ...Object.entries(cat).filter(([, s]) => s.kind === k).map(([f, s]) => `  ${f} | ${s.label || "-"} | ${s.family || "-"} | ${(s.texture || []).join(", ") || "-"} | ${Number(s.seconds).toFixed(2)} s | intensity ${s.intensity ?? "-"}`)]),
    "made here (any kind):",
    ...Object.entries(SYN_SAYS).map(([k, says]) => `  @${k} | ${says}`),
  ].join("\n");
}

if (require.main === module) {
  require("./util/log").toStderr();
  const ws = process.env.FACTORY_WORKSPACE || process.cwd();
  if (process.argv[2] === "list") { console.log(listText()); process.exit(0); }
  make(ws).then((r) => {
    console.log(`out/reel.mp4: ${r.reel.I} LUFS, ${r.reel.TP} dBTP, ${r.reel.video} s\n${r.report.join("\n")}\n(sound/check.txt)`);
    if (!r.ok) process.exit(1);
  }).catch((e) => { console.error(`sound: ${e.message}`); process.exit(e.refused ? 2 : 1); });
}

module.exports = { USAGE, make, bedOf, planOf, cuesOf, pickerOf, quietOf, listText, onTheBeat, endLine, sheet };
