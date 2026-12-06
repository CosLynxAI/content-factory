#!/usr/bin/env node
/**
 * The asset vault's filling: the maintainers' tool (it reads its keys from .env). The bundle goes
 * from Google Drive to our backend's own ingest worker (the site's server/vault/ingest.mjs: it downloads at the
 * datacenter's speed and encodes there), so this machine sends only the queue and handles what the host can't:
 *   --submit      selection.json's items, each resolved to its Drive file ids from the inventory's listings
 *                 (rclone lsjson: video.json, latest2026.json, graphics.json), queued on the host (POST /api/vault/ingest);
 *                 archives are left for --archives
 *   --status      where the host's worker is
 *   --archives    the .zip and .rar items, here: rclone into --tmp (at most 10 GB there, never under 15 GB free on its
 *                 disk), opened with bsdtar, encoded by the site's own encoder (server/vault/encode.mjs, --site), pushed
 *                 (resumable, checksummed) and deleted; resumable from state/vault-ingest.json
 *   --coverage    every transition clip without its cover measured (lib/vault.js clipCoverage: its cover per frame, the peak
 *                 second it covers most, the way it travels, its colour) fetched once into the cache and measured, its row
 *                 updated (m.cover, m.peak, m.dir, m.hue), so a search ranks clips by fit and clipCut swaps at the peak
 *   --describe    a local CLIP embedding of every clip's and image's thumbnail the vault holds without one
 *   --captions-dry | --captions [--recaption] [--model <openrouter id>] [--budget 10]
 *                 the vision captions, off unless asked: 16 thumbnails a call, each its own labelled image (a model
 *                 counting the tiles of one grid miscounts, and every caption slides one place), those whose
 *                 names say nothing first, then the kinds agents search most; the spend read from each answer and kept
 *                 in state/vault-ingest.json, stopping at the budget less a margin; -dry prints the estimate only
 *   --mia [--embed | --push]
 *                 the Moving Image Archive (movingimagearchive.com: some 122,000 shots cut from 2,280 public-domain
 *                 films), as rows of kind "footage" held at their source (their files are some 600 GB: never stored by
 *                 us). --mia writes the local index this copy's vault searches beside the host's (lib/vault.js MIA_FILE,
 *                 one line a film: its rights, credit, synopsis and shots, each shot's size and rate read off its video by
 *                 ffprobe, which the vault tells a session so it never stretches an SD shot full-frame), hours: a film is taken only when the
 *                 archive marks it "public_domain" and its own source passes the media gate's licence check
 *                 (lib/grab.js licensedSource: an archive.org item's licenseurl, NASA's own record), as a grabbed file
 *                 must. --embed adds each shot's CLIP embedding and the words it is nearest (SHOT_WORDS, zero-shot on its
 *                 thumbnail, read in memory and never saved), hours. --push sends the embedded films' rows to the host's
 *                 index (after the review), so every copy finds them too: one crawl for both. Polite: MIA_PAGES pages
 *                 and MIA_JOBS thumbnails at once, backing off on 429 and 5xx; resumable (--limit n films)
 * Common: [--selection <json>] [--listings <folder>] [--at <vault url>] [--site <site checkout>] [--limit n] [--only <words>] [--dry]
 *
 * selection.json: an array of items, {items|assets: [...]}, or the triage's groups {<group>: {pack, kind, sub, items}}
 * (a group's fields are its items' defaults). An item: {path | paths | source (Drive path(s) in its folder, a folder
 * path meaning everything under it), folder ("video" | "latest2026" | "graphics"), id? (a Drive file id), kind, sub?,
 * pack, size? (bytes), status? ("keep"; anything else is passed over)}.
 * Keys: FACTORY_OWNER_KEY (the backend), OPENROUTER_API_KEY (the captions only). Neither is ever printed.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");
const { pathToFileURL } = require("url");
const config = require("../config");
const vault = require("../lib/vault");
const { writeJsonAtomic } = require("../lib/util/json");
const { STATE_DIR, userAgent } = require("../lib/util/paths");

const FOLDERS = { video: "video.json", latest2026: "latest2026.json", graphics: "graphics.json" };
const TMP_CAP_GB = 10, MIN_FREE_GB = 15;
const MANIFEST = path.join(STATE_DIR, "vault-ingest.json");
const CHUNK = 960 * 1024; // (the host's front nginx takes bodies under 1 MB only: 413 above)
const GB = 1024 ** 3;
const ARCHIVE = /\.(zip|rar|7z)$/i;

const dirBytes = (d) => { let n = 0; const walk = (x) => { for (const e of fs.readdirSync(x, { withFileTypes: true })) { const f = path.join(x, e.name); if (e.isDirectory()) walk(f); else try { n += fs.statSync(f).size; } catch { /* gone */ } } }; try { walk(d); } catch { /* none */ } return n; };
const freeBytes = (d) => { const s = fs.statfsSync(d); return s.bavail * s.bsize; };
const EMPTY = () => ({ archives: {}, shas: {}, captions: { spent: 0, calls: 0 } });
const loadManifest = () => { try { return { ...EMPTY(), ...JSON.parse(fs.readFileSync(MANIFEST, "utf8")) }; } catch { return EMPTY(); } };
const saveManifest = (m) => writeJsonAtomic(MANIFEST, m);

