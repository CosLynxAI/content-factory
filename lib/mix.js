/**
 * The reel's picture as lib/sound.js finishes a Build film, and the film's sound edits as the sound checks read them:
 *  - the picture (pictureGraph): the film in the channel's frame (lib/frame.js) with its caption layers, in its one lossy
 *    encode; the voice's
 *    compressor (VOICE_COMP) and the reel file's AI tag (AI_MARK) lib/sound.js sets;
 *  - the sound edits (soundEdits, changesOf: lib/sfx.js editsOf): the film's silences, its cues' holes and the music's
 *    edit list read as the cuts they ask for.
 */
const fs = require("fs");
const path = require("path");
const { logger } = require("./util/log");
const { ffmpeg } = require("./util/media");
const { frameOf } = require("./frame");
const config = require("../config");

// The reel's frame (its job's: lib/frame.js jobFrame), read when a reel is mixed: the picture fitted into it.
const fitTo = (F) => `scale=${F.w}:${F.h}:force_original_aspect_ratio=decrease,pad=${F.w}:${F.h}:(ow-iw)/2:(oh-ih)/2,setsar=1`;

// The reel's picture is tagged BT.709 limited in its filter chain: the `-color_*` output flags do not reach the stream, and
// a chain that ends untagged is read as BT.601 by the next ffmpeg and as nothing by a phone.
// The reel's one lossy encode: CRF 18 capped at 8 Mbit/s (Instagram re-encodes to 4-6 anyway, and the upload must survive a
// slow line), aq-mode 3 so dark gradients do not band, a slow preset, level 4.1 (1080p at 30 fps; a higher level is what
// Windows' player and some phones refuse). The finish read's calibration encodes with the same.
const PICTURE_ENCODE = ["-c:v", "libx264", "-crf", "18", "-maxrate", "8M", "-bufsize", "16M", "-preset", "slow", "-profile:v", "high", "-level", "4.1", "-x264-params", "aq-mode=3:aq-strength=0.9", "-pix_fmt", "yuv420p", "-r", "30", "-an"];
const TAG709 = "scale=out_color_matrix=bt709:out_range=tv,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709";

/**
 * The filter graph of the reel's picture, the one lossy encode of the reel: the engine's film (input 0, held on its
 * last frame `hold` s when the voice is longer), the caption layers laid over it (`set`, lib/captions.js burn: each layer's
 * transparent frames averaged `shutter` at a time into the film's 30 fps, so a moving word leaves its blur; the words behind
 * the subject under the subject's own pixels from the film, a "blend" page as the film's negative under its letters), the
 * BT.709 tags. Returns { inputs (after the film's -i), graph, out (the label) }.
 */
function pictureGraph({ hold = 0, set = null, F = frameOf() }) {
  const inputs = [], g = [];
  let cur = "0:v", k = 0;
  const label = () => `v${++k}`;
  const step = (chain) => { const o = label(); g.push(`[${cur}]${chain}[${o}]`); cur = o; };
  const put = (l, opts = "") => { const o = label(); g.push(`[${cur}]${l}overlay=format=yuv444:eof_action=pass${opts}[${o}]`); cur = o; };
  const split = (n) => { const out = Array.from({ length: n }, label); g.push(`[${cur}]split=${n}${out.map((x) => `[${x}]`).join("")}`); return out; };
  const add = (args) => { inputs.push(...args); return inputs.filter((a) => a === "-i").length; };
  step(`${hold > 0 ? `tpad=stop_mode=clone:stop_duration=${hold.toFixed(3)},` : ""}${fitTo(F)}`);
  if (set?.layers?.length) {
    // (premultiplied before the average, so a word moving in leaves a soft edge, never a dark fringe)
    const layer = (name) => {
      const i = add(["-i", path.join(set.dir, `${name}.mov`)]);
      g.push(`[${i}:v]format=gbrap,premultiply=inplace=1,tmix=frames=${set.shutter},unpremultiply=inplace=1,fps=30,scale=out_color_matrix=bt709:out_range=tv,format=yuva444p[L${name}]`);
      return `[L${name}]`;
    };
    step("format=yuv444p");
    const persons = set.persons || [];
    const [base, ...own] = split(1 + persons.length);
    cur = base;
    if (set.layers.includes("blend")) {
      const [a, b] = split(2);
      g.push(`[${b}]lutyuv=y='251-val':u='256-val':v='256-val'[inv];${layer("blend")}alphaextract[bm];[inv][bm]alphamerge[neg]`);
      cur = a;
      put("[neg]");
    }
    if (set.layers.includes("under")) put(layer("under"));
    persons.forEach((p, i) => {
      const m = add(["-c:v", "libvpx-vp9", "-i", p.file]), from = p.from.toFixed(3), to = p.to.toFixed(3);
      g.push(`[${own[i]}]trim=start=${from}:end=${to},setpts=PTS-STARTPTS[s${i}];[${m}:v]alphaextract[a${i}];[s${i}][a${i}]alphamerge,setpts=PTS+${from}/TB[p${i}]`);
      put(`[p${i}]`, `:enable='between(t,${from},${to})'`);
    });
    if (set.layers.includes("front")) put(layer("front"));
  }
  step(TAG709);
  return { inputs, graph: g.join(";"), out: cur };
}

