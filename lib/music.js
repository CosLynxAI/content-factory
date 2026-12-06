/**
 * Music for reels, only from the library: factory/library/music/<mood>/<Title - Artist>.mp3.
 *
 *  - catalog(): every track with its analysis (tempo, loudness, energy per second, drops), kept
 *    in music/catalog.json. New or changed files are analysed on first use; hand-edited fields
 *    (vocals, exclude, tags, notes, mood) survive re-analysis.
 *    Each track's form (formOf: level per bar, sections, breaks, its ending) is measured once with it.
 *  - trackMenu(): the library as music search lists it, a line a track by its form,
 *    under the brand's music taste (taste), with this week's live audio trends (trendTracks, made by makeTrend).
 *  - chooseTrack(): the track the board picks (node run.js music pick, lib/boardSound.js) when it can play, else the
 *    best for the sound plan's lead that the channel has not used lately: instrumentals first under a voice that leads,
 *    tracks that drive where the music leads.
 *  - payoffOf(): the line the reel pays off on and its window, from its recorded voice (or an unnarrated film's
 *    bars), the one moment the music's drop, the mix's hush and the judges' payoff frame are all planned on.
 *  - planWindow(): which part of the track plays. Its biggest drop lands exactly on the payoff's hit
 *    (else the window starts on a downbeat), with the beat grid re-fitted on that stretch so the agent
 *    can cut on the real beats.
 *  - planEdits(): the music edits planned on it (a drop-out per act turn, the ending on the lockup), music.json "edits".
 *
 * catalog.json is in the repository. Two kinds of track:
 *  - a file: the CC0 tracks (downloaded from the library store, lib/store.js, once chosen) and the ones a user adds;
 *  - a trending track (`instagram: true`): known by its name, artist, mood and its measured facts (tempo, energy, drops,
 *    and its beat map: every beat and downbeat, scripts/measure-music.js), and always cut to by that beat map. How it
 *    plays is trendingMode(): "mix", its recording (made on this machine from its public source by its recipe,
 *    lib/store.js, once chosen) mixed into the reel like a file track, and Instagram recognises the song; "none", an ad
 *    (lib/campaign.js ad: licence-clean, the CC0 library and the owner's own tracks) or an Instagram business account,
 *    which may use only Instagram's commercial music library: no trending track is picked, and the reel plays a file track.
 */
const fs = require("fs");
const path = require("path");
const { decodePcm, percentile } = require("./util/media");
const { writeJsonAtomic } = require("./util/json");
const config = require("../config");
const store = require("./store");
const { removeTree } = require("./cleanup");

const LIB = require("./util/paths").LIBRARY_DIR;
const MUSIC = path.join(LIB, "music");
const CATALOG = path.join(MUSIC, "catalog.json");
const AUDIO = /\.(mp3|m4a|wav|flac|ogg|aac)$/i;
const SR = 11025; // analysis rate: enough for beats and loudness, a fraction of the memory
const HOP = 256; // onset frames of ~23 ms
const FPS = SR / HOP;
const ANALYSIS_VERSION = 3;

const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/** "Title - Artist.mp3" in a mood folder -> {id, rel, mood, title, artist}. */
function scanFiles(dir = MUSIC) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const mood of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!mood.isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(dir, mood.name))) {
      if (!AUDIO.test(f)) continue;
      const base = f.replace(AUDIO, "").replace(/\.+$/, "");
      const cut = base.lastIndexOf(" - ");
      const title = (cut > 0 ? base.slice(0, cut) : base).trim();
      const artist = (cut > 0 ? base.slice(cut + 3) : "").trim();
      out.push({ id: slug(`${title} ${artist}`), rel: `${mood.name}/${f}`, mood: mood.name.toLowerCase(), title, artist });
    }
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** Mono PCM of (part of) a file at the analysis rate. */
const decode = (file, { start = 0, seconds = 0 } = {}) => decodePcm(file, { start, seconds, sr: SR });

/** Rises in energy below 120 Hz (the kick drum), one value per onset frame. */
function kickOnsets(x) {
  const n = Math.floor(x.length / HOP);
  const out = new Float32Array(n);
  let last = 0;
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let i = k * HOP; i < (k + 1) * HOP; i++) s += x[i] * x[i];
    const e = Math.log(1e-6 + s / HOP);
    if (k) out[k] = Math.max(0, e - last);
    last = e;
  }
  return out;
}

// The kicks must hit this much harder half a beat after the grid's beats than on them to move it.
const OFF_BEAT = 1.25;

/**
 * A grid fitted to every onset can lock onto the off-beat: the onsets are pre-emphasised, so hi-hats
 * and snares between the kicks can outweigh them (measured on the library: 5 of 32
 * tracks). When the kicks land clearly between its beats, the grid moves half a beat; a track with
 * no clear kick keeps its grid. Returns the phase in seconds.
 */
function onTheKick(kick, { bpm, phase }) {
  const period = (FPS * 60) / bpm;
  const peak = (f) => Math.max(...[-1, 0, 1].map((d) => kick[Math.round(f) + d] || 0));
  let on = 0;
  let off = 0;
  for (let f = phase * FPS; f + period / 2 < kick.length - 1; f += period) {
    on += peak(f);
    off += peak(f + period / 2);
  }
  return off > on * OFF_BEAT ? phase + 30 / bpm : phase;
}

/** Onset strength per ~23 ms frame: rises in pre-emphasised log energy above their local mean. */
function onsets(x) {
  const n = Math.floor(x.length / HOP);
  const e = new Float32Array(n);
  let prev = 0;
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let i = k * HOP; i < (k + 1) * HOP; i++) {
      const y = x[i] - 0.97 * prev;
      prev = x[i];
      s += y * y;
    }
    e[k] = Math.log(1e-5 + s / HOP);
  }
  const d = new Float32Array(n);
  for (let k = 1; k < n; k++) d[k] = Math.max(0, e[k] - e[k - 1]);
  // Subtract a ~0.5 s moving mean so steady loud passages do not count as onsets.
  const w = Math.round(FPS / 2);
  const out = new Float32Array(n);
  let acc = 0;
  for (let k = 0; k < n; k++) {
    acc += d[k];
    if (k >= w) acc -= d[k - w];
    out[k] = Math.max(0, d[k] - acc / Math.min(k + 1, w));
  }
  return out;
}

const at = (env, f) => {
  const i = Math.floor(f);
  if (i < 0 || i + 1 >= env.length) return 0;
  const t = f - i;
  return env[i] * (1 - t) + env[i + 1] * t;
};