/** The selection's items, each with its group's defaults and a stable key. */
function itemsOf(sel) {
  const groups = Array.isArray(sel) ? [{ items: sel }] : Array.isArray(sel.items || sel.assets) ? [{ items: sel.items || sel.assets }] : Object.values(sel).filter((g) => g && Array.isArray(g.items));
  const out = [];
  for (const g of groups) for (const it of g.items) {
    const x = { pack: g.pack, kind: g.kind, sub: g.sub, folder: g.folder, ...it };
    if (x.status && x.status !== "keep") continue;
    const s = it.source && typeof it.source === "object" ? it.source : null;
    if (s) {
      // the final merge's item: its own id (not a Drive id) and its Drive file(s), or one member of an archive on the Drive
      const parts = s.type === "archive" ? [{ file_id: s.archive_file_id, path: s.archive_path }] : it.parts?.length ? it.parts : [].concat(s.file_ids || s.file_id).map((file_id) => ({ file_id, path: s.path }));
      out.push({ ...x, id: undefined, folder: s.drive, paths: parts.map((p) => p.path), drive: parts.map((p) => ({ id: p.file_id, path: p.path })), member: s.member || s.member_dir, key: `sel:${it.id}` });
      continue;
    }
    const paths = [].concat(x.paths || x.path || x.source || []).filter(Boolean);
    if (!paths.length && !x.id) continue;
    out.push({ ...x, paths, key: x.id ? `id:${x.id}` : `${x.folder || ""}:${paths.join("|")}` });
  }
  return out;
}

/** Each folder's listing as {byPath: Map(path -> {path, id, size}), files} (rclone lsjson -R). */
function listings(dir) {
  const out = {};
  for (const [folder, file] of Object.entries(FOLDERS)) {
    let rows;
    try { rows = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")); } catch { continue; }
    const files = rows.filter((r) => !r.IsDir && r.ID).map((r) => ({ path: r.Path, id: r.ID, size: r.Size }));
    out[folder] = { byPath: new Map(files.map((f) => [f.path, f])), files };
  }
  return out;
}
/** An item's files as the host's worker takes them: [{id, rel, size}] (a folder path: every file under it); [] when the listings don't hold it. */
function filesOf(item, lists) {
  if (item.drive) return item.drive.map((f) => ({ id: f.id, rel: path.posix.basename(f.path), size: lists[item.folder]?.byPath.get(f.path)?.size || 0 }));
  if (item.id) return [{ id: item.id, rel: path.posix.basename(String(item.name || item.paths[0] || item.id)), size: Number(item.size) || 0 }];
  const l = lists[item.folder];
  if (!l) return [];
  return item.paths.flatMap((p) => {
    const one = l.byPath.get(p);
    if (one) return [{ id: one.id, rel: path.posix.basename(p), size: one.size }];
    const dir = p.replace(/\/$/, "");
    return l.files.filter((f) => f.path.startsWith(`${dir}/`)).map((f) => ({ id: f.id, rel: path.posix.join(path.posix.basename(dir), f.path.slice(dir.length + 1)), size: f.size }));
  });
}
const isArchive = (item) => item.kind === "archive" || [...item.paths, String(item.name || "")].some((p) => ARCHIVE.test(p));

// ---- the backend ----

async function req(at, rel, init = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(`${at}/${rel}`, { ...init, headers: { Authorization: `Bearer ${config.keys.owner}`, ...init.headers }, signal: AbortSignal.timeout(10 * 60 * 1000) });
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, attempt * 5000));
    }
  }
}
const getJson = async (at, rel) => { const res = await req(at, rel); if (!res.ok) throw new Error(`${rel}: HTTP ${res.status} ${(await res.text()).trim().slice(0, 200)}`); return res.json(); };
/** A file up to `rel` (vault/<pack>/<sha>.<ext> or thumbs/<sha>.jpg): skipped when the backend has it, else in 64 MB parts, going on from where a 409 says. */
async function upload(at, file, rel) {
  const size = fs.statSync(file).size;
  const head = await req(at, `upload/${rel}`, { method: "HEAD" });
  if (head.status === 200 && Number(head.headers.get("content-length")) === size) return "had";
  const sha = path.basename(rel).replace(/\.[^.]+$/, "");
  const fd = fs.openSync(file, "r");
  try {
    for (let start = 0; start < size;) {
      const end = Math.min(size, start + CHUNK) - 1;
      const body = Buffer.alloc(end - start + 1);
      fs.readSync(fd, body, 0, body.length, start);
      const res = await req(at, `upload/${rel}`, { method: "PUT", body, headers: { "X-Content-SHA256": sha, "Content-Range": `bytes ${start}-${end}/${size}` } });
      if (res.status === 201) return "sent";
      if (res.status === 202) { start = end + 1; continue; }
      if (res.status === 409 || (res.status === 400 && res.headers.get("x-upload-offset"))) { start = Number(res.headers.get("x-upload-offset")) || 0; continue; }
      throw new Error(`upload ${rel}: HTTP ${res.status} ${(await res.text()).trim().slice(0, 200)}`);
    }
  } finally { fs.closeSync(fd); }
  throw new Error(`upload ${rel}: the backend never confirmed it`);
}
async function postRows(at, rows) {
  // (in bodies under CHUNK: the host's front nginx refuses 1 MB, and 500 rows with embeddings can pass it)
  for (let i = 0; i < rows.length;) {
    let n = Math.min(500, rows.length - i);
    while (n > 1 && JSON.stringify(rows.slice(i, i + n)).length > CHUNK) n = Math.ceil(n / 2);
    const res = await req(at, "index", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: rows.slice(i, i + n) }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.refused?.length) throw new Error(`index: HTTP ${res.status} ${JSON.stringify(j.refused || j).slice(0, 300)}`);
    i += n;
  }
}
/** Every row the backend holds still missing `missing` ("emb", "caption" or "peak": a measured cover), page by page. */
async function rowsMissing(at, missing) {
  const out = [];
  for (let after = ""; ;) {
    const { rows } = await getJson(at, `rows?missing=${missing}&n=2000${after ? `&after=${encodeURIComponent(after)}` : ""}`);
    out.push(...rows);
    if (rows.length < 2000) return out;
    after = rows[rows.length - 1].id;
  }
}
/** A row's thumbnail into `file`. */
async function thumbTo(at, id, file) {
  const res = await req(at, `thumb/${id}`);
  if (!res.ok) throw new Error(`thumb ${id}: HTTP ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

// ---- --submit ----

async function submit(items, lists, o) {
  const queue = [], archives = [], missing = [];
  for (const item of items) {
    if (isArchive(item)) { archives.push(item); continue; }
    const files = filesOf(item, lists);
    if (!files.length) { missing.push(item.key); continue; }
    queue.push({ key: item.key, pack: item.pack || "misc", kind: item.kind || "", sub: item.sub || "", files });
  }
  const bytes = queue.reduce((n, q) => n + q.files.reduce((a, f) => a + (Number(f.size) || 0), 0), 0);
  console.log(`submit: ${queue.length} item(s), ${queue.reduce((n, q) => n + q.files.length, 0)} file(s), ${(bytes / GB).toFixed(1)} GB of originals for the host; ${archives.length} archive(s) for --archives here; ${missing.length} not in the listings${missing.length ? ` (${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ", ..." : ""})` : ""}`);
  if (o.dry) return;
  for (let i = 0; i < queue.length; i += 2000) {
    const res = await req(o.at, "ingest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: queue.slice(i, i + 2000) }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`ingest: HTTP ${res.status} ${JSON.stringify(j).slice(0, 300)}`);
    if (j.refused?.length) console.log(`  refused: ${j.refused.slice(0, 5).join("; ")}`);
    console.log(`  the host's queue holds ${j.queued} item(s)`);
  }
}