// The film's sound edits, each a cut a human editor makes, never a rule. cues.json's "silence": {from, to} or a list of
// them: the same fall for the music and the effects, under a line that says the sound stops, the bed back on its end,
// SILENCE_S long, past the first half second, inside the film, at most MAX_SILENCES. The music's edit list (the one planned with
// the track: music.planEdits) cuts the track: "drop" (with "seconds", DROP_MIN or more,
// any length inside the film, 0.3 when not given) takes the music out before t and brings it back on t, the voice and the
// effects playing on; "in" holds it silent until t, then it comes in
// hard; "out" stops it hard at t; "switch" (with "to", a second of the track, and "track", a catalog id: another track
// from t, levelled to the film's bed by its own loudness; "xf", the crossfade's seconds, EDGE to XF_MAX) plays the track from "to" on t: another section; "stutter" (with "n" STUTTER_N, "step" STUTTER_S) plays the n
// steps before t as the first one repeated; "strip" (with "to", a film second, and "keep", some of the main track's Demucs
// stems) plays only those stems from t to "to". A
// silence or a stutter that overlaps the payoff's hush or an earlier one gives way. A cue's "hole" (sfx cue: seconds
// before its t) is the same fall for the music and the effects, HOLE_S long, never the voice: the valley the next hit
// lands out of (the reference reel's hits come out of holes of 0.2 s to 1.2 s; its loudness range is 8 LU against 3-4
// for a bed that holds one level).
const SILENCE_S = [0.4, 3], MAX_SILENCES = 3, DROP_MIN = 0.15, HOLE_S = [0.1, 1.2], EDGE = 0.01, MAX_EDITS = 12, XF_MAX = 4;
const STUTTER_N = [2, 8], STUTTER_S = [0.05, 0.5], STEMS = ["drums", "bass", "other", "vocals"];
// A "bed" edit moves the music's level over a stretch by this many dB at most either way (an act lifted, a line held lower).
const BED_DB = 18, BED_XF = 0.25;

/**
 * The film's sound edits from its `cues` (film seconds: its silences, and its sfx cues' holes) and the music's edit list
 * `music`, as the mix plays them: { silences: [[from, to]], holes: [[from, to]], drops: [[from, to]], enter (s, or null),
 * stop (s, or null), switches: [{t, to, track?, xf?}], stutters: [{t, n, step}], strips: [{t, to, keep}], beds }; null when it asks
 * for none that holds.
 */
