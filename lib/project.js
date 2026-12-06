/**
 * A film's project: everything a re-render needs, kept beside the reel as <job>/project.zip when its
 * workspace is trimmed (the code, the HyperFrames beats, the edit, look, cues and target, the material
 * originals with their licences, the narration, the music and the stems as mixed, the captions), so a film that was posted
 * or whose workspace aged out is a cheap re-render: its workspace/ folder unzipped into the job's workspace is the film's code.
 * Your own footage is not in it: it stays whole in <job>/footage/ until the job is deleted (lib/studio/uploads.js
 * keep). A project over the cap the owner sets on the Machine page (default 300 MB a film) leaves out its biggest material
 * originals first, and its README says which. The deliverables beside the reel (the captions as .srt and .vtt) are made here
 * from the pages the mix burned.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { logger } = require("./util/log");
const zip = require("./util/zip");
const { workspaceOf } = require("./agentWorkspace");
const FACTORY_ROOT = path.join(__dirname, "..");
/**
 * The runtime this project is exported on (read when it is saved, not recorded at the render): factory and engine code
 * identity, dependency lock, and the Bun, FFmpeg and Chrome builds. A project exported soon after its render names the
 * render's toolchain; one exported later names the one then in place.
 */
function runtime() {
  const sha = (f) => { try { return require("./util/hash").shortHash(fs.readFileSync(f), 12); } catch { return null; } };
  const run = (cmd, args) => { try { const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 15000, windowsHide: true }); return r.status === 0 ? String(r.stdout || "").split("\n")[0].trim().slice(0, 120) || null : null; } catch { return null; } };
  const pkg = (() => { try { return JSON.parse(fs.readFileSync(path.join(FACTORY_ROOT, "package.json"), "utf8")).version || null; } catch { return null; } })();
  return {
    factory: pkg, node: process.version,
    engineLock: sha(path.join(FACTORY_ROOT, "engine", "bun.lock")) || sha(path.join(FACTORY_ROOT, "engine", "bun.lockb")),
    enginePackage: sha(path.join(FACTORY_ROOT, "engine", "package.json")),
    // (the code that rendered the reel: a commit when the tree is clean, else a dirty marker — versions alone cannot tell two worktrees apart)
    revision: run("git", ["-C", FACTORY_ROOT, "rev-parse", "--short=12", "HEAD"]),
    dirty: (() => { try { const r = spawnSync("git", ["-C", FACTORY_ROOT, "status", "--porcelain"], { encoding: "utf8", timeout: 15000, windowsHide: true }); return r.status === 0 ? String(r.stdout || "").trim().length > 0 : null; } catch { return null; } })(),
    bun: run("bun", ["--version"]), ffmpeg: run("ffmpeg", ["-version"]), chrome: run(require("./util/chrome").googleChrome(), ["--version"]),
  };
}

const NAME = "project.zip";
const DEFAULT_MB = 300;
// The workspace's folders the export keeps; its media, frame sequences and installs are rebuilt, never kept.
const WORKSPACE = ["src", "hf", "target", "out"];
// What a workspace's out/ keeps: the film's plan, look, cues and notes, not its renders.
const OUT = /\.(json|md|txt)$/i;
const SKIP = /^(node_modules|\..*)$/;
// A file over this is the cap's to drop, whatever it is.
const BULK_MB = 25;
// The job's files the export keeps beside the workspace (names under the job folder).
const JOB = /^(storyboard\.json|treatment\.json|treatment\.md|look\.json|brief\.json|voice\.json|voice\.wav|music\.json|sound\.json|captions-pages\.json|captions\.(srt|vtt)|notes\.json|board\.json|references\.json|cues\.json|direction\.md|source\.md|critique\.md|c4\.json|own-music\.json|own-music\.[a-z0-9]{2,4}|reel\.cc0\.mp4)$/;

/** The most a film's project may hold, bytes: the Machine page's setting (0 turns the export off). */
const capBytes = () => Math.round((require("./checkpoints").settings().projectMB ?? DEFAULT_MB) * 1024 * 1024);