// ---- --archives ----

async function archiveItem(item, lists, m, o, enc) {
  const work = path.join(o.tmp, crypto.createHash("sha1").update(item.key).digest("hex").slice(0, 16));
  const files = filesOf(item, lists);
  if (!files.length) throw new Error("not in the listings");
  const want = files.reduce((n, f) => n + (Number(f.size) || 0), 0);
  const used = dirBytes(path.dirname(o.tmp));
  if (used + want * 2.2 > TMP_CAP_GB * GB) throw new Error(`it needs ${((want * 2.2) / GB).toFixed(1)} GB and the temp space holds ${(used / GB).toFixed(1)} of ${TMP_CAP_GB} GB`);
  if (freeBytes(o.tmp) - want * 2.2 < MIN_FREE_GB * GB) throw new Error(`the disk would go under ${MIN_FREE_GB} GB free`);
  const rows = [];
  try {
    const into = path.join(work, "in");
    fs.mkdirSync(into, { recursive: true });
    for (const f of files) {
      const r = spawnSync("rclone", ["backend", "copyid", "gdrive:", f.id, `${into}/`], { encoding: "utf8", windowsHide: true });
      if (r.status !== 0) throw new Error(`rclone: ${String(r.stderr).trim().split("\n").pop()}`);
    }
    // (Windows' bsdtar reads zip and rar; 7z too where it is installed)
    const tar = process.platform === "win32" ? path.join(process.env.SystemRoot || "C:/Windows", "System32", "tar.exe") : "bsdtar";
    for (const a of enc.walkFiles(into).filter((x) => ARCHIVE.test(x))) {
      const out = `${a}.d`;
      fs.mkdirSync(out, { recursive: true });
      if (spawnSync(tar, ["-xf", a, "-C", out], { windowsHide: true }).status !== 0 && spawnSync("7z", ["x", "-y", `-o${out}`, a], { windowsHide: true }).status !== 0) throw new Error(`${path.basename(a)} could not be opened`);
      fs.rmSync(a, { force: true });
    }
    // (an item naming one member of its archive takes only that file or sequence)
    for (const unit of enc.unitsOf(into).filter((u) => !item.member || u.rel.replace(/\\/g, "/").includes(item.member))) {
      const base = path.join(work, "out", crypto.createHash("sha1").update(unit.rel).digest("hex").slice(0, 12));
      fs.mkdirSync(path.dirname(base), { recursive: true });
      let got;
      // (this machine's every core, and x264's medium preset: here the network is the limit, not the CPU)
      try { got = await enc.prepare({ threads: 0, preset: "medium" }, item, unit, base); } catch (e) { console.log(`  skip ${unit.rel}: ${e.message}`); continue; }
      if (!got) continue;
      if (m.shas[got.row.sha256]) { console.log(`  same as ${m.shas[got.row.sha256]}: ${unit.rel}`); continue; }
      if (o.dry) { console.log(`  would push ${got.row.id} (${got.row.kind}, ${(got.row.m.bytes / 1e6).toFixed(1)} MB)`); continue; }
      await upload(o.at, got.file, got.row.file);
      await upload(o.at, got.thumb, got.row.thumb);
      await postRows(o.at, [got.row]);
      m.shas[got.row.sha256] = got.row.id;
      rows.push(got.row.id);
    }
    return rows;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

// ---- --describe: CLIP ----

let clipModel = null;
async function clipVec(img) {
  clipModel ??= (async () => {
    const tf = await import("@huggingface/transformers");
    tf.env.cacheDir = path.join(STATE_DIR, "models");
    // (two threads: it runs for hours beside the factory's own work)
    const [processor, model] = await Promise.all([tf.AutoProcessor.from_pretrained(vault.CLIP), tf.CLIPVisionModelWithProjection.from_pretrained(vault.CLIP, { dtype: "q8", device: "cpu", session_options: { intraOpNumThreads: 2 } })]);
    return { tf, processor, model };
  })();
  const { tf, processor, model } = await clipModel;
  const pic = img instanceof Blob ? await tf.RawImage.fromBlob(img) : await tf.RawImage.read(img);
  const { image_embeds } = await model(await processor(pic));
  // (its colour: the mean spread of each sampled pixel's channels; under 12 of 255 reads as black and white)
  let spread = 0, n = 0;
  for (let k = 0; pic.channels >= 3 && k < pic.data.length; k += pic.channels * 7, n++) spread += Math.max(pic.data[k], pic.data[k + 1], pic.data[k + 2]) - Math.min(pic.data[k], pic.data[k + 1], pic.data[k + 2]);
  return { emb: vault.packVec(image_embeds.data), w: pic.width, h: pic.height, grey: !n || spread / n < 12 };
}
// (a sound's waveform or a LUT's test card has no picture to embed or caption)
const PICTURE = /\.(mp4|webm|png|jpe?g)$/i;
async function describe(o) {
  const rows = (await rowsMissing(o.at, "emb")).filter((r) => PICTURE.test(r.file));
  console.log(`describe: ${rows.length} clip(s) and image(s) without a CLIP embedding`);
  const tmp = path.join(o.tmp, "describe");
  fs.mkdirSync(tmp, { recursive: true });
  let batch = [];
  for (const [i, r] of rows.entries()) {
    const f = path.join(tmp, `${r.id}.jpg`);
    try { r.emb = (await clipVec(await thumbTo(o.at, r.id, f))).emb; batch.push(r); } catch (e) { console.log(`  ${r.id}: ${e.message}`); }
    fs.rmSync(f, { force: true });
    if (batch.length >= 200 || i === rows.length - 1) { if (batch.length && !o.dry) await postRows(o.at, batch); batch = []; console.log(`  ${i + 1} of ${rows.length}`); }
  }
}

// ---- --coverage ----

/** Every transition row without a measured peak: fetched, measured (clipCoverage) and sent back with its measures. */
async function coverage(o) {
  const rows = (await rowsMissing(o.at, "peak")).filter((r) => r.kind === "transition" && /\.(mp4|webm|mov)$/i.test(r.file));
  console.log(`coverage: ${rows.length} transition clip(s) without their cover measured`);
  let batch = [], done = 0;
  for (const [i, r] of rows.entries()) {
    try {
      const c = vault.clipCoverage(await vault.cachedFile(r.id, { at: o.at }));
      if (c) { batch.push({ ...r, m: { ...r.m, ...c } }); done++; } else console.log(`  ${r.id}: its frames cannot be read`);
    } catch (e) { console.log(`  ${r.id}: ${e.message}`); }
    if (batch.length >= 50 || i === rows.length - 1) { if (batch.length && !o.dry) await postRows(o.at, batch); batch = []; console.log(`  ${i + 1} of ${rows.length}`); }
  }
  console.log(`coverage: ${done} measured${o.dry ? " (dry: nothing sent)" : ""}`);
}

// ---- --captions ----

const BLAND = /^(element|elements|clip|file|layer|comp|final|render|untitled|copy|new|video|image|asset|pack|bundle|preview|footage|overlay|transition|sfx|sound|mov|mp4|png|v\d+|[a-z]{1,2}|\d+)$/i;
const MOST_SEARCHED = /cut-?out|overlay|transition|vfx|sticker|element/i;
const saysNothing = (r) => String(r.name || "").split(/\s+/).every((w) => BLAND.test(w));
/** Pictured rows without a caption: those whose names say nothing first, then the kinds agents search most. */
function captionQueue(rows, all = false) {
  const rank = (r) => (saysNothing(r) ? 0 : MOST_SEARCHED.test(`${r.kind} ${r.sub}`) ? 1 : 2);
  return rows.filter((r) => (all || !r.caption) && PICTURE.test(r.file)).map((r) => [rank(r), r]).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}
const PER_GRID = 16;
const CAPTION_PROMPT = (n) => `These are ${n} thumbnails of video-editing assets (overlays, transitions, effects, cut-outs, textures, backgrounds), each its own image after its label "Image <number>" (1-${n}); a checkerboard is transparency; a clip's thumbnail shows 8 of its frames. For each image, one line exactly: <its number> | <what it shows, under 15 words, concrete: subject, motion, style, colour> | <3-6 lowercase search tags, comma-separated>. Nothing else.`;

async function pricing(model) {
  const res = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(20000) });
  const x = ((await res.json()).data || []).find((d) => d.id === model);
  if (!x) throw new Error(`OpenRouter lists no model ${model}: pass --model <a vision model id>`);
  return { prompt: Number(x.pricing?.prompt) || 0, completion: Number(x.pricing?.completion) || 0, image: Number(x.pricing?.image) || 0 };
}
/** Estimated USD of one call: each image (its own price, if any, and about 300 input tokens), the prompt and about 30 output tokens an asset. */
const callCost = (p) => PER_GRID * (p.image + 300 * p.prompt) + 150 * p.prompt + PER_GRID * 30 * p.completion;

