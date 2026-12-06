/**
 * The maintainer's gold naming (not used by a run: run.js --shelf-naming): what
 * only making the shelf's gold needs, beside the measure every copy keeps (lib/breakdown.js measure, lib/watch.js).
 *
 *  - name(): a gold film's breakdown named, free: its sound heard here (lib/hearing.js: Demucs stems, every onset to the
 *    ms, CLAP's word on each hit), then Claude reads each moment's frames and sound strip beside its measured line and
 *    names what numbers cannot (the technique and how it is built, its styles, what each sound is); carryNames() moves the
 *    names of an older measure onto a fresh one by time;
 *  - measureSound(): a gold film's sound read once from its Demucs stems (lib/soundRead.js), its sound.json beside its study;
 *  - makeBreakdowns(): every gold film's sound read and breakdown made and named (node run.js --shelf-sheets); dailyNaming() / namingDue(): the studio's once-a-day round (node run.js --shelf-naming);
 *  - spawnNaming(): that round started by the studio in its own hidden process.
 *
 * A copy gets each gold film's breakdown from the repo (library/videos/<slug>/breakdown.json). run.js and the studio
 * reach this file through lib/util/paths.js ownerScript, which says so where it is not.
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const library = require("../lib/library");
const shelf = require("../lib/shelf");
const { ffmpeg } = require("../lib/util/media");
const { STATE_DIR, FACTORY_ROOT } = require("../lib/util/paths");
const { logger } = require("../lib/util/log");

// the order gold films are named in: what the factory's next jobs show first (an
// app's UI, a SaaS demo, a cursor, a screen), then products and launches, then type in motion, then the rest; matched in
// each film's tags and title (meta.json), never by slug
const NAME_FIRST = [/\b(ui|app|apps|saas|demo|cursor|screen|interface|click|prompt|phone|wallet)\b/i, /\b(product|launch)\b/i, /\b(type|kinetic|lettering|captions?|words?|serif|typography)\b/i];
const videosDir = () => path.join(library.LIB, "videos");

// ---------------------------------------------------------------- hearing: the names numbers cannot give

// a call names at most this many moments (each shown as two images: its frames and its sound strip)
const NAME_MOMENTS = 8;
// a moment is shown from this much before it to this much after it (s), at most GRID frames (every frame at its own rate
// while they fit), in a grid GRID_COLS frames a row
const NAME_PAD = 0.15, GRID = 36, GRID_COLS = 6, GRID_W = 240;
// a named sound must sit this near a measured one (s), else it is dropped
const NAMED_NEAR = 0.08;
// a stem's hit off the voice that CLAP names as a designed effect, with no measured onset within NAMED_NEAR, joins its moment's sounds
const STEM_HITS = 6;
// who names: Claude reading the strips, CLAP the sounds (one definition, lib/hearing.js)
const { NAMER } = require("../lib/hearing");

const STYLES = "kinetic type (per letter, word or line: write-on, scale pop, slide, mask, typewriter), mask or wipe reveal, morph or shape tween, stop-motion boil, on twos or threes, paper or photo collage, parallax depth, liquid or organic motion, glitch, chromatic split, match cut, spin or whip through a cut, stagger, spring overshoot, squash and stretch, motion blur or smear, secondary motion or follow-through, camera shake, light sweep or flash, texture (grain, halftone, paper, film burn, halation)";

/** One moment as a line for its namer: its id, times, what was measured. */
function momentLine(m) {
  const mv = m.motion.map((x) => `${x.part} ${x.kind}${x.part === "subject" ? "" : ` ${x.ease}`} ${x.frames}f${x.factor ? ` x${x.factor}/f` : ""}${x.overshoot ? ` overshoot ${x.overshoot}%` : ""}${x.carried ? ` carried across the cut at ${x.carried.across_cut}` : ""}`).join("; ");
  const tr = Object.entries(m.traits || {}).filter(([k]) => k !== "styles").map(([k, v]) => (v === true ? k : `${k} ${v}`)).join(", ");
  const snd = (m.sound || []).map((s) => `${s.t} (${s.kind ? `${s.kind}: ` : ""}${s.measured})`).join("; ");
  return `${m.id} ${m.at[0]}-${m.at[1]} s, ${m.kind}${m.filmed ? ", filmed" : ""}, at [${m.box.join(", ")}] of the frame${mv ? `; moves: ${mv}` : ""}${tr ? `; traits: ${tr}` : ""}${m.stagger ? `; stagger ${m.stagger.join(", ")} s` : ""}${snd ? `; sounds at: ${snd}` : ""}`;
}