/**
 * Tempo and phase that best explain the onsets: a coarse autocorrelation (with a prior around
 * 115 bpm, so a half or double tempo does not win on noise), then a comb search around it.
 * Returns {bpm, phase (s), confidence 0..1}.
 */
function fitBeat(env, { around = 0, spread = 0.03 } = {}) {
  if (env.length < FPS * 4) return { bpm: around || 120, phase: 0, confidence: 0 };
  let bpm0 = around;
  if (!bpm0) {
    let mean = 0;
    for (const v of env) mean += v;
    mean /= env.length;
    let best = -Infinity;
    for (let bpm = 60; bpm <= 190; bpm += 0.5) {
      const lag = (FPS * 60) / bpm;
      let s = 0;
      let c = 0;
      for (let k = 0; k + lag + 1 < env.length; k += 2) { s += (env[k] - mean) * (at(env, k + lag) - mean); c++; }
      const prior = Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.9) ** 2);
      const score = (s / Math.max(1, c)) * prior;
      if (score > best) { best = score; bpm0 = bpm; }
    }
  }
  let total = 0;
  for (const v of env) total += v;
  const avg = total / env.length || 1e-9;
  let best = { bpm: bpm0, phase: 0, score: -Infinity };
  for (let bpm = bpm0 * (1 - spread); bpm <= bpm0 * (1 + spread); bpm += bpm0 * 0.0015) {
    const period = (FPS * 60) / bpm;
    for (let ph = 0; ph < period; ph += 0.5) {
      let s = 0;
      let c = 0;
      for (let f = ph; f < env.length; f += period) { s += at(env, f); c++; }
      const score = s / Math.max(1, c);
      if (score > best.score) best = { bpm, phase: ph, score };
    }
  }
  return { bpm: Math.round(best.bpm * 100) / 100, phase: best.phase / FPS, confidence: Math.max(0, Math.min(1, (best.score / avg - 1) / 3)) };
}

/**
 * The beat grid fitted on one stretch of a track: `x` its mono PCM from `from` s, `kick` the same low-passed (null:
 * none), `bpm` the tempo to fit around. {bpm, phase: the absolute time of one of its downbeats (the strongest of the four
 * beat positions)}.
 */
function gridOf(x, kick, { from, bpm }) {
  const env = onsets(x);
  const fit = fitBeat(env, { around: bpm, spread: 0.02 });
  let fitPhase = fit.phase;
  try { if (kick) fitPhase = onTheKick(kickOnsets(kick), { bpm: fit.bpm, phase: fit.phase }); } catch { /* the grid as fitted */ }
  const beat = 60 / fit.bpm;
  let bestK = 0;
  let bestS = -1;
  for (let k = 0; k < 4; k++) {
    let s = 0;
    for (let t = fitPhase + k * beat; t * FPS < env.length; t += 4 * beat) s += at(env, t * FPS);
    if (s > bestS) { bestS = s; bestK = k; }
  }
  return { bpm: fit.bpm, phase: from + fitPhase + bestK * beat };
}

// A beat map is fitted in stretches of MAP_STEP s, each on MAP_SPAN s around it (tempo drifts in played music).
const MAP_STEP = 12;
const MAP_SPAN = 24;
const KICK_FILTER = "lowpass=f=120,lowpass=f=120";

/**
 * A track's beat map, measured from its recording (`file`, `duration` s, its catalog `bpm`): every beat's time and its
 * downbeats, in track seconds, each stretch's grid fitted as planWindow fits a window. {beats, bars}.
 */
function beatMapOf(file, { duration, bpm }) {
  const x = decode(file);
  let kick = null;
  try { kick = decodePcm(file, { sr: SR, filter: KICK_FILTER }); } catch { /* the grids as fitted */ }
  const beats = [];
  const bars = [];
  const r3 = (v) => Math.round(v * 1000) / 1000;
  for (let from = 0; from < duration; from += MAP_STEP) {
    const w0 = Math.max(0, from + MAP_STEP / 2 - MAP_SPAN / 2);
    const cut = (a) => a.subarray(Math.floor(w0 * SR), Math.min(a.length, Math.floor((w0 + MAP_SPAN) * SR)));
    const g = gridOf(cut(x), kick && cut(kick), { from: w0, bpm });
    const beat = 60 / g.bpm;
    for (let n = Math.ceil((from - g.phase) / beat - 1e-6); g.phase + n * beat < Math.min(from + MAP_STEP, duration); n++) {
      const t = g.phase + n * beat;
      // (a stretch's grid meets the last one's: a beat closer than half a beat to the one before is the same beat)
      if (t < 0 || (beats.length && t - beats[beats.length - 1] < beat / 2)) continue;
      beats.push(r3(t));
      if (((n % 4) + 4) % 4 === 0) bars.push(r3(t));
    }
  }
  return { beats, bars };
}

/** The grid an Instagram track's beat map gives a window from `start` s, `seconds` long: {bpm (its beats' median spacing there), phase (its nearest downbeat)}. */
function mapGrid(map, start, seconds, bpm) {
  const inside = (map.beats || []).filter((t) => t >= start - 2 && t <= start + seconds + 2);
  const gaps = inside.slice(1).map((t, i) => t - inside[i]).sort((a, b) => a - b);
  const local = gaps.length >= 3 ? 60 / gaps[Math.floor(gaps.length / 2)] : bpm;
  const marks = (map.bars || []).length ? map.bars : inside;
  const phase = marks.length ? marks.reduce((best, t) => (Math.abs(t - start) < Math.abs(best - start) ? t : best), marks[0]) : 0;
  return { bpm: local, phase };
}

/** RMS level per second, in dBFS. */
function energyPerSecond(x) {
  const out = [];
  for (let s = 0; (s + 1) * SR <= x.length; s++) {
    let acc = 0;
    for (let i = s * SR; i < (s + 1) * SR; i++) acc += x[i] * x[i];
    out.push(Math.round(10 * 10 * Math.log10(1e-9 + acc / SR)) / 10);
  }
  return out;
}

/** Where the track kicks in: the biggest rises of 4-second energy, at least 8 s apart. */
function dropsOf(energy) {
  const mean = (a, b) => {
    let s = 0;
    for (let i = a; i < b; i++) s += energy[i];
    return s / Math.max(1, b - a);
  };
  const rises = [];
  for (let t = 4; t + 4 <= energy.length; t++) rises.push({ t, rise: Math.round((mean(t, t + 4) - mean(t - 4, t)) * 10) / 10 });
  const picked = [];
  for (const r of rises.sort((a, b) => b.rise - a.rise)) {
    if (r.rise < 3 || picked.length >= 6) break;
    if (picked.every((p) => Math.abs(p.t - r.t) >= 8)) picked.push(r);
  }
  return picked.sort((a, b) => a.t - b.t);
}

