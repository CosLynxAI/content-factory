/**
 * THE BOARD (node run.js board): the lead's out/board.json, every shot of the film in film order before a beat is built,
 * {"shots": [{beat, picture, kind, carry}]}: `picture` a file in the workspace, "drawn: <what>" or "type: <words>"; `kind`
 * one of KINDS; `carry` what the join into the next shot hands across ("cut", or a motion, shape, subject, word or colour).
 * No timings, scales or positions: those are the builders'. Checked (a refusal names the row), then reported, never held:
 * runs of one kind, a picture shown twice, page and post shots (the owner's take 5: "Just papers many time"), each kind's
 * count, the joins that carry nothing, the planned pace beside the owner-rated films' (PACE); and out/board.jpg, each picture's first frame in film order, numbered, its beat under it.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { within } = require("./util/paths");

const KINDS = ["footage", "person", "screen", "post", "page", "photo", "object", "drawn", "type"];
// motion.md rule 6's "no more than three shots running" on one ground, the one number the board reads
const RUN = 3;
const refuse = (msg) => Object.assign(new Error(msg), { refused: true });
const readJson = (f, what) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { throw refuse(`${what} does not read: ${e.message}`); } };
const DRAWN = /^(drawn|type):\s*\S/;
// The pace the owner's ratings sit beside: picture changes a 30 s (lib/cuts.js cutPrint, every family: cuts, flashes,
// transforms, camera hand-offs), measured 2026-12-02 on the owner-rated films (plan-editing.md). It separates the top from
// ours; a film that holds one picture while it keeps changing (a diagram that builds) reads low and can be right.
const PACE = "the owner's 8+ rated gold change picture 3-24 times a 30 s (median 16, 6 of 8 above 11), their 6.5-7.5 gold 3-13 (median 7), our reels rated 1-2 at 0-7 and 5-5.5 at 11-12";

/** The board's shots checked against the timeline's beats (`beats`: [ids] in film order) and the workspace `ws`: [{beat, picture, kind, carry, file?}]. */
function check(board, beats, ws) {
  const shots = board?.shots;
  if (!Array.isArray(shots) || !shots.length) throw refuse("out/board.json needs \"shots\": [{beat, picture, kind, carry}], in film order");
  let at = 0;
  return shots.map((s, i) => {
    const row = `out/board.json shot ${i + 1}`, k = beats.indexOf(s?.beat);
    if (k < 0) throw refuse(`${row}: beat "${s?.beat}" is not one of the timeline's (${beats.join(", ")})`);
    if (k < at) throw refuse(`${row}: beat ${s.beat} comes after ${beats[at]}; the shots go in film order`);
    at = k;
    if (!KINDS.includes(s.kind)) throw refuse(`${row}: kind "${s.kind}" is none of ${KINDS.join(", ")}`);
    const picture = String(s.picture ?? "").trim();
    if (!picture) throw refuse(`${row}: no picture (a file in the workspace, "drawn: <what>" or "type: <words>")`);
    const file = DRAWN.test(picture) ? null : path.resolve(ws, picture);
    if (file && !(within(ws, file) && fs.existsSync(file))) throw refuse(`${row}: no file ${picture} in the workspace (a picture is a file here, "drawn: <what>" or "type: <words>")`);
    // (the plan row's choices, arsenal.md's fields: the doodle board prints them under the shot)
    const plan = Object.fromEntries(["kit", "technique", "cut", "type", "ground", "sound"].map((k) => [k, String(s[k] ?? "").trim()]).filter(([, v]) => v && v !== "none"));
    return { beat: s.beat, picture, kind: s.kind, carry: String(s.carry ?? "").trim(), file, plan };
  });
}