async function captions(m, o) {
  const queue = captionQueue(await rowsMissing(o.at, o.recaption ? "" : "caption"), o.recaption);
  const p = await pricing(o.model);
  const per = callCost(p);
  const room = Math.max(0, o.budget - 0.5 - (m.captions.spent || 0));
  const calls = Math.ceil(queue.length / PER_GRID), affordable = Math.floor(room / per);
  console.log(`captions: ${queue.length} clip(s) and image(s) without one (${queue.filter(saysNothing).length} whose names say nothing); ${o.model} at about $${per.toFixed(5)} a call of ${PER_GRID}; all of them: ${calls} call(s), about $${(calls * per).toFixed(2)}; spent so far $${(m.captions.spent || 0).toFixed(2)} of $${o.budget}: the rest covers about ${Math.min(queue.length, affordable * PER_GRID)} asset(s).`);
  if (o.dry) return;
  if (!config.keys.openrouter) throw new Error("OPENROUTER_API_KEY is not set");
  const grid = path.join(o.tmp, "grid");
  fs.mkdirSync(grid, { recursive: true });
  for (let i = 0; i < queue.length; i += PER_GRID) {
    if ((m.captions.spent || 0) + per > o.budget - 0.5) { console.log(`captions: stopped at $${m.captions.spent.toFixed(2)} (the budget is $${o.budget}, less a margin)`); break; }
    const batch = queue.slice(i, i + PER_GRID);
    const images = [];
    for (const [k, r] of batch.entries()) {
      const file = await thumbTo(o.at, r.id, path.join(grid, "thumb.jpg"));
      images.push({ type: "text", text: `Image ${k + 1}` }, { type: "image_url", image_url: { url: `data:image/jpeg;base64,${fs.readFileSync(file).toString("base64")}` } });
    }
    const res = await fetch(`${String(config.advanced.openrouterBaseUrl).replace(/\/+$/, "")}/chat/completions`, {
      method: "POST", signal: AbortSignal.timeout(120000),
      headers: { Authorization: `Bearer ${config.keys.openrouter}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: o.model, usage: { include: true }, max_tokens: 1200, messages: [{ role: "user", content: [{ type: "text", text: CAPTION_PROMPT(batch.length) }, ...images] }] }),
    });
    const j = await res.json().catch(() => ({}));
    // (what it cost, as OpenRouter bills it; the estimate when an answer gives none, so the cap still holds)
    const cost = Number(j.usage?.cost);
    m.captions.spent = (m.captions.spent || 0) + (Number.isFinite(cost) ? cost : per);
    m.captions.calls = (m.captions.calls || 0) + 1;
    m.captions.model = o.model;
    saveManifest(m);
    if (!res.ok) { console.log(`captions: HTTP ${res.status}: ${JSON.stringify(j.error || j).slice(0, 200)}`); break; }
    const text = String(j.choices?.[0]?.message?.content || "");
    const done = [];
    for (const l of text.split("\n")) {
      const mm = /^\s*(\d+)\s*\|\s*([^|]+?)\s*\|\s*(.+)$/.exec(l);
      const r = mm && batch[Number(mm[1]) - 1];
      if (!r) continue;
      r.caption = mm[2].slice(0, 300);
      r.tags = mm[3].split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 8);
      done.push(r);
    }
    // (an answer none of whose lines reads is a prompt or model problem: stop before spending more on it)
    if (!done.length) { console.log(`captions: stopped: no line of the answer read as "<n> | caption | tags": ${JSON.stringify(text.slice(0, 300))}`); break; }
    await postRows(o.at, done);
    console.log(`captions: ${done.length} of ${batch.length} captioned; $${m.captions.spent.toFixed(3)} spent`);
  }
  fs.rmSync(grid, { recursive: true, force: true });
}

// ---- --mia: the Moving Image Archive ----

const MIA = "https://www.movingimagearchive.com";
const MIA_JOBS = 4;
// (film pages read at once by --mia, films between the embeddings' saves, and the most one shot may take)
const MIA_PAGES = 4, EMBED_EVERY = 25, SHOT_DEADLINE = 20 * 60_000;
// What an archival shot may show, for the words of its caption and tags (CLIP zero-shot on its thumbnail): the
// people, places, things and kinds of picture agents search footage by.
const SHOT_WORDS = `man, woman, child, children playing, baby, old man, old woman, family, couple, crowd, audience, soldiers, soldiers marching,
sailors, police officer, factory workers, farmer, scientist in a laboratory, doctor, nurse, patient in a hospital bed, students in a classroom, teacher at a blackboard,
office workers, secretary typing, businessmen in a meeting, politician giving a speech, cheering crowd, protest, parade, marching band, athletes, boxing match,
football game, baseball game, swimmers, dancers, couple dancing, singer, orchestra, band playing music, clown, cowboy, housewife in a kitchen, family at dinner,
people shopping, people on a beach, wedding, funeral, church service, pilot, astronaut, telephone operator, mechanic, cook, waiter, salesman, judge in a courtroom,
face close-up, hands close-up, eyes close-up, person smoking, person talking on the telephone, person reading, person writing, person sleeping, people laughing,
people kissing, people fighting, person running, person walking, people waving, people eating, people drinking, people exercising, person driving a car,
cat, dog, horse, cows, sheep, pigs, chickens, birds, flock of birds flying, fish, insects, bees, monkey, elephant, lion, bear, snake, deer,
vintage car, city traffic, truck, bus, streetcar, train, steam locomotive, subway train, airplane, jet plane, helicopter, airship, ship, ocean liner, sailboat,
submarine, rocket launch, tank, motorcycle, bicycle, horse-drawn carriage, tractor, city street, skyscrapers, city skyline, small town main street,
suburban houses, farm field, wheat harvest, desert, mountains, forest, river, lake, waterfall, ocean waves, beach, snow, ice, jungle, harbor, docks,
airport, railway station, highway, bridge, factory interior, assembly line, steel mill, molten metal, oil well, power plant, dam, mine, construction site,
laboratory, hospital, classroom, office, kitchen, living room, bedroom, bathroom, supermarket, store, restaurant, bar, theater stage, church, courtroom,
prison, military base, battlefield, ruins, bombed city, outer space, the moon, planet earth from space, sky with clouds, sunset, night city lights,
explosion, fire, smoke, mushroom cloud, flood, storm, tornado, rain, lightning, fireworks, machinery, gears, computer, television set, radio, telephone,
typewriter, camera, newspaper, books, money, coins, food, cake, bottles, guns, cannon, flags, clock, globe, test tubes, microscope, injection, robot,
electric sparks, light bulbs, neon signs, billboard, advertisement, product commercial, cooking, sewing, welding, harvesting crops, fishing, swimming,
skiing, ice skating, title card with text, intertitle, credits text on screen, animated cartoon, animated diagram, chart, map, drawing, newspaper headline,
microscope view, x-ray, underwater, aerial view, silhouette, night scene, wide landscape, interior room, empty street, black screen, film leader, color bars`
  .split(",").map((w) => w.trim()).filter(Boolean);

/** A shot's {w, h, fps} read off its video at its address (ffprobe reads its header), null when it cannot be read. */
const probeShot = (url) => new Promise((resolve) => require("child_process").execFile("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "json", "-user_agent", userAgent(), url],
  { encoding: "utf8", timeout: 30_000, windowsHide: true }, (err, out) => {
    try {
      const s = JSON.parse(err ? "" : out).streams[0], [n, d] = String(s.r_frame_rate).split("/").map(Number);
      resolve(s.width > 0 && s.height > 0 ? { w: s.width, h: s.height, ...(n > 0 && d > 0 ? { fps: Math.round((n / d) * 100) / 100 } : {}) } : null);
    } catch { resolve(null); }
  }));
// (the network of a shot's probe: a test's stand-in)
const io = { probe: probeShot };

const miaGet = async (rel, { rsc = false, blob = false } = {}) => {
  for (let attempt = 1; ; attempt++) {
    let res = null;
    try { res = await fetch(rel.startsWith("http") ? rel : `${MIA}${rel}`, { headers: { "User-Agent": userAgent(), ...(rsc ? { RSC: "1" } : {}) }, signal: AbortSignal.timeout(60_000) }); } catch { /* down: backed off below */ }
    if (res?.ok) return blob ? res.blob() : rsc ? res.text() : res.json();
    // (a 404 or a refusal is an answer; a 429, a 5xx or no answer is waited out: 10 s, 20 s ... at most 5 minutes, 8 tries)
    if ((res && res.status < 500 && res.status !== 429) || attempt >= 8) throw new Error(`${rel}: ${res ? `HTTP ${res.status}` : "no answer"}`);
    await new Promise((r) => setTimeout(r, Math.min(300_000, 10_000 * 2 ** (attempt - 1))));
  }
};

/** Every film the archive lists: [{slug, title, year, shotCount}]. */
async function miaSources() {
  const out = [];
  for (let offset = 0; ; offset += 100) {
    const j = await miaGet(`/api/sources?sort=alpha&direction=asc&offset=${offset}&limit=100`);
    out.push(...j.sources);
    if (!j.hasMore) return out;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/**
 * A film's page as its props: {title, year, synopsis, metadata: {creator, original_collection, source_date, source_url,
 * public_domain_status}, clips: [...]}, read from its React Server Component payload (the page has no JSON endpoint;
 * the shape mcp-movingimagearchive reads, github.com/JoaquimCassano/mcp-movingimagearchive), or null.
 */
function miaFilm(payload) {
  // Rows are `<hexId>:<json>\n`, except text rows `<hexId>:T<hexByteLen>,<raw text>` (no newline), which a "$<hexId>" string points at.
  const buf = Buffer.from(String(payload), "utf8");
  const rows = new Map();
  for (let i = 0; i < buf.length;) {
    const colon = buf.indexOf(0x3a, i);
    if (colon < 0) break;
    const id = buf.toString("utf8", i, colon);
    if (buf[colon + 1] === 0x54) {
      const comma = buf.indexOf(0x2c, colon);
      const len = parseInt(buf.toString("utf8", colon + 2, comma), 16);
      rows.set(id, buf.toString("utf8", comma + 1, comma + 1 + len));
      i = comma + 1 + len;
      continue;
    }
    let nl = buf.indexOf(0x0a, colon);
    if (nl < 0) nl = buf.length;
    try { rows.set(id, JSON.parse(buf.toString("utf8", colon + 1, nl))); } catch { /* module and hint rows are not JSON */ }
    i = nl + 1;
  }
  const stack = [...rows.values()];
  while (stack.length) {
    const v = stack.pop();
    if (Array.isArray(v)) stack.push(...v);
    else if (v && typeof v === "object") {
      if (Array.isArray(v.clips) && "sourceUrl" in v) {
        for (const [k, x] of Object.entries(v)) { const ref = typeof x === "string" && /^\$([0-9a-f]+)$/.exec(x); if (ref && typeof rows.get(ref[1]) === "string") v[k] = rows.get(ref[1]); }
        return v;
      }
      stack.push(...Object.values(v));
    }
  }
  return null;
}

/**
 * A film's licence by its own source (the archive's `source_url`), read as the media gate reads a grabbed file's
 * (lib/grab.js licensedSource): "public domain", "CC0" or "CC BY <version>"; null for a source the gate cannot read.
 * Throws for one whose own licence is not free.
 */
async function miaLicence(sourceUrl) {
  const s = String(sourceUrl || "");
  const ia = /^https?:\/\/(?:www\.)?archive\.org\/details\/([^/?#]+)/i.exec(s)?.[1];
  const nasa = /^https?:\/\/images\.nasa\.gov\/details\/([^/?#]+)/i.exec(s)?.[1];
  // (the gate reads a file's address: a file of the item stands for it)
  const at = ia ? `https://archive.org/download/${ia}/film.mp4` : nasa ? `https://images-assets.nasa.gov/video/${nasa}/film.mp4` : s;
  const got = /^https?:\/\//i.test(at) ? await require("../lib/grab").licensedSource(at) : null;
  const l = String(got?.licence || "");
  const by = /licenses\/by\/(\d\.\d)/i.exec(l) || /^cc by (\d\.\d)$/i.exec(l);
  return !got ? null : /publicdomain\/zero|^cc0$/i.test(l) ? "CC0" : by ? `CC BY ${by[1]}` : /public ?domain|^pdm$/i.test(l) ? "public domain" : null;
}

let shotVecs = null;
/** SHOT_WORDS as CLIP text embeddings (int8, as the vault packs them), once. */
async function shotWordVecs() {
  shotVecs ??= Promise.all(SHOT_WORDS.map(async (w) => Int8Array.from(Buffer.from(await vault.textVec(`an old film still of ${w}`, { wait: true }), "base64"))));
  return shotVecs;
}
/** The SHOT_WORDS a thumbnail's embedding is nearest, best first: the top one, and the next while they stay within reach of it (at most 6). */
function nearestWords(emb, vecs) {
  const v = Int8Array.from(Buffer.from(emb, "base64"));
  const scored = vecs.map((t, i) => { let s = 0; for (let k = 0; k < t.length; k++) s += t[k] * v[k]; return [SHOT_WORDS[i], s / (127 * 127)]; }).sort((a, b) => b[1] - a[1]);
  return scored.filter(([, s], i) => i === 0 || (i < 6 && s >= scored[0][1] - 0.02)).map(([w]) => w);
}

/**
 * --mia: every film the archive lists, its rights read (the archive's own mark, then its own source by the media gate)
 * and, when free, its shots: one line a film in the local index (lib/vault.js MIA_FILE), which this copy's vault
 * searches beside the host's. No model or thumbnail, but each shot's header is read (probeShot: its size and rate). A film in the file is done; one left out
 * (its rights, or a failure) is asked again each run.
 */
async function mia(m, o) {
  // (an hour or hours beside the factory's own work: below its priority)
  try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here: normal priority */ }
  m.mia ??= {};
  m.mia.skipped ??= {};
  m.mia.failed ??= {};
  const films = await miaSources();
  const have = new Set(vault.localFilms().map((f) => f.slug));
  const todo = films.filter((f) => !have.has(f.slug)).slice(0, Number(o.limit) || Infinity);
  console.log(`mia: ${films.length} films, ${films.reduce((n, f) => n + f.shotCount, 0)} shots; ${have.size} films in ${vault.MIA_FILE}, ${todo.length} to read this run${o.dry ? " (dry: nothing is written)" : ""}`);
  fs.mkdirSync(path.dirname(vault.MIA_FILE), { recursive: true });
  // (a line cut by a crash mid-write is ended, so the next line starts on its own)
  try { if (!o.dry && !fs.readFileSync(vault.MIA_FILE, "utf8").endsWith("\n")) fs.appendFileSync(vault.MIA_FILE, "\n"); } catch { /* no file yet */ }
  let next = 0;
  await Promise.all(Array.from({ length: MIA_PAGES }, async () => {
    for (let i = next++; i < todo.length; i = next++) {
      const f = todo[i];
      try {
        const film = miaFilm(await miaGet(`/sources/${f.slug}`, { rsc: true }));
        if (!film) throw new Error("its page held no film");
        const rights = film.metadata?.public_domain_status;
        // (only what the archive itself marks public domain: anything else, or nothing, is left out)
        let licence = null, why = rights === "public_domain" ? "" : `the archive marks it ${rights || "with no rights"}`;
        if (!why) try { licence = await miaLicence(film.metadata?.source_url); why = licence ? "" : `its source (${film.metadata?.source_url || "none named"}) states no licence the media gate can read`; } catch (e) { why = e.message; }
        if (why) { m.mia.skipped[f.slug] = why.slice(0, 300); delete m.mia.failed[f.slug]; console.log(`skip  ${f.slug}: ${m.mia.skipped[f.slug]}`); continue; }
        const md = film.metadata || {};
        const line = {
          slug: f.slug, licence,
          film: { title: film.title, year: film.year, synopsis: film.synopsis, metadata: { creator: md.creator, original_collection: md.original_collection, source_date: md.source_date, source_url: md.source_url } },
          clips: [...film.clips].sort((a, b) => a.position - b.position).map((c) => ({ id: c.id, durationSeconds: c.durationSeconds, aspectRatio: c.aspectRatio, colorMode: c.colorMode, videoUrl: c.videoUrl, thumbnailUrl: c.thumbnailUrl })),
        };
        // (each shot's own size and rate, one at a time: a film's shots share the archive's polite pace; a shot that does not read has none)
        for (const c of line.clips) Object.assign(c, await io.probe(c.videoUrl));
        if (o.dry) { console.log(`  ${f.slug} | ${licence} | ${line.clips.length} shots`); continue; }
        // (one write a line: two workers' lines never interleave)
        fs.appendFileSync(vault.MIA_FILE, `${JSON.stringify(line)}\n`);
        delete m.mia.failed[f.slug];
        delete m.mia.skipped[f.slug];
        console.log(`done  ${f.slug}: ${line.clips.length} shot(s)`);
      } catch (e) {
        m.mia.failed[f.slug] = String(e.message).slice(0, 300);
        console.log(`FAILED ${f.slug}: ${e.message}`);
      } finally {
        if (!o.dry) saveManifest(m);
      }
    }
  }));
  const local = vault.localFilms();
  console.log(`mia: ${local.length} films, ${local.reduce((n, f) => n + f.clips.length, 0)} shots in the local index; ${Object.keys(m.mia.skipped).length} films left out by their rights, ${Object.keys(m.mia.failed).length} failed (run again to retry)`);
}

/**
 * --mia --embed: each shot of the local index without one gets its thumbnail's CLIP embedding, size, colour and the
 * SHOT_WORDS it is nearest (the thumbnail read in memory, never saved), for vault_similar, the search when the
 * archive's own does not answer, and the host's index after the review. Hours; resumable: the file is rewritten
 * (atomically) every EMBED_EVERY films.
 */
async function miaEmbed(m, o) {
  try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* normal priority */ }
  const vecs = await shotWordVecs();
  const films = vault.localFilms();
  const todo = films.filter((f) => f.clips.some((c) => !c.seen)).slice(0, Number(o.limit) || Infinity);
  console.log(`mia embed: ${films.length} films in the local index, ${todo.length} with shots to embed this run`);
  const save = () => {
    const tmp = `${vault.MIA_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, films.map((f) => `${JSON.stringify(f)}\n`).join(""));
    require("../lib/util/json").retryBusy(() => fs.renameSync(tmp, vault.MIA_FILE));
  };
  let since = 0;
  for (const f of todo) {
    const clips = f.clips.filter((c) => !c.seen);
    let next = 0;
    try {
      await Promise.all(Array.from({ length: MIA_JOBS }, async () => {
        for (let i = next++; i < clips.length; i = next++) {
          // (a deadline past miaGet's whole back-off: one stalled body read or decode froze a run for 45 min with no timer left)
          let timer;
          const seen = await Promise.race([
            (async () => clipVec(await miaGet(clips[i].thumbnailUrl, { blob: true })))(),
            new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${clips[i].thumbnailUrl}: no answer in ${SHOT_DEADLINE / 60_000} min`)), SHOT_DEADLINE); }),
          ]).finally(() => clearTimeout(timer));
          seen.words = nearestWords(seen.emb, vecs);
          clips[i].seen = seen;
        }
      }));
      console.log(`embedded ${f.slug}: ${clips.length} shot(s)`);
    } catch (e) { console.log(`FAILED ${f.slug}: ${e.message} (its other shots keep what they have)`); }
    if (!o.dry && ++since >= EMBED_EVERY) { save(); since = 0; }
  }
  if (!o.dry && since) save();
}