// A track's form: a level change of SECTION_DB across a bar line starts a section, at least SECTION_BARS bars
// after the last; a section BREAK_DB under the one before is a break; a bar LOUD_DB under the track's level is past its
// ending.
const SECTION_DB = 3, SECTION_BARS = 4, BREAK_DB = 4, LOUD_DB = 6;

/**
 * A track's form, measured once from its energy per second (dBFS) on its bar lines (its beat map's downbeats, else bars
 * of its tempo from 0): { curve: its level per bar, 0 quiet .. 9 loud, as planWindow's energy; sections: [{t (s), db, kind:
 * low | mid | full, drop?: a drop opens it}]; breaks: [t] (a section that falls BREAK_DB); ending: where its last loud bar
 * ends (the music lets go there), or null }.
 */
function formOf({ energy = [], bpm = 0, beatMap = null, refDb = null, drops = [] }) {
  const bar = 240 / (bpm > 0 ? bpm : 120);
  const lines = (beatMap?.bars || []).filter((t) => t + bar / 2 < energy.length);
  if (!lines.length) for (let t = 0; t + bar <= energy.length; t += bar) lines.push(t);
  if (lines.length < 2) return { curve: "", sections: [], breaks: [], ending: null };
  const level = (a, b) => {
    let s = 0, w = 0;
    for (let k = Math.floor(a); k < Math.min(energy.length, Math.ceil(b)); k++) { const o = Math.min(b, k + 1) - Math.max(a, k); if (o > 0) { s += energy[k] * o; w += o; } }
    return w ? s / w : -90;
  };
  const L = lines.map((t, i) => level(t, lines[i + 1] ?? t + bar));
  const ref = Number.isFinite(refDb) ? refDb : percentile(energy, 0.9, -20);
  const mean = (a, b) => { const xs = L.slice(Math.max(0, a), b); return xs.reduce((x, y) => x + y, 0) / Math.max(1, xs.length); };
  const D = L.map((_, i) => (i >= 2 && i < L.length - 1 ? Math.abs(mean(i, i + 2) - mean(i - 2, i)) : 0));
  const cuts = [];
  for (const i of D.map((d, i) => i).filter((i) => D[i] >= SECTION_DB && D[i] >= D[i - 1] && D[i] > (D[i + 1] ?? 0)).sort((a, b) => D[b] - D[a])) {
    if (cuts.every((c) => Math.abs(c - i) >= SECTION_BARS) && i >= SECTION_BARS / 2) cuts.push(i);
  }
  const at = [0, ...cuts.sort((a, b) => a - b), L.length];
  const r2 = (v) => Math.round(v * 100) / 100;
  const sections = at.slice(0, -1).map((a, k) => {
    const db = Math.round(mean(a, at[k + 1]));
    const t = r2(lines[a]);
    const drop = (drops || []).some((d) => Math.abs(d.t - t) <= bar);
    return { t, db, kind: db >= ref - 3 ? "full" : db >= ref - 9 ? "mid" : "low", ...(drop ? { drop: true } : {}) };
  });
  const breaks = sections.filter((s, k) => k && s.db <= sections[k - 1].db - BREAK_DB).map((s) => s.t);
  const last = L.reduce((b, v, i) => (v >= ref - LOUD_DB ? i : b), -1);
  const curve = L.map((v) => Math.max(0, Math.min(9, Math.round(((v - (ref - 30)) / 30) * 9)))).join("");
  return { curve, sections, breaks, ending: last < 0 ? null : r2(lines[last + 1] ?? lines[last] + bar) };
}

function analyzeTrack(entry, dir = MUSIC) {
  const file = path.join(dir, entry.rel);
  const x = decode(file);
  const energy = energyPerSecond(x);
  // Tempo from the loudest minute: intros and breakdowns often have no clear pulse.
  let from = 0;
  let bestLevel = -Infinity;
  for (let s = 0; s + 60 <= energy.length; s += 5) {
    const level = energy.slice(s, s + 60).reduce((a, b) => a + b, 0);
    if (level > bestLevel) { bestLevel = level; from = s; }
  }
  const part = x.subarray(from * SR, Math.min(x.length, (from + 60) * SR));
  const beat = fitBeat(onsets(part));
  // Slow songs often read at double tempo: fold into 70-150 bpm (the doubled grid still holds
  // every real beat, so the phase stays valid; planWindow re-fits it anyway).
  let bpm = beat.bpm;
  while (bpm > 150) bpm /= 2;
  while (bpm < 70) bpm *= 2;
  const facts = {
    duration: Math.round((x.length / SR) * 100) / 100,
    bpm: Math.round(bpm * 100) / 100,
    beatConfidence: Math.round(beat.confidence * 100) / 100,
    refDb: percentile(energy, 0.9, -60),
    energy: energy.map((v) => Math.round(v)),
    drops: dropsOf(energy),
    version: ANALYSIS_VERSION,
  };
  return { ...facts, ...formOf(facts) };
}

// Hand-set fields that analysis never overwrites.
const MANUAL = ["vocals", "exclude", "tags", "notes", "mood"];
const guessVocals = (t) => !/instrumental|\binstr\b|\bscore\b|\bost\b|vivaldi|mozart|bach|beethoven/i.test(`${t.title} ${t.artist}`);

let cached = null;

/**
 * How a trending track plays (see the header): "mix", its recording in the reel; "none" for a film that is an ad
 * (lib/campaign.js ad) and for an Instagram business account (lib/siteLogins.js accountType).
 */
function trendingMode({ ad = require("./campaign").ad(), account = require("./siteLogins").accountType() } = {}) {
  // (an ad is licence-clean: a CC0 or the owner's own track, never a trending recording)
  return ad || account === "business" ? "none" : "mix";
}

/** A trending track as a file track: its recording `file` mixed like any other, still cut to its beat map; `trending` keeps that it is no CC0 track (its reel gets a CC0 twin for every other platform). */
function asFile(track, file = track.file) {
  const { instagram: _i, bed: _b, ...rest } = track;
  return { ...rest, file, trending: true };
}