function walk(root, rel, keep, out) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const r = `${rel}/${e.name}`;
    if (e.isSymbolicLink() || SKIP.test(e.name)) continue;
    if (e.isDirectory()) walk(root, r, keep, out); else if (e.isFile() && keep(r)) out.push(r);
  }
  return out;
}

/** The files a project holds: [{ name (inside the zip), file, size, bulk }], `bulk` the material and any file over BULK_MB, which the cap may drop. */
function collect(dir, ws = workspaceOf(dir)) {
  const out = [];
  const add = (name, file, bulk = false) => { try { const size = fs.statSync(file).size; out.push({ name, file, size, bulk: bulk || size > BULK_MB * 1024 * 1024 }); } catch { /* gone */ } };
  for (const top of WORKSPACE) for (const r of walk(ws, top, (x) => top !== "out" || (x.split("/").length === 2 && OUT.test(x)) || (top === "out" && /^out\/beats\/.*\.md$/i.test(x) && OUT.test(x)), [])) add(`workspace/${r}`, path.join(ws, r));
  for (const n of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (JOB.test(n)) add(`job/${n}`, path.join(dir, n));
  for (const r of walk(dir, "references", (x) => /\.(md|json)$/i.test(x), [])) add(`job/${r}`, path.join(dir, r));
  // (the channel's brand files the film was staged with: without these, a re-render loses logos or falls back in type)
  for (const sub of ["public/media/brand", "public/fonts/brand"]) for (const r of walk(ws, sub, (x) => !/(^|\/)\.\.($|\/)/.test(x), [])) add(`workspace/${r}`, path.join(ws, r));
  // (the claim evidence a copy revision needs: the checked facts and the read pages behind them)
  for (const r of walk(ws, "research", (x) => /\.md$/i.test(x), [])) add(`workspace/${r}`, path.join(ws, r));
  for (const n of ["facts.json", "facts.checked.json"]) { const f = path.join(ws, n); if (fs.existsSync(f)) add(`workspace/${n}`, f); }
  for (const sub of ["stems", "assets"]) for (const r of walk(dir, sub, () => true, [])) add(`job/${r}`, path.join(dir, r), r.startsWith("assets/") && !r.endsWith("assets.json"));
  // (the runtime the reel was rendered with: a re-render on anything else is a new-environment render)
  try { const data = JSON.stringify(runtime(), null, 2); out.push({ name: "job/runtime.json", data, size: Buffer.byteLength(data) }); } catch { /* the code ships without its toolchain's name */ }
  return out;
}

/**
 * Writes <job>/project.zip from the job and its workspace `ws`: { bytes, left: [names over the cap left out] }, or null
 * when there is nothing to keep (no workspace code, or the export is off). Never throws: a film is never lost to it.
 */
function save(dir, ws = workspaceOf(dir), { force = false } = {}) {
  try {
    const cap = capBytes();
    if (!cap || !fs.existsSync(path.join(ws, "src"))) return null;
    let files = collect(dir, ws);
    const left = [];
    let total = files.reduce((n, f) => n + f.size, 0);
    for (const f of files.filter((x) => x.bulk).sort((a, b) => b.size - a.size)) {
      if (total <= cap) break;
      left.push(f.name);
      total -= f.size;
    }
    files = files.filter((f) => !left.includes(f.name));
    // (small files add up too: when the required remainder still exceeds the cap, refuse with the reason
    // instead of writing an over-cap archive)
    if (total > cap) {
      const error = `the project is ${Math.round(total / 1024 / 1024)} MB, past the ${Math.round(cap / 1024 / 1024)} MB cap even without its biggest originals: raise Machine Project files, or trim the job's media and beats`;
      logger.warn(`Factory: the project export of ${path.basename(dir)} was not written (${error}).`);
      return { bytes: 0, left, error };
    }
    const readme = [`Content Factory project: ${path.basename(dir)}`, "", "workspace/  the film's code, HyperFrames beats, edit plan, look, cues and target (the film is code: a new price, a new line or another frame is a re-render).",
      "job/        the script, narration, music and the stems as mixed, the captions, the notes and the material originals with their licences.",
      "job/runtime.json names the factory, engine lock, Bun, FFmpeg and Chrome builds in place when this project was exported (the render's own, when it was exported soon after): a render on anything else is a new-environment render, and changed output is then the toolchain's, not necessarily the film's.",
      "", "Unzip workspace/ into the job's workspace to render the film again. The material is not staged for you: public/media and footage are rebuilt, never kept, so stage job/assets/ originals into public/media (assets.json records their paths as they were in the original job) or fetch them again from their sources before rendering.",
      ...(left.length ? ["", `Left out over the ${Math.round(cap / 1024 / 1024)} MB cap (re-fetched from their sources, listed in job/assets/assets.json):`, ...left] : [])].join("\n");
    // (never overwrite a fuller archive with a thinner one, but never keep a stale one either: the guard is the
    // archived files' own identity — content hashes, not a bare entry count. Bulk media keeps its size (hashing
    // gigabytes on every automatic save is the slow path); everything else is hashed, so an equal-size source
    // edit refreshes the archive. shortcut: a same-size change inside bulk media alone does not refresh; upgrade
    // to streaming hashes when a bulk file's bytes must also gate.)
    const crcOf = (f) => { try { const raw = f.data !== undefined ? Buffer.from(f.data) : fs.readFileSync(f.file); return require("zlib").crc32(raw) >>> 0; } catch { return null; } };
    const old = fs.existsSync(path.join(dir, NAME)) ? zip.list(path.join(dir, NAME)).entries.filter((e) => e.name !== "README.txt").map((e) => `${e.name}:${e.crc >>> 0}`).sort() : [];
    const cur = files.map((f) => `${f.name}:${f.bulk ? `size${f.size}` : crcOf(f)}`).sort();
    if (!force && old.length && (old.join("\n") === cur.join("\n") || cur.every((c) => old.includes(c)))) return null;
    const { bytes } = zip.write(path.join(dir, NAME), [...files, { name: "README.txt", data: readme }]);
    return { bytes, left };
  } catch (e) {
    logger.warn(`Factory: the project export of ${path.basename(dir)} was not written (${e.message}).`);
    return null;
  }
}

/** What the reel page can hand over for job `dir`: the deliverables that exist, each { file, label }. A
 * writerless variant (reel.nobed.mp4) is listed only with a sidecar binding it to the current reel's bytes. */
function deliverables(dir) {
  const has = (f) => fs.existsSync(path.join(dir, f));
  const twinBound = (() => {
    try {
      if (!has("reel.nobed.mp4")) return false;
      const bound = JSON.parse(fs.readFileSync(path.join(dir, "reel.nobed.json"), "utf8")).reel;
      return !!bound && bound === require("./util/hash").fileHash(path.join(dir, "reel.mp4"))?.sha1;
    } catch { return false; }
  })();
  const files = [["reel.mp4", "The reel"], ["master-clean.mp4", "The film without burned captions"], ...(twinBound ? [["reel.nobed.mp4", "The film without its music bed"]] : []), ["cover.jpg", "The cover"], ["caption.txt", "The caption"], ["captions.srt", "Captions (.srt)"], ["captions.vtt", "Captions (.vtt)"],
    ["stems/voice.wav", "Voice as mixed"], ["stems/music.wav", "Music as mixed"], ["stems/sfx.wav", "Effects as mixed"], [NAME, "The project (a zip: re-render it, change a price or a line)"]];
  return files.filter(([f]) => has(f)).map(([file, label]) => ({ file, label }));
}

/** Removes the oldest films' project.zip under `root` (a jobs folder) one at a time while `still()` says the disk is too full, never a job `keep(name)` names. Returns how many went. */
function pruneOldest(root, still, keep = () => false) {
  const zips = (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((j) => !keep(j)).map((j) => path.join(root, j, NAME)).filter((f) => fs.existsSync(f)).map((f) => ({ f, at: fs.statSync(f).mtimeMs })).sort((a, b) => a.at - b.at);
  let n = 0;
  for (const z of zips) { if (!still()) break; fs.rmSync(z.f, { force: true }); n++; }
  return n;
}

module.exports = { save, collect, deliverables, pruneOldest, NAME };