/** The prompt for one call: its moments with their images' numbers, the techniques' ids. */
function namePrompt(moments, techniques) {
  return `You study a short-form reel moment by moment, as a motion designer and a sound designer would. For each moment below you get two images, numbered as MOMENTS says:
- its FRAMES: every frame of the moment (from ${NAME_PAD} s before it to ${NAME_PAD} s after) at the film's own rate, ${GRID_COLS} a row, left to right and top to bottom (a long moment shows every 2nd or 3rd frame: its line says which seconds it covers);
- its SOUND STRIP: the same seconds left to right: a row of its frames, its spectrogram (low frequencies at the bottom) and its waveform, each sound onset a line across all three, coloured by the stem Demucs split it into: red drums, blue bass, green other (most designed effects land here), grey vocals (the voice).

A measuring tool measured every moment from the pixels and the sound: its line has its times, how each part moved (per-frame motion fitted to a named ease, how fast it speeds up, overshoot), the traits the pixels show, and every sound onset on it to the ms with its stem and what CLAP (an audio classifier) hears there. Those times and numbers are right: never change one. Name what numbers cannot, for each moment by its id. Be brief: code reads the answer.
- family: the technique family, in at most 10 plain words (a whip-spin through a hard cut; per-word kinetic type popping in; a card bursting out of a phone and snapping into a slot; a cut-out collage swap).
- technique: the ids of TECHNIQUES this moment performs; a move none of them is: "new: <a short name>".
- construction: how it is built. layers: front to back, at most 4, each "what (drawn | type | UI capture | footage | photo cut-out | 3D render | texture)"; masks: what is masked or revealed and how ("" for none); drawn and captured: which parts are drawn in code or by hand and which are real captured material; transition: how its cut or transition is made ("" for none).
- styles: the animation styles you see in it, from: ${STYLES}; or any other. Only what the frames show. A move whose part is "subject" (or a moment marked filmed) is a filmed person or thing moving on its own: name what it does in family and construction, never as an animation style.
- sound: for each sound time listed on it that is not the voice, what it is (a grey or CLAP-"speech" onset is the voice's: skip it, unless the frames cut or move there and the spectrogram shows a broadband swell or hit across it, as a whoosh or a hit filed with the voice it starts on): kind (whoosh, riser, sub boom, impact, click, pop, swipe, tick, shimmer, music hit, music drop-out, music entry...) and character in at most 6 words (recorded foley, synthetic tone, musical, layered; its pitch rising, falling or steady, as the spectrogram shows; its tail), and whether it is a designed effect or the music's own beat (a drum or bass hit on the music's grid is the music's).
Then missed: moments the measure did not list that the images show (the time, what happens), and music: its genre, instruments, tempo if clear, and its edits (a drop-out, a hard entry, a stop, a section change) with times, as far as these moments show them.

Plain words, ours: never quote more than 5 words of on-screen text, never name the creator or a brand's slogan. Answer with one JSON object:
{"moments":[{"id":"m1","family":"","technique":[],"construction":{"layers":[],"masks":"","drawn":[],"captured":[],"transition":""},"styles":[],"sound":[{"t":0,"kind":"","character":""}]}],"missed":[{"at":[0,0],"what":""}],"music":{"genre":"","instruments":[],"tempo":null,"edits":[{"t":0,"kind":""}]}}

MOMENTS
${moments.map((m, i) => `images ${2 * i + 1} and ${2 * i + 2}: ${momentLine(m)}`).join("\n")}

TECHNIQUES (id: name)
${techniques.map((t) => `${t.id}: ${t.name}`).join("\n")}`;
}

