/**
 * The owner's own footage for one reel (node run.js --make --footage <file or folder>..., New reel's uploads): head
 * shots and talking heads, screen recordings, product clips and pictures, moved into the job (lib/make.js) and never
 * uploaded, reported or shipped: they are the owner's. The director reads them there (the prep and build skills).
 *  - Each file is taken by its bytes (a picture: PNG or JPEG; a video: MP4/MOV or WebM/MKV), never by its name. A folder
 *    gives its own files (not its subfolders or links), at most MAX_FILES in all (filesOf).
 *  - A make's <make>/inputs/inputs.json, where one holds clips, reaches the voice as a speaker's own read cut on its
 *    words (cut, lib/voice.js) and the idea stages as WHAT THE OWNER GAVE (block); its copies go when the run ends
 *    (cleanRun).
 */
const fs = require("fs");
const path = require("path");
const { logger } = require("./util/log");
const { ffmpeg, probe } = require("./util/media");
const { fence } = require("./util/fence");
const { wordKey } = require("./voiceAlign");

// The most files a reel takes.
const MAX_FILES = 12;
// What a clip's transcript and the idea stages' block hold of each speaker at most.
const BLOCK_CHARS = 6000;

/** What a file is by its first bytes: "picture", "video", or "" for anything else. */
function kindOf(head) {
  const b = Buffer.from(head || []);
  if (b.length >= 4 && b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG") return "picture";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "picture";
  if (b.length >= 4 && b.readUInt32BE(0) === 0x1a45dfa3) return "video";
  // (ISO media: ftyp first; an old QuickTime file may open on its moov, wide, free or mdat atom)
  if (b.length >= 8 && ["ftyp", "moov", "wide", "free", "mdat"].includes(b.toString("latin1", 4, 8))) return "video";
  return "";
}

/** The first bytes of `file`. */
function headOf(file) {
  const fd = fs.openSync(file, "r");
  try { const b = Buffer.alloc(16); const n = fs.readSync(fd, b, 0, 16, 0); return b.subarray(0, n); } finally { fs.closeSync(fd); }
}

/**
 * The files `paths` name (each a file, or a folder whose own files are read; never a subfolder or a link), each with its
 * kind by its bytes: { files: [{ file, kind }], skipped: [why] }, at most MAX_FILES files.
 */
function filesOf(paths) {
  const files = [], skipped = [];
  const take = (file) => {
    let st;
    try { st = fs.lstatSync(file); } catch { return skipped.push(`${path.basename(file)}: not found`); }
    if (!st.isFile()) return skipped.push(`${path.basename(file)}: not a plain file`);
    let kind = "";
    try { kind = kindOf(headOf(file)); } catch { /* unreadable: said below */ }
    if (!kind) return skipped.push(`${path.basename(file)}: not a video (MP4, MOV, WebM, MKV) or a picture (PNG, JPEG)`);
    if (files.length >= MAX_FILES) return skipped.push(`${path.basename(file)}: past the ${MAX_FILES} files a reel takes`);
    // (an oversized owner image can exceed the GPU texture limit or exhaust render memory with no later
    // warning: absurd files are refused at intake, heavy ones named so the owner can send a smaller file)
    if (kind === "picture") {
      try {
        const { width, height } = probe(file);
        if (width > 16384 || height > 16384 || width * height > 134217728) return skipped.push(`${path.basename(file)}: ${width}x${height} is past what the renderer loads (at most 16384 px a side): send it smaller`);
        if (width * height > 16777216 || width > 4096 || height > 4096) logger.warn(`Factory: ${path.basename(file)} is ${width}x${height}: large enough to strain render memory on some machines; a smaller file renders faster`);
      } catch { /* an unreadable picture is said where it is read */ }
    }
    files.push({ file, kind });
  };
  for (const p of paths || []) {
    let st;
    try { st = fs.lstatSync(p); } catch { skipped.push(`${p}: not found`); continue; }
    if (st.isDirectory()) for (const n of fs.readdirSync(p).sort()) take(path.join(p, n));
    else take(p);
  }
  return { files, skipped };
}

/** The make's inputs folder (its campaign's `dir`), or null for a run with none. */
const dirOf = (c) => (c?.dir ? path.join(c.dir, "inputs") : null);

/** What the run's footage is ({ clips: [...] }), as its inputs step left it; none for a run with no footage. */
function load(c = require("./campaign").get()) {
  const dir = dirOf(c);
  if (!dir) return { clips: [] };
  try { const j = JSON.parse(fs.readFileSync(path.join(dir, "inputs.json"), "utf8")); return { clips: Array.isArray(j.clips) ? j.clips : [] }; } catch { return { clips: [] }; }
}

/** The speaker clips (the A-roll) of this run's footage, for a narrated form; [] for none. */
const speakers = (c) => load(c).clips.filter((x) => x.kind === "speaker" && x.file && fs.existsSync(x.file));

/** The clip's words as one text, at most `n` characters. */
const textOf = (clip, n = BLOCK_CHARS) => String(clip.text || clip.words.map((w) => w.w).join(" ")).slice(0, n);

/**
 * WHAT THE OWNER GAVE, the job's references/given.md (lib/make.js): the page they named, each clip and
 * picture with what it is and shows, each example with what it teaches, and each speaker's own words; "" for a run
 * given none of them.
 */
function block(c) {
  const clips = load(c).clips;
  const examples = require("./examples").lines(c);
  if (!clips.length && !examples.length) return "";
  const seen = (x) => (x.shows ? ` It is ${x.is || "footage"}: ${x.shows}${x.showcase ? " (a sample of what the product makes: its own words claim nothing)" : ""}` : "");
  const line = (x) => `- ${x.id} (${x.name}): ${x.kind === "speaker" ? `a speaker on camera, ${Math.round(x.seconds)} s${x.language ? `, speaking ${x.language}` : ""}: the reel's A-roll, their own voice its narration` : x.kind === "footage" ? `footage, ${Math.round(x.seconds)} s, ${x.width}x${x.height}: B-roll with its own sound` : `a picture, ${x.width}x${x.height}: material`}.${seen(x)}`;
  const said = clips.filter((x) => x.kind === "speaker").map((x) => `--- ${x.id}, word for word:\n${textOf(x)}`).join("\n\n");
  const page = c?.url ? `- the page they named: ${c.url}\n` : "";
  return `WHAT THE OWNER GAVE (for this reel: their own clips and pictures, filmed by them, are real material the reel is built on and around, never replaced by a drawing of it, and what a speaker says is theirs, said on camera: the reel's story is made of it, never of words they did not say. Their examples are other videos to make this one like, THE TARGET: studied for everything that makes them look and feel as they do (what fills their frame, their light and finish, their type, their rhythm, their sound and their structure), never copied (their marks, footage and words), never shown) ${fence("GAVE", `${page}${[...clips.map(line), ...examples].join("\n")}${said ? `\n\n${said}` : ""}`)}`;
}

/**
 * Where the words `say` are said in `words` (a clip's timed words): [first, last] word indices of the one contiguous run
 * that matches them word for word (wordKey: case, accents and punctuation aside), or null. A language written without
 * spaces (Japanese, Chinese, Thai) is one "word" to the writer and several to the transcriber: there the run's words
 * joined must be the say's letters, starting and ending on a word's edge.
 */
function spansOf(words, say) {
  const want = String(say || "").replace(/\[[^\]\n]{1,60}\]/g, " ").split(/\s+/).map(wordKey).filter(Boolean);
  const have = words.map((w) => wordKey(w.w));
  if (!want.length) return [];
  const found = [];
  for (let i = 0; i + want.length <= have.length; i++) if (want.every((k, j) => have[i + j] === k)) found.push([i, i + want.length - 1]);
  const all = want.join("");
  for (let i = 0; i < have.length; i++) {
    let got = "", j = i;
    while (j < have.length && got.length < all.length && all.startsWith(got + have[j])) got += have[j++];
    if (got === all && !found.some(([a]) => a === i)) found.push([i, j - 1]);
  }
  return found.sort((a, b) => a[0] - b[0]);
}
/** The nth run of the line's words in the clip ([first, last] word indices, 1-based nth), or null. */
function spanOf(words, say, nth = 1) {
  const found = spansOf(words, say);
  return found[Math.max(1, Math.floor(Number(nth) || 1)) - 1] || null;
}