/**
 * The catalog: the tracks on disk or in the library store, analysing anything new on disk, and the trending tracks (by
 * their saved facts and beat map, never analysed again; `file` the library path their recording is made to, which may
 * not be there yet). A track that cannot be decoded is left out and reported through `log`; a catalog that cannot be
 * saved is only reported.
 */
function catalog({ dir = MUSIC, file = CATALOG, refresh = false, log = null, stored = dir === MUSIC ? (rel) => store.has(`music/${rel}`) : null } = {}) {
  if (cached && !refresh && cached.dir === dir) return cached.tracks;
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, "utf8")).tracks || {}; } catch { /* first run */ }
  const tracks = [];
  let changed = false;
  for (const t of scanFiles(dir)) {
    if (saved[t.id]?.instagram) continue;
    // (a track the library store gives counts once it is ready here: a recipe's once made on this machine, lib/store.js)
    if (dir === MUSIC && !store.ready(`music/${t.rel}`)) continue;
    const stat = fs.statSync(path.join(dir, t.rel));
    const prev = saved[t.id];
    let entry = prev;
    if (!prev || prev.version !== ANALYSIS_VERSION || prev.size !== stat.size || prev.rel !== t.rel) {
      try {
        entry = { ...t, size: stat.size, ...analyzeTrack(t, dir), vocals: guessVocals(t) };
        for (const k of MANUAL) if (prev && prev[k] !== undefined) entry[k] = prev[k];
        changed = true;
        log?.(`Factory music: analysed ${t.rel} (${entry.bpm} bpm, ${Math.round(entry.duration)} s).`);
      } catch (e) {
        log?.(`Factory music: could not analyse ${t.rel}: ${e.message}`);
        continue;
      }
    }
    tracks.push({ ...entry, file: path.join(dir, t.rel) });
  }
  for (const [id, e] of Object.entries(saved)) if (e?.instagram && e.beatMap) tracks.push({ ...e, id, file: e.rel ? path.join(dir, e.rel) : null });
  // A track only in the library store is chosen by its saved analysis; the run downloads it once chosen (store.ensure).
  if (stored) {
    for (const [id, e] of Object.entries(saved)) {
      if (!e?.instagram && e?.version === ANALYSIS_VERSION && typeof e.rel === "string" && !tracks.some((t) => t.id === id) && stored(e.rel)) tracks.push({ ...e, id, file: path.join(dir, e.rel) });
    }
  }
  // (a track measured before its form was is given it from its saved energy: no decode)
  for (const [i, t] of tracks.entries()) if (!Array.isArray(t.sections) && Array.isArray(t.energy)) { tracks[i] = { ...t, ...formOf(t) }; changed = true; }
  tracks.sort((a, b) => a.id.localeCompare(b.id));
  const gone = Object.keys(saved).filter((id) => !tracks.some((t) => t.id === id));
  if (changed || gone.length) {
    // Tracks that are gone from disk keep their entry (another machine may still have them).
    const out = { ...saved };
    for (const t of tracks) {
      const { file: _f, ...rest } = t;
      out[t.id] = rest;
    }
    const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
    try {
      writeJsonAtomic(file, { note: "Analysed by lib/music.js. Edit vocals/exclude/tags/notes by hand; they survive re-analysis.", tracks: sorted }, { space: 1, newline: true });
    } catch (e) {
      log?.(`Factory music: catalog not saved (${e.message}).`);
    }
  }
  cached = { dir, tracks };
  return tracks;
}

// What the analysis calls a drop in a track's first seconds is its intro coming in from silence, never a build's
// release: no drop there makes a track fit, or is planned on.
const INTRO_SECONDS = 6;
/** A track's drops past its intro. */
const realDrops = (track) => (track.drops || []).filter((d) => d.t >= INTRO_SECONDS);

/**
 * The brand's music taste (channel.brand.music): { likes: [words], bpm: [min, max] | null, avoid: [words] }, each
 * word lower case; empty when the brand names none.
 */
function taste(m = config.channel?.brand?.music) {
  const words = (v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : []).map((w) => String(w).trim().toLowerCase()).filter(Boolean);
  const bpm = Array.isArray(m?.bpm) && m.bpm.length === 2 && m.bpm.every((n) => Number(n) > 0) ? m.bpm.map(Number).sort((a, b) => a - b) : null;
  return { likes: words(m?.likes), bpm, avoid: words(m?.avoid) };
}
const heard = (t) => `${t.title || ""} ${t.artist || ""} ${(t.tags || []).join(" ")} ${t.mood || ""}`.toLowerCase();
const avoided = (t, k) => k.avoid.some((w) => heard(t).includes(w));
// (a track the brand names among its likes, by its id or its whole title: one of the channel's go-to tracks, which a consistent
// sound reuses, so the recency rule never bars it)
const goTo = (t, k) => k.likes.includes(t.id) || k.likes.includes(String(t.title || "").toLowerCase());

/**
 * The track for a piece: the one its board picked (`named`, a catalog id) when it is long enough, not excluded and not
 * used in the last pieces (a track the brand names among its likes, goTo, may be); else the best of the tracks long enough for it that were not used in the last pieces and the
 * brand does not avoid (`k`: taste()), by the sound plan's `lead` (lib/forms.js; the voice's when there is one):
 * instrumental under a voice that leads (a file track with vocals never: its words fight the narrator's; a trending
 * song keeps its place, the mix sits its vocals lower), a track that drives (tagged edit, trending, driving or hype)
 * where the music leads, a drop that can land on the payoff's hit (`climaxAt`), what the brand likes and its tempo
 * range, and a little chance so the same few tracks do not take every slot.
 */