/** Moment `m`'s two images in `dir`: its frames as a grid, and its sound strip (lib/hearing.js) with `hits` on it. */
function momentImages(file, m, dir, { fps, seconds, hits }) {
  const a = Math.max(0, m.at[0] - NAME_PAD), b = Math.min(seconds, m.at[1] + NAME_PAD), d = Math.max(1 / fps, b - a);
  const n = Math.max(1, Math.min(GRID, Math.round(d * fps)));
  const grid = path.join(dir, `${m.id}-frames.jpg`);
  ffmpeg(["-ss", a.toFixed(3), "-t", (d + 2 / fps).toFixed(3), "-i", file, "-vf", `fps=${(n / d).toFixed(4)},scale=${GRID_W}:-2,tile=${GRID_COLS}x${Math.ceil(n / GRID_COLS)}:padding=2`, "-frames:v", "1", "-q:v", "3", grid], { timeoutMs: 120000 });
  const strip = require("../lib/hearing").soundStrip(file, [a, b], path.join(dir, `${m.id}-sound.jpg`), { hits, fps }).file;
  return [grid, strip];
}

/**
 * Breakdown `bd` of video `file` with its names added (see the header), free: its sound heard here (lib/hearing.js: the
 * Demucs stems' onsets, each hit off the voice named by CLAP; a hit CLAP names as a designed effect with no measured onset
 * near joins its moment's sounds), then an agent (a gold-study session: lib/directorSession.js ask) reads each moment's
 * frames and sound strip beside its measured line, NAME_MOMENTS moments a session. A named sound with no measured one
 * within NAMED_NEAR is dropped; a technique id not in techniques.json is kept only as "new: ...". `only` names those
 * moments alone. `ask` is that ask;
 * `hits`, the film's hits when the caller has them (hearing.hitsOf's).
 */
