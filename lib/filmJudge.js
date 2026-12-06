/**
 * THE film judge: it scores in
 * the owner's units, placed among films the owner rated himself (the anchors: each film's perception pack, his score, his
 * words and its form), with a machine-made-look axis (ai_look: a template look, not a person's work for this subject) that
 * caps the overall at ai_look + 1. The judge itself is the film-judge skill (.agents/skills/film-judge/SKILL.md): a fresh,
 * blind agent that never saw the maker's script or notes (only the owner's ask, and what the maker excused: excusedOf) and never made the film. This module makes no model call; it builds what a look
 * reads and reads what it answered:
 *  - pack(video, dir): a film's anonymous perception pack: sheet-K.jpg (1 frame/s), hook.jpg (0-3 s at 10 fps), strip-KK.jpg
 *    (each 3-s window at 6 fps), motion.txt (per-second frame difference), sound.jpg + sound.txt (spectrogram, loudness,
 *    silences), transcript.txt (lib/transcribe.js), joins-K.jpg + joins.txt (every picture change at the film's rate:
 *    joinsView) and info.txt.
 *  - reviewSheets(video, dir): the maker's own look at the finished reel, reel-sheet.jpg and reel-open.jpg.
 *  - task(film, form): the one look's task for a pack: the optional defect pass, never a round its score sets.
 *  - parseReply / verdictOf: the looks' answers as one verdict, which passes only at overall >= PASS and ai_look >= AI_LOOK,
 *    and never with a clause of the owner's ask missed.
 *  - verdicts / latest: a gate's verdicts in the job.
 * Each look marks each clause of the owner's ask delivered or missed and gives at most MAX_CAUSES root causes (its
 * timestamped defects), each with its beat id (from the film's beats) and its time; a missed clause ranks first.
 *
 * The anchors live in three stores, each a folder with anchors.json and packs/<pack>/, read together:
 *  - library/judge: text anchors only, the one store that ships (git carries it into the release): our own films the owner
 *    rated, each its form, his score and words and what a judge noted in it (per-axis notes with times, root
 *    causes). No frame ships: every one of those films holds others' material (stock footage, captured apps, generated images).
 *  - owner/media/judge: the owner's copy only (git ignores owner/media, no release or store carries owner/): the frame
 *    packs of those same films, and the gold examples of each form (other creators' films).
 *  - state/judge: this machine's own rated films as frame anchors (this copy's brand), never overwritten by an update.
 * And every reel the owner rated in the studio (lib/ratings.js) is a text anchor by itself (ratedAnchors), unless a store's
 * anchor names its `job`. A film's frame anchor, where it is on the machine, stands in for its text anchor; a public copy's judge runs on the text alone.
 * An anchor whose pack is judged is left out of its own look (leave-one-out).
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { ffmpeg, ffmpegBytes, probe, decodePcm, percentile } = require("./util/media");
const { removeTree } = require("./cleanup");
const { logger } = require("./util/log");
const { FACTORY_ROOT, LIBRARY_DIR, STATE_DIR } = require("./util/paths");
const PASS = 8.5; // the owner-unit bar; the judge's measured error against the owner (ownerError, from his ratings) is said beside every verdict
const AI_LOOK = 7; // below it a film fails at any overall
// every single look's floor: one judge that saw a template or a weak film holds it, whatever the mean
const LOOK_FLOOR = { overall: 7.5, ai_look: 6 };
// the mean of any other axis: low, for a clear failure only (the judge runs about two points high, so 5 here is a film that is broken there)
const AXIS_FLOOR = 5;
const FILM_CALLS = 1; // the defect pass: one fresh look, optional
const MAX_CAUSES = 5; // a look's timestamped defects, missed clauses of the ask included
const ASK_CAP = PASS - 0.5; // a film that misses the owner's ask is under the bar however well it is made
const HERE = path.join(LIBRARY_DIR, "judge");
const STORES = [HERE, path.join(require("./recipes").OWNER, "judge"), path.join(STATE_DIR, "judge")];
const LABEL = { launch: "product launch film", explainer: "narrated short explainer reel" };
const EXLEVEL = { launch: "the owner's own examples: what is possible, never the bar", explainer: "gold films from the owner's shelf: what is possible, never the bar" };
// (material, frame-fill and brand-world are THE BAR's classes of those names, the ones the owner taps when rating a reel)
const AXES = ["hook", "story", "motion", "brand-world", "material", "frame-fill", "craft", "type", "sound", "legibility", "authenticity", "ai_look"];
const OWN_AXES = ["brand-world", "material", "frame-fill"];
const label = (form) => LABEL[form] || `${form} film`;
// ask.md's setting rows (lib/campaign.js askOf): a link, the frame or a count of files is no clause a viewer could check
const SETTING = /^- (About|The brand's own page[^:]*|Form|Frame|Narration|Narrator|Music|The product's address|Recordings|Audience|A paid ad|Runs|Examples|The owner's footage|Objective):/;
/**
 * The clauses of the job's ask.md: each sentence or listed line of the owner's words and of its other rows, without its
 * setting rows, its heading and its ranking line (they speak to the maker); the system's pick is no clause of theirs.
 */