/** What the board repeats, as lines: each beat's rows, RUN, TWICE, PAGES, the count of each kind, the joins that carry nothing, and its pace over the film's `seconds` beside PACE. */
function report(shots, beats = [], seconds = 0) {
  const out = shots.map((s, i) => `${i + 1}. ${s.beat} ${s.kind}: ${s.picture}${i < shots.length - 1 ? ` -> ${s.carry || "(no carry)"}` : ""}`);
  const empty = beats.filter((b) => !shots.some((s) => s.beat === b));
  if (empty.length) out.push(`NO SHOT: ${empty.join(", ")}`);
  for (let i = 0, j; i < shots.length; i = j) {
    for (j = i + 1; j < shots.length && shots[j].kind === shots[i].kind;) j++;
    if (j - i >= RUN) out.push(`RUN ${i + 1}-${j}: ${j - i} ${shots[i].kind} shots running`);
  }
  const seen = new Map();
  shots.forEach((s, i) => { if (s.file) seen.set(s.file, [...(seen.get(s.file) || []), i + 1]); });
  for (const [, at] of seen) if (at.length > 1) out.push(`TWICE ${shots[at[0] - 1].picture}: shots ${at.join(", ")}`);
  const pages = shots.filter((s) => s.kind === "page" || s.kind === "post").length;
  if (pages >= 2) out.push(`PAGES ${pages}: page or post shots (the owner on a film of them: "Just papers many time")`);
  out.push(`kinds: ${KINDS.map((k) => [k, shots.filter((s) => s.kind === k).length]).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(", ")}`);
  const bare = shots.slice(0, -1).map((s, i) => (!s.carry || /^cut$/i.test(s.carry) ? `${i + 1}-${i + 2}` : "")).filter(Boolean);
  if (bare.length) out.push(`joins that carry nothing (cut or empty): ${bare.join(", ")}`);
  if (seconds > 0) out.push(`pace: ${shots.length} shots over ${seconds.toFixed(1)} s, ${(((shots.length - 1) * 30) / seconds).toFixed(1)} picture changes a 30 s planned (a picture turned into the next inside a shot counts in the band too: the TEMPO line after the join is the comparable number); ${PACE}`);
  return out;
}

/** Each shot's picture file: its own, or for a drawn or type shot a flat 270x480 card with its words, made in `dir`. */
function pictures(shots, dir) {
  return shots.map((s, i) => {
    if (s.file) return s.file;
    // (its words in lines of about 16 characters, only what drawtext reads plainly)
    const lines = String(s.picture).replace(/[^\w %.+-]/g, " ").match(/.{1,16}(\s|$)/g) || [];
    const text = lines.slice(0, 8).map((l, k) => `,drawtext=fontfile=Anybody-w1000-700.ttf:expansion=none:text='${l.trim()}':fontsize=24:fontcolor=white:x=16:y=${120 + k * 32}`).join("");
    const card = path.join(dir, `card-${i}.png`);
    require("./util/media").ffmpeg(["-f", "lavfi", "-i", `color=c=0x1c1c1c:s=270x480${text}`, "-frames:v", "1", card], { cwd: require("./filmEngine").ENGINE_FONTS, timeoutMs: 60000 });
    return card;
  });
}

const withTmp = (fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "factory-board-"));
  try { return fn(dir); } finally { require("./cleanup").removeTree(dir); }
};

/** out/board.jpg: each shot's first frame (a clip's typical early one, a picture scaled), a drawn or type shot a flat card with its words, 270x480, 6 a row, numbered, its beat under it. */
function sheet(shots, out) {
  return withTmp((dir) => require("./grid").contactSheet(pictures(shots, dir), out, { w: 270, h: 480, cols: 6, labels: shots.map((s) => [s.beat]) }));
}

const CLIP = /\.(mp4|mov|webm|m4v|mkv)$/i;

/**
 * Each shot's frames: its beat's frames (timeline.json, else its seconds at the fps) shared by the beat's shots in
 * order, the first ones a frame longer where they do not divide.
 */
function shotFrames(shots, tl) {
  const fps = Number(tl.fps) || 30;
  return shots.map((s, i) => {
    const b = tl.beats.find((x) => x.id === s.beat);
    const total = Number(b.frames) || Math.round((b.end - b.start) * fps);
    const mine = shots.filter((x) => x.beat === s.beat), k = mine.indexOf(shots[i]);
    return Math.floor(total / mine.length) + (k < total % mine.length ? 1 : 0);
  });
}