async function name(file, bd, { techniques = [], tmp = null, only = null, ask = null, hits = null } = {}) {
  const hearing = require("../lib/hearing");
  const dir = tmp || fs.mkdtempSync(path.join(require("os").tmpdir(), "name-"));
  const ids = new Set(techniques.map((t) => t.id));
  const out = JSON.parse(JSON.stringify(bd));
  const byId = new Map(out.moments.map((m) => [m.id, m]));
  const missed = [], music = [];
  let dropped = 0;
  const named = new Set();
  try {
    if (!hits) {
      const stems = hearing.stemsOf(file, path.join(dir, "stems"));
      if (stems.missing) logger.warn(`Factory breakdown: no stems (${stems.missing}).`);
      hits = await hearing.hitsOf(file, { stems });
    }
    // (the effects the mix's onsets hid: a stem's hit CLAP names as a designed effect, joined to the moment it falls in)
    for (const m of out.moments) {
      const add = hits.filter((h) => h.kind && h.stem !== "vocals" && h.t >= m.at[0] - NAMED_NEAR && h.t <= m.at[1] + NAMED_NEAR && !m.sound.some((s) => Math.abs(s.t - h.t) <= NAMED_NEAR)).sort((p, q) => q.db - p.db).slice(0, STEM_HITS);
      for (const h of add) m.sound.push({ kind: "", character: "", t: h.t, measured: `${h.stem} stem, ${h.band} band, peak ${h.hz} Hz, ${h.db} dB${h.tonal ? ", a pure tone" : ""}`, offset_ms: Math.round((h.t - m.at[1]) * 1000), to: "end" });
      // (each sound's stem and CLAP's word on it, in its measured line: the format stays)
      for (const s of m.sound) {
        const h = hits.filter((x) => Math.abs(x.t - s.t) <= 0.03).sort((p, q) => Math.abs(p.t - s.t) - Math.abs(q.t - s.t) || q.db - p.db)[0];
        if (h && !/ stem/.test(s.measured)) s.measured = `${h.stem} stem${h.label ? `, CLAP: ${h.label} ${h.score}` : ""}; ${s.measured}`;
        else if (h?.label && !/CLAP/.test(s.measured)) s.measured = `${s.measured}; CLAP: ${h.label} ${h.score}`;
      }
      m.sound.sort((p, q) => p.t - q.t);
    }
    const fps = out.fps || 30;
    const list = only ? out.moments.filter((x) => only.includes(x.id)) : out.moments;
    for (let i = 0; i < list.length; i += NAME_MOMENTS) {
      const batch = list.slice(i, i + NAME_MOMENTS);
      const images = batch.flatMap((m) => momentImages(file, m, dir, { fps, seconds: out.seconds, hits }));
      const call = () => (ask || ((a) => require("../lib/directorSession").ask("gold-study", a)))({ system: "You study short films frame by frame and sound by sound, and answer with JSON only.", prompt: namePrompt(batch, techniques), imageFiles: images });
      // (an answer that is not JSON, or broken JSON, is asked once more; a second such answer leaves this batch's moments
      // unnamed for a later round instead of losing the film's whole naming)
      const parse = (t) => { try { return require("../lib/util/json").parseJson(t); } catch { return null; } };
      let ans = parse(await call());
      if (!ans) ans = parse(await call());
      for (const n of Array.isArray(ans?.moments) ? ans.moments : []) {
        const m = byId.get(String(n?.id || ""));
        if (!m || !batch.includes(m)) continue;
        named.add(m.id);
        m.family = String(n.family || "").slice(0, 160);
        m.technique = (Array.isArray(n.technique) ? n.technique : []).map(String).filter((t) => ids.has(t) || /^new: \S/.test(t)).slice(0, 4);
        const c = n.construction || {};
        const strs = (x) => (Array.isArray(x) ? x.map((v) => String(v).slice(0, 120)).slice(0, 8) : []);
        m.construction = { layers: strs(c.layers), masks: String(c.masks || "").slice(0, 200), drawn: strs(c.drawn), captured: strs(c.captured), transition: String(c.transition || "").slice(0, 200) };
        // (a filmed subject's own motion is never an animation style)
        if (!m.filmed) m.traits = { ...m.traits, styles: strs(n.styles) };
        for (const s of Array.isArray(n.sound) ? n.sound : []) {
          const t = Number(s?.t);
          const hit = m.sound.filter((x) => Math.abs(x.t - t) <= NAMED_NEAR).sort((x, y) => Math.abs(x.t - t) - Math.abs(y.t - t))[0];
          if (!hit) { dropped++; continue; }
          hit.kind = hit.kind || String(s.kind || "").slice(0, 60);
          hit.character = String(s.character || "").slice(0, 160);
        }
      }
      for (const x of Array.isArray(ans?.missed) ? ans.missed : []) if (Array.isArray(x?.at) && x.at.every(Number.isFinite)) missed.push({ at: x.at.map(Number), what: String(x.what || "").slice(0, 200) });
      if (ans?.music && typeof ans.music === "object" && Object.values(ans.music).some((v) => (Array.isArray(v) ? v.length : v))) music.push(ans.music);
    }
  } finally {
    if (!tmp) require("../lib/cleanup").removeTree(dir);
  }
  out.heard = NAMER;
  // (the moments a naming left unnamed, or a measure fix left without a name, are named on their own once more on a later
  // round; what that leaves unnamed stays so)
  out.unnamed = only ? [] : out.moments.map((m) => m.id).filter((id) => !named.has(id));
  out.missed = only ? [...(out.missed || []), ...missed] : missed;
  if (only && !music.length) { out.unpinned = (out.unpinned || 0) + dropped; return out; }
  const m0 = music[0] || {};
  out.music = { ...out.music, named: { genre: String(m0.genre || "").slice(0, 80), instruments: (Array.isArray(m0.instruments) ? m0.instruments : []).map(String).slice(0, 8), tempo: Number.isFinite(Number(m0.tempo)) && m0.tempo ? Number(m0.tempo) : null, edits: music.flatMap((x) => (Array.isArray(x.edits) ? x.edits : [])).filter((e) => Number.isFinite(Number(e?.t))).map((e) => ({ t: Number(e.t), kind: String(e.kind || "").slice(0, 60) })) } };
  out.unpinned = dropped;
  return out;
}