function soundEdits(cues, seconds, music = []) {
  const spans = [];
  const free = (a, b) => spans.every(([x, y]) => b <= x || a >= y);
  for (const s of [].concat(cues?.silence || []).slice(0, MAX_SILENCES)) {
    const from = Number(s?.from), to = Number(s?.to);
    if (Number.isFinite(from) && Number.isFinite(to) && from >= 0.5 && to <= seconds - 0.3 && to - from >= SILENCE_S[0] && to - from <= SILENCE_S[1] && free(from, to)) spans.push([from, to]);
  }
  const silences = [...spans];
  const drops = [], switches = [], stutters = [], strips = [], beds = [], holes = [];
  let enter = null, stop = null;
  // (the mixer never plays past MAX_EDITS: say so loudly when a plan asks for more)
  if ((Array.isArray(music) ? music.length : 0) > MAX_EDITS) logger.warn(`Factory: the music edit list holds ${(music || []).length} edits; the mix plays the first ${MAX_EDITS}.`);
  if ((Array.isArray(cues?.sfx) ? cues.sfx.filter((c) => c?.hole).length : 0) > MAX_EDITS) logger.warn(`Factory: ${cues.sfx.filter((c) => c?.hole).length} sfx cues ask for a pre-hit hole; the mix plays the first ${MAX_EDITS}.`);
  if ([].concat(cues?.silence || []).length > MAX_SILENCES) logger.warn(`Factory: ${[].concat(cues?.silence || []).length} silence spans are planned; the mix hushes the first ${MAX_SILENCES}.`);
  for (const e of (Array.isArray(music) ? music : []).slice(0, MAX_EDITS)) {
    const t = Number(e?.t);
    // (a bed may start on the first frame: an act held from the open)
    if (!Number.isFinite(t) || t < 0 || (t === 0 && e.edit !== "bed") || t > seconds) continue;
    if (e.edit === "drop") {
      // (a drop is the music's alone: the silences, holes and stutters may sit inside it, only drops never overlap)
      const len = Math.max(DROP_MIN, Number(e.seconds) || 0.3);
      if (t - len >= 0.5 && drops.every(([a, b]) => t <= a || t - len >= b)) drops.push([t - len, t]);
    } else if (e.edit === "in" && enter === null && t <= seconds - 1) enter = t;
    else if (e.edit === "out" && stop === null && t >= 1) stop = t;
    else if (e.edit === "switch" && Number.isFinite(Number(e.to)) && Number(e.to) >= 0 && t >= 1 && t <= seconds - 1 && switches.every((s) => Math.abs(s.t - t) >= 1)) {
      const xf = e.xf != null && Number.isFinite(Number(e.xf)) ? Math.max(EDGE, Math.min(XF_MAX, Number(e.xf))) : null;
      switches.push({ t, to: Number(e.to), ...(typeof e.track === "string" && e.track.trim() ? { track: e.track.trim() } : {}), ...(xf !== null ? { xf } : {}) });
    }
    else if (e.edit === "stutter") {
      const n = Math.round(Number(e.n) || 4), step = Number(e.step) || 0.125;
      if (n >= STUTTER_N[0] && n <= STUTTER_N[1] && step >= STUTTER_S[0] && step <= STUTTER_S[1] && t - n * step >= 0.5 && free(t - n * step, t)) { stutters.push({ t, n, step }); spans.push([t - n * step, t]); }
    } else if (e.edit === "strip") {
      const to = Math.min(seconds, Number(e.to));
      const keep = [...new Set(Array.isArray(e.keep) ? e.keep : [])].filter((k) => STEMS.includes(k));
      if (to - t >= 0.25 && keep.length && keep.length < STEMS.length && strips.every((s) => to <= s.t || t >= s.to)) strips.push({ t, to, keep });
    } else if (e.edit === "bed") {
      const to = Math.min(seconds, Number(e.to)), db = Math.max(-BED_DB, Math.min(BED_DB, Number(e.db)));
      if (to - t >= 2 * BED_XF && db && beds.every((b) => to <= b.t || t >= b.to)) beds.push({ t, to, db });
    }
  }
  // (the holes last: a cue's valley never takes the place of a music edit)
  for (const e of (Array.isArray(cues?.sfx) ? cues.sfx : []).filter((c) => c?.hole).slice(0, MAX_EDITS)) {
    const t = Number(e?.t), len = Number(e?.hole);
    if (len >= HOLE_S[0] && len <= HOLE_S[1] && t - len >= 0.5 && t <= seconds && free(t - len, t)) { holes.push([t - len, t]); spans.push([t - len, t]); }
  }
  if (enter !== null && stop !== null && stop <= enter) stop = null;
  switches.sort((a, b) => a.t - b.t);
  const any = silences.length || holes.length || drops.length || enter !== null || stop !== null || switches.length || stutters.length || strips.length || beds.length;
  return any ? { silences, holes, drops, enter, stop, switches, stutters, strips, beds } : null;
}

/**
 * How many of `edits` (soundEdits) change the music's section: a switch, a level move, a stem strip, a hard entry or stop,
 * a drop-out of a second or more. A short drop, a silence or a hole is a breath in the same bed, never a change.
 */
const changesOf = (e) => (e ? e.switches.length + e.beds.length + e.strips.length + (e.enter !== null) + (e.stop !== null) + e.drops.filter(([a, b]) => b - a >= 1).length : 0);

// ---- the mix --------------------------------------------------------------------------------

// What the reel file says made it (its "comment" tag).
const AI_MARK = "AI-generated: made with Content Factory (an AI-written script and film, and where it is narrated, a synthetic voice)";
// The voice's compressor: gentle, so the read keeps its syllable spread (gold 4.3-6.3 dB; 2.5:1 from -21 dB flattened it to 3.9,
// owner/rework-2026-11-30/craft/sound-from-gold.md).
const VOICE_COMP = "acompressor=threshold=0.15:ratio=1.5:attack=10:release=150:makeup=1";
module.exports = { AI_MARK, VOICE_COMP, pictureGraph, PICTURE_ENCODE, soundEdits, changesOf };