function chooseTrack({ tracks, seconds, climaxAt, narrated, lead = null, recent = [], named = "", random = Math.random, k = taste() }) {
  const usable = (tracks || []).filter((t) => !t.exclude && t.duration >= seconds + 2);
  if (!usable.length) return null;
  const fresh = usable.filter((t) => !recent.includes(t.id) || goTo(t, k));
  // (a name is matched as an id, so "Title - Artist" in any case finds the track too)
  const pick = named ? fresh.find((t) => t.id === named || t.id === slug(named)) : null;
  if (pick) return pick;
  const led = lead || (narrated ? "voice" : "music");
  const bed = (p) => (narrated && led !== "music" ? p.filter((t) => t.instagram || !t.vocals) : p);
  const pool = [bed(fresh).length ? bed(fresh) : bed(usable)].map((p) => (p.some((t) => !avoided(t, k)) ? p.filter((t) => !avoided(t, k)) : p))[0];
  if (!pool.length) return null;
  const scored = pool.map((t) => {
    const dropFits = realDrops(t).some((d) => d.t >= climaxAt && d.t - climaxAt + seconds <= t.duration - 0.5);
    const drives = (t.tags || []).some((x) => ["edit", "trending", "driving", "hype"].includes(x));
    const liked = k.likes.some((w) => heard(t).includes(w)) ? 2 : 0;
    const tempo = k.bpm ? (t.bpm >= k.bpm[0] && t.bpm <= k.bpm[1] ? 1 : -2) : 0;
    const score = (narrated && led !== "music" && !t.vocals ? 2 : 0) + (led !== "voice" && drives ? 2 : drives ? 0.5 : 0) + (dropFits ? 1.5 : 0) + liked + tempo + random() * 1.5;
    return { t, score };
  });
  return scored.sort((a, b) => b.score - a.score)[0].t;
}

// A beat grid fitted this weakly (fitBeat's confidence) is no grid to cut on: the film cuts on its words and motion.
const LOOSE_GRID = 0.4;
const loose = (t) => (t.beatConfidence ?? 1) < LOOSE_GRID;

/** The ids of the tracks the last config.music.recentTracks pieces played: chooseTrack plays none of them while another fits. */
const recentTracks = () => {
  const n = config.music.recentTracks;
  return require("./novelty").recent(n * 2).map((it) => it.music?.id).filter(Boolean).slice(0, n);
};

/** A track's form in a line: its sections (s into the track), its ending, and its quietest bar per 4 bars (0 quiet .. 9 loud: a master reads 8-9 at its loudest, so the valleys show). */
function formLine(t) {
  const breaks = new Set(t.breaks || []);
  const parts = (t.sections || []).map((s) => `${Math.round(s.t)} ${s.kind}${s.drop ? " drop" : ""}${breaks.has(s.t) ? " break" : ""}`);
  const curve = (t.curve || "").match(/.{1,4}/g)?.map((g) => Math.min(...g.split("").map(Number))).join("") || "";
  return `${parts.join(", ") || "-"}${Number.isFinite(t.ending) ? `; ends ${Math.round(t.ending)}` : ""}${curve ? `; ${curve}` : ""}`;
}

/**
 * This week's live audio trends (research.trendsNow, kind "audio") as tracks a board may pick by their id
 * ("trend:<slug>"): made from their public source and measured when picked (makeTrend). None for an ad or a business
 * account (trendingMode "none"). [{id, name, query, url, what}].
 */
function trendTracks({ mode = trendingMode(), trends = require("./research").trendsNow() } = {}) {
  if (mode === "none") return [];
  return (trends || []).filter((t) => t?.kind === "audio" && typeof t.name === "string" && t.name.trim()).map((t) => {
    // (a trend's name may carry how creators use it after a "+": the song is what comes before)
    const query = t.name.split(" + ")[0].replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
    return { id: `trend:${slug(query)}`, name: query, query, url: t.url || "", what: t.what || "" };
  });
}

// Live trends' recordings and their measures, made on this machine (never committed, never shipped).
const TRENDS_DIR = path.join(require("./util/paths").STATE_DIR, "trend-music");

/**
 * A live audio trend (`id`, one of trendTracks) as a trending track: its recording made by the catalogue's recipe path
 * (lib/recipes.js build: yt-dlp from its public source, here the first search result for its name) into TRENDS_DIR,
 * then measured like a catalogue trending track (measure: tempo, energy, drops, form, beat map), both once per machine.
 * Throws when it is not a live trend or cannot be made.
 */
async function makeTrend(id, { trends = trendTracks(), dir = TRENDS_DIR, build = require("./recipes").build } = {}) {
  const t = trends.find((x) => x.id === id);
  if (!t) throw new Error(`${id} is not one of this week's audio trends`);
  const rel = `trending/${slug(t.name)}.mp3`;
  const lib = path.join(dir, "lib");
  const file = path.join(lib, "music", rel);
  const facts = path.join(dir, "measured.json");
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(facts, "utf8")); } catch { /* none yet */ }
  if (!fs.existsSync(file)) {
    const work = path.join(dir, "work", slug(t.name));
    try { await build(`music/${rel}`, { source: `ytsearch1:${t.query} audio`, at: 0 }, { lib, work }); } finally { removeTree(work); }
    delete saved[id];
  }
  if (!saved[id]) {
    saved[id] = { ...measure({ id, rel, mood: "trending", title: t.name, artist: "" }, path.join(lib, "music")), id, tags: ["trending"], trend: t.url || true };
    writeJsonAtomic(facts, saved, { space: 1, newline: true });
  }
  return { ...saved[id], file };
}

/** A live trend this machine made and measured (makeTrend) as a track, or null once its recording is gone. */
function madeTrend(id, dir = TRENDS_DIR) {
  try {
    const e = JSON.parse(fs.readFileSync(path.join(dir, "measured.json"), "utf8"))[id];
    const file = e && path.join(dir, "lib", "music", e.rel);
    return file && fs.existsSync(file) ? { ...e, file } : null;
  } catch { return null; }
}

/**
 * The tracks a treatment may name (`track`), one line each after a header: id | title - artist | bpm (a loose grid
 * said) | vocals or instrumental | length | its form (formLine) | tags; then this week's audio trends (trendTracks), and
 * the brand's taste first when it names one. Excluded tracks, the `recent` ones (but the brand's own go-to tracks) and those the brand avoids are left out:
 * the chooser would not play them. "" for an empty library.
 */
// (the catalog read through the exports, so a test's stub of it holds here too)
function trackMenu({ tracks = module.exports.catalog(), recent = recentTracks(), mode = trendingMode(), trends = trendTracks({ mode }), k = taste() } = {}) {
  const lines = tracks
    .filter((t) => !t.exclude && (!recent.includes(t.id) || goTo(t, k)) && (mode !== "none" || !t.instagram) && !avoided(t, k))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((t) => [t.id, `${t.title}${t.artist ? ` - ${t.artist}` : ""}`, `${Math.round(t.bpm)} bpm${loose(t) ? " (loose grid: cut on words and motion)" : ""}`, t.vocals ? "vocals" : "instrumental", Number.isFinite(t.duration) ? `${Math.round(t.duration)} s` : "-", formLine(t), (t.tags || []).join(" ")].join(" | "));
  const live = trends.map((t) => `${t.id} | "${t.name}" (a live audio trend this week: made and measured when picked) | - | - | - | - | trending${t.what ? `: ${t.what.slice(0, 120)}` : ""}`);
  if (!lines.length && !live.length) return "";
  const likes = [k.likes.length && `likes ${k.likes.join(", ")}`, k.bpm && `${k.bpm[0]}-${k.bpm[1]} bpm`, k.avoid.length && `never ${k.avoid.join(", ")} (left out)`].filter(Boolean);
  return [...(likes.length ? [`THE BRAND'S MUSIC TASTE: ${likes.join("; ")}.`] : []), "id | track | bpm | vocals | length | form: sections (s into the track: low, mid or full; drop; break); ends (where its music lets go); its quietest bar per 4 bars, 0 quiet .. 9 loud | tags", ...lines, ...live].join("\n");
}