/**
 * The names of `old` (a named breakdown) carried onto `fresh` (the same film measured again, its moments and ids
 * changed by a measure fix): each named moment's claim, held at its time [t0, t1], goes to the fresh moment that
 * overlaps it most when that covers over half of it (one claim a moment, the best covered); each named sound to the
 * fresh onset within NAMED_NEAR of it; the music's names and the missed moments as they were. The fresh moments no
 * claim reached are `unnamed`, for a naming of those alone (name's `only`), so a measure fix never costs a whole
 * naming again.
 */
function carryNames(old, fresh) {
  const out = JSON.parse(JSON.stringify(fresh));
  const pad = 0.5 / (fresh.fps || 30);
  const len = (a) => a[1] - a[0] + 2 * pad;
  const over = (a, b) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]) + 2 * pad);
  const taken = new Map();
  for (const c of old.moments.filter((m) => m.family)) {
    const best = out.moments.map((m) => ({ m, share: over(c.at, m.at) / len(c.at) })).sort((x, y) => y.share - x.share)[0];
    if (!best || best.share <= 0.5 || (taken.get(best.m.id)?.share ?? 0) >= best.share) continue;
    taken.set(best.m.id, { c, share: best.share });
  }
  for (const m of out.moments) {
    const c = taken.get(m.id)?.c;
    if (c) Object.assign(m, { family: c.family, technique: c.technique || [], construction: c.construction || null, traits: { ...m.traits, ...(c.traits?.styles ? { styles: c.traits.styles } : {}) } });
  }
  const sounds = old.moments.flatMap((m) => m.sound || []).filter((s) => s.character);
  for (const s of out.moments.flatMap((m) => m.sound || [])) {
    const hit = sounds.filter((x) => Math.abs(x.t - s.t) <= NAMED_NEAR).sort((x, y) => Math.abs(x.t - s.t) - Math.abs(y.t - s.t))[0];
    if (hit) Object.assign(s, { kind: s.kind || hit.kind, character: hit.character });
  }
  out.heard = old.heard;
  out.music = { ...out.music, ...(old.music?.named ? { named: old.music.named } : {}) };
  out.missed = old.missed || [];
  out.unnamed = out.moments.filter((m) => !taken.has(m.id)).map((m) => m.id);
  return out;
}

// ---------------------------------------------------------------- the shelf's gold, made and named

/**
 * `slug`'s sound read from its Demucs stems (made in `tmp`/stems, where name() finds them again) and its picture
 * (lib/soundRead.js ofFilm), written once beside its study as sound.json. true when written; false (and a warning) when its
 * stems could not be made.
 */
function measureSound(slug, video, tmp) {
  const soundRead = require("../lib/soundRead");
  const stems = require("../lib/hearing").stemsOf(video, path.join(tmp, "stems"));
  const read = soundRead.ofFilm(video, stems);
  if (!read) { logger.warn(`Shelf: the sound of ${slug} was not read (${stems.missing || "no stems"}).`); return false; }
  fs.writeFileSync(path.join(videosDir(), slug, soundRead.FILE), `${JSON.stringify(read, null, 1)}\n`);
  return true;
}