/**
 * The workprint (board --workprint): every shot's picture held for its share of its beat, a clip playing from its
 * start, at 540x960 on the timeline's clock, the read (timeline/guide.wav) under it: out/workprint.mp4. The whole
 * film end to end before a beat is built, kept as the baseline a later pass is held against.
 */
function workprint(ws, shots, tl) {
  const fps = Number(tl.fps) || 30, frames = shotFrames(shots, tl), out = path.join(ws, "out/workprint.mp4");
  const guide = path.join(ws, "timeline/guide.wav"), voiced = fs.existsSync(guide);
  withTmp((dir) => {
    const files = pictures(shots, dir), args = [], chains = [];
    files.forEach((f, i) => {
      const secs = (frames[i] / fps).toFixed(3);
      args.push(...(CLIP.test(f) ? [] : ["-loop", "1", "-framerate", String(fps)]), "-t", secs, "-i", f);
      chains.push(`[${i}:v]scale=540:960:force_original_aspect_ratio=increase,crop=540:960,setsar=1,fps=${fps},tpad=stop_mode=clone:stop_duration=${secs},trim=end_frame=${frames[i]},setpts=PTS-STARTPTS[v${i}]`);
    });
    if (voiced) args.push("-i", guide);
    const graph = `${chains.join(";")};${files.map((_, i) => `[v${i}]`).join("")}concat=n=${files.length}:v=1:a=0[v]`;
    const total = (frames.reduce((a, b) => a + b, 0) / fps).toFixed(3);
    require("./util/media").ffmpeg([...args, "-filter_complex", graph, "-map", "[v]", ...(voiced ? ["-map", `${files.length}:a`, "-c:a", "aac"] : []),
      "-t", total, "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", out]);
  });
  return `WORKPRINT out/workprint.mp4: ${shots.length} shots, ${(frames.reduce((a, b) => a + b, 0) / fps).toFixed(1)} s at 540x960, ${voiced ? "the read under it" : "silent (no timeline/guide.wav yet)"}. Watch it whole (node run.js watch out/workprint.mp4): does every line land on its picture, and does each picture cause the next? Keep it as the baseline.`;
}

/** Each shot's film seconds [from, to): its beat's start plus the frames of the beat's shots before it (shotFrames). */
function shotSpans(shots, tl) {
  const fps = Number(tl.fps) || 30, frames = shotFrames(shots, tl), into = new Map();
  return shots.map((s, i) => {
    const b = tl.beats.find((x) => x.id === s.beat), done = into.get(s.beat) || 0;
    into.set(s.beat, done + frames[i]);
    const from = Number(b.start) + done / fps;
    return [from, from + frames[i] / fps];
  });
}

/** The board verb in workspace `ws`: { text, files, shots, tl }; with `cut`, the workprint too. */
function make(ws, { cut = false } = {}) {
  const tl = readJson(path.join(ws, "timeline/timeline.json"), "timeline/timeline.json (Prep's node run.js timeline writes it)");
  const beats = (tl.beats || []).map((b) => b.id);
  const shots = check(readJson(path.join(ws, "out/board.json"), "out/board.json"), beats, ws);
  const lines = report(shots, beats, Number(tl.seconds) || 0), jpg = path.join(ws, "out/board.jpg");
  let files = [];
  try { files = [sheet(shots, jpg)]; } catch (e) { lines.push(`out/board.jpg not made: ${String(e?.message || e).split("\n")[0].slice(0, 160)}`); }
  if (cut) {
    const empty = beats.filter((b) => !shots.some((s) => s.beat === b));
    if (empty.length) throw refuse(`board --workprint needs a shot in every beat: none in ${empty.join(", ")}`);
    lines.push(workprint(ws, shots, tl));
    files.push(path.join(ws, "out/workprint.mp4"));
  }
  return { text: `THE BOARD: ${shots.length} shots over ${beats.length} beats${fs.existsSync(jpg) && files.length ? "; Read out/board.jpg" : ""}\n${lines.join("\n")}`, files, shots, tl };
}

module.exports = { KINDS, PACE, check, report, shotFrames, shotSpans, make };