const clausesOf = (ask) => String(ask || "").replace(/\r/g, "").replace(/^# The owner's ask\n\n[\s\S]*?\n\n/, "").replace(/\n# The system's pick\n[\s\S]*$/, "").split("\n").map((l) => l.trim()).filter((l) => l && !SETTING.test(l) && !/^\(No brief:/.test(l))
  // (a sentence never ends at e.g. or i.e.; a list's dash, star or number is no clause, nor part of one)
  .flatMap((l) => l.split(/(?<=[.!?])(?<!\b(?:[Ee]\.g|[Ii]\.e)\.)\s+(?=[A-Z0-9"'(])/)).map((c) => c.replace(/^(?:[-*]|\d+[.)])(?:\s+|$)/, "")).filter(Boolean);

// (the idea the system picked for a reel with no brief: context for the story, never a clause, since the maker may serve it better another way)
const ideaOf = (ask) => (/\n# The system's pick\n[\s\S]*?\n- Idea: ([^\n]+)/.exec(String(ask || "").replace(/\r/g, "")) || [])[1] || "";

/**
 * THE OWNER'S ASK (`clauses`, numbered) and what the form is: the film's brief and its acceptance test, ranked over every
 * anchor and gold frame. The judge stays blind to the maker's script, notes and reasons, never to what the owner asked for.
 */
function askLine(clauses, form, idea = "", notes = [], { viewer = "", mustNots = [] } = {}) {
  const f = require("./forms").FORMS[form];
  const what = f ? `THE FORM, ${form}: ${f.is}.${f.judge ? ` Its question: ${f.judge}` : ""}` : "";
  const owner = clauses.length ? `THE OWNER'S ASK, their own words for this film, clause by clause: the acceptance test, which outranks the form's question and every anchor and gold frame below (what it keeps hidden or rules out is never missing, and a fix never asks for it):\n${clauses.map((c, i) => `${i + 1}. ${c}`).join("\n")}` : "";
  // (the owner's live notes change the ask: the gate never scores against words they have since changed)
  const live = notes.length ? `THE OWNER'S NOTES while the film was made, oldest first: they win like the ask, a later one over an earlier, and a clause above that a note changes is judged as the note changed it (delivered when the film follows the note):\n${notes.map((n) => `- ${n}`).join("\n")}` : "";
  const picked = idea ? `THE IDEA the system picked for this film, no clause of the ask: what the film is meant to show; judge whether the film lands it for THE VIEWER, and never ask for its words:\n${idea}` : "";
  // (the system's must-nots are context, never clauses: a maker who replaced one with its reason is no miss)
  const nots = mustNots.length ? `THE SYSTEM'S MUST-NOTS, context and no clause: a breach a viewer notices may be a root cause, never a missed clause:\n${mustNots.map((m) => `- ${m}`).join("\n")}` : "";
  return [owner, live, picked, nots, viewer, what].filter(Boolean).join("\n");
}

/**
 * THE VIEWER the film is for: the job's audience (`key`; "all" every one, none the main one) from the channel's
 * `audiences`, who they are, their problem, what they tried, their objections and desires, and how aware they are; "" when
 * the channel names none.
 */
function viewerLine(key, audiences = []) {
  const auds = (Array.isArray(audiences) ? audiences : []).filter((a) => a?.key && a.who);
  const one = auds.filter((a) => a.key === key);
  const who = one.length ? one : key === "all" ? auds : auds.slice(0, 1);
  const says = require("./channel").PROFILE_SAYS.filter(([k]) => k !== "life");
  return who.length ? `THE VIEWER the film is for: ${who.map((a) => [a.who, ...says.map(([k, said]) => typeof a.profile?.[k] === "string" && a.profile[k].trim() && `${said}: ${a.profile[k].trim()}`), a.awarenessStage && `awareness: ${a.awarenessStage}`].filter(Boolean).join("; ")).join(" | ")}` : "";
}
const slash = (p) => path.resolve(p).split(path.sep).join("/");

// ---------------------------------------------------------------------------------------------------- the pack

const stamp = (expr) => `drawtext=fontfile=Anybody-w1000-700.ttf:text='${expr}':x=4:y=4:fontsize=17:fontcolor=yellow:box=1:boxcolor=black@0.65:boxborderw=3`;
const T1 = "%{eif\\:floor(t+0.001)\\:d}s";
const T10 = "%{eif\\:floor(t+0.001)\\:d}.%{eif\\:floor(mod(t*10+0.01\\,10))\\:d}";
// ffmpeg's measures (silencedetect) go to its log, which util/media's ffmpeg silences
const ffLog = (args) => { const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { encoding: "utf8", timeout: 10 * 60 * 1000, maxBuffer: 1 << 28, windowsHide: true }); return `${r.stderr || ""}${r.stdout || ""}`; };

function motionText(src) {
  const R = 10;
  const txt = ffmpegBytes(["-i", src, "-vf", `fps=${R},scale=192:-2,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-`, "-an", "-f", "null", "-"], { timeoutMs: 10 * 60 * 1000 }).toString();
  const v = [...txt.matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1]);
  if (!v.length) return "MOTION PRINT: no frames could be read.";
  const med = (w) => { const x = [...w].sort((a, b) => a - b); return x.length ? x[Math.floor(x.length / 2)] : 0; };
  const per = [];
  for (let s = 0; s < Math.ceil(v.length / R); s++) { const w = v.slice(s * R, s * R + R); per.push({ s, mean: w.reduce((a, b) => a + b, 0) / w.length, med: med(w), cuts: w.filter((x) => x > 25).length, still: w.filter((x) => x < 0.35).length / w.length }); }
  let hold = 0, longest = 0, longestAt = 0, still = 0;
  v.forEach((x, i) => { if (x < 0.35) { hold++; still++; if (hold > longest) { longest = hold; longestAt = (i - hold + 1) / R; } } else hold = 0; });
  const cuts = v.filter((x) => x > 25).length, mean = v.reduce((a, b) => a + b, 0) / v.length, max = Math.max(...per.map((p) => p.med), 1);
  return [
    `MOTION PRINT: mean absolute difference between frames 0.1 s apart (0-255 gray, 192 px wide). ~0 = frozen; <1 = near-still (a slow drift or one small element moving); 2-10 = steady movement; >25 in one step = a cut or a flash. "median" ignores cuts: it is the life between them.`,
    `total: ${(v.length / R).toFixed(1)} s, mean ${mean.toFixed(2)}, median ${med(v).toFixed(2)}, frozen share ${(still / v.length * 100).toFixed(0)}% of steps, longest frozen hold ${(longest / R).toFixed(1)} s at ${longestAt.toFixed(1)} s, ${cuts} cuts/flashes (${(cuts / (v.length / (60 * R))).toFixed(1)} per min)`,
    "",
    "sec   mean  median  cuts  frozen%  bar (median)",
    ...per.map((p) => `${String(p.s).padStart(3)}  ${p.mean.toFixed(2).padStart(5)}  ${p.med.toFixed(2).padStart(6)}  ${String(p.cuts).padStart(4)}  ${String(Math.round(p.still * 100)).padStart(7)}  ${"#".repeat(Math.round((p.med / max) * 40))}`),
  ].join("\n");
}

function soundText(src, dir, total) {
  ffmpeg(["-i", src, "-lavfi", "showspectrumpic=s=1400x300:legend=1:scale=log:fscale=log:drange=75:color=intensity", path.join(dir, "sound.jpg")]);
  const per = [];
  const log = ffLog(["-i", src, "-vn", "-af", "ebur128=metadata=1,ametadata=print:key=lavfi.r128.M:file=-", "-f", "null", "-"]);
  // (each second's loudest reading: the meter's first readings, before its 0.4-s window fills, are silence it has not heard yet)
  for (const m of log.matchAll(/pts_time:([\d.]+)\s+lavfi\.r128\.M=(-?[\d.]+|-inf)/g)) { const s = Math.floor(+m[1]); per[s] = Math.max(per[s] ?? -70, Number(m[2]) || -70); }
  const sil = ffLog(["-i", src, "-vn", "-af", "silencedetect=noise=-45dB:d=0.4", "-f", "null", "-"]);
  const gaps = [...sil.matchAll(/silence_start:\s*([\d.]+)[\s\S]*?silence_end:\s*([\d.]+)/g)].map((m) => `${(+m[1]).toFixed(1)}-${(+m[2]).toFixed(1)} s`);
  return [
    "SOUND: sound.jpg is the spectrogram of the whole film (x = time, see its axis; y = frequency, low at the bottom; brighter = louder). Voice shows as banded harmonics 100-4000 Hz; a beat as vertical stripes; SFX as short bright columns.",
    `integrated loudness ${total.I ?? "?"} LUFS, loudness range ${total.LRA ?? "?"} LU, true peak ${total.TP ?? "?"} dBFS`,
    `silences (below -45 dB for 0.4 s or more): ${gaps.length ? gaps.join(", ") : "none"}`,
    "",
    "momentary loudness (LUFS, 0.4-s window), the loudest in each second:",
    per.map((x, s) => `${s}:${x === undefined ? "?" : Math.round(x)}`).join("  "),
  ].join("\n");
}

/** The film's words: the transcript's text and its timed words ([{ w, s, e }], s), { text, words }. */
async function transcriptText(src, hear) {
  let heard;
  try { heard = await hear(src); } catch (e) {
    if (e?.code === "NO_TRANSCRIPTION") return { text: "TRANSCRIPT: this machine transcribes no speech (no OpenRouter key and no local hearing).", words: [] };
    throw e;
  }
  const lang = heard && typeof heard.language === "string" && heard.language ? heard.language : "";
  const words = (heard.words || []).map((x) => ({ w: String(x.w ?? x.word ?? "").trim(), s: +x.start, e: +x.end })).filter((x) => x.w && !/^\(.*\)$|^\[.*\]$/.test(x.w));
  if (!words.length) return { text: "TRANSCRIPT: no words heard (no narration).", words };
  const lines = []; let cur = [];
  for (const w of words) { if (cur.length && (w.s - cur.at(-1).e > 0.6 || cur.length >= 14)) { lines.push(cur); cur = []; } cur.push(w); }
  if (cur.length) lines.push(cur);
  return { text: [`TRANSCRIPT (automatic speech recognition${lang ? `, heard as ${lang} from the opening seconds: speech after a music intro or a language change may be misheard, judge the pictures too` : ""}; may include sung lyrics; times in seconds):`, ...lines.map((l) => `[${l[0].s.toFixed(1)}-${l.at(-1).e.toFixed(1)}] ${l.map((x) => x.w).join(" ")}`)].join("\n"), words };
}

// THE JOINS: watch.cutSheet's rows a sheet (its ROWS), and the sheets a look reads at most; past that, joins evenly picked
const JOIN_ROWS = 5, JOIN_SHEETS = 4;
// (a hit: an onset of the whole mix within this of its loudest, soundRead.measure's prominence; a judged film has no stems)
const PROMINENT_DB = 12;
const signed = (x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} s`;
/** The voice at second `t` of `words` ([{ w, s, e }]): a word starting within 0.3 s (its signed offset), the word it falls in, or none. */
const voiceAt = (t, words) => {
  const near = words.filter((x) => Math.abs(x.s - t) <= 0.3).sort((a, b) => Math.abs(a.s - t) - Math.abs(b.s - t))[0];
  if (near) return `voice: "${near.w}" starts ${signed(near.s - t)}`;
  const inside = words.find((x) => x.s <= t && x.e >= t);
  return inside ? `voice: inside "${inside.w}"` : "voice: no word within 0.3 s";
};
/**
 * THE JOINS of `src` into `dir`: every picture change at the film's own rate (lib/cuts.js cutPrint, frameTimes) as
 * joins-K.jpg, each row one join's frames from 2 before to 2 after, and joins.txt, each join's measured line, whether a
 * prominent onset of the whole mix lands on it (estimated: a word is a sound too) and the voice there (`words`, the
 * transcript's). Returns the joins drawn.
 */
function joinsView(src, dir, words) {
  const cuts = require("./cuts");
  let onsets = null;
  try {
    const all = require("./breakdown").soundOf(decodePcm(src, { sr: 16000 }), 0).onsets.map((o) => ({ t: o[0], db: o[3] }));
    const loud = percentile(all.map((o) => o.db), 0.95, -100);
    onsets = all.filter((o) => o.db >= loud - PROMINENT_DB);
  } catch { /* no sound: the sound on each join is unread */ }
  const cp = cuts.cutPrint(src, { onsets });
  const all = cp?.joins || [], max = JOIN_ROWS * JOIN_SHEETS;
  if (!all.length) { fs.writeFileSync(path.join(dir, "joins.txt"), "JOINS: no picture change measured (one shot throughout)."); return 0; }
  const pick = all.length <= max ? all : Array.from({ length: max }, (_, i) => all[Math.round((i * (all.length - 1)) / (max - 1))]);
  const tmp = path.join(dir, "joins.tmp");
  const sheets = require("./watch").cutSheet(src, pick.map((j) => ({ times: cuts.frameTimes(j) })), tmp);
  sheets.forEach((s, k) => fs.renameSync(s.file, path.join(dir, `joins-${k + 1}.jpg`)));
  removeTree(tmp);
  fs.writeFileSync(path.join(dir, "joins.txt"), [
    `JOINS: ${all.length} picture changes measured at the film's own rate (${cp.per30} per 30 s)${pick.length < all.length ? `, ${pick.length} of them drawn, evenly spaced` : ""}. Each row of joins-K.jpg is one join, every frame from 2 before it to 2 after (at most 12), left to right, at the times listed. Facts, never faults by themselves: gold films carry nothing across most joins. "sound on it": a prominent onset of the whole mix within 2 frames, estimated (a word starting there counts too).`,
    ...pick.map((j, i) => `join ${all.indexOf(j) + 1} at ${j.t.toFixed(2)} s (joins-${Math.floor(i / JOIN_ROWS) + 1}.jpg row ${(i % JOIN_ROWS) + 1}; frames ${cuts.frameTimes(j).join(" ")}): ${cuts.lineOf(j)}; ${voiceAt(j.t, words)}`),
  ].join("\n"));
  return pick.length;
}

/**
 * Writes `video`'s perception pack into `dir` (emptied first). Nothing in it names the film: its folder's name is all a
 * judge sees. `hear` transcribes (lib/transcribe.js). `proof`: the film's type proof (lib/typeProof.js), copied in with
 * its key when given. Returns { sheets, strips, dur, frame }.
 */
async function pack(video, dir, { hear = require("./transcribe").transcribe, proof = null } = {}) {
  const src = path.resolve(video);
  const { width: w, height: h, seconds } = probe(src);
  if (!w || !h || !seconds) throw new Error(`${path.basename(src)} is no film ffprobe can read`);
  removeTree(dir);
  fs.mkdirSync(dir, { recursive: true });
  const out = (f) => path.resolve(dir, f), land = w >= h, tw = land ? 320 : 160, fonts = { cwd: require("./filmEngine").ENGINE_FONTS };
  ffmpeg(["-i", src, "-an", "-vf", `fps=1,scale=${tw}:-2,${stamp(T1)},tile=${land ? "6x10" : "10x6"}:padding=3`, out("sheet-%d.jpg")], fonts);
  ffmpeg(["-t", "3", "-i", src, "-an", "-vf", `fps=10,scale=${tw}:-2,${stamp(T10)},tile=${land ? "6x5" : "10x3"}:padding=2`, "-frames:v", "1", out("hook.jpg")], fonts);
  ffmpeg(["-i", src, "-an", "-vf", `fps=6,scale=${tw}:-2,${stamp(T10)},tile=${land ? "6x3" : "9x2"}:padding=2`, out("strip-%02d.jpg")], fonts);
  fs.writeFileSync(out("motion.txt"), motionText(src));
  const total = require("./soundRead").master(src);
  fs.writeFileSync(out("sound.txt"), total ? soundText(src, dir, total) : "SOUND: the film has no audio track.");
  const heard = total ? await transcriptText(src, hear) : { text: "TRANSCRIPT: no audio.", words: [] };
  fs.writeFileSync(out("transcript.txt"), heard.text);
  const joins = joinsView(src, dir, heard.words);
  const key = proof && require("./typeProof").keyFile(proof);
  const typed = Boolean(key && fs.existsSync(proof) && fs.existsSync(key));
  if (typed) { fs.copyFileSync(proof, out("type-proof.jpg")); fs.copyFileSync(key, out("type-proof.txt")); }
  const names = fs.readdirSync(dir), sheets = names.filter((x) => /^sheet-/.test(x)).length, strips = names.filter((x) => /^strip-/.test(x)).length;
  const fps = require("./breakdown").fpsOf(src);
  fs.writeFileSync(out("info.txt"), [
    `FILM ${path.basename(path.resolve(dir))}: ${seconds.toFixed(1)} s, ${w}x${h} (${land ? "landscape" : "portrait"}), ${Math.round(fps)} fps, ${total ? "with" : "no"} sound.`,
    `sheet-1.jpg${sheets > 1 ? ` .. sheet-${sheets}.jpg` : ""}: one frame per second (60 s per sheet), read left to right, top to bottom; each tile stamped with its second.`,
    "hook.jpg: the first 3 s at 10 fps (30 frames), stamped in tenths.",
    `strip-01.jpg .. strip-${String(strips).padStart(2, "0")}.jpg: strip-KK covers (KK-1)*3 to KK*3 s at 6 fps (18 frames), stamped in tenths. Consecutive tiles 1/6 s apart: identical tiles = nothing moved.`,
    "motion.txt: the measured motion per second (cuts, holds). sound.jpg + sound.txt: spectrogram and loudness. transcript.txt: the words heard.",
    joins ? `joins-1.jpg${joins > JOIN_ROWS ? ` .. joins-${Math.ceil(joins / JOIN_ROWS)}.jpg` : ""} + joins.txt: every picture change at the film's own rate (what a 6 fps strip misses: a whip, a flash, a hit on the cut), each measured.` : "joins.txt: no picture change measured.",
    ...(typed ? ["type-proof.jpg + type-proof.txt: the film's own type at 1:1 (before captions), each numbered block beside what the voice says while it stands: legibility reads its words against the voice there."] : []),
  ].join("\n"));
  return { sheets, strips, dur: +seconds.toFixed(1), frame: `${w}x${h}` };
}

// (a page element the guard's checks skip on the maker's word: data-small-ok, data-said-ok, data-clip-ok, ...)
const OK_MARK = /^data-[a-z]+-ok$/;
// (a note line where the maker set a finding or a piece aside, and the lines under it)
const EXCUSE_HEAD = /^(left out|held on purpose|measured and kept|kept)\b/i;
// (a finding answered rather than fixed: a false positive, a fix set aside, a check said not to apply or to miss)
const EXCUSE_ANY = /\b(false positive|set aside|isn't a|is not a|can't find|cannot find|counts \w+ only)\b/i;
const EXCUSE_MAX = 400;
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);
const flat = (s) => String(s).replace(/\s+/g, " ").trim();