/**
 * Every gold film's moment breakdown (lib/breakdown.js), made where library/videos/<slug>/breakdown.json is missing
 * (node run.js --shelf-sheets, after the sheets; the owner commits them): measured from its video (here, else downloaded
 * by its recipe), then, on the owner's copy (FACTORY_OWNER_KEY), named (breakdown.name: its sound heard here, Claude reading
 * each moment's frames and sound strip on the subscription); a copy writes it measured only. Films are taken in
 * NAME_FIRST's order (the names are pinned by time and outlive a re-measure). `slugs` limits the round.
 * One row per film: { slug, ok, made?, heard?, restudy?, skipped?, error? }.
 */
async function makeBreakdowns({ slugs = null, name = null } = {}) {
  const bd = require("../lib/breakdown");
  const { filmVideo } = require("../lib/watch");
  const os = require("os");
  const names = Boolean(config.keys.owner);
  const techniques = (() => { try { return JSON.parse(fs.readFileSync(path.join(library.HOME, "craft", "techniques.json"), "utf8")).map((t) => ({ id: t.id, name: t.name })); } catch { return []; } })();
  const rows = [];
  const tier = (slug) => {
    const m = library.film(slug) || {};
    const text = [...(Array.isArray(m.tags) ? m.tags : []), m.title].join(" ").replace(/-/g, " ");
    const i = NAME_FIRST.findIndex((re) => re.test(text));
    return i < 0 ? NAME_FIRST.length : i;
  };
  const films = shelf.load().films.filter((f) => /^gold-/.test(f.slug) && (!slugs || slugs.includes(f.slug))).map((f, i) => ({ slug: f.slug, i, tier: tier(f.slug) })).sort((a, b) => a.tier - b.tier || a.i - b.i);
  for (const { slug } of films) {
    const out = path.join(videosDir(), slug, "breakdown.json");
    let have = null;
    try { have = JSON.parse(fs.readFileSync(out, "utf8")); } catch { /* none yet */ }
    // (a breakdown of an older measure is measured again, its names carried over by time; the moments no name reached
    // are named on their own; one named by the retired hearing model is measured and named again here)
    const ours = have?.heard === NAMER;
    const current = have && have.v === bd.V && (!have.heard || ours);
    const orphans = current && ours ? (have.unnamed || []).length : 0;
    const skip = current && ((ours && !orphans) || !names) ? (ours && !orphans ? "it has its breakdown" : "named on the owner's copy") : have?.v === bd.V && !current && !names ? "named on the owner's copy" : "";
    // (its sound is read once, whatever its breakdown needs: a gold with no sound.json is "sound not measured")
    const sounded = Boolean(require("../lib/soundRead").readOf(path.dirname(out)));
    if (skip && sounded) { rows.push({ slug, ok: true, skipped: skip }); continue; }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "breakdown-"));
    try {
      const video = await filmVideo(slug);
      if (!video) { rows.push({ slug, ok: true, skipped: "no video here and none could be downloaded" }); continue; }
      const sound = sounded ? {} : { sound: module.exports.measureSound(slug, video, tmp) };
      if (skip) { rows.push({ slug, ok: true, skipped: skip, ...sound }); continue; }
      // (events and landings are measure()'s flat views for code that measures a film: the file keeps the moments)
      const { events, landings, ...measured } = current ? have : bd.measure(video);
      let b = !current && ours ? carryNames(have, measured) : measured;
      if (names) b = await (name || module.exports.name)(video, b, { techniques, tmp, only: b.heard ? b.unnamed || [] : null });
      const row = { slug, ok: true, made: true, heard: Boolean(b.heard), ...sound, ...(b.unnamed?.length ? { unnamed: b.unnamed.length } : {}) };
      fs.writeFileSync(out, JSON.stringify(b));
      // (a studied film whose moments moved has a study pinned to the old ones: it is no longer fully heard until
      // node run.js --gold-restudy writes its moments and sound again; the doctor's gold sound line names it)
      if (have && movedMoments(have, b) && markRestudy(slug)) row.restudy = true;
      rows.push(row);
    } catch (e) {
      if (e?.code === "ABORTED") throw e;
      rows.push({ slug, ok: false, error: String(e.message).slice(0, 200) });
    } finally {
      require("../lib/cleanup").removeTree(tmp);
    }
  }
  return rows;
}

