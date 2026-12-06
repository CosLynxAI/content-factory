/**
 * The channel's house rules as code keeps them; lib/channel.js houseOf reads them and houseBlock prints them.
 *   assetsOf(character)       -> its cut-outs, brand/house/<slug>/*.cut.png (absolute paths; [] before it has one)
 *   cutAll()                  -> each uploaded character's pictures cut out once (the lift gate's subject matte) into
 *                                brand/house/<slug>/<picture>.cut.png, trimmed to the subject; never again once there
 *   stage(ws) / adopt(ws)     -> the cut-outs (and a drawn character's src/house/<slug>.ts) copied into an engine
 *                                workspace; a character the reel drew for the first time kept back in brand/house/
 *   exemptKeys()              -> the kit pieces the house kits draw (lookprint names): the novelty and look-variety
 *                                rules never count them as repetition
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { houseOf } = require("./channel");
const { removeTree } = require("./cleanup");

const CUT = /\.cut\.png$/i;
const brandDir = () => require("./brand").dir();
const folderOf = (c) => path.join(brandDir(), "house", c.slug);
const list = (dir, re) => { try { return fs.readdirSync(dir).filter((f) => re.test(f)).sort(); } catch { return []; } };
/** A character's cut-outs in brand/house/<slug>/ (absolute paths). */
const assetsOf = (c) => list(folderOf(c), CUT).map((f) => path.join(folderOf(c), f));

// ---- keeping the asset ------------------------------------------------------------------------------------------------

/** The subject of `rgba` (w x h x 4) trimmed to its alpha (> 8 %), as PNG bytes; null when it is empty. */
async function trimmed(sharp, file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  return sharp(file).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }).png().toBuffer();
}

/**
 * Each uploaded character's pictures cut out once: a picture in brand/ (its `images`) through the lift gate's subject
 * matte in a scratch workspace, trimmed, kept as brand/house/<slug>/<picture>.cut.png. A picture that came cut out keeps
 * its own alpha (the gate's rule). Returns [{ character, file } | { character, problem }] for what it did; one already
 * cut is left. `lift` is the gate (lib/util/liftguard.js run), for a test.
 */
async function cutAll({ house = houseOf(), lift = require("./util/liftguard").run, library } = {}) {
  const sharp = require("sharp");
  const brand = require("./brand");
  const out = [];
  for (const c of house.characters) {
    for (const rel of c.images) {
      const src = brand.fileOf(rel);
      const base = path.basename(rel).replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_");
      const dest = path.join(folderOf(c), `${base}.cut.png`);
      if (!src || !fs.existsSync(src)) { out.push({ character: c.name, problem: `${rel} is not in brand/: upload it again on the Channel page (House rules)` }); continue; }
      // (a same-name reupload overwrites the source: a cut-out older than its source is stale, not done)
      if (fs.existsSync(dest)) {
        let stale = false;
        try { stale = fs.statSync(src).mtimeMs > fs.statSync(dest).mtimeMs; } catch { stale = false; }
        if (!stale) continue;
      }
      const ws = fs.mkdtempSync(path.join(os.tmpdir(), "house-"));
      try {
        fs.mkdirSync(path.join(ws, "public", "media"), { recursive: true });
        const ext = path.extname(src).toLowerCase() === ".png" ? ".png" : ".jpg";
        fs.copyFileSync(src, path.join(ws, "public", "media", `${base}${ext}`));
        const r = await lift([path.join(ws, "public", "media", `${base}${ext}`)], { workspace: ws, person: false, ...(library ? { library } : {}) });
        const cut = path.join(ws, "public", "media", `${base}.cut.png`);
        const png = fs.existsSync(cut) ? await trimmed(sharp, cut) : null;
        if (!png) { out.push({ character: c.name, problem: `${rel}: no subject was cut (${String(r?.out || "").split("\n").pop().slice(0, 160)}): upload a picture of the character alone, or one already cut out (a PNG with a clear background)` }); continue; }
        fs.mkdirSync(folderOf(c), { recursive: true });
        fs.writeFileSync(dest, png);
        out.push({ character: c.name, file: dest });
      } catch (e) {
        out.push({ character: c.name, problem: `${rel}: ${String(e?.message || e).slice(0, 200)}` });
      } finally { removeTree(ws); }
    }
  }
  return out;
}

/** The house's assets copied into the engine workspace `ws`: public/media/house/<slug>/*.cut.png and src/house/<slug>.ts. */
function stage(ws, house = houseOf()) {
  for (const c of house.characters) {
    const files = assetsOf(c);
    if (files.length) fs.mkdirSync(path.join(ws, "public", "media", "house", c.slug), { recursive: true });
    for (const f of files) fs.copyFileSync(f, path.join(ws, "public", "media", "house", c.slug, path.basename(f)));
    const code = path.join(folderOf(c), `${c.slug}.ts`);
    if (fs.existsSync(code)) { fs.mkdirSync(path.join(ws, "src", "house"), { recursive: true }); fs.copyFileSync(code, path.join(ws, "src", "house", `${c.slug}.ts`)); }
  }
}

const kits = () => require("./kits").catalog();
/** Whether kit `k` ({ id, medium }) is named by a house entry (a kit id or a medium). */
const named = (k, entries) => entries.includes(k.id) || entries.includes(String(k.medium || "").toLowerCase());

/** The kit pieces (lookprint's names) the house kits draw: a house kit returning is never a repeat. */
function exemptKeys(house = houseOf()) {
  const entries = [...house.kits.must, ...house.kits.only];
  if (!entries.length) return new Set();
  const { keysOf } = require("./kits");
  return new Set(kits().filter((k) => named(k, entries)).flatMap((k) => keysOf(k.id)));
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

/** The job's form: its storyboard's, else its brief's (the job-root brief a direct job writes, or the intake copy). */
function formOfJob(job) {
  return readJson(path.join(job, "storyboard.json"))?.form || readJson(path.join(job, "brief.json"))?.form || readJson(path.join(job, "inputs", "brief.json"))?.form || "";
}

module.exports = { assetsOf, cutAll, stage, exemptKeys, formOfJob };