/**
 * The excusing passages of a markdown note, one line each: a bullet or paragraph that sets something aside (EXCUSE_HEAD at
 * its start, EXCUSE_ANY anywhere) with its wrapped lines and the deeper bullets under it, each bullet a heading (ending in
 * ":") opens on a line of its own after the heading.
 */
function excusesIn(md) {
  // (the note as items: a bullet, or a paragraph, with its wrapped lines; a blank line or a heading closes one)
  const items = [];
  let gap = true;
  for (const l of String(md || "").replace(/\r/g, "").split("\n")) {
    if (!l.trim() || /^#/.test(l)) { gap = true; continue; }
    const bullet = /^\s*(?:[-*]|\d+[.)])\s/.test(l), text = l.replace(/^\s*(?:[-*]|\d+[.)])?\s*/, "").replace(/\*\*/g, "");
    if (bullet || gap || !items.length) items.push({ at: /^\s*/.exec(l)[0].length, bullet, gap, text });
    else items.at(-1).text += ` ${text}`;
    gap = false;
  }
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i], text = flat(it.text);
    if (!EXCUSE_HEAD.test(text) && !EXCUSE_ANY.test(text)) continue;
    const kids = [];
    for (let j = i + 1; j < items.length && !items[j].gap && (items[j].at > it.at || (!it.bullet && items[j].bullet)); j++) kids.push(items[j]);
    if (kids.length && /:$/.test(text)) for (const k of kids) out.push(clip(`${clip(text, 60)} ${flat(k.text)}`, EXCUSE_MAX));
    else out.push(clip([text, ...kids.map((k) => flat(k.text))].join(" "), EXCUSE_MAX));
    i += kids.length;
  }
  return out;
}