// A narrated payoff's hit lands this far before its first word: in the breath before it, ahead of the mix's duck (which
// starts 0.12 s before a word, mix.js) and of the effects' softening under the voice (0.05 s, sfx.js), so the hit and
// the music under it play at full level and the word rides the hit's decay.
const HIT_LEAD = 0.15;

/**
 * The line a reel pays off on, in film seconds: {line (1-based), hit, start, end}. A storyboard settled for its film
 * carries it on that line's scene (`payoff`: markPayoff). Else it is planned here: the line of the treatment's last
 * reveal step (treatment.shows), else its close (the last line), in its spoken window (`voice.scenes`; a line with no
 * words takes the next spoken one's); an unnarrated film's (sb.narrated false) is the line marked "rewind" (the
 * transition worth rewinding), else its last, in the bars it runs from 0 at sb.bpm. `hit` is where it lands (HIT_LEAD
 * before its first word, or on its first downbeat), `end` where its picture stands complete (its last word said, or its
 * last beat). null for a narrated film without its take, or no lines.
 */
function payoffOf(sb, voice = null) {
  const scenes = Array.isArray(sb?.scenes) ? sb.scenes : [];
  // (a payoff settled by markPayoff carries its hit; one edited by hand without it is worked out again)
  const at = scenes.findIndex((s) => Number.isFinite(s?.payoff?.hit));
  if (at >= 0) return { line: at + 1, ...scenes[at].payoff };
  if (!scenes.length) return null;
  const script = Array.isArray(sb.treatment?.script) ? sb.treatment.script : [];
  if (sb.narrated === false) {
    const marked = script.findIndex((l) => l?.mark === "rewind");
    const i = marked >= 0 && marked < scenes.length ? marked : scenes.length - 1;
    const beat = 60 / (Number(sb.bpm) || 120);
    const start = scenes.slice(0, i).reduce((a, s) => a + (Number(s?.beats) || 0), 0) * beat;
    const end = start + Math.max(1, (Number(scenes[i]?.beats) || 0) - 1) * beat;
    return { line: i + 1, hit: start, start, end };
  }
  const spoken = Array.isArray(voice?.scenes) ? voice.scenes : [];
  if (!spoken.length) return null;
  const steps = (Array.isArray(sb.treatment?.shows) ? sb.treatment.shows : []).filter((s) => Number.isInteger(s?.line) && s.line >= 1 && s.line <= scenes.length);
  const line = steps.length ? steps[steps.length - 1].line : scenes.length;
  const w = spoken.find((s) => s.scene >= line) || spoken[spoken.length - 1];
  return { line: w.scene, hit: Math.max(0, Math.round((w.start - HIT_LEAD) * 1000) / 1000), start: w.start, end: w.end };
}

/** The storyboard with its payoff (payoffOf) settled on its line's scene, {hit, start, end}: the mix, its sound read and the judges read it there. */
function markPayoff(sb, voice = null) {
  const p = payoffOf(sb, voice);
  if (!p) return sb;
  const { line, ...payoff } = p;
  return { ...sb, scenes: sb.scenes.map((s, i) => (i + 1 === line ? { ...s, payoff } : s)) };
}

/**
 * Which part of the track plays under a film of `seconds`, its biggest drop on `climaxAt` (the payoff's hit:
 * payoffOf); of the drops that can, the one whose sections turn nearest the film's act turns (`turns`, film seconds:
 * turnsOf). Returns everything the agent needs to cut on the music, in FILM time: {start, seconds, bpm, beats, bars,
 * dropAt, hit (climaxAt, where the payoff lands), energy, loose (a weak beat grid: cut on words and motion, never on its
 * beats), sections (the track's form over the film: {t, kind, drop?, break?}), ending (where its music would let go,
 * unedited)}.
 */