/** For each line with words, where it is said: { scene, clip, from, to, first, last } in its clip, or a line's problem. */
function cutsOf(storyboard, clips) {
  const byId = new Map(clips.map((x) => [x.id, x]));
  const cuts = [], problems = [];
  (storyboard.scenes || []).forEach((s, i) => {
    const say = typeof s.voiceover === "string" ? s.voiceover.trim() : "";
    if (!say) return;
    const clip = byId.get(s.from);
    if (!clip) return problems.push(`Line ${i + 1} says words, but its "from" ("${s.from || ""}") is none of THE SPEAKER's clips (${[...byId.keys()].join(", ")})`);
    const at = spanOf(clip.words, say, s.take);
    if (!at) {
      const n = spansOf(clip.words, say).length;
      const take = Math.max(1, Math.floor(Number(s.take) || 1));
      if (take > 1) return problems.push(`Line ${i + 1} asks for take ${take} of its words, but ${clip.id} says them ${n === 1 ? "once" : `${n} times`}: set "take" to one of those`);
      return problems.push(`Line ${i + 1}'s say is not said word for word in ${clip.id}: copy one run of the speaker's words from ${clip.id}'s transcript, as they said it${n > 1 ? ` (said ${n} times: "take" picks which)` : ""}`);
    }
    const [a, b] = at;
    const w = clip.words;
    // (a breath either side, never into the next word)
    const from = Math.max(a ? (w[a - 1].end + w[a].start) / 2 : 0, w[a].start - 0.08);
    const end = Math.min(b + 1 < w.length ? (w[b].end + w[b + 1].start) / 2 : clip.seconds || w[b].end + 0.2, w[b].end + 0.15);
    // (whole frames long: a part's picture and sound end together, so the joined A-roll never drifts off its voice)
    const to = from + Math.max(1, Math.round((end - from) * 30)) / 30;
    cuts.push({ scene: i + 1, clip: clip.id, from: Number(from.toFixed(3)), to: Number(to.toFixed(3)), first: a, last: b });
  });
  return { cuts, problems };
}