/**
 * --mia --push (after the review, once the host is deployed): the local index's embedded films sent to the host's
 * index as vault rows held at their source, so every copy finds them too; a film with a shot not yet embedded
 * waits for --embed. The ones sent are kept in state/vault-ingest.json.
 */
async function miaPush(m, o) {
  m.mia ??= {};
  m.mia.pushed ??= {};
  for (const f of vault.localFilms()) {
    if (m.mia.pushed[f.slug] || f.clips.some((c) => !c.seen)) continue;
    const rows = f.clips.map((c, i) => vault.miaRow(f.film, f.slug, c, i + 1, f.clips.length, c.seen, f.licence));
    if (o.dry) { console.log(`  ${f.slug}: ${rows.length} row(s)`); continue; }
    await postRows(o.at, rows);
    m.mia.pushed[f.slug] = rows.length;
    saveManifest(m);
    console.log(`sent  ${f.slug}: ${rows.length} row(s)`);
  }
}

// ---- main ----

async function main(argv = process.argv.slice(2)) {
  const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
  const has = (n) => argv.includes(`--${n}`);
  const inventory = path.join(os.homedir(), "vault-inventory");
  const o = {
    at: opt("at", vault.base()), tmp: path.resolve(opt("tmp", path.join(os.homedir(), "vault-tmp", "ingest"))), dry: has("dry") || has("captions-dry"), recaption: has("recaption"),
    model: opt("model", "google/gemini-3.1-flash-lite"), budget: Number(opt("budget", 10)), site: path.resolve(opt("site", path.join(os.homedir(), "Downloads", "coslynx-remake"))),
  };
  const mode = ["submit", "status", "archives", "coverage", "describe", "captions-dry", "captions", "mia"].find(has);
  if (!mode) throw new Error("name one of --submit, --status, --archives, --coverage, --describe, --captions-dry, --captions, --mia (the file's header says each)");
  if (!o.at) throw new Error("no vault address: set machine.backend in config.js, or pass --at <url>/api/vault");
  if (String(config.keys.owner || "").length < 32) throw new Error("FACTORY_OWNER_KEY (32+ characters) is not set in .env");
  fs.mkdirSync(o.tmp, { recursive: true });
  const m = loadManifest();
  if (mode === "status") return console.log(JSON.stringify(await getJson(o.at, "ingest"), null, 1));
  if (mode === "describe") return describe(o);
  if (mode === "coverage") return coverage(o);
  if (mode.startsWith("captions")) return captions(m, o);
  if (mode === "mia") return (has("embed") ? miaEmbed : has("push") ? miaPush : mia)(m, { ...o, limit: opt("limit", 0) });

  const sel = JSON.parse(fs.readFileSync(opt("selection", path.join(inventory, "selection.json")), "utf8"));
  const lists = listings(opt("listings", inventory));
  const only = opt("only", "").toLowerCase();
  const items = itemsOf(sel).filter((x) => !only || `${x.key} ${x.pack}`.toLowerCase().includes(only));
  if (mode === "submit") return submit(items, lists, o);

  const enc = await import(pathToFileURL(path.join(o.site, "server", "vault", "encode.mjs")).href);
  const todo = items.filter((x) => isArchive(x) && m.archives[x.key]?.status !== "done");
  const limit = Number(opt("limit", todo.length));
  console.log(`archives: ${todo.length} to do${limit < todo.length ? `, ${limit} this run` : ""}${o.dry ? " (dry: nothing is pushed)" : ""}`);
  for (const item of todo.slice(0, limit)) {
    const t0 = Date.now();
    try {
      const rows = await archiveItem(item, lists, m, o, enc);
      if (!o.dry) m.archives[item.key] = { status: "done", rows, at: new Date().toISOString() };
      console.log(`done  ${item.key}: ${rows.length} asset(s) in ${Math.round((Date.now() - t0) / 1000)} s`);
    } catch (e) {
      if (!o.dry) m.archives[item.key] = { status: "failed", error: String(e.message).slice(0, 400), at: new Date().toISOString() };
      console.log(`FAILED ${item.key}: ${e.message}`);
    }
    if (!o.dry) saveManifest(m);
  }
}

if (require.main === module) main().catch((e) => { console.error(`vault ingest failed: ${e.message}`); process.exit(1); });

module.exports = { io, itemsOf, listings, filesOf, isArchive, captionQueue, callCost, postRows, miaFilm, miaLicence, nearestWords, SHOT_WORDS, main };