function planWindow(track, { seconds, climaxAt, turns = [] }) {
  const dur = track.duration;
  const maxStart = Math.max(0, dur - seconds - 0.5);
  let start = null;
  let dropAt = null;
  // The drop that can land on the climax with the most act turns on its section lines, then the biggest.
  const half = 120 / (track.bpm || 120);
  const onTurns = (d) => turns.filter((u) => (track.sections || []).some((x) => x.t > 0 && Math.abs(x.t - (d.t - climaxAt) - u) <= half)).length;
  const fits = realDrops(track).filter((d) => d.t - climaxAt >= 0 && d.t - climaxAt <= maxStart).sort((a, b) => onTurns(b) - onTurns(a) || b.rise - a.rise);
  if (fits.length) {
    start = fits[0].t - climaxAt;
    dropAt = climaxAt;
  } else {
    // Otherwise the loudest stretch that does not open on silence.
    const e = track.energy || [];
    const floor = (track.refDb ?? -20) - 12;
    let best = -Infinity;
    for (let s = 0; s <= Math.floor(maxStart); s++) {
      if ((e[s] ?? -90) < floor) continue;
      let sum = 0;
      for (let i = s; i < Math.min(e.length, s + seconds); i++) sum += e[i];
      if (sum > best) { best = sum; start = s; }
    }
    if (start === null) start = 0;
    const d = realDrops(track).find((x) => x.t > start + 2 && x.t < start + seconds - 2);
    if (d) dropAt = d.t - start;
  }

  // Re-fit the grid on this stretch (tempo drifts in played music) and find its downbeats: an Instagram track's from
  // its measured beat map (its recording is never read).
  let bpm = track.bpm || 120;
  let phase = 0;
  if (track.beatMap) ({ bpm, phase } = mapGrid(track.beatMap, start, seconds, bpm));
  else {
    try {
      const from = Math.max(0, start - 1);
      const x = decode(track.file, { start: from, seconds: seconds + 3 });
      let kick = null;
      try { kick = decodePcm(track.file, { start: from, seconds: seconds + 3, sr: SR, filter: KICK_FILTER }); } catch { /* the grid as fitted */ }
      ({ bpm, phase } = gridOf(x, kick, { from, bpm }));
    } catch { /* keep the catalog grid */ }
  }
  const beat = 60 / bpm;
  const bar = beat * 4;
  if (fits.length) {
    // The drop on its bar line, met by the payoff's hit: the hit lands on the drop itself, never in the breakdown before
    // it (a drop on the next downbeat was up to a bar late, the hit in its silence). The music may come in mid-bar.
    const drop = phase + Math.round((fits[0].t - phase) / bar) * bar;
    if (drop - climaxAt >= 0 && drop - climaxAt <= maxStart) start = drop - climaxAt;
  } else {
    // Any other window starts on its nearest downbeat (moving a drop inside it under half a bar).
    let snapped = phase + Math.round((start - phase) / bar) * bar;
    if (snapped < 0) snapped += bar;
    if (snapped > maxStart) snapped -= bar;
    if (snapped >= 0 && snapped <= maxStart) {
      if (dropAt !== null) dropAt += start - snapped;
      start = snapped;
    }
  }
  const beats = [];
  for (let t = phase + Math.ceil((start - phase) / beat - 1e-6) * beat - start; t < seconds; t += beat) if (t >= 0) beats.push(Math.round(t * 1000) / 1000);
  // (the track's own downbeats, counted from its grid: the film need not start on one)
  const bars = beats.filter((t) => ((Math.round((t + start - phase) / beat) % 4) + 4) % 4 === 0);
  // Drops are found at 1 s resolution and real drops sit on a bar line: put it on the nearest one.
  if (dropAt !== null && bars.length) dropAt = bars.reduce((best, b) => (Math.abs(b - dropAt) < Math.abs(best - dropAt) ? b : best), bars[0]);
  if (dropAt !== null && (dropAt < 1 || dropAt > seconds - 0.5)) dropAt = null;
  // Energy over the film, 0-9 per second, for building intensity with the music.
  const e = (track.energy || []).slice(Math.floor(start), Math.floor(start) + Math.ceil(seconds));
  const lo = Math.min(...e, track.refDb - 30);
  const hi = Math.max(...e, track.refDb);
  const energy = e.map((v) => Math.max(0, Math.min(9, Math.round(((v - lo) / Math.max(1, hi - lo)) * 9)))).join("");
  const r3 = (v) => Math.round(v * 1000) / 1000;
  // (a section line on the film's nearest downbeat, unless the grid is loose)
  const onBar = (t) => (loose(track) || !bars.length ? t : bars.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), bars[0]));
  const breaks = new Set(track.breaks || []);
  const all = track.sections || [];
  const sections = all.filter((x, i) => x.t < start + seconds && (all[i + 1]?.t ?? Infinity) > start)
    .map((x) => ({ t: x.t <= start ? 0 : r3(onBar(x.t - start)), kind: x.kind, ...(x.drop ? { drop: true } : {}), ...(breaks.has(x.t) && x.t > start ? { break: true } : {}) }))
    // (a section that turns within a bar of the one before, the window's first among them, takes its place)
    .filter((x, i, a) => !(a[i + 1] && a[i + 1].t - x.t < bar));
  return {
    start: Math.round(start * 1000) / 1000,
    seconds,
    bpm: Math.round(bpm * 100) / 100,
    beats,
    bars,
    dropAt: dropAt === null ? null : Math.round(dropAt * 1000) / 1000,
    hit: Math.round(climaxAt * 1000) / 1000,
    energy,
    loose: loose(track),
    sections,
    ending: Number.isFinite(track.ending) ? r3(track.ending - start) : null,
  };
}

/** The beat grid of `track` round its second `t`: { bpm, phase (one of its downbeats, track s) } from its beat map, else fitted on the 12 s round it; null when it cannot be read. */
function gridNear(track, t) {
  if (track.beatMap?.bars?.length) return mapGrid(track.beatMap, t, 0, track.bpm || 120);
  try {
    const from = Math.max(0, t - 6);
    const x = decode(track.file, { start: from, seconds: 12 });
    let kick = null;
    try { kick = decodePcm(track.file, { start: from, seconds: 12, sr: SR, filter: KICK_FILTER }); } catch { /* the grid as fitted */ }
    return gridOf(x, kick, { from, bpm: track.bpm || 120 });
  } catch { return null; }
}

/** The downbeat of `track` nearest its second `t`: its beat map's, else gridNear's (t when it cannot be read). */
function downbeatNear(track, t) {
  if (track.beatMap?.bars?.length) return track.beatMap.bars.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), track.beatMap.bars[0]);
  const g = gridNear(track, t);
  if (!g) return t;
  const bar = 240 / g.bpm;
  return g.phase + Math.round((t - g.phase) / bar) * bar;
}

// The bars of the track's run-in before its ending lands on the lockup, at most.
const ENDING_BARS = 2;

/**
 * The music edits planned for a film, on `plan` (planWindow's, of `track`), in film seconds, the kinds the mix
 * plays (mix.js soundEdits): a drop-out of half a beat (0.15-0.5 s) that comes back on the downbeat nearest each act turn
 * (`turns`: turnsOf), never on the payoff (its hush is the mix's) or the close; and at the lockup (`close`: closeAt) a
 * hard stop when the brand has a sonic logo to land there (`sonic`), else a switch on a downbeat up to ENDING_BARS before
 * it to the bars before the track's own ending, so the music's last hit lands on the lockup (its drop stays on the
 * payoff). A loose grid (plan.loose) places them on the words themselves. [{t, edit, seconds?, to?, why}].
 */