/** Whether breakdown `fresh` moved any moment of `old` (its ids or their times), so a study pinned to `old` no longer is. */
const movedMoments = (old, fresh) => JSON.stringify((old.moments || []).map((m) => [m.id, m.at])) !== JSON.stringify(fresh.moments.map((m) => [m.id, m.at]));

/** Marks gold film `slug`'s study as not written from its measure (meta.json study.heard false); true when it has a study. */
function markRestudy(slug) {
  const dir = path.join(videosDir(), slug), file = path.join(dir, "meta.json");
  if (!fs.existsSync(path.join(dir, "study.md")) || !fs.existsSync(file)) return false;
  const meta = JSON.parse(fs.readFileSync(file, "utf8"));
  meta.study = { ...meta.study, by: meta.study?.by || "old", heard: false };
  fs.writeFileSync(file, `${JSON.stringify(meta, null, 2)}\n`);
  logger.warn(`Shelf: ${slug} was measured again and its study's moments moved: node run.js --gold-restudy ${slug}`);
  return true;
}

// the day the gold films were last named (the studio's daily round), this machine's date
const NAMING_FILE = path.join(STATE_DIR, "shelf-naming.json");
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Whether today's naming round is still to run: the owner's copy (FACTORY_OWNER_KEY), once a day. */
function namingDue(now = new Date()) {
  if (!config.keys.owner) return false;
  try { return JSON.parse(fs.readFileSync(NAMING_FILE, "utf8")).day !== localDay(now); } catch { return true; }
}

/**
 * The daily naming round (node run.js --shelf-naming, which the studio starts once a day while nothing else runs): the
 * gold films' breakdowns made and named in NAME_FIRST's order (makeBreakdowns), free (Claude on the subscription), under the factory lock (a reel or a bench holding it:
 * skipped, tried on a later tick). { skipped } or { rows }.
 */
async function dailyNaming({ now = new Date(), make = makeBreakdowns } = {}) {
  if (!namingDue(now)) return { skipped: "not due: the owner's copy names once a day" };
  // (the day is done whatever came of it but a busy factory: the studio never starts the round again the same day)
  const done = (r) => { fs.mkdirSync(path.dirname(NAMING_FILE), { recursive: true }); fs.writeFileSync(NAMING_FILE, JSON.stringify({ day: localDay(now), ...r })); return r; };
  const { withFactoryLock } = require("../lib/lock");
  let rows;
  try { rows = await withFactoryLock("shelf-naming", () => make(), { logger }); }
  catch (e) { return done({ skipped: `the round failed: ${e.message}` }); }
  if (rows === null) return { skipped: "the factory is busy: tried on a later tick" };
  done({ named: rows.filter((r) => r.heard && r.made).length });
  return { rows };
}

/** Starts the owner's daily gold naming round (node run.js --shelf-naming) in its own hidden process; returns its pid. */
function spawnNaming(onExit = () => {}, { spawnFn = require("child_process").spawn } = {}) {
  const child = spawnFn(process.execPath, ["run.js", "--shelf-naming"], { cwd: FACTORY_ROOT, detached: true, stdio: "ignore", windowsHide: true, env: { ...process.env, FACTORY_RUN_BY: "app" } });
  child.on("error", () => onExit());
  child.on("exit", onExit);
  child.unref();
  return child.pid;
}

module.exports = { measureSound, NAMER, name, namePrompt, carryNames, makeBreakdowns, namingDue, dailyNaming, spawnNaming };