/**
 * What the maker excused, for the judge to weigh: every page element of the beats `space` plays (hf/<beat>/*.html) carrying
 * a data-*-ok mark, with its words and time on the film (its texts.json run, else its beat's span from `beats`), and every
 * excusing passage of the beats' out/beats/<beat>/notes.md and the job's direction.md (excusesIn). Lines, "- ..." each.
 */
function excusedOf(space, job, beats = []) {
  const span = (id) => { const b = beats.find((x) => String(x.id).toLowerCase() === String(id).toLowerCase()); return b ? { from: b.from, to: b.to } : null; };
  const secs = (s) => (s ? `${s.from.toFixed(1)}-${s.to.toFixed(1)} s` : "time unknown");
  const out = [];
  const { pageTexts } = require("./util/hf-tweens"), cheerio = require("cheerio");
  for (const beat of require("./util/hfguard").played(space)) {
    const dir = path.join(space, "hf", beat), at = span(beat), rows = pageTexts(space, beat) || [];
    let pages = [];
    try { pages = fs.readdirSync(dir).filter((f) => /\.html$/i.test(f)); } catch { continue; }
    for (const f of pages) {
      const $ = cheerio.load(fs.readFileSync(path.join(dir, f), "utf8"));
      $("*").each((_, el) => {
        const marks = Object.keys(el.attribs || {}).filter((a) => OK_MARK.test(a));
        if (!marks.length) return;
        const text = flat($(el).text()), low = text.toLowerCase();
        const runs = rows.filter((r) => typeof r?.text === "string" && r.text.trim() && low.includes(flat(r.text).toLowerCase()));
        const when = at && runs.length ? { from: at.from + Math.min(...runs.map((r) => r.from)), to: at.from + Math.max(...runs.map((r) => r.to)) } : at;
        out.push(`- ${beat} ${secs(when)}, ${marks.join(" ")}: ${text ? `"${clip(text, 80)}"` : `a ${el.tagName} with no words`}`);
      });
    }
  }
  let notes = [];
  try { notes = fs.readdirSync(path.join(space, "out", "beats")); } catch { /* no beats yet */ }
  for (const beat of notes) {
    let md = "";
    try { md = fs.readFileSync(path.join(space, "out", "beats", beat, "notes.md"), "utf8"); } catch { continue; }
    for (const x of excusesIn(md)) out.push(`- ${beat} ${secs(span(beat))}, its notes: ${x}`);
  }
  try { for (const x of excusesIn(fs.readFileSync(path.join(job, "direction.md"), "utf8"))) out.push(`- the maker's direction notes: ${x}`); } catch { /* none */ }
  // (an element marked twice, a parent and its child or two pages of a beat, said once)
  return [...new Set(out)];
}

const MEASURED_MAX = 8;
/**
 * The gate's measured warnings on each page beat the film plays, from its render's sidecar (out/film/<beat>.json
 * "warnings", lib/film.js render), "- <beat> <span>: <line>" each, MEASURED_MAX a beat with the rest counted; a page beat
 * whose render carries no such list is said unmeasured, never clean.
 */