/**
 * The speaker's own read of the storyboard: each line's run of their words cut from its clip, sound and picture
 * together, one after another, into `outDir`/voice.wav (48 kHz mono: the narration bus, so the mix holds the music
 * under it as under any voice) and `outDir`/aroll.mp4 (the same cuts, on the same timeline: the film's A-roll). Returns
 * the voice manifest (lib/voice.js's shape: provider "speaker", the words on the cut's timeline, each line's window,
 * plus `aroll` and `cuts`), or null when the storyboard has no speaker lines. Throws a script failure
 * (VOICE_SCRIPT_FAILED) when a line is not said in its clip.
 */
function cut(storyboard, outDir, { c } = {}) {
  const clips = speakers(c);
  if (!clips.length || !(storyboard.scenes || []).some((s) => s.from)) return null;
  const { cuts, problems } = cutsOf(storyboard, clips);
  if (problems.length) throw Object.assign(new Error(`the speaker's lines are not theirs: ${problems.join("; ")}`), { code: "VOICE_SCRIPT_FAILED" });
  const byId = new Map(clips.map((x) => [x.id, x]));
  const { width, height } = byId.get(cuts[0].clip);
  const orient = (w, h) => (w === h ? "square" : w > h ? "landscape" : "portrait");
  const tmp = fs.mkdtempSync(path.join(outDir, "aroll-"));
  try {
    const list = [], words = [], scenes = [], parts = [];
    let at = 0;
    const warned = new Set();
    for (const [k, x] of cuts.entries()) {
      const clip = byId.get(x.clip);
      // (the concat needs one frame: a clip shot in another frame is center-cropped to it, and the crop is
      // said out loud, once a clip, so a lost edge is a known loss instead of a silent one)
      if (!warned.has(x.clip) && (clip.width !== width || clip.height !== height)) {
        warned.add(x.clip);
        logger.warn(`Factory: speaker clip ${x.clip} is ${clip.width}x${clip.height} (${orient(clip.width, clip.height)}), the A-roll is ${width}x${height} (${orient(width, height)}): every part is center-cropped to the A-roll's frame, edge picture is lost. Shoot every speaker clip in one frame.`);
      }
      const n = x.to - x.from;
      const part = path.join(tmp, `${k}.mp4`);
      // (every part at the first clip's size, 30 fps, its sound faded in and out over 10 ms: no click at a cut)
      ffmpeg(["-ss", x.from.toFixed(3), "-i", clip.file, "-t", n.toFixed(3), "-vf", `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=30,format=yuv420p`, "-af", `afade=t=in:d=0.01,afade=t=out:st=${Math.max(0, n - 0.01).toFixed(3)}:d=0.01,aresample=48000`, "-ac", "1", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-c:a", "pcm_s16le", "-f", "matroska", part], { timeoutMs: 5 * 60 * 1000 });
      list.push(`file '${part.split("\\").join("/")}'`);
      // (each word as the script writes it, where the script's words are the transcript's one for one)
      const written = storyboardWords(storyboard.scenes[x.scene - 1].voiceover);
      const said = clip.words.slice(x.first, x.last + 1).map((w, j, run) => ({ w: written.length === run.length ? written[j] : w.w, start: Number((at + w.start - x.from).toFixed(3)), end: Number((at + w.end - x.from).toFixed(3)), scene: x.scene }));
      words.push(...said);
      scenes.push({ scene: x.scene, start: said[0].start, end: said[said.length - 1].end, text: storyboard.scenes[x.scene - 1].voiceover.trim() });
      parts.push({ ...x, at: Number(at.toFixed(3)) });
      at += n;
    }
    const joined = path.join(tmp, "list.txt");
    fs.writeFileSync(joined, list.join("\n"));
    const aroll = path.join(outDir, "aroll.mp4");
    ffmpeg(["-f", "concat", "-safe", "0", "-i", joined, "-map", "0:v", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-movflags", "+faststart", "-an", aroll], { timeoutMs: 10 * 60 * 1000 });
    const wav = path.join(outDir, "voice.wav");
    ffmpeg(["-f", "concat", "-safe", "0", "-i", joined, "-map", "0:a", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", wav], { timeoutMs: 5 * 60 * 1000 });
    const seconds = probe(wav).seconds || at;
    const manifest = { provider: "speaker", model: "own footage", voice: [...new Set(cuts.map((x) => x.clip))].join(", "), seconds: Number(seconds.toFixed(3)), approximate: false, scenes, words, script: scenes.map((s) => s.text).join(" "), aroll, cuts: parts, size: [width, height] };
    const manifestFile = path.join(outDir, "voice.json");
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
    logger.info(`Factory voice: the speaker's own read, ${cuts.length} cut(s) from ${manifest.voice}, ${manifest.seconds} s, with its A-roll.`);
    return { ...manifest, file: wav, manifestFile };
  } finally {
    require("./cleanup").removeTree(tmp);
  }
}

/** A line's words as the script writes them (its tags out). */
const storyboardWords = (t) => String(t || "").replace(/\[[^\]\n]{1,60}\]/g, " ").split(/\s+/).filter((w) => wordKey(w));

/**
 * The run that used the footage has ended: its copies and cuts in the make's inputs folder go (the owner's originals are
 * never touched); what each clip was (its .json, with its words) stays with the make.
 */
function cleanRun(c = require("./campaign").get()) {
  const dir = dirOf(c);
  if (!dir || !fs.existsSync(dir)) return 0;
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith(".json")) continue;
    try { require("./cleanup").removeTree(path.join(dir, f)); n++; } catch (e) { logger.warn(`Factory: the footage copy ${f} was not deleted after the run (${e.code || e.message}).`); }
  }
  if (n) logger.info(`Factory: deleted the ${n} footage cop${n === 1 ? "y" : "ies"} this run made; your own files are untouched.`);
  return n;
}

module.exports = { kindOf, filesOf, load, speakers, block, spanOf, cutsOf, cut, cleanRun, MAX_FILES };