function planEdits(track, plan, { turns = [], close = null, sonic = false } = {}) {
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const beat = 60 / (plan.bpm || 120), bar = 4 * beat;
  const near = (t) => (plan.loose || !plan.bars?.length ? t : plan.bars.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), plan.bars[0]));
  const hit = Number.isFinite(plan.hit) ? plan.hit : null;
  const lockup = Number.isFinite(close) && close > 2 && close < plan.seconds ? near(close) : null;
  const edits = [];
  for (const u of turns) {
    const t = near(u);
    if (t < 1.5 || (hit !== null && Math.abs(t - hit) < bar) || (lockup !== null && t > lockup - bar) || edits.some((e) => Math.abs(e.t - t) < bar)) continue;
    edits.push({ t: r3(t), edit: "drop", seconds: r3(Math.max(0.15, Math.min(0.5, beat / 2))), why: "an act turn" });
  }
  if (lockup !== null && sonic) edits.push({ t: r3(lockup), edit: "out", why: "the lockup: the brand's sonic logo lands alone" });
  else if (lockup !== null && Number.isFinite(track.ending)) {
    // (the run-in starts after the payoff's hit, so the drop still lands on it)
    const from = lockup - ENDING_BARS * bar - 1e-3;
    const ts = [...(plan.loose ? [] : plan.bars || []), lockup].filter((b) => b >= from && b <= lockup && (hit === null || b >= hit + beat)).sort((a, b) => a - b)[0] ?? lockup;
    const to = downbeatNear(track, track.ending) - (lockup - ts);
    if (to >= 0 && Math.abs(to - (plan.start + ts)) > beat) edits.push({ t: r3(ts), edit: "switch", to: r3(to), why: "the track's own ending lands on the lockup" });
  }
  return edits.sort((a, b) => a.t - b.t);
}

/** Script line `line`'s start in film seconds: its first spoken word (`voice.scenes`; a silent line the next spoken one's), an unnarrated film's first downbeat of its bars; null when unknown. */
function lineStart(sb, voice, line) {
  const scenes = Array.isArray(sb?.scenes) ? sb.scenes : [];
  if (!(line >= 1 && line <= scenes.length)) return null;
  if (sb.narrated === false) return (scenes.slice(0, line - 1).reduce((a, s) => a + (Number(s?.beats) || 0), 0) * 60) / (Number(sb.bpm) || 120);
  const w = (Array.isArray(voice?.scenes) ? voice.scenes : []).find((s) => s.scene >= line);
  return w ? w.start : null;
}

/** The film's act turns, in film seconds: each script line that plays a new story beat (treatment.script[].beat), at its start (lineStart). */
function turnsOf(sb, voice) {
  const script = Array.isArray(sb?.treatment?.script) ? sb.treatment.script : [];
  return script.map((l, i) => (i && Number.isInteger(l?.beat) && Number.isInteger(script[i - 1]?.beat) && l.beat !== script[i - 1].beat ? lineStart(sb, voice, i + 1) : null)).filter(Number.isFinite);
}

/** Where the film's lockup lands: its close line's start (a form that ends on a card of its own: captions.closeOf), else null. */
const closeAt = (sb, voice) => { const n = require("./captions").closeOf(sb); return n ? lineStart(sb, voice, n) : null; };

/**
 * The brand's sonic logo (channel.brand.sonic) as the mix lays it: {file, at: the lockup (closeAt)}; null when the
 * brand has none, its file is not in brand/, or the film has no lockup.
 */
function sonicOf(sb, voice, rel = config.channel?.brand?.sonic) {
  const file = typeof rel === "string" && rel ? require("./brand").fileOf(rel) : null;
  const at = file && fs.existsSync(file) ? closeAt(sb, voice) : null;
  return Number.isFinite(at) ? { file, at } : null;
}

/**
 * A trending track's catalog entry, measured from its recording (scanFiles' `t` in `dir`): its analysis, its beat map
 * and `instagram: true`. `prev`: the entry it replaces, whose hand-set fields stay.
 */
function measure(t, dir, prev = null) {
  const a = analyzeTrack(t, dir);
  const beatMap = beatMapOf(path.join(dir, t.rel), a);
  const entry = { ...t, ...a, ...formOf({ ...a, beatMap }), vocals: guessVocals(t), beatMap, instagram: true };
  for (const k of MANUAL) if (prev && prev[k] !== undefined) entry[k] = prev[k];
  return entry;
}

// A track of the film's own (a WAV or MP3 the director took into its workspace: `music pick file:<path>`), kept in the job.
const OWN = "own-music.json";

/**
 * The workspace file `file` as the film's track ("file:<name>"), copied into the job `dir` and measured as a trending track
 * is (tempo, energy, drops, form, beat map); with no `file`, the one the job holds; null when there is none.
 */
function ownTrack(file, dir) {
  if (!file) {
    try { const e = JSON.parse(fs.readFileSync(path.join(dir, OWN), "utf8")); return fs.existsSync(path.join(dir, e.rel)) ? { ...e, file: path.join(dir, e.rel) } : null; } catch { return null; }
  }
  const rel = `own-music${path.extname(file).toLowerCase()}`;
  fs.copyFileSync(file, path.join(dir, rel));
  const name = path.basename(file);
  const e = { ...measure({ id: `file:${name}`, rel, mood: "own", title: name, artist: "" }, dir), instagram: false, own: true };
  writeJsonAtomic(path.join(dir, OWN), e, { space: 1, newline: true });
  return { ...e, file: path.join(dir, rel) };
}

/** The files of library/music git tracks, as paths under it ([] outside a git checkout). */
function trackedMusic() {
  const r = require("child_process").spawnSync("git", ["ls-files", "-z", "--", "library/music"], { cwd: require("./util/paths").FACTORY_ROOT, encoding: "utf8", timeout: 30000, windowsHide: true });
  return r.status === 0 ? r.stdout.split("\0").filter(Boolean).map((f) => f.replace(/^library\/music\//, "")) : [];
}

/**
 * The release guard's question (scripts/release-check.js): every commercial recording the product would hand out, as
 * lines ([] when there is none). A trending track's recording committed to library/music (a recording is made on each
 * machine by its recipe, never shipped), and a music file store.json lists that release.json does not let ship, are each one.
 */
function commercialInLibrary({ file = CATALOG, files = store.manifest(), tracked = trackedMusic } = {}) {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, "utf8")).tracks || {}; } catch { /* none */ }
  const trending = new Set(Object.values(saved).filter((e) => e?.instagram && e.rel).map((e) => e.rel));
  return [
    ...tracked().filter((rel) => trending.has(rel)).map((rel) => `library/music/${rel}: a trending track's recording is committed`),
    ...Object.keys(files).filter((k) => k.startsWith("music/") && !store.shippable(k)).map((k) => `library/store.json: ${k} is a recording release.json does not let ship`),
  ];
}

module.exports = { gridNear, analyzeTrack, formOf, trendingMode, asFile, catalog, taste, chooseTrack, recentTracks, trackMenu, trendTracks, makeTrend, madeTrend, ownTrack, planWindow, planEdits, lineStart, turnsOf, closeAt, sonicOf, payoffOf, markPayoff, scanFiles, onTheKick, measure, beatMapOf, commercialInLibrary };