function measuredOf(space, beats = []) {
  const out = [];
  for (const beat of require("./util/hfguard").played(space)) {
    const b = beats.find((x) => String(x.id).toLowerCase() === beat), at = b ? `${b.from.toFixed(1)}-${b.to.toFixed(1)} s` : "time unknown";
    let list = null;
    try { list = JSON.parse(fs.readFileSync(path.join(space, "out", "film", `${beat}.json`), "utf8")).warnings; } catch { /* unmeasured */ }
    if (!Array.isArray(list)) { out.push(`- ${beat} ${at}: unmeasured (its render carries no warnings)`); continue; }
    const lines = [...new Set(list.map(flat).filter(Boolean))];
    out.push(...lines.slice(0, MEASURED_MAX).map((l) => `- ${beat} ${at}: ${clip(l, 240)}`));
    if (lines.length > MEASURED_MAX) out.push(`- ${beat}: ${lines.length - MEASURED_MAX} more warnings left out`);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------- the anchors

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const readStore = (store) => { try { return JSON.parse(fs.readFileSync(path.join(store, "anchors.json"), "utf8")).anchors || []; } catch { return []; } };

const JOBS = path.join(STATE_DIR, "jobs");
/**
 * The owner's ratings (lib/ratings.js, the newest of each job) as text anchors: { id and job (the job's folder name), form,
 * score (his picture score: the film judge's part), words (his line on the picture, and the classes of THE BAR he tapped) }.
 * Never the gate's own scores: an anchor carrying a judge's numbers calibrates the judge against itself.
 */
function ratedAnchors(rows = require("./ratings").read(), jobs = JOBS) {
  const bar = Object.fromEntries(require("./filmBar").FILM_BAR.map((c) => [c.id, c.title.toLowerCase()]));
  return [...new Map(rows.map((r) => [r.job, r])).values()].map((r) => {
    const dir = path.join(jobs, r.job), sb = readJson(path.join(dir, "storyboard.json"));
    const missed = (Array.isArray(r.classes) ? r.classes : []).map((c) => bar[c] || c);
    return { id: r.job, job: r.job, form: sb?.form || readJson(path.join(dir, "brief.json"))?.form || "explainer", role: "anchor", also: [], score: r.picture, words: [r.pictureLine, missed.length && `missed: ${missed.join(", ")}`].filter(Boolean).join("; ") };
  });
}

/** The owner's rated reels (the newest rating of each job) that had a film verdict: [{ job, score (his picture score), overall (the gate's last), judgeVersion (its stamp) }]. */
function ratedVerdicts(rows = require("./ratings").read(), jobs = JOBS) {
  return [...new Map(rows.map((r) => [r.job, r])).values()].map((r) => ({ r, v: latest(path.join(jobs, r.job, "out", "c4")) }))
    .filter(({ v }) => Number.isFinite(v?.overall)).map(({ r, v }) => ({ job: r.job, score: r.picture, overall: v.overall, judgeVersion: v.judgeVersion }));
}

/**
 * The judge's version: its skill, its task, the tells and the stores' anchor ids (never the ratings', or each rating would
 * orphan its own reel's verdict), hashed. A verdict carries it; the error is measured only over verdicts of the same.
 */
function judgeVersion(stores = STORES) {
  const text = [SKILL, path.join(HERE, "task-film.md"), TELLS].map((f) => fs.readFileSync(f, "utf8").replace(/\r/g, ""));
  const ids = [...new Set(stores.flatMap((s) => readStore(s).map((a) => String(a.id))))].sort();
  return require("crypto").createHash("sha1").update([...text, ids.join(",")].join("\n\n")).digest("hex").slice(0, 12);
}

// (the owner's score bands: the judge pulls bad films up and good ones down, so one mean hides its error)
const BANDS = [["≤4", (s) => s <= 4], ["4.5-6", (s) => s > 4 && s <= 6], ["≥6.5", (s) => s > 6]];
/**
 * The judge's error against the owner by his score band, over the rated reels (`rated`, ratedVerdicts') whose verdict is of
 * judge `version`: { n, version, bands: { <band>: { n, mean (signed: above 0, the judge runs high), within1 (how many
 * within 1 point) } } }. Measured only: no correction is applied to any score.
 */
function ownerError(rated = ratedVerdicts(), version = judgeVersion()) {
  const d = rated.filter((a) => a.judgeVersion === version && Number.isFinite(a.overall) && Number.isFinite(a.score)), bands = {};
  for (const [name, inBand] of BANDS) {
    const e = d.filter((a) => inBand(a.score)).map((a) => a.overall - a.score);
    if (e.length) bands[name] = { n: e.length, mean: +(e.reduce((x, y) => x + y, 0) / e.length).toFixed(2), within1: e.filter((x) => Math.abs(x) <= 1).length };
  }
  return { n: d.length, version, bands };
}
/** The verdict's calibration said: an overall above the highest film the owner rated (`top`) is unvalidated; the judge's error by band, or uncalibrated for its version. */
const errorLine = (e, { overall = null, top = null } = {}) => [
  Number.isFinite(overall) && Number.isFinite(top) && overall > top ? `${overall} is above the highest film the owner rated (${top}): unvalidated` : "",
  !e ? "" : e.n ? `the judge against the owner's own ratings, this version: ${Object.entries(e.bands).map(([b, x]) => `owner ${b}: ${x.mean > 0 ? "+" : ""}${x.mean} over ${x.n}, ${x.within1} within 1`).join("; ")}` : "the judge is uncalibrated for this version: no rated reel it judged",
].filter(Boolean).join("; ");

/**
 * Every anchor of `stores` whose pack is on this machine, each with its pack folder as `dir`, and the owner's `rated` reels
 * (ratedAnchors) no store's anchor names as its `job`: { id, pack, form, role ("anchor" | "example"), score, words, also
 * (other forms it sets the level for), job }. A later store's entry of the same id wins.
 */
function anchors(stores = STORES, rated = ratedAnchors()) {
  const frames = new Map(), text = new Map();
  for (const store of stores) for (const a of readStore(store)) {
    if (!a.id) continue;
    const dir = a.pack ? path.join(store, "packs", String(a.pack)) : null;
    // (a text anchor, dir null: the shipped form of a film whose frames may not ship; its frame pack wins where it is here)
    if (!a.pack) { text.delete(a.id); text.set(a.id, { role: "anchor", also: [], ...a, dir: null }); } else if (fs.existsSync(path.join(dir, "info.txt"))) { frames.delete(a.id); frames.set(a.id, { role: "anchor", also: [], ...a, dir }); }
  }
  const all = [...frames.values(), ...[...text.values()].filter((a) => !frames.has(a.id))], linked = new Set(all.flatMap((a) => [a.id, a.job]));
  return [...all, ...rated.filter((a) => !linked.has(a.job))];
}
const isSelf = (a, self) => !!(self && a.dir && slash(a.dir) === slash(self));

/**
 * An anchor pack's sheet-1.jpg over its hook.jpg as one picture, anchor.jpg beside them, made once: one image a look reads
 * per anchor. false, said, when it cannot be made (a corrupt pack): that anchor is left out of the look.
 */
function anchorImage(dir) {
  const [sheet, hook, out] = ["sheet-1.jpg", "hook.jpg", "anchor.jpg"].map((f) => path.join(dir, f));
  if (!fs.existsSync(sheet) || !fs.existsSync(hook) || (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(sheet).mtimeMs)) return true;
  // (ffmpeg names its format by the extension; a write that fails half-way never leaves an anchor.jpg newer than its sheet)
  const tmp = path.join(dir, `anchor.${process.pid}.tmp.jpg`);
  try {
    const [s, h] = [probe(sheet), probe(hook)];
    // (2000 px tall at most: the judge's reader scales any taller picture down to it anyway)
    const tall = s.height + Math.round((h.height * s.width) / h.width) > 2000 ? ",scale=-2:2000" : "";
    ffmpeg(["-i", sheet, "-i", hook, "-filter_complex", `[1:v]scale=${s.width}:-2[h];[0:v][h]vstack${tall}`, "-frames:v", "1", "-q:v", "3", tmp]);
    require("./util/json").retryBusy(() => fs.renameSync(tmp, out));
    return true;
  } catch (e) {
    logger.warn(`Factory: the judge's anchor ${path.basename(dir)} is left out: its anchor.jpg could not be made (${String(e?.message || e).slice(0, 160)}).`);
    return false;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/**
 * The anchors a film of `form` is placed among, never the film's own pack (`self`) nor its job's rating or anchor (`job`, its folder name or the anchor's id): those of its form, then those that set
 * the level for it (`also`); a form with no anchor of its own is placed among all of them, each for the level only. At most
 * MAX_FRAME_ANCHORS of them with frames (spread).
 */
function anchorsFor(form, { self = "", job = "", list = anchors() } = {}) {
  const rated = list.filter((a) => a.role !== "example" && Number.isFinite(a.score) && !isSelf(a, self) && !(job && (a.job === job || a.id === job)));
  const own = rated.filter((a) => a.form === form);
  return spread([...own, ...rated.filter((a) => a.form !== form && (!own.length || a.also.includes(form)))]);
}
// a look reads four files an anchor: past this many, the frame anchors are picked evenly over the owner's scale (text anchors, a line each, all stay)
const MAX_FRAME_ANCHORS = 9;
/** `list` with its frame anchors cut to `n`, evenly spaced in score order so his lowest and highest stay; the order kept. */
function spread(list, n = MAX_FRAME_ANCHORS) {
  const by = list.filter((a) => a.dir).sort((a, b) => a.score - b.score);
  if (by.length <= n) return list;
  const keep = new Set(Array.from({ length: n }, (_, i) => by[Math.round((i * (by.length - 1)) / (n - 1))]));
  return list.filter((a) => !a.dir || keep.has(a));
}

const examplesFor = (form, { self = "", list = anchors() } = {}) => list.filter((a) => a.role === "example" && a.dir && a.form === form && !isSelf(a, self));

// (a past judge's notes with their times, never its numbers: the judge is placed by the owner's scores, not its own)
const judgedText = (j = {}) => [...Object.entries(j.axes || {}).filter(([, v]) => v?.note).map(([k, v]) => `${k}: ${v.note}`), ...(j.root_causes || []).map((r) => `root cause at ${r.at}: ${r.cause}`)].join(" | ");

/**
 * The prompt's anchor lines: "- <folder>/: <score>: <his words>"; a text anchor has no folder, so its
 * line carries what a judge noted in that film instead (its notes, never its scores).
 */
const anchorLines = (form, list) => list.map((a) => {
  // (the owner rates craft and fit apart: a film rated well "but not our style" sets the level, never this channel's look)
  const level = `${a.form !== form ? ` (a ${label(a.form)}: use it for the level only)` : ""}${a.fit === false ? " (not this channel's style)" : ""}`, noted = a.judged ? judgedText(a.judged) : "";
  return a.dir ? `- ${slash(a.dir)}/: ${a.score}: ${a.words || ""}${level}` : `- a rated film given as notes only (no folder to open): ${a.score}: ${a.words || ""}${level}.${noted ? ` What a judge noted in it: ${noted}` : ""}`;
}).join("\n");
const examplesLine = (form, list) => (list.length ? `THE EXAMPLES (${EXLEVEL[form] || "the owner's examples: what is possible, never the bar"}): ${list.map((a) => `${slash(a.dir)}/`).join(", ")}.` : "THE EXAMPLES: none in this copy; the anchors alone set the owner's scale.");
const beatsLine = (beats) => (beats?.length ? `THE BEATS (id: from-to s): ${beats.map((b) => `${b.id}: ${b.from}-${b.to}`).join(", ")}. Give each root cause the id of the beat it falls in.` : "");
/** The film-judge skill: the judge's calibrated instructions, which every look follows (its body, the frontmatter left out). */
const SKILL = path.join(FACTORY_ROOT, ".agents", "skills", "film-judge", "SKILL.md");
/** The film-judge skill's body. */
const skill = () => fs.readFileSync(SKILL, "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
const fill = (t, v) => t.replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? "").replace(/\n{3,}/g, "\n\n");
const num = (x) => { const n = Number(x); return Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : null; };

/**
 * A judge's reply as { overall, ai_look, axes, said ({ <axis>: { evidence, fix } }), ask, root_causes, partial }; null when it holds no overall score, when any
 * axis is missing, or when a clause of the
 * owner's ask (`clauses`, the task's) is not marked delivered or missed: a partial answer is unanswered, never averaged
 * into a pass. `ask` is [{ clause, delivered, evidence }] in the clauses' order. A reply whose JSON is broken (seen once in
 * 60 calls) keeps the scores it holds (found anywhere in it; a reply cut off before its axes keeps none), when the task had no ask. The overall
 * never exceeds ai_look + 1.
 */
function parseReply(text, { clauses = [] } = {}) {
  let j = null, partial = false;
  try { j = require("./util/json").parseJson(text); } catch {
    const t = String(text || ""), ov = t.match(/"overall"\s*:\s*([\d.]+)/);
    if (!ov) return null;
    j = { overall: +ov[1], axes: {} };
    for (const m of t.matchAll(new RegExp(`"(${AXES.join("|")})"\\s*:\\s*\\{\\s*"score"\\s*:\\s*([\\d.]+)`, "g"))) j.axes[m[1]] = { score: +m[2] };
    partial = true;
  }
  let overall = num(j?.overall);
  if (overall === null) return null;
  const axes = {}, said = {};
  for (const [k, v] of Object.entries(j.axes && typeof j.axes === "object" ? j.axes : {})) {
    const s = num(v && typeof v === "object" ? v.score : v);
    if (s !== null) axes[k] = s;
    // (what the look saw on that axis and its change for it, each clipped)
    const text = (x) => clip(flat(x ?? ""), 300);
    if (v && typeof v === "object" && (text(v.evidence) || text(v.fix))) said[k] = { evidence: text(v.evidence), fix: text(v.fix) };
  }
  // (all the axes or nothing: two scores alone must not pass it)
  if (!AXES.every((a) => Number.isFinite(axes[a]))) return null;
  const ask = clauses.map((_, i) => (Array.isArray(j.ask) ? j.ask : []).find((a) => Number(a?.clause) === i + 1 && typeof a.delivered === "boolean"));
  if (ask.some((a) => !a)) return null;
  const ai = axes.ai_look ?? null;
  if (ai !== null) overall = Math.min(overall, ai + 1);
  const root = (Array.isArray(j.root_causes) ? j.root_causes : []).filter((r) => r && typeof r === "object" && String(r.cause || "").trim())
    .sort((a, b) => (Number(a.rank) || 99) - (Number(b.rank) || 99)).slice(0, MAX_CAUSES)
    .map((r, i) => ({ rank: i + 1, beat: String(r.beat ?? "").trim(), at: String(r.at ?? "").trim(), cause: String(r.cause).trim(), fix: String(r.fix ?? "").trim() }));
  return { overall, ai_look: ai, axes, said, ask: ask.map((a, i) => ({ clause: i + 1, delivered: a.delivered, evidence: String(a.evidence ?? "").trim() })), root_causes: root, partial };
}

/** Each root cause with its time ({ from, to } from its "at") and its beat: the one it names when that is a beat, else the beat its time falls in. */
function placeCauses(causes, beats = []) {
  const ids = new Set(beats.map((b) => String(b.id)));
  return causes.map((c) => {
    const [from = null, to = null] = (String(c.at).match(/\d+(?:\.\d+)?/g) || []).map(Number);
    const hit = from === null ? null : beats.find((b, i) => from >= b.from && (from < b.to || i === beats.length - 1));
    return { ...c, from, to: to ?? from, beat: ids.has(c.beat) ? c.beat : hit ? String(hit.id) : "" };
  });
}

/**
 * The gate: every look answered, the mean overall at PASS or more, the mean ai_look at AI_LOOK or more, the overall never
 * over ai_look + 1, each look (`looks`, [{ overall, ai_look }]) at LOOK_FLOOR or more, and the mean hook and story
 * (`axes`) at a single look's floor too: a failed opening or story holds the film whatever the overall says, and any other
 * axis's mean under AXIS_FLOOR does too (a film the viewer cannot read still has a good overall); and no clause of the
 * owner's ask `missed`. errorLine (`error`, ownerError's; `top`, the highest film the owner rated) is said beside an overall under the bar.
 * { pass, why }
 */
function gate({ overall, ai_look, answered, asked, looks = [], axes = {}, missed = [], error = null, top = null }) {
  const why = missed.map((c) => `the film misses the owner's ask: ${c}`), said = errorLine(error, { overall, top });
  if (answered < asked) why.push(`only ${answered} of ${asked} judge looks answered`);
  if (!(overall >= PASS)) why.push(`overall ${overall ?? "none"} is under ${PASS}${said ? ` (${said})` : ""}`);
  if (!(ai_look >= AI_LOOK)) why.push(`the machine-made look scores ${ai_look ?? "none"}, under ${AI_LOOK}`);
  if (overall > ai_look + 1) why.push(`overall ${overall} is over the machine-made look's ${ai_look} + 1`);
  looks.forEach((l, i) => { if (!(l.overall >= LOOK_FLOOR.overall && l.ai_look >= LOOK_FLOOR.ai_look)) why.push(`look ${i + 1} scores overall ${l.overall}, ai_look ${l.ai_look ?? "none"}: under a single look's floor (${LOOK_FLOOR.overall}, ${LOOK_FLOOR.ai_look})`); });
  for (const a of ["hook", "story"]) if (Number.isFinite(axes[a]) && !(axes[a] >= LOOK_FLOOR.overall)) why.push(`${a} ${axes[a]} is under a single look's floor (${LOOK_FLOOR.overall})`);
  for (const a of AXES.filter((x) => !["hook", "story", "ai_look"].includes(x))) if (Number.isFinite(axes[a]) && !(axes[a] >= AXIS_FLOOR)) why.push(`${a} ${axes[a]} is under the axis floor (${AXIS_FLOOR})`);
  return { pass: !why.length, why };
}

// (the maker's choices, capped: the device and look, never the script; a tell stays a tell unless the owner chose it)
const CHOSEN_MAX = 1500;
const chosenLine = (text, channel = "", holds = [], excused = []) => {
  const t = String(text || "").trim();
  const made = t ? `THE MAKER'S CHOICES, made on purpose for this film: never a fault in themselves nor a root cause; judge how well each is carried out, and a fix keeps it. A choice that is itself a tell (under ai_look, authenticity's invented UI, craft's default dark gradient) stays one unless THE OWNER'S ASK, a note or the house rules chose it; a choice that misses a clause of the ask or a note is that miss.\n${t.length > CHOSEN_MAX ? `${t.slice(0, CHOSEN_MAX - 3)}...` : t}` : "";
  // (the channel's own palette, faces and house rules are the owner's choices: never the "studio grade" tell)
  const owned = channel ? `THE CHANNEL'S OWN CHOICES (the owner's, like the ask: its palette, faces and rules are never a tell; judge them as followed or missed):\n${channel}` : "";
  // (a near-empty still span the gate let through on a reason: the judge scores the hold and whether the reason earns it)
  const kept = holds.length ? `THE MAKER'S HOLDS: spans where the frame is near-empty and nothing moves, kept for the reason given (each cites the owner's ask or a choice made before the build). Score each as a viewer meets it, under hook, story and ai_look; a reason that does not earn the empty frame makes that span a root cause:\n${holds.map((h) => `- ${h}`).join("\n")}` : "";
  // (the checks the maker silenced and the findings it kept: the judge sees them and weighs them like any frame)
  const pass = excused.length ? `THE MAKER EXCUSED THESE (marks that skip the factory's checks, material left out, findings kept); see whether you agree:\n${excused.join("\n")}` : "";
  return [made, owned, kept, pass].filter(Boolean).join("\n");
};

const TELLS = path.join(HERE, "tells.md");
const tellsOf = () => {
  const list = /^## The tells\r?\n([^]*?)(?=^## |(?![^]))/m.exec(fs.readFileSync(TELLS, "utf8"))?.[1].trim();
  // (an empty list would score every film clean)
  if (!list) throw new Error(`${TELLS}: no list under "## The tells"`);
  return list;
};

// (a text anchor has no folder to read)
const dirsOf = (...lists) => [...new Set(lists.flat().map((a) => (typeof a === "string" ? a : a.dir)).filter(Boolean).map((d) => path.resolve(d)))];

/**
 * One look's task, which a fresh blind judge on the film-judge skill answers (library/judge/task-film.md filled): `film`
 * its perception pack folder, of `form`, placed among the anchors that set its level (never its own pack); `beats`
 * [{ id, from, to }] (s) are named so each root cause has its beat. The owner's `ask` (ask.md) is numbered clause by clause;
 * `notes`, the owner's live notes the director was given (lib/ownerNotes.js), follow it and win over it. `chosen`, the
 * director's out/chosen.md: what the film chose on purpose (device, look, range), judged on how well it is carried out;
 * `channel`, the channel's house rules and brand blocks (lib/channel.js, judge headers): the owner's choices; `holds`, the
 * near-empty still spans the gate let through, each with its reason (lib/tools/verbs.js judge film), scored like any span;
 * `job` the film's job folder name (its own rating is no anchor of its look); `excused` (excusedOf's lines) what the maker excused, shown to be weighed; `measured` (measuredOf's lines) the gate's warnings on each page beat; `refs` [{ beat, file }] the reel moments the beats were held to; `viewer` (viewerLine) and `mustNots` (the system's picked must-nots) ride beside the ask as context, never clauses.
 * { form, system (the skill), text, dirs (the folders a look reads), anchors, examples (their ids), calibrated (a rated film of this form sets the scale), clauses, top (the highest score the owner gave any anchor) }
 */
function task(film, form, { beats = [], stores = STORES, job = "", ask = "", notes = [], chosen = "", channel = "", holds = [], excused = [], viewer = "", mustNots = [], measured = [], refs = [] } = {}) {
  if (!fs.existsSync(path.join(film, "info.txt"))) throw new Error(`${film} holds no perception pack`);
  const list = anchors(stores);
  const drawn = (a) => !a.dir || anchorImage(a.dir);
  const near = anchorsFor(form, { self: film, job, list }).filter(drawn), ex = examplesFor(form, { self: film, list }).filter(drawn);
  const calibrated = near.some((a) => a.form === form && a.role !== "example");
  const clauses = clausesOf(ask);
  const text = fill(fs.readFileSync(path.join(HERE, "task-film.md"), "utf8").trim(), { FILM: slash(film), FORM: label(form), EXAMPLES: examplesLine(form, ex), ANCHORS: anchorLines(form, near), BEATS: beatsLine(beats), ASK: askLine(clauses, form, ideaOf(ask), notes, { viewer, mustNots }), CLASSES: require("./filmBar").FILM_BAR.filter((c) => OWN_AXES.includes(c.id)).map((c) => `- ${c.id}: ${c.question}`).join("\n"), CHOSEN: chosenLine(chosen, channel, holds, excused), TELLS: tellsOf(),
    MEASURED: measured.length ? `THE GATE'S MEASURES on each page beat's frames as rendered (the factory's own checks: facts, weighed where the film shows them under ai_look, legibility and frame-fill; CHECKS-SKIPPED means those checks did not run, never that it passed):\n${measured.join("\n")}` : "",
    REFS: refs.length ? `THE REFERENCE MOMENTS each beat was held to, frame by frame: Read each beside that beat's strips and weigh its craft level (timing, density, finish) against it, never its devices or layout:\n${refs.map((r) => `- ${r.beat}: ${slash(r.file)}`).join("\n")}` : "" })
    // (seven forms have no form-matched rated film yet: say the borrowed scale is uncalibrated, never a grounded pass)
    + (calibrated ? "" : `\n\nCALIBRATION: no rated ${label(form)} film exists in this copy yet. The scale above is borrowed from other forms, so this score is uncalibrated and provisional: hold the pass bar, and say so in nearest.`);
  const scores = list.filter((a) => a.role !== "example" && Number.isFinite(a.score)).map((a) => a.score);
  return { form, system: skill(), text, dirs: dirsOf(film, near, ex), anchors: near.map((a) => a.id), examples: ex.map((a) => a.id), calibrated, clauses, top: scores.length ? Math.max(...scores) : null };
}

/**
 * `asked` looks' replies (parseReply's; null for one that holds no score) as one verdict: the means (the overall never over
 * the mean ai_look + 1, nor over ASK_CAP when most looks mark a clause of the owner's ask, `clauses`, missed), the gate
 * (each look's floor too; a label recorded with the reel, never a round), and the MAX_CAUSES root causes (the defects), each placed on its beat: a missed clause first, then the looks'
 * causes ranked across the looks (a beat's causes by the weight of every look's rank on it; a cause on no beat alone; the
 * same words once).
 * `weakest` is every axis, lowest mean first, with what each look saw on it and its fix. `error`: the judge's against the owner (ownerError).
 * `version` (judgeVersion) is stamped; `top` the highest owner score, above which the overall is said unvalidated.
 * { overall, ai_look, axes, weakest: [{ axis, score, looks: [{ evidence, fix }] }], root_causes: [{ rank, beat, at, from, to, cause, fix }], error, judgeVersion, top, pass, why }
 */
function verdictOf(replies, { asked = replies.length, beats = [], clauses = [], error = ownerError(), version = judgeVersion(), top = null } = {}) {
  const ok = replies.filter(Boolean), mean = (xs) => (xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : null);
  const missed = clauses.map((text, i) => ({ text, no: ok.map((j) => j.ask?.[i]).filter((a) => a && !a.delivered) })).filter((c) => c.no.length * 2 > ok.length);
  const ai_look = mean(ok.map((j) => j.ai_look).filter(Number.isFinite));
  let overall = mean(ok.map((j) => j.overall));
  if (overall !== null && ai_look !== null) overall = Math.min(overall, +(ai_look + 1).toFixed(2));
  if (overall !== null && missed.length) overall = Math.min(overall, ASK_CAP);
  const axes = Object.fromEntries(AXES.map((a) => [a, mean(ok.map((j) => j.axes[a]).filter(Number.isFinite))]).filter(([, v]) => v !== null));
  const seen = new Set(), keyOf = (c) => c.beat || c.cause.toLowerCase().replace(/\W+/g, " ").trim(), weight = new Map();
  const placed = placeCauses(ok.flatMap((j) => j.root_causes || []), beats);
  for (const c of placed) weight.set(keyOf(c), (weight.get(keyOf(c)) || 0) + MAX_CAUSES + 1 - c.rank);
  const ranked = placed.sort((a, b) => weight.get(keyOf(b)) - weight.get(keyOf(a)) || a.rank - b.rank)
    .filter((c) => { const k = c.cause.toLowerCase().replace(/\W+/g, " ").trim(); return !seen.has(k) && seen.add(k); });
  const asks = missed.map((c) => ({ rank: 0, beat: "", at: "", from: null, to: null, cause: `the film misses the owner's ask: ${c.text}${c.no[0].evidence ? ` (${c.no[0].evidence})` : ""}`, fix: "" }));
  const root_causes = [...asks, ...ranked].slice(0, MAX_CAUSES).map((c, i) => ({ ...c, rank: i + 1 }));
  const weakest = Object.entries(axes).sort((a, b) => a[1] - b[1]).map(([axis, score]) => ({ axis, score, looks: ok.map((j) => j.said?.[axis]).filter(Boolean) }));
  return { overall, ai_look, axes, weakest, root_causes, error, judgeVersion: version, top, ...gate({ overall, ai_look, answered: ok.length, asked, looks: ok, axes, missed: missed.map((c) => c.text), error, top }) };
}

/** The film gate's verdicts in `dir` (a job's out/c4), by round, oldest first; null for one that does not read. Their count is the gate's rounds. */
function verdicts(dir) {
  let n = [];
  try { n = fs.readdirSync(dir).map((f) => Number(/^verdict-(\d+)\.json$/.exec(f)?.[1])).filter((x) => x > 0); } catch { /* none yet */ }
  return n.sort((a, b) => a - b).map((k) => { try { return JSON.parse(fs.readFileSync(path.join(dir, `verdict-${k}.json`), "utf8")); } catch { return null; } });
}
const latest = (dir) => verdicts(dir).at(-1) ?? null;

/** The workspace piece storyboard scene `s` names as its `hero` (a path inside workspace `ws`), "" for none there. */
function heroFile(ws, s) {
  const h = String(s?.hero ?? "").trim(), f = h && path.resolve(ws, h), r = f ? path.relative(ws, f) : "";
  return r && !r.startsWith("..") && !path.isAbsolute(r) && fs.existsSync(f) ? f : "";
}
/**
 * The storyboard scenes of `job` with a picture (`what`) whose named `hero` is not in hand: { away (neither a piece in
 * the workspace nor the thing of a drawn one's <ws>/out/chosen.md line "<thing>: a scout could not get it (<why>)") },
 * each "scene <n> (<id>)". Nothing once the job has a take.
 */
function heroless(job) {
  if (fs.existsSync(path.join(job, "voice.json"))) return { away: [] };
  const ws = path.join(job, "agent-pdoom");
  let chosen = "";
  try { chosen = fs.readFileSync(path.join(ws, "out", "chosen.md"), "utf8"); } catch { /* none drawn */ }
  const drawn = new Set(chosen.split(/\r?\n/).map((l) => /^[\s*-]*(.+?):\s*a scout could not get it/i.exec(l)?.[1].trim().toLowerCase()).filter(Boolean));
  const scenes = readJson(path.join(job, "storyboard.json"))?.scenes, out = { away: [] };
  (Array.isArray(scenes) ? scenes : []).forEach((s, i) => {
    const h = String(s?.hero ?? "").trim(), name = `scene ${i + 1}${s?.id ? ` (${s.id})` : ""}`;
    if (h && String(s?.what ?? "").trim() && !heroFile(ws, s) && !drawn.has(h.toLowerCase())) out.away.push(`${name}: "${h.slice(0, 80)}"`);
  });
  return out;
}

module.exports = { anchorLines, errorLine, ownerError, ratedAnchors, ratedVerdicts, judgeVersion, PASS, FILM_CALLS, LOOK_FLOOR, STORES, AXES, SKILL, CHOSEN_MAX, clausesOf, chosenLine, viewerLine, pack, excusedOf, measuredOf, anchors, anchorsFor, spread, MAX_FRAME_ANCHORS, examplesFor, parseReply, placeCauses, gate, task, heroless, verdictOf, verdicts, latest };
